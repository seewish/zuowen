/* 家默：历史记录清理（6 个月 / 单类上限 500 条）
   原有逻辑是 db.history 超过 50 条就删最旧的；
   这里在保留 50 条上限的同时，补上时间维度的清理。 */

(function () {
  var SIX_MONTHS_MS = 183 * 24 * 60 * 60 * 1000;
  var MAX_HISTORY = 500;

  function tsOf(rec) {
    if (!rec) return 0;
    var v = rec.date || rec.ts || rec.time || rec.createdAt;
    if (v === undefined || v === null || v === '') return 0;
    if (typeof v === 'number') return v < 1e12 ? v * 1000 : v;
    var d = new Date(v).getTime();
    return isNaN(d) ? 0 : d;
  }

  /* 清理 db.history：过期的删掉，超量的从最早开始删 */
  function cleanHistory(db) {
    if (!db || !Array.isArray(db.history)) return 0;
    var cutoff = Date.now() - SIX_MONTHS_MS;
    var kept = [];
    var expired = [];
    var undated = [];

    for (var i = 0; i < db.history.length; i++) {
      var r = db.history[i];
      var t = tsOf(r);
      if (t === 0) { undated.push(r); continue; }
      if (t >= cutoff) kept.push(r);
      else expired.push(r);
    }

    /* kept 里 db.history 是 unshift 顺序（新的在前），所以尾部是最旧的 */
    kept.sort(function (a, b) { return tsOf(b) - tsOf(a); });

    var over = kept.length + undated.length - MAX_HISTORY;
    if (over > 0) {
      var drop = kept.splice(kept.length - over, over);
      expired = expired.concat(drop);
    }

    db.history = kept.concat(undated);
    return expired.length;
  }

  /* 挂到 save() 之后统一执行 */
  function hook() {
    if (typeof window.save !== 'function') return;
    if (window.__histCleanHooked) return;
    window.__histCleanHooked = true;

    var _save = window.save;
    window.save = function () {
      try { cleanHistory(window.db); } catch (e) {}
      return _save.apply(null, arguments);
    };
  }

  /* db 和 save 都是普通函数声明，可能尚未定义完，
     所以用轮询等它们出现 */
  var tries = 0;
  var timer = setInterval(function () {
    tries++;
    if (typeof window.save === 'function' && window.db) {
      hook();
      try {
        var n = cleanHistory(window.db);
        if (n > 0) console.log('[历史清理] 移除 ' + n + ' 条过期/超量记录');
      } catch (e) {}
      clearInterval(timer);
    }
    if (tries > 60) clearInterval(timer);
  }, 100);

  window.OceanCleanHistory = cleanHistory;
})();
