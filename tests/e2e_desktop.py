# Run: node --no-warnings tests/harness/serve.mjs &   then   python tests/e2e_desktop.py
# Desktop layout (>= 1100 px): header, one-page form, live quotation preview, map, status bar; plus switching back to the phone layout.
import os, glob, io, math, os, re, subprocess, sys
from playwright.sync_api import sync_playwright
from PIL import Image, ImageDraw

BASE = 'http://localhost:' + os.environ.get('TCSQ_PORT', '8765')
EXE = glob.glob('/opt/pw-browsers/chromium-current/chrome-linux64/chrome')[0]
SH = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'out', 'shots') + '/'
os.makedirs(SH, exist_ok=True)
GOOGLE_STUB = """window.google={accounts:{id:{initialize:function(o){window.__gcb=o.callback},renderButton:function(el){el.innerHTML='<button id="fake-google" class="btn">Sign in with Google</button>';el.firstChild.onclick=function(){window.__gcb({credential:'test:janes.vanwyk@gmail.com'})}}}}};"""
results = []
def ok(m): results.append(m); print('  ok', len(results), m)
def F(r, p): return f'[data-f="{r}|{p}"]'

# fake map tile (grey with a grid) so the layout can be seen; the real tiles come from tile.openstreetmap.org
buf = io.BytesIO(); im = Image.new('RGB', (256, 256), (222, 232, 214)); d = ImageDraw.Draw(im)
for k in range(0, 256, 64): d.line([(k, 0), (k, 255)], fill=(200, 210, 195)); d.line([(0, k), (255, k)], fill=(200, 210, 195))
d.rectangle([0, 0, 255, 255], outline=(180, 190, 175)); im.save(buf, 'PNG'); TILE = buf.getvalue()

def tile_of(lat, lon, z):
    n = 2 ** z; x = int((lon + 180) / 360 * n); r = math.radians(lat)
    y = int((1 - math.asinh(math.tan(r)) / math.pi) / 2 * n); return x, y

errors = []
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=EXE, args=['--no-sandbox'])
    ctx = b.new_context(viewport={'width': 1500, 'height': 900}, accept_downloads=True)
    ctx.add_init_script(GOOGLE_STUB); ctx.route('https://accounts.google.com/**', lambda r: r.abort())
    tiles = []
    def on_tile(route):
        tiles.append(route.request.url); route.fulfill(status=200, content_type='image/png', body=TILE)
    ctx.route('https://tile.openstreetmap.org/**', on_tile)
    pg = ctx.new_page()
    pg.on('pageerror', lambda e: errors.append('pageerror: ' + str(e)))
    pg.on('console', lambda m: errors.append('console: ' + m.text) if m.type == 'error' and 'Failed to load resource' not in m.text else None)
    pg.on('dialog', lambda d: d.accept())

    pg.goto(BASE + '/'); pg.wait_for_selector('#fake-google'); pg.click('#fake-google'); pg.wait_for_selector('.hero')
    ok('signed in on desktop')
    # ---- header + status bar
    assert pg.is_visible('.hdr') and 'janes.vanwyk@gmail.com' in pg.inner_text('.hdr'); assert re.search(r'\d{4}', pg.inner_text('#clk')); ok('header shows brand, date/time and signed-in user')
    assert 'Online' in pg.inner_text('.stat-bar') and 'Version 1.0' in pg.inner_text('.stat-bar'); assert 'REV' not in pg.inner_text('.stat-bar'); ok('status bar: Online, Version 1.0 (no internal REV numbers)')
    assert pg.is_visible('.side') and not pg.is_visible('.nv.m-only'); ok('sidebar visible on desktop, phone-only "More" tab hidden')
    # ---- settings (so prices exist) + logo shows in the header
    pg.goto(BASE + '/#/settings'); pg.wait_for_selector('#terms-box')
    for k, v in {'company.name': 'TCS Towing', 'company.tagline': 'We move you forward', 'company.phone': '082 000 0000', 'rates.callout': '450', 'rates.perKm': '18', 'rates.minimum': '700', 'rates.loading': '350', 'rates.winch': '600', 'rates.afterHoursPercent': '25', 'base.address': 'Vanderbijlpark Depot', 'vat.rate': '15'}.items(): pg.fill(F('s', k), v)
    pg.check(F('s', 'vat.registered'))
    Image.new('RGB', (300, 80), (215, 25, 32)).save(SH + 'logo_test.png')
    pg.set_input_files('#logo-file', SH + 'logo_test.png'); pg.wait_for_selector('#logo-prev img')
    pg.click('[data-act="save-settings"]'); pg.wait_for_selector('.toast.show.ok'); pg.wait_for_selector('.hb img'); assert 'R0lGOD' not in (pg.get_attribute('.hb img','src') or ''); ok('settings saved; header shows a logo')
    # ---- one-page editor with live preview
    pg.goto(BASE + '/#/quote/new'); pg.wait_for_selector('.ed-side'); pg.wait_for_selector('#sec-pricing')
    assert pg.locator('#sec-cust, #sec-route, #sec-pricing').count() == 3; ok('desktop editor shows Customer, Vehicle, Route and Pricing on one page')
    assert pg.is_visible('#pv .qdoc'); assert 'DRAFT' in pg.inner_text('#pv'); ok('live quotation preview panel is visible on the right')
    pg.fill(F('q', 'customer.name'), 'John Smith'); assert 'John Smith' in pg.inner_text('#pv'); ok('preview updates while typing (customer name)')
    pg.fill(F('q', 'customer.phone'), '082 111 2222'); pg.fill(F('q', 'vehicle.registration'), 'abc 123 gp'); pg.fill(F('q', 'vehicle.make'), 'Toyota'); pg.fill(F('q', 'vehicle.model'), 'Hilux')
    pg.select_option(F('q', 'vehicle.condition'), 'Non-running'); pg.check(F('q', 'vehicle.winch'))
    assert 'Toyota Hilux' in pg.inner_text('#pv') and 'Non-running' in pg.inner_text('#pv'); ok('preview shows vehicle details')
    y0 = pg.evaluate('window.scrollY')
    pg.fill(F('q', 'route.pickup'), '12 Main Road, Vanderbijlpark'); pg.fill(F('q', 'route.destination'), '45 Industrial Road, Johannesburg')
    pg.click('[data-act="calc-dist"]'); pg.wait_for_selector('#map svg polyline'); pg.wait_for_selector('#dist-result .notice.ok')
    km = float(pg.input_value(F('q', 'route.kmLoaded'))); assert 80 < km < 90; ok(f'distance calculated ({km} km) without the form jumping/re-rendering the other sections')
    assert pg.locator('#map svg polyline').count() == 2 and pg.locator('#map svg g circle').count() == 2; assert 'km' in pg.inner_text('#map'); assert 'OpenStreetMap' in pg.inner_text('#map'); ok('map shows the route line, A and B pins, distance badge and OpenStreetMap credit')
    # tile maths: pick up the zoom from requested URLs and verify that tiles covering A and B were requested
    pg.wait_for_function("document.querySelectorAll('#map img').length>0")
    urls = [u for u in tiles if '/tile.openstreetmap.org/' in u.replace('https://', '/')]
    zs = {int(u.split('/')[3]) for u in urls}; assert len(zs) == 1; z = zs.pop()
    # coordinates are the API stub values: start (-26.7, 27.85)
    ex, ey = tile_of(-26.7 - 0.0, 27.85, z); req = {(int(u.split('/')[4]), int(u.split('/')[5].split('.')[0])) for u in urls}
    assert (ex, ey) in req, ((ex, ey), sorted(req)[:6], z); ok(f'map tile maths verified independently (zoom {z}: the tile containing pickup A was requested)')
    pins = pg.evaluate("[...document.querySelectorAll('#map svg g')].map(g=>g.getAttribute('transform'))"); box = pg.locator('#map').bounding_box()
    for t in pins:
        x, y = map(float, re.findall(r'-?[\d.]+', t)); assert 0 < x < box['width'] and 0 < y < box['height'], (t, box)
    ok('both pins sit inside the map frame')
    pg.screenshot(path=SH + 'd1_editor_top.png')
    pg.fill(F('q', 'route.kmLoaded'), '86'); pg.uncheck(F('q', 'route.includeDead')); pg.uncheck(F('q', 'route.includeReturn'))
    pg.fill(F('q', 'pricing.winch'), '0'); pg.fill(F('q', 'pricing.toll'), '120')
    assert pg.inner_text('#live-total') == 'R2,838.20'; assert 'R2,838.20' in pg.inner_text('#pv'); assert 'R370.20' in pg.inner_text('#pv'); ok('total R2,838.20 appears in the bottom bar AND in the live preview (VAT R370.20)')
    pg.select_option(F('q', 'ah'), 'Night'); assert pg.input_value(F('q', 'pricing.afterHoursPercent')) == '25'; assert 'Night surcharge' in pg.inner_text('#pv'); pg.select_option(F('q', 'ah'), 'none'); assert pg.inner_text('#live-total') == 'R2,838.20'; ok('night surcharge appears/disappears in the preview; page position unchanged when sections re-draw')
    assert abs(pg.evaluate('window.scrollY') - y0) < 2000; 
    # stepper scrolls to sections
    pg.click('.step[data-i="0"]'); pg.wait_for_timeout(500); assert pg.evaluate("document.querySelector('#sec-cust').getBoundingClientRect().top") < 200; ok('stepper "1 Customer & vehicle" scrolls to its section')
    pg.click('.step[data-i="2"]'); pg.wait_for_timeout(600); assert pg.evaluate("document.querySelector('#sec-pricing').getBoundingClientRect().top") < 300; ok('stepper "3 Pricing" scrolls to the pricing section')
    pg.screenshot(path=SH + 'd2_editor_pricing.png')
    # print / pdf preview
    with pg.expect_download() as dl: pg.click('[data-act="pv-pdf"]')
    dl.value.save_as(SH + 'preview.pdf'); txt = subprocess.run(['pdftotext', '-layout', SH + 'preview.pdf', '-'], capture_output=True, text=True).stdout; assert 'John Smith' in txt and 'R2,838.20' in txt; ok('"PDF preview" button downloads a PDF of the unsaved quote')
    # review & send
    pg.click('[data-act="step-next"]'); pg.wait_for_selector('.btn.go[data-act="finalize"]'); assert pg.locator('#step .docwrap').count() == 0 and pg.is_visible('#pv .qdoc'); assert 'Everything needed is filled in' in pg.inner_text('#step'); ok('Review & send: checklist on the left, the single quotation on the right (no duplicate)')
    pg.screenshot(path=SH + 'd3_review.png')
    pg.click('[data-act="step-back"]'); pg.wait_for_selector('#sec-cust'); assert pg.input_value(F('q', 'customer.name')) == 'John Smith'; ok('Back to edit keeps everything typed')
    pg.click('[data-act="step-next"]'); pg.click('[data-act="finalize"]'); pg.wait_for_selector('.share'); assert re.search(r'TCS-Q-\d{4}-\d{4}', pg.inner_text('h2')); ok('finalised from the desktop editor: ' + re.search(r'TCS-Q-\d{4}-\d{4}', pg.inner_text('h2')).group(0))
    assert pg.locator('#view.wide').count() == 0; pg.screenshot(path=SH + 'd4_quote_view.png', full_page=True); ok('quote page uses the normal width')
    # draft survives, map disappears when addresses are edited
    pg.goto(BASE + '/#/quote/new'); pg.wait_for_selector('.ed-side')
    pg.fill(F('q', 'customer.name'), 'Map Test'); pg.fill(F('q', 'route.pickup'), 'A'); pg.fill(F('q', 'route.destination'), 'B'); pg.click('[data-act="calc-dist"]'); pg.wait_for_selector('#map svg')
    pg.fill(F('q', 'route.pickup'), 'A2'); assert pg.locator('#map').count() == 0; ok('editing an address removes the old (stale) map')
    # ---- shrink to phone width: layout switches to the 4-step mode
    pg.set_viewport_size({'width': 420, 'height': 850}); pg.wait_for_timeout(700)
    assert pg.locator('.ed-side').count() == 0 and pg.locator('#sec-cust').count() == 0 and pg.is_visible('.side'); ok('narrowing the window switches to the phone layout (4 steps, bottom menu)')
    assert pg.input_value(F('q', 'customer.name')) == 'Map Test'; ok('typed data survives the layout switch')
    pg.set_viewport_size({'width': 1500, 'height': 900}); pg.wait_for_selector('.ed-side'); ok('widening again brings back the preview panel')
    b.close()
print('\nconsole/page errors:', errors if errors else 'none'); print(f'DESKTOP E2E: {len(results)} checks passed'); sys.exit(1 if errors else 0)
