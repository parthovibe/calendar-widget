'use strict';

const { app, BrowserWindow, ipcMain, Tray, Menu, nativeImage, screen, globalShortcut, shell, safeStorage, net } = require('electron');
const path = require('path');
const fs = require('fs');
const native = require('./desktop-win');
const geo = require('./geometry');
const core = require('./sync-core');
const { GoogleClient } = require('./google-api');
const { syncAll } = require('./sync');

// Keeps the clock painting even though the widget is "covered" by the desktop icon layer.
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion,MediaRouter,OptimizationHints,Translate,AutofillServerCommunication');

const FORCE_BEHIND = process.argv.includes('--behind'); // safe mode

// ---- Low power / low memory --------------------------------------------------------------
// Must be decided before the app is ready, so the saved setting is read straight from the file.
(() => {
  let lowMemory = true;
  try {
    const raw = JSON.parse(require('fs').readFileSync(require('path').join(app.getPath('userData'), 'widget-data.json'), 'utf8'));
    if (raw && raw.settings && raw.settings.lowMemory === false) lowMemory = false;
  } catch (e) { /* first run: default on */ }
  // No separate graphics process: a calendar needs no GPU, and the process costs memory and a little power.
  // Safe mode keeps the GPU on, so it can be used to tell whether this is the cause of a display problem.
  if (lowMemory && !FORCE_BEHIND) app.disableHardwareAcceleration();
  // Smaller JavaScript heap, no background network chatter or features the widget never uses.
  app.commandLine.appendSwitch('js-flags', '--max-old-space-size=96 --optimize-for-size');
  app.commandLine.appendSwitch('disable-background-networking');
  app.commandLine.appendSwitch('disable-component-update');
  app.commandLine.appendSwitch('disable-sync');
  app.commandLine.appendSwitch('no-pings');
  app.commandLine.appendSwitch('disable-default-apps');
  app.commandLine.appendSwitch('disable-extensions');
})();
const HOTKEY = 'Control+Alt+C';
const MIN = { width: 760, height: 560 };
const DEFAULT_SIZE = { width: 1040, height: 740 };

const DEFAULT_SETTINGS = {
  theme: 'dark',
  weekStart: 0,
  weekend: [5, 6],
  clock24: false,
  autoStart: true,
  locked: false,
  bgOpacity: 1,            // 1 = solid, 0.05 = 95% see-through
  desktopMode: 'attached', // 'attached' = under desktop icons, 'behind' = behind windows
  accent: '',              // '' = the theme's own colour
  holidayColor: '#e5484d',
  tasksPanel: false,
  showCompleted: false,
  lowMemory: true          // no GPU process (restart to apply)
};

const defaultGoogle = () => ({ calendars: [], email: '', accountEmail: '', lastSync: 0, lastError: '', tasksSince: '', tasksFullAt: 0 });

let store = { items: [], settings: { ...DEFAULT_SETTINGS }, bounds: null, google: defaultGoogle() };
let win = null;
let tray = null;
let quitting = false;

// window state
let curBounds = null;      // where the widget is, in DIP
let isAttached = false;    // currently a child of the desktop layer
let raised = false;        // lifted for editing
let overlayOpen = false;   // a dialog is open in the page
let attachFailed = false;
let busy = false;
let host = 0;
let gesture = null;
let hookLeftDown = false;
let lockRect = null;       // where the lock button is inside the window (DIP), reported by the page

// ---------------------------------------------------------------------------
// Log file (helps find problems that only show up on your PC)
// ---------------------------------------------------------------------------
function logFile() {
  return path.join(app.getPath('userData'), 'widget-log.txt');
}

function log(...parts) {
  const text = parts
    .map((p) => (p instanceof Error ? p.stack : typeof p === 'string' ? p : JSON.stringify(p)))
    .join(' ');
  try {
    fs.mkdirSync(path.dirname(logFile()), { recursive: true });
    fs.appendFileSync(logFile(), `${new Date().toISOString()} ${text}\n`);
  } catch (e) { /* logging must never break the app */ }
}

function trimLog() {
  try {
    if (fs.statSync(logFile()).size > 200 * 1024) fs.writeFileSync(logFile(), '');
  } catch (e) { /* no log yet */ }
}

// ---------------------------------------------------------------------------
// Saved data
// ---------------------------------------------------------------------------
function dataFile() {
  return path.join(app.getPath('userData'), 'widget-data.json');
}

function loadStore() {
  try {
    const raw = JSON.parse(fs.readFileSync(dataFile(), 'utf8'));
    store = {
      items: Array.isArray(raw.items) ? raw.items : [],
      settings: cleanSettings({ ...DEFAULT_SETTINGS, ...(raw.settings || {}) }),
      bounds: raw.bounds || null,
      google: { ...defaultGoogle(), ...(raw.google || {}) }
    };
  } catch (e) { /* first run: defaults */ }
}

function cleanSettings(s) {
  const op = Number(s.bgOpacity);
  return {
    theme: s.theme === 'light' ? 'light' : 'dark',
    weekStart: [0, 1, 6].includes(s.weekStart) ? s.weekStart : DEFAULT_SETTINGS.weekStart,
    weekend: Array.isArray(s.weekend)
      ? s.weekend.filter((n) => Number.isInteger(n) && n >= 0 && n <= 6)
      : DEFAULT_SETTINGS.weekend,
    clock24: !!s.clock24,
    autoStart: !!s.autoStart,
    locked: !!s.locked,
    bgOpacity: Number.isFinite(op) ? Math.min(1, Math.max(0.05, op)) : 1,
    desktopMode: s.desktopMode === 'behind' ? 'behind' : 'attached',
    accent: /^#[0-9a-f]{6}$/i.test(s.accent || '') ? s.accent.toLowerCase() : '',
    holidayColor: /^#[0-9a-f]{6}$/i.test(s.holidayColor || '') ? s.holidayColor.toLowerCase() : DEFAULT_SETTINGS.holidayColor,
    tasksPanel: !!s.tasksPanel,
    showCompleted: !!s.showCompleted,
    lowMemory: s.lowMemory !== false
  };
}

let saveTimer = null;
function saveSoon() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(writeNow, 250);
}

function writeNow() {
  try {
    fs.mkdirSync(path.dirname(dataFile()), { recursive: true });
    const tmp = dataFile() + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(store, null, 2), 'utf8');
    fs.renameSync(tmp, dataFile());
  } catch (e) {
    log('could not save data', e);
  }
}

// ---------------------------------------------------------------------------
// Window position helpers
// ---------------------------------------------------------------------------
function hwnd() {
  const buf = win.getNativeWindowHandle();
  return buf.length >= 8 ? Number(buf.readBigUInt64LE(0)) : buf.readUInt32LE(0);
}

function boundsAreVisible(b) {
  if (!b || typeof b.x !== 'number' || typeof b.y !== 'number') return false;
  return screen.getAllDisplays().some((d) => {
    const a = d.workArea;
    return b.x + 120 > a.x && b.x < a.x + a.width - 120 && b.y + 60 > a.y && b.y < a.y + a.height - 60;
  });
}

function defaultBounds() {
  const wa = screen.getPrimaryDisplay().workArea;
  const width = Math.min(DEFAULT_SIZE.width, Math.max(MIN.width, wa.width - 40));
  const height = Math.min(DEFAULT_SIZE.height, Math.max(MIN.height, wa.height - 40));
  return {
    x: wa.x + Math.round((wa.width - width) / 2),
    y: wa.y + Math.round((wa.height - height) / 2),
    width,
    height
  };
}

function initialBounds() {
  const s = store.bounds;
  if (s && boundsAreVisible(s)) {
    return {
      x: s.x,
      y: s.y,
      width: Math.max(MIN.width, s.width || DEFAULT_SIZE.width),
      height: Math.max(MIN.height, s.height || DEFAULT_SIZE.height)
    };
  }
  return defaultBounds();
}

function applyBounds(nb) {
  curBounds = nb;
  store.bounds = nb;
  if (isAttached) native.setBounds(hwnd(), host, nb, win);
  else win.setBounds(nb);
  saveSoon();
}

// ---------------------------------------------------------------------------
// Desktop attachment
// ---------------------------------------------------------------------------
function wantAttached() {
  return !FORCE_BEHIND && !attachFailed && store.settings.desktopMode === 'attached' && native.available;
}

function toBottom() {
  if (!win || win.isDestroyed()) return;
  if (native.available) {
    try { native.toBottom(hwnd()); } catch (e) { log('toBottom failed', e); }
  }
}

function statusText() {
  if (isAttached) return 'Attached under your desktop icons';
  if (raised) return 'Lifted for editing';
  if (FORCE_BEHIND) return 'Behind windows (safe mode)';
  if (store.settings.desktopMode === 'behind') return 'Behind windows';
  if (!native.available) return 'Behind windows (desktop attach needs Windows)';
  return 'Behind windows (could not attach to the desktop; see the log file)';
}

function pushStatus() {
  const t = statusText();
  if (tray) tray.setToolTip(`Calendar Widget - ${t}`);
  if (win && !win.isDestroyed()) win.webContents.send('status:changed', t);
}

// When locked and the widget is a normal window (not attached), let every click fall through to whatever is
// underneath. The page tells us when the pointer is over the lock button so that one button still works.
function applyIgnoreMouse() {
  if (!win || win.isDestroyed()) return;
  if (store.settings.locked && !isAttached) win.setIgnoreMouseEvents(true, { forward: true });
  else win.setIgnoreMouseEvents(false);
}

function toggleLock() {
  store.settings = { ...store.settings, locked: !store.settings.locked };
  endGesture();
  applyIgnoreMouse();
  saveSoon();
  buildTrayMenu();
  if (win && !win.isDestroyed()) win.webContents.send('settings:changed', store.settings);
}

function attachNow() {
  try {
    host = native.findDesktopHost();
    if (!host) {
      log('desktop layer not found');
      return false;
    }
    if (!native.attach(hwnd(), host)) return false;
    isAttached = true;
    raised = false;
    native.setBounds(hwnd(), host, curBounds, win);
    if (!native.startMouseHook(onMouse, hwnd())) log('mouse forwarding is not active');
    applyIgnoreMouse();
    log('attached to the desktop layer', { host, bounds: curBounds });
    return true;
  } catch (e) {
    log('attach failed', e);
    isAttached = false;
    return false;
  }
}

function detachNow() {
  try { native.stopMouseHook(); } catch (e) { log('stopMouseHook failed', e); }
  captured = false;
  rcaptured = false;
  hovering = false;
  try { native.detach(hwnd()); } catch (e) { log('detach failed', e); }
  isAttached = false;
  win.setBounds(curBounds);
  applyIgnoreMouse();
}

// Put the widget back on the desktop (under the icons, or behind windows).
function sink() {
  if (!win || win.isDestroyed()) return;
  raised = false;
  if (wantAttached()) {
    if (!isAttached && !attachNow()) {
      attachFailed = true;
      toBottom();
    }
  } else {
    toBottom();
  }
  pushStatus();
}

// Lift the widget so it can be used with the real mouse and keyboard.
function raise() {
  if (!win || win.isDestroyed()) return;
  if (store.settings.locked) return; // locked: only the lock button works, so there is nothing to lift for
  busy = true;
  setTimeout(() => { busy = false; }, 450);
  if (isAttached) detachNow();
  raised = true;
  if (!win.isVisible()) win.show();
  win.moveTop();
  win.focus();
  setTimeout(() => {
    if (raised && win && !win.isDestroyed() && !win.isFocused() && native.available) {
      try { native.forceForeground(hwnd()); } catch (e) { log('forceForeground failed', e); }
    }
  }, 200);
  pushStatus();
}

function toggleRaise() {
  if (raised && !overlayOpen) sink();
  else raise();
}

function applyDesktopMode() {
  if (!win || win.isDestroyed()) return;
  if (raised) {
    pushStatus();
    return; // takes effect when the widget goes back down
  }
  if (wantAttached()) {
    if (!isAttached) sink();
  } else {
    if (isAttached) detachNow();
    toBottom();
  }
  pushStatus();
}

function setDesktopMode(mode) {
  store.settings = { ...store.settings, desktopMode: mode === 'behind' ? 'behind' : 'attached' };
  attachFailed = false;
  saveSoon();
  applyDesktopMode();
  if (win && !win.isDestroyed()) win.webContents.send('settings:changed', store.settings);
  buildTrayMenu();
}

// ---------------------------------------------------------------------------
// Passing mouse clicks to the widget while it sits under the icon layer
// ---------------------------------------------------------------------------
let captured = false;
let rcaptured = false;
let hovering = false;
let lastMove = 0;

function inject(ev) {
  try {
    win.webContents.sendInputEvent(ev);
  } catch (e) { /* the page may be reloading */ }
}

function onMouse(type, x, y, probe) {
  if (type === 'down') hookLeftDown = true;
  else if (type === 'up') hookLeftDown = false;

  if (!isAttached || raised || !win || win.isDestroyed() || !win.isVisible()) return false;

  const b = curBounds;
  const locked = store.settings.locked;
  const rx = Math.round(Math.min(Math.max(x - b.x, 0), b.width - 1));
  const ry = Math.round(Math.min(Math.max(y - b.y, 0), b.height - 1));
  // Unlocked: the whole widget takes clicks. Locked: only the lock button does; everything else
  // goes straight through to the desktop (icons, files, selection) as if the widget was not there.
  let within = geo.contains(b, { x, y });
  if (locked) {
    const L = lockRect;
    within = !!L && within && x - b.x >= L.x - 4 && x - b.x < L.x + L.width + 4 && y - b.y >= L.y - 4 && y - b.y < L.y + L.height + 4;
  }

  switch (type) {
    case 'down':
      if (!within || probe() !== 'desktop') return false;
      captured = true;
      hovering = true;
      inject({ type: 'mouseMove', x: rx, y: ry });
      inject({ type: 'mouseDown', x: rx, y: ry, button: 'left', clickCount: 1 });
      return true;
    case 'up':
      if (!captured) return false;
      captured = false;
      inject({ type: 'mouseUp', x: rx, y: ry, button: 'left', clickCount: 1 });
      return true;
    case 'move': {
      const now = Date.now();
      if (now - lastMove < 16) return false;
      if (captured) {
        lastMove = now;
        inject({ type: 'mouseMove', x: rx, y: ry });
      } else if (within && probe() === 'desktop') {
        lastMove = now;
        hovering = true;
        inject({ type: 'mouseMove', x: rx, y: ry });
      } else if (hovering) {
        hovering = false;
        inject({ type: 'mouseLeave', x: rx, y: ry });
      }
      return false;
    }
    case 'rdown':
      if (!locked && within && probe() === 'desktop') {
        rcaptured = true; // keep the desktop's own right-click menu from popping up over the widget
        return true;
      }
      return false;
    case 'rup':
      if (rcaptured) {
        rcaptured = false;
        return true;
      }
      return false;
    default:
      return false;
  }
}

// ---------------------------------------------------------------------------
// Moving and resizing by hand
// ---------------------------------------------------------------------------
function leftIsDown() {
  if (isAttached) return hookLeftDown;
  if (native.available) {
    try { return native.isLeftDown(); } catch (e) { return true; }
  }
  return true; // the page reports the mouse release instead
}

function beginGesture(kind, edge) {
  if (!win || store.settings.locked || !curBounds) return;
  endGesture();
  const start = { cursor: native.available ? native.cursorPoint() : screen.getCursorScreenPoint(), bounds: { ...curBounds } };
  const t0 = Date.now();
  gesture = setInterval(() => {
    if (Date.now() - t0 > 120000 || !leftIsDown()) {
      endGesture();
      return;
    }
    const c = native.available ? native.cursorPoint() : screen.getCursorScreenPoint();
    const dx = c.x - start.cursor.x;
    const dy = c.y - start.cursor.y;
    applyBounds(kind === 'resize' ? geo.resizeBounds(start.bounds, edge, dx, dy, MIN) : geo.dragBounds(start.bounds, dx, dy));
  }, 16);
}

function endGesture() {
  if (gesture) {
    clearInterval(gesture);
    gesture = null;
    saveSoon();
  }
}

function resetBounds() {
  applyBounds(defaultBounds());
}

// ---------------------------------------------------------------------------
// Window and tray
// ---------------------------------------------------------------------------
function createWindow() {
  curBounds = initialBounds();

  win = new BrowserWindow({
    ...curBounds,
    minWidth: MIN.width,
    minHeight: MIN.height,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: false,
    show: false,
    skipTaskbar: true,
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    icon: path.join(__dirname, 'assets', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      backgroundThrottling: false
    }
  });

  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.on('did-finish-load', pushStatus);

  win.once('ready-to-show', () => {
    win.showInactive();
    applyIgnoreMouse();
    if (wantAttached()) {
      if (!attachNow()) {
        attachFailed = true;
        toBottom();
      }
    } else {
      toBottom();
    }
    pushStatus();
  });

  win.on('blur', () => {
    if (busy) return;
    if (isAttached) return;
    if (raised && wantAttached() && !overlayOpen) {
      setTimeout(() => {
        if (raised && !overlayOpen && !busy && win && !win.isDestroyed() && !win.isFocused()) sink();
      }, 150);
    } else if (!overlayOpen || !wantAttached()) {
      raised = false;
      setTimeout(toBottom, 60);
    }
  });

  let boundsTimer = null;
  const remember = () => {
    if (isAttached || gesture) return;
    clearTimeout(boundsTimer);
    boundsTimer = setTimeout(() => {
      if (!win || win.isDestroyed() || isAttached) return;
      curBounds = win.getBounds();
      store.bounds = curBounds;
      saveSoon();
    }, 400);
  };
  win.on('move', remember);
  win.on('resize', remember);

  win.on('close', (e) => {
    if (!quitting) {
      e.preventDefault();
      win.hide();
    }
  });
}

function buildTrayMenu() {
  if (!tray) return;
  const mode = store.settings.desktopMode;
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: 'Edit (bring to front)    Ctrl+Alt+C', click: raise, enabled: !store.settings.locked },
      { label: store.settings.locked ? 'Unlock widget' : 'Lock widget', click: toggleLock },
      { type: 'separator' },
      {
        label: 'Desktop position',
        submenu: [
          { label: 'Under desktop icons', type: 'radio', checked: mode === 'attached', click: () => setDesktopMode('attached') },
          { label: 'Behind windows', type: 'radio', checked: mode === 'behind', click: () => setDesktopMode('behind') }
        ]
      },
      { label: 'Reset position and size', click: resetBounds },
      { label: 'Open data folder', click: () => shell.openPath(app.getPath('userData')) },
      { type: 'separator' },
      { label: 'Quit', click: () => quitApp() }
    ])
  );
}

function createTray() {
  let img = nativeImage.createFromPath(path.join(__dirname, 'assets', 'icon.png'));
  if (!img.isEmpty()) img = img.resize({ width: 16, height: 16 });
  tray = new Tray(img);
  tray.setToolTip('Calendar Widget');
  tray.on('click', toggleRaise);
  buildTrayMenu();
}

function quitApp() {
  quitting = true;
  endGesture();
  try { native.stopMouseHook(); } catch (e) { /* ignore */ }
  writeNow();
  app.quit();
}

// ---------------------------------------------------------------------------
// Start-up of the "start with Windows" setting
// ---------------------------------------------------------------------------
function applyAutoStart(on) {
  try {
    if (app.isPackaged) {
      app.setLoginItemSettings({ openAtLogin: !!on });
    } else {
      app.setLoginItemSettings({ openAtLogin: !!on, path: process.execPath, args: [app.getAppPath()] });
    }
  } catch (e) {
    log('could not change auto-start', e);
  }
}

// ---------------------------------------------------------------------------
// Google Calendar and Google Tasks
// ---------------------------------------------------------------------------
// CW_GOOGLE_BASES lets tests point the app at a pretend Google server. CW_TEST_AUTOAPPROVE does the same for sign-in.
const googleBases = (() => {
  try { return JSON.parse(process.env.CW_GOOGLE_BASES || '{}'); } catch (e) { return {}; }
})();

// The Client ID, Client secret and sign-in token are kept in one file, encrypted with Windows when possible.
let authCache;
const authStore = {
  file: () => path.join(app.getPath('userData'), 'google-auth.bin'),
  load() {
    if (authCache !== undefined) return authCache;
    try {
      const buf = fs.readFileSync(this.file());
      authCache = JSON.parse(buf[0] === 0x7b ? buf.toString('utf8') : safeStorage.decryptString(buf));
    } catch (e) {
      authCache = null;
    }
    return authCache;
  },
  save(obj) {
    authCache = obj;
    try {
      const json = JSON.stringify(obj);
      const data = safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(json) : Buffer.from(json, 'utf8');
      fs.mkdirSync(path.dirname(this.file()), { recursive: true });
      fs.writeFileSync(this.file(), data);
    } catch (e) {
      log('could not save the Google sign-in', e);
    }
  }
};

const googleClient = new GoogleClient({
  fetch: (url, opts) => net.fetch(url, opts),
  bases: googleBases,
  auth: authStore,
  openExternal: (url) => (process.env.CW_TEST_AUTOAPPROVE ? net.fetch(url).catch(() => {}) : shell.openExternal(url)),
  log
});

let syncing = false;
let syncDelay = null;

function googleStatus() {
  const a = authStore.load() || {};
  const g = store.google;
  return {
    configured: !!(a.clientId && a.clientSecret),
    clientId: a.clientId || '',
    connected: googleClient.isConnected(),
    needsReconnect: googleClient.needsReconnect(),
    syncing,
    email: g.email || '',
    lastSync: g.lastSync || 0,
    lastError: g.lastError || '',
    calendars: g.calendars || []
  };
}

function pushGoogle() {
  if (win && !win.isDestroyed()) win.webContents.send('google:status', googleStatus());
}

function pushItems() {
  if (win && !win.isDestroyed()) win.webContents.send('items:changed');
}

function friendlyError(e) {
  if (e && e.fatal) return 'Google sign-in has expired. Please reconnect.';
  const m = String((e && e.message) || e);
  if (/fetch failed|network|ENOTFOUND|ECONN|ETIMEDOUT|ERR_INTERNET|ERR_NAME|ERR_CONNECTION/i.test(m)) return 'No internet connection. It will try again soon.';
  return m;
}

async function runSync(reason) {
  if (syncing || !googleClient.isConnected()) return googleStatus();
  syncing = true;
  pushGoogle();
  try {
    const ctx = {
      client: googleClient,
      google: store.google,
      now: Date.now(),
      log,
      getItems: () => store.items,
      setItems: (arr) => { store.items = arr; }
    };
    const stats = await syncAll(ctx);
    store.google.lastSync = Date.now();
    store.google.lastError = stats.errors.length ? stats.errors.join(' | ') : '';
    log('sync finished', reason, { pulled: stats.pulled, pushed: stats.pushed, removed: stats.removed, failed: stats.failed });
  } catch (e) {
    store.google.lastError = friendlyError(e);
    log('sync failed', reason, e && e.message);
  } finally {
    syncing = false;
    saveSoon();
    pushGoogle();
    pushItems();
  }
  return googleStatus();
}

function scheduleSync(ms) {
  clearTimeout(syncDelay);
  syncDelay = setTimeout(() => runSync('change'), ms);
}

function guidePath() {
  return app.isPackaged ? path.join(process.resourcesPath, 'Google Setup Guide.html') : path.join(__dirname, 'Google Setup Guide.html');
}

// ---------------------------------------------------------------------------
// Messages from the interface
// ---------------------------------------------------------------------------
function registerIpc() {
  ipcMain.handle('state:get', () => ({ items: store.items, settings: store.settings, status: statusText(), google: googleStatus() }));

  ipcMain.handle('items:save', (_e, items) => {
    if (!Array.isArray(items) || items.length > 50000) return false;
    store.items = core.mergeSavedItems(store.items, items);
    saveSoon();
    if (googleClient.isConnected()) scheduleSync(20000);
    return true;
  });

  ipcMain.handle('google:status', () => googleStatus());

  ipcMain.handle('google:save-credentials', (_e, id, secret) => {
    const clientId = String(id || '').trim();
    const clientSecret = String(secret || '').trim();
    if (!clientId || !clientSecret) return { ok: false, error: 'Enter both the Client ID and the Client secret.' };
    googleClient.saveCredentials(clientId, clientSecret);
    pushGoogle();
    return { ok: true };
  });

  ipcMain.handle('google:connect', async () => {
    try {
      await googleClient.connect();
      store.google.lastError = '';
      pushGoogle();
      runSync('connect'); // runs in the background
      return { ok: true };
    } catch (e) {
      log('Google sign-in failed', e && e.message);
      return { ok: false, error: friendlyError(e) };
    }
  });

  ipcMain.handle('google:cancel', () => {
    googleClient.cancelSignIn();
    return true;
  });

  ipcMain.handle('google:sync', () => runSync('manual'));

  ipcMain.handle('google:disconnect', async () => {
    await googleClient.disconnect();
    store.google.lastError = '';
    saveSoon();
    pushGoogle();
    return googleStatus();
  });

  ipcMain.handle('google:calendar-hidden', (_e, id, hidden) => {
    const c = store.google.calendars.find((x) => x.id === id);
    if (c) {
      c.hidden = !!hidden;
      saveSoon();
      pushGoogle();
    }
    return true;
  });

  ipcMain.handle('google:open-guide', () => shell.openPath(guidePath()));

  ipcMain.handle('settings:save', (_e, s) => {
    if (!s || typeof s !== 'object') return false;
    const prev = store.settings;
    store.settings = cleanSettings(s);
    if (prev.autoStart !== store.settings.autoStart) applyAutoStart(store.settings.autoStart);
    if (prev.locked !== store.settings.locked) {
      endGesture();
      applyIgnoreMouse();
      buildTrayMenu();
    }
    if (prev.desktopMode !== store.settings.desktopMode) {
      attachFailed = false;
      applyDesktopMode();
      buildTrayMenu();
    }
    saveSoon();
    return true;
  });

  ipcMain.on('win:gesture', (_e, kind, edge) => {
    const safeEdge = typeof edge === 'string' && /^(n|s|e|w|ne|nw|se|sw)$/.test(edge) ? edge : 'se';
    beginGesture(kind === 'resize' ? 'resize' : 'drag', safeEdge);
  });
  ipcMain.on('win:gesture-end', endGesture);

  ipcMain.on('ui:lock-rect', (_e, r) => {
    if (r && [r.x, r.y, r.width, r.height].every((n) => Number.isFinite(n))) lockRect = { x: r.x, y: r.y, width: r.width, height: r.height };
  });

  // The pointer entered or left the lock button while the widget is locked and click-through.
  ipcMain.on('win:interactive', (_e, on) => {
    if (win && !win.isDestroyed() && store.settings.locked && !isAttached) {
      if (on) win.setIgnoreMouseEvents(false);
      else win.setIgnoreMouseEvents(true, { forward: true });
    }
  });

  ipcMain.on('ui:overlay', (_e, open) => {
    overlayOpen = !!open;
    if (overlayOpen) {
      raise();
    } else if (raised) {
      if (wantAttached()) {
        sink();
      } else {
        raised = false; // "behind windows" mode: it drops back when you click elsewhere
        pushStatus();
      }
    }
  });

  ipcMain.handle('app:quit', () => quitApp());
}

// ---------------------------------------------------------------------------
// Start-up
// ---------------------------------------------------------------------------
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', raise);

  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    trimLog();
    log('starting', { version: app.getVersion(), safeMode: FORCE_BEHIND, platform: process.platform });
    loadStore();
    native.init(log);
    registerIpc();
    createWindow();
    createTray();
    applyAutoStart(store.settings.autoStart);
    setTimeout(() => runSync('startup'), 4000);
    setInterval(() => runSync('timer'), 5 * 60 * 1000);
    if (!globalShortcut.register(HOTKEY, toggleRaise)) log('shortcut Ctrl+Alt+C is already used by another program');
  });

  app.on('will-quit', () => {
    globalShortcut.unregisterAll();
    try { native.stopMouseHook(); } catch (e) { /* ignore */ }
  });

  app.on('before-quit', () => {
    quitting = true;
    writeNow();
  });

  app.on('window-all-closed', () => {});
}
