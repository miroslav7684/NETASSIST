const CACHE = 'netassist-v10';
const CORE = [
  './',
  './index.html',
  './css/style.css',
  './css/guides.css',
  './css/maps.css',
  './css/workmap.css',
  './css/stage5.css',
  './css/sim.css',
  './css/stage7.css',
  './css/sim8.css',
  './css/gmap.css',
  './js/i18n.js',
  './js/tools.js',
  './js/guides.js',
  './js/data.js',
  './js/pages.js',
  './js/workmap.js',
  './js/speed.js',
  './js/global.js',
  './js/sim.js',
  './js/sim8-model.js',
  './js/sim8-scene.js',
  './js/sim8-ping.js',
  './js/sim8-ui.js',
  './js/sim8-panel.js',
  './js/sim8-page.js',
  './js/gmap.js',
  './js/sites.js',
  './js/settings.js',
  './js/app.js',
  './js/extend.js',
  './manifest.json',
  './icon.svg'
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(CORE)));
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

// Кешираме само файловете на сайта.
// Картата, скоростният тест, DNS и API заявките (други домейни) винаги вървят директно към мрежата.
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin !== self.location.origin) return;

  e.respondWith(
    fetch(e.request)
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(e.request, copy));
        return res;
      })
      .catch(() => caches.match(e.request))
  );
});