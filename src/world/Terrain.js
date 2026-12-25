// Analytic ground shared by the offline world tool, the streamed meshes, the walker and the car.
// Global metre coordinates, Y up. No three.js dependency so it runs in Node.
import { gnoise, clamp, lerp, smoothstep } from '../core/Noise.js';

export const KIND = { RIVER: 0, FOOT: 1, RAIL: 2, ROAD: 3, CHANNEL: 4 };
export const REGION_IDS = ['hillside', 'riverside', 'terraces', 'cedar', 'reservoir', 'coast', 'tea', 'ridge'];
const CELL = 32;

/** The dam axis splits the lake from the valley below it. */
export const DAM_INFO = { x: 968, z: -3618, ux: 0.858, uz: 0.514, nx: 0.47, nz: -0.883, crest: 240.5, half: 92, water: 236 };

export class Terrain {
  /** @param {{x0,z0,step,nx,nz}} grid @param {Float32Array} heights @param {object} world compiled world data */
  constructor(grid, heights, world, regionGrid) {
    this.grid = grid; this.H = heights; this.world = world; this.regionGrid = regionGrid; // {step,nx,nz,x0,z0,data}
    this.segs = []; this.cells = new Map(); this.padCells = new Map(); this.pads = [];
    this._res = { d: 0, side: 0, y: 0, t: 0, seg: null };
    if (world) this.setFeatures(world);
  }
  setFeatures(world) {
    this.segs.length = 0; this.cells.clear(); this.padCells.clear(); this.pads = world.pads || [];
    for (const e of world.edges) this.addPolyline(e, e.car ? KIND.ROAD : KIND.FOOT);
    if (world.rail) this.addPolyline(world.rail, KIND.RAIL);
    if (world.river) this.addPolyline(world.river, KIND.RIVER);
    this.pads.forEach((p, i) => { p.c = Math.cos(p.yaw || 0); p.s = Math.sin(p.yaw || 0); const R = Math.hypot(p.hx, p.hz) + p.blend + 1; this._eachCell(p.x - R, p.x + R, p.z - R, p.z + R, k => { (this.padCells.get(k) || this.padCells.set(k, []).get(k)).push(i); }); });
    // freeze cell lists into typed arrays
    for (const [k, v] of this.cells) this.cells.set(k, Int32Array.from(v));
    const n = this.segs.length, F = this.F = new Float64Array(n * 11);
    this.kind = new Uint8Array(n); this.flag = new Uint8Array(n); this.segEdge = new Array(n);
    this.segs.forEach((s, i) => { F.set([s.x0, s.z0, s.x1 - s.x0, s.z1 - s.z0, s.y0, s.y1, s.wl, s.wr, s.bl, s.s0, s.len], i * 11); this.kind[i] = s.kind; this.flag[i] = s.flag; this.segEdge[i] = s.e; });
    this.segs = [];
  }
  _eachCell(xa, xb, za, zb, fn) { for (let i = Math.floor(xa / CELL); i <= Math.floor(xb / CELL); i++) for (let j = Math.floor(za / CELL); j <= Math.floor(zb / CELL); j++) fn((i + 4096) * 8192 + (j + 4096)); }
  addPolyline(e, kind) {
    // e.p = flat [x,z,y,wl,wr, ...]; e.fl = optional per-sample flags (1 bridge, 2 stairs)
    const p = e.p, n = p.length / 5; let s = 0;
    for (let i = 0; i < n - 1; i++) {
      const a = i * 5, b = a + 5, x0 = p[a], z0 = p[a + 1], x1 = p[b], z1 = p[b + 1], len = Math.hypot(x1 - x0, z1 - z0) || 1e-6;
      const wl = (p[a + 3] + p[b + 3]) / 2, wr = (p[a + 4] + p[b + 4]) / 2, bl = kind === KIND.ROAD ? (e.bl || 17) : kind === KIND.RAIL ? 13 : kind === KIND.RIVER ? 12 : (e.bl || 5);
      const seg = { x0, z0, x1, z1, y0: p[a + 2], y1: p[b + 2], wl, wr, bl, s0: s, len, kind, flag: (e.fl && e.fl[i]) || 0, e };
      const idx = this.segs.push(seg) - 1, R = Math.max(wl, wr) + 2.4 + bl;
      this._eachCell(Math.min(x0, x1) - R, Math.max(x0, x1) + R, Math.min(z0, z1) - R, Math.max(z0, z1) + R, k => { (this.cells.get(k) || this.cells.set(k, []).get(k)).push(idx); });
      s += len;
    }
    e.len = s;
  }
  /** Smooth bicubic macro elevation. */
  base(x, z) {
    const g = this.grid, H = this.H; let fx = (x - g.x0) / g.step, fz = (z - g.z0) / g.step;
    fx = clamp(fx, 1, g.nx - 2.001); fz = clamp(fz, 1, g.nz - 2.001);
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j; let r = 0;
    const u2 = u * u, u3 = u2 * u, a0 = -0.5 * u3 + u2 - 0.5 * u, a1 = 1.5 * u3 - 2.5 * u2 + 1, a2 = -1.5 * u3 + 2 * u2 + 0.5 * u, a3 = 0.5 * u3 - 0.5 * u2;
    const v2 = v * v, v3 = v2 * v; const b = [-0.5 * v3 + v2 - 0.5 * v, 1.5 * v3 - 2.5 * v2 + 1, -1.5 * v3 + 2 * v2 + 0.5 * v, 0.5 * v3 - 0.5 * v2];
    for (let q = 0; q < 4; q++) { const k = (j - 1 + q) * g.nx + i - 1; r += b[q] * (a0 * H[k] + a1 * H[k + 1] + a2 * H[k + 2] + a3 * H[k + 3]); }
    return r;
  }
  /** 0..1 membership of a region, blended across about 160 m. */
  regionWeight(id, x, z) {
    const g = this.regionGrid; if (!g) return 0; const fx = clamp((x - g.x0) / g.step - 0.5, 0, g.nx - 1.001), fz = clamp((z - g.z0) / g.step - 0.5, 0, g.nz - 1.001), i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, k = j * g.nx + i, d = g.data;
    return (d[k] === id ? (1 - u) * (1 - v) : 0) + (d[k + 1] === id ? u * (1 - v) : 0) + (d[k + g.nx] === id ? (1 - u) * v : 0) + (d[k + g.nx + 1] === id ? u * v : 0);
  }
  regionAt(x, z) { const g = this.regionGrid; if (!g) return 0; const i = clamp(Math.floor((x - g.x0) / g.step), 0, g.nx - 1), j = clamp(Math.floor((z - g.z0) / g.step), 0, g.nz - 1); return g.data[j * g.nx + i]; }
  /**
   * Terrain elevation without road or paving surfaces. When `info` is given it receives
   * {near, paddy, terr, rough, river, base} used for surface painting and planting.
   */
  height(x, z, info) {
    const b = this.base(x, z); let h = b;
    const tw = this.regionWeight(2, x, z);
    const k = (Math.floor(x / CELL) + 4096) * 8192 + (Math.floor(z / CELL) + 4096);
    const list = this.cells.get(k), pl = this.padCells.get(k);
    let sR = 0, yR = 0, mR = 0, cR = 0, sF = 0, yF = 0, mF = 0, sT = 0, yT = 0, mT = 0, dW = 1e9, wLev = 0, wHW = 0, nearRoad = 1e9, nearFoot = 1e9, solid = 1e9, cap = 1e9; const F = this.F;
    if (list) for (let q = 0; q < list.length; q++) {
      const s = list[q], o = s * 11, dx = F[o + 2], dz = F[o + 3], px = x - F[o], pz = z - F[o + 1], len = F[o + 10]; const t = clamp((px * dx + pz * dz) / (len * len), 0, 1); const ex = px - dx * t, ez = pz - dz * t, d = Math.sqrt(ex * ex + ez * ez);
      const kd = this.kind[s]; const y = F[o + 4] + (F[o + 5] - F[o + 4]) * t;
      if (kd === 0) { if (d - F[o + 6] < dW - wHW) { dW = d; wLev = y; wHW = F[o + 6]; } continue; }
      const side = dx * pz - dz * px; const w = side < 0 ? F[o + 6] : F[o + 7]; // left (-) / right (+)
      if (kd === 3) { if (d - w < nearRoad) nearRoad = d - w; } else if (kd === 1 && d - w < nearFoot) nearFoot = d - w;
      if (kd === 3 ? d < w + 0.9 : kd === 1 && d < w + 0.45) { const c = y - (kd === 3 ? 0.05 : this.flag[s] & 2 ? 0.16 : 0.04); if (c < cap) cap = c; }
      if ((this.flag[s] & 1) && b < y) continue; // a deck shapes the ground only where the hillside would stand higher than the deck
      if (kd !== 0 && d - w < solid) solid = d - w;
      const inner = w + (kd === 3 ? 2.3 : kd === 2 ? 1.4 : 0.7); let a = 1 - (d - inner) / F[o + 8]; if (a <= 0) continue; if (a > 1) a = 1; a = a * a * (3 - 2 * a); const kk = a / (1.0004 - a);
      if (kd === 3) { sR += kk; yR += kk * y; if (a > mR) mR = a; const co = 1 - smoothstep(w + 0.7, inner + 0.5, d); if (co > cR) cR = co; } else if (kd === 2) { sT += kk; yT += kk * y; if (a > mT) mT = a; } else { sF += kk; yF += kk * y; if (a > mF) mF = a; }
    }
    // region detail
    const calm = Math.max(mR, mT, mF * 0.8); let terr = 0, paddy = 0; const flat = 1 - calm;
    if (tw > 0.01) { const hs = 1.15, t0 = b / hs, fl = Math.floor(t0), f = t0 - fl; const st = (fl + smoothstep(0.76, 1, f)) * hs + 0.2 * smoothstep(0.64, 0.7, f) * (1 - smoothstep(0.76, 0.84, f)); const g = this.baseSlope(x, z), fit = (1 - smoothstep(0.2, 0.32, g)) * smoothstep(0.35, 0.7, tw) * smoothstep(30, 36, b); terr = fit; h = lerp(h, st, fit); if (f < 0.62) paddy = fit; }
    const rough = clamp(0.18 + (b > 90 ? 0.5 : 0) + (b > 260 ? 0.5 : 0), 0, 1.2) * (1 - terr); if (rough > 0.02) h += rough * (1.5 * gnoise(x / 37, z / 37, 501) + 0.55 * gnoise(x / 11.3, z / 11.3, 502)) * (0.12 + 0.88 * flat);
    // river channel
    let river = 0; if (dW < 1e8) { const e = dW - wHW; if (e < 12) { const bed = wLev - 1.35 + 0.5 * smoothstep(-4, -1, e), bank = lerp(bed, wLev + 1.25, smoothstep(-1.6, 1.6, e)); h = e < 1.6 ? bank : lerp(bank, h, smoothstep(1.6, 12, e)); river = 1 - smoothstep(-1, 6, e); } }
    const yRoad = sR > 0 ? yR / sR - 0.05 - 0.09 * (1 - smoothstep(-0.7, 0.05, nearRoad)) : 0; if (sR > 0) h = lerp(h, yRoad, mR); // wide embankment first, exact road bed last
    let pad = 0;
    if (pl) { let sP = 0, yP = 0; for (let q = 0; q < pl.length; q++) { const p = this.pads[pl[q]], dx = x - p.x, dz = z - p.z, lx = dx * p.c - dz * p.s, lz = dx * p.s + dz * p.c; const ox = Math.max(0, Math.abs(lx) - p.hx), oz = Math.max(0, Math.abs(lz) - p.hz), d = Math.sqrt(ox * ox + oz * oz); if (p.surf && d < 1) cap = Math.min(cap, p.y + (p.gx || 0) * lx + (p.gz || 0) * lz - 0.06); let a = 1 - d / p.blend; if (a <= 0) continue; a = a * a * (3 - 2 * a); const kk = a / (1.0004 - a) * (p.pr || 1); sP += kk; yP += kk * (p.y + (p.gx || 0) * clamp(lx, -p.hx, p.hx) + (p.gz || 0) * clamp(lz, -p.hz, p.hz) - (p.surf ? 0.1 : 0)); if (a > pad) pad = a; } if (sP > 0) h = lerp(h, yP / sP, pad); }
    if (sT > 0) h = lerp(h, yT / sT - 0.35, mT);
    if (sF > 0) h = lerp(h, yF / sF - 0.05, mF);
    if (cR > 0) h = lerp(h, yRoad, cR);
    if (dW - wHW < 9) { const e = dW - wHW, cut = e < 1.6 ? lerp(wLev - 1.35 + 0.5 * smoothstep(-4, -1, e), wLev + 1.25, smoothstep(-1.6, 1.6, e)) : wLev + 1.25 + (e - 1.6) * 0.9; if (h > cut) h = lerp(h, cut, smoothstep(0.2, 2.6, solid)); } // neither the town terrace nor a bridge ramp may fill the river
    if (h > cap) h = cap; // no hillside, path or neighbouring yard may push the meadow through the paving
    if (info) { info.near = nearRoad; info.foot = nearFoot; info.paddy = calm > 0.35 || pad > 0.3 || river > 0 ? 0 : paddy; info.terr = terr; info.rough = rough; info.river = river; info.riverD = dW - wHW; info.base = b; info.pad = pad; info.calm = calm; info.water = wLev; }
    return h;
  }
  baseSlope(x, z) { const e = 14; return Math.hypot(this.base(x + e, z) - this.base(x - e, z), this.base(x, z + e) - this.base(x, z - e)) / (2 * e); }
  /**
   * Paved surface under a point: roads first, then paved pads, then footpaths. Returns null on bare ground.
   * mode 'car' ignores pedestrian-only surfaces.
   */
  surface(x, z, mode, out = this._out || (this._out = {})) {
    const k = (Math.floor(x / CELL) + 4096) * 8192 + (Math.floor(z / CELL) + 4096); const list = this.cells.get(k), F = this.F; let bR = 1e9, bF = 1e9, hit = false, foot = false;
    if (list) for (let q = 0; q < list.length; q++) { const s = list[q], kd = this.kind[s]; if (kd !== 3 && kd !== 1) continue; const o = s * 11, dx = F[o + 2], dz = F[o + 3], px = x - F[o], pz = z - F[o + 1], len = F[o + 10]; let t = (px * dx + pz * dz) / (len * len); t = clamp(t, 0, 1); const ex = px - dx * t, ez = pz - dz * t, d = Math.sqrt(ex * ex + ez * ez), side = dx * pz - dz * px, w = side < 0 ? F[o + 6] : F[o + 7];
      if (d > w + 0.02) continue; const over = d - w;
      if (kd === 3) { const e = this.segEdge[s], pr = over - (e.pri || 0) * 100; if (pr < bR) { bR = pr; hit = true; out.y = F[o + 4] + (F[o + 5] - F[o + 4]) * t; out.edge = e; out.s = F[o + 9] + len * t; out.d = side < 0 ? -d : d; out.w = w; out.surf = e.surf || 'asphalt'; out.kind = 'road'; out.flag = this.flag[s]; out.tx = dx / len; out.tz = dz / len; } }
      else if (!hit && over < bF) { bF = over; foot = true; const e = this.segEdge[s]; const y = F[o + 4] + (F[o + 5] - F[o + 4]) * t; this._foot = this._foot || {}; const f = this._foot; f.s = F[o + 9] + len * t; f.y = y; f.edge = e; f.d = side < 0 ? -d : d; f.w = w; f.surf = e.surf || 'dirt'; f.kind = 'foot'; f.flag = this.flag[s]; f.tx = dx / len; f.tz = dz / len; f.i = s; f.t = t; } }
    if (hit) return out;
    const pl = this.padCells.get(k); if (pl) for (let q = 0; q < pl.length; q++) { const p = this.pads[pl[q]]; if (!p.surf) continue; const dx = x - p.x, dz = z - p.z, lx = dx * p.c - dz * p.s, lz = dx * p.s + dz * p.c; if (Math.abs(lx) <= p.hx && Math.abs(lz) <= p.hz) { out.y = p.y + (p.gx || 0) * lx + (p.gz || 0) * lz; out.surf = p.surf; out.kind = 'pad'; out.edge = null; out.pad = p; out.flag = 0; return out; } }
    if (foot && mode !== 'car') { const f = this._foot; if (f.flag & 2) f.y = this.stairY(f); Object.assign(out, f); return out; }
    return null;
  }
  /** Stepped tread height on stair segments: risers of at most 0.175 m aligned to segment ends. */
  stairY(f) { const o = f.i * 11, F = this.F, y0 = F[o + 4], y1 = F[o + 5], dy = y1 - y0, n = Math.max(1, Math.round(Math.abs(dy) / 0.165)); if (Math.abs(dy) < 0.05) return y0 + dy * f.t; const st = dy > 0 ? Math.min(n, Math.floor(f.t * n) + 1) : Math.min(n, Math.floor(f.t * n)); return y0 + dy * (dy > 0 ? st / n : st / n); }
  /** Walkable ground: paving when present, terrain otherwise. */
  ground(x, z, mode) { const s = this.surface(x, z, mode); return s ? s.y : this.height(x, z); }
}
