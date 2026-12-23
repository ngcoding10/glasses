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
3. `classify` compares the numbers with every catalog row (`model/head.bin`, rows named in `head.json`; an item can have several rows, null rows mean "not a food", `shift` holds back items that had training photos so the ones without get a fair chance, and holds back about 70 rarely bought fruits and vegetables a little so a cantaloupe is not called a pomelo). Then it adds, in order: what the label says, looks saved in Teach, and a push for items on the list (`listNudge`, or `kindNudge` when the line is a plain word that takes many kinds). When several kinds would cross off the same line, being sure it is one of them is enough. Matching single web photos (`webGain`) is off, since the rows already learned from them. The cart check uses the same numbers too.
   - A taught look has to beat what the catalog thinks. It gets there easily when the catalog sees the same kind of thing it saw during teaching (`taughtLag`), and needs a much closer match otherwise (`taughtOther`). Without that second part, a taught carton starts claiming apples.
4. `js/read.js` reads big words on packages (PaddleOCR models in `model/text-*`), at most every 1.2 s. `js/wording.js` turns them into points for and against every item, using `model/words.*`: 13,784 words, word pairs and brands learned from the names of about 200,000 US products plus a hand-written list for household things. It knows that Kettle means potato chips and that "Sour Cream & Onion" is not sour cream. `js/words.js` only matches the full names of foods the user added, sorts product names into kinds, and helps typing. `barcode` (zxing) runs on some frames and wins over everything. Products come from Open Food Facts and are cached; with no connection `js/codes.js` still names about 70,000 popular ones.
5. `js/tracker.js` turns noisy looks into events: held, ask, placed. It is pure logic. Add a test for every rule you change.
6. `js/app.js` draws the HUD, speaks, and crosses off the line that `foods.js` `lineFor` picks. `js/plain.js` says what plain words cover ("cheese" takes brie, "milk" does not take oat milk) and what short names and brands mean ("evoo", "tp"). An exact line always wins over a plain one.

An item counts as placed only if it left the hand and the taught cart was in view around then. With no cart in view the app asks. Never make it cross off on a guess: putting a mango back on the shelf looks the same otherwise.

## Measured accuracy (photos kept out of training, model version 3 with 1,502 rows, December 22, 2026)
Chances are out of all 705 catalog items, one look, nothing on the list unless it says so. "Top 3" is what the Not it button cycles through.
- **US packages, the number that matters most for Whole Foods** (4,025 photos from Open Food Facts that were not used for training; the settings were picked on one half and these numbers are from the other): 48% right by looks alone, 75% with the words on the label, 85% in the top 3. When it is sure enough to answer (80% of the time) it is right 89% of the time. The version before this one scored 68% on the same photos.
- With a 15-item list that includes the item: right and sure 81% of the time for US packages, 87% for held produce. It wrongly claims a listed item in about 1 look in 90 when the item in hand is not on the list. The test lists were random, so a list full of look-alikes will do worse.
- By aisle, with the label: bagged produce 60%, frozen 66%, bakery 69%, drinks 71%, meat 72%, dairy 75%, pantry, nuts, spices and snacks about 80%.
- Held produce: 82% right, 91% in the top 3. Only 105 photos, so treat it as rough. It was 84% before the catalog learned 82 more kinds of produce, which are 82 more things to confuse.
- Loose produce on shelves: 91%, 99% in the top 3. These are the 40 or so common kinds in Swedish stores.
- Less common produce (spinach, butternut squash, lychee and so on; 82 kinds, hand-checked Wikimedia photos): 71%, 90% in the top 3. It was 6% before. Fresh herbs still have very few photos: rosemary, sage, chives, thyme, oregano.
- Household and personal care (49 kinds, same source): 70% by looks, 87% in the top 3. It was 0% before. Labels help on top of that.
- German packages: 90%. Do not quote this for US shelves; the same model scored 21% on US packages before it was trained on them.
- Fruit and vegetables in home photos, often small or cut up: 65%, 81% in the top 3.
- Looks have levelled off near 50% on US packages: 21,000 photos gave 50%, 52,000 gave 50%. A larger layer on top gave 2 points by looks and none once the label was read. The next real gain is training the encoder itself on the photos, or real store photos from the teach page.
- Held detector: finds 99% of held produce, wrongly fires on 0.2% of shelf photos.
- Newly taught products (20 looks): found 90% of the time. They also claim other products of the same kind (another brand of milk) about a quarter of the time, and a different kind of thing 0.2% of the time.
- Weak spots: kinds that share a package or a word (canned vs fresh soup, cheese kinds, juice kinds), cucumber vs zucchini, tangerine vs orange vs grapefruit, passion fruit, melons vs each other.
- The produce photos are from Swedish and German stores and nearly all the hands are light-skinned. Test with real people.
- The cart check has only been tested on a drawn cart. Nothing here has been tested in a real store.

## Data
- `data/items.json`: the catalog. 705 kinds of item covering the Whole Foods aisles, 458 with USDA SR28 numbers per 100 g in the order of `KEYS` in `foods.js`. `pack` marks things sold in packages, where brands differ and the barcode has the real label. `nofood` has no nutrition.
- `data/products.json`: 6,171 Whole Foods and 365 products from Open Food Facts, 5,613 with their own label. Barcodes and the Foods search use it with no signal. Shoppers entered this data, so it has gaps and discontinued items, and it is not an official Whole Foods list (none is public). Nutrition that cannot be right was removed. `kind` comes from `kindOf` in `js/words.js` and lets a scanned product cross off a plain line like "cashews".
- `model/words.json`, `model/words.bin`: for each word, the kinds it speaks for or against. Bin is all the kind numbers (uint16) and then all the points (int8, times `unit`).
- `model/codes.txt`: barcode, kind, brand and name of 69,810 popular US products. Kept in `model/` so phones only fetch it again when it changes.
- Photos of loose produce and household things came from Wikimedia Commons (`gatherLoose` in `js/gather.js`), and every one used was checked by eye: about half of what a search returns is flowers, dishes, drawings or people.
- `gather.html` / `js/gather.js`: reads the full Open Food Facts product table (Hugging Face, parquet, range requests) and studies US package photos from their AWS copy. Never point it at the live Open Food Facts servers: they allow 10 searches a minute and ask bulk users to use these copies. It needs a computer, about 1.5 GB and two hours. Its zip holds `packages.*` (patterns), `tests.*` (kept apart for measuring) and `products.json` (Whole Foods and 365 products).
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
- Run `npm run stamp` before every commit. Phones serve everything from their own copy and only fetch a new set when the stamp in `sw.js` changes; `npm test` fails if you forget. New files the app needs go in `CODE` or `BIG` in `sw.js`. This is on purpose: a store with one bar of signal must not hold up the app.
- `js/log.js` keeps a text-only record of every trip (Foods, Share test log): what it saw, words read, what it decided, Not it and Undo presses. Start there when something was recognised wrong.
- A new `eye.onnx` also needs a new `version` in `head.json`. Looks only compare within one version, so `js/migrate.js` redoes taught looks from their saved photos, and older package patterns are ignored.
