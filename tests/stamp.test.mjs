import test from 'node:test'; import assert from 'node:assert/strict'; import { existsSync, readdirSync, readFileSync } from 'node:fs'; import { stamps } from '../tools/stamp.mjs';
const root = new URL('../', import.meta.url), sw = readFileSync(new URL('sw.js', root), 'utf8');
test('sw.js is stamped for these files (run npm run stamp)', () => { const s = stamps(); assert.match(sw, new RegExp(`const REV = '${s.code}'`)); assert.match(sw, new RegExp(`const BIGREV = '${s.big}'`)); });
test('every page script is saved for use with no signal', () => { for (const f of readdirSync(new URL('js/', root))) if (f !== 'gather.js') assert.ok(sw.includes(`'js/${f}'`), f); for (const [, f] of sw.matchAll(/'([\w./-]+\.\w+)'/g)) assert.ok(existsSync(new URL(f, root)), f); });
