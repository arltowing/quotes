/* TCS Quote - built-in logo layer.
   Shows the TCS logo in the header, on the sign-in page, in the live quote preview, on the customer page and on every PDF,
   unless a different logo was chosen in Settings. Loads after doc.js and before app.js. */
(function () {
  'use strict';
  var L = window.TCS_LOGO, T = window.TCS;
  if (!L) return;

  // ---- quotation document: use the built-in logo whenever none is set
  if (T && T.doc && !T.doc.__brand) {
    var origHtml = T.doc.html, origPdf = T.doc.pdf;
    var withLogo = function (q, opts) {
      q = q || {};
      if (q.company) {
        if (!q.company.logo) q = Object.assign({}, q, { company: Object.assign({}, q.company, { logo: L }) });
      } else if (opts && opts.settings) {
        var s = opts.settings, c = s.company || {};
        if (!c.logo) opts = Object.assign({}, opts, { settings: Object.assign({}, s, { company: Object.assign({}, c, { logo: L }) }) });
      } else {
        q = Object.assign({}, q, { company: { name: 'TCS Towing', logo: L } });
      }
      return [q, opts];
    };
    T.doc.html = function (q, o) { var a = withLogo(q, o); return origHtml.call(T.doc, a[0], a[1]); };
    T.doc.pdf = function (q, o) { var a = withLogo(q, o); return origPdf.call(T.doc, a[0], a[1]); };
    T.doc.__brand = true;
  }

  // ---- screens: header, sign-in page, Settings preview
  function fix() {
    var hb = document.querySelector('.hb');
    if (hb && hb.querySelector('.hn') && !hb.querySelector('img')) {
      hb.innerHTML = '<img class="brand-logo" alt="TCS Towing" src="' + L + '">';
    }
    var lb = document.querySelector('.login-brand');
    if (lb) { var img = document.createElement('img'); img.className = 'login-logo'; img.alt = 'TCS Towing'; img.src = L; lb.replaceWith(img); }
    var lp = document.getElementById('logo-prev');
    if (lp && !lp.querySelector('img') && lp.querySelector('.muted')) {
      lp.innerHTML = '<img src="' + L + '" alt="Built-in TCS logo" title="Built-in TCS logo - used until you choose another one">';
    }
  }
  var pending = false;
  function schedule() { if (pending) return; pending = true; (window.requestAnimationFrame || setTimeout)(function () { pending = false; fix(); }); }
  function start() {
    fix();
    var root = document.getElementById('app') || document.body;
    new MutationObserver(schedule).observe(root, { childList: true, subtree: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
