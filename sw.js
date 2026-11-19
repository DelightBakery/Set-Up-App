// Offline cache. When you change any app file, bump VERSION here
// and APP_VERSION near the top of app.js.
//
// Safari note: don't pass a `cache` option (or any init) to fetch() in here.
// Safari's service worker fails those requests ("no-cache" network errors,
// TypeError on navigation requests), which left iPhones stuck on old files.
// Instead, each request gets a throwaway query string so it can't come from
// the browser's HTTP cache. GitHub Pages ignores query strings.
const VERSION = 'gearcheck-v7';
const FILES = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
];

const fresh = url => {
  const u = new URL(url, self.location.href);
  u.searchParams.set('__fresh', Date.now().toString(36));
  return u.href;
};

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const cache = await caches.open(VERSION);
    await Promise.all(FILES.map(async f => {
      const res = await fetch(fresh(f));
      if (!res.ok) throw new Error(`Could not cache ${f}: ${res.status}`);
      await cache.put(new URL(f, self.location.href).href, res);
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

// Network first (always fresh when online), falling back to the cache offline.
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  // The cache key ignores query strings, e.g. ?fresh=… added by Repair.
  const key = url.origin + url.pathname;
  const isPage = req.mode === 'navigate';

  e.respondWith((async () => {
    try {
      const res = await fetch(fresh(key));
      // Safari won't accept redirected responses for page loads; let the browser handle those itself.
      if (res.redirected) return fetch(req);
      if (res.ok) {
        const copy = res.clone();
        caches.open(VERSION).then(c => c.put(key, copy)).catch(() => {});
      }
      return res;
    } catch (err) {
      const cache = await caches.open(VERSION);
      const hit = await cache.match(key) || (isPage && (await cache.match(new URL('./', self.location.href).href) || await cache.match(new URL('./index.html', self.location.href).href)));
      if (hit) return hit;
      // Last resort: let the browser try on its own instead of showing a blank page.
      return fetch(req);
    }
  })());
});
