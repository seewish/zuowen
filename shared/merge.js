/* ============================================================
   海洋学习屋 · 错题本同步合并算法
   手机端与电脑端共用，保证两端合并结果一致。

   核心思路：按「表 → 记录」逐条合并，绝不整包覆盖。
   每条记录带两个同步字段：
     _syncTs   —— 最后修改时间（毫秒）
     _syncDev  —— 最后修改设备ID
   决胜规则：
     1. 时间戳新者胜
     2. 时间戳相同 → 设备ID 字典序大者胜（保证两端算出同一结果）
   删除用墓碑：记录保留但打 _deleted 标记，避免「A删了、B没同步」
   导致的记录复活。
   ============================================================ */
(function (root) {
  'use strict';

  /* 需要同步的表（题库/知识点基线/设置 属静态或本机配置，不同步） */
  var SYNC_TABLES = ['错题', '待批改', '作业批次', '重做记录', '待办'];

  /* 单条记录的主键字段 */
  var KEY_FIELD = {
    '错题': '编号',
    '待批改': '编号',
    '作业批次': '批次编号',
    '重做记录': '记录编号',
    '待办': '编号'
  };

  function keyOf(table, rec) {
    var kf = KEY_FIELD[table] || '编号';
    var v = rec[kf];
    return v === undefined || v === null ? '' : String(v);
  }

  /* 记录的新旧程度：优先用 _syncTs，其次用业务时间字段 */
  function tsOf(rec) {
    if (typeof rec._syncTs === 'number') return rec._syncTs;
    var candidates = ['批改时间', '处理时间', '创建时间', '录入日期', '重做日期', '日期'];
    for (var i = 0; i < candidates.length; i++) {
      var v = rec[candidates[i]];
      if (!v) continue;
      var t = Date.parse(String(v).replace(' ', 'T'));
      if (!isNaN(t)) return t;
    }
    return 0;
  }

  function devOf(rec) {
    return String(rec._syncDev || '');
  }

  /* 谁胜出 */
  function wins(a, b) {
    var ta = tsOf(a), tb = tsOf(b);
    if (ta !== tb) return ta > tb ? a : b;
    var da = devOf(a), db = devOf(b);
    if (da !== db) return da > db ? a : b;  /* 平手时字典序大者胜，两端一致 */
    return a;                              /* 完全相同，保留任一 */
  }

  /* 合并单条记录：把 sync 元数据补上 */
  function stamp(rec, ts, dev) {
    var out = Object.assign({}, rec);
    out._syncTs = ts;
    out._syncDev = dev;
    return out;
  }

  /* 判断记录是否被删除（墓碑） */
  function isDeleted(rec) {
    return rec && (rec._deleted === true || rec._deleted === 1);
  }

  /* 墓碑保留期：超过这个时间的墓碑可以丢弃，避免文件无限膨胀 */
  var TOMBSTONE_TTL = 180 * 24 * 3600 * 1000;  /* 180 天 */

  /* 时间戳合理性下限：早于 2000-01-01 的时间戳视为「无有效时间戳」 */
  var TS_FLOOR = 946684800000;

  /* 判断墓碑是否过期。
     注意：_syncTs 缺失或明显不合理（如 0、4000 这种小值）时，
     必须当作「刚删除」保留，不能因为 now - ts 很大就误删。
     这在真实场景很关键：老数据首次同步时没有 _syncTs。 */
  function tombstoneExpired(rec, now) {
    var ts = tsOf(rec);
    if (!ts || ts < TS_FLOOR) return false;   /* 无有效时间戳 → 保留 */
    return (now - ts) > TOMBSTONE_TTL;
  }

  /* ------------------------------------------------------------
     合并两个数据包
     local  —— 本设备当前数据
     remote —— 云端/对方设备数据
     ts,dev —— 本设备的同步身份
     返回 { data, stats }
     ------------------------------------------------------------ */
  function merge(local, remote, ts, dev) {
    var out = { tables: {} };
    var stats = { added: 0, updated: 0, skipped: 0, deleted: 0, tables: {} };
    var now = ts || Date.now();

    SYNC_TABLES.forEach(function (table) {
      var kf = KEY_FIELD[table] || '编号';
      var lMap = {}, rMap = {};
      var lArr = (local && local.tables && local.tables[table]) || [];
      var rArr = (remote && remote.tables && remote.tables[table]) || [];
      lArr.forEach(function (r) { if (r) lMap[keyOf(table, r)] = r; });
      rArr.forEach(function (r) { if (r) rMap[keyOf(table, r)] = r; });

      var merged = {};
      var tstat = { added: 0, updated: 0, kept: 0, deleted: 0 };

      Object.keys(lMap).forEach(function (k) {
        if (k === '') return;
        var l = lMap[k], r = rMap[k];
        var winner;
        if (!r) {
          winner = stamp(l, tsOf(l) || now, devOf(l) || dev);
          if (!winner._syncTs) winner._syncTs = now;
          if (!winner._syncDev) winner._syncDev = dev;
          tstat.added++;
          stats.added++;
        } else {
          var w = wins(l, r);
          winner = stamp(w, tsOf(w), devOf(w));
          if (tsOf(l) !== tsOf(r)) { tstat.updated++; stats.updated++; }
          else tstat.kept++;
        }
        if (isDeleted(winner)) {
          /* 墓碑：保留，但过期的清掉 */
          if (tombstoneExpired(winner, now)) return;
          tstat.deleted++;
          stats.deleted++;
        }
        merged[k] = winner;
      });

      /* 只在远端存在的记录 */
      Object.keys(rMap).forEach(function (k) {
        if (k === '' || merged[k]) return;
        var r = rMap[k];
        if (isDeleted(r)) {
          if (tombstoneExpired(r, now)) return;
          tstat.deleted++; stats.deleted++;
        } else {
          tstat.added++; stats.added++;
        }
        merged[k] = r;
      });

      /* 数组化，keyPath 字段补回 */
      var list = Object.keys(merged).map(function (k) {
        var rec = merged[k];
        var kf2 = KEY_FIELD[table] || '编号';
        /* 主键在本地表里是数字（IndexedDB keyPath），必须是数字才能对上。
           若是字符串，写入会变成另一条记录（同内容两份）。
           作业批次的主键是「批次编号」，同样是数字。 */
        if (typeof rec[kf2] === 'string' && /^-?\d+$/.test(rec[kf2])) {
          rec[kf2] = Number(rec[kf2]);
        }
        if (table === '重做记录' && typeof rec['记录编号'] === 'string' && /^-?\d+$/.test(rec['记录编号'])) {
          rec['记录编号'] = Number(rec['记录编号']);
        }
        return rec;
      });

      out.tables[table] = list;
      stats.tables[table] = tstat;
    });

    out.ts = now;
    out.dev = dev;
    out.mergedAt = new Date(now).toISOString();
    return { data: out, stats: stats };
  }

  /* 生成设备ID（首次访问时创建并持久化） */
  function deviceId(store) {
    try {
      var k = 'ocean_sync_device';
      var id = store && store.getItem ? store.getItem(k) : null;
      if (!id) {
        id = 'd' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
        if (store && store.setItem) store.setItem(k, id);
      }
      return id;
    } catch (e) {
      return 'd' + Math.random().toString(36).slice(2, 10);
    }
  }

  var API = {
    SYNC_TABLES: SYNC_TABLES,
    KEY_FIELD: KEY_FIELD,
    keyOf: keyOf,
    tsOf: tsOf,
    devOf: devOf,
    wins: wins,
    isDeleted: isDeleted,
    tombstoneExpired: tombstoneExpired,
    merge: merge,
    deviceId: deviceId
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  if (typeof window !== 'undefined') window.CuotiMerge = API;

})(typeof window !== 'undefined' ? window : globalThis);
