const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('officeDriveAPI', {
  getStatus: () => ipcRenderer.invoke('get-status'),
  startAll: () => ipcRenderer.invoke('start-all'),
  stopBackend: () => ipcRenderer.invoke('stop-backend'),
  restartBackend: () => ipcRenderer.invoke('restart-backend'),
  startOnlyOffice: () => ipcRenderer.invoke('start-onlyoffice'),
  restartOnlyOffice: () => ipcRenderer.invoke('restart-onlyoffice'),
  refreshLanIp: () => ipcRenderer.invoke('refresh-lan-ip'),
  openLocalApp: () => ipcRenderer.invoke('open-local-app'),
  openStorageFolder: () => ipcRenderer.invoke('open-storage-folder'),
  getLogs: () => ipcRenderer.invoke('get-logs'),
  clearLogs: () => ipcRenderer.invoke('clear-logs'),
  getAutoStart: () => ipcRenderer.invoke('get-auto-start'),
  setAutoStart: (enabled) => ipcRenderer.invoke('set-auto-start', enabled),
  quitApp: () => ipcRenderer.invoke('quit-app'),
  onStatusUpdate: (cb) => {
    const listener = (_event, status) => cb(status);
    ipcRenderer.on('status-update', listener);
    return () => ipcRenderer.removeListener('status-update', listener);
  },
  onLogLine: (cb) => {
    const listener = (_event, line) => cb(line);
    ipcRenderer.on('log-line', listener);
    return () => ipcRenderer.removeListener('log-line', listener);
  },
});
