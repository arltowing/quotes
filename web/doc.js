/* TCS Quote - the quotation document: HTML preview (screen + print) and PDF (pdf-lib). */
(function (root) {
  'use strict';
  var U = function () { return root.TCS.util; };

  // Normalise a staff quote or a public quote into one shape for both renderers.
  function view(q, opts) {
    opts = opts || {};
    var u = U();
    var s = opts.settings || null;
    var co = q.company || null;
    if (!co && s) {
      co = Object.assign({}, s.company, { terms: s.quote.terms, footer: s.quote.footer, validityDays: s.quote.validityDays, bank: s.quote.showBankOnPdf ? s.bank : null });
    }
    co = co || { name: 'TCS Towing' };
    var isDraft = q.status === 'Draft';
    var issue = q.issueDate || u.todaySA();
    var valid = q.validUntil || u.addDays(issue, Number(co.validityDays) || 7);
    var totals = q.totals || {};
    var bank = co.bank && (co.bank.accountNumber || co.bank.bankName) ? co.bank : null;
    var display = q.display || { mode: (q.pricing || {}).customerDisplay || 'detailed', visibleCharges: (q.pricing || {}).visibleCharges || [] };
    var lines = (q.lines || []).slice();
    var mode = ['simple', 'detailed', 'custom'].includes(display.mode) ? display.mode : 'detailed';
    if (mode === 'simple') lines = [{ label: 'Vehicle Recovery & Transport Service', detail: '', amount: Number(totals.subtotal) || 0 }];
    if (mode === 'custom') {
      var chosen = Array.isArray(display.visibleCharges) ? display.visibleCharges : [];
      var shown = lines.filter(function (l) { return chosen.includes(l.key); });
      var other = Math.round((Number(totals.subtotal) - shown.reduce(function (n,l) { return n + Number(l.amount || 0); }, 0)) * 100) / 100;
      if (Math.abs(other) > 0.005) shown.push({ label: 'Other transport services / adjustments', amount: other });
      lines = shown;
    }
    var terms = ['This quotation is valid until ' + u.fmtDate(valid) + '.'].concat(co.terms || []);
    return {
      co: co, quoteNo: q.quoteNo, status: q.status, isDraft: isDraft, issue: issue, valid: valid,
      customer: q.customer || {}, vehicle: q.vehicle || {}, route: q.route || {}, lines: lines, displayMode: mode, totals: totals,
      notes: q.notes || '', terms: terms, bank: bank, footer: co.footer || ''
    };
  }

  function vehicleLines(v) {
    var out = [];
    var mm = [v.make, v.model].filter(Boolean).join(' ');
    if (mm) out.push(mm);
    if (v.registration) out.push('Registration: ' + v.registration);
    if (v.type) out.push('Type: ' + v.type);
    if (v.condition) out.push('Condition: ' + v.condition);
    var flags = []; if (v.winch) flags.push('Winch required'); if (v.wheelsLocked) flags.push('Wheels locked');
    if (flags.length) out.push(flags.join(', '));
    if (v.notes) out.push(v.notes);
    return out;
  }
  function customerLines(c) {
    var out = [];
    if (c.name) out.push(c.name);
    if (c.company) out.push(c.company);
    if (c.phone) out.push(c.phone);
    if (c.email) out.push(c.email);
    if (c.billingAddress) out.push(c.billingAddress);
    if (c.vatNumber) out.push('VAT no: ' + c.vatNumber);
    return out;
  }
  function companyLines(co) {
    var out = [];
    String(co.address || '').split(/\n|,\s*/).forEach(function (l) { l = l.trim(); if (l) out.push(l); });
    if (co.phone) out.push(co.phone);
    if (co.phone2) out.push(co.phone2);
    if (co.email) out.push(co.email);
    if (co.website) out.push(co.website);
    if (co.regNo) out.push('Reg no: ' + co.regNo);
    if (co.vatNo) out.push('VAT no: ' + co.vatNo);
    return out;
  }
  function routeLines(r, t) {
    var u = U(), out = [];
    if (r.pickup) out.push(['Pickup', r.pickup]);
    if (r.destination) out.push(['Destination', r.destination]);
    if (t && t.billableKm && t.showDistance !== false) out.push(['Distance charged', t.billableKm + ' km']);
    var when = [r.serviceDate ? u.fmtDate(r.serviceDate) : '', r.serviceTime || ''].filter(Boolean).join(' at ');
    if (when) out.push(['Requested', when]);
    if (r.towVehicle) out.push(['Towing vehicle', r.towVehicle]);
    return out;
  }
  function lineText(l) { return l.label + (l.detail ? ' (' + l.detail + ')' : ''); }

  // ------------------------------------------------------------ HTML
  function html(q, opts) {
    var u = U(), e = u.esc, v = view(q, opts), t = v.totals;
    var brand = v.co.logo ? '<img class="qd-logo" alt="' + e(v.co.name) + '" src="' + e(v.co.logo) + '">' : '<div class="qd-name">' + e(v.co.name || 'TCS Towing') + '</div>';
    var tag = v.co.tagline ? '<div class="qd-tag">' + e(v.co.tagline) + '</div>' : '';
    var h = '<div class="qdoc">';
    if (v.isDraft) h += '<div class="qd-draft">DRAFT - not yet sent</div>';
    h += '<div class="qd-head"><div class="qd-brand">' + brand + tag + '</div><div class="qd-contact">' + companyLines(v.co).map(function (l, i) { return (i === 0 ? '<b>' + e(v.co.name || '') + '</b><br>' : '') + e(l); }).join('<br>') + '</div></div>';
    h += '<div class="qd-title"><span>QUOTATION</span><table class="qd-meta"><tr><td>Quote no</td><td><b>' + e(v.quoteNo) + '</b></td></tr><tr><td>Date</td><td>' + e(u.fmtDate(v.issue)) + '</td></tr><tr><td>Valid until</td><td>' + e(u.fmtDate(v.valid)) + '</td></tr></table></div>';
    h += '<div class="qd-cols"><div><h4>Customer</h4>' + customerLines(v.customer).map(function (l) { return '<div>' + e(l) + '</div>'; }).join('') + '</div>';
    h += '<div><h4>Vehicle</h4>' + vehicleLines(v.vehicle).map(function (l) { return '<div>' + e(l) + '</div>'; }).join('') + '</div></div>';
    var rl = routeLines(v.route, Object.assign({}, t, { showDistance: v.displayMode === 'detailed' }));
    if (rl.length) h += '<div class="qd-route"><h4>Route</h4>' + rl.map(function (r) { return '<div><span>' + e(r[0]) + ':</span> ' + e(r[1]) + '</div>'; }).join('') + '</div>';
    h += '<table class="qd-lines"><thead><tr><th>Description</th><th class="r">Amount (R)</th></tr></thead><tbody>';
    v.lines.forEach(function (l) { h += '<tr><td>' + e(lineText(l)) + '</td><td class="r">' + e(plain(l.amount)) + '</td></tr>'; });
    h += '</tbody></table>';
    h += '<table class="qd-totals"><tr><td>Subtotal</td><td class="r">' + e(u.money(t.subtotal)) + '</td></tr>';
    h += t.vatEnabled ? '<tr><td>VAT (' + e(t.vatRate) + '%)</td><td class="r">' + e(u.money(t.vat)) + '</td></tr>' : '<tr><td>VAT</td><td class="r">Not charged</td></tr>';
    h += '<tr class="qd-grand"><td>TOTAL QUOTE</td><td class="r">' + e(u.money(t.total)) + '</td></tr></table>';
    if (v.notes) h += '<div class="qd-notes"><h4>Notes</h4>' + e(v.notes) + '</div>';
    if (v.bank) h += '<div class="qd-bank"><h4>Banking details</h4>' + [['Bank', v.bank.bankName], ['Account name', v.bank.accountName], ['Account no', v.bank.accountNumber], ['Branch code', v.bank.branchCode], ['Type', v.bank.accountType], ['Reference', v.bank.paymentReference || v.quoteNo]].filter(function (r) { return r[1]; }).map(function (r) { return '<div><span>' + e(r[0]) + ':</span> ' + e(r[1]) + '</div>'; }).join('') + '</div>';
    h += '<div class="qd-terms"><h4>Terms &amp; conditions</h4><ol>' + v.terms.map(function (x) { return '<li>' + e(x) + '</li>'; }).join('') + '</ol></div>';
    h += '<div class="qd-sign"><div><i></i>Customer acceptance (signature &amp; date)</div><div><i></i>' + e(v.co.name || 'TCS Towing') + ' representative</div></div>';
    if (v.footer) h += '<div class="qd-foot">' + e(v.footer) + '</div>';
    return h + '</div>';
  }
  function plain(n) { var c = Math.round((Number(n) || 0) * 100); return root.TCS.calc.fmtCents(c).replace(/^(-?)R/, '$1'); }

  // ------------------------------------------------------------ PDF
  function sanitize(s) {
    return String(s == null ? '' : s).replace(/[^\x20-\x7e\xa0-\xff]/g, function (c) {
      return { '\u2013': '-', '\u2014': '-', '\u2018': "'", '\u2019': "'", '\u201c': '"', '\u201d': '"', '\u2022': '*', '\u2026': '...' }[c] || '?';
    });
  }
  function dataUrlToBytes(d) {
    var b64 = d.split(',')[1] || '';
    var bin = atob(b64), out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  async function pdf(q, opts) {
    var P = root.PDFLib;
    if (!P) throw new Error('PDF library not loaded');
    var u = U(), v = view(q, opts), t = v.totals;
    var doc = await P.PDFDocument.create();
    var font = await doc.embedFont(P.StandardFonts.Helvetica);
    var bold = await doc.embedFont(P.StandardFonts.HelveticaBold);
    var ital = await doc.embedFont(P.StandardFonts.HelveticaOblique);
    var W = 595.28, H = 841.89, M = 40, CW = W - 2 * M;
    var navy = P.rgb(0.043, 0.106, 0.2), red = P.rgb(0.84, 0.1, 0.12), grey = P.rgb(0.38, 0.43, 0.5), rule = P.rgb(0.84, 0.86, 0.9), black = P.rgb(0.08, 0.1, 0.14), white = P.rgb(1, 1, 1), light = P.rgb(0.95, 0.96, 0.98);
    var pages = [], page, y;
    function newPage() {
      page = doc.addPage([W, H]); pages.push(page); y = H - M;
      if (v.isDraft) page.drawText('DRAFT', { x: 130, y: 300, size: 140, font: bold, color: P.rgb(0.9, 0.9, 0.92), rotate: P.degrees(35) });
    }
    function w(str, size, f) { return (f || font).widthOfTextAtSize(sanitize(str), size); }
    function text(str, x, yy, o) {
      o = o || {}; var size = o.size || 10, f = o.font || font, s = sanitize(str);
      if (o.align === 'right') x = x - f.widthOfTextAtSize(s, size);
      else if (o.align === 'center') x = x - f.widthOfTextAtSize(s, size) / 2;
      page.drawText(s, { x: x, y: yy, size: size, font: f, color: o.color || black });
    }
    function wrap(str, maxW, size, f) {
      var words = sanitize(str).split(/\s+/), lines = [], cur = '';
      words.forEach(function (word) {
        while (f.widthOfTextAtSize(word, size) > maxW) { // very long token: hard split
          var k = word.length; while (k > 1 && f.widthOfTextAtSize(word.slice(0, k), size) > maxW) k--;
          if (cur) { lines.push(cur); cur = ''; }
          lines.push(word.slice(0, k)); word = word.slice(k);
        }
        var test = cur ? cur + ' ' + word : word;
        if (f.widthOfTextAtSize(test, size) <= maxW) cur = test; else { if (cur) lines.push(cur); cur = word; }
      });
      if (cur) lines.push(cur);
      return lines.length ? lines : [''];
    }
    function need(h) { if (y - h < M + 24) newPage(); }
    function para(str, x, maxW, size, f, color, lead) {
      lead = lead || size + 3;
      wrap(str, maxW, size, f || font).forEach(function (l) { need(lead); text(l, x, y - size, { size: size, font: f || font, color: color }); y -= lead; });
    }

    newPage();
    // header: logo or name on the left, contact block on the right
    var headTop = y, leftH = 0;
    var logoOk = false;
    if (v.co.logo) {
      try {
        var bytes = dataUrlToBytes(v.co.logo);
        var img = /^data:image\/png/.test(v.co.logo) ? await doc.embedPng(bytes) : await doc.embedJpg(bytes);
        var sc = Math.min(190 / img.width, 56 / img.height);
        page.drawImage(img, { x: M, y: y - img.height * sc, width: img.width * sc, height: img.height * sc });
        leftH = img.height * sc; logoOk = true;
      } catch (e) { logoOk = false; }
    }
    if (!logoOk) {
      text(v.co.name || 'TCS Towing', M, y - 22, { size: 22, font: bold, color: navy }); leftH = 26;
      if (v.co.tagline) { text(v.co.tagline.toUpperCase(), M, y - 38, { size: 8, font: bold, color: red }); leftH = 42; }
    }
    var cy = headTop;
    companyLines(v.co).forEach(function (l, i) { text(l, W - M, cy - 9, { size: 8.5, align: 'right', color: grey }); cy -= 11; });
    y = Math.min(headTop - leftH, cy) - 14;
    page.drawLine({ start: { x: M, y: y }, end: { x: W - M, y: y }, thickness: 2, color: navy });
    y -= 26;
    // title + meta
    text('QUOTATION', M, y, { size: 24, font: bold, color: red });
    var my = y + 12;
    [['Quote no', v.quoteNo, true], ['Date', u.fmtDate(v.issue)], ['Valid until', u.fmtDate(v.valid)]].forEach(function (r) {
      text(r[0], W - M - 150, my, { size: 9, color: grey }); text(r[1], W - M, my, { size: 10, font: r[2] ? bold : font, align: 'right' }); my -= 14;
    });
    y -= 34;
    // customer + vehicle
    var colW = (CW - 20) / 2, top = y, yl = y, yr = y;
    function block(title, lines, x, yy) {
      text(title.toUpperCase(), x, yy - 9, { size: 8, font: bold, color: red }); yy -= 16;
      lines.forEach(function (l, i) { wrap(l, colW, 9.5, i === 0 ? bold : font).forEach(function (ln) { text(ln, x, yy - 9, { size: 9.5, font: i === 0 ? bold : font }); yy -= 12.5; }); });
      return yy;
    }
    yl = block('Customer', customerLines(v.customer), M, top);
    yr = block('Vehicle', vehicleLines(v.vehicle), M + colW + 20, top);
    y = Math.min(yl, yr) - 4;
    // route
    var rl = routeLines(v.route, Object.assign({}, t, { showDistance: v.displayMode === 'detailed' }));
    if (rl.length) {
      var rh = 24; rl.forEach(function (r) { rh += wrap(r[1], CW - 110, 9.5, font).length * 12.5; });
      need(rh + 8);
      page.drawRectangle({ x: M, y: y - rh, width: CW, height: rh, color: light });
      var ry = y - 6;
      text('ROUTE', M + 10, ry - 9, { size: 8, font: bold, color: red }); ry -= 16;
      rl.forEach(function (r) { text(r[0] + ':', M + 10, ry - 9, { size: 9, color: grey }); wrap(r[1], CW - 110, 9.5, font).forEach(function (ln) { text(ln, M + 100, ry - 9, { size: 9.5 }); ry -= 12.5; }); });
      y -= rh + 14;
    }
    // line items
    need(40);
    page.drawRectangle({ x: M, y: y - 20, width: CW, height: 20, color: navy });
    text('Description', M + 8, y - 14, { size: 9.5, font: bold, color: white });
    text('Amount (R)', W - M - 8, y - 14, { size: 9.5, font: bold, color: white, align: 'right' });
    y -= 20;
    v.lines.forEach(function (l, i) {
      var ls = wrap(lineText(l), CW - 120, 9.5, font), rh2 = ls.length * 12.5 + 6;
      need(rh2);
      if (i % 2 === 1) page.drawRectangle({ x: M, y: y - rh2, width: CW, height: rh2, color: light });
      ls.forEach(function (ln, k) { text(ln, M + 8, y - 12 - k * 12.5, { size: 9.5 }); });
      text(plain(l.amount), W - M - 8, y - 12, { size: 9.5, align: 'right' });
      y -= rh2;
    });
    page.drawLine({ start: { x: M, y: y }, end: { x: W - M, y: y }, thickness: 0.8, color: rule });
    y -= 6;
    // totals
    need(76);
    var tx = W - M - 200;
    function trow(label, val, o) { o = o || {}; text(label, tx + 8, y - 13, { size: 10, font: o.bold ? bold : font, color: o.color }); text(val, W - M - 8, y - 13, { size: 10, font: o.bold ? bold : font, align: 'right', color: o.color }); y -= 16; }
    trow('Subtotal', u.money(t.subtotal));
    trow(t.vatEnabled ? 'VAT (' + t.vatRate + '%)' : 'VAT', t.vatEnabled ? u.money(t.vat) : 'Not charged');
    page.drawRectangle({ x: tx, y: y - 24, width: 200, height: 24, color: navy });
    text('TOTAL QUOTE', tx + 8, y - 16, { size: 11, font: bold, color: white });
    text(u.money(t.total), W - M - 8, y - 16, { size: 12, font: bold, color: white, align: 'right' });
    y -= 32;
    // notes, bank, terms
    if (v.notes) { need(40); text('NOTES', M, y - 9, { size: 8, font: bold, color: red }); y -= 16; para(v.notes, M, CW, 9, font, black); y -= 6; }
    if (v.bank) {
      var rows = [['Bank', v.bank.bankName], ['Account name', v.bank.accountName], ['Account no', v.bank.accountNumber], ['Branch code', v.bank.branchCode], ['Type', v.bank.accountType], ['Reference', v.bank.paymentReference || v.quoteNo]].filter(function (r) { return r[1]; });
      need(rows.length * 17 + 36);
      text('BANKING DETAILS', M, y - 9, { size: 9, font: bold, color: red }); y -= 24;
      rows.forEach(function (r) { text(r[0] + ':', M, y - 9, { size: 9, color: grey }); text(r[1], M + 80, y - 9, { size: 9 }); y -= 17; });
      y -= 14;
    }
    need(60);
    text('TERMS & CONDITIONS', M, y - 9, { size: 8, font: bold, color: red }); y -= 16;
    v.terms.forEach(function (tm, i) { var ls = wrap(tm, CW - 16, 8.5, font); need(ls.length * 11.5); text((i + 1) + '.', M, y - 8.5, { size: 8.5, color: grey }); ls.forEach(function (ln) { text(ln, M + 16, y - 8.5, { size: 8.5 }); y -= 11.5; }); });
    y -= 6;
    // signatures
    need(52);
    y -= 26;
    page.drawLine({ start: { x: M, y: y }, end: { x: M + 220, y: y }, thickness: 0.8, color: black });
    page.drawLine({ start: { x: W - M - 220, y: y }, end: { x: W - M, y: y }, thickness: 0.8, color: black });
    text('Customer acceptance (signature & date)', M, y - 11, { size: 8, color: grey });
    text((v.co.name || 'TCS Towing') + ' representative', W - M - 220, y - 11, { size: 8, color: grey });
    y -= 14;
    // footers on every page
    pages.forEach(function (pg, i) {
      page = pg;
      if (i === pages.length - 1 && v.footer) text(v.footer, W / 2, M + 14, { size: 10, font: ital, color: red, align: 'center' });
      text((v.co.name || 'TCS Towing') + '  |  ' + v.quoteNo, M, M - 6, { size: 7.5, color: grey });
      text('Page ' + (i + 1) + ' of ' + pages.length, W - M, M - 6, { size: 7.5, color: grey, align: 'right' });
    });
    doc.setTitle('Quotation ' + v.quoteNo); doc.setSubject('Towing quotation'); doc.setProducer('TCS Quote'); doc.setCreator('TCS Quote');
    return doc.save();
  }

  root.TCS = root.TCS || {};
  root.TCS.doc = { view: view, html: html, pdf: pdf, sanitize: sanitize };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.TCS.doc;
})(typeof window !== 'undefined' ? window : globalThis);
