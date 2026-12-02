/* 共享历史清理
   规则：1) 超过 6 个月的记录删除  2) 同类超过 500 条时从最早开始删
   性能：先按时间过滤，再按数量裁剪，不逐条全量扫描 */

var HistoryKit = (function () {
  var MONTHS = 6;
  var MAX_PER_KIND = 500;
  var SIX_MONTHS_MS = 183 * 24 * 60 * 60 * 1000; /* 约 6 个月 */

  /* 取记录时间戳：兼容多种字段名 */
  function tsOf(rec) {
    if (!rec) return 0;
    var candidates = [rec.ts, rec.time, rec.at, rec.createdAt, rec.created_at, rec.date];
    for (var i = 0; i < candidates.length; i++) {
      var v = candidates[i];
      if (v === undefined || v === null || v === '') continue;
      if (typeof v === 'number') return v < 1e12 ? v * 1000 : v;  /* 秒级转毫秒 */
      var d = new Date(v).getTime();
      if (!isNaN(d)) return d;
    }
    return 0;
  }

  /* 清理数组：返回 {kept, removed} */
  function clean(list) {
    if (!Array.isArray(list)) return { kept: list || [], removed: 0 };
    var now = Date.now();
    var cutoff = now - SIX_MONTHS_MS;
    var kept = [];
    var removed = 0;

    /* 第一步：按时间过滤，同时记下无时间戳的记录（保留但排最后） */
    var dated = [];
    var undated = [];
    for (var i = 0; i < list.length; i++) {
      var t = tsOf(list[i]);
      if (t === 0) { undated.push(list[i]); continue; }
      if (t >= cutoff) dated.push({ t: t, r: list[i] });
      else removed++;
    }

    /* 第二步：按时间升序，便于从最早开始裁剪 */
    dated.sort(function (a, b) { return a.t - b.t; });

    /* 第三步：数量裁剪，超出上限则从最早的开始丢 */
    var over = dated.length + undated.length - MAX_PER_KIND;
    if (over > 0) {
      var dropFromDated = Math.min(over, dated.length);
      dated = dated.slice(dropFromDated);
      removed += dropFromDated;
      over -= dropFromDated;
    }
    if (over > 0) {
      undated = undated.slice(undated.length - over);
      removed += over;
    }

    for (var j = 0; j < dated.length; j++) kept.push(dated[j].r);
    for (var k = 0; k < undated.length; k++) kept.push(undated[k]);

    return { kept: kept, removed: removed };
  }

  /* 清理并写回 localStorage */
  function cleanLS(key) {
    try {
      var raw = localStorage.getItem(key);
      if (!raw) return { kept: [], removed: 0 };
      var list = JSON.parse(raw);
      if (!Array.isArray(list)) return { kept: [], removed: 0 };
      var res = clean(list);
      if (res.removed > 0) localStorage.setItem(key, JSON.stringify(res.kept));
      return res;
    } catch (e) {
      return { kept: [], removed: 0 };
    }
  }

  /* 追加一条记录并自动清理 */
  function pushLS(key, rec) {
    try {
      var list = [];
      var raw = localStorage.getItem(key);
      if (raw) { var p = JSON.parse(raw); if (Array.isArray(p)) list = p; }
      if (!rec.__ts) rec.__ts = Date.now();
      list.push(rec);
      var res = clean(list);
      localStorage.setItem(key, JSON.stringify(res.kept));
      return res.kept.length;
    } catch (e) {
      return 0;
    }
  }

  /* 读取并顺带清理 */
  function readLS(key) {
    var res = cleanLS(key);
    try {
      var raw = localStorage.getItem(key);
      var list = raw ? JSON.parse(raw) : [];
      return Array.isArray(list) ? list : [];
    } catch (e) { return []; }
  }

  return {
    MONTHS: MONTHS,
    MAX_PER_KIND: MAX_PER_KIND,
    tsOf: tsOf,
    clean: clean,
    cleanLS: cleanLS,
    pushLS: pushLS,
    readLS: readLS
  };
})();

if (typeof module !== 'undefined') module.exports = HistoryKit;
