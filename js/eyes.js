// One look at a frame: what it looks like, plus what its label says. Used by the shopping screen and the teach page.
import * as V from './vision.js';
import { readWords } from './read.js';
import { matchWords } from './words.js';
import { loadWords, wordsIn, pointsFor } from './wording.js';
import { byId } from './foods.js';
import { store } from './store.js';

const NAMED = 14, SAYS = 1.6; // how far a product's full name and the words on a label can move the score
// What the words found so far say. named: foods you added yourself whose whole name was read.
export function says(words, named) {
  const out = pointsFor(words); for (const [id, v] of out) out.set(id, v * SAYS);
  for (const [id, k] of named || []) out.set(id, NAMED * k + Math.max(0, out.get(byId(id)?.kind) || 0)); return out;
}
export class Eyes {
  #t = -1e9; #e = null; #words = null; #named = null; #says = null; #n = 0; lines = [];
  forget() { this.#t = -1e9; this.#e = this.#words = this.#named = this.#says = null; this.#n = 0; this.lines = []; }
  // read: may it read labels now. Reading costs about as much as three looks, so it runs at most every 1.2 s and never on obvious loose produce.
  async look(src, w, h, { t = performance.now(), wanted, read = true } = {}) {
    const crop = V.middle(w, h), e = await V.embed(src, crop);
    // Words belong to the item that was in view when they were read.
    if (this.#says && (t - this.#t > 4000 || V.alike(e, this.#e) < .72)) this.forget();
    let r = V.classify(e, wanted, this.#says);
    const loose = byId(r.best[0].id)?.dept === 'Produce' && r.best[0].p > .6;
    if (read && !loose && t - this.#t > 1200) {
      this.#t = t; this.#e = e.slice();
      // Every other read is zoomed in for smaller print. Words found so far are kept while the same item is in view.
      try {
        await loadWords(); this.lines = await readWords(src, this.#n++ % 2 ? V.middle(w, h, .65) : crop);
        if (this.lines.length) { this.#words = most(this.#words, wordsIn(this.lines)); this.#named = most(this.#named, matchWords(this.lines, store.foods)); this.#says = says(this.#words, this.#named); }
        r = V.classify(e, wanted, this.#says);
      } catch (err) { console.error(err); }
    }
    return { e, ...r, held: V.heldScore(e) };
  }
}
const most = (a, b) => { if (!a) return b; for (const [k, v] of b) if (!(a.get(k) >= v)) a.set(k, v); return a; };
