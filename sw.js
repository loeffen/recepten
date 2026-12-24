// Service worker: de app zelf offline beschikbaar. Eerst netwerk (altijd de nieuwste versie),
// bij geen verbinding de bewaarde kopie. Verzoeken naar GitHub gaan hier niet langs de cache:
// recepten en foto's bewaart de app zelf in IndexedDB.
// De naam eindigt op het versienummer van de app (VERSIE in js/app.js): daaraan ziet de app dat er een nieuwe versie is.
const CACHE = 'kookboek-2.7.1';
const BESTANDEN = [
  './', 'index.html', 'css/app.css', 'manifest.webmanifest',
  'js/app.js', 'js/data.js', 'js/db.js', 'js/gh.js', 'js/ingr.js', 'js/indeling.js', 'js/instellingen.js', 'js/kookboek.js', 'js/herken.js', 'js/bijsnijden.js', 'js/fotos.js',
  'js/gebaren.js', 'js/keuken.js', 'js/tekeningen.js', 'js/timers.js',
  'icons/icon.svg', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(BESTANDEN.map((b) => new Request(b, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.endsWith('/sw.js')) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const netwerk = await Promise.race([
        fetch(e.request, { cache: 'no-cache' }),
        new Promise((_, nee) => setTimeout(() => nee(new Error('traag')), 4000)),
      ]);
      if (netwerk.ok) cache.put(e.request, netwerk.clone());
      return netwerk;
    } catch {
      const bewaard = await cache.match(e.request, { ignoreSearch: true });
      return bewaard || (e.request.mode === 'navigate' ? cache.match('index.html') : Response.error());
    }
  })());
});
