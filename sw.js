// Paracord offline support. Tries the internet first (so updates arrive), falls back to the saved copy.
const CACHE = 'paracord-v7';
const FILES = ['./', 'index.html', 'app.js?v=7', 'core.js', 'data.js', 'pocket-kit.html', 'card-match.html', 'cardmaker/', 'cardmaker/index.html', 'cardmaker/app.js?v=20261021g', 'cardmaker/styles.css?v=20261021g', 'cardmaker/folder-jobs.html', 'cardmaker/folder.html', 'manifest.json',
  'vendor/qrcode.js', 'vendor/jsQR.js', 'icons/icon-192.png', 'icons/apple-touch-icon.png'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).catch(() => {})); self.skipWaiting(); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x !== CACHE).map((x) => caches.delete(x))))); self.clients.claim(); });
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(fetch(e.request).then((res) => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
    return res;
  }).catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || caches.match('index.html'))));
});
