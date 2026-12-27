// Keeps the whole app on the phone so it opens without a signal. Change V to ship new files.
const V = 'v3', FILES = ['./', 'index.html', 'style.css', 'app.js', 'router.js', 'search.js', 'manifest.json', 'icon.svg', 'vendor/maplibre-gl.js', 'vendor/maplibre-gl.css', 'vendor/overpass.woff2', 'data/basemap.json', 'data/routes.json', 'data/streets.json', 'data/places.json', 'data/businesses.json', 'data/addresses.json'];
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== V).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => { if (e.request.method === 'GET' && new URL(e.request.url).origin === location.origin) e.respondWith(caches.match(e.request).then(r => r || fetch(e.request))); });
