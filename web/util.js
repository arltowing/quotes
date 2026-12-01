/* TCS Quote - small helpers */
(function (root) {
  'use strict';
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
  }
  function money(n) { return root.TCS.calc.fmtCents(Math.round((Number(n) || 0) * 100)); }
  function fmtDate(v) {
    if (!v) return '';
    var s = String(v);
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
    if (m) return Number(m[3]) + ' ' + MONTHS[Number(m[2]) - 1] + ' ' + m[1];
    var d = new Date(s);
    if (isNaN(d)) return s;
    var parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Johannesburg', day: 'numeric', month: 'short', year: 'numeric' }).format(d);
    return parts;
  }
  function fmtDateTime(v) {
    if (!v) return '';
    var d = new Date(v); if (isNaN(d)) return String(v);
    return new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Johannesburg', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(d);
  }
  function todaySA() { return new Date(Date.now() + 2 * 3600 * 1000).toISOString().slice(0, 10); } // South Africa is UTC+2 all year
  function addDays(iso, days) { var d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + days); return d.toISOString().slice(0, 10); }
  function uuid() {
    if (root.crypto && root.crypto.randomUUID) return root.crypto.randomUUID();
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) { var r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); });
  }
  function waNumber(v) {
    var d = String(v || '').replace(/\D/g, '');
    if (d.indexOf('00') === 0) d = d.slice(2);
    if (d.charAt(0) === '0' && d.length === 10) d = '27' + d.slice(1);
    return d.length >= 11 ? d : '';
  }
  function debounce(fn, ms) { var t; return function () { var a = arguments, self = this; clearTimeout(t); t = setTimeout(function () { fn.apply(self, a); }, ms); }; }
  function vehicleText(v) { v = v || {}; return [v.make, v.model].filter(Boolean).join(' ') || 'vehicle'; }
  function fileSafe(s) { return String(s || 'quote').replace(/[^A-Za-z0-9._-]+/g, '_'); }
  root.TCS = root.TCS || {};
  root.TCS.util = { esc: esc, money: money, fmtDate: fmtDate, fmtDateTime: fmtDateTime, todaySA: todaySA, addDays: addDays, uuid: uuid, waNumber: waNumber, debounce: debounce, vehicleText: vehicleText, fileSafe: fileSafe };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.TCS.util;
})(typeof window !== 'undefined' ? window : globalThis);
