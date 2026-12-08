import { el, stem, pdfFile, bytesOf } from '../lib/util.js';
import { createEditor, buildFilled } from '../lib/editor.js';

export default {
  id: 'fill', group: 'pdf', icon: '✍️', title: 'Заполнить и подписать',
  mount(root, ctx) {
    const ed = createEditor({ mode: 'fill' }); let file = null;
    const input = el('input', { type: 'file', accept: 'application/pdf', hidden: true });
    const flat = el('input', { type: 'checkbox', checked: true });
    const save = el('button', { class: 'btn', hidden: true, onclick: async () => {
      try { save.disabled = true; await ctx.save([pdfFile(await buildFilled(ed, { flatten: flat.checked }), stem(file.name) + '_filled.pdf')], ctx.pathOf(file)); }
      catch (e) { ctx.fail('Не получилось сохранить: ' + (e.message || e)); } save.disabled = false; } }, 'Сохранить заполненный PDF');
    const flatLbl = el('label', { class: 'hint', hidden: true }, flat, ' Зафиксировать поля (чтобы везде отображалось и печаталось одинаково)');
    input.onchange = async () => {
      file = input.files[0]; if (!file) return;
      try { await ed.load(await bytesOf(file), file.name); save.hidden = flatLbl.hidden = false; } catch (e) { ctx.fail('Не открывается PDF: ' + (e.message || e)); }
      input.value = '';
    };
    root.append(el('h3', {}, 'Заполнить анкету, поставить подпись и дату'), el('button', { class: 'btn sec', onclick: () => input.click() }, 'Выбрать PDF'), input, ed.root, flatLbl, save);
  },
};
