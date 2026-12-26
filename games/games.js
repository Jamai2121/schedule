// ==== РЕЕСТР ИГР ====
window.GAMES = {};
function registerGame(id, config) {
  window.GAMES[id] = Object.assign({}, window.GAMES[id], config);
  renderCards();
}

// ==== ЛОКАЛЬНЫЕ РЕКОРДЫ ====
const STORAGE_KEY = 'games-best-v1';
function getBestAll() { try { return JSON.parse(localStorage.getItem(STORAGE_KEY)) || {}; } catch { return {}; } }
function getBest(id) { return getBestAll()[id] || null; }
function setBest(id, value) {
  const all = getBestAll();
  const cur = all[id];
  const lower = window.GAMES[id] && window.GAMES[id].lowerBetter;
  if (!cur || (lower ? value < cur.value : value > cur.value)) {
    all[id] = { value, date: Date.now() };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
    return true;
  }
  return false;
}
function formatBest(id) {
  const best = getBest(id);
  if (!best) return null;
  const g = window.GAMES[id];
  if (g && typeof g.formatBest === 'function') return g.formatBest(best.value);
  return Number(best.value).toLocaleString('ru-RU');
}

// ==== ТЕМА ====
(function initTheme() {
  const btn = document.getElementById('theme-toggle');
  const saved = localStorage.getItem('theme');
  const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  applyTheme(saved || (prefersDark ? 'dark' : 'light'));
  if (btn) btn.addEventListener('click', () => {
    const next = document.body.classList.contains('dark') ? 'light' : 'dark';
    applyTheme(next);
    localStorage.setItem('theme', next);
  });
  function applyTheme(theme) {
    const dark = theme === 'dark';
    document.body.classList.toggle('dark', dark);
    if (btn) btn.textContent = dark ? '☀️' : '🌙';
  }
})();

// ==== КАРТОЧКИ ====
function renderCards() {
  const grid = document.getElementById('games-grid');
  if (!grid) return;
  grid.innerHTML = '';
  const ids = Object.keys(window.GAMES);
  if (!ids.length) {
    grid.innerHTML = '<div class="game-soon">Игры загружаются…</div>';
    return;
  }
  ids.forEach(id => {
    const game = window.GAMES[id];
    const card = document.createElement('div');
    card.className = 'game-card';
    card.dataset.game = id;
    const best = formatBest(id);
    const icon = game.icon
      ? `<img class="game-card-icon" src="${game.icon}" alt="" loading="lazy">`
      : `<div class="game-card-emoji">${game.emoji || '🎮'}</div>`;
    card.innerHTML = `
      ${icon}
      <div class="game-card-title">${game.name || id}</div>
      <div class="game-card-desc">${game.desc || ''}</div>
      <div class="game-card-best">${best ? `Рекорд: <strong>${best}</strong>` : 'Рекорда пока нет'}</div>
    `;
    card.addEventListener('click', () => openGame(id));
    grid.appendChild(card);
  });
}

// ==== ЗАПУСК ====
let currentGameId = null;
function openGame(id) {
  const game = window.GAMES[id];
  if (!game) return;
  if (game.external) { window.location.href = game.url; return; }
  currentGameId = id;
  document.getElementById('game-title').textContent = game.name || id;
  const best = formatBest(id);
  document.getElementById('game-best').innerHTML = best
    ? `Лучший результат: <strong>${best}</strong>`
    : 'Рекорда пока нет — сыграй и установи!';
  const stage = document.getElementById('game-stage');
  stage.innerHTML = '';
  const onScore = score => {
    if (setBest(id, score)) {
      document.getElementById('game-best').innerHTML = `Лучший результат: <strong>${formatBest(id)}</strong> 🎉`;
      renderCards();
    }
  };
  game.mount(stage, onScore);
  document.getElementById('game-modal').classList.remove('hidden');
}
function closeGame() {
  const g = currentGameId && window.GAMES[currentGameId];
  if (g && typeof g.unmount === 'function') g.unmount();
  currentGameId = null;
  document.getElementById('game-modal').classList.add('hidden');
  renderCards();
}
document.querySelectorAll('[data-close]').forEach(btn => {
  btn.addEventListener('click', () => { if (btn.dataset.close === 'game-modal') closeGame(); });
});
document.getElementById('game-modal').addEventListener('click', e => {
  if (e.target.id === 'game-modal') closeGame();
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeGame(); });

// ==== АВТОПОДХВАТ НОВЫХ ИГР ====
const REPO_API = 'https://api.github.com/repos/Jamai2121/schedule/contents/games';
const RAW = 'https://raw.githubusercontent.com/Jamai2121/schedule/main/games/';
const KNOWN = ['games.js', 'scores.js', 'snake.js', 'g2048.js', 'minesweeper.js', 'tetris.js'];
const CACHE = 'games-hub-v3';
const TTL = 60 * 60 * 1000;
// Резерв на случай недоступного API — карточки всё равно будут
const FALLBACK = [
  { id: 'techno-dream', name: 'Techno_Dream', emoji: '🚀', desc: 'Рогалик. Дроид-уборщик чистит ошибки системы на бесконечном корабле.', url: './techno-dream/' },
  { id: 'CristalCliker', name: 'CristalCliker', emoji: '💎', desc: 'Кликер-идлер: добывай искры, прокачивай магов, ставь рекорды группы.', url: './CristalCliker/', icon: './CristalCliker/assets/icon.png' }
];

function loadScript(src) {
  return new Promise(res => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = () => res(true);
    s.onerror = () => res(false);
    document.body.appendChild(s);
  });
}
async function fetchText(url) {
  try { const r = await fetch(url, { cache: 'no-store' }); return r.ok ? await r.text() : null; }
  catch { return null; }
}
function meta(html, fallback) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const t = (doc.querySelector('title') || {}).textContent || fallback;
  const m = n => (doc.querySelector(`meta[name="${n}"]`) || {}).content || '';
  return {
    name: t.replace(/\s*[·|—-].*$/, '').trim() || fallback,
    emoji: m('game-emoji') || '🎮',
    desc: m('game-desc') || m('description') || ''
  };
}
function applyExternal(g) {
  if (window.GAMES[g.id] && !window.GAMES[g.id].external) return;
  registerGame(g.id, Object.assign({ external: true }, g));
}
async function discover(force) {
  let cached = null;
  try { cached = JSON.parse(localStorage.getItem(CACHE) || 'null'); } catch {}
  if (!force && cached && Date.now() - cached.ts < TTL) {
    cached.scripts.forEach(loadScript);
    cached.folders.forEach(applyExternal);
    return;
  }
  let entries = null;
  try { const r = await fetch(REPO_API); if (r.ok) entries = await r.json(); } catch {}
  if (!Array.isArray(entries)) {
    if (cached) { cached.scripts.forEach(loadScript); cached.folders.forEach(applyExternal); }
    else FALLBACK.forEach(applyExternal);
    return;
  }
  const scripts = [], folders = [];
  for (const e of entries) {
    if (e.type === 'file' && e.name.endsWith('.js') && !KNOWN.includes(e.name)) {
      const text = await fetchText(RAW + e.name);
      if (text && text.includes('registerGame(')) {
        scripts.push('./' + e.name);
        await loadScript('./' + e.name);
      }
    } else if (e.type === 'dir') {
      const html = await fetchText(RAW + e.name + '/index.html');
      if (!html) continue;
      const m = meta(html, e.name);
      const icon = /<link[^>]+rel=["']icon["'][^>]+href=["']([^"']+)["']/i.exec(html);
      const g = {
        id: e.name, name: m.name, emoji: m.emoji, desc: m.desc,
        url: './' + e.name + '/',
        icon: icon ? './' + e.name + '/' + icon[1].replace(/^\.\//, '') : null
      };
      folders.push(g);
      applyExternal(g);
    }
  }
  try { localStorage.setItem(CACHE, JSON.stringify({ ts: Date.now(), scripts, folders })); } catch {}
}

// ==== КНОПКА ОБНОВЛЕНИЯ СПИСКА ====
function refreshButton() {
  const left = document.querySelector('.header-left');
  if (!left || document.getElementById('refresh-games')) return;
  const b = document.createElement('button');
  b.id = 'refresh-games';
  b.className = 'icon-btn';
  b.title = 'Обновить список игр';
  b.textContent = '🔄';
  b.addEventListener('click', async () => {
    b.disabled = true; b.textContent = '⏳';
    try { localStorage.removeItem(CACHE); } catch {}
    await discover(true);
    b.disabled = false; b.textContent = '🔄';
  });
  left.appendChild(b);
}

// ==== СТАРТ ====
window.addEventListener('load', () => {
  renderCards();
  refreshButton();
  FALLBACK.forEach(applyExternal);
  discover(new URLSearchParams(location.search).get('refresh') === '1');
});
