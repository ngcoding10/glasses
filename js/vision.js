// Camera frames in, food ids out. Runs entirely on the device.
import { store, unpack } from './store.js';
import { webLooksHere } from './db.js';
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
  await loadWeb();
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
export const alike = (a, b) => dot(a, b);
export const modelVersion = () => head?.version;
export const forget = () => { taughtCache = cartCache = null; };
const closest = (e, set) => set.reduce((m, v) => Math.max(m, dot(e, v)), -1);

// Score of every catalog item. An item can have several rows, such as loose cashews and a bag of cashews. The best one counts.
function catalog(e) {
  const z = new Map(); let nothing = -1e9;
  head.ids.forEach((id, i) => { const v = head.scale * (dot(e, W, i * 512) - (head.shift?.[i] || 0)); if (!id) nothing = Math.max(nothing, v); else if (!(z.get(id) >= v)) z.set(id, v); });
  return { z, nothing };
}
const first = z => { let id = null, m = -1e9; for (const [k, v] of z) if (v > m) { m = v; id = k; } return id; };
// What you taught, plus what the catalog alone took it for at the time. A taught oat yogurt may beat "Yogurt" on a close
// look, but needs a much closer one to beat "Apple".
function taughtLooks() {
  return Object.entries(store.taught).map(([id, l]) => {
    const looks = l.map(unpack), step = Math.max(1, looks.length / 12), n = new Map(); let k = 0;
    for (let i = 0; i < looks.length; i += step) { const f = first(catalog(looks[Math.floor(i)]).z); n.set(f, (n.get(f) || 0) + 1); k++; }
    return [id, looks, new Set([...n].filter(([, c]) => c >= .15 * k).map(([f]) => f))];
  });
}
// Catalog scores, then package photos from the web, then what you taught, then words on the label, then a nudge for the list.
// wanted: Map of item id -> list line, from foods.js wanted().
// words: Map of id -> points for or against it, from js/wording.js, on the same scale as the catalog scores.
// web: package patterns gathered from Open Food Facts, weaker than anything you taught yourself.
export function classify(e, wanted = new Set(), words = null, web = webLooks, o = null) {
  taughtCache ||= taughtLooks();
  const { z, nothing } = catalog(e), base = head.scale * head.unknown, seen = first(z), says = id => words?.get(id) || 0;
  if (web && (o?.g ?? head.webGain)) { const g = o?.g ?? head.webGain, k = o?.k ?? head.webFall; for (const [id, looks] of web) if (looks.length && z.has(id)) z.set(id, z.get(id) + g * Math.exp(-k * (1 - closest(e, looks)))); }
  const lead = Math.max(...z.values());
  if (words) { for (const [id, v] of z) z.set(id, v + says(id)); for (const [id, v] of words) if (!z.has(id)) z.set(id, Math.max(base, lead - head.wordLag) + v); }
  // The label speaks for a taught product as much as it speaks for the kinds of thing that product looks like, so a taught
  // yogurt gains from "yogurt" and loses to a bag that says "granola".
  for (const [id, looks, took] of taughtCache) {
    const from = Math.max(base, lead - head.taughtLag - (took.has(seen) ? 0 : head.taughtOther)), said = words ? Math.max(words.has(id) ? says(id) : -1e9, ...[...took].map(says)) : 0;
    z.set(id, Math.max(z.get(id) ?? -1e9, from + head.taughtGain * Math.exp(-head.taughtFall * (1 - closest(e, looks))) + said));
  }
  const many = new Map(); for (const l of wanted.values()) many.set(l, (many.get(l) || 0) + 1);
  for (const [id, l] of wanted.entries()) if (z.has(id)) z.set(id, z.get(id) + (many.get(l) > 1 ? head.kindNudge : head.listNudge)); // a line that takes many kinds gets a smaller push for each
  const r = [...z].sort((a, b) => b[1] - a[1]), top = Math.max(r[0][1], nothing);
  let sum = Math.exp(nothing - top); for (const [, v] of r) sum += Math.exp(v - top);
  const best = r.slice(0, 3).map(([id, v]) => ({ id, p: Math.exp(v - top) / sum, z: v }));
  // When several kinds would cross off the same line, being sure it is one of them is enough: yogurt or Greek yogurt.
  const line = wanted.get?.(best[0].id); let p = best[0].p; if (line) { p = 0; for (const [id, v] of r) if (wanted.get(id) === line) p += Math.exp(v - top) / sum; }
  return { best, id: p >= head.sure && best[0].z >= base ? best[0].id : null };
}
let webLooks = null;
// Ready-made patterns from data/, or the ones this device gathered itself. Only valid for the model they were made with.
export async function loadWeb() {
  if (!head.webGain) return 0; // the rows in head.bin already learned from these photos, and matching them one by one added under a point
  const unit = a => { let n = 0; for (const v of a) n += v * v; n = Math.sqrt(n) || 1; return Float32Array.from(a, v => v / n); }, by = new Map(), put = (id, a) => by.has(id) ? by.get(id).push(unit(a)) : by.set(id, [unit(a)]);
  try { const m = await (await fetch(url('data/packages.json'))).json(); if (m.model === head.version) { const b = new Int8Array(await (await fetch(url('data/packages.bin'))).arrayBuffer()); m.ids.forEach((id, i) => put(id, b.subarray(i * 512, i * 512 + 512))); } } catch {}
  if (!by.size) try { for (const [id, l] of await webLooksHere()) if (l.v === head.version) for (const x of l.looks) put(id, x.e); } catch {}
  webLooks = by.size ? [...by] : null; return by.size;
}
export const cartTaught = () => store.cart.yes.length >= 4;
export function looksLikeCart(e) {
  cartCache ||= { yes: store.cart.yes.map(unpack), no: store.cart.no.map(unpack) };
  const y = closest(e, cartCache.yes), n = closest(e, cartCache.no); return { yes: y, no: n, is: y >= store.settings.cartBar && y > n + .02 };
}
export async function loadBarcodes() {
  if (readBarcodes) return; const m = await import('../vendor/zxing/es/reader/index.js'), o = { overrides: { locateFile: () => url('vendor/zxing/zxing_reader.wasm') } };
  await m.prepareZXingModule({ ...o, fireImmediately: true }); readBarcodes = m.readBarcodes;
}
export async function barcode(src, w, h) {
  await loadBarcodes();
  const k = Math.min(1, 960 / Math.max(w, h)); bar.width = w * k; bar.height = h * k; bx.drawImage(src, 0, 0, bar.width, bar.height);
  const r = await readBarcodes(bx.getImageData(0, 0, bar.width, bar.height), { formats: ['EAN13', 'EAN8', 'UPCA', 'UPCE'], maxNumberOfSymbols: 1 });
  return r[0]?.isValid ? r[0].text : null;
}
