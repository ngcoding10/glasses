# Grocery Glasses

Hold up a food to see its name and nutrition label. Put it in the cart and it comes off your list.

## Put it online
1. Open this folder in Claude Code and ask it to push it to a new GitHub repository. The GitHub website won't take it by upload, because the recognition model is over its 25 MB limit for that.
2. Settings, Pages, deploy from the main branch.
3. Open the address in Safari on your iPhone, tap Start camera, allow the camera. The first load is about 80 MB, so do it on Wi-Fi. After that it works offline, except barcode lookups for new products.
4. Share, Add to Home Screen.

## Teaching at the store
Open https://ngcoding10.github.io/glasses/teach.html and add it to your Home Screen as its own icon. It only teaches. The top of the camera shows what it would call the item right now, so skip anything it already gets right. Type a name, tap Record, turn the item for about five seconds. Save a backup before you leave. The zip has every photo, which can be used to retrain the model.

## At the store
1. List: type or dictate what you need, separated by commas.
2. Teach: record the aisle, then your cart. This is what lets it cross things off by itself.
3. Shop: start the camera and hold things up one at a time.

If it gets a name wrong, tap Not it until the right one shows, then In the cart. It saves that look and does better next time. If it keeps missing something, record it in Teach. That takes about five seconds.

## When the glasses arrive
1. Create a developer account at https://wearables.developer.meta.com and verify your identity. Start early, since the camera does not work without it.
2. Link the Meta account you use on the glasses, then turn on Developer Mode in the Meta AI app.
3. Update the glasses to software version 131 or later.
4. Add the app by its web address.
5. On the phone, Foods, Save backup. Put that file in the repository as `data/taught.json` so the glasses know what you taught the phone. Copy list link does the same for a list.

## Where things come from
- Nutrition: USDA National Nutrient Database, Standard Reference 28 (public domain).
- Packaged products and package photos: Open Food Facts (database under the Open Database License, photos under CC BY-SA). The word table, the barcode list and the package patterns are made from it.
- Photos of less common produce and household things: Wikimedia Commons, under each photo's own open license. Only recognition patterns are kept, not the photos.
- Recognition: TinyCLIP ViT-40M/32 by Microsoft (MIT), fine-tuned on the Grocery Store Dataset by Marcus Klasson (MIT), Freiburg Groceries, LVIS, Open Images, Fruits-360 (CC BY-SA) and 20,852 US package photos from Open Food Facts (CC BY-SA). Everything after the first is fine for personal use. Check their terms before selling anything built on this model.
- Label reading: PaddleOCR (Apache 2.0).
- ONNX Runtime Web, zxing-wasm, hyparquet (MIT).
