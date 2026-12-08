import { el, stem, pdfFile, bytesOf, parseRanges } from '../lib/util.js';
import { loadLibs } from '../lib/libs.js';

export default {
  id: 'split', group: 'pdf', icon: '✂️', title: 'Разрезать',
  mount(root, ctx) {
    let sp = null;
    const info = el('p', { class: 'hint' }, 'Файл не выбран'), range = el('input', { type: 'text', placeholder: 'например: 1-3, 5, 8-' });
    const input = el('input', { type: 'file', accept: 'application/pdf', hidden: true });
    const mk = (label, cls, fn) => el('button', { class: 'btn ' + cls, disabled: true, onclick: async () => { try { await fn(); } catch (e) { ctx.fail(e.message || e); } } }, label);
    const load = async () => { const { PDFLib } = await loadLibs(); return PDFLib.PDFDocument.load(await bytesOf(sp.f), { ignoreEncryption: true }); };
    const bGo = mk('Вырезать в новый PDF', '', async () => {
      const idx = parseRanges(range.value || '1-', sp.n), src = await load(), { PDFLib } = await loadLibs(), out = await PDFLib.PDFDocument.create();
      (await out.copyPages(src, idx)).forEach((p) => out.addPage(p)); await ctx.save([pdfFile(await out.save(), stem(sp.f.name) + '_cut.pdf')], ctx.pathOf(sp.f));
    });
    const bEach = mk('Каждая страница отдельным файлом', 'sec', async () => {
      const src = await load(), { PDFLib } = await loadLibs(), files = [];
      for (let i = 0; i < sp.n; i++) { const o = await PDFLib.PDFDocument.create(); o.addPage((await o.copyPages(src, [i]))[0]); files.push(pdfFile(await o.save(), `${stem(sp.f.name)}_${String(i + 1).padStart(2, '0')}.pdf`)); }
      await ctx.save(files, ctx.pathOf(sp.f));
    });
    const bRot = mk('Повернуть все страницы на 90°', 'sec', async () => {
      const d = await load(), { PDFLib } = await loadLibs(); d.getPages().forEach((p) => p.setRotation(PDFLib.degrees((p.getRotation().angle + 90) % 360)));
      await ctx.save([pdfFile(await d.save(), stem(sp.f.name) + '_rot.pdf')], ctx.pathOf(sp.f));
    });
    input.onchange = async () => {
      const f = input.files[0]; if (!f) return;
      try { const { PDFLib } = await loadLibs(); const d = await PDFLib.PDFDocument.load(await bytesOf(f), { ignoreEncryption: true }); sp = { f, n: d.getPageCount() }; info.textContent = `${f.name}: ${sp.n} стр.`; [bGo, bEach, bRot].forEach((b) => b.disabled = false); }
      catch (e) { ctx.fail('Не открывается PDF: ' + e.message); }
      input.value = '';
    };
    root.append(el('h3', {}, 'Разрезать PDF'), el('button', { class: 'btn sec', onclick: () => input.click() }, 'Выбрать PDF'), input, info, el('h3', {}, 'Какие страницы оставить'), range, bGo, bEach, bRot);
  },
};
