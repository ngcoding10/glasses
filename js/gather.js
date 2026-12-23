// Studies package photos and collects Whole Foods products from Open Food Facts (Open Database License, photos CC BY-SA).
// Uses their bulk copies, as they ask for anything this size: the product table on Hugging Face and the photo copy on AWS.
// Keeps only recognition patterns and product facts, never the photos.
import * as F from './foods.js';
import * as V from './vision.js';
import { kindOf } from './words.js';
import { loadReader, readWords } from './read.js';
import { loadWords, wordsIn } from './wording.js';
import { says } from './eyes.js';
import { getWeb, putWeb } from './db.js';
import { zip } from './zip.js';
import { parquetMetadataAsync, parquetReadObjects } from '../vendor/hyparquet/index.js';

const TABLE = 'https://huggingface.co/datasets/openfoodfacts/product-database/resolve/main/food.parquet', PHOTOS = 'https://openfoodfacts-images.s3.eu-west-3.amazonaws.com/data/';
const $ = id => document.getElementById(id), sleep = ms => new Promise(r => setTimeout(r, ms));
const say = t => { $('msg').textContent = t; }, bar = v => { $('bar').value = v; };
// Everything a food database can hold: all food, bagged produce, supplements and baby food. Soap and paper towels come from gatherLoose.
const ALSO = new Set(['baby-food', 'infant-formula']);
export const kinds = () => F.items.filter(i => !i.nofood || i.dept === 'Supplements' || ALSO.has(i.id));
const EACH = 120, SPARE = 8, RULE = 4; // raise RULE when names are sorted into kinds differently, so the table is read again
// 8 more per kind are kept apart to measure with
let running = false;

// ---- the product table ----
let direct = null, directAt = 0, size = 0;
async function bytes(from, to) { // to is exclusive
  for (let k = 0; ; k++) {
    try {
      const old = !direct || Date.now() - directAt > 15 * 60e3, r = await fetch(old ? TABLE : direct, { headers: { Range: `bytes=${from}-${to - 1}` } });
      if (r.status !== 206) throw new Error('answer ' + r.status);
      if (old) { direct = r.url; directAt = Date.now(); size = +(r.headers.get('content-range') || '').split('/')[1] || size; }
      return await r.arrayBuffer();
    } catch (e) { direct = null; if (k > 4) throw new Error(`The product table did not load (${e.message}). Press Start again to carry on.`); await sleep(2000 * 2 ** k); }
  }
}
async function columns(meta, g, first, last, names) {
  const c = g.columns.map(x => x.meta_data), a = c.find(x => x.path_in_schema[0] === first), b = c.findLast(x => x.path_in_schema[0] === last), at = x => Number(x.dictionary_page_offset || x.data_page_offset), from = at(a), to = at(b) + Number(b.total_compressed_size), block = await bytes(from, to);
  return parquetReadObjects({ file: { byteLength: size, slice: (s, e) => block.slice(s - from, e - from) }, metadata: { ...meta, row_groups: [g], num_rows: g.num_rows }, columns: names });
}
const isWF = r => /whole[ -]?foods|(^|[ ,:])365\b/i.test(`${r.brands || ''},${r.stores || ''}`);
const nameOf = r => { const n = r.product_name || []; return (n.find(x => x.lang === 'en') || n.find(x => x.lang === 'main') || {}).text?.replace(/\s+/g, ' ').trim(); };
const frontOf = r => { const f = r.images || [], i = f.find(x => x.key === 'front_en') || f.find(x => /^front/.test(x.key)); return i?.imgid ? Number(i.imgid) : 0; };
function facts(r, name, type) {
  const by = Object.fromEntries((r.nutriments || []).map(n => [n.name, n['100g']])), g = (k, m = 1) => typeof by[k] === 'number' ? +(by[k] * m).toFixed(2) : null;
  const per100 = [g('energy-kcal'), g('fat'), g('saturated-fat'), g('trans-fat'), g('cholesterol', 1e3), g('sodium', 1e3), g('carbohydrates'), g('fiber'), g('sugars'), g('proteins'), g('vitamin-d', 1e6), g('calcium', 1e3), g('iron', 1e3), g('potassium', 1e3), g('vitamin-a', 1e6), g('vitamin-c', 1e3)];
  const grams = +r.serving_quantity || 100;
  return { id: 'upc-' + r.code, barcode: r.code, name, brand: (r.brands || '').split(',')[0].trim(), kind: type || undefined, serving: r.serving_size || `${grams} g`, grams, per100: per100[0] == null && per100[1] == null ? undefined : per100, source: 'Open Food Facts' };
}
// The table's own categories settle names that say only what the food is, such as "Sliced Peaches" in a can.
const CATS = [['frozen-vegetables', /^en:frozen-vegetables$/], ['frozen-fruit', /^en:frozen-(fruits|berries)$/], ['canned-peaches', /^en:(canned-peaches|peaches-in-syrup|canned-peaches-in-.*)$/], ['canned-pineapple', /^en:(canned-pineapples?|pineapples?-in-.*)$/], ['canned-green-beans', /^en:canned-green-beans$/], ['canned-salmon', /^en:canned-salmons?$/], ['dried-beans', /^en:(dried-beans|dry-beans)$/], ['canned-pumpkin', /^en:(canned-pumpkins?|pumpkin-purees?)$/], ['fresh-pasta', /^en:fresh-pastas?$/]], NOTFRESH = /frozen|canned|dried|juice|sauce|snack|syrup|puree|spread|chips|beverage|dessert|candies|soup|seasoning|condiment|cereal/;
function sort(name, brand, cats = []) {
  const k = kindOf(name, F.items, brand), c = CATS.find(([, r]) => cats.some(x => r.test(x))), dept = F.byId(k)?.dept;
  if (c && (!k || dept === 'Produce')) return c[0]; return dept === 'Produce' && cats.some(x => NOTFRESH.test(x)) ? null : k;
}
// One pass over the table: every US product gets a kind from its name. Keeps the best-known ones with a photo, and every Whole Foods one.
async function scan() {
  let s = await getWeb('scan'); if (s?.rule !== RULE) s = { rule: RULE, done: [], pick: {}, products: {}, names: {}, count: {}, us: 0, named: 0 }; if (s.complete) return s;
  await bytes(0, 4); const meta = await parquetMetadataAsync({ byteLength: size, slice: (a, b = size) => bytes(a, b) }), groups = meta.row_groups, done = new Set(s.done), want = new Set(kinds().map(k => k.id)); let next = 0, failed = null, saved = Date.now();
  const one = async i => {
    const g = groups[i], A = await columns(meta, g, 'brands', 'countries_tags', ['brands', 'categories_tags', 'code', 'countries_tags']); if (!A.some(r => r.countries_tags?.includes('en:united-states'))) return;
    const B = await columns(meta, g, 'popularity_key', 'stores', ['popularity_key', 'product_name', 'scans_n', 'serving_quantity', 'serving_size', 'stores']), rows = [];
    A.forEach((r, k) => { if (!r.countries_tags?.includes('en:united-states') || !r.code) return; s.us++; const o = { ...r, ...B[k] }, name = nameOf(o); if (!name) return; const type = sort(name, o.brands || '', o.categories_tags || []), wf = isWF(o); if (type) { const l = s.names[type] ||= [], n = s.count[type] = (s.count[type] || 0) + 1; if (l.length < 900) l.push([name, o.brands || '']); else { const j = Math.floor(Math.random() * n); if (j < 900) l[j] = [name, o.brands || '']; } } if (type) s.named++; if (wf || want.has(type)) rows.push([k, o, name, type, wf]); });
    if (!rows.length) return; const C = await columns(meta, g, 'images', 'images', ['images']), D = rows.some(r => r[4]) ? await columns(meta, g, 'nutriments', 'nutriments', ['nutriments']) : null;
    for (const [k, o, name, type, wf] of rows) {
      const img = frontOf(C[k]); if (wf) s.products[o.code] = { ...facts({ ...o, ...D[k] }, name, type), img: img || undefined };
      if (!img || !want.has(type)) continue; const l = s.pick[type] ||= []; l.push([o.code, img, (Number(o.scans_n) || 0) + (wf ? 1e6 : 0), (o.brands || '').split(',')[0].trim().toLowerCase(), name]);
      if (l.length > 1200) { l.sort((a, b) => b[2] - a[2]); l.length = 600; }
    }
  };
  await Promise.all(Array.from({ length: 10 }, async () => { while (running && !failed && next < groups.length) { const i = next++; if (done.has(i)) continue; try { await one(i); done.add(i); } catch (e) { failed = e; }
    if (done.size % 20 === 0) { say(`Reading the product table: ${Math.round(100 * done.size / groups.length)}%. ${s.us.toLocaleString()} US products, ${Object.keys(s.products).length.toLocaleString()} from Whole Foods.`); bar(.35 * done.size / groups.length); }
    if (Date.now() - saved > 60e3) { saved = Date.now(); s.done = [...done]; await putWeb('scan', structuredClone(s)); } } }));
  s.done = [...done]; if (failed || !running) { await putWeb('scan', s); if (failed) throw failed; return s; }
  // The best-known products first, at most six from one brand, so a kind is not learned from a single design.
  for (const [id, l] of Object.entries(s.pick)) { l.sort((a, b) => b[2] - a[2]); const n = {}, a = [], b = []; for (const x of l) ((n[x[3]] = (n[x[3]] || 0) + 1) <= 6 ? a : b).push(x); s.pick[id] = [...a, ...b].slice(0, (EACH + SPARE) * 1.5); }
  s.done = []; s.complete = Date.now(); await putWeb('scan', s); return s;
}

// ---- the photos ----
const draw = n => { const c = document.createElement('canvas'); c.width = c.height = n; return [c, c.getContext('2d', { willReadFrequently: true })]; }, [cv, cx] = draw(256), [big, bx] = draw(480);
// Shows the whole package inside a square, over a blurred copy of itself, the way a held package sits in the camera view.
function place(x, n, b) { const w = b.width, h = b.height, c = n / Math.min(w, h), k = n * .92 / Math.max(w, h); x.filter = `blur(${n / 21}px)`; x.drawImage(b, (n - w * c) / 2, (n - h * c) / 2, w * c, h * c); x.filter = 'none'; x.drawImage(b, (n - w * k) / 2, (n - h * k) / 2, w * k, h * k); }
const folder = code => { const c = code.padStart(13, '0'); return `${c.slice(0, 3)}/${c.slice(3, 6)}/${c.slice(6, 9)}/${c.slice(9)}`; };
async function fetchPhoto([code, img]) { try { const r = await fetch(`${PHOTOS}${folder(code)}/${img}.400.jpg`); if (!r.ok) return null; const b = await createImageBitmap(await r.blob()); return Math.min(b.width, b.height) < 90 ? null : b; } catch { return null; } }
async function pattern(b) { place(cx, 256, b); return bare(); }
async function bare() { const e = await V.embed(cv, { x: 0, y: 0, s: 256 }); let m = 0; for (const v of e) m = Math.max(m, Math.abs(v)); return Int8Array.from(e, v => Math.round(v / m * 127)); }

// Several tabs can share the photo work: gather(0, 3), gather(1, 3) and gather(2, 3). Only one should read the table first.
export async function gather(part = 0, of = 1) {
  running = true; const s = await scan(); if (!running) return s;
  await V.load(p => say(`Loading the recognizer ${Math.round(p * 100)}%`)); await loadReader().catch(() => {}); const v = V.modelVersion(), list = kinds().filter((k, i) => i % of === part && s.pick[k.id]?.length); let n = 0, total = 0;
  for (const it of list) { n++; const had = await getWeb('look:' + it.id); if (had?.v === v && had.rule === RULE) { total += had.looks.length; continue; } if (!running) break;
    // Photos kept apart for measuring stay apart for good, and photos already studied are kept.
    const l = s.pick[it.id], ok = new Set(l.map(x => x[0])), test = (had?.v === v ? had.test : []).slice(), seen = new Set(test.map(x => x.c)), looks = (had?.v === v ? had.looks : []).filter(x => ok.has(x.c)); for (const x of looks) seen.add(x.c);
    const line = [], todo = l.filter(x => !seen.has(x[0])); let next = 0; const need = () => EACH + (test.length ? 0 : SPARE) - looks.length, fill = () => { while (line.length < 14 && next < todo.length && line.length < need() + 4) { const p = todo[next++]; line.push([p, fetchPhoto(p)]); } }, fresh = !test.length && l.length >= 14; let k = 0;
    for (fill(); line.length && need() > 0; fill()) {
      const [p, coming] = line.shift(), b = await coming; if (!b) continue; const e = await pattern(b);
      if (fresh && k++ % 7 === 6 && test.length < SPARE) test.push({ e, c: p[0] }); else looks.push({ e, c: p[0] }); b.close();
      if (looks.length % 6 === 0) say(`${it.name}: ${looks.length} photos. ${list.length - n} kinds to go, ${total + looks.length} photos studied.`); }
    await putWeb('look:' + it.id, { v, rule: RULE, looks, test }); total += looks.length; bar(.35 + .65 * n / list.length);
  }
  await V.loadWeb(); V.forget(); const done = running; running = false; if (done) say(`Done. ${list.length} kinds of package, ${total} photos studied, ${Object.keys(s.products).length} Whole Foods products.`); return s;
}
// Reads the labels of the photos kept apart and of a few studied ones, to work out how far to trust each word.
export async function readLabels(some = 6, part = 0, of = 1) {
  running = true; await V.load(); await loadReader(); const s = await getWeb('scan'), at = {}; for (const l of Object.values(s.pick)) for (const x of l) at[x[0]] = x; let n = 0; const list = kinds().filter((k, i) => i % of === part);
  for (const it of list) { n++; if (!running) break; const l = await getWeb('look:' + it.id); if (!l) continue; const had = await getWeb('text:' + it.id) || {}, codes = [...l.test, ...l.looks.slice(0, some)].map(x => x.c).filter(c => at[c] && !had[c]); if (!codes.length) continue;
    const got = codes.map(c => fetchPhoto(at[c])); for (let i = 0; i < codes.length; i++) { const b = await got[i]; if (!b) continue; place(bx, 480, b); had[codes[i]] = (await readWords(big, { x: 0, y: 0, s: 480 }).catch(() => [])).map(x => [x.text, +x.size.toFixed(3), +x.sure.toFixed(2)]); b.close(); }
    await putWeb('text:' + it.id, had); say(`Reading labels: ${it.name}. ${list.length - n} kinds to go.`); }
  running = false; say('Labels read.');
}
// Loose fruit and vegetables, and things food databases do not hold: openly licensed photos from Flickr (through Openverse)
// and Wikimedia Commons. want: { id: [search, ...] }. Without an account Openverse allows about 20 searches a minute and 200 a day, so it gets one per kind, 4 s apart.
let turn = 0, lastAsk = 0;
export async function gatherLoose(want, { flickr = 1, commons = 3, each = 60 } = {}) {
  const mine = ++turn; running = true; await V.load(); const v = V.modelVersion(), list = Object.entries(want), on = () => running && mine === turn; let n = 0;
  const flick = async (q, page) => { for (let k = 0; k < 4 && on(); k++) { await sleep(Math.max(0, lastAsk + 4000 - Date.now())); lastAsk = Date.now(); const r = await fetch(`https://api.openverse.org/v1/images/?q=${encodeURIComponent(q)}&page_size=20&page=${page}`).catch(() => null); if (r?.ok) return (await r.json()).results || []; if (r?.status !== 429) return []; say('Openverse asked for a break. Waiting a minute.'); await sleep(65000); } return null; };
  for (const [id, asks] of list) { n++; if (!on()) return; const had = await getWeb('loose:' + id), old = had?.v === v ? had : { v, looks: [], w: 0, f: 0 }, seen = new Set(old.looks.map(x => x.u)), urls = [], add = (u, from, t) => { if (u && !seen.has(u)) { seen.add(u); urls.push([u, from, t]); } };
    for (; old.w < Math.min(commons, asks.length); old.w++) { const j = await (await fetch(`https://commons.wikimedia.org/w/api.php?action=query&format=json&origin=*&generator=search&gsrsearch=${encodeURIComponent(asks[old.w] + ' filetype:bitmap')}&gsrnamespace=6&gsrlimit=50&prop=imageinfo&iiprop=url&iiurlwidth=330`)).json(); for (const p of Object.values(j.query?.pages || {}).sort((a, b) => a.index - b.index).slice(0, each)) add(p.imageinfo?.[0]?.thumburl, 'w', p.title); }
    for (; old.f < flickr; old.f++) { const l = await flick(asks[0], old.f + 1); if (!l) break; for (const x of l) add(/staticflickr/.test(x.url) ? x.url.replace(/(_[a-z])?\.jpg$/, '_n.jpg') : null, 'f', x.title); }
    const line = [], load = async ([u, from, t]) => { try { const r = await fetch(u, { signal: AbortSignal.timeout(12000) }); if (!r.ok) return null; const b = await createImageBitmap(await r.blob()); return Math.min(b.width, b.height) < 90 ? null : [u, from, t, b]; } catch { return null; } };
    let next = 0; const fill = () => { while (line.length < 16 && next < urls.length) line.push(load(urls[next++])); };
    for (fill(); line.length && on(); fill()) { const x = await line.shift(); if (!x) continue; const [u, from, t, b] = x, whole = await pattern(b), s = Math.min(b.width, b.height); cx.drawImage(b, (b.width - s) / 2, (b.height - s) / 2, s, s, 0, 0, 256, 256); old.looks.push({ u, from, t: (t || '').slice(0, 90), e: whole, m: await bare() }); b.close(); }
    if (!on()) return; await putWeb('loose:' + id, old); say(`${id}: ${old.looks.length} photos. ${list.length - n} to go.`); }
  running = false; say('Loose items done.');
}
export async function gathered(any = false) { const out = {}, v = V.modelVersion(); for (const k of kinds()) { const l = await getWeb('look:' + k.id); if (l && (!v || l.v === v) && (any || l.rule === RULE)) out[k.id] = l; } return out; }

// ---- how well it works ----
const unit = a => { const o = Float32Array.from(a); let n = 0; for (const x of o) n += x * x; n = Math.sqrt(n); return o.map(x => x / n); };
export async function measure() {
  await V.load(); const s = await gathered(); if (!Object.keys(s).length) return null;
  await loadWords(); const read = {}; for (const id of Object.keys(s)) read[id] = await getWeb('text:' + id) || {};
  const web = Object.entries(s).map(([id, l]) => [id, l.looks.map(x => unit(x.e))]), t = Object.entries(s).flatMap(([id, l]) => l.test.map(x => { const w = (read[id][x.c] || []).map(([text, size, sure]) => ({ text, size, sure })); return [id, unit(x.e), w.length ? says(wordsIn(w)) : null]; })), rows = [];
  let hold = []; try { const m = await (await fetch('tests/photos.json')).json(), b = new Int8Array(await (await fetch('tests/photos.bin')).arrayBuffer()); hold = m.map((ids, i) => [ids, unit(b.slice(i * 512, i * 512 + 512))]).slice(0, 105); } catch {}
  const run = (set, w, o, read) => { let a = 0, b = 0, c = 0; for (const [id, e, k] of set) { const r = V.classify(e, new Set(), read ? k : null, w, o), ok = x => x === id || Array.isArray(id) && id.includes(x); a += ok(r.best[0].id); b += r.best.some(x => ok(x.id)); c += r.id != null && !ok(r.id); } return [a, b, c].map(x => +(100 * x / set.length).toFixed(1)); };
  const row = async (name, w, o, read) => { rows.push([name, ...run(t, w, o, read), ...run(hold, w, o)]); await new Promise(r => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); }); };
  await row('Shape and color only', null, null, false); await row('Plus words on the label', null, null, true);
  for (const g of [6, 10, 14]) for (const k of [10, 18]) { await row(`Web photos ${g}/${k}`, web, { g, k }, false); await row(`Web photos ${g}/${k} plus words`, web, { g, k }, true); }
  return { packages: t.length, produce: hold.length, rows };
}
export async function files() {
  const s = await gathered(), read = {}; for (const id of Object.keys(s)) read[id] = await getWeb('text:' + id) || {};
  const sc = await getWeb('scan'), pack = f => { const ids = [], codes = [], parts = []; for (const [id, l] of Object.entries(s)) for (const x of l[f]) { ids.push(id); codes.push(x.c); parts.push(x.e); } return [ids, codes, new Blob(parts)]; }, [ids, codes, bin] = pack('looks'), [ti, tc, tb] = pack('test');
  return [{ name: 'packages.json', data: JSON.stringify({ model: V.modelVersion(), ids, codes }) }, { name: 'packages.bin', data: bin }, { name: 'tests.json', data: JSON.stringify({ ids: ti, codes: tc, lines: ti.map((id, i) => read[id][tc[i]] || []) }) }, { name: 'tests.bin', data: tb }, { name: 'products.json', data: JSON.stringify(Object.values(sc?.products || {})) }, { name: 'picks.json', data: JSON.stringify(sc?.pick || {}) }];
}
$('go').onclick = async () => { $('go').disabled = true; try { await gather(); } catch (e) { say(e.message); } running = false; $('go').disabled = false; };
$('check').onclick = async () => { await readLabels(0); say('Measuring.'); const m = await measure(); if (!m) { say('Nothing gathered yet.'); return; } say(`${m.packages} package photos it has not studied, and ${m.produce} held produce photos.`); $('out').innerHTML = `<table><tr><th>Method</th><th>Package right</th><th>In top 3</th><th>Wrong answers</th><th>Produce right</th><th>In top 3</th><th>Wrong answers</th></tr>${m.rows.map(r => `<tr>${r.map((c, i) => `<td>${c}${i ? '%' : ''}</td>`).join('')}</tr>`).join('')}</table>`; };
$('save').onclick = async () => { const f = new File([await zip(await files())], 'package-data.zip', { type: 'application/zip' }); if (navigator.canShare?.({ files: [f] }) && /iPhone|iPad/.test(navigator.userAgent)) return navigator.share({ files: [f] }).catch(() => {}); const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); };
await F.loadFoods(); window.gatherTools = { gather, gatherLoose, readLabels, measure, files, gathered, getWeb, stop: () => { running = false; } };
const had = Object.keys(await gathered().catch(() => ({}))).length; say(had ? `So far: ${had} of ${kinds().length} kinds of package.` : `${kinds().length} kinds of package to look up.`);
document.documentElement.dataset.ready = '1';
