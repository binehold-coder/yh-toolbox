// YH Toolbox for macOS. Serves core/ + web/ over app://yh/ and gives the page a few Mac abilities
// (file paths, save dialog, Finder, HEIC via sips). Nothing is sent anywhere: no network code here.
const { app, BrowserWindow, protocol, ipcMain, dialog, shell } = require('electron');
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

function createWindow() {
  const win = new BrowserWindow({
    width: 1180, height: 860, minWidth: 420, minHeight: 500, title: 'YH Toolbox', backgroundColor: '#ffffff',
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false },
  });
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.loadURL('app://yh/index.html');
  return win;
}

app.whenReady().then(() => {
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
  ipcMain.handle('run', (_e, name) => { throw new Error(`Движок «${name}» в этой версии приложения ещё не подключён.`); });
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
