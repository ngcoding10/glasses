// A record of what the app saw and decided on a shopping trip, so mistakes can be worked out later. Text only, never pictures.
// Stays on this device until you share it.
import { getWeb, putWeb } from './db.js';
import { modelVersion } from './vision.js';
const MAX = 9000; let rows = [], dirty = false, last = '', lastT = 0, loaded = false;
const start = async () => { if (loaded) return; loaded = true; rows = [...(await getWeb('log').catch(() => null) || []), ...rows].slice(-MAX); };
export function note(kind, data) { rows.push({ t: Date.now(), k: kind, ...data }); if (rows.length > MAX) rows.splice(0, rows.length - MAX); dirty = true; }
// One line per look, but only when something changed or a second has passed.
export function look({ best, id, held, cart, code, lines, ms }) {
  const now = Date.now(), sig = `${id}|${held > 0}|${best[0].id}|${code || ''}`; if (sig === last && now - lastT < 1000) return; last = sig; lastT = now;
  note('look', { b: best.map(b => [b.id, +b.p.toFixed(2)]), id: id || undefined, h: +held.toFixed(1), c: cart ? +cart.yes.toFixed(2) : undefined, code: code || undefined, w: lines?.length ? lines.map(l => l.text).join(' / ').slice(0, 160) : undefined, ms: Math.round(ms) });
}
export async function flush() { await start(); if (!dirty) return; dirty = false; await putWeb('log', rows).catch(() => {}); }
export async function share(extra) {
  await flush(); const body = JSON.stringify({ made: new Date().toISOString(), model: modelVersion(), device: navigator.userAgent, ...extra, rows });
  const f = new File([body], `test-log-${new Date().toISOString().slice(0, 10)}.json`, { type: 'application/json' });
  if (navigator.canShare?.({ files: [f] })) return navigator.share({ files: [f] }).catch(() => {});
  const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
export const count = () => rows.length;
export async function clear() { await start(); rows = []; dirty = true; await flush(); }
start(); setInterval(flush, 8000); addEventListener('pagehide', flush); document.addEventListener('visibilitychange', () => document.hidden && flush());
