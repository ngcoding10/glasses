// Name, brand and kind of about 70,000 popular US products by barcode, so a scan still works with no signal. No nutrition:
// that comes from the product's own label when there is a connection. Made from Open Food Facts.
let codes = null, lines, kinds, loading;
// First line: the kinds. Then one product a line, sorted by barcode: gap to the last code, kind (both in base 36), brand, name.
export function setCodes(text) {
  const l = text.split('\n'); kinds = l[0].split(' '); lines = l; codes = new Float64Array(l.length - 1); let at = 0;
  for (let i = 1; i < l.length; i++) { at += parseInt(l[i].slice(0, l[i].indexOf('\t')), 36); codes[i - 1] = at; }
}
const ready = () => loading ||= fetch(new URL('../model/codes.txt', import.meta.url)).then(r => { if (!r.ok) throw new Error('codes ' + r.status); return r.text(); }).then(setCodes).catch(e => { loading = null; throw e; });
export async function findCode(code) {
  if (!codes) await ready(); const c = Number(code); let a = 0, b = codes.length - 1;
  while (a <= b) { const m = (a + b) >> 1; if (codes[m] === c) { const [, k, brand, name] = lines[m + 1].split('\t'); return { name, brand, kind: kinds[parseInt(k, 36)] }; } if (codes[m] < c) a = m + 1; else b = m - 1; }
  return null;
}
