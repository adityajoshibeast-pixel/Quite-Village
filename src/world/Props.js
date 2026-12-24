/**
 * Props.js — everything that furnishes the streets: plot walls, fences, hedges and gates,
 * utility poles with their cables, shop-front details, benches, stone lanterns, map boards
 * and the boundaries that keep the walk inside the town.
 * Pure geometry (GeoBatch + Colliders), shared by the game and the bake tool.
 */
import { Random } from '../core/Rng.js';
import { FOOTPRINTS, GARDEN, inRect, LEVEL, MAP_BOARDS, OVERLOOK, RIVER, ROADS, SHRINE, TRACK } from './Layout.js';
import { groundPieces, openIntervals, railRun, wallRun } from './Streets.js';

/** Which sides of each road get a plot wall ('n' = the side towards -Z, and so on). */
const WALL_SIDES = {
  main: ['n', 's'],
  'laneA-n': ['e', 'w', 'n'],
  'laneA-s': ['e', 'w'],
  'laneB-n': ['e', 'w', 'n'],
  'laneB-s': ['e', 'w'],
  'laneC-n': ['e', 'w', 'n'],
  'laneC-s': ['e', 'w'],
  'north-1': ['n', 's'],
  'north-2': ['n', 's'],
  upper: ['w', 'n'],
  riverside: ['n', 'w', 'e'],
  southbank: ['s', 'w', 'e']
};

/** Areas where no plot wall is generated (public open spaces, hand-built plots). */
const OPEN_ZONES = [
  [-400, -400, -74.5, 400], // railway and coast
  [29.75, 0, 66.2, 41.6], // cherry park
  [18.3, 16.9, 30, 36.1] // the garden has its own wall
];

const PRODUCE = [0xe07b1f, 0xb5301f, 0x4f7d2a, 0xe8e4d2, 0x4b2a57, 0xd9b23a];
const BIKE_COLORS = [0x2f5d8a, 0x8a2f2f, 0x2c2c2e, 0x6f7f3a, 0xd8d4c8];

function setbackOf(road) {
  return road.id === 'main' ? 1.0 : 0.6;
}

/** Concrete-block, plaster, plank or hedge boundary along a straight axis-aligned line. */
function boundary(ctx, style, alongX, fixed, s, e) {
  const { batch, colliders } = ctx;
  const x0 = alongX ? s : fixed;
  const z0 = alongX ? fixed : s;
  const x1 = alongX ? e : fixed;
  const z1 = alongX ? fixed : e;
  if (style === 'block') {
    wallRun(ctx, 'concreteBlock', x0, z0, x1, z1, 0.15, 1.32, { cap: 'concrete', capHeight: 0.07 });
    return;
  }
  if (style === 'plaster') {
    wallRun(ctx, 'plaster', x0, z0, x1, z1, 0.24, 1.5, { cap: 'roofTileDark', capHeight: 0.13, capOver: 0.3 });
    return;
  }
  for (const p of groundPieces(ctx, s, e, fixed, alongX)) {
    const len = p.e - p.s;
    const mid = (p.s + p.e) / 2;
    const px = alongX ? mid : fixed;
    const pz = alongX ? fixed : mid;
    const sx = alongX ? len : 0;
    const sz = alongX ? 0 : len;
    if (style === 'plank') {
      const top = p.hi + 1.68;
      const lo = p.lo - 0.3;
      batch.box('darkWood', px, (top + lo) / 2, pz, sx + 0.035, top - lo, sz + 0.035, 0, { uv: 'keep', uvScale: [len, top - lo] });
      batch.box('darkWood', px, top + 0.03, pz, sx + 0.12, 0.06, sz + 0.12, 0, { occlude: false });
      const n = Math.max(1, Math.round(len / 1.8));
      for (let i = 0; i <= n; i++) {
        const t = p.s + (len * i) / n;
        batch.box('darkWood', alongX ? t : fixed, (top + lo) / 2, alongX ? fixed : t, 0.1, top - lo, 0.1, 0, { occlude: false });
      }
      if (alongX) colliders.addBox(p.s, lo, fixed - 0.06, p.e, top, fixed + 0.06, { tag: 'fence', walkable: false });
      else colliders.addBox(fixed - 0.06, lo, p.s, fixed + 0.06, top, p.e, { tag: 'fence', walkable: false });
    } else {
      // hedge on a low stone base, with leaf cards to soften its outline
      const baseTop = p.hi + 0.42;
      const top = baseTop + 1.0;
      batch.box('ishigaki', px, (baseTop + p.lo - 0.3) / 2, pz, sx + 0.5, baseTop - p.lo + 0.3, sz + 0.5);
      batch.box('hedge', px, (top + baseTop) / 2, pz, sx + 0.62, top - baseTop, sz + 0.62);
      const n = Math.max(1, Math.round(len / 0.55));
      for (let i = 0; i < n; i++) {
        const t = p.s + (len * (i + 0.5)) / n;
        const cx = alongX ? t : fixed;
        const cz = alongX ? fixed : t;
        const rr = ctx.rng;
        for (let k = 0; k < 2; k++) {
          const off = (k === 0 ? -1 : 1) * 0.22;
          ctx.card('leaf', { x: cx + (alongX ? rr.range(-0.2, 0.2) : off), y: top - 0.08 + rr.range(-0.1, 0.12), z: cz + (alongX ? off : rr.range(-0.2, 0.2)) }, 0.8 + rr.range(0, 0.3), { x: cx, y: top - 0.7, z: cz }, [0.5 + rr.range(0, 0.14), 0.62 + rr.range(0, 0.16), 0.42], 0, 70, [rr.range(-0.5, 0.5), rr.range(0, 6.28), rr.range(-0.5, 0.5)], rr.next());
        }
      }
      if (alongX) colliders.addBox(p.s, p.lo - 0.3, fixed - 0.31, p.e, top, fixed + 0.31, { tag: 'hedge', walkable: false });
      else colliders.addBox(fixed - 0.31, p.lo - 0.3, p.s, fixed + 0.31, top, p.e, { tag: 'hedge', walkable: false });
    }
  }
}

/** A closed timber gate with a small tiled roof, centred on (x, z); the wall runs along its local X. */
function gate(ctx, x, z, alongX, width) {
  const { batch } = ctx;
  const y = ctx.ground(x, z);
  batch.pushAt(x, y, z, alongX ? 0 : Math.PI / 2);
  for (const s of [-1, 1]) {
    batch.box('darkWood', (s * width) / 2, 1.05, 0, 0.17, 2.1, 0.17);
    batch.box('wood', (s * (width - 0.17)) / 4, 0.92, 0, (width - 0.17) / 2 - 0.03, 1.78, 0.045, 0, { uv: 'keep', uvScale: [0.7, 1.78] });
    batch.box('metalDark', s * 0.1, 0.95, 0.03, 0.025, 0.14, 0.02, 0, { occlude: false });
    batch.box('roofTileDark', 0, 2.42, s * 0.28, width + 0.7, 0.07, 0.72, 0, { rotX: s * 0.5, uv: 'keep', uvScale: [width + 0.7, 0.72] });
  }
  batch.box('darkWood', 0, 2.08, 0, width + 0.3, 0.15, 0.15);
  batch.box('darkWood', 0, 1.86, 0, width, 0.07, 0.06, 0, { occlude: false });
  batch.box('roofTileDark', 0, 2.6, 0, width + 0.72, 0.1, 0.16);
  ctx.addLocalBox(0, 1.0, 0, width + 0.2, 2.6, 0.2, { tag: 'gate', walkable: false });
  batch.pop();
}

/** Walls, fences and hedges along every road edge that is not already closed by a facade. */
function frontageWalls(ctx) {
  const built = [];
  const rnd = new Random(9137);
  const styles = ['block', 'plank', 'plaster', 'hedge', 'block', 'plank', 'hedge'];
  for (const road of ROADS) {
    const sides = WALL_SIDES[road.id];
    if (!sides) continue;
    const [x0, z0, x1, z1] = road.rect;
    const sb = setbackOf(road);
    for (const side of sides) {
      const alongX = side === 'n' || side === 's';
      const fixed = side === 'n' ? z0 - sb : side === 's' ? z1 + sb : side === 'w' ? x0 - sb : x1 + sb;
      const a = (alongX ? x0 : z0) - sb;
      const b = (alongX ? x1 : z1) + sb;
      const blocked = (t) => {
        const x = alongX ? t : fixed;
        const z = alongX ? fixed : t;
        for (const zone of OPEN_ZONES) if (inRect(zone, x, z)) return true;
        for (const other of ROADS) {
          if (other === road) continue;
          if (inRect(other.rect, x, z, WALL_SIDES[other.id] ? setbackOf(other) - 0.05 : 0)) return true;
        }
        for (const f of FOOTPRINTS) if (inRect(f, x, z, 0.45)) return true;
        for (const s of built) if (s.alongX === alongX && Math.abs(s.fixed - fixed) < 0.05 && t > s.a - 0.01 && t < s.b + 0.01) return true;
        return false;
      };
      for (const [s, e] of openIntervals(a, b, blocked)) {
        built.push({ alongX, fixed, a: s, b: e });
        const style = rnd.pick(styles);
        const len = e - s;
        const level = Math.abs(ctx.ground(alongX ? s : fixed, alongX ? fixed : s) - ctx.ground(alongX ? e : fixed, alongX ? fixed : e)) < 0.05;
        if (len >= 4.6 && level && rnd.chance(0.75)) {
          // a gate somewhere along the wall
          const gw = 1.7;
          const g0 = s + rnd.range(0.9, len - gw - 0.9);
          boundary(ctx, style, alongX, fixed, s, g0);
          boundary(ctx, style, alongX, fixed, g0 + gw, e);
          gate(ctx, alongX ? g0 + gw / 2 : fixed, alongX ? fixed : g0 + gw / 2, alongX, gw - 0.17);
        } else {
          boundary(ctx, style, alongX, fixed, s, e);
        }
      }
    }
  }
}

/**
 * A concrete utility pole. Returns the points where its wires attach.
 * @returns {{top: number[][], low: number[], x: number, z: number}}
 */
function pole(ctx, x, z, alongX, o = {}) {
  const { batch, colliders } = ctx;
  const y = ctx.ground(x, z);
  const h = o.height || 8.6;
  batch.cyl('concretePole', x, y + h / 2, z, 0.15, 0.1, h, 10, { uv: 'keep', uvScale: [0.9, h] });
  const arm = (yy, len) => batch.box('metalDark', x, yy, z, alongX ? 0.07 : len, 0.07, alongX ? len : 0.07, 0, { occlude: false });
  arm(y + h - 0.3, 1.5);
  arm(y + h - 1.25, 1.0);
  const top = [];
  for (const k of [-0.62, 0, 0.62]) {
    const px = x + (alongX ? 0 : k);
    const pz = z + (alongX ? k : 0);
    batch.cyl('ceramic', px, y + h - 0.2, pz, 0.035, 0.03, 0.13, 6, { occlude: false, cast: false });
    top.push([px, y + h - 0.13, pz]);
  }
  if (o.transformer) {
    const tx = x + (alongX ? 0.36 : 0);
    const tz = z + (alongX ? 0 : 0.36);
    batch.cyl('propsMatte', tx, y + h - 2.3, tz, 0.27, 0.27, 0.78, 12, { color: 0x8d9391 });
    batch.box('metalDark', tx, y + h - 2.72, tz, 0.5, 0.05, 0.5, 0, { occlude: false });
  }
  if (o.lamp) {
    // street lamp reaching over the road
    const dx = o.lamp[0];
    const dz = o.lamp[1];
    batch.limb('metalDark', [x, y + 5.2, z], [x + dx * 1.2, y + 5.75, z + dz * 1.2], 0.03, 0.025, 6, { occlude: false });
    batch.box('propsMatte', x + dx * 1.45, y + 5.76, z + dz * 1.45, dx ? 0.62 : 0.26, 0.1, dz ? 0.62 : 0.26, 0, { color: 0xb9bcb8, occlude: false });
    batch.box('lampGlow', x + dx * 1.45, y + 5.7, z + dz * 1.45, dx ? 0.5 : 0.18, 0.03, dz ? 0.5 : 0.18, 0, { occlude: false, cast: false });
  }
  // hazard band and a small advertisement plate at eye level
  batch.cyl('propsMatte', x, y + 1.0, z, 0.158, 0.154, 0.7, 10, { color: 0xd6b02a, occlude: false, cast: false });
  if (o.sign) {
    batch.pushAt(x, y, z, o.sign);
    batch.box('propsMatte', 0, 1.95, 0.17, 0.3, 0.62, 0.02, 0, { color: 0xf0efe9, occlude: false });
    ctx.decalWall('poleSign', -0.14, 1.66, 0.28, 0.58, 0.182, 'decal');
    batch.pop();
  }
  colliders.addBox(x - 0.16, y - 0.5, z - 0.16, x + 0.16, y + h, z + 0.16, { tag: 'pole', walkable: false });
  return { top, low: [x + (alongX ? 0 : 0.1), y + h - 2.95, z + (alongX ? 0.1 : 0)], x, z };
}

/** Utility poles along the streets and the cables strung between them. */
function polesAndCables(ctx) {
  const P = (x, z, alongX, o) => pole(ctx, x, z, alongX, o);
  const link = (a, b) => {
    for (let k = 0; k < 3; k++) ctx.cable(a.top[k], b.top[k], 0.42 + k * 0.05, 0.011);
    ctx.cable(a.low, b.low, 0.3, 0.021);
  };
  // main street: poles alternate sides, the wires zig-zag across the lane
  const main = [
    P(-70.6, 3.2, true, { lamp: [0, -1], sign: Math.PI }),
    P(-56.6, -3.2, true, { transformer: true, sign: 0 }),
    P(-36.2, 3.2, true, { lamp: [0, -1] }),
    P(-23.2, -3.2, true, { lamp: [0, 1], sign: 0 }),
    P(-2.8, 3.2, true, { transformer: true }),
    P(19.4, -3.2, true, { lamp: [0, 1], sign: 0 }),
    P(39.6, -3.2, true, {}),
    P(55.8, -3.25, true, { lamp: [0, 1], transformer: true })
  ];
  for (let i = 0; i < main.length - 1; i++) link(main[i], main[i + 1]);
  // side lanes
  const chains = [
    [main[1], P(-60.45, -22, false, { lamp: [1, 0] }), P(-60.45, -44.2, false, { transformer: true })],
    [main[1], P(-55.55, 15.5, false, { lamp: [-1, 0] }), P(-55.55, 35.4, false, {})],
    [main[3], P(-28.45, -21, false, { transformer: true }), P(-28.45, -44.2, false, { lamp: [1, 0] })],
    [main[3], P(-23.55, 14.5, false, { lamp: [-1, 0] }), P(-23.55, 35.4, false, {})],
    [main[5], P(13.55, -21.5, false, { lamp: [1, 0] }), P(13.55, -44.2, false, {})],
    [main[5], P(18.45, 14.2, false, { transformer: true }), P(18.45, 35.2, false, { lamp: [-1, 0] })],
    [main[7], P(61.45, -19, false, { lamp: [-1, 0] })]
  ];
  for (const c of chains) for (let i = 0; i < c.length - 1; i++) link(c[i], c[i + 1]);
  const north = [chains[0][2], P(-42, -46.45, true, { lamp: [0, 1] }), chains[2][2], P(-9, -46.45, true, { lamp: [0, 1] }), chains[4][2]];
  for (let i = 0; i < north.length - 1; i++) link(north[i], north[i + 1]);
  // coast road
  const coast = [P(-86.5, -52, false, {}), P(-86.5, -26, false, { lamp: [-1, 0] }), main[0], P(-86.5, 24, false, { lamp: [-1, 0] })];
  link(coast[0], coast[1]);
  ctx.cable(coast[1].top[1], [-84.5, coast[1].top[1][1] - 0.4, -4.2], 0.5, 0.011);
  ctx.cable([-84.5, coast[1].top[1][1] - 0.4, -4.2], main[0].top[1], 0.4, 0.011);
  ctx.cable(main[0].top[1], coast[3].top[1], 0.7, 0.011);
  // service drops from the poles to the nearest eaves
  const all = [...main, ...chains.flat(), ...north];
  const seen = new Set();
  for (const p of all) {
    if (seen.has(p)) continue;
    seen.add(p);
    let count = 0;
    for (const f of ctx.facades) {
      if (count >= 2) break;
      const at = f.front(0.4, 0.06);
      const d = Math.hypot(at.x - p.x, at.z - p.z);
      if (d > 4 && d < 13) {
        ctx.cable(p.low, [at.x, f.y0 + f.wallH - 0.25, at.z], 0.22, 0.008);
        count++;
      }
    }
  }
}

/** A vending machine; `yaw` is the direction its front faces. */
function vendingMachine(ctx, x, z, yaw, variant) {
  const { batch } = ctx;
  const y = ctx.ground(x, z);
  batch.pushAt(x, y, z, yaw);
  const col = [0xe9ecef, 0xb3261e, 0x1e4f9b][variant % 3];
  batch.box('concrete', 0, 0.03, 0, 1.1, 0.06, 0.82, 0, { occlude: false });
  batch.box('propsGloss', 0, 0.06 + 0.915, 0, 1.0, 1.83, 0.72, 0, { color: col });
  ctx.decalWall(variant % 2 ? 'vending2' : 'vending1', -0.46, 0.14, 0.92, 1.68, 0.362, 'decalLit');
  ctx.addLocalBox(0, 0.95, 0, 1.0, 1.9, 0.72, { tag: 'vending', walkable: false });
  batch.pop();
}

/** A parked bicycle; `yaw` is the direction it points. */
function bicycle(ctx, x, z, yaw, colorHex, lean = 0.1) {
  const { batch } = ctx;
  const y = ctx.ground(x, z);
  batch.pushAt(x, y, z, yaw);
  batch.push(batch.tilt(lean));
  const frame = { color: colorHex, occlude: false };
  const r = 0.33;
  for (const wx of [-0.52, 0.52]) {
    batch.cyl('metalDark', wx, r, 0, r, r, 0.04, 16, { rotX: Math.PI / 2, open: true, occlude: false });
    batch.cyl('steel', wx, r, 0, r - 0.035, r - 0.035, 0.02, 16, { rotX: Math.PI / 2, open: true, occlude: false, cast: false });
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 4;
      batch.limb('steel', [wx - Math.cos(a) * (r - 0.04), r - Math.sin(a) * (r - 0.04), 0], [wx + Math.cos(a) * (r - 0.04), r + Math.sin(a) * (r - 0.04), 0], 0.006, 0.006, 4, { occlude: false, cast: false });
    }
  }
  const L = (a, b, rad = 0.017) => batch.limb('propsGloss', a, b, rad, rad, 6, frame);
  L([-0.52, r, 0], [-0.12, 0.3, 0]); // chain stay
  L([-0.12, 0.3, 0], [-0.25, 0.86, 0]); // seat tube
  L([-0.52, r, 0], [-0.24, 0.8, 0], 0.012); // seat stay
  L([-0.12, 0.3, 0], [0.38, 0.78, 0]); // down tube
  L([-0.24, 0.8, 0], [0.38, 0.84, 0]); // top tube
  L([0.52, r, 0], [0.36, 0.98, 0]); // fork + head tube
  batch.limb('steel', [0.36, 0.98, -0.26], [0.36, 0.98, 0.26], 0.012, 0.012, 6, { occlude: false }); // handlebar
  batch.box('propsMatte', -0.27, 0.9, 0, 0.26, 0.05, 0.15, 0, { color: 0x1d1b1a, occlude: false });
  // front basket and rear rack
  batch.box('metalDark', 0.62, 0.78, 0, 0.3, 0.02, 0.34, 0, { occlude: false });
  for (const s of [-1, 1]) batch.box('metalDark', 0.62, 0.89, s * 0.17, 0.3, 0.22, 0.012, 0, { occlude: false });
  batch.box('metalDark', 0.77, 0.89, 0, 0.012, 0.22, 0.34, 0, { occlude: false });
  batch.box('metalDark', -0.56, 0.7, 0, 0.36, 0.02, 0.14, 0, { occlude: false });
  batch.pop();
  ctx.addLocalBox(0, 0.5, 0, 1.75, 1.0, 0.4, { tag: 'bicycle', walkable: false, blocksSight: false });
  batch.pop();
}

/** A park bench; `yaw` is the direction the sitter faces. */
function bench(ctx, x, z, yaw, y) {
  const { batch } = ctx;
  const gy = y !== undefined ? y : ctx.ground(x, z);
  batch.pushAt(x, gy, z, yaw);
  for (const s of [-1, 1]) {
    batch.box('concrete', s * 0.66, 0.21, 0.02, 0.09, 0.42, 0.46);
    batch.box('concrete', s * 0.66, 0.62, -0.2, 0.09, 0.44, 0.07, 0, { rotX: -0.2 });
  }
  for (let i = 0; i < 4; i++) batch.box('wood', 0, 0.45, -0.14 + i * 0.118, 1.6, 0.035, 0.1, 0, { occlude: false });
  for (let i = 0; i < 2; i++) batch.box('wood', 0, 0.62 + i * 0.16, -0.21 - i * 0.032, 1.6, 0.1, 0.03, 0, { rotX: -0.2, occlude: false });
  ctx.addLocalBox(0, 0.42, -0.03, 1.6, 0.84, 0.5, { tag: 'bench', walkable: false, blocksSight: false });
  batch.pop();
}

/**
 * A stone lantern (tōrō).
 * @param {'glow'|'task'} mode glow: panels that light up at dusk; task: left dark for the lantern task
 * @returns {{x:number, y:number, z:number}} centre of the fire box
 */
function stoneLantern(ctx, x, z, mode, y) {
  const { batch, colliders } = ctx;
  const gy = y !== undefined ? y : ctx.ground(x, z);
  batch.cyl('stone', x, gy + 0.09, z, 0.34, 0.3, 0.18, 6);
  batch.cyl('stone', x, gy + 0.6, z, 0.13, 0.11, 0.86, 8);
  batch.cyl('stone', x, gy + 1.08, z, 0.22, 0.31, 0.12, 6);
  const fy = gy + 1.3;
  for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) batch.box('stone', x + dx * 0.13, fy, z + dz * 0.13, 0.055, 0.32, 0.055, 0, { occlude: false });
  batch.box(mode === 'glow' ? 'lampGlow' : 'tunnelDark', x, fy, z, 0.22, 0.26, 0.22, 0, { occlude: false, cast: false });
  batch.cyl('stone', x, fy + 0.27, z, 0.44, 0.1, 0.24, 6);
  batch.cyl('stone', x, fy + 0.45, z, 0.07, 0.05, 0.14, 6, { occlude: false });
  colliders.addBox(x - 0.3, gy - 0.5, z - 0.3, x + 0.3, gy + 1.8, z + 0.3, { tag: 'stoneLantern', walkable: false, blocksSight: false });
  return { x, y: fy, z };
}

/** A walking-map board under a small roof; `yaw` is the direction the map faces. */
function mapBoard(ctx, def) {
  const { batch } = ctx;
  const y = ctx.ground(def.x, def.z);
  batch.pushAt(def.x, y, def.z, def.yaw);
  for (const s of [-1, 1]) batch.box('darkWood', s * 0.92, 1.05, 0, 0.12, 2.1, 0.12);
  batch.box('wood', 0, 1.3, 0, 1.72, 1.2, 0.06);
  ctx.decalWall('mapBoard', -0.82, 0.74, 1.64, 1.12, 0.032, 'decal');
  for (const s of [-1, 1]) batch.box('roofTileDark', 0, 2.2, s * 0.2, 2.3, 0.06, 0.52, 0, { rotX: s * 0.45, uv: 'keep', uvScale: [2.3, 0.52] });
  batch.box('darkWood', 0, 2.04, 0, 2.0, 0.1, 0.12);
  ctx.addLocalBox(0, 1.1, 0, 1.96, 2.3, 0.2, { tag: def.id, walkable: false });
  batch.pop();
  ctx.interactables.push({ id: def.id, type: 'map', x: def.x + Math.sin(def.yaw) * 0.06, y: y + 1.3, z: def.z + Math.cos(def.yaw) * 0.06, yaw: def.yaw, radius: 0.9 });
}

/** A potted plant: clay pot with a tuft of leaf cards. */
function pottedPlant(ctx, x, z, scale, y) {
  const rnd = ctx.rng;
  const gy = y !== undefined ? y : ctx.ground(x, z);
  const h = 0.24 * scale;
  ctx.batch.cyl('propsMatte', x, gy + h / 2, z, 0.12 * scale, 0.16 * scale, h, 8, { color: rnd.pick([0x9a5a3c, 0x7c4a34, 0x4c5560, 0xd9d2c0]), occlude: false });
  const c = { x, y: gy + h + 0.12 * scale, z };
  for (let i = 0; i < 3; i++) {
    ctx.card('leaf', { x: x + rnd.range(-0.07, 0.07), y: gy + h + 0.2 * scale + rnd.range(0, 0.12), z: z + rnd.range(-0.07, 0.07) }, (0.42 + rnd.range(0, 0.2)) * scale, c, [0.5 + rnd.range(0, 0.2), 0.66 + rnd.range(0, 0.2), 0.42], 0, 45, [rnd.range(-0.3, 0.3), rnd.range(0, 6.28), rnd.range(-0.3, 0.3)], rnd.next());
  }
}

/** Details in front of each facade: lamps, letter boxes, plants, bicycles and shop goods. */
function facadeProps(ctx) {
  const { batch } = ctx;
  let vend = 0;
  for (const f of ctx.facades) {
    const rnd = new Random((f.id.length * 7919) ^ (f.id.charCodeAt(0) * 131 + f.id.charCodeAt(f.id.length - 1)));
    const level = Math.abs(f.front(0.3, 0.4).y - f.front(f.width - 0.3, 0.4).y) < 0.06;
    const doorMid = f.doorU + f.doorW / 2;
    // on the wall: lamp over the door, name plate or letter box beside it
    const wall = f.front(0, 0);
    batch.pushAt(wall.x, f.y0, wall.z, f.rot);
    batch.box('metalDark', doorMid, 2.24, 0.07, 0.16, 0.05, 0.14, 0, { occlude: false });
    batch.box('lampGlow', doorMid, 2.17, 0.07, 0.12, 0.1, 0.1, 0, { occlude: false, cast: false });
    if (!f.shop) {
      const side = f.doorU > f.width / 2 ? f.doorU - 0.42 : f.doorU + f.doorW + 0.18;
      ctx.decalWall(`nameplate${1 + (f.id.charCodeAt(1) % 4)}`, side, 1.36, 0.14, 0.34, 0.06, 'decal');
      if (rnd.chance(0.6)) batch.box('propsGloss', side + 0.07, 1.0, 0.085, 0.3, 0.22, 0.13, 0, { color: rnd.pick([0xb3261e, 0x2e4b3a, 0x8c8f8f]), occlude: false });
    }
    batch.pop();
    // on the ground
    const pots = rnd.int(1, level ? 5 : 2);
    for (let i = 0; i < pots; i++) {
      const u = rnd.range(0.3, f.width - 0.3);
      if (u > f.doorU - 0.3 && u < f.doorU + f.doorW + 0.3) continue;
      const p = f.front(u, 0.24 + rnd.range(0, 0.1));
      pottedPlant(ctx, p.x, p.z, 0.8 + rnd.range(0, 0.7));
    }
    if (!f.shop && level && rnd.chance(0.22)) {
      const u = f.doorU > f.width / 2 ? 1.4 : f.width - 1.4;
      const p = f.front(u, 0.36);
      bicycle(ctx, p.x, p.z, f.rot + Math.PI / 2 + rnd.range(-0.08, 0.08), rnd.pick(BIKE_COLORS), -0.13);
    }
    if (f.plot.vending) {
      const p = f.front(f.doorU > f.width / 2 ? 1.0 : f.width - 1.0, 0.42);
      vendingMachine(ctx, p.x, p.z, f.rot, vend++);
    }
    const goodsU = f.doorU > f.width / 2 ? 0.5 : f.doorU + f.doorW + 0.6;
    const goods = (u, out) => f.front(goodsU + u, out);
    if (f.shop === 'tabako') {
      for (let i = 0; i < 2; i++) {
        const p = goods(0.6 + i * 1.12, 0.42);
        vendingMachine(ctx, p.x, p.z, f.rot, vend++);
      }
    } else if (f.shop === 'barber') {
      const p = f.front(f.doorU - 0.3 < 0.3 ? f.doorU + f.doorW + 0.3 : f.doorU - 0.3, 0.16);
      batch.cyl('steel', p.x, p.y + 1.28, p.z, 0.075, 0.075, 0.08, 10, { occlude: false });
      batch.cyl('decal', p.x, p.y + 1.66, p.z, 0.062, 0.062, 0.68, 12, { uv: 'keep', uvScale: ctx.atlasScale('barberPole'), uvOffset: ctx.atlasOffset('barberPole'), occlude: false });
      batch.cyl('steel', p.x, p.y + 2.04, p.z, 0.075, 0.075, 0.08, 10, { occlude: false });
      batch.box('metalDark', p.x, p.y + 0.62, p.z, 0.05, 1.24, 0.05, 0, { occlude: false });
    } else if (f.shop === 'yaoya') {
      // greengrocer: sloping display of crates filled with produce
      for (let row = 0; row < 2; row++) {
        for (let i = 0; i < 5; i++) {
          const p = goods(0.35 + i * 0.66, 0.34 + row * 0.5);
          const top = p.y + 0.62 - row * 0.22;
          batch.pushAt(p.x, 0, p.z, f.rot);
          batch.box('propsMatte', 0, (top + p.y) / 2 - 0.08, 0, 0.6, top - p.y - 0.16, 0.44, 0, { color: 0x8b6f47 });
          batch.box('propsMatte', 0, top - 0.07, 0, 0.62, 0.16, 0.46, 0, { color: 0xa98958, occlude: false });
          const col = PRODUCE[(i + row * 3) % PRODUCE.length];
          for (let k = 0; k < 8; k++) batch.cyl('propsMatte', -0.21 + (k % 4) * 0.14, top + 0.035, -0.09 + (k >> 2) * 0.18, 0.055, 0.045, 0.09, 7, { color: col, occlude: false, cast: false });
          batch.pop();
        }
      }
    } else if (f.shop === 'books') {
      const p = goods(0.9, 0.4);
      batch.pushAt(p.x, p.y, p.z, f.rot);
      batch.box('wood', 0, 0.55, 0, 1.3, 1.1, 0.4);
      for (let row = 0; row < 3; row++) {
        for (let i = 0; i < 16; i++) batch.box('propsMatte', -0.58 + i * 0.077, 0.22 + row * 0.34, 0.185, 0.06, 0.24 + rnd.range(0, 0.05), 0.05, 0, { color: rnd.pick([0x7a2e2a, 0x2e4a6b, 0xd9cfae, 0x3d5a3a, 0x8a6a3a, 0x4a3d5a]), occlude: false, cast: false });
      }
      ctx.addLocalBox(0, 0.55, 0, 1.3, 1.1, 0.4, { tag: 'bookCart', walkable: false, blocksSight: false });
      batch.pop();
    } else if (f.shop === 'sake') {
      for (let i = 0; i < 3; i++) {
        const p = goods(0.5 + (i % 2) * 0.62 + (i === 2 ? 0.31 : 0), 0.42);
        const yy = p.y + (i === 2 ? 0.62 : 0);
        batch.cyl('propsMatte', p.x, yy + 0.3, p.z, 0.29, 0.29, 0.6, 14, { color: 0xd8c79b });
        batch.pushAt(p.x, yy, p.z, f.rot);
        ctx.decalWall('sakeLabel', -0.2, 0.1, 0.4, 0.4, 0.295, 'decal');
        batch.pop();
      }
    } else if (f.shop === 'bike') {
      for (let i = 0; i < 3; i++) {
        const p = goods(0.8 + i * 0.75, 0.55);
        bicycle(ctx, p.x, p.z, f.rot + 0.25, BIKE_COLORS[i], 0.04);
      }
    } else if (f.shop === 'kome') {
      for (let i = 0; i < 5; i++) {
        const p = goods(0.5 + (i % 3) * 0.5 + (i > 2 ? 0.25 : 0), 0.4);
        batch.box('propsMatte', p.x, p.y + 0.13 + (i > 2 ? 0.25 : 0), p.z, 0.46, 0.24, 0.66, f.rot + rnd.range(-0.1, 0.1), { color: 0xddd3b8 });
      }
    } else if (f.shop === 'cafe') {
      // bench under the window, A-board, umbrella stand, plants, a bicycle
      const b = f.front(6.3, 0.5);
      bench(ctx, b.x, b.z, f.rot);
      const a = f.front(3.1, 1.15);
      batch.pushAt(a.x, a.y, a.z, f.rot + 0.2);
      for (const s of [-1, 1]) {
        batch.box('darkWood', 0, 0.5, s * 0.17, 0.56, 1.0, 0.03, 0, { rotX: s * -0.3 });
        batch.pushAt(0, 0, s * 0.17, s > 0 ? 0 : Math.PI);
        batch.push(batch.tilt(0, -0.3));
        ctx.decalWall('aboard', -0.25, 0.1, 0.5, 0.82, 0.02, 'decal');
        batch.pop();
        batch.pop();
      }
      batch.pop();
      const u = f.front(0.5, 0.3);
      batch.cyl('propsMetal', u.x, u.y + 0.25, u.z, 0.13, 0.13, 0.5, 10, { color: 0x4a4f52, occlude: false });
      for (const uu of [3.5, 5.0, 8.4, 9.5]) {
        const p = f.front(uu, 0.28);
        pottedPlant(ctx, p.x, p.z, 1.3);
      }
      const k = f.front(9.0, 0.95);
      bicycle(ctx, k.x, k.z, f.rot + Math.PI / 2, 0x6f7f3a, -0.12);
    }
    // crates beside some shops
    if (f.shop && f.shop !== 'cafe' && rnd.chance(0.7)) {
      const p = f.front(f.doorU > f.width / 2 ? f.width - 0.4 : 0.4, 0.3);
      for (let i = 0; i < 3; i++) batch.box('propsMatte', p.x, p.y + 0.15 + i * 0.3, p.z, 0.42, 0.29, 0.32, f.rot + rnd.range(-0.15, 0.15), { color: rnd.pick([0xd0a21e, 0xa9342a, 0x2a5fa0]) });
    }
  }
}

/** Cherry plaza (spawn): benches, stone marker, map board, low rails. */
function plazaProps(ctx) {
  const { batch, colliders } = ctx;
  const y = ctx.ground(60, 15);
  bench(ctx, 57.3, 15.6, -Math.PI / 2);
  bench(ctx, 57.3, 20.4, -Math.PI / 2);
  bench(ctx, 63.9, 22.6, Math.PI);
  // stone marker carved with the name of the town
  batch.box('stone', 63.6, y + 0.12, 16.6, 1.3, 0.24, 1.0);
  batch.box('stoneDark', 63.6, y + 1.14, 16.6, 0.62, 1.8, 0.4, 0.06, { rotZ: 0.03 });
  batch.pushAt(63.6, y, 16.6, -Math.PI / 2 + 0.06);
  ctx.decalWall('markerKanji', -0.2, 0.42, 0.4, 1.36, 0.315, 'decalAlpha');
  batch.pop();
  colliders.addBox(62.95, y - 0.5, 16.1, 64.25, y + 2.1, 17.1, { tag: 'stoneMarker', walkable: false });
  for (const def of MAP_BOARDS) mapBoard(ctx, def);
  vendingMachine(ctx, 65.1, 3.9, -Math.PI / 2, 2);
  // knee rail between the paving and the cherry slope, open in the middle
  railRun(ctx, 2.9, 9.5, 54.3, [], 'z', { material: 'darkWood', height: 0.55 });
  railRun(ctx, 12.5, 26.2, 54.3, [], 'z', { material: 'darkWood', height: 0.55 });
  // closing wall of the park towards the houses of lane C
  wallRun(ctx, 'plaster', 29.75, 3.6, 29.75, 41.7, 0.24, 1.5, { cap: 'roofTileDark', capHeight: 0.13, capOver: 0.3 });
  // closing wall north of the upper bench yard
  wallRun(ctx, 'concreteBlock', 62.4, -32.6, 66.1, -32.6, 0.15, 1.5, { cap: 'concrete', capHeight: 0.07 });
}

/** Overlook: bench facing the sea, lanterns, rope fences along the path. */
function overlookProps(ctx) {
  const o = OVERLOOK;
  const y = LEVEL.overlook + 0.02;
  bench(ctx, 82.75, -50.4, -Math.PI / 2, y);
  ctx.anchors.overlookSeat = { x: 82.75, y: y + 0.47, z: -50.4, yaw: -Math.PI / 2 };
  stoneLantern(ctx, 85.6, -45.2, 'glow');
  stoneLantern(ctx, 90.4, -45.2, 'glow');
  for (const z of [-24, -31, -38]) {
    stoneLantern(ctx, 85.7, z, 'glow');
    stoneLantern(ctx, 90.3, z + 3.5, 'glow');
  }
  const rail = { material: 'darkWood', height: 0.95 };
  railRun(ctx, o.z0 + 0.6, o.z1 + 0.3, o.x0 - 0.1, [], 'z', rail);
  railRun(ctx, o.x0 - 0.1, o.x1 - 0.9, o.z0 + 0.6, [], 'x', rail);
  railRun(ctx, o.z0 + 0.6, o.z1 + 0.3, o.x1 - 0.9, [], 'z', rail);
  railRun(ctx, o.x0 - 0.1, 86.1, o.z1 + 0.3, [], 'x', rail);
  railRun(ctx, 89.9, o.x1 - 0.9, o.z1 + 0.3, [], 'x', rail);
  railRun(ctx, o.z1 + 0.3, SHRINE.z0 - 0.3, 86.1, [], 'z', rail);
  railRun(ctx, o.z1 + 0.3, SHRINE.z0 - 0.3, 89.9, [], 'z', rail);
}

/** Shrine court: the four lanterns of the lantern task and the guardian dogs. */
function shrineProps(ctx) {
  const { batch, colliders } = ctx;
  const y = LEVEL.shrine;
  ctx.anchors.lanterns = [
    stoneLantern(ctx, 85.2, -3.3, 'task', y),
    stoneLantern(ctx, 85.2, 3.3, 'task', y),
    stoneLantern(ctx, 92.2, -3.3, 'task', y),
    stoneLantern(ctx, 92.2, 3.3, 'task', y)
  ];
  // komainu: simplified guardian figures on plinths
  for (const s of [-1, 1]) {
    const z = s * 4.6;
    batch.box('stone', 83.2, y + 0.45, z, 0.8, 0.9, 1.1);
    batch.box('stoneDark', 83.2, y + 1.18, z + s * 0.05, 0.46, 0.56, 0.78, 0, { rotX: s * -0.25 });
    batch.box('stoneDark', 83.1, y + 1.56, z - s * 0.22, 0.4, 0.4, 0.4);
    batch.box('stoneDark', 83.2, y + 1.0, z - s * 0.3, 0.4, 0.4, 0.14);
    colliders.addBox(82.8, y - 0.5, z - 0.55, 83.6, y + 1.8, z + 0.55, { tag: 'komainu', walkable: false, blocksSight: false });
  }
  // lanterns flanking the foot of the stair
  stoneLantern(ctx, 64.7, -4.6, 'glow');
  stoneLantern(ctx, 64.7, 4.9, 'glow');
}

/** The walled garden of the leaf-sweep task. */
function gardenProps(ctx) {
  const { batch, colliders } = ctx;
  const g = GARDEN;
  const y = LEVEL.mid;
  const wall = (x0, z0, x1, z1) => wallRun(ctx, 'plaster', x0, z0, x1, z1, 0.22, 1.5, { cap: 'roofTileDark', capHeight: 0.13, capOver: 0.3, base: y });
  wall(g.x0, 16.9, g.x0, g.gateZ - 0.8);
  wall(g.x0, g.gateZ + 0.8, g.x0, g.z1);
  wall(g.x0, g.z1, g.x1, g.z1);
  wall(g.x0, 16.9, 20.4, 16.9);
  // open gate: posts and a small roof, no leaves
  batch.pushAt(g.x0, y, g.gateZ, Math.PI / 2);
  for (const s of [-1, 1]) {
    batch.box('darkWood', s * 0.8, 1.05, 0, 0.16, 2.1, 0.16);
    batch.box('roofTileDark', 0, 2.4, s * 0.27, 2.2, 0.07, 0.7, 0, { rotX: s * 0.5, uv: 'keep', uvScale: [2.2, 0.7] });
    ctx.addLocalBox(s * 0.8, 1.0, 0, 0.18, 2.4, 0.18, { tag: 'gardenGate', walkable: false });
  }
  batch.box('darkWood', 0, 2.08, 0, 1.9, 0.14, 0.14);
  batch.box('roofTileDark', 0, 2.57, 0, 2.2, 0.1, 0.16);
  batch.pop();
  // stepping stones from the gate to the veranda
  const stones = [[19.6, 30.6], [20.5, 30.3], [21.4, 29.7], [22.3, 29.0], [23.2, 28.2], [24.1, 27.4], [24.9, 26.5], [25.5, 25.8]];
  for (const [sx, sz] of stones) batch.cyl('stoneDark', sx, y + 0.02, sz, 0.34, 0.3, 0.06, 9, { rotY: sx * 3.1, occlude: false, cast: false });
  const lamp = stoneLantern(ctx, 27.6, 33.4, 'glow', y);
  ctx.anchors.gardenLantern = lamp;
  // water basin (tsukubai) and a few rocks
  batch.cyl('stoneDark', 21.2, y + 0.22, 33.6, 0.36, 0.3, 0.44, 10);
  batch.cyl('waterStill', 21.2, y + 0.442, 33.6, 0.25, 0.25, 0.01, 10, { occlude: false, cast: false });
  colliders.addBox(20.85, y - 0.5, 33.25, 21.55, y + 0.5, 33.95, { tag: 'basin', walkable: false, blocksSight: false });
  const rnd = new Random(551);
  for (const [rx, rz, rs] of [[28.4, 27.2, 0.5], [22.6, 34.4, 0.4], [28.9, 31.0, 0.34], [19.8, 26.6, 0.3]]) {
    batch.box('stoneDark', rx, y + rs * 0.35, rz, rs * 1.5, rs, rs * 1.1, rnd.range(0, 3), { rotX: rnd.range(-0.2, 0.2) });
  }
  // where the eight leaf piles lie (the piles themselves belong to the task)
  ctx.anchors.leafPiles = [[21.6, 27.6], [23.6, 31.2], [26.4, 28.8], [27.8, 31.8], [22.4, 33.0], [25.2, 33.8], [20.6, 29.2], [28.2, 26.6]].map(([x, z]) => ({ x, y, z }));
  ctx.anchors.broom = { x: 19.4, y: y, z: 31.6, yaw: 0 };
}

/** Benches by the river and on the promenade, the bus stop, the barriers that end the coast road. */
function edgeProps(ctx) {
  const { batch, colliders } = ctx;
  bench(ctx, -40, 37.45, 0);
  bench(ctx, -12.5, 37.45, 0);
  bench(ctx, -95.4, -16, -Math.PI / 2);
  bench(ctx, -95.4, 16.5, -Math.PI / 2);
  bench(ctx, -38.5, 53.2, Math.PI);
  // bus stop on the coast road
  const by = ctx.ground(-86.5, 8.5);
  batch.cyl('metalDark', -86.5, by + 1.15, 8.5, 0.03, 0.03, 2.3, 6, { occlude: false });
  batch.cyl('propsGloss', -86.5, by + 2.25, 8.5, 0.24, 0.24, 0.03, 16, { rotZ: Math.PI / 2, color: 0xf2f0ea, occlude: false });
  batch.pushAt(-86.5, by, 8.5, -Math.PI / 2);
  ctx.decalWall('busStop', -0.2, 2.05, 0.4, 0.4, 0.02, 'decalAlpha');
  ctx.decalWall('timetable', -0.14, 1.2, 0.28, 0.5, 0.035, 'decal');
  batch.pop();
  batch.cyl('concrete', -86.5, by + 0.09, 8.5, 0.2, 0.2, 0.18, 10);
  colliders.addBox(-86.62, by - 0.5, 8.38, -86.38, by + 2.4, 8.62, { tag: 'busStop', walkable: false, blocksSight: false });
  // the coast road is closed off at the north cape; the track fence closes the rest
  wallRun(ctx, 'concrete', -97.35, -57.6, -74.6, -57.6, 0.3, 1.7, { cap: 'concrete', capHeight: 0.06 });
  for (let i = 0; i < 3; i++) {
    batch.box('propsMatte', -91.4 + i * 1.5, LEVEL.lower + 0.55, -56.6, 1.3, 0.22, 0.05, 0, { color: i % 2 ? 0xe8e4d8 : 0xc7401f });
    for (const s of [-1, 1]) batch.box('propsMatte', -91.4 + i * 1.5 + s * 0.5, LEVEL.lower + 0.4, -56.6, 0.05, 0.8, 0.3, 0, { color: 0xe8e4d8 });
  }
  // fences where the southern riverside paths end
  wallRun(ctx, 'concreteBlock', -72.6, 36.4, -72.6, RIVER.zMin - 0.1, 0.15, 1.4, { cap: 'concrete', capHeight: 0.07 });
  // nothing of the far (south) bank beyond the short path
  railRun(ctx, RIVER.zMax + 0.3, 54.2, -56.5, [], 'z', { material: 'darkWood', height: 1.0 });
  railRun(ctx, RIVER.zMax + 0.3, 54.2, -21.5, [], 'z', { material: 'darkWood', height: 1.0 });
  // warning posts beside the track at the crossing approach
  for (const z of [-3.7, 3.7]) {
    for (const x of [TRACK.x - TRACK.half - 0.9, TRACK.x + TRACK.half + 0.9]) {
      batch.box('propsMatte', x, LEVEL.lower + 0.45, z, 0.14, 0.9, 0.14, 0, { color: 0xd6b02a });
      colliders.addBox(x - 0.08, LEVEL.lower - 0.5, z - 0.08, x + 0.08, LEVEL.lower + 0.9, z + 0.08, { tag: 'bollard', walkable: false, blocksSight: false });
    }
  }
}

/**
 * Build all props.
 * @param {object} ctx build context (see WorldBuilder)
 */
export function buildProps(ctx) {
  frontageWalls(ctx);
  polesAndCables(ctx);
  facadeProps(ctx);
  plazaProps(ctx);
  overlookProps(ctx);
  shrineProps(ctx);
  gardenProps(ctx);
  edgeProps(ctx);
}
