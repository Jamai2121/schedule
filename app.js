import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js';
import { getAuth, createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut, onAuthStateChanged, updateProfile } from 'https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js';
import { getFirestore, doc, setDoc, getDoc, updateDoc, deleteDoc, collection, query, where, getDocs, addDoc, orderBy, limit } from 'https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js';

const firebaseConfig = {
  apiKey: "AIzaSyDBStXp_31wtJF_QoyJKKTlcXbhWVNJ3KI",
  authDomain: "schedule-am261.firebaseapp.com",
  projectId: "schedule-am261",
  storageBucket: "schedule-am261.firebasestorage.app",
  messagingSenderId: "734656477497",
  appId: "1:734656477497:web:5fd3ba0c049401574990e8"
};
const fbApp = initializeApp(firebaseConfig);
const auth = getAuth(fbApp);
const db = getFirestore(fbApp);

const ADMIN_UIDS = [
  "g4WjPt0LYacG8f5Z0ClpzhRVtf82",
  "xCdljK7vcdg9XTN278jitlRyLq02"
];
const isAdmin = () => currentUserProfile && ADMIN_UIDS.includes(currentUserProfile.uid);

const LOG_NAMES = {
  hw_add: '➕ ДЗ добавлено',
  hw_update: '✏️ ДЗ изменено',
  hw_delete: '🗑 ДЗ удалено',
  pair_cancel: '⛔ Пара отменена',
  pair_uncancel: '✅ Пара возвращена',
  room_change: '🚪 Смена аудитории',
  room_reset: '↩️ Возврат аудитории',
  mute: '🚫 Мут пользователя',
  exam_set: '🏆 Помечено как контрольная',
  exam_unset: '🏆 Контрольная снята',
  info_update: '❗ Обновлена важная информация',
  books_update: '📚 Обновлены учебники',
  att_save: '📋 Отметка посещаемости',
  announce: '📣 Объявление'
};

// ==== НАСТРОЙКИ ====
const DAY_NAMES = {
  sunday: 'Воскресенье',
  monday: 'Понедельник',
  tuesday: 'Вторник',
  wednesday: 'Среда',
  thursday: 'Четверг',
  friday: 'Пятница',
  saturday: 'Суббота'
};
const JS_DAY_TO_KEY = ['sunday','monday','tuesday','wednesday','thursday','friday','saturday'];
const DAY_ORDER = ['monday','tuesday','wednesday','thursday','friday','saturday','sunday'];
const START_OF_SEMESTER = { month: 7, day: 31 };
const PAIR_DURATION_MIN = 95;
const ONLINE_COURSE_URL = 'http://open.kemsu.ru/';

// ==== АВТОРИЗАЦИЯ ====
function translit(s) {
  const map = { 'а':'a','б':'b','в':'v','г':'g','д':'d','е':'e','ё':'e','ж':'zh','з':'z','и':'i','й':'y','к':'k','л':'l','м':'m','н':'n','о':'o','п':'p','р':'r','с':'s','т':'t','у':'u','ф':'f','х':'h','ц':'ts','ч':'ch','ш':'sh','щ':'sch','ъ':'','ы':'y','ь':'','э':'e','ю':'yu','я':'ya' };
  return s.toLowerCase().split('').map(ch => (map[ch] !== undefined ? map[ch] : ch)).join('')
    .replace(/[^a-z0-9]+/g, '.').replace(/^\.+|\.+$/g, '');
}
const emailFromFio = fio => translit(fio) + '@am261.app';

let currentUserProfile = null;
let authOverlay = null;

function buildAuthScreen() {
  const overlay = document.createElement('div');
  overlay.className = 'auth-overlay';
  // Добавили тег <form> и autocomplete="username" / "current-password"
  overlay.innerHTML = `
    <form class="auth-card" id="auth-form">
      <h2>Вход в расписание</h2>
      <input id="auth-fio" type="text" placeholder="ФИО полностью" autocomplete="username">
      <input id="auth-pass" type="password" placeholder="Пароль" autocomplete="current-password">
      <div class="auth-row">
        <button type="button" id="auth-login" class="auth-btn">Войти</button>
        <button type="button" id="auth-register" class="auth-btn secondary">Регистрация</button>
      </div>
      <div id="auth-error" class="auth-error"></div>
    </form>`;
  document.body.appendChild(overlay);
  if (currentUserProfile) {
    const card = overlay.querySelector('.auth-card');
    card.style.position = 'relative';
    const closeBtn = document.createElement('button');
    closeBtn.className = 'modal-close';
    closeBtn.textContent = '×';
    closeBtn.addEventListener('click', () => { overlay.remove(); authOverlay = null; });
    card.appendChild(closeBtn);
  }

  const fioEl = overlay.querySelector('#auth-fio');
  const passEl = overlay.querySelector('#auth-pass');
  const errEl = overlay.querySelector('#auth-error');

  const doAuth = async (mode) => {
    errEl.textContent = '';
    const fio = fioEl.value.trim();
    const pass = passEl.value;
    if (!fio || !pass) { errEl.textContent = 'Заполни оба поля'; return; }
    const email = emailFromFio(fio);
    try {
      if (mode === 'register') {
        const cred = await createUserWithEmailAndPassword(auth, email, pass);
        await updateProfile(cred.user, { displayName: fio });
        await setDoc(doc(db, 'users', cred.user.uid), { fio, email, createdAt: Date.now() });
      } else {
        await signInWithEmailAndPassword(auth, email, pass);
      }
    } catch (e) {
      if (e.code === 'auth/email-already-in-use') errEl.textContent = 'Такой пользователь уже есть — нажми «Войти»';
      else if (['auth/invalid-credential','auth/wrong-password','auth/user-not-found'].includes(e.code)) errEl.textContent = 'Неверное ФИО или пароль';
      else if (e.code === 'auth/weak-password') errEl.textContent = 'Пароль слабый (мин. 6 символов)';
      else if (e.code === 'auth/too-many-requests') errEl.textContent = 'Слишком много попыток, подожди минуту';
      else errEl.textContent = 'Ошибка: ' + e.code;
    }
  };

  // Обработчики кнопок
  overlay.querySelector('#auth-login').addEventListener('click', () => doAuth('login'));
  overlay.querySelector('#auth-register').addEventListener('click', () => doAuth('register'));
  
  // Обработка нажатия Enter в форме (чтобы браузер точно понял, что это сабмит)
  overlay.querySelector('#auth-form').addEventListener('submit', (e) => {
    e.preventDefault();
    doAuth('login');
  });

  return overlay;
}

onAuthStateChanged(auth, user => {
  if (user) {
    currentUserProfile = { uid: user.uid, fio: user.displayName || '' };
    if (authOverlay) { authOverlay.remove(); authOverlay = null; }
    let chip = document.getElementById('user-chip');
    const actions = document.querySelector('.header-actions');
    if (!chip && actions) {
      chip = document.createElement('button');
      chip.id = 'user-chip';
      chip.className = 'icon-btn';
      actions.appendChild(chip);
    }
    if (chip) {
      chip.classList.remove('chip-loading');
      chip.disabled = false;
      chip.title = 'Выйти';
      chip.textContent = '👤';
      chip.onclick = () => {
        if (confirm('Вы хотите выйти из аккаунта?')) signOut(auth);
      };
    }
    checkNotifications();
  } else {
    currentUserProfile = null;
    const chip = document.getElementById('user-chip');
    if (chip) chip.remove();
    if (bellBtn) { bellBtn.remove(); bellBtn = null; }
    if (!authOverlay) authOverlay = buildAuthScreen();
  }
});

// ==== СОСТОЯНИЕ ====
let DATA = {
  schedule: null,
  homework: {},
  books: {},
  info: { items: [] },
  overrides: {},
  variants: { items: [] },
};
let currentWeekOffset = 0;
let subgroupFilter = localStorage.getItem('subgroup') || 'all';
let autoScrollDone = false; // автопрокрутка к сегодня — только один раз за заход

// ==== ЛОКАЛЬНЫЙ СНАПШОТ (мгновенный первый кадр) ====
const SNAP_KEY = 'data_snapshot_v1';
let HW_CACHE = {};
let OV_CACHE = {};
function saveDataSnapshot() {
  try {
    localStorage.setItem(SNAP_KEY, JSON.stringify({ DATA, HW_CACHE, OV_CACHE, ts: Date.now() }));
  } catch (e) {}
}
function readDataSnapshot() {
  try {
    const raw = localStorage.getItem(SNAP_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw);
    return (s && s.DATA && s.DATA.schedule) ? s : null;
  } catch (e) { return null; }
}

// ==== ЗАГРУЗКА ====
async function loadJSON(path) {
  const res = await fetch(path, { cache: 'no-store' });
  if (!res.ok) throw new Error(`Не удалось загрузить ${path}`);
  return res.json();
}
async function loadAll() {
  const [schedule, books, info, overrides, variants] = await Promise.all([
    loadJSON('./data/schedule.json'),
    loadJSON('./data/books.json').catch(() => ({})),
    loadJSON('./data/info.json').catch(() => ({ items: [] })),
    loadJSON('./data/overrides.json').catch(() => ({})),
    loadJSON('./data/variants.json').catch(() => ({ items: [] })),
  ]);
  DATA = { schedule, books, info, overrides, variants };
}

// ==== НЕДЕЛИ ====
function getWeekNumber(offset = 0) {
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  // В воскресенье показываем следующую неделю (превью), с понедельника всё как обычно
  if (now.getDay() === 0) offset += 1;
  const start = new Date(now.getFullYear(), START_OF_SEMESTER.month, START_OF_SEMESTER.day);
  start.setHours(0, 0, 0, 0);
  if (now < start) start.setFullYear(start.getFullYear() - 1);
  const base = Math.floor((now - start) / (7 * 86400000)) + 1;
  return base + offset;
}
function getParity(weekNumber) {
return weekNumber % 2 === 1 ? 'odd' : 'even';
}
// ==== ПРИВЯЗКА НЕДЕЛИ К КАЛЕНДАРЮ ====
// Понедельник отображаемой недели (учитывает воскресное превью и стрелки ←/→)
function getDisplayedMonday() {
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  const jsDay = now.getDay();
  const monday = new Date(now);
  monday.setDate(now.getDate() - ((jsDay + 6) % 7));
  if (jsDay === 0) monday.setDate(monday.getDate() + 7); // воскресенье: показываем следующую неделю
  monday.setDate(monday.getDate() + currentWeekOffset * 7);
  return monday;
}
function getDateForDayIndex(i) { // 0 = понедельник … 6 = воскресенье
  const d = getDisplayedMonday();
  d.setDate(d.getDate() + i);
  return d;
}
// День стипендии: 25-е, но если суббота/воскресенье — ближайшая пятница
function getScholarshipDate(year, month) {
  const d = new Date(year, month, 25);
  const wd = d.getDay();
  if (wd === 6) d.setDate(24);
  else if (wd === 0) d.setDate(23);
  return d;
}
function isScholarshipDay(date) {
  const sch = getScholarshipDate(date.getFullYear(), date.getMonth());
  return sch.getTime() === date.getTime();
}

// ==== OVERRIDES (JSON + Firestore) ====
function applyOverrides(weekNumber, pairs, ovMap) {
  const list = DATA.overrides[String(weekNumber)] || [];
  const cancelIds = new Set();
  const notes = {};
  list.forEach(o => {
    if (o.action === 'cancel') cancelIds.add(o.id);
    if (o.action === 'note') notes[o.id] = o.note;
  });
  return pairs.map(p => {
    const fv = ovMap[p.id] || {};
    return {
      ...p,
      note: fv.note || notes[p.id] || null,
      cancelled: fv.cancelled !== undefined ? fv.cancelled : cancelIds.has(p.id),
      roomOverride: fv.room || null,
      exam: fv.exam || false,
    };
  });
}

// ==== ВРЕМЯ ====
function timeToMinutes(t) {
  if (!t) return null;
  const [h, m] = t.split(':').map(Number);
  if (isNaN(h) || isNaN(m)) return null;
  return h * 60 + m;
}
function formatTime(start) {
  if (!start) return '';
  const startMin = timeToMinutes(start);
  if (startMin === null) return start;
  const endMin = startMin + PAIR_DURATION_MIN;
  const endH = String(Math.floor(endMin / 60)).padStart(2, '0');
  const endM = String(endMin % 60).padStart(2, '0');
  return `${start} – ${endH}:${endM}`;
}
function nowMinutes() {
  const d = new Date();
  return d.getHours() * 60 + d.getMinutes();
}
function getPairStatus(pair) {
  const start = timeToMinutes(pair.time);
  if (start === null) return { status: 'unknown', progress: 0 };
  const end = start + PAIR_DURATION_MIN;
  const now = nowMinutes();
  if (now >= end) return { status: 'past', progress: 100 };
  if (now >= start) {
    const progress = Math.round(((now - start) / PAIR_DURATION_MIN) * 100);
    return { status: 'current', progress };
  }
  return { status: 'future', progress: 0 };
}
function countUniqueSlots(pairs) {
  const slots = new Set();
  pairs.forEach(p => {
    slots.add(p.time || '');
  });
  return slots.size;
}

// ==== ЛОГИ ====
async function addLog(action, details, pair) {
  try {
    await addDoc(collection(db, 'logs'), {
      action,
      details: details || '',
      pairId: pair ? pair.id : null,
      weekNumber: getWeekNumber(currentWeekOffset),
      userFio: currentUserProfile ? currentUserProfile.fio : '',
      userUid: currentUserProfile ? currentUserProfile.uid : '',
      timestamp: Date.now()
    });
  } catch (e) {
    console.error('Ошибка лога:', e);
  }
}

// ==== РЕНДЕР ====
function renderHeader(weekNumber) {
const parity = getParity(weekNumber);
const el = document.getElementById('week-info');
const parityText = parity === 'even' ? 'чётная' : 'нечётная';
const monday = getDisplayedMonday();
const sunday = new Date(monday);
sunday.setDate(monday.getDate() + 6);
const fmt = d => `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}`;
el.innerHTML = `Неделя №${weekNumber}<span class="parity ${parity}">· ${parityText}</span><span class="week-dates">· ${fmt(monday)} – ${fmt(sunday)}.${sunday.getFullYear()}</span>`;
}

async function renderSchedule(weekNumber, instant = false) {
  const parity = getParity(weekNumber);
  const container = document.getElementById('schedule');
  container.innerHTML = '';
  const todayKey = JS_DAY_TO_KEY[new Date().getDay()];
  const isCurrentWeek = currentWeekOffset === 0;

  // ДЗ и overrides: при instant — из кэша, иначе из Firestore с обновлением кэша
  let hw = {};
  let ov = {};
  if (instant) {
    hw = HW_CACHE[weekNumber] || {};
    ov = OV_CACHE[weekNumber] || {};
  } else {
    try {
      const hwQuery = query(collection(db, 'homework'), where('weekNumber', '==', weekNumber));
      const hwSnap = await getDocs(hwQuery);
      hwSnap.forEach(d => { const data = d.data(); if (data.pairId) hw[data.pairId] = data.text; });
      const ovQuery = query(collection(db, 'overrides'), where('weekNumber', '==', weekNumber));
      const ovSnap = await getDocs(ovQuery);
      ovSnap.forEach(d => { const data = d.data(); if (data.pairId) ov[data.pairId] = data; });
      HW_CACHE[weekNumber] = hw;
      OV_CACHE[weekNumber] = ov;
      saveDataSnapshot();
    } catch (e) {
      console.error('Ошибка загрузки ДЗ/overrides:', e);
      hw = HW_CACHE[weekNumber] || {};
      ov = OV_CACHE[weekNumber] || {};
    }
  }

  DAY_ORDER.forEach(dayKey => {
    const basePairs = (DATA.schedule[parity] && DATA.schedule[parity][dayKey]) || [];
    let pairs = applyOverrides(weekNumber, basePairs, ov);
    if (subgroupFilter !== 'all') {
      const sg = Number(subgroupFilter);
      pairs = pairs.filter(p => !p.subgroup || p.subgroup === sg);
    }
    const dayEl = document.createElement('div');
    dayEl.className = 'day' + (isCurrentWeek && dayKey === todayKey ? ' today' : '');
    dayEl.dataset.day = dayKey;
    const title = document.createElement('div');
    title.className = 'day-title';
    const displayCount = countUniqueSlots(pairs);
    const pairsWord = displayCount === 1
      ? 'пара'
      : (displayCount >= 2 && displayCount <= 4 ? 'пары' : 'пар');
    title.textContent = displayCount > 0
      ? `${DAY_NAMES[dayKey]} · ${displayCount} ${pairsWord}`
      : DAY_NAMES[dayKey];
    const dayDate = getDateForDayIndex(DAY_ORDER.indexOf(dayKey));
if (isScholarshipDay(dayDate)) {
  const sch = document.createElement('span');
  sch.className = 'day-scholarship';
  sch.title = 'День получения стипендии';
  sch.textContent = '💰 стипендия';
  title.appendChild(sch);
  dayEl.classList.add('scholarship-day');
}
const mondayRef = getDisplayedMonday();
const titleDate = new Date(mondayRef);
titleDate.setDate(mondayRef.getDate() + DAY_ORDER.indexOf(dayKey));
const dateSpan = document.createElement('span');
dateSpan.className = 'day-date';
dateSpan.textContent = `${String(titleDate.getDate()).padStart(2, '0')}.${String(titleDate.getMonth() + 1).padStart(2, '0')}.${titleDate.getFullYear()}`;
title.appendChild(dateSpan);
dayEl.appendChild(title);
    if (pairs.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty';
      empty.textContent = 'Пар нет';
      dayEl.appendChild(empty);
    } else {
      const isToday = isCurrentWeek && dayKey === todayKey;
      pairs.forEach(pair => {
        dayEl.appendChild(renderPair(pair, hw[pair.id] || '', isToday));
      });
    }
    container.appendChild(dayEl);
  });
  if (isCurrentWeek && !autoScrollDone) {
    autoScrollDone = true;
    const todayEl = container.querySelector('.day.today');
    if (todayEl) {
      setTimeout(() => {
        todayEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 100);
    }
  }
}

function renderPair(pair, homework, isToday) {
  const el = document.createElement('div');
  el.className = 'pair';
  if (pair.cancelled) el.classList.add('cancelled');
  if (pair.exam) el.classList.add('exam');
  if (isToday) {
    const { status, progress } = getPairStatus(pair);
    if (status === 'past') el.classList.add('past');
    if (status === 'current') {
      el.classList.add('current');
      const bar = document.createElement('div');
      bar.className = 'pair-progress';
      bar.style.width = progress + '%';
      el.appendChild(bar);
    }
  }
  const time = document.createElement('div');
  time.className = 'pair-time';
  time.textContent = formatTime(pair.time) || '';
  el.appendChild(time);

  const info = document.createElement('div');
  info.className = 'pair-info';
  const subject = document.createElement('div');
  subject.className = 'pair-subject';
  subject.textContent = pair.subject || 'Без названия';
  if (pair.subgroup === 1 || pair.subgroup === 2) {
    const sg = document.createElement('span');
    sg.className = 'pair-subgroup';
    sg.textContent = `Подгруппа ${pair.subgroup}`;
    subject.appendChild(sg);
  }
  if (pair.note) {
    const note = document.createElement('span');
    note.className = 'pair-note';
    note.textContent = pair.note;
    subject.appendChild(note);
  }
  if (homework) {
    const hwBadge = document.createElement('span');
    hwBadge.className = 'pair-hw';
    hwBadge.textContent = 'ДЗ';
    subject.appendChild(hwBadge);
  }
  if (pair.exam) {
    const exBadge = document.createElement('span');
    exBadge.className = 'pair-exam-badge';
    exBadge.textContent = '✦ Контрольная работа';
    subject.appendChild(exBadge);
  }
  if (pair.online) {
    const onlineBtn = document.createElement('a');
    onlineBtn.className = 'pair-online-btn';
    onlineBtn.href = ONLINE_COURSE_URL;
    onlineBtn.target = '_blank';
    onlineBtn.rel = 'noopener';
    onlineBtn.textContent = 'Пройти тест';
    onlineBtn.addEventListener('click', e => e.stopPropagation());
    subject.appendChild(onlineBtn);
  }
  if (/иностранный язык/i.test(pair.subject || '')) {
    const wb = document.createElement('button');
    wb.type = 'button';
    wb.className = 'pair-online-btn';
    wb.textContent = 'Слова';
    wb.style.cssText = 'border:none;cursor:pointer;';
    wb.addEventListener('click', e => {
      e.stopPropagation();
      import('./words.js')
        .then(m => m.openWords({ db, isAdmin, uid: currentUserProfile ? currentUserProfile.uid : '' }))
        .catch(err => alert('Не удалось открыть тренажёр: ' + err.message));
    });
    subject.appendChild(wb);
  }
  info.appendChild(subject);
  if (pair.teacher) {
    const t = document.createElement('div');
    t.className = 'pair-teacher';
    t.textContent = pair.teacher;
    info.appendChild(t);
  }
  const room = pair.roomOverride || pair.room;
  if (room) {
    const r = document.createElement('div');
    r.className = 'pair-room';
    r.textContent = 'ауд. ' + room;
    info.appendChild(r);
  }
  el.appendChild(info);
  el.addEventListener('click', () => openPairModal(pair));
  return el;
}

// ==== МОДАЛКА ПАРЫ + ПАНЕЛЬ АДМИНА ====
async function openPairModal(pair) {
  document.getElementById('modal-title').textContent = pair.subject || 'Пара';
  const room = pair.roomOverride || pair.room;
  const meta = [
    formatTime(pair.time),
    room ? `ауд. ${room}` : null,
    pair.subgroup ? `Подгруппа ${pair.subgroup}` : null,
  ].filter(Boolean).join(' · ');
  document.getElementById('modal-meta').textContent = meta;

  const weekNumber = getWeekNumber(currentWeekOffset);
  const hwDocId = `${weekNumber}_${pair.id}`;
  const hwRef = doc(db, 'homework', hwDocId);
  const ovRef = doc(db, 'overrides', `${weekNumber}_${pair.id}`);

  const modalBody = document.getElementById('modal-homework');
  modalBody.innerHTML = '<div style="color:var(--muted)">Загрузка ДЗ...</div>';

  const oldPanel = document.getElementById('admin-panel');
  if (oldPanel) oldPanel.remove();

  try {
    const snap = await getDoc(hwRef);
    const hwData = snap.exists() ? snap.data() : null;
    const ovSnap = await getDoc(ovRef);
    const ovData = ovSnap.exists() ? ovSnap.data() : null;

    let html = '';
    if (hwData) {
      html += `<div style="background:var(--hover);border-left:4px solid var(--border-today);border-radius:0 8px 8px 0;padding:12px 14px;margin-bottom:8px;white-space:pre-wrap;font-size:14px;line-height:1.5;color:var(--text);">${hwData.text}</div>`;
      html += `<div style="font-size:12px;color:var(--muted);margin-bottom:12px;">Добавил: ${hwData.authorFio || 'неизвестно'} ${hwData.timestamp ? '(' + new Date(hwData.timestamp).toLocaleDateString('ru-RU') + ')' : ''}</div>`;
      if (isAdmin() && hwData.authorUid) {
        html += `<button id="mute-btn" style="font-size:12px;padding:4px 8px;background:#fee2e2;color:#991b1b;border:none;border-radius:6px;cursor:pointer;margin-bottom:12px;">🚫 Замутить ${hwData.authorFio}</button>`;
      }
    } else {
      html += `<p style="color:var(--muted);margin-bottom:12px;">Домашнее задание не указано.</p>`;
    }

    const canEdit = !hwData || isAdmin();
    if (canEdit) {
      html += `
        <textarea id="hw-input" placeholder="Введите домашнее задание..." style="width:100%;min-height:80px;padding:10px;border-radius:8px;border:1px solid var(--hover);background:var(--bg);color:var(--text);resize:vertical;margin-bottom:8px;">${hwData ? hwData.text : ''}</textarea>
        <button id="hw-save" class="auth-btn" style="width:100%;">${hwData ? 'Обновить ДЗ (Админ)' : 'Сохранить ДЗ'}</button>
      `;
    } else {
      html += `<div style="font-size:12px;color:var(--muted);font-style:italic;">Редактирование доступно только автору или админу.</div>`;
    }

    modalBody.innerHTML = html;

    const muteBtn = document.getElementById('mute-btn');
    if (muteBtn) {
      muteBtn.addEventListener('click', async () => {
        if (confirm(`Замутить ${hwData.authorFio}? Он не сможет добавлять ДЗ.`)) {
          await updateDoc(doc(db, 'users', hwData.authorUid), { isMuted: true });
          await addLog('mute', hwData.authorFio, pair);
          alert('Пользователь замьючен.');
        }
      });
    }

    const saveBtn = document.getElementById('hw-save');
    if (saveBtn) {
      saveBtn.addEventListener('click', async () => {
        const text = document.getElementById('hw-input').value.trim();
        if (!text) return alert('Введите текст ДЗ');
        saveBtn.textContent = 'Сохранение...';
        saveBtn.disabled = true;
        try {
          const existingSnap = await getDoc(hwRef);
          const hwPayload = {
            text: text,
            authorFio: currentUserProfile.fio,
            authorUid: currentUserProfile.uid,
            pairId: pair.id,
            weekNumber: weekNumber,
            timestamp: Date.now()
          };
          if (existingSnap.exists()) {
            await updateDoc(hwRef, hwPayload);
            await addLog('hw_update', pair.subject, pair);
          } else {
            await setDoc(hwRef, hwPayload);
            await addLog('hw_add', pair.subject, pair);
          }
          openPairModal(pair);
          refresh();
        } catch (e) {
          console.error(e);
          alert('Ошибка: ' + (e.code === 'permission-denied' ? 'Нет прав' : e.message));
          saveBtn.textContent = 'Попробовать снова';
          saveBtn.disabled = false;
        }
      });
    }

    // ==== ПАНЕЛЬ АДМИНА ====
    if (isAdmin()) {
      const panel = document.createElement('div');
      panel.id = 'admin-panel';
      panel.className = 'admin-panel';
      panel.innerHTML = `
        <h3>🛠 Панель админа</h3>
        <button id="adm-cancel" class="admin-btn"></button>
        <input id="adm-room" class="admin-input" placeholder="Новая аудитория (напр. 8105)">
        <button id="adm-room-save" class="admin-btn">🚪 Поменять аудиторию</button>
        <button id="adm-room-reset" class="admin-btn">↩️ Вернуть аудиторию</button>
        <button id="adm-exam" class="admin-btn exam"></button>
        <button id="adm-hw-del" class="admin-btn danger" style="${hwData ? '' : 'display:none'}">🗑 Удалить ДЗ</button>
        <button id="adm-logs" class="admin-btn">📜 Логи изменений</button>
        <div id="adm-logs-box" class="admin-logs" style="display:none"></div>
      `;
      document.getElementById('modal').appendChild(panel);

      const cancelBtn = panel.querySelector('#adm-cancel');
      cancelBtn.textContent = (ovData && ovData.cancelled) ? '✅ Вернуть пару' : '⛔ Отменить пару';
      cancelBtn.addEventListener('click', async () => {
        const newVal = !(ovData && ovData.cancelled);
        await setDoc(ovRef, {
          weekNumber, pairId: pair.id,
          cancelled: newVal,
          note: (ovData && ovData.note) || null,
          room: (ovData && ovData.room) || null,
          updatedBy: currentUserProfile.uid,
          updatedByFio: currentUserProfile.fio,
          updatedAt: Date.now()
        }, { merge: true });
        await addLog(newVal ? 'pair_cancel' : 'pair_uncancel', pair.subject, pair);
        openPairModal(pair);
        refresh();
      });

      panel.querySelector('#adm-room-save').addEventListener('click', async () => {
        const newRoom = panel.querySelector('#adm-room').value.trim();
        if (!newRoom) return alert('Введи аудиторию');
        await setDoc(ovRef, {
          weekNumber, pairId: pair.id,
          cancelled: (ovData && ovData.cancelled) || false,
          room: newRoom,
          note: `Занятие перенесено в ауд. ${newRoom}`,
          updatedBy: currentUserProfile.uid,
          updatedByFio: currentUserProfile.fio,
          updatedAt: Date.now()
        }, { merge: true });
        await addLog('room_change', `${pair.subject} → ауд. ${newRoom}`, pair);
        openPairModal(pair);
        refresh();
      });

      panel.querySelector('#adm-room-reset').addEventListener('click', async () => {
        await setDoc(ovRef, {
          weekNumber, pairId: pair.id,
          cancelled: (ovData && ovData.cancelled) || false,
          room: null,
          note: null,
          updatedBy: currentUserProfile.uid,
          updatedByFio: currentUserProfile.fio,
          updatedAt: Date.now()
        }, { merge: true });
        await addLog('room_reset', pair.subject, pair);
        openPairModal(pair);
        refresh();
      });

      const examBtn = panel.querySelector('#adm-exam');
      examBtn.textContent = (ovData && ovData.exam) ? '🏆 Убрать контрольную' : '🏆 Контрольная работа';
      examBtn.addEventListener('click', async () => {
        const newVal = !(ovData && ovData.exam);
        await setDoc(ovRef, {
          weekNumber, pairId: pair.id,
          cancelled: (ovData && ovData.cancelled) || false,
          room: (ovData && ovData.room) || null,
          note: (ovData && ovData.note) || null,
          exam: newVal,
          updatedBy: currentUserProfile.uid,
          updatedByFio: currentUserProfile.fio,
          updatedAt: Date.now()
        }, { merge: true });
        await addLog(newVal ? 'exam_set' : 'exam_unset', pair.subject, pair);
        openPairModal(pair);
        refresh();
      });

      const hwDelBtn = panel.querySelector('#adm-hw-del');
      hwDelBtn.addEventListener('click', async () => {
        if (!confirm('Удалить ДЗ по этой паре?')) return;
        await deleteDoc(hwRef);
        await addLog('hw_delete', pair.subject, pair);
        openPairModal(pair);
        refresh();
      });

      panel.querySelector('#adm-logs').addEventListener('click', async () => {
        const box = panel.querySelector('#adm-logs-box');
        if (box.style.display !== 'none') { box.style.display = 'none'; return; }
        box.style.display = 'block';
        box.innerHTML = '<div class="admin-log-item">Загрузка...</div>';
        try {
          const q = query(collection(db, 'logs'), orderBy('timestamp', 'desc'), limit(50));
          const lSnap = await getDocs(q);
          box.innerHTML = '';
          if (lSnap.empty) { box.innerHTML = '<div class="admin-log-item">Логи пусты</div>'; return; }
          lSnap.forEach(d => {
            const l = d.data();
            const div = document.createElement('div');
            div.className = 'admin-log-item';
            div.innerHTML = `<div class="log-time">${new Date(l.timestamp).toLocaleString('ru-RU')} · ${l.userFio || '—'}</div><div>${LOG_NAMES[l.action] || l.action}: ${l.details || ''} (нед. ${l.weekNumber})</div>`;
            box.appendChild(div);
          });
        } catch (e) {
          box.innerHTML = '<div class="admin-log-item">Ошибка загрузки логов</div>';
          console.error(e);
        }
      });
    }
  } catch (e) {
    console.error(e);
    modalBody.innerHTML = '<div style="color:#ef4444">Ошибка загрузки ДЗ</div>';
  }

  document.getElementById('modal').classList.remove('hidden');
}

// ==== КОНТЕНТ: ИНФО И УЧЕБНИКИ (Firestore + конструктор) ====
let CONTENT = { info: null, books: null };
const escAttr = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
async function loadContent() {
  try {
    const [i, b] = await Promise.all([
      getDoc(doc(db, 'content', 'info')),
      getDoc(doc(db, 'content', 'books'))
    ]);
    CONTENT.info = i.exists() ? (i.data().items || []) : null;
    CONTENT.books = b.exists() ? (b.data().groups || {}) : null;
  } catch (e) {
    console.error('Ошибка загрузки контента:', e);
  }
}
const getInfoItems = () => CONTENT.info || (DATA.info && DATA.info.items) || [];
const getBooksGroups = () => CONTENT.books || DATA.books || {};

function infoEditRow(it) {
  const row = document.createElement('div');
  row.className = 'content-edit-row';
  row.innerHTML = `
    <input type="date" class="admin-input ce-date" value="${escAttr(it.date)}">
    <textarea class="admin-input ce-text" placeholder="Текст объявления">${escAttr(it.text)}</textarea>
    <button class="admin-btn danger ce-del">🗑 Удалить объявление</button>`;
  row.querySelector('.ce-del').addEventListener('click', () => row.remove());
  return row;
}
async function saveInfo() {
  const items = [];
  document.querySelectorAll('#info-edit .content-edit-row').forEach(r => {
    const text = r.querySelector('.ce-text').value.trim();
    if (!text) return;
    const dateVal = r.querySelector('.ce-date').value || '';
    const prevMatch = (CONTENT.info || []).find(p => p.text === text && (p.date || '') === dateVal);
    items.push({ date: dateVal, text, ts: prevMatch ? (prevMatch.ts || 0) : Date.now() });
  });
  try {
    await setDoc(doc(db, 'content', 'info'), { items, updatedAt: Date.now(), updatedBy: currentUserProfile.uid });
    CONTENT.info = items;
    await addLog('info_update', `объявлений: ${items.length}`, null);
    renderInfo(false);
  } catch (e) {
    console.error(e);
    alert('Ошибка сохранения: ' + (e.code === 'permission-denied' ? 'нет прав' : e.message));
  }
}
function bookEditRow(b) {
  const row = document.createElement('div');
  row.className = 'content-edit-row';
  row.innerHTML = `
    <input class="admin-input ce-title" placeholder="Название книги/файла" value="${escAttr(b.title)}">
    <input class="admin-input ce-url" placeholder="Ссылка (https://…)" value="${escAttr(b.url)}">
    <button class="admin-btn danger ce-del">🗑 Убрать книгу</button>`;
  row.querySelector('.ce-del').addEventListener('click', () => row.remove());
  return row;
}
function bookEditGroup(subj, books) {
  const g = document.createElement('div');
  g.className = 'content-edit-group';
  g.innerHTML = `
    <input class="admin-input ce-subject" placeholder="Предмет" value="${escAttr(subj)}">
    <div class="ce-books"></div>
    <button class="admin-btn ce-addbook">➕ Добавить книгу</button>
    <button class="admin-btn danger ce-delgroup">🗑 Удалить предмет</button>`;
  const list = g.querySelector('.ce-books');
  (books || []).forEach(b => list.appendChild(bookEditRow(b)));
  g.querySelector('.ce-addbook').addEventListener('click', () => list.appendChild(bookEditRow({ title: '', url: '' })));
  g.querySelector('.ce-delgroup').addEventListener('click', () => g.remove());
  return g;
}
async function saveBooks() {
  const groups = {};
  document.querySelectorAll('#books-edit .content-edit-group').forEach(g => {
    const subj = g.querySelector('.ce-subject').value.trim();
    if (!subj) return;
    const arr = [];
    g.querySelectorAll('.ce-books .content-edit-row').forEach(r => {
      const title = r.querySelector('.ce-title').value.trim();
      const url = r.querySelector('.ce-url').value.trim();
      if (title && url) arr.push({ title, url });
    });
    groups[subj] = arr;
  });
  try {
    await setDoc(doc(db, 'content', 'books'), { groups, updatedAt: Date.now(), updatedBy: currentUserProfile.uid });
    CONTENT.books = groups;
    await addLog('books_update', `предметов: ${Object.keys(groups).length}`, null);
    renderBooks(false);
  } catch (e) {
    console.error(e);
    alert('Ошибка сохранения: ' + (e.code === 'permission-denied' ? 'нет прав' : e.message));
  }
}

// ==== МОДАЛКА КНИГ ====
function renderBooks(editMode = false) {
  const body = document.getElementById('books-body');
  body.innerHTML = '';
  const groups = getBooksGroups();
  if (isAdmin()) {
    const toggle = document.createElement('button');
    toggle.className = 'admin-btn';
    toggle.textContent = editMode ? '👁 Режим просмотра' : '✏️ Редактировать';
    toggle.addEventListener('click', () => renderBooks(!editMode));
    body.appendChild(toggle);
  }
  if (editMode && isAdmin()) {
    const wrap = document.createElement('div');
    wrap.id = 'books-edit';
    Object.keys(groups).forEach(subj => wrap.appendChild(bookEditGroup(subj, groups[subj])));
    body.appendChild(wrap);
    const addGroup = document.createElement('button');
    addGroup.className = 'admin-btn';
    addGroup.textContent = '➕ Добавить предмет';
    addGroup.addEventListener('click', () => wrap.appendChild(bookEditGroup('', [])));
    body.appendChild(addGroup);
    const save = document.createElement('button');
    save.className = 'auth-btn';
    save.style.width = '100%';
    save.style.marginTop = '8px';
    save.textContent = '💾 Сохранить учебники';
    save.addEventListener('click', saveBooks);
    body.appendChild(save);
    return;
  }
  const subjects = Object.keys(groups);
  if (subjects.length === 0) {
    body.textContent = 'Список учебников пуст';
    return;
  }
  subjects.forEach(subject => {
    const group = document.createElement('div');
    group.className = 'book-group';
    const h = document.createElement('h3');
    h.textContent = subject;
    group.appendChild(h);
    (groups[subject] || []).forEach(b => {
      const a = document.createElement('a');
      a.className = 'book-link';
      a.href = b.url;
      a.target = '_blank';
      a.rel = 'noopener';
      a.textContent = b.title || 'Скачать';
      group.appendChild(a);
    });
    body.appendChild(group);
  });
}

// ==== МОДАЛКА ИНФО ====
function linkify(text) {
  const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const urlRe = /(https?:\/\/[^\s<]+|www\.[^\s<]+)/g;
  let out = '', last = 0, m;
  while ((m = urlRe.exec(text)) !== null) {
    out += esc(text.slice(last, m.index));
    let url = m[0];
    let trail = '';
    const tm = url.match(/[.,;:!?)]+$/);
    if (tm) { trail = tm[0]; url = url.slice(0, -trail.length); }
    const href = url.startsWith('http') ? url : 'https://' + url;
    out += `<a href="${href}" target="_blank" rel="noopener" class="info-link">${esc(url)}</a>` + esc(trail);
    last = m.index + m[0].length;
  }
  out += esc(text.slice(last));
  return out;
}
function renderInfo(editMode = false) {
  const body = document.getElementById('info-body');
  body.innerHTML = '';
  const items = getInfoItems();
  if (isAdmin()) {
    const toggle = document.createElement('button');
    toggle.className = 'admin-btn';
    toggle.textContent = editMode ? '👁 Режим просмотра' : '✏️ Редактировать';
    toggle.addEventListener('click', () => renderInfo(!editMode));
    body.appendChild(toggle);
  }
  if (editMode && isAdmin()) {
    const wrap = document.createElement('div');
    wrap.id = 'info-edit';
    items.forEach(it => wrap.appendChild(infoEditRow(it)));
    body.appendChild(wrap);
    const add = document.createElement('button');
    add.className = 'admin-btn';
    add.textContent = '➕ Добавить объявление';
    add.addEventListener('click', () => wrap.appendChild(infoEditRow({ date: '', text: '' })));
    body.appendChild(add);
    const save = document.createElement('button');
    save.className = 'auth-btn';
    save.style.width = '100%';
    save.style.marginTop = '8px';
    save.textContent = '💾 Сохранить информацию';
    save.addEventListener('click', saveInfo);
    body.appendChild(save);
    return;
  }
  if (items.length === 0) {
    body.textContent = 'Пока ничего важного';
    return;
  }
  items.forEach(item => {
    const el = document.createElement('div');
    el.className = 'info-item';
    if (item.date) {
      const d = document.createElement('div');
      d.className = 'info-date';
      d.textContent = item.date;
      el.appendChild(d);
    }
    const t = document.createElement('div');
    t.className = 'info-text';
    t.innerHTML = linkify(item.text);
    el.appendChild(t);
    body.appendChild(el);
  });
}

// ==== МОДАЛКА ВАРИАНТОВ ====
function renderVariants() {
  const body = document.getElementById('variants-body');
  body.innerHTML = '';
  const items = (DATA.variants && DATA.variants.items) || [];
  if (items.length === 0) {
    body.textContent = 'Список пуст';
    return;
  }
  const table = document.createElement('table');
  table.className = 'variants-table';
  const thead = document.createElement('thead');
  thead.innerHTML = '<tr><th>№</th><th>Фамилия</th><th>Имя</th></tr>';
  table.appendChild(thead);
  const tbody = document.createElement('tbody');
  items.forEach(it => {
    const tr = document.createElement('tr');
    tr.innerHTML = `<td class="num">${it.n}</td><td>${it.last}</td><td>${it.first}</td>`;
    tbody.appendChild(tr);
  });
  table.appendChild(tbody);
  body.appendChild(table);
}

// ==== ЗАКРЫТИЕ МОДАЛОК ====
function closeModalById(id) {
  document.getElementById(id).classList.add('hidden');
}
document.querySelectorAll('[data-close]').forEach(btn => {
  btn.addEventListener('click', () => closeModalById(btn.dataset.close));
});
document.querySelectorAll('.modal').forEach(modal => {
  modal.addEventListener('click', e => {
    if (e.target === modal) modal.classList.add('hidden');
  });
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    document.querySelectorAll('.modal').forEach(m => m.classList.add('hidden'));
  }
});

// ==== МЕНЮ (DRAWER) ====
function createMenu() {
  const actions = document.querySelector('.header-actions');
  if (!actions || document.getElementById('burger-btn')) return;

  const burger = document.createElement('button');
  burger.className = 'icon-btn';
  burger.id = 'burger-btn';
  burger.title = 'Меню';
  burger.textContent = '☰';
  actions.appendChild(burger);

  const backdrop = document.createElement('div');
  backdrop.id = 'drawer-backdrop';
  document.body.appendChild(backdrop);

  const drawer = document.createElement('div');
  drawer.id = 'drawer';
  drawer.className = 'drawer';
  drawer.innerHTML = `
    <div class="drawer-head"><span>Меню</span><button id="drawer-close">×</button></div>
    <button class="drawer-item" data-menu="links">🔗 Полезные ссылки</button>
    <button class="drawer-item" data-menu="variants">🎓 Варианты и фамилии</button>
    <button class="drawer-item" data-menu="info">❗ Важная информация</button>
    <button class="drawer-item" data-menu="books">📚 Учебники</button>
    <button class="drawer-item" data-menu="attendance">📋 Посещаемость</button>
<button class="drawer-item" data-menu="grades">📗 Зачёты</button>
    <button class="drawer-item" data-menu="auth">🔑 Вход / Регистрация</button>
    <button class="drawer-item drawer-games" data-menu="games">🎮 Игры</button>
  `;
  document.body.appendChild(drawer);

  const open = () => { drawer.classList.add('open'); backdrop.classList.add('open'); };
  const close = () => { drawer.classList.remove('open'); backdrop.classList.remove('open'); };

  burger.addEventListener('click', open);
  backdrop.addEventListener('click', close);
  drawer.querySelector('#drawer-close').addEventListener('click', close);
  document.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });

  drawer.querySelectorAll('.drawer-item').forEach(btn => {
    btn.addEventListener('click', async () => {
      const kind = btn.dataset.menu;
      close();
      if (kind === 'links') document.getElementById('links-modal').classList.remove('hidden');
      if (kind === 'variants') { renderVariants(); document.getElementById('variants-modal').classList.remove('hidden'); }
      if (kind === 'info') { await loadContent(); renderInfo(); document.getElementById('info-modal').classList.remove('hidden'); }
      if (kind === 'books') { await loadContent(); renderBooks(); document.getElementById('books-modal').classList.remove('hidden'); }
      if (kind === 'attendance') openAttendance();
if (kind === 'grades') {
  try {
    const m = await import('./grades.js');
    await m.openGrades({
      db, isAdmin,
      uid: currentUserProfile ? currentUserProfile.uid : '',
      fio: currentUserProfile ? currentUserProfile.fio : '',
      schedule: DATA.schedule,
      variants: DATA.variants
    });
  } catch (e) { alert('Не удалось открыть зачёты: ' + (e.message || e)); }
}
      if (kind === 'auth') { if (!authOverlay) authOverlay = buildAuthScreen(); }
      if (kind === 'games') window.location.href = './games/';
    });
  });
}
createMenu();

// ==== КНОПКИ ====
document.getElementById('books-btn').addEventListener('click', () => {
  renderBooks();
  document.getElementById('books-modal').classList.remove('hidden');
});
document.getElementById('info-btn').addEventListener('click', () => {
  renderInfo();
  document.getElementById('info-modal').classList.remove('hidden');
});
document.getElementById('links-btn').addEventListener('click', () => {
  document.getElementById('links-modal').classList.remove('hidden');
});
document.getElementById('variants-btn').addEventListener('click', () => {
  renderVariants();
  document.getElementById('variants-modal').classList.remove('hidden');
});
document.getElementById('prev-week').addEventListener('click', () => {
  currentWeekOffset -= 1;
  refresh();
});
document.getElementById('next-week').addEventListener('click', () => {
  currentWeekOffset += 1;
  refresh();
});
document.getElementById('today-week').addEventListener('click', () => {
  currentWeekOffset = 0;
  refresh();
});

// ==== ФИЛЬТР ПОДГРУППЫ ====
function initSubgroupFilter() {
  if (initSubgroupFilter.done) return;
  initSubgroupFilter.done = true;
  const btns = document.querySelectorAll('.sg-btn');
  btns.forEach(btn => {
    if (btn.dataset.sg === subgroupFilter) btn.classList.add('active');
    else btn.classList.remove('active');
    btn.addEventListener('click', () => {
      subgroupFilter = btn.dataset.sg;
      localStorage.setItem('subgroup', subgroupFilter);
      btns.forEach(b => b.classList.toggle('active', b.dataset.sg === subgroupFilter));
      refresh();
    });
  });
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

// ==== УВЕДОМЛЕНИЯ ====
const NOTIFY_ACTIONS = ['hw_add','hw_update','hw_delete','pair_cancel','pair_uncancel','room_change','room_reset','exam_set','exam_unset','info_update','books_update','announce'];
let bellBtn = null;

const bellKey = suffix => currentUserProfile ? `bell_${suffix}_${currentUserProfile.uid}` : null;

async function fetchRecentLogs() {
  const q = query(collection(db, 'logs'), orderBy('timestamp', 'desc'), limit(20));
  const snap = await getDocs(q);
  const items = [];
  snap.forEach(d => items.push(d.data()));
  return items.filter(l => NOTIFY_ACTIONS.includes(l.action) && l.userUid !== currentUserProfile.uid);
}

function updateBellBadge(count) {
  if (!bellBtn) return;
  let badge = bellBtn.querySelector('.bell-badge');
  if (count > 0) {
    if (!badge) {
      badge = document.createElement('span');
      badge.className = 'bell-badge';
      bellBtn.appendChild(badge);
    }
    badge.textContent = count > 9 ? '9+' : count;
  } else if (badge) badge.remove();
}

function ensureUserChipPlaceholder() {
  if (document.getElementById('user-chip')) return;
  const actions = document.querySelector('.header-actions');
  if (!actions) return;
  const chip = document.createElement('button');
  chip.id = 'user-chip';
  chip.className = 'icon-btn chip-loading';
  chip.textContent = '👤';
  chip.disabled = true;
  actions.appendChild(chip);
}

function createBellButton() {
  if (bellBtn) return;
  const actions = document.querySelector('.header-actions');
  if (!actions) return;
  bellBtn = document.createElement('button');
  bellBtn.className = 'icon-btn';
  bellBtn.id = 'bell-btn';
  bellBtn.title = 'Уведомления';
  bellBtn.textContent = '🔔';
  bellBtn.addEventListener('click', openBellModal);
  actions.insertBefore(bellBtn, actions.firstChild);

  if (!document.getElementById('bells-btn')) {
    const bellsBtn = document.createElement('button');
    bellsBtn.className = 'icon-btn';
    bellsBtn.id = 'bells-btn';
    bellsBtn.title = 'Расписание звонков';
    bellsBtn.textContent = '🕐';
    bellsBtn.addEventListener('click', openBellsModal);
    bellBtn.after(bellsBtn);
  }
}

async function openBellModal() {
  const old = document.getElementById('bell-modal');
  if (old) old.remove();
  const items = await fetchRecentLogs();
  localStorage.setItem(bellKey('read'), String(Date.now()));
  updateBellBadge(0);

  const modal = document.createElement('div');
  modal.className = 'modal';
  modal.id = 'bell-modal';
  modal.innerHTML = `
    <div class="modal-content">
      <button class="modal-close" data-bell-close>×</button>
      <h2>🔔 Последние обновления</h2>
      <div class="bell-list"></div>
    </div>`;
  const list = modal.querySelector('.bell-list');
  if (items.length === 0) {
    list.innerHTML = '<div style="color:var(--muted);font-size:14px;">Новых обновлений нет</div>';
  } else {
    items.forEach(l => {
      const row = document.createElement('div');
      row.className = 'info-item';
      const when = document.createElement('div');
      when.className = 'info-date';
      when.textContent = new Date(l.timestamp).toLocaleString('ru-RU') + ' · ' + (l.userFio || '—');
      const txt = document.createElement('div');
      txt.className = 'info-text';
      txt.textContent = (LOG_NAMES[l.action] || l.action)
        + (l.details ? ': ' + l.details : '')
        + (l.action === 'announce' ? '' : ' (нед. ' + l.weekNumber + ')');
      row.appendChild(when); row.appendChild(txt);
      list.appendChild(row);
    });
  }
  document.body.appendChild(modal);
  if (isAdmin()) {
    const box = document.createElement('div');
    const ta = document.createElement('textarea');
    ta.className = 'admin-input';
    ta.placeholder = 'Текст объявления для всей группы';
    ta.style.cssText = 'width:100%;min-height:60px;resize:vertical;margin-bottom:8px;';
    const btn = document.createElement('button');
    btn.className = 'auth-btn';
    btn.style.width = '100%';
    btn.textContent = '📣 Отправить всем';
    btn.addEventListener('click', async () => {
      const text = ta.value.trim();
      if (!text) return;
      btn.disabled = true; btn.textContent = 'Отправка…';
      try {
        await addLog('announce', text, null);
        modal.remove();
        openBellModal();
      } catch (e) {
        btn.disabled = false; btn.textContent = '📣 Отправить всем';
        alert('Не отправилось: ' + (e.code === 'permission-denied' ? 'нет прав' : e.message));
      }
    });
    box.appendChild(ta); box.appendChild(btn);
    box.style.marginBottom = '12px';
    modal.querySelector('.modal-content').insertBefore(box, list);
  }
  modal.querySelector('[data-bell-close]').addEventListener('click', () => modal.remove());
  modal.addEventListener('click', e => { if (e.target === modal) modal.remove(); });
}

function showNotifyToast(items) {
  const toast = document.createElement('div');
  toast.className = 'notify-toast';
  const preview = items.slice(0, 3).map(l => `<div>• ${LOG_NAMES[l.action] || l.action}${l.details ? ': ' + l.details : ''}</div>`).join('');
  const more = items.length > 3 ? `<div style="opacity:.7">…и ещё ${items.length - 3}</div>` : '';
  toast.innerHTML = `
    <div class="notify-toast-head"><span>🔔 Новое с твоего последнего визита (${items.length})</span><button class="notify-toast-close">×</button></div>
    <div class="notify-toast-body">${preview}${more}</div>
    <button class="notify-toast-all">Показать все</button>`;
  document.body.appendChild(toast);
  const remove = () => toast.remove();
  toast.querySelector('.notify-toast-close').addEventListener('click', remove);
  toast.querySelector('.notify-toast-all').addEventListener('click', () => { remove(); openBellModal(); });
  setTimeout(remove, 12000);
}

async function checkNotifications() {
  if (!currentUserProfile) return;
  createBellButton();
  checkLeaderboard();
  try {
    const items = await fetchRecentLogs();

    const readRaw = localStorage.getItem(bellKey('read'));
    const lastRead = readRaw ? Number(readRaw) : Date.now();
    if (!readRaw) localStorage.setItem(bellKey('read'), String(Date.now()));
    updateBellBadge(items.filter(l => l.timestamp > lastRead).length);

    const visitRaw = localStorage.getItem(bellKey('visit'));
    if (visitRaw) {
      const sinceVisit = items.filter(l => l.timestamp > Number(visitRaw));
      if (sinceVisit.length > 0) showNotifyToast(sinceVisit);
    }
    localStorage.setItem(bellKey('visit'), String(Date.now()));
  } catch (e) {
    console.error('Ошибка уведомлений:', e);
  }
}

// ==== РАСПИСАНИЕ ЗВОНКОВ ====
const BELLS = [
  { num: 1, start: '08:00', end: '09:35' },
  { num: 2, start: '09:45', end: '11:20' },
  { num: 3, start: '11:45', end: '13:20' },
  { num: 4, start: '13:30', end: '15:05' },
  { num: 5, start: '15:30', end: '17:05' },
  { num: 6, start: '17:15', end: '18:50' }
];

function renderBellsRows(container) {
  const now = nowMinutes();
  container.innerHTML = BELLS.map(b => {
    const s = timeToMinutes(b.start);
    const e = timeToMinutes(b.end);
    let cls = 'bell-row';
    let bar = '';
    if (now >= s && now < e) {
      const progress = Math.round(((now - s) / (e - s)) * 100);
      cls += ' current';
      bar = `<div class="bell-progress" style="width:${progress}%"></div>`;
    } else if (now >= e) {
      cls += ' past';
    }
    return `<div class="${cls}">${bar}<span class="bell-num">${b.num} пара</span><span class="bell-time">${b.start} – ${b.end}</span></div>`;
  }).join('');
}
function openBellsModal() {
  const old = document.getElementById('bells-modal');
  if (old) old.remove();
  const modal = document.createElement('div');
  modal.className = 'modal';
  modal.id = 'bells-modal';
  modal.innerHTML = `<div class="modal-content"> <button class="modal-close" data-bells-close>×</button> <h2>🕐 Расписание звонков</h2> <div class="bells-list"></div> </div>`;
  document.body.appendChild(modal);
  const list = modal.querySelector('.bells-list');
  renderBellsRows(list);
  // живое обновление каждые 30 секунд, пока модалка открыта
  const timer = setInterval(() => {
    if (!document.getElementById('bells-modal')) { clearInterval(timer); return; }
    renderBellsRows(list);
  }, 30000);
  modal.querySelector('[data-bells-close]').addEventListener('click', () => modal.remove());
  modal.addEventListener('click', e => { if (e.target === modal) modal.remove(); });
}
// ==== СТИЛИ ====
const STYLE_FILES = [
  './styles/classic.js',
  './styles/blueprint.js',
  './styles/notebook.js',
  './styles/neon.js',
  './styles/samurai.js',
  './styles/pixels.js'
];
let STYLES = [];
let appliedStyleKeys = [];

async function loadStyles() {
  STYLES = await Promise.all(STYLE_FILES.map(p => import(p).then(m => m.default)));
  try { localStorage.setItem('styles_cache_v1', JSON.stringify(STYLES)); } catch (e) {}
}
function loadStylesFromCache() {
  try {
    const raw = localStorage.getItem('styles_cache_v1');
    if (raw) { STYLES = JSON.parse(raw); return true; }
  } catch (e) {}
  return false;
}

function applyStyle(id) {
  const st = STYLES.find(s => s.id === id) || STYLES[0];
  if (!st) return;
  const mode = document.body.classList.contains('dark') ? 'dark' : 'light';
  appliedStyleKeys.forEach(k => document.body.style.removeProperty(k));
  appliedStyleKeys = [];
  const vars = st[mode] || st.light || {};
  for (const [k, v] of Object.entries(vars)) {
    document.body.style.setProperty(k, v);
    appliedStyleKeys.push(k);
  }
  let tag = document.getElementById('style-extra');
  if (!tag) { tag = document.createElement('style'); tag.id = 'style-extra'; document.head.appendChild(tag); }
  tag.textContent = st.extraCss || '';
  document.body.dataset.style = st.id;
  localStorage.setItem('style', st.id);
  document.querySelectorAll('.style-row').forEach(r => {
    r.classList.toggle('active', r.dataset.style === st.id);
  });
}

function createStyleButton() {
  const themeBtn = document.getElementById('theme-toggle');
  if (!themeBtn || document.getElementById('style-btn')) return;
  const col = document.createElement('div');
  col.className = 'header-left-col';
  themeBtn.parentNode.insertBefore(col, themeBtn);
  col.appendChild(themeBtn);
  const btn = document.createElement('button');
  btn.className = 'icon-btn';
  btn.id = 'style-btn';
  btn.title = 'Стили оформления';
  btn.textContent = '🎨';
  btn.addEventListener('click', openStylePicker);
  col.appendChild(btn);
}

async function openStylePicker() {
  const old = document.getElementById('style-modal');
  if (old) old.remove();
  if (STYLES.length === 0) await loadStyles();
  const modal = document.createElement('div');
  modal.className = 'modal';
  modal.id = 'style-modal';
  const rows = STYLES.map(s => `
    <button class="style-row" data-style="${s.id}">
      <span class="style-swatches">${s.preview.map(c => `<i style="background:${c}"></i>`).join('')}</span>
      <span class="style-name">${s.name}</span>
      <span class="style-check">✓</span>
    </button>`).join('');
  modal.innerHTML = `
    <div class="modal-content">
      <button class="modal-close" data-style-close>×</button>
      <h2>🎨 Стили оформления</h2>
      <div class="style-list">${rows}</div>
      <div style="font-size:12px;color:var(--muted);margin-top:10px;">Стиль применяется сразу и сохраняется на этом устройстве.</div>
    </div>`;
  document.body.appendChild(modal);
  modal.querySelector('[data-style-close]').addEventListener('click', () => modal.remove());
  modal.addEventListener('click', e => { if (e.target === modal) modal.remove(); });
  modal.querySelectorAll('.style-row').forEach(row => {
    row.addEventListener('click', () => applyStyle(row.dataset.style));
  });
  applyStyle(localStorage.getItem('style') || 'classic');
}

createStyleButton();
document.getElementById('theme-toggle').addEventListener('click', () => {
  applyStyle(localStorage.getItem('style') || 'classic');
});

// ==== ПОСЕЩАЕМОСТЬ ====
// Составы подгрупп по номерам вариантов (из variants.json)
const SUBGROUP_MEMBERS = {
  1: [1, 2, 4, 5, 6, 8, 9, 11, 12, 13, 16, 21],
  2: [3, 7, 10, 14, 15, 17, 18, 19, 20, 22, 23, 24, 25]
};
function getAttList(subgroup) {
  const items = (DATA.variants && DATA.variants.items) || [];
  let list = [...items].sort((a, b) => a.n - b.n).map(it => ({ id: it.n, fio: `${it.last} ${it.first}` }));
  if (subgroup === 1 || subgroup === 2) {
    const members = SUBGROUP_MEMBERS[subgroup] || [];
    list = list.filter(u => members.includes(u.id));
  }
  return list;
}

function weekNumberOf(date) {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const start = new Date(d.getFullYear(), START_OF_SEMESTER.month, START_OF_SEMESTER.day);
  if (d < start) start.setFullYear(start.getFullYear() - 1);
  return Math.floor((d - start) / (7 * 86400000)) + 1;
}

function getPairsForDate(dateStr) {
  const d = new Date(dateStr + 'T00:00:00');
  const dayKey = JS_DAY_TO_KEY[d.getDay()];
  const parity = getParity(weekNumberOf(d));
  return (DATA.schedule && DATA.schedule[parity] && DATA.schedule[parity][dayKey]) || [];
}

function applyAttClasses(opts) {
  if (!opts) return;
  const checked = opts.querySelector('input:checked');
  const val = checked ? checked.value : null;
  const sq = opts.querySelector('.att-sq');
  const duo = opts.querySelector('.att-duo');
  if (!sq || !duo) return;
  sq.classList.toggle('on-present', val === 'present');
  duo.querySelector('[data-val="absent"]').classList.toggle('on-absent', val === 'absent');
  duo.querySelector('[data-val="excused"]').classList.toggle('on-excused', val === 'excused');
  duo.classList.toggle('duo-sel', val === 'absent' || val === 'excused');
  duo.classList.toggle('sel-absent', val === 'absent');
  duo.classList.toggle('sel-excused', val === 'excused');
  opts.classList.toggle('has-sel', !!val);
}

async function openAttendance() {
  const old = document.getElementById('att-modal');
  if (old) old.remove();
  const t = new Date();
  const dateStr = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
  const modal = document.createElement('div');
  modal.className = 'modal';
  modal.id = 'att-modal';
  modal.innerHTML = `
    <div class="modal-content">
      <button class="modal-close" data-att-close>×</button>
      <h2>📋 Посещаемость</h2>
      <div style="margin:10px 0;"><input type="date" id="att-date" class="admin-input" value="${dateStr}"></div>
      <select id="att-pair" class="admin-input"></select>
      <div id="att-list" class="att-list"></div>
      ${isAdmin() ? '<button id="att-save" class="auth-btn" style="width:100%;margin-top:12px;">Сохранить отметки</button>' : ''}
    </div>`;
  document.body.appendChild(modal);
  modal.querySelector('[data-att-close]').addEventListener('click', () => modal.remove());
  modal.addEventListener('click', e => { if (e.target === modal) modal.remove(); });

  const dateInput = modal.querySelector('#att-date');
  const pairSelect = modal.querySelector('#att-pair');

  const refreshPairs = () => {
    const pairs = getPairsForDate(dateInput.value);
    pairSelect.innerHTML = '';
    if (pairs.length === 0) {
      const opt = document.createElement('option');
      opt.value = '';
      opt.textContent = 'В этот день пар нет';
      pairSelect.appendChild(opt);
    } else {
      pairs.forEach(p => {
        const opt = document.createElement('option');
        opt.value = p.id;
        opt.textContent = `${p.time} · ${p.subject}${p.subgroup ? ' (подгр. ' + p.subgroup + ')' : ''}`;
        pairSelect.appendChild(opt);
      });
    }
    renderAttendanceList(dateInput.value, pairSelect.value);
  };

  dateInput.addEventListener('change', refreshPairs);
  pairSelect.addEventListener('change', () => renderAttendanceList(dateInput.value, pairSelect.value));
  modal.querySelector('#att-list').addEventListener('change', e => {
    if (!e.target.matches('input[type="radio"]')) return;
    applyAttClasses(e.target.closest('.att-opts'));
  });
  const saveBtn = modal.querySelector('#att-save');
  if (saveBtn) saveBtn.addEventListener('click', () => saveAttendance(dateInput.value, pairSelect.value));
  refreshPairs();
}

async function renderAttendanceList(dateStr, pairId) {
  const list = document.getElementById('att-list');
  if (!list) return;
  if (!pairId) {
    list.innerHTML = '<div style="color:var(--muted);font-size:13px;">В этот день пар нет</div>';
    return;
  }
  list.innerHTML = '<div style="color:var(--muted);font-size:13px;">Загрузка…</div>';
  try {
const dayPairs = getPairsForDate(dateStr);
const pair = dayPairs.find(p => p.id === pairId);
const subgroup = pair ? (pair.subgroup || 0) : 0;
const users = getAttList(subgroup);
const snap = await getDoc(doc(db, 'attendance', `${dateStr}_${pairId}`));
    const data = snap.exists() ? snap.data() : { present: [], absent: [], excused: [] };
    list.innerHTML = '';
    const head = document.createElement('div');
    head.style.cssText = 'font-size:13px;color:var(--muted);margin-bottom:8px;';
    head.textContent = new Date(dateStr + 'T00:00:00').toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', weekday: 'long' }) + (subgroup ? ` · подгруппа ${subgroup}` : ' · вся группа');
    list.appendChild(head);
    users.forEach(u => {
      const row = document.createElement('div');
      row.className = 'att-row';
      const status = data.present?.includes(u.id) ? 'present'
        : data.absent?.includes(u.id) ? 'absent'
        : data.excused?.includes(u.id) ? 'excused' : null;
      if (isAdmin()) {
        row.innerHTML = `
          <span class="att-fio">${u.fio}</span>
          <span class="att-opts">
            <label class="att-sq" title="Был">
              <input type="radio" name="att_${u.id}" data-id="${u.id}" value="present" ${status === 'present' ? 'checked' : ''}>
              <svg viewBox="0 0 24 24"><path d="M5 13l4 4L19 7" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>
            </label>
            <span class="att-duo">
              <label class="att-half" data-val="absent" title="Не был">
                <input type="radio" name="att_${u.id}" data-id="${u.id}" value="absent" ${status === 'absent' ? 'checked' : ''}>
                <svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/></svg>
              </label>
              <label class="att-half" data-val="excused" title="Уважительная">
                <input type="radio" name="att_${u.id}" data-id="${u.id}" value="excused" ${status === 'excused' ? 'checked' : ''}>
                <svg viewBox="0 0 24 24"><path d="M7 3h7l4 4v14H7z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M14 3v4h4M10 12h5M10 16h5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>
              </label>
            </span>
          </span>`;
        applyAttClasses(row.querySelector('.att-opts'));
      } else {
        let statusHtml = '<span style="color:var(--muted);font-weight:600;font-size:13px;">— нет данных</span>';
        if (status === 'present') statusHtml = '<span style="color:#16a34a;font-weight:600;font-size:13px;">✅ был</span>';
        if (status === 'absent') statusHtml = '<span style="color:#dc2626;font-weight:600;font-size:13px;">❌ не был</span>';
        if (status === 'excused') statusHtml = '<span style="color:#d97706;font-weight:600;font-size:13px;">📄 уважительная</span>';
        row.innerHTML = `<span class="att-fio">${u.fio}</span>${statusHtml}`;
      }
      list.appendChild(row);
    });
  } catch (e) {
    console.error(e);
    list.innerHTML = '<div style="color:#ef4444;font-size:13px;">Ошибка загрузки</div>';
  }
}

async function saveAttendance(dateStr, pairId) {
  if (!pairId) return alert('Выбери пару');
  const present = [], absent = [], excused = [];
  document.querySelectorAll('#att-list input[type="radio"]:checked').forEach(r => {
    const id = Number(r.dataset.id);
    if (r.value === 'present') present.push(id);
    if (r.value === 'absent') absent.push(id);
    if (r.value === 'excused') excused.push(id);
  });
  try {
    await setDoc(doc(db, 'attendance', `${dateStr}_${pairId}`), {
      date: dateStr,
      pairId,
      present, absent, excused,
      updatedBy: currentUserProfile.uid,
      updatedByFio: currentUserProfile.fio,
      updatedAt: Date.now()
    });
    alert('Сохранено');
  } catch (e) {
    console.error(e);
    alert('Ошибка сохранения: ' + (e.code === 'permission-denied' ? 'нет прав' : e.message));
  }
}

// ==== БЕЙДЖИ НЕПРОСМОТРЕННОЙ ИНФОРМАЦИИ ====
const infoSeenKey = () => currentUserProfile ? `info_seen_${currentUserProfile.uid}` : null;
function getInfoItemsSafe() {
  if (typeof getInfoItems === 'function') return getInfoItems();
  return (DATA.info && DATA.info.items) || [];
}
function infoUnreadCount() {
  const key = infoSeenKey();
  if (!key) return 0;
  const seen = Number(localStorage.getItem(key) || 0);
  return getInfoItemsSafe().filter(it => (it.ts || 0) > seen).length;
}
function updateInfoBadges() {
  const count = infoUnreadCount();
  const burger = document.getElementById('burger-btn');
  if (burger) {
    let b = burger.querySelector('.info-badge');
    if (count > 0) {
      if (!b) { b = document.createElement('span'); b.className = 'bell-badge info-badge'; burger.appendChild(b); }
      b.textContent = count > 9 ? '9+' : count;
    } else if (b) b.remove();
  }
  const item = document.querySelector('.drawer-item[data-menu="info"]');
  if (item) {
    let b = item.querySelector('.drawer-badge');
    if (count > 0) {
      if (!b) { b = document.createElement('span'); b.className = 'drawer-badge'; item.appendChild(b); }
      b.textContent = count > 9 ? '9+' : count;
    } else if (b) b.remove();
  }
}
function markInfoSeen() {
  const key = infoSeenKey();
  if (!key) return;
  localStorage.setItem(key, String(Date.now()));
  updateInfoBadges();
}
function refreshInfoBadges() {
  if (typeof loadContent === 'function') loadContent().then(updateInfoBadges).catch(() => {});
  else updateInfoBadges();
}
onAuthStateChanged(auth, user => { if (user) refreshInfoBadges(); else updateInfoBadges(); });
setInterval(() => { if (currentUserProfile) refreshInfoBadges(); }, 60000);
document.addEventListener('click', e => {
  if (e.target.closest('[data-menu="info"], #info-btn')) markInfoSeen();
});
const infoBodyEl = document.getElementById('info-body');
if (infoBodyEl) new MutationObserver(() => markInfoSeen()).observe(infoBodyEl, { childList: true, subtree: true });
// ==== ТАБЛИЦА ЛИДЕРОВ: ЕЖЕНЕДЕЛЬНОЕ УВЕДОМЛЕНИЕ ====
const LB_TZ_MIN = 240; // UTC+4, граница — воскресенье 12:00
function lbWeekStart(ts) {
  const local = new Date(ts + LB_TZ_MIN * 60000);
  const day = local.getUTCDay();
  const sundayLocal = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() - day, 12, 0, 0);
  let start = sundayLocal - LB_TZ_MIN * 60000;
  if (start > ts) start -= 7 * 86400000;
  return start;
}
function checkLeaderboard() {
  if (!currentUserProfile) return;
  const ws = lbWeekStart(Date.now());
  const readKey = `lb_read_${currentUserProfile.uid}`;
  const toastKey = `lb_toast_${currentUserProfile.uid}`;
  const read = Number(localStorage.getItem(readKey) || 0);
  const item = document.querySelector('.drawer-item[data-menu="games"]');
  if (item) {
    let b = item.querySelector('.drawer-badge');
    if (ws > read) {
      if (!b) { b = document.createElement('span'); b.className = 'drawer-badge'; item.appendChild(b); }
      b.textContent = '1';
    } else if (b) b.remove();
  }
  const toasted = Number(localStorage.getItem(toastKey) || 0);
  if (!toasted) { localStorage.setItem(toastKey, String(ws)); return; }
  if (ws > toasted) {
    localStorage.setItem(toastKey, String(ws));
    const toast = document.createElement('div');
    toast.className = 'notify-toast';
    toast.innerHTML = `<div class="notify-toast-head"><span>🏆 Таблица лидеров обновлена</span><button class="notify-toast-close">×</button></div><div class="notify-toast-body">Новая неделя — новые рекорды. Загляни, кто наверху!</div><button class="notify-toast-all">Открыть таблицу</button>`;
    document.body.appendChild(toast);
    const remove = () => toast.remove();
    toast.querySelector('.notify-toast-close').addEventListener('click', remove);
    toast.querySelector('.notify-toast-all').addEventListener('click', () => { location.href = './games/?lb=1'; });
    setTimeout(remove, 12000);
  }
}

// ==== ОБНОВЛЕНИЕ ====
async function refresh(instant = false) {
  const weekNumber = getWeekNumber(currentWeekOffset);
  renderHeader(weekNumber);
  await renderSchedule(weekNumber, instant);
}

// ==== СТАРТ ====
(async function init() {
  const status = document.getElementById('status');
  createBellButton();
  ensureUserChipPlaceholder();
  // Фаза 1: мгновенный кадр из локального снапшота, без сети
  const snap = readDataSnapshot();
  if (snap) {
    DATA = snap.DATA;
    HW_CACHE = snap.HW_CACHE || {};
    OV_CACHE = snap.OV_CACHE || {};
    if (loadStylesFromCache()) applyStyle(localStorage.getItem('style') || 'classic');
    initSubgroupFilter();
    refresh(true);
    status.textContent = 'Показана сохранённая версия, обновляем…';
  }
  // Фаза 2: свежие данные фоном
  try {
    await loadAll();
    saveDataSnapshot();
    await loadStyles();
    applyStyle(localStorage.getItem('style') || 'classic');
    initSubgroupFilter();
    await refresh();
    status.textContent = `Обновлено: ${new Date().toLocaleTimeString('ru-RU')}`;
    setInterval(() => { refresh(); checkLeaderboard(); }, 60000);
  } catch (err) {
    console.error(err);
    status.textContent = snap ? 'Офлайн: показана сохранённая версия' : 'Ошибка загрузки: ' + err.message;
  }
})();
