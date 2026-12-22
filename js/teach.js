// Teach-only screen: point at an item, name it, record. Nothing else.
// Each recording adds looks the shopping app uses right away, plus photos kept for retraining the model later.
import { store, save, pack, setTaught, loadTaught, exportAll, MAX_LOOKS } from './store.js';
import * as F from './foods.js';
import * as V from './vision.js';
import { addPhotos, allPhotos, countPhotos, dropPhotos } from './db.js';
import { zip } from './zip.js';
import { Eyes } from './eyes.js';
import { loadReader } from './read.js';
import { refreshTaught, mergeFoods } from './migrate.js';

const $ = id => document.getElementById(id), cam = $('cam'), LOOKS = 24, GAP = 160;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const shot = document.createElement('canvas'); shot.width = shot.height = 256;
let on = false, recording = false, stop = false, last = null, guessing = false, photos = 0;

const exact = name => F.all().find(f => [f.name, ...(f.aliases || [])].some(n => F.norm(n) === F.norm(name)));
const nameOf = id => F.byId(id)?.name ?? id;
const ok = t => { $('msg').textContent = t; };

async function start() {
  if (on) return true;
  try {
    ok('Starting the camera.');
    const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 720 }, height: { ideal: 1280 } } });
    cam.srcObject = s; await cam.play();
    await V.load(p => ok(`Getting ready ${Math.round(p * 100)}%. The first time takes a minute on Wi-Fi.`));
    await refreshTaught(ok); loadReader().catch(() => {});
    on = true; $('rec').textContent = 'Record'; ok('Ready. Fill the square with the item, type its name, tap Record.'); guessLoop(); return true;
  } catch (e) {
    ok(e.name === 'NotAllowedError' ? 'The camera is blocked. In Settings, Safari, Camera, choose Allow, then reload.' : e.message || 'The camera did not start.'); return false;
  }
}
document.addEventListener('visibilitychange', () => { if (document.hidden && on) { cam.srcObject?.getTracks().forEach(t => t.stop()); on = false; stop = true; $('rec').textContent = 'Start'; $('guess').textContent = 'Paused. Tap Start.'; } });

// Shows what it would call the item right now, so you only teach the ones it gets wrong.
const eyes = new Eyes();
async function guessLoop() {
  if (guessing) return; guessing = true;
  while (on) {
    if (!recording && cam.readyState >= 2) {
      try {
        const r = await eyes.look(cam, cam.videoWidth, cam.videoHeight), b = r.best[0];
        $('guess').innerHTML = r.id ? `${esc(nameOf(r.id))} ${Math.round(b.p * 100)}%<small>${r.best.slice(1).map(x => `${esc(nameOf(x.id))} ${Math.round(x.p * 100)}%`).join(', ')}</small>` : `Not sure<small>${r.best.map(x => `${esc(nameOf(x.id))} ${Math.round(x.p * 100)}%`).join(', ')}</small>`;
      } catch (e) { console.error(e); }
    }
    await sleep(350);
  }
  guessing = false;
}
const esc = t => String(t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

async function record(name) {
  const known = exact(name), id = known?.id || F.slug(name), label = known?.name || name.trim();
  if (!known) F.addFood({ id, name: label });
  recording = true; stop = false; document.body.classList.add('recording'); $('rec').textContent = 'Stop'; $('prog').value = 0;
  const looks = [], pics = [], t0 = Date.now();
  try {
    for (let i = 3; i > 0 && !stop; i--) { ok(`Recording ${label} in ${i}`); await sleep(330); }
    for (let i = 0; i < LOOKS && !stop; i++) {
      const w = cam.videoWidth, h = cam.videoHeight, c = V.middle(w, h);
      looks.push(pack(await V.embed(cam, c)));
      shot.getContext('2d').drawImage(cam, c.x, c.y, c.s, c.s, 0, 0, 256, 256);
      pics.push(new Promise(r => shot.toBlob(r, 'image/jpeg', .85)));
      $('prog').value = (i + 1) / LOOKS; ok(`Recording ${label}. Turn it slowly.`); await sleep(GAP);
    }
    if (looks.length < 4) { ok('Stopped before it got enough. Try again.'); return; }
    await setTaught(id, looks);
    const blobs = (await Promise.all(pics)).filter(Boolean);
    await addPhotos(blobs.map(blob => ({ id, name: label, t: t0, blob }))); photos += blobs.length;
    last = { id, t: t0, n: looks.length, wasNew: !known && (store.taught[id]?.length === looks.length) };
    $('undo').disabled = false; V.forget();
    const total = store.taught[id].length;
    ok(`Saved ${looks.length} looks of ${label}${total > looks.length ? ` (${Math.min(total, MAX_LOOKS)} in all)` : ''}. Check the name at the top, then tap Next item. If it's still wrong, record it again from another side.`);
  } catch (e) { ok(/quota/i.test(e.message) ? 'The phone is out of space for this site. Save a backup, then forget a few items.' : e.message); }
  finally { recording = false; document.body.classList.remove('recording'); $('rec').textContent = 'Record'; $('prog').value = 0; render(); }
}

$('form').onsubmit = async e => {
  e.preventDefault();
  if (recording) { stop = true; return; }
  if (!(await start())) return;
  const name = $('name').value.trim();
  if (!name) { ok('Type what it is first.'); $('name').focus(); return; }
  $('name').blur(); record(name);
};
$('next').onclick = () => { $('name').value = ''; $('name').focus(); ok('Next item. Fill the square, type the name, tap Record.'); };
$('undo').onclick = async () => {
  if (!last) return; const l = last; last = null; $('undo').disabled = true;
  const keep = (store.taught[l.id] || []).slice(0, -l.n);
  await setTaught(l.id, keep.length ? keep : null, false); await dropPhotos(l.id, l.t); photos = await countPhotos();
  if (l.wasNew && !keep.length) { store.foods = store.foods.filter(f => f.id !== l.id); save(); }
  V.forget(); ok(`Removed the last recording of ${nameOf(l.id)}.`); render();
};
$('list').onclick = async e => {
  const li = e.target.closest('li'); if (!e.target.closest('button') || !li) return;
  const id = li.dataset.id; if (!confirm(`Forget everything taught for ${nameOf(id)}?`)) return;
  await setTaught(id, null); await dropPhotos(id); photos = await countPhotos(); V.forget(); render();
};

// One zip with every photo, sorted into a folder per item, plus the looks as taught.json.
$('save').onclick = async () => {
  ok('Packing the backup.');
  try {
    const all = await allPhotos(), n = {};
    const files = all.map(p => ({ name: `photos/${p.id}/${String(n[p.id] = (n[p.id] || 0) + 1).padStart(4, '0')}.jpg`, data: p.blob }));
    files.push({ name: 'taught.json', data: exportAll() }, { name: 'names.json', data: JSON.stringify(Object.fromEntries(Object.keys(store.taught).map(id => [id, nameOf(id)]))) });
    const day = new Date().toISOString().slice(0, 10), file = new File([await zip(files)], `teach-${day}.zip`, { type: 'application/zip' });
    if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file] });
    else { const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10000); }
    ok(`Backup made: ${all.length} photos of ${Object.keys(n).length} items. Save it to Files or send it to yourself.`);
  } catch (e) { if (e.name !== 'AbortError') ok('The backup did not save: ' + e.message); else ok('Backup cancelled.'); }
};

async function render() {
  const items = Object.entries(store.taught).sort((a, b) => nameOf(a[0]).localeCompare(nameOf(b[0])));
  $('list').innerHTML = items.map(([id, l]) => `<li data-id="${esc(id)}"><span>${esc(nameOf(id))} <small>${l.length} looks</small></span><button type="button">Forget</button></li>`).join('') || '<li>Nothing yet.</li>';
  $('done').querySelector('summary').textContent = `Taught so far: ${items.length} items`;
  $('count').textContent = `${items.length} items, ${photos} photos`;
  $('names').innerHTML = F.all().map(f => `<option value="${esc(f.name)}">`).join('');
  const est = await navigator.storage?.estimate?.().catch(() => null);
  $('space').textContent = (est ? `Using ${(est.usage / 1e6).toFixed(0)} MB on this phone. ` : '') + 'Add this page to your Home Screen so Safari doesn\'t clear it, and save a backup before you leave the store.';
}

await F.loadFoods();
await loadTaught().catch(e => ok('Could not open saved teaching: ' + e.message));
await mergeFoods().catch(e => console.error(e));
photos = await countPhotos().catch(() => 0);
render();
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
document.documentElement.dataset.ready = '1';
