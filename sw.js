// Офлайн-оболочка. Сначала сеть (обновления приходят сами), без интернета — кэш.
// VERSION поднимать при каждом изменении файлов.
const VERSION = 'v3';
const CACHE = `raspisanie-${VERSION}`;
const SHELL = [
  './', './index.html', './manifest.webmanifest', './css/styles.css',
  './js/app.js', './js/model.js', './js/ui.js', './js/icons.js', './js/forms.js', './js/cloud.js', './js/firebase-config.js',
  './vendor/firebase.js', './icons/apple-touch-icon.png', './icons/icon-192.png', './icons/icon-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((ks) => Promise.all(ks.filter((k) => k.startsWith('raspisanie-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

const fromCache = (req) => caches.match(req, { ignoreSearch: true }).then((r) => r || caches.match('./index.html'));
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  // no-cache: сверяемся с сервером, иначе GitHub Pages до 10 минут отдаёт старые файлы
  const net = fetch(req.url, { cache: 'no-cache' }).then((res) => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
    return res;
  });
  // при плохой связи не ждём дольше 2,5 с, если файл уже сохранён
  const slow = new Promise((r) => setTimeout(r, 2500)).then(() => caches.match(req, { ignoreSearch: true }));
  e.respondWith(Promise.race([net.catch(() => fromCache(req)), slow.then((r) => r || net)]).catch(() => fromCache(req)));
});
