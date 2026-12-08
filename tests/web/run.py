import asyncio, base64, mimetypes, os, subprocess, sys
from playwright.async_api import async_playwright
FX = os.path.join(os.path.dirname(__file__), '..', 'fixtures'); OUT = '/tmp/yh-out'; os.makedirs(OUT, exist_ok=True)
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
BASE = 'http://yh.test/'; URL = BASE + 'tests/web/index.html'   # files are served straight from the repo by Playwright, no web server needed

async def serve(route):
    path = os.path.normpath(os.path.join(ROOT, route.request.url[len(BASE):].split('?')[0]))
    if not path.startswith(ROOT) or not os.path.isfile(path): return await route.fulfill(status=404, body='')
    ct = 'text/javascript' if path.endswith(('.js', '.mjs')) else mimetypes.guess_type(path)[0] or 'application/octet-stream'
    await route.fulfill(status=200, body=open(path, 'rb').read(), headers={'content-type': ct})

# A fake portrait drawn on a busy background (real family photos stay out of the repo).
PORTRAIT = """() => { const c = document.createElement('canvas'); c.width = 900; c.height = 1200; const g = c.getContext('2d');
  const bg = g.createLinearGradient(0, 0, 900, 1200); bg.addColorStop(0, '#7a8f6a'); bg.addColorStop(1, '#c9b48f'); g.fillStyle = bg; g.fillRect(0, 0, 900, 1200);
  for (let i = 0; i < 40; i++) { g.fillStyle = `hsl(${i * 37 % 360},40%,${35 + i % 4 * 10}%)`; g.fillRect(i * 53 % 900, (i * 97) % 500, 40, 120); }
  g.fillStyle = '#1f2a44'; g.beginPath(); g.ellipse(450, 1200, 380, 330, 0, Math.PI, 2 * Math.PI); g.fill();
  g.fillStyle = '#e0b49a'; g.fillRect(400, 780, 100, 120);
  g.fillStyle = '#5a3a22'; g.beginPath(); g.ellipse(450, 520, 190, 250, 0, 0, 2 * Math.PI); g.fill();
  g.fillStyle = '#eac0a4'; g.beginPath(); g.ellipse(450, 580, 150, 200, 0, 0, 2 * Math.PI); g.fill();
  g.fillStyle = '#5a3a22'; g.beginPath(); g.ellipse(450, 410, 160, 80, 0, Math.PI, 2 * Math.PI); g.fill();
  g.fillStyle = '#2b2b2b'; for (const x of [395, 505]) { g.beginPath(); g.ellipse(x, 560, 18, 10, 0, 0, 2 * Math.PI); g.fill(); }
  g.strokeStyle = '#b0574f'; g.lineWidth = 8; g.beginPath(); g.arc(450, 650, 45, 0.2 * Math.PI, 0.8 * Math.PI); g.stroke();
  return c.toDataURL('image/jpeg', 0.92).split(',')[1]; }"""
PIX = """([x, y]) => { const v = document.querySelector('section:not([hidden]) .idp-frame canvas'); const p = v.getContext('2d').getImageData(Math.round(x * v.width), Math.round(y * v.height), 1, 1).data; return [p[0], p[1], p[2]]; }"""

async def saved(pg, i=0):
    name, b64 = await pg.evaluate("""async (i)=>{const f=window.__saved[i];const b=new Uint8Array(await f.arrayBuffer());let s='';for(let k=0;k<b.length;k+=8192)s+=String.fromCharCode(...b.subarray(k,k+8192));return [f.name,btoa(s)]}""", i)
    p = os.path.join(OUT, name); open(p, 'wb').write(base64.b64decode(b64)); return p

def sh(*a): return subprocess.run(a, capture_output=True, text=True).stdout

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(); pg = await (await b.new_context(viewport={'width': 420, 'height': 900}, accept_downloads=True)).new_page()
        await pg.route(BASE + '**', serve)
        errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(URL); await pg.wait_for_selector('.yh-tabs')
        tab = lambda t: pg.click(f'.yh-top .seg button:has-text("{t}")')
        group = lambda t: pg.click(f'.yh-tabs button:has-text("{t}")')

        # photo
        await pg.set_input_files('section:not([hidden]) input[type=file]', f'{FX}/a.jpg'); await pg.wait_for_selector('.item button')
        await pg.click('.item button'); f = await saved(pg); print('photo ->', os.path.basename(f), sh('file', f).split(':')[1].strip()[:30])

        # id photo: remove background (medium model, local), grey by default, then blue, then a sheet
        await tab('Фото на документы'); por = os.path.join(OUT, 'portrait.jpg'); open(por, 'wb').write(base64.b64decode(await pg.evaluate(PORTRAIT)))
        await pg.set_input_files('section:not([hidden]) input[type=file]', por); await pg.click('section:not([hidden]) .btn:has-text("Убрать фон")')
        await pg.wait_for_selector('section:not([hidden]) select.idp-bg', state='visible', timeout=180000)
        near = lambda a, b: all(abs(x - y) <= 6 for x, y in zip(a, b))
        corner, face = await pg.evaluate(PIX, [0.03, 0.03]), await pg.evaluate(PIX, [0.5, 0.5])
        print('idphoto bg corner grey:', near(corner, (232, 232, 232)), corner, '| face kept:', not near(face, (232, 232, 232)), face)
        await pg.select_option('section:not([hidden]) select.idp-bg', '#dbe7f3'); await pg.wait_for_timeout(300)
        print('idphoto bg blue:', near(await pg.evaluate(PIX, [0.03, 0.03]), (219, 231, 243)))
        await pg.select_option('section:not([hidden]) select.idp-bg', 'none'); await pg.wait_for_timeout(300)
        print('idphoto original back:', not near(await pg.evaluate(PIX, [0.03, 0.03]), (219, 231, 243)))
        await pg.select_option('section:not([hidden]) select.idp-bg', '#e8e8e8'); await pg.wait_for_timeout(300)
        await pg.evaluate('window.__saved=[]'); await pg.click('section:not([hidden]) .btn:has-text("Добавить в лист")'); await pg.click('section:not([hidden]) .btn:has-text("Сохранить лист")')
        await pg.wait_for_function('window.__saved.length'); ip = await saved(pg); print('idphoto sheet ->', os.path.basename(ip), sh('file', ip).split(':')[1].strip()[:40])

        # merge: pdf + jpg
        await group('PDF'); await tab('Склеить')
        await pg.set_input_files('section:not([hidden]) input[type=file]', [f'{FX}/form.pdf', f'{FX}/a.jpg']); await pg.click('section:not([hidden]) .btn:not(.sec)')
        await pg.wait_for_function('window.__saved.length && window.__saved[0].name=="merged.pdf"'); m = await saved(pg); print('merge pages:', sh('pdfinfo', m).split('Pages:')[1].split()[0])

        # split 2-3
        await tab('Разрезать'); await pg.set_input_files('section:not([hidden]) input[type=file]', m); await pg.wait_for_function("!document.querySelector('section:not([hidden]) .btn:not(.sec)').disabled")
        await pg.fill('section:not([hidden]) input[type=text]', '2-3'); await pg.evaluate('window.__saved=[]'); await pg.click('section:not([hidden]) .btn:not(.sec)')
        await pg.wait_for_function('window.__saved.length'); s = await saved(pg); print('split pages:', sh('pdfinfo', s).split('Pages:')[1].split()[0])

        # fill + text + date + signature
        await tab('Заполнить'); await pg.set_input_files('section:not([hidden]) input[type=file]', f'{FX}/form.pdf'); await pg.wait_for_selector('section:not([hidden]) .ovl .w')
        await pg.fill('section:not([hidden]) .ovl input[type=text]', 'Жуков Евгений é'); await pg.check('section:not([hidden]) .ovl input[type=checkbox]')
        box = await pg.locator('section:not([hidden]) .ovl').bounding_box()
        await pg.click('section:not([hidden]) .editor .seg button:has-text("Текст")'); await pg.mouse.click(box['x'] + 40, box['y'] + 120); await pg.keyboard.type('Свободный текст'); await pg.keyboard.press('Enter')
        await pg.click('section:not([hidden]) .editor .seg button:has-text("Дата")'); await pg.mouse.click(box['x'] + 220, box['y'] + 120)
        await pg.click('section:not([hidden]) .editor .seg button:has-text("Подпись")'); await pg.mouse.click(box['x'] + 150, box['y'] + 250); await pg.wait_for_selector('.sp-cv')
        cb = await pg.locator('.sp-cv').bounding_box(); await pg.mouse.move(cb['x'] + 30, cb['y'] + 70); await pg.mouse.down()
        for i in range(30): await pg.mouse.move(cb['x'] + 30 + i * 10, cb['y'] + 40 + (i % 6) * 12)
        await pg.mouse.up(); await pg.click('.sp-box .btn:not(.sec)'); await pg.wait_for_selector('.si')
        await pg.evaluate('window.__saved=[]'); await pg.click('section:not([hidden]) .btn:not(.sec):has-text("Сохранить")'); await pg.wait_for_function('window.__saved.length')
        fl = await saved(pg); print('fill text:', sh('pdftotext', fl, '-').split('\n')[0:3]); sh('pdftoppm', '-r', '70', '-png', '-f', '1', '-l', '1', fl, OUT + '/fill')

        # rotated page
        await pg.reload(); await pg.wait_for_selector('.yh-tabs'); await group('PDF'); await tab('Заполнить')
        await pg.set_input_files('section:not([hidden]) input[type=file]', f'{FX}/rotated.pdf'); await pg.wait_for_selector('section:not([hidden]) .pgwrap canvas'); await pg.wait_for_timeout(500)
        box = await pg.locator('section:not([hidden]) .ovl').bounding_box(); await pg.mouse.click(box['x'] + 80, box['y'] + 60); await pg.keyboard.type('UPRIGHT'); await pg.keyboard.press('Enter')
        await pg.click('section:not([hidden]) .editor .seg button:has-text("Подпись")'); await pg.mouse.click(box['x'] + 150, box['y'] + 150); await pg.wait_for_selector('.si, .sp-cv')
        print('signature remembered from localStorage:', await pg.locator('.sp-cv').count() == 0)
        await pg.wait_for_selector('.si')
        await pg.evaluate('window.__saved=[]'); await pg.click('section:not([hidden]) .btn:not(.sec):has-text("Сохранить")'); await pg.wait_for_function('window.__saved.length')
        rf = await saved(pg); sh('pdftoppm', '-r', '70', '-png', rf, OUT + '/rot'); print('rotated saved')

        # compress (browser engine) on a noisy scan
        await pg.reload(); await pg.wait_for_selector('.yh-tabs'); await group('PDF'); await tab('Склеить')
        await pg.set_input_files('section:not([hidden]) input[type=file]', f'{FX}/scan.jpg'); await pg.click('section:not([hidden]) .btn:not(.sec)'); await pg.wait_for_function('window.__saved.length'); sc = await saved(pg)
        await tab('Сжать'); await pg.set_input_files('section:not([hidden]) input[type=file]', sc); await pg.select_option('section:not([hidden]) select', 'strong'); await pg.evaluate('window.__saved=[]')
        await pg.click('section:not([hidden]) .btn:not(.sec):has-text("Сжать")'); await pg.wait_for_selector('section:not([hidden]) .btn:text-is("Сохранить")', timeout=60000)
        print('compress status:', (await pg.locator('section:not([hidden]) p.hint').all_inner_texts())[-1])
        await pg.click('section:not([hidden]) .btn:text-is("Сохранить")'); await pg.wait_for_function('window.__saved.length'); cs = await saved(pg); print('sizes:', os.path.getsize(sc), '->', os.path.getsize(cs))

        # clean: redact the IBAN line + strip metadata
        await tab('Чистка'); await pg.set_input_files('section:not([hidden]) input[type=file]', f'{FX}/form.pdf'); await pg.wait_for_selector('section:not([hidden]) .pgwrap canvas'); await pg.wait_for_timeout(500)
        box = await pg.locator('section:not([hidden]) .ovl').bounding_box(); await pg.mouse.move(box['x'] + 5, box['y'] + 8); await pg.mouse.down(); await pg.mouse.move(box['x'] + box['width'] - 5, box['y'] + 30, steps=5); await pg.mouse.up()
        await pg.evaluate('window.__saved=[]'); await pg.click('section:not([hidden]) .btn:not(.sec):has-text("Сохранить")'); await pg.wait_for_function('window.__saved.length'); cl = await saved(pg)
        print('clean p1 text has IBAN:', 'IBAN' in sh('pdftotext', '-f', '1', '-l', '1', cl, '-'), '| p2 text kept:', 'Page two' in sh('pdftotext', '-f', '2', '-l', '2', cl, '-'))
        info = sh('pdfinfo', cl); print('meta:', [l for l in info.split('\n') if l.split(':')[0] in ('Title', 'Author', 'Producer')] or 'none')
        print('qpdf has Info:', 'Secret' in open(cl, 'rb').read().decode('latin1'))
        print('page errors:', errs, '| alert:', await pg.evaluate('window.__alert'))
        await b.close()
if __name__ == "__main__": asyncio.run(main())
