/* Network first, fall back to the last copy, so opened articles work offline. */
const CACHE = 'lite-palo-v1';
const SHELL = ['./', 'index.html', 'style.css', 'app.js', 'tts.js', 'manifest.webmanifest'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('lite-palo') && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  const wanted = url.origin === location.origin || url.pathname.startsWith('/api/v1/');
  if (e.request.method !== 'GET' || !wanted) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const res = await fetch(e.request);
      if (res.ok) {
        cache.put(e.request, res.clone());
        cache.keys().then(k => k.length > 200 && Promise.all(k.slice(SHELL.length, k.length - 150).map(r => cache.delete(r))));
      }
      return res;
    } catch (err) {
      const hit = await cache.match(e.request) || (url.pathname.includes('/data/') && await cache.match(e.request, { ignoreSearch: true }));
      if (hit) return hit;
      throw err;
    }
  })());
});
