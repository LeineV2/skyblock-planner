const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('plannerUpdates', {
  state: () => ipcRenderer.invoke('update-state'),
  install: () => ipcRenderer.send('update-install'),
  useActions: (on) => ipcRenderer.send('update-channel', on ? 'actions' : 'releases'),
  onChange: (listener) => ipcRenderer.on('update-state', (event, state) => listener(state)),
});

contextBridge.exposeInMainWorld('plannerWindow', {
  platform: process.platform,
  setGlass: (on, place) => ipcRenderer.send('window-glass', on, place),
  minimize: () => ipcRenderer.send('window-minimize'),
  maximize: () => ipcRenderer.send('window-maximize'),
  close: () => ipcRenderer.send('window-close'),
  onMaximized: (listener) => ipcRenderer.on('window-maximized', (event, maximized) => listener(maximized)),
});

contextBridge.exposeInMainWorld('plannerTimer', {
  isOpen: () => ipcRenderer.invoke('timer-open'),
  toggle: () => ipcRenderer.send('timer-toggle'),
  onChange: (listener) => ipcRenderer.on('timer-open', (event, open) => listener(open)),
});

contextBridge.exposeInMainWorld('plannerNotifications', {
  show: (notes, sound) => ipcRenderer.send('notifications-show', notes, sound),
  // For the pop-up itself.
  current: () => ipcRenderer.invoke('notifications-current'),
  dismiss: (id) => ipcRenderer.send('notifications-dismiss', id),
  onChange: (listener) => ipcRenderer.on('notifications-current', (event, notes) => listener(notes)),
});

// Every call answers { ok: true, value } or { ok: false, code }. The page never gets to see the API key.
contextBridge.exposeInMainWorld('plannerPlayers', {
  load: (name, profileId, refresh) => ipcRenderer.invoke('player-load', name, profileId, refresh),
  hasKey: () => ipcRenderer.invoke('player-has-key'),
  saveKey: (key) => ipcRenderer.invoke('player-save-key', key),
  removeKey: () => ipcRenderer.invoke('player-remove-key'),
});
