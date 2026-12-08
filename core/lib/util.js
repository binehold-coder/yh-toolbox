export const stem = (n) => n.replace(/\.[^.]+$/, '');
export const fmtMB = (b) => (b >= 1048576 ? (b / 1048576).toFixed(1) + ' МБ' : Math.max(1, Math.round(b / 1024)) + ' КБ');
export const pdfFile = (bytes, name) => new File([bytes], name, { type: 'application/pdf' });
export const today = () => { const d = new Date(), p = (n) => String(n).padStart(2, '0'); return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()}`; };

/** "1-3, 5, 8-" -> zero-based page indexes. Throws a human-readable Error. */
export function parseRanges(str, n) {
  const idx = [];
  for (const part of str.split(/[,;\s]+/).filter(Boolean)) {
    const m = part.match(/^(\d*)-(\d*)$/);
    if (m && (m[1] || m[2])) { const a = m[1] ? +m[1] : 1, b = m[2] ? +m[2] : n; for (let i = a; i <= Math.min(b, n); i++) if (i >= 1) idx.push(i - 1); }
    else if (/^\d+$/.test(part) && +part >= 1 && +part <= n) idx.push(+part - 1);
    else throw new Error('Непонятный диапазон: ' + part);
  }
  if (!idx.length) throw new Error('Страницы не выбраны');
  return idx;
}

/** Small DOM helper: el('div', {class:'x', onclick:fn}, child, 'text') */
export function el(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k.startsWith('on')) e[k] = v; else if (k === 'html') e.innerHTML = v; else if (v === true) e.setAttribute(k, ''); else if (v !== false && v != null) e.setAttribute(k, v);
  }
  for (const k of [].concat(...kids)) e.append(k instanceof Node ? k : document.createTextNode(String(k)));
  return e;
}

/** Read a File into Uint8Array. */
export const bytesOf = async (file) => new Uint8Array(await file.arrayBuffer());
