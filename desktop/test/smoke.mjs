// Smoke test of the Mac app: opens the real Electron window and clicks through it.
// Run from desktop/:  node test/smoke.mjs        (dev build)
//   YH_APP="/Applications/YH Toolbox.app/Contents/MacOS/YH Toolbox" node test/smoke.mjs   (installed app)
import { _electron as electron } from 'playwright-core';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'yh-smoke-'));
const ok = (cond, msg) => { console.log((cond ? 'ok  ' : 'FAIL') + ' ' + msg); if (!cond) process.exitCode = 1; };

const opts = { env: { ...process.env, YH_SAVE_DIR: tmp }, timeout: 180000 };   // first launch of a fresh .app: macOS scans it first
const app = await electron.launch(process.env.YH_APP ? { ...opts, executablePath: process.env.YH_APP, args: [] } : { ...opts, args: [path.join(here, '..')] });
try {
  const pg = await app.firstWindow(); const errs = [];
  pg.on('pageerror', (e) => errs.push(String(e)));
  pg.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await pg.waitForSelector('.yh-side button');
  ok((await pg.locator('.yh-side button').count()) >= 7, 'window opens, tools listed in the sidebar');

  // fake portrait (same drawing as tests/web/run.py), saved as JPEG and as HEIC via sips
  const b64 = await pg.evaluate(() => { const c = document.createElement('canvas'); c.width = 900; c.height = 1200; const g = c.getContext('2d');
    const bg = g.createLinearGradient(0, 0, 900, 1200); bg.addColorStop(0, '#7a8f6a'); bg.addColorStop(1, '#c9b48f'); g.fillStyle = bg; g.fillRect(0, 0, 900, 1200);
    for (let i = 0; i < 40; i++) { g.fillStyle = `hsl(${i * 37 % 360},40%,${35 + i % 4 * 10}%)`; g.fillRect(i * 53 % 900, (i * 97) % 500, 40, 120); }
    g.fillStyle = '#1f2a44'; g.beginPath(); g.ellipse(450, 1200, 380, 330, 0, Math.PI, 2 * Math.PI); g.fill();
    g.fillStyle = '#e0b49a'; g.fillRect(400, 780, 100, 120);
    g.fillStyle = '#5a3a22'; g.beginPath(); g.ellipse(450, 520, 190, 250, 0, 0, 2 * Math.PI); g.fill();
    g.fillStyle = '#eac0a4'; g.beginPath(); g.ellipse(450, 580, 150, 200, 0, 0, 2 * Math.PI); g.fill();
    g.fillStyle = '#5a3a22'; g.beginPath(); g.ellipse(450, 410, 160, 80, 0, Math.PI, 2 * Math.PI); g.fill();
    g.fillStyle = '#2b2b2b'; for (const x of [395, 505]) { g.beginPath(); g.ellipse(x, 560, 18, 10, 0, 0, 2 * Math.PI); g.fill(); }
    return c.toDataURL('image/jpeg', 0.92).split(',')[1]; });
  const jpg = path.join(tmp, 'portrait.jpg'), heic = path.join(tmp, 'portrait.heic');
  fs.writeFileSync(jpg, Buffer.from(b64, 'base64'));
  execFileSync('/usr/bin/sips', ['-s', 'format', 'heic', jpg, '--out', heic], { stdio: 'ignore' });

  await pg.click('.yh-side button:has-text("Фото на документы")');
  await pg.setInputFiles('section:not([hidden]) input[type=file]', heic);
  await pg.waitForSelector('section:not([hidden]) .idp-frame:not([hidden])', { timeout: 20000 });
  ok(true, 'HEIC photo opens (converted by sips)');

  await pg.click('section:not([hidden]) .btn:has-text("Убрать фон")');
  await pg.waitForSelector('section:not([hidden]) select.idp-bg', { state: 'visible', timeout: 180000 });
  const px = await pg.evaluate(() => { const v = document.querySelector('section:not([hidden]) .idp-frame canvas'); return [...v.getContext('2d').getImageData(4, 4, 1, 1).data].slice(0, 3); });
  ok(px.every((v) => Math.abs(v - 232) <= 6), `background removed, corner is light grey ${px}`);

  await pg.click('section:not([hidden]) .btn:has-text("Добавить в лист")');
  await pg.click('section:not([hidden]) .btn:has-text("Сохранить лист")');
  await pg.waitForFunction(() => window.__lastSave && window.__lastSave.length, null, { timeout: 20000 });
  const saved = await pg.evaluate(() => window.__lastSave[0]);
  const size = fs.existsSync(saved) ? fs.statSync(saved).size : -1;
  ok(size > 50000, `sheet saved to disk: ${path.basename(saved)}, ${Math.round(size / 1024)} KB`);

  await pg.click('.yh-side button:has-text("M4B")');
  const hint = await pg.locator('section:not([hidden]) p.hint').allInnerTexts();
  const hasFfmpeg = await pg.evaluate(() => window.yhNative.has('ffmpeg'));
  ok(hasFfmpeg || hint.join(' ').includes('brew install ffmpeg') || (await pg.locator('section:not([hidden]) .btn:has-text("Конвертировать")').isDisabled()), 'M4B tool: clear message when ffmpeg is missing');

  ok(!errs.length, 'no page errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
} finally {
  await app.close(); fs.rmSync(tmp, { recursive: true, force: true });
}
