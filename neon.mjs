// Pool backed by node:sqlite so the real SQL in quote-api.ts is executed in tests.
import { DatabaseSync } from 'node:sqlite';
const db = new DatabaseSync(':memory:');
db.exec('pragma foreign_keys = on');
const JSON_COLS = new Set(['customer', 'vehicle', 'route', 'pricing', 'lines', 'totals', 'company', 'meta', 'data']);
export const sqlLog = [];
function translateDdl(sql) {
  return sql
    .replace(/bigserial primary key/gi, 'integer primary key autoincrement')
    .replace(/timestamptz not null default now\(\)/gi, "text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))")
    .replace(/timestamptz/gi, 'text')
    .replace(/'\{\}'::jsonb/g, "'{}'").replace(/'\[\]'::jsonb/g, "'[]'")
    .replace(/\bjsonb\b/gi, 'text').replace(/numeric\(12,2\)/gi, 'real').replace(/\bbigint\b/gi, 'integer');
}
export function runSchema(sql) { db.exec(translateDdl(sql)); }
function convert(v) {
  if (v === undefined) return null;
  if (v instanceof Date) return v.toISOString();
  if (typeof v === 'boolean') return v ? 1 : 0;
  return v;
}
export class Pool {
  constructor() {}
  async query(text, params = []) {
    let max = 0; text.replace(/\$(\d+)/g, (_, n) => { max = Math.max(max, Number(n)); return ''; });
    if (max !== params.length) throw new Error(`placeholder/param mismatch: max $${max} but ${params.length} params in: ${text.slice(0, 120)}`);
    for (const p of params) { if (Array.isArray(p)) throw new Error('array param would be sent as a PG array: ' + text.slice(0, 80)); if (p !== null && typeof p === 'object' && !(p instanceof Date)) throw new Error('object param must be JSON.stringified: ' + text.slice(0, 80)); }
    const sql = text.replace(/\$(\d+)/g, '?$1').replace(/::(jsonb|text|int|float8)/g, '');
    sqlLog.push(sql);
    const st = db.prepare(sql);
    const args = params.map(convert);
    if (/^\s*(select|with)/i.test(sql) || /\breturning\b/i.test(sql)) {
      const rows = st.all(...args).map((r) => { const o = { ...r }; for (const k of Object.keys(o)) { if (JSON_COLS.has(k) && typeof o[k] === 'string') { try { o[k] = JSON.parse(o[k]); } catch (e) {} } } return o; });
      return { rows };
    }
    st.run(...args);
    return { rows: [] };
  }
}
