// Keeps what you taught working after the recognition model or the catalog changes.
import { store, save, setTaught, pack } from './store.js';
import { items, norm } from './foods.js';
import { allPhotos } from './db.js';
import * as V from './vision.js';

// A food you added by hand that the catalog now has: move its looks over and use the catalog entry.
export async function mergeFoods() {
  for (const f of [...store.foods]) {
    const c = items.find(i => norm(i.name) === norm(f.name)); if (!c || f.per100 || c.id === f.id) continue;
    if (store.taught[f.id]) { await setTaught(c.id, store.taught[f.id]); await setTaught(f.id, null); }
    for (const l of store.list) { if (l.food === f.id) l.food = c.id; if (l.by === f.id) l.by = c.id; }
    store.foods.splice(store.foods.indexOf(f), 1); store.moved = { ...store.moved, [f.id]: c.id };
  }
  save();
}
// Looks are only comparable within one model version. The teach page keeps the photos, so they can be redone.
export async function refreshTaught(tell = () => {}) {
  const v = V.modelVersion(); if (!v || store.model === v) return;
  const by = {}; for (const p of await allPhotos().catch(() => [])) (by[store.moved?.[p.id] || p.id] ||= []).push(p);
  const todo = Object.entries(by).filter(([id]) => store.taught[id]); let n = 0;
  for (const [id, photos] of todo) {
    tell(`Updating what you taught, ${++n} of ${todo.length}`); const looks = [];
    for (const p of photos.slice(-80)) { const b = await createImageBitmap(p.blob); looks.push(pack(await V.embed(b, { x: 0, y: 0, s: b.width }))); b.close(); }
    await setTaught(id, looks, false);
  }
  store.model = v; V.forget(); save();
}
