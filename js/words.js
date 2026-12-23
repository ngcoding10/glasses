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
  const key = foods.length + ' ' + foods.at(-1)?.id; if (index && indexed === key) return index;
  indexed = key; index = [];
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

// Stricter, for products: the item has to be the thing itself, with only descriptions around it. "Oyster Sauce" is not
// oysters and "Vanilla Yogurt Bar, Strawberry" is not strawberries. Returns null when unsure, because a wrong kind would
// cross off the wrong line.
let PLAIN, FLAVOR, FRESH, VAGUE, SNACK; // filled on first use, because foods.js and this file load each other
function lists() {
  const set = t => new Set(norm(t).split(' '));
  PLAIN = set(`organic roasted unroasted toasted salted unsalted lightly sea himalayan original natural all plain classic traditional whole wholes sliced slice slices shredded crumbled crumbles crumble grated diced chopped minced crushed ground stick sticks
  large medium small mini jumbo extra super big giant firm silken loin arabica roast decaf grade a aa oz lb lbs g kg ml l ct count pack packs family size sized value bag can cans canned jar bottle bottled box boxed pouch cup cups tub loaf carton single serve unsweetened sweetened less reduced low lower lowfat fat free nonfat skim full part no non zero added sodium calorie light lite
  gluten dairy lactose vegan vegetarian keto paleo kosher halal gmo usda certified certifed fresh freshly frozen dry dried raw pitted unpitted seedless seeded unseeded shelled unshelled inshell boneless skinless bone skin on off thin thick cut cuts center end piece pieces half halves floret spear tip baby young style flavor flavored flavour naturally artificially restaurant kettle cooked uncooked precooked fully smoked hardwood applewood uncured cured seasoned marinated blanched unblanched sprouted fermented instant quick rolled steel old fashioned
  pasture raised cage range grass fed finished farm farmed wild caught sustainably responsibly atlantic pacific alaskan alaska sockeye coho norwegian local premium select choice clover wildflower orange-blossom iodized kosher cane granulated confectioner table filtered unpasteurized prime best quality gourmet artisan homestyle home made homemade stone world handmade hand crafted crafted simply simple pure virgin refined unrefined unfiltered filtered cold pressed fine coarse powder powdered stuffed breaded crusted baked oven popped puffed
  italian french greek mexican american california californian spanish english thai japanese korean moroccan turkish sicilian mild hot spicy sharp aged creamy crunchy smooth chunky crispy crunch soft tender ripe red green yellow white black brown golden blue purple dark pink
  and or of the an our my new with percent dha omega 100% 2% 1% 0% peeled unpeeled washed ready to eat cook air chilled vacuum packed blend mix mixed assorted variety bulk everyday 365 food market brand imported product fillet filet portion strip link patty ring tail claw meat leg cocktail deluxe fancy supreme halves kernel nut seed fruit berry bean`);
  FLAVOR = set('honey maple vanilla cinnamon garlic herb lemon lime salt sugar pepper chocolate caramel butter cheese strawberry raspberry blueberry peach mango cherry orange apple coconut banana smoke bbq barbecue buffalo teriyaki sriracha chipotle jalapeno onion rosemary basil ginger mint cocoa mocha espresso');
  FRESH = set('organic fresh baby large medium small mini jumbo extra bag count ct lb lbs oz g ripe ready to eat red green yellow white black brown golden blue purple pink local whole pack loose bunch bunched grade a premium california californian usda the and of on vine seedless hothouse greenhouse grown natural sweet hass haas');
  VAGUE = new Set(['fish', 'beef', 'chicken', 'turkey', 'salad', 'candy', 'melon', 'plant', 'vanilla', 'wing', 'rib', 'squash', 'steak', 'wrap', 'candle', 'danish', 'gala', 'fuji', 'halo', 'cutie', 'puff', 'supplement', 'plant based', 'vinegar', 'pepper', 'chip', 'juice shot', 'smoke', 'fry', 'vitamin c', 'vitamin d'].map(norm));
  SNACK = set('chip crisp puff popcorn cracker pretzel nut almond cashew peanut pistachio pecan walnut seed snack stick jerky straw twist thin pop wing noodle ramen seaweed dip oatmeal yogurt spray dressing creamer latte coffee tea bar cookie candy gum');
}
const HOUSE = /\b(whole ?foods?( market)?( kitchens?)?|365( everyday value)?( by)?|everyday value)\b/gi;
export function kindOf(name, foods, brand = '') {
  if (!PLAIN) lists(); typeOfName('', foods); const dept = new Map(foods.map(f => [f.id, f.dept])), own = new Set(norm(brand).split(' ').filter(x => x.length > 2));
  if (/salt\s*(&|and|'?n'?|\+|,)?\s*(cracked\s*)?(malt\s*)?vinegar|sour cream\s*(&|and|'?n'?|\+|,)?\s*(onion|chive|cheddar)|cheddar\s*(&|and)\s*sour|honey\s*(bbq|barbecue|roasted|dijon)|(chili|jalapeno|limon|salt)\s*(&|and|y|con)\s*(lime|limon|pepper)/i.test(name.replace(/&\w+;/g, '&')) && !/chip|crisp/i.test(name)) return null;
  const parts = name.replace(HOUSE, ' ').replace(/\([^)]*\)|&\w+;/g, ' ').split(/[,:;|]| [-–—] /).map(p => p.replace(/\s(with|w\/|made from|in|for|from)\s.*$/i, '')), found = [];
  const small = x => /^\d/.test(x) || x.length < 2, plain = x => PLAIN.has(x) || own.has(x) || small(x), soft = x => PLAIN.has(x) || small(x) || FLAVOR.has(x), fresh = x => FRESH.has(x) || own.has(x) || small(x);
  // These are also flavors, so the words in front may only describe them: "Salt & Vinegar" is chips and "Apple Butter" is not butter.
  const FLAV = new Set(['butter', 'sour-cream', 'salt', 'sugar', 'brown-sugar', 'black-pepper', 'cinnamon', 'balsamic-vinegar', 'apple-cider-vinegar', 'garlic-powder', 'cheese', 'cream-cheese', 'parmesan', 'swiss-cheese', 'gouda', 'feta', 'honey', 'mustard', 'ranch', 'hot-sauce', 'bbq-sauce', 'maple-syrup', 'vanilla-extract', 'caramels', 'chocolate-bar', 'chili-powder', 'salsa', 'everything-bagel-seasoning']);
  const mild = p => p.w.some(x => FLAVOR.has(x)) && p.w.every(x => FLAVOR.has(x) || PLAIN.has(x)); // only a flavor, such as sea salt
  const last = (w, skip) => { let b = null; for (let i = 0; i < w.length; i++) for (const p of starts.get(w[i]) || []) if (!VAGUE.has(p.n) && !(skip && mild(p)) && p.w.every((x, k) => w[i + k] === x)) { const end = i + p.w.length; if (!b || end > b.end || (end === b.end && (p.w.length > b.p.w.length || (p.w.length === b.p.w.length && p.main && !b.p.main)))) b = { p, i, end }; } return b; };
  for (const part of parts) {
    const w = norm(part).split(' ').filter(Boolean); if (!w.length) continue; let b = last(w);
    if (b ? parts.length > 1 && w.every(x => own.has(x)) : w.every(plain)) continue; if (b && mild(b.p) && b.i > 0) b = last(w, true) || b; // "Whole Milk Yogurt Vanilla" is yogurt
    const raw = b && dept.get(b.p.id) === 'Produce', ok = b && w.slice(b.end).every(raw ? x => FRESH.has(x) || small(x) : soft) && (!raw || w.slice(0, b.i).every(fresh)) && !(FLAV.has(b.p.id) && (w.slice(0, b.i).some(x => SNACK.has(x)) || (/^(butter|sour-cream|salt|balsamic-vinegar|apple-cider-vinegar|black-pepper|honey|mustard)$/.test(b.p.id) && w.slice(0, b.i).some(x => FLAVOR.has(x)))));
    if (!found.length && !ok) return null; if (ok && (!found.length || (!raw && !mild(b.p)) || dept.get(found[0]) === 'Produce')) found.push(b.p.id);
  }
  // "Kale, garlic & cheese ravioli" or "almonds, cashews, pecans" name several things, so it is not simply the first.
  return found.length && found.every(id => id === found[0]) ? found[0] : null;
}
