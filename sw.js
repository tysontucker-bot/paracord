// Paracord offline support. Tries the internet first (so updates arrive), falls back to the saved copy.
const CACHE = 'paracord-v8';
const FILES = ['./', 'index.html', 'app.js?v=7', 'core.js', 'data.js', 'tutorial.js', 'pocket-kit.html', 'card-match.html', 'cardmaker/', 'cardmaker/index.html', 'cardmaker/app.js?v=20261209a', 'cardmaker/styles.css?v=20261021g',
  'cardmaker/logic.js?v=20261021g', 'cardmaker/card-sets.js?v=20261021g', 'cardmaker/picture-editor.js?v=20261021g', 'cardmaker/data-logic.js?v=20261021g',
  'cardmaker/live-data.js?v=20261209a', 'cardmaker/group-data.js?v=20261209a', 'cardmaker/paracord-link.js?v=1', 'cardmaker/symbols.html', 'cardmaker/folder-jobs.html', 'cardmaker/folder.html', 'manifest.json',
  'vendor/qrcode.js', 'vendor/jsQR.js', 'icons/icon-192.png', 'icons/apple-touch-icon.png'];
// If any file fails to save, the install fails and the phone keeps its current offline copy until the next try.
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES))); self.skipWaiting(); });
// Other apps on this same web address (like Card Match) keep their own copies, so only clear Paracord's old ones.
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x.startsWith('paracord-') && x !== CACHE).map((x) => caches.delete(x))))); self.clients.claim(); });
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(fetch(e.request).then((res) => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
    return res;
  }).catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || caches.match('index.html'))));
});
