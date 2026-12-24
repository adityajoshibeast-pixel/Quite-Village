/**
 * PNG decode + pixel analysis helpers (pure Node, pngjs).
 */
import fs from 'node:fs';
import { PNG } from 'pngjs';

/** @param {string} dataURL @returns {Buffer} */
export function dataUrlToBuffer(dataURL) {
  return Buffer.from(dataURL.slice(dataURL.indexOf(',') + 1), 'base64');
}

/** @param {Buffer} buffer @returns {{width:number,height:number,data:Buffer}} */
export function decodePng(buffer) {
  return PNG.sync.read(buffer);
}

/** @param {{width:number,height:number,data:Uint8Array}} img @returns {Buffer} */
export function encodePng(img) {
  const png = new PNG({ width: img.width, height: img.height });
  png.data = Buffer.from(img.data.buffer, img.data.byteOffset, img.data.byteLength);
  return PNG.sync.write(png);
}

/** @param {string} dataURL @param {string} file @returns {{width:number,height:number,data:Buffer}} */
export function saveDataUrl(dataURL, file) {
  const buf = dataUrlToBuffer(dataURL);
  fs.writeFileSync(file, buf);
  return decodePng(buf);
}

/** Display luminance 0..255 of a pixel (Rec.709 weights on the encoded values). */
export function lum(img, x, y) {
  const xi = Math.min(Math.max(Math.round(x), 0), img.width - 1);
  const yi = Math.min(Math.max(Math.round(y), 0), img.height - 1);
  const i = (yi * img.width + xi) * 4;
  return 0.2126 * img.data[i] + 0.7152 * img.data[i + 1] + 0.0722 * img.data[i + 2];
}

/** Bilinear display luminance at a fractional position. */
export function lumBilinear(img, x, y) {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  return (
    lum(img, x0, y0) * (1 - fx) * (1 - fy) + lum(img, x0 + 1, y0) * fx * (1 - fy) + lum(img, x0, y0 + 1) * (1 - fx) * fy + lum(img, x0 + 1, y0 + 1) * fx * fy
  );
}

function srgbToLinear(v) {
  const c = v / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

/**
 * Statistics of an image region.
 * @param {{width:number,height:number,data:Uint8Array}} img
 * @param {{x:number,y:number,w:number,h:number}} [rect]
 */
export function stats(img, rect) {
  const r = rect || { x: 0, y: 0, w: img.width, h: img.height };
  const x0 = Math.max(0, Math.floor(r.x));
  const y0 = Math.max(0, Math.floor(r.y));
  const x1 = Math.min(img.width, Math.ceil(r.x + r.w));
  const y1 = Math.min(img.height, Math.ceil(r.y + r.h));
  let n = 0;
  let sr = 0;
  let sg = 0;
  let sb = 0;
  let sl = 0;
  let slin = 0;
  let black = 0;
  let white = 0;
  let magenta = 0;
  let sl2 = 0;
  const hist = new Map();
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const i = (y * img.width + x) * 4;
      const R = img.data[i];
      const G = img.data[i + 1];
      const B = img.data[i + 2];
      const L = 0.2126 * R + 0.7152 * G + 0.0722 * B;
      sr += R;
      sg += G;
      sb += B;
      sl += L;
      sl2 += L * L;
      slin += 0.2126 * srgbToLinear(R) + 0.7152 * srgbToLinear(G) + 0.0722 * srgbToLinear(B);
      if (R <= 2 && G <= 2 && B <= 2) black++;
      if (R >= 253 && G >= 253 && B >= 253) white++;
      if (R > 200 && B > 200 && G < 90) magenta++;
      const key = ((R >> 3) << 10) | ((G >> 3) << 5) | (B >> 3);
      hist.set(key, (hist.get(key) || 0) + 1);
      n++;
    }
  }
  let dominant = 0;
  for (const c of hist.values()) if (c > dominant) dominant = c;
  const meanLum = sl / n;
  return {
    pixels: n,
    meanR: sr / n,
    meanG: sg / n,
    meanB: sb / n,
    meanLum,
    stdLum: Math.sqrt(Math.max(sl2 / n - meanLum * meanLum, 0)),
    meanLinearLum: slin / n,
    blackFrac: black / n,
    whiteFrac: white / n,
    magentaFrac: magenta / n,
    dominantFrac: dominant / n,
    distinctColors: hist.size
  };
}

/** Rectangle of half-size `half` around a pixel centre. */
export function patchRect(center, half) {
  return { x: center[0] - half, y: center[1] - half, w: half * 2 + 1, h: half * 2 + 1 };
}

/**
 * Nearest-neighbour crop + integer upscale (for zoomed comparison images).
 * @returns {{width:number,height:number,data:Uint8Array}}
 */
export function cropZoom(img, x, y, w, h, zoom) {
  const out = { width: w * zoom, height: h * zoom, data: new Uint8Array(w * zoom * h * zoom * 4) };
  for (let oy = 0; oy < out.height; oy++) {
    const sy = Math.min(Math.max(y + Math.floor(oy / zoom), 0), img.height - 1);
    for (let ox = 0; ox < out.width; ox++) {
      const sx = Math.min(Math.max(x + Math.floor(ox / zoom), 0), img.width - 1);
      const si = (sy * img.width + sx) * 4;
      const oi = (oy * out.width + ox) * 4;
      out.data[oi] = img.data[si];
      out.data[oi + 1] = img.data[si + 1];
      out.data[oi + 2] = img.data[si + 2];
      out.data[oi + 3] = 255;
    }
  }
  return out;
}

/**
 * Place images next to each other with a thin separator.
 * @param {Array<{width:number,height:number,data:Uint8Array}>} images same height
 */
export function sideBySide(images, gap = 6) {
  const h = Math.max(...images.map((i) => i.height));
  const w = images.reduce((s, i) => s + i.width, 0) + gap * (images.length - 1);
  const out = { width: w, height: h, data: new Uint8Array(w * h * 4).fill(255) };
  let ox = 0;
  for (const img of images) {
    for (let y = 0; y < img.height; y++) {
      const src = img.data.subarray(y * img.width * 4, (y + 1) * img.width * 4);
      out.data.set(src, (y * w + ox) * 4);
    }
    ox += img.width + gap;
  }
  return out;
}

/** Mean absolute per-channel difference between two same-size images (optionally in a rect). */
export function meanAbsDiff(a, b, rect) {
  const r = rect || { x: 0, y: 0, w: a.width, h: a.height };
  const x0 = Math.max(0, Math.floor(r.x));
  const y0 = Math.max(0, Math.floor(r.y));
  const x1 = Math.min(a.width, Math.ceil(r.x + r.w));
  const y1 = Math.min(a.height, Math.ceil(r.y + r.h));
  let s = 0;
  let n = 0;
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const i = (y * a.width + x) * 4;
      s += Math.abs(a.data[i] - b.data[i]) + Math.abs(a.data[i + 1] - b.data[i + 1]) + Math.abs(a.data[i + 2] - b.data[i + 2]);
      n += 3;
    }
  }
  return s / Math.max(n, 1);
}

/**
 * Stack images vertically (left aligned) with a thin separator.
 * @param {Array<{width:number,height:number,data:Uint8Array}>} images
 */
export function stackVertical(images, gap = 6) {
  const w = Math.max(...images.map((i) => i.width));
  const h = images.reduce((s, i) => s + i.height, 0) + gap * (images.length - 1);
  const out = { width: w, height: h, data: new Uint8Array(w * h * 4).fill(255) };
  let oy = 0;
  for (const img of images) {
    for (let y = 0; y < img.height; y++) {
      out.data.set(img.data.subarray(y * img.width * 4, (y + 1) * img.width * 4), ((oy + y) * w) * 4);
    }
    oy += img.height + gap;
  }
  return out;
}

/**
 * Bilinear downscale by an integer factor (box filter) — used for contact sheets.
 * @param {{width:number,height:number,data:Uint8Array}} img @param {number} factor
 */
export function downscale(img, factor) {
  const w = Math.floor(img.width / factor);
  const h = Math.floor(img.height / factor);
  const out = { width: w, height: h, data: new Uint8Array(w * h * 4) };
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      for (let dy = 0; dy < factor; dy++) {
        for (let dx = 0; dx < factor; dx++) {
          const i = ((y * factor + dy) * img.width + x * factor + dx) * 4;
          r += img.data[i];
          g += img.data[i + 1];
          b += img.data[i + 2];
        }
      }
      const n = factor * factor;
      const o = (y * w + x) * 4;
      out.data[o] = r / n;
      out.data[o + 1] = g / n;
      out.data[o + 2] = b / n;
      out.data[o + 3] = 255;
    }
  }
  return out;
}

/**
 * High-frequency noise metric: mean absolute difference between each pixel's luminance and the
 * average of its four neighbours (0..255 scale). Shadow acne and stripes raise it sharply.
 * @param {{width:number,height:number,data:Uint8Array}} img
 * @param {{x:number,y:number,w:number,h:number}} rect
 */
export function highFrequency(img, rect) {
  const x0 = Math.max(1, Math.floor(rect.x));
  const y0 = Math.max(1, Math.floor(rect.y));
  const x1 = Math.min(img.width - 1, Math.ceil(rect.x + rect.w));
  const y1 = Math.min(img.height - 1, Math.ceil(rect.y + rect.h));
  let s = 0;
  let n = 0;
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const c = lum(img, x, y);
      const nb = (lum(img, x - 1, y) + lum(img, x + 1, y) + lum(img, x, y - 1) + lum(img, x, y + 1)) / 4;
      s += Math.abs(c - nb);
      n++;
    }
  }
  return n ? s / n : 0;
}
