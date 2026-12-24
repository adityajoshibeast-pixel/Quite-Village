/**
 * TextureFactory.js — procedural PBR texture generation (albedo + normal + ORM) on canvases.
 * Used as the always-available fallback when no CC0 texture files are present
 * (see README "asset swap-in"). (Added file; see DECISIONS.md.)
 */
import { CanvasTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RepeatWrapping, SRGBColorSpace } from 'three';
import { clamp, fbm, hash2, makeRng, smoothstep, valueNoise } from '../core/Rng.js';

/**
 * @typedef {object} GenContext
 * @property {number} size
 * @property {Float32Array} col rgb triples, sRGB 0..1
 * @property {Float32Array} h height 0..1 (drives the normal map)
 * @property {Float32Array} rough roughness 0..1
 * @property {Float32Array} metal metalness 0..1
 * @property {Float32Array|null} alpha optional alpha 0..1
 * @property {number} normalStrength
 * @property {number} seed
 */

/** Iterate every pixel of a generator context. */
function eachPixel(ctx, fn) {
  const n = ctx.size;
  for (let y = 0; y < n; y++) {
    const v = y / n;
    for (let x = 0; x < n; x++) fn(x / n, v, y * n + x, x, y);
  }
}

function setCol(ctx, i, r, g, b) {
  ctx.col[i * 3] = r;
  ctx.col[i * 3 + 1] = g;
  ctx.col[i * 3 + 2] = b;
}

/** Tileable cellular noise: returns [F1 distance, cell id hash]. */
function worley(u, v, cells, seed, out) {
  const x = u * cells;
  const y = v * cells;
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  let best = 9;
  let id = 0;
  for (let oy = -1; oy <= 1; oy++) {
    for (let ox = -1; ox <= 1; ox++) {
      const cx = xi + ox;
      const cy = yi + oy;
      const wx = ((cx % cells) + cells) % cells;
      const wy = ((cy % cells) + cells) % cells;
      const px = cx + 0.15 + 0.7 * hash2(wx, wy, seed);
      const py = cy + 0.15 + 0.7 * hash2(wx, wy, seed + 7);
      const d = (px - x) * (px - x) + (py - y) * (py - y);
      if (d < best) {
        best = d;
        id = hash2(wx, wy, seed + 13);
      }
    }
  }
  out[0] = Math.sqrt(best);
  out[1] = id;
  return out;
}

const _w = [0, 0];

/** Generators keyed by texture name. Each fills a GenContext. */
const GENERATORS = {
  asphalt(ctx) {
    const s = ctx.seed;
    ctx.normalStrength = 1.6;
    eachPixel(ctx, (u, v, i, x, y) => {
      const n1 = fbm(u, v, 4, 4, s);
      const n2 = fbm(u, v, 48, 2, s + 5);
      const sp = hash2(x, y, s + 9);
      const stone = sp > 0.93 ? (sp - 0.93) / 0.07 : 0;
      const c = 0.21 + 0.08 * (n1 - 0.5) + 0.05 * (n2 - 0.5) + stone * 0.15;
      setCol(ctx, i, c, c, c * 1.04);
      ctx.h[i] = 0.5 * n2 + 0.35 * stone + 0.15 * n1;
      ctx.rough[i] = 0.88 - 0.22 * smoothstep(0.52, 0.72, n1);
    });
  },

  concrete(ctx) {
    const s = ctx.seed;
    ctx.normalStrength = 1.2;
    eachPixel(ctx, (u, v, i, x, y) => {
      const n1 = fbm(u, v, 4, 5, s);
      const n2 = fbm(u, v, 40, 2, s + 3);
      const streak = valueNoise(u * 24, v * 3, 24, s + 8, 3);
      const pore = hash2(x, y, s + 4) > 0.988 ? 1 : 0;
      const seamU = Math.min(u, 1 - u) * ctx.size < 1.5 ? 1 : 0;
      const seamV = Math.min(Math.abs(v - 0.5), Math.min(v, 1 - v)) * ctx.size < 1.5 ? 1 : 0;
      const seam = Math.max(seamU, seamV);
      let c = 0.6 + 0.12 * (n1 - 0.5) + 0.05 * (n2 - 0.5) - 0.05 * smoothstep(0.55, 0.9, streak) - pore * 0.16 - seam * 0.12;
      c = clamp(c, 0, 1);
      setCol(ctx, i, c * 1.01, c, c * 0.97);
      ctx.h[i] = clamp(0.55 * n2 + 0.3 * n1 + 0.15 - pore * 0.5 - seam * 0.45, 0, 1);
      ctx.rough[i] = 0.82 + 0.1 * (n2 - 0.5);
    });
  },

  plaster(ctx) {
    const s = ctx.seed;
    ctx.normalStrength = 0.9;
    eachPixel(ctx, (u, v, i, x, y) => {
      const n1 = fbm(u, v, 5, 5, s);
      const n2 = fbm(u, v, 28, 3, s + 2);
      const g = hash2(x, y, s + 6) - 0.5;
      const c = 0.86 + 0.07 * (n1 - 0.5) + 0.035 * (n2 - 0.5) + g * 0.02;
      setCol(ctx, i, c, c * 0.992, c * 0.972);
      ctx.h[i] = 0.6 * n2 + 0.4 * n1;
      ctx.rough[i] = 0.9;
    });
  },

  wood(ctx) {
    const s = ctx.seed;
    const planks = 6;
    ctx.normalStrength = 1.5;
    eachPixel(ctx, (u, v, i) => {
      const pu = u * planks;
      const pi = Math.floor(pu);
      const fu = pu - pi;
      const tone = hash2(pi, 3, s);
      const g1 = valueNoise(pu * 20, v * 2 + tone * 9, planks * 20, s + pi, 2);
      const g2 = valueNoise(pu * 64, v * 5 + tone * 5, planks * 64, s + 31 + pi, 5);
      const grain = 0.62 * g1 + 0.38 * g2;
      const gap = fu < 0.025 || fu > 0.975 ? 1 : 0;
      const k = (0.86 + 0.26 * tone) * (gap ? 0.4 : 1);
      setCol(ctx, i, (0.5 + 0.24 * grain) * k, (0.36 + 0.2 * grain) * k, (0.23 + 0.14 * grain) * k);
      ctx.h[i] = gap ? 0 : 0.45 + 0.5 * grain;
      ctx.rough[i] = 0.8 - 0.12 * grain;
    });
  },

  roofTile(ctx) {
    const s = ctx.seed;
    const cols = 8;
    const rows = 6;
    ctx.normalStrength = 3.2;
    eachPixel(ctx, (u, v, i) => {
      const tu = u * cols - Math.floor(u * cols);
      const tv = v * rows - Math.floor(v * rows);
      const tile = hash2(Math.floor(u * cols), Math.floor(v * rows), s);
      const ridge = Math.exp(-(((tu - 0.22) / 0.15) ** 2));
      const valley = Math.exp(-(((tu - 0.68) / 0.24) ** 2));
      const hx = 0.45 + 0.55 * ridge - 0.3 * valley;
      const hy = 1 - tv;
      const fine = fbm(u, v, 40, 2, s + 4);
      const lichen = smoothstep(0.62, 0.8, fbm(u, v, 3, 3, s + 11));
      const under = 1 - 0.4 * smoothstep(0.82, 1.0, tv);
      const shade = (0.88 + 0.22 * tile) * under * (0.86 + 0.14 * hx) + 0.05 * (fine - 0.5);
      let r = 0.3 * shade;
      let g = 0.335 * shade;
      let b = 0.38 * shade;
      r += (0.4 - r) * lichen * 0.28;
      g += (0.43 - g) * lichen * 0.28;
      b += (0.36 - b) * lichen * 0.28;
      setCol(ctx, i, r, g, b);
      ctx.h[i] = clamp(0.55 * hx + 0.45 * hy * (0.82 + 0.18 * tile), 0, 1);
      ctx.rough[i] = clamp(0.56 - 0.16 * ridge + 0.1 * (fine - 0.5) + 0.2 * lichen, 0.2, 1);
    });
  },

  grass(ctx) {
    const s = ctx.seed;
    ctx.normalStrength = 1.4;
    eachPixel(ctx, (u, v, i) => {
      const n1 = fbm(u, v, 3, 4, s);
      const n2 = fbm(u, v, 22, 3, s + 3);
      const st = valueNoise(u * 96, v * 30, 96, s + 6, 30);
      const dry = smoothstep(0.58, 0.78, fbm(u, v, 5, 2, s + 9));
      const t = clamp(n1 * 0.6 + n2 * 0.4 + (st - 0.5) * 0.25, 0, 1);
      let r = 0.2 + 0.16 * t;
      let g = 0.3 + 0.17 * t;
      let b = 0.1 + 0.07 * t;
      r += (0.44 - r) * dry * 0.3;
      g += (0.41 - g) * dry * 0.3;
      b += (0.21 - b) * dry * 0.3;
      setCol(ctx, i, r, g, b);
      ctx.h[i] = 0.7 * n2 + 0.3 * st;
      ctx.rough[i] = 0.93;
    });
  },

  moss(ctx) {
    const s = ctx.seed;
    ctx.normalStrength = 2.0;
    eachPixel(ctx, (u, v, i) => {
      const n = fbm(u, v, 14, 4, s);
      const lump = 1 - Math.abs(2 * n - 1);
      const big = fbm(u, v, 3, 2, s + 5);
      const t = clamp(lump * 0.7 + big * 0.3, 0, 1);
      setCol(ctx, i, 0.15 + 0.16 * t, 0.26 + 0.16 * t, 0.07 + 0.06 * t);
      ctx.h[i] = lump;
      ctx.rough[i] = 0.96;
    });
  },

  gravel(ctx) {
    const s = ctx.seed;
    ctx.normalStrength = 2.6;
    eachPixel(ctx, (u, v, i) => {
      worley(u, v, 30, s, _w);
      const f = _w[0];
      const id = _w[1];
      const edge = 1 - smoothstep(0.3, 0.52, f);
      const tone = 0.42 + 0.34 * id;
      const warm = hash2(Math.floor(id * 97), 1, s) * 0.06;
      const c = tone * (0.45 + 0.55 * edge);
      setCol(ctx, i, c + warm, c + warm * 0.6, c);
      ctx.h[i] = clamp(1 - f * 1.8, 0, 1);
      ctx.rough[i] = 0.9;
    });
  },

  dirt(ctx) {
    const s = ctx.seed;
    ctx.normalStrength = 1.3;
    eachPixel(ctx, (u, v, i, x, y) => {
      const n1 = fbm(u, v, 4, 4, s);
      const n2 = fbm(u, v, 36, 2, s + 2);
      const peb = hash2(x, y, s + 5) > 0.975 ? 1 : 0;
      const t = n1 * 0.65 + n2 * 0.35;
      setCol(ctx, i, 0.5 + 0.16 * t + peb * 0.1, 0.43 + 0.14 * t + peb * 0.1, 0.32 + 0.11 * t + peb * 0.1);
      ctx.h[i] = 0.6 * n2 + 0.2 * n1 + peb * 0.2;
      ctx.rough[i] = 0.92;
    });
  },

  stone(ctx) {
    const s = ctx.seed;
    ctx.normalStrength = 1.5;
    eachPixel(ctx, (u, v, i, x, y) => {
      const n1 = fbm(u, v, 5, 4, s);
      const n2 = fbm(u, v, 30, 3, s + 3);
      const sp = hash2(x, y, s + 8) - 0.5;
      const mossy = smoothstep(0.6, 0.82, fbm(u, v, 4, 3, s + 12));
      let c = 0.5 + 0.12 * (n1 - 0.5) + 0.08 * (n2 - 0.5) + sp * 0.07;
      let r = c;
      let g = c;
      let b = c * 0.97;
      r += (0.3 - r) * mossy * 0.3;
      g += (0.38 - g) * mossy * 0.3;
      b += (0.2 - b) * mossy * 0.3;
      setCol(ctx, i, r, g, b);
      ctx.h[i] = 0.6 * n2 + 0.4 * n1;
      ctx.rough[i] = 0.86;
    });
  },

  ishigaki(ctx) {
    const s = ctx.seed;
    ctx.normalStrength = 3.0;
    eachPixel(ctx, (u, v, i) => {
      worley(u, v, 5, s, _w);
      const f = _w[0];
      const id = _w[1];
      const fine = fbm(u, v, 32, 3, s + 4);
      const body = 1 - smoothstep(0.36, 0.5, f);
      const tone = (0.4 + 0.2 * id) * (0.5 + 0.5 * body) + 0.07 * (fine - 0.5);
      const mossy = (1 - body) * 0.5;
      setCol(ctx, i, tone * (1 - mossy * 0.3), tone * (1 + mossy * 0.08), tone * (0.96 - mossy * 0.35));
      ctx.h[i] = clamp(body * (0.75 + 0.25 * fine), 0, 1);
      ctx.rough[i] = 0.88;
    });
  },

  metal(ctx) {
    const s = ctx.seed;
    ctx.normalStrength = 1.0;
    eachPixel(ctx, (u, v, i) => {
      const n1 = fbm(u, v, 6, 4, s);
      const n2 = fbm(u, v, 40, 2, s + 6);
      const rust = smoothstep(0.58, 0.72, n1 + (n2 - 0.5) * 0.3);
      const p = 0.82 + 0.06 * (n2 - 0.5);
      setCol(ctx, i, p + (0.46 - p) * rust, p + (0.25 - p) * rust, p + (0.13 - p) * rust);
      ctx.h[i] = 0.5 + 0.3 * rust * n2;
      ctx.rough[i] = 0.42 + 0.48 * rust;
      ctx.metal[i] = 0.55 * (1 - rust);
    });
  },

  paper(ctx) {
    const s = ctx.seed;
    ctx.normalStrength = 0.5;
    eachPixel(ctx, (u, v, i, x, y) => {
      const n1 = fbm(u, v, 6, 3, s);
      const fib = valueNoise(u * 90, v * 12, 90, s + 3, 12);
      const g = hash2(x, y, s + 1) - 0.5;
      const c = 0.9 + 0.04 * (n1 - 0.5) + 0.03 * (fib - 0.5) + g * 0.012;
      setCol(ctx, i, c, c * 0.975, c * 0.92);
      ctx.h[i] = 0.5 + 0.4 * (fib - 0.5);
      ctx.rough[i] = 0.95;
    });
  },

  fabric(ctx) {
    const s = ctx.seed;
    ctx.normalStrength = 1.2;
    const n = ctx.size;
    eachPixel(ctx, (u, v, i, x, y) => {
      const wx = Math.sin((x / n) * Math.PI * 2 * 96);
      const wy = Math.sin((y / n) * Math.PI * 2 * 96);
      const weave = 0.5 + 0.25 * wx * wy + 0.12 * (wx + wy);
      const n1 = fbm(u, v, 5, 3, s);
      const c = 0.82 + 0.12 * (weave - 0.5) + 0.08 * (n1 - 0.5);
      setCol(ctx, i, c, c, c);
      ctx.h[i] = weave;
      ctx.rough[i] = 0.92;
    });
  },

  bark(ctx) {
    const s = ctx.seed;
    ctx.normalStrength = 2.2;
    eachPixel(ctx, (u, v, i) => {
      const band = valueNoise(u * 5, v * 46, 5, s, 46);
      const n2 = fbm(u, v, 18, 3, s + 4);
      const len = smoothstep(0.62, 0.8, band);
      const c = 0.2 + 0.1 * (n2 - 0.5);
      setCol(ctx, i, c * 1.18 + len * 0.16, c * 0.95 + len * 0.13, c * 0.86 + len * 0.1);
      ctx.h[i] = 0.45 + 0.35 * len + 0.2 * n2;
      ctx.rough[i] = 0.86;
    });
  },

  waterNormal(ctx) {
    const s = ctx.seed;
    ctx.normalStrength = 2.4;
    eachPixel(ctx, (u, v, i) => {
      const n = 0.6 * fbm(u, v, 6, 4, s) + 0.4 * fbm(u, v, 17, 3, s + 9);
      setCol(ctx, i, 0.5, 0.5, 0.5);
      ctx.h[i] = n;
      ctx.rough[i] = 0.1;
    });
  }
};

/** Draw a five-petal blossom. */
function drawBlossom(g, x, y, r, rot, rng) {
  const tint = rng();
  const light = 244 + Math.floor(tint * 10);
  g.save();
  g.translate(x, y);
  g.rotate(rot);
  for (let p = 0; p < 5; p++) {
    g.rotate((Math.PI * 2) / 5);
    g.fillStyle = `rgb(${light},${Math.floor(206 + tint * 34)},${Math.floor(218 + tint * 26)})`;
    g.beginPath();
    g.ellipse(0, -r * 0.55, r * 0.36, r * 0.55, 0, 0, Math.PI * 2);
    g.fill();
  }
  g.fillStyle = 'rgb(214,120,150)';
  g.beginPath();
  g.arc(0, 0, r * 0.16, 0, Math.PI * 2);
  g.fill();
  g.restore();
}

/** Canvas-drawn alpha cards (foliage). Each returns a canvas with premultiplied-safe colour. */
const CARD_GENERATORS = {
  blossomCard(canvas, seed) {
    const n = canvas.width;
    const g = canvas.getContext('2d');
    const rng = makeRng(seed);
    // fill with the mean petal colour at zero alpha so mip-mapped edges do not darken
    g.fillStyle = 'rgba(248,222,230,0)';
    g.clearRect(0, 0, n, n);
    g.strokeStyle = 'rgb(84,58,50)';
    g.lineCap = 'round';
    for (let t = 0; t < 5; t++) {
      g.lineWidth = n * (0.012 + rng() * 0.01);
      g.beginPath();
      const x0 = n * (0.35 + rng() * 0.3);
      const y0 = n * (0.4 + rng() * 0.25);
      g.moveTo(x0, y0);
      g.quadraticCurveTo(n * rng(), n * rng(), n * (0.12 + rng() * 0.76), n * (0.12 + rng() * 0.76));
      g.stroke();
    }
    for (let i = 0; i < 130; i++) {
      const a = rng() * Math.PI * 2;
      const rr = Math.sqrt(rng()) * n * 0.43;
      const x = n / 2 + Math.cos(a) * rr;
      const y = n / 2 + Math.sin(a) * rr * 0.92;
      drawBlossom(g, x, y, n * (0.034 + rng() * 0.03), rng() * 6.28, rng);
    }
  },

  leafCard(canvas, seed) {
    const n = canvas.width;
    const g = canvas.getContext('2d');
    const rng = makeRng(seed);
    g.clearRect(0, 0, n, n);
    g.strokeStyle = 'rgb(70,62,44)';
    g.lineCap = 'round';
    for (let t = 0; t < 4; t++) {
      g.lineWidth = n * 0.012;
      g.beginPath();
      g.moveTo(n * 0.5, n * 0.55);
      g.quadraticCurveTo(n * rng(), n * rng(), n * (0.15 + rng() * 0.7), n * (0.15 + rng() * 0.7));
      g.stroke();
    }
    for (let i = 0; i < 150; i++) {
      const a = rng() * Math.PI * 2;
      const rr = Math.sqrt(rng()) * n * 0.44;
      const x = n / 2 + Math.cos(a) * rr;
      const y = n / 2 + Math.sin(a) * rr * 0.94;
      const t = rng();
      g.save();
      g.translate(x, y);
      g.rotate(rng() * 6.28);
      g.fillStyle = `rgb(${Math.floor(58 + t * 60)},${Math.floor(104 + t * 62)},${Math.floor(40 + t * 34)})`;
      g.beginPath();
      g.ellipse(0, 0, n * (0.018 + rng() * 0.014), n * (0.045 + rng() * 0.03), 0, 0, Math.PI * 2);
      g.fill();
      g.restore();
    }
  },

  reedCard(canvas, seed) {
    const n = canvas.width;
    const g = canvas.getContext('2d');
    const rng = makeRng(seed);
    g.clearRect(0, 0, n, n);
    g.lineCap = 'round';
    for (let i = 0; i < 26; i++) {
      const x0 = n * (0.12 + rng() * 0.76);
      const lean = (rng() - 0.5) * n * 0.3;
      const top = n * (0.04 + rng() * 0.35);
      const t = rng();
      g.strokeStyle = `rgb(${Math.floor(98 + t * 70)},${Math.floor(128 + t * 50)},${Math.floor(58 + t * 30)})`;
      g.lineWidth = n * (0.008 + rng() * 0.012);
      g.beginPath();
      g.moveTo(x0, n);
      g.quadraticCurveTo(x0 + lean * 0.2, n * 0.5, x0 + lean, top);
      g.stroke();
      if (rng() > 0.6) {
        g.fillStyle = 'rgb(196,170,128)';
        g.beginPath();
        g.ellipse(x0 + lean, top, n * 0.012, n * 0.05, lean * 0.004, 0, Math.PI * 2);
        g.fill();
      }
    }
  }
};

/**
 * Generates and caches procedural textures.
 */
export class TextureFactory {
  /**
   * @param {number} [seed] base seed
   * @param {number} [size] default edge length in pixels
   */
  constructor(seed = 1, size = 512) {
    this.seed = seed;
    this.size = size;
    this.anisotropy = 4;
    /** @type {Map<string, {map: CanvasTexture, normalMap: CanvasTexture|null, ormMap: CanvasTexture|null}>} */
    this.cache = new Map();
    /** @type {CanvasTexture[]} */
    this.all = [];
  }

  /**
   * Names of every PBR generator (used by tests and the asset report).
   * @returns {string[]}
   */
  static names() {
    return [...Object.keys(GENERATORS), ...Object.keys(CARD_GENERATORS)];
  }

  /**
   * Get (and lazily generate) a tiling PBR texture set.
   * @param {string} name generator name
   * @param {number} [size] override resolution
   * @returns {{map: CanvasTexture, normalMap: CanvasTexture|null, ormMap: CanvasTexture|null}}
   */
  get(name, size) {
    const cached = this.cache.get(name);
    if (cached) return cached;
    let set;
    if (CARD_GENERATORS[name]) set = this._makeCard(name, size || this.size);
    else if (GENERATORS[name]) set = this._makePbr(name, size || this.size);
    else throw new Error(`TextureFactory: unknown texture "${name}"`);
    this.cache.set(name, set);
    return set;
  }

  /**
   * Create a texture from a canvas drawing callback (signs, decals, UI-in-world).
   * @param {string} name cache key
   * @param {number} w @param {number} h canvas size
   * @param {(g: CanvasRenderingContext2D, w: number, h: number) => void} draw
   * @param {{srgb?: boolean, repeat?: boolean}} [opts]
   * @returns {CanvasTexture}
   */
  canvas(name, w, h, draw, opts = {}) {
    const key = `canvas:${name}`;
    const cached = this.cache.get(key);
    if (cached) return cached.map;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    draw(canvas.getContext('2d'), w, h);
    const tex = this._texture(canvas, opts.srgb !== false, opts.repeat === true);
    tex.name = name;
    this.cache.set(key, { map: tex, normalMap: null, ormMap: null });
    return tex;
  }

  /** @param {number} n anisotropy level for all generated textures */
  setAnisotropy(n) {
    this.anisotropy = n;
    for (const t of this.all) {
      if (t.anisotropy !== n) {
        t.anisotropy = n;
        t.needsUpdate = true;
      }
    }
  }

  _texture(canvas, srgb, repeat = true) {
    const tex = new CanvasTexture(canvas);
    tex.colorSpace = srgb ? SRGBColorSpace : NoColorSpace;
    if (repeat) {
      tex.wrapS = RepeatWrapping;
      tex.wrapT = RepeatWrapping;
    }
    tex.minFilter = LinearMipmapLinearFilter;
    tex.magFilter = LinearFilter;
    tex.generateMipmaps = true;
    tex.anisotropy = this.anisotropy;
    this.all.push(tex);
    return tex;
  }

  _makeCard(name, size) {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    CARD_GENERATORS[name](canvas, this.seed + name.length * 101);
    // bleed colour into transparent texels so bilinear/mip filtering has no dark fringe
    const g = canvas.getContext('2d');
    const img = g.getImageData(0, 0, size, size);
    const d = img.data;
    let r = 0;
    let gg = 0;
    let b = 0;
    let n = 0;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] > 200) {
        r += d[i];
        gg += d[i + 1];
        b += d[i + 2];
        n++;
      }
    }
    if (n > 0) {
      r /= n;
      gg /= n;
      b /= n;
      for (let i = 0; i < d.length; i += 4) {
        const a = d[i + 3] / 255;
        if (a < 1) {
          d[i] = d[i] * a + r * (1 - a);
          d[i + 1] = d[i + 1] * a + gg * (1 - a);
          d[i + 2] = d[i + 2] * a + b * (1 - a);
        }
      }
      g.putImageData(img, 0, 0);
    }
    const tex = this._texture(canvas, true, false);
    tex.name = name;
    tex.premultiplyAlpha = false;
    return { map: tex, normalMap: null, ormMap: null };
  }

  _makePbr(name, size) {
    const n = size;
    /** @type {GenContext} */
    const ctx = {
      size: n,
      col: new Float32Array(n * n * 3),
      h: new Float32Array(n * n),
      rough: new Float32Array(n * n).fill(0.8),
      metal: new Float32Array(n * n),
      alpha: null,
      normalStrength: 1.5,
      seed: this.seed + name.length * 131 + name.charCodeAt(0) * 17
    };
    GENERATORS[name](ctx);

    const mk = () => {
      const c = document.createElement('canvas');
      c.width = n;
      c.height = n;
      return c;
    };
    const albedo = mk();
    const normal = mk();
    const orm = mk();
    const ga = albedo.getContext('2d');
    const gn = normal.getContext('2d');
    const go = orm.getContext('2d');
    const ia = ga.createImageData(n, n);
    const inn = gn.createImageData(n, n);
    const io = go.createImageData(n, n);
    const h = ctx.h;
    const strength = ctx.normalStrength * (n / 512);
    for (let y = 0; y < n; y++) {
      const ym = ((y - 1 + n) % n) * n;
      const yp = ((y + 1) % n) * n;
      for (let x = 0; x < n; x++) {
        const i = y * n + x;
        const xm = (x - 1 + n) % n;
        const xp = (x + 1) % n;
        const o = i * 4;
        ia.data[o] = ctx.col[i * 3] * 255;
        ia.data[o + 1] = ctx.col[i * 3 + 1] * 255;
        ia.data[o + 2] = ctx.col[i * 3 + 2] * 255;
        ia.data[o + 3] = 255;
        const dx = (h[y * n + xm] - h[y * n + xp]) * strength;
        const dy = (h[ym + x] - h[yp + x]) * strength;
        const inv = 1 / Math.sqrt(dx * dx + dy * dy + 1);
        inn.data[o] = (dx * inv * 0.5 + 0.5) * 255;
        // canvas rows run top-down while texture v runs bottom-up: flip the green channel
        inn.data[o + 1] = (-dy * inv * 0.5 + 0.5) * 255;
        inn.data[o + 2] = (inv * 0.5 + 0.5) * 255;
        inn.data[o + 3] = 255;
        // cavity AO from the local height relative to its neighbourhood
        const cav = h[i] - 0.25 * (h[y * n + xm] + h[y * n + xp] + h[ym + x] + h[yp + x]);
        io.data[o] = clamp(0.9 + cav * 2.5 - (1 - h[i]) * 0.12, 0.45, 1) * 255;
        io.data[o + 1] = clamp(ctx.rough[i], 0.04, 1) * 255;
        io.data[o + 2] = clamp(ctx.metal[i], 0, 1) * 255;
        io.data[o + 3] = 255;
      }
    }
    ga.putImageData(ia, 0, 0);
    gn.putImageData(inn, 0, 0);
    go.putImageData(io, 0, 0);
    const map = this._texture(albedo, true);
    const normalMap = this._texture(normal, false);
    const ormMap = this._texture(orm, false);
    map.name = `${name}.albedo`;
    normalMap.name = `${name}.normal`;
    ormMap.name = `${name}.orm`;
    return { map, normalMap, ormMap };
  }

  /** Free all GPU textures. */
  dispose() {
    for (const t of this.all) t.dispose();
    this.all.length = 0;
    this.cache.clear();
  }
}
