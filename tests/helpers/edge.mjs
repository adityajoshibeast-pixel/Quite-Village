/**
 * Edge-softness analysis for T05 (and T18): measures how wide and how smooth the transition
 * across a known straight edge is, and how much "staircase" wobble the edge position has.
 */
import { lum } from './image.mjs';

function median(arr) {
  const s = [...arr].sort((p, q) => p - q);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** First index where the profile falls through `level` (linear interpolation). */
function fallingCross(v, level) {
  for (let i = 0; i < v.length - 1; i++) {
    if (v[i] >= level && v[i + 1] < level) return i + (v[i] - level) / (v[i] - v[i + 1]);
  }
  return null;
}

/** Least-squares line fit; returns residual variance. */
function residualVariance(xs, ys) {
  const n = xs.length;
  if (n < 3) return NaN;
  let sx = 0;
  let sy = 0;
  let sxx = 0;
  let sxy = 0;
  for (let i = 0; i < n; i++) {
    sx += xs[i];
    sy += ys[i];
    sxx += xs[i] * xs[i];
    sxy += xs[i] * ys[i];
  }
  const slope = (n * sxy - sx * sy) / (n * sxx - sx * sx);
  const icpt = (sy - slope * sx) / n;
  let s = 0;
  for (let i = 0; i < n; i++) {
    const r = ys[i] - (slope * xs[i] + icpt);
    s += r * r;
  }
  return s / n;
}

/** Read a strip of luminance across the edge at major-axis coordinate m. */
function readStrip(img, a, b, m, half) {
  const horizontalish = Math.abs(b[0] - a[0]) >= Math.abs(b[1] - a[1]);
  const [aM, am, bM, bm] = horizontalish ? [a[0], a[1], b[0], b[1]] : [a[1], a[0], b[1], b[0]];
  const c = Math.round(am + ((m - aM) / (bM - aM)) * (bm - am));
  const v = [];
  for (let k = -half; k <= half; k++) v.push(horizontalish ? lum(img, m, c + k) : lum(img, c + k, m));
  return { v, start: c - half };
}

/**
 * Analyse a straight light/dark edge between pixel points a and b.
 * @param {object} img decoded PNG
 * @param {number[]} a @param {number[]} b analytic end points in pixels
 * @param {{half?: number, minContrast?: number, samples?: number, from?: number, to?: number}} [opts]
 *   half: strip half-length in px (the two plateau levels are read at its ends);
 *   from/to: fraction of the a->b segment that is analysed
 */
export function analyseEdge(img, a, b, opts = {}) {
  const half = opts.half || 9;
  const minContrast = opts.minContrast || 40;
  const from = opts.from === undefined ? 0.1 : opts.from;
  const to = opts.to === undefined ? 0.9 : opts.to;
  const horizontalish = Math.abs(b[0] - a[0]) >= Math.abs(b[1] - a[1]);
  const aM = horizontalish ? a[0] : a[1];
  const bM = horizontalish ? b[0] : b[1];
  const m0 = Math.ceil(Math.min(aM + (bM - aM) * from, aM + (bM - aM) * to));
  const m1 = Math.floor(Math.max(aM + (bM - aM) * from, aM + (bM - aM) * to));
  const all = [];
  for (let m = m0; m <= m1; m++) {
    const { v, start } = readStrip(img, a, b, m, half);
    let reversed = false;
    const head = median(v.slice(0, 3));
    const tail = median(v.slice(-3));
    if (head < tail) {
      v.reverse();
      reversed = true;
    }
    const hi = Math.max(head, tail);
    const lo = Math.min(head, tail);
    const C = hi - lo;
    if (C < minContrast) {
      all.push({ m, valid: false, contrast: C });
      continue;
    }
    const p50 = fallingCross(v, (hi + lo) / 2);
    const p10 = fallingCross(v, hi - 0.1 * C);
    const p90 = fallingCross(v, lo + 0.1 * C);
    if (p50 === null || p10 === null || p90 === null) {
      all.push({ m, valid: false, contrast: C });
      continue;
    }
    // contiguous transition zone around the 50 % crossing
    const levels = new Set();
    let pixels = 0;
    for (let i = Math.floor(p50); i >= 0 && v[i] < hi - 0.05 * C; i--) {
      if (v[i] > lo + 0.05 * C) {
        levels.add(Math.round(v[i]));
        pixels++;
      }
    }
    for (let i = Math.floor(p50) + 1; i < v.length && v[i] > lo + 0.05 * C; i++) {
      if (v[i] < hi - 0.05 * C) {
        levels.add(Math.round(v[i]));
        pixels++;
      }
    }
    const pos = reversed ? start + (v.length - 1) - p50 : start + p50;
    all.push({ m, valid: true, contrast: C, hi, lo, width: p90 - p10, levels: levels.size, pixels, pos });
  }
  const valid = all.filter((s) => s.valid);
  const want = opts.samples || 24;
  const picked = [];
  for (let i = 0; i < want && valid.length > 0; i++) picked.push(valid[Math.min(valid.length - 1, Math.round((i / (want - 1)) * (valid.length - 1)))]);
  const widths = picked.map((s) => s.width);
  const levels = picked.map((s) => s.levels);
  return {
    strips: all.length,
    validStrips: valid.length,
    sampled: picked.length,
    meanContrast: valid.reduce((s, x) => s + x.contrast, 0) / Math.max(valid.length, 1),
    minLevels: levels.length ? Math.min(...levels) : 0,
    medianLevels: levels.length ? median(levels) : 0,
    minWidth: widths.length ? Math.min(...widths) : 0,
    medianWidth: widths.length ? median(widths) : 0,
    staircase: residualVariance(valid.map((s) => s.m), valid.map((s) => s.pos)),
    samples: picked.map((s) => ({ m: s.m, width: +s.width.toFixed(2), levels: s.levels, pixels: s.pixels }))
  };
}

/**
 * Analyse a thin dark line on a bright background between pixel points a and b.
 * Per strip the background is a straight line through the strip ends (so a sky gradient does
 * not count as "line"), the line's darkness is summed and its centroid located.
 * @param {object} img decoded PNG
 * @param {number[]} a @param {number[]} b analytic end points in pixels
 * @param {{half?: number, from?: number, to?: number}} [opts]
 * @returns {object} gaps: strips where the line vanished; minLocal/cvLocal: darkness relative to
 *   the local average (dotted, broken-up lines score low / high); staircase: variance of the
 *   line position around a straight line, px^2
 */
export function analyseThinLine(img, a, b, opts = {}) {
  const half = opts.half || 8;
  const from = opts.from === undefined ? 0.08 : opts.from;
  const to = opts.to === undefined ? 0.92 : opts.to;
  const horizontalish = Math.abs(b[0] - a[0]) >= Math.abs(b[1] - a[1]);
  const aM = horizontalish ? a[0] : a[1];
  const bM = horizontalish ? b[0] : b[1];
  const m0 = Math.ceil(Math.min(aM + (bM - aM) * from, aM + (bM - aM) * to));
  const m1 = Math.floor(Math.max(aM + (bM - aM) * from, aM + (bM - aM) * to));
  const rows = [];
  for (let m = Math.max(m0, 2); m <= Math.min(m1, (horizontalish ? img.width : img.height) - 3); m++) {
    const { v, start } = readStrip(img, a, b, m, half);
    const b0 = median(v.slice(0, 3));
    const b1 = median(v.slice(-3));
    let S = 0;
    let P = 0;
    let cen = 0;
    let wide = 0;
    for (let k = 0; k < v.length; k++) {
      const bg = b0 + ((b1 - b0) * (k - 1)) / (v.length - 3);
      const d = Math.max(bg - v[k], 0);
      if (d >= 4) {
        S += d;
        cen += d * k;
        wide++;
        if (d > P) P = d;
      }
    }
    rows.push({ m, S, P, wide, pos: S > 0 ? start + cen / S : NaN });
  }
  const sums = rows.map((r) => r.S);
  const mean = sums.reduce((s, x) => s + x, 0) / Math.max(sums.length, 1);
  // darkness relative to a +-12 strip moving average: 1.0 everywhere for a perfectly even line
  const local = [];
  for (let i = 0; i < rows.length; i++) {
    let acc = 0;
    let n = 0;
    for (let j = Math.max(0, i - 12); j <= Math.min(rows.length - 1, i + 12); j++) {
      acc += rows[j].S;
      n++;
    }
    local.push(acc > 0 ? rows[i].S / (acc / n) : 0);
  }
  const lmean = local.reduce((s, x) => s + x, 0) / Math.max(local.length, 1);
  const lsd = Math.sqrt(local.reduce((s, x) => s + (x - lmean) * (x - lmean), 0) / Math.max(local.length, 1));
  const present = rows.filter((r) => r.S > 0);
  return {
    strips: rows.length,
    gaps: rows.length - present.length,
    meanDarkness: mean,
    minLocal: local.length ? Math.min(...local) : 0,
    cvLocal: lmean > 0 ? lsd / lmean : Infinity,
    medianWidthPx: present.length ? median(present.map((r) => r.wide)) : 0,
    medianPeak: present.length ? median(present.map((r) => r.P)) : 0,
    staircase: residualVariance(present.map((r) => r.m), present.map((r) => r.pos))
  };
}

/**
 * Soft-shadow profile analysis along a segment that crosses a shadow band.
 * Returns the 10-90 % widths of the darkening and brightening flanks.
 */
export function analyseShadowProfile(sample, length, stepPx = 0.5) {
  const v = [];
  for (let d = 0; d <= length; d += stepPx) v.push(sample(d));
  // light smoothing against grain
  const s = v.map((_, i) => (v[Math.max(i - 1, 0)] + v[i] + v[Math.min(i + 1, v.length - 1)]) / 3);
  const lit = (median(s.slice(0, 8)) + median(s.slice(-8))) / 2;
  let minI = 0;
  for (let i = 1; i < s.length; i++) if (s[i] < s[minI]) minI = i;
  const dark = s[minI];
  const C = lit - dark;
  const hiL = lit - 0.1 * C;
  const loL = dark + 0.1 * C;
  let a10 = null;
  let a90 = null;
  for (let i = minI; i > 0; i--) {
    if (a90 === null && s[i] <= loL && s[i - 1] > loL) a90 = i - (loL - s[i]) / (s[i - 1] - s[i]);
    if (s[i] <= hiL && s[i - 1] > hiL) {
      a10 = i - (hiL - s[i]) / (s[i - 1] - s[i]);
      break;
    }
  }
  let b10 = null;
  let b90 = null;
  for (let i = minI; i < s.length - 1; i++) {
    if (b90 === null && s[i] <= loL && s[i + 1] > loL) b90 = i + (loL - s[i]) / (s[i + 1] - s[i]);
    if (s[i] <= hiL && s[i + 1] > hiL) {
      b10 = i + (hiL - s[i]) / (s[i + 1] - s[i]);
      break;
    }
  }
  const left = a10 !== null && a90 !== null ? (a90 - a10) * stepPx : NaN;
  const right = b10 !== null && b90 !== null ? (b10 - b90) * stepPx : NaN;
  return { lit, dark, contrast: C, penumbraLeftPx: left, penumbraRightPx: right, shadowWidthPx: b90 !== null && a90 !== null ? (b90 - a90) * stepPx : NaN };
}
