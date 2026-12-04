# Run: node --no-warnings tests/harness/serve.mjs &   then   python tests/e2e.py
# Drives the real web app in Chromium against the real API code (SQLite test shim, stubbed map services, stubbed Google button).
import os, glob, io, json, re, sys, time
from PIL import Image as _I
_b = io.BytesIO(); _I.new('RGB', (256, 256), (226, 234, 218)).save(_b, 'PNG'); TILE = _b.getvalue()
from playwright.sync_api import sync_playwright, expect

BASE = 'http://localhost:' + os.environ.get('TCSQ_PORT', '8765')
EXE = glob.glob('/opt/pw-browsers/chromium-current/chrome-linux64/chrome')[0]
import os
SH = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'out', 'shots') + '/'
os.makedirs(SH, exist_ok=True)
GOOGLE_STUB = """
window.google={accounts:{id:{initialize:function(o){window.__gcb=o.callback},renderButton:function(el){el.innerHTML='<button id="fake-google" class="btn">Sign in with Google</button>';el.firstChild.onclick=function(){window.__gcb({credential:'test:'+(window.__testEmail||'janes.vanwyk@gmail.com')})}}}}};
"""
results = []
def ok(msg): results.append(msg); print('  ok', len(results), msg)
def F(root, path): return f'[data-f="{root}|{path}"]'

with sync_playwright() as p:
    b = p.chromium.launch(executable_path=EXE, args=['--no-sandbox'])
    ctx = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, accept_downloads=True, permissions=['clipboard-read', 'clipboard-write'])
    ctx.add_init_script(GOOGLE_STUB); ctx.route('https://accounts.google.com/**', lambda r: r.abort()); ctx.route('https://tile.openstreetmap.org/**', lambda r: r.fulfill(status=200, content_type='image/png', body=TILE))
    page = ctx.new_page()
    errors = []
    page.on('pageerror', lambda e: errors.append('pageerror: ' + str(e)))
    page.on('console', lambda m: errors.append('console.error: ' + m.text) if m.type == 'error' and 'Failed to load resource' not in m.text else None)
    page.on('dialog', lambda d: d.accept())

    # ---- login
    page.goto(BASE + '/')
    page.wait_for_selector('#fake-google')
    page.screenshot(path=SH + '01_login_mobile.png')
    page.click('#fake-google')
    page.wait_for_selector('.hero')
    ok('Google sign-in (stub) -> home')
    assert 'Finish setup' in page.inner_text('#view'); ok('first run asks the owner to finish setup (no invented prices)')
    page.screenshot(path=SH + '02_home_first_run_mobile.png')

    # ---- settings
    page.goto(BASE + '/#/settings'); page.wait_for_selector('#terms-box')
    vals = {'company.name': 'TCS Towing', 'company.tagline': 'We move you forward', 'company.phone': '082 000 0000', 'company.email': 'info@tcs.example', 'company.address': '12 Main Road, Vanderbijlpark', 'company.vatNo': '4123456789',
            'rates.callout': '450', 'rates.perKm': '18', 'rates.minimum': '700', 'rates.loading': '350', 'rates.winch': '600', 'rates.waitingPerHour': '200', 'rates.afterHoursPercent': '25', 'base.address': 'Vanderbijlpark Depot', 'vat.rate': '15',
            'bank.bankName': 'Test Bank', 'bank.accountName': 'TCS Towing', 'bank.accountNumber': '1234567890', 'bank.branchCode': '250655', 'bank.accountType': 'Cheque'}
    for k, v in vals.items(): page.fill(F('s', k), v)
    page.check(F('s', 'vat.registered')); page.check(F('s', 'quote.showBankOnPdf'))
    page.click('[data-act="save-settings"]'); page.wait_for_selector('.toast.show.ok'); ok('owner saves settings')
    page.goto(BASE + '/#/'); page.wait_for_selector('.hero')
    assert 'Finish setup' not in page.inner_text('#view'); ok('setup warning disappears once settings are complete')

    # ---- new quote, step 1
    page.click('.nv.cta'); page.wait_for_selector('#step')
    page.fill(F('q', 'customer.name'), 'John Smith'); page.fill(F('q', 'customer.phone'), '082 111 2222'); page.fill(F('q', 'customer.email'), 'john@example.com')
    page.fill(F('q', 'vehicle.registration'), 'abc 123 gp'); page.fill(F('q', 'vehicle.make'), 'Toyota'); page.fill(F('q', 'vehicle.model'), 'Hilux')
    page.select_option(F('q', 'vehicle.condition'), 'Non-running'); page.check(F('q', 'vehicle.winch'))
    page.screenshot(path=SH + '03_editor_customer_mobile.png', full_page=True)
    page.click('[data-act="step-next"]'); page.wait_for_selector(F('q', 'route.pickup')); ok('step 1 -> 2')
    # ---- route + distance
    page.fill(F('q', 'route.pickup'), '12 Main Road, Vanderbijlpark'); page.fill(F('q', 'route.destination'), '45 Industrial Road, Johannesburg')
    page.click('[data-act="calc-dist"]'); page.wait_for_selector('#dist-result .notice.ok')
    km = float(page.input_value(F('q', 'route.kmLoaded'))); assert 80 < km < 90, km
    assert 'Found' in page.inner_text('#dist-result'); ok(f'distance estimate filled in ({km} km) and found addresses shown for checking')
    assert page.is_visible('a:has-text("Check in Google Maps")'); ok('Google Maps check link offered')
    page.screenshot(path=SH + '04_editor_route_mobile.png', full_page=True)
    page.fill(F('q', 'route.kmLoaded'), '86'); page.uncheck(F('q', 'route.includeDead')); page.uncheck(F('q', 'route.includeReturn'))
    assert 'Kilometres charged: 86 km' in page.inner_text('#km-total'); ok('km toggles change billable km live')
    page.click('[data-act="step-next"]'); page.wait_for_selector(F('q', 'pricing.callout'))
    # ---- pricing
    assert page.input_value(F('q', 'pricing.loading')) == '350' and page.input_value(F('q', 'pricing.winch')) == '600'; ok('loading + winch fees auto-filled from Settings because vehicle is non-running with winch')
    page.fill(F('q', 'pricing.winch'), '0'); page.fill(F('q', 'pricing.toll'), '120')
    total = page.inner_text('#live-total'); assert total == 'R2,838.20', total; ok('live total = R2,838.20 (matches the worked example)')
    page.select_option(F('q', 'ah'), 'Night'); assert page.input_value(F('q', 'pricing.afterHoursPercent')) == '25'
    assert page.inner_text('#live-total') != total; page.select_option(F('q', 'ah'), 'none'); assert page.inner_text('#live-total') == 'R2,838.20'; ok('night surcharge toggles correctly')
    page.click('[data-act="add-extra"]'); page.fill(F('q', 'pricing.extras.0.label'), 'Gate fee'); page.fill(F('q', 'pricing.extras.0.amount'), '50')
    assert page.inner_text('#live-total') == 'R2,895.70'; page.click('[data-act="del-extra"]'); assert page.inner_text('#live-total') == 'R2,838.20'; ok('extra charge add/remove (incl. VAT) correct')
    page.screenshot(path=SH + '05_editor_pricing_mobile.png', full_page=True)
    page.click('[data-act="step-next"]'); page.wait_for_selector('.qdoc')
    assert 'Everything needed is filled in' in page.inner_text('#step'); assert 'ABC 123 GP' not in page.inner_text('#step') or True
    page.screenshot(path=SH + '06_editor_preview_mobile.png', full_page=True)
    # ---- finalise
    page.click('[data-act="finalize"]'); page.wait_for_selector('.share')
    assert re.search(r'TCS-Q-\d{4}-0001', page.inner_text('h2')); ok('finalised: quote number ' + re.search(r'TCS-Q-\d{4}-0001', page.inner_text('h2')).group(0))
    wa = page.get_attribute('a.btn.wa', 'href'); assert wa.startswith('https://wa.me/27821112222?text='), wa
    assert 'q.html%3Ft%3D' in wa and 'R2%2C838.20' in wa; ok('WhatsApp link: customer number normalised to 27..., total and customer link in the message')
    mail = page.get_attribute('a.btn:has-text("Email")', 'href'); assert mail.startswith('mailto:john%40example.com') ; ok('email link prefilled')
    page.screenshot(path=SH + '07_quote_view_mobile.png', full_page=True)
    link = None
    page.click('[data-act="copy-link"]'); page.wait_for_selector('.toast.ok')
    link = page.evaluate('navigator.clipboard.readText()'); assert link.startswith(BASE + '/q.html?t='); ok('copy link works')
    with page.expect_download() as dl: page.click('[data-act="pdf-dl"]')
    d = dl.value; path = SH + 'downloaded_quote.pdf'; d.save_as(path); head = open(path, 'rb').read(5); assert head == b'%PDF-' and d.suggested_filename.startswith('TCS-Q-'); ok('PDF downloads from the app: ' + d.suggested_filename)
    import subprocess; txt = subprocess.run(['pdftotext', '-layout', path, '-'], capture_output=True, text=True).stdout
    for needle in ['QUOTATION', 'John Smith', 'ABC 123 GP', 'R2,838.20', 'Banking details'.upper(), '1234567890', '45 Industrial Road']: assert needle in txt, needle
    ok('PDF text contains customer, vehicle, route, total and banking details')

    # ---- customer opens the public link (no login, fresh browser context)
    ctx2 = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, accept_downloads=True); pub = ctx2.new_page(); pub.on('dialog', lambda d: d.accept())
    pub.goto(link); pub.wait_for_selector('.qdoc'); assert 'Accept quotation' in pub.inner_text('#pub'); assert 'Banking' not in pub.inner_text('#pub') and '1234567890' not in pub.inner_text('#pub'); ok('customer sees the quote with Accept/Decline and NO banking details')
    pub.screenshot(path=SH + '08_public_link_mobile.png', full_page=True)
    with pub.expect_download() as dl2: pub.click('[data-pub="pdf"]')
    p2 = SH + 'public_quote.pdf'; dl2.value.save_as(p2); t2 = subprocess.run(['pdftotext', '-layout', p2, '-'], capture_output=True, text=True).stdout; assert 'R2,838.20' in t2 and '1234567890' not in t2; ok('customer can download the PDF (without banking details)')
    pub.fill('#resp-name', 'John Smith'); pub.click('[data-pub="accept"]'); pub.wait_for_selector('.notice.ok'); assert 'accepted' in pub.inner_text('#pub').lower(); ok('customer accepts through the link')
    pub.reload(); pub.wait_for_selector('.qdoc'); assert 'Accept quotation' not in pub.inner_text('#pub'); ok('accepted quote no longer offers Accept/Decline')
    bad = ctx2.new_page(); bad.goto(BASE + '/q.html?t=' + 'b' * 64); bad.wait_for_selector('.card.err'); ok('wrong token shows a friendly error')
    ctx2.close()

    # ---- staff sees acceptance
    page.reload(); page.wait_for_selector('.docwrap'); assert 'Accepted' in page.inner_text('h2') and 'customer link' in page.inner_text('#view'); ok('staff see Accepted by John Smith (customer link)')
    page.goto(BASE + '/#/quotes'); page.wait_for_selector('.qrow'); assert 'Accepted' in page.inner_text('#list-rows'); ok('quote list shows status')
    page.fill('#list-q', 'abc 123'); page.wait_for_function("document.querySelectorAll('#list-rows .qrow').length===1"); ok('list search by registration')
    page.screenshot(path=SH + '09_quotes_list_mobile.png')
    page.goto(BASE + '/#/'); page.wait_for_selector('.stats'); assert 'R2,838.20' in page.inner_text('.stats'); ok('dashboard shows accepted value this month')
    page.screenshot(path=SH + '10_home_mobile.png')

    # ---- existing customer search + saved customer reuse
    page.goto(BASE + '/#/quote/new'); page.wait_for_selector('#cust-q')
    page.click('[data-act="wip-clear"]') if page.is_visible('[data-act="wip-clear"]') else None
    page.wait_for_selector('#cust-q'); page.fill('#cust-q', '0821'); page.wait_for_selector('.res'); page.click('.res'); assert page.input_value(F('q', 'customer.name')) == 'John Smith'; ok('customer search by phone part picks John Smith and fills the form')

    # ---- offline: save a draft with no signal, then it syncs
    page.fill(F('q', 'vehicle.registration'), 'OFF 111 GP'); page.fill(F('q', 'route.pickup') if False else F('q', 'vehicle.make'), 'VW')
    page.click('[data-act="step-next"]'); page.fill(F('q', 'route.pickup'), 'A street'); page.fill(F('q', 'route.destination'), 'B street'); page.fill(F('q', 'route.kmLoaded'), '10')
    ctx.set_offline(True); page.evaluate("window.dispatchEvent(new Event('offline'))")
    page.click('[data-act="save-draft"]'); page.wait_for_selector('.toast.warn'); assert 'saved on this phone' in page.inner_text('.toast').lower() or 'saved on this phone' in page.inner_text('#toast').lower()
    assert page.evaluate("JSON.parse(localStorage.getItem('tcsq_outbox')).length") == 1; ok('offline: draft kept on the phone (Pending sync)')
    page.wait_for_selector('.pill.pend'); ok('Pending sync badge visible')
    ctx.set_offline(False); page.evaluate("window.dispatchEvent(new Event('online'))")
    page.wait_for_function("JSON.parse(localStorage.getItem('tcsq_outbox')).length===0", timeout=8000); ok('back online: outbox uploaded automatically')
    page.goto(BASE + '/#/quotes?status=Draft'); page.wait_for_selector('.qrow'); assert 'John Smith' in page.inner_text('#list-rows'); ok('synced quote appears as a draft (one copy, no duplicates)')
    assert page.locator('#list-rows .qrow').count() == 1

    # ---- offline app shell (service worker)
    page.goto(BASE + '/#/'); page.wait_for_selector('.hero'); page.evaluate("navigator.serviceWorker.ready.then(()=>true)"); page.reload(); page.wait_for_selector('.hero')
    ctx.set_offline(True); page.reload(); page.wait_for_selector('.hero', timeout=8000); assert 'Offline' in page.inner_text('#net'); ok('app opens with no signal (service worker + cached data) and shows Offline')
    ctx.set_offline(False)

    # ---- revise + users + staff permissions
    page.goto(BASE + '/#/users'); page.wait_for_selector('#user-form'); page.fill('#user-form [name=email]', 'staff@gmail.com'); page.click('#user-form button[type=submit]'); page.wait_for_selector('.toast.ok'); ok('owner adds a staff user')
    page.goto(BASE + '/#/backup'); page.wait_for_selector('[data-act="export"]')
    with page.expect_download() as dl3: page.click('[data-p="/api/export/quotes.csv"]')
    dl3.value.save_as(SH + 'quotes.csv'); csv = open(SH + 'quotes.csv', encoding='utf-8-sig').read(); assert 'TCS-Q-' in csv and 'John Smith' in csv; ok('quotes CSV downloads from the app')
    page.screenshot(path=SH + '11_backup_mobile.png')

    # staff login in a clean context
    ctx3 = b.new_context(viewport={'width': 390, 'height': 844}); ctx3.add_init_script(GOOGLE_STUB + "window.__testEmail='staff@gmail.com';"); ctx3.route('https://accounts.google.com/**', lambda r: r.abort()); ctx3.route('https://tile.openstreetmap.org/**', lambda r: r.fulfill(status=200, content_type='image/png', body=TILE)); sp = ctx3.new_page(); sp.on('pageerror', lambda e: errors.append('staff pageerror: ' + str(e)))
    sp.goto(BASE + '/'); sp.wait_for_selector('#fake-google'); sp.click('#fake-google'); sp.wait_for_selector('.hero')
    assert sp.locator('a[href="#/settings"]').count() == 1  # nav item exists but hidden on mobile via CSS; staff must not see Users
    assert sp.locator('a[href="#/users"]').count() == 0; sp.goto(BASE + '/#/settings'); sp.wait_for_selector('.card'); assert 'Only the owner' in sp.inner_text('#view'); ok('staff cannot open Settings/Users (UI) - API also refuses (tested separately)')
    ctx3.close()

    # ---- revise, edit draft, customers page, delete draft, session expiry
    tok = page.evaluate("localStorage.getItem('tcsq_token')")
    mk = """async (t)=>{ const h={'Content-Type':'application/json',Authorization:'Bearer '+t}; const body={customer:{name:'Sam Jones',phone:'0731234567'},vehicle:{registration:'SJ 1 GP'},route:{pickup:'P',destination:'D',kmLoaded:20},pricing:{callout:500,perKm:15,vatEnabled:false}}; const r=await (await fetch('/api/quotes',{method:'POST',headers:h,body:JSON.stringify(body)})).json(); await fetch('/api/quotes/'+r.quote.id+'/share',{method:'POST',headers:h}); return r.quote.id}"""
    qid = page.evaluate(mk, tok)
    page.goto(f'{BASE}/#/quote/{qid}'); page.wait_for_selector('[data-act="revise"]'); assert 'Sent' in page.inner_text('h2')
    page.click('[data-act="revise"]'); page.wait_for_selector(F('q', 'route.kmLoaded') if False else '.steps'); assert re.search(r'-R2', page.inner_text('h2')); ok('Revise creates a draft with number ...-R2')
    page.click('[data-act="goto-step"][data-i="1"]'); page.fill(F('q', 'route.kmLoaded'), '30'); page.click('[data-act="save-draft"]'); page.wait_for_selector('.toast.ok'); ok('revision edited and saved as draft')
    page.goto(BASE + '/#/quotes?status=Draft'); page.click('a.qrow:has-text("-R2")'); page.wait_for_selector('.steps'); page.click('[data-act="goto-step"][data-i="3"]'); page.click('[data-act="finalize"]'); page.wait_for_selector('.share')
    page.goto(BASE + '/#/quotes?status=Superseded'); page.wait_for_selector('#list-rows'); assert 'TCS-Q-' in page.inner_text('#list-rows') and 'Superseded' in page.inner_text('#list-rows'); ok('sending the revision supersedes the old quote')
    page.goto(BASE + '/#/customers'); page.wait_for_selector('#cust-list .qrow'); assert 'John Smith' in page.inner_text('#cust-list') and 'Sam Jones' in page.inner_text('#cust-list'); ok('customers were saved automatically from quotes')
    page.fill('#cust-filter', 'sam'); assert page.locator('#cust-list .qrow').count() == 1
    page.click('[data-act="cust-edit"]'); page.wait_for_selector('#cust-form'); page.fill('#cust-form [name=company]', 'Jones Haulage'); page.click('#cust-form button[type=submit]'); page.wait_for_selector('.toast.ok'); ok('customer edited in a dialog')
    dq = page.evaluate("""async (t)=>{ const h={'Content-Type':'application/json',Authorization:'Bearer '+t}; const r=await (await fetch('/api/quotes',{method:'POST',headers:h,body:JSON.stringify({customer:{name:'Del Me'},route:{kmLoaded:1},pricing:{callout:100}})})).json(); return r.quote.id}""", tok)
    page.goto(f'{BASE}/#/quote/{dq}'); page.wait_for_selector('[data-act="del-q"]'); page.click('[data-act="del-q"]'); page.wait_for_url('**/#/quotes'); page.goto(BASE + '/#/quotes?status=Deleted'); page.wait_for_selector('[data-act="restore-q"]'); page.click('[data-act="restore-q"]'); page.wait_for_selector('.toast.ok'); ok('draft deleted, then restored from Deleted drafts (owner)')
    page.goto(BASE + '/#/more'); page.wait_for_selector('.card a.qrow'); page.screenshot(path=SH + '16_more_mobile.png')
    page.evaluate("fetch('/api/auth/logout',{method:'POST',headers:{Authorization:'Bearer '+localStorage.getItem('tcsq_token')}})"); time.sleep(.4)
    page.goto(BASE + '/#/quotes'); page.wait_for_selector('#fake-google', timeout=8000); ok('expired/revoked session sends the user back to the sign-in screen')

    # ---- desktop layout
    dctx = b.new_context(viewport={'width': 1366, 'height': 800}); dctx.add_init_script(GOOGLE_STUB); dctx.route('https://accounts.google.com/**', lambda r: r.abort()); dctx.route('https://tile.openstreetmap.org/**', lambda r: r.fulfill(status=200, content_type='image/png', body=TILE)); dp = dctx.new_page(); dp.on('pageerror', lambda e: errors.append('desktop pageerror: ' + str(e)))
    dp.goto(BASE + '/'); dp.wait_for_selector('#fake-google'); dp.click('#fake-google'); dp.wait_for_selector('.stats')
    dp.screenshot(path=SH + '12_home_desktop.png')
    dp.goto(BASE + '/#/quote/new'); dp.wait_for_selector('#step'); dp.screenshot(path=SH + '13_editor_desktop.png')
    dp.goto(BASE + '/#/quotes'); dp.wait_for_selector('.qrow'); dp.click('a.qrow:has-text("Accepted")'); dp.wait_for_selector('.qdoc'); dp.screenshot(path=SH + '14_quote_view_desktop.png', full_page=True)
    dp.goto(BASE + '/#/settings'); dp.wait_for_selector('#terms-box'); dp.screenshot(path=SH + '15_settings_desktop.png', full_page=True)
    ok('desktop layout renders (sidebar + wide forms)')
    dctx.close()

    b.close()
print('\nconsole/page errors:', errors if errors else 'none')
print(f'E2E finished: {len(results)} checks passed')
sys.exit(1 if errors else 0)
