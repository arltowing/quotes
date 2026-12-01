export function cors(opts) {
  return async (c, next) => {
    const origin = c.req.header('origin');
    const allow = origin ? opts.origin(origin) : null;
    if (c.req.raw.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: { 'Access-Control-Allow-Origin': allow || '', 'Access-Control-Allow-Headers': opts.allowHeaders.join(','), 'Access-Control-Allow-Methods': opts.allowMethods.join(',') } });
    }
    await next();
    if (allow) c.res.headers.set('Access-Control-Allow-Origin', allow);
  };
}
