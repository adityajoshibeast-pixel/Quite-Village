/**
 * Sfx.js — every sound of the game, synthesised procedurally with plain Float32Array maths
 * (no audio files and no Web Audio dependency, so it also runs in Node: tools/audio/smoke.mjs).
 * Randomness comes from a seeded generator: the same (id, variation, seed) always renders the
 * same samples. One-shots start and end at exactly zero; loops are built to be periodic
 * (circular filtering, whole-cycle modulation, events folded around the loop point).
 */
import { makeRng } from '../core/Rng.js';

const TAU = Math.PI * 2;
/** Default sample rate, and the lower one used for noise-like or long material. */
const SR = 32000;
const SR_LO = 22050;
/** State-variable filter modes. */
const LP = 0;
const BP = 1;
const HP = 2;
/** Samples a circular filter runs over the loop tail before its real pass. */
const WARM = 8192;
/** Level below which a decaying partial is dropped (-80 dB). */
const FLOOR = 1e-4;
/** Per-variation pitch/size factors. */
const VARIANT = [1, 0.92, 1.08, 0.96];
/** Coefficients of the parabolic sine approximation used for pitch sweeps. */
const SIN_B = 4 / Math.PI;
const SIN_C = -4 / (Math.PI * Math.PI);

// ---------------------------------------------------------------------------------------------
// DSP building blocks (all loops are tight: no per-sample function calls)
// ---------------------------------------------------------------------------------------------

/**
 * White noise in [-1, 1) from an inline xorshift generator seeded by the given rng.
 * @param {number} n sample count @param {() => number} rng seeded generator
 * @returns {Float32Array}
 */
function whiteNoise(n, rng) {
  const out = new Float32Array(n);
  let s = (rng() * 4294967296) >>> 0 || 0x9e3779b9;
  for (let i = 0; i < n; i++) {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    out[i] = s * 4.656612873077393e-10;
  }
  return out;
}

/**
 * One-pole low-pass, in place.
 * @param {Float32Array} x @param {number} sr @param {number} fc cutoff in Hz
 * @param {boolean} [circular] treat x as a loop (the filter state is warmed up on its tail)
 * @returns {Float32Array} x
 */
function lp1(x, sr, fc, circular = false) {
  const n = x.length;
  const a = 1 - Math.exp((-TAU * fc) / sr);
  let y = 0;
  if (circular) for (let i = Math.max(0, n - WARM); i < n; i++) y += a * (x[i] - y);
  for (let i = 0; i < n; i++) {
    y += a * (x[i] - y);
    x[i] = y;
  }
  return x;
}

/**
 * One-pole high-pass, in place.
 * @param {Float32Array} x @param {number} sr @param {number} fc cutoff in Hz
 * @param {boolean} [circular] treat x as a loop
 * @returns {Float32Array} x
 */
function hp1(x, sr, fc, circular = false) {
  const n = x.length;
  const a = 1 - Math.exp((-TAU * fc) / sr);
  let y = 0;
  if (circular) for (let i = Math.max(0, n - WARM); i < n; i++) y += a * (x[i] - y);
  for (let i = 0; i < n; i++) {
    const xi = x[i];
    y += a * (xi - y);
    x[i] = xi - y;
  }
  return x;
}

/**
 * 12 dB/octave state-variable filter (trapezoidal, unconditionally stable), in place.
 * The band-pass output has unity gain at the centre frequency.
 * @param {Float32Array} x @param {number} sr @param {number} fc cutoff/centre in Hz
 * @param {number} q resonance (0.5 = gentle) @param {number} mode LP | BP | HP
 * @param {boolean} [circular] treat x as a loop
 * @returns {Float32Array} x
 */
function svf(x, sr, fc, q, mode, circular = false) {
  const n = x.length;
  const g = Math.tan((Math.PI * Math.min(fc, sr * 0.45)) / sr);
  const k = 1 / q;
  const a1 = 1 / (1 + g * (g + k));
  const a2 = g * a1;
  const a3 = g * a2;
  const cx = mode === HP ? 1 : 0;
  const c1 = mode === BP ? k : mode === HP ? -k : 0;
  const c2 = mode === LP ? 1 : mode === HP ? -1 : 0;
  let s1 = 0;
  let s2 = 0;
  if (circular) {
    for (let i = Math.max(0, n - WARM); i < n; i++) {
      const v3 = x[i] - s2;
      const v1 = a1 * s1 + a2 * v3;
      const v2 = s2 + a2 * s1 + a3 * v3;
      s1 = 2 * v1 - s1;
      s2 = 2 * v2 - s2;
    }
  }
  for (let i = 0; i < n; i++) {
    const xi = x[i];
    const v3 = xi - s2;
    const v1 = a1 * s1 + a2 * v3;
    const v2 = s2 + a2 * s1 + a3 * v3;
    s1 = 2 * v1 - s1;
    s2 = 2 * v2 - s2;
    x[i] = cx * xi + c1 * v1 + c2 * v2;
  }
  return x;
}

/**
 * Filtered white noise.
 * @param {number} n @param {number} sr @param {() => number} rng
 * @param {number} fc @param {number} q @param {number} mode LP | BP | HP
 * @param {boolean} [circular] periodic result for loops
 * @returns {Float32Array}
 */
function band(n, sr, rng, fc, q, mode, circular = false) {
  return svf(whiteNoise(n, rng), sr, fc, q, mode, circular);
}

/**
 * Add an exponentially decaying sine (a struck resonant "mode") with a two-pole recurrence.
 * With an attack time the envelope is exp(-t/tau) - exp(-t/attack): it starts at zero.
 * @param {Float32Array} out @param {number} sr @param {number} t0 start time (s)
 * @param {number} freq Hz @param {number} amp @param {number} tau decay time constant (s)
 * @param {number} [attack] attack time constant (s), 0 = instant
 * @param {number} [phase] start phase (radians)
 */
function addMode(out, sr, t0, freq, amp, tau, attack = 0, phase = 0) {
  const mag = Math.abs(amp);
  if (freq >= sr * 0.46 || mag <= FLOOR) return;
  const n0 = Math.max(0, Math.round(t0 * sr));
  const w = (TAU * freq) / sr;
  const passes = attack > 0 ? 2 : 1;
  for (let p = 0; p < passes; p++) {
    const tc = p === 0 ? tau : attack;
    const a = p === 0 ? amp : -amp;
    const r = Math.exp(-1 / (tc * sr));
    const n1 = Math.min(out.length, n0 + Math.ceil(tc * sr * Math.log(mag / FLOOR)));
    const c = 2 * r * Math.cos(w);
    const r2 = r * r;
    let y1 = (a * Math.sin(phase - w)) / r;
    let y2 = (a * Math.sin(phase - 2 * w)) / r2;
    for (let i = n0; i < n1; i++) {
      const y = c * y1 - r2 * y2;
      out[i] += y;
      y2 = y1;
      y1 = y;
    }
  }
}

/**
 * addMode for a stereo pair: one recurrence, written to both channels with separate gains.
 * @param {Float32Array} left @param {Float32Array} right @param {number} sr @param {number} t0 start (s)
 * @param {number} freq Hz @param {number} ampL @param {number} ampR @param {number} tau decay (s)
 * @param {number} attack attack time constant (s) @param {number} phase start phase (radians)
 */
function addModeStereo(left, right, sr, t0, freq, ampL, ampR, tau, attack, phase) {
  const mag = Math.max(Math.abs(ampL), Math.abs(ampR));
  if (freq >= sr * 0.46 || mag <= FLOOR) return;
  const n0 = Math.max(0, Math.round(t0 * sr));
  const w = (TAU * freq) / sr;
  for (let p = 0; p < 2; p++) {
    const tc = p === 0 ? tau : attack;
    const sign = p === 0 ? 1 : -1;
    const r = Math.exp(-1 / (tc * sr));
    const n1 = Math.min(left.length, n0 + Math.ceil(tc * sr * Math.log(mag / FLOOR)));
    const c = 2 * r * Math.cos(w);
    const r2 = r * r;
    let y1 = (sign * Math.sin(phase - w)) / r;
    let y2 = (sign * Math.sin(phase - 2 * w)) / r2;
    for (let i = n0; i < n1; i++) {
      const y = c * y1 - r2 * y2;
      left[i] += y * ampL;
      right[i] += y * ampR;
      y2 = y1;
      y1 = y;
    }
  }
}

/**
 * Add a sine whose pitch glides exponentially from f0 to f1 over `dur` seconds. The level has
 * raised-cosine edges of `edge` seconds and an optional exponential decay.
 * @param {Float32Array} out @param {number} sr @param {number} t0 start (s) @param {number} dur (s)
 * @param {number} f0 @param {number} f1 @param {number} amp @param {number} edge fade length (s)
 * @param {number} [tau] decay time constant (s), 0 = none
 */
function addSweep(out, sr, t0, dur, f0, f1, amp, edge, tau = 0) {
  if (Math.max(f0, f1) >= sr * 0.46) return;
  const n0 = Math.max(0, Math.round(t0 * sr));
  const n = Math.min(Math.round(dur * sr), out.length - n0);
  if (n < 4) return;
  const ne = Math.max(1, Math.min(Math.round(edge * sr), n >> 1));
  const ratio = Math.pow(f1 / f0, 1 / n);
  const decay = tau > 0 ? Math.exp(-1 / (tau * sr)) : 1;
  let dph = (TAU * f0) / sr;
  let ph = 0;
  let env = amp;
  for (let i = 0; i < n; i++) {
    let e = env;
    if (i < ne) e *= 0.5 - 0.5 * Math.cos((Math.PI * i) / ne);
    else if (i >= n - ne) e *= 0.5 - 0.5 * Math.cos((Math.PI * (n - 1 - i)) / ne);
    // parabolic sine of the wrapped phase (error < 0.1 %), much cheaper than Math.sin here
    const q = SIN_B * ph + SIN_C * ph * (ph < 0 ? -ph : ph);
    out[n0 + i] += e * (0.225 * (q * (q < 0 ? -q : q) - q) + q);
    ph += dph;
    if (ph >= Math.PI) ph -= TAU;
    dph *= ratio;
    env *= decay;
  }
}

/**
 * Add one exactly periodic sine, sin(2*pi*cycles*i/n + phase), by recurrence.
 * @param {Float32Array} out @param {number} cycles whole cycles over the buffer
 * @param {number} phase radians @param {number} amp
 * @returns {Float32Array} out
 */
function addSine(out, cycles, phase, amp) {
  const n = out.length;
  const w = (TAU * cycles) / n;
  const c = 2 * Math.cos(w);
  let y1 = amp * Math.sin(phase - w);
  let y2 = amp * Math.sin(phase - 2 * w);
  for (let i = 0; i < n; i++) {
    const y = c * y1 - y2;
    out[i] += y;
    y2 = y1;
    y1 = y;
  }
  return out;
}

/**
 * Slow periodic control curve in [0, 1]: a sum of sines with whole cycle counts, so it loops.
 * @param {number} n @param {() => number} rng @param {number[]} cycles cycles per loop, strongest first
 * @returns {Float32Array}
 */
function periodicLfo(n, rng, cycles) {
  const out = new Float32Array(n);
  let total = 0;
  for (let j = 0; j < cycles.length; j++) {
    addSine(out, cycles[j], rng() * TAU, 1 / (j + 1));
    total += 1 / (j + 1);
  }
  const g = 0.5 / total;
  for (let i = 0; i < n; i++) out[i] = 0.5 + out[i] * g;
  return out;
}

/**
 * Grain envelope: random impulses (Poisson arrivals) smoothed by a fast exponential decay.
 * Multiplying noise with it gives crackle, grit and crunch.
 * @param {number} n @param {number} sr @param {() => number} rng
 * @param {number} rate impulses per second @param {number} decay grain decay (s)
 * @returns {Float32Array}
 */
function crackle(n, sr, rng, rate, decay) {
  const out = new Float32Array(n);
  const k = Math.exp(-1 / (decay * sr));
  let t = 0;
  for (;;) {
    t += (-Math.log(1 - rng()) / rate) * sr;
    if (t >= n) break;
    const a = rng();
    out[t | 0] += a * a;
  }
  let e = 0;
  for (let i = 0; i < n; i++) {
    e = e * k + out[i];
    out[i] = e;
  }
  return out;
}

/**
 * Multiply x by a control curve, in place: x *= floor + (1 - floor) * m.
 * @param {Float32Array} x @param {Float32Array} m @param {number} [floor] level where m is 0
 * @returns {Float32Array} x
 */
function mul(x, m, floor = 0) {
  const span = 1 - floor;
  for (let i = 0; i < x.length; i++) x[i] *= floor + span * m[i];
  return x;
}

/**
 * Mix src into out.
 * @param {Float32Array} out @param {Float32Array} src @param {number} [gain]
 * @param {number} [offset] start index in out
 * @returns {Float32Array} out
 */
function mix(out, src, gain = 1, offset = 0) {
  const n = Math.min(src.length, out.length - offset);
  for (let i = 0; i < n; i++) out[offset + i] += src[i] * gain;
  return out;
}

/**
 * Attack/decay envelope, in place: silent before t0, then (1 - exp(-t/attack)) * exp(-t/tau).
 * @param {Float32Array} x @param {number} sr @param {number} t0 onset (s)
 * @param {number} attack (s) @param {number} tau decay time constant (s)
 * @returns {Float32Array} x
 */
function envAD(x, sr, t0, attack, tau) {
  const n0 = Math.min(x.length, Math.max(0, Math.round(t0 * sr)));
  const ka = Math.exp(-1 / (Math.max(attack, 1e-5) * sr));
  const kd = Math.exp(-1 / (tau * sr));
  let ea = 1;
  let ed = 1;
  x.fill(0, 0, n0);
  for (let i = n0; i < x.length; i++) {
    x[i] *= (1 - ea) * ed;
    ea *= ka;
    ed *= kd;
  }
  return x;
}

/**
 * Trapezoid envelope with raised-cosine flanks, in place (silent outside).
 * @param {Float32Array} x @param {number} sr @param {number} t0 onset (s)
 * @param {number} rise (s) @param {number} hold (s) @param {number} fall (s)
 * @returns {Float32Array} x
 */
function envTrap(x, sr, t0, rise, hold, fall) {
  const a = Math.max(0, Math.round(t0 * sr));
  const b = a + Math.max(1, Math.round(rise * sr));
  const c = b + Math.round(hold * sr);
  const d = c + Math.max(1, Math.round(fall * sr));
  for (let i = 0; i < x.length; i++) {
    let e = 0;
    if (i >= a && i < b) e = 0.5 - 0.5 * Math.cos((Math.PI * (i - a)) / (b - a));
    else if (i >= b && i < c) e = 1;
    else if (i >= c && i < d) e = 0.5 + 0.5 * Math.cos((Math.PI * (i - c)) / (d - c));
    x[i] *= e;
  }
  return x;
}

/**
 * Raised-cosine fade-in and fade-out, in place: the first and last samples become exactly 0.
 * @param {Float32Array} x @param {number} sr @param {number} inSec @param {number} outSec
 * @returns {Float32Array} x
 */
function fadeEdges(x, sr, inSec, outSec) {
  const n = x.length;
  const ni = Math.min(n, Math.max(2, Math.round(inSec * sr)));
  const no = Math.min(n, Math.max(2, Math.round(outSec * sr)));
  for (let i = 0; i < ni; i++) x[i] *= 0.5 - 0.5 * Math.cos((Math.PI * i) / ni);
  for (let i = 0; i < no; i++) x[n - 1 - i] *= 0.5 - 0.5 * Math.cos((Math.PI * i) / no);
  return x;
}

/**
 * Scale all channels by one factor so the loudest sample reaches `peak`.
 * @param {Float32Array[]} channels @param {number} peak target peak (0..1)
 * @returns {Float32Array[]} channels
 */
function normalize(channels, peak) {
  let hi = 0;
  for (const ch of channels) {
    for (let i = 0; i < ch.length; i++) {
      const v = ch[i];
      if (v > hi) hi = v;
      else if (-v > hi) hi = -v;
    }
  }
  if (hi > 0) {
    const g = peak / hi;
    for (const ch of channels) for (let i = 0; i < ch.length; i++) ch[i] *= g;
  }
  return channels;
}

/**
 * Wrap everything past sample n back onto the start (events ring across the loop point).
 * @param {Float32Array} raw buffer longer than the loop @param {number} n loop length
 * @returns {Float32Array} new buffer of length n
 */
function fold(raw, n) {
  const out = raw.slice(0, n);
  let j = 0;
  for (let i = n; i < raw.length; i++) {
    out[j] += raw[i];
    if (++j === n) j = 0;
  }
  return out;
}

/**
 * Rotate a periodic loop so that it starts where the signal is closest to zero (searched in
 * its first 16384 samples). The loop sounds the same, but it starts without a click and its
 * seam is as small as possible.
 * @param {Float32Array} x periodic loop
 * @returns {Float32Array} rotated copy (or x when it already starts at the best point)
 */
function quietSeam(x) {
  const n = x.length;
  const limit = Math.min(n, 16384);
  let best = 0;
  let bestV = Math.abs(x[0]) + Math.abs(x[n - 1]);
  for (let i = 1; i < limit; i++) {
    const v = Math.abs(x[i]) + Math.abs(x[i - 1]);
    if (v < bestV) {
      bestV = v;
      best = i;
    }
  }
  if (best === 0) return x;
  const out = new Float32Array(n);
  out.set(x.subarray(best), 0);
  out.set(x.subarray(0, best), n - best);
  return out;
}

/** Comb delays (ms) of the small reverb; mutually prime in samples at both sample rates. */
const COMB_MS = [29.7, 37.1, 41.1, 43.7];
const ALLPASS_MS = [5.0, 1.7];

/**
 * Small Schroeder reverb (damped combs + all-passes); the wet signal is added to x in place.
 * @param {Float32Array} x @param {number} sr @param {number} t60 decay time (s)
 * @param {number} wet wet level @param {number} [spread] delay offset in ms (stereo decorrelation)
 * @returns {Float32Array} x
 */
function reverb(x, sr, t60, wet, spread = 0) {
  const n = x.length;
  const d0 = Math.round((COMB_MS[0] + spread) * 0.001 * sr);
  const d1 = Math.round((COMB_MS[1] + spread) * 0.001 * sr);
  const d2 = Math.round((COMB_MS[2] + spread) * 0.001 * sr);
  const d3 = Math.round((COMB_MS[3] + spread) * 0.001 * sr);
  const da = Math.round((ALLPASS_MS[0] + spread * 0.3) * 0.001 * sr);
  const db = Math.round((ALLPASS_MS[1] + spread * 0.3) * 0.001 * sr);
  const k = -3 / (t60 * sr);
  const f0 = Math.pow(10, k * d0);
  const f1 = Math.pow(10, k * d1);
  const f2 = Math.pow(10, k * d2);
  const f3 = Math.pow(10, k * d3);
  const b0 = new Float32Array(d0);
  const b1 = new Float32Array(d1);
  const b2 = new Float32Array(d2);
  const b3 = new Float32Array(d3);
  const ba = new Float32Array(da);
  const bb = new Float32Array(db);
  const g = wet / COMB_MS.length;
  let p0 = 0;
  let p1 = 0;
  let p2 = 0;
  let p3 = 0;
  let pa = 0;
  let pb = 0;
  let l0 = 0;
  let l1 = 0;
  let l2 = 0;
  let l3 = 0;
  for (let i = 0; i < n; i++) {
    const xi = x[i];
    // four parallel combs, each with a one-pole low-pass in its feedback path
    const y0 = b0[p0];
    l0 += 0.6 * (y0 - l0);
    b0[p0] = xi + l0 * f0;
    if (++p0 === d0) p0 = 0;
    const y1 = b1[p1];
    l1 += 0.6 * (y1 - l1);
    b1[p1] = xi + l1 * f1;
    if (++p1 === d1) p1 = 0;
    const y2 = b2[p2];
    l2 += 0.6 * (y2 - l2);
    b2[p2] = xi + l2 * f2;
    if (++p2 === d2) p2 = 0;
    const y3 = b3[p3];
    l3 += 0.6 * (y3 - l3);
    b3[p3] = xi + l3 * f3;
    if (++p3 === d3) p3 = 0;
    // two all-passes in series smear the echoes
    const ea = ba[pa];
    const wa = y0 + y1 + y2 + y3 + 0.5 * ea;
    ba[pa] = wa;
    if (++pa === da) pa = 0;
    const eb = bb[pb];
    const wb = ea - 0.5 * wa + 0.5 * eb;
    bb[pb] = wb;
    if (++pb === db) pb = 0;
    x[i] = xi + (eb - 0.5 * wb) * g;
  }
  return x;
}

/**
 * Scatter water bubbles: short sines with a rising pitch and a decay proportional to their size.
 * @param {Float32Array} out @param {number} sr @param {() => number} rng
 * @param {number} t0 @param {number} t1 time window (s) @param {number} count
 * @param {number} fLo @param {number} fHi pitch range in Hz (log-uniform) @param {number} amp
 */
function bubbles(out, sr, rng, t0, t1, count, fLo, fHi, amp) {
  const span = Math.log(fHi / fLo);
  for (let b = 0; b < count; b++) {
    const f = fLo * Math.exp(span * rng());
    const tau = 6 / f;
    const a = rng();
    const level = amp * a * a * Math.sqrt(fLo / f + 0.2);
    addSweep(out, sr, t0 + (t1 - t0) * rng(), tau * 5, f, f * (1.06 + 0.3 * rng()), level, tau * 0.4, tau);
  }
}

/**
 * Finish a one-shot: fade the edges to zero and normalise.
 * @param {Float32Array} x @param {number} sr @param {number} fadeIn (s) @param {number} fadeOut (s)
 * @param {number} peak
 * @returns {Float32Array[]} channel list
 */
function finish(x, sr, fadeIn, fadeOut, peak) {
  return normalize([fadeEdges(x, sr, fadeIn, fadeOut)], peak);
}

/**
 * Finish a mono loop: move the seam to the quietest point and normalise.
 * @param {Float32Array} x periodic loop @param {number} peak
 * @returns {Float32Array[]} channel list
 */
function finishLoop(x, peak) {
  return normalize([quietSeam(x)], peak);
}

/**
 * Short decaying burst of filtered noise (a contact click or impact).
 * @param {number} sr @param {() => number} rng @param {number} fc @param {number} q
 * @param {number} mode LP | BP | HP @param {number} attack (s) @param {number} tau decay (s)
 * @returns {Float32Array}
 */
function burst(sr, rng, fc, q, mode, attack, tau) {
  return envAD(band(Math.round(sr * tau * 9), sr, rng, fc, q, mode), sr, 0, attack, tau);
}

/**
 * @callback Generator
 * @param {number} sr sample rate
 * @param {() => number} rng seeded generator
 * @param {number} v variation index
 * @returns {Float32Array[]} one array per channel
 */

// ---------------------------------------------------------------------------------------------
// Footsteps
// ---------------------------------------------------------------------------------------------

/** Dry, soft scuff and thud of a shoe on asphalt. @type {Generator} */
function genStepAsphalt(sr, rng, v) {
  const n = Math.round(sr * 0.3);
  const k = VARIANT[v % 4];
  const out = new Float32Array(n);
  addSweep(out, sr, 0, 0.12, 140 * k, 70 * k, 0.3, 0.002, 0.024);
  mix(out, burst(sr, rng, 260 * k, 0.7, LP, 0.002, 0.022), 3.2);
  mix(out, burst(sr, rng, 900 * k, 0.7, LP, 0.0015, 0.02), 2.6);
  const scuff = mul(band(n, sr, rng, 2400 / k, 0.6, BP), crackle(n, sr, rng, 900, 0.002), 0.45);
  mix(out, envAD(scuff, sr, 0.03 + rng() * 0.015, 0.012, 0.045 + rng() * 0.02), 0.75);
  return finish(lp1(out, sr, 6000), sr, 0.001, 0.04, 0.8);
}

/** Crunching grains: a heel crunch, then a smaller one as the foot rolls. @type {Generator} */
function genStepGravel(sr, rng, v) {
  const n = Math.round(sr * 0.4);
  const k = VARIANT[v % 4];
  const out = new Float32Array(n);
  const grains = (fc, rate, decay) => mul(band(n, sr, rng, fc, 0.9, BP), crackle(n, sr, rng, rate, decay));
  addSweep(out, sr, 0, 0.12, 120 * k, 60 * k, 0.2, 0.002, 0.022);
  mix(out, burst(sr, rng, 240 * k, 0.7, LP, 0.003, 0.025), 2.2);
  mix(out, envAD(grains(2700 * k, 520, 0.0035), sr, 0, 0.005, 0.07), 1.5);
  mix(out, envAD(grains(1000 * k, 170, 0.008), sr, 0.004, 0.006, 0.06), 1.6);
  mix(out, envAD(grains(2400 * k, 420, 0.004), sr, 0.1 + rng() * 0.05, 0.012, 0.06), 0.9);
  return finish(hp1(out, sr, 70), sr, 0.001, 0.05, 0.8);
}

/** Hollow knock of a wooden floor or veranda board. @type {Generator} */
function genStepWood(sr, rng, v) {
  const n = Math.round(sr * 0.32);
  const k = VARIANT[v % 4] * (0.97 + rng() * 0.06);
  const out = new Float32Array(n);
  addMode(out, sr, 0, 168 * k, 0.6, 0.036, 0.0015);
  addMode(out, sr, 0, 305 * k, 0.6 + rng() * 0.2, 0.03, 0.001);
  addMode(out, sr, 0, 512 * k, 0.5 + rng() * 0.15, 0.022, 0.0008);
  addMode(out, sr, 0, 790 * k, 0.36, 0.015, 0.0005);
  addMode(out, sr, 0, 1260 * k, 0.2, 0.009);
  addMode(out, sr, 0, 2050 * k, 0.09, 0.005);
  mix(out, burst(sr, rng, 1600, 0.7, LP, 0.0008, 0.008), 2.6);
  return finish(out, sr, 0.0008, 0.05, 0.8);
}

/** Soft swish of grass blades, heel then toe. @type {Generator} */
function genStepGrass(sr, rng, v) {
  const n = Math.round(sr * 0.38);
  const k = VARIANT[v % 4];
  const out = new Float32Array(n);
  const blades = (fc, floor) =>
    mul(svf(band(n, sr, rng, fc, 0.5, BP), sr, 700, 0.7, HP), crackle(n, sr, rng, 700, 0.003), floor);
  addSweep(out, sr, 0, 0.1, 110 * k, 60 * k, 0.15, 0.004, 0.02);
  mix(out, burst(sr, rng, 380, 0.7, LP, 0.004, 0.022), 1.6);
  mix(out, envTrap(blades(2600 * k, 0.5), sr, 0, 0.045, 0.02, 0.14), 1.0);
  mix(out, envTrap(blades(3400 / k, 0.4), sr, 0.11 + rng() * 0.04, 0.04, 0.01, 0.13), 0.6);
  return finish(lp1(out, sr, 4500), sr, 0.004, 0.06, 0.7);
}

/** Firm, short tap on stone paving. @type {Generator} */
function genStepStone(sr, rng, v) {
  const n = Math.round(sr * 0.26);
  const k = VARIANT[v % 4] * (0.97 + rng() * 0.06);
  const out = new Float32Array(n);
  addSweep(out, sr, 0, 0.1, 170 * k, 85 * k, 0.22, 0.0015, 0.018);
  mix(out, burst(sr, rng, 350 * k, 0.7, LP, 0.001, 0.012), 2.0);
  addMode(out, sr, 0, 430 * k, 0.6, 0.014, 0.0006);
  addMode(out, sr, 0, 980 * k, 0.5, 0.008);
  addMode(out, sr, 0, 1930 * k, 0.3, 0.005);
  addMode(out, sr, 0, 3150 * k, 0.15, 0.003);
  mix(out, burst(sr, rng, 2600, 1.0, BP, 0.0004, 0.005), 1.6);
  const grit = mul(band(n, sr, rng, 3800, 0.8, BP), crackle(n, sr, rng, 500, 0.002));
  mix(out, envAD(grit, sr, 0.03, 0.008, 0.03), 0.2);
  return finish(out, sr, 0.0005, 0.04, 0.8);
}

// ---------------------------------------------------------------------------------------------
// Objects and tasks
// ---------------------------------------------------------------------------------------------

/** Sliding door: wooden rumble in its track, ending in a soft knock against the post. @type {Generator} */
function genDoorSlide(sr, rng) {
  const n = Math.round(sr * 1.0);
  const out = new Float32Array(n);
  const rumble = mul(svf(band(n, sr, rng, 240, 0.8, BP), sr, 700, 0.7, LP), crackle(n, sr, rng, 55, 0.02), 0.55);
  mix(out, envTrap(rumble, sr, 0, 0.12, 0.42, 0.2), 2.2);
  const rattle = mul(band(n, sr, rng, 1500, 0.9, BP), crackle(n, sr, rng, 90, 0.004), 0.1);
  mix(out, envTrap(rattle, sr, 0.02, 0.15, 0.38, 0.18), 0.5);
  mix(out, envTrap(band(n, sr, rng, 3600, 0.6, BP), sr, 0.03, 0.2, 0.3, 0.2), 0.1);
  const t = 0.76;
  addMode(out, sr, t, 160, 0.8, 0.05, 0.002);
  addMode(out, sr, t, 290, 0.55, 0.038, 0.0015);
  addMode(out, sr, t, 470, 0.35, 0.025, 0.001);
  addMode(out, sr, t, 760, 0.18, 0.014);
  mix(out, burst(sr, rng, 900, 0.7, LP, 0.001, 0.01), 1.2, Math.round(t * sr));
  return finish(out, sr, 0.01, 0.06, 0.8);
}

/** Resonances of the two ceramic cups (Hz). */
const CUP_MODES = [
  [1870, 3160, 4720, 6180, 8050],
  [2140, 3520, 5080, 6790, 8900]
];

/** Ceramic clink; the second variation is a double touch. @type {Generator} */
function genCupClink(sr, rng, v) {
  const n = Math.round(sr * 0.5);
  const out = new Float32Array(n);
  const modes = CUP_MODES[v % 2];
  const touches = v % 2 === 0 ? 1 : 2;
  let t = 0.001;
  for (let h = 0; h < touches; h++) {
    const a = h === 0 ? 1 : 0.4;
    for (let m = 0; m < modes.length; m++) {
      const f = modes[m] * (1 + (rng() - 0.5) * 0.004);
      addMode(out, sr, t, f, (a * (0.5 + rng() * 0.5)) / (1 + m * 0.45), 0.085 / (1 + m * 0.8), 0.0003);
    }
    addMode(out, sr, t, 720, a * 0.25, 0.012, 0.0008);
    mix(out, burst(sr, rng, 5200, 0.7, HP, 0.0002, 0.0018), 0.35 * a, Math.round(t * sr));
    t += 0.075 + rng() * 0.02;
  }
  return finish(out, sr, 0.0003, 0.08, 0.7);
}

/** Pitches of the three droplets (Hz). */
const DRIP_HZ = [820, 1040, 1310];

/** Single droplet: a "plip" whose pitch rises as the air cavity closes. @type {Generator} */
function genDrip(sr, rng, v) {
  const n = Math.round(sr * 0.32);
  const out = new Float32Array(n);
  const f = DRIP_HZ[v % 3] * (0.97 + rng() * 0.06);
  addSweep(out, sr, 0.004, 0.16, f, f * 1.75, 0.9, 0.003, 0.03);
  addSweep(out, sr, 0.004, 0.1, f * 2.4, f * 3.1, 0.18, 0.002, 0.012);
  mix(out, burst(sr, rng, 3000, 0.7, BP, 0.0005, 0.003), 0.3);
  addSweep(out, sr, 0.07 + rng() * 0.03, 0.09, f * 1.5, f * 2.1, 0.28, 0.002, 0.016);
  return finish(out, sr, 0.001, 0.05, 0.7);
}

/** Gentle small splash: plop, spray and a few bubbles. @type {Generator} */
function genSplash(sr, rng) {
  const n = Math.round(sr * 0.85);
  const out = new Float32Array(n);
  addSweep(out, sr, 0, 0.2, 210, 95, 0.6, 0.004, 0.04);
  mix(out, envAD(svf(band(n, sr, rng, 1900, 0.5, BP), sr, 500, 0.7, HP), sr, 0.005, 0.012, 0.11), 0.9);
  const spray = mul(band(n, sr, rng, 4200, 0.6, BP), crackle(n, sr, rng, 300, 0.004));
  mix(out, envAD(spray, sr, 0.03, 0.03, 0.16), 0.5);
  bubbles(out, sr, rng, 0.03, 0.3, 26, 450, 2400, 0.6);
  bubbles(out, sr, rng, 0.25, 0.65, 12, 700, 2800, 0.3);
  return finish(out, sr, 0.002, 0.12, 0.7);
}

/** Soft puff of steam: bright onset, darker body that lingers. @type {Generator} */
function genSteamPuff(sr, rng) {
  const n = Math.round(sr * 0.9);
  const out = new Float32Array(n);
  mix(out, envAD(svf(band(n, sr, rng, 5200, 0.5, BP), sr, 2200, 0.7, HP), sr, 0, 0.03, 0.12), 1.0);
  mix(out, envAD(band(n, sr, rng, 2600, 0.5, BP), sr, 0.01, 0.06, 0.22), 0.8);
  mix(out, envAD(band(n, sr, rng, 900, 0.6, BP), sr, 0.02, 0.08, 0.2), 0.35);
  return finish(out, sr, 0.01, 0.2, 0.6);
}

/** Stroke lengths of the three broom variations (s). */
const BROOM_SEC = [0.6, 0.52, 0.68];

/** One stroke of a bamboo broom: scratchy twigs that brighten as the stroke speeds up. @type {Generator} */
function genBroomSweep(sr, rng, v) {
  const dur = BROOM_SEC[v % 3];
  const n = Math.round(sr * dur);
  const out = new Float32Array(n);
  const twigs = (fc, rate) =>
    mul(svf(band(n, sr, rng, fc, 0.7, BP), sr, 1100, 0.7, HP), crackle(n, sr, rng, rate, 0.0025), 0.35);
  mix(out, envTrap(twigs(1800, 600), sr, 0, dur * 0.3, dur * 0.1, dur * 0.5), 0.9);
  mix(out, envTrap(twigs(3400, 900), sr, dur * 0.12, dur * 0.3, dur * 0.08, dur * 0.4), 1.0);
  mix(out, envTrap(twigs(5200, 1200), sr, dur * 0.22, dur * 0.22, dur * 0.05, dur * 0.3), 0.5);
  mix(out, envTrap(band(n, sr, rng, 700, 0.7, BP), sr, 0.02, dur * 0.3, dur * 0.1, dur * 0.45), 0.5);
  return finish(lp1(out, sr, 5500), sr, 0.02, 0.08, 0.7);
}

/** Lengths of the three leaf rustles (s). */
const RUSTLE_SEC = [0.7, 0.55, 0.85];

/** Dry leaves moving: two to four crackly lobes. @type {Generator} */
function genLeafRustle(sr, rng, v) {
  const dur = RUSTLE_SEC[v % 3];
  const n = Math.round(sr * dur);
  const out = new Float32Array(n);
  const lobes = 2 + (v % 3);
  for (let l = 0; l < lobes; l++) {
    const t0 = l === 0 ? 0 : (dur * 0.7 * (l + rng() * 0.6)) / lobes;
    const dry = svf(band(n, sr, rng, 2400 + rng() * 2200, 0.6, BP), sr, 1000, 0.7, HP);
    mul(dry, crackle(n, sr, rng, 140 + rng() * 120, 0.003 + rng() * 0.003), 0.08);
    mix(out, envTrap(dry, sr, t0, 0.04 + rng() * 0.04, 0.02, 0.12 + rng() * 0.08), 0.6 + rng() * 0.4);
  }
  // a quiet bed of small movements keeps the lobes connected
  const bed = mul(svf(band(n, sr, rng, 3000, 0.6, BP), sr, 1000, 0.7, HP), crackle(n, sr, rng, 90, 0.004), 0.05);
  mix(out, envTrap(bed, sr, 0, 0.03, dur - 0.16, 0.12), 0.22);
  return finish(lp1(out, sr, 6000), sr, 0.01, 0.08, 0.7);
}

/** Partials of the bronze bell: frequency ratio, level, decay (s), beat between the mode pair (Hz). */
const BELL_PARTIALS = [
  [1.0, 1.0, 1.95, 0.62],
  [2.02, 0.62, 1.5, 0.9],
  [2.76, 0.5, 1.15, 1.3],
  [3.98, 0.4, 0.85, 1.7],
  [5.23, 0.3, 0.6, 2.3],
  [6.52, 0.2, 0.42, 2.9],
  [8.1, 0.15, 0.3, 3.4],
  [10.3, 0.1, 0.2, 4.1],
  [12.9, 0.07, 0.13, 5.0],
  [16.2, 0.045, 0.085, 6.0]
];

/** Large bronze bell: inharmonic partials, each a slightly split pair that beats slowly. @type {Generator} */
function genBellShrine(sr, rng) {
  const n = Math.round(sr * 8.5);
  const out = new Float32Array(n);
  const f0 = 146;
  for (let p = 0; p < BELL_PARTIALS.length; p++) {
    const [ratio, amp, tau, beat] = BELL_PARTIALS[p];
    const f = f0 * ratio;
    const attack = 0.004 / Math.sqrt(ratio);
    addMode(out, sr, 0, f - beat * 0.5, amp, tau, attack, rng() * TAU);
    addMode(out, sr, 0, f + beat * 0.5, amp * 0.55, tau * 0.92, attack, rng() * TAU);
  }
  addSweep(out, sr, 0, 0.25, 95, 60, 0.35, 0.003, 0.05);
  mix(out, burst(sr, rng, 1700, 0.8, BP, 0.0008, 0.012), 0.35);
  return finish(out, sr, 0.001, 0.9, 0.85);
}

/** Thick straw rope: stick-slip creak, then the rope end knocking the frame twice. @type {Generator} */
function genBellRope(sr, rng) {
  const n = Math.round(sr * 0.55);
  const out = new Float32Array(n);
  let t = 0.02;
  let period = 0.016;
  while (t < 0.36) {
    const a = 0.35 + rng() * 0.65;
    addMode(out, sr, t, 640 + rng() * 60, a * 0.5, 0.0045);
    addMode(out, sr, t, 1380 + rng() * 120, a * 0.3, 0.003);
    addMode(out, sr, t, 2450 + rng() * 200, a * 0.12, 0.002);
    period = Math.max(0.007, period * (0.9 + rng() * 0.17));
    t += period * (0.8 + rng() * 0.4);
  }
  envTrap(out, sr, 0.01, 0.08, 0.16, 0.14);
  mix(out, envTrap(band(n, sr, rng, 2100, 0.6, BP), sr, 0.01, 0.1, 0.12, 0.18), 0.12);
  for (let k = 0; k < 2; k++) {
    const tk = 0.3 + k * 0.11;
    const a = 0.7 - k * 0.3;
    addMode(out, sr, tk, 310, a, 0.022, 0.001);
    addMode(out, sr, tk, 560, a * 0.5, 0.014);
    addMode(out, sr, tk, 940, a * 0.25, 0.008);
  }
  return finish(out, sr, 0.005, 0.05, 0.7);
}

/** A small flock taking off: overlapping wing-beat trains that thin out as the birds leave. @type {Generator} */
function genBirdFlap(sr, rng) {
  const n = Math.round(sr * 2.1);
  const env = new Float32Array(n);
  for (let b = 0; b < 9; b++) {
    const strength = 0.5 + rng() * 0.5;
    const leave = 0.9 + rng();
    let t = rng() * 0.35;
    let rate = 8.5 + rng() * 4;
    while (t < leave) {
      const w = Math.round(sr * (0.022 + rng() * 0.012));
      const i0 = Math.round(t * sr);
      const a = strength * (1 - t / leave) * 6.75;
      for (let i = 0; i < w && i0 + i < n; i++) {
        const u = i / w;
        env[i0 + i] += a * u * (1 - u) * (1 - u);
      }
      t += 1 / rate;
      rate *= 0.985;
    }
  }
  const out = mul(band(n, sr, rng, 1100, 0.5, BP), env);
  mix(out, mul(band(n, sr, rng, 320, 0.7, LP), env), 1.2);
  return finish(out, sr, 0.005, 0.3, 0.7);
}

/** Match scratch, then a soft flame catching inside the lantern. @type {Generator} */
function genLanternLight(sr, rng) {
  const n = Math.round(sr * 0.75);
  const out = new Float32Array(n);
  const scratch = mul(band(n, sr, rng, 3500, 0.7, HP), crackle(n, sr, rng, 800, 0.0015), 0.2);
  mix(out, envTrap(scratch, sr, 0, 0.012, 0.04, 0.05), 0.35);
  mix(out, envAD(band(n, sr, rng, 1500, 0.5, BP), sr, 0.07, 0.035, 0.09), 0.9);
  const flame = mul(band(n, sr, rng, 600, 0.6, LP), crackle(n, sr, rng, 25, 0.02), 0.5);
  mix(out, envAD(flame, sr, 0.08, 0.06, 0.2), 2.2);
  addSweep(out, sr, 0.08, 0.3, 95, 70, 0.18, 0.04, 0.09);
  return finish(out, sr, 0.003, 0.15, 0.6);
}

/**
 * Soft cardboard thud: picking a parcel up (fingers slide, box leaves the surface) or putting
 * it down (heavier, contents settle).
 * @param {number} sr @param {() => number} rng @param {boolean} place
 * @returns {Float32Array[]}
 */
function genParcel(sr, rng, place) {
  const n = Math.round(sr * (place ? 0.34 : 0.3));
  const out = new Float32Array(n);
  if (place) {
    addSweep(out, sr, 0, 0.16, 150, 78, 0.4, 0.003, 0.032);
    addMode(out, sr, 0, 185, 0.6, 0.035, 0.002);
    addMode(out, sr, 0, 292, 0.45, 0.024, 0.0015);
    addMode(out, sr, 0, 455, 0.28, 0.015, 0.001);
    mix(out, burst(sr, rng, 300, 0.7, LP, 0.002, 0.024), 2.4);
    mix(out, burst(sr, rng, 800, 0.7, LP, 0.0015, 0.016), 2.6);
    const settle = mul(band(n, sr, rng, 2400, 0.7, BP), crackle(n, sr, rng, 240, 0.004));
    mix(out, envAD(settle, sr, 0.02, 0.01, 0.04), 0.25);
  } else {
    const slide = mul(band(n, sr, rng, 1300, 0.6, BP), crackle(n, sr, rng, 500, 0.003), 0.4);
    mix(out, envTrap(slide, sr, 0, 0.05, 0.02, 0.1), 0.7);
    const t = 0.07;
    addMode(out, sr, t, 205, 0.6, 0.03, 0.003);
    addMode(out, sr, t, 330, 0.4, 0.022, 0.002);
    addMode(out, sr, t, 520, 0.2, 0.014, 0.0015);
    mix(out, burst(sr, rng, 700, 0.7, LP, 0.003, 0.018), 0.9, Math.round(t * sr));
  }
  return finish(out, sr, 0.003, 0.06, 0.7);
}

/** Camera shutter: two mechanical clicks with the mirror travelling in between. @type {Generator} */
function genShutter(sr, rng) {
  const n = Math.round(sr * 0.24);
  const out = new Float32Array(n);
  for (let c = 0; c < 2; c++) {
    const t = 0.004 + c * 0.078;
    const a = 1 - c * 0.15;
    const k = 1 - c * 0.14;
    addMode(out, sr, t, 2250 * k, 0.45 * a, 0.007);
    addMode(out, sr, t, 3720 * k, 0.3 * a, 0.005);
    addMode(out, sr, t, 5150 * k, 0.18 * a, 0.0035);
    addMode(out, sr, t, 430 * k, 0.5 * a, 0.012, 0.0008);
    addMode(out, sr, t, 810 * k, 0.3 * a, 0.009, 0.0005);
    mix(out, burst(sr, rng, 3400, 0.6, BP, 0.0003, 0.0035), 0.9 * a, Math.round(t * sr));
  }
  mix(out, envTrap(band(n, sr, rng, 1500, 1.5, BP), sr, 0.012, 0.015, 0.03, 0.025), 0.12);
  return finish(out, sr, 0.001, 0.05, 0.7);
}

// ---------------------------------------------------------------------------------------------
// Interface tones
// ---------------------------------------------------------------------------------------------

/** Very soft tick. @type {Generator} */
function genUiClick(sr) {
  const out = new Float32Array(Math.round(sr * 0.06));
  addMode(out, sr, 0.001, 1750, 0.8, 0.0045, 0.0006);
  addMode(out, sr, 0.001, 3100, 0.3, 0.003, 0.0004);
  return finish(out, sr, 0.0005, 0.02, 0.5);
}

/** Soft low blip for menu moves. @type {Generator} */
function genUiSoft(sr) {
  const out = new Float32Array(Math.round(sr * 0.16));
  addSweep(out, sr, 0, 0.15, 352, 330, 0.8, 0.008, 0.04);
  addSweep(out, sr, 0, 0.12, 704, 660, 0.15, 0.008, 0.025);
  return finish(out, sr, 0.002, 0.04, 0.5);
}

/**
 * One glassy chime note: slightly inharmonic partials and a detuned twin that shimmers.
 * @param {Float32Array} out @param {number} sr @param {number} t onset (s)
 * @param {number} f Hz @param {number} amp @param {number} tau decay (s)
 */
function glassNote(out, sr, t, f, amp, tau) {
  addMode(out, sr, t, f, amp, tau, 0.004);
  addMode(out, sr, t, f * 1.003, amp * 0.4, tau * 0.9, 0.004);
  addMode(out, sr, t, f * 2.0, amp * 0.22, tau * 0.55, 0.003);
  addMode(out, sr, t, f * 3.01, amp * 0.1, tau * 0.3, 0.002);
  addMode(out, sr, t, f * 4.23, amp * 0.05, tau * 0.16, 0.001);
}

/** Gentle three-note rising chime (A5, C6, E6) with a little air around it. @type {Generator} */
function genTaskChime(sr) {
  const out = new Float32Array(Math.round(sr * 1.7));
  glassNote(out, sr, 0.005, 880, 0.7, 0.42);
  glassNote(out, sr, 0.165, 1046.5, 0.75, 0.42);
  glassNote(out, sr, 0.325, 1318.5, 0.85, 0.5);
  reverb(out, sr, 1.2, 0.25);
  return finish(out, sr, 0.002, 0.35, 0.7);
}

/** Single soft, warm tone (F4 with a slow beat) for the time-of-day cards. @type {Generator} */
function genPhaseChime(sr) {
  const out = new Float32Array(Math.round(sr * 2.6));
  const f = 349.23;
  addMode(out, sr, 0.005, f, 0.8, 0.85, 0.03);
  addMode(out, sr, 0.005, f + 0.5, 0.2, 0.8, 0.03);
  addMode(out, sr, 0.005, f * 1.5, 0.12, 0.6, 0.04);
  addMode(out, sr, 0.005, f * 2, 0.28, 0.55, 0.02);
  addMode(out, sr, 0.005, f * 3, 0.1, 0.3, 0.012);
  reverb(out, sr, 1.5, 0.3);
  return finish(out, sr, 0.004, 0.6, 0.6);
}

// ---------------------------------------------------------------------------------------------
// Railway, shrine chime
// ---------------------------------------------------------------------------------------------

/** Tone pairs of the electronic crossing bell: frequency (Hz), level. */
const CROSSING_TONES = [
  [700, 0.5],
  [750, 0.5],
  [1400, 0.1],
  [1500, 0.1],
  [2100, 0.035],
  [2250, 0.035]
];
const CROSSING_HITS = 4;
const CROSSING_RATE = 1.3;

/** Railway crossing "kan-kan-kan": two clashing electronic tones, a whole number of hits per loop. @type {Generator} */
function genCrossingBell(sr) {
  const n = Math.round((sr * CROSSING_HITS) / CROSSING_RATE);
  const raw = new Float32Array(n * 2);
  for (let h = 0; h < CROSSING_HITS; h++) {
    const t = (h * n) / CROSSING_HITS / sr;
    for (let k = 0; k < CROSSING_TONES.length; k++) {
      addMode(raw, sr, t, CROSSING_TONES[k][0], CROSSING_TONES[k][1], 0.19, 0.0012);
    }
  }
  return normalize([fold(raw, n)], 0.6);
}

/** Local train passing: approaching rumble, rail-joint clatter while it is alongside, receding. @type {Generator} */
function genTrainPass(sr, rng) {
  const n = Math.round(sr * 9);
  const tc = 4.6;
  const out = new Float32Array(n);
  const src = whiteNoise(n, rng);
  const rumble = svf(src.slice(), sr, 110, 0.7, LP);
  const roar = svf(src.slice(), sr, 330, 0.6, BP);
  const hiss = svf(src.slice(), sr, 1500, 0.5, BP);
  const bright = svf(src, sr, 3600, 0.6, BP);
  const hum = new Float32Array(n);
  addMode(hum, sr, 0, 147, 1, 1e6);
  addMode(hum, sr, 0, 221, 0.5, 1e6);
  addMode(hum, sr, 0, 294, 0.35, 1e6);
  for (let i = 0; i < n; i++) {
    // proximity: 1 while the train is alongside, inverse-distance law before and after
    let u = Math.abs(i / sr - tc) - 1.1;
    u = u > 0 ? u / 0.7 : 0;
    const p = 1 / Math.sqrt(1 + u * u);
    const p2 = p * p;
    out[i] =
      rumble[i] * p * 4 +
      roar[i] * p * (0.4 + 0.6 * p) * 1.6 +
      hiss[i] * p2 * 0.55 +
      bright[i] * p2 * p2 * 0.25 +
      hum[i] * p2 * 0.05;
  }
  // wheel pairs over the rail joints: "ta-tak ... ta-tak", only clear while the train is near
  const clack = burst(sr, rng, 1400, 0.7, BP, 0.0008, 0.012);
  for (let t = tc - 3.2; t < tc + 3.2; t += 0.62) {
    for (let k = 0; k < 2; k++) {
      const tk = t + k * 0.13 + (rng() - 0.5) * 0.01;
      let u = Math.abs(tk - tc) - 1.1;
      u = u > 0 ? u / 0.7 : 0;
      const a = Math.pow(1 + u * u, -1.4) * (0.7 + rng() * 0.3);
      addMode(out, sr, tk, 92, a, 0.045, 0.002);
      addMode(out, sr, tk, 215, a * 0.6, 0.03, 0.001);
      addMode(out, sr, tk, 470, a * 0.3, 0.014);
      mix(out, clack, a * 0.5, Math.round(tk * sr));
    }
  }
  return finish(out, sr, 0.8, 1.4, 0.85);
}

/** Short, soft two-note horn: F4, joined a moment later by A4. @type {Generator} */
function genTrainHorn(sr, rng) {
  const n = Math.round(sr * 1.25);
  const out = new Float32Array(n);
  for (let k = 0; k < 2; k++) {
    const f = k === 0 ? 349.23 : 440;
    const tone = new Float32Array(n);
    for (let h = 1; h <= 9; h++) {
      const fh = f * h;
      const a = 1 / (Math.pow(h, 1.1) * Math.sqrt(1 + Math.pow(fh / 1400, 4)));
      addMode(tone, sr, 0, fh * 0.998, a, 1e6, 0, rng() * TAU);
      addMode(tone, sr, 0, fh * 1.002, a * 0.7, 1e6, 0, rng() * TAU);
    }
    mix(out, envTrap(tone, sr, k * 0.09, 0.07, 0.75 - k * 0.09, 0.3), 0.5);
  }
  mix(out, envTrap(band(n, sr, rng, 1200, 0.6, BP), sr, 0, 0.07, 0.75, 0.3), 0.04);
  return finish(lp1(out, sr, 3000), sr, 0.005, 0.1, 0.6);
}

/** Pings per wind-chime variation. */
const CHIME_PINGS = [1, 2, 3, 2];

/** Glass wind chime (furin): one bell, so every ping has the same pitch and only the strike differs. @type {Generator} */
function genWindChime(sr, rng, v) {
  const pings = CHIME_PINGS[v % 4];
  const out = new Float32Array(Math.round(sr * (2.4 + 0.3 * pings)));
  const tick = burst(sr, rng, 6000, 0.7, HP, 0.0002, 0.0015);
  const f0 = 2637;
  let t = 0.004;
  for (let p = 0; p < pings; p++) {
    const a = p === 0 ? 1 : 0.45 + rng() * 0.5;
    addMode(out, sr, t, f0, a * 0.8, 0.55, 0.0008);
    addMode(out, sr, t, f0 + 3.1, a * 0.45, 0.5, 0.0008);
    addMode(out, sr, t, f0 * 2.71, a * (0.2 + rng() * 0.2), 0.22, 0.0005);
    addMode(out, sr, t, f0 * 2.71 + 5.3, a * 0.12, 0.2, 0.0005);
    addMode(out, sr, t, f0 * 5.18, a * (0.06 + rng() * 0.08), 0.08);
    mix(out, tick, a * 0.25, Math.round(t * sr));
    t += 0.14 + rng() * 0.4;
  }
  return finish(out, sr, 0.0005, 0.5, 0.6);
}

// ---------------------------------------------------------------------------------------------
// Water loops
// ---------------------------------------------------------------------------------------------

/** Thin stream poured into liquid: dense small bubbles over a fluttering hiss. @type {Generator} */
function genPourWater(sr, rng) {
  const sec = 3;
  const n = Math.round(sr * sec);
  const raw = new Float32Array(n + Math.round(sr * 0.12));
  bubbles(raw, sr, rng, 0, sec, 460, 700, 4000, 0.5);
  bubbles(raw, sr, rng, 0, sec, 50, 350, 800, 0.25);
  const out = fold(raw, n);
  const hiss = svf(band(n, sr, rng, 3600, 0.6, BP, true), sr, 1400, 0.7, HP, true);
  mix(out, mul(hiss, periodicLfo(n, rng, [7, 11, 17]), 0.6), 0.22);
  mix(out, mul(band(n, sr, rng, 1500, 0.8, BP, true), periodicLfo(n, rng, [5, 13, 23]), 0.3), 0.18);
  return finishLoop(out, 0.7);
}

/** Kettle at a soft simmer: low blips, the water mass rumbling, a gentle hiss. @type {Generator} */
function genKettle(sr, rng) {
  const sec = 4;
  const n = Math.round(sr * sec);
  const raw = new Float32Array(n + Math.round(sr * 0.2));
  bubbles(raw, sr, rng, 0, sec, 150, 180, 520, 0.6);
  bubbles(raw, sr, rng, 0, sec, 120, 600, 1500, 0.2);
  const out = lp1(fold(raw, n), sr, 1800, true);
  mix(out, mul(band(n, sr, rng, 4800, 0.5, BP, true), periodicLfo(n, rng, [2, 5, 9]), 0.7), 0.3);
  mix(out, mul(band(n, sr, rng, 330, 1.2, BP, true), periodicLfo(n, rng, [3, 7, 12]), 0.5), 0.9);
  return finishLoop(out, 0.6);
}

// ---------------------------------------------------------------------------------------------
// Ambience loops
// ---------------------------------------------------------------------------------------------

/** Soft broadband breeze; gusts get louder and brighter together. @type {Generator} */
function genAmbWind(sr, rng) {
  const n = Math.round(sr * 11);
  const src = whiteNoise(n, rng);
  const low = svf(src.slice(), sr, 260, 0.6, LP, true);
  const mid = svf(src.slice(), sr, 620, 0.7, BP, true);
  const air = svf(src, sr, 1700, 0.6, BP, true);
  const hiss = svf(band(n, sr, rng, 3600, 0.6, BP, true), sr, 1800, 0.7, HP, true);
  const gust = periodicLfo(n, rng, [1, 2, 3, 5]);
  const flutter = periodicLfo(n, rng, [13, 19, 29, 41]);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const g = gust[i] * (0.8 + 0.4 * flutter[i]);
    const g2 = g * g;
    out[i] = low[i] * (1.2 + g) + mid[i] * (0.3 + g2) + air[i] * g2 * g * 0.35 + hiss[i] * g2 * g2 * 0.12;
  }
  return finishLoop(hp1(out, sr, 70, true), 0.6);
}

/** Morning birds: sparrow chirps, a tit, a distant bush warbler and a quick twitter, with outdoor echo. @type {Generator} */
function genAmbBirds(sr, rng) {
  const sec = 12;
  const n = Math.round(sr * sec);
  const raw = new Float32Array(n + Math.round(sr * 2.5));
  // sparrows: "chun, chun-chun" (a falling chirp with one harmonic)
  for (let g = 0; g < 6; g++) {
    const f = 2500 + rng() * 800;
    const a = 0.25 + rng() * 0.35;
    const count = 1 + Math.floor(rng() * 3);
    let t = ((g + rng() * 0.8) / 6) * sec;
    for (let c = 0; c < count; c++) {
      const len = 0.05 + rng() * 0.02;
      addSweep(raw, sr, t, len, f * 1.45, f * 0.85, a, 0.012);
      addSweep(raw, sr, t, len, f * 2.9, f * 1.7, a * 0.25, 0.012);
      t += 0.13 + rng() * 0.12;
    }
  }
  // a tit: "tsu-pii, tsu-pii"
  for (let g = 0; g < 2; g++) {
    const f = 5200 + rng() * 900;
    const a = 0.2 + rng() * 0.15;
    const reps = 2 + Math.floor(rng() * 2);
    let t = ((g + 0.15 + rng() * 0.6) / 2) * sec;
    for (let r = 0; r < reps; r++) {
      addSweep(raw, sr, t, 0.06, f * 1.18, f * 1.2, a, 0.015);
      addSweep(raw, sr, t + 0.1, 0.16, f, f * 0.94, a * 0.9, 0.03);
      t += 0.36;
    }
  }
  // bush warbler: a long swelling whistle, then the quick three-part flourish
  const w = 1650 + rng() * 150;
  const tw = 2 + rng() * 6;
  addSweep(raw, sr, tw, 0.95, w, w * 1.02, 0.4, 0.3);
  addSweep(raw, sr, tw + 1.0, 0.07, w * 1.3, w * 2.0, 0.45, 0.02);
  addSweep(raw, sr, tw + 1.09, 0.1, w * 2.6, w * 1.6, 0.5, 0.025);
  addSweep(raw, sr, tw + 1.21, 0.09, w * 1.5, w * 2.4, 0.5, 0.025);
  addSweep(raw, sr, tw + 1.29, 0.12, w * 2.4, w * 1.75, 0.45, 0.03);
  // a white-eye's quick, quiet twitter
  for (let g = 0; g < 2; g++) {
    const a = 0.1 + rng() * 0.1;
    const notes = 5 + Math.floor(rng() * 5);
    let t = ((g + 0.4 + rng() * 0.5) / 2) * sec;
    for (let k = 0; k < notes; k++) {
      const f = 4300 + rng() * 2200;
      addSweep(raw, sr, t, 0.03 + rng() * 0.03, f, f * (0.75 + rng() * 0.6), a, 0.01);
      t += 0.06 + rng() * 0.05;
    }
  }
  reverb(raw, sr, 0.9, 0.35);
  return finishLoop(fold(lp1(raw, sr, 7000), n), 0.6);
}

/** Insect singers of the afternoon chorus: band centre (Hz), resonance, tymbal pulse rate (Hz), level. */
const CICADAS = [
  [4600, 4, 53, 0.9],
  [5600, 5, 67, 0.55],
  [3800, 6, 41, 0.4]
];

/** Afternoon insects: a soft sizzling chorus, each singer pulsing and slowly swelling in and out. @type {Generator} */
function genAmbCicada(sr, rng) {
  const n = Math.round(sr * 8);
  const out = new Float32Array(n);
  for (let s = 0; s < CICADAS.length; s++) {
    const [fc, q, pulseHz, level] = CICADAS[s];
    const voice = svf(band(n, sr, rng, fc, q, BP, true), sr, fc * 1.03, q, BP, true);
    const swell = periodicLfo(n, rng, [1, 2, 3]);
    const pulse = addSine(new Float32Array(n), Math.round((pulseHz * n) / sr), rng() * TAU, 0.5);
    for (let i = 0; i < n; i++) {
      const p = 0.5 + pulse[i];
      out[i] += voice[i] * level * (0.3 + 0.7 * p * p) * (0.4 + 0.6 * swell[i]);
    }
  }
  return finishLoop(lp1(out, sr, 6500, true), 0.5);
}

/** Dusk: three field crickets chirping in short pulse groups and a bell cricket's long trills. @type {Generator} */
function genAmbCrickets(sr, rng) {
  const sec = 9;
  const n = Math.round(sr * sec);
  const raw = new Float32Array(n + Math.round(sr * 1.5));
  const singers = [
    [4150, 19, 0.5],
    [4620, 15, 0.32],
    [4980, 23, 0.2]
  ];
  for (let s = 0; s < singers.length; s++) {
    const [f, chirps, level] = singers[s];
    const offset = rng();
    for (let c = 0; c < chirps; c++) {
      const t = ((c + offset + (rng() - 0.5) * 0.25) / chirps) * sec;
      const pulses = rng() < 0.4 ? 4 : 3;
      for (let p = 0; p < pulses; p++) {
        addSweep(raw, sr, t + p * 0.021, 0.014, f * 0.985, f * 1.01, level * (0.7 + (0.3 * p) / pulses), 0.004);
      }
    }
  }
  for (let k = 0; k < 3; k++) {
    const t = ((k + rng() * 0.5) / 3) * sec;
    const pulses = Math.round((0.7 + rng() * 0.4) * 29);
    for (let p = 0; p < pulses; p++) {
      const a = 0.3 * Math.sqrt(Math.sin((Math.PI * (p + 0.5)) / pulses));
      addSweep(raw, sr, t + p / 29, 0.024, 3850, 3900, a, 0.008);
    }
  }
  return finishLoop(fold(raw, n), 0.5);
}

/** Babbling stream: many small bubbles, deeper glugs between stones, a soft rush underneath. @type {Generator} */
function genAmbRiver(sr, rng) {
  const sec = 8.5;
  const n = Math.round(sr * sec);
  const raw = new Float32Array(n + Math.round(sr * 0.15));
  bubbles(raw, sr, rng, 0, sec, 1200, 520, 3400, 0.5);
  bubbles(raw, sr, rng, 0, sec, 90, 230, 500, 0.22);
  const out = fold(raw, n);
  const rush = svf(band(n, sr, rng, 1700, 0.45, BP, true), sr, 450, 0.7, HP, true);
  mix(out, mul(rush, periodicLfo(n, rng, [3, 7, 13, 19]), 0.7), 0.3);
  mix(out, mul(band(n, sr, rng, 760, 2.2, BP, true), periodicLfo(n, rng, [17, 29, 43, 61]), 0.2), 0.3);
  return finishLoop(out, 0.6);
}

/** Slow distant waves: two swells per loop of different size, a quick rise and a long retreat. @type {Generator} */
function genAmbSea(sr, rng) {
  const n = Math.round(sr * 12);
  const src = whiteNoise(n, rng);
  const deep = svf(src.slice(), sr, 240, 0.6, LP, true);
  const body = svf(src, sr, 560, 0.5, BP, true);
  const foam = svf(band(n, sr, rng, 1500, 0.5, BP, true), sr, 700, 0.7, HP, true);
  // phase-locked harmonics give a sawtooth-like swell: fast rise, slow fall
  const ph = rng() * TAU;
  const saw = new Float32Array(n);
  addSine(saw, 2, ph, 1);
  addSine(saw, 4, ph * 2, 0.5);
  addSine(saw, 6, ph * 3, 0.33);
  const size = addSine(new Float32Array(n), 1, rng() * TAU, 1);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0.5 + saw[i] * 0.33;
    s = (s < 0 ? 0 : s > 1 ? 1 : s) * (0.86 + 0.14 * size[i]);
    const s2 = s * s;
    out[i] = deep[i] * (0.35 + 0.65 * s) * 1.8 + body[i] * (0.12 + 0.88 * s2) * 1.5 + foam[i] * s2 * s * 0.4;
  }
  return finishLoop(out, 0.6);
}

/** Very quiet distant village: low rumble, a little moving air, a faint transformer hum. @type {Generator} */
function genAmbVillage(sr, rng) {
  const n = Math.round(sr * 10);
  const src = whiteNoise(n, rng);
  const out = svf(src.slice(), sr, 220, 0.6, LP, true);
  for (let i = 0; i < n; i++) out[i] *= 1.6;
  mix(out, mul(svf(src, sr, 560, 0.5, BP, true), periodicLfo(n, rng, [1, 3, 4]), 0.5), 0.45);
  addSine(out, Math.round((100 * n) / sr), rng() * TAU, 0.012);
  addSine(out, Math.round((200 * n) / sr), rng() * TAU, 0.006);
  return finishLoop(out, 0.5);
}

// ---------------------------------------------------------------------------------------------
// Music
// ---------------------------------------------------------------------------------------------

/** Loop length: 12 bars of 4 s (60 BPM); one chord every two bars. */
const MUSIC_SEC = 48;
const CHORD_SEC = 8;
/** Pad voicings (MIDI notes, bass first): Fmaj7, Dm7, Bbmaj7, C6/9, Am7, Bbmaj9. */
const PAD_CHORDS = [
  [41, 48, 52, 57],
  [50, 53, 57, 60],
  [46, 50, 53, 57],
  [48, 55, 57, 62],
  [45, 52, 55, 60],
  [46, 53, 57, 60]
];
/** The pad is rendered at sampleRate / PAD_DECIMATE. */
const PAD_DECIMATE = 3;
/** Piano part, F major pentatonic over the chords: [time in the loop (s), MIDI note, velocity]. */
const PIANO_NOTES = [
  [0, 53, 0.42], [0.03, 69, 0.5], [1.5, 72, 0.4], [3, 76, 0.36], [4.5, 74, 0.3], [6, 69, 0.3],
  [8, 50, 0.42], [8.03, 65, 0.46], [9.5, 69, 0.4], [11, 76, 0.36], [13, 72, 0.3], [14.5, 69, 0.26],
  [16, 46, 0.42], [16.03, 62, 0.46], [17.5, 65, 0.4], [19, 69, 0.4], [20.5, 74, 0.34], [22.5, 72, 0.3],
  [24, 48, 0.42], [24.03, 67, 0.46], [25.5, 69, 0.36], [27, 74, 0.4], [29, 76, 0.3], [30.5, 79, 0.27],
  [32, 45, 0.42], [32.03, 64, 0.46], [33.5, 67, 0.36], [35, 72, 0.4], [36.5, 76, 0.33], [38.5, 74, 0.28],
  [40, 46, 0.42], [40.03, 62, 0.42], [41.5, 69, 0.38], [43, 72, 0.4], [44.5, 77, 0.3], [46.5, 67, 0.25]
];

/**
 * Soft piano-like note: a few slightly inharmonic partials (felt-hammer spectrum), a gentle
 * attack and a long decay, panned by pitch (the stereo reverb adds the width).
 * @param {Float32Array} left @param {Float32Array} right @param {number} sr
 * @param {() => number} rng @param {number} t onset (s) @param {number} midi note
 * @param {number} vel velocity 0..1
 */
function pianoNote(left, right, sr, rng, t, midi, vel) {
  const f = 440 * Math.pow(2, (midi - 69) / 12);
  const tau0 = 1.7 * Math.sqrt(261.6 / f);
  const partials = f < 300 ? 6 : f < 600 ? 5 : 4;
  const pan = Math.max(-0.5, Math.min(0.5, (midi - 62) / 36)) + (rng() - 0.5) * 0.2;
  const gl = Math.cos(((pan + 1) * Math.PI) / 4);
  const gr = Math.sin(((pan + 1) * Math.PI) / 4);
  for (let k = 1; k <= partials; k++) {
    const fk = f * k * Math.sqrt(1 + 0.00035 * k * k);
    const strike = 0.45 + 0.55 * Math.abs(Math.sin((Math.PI * k) / 8.3));
    const a = (vel * strike) / Math.pow(k, 1.6 + (1 - vel) * 0.9);
    const tau = tau0 / (1 + 0.45 * (k - 1));
    addModeStereo(left, right, sr, t, fk, a * gl, a * gr, tau, 0.012 / k, rng() * TAU);
  }
  const thump = burst(sr, rng, 600, 0.7, LP, 0.004, 0.02);
  mix(left, thump, vel * gl * 0.25, Math.round(t * sr));
  mix(right, thump, vel * gr * 0.25, Math.round(t * sr));
}

/**
 * One warm pad chord: it swells in, holds for the chord's two bars and releases under the next
 * one. Every note has a detuned twin (slow chorus) and the channels drift against each other.
 * @param {Float32Array} left @param {Float32Array} right @param {number} sr
 * @param {() => number} rng @param {number} t onset (s) @param {number[]} notes MIDI notes, bass first
 */
function padChord(left, right, sr, rng, t, notes) {
  // the pad only has partials below 1 kHz: it is synthesised at a third of the sample rate
  // and interpolated while its envelope is applied
  const len = Math.round(sr * 12.5);
  const low = sr / PAD_DECIMATE;
  const l = new Float32Array(Math.ceil(len / PAD_DECIMATE) + 2);
  const r = new Float32Array(l.length);
  for (let j = 0; j < notes.length; j++) {
    const f = 440 * Math.pow(2, (notes[j] - 69) / 12);
    const bass = j === 0;
    const harmonics = bass ? 3 : 2;
    for (let h = 1; h <= harmonics; h++) {
      const a = (bass ? 0.4 : 0.5) / Math.pow(h, bass ? 1.0 : 2.2);
      addMode(l, low, 0, f * h * 0.9991, a, 1e6, 0, rng() * TAU);
      addMode(r, low, 0, f * h * 1.0009, a, 1e6, 0, rng() * TAU);
    }
    addMode(l, low, 0, f * 1.0022, 0.3, 1e6, 0, rng() * TAU);
    addMode(r, low, 0, f * 0.9978, 0.3, 1e6, 0, rng() * TAU);
  }
  const n0 = Math.round(t * sr);
  const swell = Math.round(sr * 3.5);
  const release = Math.round(sr * CHORD_SEC);
  for (let i = 0; i < len; i++) {
    let u = 1;
    if (i < swell) u = i / swell;
    else if (i >= release) u = (len - 1 - i) / (len - release);
    const e = u * u * (3 - 2 * u) * 0.08;
    const pos = i / PAD_DECIMATE;
    const j = pos | 0;
    const frac = pos - j;
    left[n0 + i] += (l[j] + (l[j + 1] - l[j]) * frac) * e;
    right[n0 + i] += (r[j] + (r[j + 1] - r[j]) * frac) * e;
  }
}

/** Slow, sparse piano notes over a warm pad (F major, maj7/pentatonic mood), stereo, seamless. @type {Generator} */
function genMusicPad(sr, rng) {
  const n = Math.round(sr * MUSIC_SEC);
  const rawLen = n + Math.round(sr * 16);
  const left = new Float32Array(rawLen);
  const right = new Float32Array(rawLen);
  for (let c = 0; c < PAD_CHORDS.length; c++) padChord(left, right, sr, rng, c * CHORD_SEC, PAD_CHORDS[c]);
  for (let k = 0; k < PIANO_NOTES.length; k++) {
    const [t, midi, vel] = PIANO_NOTES[k];
    const downbeat = t % CHORD_SEC < 0.1;
    // leave some air: now and then a passing note stays silent; timing and touch are humanised
    if (!downbeat && rng() < 0.14) continue;
    const when = downbeat ? t : t + (rng() - 0.5) * 0.06;
    pianoNote(left, right, sr, rng, when, midi, vel * (0.85 + rng() * 0.3));
  }
  // the reverb runs on the unfolded buffers, so its tail also wraps around the loop point
  reverb(left, sr, 2.6, 0.3, 0);
  reverb(right, sr, 2.6, 0.3, 0.9);
  return normalize([fold(left, n), fold(right, n)], 0.7);
}

// ---------------------------------------------------------------------------------------------
// Catalogue
// ---------------------------------------------------------------------------------------------

/**
 * @typedef {object} SoundDef
 * @property {'sfx'|'ambience'|'music'} bus default mixer bus
 * @property {boolean} loop
 * @property {number} variations number of rendered variations (>= 1)
 * @property {number} sampleRate
 * @property {1|2} channels
 * @property {number} gain default playback gain
 * @property {number} [refDistance] distance (m) of full level when played spatially
 * @property {number} [pitchVar] random playback-rate spread (+/- fraction) applied per play
 * @property {Generator} generate pure synthesis function
 */

/** Every sound of the game, keyed by id. @type {Readonly<Record<string, SoundDef>>} */
export const SOUND_DEFS = Object.freeze({
  step_asphalt: { bus: 'sfx', loop: false, variations: 4, sampleRate: SR, channels: 1, gain: 0.42, refDistance: 1.5, pitchVar: 0.05, generate: genStepAsphalt },
  step_gravel: { bus: 'sfx', loop: false, variations: 4, sampleRate: SR, channels: 1, gain: 0.4, refDistance: 1.5, pitchVar: 0.05, generate: genStepGravel },
  step_wood: { bus: 'sfx', loop: false, variations: 4, sampleRate: SR, channels: 1, gain: 0.45, refDistance: 1.5, pitchVar: 0.04, generate: genStepWood },
  step_grass: { bus: 'sfx', loop: false, variations: 4, sampleRate: SR, channels: 1, gain: 0.38, refDistance: 1.5, pitchVar: 0.06, generate: genStepGrass },
  step_stone: { bus: 'sfx', loop: false, variations: 4, sampleRate: SR, channels: 1, gain: 0.42, refDistance: 1.5, pitchVar: 0.04, generate: genStepStone },
  door_slide: { bus: 'sfx', loop: false, variations: 1, sampleRate: SR, channels: 1, gain: 0.5, refDistance: 2.5, generate: genDoorSlide },
  cup_clink: { bus: 'sfx', loop: false, variations: 2, sampleRate: SR, channels: 1, gain: 0.4, refDistance: 1.2, pitchVar: 0.03, generate: genCupClink },
  pour_water: { bus: 'sfx', loop: true, variations: 1, sampleRate: SR, channels: 1, gain: 0.35, refDistance: 1.2, generate: genPourWater },
  kettle: { bus: 'sfx', loop: true, variations: 1, sampleRate: SR_LO, channels: 1, gain: 0.3, refDistance: 1.5, generate: genKettle },
  drip: { bus: 'sfx', loop: false, variations: 3, sampleRate: SR, channels: 1, gain: 0.4, refDistance: 1.2, pitchVar: 0.06, generate: genDrip },
  splash: { bus: 'sfx', loop: false, variations: 1, sampleRate: SR, channels: 1, gain: 0.45, refDistance: 2, pitchVar: 0.05, generate: genSplash },
  steam_puff: { bus: 'sfx', loop: false, variations: 1, sampleRate: SR, channels: 1, gain: 0.35, refDistance: 1.5, pitchVar: 0.05, generate: genSteamPuff },
  broom_sweep: { bus: 'sfx', loop: false, variations: 3, sampleRate: SR, channels: 1, gain: 0.4, refDistance: 2, pitchVar: 0.05, generate: genBroomSweep },
  leaf_rustle: { bus: 'sfx', loop: false, variations: 3, sampleRate: SR, channels: 1, gain: 0.35, refDistance: 2, pitchVar: 0.08, generate: genLeafRustle },
  bell_shrine: { bus: 'sfx', loop: false, variations: 1, sampleRate: SR_LO, channels: 1, gain: 0.7, refDistance: 6, generate: genBellShrine },
  bell_rope: { bus: 'sfx', loop: false, variations: 1, sampleRate: SR, channels: 1, gain: 0.4, refDistance: 2, pitchVar: 0.04, generate: genBellRope },
  bird_flap: { bus: 'sfx', loop: false, variations: 1, sampleRate: SR, channels: 1, gain: 0.5, refDistance: 5, pitchVar: 0.05, generate: genBirdFlap },
  lantern_light: { bus: 'sfx', loop: false, variations: 1, sampleRate: SR, channels: 1, gain: 0.4, refDistance: 1.5, pitchVar: 0.04, generate: genLanternLight },
  parcel_pick: { bus: 'sfx', loop: false, variations: 1, sampleRate: SR, channels: 1, gain: 0.4, refDistance: 1.5, pitchVar: 0.05, generate: (sr, rng) => genParcel(sr, rng, false) },
  parcel_place: { bus: 'sfx', loop: false, variations: 1, sampleRate: SR, channels: 1, gain: 0.5, refDistance: 1.5, pitchVar: 0.05, generate: (sr, rng) => genParcel(sr, rng, true) },
  shutter: { bus: 'sfx', loop: false, variations: 1, sampleRate: SR, channels: 1, gain: 0.45, generate: genShutter },
  ui_click: { bus: 'sfx', loop: false, variations: 1, sampleRate: SR, channels: 1, gain: 0.25, generate: genUiClick },
  ui_soft: { bus: 'sfx', loop: false, variations: 1, sampleRate: SR, channels: 1, gain: 0.3, generate: genUiSoft },
  task_chime: { bus: 'sfx', loop: false, variations: 1, sampleRate: SR, channels: 1, gain: 0.4, generate: genTaskChime },
  phase_chime: { bus: 'sfx', loop: false, variations: 1, sampleRate: SR, channels: 1, gain: 0.4, generate: genPhaseChime },
  crossing_bell: { bus: 'sfx', loop: true, variations: 1, sampleRate: SR, channels: 1, gain: 0.3, refDistance: 8, generate: genCrossingBell },
  train_pass: { bus: 'sfx', loop: false, variations: 1, sampleRate: SR_LO, channels: 1, gain: 0.9, refDistance: 10, generate: genTrainPass },
  train_horn: { bus: 'sfx', loop: false, variations: 1, sampleRate: SR, channels: 1, gain: 0.45, refDistance: 12, generate: genTrainHorn },
  wind_chime: { bus: 'sfx', loop: false, variations: 4, sampleRate: SR, channels: 1, gain: 0.3, refDistance: 3, generate: genWindChime },
  amb_wind: { bus: 'ambience', loop: true, variations: 1, sampleRate: SR_LO, channels: 1, gain: 0.5, generate: genAmbWind },
  amb_birds: { bus: 'ambience', loop: true, variations: 1, sampleRate: SR_LO, channels: 1, gain: 0.4, generate: genAmbBirds },
  amb_cicada: { bus: 'ambience', loop: true, variations: 1, sampleRate: SR_LO, channels: 1, gain: 0.2, generate: genAmbCicada },
  amb_crickets: { bus: 'ambience', loop: true, variations: 1, sampleRate: SR_LO, channels: 1, gain: 0.25, generate: genAmbCrickets },
  amb_river: { bus: 'ambience', loop: true, variations: 1, sampleRate: SR_LO, channels: 1, gain: 0.55, generate: genAmbRiver },
  amb_sea: { bus: 'ambience', loop: true, variations: 1, sampleRate: SR_LO, channels: 1, gain: 0.5, generate: genAmbSea },
  amb_village: { bus: 'ambience', loop: true, variations: 1, sampleRate: SR_LO, channels: 1, gain: 0.35, generate: genAmbVillage },
  music_pad: { bus: 'music', loop: true, variations: 1, sampleRate: SR_LO, channels: 2, gain: 0.6, generate: genMusicPad }
});

/**
 * Ids of all sounds, in catalogue order.
 * @returns {string[]}
 */
export function listSoundIds() {
  return Object.keys(SOUND_DEFS);
}

/**
 * FNV-1a hash of a sound id, so that every sound draws from its own random stream.
 * @param {string} id
 * @returns {number} unsigned 32-bit hash
 */
function hashId(id) {
  let h = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

/**
 * Synthesise one variation of a sound. Deterministic for a given (id, variationIndex, seed).
 * @param {string} id sound id (see listSoundIds)
 * @param {number} [variationIndex] wrapped into the sound's variation count
 * @param {number} [seed] integer seed
 * @returns {{sampleRate:number, channels:Float32Array[]}|null} samples in [-1, 1], or null for an unknown id
 */
export function renderSound(id, variationIndex = 0, seed = 1) {
  if (!Object.hasOwn(SOUND_DEFS, id)) return null;
  const def = SOUND_DEFS[id];
  const v = (((variationIndex | 0) % def.variations) + def.variations) % def.variations;
  const rng = makeRng((hashId(id) ^ Math.imul(seed | 0, 0x9e3779b1) ^ Math.imul(v + 1, 0x85ebca6b)) >>> 0);
  return { sampleRate: def.sampleRate, channels: def.generate(def.sampleRate, rng, v) };
}
