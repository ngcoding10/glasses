// One look at a frame: what it looks like, plus what its label says. Used by the shopping screen and the teach page.
import * as V from './vision.js';
import { readWords } from './read.js';
import { matchWords } from './words.js';
import { all, byId } from './foods.js';

export class Eyes {
  #t = -1e9; #e = null; #words = null; #n = 0; lines = [];
  forget() { this.#t = -1e9; this.#e = null; this.#words = null; this.#n = 0; this.lines = []; }
  // read: may it read labels now. Reading costs about as much as three looks, so it runs at most every 1.2 s and never on obvious loose produce.
  async look(src, w, h, { t = performance.now(), wanted, read = true } = {}) {
    const crop = V.middle(w, h), e = await V.embed(src, crop);
    // Words belong to the item that was in view when they were read.
    if (this.#words && (t - this.#t > 4000 || V.alike(e, this.#e) < .72)) this.forget();
    let r = V.classify(e, wanted, this.#words);
    const loose = byId(r.best[0].id)?.dept === 'Produce' && r.best[0].p > .6;
    if (read && !loose && t - this.#t > 1200) {
      this.#t = t; this.#e = e.slice();
      // Every other read is zoomed in for smaller print. Words found so far are kept while the same item is in view.
      try { this.lines = await readWords(src, this.#n++ % 2 ? V.middle(w, h, .65) : crop); const old = this.#words; this.#words = matchWords(this.lines, all()); for (const [id, k] of old || []) if (!(this.#words.get(id) >= k)) this.#words.set(id, k); r = V.classify(e, wanted, this.#words); } catch (err) { console.error(err); }
    }
    return { e, ...r, held: V.heldScore(e) };
  }
}
