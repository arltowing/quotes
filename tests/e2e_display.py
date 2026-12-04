import os,glob
from playwright.sync_api import sync_playwright
BASE='http://localhost:'+os.environ.get('TCSQ_PORT','8899')
EXE=glob.glob('/opt/pw-browsers/chromium-current/chrome-linux64/chrome')[0]
G="""window.google={accounts:{id:{initialize:function(o){window.__gcb=o.callback},renderButton:function(el){el.innerHTML='<button id="fake-google">Sign in with Google</button>';el.firstChild.onclick=function(){window.__gcb({credential:'test:janes.vanwyk@gmail.com'})}}}}};"""
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=EXE,args=['--no-sandbox']);ctx=b.new_context(viewport={'width':1440,'height':900});ctx.add_init_script(G);ctx.route('https://accounts.google.com/**',lambda r:r.abort());pg=ctx.new_page();errs=[];pg.on('pageerror',lambda e:errs.append(str(e)))
 pg.goto(BASE);pg.wait_for_selector('#fake-google');pg.click('#fake-google');pg.wait_for_selector('.hero')
 pg.goto(BASE+'/#/settings');pg.wait_for_selector('[data-f="s|bank.bankName"]');pg.fill('[data-f="s|bank.bankName"]','Example Bank');pg.fill('[data-f="s|bank.accountNumber"]','1234567890');pg.fill('[data-f="s|bank.paymentReference"]','QUOTE-REF');pg.check('[data-f="s|quote.showBankOnPdf"]');pg.click('[data-act="save-settings"]');pg.wait_for_selector('.toast.show.ok');print('PASS banking settings saved')
 pg.goto(BASE+'/#/quote/new');pg.wait_for_selector('[data-display="simple"]');assert pg.is_checked('[data-display="simple"]');print('PASS Simple default')
 pg.fill('[data-f="q|customer.name"]','Test Customer');pg.fill('[data-f="q|pricing.callout"]','450');pg.fill('[data-f="q|pricing.perKm"]','18');pg.fill('[data-f="q|route.kmLoaded"]','86');pg.wait_for_timeout(150)
 assert 'Vehicle Recovery & Transport Service' in pg.inner_text('#pv');assert 'Distance charge' not in pg.inner_text('#pv');print('PASS simple preview hides rate')
 pg.check('[data-display="detailed"]');assert 'Distance charge' in pg.inner_text('#pv');print('PASS detailed preview')
 pg.check('[data-display="custom"]');pg.uncheck('[data-charge="distance"]');assert 'Distance charge' not in pg.inner_text('#pv');assert 'Other transport services' in pg.inner_text('#pv');print('PASS custom toggles and reconciles')
 pg.screenshot(path='/mnt/data/TCS_Quote_REV5_preview.png')
 assert not errs,errs
 b.close()
