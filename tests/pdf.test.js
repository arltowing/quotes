// Run: node tests/pdf.test.js  (writes tests/out/*.pdf)
const fs = require('fs'); const path = require('path'); const assert = require('assert');
global.PDFLib = require('/opt/oai-docgen/node_modules/pdf-lib');
global.atob = global.atob || ((s) => Buffer.from(s, 'base64').toString('binary'));
require('../web/calc.js'); require('../web/util.js'); const doc = require('../web/doc.js');
const { calcQuote } = require('../web/calc.js');
const inp = { route: { kmLoaded: 86 }, pricing: { callout: 450, perKm: 18, loading: 350, toll: 120, vatEnabled: true, vatRate: 15 } };
const c = calcQuote(inp);
const base = {
  quoteNo: 'TCS-Q-2026-0001', status: 'Sent', issueDate: '2026-12-01', validUntil: '2026-12-08',
  customer: { name: 'John Smith', phone: '082 000 0000', email: 'john@example.com', billingAddress: '12 Main Road, Vanderbijlpark' },
  vehicle: { registration: 'ABC 123 GP', make: 'Toyota', model: 'Hilux', type: 'SUV / Bakkie', condition: 'Non-running', winch: true },
  route: { pickup: '12 Main Road, Vanderbijlpark', destination: '45 Industrial Road, Johannesburg', serviceDate: '2026-12-02', serviceTime: '10:00', towVehicle: 'Flatbed' },
  lines: c.lines, totals: { subtotal: c.subtotal, vat: c.vat, total: c.total, vatEnabled: true, vatRate: 15, billableKm: c.billableKm }, notes: 'Gate code 1234 \u2013 call on arrival. Caf\u00e9 \u2192 test',
  company: { name: 'TCS Towing', tagline: 'We move you forward', phone: '082 000 0000', email: 'info@example.com', address: 'Vanderbijlpark', regNo: '2020/123456/07', vatNo: '4123456789', website: 'www.example.com',
    terms: ['Prices are estimates subject to final loading conditions.', 'Toll fees and waiting time are added where they apply.'], footer: 'Safe. Reliable. Professional.', validityDays: 7,
    bank: { bankName: 'Test Bank', accountName: 'TCS Towing', accountNumber: '1234567890', branchCode: '250655', accountType: 'Cheque' } },
};
fs.mkdirSync(__dirname + '/out', { recursive: true });
(async () => {
  let bytes = await doc.pdf(base);
  assert.ok(bytes.length > 1500 && Buffer.from(bytes.slice(0, 5)).toString() === '%PDF-');
  fs.writeFileSync(__dirname + '/out/sample1.pdf', bytes);
  // Draft + many lines + very long text => multi page, hard-wrapped tokens
  const many = Object.assign({}, base, { status: 'Draft', company: null, notes: 'X'.repeat(300) + ' ' + 'long note '.repeat(60),
    lines: Array.from({ length: 45 }, (_, i) => ({ key: 'extra', label: 'Additional charge ' + (i + 1) + ' with a longer description to wrap across the line width for testing purposes', detail: '', amount: 10.5 + i })) });
  bytes = await doc.pdf(many, { settings: { company: { name: 'TCS Towing', tagline: 'We move you forward', phone: '082 000 0000' }, quote: { terms: ['Term one.'], footer: 'Footer', validityDays: 7, showBankOnPdf: false }, bank: {} } });
  fs.writeFileSync(__dirname + '/out/sample2_draft_multipage.pdf', bytes);
  const pdfDoc = await PDFLib.PDFDocument.load(bytes); assert.ok(pdfDoc.getPageCount() >= 2);
  // HTML renderer escapes hostile content
  const h = doc.html(Object.assign({}, base, { customer: { name: '<img src=x onerror=alert(1)>' } }));
  assert.ok(!h.includes('<img src=x') && h.includes('&lt;img src=x'));
  console.log('pdf + html tests passed; pages in multipage sample:', pdfDoc.getPageCount());
})().catch((e) => { console.error(e); process.exit(1); });
