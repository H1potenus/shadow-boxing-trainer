// Exposes a narrow, safe bridge to the renderer.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('native', {
  loadSettings: () => ipcRenderer.invoke('settings:load'),
  saveSettings: (obj) => ipcRenderer.invoke('settings:save', obj),
  setAlwaysOnTop: (on) => ipcRenderer.invoke('win:alwaysOnTop', on),
  toggleFullscreen: () => ipcRenderer.invoke('win:fullscreen'),
  keepAwake: (on) => ipcRenderer.invoke('power:keepAwake', on),
});
