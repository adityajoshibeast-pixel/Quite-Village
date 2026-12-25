// Slope-aware A* road engineering, corner relaxation and vertical profiling.
import { GRID, catmull, RIVER, lakeField, behindDam, coastX } from './terrain_base.mjs';
import { gnoise, clamp } from '../../src/core/Noise.js';
const { x0, z0, step, nx, nz } = GRID, N = nx * nz;
const MOVES = []; for (let a = -3; a <= 3; a++) for (let b = -3; b <= 3; b++) { if (!a && !b) continue; const g = (p, q) => (q ? g(q, p % q) : Math.abs(p)); if (g(a, b) === 1) MOVES.push([a, b, Math.hypot(a, b) * step, Math.atan2(b, a)]); }
export class Router {
  constructor(H) { this.H = H; this.occ = new Float32Array(N).fill(1e9); this.block = new Float32Array(N); this.water = new Uint8Array(N);
    for (const r of catmull(RIVER, 10, 4)) this.stamp(r[0], r[1], r[3] + 9, k => { this.water[k] = 1; });
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const x = x0 + i * step, z = z0 + j * step, k = j * nx + i; if (!behindDam(x, z) && lakeField(x, z) > -0.13) this.water[k] = 2; if (coastX(z) - x < 24) this.water[k] = 2; } }
  stamp(x, z, r, fn) { const i0 = Math.max(0, Math.ceil((x - r - x0) / step)), i1 = Math.min(nx - 1, Math.floor((x + r - x0) / step)), j0 = Math.max(0, Math.ceil((z - r - z0) / step)), j1 = Math.min(nz - 1, Math.floor((z + r - z0) / step)); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const d = Math.hypot(x0 + i * step - x, z0 + j * step - z); if (d <= r) fn(j * nx + i, d); } }
  addRoad(pts) { for (const p of pts) this.stamp(p[0], p[1], 130, (k, d) => { if (d < this.occ[k]) this.occ[k] = d; }); }
  rect(xa, xb, za, zb, cost) { for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const x = x0 + i * step, z = z0 + j * step; if (x > xa && x < xb && z > za && z < zb) this.block[j * nx + i] = cost; } }
  route(a, b, o = {}) {
    const maxG = o.grade ?? 0.075, wig = o.wiggle ?? 0.9, seed = o.seed ?? 1, margin = o.margin ?? 520, near = o.near ?? 90, dirIn = o.dirIn, turn = o.turn ?? 70, hz = o.wave ?? 210;
    const ci = p => [clamp(Math.round((p[0] - x0) / step), 1, nx - 2), clamp(Math.round((p[1] - z0) / step), 1, nz - 2)];
    const [ai, aj] = ci(a), [bi, bj] = ci(b), i0 = Math.max(1, Math.min(ai, bi) - margin / step | 0), i1 = Math.min(nx - 2, Math.max(ai, bi) + margin / step | 0), j0 = Math.max(1, Math.min(aj, bj) - margin / step | 0), j1 = Math.min(nz - 2, Math.max(aj, bj) + margin / step | 0);
    const g = new Float64Array(N).fill(Infinity), from = new Int32Array(N).fill(-1), dir = new Float32Array(N), done = new Uint8Array(N); const heap = [], hv = [];
    const push = (k, v) => { let c = heap.length; heap.push(k); hv.push(v); while (c) { const p = (c - 1) >> 1; if (hv[p] <= v) break; heap[c] = heap[p]; hv[c] = hv[p]; c = p; } heap[c] = k; hv[c] = v; };
    const pop = () => { const r = heap[0], k = heap.pop(), v = hv.pop(), n = heap.length; if (n) { let c = 0; for (;;) { let q = 2 * c + 1; if (q >= n) break; if (q + 1 < n && hv[q + 1] < hv[q]) q++; if (hv[q] >= v) break; heap[c] = heap[q]; hv[c] = hv[q]; c = q; } heap[c] = k; hv[c] = v; } return r; };
    const S = aj * nx + ai, G = bj * nx + bi; g[S] = 0; dir[S] = dirIn ?? NaN; push(S, 0); const H = this.H;
    while (heap.length) { const k = pop(); if (done[k]) continue; done[k] = 1; if (k === G) break; const i = k % nx, j = (k / nx) | 0;
      for (const [di, dj, L, an] of MOVES) { const ni = i + di, nj = j + dj; if (ni < i0 || ni > i1 || nj < j0 || nj > j1) continue; const q = nj * nx + ni; if (done[q]) continue;
        const s = Math.abs(H[q] - H[k]) / L; const u = s / maxG; let c = 1 + 0.55 * u * u + (s > maxG ? 9 * (u - 1) + 30 * Math.max(0, u - 1.6) : 0);
        if (this.water[q] === 2) c += 400; else if (this.water[q] === 1) c = 1 + (o.bridge ?? 7);
        c += this.block[q]; const dg = Math.hypot(ni - bi, nj - bj) * step, da = Math.hypot(ni - ai, nj - aj) * step; if (this.occ[q] < near && dg > near + 30 && da > near + 30) c += 14 * (1 - this.occ[q] / near) + 2;
        c += wig * (0.5 + 0.5 * gnoise(ni * step / hz, nj * step / hz, seed)) * 1.6;
        let t = 0; if (!Number.isNaN(dir[k])) { let da2 = Math.abs(an - dir[k]); if (da2 > Math.PI) da2 = 2 * Math.PI - da2; t = turn * Math.pow(da2 / 1.57, 2.2); if (da2 > 2.2) t += 300; }
        const v = g[k] + c * L + t; if (v < g[q]) { g[q] = v; from[q] = k; dir[q] = an; push(q, v + Math.hypot(ni - bi, nj - bj) * step * 1.05); } } }
    if (from[G] < 0) throw new Error(`no route ${a} -> ${b}`);
    const out = []; for (let k = G; k >= 0; k = from[k]) out.push([x0 + (k % nx) * step, z0 + ((k / nx) | 0) * step]); out.reverse(); out[0] = a.slice(0, 2); out[out.length - 1] = b.slice(0, 2); return out;
  }
}
export function resample(p, d) { const o = [p[0].slice()]; let acc = 0; for (let i = 1; i < p.length; i++) { let a = p[i - 1], b = p[i]; let L = Math.hypot(b[0] - a[0], b[1] - a[1]); while (acc + L >= d) { const t = (d - acc) / L; a = a.map((v, c) => (typeof v === 'number' && typeof b[c] === 'number' ? v + (b[c] - v) * t : v)); o.push(a.slice()); L = Math.hypot(b[0] - a[0], b[1] - a[1]); acc = 0; } acc += L; } const e = p[p.length - 1], q = o[o.length - 1]; if (Math.hypot(e[0] - q[0], e[1] - q[1]) > d * 0.35) o.push(e.slice()); else o[o.length - 1] = e.slice(); return o; }
export function length(p) { let L = 0; for (let i = 1; i < p.length; i++) L += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]); return L; }
/** Corner relaxation until every free point has radius >= rmin. fixed[i]=1 pins the point. */
export function relax(p, fixed, rmin, iters = 1500, smooth = 0.5) {
  const n = p.length; let q = p.map(v => v.slice());
  for (let it = 0; it < iters; it++) { let worst = Infinity; const mv = new Array(n);
    for (let i = 1; i < n - 1; i++) { if (fixed[i]) continue; const a = q[Math.max(0, i - 2)], b = q[i], c = q[Math.min(n - 1, i + 2)]; const ux = b[0] - a[0], uz = b[1] - a[1], vx = c[0] - b[0], vz = c[1] - b[1], cr = ux * vz - uz * vx, l1 = Math.hypot(ux, uz), l2 = Math.hypot(vx, vz), l3 = Math.hypot(c[0] - a[0], c[1] - a[1]); const R = Math.abs(cr) < 1e-9 ? 1e9 : l1 * l2 * l3 / (2 * Math.abs(cr)); const r0 = typeof rmin === 'function' ? rmin(b, i) : rmin; if (R < worst) worst = R; const need = clamp((r0 * 1.12 - R) / r0, 0, 1); const w = it < 14 ? smooth : need > 0 ? 0.25 + 0.25 * need : 0; if (w > 0) { const m = q[i - 1], k = q[i + 1]; mv[i] = [(m[0] + k[0]) / 2 * w + b[0] * (1 - w), (m[1] + k[1]) / 2 * w + b[1] * (1 - w)]; } }
    let any = false; for (let i = 1; i < n - 1; i++) if (mv[i]) { q[i][0] = mv[i][0]; q[i][1] = mv[i][1]; any = true; } if (!any) break; }
  return q; }
export function radii(p, k = 2) { return p.map((b, i) => { const a = p[Math.max(0, i - k)], c = p[Math.min(p.length - 1, i + k)]; const ux = b[0] - a[0], uz = b[1] - a[1], vx = c[0] - b[0], vz = c[1] - b[1], cr = ux * vz - uz * vx; const l = Math.hypot(ux, uz) * Math.hypot(vx, vz) * Math.hypot(c[0] - a[0], c[1] - a[1]); return Math.abs(cr) < 1e-9 ? 1e9 : l / (2 * Math.abs(cr)); }); }
/** Vertical profile: gaussian smoothing + grade limit. pin[i]=elevation or NaN */
export function profile(p, raw, pin, o = {}) { const n = p.length, gmax = o.gmax ?? 0.095, sig = o.sigma ?? 46, d = o.d ?? 3; const closed = !!o.closed; const get = i => (closed ? ((i % n) + n) % n : clamp(i, 0, n - 1)); let y = Float64Array.from(raw); const rad = Math.ceil(sig * 2.4 / d); const w = []; for (let k = -rad; k <= rad; k++) w.push(Math.exp(-0.5 * (k * d / sig) ** 2)); let o2 = new Float64Array(n);
  for (let i = 0; i < n; i++) { let s = 0, t = 0; for (let k = -rad; k <= rad; k++) { const v = w[k + rad]; s += v * y[get(i + k)]; t += v; } o2[i] = s / t; } y = o2;
  const isPin = i => !Number.isNaN(pin[i]); const D = 44; // blend towards pins
  const dist = new Float64Array(n).fill(1e9), val = new Float64Array(n); for (let r = 0; r < (closed ? 2 : 1); r++) { for (let i = 0; i < n; i++) { if (isPin(i)) { val[i] = pin[i] - y[i]; dist[i] = 0; } else { const q = get(i - 1); if (dist[q] < 1e8 && dist[q] + d < dist[i]) { dist[i] = dist[q] + d; val[i] = val[q]; } } } for (let i = n - 1; i >= 0; i--) { const q = get(i + 1); if (dist[q] < 1e8 && dist[q] + d < dist[i]) { dist[i] = dist[q] + d; val[i] = val[q]; } } }
  for (let i = 0; i < n; i++) if (dist[i] < 1e8) { const t = clamp(1 - dist[i] / (D * 5), 0, 1); y[i] += val[i] * t * t * (3 - 2 * t); }
  const mg = gmax * d; for (let it = 0; it < 6000; it++) { let bad = 0; for (let i = 0; i < n; i++) { const q = get(i + 1); if (q === i) continue; const dy = y[q] - y[i], ex = Math.abs(dy) - mg; if (ex > 1e-5) { bad++; const s = Math.sign(dy) * ex; const pi = isPin(i), pq = isPin(q); if (pi && pq) continue; if (pi) y[q] -= s; else if (pq) y[i] += s; else { y[i] += s / 2; y[q] -= s / 2; } } } if (!bad) break; }
  for (let it = 0; it < 24; it++) { const t = y.slice(); for (let i = 0; i < n; i++) if (!isPin(i)) y[i] = 0.25 * t[get(i - 1)] + 0.5 * t[i] + 0.25 * t[get(i + 1)]; }
  return y; }

/** Cut dead-end spurs and tiny loops: when the polyline comes back within gap metres of itself inside span metres, splice it. */
export function despur(p, gap = 55, span = 1300, d = 10) { let q = p.slice(); for (let i = 0; i < q.length; i++) { const m = Math.min(q.length - 1, i + Math.round(span / d)); let hit = -1; for (let j = i + Math.ceil(gap * 2.2 / d); j <= m; j++) { if (q[j][3] || q[i][3]) continue; if (Math.hypot(q[i][0] - q[j][0], q[i][1] - q[j][1]) < gap) hit = j; } if (hit > 0) { let fixed = false; for (let k = i; k <= hit; k++) if (q[k][3]) fixed = true; if (!fixed) q.splice(i + 1, hit - i - 1); } } return q; }
export function gauss(p, sigma, d = 10) { const r = Math.ceil(sigma * 2.5 / d), n = p.length; return p.map((v, i) => { if (v[3]) return v.slice(); let s = 0, x = 0, z = 0; for (let k = -r; k <= r; k++) { const j = clamp(i + k, 0, n - 1), w = Math.exp(-0.5 * (k * d / sigma) ** 2); s += w; x += w * p[j][0]; z += w * p[j][1]; } const o = v.slice(); o[0] = x / s; o[1] = z / s; return o; }); }
export function selfDistance(p, minGapStations, d) { const cell = 60, m = new Map(); p.forEach((v, i) => { const k = Math.floor(v[0] / cell) + ',' + Math.floor(v[1] / cell); (m.get(k) || m.set(k, []).get(k)).push(i); }); let best = 1e9, at = null; const n = p.length; p.forEach((v, i) => { const a = Math.floor(v[0] / cell), b = Math.floor(v[1] / cell); for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (const j of m.get((a + x) + ',' + (b + y)) || []) { const ds = Math.min(Math.abs(i - j), n - Math.abs(i - j)); if (ds * d < minGapStations) continue; const q = Math.hypot(v[0] - p[j][0], v[1] - p[j][1]); if (q < best) { best = q; at = [i, j, v.slice(0, 3)]; } } }); return [best, at]; }
