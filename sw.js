// Keeps the app working in a store with weak or no signal: everything is served from the phone first.
// CODE is swapped as one complete set when REV changes, so old and new files never mix. BIG (the recognizer) is only fetched
// again when BIGREV changes. npm run stamp fills in both.
const REV = '53856cd771';
const BIGREV = 'cc5b133201';
const CODE = ['./','index.html','app.css','manifest.webmanifest','icon.svg','icon-180.png','js/app.js','js/store.js','js/foods.js','js/label.js','js/vision.js','js/tracker.js','js/db.js','js/eyes.js','js/read.js','js/words.js','js/wording.js','js/codes.js','js/plain.js','js/migrate.js','js/zip.js','js/log.js','js/score.js','js/teach.js','teach.html','teach.css','teach.webmanifest','data/items.json','data/products.json','data/usda-all.json'];
const BIG = ['model/eye.onnx','model/head.bin','model/head.json','model/words.json','model/words.bin','model/codes.txt','model/text-find.onnx','model/text-read.onnx','model/text-chars.json','vendor/ort/ort.wasm.bundle.min.mjs','vendor/ort/ort-wasm-simd-threaded.mjs','vendor/ort/ort-wasm-simd-threaded.wasm','vendor/zxing/zxing_reader.wasm','vendor/zxing/es/reader/index.js','vendor/zxing/es/share.js'];
const C = 'gg-code-' + REV, B = 'gg-big-' + BIGREV, big = /\/(model|vendor)\//;
self.addEventListener('install', e => e.waitUntil(caches.open(C).then(c => c.addAll(CODE.map(f => new Request(f, { cache: 'reload' })))).then(() => skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('gg-') && x !== C && x !== B).map(x => caches.delete(x)))).then(() => clients.claim())));
const wait = ms => new Promise((_, no) => setTimeout(no, ms, new Error('slow')));
async function answer(r, u) {
  if (big.test(u.pathname)) { const c = await caches.open(B), had = await c.match(r, { ignoreSearch: true }); if (had) return had; const g = await fetch(r, { cache: 'no-cache' }); if (g.ok) await c.put(r, g.clone()); return g; }
  const had = await (await caches.open(C)).match(r, { ignoreSearch: true }); if (had) return had;
  // Anything else, such as gather.html or a missing data/taught.json: the network, but never wait long for it.
  return Promise.race([fetch(r, { cache: 'no-cache' }), wait(8000)]);
}
self.addEventListener('fetch', e => { const u = new URL(e.request.url); if (e.request.method === 'GET' && u.origin === location.origin) e.respondWith(answer(e.request, u)); });
// 'big' asks which big files are still missing. 'save' fetches the missing ones first; the app sends it once the camera has
// started, because on a first visit some files load before this helper is awake.
self.addEventListener('message', e => { if (e.data !== 'big' && e.data !== 'save') return; e.waitUntil((async () => {
  const c = await caches.open(B); let left = 0;
  for (const f of BIG) if (!(await c.match(f))) { if (e.data === 'save') try { await c.add(f); continue; } catch {} left++; }
  e.source.postMessage({ big: BIG.length, left });
})()); });
