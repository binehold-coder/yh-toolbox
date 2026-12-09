import { el, stem } from '../lib/util.js';
import { cutout, onColor } from '../lib/bgremove.js';

// Sizes in mm. 35x45 is the one used for FR and UA passports/ID/licence (see docs/ID_PHOTO.md); head = chin-to-crown range from the FR norm.
const DOCS = {
  '35x45': { label: '35×45 мм: Франция и Украина (паспорт, ID, права, виза)', w: 35, h: 45, head: [32, 36] },
  '30x40': { label: '30×40 мм (старый формат «3×4», проверь требования)', w: 30, h: 40, head: [26, 32] },
  custom: { label: 'Свой размер…', w: 35, h: 45, head: [32, 36] },
};
const SHEETS = { '100x150': ['10×15 см (киоск, 70 ц.)', 100, 150], '130x180': ['13×18 см', 130, 180], '210x297': ['A4', 210, 297] };
// Background colours after removal. FR: light, plain, not white (service-public F10619). Other values: check the document's rules.
export const BG = { '#e8e8e8': 'Светло-серый', '#ede3d1': 'Бежевый', '#dbe7f3': 'Голубой', '#ffffff': 'Белый (для Франции нельзя)', custom: 'Свой цвет…', none: 'Исходный фон' };
const DPI = 300, mm2px = (mm) => Math.round((mm / 25.4) * DPI);

/** Best grid for a w×h photo on a W×H sheet; tries upright and turned 90°. */
export function layout(W, H, w, h, margin = 2, gap = 2) {
  let best = { n: 0 };
  for (const rot of [false, true]) {
    const pw = rot ? h : w, ph = rot ? w : h, cols = Math.floor((W - 2 * margin + gap) / (pw + gap)), rows = Math.floor((H - 2 * margin + gap) / (ph + gap)), n = Math.max(0, cols) * Math.max(0, rows);
    if (n > best.n) { const gw = cols * pw + (cols - 1) * gap, gh = rows * ph + (rows - 1) * gap; best = { n, rot, cols, rows, pw, ph, x0: (W - gw) / 2, y0: (H - gh) / 2, gap }; }
  }
  return best;
}

export default {
  id: 'idphoto', group: 'photo', icon: '🪪', title: 'Фото на документы',
  mount(root, ctx) {
    const doc = el('select', {}, Object.entries(DOCS).map(([k, v]) => el('option', { value: k }, v.label)));
    const cw = el('input', { type: 'number', min: 10, max: 100, value: 35, hidden: true }), chh = el('input', { type: 'number', min: 10, max: 100, value: 45, hidden: true });
    const sheet = el('select', {}, Object.entries(SHEETS).map(([k, v]) => el('option', { value: k }, v[0])));
    const margin = el('select', {}, el('option', { value: '2' }, 'Поля 2 мм: больше фото на листе'), el('option', { value: '5' }, 'Поля 5 мм: безопаснее, если автомат обрезает края'));
    const input = el('input', { type: 'file', accept: 'image/*,.heic,.heif', hidden: true });
    const frame = el('div', { class: 'idp-frame', hidden: true }), view = el('canvas'), zoom = el('input', { type: 'range', min: 0, max: 100, value: 0, hidden: true });
    const guide = el('div', { class: 'idp-guide' }); frame.append(view, el('div', { class: 'idp-thirds' }), guide);
    const copies = el('input', { type: 'number', min: 1, max: 40, value: 4 });
    const add = el('button', { class: 'btn', hidden: true }, 'Добавить в лист'), list = el('div', { class: 'list', hidden: true });
    const prev = el('canvas', { class: 'idp-prev' }), info = el('p', { class: 'hint' }), save = el('button', { class: 'btn', hidden: true }, 'Сохранить лист (JPEG)');
    const bgBtn = el('button', { class: 'btn sec', hidden: true }, 'Убрать фон'), bgInfo = el('p', { class: 'hint', hidden: true });
    const bgSel = el('select', { class: 'idp-bg' }, Object.entries(BG).map(([k, v]) => el('option', { value: k }, v)));
    const bgPick = el('input', { type: 'color', value: '#e8e8e8', hidden: true }), bgRow = el('div', { class: 'row', hidden: true }, bgSel, bgPick);
    let orig = null, cut = null, bgBusy = false;
    const canBg = !!(ctx.host.native || ctx.host.bgRemoval);   // Mac app only: not in the Telegram tab (owner's decision 09.12.2026)
    let bmp = null, name = 'photo', srcPath = null, s = 1, ox = 0, oy = 0, minS = 1, items = [];
    const spec = () => { const d = DOCS[doc.value]; return doc.value === 'custom' ? { ...d, w: +cw.value || 35, h: +chh.value || 45 } : d; };
    const FW = () => Math.min(300, (root.clientWidth || 320) - 24);

    function draw() {
      if (!bmp) return; const { w, h } = spec(), fw = FW(), fh = Math.round(fw * h / w), dpr = window.devicePixelRatio || 1;
      frame.style.width = fw + 'px'; frame.style.height = fh + 'px'; view.width = fw * dpr; view.height = fh * dpr; view.style.width = fw + 'px'; view.style.height = fh + 'px';
      const g = view.getContext('2d'); g.fillStyle = '#ccc'; g.fillRect(0, 0, view.width, view.height); g.drawImage(bmp, ox * dpr, oy * dpr, bmp.width * s * dpr, bmp.height * s * dpr);
      const pxmm = fh / h, [hmin, hmax] = spec().head, top = 4 * pxmm;   // crown ≈4 mm from the top edge
      guide.style.cssText = `top:${top}px;height:${((hmin + hmax) / 2) * pxmm}px;`;   // oval: from crown to chin, mid of allowed range
      guide.title = `Макушка по верхней границе овала, подбородок по нижней. Голова ${hmin}–${hmax} мм из ${h}.`;
    }
    function fit() { const { w, h } = spec(), fw = FW(), fh = fw * h / w; minS = Math.max(fw / bmp.width, fh / bmp.height); s = minS; ox = (fw - bmp.width * s) / 2; oy = (fh - bmp.height * s) / 2; zoom.value = 0; clamp(); draw(); }
    function clamp() { const { w, h } = spec(), fw = FW(), fh = fw * h / w; ox = Math.min(0, Math.max(fw - bmp.width * s, ox)); oy = Math.min(0, Math.max(fh - bmp.height * s, oy)); }
    function setZoom(v) { const { w, h } = spec(), fw = FW(), fh = fw * h / w, cx = (fw / 2 - ox) / s, cy = (fh / 2 - oy) / s; s = minS * (1 + v / 100 * 4); ox = fw / 2 - cx * s; oy = fh / 2 - cy * s; clamp(); draw(); }
    zoom.oninput = () => bmp && setZoom(+zoom.value);
    let drag = null;
    frame.onpointerdown = (e) => { drag = { x: e.clientX, y: e.clientY, ox, oy }; frame.setPointerCapture(e.pointerId); };
    frame.onpointermove = (e) => { if (!drag) return; ox = drag.ox + e.clientX - drag.x; oy = drag.oy + e.clientY - drag.y; clamp(); draw(); };
    frame.onpointerup = frame.onpointercancel = () => { drag = null; };
    doc.onchange = () => { cw.hidden = chh.hidden = doc.value !== 'custom'; if (bmp) fit(); rebuild(); };
    cw.onchange = chh.onchange = () => { if (bmp) fit(); rebuild(); };
    sheet.onchange = margin.onchange = () => rebuild();

    input.onchange = async () => {
      const file = input.files[0]; input.value = ''; if (!file) return;
      try {
        try { bmp = await createImageBitmap(file); }
        catch (e) { if (ctx.host.native && /\.hei[cf]$/i.test(file.name)) bmp = await ctx.host.native.heicToBitmap(file); else throw e; }
        orig = bmp; cut = null; bgRow.hidden = bgInfo.hidden = true; bgBtn.hidden = !canBg; bgBtn.disabled = false;
        name = file.name; srcPath = ctx.pathOf(file); frame.hidden = zoom.hidden = add.hidden = false; fit();
      } catch (e) { ctx.fail('Не открылось фото: ' + (e.message || e)); }
    };
    // Mask is computed once on the full original photo; changing the colour only re-composites. Size stays the same, so the crop is kept.
    async function applyBg() {
      if (!cut) return; const v = bgSel.value; bgPick.hidden = v !== 'custom';
      bgInfo.textContent = v === '#ffffff' ? '⚠️ Для Франции белый фон не принимают: нужен светлый однотонный, но не белый.' : 'Фон заменён. Проверь края волос и плеч; если плохо — выбери «Исходный фон».';
      bmp = v === 'none' ? orig : await onColor(cut, v === 'custom' ? bgPick.value : v); draw();
    }
    bgSel.onchange = bgPick.oninput = () => applyBg();
    bgBtn.onclick = async () => {
      if (!orig || bgBusy) return; bgBusy = true; bgBtn.disabled = true; bgInfo.hidden = false; bgInfo.textContent = 'Запускаю…';
      const src = orig;
      try {
        const c = await cutout(src, (t) => { bgInfo.textContent = t; });
        if (orig !== src) return;   // another photo was opened meanwhile
        cut = c; bgSel.value = '#e8e8e8'; bgRow.hidden = false; bgBtn.hidden = true; await applyBg();
      } catch (e) { bgBtn.disabled = false; bgInfo.textContent = ''; ctx.fail('Не получилось убрать фон: ' + (e.message || e)); }
      finally { bgBusy = false; }
    };
    function crop() {   // render the frame at 300 dpi into a canvas of exactly w×h mm
      const { w, h } = spec(), fw = FW(), c = document.createElement('canvas'); c.width = mm2px(w); c.height = mm2px(h); const k = c.width / fw, g = c.getContext('2d');
      g.imageSmoothingQuality = 'high'; g.drawImage(bmp, ox * k, oy * k, bmp.width * s * k, bmp.height * s * k); return c;
    }
    add.onclick = () => { items.push({ c: crop(), n: Math.max(1, Math.min(40, +copies.value || 1)), name: name.replace(/\.[^.]+$/, ''), w: spec().w, h: spec().h }); rebuild(); };

    function rebuild() {
      list.hidden = !items.length; save.hidden = !items.length;
      list.replaceChildren(...items.map((it, i) => el('div', { class: 'item' }, el('span', {}, `${it.name} · ${it.w}×${it.h}`),
        el('input', { type: 'number', min: 1, max: 40, value: it.n, style: 'width:56px', onchange: (e) => { it.n = Math.max(1, +e.target.value || 1); rebuild(); } }), el('button', { onclick: () => { items.splice(i, 1); rebuild(); } }, '✕'))));
      const [, W, H] = SHEETS[sheet.value]; prev.width = mm2px(W); prev.height = mm2px(H); const g = prev.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, prev.width, prev.height);
      if (!items.length) { info.textContent = ''; return; }
      let placed = 0, fits = 0, lines = [];
      // one size per sheet: use the first item's size; other sizes are skipped with a warning
      const base = items[0], L = layout(W, H, base.w, base.h, +margin.value), slots = [];
      for (const it of items) { if (it.w !== base.w || it.h !== base.h) { lines.push(`«${it.name}» другого размера, на этот лист не поставлено`); continue; } for (let k = 0; k < it.n; k++) slots.push(it.c); }
      fits = L.n;
      for (let i = 0; i < Math.min(slots.length, L.n); i++) {
        const col = i % L.cols, row = Math.floor(i / L.cols), x = mm2px(L.x0 + col * (L.pw + L.gap)), y = mm2px(L.y0 + row * (L.ph + L.gap)), pw = mm2px(L.pw), ph = mm2px(L.ph);
        if (L.rot) { g.save(); g.translate(x + pw, y); g.rotate(Math.PI / 2); g.drawImage(slots[i], 0, 0); g.restore(); } else g.drawImage(slots[i], x, y);
        g.strokeStyle = '#9a9a9a'; g.lineWidth = 1; g.strokeRect(x - 1.5, y - 1.5, pw + 3, ph + 3); placed++;
      }
      const extra = slots.length - L.n; if (extra > 0) lines.push(`Не влезло ${extra} шт.`);
      info.textContent = `На листе помещается ${fits} шт.${L.rot ? ' (повёрнуты на 90°)' : ''}, поставлено ${placed}. ${lines.join(' ')}`;
      save.disabled = !placed;
    }
    save.onclick = async () => {
      const blob = await new Promise((r) => prev.toBlob(r, 'image/jpeg', 0.95)), [, W, H] = SHEETS[sheet.value];
      await ctx.save([new File([blob], `foto-dokumenty-${W / 10}x${H / 10}.jpg`, { type: 'image/jpeg' })], srcPath);
    };

    const intro = el('p', { class: 'hint' }, canBg ? `Селфи → кадрируешь → при желании «Убрать фон» → лист для печати в фотоавтомате. Фото не уходит с устройства.` : 'Селфи или фото на светлом фоне → кадрируешь → лист для печати в фотоавтомате. Всё на твоём устройстве.');
    const tips = el('p', { class: 'hint' }, 'Макушка по верхней границе овала, подбородок по нижней. Фон светлый однотонный, не белый, без теней. В автомате отключи «по размеру/авто-обрезку»: печать 100%, иначе размер сдвинется. Режь по серым рамкам.');
    const pick = el('button', { class: 'btn sec', onclick: () => input.click() }, 'Выбрать фото'), copiesRow = el('div', { class: 'row' }, el('span', { class: 'hint' }, 'Копий:'), copies);
    const frameBox = el('div', { class: 'idp-wrap' }, frame);
    if (ctx.host.wide) {   // Mac window: settings on the left, crop frame and sheet preview on the right
      root.append(el('h3', {}, 'Фото на документы'), intro, el('div', { class: 'idp-cols' },
        el('div', { class: 'idp-form' }, doc, el('div', { class: 'row' }, cw, chh), pick, input, bgBtn, bgRow, bgInfo, copiesRow, add, el('hr'), sheet, margin, list, tips),
        el('div', { class: 'idp-view' }, frameBox, zoom, prev, info, el('div', { class: 'idp-actions' }, save))));
    } else {
      root.append(el('h3', {}, 'Фото на документы'), intro, doc, el('div', { class: 'row' }, cw, chh), pick, input,
        frameBox, zoom, bgBtn, bgRow, bgInfo, copiesRow, add, el('hr'), sheet, margin, list, prev, info, save, tips);
    }
    rebuild();
  },
};
