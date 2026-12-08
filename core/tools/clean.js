import { el, stem, pdfFile, bytesOf } from '../lib/util.js';
import { createEditor, buildRedacted } from '../lib/editor.js';

export default {
  id: 'clean', group: 'pdf', icon: '🧽', title: 'Чистка',
  mount(root, ctx) {
    const ed = createEditor({ mode: 'redact' }); let file = null;
    const input = el('input', { type: 'file', accept: 'application/pdf', hidden: true });
    const strip = el('input', { type: 'checkbox', checked: true });
    const save = el('button', { class: 'btn', hidden: true, onclick: async () => {
      try { save.disabled = true; await ctx.save([pdfFile(await buildRedacted(ed, { strip: strip.checked }), stem(file.name) + '_clean.pdf')], ctx.pathOf(file)); }
      catch (e) { ctx.fail('Не получилось: ' + (e.message || e)); } save.disabled = false; } }, 'Сохранить чистый PDF');
    const lbl = el('label', { class: 'hint', hidden: true }, strip, ' Убрать метаданные (автор, программа, даты)');
    input.onchange = async () => {
      file = input.files[0]; if (!file) return;
      try { await ed.load(await bytesOf(file), file.name); save.hidden = lbl.hidden = false; } catch (e) { ctx.fail('Не открывается PDF: ' + (e.message || e)); }
      input.value = '';
    };
    root.append(el('h3', {}, 'Чистка перед отправкой'),
      el('p', { class: 'hint' }, 'Закрась то, что нельзя показывать (номер, адрес, подпись). Страница с закраской превращается в картинку, поэтому текст под чёрным не достать. Метаданные уберутся даже если ничего не закрашивать.'),
      el('button', { class: 'btn sec', onclick: () => input.click() }, 'Выбрать PDF'), input, ed.root, lbl, save);
  },
};
