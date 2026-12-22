// Keeps the app working with no signal in the store. Big files are fetched once; code is checked for changes whenever there is a connection,
// skipping the browser's own 10-minute cache so old and new files never mix after an update.
const V = 'gg-4', BIG = /\/(model|vendor)\//;
const FILES = ['./','index.html','app.css','manifest.webmanifest','icon.svg','js/app.js','js/store.js','js/foods.js','js/label.js','js/vision.js','js/tracker.js','js/db.js','js/eyes.js','js/read.js','js/words.js','js/migrate.js','js/zip.js','js/teach.js','teach.html','teach.css','teach.webmanifest','data/items.json','data/products.json','data/usda-all.json'];
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== V && x.startsWith('gg-')).map(x => caches.delete(x)))).then(() => clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  const keep = r => { if (r.ok) { const c = r.clone(); caches.open(V).then(x => x.put(e.request, c)); } return r; };
  e.respondWith(BIG.test(u.pathname) ? caches.match(e.request).then(r => r || fetch(e.request).then(keep)) : fetch(e.request, { cache: 'no-cache' }).then(keep).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
