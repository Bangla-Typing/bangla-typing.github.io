// Only needed if "Test connection" shows that the browser blocks Prothom Alo (CORS).
// Deploy as a Cloudflare Worker, then paste its URL into Menu → Data source → API address.
const ALLOWED_ORIGIN = 'https://bangla-typing.github.io';

export default {
  async fetch(request) {
    const url = new URL(request.url);
    const cors = { 'Access-Control-Allow-Origin': ALLOWED_ORIGIN, Vary: 'Origin' };
    if (request.method !== 'GET' || !url.pathname.startsWith('/api/v1/')) {
      return new Response('Not found', { status: 404, headers: cors });
    }
    const upstream = await fetch('https://www.prothomalo.com' + url.pathname + url.search, {
      headers: { Accept: 'application/json' },
      cf: { cacheTtl: 120, cacheEverything: true },
    });
    return new Response(upstream.body, {
      status: upstream.status,
      headers: { ...cors, 'Content-Type': upstream.headers.get('Content-Type') || 'application/json', 'Cache-Control': 'public, max-age=120' },
    });
  },
};
