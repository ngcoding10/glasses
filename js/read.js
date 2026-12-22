// Reads printed words in a camera frame: one small model finds lines of text, a second one reads each line.
// PaddleOCR v3 mobile models (Apache 2.0), as packaged by RapidOCR. Runs on the device.
import * as ort from '../vendor/ort/ort.wasm.bundle.min.mjs';
const url = p => new URL('../' + p, import.meta.url).href;
let find, read, chars, ids, loading;
export const loadReader = () => loading ||= (async () => {
  ort.env.wasm.wasmPaths = url('vendor/ort/');
  const get = async p => { const r = await fetch(url(p)); if (!r.ok) throw new Error(p + ' ' + r.status); return new Uint8Array(await r.arrayBuffer()); };
  chars = await (await fetch(url('model/text-chars.json'))).json(); ids = Object.keys(chars).map(Number);
  find = await ort.InferenceSession.create(await get('model/text-find.onnx'), { executionProviders: ['wasm'] });
  read = await ort.InferenceSession.create(await get('model/text-read.onnx'), { executionProviders: ['wasm'] });
})().catch(e => { loading = null; throw e; });

const a = document.createElement('canvas'), ax = a.getContext('2d', { willReadFrequently: true });
const b = document.createElement('canvas'), bx = b.getContext('2d', { willReadFrequently: true });
// Both models were trained on blue-green-red channel order.
function tensor(cx, w, h, mean, std) {
  const d = cx.getImageData(0, 0, w, h).data, n = w * h, x = new Float32Array(3 * n);
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) x[k * n + i] = (d[i * 4 + 2 - k] / 255 - mean[k]) / std[k];
  return new ort.Tensor('float32', x, [1, 3, h, w]);
}
// c: square crop in source pixels. Returns [{ text, size, sure }], largest letters first.
export async function readWords(src, c, side = 480, most = 8) {
  await loadReader();
  a.width = a.height = side; ax.imageSmoothingQuality = 'high'; ax.drawImage(src, c.x, c.y, c.s, c.s, 0, 0, side, side);
  const m = Object.values(await find.run({ x: tensor(ax, side, side, [.485, .456, .406], [.229, .224, .225]) }))[0].data;
  const seen = new Uint8Array(side * side), boxes = [], stack = [];
  for (let s = 0; s < m.length; s++) {
    if (seen[s] || m[s] < .3) continue;
    stack.length = 0; stack.push(s); seen[s] = 1; let n = 0, sx = 0, sy = 0, xx = 0, yy = 0, xy = 0, p = 0; const pts = [];
    while (stack.length) {
      const i = stack.pop(), x = i % side, y = (i - x) / side; n++; sx += x; sy += y; xx += x * x; yy += y * y; xy += x * y; p += m[i]; pts.push(x, y);
      if (x > 0 && !seen[i - 1] && m[i - 1] >= .3) { seen[i - 1] = 1; stack.push(i - 1); } if (x < side - 1 && !seen[i + 1] && m[i + 1] >= .3) { seen[i + 1] = 1; stack.push(i + 1); }
      if (y > 0 && !seen[i - side] && m[i - side] >= .3) { seen[i - side] = 1; stack.push(i - side); } if (y < side - 1 && !seen[i + side] && m[i + side] >= .3) { seen[i + side] = 1; stack.push(i + side); }
    }
    if (n < 40 || p / n < .5) continue;
    // Direction of the line from the spread of its pixels, then its extent along and across that direction.
    const mx = sx / n, my = sy / n; let t = .5 * Math.atan2(2 * (xy / n - mx * my), xx / n - mx * mx - (yy / n - my * my)); const cs = Math.cos(t), sn = Math.sin(t);
    let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9; for (let i = 0; i < pts.length; i += 2) { const u = (pts[i] - mx) * cs + (pts[i + 1] - my) * sn, v = (pts[i + 1] - my) * cs - (pts[i] - mx) * sn; if (u < u0) u0 = u; if (u > u1) u1 = u; if (v < v0) v0 = v; if (v > v1) v1 = v; }
    const w = u1 - u0 + 1, h = v1 - v0 + 1; if (h < 5) continue;
    const grow = w * h * 1.6 / (2 * (w + h)); // the finder marks the core of each line, so widen it back to full letters
    boxes.push({ mx: mx + (u0 + u1) / 2 * cs - (v0 + v1) / 2 * sn, my: my + (u0 + u1) / 2 * sn + (v0 + v1) / 2 * cs, w: w + 2 * grow, h: h + 2 * grow, t });
  }
  boxes.sort((p, q) => q.h * Math.min(q.w, 6 * q.h) - p.h * Math.min(p.w, 6 * p.h)); const out = [], k = c.s / side;
  for (const o of boxes.slice(0, most)) {
    const H = 48, W = Math.max(48, Math.min(480, Math.round(H * o.w / o.h / 8) * 8)); b.width = W; b.height = H; bx.imageSmoothingQuality = 'high';
    // Cut from the original frame, not the shrunken copy, so small print keeps its detail.
    bx.setTransform(W / (o.w * k), 0, 0, H / (o.h * k), W / 2, H / 2); bx.rotate(-o.t); bx.translate(-(c.x + o.mx * k), -(c.y + o.my * k)); bx.drawImage(src, 0, 0); bx.setTransform(1, 0, 0, 1, 0, 0);
    const r = Object.values(await read.run({ x: tensor(bx, W, H, [.5, .5, .5], [.5, .5, .5]) }))[0], [, T, C] = r.dims, d = r.data; let text = '', was = 0, sure = 0, cnt = 0;
    for (let s = 0; s < T; s++) { let best = 0, v = d[s * C]; for (const i of ids) if (d[s * C + i] > v) { v = d[s * C + i]; best = i; } if (best && best !== was) { text += chars[best]; sure += v; cnt++; } was = best; }
    if (cnt > 1 && sure / cnt > .55) out.push({ text: text.trim(), size: o.h / side, y: o.my / side, sure: sure / cnt });
  }
  return out.sort((p, q) => p.y - q.y);
}
