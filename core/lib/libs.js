// Heavy libraries are loaded once, on first use: pdf-lib and fontkit as classic scripts, pdf.js as a module.
const BASE = new URL('../vendor/', import.meta.url);
const loadScript = (name) => new Promise((ok, bad) => {
  const s = document.createElement('script'); s.src = new URL(name, BASE);
  s.onload = ok; s.onerror = () => bad(new Error('Не загрузилась библиотека ' + name)); document.head.appendChild(s);
});
let cached = null;
export function loadLibs() {
  if (!cached) cached = (async () => {
    if (!window.PDFLib) await loadScript('pdf-lib.min.js');
    if (!window.fontkit) await loadScript('fontkit.umd.min.js');
    const pdfjs = await import(new URL('pdf.min.mjs', BASE));
    pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdf.worker.min.mjs', BASE).href;
    return { pdfjs, PDFLib: window.PDFLib, fontkit: window.fontkit };
  })();
  return cached;
}
export const fontUrl = new URL('DejaVuSans.ttf', BASE);
export async function loadFont(doc) {          // embeds a font that has Cyrillic + French letters
  const { fontkit } = await loadLibs();
  doc.registerFontkit(fontkit);
  return doc.embedFont(new Uint8Array(await (await fetch(fontUrl)).arrayBuffer()), { subset: true });
}
