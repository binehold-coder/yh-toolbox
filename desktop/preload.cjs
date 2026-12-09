// The only bridge between the page and macOS. The page gets these functions and nothing else.
const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('yhNative', {
  has: (name) => ipcRenderer.invoke('has', name),
  // onEvent gets progress events ({progress, part, parts}) of this job only.
  run: async (name, payload, onEvent) => {
    const id = Math.random().toString(36).slice(2), listener = (_e, jobId, ev) => { if (jobId === id && onEvent) onEvent(ev); };
    ipcRenderer.on('run-event', listener);
    try { return await ipcRenderer.invoke('run', name, payload, id); } finally { ipcRenderer.removeListener('run-event', listener); }
  },
  pathFor: (file) => { try { return webUtils.getPathForFile(file) || null; } catch { return null; } },
  reveal: (p) => ipcRenderer.invoke('reveal', p),
  heicToJpeg: (p) => ipcRenderer.invoke('heic-to-jpeg', p),
  save: (files, srcPath) => ipcRenderer.invoke('save', files, srcPath),
  openExternal: (u) => ipcRenderer.invoke('open-external', u),
});
