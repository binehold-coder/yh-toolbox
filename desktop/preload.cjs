// The only bridge between the page and macOS. The page gets these functions and nothing else.
const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('yhNative', {
  has: (name) => ipcRenderer.invoke('has', name),
  run: (name, payload) => ipcRenderer.invoke('run', name, payload),
  pathFor: (file) => { try { return webUtils.getPathForFile(file) || null; } catch { return null; } },
  reveal: (p) => ipcRenderer.invoke('reveal', p),
  heicToJpeg: (p) => ipcRenderer.invoke('heic-to-jpeg', p),
  save: (files, srcPath) => ipcRenderer.invoke('save', files, srcPath),
  openExternal: (u) => ipcRenderer.invoke('open-external', u),
});
