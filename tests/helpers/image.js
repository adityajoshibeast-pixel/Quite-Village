// In-page pixel statistics on composed frames. All luminance values are display-referred, 0 to 1.
(() => {
  const L = (d, k) => (0.2126 * d[k] + 0.7152 * d[k + 1] + 0.0722 * d[k + 2]) / 255;
  window.IMG = {
    /** Mean, extremes, share of one colour, near-black, clipped and magenta pixels. */
    stats(im = __game.pixels()) { const d = im.data, n = im.width * im.height, bins = new Map(); let s = 0, r = 0, g = 0, b = 0, blk = 0, clip = 0, mag = 0; for (let i = 0; i < d.length; i += 4) { s += L(d, i); r += d[i]; g += d[i + 1]; b += d[i + 2]; if (d[i] < 3 && d[i + 1] < 3 && d[i + 2] < 3) blk++; if (d[i] > 253 && d[i + 1] > 253 && d[i + 2] > 253) clip++; if (d[i] > 200 && d[i + 2] > 200 && d[i + 1] < 60) mag++; const k = (d[i] >> 3) << 10 | (d[i + 1] >> 3) << 5 | d[i + 2] >> 3; bins.set(k, (bins.get(k) || 0) + 1); } let top = 0; for (const v of bins.values()) top = Math.max(top, v); return { mean: s / n, r: r / n, g: g / n, b: b / n, rb: r / Math.max(1, b), black: blk / n, clipped: clip / n, magenta: mag / n, dominant: top / n, colours: bins.size }; },
    region(x, y, w, h) { return IMG.stats(__game.pixels(Math.round(x), Math.round(y), Math.round(w), Math.round(h))); },
    /** Mean absolute difference of two frames taken by the callback before and after. */
    diff(a, b) { let s = 0; for (let i = 0; i < a.data.length; i += 4) s += Math.abs(L(a.data, i) - L(b.data, i)); return s / (a.data.length / 4); },
    lum: L,
    /** Project a global point to canvas pixels, null when behind the camera. */
    project(x, y, z) { const g = __game.game, v = new __game.THREE.Vector3(x - g.origin.x, y, z - g.origin.z).project(g.camera); return v.z > 1 || v.z < -1 && false ? null : { x: (v.x * 0.5 + 0.5) * g.canvas.width, y: (0.5 - v.y * 0.5) * g.canvas.height, z: v.z }; },
  };
})();
