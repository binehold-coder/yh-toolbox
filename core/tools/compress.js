import { el, stem, pdfFile, bytesOf, fmtMB } from '../lib/util.js';
import { loadLibs } from '../lib/libs.js';

const PRESETS = { strong: { label: 'Сильно (письмо, ≈100 dpi)', dpi: 100, q: 0.5 }, medium: { label: 'Средне (≈150 dpi)', dpi: 150, q: 0.65 }, light: { label: 'Слабо (≈200 dpi)', dpi: 200, q: 0.8 } };

/** Browser engine: every page is drawn and re-encoded as JPEG. Works anywhere; text stops being selectable. */
export async function rasterCompress(bytes, { dpi, q }, onProgress = () => {}) {
  const { pdfjs, PDFLib } = await loadLibs(), pdf = await pdfjs.getDocument({ data: bytes.slice() }).promise;
  const out = await PDFLib.PDFDocument.create({ updateMetadata: false });
  for (let i = 1; i <= pdf.numPages; i++) {
    const p = await pdf.getPage(i), vp1 = p.getViewport({ scale: 1 }), vp = p.getViewport({ scale: dpi / 72 });
    const c = document.createElement('canvas'); c.width = Math.round(vp.width); c.height = Math.round(vp.height);
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    await p.render({ canvasContext: g, viewport: vp }).promise;
    const jpg = await out.embedJpg(new Uint8Array(await (await new Promise((r) => c.toBlob(r, 'image/jpeg', q))).arrayBuffer()));
    out.addPage([vp1.width, vp1.height]).drawImage(jpg, { x: 0, y: 0, width: vp1.width, height: vp1.height });
    onProgress(i, pdf.numPages);
  }
  return out.save();
}

export default {
  id: 'compress', group: 'pdf', icon: '🗜', title: 'Сжать',
  mount(root, ctx) {
    let file = null, result = null;
    const preset = el('select', {}, Object.entries(PRESETS).map(([k, v]) => el('option', { value: k, selected: k === 'medium' }, v.label)));
    const input = el('input', { type: 'file', accept: 'application/pdf', hidden: true }), info = el('p', { class: 'hint' }, 'Файл не выбран'), status = el('p', { class: 'hint' });
    const go = el('button', { class: 'btn', disabled: true }, 'Сжать'), save = el('button', { class: 'btn', hidden: true }, 'Сохранить');
    const engineNote = el('p', { class: 'hint' });
    ctx.host.native?.has('gs').then((ok) => { engineNote.textContent = ok ? 'Движок: Ghostscript. Текст в PDF остаётся текстом.' : 'Ghostscript не найден, сжатие пойдёт в приложении: страницы станут картинками (текст нельзя будет выделить).'; });
    if (!ctx.host.native) engineNote.textContent = 'Страницы пережимаются в картинки: подходит для сканов и анкет. Текст в таком PDF нельзя будет выделить.';
    input.onchange = () => { file = input.files[0] || null; info.textContent = file ? `${file.name} · ${fmtMB(file.size)}` : 'Файл не выбран'; go.disabled = !file; save.hidden = true; status.textContent = ''; input.value = ''; };
    go.onclick = async () => {
      go.disabled = true; save.hidden = true; result = null; const pr = PRESETS[preset.value], before = file.size, src = ctx.pathOf(file);
      try {
        if (ctx.host.native && src && await ctx.host.native.has('gs')) {
          status.textContent = 'Сжимаю через Ghostscript…';
          const r = await ctx.host.native.run('pdf-compress', { path: src, preset: preset.value }, (e) => { if (e.progress != null) status.textContent = `Сжимаю… ${e.progress}%`; });
          status.textContent = r.size < before ? `Готово: ${fmtMB(before)} → ${fmtMB(r.size)} (−${Math.round((1 - r.size / before) * 100)}%). Сохранено рядом с оригиналом.` : `Файл не стал меньше (${fmtMB(before)} → ${fmtMB(r.size)}), оригинал уже сжат. Результат сохранён рядом, оригинал не тронут.`;
          save.hidden = false; save.textContent = 'Показать в Finder'; save.onclick = () => ctx.host.native.reveal(r.path);
        } else {
          const bytes = await rasterCompress(await bytesOf(file), pr, (i, n) => { status.textContent = `Страница ${i} из ${n}…`; });
          if (bytes.length >= before) { status.textContent = `Не получилось сделать меньше (${fmtMB(before)} → ${fmtMB(bytes.length)}): в файле уже мало картинок. Оригинал подойдёт как есть.`; }
          else {
            result = pdfFile(bytes, stem(file.name) + '_small.pdf');
            status.textContent = `Готово: ${fmtMB(before)} → ${fmtMB(bytes.length)} (−${Math.round((1 - bytes.length / before) * 100)}%)`;
            save.hidden = false; save.textContent = 'Сохранить'; save.onclick = () => ctx.save([result], src);
          }
        }
      } catch (e) { ctx.fail('Не получилось сжать: ' + (e.message || e)); status.textContent = ''; }
      go.disabled = false;
    };
    root.append(el('h3', {}, 'Сжать PDF'), el('p', { class: 'hint' }, 'Когда портал просит файл не больше N МБ.'), el('button', { class: 'btn sec', onclick: () => input.click() }, 'Выбрать PDF'), input, info, el('div', { class: 'row' }, preset), engineNote, go, status, save);
  },
};
