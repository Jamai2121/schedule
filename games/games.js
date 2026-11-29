// ==== РЕЕСТР ИГР ====
window.GAMES = {};

function registerGame(id, config) {
  window.GAMES[id] = config;
  renderCards();
}

// ==== LOCAL STORAGE ====
const STORAGE_KEY = 'games-best-v1';

function getBestAll() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY)) || {};
  } catch {
    return {};
  }
}

function getBest(id) {
  return getBestAll()[id] || null;
}

function setBest(id, value) {
  const all = getBestAll();
  const current = all[id];
  if (!current || value > current.value) {
    all[id] = { value, date: Date.now() };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
    return true;
  }
  return false;
}

function formatBest(id) {
  const best = getBest(id);
  if (!best) return null;
  const game = window.GAMES[id];
  if (game && typeof game.formatBest === 'function') {
    return game.formatBest(best.value);
  }
  return String(best.value);
}

// ==== ТЕМА ====
(function initTheme() {
  const btn = document.getElementById('theme-toggle');
  const saved = localStorage.getItem('theme');
  const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  const initial = saved || (prefersDark ? 'dark' : 'light');
  applyTheme(initial);

  btn.addEventListener('click', () => {
    const next = document.body.classList.contains('dark') ? 'light' : 'dark';
    applyTheme(next);
    localStorage.setItem('theme', next);
  });

  function applyTheme(theme) {
    const isDark = theme === 'dark';
    document.body.classList.toggle('dark', isDark);
    btn.textContent = isDark ? '☀️' : '🌙';
  }
})();

// ==== КАРТОЧКИ ИГР ====
function renderCards() {
  const grid = document.getElementById('games-grid');
  if (!grid) return;
  grid.innerHTML = '';

  const ids = Object.keys(window.GAMES);
  if (ids.length === 0) {
    grid.innerHTML = '<div class="game-soon">Игры загружаются…</div>';
    return;
  }

  ids.forEach(id => {
    const game = window.GAMES[id];
    const card = document.createElement('div');
    card.className = 'game-card';
    card.dataset.game = id;

    const best = formatBest(id);
    const bestBlock = game.external
      ? ''
      : `<div class="game-card-best">${best ? `Рекорд: <strong>${best}</strong>` : 'Рекорда пока нет'}</div>`;

    card.innerHTML = `
      <div class="game-card-emoji">${game.emoji || '🎮'}</div>
      <div class="game-card-title">${game.name || id}</div>
      <div class="game-card-desc">${game.desc || ''}</div>
      ${bestBlock}
    `;

    card.addEventListener('click', () => openGame(id));
    grid.appendChild(card);
  });
}

// ==== МОДАЛКА ИГРЫ ====
let currentGameId = null;

function openGame(id) {
  const game = window.GAMES[id];
  if (!game) return;

  // Внешняя игра — открываем отдельной страницей
  if (game.external) {
    window.location.href = game.url;
    return;
  }

  currentGameId = id;
  document.getElementById('game-title').textContent = game.name || id;

  const best = formatBest(id);
  document.getElementById('game-best').innerHTML = best
    ? `Лучший результат: <strong>${best}</strong>`
    : 'Рекорда пока нет — сыграй и установи!';

  const stage = document.getElementById('game-stage');
  stage.innerHTML = '';

  const onScore = (score) => {
    const isNew = setBest(id, score);
    if (isNew) {
      const newBest = formatBest(id);
      document.getElementById('game-best').innerHTML = `Лучший результат: <strong>${newBest}</strong> 🎉`;
      renderCards();
    }
  };

  game.mount(stage, onScore);
  document.getElementById('game-modal').classList.remove('hidden');
}

function closeGame() {
  if (currentGameId && window.GAMES[currentGameId]) {
    const g = window.GAMES[currentGameId];
    if (typeof g.unmount === 'function') g.unmount();
  }
  currentGameId = null;
  document.getElementById('game-modal').classList.add('hidden');
  renderCards();
}

// ==== ЗАКРЫТИЕ МОДАЛОК ====
document.querySelectorAll('[data-close]').forEach(btn => {
  btn.addEventListener('click', () => {
    if (btn.dataset.close === 'game-modal') closeGame();
  });
});

document.getElementById('game-modal').addEventListener('click', e => {
  if (e.target.id === 'game-modal') closeGame();
});

document.addEventListener('keydown', e => {
  if (e.key === 'Escape') closeGame();
});

// ==== АВТОПОДКЛЮЧЕНИЕ НОВЫХ ИГР ====
// Новые игры подключаются сами: папка games/<имя>/index.html → карточка-переход,
// новый файл games/<имя>.js с registerGame(...) → скрипт игры. Править хаб больше не нужно.
const REPO_API = 'https://api.github.com/repos/Jamai2121/schedule/contents/games';
const RAW_BASE = 'https://raw.githubusercontent.com/Jamai2121/schedule/main/games/';
const KNOWN_SCRIPTS = ['games.js', 'scores.js', 'snake.js', 'g2048.js', 'minesweeper.js', 'tetris.js'];
const DISCOVER_KEY = 'games-discover-v1';
const DISCOVER_TTL = 60 * 60 * 1000;

function loadScript(src) {
  return new Promise(resolve => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = () => resolve(true);
    s.onerror = () => resolve(false);
    document.body.appendChild(s);
  });
}

async function fetchText(url) {
  try {
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  }
}

function parseGameMeta(html, fallbackName) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const title = (doc.querySelector('title') || {}).textContent || fallbackName;
  const emoji = (doc.querySelector('meta[name="game-emoji"]') || {}).content || '🎮';
  const desc = (doc.querySelector('meta[name="game-desc"]') || {}).content
    || (doc.querySelector('meta[name="description"]') || {}).content
    || '';
  return { title: title.replace(/\s*·.*$/, '').trim() || fallbackName, emoji, desc };
}

async function discoverGames() {
  const force = new URLSearchParams(location.search).get('refresh') === '1';
  let cached = null;
  try { cached = JSON.parse(localStorage.getItem(DISCOVER_KEY) || 'null'); } catch {}
  if (!force && cached && Date.now() - cached.ts < DISCOVER_TTL) {
    cached.scripts.forEach(src => loadScript(src));
    cached.folders.forEach(g => {
      if (!window.GAMES[g.id]) registerGame(g.id, { name: g.title, emoji: g.emoji, desc: g.desc, external: true, url: g.url });
    });
    return;
  }

  let entries = null;
  try {
    const res = await fetch(REPO_API);
    if (res.ok) entries = await res.json();
  } catch {}
  if (!Array.isArray(entries)) {
    if (cached) {
      cached.scripts.forEach(src => loadScript(src));
      cached.folders.forEach(g => {
        if (!window.GAMES[g.id]) registerGame(g.id, { name: g.title, emoji: g.emoji, desc: g.desc, external: true, url: g.url });
      });
    }
    return;
  }

  const scripts = [];
  const folders = [];
  for (const e of entries) {
    if (e.type === 'file' && e.name.endsWith('.js') && !KNOWN_SCRIPTS.includes(e.name)) {
      const text = await fetchText(RAW_BASE + e.name);
      if (text && text.includes('registerGame(')) {
        scripts.push('./' + e.name);
        await loadScript('./' + e.name);
      }
    } else if (e.type === 'dir') {
      const html = await fetchText(RAW_BASE + e.name + '/index.html');
      if (!html) continue;
      const meta = parseGameMeta(html, e.name);
      folders.push({ id: e.name, title: meta.title, emoji: meta.emoji, desc: meta.desc, url: './' + e.name + '/' });
      if (!window.GAMES[e.name]) {
        registerGame(e.name, { name: meta.title, emoji: meta.emoji, desc: meta.desc, external: true, url: './' + e.name + '/' });
      }
    }
  }
  try { localStorage.setItem(DISCOVER_KEY, JSON.stringify({ ts: Date.now(), scripts, folders })); } catch {}
}

// ==== СТАРТ ====
window.addEventListener('load', () => {
  renderCards();

  // Фоллбэк: известная внешняя игра, если автопоиск недоступен (офлайн/лимит API)
  if (!window.GAMES['techno-dream']) {
    registerGame('techno-dream', {
      name: 'Techno_Dream',
      emoji: '🚀',
      desc: 'Рогалик. Дроид-уборщик чистит ошибки системы на бесконечном корабле.',
      external: true,
      url: './techno-dream/',
    });
  }

  discoverGames();
});
