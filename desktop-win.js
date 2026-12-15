'use strict';

// Everything that talks to Windows itself lives in this one file.
// On any other system (or if something fails) `available` stays false and the
// rest of the app falls back to the simple "behind windows" behaviour.

const { screen } = require('electron');

let log = () => {};
let koffi = null;
let MSLL = null;
const f = {};
let hookHandle = 0;
let hookCb = null;
let savedStyle = null;

const DESKTOP_CLASSES = new Set(['SysListView32', 'SHELLDLL_DefView', 'WorkerW', 'Progman']);
const MOUSE_MESSAGES = { 0x200: 'move', 0x201: 'down', 0x202: 'up', 0x204: 'rdown', 0x205: 'rup' };

// Window styles and flags
const GWL_STYLE = -16;
const WS_POPUP = 0x80000000;
const WS_CHILD = 0x40000000;
const WS_VISIBLE = 0x10000000;
const SWP_NOSIZE = 0x0001;
const SWP_NOMOVE = 0x0002;
const SWP_NOZORDER = 0x0004;
const SWP_NOACTIVATE = 0x0010;
const SWP_FRAMECHANGED = 0x0020;
const HWND_BOTTOM = 1;

// The Windows function signatures we use. Kept as plain text so they can be checked on any system.
const DECLARATIONS = {
  user32: [
    'intptr_t __stdcall FindWindowW(str16 cls, str16 name)',
    'intptr_t __stdcall FindWindowExW(intptr_t parent, intptr_t after, str16 cls, str16 name)',
    'intptr_t __stdcall SendMessageTimeoutW(intptr_t hwnd, uint32_t msg, uintptr_t wp, intptr_t lp, uint32_t flags, uint32_t timeout, void *result)',
    'bool __stdcall EnumWindows(CWEnumProc *cb, intptr_t lParam)',
    'intptr_t __stdcall GetParent(intptr_t hwnd)',
    'intptr_t __stdcall SetParent(intptr_t child, intptr_t parent)',
    'intptr_t __stdcall GetWindowLongPtrW(intptr_t hwnd, int index)',
    'intptr_t __stdcall SetWindowLongPtrW(intptr_t hwnd, int index, intptr_t value)',
    'bool __stdcall SetWindowPos(intptr_t hwnd, intptr_t after, int x, int y, int cx, int cy, uint32_t flags)',
    'bool __stdcall ScreenToClient(intptr_t hwnd, _Inout_ CWPOINT *pt)',
    'intptr_t __stdcall WindowFromPoint(CWPOINT pt)',
    'bool __stdcall IsChild(intptr_t parent, intptr_t hwnd)',
    'int __stdcall GetClassNameW(intptr_t hwnd, void *buf, int max)',
    'int16_t __stdcall GetAsyncKeyState(int vk)',
    'void __stdcall keybd_event(uint8_t vk, uint8_t scan, uint32_t flags, uintptr_t extra)',
    'bool __stdcall SetForegroundWindow(intptr_t hwnd)',
    'intptr_t __stdcall SetWindowsHookExW(int id, CWHookProc *fn, intptr_t module, uint32_t thread)',
    'intptr_t __stdcall CallNextHookEx(intptr_t hook, int code, uintptr_t wp, void *lp)',
    'bool __stdcall UnhookWindowsHookEx(intptr_t hook)'
  ],
  kernel32: ['intptr_t __stdcall GetModuleHandleW(str16 name)']
};

function setupTypes(k) {
  k.struct('CWPOINT', { x: 'int32_t', y: 'int32_t' });
  const msll = k.struct('CWMSLL', {
    pt: 'CWPOINT',
    mouseData: 'uint32_t',
    flags: 'uint32_t',
    time: 'uint32_t',
    dwExtraInfo: 'uintptr_t'
  });
  k.proto('bool __stdcall CWEnumProc(intptr_t hwnd, intptr_t lParam)');
  k.proto('intptr_t __stdcall CWHookProc(int nCode, uintptr_t wParam, void *lParam)');
  return msll;
}

function funcName(decl) {
  return /(\w+)\(/.exec(decl)[1];
}

function init(logger) {
  if (typeof logger === 'function') log = logger;
  if (process.platform !== 'win32') return false;
  try {
    koffi = require('koffi');
    MSLL = setupTypes(koffi);
    for (const lib of Object.keys(DECLARATIONS)) {
      const dll = koffi.load(lib + '.dll');
      for (const decl of DECLARATIONS[lib]) f[funcName(decl)] = dll.func(decl);
    }
    api.available = true;
    log('native layer ready');
    return true;
  } catch (e) {
    api.available = false;
    log('native layer failed to load', e);
    return false;
  }
}

// ---------------------------------------------------------------------------
// Finding the desktop layer that sits between the wallpaper and the icons
// ---------------------------------------------------------------------------
function findDesktopHost() {
  const progman = f.FindWindowW('Progman', null);
  if (!progman) return 0;

  // Ask Windows to create the extra "WorkerW" layer behind the icons.
  f.SendMessageTimeoutW(progman, 0x052c, 0xd, 0x1, 0, 1000, null);

  let host = 0;
  const cb = koffi.register((hwnd) => {
    const defView = f.FindWindowExW(hwnd, 0, 'SHELLDLL_DefView', null);
    if (defView) {
      const next = f.FindWindowExW(0, hwnd, 'WorkerW', null);
      if (next) host = next;
    }
    return true;
  }, koffi.pointer(koffi.proto('CWEnumProc')));
  try {
    f.EnumWindows(cb, 0);
  } finally {
    koffi.unregister(cb);
  }

  // Newer Windows builds keep that layer inside Progman instead.
  if (!host) host = f.FindWindowExW(progman, 0, 'WorkerW', null);
  log('desktop host window', host);
  return host;
}

function attach(hwnd, host) {
  savedStyle = f.GetWindowLongPtrW(hwnd, GWL_STYLE);
  const childStyle = (((savedStyle & ~WS_POPUP) | WS_CHILD | WS_VISIBLE) | 0);
  f.SetWindowLongPtrW(hwnd, GWL_STYLE, childStyle);
  f.SetParent(hwnd, host);
  const parent = f.GetParent(hwnd);
  if (parent !== host) {
    log('SetParent did not take effect', { parent, host });
    f.SetParent(hwnd, 0);
    f.SetWindowLongPtrW(hwnd, GWL_STYLE, savedStyle);
    return false;
  }
  f.SetWindowPos(hwnd, 0, 0, 0, 0, 0, SWP_NOSIZE | SWP_NOMOVE | SWP_NOZORDER | SWP_NOACTIVATE | SWP_FRAMECHANGED);
  return true;
}

function detach(hwnd) {
  f.SetParent(hwnd, 0);
  if (savedStyle !== null) f.SetWindowLongPtrW(hwnd, GWL_STYLE, savedStyle);
  f.SetWindowPos(hwnd, 0, 0, 0, 0, 0, SWP_NOSIZE | SWP_NOMOVE | SWP_NOZORDER | SWP_NOACTIVATE | SWP_FRAMECHANGED);
}

// rect is in DIP (screen coordinates). When attached, Windows wants coordinates
// relative to the desktop layer, so convert.
function setBounds(hwnd, host, rect, win) {
  const r = screen.dipToScreenRect(win, rect);
  const pt = { x: r.x, y: r.y };
  if (host) f.ScreenToClient(host, pt);
  f.SetWindowPos(hwnd, 0, pt.x, pt.y, r.width, r.height, SWP_NOZORDER | SWP_NOACTIVATE);
}

function toBottom(hwnd) {
  f.SetWindowPos(hwnd, HWND_BOTTOM, 0, 0, 0, 0, SWP_NOSIZE | SWP_NOMOVE | SWP_NOACTIVATE);
}

// Windows sometimes refuses to give keyboard focus to a window; tapping Alt first is the usual workaround.
function forceForeground(hwnd) {
  f.keybd_event(0x12, 0, 0, 0);
  f.keybd_event(0x12, 0, 2, 0);
  f.SetForegroundWindow(hwnd);
}

function isLeftDown() {
  return (f.GetAsyncKeyState(0x01) & 0x8000) !== 0;
}

function cursorPoint() {
  return screen.getCursorScreenPoint();
}

// ---------------------------------------------------------------------------
// Mouse hook: sees every click on the PC, so clicks that land on the widget
// (which sits under the icon layer) can be passed to it.
// handler(type, dipX, dipY, probe) -> true to swallow the event.
// probe() -> 'desktop' | 'ours' | 'other' tells what is on top at that point.
// ---------------------------------------------------------------------------
function pointKind(px, py, ours) {
  const h = f.WindowFromPoint({ x: px, y: py });
  if (!h) return 'other';
  if (h === ours || f.IsChild(ours, h)) return 'ours';
  const buf = Buffer.alloc(256);
  const n = f.GetClassNameW(h, buf, 128);
  const cls = buf.toString('utf16le', 0, Math.max(0, n) * 2);
  return DESKTOP_CLASSES.has(cls) ? 'desktop' : 'other';
}

function startMouseHook(handler, ownerHwnd) {
  stopMouseHook();
  let lastMoveAt = 0;
  hookCb = koffi.register((nCode, wParam, lParam) => {
    if (nCode >= 0) {
      try {
        const type = MOUSE_MESSAGES[Number(wParam)];
        if (type === 'move') {
          // A mouse reports 125+ moves a second. Handle at most ~40 of them: the rest are skipped
          // before any decoding, which keeps the CPU cost of this system-wide hook small.
          const t = Date.now();
          if (t - lastMoveAt < 25) return f.CallNextHookEx(0, nCode, wParam, lParam);
          lastMoveAt = t;
        }
        if (type) {
          const s = koffi.decode(lParam, MSLL);
          const dip = screen.screenToDipPoint({ x: s.pt.x, y: s.pt.y });
          if (handler(type, dip.x, dip.y, () => pointKind(s.pt.x, s.pt.y, ownerHwnd))) return 1;
        }
      } catch (e) {
        log('mouse hook error', e);
      }
    }
    return f.CallNextHookEx(0, nCode, wParam, lParam);
  }, koffi.pointer(koffi.proto('CWHookProc')));

  hookHandle = f.SetWindowsHookExW(14, hookCb, f.GetModuleHandleW(null), 0);
  if (!hookHandle) {
    koffi.unregister(hookCb);
    hookCb = null;
    log('could not install the mouse hook');
    return false;
  }
  return true;
}

function stopMouseHook() {
  if (hookHandle) {
    try { f.UnhookWindowsHookEx(hookHandle); } catch (e) { log('unhook error', e); }
    hookHandle = 0;
  }
  if (hookCb) {
    try { koffi.unregister(hookCb); } catch (e) { /* already gone */ }
    hookCb = null;
  }
}

const api = {
  available: false,
  init,
  findDesktopHost,
  attach,
  detach,
  setBounds,
  toBottom,
  forceForeground,
  isLeftDown,
  cursorPoint,
  startMouseHook,
  stopMouseHook,
  // exposed so the signatures can be checked by tests on any system
  __test: { DECLARATIONS, setupTypes, funcName }
};

module.exports = api;
