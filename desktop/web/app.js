// Desktop shell: mounts the shared core with Mac abilities from preload.cjs.
import { mount } from '/core/index.js';
const N = window.yhNative;
const toBytes = async (f) => ({ name: f.name, data: new Uint8Array(await f.arrayBuffer()) });
mount(document.getElementById('root'), {
  name: 'desktop',
  alert: (m) => alert(m),
  saveFiles: async (files, srcPath) => { window.__lastSave = await N.save(await Promise.all(files.map(toBytes)), srcPath || null); },
  openExternal: (u) => N.openExternal(u),
  native: {
    has: N.has, run: N.run, pathFor: N.pathFor, reveal: N.reveal,
    heicToBitmap: async (file) => createImageBitmap(new Blob([await N.heicToJpeg(N.pathFor(file))], { type: 'image/jpeg' })),
  },
});
