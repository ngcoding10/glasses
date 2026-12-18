// Decides what is in your hand and when it went into the cart.
// No camera or DOM code in here, so tests/tracker.test.mjs can replay situations.
export const DEFAULTS = {
  window: 6, need: 4,        // an item counts once 4 of the last 6 looks agree
  handMemory: 700,           // ms a hand still counts after it stops being seen
  lostAfter: 900,            // ms without the item in hand before it counts as gone
  cartNeed: 2,               // cart has to be seen this many times
  cartWindow: 3500,          // ms around the drop in which the cart has to be seen
  askFor: 7000,              // ms the "in the cart?" question stays up
  requireHand: true,
};

export class Tracker {
  constructor(opts = {}) { this.o = { ...DEFAULTS, ...opts }; this.reset(); }

  reset() {
    this.looks = []; this.item = null; this.lastInHand = 0;
    this.lastHand = -1e9; this.cartSeen = []; this.ask = null;
  }

  // look: { t, id, hand, cart }
  //   id: recognised item id or null. hand, cart: true, false, or undefined when not checked this time.
  // returns events: { type: 'held' | 'placed' | 'ask' | 'ask-expired', id }
  push(look) {
    const { o } = this, ev = [], { t, id = null } = look;
    if (look.hand === true) this.lastHand = t;
    const inHand = !o.requireHand || t - this.lastHand <= o.handMemory;
    if (look.cart) this.cartSeen.push(t);
    this.cartSeen = this.cartSeen.filter(c => t - c <= o.cartWindow);

    this.looks.push(inHand ? id : null);
    if (this.looks.length > o.window) this.looks.shift();
    const stable = this.#majority();

    if (stable && stable !== this.item) {
      // Swapping one item for another leaves the first one unresolved.
      if (this.item) this.#release(t, ev);
      this.item = stable; this.lastInHand = t;
      // Picked it back up, or moved on without answering. Either way a later look at
      // the cart belongs to the new item, not the old question.
      if (this.ask) { if (this.ask.id !== stable) ev.push({ type: 'ask-expired', id: this.ask.id }); this.ask = null; }
      this.cartSeen = [];
      ev.push({ type: 'held', id: stable });
    }
    if (this.item && inHand && id === this.item) this.lastInHand = t;

    if (this.item && t - this.lastInHand > o.lostAfter) {
      this.#release(t, ev); this.looks = [];
    }
    // The cart can come into view just after the item leaves the hand.
    if (this.ask) {
      if (this.#cart(this.ask.t - o.cartWindow)) { ev.push({ type: 'placed', id: this.ask.id }); this.ask = null; this.cartSeen = []; }
      else if (t - this.ask.t > o.askFor) { ev.push({ type: 'ask-expired', id: this.ask.id }); this.ask = null; }
    }
    return ev;
  }

  // The person answered for themselves (button, pinch).
  settle() { const id = this.item ?? this.ask?.id ?? null; this.item = null; this.ask = null; this.looks = []; this.cartSeen = []; return id; }

  // The person says it is a different item. Keep the hold going under the new name.
  relabel(id) { if (this.item) { const was = this.item; this.item = id; this.looks = this.looks.map(x => x === was ? id : x); } else if (this.ask) this.ask.id = id; }

  #cart(since) { return this.cartSeen.filter(c => c >= since).length >= this.o.cartNeed; }
  #release(t, ev) {
    const id = this.item; this.item = null;
    if (this.#cart(this.lastInHand - 1200)) { ev.push({ type: 'placed', id }); this.ask = null; this.cartSeen = []; }
    else { this.ask = { id, t }; ev.push({ type: 'ask', id }); }
  }
  #majority() {
    const n = {}; for (const i of this.looks) if (i) n[i] = (n[i] || 0) + 1;
    const top = Object.entries(n).sort((a, b) => b[1] - a[1])[0];
    return top && top[1] >= this.o.need ? top[0] : null;
  }
}
