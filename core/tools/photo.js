import { el, stem, fmtMB } from '../lib/util.js';

const FMT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };

export default {
  id: 'photo', group: 'photo', icon: '🖼', title: 'Конвертер фото',
  mount(root, ctx) {
    const fmt = el('select', {}, el('option', { value: 'image/png' }, '→ PNG'), el('option', { value: 'image/jpeg' }, '→ JPEG'), el('option', { value: 'image/webp' }, '→ WebP'));
    const q = el('select', {}, el('option', { value: '0.92' }, 'Качество 92%'), el('option', { value: '0.8' }, '80%'), el('option', { value: '0.6' }, '60%'));
    const side = el('select', {}, el('option', { value: '0' }, 'Размер как был'), el('option', { value: '2560' }, 'до 2560 px'), el('option', { value: '1600' }, 'до 1600 px'), el('option', { value: '1024' }, 'до 1024 px'));
    const input = el('input', { type: 'file', accept: 'image/*,.heic,.heif', multiple: true, hidden: true });
    const out = el('div', { class: 'list', hidden: true }), all = el('button', { class: 'btn', hidden: true });
    input.onchange = async () => {
      const f = fmt.value, quality = parseFloat(q.value), max = +side.value; out.innerHTML = ''; out.hidden = false; all.hidden = true; const done = [];
      for (const file of input.files) {
        const row = el('div', { class: 'item' }, el('span', {}, file.name), el('em', { class: 'hint' }, '…')); out.append(row);
        try {
          let bmp;
          try { bmp = await createImageBitmap(file); }
          catch (e) { if (ctx.host.native && /\.hei[cf]$/i.test(file.name)) bmp = await ctx.host.native.heicToBitmap(file); else throw e; }
          const k = max && Math.max(bmp.width, bmp.height) > max ? max / Math.max(bmp.width, bmp.height) : 1;
          const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
          const g = c.getContext('2d'); if (f === 'image/jpeg') { g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); }
          g.drawImage(bmp, 0, 0, c.width, c.height);
          const blob = await new Promise((r) => c.toBlob(r, f, quality));
          if (!blob) throw new Error('формат не поддерживается');
          const res = new File([blob], stem(file.name) + '.' + FMT[f], { type: f }); done.push({ res, src: ctx.pathOf(file) });
          row.replaceChildren(el('span', {}, `${res.name} · ${fmtMB(blob.size)}`), el('button', { onclick: () => ctx.save([res], done.at(-1).src) }, '⬇︎'));
        } catch (err) { row.replaceChildren(el('span', {}, file.name), el('em', { class: 'hint' }, 'ошибка: ' + (err.message || err))); }
      }
      if (done.length > 1) { all.hidden = false; all.textContent = `Сохранить все (${done.length})`; all.onclick = () => ctx.save(done.map((d) => d.res), done[0].src); }
      input.value = '';
    };
    root.append(el('h3', {}, 'Конвертер фото'), el('div', { class: 'row' }, fmt, q), el('div', { class: 'row' }, side),
      el('button', { class: 'btn', onclick: () => input.click() }, 'Выбрать фото'), input, out, all,
      el('p', { class: 'hint' }, 'Всё происходит на твоём устройстве. При конвертации стираются метаданные: GPS, модель телефона, время съёмки.'));
  },
};
