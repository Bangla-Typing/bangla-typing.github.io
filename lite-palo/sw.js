// App shell cache. Articles are saved separately by the app (IndexedDB).
const SHELL = "reader-shell-v2";
const FONTS = "reader-fonts-v1";
const FILES = ["./", "./manifest.webmanifest", "./icon.svg", "./icon-192.png", "./icon-512.png"];

self.addEventListener("install", (e) => {
	self.skipWaiting();
	// one missing file must not stop the whole worker from installing
	e.waitUntil(caches.open(SHELL).then((c) => Promise.allSettled(FILES.map((f) => c.add(new Request(f, { cache: "reload" }))))));
});

self.addEventListener("activate", (e) => {
	e.waitUntil(
		caches
			.keys()
			.then((keys) => Promise.all(keys.filter((k) => k.startsWith("reader-") && k !== SHELL && k !== FONTS).map((k) => caches.delete(k))))
			.then(() => self.clients.claim())
	);
});

// newest copy when online, saved copy when offline
async function networkFirst(request) {
	const cache = await caches.open(SHELL);
	try {
		const res = await fetch(request, { cache: "no-cache" });
		if (res.ok) cache.put(request, res.clone());
		return res;
	} catch (err) {
		const saved = (await cache.match(request, { ignoreSearch: true })) || (request.mode === "navigate" && (await cache.match("./")));
		if (saved) return saved;
		throw err;
	}
}

async function cacheFirst(request) {
	const cache = await caches.open(FONTS);
	const saved = await cache.match(request);
	if (saved) return saved;
	const res = await fetch(request);
	if (res.ok) cache.put(request, res.clone());
	return res;
}

self.addEventListener("fetch", (e) => {
	const { request } = e;
	if (request.method !== "GET") return;
	const url = new URL(request.url);
	if (request.destination === "font") e.respondWith(cacheFirst(request));
	else if (url.origin === self.location.origin) e.respondWith(networkFirst(request));
	// news and images go straight to the network
});
