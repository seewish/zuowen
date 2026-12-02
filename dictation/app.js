"use strict";
/* ================= 家默小助手 v3 =================
   多孩子账号 · 教材词库 · 拍照导入(OCR) · 语音录词 · 多模式听写
   · 听写记录(随机重听) · 三态批改(对/错/拿不准) + 拍照对照 · 护眼模式

   v3 变更：
   1. 新增「语音录词」：小朋友念一个词存一段录音，一个语音 = 一个词语，不做文字识别；
      听写时随机排序后直接播放录音。完全离线，主屏图标模式也能用。
   2. 删除英语「拼读字母」——不再朗读字母，杜绝把答案播报出来。
   3. 听写记录详情新增「重新听写」：沿用本批词条、随机打乱次序、生成新记录。
   4. 批改改为三态（对 / 错 / 拿不准），照片常驻对照，识别文字只作提示；
      「拿不准」必须由小朋友手动明确后才结算错词本。
   5. 界面加大：统一大按钮、大字号，减少文字说明。
   错词本规则：写错 +1 次，写对 -1 次，减到 0 自动移出错词本。
   ================================================= */

/* ---------------- 存储 ---------------- */
var LS_KEY = "jiamo_v2";
var AVATARS = ["🧒","👧","👦","🧑","🐱","🐶","🐰","🐼","🦊","🐯","🦁","🐸","🐵","🦄","🐬","🌟","🌈","🍎","🚀","⚽","🎨","🎻","🧸","🌻"];
var db = load();
function uid(){ return Date.now().toString(36) + Math.random().toString(36).slice(2,7); }

function defaultDb(){
  var pid = uid();
  return { ver:3,
    profiles:[{id:pid, name:"孩子", avatar:"🧒"}], currentPid:pid,
    groups:[], lists:[], wrong:{}, history:[],
    settings:{eyeCare:true} };
}
function load(){
  try{
    var d = JSON.parse(localStorage.getItem(LS_KEY));
    if(d && (d.ver === 2 || d.ver === 3) && d.profiles){ d.ver = 3; return d; }
  }catch(e){}
  var d2 = defaultDb();
  /* 从 v1 迁移词表 */
  try{
    var old = JSON.parse(localStorage.getItem("jiamo_v1"));
    if(old && old.lists){
      old.lists.forEach(function(l){
        d2.lists.push({ id:uid(), name:l.name, subject:l.subject, gid:null, builtinKey:null,
          words:(l.words||[]).map(function(w){ return {t:w.t, h:w.h||"", py:"", aid:null}; }),
          created:Date.now() });
      });
    }
  }catch(e){}
  return d2;
}
function save(){ localStorage.setItem(LS_KEY, JSON.stringify(db)); }
function curPid(){ return db.currentPid; }
function curProfile(){ return db.profiles.find(function(p){ return p.id===curPid(); }) || db.profiles[0]; }
function getList(id){ return db.lists.find(function(l){ return l.id===id; }); }
function esc(s){ return String(s==null?"":s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;"); }

/* ---------------- 词条工具 ---------------- */
function isAudio(w){ return !!(w && w.aid); }
function wordKey(w){ return w.aid || w.t; }          /* 错词本索引：语音词条用录音 id，文字词条用文字 */
function wordName(w, i){                              /* 列表里显示的名字 */
  if(isAudio(w)) return w.h || ("语音词条 " + ((typeof i === "number" ? i : 0) + 1));
  return w.t;
}
function audioCount(list){
  return list && list.words ? list.words.filter(isAudio).length : 0;
}

/* ---------------- 语音合成 + 音频解锁 ---------------- */
var voices = [];
function refreshVoices(){ voices = window.speechSynthesis ? speechSynthesis.getVoices() : []; }
if(window.speechSynthesis){
  refreshVoices();
  speechSynthesis.onvoiceschanged = refreshVoices;
}
function pickVoice(lang){
  var exact = voices.filter(function(v){ return v.lang === lang; });
  if(exact.length) return exact[0];
  var pre = lang.split("-")[0];
  var loose = voices.filter(function(v){ return v.lang.indexOf(pre) === 0; });
  return loose.length ? loose[0] : null;
}
function speak(text, lang, rate){
  return new Promise(function(res){
    if(!window.speechSynthesis || !text){ res(); return; }
    var u = new SpeechSynthesisUtterance(text);
    u.lang = lang; u.rate = rate || 0.9; u.pitch = 1;
    var v = pickVoice(lang); if(v) u.voice = v;
    u.onend = u.onerror = function(){ res(); };
    speechSynthesis.speak(u);
  });
}
var SILENT_WAV = "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQAAAAA=";
var curAudio = null;      /* 正在播放的录音，可被 stopSpeak 打断 */
var audioUrlCache = {};   /* aid -> objectURL */
function stopSpeak(){
  if(window.speechSynthesis) speechSynthesis.cancel();
  if(curAudio){
    try{ curAudio.pause(); }catch(e){}
    if(curAudio._fin){ try{ curAudio._fin(); }catch(e){} }
    curAudio = null;
  }
}
function sleep(ms){ return new Promise(function(r){ setTimeout(r, ms); }); }
/* iOS：需在用户手势内解锁一次语音播放 */
function unlockSpeech(){
  if(window.speechSynthesis){
    try{ var u = new SpeechSynthesisUtterance(" "); u.volume = 0; speechSynthesis.speak(u); }catch(e){}
  }
  try{ var c = beep.ctx || (beep.ctx = new (window.AudioContext||window.webkitAudioContext)()); c.resume(); }catch(e){}
  /* 顺便解锁 <audio> 通道，否则之后自动播放录音会被静音策略拦住 */
  try{ var a = new Audio(); a.src = SILENT_WAV; a.volume = 0; a.play().catch(function(){}); }catch(e){}
}
function beep(){
  try{
    var ctx = beep.ctx || (beep.ctx = new (window.AudioContext||window.webkitAudioContext)());
    var o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.value = 880; g.gain.value = 0.08;
    o.connect(g); g.connect(ctx.destination); o.start();
    setTimeout(function(){ o.stop(); }, 120);
  }catch(e){}
}
/* 拼音去声调（供 TTS 近似朗读） */
var TONE_MAP = {"ā":"a","á":"a","ǎ":"a","à":"a","ē":"e","é":"e","ě":"e","è":"e",
  "ī":"i","í":"i","ǐ":"i","ì":"i","ō":"o","ó":"o","ǒ":"o","ò":"o","ū":"u","ú":"u","ǔ":"u","ù":"u",
  "ǖ":"v","ǘ":"v","ǚ":"v","ǜ":"v","ü":"v","ń":"n","ň":"n","ǹ":"n","ḿ":"m"};
function plainPinyin(py){
  var s = py.split("").map(function(ch){ return TONE_MAP[ch] || ch; }).join("");
  return s.replace(/v/g, "yu");
}
function isEnglishWord(t){ return /^[a-zA-Z][a-zA-Z \-']*$/.test(t); }

/* ---------------- 路由 ---------------- */
var VIEWS = ["home","groups","builtin","editor","ocr","rec","setup","play","review","summary","history","hdetail","profile"];
var TABVIEWS = ["home","setup","history","profile"];
function go(v){
  VIEWS.forEach(function(id){ document.getElementById("v-"+id).classList.toggle("on", id===v); });
  document.getElementById("tabbar").style.display = TABVIEWS.indexOf(v)>=0 ? "flex" : "none";
  if(v==="home") renderHome();
  if(v==="groups") renderGroups();
  if(v==="builtin") renderBuiltin();
  if(v==="setup"){ fillGroupSelects(); renderSetup(); }
  if(v==="history") renderHistory();
  if(v==="profile") renderProfile();
  if(v==="ocr"){ fillGroupSelects(); }
  if(v==="rec"){ fillRecGroupSelect(); renderRec(); }
  window.scrollTo(0,0);
}
document.querySelectorAll("#tabbar button").forEach(function(b){
  b.addEventListener("click", function(){ go(b.dataset.v); });
});
function toast(msg){
  var t = document.getElementById("toast");
  t.textContent = msg; t.classList.add("show");
  clearTimeout(t._h); t._h = setTimeout(function(){ t.classList.remove("show"); }, 1900);
}
function paintProfileChips(){
  var p = curProfile() || {name:"孩子", avatar:"🧒"};
  [["home-avatar","home-pname"],["setup-avatar","setup-pname"],["his-avatar","his-pname"]].forEach(function(pair){
    var a = document.getElementById(pair[0]), b = document.getElementById(pair[1]);
    if(a) a.textContent = p.avatar;
    if(b) b.textContent = p.name;
  });
}

/* ---------------- 词库（我的） ---------------- */
var homeFilter = "all";
function renderHome(){
  paintProfileChips();
  var chips = [{v:"all", n:"全部"}, {v:"none", n:"未分组"}].concat(
    db.groups.map(function(g){ return {v:g.id, n:g.name}; }));
  document.getElementById("home-chips").innerHTML = chips.map(function(c){
    return '<button class="chip ' + (homeFilter===c.v?"on":"") + '" onclick="homeFilter=\'' + c.v + '\';renderHome()">' + esc(c.n) + '</button>';
  }).join("");
  var lists = db.lists.filter(function(l){
    if(homeFilter==="all") return true;
    if(homeFilter==="none") return !l.gid;
    return l.gid === homeFilter;
  });
  var box = document.getElementById("home-lists");
  if(!db.lists.length){
    box.innerHTML = '<div class="empty"><div class="big">📚</div>还没有词表<br>「语音录词」「新建词表」「拍照导入」或去「教材词库」添加吧</div>';
    return;
  }
  if(!lists.length){
    box.innerHTML = '<div class="empty">该分组下还没有词表</div>';
    return;
  }
  box.innerHTML = lists.map(function(l){
    var grp = l.gid ? (db.groups.find(function(g){ return g.id===l.gid; })||{}).name : null;
    var wn = wrongCount(l.id);
    var ac = audioCount(l);
    return '<div class="list-item"><div class="info">'
      + '<div class="name">' + esc(l.name) + '</div>'
      + '<span class="badge ' + (l.subject==="chinese"?"yw":"yy") + '">' + (l.subject==="chinese"?"语文":"英语") + '</span>'
      + (ac ? '<span class="badge voice">🎤 语音 ' + ac + '</span>' : '')
      + (grp ? '<span class="badge grp">' + esc(grp) + '</span>' : '')
      + '<div class="mini">' + l.words.length + ' 个词语' + (wn ? ' · 错词 ' + wn : '') + '</div></div>'
      + '<button class="btn green" onclick="quickDictate(\'' + l.id + '\')">听写</button>'
      + '<button class="iconbtn" onclick="openEditor(\'' + l.id + '\')">✎</button>'
      + '<button class="iconbtn" onclick="delList(\'' + l.id + '\')">🗑</button></div>';
  }).join("");
}
function wrongCount(listId){
  var w = (db.wrong[curPid()]||{})[listId];
  return w ? Object.keys(w).length : 0;
}

/* ---------------- 分组 ---------------- */
function renderGroups(){
  var box = document.getElementById("groups-body");
  if(!db.groups.length){
    box.innerHTML = '<div class="empty"><div class="big">🗂</div>还没有分组</div>';
    return;
  }
  box.innerHTML = db.groups.map(function(g){
    var n = db.lists.filter(function(l){ return l.gid===g.id; }).length;
    return '<div class="list-item"><div class="info"><div class="name">' + esc(g.name) + '</div>'
      + '<div class="mini">' + n + ' 个词表</div></div>'
      + '<button class="iconbtn" onclick="renameGroup(\'' + g.id + '\')">✎</button>'
      + '<button class="iconbtn" onclick="delGroup(\'' + g.id + '\')">🗑</button></div>';
  }).join("");
}
function addGroup(){
  var name = document.getElementById("grp-name").value.trim();
  if(!name){ toast("请填写分组名称"); return; }
  db.groups.push({id:uid(), name:name}); save();
  document.getElementById("grp-name").value = "";
  renderGroups(); toast("已添加分组");
}
function renameGroup(id){
  var g = db.groups.find(function(x){ return x.id===id; });
  var name = prompt("修改分组名称", g.name);
  if(name && name.trim()){ g.name = name.trim(); save(); renderGroups(); }
}
function delGroup(id){
  if(!confirm("删除分组？组内词表会移到「未分组」。")) return;
  db.groups = db.groups.filter(function(g){ return g.id!==id; });
  db.lists.forEach(function(l){ if(l.gid===id) l.gid=null; });
  if(homeFilter===id) homeFilter = "all";
  save(); renderGroups();
}
function fillGroupSelects(){
  var opts = '<option value="">未分组</option>' + db.groups.map(function(g){
    return '<option value="' + g.id + '">' + esc(g.name) + '</option>';
  }).join("");
  ["ed-group","ocr-group","rec-group"].forEach(function(id){
    var el = document.getElementById(id);
    if(el) el.innerHTML = opts;
  });
}

/* ---------------- 教材词库 ---------------- */
var blSubject = "chinese";
document.querySelectorAll("#bl-subject button").forEach(function(b){
  b.addEventListener("click", function(){
    blSubject = b.dataset.v;
    document.querySelectorAll("#bl-subject button").forEach(function(x){ x.classList.toggle("on", x===b); });
    renderBuiltin();
  });
});
function renderBuiltin(){
  var lib = (typeof BUILTIN !== "undefined") ? BUILTIN[blSubject] : null;
  var grid = document.getElementById("builtin-grid");
  if(!lib){ grid.innerHTML = '<div class="empty">词库加载失败</div>'; return; }
  grid.innerHTML = lib.map(function(b){
    var added = db.lists.some(function(l){ return l.builtinKey===b.key; });
    var pv = b.words.slice(0, 24).map(function(w){ return esc(w.t); }).join(" · ") + (b.words.length>24 ? " …" : "");
    return '<div class="bcard"><div class="nm">' + esc(b.name) + '</div>'
      + '<div class="mini">' + b.words.length + ' 个词语</div>'
      + '<div class="pv">' + pv + '</div>'
      + (added
        ? '<button class="btn ghost" disabled>✓ 已添加</button>'
        : '<button class="btn primary" onclick="addBuiltin(\'' + b.key + '\')">＋ 添加到我的词库</button>')
      + '</div>';
  }).join("");
}
function addBuiltin(key){
  var all = (BUILTIN.chinese||[]).concat(BUILTIN.english||[]);
  var b = all.find(function(x){ return x.key===key; });
  if(!b) return;
  db.lists.unshift({ id:uid(), name:b.name, subject:(BUILTIN.chinese.indexOf(b)>=0?"chinese":"english"),
    gid:(homeFilter!=="all" && homeFilter!=="none") ? homeFilter : null, builtinKey:b.key,
    words:b.words.map(function(w){ return {t:w.t, h:w.h||"", py:w.py||"", aid:null}; }), created:Date.now() });
  save(); renderBuiltin(); toast("已添加，可在词库中编辑");
}

/* ---------------- 编辑词表 ---------------- */
var edId = null;
var edAudio = [];       /* 编辑中的语音词条 [{aid, h, url}] */
var edAudioDel = [];    /* 保存时要从本地库删掉的录音 id */
function openEditor(id){
  edId = id || null;
  edAudio = []; edAudioDel = [];
  document.getElementById("editor-title").textContent = id ? "编辑词表" : "新建词表";
  var l = id ? getList(id) : null;
  document.getElementById("ed-name").value = l ? l.name : "";
  setSeg("ed-subject", l ? l.subject : "chinese");
  fillGroupSelects();
  document.getElementById("ed-group").value = l && l.gid ? l.gid : "";
  document.getElementById("ed-words").value = l ? l.words.filter(function(w){ return !isAudio(w); }).map(function(w){
    return w.t + (w.h ? " " + w.h : "");
  }).join("\n") : "";
  if(l){
    l.words.filter(isAudio).forEach(function(w){
      edAudio.push({ aid:w.aid, h:w.h||"", url:(audioUrlCache[w.aid] || "") });
    });
    /* 异步取回录音，拿到后再刷新试听按钮 */
    edAudio.forEach(function(e){
      audioGet(e.aid).then(function(blob){
        if(blob && !e.url){ e.url = urlFor(e.aid, blob); }
        renderEdVoice();
      });
    });
  }
  renderEdVoice();
  go("editor");
}
function setSeg(segId, val){
  var root = document.querySelectorAll("#" + segId + " button");
  root.forEach(function(b){ b.classList.toggle("on", b.dataset.v === String(val)); });
}
document.querySelectorAll("#ed-subject button, #ocr-subject button, #rec-subject button, #rec-mode button").forEach(function(b){
  b.addEventListener("click", function(){
    setSeg(b.parentElement.id, b.dataset.v);
    if(b.parentElement.id === "rec-mode") renderRecSaveMode();
  });
});
function segVal(segId){
  var on = document.querySelector("#" + segId + " button.on");
  return on ? on.dataset.v : null;
}
function parseWords(text){
  return text.split(/\n+/).map(function(line){
    line = line.trim().replace(/^[0-9０-９]+[.、．)）]?\s*/, "").replace(/^[•·\-—*]+\s*/, "");
    if(!line) return null;
    var parts = line.split(/[\s,，\t;；]+/);
    var w = { t: parts[0], h:"", py:"", aid:null };
    if(parts.length > 1) w.h = parts.slice(1).join(" ");
    return w;
  }).filter(function(w){ return w && /[A-Za-z\u4e00-\u9fff]/.test(w.t); });
}
function renderEdVoice(){
  var wrap = document.getElementById("ed-voice-wrap");
  var box = document.getElementById("ed-voice-list");
  if(!wrap) return;
  if(!edAudio.length){ wrap.style.display = "none"; box.innerHTML = ""; return; }
  wrap.style.display = "";
  box.innerHTML = edAudio.map(function(e, i){
    return '<div class="voice-row"><div class="no">' + (i+1) + '</div>'
      + '<div class="nm">🎤 ' + (e.h ? esc(e.h) : '<i>语音词条</i>') + '</div>'
      + '<button class="sm-btn" onclick="edPlay(' + i + ')">▶</button>'
      + '<button class="sm-btn" onclick="edRemove(' + i + ')">🗑</button></div>';
  }).join("");
}
function edPlay(i){
  var e = edAudio[i]; if(!e) return;
  if(e.url){ playUrl(e.url); return; }
  audioGet(e.aid).then(function(blob){
    if(!blob){ toast("这段录音找不到了"); return; }
    e.url = urlFor(e.aid, blob); playUrl(e.url);
  });
}
function edRemove(i){
  var e = edAudio[i]; if(!e) return;
  if(!confirm("删掉这段录音？")) return;
  edAudioDel.push(e.aid);
  edAudio.splice(i, 1);
  renderEdVoice();
}
function saveList(){
  var name = document.getElementById("ed-name").value.trim();
  if(!name){ toast("请填写词表名称"); return; }
  var words = parseWords(document.getElementById("ed-words").value);
  edAudio.forEach(function(e){
    words.push({ t:"", h:e.h||"", py:"", aid:e.aid });
  });
  if(!words.length){ toast("请至少输入或录一个词语"); return; }
  var subject = segVal("ed-subject"), gid = document.getElementById("ed-group").value || null;
  edAudioDel.forEach(function(aid){ audioDel(aid); delete audioUrlCache[aid]; });
  if(edId){
    var l = getList(edId);
    l.name = name; l.subject = subject; l.gid = gid; l.words = words;
    var keys = {};
    words.forEach(function(w){ keys[wordKey(w)] = 1; });
    Object.keys(db.wrong).forEach(function(pid){
      var w = db.wrong[pid][edId];
      if(w) for(var k in w){ if(!keys[k]) delete w[k]; }
    });
    toast("已保存");
  }else{
    db.lists.unshift({ id:uid(), name:name, subject:subject, gid:gid, builtinKey:null, words:words, created:Date.now() });
    toast("已创建");
  }
  save(); go("home");
}
function delList(id){
  var l = getList(id); if(!l) return;
  if(!confirm("删除词表「" + l.name + "」？该操作不可恢复。")) return;
  l.words.filter(isAudio).forEach(function(w){ audioDel(w.aid); delete audioUrlCache[w.aid]; });
  db.lists = db.lists.filter(function(x){ return x.id!==id; });
  Object.keys(db.wrong).forEach(function(pid){ delete db.wrong[pid][id]; });
  save(); renderHome(); toast("已删除");
}

/* ---------------- 拍照导入（OCR） ---------------- */
var ocrDataUrl = null;
var pickTarget = "ocr";
function pickPhoto(target){
  pickTarget = target || "ocr";
  var inp = document.getElementById("photo-in");
  inp.value = "";
  inp.click();
}
document.getElementById("photo-in").addEventListener("change", function(){
  var f = this.files[0]; if(!f) return;
  var fr = new FileReader();
  fr.onload = function(){
    if(pickTarget === "ocr"){
      ocrDataUrl = fr.result;
      document.getElementById("ocr-preview").src = ocrDataUrl;
      document.getElementById("ocr-preview-wrap").style.display = "";
      document.getElementById("ocr-result-wrap").style.display = "none";
      document.getElementById("ocr-drop-text").textContent = "已选择照片，可点击重选";
    }else{
      compressDataUrl(fr.result, 1280, 0.72, function(data){
        photoAdd(currentHid(), data).then(function(){
          renderPhotosFor(currentHid());
          toast("照片已保存");
        });
      });
    }
  };
  fr.readAsDataURL(f);
});
function compressDataUrl(dataUrl, maxDim, q, cb){
  var img = new Image();
  img.onload = function(){
    var w = img.width, h = img.height;
    var scale = Math.min(1, maxDim / Math.max(w, h));
    var c = document.createElement("canvas");
    c.width = Math.round(w*scale); c.height = Math.round(h*scale);
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    cb(c.toDataURL("image/jpeg", q));
  };
  img.onerror = function(){ cb(dataUrl); };
  img.src = dataUrl;
}
var tesseractLoading = null;
function loadTesseract(cb){
  if(window.Tesseract) return cb(true);
  if(tesseractLoading){ tesseractLoading.push(cb); return; }
  tesseractLoading = [cb];
  var s = document.createElement("script");
  s.src = "vendor/tesseract.min.js";
  s.onload = function(){ tesseractLoading.forEach(function(f){ f(true); }); tesseractLoading = null; };
  s.onerror = function(){ toast("识别组件加载失败，请检查网络后重试"); tesseractLoading.forEach(function(f){ f(false); }); tesseractLoading = null; };
  document.head.appendChild(s);
}
function newOcrWorker(){
  return Tesseract.createWorker("chi_sim+eng", 1, {
    workerPath: "vendor/worker.min.js",
    corePath: "vendor/",
    langPath: "vendor/lang"
  });
}
async function runOcr(){
  if(!ocrDataUrl){ toast("请先选择照片"); return; }
  var btn = document.getElementById("ocr-run");
  btn.disabled = true; btn.textContent = "⏳ 识别中…";
  var bar = document.getElementById("ocr-bar");
  bar.style.display = ""; bar.querySelector("i").style.width = "5%";
  loadTesseract(async function(ok){
    if(!ok){ btn.disabled=false; btn.textContent="🔍 开始识别"; return; }
    try{
      var worker = await Tesseract.createWorker("chi_sim+eng", 1, {
        workerPath: "vendor/worker.min.js",
        corePath: "vendor/",
        langPath: "vendor/lang",
        logger: function(m){
          if(m.status === "recognizing text") bar.querySelector("i").style.width = Math.round(m.progress*100) + "%";
        }
      });
      var res = await worker.recognize(ocrDataUrl);
      await worker.terminate();
      var text = (res.data.text || "").trim();
      bar.querySelector("i").style.width = "100%";
      if(!text){ toast("没有识别到内容，请拍清楚一点或手动输入"); }
      document.getElementById("ocr-result").value = text;
      var han = (text.match(/[\u4e00-\u9fff]/g)||[]).length;
      var latin = (text.match(/[a-zA-Z]/g)||[]).length;
      setSeg("ocr-subject", latin > han*2 ? "english" : "chinese");
      if(!document.getElementById("ocr-name").value){
        var d0 = new Date();
        document.getElementById("ocr-name").value = "拍照导入 · " + (d0.getMonth()+1) + "月" + d0.getDate() + "日";
      }
      document.getElementById("ocr-result-wrap").style.display = "";
      btn.disabled = false; btn.textContent = "🔍 重新识别";
      toast(text ? "识别完成，请检查修改" : "识别为空");
    }catch(err){
      console.error(err);
      toast("识别失败：" + (err && err.message ? err.message : "未知错误"));
      btn.disabled = false; btn.textContent = "🔍 开始识别";
      bar.style.display = "none";
    }
  });
}
function saveOcrList(){
  var name = document.getElementById("ocr-name").value.trim();
  var words = parseWords(document.getElementById("ocr-result").value);
  if(!words.length){ toast("没有可保存的词语"); return; }
  if(!name){ toast("请填写词表名称"); return; }
  db.lists.unshift({ id:uid(), name:name, subject:segVal("ocr-subject"),
    gid:document.getElementById("ocr-group").value || null, builtinKey:null,
    words:words, created:Date.now() });
  save();
  ocrDataUrl = null;
  document.getElementById("ocr-preview-wrap").style.display = "none";
  document.getElementById("ocr-result-wrap").style.display = "none";
  document.getElementById("ocr-drop-text").textContent = "点击拍照 / 从相册选择";
  toast("已保存词表（" + words.length + " 词）");
  go("home");
}

/* ---------------- 本机存储：照片 + 录音（IndexedDB） ---------------- */
function idbOpen(){
  return new Promise(function(res, rej){
    var r = indexedDB.open("jiamoPhotos", 2);
    r.onupgradeneeded = function(){
      var d = r.result;
      if(!d.objectStoreNames.contains("photos")) d.createObjectStore("photos", {autoIncrement:true});
      if(!d.objectStoreNames.contains("audio")) d.createObjectStore("audio", {keyPath:"aid"});
    };
    r.onsuccess = function(){ res(r.result); };
    r.onerror = function(){ rej(r.error); };
  });
}
async function photoAdd(sid, data){
  var d = await idbOpen();
  return new Promise(function(res, rej){
    var tx = d.transaction("photos", "readwrite");
    tx.objectStore("photos").add({sid:sid, data:data});
    tx.oncomplete = res; tx.onerror = function(){ rej(tx.error); };
  });
}
async function photosOf(sid){
  try{
    var d = await idbOpen();
    return await new Promise(function(res){
      var rq = d.transaction("photos", "readonly").objectStore("photos").getAll();
      rq.onsuccess = function(){ res((rq.result||[]).filter(function(p){ return p.sid===sid; })); };
      rq.onerror = function(){ res([]); };
    });
  }catch(e){ return []; }
}
async function photosDelete(sid){
  try{
    var d = await idbOpen();
    return await new Promise(function(res){
      var tx = d.transaction("photos", "readwrite");
      var st = tx.objectStore("photos");
      st.openCursor().onsuccess = function(e){
        var cur = e.target.result;
        if(cur){ if(cur.value.sid===sid) st.delete(cur.key); cur.continue(); }
      };
      tx.oncomplete = res; tx.onerror = res;
    });
  }catch(e){}
}
/* --- 录音存取 --- */
async function audioPut(aid, blob, mime){
  var d = await idbOpen();
  return new Promise(function(res, rej){
    var tx = d.transaction("audio", "readwrite");
    tx.objectStore("audio").put({aid:aid, blob:blob, mime:mime||blob.type||"audio/mp4"});
    tx.oncomplete = res; tx.onerror = function(){ rej(tx.error); };
  });
}
async function audioGet(aid){
  if(!aid) return null;
  try{
    var d = await idbOpen();
    return await new Promise(function(res){
      var rq = d.transaction("audio", "readonly").objectStore("audio").get(aid);
      rq.onsuccess = function(){ res(rq.result ? rq.result.blob : null); };
      rq.onerror = function(){ res(null); };
    });
  }catch(e){ return null; }
}
async function audioDel(aid){
  if(!aid) return;
  try{
    var d = await idbOpen();
    await new Promise(function(res){
      var tx = d.transaction("audio", "readwrite");
      tx.objectStore("audio").delete(aid);
      tx.oncomplete = res; tx.onerror = res;
    });
  }catch(e){}
}
function urlFor(aid, blob){
  if(audioUrlCache[aid]) return audioUrlCache[aid];
  try{ var u = URL.createObjectURL(blob); audioUrlCache[aid] = u; return u; }
  catch(e){ return ""; }
}
function playUrl(url){
  if(!url) return;
  stopSpeak();
  try{
    var a = new Audio(url);
    curAudio = a;
    a.play().catch(function(){});
  }catch(e){}
}
/* 播放某个语音词条，等它播完（用于听写流程） */
function playClip(aid){
  return new Promise(function(res){
    audioGet(aid).then(function(blob){
      if(!blob){ res(); return; }
      var url = urlFor(aid, blob);
      var a = new Audio(url);
      curAudio = a;
      var done = false;
      var fin = function(){ if(done) return; done = true; if(curAudio === a) curAudio = null; res(); };
      a._fin = fin;
      a.onended = fin;
      a.onerror = fin;
      setTimeout(fin, 10000);   /* 兜底，别卡住整个流程 */
      a.play().catch(fin);
    });
  });
}
function showLightbox(src){
  document.getElementById("lightbox-img").src = src;
  document.getElementById("lightbox").style.display = "flex";
}
async function renderPhotosFor(sid){
  if(!sid) return;
  var photos = await photosOf(sid);
  ["rv-photos", "sm-photos", "hd-photos"].forEach(function(id){
    var el = document.getElementById(id);
    if(el) el.innerHTML = photos.map(function(p){
      return '<img src="' + p.data + '" onclick="showLightbox(this.src)" alt="听写照片">';
    }).join("");
  });
  var thumb = document.getElementById("rv-thumb");
  if(thumb){
    if(photos.length){ thumb.src = photos[photos.length-1].data; thumb.style.display = ""; }
    else thumb.style.display = "none";
  }
  var note = document.getElementById("rv-ocr-note");
  if(note) note.style.display = photos.length ? "" : "none";
}
/* 看这条记录最新上传的照片（放大对照） */
function viewLatestPhoto(){
  var hid = currentHid();
  if(!hid) return;
  photosOf(hid).then(function(ps){
    if(!ps.length){ toast("还没有照片，先拍一张吧"); return; }
    showLightbox(ps[ps.length-1].data);
  });
}
/* 批改时「认一认照片上的字」——只作提示，不作判定 */
function runOcrHint(){
  var hid = currentHid();
  if(!hid){ toast("请先拍照"); return; }
  var el = document.getElementById("rv-ocr-text");
  photosOf(hid).then(function(ps){
    if(!ps.length){ toast("请先拍照"); return; }
    var img = ps[ps.length-1].data;
    el.textContent = "正在认字…（第一次要加载识别组件，稍等一会儿）";
    loadTesseract(function(ok){
      if(!ok) return;
      newOcrWorker().then(async function(worker){
        var res = await worker.recognize(img);
        await worker.terminate();
        el.textContent = (res.data.text || "").trim() || "没认出字，照片拍清楚一点再试试。";
      }).catch(function(e){
        el.textContent = "认字失败：" + (e && e.message ? e.message : "未知错误");
      });
    });
  });
}

/* ---------------- 语音录词 ---------------- */
var rec = {
  supported:false, mr:null, stream:null, chunks:[], mime:"",
  startedAt:0, timer:null, maxTimer:null,
  scrapUrl:null, scrapBlob:null,
  list:[]                                  /* [{aid, blob, url}] */
};
function recSupported(){
  return !!(window.MediaRecorder && navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
}
function pickAudioMime(){
  var cands = ["audio/mp4","audio/webm;codecs=opus","audio/webm","audio/ogg"];
  if(!window.MediaRecorder || !MediaRecorder.isTypeSupported) return "";
  for(var i=0;i<cands.length;i++){ if(MediaRecorder.isTypeSupported(cands[i])) return cands[i]; }
  return "";
}
function openRecPage(){
  rec.supported = recSupported();
  go("rec");
  if(!rec.supported){
    var e = document.getElementById("rec-err");
    e.style.display = "";
    e.innerHTML = "这台设备的浏览器不支持录音（需要 Safari 或 Chrome）。<br>可以先用「新建词表」打字，或用「拍照导入」。";
    document.getElementById("rec-mic").disabled = true;
  }else{
    document.getElementById("rec-err").style.display = "none";
    document.getElementById("rec-mic").disabled = false;
  }
}
function micTap(){
  if(rec.mr){ endRec(); return; }
  if(rec.scrapBlob) return;         /* 待确认状态，先点「就是它」或「重说」 */
  beginRec();
}
async function beginRec(){
  stopSpeak();
  try{
    rec.stream = await navigator.mediaDevices.getUserMedia({audio:true});
  }catch(err){
    var e = document.getElementById("rec-err");
    e.style.display = "";
    e.innerHTML = "听不到麦克风。请在 设置 → Safari → 麦克风 里允许，然后重新打开这个页面。";
    return;
  }
  document.getElementById("rec-err").style.display = "none";
  rec.mime = pickAudioMime();
  try{
    rec.mr = rec.mime ? new MediaRecorder(rec.stream, {mimeType:rec.mime}) : new MediaRecorder(rec.stream);
  }catch(err){
    try{ rec.mr = new MediaRecorder(rec.stream); }catch(e2){ toast("没法开始录音"); return; }
  }
  rec.chunks = [];
  rec.mr.ondataavailable = function(ev){ if(ev.data && ev.data.size) rec.chunks.push(ev.data); };
  rec.mr.onstop = function(){ finishRec(); };
  rec.startedAt = Date.now();
  rec.mr.start();
  document.getElementById("rec-mic").classList.add("on");
  document.getElementById("rec-txt").textContent = "我在听…说完了点我停";
  document.getElementById("rec-hint").textContent = "念一个词语就行，最多 8 秒。";
  var tEl = document.getElementById("rec-timer");
  tEl.style.display = "";
  rec.timer = setInterval(function(){
    var s = (Date.now() - rec.startedAt) / 1000;
    tEl.textContent = s.toFixed(1) + '"';
  }, 100);
  rec.maxTimer = setTimeout(function(){ if(rec.mr) endRec(); }, 8000);
}
function endRec(){
  clearTimeout(rec.maxTimer);
  clearInterval(rec.timer);
  if(rec.mr && rec.mr.state !== "inactive"){
    try{ rec.mr.stop(); }catch(e){ finishRec(); return; }
  }else{
    finishRec();
  }
}
function finishRec(){
  var mic = document.getElementById("rec-mic");
  mic.classList.remove("on");
  document.getElementById("rec-timer").style.display = "none";
  if(rec.stream){ rec.stream.getTracks().forEach(function(t){ try{ t.stop(); }catch(e){} }); rec.stream = null; }
  rec.mr = null;
  var dur = Date.now() - rec.startedAt;
  var mime = rec.mime || "audio/mp4";
  var blob = new Blob(rec.chunks, {type:mime});
  rec.chunks = [];
  if(dur < 450 || blob.size < 800){
    document.getElementById("rec-txt").textContent = "点我，念一个词";
    document.getElementById("rec-hint").textContent = "刚才太短了，再说一遍吧。";
    toast("没听清，再来一次");
    return;
  }
  rec.scrapBlob = blob;
  if(rec.scrapUrl){ try{ URL.revokeObjectURL(rec.scrapUrl); }catch(e){} }
  rec.scrapUrl = URL.createObjectURL(blob);
  document.getElementById("rec-txt").textContent = "录好了";
  document.getElementById("rec-hint").textContent = "";
  document.getElementById("rec-preview").style.display = "";
  playUrl(rec.scrapUrl);
}
function playPreview(){ if(rec.scrapUrl) playUrl(rec.scrapUrl); }
function redoRec(){
  document.getElementById("rec-preview").style.display = "none";
  document.getElementById("rec-txt").textContent = "点我，念一个词";
  document.getElementById("rec-hint").textContent = "这次念清楚一点点。";
  if(rec.scrapUrl){ try{ URL.revokeObjectURL(rec.scrapUrl); }catch(e){} }
  rec.scrapUrl = null; rec.scrapBlob = null;
}
function keepRec(){
  if(!rec.scrapBlob) return;
  var aid = "a" + uid();
  rec.list.push({ aid:aid, blob:rec.scrapBlob, url:rec.scrapUrl });
  rec.scrapBlob = null; rec.scrapUrl = null;
  document.getElementById("rec-preview").style.display = "none";
  document.getElementById("rec-txt").textContent = "点我，念下一个";
  document.getElementById("rec-hint").textContent = "接着念下一个词。";
  renderRec();
}
/* 已录列表的读音缓存，供列表试听 */
var recPlayCache = {};
function renderRec(){
  document.getElementById("rec-n").textContent = rec.list.length;
  document.getElementById("rec-cnt").textContent = rec.list.length;
  var box = document.getElementById("rec-list");
  if(!rec.list.length){
    box.innerHTML = '<div class="mini">还没有录音，点上面的麦克风开始吧。</div>';
    return;
  }
  box.innerHTML = rec.list.map(function(e, i){
    return '<div class="voice-row"><div class="no">' + (i+1) + '</div>'
      + '<div class="nm">🎤 语音词条 ' + (i+1) + '</div>'
      + '<button class="sm-btn" onclick="recPlay(' + i + ')">▶</button>'
      + '<button class="sm-btn" onclick="recDrop(' + i + ')">🗑</button></div>';
  }).join("");
}
function recPlay(i){
  var e = rec.list[i]; if(!e) return;
  if(!e.url) e.url = URL.createObjectURL(e.blob);
  playUrl(e.url);
}
function recDrop(i){
  var e = rec.list[i]; if(!e) return;
  if(!confirm("删掉第 " + (i+1) + " 段录音？")) return;
  if(e.url){ try{ URL.revokeObjectURL(e.url); }catch(err){} }
  rec.list.splice(i, 1);
  renderRec();
}
function clearRec(){
  if(!rec.list.length) return;
  if(!confirm("清空这次录的所有录音？")) return;
  rec.list.forEach(function(e){ if(e.url){ try{ URL.revokeObjectURL(e.url); }catch(err){} } });
  rec.list = [];
  renderRec();
}
function exitRec(){
  if(rec.list.length && !confirm("离开会丢掉这次录的 " + rec.list.length + " 段录音，确定？")) return;
  rec.list.forEach(function(e){ if(e.url){ try{ URL.revokeObjectURL(e.url); }catch(err){} } });
  rec.list = [];
  redoRec();
  go("home");
}
function fillRecGroupSelect(){
  fillGroupSelects();
  var sel = document.getElementById("rec-append-list");
  if(sel) sel.innerHTML = db.lists.length
    ? db.lists.map(function(l){ return '<option value="' + l.id + '">' + esc(l.name) + '</option>'; }).join("")
    : '<option value="">（还没有词表）</option>';
}
function renderRecSaveMode(){
  var m = segVal("rec-mode");
  document.getElementById("rec-new-wrap").style.display = m === "new" ? "" : "none";
  document.getElementById("rec-append-wrap").style.display = m === "append" ? "" : "none";
}
function openRecSave(){
  if(!rec.list.length){ toast("还没有录音呢"); return; }
  var box = document.getElementById("rec-save");
  box.style.display = "";
  renderRecSaveMode();
  var d0 = new Date();
  var nm = document.getElementById("rec-name");
  if(!nm.value) nm.value = (d0.getMonth()+1) + "月" + d0.getDate() + "日 语音听写";
  box.scrollIntoView({behavior:"smooth"});
}
async function saveRecList(){
  if(!rec.list.length){ toast("还没有录音呢"); return; }
  var mode = segVal("rec-mode");
  var words = [];
  for(var i=0;i<rec.list.length;i++){
    var e = rec.list[i];
    await audioPut(e.aid, e.blob, e.blob.type);
    words.push({ t:"", h:"", py:"", aid:e.aid });
  }
  if(mode === "append"){
    var lid = document.getElementById("rec-append-list").value;
    var l = getList(lid);
    if(!l){ toast("请选择要加入的词表"); return; }
    l.words = l.words.concat(words);
    toast("已加入「" + l.name + "」" + words.length + " 个语音词条");
  }else{
    var name = document.getElementById("rec-name").value.trim();
    if(!name){ toast("请填写词表名称"); return; }
    db.lists.unshift({ id:uid(), name:name, subject:segVal("rec-subject"),
      gid:document.getElementById("rec-group").value || null, builtinKey:null,
      words:words, created:Date.now() });
    toast("已保存词表（" + words.length + " 个语音词条）");
  }
  save();
  rec.list = [];
  document.getElementById("rec-save").style.display = "none";
  document.getElementById("rec-name").value = "";
  renderRec();
  go("home");
}

/* ---------------- 听写设置 ---------------- */
var ssetup = { scope:"new", modeCn:"word", modeEn:"en", shuffle:true, repeat:2, sec:15, rate:0.9, __v3:1 };
try{
  var ss = JSON.parse(localStorage.getItem("jiamo_setup"));
  if(ss){
    var wasV3 = !!ss.__v3;
    Object.assign(ssetup, ss);
    delete ssetup.spell;      /* v3：拼读字母已移除 */
    if(!wasV3){ ssetup.shuffle = true; ssetup.__v3 = 1; saveSetup(); }   /* v3 起默认随机顺序 */
  }
}catch(e){}
function saveSetup(){ localStorage.setItem("jiamo_setup", JSON.stringify(ssetup)); }
function quickDictate(id){ ssetup.listId = id; go("setup"); }
function renderSetup(){
  paintProfileChips();
  var sel = document.getElementById("setup-list");
  if(!db.lists.length){
    sel.innerHTML = '<option value="">（请先在词库中添加词表）</option>';
    document.getElementById("scope-info").textContent = "";
    return;
  }
  sel.innerHTML = db.lists.map(function(l){
    var ac = audioCount(l);
    return '<option value="' + l.id + '">' + (l.subject==="chinese"?"【语文】":"【英语】") + " " + esc(l.name)
      + "（" + l.words.length + "词" + (ac ? "·语音" + ac : "") + "）</option>";
  }).join("");
  if(ssetup.listId && getList(ssetup.listId)) sel.value = ssetup.listId;
  else { sel.value = db.lists[0].id; ssetup.listId = db.lists[0].id; }
  setSeg("st-scope", ssetup.scope);
  document.getElementById("st-shuffle").classList.toggle("on", ssetup.shuffle);
  document.getElementById("st-repeat-v").textContent = ssetup.repeat;
  document.getElementById("st-sec-v").textContent = ssetup.sec;
  setSeg("st-rate", ssetup.rate);
  renderScope();
  var zh = pickVoice("zh-CN"), en = pickVoice("en-US");
  var warn = document.getElementById("voice-warn");
  warn.textContent = (!zh || !en) ? "⚠️ 当前设备缺少中文或英文语音，请在 设置→辅助功能→朗读内容 中下载语音" : "朗读正常 · 请保持音量开启";
  warn.style.color = (!zh || !en) ? "var(--red)" : "";
}
function currentList(){
  return getList(document.getElementById("setup-list").value) || getList(ssetup.listId);
}
function scopeCounts(list){
  var wb = (db.wrong[curPid()]||{})[list.id] || {};
  var wrong = list.words.filter(function(w){ return wb[wordKey(w)]; }).length;
  return { fresh: list.words.length - wrong, wrong: wrong };
}
function renderScope(){
  var list = currentList();
  var info = document.getElementById("scope-info");
  if(!list){ info.textContent = ""; return; }
  var c = scopeCounts(list);
  var ac = audioCount(list);
  info.textContent = "新词（没写错过）" + c.fresh + " 个 · 错词 " + c.wrong + " 个"
    + (ac ? " · 其中 " + ac + " 个语音词条会直接播录音" : "");
  var modeSeg = document.getElementById("st-mode");
  var wrap = document.getElementById("mode-wrap");
  var onlyVoice = ac > 0 && ac === list.words.length;
  if(onlyVoice){
    /* 全是语音词条，没有播报方式可选 */
    wrap.style.display = "none";
  }else{
    wrap.style.display = "";
    var mode = list.subject==="chinese" ? ssetup.modeCn : ssetup.modeEn;
    if(list.subject==="chinese"){
      document.getElementById("mode-label").textContent = "播报方式（语文）";
      modeSeg.innerHTML = '<button data-v="word">读词语</button><button data-v="pinyin">读拼音</button><button data-v="wordPy">读词＋显示拼音</button>';
    }else{
      document.getElementById("mode-label").textContent = "播报方式（英语）";
      modeSeg.innerHTML = '<button data-v="en">读英文</button><button data-v="zh">读中文释义</button>';
    }
    setSeg("st-mode", mode);
    modeSeg.querySelectorAll("button").forEach(function(b){
      b.onclick = function(){
        setSeg("st-mode", b.dataset.v);
        if(list.subject==="chinese") ssetup.modeCn = b.dataset.v; else ssetup.modeEn = b.dataset.v;
        saveSetup();
      };
    });
  }
}
document.querySelectorAll("#st-scope button").forEach(function(b){
  b.addEventListener("click", function(){
    ssetup.scope = b.dataset.v; saveSetup();
    setSeg("st-scope", b.dataset.v);
  });
});
document.getElementById("st-shuffle").addEventListener("click", function(){
  this.classList.toggle("on");
  ssetup.shuffle = this.classList.contains("on");
  saveSetup();
});
function stepN(k, d){
  var min = k==="repeat" ? 1 : 5, max = k==="repeat" ? 5 : 300;
  ssetup[k] = Math.min(max, Math.max(min, ssetup[k] + d));
  document.getElementById("st-" + k + "-v").textContent = ssetup[k];
  saveSetup();
}
document.querySelectorAll("#st-rate button").forEach(function(b){
  b.addEventListener("click", function(){
    setSeg("st-rate", b.dataset.v);
    ssetup.rate = parseFloat(b.dataset.v); saveSetup();
  });
});
function scopeWords(list, scope){
  var wb = (db.wrong[curPid()]||{})[list.id] || {};
  var wrong = list.words.filter(function(w){ return wb[wordKey(w)]; });
  if(scope === "wrong") return wrong;
  var fresh = list.words.filter(function(w){ return !wb[wordKey(w)]; });
  if(scope === "new") return fresh;
  return wrong.concat(fresh);
}

/* ---------------- 听写会话 ---------------- */
var sess = null;
function paintHint(w){
  var box = document.getElementById("pl-hint");
  /* 英语「读英文」模式时，中文释义作为辅助提示显示（不含拼写答案） */
  var show = w && w.h && !isAudio(w) && sess && sess.subject === "english" && sess.mode === "en";
  box.style.display = show ? "" : "none";
  box.textContent = show ? "释义：" + w.h : "";
}
function promptText(w){
  if(!w || !sess || isAudio(w)) return null;
  if(sess.subject === "chinese"){
    if((sess.mode === "pinyin" || sess.mode === "wordPy") && w.py) return w.py;
  }else{
    if(sess.mode === "zh" && w.h) return w.h;
  }
  return null;
}
function newSession(list, title, words, subject, mode, shuffle, scope){
  var o = words.slice();
  if(shuffle){ for(var i=o.length-1;i>0;i--){ var j=Math.floor(Math.random()*(i+1)); var t=o[i]; o[i]=o[j]; o[j]=t; } }
  return { list:list, title:title, subject:subject, mode:mode, order:o, scope:scope||ssetup.scope,
           idx:0, timer:null, left:0, paused:false, seq:0, histId:null };
}
function launchSession(list, title, words, subject, mode, shuffle, scope){
  unlockSpeech();
  sess = newSession(list, title, words, subject, mode, shuffle, scope);
  go("play");
  document.getElementById("pl-listname").textContent = sess.title;
  document.getElementById("pl-word").textContent = "请准备好纸笔";
  paintHint(null);
  setRing(1); document.getElementById("pl-timer").textContent = "–";
  document.getElementById("pl-pause").textContent = "⏸ 暂停";
  updatePlayHead();
  setTimeout(currentWord, 900);
}
function startPlay(){
  var list = currentList();
  if(!list){ toast("请先在词库中添加词表"); go("home"); return; }
  var subject = list.subject;
  var mode = subject==="chinese" ? ssetup.modeCn : ssetup.modeEn;
  var words = scopeWords(list, ssetup.scope);
  if(!words.length){
    toast("该范围内没有词语，换个范围试试");
    return;
  }
  ssetup.listId = list.id; saveSetup();
  launchSession(list, list.name, words, subject, mode, ssetup.shuffle, ssetup.scope);
}
function updatePlayHead(){
  document.getElementById("pl-count").textContent = "第 " + (sess.idx+1) + " / " + sess.order.length + " 个";
  document.getElementById("pl-bar").style.width = (sess.idx/sess.order.length*100) + "%";
}
async function currentWord(){
  if(!sess || sess.paused) return;
  var S = sess;                     /* 固定住本次会话，防止旧会话的链漂到新会话 */
  var myseq = S.seq;
  var alive = function(){ return sess === S && S.seq === myseq && !S.paused; };
  var w = S.order[S.idx];
  stopSpeak();
  var prompt = promptText(w);
  document.getElementById("pl-word").textContent = isAudio(w) ? "🎧 听录音，写出词语" : (prompt || "🎧 正在朗读…");
  paintHint(w);
  if(isAudio(w)){
    /* 语音词条：直接播放小朋友自己录的那段录音，不朗读、不拼写 */
    for(var k=0;k<ssetup.repeat;k++){
      await playClip(w.aid);
      if(!alive()) return;
      if(k < ssetup.repeat-1){ await sleep(420); if(!alive()) return; }
    }
    document.getElementById("pl-word").textContent = "✍️ 请书写";
    startTimer(S, ssetup.sec);
    return;
  }
  /* 文字词条：用语音合成朗读 */
  var spoken = w.t;
  var lang = isEnglishWord(w.t) ? "en-US" : "zh-CN";
  if(S.subject === "chinese"){
    if(S.mode === "pinyin" && w.py){ spoken = plainPinyin(w.py); lang = "en-US"; }
  }else{
    if(S.mode === "zh" && w.h){ spoken = w.h; lang = "zh-CN"; }
  }
  for(var i=0;i<ssetup.repeat;i++){
    await speak(spoken, lang, S.subject==="chinese" && S.mode==="pinyin" ? 0.75 : ssetup.rate);
    if(!alive()) return;
    if(i < ssetup.repeat-1){ await sleep(500); if(!alive()) return; }
  }
  if(!prompt) document.getElementById("pl-word").textContent = "✍️ 请书写";
  startTimer(S, ssetup.sec);
}
function startTimer(S, sec){
  clearInterval(S.timer);
  S.left = sec;
  paintTimer(S);
  S.timer = setInterval(function(){
    if(sess !== S || S.paused) return;
    S.left--;
    paintTimer(S);
    if(S.left <= 3 && S.left > 0) beep();
    if(S.left <= 0) step(1, true);
  }, 1000);
}
function paintTimer(S){
  S = S || sess;
  if(!S) return;
  document.getElementById("pl-timer").textContent = S.left;
  setRing(S.left / Math.max(ssetup.sec,1));
}
function setRing(p){ document.getElementById("pl-ring").style.setProperty("--p", Math.max(0, Math.min(1, p))); }
function replay(){
  if(!sess) return;
  clearInterval(sess.timer); sess.seq++; stopSpeak();
  currentWord();
}
function step(d, auto){
  if(!sess) return;
  clearInterval(sess.timer); stopSpeak(); sess.seq++;
  sess.idx += d;
  if(sess.idx >= sess.order.length){
    if(auto) finishPlay();
    else { sess.idx = sess.order.length - 1; currentWord(); }
    return;
  }
  if(sess.idx < 0) sess.idx = 0;
  updatePlayHead();
  currentWord();
}
function togglePause(){
  if(!sess) return;
  sess.paused = !sess.paused;
  var b = document.getElementById("pl-pause");
  if(sess.paused){
    b.textContent = "▶ 继续";
    sess.seq++; stopSpeak(); clearInterval(sess.timer);
    document.getElementById("pl-timer").textContent = "⏸";
  }else{
    b.textContent = "⏸ 暂停";
    currentWord();
  }
}
function confirmStop(){
  if(confirm("提前结束这次听写，去批改？")) finishPlay();
}
function finishPlay(){
  clearInterval(sess.timer); stopSpeak(); sess.seq++;
  var entry = { id:uid(), pid:curPid(), listId:sess.list ? sess.list.id : null,
    listName:sess.title, subject:sess.subject, scope:sess.scope, mode:sess.mode,
    date:Date.now(), settleLog:[],
    words:sess.order.map(function(w){ return {t:w.t, h:w.h||"", py:w.py||"", aid:w.aid||"", ok:null}; }) };
  db.history.unshift(entry);
  if(db.history.length > 50){
    var removed = db.history.splice(50);
    removed.forEach(function(r){ photosDelete(r.id); });
  }
  save();
  sess.histId = entry.id;
  startReview(entry, true);
}

/* ---------------- 批改（三态：对 / 错 / 拿不准） ---------------- */
var rv = null;
var curHidValue = null;
function currentHid(){ return curHidValue || (sess && sess.histId); }
function startReview(entry, live){
  rv = { items:entry.words, idx:0, hid:entry.id, live:!!live,
         lid:entry.listId, subject:entry.subject, entry:entry };
  curHidValue = entry.id;
  var ocrTxt = document.getElementById("rv-ocr-text");
  if(ocrTxt) ocrTxt.textContent = "";
  go("review");
  paintReview();
  renderPhotosFor(entry.id);
}
function paintReview(){
  var w = rv.items[rv.idx];
  document.getElementById("rv-count").textContent = "第 " + (rv.idx+1) + " / " + rv.items.length + " 个";
  var wordEl = document.getElementById("rv-word");
  var pyEl = document.getElementById("rv-py");
  var hintEl = document.getElementById("rv-hint");
  if(isAudio(w)){
    wordEl.textContent = "🎤 语音词条";
    pyEl.textContent = w.h || "";
    hintEl.textContent = "对照你写的，听一遍录音再判断";
  }else{
    wordEl.textContent = w.t;
    pyEl.textContent = w.py || "";
    hintEl.textContent = w.h ? "释义：" + w.h : "";
  }
  paintAllWords();
}
function replayReviewWord(){
  if(!rv) return;
  var w = rv.items[rv.idx];
  if(isAudio(w)){ playClip(w.aid); return; }
  if(rv.subject === "english" && rv.entry.mode === "zh" && w.h) speak(w.h, "zh-CN", ssetup.rate);
  else speak(w.t, isEnglishWord(w.t) ? "en-US" : "zh-CN", ssetup.rate);
}
function mark(ok){
  if(!rv || rv.idx >= rv.items.length) return;
  rv.items[rv.idx].ok = ok;
  rv.idx++;
  if(rv.idx >= rv.items.length){ showSummary(); }
  else { paintReview(); }
  save();
}
function markOf(i, ok){
  if(!rv) return;
  rv.items[i].ok = ok;
  save();
  showSummary();
}
function toggleAllWords(){
  var el = document.getElementById("rv-all");
  if(!el) return;
  el.style.display = el.style.display === "none" ? "" : "none";
  paintAllWords();
}
function markBadge(ok){
  if(ok === true) return '<span class="mk ok">✓ 对</span>';
  if(ok === false) return '<span class="mk no">✗ 错</span>';
  if(ok === "unsure") return '<span class="mk un">🤔 拿不准</span>';
  return '<span class="mk none">未批</span>';
}
function paintAllWords(){
  var el = document.getElementById("rv-all");
  if(!el || !rv) return;
  el.innerHTML = rv.items.map(function(w, i){
    var nm = isAudio(w)
      ? '🎤 <span style="color:var(--sub)">' + esc(w.h || ("语音词条 " + (i+1))) + '</span>'
      : esc(w.t) + (w.h ? ' <span style="color:var(--sub);font-size:14px">' + esc(w.h) + '</span>' : '');
    return '<li><span>' + (i+1) + '. ' + nm + '</span>' + markBadge(w.ok) + '</li>';
  }).join("");
}
/* 错词本结算：写错 +1 次，写对 -1 次，减到 0 就移出错词本。可反复调用，不会重复计数。 */
function applyDelta(wb, k, d, meta){
  var it = wb[k];
  if(!it){
    if(d <= 0) return;
    it = wb[k] = {c:0, h:(meta && meta.h) || "", py:(meta && meta.py) || ""};
  }
  it.c += d;
  if(it.c <= 0) delete wb[k];
}
function syncWrong(){
  if(!rv || !rv.live || !rv.lid) return;
  if(!db.wrong[curPid()]) db.wrong[curPid()] = {};
  var wb = db.wrong[curPid()][rv.lid] || (db.wrong[curPid()][rv.lid] = {});
  var e = rv.entry;
  (e.settleLog||[]).forEach(function(x){ applyDelta(wb, x.k, -x.d, x); });
  e.settleLog = [];
  rv.items.forEach(function(w){
    var k = wordKey(w);
    if(w.ok === false){
      applyDelta(wb, k, 1, w);
      e.settleLog.push({k:k, d:1, h:w.h, py:w.py});
    }else if(w.ok === true && wb[k]){
      applyDelta(wb, k, -1, w);
      e.settleLog.push({k:k, d:-1, h:w.h, py:w.py});
    }
  });
  save();
}
function showSummary(){
  var items = rv.items;
  var right = items.filter(function(w){ return w.ok === true; }).length;
  var wrongs = items.filter(function(w){ return w.ok === false; });
  var pending = [];
  items.forEach(function(w, i){ if(w.ok === null || w.ok === "unsure") pending.push(i); });

  document.getElementById("sm-total").textContent = items.length;
  document.getElementById("sm-right").textContent = right;
  document.getElementById("sm-wrong").textContent = wrongs.length;
  document.getElementById("sm-unsure").textContent = pending.length;

  var pendBox = document.getElementById("sm-pending");
  var finalBox = document.getElementById("sm-final");
  var title = document.getElementById("sm-title");

  if(pending.length){
    title.textContent = "还有 " + pending.length + " 个没定 🤔";
    pendBox.style.display = "";
    finalBox.style.display = "none";
    document.getElementById("sm-pending-list").innerHTML = pending.map(function(i){
      var w = items[i];
      var nm = isAudio(w) ? ("🎤 " + esc(w.h || ("语音词条 " + (i+1)))) : esc(w.t);
      return '<div class="pend-item"><div class="w">' + (i+1) + '. ' + nm
        + '</div><div class="row">'
        + '<button class="btn green" onclick="markOf(' + i + ',true)">✓ 对</button>'
        + '<button class="btn red" onclick="markOf(' + i + ',false)">✗ 错</button>'
        + '</div></div>';
    }).join("");
  }else{
    title.textContent = wrongs.length ? "听写完成 🎉" : "全对，太棒了 🎉";
    pendBox.style.display = "none";
    finalBox.style.display = "";
    document.getElementById("sm-wrong-title").textContent = wrongs.length
      ? "✗ 写错的词已记进错词本："
      : "这次没有写错的词～";
    document.getElementById("sm-list").innerHTML = wrongs.length
      ? wrongs.map(function(w, i){
          var nm = isAudio(w) ? ("🎤 " + esc(w.h || ("语音词条 " + (i+1)))) : esc(w.t);
          return '<li><span>' + nm + '</span>' + markBadge(false) + '</li>';
        }).join("")
      : '<li style="justify-content:center;border:none">全部写对，真厉害！🎉</li>';
    document.getElementById("sm-retry-wrong").style.display = wrongs.length ? "" : "none";
  }
  syncWrong();
  renderPhotosFor(rv.hid);
  go("summary");
}
function retryWrong(){
  var wrongs = rv.items.filter(function(w){ return w.ok === false; });
  if(!wrongs.length) return;
  var words = wrongs.map(function(w){ return {t:w.t, h:w.h, py:w.py, aid:w.aid||"", _lid:rv.lid}; });
  var subject = rv.subject;
  var mode = subject==="chinese" ? ssetup.modeCn : ssetup.modeEn;
  launchSession({id:rv.lid}, "错词重听 · " + (rv.entry ? rv.entry.listName : ""), words, subject, mode, ssetup.shuffle, "wrong");
}

/* ---------------- 记录 ---------------- */
function fmtTime(ts){
  var d = new Date(ts);
  return (d.getMonth()+1) + "月" + d.getDate() + "日 " + String(d.getHours()).padStart(2,"0") + ":" + String(d.getMinutes()).padStart(2,"0");
}
function renderHistory(){
  paintProfileChips();
  var box = document.getElementById("history-body");
  var items = db.history.filter(function(h){ return h.pid === curPid(); });
  if(!items.length){
    box.innerHTML = '<div class="empty"><div class="big">🗓</div>还没有听写记录<br>完成一次听写后会记下播报顺序和批改结果</div>';
    return;
  }
  box.innerHTML = items.map(function(h){
    var marked = h.words.filter(function(w){ return w.ok === true || w.ok === false; }).length;
    var right = h.words.filter(function(w){ return w.ok === true; }).length;
    var unsure = h.words.filter(function(w){ return w.ok === "unsure"; }).length;
    var score = marked ? (right + " / " + marked) : "还没批改";
    var ac = h.words.filter(function(w){ return w.aid; }).length;
    return '<div class="list-item" onclick="openHdetail(\'' + h.id + '\')">'
      + '<div class="info"><div class="name">' + esc(h.listName) + '</div>'
      + '<span class="badge ' + (h.subject==="chinese"?"yw":"yy") + '">' + (h.subject==="chinese"?"语文":"英语") + '</span>'
      + (ac ? '<span class="badge voice">🎤 ' + ac + '</span>' : '')
      + '<div class="mini">' + fmtTime(h.date) + " · " + h.words.length + " 个 · " + score
      + (unsure ? " · 拿不准 " + unsure : "") + '</div></div>'
      + '<div style="font-size:22px">›</div></div>';
  }).join("");
}
function wordLine(w, i){
  if(isAudio(w)) return '🎤 <span style="color:var(--sub)">' + esc(w.h || ("语音词条 " + (i+1))) + '</span>';
  return esc(w.t) + (w.h ? ' <span style="color:var(--sub);font-size:14px">' + esc(w.h) + '</span>' : '');
}
function openHdetail(id){
  var h = db.history.find(function(x){ return x.id===id; });
  if(!h) return;
  var marked = h.words.filter(function(w){ return w.ok === true || w.ok === false; }).length;
  var el = document.getElementById("hdetail-body");
  el.innerHTML =
    '<div class="card"><div class="name" style="font-size:19px;font-weight:700">' + esc(h.listName) + '</div>'
    + '<div class="mini" style="margin-top:6px">' + fmtTime(h.date) + ' · ' + (h.subject==="chinese"?"语文":"英语")
    + ' · 播报顺序如下（共 ' + h.words.length + ' 个，已批 ' + marked + '）</div>'
    + '<ul class="allwords" style="display:block;margin-top:8px">' + h.words.map(function(w, i){
        return '<li><span>' + (i+1) + '. ' + wordLine(w, i) + '</span>' + markBadge(w.ok) + '</li>';
      }).join("") + '</ul></div>'
    + '<div class="card"><div style="font-weight:700;margin-bottom:4px">📷 听写内容照片</div>'
    + '<div class="photos" id="hd-photos"></div>'
    + '<div class="row" style="margin-top:12px">'
    + '<button class="btn ghost" style="flex:1" onclick="pickPhoto(\'review\')">📷 上传照片</button>'
    + '<button class="btn primary" style="flex:1" onclick="remark(\'' + h.id + '\')">✎ 重新批改</button></div></div>'
    + '<div class="card">'
    + '<button class="btn green big block" onclick="retryHistory(\'' + h.id + '\')">🔊 重新听写（随机次序）</button>'
    + '<div class="mini" style="margin-top:10px">把这批词语重新打乱顺序，再听写一遍，结果会存成一条新记录。</div>'
    + '<button class="btn red block" style="margin-top:12px" onclick="delHistory(\'' + h.id + '\')">删除这条记录</button></div>';
  go("hdetail");
  curHidValue = h.id;
  photosOf(h.id).then(function(ps){
    var box = document.getElementById("hd-photos");
    if(box) box.innerHTML = ps.map(function(p){ return '<img src="' + p.data + '" onclick="showLightbox(this.src)" alt="听写照片">'; }).join("") || '<div class="mini">还没有上传照片</div>';
  });
}
function remark(id){
  var h = db.history.find(function(x){ return x.id===id; });
  if(!h) return;
  startReview(h, false);
}
/* v3：重新听写 —— 沿用这批词条，随机打乱次序，生成新记录 */
function retryHistory(id){
  var h = db.history.find(function(x){ return x.id===id; });
  if(!h || !h.words.length) return;
  var words = h.words.map(function(w){ return {t:w.t, h:w.h, py:w.py, aid:w.aid||""}; });
  var mode = h.mode || (h.subject==="chinese" ? ssetup.modeCn : ssetup.modeEn);
  launchSession({id:h.listId}, "重新听写 · " + h.listName, words, h.subject, mode, true, h.scope || "mix");
}
function delHistory(id){
  if(!confirm("删除这条听写记录和它的照片？")) return;
  db.history = db.history.filter(function(x){ return x.id!==id; });
  save(); photosDelete(id);
  go("history"); toast("已删除");
}

/* ---------------- 我的 / 账号 ---------------- */
var pfAvatar = "🧒";
function renderProfile(){
  paintProfileChips();
  var box = document.getElementById("profile-list");
  box.innerHTML = db.profiles.map(function(p){
    return '<div class="list-item" onclick="switchProfile(\'' + p.id + '\')">'
      + '<div class="info"><div class="name">' + esc(p.name) + '</div>'
      + '<div class="mini">' + (p.id===curPid() ? "当前使用中" : "点击切换") + '</div></div>'
      + '<div style="font-size:34px">' + p.avatar + '</div>'
      + (db.profiles.length > 1 && p.id!==curPid() ? '<button class="iconbtn" onclick="event.stopPropagation();delProfile(\'' + p.id + '\')">🗑</button>' : '')
      + '</div>';
  }).join("");
  document.getElementById("tg-eyecare").classList.toggle("on", !!db.settings.eyeCare);
}
function switchProfile(id){
  db.currentPid = id; save();
  toast("已切换到 " + curProfile().name);
  renderProfile();
}
function delProfile(id){
  if(!confirm("删除该孩子账号？其错词本数据会一起删除（听写记录保留）。")) return;
  db.profiles = db.profiles.filter(function(p){ return p.id!==id; });
  delete db.wrong[id];
  if(db.currentPid === id) db.currentPid = db.profiles[0].id;
  save(); renderProfile(); toast("已删除");
}
function addProfileUI(){
  var box = document.getElementById("profile-add");
  box.style.display = box.style.display === "none" ? "" : "none";
  document.getElementById("pf-avatars").innerHTML = AVATARS.map(function(a){
    return '<button data-a="' + a + '" onclick="pfPick(this)">' + a + '</button>';
  }).join("");
  pfAvatar = AVATARS[0];
}
function pfPick(btn){
  pfAvatar = btn.dataset.a;
  document.querySelectorAll("#pf-avatars button").forEach(function(b){ b.classList.toggle("on", b===btn); });
}
function saveProfile(){
  var name = document.getElementById("pf-name").value.trim();
  if(!name){ toast("请填写名字"); return; }
  db.profiles.push({id:uid(), name:name, avatar:pfAvatar});
  db.currentPid = db.profiles[db.profiles.length-1].id;
  save();
  document.getElementById("profile-add").style.display = "none";
  document.getElementById("pf-name").value = "";
  renderProfile(); toast("已添加并切换");
}
document.getElementById("tg-eyecare").addEventListener("click", function(){
  this.classList.toggle("on");
  db.settings.eyeCare = this.classList.contains("on");
  save(); applyTheme();
});
function applyTheme(){
  document.body.classList.toggle("eyecare", !!db.settings.eyeCare);
}

/* ---------------- 备份 ---------------- */
function backup(){
  var blob = new Blob([JSON.stringify(db, null, 2)], {type:"application/json"});
  var a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "家默备份_" + new Date().toISOString().slice(0,10) + ".json";
  a.click(); URL.revokeObjectURL(a.href);
}
document.getElementById("file-in").addEventListener("change", function(){
  var f = this.files[0]; if(!f) return;
  var r = new FileReader();
  r.onload = function(){
    try{
      var d = JSON.parse(r.result);
      if(!d || (d.ver !== 2 && d.ver !== 3) || !Array.isArray(d.profiles)) throw 0;
      if(confirm("导入会覆盖现有全部数据（录音和照片除外），确定？")){
        d.ver = 3;
        db = d; save(); applyTheme(); toast("导入成功"); go("home");
      }
    }catch(e){ toast("文件格式不正确"); }
  };
  r.readAsText(f);
  this.value = "";
});

/* ---------------- PWA ---------------- */
var swReg = null;
if("serviceWorker" in navigator && location.protocol.indexOf("http") === 0){
  navigator.serviceWorker.register("sw.js").then(function(reg){
    swReg = reg;
    if(reg.waiting) reg.waiting.postMessage({type:"SKIP_WAITING"});
    reg.addEventListener("updatefound", function(){
      var nw = reg.installing;
      if(!nw) return;
      nw.addEventListener("statechange", function(){
        if(nw.state === "installed"){ try{ nw.postMessage({type:"SKIP_WAITING"}); }catch(e){} }
      });
    });
  }).catch(function(){});
}

/* ---------------- 启动 ---------------- */
applyTheme();
paintProfileChips();
go("home");
