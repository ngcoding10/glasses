// Camera frames in, food ids out. Runs entirely on the device.
import { store, unpack } from './store.js';
import * as ort from '../vendor/ort/ort.wasm.bundle.min.mjs';
const MEAN = [0.48145466, 0.4578275, 0.40821073], STD = [0.26862954, 0.26130258, 0.27577711], SIZE = 224;
let session, head, W, readBarcodes = null, taughtCache = null, cartCache = null;
const cv = document.createElement('canvas'); cv.width = cv.height = SIZE;
const cx = cv.getContext('2d', { willReadFrequently: true });
const bar = document.createElement('canvas'), bx = bar.getContext('2d', { willReadFrequently: true });
const url = p => new URL('../' + p, import.meta.url).href;

async function download(path, total, tell) {
  const r = await fetch(url(path)); if (!r.ok) throw new Error(`${path} did not load (${r.status})`);
  if (!r.body) return new Uint8Array(await r.arrayBuffer());
  const rd = r.body.getReader(), out = []; let n = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; out.push(value); n += value.length; tell?.(Math.min(1, n / total)); }
  const all = new Uint8Array(n); let o = 0; for (const c of out) { all.set(c, o); o += c.length; } return all;
}
let loading;
export const load = tell => loading ||= (async () => {
  ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1;
  ort.env.wasm.wasmPaths = url('vendor/ort/');
  head = await (await fetch(url('model/head.json'))).json();
  W = new Float32Array((await download('model/head.bin')).buffer);
  session = await ort.InferenceSession.create(await download('model/eye.onnx', head.bytes, tell), { executionProviders: ['wasm'] });
})().catch(e => { loading = null; throw e; });

export function square(x, y, s, w, h) { s = Math.max(48, Math.min(s, w, h)); return { x: Math.max(0, Math.min(w - s, x - s / 2)), y: Math.max(0, Math.min(h - s, y - s / 2)), s }; }
export const middle = (w, h, k = 1) => square(w / 2, h / 2, Math.min(w, h) * k, w, h);

export async function embed(src, c) {
  cx.imageSmoothingQuality = 'high'; cx.drawImage(src, c.x, c.y, c.s, c.s, 0, 0, SIZE, SIZE);
  const d = cx.getImageData(0, 0, SIZE, SIZE).data, n = SIZE * SIZE, x = new Float32Array(3 * n);
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) x[k * n + i] = (d[i * 4 + k] / 255 - MEAN[k]) / STD[k];
  return (await session.run({ x: new ort.Tensor('float32', x, [1, 3, SIZE, SIZE]) })).e.data;
}
// Is the thing in the picture being held? Trained on store photos of held and shelved items.
export const heldScore = e => dot(e, head.held.w) + head.held.b;
const dot = (a, b, o = 0) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[o + i]; return s; };
export const forget = () => { taughtCache = cartCache = null; };
const closest = (e, set) => set.reduce((m, v) => Math.max(m, dot(e, v)), -1);

// Every known food gets a score; taught looks add to it. wanted = ids on the list, nudged up slightly.
export function classify(e, wanted = new Set()) {
  taughtCache ||= Object.entries(store.taught).map(([id, l]) => [id, l.map(unpack)]);
  const z = new Map(); let nothing = -1e9;
  head.ids.forEach((id, i) => { const v = head.scale * dot(e, W, i * 512); if (id) z.set(id, v); else nothing = Math.max(nothing, v); });
  const base = head.scale * head.unknown;
  for (const [id, looks] of taughtCache) { const s = closest(e, looks), b = head.taughtGain * Math.exp(-head.taughtFall * (1 - s)); z.set(id, (z.has(id) ? Math.max(z.get(id), base) : base) + b); }
  for (const id of wanted) if (z.has(id)) z.set(id, z.get(id) + head.listNudge);
  const r = [...z].sort((a, b) => b[1] - a[1]), top = Math.max(r[0][1], nothing);
  let sum = Math.exp(nothing - top); for (const [, v] of r) sum += Math.exp(v - top);
  const best = r.slice(0, 3).map(([id, v]) => ({ id, p: Math.exp(v - top) / sum, z: v }));
  return { best, id: best[0].p >= head.sure && best[0].z >= base ? best[0].id : null };
}
export const cartTaught = () => store.cart.yes.length >= 4;
export function looksLikeCart(e) {
  cartCache ||= { yes: store.cart.yes.map(unpack), no: store.cart.no.map(unpack) };
  const y = closest(e, cartCache.yes), n = closest(e, cartCache.no); return { yes: y, no: n, is: y >= store.settings.cartBar && y > n + .02 };
}
export async function barcode(src, w, h) {
  if (!readBarcodes) { const m = await import('../vendor/zxing/es/reader/index.js'); m.prepareZXingModule({ overrides: { locateFile: () => url('vendor/zxing/zxing_reader.wasm') } }); readBarcodes = m.readBarcodes; }
  const k = Math.min(1, 960 / Math.max(w, h)); bar.width = w * k; bar.height = h * k; bx.drawImage(src, 0, 0, bar.width, bar.height);
  const r = await readBarcodes(bx.getImageData(0, 0, bar.width, bar.height), { formats: ['EAN13', 'EAN8', 'UPCA', 'UPCE'], maxNumberOfSymbols: 1 });
  return r[0]?.isValid ? r[0].text : null;
}
