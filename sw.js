const STATIC_CACHE = 'wedding-v1-static-v4';
const RUNTIME_CACHE = 'wedding-v1-runtime-v1';

// Core shell + essential offline info (dates, timings, venues, phone numbers, family card)
const PRECACHE_URLS = [
  '/',
  '/index.html',
  '/en',
  '/en.html',
  '/src/config/wedding.js',
  '/manifest.json',
  '/assets/favicon.svg',
  '/assets/apple-touch-icon.png',
  '/assets/gate%20(1).webp',
  '/assets/ganesha-wax-seal.webp',
  '/assets/groom-v2.webp',
  '/assets/bride-v3.webp',
  '/celebration/fn-puja.webp',
  '/celebration/baggi-top.webp',
  '/celebration/baggi-bottom.webp',
  '/celebration/horse.webp',
  '/celebration/wheel.webp',
  '/celebration/divider.webp',
  '/celebration/block-print.webp',
  '/dadaji/dadaji-photo.webp',
  '/dadaji/gold-oval-frame.webp',
  '/dadaji/tribute-bg.webp',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(STATIC_CACHE).then((cache) =>
      Promise.allSettled(
        PRECACHE_URLS.map((url) =>
          cache.add(new Request(url, { cache: 'reload' })).catch(() => {})
        )
      )
    ).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== STATIC_CACHE && key !== RUNTIME_CACHE)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

function isHeavyMedia(pathname) {
  return /\.(mp4|pdf|mp3|wav|m4a)$/i.test(pathname);
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  // Skip partial/range requests (audio/video streaming returns 206 which Cache API cannot store)
  if (req.headers.has('range')) return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (isHeavyMedia(url.pathname)) return;

  const isHtmlNav =
    req.mode === 'navigate' ||
    url.pathname === '/' ||
    url.pathname === '/en' ||
    url.pathname.endsWith('.html');

  const isDynamicConfig =
    url.pathname === '/src/config/wedding.js' ||
    url.pathname === '/manifest.json';

  if (isHtmlNav || isDynamicConfig) {
    // Network-First with Cache Fallback so online guests always get latest timings/address
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(STATIC_CACHE).then((cache) => cache.put(req, copy));
          }
          return res;
        })
        .catch(async () => {
          const cached = await caches.match(req, { ignoreSearch: true });
          if (cached) return cached;
          if (url.pathname === '/en' || url.pathname === '/en.html') {
            return caches.match('/en.html');
          }
          return caches.match('/index.html') || caches.match('/');
        })
    );
    return;
  }

  // Cache-First for lightweight images, SVGs, CSS, JS assets
  event.respondWith(
    caches.match(req, { ignoreSearch: false }).then((cached) => {
      if (cached) return cached;
      return fetch(req).then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(RUNTIME_CACHE).then((cache) => cache.put(req, copy));
        }
        return res;
      });
    })
  );
});
