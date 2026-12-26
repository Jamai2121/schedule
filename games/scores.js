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

const TZ_MIN = 240;                 // Кемерово, UTC+4
const WEEK_MS = 7 * 86400000;
const BEST_KEY = 'games-best-v1';
const PQ = 'games-pending-v1';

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
// Приводим id к тому, под которым игра зарегистрирована в хабе
function canonId(id) {
  const g = window.GAMES || {};
  if (g[id]) return id;
  const norm = String(id).toLowerCase().replace(/[^a-z0-9]/g, '');
  const hit = Object.keys(g).find(k => k.toLowerCase().replace(/[^a-z0-9]/g, '') === norm);
  return hit || id;
}
const isLower = id => !!(window.GAMES && window.GAMES[id] && window.GAMES[id].lowerBetter);
function fmtScore(id, v) {
  const g = window.GAMES && window.GAMES[id];
  if (g && typeof g.formatBest === 'function') return g.formatBest(v);
  return Number(v).toLocaleString('ru-RU');
}

// ==== ОЧЕРЕДЬ ====
function readQueue() { try { return JSON.parse(localStorage.getItem(PQ)) || []; } catch { return []; } }
function pushPending(game, value) {
  if (typeof value !== 'number' || !isFinite(value)) return;
  let q = readQueue();
  q.push({ game: canonId(game), value, ts: Date.now() });
  if (q.length > 2000) q = q.slice(-2000);
  try { localStorage.setItem(PQ, JSON.stringify(q)); } catch (e) {}
}
const origSetBest = window.setBest;
window.setBest = function (id, value) {
  const res = origSetBest ? origSetBest(id, value) : false;
  pushPending(id, value);
  return res;
};

let currentUser = null;
let syncing = false;

async function syncPending(user) {
  if (syncing) return;
  const q = readQueue();
  if (!q.length) return;
  syncing = true;
  try {
    const weekly = {}, allTime = {};
    q.forEach(r => {
      const game = canonId(r.game);
      const ws = weekStartOf(r.ts);
      const wk = ws + '_' + game;
      const lower = isLower(game);
      if (!weekly[wk] || (lower ? r.value < weekly[wk].score : r.value > weekly[wk].score)) {
        weekly[wk] = { game, ws, score: r.value, ts: r.ts };
      }
      if (!allTime[game] || (lower ? r.value < allTime[game].score : r.value > allTime[game].score)) {
        allTime[game] = { score: r.value, ts: r.ts };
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
    try { localStorage.setItem(PQ, '[]'); } catch (e) {}
  } catch (e) {
    console.error('Ошибка синхронизации рекордов:', e);
  }
  syncing = false;
}

function readBests() { try { return JSON.parse(localStorage.getItem(BEST_KEY)) || {}; } catch { return {}; } }
async function pullBests(user) {
  try {
    const snap = await getDocs(query(collection(db, 'bests'), where('uid', '==', user.uid)));
    const all = readBests();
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
      localStorage.setItem(BEST_KEY, JSON.stringify(all));
      if (window.renderCards) window.renderCards();
    }
  } catch (e) { console.error('Ошибка загрузки рекордов:', e); }
}

// ==== ОФОРМЛЕНИЕ ====
const CSS = `
.lb-bar{display:flex;align-items:center;justify-content:center;gap:10px;flex-wrap:wrap;margin:0 auto 18px;max-width:900px;}
.lb-btn{position:relative;padding:10px 20px;border:none;border-radius:999px;cursor:pointer;
  font:inherit;font-size:14px;font-weight:700;color:#fff;
  background:linear-gradient(135deg,#f59e0b,#ef4444 55%,#a855f7);
  box-shadow:0 4px 16px rgba(239,68,68,.32);transition:transform .12s,box-shadow .18s,filter .18s;}
.lb-btn:hover{transform:translateY(-2px);filter:brightness(1.07);box-shadow:0 8px 22px rgba(239,68,68,.42);}
.lb-btn:active{transform:translateY(0) scale(.98);}
.lb-dot{position:absolute;top:-2px;right:-2px;width:12px;height:12px;border-radius:50%;
  background:#22c55e;border:2px solid var(--card,#fff);box-shadow:0 0 8px rgba(34,197,94,.8);}
.lb-week{font-size:12px;color:var(--muted,#6b7280);}
.lb-select{width:100%;padding:10px 12px;margin:12px 0;border-radius:10px;font:inherit;font-size:14px;
  border:1px solid var(--hover,#eef2ff);background:var(--bg,#f4f6fa);color:var(--text,#1e2233);}
.lb-table{width:100%;border-collapse:collapse;font-size:14px;}
.lb-table th{position:sticky;top:0;background:var(--card,#fff);text-align:left;padding:8px 10px;
  font-size:11px;letter-spacing:.05em;text-transform:uppercase;color:var(--muted,#6b7280);
  border-bottom:1px solid var(--hover,#eef2ff);}
.lb-table td{padding:9px 10px;border-bottom:1px dashed var(--hover,#eef2ff);}
.lb-table tr.me td{background:var(--chip-bg,#e0e7ff);color:var(--chip-text,#3730a3);font-weight:700;}
.lb-rank{width:44px;font-weight:800;color:var(--accent,#2563eb);}
.lb-empty{padding:26px 10px;text-align:center;color:var(--muted,#6b7280);font-size:14px;font-style:italic;}
.lb-my{margin-top:12px;font-size:13px;color:var(--muted,#6b7280);}
.lb-my a{color:var(--accent,#2563eb);}
.lb-scroll{max-height:52vh;overflow-y:auto;scrollbar-width:thin;scrollbar-color:var(--accent,#2563eb) var(--hover,#eef2ff);}
.lb-scroll::-webkit-scrollbar{width:10px;}
.lb-scroll::-webkit-scrollbar-track{background:var(--hover,#eef2ff);border-radius:9px;}
.lb-scroll::-webkit-scrollbar-thumb{background:var(--accent,#2563eb);border-radius:9px;border:2px solid var(--card,#fff);}
`;
let styled = false;
function injectStyle() {
  if (styled) return;
  const s = document.createElement('style');
  s.textContent = CSS;
  document.head.appendChild(s);
  styled = true;
}
const readKey = () => currentUser ? `lb_read_${currentUser.uid}` : null;
function updateLbBadge() {
  const btn = document.getElementById('lb-open');
  if (!btn) return;
  const k = readKey();
  const seen = k ? Number(localStorage.getItem(k) || 0) : 0;
  const fresh = !!currentUser && weekStartOf(Date.now()) > seen;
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
    <div class="lb-week">Неделя: ${fmtWs(ws)} — ${fmtWs(ws + WEEK_MS)} · время Кемерово</div>
    <select id="lb-game" class="lb-select"></select>
    <div class="lb-scroll"><div id="lb-body"><div class="lb-empty">Загрузка…</div></div></div>
    <div id="lb-my" class="lb-my"></div>
  </div>`;
  document.body.appendChild(modal);
  modal.querySelector('[data-lb-close]').addEventListener('click', () => modal.remove());
  modal.addEventListener('click', e => { if (e.target === modal) modal.remove(); });
  const esc = e => { if (e.key === 'Escape') { modal.remove(); document.removeEventListener('keydown', esc); } };
  document.addEventListener('keydown', esc);

  const k = readKey();
  if (k) localStorage.setItem(k, String(ws));
  updateLbBadge();

  const sel = modal.querySelector('#lb-game');
  const body = modal.querySelector('#lb-body');
  const my = modal.querySelector('#lb-my');
  const games = window.GAMES || {};
  const ids = Object.keys(games);
  if (!ids.length) { body.innerHTML = '<div class="lb-empty">Игр пока нет</div>'; return; }
  ids.forEach(id => {
    const o = document.createElement('option');
    o.value = id;
    o.textContent = `${games[id].emoji || '🎮'} ${games[id].name || id}`;
    sel.appendChild(o);
  });

  let board = {};
  try {
    const snap = await getDocs(query(collection(db, 'scores'), where('weekStart', '==', ws), limit(500)));
    snap.forEach(d => { const s = d.data(); (board[s.game] = board[s.game] || []).push(s); });
  } catch (e) {
    body.innerHTML = '<div class="lb-empty">Не удалось загрузить таблицу</div>';
    console.error(e);
    return;
  }

  const render = async () => {
    const id = sel.value;
    const rows = (board[id] || []).slice()
      .sort((a, b) => isLower(id) ? a.score - b.score : b.score - a.score).slice(0, 10);
    if (!rows.length) {
      body.innerHTML = '<div class="lb-empty">На этой неделе ещё никто не играл. Будь первым!</div>';
    } else {
      const medal = ['🥇', '🥈', '🥉'];
      body.innerHTML = `<table class="lb-table"><thead><tr><th>#</th><th>Игрок</th><th>Результат</th></tr></thead><tbody>${
        rows.map((r, i) => `<tr class="${currentUser && r.uid === currentUser.uid ? 'me' : ''}">
          <td class="lb-rank">${medal[i] || i + 1}</td><td>${r.fio || '—'}</td><td>${fmtScore(id, r.score)}</td></tr>`).join('')
      }</tbody></table>`;
    }
    my.textContent = '';
    if (!currentUser) {
      my.innerHTML = 'Рекорды привязываются к аккаунту — <a href="../">войди в расписание</a>';
      return;
    }
    try {
      const b = await getDoc(doc(db, 'bests', `${currentUser.uid}_${id}`));
      my.textContent = b.exists()
        ? `Твой рекорд за всё время: ${fmtScore(id, b.data().score)}`
        : 'У тебя пока нет рекорда в этой игре';
    } catch (e) {}
  };
  sel.addEventListener('change', render);
  await render();
}

// ==== UI ХАБА ====
let pendingOpen = new URLSearchParams(location.search).get('lb') === '1';
function injectHubUI() {
  if (!document.getElementById('games-grid')) return;
  injectStyle();
  const head = document.querySelector('header') || document.body;
  const bar = document.createElement('div');
  bar.className = 'lb-bar';
  bar.innerHTML = `<button id="lb-open" class="lb-btn" type="button">🏆 Таблица лидеров</button>
    <span class="lb-week">обновляется по воскресеньям в 12:00</span>`;
  head.appendChild(bar);
  document.getElementById('lb-open').addEventListener('click', openBoard);
  updateLbBadge();
  if (pendingOpen && currentUser) { pendingOpen = false; openBoard(); }
}

onAuthStateChanged(auth, async user => {
  currentUser = user;
  if (user) { await syncPending(user); await pullBests(user); }
  updateLbBadge();
  if (pendingOpen) { pendingOpen = false; openBoard(); }
});

injectHubUI();

// ==== API ДЛЯ ИГР ====
window.GameScores = {
  submit(game, value) {
    pushPending(game, value);
    if (currentUser) syncPending(currentUser);
  },
  weekStart: () => weekStartOf(Date.now()),
  openBoard
};
// Очки, набранные до загрузки модуля, уходят в облако сразу
(window.__pendingScores || []).forEach(p => window.GameScores.submit(p.game, p.score));
window.__pendingScores = [];
window.dispatchEvent(new Event('scores-ready'));
