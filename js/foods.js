// The food table. Recognition only ever produces an id; everything else is looked up here.
import { store, save } from './store.js';
import { kindOf } from './words.js';
import { findCode } from './codes.js';
import { covers, shortFor } from './plain.js';
export { covers };
export const KEYS = ['kcal','fat','sat','trans','chol','sodium','carb','fiber','sugar','protein','vitD','calcium','iron','potassium','vitA','vitC'];
export let items = [];
let usda = null;
export async function loadFoods() { items = await (await fetch('data/items.json')).json(); }
// Whole Foods and 365 products with their own labels, gathered by gather.html. Works with no signal.
let shelf = new Map();
const bare = code => String(code).replace(/^0+/, ''); // the same barcode is written with 12 or 13 digits
export async function loadShelf() { try { const r = await fetch('data/products.json'); if (r.ok) shelf = new Map((await r.json()).map(p => [bare(p.barcode), { ...p, id: 'upc-' + p.barcode, brand: p.brand || '', source: 'Open Food Facts' }])); } catch {} return shelf.size; }
export const searchShelf = (q, n = 8) => { const w = norm(q).split(' ').filter(Boolean); if (!w.length) return []; const out = []; for (const p of shelf.values()) { const t = ` ${norm(`${p.brand} ${p.name}`)} `; if (w.every(x => t.includes(` ${x}`))) out.push([t.length, p]); } return out.sort((a, b) => a[0] - b[0]).slice(0, n).map(x => x[1]); };
export const all = () => [...items, ...store.foods];
export const byId = id => items.find(i => i.id === id) || store.foods.find(i => i.id === id) || store.products[id] || (id?.startsWith?.('upc-') && shelf.get(bare(id.slice(4)))) || null;

export const norm = t => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9% ]+/g, ' ').replace(/\s+/g, ' ').trim()
  .split(' ').map(w => w.length > 3 ? w.replace(/(ch|sh|x)es$/, '$1').replace(/ies$/, 'y').replace(/oes$/, 'o').replace(/([^s])s$/, '$1') : w).join(' ');
const namesOf = f => [f.name, ...(f.aliases || [])].map(norm);

// "2 ripe mangoes" -> the mango entry. Exact names win, then the longest known name inside the text.
export function resolve(text) {
  const q = norm(text.replace(/^\s*[\d./]+\s*(x|lbs?|oz|bags?|bunch(es)?|cans?|pounds?|boxes|box)?\s+(of\s+)?/i, ''));
  if (!q) return null; const plain = shortFor(text) || covers(text)?.[0]; if (plain) return plain;
  const exact = all().find(f => norm(f.name) === q) || all().find(f => namesOf(f).includes(q)); if (exact) return exact.id;
  let best = null;
  for (const f of all()) for (const n of namesOf(f)) if (n.length > 2 && ` ${q} `.endsWith(` ${n} `) && (!best || n.length > best.n)) best = { id: f.id, n: n.length };
  return best?.id ?? null;
}

// Which open list line does this food satisfy? An exact line wins over a plain word like "cheese".
export function lineFor(food) {
  if (!food) return null;
  const open = store.list.filter(l => !l.done), names = namesOf(food);
  return open.find(l => l.food === food.id && !covers(l.text)) || (food.barcode && byId(food.kind) ? lineFor(byId(food.kind)) : null) || open.find(l => names.includes(norm(l.text)) && !covers(l.text))
    || (food.barcode ? open.find(l => { const have = new Set(norm(`${food.brand || ''} ${food.name}`).split(' ')); const want = norm(l.text).split(' '); return want.every(w => have.has(w)) && !covers(l.text); }) : null)
    || open.find(l => covers(l.text)?.includes(food.id)) || null;
}
// Everything that would cross off a line that is still open: item id -> line id.
export function wanted() {
  const out = new Map(), open = store.list.filter(l => !l.done), put = (id, l) => id && !out.has(id) && out.set(id, l.id);
  for (const l of open) if (!covers(l.text)) { put(l.food, l); const t = norm(l.text); for (const f of all()) if (namesOf(f).includes(t)) put(f.id, l); }
  for (const l of open) for (const id of covers(l.text) || []) put(id, l);
  return out;
}

export async function loadUsda() { return usda ||= await (await fetch('data/usda-all.json')).json(); }
export async function searchUsda(q, n = 25) {
  const d = await loadUsda(), w = norm(q).split(' ').filter(Boolean); if (!w.length) return [];
  return d.foods.map(f => { const t = norm(f[1]); if (!w.every(x => t.includes(x))) return null; return { f, r: (w.every(x => ` ${t} `.includes(` ${x} `)) ? 0 : 200) + (t.startsWith(w[0] + ' ') ? 0 : 50) + (/\braw\b/.test(t) ? 0 : 10) + t.length / 10 }; })
    .filter(Boolean).sort((a, b) => a.r - b.r).slice(0, n).map(({ f }) => ({ usda: f[0], usdaName: f[1], grams: f[2], serving: f[3], per100: f[4] }));
}
export const slug = t => 'my-' + norm(t).replace(/ /g, '-');
export function addFood(f) { const i = store.foods.findIndex(x => x.id === f.id); if (i >= 0) store.foods[i] = { ...store.foods[i], ...f }; else store.foods.push(f); save(); return byId(f.id); }

// CSV: name is required. aliases (split by ;), serving, grams, and any nutrient column per serving.
export function importCsv(text) {
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) { const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"') q = true; else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; } else cell += c; }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const head = (rows.shift() || []).map(h => h.trim().toLowerCase()), at = n => head.indexOf(n.toLowerCase());
  if (at('name') < 0) throw new Error('The first row needs a column called name.');
  let n = 0;
  for (const r of rows) { const g = k => at(k) < 0 ? '' : (r[at(k)] || '').trim(); if (!g('name')) continue;
    const grams = parseFloat(g('grams')) || 100, per100 = KEYS.map(k => { const v = parseFloat(g(k)); return isNaN(v) ? null : v * 100 / grams; });
    const f = { id: slug(g('name')), name: g('name'), aliases: g('aliases').split(';').map(x => x.trim()).filter(Boolean), serving: g('serving') || `${grams} g`, grams, per100: per100.some(v => v != null) ? per100 : undefined, source: 'Your table' };
    const i = store.foods.findIndex(x => x.id === f.id); if (i >= 0) store.foods[i] = f; else store.foods.push(f); n++; }
  save(); return n;
}

// Packaged food by barcode, from Open Food Facts. Every product found is kept for offline use. With no connection, the list
// in js/codes.js still says what it is, and the label is looked up again later.
const tried = new Map();
export async function product(code) {
  const id = 'upc-' + code, known = byId(id); if (known && !known.brief) return known;
  if (Date.now() - (tried.get(id) || 0) < 30e3) return known; tried.set(id, Date.now()); // the same barcode is read several times a second
  const brief = known || await findCode(code).then(c => c && { id, barcode: code, ...c, serving: '', brief: true, source: 'Open Food Facts' }).catch(() => null), spare = () => { store.products[id] = brief; save(); return brief; };
  let p; try {
    const r = await fetch(`https://world.openfoodfacts.org/api/v2/product/${code}.json?fields=product_name,brands,serving_size,serving_quantity,nutriments`, { signal: AbortSignal.timeout(brief ? 3000 : 8000) });
    if (r.status === 404) return brief ? spare() : null; if (!r.ok) throw new Error('lookup ' + r.status); p = (await r.json()).product;
  } catch (e) { if (brief) return spare(); throw e; }
  if (!p?.product_name) return brief ? spare() : null;
  const n = p.nutriments || {}, g = (k, m = 1) => typeof n[k + '_100g'] === 'number' ? n[k + '_100g'] * m : null;
  const per100 = [g('energy-kcal'), g('fat'), g('saturated-fat'), g('trans-fat'), g('cholesterol', 1e3), g('sodium', 1e3), g('carbohydrates'), g('fiber'), g('sugars'), g('proteins'), g('vitamin-d', 1e6), g('calcium', 1e3), g('iron', 1e3), g('potassium', 1e3), g('vitamin-a', 1e6), g('vitamin-c', 1e3)];
  const grams = +p.serving_quantity || 100;
  const f = { id, barcode: code, name: p.product_name, brand: (p.brands || '').split(',')[0], kind: kindOf(p.product_name, items, p.brands || '') || brief?.kind || undefined, serving: p.serving_size || `${grams} g`, grams, per100: per100[0] == null && per100[1] == null ? undefined : per100, source: 'Open Food Facts' };
  store.products[id] = f; save(); return f;
}
