// Matches words read off a package to catalog items. No camera or model code, so tests can replay label text.
import { norm } from './foods.js';

// One wrong letter is allowed in words of five letters or more, since labels curve and glare.
function near(a, b) {
  if (a === b) return true; if (Math.min(a.length, b.length) < 5 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0, miss = 0;
  while (i < a.length && j < b.length) { if (a[i] === b[j]) { i++; j++; continue; } if (++miss > 1) return false; if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; } }
  return miss + (a.length - i) + (b.length - j) <= 1;
}
// Words that name a flavor or a claim, not the product, when they stand alone on a label.
const WEAK = new Set(['salt', 'honey', 'sugar', 'water', 'vanilla', 'cinnamon', 'plant', 'wrap', 'cake', 'pepper', 'chocolate bar', 'mint', 'sage']);
let index = null, indexed = null;
function phrases(foods) {
  if (index && indexed === foods.length) return index;
  indexed = foods.length; index = [];
  for (const f of foods) for (const n of new Set([f.name, ...(f.aliases || [])].map(norm))) { const w = n.split(' ').filter(Boolean); if (n.length > 2) index.push({ id: f.id, n, w, main: norm(f.name) === n }); }
  return index;
}
// lines: [{ text, size }], size = letter height as a share of the picture. Returns a Map of id -> strength, 0 to 1.
export function matchWords(lines, foods) {
  const toks = []; lines.forEach((l, k) => norm(l.text.replace(/([a-z])([A-Z])/g, '$1 $2')).split(' ').forEach(t => t && toks.push({ t, k, size: l.size })));
  if (!toks.length) return new Map();
  const big = Math.max(...toks.map(t => t.size)), hits = [];
  for (const p of phrases(foods)) {
    // "OATMILK" printed as one word still means oat milk.
    const joined = p.w.length > 1 ? toks.findIndex(t => near(t.t, p.w.join(''))) : -1;
    if (joined >= 0) { hits.push({ ...p, used: new Set([joined]), size: toks[joined].size }); continue; }
    const used = p.w.map(w => { let b = -1; toks.forEach((t, i) => { if (near(t.t, w) && (b < 0 || t.size > toks[b].size)) b = i; }); return b; });
    if (used.includes(-1)) continue;
    // Words of one phrase have to sit on the same line or on neighboring lines.
    const ks = used.map(i => toks[i].k); if (Math.max(...ks) - Math.min(...ks) > 1) continue;
    hits.push({ ...p, used: new Set(used), size: Math.min(...used.map(i => toks[i].size)) });
  }
  // "Almond butter" beats "almonds" and "butter" when it explains the same words.
  const kept = hits.filter(h => !hits.some(o => o !== h && o.used.size > h.used.size && [...h.used].every(i => o.used.has(i))));
  const out = new Map();
  for (const h of kept) { let s = .35 + .65 * h.size / big; if (h.w.length > 1) s = Math.min(1, s * 1.25); if (WEAK.has(h.n) && h.w.length === 1) s *= .4; if (!h.main) s *= .9; out.set(h.id, Math.max(out.get(h.id) || 0, s)); }
  return out;
}

// What kind of thing a product name describes. "Dark Chocolate Sea Salt Cashews" are cashews: the last thing named, before any "with".
let starts = null, startsFor = null;
export function typeOfName(name, foods) {
  const all = phrases(foods); if (startsFor !== all) { startsFor = all; starts = new Map(); for (const p of all) { const l = starts.get(p.w[0]); if (l) l.push(p); else starts.set(p.w[0], [p]); } }
  const cut = norm(name.replace(/\b(with|made from|in a|in|flavou?red|for)\b.*$/i, m => name.toLowerCase().indexOf(m.toLowerCase()) > 3 ? '' : m).replace(/[()].*$/, '')).split(' ').filter(Boolean); let best = null;
  for (let i = 0; i < cut.length; i++) for (const p of starts.get(cut[i]) || []) if (p.w.every((w, k) => cut[i + k] === w)) { const end = i + p.w.length; if (!best || end > best.end || (end === best.end && p.w.length > best.n) || (end === best.end && p.w.length === best.n && p.main && !best.main)) best = { id: p.id, end, n: p.w.length, main: p.main }; }
  return best?.id ?? null;
}
