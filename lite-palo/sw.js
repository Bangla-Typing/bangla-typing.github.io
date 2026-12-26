const CACHE = "prothom-alo-reader-v1";
const APP_SHELL = ["./", "./index.html", "./manifest.webmanifest", "./icon.svg"];
self.addEventListener("install", event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(APP_SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", event => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  // App shell: cache-first so the reader opens without a connection.
  if (url.origin === self.location.origin) {
    event.respondWith(caches.match(req).then(cached => cached || fetch(req).then(res => {
      if (res.ok && (req.destination === "document" || req.destination === "style" || req.destination === "script" || req.destination === "image" || url.pathname.endsWith(".webmanifest"))) {
        const copy = res.clone(); caches.open(CACHE).then(cache => cache.put(req, copy));
      }
      return res;
    }).catch(() => caches.match("./index.html"))));
    return;
  }
  // Cache images after first successful view; serve cached copy offline.
  if (req.destination === "image") {
    event.respondWith(caches.open(CACHE).then(async cache => {
      const cached = await cache.match(req);
      if (cached) return cached;
      try { const res = await fetch(req); if (res.ok) cache.put(req, res.clone()); return res; }
      catch { return cached || Response.error(); }
    }));
  }
});
