/* ============================================================
   海洋学习屋 · 错题本同步（手机/平板端）

   工作方式：
     平时数据存在本设备浏览器里（IndexedDB），不上传。
     当手机和电脑在同一局域网时，点「立即同步」：
       1. 把本机数据 POST 给电脑上的同步服务
       2. 电脑与 GitHub 云端合并后回传
       3. 本机用合并结果更新（逐条合并，不会整包覆盖）

   手机端全程不接触任何 GitHub 凭据。

   需要电脑端运行 sync-server/sync-server.js
   ============================================================ */
(function () {
  'use strict';

  var LS_ADDR = 'ocean_sync_addr';
  var LS_AUTO = 'ocean_sync_auto';

  function el(id) { return document.getElementById(id); }

  /* ---------- 设备身份 ---------- */
  function deviceId() {
    if (typeof CuotiMerge === 'undefined') return 'local';
    return CuotiMerge.deviceId(window.localStorage);
  }

  /* ---------- 地址管理 ---------- */
  function getAddr() {
    try { return (window.localStorage.getItem(LS_ADDR) || '').trim(); } catch (e) { return ''; }
  }
  function setAddr(v) {
    try { v = (v || '').trim(); window.localStorage.setItem(LS_ADDR, v); } catch (e) {}
  }
  function getAuto() {
    try { return window.localStorage.getItem(LS_AUTO) !== '0'; } catch (e) { return true; }
  }
  function setAuto(v) {
    try { window.localStorage.setItem(LS_AUTO, v ? '1' : '0'); } catch (e) {}
  }

  /* 归一化地址：允许只填 IP 或 IP:端口 */
  function normalizeAddr(raw) {
    var v = (raw || '').trim();
    if (!v) return '';
    if (!/^https?:\/\//i.test(v)) v = 'http://' + v;
    v = v.replace(/\/+$/, '');
    /* 没写端口就补默认 8919 */
    if (!/:\d+$/.test(v)) v = v + ':8919';
    return v;
  }

  /* ---------- 状态提示 ---------- */
  function setState(text, kind) {
    var box = el('sync-state');
    if (!box) return;
    box.textContent = text || '';
    box.className = 'sync-state' + (kind ? ' ' + kind : '');
  }
  function setBusy(on) {
    var btns = document.querySelectorAll('#sync-panel button');
    for (var i = 0; i < btns.length; i++) btns[i].disabled = !!on;
  }

  /* ---------- 网络请求 ---------- */
  function apiGet(base, path, timeoutMs) {
    var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, timeoutMs || 12000);
    return fetch(base + path, { signal: ctrl ? ctrl.signal : undefined })
      .then(function (r) {
        clearTimeout(timer);
        return r.json();
      })
      .catch(function (e) {
        clearTimeout(timer);
        throw e;
      });
  }

  function apiPost(base, path, body, timeoutMs) {
    var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, timeoutMs || 25000);
    return fetch(base + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: ctrl ? ctrl.signal : undefined
    })
      .then(function (r) {
        clearTimeout(timer);
        return r.json();
      })
      .catch(function (e) {
        clearTimeout(timer);
        throw e;
      });
  }

  /* ---------- 连通性检查 ---------- */
  function checkServer(base) {
    return apiGet(base, '/api/status', 8000).then(function (j) {
      if (!j || j.ok !== true) throw new Error('服务返回异常');
      return j;
    });
  }

  /* ---------- 核心同步 ---------- */
  function sync(opts) {
    opts = opts || {};
    var rawAddr = getAddr();
    if (!rawAddr) {
      setState('还没填电脑地址。先在下面填「http://电脑IP:8919」', 'warn');
      return Promise.resolve({ ok: false, error: '未配置地址' });
    }
    var base = normalizeAddr(rawAddr);
    setBusy(true);
    setState('正在连电脑…');

    return checkServer(base)
      .then(function (st) {
        if (!st.hasToken) {
          setState('电脑上的同步服务没有 GitHub 凭据，先在电脑上配好 token', 'warn');
          throw new Error('服务端没有 token');
        }
        setState('电脑已连上，正在传数据…');
        return CuotiLocal.exportAll(Date.now(), deviceId()).then(function (localData) {
          return apiPost(base, '/api/sync', { data: localData, ts: localData.ts, dev: localData.dev }, 40000);
        });
      })
      .then(function (j) {
        if (!j || j.ok !== true) throw new Error((j && j.error) || '同步失败');
        setState('云端已合并，正在写回本机…');
        return CuotiLocal.importAll(j.data).then(function (imp) {
          var s = j.stats && j.stats.tables ? j.stats.tables : {};
          var added = 0, updated = 0;
          Object.keys(s).forEach(function (k) { added += s[k].added || 0; updated += s[k].updated || 0; });
          var msg = '同步完成';
          if (added) msg += '，新增 ' + added + ' 条';
          if (updated) msg += '，更新 ' + updated + ' 条';
          setState(msg + (opts.silent ? '' : '（数据已在各设备间一致）'), 'ok');
          /* 通知页面刷新 */
          try { if (typeof renderHome === 'function') renderHome(); } catch (e) {}
          try {
            document.querySelectorAll('.view').forEach(function (v) {
              if (!v.classList.contains('hide') && typeof refreshView === 'function') refreshView(v.id);
            });
          } catch (e) {}
          return { ok: true, stats: j.stats, imported: imp.counts };
        });
      })
      .catch(function (e) {
        var msg = e && e.name === 'AbortError'
          ? '连不上电脑。确认手机和电脑连的是同一个 WiFi，电脑上的同步服务窗口没关'
          : ('同步失败：' + (e && e.message ? e.message : e));
        setState(msg, 'err');
        return { ok: false, error: msg };
      })
      .then(function (r) {
        setBusy(false);
        return r;
      });
  }

  /* ---------- 自动同步（进页面时拉一次） ---------- */
  var autoTimer = null;
  function autoSyncOnce() {
    if (!getAuto()) return;
    if (!getAddr()) return;
    if (autoTimer) clearTimeout(autoTimer);
    autoTimer = setTimeout(function () {
      sync({ silent: true });
    }, 2500);
  }

  /* ---------- 初始化 UI ---------- */
  function init() {
    var addrInput = el('sync-addr');
    if (addrInput) {
      addrInput.value = getAddr();
      addrInput.addEventListener('change', function () {
        var v = normalizeAddr(addrInput.value);
        setAddr(v);
        addrInput.value = v;
        if (v) setState('地址已保存：' + v);
      });
    }

    var autoBox = el('sync-auto');
    if (autoBox) {
      autoBox.checked = getAuto();
      autoBox.addEventListener('change', function () {
        setAuto(autoBox.checked);
        setState(autoBox.checked ? '已开启：进错题本时自动同步一次' : '已关闭自动同步');
      });
    }

    var btn = el('sync-now');
    if (btn) {
      btn.addEventListener('click', function () {
        var v = normalizeAddr(el('sync-addr') ? el('sync-addr').value : getAddr());
        setAddr(v);
        sync({});
      });
    }

    var testBtn = el('sync-test');
    if (testBtn) {
      testBtn.addEventListener('click', function () {
        var v = normalizeAddr(el('sync-addr') ? el('sync-addr').value : getAddr());
        setAddr(v);
        if (!v) { setState('先填地址', 'warn'); return; }
        setBusy(true);
        setState('测试连接…');
        checkServer(v).then(function (st) {
          setState('连上了！电脑服务正常' + (st.remote && st.remote.exists ? '，云端已有数据' : '，云端还没有数据'), 'ok');
        }).catch(function () {
          setState('连不上。检查：① 手机和电脑同一个 WiFi ② 电脑上同步服务窗口开着 ③ 地址对不对', 'err');
        }).then(function () { setBusy(false); });
      });
    }

    /* 首次进入自动同步 */
    autoSyncOnce();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  window.CuotiSync = {
    sync: sync,
    check: function () { return checkServer(normalizeAddr(getAddr())); },
    getAddr: getAddr,
    setAddr: setAddr,
    getAuto: getAuto,
    setAuto: setAuto,
    autoSyncOnce: autoSyncOnce
  };
})();
