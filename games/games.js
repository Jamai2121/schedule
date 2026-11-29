// ==== ХАБ ИГР: АВТООБНАРУЖЕНИЕ ЧЕРЕЗ МАНИФЕСТЫ ====
window.GAMES = {};
let GAME_CARDS_RENDERED = false;

const REPO_API = 'https://api.github.com/repos/Jamai2121/schedule/contents/games';
const RAW_BASE = 'https://raw.githubusercontent.com/Jamai2121/schedule/main/games/';
const CACHE_KEY = 'games-hub-cache-v2';
const CACHE_TTL = 60 * 60 * 1000; // 1 час

// ==== ВСТРОЕННЫЕ ИГРЫ (регистрация через registerGame) ====
function registerGame(id, config) {
  window.GAMES[id] = { ...config, builtin: true };
  if (GAME_CARDS_RENDERED) renderCards();
}

// ==== LOCALSTORAGE ДЛЯ ВСТРОЕННЫХ ИГР ====
const STORAGE_KEY = 'games-best-v1';
function getBestAll() {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY)) || {}; } catch { return {}; }
}
function getBest(id) { return getBestAll()[id] || null; }
function setBest(id, value) {
  const all = getBestAll();
  const current = all[id];
  const lower = window.GAMES[id]?.score?.type === 'lower-better';
  if (!current || (lower ? value < current.value : value > current.value)) {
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
  if (game?.formatBest) return game.formatBest(best.value);
  if (game?.score?.format) return game.score.format.replace('{n}', best.value.toLocaleString('ru-RU'));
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

// ==== СЕТЬ ====
async function fetchJSON(url) {
  try {
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) return null;
    return await res.json();
  } catch { return null; }
}

// ==== АВТООБНАРУЖЕНИЕ ИГР ====
async function discoverGames(forceRefresh = false) {
  // 1. Пробуем кэш
  let cached = null;
  try { cached = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null'); } catch {}
  if (!forceRefresh && cached && Date.now() - cached.ts < CACHE_TTL) {
    applyDiscovered(cached.games);
    return;
  }

  // 2. Тянем список папок с GitHub
  const entries = await fetchJSON(REPO_API);
  if (!Array.isArray(entries)) {
    if (cached) applyDiscovered(cached.games);
    return;
  }

  // 3. Для каждой папки пробуем загрузить manifest.json
  const games = [];
  for (const e of entries) {
    if (e.type !== 'dir') continue;
    const manifest = await fetchJSON(RAW_BASE + e.name + '/manifest.json');
    if (!manifest || !manifest.id || !manifest.name) continue;
    games.push({
      id: manifest.id,
      name: manifest.name,
      description: manifest.description || '',
      icon: manifest.icon ? `./${e.name}/${manifest.icon}` : null,
      url: `./${e.name}/${manifest.entry || 'index.html'}`,
      score: manifest.score || { type: 'higher-better' },
      external: true
    });
  }

  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ ts: Date.now(), games }));
  } catch {}

  applyDiscovered(games);
}

function applyDiscovered(games) {
  games.forEach(g => {
    if (!window.GAMES[g.id]) {
      window.GAMES[g.id] = g;
    } else {
      // Обновляем метаданные, сохраняя встроенные свойства
      Object.assign(window.GAMES[g.id], g);
    }
  });
  GAME_CARDS_RENDERED = true;
  renderCards();
}

// ==== РЕНДЕР КАРТОЧЕК ====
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
    const iconHtml = game.icon
      ? `<img src="${game.icon}" alt="" class="game-card-icon">`
      : `<div class="game-card-emoji">${game.emoji || '🎮'}</div>`;
    const bestBlock = `<div class="game-card-best">${best ? `Рекорд: <strong>${best}</strong>` : 'Рекорда пока нет'}</div>`;

    card.innerHTML = `
      ${iconHtml}
      <div class="game-card-title">${game.name || id}</div>
      <div class="game-card-desc">${game.desc || game.description || ''}</div>
      ${bestBlock}
    `;
    card.addEventListener('click', () => openGame(id));
    grid.appendChild(card);
  });
}

// ==== ОТКРЫТИЕ ИГРЫ ====
let currentGameId = null;
function openGame(id) {
  const game = window.GAMES[id];
  if (!game) return;
  // Все игры открываются отдельной страницей
  if (game.url) {
    window.location.href = game.url;
    return;
  }
  // Legacy: встроенные игры через модалку (для обратной совместимости)
  if (game.mount) {
    currentGameId = id;
    document.getElementById('game-title').textContent = game.name || id;
    const best = formatBest(id);
    document.getElementById('game-best').innerHTML = best ? `Лучший результат: <strong>${best}</strong>` : 'Рекорда пока нет — сыграй и установи!';
    const stage = document.getElementById('game-stage');
    stage.innerHTML = '';
    const onScore = (score) => {
      const isNew = setBest(id, score);
      if (isNew) {
        document.getElementById('game-best').innerHTML = `Лучший результат: <strong>${formatBest(id)}</strong> 🎉`;
        renderCards();
        if (window.GameScores) window.GameScores.submit(id, score);
      }
    };
    game.mount(stage, onScore);
    document.getElementById('game-modal').classList.remove('hidden');
  }
}

function closeGame() {
  if (currentGameId && window.GAMES[currentGameId]?.unmount) {
    window.GAMES[currentGameId].unmount();
  }
  currentGameId = null;
  document.getElementById('game-modal').classList.add('hidden');
  renderCards();
}

document.querySelectorAll('[data-close]').forEach(btn => {
  btn.addEventListener('click', () => {
    if (btn.dataset.close === 'game-modal') closeGame();
  });
});
document.getElementById('game-modal').addEventListener('click', e => {
  if (e.target.id === 'game-modal') closeGame();
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeGame(); });

// ==== КНОПКА ОБНОВЛЕНИЯ ====
function createRefreshButton() {
  const header = document.querySelector('header');
  if (!header || document.getElementById('refresh-games')) return;
  const btn = document.createElement('button');
  btn.id = 'refresh-games';
  btn.className = 'icon-btn';
  btn.title = 'Обновить список игр';
  btn.textContent = '🔄';
  btn.addEventListener('click', async () => {
    btn.disabled = true;
    btn.textContent = '⏳';
    try { localStorage.removeItem(CACHE_KEY); } catch {}
    await discoverGames(true);
    btn.disabled = false;
    btn.textContent = '🔄';
  });
  const left = header.querySelector('.header-left');
  if (left) left.appendChild(btn);
}

// ==== СТАРТ ====
window.addEventListener('load', () => {
  renderCards();
  createRefreshButton();
  const forceRefresh = new URLSearchParams(location.search).get('refresh') === '1';
  discoverGames(forceRefresh);
});
