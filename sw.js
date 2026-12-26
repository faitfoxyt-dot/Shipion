// Офлайн: всё приложение кладётся в кэш при первом открытии. Новая версия — новое имя кэша.
const CACHE = 'shpion-1.7.1';
const FILES = [
  './', 'index.html', 'app.css?v=1.7.1', 'packs.js?v=1.7.1', 'en.js?v=1.7.1', 'logic.js?v=1.7.1', 'app.js?v=1.7.1', 'manifest.webmanifest',
  'fonts/dela.ttf', 'fonts/cond.ttf', 'fonts/body.ttf', 'fonts/body_b.ttf', 'fonts/mono.ttf',
  'icons/apple-touch-icon.png', 'icons/icon-192.png', 'icons/icon-512.png',
];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(caches.match(e.request, { ignoreSearch: false }).then(hit => hit || fetch(e.request).then(res => {
    if (res.ok && new URL(e.request.url).origin === location.origin) {
      const copy = res.clone();
      caches.open(CACHE).then(c => c.put(e.request, copy));
    }
    return res;
  }).catch(() => caches.match('index.html'))));
});
