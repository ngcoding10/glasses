// Writes a fingerprint of the app's files into sw.js, so phones fetch a new version as one complete set. Run it (npm run stamp)
// before every commit; npm test fails when it is out of date.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
const root = new URL('../', import.meta.url), read = f => readFileSync(new URL(f, root));
export function stamps() {
  const sw = read('sw.js').toString(), list = n => JSON.parse(sw.match(new RegExp(`const ${n} = (\\[[^\\]]*\\])`))[1].replace(/'/g, '"'));
  const sum = l => { const h = createHash('sha256'); for (const f of l) { h.update(f); h.update(read(f === './' ? 'index.html' : f)); } return h.digest('hex').slice(0, 10); };
  return { sw, code: sum(list('CODE')), big: sum(list('BIG')) };
}
if (process.argv[1]?.endsWith('stamp.mjs')) { const s = stamps(); writeFileSync(new URL('sw.js', root), s.sw.replace(/const REV = '[^']*'/, `const REV = '${s.code}'`).replace(/const BIGREV = '[^']*'/, `const BIGREV = '${s.big}'`)); console.log('sw.js', s.code, s.big); }
