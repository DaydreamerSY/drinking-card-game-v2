// Offline-first service worker: the game keeps working at the party even when
// the wifi dies. Static files are served from cache and refreshed in the
// background (stale-while-revalidate). Google Sheet requests are not touched.
const CACHE = "dcg-v12";
const SHELL = [
  "./",
  "index.html",
  "css/style.css",
  "js/main.js",
  "js/store.js",
  "js/content.js",
  "js/deck.js",
  "js/drunk.js",
  "js/fx.js",
  "js/cards.js",
  "js/ticker.js",
  "js/contribute.js",
  "data/cards.json",
  "manifest.webmanifest",
  "assets/img/bg.webp",
  "assets/img/card.webp",
  "assets/img/play.webp",
  "assets/img/back.webp",
  "assets/img/icon-192.png",
  "assets/img/donate-qr.webp",
  "assets/img/donate-qr-card.webp",
  "assets/fonts/mota.woff2",
  "assets/fonts/fraunces-soft-italic.woff2",
];

self.addEventListener("install", (ev) => {
  ev.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (ev) => {
  ev.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (ev) => {
  const req = ev.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;

  ev.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const cached = await cache.match(req, { ignoreSearch: true });
      const network = fetch(req)
        .then((res) => {
          if (res.ok) cache.put(req, res.clone());
          return res;
        })
        .catch(() => cached);
      return cached || network;
    })
  );
});
