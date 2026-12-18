# Grocery Glasses

Web app for Meta Ray-Ban Display glasses, developed on an iPhone first. Hold up a food: it names it, shows a nutrition label, and crosses it off the list when it goes in the cart. Plain HTML, CSS and ES modules. No build step, no server, no accounts.

## Run and test
- `npm start`, then open http://localhost:8080 (a Mac webcam works on localhost).
- `npm test` runs the list, food table, label and hand-to-cart tests.
- Phones and glasses need https. GitHub Pages is enough.
- `?glasses` forces the 600 x 600 glasses layout in any browser. It also turns on by itself on a small square screen.

## How a frame becomes a crossed-off line
1. `js/vision.js` `embed` turns the middle square of the frame into 512 numbers with `model/eye.onnx`.
2. `heldScore` says whether the item is in a hand. One set of weights over those same numbers, so it costs nothing extra. MediaPipe Hands was tried first and missed hands that fruit was covering.
3. `classify` compares the numbers with every built-in item (`model/head.bin`, rows named in `head.json`, null rows mean "not a food") and with the looks saved in Teach. The cart check uses the same numbers too.
4. `barcode` (zxing) runs on some frames and wins over recognition. Products come from Open Food Facts and are cached.
5. `js/tracker.js` turns noisy looks into events: held, ask, placed. It is pure logic. Add a test for every rule you change.
6. `js/app.js` draws the HUD, speaks, and crosses off the line that `foods.js` `lineFor` picks.

An item counts as placed only if it left the hand and the taught cart was in view around then. With no cart in view the app asks. Never make it cross off on a guess: putting a mango back on the shelf looks the same otherwise.

## Measured accuracy (2,485 store photos kept out of training)
- Held produce, one look: 86% right, 93% when the item is on the list, 99% within the top three guesses. Only 105 photos, so treat it as rough.
- Held detector: finds 92% of held produce, and wrongly fires on 0.25% of shelf photos.
- Weak spots: green mango vs lime, plum vs apple, cucumber vs zucchini, tangerine vs orange vs grapefruit.
- About 50 items had training photos. The other 75 or so (broccoli, strawberries, cheese and so on) rely on the base model's general knowledge and are less reliable until taught. Nobody has measured them.
- The photos are from Swedish stores and nearly all the hands are light-skinned. Darkening the skin in test photos did not hurt detection much (93% or better), but that is a crude check. Test with real people.
- The cart check has only been tested on a drawn cart.

## Data
- `data/items.json`: items recognised out of the box, with USDA SR28 numbers per 100 g in the order of `KEYS` in `foods.js`.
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
