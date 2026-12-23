// What a package probably is, judged from the words and brands on it. Learned from the names of about 200,000 US products
// in Open Food Facts, plus a hand-written list for household things. "Kettle" speaks for potato chips and "Oatly" for oat milk.
import { norm } from './foods.js';
const url = p => new URL('../' + p, import.meta.url).href;
let T = null, loading;
// raw: { json, bin } lets tests load the table from disk.
export function setWords({ json, bin }) {
  const at = new Map(), n = json.n, total = n.reduce((a, b) => a + b, 0), start = new Uint32Array(n.length + 1), short = new Map();
  n.forEach((c, i) => { start[i + 1] = start[i] + c; at.set(json.words[i], i); });
  // Every way to drop one letter from a known word, so a misread letter can be looked up instead of searched for.
  for (const w of json.words) if (w.length >= 5 && !w.includes(' ')) for (let i = 0; i < w.length; i++) { const k = w.slice(0, i) + w.slice(i + 1), l = short.get(k); if (!l) short.set(k, [w]); else if (!l.includes(w)) l.push(w); }
  T = { at, start, short, kinds: json.kinds, unit: json.unit, kind: new Uint16Array(bin, 0, total), val: new Int8Array(bin, total * 2, total), fixed: new Map() };
}
export const loadWords = () => loading ||= (async () => {
  const [json, bin] = await Promise.all([fetch(url('model/words.json')).then(r => r.json()), fetch(url('model/words.bin')).then(r => r.arrayBuffer())]); setWords({ json, bin });
})().catch(e => { loading = null; throw e; });

const weight = w => { let m = 0; const i = T.at.get(w); for (let j = T.start[i]; j < T.start[i + 1]; j++) m = Math.max(m, Math.abs(T.val[j])); return m; };
// A word the table does not know: one letter off in a word of five letters or more, or two words printed as one.
function fix(w) {
  if (T.fixed.has(w)) return T.fixed.get(w); let out = null;
  if (w.length >= 5) {
    const c = new Set(T.short.get(w)); for (let i = 0; i < w.length; i++) { const k = w.slice(0, i) + w.slice(i + 1); if (k.length >= 5 && T.at.has(k)) c.add(k); for (const t of T.short.get(k) || []) if (t.length === w.length) c.add(t); }
    if (c.size) out = [[...c].sort().reduce((a, b) => weight(b) > weight(a) ? b : a)];
  }
  if (!out && w.length >= 7) for (let i = 3; i <= w.length - 3; i++) if (T.at.has(w.slice(0, i)) && T.at.has(w.slice(i))) { out = [w.slice(0, i), w.slice(i)]; break; }
  if (T.fixed.size > 4000) T.fixed.clear(); T.fixed.set(w, out); return out;
}
// lines: [{ text, size, sure }] from top to bottom. Returns a Map of word -> weight. Big, clearly read words count for more,
// because small print and packages in the background are read too.
export function wordsIn(lines) {
  const out = new Map(), put = (k, a) => { if (T.at.has(k) && !(out.get(k) >= a)) out.set(k, a); }, big = Math.max(...lines.map(l => l.size)); let last = null;
  for (const l of lines) {
    const a = (l.size / big) ** .4 * Math.sqrt(Math.max(0, ((l.sure ?? 1) - .5) / .5)), w = [];
    for (const x of norm(l.text.replace(/([a-z])([A-Z])/g, '$1 $2')).split(' ')) { if (!x) continue; if (T.at.has(x)) w.push([x, a]); else { const f = fix(x); if (f) for (const y of f) w.push([y, a * .7]); else w.push([x, 0]); } }
    for (const [x, b] of w) if (b) put(x, b);
    for (let i = 1; i < w.length; i++) put(w[i - 1][0] + ' ' + w[i][0], Math.min(w[i - 1][1], w[i][1]));
    if (last && w.length) put(last[0] + ' ' + w[0][0], Math.min(last[1], w[0][1])); // "Potato" above "Chips"
    if (w.length) last = w[w.length - 1];
  }
  return out;
}
// Points for and against every kind of item, on the same scale as the catalog scores.
export function pointsFor(words) {
  const sum = new Float32Array(T.kinds.length); for (const [w, a] of words) { const i = T.at.get(w); if (i != null) for (let j = T.start[i]; j < T.start[i + 1]; j++) sum[T.kind[j]] += a * T.val[j]; }
  const out = new Map(); sum.forEach((v, k) => { if (v) out.set(T.kinds[k], v * T.unit); }); return out;
}
