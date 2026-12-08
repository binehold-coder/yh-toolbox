// YH Toolbox core. Shared by the Telegram mini-app tab and the desktop (Electron) app.
// A "host" tells the core where it runs:
//   host.name          'telegram' | 'desktop'
//   host.alert(msg)    show an error
//   host.audio         {apiBase, headers()}   server-side M4B conversion (Telegram)
//   host.native        {has(name), run(name,payload,onEvent), pathFor(file), reveal(path), heicToBitmap(file)}  local engines (desktop)
//   host.saveFiles     optional (files, srcPath) saver; default = share sheet / download link
//   host.openExternal  optional (url)
//   host.fullscreen    optional () : adds a ⛶ button
import { el } from './lib/util.js';
import photo from './tools/photo.js';
import idphoto from './tools/idphoto.js';
import merge from './tools/merge.js';
import split from './tools/split.js';
import fill from './tools/fill.js';
import compress from './tools/compress.js';
import clean from './tools/clean.js';
import audio from './tools/audio.js';

export const TOOLS = [photo, idphoto, merge, split, fill, compress, clean, audio];   // add a new tool: write tools/x.js + add it here
const GROUPS = { photo: '🖼 Фото', pdf: '📄 PDF', media: '🎧 Звук' };

async function defaultSave(files) {
  if (navigator.canShare?.({ files }) && /iPhone|iPad|Android/i.test(navigator.userAgent)) {
    try { await navigator.share({ files }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  for (const f of files) { const a = el('a', { href: URL.createObjectURL(f), download: f.name }); document.body.append(a); a.click(); a.remove(); await new Promise((r) => setTimeout(r, 400)); }
}

export function mount(root, host) {
  const css = new URL('./ui.css', import.meta.url).href;
  if (!document.querySelector(`link[href="${css}"]`)) document.head.append(el('link', { rel: 'stylesheet', href: css }));
  root.classList.add('yh'); root.replaceChildren();
  const ctx = {
    host,
    fail: (m) => (host.alert ? host.alert(String(m)) : alert(m)),
    save: (files, src) => (host.saveFiles ? host.saveFiles(files, src) : defaultSave(files)),
    pathOf: (file) => (host.native?.pathFor ? host.native.pathFor(file) : null),
    openExternal: (u) => (host.openExternal ? host.openExternal(u) : (location.href = u)),
  };
  const tools = TOOLS.filter((t) => !t.needs || (t.needs === 'native' && host.native));
  const groups = Object.keys(GROUPS).filter((g) => tools.some((t) => t.group === g));
  const sections = new Map(), topTabs = el('div', { class: 'yh-tabs' }), topSeg = el('div', { class: 'seg' }), side = el('div', { class: 'yh-side' });
  let active = null;

  function select(id) {
    active = id; const t = tools.find((x) => x.id === id);
    sections.forEach((s, k) => { s.hidden = k !== id; });
    topTabs.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.g === t.group));
    topSeg.replaceChildren(...tools.filter((x) => x.group === t.group).map((x) => el('button', { class: x.id === id ? 'on' : '', onclick: () => select(x.id) }, `${x.icon} ${x.title}`)));
    topSeg.hidden = topSeg.children.length < 2;
    side.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.t === id));
    try { localStorage.setItem('yh.last', id); } catch (e) { /* ignore */ }
  }
  for (const g of groups) {
    topTabs.append(el('button', { 'data-g': g, onclick: () => select(tools.find((t) => t.group === g).id) }, GROUPS[g]));
    side.append(el('h4', {}, GROUPS[g]), ...tools.filter((t) => t.group === g).map((t) => el('button', { 'data-t': t.id, onclick: () => select(t.id) }, `${t.icon} ${t.title}`)));
  }
  const content = el('div', { class: 'yh-content' });
  for (const t of tools) {
    const s = el('section', { hidden: true }); sections.set(t.id, s); content.append(s);
    try { t.mount(s, ctx); } catch (e) { s.append(el('p', { class: 'hint' }, `Инструмент «${t.title}» не запустился: ${e.message}`)); }
  }
  const top = el('div', { class: 'yh-top' }, el('div', { class: 'yh-bar' }, topTabs, host.fullscreen ? el('button', { class: 'yh-fs', title: 'На весь экран', onclick: (e) => { host.fullscreen(); e.currentTarget.hidden = true; } }, '⛶') : ''), topSeg);
  root.append(side, el('div', { class: 'yh-main' }, top, content));
  let last = null; try { last = localStorage.getItem('yh.last'); } catch (e) { /* ignore */ }
  select(tools.some((t) => t.id === last) ? last : tools[0].id);
  return { select, ctx };
}
