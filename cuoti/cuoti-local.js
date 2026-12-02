/* 错题本 · 前端本地数据层
   把原本 Python + SQLite 的后端逻辑移植到浏览器，接口签名与后端保持一致：
       api(path, data, cb, errcb)
   数据存 IndexedDB，读写全部在本地，不依赖任何服务器。

   移植的算法（与 server/db.py 一一对应，逻辑不变）：
       progress_of / consecutive_pass / mastered / stage_index
       apply_result / next_due_date / shift_schedule
       weak_points / roll_paper / bank_stats / add_error_item / variants_for
*/

(function () {
  'use strict';

  var DB_NAME = 'ocean_cuoti';
  var DB_VER = 2;
  var _db = null;
  var _mem = { 错题: [], 知识点: [], 题库: [], 待办: [], 重做记录: [], 试卷: [], 设置: [], 作业批次: [], 待批改: [] };
  var _seeded = false;
  var ADMIN_PASS = '2026';

  /* 阶段定义与后端一致 */
  var STAGES = ['同类', '变式', '验收'];
  var STAGE_OFFSETS = { 同类: 1, 变式: 2, 验收: 7 };

  /* ---------- IndexedDB 封装 ---------- */
  function openDB() {
    return new Promise(function (resolve, reject) {
      if (_db) return resolve(_db);
      var req = indexedDB.open(DB_NAME, DB_VER);
      req.onupgradeneeded = function (e) {
        var db = e.target.result;
        ['错题', '知识点', '题库', '待办', '重做记录', '试卷', '设置', '作业批次', '待批改'].forEach(function (t) {
          if (!db.objectStoreNames.contains(t)) {
            var kp = (t === '设置') ? '键' : (t === '作业批次' ? '批次编号' : '编号');
            db.createObjectStore(t, { keyPath: kp, autoIncrement: (t !== '设置') });
          }
        });
      };
      req.onsuccess = function (e) { _db = e.target.result; resolve(_db); };
      req.onerror = function (e) { reject(e); };
    });
  }

  function tx(store, mode) {
    return openDB().then(function (db) {
      return db.transaction(store, mode).objectStore(store);
    });
  }

  function getAll(store) {
    return tx(store, 'readonly').then(function (os) {
      return new Promise(function (resolve, reject) {
        var r = os.getAll();
        r.onsuccess = function () { resolve(r.result || []); };
        r.onerror = function () { reject(r.error); };
      });
    });
  }

  function put(store, obj) {
    return tx(store, 'readwrite').then(function (os) {
      return new Promise(function (resolve, reject) {
        var r = os.put(obj);
        r.onsuccess = function () { resolve(r.result); };
        r.onerror = function () { reject(r.error); };
      });
    });
  }

  function del(store, key) {
    return tx(store, 'readwrite').then(function (os) {
      return new Promise(function (resolve, reject) {
        var r = os.delete(key);
        r.onsuccess = function () { resolve(); };
        r.onerror = function () { reject(r.error); };
      });
    });
  }

  function clearStore(store) {
    return tx(store, 'readwrite').then(function (os) {
      return new Promise(function (resolve, reject) {
        var r = os.clear();
        r.onsuccess = function () { resolve(); };
        r.onerror = function () { reject(r.error); };
      });
    });
  }

  /* ---------- 首次加载：把静态 JSON 种子灌进 IndexedDB ---------- */
  function seed() {
    if (_seeded) return Promise.resolve();
    return getAll('题库').then(function (rows) {
      if (rows && rows.length) { _seeded = true; return null; }
      return Promise.all([
        fetch('data/题库.json').then(function (r) { return r.json(); }),
        fetch('data/知识点.json').then(function (r) { return r.json(); })
      ]).then(function (res) {
        var bank = res[0] || [], points = res[1] || [];
        var chain = Promise.resolve();
        bank.forEach(function (b) {
          chain = chain.then(function () {
            var o = Object.assign({}, b);
            o.变式题 = o.变式题 || '[]';
            return put('题库', o);
          });
        });
        points.forEach(function (p) {
          chain = chain.then(function () {
            return put('知识点', Object.assign({}, p));
          });
        });
        return chain;
      }).then(function () { _seeded = true; });
    });
  }

  /* ---------- 算法（与 db.py 一致） ---------- */
  function progress_of(row) {
    var p = row && row['三次进度'];
    if (typeof p === 'string') { try { p = JSON.parse(p); } catch (e) { p = [0, 0, 0]; } }
    if (!Array.isArray(p)) p = [0, 0, 0];
    while (p.length < 3) p.push(0);
    return p;
  }
  function consecutive_pass(p) {
    var cnt = 0;
    for (var i = 0; i < p.length; i++) { if (p[i] === 1) cnt++; else break; }
    return cnt;
  }
  function mastered(p) {
    for (var i = 0; i < 3; i++) if (p[i] !== 1) return false;
    return true;
  }
  function stage_index(p) {
    if (mastered(p)) return -1;
    for (var i = 0; i < 3; i++) if (p[i] !== 1) return i;
    return -1;
  }
  function apply_result(p, correct) {
    if (mastered(p)) return p;
    var i = stage_index(p);
    if (correct) p[i] = 1;
    else { p[0] = 0; p[1] = 0; p[2] = 0; }
    return p;
  }
  function isoDate(d) {
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function next_due_date(p, base) {
    var i = stage_index(p);
    if (i < 0) return null;
    var b = base ? new Date(base) : new Date();
    b.setDate(b.getDate() + STAGE_OFFSETS[STAGES[i]]);
    return isoDate(b);
  }
  function shift_schedule(due, days) {
    var d = new Date(due);
    d.setDate(d.getDate() + days);
    return isoDate(d);
  }

  /* ---------- 知识点目录 ---------- */
  function ensure_point(point, unit, page, subject, grade) {
    if (!point) return Promise.resolve();
    return getAll('知识点').then(function (all) {
      var hit = all.find(function (k) {
        return k['知识点'] === point && (grade || 4) === (k['年级'] || 4) && (subject || '数学') === (k['学科'] || '数学');
      });
      if (hit) {
        if (unit && !hit['单元']) { hit['单元'] = unit; return put('知识点', hit); }
        return null;
      }
      return put('知识点', {
        '年级': grade || 4, '学科': subject || '数学', '教材版本': '',
        '单元': unit || '', '知识点': point, '页码': page || '',
        '出现次数': 0, '答错次数': 0, '掌握状态': ''
      });
    });
  }

  /* ---------- 题库统计 ---------- */
  function bank_stats() {
    return getAll('题库').then(function (bank) {
      var t = { 主: 0, 同类: 0, 变式: 0, 验收: 0 };
      var varTotal = 0;
      var pts = {};
      bank.forEach(function (r) {
        t.主++;
        if (r['层'] === 1) t.同类++;
        else if (r['层'] === 2) t.变式++;
        else if (r['层'] === 3) t.验收++;
        pts[r['知识点']] = 1;
        try {
          var vs = JSON.parse(r['变式题'] || '[]');
          varTotal += vs.filter(function (x) { return x && x['题干']; }).length;
        } catch (e) {}
      });
      return {
        '知识点': Object.keys(pts).length, '主': t.主, '同类': t.同类,
        '变式': t.变式, '验收': t.验收, '配套变式': varTotal, '总数': t.主 + varTotal
      };
    });
  }

  /* ---------- 薄弱知识点 ---------- */
  function weak_points(limit) {
    limit = limit || 5;
    return Promise.all([getAll('知识点'), getAll('题库')]).then(function (r) {
      var points = r[0], bank = r[1];
      var cnt = {};
      bank.forEach(function (b) { cnt[b['知识点']] = (cnt[b['知识点']] || 0) + 1; });
      var rows = points.filter(function (k) {
        return (k['年级'] || 4) === 4 && (k['学科'] || '数学') === '数学' && cnt[k['知识点']] > 0;
      }).map(function (k) {
        var appear = k['出现次数'] || 0;
        var err = k['答错次数'] || 0;
        var rate = appear ? (err / appear) : 1.0;
        return {
          '知识点': k['知识点'], '错次': err, '出现': appear,
          '错误率': Math.round(rate * 100) / 100, '题数': cnt[k['知识点']] || 0
        };
      });
      rows.sort(function (a, b) {
        if (b['错次'] !== a['错次']) return b['错次'] - a['错次'];
        if (b['出现'] !== a['出现']) return b['出现'] - a['出现'];
        return a['题数'] - b['题数'];
      });
      return rows.slice(0, limit);
    });
  }

  /* ---------- 抽卷 ---------- */
  function roll_paper(weak, count, kind) {
    count = count || 15;
    return Promise.all([getAll('题库'), getAll('知识点')]).then(function (r) {
      var bank = r[0], points = r[1];
      if (!bank.length) return null;
      var errCnt = {};
      points.forEach(function (k) { errCnt[k['知识点']] = k['答错次数'] || 0; });

      var rows = bank.map(function (b) {
        return Object.assign({}, b, { '错次': errCnt[b['知识点']] || 0 });
      });
      rows.sort(function (a, b) {
        if (b['错次'] !== a['错次']) return b['错次'] - a['错次'];
        if ((b['难度'] || 0) !== (a['难度'] || 0)) return (b['难度'] || 0) - (a['难度'] || 0);
        return (a['编号'] || 0) - (b['编号'] || 0);
      });

      var weakSet = {};
      (weak || []).forEach(function (w) { weakSet[w] = 1; });
      if (Object.keys(weakSet).length) {
        rows.sort(function (a, b) {
          var aw = weakSet[a['知识点']] ? 0 : 1;
          var bw = weakSet[b['知识点']] ? 0 : 1;
          if (aw !== bw) return aw - bw;
          if (b['错次'] !== a['错次']) return b['错次'] - a['错次'];
          return (a['难度'] || 0) - (b['难度'] || 0);
        });
      }

      var quota = { 1: Math.max(1, Math.floor(count * 40 / 100)), 2: Math.max(1, Math.floor(count * 40 / 100)), 3: Math.max(1, Math.floor(count * 20 / 100)) };
      var picked = [], perPoint = {}, pickedIds = {};
      [1, 2, 3].forEach(function (lv) {
        var got = 0;
        for (var i = 0; i < rows.length; i++) {
          if (got >= quota[lv]) break;
          var rr = rows[i];
          if (rr['层'] !== lv || pickedIds[rr['编号']]) continue;
          if ((perPoint[rr['知识点']] || 0) >= 3) continue;
          picked.push(rr); pickedIds[rr['编号']] = 1;
          perPoint[rr['知识点']] = (perPoint[rr['知识点']] || 0) + 1;
          got++;
        }
      });
      for (var j = 0; j < rows.length && picked.length < count; j++) {
        if (!pickedIds[rows[j]['编号']]) { picked.push(rows[j]); pickedIds[rows[j]['编号']] = 1; }
      }
      picked = picked.slice(0, count);

      var paper = picked.map(function (rr) {
        var vs = [];
        try { vs = JSON.parse(rr['变式题'] || '[]'); } catch (e) {}
        return {
          '题库编号': rr['编号'], '题干': rr['题干文本'], '答案': rr['正确答案'] || '',
          '解析': rr['解析'] || '', '知识点': rr['知识点'], '单元': rr['单元'],
          '层': rr['层'], '难度': rr['难度']
        };
      });
      return { '编号': Date.now(), '类型': kind || '小卷', '题目': paper, '创建时间': new Date().toISOString() };
    });
  }

  /* ---------- 变式题 ---------- */
  function variants_for(point, exclude) {
    return getAll('题库').then(function (bank) {
      var out = [];
      bank.filter(function (r) { return r['知识点'] === point; })
        .sort(function (a, b) { return (a['层'] || 0) - (b['层'] || 0) || (a['难度'] || 0) - (b['难度'] || 0) || (a['编号'] || 0) - (b['编号'] || 0); })
        .forEach(function (r) {
          if (exclude && r['编号'] === exclude) return;
          var vs = [];
          try { vs = JSON.parse(r['变式题'] || '[]'); } catch (e) {}
          if (vs && vs[0] && vs[0]['题干']) {
            var v = vs[0];
            out.push({ '题库编号': r['编号'], '题干': v['题干'], '答案': v['答案'] || '', '知识点': point, '单元': r['单元'], '层': v['层'] || 2, '解析': r['解析'] || '' });
          } else {
            out.push({ '题库编号': r['编号'], '题干': r['题干文本'], '答案': r['正确答案'] || '', '知识点': point, '单元': r['单元'], '层': r['层'], '解析': r['解析'] || '' });
          }
        });
      return out;
    });
  }

  /* ---------- 题目相似度匹配 ---------- */
  function similar(a, b) {
    a = String(a || ''); b = String(b || '');
    if (!a || !b) return 0;
    if (a === b) return 1;
    var setB = {};
    for (var i = 0; i < b.length; i++) setB[b[i]] = 1;
    var hit = 0;
    for (var j = 0; j < a.length; j++) if (setB[a[j]]) hit++;
    return (2 * hit) / (a.length + b.length);
  }

  /* ---------- 新增错题 ---------- */
  function add_error_item(kw) {
    kw = kw || {};
    return ensure_point(kw['知识点'] || '', kw['单元'] || '', kw['教材页码'] || '', kw['学科'] || '数学', kw['年级'] || 4)
      .then(function () {
        var today = isoDate(new Date());
        var rec = {
          '录入日期': kw['录入日期'] || today, '年级': kw['年级'] || 4, '学科': kw['学科'] || '数学',
          '单元': kw['单元'] || '', '知识点': kw['知识点'] || '', '教材页码': kw['教材页码'] || '',
          '题型': kw['题型'] || '计算题', '题干文本': kw['题干文本'] || '',
          '原图路径': '', '笔迹图路径': '', '孩子写法': kw['孩子写法'] || '',
          '正确答案': kw['正确答案'] || '', '错在哪一步': kw['错在哪一步'] || '',
          '错因类型': kw['错因类型'] || '',
          '变式题': Array.isArray(kw['变式题']) ? JSON.stringify(kw['变式题']) : (kw['变式题'] || '[]'),
          '三次进度': kw['三次进度'] || '[0,0,0]', '当前阶段': kw['当前阶段'] || '同类',
          '掌握状态': kw['掌握状态'] || '未掌握',
          '待复习日': kw['待复习日'] || shift_schedule(today, 1),
          '待确认': kw['待确认'] || 0, '已确认': kw['已确认'] === undefined ? 1 : kw['已确认'],
          '备注': kw['备注'] || '', '创建时间': new Date().toISOString().slice(0, 19)
        };
        return put('错题', rec).then(function (id) { rec['编号'] = id; return id; });
      });
  }

  /* ---------- 路由：与后端接口一一对应 ---------- */
  var routes = {};

  /* ---------- 孩子端今日清单（与后端 _today 契约一致） ---------- */
  function today_items() {
    var today = isoDate(new Date());
    return getAll('错题').then(function (items) {
      return items.filter(function (it) {
        return it['待复习日'] && it['待复习日'] <= today &&
          it['掌握状态'] !== '已掌握' && it['已确认'] === 1 &&
          String(it['题干文本'] || '') !== '';
      }).sort(function (a, b) {
        if (a['待复习日'] !== b['待复习日']) return a['待复习日'] < b['待复习日'] ? -1 : 1;
        return (a['编号'] || 0) - (b['编号'] || 0);
      });
    });
  }

  function pending_items() {
    var today = isoDate(new Date());
    return getAll('错题').then(function (items) {
      return items.filter(function (it) {
        return it['待复习日'] && it['待复习日'] < today &&
          it['掌握状态'] !== '已掌握' && it['已确认'] === 1;
      }).sort(function (a, b) {
        return a['待复习日'] < b['待复习日'] ? -1 : 1;
      });
    });
  }

  function child_status() {
    return Promise.all([today_items(), pending_items(), getAll('设置')]).then(function (r) {
      var today = r[0], debt = r[1];
      var remind = null;
      r[2].forEach(function (s) { if (s['键'] === '提醒时间') remind = s['值']; });
      return {
        'date': isoDate(new Date()), 'state': '未开始',
        'total': today.length, 'done': 0, 'passed': 0, 'wrong': 0,
        'debt': debt.length
      };
    });
  }

  routes['/today'] = function () {
    return Promise.all([today_items(), pending_items(), child_status()]).then(function (r) {
      var items = r[0], debt = r[1], st = r[2];
      var out = items.map(function (it) {
        var p = progress_of(it);
        var vs = [];
        try { vs = JSON.parse(it['变式题'] || '[]'); } catch (e) {}
        return Object.assign({}, it, {
          '进度': p,
          '已过关': consecutive_pass(p),
          '是欠账': it['待复习日'] < isoDate(new Date()),
          '变式题': vs
        });
      });
      return {
        'items': out,
        'debt': st['debt'],
        '提醒时间': null,
        '今天': isoDate(new Date()),
        '状态': st,
        '批次': null,
        '待订正': []
      };
    });
  };

  routes['/stats'] = function () {
    return Promise.all([getAll('错题'), getAll('知识点'), weak_points(10)]).then(function (r) {
      var items = r[0], points = r[1], weak = r[2];
      var m = { '未掌握': 0, '同类': 0, '变式': 0, '验收': 0 };
      items.forEach(function (it) {
        var st = it['掌握状态'] || '未掌握';
        m[st] = (m[st] || 0) + 1;
      });
      return { '错题总数': items.length, '按阶段': m, '薄弱': weak, '知识点总数': points.length };
    });
  };

  routes['/knowledge'] = function () {
    return getAll('知识点').then(function (pts) {
      return { 'list': pts.sort(function (a, b) { return (a['单元'] || '').localeCompare(b['单元'] || ''); }) };
    });
  };

  routes['/bank'] = function () { return bank_stats(); };

  routes['/weak'] = function () {
    return weak_points(10).then(function (list) { return { 'list': list }; });
  };

  routes['/config'] = function () {
    return { 'pass': ADMIN_PASS, 'remind': '16:30' };
  };

  routes['/item'] = function (data) {
    return getAll('错题').then(function (items) {
      var it = items.find(function (x) { return x['编号'] === Number(data['id']); });
      return it ? { 'found': true, 'item': it } : { 'found': false };
    });
  };

  routes['/todo'] = function (data) {
    if (data && data['item_id'] && data['fix']) {
      return getAll('错题').then(function (items) {
        var it = items.find(function (x) { return x['编号'] === Number(data['item_id']); });
        if (!it) return { 'ok': false };
        it['题干文本'] = data['fix']; it['已确认'] = 1; it['待确认'] = 0;
        return put('错题', it).then(function () { return { 'ok': true }; });
      });
    }
    return getAll('待办').then(function (todos) {
      return { 'list': todos.filter(function (t) { return t['状态'] === '待处理'; }) };
    });
  };

  routes['/debt'] = function () {
    return pending_items().then(function (rows) {
      return { 'items': rows, 'count': rows.length };
    });
  };

  routes['/add'] = function (data) {
    return add_error_item(data).then(function (id) { return { 'ok': true, 'id': id }; });
  };

  routes['/shot'] = function (data) {
    /* 照片存 IndexedDB（不存文件系统），题干留空等识别或家长补 */
    return add_error_item({
      '题干文本': '', '知识点': data['知识点'] || '', '孩子写法': data['孩子写法'] || '',
      '待确认': data['unclear'] ? 1 : 0, '题型': '拍照录入'
    }).then(function (id) {
      return { 'ok': true, 'id': id, '待确认': data['unclear'] ? 1 : 0 };
    });
  };

  routes['/match'] = function (data) {
    var text = String(data['text'] || '').trim();
    if (!text) return { 'found': false, 'reason': '没有输入文字' };
    return getAll('题库').then(function (bank) {
      var best = null, bestScore = 0;
      bank.forEach(function (r) {
        var sc = similar(text, r['题干文本'] || '');
        if (sc > bestScore) { bestScore = sc; best = r; }
      });
      if (!best || bestScore < 0.3) return { 'found': false, 'reason': '没有找到相近的题目' };
      return { 'found': true, 'score': Math.round(bestScore * 100) / 100, 'item': best };
    });
  };

  routes['/answer'] = function (data) {
    /* 孩子提交一道题：只记录，不判分。等全部做完再一起提交给家长。 */
    var itemId = Number(data['item_id']);
    var fixing = !!data['fixing'];
    var mode = data['mode'] || (data['photo'] ? '拍照' : '手写');

    /* ---------- 订正模式：覆盖原来的待批改记录 ---------- */
    if (fixing) {
      return today_batch().then(function (batch) {
        if (!batch) return { 'error': '没有待订正的批次' };
        return getAll('待批改').then(function (details) {
          var rows = details.filter(function (d) { return d['批次编号'] === batch['批次编号']; });
          var target = rows.find(function (r) {
            return r['错题编号'] === itemId && r['批改结果'] === '错';
          });
          if (!target) return { 'error': '这道题不在待订正列表里' };
          target['批改结果'] = '已订正';
          target['批改时间'] = new Date().toISOString().slice(0, 19);
          target['备注'] = '订正已提交';
          var remain = rows.filter(function (r) { return r['批改结果'] === '错'; }).length;
          var totalFix = rows.filter(function (r) { return r['备注'] === '订正已提交'; }).length;
          return put('待批改', target).then(function () {
            batch['状态'] = '待批改';
            return put('作业批次', batch);
          }).then(function () {
            return { 'done': totalFix, 'total': totalFix, 'submitted': remain === 0, 'fixing': true };
          });
        });
      });
    }

    /* ---------- 正常做题 ---------- */
    return Promise.all([today_items(), get_or_create_batch()]).then(function (r) {
      var items = r[0], batchId = r[1];
      return getAll('作业批次').then(function (bl) {
        var b = bl.find(function (x) { return x['批次编号'] === batchId; });
        if (b) { b['总题数'] = items.length; return put('作业批次', b); }
        return null;
      }).then(function () {
        return add_submission(
          batchId, itemId, items.length + 1,
          mode, data['ink'] || '', data['photo'] || '', data['mine'] || '', data['seconds'] || 0
        ).then(function (done) {
          /* 重排题序，保证 1..N */
          return getAll('待批改').then(function (details) {
            var rows = details.filter(function (d) { return d['批次编号'] === batchId; })
              .sort(function (a, b) { return (a['编号'] || 0) - (b['编号'] || 0); });
            var chain = Promise.resolve();
            rows.forEach(function (d, i) {
              chain = chain.then(function () {
                d['题序'] = i + 1;
                return put('待批改', d);
              });
            });
            return chain.then(function () { return done; });
          }).then(function (done) {
            var isLast = done >= items.length;
            if (isLast) {
              return getAll('作业批次').then(function (bl) {
                var b = bl.find(function (x) { return x['批次编号'] === batchId; });
                if (b) {
                  b['状态'] = '待批改';
                  b['提交时间'] = new Date().toISOString().slice(0, 19);
                  return put('作业批次', b);
                }
                return null;
              }).then(function () {
                return { 'done': done, 'total': items.length, 'submitted': true, 'batch': batchId };
              });
            }
            return { 'done': done, 'total': items.length, 'submitted': false, 'batch': batchId };
          });        });
      });
    });
  };

  routes['/submit'] = function (data) {
    /* 全部做完，提交给家长 */
    return today_batch().then(function (b) {
      if (!b) return { 'ok': false };
      b['状态'] = '待批改';
      b['提交时间'] = new Date().toISOString().slice(0, 19);
      return put('作业批次', b).then(function () { return { 'ok': true, 'submitted': true }; });
    });
  };

  routes['/grade'] = function (data) {
    var grades = data['grades'] || [];
    var notes = data['notes'] || {};
    var batchId = Number(data['batch_id']);
    return Promise.all([getAll('待批改'), getAll('错题')]).then(function (r) {
      var details = r[0].filter(function (d) { return d['批次编号'] === batchId; });
      var items = r[1];
      var chain = Promise.resolve();
      var wrongList = [];

      /* 1) 写入批改结果 */
      grades.forEach(function (g) {
        chain = chain.then(function () {
          var d = details.find(function (x) { return x['编号'] === Number(g['编号']); });
          if (!d) return null;
          d['批改结果'] = g['结果'];
          d['批改时间'] = new Date().toISOString().slice(0, 19);
          d['备注'] = notes[String(g['编号'])] || notes[g['编号']] || '';
          return put('待批改', d);
        });
      });
      /* 2) 没判的算对 */
      chain = chain.then(function () {
        var unjudged = details.filter(function (x) { return x['批改结果'] === '待批改'; });
        var c = Promise.resolve();
        unjudged.forEach(function (d) {
          c = c.then(function () {
            d['批改结果'] = '对';
            d['批改时间'] = new Date().toISOString().slice(0, 19);
            return put('待批改', d);
          });
        });
        return c;
      });
      /* 3. 推进三次进度 */
      chain = chain.then(function () {
        return getAll('待批改');
      }).then(function (fresh) {
        var rows = fresh.filter(function (d) { return d['批次编号'] === batchId; })
          .sort(function (a, b) { return (a['题序'] || 0) - (b['题序'] || 0); });
        var c2 = Promise.resolve();
        rows.forEach(function (row) {
          c2 = c2.then(function () {
            var res = row['批改结果'];
            if (res === '已订正') {
              return apply_grade(items, row['错题编号'], true, row['用时秒']);
            }
            var ok = (res === '对');
            if (!ok) wrongList.push(row);
            return apply_grade(items, row['错题编号'], ok, row['用时秒']);
          });
        });
        return c2.then(function () {
          return { rows: rows, wrongList: wrongList };
        });
      });
      /* 4. 批次状态改已批改 */
      chain = chain.then(function (out) {
        return getAll('作业批次').then(function (bl) {
          var b = bl.find(function (x) { return x['批次编号'] === batchId; });
          if (b) {
            b['状态'] = '已批改';
            b['批改时间'] = new Date().toISOString().slice(0, 19);
            return put('作业批次', b);
          }
          return null;
        }).then(function () { return out; });
      });

      return chain.then(function (out) {
        return {
          'ok': true, 'wrong': out.wrongList.length, 'total': out.rows.length,
          '批改结果': out.rows.map(function (x) { return { '编号': x['编号'], '结果': x['批改结果'] }; })
        };
      });
    });
  };

  /* 推进一条错题的三次进度（对应后端 _apply_grade） */
  function apply_grade(items, itemId, correct, seconds) {
    var it = items.find(function (x) { return x['编号'] === Number(itemId); });
    if (!it) return Promise.resolve(null);
    var p = progress_of(it);
    apply_result(p, correct);
    it['三次进度'] = JSON.stringify(p);
    it['当前阶段'] = STAGES[stage_index(p)] || '已掌握';
    it['掌握状态'] = mastered(p) ? '已掌握' : '未掌握';
    it['待复习日'] = next_due_date(p) || it['待复习日'];

    var chain = put('错题', it);
    if (!correct) {
      chain = chain.then(function () {
        return getAll('知识点').then(function (pts) {
          var k = pts.find(function (x) { return x['知识点'] === it['知识点']; });
          if (k) {
            k['答错次数'] = (k['答错次数'] || 0) + 1;
            k['出现次数'] = (k['出现次数'] || 0) + 1;
            return put('知识点', k);
          }
          return null;
        });
      });
    }
    chain = chain.then(function () {
      return put('重做记录', {
        '错题编号': Number(itemId), '结果': correct ? 1 : 0,
        '用时秒': seconds || 0, '时间': new Date().toISOString()
      });
    });
    return chain.then(function () { return { '进度': p, '已过关': consecutive_pass(p) }; });
  }

  routes['/keepfail'] = function (data) {
    return getAll('错题').then(function (items) {
      var chain = Promise.resolve();
      items.forEach(function (it) {
        if (it['知识点'] === data['知识点'] && it['掌握状态'] === '已掌握') {
          it['三次进度'] = '[0,0,0]'; it['当前阶段'] = '同类'; it['掌握状态'] = '未掌握';
          it['待复习日'] = shift_schedule(isoDate(new Date()), 1);
          chain = chain.then(function () { return put('错题', it); });
        }
      });
      return chain.then(function () { return { 'ok': true }; });
    });
  };

  routes['/defer'] = function (data) {
    var ids = data['item_ids'] || [];
    var when = data['when'] || '';
    var days = when === '日' ? 1 : 6;
    var needApprove = !!data['need_approve'];
    return getAll('错题').then(function (items) {
      var moved = [];
      var chain = Promise.resolve();
      ids.forEach(function (iid) {
        chain = chain.then(function () {
          var it = items.find(function (x) { return x['编号'] === Number(iid); });
          if (!it) return null;
          it['待复习日'] = shift_schedule(it['待复习日'] || isoDate(new Date()), days);
          moved.push(it['编号']);
          return put('错题', it);
        });
      });
      return chain.then(function () {
        if (needApprove) {
          return put('待办', { '类型': '延期', '状态': '待处理', '错题编号': ids, '时间': new Date().toISOString(), '理由': data['reason'] || '' })
            .then(function () { return { 'ok': true, 'moved': moved, 'need_approve': true }; });
        }
        return { 'ok': true, 'moved': moved, 'need_approve': false };
      });
    });
  };

  routes['/approve'] = function (data) {
    return getAll('待办').then(function (todos) {
      var t = todos.find(function (x) { return x['编号'] === Number(data['todo_id']); });
      if (!t) return { 'done': false };
      t['状态'] = data['ok'] ? '已同意' : '已拒绝';
      t['处理时间'] = new Date().toISOString().slice(0, 19);
      return put('待办', t).then(function () { return { 'done': true }; });
    });
  };

  routes['/remind'] = function (data) {
    return put('设置', { '键': '提醒时间', '值': data['when'] || '' }).then(function () {
      return { 'when': data['when'] || '' };
    });
  };

  routes['/roll'] = function (data) {
    var kind = data['kind'] || '小卷';
    var count = Number(data['count'] || (kind === '小卷' ? 15 : 10));
    var weakP = null;
    if (data['weak'] !== undefined && data['weak'] !== null) weakP = data['weak'] || [];
    var p = weakP ? Promise.resolve(weakP) : weak_points(6).then(function (l) { return l.map(function (w) { return w['知识点']; }); });
    return p.then(function (w) {
      return roll_paper(w, count, kind).then(function (paper) {
        if (!paper) return { 'error': '题库是空的' };
        return put('试卷', paper).then(function () { return { 'ok': true, 'paper': paper }; });
      });
    });
  };

  routes['/papers'] = function () {
    return getAll('试卷').then(function (list) {
      return { 'list': list.sort(function (a, b) { return (b['编号'] || 0) - (a['编号'] || 0); }).slice(0, 10) };
    });
  };

  routes['/paper'] = function (data) {
    return getAll('试卷').then(function (list) {
      var p = list.find(function (x) { return x['编号'] === Number(data['id']); });
      return p ? { 'found': true, 'paper': p } : { 'found': false };
    });
  };

  routes['/paper/start'] = function (data) {
    return getAll('试卷').then(function (list) {
      var p = list.find(function (x) { return x['编号'] === Number(data['id']); });
      if (!p) return { 'error': '找不到这张卷' };
      var chain = Promise.resolve();
      var ids = [];
      (p['题目'] || []).forEach(function (q) {
        chain = chain.then(function () {
          return add_error_item({
            '题干文本': q['题干'], '正确答案': q['答案'], '知识点': q['知识点'],
            '单元': q['单元'], '题型': '试卷'
          }).then(function (id) { ids.push(id); });
        });
      });
      return chain.then(function () { return { 'ok': true, 'count': ids.length, 'ids': ids }; });
    });
  };

  /* ---------- 批次 ---------- */
  function today_batch() {
    var today = isoDate(new Date());
    return getAll('作业批次').then(function (list) {
      var mine = list.filter(function (b) { return b['日期'] === today; });
      mine.sort(function (a, b) { return (b['批次编号'] || 0) - (a['批次编号'] || 0); });
      return mine[0] || null;
    });
  }

  function get_or_create_batch() {
    return today_batch().then(function (b) {
      if (b) return b['批次编号'];
      var bid = Date.now();
      return put('作业批次', {
        '批次编号': bid, '日期': isoDate(new Date()), '总题数': 0, '已答题数': 0,
        '状态': '进行中', '开始时间': new Date().toISOString().slice(0, 19),
        '提交时间': '', '批改时间': '', '总用时秒': 0
      }).then(function () { return bid; });
    });
  }

  function add_submission(batch_id, item_id, order, mode, ink, photo, mine, seconds) {
    return get_or_create_batch().then(function (bid) {
      return put('待批改', {
        '批次编号': bid, '错题编号': item_id, '题序': order,
        '答题方式': mode || '手写', '笔迹': ink || '', '照片': photo || '',
        '孩子写法': mine || '', '用时秒': seconds || 0, '批改结果': '待批改',
        '批改时间': '', '备注': ''
      }).then(function () {
        return Promise.all([getAll('待批改'), getAll('作业批次')]).then(function (r) {
          /* done = 本批次已提交总数（与后端 add_submission 语义一致） */
          var mine2 = r[0].filter(function (d) { return d['批次编号'] === bid; });
          var done = mine2.length;
          var totalSec = mine2.reduce(function (s, d) { return s + (d['用时秒'] || 0); }, 0);
          var b = r[1].find(function (x) { return x['批次编号'] === bid; });
          if (b) {
            b['已答题数'] = done;
            b['总用时秒'] = totalSec;
            return put('作业批次', b).then(function () { return done; });
          }
          return done;
        });
      });
    });
  }

  routes['/batch'] = function (data) {
    var id = data['id'] !== undefined ? data['id'] : data['批次编号'];
    if (id) {
      return Promise.all([getAll('作业批次'), getAll('待批改'), getAll('错题')]).then(function (r) {
        var b = r[0].find(function (x) { return x['批次编号'] === Number(id); });
        if (!b) return { 'found': false };
        var items = r[1].filter(function (d) { return d['批次编号'] === Number(id); })
          .sort(function (a, b2) { return (a['题序'] || 0) - (b2['题序'] || 0); })
          .map(function (d) {
            var e = r[2].find(function (x) { return x['编号'] === d['错题编号']; }) || {};
            return Object.assign({}, d, {
              '题干文本': e['题干文本'] || '', '正确答案': e['正确答案'] || '',
              '知识点': e['知识点'] || '', '当前阶段': e['当前阶段'] || '',
              '题型': e['题型'] || '', '错在哪一步': e['错在哪一步'] || '',
              '错因类型': e['错因类型'] || '', '单元': e['单元'] || '',
              '原题照片': e['原图路径'] || ''
            });
          });
        var out = Object.assign({}, b, { 'items': items });
        return { 'batch': out };
      });
    }
    return getAll('作业批次').then(function (list) {
      var pending = list.filter(function (b) { return b['状态'] === '待批改'; })
        .sort(function (a, b) { return (b['提交时间'] || '').localeCompare(a['提交时间'] || ''); });
      return { 'list': pending };
    });
  };

  /* ---------- AI 协作（错题 AI 助手用） ---------- */
  routes['/ai/pending'] = function () {
    return Promise.all([getAll('错题'), bank_stats(), weak_points(8)]).then(function (r) {
      var items = r[0].map(function (it) {
        var vs = [];
        try { vs = JSON.parse(it['变式题'] || '[]'); } catch (e) {}
        var o = Object.assign({}, it, { '已有变式题': vs });
        return variants_for(it['知识点']).then(function (vt) {
          o['题库同类题'] = vt.slice(0, 6).map(function (v) { return { '题干': v['题干'], '层': v['层'] }; });
          var wp = r[2].filter(function (w) { return w['知识点'] === it['知识点']; })[0];
          o['该点答错次数'] = wp ? wp['错次'] : 0;
          return o;
        });
      });
      return Promise.all(items).then(function (all) {
        return { 'ok': true, 'items': all, '题库统计': r[1], '薄弱知识点': r[2] };
      });
    });
  };

  routes['/ai/result'] = function (data) {
    return getAll('错题').then(function (items) {
      var it = items.find(function (x) { return x['编号'] === Number(data['编号']); });
      if (!it) return { 'ok': false, 'error': '错题不存在' };
      if (data['变式题']) it['变式题'] = JSON.stringify(data['变式题']);
      if (data['错因类型']) it['错因类型'] = String(data['错因类型']).slice(0, 60);
      if (data['知识点']) it['知识点'] = String(data['知识点']).slice(0, 60);
      if (data['薄弱点分析']) {
        var tag = '【AI 薄弱点分析】' + String(data['薄弱点分析']).slice(0, 600);
        it['备注'] = (it['备注'] ? it['备注'] + '\n' : '') + tag;
      }
      return put('错题', it).then(function () {
        return { 'ok': true, '编号': it['编号'], '变式题数': (data['变式题'] || []).length };
      });
    });
  };

  /* ---------- 对外接口 ---------- */
  function api(path, data, cb, errcb) {
    var qIdx = path.indexOf('?');
    var query = {};
    if (qIdx >= 0) {
      path.slice(qIdx + 1).split('&').forEach(function (kv) {
        var p = kv.split('=');
        if (p[0]) query[decodeURIComponent(p[0])] = decodeURIComponent(p[1] || '');
      });
      path = path.slice(0, qIdx);
    }
    var payload = Object.assign({}, query, data || {});
    var fn = routes[path];
    if (!fn) {
      if (errcb) errcb(new Error('未知接口 ' + path));
      return;
    }
    seed()
      .then(function () { return fn(payload); })
      .then(function (res) { if (cb) cb(res); })
      .catch(function (e) {
        console.error('接口错误', path, e);
        if (errcb) errcb(e);
      });
  }

  /* ---------- 导出给页面用 ---------- */
  window.CuotiLocal = {
    api: api,
    seed: seed,
    algos: {
      progress_of: progress_of, consecutive_pass: consecutive_pass, mastered: mastered,
      stage_index: stage_index, apply_result: apply_result, next_due_date: next_due_date,
      shift_schedule: shift_schedule, weak_points: weak_points, roll_paper: roll_paper,
      bank_stats: bank_stats, variants_for: variants_for, similar: similar
    },
    reset: function () {
      return Promise.all(['错题', '知识点', '题库', '待办', '重做记录', '试卷', '设置', '作业批次', '待批改'].map(clearStore))
        .then(function () { _seeded = false; return seed(); });
    }
  };
})();
