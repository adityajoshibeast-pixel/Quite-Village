import { BLOCK } from './Colliders.js';
/**
 * Bodies below the roads that leave the ground: slabs, girders, piers and abutments of the bridges,
 * and the concrete gravity dam that carries the reservoir road. Built tile by tile together with the scenery.
 */
const DX = 968, DZ = -3618, UX = 0.858, UZ = 0.514, NX = -0.514, NZ = 0.858; // unit vectors along the crest and downstream
const YAW = Math.atan2(-UZ, UX), CREST = 240.42, LIP = 237.2, K = 0.72, HALF = 3.9, A0 = -84, A1 = 100, STEP = 4;
const CHUTE = [-12, 0, 12, 24], SILL = 233.4; // three spillway bays between four piers
const at = (a, c) => [DX + UX * a + NX * c, DZ + UZ * a + NZ * c];
/** Distance of a point downstream of the dam's centre line, and the point moved back onto that line. */
export const damSide = (x, z) => (x - DX) * NX + (z - DZ) * NZ;
export const ontoDam = (x, z, c) => [x - NX * c, z - NZ * c];
/** Ground that lies inside the dam: nothing grows there. */
export function underDam(x, z, h) { const dx = x - DX, dz = z - DZ, a = dx * UX + dz * UZ, c = dx * NX + dz * NZ; if (a < A0 || a > A1 || c < -5.5 || c > 42 || h > CREST - 0.6) return false; return c < HALF + 1.5 || LIP - (c - HALF) / K > h - 1.6; }
/** Four corners with an intended normal; the winding follows from it, so no face can end up inside out. */
function face(g, P, n, uv) {
  const id = P.map((p, k) => g.v(p[0], p[1], p[2], n[0], n[1], n[2], uv[k][0] / g.tile, uv[k][1] / g.tile)); const [a, b, c] = P; const e = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], f = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const s = (e[1] * f[2] - e[2] * f[1]) * n[0] + (e[2] * f[0] - e[0] * f[2]) * n[1] + (e[0] * f[1] - e[1] * f[0]) * n[2]; if (s > 0) g.q4(id[0], id[1], id[2], id[3]); else g.q4(id[3], id[2], id[1], id[0]);
}
/** Where the sloping face meets the ground, as a distance downstream. */
function toe(T, a, y0) { let c = HALF; for (; c < 60; c += 0.75) { const [x, z] = at(a, c); if (y0 - (c - HALF) / K < T.height(x, z) - 0.5) break; } return c; }
export function dam(S, g, x0, z0, size, grp, far) {
  const T = S.terrain, cx = x0 + size / 2, cz = z0 + size / 2; if (Math.hypot(cx - DX, cz - DZ) > size * 0.75 + 130) return; const st = far ? 12 : STEP, dn = [NX * 0.812, 0.584, NZ * 0.812];
  const P = (a, c, y) => { const [x, z] = at(a, c); return [x - x0, y, z - z0]; }, ground = (a, c) => { const [x, z] = at(a, c); return T.height(x, z); }; const inTile = (a) => { const [x, z] = at(a, 0); return x >= x0 && x < x0 + size && z >= z0 && z < z0 + size; };
  for (let a = A0; a < A1; a += st) {
    const b = Math.min(A1, a + st), m = (a + b) / 2; if (!inTile(m)) continue; const ga = ground(a, HALF), gb = ground(b, HALF); if (Math.min(ga, gb) > CREST - 0.7) continue;
    const chute = m > CHUTE[0] && m < CHUTE[3], y0 = chute ? SILL - 0.4 : LIP, block = Math.floor((a - A0) / 12), tone = [0xd3cfc3, 0xc9c5b8, 0xcfccc2][block % 3]; const col = () => g.mat('concrete', chute ? 0xb4b2a7 : tone, { r: 1.05 });
    col(); g.t3 = 255; face(g, [P(a, -HALF, CREST), P(b, -HALF, CREST), P(b, HALF, CREST), P(a, HALF, CREST)], [0, 1, 0], [[a, 0], [b, 0], [b, 2 * HALF], [a, 2 * HALF]]);
    const ua = Math.max(230, ground(a, -HALF) - 1), ub = Math.max(230, ground(b, -HALF) - 1); if (Math.min(ua, ub) < CREST - 0.3) face(g, [P(a, -HALF, CREST), P(b, -HALF, CREST), P(b, -HALF, Math.min(ub, CREST - 0.01)), P(a, -HALF, Math.min(ua, CREST - 0.01))], [-NX, 0, -NZ], [[a, 0], [b, 0], [b, CREST - ub], [a, CREST - ua]]);
    if (far && chute) { g.mat('metal', 0x5d766f, { r: 1.1 }); face(g, [P(a, HALF, 239), P(b, HALF, 239), P(b, HALF, y0), P(a, HALF, y0)], [NX, 0, NZ], [[a, 0], [b, 0], [b, 6], [a, 6]]); col(); } const lip = chute ? 239 : LIP; const la = Math.max(lip, Math.min(ga - 0.6, CREST - 0.01)), lb = Math.max(lip, Math.min(gb - 0.6, CREST - 0.01)); face(g, [P(a, HALF, CREST), P(b, HALF, CREST), P(b, HALF, lb), P(a, HALF, la)], [NX, 0, NZ], [[a, 0], [b, 0], [b, CREST - lb], [a, CREST - la]]);
    const ca = toe(T, a, y0), cb = toe(T, b, y0), L = Math.max(ca, cb) - HALF; if (L < 0.5) continue; const n = far ? 2 : Math.max(1, Math.ceil(L / 3)); const Y = (c) => y0 - (c - HALF) / K;
    for (let k = 0; k < n; k++) { const t0 = k / n, t1 = (k + 1) / n, c = [HALF + (ca - HALF) * t0, HALF + (cb - HALF) * t0, HALF + (cb - HALF) * t1, HALF + (ca - HALF) * t1]; col(); g.t3 = Math.round(255 * (1 - 0.30 * t0)); face(g, [P(a, c[0], Y(c[0])), P(b, c[1], Y(c[1])), P(b, c[2], Y(c[2])), P(a, c[3], Y(c[3]))], dn, c.map((q, i) => [i === 1 || i === 2 ? b : a, (q - HALF) * 1.71])); }
    if (far) continue;
    // construction joints: a dark line every twelve metres and one for each four-metre lift
    const line = (Q) => { g.mat('concrete', 0x8b887d, { r: 1.2 }); face(g, Q.map(q => q.map((v, i) => v + dn[i] * 0.014)), dn, [[0, 0], [1, 0], [1, 1], [0, 1]]); };
    if ((a - A0) % 12 === 0) line([P(a - 0.05, HALF, y0), P(a + 0.05, HALF, y0), P(a + 0.05, ca, Y(ca)), P(a - 0.05, ca, Y(ca))]); for (let y = Math.floor(y0 / 4) * 4; y > 180; y -= 4) { const c = HALF + (y0 - y) * K; if (y > y0 - 0.5 || c > Math.min(ca, cb)) continue; line([P(a, c, y), P(b, c, y), P(b, c + 0.05, y - 0.07), P(a, c + 0.05, y - 0.07)]); }
    if (chute) { // gate below the deck and the rounded sill in front of it
      g.mat('metal', 0x5d766f, { r: 1.1 }); face(g, [P(a, 2.4, 239), P(b, 2.4, 239), P(b, 2.4, SILL), P(a, 2.4, SILL)], [NX, 0, NZ], [[a, 0], [b, 0], [b, 5.6], [a, 5.6]]); g.mat('metal', 0x4a5f59, { r: 1.1 }); for (const y of [234.2, 235.7, 237.2, 238.6]) face(g, [P(a, 2.62, y + 0.14), P(b, 2.62, y + 0.14), P(b, 2.62, y - 0.14), P(a, 2.62, y - 0.14)], [NX, 0, NZ], [[a, 0], [b, 0], [b, 0.3], [a, 0.3]]);
      g.mat('concrete', 0x9d9a90, { ao: 0.6 }); face(g, [P(a, 2.4, 239), P(b, 2.4, 239), P(b, HALF, 239), P(a, HALF, 239)], [0, -1, 0], [[a, 0], [b, 0], [b, 1.5], [a, 1.5]]); g.mat('concrete', 0xb4b2a7); face(g, [P(a, 2.4, SILL), P(b, 2.4, SILL), P(b, HALF, SILL - 0.4), P(a, HALF, SILL - 0.4)], [NX * 0.26, 0.966, NZ * 0.26], [[a, 0], [b, 0], [b, 1.5], [a, 1.5]]);
    }
    if ((a - A0) % 12 === 0 && grp) { const c1 = toe(T, a + 6, LIP), low = ground(a + 6, c1) - 3; for (let k = 1; k <= 3; k++) { const c = HALF + (c1 - HALF) * k / 3 - 0.6, mid = (c - HALF) / 2, [x, z] = at(a + 6, mid); S.colliders.box({ x, z, hx: 6.02, hz: (c + HALF) / 2, y0: low, y1: LIP - (c - HALF) / K, yaw: YAW, mask: BLOCK.ALL, tag: 'dam' }, grp); } }
  }
  if (far) return;
  for (const a of CHUTE) { if (!inTile(a)) continue; const end = LIP - (toe(T, a, LIP) - HALF) / K, rows = [CREST, 239, LIP, SILL - 0.4]; for (let y = SILL - 3.4; y > end - 1; y -= 3) rows.push(y); rows.push(end - 1.2); const co = (y) => HALF + Math.max(0, LIP - y) * K + 1.1, ci = (y) => (y > SILL - 0.4 ? 2.3 : HALF + (SILL - 0.4 - y) * K - 0.2);
    g.mat('concrete', 0xd6d2c7); for (let k = 0; k < rows.length - 1; k++) { const y = rows[k], w = rows[k + 1]; for (const s of [-1, 1]) face(g, [P(a + s * 0.7, ci(y), y), P(a + s * 0.7, co(y), y), P(a + s * 0.7, co(w), w), P(a + s * 0.7, ci(w), w)], [UX * s, 0, UZ * s], [[ci(y), y], [co(y), y], [co(w), w], [ci(w), w]].map(q => [q[0], -q[1]])); const q = y > LIP + 0.01 ? [NX, 0, NZ] : dn; face(g, [P(a - 0.7, co(y), y), P(a + 0.7, co(y), y), P(a + 0.7, co(w), w), P(a - 0.7, co(w), w)], q, [[0, -y], [1.4, -y], [1.4, -w], [0, -w]]); }
    face(g, [P(a - 0.7, 2.3, CREST), P(a + 0.7, 2.3, CREST), P(a + 0.7, co(CREST), CREST), P(a - 0.7, co(CREST), CREST)], [0, 1, 0], [[0, 0], [1.4, 0], [1.4, 2], [0, 2]]); }
  { const m = 6; if (inTile(m)) { const c = toe(T, m, SILL - 0.4), y = SILL - 0.4 - (c - HALF) / K + 0.35, end = Math.min(...[-10, 0, 6, 14, 22].map(a => ground(a, c + 10))) - 1.5; const [x, z] = at(m, c + 4); g.push().translate(x - x0, 0, z - z0).rotY(YAW); g.mat('concrete', 0xbdbab0); g.box(0, end, 0, 37.4, y - end, 11, { bevel: 0.06 }); for (const s of [-1, 1]) g.box(s * 18.1, end, 0.4, 1.1, y - end + 1.7, 12, { bevel: 0.06 }); for (let k = -4; k <= 4; k++) g.box(k * 3.7, y, 4.3, 1.4, 0.9, 1.5, { bevel: 0.05 }); g.pop(); if (grp) S.colliders.box({ x, z, hx: 18.7, hz: 5.6, y0: end, y1: y, yaw: YAW, mask: BLOCK.ALL, tag: 'dam' }, grp); } }
}
/** Every road segment that runs on a bridge, except the crest of the dam. */
function spans(world) {
  const out = []; for (const e of world.edges) { if (!e.car || !e.fl) continue; const p = e.p, n = p.length / 5; let run = 0; for (let i = 0; i < n - 1; i++) { if (!(e.fl[i] & 1) || !(e.fl[i + 1] & 1)) { run = 0; continue; } const a = i * 5, b = a + 5, x = (p[a] + p[b]) / 2, z = (p[a + 1] + p[b + 1]) / 2; if (Math.hypot(x - DX, z - DZ) < 125) continue; out.push({ x, z, y: (p[a + 2] + p[b + 2]) / 2, dy: p[b + 2] - p[a + 2], dx: p[b] - p[a], dz: p[b + 1] - p[a + 1], l: (p[a + 3] + p[b + 3]) / 2, r: (p[a + 4] + p[b + 4]) / 2, run: run++, first: run === 1, last: !(e.fl[i + 2] & 1) }); } } return out;
}
export function bridges(S, g, x0, z0, size, grp) {
  if (!S.spans) S.spans = spans(S.world); const T = S.terrain;
  for (const q of S.spans) { if (q.x < x0 || q.x >= x0 + size || q.z < z0 || q.z >= z0 + size) continue; const len = Math.hypot(q.dx, q.dz), yaw = Math.atan2(q.dx, q.dz), W = q.l + q.r + 0.8, off = (q.l - q.r) / 2, gr = T.height(q.x, q.z);
    g.push().translate(q.x - x0, q.y, q.z - z0).rotY(yaw); g.push().rotX(-Math.atan2(q.dy, len)); g.mat('concrete', 0xc6c2b6, { r: 1.05 }); g.box(off, -0.68, 0, W, 0.6, len + 0.03, { skip: 'zZ' }); g.mat('metal', 0x6f8a82, { r: 1, ao: 0.85 }); for (const s of [-1, 1]) g.box(off + s * W * 0.27, -1.34, 0, 0.42, 0.66, len + 0.03, { skip: 'zZY' }); g.pop();
    if (q.run % 5 === 2 && !q.last && gr < q.y - 2.9) { g.mat('concrete', 0xbdb9ad); g.box(off, -1.95, 0, W - 0.6, 0.62, 1.35, { bevel: 0.05 }); const b = gr - q.y - 1.5; g.box(off, b, 0, W - 2.4, -1.95 - b, 0.9, { bevel: 0.12 }); S.colliders.box({ x: q.x, z: q.z, hx: (W - 2.4) / 2, hz: 0.48, y0: gr - 1, y1: q.y - 1.4, yaw, mask: BLOCK.WALK, tag: 'pier' }, grp); }
    if (q.first || q.last) { const s = q.last ? 1 : -1, b = Math.min(-1.6, gr - q.y - 1.2); g.mat('concrete', 0xc9c5b9); g.box(off, b, s * len / 2, W + 0.5, -0.68 - b, 1.1, { bevel: 0.05 }); }
    g.pop(); }
}
