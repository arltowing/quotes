/* TCS Quote - customer page: view, download, accept or decline a quotation (no login, link only). */
(function () {
  'use strict';
  var T = window.TCS, U = T.util, E = U.esc, CFG = window.TCSQ_CONFIG || {};
  var token = new URLSearchParams(location.search).get('t') || '';
  var Qv = null;
  function $(s) { return document.querySelector(s); }
  function toast(m, k) { var t = $('#toast'); t.className = 'toast show ' + (k || ''); t.textContent = m; clearTimeout(toast.t); toast.t = setTimeout(function () { t.className = 'toast'; }, 4500); }
  async function call(method, path, body) {
    var res;
    try { res = await fetch((CFG.apiBase || '') + path, { method: method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined }); }
    catch (e) { throw new Error('No connection. Please check your internet and try again.'); }
    var d; try { d = await res.json(); } catch (e) { d = { error: 'Unexpected answer from the server.' }; }
    if (!res.ok) throw new Error(d.error || 'Request failed');
    return d;
  }
  var MSG = {
    Accepted: ['ok', 'This quotation has been accepted. Thank you!'],
    Declined: ['bad', 'This quotation was declined.'],
    Expired: ['warn', 'This quotation has passed its validity date. Please contact us for an updated quote.'],
    Cancelled: ['warn', 'This quotation was cancelled. Please contact us.'],
    Superseded: ['warn', 'A newer version of this quotation has been issued. Please contact us for the latest one.']
  };
  function render() {
    var q = Qv, co = q.company || {}, h = '';
    h += '<div class="pub-top"><b>' + E(co.name || 'TCS Towing') + '</b><span>Quotation ' + E(q.quoteNo) + '</span></div><div class="pub-body">';
    if (MSG[q.status]) h += '<div class="notice ' + MSG[q.status][0] + '">' + E(MSG[q.status][1]) + (q.respondedAt ? ' <small>(' + E(U.fmtDateTime(q.respondedAt)) + ')</small>' : '') + '</div>';
    h += '<div class="card"><div class="btnrow"><button class="btn" data-pub="pdf">Download PDF</button><button class="btn ghost" data-pub="print">Print</button>' + (co.phone ? '<a class="btn ghost" href="tel:' + E(co.phone) + '">Call us</a>' : '') + '</div></div>';
    if (q.canRespond) {
      h += '<div class="card"><h3>Your response</h3><p class="muted">To accept or decline this quotation, type your full name and press a button.</p><label class="fld"><span>Your full name</span><input id="resp-name" autocomplete="name" value="' + E((q.customer || {}).name || '') + '"></label><div class="btnrow"><button class="btn go" data-pub="accept">Accept quotation</button><button class="btn ghost danger" data-pub="decline">Decline</button></div></div>';
    }
    h += '<div class="docwrap print-area">' + T.doc.html(q) + '</div></div>';
    $('#pub').innerHTML = h;
  }
  async function load() {
    if (!/^[a-f0-9]{64}$/.test(token)) { $('#pub').innerHTML = '<div class="card err"><b>This link is not complete.</b><p>Please open the full link you were sent, or contact us for a new quotation.</p></div>'; return; }
    try { Qv = await call('GET', '/api/public/quote/' + token); render(); document.title = 'Quotation ' + Qv.quoteNo; }
    catch (e) { $('#pub').innerHTML = '<div class="card err"><b>Quotation not available</b><p>' + E(e.message) + '</p></div>'; }
  }
  document.addEventListener('click', async function (ev) {
    var el = ev.target.closest('[data-pub]'); if (!el) return;
    var a = el.getAttribute('data-pub');
    if (a === 'print') return window.print();
    if (a === 'pdf') {
      el.disabled = true;
      try {
        var bytes = await T.doc.pdf(Qv), f = new File([bytes], U.fileSafe(Qv.quoteNo) + '.pdf', { type: 'application/pdf' }), l = document.createElement('a');
        l.href = URL.createObjectURL(f); l.download = f.name; document.body.appendChild(l); l.click(); setTimeout(function () { URL.revokeObjectURL(l.href); l.remove(); }, 4000);
      } catch (e) { toast('Could not create the PDF.', 'bad'); } finally { el.disabled = false; }
      return;
    }
    if (a === 'accept' || a === 'decline') {
      var name = ($('#resp-name').value || '').trim();
      if (name.length < 2) { toast('Please type your full name first.', 'bad'); return; }
      if (!confirm(a === 'accept' ? 'Accept this quotation as ' + name + '?' : 'Decline this quotation?')) return;
      el.disabled = true;
      try { var r = await call('POST', '/api/public/quote/' + token + '/respond', { action: a, name: name }); Qv = r.quote; render(); window.scrollTo(0, 0); toast(a === 'accept' ? 'Thank you - your acceptance was recorded.' : 'Your response was recorded.', 'ok'); }
      catch (e) { toast(e.message, 'bad'); el.disabled = false; }
    }
  });
  load();
})();
