// A PDF page editor shared by "Заполнить / подпись" and "Чистка". Everything stays inside the page:
// pdf.js draws the page, a transparent overlay takes taps, pdf-lib writes the result.
import { el, today } from './util.js';
import { loadLibs, loadFont } from './libs.js';
import { savedSignature, drawSignature, signatureFromDataUrl, forgetSignature } from './signpad.js';

const TOOL_LABEL = { text: 'Текст', tick: 'Галочка ✓', date: 'Дата', sign: 'Подпись', rect: 'Закрасить', del: 'Удалить' };
const HELP = {
  text: 'Тапни по странице, где нужен текст, напиши и нажми Enter. Синие поля — настоящие поля формы, их можно заполнять сразу.',
  tick: 'Тапни там, где нужна галочка.',
  date: 'Тапни там, где нужна сегодняшняя дата.',
  sign: 'Тапни там, где подпись. Сначала нарисуй её (один раз: она запомнится на этом устройстве).',
  rect: 'Обведи пальцем или мышью то, что надо скрыть. Страница с закраской станет картинкой, и текст под чёрным пропадёт насовсем.',
  del: 'Тапни по добавленному элементу, чтобы убрать его.',
};

export function createEditor({ mode }) {
  const tools = mode === 'redact' ? ['rect', 'del'] : ['text', 'tick', 'date', 'sign', 'del'];
  const S = { pdf: null, bytes: null, name: '', n: 0, page: 1, tool: tools[0], items: [], touched: new Map(), sig: null,
    sizes: { text: 12, tick: 14, date: 12, sign: 140 }, cssScale: 1, vpCss: null, widgets: [] };

  const seg = el('div', { class: 'seg' }, tools.map((k) => el('button', { 'data-k': k, class: k === S.tool ? 'on' : '', onclick: () => setTool(k) }, TOOL_LABEL[k])));
  const size = el('input', { type: 'number', min: '6', max: '300', value: S.sizes[S.tool] });
  const sizeLbl = el('span', { class: 'hint', style: 'flex:0 0 auto' }, 'Размер');
  const sigBtn = el('button', { class: 'btn sec', style: 'margin:0', onclick: async () => { const s = await drawSignature(); if (s) S.sig = s; } }, '✍️ Новая подпись');
  const undo = el('button', { class: 'btn sec', style: 'margin:0', onclick: () => { S.items.pop(); draw(); } }, 'Отменить');
  const help = el('p', { class: 'hint' }, HELP[S.tool]);
  const pg = el('span');
  const prev = el('button', { class: 'btn sec', onclick: () => go(-1) }, '‹'), next = el('button', { class: 'btn sec', onclick: () => go(1) }, '›');
  const cv = el('canvas'), ovl = el('div', { class: 'ovl' }), wrap = el('div', { class: 'pgwrap' }, cv, ovl);
  const row = el('div', { class: 'row' }, sizeLbl, size, sigBtn, undo);
  const root = el('div', { class: 'editor', hidden: true }, seg, row, help, el('div', { class: 'nav2' }, prev, pg, next), wrap);
  size.oninput = () => { S.sizes[S.tool] = +size.value || S.sizes[S.tool]; };
  const forMode = () => { const t = S.tool; row.hidden = false; sizeLbl.hidden = size.hidden = t === 'del' || t === 'rect'; sigBtn.hidden = t !== 'sign'; sizeLbl.textContent = t === 'sign' ? 'Ширина' : 'Размер'; wrap.classList.toggle('rect-mode', t === 'rect'); };

  function setTool(k) {
    S.tool = k; seg.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.k === k));
    size.value = S.sizes[k] ?? ''; help.textContent = HELP[k]; forMode();
  }
  const go = (d) => { const p = S.page + d; if (p >= 1 && p <= S.n) { S.page = p; render(); } };

  async function load(bytes, name) {
    const { pdfjs } = await loadLibs();
    S.pdf = await pdfjs.getDocument({ data: bytes.slice() }).promise;
    Object.assign(S, { bytes, name, n: S.pdf.numPages, page: 1, items: [], touched: new Map() });
    root.hidden = false; setTool(S.tool); await render();
  }

  async function render() {
    const p = await S.pdf.getPage(S.page), vp1 = p.getViewport({ scale: 1 });
    const cw = Math.min(root.parentElement?.clientWidth || 600, 900) || 600;
    wrap.style.width = cw + 'px'; S.cssScale = cw / vp1.width; S.vpCss = p.getViewport({ scale: S.cssScale });
    const vp = p.getViewport({ scale: S.cssScale * (window.devicePixelRatio || 1) });
    cv.width = vp.width; cv.height = vp.height; cv.style.height = S.vpCss.height + 'px';
    await p.render({ canvasContext: cv.getContext('2d'), viewport: vp }).promise;
    S.widgets = mode === 'fill' ? (await p.getAnnotations()).filter((a) => a.subtype === 'Widget' && !a.readOnly && !a.hidden && a.fieldName) : [];
    pg.textContent = `Стр. ${S.page} из ${S.n}` + (S.widgets.length ? ` · полей: ${S.widgets.length}` : '');
    draw();
  }

  function draw() {
    ovl.innerHTML = '';
    for (const a of S.widgets) {
      const [x1, y1, x2, y2] = S.vpCss.convertToViewportRectangle(a.rect), l = Math.min(x1, x2), t = Math.min(y1, y2), w = Math.abs(x2 - x1), h = Math.abs(y2 - y1);
      let e;
      if (a.fieldType === 'Tx') { e = el(a.multiLine ? 'textarea' : 'input', a.multiLine ? {} : { type: 'text' }); e.value = S.touched.get(a.fieldName) ?? (a.fieldValue || ''); if (a.maxLen) e.maxLength = a.maxLen; e.oninput = () => S.touched.set(a.fieldName, e.value); }
      else if (a.fieldType === 'Btn' && a.checkBox) { e = el('input', { type: 'checkbox' }); e.checked = S.touched.get(a.fieldName) ?? (!!a.fieldValue && a.fieldValue !== 'Off'); e.onchange = () => S.touched.set(a.fieldName, e.checked); }
      else if (a.fieldType === 'Btn' && a.radioButton) { e = el('input', { type: 'radio', name: a.fieldName }); e.checked = (S.touched.get(a.fieldName) ?? a.fieldValue) === a.buttonValue; e.onchange = () => S.touched.set(a.fieldName, a.buttonValue); }
      else if (a.fieldType === 'Ch') { e = el('select'); (a.options || []).forEach((o) => e.append(el('option', { value: o.exportValue }, o.displayValue))); e.value = S.touched.get(a.fieldName) ?? [].concat(a.fieldValue || '')[0]; e.onchange = () => S.touched.set(a.fieldName, e.value); }
      else continue;
      e.className = 'w'; Object.assign(e.style, { left: l + 'px', top: t + 'px', width: w + 'px', height: h + 'px', fontSize: Math.max(9, Math.min(h * 0.62, 18)) + 'px' });
      ovl.append(e);
    }
    const k = S.cssScale;
    for (const it of S.items.filter((i) => i.page === S.page)) {
      let d;
      if (it.kind === 'text') { d = el('div', { class: 'ti' }, it.text); Object.assign(d.style, { left: it.u * k + 'px', top: it.v * k + 'px', fontSize: it.fs * k + 'px' }); }
      else if (it.kind === 'img') { d = el('img', { class: 'si', src: it.url }); Object.assign(d.style, { left: it.u * k + 'px', top: it.v * k + 'px', width: it.w * k + 'px', height: it.h * k + 'px' }); }
      else { d = el('div', { class: 'rd' }); Object.assign(d.style, { left: it.u * k + 'px', top: it.v * k + 'px', width: it.w * k + 'px', height: it.h * k + 'px' }); }
      d.onclick = (ev) => { if (S.tool === 'del') { S.items.splice(S.items.indexOf(it), 1); draw(); ev.stopPropagation(); } };
      ovl.append(d);
    }
  }

  const at = (ev) => { const r = ovl.getBoundingClientRect(); return [(ev.clientX - r.left) / S.cssScale, (ev.clientY - r.top) / S.cssScale]; };
  const push = (it) => { S.items.push({ page: S.page, ...it }); draw(); };

  ovl.addEventListener('click', async (ev) => {
    if (ev.target !== ovl || ['del', 'rect'].includes(S.tool)) return;
    const [u, v] = at(ev), fs = S.sizes[S.tool];
    if (S.tool === 'tick') return push({ kind: 'text', u: u - fs * 0.3, v: v - fs * 0.5, text: '✓', fs });
    if (S.tool === 'date') return push({ kind: 'text', u, v: v - fs * 0.5, text: today(), fs });
    if (S.tool === 'sign') {
      if (!S.sig) { const url = savedSignature(); S.sig = (url && await signatureFromDataUrl(url)) || await drawSignature(); }
      if (!S.sig) return;
      const w = S.sizes.sign, h = w * S.sig.h / S.sig.w;
      return push({ kind: 'img', u: u - w / 2, v: v - h / 2, w, h, bytes: S.sig.bytes, url: S.sig.url });
    }
    const inp = el('input', { type: 'text', class: 'w' });
    Object.assign(inp.style, { left: u * S.cssScale + 'px', top: v * S.cssScale + 'px', width: Math.max(120, ovl.clientWidth - u * S.cssScale - 4) + 'px', height: fs * S.cssScale * 1.3 + 'px', fontSize: fs * S.cssScale + 'px', background: '#fff' });
    let done = false; const commit = () => { if (done) return; done = true; if (inp.value.trim()) S.items.push({ page: S.page, kind: 'text', u, v, text: inp.value, fs }); draw(); };
    inp.onkeydown = (e) => { if (e.key === 'Enter') inp.blur(); }; inp.onblur = commit; ovl.append(inp); inp.focus();
  });

  // rectangle drawing (redaction)
  let rect = null;
  ovl.addEventListener('pointerdown', (ev) => {
    if (S.tool !== 'rect' || ev.target !== ovl) return;
    const [u, v] = at(ev); rect = { u0: u, v0: v, d: el('div', { class: 'rd' }) }; ovl.append(rect.d); ovl.setPointerCapture(ev.pointerId); ev.preventDefault();
  });
  ovl.addEventListener('pointermove', (ev) => {
    if (!rect) return; const [u, v] = at(ev), k = S.cssScale;
    Object.assign(rect.d.style, { left: Math.min(u, rect.u0) * k + 'px', top: Math.min(v, rect.v0) * k + 'px', width: Math.abs(u - rect.u0) * k + 'px', height: Math.abs(v - rect.v0) * k + 'px' });
  });
  const endRect = (ev) => {
    if (!rect) return; const [u, v] = at(ev), r = rect; rect = null;
    const w = Math.abs(u - r.u0), h = Math.abs(v - r.v0);
    if (w > 4 && h > 4) S.items.push({ page: S.page, kind: 'rect', u: Math.min(u, r.u0), v: Math.min(v, r.v0), w, h });
    draw();
  };
  ovl.addEventListener('pointerup', endRect); ovl.addEventListener('pointercancel', () => { rect = null; draw(); });

  return { root, load, state: S, rerender: render, hasEdits: () => S.items.length > 0 || S.touched.size > 0 };
}

// ---------- exporters ----------
export async function stripMetadata(doc) {
  const { PDFLib } = await loadLibs();
  doc.setTitle(''); doc.setAuthor(''); doc.setSubject(''); doc.setKeywords([]); doc.setProducer(''); doc.setCreator('');
  doc.context.trailerInfo.Info = undefined;                  // drop the whole Info dictionary
  doc.catalog.delete(PLName(PDFLib, 'Metadata'));            // and the XMP packet
}
const PLName = (PDFLib, n) => PDFLib.PDFName.of(n);

export async function buildFilled(ed, { flatten = true } = {}) {
  const { PDFLib } = await loadLibs();
  const { PDFDocument, PDFTextField, PDFCheckBox, PDFDropdown, PDFOptionList, PDFRadioGroup, degrees, rgb } = PDFLib;
  const S = ed.state, doc = await PDFDocument.load(S.bytes, { ignoreEncryption: true }), font = await loadFont(doc), form = doc.getForm();
  for (const [name, val] of S.touched) {
    try {
      const f = form.getField(name);
      if (f instanceof PDFTextField) f.setText(String(val));
      else if (f instanceof PDFCheckBox) val ? f.check() : f.uncheck();
      else if (f instanceof PDFDropdown || f instanceof PDFOptionList || f instanceof PDFRadioGroup) f.select(String(val));
    } catch (e) { console.warn('field', name, e); }
  }
  try { form.updateFieldAppearances(font); if (flatten) form.flatten({ updateFieldAppearances: false }); } catch (e) { console.warn(e); }
  const imgs = new Map();
  for (const it of S.items) {
    const jp = await S.pdf.getPage(it.page), vp1 = jp.getViewport({ scale: 1 }), page = doc.getPage(it.page - 1), rot = degrees(jp.rotate || 0);
    if (it.kind === 'text') {
      const [x, y] = vp1.convertToPdfPoint(it.u, it.v + it.fs * 0.85);
      page.drawText(it.text, { x, y, size: it.fs, font, color: rgb(0, 0, 0), rotate: rot });
    } else if (it.kind === 'img') {
      if (!imgs.has(it.url)) imgs.set(it.url, await doc.embedPng(it.bytes));
      const [x, y] = vp1.convertToPdfPoint(it.u, it.v + it.h);
      page.drawImage(imgs.get(it.url), { x, y, width: it.w, height: it.h, rotate: rot });
    }
  }
  return doc.save();
}

export async function buildRedacted(ed, { strip = true } = {}) {
  const { PDFLib } = await loadLibs(), { PDFDocument } = PDFLib, S = ed.state;
  const src = await PDFDocument.load(S.bytes, { ignoreEncryption: true, updateMetadata: false });
  const out = await PDFDocument.create({ updateMetadata: false }), RS = 2.5;
  for (let i = 0; i < src.getPageCount(); i++) {
    const rects = S.items.filter((r) => r.kind === 'rect' && r.page === i + 1);
    if (!rects.length) { out.addPage((await out.copyPages(src, [i]))[0]); continue; }
    const p = await S.pdf.getPage(i + 1), vp1 = p.getViewport({ scale: 1 }), vp = p.getViewport({ scale: RS });
    const c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height;
    const ctx = c.getContext('2d'); await p.render({ canvasContext: ctx, viewport: vp }).promise;
    ctx.fillStyle = '#000'; rects.forEach((r) => ctx.fillRect(r.u * RS, r.v * RS, r.w * RS, r.h * RS));
    const jpg = await out.embedJpg(new Uint8Array(await (await new Promise((res) => c.toBlob(res, 'image/jpeg', 0.88))).arrayBuffer()));
    out.addPage([vp1.width, vp1.height]).drawImage(jpg, { x: 0, y: 0, width: vp1.width, height: vp1.height });
  }
  if (strip) await stripMetadata(out);
  return out.save();
}

export { forgetSignature };
