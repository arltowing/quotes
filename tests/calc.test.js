// Run: node tests/calc.test.js
const assert = require('assert');
const { calcQuote, fmtCents } = require('../web/calc.js');

// 1. The worked example agreed in the chat: R450 + 86 km x R18 + R350 + R120, VAT 15%
let r = calcQuote({
  route: { kmLoaded: 86 },
  pricing: { callout: 450, perKm: 18, loading: 350, toll: 120, vatEnabled: true, vatRate: 15 }
});
assert.strictEqual(r.subtotal, 2468);
assert.strictEqual(r.vat, 370.2);
assert.strictEqual(r.total, 2838.2);
assert.strictEqual(r.lines.length, 4);
console.log('example quote OK ->', fmtCents(Math.round(r.total * 100)));

// 2. No VAT
r = calcQuote({ route: { kmLoaded: 86 }, pricing: { callout: 450, perKm: 18, loading: 350, toll: 120, vatEnabled: false, vatRate: 15 } });
assert.strictEqual(r.total, 2468);

// 3. Dead + return km only count when included
r = calcQuote({ route: { kmDead: 10, kmLoaded: 40, kmReturn: 30, includeDead: true, includeReturn: false }, pricing: { perKm: 10 } });
assert.strictEqual(r.billableKm, 50); assert.strictEqual(r.total, 500);
r = calcQuote({ route: { kmDead: 10, kmLoaded: 40, kmReturn: 30, includeDead: true, includeReturn: true }, pricing: { perKm: 10 } });
assert.strictEqual(r.billableKm, 80); assert.strictEqual(r.total, 800);

// 4. Surcharge applies to service lines (not tolls); minimum charge tops up
r = calcQuote({ route: { kmLoaded: 10 }, pricing: { callout: 300, perKm: 10, afterHoursPercent: 50, toll: 100, minimum: 1000 } });
// service = 400, surcharge 200 => 600 < 1000 -> +400 minimum adjustment, then toll 100
assert.strictEqual(r.subtotal, 1100);
assert.ok(r.lines.some(l => l.key === 'minimum' && l.amount === 400));

// 5. Waiting time, extras, discount
r = calcQuote({ route: { kmLoaded: 0 }, pricing: { callout: 500, waitingHours: 1.5, waitingRate: 200, extras: [{ label: 'Gate fee', amount: 50 }], discount: 100 } });
assert.strictEqual(r.subtotal, 500 + 300 + 50 - 100);

// 6. Discount larger than the quote is capped and reported
r = calcQuote({ route: {}, pricing: { callout: 100, discount: 500 } });
assert.strictEqual(r.total, 0); assert.ok(r.errors.length === 1);

// 7. Rounding in cents, comma decimals from phone keyboards, hostile input
r = calcQuote({ route: { kmLoaded: '12,5' }, pricing: { perKm: '17,99', vatEnabled: true, vatRate: 15 } });
assert.strictEqual(r.subtotal, 224.88); // 12.5 * 17.99 = 224.875 -> 224.88
assert.strictEqual(r.vat, 33.73);
r = calcQuote({ route: { kmLoaded: 'abc' }, pricing: { callout: -50, perKm: null, vatEnabled: 'yes' } });
assert.strictEqual(r.total, 0); assert.strictEqual(r.vatEnabled, false);

// 8. Property check: total is always subtotal + vat in whole cents
for (let i = 0; i < 2000; i++) {
  const rnd = (m) => Math.round(Math.random() * m * 100) / 100;
  const q = calcQuote({
    route: { kmLoaded: rnd(400), kmDead: rnd(50), kmReturn: rnd(50), includeDead: Math.random() > .5, includeReturn: Math.random() > .5 },
    pricing: { callout: rnd(900), perKm: rnd(40), loading: rnd(500), winch: rnd(900), toll: rnd(300), waitingHours: rnd(5), waitingRate: rnd(400), afterHoursPercent: rnd(60), minimum: rnd(1500), discount: rnd(200), vatEnabled: Math.random() > .5, vatRate: 15 }
  });
  assert.strictEqual(Math.round(q.total * 100), Math.round(q.subtotal * 100) + Math.round(q.vat * 100));
  assert.ok(q.total >= 0);
}
console.log('calc tests passed');

// 9. The copy of the calculation inside the API must be identical to the one the app uses
const fs = require('fs');
const block = (f) => fs.readFileSync(f, 'utf8').split('// BEGIN CALC')[1].split('// END CALC')[0].split('\n').map((l) => l.trim()).filter(Boolean).join('\n');
assert.strictEqual(block(__dirname + '/../neon-function/quote-api.ts'), block(__dirname + '/../web/calc.js'));
console.log('API and web calculation blocks are identical');
