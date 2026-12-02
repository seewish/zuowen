/* 作文页：接入共享 API Key + 对话历史持久化（6个月 / 500条上限） */
(function () {
  var HIST_KEY = 'ocean_writing_history';
  var PROFILE_KEY = 'ocean_writing_profile';

  /* ---------- 1. API Key ---------- */
  var keyInput = document.getElementById('apiKeyInput');
  var rememberEl = document.getElementById('rememberKey');
  var keyState = document.getElementById('keyState');

  function showKeyState() {
    if (!keyState) return;
    keyState.innerHTML = ArkKey.remembered()
      ? '当前状态：<b>已记住</b>，本机的错题 AI 助手也能用这个 Key。取消勾选并修改即可清空。'
      : '当前状态：<b>仅本次</b>，刷新页面就会清空。勾选「记住 Key」可全站共享。';
  }

  if (keyInput && rememberEl) {
    ArkKey.mount(keyInput, rememberEl, function (v) {
      ARK_API_KEY = v;
      showKeyState();
    });
    ARK_API_KEY = ArkKey.get();
    showKeyState();
  }

  /* ---------- 2. 历史存储 ---------- */
  function getProfile() {
    try { return localStorage.getItem(PROFILE_KEY) || ''; } catch (e) { return ''; }
  }
  function setProfile(v) {
    try { localStorage.setItem(PROFILE_KEY, v || ''); } catch (e) {}
  }

  function loadHistory() {
    return HistoryKit.readLS(HIST_KEY);
  }

  function saveHistory(list) {
    try {
      var res = HistoryKit.clean(list);
      localStorage.setItem(HIST_KEY, JSON.stringify(res.kept));
      return res;
    } catch (e) {
      return { kept: list, removed: 0 };
    }
  }

  function addHistory(rec) {
    try {
      rec.__ts = Date.now();
      rec.__profile = getProfile();
      var list = loadHistory();
      list.push(rec);
      var res = saveHistory(list);
      updateHistInfo(res.kept.length);
      return res;
    } catch (e) {}
  }

  function updateHistInfo(n) {
    var el = document.getElementById('histInfo');
    if (el) el.textContent = '对话历史 ' + n + ' 条（保留 6 个月，最多 500 条）';
  }

  /* ---------- 3. 挂到原有消息函数 ---------- */
  /* 原页面用函数声明 addMsg()，不是 window 属性，无法包装。
     改为导出 OceanHistAdd，由原 addMsg 内部调用。 */
  window.OceanHistAdd = function (text, who) {
    try {
      if (who === 'kid' || who === 'teacher') {
        addHistory({ role: who, text: String(text || ''), ts: Date.now(), __profile: getProfile() });
      }
    } catch (e) {}
  };

  /* ---------- 4. 历史面板 ---------- */
  var panel = document.getElementById('histPanel');
  var listEl = document.getElementById('histList');
  var toggleBtn = document.getElementById('histToggleBtn');
  var clearBtn = document.getElementById('clearHistBtn');

  function renderHistory() {
    if (!listEl) return;
    var list = loadHistory();
    if (!list.length) {
      listEl.innerHTML = '<div style="font-size:12.5px;color:#5B7A8C;padding:8px 0">还没有历史记录</div>';
      return;
    }
    listEl.innerHTML = '';
    list.slice(-60).reverse().forEach(function (r) {
      var d = new Date(r.ts || r.__ts || 0);
      var dateStr = isNaN(d.getTime()) ? '' :
        (d.getMonth() + 1) + '月' + d.getDate() + '日 ' +
        String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
      var wrap = document.createElement('div');
      wrap.style.cssText = 'padding:8px 10px;border-radius:10px;margin-bottom:6px;font-size:12.5px;line-height:1.5;' +
        (r.role === 'kid' ? 'background:#FFF6DC;color:#3D2E00' : 'background:#E6F4FC;color:#173B52');
      wrap.innerHTML = '<div style="font-size:10.5px;opacity:.7;margin-bottom:3px">' +
        (r.role === 'kid' ? '孩子' : '老师') + ' · ' + dateStr + '</div>' +
        String(r.text || '').slice(0, 300);
      listEl.appendChild(wrap);
    });
  }

  if (toggleBtn) {
    toggleBtn.onclick = function () {
      if (!panel) return;
      var open = panel.style.display !== 'none';
      panel.style.display = open ? 'none' : '';
      toggleBtn.textContent = open ? '查看历史' : '收起历史';
      if (!open) renderHistory();
    };
  }

  if (clearBtn) {
    clearBtn.onclick = function () {
      if (!confirm('确定清空全部对话历史？此操作不可恢复。')) return;
      try { localStorage.removeItem(HIST_KEY); } catch (e) {}
      updateHistInfo(0);
      renderHistory();
    };
  }

  /* ---------- 5. 启动时清理 ---------- */
  var cleaned = HistoryKit.cleanLS(HIST_KEY);
  updateHistInfo(loadHistory().length);
  if (cleaned.removed > 0) {
    console.log('[历史清理] 已移除 ' + cleaned.removed + ' 条过期记录');
  }

  /* 每次会话结束时再清一次，覆盖长时间挂着的场景 */
  window.addEventListener('beforeunload', function () {
    try { HistoryKit.cleanLS(HIST_KEY); } catch (e) {}
  });

  /* 暴露给错题 AI 页读取（同一浏览器可跨页读取 localStorage） */
  window.OceanWritingHistory = {
    load: loadHistory,
    save: saveHistory,
    clear: function () { try { localStorage.removeItem(HIST_KEY); } catch (e) {} updateHistInfo(0); }
  };
})();
