/**
 * Geometry check of the finished world files: nothing may stand on a road, no two roads may cross without a junction or a bridge,
 * no ground may lie on top of a paved surface, no road may lie under water. Reads only public/assets/world and the same Terrain
 * class as the game, needs no browser. Usage: node tools/world/check.mjs   → prints the table and writes tests/out/world-check.json
 */
import fs from 'node:fs';
import { Terrain } from '../../src/world/Terrain.js';
import { inLakeBox, behindDamXZ } from '../../src/world/waterlines.js';

const root = new URL('../../', import.meta.url).pathname, D = root + 'public/assets/world/';
const world = JSON.parse(fs.readFileSync(D + 'world.json', 'utf8')), hb = fs.readFileSync(D + 'height.bin'), rb = fs.readFileSync(D + 'region.bin');
const u16 = new Uint16Array(hb.buffer, hb.byteOffset, hb.byteLength / 2), g = world.grid, field = new Float32Array(u16.length);
for (let i = 0; i < u16.length; i++) field[i] = u16[i] * g.sc + g.off;
const T = new Terrain(g, field, world, { ...world.regionGrid, data: new Uint8Array(rb) });
const rows = [], r1 = v => Math.round(v * 10) / 10, r2 = v => Math.round(v * 100) / 100;
const report = (name, checked, found, allowed, examples = []) => rows.push({ name, checked, found, allowed, ok: found <= allowed, examples: examples.slice(0, 6) });

/* ---------- distance to the nearest edge of a car road ---------- */
const cell = 16, near = new Map(), key = (i, j) => i + ',' + j;
for (const e of world.edges) {
  if (!e.car) continue;
  const p = e.p;
  for (let a = 0; a + 9 < p.length; a += 5) {
    const k = key(Math.floor(p[a] / cell), Math.floor(p[a + 1] / cell));
    if (!near.has(k)) near.set(k, []);
    near.get(k).push([p[a], p[a + 1], p[a + 5], p[a + 6], (p[a + 3] + p[a + 8]) / 2, (p[a + 4] + p[a + 9]) / 2, e.id]);
  }
}
function toRoad(x, z) {
  let best = [1e9, null]; const I = Math.floor(x / cell), J = Math.floor(z / cell);
  for (let i = I - 1; i <= I + 1; i++) for (let j = J - 1; j <= J + 1; j++) for (const [ax, az, bx, bz, wl, wr, id] of near.get(key(i, j)) || []) {
    const dx = bx - ax, dz = bz - az, l = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l));
    const px = x - ax - dx * t, pz = z - az - dz * t, right = pz * dx - px * dz > 0, d = Math.hypot(px, pz) - (right ? wr : wl);
    if (d < best[0]) best = [d, id];
  }
  return best;
}
function keepOff(name, list, limit) {
  const hit = list.map(([x, z, tag]) => [...toRoad(x, z), r1(x), r1(z), tag]).filter(q => q[0] < limit).sort((a, b) => a[0] - b[0]);
  report(`${name} closer than ${limit} m to the edge of a road`, list.length, hit.length, 0, hit.map(q => [r2(q[0]), ...q.slice(1)]));
}

/* ---------- houses ---------- */
{
  const bad = new Map();
  for (const e of world.edges) for (let a = 0; a < e.p.length; a += 5) {
    const [x, z, , wl, wr] = e.p.slice(a, a + 5);
    world.buildings.forEach((b, i) => {
      if (Math.abs(b.x - x) > 25 || Math.abs(b.z - z) > 25) return;
      const c = Math.cos(b.yaw), s = Math.sin(b.yaw), dx = x - b.x, dz = z - b.z, ex = Math.abs(dx * c - dz * s) - b.w / 2, ez = Math.abs(dx * s + dz * c) - b.d / 2;
      const d = (Math.max(ex, ez) > 0 ? Math.hypot(Math.max(ex, 0), Math.max(ez, 0)) : Math.max(ex, ez)) - Math.max(wl, wr);
      if (d < (e.car ? 0.8 : -0.1) && !(bad.get(e.id + i)?.[0] < d)) bad.set(e.id + i, [r2(d), e.id, b.style, r1(b.x), r1(b.z)]);
    });
  }
  report('houses standing on a road or path', world.buildings.length, bad.size, 0, [...bad.values()].sort((a, b) => a[0] - b[0]));
}
keepOff('poles', world.poles.map(p => [p.x, p.z, p.lamp ? 'lamp' : 'pole']), 0.25);
keepOff('single trees', world.trees.map(t => [t[0], t[1], t[2]]), 0.9);
keepOff('roadside objects', world.props.map(p => [p.x, p.z, p.t]), 0.4);
keepOff('bend mirrors', world.mirrors.map(p => [p.x, p.z, 'mirror']), 0.2);
keepOff('signs', world.signs.map(p => [p.x, p.z, p.t]), 0.2);
{ const pts = []; for (const r of world.rails) for (let i = 0; i + 1 < r.p.length; i += 3) pts.push([r.p[i], r.p[i + 1], r.t]); keepOff('guard rail points', pts, 0.05); }

/* ---------- crossings ---------- */
{
  const segs = [], grid = new Map();
  world.edges.forEach((e, ei) => { const p = e.p, n = p.length / 5; for (let i = 0; i < n - 1; i++) { const a = i * 5, s = [p[a], p[a + 1], p[a + 5], p[a + 6], p[a + 2], p[a + 7], ei, i], k = segs.push(s) - 1; for (const c of new Set([key(Math.floor(s[0] / 20), Math.floor(s[1] / 20)), key(Math.floor(s[2] / 20), Math.floor(s[3] / 20))])) { if (!grid.has(c)) grid.set(c, []); grid.get(c).push(k); } } });
  const seen = new Map();
  for (const [c, list] of grid) {
    const [I, J] = c.split(',').map(Number), other = [];
    for (let i = I - 1; i <= I + 1; i++) for (let j = J - 1; j <= J + 1; j++) other.push(...(grid.get(key(i, j)) || []));
    for (const s of list) for (const t of other) {
      if (t <= s) continue; const A = segs[s], B = segs[t]; if (A[6] === B[6] && Math.abs(A[7] - B[7]) < 4) continue;
      const ux = A[2] - A[0], uz = A[3] - A[1], vx = B[2] - B[0], vz = B[3] - B[1], d = ux * vz - uz * vx; if (Math.abs(d) < 1e-9) continue;
      const u = ((B[0] - A[0]) * vz - (B[1] - A[1]) * vx) / d, v = ((B[0] - A[0]) * uz - (B[1] - A[1]) * ux) / d; if (u < 0 || u > 1 || v < 0 || v > 1) continue;
      const x = A[0] + ux * u, z = A[1] + uz * u, ya = A[4] + (A[5] - A[4]) * u, yb = B[4] + (B[5] - B[4]) * v, node = Math.min(...world.nodes.map(q => Math.hypot(q.x - x, q.z - z))), ea = world.edges[A[6]], eb = world.edges[B[6]];
      seen.set([ea.id, eb.id, Math.round(x / 8), Math.round(z / 8)].join(), { car: ea.car && eb.car, a: ea.id, b: eb.id, x: r1(x), z: r1(z), step: r2(Math.abs(ya - yb)), node: r1(node) });
    }
  }
  const all = [...seen.values()], cars = all.filter(q => q.car && q.node > 9 && q.step < 4.4), foot = all.filter(q => !q.car && q.step > 0.35 && q.step < 2.2).sort((a, b) => b.step - a.step);
  report('two roads crossing without junction or bridge', all.filter(q => q.car).length, cars.length, 0, cars);
  report('footpath crossing a road or path with a step above 0.35 m', all.filter(q => !q.car).length, foot.length, 0, foot);
}

/* ---------- ground above paving, measured on the 2 m triangles that are really drawn ---------- */
{
  const S = 2, cache = new Map(), H = (i, j) => { const k = i * 100003 + j; let v = cache.get(k); if (v === undefined) { v = T.height(i * S, j * S); cache.set(k, v); if (cache.size > 3e6) cache.clear(); } return v; };
  const mesh = (x, z) => { const fx = x / S, fz = z / S, a = Math.floor(fx), b = Math.floor(fz), u = fx - a, v = fz - b, ha = H(a, b), hb = H(a + 1, b), hc = H(a + 1, b + 1), hd = H(a, b + 1); return u > v ? ha + (hb - ha) * u + (hc - hb) * v : ha + (hd - ha) * v + (hc - hd) * u; };
  for (const car of [true, false]) {
    let n = 0, wet = 0; const bad = [], under = [];
    for (const e of world.edges) {
      if (!!e.car !== car) continue; const p = e.p;
      for (let a = 0; a + 9 < p.length; a += 5) {
        const dx = p[a + 5] - p[a], dz = p[a + 6] - p[a + 1], l = Math.hypot(dx, dz) || 1, nx = -dz / l, nz = dx / l;
        for (const t of [0, 0.5]) for (let q = -(p[a + 3] + (p[a + 8] - p[a + 3]) * t) + 0.15, end = p[a + 4] + (p[a + 9] - p[a + 4]) * t - 0.15; q <= end; q += 0.45) {
          const x = p[a] + dx * t + nx * q, z = p[a + 1] + dz * t + nz * q, s = T.surface(x, z, car ? 'car' : 'walk', {}); if (!s || (car && s.kind === 'foot')) continue;
          n++; const d = mesh(x, z) - s.y; if (d > 0) bad.push([r2(d), e.id, r1(x), r1(z)]);
          if (s.y < 236 && inLakeBox(x, z, x, z) && !behindDamXZ(x, z)) { wet++; under.push([e.id, r1(x), r1(z), r2(236 - s.y)]); }
        }
      }
    }
    bad.sort((a, b) => b[0] - a[0]);
    report(`ground above the ${car ? 'road' : 'footpath'} surface by more than 5 cm`, n, bad.filter(q => q[0] > 0.05).length, car ? 12 : 40, bad);
    report(`${car ? 'road' : 'footpath'} points under the reservoir`, n, wet, 0, under);
  }
}

/* ---------- river ---------- */
{
  const p = world.river.p, n = p.length / 5; let all = 0; const dry = [];
  for (let k = 1; k < n - 1; k++) { const dx = p[(k + 1) * 5] - p[(k - 1) * 5], dz = p[(k + 1) * 5 + 1] - p[(k - 1) * 5 + 1], l = Math.hypot(dx, dz); for (const q of [-0.7, -0.35, 0, 0.35, 0.7]) { const x = p[k * 5] - (dz / l) * q * p[k * 5 + 3], z = p[k * 5 + 1] + (dx / l) * q * p[k * 5 + 3], h = T.height(x, z) - p[k * 5 + 2]; all++; if (h > 0.05) dry.push([r2(h), r1(x), r1(z)]); } }
  report('river bed filled with ground', all, dry.length, 4, dry);
}
for (const r of rows) console.log(`${r.ok ? 'ok  ' : 'BAD '} ${r.name}: ${r.found} of ${r.checked}${r.found ? '  ' + JSON.stringify(r.examples) : ''}`);
fs.mkdirSync(root + 'tests/out', { recursive: true });
fs.writeFileSync(root + 'tests/out/world-check.json', JSON.stringify({ at: new Date().toISOString(), rows }, null, 1));
if (rows.some(r => !r.ok)) process.exitCode = 1;
