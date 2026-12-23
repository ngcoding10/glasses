import test from 'node:test'; import assert from 'node:assert/strict'; import { readFile } from 'node:fs/promises';
globalThis.localStorage = { getItem: () => null, setItem() {} }; globalThis.fetch = async p => ({ ok: true, json: async () => JSON.parse(await readFile(new URL('../' + p, import.meta.url))) });
const F = await import('../js/foods.js'), { matchWords, typeOfName, kindOf } = await import('../js/words.js'); await F.loadFoods();
const top = (...l) => { const m = [...matchWords(l.map(([text, size]) => ({ text, size })), F.all())].sort((a, b) => b[1] - a[1]); return m[0]?.[0] ?? null; };
const cases = {
  cashews: [['365', .1], ['ORGANIC', .04], ['WHOLE CASHEWS', .09], ['Roasted & Salted', .04]],
  'cashew-butter': [['Creamy', .05], ['CASHEW BUTTER', .1]], 'almond-butter': [['ALMOND', .12], ['BUTTER', .12]],
  'almond-milk': [['Califia', .1], ['almond milk', .08], ['unsweetened', .05]], 'oat-milk': [['OATLY!', .15], ['OATMILK', .08]],
  'peanut-butter': [['Creamy Peanut Butter', .08], ['no salt', .03]], 'macadamia-nuts': [['Macadamias', .1]],
  'greek-yogurt': [['FAGE', .15], ['Greek Yogurt', .06], ['honey', .05]], 'maple-syrup': [['PURE', .05], ['MAPLE SYRUP', .1]],
  'tortilla-chips': [['Blue Corn', .06], ['TORTILLA CHIPS', .09], ['sea salt', .04]], 'coconut-water': [['COCONUT', .1], ['WATER', .1]],
  'pasta-sauce': [["RAO'S", .15], ['MARINARA', .1], ['sauce', .06]], spaghetti: [['Barilla', .15], ['Spaghetti', .09]],
  'apple-cider-vinegar': [['BRAGG', .1], ['APPLE CIDER', .07], ['VINEGAR', .09]], 'dish-soap': [['DISH SOAP', .08], ['lemon', .04]],
  kombucha: [['GTS', .1], ['KOMBUCHA', .07], ['ginger', .05]], cashewsTypo: [['WHOLE CASHFWS', .09]],
};
test('label text finds the product', () => { for (const [id, l] of Object.entries(cases)) assert.equal(top(...l), id.replace('Typo', ''), id); });
test('brand names and numbers alone match nothing', () => { assert.equal(top(['365', .1], ['NET WT 8 OZ (227g)', .03]), null); assert.equal(top(), null); });
test('a flavor word alone is weak', () => { const m = matchWords([{ text: 'honey', size: .05 }], F.all()); assert.ok((m.get('honey') ?? 0) < .5); });
test('no two catalog items share a name or id', () => { const n = F.items.map(i => F.norm(i.name)); assert.equal(new Set(n).size, n.length); assert.equal(new Set(F.items.map(i => i.id)).size, F.items.length); });
test('product names sort into kinds', () => { for (const [n, id] of Object.entries({ 'Dark chocolate sea salt cashews': 'cashews', 'Cashew Butter Cashews': 'cashews', 'Almond Butter Pretzel Nuggets': null, 'Crushed tomatoes with basil': 'canned-tomatoes', 'Everything Bagel Seasoning': 'everything-bagel-seasoning', 'Organic Walnuts Halves & Pieces': 'walnuts', 'Colby Jack Cheese': 'cheese', 'Organic Greek Yogurt Plain': 'greek-yogurt', 'Organic Whole Wheat Bread': 'bread', 'Blueberry Flax Granola': 'granola', 'Tuna in olive oil': 'canned-tuna', 'Birthday card': null })) if (id) assert.equal(typeOfName(n, F.items), id, n); });
test('a product gets a kind only when it is the thing itself', () => { for (const [name, id] of Object.entries({ 'Organic Raw Cashews': 'cashews', 'Whole Milk Yogurt Vanilla': 'yogurt', '365 everyday value, waffles, maple cinnamon': 'frozen-waffles', 'Potato chips, sea salt': 'potato-chips', 'Extra Firm Tofu': 'tofu', 'Half And Half': 'half-and-half', 'Raw Honey': 'honey', 'Organic Bananas': 'banana', 'Oyster Sauce': 'oyster-sauce', 'Mushroom Sauce': null, 'Pumpkin Seed Oil': null, 'Plant-Strong, Organic Firehouse Chili': null, 'Kale, garlic & cheese ravioli': null, 'New England Clam Chowder': 'canned-soup', 'Celery Salt': null, 'Hazelnut Spread With Cocoa': null, 'Chicken': null })) assert.equal(kindOf(name, F.items, '365 Whole Foods Market'), id, name); });
