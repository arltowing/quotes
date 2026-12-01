# Run: TCSQ_PORT=8765 node --no-warnings tests/harness/serve.mjs &   then   TCSQ_PORT=8765 python tests/e2e_map.py
# Clickable map + address search (Find), on desktop and phone sizes.
import glob, io, json, math, os, re, sys
from playwright.sync_api import sync_playwright
from PIL import Image, ImageDraw

BASE = 'http://localhost:' + os.environ.get('TCSQ_PORT', '8765')
EXE = glob.glob('/opt/pw-browsers/chromium-current/chrome-linux64/chrome')[0]
SH = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'out', 'shots') + '/'; os.makedirs(SH, exist_ok=True)
G = """window.google={accounts:{id:{initialize:function(o){window.__gcb=o.callback},renderButton:function(el){el.innerHTML='<button id="fake-google" class="btn">Sign in with Google</button>';el.firstChild.onclick=function(){window.__gcb({credential:'test:janes.vanwyk@gmail.com'})}}}}};"""
buf = io.BytesIO(); im = Image.new('RGB', (256, 256), (226, 234, 218)); d = ImageDraw.Draw(im)
for k in range(0, 256, 32): d.line([(k, 0), (k, 255)], fill=(205, 214, 198)); d.line([(0, k), (255, k)], fill=(205, 214, 198))
im.save(buf, 'PNG'); TILE = buf.getvalue()
res = []; errors = []
def ok(m): res.append(m); print('  ok', len(res), m)
def F(p): return f'[data-f="q|{p}"]'
def merc(lat, lon, z):
    n = 256 * 2 ** z; r = math.radians(lat); return ((lon + 180) / 360 * n, (1 - math.asinh(math.tan(r)) / math.pi) / 2 * n)
def unmerc(x, y, z):
    n = 256 * 2 ** z; return (math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * y / n)))), x / n * 360 - 180)

def run(b, name, vw, vh, touch):
    ctx = b.new_context(viewport={'width': vw, 'height': vh}, has_touch=touch, is_mobile=touch)
    ctx.add_init_script(G); ctx.route('https://accounts.google.com/**', lambda r: r.abort())
    ctx.route('https://tile.openstreetmap.org/**', lambda r: r.fulfill(status=200, content_type='image/png', body=TILE))
    pg = ctx.new_page(); pg.on('pageerror', lambda e: errors.append(name + ' pageerror: ' + str(e))); pg.on('dialog', lambda dl: dl.accept())
    reverse_calls = []; dist_calls = []
    pg.on('request', lambda r: reverse_calls.append(json.loads(r.post_data)) if r.url.endswith('/api/reverse') else (dist_calls.append(json.loads(r.post_data)) if r.url.endswith('/api/distance') else None))
    pg.goto(BASE + '/'); pg.wait_for_selector('#fake-google'); pg.click('#fake-google'); pg.wait_for_selector('.hero')
    pg.goto(BASE + '/#/quote/new'); pg.wait_for_selector('#step')
    if pg.locator('[data-act="wip-clear"]').count(): pg.click('[data-act="wip-clear"]'); pg.wait_for_selector('#step')
    pg.fill(F('customer.name'), 'Map Tester')
    if pg.locator('#map').count() == 0: pg.click('.step[data-i="1"]')
    pg.wait_for_selector('#map .mv-layer img'); ok(f'{name}: clickable map shows on the route section')
    pg.locator('#map').scroll_into_view_if_needed()
    # ---- Find with several results -> choose
    pg.fill(F('route.pickup'), 'Main Road Vanderbijlpark'); pg.click('[data-act="find"][data-w="a"]'); pg.wait_for_selector('#res-a .res')
    assert pg.locator('#res-a .res').count() == 3; pg.locator('#res-a .res').nth(1).click(); pg.wait_for_selector('#map [data-pin="A"]')
    val = pg.input_value(F('route.pickup')); assert val.startswith('Found 2') and 'South Africa' not in val, val
    ok(f'{name}: Find shows 3 choices; choosing one puts pin A and a short address ("{val}")')
    assert pg.locator('.seg.on[data-w="b"]').count() == 1; ok(f'{name}: after A is set, the map switches to setting B')
    # ---- click the map for B; check the click -> lat/lon maths independently
    v = pg.evaluate("document.getElementById('map').__mv.getView()"); box = pg.locator('#map').bounding_box()
    cx, cy = box['width'] * 0.30, box['height'] * 0.70
    if touch: pg.touchscreen.tap(box['x'] + cx, box['y'] + cy)
    else: pg.mouse.click(box['x'] + cx, box['y'] + cy)
    pg.wait_for_function("document.querySelector('[data-f=\"q|route.destination\"]').value.indexOf('Clicked')===0", timeout=8000)
    X, Y = merc(v['lat'], v['lon'], v['z']); elat, elon = unmerc(X - box['width'] / 2 + cx, Y - box['height'] / 2 + cy, v['z'])
    got = reverse_calls[-1]; err_m = math.hypot((got['lat'] - elat) * 111000, (got['lon'] - elon) * 111000 * math.cos(math.radians(elat)))
    mpp = 156543.03 * math.cos(math.radians(elat)) / 2 ** v['z']
    assert err_m < 2.5 * mpp, (got, elat, elon, err_m, mpp)
    ok(f'{name}: {"tap" if touch else "click"} on the map sets B at the right place (error {err_m:.0f} m, one screen pixel = {mpp:.0f} m at zoom {v["z"]})')
    dest = pg.input_value(F('route.destination')); assert 'Municipality' not in dest and '1911' not in dest; ok(f'{name}: clicked point gets a readable address ("{dest}")')
    # ---- distance worked out by itself, using the points
    pg.wait_for_selector('#dist-result .notice.ok', timeout=8000)
    assert dist_calls and dist_calls[-1].get('pickupPoint') and dist_calls[-1].get('destinationPoint'); km = float(pg.input_value(F('route.kmLoaded'))); assert km > 0
    ok(f'{name}: with A and B set, distance was calculated by itself from the map points ({km} km)')
    pg.wait_for_selector('#map svg polyline'); assert pg.locator('#map [data-pin="A"]').count() == 1 and pg.locator('#map [data-pin="B"]').count() == 1; ok(f'{name}: map shows the route line with pins A and B')
    for t in pg.evaluate("[...document.querySelectorAll('#map .mv-pin')].map(g=>g.getAttribute('transform'))"):
        x, y = map(float, re.findall(r'-?[\d.]+', t)); bb = pg.locator('#map').bounding_box(); assert 0 <= x <= bb['width'] and 0 <= y <= bb['height'], t
    ok(f'{name}: map zoomed to fit both pins')
    pg.screenshot(path=SH + f'map_{name}.png', full_page=False)
    # ---- zoom + drag
    z0 = pg.evaluate("document.getElementById('map').__mv.getView().z"); pg.click('#map [data-mvz="1"]'); assert pg.evaluate("document.getElementById('map').__mv.getView().z") == z0 + 1; ok(f'{name}: + button zooms in')
    v1 = pg.evaluate("document.getElementById('map').__mv.getView()"); bb = pg.locator('#map').bounding_box()
    pg.mouse.move(bb['x'] + 200, bb['y'] + 150); pg.mouse.down(); pg.mouse.move(bb['x'] + 260, bb['y'] + 150, steps=6); pg.mouse.up()
    v2 = pg.evaluate("document.getElementById('map').__mv.getView()"); assert v2['lon'] < v1['lon'] and abs(v2['lat'] - v1['lat']) < 1e-6; n_rev = len(reverse_calls)
    pg.wait_for_timeout(300); assert len(reverse_calls) == n_rev; ok(f'{name}: dragging moves the map and does NOT set a point')
    # ---- typing a new address forgets the point and the route
    pg.fill(F('route.pickup'), 'Somewhere else'); assert pg.locator('#map [data-pin="A"]').count() == 0 and pg.locator('#map svg polyline').count() == 0; ok(f'{name}: typing a new pickup removes pin A and the old route')
    # ---- Enter key + single result picks straight away
    pg.fill(F('route.pickup'), 'one place only'); pg.press(F('route.pickup'), 'Enter'); pg.wait_for_selector('#dist-result .notice.ok', timeout=8000)
    assert pg.locator('#map [data-pin="A"]').count() == 1 and pg.locator('#res-a .res').count() == 0; ok(f'{name}: Enter = Find; a single match is used straight away and the distance updates')
    # ---- not found
    pg.fill(F('route.destination'), 'Nowhere land'); pg.click('[data-act="find"][data-w="b"]'); pg.wait_for_selector('#res-b .notice.warn'); ok(f'{name}: unknown address says "Not found" and suggests clicking the map')
    # ---- price still works with map km
    pg.fill(F('route.destination'), 'Main Road'); pg.click('[data-act="find"][data-w="b"]'); pg.wait_for_selector('#res-b .res'); pg.locator('#res-b .res').first.click(); pg.wait_for_selector('#dist-result .notice.ok', timeout=8000)
    if pg.locator(F('pricing.perKm')).count() == 0: pg.click('.step[data-i="2"]')
    pg.fill(F('pricing.callout'), '450'); pg.fill(F('pricing.perKm'), '18'); assert pg.inner_text('#live-total') != 'R0.00'; ok(f'{name}: total updates from the map distance ({pg.inner_text("#live-total")})')
    ctx.close()

with sync_playwright() as p:
    b = p.chromium.launch(executable_path=EXE, args=['--no-sandbox'])
    run(b, 'desktop', 1440, 900, False)
    run(b, 'phone', 390, 844, True)
    b.close()
print('\nconsole/page errors:', errors or 'none'); print(f'MAP E2E: {len(res)} checks passed'); sys.exit(1 if errors else 0)
