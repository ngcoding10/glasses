// Everything the app remembers: list, taught looks, custom foods, settings. Kept in this browser only.
// Taught looks are kept in IndexedDB (js/db.js); everything else in localStorage.
import { allLooks, putLooks } from './db.js';
const KEY = 'grocery-glasses-v1';
const blank = () => ({ list: [], foods: [], taught: {}, cart: { yes: [], no: [] }, products: {}, score: [], settings: { speak: true, requireHand: true, barcodes: true, words: true, cartBar: 0.8 } });
let s = blank();
try { const raw = JSON.parse(localStorage.getItem(KEY)); if (raw) s = { ...s, ...raw, settings: { ...s.settings, ...raw.settings } }; } catch {}
export const store = s;
const subs = new Set();
export const onChange = f => subs.add(f);
export const MAX_LOOKS = 80;
export function save() {
  const { taught, ...rest } = s;
  let ok = true; try { localStorage.setItem(KEY, JSON.stringify(rest)); } catch { ok = false; }
  subs.forEach(f => f()); return ok;
}

// Adds looks to an item (or removes the item with looks = null) and writes it to IndexedDB.
export async function setTaught(id, looks, add = true) {
  if (looks === null) delete s.taught[id]; else s.taught[id] = (add ? [...(s.taught[id] || []), ...looks] : looks).slice(-MAX_LOOKS);
  await putLooks(id, s.taught[id] || null); subs.forEach(f => f());
}
// Loads taught looks, and moves any left in localStorage by the first version into IndexedDB.
export async function loadTaught() {
  const old = s.taught, have = await allLooks();
  s.taught = have;
  for (const [id, l] of Object.entries(old || {})) if (!have[id]) await setTaught(id, l, false);
  if (navigator.storage?.persist) navigator.storage.persist().catch(() => {});
  save();
}

// Embeddings are stored as 512 signed bytes in base64, about 700 characters a look.
export function pack(e) {
  let m = 0; for (const v of e) m = Math.max(m, Math.abs(v));
  let t = ''; for (const v of e) t += String.fromCharCode(Math.round(v / m * 127) & 255); return btoa(t);
}
export function unpack(b) {
  const r = Int8Array.from(atob(b), c => c.charCodeAt(0)), o = new Float32Array(r.length); let n = 0;
  for (let i = 0; i < r.length; i++) { o[i] = r[i]; n += o[i] * o[i]; }
  n = Math.sqrt(n) || 1; return o.map(v => v / n);
}

export const exportAll = () => JSON.stringify({ kind: KEY, ...s });
export async function importAll(text) {
  const d = JSON.parse(text); if (d.kind !== KEY) throw new Error('That file was not exported from this app.');
  for (const k of ['list', 'foods']) if (Array.isArray(d[k])) { const have = new Set(s[k].map(x => x.id)); s[k].push(...d[k].filter(x => x && x.id && !have.has(x.id))); }
  for (const [id, looks] of Object.entries(d.taught || {})) await setTaught(id, [...new Set([...(s.taught[id] || []), ...looks])], false);
  for (const k of ['yes', 'no']) s.cart[k] = [...new Set([...s.cart[k], ...(d.cart?.[k] || [])])].slice(-40);
  Object.assign(s.products, d.products || {}); save();
}
