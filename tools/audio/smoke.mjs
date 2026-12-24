/**
 * Audio smoke test (Node, no browser): renders every sound id and every variation from
 * src/audio/Sfx.js and checks the samples.
 *   node tools/audio/smoke.mjs [--seed=n] [--wav=dir] [--strict-time]
 * Checks per variation: non-empty, all samples finite, 0.02 <= peak <= 1.0, catalogue metadata
 * matches (channels, sample rate), one-shots start and end near zero, loops have a small seam
 * between the last and the first sample. Rendering must be deterministic and variations must
 * differ. Prints a table (id, variations, seconds, peak, RMS, MB, ms) with totals and exits
 * non-zero on any failure. --wav writes 16-bit WAV files for listening; --strict-time turns the
 * generation-time budget from a warning into a failure.
 */
import fs from 'node:fs';
import path from 'node:path';
import { SOUND_DEFS, listSoundIds, renderSound } from '../../src/audio/Sfx.js';

const LIMITS = { peakMax: 1.0, peakMin: 0.02, edge: 0.02, seam: 0.08, totalMb: 25, totalMs: 2000 };
const BUSES = ['sfx', 'ambience', 'music'];

/**
 * Read a --name=value command line option.
 * @param {string} name @param {string} fallback
 * @returns {string}
 */
function arg(name, fallback) {
  const a = process.argv.find((x) => x.startsWith(`--${name}=`));
  return a ? a.slice(name.length + 3) : fallback;
}

/**
 * Measure one rendered variation.
 * @param {Float32Array[]} channels
 * @returns {{length:number, peak:number, rms:number, finite:boolean, edge:number, seam:number}}
 */
function analyse(channels) {
  let peak = 0;
  let sum = 0;
  let count = 0;
  let finite = true;
  let edge = 0;
  let seam = 0;
  for (const ch of channels) {
    const n = ch.length;
    for (let i = 0; i < n; i++) {
      const v = ch[i];
      if (!Number.isFinite(v)) finite = false;
      const a = Math.abs(v);
      if (a > peak) peak = a;
      sum += v * v;
    }
    count += n;
    if (n > 0) {
      edge = Math.max(edge, Math.abs(ch[0]), Math.abs(ch[n - 1]));
      seam = Math.max(seam, Math.abs(ch[0] - ch[n - 1]));
    }
  }
  return { length: channels.length ? channels[0].length : 0, peak, rms: count ? Math.sqrt(sum / count) : 0, finite, edge, seam };
}

/**
 * Compare two renders sample by sample.
 * @param {Float32Array[]} a @param {Float32Array[]} b
 * @returns {boolean} true when identical
 */
function sameSamples(a, b) {
  if (a.length !== b.length) return false;
  for (let c = 0; c < a.length; c++) {
    if (a[c].length !== b[c].length) return false;
    for (let i = 0; i < a[c].length; i++) if (a[c][i] !== b[c][i]) return false;
  }
  return true;
}

/**
 * Write a 16-bit PCM WAV file.
 * @param {string} file @param {Float32Array[]} channels @param {number} sampleRate
 */
function writeWav(file, channels, sampleRate) {
  const n = channels[0].length;
  const nc = channels.length;
  const buf = Buffer.alloc(44 + n * nc * 2);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + n * nc * 2, 4);
  buf.write('WAVEfmt ', 8);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(nc, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * nc * 2, 28);
  buf.writeUInt16LE(nc * 2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(n * nc * 2, 40);
  let o = 44;
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < nc; c++) {
      buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, channels[c][i])) * 32767), o);
      o += 2;
    }
  }
  fs.writeFileSync(file, buf);
}

const seed = Number(arg('seed', '20260424'));
const wavDir = arg('wav', '');
const strictTime = process.argv.includes('--strict-time');
if (wavDir) fs.mkdirSync(wavDir, { recursive: true });

const failures = [];
const rows = [];
let totalBytes = 0;
let totalMs = 0;

for (const id of listSoundIds()) {
  const def = SOUND_DEFS[id];
  const fail = (msg) => failures.push(`${id}: ${msg}`);
  if (!BUSES.includes(def.bus)) fail(`unknown bus "${def.bus}"`);
  if (typeof def.loop !== 'boolean') fail('loop is not a boolean');
  if (!Number.isInteger(def.variations) || def.variations < 1) fail('variations must be an integer >= 1');
  if (!(def.gain > 0 && def.gain <= 1)) fail(`gain ${def.gain} outside (0, 1]`);
  if (typeof def.generate !== 'function') fail('generate is not a function');

  const row = { id, variations: def.variations, secMin: Infinity, secMax: 0, peak: 0, rms: 0, bytes: 0, ms: 0 };
  let first = null;
  for (let v = 0; v < def.variations; v++) {
    const t0 = performance.now();
    const r = renderSound(id, v, seed);
    const ms = performance.now() - t0;
    row.ms += ms;
    const tag = def.variations > 1 ? `[${v}] ` : '';
    if (!r || !Array.isArray(r.channels) || r.channels.length === 0) {
      fail(`${tag}renderSound returned no channels`);
      continue;
    }
    if (r.sampleRate !== def.sampleRate) fail(`${tag}sample rate ${r.sampleRate} != catalogue ${def.sampleRate}`);
    if (r.channels.length !== def.channels) fail(`${tag}${r.channels.length} channels != catalogue ${def.channels}`);
    if (r.channels.some((ch) => !(ch instanceof Float32Array))) fail(`${tag}channel is not a Float32Array`);
    if (r.channels.some((ch) => ch.length !== r.channels[0].length)) fail(`${tag}channels differ in length`);
    const a = analyse(r.channels);
    if (a.length === 0) fail(`${tag}empty`);
    if (!a.finite) fail(`${tag}contains NaN or Infinity`);
    if (a.peak > LIMITS.peakMax) fail(`${tag}peak ${a.peak.toFixed(3)} > ${LIMITS.peakMax}`);
    if (a.peak < LIMITS.peakMin) fail(`${tag}peak ${a.peak.toFixed(4)} < ${LIMITS.peakMin} (silent)`);
    if (def.loop) {
      if (a.seam >= LIMITS.seam) fail(`${tag}loop seam |last - first| = ${a.seam.toFixed(4)} >= ${LIMITS.seam}`);
    } else if (a.edge >= LIMITS.edge) {
      fail(`${tag}one-shot does not start/end near zero (|x| = ${a.edge.toFixed(4)})`);
    }
    if (v === 0) {
      first = r.channels;
      if (a.length < 150000 && !sameSamples(first, renderSound(id, 0, seed).channels)) fail('rendering is not deterministic');
    } else if (first && sameSamples(first, r.channels)) {
      fail(`${tag}identical to variation 0`);
    }
    const sec = a.length / r.sampleRate;
    row.secMin = Math.min(row.secMin, sec);
    row.secMax = Math.max(row.secMax, sec);
    row.peak = Math.max(row.peak, a.peak);
    row.rms += a.rms / def.variations;
    row.bytes += a.length * r.channels.length * 4;
    if (wavDir) writeWav(path.join(wavDir, def.variations > 1 ? `${id}_${v}.wav` : `${id}.wav`), r.channels, r.sampleRate);
  }
  totalBytes += row.bytes;
  totalMs += row.ms;
  rows.push(row);
}

if (renderSound('no_such_sound', 0, seed) !== null) failures.push('renderSound must return null for an unknown id');

const MB = 1024 * 1024;
const pad = (s, w) => String(s).padEnd(w);
const num = (x, w, d) => x.toFixed(d).padStart(w);
console.log(`${pad('id', 15)}${pad('var', 5)}${pad('seconds', 13)}${pad('  peak', 8)}${pad('   rms', 8)}${pad('     MB', 9)}${pad('     ms', 8)}`);
for (const r of rows) {
  const sec = r.secMax - r.secMin < 0.005 ? r.secMax.toFixed(2) : `${r.secMin.toFixed(2)}-${r.secMax.toFixed(2)}`;
  console.log(`${pad(r.id, 15)}${pad(r.variations, 5)}${pad(sec, 13)}${num(r.peak, 6, 3)}  ${num(r.rms, 6, 4)}  ${num(r.bytes / MB, 7, 3)}  ${num(r.ms, 6, 1)}`);
}
const totalMb = totalBytes / MB;
console.log(`\n${rows.length} sounds, ${rows.reduce((s, r) => s + r.variations, 0)} variations, ${totalMb.toFixed(2)} MB of Float32 data, generated in ${totalMs.toFixed(0)} ms`);

if (totalMb > LIMITS.totalMb) failures.push(`total ${totalMb.toFixed(2)} MB exceeds the ${LIMITS.totalMb} MB budget`);
if (totalMs > LIMITS.totalMs) {
  const msg = `generation took ${totalMs.toFixed(0)} ms (budget ${LIMITS.totalMs} ms)`;
  if (strictTime) failures.push(msg);
  else console.log(`WARNING: ${msg}`);
}
if (wavDir) console.log(`WAV files written to ${path.resolve(wavDir)}`);

if (failures.length) {
  console.error(`\nFAILED (${failures.length}):`);
  for (const f of failures) console.error(`  - ${f}`);
  process.exitCode = 1;
} else {
  console.log('OK: all checks passed');
}
