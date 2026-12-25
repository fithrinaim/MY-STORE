// Naikkan VERSI setiap kali fail app berubah, supaya phone ambil versi baru.
const VERSI = 'my-store-1';
const FAIL = ['./', 'index.html', 'style.css', 'manifest.webmanifest', 'js/app.js', 'js/core.js', 'js/db.js', 'icons/180.png', 'icons/192.png', 'icons/512.png', 'icons/maskable.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(VERSI).then(c => c.addAll(FAIL.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('my-store-') && x !== VERSI).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(VERSI).then(c => c.match(e.request, { ignoreSearch: true })).then(r => r || fetch(e.request)));
});
