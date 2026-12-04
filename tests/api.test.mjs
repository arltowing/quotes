// Run: node tests/harness/build-api.mjs && node tests/api.test.mjs
// Exercises the real quote-api.ts routes and SQL (on SQLite via a test shim). Not a substitute for a test on real Neon.
import assert from 'node:assert/strict';
import fs from 'node:fs';
process.env.TCSQ_APP_ORIGIN = 'https://quotes.example.test';
const { runSchema } = await import('./harness/shims/neon.mjs');
runSchema(fs.readFileSync(new URL('../database/TCSQ_SCHEMA.sql', import.meta.url), 'utf8'));
const { default: app } = await import('./harness/quote-api.built.mjs');

const BASE = 'http://api.test';
async function call(method, path, { token, body, origin } = {}) {
  const headers = {};
  if (token) headers.authorization = 'Bearer ' + token;
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (origin) headers.origin = origin;
  const res = await app.fetch(new Request(BASE + path, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined }));
  const text = await res.text();
  let json; try { json = JSON.parse(text); } catch (e) { json = null; }
  return { status: res.status, json, text, headers: res.headers };
}
const login = async (email) => (await call('POST', '/api/auth/google', { body: { credential: 'test:' + email } }));
let n = 0; const ok = (m) => console.log('  ok', ++n, m);

// ---- auth
assert.equal((await call('GET', '/api/quotes')).status, 401); ok('no token -> 401');
assert.equal((await call('POST', '/api/auth/google', { body: { credential: 'bogus' } })).status, 401); ok('bad Google credential rejected');
let r = await login('stranger@gmail.com'); assert.equal(r.status, 403); ok('Google account not on allow-list rejected');
r = await login('janes.vanwyk@gmail.com'); assert.equal(r.status, 200); const owner = r.json.sessionToken; assert.equal(r.json.user.role, 'owner'); ok('owner login');
assert.equal((await call('GET', '/api/auth/session', { token: owner })).json.authenticated, true); ok('session check');
assert.equal((await call('GET', '/api/health')).json.ok, true); ok('health');
r = await call('GET', '/api/health', { origin: 'https://quotes.example.test' }); assert.equal(r.headers.get('access-control-allow-origin'), 'https://quotes.example.test'); ok('CORS allows the app origin');

// ---- users
r = await call('POST', '/api/users', { token: owner, body: { email: 'Staff@Gmail.com', role: 'staff' } }); assert.equal(r.status, 200);
const staffUser = r.json.user; ok('owner adds staff user');
const staff = (await login('staff@gmail.com')).json.sessionToken; assert.ok(staff); ok('staff can now sign in');
assert.equal((await call('GET', '/api/users', { token: staff })).status, 403); ok('staff cannot list users');
assert.equal((await call('PUT', '/api/settings', { token: staff, body: { company: { name: 'X' } } })).status, 403); ok('staff cannot change settings');
assert.equal((await call('GET', '/api/export/backup', { token: staff })).status, 403); ok('staff cannot export backup');
r = await call('PATCH', '/api/users/1', { token: owner, body: { status: 'disabled' } }); assert.equal(r.status, 409); ok('owner cannot disable own account');

// ---- settings
r = await call('GET', '/api/settings', { token: staff }); assert.equal(r.json.quote.prefix, 'TCS-Q'); assert.equal(r.json.rates.perKm, 0); ok('default settings returned (no invented prices)');
r = await call('PUT', '/api/settings', { token: owner, body: {
  company: { name: 'TCS Towing', phone: '082 000 0000', email: 'info@example.test', address: 'Vanderbijlpark' },
  base: { address: 'Vanderbijlpark' }, rates: { callout: '450', perKm: 18, loading: 350, winch: 600, waitingPerHour: 200, afterHoursPercent: 25, minimum: 700 },
  vat: { registered: true, rate: 15 }, quote: { prefix: 'tcs-q!!', validityDays: 7 }, bank: { bankName: 'Test Bank', accountNumber: '123' },
} });
assert.equal(r.status, 200); assert.equal(r.json.rates.callout, 450); assert.equal(r.json.quote.prefix, 'tcs-q'); assert.equal(r.json.vat.registered, true); ok('owner saves settings (values sanitised)');
r = await call('PUT', '/api/settings', { token: owner, body: { company: { logo: 'javascript:alert(1)' } } }); assert.equal(r.status, 400); ok('malicious logo value rejected');
await call('PUT', '/api/settings', { token: owner, body: { quote: { prefix: 'TCS-Q', showBankOnPdf: true } } });

// ---- quote: create
const quoteBody = (extra = {}) => ({
  clientRef: 'ref-' + Math.random().toString(36).slice(2),
  customer: { name: 'John Smith', phone: '082 000 0000', email: 'john@example.com' },
  vehicle: { registration: 'abc 123 gp', make: 'Toyota', model: 'Hilux', type: 'SUV / Bakkie', condition: 'Non-running', winch: true },
  route: { pickup: '12 Main Road, Vanderbijlpark', destination: '45 Industrial Road, Johannesburg', kmLoaded: 86, includeDead: false, includeReturn: false },
  pricing: { callout: 450, perKm: 18, loading: 350, toll: 120, vatEnabled: true, vatRate: 15 }, notes: 'test', ...extra,
});
const qb = quoteBody();
r = await call('POST', '/api/quotes', { token: staff, body: qb }); assert.equal(r.status, 200);
let q = r.json.quote;
assert.equal(q.total, 2838.2); assert.equal(q.status, 'Draft'); assert.match(q.quoteNo, /^TCS-Q-\d{4}-0001$/); assert.equal(q.vehicle.registration, 'ABC 123 GP'); ok('quote created; server recomputed total R2,838.20; number ' + q.quoteNo);
r = await call('POST', '/api/quotes', { token: staff, body: qb }); assert.equal(r.json.duplicate, true); assert.equal(r.json.quote.id, q.id); ok('same clientRef (offline retry) does not create a second quote');
const second = (await call('POST', '/api/quotes', { token: staff, body: quoteBody({ customer: { name: 'John S', phone: '+27 82 000 0000' } }) })).json.quote;
assert.match(second.quoteNo, /-0002$/); ok('second quote gets next number');
r = await call('GET', '/api/customers', { token: staff }); assert.equal(r.json.length, 1); assert.equal(r.json[0].name, 'John Smith'); ok('customer saved once; same phone in another format reuses the record');
// tamper: client sends fake total -> ignored
r = await call('POST', '/api/quotes', { token: staff, body: quoteBody({ total: 1, totals: { total: 1 } }) }); assert.equal(r.json.quote.total, 2838.2); ok('client cannot dictate the total');
assert.equal((await call('POST', '/api/quotes', { token: staff, body: quoteBody({ customer: { name: '' } }) })).status, 400); ok('missing customer name rejected');
assert.equal((await call('POST', '/api/quotes', { token: staff, body: quoteBody({ pricing: { callout: 100, discount: 999 } }) })).status, 400); ok('discount above total rejected');
assert.equal((await call('POST', '/api/quotes', { token: staff, body: quoteBody({ customer: { name: 'A', email: 'nope' } }) })).status, 400); ok('invalid email rejected');

// ---- edit draft
r = await call('PUT', '/api/quotes/' + q.id, { token: staff, body: quoteBody({ route: { pickup: 'A', destination: 'B', kmLoaded: 100 }, pricing: { callout: 450, perKm: 18, loading: 0, toll: 0, vatEnabled: false } }) });
assert.equal(r.status, 200); assert.equal(r.json.quote.total, 2250); assert.equal(r.json.quote.quoteNo, q.quoteNo); ok('draft edited, number unchanged, total recomputed');

// ---- send (finalise)
r = await call('POST', `/api/quotes/${q.id}/share`, { token: staff }); assert.equal(r.status, 200);
q = r.json.quote; const url = r.json.url;
assert.equal(q.status, 'Sent'); assert.ok(q.issueDate && q.validUntil > q.issueDate); assert.match(url, /^https:\/\/quotes\.example\.test\/q\.html\?t=[a-f0-9]{64}$/); assert.equal(q.company.name, 'TCS Towing'); assert.ok(q.company.bank, 'bank snapshot on staff copy'); ok('quote finalised and link created; company details snapshotted');
const token = url.split('t=')[1];
r = await call('PUT', '/api/quotes/' + q.id, { token: staff, body: quoteBody() }); assert.equal(r.status, 409); ok('sent quote is locked against edits');
r = await call('DELETE', '/api/quotes/' + q.id, { token: staff }); assert.equal(r.status, 409); ok('sent quote cannot be deleted');
const url2 = (await call('POST', `/api/quotes/${q.id}/share`, { token: staff })).json.url; assert.equal(url2, url); ok('sharing again returns the same link');
const url3 = (await call('POST', `/api/quotes/${q.id}/share?rotate=1`, { token: staff })).json.url; assert.notEqual(url3, url); ok('link can be reset');
assert.equal((await call('GET', '/api/public/quote/' + token)).status, 404); ok('old link stops working after reset');
const t2 = url3.split('t=')[1];

// ---- public link
r = await call('GET', '/api/public/quote/' + t2); assert.equal(r.status, 200);
const pub = r.json; assert.equal(pub.quoteNo, q.quoteNo); assert.equal(pub.canRespond, true); assert.equal(pub.company.bank, undefined); assert.equal(pub.customer.idNumber, undefined); assert.equal(pub.total, undefined);
assert.ok(!r.text.includes('Test Bank') && !r.text.includes('createdBy') && !r.text.includes('staff@gmail.com')); ok('public view works and exposes no bank details, staff emails or ID numbers');
assert.equal((await call('GET', '/api/public/quote/' + 'a'.repeat(64))).status, 404); assert.equal((await call('GET', '/api/public/quote/abc')).status, 404); ok('guessing tokens fails');
assert.equal((await call('POST', `/api/public/quote/${t2}/respond`, { body: { action: 'accept', name: '' } })).status, 400); ok('acceptance needs a name');
r = await call('POST', `/api/public/quote/${t2}/respond`, { body: { action: 'accept', name: 'John Smith' } }); assert.equal(r.status, 200); assert.equal(r.json.quote.status, 'Accepted'); ok('customer accepts through the link');
assert.equal((await call('POST', `/api/public/quote/${t2}/respond`, { body: { action: 'decline', name: 'John Smith' } })).status, 409); ok('cannot respond twice');
r = await call('GET', '/api/quotes/' + q.id, { token: staff }); assert.equal(r.json.status, 'Accepted'); assert.match(r.json.respondedBy, /John Smith \(customer link\)/); ok('staff see who accepted');

// ---- second quote: decline -> revise -> supersede
const s2 = second;
await call('PUT', '/api/quotes/' + s2.id, { token: staff, body: quoteBody() });
await call('POST', `/api/quotes/${s2.id}/share`, { token: staff });
assert.equal((await call('POST', `/api/quotes/${s2.id}/status`, { token: staff, body: { status: 'Declined' } })).json.quote.status, 'Declined'); ok('staff mark declined');
r = await call('POST', `/api/quotes/${s2.id}/revise`, { token: staff }); assert.equal(r.status, 200);
const rev = r.json.quote; assert.match(rev.quoteNo, /-0002-R2$/); assert.equal(rev.status, 'Draft'); ok('revision created as ' + rev.quoteNo);
assert.equal((await call('POST', `/api/quotes/${rev.id}/share`, { token: staff })).status, 200);
assert.equal((await call('GET', '/api/quotes/' + s2.id, { token: staff })).json.status, 'Superseded'); ok('old revision superseded when the new one is sent');
assert.equal((await call('POST', `/api/quotes/${s2.id}/share`, { token: staff })).status, 409); ok('superseded quote cannot be shared');
assert.equal((await call('POST', `/api/quotes/${q.id}/revise`, { token: staff })).status, 409); ok('accepted quote cannot be revised');
assert.equal((await call('POST', `/api/quotes/${q.id}/status`, { token: staff, body: { status: 'Sent' } })).status, 409); ok('invalid status change refused');

// ---- zero-total, delete, restore
const empty = (await call('POST', '/api/quotes', { token: staff, body: quoteBody({ pricing: { vatEnabled: false }, route: { kmLoaded: 0 } }) })).json.quote;
assert.equal((await call('POST', `/api/quotes/${empty.id}/share`, { token: staff })).status, 400); ok('R0.00 quote cannot be sent');
assert.equal((await call('DELETE', '/api/quotes/' + empty.id, { token: staff })).status, 200);
r = await call('GET', '/api/quotes', { token: staff }); assert.ok(!r.json.find((x) => x.id === empty.id)); ok('draft deleted -> hidden from list');
assert.equal((await call('GET', '/api/quotes?deleted=1', { token: staff })).status, 403);
r = await call('GET', '/api/quotes?deleted=1', { token: owner }); assert.ok(r.json.find((x) => x.id === empty.id)); ok('owner sees recycle bin');
assert.equal((await call('POST', `/api/quotes/${empty.id}/restore`, { token: owner })).status, 200); ok('owner restores deleted draft');

// ---- list filters / search / expiry / stats
r = await call('GET', '/api/quotes?q=abc 123', { token: staff }); assert.ok(r.json.length >= 2); ok('search by registration');
r = await call('GET', '/api/quotes?q=' + encodeURIComponent('0001'), { token: staff }); assert.equal(r.json.length, 1); ok('search by quote number');
r = await call('GET', '/api/quotes?status=Accepted', { token: staff }); assert.equal(r.json.length, 1); ok('filter by status');
// Force one quote to be past its validity date -> "Expired" computed, not stored
const { Pool } = await import('./harness/shims/neon.mjs'); const pool = new Pool();
await pool.query("update tcsq_quotes set valid_until='2020-01-01' where id=$1", [rev.id]);
r = await call('GET', '/api/quotes?status=Expired', { token: staff }); assert.equal(r.json.length, 1); assert.equal(r.json[0].status, 'Expired'); ok('quote past validity shows as Expired');
assert.equal((await call('GET', '/api/quotes?status=Sent', { token: staff })).json.length, 0); ok('expired quote not counted as open');
const pubExp = await call('POST', `/api/public/quote/${(await call('GET', '/api/quotes/' + rev.id, { token: staff })).json.shareUrl.split('t=')[1]}/respond`, { body: { action: 'accept', name: 'Late Customer' } });
assert.equal(pubExp.status, 409); ok('customer cannot accept an expired quote online');
r = await call('GET', '/api/stats', { token: staff }); assert.ok(r.json.counts.Accepted === 1 && r.json.counts.Expired === 1); assert.ok(r.json.monthAcceptedValue === 2250); ok('dashboard stats: ' + JSON.stringify(r.json.counts));

// ---- customers CRUD
r = await call('GET', '/api/customers?q=' + encodeURIComponent('082 000'), { token: staff }); assert.equal(r.json.length, 1); ok('customer search by part of the phone number (0xx format)');
const cust = (await call('GET', '/api/customers?q=smith', { token: staff })).json[0];
r = await call('PUT', '/api/customers/' + cust.id, { token: staff, body: { ...cust, company: 'Smith Transport', vatNumber: '4123456789' } }); assert.equal(r.json.customer.company, 'Smith Transport'); ok('customer edited');
r = await call('GET', '/api/quotes?customerId=' + cust.id, { token: staff }); assert.ok(r.json.length >= 3); ok('quotes by customer');
await call('POST', `/api/customers/${cust.id}/archive`, { token: staff, body: { archived: true } });
assert.equal((await call('GET', '/api/customers', { token: staff })).json.length, 0); ok('archived customer hidden');

// ---- exports
r = await call('GET', '/api/export/quotes.csv', { token: owner }); assert.equal(r.status, 200); assert.ok(r.text.includes('Quote No,Revision') && r.text.includes('John Smith')); ok('quotes CSV export');
await call('POST', '/api/quotes', { token: staff, body: quoteBody({ customer: { name: '=HYPERLINK("http://evil")', phone: '0821112222' } }) });
r = await call('GET', '/api/export/quotes.csv', { token: owner }); assert.ok(r.text.includes(`"'=HYPERLINK(""http://evil"")"`)); ok('CSV formula injection neutralised');
r = await call('GET', '/api/export/backup', { token: owner }); assert.equal(r.status, 200); assert.ok(r.json.quotes.length >= 5 && r.json.customers.length >= 1 && r.json.audit.length > 5); assert.ok(!('google_subject' in r.json.users[0])); ok('full JSON backup (' + r.json.quotes.length + ' quotes, ' + r.json.audit.length + ' audit rows)');

// ---- distance (stubbed map services)
const realFetch = globalThis.fetch;
globalThis.fetch = async (u) => {
  u = String(u);
  if (u.includes('/reverse')) { const la = u.match(/lat=([-\d.]+)/)[1], lo = u.match(/lon=([-\d.]+)/)[1]; return new Response(JSON.stringify({ display_name: 'Clicked place ' + la + ',' + lo + ', Vanderbijlpark, Emfuleni Local Municipality, Gauteng, 1911, South Africa' })); }
  if (u.includes('/search')) { const q = decodeURIComponent(u.split('q=')[1]); const lim = Number((u.match(/limit=(\d+)/) || [0, 1])[1]); if (q.includes('Nowhere')) return new Response('[]'); const n = q.length; return new Response(JSON.stringify(Array.from({ length: Math.min(lim, 3) }, (_, i) => ({ lat: String(-26 + n / 100 + i / 10), lon: String(27 + n / 100), display_name: 'Found ' + (i + 1) + ': ' + q })))); }
  if (u.includes('/route/v1/driving/')) { const withLine = u.includes('geometries=geojson'); return new Response(JSON.stringify({ routes: [{ distance: 86400, duration: 4500, ...(withLine ? { geometry: { coordinates: Array.from({ length: 400 }, (_, i) => [27.8 + i / 1000, -26.7 + i / 1000]) } } : {}) }] })); }
  throw new Error('unexpected fetch ' + u);
};
r = await call('POST', '/api/distance', { token: staff, body: { pickup: 'Vanderbijlpark', destination: 'Johannesburg', base: 'Base' } });
assert.equal(r.status, 200); assert.equal(r.json.loaded.km, 86.4); assert.equal(r.json.loaded.minutes, 75); assert.ok(r.json.dead && r.json.return); ok('distance: 3 legs from stubbed OSRM');
assert.ok(r.json.geo && r.json.geo.pickup && r.json.geo.destination && r.json.geo.base); assert.ok(r.json.geo.line.length > 50 && r.json.geo.line.length <= 145, 'line length ' + r.json.geo.line.length); assert.equal(r.json.loaded.line, undefined); assert.ok(Array.isArray(r.json.geo.line[0]) && Math.abs(r.json.geo.line[0][0] + 26.7) < 0.01); ok('distance: route line for the map, downsampled to ' + r.json.geo.line.length + ' points');
r = await call('POST', '/api/distance', { token: staff, body: { pickup: 'Nowhere', destination: 'Johannesburg' } }); assert.equal(r.status, 422); ok('unknown address gives a clear error');
r = await call('POST', '/api/geocode', { token: staff, body: { q: 'Main Road' } }); assert.equal(r.status, 200); assert.equal(r.json.results.length, 3); assert.ok(r.json.results[0].name.startsWith('Found 1')); ok('address search returns several choices');
assert.equal((await call('POST', '/api/geocode', { token: staff, body: { q: 'ab' } })).status, 400); ok('address search needs 3+ letters');
r = await call('POST', '/api/geocode', { token: staff, body: { q: 'Nowhere land' } }); assert.equal(r.json.results.length, 0); ok('no match gives an empty list');
r = await call('POST', '/api/reverse', { token: staff, body: { lat: -26.7123456, lon: 27.8312345 } }); assert.ok(r.json.name.includes('Clicked place -26.712346,27.831235')); ok('clicked map point -> address (coordinates rounded to 6 decimals)');
assert.equal((await call('POST', '/api/reverse', { token: staff, body: { lat: 'x', lon: 27 } })).status, 400); assert.equal((await call('POST', '/api/reverse', { token: staff, body: { lat: 95, lon: 27 } })).status, 400); ok('invalid map points are refused');
r = await call('POST', '/api/distance', { token: staff, body: { pickup: '', destination: 'Somewhere', pickupPoint: { lat: -26.7, lon: 27.85 }, destinationPoint: { lat: -26.2, lon: 28.04 } } });
assert.equal(r.status, 200); assert.deepEqual(r.json.geo.pickup, { lat: -26.7, lon: 27.85 }); assert.deepEqual(r.json.geo.destination, { lat: -26.2, lon: 28.04 }); assert.equal(r.json.places.pickup, '-26.7, 27.85'); assert.equal(r.json.places.destination, 'Somewhere'); ok('distance from two clicked map points (no address lookup needed)');
assert.equal((await call('POST', '/api/distance', { token: staff, body: { destination: 'x', pickupPoint: { lat: 200, lon: 1 } } })).status, 400); ok('distance refuses a bad map point');
for (const pth of ['/api/geocode', '/api/reverse']) assert.equal((await call('POST', pth, { body: { q: 'Main Road', lat: 1, lon: 1 } })).status, 401); ok('search and reverse need login');
globalThis.fetch = async () => { throw new Error('offline'); };
r = await call('POST', '/api/distance', { token: staff, body: { pickup: 'A', destination: 'B' } }); assert.equal(r.status, 502); ok('map service down -> asks staff to type km');
globalThis.fetch = realFetch;
assert.equal((await call('POST', '/api/distance', { body: { pickup: 'A', destination: 'B' } })).status, 401); ok('distance needs login');

// ---- disable user kills sessions
r = await call('PATCH', '/api/users/' + staffUser.id, { token: owner, body: { status: 'disabled' } }); assert.equal(r.status, 200);
assert.equal((await call('GET', '/api/quotes', { token: staff })).status, 401); assert.equal((await login('staff@gmail.com')).status, 403); ok('disabled user is locked out immediately');

// ---- logout
await call('POST', '/api/auth/logout', { token: owner }); assert.equal((await call('GET', '/api/auth/session', { token: owner })).status, 401); ok('logout revokes session');
console.log(`\nAPI tests passed (${n} checks)`);
