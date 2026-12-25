import { hash2, gnoise } from '../core/Noise.js';
import { SPECIES_IDS } from '../render/Foliage.js';
import { R } from './Land.js';
import { LAKE_LEVEL, behindDamXZ, inLakeBox } from './waterlines.js';
import { underDam } from './Decks.js';
const S = Object.fromEntries(SPECIES_IDS.map((k, i) => [k, i]));
/** Species mix by region: [id, weight, minScale, maxScale]. */
const MIX = { [R.hillside]: [['broadA', 3, 0.7, 1.1], ['sakuraA', 3, 0.8, 1.1], ['broadB', 3, 0.7, 1.1], ['bamboo', 1.4, 0.8, 1.05], ['sakuraB', 1, 0.8, 1.05]], [R.riverside]: [['sakuraA', 4, 0.8, 1.15], ['broadB', 3, 0.8, 1.1], ['sakuraB', 2, 0.8, 1.1]], [R.terraces]: [['broadA', 3, 0.7, 1.1], ['bamboo', 2.4, 0.8, 1.1], ['broadB', 3, 0.7, 1.1], ['cedarB', 1.6, 0.6, 0.9], ['sakuraB', 1, 0.8, 1.05]], [R.cedar]: [['cedarA', 7, 0.8, 1.25], ['cedarB', 5, 0.75, 1.2], ['broadA', 0.6, 0.7, 1]], [R.reservoir]: [['broadA', 3, 0.8, 1.2], ['cedarB', 3, 0.7, 1.05], ['broadB', 3, 0.8, 1.2], ['sakuraB', 1.2, 0.8, 1.1], ['cedarA', 1.4, 0.7, 1]], [R.coast]: [['pine', 6, 0.8, 1.35], ['broadB', 2, 0.7, 1.0], ['broadA', 1.4, 0.7, 1.0]], [R.tea]: [['broadA', 3, 0.7, 1.05], ['cedarB', 2, 0.6, 0.95], ['broadB', 3, 0.7, 1.1], ['bamboo', 1.2, 0.8, 1.05], ['sakuraA', 0.8, 0.8, 1.1]], [R.ridge]: [['broadA', 3, 0.8, 1.15], ['cedarB', 2.6, 0.7, 1.05], ['sakuraB', 1.7, 0.85, 1.15], ['pine', 1.2, 0.8, 1.2], ['broadB', 2, 0.8, 1.15]] };
const TOT = {}; for (const k in MIX) TOT[k] = MIX[k].reduce((a, m) => a + m[1], 0);
export class Vegetation {
  constructor(terrain, land) { this.t = terrain; this.land = land; this.info = {}; this.l = {}; this.w = new Float32Array(8); }
  _slope(x, z, h) { const e = 1.6, i = this.i2 || (this.i2 = {}); return Math.hypot(this.t.height(x + e, z, i) - h, this.t.height(x, z + e, i) - h) / e; }
  /** Trees for a square block. level 0 = full density, 1 = sparse distant stand-ins. */
  trees(x0, z0, size, level, out) {
    const st = level ? 15 : 5.4, i0 = Math.floor(x0 / st), i1 = Math.ceil((x0 + size) / st), j0 = Math.floor(z0 / st), j1 = Math.ceil((z0 + size) / st);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const a = hash2(i, j, 401 + level), b = hash2(i, j, 402 + level), c = hash2(i, j, 403 + level); const x = (i + 0.12 + 0.76 * a) * st, z = (j + 0.12 + 0.76 * b) * st; if (x < x0 || x >= x0 + size || z < z0 || z >= z0 + size) continue; if (level && c > 0.93) continue; const b0 = this.t.base(x, z); if (b0 < 1.5) continue; const h = this.t.height(x, z, this.info); if (this.info.near < (level ? 7 : 2.4) || this.info.foot < 1.4 || this.info.river > 0.02 || this.info.paddy > 0.05) continue; if (h < LAKE_LEVEL + 0.35 && inLakeBox(x, z, x, z) && !behindDamXZ(x, z)) continue; if (underDam(x, z, h)) continue; const sl = this._slope(x, z, h); if (sl > 1.25) continue; const l = this.land.at(x, z, h, sl, this.info, this.l); if (l.open < 0.5) continue;
      let p = l.forest; if (l.field) { if (l.field.type === 'orchard') { p = 0; if (!level && hash2(i, j, 409) < 0.55) this._put(out, x, h, z, S.sakuraA, 0.5 + 0.12 * a, c); } continue; } const reg = l.region; const dens = reg === R.cedar ? 0.92 : reg === R.coast ? 0.55 : 0.62; if (hash2(i, j, 404) > p * dens) { if (!level && p < 0.25 && sl < 0.6 && l.clear > 0.8 && hash2(i, j, 405) < (reg === R.cedar ? 0.05 : 0.035)) this._put(out, x, h, z, hash2(i, j, 406) < 0.3 && reg !== R.cedar ? S.azalea : S.shrub, 0.8 + 0.9 * c, c); continue; }
      const mix = MIX[reg]; let q = hash2(i, j, 407) * TOT[reg], m = mix[0]; const clump = gnoise(x / 60, z / 60, 408); if (clump > 0.35 && mix.length > 2) q = (q * 0.35 + 0.3 * TOT[reg]) % TOT[reg]; for (const e of mix) { q -= e[1]; if (q <= 0) { m = e; break; } } let s = m[2] + (m[3] - m[2]) * a; if (level) s *= 1.12; if (this.info.near < 5 && !level) s *= 0.82; this._put(out, x, h - 0.12 - sl * 0.22, z, S[m[0]], s, c); }
    return out; }
  _put(out, x, y, z, sp, s, c) { out.push(x, y, z, c * 6.283, s, sp, 0.84 + 0.3 * ((c * 7.13) % 1)); }
  /** Ground cover lookup for the grass field. */
  cover(x, z, dens, o) {
    const b = this.t.base(x, z); if (b < 1.6) return null; const I = this.info; const h = this.t.height(x, z, I); if (I.near < 0.12 || I.foot < 0.05 || underDam(x, z, h)) return null; const s = this.t.surface(x, z, 'foot'); if (s) return null; const e = 0.9; const sl = Math.hypot(this.t.height(x + e, z, this.i3 || (this.i3 = {})) - h, this.t.height(x, z + e, this.i3) - h) / e; if (sl > 1.1) return null; if (h > 220 && h < 236.35 && inLakeBox(x, z, x, z) && !behindDamXZ(x, z)) return null; const l = this.land.at(x, z, h, sl, I, this.l); if (l.open <= 0 && I.near > 0.8 && !(x > 30 && x < 85 && z < -40 && z > -100)) return null; o.y = h - 0.03; o.warm = 0.25 * gnoise(x / 17, z / 17, 95); o.tone = 0.86;
    if (I.riverD < 3.5) { if (I.riverD < 0.6 || dens > 0.42) return null; o.cell = 10; o.h = 1.15; o.w = 1.0; return o; }
    if (I.paddy > 0.45) { if (dens > 0.75) return null; o.cell = 12; o.h = 0.30; o.w = 0.36; o.tone = 1.05; o.y = h; return o; }
    if (l.field) { if (l.field.type === 'rape') { if (dens > 0.95) return null; o.cell = 13; o.h = 0.92; o.w = 0.9; o.tone = 0.8; return o; } if (l.field.type === 'tea') return null; }
    if (l.region === R.cedar || l.forest > 0.45) { if (dens > 0.38) return null; o.cell = dens < 0.2 ? 11 : 8; o.h = o.cell === 11 ? 0.55 : 0.3; o.w = o.cell === 11 ? 1.0 : 0.7; o.tone = 0.74; return o; }
    const v = I.near < 1.4 ? 0.55 : 1; if (dens > 0.92 * v + 0.1) return null; const k = gnoise(x / 13, z / 13, 96); const lawn = Math.abs(x - 57) < 28 && z < -8 && z > -104; const tall = !lawn && k > 0.28; o.cell = k < -0.34 ? 15 : tall ? 9 : 8; o.h = lawn ? 0.16 : tall ? 0.62 : 0.30; o.w = lawn ? 0.6 : 0.85; if (I.near < 1.0) o.h *= 0.7; return o; }
}
