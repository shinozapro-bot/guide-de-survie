const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('guideApp', {
  iaEtat: () => ipcRenderer.invoke('ia:etat'),
  iaInstaller: () => ipcRenderer.invoke('ia:installer'),
  onProgres: cb => ipcRenderer.on('ia:progres', (_e, p) => cb(p)),
});
