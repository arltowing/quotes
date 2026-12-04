// Minimal Hono-compatible shim used ONLY for offline tests (the real app uses the real "hono" package on Neon).
export class Hono {
  constructor() { this.routes = []; this.mws = []; this.errHandler = null; this.nfHandler = null; }
  use(_path, mw) { this.mws.push(mw); }
  _add(method, path, h) {
    const names = [];
    const rx = new RegExp('^' + path.replace(/:([A-Za-z]+)/g, (_, n) => { names.push(n); return '([^/]+)'; }) + '$');
    this.routes.push({ method, rx, names, h });
  }
  get(p, h) { this._add('GET', p, h); } post(p, h) { this._add('POST', p, h); } put(p, h) { this._add('PUT', p, h); }
  patch(p, h) { this._add('PATCH', p, h); } delete(p, h) { this._add('DELETE', p, h); }
  onError(fn) { this.errHandler = fn; } notFound(fn) { this.nfHandler = fn; }
  async fetch(req) {
    const url = new URL(req.url);
    let params = {};
    let route = null;
    for (const r of this.routes) {
      if (r.method !== req.method) continue;
      const m = r.rx.exec(url.pathname);
      if (m) { route = r; r.names.forEach((n, i) => (params[n] = decodeURIComponent(m[i + 1]))); break; }
    }
    const c = {
      res: null,
      req: {
        param: (n) => params[n], query: (n) => url.searchParams.get(n) ?? undefined,
        header: (n) => req.headers.get(n) ?? undefined, json: () => req.json(), raw: req,
      },
      json: (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } }),
      text: (t, status = 200) => new Response(t, { status }),
      body: (d, status = 200, headers = {}) => new Response(d, { status, headers }),
    };
    const run = async () => {
      try {
        if (!route) return this.nfHandler ? this.nfHandler(c) : new Response('nf', { status: 404 });
        return await route.h(c);
      } catch (e) { return this.errHandler(e, c); }
    };
    const dispatch = async (i) => {
      if (i === this.mws.length) return run();
      const r = await this.mws[i](c, async () => { c.res = await dispatch(i + 1); });
      return r || c.res;
    };
    return dispatch(0);
  }
}
