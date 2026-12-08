import { el } from './util.js';

const KEY = 'yh.signature.v1';
export const savedSignature = () => { try { return localStorage.getItem(KEY); } catch (e) { return null; } };
const store = (url) => { try { localStorage.setItem(KEY, url); } catch (e) { /* storage may be unavailable */ } };
export const forgetSignature = () => { try { localStorage.removeItem(KEY); } catch (e) { /* ignore */ } };

/** Trim transparent margins of a canvas and return {url, bytes, w, h} (PNG). */
async function trim(canvas) {
  const w = canvas.width, h = canvas.height, d = canvas.getContext('2d').getImageData(0, 0, w, h).data;
  let x0 = w, y0 = h, x1 = 0, y1 = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 20) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 <= x0 || y1 <= y0) return null;
  const pad = 6, c = document.createElement('canvas');
  c.width = x1 - x0 + 1 + pad * 2; c.height = y1 - y0 + 1 + pad * 2;
  c.getContext('2d').drawImage(canvas, x0, y0, x1 - x0 + 1, y1 - y0 + 1, pad, pad, x1 - x0 + 1, y1 - y0 + 1);
  const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
  return fromBytes(new Uint8Array(await blob.arrayBuffer()), c.width, c.height);
}
const fromBytes = (bytes, w, h) => ({ bytes, w, h, url: URL.createObjectURL(new Blob([bytes], { type: 'image/png' })) });

export async function signatureFromDataUrl(url) {
  const img = new Image(); img.src = url; await img.decode();
  const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight; c.getContext('2d').drawImage(img, 0, 0);
  return trim(c);
}

/** Opens a modal pad. Resolves {bytes,url,w,h} or null if cancelled. */
export function drawSignature() {
  return new Promise((resolve) => {
    const cv = el('canvas', { class: 'sp-cv' }); cv.width = 900; cv.height = 340;
    const ctx = cv.getContext('2d'); ctx.lineWidth = 5; ctx.lineCap = ctx.lineJoin = 'round'; ctx.strokeStyle = '#0a1a5c';
    let down = false, last = null;
    const pos = (e) => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * cv.width / r.width, (e.clientY - r.top) * cv.height / r.height]; };
    cv.onpointerdown = (e) => { down = true; last = pos(e); cv.setPointerCapture(e.pointerId); ctx.beginPath(); ctx.arc(last[0], last[1], 2.5, 0, 7); ctx.fillStyle = '#0a1a5c'; ctx.fill(); e.preventDefault(); };
    cv.onpointermove = (e) => { if (!down) return; const p = pos(e); ctx.beginPath(); ctx.moveTo(last[0], last[1]); ctx.lineTo(p[0], p[1]); ctx.stroke(); last = p; };
    cv.onpointerup = cv.onpointercancel = () => { down = false; };
    const close = (v) => { m.remove(); resolve(v); };
    const m = el('div', { class: 'sp-modal' }, el('div', { class: 'sp-box' },
      el('div', { class: 'hint' }, 'Распишись пальцем или мышью'), cv,
      el('div', { class: 'row' },
        el('button', { class: 'btn sec', onclick: () => ctx.clearRect(0, 0, cv.width, cv.height) }, 'Очистить'),
        el('button', { class: 'btn sec', onclick: () => close(null) }, 'Отмена'),
        el('button', { class: 'btn', onclick: async () => { const s = await trim(cv); if (!s) return; store(await blobUrl(s.bytes)); close(s); } }, 'Готово'))));
    document.body.append(m);
  });
}
const blobUrl = (bytes) => new Promise((r) => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(new Blob([bytes], { type: 'image/png' })); });
