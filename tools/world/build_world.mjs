// Offline world compiler. Run: node tools/world/build_world.mjs
// Produces public/assets/world/{height.bin,world.json} and src/world/data/registry.json from authored waypoints and seeds.
import fs from 'node:fs';
import { buildBase, GRID, DAM, lakeField, behindDam, catmull, RIVER, sampleGrid, coastX } from './terrain_base.mjs';
import { Router, resample, length, relax, radii, despur, gauss, selfDistance, profile } from './route.mjs';
import { LEGS, HOME_FIXED, HOME_RETURN } from './circuit.mjs';
import { Terrain, REGION_IDS } from '../../src/world/Terrain.js';
import { mulberry32, clamp, lerp, smoothstep, gnoise } from '../../src/core/Noise.js';
import { authorSites } from './sites_spec.mjs';
const { x0, z0, step, nx, nz } = GRID, N = nx * nz, D = 3; const T0 = Date.now(); const log = (...a) => console.log(`[${((Date.now() - T0) / 1000).toFixed(1)}s]`, ...a);
const r2 = v => Math.round(v * 100) / 100, r3 = v => Math.round(v * 1000) / 1000;
const H = buildBase(log);

/* ---------- 1. signed circuit ---------- */
const R = new Router(H); R.rect(-130, 190, -160, 150, 60); R.rect(470, 770, -340, 270, 60); R.rect(484, 516, -1150, 540, 60);
let cur = resample(catmull(HOME_FIXED, 3, 3), 10), all = cur.map(p => [p[0], p[1], p[0] > 430 ? 'riverside' : 'hillside', 1, p[2]]); R.addRoad(cur);
const dirOf = a => { const p = a[Math.max(0, a.length - 4)], q = a[a.length - 1]; return Math.atan2(q[1] - p[1], q[0] - p[0]); }; let seed = 1;
const addFixed = (pts, reg, skip) => { const p = resample(catmull(pts, 3, 3), 10); for (let i = skip; i < p.length; i++) all.push([p[i][0], p[i][1], reg, 1, pts[0].length > 2 ? p[i][2] : NaN]); R.addRoad(p); };
for (const L of LEGS) { if (L.fixed) { addFixed(L.fixed, L.R, 0); continue; } for (const to of L.to) { const p = resample(R.route(all[all.length - 1], to, { ...L.o, seed: seed++, dirIn: dirOf(all) }), 10); for (let i = 1; i < p.length; i++) all.push([p[i][0], p[i][1], L.R, 0, NaN]); R.addRoad(p); } }
{ const p = resample(R.route(all[all.length - 1], HOME_RETURN[0], { seed: seed++, dirIn: dirOf(all) }), 10); for (let i = 1; i < p.length; i++) all.push([p[i][0], p[i][1], 'ridge', 0, NaN]); addFixed(HOME_RETURN.slice(1), 'hillside', 1); }
all = resample(despur(resample(despur(all), 10), 60), 10);
let C = gauss(all, 17); C = resample(C, 8); C = relax(C, C.map(p => p[3]), p => (p[2] === 'cedar' ? 17 : 20), 4000); C = resample(C, D); C = relax(C, C.map(p => p[3]), 13, 300, 0);
C.pop(); const nC = C.length; // closed loop: last point equals first
for (let i = nC - 1; i > nC - 900; i--) if (C[i][2] === 'ridge' && (C[i][0] < 1000 && C[i][1] > 300)) C[i][2] = 'hillside';
const rr = radii(C.concat([C[0]]), 2); log('circuit km', (length(C.concat([C[0]])) / 1000).toFixed(3), 'min radius', Math.min(...rr).toFixed(1), 'self', JSON.stringify(selfDistance(C, 170, D)));

/* ---------- 2. elevation profile, bridges ---------- */
const riv = catmull(RIVER, 6, 4);
const rivAt = (x, z) => { let b = 1e9, r = null; for (const q of riv) { const d = Math.hypot(q[0] - x, q[1] - z); if (d < b) { b = d; r = q; } } return [b, r]; };
const cellIdx = new Map(); riv.forEach((q, i) => { const k = Math.floor(q[0] / 80) + ',' + Math.floor(q[1] / 80); (cellIdx.get(k) || cellIdx.set(k, []).get(k)).push(i); });
const rivNear = (x, z) => { let b = 1e9, r = null; const a = Math.floor(x / 80), c = Math.floor(z / 80); for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const q of cellIdx.get((a + i) + ',' + (c + j)) || []) { const d = Math.hypot(riv[q][0] - x, riv[q][1] - z); if (d < b) { b = d; r = riv[q]; } } return [b, r]; };
const isDam = (x, z) => { const ux = 0.858, uz = 0.514, a = (x - DAM.x) * ux + (z - DAM.z) * uz, b = -(x - DAM.x) * uz + (z - DAM.z) * ux; return Math.abs(a) < DAM.half && Math.abs(b) < 14; };
function makeProfile(P, closed, opt = {}) { // P: [x,z,reg,fixed,y]
  const n = P.length, raw = P.map(p => (Number.isFinite(p[4]) ? p[4] : sampleGrid(H, p[0], p[1]))), pin = P.map(p => (Number.isFinite(p[4]) ? p[4] : NaN)), fl = new Uint8Array(n);
  const near = P.map(p => rivNear(p[0], p[1])); const over = near.map(([d, r], i) => r && d < r[3] + (opt.foot ? 1.5 : 3.5) && !isDam(P[i][0], P[i][1]));
  for (let i = 0; i < n; i++) if (over[i]) { const y = near[i][1][2] + (opt.foot ? 2.6 : 3.6); for (const o of [-3, -2, -1, 0, 1, 2, 3]) { const j = closed ? (i + o + n) % n : clamp(i + o, 0, n - 1); if (Number.isNaN(pin[j]) || over[j]) pin[j] = Number.isFinite(P[j][4]) ? P[j][4] : y; } fl[i] = 1; }
  for (let i = 0; i < n; i++) if (isDam(P[i][0], P[i][1])) fl[i] = 1;
  if (opt.pins) for (const [i, y] of opt.pins) pin[i] = y;
  const y = profile(P, raw, pin, { gmax: opt.gmax ?? 0.095, sigma: opt.sigma ?? 46, d: D, closed }); return { y, fl };
}
const HW = { hillside: 2.5, riverside: 3, terraces: 2.3, cedar: 2.25, reservoir: 2.6, coast: 3, tea: 2.35, ridge: 2.2 };
function conform(list, sigma = 72, strength = 1) { // pull macro terrain towards road elevations
  const sw = new Float32Array(N), sr = new Float32Array(N); const Rg = sigma * 2.3;
  for (const { P, y, fl } of list) for (let i = 0; i < P.length; i += 3) { if (fl[i]) continue; const res = y[i] - sampleGrid(H, P[i][0], P[i][1]); R.stamp(P[i][0], P[i][1], Rg, (k, d) => { const w = Math.exp(-0.5 * (d / sigma) ** 2) * (1 + 14 * Math.exp(-0.5 * (d / 22) ** 2)); sw[k] += w; sr[k] += w * res; }); }
  for (let k = 0; k < N; k++) if (sw[k] > 1e-4) { const x = x0 + (k % nx) * step, z = z0 + ((k / nx) | 0) * step; if (!behindDam(x, z) && lakeField(x, z) > -0.12) continue; const [d, r] = rivNear(x, z); const keep = r ? smoothstep(r[3] + 4, r[3] + 30, d) : 1; const sea = smoothstep(4, 60, coastX(z) - x); H[k] += (sr[k] / sw[k]) * Math.min(1, sw[k] / 2.2) * strength * keep * sea; } }
let prof = makeProfile(C, true); conform([{ P: C, ...prof }]); conform([{ P: C, ...prof }], 40, 0.8);
{ let g = 0; for (let i = 0; i < nC; i++) g = Math.max(g, Math.abs(prof.y[(i + 1) % nC] - prof.y[i]) / D); log('circuit max grade', g.toFixed(3), 'max elev', Math.max(...prof.y).toFixed(0)); }

/* ---------- 3. polylines registry and junction splitting ---------- */
const lines = []; // {id,kind,car,P,y,fl,wl,wr,region[],surf,name,splits:Set,closed}
const widths = P => ({ wl: P.map(p => HW[p[2]]), wr: P.map(p => HW[p[2]]) });
const circuit = { id: 'tour', car: true, P: C, y: prof.y, fl: prof.fl, ...widths(C), surf: 'asphalt', splits: new Map(), closed: true, pri: 3 }; lines.push(circuit);
for (let pass = 0; pass < 12; pass++) for (const k of ['wl', 'wr']) { const w = circuit[k].slice(); for (let i = 0; i < nC; i++) circuit[k][i] = (w[(i + nC - 1) % nC] + w[i] * 2 + w[(i + 1) % nC]) / 4; }
const nearestOn = (line, x, z) => { let b = 1e9, bi = 0; line.P.forEach((p, i) => { const d = Math.hypot(p[0] - x, p[1] - z); if (d < b) { b = d; bi = i; } }); return [bi, b]; };
let nodeSeq = 0; const nodes = []; const addNode = (x, z, y, tag) => { nodes.push({ id: nodeSeq, x: r2(x), z: r2(z), y: r2(y), tag }); return nodeSeq++; };
const splitAt = (line, i, tag) => { if (line.splits.has(i)) return line.splits.get(i); for (const [j, n] of line.splits) if (Math.abs(j - i) <= 2) return n; const n = addNode(line.P[i][0], line.P[i][1], line.y[i], tag); line.splits.set(i, n); return n; };
const attach = (x, z, tag, filter = () => true) => { let best = null; for (const L of lines) { if (!filter(L)) continue; const [i, d] = nearestOn(L, x, z); if (!best || d < best.d) best = { L, i, d }; } const n = splitAt(best.L, best.i, tag); const nd = nodes[n]; return { node: n, x: nd.x, z: nd.z, y: nd.y, d: best.d, line: best.L, i: best.i }; };
R.addRoad(C); R.occ.fill(1e9);
/** Add a side road or footpath. spec: {id,car,from,to,via,hw,surf,region,auto,name,grade} ; ends: [x,z] free point {x,z,y} or 'road' snapping */
function addLink(s) {
  const flt = s.car ? L => L.car : () => true; const ends = [s.from, s.to].map(e => (e.snap ? attach(e.x, e.z, s.id, e.only ? L => L.id === e.only : flt) : { x: e.x, z: e.z, y: e.y, free: true, tag: e.tag }));
  let P; const A = ends[0], B = ends[1]; const reg = s.region;
  if (s.auto) { let pts = [[A.x, A.z]]; for (const to of [...(s.via || []), [B.x, B.z]]) { const p = R.route(pts[pts.length - 1], to, { grade: s.grade ?? (s.car ? 0.085 : 0.17), wiggle: s.wiggle ?? 0.5, seed: 300 + lines.length, near: 0, turn: s.car ? 70 : 24, bridge: s.bridge ?? 9, margin: s.margin ?? 420 }); pts = pts.concat(p.slice(1)); }
    P = resample(pts, 10).map((p, i, a) => [p[0], p[1], reg, i === 0 || i === a.length - 1 ? 1 : 0, NaN]); P = gauss(P, s.car ? 15 : 9); P = resample(P, 6); P = relax(P, P.map(p => p[3]), s.car ? 15 : 4, 1500); P = resample(P, D); }
  else { const pts = [[A.x, A.z, A.y], ...(s.via || []), [B.x, B.z, B.y]]; const has = pts.every(p => Number.isFinite(p[2])); P = resample(s.straight ? pts : catmull(pts, 1.5, 3), s.d || D).map(p => [p[0], p[1], reg, 1, has ? p[2] : NaN]); if (s.d) P.d = s.d; }
  P[0][0] = A.x; P[0][1] = A.z; P[P.length - 1][0] = B.x; P[P.length - 1][1] = B.z; if (Number.isFinite(A.y)) P[0][4] = A.y; if (Number.isFinite(B.y)) P[P.length - 1][4] = B.y;
  let pr; if (P.every(p => Number.isFinite(p[4]))) pr = { y: P.map(p => p[4]), fl: P.map(p => { const [d, r] = rivNear(p[0], p[1]); return r && d < r[3] + 1 ? 1 : 0; }) }; else pr = makeProfile(P, false, { foot: !s.car, gmax: s.car ? 0.11 : 0.42, sigma: s.car ? 30 : 9, pins: [[0, A.y ?? sampleGrid(H, A.x, A.z)], [P.length - 1, B.y ?? sampleGrid(H, B.x, B.z)]] });
  const fl = Array.from(pr.fl); if (!s.car && !s.nostairs) { for (let i = 0; i < P.length - 1; i++) { const g = Math.abs(pr.y[i + 1] - pr.y[i]) / Math.max(0.5, Math.hypot(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1])); if (g > (s.stairG ?? 0.2)) fl[i] |= 2; } }
  if (s.bridgeAll) fl.fill(1);
  const line = { id: s.id, car: !!s.car, P, y: Array.from(pr.y), fl, wl: P.map(() => s.hw), wr: P.map(() => s.hw), surf: s.surf, name: s.name, jp: s.jp, splits: new Map(), pri: s.car ? 1 : 0, region: reg, bl: s.bl, style: s.style, shortcut: s.shortcut };
  const nA = A.free ? addNode(A.x, A.z, line.y[0], A.tag || s.id + ':a') : A.node, nB = B.free ? addNode(B.x, B.z, line.y[P.length - 1], B.tag || s.id + ':b') : B.node; line.splits.set(0, nA); line.splits.set(P.length - 1, nB); lines.push(line);
  if (!s.noconform) conform([{ P, y: line.y, fl }], s.car ? 45 : 14, s.car ? 0.9 : 0.55); return line;
}
const pads = [], ctx = { H, GRID, R, C, circuit, lines, nodes, pads, addLink, attach, addNode, nearestOn, sampleGrid, HW, D, r2, rivNear, rivAt, coastX, lakeField, behindDam, log, conform, splitAt, REGION_IDS, resample, catmull };
const spec = authorSites(ctx); // sites, side roads, paths, discoveries, authored houses
log('links', lines.length, 'nodes', nodes.length);

/* ---------- 4. pockets, bays ---------- */
const bays = spec.bays; const nearBay = i => bays.some(b => b.line === circuit && Math.min(Math.abs(b.i - i), nC - Math.abs(b.i - i)) < 16);
{ let next = 60, side = 1; const pockets = spec.pockets = []; while (next < nC - 60) { const reg = C[next][2]; const narrow = ['cedar', 'ridge', 'tea', 'terraces'].includes(reg); if (narrow && rr[next] > 45 && !prof.fl[next] && !nearBay(next) && ![...circuit.splits.keys()].some(s => Math.abs(s - next) < 9)) { const k = side > 0 ? 'wl' : 'wr'; for (let o = -5; o <= 5; o++) circuit[k][next + o] += 1.9 * smoothstep(5.2, 2.6, Math.abs(o)); pockets.push(next); side = -side; next += 78; } else next += 7; } log('passing pockets', pockets.length); }

/* ---------- 5. edges ---------- */
const edges = []; const flat = (L, a, b) => { const p = [], fl = []; const n = L.P.length; for (let i = a; i <= b; i++) { const k = L.closed ? i % n : i; p.push(r2(L.P[k][0]), r2(L.P[k][1]), r3(L.y[k]), r2(L.wl[k]), r2(L.wr[k])); fl.push(L.fl[k] | 0); } return { p, fl }; };
circuit.splits.has(0) || splitAt(circuit, 0, 'home-lane');
const tourEdges = [];
for (const L of lines) { const ks = [...L.splits.keys()].sort((a, b) => a - b); const segs = []; for (let q = 0; q < ks.length - 1; q++) segs.push([ks[q], ks[q + 1]]); if (L.closed) segs.push([ks[ks.length - 1], ks[0] + L.P.length]);
  segs.forEach(([a, b], q) => { const { p, fl } = flat(L, a, b); const n = L.P.length, mid = L.P[Math.floor((a + b) / 2) % n]; const e = { id: `${L.id}-${String(q).padStart(2, '0')}`, a: L.splits.get(a), b: L.splits.get(b % n === 0 && L.closed ? (L.splits.has(b % n) ? b % n : a) : b % n), car: L.car, region: L.region || mid[2], surf: L.surf, pri: L.pri, p, fl, name: L.name, jp: L.jp, style: L.style, bl: L.bl };
    const n0 = nodes[e.a], n1 = nodes[e.b]; p[0] = n0.x; p[1] = n0.z; p[2] = n0.y; p[p.length - 5] = n1.x; p[p.length - 4] = n1.z; p[p.length - 3] = n1.y;
    let len = 0; for (let i = 5; i < p.length; i += 5) len += Math.hypot(p[i] - p[i - 5], p[i + 1] - p[i - 4]); e.len = r2(len); if (!fl.some(v => v)) delete e.fl; if (L === circuit) { e.tour = true; tourEdges.push(e.id); } if (L.shortcut) e.shortcut = true; edges.push(e); }); }
/* footpaths meet the roads they cross at the height of the road */
{ const box = e => { const b = [1e9, -1e9, 1e9, -1e9]; for (let i = 0; i < e.p.length; i += 5) { b[0] = Math.min(b[0], e.p[i]); b[1] = Math.max(b[1], e.p[i]); b[2] = Math.min(b[2], e.p[i + 1]); b[3] = Math.max(b[3], e.p[i + 1]); } return b; };
  const cars = edges.filter(e => e.car).map(e => [e, box(e)]); let met = 0;
  for (const f of edges) { if (f.car) continue; const p = f.p, m = p.length / 5, S = [0], B = box(f); for (let i = 1; i < m; i++) S.push(S[i - 1] + Math.hypot(p[i * 5] - p[i * 5 - 5], p[i * 5 + 1] - p[i * 5 - 4]));
    for (const [e, b] of cars) { if (b[0] > B[1] || b[1] < B[0] || b[2] > B[3] || b[3] < B[2]) continue; const q = e.p;
      for (let i = 0; i < m - 1; i++) { const a = i * 5, ax = p[a], az = p[a + 1], ux = p[a + 5] - ax, uz = p[a + 6] - az; if (Math.max(ax, ax + ux) < b[0] || Math.min(ax, ax + ux) > b[1] || Math.max(az, az + uz) < b[2] || Math.min(az, az + uz) > b[3]) continue;
        for (let c = 0; c + 9 < q.length; c += 5) { const vx = q[c + 5] - q[c], vz = q[c + 6] - q[c + 1], d = ux * vz - uz * vx; if (Math.abs(d) < 1e-9) continue; const u = ((q[c] - ax) * vz - (q[c + 1] - az) * vx) / d, v = ((q[c] - ax) * uz - (q[c + 1] - az) * ux) / d; if (u < 0 || u > 1 || v < 0 || v > 1) continue;
          const yf = p[a + 2] + (p[a + 7] - p[a + 2]) * u, yr = q[c + 2] + (q[c + 7] - q[c + 2]) * v, dy = yr - yf; if (Math.abs(dy) < 0.02 || Math.abs(dy) > 2.2) continue; // more than that is a bridge or an underpass
          const s0 = S[i] + (S[i + 1] - S[i]) * u; for (let k = 1; k < m - 1; k++) p[k * 5 + 2] = r3(p[k * 5 + 2] + dy * smoothstep(20, 5, Math.abs(S[k] - s0)) * smoothstep(0, 6, Math.min(S[k], S[m - 1] - S[k]))); met++; } } } }
  log('footpaths levelled at', met, 'road crossings'); }
const tourLen = edges.filter(e => e.tour).reduce((s, e) => s + e.len, 0); log('edges', edges.length, 'tour km', (tourLen / 1000).toFixed(3));

/* ---------- 6. region raster ---------- */
const rg = { x0, z0, step: 80, nx: Math.ceil((nx - 1) * step / 80), nz: Math.ceil((nz - 1) * step / 80) }; rg.data = new Uint8Array(rg.nx * rg.nz);
for (let j = 0; j < rg.nz; j++) for (let i = 0; i < rg.nx; i++) { const x = rg.x0 + (i + 0.5) * 80, z = rg.z0 + (j + 0.5) * 80; let b = 1e18, r = 0; for (let q = 0; q < nC; q += 9) { const dx = C[q][0] - x, dz = C[q][1] - z, d = dx * dx + dz * dz; if (d < b) { b = d; r = REGION_IDS.indexOf(C[q][2]); } } rg.data[j * rg.nx + i] = r; }

/* ---------- 7. final ground and derived furniture ---------- */
const riverP = []; for (const q of riv) riverP.push(r2(q[0]), r2(q[1]), r3(q[2]), r2(q[3]), r2(q[3]));
const railP = []; { const pts = resample(catmull([[500, 640, 22.2], [500, 560, 22.4], [500, 300, 23.1], [500, 150, 23.5], [500, 0, 23.9], [500, -250, 24.7], [500, -480, 25.5], [492, -700, 26.2], [462, -880, 26.8], [408, -1030, 27.3], [330, -1160, 27.8], [250, -1270, 28.2]], 3, 3), 4); for (const q of pts) railP.push(r2(q[0]), r2(q[1]), r3(q[2]), 1.9, 1.9); }
const world = { version: 3, edges, nodes, pads, river: { p: riverP }, rail: { p: railP, fl: Array.from({ length: railP.length / 5 }, (_, i) => { const x = railP[i * 5], z = railP[i * 5 + 1]; return z > 521 || (z < -1126 && x < 356) ? 1 : 0; }), portals: [{ z: 520, x: 500, dir: 1 }, { x: 352, z: -1128, dir: -1 }] }, regions: REGION_IDS };
const f32 = Float32Array.from(H); let ter = new Terrain(GRID, f32, world, rg);
const rows = spec.finish(ter, { world, edges, rr, nC, C, prof, bays, tourEdges, mulberry32, clamp, lerp, smoothstep, gnoise }); Object.assign(world, rows.world);
/* ---------- 8. write ---------- */
fs.mkdirSync('public/assets/world', { recursive: true }); fs.mkdirSync('src/world/data', { recursive: true });
const off = -40, sc = 0.0125, buf = new Uint16Array(N); for (let k = 0; k < N; k++) buf[k] = clamp(Math.round((H[k] - off) / sc), 0, 65535);
fs.writeFileSync('public/assets/world/height.bin', Buffer.from(buf.buffer)); fs.writeFileSync('public/assets/world/region.bin', Buffer.from(rg.data.buffer));
world.grid = { ...GRID, off, sc }; world.regionGrid = { x0: rg.x0, z0: rg.z0, step: rg.step, nx: rg.nx, nz: rg.nz };
fs.writeFileSync('public/assets/world/world.json', JSON.stringify(world));
fs.writeFileSync('src/world/data/registry.json', JSON.stringify(rows.registry, null, 1));
log('written', (fs.statSync('public/assets/world/world.json').size / 1e6).toFixed(2), 'MB json');
if (process.argv.includes('--map')) { const { drawMap } = await import('./debug_map.mjs'); drawMap('/tmp/world.png', { H, GRID, lines, riv, railP, world, C, ter }); }
