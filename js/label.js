// A nutrition label built from the food table, with FDA rounding and 2016 daily values.
import { KEYS } from './foods.js';
const DV = { fat: 78, sat: 20, chol: 300, sodium: 2300, carb: 275, fiber: 28, vitD: 20, calcium: 1300, iron: 18, potassium: 4700, vitA: 900, vitC: 90 };
export const esc = t => String(t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const near = (v, s) => Math.round(v / s) * s;
const R = {
  kcal: v => v < 5 ? 0 : v <= 50 ? near(v, 5) : near(v, 10),
  fat: v => v < .5 ? 0 : v < 5 ? near(v, .5) : Math.round(v),
  mg: v => v < 5 ? 0 : v <= 140 ? near(v, 5) : near(v, 10),
  chol: v => v < 2 ? 0 : v < 5 ? 'less than 5' : near(v, 5),
  g: v => v < .5 ? 0 : v < 1 ? 'less than 1' : Math.round(v),
  min: v => v >= 10 ? near(v, 10) : near(v, 1), small: v => Math.round(v * 10) / 10,
};
const pct = v => Math.round(v) ;
const vpct = v => v < 1 ? 0 : v <= 10 ? near(v, 2) : v <= 50 ? near(v, 5) : near(v, 10);
export function perServing(f) { if (!f?.per100) return null; const o = {}; KEYS.forEach((k, i) => o[k] = f.per100[i] == null ? null : f.per100[i] * f.grams / 100); return o; }
export const calories = f => { const p = perServing(f); return p?.kcal == null ? null : R.kcal(p.kcal); };
export function labelHtml(f) {
  const p = perServing(f);
  if (!p) return `<div class="nf"><h3>${esc(f.name)}</h3><p class="nf-none">${f.nofood ? 'Not a food, so there is no nutrition label.' : f.pack ? 'No nutrition saved. Scan the barcode to get this product\'s own label.' : 'No nutrition saved for this one yet. Link a USDA entry from the Foods tab.'}</p></div>`;
  const row = (name, k, round, unit, cls = '') => { const v = p[k]; return `<tr class="${cls}"><th scope="row">${name} <span>${v == null ? 'not listed' : R[round](v) + unit}</span></th><td>${DV[k] && v != null ? pct(v / DV[k] * 100) + '%' : ''}</td></tr>`; };
  const vit = (name, k, unit, round = 'min') => p[k] == null ? '' : `<tr><th scope="row">${name} ${R[round](p[k])}${unit}</th><td>${vpct(p[k] / DV[k] * 100)}%</td></tr>`;
  return `<div class="nf"><h3>${esc(f.name)}</h3>
  <div class="nf-size"><span>Serving size</span><span>${esc(f.serving)}${/\d\s?g\b/i.test(f.serving) ? '' : ` (${Math.round(f.grams)}g)`}</span></div>
  <div class="nf-cal"><span>Calories</span><strong>${p.kcal == null ? '?' : R.kcal(p.kcal)}</strong></div>
  <table><thead><tr><td></td><td>% Daily value</td></tr></thead><tbody>
  ${row('<b>Total fat</b>', 'fat', 'fat', 'g')}${row('Saturated fat', 'sat', 'fat', 'g', 'in')}${row('Trans fat', 'trans', 'fat', 'g', 'in')}
  ${row('<b>Cholesterol</b>', 'chol', 'chol', 'mg')}${row('<b>Sodium</b>', 'sodium', 'mg', 'mg')}
  ${row('<b>Total carbohydrate</b>', 'carb', 'g', 'g')}${row('Dietary fiber', 'fiber', 'g', 'g', 'in')}${row('Total sugars', 'sugar', 'g', 'g', 'in')}
  ${row('<b>Protein</b>', 'protein', 'g', 'g')}</tbody></table>
  <table class="nf-vit"><tbody>${vit('Vitamin D', 'vitD', 'mcg', 'small')}${vit('Calcium', 'calcium', 'mg')}${vit('Iron', 'iron', 'mg', 'small')}${vit('Potassium', 'potassium', 'mg')}${vit('Vitamin A', 'vitA', 'mcg')}${vit('Vitamin C', 'vitC', 'mg')}</tbody></table>
  <p class="nf-src">${esc(f.usdaName ? `USDA SR28: ${f.usdaName}${f.pack ? '. Typical values. Scan the barcode for this brand.' : ''}` : f.source || '')}</p></div>`;
}
