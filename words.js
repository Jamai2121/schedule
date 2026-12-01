// words.js — тренажёр слов (пара «Иностранный язык»)
import { doc, getDoc, setDoc } from 'https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js';

const CACHE_KEY = 'words_cache_v1';
const STYLE_ID = 'words-style';

let CTX = { db: null, isAdmin: () => false, uid: '' };
let BLOCKS = [];
let idx = 0;
let editing = false;
let mode = null;            // 'choice' | 'recall'
let dirty = false;
let bulkOpen = false;
let modalEl = null;
let keyHandler = null;
let undoRow = null;
let T = null;

/* ---------------- оформление ---------------- */
const CSS = `
#words-modal .modal-content{width:min(820px,96vw);max-width:96vw;max-height:88vh;overflow:hidden;
  display:flex;flex-direction:column;padding:18px;box-sizing:border-box;}
#words-modal h2{margin:0 0 12px;font-size:19px;line-height:1.2;}
#words-modal .w-nav{display:flex;align-items:center;gap:10px;margin-bottom:10px;flex:0 0 auto;}
#words-modal .w-nav .nav-btn{flex:0 0 auto;width:44px;height:38px;}
#words-modal .w-title{flex:1;min-width:0;text-align:center;font-weight:700;font-size:14px;color:var(--text);}
#words-modal .w-sub{display:block;font-weight:500;font-size:12px;color:var(--muted);margin-top:3px;}
#words-modal .w-status{flex:0 0 auto;font-size:12px;color:var(--muted);min-height:0;display:flex;
  align-items:center;gap:8px;flex-wrap:wrap;}
#words-modal .w-status.err{color:#dc2626;font-weight:600;}
#words-modal .w-status.ok{color:#16a34a;font-weight:600;}
#words-modal .w-body{flex:1 1 auto;overflow-y:auto;overscroll-behavior:contain;margin-top:8px;
  padding-right:8px;margin-right:-8px;scrollbar-width:thin;scrollbar-color:var(--border-today) var(--hover);}
#words-modal .w-body::-webkit-scrollbar{width:10px;}
#words-modal .w-body::-webkit-scrollbar-track{background:var(--hover);border-radius:9px;}
#words-modal .w-body::-webkit-scrollbar-thumb{background:var(--border-today);border-radius:9px;border:2px solid var(--bg);}
#words-modal .w-actions{flex:0 0 auto;display:flex;flex-wrap:wrap;gap:8px;align-items:center;
  padding:12px 0 2px;margin-top:10px;border-top:1px solid var(--hover);}
#words-modal .w-spacer{flex:1 1 auto;}

#words-modal .w-btn{appearance:none;width:auto;font:inherit;font-size:14px;font-weight:600;
  padding:10px 15px;border-radius:11px;border:1px solid var(--hover);background:var(--hover);
  color:var(--text);cursor:pointer;transition:transform .12s ease,border-color .18s,background .18s,box-shadow .18s;}
#words-modal .w-btn:hover:not(:disabled){border-color:var(--border-today);transform:translateY(-1px);}
#words-modal .w-btn:active:not(:disabled){transform:translateY(0) scale(.98);}
#words-modal .w-btn:disabled{opacity:.42;cursor:not-allowed;}
#words-modal .w-primary{background:var(--border-today);border-color:var(--border-today);color:#fff;}
#words-modal .w-danger{background:rgba(220,38,38,.12);border-color:rgba(220,38,38,.42);color:#dc2626;}
#words-modal .w-ghost{background:transparent;}
#words-modal .w-mini{padding:7px 11px;font-size:13px;border-radius:9px;}

#words-modal .w-input{width:100%;box-sizing:border-box;font:inherit;font-size:15px;line-height:1.35;
  padding:11px 12px;border-radius:10px;border:1px solid var(--hover);background:var(--bg);color:var(--text);
  transition:border-color .18s,box-shadow .18s;}
#words-modal .w-input::placeholder{color:var(--muted);opacity:.65;}
#words-modal .w-input:focus{outline:none;border-color:var(--border-today);box-shadow:0 0 0 3px var(--hover);}
#words-modal textarea.w-input{min-height:120px;resize:vertical;font-size:14px;}
#words-modal .w-label{display:none;font-size:11px;font-weight:700;letter-spacing:.03em;
  text-transform:uppercase;color:var(--muted);margin-bottom:5px;}
#words-modal .w-field{display:block;min-width:0;}
#words-modal .w-blockname{margin-bottom:12px;}
#words-modal .w-blockname .w-label{display:block;}

#words-modal .w-toolbar{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px;}
#words-modal .w-count{font-size:12px;font-weight:700;color:var(--muted);}
#words-modal .w-head,#words-modal .w-card{display:grid;
  grid-template-columns:30px minmax(0,1fr) minmax(0,1fr) minmax(0,1fr) 40px;gap:8px;align-items:center;}
#words-modal .w-head{position:sticky;top:0;z-index:3;background:var(--bg);padding:8px 0;
  font-size:11px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:var(--muted);
  border-bottom:1px solid var(--hover);}
#words-modal .w-card{padding:7px 0;border-bottom:1px dashed var(--hover);}
#words-modal .w-card.bad .w-input{border-color:rgba(220,38,38,.6);box-shadow:0 0 0 3px rgba(220,38,38,.12);}
#words-modal .w-num{font-size:12px;font-weight:700;color:var(--muted);text-align:center;}
#words-modal .w-del{width:40px;height:40px;padding:0;border-radius:10px;font-size:15px;line-height:1;
  border:1px solid rgba(220,38,38,.35);background:rgba(220,38,38,.10);color:#dc2626;cursor:pointer;
  transition:background .18s,transform .12s;}
#words-modal .w-del:hover{background:rgba(220,38,38,.22);transform:translateY(-1px);}
#words-modal .w-bulk{border:1px solid var(--hover);border-radius:12px;padding:12px;margin-bottom:12px;background:var(--hover);}
#words-modal .w-bulk p{margin:0 0 8px;font-size:12px;color:var(--muted);line-height:1.5;}
#words-modal .w-bulk code{background:var(--bg);padding:1px 5px;border-radius:5px;font-size:12px;}

#words-modal .w-table{width:100%;border-collapse:collapse;font-size:14px;}
#words-modal .w-table th{position:sticky;top:0;background:var(--bg);text-align:left;font-size:11px;
  letter-spacing:.04em;text-transform:uppercase;color:var(--muted);padding:8px 10px;border-bottom:1px solid var(--hover);}
#words-modal .w-table td{padding:9px 10px;border-bottom:1px dashed var(--hover);vertical-align:top;}
#words-modal .w-table td:first-child{font-weight:700;}
#words-modal .w-table td:nth-child(2){color:var(--muted);}
#words-modal .w-empty{text-align:center;color:var(--muted);font-size:14px;padding:26px 10px;}

#words-modal .w-quiz{display:flex;flex-direction:column;gap:14px;padding:2px 0 6px;}
#words-modal .w-prompt{text-align:center;padding:20px 16px;border-radius:16px;background:var(--hover);
  border:1px solid var(--hover);}
#words-modal .w-q{font-size:clamp(22px,5vw,30px);font-weight:800;line-height:1.2;word-break:break-word;}
#words-modal .w-hint{font-size:12px;color:var(--muted);margin-top:8px;}
#words-modal .w-score{display:flex;gap:14px;justify-content:center;font-size:12px;color:var(--muted);}
#words-modal .w-score b{color:var(--text);font-size:14px;}
#words-modal .w-opts{display:grid;grid-template-columns:1fr 1fr;gap:10px;}
#words-modal .w-opt{position:relative;overflow:hidden;text-align:left;font:inherit;color:var(--text);
  padding:14px 14px 14px 46px;border-radius:14px;border:1px solid var(--hover);background:var(--bg);
  cursor:pointer;transition:transform .12s,border-color .18s,background .18s,box-shadow .18s,opacity .2s;}
#words-modal .w-opt:hover:not(:disabled){border-color:var(--border-today);transform:translateY(-2px);}
#words-modal .w-opt:disabled{cursor:default;}
#words-modal .w-key{position:absolute;left:12px;top:50%;transform:translateY(-50%);width:24px;height:24px;
  border-radius:8px;background:var(--hover);color:var(--muted);font-size:12px;font-weight:700;
  display:flex;align-items:center;justify-content:center;}
#words-modal .w-en{display:block;font-size:17px;font-weight:700;word-break:break-word;}
#words-modal .w-tr{display:block;font-size:13px;color:var(--muted);margin-top:4px;word-break:break-word;}
#words-modal .w-opt.ok{border-color:#16a34a;background:rgba(22,163,74,.15);box-shadow:0 0 0 3px rgba(22,163,74,.18);animation:w-pop .32s ease;}
#words-modal .w-opt.ok .w-key{background:#16a34a;color:#fff;}
#words-modal .w-opt.no{border-color:#dc2626;background:rgba(220,38,38,.15);animation:w-shake .34s ease;}
#words-modal .w-opt.no .w-key{background:#dc2626;color:#fff;}
#words-modal .w-opt.dim{opacity:.45;}
#words-modal .w-spark{position:absolute;left:50%;top:50%;width:7px;height:7px;border-radius:50%;
  background:#16a34a;pointer-events:none;animation:w-spark .62s ease-out forwards;}

#words-modal .w-secret{position:relative;border-radius:16px;border:1px dashed var(--border-today);
  background:var(--hover);padding:26px 16px;text-align:center;cursor:pointer;overflow:hidden;
  transition:border-color .25s,box-shadow .25s;}
#words-modal .w-secret:hover{box-shadow:0 0 0 3px var(--hover);}
#words-modal .w-secret .w-hidden{filter:blur(10px);opacity:.5;transform:scale(.97);
  transition:filter .38s ease,opacity .38s ease,transform .38s ease;}
#words-modal .w-secret.open{border-style:solid;border-color:#16a34a;}
#words-modal .w-secret.open .w-hidden{filter:blur(0);opacity:1;transform:scale(1);}
#words-modal .w-cover{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;
  font-size:14px;font-weight:700;color:var(--text);transition:opacity .32s ease;
  background:linear-gradient(100deg,var(--hover),var(--bg),var(--hover));background-size:220% 100%;
  animation:w-sheen 3.2s linear infinite;}
#words-modal .w-secret.open .w-cover{opacity:0;pointer-events:none;}

@keyframes w-pop{0%{transform:scale(1)}45%{transform:scale(1.035)}100%{transform:scale(1)}}
@keyframes w-shake{0%,100%{transform:translateX(0)}20%{transform:translateX(-6px)}45%{transform:translateX(5px)}70%{transform:translateX(-3px)}}
@keyframes w-spark{to{transform:translate(var(--dx),var(--dy)) scale(0);opacity:0}}
@keyframes w-sheen{0%{background-position:0% 50%}100%{background-position:220% 50%}}

@media (max-width:680px){
  #words-modal .modal-content{padding:14px;max-height:92vh;}
  #words-modal .w-head{display:none;}
  #words-modal .w-card{grid-template-columns:1fr 40px;
    grid-template-areas:"num del" "en en" "tr tr" "ru ru";gap:7px;padding:11px;margin-bottom:9px;
    border:1px solid var(--hover);border-radius:13px;background:var(--hover);}
  #words-modal .w-num{grid-area:num;text-align:left;}
  #words-modal .w-del{grid-area:del;}
  #words-modal .w-f-en{grid-area:en;}
  #words-modal .w-f-tr{grid-area:tr;}
  #words-modal .w-f-ru{grid-area:ru;}
  #words-modal .w-label{display:block;}
  #words-modal .w-input{background:var(--bg);}
  #words-modal .w-opts{grid-template-columns:1fr;}
  #words-modal .w-actions .w-btn{flex:1 1 auto;text-align:center;}
}
@media (prefers-reduced-motion:reduce){
  #words-modal *{animation:none!important;transition:none!important;}
}
`;

function injectStyle() {
  if (document.getElementById(STYLE_ID)) return;
  const s = document.createElement('style');
  s.id = STYLE_ID;
  s.textContent = CSS;
  document.head.appendChild(s);
}

/* ---------------- утилиты ---------------- */
const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
};
const q = sel => modalEl ? modalEl.querySelector(sel) : null;
const qa = sel => modalEl ? Array.from(modalEl.querySelectorAll(sel)) : [];

function shuffle(a) {
  const r = a.slice();
  for (let i = r.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const t = r[i]; r[i] = r[j]; r[j] = t;
  }
  return r;
}
function readCache() {
  try {
    const o = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null');
    return (o && Array.isArray(o.blocks)) ? o.blocks : null;
  } catch (e) { return null; }
}
function writeCache() {
  try { localStorage.setItem(CACHE_KEY, JSON.stringify({ blocks: BLOCKS, ts: Date.now() })); } catch (e) {}
}
function normalize(list) {
  return (Array.isArray(list) ? list : []).map((b, i) => ({
    id: b && b.id ? String(b.id) : 'b' + i,
    title: b && b.title ? String(b.title) : 'Блок ' + (i + 1),
    words: (b && Array.isArray(b.words) ? b.words : []).map(w => ({
      en: String((w && w.en) || ''), tr: String((w && w.tr) || ''), ru: String((w && w.ru) || '')
    }))
  }));
}
const validWords = b => ((b && b.words) || []).filter(w => w.en && w.ru);
const block = () => BLOCKS[idx] || null;

async function persist() {
  await setDoc(doc(CTX.db, 'content', 'words'), {
    blocks: BLOCKS, updatedAt: Date.now(), updatedBy: CTX.uid
  });
  writeCache();
}

/* ---------------- жизненный цикл ---------------- */
export async function openWords(ctx) {
  CTX = ctx || CTX;
  injectStyle();
  teardown();
  const cached = readCache();
  BLOCKS = normalize(cached || []);
  idx = 0; editing = false; mode = null; dirty = false; bulkOpen = false; undoRow = null; T = null;
  build();
  render();
  try {
    const snap = await getDoc(doc(CTX.db, 'content', 'words'));
    BLOCKS = normalize(snap.exists() ? snap.data().blocks : []);
    writeCache();
    if (idx >= BLOCKS.length) idx = 0;
    render();
  } catch (e) {
    if (!cached) setStatus('Не удалось загрузить слова: ' + (e.code || e.message), 'err');
  }
}

function mayLeave() {
  if (!dirty) return true;
  return confirm('В блоке есть несохранённые изменения. Уйти без сохранения?');
}
function teardown() {
  if (modalEl) { modalEl.remove(); modalEl = null; }
  if (keyHandler) { document.removeEventListener('keydown', keyHandler); keyHandler = null; }
}
function close() {
  if (!mayLeave()) return;
  dirty = false;
  teardown();
}

function build() {
  modalEl = el('div', 'modal');
  modalEl.id = 'words-modal';
  const card = el('div', 'modal-content');
  const x = el('button', 'modal-close', '×');
  x.type = 'button';
  x.addEventListener('click', close);
  card.appendChild(x);
  card.appendChild(el('h2', null, '📖 Тренировка слов'));

  const nav = el('div', 'w-nav');
  const prev = el('button', 'nav-btn', '←');
  const next = el('button', 'nav-btn', '→');
  prev.type = 'button'; next.type = 'button';
  prev.title = 'Предыдущий блок'; next.title = 'Следующий блок';
  prev.addEventListener('click', () => shift(-1));
  next.addEventListener('click', () => shift(1));
  const title = el('div', 'w-title');
  nav.appendChild(prev); nav.appendChild(title); nav.appendChild(next);
  card.appendChild(nav);

  card.appendChild(el('div', 'w-status'));
  card.appendChild(el('div', 'w-body'));
  card.appendChild(el('div', 'w-actions'));
  modalEl.appendChild(card);
  document.body.appendChild(modalEl);

  modalEl.addEventListener('click', e => { if (e.target === modalEl) close(); });
  keyHandler = onKey;
  document.addEventListener('keydown', keyHandler);
}

function setStatus(text, kind, actionText, actionFn) {
  const s = q('.w-status');
  if (!s) return;
  s.textContent = '';
  s.className = 'w-status' + (kind ? ' ' + kind : '');
  if (text) s.appendChild(el('span', null, text));
  if (actionText && actionFn) {
    const b = el('button', 'w-btn w-mini w-ghost', actionText);
    b.type = 'button';
    b.addEventListener('click', actionFn);
    s.appendChild(b);
  }
}

function shift(d) {
  if (!BLOCKS.length) return;
  if (editing && !mayLeave()) return;
  dirty = false; editing = false; bulkOpen = false; undoRow = null;
  idx = (idx + d + BLOCKS.length) % BLOCKS.length;
  if (mode) newQuestion();
  render();
}

function btn(text, fn, cls) {
  const b = el('button', 'w-btn' + (cls ? ' ' + cls : ''), text);
  b.type = 'button';
  b.addEventListener('click', fn);
  return b;
}

/* ---------------- рендер ---------------- */
function render() {
  if (!modalEl) return;
  const body = q('.w-body'), actions = q('.w-actions'), title = q('.w-title');
  body.textContent = ''; actions.textContent = '';
  setStatus('');
  const b = block();

  if (!b) {
    title.textContent = 'Блоков нет';
    body.appendChild(el('div', 'w-empty', 'Слов пока нет. Админ может добавить первый блок.'));
    if (CTX.isAdmin()) actions.appendChild(btn('➕ Добавить блок', addBlock, 'w-primary'));
    return;
  }

  const n = validWords(b).length;
  title.textContent = b.title;
  title.appendChild(el('span', 'w-sub',
    'Блок ' + (idx + 1) + ' / ' + BLOCKS.length + ' · слов: ' + n));

  if (mode) { renderQuiz(body, actions); return; }
  if (editing && CTX.isAdmin()) { renderEdit(b, body, actions); return; }

  if (!b.words.length) body.appendChild(el('div', 'w-empty', 'В этом блоке пока нет слов'));
  else body.appendChild(table(b.words));

  const canTrain = n >= 2;
  actions.appendChild(btn('🎯 Тренировка с выбором слов', () => startMode('choice'), 'w-primary'))
    .disabled = !canTrain;
  actions.appendChild(btn('🧠 Тренировка на запоминание', () => startMode('recall')));
  actions.lastChild.disabled = !n;
  if (!canTrain && n) actions.appendChild(el('span', 'w-count', 'Для выбора нужно минимум 2 слова'));
  if (CTX.isAdmin()) {
    actions.appendChild(el('span', 'w-spacer'));
    actions.appendChild(btn('✏️ Редактировать', () => { editing = true; render(); focusFirst(); }, 'w-mini'));
    actions.appendChild(btn('➕ Блок', addBlock, 'w-mini'));
    actions.appendChild(btn('🗑 Блок', delBlock, 'w-mini w-danger'));
  }
}

function table(words) {
  const t = el('table', 'w-table');
  const head = document.createElement('thead');
  const hr = document.createElement('tr');
  ['Слово', 'Транскрипция', 'Перевод'].forEach(h => hr.appendChild(el('th', null, h)));
  head.appendChild(hr); t.appendChild(head);
  const tb = document.createElement('tbody');
  words.forEach(w => {
    const tr = document.createElement('tr');
    [w.en, w.tr, w.ru].forEach(v => tr.appendChild(el('td', null, v || '—')));
    tb.appendChild(tr);
  });
  t.appendChild(tb);
  return t;
}

/* ---------------- редактор ---------------- */
function field(kind, label, value, placeholder) {
  const wrap = el('label', 'w-field w-f-' + kind);
  wrap.appendChild(el('span', 'w-label', label));
  const i = el('input', 'w-input');
  i.type = 'text';
  i.value = value || '';
  i.placeholder = placeholder;
  i.dataset.k = kind;
  i.autocomplete = 'off';
  i.spellcheck = kind === 'en';
  i.addEventListener('input', () => {
    dirty = true;
    const card = i.closest('.w-card');
    if (card) card.classList.remove('bad');
  });
  i.addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); nextField(i); }
  });
  wrap.appendChild(i);
  return wrap;
}

function wordCard(w, number) {
  const card = el('div', 'w-card');
  card.appendChild(el('span', 'w-num', String(number)));
  card.appendChild(field('en', 'Слово (англ.)', w.en, 'например: environment'));
  card.appendChild(field('tr', 'Транскрипция рус.', w.tr, 'инвайронмэнт'));
  card.appendChild(field('ru', 'Перевод', w.ru, 'окружающая среда'));
  const del = el('button', 'w-del', '🗑');
  del.type = 'button';
  del.title = 'Удалить слово';
  del.addEventListener('click', () => {
    const list = q('.w-rows');
    const pos = Array.from(list.children).indexOf(card);
    const data = readCard(card);
    card.remove();
    renumber();
    dirty = true;
    updateCount();
    if (data.en || data.ru) {
      undoRow = { pos, data };
      setStatus('Слово удалено', '', '↩ Вернуть', () => {
        const l = q('.w-rows');
        if (!l || !undoRow) return;
        const c = wordCard(undoRow.data, 0);
        l.insertBefore(c, l.children[undoRow.pos] || null);
        undoRow = null;
        renumber(); updateCount();
        setStatus('Слово возвращено', 'ok');
        const f = c.querySelector('input');
        if (f) f.focus();
      });
    }
  });
  card.appendChild(del);
  return card;
}

function readCard(card) {
  const get = k => {
    const i = card.querySelector('[data-k="' + k + '"]');
    return i ? i.value.trim() : '';
  };
  return { en: get('en'), tr: get('tr'), ru: get('ru') };
}
function renumber() {
  qa('.w-rows .w-card').forEach((c, i) => {
    const n = c.querySelector('.w-num');
    if (n) n.textContent = String(i + 1);
  });
}
function updateCount() {
  const c = q('.w-count');
  if (c) c.textContent = 'Слов: ' + qa('.w-rows .w-card').length;
}
function addWordRow(w) {
  const list = q('.w-rows');
  if (!list) return null;
  const card = wordCard(w || {}, list.children.length + 1);
  list.appendChild(card);
  dirty = true;
  updateCount();
  const first = card.querySelector('input');
  if (first) {
    first.focus();
    card.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
  return card;
}
function nextField(input) {
  const inputs = qa('.w-rows input');
  const i = inputs.indexOf(input);
  if (i >= 0 && i < inputs.length - 1) { inputs[i + 1].focus(); return; }
  addWordRow();
}
function focusFirst() {
  requestAnimationFrame(() => {
    const i = q('.w-rows input') || q('.w-blockname input');
    if (i) i.focus();
  });
}

function renderEdit(b, body, actions) {
  const nameWrap = el('label', 'w-field w-blockname');
  nameWrap.appendChild(el('span', 'w-label', 'Название блока'));
  const name = el('input', 'w-input');
  name.type = 'text';
  name.value = b.title;
  name.placeholder = 'Например: Слова на стр. 84';
  name.addEventListener('input', () => { dirty = true; });
  name.addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); const f = q('.w-rows input'); if (f) f.focus(); else addWordRow(); }
  });
  nameWrap.appendChild(name);
  body.appendChild(nameWrap);

  const bar = el('div', 'w-toolbar');
  bar.appendChild(el('span', 'w-count', 'Слов: ' + b.words.length));
  bar.appendChild(el('span', 'w-spacer'));
  bar.appendChild(btn('📋 Вставить списком', () => { bulkOpen = !bulkOpen; render(); }, 'w-mini w-ghost'));
  bar.appendChild(btn('➕ Добавить слово', () => addWordRow(), 'w-mini w-primary'));
  body.appendChild(bar);

  if (bulkOpen) body.appendChild(bulkPanel());

  const head = el('div', 'w-head');
  head.appendChild(el('span', null, '№'));
  head.appendChild(el('span', null, 'Слово (англ.)'));
  head.appendChild(el('span', null, 'Транскрипция рус.'));
  head.appendChild(el('span', null, 'Перевод'));
  head.appendChild(el('span', null, ''));
  body.appendChild(head);

  const list = el('div', 'w-rows');
  if (b.words.length) b.words.forEach((w, i) => list.appendChild(wordCard(w, i + 1)));
  else list.appendChild(wordCard({}, 1));
  body.appendChild(list);

  actions.appendChild(btn('💾 Сохранить блок', () => saveBlock(name), 'w-primary'));
  actions.appendChild(btn('Отмена', () => {
    if (!mayLeave()) return;
    dirty = false; editing = false; bulkOpen = false;
    BLOCKS = normalize(readCache() || BLOCKS);
    if (idx >= BLOCKS.length) idx = Math.max(0, BLOCKS.length - 1);
    render();
  }, 'w-ghost'));
  actions.appendChild(el('span', 'w-spacer'));
  actions.appendChild(el('span', 'w-count', 'Enter — следующее поле'));
  updateCount();
}

function bulkPanel() {
  const box = el('div', 'w-bulk');
  const p = el('p');
  p.appendChild(document.createTextNode('По одной строке на слово: '));
  p.appendChild(el('code', null, 'слово — транскрипция — перевод'));
  p.appendChild(document.createTextNode('. Разделители: тире, точка с запятой, вертикальная черта | или табуляция (вставка из Excel/Таблиц). Строка из двух частей читается как «слово — перевод».'));
  box.appendChild(p);
  const ta = el('textarea', 'w-input');
  ta.placeholder = 'environment — инвайронмэнт — окружающая среда\nresearch — рисёч — исследование';
  box.appendChild(ta);
  const row = el('div', 'w-toolbar');
  row.style.marginTop = '8px';
  const info = el('span', 'w-count', 'Распознано: 0');
  const parse = () => parseBulk(ta.value);
  ta.addEventListener('input', () => { info.textContent = 'Распознано: ' + parse().length; });
  row.appendChild(info);
  row.appendChild(el('span', 'w-spacer'));
  row.appendChild(btn('Добавить в блок', () => {
    const rows = parse();
    if (!rows.length) { setStatus('Не распознано ни одной строки', 'err'); return; }
    const list = q('.w-rows');
    const empty = list && list.children.length === 1 && !readCard(list.children[0]).en && !readCard(list.children[0]).ru;
    if (empty) list.textContent = '';
    rows.forEach(w => list.appendChild(wordCard(w, list.children.length + 1)));
    renumber(); updateCount();
    dirty = true; bulkOpen = false;
    render();
    setStatus('Добавлено слов: ' + rows.length, 'ok');
  }, 'w-mini w-primary'));
  box.appendChild(row);
  requestAnimationFrame(() => ta.focus());
  return box;
}
function parseBulk(text) {
  const out = [];
  String(text || '').split(/\r?\n/).forEach(line => {
    const s = line.trim();
    if (!s) return;
    const parts = s.split(/\t+|\s*[;|]\s*|\s+[—–-]\s+/).map(x => x.trim()).filter(Boolean);
    if (parts.length < 2) return;
    const en = parts[0];
    const tr = parts.length >= 3 ? parts[1] : '';
    const ru = parts.length >= 3 ? parts[2] : parts[1];
    out.push({ en, tr, ru });
  });
  return out;
}

async function saveBlock(nameInput) {
  const cards = qa('.w-rows .w-card');
  const words = [];
  let bad = null;
  cards.forEach(c => {
    c.classList.remove('bad');
    const w = readCard(c);
    if (!w.en && !w.ru && !w.tr) return;
    if (!w.en || !w.ru) { if (!bad) bad = c; c.classList.add('bad'); return; }
    words.push(w);
  });
  if (bad) {
    setStatus('Заполни слово и перевод в подсвеченной строке', 'err');
    const i = bad.querySelector('.w-input');
    if (i) { i.focus(); bad.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
    return;
  }
  const title = nameInput.value.trim() || ('Блок ' + (idx + 1));
  BLOCKS[idx] = { id: BLOCKS[idx].id, title, words };
  setStatus('Сохранение…');
  try {
    await persist();
    dirty = false; editing = false; bulkOpen = false; undoRow = null;
    render();
    setStatus('Сохранено · слов: ' + words.length, 'ok');
  } catch (e) {
    setStatus('Не сохранилось: ' + (e.code === 'permission-denied' ? 'нет прав' : e.message), 'err');
  }
}

function addBlock() {
  if (editing && !mayLeave()) return;
  BLOCKS.push({ id: 'b' + Date.now(), title: 'Блок ' + (BLOCKS.length + 1), words: [] });
  idx = BLOCKS.length - 1;
  editing = true; dirty = true; mode = null; bulkOpen = false;
  render();
  const n = q('.w-blockname input');
  if (n) { n.focus(); n.select(); }
}

async function delBlock() {
  const b = block();
  if (!b) return;
  if (!confirm('Удалить блок «' + b.title + '» со всеми словами?')) return;
  BLOCKS.splice(idx, 1);
  if (idx >= BLOCKS.length) idx = Math.max(0, BLOCKS.length - 1);
  editing = false; dirty = false; mode = null;
  try {
    await persist();
    render();
    setStatus('Блок удалён', 'ok');
  } catch (e) {
    setStatus('Не удалилось: ' + e.message, 'err');
  }
}

/* ---------------- тренировка ---------------- */
function startMode(m) {
  const words = validWords(block());
  if (!words.length) return;
  if (m === 'choice' && words.length < 2) return;
  mode = m;
  T = { ok: 0, total: 0, shown: 0, last: -1, target: null, options: null, answered: false, revealed: false };
  newQuestion();
  render();
}
function newQuestion() {
  const words = validWords(block());
  if (!words.length) { mode = null; T = null; return; }
  let i = Math.floor(Math.random() * words.length);
  if (words.length > 1) {
    let guard = 0;
    while (i === T.last && guard++ < 12) i = Math.floor(Math.random() * words.length);
  }
  T.last = i;
  T.target = words[i];
  T.answered = false;
  T.revealed = false;
  T.chosen = -1;
  T.options = mode === 'choice' ? buildOptions(words, i) : null;
  T.shown++;
}
function buildOptions(words, targetIdx) {
  const target = words[targetIdx];
  const seen = new Set([target.en.toLowerCase()]);
  const pool = [];
  const order = shuffle(words.map((_, i) => i).filter(i => i !== targetIdx));
  for (const i of order) {
    const k = words[i].en.toLowerCase();
    if (!seen.has(k)) { seen.add(k); pool.push(words[i]); }
    if (pool.length >= 3) break;
  }
  if (pool.length < 3) {
    const other = [];
    BLOCKS.forEach((b, bi) => { if (bi !== idx) validWords(b).forEach(w => other.push(w)); });
    for (const w of shuffle(other)) {
      const k = w.en.toLowerCase();
      if (!seen.has(k)) { seen.add(k); pool.push(w); }
      if (pool.length >= 3) break;
    }
  }
  return shuffle([target].concat(pool));
}

function renderQuiz(body, actions) {
  const wrap = el('div', 'w-quiz');
  const prompt = el('div', 'w-prompt');
  prompt.appendChild(el('div', 'w-q', T.target.ru));
  prompt.appendChild(el('div', 'w-hint', mode === 'choice'
    ? 'Выбери правильный перевод · клавиши 1–4'
    : 'Вспомни слово вслух, затем открой карточку'));
  wrap.appendChild(prompt);

  const score = el('div', 'w-score');
  if (mode === 'choice') {
    const a = el('span'); a.appendChild(document.createTextNode('Верно: '));
    a.appendChild(el('b', null, String(T.ok)));
    const b2 = el('span'); b2.appendChild(document.createTextNode('Всего: '));
    b2.appendChild(el('b', null, String(T.total)));
    const pct = T.total ? Math.round(T.ok / T.total * 100) : 0;
    const c = el('span'); c.appendChild(document.createTextNode('Точность: '));
    c.appendChild(el('b', null, pct + '%'));
    score.appendChild(a); score.appendChild(b2); score.appendChild(c);
  } else {
    const a = el('span'); a.appendChild(document.createTextNode('Показано слов: '));
    a.appendChild(el('b', null, String(T.shown)));
    score.appendChild(a);
  }
  wrap.appendChild(score);

  if (mode === 'choice') {
    const opts = el('div', 'w-opts');
    T.options.forEach((w, i) => {
      const o = el('button', 'w-opt');
      o.type = 'button';
      o.appendChild(el('span', 'w-key', String(i + 1)));
      o.appendChild(el('span', 'w-en', w.en));
      o.appendChild(el('span', 'w-tr', w.tr || '—'));
      o.addEventListener('click', () => answer(i));
      opts.appendChild(o);
    });
    wrap.appendChild(opts);
  } else {
    const secret = el('div', 'w-secret');
    const hidden = el('div', 'w-hidden');
    hidden.appendChild(el('div', 'w-en', T.target.en));
    hidden.appendChild(el('div', 'w-tr', T.target.tr || '—'));
    secret.appendChild(hidden);
    secret.appendChild(el('div', 'w-cover', '👁 Нажми, чтобы проверить себя'));
    secret.addEventListener('click', reveal);
    wrap.appendChild(secret);
  }
  body.appendChild(wrap);

  actions.appendChild(btn('← К словам', () => { mode = null; T = null; render(); }, 'w-ghost'));
  const next = btn('Следующее слово →', () => { newQuestion(); render(); }, 'w-primary');
  next.disabled = mode === 'choice' ? !T.answered : !T.revealed;
  next.dataset.role = 'next';
  actions.appendChild(next);
  actions.appendChild(el('span', 'w-spacer'));
  actions.appendChild(btn(mode === 'choice' ? '🧠 Запоминание' : '🎯 Выбор перевода',
    () => startMode(mode === 'choice' ? 'recall' : 'choice'), 'w-mini w-ghost'));

  if (mode === 'choice' && T.answered) paintAnswered();
  if (mode === 'recall' && T.revealed) {
    const s = q('.w-secret');
    if (s) s.classList.add('open');
  }
}

function paintAnswered() {
  const opts = qa('.w-opt');
  opts.forEach((o, i) => {
    o.disabled = true;
    const isCorrect = T.options[i].en === T.target.en;
    if (isCorrect) o.classList.add('ok');
    else if (i === T.chosen) o.classList.add('no');
    else o.classList.add('dim');
  });
}
function sparks(node) {
  for (let i = 0; i < 12; i++) {
    const s = el('span', 'w-spark');
    const a = Math.random() * Math.PI * 2;
    const d = 40 + Math.random() * 70;
    s.style.setProperty('--dx', Math.cos(a) * d + 'px');
    s.style.setProperty('--dy', Math.sin(a) * d + 'px');
    s.style.background = i % 3 ? '#16a34a' : '#22c55e';
    s.addEventListener('animationend', () => s.remove());
    node.appendChild(s);
  }
}
function answer(i) {
  if (!T || T.answered || mode !== 'choice') return;
  T.answered = true;
  T.chosen = i;
  T.total++;
  const correct = T.options[i].en === T.target.en;
  if (correct) T.ok++;
  paintAnswered();
  const opts = qa('.w-opt');
  if (correct && opts[i]) sparks(opts[i]);
  const next = q('[data-role="next"]');
  if (next) { next.disabled = false; next.focus(); }
  const score = q('.w-score');
  if (score) {
    const vals = score.querySelectorAll('b');
    if (vals[0]) vals[0].textContent = String(T.ok);
    if (vals[1]) vals[1].textContent = String(T.total);
    if (vals[2]) vals[2].textContent = (T.total ? Math.round(T.ok / T.total * 100) : 0) + '%';
  }
  setStatus(correct ? 'Верно!' : 'Правильный ответ подсвечен зелёным', correct ? 'ok' : 'err');
}
function reveal() {
  if (!T || T.revealed || mode !== 'recall') return;
  T.revealed = true;
  const s = q('.w-secret');
  if (s) s.classList.add('open');
  const next = q('[data-role="next"]');
  if (next) { next.disabled = false; next.focus(); }
}

function onKey(e) {
  if (!modalEl) return;
  const typing = /^(INPUT|TEXTAREA)$/.test(e.target.tagName);
  if (e.key === 'Escape') { e.preventDefault(); close(); return; }
  if (typing) return;
  if (!mode || !T) return;
  if (mode === 'choice') {
    if (!T.answered && /^[1-4]$/.test(e.key)) {
      const i = Number(e.key) - 1;
      if (T.options && T.options[i]) { e.preventDefault(); answer(i); }
      return;
    }
    if (T.answered && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault(); newQuestion(); render();
    }
  } else {
    if (!T.revealed && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); reveal(); return; }
    if (T.revealed && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); newQuestion(); render(); }
  }
}
