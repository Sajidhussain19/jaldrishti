import asyncio, os, sys, json
from playwright.async_api import async_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
URL = 'file://' + os.path.join(HERE, 'dist', 'index.html')
OUT = os.path.join(HERE, 'shots'); os.makedirs(OUT, exist_ok=True)
fails = []
def check(cond, msg):
    print(('PASS ' if cond else 'FAIL ') + msg)
    if not cond: fails.append(msg)

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={'width': 400, 'height': 860}, device_scale_factor=2)
        page = await ctx.new_page()
        errs = []
        page.on('pageerror', lambda e: errs.append(str(e)))
        page.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
        await page.goto(URL)
        await page.screenshot(path=f'{OUT}/01_home.png', full_page=True)
        check(await page.locator('text=Namaste, Ramadevi').count() == 1, 'home renders')

        # sample: high fluoride -> unsafe verdict + actions
        await page.click('[data-s="fluoride"]'); await page.wait_for_selector('.verdict', timeout=8000)
        v = await page.inner_text('.verdict .big')
        check('Do not drink' in v and 'Fluoride' in v, f'fluoride flagged: {v!r}')
        check(await page.locator('text=Lab confirmation requested').count() == 1, 'lab request created')
        check(await page.locator('text=Voice SMS sent to').count() == 1, 'family alerts sent')
        await page.screenshot(path=f'{OUT}/02_unsafe.png', full_page=True)

        # safe sample
        await page.click('#bAgain'); await page.click('[data-s="safe"]'); await page.wait_for_selector('.verdict')
        v = await page.inner_text('.verdict .big'); check('passed' in v, f'safe water passes: {v!r}')
        await page.screenshot(path=f'{OUT}/03_safe.png', full_page=True)

        # dim light still read correctly or fail-safe asks to retake (never shows unsafe as safe)
        await page.click('#bAgain'); await page.click('[data-s="dim"]'); await page.wait_for_selector('.verdict')
        v = await page.inner_text('.verdict .big'); check(('passed' in v) or ('retake' in v.lower()), f'dim light handled: {v!r}')

        # upload same photo twice -> second rejected
        png = os.path.join(OUT, 'upload_card.png')
        await page.evaluate("""() => { const img = window.__jd.makeSampleCard('iron'); const c=document.createElement('canvas'); c.width=img.width; c.height=img.height; c.getContext('2d').putImageData(new ImageData(img.data,img.width,img.height),0,0); window.__png=c.toDataURL('image/png'); }""")
        data = await page.evaluate('window.__png')
        import base64; open(png, 'wb').write(base64.b64decode(data.split(',')[1]))
        await page.click('#bAgain')
        await page.set_input_files('#file', png); await page.wait_for_selector('.verdict')
        v1 = await page.inner_text('.verdict .big'); check('Iron' in v1, f'uploaded rusty sample flagged iron: {v1!r}')
        await page.click('#bAgain'); await page.set_input_files('#file', png); await page.wait_for_selector('.verdict')
        v2 = await page.inner_text('.verdict .big'); check('Rejected' in v2, f're-used photo rejected: {v2!r}')
        await page.screenshot(path=f'{OUT}/04_rejected.png', full_page=True)

        # Telugu
        await page.click('#bAgain'); await page.click('.lang button[data-l="te"]'); await page.click('[data-s="fluoride"]'); await page.wait_for_selector('.verdict')
        v = await page.inner_text('.verdict .big'); check('తాగవద్దు' in v, f'Telugu verdict: {v!r}')
        await page.screenshot(path=f'{OUT}/05_telugu.png', full_page=True)
        await page.click('.lang button[data-l="en"]')

        # dashboard + history + accuracy
        await page.click('nav button[data-v="dash"]'); check(await page.locator('.map').count() == 1, 'district map renders')
        await page.screenshot(path=f'{OUT}/06_dash.png', full_page=True)
        await page.click('nav button[data-v="history"]'); n = await page.locator('.list .it').count(); check(n >= 6, f'history has {n} tests')
        await page.click('nav button[data-v="accuracy"]'); await page.click('#bRun'); await page.wait_for_selector('#liveAcc table', timeout=60000)
        await page.screenshot(path=f'{OUT}/07_accuracy.png', full_page=True)
        txt = await page.inner_text('#liveAcc'); print(txt.replace('\n', ' | '))
        check(not errs, f'no JS errors {errs}')
        await b.close()
    print('\nRESULT:', 'ALL PASS' if not fails else f'{len(fails)} FAIL')
    sys.exit(1 if fails else 0)
asyncio.run(main())
