#!/usr/bin/env node
/* ============================================================
   海洋学习屋 · 错题本同步服务（电脑端）

   作用：
     手机 / 平板在局域网内，把本地错题数据交给本服务；
     本服务持有 GitHub 凭据，负责与云端合并并回写。
     手机端全程不接触任何 token。

   启动：
     node sync-server.js
   默认端口 8919，可改。

   环境变量 / 配置文件：
     config.json  同目录，可选
       {
         "port": 8919,
         "repo": "seewish/zuowen",
         "branch": "main",
         "file": "cuoti-data.json",
         "tokenFile": "gh_token.txt"   // 存放 GitHub token 的文件路径
       }
     也支持环境变量 GITHUB_TOKEN / GH_TOKEN 直接给 token。

   接口：
     GET  /api/status   → { ok, repo, file, hasToken, lastSync, mergedAt }
     POST /api/sync     →  { data, stats }  （请求体 { data, ts, dev }）
                         返回合并后的完整数据，客户端写回本地
     GET  /api/pull     → 只拉云端数据并返回（不推）
     POST /api/push     → 只推本地数据（不拉）

   安全：
     仅监听局域网，token 只在服务端，不下发浏览器。
     建议配合一个简单口令（config.json 里设 "key"）。
   ============================================================ */

'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');

/* ---------- 加载合并算法 ---------- */
const MERGE_PATH = path.join(__dirname, '..', 'shared', 'merge.js');
let CuotiMerge;
try {
  CuotiMerge = require(MERGE_PATH);
} catch (e) {
  console.error('[同步服务] 找不到合并算法:', MERGE_PATH);
  console.error('请确认 shared/merge.js 存在。');
  process.exit(1);
}

/* ---------- 配置 ---------- */
function loadConfig() {
  const cfgPath = path.join(__dirname, 'config.json');
  let cfg = {};
  if (fs.existsSync(cfgPath)) {
    try {
      cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
    } catch (e) {
      console.error('[同步服务] config.json 解析失败，用默认值:', e.message);
    }
  }
  const env = process.env;
  return {
    port: Number(cfg.port || env.SYNC_PORT || 8919),
    repo: cfg.repo || 'seewish/zuowen',
    /* 数据分支：与代码分支（main）分开，避免每次同步都产生一次
       提交去和代码提交抢位置（non-fast-forward 冲突）。 */
    branch: cfg.branch || 'data',
    file: cfg.file || 'cuoti-data.json',
    tokenFile: cfg.tokenFile || 'gh_token.txt',
    key: cfg.key || '',                 /* 可选口令，空 = 不校验 */
    host: cfg.host || '0.0.0.0'
  };
}

const CFG = loadConfig();

/* ---------- token ---------- */
function readToken() {
  if (process.env.GITHUB_TOKEN) return process.env.GITHUB_TOKEN.trim();
  if (process.env.GH_TOKEN) return process.env.GH_TOKEN.trim();
  const p = path.isAbsolute(CFG.tokenFile)
    ? CFG.tokenFile
    : path.join(__dirname, CFG.tokenFile);
  try {
    if (fs.existsSync(p)) {
      const t = fs.readFileSync(p, 'utf8').trim();
      if (t) return t;
    }
  } catch (e) {
    console.error('[同步服务] 读取 token 失败:', e.message);
  }
  /* 兜底：向系统的 Git 凭据管理器要（Git Credential Manager / Windows 凭据） */
  const fromGit = tokenFromGitCredential();
  if (fromGit) return fromGit;
  return '';
}

/* 从 Git Credential Manager 取已缓存的 GitHub token */
function tokenFromGitCredential() {
  const { spawnSync } = require('child_process');
  try {
    const r = spawnSync('git', ['credential', 'fill'], {
      input: 'protocol=https\nhost=github.com\n\n',
      encoding: 'utf8',
      timeout: 8000,
      windowsHide: true
    });
    if (r.status !== 0 || !r.stdout) return '';
    const m = r.stdout.match(/^password=(.+)$/m);
    return m ? m[1].trim() : '';
  } catch (e) {
    return '';
  }
}

/* ---------- 状态 ---------- */
const STATE = {
  startedAt: new Date().toISOString(),
  lastSync: null,
  lastMerge: null,
  lastError: null,
  pushCount: 0,
  pullCount: 0
};

/* ---------- GitHub API ---------- */
const API = 'https://api.github.com';

function ghHeaders(token) {
  return {
    'Accept': 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'ocean-study-home-sync',
    'Authorization': 'Bearer ' + token
  };
}

async function ghFetch(token, method, apiPath, body) {
  const res = await fetch(API + apiPath, {
    method,
    headers: Object.assign(ghHeaders(token), body ? { 'Content-Type': 'application/json' } : {}),
    body: body ? JSON.stringify(body) : undefined
  });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch (e) { json = null; }
  if (!res.ok) {
    const msg = (json && json.message) || text.slice(0, 200);
    const err = new Error('GitHub API ' + res.status + ': ' + msg);
    err.status = res.status;
    throw err;
  }
  return json;
}

/* 带重试的 GitHub 调用。
   实测：走代理时 GitHub API 会偶发 5xx 且响应体为空（与 git push 的 502 同源）。
   这种情况重试一次通常就成功，所以这里对 5xx / 429 / 网络错误自动重试。 */
async function ghFetchRetry(token, method, apiPath, body, maxTry) {
  maxTry = maxTry || 4;
  let lastErr = null;
  for (let i = 1; i <= maxTry; i++) {
    try {
      return await ghFetch(token, method, apiPath, body);
    } catch (e) {
      lastErr = e;
      const retryable = !e.status || e.status >= 500 || e.status === 429 || e.status === 403;
      if (!retryable || i === maxTry) break;
      const wait = 1200 * i;
      console.log('[同步服务] GitHub 请求失败（' + e.message.slice(0, 60) + '），' + wait + 'ms 后重试 ' + i + '/' + (maxTry - 1));
      await new Promise(r => setTimeout(r, wait));
    }
  }
  throw lastErr;
}

/* 从 GitHub 拉数据文件；不存在返回 null */
async function pullFromGithub(token) {
  const p = '/repos/' + CFG.repo + '/contents/' + encodeURIComponent(CFG.file) + '?ref=' + CFG.branch;
  try {
    const r = await ghFetchRetry(token, 'GET', p);
    if (!r || !r.content) return null;
    const raw = Buffer.from(r.content, r.encoding === 'base64' ? 'base64' : 'utf8').toString('utf8');
    return { data: JSON.parse(raw), sha: r.sha, path: r.path };
  } catch (e) {
    if (e.status === 404) return null;   /* 文件还没建过，正常 */
    throw e;
  }
}

/* 推数据文件到 GitHub。
   墓碑（_deleted）必须保留在云端：它是「这条已被删除」的信号，
   其他设备要靠它才知道该删掉本地那条。
   （早期版本在推送前剔除墓碑，导致删除信号丢失、记录复活 —— 已修正。）
   墓碑体积很小（一条几百字节），长期保留可接受。 */
async function pushToGithub(token, data, sha) {
  const p = '/repos/' + CFG.repo + '/contents/' + encodeURIComponent(CFG.file);

  let tombs = 0;
  Object.keys(data.tables || {}).forEach(function (t) {
    (data.tables[t] || []).forEach(function (r) {
      if (r && (r._deleted === true || r._deleted === 1)) tombs++;
    });
  });
  if (tombs) console.log('[同步服务] 本次同步含 ' + tombs + ' 条删除标记');

  const content = Buffer.from(JSON.stringify(data, null, 1), 'utf8').toString('base64');
  const body = {
    message: 'sync: 错题本数据 ' + new Date().toISOString().slice(0, 19).replace('T', ' '),
    content,
    branch: CFG.branch
  };
  if (sha) body.sha = sha;
  let r;
  try {
    r = await ghFetchRetry(token, 'PUT', p, body);
  } catch (e) {
    /* 分支不存在（首次运行）→ 用 Git 引用 API 创建分支后再推 */
    if (e.status === 404 || e.status === 422) {
      console.log('[同步服务] 数据分支不存在，正在创建: ' + CFG.branch);
      const ref = await ghFetchRetry(token, 'GET', '/repos/' + CFG.repo + '/git/ref/heads/main');
      await ghFetchRetry(token, 'POST', '/repos/' + CFG.repo + '/git/refs', {
        ref: 'refs/heads/' + CFG.branch, sha: ref.object.sha
      });
      /* 新分支上还没有这个文件 → 必须去掉 sha，否则 GitHub 报
         "sha wasn't supplied"（其实是不该提供 sha） */
      const body2 = Object.assign({}, body);
      delete body2.sha;
      r = await ghFetchRetry(token, 'PUT', p, body2);
    } else {
      throw e;
    }
  }
  return r && r.content ? r.content.sha : null;
}

/* ---------- 核心：合并并回写 ---------- */
async function doSync(token, localData, ts, dev, mode) {
  const remote = await pullFromGithub(token);
  const remoteData = remote ? remote.data : { tables: {} };

  /* 合并：本地 vs 云端 */
  const merged = CuotiMerge.merge(localData || { tables: {} }, remoteData, ts || Date.now(), dev || 'pc');

  /* mode=pull：只把云端结果给客户端，不回写（除非本地有新东西） */
  if (mode === 'pull') {
    STATE.lastSync = new Date().toISOString();
    STATE.pullCount++;
    return { data: merged.data, stats: merged.stats, pushed: false };
  }

  /* 回写云端 */
  let sha = remote ? remote.sha : null;
  let newSha = null;
  try {
    newSha = await pushToGithub(token, merged.data, sha);
    STATE.pushCount++;
  } catch (e) {
    /* 409 = 并发冲突，重新拉一次再合一次 */
    if (e.status === 409) {
      const remote2 = await pullFromGithub(token);
      const merged2 = CuotiMerge.merge(localData || { tables: {} }, remote2 ? remote2.data : { tables: {} },
        ts || Date.now(), dev || 'pc');
      merged.data = merged2.data;
      merged.stats = merged2.stats;
      newSha = await pushToGithub(token, merged.data, remote2 ? remote2.sha : null);
    } else {
      STATE.lastError = e.message;
      throw e;
    }
  }

  STATE.lastSync = new Date().toISOString();
  STATE.lastMerge = merged.stats;
  return { data: merged.data, stats: merged.stats, pushed: true, sha: newSha };
}

/* ---------- HTTP ---------- */
function cors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization,X-Sync-Key');
}

function sendJSON(res, code, obj) {
  const body = JSON.stringify(obj);
  cors(res);
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(body) });
  res.end(body);
}

function readBody(req, limitBytes) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', c => {
      size += c.length;
      if (size > limitBytes) { reject(new Error('请求体过大')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://' + (req.headers.host || 'localhost'));
  const path = url.pathname;

  if (req.method === 'OPTIONS') {
    cors(res);
    res.writeHead(204);
    res.end();
    return;
  }

  /* 口令校验 */
  if (CFG.key) {
    const k = req.headers['x-sync-key'] || url.searchParams.get('key') || '';
    if (k !== CFG.key) {
      sendJSON(res, 401, { ok: false, error: '口令不正确' });
      return;
    }
  }

  try {
    if (req.method === 'GET' && path === '/api/status') {
      const token = readToken();
      let remoteInfo = null;
      if (token) {
        try {
          const r = await pullFromGithub(token);
          remoteInfo = r ? { exists: true, sha: r.sha, mergedAt: r.data && r.data.mergedAt, tables: r.data && r.data.tables ? Object.keys(r.data.tables).map(t => t + ':' + r.data.tables[t].length) : [] } : { exists: false };
        } catch (e) {
          remoteInfo = { exists: null, error: e.message };
        }
      }
      sendJSON(res, 200, {
        ok: true,
        service: 'ocean-study-home-sync',
        version: '1.0',
        repo: CFG.repo,
        file: CFG.file,
        hasToken: !!token,
        remote: remoteInfo,
        state: {
          startedAt: STATE.startedAt,
          lastSync: STATE.lastSync,
          lastMerge: STATE.lastMerge,
          lastError: STATE.lastError,
          pushCount: STATE.pushCount,
          pullCount: STATE.pullCount
        },
        lan: lanAddresses()
      });
      return;
    }

    if (req.method === 'GET' && path === '/api/pull') {
      const token = readToken();
      if (!token) { sendJSON(res, 500, { ok: false, error: '服务端没有配置 GitHub token' }); return; }
      const out = await doSync(token, { tables: {} }, Date.now(), 'pc-pull', 'pull');
      sendJSON(res, 200, { ok: true, ...out });
      return;
    }

    if (req.method === 'POST' && (path === '/api/sync' || path === '/api/push')) {
      const token = readToken();
      if (!token) { sendJSON(res, 500, { ok: false, error: '服务端没有配置 GitHub token' }); return; }
      const raw = await readBody(req, 8 * 1024 * 1024);
      let body;
      try { body = JSON.parse(raw || '{}'); }
      catch (e) { sendJSON(res, 400, { ok: false, error: '请求体不是合法 JSON' }); return; }

      const mode = path === '/api/push' ? 'push' : 'sync';
      const out = await doSync(token, body.data || { tables: {} }, body.ts, body.dev, mode);
      sendJSON(res, 200, { ok: true, ...out });
      return;
    }

    sendJSON(res, 404, { ok: false, error: '未知接口 ' + path });
  } catch (e) {
    STATE.lastError = e.message;
    console.error('[同步服务] 错误:', e.message);
    sendJSON(res, 500, { ok: false, error: e.message });
  }
});

function lanAddresses() {
  const out = [];
  const ifs = os.networkInterfaces();
  for (const name of Object.keys(ifs)) {
    for (const i of ifs[name] || []) {
      if (i.family === 'IPv4' && !i.internal) out.push({ iface: name, address: i.address });
    }
  }
  return out;
}

server.listen(CFG.port, CFG.host, () => {
  const token = readToken();
  console.log('');
  console.log('  🌊 海洋学习屋 · 错题本同步服务已启动');
  console.log('  ─────────────────────────────────────');
  console.log('  端口:      ' + CFG.port);
  console.log('  仓库:      ' + CFG.repo + ' / ' + CFG.file);
  console.log('  GitHub:    ' + (token ? '✅ 已配置 token' : '❌ 没有 token（同步会失败）'));
  console.log('  口令:      ' + (CFG.key ? '已启用' : '未启用'));
  console.log('  ─────────────────────────────────────');
  console.log('  手机上填这个地址（同一 WiFi 下）：');
  lanAddresses().forEach(a => {
    console.log('    >>> http://' + a.address + ':' + CFG.port + ' <<<');
  });
  console.log('');
  console.log('  用完在这个窗口按 Ctrl+C 即可停止服务。');
  console.log('  （平时不用开着，需要同步时再双击 start-sync.bat）');
  console.log('');
});

server.on('error', (e) => {
  if (e.code === 'EADDRINUSE') {
    console.error('[同步服务] 端口 ' + CFG.port + ' 被占用。改 config.json 里的 port，或关掉占用程序。');
  } else {
    console.error('[同步服务] 启动失败:', e.message);
  }
  process.exit(1);
});

/* 优雅退出 */
process.on('SIGINT', () => {
  console.log('\n[同步服务] 已停止');
  process.exit(0);
});
