// Plain words on a list and everything that counts as them. "Cheese" is crossed off by cheddar, brie or shredded mozzarella.
// "Shredded cheese" is not here, so only shredded cheese crosses it off. Only put something under a word if nearly everyone
// would agree it does the job: "milk" is not oat milk. A word a shopper writes in the plural is matched in the plural.
const T = `cheese: cheese sliced-cheese shredded-cheese string-cheese parmesan feta goat-cheese blue-cheese brie gouda swiss-cheese provolone manchego havarti fresh-mozzarella halloumi burrata
yogurt: yogurt greek-yogurt drinkable-yogurt
juice: juice orange-juice apple-juice cranberry-juice grape-juice vegetable-juice
plant milk, plant based milk, dairy free milk, non dairy milk: plant-milk oat-milk almond-milk soy-milk cashew-milk coconut-milk-drink
cream: heavy-cream half-and-half
bread: bread sourdough-bread rye-bread brioche ciabatta baguette
buns: hamburger-buns hot-dog-buns
tortillas, wraps: tortillas corn-tortillas
pasta: pasta spaghetti fresh-pasta orzo
noodles: rice-noodles egg-noodles soba-noodles ramen
rice: rice brown-rice microwave-rice
beans, canned beans: beans-canned kidney-beans pinto-beans white-beans chickpeas dried-beans
soup: canned-soup fresh-soup
broth, stock: chicken-broth vegetable-broth bone-broth
vinegar: balsamic-vinegar apple-cider-vinegar white-vinegar red-wine-vinegar rice-vinegar
oil, cooking oil: olive-oil vegetable-oil avocado-oil grapeseed-oil
salsa: salsa fresh-salsa
nut butter: almond-butter peanut-butter cashew-butter sunflower-seed-butter
syrup: maple-syrup
nuts: mixed-nuts almonds cashews walnuts pecans pistachios peanuts hazelnuts macadamia-nuts brazil-nuts
dried fruit: raisins dried-cranberries dried-mango dried-apricots prunes dried-figs dried-cherries dried-pineapple dried-blueberries banana-chips freeze-dried-fruit
chips: potato-chips tortilla-chips veggie-chips pita-chips plantain-chips
bars, snack bars: granola-bars protein-bar fig-bars
chocolate: chocolate-bar chocolate-truffles
candy: gummy-candy chocolate-bar caramels peanut-butter-cups
crackers: crackers rice-crisps
ice cream: ice-cream gelato
pizza: frozen-pizza
fries: french-fries
tea: tea chai
coffee: coffee coffee-pods instant-coffee
water: bottled-water sparkling-water
chicken: chicken-breast chicken-thighs chicken-wings chicken-drumsticks chicken-tenderloins whole-chicken rotisserie-chicken
turkey: turkey-breast deli-turkey ground-turkey
beef: ground-beef stew-beef beef-roast short-ribs ribeye-steak new-york-strip-steak filet-mignon flank-steak
steak: ribeye-steak new-york-strip-steak filet-mignon flank-steak
ground meat: ground-beef ground-turkey ground-chicken ground-pork ground-lamb ground-bison
pork: pork-chops pork-tenderloin pork-ribs pork-shoulder pork-belly ground-pork
lamb: lamb-chops ground-lamb
ham: deli-ham whole-ham
sausage: sausage chorizo
bacon: bacon turkey-bacon
burgers: burger-patties plant-based-burgers
deli meat, lunch meat, cold cuts: deli-turkey deli-ham salami prosciutto roast-beef
fish: salmon cod halibut tilapia trout swordfish whole-fish catfish mahi-mahi sea-bass snapper tuna-steak
tuna: canned-tuna tuna-steak
shellfish: shrimp scallops crab lobster-tail clams mussels oysters
berries: strawberries blueberries raspberries blackberries
melon: cantaloupe honeydew watermelon
oranges: orange blood-orange
tangerines, clementines, mandarins: tangerine clementine
potatoes: potato red-potatoes russet-potatoes fingerling-potatoes
onions: onion red-onion
tomatoes: tomato cherry-tomatoes
carrots: carrots baby-carrots
mushrooms: mushrooms white-mushrooms portobello-mushrooms shiitake-mushrooms oyster-mushrooms maitake-mushrooms enoki-mushrooms
lettuce: iceberg-lettuce romaine-lettuce butter-lettuce red-leaf-lettuce green-leaf-lettuce
greens: spring-mix kale collard-greens mustard-greens swiss-chard spinach arugula
salad: salad-kit spring-mix prepared-salad
cabbage: cabbage red-cabbage savoy-cabbage napa-cabbage
peppers, bell pepper, bell peppers, sweet peppers: red-bell-pepper green-bell-pepper yellow-bell-pepper orange-bell-pepper mini-sweet-peppers
hot peppers, chili peppers, chilies: jalapeno serrano-pepper habanero red-chili-pepper poblano-pepper
squash: butternut-squash acorn-squash delicata-squash spaghetti-squash kabocha-squash yellow-squash zucchini
herbs, fresh herbs: basil cilantro parsley mint rosemary thyme sage dill oregano chives
soap: hand-soap bar-soap dish-soap
vitamins: vitamins vitamin-c vitamin-d magnesium
wipes: baby-wipes
mozzarella: fresh-mozzarella shredded-cheese sliced-cheese string-cheese
cheddar, cheddar cheese, sharp cheddar, pepper jack, monterey jack: cheese shredded-cheese sliced-cheese
american cheese: sliced-cheese cheese
plain yogurt, vanilla yogurt, icelandic yogurt: greek-yogurt yogurt
black beans: beans-canned dried-beans
frozen peas: frozen-vegetables peas
frozen broccoli: frozen-vegetables broccoli
frozen corn: frozen-vegetables corn canned-corn
frozen spinach: frozen-vegetables spinach
pomegranate seeds: pomegranate cut-fruit
fruit: apple banana orange grapes strawberries blueberries raspberries blackberries pear peach plum nectarine mango pineapple kiwi watermelon cantaloupe honeydew cherries clementine tangerine grapefruit papaya pomegranate apricot figs persimmon asian-pear blood-orange cut-fruit
vegetables, veggies: broccoli carrots baby-carrots cauliflower green-beans asparagus zucchini spinach kale cucumber tomato cherry-tomatoes red-bell-pepper green-bell-pepper yellow-bell-pepper orange-bell-pepper celery cabbage brussels-sprouts corn eggplant mushrooms romaine-lettuce butternut-squash sweet-potato beets bok-choy snow-peas sugar-snap-peas broccolini
snacks: potato-chips tortilla-chips popcorn pretzels crackers granola-bars protein-bar trail-mix snack-mix cheese-puffs veggie-chips pita-chips rice-cakes fruit-snacks beef-jerky seaweed-snacks cookies fig-bars rice-crisps`;
// Short names and brands people write instead of the thing itself.
const S = `cuties: clementine
romaine hearts: romaine-lettuce
oatly: oat-milk
kerrygold: butter
fage, chobani, siggis, siggi's, skyr: greek-yogurt
parm: parmesan
sirloin, skirt steak: flank-steak
ribeye, rib eye: ribeye-steak
cheerios: cereal
evoo: olive-oil
rao's, raos, marinara: pasta-sauce
pb: peanut-butter
balsamic: balsamic-vinegar
doritos: tortilla-chips
goldfish: crackers
rx bars, rxbars, clif bars, kind bars, larabars: protein-bar
oreos: cookies
eggo, eggos: frozen-waffles
frozen veggies: frozen-vegetables
la croix, lacroix, spindrift: sparkling-water
coke, pepsi, sprite, diet coke: soda
liquid iv: electrolyte-mix
tp: toilet-paper
ziplocs, ziploc: zip-bags
saran wrap: plastic-wrap
formula: infant-formula
roses, tulips: flowers
shredded mozzarella, shredded cheddar: shredded-cheese
almond flour crackers: crackers`;
export const SHORT = new Map(S.split('\n').flatMap(l => { const [k, v] = l.split(': '); return k.split(', ').map(w => [w, v]); }));
export const PLAIN = new Map(T.split('\n').flatMap(l => { const [k, v] = l.split(': '); return k.split(', ').map(w => [w, v.split(' ')]); }));
const EXTRA = /^((some|any|a|an|the|organic|fresh|good|ripe|big|small|large|healthy|\d[\d./]*|x|lbs?|oz|pounds?|bags?|box(es)?|bunch(es)?|cans?|packs?|of)\s+)+/;
const bare = text => { const t = text.toLowerCase().replace(/[^a-z0-9 ./']+/g, ' ').replace(/\s+/g, ' ').trim(); return [t, t.replace(EXTRA, '')]; };
export const shortFor = text => { const [t, s] = bare(text); return SHORT.get(t) ?? SHORT.get(s) ?? null; };
// What a list line covers, or null when it names something exact.
export function covers(text) {
  const [t, s] = bare(text);
  for (const w of [t, s, s + 's', s + 'es', s.replace(/s$/, '')]) if (PLAIN.has(w) && !(w === s + 's' && s === 'pepper')) return PLAIN.get(w);
  return null;
}
