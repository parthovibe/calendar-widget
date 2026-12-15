'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  getState: () => ipcRenderer.invoke('state:get'),
  saveItems: (items) => ipcRenderer.invoke('items:save', items),
  saveSettings: (settings) => ipcRenderer.invoke('settings:save', settings),
  quit: () => ipcRenderer.invoke('app:quit'),

  // moving and resizing by hand (the window has no normal frame)
  startDrag: () => ipcRenderer.send('win:gesture', 'drag'),
  startResize: (edge) => ipcRenderer.send('win:gesture', 'resize', edge),
  endGesture: () => ipcRenderer.send('win:gesture-end'),

  // locked mode: where the lock button is, and whether the pointer is over it
  lockRect: (r) => ipcRenderer.send('ui:lock-rect', r),
  setInteractive: (on) => ipcRenderer.send('win:interactive', !!on),

  // tells the app a dialog is open, so the widget can lift up for typing
  overlay: (open) => ipcRenderer.send('ui:overlay', !!open),

  // Google Calendar / Tasks
  googleStatus: () => ipcRenderer.invoke('google:status'),
  googleSaveCredentials: (id, secret) => ipcRenderer.invoke('google:save-credentials', id, secret),
  googleConnect: () => ipcRenderer.invoke('google:connect'),
  googleCancel: () => ipcRenderer.invoke('google:cancel'),
  googleSync: () => ipcRenderer.invoke('google:sync'),
  googleDisconnect: () => ipcRenderer.invoke('google:disconnect'),
  googleCalendarHidden: (id, hidden) => ipcRenderer.invoke('google:calendar-hidden', id, !!hidden),
  googleOpenGuide: () => ipcRenderer.invoke('google:open-guide'),
  onGoogle: (cb) => ipcRenderer.on('google:status', (_e, g) => cb(g)),
  onItemsChanged: (cb) => ipcRenderer.on('items:changed', () => cb()),

  // pushed from the main process (for example when the tray menu changes something)
  onSettings: (cb) => ipcRenderer.on('settings:changed', (_e, s) => cb(s)),
  onStatus: (cb) => ipcRenderer.on('status:changed', (_e, t) => cb(t))
});
