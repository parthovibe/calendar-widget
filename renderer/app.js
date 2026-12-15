(() => {
  'use strict';

  const api = window.api;

  // -------------------------------------------------------------------------
  // Constants and small helpers
  // -------------------------------------------------------------------------
  const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const MONTHS_SHORT = MONTHS.map((m) => m.slice(0, 3));

  const SVG_OPEN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">';
  const ICONS = {
    prev: SVG_OPEN + '<path d="M15 18l-6-6 6-6"/></svg>',
    next: SVG_OPEN + '<path d="M9 18l6-6-6-6"/></svg>',
    sun: SVG_OPEN + '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
    moon: SVG_OPEN + '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>',
    locked: SVG_OPEN + '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>',
    unlocked: SVG_OPEN + '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 7.5-2"/></svg>',
    gear: SVG_OPEN + '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>',
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12l5 5 9-10"/></svg>',
    tasks: SVG_OPEN + '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8.5 12.2l2.3 2.3 4.7-5"/></svg>',
    sync: SVG_OPEN + '<path d="M21 12a9 9 0 0 1-15.5 6.2L3 16"/><path d="M3 12a9 9 0 0 1 15.5-6.2L21 8"/><path d="M21 3v5h-5M3 21v-5h5"/></svg>',
    close: SVG_OPEN + '<path d="M6 6l12 12M18 6L6 18"/></svg>',
    note: SVG_OPEN + '<path d="M5 6h14M5 12h14M5 18h9"/></svg>'
  };

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  const pad2 = (n) => String(n).padStart(2, '0');
  const ymd = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  function parseYmd(s) {
    const [y, m, d] = s.split('-').map(Number);
    return new Date(y, m - 1, d);
  }
  function addDaysKey(key, n) {
    const d = parseYmd(key);
    d.setDate(d.getDate() + n);
    return ymd(d);
  }
  const uid = () => (crypto.randomUUID ? crypto.randomUUID() : 'id-' + Date.now() + '-' + Math.random().toString(16).slice(2));
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  const HEX = /^#[0-9a-f]{6}$/i;
  const rgbOf = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  function textOn(hex) {
    const [r, g, b] = rgbOf(hex).map((v) => {
      v /= 255;
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.42 ? '#111827' : '#ffffff';
  }

  // -------------------------------------------------------------------------
  // State
  // -------------------------------------------------------------------------
  const DEFAULT_ACCENT_NAME = 'Default';
  const state = {
    items: [],
    settings: {
      theme: 'dark', weekStart: 0, weekend: [5, 6], clock24: false, autoStart: true, locked: false, bgOpacity: 1,
      desktopMode: 'attached', accent: '', holidayColor: '#e5484d', tasksPanel: false, showCompleted: false, lowMemory: true
    },
    google: { configured: false, clientId: '', connected: false, needsReconnect: false, syncing: false, email: '', lastSync: 0, lastError: '', calendars: [] }
  };
  const view = { y: 0, m: 0 };
  let dayMap = new Map();
  let holidayMap = new Map();
  let calById = new Map();
  let todayKey = ymd(new Date());
  let lastFocus = 0;
  let editSeq = 0; // counts every change made in this window
  let pendingSaves = 0;

  // -------------------------------------------------------------------------
  // Saving
  // -------------------------------------------------------------------------
  function saveItems() {
    editSeq++;
    pendingSaves++;
    Promise.resolve(api.saveItems(state.items))
      .catch(() => {})
      .finally(() => { pendingSaves--; });
  }

  function updateSetting(patch) {
    state.settings = { ...state.settings, ...patch };
    api.saveSettings(state.settings);
    applySettings();
  }

  // -------------------------------------------------------------------------
  // Items
  // -------------------------------------------------------------------------
  const findItem = (id) => state.items.find((i) => i.id === id);
  const isEditable = (cal) => !!cal && (cal.accessRole === 'owner' || cal.accessRole === 'writer');

  function calOf(it) {
    const id = it.g ? it.g.calId : it.calId;
    return id ? calById.get(id) || null : null;
  }

  function isHiddenItem(it) {
    const c = it.type === 'event' ? calOf(it) : null;
    return !!(c && c.hidden);
  }

  const visibleItems = () => state.items.filter((i) => !i.deleted && !isHiddenItem(i));
  const isReadOnlyItem = (it) => !!(it && it.g && (it.g.readonly || it.g.recurring));

  function rank(it) {
    if (it.type === 'event' && !it.time) return 0; // all-day events first
    if (it.time) return 1;                         // then anything with a time
    return 2;                                      // then tasks without a time
  }

  function sortItems(a, b) {
    return (
      rank(a) - rank(b) ||
      (a.time || '').localeCompare(b.time || '') ||
      (a.done ? 1 : 0) - (b.done ? 1 : 0) ||
      (a.createdAt || 0) - (b.createdAt || 0)
    );
  }

  function buildDayMap() {
    dayMap = new Map();
    holidayMap = new Map();
    for (const it of visibleItems()) {
      if (!it.date) continue;
      const last = it.type === 'event' && it.endDate && it.endDate > it.date ? it.endDate : it.date;
      const cal = it.type === 'event' ? calOf(it) : null;
      let key = it.date;
      for (let n = 0; key <= last && n < 62; n++) {
        if (!dayMap.has(key)) dayMap.set(key, []);
        dayMap.get(key).push(it);
        if (cal && cal.holiday) {
          if (!holidayMap.has(key)) holidayMap.set(key, []);
          holidayMap.get(key).push(it.title);
        }
        key = addDaysKey(key, 1);
      }
    }
    for (const list of dayMap.values()) list.sort(sortItems);
  }

  const itemsFor = (key) => dayMap.get(key) || [];

  function fmtTime(t) {
    const [h, m] = t.split(':').map(Number);
    if (state.settings.clock24) return `${pad2(h)}:${pad2(m)}`;
    const ap = h >= 12 ? 'PM' : 'AM';
    const h12 = h % 12 || 12;
    return m === 0 ? `${h12} ${ap}` : `${h12}:${pad2(m)} ${ap}`;
  }

  function fmtDateShort(key) {
    const d = parseYmd(key);
    return `${d.getDate()} ${MONTHS_SHORT[d.getMonth()]}`;
  }

  function relDate(key) {
    if (key === todayKey) return 'Today';
    if (key === addDaysKey(todayKey, 1)) return 'Tomorrow';
    if (key === addDaysKey(todayKey, -1)) return 'Yesterday';
    return fmtDateShort(key);
  }

  function touch(it) {
    it.updatedAt = Date.now();
  }

  function toggleDone(id) {
    const it = findItem(id);
    if (!it || it.type !== 'task') return;
    it.done = !it.done;
    touch(it);
    saveItems();
    refreshAll();
  }

  function toggleSubtask(taskId, subId) {
    const it = findItem(taskId);
    const s = it && (it.subtasks || []).find((x) => x.id === subId);
    if (!s) return;
    s.done = !s.done;
    touch(it);
    saveItems();
    refreshAll();
  }

  function refreshAll() {
    renderGrid();
    renderPanel();
    if (!$('#dayOv').hidden) renderDayList(dayKeyOpen);
  }

  // -------------------------------------------------------------------------
  // Clock
  // -------------------------------------------------------------------------
  function buildTicks() {
    const g = $('#ticks');
    const NS = 'http://www.w3.org/2000/svg';
    for (let i = 0; i < 12; i++) {
      const a = (i * 30 * Math.PI) / 180;
      const r2 = i % 3 === 0 ? 34 : 38;
      const line = document.createElementNS(NS, 'line');
      line.setAttribute('class', i % 3 === 0 ? 'tick major' : 'tick');
      line.setAttribute('x1', (50 + 41.5 * Math.sin(a)).toFixed(2));
      line.setAttribute('y1', (50 - 41.5 * Math.cos(a)).toFixed(2));
      line.setAttribute('x2', (50 + r2 * Math.sin(a)).toFixed(2));
      line.setAttribute('y2', (50 - r2 * Math.cos(a)).toFixed(2));
      g.appendChild(line);
    }
  }

  // The clock only changes once a minute, so wake up once a minute (just after it changes), not every second.
  let clockTimer = null;
  function scheduleClock() {
    clearTimeout(clockTimer);
    const now = new Date();
    const wait = 60000 - (now.getSeconds() * 1000 + now.getMilliseconds()) + 150;
    clockTimer = setTimeout(() => { renderClock(false); scheduleClock(); }, wait);
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { renderClock(false); scheduleClock(); } });

  let lastClockKey = '';
  function renderClock(force) {
    const now = new Date();
    const h = now.getHours();
    const m = now.getMinutes();
    const key = `${h}:${m}:${state.settings.clock24}`;

    // A new day started: refresh "today" highlight.
    const k = ymd(now);
    if (k !== todayKey) {
      todayKey = k;
      refreshAll();
      force = true;
    }

    if (!force && key === lastClockKey) return;
    lastClockKey = key;

    if (state.settings.clock24) {
      $('#timeMain').textContent = `${pad2(h)}:${pad2(m)}`;
      $('#timeAp').textContent = '';
    } else {
      $('#timeMain').textContent = `${h % 12 || 12}:${pad2(m)}`;
      $('#timeAp').textContent = h >= 12 ? 'PM' : 'AM';
    }
    $('#dateLine').textContent = `${DAY_NAMES[now.getDay()]}, ${now.getDate()} ${MONTHS[now.getMonth()]} ${now.getFullYear()}`;

    $('#hourHand').setAttribute('transform', `rotate(${(h % 12) * 30 + m * 0.5} 50 50)`);
    $('#minuteHand').setAttribute('transform', `rotate(${m * 6} 50 50)`);
  }

  // -------------------------------------------------------------------------
  // Calendar
  // -------------------------------------------------------------------------
  function renderWeekdays() {
    const box = $('#weekdays');
    box.replaceChildren();
    for (let i = 0; i < 7; i++) {
      const d = (state.settings.weekStart + i) % 7;
      const w = el('div', 'wd' + (state.settings.weekend.includes(d) ? ' weekend' : ''), DAY_SHORT[d]);
      box.appendChild(w);
    }
  }

  let cells = [];

  function renderGrid() {
    buildDayMap();
    $('#monthTitle').textContent = `${MONTHS[view.m]} ${view.y}`;

    const first = new Date(view.y, view.m, 1);
    const daysInMonth = new Date(view.y, view.m + 1, 0).getDate();
    const offset = (first.getDay() - state.settings.weekStart + 7) % 7;
    const rows = Math.ceil((offset + daysInMonth) / 7);
    const start = new Date(view.y, view.m, 1 - offset);

    const grid = $('#grid');
    grid.replaceChildren();
    grid.style.gridTemplateRows = `repeat(${rows}, minmax(0, 1fr))`;
    cells = [];

    for (let i = 0; i < rows * 7; i++) {
      const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
      const key = ymd(d);
      let cls = 'cell';
      if (d.getMonth() !== view.m) cls += ' other';
      if (key === todayKey) cls += ' today';
      if (state.settings.weekend.includes(d.getDay())) cls += ' weekend';
      if (holidayMap.has(key)) cls += ' holiday';
      if (i >= (rows - 1) * 7) cls += ' last-row';

      const cell = el('div', cls);
      cell.dataset.date = key;
      if (holidayMap.has(key)) cell.title = holidayMap.get(key).join('\n');

      const head = el('div', 'cell-head');
      head.appendChild(el('span', 'num', d.getDate() === 1 ? `${d.getDate()} ${MONTHS_SHORT[d.getMonth()]}` : String(d.getDate())));
      const list = el('div', 'cell-list');
      cell.append(head, list);

      grid.appendChild(cell);
      cells.push(cell);
    }
    layoutAll();
  }

  function chipEl(it) {
    const timed = !!it.time;
    const isEvent = it.type === 'event';
    const cal = isEvent ? calOf(it) : null;
    const cls = 'chip ' + it.type + (isEvent ? (timed ? ' timed' : ' allday') : '') + (it.done ? ' done' : '') + (isReadOnlyItem(it) ? ' ro' : '');
    const c = el('div', cls);
    c.dataset.id = it.id;

    if (isEvent && cal && HEX.test(cal.color || '')) {
      c.style.setProperty('--c', cal.color);
      c.style.setProperty('--ct', textOn(cal.color));
      c.classList.add('colored');
    }

    if (it.type === 'task') {
      const cb = el('span', 'check');
      cb.setAttribute('role', 'checkbox');
      cb.setAttribute('aria-checked', String(!!it.done));
      if (it.done) cb.innerHTML = ICONS.check;
      c.appendChild(cb);
    }
    if (timed) c.appendChild(el('span', 'time', fmtTime(it.time)));
    c.appendChild(el('span', 'title', it.title));

    const subs = it.subtasks || [];
    if (it.notes) {
      const n = el('span', 'meta note');
      n.innerHTML = ICONS.note;
      c.appendChild(n);
    }
    if (it.type === 'task' && subs.length) {
      c.appendChild(el('span', 'meta prog', `${subs.filter((s) => s.done).length}/${subs.length}`));
    }

    c.title = (timed ? fmtTime(it.time) + '  ' : '') + it.title + (cal ? '\n' + cal.name : '') + (it.notes ? '\n' + it.notes : '');
    return c;
  }

  function layoutCell(cell) {
    const list = $('.cell-list', cell);
    list.replaceChildren();
    const items = itemsFor(cell.dataset.date);
    if (!items.length) return;

    const chipH = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--chip-h')) || 22;
    const gap = 2;
    const capacity = Math.max(1, Math.floor((list.clientHeight + gap) / (chipH + gap)));

    let shown = items;
    let hidden = 0;
    if (items.length > capacity) {
      const keep = Math.max(0, capacity - 1);
      shown = items.slice(0, keep);
      hidden = items.length - keep;
    }
    for (const it of shown) list.appendChild(chipEl(it));
    if (hidden) {
      const more = el('div', 'more', `+${hidden} more`);
      more.dataset.date = cell.dataset.date;
      list.appendChild(more);
    }
  }

  function layoutAll() {
    for (const c of cells) layoutCell(c);
  }

  let layoutQueued = false;
  new ResizeObserver(() => {
    if (layoutQueued) return;
    layoutQueued = true;
    requestAnimationFrame(() => {
      layoutQueued = false;
      layoutAll();
    });
  }).observe($('#grid'));

  function shiftMonth(delta) {
    const d = new Date(view.y, view.m + delta, 1);
    view.y = d.getFullYear();
    view.m = d.getMonth();
    renderGrid();
  }

  function goToday() {
    const n = new Date();
    view.y = n.getFullYear();
    view.m = n.getMonth();
    renderGrid();
  }

  $('#grid').addEventListener('click', (e) => {
    const chip = e.target.closest('.chip');
    if (chip) {
      if (e.target.closest('.check')) {
        toggleDone(chip.dataset.id);
      } else {
        const it = findItem(chip.dataset.id);
        if (it) openEditor(it);
      }
      return;
    }
    const more = e.target.closest('.more');
    if (more) {
      openDay(more.dataset.date);
      return;
    }
    const cell = e.target.closest('.cell');
    if (cell) {
      // The click that merely focuses the widget should not open a dialog.
      if (Date.now() - lastFocus < 250) return;
      openEditor(null, cell.dataset.date);
    }
  });

  // -------------------------------------------------------------------------
  // Overlays
  // -------------------------------------------------------------------------
  const OVERLAYS = ['#editorOv', '#dayOv', '#settingsOv'];
  const anyOverlayOpen = () => OVERLAYS.some((s) => !$(s).hidden);
  let quickFocus = false; // typing in the My Tasks box also needs the widget lifted

  // Tell the app when a dialog is open, so the widget can lift up for typing.
  // The report is delayed a moment so "close one dialog, open another" does not flicker.
  let overlayReported = false;
  let overlayTimer = null;
  function scheduleOverlayReport() {
    clearTimeout(overlayTimer);
    overlayTimer = setTimeout(() => {
      const open = anyOverlayOpen() || quickFocus;
      if (open !== overlayReported) {
        overlayReported = open;
        api.overlay(open);
      }
    }, 30);
  }

  function closeOverlays() {
    for (const s of OVERLAYS) $(s).hidden = true;
    resetDeleteButton();
    cancelConnecting();
    scheduleOverlayReport();
  }

  for (const s of OVERLAYS) {
    $(s).addEventListener('mousedown', (e) => {
      if (e.target === $(s)) closeOverlays();
    });
  }

  // ----- Add / edit dialog -----
  let editing = null;
  let editType = 'event';
  let editRO = false;
  let subWork = [];
  let deleteTimer = null;

  function resetDeleteButton() {
    clearTimeout(deleteTimer);
    $('#delBtn').textContent = 'Delete';
  }

  function writableCalendars() {
    return (state.google.calendars || []).filter((c) => isEditable(c) && !c.holiday);
  }

  function fillCalendarSelect(selected) {
    const sel = $('#fCal');
    sel.replaceChildren();
    const cals = writableCalendars();
    for (const c of cals) {
      const o = el('option', '', c.name + (c.primary ? ' (main)' : ''));
      o.value = c.id;
      sel.appendChild(o);
    }
    const primary = cals.find((c) => c.primary);
    sel.value = cals.some((c) => c.id === selected) ? selected : primary ? primary.id : cals[0] ? cals[0].id : '';
  }

  // Shows / hides / enables the fields that depend on the type and checkboxes.
  function syncEditorFields() {
    const isTask = editType === 'task';
    const noDate = isTask && $('#fNoDate').checked;
    const noTime = $('#fAllDay').checked || noDate;
    $('#allDayLabel').textContent = isTask ? 'No specific time' : 'All day';
    $('#noDateWrap').hidden = !isTask;
    $('#doneWrap').hidden = !(isTask && editing);
    $('#subWrap').hidden = !isTask;
    $('#fDate').disabled = editRO || noDate;
    $('#fTime').disabled = editRO || noTime;
    $('#fAllDay').disabled = editRO || noDate;
    const showCal = !editRO && editType === 'event' && state.google.connected && writableCalendars().length > 0 && (!editing || (!editing.g && editing.type === 'event'));
    $('#calWrap').hidden = !showCal;

    const ed = editing;
    const hint = $('#editHint');
    if (ed && ed.type === 'event' && ed.endDate && ed.endDate > ed.date) {
      hint.textContent = `Lasts until ${fmtDateShort(ed.endDate)}`;
      hint.hidden = false;
    } else {
      hint.hidden = true;
    }
  }

  function setEditType(t) {
    editType = t;
    $$('#typeSeg button').forEach((b) => {
      b.classList.toggle('on', b.dataset.v === t);
      b.disabled = editRO || !!(editing && editing.g);
    });
    syncEditorFields();
  }

  function renderSubs() {
    const box = $('#subList');
    box.replaceChildren();
    subWork.forEach((s, i) => {
      const row = el('div', 'sub-row');
      const cb = el('span', 'check');
      cb.setAttribute('role', 'checkbox');
      cb.setAttribute('aria-checked', String(!!s.done));
      if (s.done) cb.innerHTML = ICONS.check;
      row.classList.toggle('done', !!s.done);
      cb.addEventListener('click', () => {
        if (editRO) return;
        s.done = !s.done;
        cb.setAttribute('aria-checked', String(!!s.done));
        cb.innerHTML = s.done ? ICONS.check : '';
        row.classList.toggle('done', !!s.done);
        updateSubCount();
      });
      const input = el('input', 'sub-title');
      input.value = s.title;
      input.maxLength = 200;
      input.disabled = editRO;
      input.addEventListener('input', () => { s.title = input.value; });
      const del = el('button', 'sub-del');
      del.type = 'button';
      del.title = 'Remove subtask';
      del.innerHTML = ICONS.close;
      del.disabled = editRO;
      del.addEventListener('click', () => {
        subWork.splice(i, 1);
        renderSubs();
      });
      row.append(cb, input, del);
      box.appendChild(row);
    });
    updateSubCount();
  }

  function updateSubCount() {
    const total = subWork.length;
    $('#subCount').textContent = total ? `${subWork.filter((s) => s.done).length}/${total}` : '';
  }

  function addSubFromInput() {
    const input = $('#subAdd');
    const t = input.value.trim();
    if (!t) return;
    subWork.push({ id: uid(), title: t, done: false });
    input.value = '';
    renderSubs();
  }

  function openEditor(item, dateKey) {
    closeOverlays();
    editing = item || null;
    editRO = isReadOnlyItem(item);
    subWork = item && item.type === 'task' ? (item.subtasks || []).map((s) => ({ ...s })) : [];

    const type = item ? item.type : 'event';
    editType = type;
    $('#fTitle').value = item ? item.title : '';
    $('#fTitle').disabled = editRO;
    $('#fDate').value = item ? item.date || '' : dateKey || todayKey;
    $('#fNoDate').checked = !!(item && item.type === 'task' && !item.date);
    if (!$('#fDate').value) $('#fDate').value = dateKey || todayKey;
    const hasTime = !!(item && item.time);
    $('#fAllDay').checked = !hasTime;
    $('#fTime').value = hasTime ? item.time : '09:00';
    $('#fDone').checked = !!(item && item.done);
    $('#fDone').disabled = editRO;
    $('#fNotes').value = item ? item.notes || '' : '';
    $('#fNotes').disabled = editRO;
    $('#subAdd').value = '';
    $('#subAdd').disabled = editRO;
    fillCalendarSelect(item ? item.calId : '');
    $('#fCal').disabled = editRO;

    const note = $('#roNote');
    if (editRO) {
      const cal = calOf(item);
      note.textContent = item.g.recurring
        ? 'This is a repeating event. To change it, open it in Google Calendar.'
        : `This comes from ${cal ? '“' + cal.name + '”' : 'a calendar'} that you can only view. To change it, use Google Calendar.`;
      note.hidden = false;
    } else {
      note.hidden = true;
    }

    $('#saveBtn').hidden = editRO;
    $('#delBtn').hidden = !item || editRO;
    $('#cancelBtn').textContent = editRO ? 'Close' : 'Cancel';
    setEditType(type);
    renderSubs();
    $('#editorOv').hidden = false;
    scheduleOverlayReport();
    $('#fTitle').focus();
    if (!editRO) $('#fTitle').select();
  }

  $$('#typeSeg button').forEach((b) => b.addEventListener('click', () => setEditType(b.dataset.v)));
  $('#fAllDay').addEventListener('change', syncEditorFields);
  $('#fNoDate').addEventListener('change', syncEditorFields);
  $('#cancelBtn').addEventListener('click', closeOverlays);
  $('#subAdd').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      addSubFromInput();
    }
  });
  $('#subList').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') e.preventDefault();
  });

  $('#editorForm').addEventListener('submit', (e) => {
    e.preventDefault();
    if (editRO) return;
    const title = $('#fTitle').value.trim();
    const isTask = editType === 'task';
    const noDate = isTask && $('#fNoDate').checked;
    const date = noDate ? '' : $('#fDate').value;
    if (!title) return;
    if (!date && !noDate) {
      $('#fDate').focus();
      return;
    }

    const time = !noDate && !$('#fAllDay').checked ? $('#fTime').value || '09:00' : '';
    const notes = $('#fNotes').value.trim();
    const now = Date.now();
    const calId = !$('#calWrap').hidden ? $('#fCal').value : editing ? editing.calId : undefined;

    if (isTask) addSubFromInput();
    const subs = isTask ? subWork.filter((s) => s.title.trim()).map((s) => ({ ...s, title: s.title.trim() })) : [];

    if (editing) {
      const prev = editing;
      const oldSpan = prev.type === 'event' && prev.endDate && prev.date && prev.endDate > prev.date
        ? Math.round((parseYmd(prev.endDate) - parseYmd(prev.date)) / 86400000) : 0;
      const patch = { type: editType, title, date, time, notes, done: isTask ? $('#fDone').checked : false, updatedAt: now };

      if (isTask) {
        const keep = new Set(subs.map((s) => s.id));
        const gone = (prev.subtasks || []).filter((s) => s.gid && !keep.has(s.id)).map((s) => s.gid);
        patch.subtasks = subs;
        if (gone.length) patch.subDeleted = Array.from(new Set([...(prev.subDeleted || []), ...gone]));
      }

      Object.assign(prev, patch);

      if (!isTask) {
        delete prev.subtasks;
        if (calId) prev.calId = calId;
        // a multi-day event keeps its length when its first day is moved; a timed event lasts one day
        if (time || !oldSpan) delete prev.endDate;
        else prev.endDate = addDaysKey(date, oldSpan);
      } else {
        delete prev.endDate;
        delete prev.dur;
        delete prev.calId;
      }
    } else {
      const it = { id: uid(), type: editType, title, date, time, notes, done: false, createdAt: now, updatedAt: now };
      if (isTask) it.subtasks = subs;
      else if (calId) it.calId = calId;
      state.items.push(it);
    }
    saveItems();
    closeOverlays();
    refreshAll();
  });

  $('#delBtn').addEventListener('click', () => {
    if (!editing || editRO) return;
    if ($('#delBtn').textContent === 'Delete') {
      // Ask for a second click so nothing is lost by accident.
      $('#delBtn').textContent = 'Click again to delete';
      clearTimeout(deleteTimer);
      deleteTimer = setTimeout(resetDeleteButton, 3000);
      return;
    }
    if (editing.g) {
      // Linked to Google: keep a marker so the delete is sent there on the next sync.
      editing.deleted = true;
      editing.updatedAt = Date.now();
    } else {
      state.items = state.items.filter((i) => i.id !== editing.id);
    }
    saveItems();
    closeOverlays();
    refreshAll();
  });

  // ----- Day list ("+N more") -----
  let dayKeyOpen = null;

  function renderDayList(key) {
    const box = $('#dayList');
    box.replaceChildren();
    const items = itemsFor(key);
    if (!items.length) box.appendChild(el('div', 'empty', 'Nothing planned for this day.'));
    for (const it of items) box.appendChild(chipEl(it));
  }

  function openDay(key) {
    dayKeyOpen = key;
    const d = parseYmd(key);
    $('#dayTitle').textContent = `${DAY_NAMES[d.getDay()]}, ${d.getDate()} ${MONTHS[d.getMonth()]}`;
    renderDayList(key);
    closeOverlays();
    $('#dayOv').hidden = false;
    scheduleOverlayReport();
  }

  $('#dayList').addEventListener('click', (e) => {
    const chip = e.target.closest('.chip');
    if (!chip) return;
    if (e.target.closest('.check')) {
      toggleDone(chip.dataset.id);
      return;
    }
    const it = findItem(chip.dataset.id);
    if (it) openEditor(it);
  });
  $('#dayAddBtn').addEventListener('click', () => openEditor(null, dayKeyOpen));
  $('#dayCloseBtn').addEventListener('click', closeOverlays);

  // -------------------------------------------------------------------------
  // My Tasks panel
  // -------------------------------------------------------------------------
  function taskSort(a, b) {
    return (a.date || '9999').localeCompare(b.date || '9999') || (a.time || '').localeCompare(b.time || '') || (a.createdAt || 0) - (b.createdAt || 0);
  }

  function tpRow(it, overdue) {
    const row = el('div', 'tp-item' + (it.done ? ' done' : ''));
    row.dataset.id = it.id;
    const top = el('div', 'tp-top');
    const cb = el('span', 'check');
    cb.setAttribute('role', 'checkbox');
    cb.setAttribute('aria-checked', String(!!it.done));
    if (it.done) cb.innerHTML = ICONS.check;
    const body = el('div', 'tp-body');
    body.appendChild(el('div', 'tp-title', it.title));

    const meta = el('div', 'tp-meta');
    if (it.date) meta.appendChild(el('span', overdue ? 'tp-date overdue' : 'tp-date', relDate(it.date)));
    if (it.time) meta.appendChild(el('span', 'tp-time', fmtTime(it.time)));
    const subs = it.subtasks || [];
    if (subs.length) meta.appendChild(el('span', 'tp-prog', `${subs.filter((s) => s.done).length}/${subs.length}`));
    if (it.notes) {
      const n = el('span', 'tp-note');
      n.innerHTML = ICONS.note;
      meta.appendChild(n);
    }
    if (meta.childNodes.length) body.appendChild(meta);
    top.append(cb, body);
    row.appendChild(top);

    if (subs.length) {
      const sl = el('div', 'tp-subs');
      for (const s of subs) {
        const sr = el('div', 'tp-sub' + (s.done ? ' done' : ''));
        sr.dataset.sub = s.id;
        const sc = el('span', 'check');
        sc.setAttribute('role', 'checkbox');
        sc.setAttribute('aria-checked', String(!!s.done));
        if (s.done) sc.innerHTML = ICONS.check;
        sr.append(sc, el('span', 'tp-sub-title', s.title));
        sl.appendChild(sr);
      }
      row.appendChild(sl);
    }
    return row;
  }

  const TP_LIMIT = 60;
  const tpExpanded = new Set();

  function renderPanel() {
    const open = !!state.settings.tasksPanel;
    $('#tasksPanel').hidden = !open;
    $('#tasksBtn').classList.toggle('active', open);
    $('#tpShowDone').setAttribute('aria-checked', String(!!state.settings.showCompleted));
    if (!open) return;

    const box = $('#tpList');
    const scroll = box.scrollTop;
    box.replaceChildren();
    const tasks = visibleItems().filter((i) => i.type === 'task');
    const open_ = tasks.filter((t) => !t.done).sort(taskSort);
    const groups = [
      ['Overdue', open_.filter((t) => t.date && t.date < todayKey), true],
      ['Today', open_.filter((t) => t.date === todayKey), false],
      ['Upcoming', open_.filter((t) => t.date && t.date > todayKey), false],
      ['No date', open_.filter((t) => !t.date), false]
    ];
    if (state.settings.showCompleted) {
      groups.push(['Completed', tasks.filter((t) => t.done).sort((a, b) => taskSort(b, a)), false]);
    }

    let any = false;
    for (const [name, list, overdue] of groups) {
      if (!list.length) continue;
      any = true;
      const sec = el('div', 'tp-sec' + (overdue ? ' overdue' : ''));
      sec.appendChild(el('div', 'tp-sec-head', `${name} · ${list.length}`));
      // Very long lists are cut short (cheaper to draw); "Show more" reveals the rest of that section.
      const all = tpExpanded.has(name);
      for (const it of all ? list : list.slice(0, TP_LIMIT)) sec.appendChild(tpRow(it, overdue));
      if (!all && list.length > TP_LIMIT) {
        const more = el('button', 'tp-more', `Show ${list.length - TP_LIMIT} more`);
        more.type = 'button';
        more.dataset.section = name;
        sec.appendChild(more);
      }
      box.appendChild(sec);
    }
    if (!any) box.appendChild(el('div', 'empty', 'Nothing to do. Add a task above.'));
    box.scrollTop = scroll;
  }

  $('#tpList').addEventListener('click', (e) => {
    const more = e.target.closest('.tp-more');
    if (more) {
      tpExpanded.add(more.dataset.section);
      renderPanel();
      return;
    }
    const row = e.target.closest('.tp-item');
    if (!row) return;
    const sub = e.target.closest('.tp-sub');
    if (sub) {
      if (e.target.closest('.check')) toggleSubtask(row.dataset.id, sub.dataset.sub);
      else {
        const it = findItem(row.dataset.id);
        if (it) openEditor(it);
      }
      return;
    }
    if (e.target.closest('.tp-top > .check')) {
      toggleDone(row.dataset.id);
      return;
    }
    const it = findItem(row.dataset.id);
    if (it) openEditor(it);
  });

  $('#tpAddForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const input = $('#tpAdd');
    const title = input.value.trim();
    if (!title) return;
    const now = Date.now();
    state.items.push({ id: uid(), type: 'task', title, date: '', time: '', notes: '', done: false, subtasks: [], createdAt: now, updatedAt: now });
    input.value = '';
    saveItems();
    refreshAll();
  });

  const setQuickFocus = (on) => {
    if (quickFocus === on) return;
    quickFocus = on;
    scheduleOverlayReport();
  };
  $('#tpAdd').addEventListener('focus', () => setQuickFocus(true));
  $('#tpAdd').addEventListener('mousedown', () => setQuickFocus(true));
  $('#tpAdd').addEventListener('blur', () => setQuickFocus(false));
  $('#tpAdd').addEventListener('keydown', (e) => {
    if (e.key === 'Escape') $('#tpAdd').blur();
  });

  $('#tpShowDone').addEventListener('click', () => updateSetting({ showCompleted: !state.settings.showCompleted }));
  $('#tpClose').addEventListener('click', () => updateSetting({ tasksPanel: false }));
  $('#tasksBtn').addEventListener('click', () => updateSetting({ tasksPanel: !state.settings.tasksPanel }));

  // -------------------------------------------------------------------------
  // Settings
  // -------------------------------------------------------------------------
  const ACCENTS = [
    ['#4c6fff', 'Blue'], ['#8b5cf6', 'Purple'], ['#ec4899', 'Pink'], ['#ef4444', 'Red'],
    ['#f97316', 'Orange'], ['#eab308', 'Yellow'], ['#22c55e', 'Green'], ['#14b8a6', 'Teal'], ['#64748b', 'Graphite']
  ];

  function renderSwatches() {
    const box = $('#accentSwatches');
    box.replaceChildren();
    const cur = (state.settings.accent || '').toLowerCase();

    const def = el('button', 'swatch default' + (cur === '' ? ' on' : ''), 'Default');
    def.type = 'button';
    def.title = 'Original color';
    def.addEventListener('click', () => updateSetting({ accent: '' }));
    box.appendChild(def);

    for (const [hex, name] of ACCENTS) {
      const b = el('button', 'swatch' + (cur === hex ? ' on' : ''));
      b.type = 'button';
      b.title = name;
      b.setAttribute('aria-label', name);
      b.style.setProperty('--sw', hex);
      b.addEventListener('click', () => updateSetting({ accent: hex }));
      box.appendChild(b);
    }

    const custom = el('label', 'swatch custom' + (cur && !ACCENTS.some((a) => a[0] === cur) ? ' on' : ''));
    custom.title = 'Pick any color';
    const inp = el('input');
    inp.type = 'color';
    inp.id = 'accentCustom';
    inp.value = HEX.test(cur) ? cur : '#4c6fff';
    inp.setAttribute('aria-label', 'Custom main color');
    inp.addEventListener('input', () => {
      // live preview while the picker is open; saved on every change
      state.settings.accent = inp.value.toLowerCase();
      applyColors();
      clearTimeout(colorSaveTimer);
      colorSaveTimer = setTimeout(() => {
        api.saveSettings(state.settings);
        renderSwatches();
      }, 250);
    });
    custom.appendChild(inp);
    box.appendChild(custom);
  }

  let colorSaveTimer = null;

  function syncSettingsUI() {
    const s = state.settings;
    const mark = (sel, value) => $$(`${sel} button`).forEach((b) => b.classList.toggle('on', b.dataset.v === String(value)));
    mark('#setTheme', s.theme);
    mark('#setWeekStart', s.weekStart);
    mark('#setClock', s.clock24 ? 24 : 12);

    const box = $('#setWeekend');
    box.replaceChildren();
    for (let i = 0; i < 7; i++) {
      const d = (s.weekStart + i) % 7;
      const b = el('button', s.weekend.includes(d) ? 'on' : '', DAY_NAMES[d]);
      b.type = 'button';
      b.addEventListener('click', () => {
        const set = new Set(state.settings.weekend);
        if (set.has(d)) set.delete(d);
        else set.add(d);
        updateSetting({ weekend: Array.from(set).sort() });
      });
      box.appendChild(b);
    }

    $('#setAutoStart').setAttribute('aria-checked', String(!!s.autoStart));
    $('#setLocked').setAttribute('aria-checked', String(!!s.locked));
    $('#setLowMem').setAttribute('aria-checked', String(s.lowMemory !== false));
    mark('#setDesktop', s.desktopMode);

    const pct = Math.round((1 - clampOpacity(s.bgOpacity)) * 100);
    $('#setOpacity').value = String(pct);
    $('#opVal').textContent = pct + '%';

    if (document.activeElement !== $('#setHoliday')) $('#setHoliday').value = s.holidayColor;
    renderSwatches();
  }

  // ----- Colors -----
  function applyColors() {
    const root = document.documentElement;
    const s = state.settings;
    if (HEX.test(s.accent || '')) {
      const [r, g, b] = rgbOf(s.accent);
      root.style.setProperty('--accent', s.accent);
      root.style.setProperty('--accent-soft', `rgba(${r}, ${g}, ${b}, ${s.theme === 'dark' ? 0.18 : 0.13})`);
      root.style.setProperty('--accent-text', textOn(s.accent));
    } else {
      ['--accent', '--accent-soft', '--accent-text'].forEach((p) => root.style.removeProperty(p));
    }
    root.style.setProperty('--holiday', HEX.test(s.holidayColor || '') ? s.holidayColor : '#e5484d');
  }

  $('#setHoliday').addEventListener('input', (e) => {
    state.settings.holidayColor = e.target.value.toLowerCase();
    applyColors();
    clearTimeout(colorSaveTimer);
    colorSaveTimer = setTimeout(() => api.saveSettings(state.settings), 250);
  });
  $('#holidayReset').addEventListener('click', () => updateSetting({ holidayColor: '#e5484d' }));

  // ----- Background transparency -----
  const clampOpacity = (v) => Math.min(1, Math.max(0.05, Number(v) || 1));

  function applyOpacity() {
    const op = clampOpacity(state.settings.bgOpacity);
    document.documentElement.style.setProperty('--op', String(op));
    document.body.classList.toggle('translucent', op < 0.85);
  }

  let opSaveTimer = null;
  $('#setOpacity').addEventListener('input', (e) => {
    const pct = Number(e.target.value);
    state.settings.bgOpacity = clampOpacity(1 - pct / 100);
    $('#opVal').textContent = pct + '%';
    applyOpacity(); // live, while dragging
    clearTimeout(opSaveTimer);
    opSaveTimer = setTimeout(() => api.saveSettings(state.settings), 150);
  });

  $$('#setDesktop button').forEach((b) => b.addEventListener('click', () => updateSetting({ desktopMode: b.dataset.v })));
  $$('#setTheme button').forEach((b) => b.addEventListener('click', () => updateSetting({ theme: b.dataset.v })));
  $$('#setWeekStart button').forEach((b) => b.addEventListener('click', () => updateSetting({ weekStart: Number(b.dataset.v) })));
  $$('#setClock button').forEach((b) => b.addEventListener('click', () => updateSetting({ clock24: b.dataset.v === '24' })));
  $('#setAutoStart').addEventListener('click', () => updateSetting({ autoStart: !state.settings.autoStart }));
  $('#setLowMem').addEventListener('click', () => updateSetting({ lowMemory: state.settings.lowMemory === false }));
  $('#setLocked').addEventListener('click', () => updateSetting({ locked: !state.settings.locked }));
  $('#settingsCloseBtn').addEventListener('click', closeOverlays);
  $('#quitBtn').addEventListener('click', () => api.quit());

  // ----- Google section -----
  let connecting = false;
  let connectError = '';
  let disconnectTimer = null;

  function relTime(ts) {
    if (!ts) return 'not synced yet';
    const sec = Math.max(0, Math.round((Date.now() - ts) / 1000));
    if (sec < 45) return 'just now';
    const min = Math.round(sec / 60);
    if (min < 60) return `${min} min ago`;
    const h = Math.round(min / 60);
    if (h < 24) return `${h} h ago`;
    const d = new Date(ts);
    return `${d.getDate()} ${MONTHS_SHORT[d.getMonth()]}`;
  }

  function renderGoogleUI() {
    const g = state.google;
    $('#gExpired').hidden = !g.needsReconnect;
    $('#gOff').hidden = !!g.connected;
    $('#gOn').hidden = !g.connected;

    const btn = $('#gConnectBtn');
    btn.textContent = connecting ? 'Waiting for Google in your browser…' : g.needsReconnect ? 'Reconnect' : 'Connect Google';
    btn.disabled = connecting;
    $('#gCancelBtn').hidden = !connecting;
    if (document.activeElement !== $('#gClientId') && !$('#gClientId').value) $('#gClientId').value = g.clientId || '';
    $('#gSecret').placeholder = g.configured ? 'Saved. Leave empty to keep it.' : '';

    if (g.connected) {
      $('#gEmail').textContent = g.email || 'Connected';
      $('#gLast').textContent = g.syncing ? 'Syncing…' : `Last synced: ${relTime(g.lastSync)}`;
      $('#gSyncBtn').disabled = !!g.syncing;
      $('#gSyncBtn').textContent = g.syncing ? 'Syncing…' : 'Sync now';

      const box = $('#gCals');
      box.replaceChildren();
      for (const c of g.calendars || []) {
        const row = el('label', 'cal-row');
        const cb = el('input');
        cb.type = 'checkbox';
        cb.checked = !c.hidden;
        cb.addEventListener('change', () => api.googleCalendarHidden(c.id, !cb.checked));
        const dot = el('span', 'cal-dot');
        dot.style.setProperty('--c', HEX.test(c.color || '') ? c.color : '#4285f4');
        row.append(cb, dot, el('span', 'cal-name', c.name));
        if (!isEditable(c)) row.appendChild(el('span', 'cal-tag', 'view only'));
        box.appendChild(row);
      }
    }

    const err = connectError || (g.connected ? g.lastError : '');
    $('#gError').textContent = err;
    $('#gError').hidden = !err;

    // top bar sync button
    const sb = $('#syncBtn');
    const show = !!(g.connected || g.needsReconnect);
    sb.hidden = !show;
    sb.classList.toggle('spin', !!g.syncing);
    sb.classList.toggle('warn', !!(g.needsReconnect || (g.lastError && !g.syncing)));
    sb.title = g.needsReconnect ? 'Google sign-in expired. Open Settings to reconnect.' : g.syncing ? 'Syncing…' : g.lastError ? 'Last sync had a problem: ' + g.lastError : `Sync with Google (last: ${relTime(g.lastSync)})`;
    reportLockRect();
  }

  function cancelConnecting() {
    if (connecting) {
      api.googleCancel();
      connecting = false;
      renderGoogleUI();
    }
  }

  // The key file downloaded from Google (client_secret_....json): fills both boxes.
  function readGoogleJson(text) {
    let o;
    try { o = JSON.parse(text); } catch (e) { return { error: 'That is not a valid JSON file.' }; }
    const c = o && (o.installed || o.web || o);
    if (!c || !c.client_id || !c.client_secret) return { error: 'This JSON has no client_id / client_secret. Download the key of a Desktop app client.' };
    if (!o.installed && o.web) return { error: 'This key is for a Web application. Create a Desktop app key instead (see the setup guide).' };
    return { id: String(c.client_id), secret: String(c.client_secret) };
  }
  function fillFromJson(text) {
    const r = readGoogleJson(text);
    if (r.error) {
      connectError = r.error;
    } else {
      connectError = '';
      $('#gClientId').value = r.id;
      $('#gSecret').value = r.secret;
    }
    renderGoogleUI();
    return !r.error;
  }
  $('#gJsonBtn').addEventListener('click', () => $('#gJsonFile').click());
  $('#gJsonFile').addEventListener('change', async (e) => {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!f) return;
    if (f.size > 100000) { connectError = 'That file is too big to be a Google key.'; renderGoogleUI(); return; }
    if (fillFromJson(await f.text())) $('#gJsonNote').textContent = 'Key loaded from ' + f.name + '. Press Connect Google.';
  });
  const pasteJson = (e) => {
    const t = (e.clipboardData ? e.clipboardData.getData('text') : $('#gClientId').value).trim();
    if (t.startsWith('{')) { e.preventDefault(); if (fillFromJson(t)) $('#gJsonNote').textContent = 'Key loaded from the pasted text. Press Connect Google.'; }
  };
  $('#gClientId').addEventListener('paste', pasteJson);
  $('#gSecret').addEventListener('paste', pasteJson);

  $('#gGuideBtn').addEventListener('click', () => api.googleOpenGuide());
  $('#gCancelBtn').addEventListener('click', cancelConnecting);

  $('#gConnectBtn').addEventListener('click', async () => {
    const id = $('#gClientId').value.trim();
    const secret = $('#gSecret').value.trim();
    connectError = '';
    if (id || secret) {
      if (!id || !secret) {
        if (!(state.google.configured && id && !secret)) {
          connectError = 'Enter both the Client ID and the Client secret.';
          renderGoogleUI();
          return;
        }
      }
      if (id && secret) {
        const r = await api.googleSaveCredentials(id, secret);
        if (!r.ok) {
          connectError = r.error;
          renderGoogleUI();
          return;
        }
        $('#gSecret').value = '';
      }
    } else if (!state.google.configured) {
      connectError = 'Paste the Client ID and the Client secret first. The setup guide shows where to find them.';
      renderGoogleUI();
      return;
    }
    connecting = true;
    renderGoogleUI();
    const r = await api.googleConnect();
    connecting = false;
    connectError = r && !r.ok ? r.error || 'Could not connect.' : '';
    state.google = await api.googleStatus();
    renderGoogleUI();
    refreshAll();
  });

  $('#gSyncBtn').addEventListener('click', () => api.googleSync());
  $('#syncBtn').addEventListener('click', () => {
    if (state.google.needsReconnect) openSettings();
    else api.googleSync();
  });

  $('#gDisconnectBtn').addEventListener('click', async () => {
    const b = $('#gDisconnectBtn');
    if (b.textContent === 'Disconnect') {
      b.textContent = 'Click again (items stay here)';
      clearTimeout(disconnectTimer);
      disconnectTimer = setTimeout(() => { b.textContent = 'Disconnect'; }, 4000);
      return;
    }
    clearTimeout(disconnectTimer);
    b.textContent = 'Disconnect';
    state.google = await api.googleDisconnect();
    renderGoogleUI();
  });

  function onGoogleStatus(g) {
    const wasSyncing = state.google.syncing;
    state.google = g;
    calById = new Map((g.calendars || []).map((c) => [c.id, c]));
    renderGoogleUI();
    refreshAll();
    if (wasSyncing && !g.syncing) { /* items:changed follows from the main process */ }
  }

  // -------------------------------------------------------------------------
  // Reloading items after a sync changed them in the background
  // -------------------------------------------------------------------------
  let reloading = false;
  async function reloadItems() {
    if (reloading) return;
    reloading = true;
    try {
      for (let attempt = 0; attempt < 6; attempt++) {
        while (pendingSaves > 0) await sleep(30);
        const seq = editSeq;
        const saved = await api.getState();
        if (seq !== editSeq || pendingSaves > 0) continue; // something changed in the meantime: try again
        const fresh = Array.isArray(saved.items) ? saved.items : [];
        const same = JSON.stringify(fresh) === JSON.stringify(state.items);
        state.items = fresh;
        if (same && saved.google && JSON.stringify(saved.google) === JSON.stringify(state.google)) return; // nothing changed
        if (saved.google) {
          state.google = saved.google;
          calById = new Map((saved.google.calendars || []).map((c) => [c.id, c]));
        }
        if (editing) editing = findItem(editing.id) || null;
        renderGoogleUI();
        refreshAll();
        return;
      }
    } finally {
      reloading = false;
    }
  }

  // -------------------------------------------------------------------------
  // Applying settings to the whole interface
  // -------------------------------------------------------------------------
  function applySettings() {
    const s = state.settings;
    document.documentElement.dataset.theme = s.theme;
    document.body.classList.toggle('locked', !!s.locked);
    applyOpacity();
    applyColors();

    $('#themeBtn').innerHTML = s.theme === 'dark' ? ICONS.sun : ICONS.moon;
    $('#themeBtn').title = s.theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme';

    $('#lockBtn').innerHTML = s.locked ? ICONS.locked : ICONS.unlocked;
    $('#lockBtn').classList.toggle('active', !!s.locked);
    $('#lockBtn').title = s.locked ? 'Unlock the widget' : 'Lock the widget (it will ignore all clicks)';

    renderWeekdays();
    renderGrid();
    renderPanel();
    renderClock(true);
    syncSettingsUI();
    reportLockRect();
  }

  // -------------------------------------------------------------------------
  // Buttons and keyboard
  // -------------------------------------------------------------------------
  $('#prevBtn').innerHTML = ICONS.prev;
  $('#nextBtn').innerHTML = ICONS.next;
  $('#settingsBtn').innerHTML = ICONS.gear;
  $('#tasksBtn').innerHTML = ICONS.tasks;
  $('#syncBtn').innerHTML = ICONS.sync;
  $('#tpClose').innerHTML = ICONS.close;

  $('#prevBtn').addEventListener('click', () => shiftMonth(-1));
  $('#nextBtn').addEventListener('click', () => shiftMonth(1));
  $('#todayBtn').addEventListener('click', goToday);
  $('#themeBtn').addEventListener('click', () => updateSetting({ theme: state.settings.theme === 'dark' ? 'light' : 'dark' }));
  $('#lockBtn').addEventListener('click', () => updateSetting({ locked: !state.settings.locked }));

  function openSettings() {
    closeOverlays();
    syncSettingsUI();
    renderGoogleUI();
    $('#settingsOv').hidden = false;
    scheduleOverlayReport();
  }
  $('#settingsBtn').addEventListener('click', openSettings);

  document.addEventListener('keydown', (e) => {
    if (state.settings.locked && !anyOverlayOpen()) return; // locked: only the lock button works
    if (e.key === 'Escape') {
      if (anyOverlayOpen()) closeOverlays();
      return;
    }
    if (anyOverlayOpen()) return;
    const tag = (e.target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
    if (e.key === 'ArrowLeft') shiftMonth(-1);
    else if (e.key === 'ArrowRight') shiftMonth(1);
    else if (e.key === 't' || e.key === 'T') goToday();
  });

  window.addEventListener('focus', () => {
    lastFocus = Date.now();
  });

  // ----- Moving and resizing (the window has no normal frame) -----
  $('#topbar').addEventListener('mousedown', (e) => {
    if (e.button !== 0 || state.settings.locked) return;
    if (e.target.closest('button')) return;
    e.preventDefault();
    api.startDrag();
  });

  $$('.rz').forEach((r) =>
    r.addEventListener('mousedown', (e) => {
      if (e.button !== 0 || state.settings.locked) return;
      e.preventDefault();
      api.startResize(r.dataset.edge);
    })
  );

  window.addEventListener('mouseup', () => api.endGesture());

  // Files or icons dragged over the widget must never do anything.
  ['dragenter', 'dragover', 'drop'].forEach((t) => document.addEventListener(t, (e) => e.preventDefault()));

  // ----- Locked mode: tell the app where the lock button is, and when the pointer is on it -----
  function reportLockRect() {
    const r = $('#lockBtn').getBoundingClientRect();
    api.lockRect({ x: r.x, y: r.y, width: r.width, height: r.height });
  }
  new ResizeObserver(reportLockRect).observe($('#topbar'));
  window.addEventListener('resize', reportLockRect);

  let overLock = false;
  document.addEventListener('mousemove', (e) => {
    if (!state.settings.locked) return;
    const on = !!e.target.closest('#lockBtn');
    if (on !== overLock) {
      overLock = on;
      api.setInteractive(on);
    }
  });
  document.addEventListener('mouseleave', () => {
    if (overLock) {
      overLock = false;
      api.setInteractive(false);
    }
  });

  api.onSettings((s) => {
    state.settings = { ...state.settings, ...s };
    applySettings();
  });
  api.onStatus((t) => {
    $('#statusLine').textContent = t;
  });
  api.onGoogle(onGoogleStatus);
  api.onItemsChanged(() => reloadItems());

  // keep "last synced: 3 min ago" fresh
  setInterval(() => {
    if (!$('#settingsOv').hidden) renderGoogleUI(); // only visible text; nothing to refresh otherwise
  }, 60000);

  // -------------------------------------------------------------------------
  // Start
  // -------------------------------------------------------------------------
  async function init() {
    const saved = await api.getState();
    state.items = Array.isArray(saved.items) ? saved.items : [];
    state.settings = { ...state.settings, ...saved.settings };
    if (saved.google) state.google = saved.google;
    calById = new Map((state.google.calendars || []).map((c) => [c.id, c]));
    if (saved.status) $('#statusLine').textContent = saved.status;

    const now = new Date();
    view.y = now.getFullYear();
    view.m = now.getMonth();

    buildTicks();
    applySettings();
    renderGoogleUI();
    reportLockRect();
    scheduleClock();
  }

  init();
})();
