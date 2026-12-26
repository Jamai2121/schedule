// grades.js — «Зачёты»: студенты × предметы. Типы: зачёт / экзамен.
// Ячейка зачёта кликается по кругу: пусто → зачёт → незачёт → не обязателен → пусто.
import { doc, getDoc, setDoc } from 'https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js';

const CACHE_KEY = 'grades_cache_v1';
const STYLE_ID = 'grades-style';
const DOC_ID = 'grades';

const TYPES = {
  credit: { label: 'Зачёт',   short: 'зачёт',   order: 0 },
  exam:   { label: 'Экзамен', short: 'экзамен', order: 1 }
};
const NA = 2;                       // «не обязателен» для конкретного студента
const typeOf = s => (s && s.type === 'exam') ? 'exam' : 'credit';
const isNa = v => v === NA;

let CTX = { db: null, isAdmin: () => false, uid: '', fio: '', schedule: null, variants: null };
let SUBJECTS = [];
let MARKS = {};
let modalEl = null, keyHandler = null, saveTimer = null;
let undoStack = [];
let ui = { q: '', filter: 'all', sort: 'n', compact: false, mine: false, debts: false, edit: null };

/* ---------------- оформление ---------------- */
const CSS = `
#grades-modal .modal-content{
  width:min(1240px,96vw);max-width:min(1240px,96vw);max-height:92vh;
  padding:18px;overflow:hidden;display:flex;flex-direction:column;
  --gr-teal:#0891b2; --gr-violet:#7c3aed; --gr-slate:#64748b;
  --gr-green:#16a34a; --gr-red:#dc2626; --gr-amber:#d97706; --gr-blue:#2563eb;
}
#grades-modal h2{margin:0 0 4px;font-size:20px;display:flex;align-items:center;gap:8px;}
#grades-modal .gr-sub{font-size:12px;color:var(--muted);margin-bottom:12px;line-height:1.55;}
#grades-modal .gr-bar{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:10px;}
#grades-modal .gr-in,#grades-modal .gr-sel{
  font:inherit;font-size:13px;padding:8px 11px;border-radius:9px;
  border:1px solid var(--hover);background:var(--bg);color:var(--text);outline:none;
  transition:border-color .18s,box-shadow .18s;}
#grades-modal .gr-in:focus,#grades-modal .gr-sel:focus{border-color:var(--gr-blue);box-shadow:0 0 0 3px var(--hover);}
#grades-modal .gr-in{min-width:168px;flex:1 1 168px;}
#grades-modal .gr-btn{font:inherit;font-size:13px;font-weight:600;padding:8px 13px;border-radius:9px;
  border:1px solid var(--hover);background:var(--hover);color:var(--text);cursor:pointer;
  transition:transform .12s,background .18s,border-color .18s,box-shadow .18s,color .18s;}
#grades-modal .gr-btn:hover:not(:disabled){border-color:var(--gr-blue);transform:translateY(-1px);}
#grades-modal .gr-btn:active:not(:disabled){transform:translateY(0) scale(.98);}
#grades-modal .gr-btn.on{background:var(--gr-blue);border-color:var(--gr-blue);color:#fff;box-shadow:0 3px 12px rgba(37,99,235,.32);}
#grades-modal .gr-btn.primary{background:linear-gradient(135deg,var(--gr-teal),var(--gr-blue));border-color:transparent;color:#fff;box-shadow:0 3px 14px rgba(8,145,178,.34);}
#grades-modal .gr-btn.danger{background:rgba(220,38,38,.12);border-color:rgba(220,38,38,.4);color:var(--gr-red);}
#grades-modal .gr-btn:disabled{opacity:.45;cursor:not-allowed;transform:none;}
#grades-modal .gr-spacer{flex:1 1 auto;}
#grades-modal .gr-state{font-size:12px;font-weight:700;color:var(--muted);}
#grades-modal .gr-state.ok{color:var(--gr-green);}
#grades-modal .gr-state.err{color:var(--gr-red);}

#grades-modal .gr-edit{display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:11px 12px;margin-bottom:10px;
  border-radius:12px;border:1px solid var(--hover);
  background:linear-gradient(120deg,rgba(8,145,178,.12),rgba(124,58,237,.12));}
#grades-modal .gr-edit .gr-in{flex:1 1 210px;}
#grades-modal .gr-seg{display:flex;border:1px solid var(--hover);border-radius:9px;overflow:hidden;}
#grades-modal .gr-seg button{font:inherit;font-size:13px;font-weight:700;padding:8px 16px;border:none;
  background:var(--bg);color:var(--muted);cursor:pointer;transition:background .18s,color .18s;}
#grades-modal .gr-seg button.on{color:#fff;}
#grades-modal .gr-seg button.on.t-credit{background:var(--gr-teal);}
#grades-modal .gr-seg button.on.t-exam{background:var(--gr-violet);}

#grades-modal .gr-legend{display:flex;flex-wrap:wrap;gap:10px;font-size:11.5px;color:var(--muted);margin-bottom:8px;align-items:center;}
#grades-modal .gr-legend i{font-style:normal;font-weight:800;margin-right:4px;}
#grades-modal .gr-legend .na{color:var(--gr-slate);}

#grades-modal .gr-scroll{flex:1 1 auto;overflow:auto;border-radius:12px;border:1px solid var(--hover);
  background:var(--bg);scrollbar-width:thin;scrollbar-color:var(--gr-blue) var(--hover);}
#grades-modal .gr-scroll::-webkit-scrollbar{width:11px;height:11px;}
#grades-modal .gr-scroll::-webkit-scrollbar-track{background:var(--hover);}
#grades-modal .gr-scroll::-webkit-scrollbar-thumb{background:linear-gradient(180deg,var(--gr-teal),var(--gr-blue));
  border-radius:9px;border:2px solid var(--bg);}
#grades-modal .gr-scroll::-webkit-scrollbar-thumb:hover{background:linear-gradient(180deg,var(--gr-blue),var(--gr-violet));}
#grades-modal .gr-scroll::-webkit-scrollbar-corner{background:var(--hover);}

#grades-modal table{border-collapse:separate;border-spacing:0;width:100%;font-size:13px;}
#grades-modal th,#grades-modal td{padding:0;}
#grades-modal thead th{position:sticky;top:0;z-index:3;background:var(--card);
  border-bottom:2px solid var(--hover);vertical-align:bottom;}
#grades-modal thead th.sub{min-width:98px;max-width:126px;padding:9px 6px;text-align:center;
  border-left:1px solid var(--hover);}
#grades-modal thead th.sub.t-credit{background:linear-gradient(180deg,rgba(8,145,178,.20),var(--card));}
#grades-modal thead th.sub.t-exam{background:linear-gradient(180deg,rgba(124,58,237,.20),var(--card));}
#grades-modal thead th.sub .nm{display:block;font-size:11.5px;font-weight:700;line-height:1.25;
  color:var(--text);word-break:break-word;}
#grades-modal thead th.sub .tp{display:block;margin-top:4px;font-size:9px;font-weight:800;
  letter-spacing:.06em;text-transform:uppercase;}
#grades-modal thead th.sub.t-credit .tp{color:var(--gr-teal);}
#grades-modal thead th.sub.t-exam .tp{color:var(--gr-violet);}
#grades-modal thead th.sub.editable{cursor:pointer;}
#grades-modal thead th.sub.editable:hover{filter:brightness(1.09);}
#grades-modal thead th.sub.sel{outline:2px solid var(--gr-blue);outline-offset:-2px;}
#grades-modal th.corner{position:sticky;left:0;top:0;z-index:6;background:var(--card);
  min-width:196px;text-align:left;padding:9px 12px;border-bottom:2px solid var(--hover);
  border-right:1px solid var(--hover);
  font-size:11px;letter-spacing:.06em;text-transform:uppercase;color:var(--muted);}
#grades-modal th.total-h{position:sticky;top:0;right:0;z-index:5;background:var(--card);min-width:106px;
  padding:9px 8px;font-size:10px;letter-spacing:.06em;text-transform:uppercase;color:var(--muted);
  border-left:1px solid var(--hover);border-bottom:2px solid var(--hover);text-align:center;}

#grades-modal tbody th{position:sticky;left:0;z-index:2;background:var(--card);text-align:left;
  padding:8px 12px;font-weight:600;font-size:13px;color:var(--text);white-space:nowrap;
  border-bottom:1px solid var(--hover);border-right:1px solid var(--hover);}
#grades-modal tbody th .n{display:inline-block;min-width:22px;color:var(--muted);font-size:11px;font-weight:700;}
#grades-modal tbody tr.me th{background:linear-gradient(90deg,var(--chip-bg),var(--card));color:var(--chip-text);font-weight:800;}
#grades-modal tbody tr:hover th{background:var(--hover);}
#grades-modal td.cell{text-align:center;border-bottom:1px solid var(--hover);border-left:1px solid var(--hover);
  height:38px;font-weight:800;font-size:14px;color:var(--muted);transition:background .14s,transform .1s;}
#grades-modal td.cell.editable{cursor:pointer;}
#grades-modal td.cell.editable:hover{background:var(--hover);transform:scale(1.05);}
#grades-modal td.cell.editable:focus-visible{outline:2px solid var(--gr-blue);outline-offset:-2px;}
#grades-modal td.cell.v-pass{background:rgba(22,163,74,.16);color:var(--gr-green);}
#grades-modal td.cell.v-fail{background:rgba(220,38,38,.16);color:var(--gr-red);}
#grades-modal td.cell.v-na{background:rgba(100,116,139,.16);color:var(--gr-slate);font-size:11.5px;letter-spacing:.04em;}
#grades-modal td.cell.v-3{background:rgba(217,119,6,.16);color:var(--gr-amber);}
#grades-modal td.cell.v-4{background:rgba(37,99,235,.16);color:var(--gr-blue);}
#grades-modal td.cell.v-5{background:rgba(22,163,74,.20);color:var(--gr-green);}
#grades-modal tr.me td.cell{box-shadow:inset 0 0 0 1px rgba(37,99,235,.10);}
#grades-modal td.total{position:sticky;right:0;z-index:2;background:var(--card);
  border-left:1px solid var(--hover);border-bottom:1px solid var(--hover);padding:6px 8px;min-width:106px;}
#grades-modal tr.me td.total{background:linear-gradient(90deg,var(--card),var(--chip-bg));}
#grades-modal .gr-mini{height:5px;border-radius:4px;background:var(--hover);overflow:hidden;margin-top:4px;}
#grades-modal .gr-mini i{display:block;height:100%;background:linear-gradient(90deg,var(--gr-teal),var(--gr-green));}
#grades-modal .gr-cnt{font-size:11px;font-weight:700;color:var(--muted);text-align:center;}
#grades-modal .gr-cnt b{color:var(--gr-slate);}
#grades-modal tfoot td,#grades-modal tfoot th{position:sticky;bottom:0;z-index:3;background:var(--card);
  border-top:2px solid var(--hover);padding:7px 6px;font-size:11px;font-weight:700;color:var(--muted);text-align:center;}
#grades-modal tfoot th{left:0;z-index:5;text-align:left;padding-left:12px;border-right:1px solid var(--hover);}
#grades-modal tfoot td.sum{right:0;z-index:4;border-left:1px solid var(--hover);}
#grades-modal .gr-empty{padding:34px 16px;text-align:center;color:var(--muted);font-size:14px;}
#grades-modal.compact td.cell{height:28px;font-size:12.5px;}
#grades-modal.compact td.cell.v-na{font-size:10.5px;}
#grades-modal.compact tbody th{padding:5px 12px;font-size:12px;}
#grades-modal.compact thead th.sub{min-width:80px;padding:6px 4px;}
@media (max-width:768px){
  #grades-modal .modal-content{padding:13px;max-height:94vh;}
  #grades-modal th.corner{min-width:138px;padding:8px;}
  #grades-modal tbody th{padding:7px 8px;font-size:12px;max-width:138px;overflow:hidden;text-overflow:ellipsis;}
  #grades-modal thead th.sub{min-width:82px;}
  #grades-modal .gr-in{flex:1 1 100%;}
  #grades-modal .gr-seg{width:100%;}
  #grades-modal .gr-seg button{flex:1 1 auto;}
  #grades-modal td.total,#grades-modal th.total-h{min-width:92px;}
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

function hashId(name) {
  let h = 0x811c9dc5;
  const s = String(name).toLowerCase();
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return 'g' + (h >>> 0).toString(36);
}
const cleanName = s => String(s || '').replace(/\s*\((лаб\.|л\.|пр\.)\)\s*/gi, ' ').replace(/\s+/g, ' ').trim();

function scheduleSubjects() {
  const map = new Map();
  const sch = CTX.schedule || {};
  ['odd', 'even'].forEach(p => {
    const days = sch[p] || {};
    Object.keys(days).forEach(d => (days[d] || []).forEach(pair => {
      const n = cleanName(pair.subject);
      if (n && !map.has(n.toLowerCase())) map.set(n.toLowerCase(), n);
    }));
  });
  return [...map.values()].sort((a, b) => a.localeCompare(b, 'ru'));
}
const defaultSubjects = () => scheduleSubjects().map(name => ({ id: hashId(name), name, type: 'credit', custom: false }));

function students() {
  const items = (CTX.variants && CTX.variants.items) || [];
  return [...items].sort((a, b) => a.n - b.n)
    .map(it => ({ id: it.n, fio: `${it.last} ${it.first}`, last: it.last, first: it.first }));
}
function isMe(st) {
  const f = String(CTX.fio || '').toLowerCase();
  return !!f && f.includes(String(st.last).toLowerCase()) && f.includes(String(st.first).toLowerCase());
}
const meStudent = () => students().find(isMe) || null;

const getMark = (sid, subId) => {
  const row = MARKS[sid];
  return row && row[subId] !== undefined ? row[subId] : null;
};
function setMark(sid, subId, v) {
  if (!MARKS[sid]) MARKS[sid] = {};
  if (v === null) delete MARKS[sid][subId];
  else MARKS[sid][subId] = v;
}
function nextValue(sub, cur) {
  if (typeOf(sub) === 'exam') return cur === null ? 3 : (cur === 3 ? 4 : (cur === 4 ? 5 : null));
  return cur === null ? 1 : (cur === 1 ? 0 : (cur === 0 ? NA : null));
}
function cellView(sub, v) {
  if (v === null) return { txt: '·', cls: '', title: 'не отмечено' };
  if (typeOf(sub) === 'exam') {
    const m = { 3: ['3', 'v-3', 'удовлетворительно'], 4: ['4', 'v-4', 'хорошо'], 5: ['5', 'v-5', 'отлично'] }[v];
    return m ? { txt: m[0], cls: m[1], title: m[2] } : { txt: '·', cls: '', title: 'не отмечено' };
  }
  if (v === 1) return { txt: '✓', cls: 'v-pass', title: 'зачёт' };
  if (v === 0) return { txt: '✕', cls: 'v-fail', title: 'незачёт' };
  if (v === NA) return { txt: 'н/о', cls: 'v-na', title: 'не обязателен' };
  return { txt: '·', cls: '', title: 'не отмечено' };
}
const isClosed = (sub, v) => typeOf(sub) === 'exam' ? (v !== null && v >= 3) : v === 1;

function progress(st) {
  let done = 0, total = 0, na = 0;
  SUBJECTS.forEach(s => {
    const v = getMark(st.id, s.id);
    if (isNa(v)) { na++; return; }
    total++;
    if (isClosed(s, v)) done++;
  });
  return { done, total, na };
}
const isFull = p => p.total === 0 ? SUBJECTS.length > 0 : p.done === p.total;

/* ---------------- хранение и миграция ---------------- */
function readCache() {
  try {
    const o = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null');
    return (o && Array.isArray(o.subjects)) ? o : null;
  } catch (e) { return null; }
}
function writeCache() {
  try { localStorage.setItem(CACHE_KEY, JSON.stringify({ subjects: SUBJECTS, marks: MARKS, ts: Date.now() })); } catch (e) {}
}
function setState(text, kind) {
  const s = q('.gr-state');
  if (!s) return;
  s.textContent = text || '';
  s.className = 'gr-state' + (kind ? ' ' + kind : '');
}
function scheduleSave() {
  writeCache();
  clearTimeout(saveTimer);
  setState('Сохранение…');
  saveTimer = setTimeout(persist, 550);
}
async function persist() {
  if (!CTX.isAdmin()) { setState(''); return; }
  try {
    await setDoc(doc(CTX.db, 'content', DOC_ID), {
      subjects: SUBJECTS, marks: MARKS, updatedAt: Date.now(), updatedBy: CTX.uid
    });
    writeCache();
    setState('Сохранено ✓', 'ok');
    setTimeout(() => { const s = q('.gr-state'); if (s && s.textContent === 'Сохранено ✓') setState(''); }, 2200);
  } catch (e) {
    setState('Не сохранилось: ' + (e.code === 'permission-denied' ? 'нет прав' : (e.message || e.code)), 'err');
  }
}

// Старый формат: тип предмета «optional». Переводим в зачётный предмет,
// отметки 1 (получено) сохраняем, остальным ставим «не обязателен».
function migrate(rawSubjects, rawMarks) {
  const marks = {};
  Object.keys(rawMarks || {}).forEach(sid => { marks[sid] = Object.assign({}, rawMarks[sid]); });
  let changed = false;
  const subs = (Array.isArray(rawSubjects) ? rawSubjects : []).map((s, i) => {
    const id = s && s.id ? String(s.id) : 'g' + i;
    const name = cleanName(s && s.name) || 'Предмет ' + (i + 1);
    const custom = !!(s && s.custom);
    if (s && s.type === 'optional') {
      changed = true;
      students().forEach(st => {
        const cur = marks[st.id] ? marks[st.id][id] : undefined;
        if (cur === 1) return;
        if (!marks[st.id]) marks[st.id] = {};
        marks[st.id][id] = NA;
      });
      return { id, name, type: 'credit', custom };
    }
    const type = s && s.type === 'exam' ? 'exam' : 'credit';
    if (s && s.type && s.type !== type) changed = true;
    return { id, name, type, custom };
  });
  // чистим недопустимые значения
  subs.forEach(s => {
    const exam = s.type === 'exam';
    Object.keys(marks).forEach(sid => {
      const v = marks[sid][s.id];
      if (v === undefined) return;
      const ok = exam ? (v === 3 || v === 4 || v === 5) : (v === 0 || v === 1 || v === NA);
      if (!ok) { delete marks[sid][s.id]; changed = true; }
    });
  });
  return { subs, marks, changed };
}

/* ---------------- жизненный цикл ---------------- */
export async function openGrades(ctx) {
  CTX = Object.assign(CTX, ctx || {});
  injectStyle();
  close();
  undoStack = [];
  ui = { q: '', filter: 'all', sort: 'n', compact: false, mine: false, debts: false, edit: null };

  const cached = readCache();
  if (cached) {
    const m = migrate(cached.subjects, cached.marks);
    SUBJECTS = m.subs; MARKS = m.marks;
  } else {
    SUBJECTS = defaultSubjects(); MARKS = {};
  }

  build();
  renderTable();

  try {
    const snap = await getDoc(doc(CTX.db, 'content', DOC_ID));
    if (snap.exists()) {
      const d = snap.data();
      const m = migrate(Array.isArray(d.subjects) && d.subjects.length ? d.subjects : defaultSubjects(), d.marks || {});
      SUBJECTS = m.subs; MARKS = m.marks;
      writeCache();
      renderTable();
      if (m.changed && CTX.isAdmin()) scheduleSave();
    } else {
      SUBJECTS = defaultSubjects(); MARKS = {};
      writeCache();
      renderTable();
    }
  } catch (e) {
    if (!cached) setState('Не удалось загрузить: ' + (e.code || e.message), 'err');
  }
}

function close() {
  clearTimeout(saveTimer);
  if (modalEl) { modalEl.remove(); modalEl = null; }
  if (keyHandler) { document.removeEventListener('keydown', keyHandler); keyHandler = null; }
}

/* ---------------- каркас ---------------- */
function build() {
  modalEl = el('div', 'modal');
  modalEl.id = 'grades-modal';
  const card = el('div', 'modal-content');

  const x = el('button', 'modal-close', '×');
  x.type = 'button';
  x.addEventListener('click', close);
  card.appendChild(x);

  card.appendChild(el('h2', null, '📗 Зачёты и экзамены'));
  card.appendChild(el('div', 'gr-sub'));

  const bar = el('div', 'gr-bar');

  const search = el('input', 'gr-in');
  search.type = 'search';
  search.placeholder = 'Поиск студента или № варианта…';
  search.addEventListener('input', () => { ui.q = search.value.trim().toLowerCase(); renderTable(); });
  bar.appendChild(search);

  const filter = el('select', 'gr-sel');
  [['all', 'Все студенты'], ['open', 'Есть незакрытые'], ['done', 'Всё закрыто']].forEach(([v, t]) => {
    const o = el('option', null, t); o.value = v; filter.appendChild(o);
  });
  filter.addEventListener('change', () => { ui.filter = filter.value; renderTable(); });
  bar.appendChild(filter);

  const sort = el('select', 'gr-sel');
  [['n', 'По номеру варианта'], ['fio', 'По фамилии'], ['prog', 'По числу закрытых']].forEach(([v, t]) => {
    const o = el('option', null, t); o.value = v; sort.appendChild(o);
  });
  sort.addEventListener('change', () => { ui.sort = sort.value; renderTable(); });
  bar.appendChild(sort);

  const mine = el('button', 'gr-btn', '👤 Только я');
  mine.type = 'button';
  mine.addEventListener('click', () => { ui.mine = !ui.mine; mine.classList.toggle('on', ui.mine); renderTable(); });
  bar.appendChild(mine);

  const debts = el('button', 'gr-btn', '🎯 Мои долги');
  debts.type = 'button';
  debts.dataset.role = 'debts';
  debts.addEventListener('click', () => { ui.debts = !ui.debts; debts.classList.toggle('on', ui.debts); renderTable(); });
  bar.appendChild(debts);

  const compact = el('button', 'gr-btn', '↕ Компактно');
  compact.type = 'button';
  compact.addEventListener('click', () => {
    ui.compact = !ui.compact;
    compact.classList.toggle('on', ui.compact);
    modalEl.classList.toggle('compact', ui.compact);
  });
  bar.appendChild(compact);

  const undo = el('button', 'gr-btn', '↩ Отменить');
  undo.type = 'button';
  undo.dataset.role = 'undo';
  undo.disabled = true;
  undo.addEventListener('click', doUndo);
  bar.appendChild(undo);

  const reset = el('button', 'gr-btn', '⟲ Сбросить');
  reset.type = 'button';
  reset.addEventListener('click', () => {
    ui.q = ''; ui.filter = 'all'; ui.sort = 'n'; ui.mine = false; ui.debts = false;
    search.value = ''; filter.value = 'all'; sort.value = 'n';
    mine.classList.remove('on'); debts.classList.remove('on');
    renderTable();
  });
  bar.appendChild(reset);

  const exp = el('button', 'gr-btn', '⬇ Экспорт');
  exp.type = 'button';
  exp.addEventListener('click', openExport);
  bar.appendChild(exp);

  if (CTX.isAdmin()) {
    const add = el('button', 'gr-btn primary', '＋ Предмет');
    add.type = 'button';
    add.addEventListener('click', () => { ui.edit = { mode: 'new', id: null, name: '', type: 'credit' }; renderEditor(); renderTable(); });
    bar.appendChild(add);
  }

  bar.appendChild(el('span', 'gr-spacer'));
  bar.appendChild(el('span', 'gr-state'));
  card.appendChild(bar);

  card.appendChild(el('div', 'gr-editor-slot'));

  const legend = el('div', 'gr-legend');
  legend.innerHTML =
    '<span><i style="color:#16a34a">✓</i>зачёт</span>' +
    '<span><i style="color:#dc2626">✕</i>незачёт</span>' +
    '<span class="na"><i>н/о</i>не обязателен</span>' +
    '<span><i style="color:#d97706">3</i>удовл.</span>' +
    '<span><i style="color:#2563eb">4</i>хорошо</span>' +
    '<span><i style="color:#16a34a">5</i>отлично</span>' +
    '<span><i>·</i>не отмечено</span>' +
    (CTX.isAdmin()
      ? '<span style="color:#2563eb">клик по ячейке зачёта: зачёт → незачёт → н/о → пусто · клавиши 1 / 2 / 3 на выделенной ячейке</span>'
      : '');
  card.appendChild(legend);

  const scroll = el('div', 'gr-scroll');
  scroll.dataset.role = 'scroll';
  card.appendChild(scroll);

  modalEl.appendChild(card);
  document.body.appendChild(modalEl);
  modalEl.addEventListener('click', e => { if (e.target === modalEl) close(); });
  keyHandler = onKey;
  document.addEventListener('keydown', keyHandler);

  renderEditor();
}

function onKey(e) {
  if (!modalEl) return;
  if (e.key === 'Escape') { close(); return; }
  const cell = document.activeElement;
  if (!cell || !cell.classList || !cell.classList.contains('cell') || !cell.classList.contains('editable')) return;
  const sid = Number(cell.dataset.sid);
  const subId = cell.dataset.sub;
  const sub = SUBJECTS.find(s => s.id === subId);
  const st = students().find(s => s.id === sid);
  if (!sub || !st) return;
  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); applyCell(st, sub, nextValue(sub, getMark(sid, subId)), cell); return; }
  if (/^[0-5]$/.test(e.key)) {
    const n = Number(e.key);
    let v = null;
    if (typeOf(sub) === 'exam') v = (n >= 3 && n <= 5) ? n : null;
    else v = n === 1 ? 1 : n === 2 ? 0 : n === 3 ? NA : null;
    e.preventDefault();
    applyCell(st, sub, v, cell);
  }
}

/* ---------------- конструктор предмета ---------------- */
function renderEditor() {
  const slot = q('.gr-editor-slot');
  if (!slot) return;
  slot.textContent = '';
  if (!CTX.isAdmin() || !ui.edit) return;

  const box = el('div', 'gr-edit');

  const name = el('input', 'gr-in');
  name.type = 'text';
  name.placeholder = 'Название предмета';
  name.value = ui.edit.name;
  name.setAttribute('list', 'gr-sub-list');
  name.addEventListener('input', () => { ui.edit.name = name.value; });
  name.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); saveSubject(); } });
  box.appendChild(name);

  const dl = el('datalist');
  dl.id = 'gr-sub-list';
  const have = new Set(SUBJECTS.map(s => s.name.toLowerCase()));
  scheduleSubjects().filter(n => !have.has(n.toLowerCase())).forEach(n => {
    const o = el('option'); o.value = n; dl.appendChild(o);
  });
  box.appendChild(dl);

  const seg = el('div', 'gr-seg');
  Object.keys(TYPES).forEach(t => {
    const b = el('button', 't-' + t + (ui.edit.type === t ? ' on t-' + t : ''), TYPES[t].label);
    b.type = 'button';
    b.addEventListener('click', () => { ui.edit.type = t; renderEditor(); });
    seg.appendChild(b);
  });
  box.appendChild(seg);

  const save = el('button', 'gr-btn primary', ui.edit.mode === 'new' ? 'Добавить' : 'Сохранить');
  save.type = 'button';
  save.addEventListener('click', saveSubject);
  box.appendChild(save);

  if (ui.edit.mode === 'edit') {
    const del = el('button', 'gr-btn danger', '🗑 Удалить предмет');
    del.type = 'button';
    del.addEventListener('click', deleteSubject);
    box.appendChild(del);
  }

  const cancel = el('button', 'gr-btn', 'Отмена');
  cancel.type = 'button';
  cancel.addEventListener('click', () => { ui.edit = null; renderEditor(); renderTable(); });
  box.appendChild(cancel);

  slot.appendChild(box);
  name.focus();
}

function saveSubject() {
  const nm = String(ui.edit.name || '').trim();
  if (!nm) { setState('Введи название предмета', 'err'); return; }
  if (ui.edit.mode === 'new') {
    let id = hashId(nm);
    while (SUBJECTS.some(s => s.id === id)) id += 'x';
    SUBJECTS.push({ id, name: nm, type: ui.edit.type, custom: true });
  } else {
    const s = SUBJECTS.find(v => v.id === ui.edit.id);
    if (s) {
      if (s.type !== ui.edit.type) {
        const hasMarks = Object.keys(MARKS).some(sid => MARKS[sid][s.id] !== undefined);
        if (hasMarks && !confirm('Смена типа предмета сотрёт все отметки по нему. Продолжить?')) return;
        Object.keys(MARKS).forEach(sid => { delete MARKS[sid][s.id]; });
      }
      s.name = nm;
      s.type = ui.edit.type;
    }
  }
  ui.edit = null;
  renderEditor();
  renderTable();
  scheduleSave();
}

function deleteSubject() {
  const s = SUBJECTS.find(v => v.id === ui.edit.id);
  if (!s) return;
  if (!confirm(`Удалить предмет «${s.name}» и все отметки по нему?`)) return;
  SUBJECTS = SUBJECTS.filter(v => v.id !== s.id);
  Object.keys(MARKS).forEach(sid => { delete MARKS[sid][s.id]; });
  ui.edit = null;
  renderEditor();
  renderTable();
  scheduleSave();
}

/* ---------------- ячейки ---------------- */
function applyCell(st, sub, v, cellEl) {
  if (!CTX.isAdmin()) return;
  const prev = getMark(st.id, sub.id);
  if (prev === v) return;
  setMark(st.id, sub.id, v);
  undoStack.push({ sid: st.id, subId: sub.id, prev });
  if (undoStack.length > 80) undoStack.shift();
  const u = q('[data-role="undo"]');
  if (u) u.disabled = false;
  const keepSid = st.id, keepSub = sub.id;
  renderTable();
  const again = modalEl.querySelector(`td.cell[data-sid="${keepSid}"][data-sub="${keepSub}"]`);
  if (again) again.focus();
  else if (cellEl && cellEl.isConnected) cellEl.focus();
  scheduleSave();
}

function doUndo() {
  const last = undoStack.pop();
  if (!last) return;
  setMark(last.sid, last.subId, last.prev);
  const u = q('[data-role="undo"]');
  if (u) u.disabled = undoStack.length === 0;
  renderTable();
  scheduleSave();
}

/* ---------------- таблица ---------------- */
function visibleSubjects(me) {
  let list = [...SUBJECTS];
  if (ui.debts && me) {
    list = list.filter(s => {
      const v = getMark(me.id, s.id);
      return !isNa(v) && !isClosed(s, v);
    });
  }
  return list.sort((a, b) => {
    const d = TYPES[typeOf(a)].order - TYPES[typeOf(b)].order;
    return d !== 0 ? d : a.name.localeCompare(b.name, 'ru');
  });
}

function visibleStudents() {
  let list = students();
  if (ui.q) list = list.filter(s => s.fio.toLowerCase().includes(ui.q) || String(s.id).includes(ui.q));
  if (ui.mine) list = list.filter(isMe);
  if (ui.filter !== 'all') list = list.filter(s => ui.filter === 'done' ? isFull(progress(s)) : !isFull(progress(s)));
  if (ui.sort === 'fio') list.sort((a, b) => a.fio.localeCompare(b.fio, 'ru'));
  else if (ui.sort === 'prog') list.sort((a, b) => progress(b).done - progress(a).done || a.id - b.id);
  else list.sort((a, b) => a.id - b.id);
  return list;
}

function renderTable() {
  const scroll = q('[data-role="scroll"]');
  if (!scroll) return;
  const me = meStudent();
  const subs = visibleSubjects(me);
  const list = visibleStudents();
  const all = students();
  const nC = SUBJECTS.filter(s => typeOf(s) === 'credit').length;
  const nE = SUBJECTS.filter(s => typeOf(s) === 'exam').length;

  const sub = q('.gr-sub');
  if (sub) {
    sub.textContent = `АМ-261 · ${all.length} студентов · ${SUBJECTS.length} предметов: ${nC} зачётов, ${nE} экзаменов. ` +
      'Отметка «н/о» (не обязателен) не计入 счётчик «Закрыто». Шапка, фамилии и итог закреплены при прокрутке.';
    sub.textContent = sub.textContent.replace('не计入', 'не входит в');
  }

  const debtsBtn = q('[data-role="debts"]');
  if (debtsBtn) {
    debtsBtn.disabled = !me;
    debtsBtn.title = me ? 'Показать только предметы, которые тебе ещё нужно закрыть' : 'Доступно, когда твоё ФИО есть в списке вариантов';
    if (!me && ui.debts) { ui.debts = false; debtsBtn.classList.remove('on'); }
  }

  scroll.textContent = '';

  if (!SUBJECTS.length) {
    scroll.appendChild(el('div', 'gr-empty', CTX.isAdmin()
      ? 'Предметов пока нет. Нажми «＋ Предмет», чтобы добавить первый.'
      : 'Список предметов пока пуст.'));
    return;
  }
  if (!subs.length) {
    scroll.appendChild(el('div', 'gr-empty', 'Все предметы закрыты или отмечены как необязательные. Отключи «Мои долги».'));
    return;
  }
  if (!list.length) {
    scroll.appendChild(el('div', 'gr-empty', 'Никого не найдено — измени поиск или фильтр.'));
    return;
  }

  const table = el('table');

  const thead = el('thead');
  const hr = el('tr');
  hr.appendChild(el('th', 'corner', 'Студент'));
  subs.forEach(s => {
    const t = typeOf(s);
    const th = el('th', 'sub t-' + t + (CTX.isAdmin() ? ' editable' : '') + (ui.edit && ui.edit.id === s.id ? ' sel' : ''));
    th.appendChild(el('span', 'nm', s.name));
    th.appendChild(el('span', 'tp', TYPES[t].short));
    th.title = CTX.isAdmin() ? `${s.name} — ${TYPES[t].label}. Клик: конструктор` : `${s.name} — ${TYPES[t].label}`;
    if (CTX.isAdmin()) th.addEventListener('click', () => {
      ui.edit = { mode: 'edit', id: s.id, name: s.name, type: t };
      renderEditor();
      renderTable();
    });
    hr.appendChild(th);
  });
  hr.appendChild(el('th', 'total-h', 'Закрыто'));
  thead.appendChild(hr);
  table.appendChild(thead);

  const tbody = el('tbody');
  list.forEach(st => {
    const tr = el('tr');
    if (isMe(st)) tr.className = 'me';
    const th = el('th');
    th.appendChild(el('span', 'n', String(st.id)));
    th.appendChild(document.createTextNode(' ' + st.fio));
    tr.appendChild(th);

    subs.forEach(s => {
      const v = getMark(st.id, s.id);
      const view = cellView(s, v);
      const td = el('td', 'cell ' + view.cls + (CTX.isAdmin() ? ' editable' : ''), view.txt);
      td.title = `${st.fio} — ${s.name}: ${view.title}`;
      td.dataset.sid = st.id;
      td.dataset.sub = s.id;
      if (CTX.isAdmin()) {
        td.tabIndex = 0;
        td.addEventListener('click', () => applyCell(st, s, nextValue(s, getMark(st.id, s.id)), td));
      }
      tr.appendChild(td);
    });

    const p = progress(st);
    const td = el('td', 'total');
    const cnt = el('div', 'gr-cnt');
    cnt.appendChild(document.createTextNode(`${p.done} / ${p.total}`));
    if (p.na) {
      const b = el('b', null, `  н/о ${p.na}`);
      b.title = 'Необязательных отметок';
      cnt.appendChild(b);
    }
    td.appendChild(cnt);
    const mini = el('div', 'gr-mini');
    const fill = el('i');
    fill.style.width = (p.total ? Math.round(p.done / p.total * 100) : (SUBJECTS.length ? 100 : 0)) + '%';
    mini.appendChild(fill);
    td.appendChild(mini);
    tr.appendChild(td);
    tbody.appendChild(tr);
  });
  table.appendChild(tbody);

  const tfoot = el('tfoot');
  const fr = el('tr');
  fr.appendChild(el('th', null, 'Итог по предмету'));
  subs.forEach(s => {
    let closed = 0, na = 0, sum = 0, graded = 0;
    all.forEach(st => {
      const v = getMark(st.id, s.id);
      if (isNa(v)) { na++; return; }
      if (isClosed(s, v)) closed++;
      if (typeOf(s) === 'exam' && v !== null) { sum += v; graded++; }
    });
    const txt = typeOf(s) === 'exam' ? (graded ? `ср. ${(sum / graded).toFixed(1)}` : '—') : `${closed} ✓`;
    const td = el('td', null, txt);
    td.title = `Закрыто: ${closed} · не обязателен: ${na} · без отметки: ${all.length - closed - na}`;
    fr.appendChild(td);
  });
  fr.appendChild(el('td', 'sum', ''));
  tfoot.appendChild(fr);
  table.appendChild(tfoot);

  scroll.appendChild(table);
}

/* ---------------- экспорт ---------------- */
const EXP_KEY = 'grades_export_v1';
const EXP_DEF = {
  scope: 'view', format: 'xlsx', sep: ';', blank: '—',
  closedMode: 'text', header: true, totals: true,
  colClosed: true, colNa: true, bom: true, guard: true
};
let EXP = Object.assign({}, EXP_DEF);
let expEl = null, expKey = null;

const EXP_CSS = `
#gr-exp .modal-content{width:min(960px,96vw);max-width:min(960px,96vw);max-height:92vh;
  padding:18px;overflow:hidden;display:flex;flex-direction:column;}
#gr-exp h2{margin:0 0 4px;font-size:20px;}
#gr-exp .ge-sub{font-size:12px;color:var(--muted);margin-bottom:12px;line-height:1.5;}
#gr-exp .ge-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:10px;margin-bottom:12px;}
#gr-exp .ge-f{display:flex;flex-direction:column;gap:5px;min-width:0;}
#gr-exp .ge-l{font-size:10px;font-weight:800;letter-spacing:.07em;text-transform:uppercase;color:var(--muted);}
#gr-exp .ge-sel{font:inherit;font-size:13px;padding:8px 10px;border-radius:9px;width:100%;
  border:1px solid var(--hover);background:var(--bg);color:var(--text);outline:none;
  transition:border-color .18s,box-shadow .18s;}
#gr-exp .ge-sel:focus{border-color:var(--gr-blue,#2563eb);box-shadow:0 0 0 3px var(--hover);}
#gr-exp .ge-sel:disabled{opacity:.45;cursor:not-allowed;}
#gr-exp .ge-togs{display:flex;flex-wrap:wrap;gap:7px;margin-bottom:12px;}
#gr-exp .ge-tog{font:inherit;font-size:12.5px;font-weight:700;padding:8px 12px;border-radius:999px;
  border:1px solid var(--hover);background:var(--hover);color:var(--muted);cursor:pointer;
  display:flex;align-items:center;gap:6px;transition:background .16s,color .16s,border-color .16s,transform .1s,opacity .16s;}
#gr-exp .ge-tog:hover:not(:disabled){transform:translateY(-1px);border-color:var(--gr-blue,#2563eb);}
#gr-exp .ge-tog.on{background:var(--gr-blue,#2563eb);border-color:var(--gr-blue,#2563eb);color:#fff;
  box-shadow:0 3px 12px rgba(37,99,235,.3);}
#gr-exp .ge-tog:disabled{opacity:.4;cursor:not-allowed;}
#gr-exp .ge-tog i{font-style:normal;font-size:11px;}
#gr-exp .ge-meta{display:flex;flex-wrap:wrap;gap:10px;align-items:center;font-size:12px;color:var(--muted);margin-bottom:8px;}
#gr-exp .ge-meta b{color:var(--text);font-weight:800;}
#gr-exp .ge-prev{flex:1 1 auto;min-height:120px;margin:0;padding:12px;border-radius:12px;
  border:1px solid var(--hover);background:var(--bg);color:var(--text);
  font-family:ui-monospace,"Cascadia Mono",Consolas,monospace;font-size:11.5px;line-height:1.5;
  white-space:pre;overflow:auto;scrollbar-width:thin;scrollbar-color:var(--gr-teal,#0891b2) var(--hover);}
#gr-exp .ge-prev::-webkit-scrollbar{width:11px;height:11px;}
#gr-exp .ge-prev::-webkit-scrollbar-track{background:var(--hover);}
#gr-exp .ge-prev::-webkit-scrollbar-thumb{background:linear-gradient(180deg,var(--gr-teal,#0891b2),var(--gr-blue,#2563eb));
  border-radius:9px;border:2px solid var(--bg);}
#gr-exp .ge-prev::-webkit-scrollbar-thumb:hover{background:linear-gradient(180deg,var(--gr-blue,#2563eb),var(--gr-violet,#7c3aed));}
#gr-exp .ge-prev::-webkit-scrollbar-corner{background:var(--hover);}
#gr-exp .ge-acts{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-top:12px;}
#gr-exp .ge-state{font-size:12px;font-weight:700;color:var(--muted);}
#gr-exp .ge-state.ok{color:var(--gr-green,#16a34a);}
#gr-exp .ge-state.err{color:var(--gr-red,#dc2626);}
@media (max-width:680px){
  #gr-exp .modal-content{padding:13px;max-height:94vh;}
  #gr-exp .ge-grid{grid-template-columns:1fr 1fr;}
  #gr-exp .ge-acts .gr-btn{flex:1 1 auto;text-align:center;}
}
`;

function injectExpStyle() {
  if (document.getElementById('grades-export-style')) return;
  const s = document.createElement('style');
  s.id = 'grades-export-style';
  s.textContent = EXP_CSS;
  document.head.appendChild(s);
}
function loadExp() {
  try {
    const o = JSON.parse(localStorage.getItem(EXP_KEY) || 'null');
    if (o && typeof o === 'object') EXP = Object.assign({}, EXP_DEF, o);
  } catch (e) {}
}
function saveExp() { try { localStorage.setItem(EXP_KEY, JSON.stringify(EXP)); } catch (e) {} }
const eq = sel => expEl ? expEl.querySelector(sel) : null;

const orderSubs = list => list.slice().sort((a, b) => {
  const d = TYPES[typeOf(a)].order - TYPES[typeOf(b)].order;
  return d !== 0 ? d : a.name.localeCompare(b.name, 'ru');
});

function markText(sub, v) {
  if (v === null) return EXP.blank;
  if (typeOf(sub) === 'exam') return String(v);
  if (v === NA) return 'не обязателен';
  return v === 1 ? 'зачёт' : 'незачёт';
}
function closedText(p) {
  if (EXP.closedMode === 'num') return String(p.done);
  if (EXP.closedMode === 'pct') return (p.total ? Math.round(p.done / p.total * 100) : 0) + '%';
  return `${p.done} из ${p.total}`;
}

function exportTable() {
  const me = meStudent();
  const subs = EXP.scope === 'view' ? visibleSubjects(me) : orderSubs(SUBJECTS);
  const studs = EXP.scope === 'view' ? visibleStudents() : students();
  const head = ['№', 'Студент', ...subs.map(s => `${s.name} (${TYPES[typeOf(s)].label})`)];
  if (EXP.colClosed) head.push('Закрыто');
  if (EXP.colNa) head.push('Не обязателен');
  const rows = studs.map(st => {
    const p = progress(st);
    const r = [String(st.id), st.fio, ...subs.map(s => markText(s, getMark(st.id, s.id)))];
    if (EXP.colClosed) r.push(closedText(p));
    if (EXP.colNa) r.push(String(p.na));
    return r;
  });
  let total = null;
  if (EXP.totals && subs.length) {
    total = ['', 'Итог по предмету', ...subs.map(s => {
      let closed = 0, sum = 0, graded = 0;
      studs.forEach(st => {
        const v = getMark(st.id, s.id);
        if (isNa(v)) return;
        if (isClosed(s, v)) closed++;
        if (typeOf(s) === 'exam' && v !== null) { sum += v; graded++; }
      });
      return typeOf(s) === 'exam' ? (graded ? `ср. ${(sum / graded).toFixed(1)}` : '—') : `${closed} зач.`;
    })];
    if (EXP.colClosed) total.push('');
    if (EXP.colNa) total.push('');
  }
  return { head, rows, total, subs, studs };
}

/* ---------- XLSX без библиотек: ZIP (store) + SpreadsheetML ---------- */
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}
function zipStore(files) {
  const enc = new TextEncoder();
  const now = new Date();
  const time = ((now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1)) & 0xFFFF;
  const date = (((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate()) & 0xFFFF;
  const parts = [], central = [];
  let offset = 0;
  files.forEach(f => {
    const name = enc.encode(f.name);
    const data = f.data;
    const crc = crc32(data);
    const lh = new Uint8Array(30 + name.length);
    const dv = new DataView(lh.buffer);
    dv.setUint32(0, 0x04034b50, true);
    dv.setUint16(4, 20, true);
    dv.setUint16(6, 0x0800, true);
    dv.setUint16(8, 0, true);
    dv.setUint16(10, time, true);
    dv.setUint16(12, date, true);
    dv.setUint32(14, crc, true);
    dv.setUint32(18, data.length, true);
    dv.setUint32(22, data.length, true);
    dv.setUint16(26, name.length, true);
    dv.setUint16(28, 0, true);
    lh.set(name, 30);
    parts.push(lh, data);
    const ch = new Uint8Array(46 + name.length);
    const cv = new DataView(ch.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, time, true);
    cv.setUint16(14, date, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, name.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    ch.set(name, 46);
    central.push(ch);
    offset += lh.length + data.length;
  });
  const cdSize = central.reduce((s, c) => s + c.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);
  const out = new Uint8Array(offset + cdSize + 22);
  let p = 0;
  parts.forEach(b => { out.set(b, p); p += b.length; });
  central.forEach(b => { out.set(b, p); p += b.length; });
  out.set(eocd, p);
  return out;
}
const xesc = s => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&apos;')
  .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '');
function colName(i) {
  let n = i + 1, s = '';
  while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); }
  return s;
}
function xlsxStyles() {
  const fonts = [
    '<font><sz val="11"/><color rgb="FF1E2233"/><name val="Calibri"/></font>',
    '<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>',
    '<font><b/><sz val="11"/><color rgb="FF0F172A"/><name val="Calibri"/></font>',
    '<font><sz val="11"/><color rgb="FF94A3B8"/><name val="Calibri"/></font>',
    '<font><b/><sz val="11"/><color rgb="FF166534"/><name val="Calibri"/></font>',
    '<font><b/><sz val="11"/><color rgb="FF991B1B"/><name val="Calibri"/></font>',
    '<font><i/><sz val="11"/><color rgb="FF475569"/><name val="Calibri"/></font>',
    '<font><b/><sz val="11"/><color rgb="FF92400E"/><name val="Calibri"/></font>',
    '<font><b/><sz val="11"/><color rgb="FF1E40AF"/><name val="Calibri"/></font>',
    '<font><b/><sz val="11"/><color rgb="FF64748B"/><name val="Calibri"/></font>',
    '<font><b/><sz val="11"/><color rgb="FF3730A3"/><name val="Calibri"/></font>'
  ];
  const solid = rgb => `<fill><patternFill patternType="solid"><fgColor rgb="${rgb}"/><bgColor indexed="64"/></patternFill></fill>`;
  const fills = [
    '<fill><patternFill patternType="none"/></fill>',
    '<fill><patternFill patternType="gray125"/></fill>',
    solid('FF0F172A'), solid('FFF8FAFC'), solid('FFDCFCE7'), solid('FFFEE2E2'),
    solid('FFE2E8F0'), solid('FFFEF3C7'), solid('FFDBEAFE'), solid('FFF1F5F9'),
    solid('FFEEF2FF'), solid('FFFFFFFF')
  ];
  const borders = [
    '<border><left/><right/><top/><bottom/><diagonal/></border>',
    '<border><left style="thin"><color rgb="FFCBD5E1"/></left><right style="thin"><color rgb="FFCBD5E1"/></right><top style="thin"><color rgb="FFCBD5E1"/></top><bottom style="thin"><color rgb="FFCBD5E1"/></bottom><diagonal/></border>'
  ];
  const xf = (f, fill, align, wrap) =>
    `<xf numFmtId="0" fontId="${f}" fillId="${fill}" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="${align}" vertical="center"${wrap ? ' wrapText="1"' : ''}/></xf>`;
  const xfs = [
    xf(0, 0, 'left'), xf(1, 2, 'center', true), xf(2, 3, 'left'), xf(3, 0, 'center'),
    xf(3, 11, 'center'), xf(4, 4, 'center'), xf(5, 5, 'center'), xf(6, 6, 'center'),
    xf(7, 7, 'center'), xf(8, 8, 'center'), xf(4, 4, 'center'), xf(2, 9, 'center'),
    xf(9, 0, 'center'), xf(10, 10, 'left'), xf(10, 10, 'center')
  ];
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="${fonts.length}">${fonts.join('')}</fonts><fills count="${fills.length}">${fills.join('')}</fills><borders count="${borders.length}">${borders.join('')}</borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/></cellStyleXfs><cellXfs count="${xfs.length}">${xfs.join('')}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
}
function xlsxSheet(t) {
  const txt = (ref, s, v) => `<c r="${ref}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${xesc(v)}</t></is></c>`;
  const num = (ref, s, v) => `<c r="${ref}" s="${s}"><v>${Number(v) || 0}</v></c>`;
  const nCols = t.head.length;
  const rows = [];
  let r = 1;
  if (EXP.header) {
    rows.push(`<row r="1" ht="36" customHeight="1">${t.head.map((h, i) => txt(colName(i) + '1', 1, h)).join('')}</row>`);
    r = 2;
  }
  const firstDataRow = r;
  t.rows.forEach((line, k) => {
    const st = t.studs[k];
    const cells = line.map((v, i) => {
      const ref = colName(i) + r;
      if (i === 0) return num(ref, 3, v);
      if (i === 1) return txt(ref, 2, v);
      const si = i - 2;
      if (si < t.subs.length) {
        const sub = t.subs[si];
        const mark = getMark(st.id, sub.id);
        if (mark === null) return txt(ref, 4, EXP.blank || '—');
        if (typeOf(sub) === 'exam') return num(ref, mark === 3 ? 8 : mark === 4 ? 9 : 10, mark);
        if (mark === NA) return txt(ref, 7, 'не обязателен');
        return txt(ref, mark === 1 ? 5 : 6, mark === 1 ? 'зачёт' : 'незачёт');
      }
      let idx = 2 + t.subs.length;
      if (EXP.colClosed && i === idx) return txt(ref, 11, v);
      if (EXP.colNa && i === (EXP.colClosed ? idx + 1 : idx)) return num(ref, 12, v);
      return txt(ref, 0, v);
    });
    rows.push(`<row r="${r}" ht="20" customHeight="1">${cells.join('')}</row>`);
    r++;
  });
  const lastDataRow = r - 1;
  if (t.total) {
    const cells = t.total.map((v, i) => txt(colName(i) + r, i < 2 ? 13 : 14, v));
    rows.push(`<row r="${r}" ht="22" customHeight="1">${cells.join('')}</row>`);
    r++;
  }
  const lastRow = r - 1;
  const cols = ['<col min="1" max="1" width="5.5" customWidth="1"/>', '<col min="2" max="2" width="26" customWidth="1"/>'];
  if (t.subs.length) cols.push(`<col min="3" max="${2 + t.subs.length}" width="21" customWidth="1"/>`);
  let tail = 3 + t.subs.length;
  if (EXP.colClosed) { cols.push(`<col min="${tail}" max="${tail}" width="13" customWidth="1"/>`); tail++; }
  if (EXP.colNa) cols.push(`<col min="${tail}" max="${tail}" width="16" customWidth="1"/>`);
  const dim = `A1:${colName(nCols - 1)}${lastRow}`;
  const filter = EXP.header && lastDataRow >= firstDataRow
    ? `<autoFilter ref="A${firstDataRow - 1}:${colName(nCols - 1)}${lastDataRow}"/>` : '';
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><dimension ref="${dim}"/><sheetViews><sheetView tabSelected="1" workbookViewId="0"><pane xSplit="2" ySplit="${EXP.header ? 1 : 0}" topLeftCell="C${EXP.header ? 2 : 1}" activePane="bottomRight" state="frozen"/><selection pane="bottomRight" activeCell="C${EXP.header ? 2 : 1}" sqref="C${EXP.header ? 2 : 1}"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="20"/><cols>${cols.join('')}</cols><sheetData>${rows.join('')}</sheetData>${filter}<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/></worksheet>`;
}
function buildXlsx(t, sheetName) {
  const enc = new TextEncoder();
  const name = xesc(sheetName.replace(/[\[\]:*?\/\\]/g, '-').slice(0, 31) || 'Зачёты');
  const files = [
    { name: '[Content_Types].xml', data: enc.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`) },
    { name: '_rels/.rels', data: enc.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`) },
    { name: 'xl/workbook.xml', data: enc.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${name}" sheetId="1" r:id="rId1"/></sheets></workbook>`) },
    { name: 'xl/_rels/workbook.xml.rels', data: enc.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`) },
    { name: 'xl/styles.xml', data: enc.encode(xlsxStyles()) },
    { name: 'xl/worksheets/sheet1.xml', data: enc.encode(xlsxSheet(t)) }
  ];
  return zipStore(files);
}

const needsGuard = s => /^[=+\-@]/.test(s) || /^\d{1,2}[./]\d{1,2}([./]\d{2,4})?$/.test(s);
function delim() { return EXP.format === 'tsv' ? '\t' : (EXP.sep === 'tab' ? '\t' : EXP.sep); }
const stamp = () => new Date().toISOString().slice(0, 10);

function serialize() {
  const t = exportTable();
  if (!t.subs.length) return { text: '', rows: 0, cols: 0, ext: 'csv', mime: 'text/plain', binary: null };
  const body = t.total ? [...t.rows, t.total] : t.rows;

  if (EXP.format === 'xlsx') {
    const sheet = `zachety_AM-261_${stamp()}`;
    const preview = [];
    if (EXP.header) preview.push(t.head.join('\t'));
    body.forEach(r => preview.push(r.join('\t')));
    return {
      text: preview.join('\n'), rows: body.length, cols: t.head.length,
      ext: 'xlsx', mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      binary: buildXlsx(t, sheet)
    };
  }

  if (EXP.format === 'json') {
    const arr = body.map(r => {
      const o = { n: r[0], student: r[1] };
      t.subs.forEach((s, i) => { o[s.name] = r[2 + i]; });
      let k = 2 + t.subs.length;
      if (EXP.colClosed) o.closed = r[k++];
      if (EXP.colNa) o.notRequired = r[k++];
      return o;
    });
    return { text: JSON.stringify(arr, null, 2), rows: body.length, cols: t.head.length, ext: 'json', mime: 'application/json', binary: null };
  }

  if (EXP.format === 'md') {
    const esc = v => String(v).replace(/\|/g, '\\|');
    const line = r => '| ' + r.map(esc).join(' | ') + ' |';
    const out = [];
    if (EXP.header) { out.push(line(t.head)); out.push('| ' + t.head.map(() => '---').join(' | ') + ' |'); }
    body.forEach(r => out.push(line(r)));
    return { text: out.join('\n'), rows: body.length, cols: t.head.length, ext: 'md', mime: 'text/markdown', binary: null };
  }

  if (EXP.format === 'html') {
    const esc = v => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const cell = (v, tag) => `<${tag} style="padding:7px 10px;border:1px solid #d7dde8;${tag === 'th' ? 'background:#0f172a;color:#fff;font-size:12px;text-align:left;' : ''}">${esc(v)}</${tag}>`;
    const out = ['<table style="border-collapse:collapse;font-family:system-ui,Segoe UI,sans-serif;font-size:13px;color:#1e2233">'];
    if (EXP.header) out.push('<thead><tr>' + t.head.map(v => cell(v, 'th')).join('') + '</tr></thead>');
    out.push('<tbody>');
    t.rows.forEach(r => out.push('<tr>' + r.map(v => cell(v, 'td')).join('') + '</tr>'));
    if (t.total) out.push('<tr style="background:#eef2ff;font-weight:700">' + t.total.map(v => cell(v, 'td')).join('') + '</tr>');
    out.push('</tbody></table>');
    return { text: out.join('\n'), rows: body.length, cols: t.head.length, ext: 'html', mime: 'text/html', binary: null };
  }

  const d = delim();
  const cell = raw => {
    const s = String(raw);
    if (EXP.guard && needsGuard(s)) return `="${s.replace(/"/g, '""')}"`;
    return `"${s.replace(/"/g, '""')}"`;
  };
  const line = r => r.map(cell).join(d);
  const out = [];
  if (EXP.header) out.push(line(t.head));
  body.forEach(r => out.push(line(r)));
  const ext = EXP.format === 'tsv' ? 'tsv' : 'csv';
  return { text: out.join('\r\n'), rows: body.length, cols: t.head.length, ext, mime: ext === 'tsv' ? 'text/tab-separated-values' : 'text/csv', binary: null };
}

function expState(text, kind) {
  const s = eq('.ge-state');
  if (!s) return;
  s.textContent = text || '';
  s.className = 'ge-state' + (kind ? ' ' + kind : '');
}

function renderPreview() {
  const pre = eq('.ge-prev');
  const meta = eq('.ge-meta');
  if (!pre) return;
  const r = serialize();
  if (!r.text) {
    pre.textContent = 'Нет колонок для выгрузки — отключи фильтры или добавь предметы.';
    if (meta) meta.innerHTML = '<b>0</b> строк · <b>0</b> столбцов';
    return;
  }
  const lines = r.text.split(/\r?\n/);
  pre.textContent = lines.slice(0, 14).join('\n') + (lines.length > 14 ? `\n… ещё ${lines.length - 14} строк` : '');
  const size = r.binary ? r.binary.length : new Blob([r.text]).size;
  if (meta) {
    meta.innerHTML = `<b>${r.rows}</b> строк · <b>${r.cols}</b> столбцов · <b>${(size / 1024).toFixed(1)}</b> КБ` +
      (r.binary ? ' · лист с закреплённой шапкой и фамилиями' : '');
  }
  const sepSel = eq('[data-k="sep"]');
  if (sepSel) sepSel.disabled = EXP.format !== 'csv';
  ['bom', 'guard'].forEach(k => {
    const b = eq(`[data-k="${k}"]`);
    if (b) b.disabled = !(EXP.format === 'csv' || EXP.format === 'tsv');
  });
}

function expDownload() {
  const r = serialize();
  if (!r.text) { expState('Нечего выгружать', 'err'); return; }
  const useBom = !r.binary && EXP.bom && (r.ext === 'csv' || r.ext === 'tsv');
  const blob = r.binary
    ? new Blob([r.binary], { type: r.mime })
    : new Blob([useBom ? '\uFEFF' + r.text : r.text], { type: r.mime + ';charset=utf-8;' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `zachety_AM-261_${stamp()}.${r.ext}`;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 400);
  expState('Файл сохранён', 'ok');
}

async function expCopy() {
  const r = serialize();
  if (!r.text) { expState('Нечего копировать', 'err'); return; }
  try {
    await navigator.clipboard.writeText(r.text);
    expState(r.binary ? 'Таблица скопирована — вставь в Excel' : 'Скопировано в буфер', 'ok');
  } catch (e) {
    const ta = document.createElement('textarea');
    ta.value = r.text;
    ta.style.cssText = 'position:fixed;left:-9999px;top:0;';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    expState(ok ? 'Скопировано в буфер' : 'Не удалось скопировать', ok ? 'ok' : 'err');
  }
}

function closeExport() {
  if (expKey) { document.removeEventListener('keydown', expKey, true); expKey = null; }
  if (expEl) { expEl.remove(); expEl = null; }
}

function openExport() {
  injectExpStyle();
  loadExp();
  closeExport();

  expEl = el('div', 'modal');
  expEl.id = 'gr-exp';
  const card = el('div', 'modal-content');

  const x = el('button', 'modal-close', '×');
  x.type = 'button';
  x.addEventListener('click', closeExport);
  card.appendChild(x);

  card.appendChild(el('h2', null, '⬇ Экспорт зачётов'));
  card.appendChild(el('div', 'ge-sub', 'Выгружается ровно то, что видно в таблице: текущий поиск, фильтры, сортировка и скрытые колонки. XLSX открывается в Excel без импорта: закреплённая шапка и фамилии, цветные отметки, итоговая строка.'));

  const grid = el('div', 'ge-grid');
  const mkSel = (key, label, opts) => {
    const f = el('label', 'ge-f');
    f.appendChild(el('span', 'ge-l', label));
    const s = el('select', 'ge-sel');
    s.dataset.k = key;
    opts.forEach(([v, t]) => { const o = el('option', null, t); o.value = v; s.appendChild(o); });
    s.value = EXP[key];
    s.addEventListener('change', () => { EXP[key] = s.value; saveExp(); renderPreview(); expState(''); });
    f.appendChild(s);
    grid.appendChild(f);
  };
  mkSel('scope', 'Область', [['view', 'Текущий вид'], ['all', 'Вся группа']]);
  mkSel('format', 'Формат', [['xlsx', 'XLSX (Excel)'], ['csv', 'CSV (Excel)'], ['tsv', 'TSV (табуляция)'], ['json', 'JSON'], ['md', 'Markdown'], ['html', 'HTML-таблица']]);
  mkSel('sep', 'Разделитель CSV', [[';', 'точка с запятой ;'], [',', 'запятая ,'], ['tab', 'табуляция']]);
  mkSel('closedMode', 'Колонка «Закрыто»', [['text', '7 из 13'], ['num', '7 (число)'], ['pct', '54 %']]);
  mkSel('blank', 'Пустая ячейка', [['—', 'прочерк —'], ['', 'пусто'], ['нет', 'слово «нет»']]);
  card.appendChild(grid);

  const togs = el('div', 'ge-togs');
  const mkTog = (key, label) => {
    const b = el('button', 'ge-tog' + (EXP[key] ? ' on' : ''));
    b.type = 'button';
    b.dataset.k = key;
    const i = el('i', null, EXP[key] ? '✓' : '✕');
    b.appendChild(i);
    b.appendChild(document.createTextNode(label));
    b.addEventListener('click', () => {
      EXP[key] = !EXP[key];
      b.classList.toggle('on', EXP[key]);
      i.textContent = EXP[key] ? '✓' : '✕';
      saveExp(); renderPreview(); expState('');
    });
    togs.appendChild(b);
  };
  mkTog('header', 'Шапка');
  mkTog('totals', 'Итоги по предметам');
  mkTog('colClosed', 'Колонка «Закрыто»');
  mkTog('colNa', 'Колонка «Не обязателен»');
  mkTog('bom', 'BOM для Excel');
  mkTog('guard', 'Защита от дат Excel');
  card.appendChild(togs);

  card.appendChild(el('div', 'ge-meta'));
  card.appendChild(el('pre', 'ge-prev'));

  const acts = el('div', 'ge-acts');
  const dl = el('button', 'gr-btn primary', '⬇ Скачать');
  dl.type = 'button';
  dl.addEventListener('click', expDownload);
  acts.appendChild(dl);

  const cp = el('button', 'gr-btn', '📋 Копировать');
  cp.type = 'button';
  cp.addEventListener('click', expCopy);
  acts.appendChild(cp);

  const rs = el('button', 'gr-btn', '⟲ Сбросить настройки');
  rs.type = 'button';
  rs.addEventListener('click', () => { EXP = Object.assign({}, EXP_DEF); saveExp(); closeExport(); openExport(); });
  acts.appendChild(rs);

  const cl = el('button', 'gr-btn', 'Закрыть');
  cl.type = 'button';
  cl.addEventListener('click', closeExport);
  acts.appendChild(cl);

  acts.appendChild(el('span', 'gr-spacer'));
  acts.appendChild(el('span', 'ge-state'));
  card.appendChild(acts);

  expEl.appendChild(card);
  (modalEl || document.body).appendChild(expEl);
  expEl.addEventListener('click', e => { if (e.target === expEl) closeExport(); });

  expKey = e => {
    if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); closeExport(); }
  };
  document.addEventListener('keydown', expKey, true);

  renderPreview();
}
