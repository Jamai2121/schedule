// ==== МОСТ РЕКОРДОВ: аккаунты + недельная таблица лидеров ====
import { initializeApp, getApps } from 'https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js';
import { getAuth, onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js';
import { getFirestore, doc, getDoc, setDoc, collection, query, where, getDocs, limit } from 'https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js';

const cfg = {
  apiKey: "AIzaSyDBStXp_31wtJF_QoyJKKTlcXbhWVNJ3KI",
  authDomain: "schedule-am261.firebaseapp.com",
  projectId: "schedule-am261",
  storageBucket: "schedule-am261.firebasestorage.app",
  messagingSenderId: "734656477497",
  appId: "1:734656477497:web:5fd3ba0c049401574990e8"
};
const app = getApps().length ? getApps()[0] : initializeApp(cfg);
const auth = getAuth(app);
const db = getFirestore(app);

const TZ_MIN = 240; // UTC+4 (Кемерово), граница недели — воскресенье 12:00
const WEEK_MS = 7 * 86400000;
function weekStartOf(ts) {
  const local = new Date(ts + TZ_MIN * 60000);
  const day = local.getUTCDay();
  const sundayLocal = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() - day, 12, 0, 0);
  let start = sundayLocal - TZ_MIN * 60000;
  if (start > ts) start -= WEEK_MS;
  return start;
}
function fmtWs(ws) {
  const d = new Date(ws + TZ_MIN * 60000);
  const p = n => String(n).padStart(2, '0');
  return `${p(d.getUTCDate())}.${p(d.getUTCMonth() + 1)} ${p(d.getUTCHours())}:00`;
}
const isLower = id => !!(window.GAMES && window.GAMES[id] && window.GAMES[id].lowerBetter);
const fmtScore = (id, v) => {
  const g = window.GAMES && window.GAMES[id];
  return g && typeof g.formatBest === 'function' ? g.formatBest(v) : String(v);
};

// ==== ОЧЕРЕДЬ РЕЗУЛЬТАТОВ (localStorage) ====
const PQ = 'games-pending-v1';
function readQueue() { try { return JSON.parse(localStorage.getItem(PQ)) || []; } catch { return []; } }
function pushPending(game, value) {
  if (typeof value !== 'number' || !isFinite(value)) return;
  let q = readQueue();
  q.push({ game, value, ts: Date.now() });
  if (q.length > 2000) q = q.slice(-2000);
  localStorage.setItem(PQ, JSON.stringify(q));
}
// Перехватываем сохранение рекордов хаба — игры править не нужно
const origSetBest = window.setBest;
window.setBest = function (id, value) {
  const res = origSetBest ? origSetBest(id, value) : false;
  pushPending(id, value);
  return res;
};

let currentUser = null;
let syncing = false;

// ==== СЛИВ ОЧЕРЕДИ В FIRESTORE ====
async function syncPending(user) {
  if (syncing) return;
  const q = readQueue();
  if (!q.length) return;
  syncing = true;
  try {
    const weekly = {}, allTime = {};
    q.forEach(r => {
      const ws = weekStartOf(r.ts);
      const wk = ws + '_' + r.game;
      const lower = isLower(r.game);
      if (!weekly[wk] || (lower ? r.value < weekly[wk].score : r.value > weekly[wk].score)) {
        weekly[wk] = { game: r.game, ws, score: r.value, ts: r.ts };
      }
      if (!allTime[r.game] || (lower ? r.value < allTime[r.game].score : r.value > allTime[r.game].score)) {
        allTime[r.game] = { score: r.value, ts: r.ts };
      }
    });
    for (const k of Object.keys(weekly)) {
      const a = weekly[k];
      const ref = doc(db, 'scores', `${a.ws}_${a.game}_${user.uid}`);
      const snap = await getDoc(ref);
      if (snap.exists()) {
        const old = snap.data().score;
        if (isLower(a.game) ? a.score >= old : a.score <= old) continue;
      }
      await setDoc(ref, {
        game: a.game, uid: user.uid, fio: user.displayName || '',
        score: a.score, weekStart: a.ws, timestamp: a.ts, updatedAt: Date.now()
      });
    }
    for (const game of Object.keys(allTime)) {
      const a = allTime[game];
      const ref = doc(db, 'bests', `${user.uid}_${game}`);
      const snap = await getDoc(ref);
      if (snap.exists()) {
        const old = snap.data().score;
        if (isLower(game) ? a.score >= old : a.score <= old) continue;
      }
      await setDoc(ref, {
        uid: user.uid, fio: user.displayName || '', game,
        score: a.score, timestamp: a.ts, updatedAt: Date.now()
      });
    }
    localStorage.setItem(PQ, '[]');
  } catch (e) {
    console.error('Ошибка синхронизации рекордов:', e);
  }
  syncing = false;
}

// ==== ОБЛАЧНЫЕ РЕКОРДЫ → ЛОКАЛЬНЫЕ (кросс-девайс) ====
async function pullBests(user) {
  try {
    const snap = await getDocs(query(collection(db, 'bests'), where('uid', '==', user.uid)));
    let all = {};
    try { all = JSON.parse(localStorage.getItem('games-best-v1')) || {}; } catch {}
    let changed = false;
    snap.forEach(d => {
      const b = d.data();
      const cur = all[b.game];
      if (!cur || (isLower(b.game) ? b.score < cur.value : b.score > cur.value)) {
        all[b.game] = { value: b.score, date: b.timestamp };
        changed = true;
      }
    });
    if (changed) {
      localStorage.setItem('games-best-v1', JSON.stringify(all));
      if (window.renderCards) window.renderCards();
    }
  } catch (e) { console.error('Ошибка загрузки рекордов:', e); }
}

// ==== ТАБЛИЦА ЛИДЕРОВ ====
const LB_STYLE = `
.lb-bar { display:flex; align-items:center; gap:10px; justify-content:center; margin:10px 0; flex-wrap:wrap; }
.lb-btn { position:relative; padding:10px 18px; border:none; border-radius:999px; background:var(--chip-bg,#e0e7ff); color:var(--chip-text,#3730a3); font-size:14px; font-weight:700; cursor:pointer; box-shadow:var(--shadow-sm,0 2px 8px rgba(0,0,0,.06)); }
.lb-btn:hover { filter:brightness(1.05); }
.lb-dot { position:absolute; top:-3px; right:-3px; width:12px; height:12px; border-radius:50%; background:#ef4444; box-shadow:0 1px 4px rgba(0,0,0,.3); }
.lb-week { font-size:12px; color:var(--muted,#6b7280); }
.lb-select { width:100%; padding:8px 10px; margin:10px 0; border-radius:8px; border:1px solid var(--hover,#eef2ff); background:var(--bg,#f4f6fa); color:var(--text,#1e2233); font-size:14px; }
.lb-table { width:100%; border-collapse:collapse; font-size:14px; }
.lb-table th, .lb-table td { padding:8px 10px; text-align:left; border-bottom:1px solid var(--hover,#eef2ff); }
.lb-table th { font-size:12px; color:var(--muted,#6b7280); text-transform:uppercase; letter-spacing:.5px; }
.lb-table tr.me td { background:var(--chip-bg,#e0e7ff); color:var(--chip-text,#3730a3); font-weight:700; }
.lb-rank { width:36px; font-weight:800; color:var(--border-today,#2563eb); }
.lb-empty { color:var(--muted,#6b7280); font-size:14px; font-style:italic; padding:12px 0; }
.lb-my { margin-top:10px; font-size:13px; color:var(--muted,#6b7280); }
`;
let styleInjected = false;
function injectStyle() {
  if (styleInjected) return;
  const t = document.createElement('style');
  t.textContent = LB_STYLE;
  document.head.appendChild(t);
  styleInjected = true;
}
function lbReadKey() { return currentUser ? `lb_read_${currentUser.uid}` : null; }
function updateLbBadge() {
  const btn = document.getElementById('lb-open');
  if (!btn) return;
  const key = lbReadKey();
  const seen = key ? Number(localStorage.getItem(key) || 0) : 0;
  const fresh = currentUser && weekStartOf(Date.now()) > seen;
  let dot = btn.querySelector('.lb-dot');
  if (fresh && !dot) { dot = document.createElement('span'); dot.className = 'lb-dot'; btn.appendChild(dot); }
  if (!fresh && dot) dot.remove();
}
async function openBoard() {
  injectStyle();
  const old = document.getElementById('lb-modal');
  if (old) old.remove();
  const ws = weekStartOf(Date.now());
  const modal = document.createElement('div');
  modal.className = 'modal';
  modal.id = 'lb-modal';
  modal.innerHTML = `<div class="modal-content">
    <button class="modal-close" data-lb-close>×</button>
    <h2>🏆 Таблица лидеров</h2>
    <div class="lb-week">Неделя: ${fmtWs(ws)} — ${fmtWs(ws + WEEK_MS)} (время Кемерово)</div>
    <select id="lb-game" class="lb-select"></select>
    <div id="lb-body"><div class="lb-empty">Загрузка…</div></div>
    <div id="lb-my" class="lb-my"></div>
  </div>`;
  document.body.appendChild(modal);
  modal.querySelector('[data-lb-close]').addEventListener('click', () => modal.remove());
  modal.addEventListener('click', e => { if (e.target === modal) modal.remove(); });
  const key = lbReadKey();
  if (key) localStorage.setItem(key, String(ws));
  updateLbBadge();

  const sel = modal.querySelector('#lb-game');
  const body = modal.querySelector('#lb-body');
  const my = modal.querySelector('#lb-my');
  const ids = Object.keys(window.GAMES || {}).filter(id => !window.GAMES[id].external);
  if (!ids.length) { body.innerHTML = '<div class="lb-empty">Игр пока нет</div>'; return; }
  ids.forEach(id => {
    const o = document.createElement('option');
    o.value = id;
    o.textContent = `${window.GAMES[id].emoji || '🎮'} ${window.GAMES[id].name || id}`;
    sel.appendChild(o);
  });

  let board = {};
  try {
    const snap = await getDocs(query(collection(db, 'scores'), where('weekStart', '==', ws), limit(500)));
    snap.forEach(d => {
      const s = d.data();
      (board[s.game] = board[s.game] || []).push(s);
    });
  } catch (e) {
    body.innerHTML = '<div class="lb-empty">Ошибка загрузки таблицы</div>';
    console.error(e);
    return;
  }

  const render = async () => {
    const id = sel.value;
    const rows = (board[id] || []).slice().sort((a, b) => isLower(id) ? a.score - b.score : b.score - a.score).slice(0, 10);
    if (!rows.length) {
      body.innerHTML = '<div class="lb-empty">На этой неделе ещё никто не играл. Будь первым!</div>';
    } else {
      const medals = ['🥇', '🥈', ''];
      body.innerHTML = `<table class="lb-table"><thead><tr><th>#</th><th>Игрок</th><th>Результат</th></tr></thead><tbody>${rows.map((r, i) =>
        `<tr class="${currentUser && r.uid === currentUser.uid ? 'me' : ''}"><td class="lb-rank">${medals[i] || i + 1}</td><td>${r.fio || '—'}</td><td>${fmtScore(id, r.score)}</td></tr>`
      ).join('')}</tbody></table>`;
    }
    my.textContent = '';
    if (currentUser) {
      try {
        const b = await getDoc(doc(db, 'bests', `${currentUser.uid}_${id}`));
        my.textContent = b.exists() ? `Твой рекорд за всё время: ${fmtScore(id, b.data().score)}` : 'У тебя пока нет рекорда в этой игре';
      } catch {}
    } else {
      my.innerHTML = 'Рекорды привязываются к аккаунту — <a href="../">войди в расписание</a>';
    }
  };
  sel.addEventListener('change', render);
  await render();
}

// ==== UI ХАБА ====
let pendingOpen = new URLSearchParams(location.search).get('lb') === '1';
function injectHubUI() {
  if (!document.getElementById('games-grid')) return; // только хаб, не страницы игр
  injectStyle();
  const head = document.querySelector('header') || document.body;
  const bar = document.createElement('div');
  bar.className = 'lb-bar';
  bar.innerHTML = `<button id="lb-open" class="lb-btn">🏆 Таблица лидеров</button><span class="lb-week">обновляется по воскресеньям в 12:00</span>`;
  head.appendChild(bar);
  document.getElementById('lb-open').addEventListener('click', openBoard);
  updateLbBadge();
  if (pendingOpen && currentUser) { pendingOpen = false; openBoard(); }
}

onAuthStateChanged(auth, async user => {
  currentUser = user;
  if (user) {
    await syncPending(user);
    await pullBests(user);
  }
  updateLbBadge();
  if (pendingOpen) { pendingOpen = false; openBoard(); }
});

injectHubUI();

// ==== API ДЛЯ ВНЕШНИХ ИГР (techno-dream и будущие) ====
window.GameScores = {
  submit(game, value) {
    pushPending(game, value);
    if (currentUser) syncPending(currentUser);
  },
  weekStart: () => weekStartOf(Date.now()),
  openBoard
};
