/* TCS Quote - price calculation. Shared by the app and (as an identical copy) by the API. */
(function (root) {
  'use strict';
  // BEGIN CALC
  function num(v) {
    var x = Number(typeof v === 'string' ? v.replace(/\s/g, '').replace(',', '.') : v);
    return isFinite(x) ? x : 0;
  }
  function clamp(x, lo, hi) { return Math.min(hi, Math.max(lo, x)); }
  function toCents(v) { return Math.round(clamp(num(v), 0, 10000000) * 100); }
  function fmtCents(c) {
    var neg = c < 0; c = Math.abs(c);
    var s = String(Math.floor(c / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    var d = String(c % 100); if (d.length < 2) d = '0' + d;
    return (neg ? '-' : '') + 'R' + s + '.' + d;
  }
  function cleanLabel(v, fallback) { var s = String(v == null ? '' : v).trim().slice(0, 80); return s || fallback; }
  function calcQuote(input) {
    var p = (input && input.pricing) || {};
    var rt = (input && input.route) || {};
    var errors = [];
    var kmLoaded = clamp(num(rt.kmLoaded), 0, 5000);
    var kmDead = clamp(num(rt.kmDead), 0, 5000);
    var kmReturn = clamp(num(rt.kmReturn), 0, 5000);
    var billableKm = Math.round((kmLoaded + (rt.includeDead === true ? kmDead : 0) + (rt.includeReturn === true ? kmReturn : 0)) * 10) / 10;
    var perKm = toCents(p.perKm);
    var lines = [];
    var sum = 0;
    function add(key, label, detail, cents) {
      if (!cents) return;
      lines.push({ key: key, label: label, detail: detail || '', amount: cents / 100 });
      sum += cents;
    }
    add('callout', 'Call-out fee', '', toCents(p.callout));
    add('distance', 'Distance charge', billableKm + ' km \u00d7 ' + fmtCents(perKm), Math.round(perKm * billableKm));
    add('loading', 'Loading fee', '', toCents(p.loading));
    add('winch', 'Winch / recovery fee', '', toCents(p.winch));
    var waitH = clamp(num(p.waitingHours), 0, 200);
    var waitRate = toCents(p.waitingRate);
    add('waiting', 'Waiting time', waitH + ' h \u00d7 ' + fmtCents(waitRate), Math.round(waitH * waitRate));
    var pct = clamp(num(p.afterHoursPercent), 0, 100);
    add('afterhours', cleanLabel(p.afterHoursLabel, 'After-hours surcharge'), pct + '%', Math.round(sum * pct / 100));
    var minimum = toCents(p.minimum);
    if (sum > 0 && sum < minimum) add('minimum', 'Minimum charge adjustment', 'Minimum ' + fmtCents(minimum), minimum - sum);
    add('toll', 'Toll fees', '', toCents(p.toll));
    var extras = Array.isArray(p.extras) ? p.extras.slice(0, 20) : [];
    for (var i = 0; i < extras.length; i++) {
      add('extra', cleanLabel(extras[i] && extras[i].label, 'Additional charge'), '', toCents(extras[i] && extras[i].amount));
    }
    var discount = toCents(p.discount);
    if (discount > sum) { errors.push('Discount is more than the quote amount.'); discount = sum; }
    add('discount', cleanLabel(p.discountLabel, 'Discount'), '', -discount);
    var vatEnabled = p.vatEnabled === true;
    var vatRate = clamp(num(p.vatRate), 0, 100);
    var vat = vatEnabled ? Math.round(sum * vatRate / 100) : 0;
    return {
      lines: lines,
      billableKm: billableKm,
      subtotal: sum / 100,
      vatEnabled: vatEnabled,
      vatRate: vatRate,
      vat: vat / 100,
      total: (sum + vat) / 100,
      errors: errors
    };
  }
  // END CALC
  var api = { calcQuote: calcQuote, fmtCents: fmtCents, toCents: toCents, num: num, clamp: clamp };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.TCS = root.TCS || {};
  root.TCS.calc = api;
})(typeof window !== 'undefined' ? window : globalThis);
