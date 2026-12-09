// YH Toolbox for macOS. Serves core/ + web/ over app://yh/ and gives the page a few Mac abilities
// (file paths, save dialog, Finder, HEIC via sips). Nothing is sent anywhere: no network code here.
const { app, BrowserWindow, protocol, ipcMain, dialog, shell, nativeTheme } = require('electron');
const path = require('path'), fs = require('fs'), os = require('os');
const { execFile } = require('child_process');

const CORE = app.isPackaged ? path.join(process.resourcesPath, 'core') : path.join(__dirname, '..', 'core');
const WEB = path.join(__dirname, 'web');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.wasm': 'application/wasm', '.ttf': 'font/ttf', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml' };
// GUI apps on macOS do not get the shell PATH, so look in the usual places ourselves.
const BIN_DIRS = ['/opt/homebrew/bin', '/usr/local/bin', '/usr/bin'];
const ENGINES = { gs: 'gs', ffmpeg: 'ffmpeg' };

protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);

function resolveUrl(url) {
  const p = decodeURIComponent(new URL(url).pathname);
  const [base, rel] = p.startsWith('/core/') ? [CORE, p.slice(6)] : [WEB, p.slice(1) || 'index.html'];
  const full = path.normalize(path.join(base, rel));
  return full.startsWith(base + path.sep) ? full : null;   // no ../ escapes
}

const findBin = (name) => BIN_DIRS.map((d) => path.join(d, name)).find((f) => fs.existsSync(f)) || null;

// ---- M4B -> MP3 with ffmpeg (Homebrew). Output goes next to the original, never overwrites. ----
function spawnCollect(bin, args, onLine) {
  return new Promise((ok, bad) => {
    const p = require('child_process').spawn(bin, args); let out = '', err = '';
    p.stdout.on('data', (d) => { out += d; if (onLine) { const lines = out.split('\n'); out = lines.pop(); lines.forEach(onLine); } });
    p.stderr.on('data', (d) => { err = (err + d).slice(-4000); });
    p.on('error', bad);
    p.on('close', (code) => (code === 0 ? ok(out) : bad(new Error('ffmpeg: ' + (err.trim().split('\n').pop() || 'код ' + code)))));
  });
}
function freeName(p) {   // "book.mp3" -> "book (2).mp3" if taken
  if (!fs.existsSync(p)) return p; const { dir, name, ext } = path.parse(p);
  for (let i = 2; ; i++) { const q = path.join(dir, `${name} (${i})${ext}`); if (!fs.existsSync(q)) return q; }
}
const safe = (t) => String(t).replace(/[\/:*?"<>|\x00-\x1f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);

async function m4bInfo({ path: src }) {   // duration + chapter list, for the list shown before converting
  const ffprobe = findBin('ffprobe'); if (!ffprobe) throw new Error('Нет ffprobe');
  if (typeof src !== 'string' || !fs.existsSync(src)) throw new Error('Не вижу файл на диске');
  const info = JSON.parse(await spawnCollect(ffprobe, ['-v', 'error', '-print_format', 'json', '-show_format', '-show_chapters', src]));
  return { duration: +info.format?.duration || 0,
    chapters: (info.chapters || []).filter((c) => +c.end_time > +c.start_time).map((c) => ({ title: c.tags?.title || '', start: +c.start_time, end: +c.end_time })) };
}

async function m4bToMp3({ path: src, kbps, mono, split }, emit) {
  const ffmpeg = findBin('ffmpeg'), ffprobe = findBin('ffprobe');
  if (!ffmpeg || !ffprobe) throw new Error('Нет ffmpeg. В Терминале: brew install ffmpeg, потом перезапусти приложение.');
  if (typeof src !== 'string' || !fs.existsSync(src)) throw new Error('Не вижу файл на диске');
  const rate = [48, 64, 96, 128].includes(+kbps) ? +kbps : 64;
  const info = JSON.parse(await spawnCollect(ffprobe, ['-v', 'error', '-print_format', 'json', '-show_format', '-show_chapters', src]));
  const total = +info.format?.duration || 0, chapters = (info.chapters || []).filter((c) => +c.end_time > +c.start_time);
  const enc = ['-map', '0:a:0', '-vn', '-c:a', 'libmp3lame', '-b:a', rate + 'k', ...(mono ? ['-ac', '1'] : []), '-id3v2_version', '3'];
  const { dir, name } = path.parse(src);
  // progress: ffmpeg writes out_time_us=... to stdout with -progress pipe:1
  const run = (args, offset, span, extra) => spawnCollect(ffmpeg, ['-hide_banner', '-nostdin', '-y', ...args, '-progress', 'pipe:1', '-nostats'], (line) => {
    const m = line.match(/^out_time_us=(\d+)/); if (m && total) emit({ progress: Math.min(99, Math.round((offset + Math.min(+m[1] / 1e6, span)) / total * 100)), ...extra });
  });

  if (split && chapters.length > 1) {
    const folder = freeName(path.join(dir, `${name} (MP3)`)); await fs.promises.mkdir(folder);
    const pad = String(chapters.length).length;
    for (let i = 0; i < chapters.length; i++) {
      const c = chapters[i], start = +c.start_time, len = +c.end_time - start, title = safe(c.tags?.title || '') || `Глава ${i + 1}`;
      const out = path.join(folder, `${String(i + 1).padStart(pad, '0')} - ${title}.mp3`);
      await run(['-ss', String(start), '-t', String(len), '-i', src, ...enc, '-map_metadata', '0', '-metadata', `title=${title}`, '-metadata', `track=${i + 1}/${chapters.length}`, out], start, len, { part: i + 1, parts: chapters.length });
    }
    return { path: folder, files: chapters.length, size: 0 };
  }
  const out = freeName(path.join(dir, name + '.mp3'));
  await run(['-i', src, ...enc, '-map_metadata', '0', out], 0, total, {});
  return { path: out, files: 1, size: (await fs.promises.stat(out)).size };
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1180, height: 860, minWidth: 420, minHeight: 500, title: 'YH Toolbox', backgroundColor: '#1E1E1E',
    titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 16, y: 14 },   // native look: traffic lights over the sidebar
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false },
  });
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.loadURL('app://yh/index.html');
  return win;
}

app.whenReady().then(() => {
  nativeTheme.themeSource = 'dark';   // dark dialogs, menus, scrollbars, select popups
  protocol.handle('app', async (req) => {
    const file = resolveUrl(req.url);
    if (!file) return new Response('forbidden', { status: 403 });
    try {
      const body = await fs.promises.readFile(file);
      // COOP/COEP make the page cross-origin isolated -> multi-threaded WebAssembly (faster background removal).
      return new Response(body, { headers: { 'content-type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream',
        'cross-origin-opener-policy': 'same-origin', 'cross-origin-embedder-policy': 'require-corp', 'cross-origin-resource-policy': 'same-origin' } });
    } catch { return new Response('not found', { status: 404 }); }
  });

  ipcMain.handle('has', (_e, name) => !!(ENGINES[name] && findBin(ENGINES[name])));
  ipcMain.handle('run', (e, name, payload, jobId) => {
    const emit = (ev) => { if (!e.sender.isDestroyed()) e.sender.send('run-event', jobId, ev); };
    if (name === 'm4b-to-mp3') return m4bToMp3(payload || {}, emit);
    if (name === 'm4b-info') return m4bInfo(payload || {});
    throw new Error(`Движок «${name}» в этой версии приложения ещё не подключён.`);
  });
  ipcMain.handle('reveal', (_e, p) => { if (typeof p === 'string') shell.showItemInFolder(p); });
  ipcMain.handle('open-external', (_e, u) => { if (/^https?:/.test(u)) shell.openExternal(u); });

  // HEIC (iPhone photos) -> JPEG with the built-in macOS tool sips.
  ipcMain.handle('heic-to-jpeg', async (_e, src) => {
    if (typeof src !== 'string' || !fs.existsSync(src)) throw new Error('Не вижу файл на диске');
    const out = path.join(os.tmpdir(), `yh-heic-${process.pid}-${Date.now()}.jpg`);
    await new Promise((ok, bad) => execFile('/usr/bin/sips', ['-s', 'format', 'jpeg', src, '--out', out], (err) => (err ? bad(new Error('sips не смог открыть фото')) : ok())));
    try { return new Uint8Array(await fs.promises.readFile(out)); } finally { fs.promises.unlink(out).catch(() => {}); }
  });

  // Save: one file -> "Save as" dialog (Downloads or next to the original); several -> pick a folder. Then show in Finder.
  ipcMain.handle('save', async (e, files, srcPath) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    const startDir = srcPath && fs.existsSync(path.dirname(srcPath)) ? path.dirname(srcPath) : app.getPath('downloads');
    let targets;
    if (process.env.YH_SAVE_DIR) targets = files.map((f) => path.join(process.env.YH_SAVE_DIR, path.basename(f.name)));   // tests only
    else if (files.length === 1) {
      const r = await dialog.showSaveDialog(win, { defaultPath: path.join(startDir, path.basename(files[0].name)) });
      if (r.canceled || !r.filePath) return null; targets = [r.filePath];
    } else {
      const r = await dialog.showOpenDialog(win, { defaultPath: startDir, properties: ['openDirectory', 'createDirectory'], buttonLabel: 'Сохранить сюда' });
      if (r.canceled || !r.filePaths[0]) return null; targets = files.map((f) => path.join(r.filePaths[0], path.basename(f.name)));
    }
    for (let i = 0; i < files.length; i++) await fs.promises.writeFile(targets[i], Buffer.from(files[i].data));
    if (!process.env.YH_SAVE_DIR) shell.showItemInFolder(targets[targets.length - 1]);
    return targets;
  });

  createWindow();
  app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) createWindow(); });
});
app.on('window-all-closed', () => app.quit());
