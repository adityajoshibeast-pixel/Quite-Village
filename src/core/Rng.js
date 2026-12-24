/**
 * Rng.js — deterministic random numbers and tileable noise used by world generation,
 * procedural textures and gameplay. (Added file; see DECISIONS.md.)
 */

/**
 * Create a seeded PRNG (mulberry32).
 * @param {number} seed integer seed
 * @returns {() => number} function returning floats in [0,1)
 */
export function makeRng(seed) {
  let a = seed >>> 0;
  return function rng() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Small helper bundle around a seeded PRNG.
 */
export class Random {
  /** @param {number} seed integer seed */
  constructor(seed) {
    this.next = makeRng(seed);
  }

  /** @param {number} a min @param {number} b max @returns {number} float in [a,b) */
  range(a, b) {
    return a + (b - a) * this.next();
  }

  /** @param {number} a min @param {number} b max (inclusive) @returns {number} integer */
  int(a, b) {
    return Math.floor(this.range(a, b + 1));
  }

  /** @param {Array} arr @returns {*} random element */
  pick(arr) {
    return arr[Math.floor(this.next() * arr.length) % arr.length];
  }

  /** @param {number} p probability @returns {boolean} */
  chance(p) {
    return this.next() < p;
  }

  /** @returns {number} approximately normal value in [-1,1] */
  gauss() {
    return (this.next() + this.next() + this.next() + this.next() - 2) / 2;
  }
}

/**
 * Integer lattice hash to [0,1).
 * @param {number} x @param {number} y @param {number} seed @returns {number}
 */
export function hash2(x, y, seed = 0) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(seed | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/**
 * Tileable 2D value noise.
 * @param {number} x @param {number} y sample position in lattice units
 * @param {number} period lattice period (integer) for tiling along x
 * @param {number} seed
 * @param {number} [periodY] lattice period along y (defaults to period)
 * @returns {number} value in [0,1]
 */
export function valueNoise(x, y, period, seed = 0, periodY = period) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const x0 = ((xi % period) + period) % period;
  const y0 = ((yi % periodY) + periodY) % periodY;
  const x1 = (x0 + 1) % period;
  const y1 = (y0 + 1) % periodY;
  const a = hash2(x0, y0, seed);
  const b = hash2(x1, y0, seed);
  const c = hash2(x0, y1, seed);
  const d = hash2(x1, y1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

/**
 * Tileable fractal noise (fBm) built from value noise.
 * @param {number} u @param {number} v position in [0,1) texture space
 * @param {number} baseFreq lattice cells across the tile at octave 0
 * @param {number} octaves
 * @param {number} seed
 * @param {number} [gain] amplitude falloff per octave
 * @returns {number} value in [0,1]
 */
export function fbm(u, v, baseFreq, octaves, seed = 0, gain = 0.5) {
  let amp = 1;
  let sum = 0;
  let norm = 0;
  let f = baseFreq;
  for (let o = 0; o < octaves; o++) {
    sum += amp * valueNoise(u * f, v * f, f, seed + o * 17);
    norm += amp;
    amp *= gain;
    f *= 2;
  }
  return sum / norm;
}

/**
 * Non-tiling world-space fBm (used for terrain and placement masks).
 * @param {number} x @param {number} z world position
 * @param {number} scale metres per lattice cell
 * @param {number} octaves
 * @param {number} seed
 * @returns {number} value in [0,1]
 */
export function worldNoise(x, z, scale, octaves = 3, seed = 0) {
  let amp = 1;
  let sum = 0;
  let norm = 0;
  let f = 1 / scale;
  for (let o = 0; o < octaves; o++) {
    sum += amp * valueNoise(x * f + 1000, z * f + 1000, 1 << 20, seed + o * 31);
    norm += amp;
    amp *= 0.5;
    f *= 2;
  }
  return sum / norm;
}

/** @param {number} a @param {number} b @param {number} t @returns {number} */
export function lerp(a, b, t) {
  return a + (b - a) * t;
}

/** @param {number} x @param {number} lo @param {number} hi @returns {number} */
export function clamp(x, lo, hi) {
  return x < lo ? lo : x > hi ? hi : x;
}

/** @param {number} e0 @param {number} e1 @param {number} x @returns {number} */
export function smoothstep(e0, e1, x) {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Frame-rate independent exponential approach.
 * @param {number} current @param {number} target @param {number} rate 1/s @param {number} dt seconds
 * @returns {number}
 */
export function damp(current, target, rate, dt) {
  return target + (current - target) * Math.exp(-rate * dt);
}
