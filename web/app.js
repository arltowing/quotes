/* TCS Quote - staff app (mobile + desktop). No build step: plain JavaScript. */
(function () {
  'use strict';
  var T = window.TCS, U = T.util, C = T.calc, E = U.esc, CFG = window.TCSQ_CONFIG || {};
  var $ = function (s, r) { return (r || document).querySelector(s); };

  // ------------------------------------------------------------------ state + storage
  function load(k, d) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }
  function save(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage full */ } }
  var S = { token: localStorage.getItem('tcsq_token') || '', user: load('tcsq_user', null), settings: null, customers: [], outbox: load('tcsq_outbox', []), stale: false };
  var Q = null;      // quote being edited
  var STG = null;    // settings being edited
  var VIEWQ = null;  // quote being viewed
  var ROOTS = { q: function () { return Q; }, s: function () { return STG; } };
  var DEFAULT_SETTINGS = { company: { name: 'TCS Towing', tagline: '', phone: '', phone2: '', email: '', address: '', website: '', regNo: '', vatNo: '', logo: '' }, base: { address: '' }, rates: { callout: 0, perKm: 0, minimum: 0, loading: 0, winch: 0, waitingPerHour: 0, afterHoursPercent: 0, includeDead: true, includeReturn: true }, vat: { registered: false, rate: 15 }, quote: { prefix: 'TCS-Q', validityDays: 7, terms: [], footer: '', showBankOnPdf: false, displayMode: 'simple' }, bank: {}, fleet: ['Flatbed'] };

  function get(o, p) { return p.split('.').reduce(function (a, k) { return a == null ? '' : a[k]; }, o); }
  function set(o, p, v) { var ks = p.split('.'), last = ks.pop(); var t = ks.reduce(function (a, k) { if (a[k] == null) a[k] = {}; return a[k]; }, o); t[last] = v; }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  // ------------------------------------------------------------------ api
  function apiBase() { return CFG.apiBase || ''; }
  function endSession() { S.token = ''; S.user = null; localStorage.removeItem('tcsq_token'); localStorage.removeItem('tcsq_user'); }
  async function api(method, path, body) {
    var headers = {};
    if (S.token) headers.Authorization = 'Bearer ' + S.token;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    var res;
    try { res = await fetch(apiBase() + path, { method: method, headers: headers, body: body !== undefined ? JSON.stringify(body) : undefined }); }
    catch (e) { var ne = new Error('No connection to the server.'); ne.network = true; throw ne; }
    var text = await res.text(), data;
    try { data = JSON.parse(text); } catch (e) { data = { error: 'Unexpected answer from the server.' }; }
    if (res.status === 401 && S.token) { endSession(); location.hash = '#/login'; var ae = new Error('Your session expired. Please sign in again.'); ae.auth = true; throw ae; }
    if (!res.ok) { var er = new Error(data.error || 'Request failed'); er.status = res.status; throw er; }
    return data;
  }
  async function apiBlob(path) {
    var res;
    try { res = await fetch(apiBase() + path, { headers: { Authorization: 'Bearer ' + S.token } }); } catch (e) { throw new Error('No connection to the server.'); }
    if (!res.ok) throw new Error('Download failed');
    return res.blob();
  }
  async function cached(key, path) {
    try { var d = await api('GET', path); save('tcsq_c_' + key, d); S.stale = false; return d; }
    catch (e) { if (e.network) { var c = load('tcsq_c_' + key, null); if (c) { S.stale = true; return c; } } throw e; }
  }

  // ------------------------------------------------------------------ ui helpers
  function toast(msg, kind) {
    var t = $('#toast'); t.className = 'toast show ' + (kind || ''); t.textContent = msg;
    clearTimeout(toast.t); toast.t = setTimeout(function () { t.className = 'toast'; }, 4200);
  }
  function modal(html) { var m = $('#modal'); m.innerHTML = html ? '<div class="modal-back" data-act="close-modal"><div class="modal" onclick="event.stopPropagation()">' + html + '</div></div>' : ''; }
  function busy(btn, on) { if (!btn) return; btn.disabled = !!on; btn.classList.toggle('loading', !!on); }
  var STATUS_CLASS = { Draft: 'b-grey', Sent: 'b-blue', Accepted: 'b-green', Declined: 'b-red', Expired: 'b-amber', Cancelled: 'b-dark', Superseded: 'b-grey' };
  function badge(s) { return '<span class="badge ' + (STATUS_CLASS[s] || 'b-grey') + '">' + E(s) + '</span>'; }
  function isOwner() { return S.user && S.user.role === 'owner'; }
  function st() { return S.settings || DEFAULT_SETTINGS; }

  // ------------------------------------------------------------------ shell
  var NAV = [
    ['#/', 'Home', '&#8962;', ''], ['#/quotes', 'Quotes', '&#9776;', ''], ['#/quote/new', 'New quote', '+', 'cta'], ['#/customers', 'Customers', '&#9786;', ''],
    ['#/more', 'More', '&#8943;', 'm-only'], ['#/settings', 'Settings', '&#9881;', 'd-only'], ['#/users', 'Users', '&#9823;', 'd-only owner'], ['#/backup', 'Backup & export', '&#8681;', 'd-only owner'], ['#/about', 'About', 'i', 'd-only']
  ];
  function isWide() { return !!(window.matchMedia && window.matchMedia('(min-width:1100px)').matches); }
  function shell() {
    var co = st().company || {};
    var brand = co.logo ? '<img alt="' + E(co.name || 'TCS Towing') + '" src="' + E(co.logo) + '">' : '<div class="hn"><b>TCS</b> TOWING</div>';
    var h = '<div class="shell"><header class="hdr"><div class="hb">' + brand + '<small>' + E(co.tagline || 'Quotes') + '</small></div><div class="hr"><span class="clk" id="clk"></span><span class="usr"><i id="uinit"></i><span id="uname"></span></span><div id="net" class="net"></div></div></header><aside class="side"><nav>';
    NAV.forEach(function (n) { if (/owner/.test(n[3]) && !isOwner()) return; h += '<a href="' + n[0] + '" class="nv ' + n[3] + '" data-nav="' + n[0] + '"><i>' + n[2] + '</i><span>' + n[1] + '</span></a>'; });
    h += '</nav><button class="side-out" data-act="logout">Sign out</button></aside><main><div id="view"></div></main><footer class="stat-bar"><span>TCS Towing Quotes &middot; Version 1.0</span><span id="fstat"></span><span class="sp" id="fuser"></span></footer></div>';
    $('#app').innerHTML = h;
    paintNet(); paintClock();
  }
  function paintBrand() {
    var hb = $('.hb'); if (!hb) return; var co = st().company || {};
    hb.innerHTML = (co.logo ? '<img alt="' + E(co.name || 'TCS Towing') + '" src="' + E(co.logo) + '">' : '<div class="hn"><b>TCS</b> TOWING</div>') + '<small>' + E(co.tagline || 'Quotes') + '</small>';
  }
  function paintClock() {
    var c = $('#clk'); if (!c) return;
    try { c.textContent = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Johannesburg', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date()); } catch (e) { c.textContent = ''; }
    var em = (S.user && S.user.email) || '', un = $('#uname'), ui = $('#uinit'), fu = $('#fuser');
    if (un) un.textContent = em; if (ui) ui.textContent = (em.charAt(0) || '?').toUpperCase(); if (fu) fu.textContent = em ? 'Signed in: ' + em + ' (' + (S.user.role || '') + ')' : '';
  }
  setInterval(paintClock, 30000);
  function paintNet() {
    var n = $('#net'), p = S.outbox.length, on = navigator.onLine;
    if (n) n.innerHTML = (on ? '' : '<span class="pill off">Offline</span>') + (p ? '<a class="pill pend" href="#/">Pending sync: ' + p + '</a>' : '');
    var f = $('#fstat'); if (f) f.innerHTML = '<span class="dot' + (on ? '' : ' off') + '"></span>' + (on ? 'Online' : 'Offline - drafts are kept on this device') + (p ? ' &middot; Pending sync: ' + p : '');
  }
  function markNav() {
    var h = location.hash || '#/';
    document.querySelectorAll('[data-nav]').forEach(function (a) {
      var t = a.getAttribute('data-nav');
      var on = t === '#/' ? (h === '#/' || h === '') : (t === '#/quotes' ? (/^#\/quotes/.test(h) || (/^#\/quote\//.test(h) && !/^#\/quote\/new/.test(h))) : h.indexOf(t) === 0);
      if (t === '#/more') on = /^#\/(more|users|backup|about)/.test(h) || (h.indexOf('#/settings') === 0);
      a.classList.toggle('on', !!on);
    });
  }

  // ------------------------------------------------------------------ router
  var routing = 0;
  async function route() {
    var h = location.hash || '#/';
    if (!S.token) { if (h !== '#/login') { location.hash = '#/login'; return; } return loginView(); }
    if (h === '#/login') { location.hash = '#/'; return; }
    if (!$('#view')) shell();
    markNav();
    var id = ++routing, v = $('#view');
    v.innerHTML = '<div class="card center muted">Loading...</div>';
    try {
      if (!S.settings) { S.settings = await cached('settings', '/api/settings'); paintBrand(); }
      var parts = h.replace(/^#\//, '').split('?')[0].split('/'), qs = new URLSearchParams(h.split('?')[1] || '');
      var html;
      if (parts[0] === '') html = await homeView();
      else if (parts[0] === 'quotes') html = await listView(qs);
      else if (parts[0] === 'quote' && parts[1] === 'new') html = await editorView(null);
      else if (parts[0] === 'quote' && parts[2] === 'edit') html = await editorView(parts[1]);
      else if (parts[0] === 'quote') html = await quoteView(parts[1], qs);
      else if (parts[0] === 'customers') html = await customersView();
      else if (parts[0] === 'settings') html = await settingsView();
      else if (parts[0] === 'users') html = await usersView();
      else if (parts[0] === 'backup') html = await backupView();
      else if (parts[0] === 'more') html = moreView();
      else if (parts[0] === 'about') html = aboutView();
      else html = '<div class="card">Page not found. <a href="#/">Home</a></div>';
      if (id !== routing) return;
      v.innerHTML = html;
      afterRender(parts[0]);
    } catch (e) {
      if (id !== routing || e.auth) return;
      v.innerHTML = '<div class="card err"><b>' + E(e.network ? 'No connection' : 'Something went wrong') + '</b><p>' + E(e.message) + '</p><button class="btn" data-act="retry">Try again</button></div>';
    }
    window.scrollTo(0, 0);
  }
  function afterRender() { var v = $('#view'); if (v) v.classList.toggle('wide', !!(Q && /^#\/quote\/(new|[^/]+\/edit)/.test(location.hash || '') && isWide())); updateTotals(); drawMap(); updatePreview(); }

  // ------------------------------------------------------------------ login
  function loginView() {
    $('#app').innerHTML = '<div class="login"><div class="login-card"><div class="login-brand"><b>TCS</b> TOWING</div><h1>Quotes</h1><p class="muted">Sign in with your Google account to create and send towing quotes.</p><div id="gbtn"></div><div id="login-msg" class="login-msg"></div>' +
      (CFG.apiBase ? '' : '<div class="notice err">This app is not connected to the server yet. Open config.js and set apiBase (see the deployment guide).</div>') + '<p class="small muted">Only people added by the owner can sign in.</p></div></div>';
    var tries = 0;
    (function init() {
      if (window.google && window.google.accounts && window.google.accounts.id && CFG.googleClientId) {
        google.accounts.id.initialize({ client_id: CFG.googleClientId, callback: onGoogle, auto_select: false, cancel_on_tap_outside: true });
        google.accounts.id.renderButton($('#gbtn'), { theme: 'outline', size: 'large', shape: 'pill', text: 'signin_with', width: 280 });
      } else if (tries++ < 80) setTimeout(init, 150);
      else $('#login-msg').textContent = 'Google sign-in could not load. Check your internet connection and reload.';
    })();
  }
  async function onGoogle(resp) {
    var m = $('#login-msg'); m.textContent = 'Checking your account...'; m.className = 'login-msg';
    try {
      var r = await api('POST', '/api/auth/google', { credential: resp.credential });
      S.token = r.sessionToken; S.user = r.user; S.settings = null; localStorage.setItem('tcsq_token', S.token); save('tcsq_user', S.user);
      location.hash = '#/'; shell(); route(); flush();
    } catch (e) { m.textContent = e.message; m.className = 'login-msg bad'; }
  }

  // ------------------------------------------------------------------ home
  function setupMissing() {
    var s = st(), out = [];
    if (!s.company.phone) out.push('company phone number');
    if (!s.base.address) out.push('base address');
    if (!(Number(s.rates.perKm) > 0)) out.push('rate per km');
    if (!(Number(s.rates.callout) > 0)) out.push('call-out fee');
    return out;
  }
  function qrow(q) {
    var c = q.customer || {}, v = q.vehicle || {};
    return '<a class="qrow" href="#/quote/' + E(q.id) + (q.status === 'Draft' ? '/edit' : '') + '"><div><b>' + E(q.quoteNo) + '</b> ' + badge(q.status) + '<div class="muted">' + E(c.name || '') + (v.registration ? ' &middot; ' + E(v.registration) : '') + '</div></div><div class="r"><b>' + E(U.money(q.total)) + '</b><div class="muted">' + E(U.fmtDate(q.issueDate || q.createdAt)) + '</div></div></a>';
  }
  async function homeView() {
    var res = await Promise.all([cached('stats', '/api/stats'), cached('quotes_recent', '/api/quotes?limit=8')]);
    var s = res[0], recent = res[1];
    refreshCustomers();
    var miss = setupMissing(), h = '';
    if (S.stale) h += '<div class="notice warn">Offline - showing the last information saved on this device.</div>';
    h += '<div class="hero"><div><h2>Quotes</h2><p class="muted">Create a quote anywhere and send it straight to the customer.</p></div><a class="btn big" href="#/quote/new">+ New quote</a></div>';
    if (miss.length) h += '<div class="notice warn"><b>Finish setup.</b> Still missing: ' + E(miss.join(', ')) + '. ' + (isOwner() ? '<a href="#/settings">Open Settings</a>' : 'Ask the owner to complete Settings.') + '</div>';
    if (S.outbox.length) {
      h += '<div class="card"><h3>Pending sync (' + S.outbox.length + ')</h3><p class="muted">These quotes are saved on this device and will upload when you are online.</p>';
      S.outbox.forEach(function (o, i) { h += '<div class="qrow"><div><b>' + E((o.payload.customer || {}).name || 'Quote') + '</b>' + (o.error ? '<div class="bad">' + E(o.error) + '</div>' : '<div class="muted">Waiting to upload</div>') + '</div>' + (o.error ? '<button class="btn small ghost" data-act="outbox-drop" data-i="' + i + '">Discard</button>' : '') + '</div>'; });
      h += '<button class="btn" data-act="sync-now">Sync now</button></div>';
    }
    var c = s.counts || {};
    h += '<div class="stats"><div class="stat"><span>Open quotes</span><b>' + (c.Sent || 0) + '</b><small>' + E(U.money(s.openValue)) + '</small></div>' +
      '<div class="stat"><span>Sent this month</span><b>' + (s.monthSentCount || 0) + '</b><small>' + E(U.money(s.monthSentValue)) + '</small></div>' +
      '<div class="stat ok"><span>Accepted this month</span><b>' + (s.monthAcceptedCount || 0) + '</b><small>' + E(U.money(s.monthAcceptedValue)) + '</small></div>' +
      '<a class="stat" href="#/quotes?status=Draft"><span>Drafts</span><b>' + (c.Draft || 0) + '</b><small>not sent yet</small></a></div>';
    h += '<div class="card"><div class="row-h"><h3>Recent quotes</h3><a href="#/quotes">See all</a></div>' + (recent.length ? recent.map(qrow).join('') : '<p class="muted">No quotes yet. Tap <b>New quote</b> to create the first one.</p>') + '</div>';
    return h;
  }

  // ------------------------------------------------------------------ quote list
  async function listView(qs) {
    var status = qs.get('status') || '', q = qs.get('q') || '', customerId = qs.get('customer') || '';
    var path = '/api/quotes?limit=300' + (status === 'Deleted' ? '&deleted=1' : (status ? '&status=' + encodeURIComponent(status) : '')) + (q ? '&q=' + encodeURIComponent(q) : '') + (customerId ? '&customerId=' + encodeURIComponent(customerId) : '');
    var rows = await cached('quotes_' + status + '_' + q + '_' + customerId, path);
    var chips = ['', 'Draft', 'Sent', 'Accepted', 'Declined', 'Expired', 'Cancelled'].concat(isOwner() ? ['Deleted'] : []);
    var h = '<div class="row-h"><h2>Quotes</h2><a class="btn" href="#/quote/new">+ New quote</a></div>';
    if (S.stale) h += '<div class="notice warn">Offline - showing the last list saved on this device.</div>';
    h += '<div class="card"><input id="list-q" class="search" type="search" placeholder="Search quote no, customer, phone or registration" value="' + E(q) + '" data-status="' + E(status) + '" data-customer="' + E(customerId) + '"><div class="chips">' +
      chips.map(function (s) { return '<a class="chip' + (s === status ? ' on' : '') + '" href="#/quotes?status=' + encodeURIComponent(s) + (q ? '&q=' + encodeURIComponent(q) : '') + '">' + (s || 'All') + '</a>'; }).join('') + '</div>';
    if (customerId) h += '<div class="notice">Showing quotes for one customer. <a href="#/quotes">Show all</a></div>';
    h += '<div id="list-rows">' + (rows.length ? rows.map(function (r) { return status === 'Deleted' ? '<div class="qrow"><div><b>' + E(r.quoteNo) + '</b><div class="muted">' + E((r.customer || {}).name || '') + '</div></div><button class="btn small" data-act="restore-q" data-id="' + E(r.id) + '">Restore</button></div>' : qrow(r); }).join('') : '<p class="muted center">No quotes found.</p>') + '</div></div>';
    return h;
  }

  // ------------------------------------------------------------------ editor (4 steps)
  var STEPS = ['Customer & vehicle', 'Route', 'Pricing', 'Preview & send'];
  var VEHICLE_TYPES = ['Car / hatchback', 'Sedan', 'SUV / bakkie', 'Van / light commercial', 'Truck', 'Bus', 'Motorcycle', 'Tractor / implement', 'Machinery', 'Other'];
  var CONDITIONS = ['Running', 'Non-running', 'Accident damaged'];
  var AH_MODES = ['Night', 'Weekend', 'Public holiday'];

  function newDraft() {
    var s = st();
    return {
      id: null, clientRef: U.uuid(), step: 0, saveCustomer: true, customerId: null, meta: {}, touched: {}, ah: 'none',
      customer: { name: '', phone: '', email: '', company: '', idNumber: '', vatNumber: '', billingAddress: '' },
      vehicle: { registration: '', make: '', model: '', type: 'SUV / bakkie', condition: 'Running', winch: false, wheelsLocked: false, notes: '' },
      route: { pickup: '', destination: '', serviceDate: U.todaySA(), serviceTime: '', towVehicle: (s.fleet && s.fleet[0]) || '', kmDead: 0, kmLoaded: 0, kmReturn: 0, includeDead: !!s.rates.includeDead, includeReturn: !!s.rates.includeReturn, distanceSource: 'manual', durationMinutes: 0 },
      pricing: { callout: s.rates.callout, perKm: s.rates.perKm, loading: 0, winch: 0, toll: 0, waitingHours: 0, waitingRate: s.rates.waitingPerHour, afterHoursPercent: 0, afterHoursLabel: 'After-hours surcharge', minimum: s.rates.minimum, discount: 0, discountLabel: '', extras: [], vatEnabled: !!s.vat.registered, vatRate: s.vat.rate, customerDisplay: s.quote.displayMode || 'simple', visibleCharges: ['callout','distance','loading','winch','waiting','afterhours','minimum','toll','extra','discount'] },
      notes: ''
    };
  }
  function fromQuote(q) {
    var d = newDraft();
    d.id = q.id; d.clientRef = null; d.customerId = q.customerId; d.meta = { quoteNo: q.quoteNo };
    d.customer = Object.assign(d.customer, q.customer); d.vehicle = Object.assign(d.vehicle, q.vehicle); d.route = Object.assign(d.route, q.route); d.pricing = Object.assign(d.pricing, q.pricing); d.notes = q.notes || '';
    d.touched = { loading: true, winch: true };
    var lbl = String(d.pricing.afterHoursLabel || ''); d.ah = Number(d.pricing.afterHoursPercent) > 0 ? (AH_MODES.filter(function (m) { return lbl.indexOf(m) === 0; })[0] || 'Night') : 'none';
    return d;
  }
  async function editorView(id) {
    if (id) { var q = await api('GET', '/api/quotes/' + encodeURIComponent(id)); if (q.status !== 'Draft') { location.hash = '#/quote/' + id; return ''; } Q = fromQuote(q); }
    else { var wip = load('tcsq_wip', null); Q = wip && wip.customer && (wip.customer.name || wip.route.pickup) ? wip : newDraft(); }
    refreshCustomers();
    return editorHtml();
  }
  function persistWip() { if (Q && Q.id === null) save('tcsq_wip', Q); }
  function fld(root, label, path, o) {
    o = o || {}; var v = get(ROOTS[root](), path);
    return '<label class="fld ' + (o.cls || '') + '"><span>' + E(label) + (o.req ? ' *' : '') + '</span><input data-f="' + root + '|' + path + '" value="' + E(v) + '"' + (o.ph ? ' placeholder="' + E(o.ph) + '"' : '') + (o.im ? ' inputmode="' + o.im + '"' : '') + (o.ac ? ' autocomplete="' + o.ac + '"' : ' autocomplete="off"') + (o.type ? ' type="' + o.type + '"' : '') + '></label>';
  }
  function area(root, label, path, rows) { return '<label class="fld wide"><span>' + E(label) + '</span><textarea rows="' + (rows || 2) + '" data-f="' + root + '|' + path + '">' + E(get(ROOTS[root](), path)) + '</textarea></label>'; }
  function sel(root, label, path, opts) {
    var v = get(ROOTS[root](), path);
    return '<label class="fld"><span>' + E(label) + '</span><select data-f="' + root + '|' + path + '">' + opts.map(function (o) { var val = Array.isArray(o) ? o[0] : o, lab = Array.isArray(o) ? o[1] : o; return '<option value="' + E(val) + '"' + (String(v) === String(val) ? ' selected' : '') + '>' + E(lab) + '</option>'; }).join('') + '</select></label>';
  }
  function chk(root, label, path) { return '<label class="chk"><input type="checkbox" data-f="' + root + '|' + path + '"' + (get(ROOTS[root](), path) ? ' checked' : '') + '> <span>' + E(label) + '</span></label>'; }

  function barButtons() {
    if (isWide()) return (Q.step === 3 ? '<button class="btn ghost" data-act="step-back">Back to edit</button>' : '') + '<button class="btn ghost" data-act="save-draft">Save draft</button>' + (Q.step < 3 ? '<button class="btn" data-act="step-next">Review &amp; send &rarr;</button>' : '<button class="btn go" data-act="finalize">Finalise &amp; share</button>');
    return (Q.step > 0 ? '<button class="btn ghost" data-act="step-back">Back</button>' : '') + '<button class="btn ghost" data-act="save-draft">Save draft</button>' + (Q.step < 3 ? '<button class="btn" data-act="step-next">Next</button>' : '<button class="btn go" data-act="finalize">Finalise &amp; share</button>');
  }
  function stepperHtml() {
    var wide = isWide();
    return STEPS.map(function (s, i) {
      var on = wide ? (Q.step === 3 ? i === 3 : i === (Q.wsec || 0)) : i === Q.step;
      var done = wide ? (Q.step === 3 ? i < 3 : i < (Q.wsec || 0)) : i < Q.step;
      return '<button class="step' + (on ? ' on' : (done ? ' done' : '')) + '" data-act="goto-step" data-i="' + i + '"><b>' + (i + 1) + '</b><span>' + s + '</span></button>';
    }).join('');
  }
  function previewPanel() {
    return '<aside class="ed-side"><div class="card pvcard"><div class="pvhead"><h3>Quote preview</h3><div class="pvbtns"><button class="btn small ghost" data-act="pv-print">Print</button><button class="btn small ghost" data-act="pv-pdf">PDF preview</button></div></div><div class="pvbox print-area" id="pvbox"><div class="pvz" id="pv"></div></div><p class="pvnote">Updates as you type. The quote number is given when you finalise. WhatsApp, email and the customer link appear after you press <b>Finalise &amp; share</b>.</p></div></aside>';
  }
  function editorHtml() {
    var h = '<div class="row-h"><h2>' + (Q.id ? 'Edit draft ' + E(Q.meta.quoteNo || '') : 'New quote') + '</h2>' + (Q.id === null ? '<button class="btn ghost small" data-act="wip-clear">Start over</button>' : '') + '</div>';
    h += '<div class="ed-wrap"><div class="ed-main"><div class="steps" id="steps">' + stepperHtml() + '</div>';
    h += '<div id="step">' + stepHtml() + '</div></div>' + (isWide() ? previewPanel() : '') + '</div>';
    h += '<div class="bar"><div class="bar-total"><span>Total</span><b id="live-total">R0.00</b></div><div class="bar-btns">' + barButtons() + '</div></div>';
    return h;
  }
  function secHtml(name) { return name === 'cust' ? stepCustomer() : (name === 'route' ? stepRoute() : stepPricing()); }
  function stepHtml() {
    if (isWide() && Q.step < 3) return '<section class="sec" id="sec-cust">' + stepCustomer() + '</section><section class="sec" id="sec-route">' + stepRoute() + '</section><section class="sec" id="sec-pricing">' + stepPricing() + '</section>';
    if (Q.step === 0) return stepCustomer();
    if (Q.step === 1) return stepRoute();
    if (Q.step === 2) return stepPricing();
    return stepPreview();
  }
  // re-draw one section after a change (keeps the page from jumping on wide screens)
  function refresh(sec) {
    if (isWide() && Q.step < 3) { var el = $('#sec-' + sec); if (el) { el.innerHTML = secHtml(sec); drawMap(); return; } }
    $('#step').innerHTML = stepHtml(); drawMap();
  }
  function stepCustomer() {
    return '<div class="card"><h3>Customer</h3><div class="cust-search"><input id="cust-q" class="search" type="search" placeholder="Search existing customer by name or phone" autocomplete="off"><div id="cust-results" class="results"></div></div>' +
      (Q.customerId ? '<div class="notice ok">Linked to an existing customer. <button class="linkbtn" data-act="cust-unlink">Unlink</button></div>' : '') +
      '<div class="grid">' + fld('q', 'Customer name', 'customer.name', { req: 1, ac: 'off' }) + fld('q', 'Cellphone', 'customer.phone', { req: 1, im: 'tel' }) + fld('q', 'Email', 'customer.email', { im: 'email' }) + fld('q', 'Company (if any)', 'customer.company') + fld('q', 'ID / reg no', 'customer.idNumber') + fld('q', 'VAT number', 'customer.vatNumber') + fld('q', 'Billing address', 'customer.billingAddress', { cls: 'wide' }) + '</div>' +
      (Q.customerId ? '' : chk('q', 'Save to my customer list', 'saveCustomer')) + '</div>' +
      '<div class="card"><h3>Vehicle</h3><div class="grid">' + fld('q', 'Registration', 'vehicle.registration', { ph: 'ABC 123 GP' }) + fld('q', 'Make', 'vehicle.make', { ph: 'Toyota' }) + fld('q', 'Model', 'vehicle.model', { ph: 'Hilux' }) + sel('q', 'Vehicle type', 'vehicle.type', VEHICLE_TYPES) + sel('q', 'Condition', 'vehicle.condition', CONDITIONS) + '</div>' +
      '<div class="checks">' + chk('q', 'Winch required', 'vehicle.winch') + chk('q', 'Wheels locked', 'vehicle.wheelsLocked') + '</div>' + area('q', 'Vehicle notes', 'vehicle.notes') + '</div>';
  }
  function mapsLink() {
    var r = Q.route; if (!r.pickup || !r.destination) return '';
    return 'https://www.google.com/maps/dir/?api=1&travelmode=driving&origin=' + encodeURIComponent(r.pickup) + '&destination=' + encodeURIComponent(r.destination);
  }
  function stepRoute() {
    var r = Q.route, link = mapsLink(), fleet = st().fleet || [], P = pick();
    function addr(label, path, w) {
      return '<div class="wide addr-row">' + fld('q', label, path, { req: 1, ph: 'Street, suburb, town' }) + '<button class="btn ghost" data-act="find" data-w="' + w + '">Find</button><span class="pin-ok" title="Set on the map">' + (P[w] ? (w === 'a' ? 'A' : 'B') + ' &#10003;' : '') + '</span></div><div class="wide results" id="res-' + w + '"></div>';
    }
    return '<div class="card"><h3>Pickup &amp; destination</h3><div class="grid">' + addr('Pickup address (A)', 'route.pickup', 'a') + addr('Destination address (B)', 'route.destination', 'b') + '</div>' +
      '<div class="pickbar"><span>Click on the map to set:</span><button type="button" class="seg' + (P.mode === 'a' ? ' on' : '') + '" data-act="pick-mode" data-w="a"><b class="ga">A</b> Pickup</button><button type="button" class="seg' + (P.mode === 'b' ? ' on' : '') + '" data-act="pick-mode" data-w="b"><b class="gb">B</b> Destination</button><button type="button" class="btn small ghost" data-act="my-loc">Use my location</button></div>' +
      '<div class="map" id="map"></div><p class="muted small">Type an address and press <b>Find</b>, or click the place on the map. Drag to move, + / &minus; or double-click to zoom. When A and B are both set, the distance is worked out by itself.</p>' +
      '<div class="grid">' + fld('q', 'Date', 'route.serviceDate', { type: 'date' }) + fld('q', 'Time', 'route.serviceTime', { type: 'time' }) + sel('q', 'Towing vehicle', 'route.towVehicle', fleet.length ? fleet : ['']) + '</div></div>' +
      '<div class="card"><h3>Distance</h3><p class="muted">Worked out from the map, or type the kilometres yourself. You can always change the numbers.</p>' +
      '<div class="btnrow"><button class="btn" data-act="calc-dist">Calculate distance</button>' + (link ? '<a class="btn ghost" target="_blank" rel="noopener" href="' + E(link) + '">Check in Google Maps</a>' : '') + '</div><div id="dist-result"></div>' +
      '<div class="grid">' + fld('q', 'Pickup to destination (km)', 'route.kmLoaded', { im: 'decimal' }) + fld('q', 'Base to pickup (km)', 'route.kmDead', { im: 'decimal' }) + fld('q', 'Destination back to base (km)', 'route.kmReturn', { im: 'decimal' }) + '</div>' +
      '<div class="checks">' + chk('q', 'Charge for base to pickup', 'route.includeDead') + chk('q', 'Charge for return to base', 'route.includeReturn') + '</div><div id="km-total" class="muted"></div></div>';
  }
  function stepPricing() {
    var p = Q.pricing, extras = p.extras || [];
    return '<div class="card"><h3>Charges</h3><div class="grid">' + fld('q', 'Call-out fee (R)', 'pricing.callout', { im: 'decimal' }) + fld('q', 'Rate per km (R)', 'pricing.perKm', { im: 'decimal' }) + fld('q', 'Loading fee (R)', 'pricing.loading', { im: 'decimal' }) + fld('q', 'Winch / recovery fee (R)', 'pricing.winch', { im: 'decimal' }) + fld('q', 'Toll fees (R)', 'pricing.toll', { im: 'decimal' }) +
      fld('q', 'Waiting time (hours)', 'pricing.waitingHours', { im: 'decimal' }) + fld('q', 'Waiting rate per hour (R)', 'pricing.waitingRate', { im: 'decimal' }) + fld('q', 'Minimum charge (R)', 'pricing.minimum', { im: 'decimal' }) + '</div>' +
      '<div class="grid">' + sel('q', 'Time of job', 'ah', [['none', 'Normal hours'], ['Night', 'Night'], ['Weekend', 'Weekend'], ['Public holiday', 'Public holiday']]) + (Q.ah !== 'none' ? fld('q', 'Surcharge (%)', 'pricing.afterHoursPercent', { im: 'decimal' }) : '') + '</div></div>' +
      '<div class="card"><h3>Extras &amp; discount</h3><div id="extras">' + extras.map(extraRow).join('') + '</div><button class="btn ghost small" data-act="add-extra">+ Add extra charge</button>' +
      '<div class="grid">' + fld('q', 'Discount (R)', 'pricing.discount', { im: 'decimal' }) + fld('q', 'Discount reason', 'pricing.discountLabel') + '</div>' +
      '<div class="checks">' + chk('q', 'Charge VAT', 'pricing.vatEnabled') + '</div>' + (get(Q, 'pricing.vatEnabled') ? '<div class="grid">' + fld('q', 'VAT rate (%)', 'pricing.vatRate', { im: 'decimal' }) + '</div>' : '') + '</div>' +
      '<div class="card"><h3>Price summary</h3><div id="price-summary"></div></div>' + '<div class="card">' + area('q', 'Notes for the customer (shown on the quote)', 'notes', 3) + '</div>' + displayControl();
  }
  function extraRow(e, i) {
    return '<div class="extra"><label class="fld"><span>Description</span><input data-f="q|pricing.extras.' + i + '.label" value="' + E(e.label) + '"></label><label class="fld"><span>Amount (R)</span><input inputmode="decimal" data-f="q|pricing.extras.' + i + '.amount" value="' + E(e.amount) + '"></label><button class="btn ghost small" data-act="del-extra" data-i="' + i + '">Remove</button></div>';
  }
  function calcNow() { return C.calcQuote({ pricing: Q.pricing, route: Q.route }); }
  function previewObj() {
    var c = calcNow();
    return { quoteNo: Q.meta.quoteNo || 'Assigned when saved', status: 'Draft', customer: Q.customer, vehicle: Q.vehicle, route: Q.route, notes: Q.notes, pricing: Q.pricing, lines: c.lines, totals: { subtotal: c.subtotal, vat: c.vat, total: c.total, vatEnabled: c.vatEnabled, vatRate: c.vatRate, billableKm: c.billableKm } };
  }
  var CHARGE_OPTIONS = [['callout','Call-out'],['distance','Kilometres / rate'],['loading','Loading'],['winch','Recovery / winch'],['waiting','Waiting'],['afterhours','After-hours'],['minimum','Minimum adjustment'],['toll','Tolls'],['extra','Other charges'],['discount','Discount']];
  function displayControl() {
    var p = Q.pricing, mode = p.customerDisplay || 'simple', chosen = p.visibleCharges || [];
    return '<div class="card quote-display"><h3>Customer quote detail</h3><p class="muted">Internal rates and calculations remain unchanged. Choose what the customer sees on the PDF and shared quote.</p><div class="display-choices">' +
      [['simple','Simple: service and total'],['detailed','Detailed: all charges and km'],['custom','Custom: select charges']].map(function (x) { return '<label><input type="radio" name="quote-display" data-display="' + x[0] + '"' + (mode === x[0] ? ' checked' : '') + '> ' + x[1] + '</label>'; }).join('') + '</div>' +
      (mode === 'custom' ? '<div class="custom-charges"><p class="muted">Unchecked charges are combined into Other transport services / adjustments, so the total stays correct.</p>' + CHARGE_OPTIONS.map(function (x) { return '<label><input type="checkbox" data-charge="' + x[0] + '"' + (chosen.includes(x[0]) ? ' checked' : '') + '> ' + x[1] + '</label>'; }).join('') + '</div>' : '') + '</div>';
  }
  function stepPreview() {
    var miss = readiness();
    return displayControl() + (miss.length ? '<div class="notice warn">Before you can send: ' + E(miss.join('; ')) + '.</div>' : '<div class="notice ok">Everything needed is filled in. Check the quote ' + (isWide() ? 'on the right' : 'below') + ', then press <b>Finalise &amp; share</b>.</div>') + (isWide() ? summaryCard() : '') + (isWide() ? '' : '<div class="docwrap">' + T.doc.html(previewObj(), { settings: st() }) + '</div>');
  }
  function summaryCard() {
    var c = Q.customer, v = Q.vehicle, r = Q.route, t = calcNow();
    function row(k, val) { return val ? '<div><span>' + E(k) + '</span>' + E(val) + '</div>' : ''; }
    return '<div class="card"><h3>Summary</h3><div class="meta" style="grid-template-columns:repeat(2,1fr)">' + row('Customer', c.name + (c.company ? ' (' + c.company + ')' : '')) + row('Cellphone', c.phone) + row('Email', c.email) + row('Vehicle', [v.registration, v.make, v.model].filter(Boolean).join(' ') + (v.condition ? ' - ' + v.condition : '')) + row('Pickup', r.pickup) + row('Destination', r.destination) + row('Distance charged', t.billableKm + ' km') + row('Total', U.money(t.total)) + '</div></div>';
  }
  function readiness() {
    var m = [], c = Q.customer;
    if (!c.name.trim()) m.push('customer name is missing');
    if (!String(c.phone).trim() && !String(c.email).trim()) m.push('add a cellphone number or email');
    if (!Q.route.pickup.trim() || !Q.route.destination.trim()) m.push('pickup and destination are needed');
    var r = calcNow(); if (r.errors.length) m.push(r.errors[0]); else if (!(r.total > 0)) m.push('the total is R0.00 - check the prices in Settings or on the Pricing step');
    return m;
  }
  function updatePreview() {
    var pv = $('#pv'); if (!pv || !Q) return;
    try { pv.innerHTML = T.doc.html(previewObj(), { settings: st() }); } catch (e) { /* keep last preview */ }
  }
  function updateTotals() {
    if (!Q || !$('#live-total')) return;
    updatePreview();
    var c = calcNow();
    $('#live-total').textContent = U.money(c.total);
    var ps = $('#price-summary');
    if (ps) {
      var rows = c.lines.map(function (l) { return '<tr><td>' + E(l.label) + (l.detail ? ' <small class="muted">' + E(l.detail) + '</small>' : '') + '</td><td class="r">' + E(U.money(l.amount)) + '</td></tr>'; }).join('');
      ps.innerHTML = '<table class="tbl">' + (rows || '<tr><td class="muted">Nothing to charge yet.</td><td></td></tr>') + '<tr class="sub"><td>Subtotal</td><td class="r">' + E(U.money(c.subtotal)) + '</td></tr>' + (c.vatEnabled ? '<tr><td>VAT (' + E(c.vatRate) + '%)</td><td class="r">' + E(U.money(c.vat)) + '</td></tr>' : '') + '<tr class="grand"><td>Total</td><td class="r">' + E(U.money(c.total)) + '</td></tr></table>' + (c.errors.length ? '<div class="notice err">' + E(c.errors[0]) + '</div>' : '');
    }
    var kt = $('#km-total'); if (kt) kt.textContent = 'Kilometres charged: ' + c.billableKm + ' km';
  }
  function autofill() {
    var s = st(), p = Q.pricing;
    if (!Q.touched.loading) p.loading = Q.vehicle.condition !== 'Running' ? s.rates.loading : 0;
    if (!Q.touched.winch) p.winch = Q.vehicle.winch ? s.rates.winch : 0;
  }
  async function refreshCustomers() { try { S.customers = await cached('customers', '/api/customers'); } catch (e) { S.customers = load('tcsq_c_customers', []) || []; } }

  function onField(root, path) {
    if (root === 'q') {
      if (path === 'pricing.loading') Q.touched.loading = true;
      if (path === 'pricing.winch') Q.touched.winch = true;
      if (path === 'vehicle.condition' || path === 'vehicle.winch') autofill();
      if (path === 'ah') {
        var s = st();
        if (Q.ah === 'none') { Q.pricing.afterHoursPercent = 0; Q.pricing.afterHoursLabel = 'After-hours surcharge'; }
        else { Q.pricing.afterHoursPercent = s.rates.afterHoursPercent; Q.pricing.afterHoursLabel = Q.ah + ' surcharge'; }
        refresh('pricing');
      }
      if (path === 'pricing.vatEnabled') refresh('pricing');
      if (path === 'route.pickup' || path === 'route.destination') { Q.geo = null; var P0 = pick(); P0[path === 'route.pickup' ? 'a' : 'b'] = null; pickMarks(); drawMap(); }
      if (path === 'route.pickup' || path === 'route.destination' || path.indexOf('route.km') === 0) { Q.route.distanceSource = 'manual'; }
      persistWip(); updateTotals();
    }
  }
  function goStep(i) {
    if (isWide() && i < 3) {
      Q.wsec = i;
      if (Q.step === 3) { Q.step = 0; $('#step').innerHTML = stepHtml(); }
      var el = $('#sec-' + ['cust', 'route', 'pricing'][i]); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else {
      if (i === Q.step) return;
      if (i > Q.step && Q.step === 0 && !Q.customer.name.trim()) { toast('Enter the customer name first.', 'bad'); return; }
      Q.step = i; $('#step').innerHTML = stepHtml(); window.scrollTo(0, 0);
    }
    var sp = $('#steps'); if (sp) sp.innerHTML = stepperHtml();
    var bar = $('.bar-btns'); if (bar) bar.innerHTML = barButtons();
    persistWip(); updateTotals(); drawMap();
  }
  function payload() { return { clientRef: Q.clientRef || undefined, customerId: Q.customerId, saveCustomer: Q.saveCustomer, customer: Q.customer, vehicle: Q.vehicle, route: Q.route, pricing: Q.pricing, notes: Q.notes }; }
  async function persistQuote() {
    if (!Q.customer.name.trim()) { toast('Enter the customer name first.', 'bad'); return null; }
    var r;
    if (Q.id) r = await api('PUT', '/api/quotes/' + encodeURIComponent(Q.id), payload());
    else { r = await api('POST', '/api/quotes', payload()); Q.id = r.quote.id; Q.clientRef = null; localStorage.removeItem('tcsq_wip'); }
    Q.meta.quoteNo = r.quote.quoteNo; Q.customerId = r.quote.customerId || Q.customerId;
    return r.quote;
  }
  async function actSaveDraft(btn) {
    busy(btn, true);
    try {
      var q = await persistQuote(); if (!q) return;
      toast('Draft ' + q.quoteNo + ' saved.', 'ok'); location.hash = '#/quotes?status=Draft';
    } catch (e) {
      if (e.network) {
        var item = { op: Q.id ? 'update' : 'create', id: Q.id, payload: payload(), at: Date.now() };
        S.outbox = S.outbox.filter(function (o) { return !(o.payload.clientRef && o.payload.clientRef === item.payload.clientRef) && !(o.id && o.id === item.id); });
        S.outbox.push(item); save('tcsq_outbox', S.outbox); localStorage.removeItem('tcsq_wip'); paintNet();
        toast('No signal. Saved on this phone - it will upload by itself when you are online.', 'warn'); location.hash = '#/';
      } else toast(e.message, 'bad');
    } finally { busy(btn, false); }
  }
  async function actFinalize(btn) {
    var miss = readiness();
    if (miss.length) { toast('Cannot send yet: ' + miss[0], 'bad'); return; }
    if (!navigator.onLine) { toast('You are offline. Use Save draft now and send the quote when you have signal.', 'warn'); return; }
    busy(btn, true);
    try {
      var q = await persistQuote(); if (!q) return;
      var r = await api('POST', '/api/quotes/' + encodeURIComponent(q.id) + '/share');
      toast('Quote ' + r.quote.quoteNo + ' is ready to send.', 'ok'); location.hash = '#/quote/' + r.quote.id + '?sent=1';
    } catch (e) { toast(e.message, 'bad'); } finally { busy(btn, false); }
  }
  async function actCalcDist(btn) {
    var r = Q.route;
    var P = pick();
    if ((!r.pickup.trim() && !P.a) || (!r.destination.trim() && !P.b)) { toast('Set the pickup (A) and destination (B) first: press Find or click the map.', 'bad'); return; }
    busy(btn, true); var out = $('#dist-result'); out.innerHTML = '<div class="notice">Looking up the route...</div>';
    try {
      var d = await api('POST', '/api/distance', { pickup: r.pickup, destination: r.destination, pickupPoint: P.a || undefined, destinationPoint: P.b || undefined, base: st().base.address || '' });
      if (d.geo) { if (!P.a) P.a = d.geo.pickup; if (!P.b) P.b = d.geo.destination; }
      r.kmLoaded = d.loaded.km; r.kmDead = d.dead ? d.dead.km : 0; r.kmReturn = d.return ? d.return.km : 0; r.durationMinutes = d.loaded.minutes; r.distanceSource = 'map';
      Q.geo = d.geo || null; P.fitNext = true; refresh('route');
      $('#dist-result').innerHTML = '<div class="notice ok"><b>Estimate from the map: ' + E(d.loaded.km) + ' km, about ' + E(d.loaded.minutes) + ' min.</b><br><small>Pickup found as: ' + E(d.places.pickup) + '<br>Destination found as: ' + E(d.places.destination) + '<br>Check these match what the customer said. Change the km if needed.</small></div>' + (d.places.base ? '' : '<div class="notice warn">Set a base address in Settings to include base-to-pickup and return distances automatically.</div>');
      persistWip(); updateTotals();
    } catch (e) { out.innerHTML = '<div class="notice err">' + E(e.message) + '</div>'; } finally { busy(btn, false); }
  }

  // ------------------------------------------------------------------ map (OpenStreetMap tiles; the route line comes from the API)
  function pick() { if (!Q.pick) Q.pick = { a: null, b: null, mode: 'a', view: null }; return Q.pick; }
  var DEFAULT_VIEW = { lat: -26.62, lon: 27.95, z: 9 };   // Vaal Triangle / south Gauteng
  function drawMap() {
    var el = $('#map'); if (!el || !Q || !T.mapview) return;
    var P = pick(), mv = el.__mv;
    if (!mv) {
      var v = P.view || DEFAULT_VIEW;
      mv = T.mapview.create(el, { lat: v.lat, lon: v.lon, z: v.z, onClick: mapClick, onView: function (vw) { P.view = vw; } });
    }
    var g = Q.geo;
    mv.setData({ a: P.a, b: P.b, base: g && g.base, line: g && g.line });
    if (P.fitNext || !P.view) {
      var pts = [];
      if (g && g.line) pts = g.line.slice(); if (P.a) pts.push([P.a.lat, P.a.lon]); if (P.b) pts.push([P.b.lat, P.b.lon]);
      P.fitNext = false;
      if (pts.length) mv.fit(pts, pts.length === 1 ? 14 : 16); else mv.render();
    } else mv.render();
  }
  function shortName(n) {
    var parts = String(n || '').split(',').map(function (x) { return x.trim(); }).filter(function (x) { return x && !/municipality|district|^south africa$|^\d{4}$/i.test(x); });
    return parts.slice(0, 4).join(', ');
  }
  function setField(path, val) { set(Q, path, val); var i = $('[data-f="q|' + path + '"]'); if (i) i.value = val; }
  function pickMarks() {
    var P = pick();
    document.querySelectorAll('.addr-row .pin-ok').forEach(function (x, k) { var w = k === 0 ? 'a' : 'b'; x.innerHTML = P[w] ? (w === 'a' ? 'A' : 'B') + ' &#10003;' : ''; });
    document.querySelectorAll('[data-act="pick-mode"]').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-w') === P.mode); });
  }
  // put A or B on a place; name = text for the address box (null = look it up)
  async function setPoint(w, lat, lon, name, opts) {
    opts = opts || {};
    var P = pick(), path = w === 'a' ? 'route.pickup' : 'route.destination';
    P[w] = { lat: lat, lon: lon };
    Q.geo = null; Q.route.distanceSource = 'manual';
    var dr = $('#dist-result'); if (dr) dr.innerHTML = '';
    if (name) setField(path, shortName(name));
    else setField(path, lat.toFixed(5) + ', ' + lon.toFixed(5));
    if (w === 'a' && !P.b) P.mode = 'b'; else if (w === 'b' && !P.a) P.mode = 'a';
    pickMarks(); if (opts.fit) P.fitNext = true; drawMap(); persistWip(); updateTotals();
    if (!name) {
      try { var rv = await api('POST', '/api/reverse', { lat: lat, lon: lon }); if (rv && rv.name && P[w] && P[w].lat === lat && P[w].lon === lon) { setField(path, shortName(rv.name)); persistWip(); updateTotals(); } } catch (e) { /* keep the coordinates */ }
    }
    if (P.a && P.b) actCalcDist(null);
  }
  function mapClick(lat, lon) { setPoint(pick().mode, lat, lon, null); }
  async function actFind(w, btn) {
    var path = w === 'a' ? 'route.pickup' : 'route.destination', q = String(get(Q, path) || '').trim(), box = $('#res-' + w);
    if (q.length < 3) { toast('Type at least 3 letters of the address first.', 'bad'); return; }
    busy(btn, true); if (box) box.innerHTML = '<div class="muted small pad">Searching...</div>';
    try {
      var r = await api('POST', '/api/geocode', { q: q }), list = r.results || [];
      Q.pickRes = Q.pickRes || {}; Q.pickRes[w] = list;
      if (!list.length) { if (box) box.innerHTML = '<div class="notice warn">Not found. Try only the suburb or town, or click the place on the map.</div>'; return; }
      if (list.length === 1) { if (box) box.innerHTML = ''; return setPoint(w, list[0].lat, list[0].lon, list[0].name, { fit: true }); }
      if (box) box.innerHTML = '<div class="muted small pad">Choose the right one:</div>' + list.map(function (x, i) { return '<button class="res" data-act="pick-res" data-w="' + w + '" data-i="' + i + '">' + E(shortName(x.name) || x.name) + '</button>'; }).join('');
    } catch (e) { if (box) box.innerHTML = '<div class="notice err">' + E(e.message) + '</div>'; } finally { busy(btn, false); }
  }
  // ------------------------------------------------------------------ view one quote
  function waText(q) {
    var co = q.company || st().company, c = q.customer || {}, r = q.route || {}, first = String(c.name || '').split(' ')[0] || 'there';
    var short = function (s) { return String(s || '').split(',').slice(0, 2).join(',').trim(); };
    return 'Good day ' + first + '. Please find your ' + (co.name || 'TCS Towing') + ' quotation ' + q.quoteNo + ' for towing your ' + U.vehicleText(q.vehicle) + (r.pickup && r.destination ? ' from ' + short(r.pickup) + ' to ' + short(r.destination) : '') + '. Total: ' + U.money(q.total) + '. Valid until ' + U.fmtDate(q.validUntil) + '. View, download or accept it here: ' + q.shareUrl;
  }
  function shareBar(q) {
    var c = q.customer || {}, wa = U.waNumber(c.phone);
    var waUrl = 'https://wa.me/' + wa + '?text=' + encodeURIComponent(waText(q));
    var mail = 'mailto:' + encodeURIComponent(c.email || '') + '?subject=' + encodeURIComponent('Quotation ' + q.quoteNo + ' - ' + ((q.company || st().company).name || 'TCS Towing')) + '&body=' + encodeURIComponent(waText(q));
    return '<div class="card share"><h3>Send to the customer</h3><div class="btnrow"><a class="btn wa" target="_blank" rel="noopener" href="' + E(waUrl) + '">WhatsApp</a><a class="btn" href="' + E(mail) + '">Email</a><button class="btn" data-act="pdf-share">Share PDF</button><button class="btn ghost" data-act="pdf-dl">Download PDF</button><button class="btn ghost" data-act="print">Print</button><button class="btn ghost" data-act="copy-link">Copy link</button></div>' +
      (wa ? '' : '<p class="muted small">No valid cellphone number on this quote - WhatsApp will ask you to pick a contact.</p>') + '<p class="muted small">The customer link lets them view, download and accept or decline the quote. It does not show banking details.</p></div>';
  }
  async function quoteView(id, qs) {
    var q = await api('GET', '/api/quotes/' + encodeURIComponent(id)); VIEWQ = q;
    var c = q.customer || {}, h = '';
    h += '<div class="row-h"><div><a href="#/quotes" class="muted">&larr; Quotes</a><h2><span class="qn">' + E(q.quoteNo) + '</span> ' + badge(q.status) + '</h2></div><div class="big-total">' + E(U.money(q.total)) + '</div></div>';
    if (qs.get('sent')) h += '<div class="notice ok"><b>Quote finalised.</b> Now send it to the customer below.</div>';
    if (q.status === 'Draft') h += '<div class="card"><div class="btnrow"><a class="btn" href="#/quote/' + E(q.id) + '/edit">Edit draft</a><button class="btn go" data-act="send-draft">Finalise &amp; share</button><button class="btn ghost danger" data-act="del-q">Delete draft</button></div></div>';
    else if (q.shareUrl && q.status !== 'Cancelled' && q.status !== 'Superseded') h += shareBar(q);
    var acts = '';
    if (q.baseStatus === 'Sent') acts += '<button class="btn go" data-act="set-status" data-s="Accepted">Mark accepted</button><button class="btn ghost" data-act="set-status" data-s="Declined">Mark declined</button><button class="btn ghost" data-act="revise">Revise</button>';
    if (q.baseStatus === 'Declined') acts += '<button class="btn ghost" data-act="set-status" data-s="Sent">Reopen</button><button class="btn ghost" data-act="revise">Revise</button>';
    if (['Sent', 'Accepted', 'Declined'].indexOf(q.baseStatus) >= 0) acts += '<button class="btn ghost danger" data-act="set-status" data-s="Cancelled">Cancel quote</button>';
    if (q.shareUrl && ['Sent', 'Accepted', 'Declined'].indexOf(q.baseStatus) >= 0) acts += '<button class="btn ghost" data-act="reset-link">Reset customer link</button>';
    var info = [];
    if (q.status === 'Expired') info.push('This quote passed its validity date (' + U.fmtDate(q.validUntil) + '). Revise it to send a new one.');
    if (q.respondedAt) info.push(q.status + ' by ' + (q.respondedBy || '') + ' on ' + U.fmtDateTime(q.respondedAt));
    if (q.status === 'Superseded') info.push('A newer revision of this quote was sent.');
    if (q.revisionOf) info.push('This is a revision of an earlier quote.');
    h += '<div class="card"><div class="meta"><div><span>Customer</span>' + E(c.name || '') + '</div><div><span>Phone</span>' + (c.phone ? '<a href="tel:' + E(c.phone) + '">' + E(c.phone) + '</a>' : '-') + '</div><div><span>Valid until</span>' + E(U.fmtDate(q.validUntil) || '-') + '</div><div><span>Created by</span>' + E(q.createdBy) + '</div></div>' + info.map(function (i) { return '<div class="notice">' + E(i) + '</div>'; }).join('') + (acts ? '<div class="btnrow">' + acts + '</div>' : '') + '</div>';
    h += '<div class="docwrap print-area">' + T.doc.html(q, { settings: st() }) + '</div>';
    return h;
  }
  async function makePdf(q) { return T.doc.pdf(q, { settings: st() }); }
  async function actPdf(mode, btn) {
    var q = VIEWQ; if (!q) return; busy(btn, true);
    try {
      var bytes = await makePdf(q), name = U.fileSafe(q.quoteNo) + '.pdf', file = new File([bytes], name, { type: 'application/pdf' });
      if (mode === 'share' && navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: 'Quotation ' + q.quoteNo, text: waText(q) }); }
      else {
        var a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name; document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
        if (mode === 'share') toast('Sharing files is not supported here, so the PDF was downloaded. Attach it in WhatsApp or email.', 'warn');
      }
    } catch (e) { if (e.name !== 'AbortError') toast('Could not create the PDF: ' + e.message, 'bad'); } finally { busy(btn, false); }
  }
  async function quoteAction(fn, okMsg) { try { var r = await fn(); if (okMsg) toast(okMsg, 'ok'); route(); return r; } catch (e) { toast(e.message, 'bad'); } }

  // ------------------------------------------------------------------ customers
  async function customersView() {
    var rows = await cached('customers', '/api/customers'); S.customers = rows;
    var h = '<div class="row-h"><h2>Customers</h2><button class="btn" data-act="cust-new">+ Add customer</button></div>';
    h += '<div class="card"><input id="cust-filter" class="search" type="search" placeholder="Search customers"><div id="cust-list">' + custList(rows) + '</div></div>';
    return h;
  }
  function custList(rows) {
    return rows.length ? rows.map(function (c) {
      return '<div class="qrow"><div><b>' + E(c.name) + '</b>' + (c.company ? ' <span class="muted">' + E(c.company) + '</span>' : '') + '<div class="muted">' + E(c.phone) + (c.email ? ' &middot; ' + E(c.email) : '') + '</div></div><div class="btnrow tight"><a class="btn small" href="#/quote/new" data-act="quote-for" data-id="' + E(c.id) + '">Quote</a><a class="btn small ghost" href="#/quotes?customer=' + E(c.id) + '">History</a><button class="btn small ghost" data-act="cust-edit" data-id="' + E(c.id) + '">Edit</button></div></div>';
    }).join('') : '<p class="muted center">No customers yet. They are saved automatically when you create a quote.</p>';
  }
  function custForm(c) {
    c = c || {};
    return '<h3>' + (c.id ? 'Edit customer' : 'New customer') + '</h3><form id="cust-form" data-id="' + E(c.id || '') + '"><div class="grid">' + [['name', 'Name *'], ['phone', 'Cellphone'], ['email', 'Email'], ['company', 'Company'], ['idNumber', 'ID / reg no'], ['vatNumber', 'VAT number']].map(function (f) { return '<label class="fld"><span>' + f[1] + '</span><input name="' + f[0] + '" value="' + E(c[f[0]] || '') + '"></label>'; }).join('') + '<label class="fld wide"><span>Billing address</span><input name="billingAddress" value="' + E(c.billingAddress || '') + '"></label></div><div class="btnrow"><button class="btn" type="submit">Save</button><button class="btn ghost" type="button" data-act="close-modal">Cancel</button>' + (c.id ? '<button class="btn ghost danger" type="button" data-act="cust-archive" data-id="' + E(c.id) + '">Archive</button>' : '') + '</div></form>';
  }

  // ------------------------------------------------------------------ settings (owner)
  async function settingsView() {
    if (!isOwner()) return '<div class="card">Only the owner can change settings.</div>';
    STG = clone(await api('GET', '/api/settings'));
    var s = STG;
    function sec(title, body, hint) { return '<div class="card"><h3>' + title + '</h3>' + (hint ? '<p class="muted">' + hint + '</p>' : '') + body + '</div>'; }
    var h = '<div class="row-h"><h2>Settings</h2><button class="btn go" data-act="save-settings">Save settings</button></div>';
    h += sec('Company details', '<div class="grid">' + fld('s', 'Company name', 'company.name') + fld('s', 'Tagline', 'company.tagline') + fld('s', 'Phone', 'company.phone', { im: 'tel' }) + fld('s', 'Second phone', 'company.phone2', { im: 'tel' }) + fld('s', 'Email', 'company.email', { im: 'email' }) + fld('s', 'Website', 'company.website') + fld('s', 'Registration no', 'company.regNo') + fld('s', 'VAT no', 'company.vatNo') + fld('s', 'Address (separate lines with commas)', 'company.address', { cls: 'wide' }) + '</div>' +
      '<div class="logo-row"><div id="logo-prev">' + (s.company.logo ? '<img src="' + E(s.company.logo) + '" alt="Logo">' : '<span class="muted">No logo</span>') + '</div><div><label class="btn ghost small">Choose logo<input type="file" id="logo-file" accept="image/png,image/jpeg" hidden></label> <button class="btn ghost small" data-act="logo-clear">Remove</button><p class="muted small">PNG or JPEG. It is shrunk automatically.</p></div></div>');
    h += sec('Prices (defaults for every new quote)', '<div class="grid">' + fld('s', 'Call-out fee (R)', 'rates.callout', { im: 'decimal' }) + fld('s', 'Rate per km (R)', 'rates.perKm', { im: 'decimal' }) + fld('s', 'Minimum charge (R)', 'rates.minimum', { im: 'decimal' }) + fld('s', 'Loading fee for non-running / damaged (R)', 'rates.loading', { im: 'decimal' }) + fld('s', 'Winch / recovery fee (R)', 'rates.winch', { im: 'decimal' }) + fld('s', 'Waiting rate per hour (R)', 'rates.waitingPerHour', { im: 'decimal' }) + fld('s', 'Night / weekend / holiday surcharge (%)', 'rates.afterHoursPercent', { im: 'decimal' }) + '</div><div class="checks">' + chk('s', 'Charge base-to-pickup distance by default', 'rates.includeDead') + chk('s', 'Charge return-to-base distance by default', 'rates.includeReturn') + '</div>' + fld('s', 'Base / depot address (used for distance)', 'base.address', { cls: 'wide' }), 'These are starting values. Staff can still change them on a quote.');
    h += sec('VAT', '<div class="checks">' + chk('s', 'TCS Towing is VAT registered (charge VAT by default)', 'vat.registered') + '</div><div class="grid">' + fld('s', 'VAT rate (%)', 'vat.rate', { im: 'decimal' }) + '</div>');
    h += sec('Quote document', '<div class="grid">' + fld('s', 'Quote number prefix', 'quote.prefix') + fld('s', 'Valid for (days)', 'quote.validityDays', { im: 'numeric' }) + fld('s', 'Footer line', 'quote.footer', { cls: 'wide' }) + '</div><div class="display-choices">' + [['simple','Simple (default)'],['detailed','Detailed'],['custom','Custom']].map(function(x){return '<label><input type="radio" name="default-display" data-default-display="' + x[0] + '"' + ((s.quote.displayMode || 'simple') === x[0] ? ' checked' : '') + '> ' + x[1] + '</label>';}).join('') + '</div><label class="fld wide"><span>Terms &amp; conditions (one per line)</span><textarea rows="6" id="terms-box">' + E((s.quote.terms || []).join('\n')) + '</textarea></label><label class="fld wide"><span>Towing vehicles (one per line)</span><textarea rows="4" id="fleet-box">' + E((s.fleet || []).join('\n')) + '</textarea></label>');
    h += sec('Banking details', '<div class="grid">' + fld('s', 'Bank', 'bank.bankName') + fld('s', 'Account name', 'bank.accountName') + fld('s', 'Account number', 'bank.accountNumber') + fld('s', 'Branch code', 'bank.branchCode') + fld('s', 'Account type', 'bank.accountType') + fld('s', 'Payment reference', 'bank.paymentReference', { cls: 'wide' }) + '</div><div class="checks">' + chk('s', 'Print banking details on the PDF', 'quote.showBankOnPdf') + '</div>', 'Banking details are never shown on the public customer link, only on the PDF you create when this is ticked.');
    return h;
  }
  async function actSaveSettings(btn) {
    var dm = document.querySelector('[data-default-display]:checked'); if (dm) STG.quote.displayMode = dm.getAttribute('data-default-display');
    STG.quote.terms = $('#terms-box').value.split('\n').map(function (x) { return x.trim(); }).filter(Boolean);
    STG.fleet = $('#fleet-box').value.split('\n').map(function (x) { return x.trim(); }).filter(Boolean);
    busy(btn, true);
    try { S.settings = await api('PUT', '/api/settings', STG); save('tcsq_c_settings', S.settings); paintBrand(); toast('Settings saved.', 'ok'); } catch (e) { toast(e.message, 'bad'); } finally { busy(btn, false); }
  }
  function shrinkLogo(file) {
    return new Promise(function (resolve, reject) {
      var img = new Image(), url = URL.createObjectURL(file);
      img.onload = function () {
        var sc = Math.min(1, 480 / img.width, 200 / img.height), cv = document.createElement('canvas');
        cv.width = Math.max(1, Math.round(img.width * sc)); cv.height = Math.max(1, Math.round(img.height * sc));
        cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height); URL.revokeObjectURL(url);
        var out = cv.toDataURL('image/png'); if (out.length > 280000) out = cv.toDataURL('image/jpeg', 0.85);
        out.length > 390000 ? reject(new Error('Logo is too detailed. Use a simpler or smaller image.')) : resolve(out);
      };
      img.onerror = function () { reject(new Error('Could not read that image.')); }; img.src = url;
    });
  }

  // ------------------------------------------------------------------ users, backup, more, about
  async function usersView() {
    if (!isOwner()) return '<div class="card">Only the owner can manage users.</div>';
    var rows = await api('GET', '/api/users');
    var h = '<div class="row-h"><h2>Users</h2></div><div class="card"><h3>Add a person</h3><p class="muted">They sign in with this Google email address.</p><form id="user-form" class="inline"><label class="fld"><span>Google email</span><input name="email" type="email" required></label><label class="fld"><span>Role</span><select name="role"><option value="staff">Staff - can quote</option><option value="owner">Owner - settings &amp; users</option></select></label><button class="btn" type="submit">Add</button></form></div><div class="card"><h3>People with access</h3>';
    h += rows.map(function (u) { return '<div class="qrow"><div><b>' + E(u.email) + '</b> <span class="badge ' + (u.role === 'owner' ? 'b-blue' : 'b-grey') + '">' + E(u.role) + '</span> ' + (u.status === 'disabled' ? '<span class="badge b-red">disabled</span>' : '') + '<div class="muted">Last sign-in: ' + E(U.fmtDateTime(u.lastLoginAt) || 'never') + '</div></div><div class="btnrow tight"><button class="btn small ghost" data-act="user-role" data-id="' + u.id + '" data-r="' + (u.role === 'owner' ? 'staff' : 'owner') + '">Make ' + (u.role === 'owner' ? 'staff' : 'owner') + '</button><button class="btn small ghost' + (u.status === 'active' ? ' danger' : '') + '" data-act="user-status" data-id="' + u.id + '" data-s="' + (u.status === 'active' ? 'disabled' : 'active') + '">' + (u.status === 'active' ? 'Disable' : 'Enable') + '</button></div></div>'; }).join('') + '</div>';
    return h;
  }
  function backupView() {
    if (!isOwner()) return '<div class="card">Only the owner can export data.</div>';
    return '<div class="row-h"><h2>Backup &amp; export</h2></div><div class="card"><h3>Download</h3><p class="muted">Keep a copy somewhere safe, for example Google Drive or an external drive. Do this regularly and before each tax-year end.</p><div class="btnrow"><button class="btn" data-act="export" data-p="/api/export/backup" data-n="tcs-quote-backup.json">Full backup (JSON)</button><button class="btn ghost" data-act="export" data-p="/api/export/quotes.csv" data-n="tcs-quotes.csv">Quotes (CSV for Excel)</button><button class="btn ghost" data-act="export" data-p="/api/export/customers.csv" data-n="tcs-customers.csv">Customers (CSV)</button></div></div><div class="card"><h3>Deleted drafts</h3><p class="muted">Drafts you delete are kept here and can be restored.</p><a class="btn ghost" href="#/quotes?status=Deleted">Open deleted drafts</a></div>';
  }
  function moreView() {
    var items = [['#/settings', 'Settings'], ['#/users', 'Users'], ['#/backup', 'Backup & export'], ['#/about', 'About & install']].filter(function (i) { return isOwner() || i[0] === '#/about'; });
    return '<div class="row-h"><h2>More</h2></div><div class="card">' + items.map(function (i) { return '<a class="qrow" href="' + i[0] + '"><b>' + E(i[1]) + '</b><span>&rsaquo;</span></a>'; }).join('') + '<button class="btn ghost danger" data-act="logout">Sign out</button></div>';
  }
  function aboutView() {
    return '<div class="row-h"><h2>About</h2></div><div class="card"><h3>TCS Towing Quotes</h3><p>Version 1.0</p><p class="muted">Signed in as ' + E(S.user ? S.user.email : '') + ' (' + E(S.user ? S.user.role : '') + ').</p></div><div class="card"><h3>Put it on your phone</h3><p><b>Android (Chrome):</b> menu &#8942; &rarr; Add to Home screen / Install app.</p><p><b>iPhone (Safari):</b> Share &rarr; Add to Home Screen.</p><p class="muted">It then opens like a normal app. Without signal you can still build and save a draft; it uploads when you are back online.</p></div>';
  }

  // ------------------------------------------------------------------ offline outbox
  var flushing = false;
  async function flush() {
    if (flushing || !S.token || !S.outbox.length || !navigator.onLine) return;
    flushing = true; var done = 0;
    try {
      for (var i = 0; i < S.outbox.length;) {
        var o = S.outbox[i];
        if (o.error) { i++; continue; }
        try {
          if (o.op === 'create') await api('POST', '/api/quotes', o.payload); else await api('PUT', '/api/quotes/' + encodeURIComponent(o.id), o.payload);
          S.outbox.splice(i, 1); done++;
        } catch (e) { if (e.network || e.auth) break; o.error = e.message; i++; }
      }
    } finally { save('tcsq_outbox', S.outbox); flushing = false; paintNet(); }
    if (done) { toast(done + ' saved quote' + (done > 1 ? 's' : '') + ' uploaded.', 'ok'); if (/^#\/(quotes)?$/.test(location.hash || '#/') || !location.hash) route(); }
  }

  // ------------------------------------------------------------------ events
  document.addEventListener('input', function (ev) {
    var el = ev.target, f = el.getAttribute && el.getAttribute('data-f');
    if (f) {
      var p = f.split('|'), root = ROOTS[p[0]](); if (!root) return;
      set(root, p[1], el.type === 'checkbox' ? el.checked : el.value);
      onField(p[0], p[1]);
      if (p[0] === 's' && p[1] === 'vat.registered') { /* nothing else */ }
      return;
    }
    if (el.id === 'cust-q') {
      var q = el.value.trim().toLowerCase(), digits = q.replace(/\D/g, '').replace(/^0+/, ''), out = $('#cust-results');
      if (q.length < 2) { out.innerHTML = ''; return; }
      var m = S.customers.filter(function (c) { return (c.name + ' ' + c.company + ' ' + c.email).toLowerCase().indexOf(q) >= 0 || (digits.length >= 3 && String(c.phone).replace(/\D/g, '').indexOf(digits) >= 0); }).slice(0, 6);
      out.innerHTML = m.length ? m.map(function (c) { return '<button class="res" data-act="pick-cust" data-id="' + E(c.id) + '"><b>' + E(c.name) + '</b> <span class="muted">' + E(c.phone) + (c.company ? ' &middot; ' + E(c.company) : '') + '</span></button>'; }).join('') : '<div class="muted small pad">No match - just fill in the details below.</div>';
    } else if (el.id === 'cust-filter') {
      var f2 = el.value.trim().toLowerCase();
      $('#cust-list').innerHTML = custList(S.customers.filter(function (c) { return !f2 || (c.name + ' ' + c.company + ' ' + c.phone + ' ' + c.email).toLowerCase().indexOf(f2) >= 0; }));
    } else if (el.id === 'list-q') {
      listSearch(el);
    }
  });
  var listSearch = U.debounce(function (el) {
    var qs = new URLSearchParams(); if (el.getAttribute('data-status')) qs.set('status', el.getAttribute('data-status')); if (el.getAttribute('data-customer')) qs.set('customer', el.getAttribute('data-customer')); if (el.value.trim()) qs.set('q', el.value.trim());
    history.replaceState(null, '', '#/quotes' + (qs.toString() ? '?' + qs.toString() : ''));
    var pos = el.selectionStart; route().then(function () { var n = $('#list-q'); if (n) { n.focus(); try { n.setSelectionRange(pos, pos); } catch (e) { /* ignore */ } } });
  }, 350);

  document.addEventListener('keydown', function (ev) {
    var f = ev.target && ev.target.getAttribute && ev.target.getAttribute('data-f');
    if (ev.key === 'Enter' && (f === 'q|route.pickup' || f === 'q|route.destination')) { ev.preventDefault(); actFind(f === 'q|route.pickup' ? 'a' : 'b', ev.target.closest('.addr-row').querySelector('[data-act="find"]')); }
  });
  window.addEventListener('resize', U.debounce(function () { var m = $('#map'); if (m && m.__mv) m.__mv.render(); }, 200));
  document.addEventListener('change', function (ev) {
    if (!Q || (!ev.target.matches('[data-display]') && !ev.target.matches('[data-charge]'))) return;
    if (ev.target.matches('[data-display]')) Q.pricing.customerDisplay = ev.target.getAttribute('data-display');
    if (ev.target.matches('[data-charge]')) {
      var key = ev.target.getAttribute('data-charge'), chosen = Q.pricing.visibleCharges || [];
      Q.pricing.visibleCharges = ev.target.checked ? Array.from(new Set(chosen.concat([key]))) : chosen.filter(function (x) { return x !== key; });
    }
    document.querySelectorAll('.quote-display').forEach(function (box) { box.outerHTML = displayControl(); });
    persistWip(); updateTotals();
    if (Q.step === 3 && !isWide()) { var step = $('#step'); if (step) step.innerHTML = stepHtml(); }
  });
  document.addEventListener('change', async function (ev) {
    if (ev.target.id === 'logo-file' && ev.target.files[0]) {
      try { STG.company.logo = await shrinkLogo(ev.target.files[0]); $('#logo-prev').innerHTML = '<img src="' + E(STG.company.logo) + '" alt="Logo">'; toast('Logo ready - press Save settings.', 'ok'); } catch (e) { toast(e.message, 'bad'); }
    }
  });
  document.addEventListener('submit', async function (ev) {
    var f = ev.target;
    if (f.id === 'cust-form') {
      ev.preventDefault(); var o = Object.fromEntries(new FormData(f)), id = f.getAttribute('data-id');
      try { await api(id ? 'PUT' : 'POST', id ? '/api/customers/' + encodeURIComponent(id) : '/api/customers', o); modal(''); toast('Customer saved.', 'ok'); route(); } catch (e) { toast(e.message, 'bad'); }
    } else if (f.id === 'user-form') {
      ev.preventDefault(); var u = Object.fromEntries(new FormData(f));
      try { await api('POST', '/api/users', u); toast('User added.', 'ok'); route(); } catch (e) { toast(e.message, 'bad'); }
    }
  });
  document.addEventListener('click', async function (ev) {
    var el = ev.target.closest && ev.target.closest('[data-act]'); if (!el) return;
    var act = el.getAttribute('data-act'), id = el.getAttribute('data-id');
    if (act === 'close-modal') { if (ev.target === el || el.tagName === 'BUTTON') modal(''); return; }
    if (act === 'retry') return route();
    if (act === 'logout') { try { await api('POST', '/api/auth/logout'); } catch (e) { /* ignore */ } endSession(); S.settings = null; location.hash = '#/login'; route(); return; }
    if (act === 'goto-step') return goStep(Number(el.getAttribute('data-i')));
    if (act === 'step-next') { if (isWide()) { if (!Q.customer.name.trim()) { toast('Enter the customer name first.', 'bad'); return; } return goStep(3); } return goStep(Q.step + 1); }
    if (act === 'step-back') return goStep(isWide() ? 0 : Q.step - 1);
    if (act === 'pv-print') return window.print();
    if (act === 'pv-pdf') { try { var pb = await T.doc.pdf(previewObj(), { settings: st() }), pf = new File([pb], 'quote-preview.pdf', { type: 'application/pdf' }), pa = document.createElement('a'); pa.href = URL.createObjectURL(pf); pa.download = pf.name; document.body.appendChild(pa); pa.click(); setTimeout(function () { URL.revokeObjectURL(pa.href); pa.remove(); }, 4000); } catch (e) { toast('Could not create the PDF: ' + e.message, 'bad'); } return; }
    if (act === 'save-draft') return actSaveDraft(el);
    if (act === 'finalize') return actFinalize(el);
    if (act === 'wip-clear') { if (confirm('Clear this quote and start again?')) { localStorage.removeItem('tcsq_wip'); Q = newDraft(); route(); } return; }
    if (act === 'calc-dist') return actCalcDist(el);
    if (act === 'find') return actFind(el.getAttribute('data-w'), el);
    if (act === 'pick-res') { var lst = (Q.pickRes || {})[el.getAttribute('data-w')] || [], it = lst[Number(el.getAttribute('data-i'))]; if (it) { $('#res-' + el.getAttribute('data-w')).innerHTML = ''; setPoint(el.getAttribute('data-w'), it.lat, it.lon, it.name, { fit: true }); } return; }
    if (act === 'pick-mode') { pick().mode = el.getAttribute('data-w'); pickMarks(); return; }
    if (act === 'my-loc') {
      if (!navigator.geolocation) { toast('This device cannot give its location.', 'bad'); return; }
      busy(el, true);
      navigator.geolocation.getCurrentPosition(function (pos) { busy(el, false); setPoint(pick().mode, Math.round(pos.coords.latitude * 1e6) / 1e6, Math.round(pos.coords.longitude * 1e6) / 1e6, null, { fit: true }); },
        function (err) { busy(el, false); toast(err && err.code === 1 ? 'Location permission was refused. Allow it in the browser, or click the map.' : 'Could not get your location (it needs https and signal).', 'bad'); }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 });
      return;
    }
    if (act === 'add-extra') { Q.pricing.extras = Q.pricing.extras || []; Q.pricing.extras.push({ label: '', amount: '' }); $('#extras').innerHTML = Q.pricing.extras.map(extraRow).join(''); return; }
    if (act === 'del-extra') { Q.pricing.extras.splice(Number(el.getAttribute('data-i')), 1); $('#extras').innerHTML = Q.pricing.extras.map(extraRow).join(''); persistWip(); updateTotals(); return; }
    if (act === 'pick-cust') {
      var c = S.customers.filter(function (x) { return x.id === id; })[0]; if (!c) return;
      Q.customerId = c.id; Q.customer = { name: c.name, phone: c.phone, email: c.email, company: c.company, idNumber: c.idNumber, vatNumber: c.vatNumber, billingAddress: c.billingAddress };
      persistWip(); refresh('cust'); updateTotals(); return;
    }
    if (act === 'cust-unlink') { Q.customerId = null; refresh('cust'); return; }
    if (act === 'quote-for') { var cu = S.customers.filter(function (x) { return x.id === id; })[0]; if (cu) { Q = newDraft(); Q.customerId = cu.id; Q.customer = { name: cu.name, phone: cu.phone, email: cu.email, company: cu.company, idNumber: cu.idNumber, vatNumber: cu.vatNumber, billingAddress: cu.billingAddress }; save('tcsq_wip', Q); } return; }
    if (act === 'cust-new') return modal(custForm());
    if (act === 'cust-edit') return modal(custForm(S.customers.filter(function (x) { return x.id === id; })[0]));
    if (act === 'cust-archive') { if (confirm('Archive this customer? Their old quotes are kept.')) { try { await api('POST', '/api/customers/' + encodeURIComponent(id) + '/archive', { archived: true }); modal(''); route(); } catch (e) { toast(e.message, 'bad'); } } return; }
    if (act === 'save-settings') return actSaveSettings(el);
    if (act === 'logo-clear') { STG.company.logo = ''; $('#logo-prev').innerHTML = '<span class="muted">No logo</span>'; return; }
    if (act === 'pdf-share') return actPdf('share', el);
    if (act === 'pdf-dl') return actPdf('download', el);
    if (act === 'print') return window.print();
    if (act === 'copy-link') { try { await navigator.clipboard.writeText(VIEWQ.shareUrl); toast('Link copied.', 'ok'); } catch (e) { prompt('Copy this link:', VIEWQ.shareUrl); } return; }
    if (act === 'send-draft') { busy(el, true); try { var r = await api('POST', '/api/quotes/' + encodeURIComponent(VIEWQ.id) + '/share'); location.hash = '#/quote/' + r.quote.id + '?sent=1'; route(); } catch (e) { toast(e.message, 'bad'); } finally { busy(el, false); } return; }
    if (act === 'del-q') { if (confirm('Delete this draft? The owner can restore it later.')) { try { await api('DELETE', '/api/quotes/' + encodeURIComponent(VIEWQ.id)); toast('Draft deleted.', 'ok'); location.hash = '#/quotes'; } catch (e) { toast(e.message, 'bad'); } } return; }
    if (act === 'restore-q') return quoteAction(function () { return api('POST', '/api/quotes/' + encodeURIComponent(id) + '/restore'); }, 'Draft restored.');
    if (act === 'set-status') { var ns = el.getAttribute('data-s'); if (ns === 'Cancelled' && !confirm('Cancel this quote? This cannot be undone.')) return; return quoteAction(function () { return api('POST', '/api/quotes/' + encodeURIComponent(VIEWQ.id) + '/status', { status: ns }); }, 'Quote marked ' + ns.toLowerCase() + '.'); }
    if (act === 'revise') { try { var rv = await api('POST', '/api/quotes/' + encodeURIComponent(VIEWQ.id) + '/revise'); toast('Revision ' + rv.quote.quoteNo + ' created. Edit it, then send.', 'ok'); location.hash = '#/quote/' + rv.quote.id + '/edit'; } catch (e) { toast(e.message, 'bad'); } return; }
    if (act === 'reset-link') { if (confirm('Reset the customer link? The old link will stop working.')) quoteAction(function () { return api('POST', '/api/quotes/' + encodeURIComponent(VIEWQ.id) + '/share?rotate=1'); }, 'New link created.'); return; }
    if (act === 'user-role') return quoteAction(function () { return api('PATCH', '/api/users/' + id, { role: el.getAttribute('data-r') }); }, 'Role updated.');
    if (act === 'user-status') return quoteAction(function () { return api('PATCH', '/api/users/' + id, { status: el.getAttribute('data-s') }); }, 'User updated.');
    if (act === 'export') { busy(el, true); try { var b = await apiBlob(el.getAttribute('data-p')), a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = el.getAttribute('data-n'); document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 4000); } catch (e) { toast(e.message, 'bad'); } finally { busy(el, false); } return; }
    if (act === 'sync-now') { S.outbox.forEach(function (o) { delete o.error; }); await flush(); return route(); }
    if (act === 'outbox-drop') { S.outbox.splice(Number(el.getAttribute('data-i')), 1); save('tcsq_outbox', S.outbox); paintNet(); return route(); }
  });
  window.addEventListener('hashchange', route);
  var wasWide = isWide();
  window.addEventListener('resize', U.debounce(function () { var w = isWide(); if (w !== wasWide) { wasWide = w; if (Q && /^#\/quote\/(new|[^/]+\/edit)/.test(location.hash || '')) { if (Q.step < 3) Q.step = 0; route(); } } }, 250));
  window.addEventListener('online', function () { paintNet(); flush(); });
  window.addEventListener('offline', paintNet);

  // ------------------------------------------------------------------ start
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(function () { /* app still works */ });
  document.body.insertAdjacentHTML('beforeend', '<div id="modal"></div>');
  if (S.token) { shell(); flush(); }
  route();
  window.TCSQ_DEBUG = { state: S };
})();
