// Small IndexedDB helper. Taught looks and teaching photos live here, because
// localStorage tops out around 5 MB and a full store's worth of teaching is bigger.
let dbp;
const open = () => dbp ||= new Promise((ok, no) => {
  const r = indexedDB.open('grocery-glasses', 1);
  r.onupgradeneeded = () => { const d = r.result; d.createObjectStore('looks'); d.createObjectStore('photos', { keyPath: 'key', autoIncrement: true }).createIndex('id', 'id'); };
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
const req = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
async function tx(store, mode, f) { const d = await open(), t = d.transaction(store, mode), out = f(t.objectStore(store)); await new Promise((ok, no) => { t.oncomplete = ok; t.onerror = t.onabort = () => no(t.error); }); return out instanceof IDBRequest ? out.result : out; }
export const allLooks = async () => { const d = await open(), s = d.transaction('looks').objectStore('looks'); const [k, v] = await Promise.all([req(s.getAllKeys()), req(s.getAll())]); return Object.fromEntries(k.map((x, i) => [x, v[i]])); };
export const putLooks = (id, looks) => tx('looks', 'readwrite', s => looks ? s.put(looks, id) : s.delete(id));
export const addPhotos = list => tx('photos', 'readwrite', s => list.map(p => s.add(p)));
export const allPhotos = async () => req((await open()).transaction('photos').objectStore('photos').getAll());
export const countPhotos = async () => req((await open()).transaction('photos').objectStore('photos').count());
export async function dropPhotos(id, since = 0) { const all = await allPhotos(); await tx('photos', 'readwrite', s => all.filter(p => p.id === id && p.t >= since).forEach(p => s.delete(p.key))); }
