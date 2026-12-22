const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('plannerUpdates', {
  state: () => ipcRenderer.invoke('update-state'),
  install: () => ipcRenderer.send('update-install'),
  onChange: (listener) => ipcRenderer.on('update-state', (event, state) => listener(state)),
});
