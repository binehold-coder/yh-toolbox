import asyncio, base64, os, subprocess, sys
from playwright.async_api import async_playwright
FX = os.path.join(os.path.dirname(__file__), '..', 'fixtures'); OUT = '/tmp/yh-out'; os.makedirs(OUT, exist_ok=True)
URL = 'http://localhost:8200/tests/web/index.html'

async def saved(pg, i=0):
    name, b64 = await pg.evaluate("""async (i)=>{const f=window.__saved[i];const b=new Uint8Array(await f.arrayBuffer());let s='';for(let k=0;k<b.length;k+=8192)s+=String.fromCharCode(...b.subarray(k,k+8192));return [f.name,btoa(s)]}""", i)
    p = os.path.join(OUT, name); open(p, 'wb').write(base64.b64decode(b64)); return p

def sh(*a): return subprocess.run(a, capture_output=True, text=True).stdout

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(); pg = await (await b.new_context(viewport={'width': 420, 'height': 900}, accept_downloads=True)).new_page()
        errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(URL); await pg.wait_for_selector('.yh-tabs')
        tab = lambda t: pg.click(f'.yh-top .seg button:has-text("{t}")')
        group = lambda t: pg.click(f'.yh-tabs button:has-text("{t}")')

        # photo
        await pg.set_input_files('section:not([hidden]) input[type=file]', f'{FX}/a.jpg'); await pg.wait_for_selector('.item button')
        await pg.click('.item button'); f = await saved(pg); print('photo ->', os.path.basename(f), sh('file', f).split(':')[1].strip()[:30])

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
asyncio.run(main())
