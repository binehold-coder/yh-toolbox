import { el, pdfFile, bytesOf } from '../lib/util.js';
import { loadLibs } from '../lib/libs.js';

export default {
  id: 'merge', group: 'pdf', icon: '🧷', title: 'Склеить',
  mount(root, ctx) {
    let list = [];
    const box = el('div', { class: 'list', hidden: true }), go = el('button', { class: 'btn', disabled: true }, 'Склеить в один PDF');
    const input = el('input', { type: 'file', accept: 'application/pdf,image/*', multiple: true, hidden: true });
    const draw = () => {
      box.hidden = !list.length; box.replaceChildren(...list.map((it, i) => el('div', { class: 'item' }, el('span', {}, `${i + 1}. ${it.name}`),
        el('button', { onclick: () => { if (i) { [list[i - 1], list[i]] = [list[i], list[i - 1]]; draw(); } } }, '↑'),
        el('button', { onclick: () => { if (i < list.length - 1) { [list[i + 1], list[i]] = [list[i], list[i + 1]]; draw(); } } }, '↓'),
        el('button', { onclick: () => { list.splice(i, 1); draw(); } }, '✕'))));
      go.disabled = !list.length;
    };
    input.onchange = () => { for (const f of input.files) list.push({ file: f, name: f.name }); input.value = ''; draw(); };
    const pngOf = async (file) => { const b = await createImageBitmap(file), c = document.createElement('canvas'); c.width = b.width; c.height = b.height; c.getContext('2d').drawImage(b, 0, 0); return new Uint8Array(await (await new Promise((r) => c.toBlob(r, 'image/png'))).arrayBuffer()); };
    go.onclick = async () => {
      try {
        go.disabled = true; const { PDFLib } = await loadLibs(), out = await PDFLib.PDFDocument.create();
        for (const it of list) {
          const buf = await bytesOf(it.file);
          if (it.file.type === 'application/pdf' || /\.pdf$/i.test(it.name)) {
            const src = await PDFLib.PDFDocument.load(buf, { ignoreEncryption: true });
            (await out.copyPages(src, src.getPageIndices())).forEach((p) => out.addPage(p));
          } else {
            const img = it.file.type === 'image/jpeg' ? await out.embedJpg(buf) : await out.embedPng(it.file.type === 'image/png' ? buf : await pngOf(it.file));
            const [W, H] = [595.28, 841.89], m = 24, s = Math.min((W - 2 * m) / img.width, (H - 2 * m) / img.height), w = img.width * s, h = img.height * s;
            out.addPage([W, H]).drawImage(img, { x: (W - w) / 2, y: (H - h) / 2, width: w, height: h });
          }
        }
        await ctx.save([pdfFile(await out.save(), 'merged.pdf')], ctx.pathOf(list[0].file));
      } catch (e) { ctx.fail('Не получилось склеить: ' + (e.message || e)); }
      go.disabled = !list.length;
    };
    root.append(el('h3', {}, 'Склеить PDF и фото'), el('button', { class: 'btn sec', onclick: () => input.click() }, 'Добавить PDF или фото'), input, box, go);
  },
};
