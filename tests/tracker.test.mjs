import test from 'node:test'; import assert from 'node:assert/strict';
import { Tracker } from '../js/tracker.js';
// Replays [seconds, id, hand, cart] rows at 4 looks a second.
const run = (rows, o) => { const k = new Tracker(o); let t = 0; const out = [];
  for (const [s, id, hand, cart] of rows) for (let i = 0; i < s * 4; i++, t += 250) out.push(...k.push({ t, id, hand, cart }).map(e => e.type + ':' + e.id));
  return out; };
test('mango picked up and put in the cart', () => assert.deepEqual(run([[1, null, false, false], [2, 'mango', true, false], [1, 'mango', true, true], [2, 'mango', false, true]]), ['held:mango', 'placed:mango']));
test('cart only comes into view after the drop', () => assert.deepEqual(run([[2, 'mango', true, false], [1.5, null, false, false], [1, null, false, true]]), ['held:mango', 'ask:mango', 'placed:mango']));
test('put back on the shelf: asks, never crosses off', () => assert.deepEqual(run([[2, 'mango', true, false], [10, null, false, false]]), ['held:mango', 'ask:mango', 'ask-expired:mango']));
test('a shelf of mangos with no hand does nothing', () => assert.deepEqual(run([[5, 'mango', false, false]]), []));
test('walking past with the cart in view does nothing', () => assert.deepEqual(run([[5, 'mango', false, true]]), []));
test('one wrong look does not count', () => assert.deepEqual(run([[1, null, true, false], [.5, 'lime', true, false], [1, null, true, false]]), []));
test('holding it over the cart waits for the release', () => assert.deepEqual(run([[6, 'mango', true, true]]), ['held:mango']));
test('flicker between two items keeps the first', () => { const r = run([[2, 'peach', true, false], [.25, 'nectarine', true, false], [1, 'peach', true, false], [.25, 'nectarine', true, false], [1, 'peach', true, false]]); assert.deepEqual(r, ['held:peach']); });
test('two items in a row both land', () => assert.deepEqual(run([[2, 'mango', true, false], [2, null, false, true], [2, null, false, false], [2, 'lime', true, false], [2, null, false, true]]), ['held:mango', 'placed:mango', 'held:lime', 'placed:lime']));
test('button answer settles the open question', () => { const k = new Tracker(); for (let t = 0; t < 2000; t += 250) k.push({ t, id: 'kiwi', hand: true }); for (let t = 2000; t < 4000; t += 250) k.push({ t, id: null, hand: false }); assert.equal(k.settle(), 'kiwi'); assert.equal(k.settle(), null); });
test('a corrected name carries through to the cart', () => { const k = new Tracker(); const out = []; let t = 0; for (; t < 2000; t += 250) k.push({ t, id: 'lime', hand: true }); k.relabel('mango'); for (; t < 4000; t += 250) out.push(...k.push({ t, id: 'mango', hand: true })); for (; t < 6000; t += 250) out.push(...k.push({ t, id: null, hand: false, cart: true })); assert.deepEqual(out.map(e => e.type + ':' + e.id), ['placed:mango']); });
test('an unanswered item is not crossed off by the next one', () => assert.deepEqual(run([[2, 'tomato', true, false], [2, null, false, false], [2, 'papaya', true, false], [2, null, false, true]]), ['held:tomato', 'ask:tomato', 'ask-expired:tomato', 'held:papaya', 'placed:papaya']));
