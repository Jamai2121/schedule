// words.js — тренажёр слов (пара «Иностранный язык»)
import { doc, getDoc, setDoc } from 'https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js';

const CACHE_KEY = 'words_cache_v1';
let CTX = { db: null, isAdmin: () => false, uid: '' };
let BLOCKS = [];
let idx = 0;
let editing = false;
let modalEl = null;
let keyHandler = null;

const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
};
const q = sel => modalEl ? modalEl.querySelector(sel) : null;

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
async function persist() {
  await setDoc(doc(CTX.db, 'content', 'words'), {
    blocks: BLOCKS, updatedAt: Date.now(), updatedBy: CTX.uid
  });
  writeCache();
}

export async function openWords(ctx) {
  CTX = ctx;
  close();
  const cached = readCache();
  BLOCKS = normalize(cached || []);
  idx = 0; editing = false;
  build();
  render();
  try {
    const snap = await getDoc(doc(CTX.db, 'content', 'words'));
    BLOCKS = normalize(snap.exists() ? snap.data().blocks : []);
    writeCache();
    if (idx >= BLOCKS.length) idx = 0;
    render();
  } catch (e) {
    if (!cached) setStatus('Не удалось загрузить слова: ' + (e.code || e.message));
  }
}

function close() {
  if (modalEl) { modalEl.remove(); modalEl = null; }
  if (keyHandler) { document.removeEventListener('keydown', keyHandler); keyHandler = null; }
}

function build() {
  modalEl = el('div', 'modal');
  modalEl.id = 'words-modal';
  const card = el('div', 'modal-content');
  const x = el('button', 'modal-close', '×');
  x.addEventListener('click', close);
  card.appendChild(x);
  card.appendChild(el('h2', null, '📖 Тренировка слов'));

  const nav = el('div', 'w-nav');
  nav.style.cssText = 'display:flex;align-items:center;gap:8px;margin:10px 0;';
  const prev = el('button', 'nav-btn', '←');
  const next = el('button', 'nav-btn', '→');
  const title = el('div', 'w-title');
  title.style.cssText = 'flex:1;text-align:center;font-weight:600;font-size:14px;';
  prev.addEventListener('click', () => shift(-1));
  next.addEventListener('click', () => shift(1));
  nav.appendChild(prev); nav.appendChild(title); nav.appendChild(next);
  card.appendChild(nav);

  card.appendChild(el('div', 'w-status'));
  card.appendChild(el('div', 'w-body'));
  card.appendChild(el('div', 'w-actions'));
  modalEl.appendChild(card);
  document.body.appendChild(modalEl);

  modalEl.addEventListener('click', e => { if (e.target === modalEl) close(); });
  keyHandler = e => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', keyHandler);
}

function setStatus(text) {
  const s = q('.w-status');
  if (s) { s.textContent = text || ''; s.style.cssText = 'font-size:12px;color:var(--muted);margin-bottom:8px;'; }
}

function shift(d) {
  if (!BLOCKS.length) return;
  editing = false;
  idx = (idx + d + BLOCKS.length) % BLOCKS.length;
  render();
}

function btn(text, fn, cls) {
  const b = el('button', cls || 'admin-btn', text);
  b.type = 'button';
  b.style.cssText = 'margin:6px 6px 0 0;';
  b.addEventListener('click', fn);
  return b;
}

function render() {
  if (!modalEl) return;
  const title = q('.w-title'), body = q('.w-body'), actions = q('.w-actions');
  body.textContent = ''; actions.textContent = '';
  setStatus('');
  if (!BLOCKS.length) {
    title.textContent = 'Блоков нет';
    body.appendChild(el('div', 'empty', 'Слов пока нет'));
    if (CTX.isAdmin()) actions.appendChild(btn('➕ Добавить блок', addBlock));
    return;
  }
  const b = BLOCKS[idx];
  title.textContent = b.title + ' · ' + (idx + 1) + ' / ' + BLOCKS.length;
  if (editing && CTX.isAdmin()) { renderEdit(b, body, actions); return; }
  if (!b.words.length) body.appendChild(el('div', 'empty', 'В этом блоке пока нет слов'));
  else body.appendChild(table(b.words));
  if (CTX.isAdmin()) {
    actions.appendChild(btn('✏️ Редактировать блок', () => { editing = true; render(); }));
    actions.appendChild(btn('➕ Добавить блок', addBlock));
    actions.appendChild(btn('🗑 Удалить блок', delBlock, 'admin-btn danger'));
  }
}

function table(words) {
  const t = el('table', 'variants-table');
  const head = document.createElement('thead');
  const hr = document.createElement('tr');
  ['Слово', 'Транскрипция', 'Перевод'].forEach(h => hr.appendChild(el('th', null, h)));
  head.appendChild(hr); t.appendChild(head);
  const tb = document.createElement('tbody');
  words.forEach(w => {
    const tr = document.createElement('tr');
    [w.en, w.tr, w.ru].forEach(v => tr.appendChild(el('td', null, v)));
    tb.appendChild(tr);
  });
  t.appendChild(tb);
  return t;
}

function row(w) {
  const r = el('div', 'w-row');
  r.style.cssText = 'display:flex;gap:6px;margin-bottom:6px;';
  [['en', 'Слово (англ.)'], ['tr', 'Транскрипция рус.'], ['ru', 'Перевод']].forEach(pair => {
    const i = el('input', 'admin-input');
    i.placeholder = pair[1];
    i.value = w[pair[0]] || '';
    i.dataset.k = pair[0];
    i.style.cssText = 'flex:1;min-width:0;';
    r.appendChild(i);
  });
  const del = el('button', 'admin-btn danger', '🗑');
  del.type = 'button';
  del.addEventListener('click', () => r.remove());
  r.appendChild(del);
  return r;
}

function renderEdit(b, body, actions) {
  const name = el('input', 'admin-input');
  name.value = b.title;
  name.placeholder = 'Название блока';
  name.style.cssText = 'width:100%;margin-bottom:8px;';
  body.appendChild(name);
  const list = el('div', 'w-rows');
  b.words.forEach(w => list.appendChild(row(w)));
  body.appendChild(list);
  actions.appendChild(btn('➕ Добавить слово', () => list.appendChild(row({}))));
  actions.appendChild(btn('💾 Сохранить блок', () => saveBlock(list, name), 'auth-btn'));
  actions.appendChild(btn('Отмена', () => { editing = false; render(); }));
}

async function saveBlock(list, name) {
  const words = [];
  list.querySelectorAll('.w-row').forEach(r => {
    const get = k => { const i = r.querySelector('[data-k="' + k + '"]'); return i ? i.value.trim() : ''; };
    const en = get('en'), tr = get('tr'), ru = get('ru');
    if (en || ru) words.push({ en, tr, ru });
  });
  BLOCKS[idx] = { id: BLOCKS[idx].id, title: name.value.trim() || ('Блок ' + (idx + 1)), words };
  try {
    setStatus('Сохранение…');
    await persist();
    editing = false;
    render();
  } catch (e) {
    setStatus('');
    alert('Не сохранилось: ' + (e.code === 'permission-denied' ? 'нет прав' : e.message));
  }
}

function addBlock() {
  BLOCKS.push({ id: 'b' + Date.now(), title: 'Блок ' + (BLOCKS.length + 1), words: [] });
  idx = BLOCKS.length - 1;
  editing = true;
  render();
}

async function delBlock() {
  if (!confirm('Удалить блок «' + BLOCKS[idx].title + '» со всеми словами?')) return;
  BLOCKS.splice(idx, 1);
  if (idx >= BLOCKS.length) idx = Math.max(0, BLOCKS.length - 1);
  try { await persist(); } catch (e) { alert('Не удалилось: ' + e.message); }
  render();
}