const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('plannerUpdates', {
  state: () => ipcRenderer.invoke('update-state'),
  install: () => ipcRenderer.send('update-install'),
  onChange: (listener) => ipcRenderer.on('update-state', (event, state) => listener(state)),
});

contextBridge.exposeInMainWorld('plannerTimer', {
  isOpen: () => ipcRenderer.invoke('timer-open'),
  toggle: () => ipcRenderer.send('timer-toggle'),
  onChange: (listener) => ipcRenderer.on('timer-open', (event, open) => listener(open)),
});

// Every call answers { ok: true, value } or { ok: false, code }. The page never gets to see the API key.
contextBridge.exposeInMainWorld('plannerPlayers', {
  load: (name, profileId, refresh) => ipcRenderer.invoke('player-load', name, profileId, refresh),
  hasKey: () => ipcRenderer.invoke('player-has-key'),
  saveKey: (key) => ipcRenderer.invoke('player-save-key', key),
  removeKey: () => ipcRenderer.invoke('player-remove-key'),
});
