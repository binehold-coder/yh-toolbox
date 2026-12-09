// Desktop shell: mounts the shared core with Mac abilities from preload.cjs.
import { mount } from '/core/index.js';
const N = window.yhNative;
const toBytes = async (f) => ({ name: f.name, data: new Uint8Array(await f.arrayBuffer()) });
const root = document.getElementById('root');
root.classList.add('mac');
mount(root, {
  name: 'desktop',
  wide: true,   // tools may use a two-column layout
  alert: (m) => alert(m),
  saveFiles: async (files, srcPath) => { window.__lastSave = await N.save(await Promise.all(files.map(toBytes)), srcPath || null); },
  openExternal: (u) => N.openExternal(u),
  native: {
    has: N.has, run: N.run, pathFor: N.pathFor, reveal: N.reveal,
    heicToBitmap: async (file) => createImageBitmap(new Blob([await N.heicToJpeg(N.pathFor(file))], { type: 'image/jpeg' })),
  },
});

// Mac look (desktop/web/mac.css): core injects core/ui.css during mount, so move our sheet after it to win ties.
document.head.append(document.getElementById('maccss'));
document.querySelector('.yh-side')?.append(Object.assign(document.createElement('p'), { className: 'yh-foot', textContent: 'Всё работает офлайн. Файлы не уходят с этого Мака.' }));
document.body.prepend(Object.assign(document.createElement('div'), { className: 'mac-drag' }));
