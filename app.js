/* =========================================================
   韩语背单词 · 逻辑层
   词库在 words/*.js，每个文件往 window.BOOKS 里 push 一本书
   ========================================================= */
const BOOKS = Array.isArray(window.BOOKS) ? window.BOOKS : [];
const LS_KEY = 'kr_vocab_v2';
const MASTER_DAYS = 21;

/* ---------------- 在线 / 自定义词书 ---------------- */
const STORE_KEY = 'kr_store_books';
const CATALOG_URL = 'catalog.json';
let storeBooks = [];           // 从词书中心添加进来的书（只存在本机）

(function restoreStoreBooks(){
  try{
    const raw = localStorage.getItem(STORE_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    if(Array.isArray(arr)){
      arr.forEach(b => {
        if(b && b.id && Array.isArray(b.words) && b.words.length){
          storeBooks.push(b);
          if(!BOOKS.some(x => x.id === b.id)) BOOKS.push(b);
        }
      });
    }
  }catch(e){ console.warn('读取在线词书失败', e); }
})();

function saveStoreBooks(){
  try{ localStorage.setItem(STORE_KEY, JSON.stringify(storeBooks)); }
  catch(e){ toast('保存失败：' + e.message); }
}

/* ---------------- 例句库（words-ex.js） ---------------- */
/* KREX = { '词': [[韩语句子, 中文翻译, 来源]] }，翻译可能为空串，来源 m=人工精编 */
function mergeExamples(){
  const K = window.KREX || {};
  const apply = list => (list || []).forEach(w => {
    const built = w.ex || [];
    if(K[w.k]){
      const more = K[w.k]
        .map(p => ({ k: p[0], t: p[1] || '', s: p[2] || '' }))
        .filter(e => !built.some(b => b.k === e.k));
      if(more.length) w.ex = built.concat(more);
    }
  });
  BOOKS.forEach(b => apply(b.words));
}
mergeExamples();

const $ = s => document.querySelector(s);
const $$ = s => Array.from(document.querySelectorAll(s));
const pad2 = n => String(n).padStart(2, '0');
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));

function dstr(d){ return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
const TODAY = () => dstr(new Date());
function addDays(n){ const d = new Date(); d.setDate(d.getDate() + n); return dstr(d); }
function shiftDate(str, n){ const d = new Date(str + 'T00:00:00'); d.setDate(d.getDate() + n); return dstr(d); }
function shuffle(a){ for(let i=a.length-1;i>0;i--){ const j = Math.floor(Math.random()*(i+1)); [a[i],a[j]]=[a[j],a[i]]; } return a; }

/* ---------------- 状态 ---------------- */
function defaultState(){
  return {
    v: 2,
    settings: { bookId: BOOKS[0] ? BOOKS[0].id : '', dailyNew: 20, rate: 0.9, autoSpeak: true, name: '' },
    words: {},
    star: {},
    log: {},
    streak: { last: '', days: 0 }
  };
}
let state = loadState();

function loadState(){
  try{
    const raw = localStorage.getItem(LS_KEY);
    if(raw){
      const s = JSON.parse(raw);
      if(s && s.settings && s.words){
        s.log = s.log || {};
        s.star = s.star || {};
        if(!s.settings.dailyNew || s.settings.dailyNew < 20) s.settings.dailyNew = 20;
        s.streak = s.streak || { last:'', days:0 };
        return s;
      }
    }
  }catch(e){ console.warn('读取本地数据失败', e); }
  return defaultState();
}
function save(){
  try{ localStorage.setItem(LS_KEY, JSON.stringify(state)); }
  catch(e){ toast('保存失败：' + e.message); }
}

/* ---------------- 词书 ---------------- */
function book(){ return BOOKS.find(b => b.id === state.settings.bookId) || BOOKS[0]; }
function wkey(b, w){ return b.id + '|' + w.k; }
function stOf(b, w){ return state.words[wkey(b, w)]; }

function bookStats(b){
  let due = 0, fresh = 0, mastered = 0, learning = 0;
  const t = TODAY();
  (b.words || []).forEach(w => {
    const s = state.words[b.id + '|' + w.k];
    if(!s){ fresh++; return; }
    if(s.due <= t) due++;
    if(s.interval >= MASTER_DAYS) mastered++; else learning++;
  });
  return { due, fresh, mastered, learning, total: (b.words || []).length };
}

/* ---------------- 语音 ---------------- */
let koVoice = null, voicesReady = false;
function pickVoice(){
  if(!('speechSynthesis' in window)) return;
  const vs = speechSynthesis.getVoices() || [];
  const ko = vs.filter(v => v.lang && v.lang.toLowerCase().startsWith('ko'));
  koVoice = ko[0] || null;
  voicesReady = ko.length > 0;
}
if('speechSynthesis' in window){
  pickVoice();
  speechSynthesis.addEventListener('voiceschanged', pickVoice);
}
function speak(text){
  if(!('speechSynthesis' in window)){ toast('这台设备不支持语音朗读'); return; }
  try{
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'ko-KR';
    u.rate = state.settings.rate || 0.9;
    if(koVoice) u.voice = koVoice;
    speechSynthesis.speak(u);
  }catch(e){}
}

/* ---------------- 提示 ---------------- */
let toastTimer = null;
function toast(msg){
  const el = $('#toast');
  el.textContent = msg;
  el.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('on'), 1900);
}

/* ---------------- 视图切换 ---------------- */
function show(view){
  $$('.view').forEach(v => v.classList.remove('on'));
  const el = $('#v-' + view);
  if(el) el.classList.add('on');
  const NAV_OF = { home:'home', study:'home', books:'home', browse:'home', store:'home',
                   stats:'home', spell:'home', listen:'listen', speak:'speak', settings:'me' };
  const navKey = NAV_OF[view] || 'home';
  $$('nav button').forEach(b => b.classList.toggle('on', b.dataset.view === navKey));
  const studying = view === 'study';
  document.body.classList.toggle('studying', studying);
  const bar = $('#studyBar');
  if(bar) bar.classList.toggle('on', studying);
  window.scrollTo(0, 0);
}
function go(view){
  if(view === 'me') view = 'settings';
  if(view !== 'listen') stopListen();
  if(view !== 'speak'){ clearInterval(spTimer); }
  if(view === 'home') renderHome();
  if(view === 'books') renderBooks();
  if(view === 'browse') renderBrowse();
  if(view === 'store') enterStore();
  if(view === 'listen') renderListen();
  if(view === 'speak') renderSpeak();
  if(view === 'spell'){ if(!spQ.length) startSpell(); else renderSpellQ(); }
  if(view === 'stats') renderStats();
  if(view === 'settings') renderSettings();
  show(view);
}

/* ---------------- 今日目标 / 打卡 ---------------- */
function todayLog(){
  const t = TODAY();
  if(!state.log[t]) state.log[t] = { new: 0, review: 0, goal: 0 };
  return state.log[t];
}
function ensureGoal(){
  const l = todayLog();
  if(!l.goal){
    const c = bookStats(book());
    l.goal = Math.max(1, c.due + Math.min(state.settings.dailyNew, c.fresh));
    save();
  }
  return l;
}
function touchStreak(){
  const t = TODAY(), s = state.streak || (state.streak = { last:'', days:0 });
  if(s.last === t) return;
  if(s.last && shiftDate(s.last, 1) === t) s.days = (s.days || 0) + 1;
  else s.days = 1;
  s.last = t;
  save();
}

/* ---------------- 首页 ---------------- */
function renderHome(){
  const b = book();
  if(!b){ return; }
  const c = bookStats(b);
  const l = ensureGoal();
  const done = (l.new || 0) + (l.review || 0);

  const h = new Date().getHours();
  $('#greetHi').textContent = (state.settings.name ? state.settings.name + '，' : '') +
    (h < 6 ? '夜深了' : h < 11 ? '早上好' : h < 14 ? '中午好' : h < 18 ? '下午好' : '晚上好');
  $('#greetSub').textContent = state.streak.days > 0
    ? `已连续打卡 ${state.streak.days} 天 · 今日已学 ${done} 词`
    : '开始今天的第一组单词吧';

  $('#bcTag').textContent = b.tag || '词书';
  $('#bcLevel').textContent = b.level || '';
  $('#bcName').textContent = b.name;
  $('#bcSub').textContent = b.sub || `${c.total} 词`;
  const pct = c.total ? Math.round((c.mastered + c.learning) / c.total * 100) : 0;
  $('#bcBar').style.width = pct + '%';
  $('#bcPct').textContent = pct + '%';

  $('#ring').style.setProperty('--p', Math.min(100, Math.round(done / l.goal * 100)));
  $('#ringNum').textContent = done;
  const allowNew = Math.max(0, state.settings.dailyNew - (l.new || 0));
  const newN = Math.min(allowNew, c.fresh);
  $('#tDue').textContent = c.due;
  $('#tNew').textContent = newN;
  $('#tMaster').textContent = c.mastered;
  $('#tSub').textContent = `今日已学 ${done} 词 · 目标 ${Math.max(l.goal, state.settings.dailyNew)}`;

  const btn = $('#startBtn');
  const can = c.due > 0 || c.fresh > 0;
  btn.disabled = !can;
  btn.textContent = (c.due + newN) > 0
    ? `开始学习 · ${c.due + newN} 词`
    : (c.fresh > 0 ? '今天额度已满 · 再学 10 个' : '今天学完了');
  $('#entryBookCount').textContent = BOOKS.length + ' 本可选';
}

/* ---------------- 学习 ---------------- */
let queue = [], cur = 0, revealed = false, againCount = {}, sessionNew = 0, sessionRev = 0, mode = 'srs';

function buildQueue(md){
  const b = book(), t = TODAY();
  if(md === 'cram'){
    // 整本速览：按课次顺序把整本刷一遍，不动排程
    return (b.words || []).slice().sort((x, y) => (x.l || 0) - (y.l || 0));
  }
  const due = [], fresh = [];
  (b.words || []).forEach(w => {
    const s = state.words[b.id + '|' + w.k];
    if(!s) fresh.push(w);
    else if(s.due <= t) due.push(w);
  });
  due.sort((x, y) => state.words[b.id + '|' + x.k].due.localeCompare(state.words[b.id + '|' + y.k].due));
  const allowNew = Math.max(0, state.settings.dailyNew - (todayLog().new || 0));
  return shuffle(due).concat(shuffle(fresh).slice(0, allowNew));
}

function startStudy(md){
  const b = book();
  if(!b){ toast('还没有词书，先去词书页选一本'); return; }
  const words = (b.words || []);
  if(!words.length){
    toast('《' + b.name + '》没有词条，去词书页重新选一本');
    go('books');
    return;
  }
  mode = md === 'cram' ? 'cram' : 'srs';
  document.body.classList.toggle('cram', mode === 'cram');
  queue = buildQueue(mode);
  cur = 0; revealed = false; againCount = {};
  sessionNew = 0; sessionRev = 0;

  if(!queue.length && mode !== 'cram'){
    const fresh = words.filter(w => !state.words[b.id + '|' + w.k]);
    if(fresh.length){
      /* 今日新词额度用完，但书里还有没学的：直接补 10 个，别卡住 */
      queue = shuffle(fresh.slice()).slice(0, Math.min(10, fresh.length));
      toast('今天的新词额度用完了，先多学 ' + queue.length + ' 个');
    }else{
      /* 全学过了又没有到期复习：随机抽 10 个巩固 */
      queue = shuffle(words.slice()).slice(0, Math.min(10, words.length));
      toast('今天没有到期的复习，随机抽 ' + queue.length + ' 个巩固');
    }
    cur = 0;
  }
  if(!queue.length){ toast('这本词书暂时没有可学的词'); renderHome(); return; }
  show('study');
  renderCard();
}

let quizOK = null, spellOK = null, step = 'quiz', options = [], pendingAdvance = false;
let barMainFn = null, barAltFn = null;

function setBar(main, alt, mainFn, altFn){
  const bm = $('#barMain'), ba = $('#barAlt');
  if(main){ bm.textContent = main; bm.classList.remove('hide'); } else { bm.classList.add('hide'); }
  if(alt){ ba.textContent = alt; ba.classList.remove('hide'); } else { ba.classList.add('hide'); }
  barMainFn = mainFn || null;
  barAltFn = altFn || null;
}

/* 生成四选一：正确项 + 3 个干扰项，优先同词性、避免同源词和近义释义 */
function stemOf(k){
  return String(k || '').replace(/(합니다|습니다|해요|어요|아요|세요|다)$/, '');
}
function commonPrefix(a, b){
  let i = 0;
  while(i < a.length && i < b.length && a[i] === b[i]) i++;
  return i;
}
function similarStr(a, b){
  const norm = s => String(s || '').replace(/[（(][^）)]*[）)]/g, '').replace(/[\s、，,。·~～]/g, '');
  const A = norm(a), B = norm(b);
  if(!A || !B || A === B) return true;
  if(A.includes(B) || B.includes(A)) return true;
  const sa = new Set(A), sb = new Set(B);
  let inter = 0;
  sa.forEach(c => { if(sb.has(c)) inter++; });
  return inter / Math.min(sa.size, sb.size) >= 0.6;
}

function buildOptions(b, w){
  const correct = String(((w.s && w.s[0]) || w.c || '')).trim();
  const own = ((b && b.words) || []).filter(x => x !== w && x.k !== w.k);
  const others = [];
  BOOKS.forEach(o => { if(!b || o.id !== b.id) (o.words || []).forEach(x => { if(x.k !== w.k) others.push(x); }); });
  const pool = own.concat(others);

  const textOf = x => String(((x.s && x.s[0]) || x.c || '')).trim();
  const samePos = x => (x.p || '') === (w.p || '');
  const otherLesson = x => own.indexOf(x) >= 0 && (x.l || 0) !== (w.l || 0);
  const hangulOK = x => {
    const a = stemOf(w.k), c = stemOf(x.k);
    if(!a || !c || a === c) return false;
    if(commonPrefix(a, c) >= 2) return false;
    if(a.includes(c) || c.includes(a)) return false;
    return true;
  };
  const textOK = x => {
    const t = textOf(x);
    if(!t) return false;
    if((w.h || '') && w.h === x.h) return false;
    return !similarStr(t, correct);
  };

  const picked = [], used = {};
  used[correct] = 1;
  const take = arr => arr.forEach(x => {
    if(picked.length >= 3) return;
    const t = textOf(x);
    if(!t || used[t]) return;
    used[t] = 1;
    picked.push({ text: t, ok: false, k: x.k });
  });
  const mix = a => shuffle(a.slice());

  take(mix(pool.filter(x => samePos(x) && otherLesson(x) && hangulOK(x) && textOK(x))));
  take(mix(pool.filter(x => samePos(x) && hangulOK(x) && textOK(x))));
  take(mix(pool.filter(x => textOK(x) && hangulOK(x))));
  take(mix(pool.filter(x => textOK(x))));
  take(mix(pool));

  return shuffle([{ text: correct, ok: true, k: w.k }].concat(picked));
}

function renderCard(){
  if(cur >= queue.length){ finishSession(); return; }
  const b = book(), w = queue[cur];
  step = 'quiz'; quizOK = null; spellOK = null; pendingAdvance = false;

  $('#quiz').classList.add('on');
  $('#card').classList.remove('on', 'revealed');
  $('#cResult').innerHTML = '';

  const s = state.words[b.id + '|' + w.k];
  const stateTxt = mode === 'cram'
    ? (state.star && state.star[b.id + '|' + w.k] ? '生词' : '速览')
    : (!s ? '新词' : (s.interval >= MASTER_DAYS ? '已掌握' : (s.wrong >= 2 ? '生词' : '复习中')));
  const chips = [];
  if(w.l) chips.push('第 ' + w.l + ' 课');
  chips.push(b.short || b.name);
  if(b.tag) chips.push(b.tag);
  $('#qChips').innerHTML = chips.map((t, i) =>
    `<span class="cChip${i === 0 ? ' main' : ''}">${esc(t)}</span>`).join('') +
    `<span class="cChip state${stateTxt === '新词' ? ' isNew' : ''}">${esc(stateTxt)}</span>`;

  $('#qWord').textContent = w.k;
  $('#qRom').textContent = w.r ? '[' + w.r + ']' : '';
  $('#qRom').style.display = w.r ? '' : 'none';

  /* 选择题也给一条例句当语境 */
  const qex = (w.ex && w.ex.length) ? w.ex[0] : null;
  const qEx = $('#qEx');
  if(qEx){
    if(qex){
      qEx.className = 'qEx';
      qEx.innerHTML = '<span class="qExTag">例句</span><div class="qExK">' + hl(w, qex.k) + '</div>' +
        (qex.t ? '<div class="qExT">' + esc(qex.t) + '</div>' : '');
    }else{
      qEx.innerHTML = '';
      qEx.className = 'qEx none';
    }
  }

  options = buildOptions(b, w);
  $('#opts').innerHTML = options.map((o, i) =>
    `<button class="opt" data-i="${i}"><i>${'ABCD'[i]}</i><span>${esc(o.text)}</span></button>`).join('');
  $('#qFoot').textContent = '';

  fillDetail(b, w, s);
  setBar(null, '跳过本题 · 不评分', null, advance);

  $('#qInfo').textContent = (cur + 1) + ' / ' + queue.length;
  $('#learnBar').style.width = (cur / Math.max(1, queue.length) * 100) + '%';
  if(state.settings.autoSpeak) speak(w.k);
}

/* 详细释义填充 */
function fillDetail(b, w, s){
  const stateTxt = mode === 'cram' ? '速览' : (!s ? '新词' : '复习中');
  const chips = [];
  if(w.l) chips.push('第 ' + w.l + ' 课');
  chips.push(b.short || b.name);
  if(b.tag) chips.push(b.tag);
  $('#cChips').innerHTML = chips.map((t, i) =>
    `<span class="cChip${i === 0 ? ' main' : ''}">${esc(t)}</span>`).join('') +
    `<span class="cChip state">${esc(stateTxt)}</span>`;

  $('#cWord').textContent = w.k;
  $('#cRom').textContent = w.r ? '[' + w.r + ']' : '';
  $('#cRom').style.display = w.r ? '' : 'none';
  $('#cPos').textContent = w.p || '';
  $('#cPos').style.display = w.p ? 'inline-block' : 'none';
  $('#cHanja').textContent = w.h || '';
  $('#cHanja').style.display = w.h ? 'inline-block' : 'none';

  const senses = (w.s && w.s.length) ? w.s : [w.c || ''];
  $('#cMain').textContent = senses[0] || '';
  const rest = senses.slice(1);
  $('#cSenses').innerHTML = rest.map((x, i) => `<li>${i + 2}. ${esc(x)}</li>`).join('');
  $('#cSenses').style.display = rest.length ? '' : 'none';

  let statusTxt;
  if(mode === 'cram') statusTxt = '整本速览 · 不记入排程';
  else if(!s) statusTxt = '新词 · 第一次见到它';
  else if(s.due <= TODAY()) statusTxt = '复习中 · 现在可复习 · 原定 ' + s.due;
  else statusTxt = '复习中 · 下次 ' + s.due + ' · 间隔 ' + s.interval + ' 天';
  $('#cStatus').innerHTML = '<span class="stDot"></span>' + esc(statusTxt);

  /* 详解 */
  $('#cDetail').innerHTML = detailLines(w).map(t => `<li>${esc(t)}</li>`).join('');

  /* 活用 · 变形（只给规则 하다 系，避免生成错误形态） */
  const conj = conjOf(w);
  const cj = $('#conjSec');
  if(cj){
    cj.style.display = conj ? '' : 'none';
    if(conj){
      $('#cConj').innerHTML = '<span class="cjLbl">' + esc(conj.label) + '</span>' +
        conj.forms.map(f => `<span class="cjItem" data-say="${esc(f.w)}">${esc(f.w)}<em>${esc(f.t)}</em></span>`).join('');
    }
  }

  /* 收藏星标 */
  const st = $('#cStar');
  if(st){
    const on = !!(state.star && state.star[wkey(b, w)]);
    st.classList.toggle('on', on);
    st.textContent = on ? '★' : '☆';
  }

  /* 常用搭配（词库里有 col 才显示） */
  const col = w.col || [];
  $('#colSec').style.display = col.length ? '' : 'none';
  $('#cCol').innerHTML = col.map(c => {
    const arr = Array.isArray(c) ? c : String(c).split('=');
    return `<div class="colItem"><b>${esc(arr[0] || '')}</b><span>${esc(arr[1] || '')}</span></div>`;
  }).join('');

  const exs = w.ex || [];
  $('#cExs').innerHTML = exs.slice(0, 4).map(e => `
    <div class="exItem">
      <div class="ek">${hl(w, e.k)}</div>
      ${e.t ? `<div class="et">${esc(e.t)}</div>` : ''}
      <button class="spk" data-say="${esc(e.k)}">🔊</button>
    </div>`).join('');
  $('#exSec').style.display = exs.length ? '' : 'none';

  /* 口语区：用法提示 + 不重复的对话体例句 */
  const spkSec = $('#spkSec');
  if(spkSec){
    const first = exs[0] ? exs[0].k : '';
    const spoken = exs.filter(e => isSpoken(e.k) && e.k !== first).slice(0, 2);
    spkSec.style.display = '';
    $('#spkTip').innerHTML = spkTip(w, exs);
    $('#cSpk').innerHTML = spoken.map(e => `
      <div class="exItem">
        <div class="ek">${hl(w, e.k)}</div>
        ${e.t ? `<div class="et">${esc(e.t)}</div>` : ''}
        <button class="spk" data-say="${esc(e.k)}">🔊</button>
      </div>`).join('');
  }

  const rel = relationsOf(b, w);
  $('#cRel').innerHTML = rel;
  $('#cRel').style.display = rel ? '' : 'none';
}

/* 判断是否对话体句子（口语区用） */
function isSpoken(s){
  const t = String(s || '').trim();
  if(!t) return false;
  if(/잖아|거든|는데|네요|죠|봐요|줘요|할래|할까/.test(t)) return true;
  return /(요|죠|네|지|까|어|아|라)[.?!]?$/.test(t) && t.length <= 30;
}
function hasJong(s){
  const c = String(s || '').charCodeAt(String(s || '').length - 1);
  return (c >= 0xAC00 && c <= 0xD7A3) ? (c - 0xAC00) % 28 !== 0 : false;
}
/* 例句里紧跟在目标词后面的助词（没接助词返回空） */
function particleOf(w, exs){
  const k = String(w.k || '');
  for(const e of (exs || [])){
    const i = String(e.k || '').indexOf(k);
    if(i < 0) continue;
    const rest = String(e.k).slice(i + k.length);
    const m = rest.match(/^([가-힣]{1,2})/);
    if(m) return m[1];
  }
  return '';
}
/* 规则变形出 -아/어요 体；不规则（ㅂ/ㄷ/ㅅ/ㅎ/ㄹ/르）返回空 */
function haeYoForm(word){
  const stem = String(word || '').replace(/다$/, '');
  if(!stem) return '';
  if(stem.endsWith('하')) return stem.slice(0, -1) + '해요';
  if(stem.endsWith('르')) return '';
  const last = stem[stem.length - 1];
  const code = last.charCodeAt(0) - 0xAC00;
  if(code < 0 || code > 11171) return '';
  const cho = Math.floor(code / 588);
  const jung = Math.floor((code % 588) / 28);
  const jong = code % 28;
  if([7, 17, 19].includes(jong)) return '';               // ㄷ·ㅂ·ㅅ 有不规则，交给通用提示
  const body = stem.slice(0, -1);
  if(jong !== 0) return stem + ((jung === 0 || jung === 8) ? '아요' : '어요');
  if(jung === 18){                       // ㅡ 脱落：아프다→아파요, 예쁘다→예뻐요, 크다→커요
    const prev = body ? body[body.length - 1] : '';
    let pj = -1;
    if(prev){ const pc = prev.charCodeAt(0) - 0xAC00; if(pc >= 0 && pc <= 11171) pj = Math.floor((pc % 588) / 28); }
    const toA = (pj === 0 || pj === 8 || pj === 9);
    return body + String.fromCharCode(0xAC00 + cho * 588 + (toA ? 0 : 4) * 28) + '요';
  }
  const merge = { 0: 0, 1: 1, 4: 4, 5: 5, 6: 6, 7: 7, 8: 9, 9: 9, 10: 10, 11: 10, 13: 14, 14: 14, 19: 19, 20: 6, 21: 6, 22: 6 };
  const mj = merge[jung];
  if(mj !== undefined) return body + String.fromCharCode(0xAC00 + cho * 588 + mj * 28) + '요';
  return stem + ((jung === 0 || jung === 8) ? '아요' : '어요');
}
/* 一句话口语用法提示 */
function spkTip(w, exs){
  const p = w.p || '', k = String(w.k || ''), j = hasJong(k);
  const part = particleOf(w, exs);
  const eul = j ? '을' : '를', i_ga = j ? '이' : '가';
  if(/名词/.test(p)){
    let s = `口语：${k}${j ? '이에요' : '예요'}（是…）`;
    if(part) s += `；接助词时最常见的是 ${k}${part}，就照例句那样说`;
    else s += `；口语里助词能省就省，直接说 ${k} + 动词也能听懂`;
    return s + `。问「${k}${i_ga} 있어요?」就是「有…吗」。`;
  }
  if(/动词/.test(p)){
    const f = haeYoForm(k);
    return f
      ? `口语：${k} → 日常说成「${f}」，问句把尾音升上去；正式场合才用 -습니다。`
      : `口语：${k} → 说成 -아/어요 体，这个词是不规则变化，按例句里的形态记最稳。`;
  }
  if(/形容词/.test(p)){
    const f = haeYoForm(k);
    return f
      ? `口语：${k} → 「${f}」说感受，后面加 -네요 / -죠 更像聊天。`
      : `口语：${k} → 说成 -아/어요 体（不规则变化），句尾再加 -네요 / -죠 更自然。`;
  }
  if(/副词|冠形词/.test(p)){
    return `口语：${k} 一般放在动词前面，比如例句里那样；短句里说出来更自然。`;
  }
  return `口语：把 ${k} 套进一句 -요 体短句念出来，比背释义记得牢（例如接 ${eul} 的句子）。`;
}

/* 活用形：只处理规则的 하다 系，避免生成错误形态 */
function conjOf(w){
  const p = w.p || '';
  const k = String(w.k || '');
  if(!/动词|形容词/.test(p)) return null;
  if(!k.endsWith('하다')) return null;
  const s = k.slice(0, -2);
  if(s.length < 1) return null;
  return {
    label: '活用形',
    forms: [
      { w: s + '해요', t: '해요体' },
      { w: s + '했습니다', t: '过去 · 敬语' },
      { w: s + '합니다', t: '现在 · 正式' },
      { w: s + '하세요', t: '命令/劝诱' },
      { w: s + '해서', t: '连接' },
      { w: s + '하면', t: '条件' }
    ]
  };
}

/* 自动生成的「详解」要点：词义 / 词源 / 词性用法 / 发音 / 用法提示 */
function detailLines(w){
  const out = [];
  const senses = (w.s && w.s.length) ? w.s : [w.c || ''];
  if(senses.length > 1){
    out.push('多义词，共 ' + senses.length + ' 个义项：' + senses.map((x, i) => (i + 1) + '. ' + x).join('；') + '。按上下文选合适的意思。');
  }else{
    out.push('核心义：' + (senses[0] || '—') + '。');
  }
  if(w.h) out.push('汉字词，词源「' + w.h + '」，读音和中文接近，可以直接联想记忆。');
  if(w.fr){
    const tier = w.fr <= 1000 ? '最高频 1,000 词' : w.fr <= 2000 ? '高频 2,000 词' : w.fr <= 4000 ? '常用 4,000 词' : '进阶词汇';
    out.push('韩国国立国语院 6,000 基础词汇排行第 ' + w.fr + ' 位，属于' + tier + '，考试和日常都常出现。');
  }

  const p = w.p || '';
  if(/动词/.test(p)) out.push('动词，原形 ' + w.k + '；句中要变形成 해요体或 습니다体，注意 ㄷ、ㅂ、르 不规则变化。');
  else if(/形容词/.test(p)) out.push('形容词，原形 ' + w.k + '；描述状态用 해요体，修饰名词时按有无 받침 加 은/ㄴ。');
  else if(/名词/.test(p)) out.push('名词，前面可加修饰语，后面按句法接助词：은/는（主题）、이/가（主语）、을/를（宾语）、에（时间地点）。');
  else if(/副词/.test(p)) out.push('副词，修饰动词或形容词，位置较自由，一般放在被修饰词前面。');
  else if(/量词/.test(p)) out.push('量词，要和数词搭配，不同名词用量词不同，注意固定组合。');
  else if(/代词/.test(p)){
    if(/^(이|그|저)/.test(String(w.k || ''))) out.push('指示代词，按距离分三级：이…（近处）、그…（中距离或上文提过）、저…（远处）。');
    else out.push('代词，代替前面提过的人或事物，敬语场合要用敬称形式。');
  }

  if(w.r) out.push('罗马音 ' + w.r + '，先跟读两遍，把音和义对上再往下走。');
  const exs = w.ex || [];
  if(exs.length) out.push('配了 ' + exs.length + ' 条例句，重点看它在句中的位置，以及后面跟的助词或词尾。');
  return out;
}

function focusCard(){
  const el = $('#card');
  if(!el) return;
  const y = el.getBoundingClientRect().top + window.scrollY - 6;
  try{ window.scrollTo({ top: Math.max(0, y), behavior: 'smooth' }); }
  catch(e){ window.scrollTo(0, Math.max(0, y)); }
}

/* 选答案 */
function chooseOpt(i){
  if(step !== 'quiz') return;
  const o = options[i];
  if(!o) return;
  step = 'answered';
  quizOK = !!o.ok;
  $$('#opts .opt').forEach((btn, idx) => {
    btn.classList.add('locked');
    if(options[idx].ok) btn.classList.add('right');
    if(idx === i && !options[idx].ok) btn.classList.add('wrong');
  });
  $('#qFoot').innerHTML = o.ok
    ? '<span class="ok">✓ 选对了</span>'
    : '<span class="bad">✗ 正确答案是「' + esc(options.filter(x => x.ok)[0].text) + '」</span>';
  const qe = $('#qEx');
  if(qe && qe.classList.contains('qEx')) qe.classList.add('answered');

  const card = $('#card');
  card.classList.add('on', 'revealed');
  card.scrollTop = 0;
  $('#cResult').innerHTML = `<span class="${o.ok ? 'ok' : 'bad'}">选择 ${o.ok ? '✓' : '✗'}</span>`;
  focusCard();

  recordAnswer(quizOK ? 2 : 0);
  if(quizOK){
    $('#cResult').innerHTML = '<span class="ok">选择 ✓</span>';
  }else{
    $('#cResult').innerHTML = '<span class="bad">选择 ✗</span><b>已回到记忆曲线，本轮稍后再来</b>';
  }
  setBar('下一个', '', advance, null);
  speak(queue[cur].k);
}

/* ---------------- 拼写复习（独立模块，不影响记单词流程） ---------------- */
let spQ = [], spI = 0, spOkCount = 0, spBadCount = 0, spDoneOne = false, spCur = null;

function spellPool(){
  const b = book(), t = TODAY();
  const hard = [], normal = [];
  (b.words || []).forEach(w => {
    const s = state.words[b.id + '|' + w.k];
    if(!s) return;
    if((s.wrong || 0) >= 1 || s.due <= t) hard.push(w);
    else normal.push(w);
  });
  const pool = shuffle(hard).concat(shuffle(normal));
  if(pool.length < 10){
    shuffle((b.words || []).slice()).forEach(w => {
      if(pool.length >= 10) return;
      if(pool.indexOf(w) < 0 && !state.words[b.id + '|' + w.k]) pool.push(w);
    });
  }
  return pool.slice(0, 20);
}

function startSpell(){
  const b = book();
  if(!b){ toast('还没有词书'); return; }
  spQ = spellPool();
  if(!spQ.length){ toast('先学几个词再来拼写'); return; }
  spI = 0; spOkCount = 0; spBadCount = 0; spCur = null; spDoneOne = false;
  go('spell');
}

function renderSpellQ(){
  if(!spQ.length){ startSpell(); return; }
  if(spI >= spQ.length){ finishSpell(); return; }
  const w = spQ[spI];
  spCur = w; spDoneOne = false;
  $('#spMean').textContent = ((w.s && w.s[0]) || w.c || '');
  $('#spPos').textContent = (w.p || '') + (w.h ? ' · 汉字 ' + w.h : '');
  $('#spInput').value = '';
  $('#spInput').disabled = false;
  $('#spTips').textContent = '提示：' + String(w.k).length + ' 个字 · 可输韩语或罗马音' + (w.r ? '（' + w.r + '）' : '');
  $('#spRes').innerHTML = '';
  $('#spSubmit').textContent = '提交';
  $('#spellCount').textContent = (spI + 1) + ' / ' + spQ.length;
  $('#spellBar').style.width = (spI / spQ.length * 100) + '%';
  $('#spStat').textContent = `本轮拼对 ${spOkCount} · 拼错 ${spBadCount}`;
  setTimeout(() => { try{ $('#spInput').focus(); }catch(e){} }, 120);
}

function spellHint(){
  if(!spCur) return;
  const k = String(spCur.k || '');
  $('#spTips').textContent = '首字：' + k.slice(0, 1) + '　共 ' + k.length + ' 个字' + (spCur.r ? ' · ' + spCur.r : '');
}

function submitSpell(){
  if(!spCur){ startSpell(); return; }
  if(spDoneOne){ nextSpell(); return; }
  const norm = s => String(s || '').toLowerCase().replace(/[\s\-·]/g, '');
  const val = norm($('#spInput').value);
  if(!val){ toast('先写一下再提交'); return; }
  const ans = norm(spCur.k), rom = norm(spCur.r || '');
  const ok = (val === ans) || (!!rom && val === rom);

  spDoneOne = true;
  if(ok) spOkCount++; else spBadCount++;
  $('#spRes').innerHTML = ok
    ? '<div class="resOk">✓ 拼写正确</div>'
    : '<div class="resBad">✗ 正确写法：<b>' + esc(spCur.k) + '</b></div>';
  $('#spInput').disabled = true;
  $('#spSubmit').textContent = '下一个';
  spellRecord(spCur, ok);
  if(ok) speak(spCur.k);
}

function spellRecord(w, ok){
  const b = book(), k = wkey(b, w);
  let s = state.words[k];
  if(!s) s = state.words[k] = { ease: 2.5, interval: 0, reps: 0, due: TODAY(), wrong: 0, added: TODAY() };
  if(ok){
    s.reps = (s.reps || 0) + 1;
    s.interval = s.reps === 1 ? 1 : s.reps === 2 ? 3 : Math.round((s.interval || 1) * (s.ease || 2.5));
    s.due = addDays(s.interval);
    s.ease = Math.min(3, +((s.ease || 2.5) + 0.05).toFixed(2));
  }else{
    s.wrong = (s.wrong || 0) + 1;
    s.interval = 0;
    s.reps = 0;
    s.due = TODAY();
    s.ease = Math.max(1.3, +((s.ease || 2.5) - 0.15).toFixed(2));
    state.star = state.star || {};
    state.star[k] = 1;
  }
  save();
}

function nextSpell(){
  spDoneOne = false;
  spI++;
  if(spI >= spQ.length) finishSpell();
  else renderSpellQ();
}

function skipSpell(){
  spDoneOne = false;
  spCur = null;
  spI++;
  if(spI >= spQ.length) finishSpell();
  else renderSpellQ();
}

function finishSpell(){
  const total = spOkCount + spBadCount;
  const pct = total ? Math.round(spOkCount / total * 100) : 0;
  $('#spellBar').style.width = '100%';
  $('#spellCount').textContent = spQ.length + ' / ' + spQ.length;
  $('#spMean').textContent = total ? (pct >= 80 ? '这一轮很稳' : '再刷一轮吧') : '还没开始';
  $('#spPos').textContent = '';
  $('#spTips').textContent = '';
  $('#spInput').value = '';
  $('#spInput').disabled = true;
  $('#spRes').innerHTML = total ? `<div class="resOk">拼对 ${spOkCount} / ${total}（${pct}%）</div>` : '';
  $('#spStat').textContent = total
    ? `拼对 ${spOkCount} · 拼错 ${spBadCount}` + (spBadCount ? ' · 拼错的词已回到记忆曲线，明天还会出现' : ' · 全部正确')
    : '还没开始';
  $('#spSubmit').textContent = '再来一轮';
  spCur = null;
  spDoneOne = false;
  renderHome();
}


/* 例句里把词干标红 */
function hl(w, text){
  const raw = String(text || '');
  if(!raw) return '';
  const stem = String(w.k || '').replace(/다$/, '');
  if(!stem) return esc(raw);
  let best = '';
  for(let n = stem.length; n >= 2; n--){
    const cand = stem.slice(0, n);
    if(raw.indexOf(cand) >= 0){ best = cand; break; }
  }
  if(!best && stem.length === 1 && raw.indexOf(stem) >= 0) best = stem;
  if(!best) return esc(raw);
  const at = raw.indexOf(best);
  let end = at + best.length;
  const limit = Math.min(raw.length, end + 4);
  while(end < limit && !/[\s,.;:!?"'’”()]/.test(raw[end])) end++;
  return esc(raw.slice(0, at)) + '<b class="hl">' + esc(raw.slice(at, end)) + '</b>' + esc(raw.slice(end));
}

/* 近义 / 反义：用中文释义自动配对，不用手写 */
const ANT_PAIRS = [
  ['大', '小'], ['多', '少'], ['高', '低'], ['长', '短'], ['贵', '便宜'], ['热', '冷'],
  ['早', '晚'], ['快', '慢'], ['新', '旧'], ['远', '近'], ['好', '坏'], ['难', '容易'],
  ['胖', '瘦'], ['亮', '暗'], ['潮湿', '干燥'], ['忙', '闲'], ['买', '卖'], ['开', '关'],
  ['来', '去'], ['进', '出'], ['问', '答'], ['哭', '笑'], ['上', '下'], ['前', '后'],
  ['同意', '反对'], ['开始', '结束'], ['安静', '吵闹'], ['重', '轻'], ['强', '弱'], ['安全', '危险']
];
function sensesText(w){ return ((w.s && w.s.length) ? w.s : [w.c || '']).join('|'); }
function relationsOf(b, w){
  const list = (b && b.words) || [];
  const mine = sensesText(w);
  const mySenses = mine.split('|');

  const syn = list.filter(x => {
    if(x === w) return false;
    const other = sensesText(x);
    if(!other) return false;
    if(other === mine) return true;
    return mine.split('|').some(a => a.length >= 2 && other.split('|').some(c => c === a));
  }).slice(0, 3);

  const ant = [];
  const senseList = w2 => ((w2.s && w2.s.length) ? w2.s : [w2.c || '']);
  ANT_PAIRS.forEach(pair => {
    const hasA = mySenses.some(a => a === pair[0] || a === pair[1]);
    if(!hasA) return;
    const target = mySenses.some(a => a === pair[0]) ? pair[1] : pair[0];
    const hit = list.find(x => x !== w && senseList(x).some(s => s === target));
    if(hit && ant.indexOf(hit) < 0) ant.push(hit);
  });

  let html = '';
  if(syn.length){
    html += '<div class="relBox syn"><h6>近义词</h6>' + syn.map(x =>
      `<span class="relItem" data-say="${esc(x.k)}">${esc(x.k)}<em>${esc((x.s || [])[0] || '')}</em></span>`).join('') + '</div>';
  }
  if(ant.length){
    html += '<div class="relBox ant"><h6>反义词</h6>' + ant.slice(0, 3).map(x =>
      `<span class="relItem" data-say="${esc(x.k)}">${esc(x.k)}<em>${esc((x.s || [])[0] || '')}</em></span>`).join('') + '</div>';
  }

  /* 联想词：共享汉字词根，或首字相同 */
  const assoc = [];
  const head = String(w.k || '').slice(0, 1);
  list.forEach(x => {
    if(x === w || assoc.length >= 6) return;
    if(assoc.indexOf(x) >= 0 || syn.indexOf(x) >= 0 || ant.indexOf(x) >= 0) return;
    const shared = (w.h && x.h) ? String(w.h).split('').filter(c => String(x.h).indexOf(c) >= 0).length : 0;
    const sameHead = head && String(x.k || '').slice(0, 1) === head;
    if(shared > 0 || sameHead) assoc.push(x);
  });
  if(assoc.length){
    html += '<div class="relBox assoc"><h6>联想词</h6>' + assoc.map(x =>
      `<span class="relItem" data-say="${esc(x.k)}">${esc(x.k)}<em>${esc((x.s || [])[0] || '')}</em></span>`).join('') + '</div>';
  }
  return html;
}

function recordAnswer(q){
  const b = book(), w = queue[cur];
  if(!w) return;
  const k = wkey(b, w);

  /* 整本速览模式：不动排程，只把「不认识」的记进生词本 */
  if(mode === 'cram'){
    if(q === 0){
      state.star = state.star || {};
      state.star[k] = 1;
      if((againCount[k] = (againCount[k] || 0) + 1) <= 2) queue.push(w);
    }
    save();
    pendingAdvance = true;
    return;
  }

  let s = state.words[k];
  const isNew = !s;
  if(!s){
    s = { ease: 2.5, interval: 0, reps: 0, due: TODAY(), wrong: 0, added: TODAY() };
    state.words[k] = s;
  }
  if(q === 0){
    s.ease = Math.max(1.3, +(s.ease - 0.2).toFixed(2));
    s.interval = 0; s.reps = 0;
    s.wrong = (s.wrong || 0) + 1;
    s.due = TODAY();
  }else if(q === 1){
    s.ease = Math.max(1.3, +(s.ease - 0.15).toFixed(2));
    s.interval = s.reps === 0 ? 1 : Math.max(1, Math.round(s.interval * 1.2));
    s.reps = (s.reps || 0) + 1;
    s.due = addDays(s.interval);
  }else{
    s.interval = s.reps === 0 ? 1 : s.reps === 1 ? 3 : Math.round(s.interval * s.ease);
    s.reps = (s.reps || 0) + 1;
    s.due = addDays(s.interval);
  }

  const l = todayLog();
  if(isNew){ l.new = (l.new || 0) + 1; sessionNew++; }
  else { l.review = (l.review || 0) + 1; sessionRev++; }
  touchStreak();
  save();

  if(q === 0 && (againCount[k] = (againCount[k] || 0) + 1) <= 2){
    queue.push(w);   // 不认识：本轮末尾再来一次，最多 2 次
  }
  pendingAdvance = true;
}

function advance(){
  pendingAdvance = false;
  cur++;
  if(cur >= queue.length) finishSession();
  else renderCard();
}

function finishSession(){
  $('#learnBar').style.width = '100%';
  if(mode === 'cram'){
    const b = book(), n = Object.keys(state.star || {}).filter(k => k.startsWith(b.id + '|')).length;
    renderHome(); show('home');
    toast(`整本过完一遍 · 生词本共 ${n} 词`);
    return;
  }
  renderHome();
  show('home');
  toast(`本轮完成：新词 ${sessionNew} · 复习 ${sessionRev}`);
}

/* ---------------- 词书页 ---------------- */
const BOOK_GROUPS = [
  { name: '核心词库 · 国立国语院 6,000 词', ids: ['kr6000a', 'kr6000b', 'kr6000c'] },
  { name: 'TOPIK 考试', ids: ['topik56', 'topik1', 'topik2'] },
  { name: '延世韩国语 · 教材', ids: ['yonsei1', 'yonsei2', 'yonsei3'] },
  { name: '首尔大学韩国语 · 教材', ids: ['snu1', 'snu2'] },
  { name: '高丽大学韩国语 · 教材', ids: ['koryo1'] },
  { name: '专项词表', ids: ['life', 'hanja', 'num'] }
];

function bookRowHTML(b){
  const c = bookStats(b);
  const pct = c.total ? Math.round((c.learning + c.mastered) / c.total * 100) : 0;
  const colors = b.color || ['#4a6cf7', '#7b5cf8'];
  const on = b.id === state.settings.bookId;
  return `<div class="bookRow${on ? ' on' : ''}" data-id="${b.id}">
    <div class="brIcon" style="background:linear-gradient(135deg,${colors[0]},${colors[1]})">${esc(b.short || b.name.slice(0, 2))}</div>
    <div class="brBody">
      <div class="brName">${esc(b.name)}${on ? '<span class="brNow">当前</span>' : ''}</div>
      <div class="brSub">${esc(b.sub || '')}</div>
      <div class="brBar"><i style="width:${pct}%;background:linear-gradient(90deg,${colors[0]},${colors[1]})"></i></div>
      <div class="brMeta"><span>${c.mastered} / ${c.total} 已掌握</span><span>${pct}%</span></div>
    </div>
  </div>`;
}

function renderBooks(){
  const box = $('#bookList');
  const used = {};
  const parts = [];
  BOOK_GROUPS.forEach(g => {
    const list = g.ids.map(id => BOOKS.find(b => b.id === id)).filter(Boolean);
    if(!list.length) return;
    list.forEach(b => { used[b.id] = 1; });
    parts.push(`<div class="groupTitle">${esc(g.name)}</div>` + list.map(bookRowHTML).join(''));
  });
  const rest = BOOKS.filter(b => !used[b.id]);
  if(rest.length) parts.push('<div class="groupTitle">在线 / 我的词书</div>' + rest.map(bookRowHTML).join(''));
  box.innerHTML = parts.join('');
}

/* ---------------- 词库页 ---------------- */
let filter = 'all', keyword = '';

function rowOf(b, w){
  const s = state.words[b.id + '|' + w.k];
  const starred = state.star && state.star[b.id + '|' + w.k];
  let cls = '', label = '未学';
  if(s){
    if(s.interval >= MASTER_DAYS){ cls = 'master'; label = '已掌握'; }
    else { cls = 'learn'; label = '学习中'; }
    if(s.wrong >= 3) cls = 'wrong';
  }
  if(starred){ cls = 'wrong'; }
  const meaning = (w.s && w.s[0]) || w.c || '';
  return `<div class="row" data-k="${esc(w.k)}">
    <span class="dot ${cls}" title="${label}"></span>
    <span class="k">${esc(w.k)}</span>
    <span class="c">${esc(meaning)}</span>
    <button class="sp" data-say="${esc(w.k)}">🔊</button>
  </div>`;
}

function renderBrowse(){
  const b = book();
  const box = $('#wordList');
  if(!b){ box.innerHTML = '<div class="empty">没有词书</div>'; return; }
  const kw = keyword.trim().toLowerCase();
  const t = TODAY();

  let rows = (b.words || []).filter(w => {
    if(kw){
      const hit = (w.k + ' ' + (w.r || '') + ' ' + (w.s || []).join(' ') + ' ' + (w.c || '')).toLowerCase().includes(kw);
      if(!hit) return false;
    }
    const s = state.words[b.id + '|' + w.k];
    if(filter === 'new') return !s;
    if(filter === 'learn') return s && s.interval < MASTER_DAYS;
    if(filter === 'master') return s && s.interval >= MASTER_DAYS;
    if(filter === 'wrong') return (s && s.wrong >= 3) || (state.star && state.star[b.id + '|' + w.k]);
    return true;
  });

  if(!rows.length){ box.innerHTML = '<div class="empty">这里还没有词</div>'; return; }
  box.innerHTML = rows.map(w => rowOf(b, w)).join('');
}

/* ---------------- 单词详情 ---------------- */
function openWord(k){
  const b = book(), w = (b.words || []).find(x => x.k === k);
  if(!w) return;
  const s = state.words[b.id + '|' + k];
  const status = !s ? '未学' : (s.interval >= MASTER_DAYS ? '已掌握' : '学习中');
  const next = s ? (s.due <= TODAY() ? '今天到期' : s.due) : '—';

  $('#sheetBody').innerHTML = `
    <div class="wdHead">
      <div class="wdWord">${esc(w.k)}</div>
      <div class="wdRom">${w.r ? '[' + esc(w.r) + ']' : ''} ${w.p ? '· ' + esc(w.p) : ''}</div>
    </div>
    <div class="wdActs">
      <button data-act="say">🔊 读单词</button>
      <button data-act="master">标记已掌握</button>
    </div>
    <div class="wdSec">
      <h5>释义</h5>
      <ol class="senses">${(w.s || [w.c || '']).map(x => `<li>${esc(x)}</li>`).join('')}</ol>
    </div>
    ${w.h ? `<div class="wdSec"><h5>汉字 / 词源</h5><div>${esc(w.h)}</div></div>` : ''}
    ${(w.ex && w.ex.length) ? `<div class="wdSec"><h5>例句</h5><div class="exs">${w.ex.map(e => `
      <div class="ex"><div class="ek">${esc(e.k)}</div><div class="et">${esc(e.t || '')}</div>
      <button class="spk" data-say="${esc(e.k)}">🔊</button></div>`).join('')}</div></div>` : ''}
    <div class="wdMeta">
      状态：${status}<br>
      下次复习：${next}<br>
      错误次数：${s ? (s.wrong || 0) : 0}　学习间隔：${s ? s.interval : 0} 天
    </div>`;

  $('#sheet').classList.add('on');
  const body = $('#sheetBody');
  body.onclick = ev => {
    const say = ev.target.closest('[data-say]');
    if(say){ speak(say.dataset.say); return; }
    const act = ev.target.closest('[data-act]');
    if(!act) return;
    if(act.dataset.act === 'say') speak(w.k);
    if(act.dataset.act === 'master'){
      const key = b.id + '|' + k;
      const st = state.words[key] || { ease: 2.5, interval: 0, reps: 0, due: TODAY(), wrong: 0, added: TODAY() };
      st.interval = 60; st.reps = Math.max(st.reps || 0, 5); st.due = addDays(60);
      state.words[key] = st;
      save();
      toast('已标记为掌握');
      closeSheet();
      renderBrowse();
      renderHome();
    }
  };
}

function closeSheet(){ $('#sheet').classList.remove('on'); }

/* ---------------- 统计 ---------------- */
function renderStats(){
  $('#stStreak').textContent = state.streak.days || 0;
  const totalLearned = Object.keys(state.words).length;
  $('#stTotal').textContent = totalLearned;

  // 最近 7 天
  const days = [];
  for(let i = 6; i >= 0; i--) days.push(shiftDate(TODAY(), -i));
  const vals = days.map(d => {
    const l = state.log[d];
    return l ? (l.new || 0) + (l.review || 0) : 0;
  });
  const max = Math.max(1, ...vals);
  const CN = ['日','一','二','三','四','五','六'];
  $('#chart').innerHTML = days.map((d, i) => {
    const h = Math.round(vals[i] / max * 84);
    const wd = CN[new Date(d + 'T00:00:00').getDay()];
    return `<div class="col">
      <span class="val">${vals[i] || ''}</span>
      <i class="bar2${vals[i] ? '' : ' zero'}" style="height:${vals[i] ? Math.max(6, h) : 4}px"></i>
      <span class="lbl">${wd}</span>
    </div>`;
  }).join('');

  const c = bookStats(book());
  const tot = c.total || 1;
  $('#d1').style.width = (c.mastered / tot * 100) + '%';
  $('#d2').style.width = (c.learning / tot * 100) + '%';
  $('#d3').style.width = (c.fresh / tot * 100) + '%';
  $('#lg1').textContent = c.mastered;
  $('#lg2').textContent = c.learning;
  $('#lg3').textContent = c.fresh;
}

/* ---------------- 设置 ---------------- */
function renderSettings(){
  renderProfile();
  $('#dailyNew').value = state.settings.dailyNew;
  $('#rate').value = state.settings.rate;
  $('#autoSpeak').classList.toggle('on', !!state.settings.autoSpeak);
  const b = book();
  $('#foot').innerHTML = `当前词书：${esc(b ? b.name : '无')}<br>
    共 ${BOOKS.length} 本词书 · ${BOOKS.reduce((n, x) => n + (x.words ? x.words.length : 0), 0)} 个词条<br>
    数据保存在本机浏览器，换设备请用「导入备份」`;
}

/* ---------------- 词书中心 ---------------- */
let catalog = null, catalogErr = '', catalogBusy = false, storeKw = '';

function enterStore(){
  renderStore();
  if(!catalogBusy && !catalog) loadCatalog();
}

function loadCatalog(){
  catalogBusy = true;
  catalogErr = '';
  renderStore();
  fetch(CATALOG_URL, { cache: 'no-store' })
    .then(r => { if(!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
    .then(data => {
      catalog = Array.isArray(data) ? { books: data } : data;
      if(!catalog.books) catalog.books = [];
      catalogBusy = false;
      renderStore();
    })
    .catch(err => {
      catalogBusy = false;
      catalogErr = err.message || '网络错误';
      renderStore();
    });
}

function renderStore(){
  const box = $('#storeList');
  if(!box) return;
  if(!catalog){
    box.innerHTML = '<div class="empty">' +
      (catalogErr ? '在线词书加载失败：' + esc(catalogErr) + '<br>可以用下面的「导入自己的词书」' : '正在加载在线词书…') +
      '</div>';
    return;
  }
  const kw = storeKw.trim().toLowerCase();
  const items = catalog.books.filter(b => !kw ||
    (b.name + ' ' + (b.sub || '') + ' ' + (b.tag || '') + ' ' + (b.level || '')).toLowerCase().includes(kw));
  if(!items.length){ box.innerHTML = '<div class="empty">没有匹配的词书</div>'; return; }
  box.innerHTML = items.map(b => {
    const has = BOOKS.some(x => x.id === b.id);
    const colors = b.color || ['#4a6cf7', '#7b5cf8'];
    const n = (b.words || []).length;
    return `<div class="bookRow${has ? ' on' : ''}" data-book="${esc(b.id)}">
      <div class="brIcon" style="background:linear-gradient(135deg,${colors[0]},${colors[1]})">${esc(b.short || b.name.slice(0, 2))}</div>
      <div class="brBody">
        <div class="brName">${esc(b.name)}</div>
        <div class="brSub">${esc(b.sub || '')}</div>
        <div class="brMeta"><span>${n} 词 · ${esc(b.level || '')}</span>
          <button class="brAct${has ? ' rm' : ''}" data-act="${has ? 'rm' : 'add'}" data-id="${esc(b.id)}">${has ? '移除' : '添加'}</button>
        </div>
      </div>
    </div>`;
  }).join('');
}

function addStoreBook(id){
  const b = (catalog && catalog.books || []).find(x => x.id === id);
  if(!b) return;
  if(BOOKS.some(x => x.id === id)){ toast('这本已经在词书里了'); return; }
  const copy = JSON.parse(JSON.stringify(b));
  storeBooks.push(copy);
  BOOKS.push(copy);
  saveStoreBooks();
  renderStore(); renderHome(); renderBooks();
  toast('已添加《' + b.name + '》· ' + copy.words.length + ' 词');
}

function removeStoreBook(id){
  const b = BOOKS.find(x => x.id === id);
  if(!b) return;
  if(!confirm('从本机移除《' + b.name + '》？这本的背词进度也会一起清掉。')) return;
  BOOKS.splice(BOOKS.indexOf(b), 1);
  storeBooks = storeBooks.filter(x => x.id !== id);
  saveStoreBooks();
  Object.keys(state.words).forEach(k => { if(k.indexOf(id + '|') === 0) delete state.words[k]; });
  if(state.settings.bookId === id) state.settings.bookId = BOOKS[0] ? BOOKS[0].id : '';
  save();
  renderStore(); renderHome(); renderBooks();
  toast('已移除');
}

function importBookData(obj){
  if(!obj || !Array.isArray(obj.words) || !obj.words.length) throw new Error('缺少 words 数组');
  const words = obj.words.map(w => {
    const s = Array.isArray(w.s) ? w.s
      : Array.isArray(w.senses) ? w.senses
      : [w.s || w.c || w.meaning || ''].filter(Boolean);
    const rawEx = Array.isArray(w.ex) ? w.ex : (Array.isArray(w.examples) ? w.examples : []);
    return {
      k: String(w.k || w.word || '').trim(),
      r: w.r || w.rom || '',
      p: w.p || w.pos || '',
      h: w.h || w.hanja || '',
      l: Number(w.l || w.lesson || 1) || 1,
      s: s.map(String),
      ex: rawEx.map(e => typeof e === 'string' ? { k: e, t: '' } : { k: e.k || e.ko || '', t: e.t || e.zh || '' })
    };
  }).filter(w => w.k && w.s.length);
  if(!words.length) throw new Error('没有解析出有效词条');
  const name = obj.name || '我的词书';
  const book = {
    id: 'u' + Date.now().toString(36),
    name, short: String(obj.short || name).slice(0, 2),
    sub: obj.sub || ('导入 · ' + words.length + ' 词'),
    level: obj.level || '自定义', tag: obj.tag || '导入',
    color: obj.color || ['#8b5cf6', '#ec4899'],
    words
  };
  storeBooks.push(book); BOOKS.push(book); mergeExamples(); saveStoreBooks();
  renderStore(); renderHome(); renderBooks();
  toast('已导入《' + book.name + '》· ' + words.length + ' 词');
}

/* ---------------- 听力 ---------------- */
let lq = [], li = 0, lTimer = null, lBusy = false, lMode = 'new';
const lSet = { rate: 0.9, gap: 1500, rep: 2, auto: true, zh: true };

function sayAt(text, rate){
  if(!('speechSynthesis' in window)){ toast('这台设备不支持语音'); return; }
  try{
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'ko-KR';
    u.rate = rate || 0.9;
    if(koVoice) u.voice = koVoice;
    speechSynthesis.speak(u);
  }catch(e){}
}

function listenGroup(mode){
  const b = book(), t = TODAY();
  const list = b.words || [];
  if(mode === 'new') return list.filter(w => !state.words[b.id + '|' + w.k]);
  if(mode === 'due') return list.filter(w => {
    const s = state.words[b.id + '|' + w.k];
    return s && s.due <= t;
  });
  return list.filter(w => state.star && state.star[b.id + '|' + w.k]);
}

function renderCounts(){
  if(!$('#lNewCount')) return;
  const b = book();
  if(!b) return;
  $('#lNewCount').textContent = listenGroup('new').length + ' 词';
  $('#lDueCount').textContent = listenGroup('due').length + ' 词';
  $('#lStarCount').textContent = listenGroup('star').length + ' 词';
}

function renderListen(){
  renderCounts();
  if(!lq.length){
    $('#lWord').textContent = '';
    $('#lMean').textContent = '选上面一组开始';
    $('#lTag').textContent = '未开始';
    $('#lProg').textContent = '';
    $('#lBar').style.width = '0%';
    return;
  }
  const w = lq[li] || lq[0];
  $('#lWord').textContent = w.k;
  $('#lMean').textContent = lSet.zh ? ((w.s && w.s[0]) || '') + (w.r ? '　[' + w.r + ']' : '') : '';
  $('#lTag').textContent = lMode === 'new' ? '未学组' : lMode === 'due' ? '复习组' : '生词本';
  $('#lProg').textContent = (li + 1) + ' / ' + lq.length;
  $('#lBar').style.width = ((li + 1) / lq.length * 100) + '%';
}

function stopListen(){
  clearTimeout(lTimer);
  lTimer = null;
  lBusy = false;
  if('speechSynthesis' in window) speechSynthesis.cancel();
  const p = $('#lPlay');
  if(p) p.textContent = '▶';
}

function startListen(mode){
  if(mode) lMode = mode;
  const arr = shuffle(listenGroup(lMode).slice());
  if(!arr.length){ toast('这一组还没有词，先学几个再说'); return; }
  stopListen();
  lq = arr; li = 0;
  renderListen();
  playListen();
}

function playListen(){
  if(!lq.length) return;
  stopListen();
  lBusy = true;
  $('#lPlay').textContent = '❙❙';
  const w = lq[li];
  let rep = 0;
  const once = () => {
    sayAt(w.k, lSet.rate);
    rep++;
    if(rep < lSet.rep){
      lTimer = setTimeout(once, Math.max(700, 1500 / (lSet.rate || 1)));
    }else{
      lTimer = setTimeout(() => {
        if(lSet.auto) moveListen(1, true);
        else { lBusy = false; $('#lPlay').textContent = '▶'; }
      }, lSet.gap);
    }
  };
  once();
}

function moveListen(step, autoplay){
  if(!lq.length) return;
  li = (li + step + lq.length) % lq.length;
  renderListen();
  if(autoplay) playListen();
  else stopListen();
}

/* ---------------- 口语 ---------------- */
let sq = [], si = 0, spTimer = null;

function speakPool(){
  const b = book(), out = [];
  (b.words || []).forEach(w => {
    (w.ex || []).forEach(e => {
      if(e.k && e.k.length >= 4 && out.length < 300) out.push({ k: e.k, t: e.t || '', w: w.k });
    });
  });
  return out;
}

function renderSpeak(){
  if(!sq.length) sq = speakPool();
  const box = $('#spKo');
  if(!box) return;
  if(!sq.length){
    $('#spKo').textContent = '这本书还没有例句';
    $('#spZh').textContent = '';
    $('#spTag').textContent = '0 / 0';
    $('#spFrom').textContent = '';
    return;
  }
  const it = sq[si % sq.length];
  $('#spKo').textContent = it.k;
  $('#spZh').textContent = it.t;
  $('#spTag').textContent = '第 ' + ((si % sq.length) + 1) + ' / ' + sq.length + ' 句';
  $('#spFrom').textContent = '来自「' + it.w + '」';
}

function shadowSpeak(){
  const it = sq[si % sq.length];
  if(!it) return;
  clearInterval(spTimer);
  let n = 3;
  $('#spHint').textContent = '请开始读…… ' + n;
  sayAt(it.k, 0.9);
  spTimer = setInterval(() => {
    n--;
    if(n > 0){ $('#spHint').textContent = '请开始读…… ' + n; return; }
    clearInterval(spTimer);
    $('#spHint').textContent = '再听一遍原句，对比一下语调';
    sayAt(it.k, 0.9);
  }, 1200);
}

/* ---------------- 我的 ---------------- */
function renderProfile(){
  const name = (state.settings.name || '').trim();
  $('#pfName').value = name;
  $('#pfAvatar').textContent = name ? name.slice(0, 1) : '한';
  $('#pfSub').textContent = '本地档案 · 数据只存在这台设备';
}


function init(){
  if(!BOOKS.length){
    document.body.innerHTML = '<div style="padding:40px;text-align:center;font-size:14px">词库加载失败，请检查 words/ 文件夹是否存在</div>';
    return;
  }
  if(!BOOKS.some(b => b.id === state.settings.bookId)) state.settings.bookId = BOOKS[0].id;

  $$('nav button').forEach(btn => btn.addEventListener('click', () => go(btn.dataset.view)));
  $$('[data-go]').forEach(el => el.addEventListener('click', () => go(el.dataset.go)));

  $('#bookCard').addEventListener('click', () => go('books'));
  $('#startBtn').addEventListener('click', () => startStudy('srs'));
  $('#cramBtn').addEventListener('click', () => startStudy('cram'));
  $('#quitBtn').addEventListener('click', () => { renderHome(); show('home'); });

  const card = $('#card');
  card.addEventListener('click', e => {
    if(e.target.closest('[data-say]')) return;
    if(e.target.id === 'cSpeak') return;
  });
  $('#cSpeak').addEventListener('click', e => {
    e.stopPropagation();
    if(queue[cur]) speak(queue[cur].k);
  });
  $('#cStar').addEventListener('click', e => {
    e.stopPropagation();
    const b = book(), w = queue[cur];
    if(!b || !w) return;
    const k = wkey(b, w);
    state.star = state.star || {};
    if(state.star[k]) delete state.star[k];
    else state.star[k] = 1;
    save();
    const on = !!state.star[k];
    const st = $('#cStar');
    st.classList.toggle('on', on);
    st.textContent = on ? '★' : '☆';
    toast(on ? '已加入生词本' : '已移出生词本');
  });
  $('#card').addEventListener('click', e => {
    const sp = e.target.closest('[data-say]');
    if(sp){ e.stopPropagation(); speak(sp.dataset.say); }
  }, true);

  $('#opts').addEventListener('click', e => {
    const btn = e.target.closest('.opt');
    if(btn) chooseOpt(Number(btn.dataset.i));
  });

  $('#barMain').addEventListener('click', () => { if(barMainFn) barMainFn(); });
  $('#barAlt').addEventListener('click', () => { if(barAltFn) barAltFn(); });

  /* 拼写复习 */
  $('#spellBtn').addEventListener('click', startSpell);
  $('#spBack').addEventListener('click', () => { renderHome(); show('home'); });
  $('#spSubmit').addEventListener('click', submitSpell);
  $('#spHintBtn').addEventListener('click', spellHint);
  $('#spSkip').addEventListener('click', skipSpell);
  $('#spInput').addEventListener('keydown', e => {
    if(e.key === 'Enter'){ e.preventDefault(); submitSpell(); }
  });

  $('#chips').addEventListener('click', e => {
    const c = e.target.closest('.chip');
    if(!c) return;
    $$('.chip').forEach(x => x.classList.toggle('on', x === c));
    filter = c.dataset.f;
    renderBrowse();
  });
  $('#searchInput').addEventListener('input', e => { keyword = e.target.value; renderBrowse(); });
  $('#wordList').addEventListener('click', e => {
    const sp = e.target.closest('.sp');
    if(sp){ e.stopPropagation(); speak(sp.dataset.say); return; }
    const row = e.target.closest('.row');
    if(row) openWord(row.dataset.k);
  });

  $('#bookList').addEventListener('click', e => {
    const row = e.target.closest('.bookRow');
    if(!row) return;
    if(row.dataset.id === state.settings.bookId){ go('home'); return; }
    state.settings.bookId = row.dataset.id;
    save();
    toast('已切换到《' + book().name + '》');
    renderHome();
    go('home');
  });

  $('#sheet').addEventListener('click', e => { if(e.target.id === 'sheet') closeSheet(); });

  $('#dailyNew').addEventListener('change', e => {
    let v = parseInt(e.target.value, 10);
    if(isNaN(v) || v < 0) v = 0;
    if(v > 200) v = 200;
    state.settings.dailyNew = v;
    e.target.value = v;
    save(); renderHome();
  });
  $('#rate').addEventListener('input', e => {
    state.settings.rate = parseFloat(e.target.value) || 0.9;
    save();
  });
  $('#rate').addEventListener('change', () => speak('안녕하세요'));
  $('#autoSpeak').addEventListener('click', () => {
    state.settings.autoSpeak = !state.settings.autoSpeak;
    $('#autoSpeak').classList.toggle('on', state.settings.autoSpeak);
    save();
  });

  $('#exportBtn').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = '韩语单词备份-' + TODAY() + '.json';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 800);
    toast('已导出备份');
  });
  $('#importBtn').addEventListener('click', () => $('#importFile').click());
  $('#importFile').addEventListener('change', e => {
    const f = e.target.files[0];
    if(!f) return;
    const r = new FileReader();
    r.onload = () => {
      try{
        const s = JSON.parse(r.result);
        if(!s || !s.words || !s.settings) throw new Error('文件格式不对');
        state = s;
        state.log = state.log || {};
        state.streak = state.streak || { last:'', days:0 };
        save();
        go('home'); renderSettings();
        toast('导入成功');
      }catch(err){ toast('导入失败：' + err.message); }
    };
    r.readAsText(f);
    e.target.value = '';
  });
  $('#resetBtn').addEventListener('click', () => {
    if(!confirm('确定清空全部学习进度？无法撤销。')) return;
    if(!confirm('再确认一次：所有复习间隔和掌握状态都会重置。')) return;
    state.words = {}; state.log = {}; state.streak = { last:'', days:0 };
    save();
    go('home');
    toast('已清空');
  });

  /* 词书中心 */
  $('#storeSearch').addEventListener('input', e => { storeKw = e.target.value; renderStore(); });
  $('#storeList').addEventListener('click', e => {
    const act = e.target.closest('[data-act]');
    if(act){
      e.stopPropagation();
      if(act.dataset.act === 'add') addStoreBook(act.dataset.id);
      else removeStoreBook(act.dataset.id);
      return;
    }
    const row = e.target.closest('[data-book]');
    if(row && !BOOKS.some(x => x.id === row.dataset.book)) addStoreBook(row.dataset.book);
  });
  $('#storeImportBtn').addEventListener('click', () => $('#storeImportFile').click());
  $('#storeImportFile').addEventListener('change', e => {
    const f = e.target.files[0];
    if(!f) return;
    const rd = new FileReader();
    rd.onload = () => {
      try{ importBookData(JSON.parse(rd.result)); }
      catch(err){ toast('导入失败：' + err.message); }
    };
    rd.readAsText(f);
    e.target.value = '';
  });
  $('#storePasteBtn').addEventListener('click', () => {
    const t = prompt('把词书 JSON 粘贴到这里（含 name 和 words）：');
    if(!t) return;
    try{ importBookData(JSON.parse(t)); }
    catch(err){ toast('导入失败：' + err.message); }
  });

  /* 听力 */
  $$('[data-lmode]').forEach(btn => btn.addEventListener('click', () => startListen(btn.dataset.lmode)));
  $('#lPlay').addEventListener('click', () => {
    if(lBusy){ stopListen(); return; }
    if(!lq.length) startListen(lMode); else playListen();
  });
  $('#lPrev').addEventListener('click', () => moveListen(-1, false));
  $('#lNext').addEventListener('click', () => moveListen(1, false));
  $('#lRate').addEventListener('input', e => { lSet.rate = parseFloat(e.target.value) || 0.9; });
  $('#lGap').addEventListener('change', e => { lSet.gap = parseInt(e.target.value, 10) || 1500; });
  $('#lRep').addEventListener('change', e => { lSet.rep = parseInt(e.target.value, 10) || 2; });
  $('#lAuto').addEventListener('click', e => { lSet.auto = !lSet.auto; e.currentTarget.classList.toggle('on', lSet.auto); });
  $('#lZh').addEventListener('click', e => { lSet.zh = !lSet.zh; e.currentTarget.classList.toggle('on', lSet.zh); renderListen(); });

  /* 口语 */
  $('#spPlay').addEventListener('click', () => { const it = sq[si % (sq.length || 1)]; if(it) sayAt(it.k, 0.9); });
  $('#spSlow').addEventListener('click', () => { const it = sq[si % (sq.length || 1)]; if(it) sayAt(it.k, 0.6); });
  $('#spShadow').addEventListener('click', shadowSpeak);
  $('#spNext').addEventListener('click', () => { si = (si + 1) % Math.max(1, sq.length); renderSpeak(); });

  /* 我的 */
  $('#pfName').addEventListener('input', e => {
    state.settings.name = e.target.value.slice(0, 12);
    save();
    $('#pfAvatar').textContent = state.settings.name ? state.settings.name.slice(0, 1) : '한';
    renderHome();
  });

  document.addEventListener('keydown', e => {
    if(e.target && e.target.id === 'spInput') return;
    if($('#v-spell').classList.contains('on')){
      if(e.code === 'Enter'){ e.preventDefault(); submitSpell(); }
      return;
    }
    if(!$('#v-study').classList.contains('on')) return;
    if(step === 'quiz' && /^[1-4]$/.test(e.key)){ e.preventDefault(); chooseOpt(Number(e.key) - 1); return; }
    if(e.code === 'Enter' || e.code === 'Space'){
      e.preventDefault();
      if(pendingAdvance || step === 'answered') advance();
    }
  });

  renderHome();
  renderSettings();

  if('serviceWorker' in navigator && location.protocol.startsWith('http')){
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
}

document.addEventListener('DOMContentLoaded', init);
