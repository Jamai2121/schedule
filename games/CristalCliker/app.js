/* ============================================================
CristalCliker — кликер-идлер для раздела games/ (АМ-261)
Чистый JS, без зависимостей. Всё состояние — в localStorage.
   ============================================================ */
'use strict';

const GAME_ID = 'CristalCliker'; // === имя папки игры ===

// ==== ИНТЕГРАЦИЯ С СИСТЕМОЙ РЕКОРДОВ ====
(function connectScores() {
  const script = document.createElement('script');
  script.src = '../scores.js';
  script.type = 'module';
  document.head.appendChild(script);
})();

function pushScoreToLeaderboard(score) {
  if (window.GameScores && typeof window.GameScores.submit === 'function') {
    window.GameScores.submit('cristal-clicker', score);
  } else {
    (window.__pendingScores = window.__pendingScores || []).push({ game: 'cristal-clicker', score });
  }
}
window.addEventListener('scores-ready', () => {
  (window.__pendingScores || []).forEach(p => window.GameScores.submit(p.game, p.score));
  window.__pendingScores = [];
});

(function () {

  /* ---------- ключи хранилища (только свой префикс) ---------- */
  const K = {
    save:    'game_' + GAME_ID + '_save',
    best:    'game_' + GAME_ID + '_best',
    history: 'game_' + GAME_ID + '_history',
    theme:   'game_' + GAME_ID + '_theme'
  };

  /* Если положил свои PNG вместо SVG-заглушек — поменяй на 'png'.
     Имена файлов должны совпадать с id улучшений (assets/mage.png и т.д.) */
  const ART_EXT = 'svg';

  const CRIT = 7;             // множитель крита
  const STAFF_CLICKS = 30;    // кликов до разгона магов
  const STAFF_DUR = 8;        // секунд разгона
  const VAULT_PERIOD = 30;    // период копилки
  const HIST_EVERY = 600;     // раз в 10 мин пишем запись в history
  const SUF = ['', 'K', 'M', 'B', 'T', 'Qa', 'Qi', 'Sx', 'Sp', 'Oc', 'No', 'Dc', 'Ud', 'Dd'];

  /* ---------- 20 улучшений (баланс — по образцу Cookie Clicker) ---------- */
  const UPGRADES = [
    { id: 'facet', name: 'Огранка', tag: 'клик', base: 15, growth: 1.15, max: 100, unlock: 0,
      info: function (l) { return '+1 к силе клика за уровень. Сейчас база: ' + (1 + l) + ' искр.'; } },
    { id: 'mage', name: 'Маг', tag: 'авто', base: 300, growth: 1.15, max: 9999, unlock: 200,
      info: function (l) { return 'Магов: ' + l + '. Каждый кликает 0,5 раза/с силой твоего клика (без комбо и Эха).'; } },
    { id: 'staff', name: 'Посох', tag: 'буст', base: 1500, growth: 1.25, max: 40, unlock: 1000,
      info: function (l) { return l === 0
        ? 'Каждые 30 кликов разгоняет магов на 8 с, потом откат 30 с. Нечётный ур. — +0,5x к разгону, чётный — −1,5 с отката.'
        : 'Разгон x' + (2 + 0.5 * Math.ceil(l / 2)).toFixed(1) + ' на 8 с, откат ' + Math.max(5, 30 - 1.5 * Math.floor(l / 2)).toFixed(1) + ' с. Дальше: ' + (l % 2 === 0 ? '+0,5x к разгону' : '−1,5 с отката') + '.'; } },
    { id: 'cluster', name: 'Друза', tag: 'пассив', base: 8000, growth: 1.16, max: 9999, unlock: 5000,
      info: function (l) { return '+25 искр/с за уровень, не зависит от кликов. Сейчас база: ' + fmt(25 * l) + '/с.'; } },
    { id: 'pulse', name: 'Пульс', tag: 'комбо', base: 20000, growth: 1.31, max: 25, unlock: 12000,
      info: function (l) { return 'Быстрые клики копят комбо до x' + (1 + 0.12 * l).toFixed(2) + '. Пауза 1,2 с — комбо тает.'; } },
    { id: 'resonance', name: 'Резонанс', tag: 'множитель', base: 50000, growth: 1.31, max: 50, unlock: 30000,
      info: function (l) { return '+15% ко всей добыче за уровень. Сейчас: x' + (1 + 0.15 * l).toFixed(2) + '.'; } },
    { id: 'crack', name: 'Трещина', tag: 'крит', base: 130000, growth: 1.31, max: 25, unlock: 80000,
      info: function (l) { return 'Шанс крита x7 для твоих кликов: ' + Math.min(50, 2 * l) + '%.'; } },
    { id: 'chamber', name: 'Эхо-камера', tag: 'офлайн', base: 320000, growth: 1.33, max: 20, unlock: 200000,
      info: function (l) { return 'Пока игра закрыта: ' + Math.round((0.10 + 0.045 * l) * 100) + '% добычи, лимит ' + (1 + l) + ' ч.'; } },
    { id: 'mantra', name: 'Мантра', tag: 'скорость', base: 800000, growth: 1.28, max: 50, unlock: 500000,
      info: function (l) { return '+12% к скорости кликов магов за уровень. Сейчас: x' + (1 + 0.12 * l).toFixed(2) + '.'; } },
    { id: 'luck', name: 'Искра удачи', tag: 'событие', base: 3200000, growth: 1.35, max: 20, unlock: 2000000,
      info: function (l) { return 'Золотая искра каждые ~' + Math.max(25, 120 - 5 * l) + ' с: x7 добыча, клад искр или x3 надолго. Щедрость x' + (1 + 0.2 * l).toFixed(1) + '.'; } },
    { id: 'echo', name: 'Эхо кристалла', tag: 'клик', base: 10000000, growth: 1.33, max: 25, unlock: 6000000,
      info: function (l) { return 'Клик добавляет +' + (0.8 * l).toFixed(1) + '% от текущей добычи в секунду.'; } },
    { id: 'guild', name: 'Гильдия', tag: 'скидка', base: 26000000, growth: 1.38, max: 25, unlock: 16000000,
      info: function (l) { return '−2% к цене всех улучшений за уровень. Сейчас цены x' + Math.pow(0.98, l).toFixed(2) + '.'; } },
    { id: 'vault', name: 'Копилка', tag: 'процент', base: 80000000, growth: 1.35, max: 20, unlock: 50000000,
      info: function (l) { return 'Каждые 30 с: +' + (0.2 * l).toFixed(1) + '% от банка, но не больше 2 минут добычи.'; } },
    { id: 'golem', name: 'Голем', tag: 'автоклик', base: 260000000, growth: 1.33, max: 20, unlock: 160000000,
      info: function (l) { return (0.12 * l).toFixed(2) + ' автоклика/с. Без крита и комбо, но с Эхом и зарядом посоха.'; } },
    { id: 'synergy', name: 'Созвездие', tag: 'синергия', base: 1000000000, growth: 1.43, max: 20, unlock: 600000000,
      info: function (l) { return '+0,2% ко всей добыче за каждый уровень других улучшений (в зачёте до 250). Сейчас: x' + (1 + 0.002 * l * Math.min(250, totalLevels() - l)).toFixed(2) + '.'; } },
    { id: 'chrono', name: 'Хронокристалл', tag: 'активное', base: 3200000000, growth: 1.38, max: 20, unlock: 2000000000,
      info: function (l) { return 'Кнопка «Ускорить»: x' + (3 + 0.25 * l).toFixed(2) + ' ко всей добыче на 15 с, откат ' + Math.max(90, 300 - 12 * l) + ' с.'; } },
    { id: 'devourer', name: 'Пожиратель', tag: 'риск', base: 10000000000, growth: 1.38, max: 15, unlock: 6000000000,
      info: function (l) { return 'Слизень съедает 10% добычи и копит. Клик по нему вернёт x' + (1.5 + 0.15 * l).toFixed(2) + '. Вместимость: ' + 60 * (1 + l) + ' с добычи.'; } },
    { id: 'clarity', name: 'Ясность', tag: 'крит', base: 32000000000, growth: 1.33, max: 20, unlock: 20000000000,
      info: function (l) { return 'Маги тоже критуют x7. Шанс: ' + Math.min(20, l) + '%.'; } },
    { id: 'geyser', name: 'Гейзер', tag: 'залп', base: 100000000000, growth: 1.38, max: 15, unlock: 60000000000,
      info: function (l) { return 'Каждые ' + Math.max(25, 60 - 2 * l) + ' с выброс: ' + (8 + 2 * l) + ' секунд добычи сразу.'; } },
    { id: 'heart', name: 'Сердце кристалла', tag: 'финал', base: 320000000000, growth: 2.0, max: 10, unlock: 200000000000,
      info: function (l) { return 'x2 ко всей добыче за уровень. Сейчас: x' + fmt(Math.pow(2, l)) + '.'; } }
  ];
  const UMAP = {};
  UPGRADES.forEach(function (u) { UMAP[u.id] = u; });

  /* ---------- состояние ---------- */
  function DEF() {
    const lv = {};
    UPGRADES.forEach(function (u) { lv[u.id] = 0; });
    return {
      v: 1, sparks: 0, life: 0, clicks: 0, autoClicks: 0, time: 0, session: 0, bestSps: 0,
      lv: lv, notified: {}, sound: true,
      combo: 1, comboT: 0,
      staffCharge: 0, staffT: 0, staffCd: 0,
      chronoT: 0, chronoCd: 0,
      frenzyMult: 1, frenzyT: 0,
      luckT: 60, vaultT: 0, geyserT: 0,
      devStore: 0, golemAcc: 0,
      lastSeen: Date.now(), paused: false
    };
  }
  let S = DEF();
  let D = {};
  let BEST = { score: 0, timestamp: 0, uid: 'guest', game: GAME_ID, meta: {} };

  /* ---------- утилиты ---------- */
  const $ = function (id) { return document.getElementById(id); };
  function setText(el, s) { if (el && el.textContent !== s) el.textContent = s; }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function num(v, d) { return (typeof v === 'number' && isFinite(v)) ? v : d; }

  function fmt(n) {
    if (!isFinite(n)) return '∞';
    if (n < 0) return '-' + fmt(-n);
    if (n < 1000) return n < 10 ? String(Math.round(n * 10) / 10).replace('.', ',') : String(Math.floor(n));
    const t = Math.floor(Math.log10(n) / 3);
    if (t >= SUF.length) return n.toExponential(2).replace('e+', 'e');
    const v = n / Math.pow(1000, t);
    const s = v < 10 ? v.toFixed(2) : (v < 100 ? v.toFixed(1) : String(Math.floor(v)));
    return s.replace('.', ',') + ' ' + SUF[t];
  }
  function fmtFull(n) {
    if (!isFinite(n)) return '∞';
    if (n < 1e9) return String(Math.floor(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
    return fmt(n);
  }
  function fmtTime(sec) {
    sec = Math.max(0, Math.floor(sec));
    const d = Math.floor(sec / 86400), h = Math.floor(sec % 86400 / 3600), m = Math.floor(sec % 3600 / 60), s = sec % 60;
    if (d) return d + ' д ' + h + ' ч';
    if (h) return h + ' ч ' + m + ' мин';
    if (m) return m + ' мин ' + s + ' с';
    return s + ' с';
  }
  function totalLevels() { let t = 0; for (let i = 0; i < UPGRADES.length; i++) t += S.lv[UPGRADES[i].id] || 0; return t; }

  /* ---------- DOM ---------- */
  const stage = $('stage'), crystal = $('crystal'), crystalArt = $('crystalArt'), glow = $('glow');
  const crystalZone = $('crystalZone');
  const shopToggle = $('shopToggle');
  const shop = document.querySelector('.shop');
  const tiles = $('tiles'), toasts = $('toasts'), effects = $('effects'), hint = $('hint');
  const stBank = $('stBank'), stLife = $('stLife'), stBest = $('stBest'), stSps = $('stSps'),
        stClick = $('stClick'), stClicks = $('stClicks');
  const comboLabel = $('comboLabel'), comboFill = $('comboFill');
  const btnChrono = $('btnChrono'), devourerEl = $('devourer'), devAmount = $('devAmount');
  const modalVeil = $('modalVeil'), modalTitle = $('modalTitle'), modalBody = $('modalBody'), modalActions = $('modalActions');
  const pauseOverlay = $('pauseOverlay'), saveState = $('saveState');

  /* ---------- звук: кристаллы + мистический эмбиент ---------- */
  let gestured = false;
  const Sound = (function () {
    let ctx = null, master = null, send = null, noiseBuf = null;
    let amb = null, ambTimer = 0;
    const last = {};

    function ready() {
      if (!gestured || !S.sound) return null;
      if (!ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        ctx = new AC();
        master = ctx.createGain();
        master.gain.value = 0.5;
        master.connect(ctx.destination);
        // «каменный зал»: пара дилеев с обратной связью вместо тяжёлого реверба
        send = ctx.createGain(); send.gain.value = 1;
        const d1 = ctx.createDelay(0.5); d1.delayTime.value = 0.115;
        const d2 = ctx.createDelay(0.5); d2.delayTime.value = 0.187;
        const fb = ctx.createGain(); fb.gain.value = 0.34;
        const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2800;
        const wet = ctx.createGain(); wet.gain.value = 0.5;
        send.connect(d1); send.connect(d2);
        d1.connect(lp); d2.connect(lp);
        lp.connect(fb); fb.connect(d1);
        lp.connect(wet); wet.connect(master);
      }
      if (ctx.state === 'suspended') { const p = ctx.resume(); if (p && p.catch) p.catch(function () {}); }
      return ctx;
    }
    function gate(k, ms) {
      const now = performance.now();
      if (last[k] && now - last[k] < ms) return false;
      last[k] = now; return true;
    }
    function noiseSrc(c) {
      if (!noiseBuf) {
        noiseBuf = c.createBuffer(1, Math.floor(c.sampleRate * 2), c.sampleRate);
        const d = noiseBuf.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      }
      const s = c.createBufferSource(); s.buffer = noiseBuf; return s;
    }
    // удар по стеклу: негармонические партиалы + короткий «тик»
    function bell(f, dur, vol, wet, delay, bright) {
      const c = ready(); if (!c) return;
      const t0 = c.currentTime + (delay || 0);
      const bus = c.createGain(); bus.gain.value = 1;
      bus.connect(master);
      if (wet) { const s = c.createGain(); s.gain.value = wet; bus.connect(s); s.connect(send); }
      const ratios = bright ? [1, 2.02, 2.78, 4.12, 5.43] : [1, 2.02, 2.78, 4.12];
      const gains = bright ? [1, .55, .34, .18, .09] : [1, .45, .24, .1];
      for (let i = 0; i < ratios.length; i++) {
        const o = c.createOscillator(), g = c.createGain();
        o.type = 'sine';
        o.frequency.setValueAtTime(f * ratios[i], t0);
        o.detune.setValueAtTime(Math.random() * 14 - 7, t0);
        const life = Math.max(0.05, dur * (1 - i * 0.16));
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol * gains[i]), t0 + 0.004);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + life);
        o.connect(g); g.connect(bus);
        o.start(t0); o.stop(t0 + dur + 0.05);
      }
      const n = noiseSrc(c), hp = c.createBiquadFilter(), ng = c.createGain();
      hp.type = 'highpass'; hp.frequency.value = 3800;
      ng.gain.setValueAtTime(Math.max(0.0002, vol * 0.5), t0);
      ng.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.03);
      n.connect(hp); hp.connect(ng); ng.connect(bus);
      n.start(t0); n.stop(t0 + 0.05);
    }
    function sweep(f1, f2, dur, vol, type, wet, delay) {
      const c = ready(); if (!c) return;
      const t0 = c.currentTime + (delay || 0);
      const o = c.createOscillator(), g = c.createGain();
      o.type = type || 'sine';
      o.frequency.setValueAtTime(Math.max(20, f1), t0);
      o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t0 + dur);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g); g.connect(master);
      if (wet) { const s = c.createGain(); s.gain.value = wet; g.connect(s); s.connect(send); }
      o.start(t0); o.stop(t0 + dur + 0.03);
    }
    function hiss(dur, vol, freq, q, type, delay) {
      const c = ready(); if (!c) return;
      const t0 = c.currentTime + (delay || 0);
      const n = noiseSrc(c), bp = c.createBiquadFilter(), g = c.createGain();
      bp.type = type || 'bandpass'; bp.frequency.value = freq; bp.Q.value = q || 1;
      g.gain.setValueAtTime(Math.max(0.0002, vol), t0);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      n.connect(bp); bp.connect(g); g.connect(master);
      n.start(t0); n.stop(t0 + dur + 0.02);
    }
    // фоновый гул: минорный аккорд + ветер + редкие капли-колокольчики
    function ambient(on) {
      if (on) {
        const c = ready(); if (!c) return;
        if (!amb) {
          const g = c.createGain(); g.gain.value = 0.0001;
          const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 620; lp.Q.value = 3;
          lp.connect(g); g.connect(master);
          const s = c.createGain(); s.gain.value = 0.5; g.connect(s); s.connect(send);
          const nodes = [];
          [110, 164.81, 220, 329.63].forEach(function (f, i) {
            const o = c.createOscillator(), og = c.createGain();
            o.type = i % 2 ? 'triangle' : 'sine';
            o.frequency.value = f;
            o.detune.value = (i - 1.5) * 6;
            og.gain.value = [0.5, 0.28, 0.2, 0.1][i];
            o.connect(og); og.connect(lp); o.start();
            nodes.push(o);
          });
          const lfo = c.createOscillator(), lg = c.createGain();
          lfo.frequency.value = 0.045; lg.gain.value = 240;
          lfo.connect(lg); lg.connect(lp.frequency); lfo.start(); nodes.push(lfo);
          const wn = noiseSrc(c); wn.loop = true;
          const wf = c.createBiquadFilter(); wf.type = 'bandpass'; wf.frequency.value = 420; wf.Q.value = 0.8;
          const wg = c.createGain(); wg.gain.value = 0.05;
          wn.connect(wf); wf.connect(wg); wg.connect(g); wn.start(); nodes.push(wn);
          const wl = c.createOscillator(), wlg = c.createGain();
          wl.frequency.value = 0.07; wlg.gain.value = 0.03;
          wl.connect(wlg); wlg.connect(wg.gain); wl.start(); nodes.push(wl);
          amb = { g: g, nodes: nodes };
          scheduleDrip();
        }
        amb.g.gain.cancelScheduledValues(c.currentTime);
        amb.g.gain.setValueAtTime(Math.max(0.0001, amb.g.gain.value), c.currentTime);
        amb.g.gain.exponentialRampToValueAtTime(0.075, c.currentTime + 2.5);
      } else if (amb && ctx) {
        amb.g.gain.cancelScheduledValues(ctx.currentTime);
        amb.g.gain.setValueAtTime(Math.max(0.0001, amb.g.gain.value), ctx.currentTime);
        amb.g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.6);
      }
    }
    function scheduleDrip() {
      clearTimeout(ambTimer);
      ambTimer = setTimeout(function () {
        if (gestured && S.sound && !S.paused && amb) {
          const scale = [523.25, 587.33, 698.46, 783.99, 1046.5];
          bell(scale[Math.floor(Math.random() * scale.length)], 2.4, 0.035, 0.9, 0, true);
        }
        scheduleDrip();
      }, 7000 + Math.random() * 9000);
    }

    return {
      unlock: function () { ready(); },
      ambient: ambient,
      click: function (combo, crit) {
        if (!gate('click', 26)) return;
        const base = 880 * Math.pow(2, Math.min(1.2, (combo - 1) * 0.16));
        const f = base * (0.98 + Math.random() * 0.05);
        bell(f, crit ? 0.9 : 0.42, crit ? 0.16 : 0.1, crit ? 0.7 : 0.35, 0, true);
        if (crit) {
          bell(f * 1.5, 1.1, 0.1, 0.8, 0.03, true);
          bell(f * 2, 0.8, 0.06, 0.9, 0.06, true);
          hiss(0.35, 0.03, 6500, 0.9, 'highpass', 0.01);
        }
      },
      mage: function () { if (!gate('mage', 190)) return; bell(1320 * (0.97 + Math.random() * 0.08), 0.3, 0.028, 0.5, 0, false); },
      upgrade: function () { bell(784, 0.35, 0.075, 0.45); bell(1175, 0.45, 0.06, 0.6, 0.07, true); },
      fresh: function () { [523.25, 698.46, 880, 1046.5, 1396.9].forEach(function (f, i) { bell(f, 0.9, 0.07, 0.75, i * 0.075, true); }); },
      deny: function () { if (!gate('deny', 130)) return; sweep(180, 70, 0.16, 0.05, 'sine', 0); hiss(0.1, 0.03, 300, 1, 'lowpass'); },
      boost: function () { sweep(320, 1500, 0.4, 0.05, 'triangle', 0.6); hiss(0.4, 0.035, 2600, 0.8); bell(1046.5, 0.7, 0.05, 0.8, 0.12, true); },
      warp: function () { sweep(140, 900, 0.6, 0.06, 'sine', 0.7); hiss(0.6, 0.04, 900, 0.7); bell(392, 1.2, 0.05, 0.9, 0.1, false); },
      golden: function () { [783.99, 987.77, 1174.7, 1567.98, 2093].forEach(function (f, i) { bell(f, 0.8, 0.07, 0.85, i * 0.055, true); }); },
      spawn: function () { bell(2093, 0.7, 0.045, 0.9, 0, true); bell(2637, 0.5, 0.025, 0.9, 0.09, true); },
      pop: function () { hiss(0.22, 0.06, 500, 0.9); sweep(300, 90, 0.22, 0.05, 'sine', 0.2); bell(659.25, 0.6, 0.05, 0.7, 0.05, true); },
      geyser: function () { hiss(0.55, 0.05, 1200, 0.6); sweep(110, 620, 0.5, 0.05, 'sine', 0.6); bell(523.25, 1.0, 0.06, 0.85, 0.06, true); bell(1046.5, 0.8, 0.04, 0.9, 0.14, true); },
      unlockTile: function () { bell(1318.5, 0.4, 0.04, 0.7, 0, true); bell(1760, 0.35, 0.028, 0.8, 0.08, true); }
    };
  })();

  /* ---------- частицы / всплывающие цифры ---------- */
  const FX = (function () {
    const cv = $('fx'), ctx = cv.getContext('2d');
    let W = 0, H = 0;
    const parts = [], pops = [], rings = [];
    const reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    function resize() {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      W = window.innerWidth; H = window.innerHeight;
      cv.width = Math.floor(W * dpr); cv.height = Math.floor(H * dpr);
      cv.style.width = W + 'px'; cv.style.height = H + 'px';
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    function burst(x, y, n, crit, soft) {
      if (parts.length > 520) return;
      if (reduce) n = Math.min(n, 2);
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2;
        const sp = (soft ? 60 : 130) + Math.random() * (crit ? 340 : 220);
        parts.push({
          x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 40,
          life: 0, max: 0.45 + Math.random() * (crit ? 0.8 : 0.5),
          r: (soft ? 1.2 : 1.8) + Math.random() * (crit ? 3.2 : 2),
          c: crit ? '255,214,102' : (soft ? '167,139,250' : '34,211,238')
        });
      }
    }
    function pop(x, y, text, crit, color) {
      if (pops.length > 36) pops.shift();
      pops.push({ x: x + (Math.random() * 28 - 14), y: y - 8, t: 0, max: crit ? 1.2 : 0.9,
        text: text, size: crit ? 30 : 20, c: color || (crit ? '#fff3b0' : '#ffd447') });
    }
    function ring(x, y, color) { if (!reduce) rings.push({ x: x, y: y, t: 0, max: 0.7, c: color || '34,211,238' }); }
    function update(dt) {
      for (let i = parts.length - 1; i >= 0; i--) {
        const p = parts[i]; p.life += dt;
        if (p.life >= p.max) { parts.splice(i, 1); continue; }
        p.vy += 420 * dt; p.vx *= (1 - 1.2 * dt); p.vy *= (1 - 0.4 * dt);
        p.x += p.vx * dt; p.y += p.vy * dt;
      }
      for (let i = pops.length - 1; i >= 0; i--) { const p = pops[i]; p.t += dt; p.y -= 44 * dt; if (p.t >= p.max) pops.splice(i, 1); }
      for (let i = rings.length - 1; i >= 0; i--) { const r = rings[i]; r.t += dt; if (r.t >= r.max) rings.splice(i, 1); }
    }
    function draw() {
      ctx.clearRect(0, 0, W, H);
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < parts.length; i++) {
        const p = parts[i], k = 1 - p.life / p.max, r = p.r * k + 0.4;
        ctx.fillStyle = 'rgba(' + p.c + ',' + (0.85 * k).toFixed(3) + ')';
        ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 6.2832); ctx.fill();
        ctx.fillStyle = 'rgba(' + p.c + ',' + (0.15 * k).toFixed(3) + ')';
        ctx.beginPath(); ctx.arc(p.x, p.y, r * 3, 0, 6.2832); ctx.fill();
      }
      for (let i = 0; i < rings.length; i++) {
        const r = rings[i], k = r.t / r.max;
        ctx.strokeStyle = 'rgba(' + r.c + ',' + (0.5 * (1 - k)).toFixed(3) + ')';
        ctx.lineWidth = 3 * (1 - k) + 0.5;
        ctx.beginPath(); ctx.arc(r.x, r.y, 30 + k * 170, 0, 6.2832); ctx.stroke();
      }
      ctx.globalCompositeOperation = 'source-over';
      ctx.textAlign = 'center';
      ctx.lineJoin = 'miter';
      for (let i = 0; i < pops.length; i++) {
        const p = pops[i], k = 1 - p.t / p.max;
        ctx.globalAlpha = Math.max(0, k);
        ctx.font = '800 ' + p.size + 'px ui-monospace, "Cascadia Mono", Consolas, "Liberation Mono", monospace';
        ctx.lineWidth = 5;
        ctx.strokeStyle = 'rgba(6,8,20,0.88)';
        ctx.strokeText(p.text, p.x, p.y);
        ctx.fillStyle = p.c;
        ctx.fillText(p.text, p.x, p.y);
      }
      ctx.globalAlpha = 1;
    }
    resize();
    window.addEventListener('resize', resize);
    return { burst: burst, pop: pop, ring: ring, update: update, draw: draw };
  })();

  /* ---------- производные величины ---------- */
  function recalc() {
    const L = function (id) { return S.lv[id] || 0; };
    const other = Math.min(250, totalLevels() - L('synergy'));
    const global = (1 + 0.15 * L('resonance')) * (1 + 0.002 * L('synergy') * other) * Math.pow(2, L('heart'));
    D = {
      global: global,
      clickBase: 1 + L('facet'),
      mageRate: 0.5 * L('mage') * (1 + 0.12 * L('mantra')),
      mageCrit: Math.min(0.2, 0.01 * L('clarity')),
      clusterSps: 25 * L('cluster') * global,
      critChance: Math.min(0.5, 0.02 * L('crack')),
      echoPct: 0.008 * L('echo'),
      golemRate: 0.12 * L('golem'),
      costMult: Math.pow(0.98, L('guild')),
      comboMax: 1 + 0.12 * L('pulse'),
      comboGain: 0.02 + 0.008 * L('pulse'),
      staffMult: 2 + 0.5 * Math.ceil(L('staff') / 2),
      staffCd: Math.max(5, 30 - 1.5 * Math.floor(L('staff') / 2)),
      chronoMult: 3 + 0.25 * L('chrono'),
      chronoCd: Math.max(90, 300 - 12 * L('chrono')),
      luckInterval: Math.max(25, 120 - 5 * L('luck')),
      luckPower: 1 + 0.2 * L('luck'),
      vaultRate: 0.002 * L('vault'),
      geyserPeriod: Math.max(25, 60 - 2 * L('geyser')),
      geyserPower: 8 + 2 * L('geyser'),
      devourMult: 1.5 + 0.15 * L('devourer'),
      devourCap: 60 * (1 + L('devourer')),
      offEff: 0.10 + 0.045 * L('chamber'),
      offCap: (1 + L('chamber')) * 3600
    };
    D.mageClick = D.clickBase * global;
  }
  function tempMult() { return (S.frenzyT > 0 ? S.frenzyMult : 1) * (S.chronoT > 0 ? D.chronoMult : 1); }
  function staffMult() { return S.staffT > 0 ? D.staffMult : 1; }
  function mageSps() { return D.mageRate * staffMult() * D.mageClick * (1 + D.mageCrit * (CRIT - 1)); }
  function sps() { return (mageSps() + D.clusterSps) * tempMult(); }
  function clickValue() { return (D.clickBase * D.global * S.combo + D.echoPct * sps()) * tempMult(); }
  function autoClickValue() { return (D.clickBase * D.global + D.echoPct * sps()) * tempMult(); }

  /* ---------- добыча ---------- */
  function gain(v) {
    if (!(v > 0)) return 0;
    if (S.lv.devourer > 0) {
      const cap = Math.max(1000, sps() * D.devourCap);
      if (S.devStore < cap) {
        const eat = Math.min(v * 0.10, cap - S.devStore);
        S.devStore += eat; v -= eat;
      }
    }
    S.sparks += v; S.life += v; S.session += v;
    return v;
  }

  let cScale = 1, cX = 0, cY = 0;
  function measure() {
    const r = crystal.getBoundingClientRect();
    cX = r.left + r.width / 2; cY = r.top + r.height / 2;
  }

  /* ---------- стадии кристалла по Огранке ---------- */
  let crystalStage = 0;
  function facetStage() {
    const l = S.lv.facet;
    if (l < 5) return 1;
    if (l < 10) return 2;
    if (l < 20) return 3;
    if (l < 50) return 4;
    if (l < 70) return 5;
    if (l < 100) return 6;
    return 7;
  }
  function applyCrystalStage() {
    const st = facetStage();
    if (st === crystalStage) return;
    const up = crystalStage !== 0 && st > crystalStage;
    crystalStage = st;
    crystalArt.src = 'assets/crystal-' + st + '.' + ART_EXT;
    for (let i = 1; i <= 7; i++) crystalZone.classList.remove('stg-' + i);
    crystalZone.classList.add('stg-' + st);
    if (up) {
      FX.ring(cX, cY, '127,249,255');
      FX.burst(cX, cY, 26, true, false);
      Sound.fresh();
      toast('💎 Огранка ' + S.lv.facet + ': кристалл преображается');
    }
  }

  function doClick(manual, px, py) {
    const crit = manual && Math.random() < D.critChance;
    const got = gain((manual ? clickValue() : autoClickValue()) * (crit ? CRIT : 1));
    if (manual) {
      S.clicks++;
      if (D.comboMax > 1) { S.combo = Math.min(D.comboMax, S.combo + D.comboGain); S.comboT = 1.2; }
      if (S.clicks === 12) hint.classList.add('gone');
    } else S.autoClicks++;
    if (S.lv.staff > 0) S.staffCharge = Math.min(STAFF_CLICKS, S.staffCharge + 1);
    const x = (typeof px === 'number') ? px : cX, y = (typeof py === 'number') ? py : cY;
    FX.burst(x, y, crit ? 20 : 9, crit, false);
    FX.pop(x, y, (crit ? 'КРИТ +' : '+') + fmt(got), crit);
    if (crit) {
      FX.ring(x, y, '255,214,102');
      crystal.classList.remove('quake');
      void crystal.offsetWidth;
      crystal.classList.add('quake');
    }
    cScale = crit ? 0.88 : 0.94;
    if (manual) Sound.click(S.combo, crit);
  }

  function activateStaff() {
    S.staffCharge = 0; S.staffT = STAFF_DUR;
    Sound.boost(); FX.ring(cX, cY, '167,139,250');
    toast('Посох: маги разогнаны x' + D.staffMult.toFixed(1));
  }
  function activateChrono() {
    if (S.lv.chrono < 1 || S.chronoCd > 0 || S.chronoT > 0) { Sound.deny(); return; }
    S.chronoT = 15; S.chronoCd = D.chronoCd;
    Sound.warp(); FX.ring(cX, cY, '96,165,250');
    toast('Хронокристалл: x' + D.chronoMult.toFixed(2) + ' на 15 с');
  }

  /* ---------- золотая искра ---------- */
  let goldenEl = null, goldenT = 0;
  function spawnGolden() {
    if (goldenEl) return;
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'golden'; b.title = 'Золотая искра — кликни!';
    b.style.setProperty('--y', (8 + Math.random() * 62) + '%');
    b.appendChild(document.createElement('i'));
    b.addEventListener('click', function (e) { e.stopPropagation(); collectGolden(e.clientX, e.clientY); });
    stage.appendChild(b);
    goldenEl = b; goldenT = 9;
    Sound.spawn();
    toast('✨ Золотая искра! Успей кликнуть');
  }
  function removeGolden() { if (goldenEl) { goldenEl.remove(); goldenEl = null; goldenT = 0; } }
  function collectGolden(x, y) {
    if (!goldenEl) return;
    const r = Math.random(), s = sps();
    if (r < 0.45) {
      S.frenzyMult = 7; S.frenzyT = 10 + S.lv.luck;
      toast('🔥 Лихорадка x7 на ' + Math.round(S.frenzyT) + ' с');
    } else if (r < 0.8) {
      const got = gain(Math.max(s * 60, clickValue() * 25) * D.luckPower);
      toast('💰 Клад искр: +' + fmt(got));
      FX.pop(x, y, '+' + fmt(got), true);
    } else {
      S.frenzyMult = 3; S.frenzyT = 45 + 3 * S.lv.luck;
      toast('🌊 Резонанс x3 на ' + Math.round(S.frenzyT) + ' с');
    }
    FX.burst(x, y, 26, true, false); FX.ring(x, y, '255,214,102');
    Sound.golden(); removeGolden();
    S.luckT = D.luckInterval * (0.75 + Math.random() * 0.5);
  }
  function popDevourer() {
    if (S.lv.devourer < 1 || S.devStore <= 0) { Sound.deny(); return; }
    const got = gain(S.devStore * D.devourMult);
    S.devStore = 0;
    const r = devourerEl.getBoundingClientRect();
    FX.burst(r.left + r.width / 2, r.top + r.height / 2, 22, false, true);
    FX.pop(r.left + r.width / 2, r.top, '+' + fmt(got), false, '#c4b5fd');
    Sound.pop();
    toast('Пожиратель выплюнул +' + fmt(got));
  }

  /* ---------- покупки ---------- */
  let buyAmount = 1;
  function priceAt(u, lv) { return u.base * Math.pow(u.growth, lv) * D.costMult; }
  function bulkCost(u, lv, n) {
    const g = u.growth;
    return u.base * Math.pow(g, lv) * (Math.pow(g, n) - 1) / (g - 1) * D.costMult;
  }
  function affordable(u, lv) {
    const p = priceAt(u, lv), g = u.growth;
    let n = Math.floor(Math.log(1 + S.sparks * (g - 1) / p) / Math.log(g));
    n = clamp(n, 0, u.max - lv);
    let guard = 0;
    while (n > 0 && bulkCost(u, lv, n) > S.sparks + 1e-6 && guard < 300) { n--; guard++; }
    return n;
  }
  function buy(id) {
    const u = UMAP[id], lv = S.lv[id];
    if (S.life < u.unlock) { Sound.deny(); toast('🔒 Откроется при ' + fmt(u.unlock) + ' искр всего'); return; }
    if (lv >= u.max) { Sound.deny(); toast('Уже максимум'); return; }
    const can = affordable(u, lv);
    let n = (buyAmount === 'max') ? can : Math.min(buyAmount, u.max - lv, can);
    if (n < 1) { Sound.deny(); shake(tileEls[id].b); return; }
    S.sparks -= bulkCost(u, lv, n);
    S.lv[id] = lv + n;
    recalc();
    if (lv === 0) { Sound.fresh(); toast('🆕 ' + u.name + ' в строю!'); }
    else Sound.upgrade();
    const r = tileEls[id].b.getBoundingClientRect();
    FX.burst(r.left + 26, r.top + r.height / 2, 12, false, true);
    if (id === 'luck' && lv === 0) S.luckT = 12;
    if (id === 'devourer') devourerEl.classList.remove('hidden');
    tileEls[id].buy.blur();
    refreshUI(); save();
  }
  function shake(el) {
    el.classList.remove('shake');
    void el.offsetWidth;
    el.classList.add('shake');
  }

  /* ---------- магазин: разметка ---------- */
  const tileEls = {};
  function buildTiles() {
    UPGRADES.forEach(function (u) {
      const b = document.createElement('div');
      b.className = 'tile locked';

      const icon = document.createElement('span'); icon.className = 'tile-icon';
      const fb = document.createElement('span'); fb.className = 'tile-fb'; fb.textContent = u.name.charAt(0);
      // TODO: заменить заглушку assets/<id>.svg своей пиксельной иконкой 64x64 (PNG с прозрачностью или SVG)
      const img = document.createElement('img'); img.className = 'tile-img'; img.alt = ''; img.decoding = 'async';
      img.src = 'assets/' + u.id + '.' + ART_EXT;
      img.addEventListener('error', function () { img.style.display = 'none'; });
      icon.appendChild(fb); icon.appendChild(img);

      const mid = document.createElement('span'); mid.className = 'tile-mid';
      const head = document.createElement('span'); head.className = 'tile-head';
      const name = document.createElement('span'); name.className = 'tile-name'; name.textContent = u.name;
      const tag = document.createElement('span'); tag.className = 'tile-tag'; tag.textContent = u.tag;
      head.appendChild(name); head.appendChild(tag);
      const lvl = document.createElement('span'); lvl.className = 'tile-lv';
      const price = document.createElement('span'); price.className = 'tile-price';
      const pl = document.createElement('i'); pl.textContent = 'Цена:';
      const cost = document.createElement('b'); cost.className = 'tile-cost';
      price.appendChild(pl); price.appendChild(cost);
      const info = document.createElement('span'); info.className = 'tile-info';
      const bar = document.createElement('span'); bar.className = 'tile-bar';
      const barI = document.createElement('i'); bar.appendChild(barI);
      mid.appendChild(head); mid.appendChild(lvl); mid.appendChild(price); mid.appendChild(info); mid.appendChild(bar);

      const btn = document.createElement('button');
      btn.type = 'button'; btn.className = 'tile-buy'; btn.textContent = 'Купить';
      btn.addEventListener('click', function (e) { e.stopPropagation(); buy(u.id); });

      b.appendChild(icon); b.appendChild(mid); b.appendChild(btn);
      b.addEventListener('click', function (e) { if (e.target.closest('.tile-buy')) return; buy(u.id); });
      tiles.appendChild(b);
      tileEls[u.id] = { b: b, lvl: lvl, info: info, cost: cost, barI: barI, buy: btn };
    });
  }

  /* ---------- плашки активных эффектов ---------- */
  const pills = {};
  function buildEffects() {
    ['staff', 'frenzy', 'chrono', 'geyser', 'vault'].forEach(function (k) {
      const s = document.createElement('span');
      s.className = 'pill hidden';
      effects.appendChild(s);
      pills[k] = s;
    });
  }

  /* ---------- обновление интерфейса ---------- */
  function refreshUI() {
    const s = sps();
    setText(stBank, fmtFull(S.sparks));
    setText(stLife, fmtFull(S.life));
    setText(stBest, fmt(Math.max(BEST.score, Math.floor(S.life))));
    setText(stSps, fmt(s));
    setText(stClick, fmt(clickValue()));
    setText(stClicks, fmtFull(S.clicks));
    stage.classList.toggle('boosted', S.staffT > 0);
    stage.classList.toggle('frenzy', S.frenzyT > 0);
    applyCrystalStage();

    const cm = D.comboMax;
    comboFill.style.width = (cm > 1 ? clamp((S.combo - 1) / (cm - 1) * 100, 0, 100) : 0) + '%';
    setText(comboLabel, S.lv.pulse > 0 ? 'Комбо x' + S.combo.toFixed(2) + ' / x' + cm.toFixed(2) : 'Комбо закрыто — нужен «Пульс»');

    // посох
    if (S.lv.staff > 0) {
      pills.staff.classList.remove('hidden');
      if (S.staffT > 0) setText(pills.staff, '🪄 Разгон x' + D.staffMult.toFixed(1) + ' · ' + S.staffT.toFixed(1) + ' с');
      else if (S.staffCd > 0) setText(pills.staff, '🪄 Откат ' + Math.ceil(S.staffCd) + ' с');
      else setText(pills.staff, '🪄 Заряд ' + S.staffCharge + '/' + STAFF_CLICKS);
      pills.staff.classList.toggle('hot', S.staffT > 0);
    } else pills.staff.classList.add('hidden');
    // лихорадка
    if (S.frenzyT > 0) { pills.frenzy.classList.remove('hidden'); pills.frenzy.classList.add('hot');
      setText(pills.frenzy, '✨ x' + S.frenzyMult + ' · ' + S.frenzyT.toFixed(1) + ' с'); }
    else pills.frenzy.classList.add('hidden');
    // хроно
    if (S.chronoT > 0) { pills.chrono.classList.remove('hidden'); pills.chrono.classList.add('hot');
      setText(pills.chrono, '⏳ x' + D.chronoMult.toFixed(2) + ' · ' + S.chronoT.toFixed(1) + ' с'); }
    else pills.chrono.classList.add('hidden');
    // гейзер / копилка
    if (S.lv.geyser > 0) { pills.geyser.classList.remove('hidden');
      setText(pills.geyser, '⛲ через ' + Math.ceil(D.geyserPeriod - S.geyserT) + ' с'); }
    else pills.geyser.classList.add('hidden');
    if (S.lv.vault > 0) { pills.vault.classList.remove('hidden');
      setText(pills.vault, '🏦 через ' + Math.ceil(VAULT_PERIOD - S.vaultT) + ' с'); }
    else pills.vault.classList.add('hidden');

    // кнопка хроно
    if (S.lv.chrono < 1) { btnChrono.disabled = true; setText(btnChrono, '⏳ Хронокристалл закрыт'); }
    else if (S.chronoT > 0) { btnChrono.disabled = true; setText(btnChrono, '⏳ Ускорение ' + S.chronoT.toFixed(1) + ' с'); }
    else if (S.chronoCd > 0) { btnChrono.disabled = true; setText(btnChrono, '⏳ Откат ' + Math.ceil(S.chronoCd) + ' с'); }
    else { btnChrono.disabled = false; setText(btnChrono, '⏳ Ускорить x' + D.chronoMult.toFixed(2)); }

    // пожиратель
    if (S.lv.devourer > 0) {
      devourerEl.classList.remove('hidden');
      setText(devAmount, fmt(S.devStore));
      devourerEl.classList.toggle('full', S.devStore >= Math.max(1000, s * D.devourCap) * 0.999);
    } else devourerEl.classList.add('hidden');

    // плашки улучшений
    for (let i = 0; i < UPGRADES.length; i++) {
      const u = UPGRADES[i], t = tileEls[u.id], lv = S.lv[u.id];
      const locked = S.life < u.unlock;
      if (!locked && !S.notified[u.id]) {
        S.notified[u.id] = 1;
        if (S.life > 0) { Sound.unlockTile(); toast('🔓 Открыто: ' + u.name); }
      }
      t.b.classList.toggle('locked', locked);
      t.b.classList.toggle('maxed', lv >= u.max);
      setText(t.lvl, lv >= u.max ? 'Ур. ' + lv + ' · МАКС' : 'Ур. ' + lv + (u.max < 9999 ? ' / ' + u.max : ''));
      setText(t.info, locked ? 'Откроется, когда всего добыто ' + fmt(u.unlock) + ' искр.' : u.info(lv));
      let n = 1, cost = priceAt(u, lv);
      if (!locked && lv < u.max) {
        const can = affordable(u, lv);
        n = (buyAmount === 'max') ? Math.max(1, can) : Math.min(buyAmount, u.max - lv);
        cost = bulkCost(u, lv, n);
      }
      if (locked) setText(t.cost, fmt(u.unlock) + ' всего');
      else if (lv >= u.max) setText(t.cost, '—');
      else setText(t.cost, fmt(cost) + ' искр' + (n > 1 ? ' ×' + n : ''));
      const canBuy = !locked && lv < u.max && S.sparks >= cost;
      t.b.classList.toggle('can', canBuy);
      t.buy.disabled = !canBuy;
      setText(t.buy, locked ? '🔒' : (lv >= u.max ? 'Макс' : 'Купить' + (n > 1 ? ' ×' + n : '')));
      t.barI.style.width = (lv >= u.max ? 100 : clamp(S.sparks / cost * 100, 0, 100)) + '%';
    }
  }

  /* ---------- тосты ---------- */
  function toast(text) {
    const d = document.createElement('div');
    d.className = 'toast'; d.textContent = text;
    toasts.appendChild(d);
    while (toasts.children.length > 4) toasts.removeChild(toasts.firstChild);
    setTimeout(function () { d.classList.add('out'); setTimeout(function () { d.remove(); }, 300); }, 2600);
  }

  /* ---------- модалки ---------- */
  let modalOpen = false;
  function modal(title, lines, buttons) {
    setText(modalTitle, title);
    modalBody.textContent = '';
    lines.forEach(function (ln) {
      if (typeof ln === 'string') {
        const p = document.createElement('p'); p.textContent = ln; modalBody.appendChild(p);
      } else {
        const row = document.createElement('div'); row.className = 'mrow';
        const a = document.createElement('span'); a.textContent = ln[0];
        const b = document.createElement('b'); b.textContent = ln[1];
        row.appendChild(a); row.appendChild(b); modalBody.appendChild(row);
      }
    });
    modalActions.textContent = '';
    buttons.forEach(function (btn) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'btn' + (btn.cls ? ' ' + btn.cls : '');
      b.textContent = btn.text;
      b.addEventListener('click', function () { if (btn.keep !== true) closeModal(); if (btn.fn) btn.fn(); });
      modalActions.appendChild(b);
    });
    modalVeil.classList.remove('hidden');
    modalOpen = true;
  }
  function closeModal() { modalVeil.classList.add('hidden'); modalOpen = false; }

  function openRules(first) {
    modal('CristalCliker', [
      'Бей по бирюзовому кристаллу — из него вылетают искры. Искры и есть валюта, и есть очки.',
      'Очки = всё добытое за всё время (даже то, что уже потрачено). Чем больше — тем лучше.',
      'Слева кристалл, справа 20 улучшений. Первое — «Огранка» (+1 к силе клика, до 100 ур.). Примерно на 10-м уровне спокойно копишь на вторую плашку — «Мага», который кликает за тебя.',
      'Дальше: посох разгоняет магов, друза даёт пассивный доход, криты, комбо, золотые искры, пожиратель, гейзер и «Сердце кристалла» (x2 ко всему).',
      'Управление: ЛКМ / тап по кристаллу, Пробел — клик, P — пауза, M — звук.',
      'Прогресс сохраняется сам. Пока игра закрыта, маги продолжают работать (эффективность растит «Эхо-камера»).'
    ], [{ text: first ? 'Начать добычу' : 'Понятно', cls: 'primary' }]);
  }
  function openSummary() {
    modal('Итоги сессии', [
      ['Добыто за сессию', fmt(S.session)],
      ['Всего добыто (очки)', fmt(S.life)],
      ['Рекорд', fmt(Math.max(BEST.score, Math.floor(S.life)))],
      ['Кликов руками', fmt(S.clicks)],
      ['Автоклики (маги+голем)', fmt(Math.floor(S.autoClicks))],
      ['Добыча в секунду', fmt(sps())],
      ['Лучшая добыча/с', fmt(S.bestSps)],
      ['Уровней улучшений', String(totalLevels())],
      ['В игре', fmtTime(S.time)]
    ], [
      { text: 'Продолжить', cls: 'primary' },
      { text: '← К играм', cls: 'ghost', fn: function () { location.href = '../index.html'; } }
    ]);
  }
  function openReset() {
    modal('Сбросить прогресс?', [
      'Кристалл погаснет: искры, улучшения и статистика обнулятся.',
      'Рекорд и история результатов останутся — они уйдут в таблицу лидеров.'
    ], [
      { text: 'Стереть', cls: 'danger', fn: hardReset },
      { text: 'Отмена', cls: 'ghost' }
    ]);
  }
  function hardReset() {
    const snd = S.sound;
    S = DEF(); S.sound = snd;
    removeGolden();
    hint.classList.remove('gone');
    recalc(); refreshUI(); save();
    toast('Прогресс сброшен. Кристалл снова холоден.');
  }

  /* ---------- рекорды ---------- */
  function makeMeta() {
    return {
      mode: 'classic',
      clicks: S.clicks,
      autoClicks: Math.floor(S.autoClicks),
      sps: Math.round(sps()),
      bestSps: Math.round(S.bestSps),
      playtime: Math.round(S.time),
      levels: totalLevels()
    };
  }
  function readBest() {
    try {
      const o = JSON.parse(localStorage.getItem(K.best) || 'null');
      if (o && typeof o.score === 'number' && isFinite(o.score)) return o;
    } catch (e) {}
    return null;
  }
function writeBest() {
    const sc = Math.floor(S.life);
    if (sc <= BEST.score) return;
    BEST = { score: sc, timestamp: Date.now(), uid: 'guest', game: GAME_ID, meta: makeMeta() };
    try { localStorage.setItem(K.best, JSON.stringify(BEST)); } catch (e) {}
    pushScoreToLeaderboard(sc);
}
  function pushHistory() {
    const sc = Math.floor(S.life);
    if (sc <= 0) return;
    let h = [];
    try { const p = JSON.parse(localStorage.getItem(K.history) || '[]'); if (Array.isArray(p)) h = p; } catch (e) { h = []; }
    if (h.length && h[h.length - 1] && h[h.length - 1].score === sc) return;
    h.push({ score: sc, timestamp: Date.now(), uid: 'guest', game: GAME_ID, meta: makeMeta() });
    while (h.length > 100) h.shift();
    try { localStorage.setItem(K.history, JSON.stringify(h)); } catch (e) {}
  }

  /* ---------- сохранение ---------- */
  function save() {
    S.lastSeen = Date.now();
    try {
      localStorage.setItem(K.save, JSON.stringify(S));
      setText(saveState, 'сохранено ' + new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }));
    } catch (e) { setText(saveState, 'хранилище недоступно'); }
    writeBest();
  }
  function load() {
    let raw = null;
    try { raw = localStorage.getItem(K.save); } catch (e) {}
    const b = readBest(); if (b) BEST = b;
    if (!raw) return false;
    try {
      const o = JSON.parse(raw);
      if (!o || typeof o !== 'object') return false;
      const d = DEF();
      for (const k in d) {
        if (k === 'lv' || k === 'notified') continue;
        if (typeof d[k] === 'number') S[k] = num(o[k], d[k]);
        else if (typeof d[k] === 'boolean') S[k] = (typeof o[k] === 'boolean') ? o[k] : d[k];
      }
      UPGRADES.forEach(function (u) { S.lv[u.id] = clamp(Math.floor(num(o.lv && o.lv[u.id], 0)), 0, u.max); });
      if (o.notified && typeof o.notified === 'object') S.notified = o.notified;
      S.paused = false; S.combo = 1; S.comboT = 0; S.session = 0;
      S.staffT = 0; S.chronoT = 0; S.frenzyT = 0; S.frenzyMult = 1;
      S.staffCd = 0; S.chronoCd = 0; S.golemAcc = 0;
      return true;
    } catch (e) { return false; }
  }
  function offlineGain(seconds, silent) {
    if (!(seconds > 60)) return 0;
    const capped = Math.min(seconds, D.offCap);
    const got = gain(sps() * capped * D.offEff);
    if (got > 0 && !silent) {
      modal('Пока тебя не было', [
        ['Прошло', fmtTime(seconds)],
        ['Зачтено', fmtTime(capped)],
        ['Эффективность', Math.round(D.offEff * 100) + '%'],
        ['Маги добыли', fmt(got)]
      ], [{ text: 'Забрать', cls: 'primary' }]);
    } else if (got > 0) toast('Офлайн-добыча: +' + fmt(got));
    return got;
  }

  /* ---------- тема / звук / пауза ---------- */
  function loadTheme() {
    let t = null;
    try { t = localStorage.getItem(K.theme); } catch (e) {}
    if (t !== 'dark' && t !== 'light') {
      // сайт хранит тему в ключе 'theme' — только читаем, не пишем
      let site = null;
      try { site = localStorage.getItem('theme'); } catch (e) {}
      if (site === 'dark' || site === 'light') t = site;
      else t = (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) ? 'dark' : 'light';
    }
    applyTheme(t);
  }
  function applyTheme(t) {
    document.body.classList.toggle('dark', t === 'dark');
    setText($('btnTheme'), t === 'dark' ? '☀️' : '🌙');
  }
  function toggleTheme() {
    const t = document.body.classList.contains('dark') ? 'light' : 'dark';
    applyTheme(t);
    try { localStorage.setItem(K.theme, t); } catch (e) {}
  }
  function toggleSound() {
    S.sound = !S.sound;
    updateSoundBtn();
    Sound.ambient(S.sound && !S.paused);
    if (S.sound) { Sound.unlock(); Sound.upgrade(); }
    save();
  }
  function updateSoundBtn() { setText($('btnSound'), S.sound ? '🔊' : '🔇'); }
  function setPause(v) {
    S.paused = v;
    pauseOverlay.classList.toggle('hidden', !v);
    document.body.classList.toggle('paused', v);
    setText($('btnPause'), v ? '▶' : '⏸');
    Sound.ambient(!v);
    if (v) save(); else S.lastSeen = Date.now();
  }

  /* ---------- события ---------- */
  function markGesture() { gestured = true; Sound.unlock(); Sound.ambient(!S.paused); }
  function bindEvents() {
    document.addEventListener('pointerdown', markGesture, true);
    document.addEventListener('keydown', markGesture, true);

    stage.addEventListener('pointerdown', function (e) {
      if (e.button !== undefined && e.button !== 0) return;
      if (e.target.closest('button')) return;
      doClick(true, e.clientX, e.clientY);
    });
    stage.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    crystal.addEventListener('keydown', function (e) {
      if (e.code === 'Space' || e.code === 'Enter') { e.preventDefault(); e.stopPropagation(); doClick(true, cX, cY); }
    });

    document.addEventListener('keydown', function (e) {
      if (e.code === 'Escape' && modalOpen) { closeModal(); return; }
      if (e.code === 'Space') {
        if (modalOpen) return;
        e.preventDefault(); doClick(true, cX, cY);
      } else if (e.code === 'KeyP') { if (!modalOpen) setPause(!S.paused); }
      else if (e.code === 'KeyM') { toggleSound(); }
    });

    $('btnHelp').addEventListener('click', function () { openRules(false); });
    $('btnSummary').addEventListener('click', openSummary);
    $('btnSound').addEventListener('click', toggleSound);
    $('btnTheme').addEventListener('click', toggleTheme);
    $('btnPause').addEventListener('click', function () { setPause(!S.paused); });
    $('btnResume').addEventListener('click', function () { setPause(false); });
    $('btnReset').addEventListener('click', openReset);
    btnChrono.addEventListener('click', activateChrono);
    devourerEl.addEventListener('click', function (e) { e.stopPropagation(); popDevourer(); });
    modalVeil.addEventListener('click', function (e) { if (e.target === modalVeil) closeModal(); });

    const ba = $('buyAmount');
    ba.addEventListener('click', function (e) {
      const b = e.target.closest('button'); if (!b) return;
      buyAmount = (b.dataset.n === 'max') ? 'max' : parseInt(b.dataset.n, 10);
      for (let i = 0; i < ba.children.length; i++) ba.children[i].classList.toggle('active', ba.children[i] === b);
      refreshUI();
    });

    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, { passive: true });
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) { save(); pushHistory(); Sound.ambient(false); }
      else {
        Sound.ambient(!S.paused);
        const away = (Date.now() - S.lastSeen) / 1000;
        if (!S.paused) offlineGain(away, true);
        S.lastSeen = Date.now(); lastFrame = performance.now();
      }
    });
    window.addEventListener('pagehide', function () { save(); pushHistory(); });
  }

  /* ---------- главный цикл ---------- */
  let uiAcc = 0, saveAcc = 0, histAcc = 0, mageAcc = 0, measAcc = 0, lastFrame = 0;
  function tick(dt) {
    S.time += dt;
    if (S.comboT > 0) S.comboT -= dt;
    else if (S.combo > 1) S.combo = Math.max(1, S.combo - 0.6 * dt);

    if (S.staffT > 0) { S.staffT -= dt; if (S.staffT <= 0) { S.staffT = 0; S.staffCd = D.staffCd; } }
    else if (S.staffCd > 0) S.staffCd = Math.max(0, S.staffCd - dt);
    if (S.lv.staff > 0 && S.staffT <= 0 && S.staffCd <= 0 && S.staffCharge >= STAFF_CLICKS) activateStaff();

    if (S.chronoT > 0) S.chronoT = Math.max(0, S.chronoT - dt);
    if (S.chronoCd > 0) S.chronoCd = Math.max(0, S.chronoCd - dt);
    if (S.frenzyT > 0) { S.frenzyT = Math.max(0, S.frenzyT - dt); if (S.frenzyT === 0) S.frenzyMult = 1; }

    const s = sps();
    gain(s * dt);
    S.autoClicks += D.mageRate * staffMult() * dt;
    if (s > S.bestSps) S.bestSps = s;

    if (D.mageRate > 0) {
      mageAcc += dt;
      if (mageAcc >= 0.16) { mageAcc = 0; FX.burst(cX, cY, 3, false, true); Sound.mage(); }
    }
    if (D.golemRate > 0) {
      S.golemAcc += D.golemRate * dt;
      let guard = 0;
      while (S.golemAcc >= 1 && guard < 20) { S.golemAcc -= 1; guard++; doClick(false, cX, cY); }
    }
    if (S.lv.vault > 0) {
      S.vaultT += dt;
      if (S.vaultT >= VAULT_PERIOD) {
        S.vaultT -= VAULT_PERIOD;
        const p = Math.min(S.sparks * D.vaultRate, s * 120);
        if (p > 0) { gain(p); FX.pop(cX, cY - 40, '+' + fmt(p) + ' %', false, '#86efac'); }
      }
    }
    if (S.lv.geyser > 0) {
      S.geyserT += dt;
      if (S.geyserT >= D.geyserPeriod) {
        S.geyserT = 0;
        const p = gain(s * D.geyserPower);
        FX.burst(cX, cY, 30, false, false); FX.ring(cX, cY);
        FX.pop(cX, cY - 60, 'ГЕЙЗЕР +' + fmt(p), true);
        Sound.geyser();
      }
    }
    if (S.lv.luck > 0) {
      if (goldenEl) { goldenT -= dt; if (goldenT <= 0) removeGolden(); }
      else { S.luckT -= dt; if (S.luckT <= 0) { spawnGolden(); S.luckT = D.luckInterval * (0.75 + Math.random() * 0.5); } }
    }

    saveAcc += dt; if (saveAcc >= 5) { saveAcc = 0; save(); }
    histAcc += dt; if (histAcc >= HIST_EVERY) { histAcc = 0; pushHistory(); }
  }

  function frame(now) {
    const dt = Math.min(0.25, Math.max(0, (now - lastFrame) / 1000));
    lastFrame = now;
    if (!S.paused && !document.hidden) tick(dt);
    cScale += (1 - cScale) * Math.min(1, dt * 12);
    crystalArt.style.transform = 'scale(' + cScale.toFixed(3) + ')';
    glow.style.opacity = String(clamp(0.45 + (S.combo - 1) * 0.25 + (S.staffT > 0 ? 0.3 : 0) + (S.frenzyT > 0 ? 0.25 : 0), 0.35, 1));
    FX.update(dt); FX.draw();
    uiAcc += dt; if (uiAcc >= 0.1) { uiAcc = 0; refreshUI(); }
    measAcc += dt; if (measAcc >= 0.5) { measAcc = 0; measure(); }
        // Мобильная панель улучшений: делегирование, не зависит от порядка кнопки и скрипта
    document.addEventListener('click', function (e) {
      const panel = document.querySelector('.shop');
      if (!panel) return;
      const btn = e.target && e.target.closest ? e.target.closest('#shopToggle') : null;
      if (btn) {
        e.stopPropagation();
        const open = !panel.classList.contains('open');
        panel.classList.toggle('open', open);
        btn.textContent = open ? 'Закрыть' : 'Улучшения';
        return;
      }
      if (panel.classList.contains('open') && !panel.contains(e.target)) {
        panel.classList.remove('open');
        const t = document.getElementById('shopToggle');
        if (t) t.textContent = 'Улучшения';
      }
    });
    requestAnimationFrame(frame);
  }

  /* ---------- старт ---------- */
  function init() {
    crystalArt.addEventListener('error', function () { crystalArt.style.display = 'none'; });
    applyCrystalStage();
    loadTheme();
    buildTiles();
    buildEffects();
    bindEvents();
    const had = load();
    recalc();
    measure();
    updateSoundBtn();
    if (had) { offlineGain((Date.now() - S.lastSeen) / 1000, false); S.lastSeen = Date.now(); }
    else openRules(true);
    if (S.clicks >= 12) hint.classList.add('gone');
    refreshUI();
    lastFrame = performance.now();
    requestAnimationFrame(frame);
  }
  init();
})();
