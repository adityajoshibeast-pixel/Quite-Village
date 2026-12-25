// Offline macro terrain: authored elevation control points + ridged noise + droplet erosion + river, lake and coast carving.
import { gnoise, ridged, fbm, mulberry32, clamp, lerp, smoothstep } from '../../src/core/Noise.js';
export const GRID = { x0: -6400, z0: -5120, step: 20, nx: 641, nz: 513 };
const N = GRID.nx * GRID.nz;
// [x, z, elevation, relief amplitude]
const CP = [
  [700,-3100,96,14],[760,-2500,62,8],[750,-1900,47,7],[700,-1200,35,7],[660,-500,27,5],[620,150,23.5,2],[660,900,19,4],[850,1700,14,5],[1700,2200,11,5],[2900,2450,8,6],[4100,2330,4,3],
  [0,0,62,5],[90,0,51,4],[-160,30,78,10],[-450,0,135,34],[-1000,-100,225,62],[-420,-700,120,34],[-420,700,112,34],[260,120,36,5],[300,900,34,10],
  [-2000,100,300,100],[-3400,300,380,130],[-5200,200,470,170],[-2100,1500,250,85],[-4000,1900,340,130],[-5800,2400,400,150],[-900,1700,150,48],[60,1700,66,22],
  [-1900,-1500,300,95],[-3300,-1900,390,120],[-3900,-3000,500,140],[-3700,-3900,560,130],[-5400,-3800,650,170],[-5600,-1700,540,170],[-2500,-4300,520,130],[-2600,-3000,470,140],[-1300,-4300,455,120],[-1200,-3200,360,115],
  [-300,-4200,370,95],[-200,-3400,250,70],[-3000,-5000,600,150],[0,-5000,500,130],[1500,-5000,420,110],[3200,-4900,390,110],[4400,-4700,170,70],
  [900,-3800,262,26],[1700,-4050,236,16],[2600,-4200,244,20],[1300,-3350,268,46],[2200,-3500,300,55],[3200,-3700,270,65],[3900,-3500,130,46],
  [-600,-2700,150,46],[-700,-2000,108,30],[-300,-2300,84,16],[200,-2400,62,8],[200,-1700,50,7],[100,-1200,52,10],[-500,-1300,120,32],
  [1300,-2700,92,18],[1400,-2100,78,12],[1200,-1600,60,8],[1900,-2400,160,45],[1900,-1700,150,45],[2700,-2400,230,60],
  [1900,-1100,196,30],[2100,-500,232,28],[2050,200,240,26],[2150,900,214,26],[1950,1500,120,24],[1350,-500,92,22],[1300,300,86,20],[1250,1000,70,18],
  [2900,-1300,170,48],[3100,-200,150,42],[3100,800,132,38],[2900,1600,80,24],[3800,-1800,96,36],[3900,-600,70,28],[3850,500,56,22],[3850,1400,52,20],
  [4350,-2900,46,16],[4350,600,8,4],[4350,1200,18,8],
  [470,650,54,7],[300,-1270,66,10],[3500,3200,70,18],[4200,3300,40,12],[3300,4300,130,28],[2300,3300,104,22],[1700,3000,72,14],[2300,4500,170,34],[1200,3500,120,24],[1000,4500,190,36],[300,2700,84,16],[0,3400,140,26],[-200,4400,215,36],[-1000,2700,158,30],[-1200,3700,214,34],[-2200,3200,250,42],[-2300,4400,290,50],[-3800,3700,360,110],[-5600,4400,430,150],[3900,4900,120,30],
];
export const COAST = [[-5400,4760],[-4400,4720],[-3700,4600],[-3150,4960],[-2600,4500],[-2050,4600],[-1600,4960],[-1100,4560],[-650,4520],[-150,4920],[330,4520],[700,4470],[1050,4560],[1450,4930],[1900,4640],[2330,4500],[2800,4640],[3250,4950],[3800,4820],[4500,5050],[5400,5000]];
export const RIVER = [ // x, z, water level, half width
  [925,-3548,184,5],[840,-3380,160,5],[660,-3180,126,5],[740,-2930,95,6],[640,-2640,70,7],[800,-2300,56,8],[700,-1930,46,9],[790,-1570,39,9],[705,-1210,33,10],[740,-860,28.6,11],[704,-540,25.4,12],[706,-280,22.4,13],[707,0,21.4,13],[705,260,20.4,13],[722,600,18.2,12],[664,950,15.4,12],[760,1310,12.6,13],[905,1700,10,14],[1250,2060,8,15],[1760,2150,6.4,16],[2300,2390,4.6,17],[2900,2290,3.2,18],[3500,2470,1.8,20],[4080,2340,0.7,24],[4480,2330,0.1,34],[4760,2340,0,60]];
export const LAKE = { level: 236, blobs: [[1010,-3650,70,150],[1200,-3780,150,170],[1480,-3960,250,200],[1850,-4090,300,210],[2300,-4160,300,210],[2720,-4260,230,180],[2980,-4330,130,130],[1420,-4260,120,130],[1380,-4420,80,110],[2290,-3920,120,130],[2330,-3800,70,100],[1780,-3830,90,110],[2650,-4460,90,110]] };
export const DAM = { x: 968, z: -3618, yaw: 0, crest: 240.5, half: 95, foot: 184 };
export function catmull(pts, stepLen, dims) {
  const out = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
    const L = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]), n = Math.max(1, Math.round(L / stepLen));
    const k = 0.5, d = (a, b) => Math.max(1e-3, Math.pow(Math.hypot(a[0] - b[0], a[1] - b[1]), k));
    const t0 = 0, t1 = d(p0, p1), t2 = t1 + d(p1, p2), t3 = t2 + d(p2, p3);
    for (let j = 0; j < n; j++) {
      const t = t1 + (t2 - t1) * j / n, o = [];
      for (let c = 0; c < dims; c++) {
        if (c >= 2) { const u = j / n; o.push(p1[c] + (p2[c] - p1[c]) * u); continue; }
        const A1 = i === 0 ? p1[c] : (t1 - t) / (t1 - t0) * p0[c] + (t - t0) / (t1 - t0) * p1[c];
        const A2 = (t2 - t) / (t2 - t1) * p1[c] + (t - t1) / (t2 - t1) * p2[c];
        const A3 = i === pts.length - 2 ? p2[c] : (t3 - t) / (t3 - t2) * p2[c] + (t - t2) / (t3 - t2) * p3[c];
        const B1 = (t2 - t) / (t2 - t0) * A1 + (t - t0) / (t2 - t0) * A2;
        const B2 = (t3 - t) / (t3 - t1) * A2 + (t - t1) / (t3 - t1) * A3;
        o.push((t2 - t) / (t2 - t1) * B1 + (t - t1) / (t2 - t1) * B2);
      }
      out.push(o);
    }
  }
  out.push(pts[pts.length - 1].slice(0, dims));
  return out;
}
export function coastX(z) {
  const c = COAST; let i = 0; while (i < c.length - 2 && z > c[i + 1][0]) i++;
  const t = clamp((z - c[i][0]) / (c[i + 1][0] - c[i][0]), 0, 1), u = t * t * (3 - 2 * t);
  return c[i][1] + (c[i + 1][1] - c[i][1]) * u + 26 * gnoise(z / 190, 3.3, 71) + 9 * gnoise(z / 60, 1.3, 72);
}
export function buildBase(log = console.log) {
  const { x0, z0, step, nx, nz } = GRID; const H = new Float64Array(N);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const x = x0 + i * step, z = z0 + j * step;
    const wx = x + 120 * gnoise(x / 700, z / 700, 5), wz = z + 120 * gnoise(x / 700, z / 700, 6);
    let sw = 0, sh = 0, sa = 0;
    for (const c of CP) { const dx = wx - c[0], dz = wz - c[1], d2 = dx * dx + dz * dz + 48000, w = 1 / (d2 * d2); sw += w; sh += w * c[2]; sa += w * c[3]; }
    const h0 = sh / sw, a = sa / sw;
    const r = ridged(x / 1500, z / 1500, 11, 5), f = fbm(x / 420, z / 420, 23, 4);
    H[j * nx + i] = h0 + a * ((r - 0.42) * 1.7 + 0.35 * f);
  }
  erode(H, 260000, log);
  blur(H, 2);
  // lake basin
  const lakeD = lakeField;
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const x = x0 + i * step, z = z0 + j * step, k = j * nx + i;
    const L = lakeD(x, z); // >0 inside
    if (L > -0.9 && !behindDam(x, z) && !(L < -0.25 && Math.hypot(x - DAM.x, z - DAM.z) < 260)) {
      const inside = LAKE.level - 15 * smoothstep(0, 0.9, L), shore = LAKE.level + 1.2 + 34 * Math.pow(clamp(-L / 0.9, 0, 1), 1.25);
      if (L > 0) H[k] = Math.min(inside, LAKE.level - 0.8); else H[k] = lerp(Math.max(shore, LAKE.level + 1.2), Math.max(H[k], LAKE.level + 1.5), smoothstep(0, 0.9, -L));
    }
  }
  // river valley
  const riv = catmull(RIVER, 18, 4);
  const best = new Float64Array(N).fill(1e9), lvl = new Float64Array(N), hw = new Float64Array(N);
  for (let s = 0; s < riv.length; s++) {
    const [rx, rz, rl, rw] = riv[s]; const R = 460;
    const i0 = Math.max(0, Math.floor((rx - R - x0) / step)), i1 = Math.min(nx - 1, Math.ceil((rx + R - x0) / step)), j0 = Math.max(0, Math.floor((rz - R - z0) / step)), j1 = Math.min(nz - 1, Math.ceil((rz + R - z0) / step));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const d = Math.hypot(x0 + i * step - rx, z0 + j * step - rz), k = j * nx + i; if (d < best[k]) { best[k] = d; lvl[k] = rl; hw[k] = rw; } }
  }
  for (let k = 0; k < N; k++) if (best[k] < 460) {
    const z = z0 + Math.floor(k / nx) * step; const x = x0 + (k % nx) * step; if (lakeD(x, z) > -0.35 && !behindDam(x, z)) continue;
    const gorge = smoothstep(-2700, -3150, z), spur = smoothstep(380, 480, z) * (1 - smoothstep(760, 900, z)); const W = lerp(lerp(lerp(330, 250, smoothstep(-1000, -400, z)), 105, spur), 95, gorge) * (z > 1500 ? 0.8 : 1);
    const d = best[k], bank = lvl[k] + 1.9 + Math.max(0, d - hw[k] - 14) * lerp(0.012, 0.3, gorge);
    const t = smoothstep(hw[k] + 26, hw[k] + W, d); const target = lerp(bank, Math.max(H[k], lvl[k] + 1.9), t); H[k] = target; if (d < hw[k] + 4) H[k] = Math.min(H[k], lvl[k] - 1);
  }
  // coast
  for (let j = 0; j < nz; j++) { const z = z0 + j * step, cx = coastX(z); let hx = 0; { const a = coastX(z - 260), b = coastX(z + 260); hx = clamp((cx - (a + b) / 2) / 170, -1, 1); }
    for (let i = 0; i < nx; i++) { const x = x0 + i * step, k = j * nx + i, sd = cx - x; if (sd > 700) continue;
      if (sd <= 0) { H[k] = Math.max(-26, -0.9 + sd * 0.05); continue; }
      const cliff = smoothstep(0.05, 0.6, hx) * (Math.abs(z - 2330) < 420 || Math.abs(z - 640) < 520 ? 0 : 1), s = lerp(0.05, 0.62, cliff), lim = 1.0 + sd * s + Math.max(0, sd - 120) * 0.3 + (cliff > 0.3 ? 5 * smoothstep(4, 26, sd) : 0);
      H[k] = Math.max(1.0, Math.min(Math.max(H[k], 2.4 + sd * 0.012), lim)); } }
  return H;
}
export function behindDam(x, z) { // true on the downstream (south-west) side of the dam axis
  const nx = 0.47, nz = -0.883; // upstream normal
  return (x - DAM.x) * nx + (z - DAM.z) * nz < 0;
}
export function lakeField(x, z) { let v = 0; for (const b of LAKE.blobs) { const dx = (x - b[0]) / b[2], dz = (z - b[1]) / b[3]; const q = 1 - (dx * dx + dz * dz) * 0.8; if (q > -1.2) { const e = Math.exp(2.4 * q); v += e; } } const f = Math.log(v + 1e-9) / 2.4; return f + 0.16 * gnoise(x / 130, z / 130, 41); }
function blur(H, n) { const { nx, nz } = GRID; for (let q = 0; q < n; q++) { const T = H.slice(); for (let j = 1; j < nz - 1; j++) for (let i = 1; i < nx - 1; i++) { const k = j * nx + i; H[k] = T[k] * 0.4 + (T[k - 1] + T[k + 1] + T[k - nx] + T[k + nx]) * 0.11 + (T[k - nx - 1] + T[k - nx + 1] + T[k + nx - 1] + T[k + nx + 1]) * 0.04; } } }
function erode(H, drops, log) {
  const { nx, nz } = GRID, rnd = mulberry32(4242); const cap = 6, dep = 0.28, ero = 0.28, evap = 0.018, inertia = 0.06, minS = 0.012;
  const t = Date.now();
  for (let n = 0; n < drops; n++) {
    let x = rnd() * (nx - 3) + 1, z = rnd() * (nz - 3) + 1, dx = 0, dz = 0, sp = 1, wa = 1, sed = 0;
    for (let l = 0; l < 46; l++) {
      const ix = x | 0, iz = z | 0, fx = x - ix, fz = z - iz, k = iz * nx + ix;
      const a = H[k], b = H[k + 1], c = H[k + nx], d = H[k + nx + 1];
      const gx = (b - a) * (1 - fz) + (d - c) * fz, gz = (c - a) * (1 - fx) + (d - b) * fx, h = a * (1 - fx) * (1 - fz) + b * fx * (1 - fz) + c * (1 - fx) * fz + d * fx * fz;
      dx = dx * inertia - gx * (1 - inertia); dz = dz * inertia - gz * (1 - inertia); const m = Math.hypot(dx, dz); if (m < 1e-6) break; dx /= m; dz /= m; x += dx; z += dz;
      if (x < 1 || z < 1 || x >= nx - 2 || z >= nz - 2) break;
      const jx = x | 0, jz = z | 0, gx2 = x - jx, gz2 = z - jz, q = jz * nx + jx; const h2 = H[q] * (1 - gx2) * (1 - gz2) + H[q + 1] * gx2 * (1 - gz2) + H[q + nx] * (1 - gx2) * gz2 + H[q + nx + 1] * gx2 * gz2;
      const dh = h2 - h, cp = Math.max(-dh / 20, minS) * sp * wa * cap * 6;
      if (sed > cp || dh > 0) { const q0 = dh > 0 ? Math.min(dh, sed) : (sed - cp) * dep; sed -= q0; H[k] += q0 * (1 - fx) * (1 - fz); H[k + 1] += q0 * fx * (1 - fz); H[k + nx] += q0 * (1 - fx) * fz; H[k + nx + 1] += q0 * fx * fz; }
      else { const q0 = Math.min((cp - sed) * ero, -dh); sed += q0; H[k] -= q0 * (1 - fx) * (1 - fz); H[k + 1] -= q0 * fx * (1 - fz); H[k + nx] -= q0 * (1 - fx) * fz; H[k + nx + 1] -= q0 * fx * fz; }
      sp = Math.sqrt(Math.max(0.05, sp * sp - dh * 0.35)); if (sp > 6) sp = 6; wa *= 1 - evap;
    }
  }
  log(`erosion ${drops} drops ${(Date.now() - t) / 1000}s`);
}
export function sampleGrid(H, x, z) { const { x0, z0, step, nx, nz } = GRID; const fx = clamp((x - x0) / step, 0, nx - 1.001), fz = clamp((z - z0) / step, 0, nz - 1.001), i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, k = j * nx + i; return H[k] * (1 - u) * (1 - v) + H[k + 1] * u * (1 - v) + H[k + nx] * (1 - u) * v + H[k + nx + 1] * u * v; }
