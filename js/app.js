import { store, save, onChange, pack, exportAll, importAll, setTaught, loadTaught } from './store.js';
import * as F from './foods.js';
import { labelHtml, calories, esc } from './label.js';
import * as V from './vision.js';
import { Eyes } from './eyes.js';
import { loadReader } from './read.js';
import { refreshTaught, mergeFoods } from './migrate.js';
import { Tracker } from './tracker.js';
import * as Log from './log.js';
import * as Score from './score.js';

const $ = id => document.getElementById(id), cam = $('cam'), S = store.settings;
const glasses = new URLSearchParams(location.search).has('glasses') || (innerWidth <= 620 && innerHeight <= 620 && Math.abs(innerWidth - innerHeight) < 60);
document.body.classList.toggle('glasses', glasses);
const track = new Tracker({ requireHand: S.requireHand });
const sleep = ms => new Promise(r => setTimeout(r, ms));
// What the HUD is showing: start | loading | error | look | held | ask | done
let ui = { mode: 'start' }, running = false, tab = 'shop', busy = false, stream = null, doneTimer, wake, lastCode = { id: null, t: -1e9 };
// Set while you are correcting a wrong name: looks read as `from` count as `to`, and the look is saved once you confirm.
let swap = null, guesses = [], lastLook = null;
const isPlural = n => /s$/i.test(n) && !/(ss|us)$/i.test(n);
const doneLine = n => isPlural(n) ? `${n} are done` : `${n}'s done`;

function say(text) { if (!S.speak || !('speechSynthesis' in window)) return; speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(text); u.lang = 'en-US'; u.rate = 1.05; speechSynthesis.speak(u); }

/* ---------- HUD ---------- */
function set(next) { ui = next; if (['look', 'start', 'done'].includes(ui.mode)) swap = null; draw(); }
function notIt() {
  const pool = guesses.filter(g => F.byId(g)); const to = pool[(pool.indexOf(ui.id) + 1) % pool.length]; Log.note('not it', { was: ui.id, to: to || null }); if (!to || to === ui.id) return go('teach');
  swap = { from: swap?.from || ui.id, to, look: swap?.look || lastLook }; track.relabel(to); say(F.byId(to).name); set({ ...ui, id: to });
}
let saved = null; const askSaved = (what = 'big') => navigator.serviceWorker?.controller?.postMessage(what);
let keyActions = [], keysNow = '';
function keys(list) {
  keyActions = list.map(k => k[1]); const sig = list.map(k => k[0] + (k[2] || '')).join('|'); if (sig === keysNow) return; keysNow = sig;
  const had = $('keys').contains(document.activeElement);
  $('keys').innerHTML = list.map(([t, , main], i) => `<button data-k="${i}" class="${main ? 'main' : ''}">${esc(t)}</button>`).join('');
  if ((glasses || had) && $('panel').hidden) $('keys').firstElementChild?.focus({ preventScroll: true });
}
$('keys').onclick = e => { const b = e.target.closest('button'); if (b) keyActions[b.dataset.k]?.(); };
const tagHtml = n => `<div class="tag ${n.length > 14 ? 'long' : ''}">${esc(n)}</div>`;
let cardNow = '';
function card(html, cls = '') { if (html + cls === cardNow) return; cardNow = html + cls; $('card').className = cls; $('card').innerHTML = html; }

/* ---------- Test mode ---------- */
let emptyLooks = 0, handSince = 0, tookSec = 0;
function scored(truth) {
  const top = guesses.slice(0, 3), row = { t: Date.now(), said: ui.said ?? null, truth, top, sec: ui.said ? tookSec : 0 }; store.score.push(row); Log.note('score', { ...row, w: eyes.lines.map(l => l.text).join(' / ').slice(0, 200) });
  save(); track.settle(); emptyLooks = 0; say(Score.isRight(row) ? 'Right.' : 'Noted.'); set({ mode: 'scored', id: truth });
}
function askTruth(said) {
  ui.said = said; const rest = guesses.filter(g => g !== said && F.byId(g)).slice(0, 3);
  panel(`<h2>What is it?</h2>${rest.map(g => `<button data-g="${esc(g)}">${esc(F.byId(g).name)}</button>`).join('')}<form><input list="names" autocomplete="off" placeholder="Something else" aria-label="What is it?"><button>Save</button></form><button data-close>Skip this one</button>`);
  const done = id => { closePanel(); scored(id); }; $('panel').querySelectorAll('[data-g]').forEach(b => b.onclick = () => done(b.dataset.g));
  $('panel').querySelector('form').onsubmit = e => { e.preventDefault(); const t = e.target.firstElementChild.value.trim(); if (t) done(F.resolve(t) || F.slug(t)); };
}
function drawTest(f, cal) {
  const s = Score.summary(store.score); $('next').innerHTML = `<strong>Test mode</strong><span>${s.n ? `${s.right} of ${s.n} right` : 'Not scored yet'}</span>`;
  if (ui.mode === 'held') { card(tagHtml(f.name) + '<p class="sub">Is that right?</p>'); keys([['Right', () => { ui.said = ui.id; scored(ui.id); }, 1], ['Wrong', () => askTruth(ui.id)]]); }
  else if (ui.mode === 'scored') { card(`<p class="sub">Got it: ${esc(f?.name || ui.id)}. Put it down and pick the next one.</p>`); keys([['Undo', () => { store.score.pop(); save(); set({ mode: 'look' }); }]]); }
  else { card('<p class="sub dim">Hold up any item</p>'); keys([['It says nothing', () => askTruth(null)]]); }
}

function draw() {
  if (S.scoring && ['look', 'held', 'scored', 'ask', 'done'].includes(ui.mode)) return drawTest(ui.id && F.byId(ui.id));
  const open = store.list.filter(l => !l.done), all = store.list.filter(l => !l.extra), got = all.filter(l => l.done).length;
  $('next').innerHTML = !all.length ? '<strong>No list yet</strong>' : open.length ? `<strong>Next: ${esc(open[0].text)}</strong><span>${got} of ${all.length}</span>` : `<strong>That's everything</strong><span>${got} of ${all.length}</span>`;
  const f = ui.id && F.byId(ui.id), cal = f && calories(f), facts = f && !f.nofood && `<p class="sub dim">${cal == null ? 'No nutrition saved yet' : `${cal} calories, ${esc(f.serving)}`}</p>`;
  const listKey = glasses ? [['List', () => listPanel()]] : [];
  const nutrition = ['Nutrition', () => labelPanel(f)];
  if (ui.mode === 'start') { card(`<p class="sub">${ui.note ? esc(ui.note) : 'Hold up a food. The camera picture stays on this device.'}</p>${saved == null || ui.note ? '' : `<p class="sub dim">${saved ? 'Ready with no signal.' : 'First start downloads about 80 MB. Do it on Wi-Fi.'}</p>`}`); keys([['Start camera', start, 1], ...listKey]); }
  else if (ui.mode === 'loading') { card(`<p class="sub">Getting ready ${Math.round((ui.p || 0) * 100)}%</p>`); keys(listKey); }
  else if (ui.mode === 'look') { card(`<p class="sub dim">${S.requireHand ? 'Hold something up' : 'Point at something'}</p>`); keys(listKey); }
  else if (ui.mode === 'held') { const l = F.lineFor(f); card(tagHtml(f.name) + (facts || '') + `<p class="sub">${l ? (V.cartTaught() ? 'On your list. Drop it in the cart.' : 'On your list.') : 'Not on your list.'}</p>`); keys([['In the cart', () => { track.settle(); place(ui.id); }, 1], nutrition, ...(ui.id.startsWith('upc-') ? [] : [['Not it', notIt]])]); }
  else if (ui.mode === 'ask') { card(tagHtml(f.name) + '<p class="sub">Did it go in the cart?</p>'); keys([['Yes', () => { track.settle(); place(ui.id); }, 1], ['No', () => { track.settle(); set({ mode: 'look' }); }], nutrition]); }
  else if (ui.mode === 'done') { card(tagHtml(f.name) + `<p class="sub">${ui.listed ? esc(doneLine(f.name)) + '.' : 'In the cart. It wasn\'t on your list.'}</p>`, 'done'); keys([['Undo', undo], nutrition]); }
}
function panel(html) { $('panel').innerHTML = html; $('panel').hidden = false; $('panel').scrollTop = 0; $('panel').querySelector('button')?.focus({ preventScroll: true }); history.pushState({ panel: 1 }, ''); }
const closePanel = () => { if (!$('panel').hidden) history.back(); };
addEventListener('popstate', () => { $('panel').hidden = true; keysNow = ''; draw(); });
$('panel').addEventListener('click', e => { if (e.target.closest('[data-close]')) closePanel(); });
const labelPanel = f => panel(`${labelHtml(f)}<button data-close>Close</button>`);
function listPanel() {
  panel(`<button data-close>Close</button><form><input aria-label="Add items" placeholder="Add items"><button>Add</button></form><ul>${store.list.map(l => `<li class="${l.done ? 'off' : ''}">${esc(l.text)}</li>`).join('')}</ul>`);
  const f = $('panel').querySelector('form'); f.onsubmit = e => { e.preventDefault(); addLines(f.firstElementChild.value); closePanel(); };
}

/* ---------- Crossing things off ---------- */
let last = null;
function place(id) {
  const f = F.byId(id); if (!f) return; const l = F.lineFor(f); Log.note('in cart', { id, line: l?.text });
  if (swap?.to === id && swap.from !== id && swap.look) { setTaught(id, [pack(swap.look)]).catch(() => {}); V.forget(); }
  if (l) { l.done = true; l.by = id; last = { line: l }; } else { const x = { id: crypto.randomUUID(), text: f.name, food: id, done: true, extra: true }; store.list.push(x); last = { line: x }; }
  save(); const nx = store.list.find(x => !x.done);
  say(l ? `${doneLine(f.name)}. ${nx ? 'Next, ' + nx.text : "That's everything on your list"}.` : `${f.name}, not on your list.`);
  set({ mode: 'done', id, listed: !!l }); clearTimeout(doneTimer); doneTimer = setTimeout(() => ui.mode === 'done' && set({ mode: 'look' }), 6000);
}
function undo() { if (!last) return; Log.note('undo', { id: last.line.by || last.line.food }); if (last.line.extra) store.list.splice(store.list.indexOf(last.line), 1); else { last.line.done = false; delete last.line.by; } last = null; save(); set({ mode: 'look' }); }
function addLines(text) { for (const t of text.split(/[,\n]+/).map(x => x.trim()).filter(Boolean)) store.list.push({ id: crypto.randomUUID(), text: t, food: F.resolve(t), done: false }); save(); }

/* ---------- Camera ---------- */
const WHY = { NotFoundError: glasses ? 'No camera available to this app. Check that Developer Mode is on, your account is verified, and the glasses run version 131 or later.' : 'No camera found.', NotAllowedError: 'The camera is blocked. Allow it for this site, then try again.', NotReadableError: 'Another app is using the camera. Close it and try again.' };
async function openCamera() {
  if (stream?.active) return;
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('The camera only works on an https page.');
  stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 720 }, height: { ideal: 1280 }, frameRate: { ideal: 15 } } });
  stream.getVideoTracks()[0].addEventListener('ended', () => stopAll('The camera stopped.'));
  cam.srcObject = stream; await cam.play(); wake = await navigator.wakeLock?.request('screen').catch(() => null);
}
function stopAll(note) { running = false; stream?.getTracks().forEach(t => t.stop()); stream = null; cam.srcObject = null; wake?.release?.(); track.reset(); if (note !== false) set({ mode: 'start', note }); }
async function ready() { // iPhones only allow speech that starts from a tap, so warm it up here.
  if (S.speak && 'speechSynthesis' in window) speechSynthesis.speak(new SpeechSynthesisUtterance(''));
  set({ mode: 'loading', p: 0 }); await openCamera(); await V.load(p => ui.mode === 'loading' && set({ mode: 'loading', p }));
  await refreshTaught(); Promise.allSettled([S.words && loadReader(), S.barcodes && V.loadBarcodes()]).then(() => askSaved('save'));
}
async function start() {
  if (busy) return; busy = true;
  try { await ready(); set({ mode: 'look' }); Log.note('start', { cam: [cam.videoWidth, cam.videoHeight], list: store.list.filter(l => !l.done).map(l => [l.text, l.food]) }); loop(); } catch (e) { Log.note('error', { e: `${e.name}: ${e.message}` }); stopAll(WHY[e.name] || e.message || 'The camera did not start.'); } finally { busy = false; }
}
document.addEventListener('visibilitychange', () => { if (document.hidden && stream) stopAll('Paused while the app was in the background.'); });

async function loop() {
  if (running) return; running = true; let n = 0;
  while (running) {
    const t0 = performance.now();
    if (tab !== 'shop' || !$('panel').hidden || cam.readyState < 2) { await sleep(150); continue; }
    try { await look(n++, t0); } catch (e) { console.error(e); Log.note('error', { e: `${e.name}: ${e.message}` }); await sleep(400); }
    await sleep(Math.max(20, 220 - (performance.now() - t0)));
  }
}
const eyes = new Eyes(); let wasHeld = false, want = new Map();
async function look(n, t) {
  const w = cam.videoWidth, h = cam.videoHeight; let id = null, code = null, seen = null;
  if (S.barcodes && n % 3 === 1) code = await V.barcode(cam, w, h).catch(() => null);
  if (code) { const f = await F.product(code).catch(() => null); if (f) lastCode = { id: f.id, t }; }
  const fresh = lastCode.id && t - lastCode.t < 2500;
  seen = await eyes.look(cam, w, h, { t, read: S.words && !fresh && (wasHeld || !S.requireHand), wanted: (want = F.wanted()) });
  const { e, held } = seen; wasHeld = held > 0;
  if (fresh) id = lastCode.id; else { id = seen.id; if (id && track.item && id !== track.item && want.has(id) && want.get(id) === want.get(track.item)) id = track.item; // same line either way, so don't flip between them
    if (swap && id === swap.from) id = swap.to; if (id && held > 0 && !swap) { guesses = seen.best.map(b => b.id); lastLook = e.slice(); } }
  // A barcode fills the frame and hides the hand, so reading one counts as holding it.
  const inHand = held > 0 || t - lastCode.t < 1500, cart = V.cartTaught() ? V.looksLikeCart(e) : null;
  if (!running) return;
  Log.look({ best: seen.best, id, held, cart, code, lines: eyes.lines, ms: performance.now() - t });
  if (S.think) { $('think').hidden = false; $('think').textContent = `in hand ${inHand ? 'yes' : 'no'}  cart ${cart ? cart.yes.toFixed(2) + (cart.is ? ' yes' : ' no') : '-'}  ${Math.round(performance.now() - t)} ms\n` + (seen ? seen.best.map(b => `${F.byId(b.id)?.name ?? b.id} ${(b.p * 100).toFixed(0)}%`).join('\n') + (eyes.lines.length ? '\nreads: ' + eyes.lines.map(l => l.text).join(', ').slice(0, 90) : '') : 'barcode'); } else $('think').hidden = true;
  if (inHand) { if (!handSince) handSince = t; emptyLooks = 0; } else if (++emptyLooks >= 4) { handSince = 0; if (S.scoring) guesses = []; }
  if (S.scoring && ui.mode === 'scored') { if (emptyLooks < 4) return; eyes.forget(); track.reset(); set({ mode: 'look' }); }
  if (seen.best && inHand && !swap && !id) guesses = seen.best.map(b => b.id);
  for (const e of track.push({ t, id, hand: inHand, cart: cart?.is })) { Log.note(e.type, { id: e.id });
    if (S.scoring && e.type !== 'held') { if (ui.mode === 'held' && $('panel').hidden) set({ mode: 'held', id: ui.id }); continue; }
    if (e.type === 'held') { tookSec = handSince ? (t - handSince) / 1000 : 0; set({ mode: 'held', id: e.id }); say(F.byId(e.id).name); }
    if (e.type === 'placed') place(e.id);
    if (e.type === 'ask') set({ mode: 'ask', id: e.id });
    if (e.type === 'ask-expired' && ui.mode === 'ask') set({ mode: 'look' });
  }
}

/* ---------- Phone screens ---------- */
$('tabs').onclick = e => { const b = e.target.closest('button'); if (b) go(b.dataset.tab); };
function go(t) {
  tab = t; if (!$('panel').hidden) closePanel(); document.querySelectorAll('#tabs button').forEach(b => b.dataset.tab === t ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  for (const k of ['list', 'teach', 'foods']) $('t-' + k).hidden = k !== t; document.body.classList.toggle('teaching', t === 'teach'); track.reset(); if (['held', 'ask'].includes(ui.mode)) set({ mode: 'look' }); render();
}
function render() {
  $('lines').innerHTML = store.list.map(l => { const f = F.byId(l.done && l.by || l.food || l.by), c = f && calories(f); return `<li class="${l.done ? 'off' : ''}" data-id="${esc(l.id)}"><button class="go" aria-pressed="${l.done}"><span>${esc(l.text)}</span><small>${l.extra ? 'Not on the original list' : !l.done && F.covers(l.text) ? `Any kind: ${esc(F.covers(l.text).slice(0, 3).map(id => F.byId(id).name.toLowerCase()).join(', '))}${F.covers(l.text).length > 3 ? ' and more' : ''}` : l.done && l.by && f && f.name.toLowerCase() !== l.text.toLowerCase() ? `Got ${esc(f.name.toLowerCase())}` : f ? (f.name.toLowerCase() === l.text.toLowerCase() ? (c == null ? 'Will recognise' : `${c} calories, ${esc(f.serving)}`) : 'Looks for: ' + esc(f.name)) : 'Cross off by barcode or by hand'}</small></button><button class="x" aria-label="Remove ${esc(l.text)}">Remove</button></li>`; }).join('') || '<li>Add the first thing you need.</li>';
  $('names').innerHTML = F.all().map(f => `<option value="${esc(f.name)}">`).join('');
  $('taught').innerHTML = Object.entries(store.taught).map(([id, v]) => `<li data-id="${esc(id)}"><span class="go"><span>${esc(F.byId(id)?.name ?? id)}</span><small>${v.length} looks</small></span><button class="x">Forget</button></li>`).join('') || '<li>Nothing yet. The built-in items already work without this.</li>';
  $('cartmsg').textContent = V.cartTaught() ? (store.cart.no.length ? 'Cart learned.' : 'Cart learned. Record the aisle too, so the two don\'t get mixed up.') : 'Not learned yet. Until then the app asks before crossing anything off.';
  $('scoremsg').textContent = Score.text(store.score); $('misses').innerHTML = store.score.filter(r => !Score.isRight(r)).slice(-40).reverse().map(r => `<li><span class="go"><span>${esc(F.byId(r.truth)?.name ?? r.truth)}</span><small>${r.said ? 'It said ' + esc(F.byId(r.said)?.name ?? r.said) : 'It gave no answer'}</small></span></li>`).join('');
  document.querySelectorAll('[data-set]').forEach(i => i.type === 'checkbox' ? i.checked = !!S[i.dataset.set] : i.value = S[i.dataset.set]); $('cartbar').textContent = Math.round(S.cartBar * 100) + '%';
}
$('addform').onsubmit = e => { e.preventDefault(); addLines($('add').value); $('add').value = ''; };
$('lines').onclick = e => { const b = e.target.closest('button'), i = store.list.findIndex(l => l.id === b?.closest('li').dataset.id); if (i < 0) return; if (b.className === 'x') store.list.splice(i, 1); else store.list[i].done = !store.list[i].done; save(); };
$('clear').onclick = () => { for (let i = store.list.length; i--;) if (store.list[i].done) store.list.splice(i, 1); save(); };
$('sharelist').onclick = async e => { const u = `${location.origin}${location.pathname}#list=${encodeURIComponent(store.list.filter(l => !l.done).map(l => l.text).join(','))}`; try { await navigator.clipboard.writeText(u); e.target.textContent = 'Copied'; } catch { prompt('Copy this link', u); } setTimeout(() => e.target.textContent = 'Copy list link', 1500); };

async function record(msg, n, how, keep) {
  if (busy) return false; busy = true; document.querySelectorAll('#t-teach button').forEach(b => b.disabled = true);
  try {
    $(msg).textContent = 'Getting the camera ready.'; await openCamera(); await V.load(p => $(msg).textContent = `Getting ready ${Math.round(p * 100)}%`);
    $('prog').hidden = false; const looks = []; let lead = 5;
    for (let i = 0; i < n; i++) { $(msg).textContent = lead > 0 ? 'Point the camera at it.' : how; const w = cam.videoWidth, h = cam.videoHeight, e = await V.embed(cam, V.middle(w, h)); if (lead-- > 0) { i--; await sleep(250); continue; } looks.push(pack(e)); $('prog').value = (i + 1) / n; await sleep(200); }
    await keep(looks); V.forget(); if (!save()) throw new Error('This browser is out of storage. Save a backup and forget a few items.');
    if (ui.mode === 'start' || ui.mode === 'loading') set({ mode: 'look' }); loop(); return true;
  } catch (e) { $(msg).textContent = WHY[e.name] || e.message; return false; }
  finally { busy = false; $('prog').hidden = true; document.querySelectorAll('#t-teach button').forEach(b => b.disabled = false); }
}
$('teachform').onsubmit = async e => {
  e.preventDefault(); const name = $('teachname').value.trim(); if (!name) { $('teachmsg').textContent = 'Type a name first.'; return; }
  const exact = F.all().find(f => F.norm(f.name) === F.norm(name)), id = exact?.id || F.slug(name);
  if (await record('teachmsg', 16, 'Recording. Keep turning it.', l => { if (!exact) F.addFood({ id, name }); return setTaught(id, l); })) {
    for (const l of store.list) if (!l.food) l.food = F.resolve(l.text); save();
    $('teachmsg').textContent = exact ? `Learned your ${exact.name.toLowerCase()}.` : `Learned ${name}. To give it a nutrition label, search for it in Foods.`; }
};
$('cart-no').onclick = () => record('cartmsg', 12, 'Recording. Look around the aisle.', l => { store.cart.no = l; });
$('cart-yes').onclick = () => record('cartmsg', 14, 'Recording. Move over the whole cart.', l => { store.cart.yes = l; });
$('taught').onclick = e => { const id = e.target.closest('.x') && e.target.closest('li').dataset.id; if (id) { setTaught(id, null); V.forget(); } };

let findN = 0, hits = [];
$('findform').onsubmit = e => e.preventDefault();
$('find').oninput = async () => {
  const me = ++findN, q = $('find').value.trim(); if (q.length < 2) { $('found').innerHTML = ''; return; } await sleep(180); if (me !== findN) return;
  const own = [...F.all().filter(f => F.norm(f.name).includes(F.norm(q))).slice(0, 5), ...F.searchShelf(q)], u = await F.searchUsda(q); if (me !== findN) return; hits = [...own, ...u];
  $('found').innerHTML = hits.map((f, i) => `<li data-i="${i}"><button class="go"><span>${esc(f.name ? (f.barcode && f.brand ? `${f.name}, ${f.brand}` : f.name) : f.usdaName)}</span><small>${calories(f) ?? 'No'} calories, ${esc(f.serving || 'nothing saved')}</small></button>${f.usda && !f.name ? '<button class="x">Use for</button>' : ''}</li>`).join('') || '<li>Nothing matches.</li>';
};
$('found').onclick = e => { const b = e.target.closest('button'); if (!b) return; const f = hits[b.closest('li').dataset.i];
  if (b.className === 'x') { const name = prompt('Use this label for which item?', $('teachname').value || ''); if (!name) return; const known = F.items.find(i => F.norm(i.name) === F.norm(name)); if (known) { $('datamsg').textContent = `${known.name} already has a label.`; return; } F.addFood({ id: F.slug(name), name: name.trim(), ...f }); $('datamsg').textContent = `${name.trim()} now uses ${f.usdaName}.`; return; }
  go('shop'); labelPanel({ ...f, name: f.name || f.usdaName }); };
document.querySelectorAll('[data-set]').forEach(i => i.oninput = () => { S[i.dataset.set] = i.type === 'checkbox' ? i.checked : +i.value; if (i.dataset.set === 'requireHand') track.o.requireHand = S.requireHand; save(); if (i.dataset.set === 'scoring') { track.reset(); if (running) set({ mode: 'look' }); } });
$('scoreclear').onclick = () => { store.score.length = 0; save(); };
$('file').onchange = async e => { const f = e.target.files[0]; if (!f) return; try { const t = await f.text(); if (/\.json$/i.test(f.name)) { await importAll(t); V.forget(); $('datamsg').textContent = 'Backup loaded.'; } else $('datamsg').textContent = `${F.importCsv(t)} foods added to your table.`; } catch (x) { $('datamsg').textContent = x.message; } e.target.value = ''; };
$('log').onclick = () => Log.share({ list: store.list.map(l => [l.text, l.food, l.done]), settings: S, score: store.score, taught: Object.fromEntries(Object.entries(store.taught).map(([k, v]) => [k, v.length])) });
$('logclear').onclick = async e => { await Log.clear(); e.target.textContent = 'Cleared'; setTimeout(() => e.target.textContent = 'Clear it', 1500); };
$('export').onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([exportAll()], { type: 'application/json' })); a.download = 'taught.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); };

/* ---------- Start up ---------- */
onChange(() => { render(); draw(); });
draw();
await Promise.all([F.loadFoods(), F.loadShelf()]);
await loadTaught().catch(e => console.error(e));
await mergeFoods().catch(e => console.error(e));
// taught.json in the data folder carries what you taught on the phone over to the glasses.
try { const r = await fetch('data/taught.json'); if (r.ok) { const t = await r.text(); const mark = t.length + ':' + t.slice(-40); if (store.seeded !== mark && t.trim() !== '{}') { await importAll(t); store.seeded = mark; save(); } } } catch {}
const m = location.hash.match(/^#list=(.*)/); if (m) { const have = new Set(store.list.filter(l => !l.done).map(l => l.text.toLowerCase())); addLines(decodeURIComponent(m[1]).split(',').filter(t => !have.has(t.trim().toLowerCase())).join(',')); history.replaceState(null, '', location.pathname + location.search); }
for (const l of store.list) if (!l.food) l.food = F.resolve(l.text);
render(); draw();
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === '127.0.0.1')) {
  const sw = navigator.serviceWorker, first = !sw.controller; sw.register('sw.js').catch(() => {});
  // A finished update takes over at once if nothing is going on; otherwise next time the app opens.
  sw.addEventListener('controllerchange', () => { if (!first && ui.mode === 'start' && tab === 'shop') location.reload(); else askSaved(running ? 'save' : 'big'); });
  sw.addEventListener('message', e => { if (e.data.big) { saved = !e.data.left; draw(); } }); askSaved();
}
document.documentElement.dataset.ready = '1';
