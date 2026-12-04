// @ts-nocheck
// TCS Quote Online - API (Neon Function, Hono + Neon PostgreSQL)
// Separate from the Marketplace API: own function name, own tcsq_ tables, own login allow-list.
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { Pool } from '@neondatabase/serverless';
import { createRemoteJWKSet, jwtVerify } from 'jose';

// ---------------------------------------------------------------- configuration
const DEFAULT_APP_ORIGIN = 'https://quotes.tcstowing.co.za'; // address of the web app (change with Deploy script -AppOrigin)
const APP_ORIGIN = ((typeof process !== 'undefined' && process.env && process.env.TCSQ_APP_ORIGIN) || DEFAULT_APP_ORIGIN).replace(/\/$/, '');
const ALLOWED_ORIGINS = [APP_ORIGIN, 'http://localhost:8080', 'http://127.0.0.1:8080'];
const GOOGLE_CLIENT_ID = '198199325577-hfl1sqsphebqtakesm40b7a82i0sv32t.apps.googleusercontent.com';
const SESSION_DAYS = 7;
const LINK_GRACE_DAYS = 30; // public quote link keeps working this long after the validity date
const GEOCODER_URL = (typeof process !== 'undefined' && process.env && process.env.TCSQ_GEOCODER_URL) || 'https://nominatim.openstreetmap.org/search';
const ROUTER_URL = (typeof process !== 'undefined' && process.env && process.env.TCSQ_ROUTER_URL) || 'https://router.project-osrm.org/route/v1/driving';

const app = new Hono();
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const googleJwks = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'));

app.use('*', cors({
  origin: (origin) => (ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0]),
  allowHeaders: ['Content-Type', 'Authorization'],
  allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  maxAge: 86400,
}));

// ---------------------------------------------------------------- helpers
class HttpError extends Error { constructor(status, message) { super(message); this.status = status; } }
const clean = (v, n = 300) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n);
const J = (v) => JSON.stringify(v == null ? null : v);
const ts = () => new Date().toISOString();
const newId = (p) => { const b = new Uint8Array(16); crypto.getRandomValues(b); return p + '_' + Array.from(b).map((x) => x.toString(16).padStart(2, '0')).join(''); };
const sha256 = async (v) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(v)))).map((x) => x.toString(16).padStart(2, '0')).join('');
const tokenValue = () => { const b = new Uint8Array(32); crypto.getRandomValues(b); return Array.from(b).map((x) => x.toString(16).padStart(2, '0')).join(''); };
const jsonCol = (v, fallback) => { if (v == null) return fallback; if (typeof v === 'string') { try { return JSON.parse(v); } catch (e) { return fallback; } } return v; };
const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));
function dateSA(d) { return new Date(d.getTime() + 2 * 3600 * 1000).toISOString().slice(0, 10); } // South Africa is UTC+2 all year (no daylight saving)
function todaySA() { return dateSA(new Date()); }
function addDays(iso, days) { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + days); return d.toISOString().slice(0, 10); }
function phoneNorm(v) { let d = String(v || '').replace(/\D/g, ''); if (d.startsWith('00')) d = d.slice(2); if (d.startsWith('0') && d.length === 10) d = '27' + d.slice(1); return d; }
function bool(v) { return v === true || v === 'true' || v === 1 || v === '1'; }

async function audit(user, action, entity, entityId, meta) {
  try {
    await pool.query('insert into tcsq_audit(user_email,action,entity,entity_id,meta,created_at) values($1,$2,$3,$4,$5,$6)',
      [user ? user.email : 'public', action, entity || null, entityId || null, J(meta || {}), ts()]);
  } catch (e) { console.error('audit failed', e && e.message); }
}

async function insertRow(table, obj) {
  const keys = Object.keys(obj);
  const vals = keys.map((k) => { const v = obj[k]; return v !== null && typeof v === 'object' && !(v instanceof Date) ? J(v) : v; });
  const sql = `insert into ${table} (${keys.join(',')}) values (${keys.map((_, i) => '$' + (i + 1)).join(',')}) returning *`;
  return (await pool.query(sql, vals)).rows[0];
}
async function updateRow(table, id, obj) {
  const keys = Object.keys(obj);
  const vals = keys.map((k) => { const v = obj[k]; return v !== null && typeof v === 'object' && !(v instanceof Date) ? J(v) : v; });
  vals.push(id);
  const sql = `update ${table} set ${keys.map((k, i) => k + '=$' + (i + 1)).join(',')} where id=$${keys.length + 1} returning *`;
  return (await pool.query(sql, vals)).rows[0];
}

// ---------------------------------------------------------------- price calculation (identical to web/calc.js)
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

// ---------------------------------------------------------------- settings
const DEFAULT_TERMS = [
  'Prices are estimates based on the information supplied and are subject to final loading conditions and vehicle accessibility.',
  'Toll fees, waiting time and additional charges are added where they apply.',
  'A deposit may be required before the job starts.',
  'By accepting this quotation you agree to our standard terms and conditions.',
];
const DEFAULT_SETTINGS = {
  company: { name: 'TCS Towing', tagline: 'We move you forward', regNo: '', vatNo: '', phone: '', phone2: '', email: '', address: '', website: '', logo: '' },
  base: { address: '' },
  rates: { callout: 0, perKm: 0, minimum: 0, loading: 0, winch: 0, waitingPerHour: 0, afterHoursPercent: 0, includeDead: true, includeReturn: true },
  vat: { registered: false, rate: 15 },
  quote: { prefix: 'TCS-Q', validityDays: 7, terms: DEFAULT_TERMS, footer: 'Safe. Reliable. Professional.', showBankOnPdf: false, displayMode: 'simple' },
  bank: { bankName: '', accountName: '', accountNumber: '', branchCode: '', accountType: '', paymentReference: '' },
  fleet: ['Flatbed', 'Rollback', 'Wheel-lift', 'Crane / heavy recovery', 'Lowbed'],
};
const SETTINGS_SPEC = {
  company: { name: ['s', 80], tagline: ['s', 120], regNo: ['s', 40], vatNo: ['s', 40], phone: ['s', 40], phone2: ['s', 40], email: ['s', 160], address: ['s', 300], website: ['s', 160], logo: ['logo'] },
  base: { address: ['s', 300] },
  rates: { callout: ['n', 0, 1000000], perKm: ['n', 0, 10000], minimum: ['n', 0, 1000000], loading: ['n', 0, 1000000], winch: ['n', 0, 1000000], waitingPerHour: ['n', 0, 100000], afterHoursPercent: ['n', 0, 100], includeDead: ['b'], includeReturn: ['b'] },
  vat: { registered: ['b'], rate: ['n', 0, 100] },
  quote: { prefix: ['prefix'], validityDays: ['n', 1, 90], terms: ['list', 8, 400], footer: ['s', 160], showBankOnPdf: ['b'], displayMode: ['s', 20] },
  bank: { bankName: ['s', 80], accountName: ['s', 80], accountNumber: ['s', 40], branchCode: ['s', 20], accountType: ['s', 40], paymentReference: ['s', 80] },
  fleet: ['list', 12, 60],
};
function sanitizeValue(spec, v, fallback) {
  const t = spec[0];
  if (t === 's') return clean(v, spec[1]);
  if (t === 'n') { const x = Number(typeof v === 'string' ? v.replace(',', '.') : v); return Number.isFinite(x) ? Math.min(spec[2], Math.max(spec[1], x)) : fallback; }
  if (t === 'b') return bool(v);
  if (t === 'prefix') { const p = String(v || '').replace(/[^A-Za-z0-9-]/g, '').slice(0, 12); return p || fallback; }
  if (t === 'list') return (Array.isArray(v) ? v : []).map((x) => clean(x, spec[2])).filter(Boolean).slice(0, spec[1]);
  if (t === 'logo') {
    if (v === '' || v == null) return '';
    const s = String(v);
    if (!/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(s) || s.length > 400000) throw new HttpError(400, 'Logo must be a PNG or JPEG under about 280 KB.');
    return s;
  }
  return fallback;
}
function mergeSettings(stored, patch) {
  const out = {};
  for (const sec of Object.keys(DEFAULT_SETTINGS)) {
    const def = DEFAULT_SETTINGS[sec];
    const cur = stored && stored[sec] !== undefined ? stored[sec] : def;
    const pat = patch ? patch[sec] : undefined;
    if (Array.isArray(def)) {
      out[sec] = pat !== undefined ? sanitizeValue(SETTINGS_SPEC[sec], pat, def) : (Array.isArray(cur) ? cur : def);
      continue;
    }
    out[sec] = {};
    for (const k of Object.keys(def)) {
      const base = cur && cur[k] !== undefined ? cur[k] : def[k];
      out[sec][k] = pat && pat[k] !== undefined ? sanitizeValue(SETTINGS_SPEC[sec][k], pat[k], base) : base;
    }
  }
  if (!out.quote.terms.length) out.quote.terms = DEFAULT_TERMS;
  return out;
}
async function loadSettings() {
  const r = await pool.query('select data from tcsq_settings where id=1');
  return mergeSettings(jsonCol(r.rows[0] && r.rows[0].data, {}), null);
}

// ---------------------------------------------------------------- auth
async function authUser(c) {
  const h = c.req.header('authorization') || '';
  if (!h.toLowerCase().startsWith('bearer ')) return null;
  const hash = await sha256(h.slice(7).trim());
  const r = await pool.query(
    "select u.id,u.email,u.display_name,u.role from tcsq_sessions s join tcsq_users u on u.id=s.user_id where s.token_hash=$1 and s.revoked_at is null and s.expires_at>$2 and u.status='active' limit 1",
    [hash, ts()]);
  return r.rows[0] || null;
}
async function requireUser(c) { const u = await authUser(c); if (!u) throw new HttpError(401, 'Unauthorized'); return u; }
async function requireOwner(c) { const u = await requireUser(c); if (u.role !== 'owner') throw new HttpError(403, 'Only the owner can do this'); return u; }
async function body(c) { try { return await c.req.json(); } catch (e) { throw new HttpError(400, 'Invalid request body'); } }

app.post('/api/auth/google', async (c) => {
  const b = await body(c);
  const credential = clean(b.credential, 10000);
  if (!credential) throw new HttpError(400, 'Google credential required');
  let verified;
  try {
    verified = await jwtVerify(credential, googleJwks, { audience: GOOGLE_CLIENT_ID, issuer: ['https://accounts.google.com', 'accounts.google.com'] });
  } catch (e) { throw new HttpError(401, 'Google sign-in verification failed'); }
  const email = clean(verified.payload.email, 320).toLowerCase();
  if (!email || verified.payload.email_verified !== true) throw new HttpError(403, 'Google email is not verified');
  const u = (await pool.query("select * from tcsq_users where lower(email)=$1 and status='active' limit 1", [email])).rows[0];
  if (!u) throw new HttpError(403, 'This Google account is not authorised for TCS Quote. Ask the owner to add you.');
  if (u.google_subject && u.google_subject !== verified.payload.sub) throw new HttpError(403, 'Google account does not match the registered user');
  await pool.query('update tcsq_users set google_subject=coalesce(google_subject,$2), last_login_at=$3 where id=$1', [u.id, verified.payload.sub, ts()]);
  const raw = tokenValue();
  await pool.query('insert into tcsq_sessions(id,user_id,token_hash,created_at,expires_at) values($1,$2,$3,$4,$5)',
    [newId('sess'), u.id, await sha256(raw), ts(), new Date(Date.now() + SESSION_DAYS * 86400000).toISOString()]);
  await audit(u, 'login', 'user', String(u.id), {});
  return c.json({ ok: true, sessionToken: raw, user: { email: u.email, role: u.role }, expiresInSeconds: SESSION_DAYS * 86400 });
});
app.get('/api/auth/session', async (c) => { const u = await requireUser(c); return c.json({ authenticated: true, email: u.email, role: u.role }); });
app.post('/api/auth/logout', async (c) => {
  const u = await requireUser(c);
  const hash = await sha256((c.req.header('authorization') || '').slice(7).trim());
  await pool.query('update tcsq_sessions set revoked_at=$2 where token_hash=$1', [hash, ts()]);
  await audit(u, 'logout', 'user', String(u.id), {});
  return c.json({ ok: true });
});

app.get('/api/health', async (c) => {
  try { const r = await pool.query('select 1 as ok'); return c.json({ ok: true, service: 'tcs-quote', build: '1.0', database: { ok: r.rows.length === 1 } }); }
  catch (e) { return c.json({ ok: false, service: 'tcs-quote', error: 'database unavailable' }, 503); }
});

// ---------------------------------------------------------------- settings routes
app.get('/api/settings', async (c) => { await requireUser(c); return c.json(await loadSettings()); });
app.put('/api/settings', async (c) => {
  const u = await requireOwner(c);
  const next = mergeSettings(await loadSettings(), await body(c));
  await pool.query('insert into tcsq_settings(id,data,updated_at,updated_by) values(1,$1,$2,$3) on conflict(id) do update set data=excluded.data, updated_at=excluded.updated_at, updated_by=excluded.updated_by',
    [J(next), ts(), u.email]);
  await audit(u, 'settings.update', 'settings', '1', {});
  return c.json(next);
});

// ---------------------------------------------------------------- customers
const mapCustomer = (r) => ({ id: r.id, name: r.name, company: r.company || '', phone: r.phone || '', email: r.email || '', idNumber: r.id_number || '', vatNumber: r.vat_number || '', billingAddress: r.billing_address || '', notes: r.notes || '', archived: Number(r.archived) === 1, createdAt: r.created_at, updatedAt: r.updated_at });
function readCustomer(b) {
  const c = {
    name: clean(b.name, 120), company: clean(b.company, 120), phone: clean(b.phone, 40), email: clean(b.email, 160),
    idNumber: clean(b.idNumber, 40), vatNumber: clean(b.vatNumber, 40), billingAddress: clean(b.billingAddress, 300),
  };
  if (!c.name) throw new HttpError(400, 'Customer name is required');
  if (c.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c.email)) throw new HttpError(400, 'Customer email is not valid');
  return c;
}
app.get('/api/customers', async (c) => {
  await requireUser(c);
  const q = clean(c.req.query('q'), 80).toLowerCase();
  const showArchived = c.req.query('archived') === '1';
  const vals = [showArchived ? 1 : 0];
  let sql = 'select * from tcsq_customers where archived=$1';
  if (q) {
    vals.push('%' + q + '%');
    const digits = q.replace(/\D/g, '').replace(/^0+/, '');
    if (digits.length >= 3) { vals.push('%' + digits + '%'); sql += ` and (lower(name) like $2 or lower(coalesce(company,'')) like $2 or lower(coalesce(email,'')) like $2 or coalesce(phone_norm,'') like $3)`; }
    else sql += ` and (lower(name) like $2 or lower(coalesce(company,'')) like $2 or lower(coalesce(email,'')) like $2)`;
  }
  sql += ' order by lower(name) limit 1000';
  return c.json((await pool.query(sql, vals)).rows.map(mapCustomer));
});
app.post('/api/customers', async (c) => {
  const u = await requireUser(c);
  const b = await body(c); const cu = readCustomer(b);
  const row = await insertRow('tcsq_customers', { id: newId('cust'), name: cu.name, company: cu.company, phone: cu.phone, phone_norm: phoneNorm(cu.phone), email: cu.email, id_number: cu.idNumber, vat_number: cu.vatNumber, billing_address: cu.billingAddress, notes: clean(b.notes, 500), created_by: u.email, created_at: ts(), updated_at: ts() });
  await audit(u, 'customer.create', 'customer', row.id, {});
  return c.json({ ok: true, customer: mapCustomer(row) });
});
app.put('/api/customers/:id', async (c) => {
  const u = await requireUser(c);
  const b = await body(c); const cu = readCustomer(b);
  const row = await updateRow('tcsq_customers', c.req.param('id'), { name: cu.name, company: cu.company, phone: cu.phone, phone_norm: phoneNorm(cu.phone), email: cu.email, id_number: cu.idNumber, vat_number: cu.vatNumber, billing_address: cu.billingAddress, notes: clean(b.notes, 500), updated_at: ts() });
  if (!row) throw new HttpError(404, 'Customer not found');
  await audit(u, 'customer.update', 'customer', row.id, {});
  return c.json({ ok: true, customer: mapCustomer(row) });
});
app.post('/api/customers/:id/archive', async (c) => {
  const u = await requireUser(c);
  const b = await body(c);
  const row = await updateRow('tcsq_customers', c.req.param('id'), { archived: bool(b.archived) ? 1 : 0, updated_at: ts() });
  if (!row) throw new HttpError(404, 'Customer not found');
  await audit(u, bool(b.archived) ? 'customer.archive' : 'customer.restore', 'customer', row.id, {});
  return c.json({ ok: true, customer: mapCustomer(row) });
});

// ---------------------------------------------------------------- quotes
const quoteNo = (prefix, year, seq, rev) => `${prefix}-${year}-${String(seq).padStart(4, '0')}${rev > 1 ? '-R' + rev : ''}`;
function effectiveStatus(r, today) { return r.status === 'Sent' && r.valid_until && r.valid_until < today ? 'Expired' : r.status; }
function mapQuote(r, today, full) {
  const customer = jsonCol(r.customer, {}); const vehicle = jsonCol(r.vehicle, {}); const route = jsonCol(r.route, {});
  const out = {
    id: r.id, quoteNo: r.quote_no, revision: Number(r.revision), status: effectiveStatus(r, today), baseStatus: r.status,
    customerId: r.customer_id || null, customer, vehicle, route,
    total: Number(r.total_amount), issueDate: r.issue_date || null, validUntil: r.valid_until || null,
    sentAt: r.sent_at || null, respondedAt: r.responded_at || null, respondedBy: r.responded_by || null,
    createdAt: r.created_at, updatedAt: r.updated_at, createdBy: r.created_by || '', deleted: !!r.deleted_at, revisionOf: r.revision_of || null,
  };
  if (full) {
    out.pricing = jsonCol(r.pricing, {}); out.lines = jsonCol(r.lines, []); out.totals = jsonCol(r.totals, {});
    out.notes = r.notes || ''; out.company = jsonCol(r.company, null);
    out.shareUrl = r.share_token && (!r.token_expires || r.token_expires >= today) ? `${APP_ORIGIN}/q.html?t=${r.share_token}` : null;
  }
  return out;
}
const QUOTE_STATUSES = ['Draft', 'Sent', 'Accepted', 'Declined', 'Expired', 'Cancelled', 'Superseded'];

function readQuoteBody(b) {
  const cu = b.customer || {};
  const customer = {
    name: clean(cu.name, 120), company: clean(cu.company, 120), phone: clean(cu.phone, 40), email: clean(cu.email, 160),
    idNumber: clean(cu.idNumber, 40), vatNumber: clean(cu.vatNumber, 40), billingAddress: clean(cu.billingAddress, 300),
  };
  if (!customer.name) throw new HttpError(400, 'Customer name is required');
  if (customer.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customer.email)) throw new HttpError(400, 'Customer email is not valid');
  const v = b.vehicle || {};
  const vehicle = {
    registration: clean(v.registration, 20).toUpperCase(), make: clean(v.make, 40), model: clean(v.model, 40), type: clean(v.type, 40),
    condition: clean(v.condition, 40), winch: bool(v.winch), wheelsLocked: bool(v.wheelsLocked), notes: clean(v.notes, 300),
  };
  const r = b.route || {};
  const km = (x) => Math.round(clamp(num(x), 0, 5000) * 10) / 10;
  const route = {
    pickup: clean(r.pickup, 300), destination: clean(r.destination, 300),
    serviceDate: isDate(r.serviceDate) ? r.serviceDate : '', serviceTime: /^\d{2}:\d{2}$/.test(String(r.serviceTime || '')) ? r.serviceTime : '',
    towVehicle: clean(r.towVehicle, 60), kmDead: km(r.kmDead), kmLoaded: km(r.kmLoaded), kmReturn: km(r.kmReturn),
    includeDead: bool(r.includeDead), includeReturn: bool(r.includeReturn),
    distanceSource: r.distanceSource === 'map' ? 'map' : 'manual', durationMinutes: Math.round(clamp(num(r.durationMinutes), 0, 5000)),
  };
  const p = b.pricing || {};
  const money = (x) => Math.round(clamp(num(x), 0, 10000000) * 100) / 100;
  const pricing = {
    callout: money(p.callout), perKm: money(p.perKm), loading: money(p.loading), winch: money(p.winch), toll: money(p.toll),
    waitingHours: Math.round(clamp(num(p.waitingHours), 0, 200) * 100) / 100, waitingRate: money(p.waitingRate),
    afterHoursPercent: clamp(num(p.afterHoursPercent), 0, 100), afterHoursLabel: clean(p.afterHoursLabel, 80), minimum: money(p.minimum),
    discount: money(p.discount), discountLabel: clean(p.discountLabel, 80),
    extras: (Array.isArray(p.extras) ? p.extras : []).slice(0, 20).map((e) => ({ label: clean(e && e.label, 80), amount: money(e && e.amount) })).filter((e) => e.amount > 0),
    vatEnabled: bool(p.vatEnabled), vatRate: clamp(num(p.vatRate), 0, 100),
    customerDisplay: ['simple', 'detailed', 'custom'].includes(p.customerDisplay) ? p.customerDisplay : 'detailed',
    visibleCharges: Array.isArray(p.visibleCharges) ? p.visibleCharges.filter((x) => ['callout','distance','loading','winch','waiting','afterhours','minimum','toll','extra','discount'].includes(x)).slice(0, 10) : [],
  };
  const calc = calcQuote({ pricing, route });
  if (calc.errors.length) throw new HttpError(400, calc.errors[0]);
  return { customer, vehicle, route, pricing, calc, notes: clean(b.notes, 500), saveCustomer: b.saveCustomer !== false };
}
async function resolveCustomerId(b, parsed, user) {
  if (b.customerId) {
    const r = await pool.query('select id from tcsq_customers where id=$1', [clean(b.customerId, 80)]);
    if (r.rows[0]) return r.rows[0].id;
  }
  if (!parsed.saveCustomer) return null;
  const norm = phoneNorm(parsed.customer.phone);
  if (norm) {
    const r = await pool.query('select id from tcsq_customers where phone_norm=$1 and archived=0 limit 1', [norm]);
    if (r.rows[0]) return r.rows[0].id;
  }
  const row = await insertRow('tcsq_customers', {
    id: newId('cust'), name: parsed.customer.name, company: parsed.customer.company, phone: parsed.customer.phone, phone_norm: norm,
    email: parsed.customer.email, id_number: parsed.customer.idNumber, vat_number: parsed.customer.vatNumber,
    billing_address: parsed.customer.billingAddress, created_by: user.email, created_at: ts(), updated_at: ts(),
  });
  await audit(user, 'customer.create', 'customer', row.id, { via: 'quote' });
  return row.id;
}
async function getQuoteRow(id) {
  const r = await pool.query('select * from tcsq_quotes where id=$1', [id]);
  if (!r.rows[0]) throw new HttpError(404, 'Quote not found');
  return r.rows[0];
}

app.get('/api/quotes', async (c) => {
  const u = await requireUser(c);
  const today = todaySA();
  const where = []; const vals = [];
  const p = (v) => { vals.push(v); return '$' + vals.length; };
  const wantDeleted = c.req.query('deleted') === '1';
  if (wantDeleted) { if (u.role !== 'owner') throw new HttpError(403, 'Only the owner can view deleted drafts'); where.push('deleted_at is not null'); }
  else where.push('deleted_at is null');
  const status = clean(c.req.query('status'), 20);
  if (status === 'Expired') where.push(`status='Sent' and valid_until < ${p(today)}`);
  else if (status === 'Sent') where.push(`status='Sent' and (valid_until is null or valid_until >= ${p(today)})`);
  else if (QUOTE_STATUSES.includes(status)) where.push(`status=${p(status)}`);
  const cust = clean(c.req.query('customerId'), 80);
  if (cust) where.push(`customer_id=${p(cust)}`);
  const q = clean(c.req.query('q'), 80).toLowerCase();
  if (q) {
    const like = p('%' + q + '%');
    where.push(`(lower(quote_no) like ${like} or lower(customer->>'name') like ${like} or lower(coalesce(customer->>'company','')) like ${like} or lower(coalesce(customer->>'phone','')) like ${like} or lower(coalesce(vehicle->>'registration','')) like ${like})`);
  }
  const from = clean(c.req.query('from'), 10), to = clean(c.req.query('to'), 10);
  if (isDate(from)) where.push(`created_at >= ${p(from + 'T00:00:00.000Z')}`);
  if (isDate(to)) where.push(`created_at <= ${p(to + 'T23:59:59.999Z')}`);
  const limit = Math.min(500, Math.max(1, Number(c.req.query('limit')) || 200));
  const sql = `select * from tcsq_quotes where ${where.join(' and ')} order by created_at desc limit ${limit}`;
  const rows = (await pool.query(sql, vals)).rows;
  return c.json(rows.map((r) => mapQuote(r, today, false)));
});

app.get('/api/quotes/:id', async (c) => {
  await requireUser(c);
  return c.json(mapQuote(await getQuoteRow(c.req.param('id')), todaySA(), true));
});

app.post('/api/quotes', async (c) => {
  const u = await requireUser(c);
  const b = await body(c);
  const clientRef = clean(b.clientRef, 64) || null;
  if (clientRef) {
    const dup = await pool.query('select * from tcsq_quotes where client_ref=$1', [clientRef]);
    if (dup.rows[0]) return c.json({ ok: true, duplicate: true, quote: mapQuote(dup.rows[0], todaySA(), true) });
  }
  const parsed = readQuoteBody(b);
  const customerId = await resolveCustomerId(b, parsed, u);
  const settings = await loadSettings();
  const year = Number(todaySA().slice(0, 4));
  const seq = (await pool.query('insert into tcsq_counters(year,last_seq) values($1,1) on conflict(year) do update set last_seq = tcsq_counters.last_seq + 1 returning last_seq', [year])).rows[0].last_seq;
  const row = await insertRow('tcsq_quotes', {
    id: newId('q'), client_ref: clientRef, year, seq: Number(seq), revision: 1, quote_no: quoteNo(settings.quote.prefix, year, Number(seq), 1), status: 'Draft',
    customer_id: customerId, customer: parsed.customer, vehicle: parsed.vehicle, route: parsed.route, pricing: parsed.pricing,
    lines: parsed.calc.lines, totals: { subtotal: parsed.calc.subtotal, vat: parsed.calc.vat, total: parsed.calc.total, vatEnabled: parsed.calc.vatEnabled, vatRate: parsed.calc.vatRate, billableKm: parsed.calc.billableKm },
    total_amount: parsed.calc.total, notes: parsed.notes, created_by: u.email, created_at: ts(), updated_at: ts(),
  });
  await audit(u, 'quote.create', 'quote', row.id, { quoteNo: row.quote_no });
  return c.json({ ok: true, quote: mapQuote(row, todaySA(), true) });
});

app.put('/api/quotes/:id', async (c) => {
  const u = await requireUser(c);
  const cur = await getQuoteRow(c.req.param('id'));
  if (cur.deleted_at) throw new HttpError(409, 'This quote was deleted');
  if (cur.status !== 'Draft') throw new HttpError(409, 'Only drafts can be edited. Use Revise to change an issued quote.');
  const b = await body(c);
  const parsed = readQuoteBody(b);
  const customerId = await resolveCustomerId(b, parsed, u);
  const row = await updateRow('tcsq_quotes', cur.id, {
    customer_id: customerId, customer: parsed.customer, vehicle: parsed.vehicle, route: parsed.route, pricing: parsed.pricing,
    lines: parsed.calc.lines, totals: { subtotal: parsed.calc.subtotal, vat: parsed.calc.vat, total: parsed.calc.total, vatEnabled: parsed.calc.vatEnabled, vatRate: parsed.calc.vatRate, billableKm: parsed.calc.billableKm },
    total_amount: parsed.calc.total, notes: parsed.notes, updated_at: ts(),
  });
  await audit(u, 'quote.update', 'quote', row.id, { quoteNo: row.quote_no });
  return c.json({ ok: true, quote: mapQuote(row, todaySA(), true) });
});

app.delete('/api/quotes/:id', async (c) => {
  const u = await requireUser(c);
  const cur = await getQuoteRow(c.req.param('id'));
  if (cur.status !== 'Draft') throw new HttpError(409, 'Only drafts can be deleted. Cancel an issued quote instead.');
  await updateRow('tcsq_quotes', cur.id, { deleted_at: ts(), updated_at: ts() });
  await audit(u, 'quote.delete', 'quote', cur.id, { quoteNo: cur.quote_no });
  return c.json({ ok: true });
});
app.post('/api/quotes/:id/restore', async (c) => {
  const u = await requireOwner(c);
  const cur = await getQuoteRow(c.req.param('id'));
  const row = await updateRow('tcsq_quotes', cur.id, { deleted_at: null, updated_at: ts() });
  await audit(u, 'quote.restore', 'quote', cur.id, { quoteNo: cur.quote_no });
  return c.json({ ok: true, quote: mapQuote(row, todaySA(), true) });
});

// Finalise (Draft -> Sent) and create / return the customer link.
app.post('/api/quotes/:id/share', async (c) => {
  const u = await requireUser(c);
  const today = todaySA();
  const cur = await getQuoteRow(c.req.param('id'));
  if (cur.deleted_at) throw new HttpError(409, 'This quote was deleted');
  if (cur.status === 'Cancelled' || cur.status === 'Superseded') throw new HttpError(409, `A ${cur.status.toLowerCase()} quote cannot be shared`);
  const rotate = c.req.query('rotate') === '1';
  let patch = {};
  if (cur.status === 'Draft') {
    if (!(Number(cur.total_amount) > 0)) throw new HttpError(400, 'The quote total must be more than R0.00 before it can be sent');
    const settings = await loadSettings();
    const valid = addDays(today, settings.quote.validityDays);
    patch = {
      status: 'Sent', issue_date: today, valid_until: valid, sent_at: ts(), share_token: tokenValue(), token_expires: addDays(valid, LINK_GRACE_DAYS),
      company: { ...settings.company, terms: settings.quote.terms, footer: settings.quote.footer, validityDays: settings.quote.validityDays, bank: settings.quote.showBankOnPdf ? settings.bank : null },
    };
  } else if (!cur.share_token || rotate || (cur.token_expires && cur.token_expires < today)) {
    patch = { share_token: tokenValue(), token_expires: addDays(cur.valid_until || today, LINK_GRACE_DAYS) };
  }
  patch.updated_at = ts();
  const row = await updateRow('tcsq_quotes', cur.id, patch);
  if (cur.status === 'Draft' && cur.revision_of) {
    await pool.query("update tcsq_quotes set status='Superseded', updated_at=$2 where id=$1 and status in ('Sent','Declined')", [cur.revision_of, ts()]);
  }
  await audit(u, cur.status === 'Draft' ? 'quote.send' : (rotate ? 'quote.link_reset' : 'quote.share'), 'quote', cur.id, { quoteNo: cur.quote_no });
  return c.json({ ok: true, quote: mapQuote(row, today, true), url: mapQuote(row, today, true).shareUrl });
});

const TRANSITIONS = { Sent: ['Accepted', 'Declined', 'Cancelled'], Accepted: ['Cancelled'], Declined: ['Sent', 'Cancelled'] };
app.post('/api/quotes/:id/status', async (c) => {
  const u = await requireUser(c);
  const cur = await getQuoteRow(c.req.param('id'));
  const next = clean((await body(c)).status, 20);
  if (!(TRANSITIONS[cur.status] || []).includes(next)) throw new HttpError(409, `A ${cur.status} quote cannot be changed to ${next}`);
  const patch = { status: next, updated_at: ts() };
  if (next === 'Accepted' || next === 'Declined') { patch.responded_at = ts(); patch.responded_by = u.email + ' (staff)'; }
  const row = await updateRow('tcsq_quotes', cur.id, patch);
  await audit(u, 'quote.status', 'quote', cur.id, { quoteNo: cur.quote_no, from: cur.status, to: next });
  return c.json({ ok: true, quote: mapQuote(row, todaySA(), true) });
});

// New revision of an issued quote: copies the inputs into a fresh draft (number ...-R2). The old one is superseded when the revision is sent.
app.post('/api/quotes/:id/revise', async (c) => {
  const u = await requireUser(c);
  const cur = await getQuoteRow(c.req.param('id'));
  if (cur.deleted_at || !['Sent', 'Declined'].includes(cur.status)) throw new HttpError(409, 'Only sent or declined quotes can be revised. Cancel an accepted quote first.');
  const maxRev = (await pool.query('select max(revision) as m from tcsq_quotes where year=$1 and seq=$2', [cur.year, cur.seq])).rows[0].m;
  const rev = Number(maxRev) + 1;
  const settings = await loadSettings();
  const row = await insertRow('tcsq_quotes', {
    id: newId('q'), year: cur.year, seq: cur.seq, revision: rev, quote_no: quoteNo(settings.quote.prefix, cur.year, cur.seq, rev), status: 'Draft',
    customer_id: cur.customer_id, customer: jsonCol(cur.customer, {}), vehicle: jsonCol(cur.vehicle, {}), route: jsonCol(cur.route, {}), pricing: jsonCol(cur.pricing, {}),
    lines: jsonCol(cur.lines, []), totals: jsonCol(cur.totals, {}), total_amount: cur.total_amount, notes: cur.notes, revision_of: cur.id,
    created_by: u.email, created_at: ts(), updated_at: ts(),
  });
  await audit(u, 'quote.revise', 'quote', row.id, { from: cur.quote_no, quoteNo: row.quote_no });
  return c.json({ ok: true, quote: mapQuote(row, todaySA(), true) });
});

app.get('/api/stats', async (c) => {
  await requireUser(c);
  const today = todaySA();
  const month = today.slice(0, 7);
  const since = addDays(today, -400) + 'T00:00:00.000Z';
  const rows = (await pool.query('select status,valid_until,total_amount,issue_date,responded_at,created_at from tcsq_quotes where deleted_at is null and created_at >= $1', [since])).rows;
  const s = { Draft: 0, Sent: 0, Accepted: 0, Declined: 0, Expired: 0, Cancelled: 0, Superseded: 0 };
  let monthSentValue = 0, monthSentCount = 0, monthAcceptedValue = 0, monthAcceptedCount = 0, openValue = 0;
  for (const r of rows) {
    const st = effectiveStatus(r, today);
    s[st] = (s[st] || 0) + 1;
    if (r.status !== 'Draft' && r.issue_date && r.issue_date.startsWith(month) && st !== 'Cancelled' && st !== 'Superseded') { monthSentCount++; monthSentValue += Number(r.total_amount); }
    if (r.status === 'Accepted' && r.responded_at && dateSA(new Date(r.responded_at)).slice(0, 7) === month) { monthAcceptedCount++; monthAcceptedValue += Number(r.total_amount); }
    if (st === 'Sent') openValue += Number(r.total_amount);
  }
  return c.json({ counts: s, month, monthSentCount, monthSentValue: Math.round(monthSentValue * 100) / 100, monthAcceptedCount, monthAcceptedValue: Math.round(monthAcceptedValue * 100) / 100, openValue: Math.round(openValue * 100) / 100 });
});

// ---------------------------------------------------------------- public customer link (no login, token only)
function publicView(r, today) {
  const st = effectiveStatus(r, today);
  const customer = jsonCol(r.customer, {}); delete customer.idNumber;
  const company = jsonCol(r.company, {}) || {}; delete company.bank;
  const pr = jsonCol(r.pricing, {}) || {};
  const mode = ['simple', 'detailed', 'custom'].includes(pr.customerDisplay) ? pr.customerDisplay : 'detailed';
  const visibleCharges = Array.isArray(pr.visibleCharges) ? pr.visibleCharges : [];
  const totals = jsonCol(r.totals, {}) || {};
  const route = jsonCol(r.route, {}) || {};
  let lines = jsonCol(r.lines, []) || [];
  if (mode === 'simple') lines = [{ label: 'Vehicle Recovery & Transport Service', detail: '', amount: Number(totals.subtotal) || 0 }];
  if (mode === 'custom') {
    const shown = lines.filter((l) => visibleCharges.includes(l.key));
    const other = Math.round((Number(totals.subtotal) - shown.reduce((sum, l) => sum + Number(l.amount || 0), 0)) * 100) / 100;
    if (Math.abs(other) > 0.005) shown.push({ label: 'Other transport services / adjustments', detail: '', amount: other });
    lines = shown;
  }
  if (mode !== 'detailed') {
    for (const k of ['kmLoaded','kmDead','kmReturn','durationMinutes']) delete route[k];
    delete totals.billableKm;
  }
  return {
    quoteNo: r.quote_no, status: st, issueDate: r.issue_date, validUntil: r.valid_until, customer, vehicle: jsonCol(r.vehicle, {}), route,
    lines, totals, display: { mode, visibleCharges }, notes: r.notes || '', company,
    canRespond: r.status === 'Sent' && st === 'Sent', respondedAt: r.responded_at || null,
  };
}
async function quoteByToken(token) {
  const t = clean(token, 80);
  if (!/^[a-f0-9]{64}$/.test(t)) throw new HttpError(404, 'This link is not valid');
  const r = (await pool.query('select * from tcsq_quotes where share_token=$1 and deleted_at is null', [t])).rows[0];
  if (!r || (r.token_expires && r.token_expires < todaySA())) throw new HttpError(404, 'This link has expired or is not valid. Please contact us for a new quotation.');
  return r;
}
app.get('/api/public/quote/:token', async (c) => c.json(publicView(await quoteByToken(c.req.param('token')), todaySA())));
app.post('/api/public/quote/:token/respond', async (c) => {
  const r = await quoteByToken(c.req.param('token'));
  const today = todaySA();
  const b = await body(c);
  const action = clean(b.action, 10);
  const name = clean(b.name, 80);
  if (!['accept', 'decline'].includes(action)) throw new HttpError(400, 'Invalid response');
  if (name.length < 2) throw new HttpError(400, 'Please type your full name');
  if (r.status !== 'Sent' || effectiveStatus(r, today) !== 'Sent') throw new HttpError(409, 'This quotation can no longer be accepted online. Please contact us.');
  const row = await updateRow('tcsq_quotes', r.id, { status: action === 'accept' ? 'Accepted' : 'Declined', responded_at: ts(), responded_by: name + ' (customer link)', updated_at: ts() });
  await audit(null, 'quote.customer_' + action, 'quote', r.id, { quoteNo: r.quote_no, name });
  return c.json({ ok: true, quote: publicView(row, today) });
});

// ---------------------------------------------------------------- distance (OpenStreetMap + OSRM). Always an estimate: staff can type the km by hand.
async function fetchJson(url, headers) {
  const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 9000);
  try {
    const res = await fetch(url, { headers: { 'User-Agent': 'TCS-Quote/1.0', 'Accept-Language': 'en', ...(headers || {}) }, signal: ctrl.signal });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return await res.json();
  } finally { clearTimeout(t); }
}
async function geocode(text) {
  const rows = await fetchJson(`${GEOCODER_URL}?format=jsonv2&limit=1&countrycodes=za&q=${encodeURIComponent(text)}`);
  if (!rows || !rows[0]) throw new HttpError(422, `Could not find this address on the map: "${text}". Check the spelling or type the kilometres by hand.`);
  return { lat: Number(rows[0].lat), lon: Number(rows[0].lon), name: String(rows[0].display_name || text).slice(0, 200) };
}
async function leg(a, b, withLine) {
  const d = await fetchJson(`${ROUTER_URL}/${a.lon},${a.lat};${b.lon},${b.lat}?overview=${withLine ? 'simplified&geometries=geojson' : 'false'}`);
  if (!d || !d.routes || !d.routes[0]) throw new HttpError(422, 'No driving route was found between these addresses.');
  const out = { km: Math.round(d.routes[0].distance / 100) / 10, minutes: Math.round(d.routes[0].duration / 60) };
  if (withLine) {
    const c = d.routes[0].geometry && Array.isArray(d.routes[0].geometry.coordinates) ? d.routes[0].geometry.coordinates : [];
    const step = Math.max(1, Math.ceil(c.length / 140));
    const line = [];
    for (let i = 0; i < c.length; i += step) line.push([Math.round(c[i][1] * 1e5) / 1e5, Math.round(c[i][0] * 1e5) / 1e5]);
    if (c.length && (c.length - 1) % step !== 0) line.push([Math.round(c[c.length - 1][1] * 1e5) / 1e5, Math.round(c[c.length - 1][0] * 1e5) / 1e5]);
    out.line = line;
  }
  return out;
}
async function geocodeMany(text, limit) {
  const rows = await fetchJson(`${GEOCODER_URL}?format=jsonv2&limit=${limit}&countrycodes=za&q=${encodeURIComponent(text)}`);
  return (Array.isArray(rows) ? rows : []).map((r) => ({ lat: Math.round(Number(r.lat) * 1e6) / 1e6, lon: Math.round(Number(r.lon) * 1e6) / 1e6, name: String(r.display_name || text).slice(0, 200) }))
    .filter((r) => Number.isFinite(r.lat) && Number.isFinite(r.lon));
}
function readPoint(p) {
  if (p == null || p === '') return null;
  if (typeof p !== 'object') throw new HttpError(400, 'Invalid map point');
  const lat = Number(p.lat), lon = Number(p.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 85 || Math.abs(lon) > 180) throw new HttpError(400, 'Invalid map point');
  return { lat: Math.round(lat * 1e6) / 1e6, lon: Math.round(lon * 1e6) / 1e6 };
}
const REVERSE_URL = GEOCODER_URL.replace(/\/search$/, '/reverse');
// address search: up to 5 choices (button press only - never search-as-you-type, as the free service asks)
app.post('/api/geocode', async (c) => {
  await requireUser(c);
  const q = clean((await body(c)).q, 200);
  if (q.length < 3) throw new HttpError(400, 'Type at least 3 letters of the address');
  try { return c.json({ results: await geocodeMany(q, 5) }); }
  catch (e) { throw new HttpError(502, 'The address search is not available right now. Click the place on the map instead, or type the kilometres by hand.'); }
});
// address of a point clicked on the map
app.post('/api/reverse', async (c) => {
  await requireUser(c);
  const pt = readPoint(await body(c));
  if (!pt) throw new HttpError(400, 'Invalid map point');
  try {
    const r = await fetchJson(`${REVERSE_URL}?format=jsonv2&zoom=18&lat=${pt.lat}&lon=${pt.lon}`);
    return c.json({ name: r && r.display_name ? String(r.display_name).slice(0, 200) : null });
  } catch (e) { return c.json({ name: null }); }
});
app.post('/api/distance', async (c) => {
  await requireUser(c);
  const b = await body(c);
  const pickup = clean(b.pickup, 300), destination = clean(b.destination, 300), base = clean(b.base, 300);
  const pp = readPoint(b.pickupPoint), dp = readPoint(b.destinationPoint);
  if ((!pickup && !pp) || (!destination && !dp)) throw new HttpError(400, 'Enter both the pickup and the destination address');
  try {
    const P = pp ? { ...pp, name: pickup || `${pp.lat}, ${pp.lon}` } : await geocode(pickup);
    const D = dp ? { ...dp, name: destination || `${dp.lat}, ${dp.lon}` } : await geocode(destination);
    const B = base ? await geocode(base) : null;
    const loaded = await leg(P, D, true);
    const dead = B ? await leg(B, P) : null;
    const ret = B ? await leg(D, B) : null;
    const pt = (x) => ({ lat: Math.round(x.lat * 1e5) / 1e5, lon: Math.round(x.lon * 1e5) / 1e5 });
    const { line, ...loadedLeg } = loaded;
    return c.json({ source: 'OpenStreetMap / OSRM (estimate)', places: { pickup: P.name, destination: D.name, base: B ? B.name : null }, loaded: loadedLeg, dead, return: ret, geo: { pickup: pt(P), destination: pt(D), base: B ? pt(B) : null, line } });
  } catch (e) {
    if (e instanceof HttpError) throw e;
    throw new HttpError(502, 'The map service is not available right now. Type the kilometres by hand.');
  }
});

// ---------------------------------------------------------------- users (owner only)
const mapUser = (r) => ({ id: Number(r.id), email: r.email, role: r.role, status: r.status, lastLoginAt: r.last_login_at || null, createdAt: r.created_at });
app.get('/api/users', async (c) => { await requireOwner(c); return c.json((await pool.query('select id,email,role,status,last_login_at,created_at from tcsq_users order by email')).rows.map(mapUser)); });
app.post('/api/users', async (c) => {
  const u = await requireOwner(c);
  const b = await body(c);
  const email = clean(b.email, 200).toLowerCase();
  const role = b.role === 'owner' ? 'owner' : 'staff';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, 'Enter a valid Google email address');
  const r = await pool.query("insert into tcsq_users(email,role,status,created_at) values($1,$2,'active',$3) on conflict(email) do update set role=excluded.role, status='active' returning id,email,role,status,last_login_at,created_at", [email, role, ts()]);
  await audit(u, 'user.add', 'user', String(r.rows[0].id), { email, role });
  return c.json({ ok: true, user: mapUser(r.rows[0]) });
});
app.patch('/api/users/:id', async (c) => {
  const u = await requireOwner(c);
  const b = await body(c);
  const id = Number(c.req.param('id'));
  const patch = {};
  if (b.status === 'active' || b.status === 'disabled') patch.status = b.status;
  if (b.role === 'owner' || b.role === 'staff') patch.role = b.role;
  if (!Object.keys(patch).length) throw new HttpError(400, 'Nothing to change');
  if (id === Number(u.id) && (patch.status === 'disabled' || patch.role === 'staff')) throw new HttpError(409, 'You cannot disable or demote your own account');
  const keys = Object.keys(patch);
  const r = await pool.query(`update tcsq_users set ${keys.map((k, i) => k + '=$' + (i + 1)).join(',')} where id=$${keys.length + 1} returning id,email,role,status,last_login_at,created_at`, [...keys.map((k) => patch[k]), id]);
  if (!r.rows[0]) throw new HttpError(404, 'User not found');
  if (patch.status === 'disabled') await pool.query('update tcsq_sessions set revoked_at=$2 where user_id=$1 and revoked_at is null', [id, ts()]);
  await audit(u, 'user.update', 'user', String(id), patch);
  return c.json({ ok: true, user: mapUser(r.rows[0]) });
});

// ---------------------------------------------------------------- exports / backup (owner only)
function csvCell(v) { let s = v == null ? '' : String(v); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }
function toCsv(header, rows) { return '\ufeff' + [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n'; }
app.get('/api/export/quotes.csv', async (c) => {
  const u = await requireOwner(c);
  const today = todaySA();
  const rows = (await pool.query('select * from tcsq_quotes where deleted_at is null order by created_at')).rows;
  const csv = toCsv(['Quote No', 'Revision', 'Status', 'Issue Date', 'Valid Until', 'Customer', 'Company', 'Phone', 'Email', 'Registration', 'Vehicle', 'Pickup', 'Destination', 'Billable km', 'Subtotal', 'VAT', 'Total', 'Sent At', 'Responded At', 'Responded By', 'Created By', 'Created At'],
    rows.map((r) => { const cu = jsonCol(r.customer, {}), ve = jsonCol(r.vehicle, {}), ro = jsonCol(r.route, {}), to = jsonCol(r.totals, {});
      return [r.quote_no, r.revision, effectiveStatus(r, today), r.issue_date, r.valid_until, cu.name, cu.company, cu.phone, cu.email, ve.registration, [ve.make, ve.model].filter(Boolean).join(' '), ro.pickup, ro.destination, to.billableKm, to.subtotal, to.vat, Number(r.total_amount).toFixed(2), r.sent_at, r.responded_at, r.responded_by, r.created_by, r.created_at]; }));
  await audit(u, 'export.quotes', 'export', null, { rows: rows.length });
  return c.body(csv, 200, { 'Content-Type': 'text/csv; charset=utf-8' });
});
app.get('/api/export/customers.csv', async (c) => {
  const u = await requireOwner(c);
  const rows = (await pool.query('select * from tcsq_customers order by lower(name)')).rows;
  const csv = toCsv(['Name', 'Company', 'Phone', 'Email', 'ID / Reg No', 'VAT No', 'Billing Address', 'Archived', 'Created At'],
    rows.map((r) => [r.name, r.company, r.phone, r.email, r.id_number, r.vat_number, r.billing_address, Number(r.archived) === 1 ? 'yes' : 'no', r.created_at]));
  await audit(u, 'export.customers', 'export', null, { rows: rows.length });
  return c.body(csv, 200, { 'Content-Type': 'text/csv; charset=utf-8' });
});
app.get('/api/export/backup', async (c) => {
  const u = await requireOwner(c);
  const [settings, customers, quotes, users, auditRows] = await Promise.all([
    loadSettings(),
    pool.query('select * from tcsq_customers order by created_at'),
    pool.query('select * from tcsq_quotes order by created_at'),
    pool.query('select id,email,role,status,created_at,last_login_at from tcsq_users order by id'),
    pool.query('select * from tcsq_audit order by id desc limit 2000'),
  ]);
  await audit(u, 'export.backup', 'export', null, { quotes: quotes.rows.length, customers: customers.rows.length });
  return c.json({ app: 'tcs-quote', exportedAt: ts(), exportedBy: u.email, settings, customers: customers.rows, quotes: quotes.rows, users: users.rows, audit: auditRows.rows });
});

app.onError((err, c) => {
  if (err instanceof HttpError) return c.json({ error: err.message }, err.status);
  console.error('tcs-quote error', err && err.stack ? err.stack : err);
  return c.json({ error: 'Server error. Please try again.' }, 500);
});
app.notFound((c) => c.json({ error: 'Not found' }, 404));

export default app;
