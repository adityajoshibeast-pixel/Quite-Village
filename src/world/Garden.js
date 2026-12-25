import { mulberry32 } from '../core/Noise.js';
import * as P from './Props.js';
/** Weathered rock: a squat dome with a few broken faces. */
export function rock(g, x, z, r, h, seed, tint = 0xb4afa3) {
  const q = mulberry32(seed), a1 = q() * 6.283, a2 = q() * 6.283, sq = 0.72 + 0.3 * q(); g.mat('rock', tint, { scale: 0.42, r: 1.05 });
  g.sheet(16, 8, (u, v) => { const a = -u * 6.28319, k = Math.pow(Math.cos(v * 1.5), 0.62), f = r * k * (1 + 0.13 * Math.sin(a * 2 + a1) + 0.09 * Math.sin(a * 5 + a2) + 0.05 * Math.sin(a * 9 + v * 6)); return [x + Math.cos(a) * f, -0.12 + v * (h + 0.12) + 0.05 * h * Math.sin(a * 3 + a2) * v, z + Math.sin(a) * f * sq]; }, { su: r * 5, sv: h + r });
}
/**
 * The walled garden below the house, in metres around its centre: a raked gravel bed with stone groups west of the path, a clipped
 * planting under a pine to the east, lantern, water basin, bench and bamboo fence. The eight leaf piles keep clear ground around them.
 * @param {Geo} g @param {Function} box (x, y, z, w, h, d, yaw, opts) @param {Function} post (x, y, z, r, h, opts)
 */
export function garden(g, box, post) {
  // raked bed with a stone edge; low enough to step over
  const bx = -4.9, bz = -0.3, w = 6.9, d = 7.6; g.mat('sand', 0xfbf7ee, { scale: 0.55, r: 1.1 }); g.box(bx, -0.05, bz, w, 0.08, d, { skip: 'y' }); g.mat('ishigaki', 0xe9e5da, { scale: 0.5 }); for (const s of [-1, 1]) { g.box(bx + s * w / 2, -0.12, bz, 0.16, 0.22, d + 0.16, { bevel: 0.03 }); g.box(bx, -0.12, bz + s * d / 2, w + 0.16, 0.22, 0.16, { bevel: 0.03 }); }
  const isle = (x, z, r) => { g.mat('moss', 0x7f9a55, { scale: 0.5, r: 1.2 }); g.lathe([[r, 0.02], [r * 0.93, 0.075], [r * 0.6, 0.12], [0, 0.135]], 22, x, 0, z); }; isle(-6.1, -1.7, 1.15); isle(-3.4, 1.7, 0.85); isle(-3.2, -2.6, 0.55);
  for (const [x, z, r, h, s] of [[-6.4, -1.9, 0.52, 1.05, 11], [-5.6, -1.45, 0.36, 0.5, 12], [-6.0, -1.05, 0.3, 0.3, 13], [-3.6, 1.6, 0.46, 0.42, 14], [-2.95, 1.95, 0.27, 0.62, 15], [-3.2, -2.6, 0.33, 0.36, 16]]) { rock(g, x, z, r, h, s); post(x, -0.2, z, r * 0.85, h + 0.2, { tag: 'rock' }); }
  // lantern, basin with a bamboo spout, bench, stepping stones
  g.push().translate(-0.85, 0, 2.7); P.lantern(g, 0.92); g.pop(); post(-0.85, 0, 2.7, 0.33, 1.9, { tag: 'garden lantern' });
  g.push().translate(-0.95, 0, 1.45); g.mat('moss', 0xcfcabc); g.lathe([[0.30, 0], [0.34, 0.1], [0.33, 0.42], [0.27, 0.46], [0.25, 0.44], [0.22, 0.34], [0, 0.33]], 20); g.mat('plain', 0x33433f, { r: 0.08 }); g.cyl(0, 0.40, 0, 0.245, 0.245, 0.006, 20, { caps: 'top' }); g.mat('straw', 0xb9c078, { r: 0.7 }); g.tube([[-0.62, 0.0, -0.1], [-0.62, 0.62, -0.1]], 0.03, 8, { caps: 1 }); g.tube([[-0.66, 0.58, -0.1], [-0.12, 0.53, -0.02]], 0.022, 8, { caps: 1 }); g.pop(); post(-0.95, 0, 1.45, 0.36, 0.7, { tag: 'water basin' });
  P.stoneBench(g, 3.3, 0.2, 1.5, Math.PI / 2); box(3.3, 0, 0.2, 0.46, 0.5, 1.5, 0, { tag: 'garden bench' });
  for (const [x, z, r, s] of [[1.95, 1.5, 0.27, 21], [2.5, 1.05, 0.24, 22], [-0.25, 0.55, 0.28, 23], [-0.9, 0.1, 0.25, 24]]) { const q = mulberry32(s); g.mat('flagstone', 0xf1ede2, { scale: 0.45 }); g.lathe([[r * 1.08, -0.05], [r, 0.035], [r * 0.9, 0.05], [0, 0.052]], 9 + Math.floor(q() * 4), x, 0, z); }
  // rocks at the foot of the pine
  for (const [x, z, r, h, s] of [[5.7, -0.35, 0.34, 0.38, 31], [7.35, -1.0, 0.42, 0.52, 32], [6.7, -2.45, 0.28, 0.26, 33]]) { rock(g, x, z, r, h, s, 0xa9a698); post(x, -0.2, z, r * 0.85, h + 0.2, { tag: 'rock' }); }
  // bamboo fence on two sides
  P.bambooFence(g, -13.3, -0.6, 17.4, 1.15, Math.PI / 2); box(-13.3, 0, -0.6, 0.14, 1.2, 17.4, 0, { tag: 'fence' }); for (const [x, l] of [[-7.9, 10.6], [8.1, 10.2]]) { P.bambooFence(g, x, -9.4, l, 1.15, 0); box(x, 0, -9.4, l, 1.2, 0.14, 0, { tag: 'fence' }); }
}
/** Gate at the foot of the shrine steps: tall vermilion torii with name board, a straw rope, two stone lanterns and a name stone. */
export function shrineGate(g, box, post) {
  const w = 5.0, h = 5.5; P.torii(g, w, h, { plaque: 'shrine' }); P.rope(g, [-w / 2 + 0.2, h * 0.74, 0.2], [w / 2 - 0.2, h * 0.74, 0.2], 0.06, 0.22, 4); for (const s of [-1, 1]) { post(s * w / 2, -0.4, 0, 0.29, h + 0.4, { tag: 'torii' }); g.push().translate(s * 3.55, 0, 0.75); g.mat('ishigaki', 0xe4e0d4, { scale: 0.5 }); g.box(0, -0.5, 0, 0.95, 0.66, 0.95, { bevel: 0.04 }); g.translate(0, 0.16, 0); P.lantern(g, 1.05, 1); g.pop(); post(s * 3.55, -0.4, 0.75, 0.42, 2.8, { tag: 'lantern' }); }
  g.push().translate(-4.75, 0, 1.05); g.mat('moss', 0xd6d2c6); g.box(0, -0.5, 0, 0.8, 0.74, 0.6, { bevel: 0.04 }); g.box(0, 0.24, 0, 0.40, 2.0, 0.30, { bevel: 0.03 }); g.sign('shrine', 0, 1.62, 0.156, 0.34, 0.17); g.pop(); box(-4.75, -0.4, 1.05, 0.8, 2.6, 0.6, 0, { tag: 'name stone' });
}
/** Smaller stone gate where the steps reach the terrace. */
export function stoneGate(g, box, post) { const w = 4.3, h = 4.1; P.torii(g, w, h, { stone: true }); for (const s of [-1, 1]) post(s * w / 2, -0.4, 0, 0.24, h + 0.4, { tag: 'torii' }); void box; }
