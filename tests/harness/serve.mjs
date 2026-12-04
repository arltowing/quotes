// Local test server: serves web/ and the real quote-api (on the SQLite test shim). Port 8765.
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const PORT = Number(process.env.TCSQ_PORT || 8765);
process.env.TCSQ_APP_ORIGIN = 'http://localhost:' + PORT;
const here = path.dirname(new URL(import.meta.url).pathname);
const { runSchema } = await import('./shims/neon.mjs');
runSchema(fs.readFileSync(path.join(here, '../../database/TCSQ_SCHEMA.sql'), 'utf8'));
const { default: app } = await import('./quote-api.built.mjs');
const webDir = path.join(here, '../../web');
// stub the public map services used by /api/distance
const realFetch = globalThis.fetch;
globalThis.fetch = async (u, o) => {
  u = String(u);
  if (u.includes('nominatim') && u.includes('/reverse')) { const la = Number(u.match(/lat=([-\d.]+)/)[1]), lo = Number(u.match(/lon=([-\d.]+)/)[1]); return new Response(JSON.stringify({ display_name: 'Clicked ' + la.toFixed(3) + ' ' + lo.toFixed(3) + ', Test Street, Vanderbijlpark, Emfuleni Local Municipality, Gauteng, 1911, South Africa' })); }
  if (u.includes('nominatim')) { const q = decodeURIComponent(u.split('q=')[1]); const lim = Number((u.match(/limit=(\d+)/) || [0, 1])[1]); if (/nowhere/i.test(q)) return new Response('[]'); return new Response(JSON.stringify(Array.from({ length: Math.min(lim, /one/i.test(q) ? 1 : 3) }, (_, i) => ({ lat: String(-26.7 + q.length / 100 + i * 0.05), lon: String(27.8 + q.length / 100), display_name: 'Found ' + (i + 1) + ': ' + q + ', Gauteng, South Africa' })))); }
  if (u.includes('/route/v1/driving/')) { const n = u.length % 7; const withLine = u.includes('geometries=geojson'); return new Response(JSON.stringify({ routes: [{ distance: 86400 - n * 1000, duration: 4500, ...(withLine ? { geometry: { coordinates: Array.from({ length: 60 }, (_, i) => [27.85 + i * 0.002, -26.7 + i * 0.006 + Math.sin(i / 6) * 0.01]) } } : {}) }] })); }
  return realFetch(u, o);
};
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.json': 'application/json' };
http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost:' + PORT);
  if (url.pathname.startsWith('/api/')) {
    const chunks = []; for await (const c of req) chunks.push(c);
    const r = await app.fetch(new Request(url, { method: req.method, headers: req.headers, body: ['GET', 'HEAD'].includes(req.method) ? undefined : Buffer.concat(chunks) }));
    res.writeHead(r.status, Object.fromEntries(r.headers)); res.end(Buffer.from(await r.arrayBuffer())); return;
  }
  let p = url.pathname === '/' ? '/index.html' : url.pathname;
  if (p === '/config.js') { res.writeHead(200, { 'content-type': 'text/javascript' }); res.end("window.TCSQ_CONFIG={apiBase:'',googleClientId:'test-client'};"); return; }
  const f = path.join(webDir, p);
  if (!f.startsWith(webDir) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end('nf'); return; }
  res.writeHead(200, { 'content-type': mime[path.extname(f)] || 'application/octet-stream' }); res.end(fs.readFileSync(f));
}).listen(PORT, () => console.log('test server on ' + PORT));
