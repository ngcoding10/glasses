# Grocery Glasses

Web app for Meta Ray-Ban Display glasses, developed on an iPhone first. Hold up a food: it names it, shows a nutrition label, and crosses it off the list when it goes in the cart. Plain HTML, CSS and ES modules. No build step, no server, no accounts.

## Run and test
- `npm start`, then open http://localhost:8080 (a Mac webcam works on localhost).
- `npm test` runs the list, food table, label and hand-to-cart tests.
- Phones and glasses need https. GitHub Pages is enough.
- `?glasses` forces the 600 x 600 glasses layout in any browser. It also turns on by itself on a small square screen.

## How a frame becomes a crossed-off line
`js/eyes.js` runs steps 1 to 4 and combines them. `js/app.js` and `js/teach.js` both use it.
1. `js/vision.js` `embed` turns the middle square of the frame into 512 numbers with `model/eye.onnx`.
2. `heldScore` says whether the item is in a hand. One set of weights over those same numbers, so it costs nothing extra. MediaPipe Hands was tried first and missed hands that fruit was covering.
3. `classify` compares the numbers with every catalog row (`model/head.bin`, rows named in `head.json`; an item can have several rows, null rows mean "not a food", `shift` holds back items that had training photos so the ones without get a fair chance). Then it adds, in order: package photos from the web (`data/packages.*`, or what this device gathered), looks saved in Teach, words read off the label, and a small nudge for items on the list. The cart check uses the same numbers too.
   - A taught look has to beat what the catalog thinks. It gets there easily when the catalog sees the same kind of thing it saw during teaching (`taughtLag`), and needs a much closer match otherwise (`taughtOther`). Without that second part, a taught carton starts claiming apples.
4. `js/read.js` reads big words on packages (PaddleOCR models in `model/text-*`), at most every 1.2 s, and `js/words.js` matches them to catalog items. `barcode` (zxing) runs on some frames and wins over everything. Products come from Open Food Facts and are cached.
5. `js/tracker.js` turns noisy looks into events: held, ask, placed. It is pure logic. Add a test for every rule you change.
6. `js/app.js` draws the HUD, speaks, and crosses off the line that `foods.js` `lineFor` picks.

An item counts as placed only if it left the hand and the taught cart was in view around then. With no cart in view the app asks. Never make it cross off on a guess: putting a mango back on the shelf looks the same otherwise.

## Measured accuracy (photos kept out of training, model version 3, December 22, 2026)
Chances are out of all 700 catalog items. "Top 3" is what the Not it button cycles through.
- Held produce, one look: 84% right, 96% in the top 3. Only 105 photos, so treat it as rough. The old 127-item catalog scored 86%, but it had far fewer ways to be wrong.
- Loose produce on shelves: 92%, 99% in the top 3 (1,704 photos).
- Packages: 93%, 98% in the top 3 (711 photos). German packages from one collection, so expect less on US shelves.
- Fruit and vegetables in home photos, often small or cut up: 65%, 81% in the top 3.
- Items with no training photos at all: about 50%, about 70% in the top 3. That is roughly 350 of the 545. Measured by hiding items during a separate training run.
- Held detector: finds 99% of held produce, wrongly fires on 0.2% of shelf photos.
- Newly taught products (20 looks): found 86% of the time. 13% of the time they claim another product of the same kind (another brand of milk), under 1% of the time a different kind.
- Weak spots: cucumber vs zucchini, tangerine vs lemon vs grapefruit, passion fruit, melons vs each other.
- The photos are from Swedish and German stores and nearly all the hands are light-skinned. Test with real people.
- The cart check has only been tested on a drawn cart. Nothing here has been tested in a real store.

## Data
- `data/items.json`: the catalog. 700 kinds of item covering the Whole Foods aisles, 458 with USDA SR28 numbers per 100 g in the order of `KEYS` in `foods.js`. `pack` marks things sold in packages, where brands differ and the barcode has the real label. `nofood` has no nutrition.
- `data/products.json`: 6,170 Whole Foods and 365 products from Open Food Facts, 5,612 with their own label. Barcodes and the Foods search use it with no signal. Shoppers entered this data, so it has gaps and discontinued items, and it is not an official Whole Foods list (none is public). Nutrition that cannot be right was removed. `kind` comes from `kindOf` in `js/words.js` and lets a scanned product cross off a plain line like "cashews".
- `gather.html` / `js/gather.js`: reads the full Open Food Facts product table (Hugging Face, parquet, range requests) and studies US package photos from their AWS copy. Never point it at the live Open Food Facts servers: they allow 10 searches a minute and ask bulk users to use these copies. Its zip holds `packages.*` (patterns), `tests.*` (kept apart for measuring) and `products.json` (Whole Foods and 365 products).
- `tests/photos.*`: patterns of 105 held produce and 200 package test photos, made with model version 3. Remake them with the model.
- `data/usda-all.json`: all 8,789 SR28 foods for search.
- Taught looks are in IndexedDB (`js/db.js`), up to 80 per item. `teach.html` also saves a 256 px JPEG of every look there. Its Save backup zip (photos/<id>/*.jpg plus taught.json) is the dataset for fine-tuning `model/` on real store photos.
- `data/taught.json`: a backup exported from the Foods tab. Put it here and every device picks it up, including the glasses, which have their own separate storage.
- Nutrition numbers come from these tables or from a product's own label. Never fill in a missing one; show "not listed".

## Glasses rules (checked December 17, 2026; check again before relying on them)
- Docs: https://wearables.developer.meta.com/docs/develop/webapps/ and the MCP server https://mcp.developer.meta.com/wearables (`search_webapps_docs`). Meta's Claude Code plugin: https://github.com/meta/meta-wearables-webapp
- Camera is standard `getUserMedia`, started from a tap. Needs glasses software v131 or later, a verified developer account linked to the wearer's Meta account, and Developer Mode. Otherwise it fails with `NotFoundError` and no prompt.
- That covers testing on your own glasses. Releasing a camera app to other people needs Meta's review.
- Camera video is portrait, 480 x 640 by default, 720 x 1280 available.
- Display is 600 x 600 and additive: black is see-through. Bright text on black, buttons at least 88 px tall.
- Input moves focus between real `<button>`s and activates them. No pointer, no custom focus manager.
- Not yet measured on the glasses: speed, heat and battery. If it is too slow, look less often in `loop()`, then try a smaller model.
- Fallback if web camera access falls through: Meta's Device Access Toolkit. An iPhone app gets the glasses camera and sends text, images and buttons to the display. `tracker.js`, the model and the data files carry over; the HUD gets rebuilt with the toolkit's components.

## Style
- HUD sizes are in `cqw` so the phone preview matches the lens. Add new HUD content inside `#hud` or `#panel`.
- After changing any file in `model/` or `vendor/`, raise `V` in `sw.js` or phones will keep the old one.
- A new `eye.onnx` also needs a new `version` in `head.json`. Looks only compare within one version, so `js/migrate.js` redoes taught looks from their saved photos, and older package patterns are ignored.
