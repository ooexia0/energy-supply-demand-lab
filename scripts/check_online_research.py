import asyncio, io, json, shutil, time
from urllib.request import urlopen, Request
from urllib.error import URLError
from zipfile import ZipFile
from playwright.async_api import async_playwright

ROOT='https://ooexia0.github.io/energy-supply-demand-lab/'
def url(path):
    return urlopen(Request(ROOT+path,headers={'User-Agent':'Public-research-release-qa','Cache-Control':'no-cache'}),timeout=25).read()

for attempt in range(48):
    try:
        html=url('?verify=atlas-20261207-'+str(attempt)).decode()
        if 'public-load.' in html and 'public-research.' in html: break
    except URLError: pass
    time.sleep(10)
else: raise AssertionError('New public HTML did not propagate')

manifest=json.loads(url('assets/public-data/manifest.json'))
for s in manifest['series']:
    packed=ZipFile(io.BytesIO(url('assets/public-data/'+s['download'])))
    rows=packed.read(packed.namelist()[0]).decode('utf-8-sig').splitlines()
    assert len(rows)==1+s['count']+s['missing']
    print(s['id'],s['count'],'points,',s['missing'],'missing; verified ZIP')
generation=json.loads(url('assets/public-data/generation.json'))
assert len(generation['frequencies']['monthly']['metrics']['total'])==31

async def test():
    async with async_playwright() as pw:
        chrome=shutil.which('google-chrome') or shutil.which('chromium')
        browser=await pw.chromium.launch(headless=True,executable_path=chrome,args=['--no-sandbox'])
        page=await browser.new_page(viewport={'width':1400,'height':960})
        errors=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        await page.goto(ROOT+'?run=research-20261207#overview')
        await page.locator('.at-number').wait_for()
        assert await page.locator('.at-main [role=button]').count()==34
        await page.locator('[data-scope=south]').click()
        assert await page.locator('[data-key=code] option').count()==5
        await page.locator('[data-key=metric]').select_option('oil')
        await page.locator('[data-key=code]').select_option('44')
        assert '万吨' in await page.locator('.at-detail').inner_text()
        await page.locator('.nav a[data-nav=research]').click()
        await page.get_by_role('button',name='硬科学研究方向').click()
        assert await page.locator('.lr-list button').count()==6
        assert await page.locator('.frontier-refs a').count()==2
        await page.locator('.nav a[data-nav=load]').click()
        await page.locator('.pl-kpis').wait_for()
        await page.locator('[data-load=day]').fill('2025-10-26')
        await page.locator('.pl-kpis').wait_for()
        assert '50 / 50' in await page.locator('.pl-kpis').inner_text()
        for id in ['aemo','bpa']:
            await page.locator('[data-market='+id+']').click()
            await page.locator('.pl-kpis').wait_for()
            assert '288 / 288' in await page.locator('.pl-kpis').inner_text()
        await page.set_viewport_size({'width':390,'height':844})
        assert await page.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
        assert not errors,errors
        await browser.close()
        print('Public production URL passed for map, five-region view, hard sciences, three operator curves, UTC/DST and mobile layout.')
asyncio.run(test())
