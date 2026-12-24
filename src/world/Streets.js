/**
 * Streets.js — ground of the town: terrain mesh, road surfaces and markings, the river
 * channel with its footbridge and stepping stones, sea wall, shrine stair and railway bed.
 * Pure geometry (GeoBatch + Colliders), shared by the game and the bake tool.
 */
import { BufferAttribute, BufferGeometry } from 'three';
import { COAST, FOOTBRIDGE, groundCover, LEVEL, RIVER, riverBed, ROAD_LIFT, roadAt, ROADS, SHRINE, STEPPING, terraceJump, terrainHeight, TRACK } from './Layout.js';

const _cover = { grass: 0, gravel: 0 };

/** Grid stations from a to b: both ends plus every multiple of `step` in between. */
function stations(a, b, step) {
  const out = [a];
  for (let v = Math.ceil((a + 1e-6) / step) * step; v < b - 1e-6; v += step) out.push(v);
  out.push(b);
  return out;
}

/**
 * Append a height-following grid surface.
 * @param {object} ctx build context
 * @param {string} material
 * @param {number[]} rect [x0, z0, x1, z1]
 * @param {(x:number, z:number) => number} heightFn
 * @param {{step?: number, colorFn?: (x:number, z:number, out:number[]) => void, skip?: (x:number, z:number) => boolean}} [opts]
 */
export function gridSurface(ctx, material, rect, heightFn, opts = {}) {
  const step = opts.step || 2;
  const xs = stations(rect[0], rect[2], step);
  const zs = stations(rect[1], rect[3], step);
  const nx = xs.length;
  const nz = zs.length;
  const pos = new Float32Array(nx * nz * 3);
  const nor = new Float32Array(nx * nz * 3);
  const col = opts.colorFn ? new Float32Array(nx * nz * 3) : null;
  const rgb = [0, 0, 0];
  const e = 0.3;
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const k = (j * nx + i) * 3;
      const x = xs[i];
      const z = zs[j];
      pos[k] = x;
      pos[k + 1] = heightFn(x, z);
      pos[k + 2] = z;
      const gx = (heightFn(x + e, z) - heightFn(x - e, z)) / (2 * e);
      const gz = (heightFn(x, z + e) - heightFn(x, z - e)) / (2 * e);
      // clamp so vertical breaks (channel walls) do not tilt the shading of flat ground
      const cgx = Math.max(-1.2, Math.min(1.2, gx));
      const cgz = Math.max(-1.2, Math.min(1.2, gz));
      const inv = 1 / Math.hypot(cgx, 1, cgz);
      nor[k] = -cgx * inv;
      nor[k + 1] = inv;
      nor[k + 2] = -cgz * inv;
      if (col) {
        opts.colorFn(x, z, rgb);
        col[k] = rgb[0];
        col[k + 1] = rgb[1];
        col[k + 2] = rgb[2];
      }
    }
  }
  const idx = [];
  for (let j = 0; j < nz - 1; j++) {
    for (let i = 0; i < nx - 1; i++) {
      if (opts.skip && opts.skip((xs[i] + xs[i + 1]) / 2, (zs[j] + zs[j + 1]) / 2)) continue;
      const a = j * nx + i;
      const b = a + 1;
      const c = a + nx;
      const d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }
  if (idx.length === 0) return;
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3));
  g.setAttribute('normal', new BufferAttribute(nor, 3));
  if (col) g.setAttribute('color', new BufferAttribute(col, 3));
  g.setIndex(idx);
  ctx.batch.add(material, g, null, { cast: false });
  g.dispose();
}

/** Remove from [a, b] every sub-interval for which `blocked(t)` holds (sampled). */
export function openIntervals(a, b, blocked) {
  const out = [];
  const n = Math.max(2, Math.ceil((b - a) / 0.5));
  // exact position of a free/blocked change between two samples, by bisection
  const edge = (free, lo, hi) => {
    for (let k = 0; k < 12; k++) {
      const mid = (lo + hi) / 2;
      if (!blocked(mid) === free) lo = mid;
      else hi = mid;
    }
    return (lo + hi) / 2;
  };
  let start = null;
  let prev = a;
  for (let i = 0; i <= n; i++) {
    const t = a + ((b - a) * i) / n;
    const free = !blocked(t);
    if (free && start === null) start = i === 0 ? a : edge(false, prev, t);
    if (start !== null && (!free || i === n)) {
      const end = free ? b : edge(true, prev, t);
      if (end - start > 0.2) out.push([start, end]);
      start = null;
    }
    prev = t;
  }
  return out;
}

/** Terrain: one fine grid over the town and a coarse ring of hills and sea bed around it. */
function buildTerrain(ctx) {
  const FX = 144;
  const FZ = 112;
  const C = 16;
  const snapped = (x, z) => {
    // the border of the fine grid follows the straight edges of the coarse cells (no cracks)
    if (Math.abs(Math.abs(x) - FX) < 1e-6) {
      const z0 = Math.floor(z / C) * C;
      const t = (z - z0) / C;
      return terrainHeight(x, z0) * (1 - t) + terrainHeight(x, z0 + C) * t;
    }
    if (Math.abs(Math.abs(z) - FZ) < 1e-6) {
      const x0 = Math.floor(x / C) * C;
      const t = (x - x0) / C;
      return terrainHeight(x0, z) * (1 - t) + terrainHeight(x0 + C, z) * t;
    }
    // sink the ground a little under road surfaces so they never fight for depth
    return terrainHeight(x, z) - (roadAt(x, z) ? 0.08 : 0);
  };
  const colorFn = (x, z, out) => {
    groundCover(x, z, _cover);
    out[0] = _cover.grass;
    out[1] = _cover.gravel;
    out[2] = 0;
  };
  gridSurface(ctx, 'terrain', [-FX, -FZ, FX, FZ], snapped, {
    step: 2,
    colorFn,
    skip: (x, z) => (z > RIVER.zMin && z < RIVER.zMax && x > RIVER.xMin && x < RIVER.xMax) || terrainHeight(x, z) < -1.6
  });
  gridSurface(ctx, 'terrain', [-480, -352, 336, 352], terrainHeight, {
    step: C,
    colorFn,
    skip: (x, z) => (Math.abs(x) < FX && Math.abs(z) < FZ) || (terrainHeight(x, z) < -2.5 && terrainHeight(x + 8, z) < -2.5 && terrainHeight(x - 8, z) < -2.5)
  });
}

const ROAD_MATERIAL = { asphalt: 'asphalt', stone: 'paving', path: 'gravel', concrete: 'concrete' };

/** Road surfaces, gutters and painted edge lines. */
function buildRoads(ctx) {
  for (const road of ROADS) {
    const lift = ROAD_LIFT[road.kind];
    const [x0, z0, x1, z1] = road.rect;
    gridSurface(ctx, ROAD_MATERIAL[road.kind], road.rect, (x, z) => terrainHeight(x, z) + lift);
    if (road.kind !== 'asphalt') continue;
    const alongX = road.axis === 'x';
    const a = alongX ? x0 : z0;
    const b = alongX ? x1 : z1;
    for (const side of [-1, 1]) {
      const edge = alongX ? (side < 0 ? z0 : z1) : side < 0 ? x0 : x1;
      // concrete gutter strip outside the asphalt, interrupted where another road joins
      const gw = 0.36;
      const outer = edge + side * (gw + 0.05);
      const free = openIntervals(a, b, (t) => !!(alongX ? roadAt(t, outer) : roadAt(outer, t)));
      for (const [s, e] of free) {
        const lo = Math.min(edge, edge + side * gw);
        const hi = Math.max(edge, edge + side * gw);
        gridSurface(ctx, 'concrete', alongX ? [s, lo, e, hi] : [lo, s, hi, e], (x, z) => terrainHeight(x, z) + lift + 0.012);
      }
      if (road.lines === 'both') {
        const lw = 0.12;
        const inner = edge - side * 0.42;
        const lo = Math.min(inner, inner - side * lw);
        const hi = Math.max(inner, inner - side * lw);
        gridSurface(ctx, 'roadPaint', alongX ? [a, lo, b, hi] : [lo, a, hi, b], (x, z) => terrainHeight(x, z) + lift + 0.012);
      }
    }
  }
}

/** River channel: stone walls, bed, water surface, railings along the path. */
function buildRiver(ctx) {
  const { batch } = ctx;
  const bedRect = [RIVER.xMin, RIVER.zMin, RIVER.xMax, RIVER.zMax];
  gridSurface(ctx, 'riverBed', bedRect, (x) => riverBed(x));
  gridSurface(ctx, 'water', bedRect, (x) => riverBed(x) + RIVER.water, { step: 4 });
  // walls in 2 m pieces so their tops follow the slopes in steps
  const wallT = 0.45;
  for (let x = RIVER.xMin; x < RIVER.xMax; ) {
    const flat = (xa, xb) => Math.abs(terrainHeight(xa, 40) - terrainHeight(xb, 40)) < 1e-4;
    let xe = Math.min(x + 2, RIVER.xMax);
    while (xe < RIVER.xMax && xe - x < 24 && flat(x, xe + 2) && flat(x, xe)) xe += 2;
    const xm = (x + xe) / 2;
    const bed = Math.min(riverBed(x), riverBed(xe)) - 0.4;
    for (const side of [-1, 1]) {
      const zEdge = side < 0 ? RIVER.zMin : RIVER.zMax;
      const top = Math.max(terrainHeight(x, zEdge + side * 1.0), terrainHeight(xe, zEdge + side * 1.0)) + 0.02;
      batch.box('ishigaki', xm, (top + bed) / 2, zEdge + (side * wallT) / 2, xe - x, top - bed, wallT);
      // coping stones
      batch.box('stone', xm, top + 0.05, zEdge + (side * wallT) / 2, xe - x, 0.1, wallT + 0.1);
    }
    x = xe;
  }

  // guard rail along the riverside path (north bank), open at the bridge and at the steps
  const gaps = [
    [FOOTBRIDGE.x - FOOTBRIDGE.half - 0.15, FOOTBRIDGE.x + FOOTBRIDGE.half + 0.15],
    [STEPPING.x + 1.95, STEPPING.x + 3.6]
  ];
  const railZ = RIVER.zMin - 0.24;
  railRun(ctx, -72.4, SHRINE.stairX0, railZ, gaps, 'x');
  railRun(ctx, -97.3, TRACK.x - TRACK.half - 0.8, railZ, [], 'x');
  // south bank: only along the short path there
  railRun(ctx, -56.4, -21.6, RIVER.zMax + 0.24, gaps, 'x');
}

/**
 * A run of metal guard rail (posts + two rails) with gaps, following the ground.
 * @param {object} ctx
 * @param {number} a @param {number} b extent along the run axis
 * @param {number} fixed coordinate on the other axis
 * @param {number[][]} gaps openings [from, to]
 * @param {'x'|'z'} axis
 * @param {{height?: number, material?: string}} [o]
 */
export function railRun(ctx, a, b, fixed, gaps, axis, o = {}) {
  const { batch, colliders } = ctx;
  const height = o.height || 1.02;
  const mat = o.material || 'metalGreen';
  const spans = openIntervals(a, b, (t) => gaps.some((g) => t > g[0] && t < g[1]));
  for (const [s, e] of spans) {
    const n = Math.max(1, Math.round((e - s) / 2));
    for (let i = 0; i < n; i++) {
      const t0 = s + ((e - s) * i) / n;
      const t1 = s + ((e - s) * (i + 1)) / n;
      const p0 = axis === 'x' ? [t0, fixed] : [fixed, t0];
      const p1 = axis === 'x' ? [t1, fixed] : [fixed, t1];
      const y0 = ctx.ground(p0[0], p0[1]);
      const y1 = ctx.ground(p1[0], p1[1]);
      batch.box(mat, p0[0], y0 + height / 2, p0[1], 0.07, height, 0.07);
      if (i === n - 1) batch.box(mat, p1[0], y1 + height / 2, p1[1], 0.07, height, 0.07);
      for (const f of [0.52, 0.96]) {
        batch.limb(mat, [p0[0], y0 + height * f, p0[1]], [p1[0], y1 + height * f, p1[1]], 0.026, 0.026, 5);
      }
      const yl = Math.min(y0, y1);
      const yh = Math.max(y0, y1) + height;
      if (axis === 'x') colliders.addBox(t0, yl - 0.5, fixed - 0.06, t1, yh, fixed + 0.06, { tag: 'rail', walkable: false, blocksSight: false });
      else colliders.addBox(fixed - 0.06, yl - 0.5, t0, fixed + 0.06, yh, t1, { tag: 'rail', walkable: false, blocksSight: false });
    }
  }
}

/** Wooden footbridge with vermilion handrails. */
function buildFootbridge(ctx) {
  const { batch, colliders } = ctx;
  const { x, half, z0, z1 } = FOOTBRIDGE;
  const top = LEVEL.lower + 0.16;
  const len = z1 - z0;
  const zc = (z0 + z1) / 2;
  // deck planks
  const planks = Math.round(len / 0.24);
  for (let i = 0; i < planks; i++) {
    const z = z0 + (i + 0.5) * (len / planks);
    batch.box('wood', x, top - 0.035, z, half * 2, 0.07, len / planks - 0.015, 0, { occlude: false });
  }
  batch.box('darkWood', x, top - 0.11, zc, half * 2 - 0.1, 0.06, len, 0);
  for (const s of [-1, 1]) {
    batch.box('darkWood', x + s * (half - 0.16), top - 0.26, zc, 0.16, 0.26, len);
    // handrail: posts with caps, top rail and mid rail
    const posts = 6;
    for (let i = 0; i <= posts; i++) {
      const z = z0 + 0.12 + ((len - 0.24) * i) / posts;
      batch.box('woodRed', x + s * (half - 0.06), top + 0.5, z, 0.11, 1.0, 0.11);
      batch.box('metalDark', x + s * (half - 0.06), top + 1.04, z, 0.14, 0.08, 0.14);
    }
    batch.box('woodRed', x + s * (half - 0.06), top + 0.9, zc, 0.09, 0.09, len - 0.2);
    batch.box('woodRed', x + s * (half - 0.06), top + 0.5, zc, 0.06, 0.06, len - 0.2);
    colliders.addBox(x + s * half - 0.09, 0, z0, x + s * half + 0.09, top + 1.1, z1, { tag: 'bridgeRail', walkable: false, blocksSight: false });
  }
  // two trestle supports standing in the river
  for (const z of [z0 + len * 0.33, z0 + len * 0.67]) {
    for (const s of [-1, 1]) batch.cyl('darkWood', x + s * (half - 0.25), (top + riverBed(x)) / 2 - 0.2, z, 0.09, 0.09, top - riverBed(x) - 0.3, 8);
    batch.box('darkWood', x, top - 0.45, z, half * 2, 0.12, 0.12);
  }
  colliders.addBox(x - half, top - 0.4, z0, x + half, top, z1, { tag: 'footbridge', surface: 'wood' });
}

/** Stepping stones and the two stairs that lead down to them. */
function buildSteppingStones(ctx) {
  const { batch, colliders, rng } = ctx;
  const { x, z0, z1, top, count } = STEPPING;
  const bed = riverBed(x);
  const zA = z0 + 1.1; // edge of the north landing
  const zB = z1 - 1.1;
  for (let i = 0; i < count; i++) {
    const z = zA + 0.36 + ((zB - zA - 0.72) * i) / (count - 1);
    const r = 0.27 + rng.range(0, 0.07);
    batch.cyl('stoneDark', x + rng.range(-0.09, 0.09), (top + bed) / 2 - 0.02, z, r * 1.08, r, top - bed + 0.04, 9, { rotY: rng.range(0, 3) });
  }
  colliders.addBox(x - 0.5, bed, zA, x + 0.5, top, zB, { tag: 'steppingStones', surface: 'stone' });
  // stairs along both walls, descending westwards to the landings
  const steps = 5;
  const rise = (LEVEL.lower - top) / steps;
  const tread = 0.72;
  for (const s of [-1, 1]) {
    const zin = s < 0 ? z0 : z1 - 1.1;
    // landing level with the stones
    batch.box('stone', x, (top + bed) / 2, zin + 0.55, 1.3, top - bed, 1.1);
    colliders.addBox(x - 0.65, bed, zin, x + 0.65, top, zin + 1.1, { tag: 'stoneLanding', surface: 'stone' });
    for (let i = 0; i < steps - 1; i++) {
      // each step is one rise higher than the one before; the bank itself is the last rise
      const xa = x + 0.65 + i * tread;
      const y = top + (i + 1) * rise;
      batch.box('stone', xa + tread / 2, (y + bed) / 2, zin + 0.55, tread, y - bed, 1.1);
      colliders.addBox(xa, bed, zin, xa + tread, y, zin + 1.1, { tag: 'riverStep', surface: 'stone' });
    }
  }
}

/** Sea wall and the big water plane. */
function buildCoast(ctx) {
  const { batch, colliders } = ctx;
  const x = COAST.wallX + 0.4;
  for (const [za, zb] of [
    [-64, RIVER.zMin - 0.45],
    [RIVER.zMax + 0.45, 60]
  ]) {
    batch.box('concrete', x, (COAST.wallTop - 0.6) / 2 + 0.3, (za + zb) / 2, 0.55, COAST.wallTop + 0.6, zb - za);
    batch.box('concrete', x, COAST.wallTop + 0.04, (za + zb) / 2, 0.75, 0.1, zb - za);
    colliders.addBox(x - 0.4, -2, za, x + 0.4, COAST.wallTop + 0.1, zb, { tag: 'seaWall', walkable: false });
  }
  // sea: one large quad; the shore is where the terrain dips below it
  batch.quad('sea', [-900, LEVEL.sea, 700], [-97, LEVEL.sea, 700], [-97, LEVEL.sea, -700], [-900, LEVEL.sea, -700], { cast: false, uv: 'world' });
  // breakwater with a small lighthouse, something to look at across the bay
  batch.box('concrete', -139, 0.5, 31, 64, 2.4, 3.2);
  batch.cyl('plaster', -168, 4.6, 31, 0.95, 0.7, 6.4, 12);
  batch.cyl('woodRed', -168, 8.1, 31, 0.86, 0.86, 0.7, 12);
  batch.cyl('lampGlow', -168, 8.8, 31, 0.5, 0.5, 0.7, 10);
  batch.cyl('metalDark', -168, 9.4, 31, 0.75, 0.05, 0.6, 10);
}

/** Stone stair up to the shrine with its side walls and central handrail. */
function buildShrineStair(ctx) {
  const { batch, colliders } = ctx;
  const { stairX0, stairX1, stairHalf, steps } = SHRINE;
  const run = (stairX1 - stairX0) / steps;
  const rise = (LEVEL.shrine - LEVEL.upper) / steps;
  for (let i = 0; i < steps; i++) {
    const x0 = stairX0 + i * run;
    const top = LEVEL.upper + (i + 1) * rise;
    const y0 = top - rise - 0.5;
    batch.box('stone', x0 + run / 2 + 0.02, (top + y0) / 2, 0, run + 0.04, top - y0, stairHalf * 2, 0, { occlude: i % 6 === 0 });
    colliders.addBox(x0, y0, -stairHalf, x0 + run, top, stairHalf, { tag: 'shrineStep', surface: 'stone' });
  }
  // stepped side walls
  const groups = 6;
  for (let gI = 0; gI < groups; gI++) {
    const xa = stairX0 + ((stairX1 - stairX0) * gI) / groups;
    const xb = stairX0 + ((stairX1 - stairX0) * (gI + 1)) / groups;
    const top = LEVEL.upper + ((LEVEL.shrine - LEVEL.upper) * (gI + 1)) / groups + 0.55;
    const base = LEVEL.upper + ((LEVEL.shrine - LEVEL.upper) * gI) / groups - 1.2;
    for (const s of [-1, 1]) {
      batch.box('ishigaki', (xa + xb) / 2, (top + base) / 2, s * (stairHalf + 0.3), xb - xa, top - base, 0.6);
      batch.box('stone', (xa + xb) / 2, top + 0.06, s * (stairHalf + 0.3), xb - xa + 0.06, 0.12, 0.72);
    }
  }
  for (const s of [-1, 1]) {
    colliders.addBox(stairX0, LEVEL.upper - 2, s * (stairHalf + 0.3) - 0.3, stairX1, LEVEL.shrine + 1.2, s * (stairHalf + 0.3) + 0.3, { tag: 'stairWall', walkable: false });
  }
  // central handrail
  const posts = 9;
  for (let i = 0; i <= posts; i++) {
    const t = i / posts;
    const x = stairX0 + 0.5 + (stairX1 - stairX0 - 1) * t;
    const y = LEVEL.upper + (LEVEL.shrine - LEVEL.upper) * ((x - stairX0) / (stairX1 - stairX0));
    batch.cyl('metalDark', x, y + 0.5, 0, 0.03, 0.03, 1.0, 6);
    if (i < posts) {
      const x2 = stairX0 + 0.5 + ((stairX1 - stairX0 - 1) * (i + 1)) / posts;
      const y2 = LEVEL.upper + (LEVEL.shrine - LEVEL.upper) * ((x2 - stairX0) / (stairX1 - stairX0));
      batch.limb('metalDark', [x, y + 0.98, 0], [x2, y2 + 0.98, 0], 0.03, 0.03, 6);
    }
  }
  // retaining wall of the shrine terrace on both sides of the stair
  for (const [za, zb] of [
    [-62, -stairHalf - 0.6],
    [stairHalf + 0.6, 26]
  ]) {
    wallRun(ctx, 'ishigaki', stairX0 + 0.35, za, stairX0 + 0.35, zb, 0.7, terraceJump(0), { cap: 'stone', base: LEVEL.upper });
  }
  // south of the plaza the terrace sinks back into the hillside: the wall steps down with it
  for (let z = 26; z < 42; z += 2) {
    const hgt = Math.max(terraceJump(z + 1), 1.15);
    wallRun(ctx, 'ishigaki', stairX0 + 0.35, z, stairX0 + 0.35, Math.min(z + 2, 41.6), 0.7, hgt, { cap: 'stone', base: LEVEL.upper });
  }
}

/**
 * Split a straight axis-aligned run into pieces that each stand on (nearly) level ground, so
 * walls and fences step with the slope.
 * @param {object} ctx
 * @param {number} a @param {number} b extent along the run axis (a < b)
 * @param {number} fixed coordinate on the other axis
 * @param {boolean} alongX
 * @param {number} [base] fixed ground height (otherwise sampled from the terrain)
 * @returns {Array<{s:number, e:number, lo:number, hi:number}>} lo/hi: lowest / highest ground
 */
export function groundPieces(ctx, a, b, fixed, alongX, base) {
  const at = (t) => (base !== undefined ? base : alongX ? ctx.ground(t, fixed) : ctx.ground(fixed, t));
  const cuts = [a];
  let last = at(a);
  for (let t = a + 2; t < b - 0.5; t += 2) {
    const h = at(t);
    if (Math.abs(h - last) > 0.03) {
      cuts.push(t);
      last = h;
    }
  }
  cuts.push(b);
  const out = [];
  for (let i = 0; i < cuts.length - 1; i++) {
    const s = cuts[i];
    const e = cuts[i + 1];
    out.push({ s, e, lo: Math.min(at(s), at(e)), hi: Math.max(at(s), at(e)) });
  }
  return out;
}

/**
 * A straight masonry or concrete wall following the ground (axis-aligned), with a collider.
 * @param {object} ctx
 * @param {string} material
 * @param {number} x0 @param {number} z0 @param {number} x1 @param {number} z1 centre line
 * @param {number} thick @param {number} height
 * @param {{cap?: string, base?: number, capHeight?: number, noCollide?: boolean}} [o] cap: coping
 *        material; base: fixed ground height (otherwise sampled from the terrain)
 */
export function wallRun(ctx, material, x0, z0, x1, z1, thick, height, o = {}) {
  const { batch, colliders } = ctx;
  const alongX = Math.abs(x1 - x0) > Math.abs(z1 - z0);
  const a = alongX ? Math.min(x0, x1) : Math.min(z0, z1);
  const b = alongX ? Math.max(x0, x1) : Math.max(z0, z1);
  const fixed = alongX ? z0 : x0;
  for (const p of groundPieces(ctx, a, b, fixed, alongX, o.base)) {
    const lo = p.lo - 0.4;
    const top = p.hi + height;
    const mid = (p.s + p.e) / 2;
    const len = p.e - p.s;
    if (alongX) batch.box(material, mid, (lo + top) / 2, fixed, len, top - lo, thick);
    else batch.box(material, fixed, (lo + top) / 2, mid, thick, top - lo, len);
    if (o.cap) {
      const ch = o.capHeight || 0.1;
      const over = o.capOver !== undefined ? o.capOver : 0.1; // how much wider than the wall
      if (alongX) batch.box(o.cap, mid, top + ch / 2, fixed, len + 0.04, ch, thick + over);
      else batch.box(o.cap, fixed, top + ch / 2, mid, thick + over, ch, len + 0.04);
    }
    if (!o.noCollide) {
      if (alongX) colliders.addBox(p.s, lo, fixed - thick / 2, p.e, top + 0.1, fixed + thick / 2, { tag: 'wall', walkable: false });
      else colliders.addBox(fixed - thick / 2, lo, p.s, fixed + thick / 2, top + 0.1, p.e, { tag: 'wall', walkable: false });
    }
  }
}

/** Railway bed, rails, sleepers, the river girder bridge and both tunnel portals. */
function buildRailway(ctx) {
  const { batch, colliders } = ctx;
  const x = TRACK.x;
  const base = LEVEL.lower;
  const zA = TRACK.zNorthPortal - 14;
  const zB = TRACK.zSouthPortal + 14;
  const ballastTop = base + 0.07;
  const sleeperTop = base + 0.11;
  const railTop = base + 0.2;
  // ballast (not over the river, not across the road)
  for (const [za, zb] of [
    [zA, -2.9],
    [2.9, TRACK.bridgeZ0],
    [TRACK.bridgeZ1, zB]
  ]) {
    batch.box('gravel', x, ballastTop - 0.3, (za + zb) / 2, TRACK.half * 2, 0.6, zb - za, 0, { cast: false });
  }
  // sleepers
  for (let z = zA + 0.3; z < zB; z += 0.66) {
    if (Math.abs(z) < 2.9) continue;
    batch.box('concreteDark', x, sleeperTop - 0.05, z, 2.0, 0.1, 0.22, 0, { cast: false });
  }
  // rails
  for (const s of [-1, 1]) {
    batch.box('rail', x + (s * TRACK.gauge) / 2, railTop - 0.065, (zA + zB) / 2, 0.065, 0.13, zB - zA, 0, { cast: false });
  }
  // level crossing deck: concrete panels flush with the rail heads, short ramps in the asphalt
  batch.box('concreteDark', x, railTop - 0.11, 0, 0.94, 0.2, 5.8, 0, { cast: false });
  for (const s of [-1, 1]) {
    batch.box('concreteDark', x + s * 1.38, railTop - 0.11, 0, 1.55, 0.2, 5.8, 0, { cast: false });
    const xr = x + s * (2.16 + 0.75);
    batch.box('asphalt', xr, base + 0.03 + (railTop - base - 0.03) / 2 - 0.06, 0, 1.52, 0.12, 5.2, 0, { rotZ: -s * Math.atan2(railTop - base - 0.03, 1.5), cast: false });
  }
  colliders.addBox(x - 2.16, base - 0.5, -2.9, x + 2.16, railTop - 0.01, 2.9, { tag: 'crossingDeck', surface: 'stone' });
  // girder bridge over the river
  const bz = (TRACK.bridgeZ0 + TRACK.bridgeZ1) / 2;
  const bl = TRACK.bridgeZ1 - TRACK.bridgeZ0 + 1.2;
  for (const s of [-1, 1]) batch.box('metalGreen', x + s * 1.25, base - 0.42, bz, 0.22, 0.95, bl);
  for (let z = TRACK.bridgeZ0 - 0.2; z <= TRACK.bridgeZ1 + 0.2; z += 1.6) batch.box('metalGreen', x, base - 0.35, z, 2.5, 0.18, 0.14);
  for (const z of [TRACK.bridgeZ0 - 0.9, TRACK.bridgeZ1 + 0.9]) batch.box('concrete', x, base - 0.9, z, 6.2, 2.4, 1.4);

  // lineside fence: concrete posts with two rails, both sides, open at the crossing
  for (const s of [-1, 1]) {
    const fx = x + s * (TRACK.half + 0.75);
    railRun(ctx, -60.5, -3.6, fx, [], 'z', { material: 'concrete', height: 1.12 });
    railRun(ctx, 3.6, RIVER.zMin - 0.5, fx, [], 'z', { material: 'concrete', height: 1.12 });
  }
  // nothing may be entered along the track outside the crossing
  for (const [za, zb] of [
    [-62, -3.2],
    [3.2, 56]
  ]) {
    colliders.addBox(x - TRACK.half - 0.6, base - 1, za, x + TRACK.half + 0.6, base + 2.4, zb, { tag: 'trackKeepOut', walkable: false, blocksSight: false });
  }

  // tunnel portals
  for (const [z, dir] of [
    [TRACK.zNorthPortal, -1],
    [TRACK.zSouthPortal, 1]
  ]) {
    const zf = z + dir * 0.4;
    for (const s of [-1, 1]) batch.box('concrete', x + s * 3.7, base + 3.2, zf, 2.6, 7.4, 0.9);
    batch.box('concrete', x, base + 6.1, zf, 5.0, 1.6, 0.9);
    batch.box('concreteDark', x, base + 7.0, zf - dir * 0.1, 10.4, 0.3, 1.2);
    batch.box('tunnelDark', x, base + 2.6, zf + dir * 6.5, 4.9, 5.4, 12, 0, { cast: false });
    // wing walls holding the cutting
    for (const s of [-1, 1]) {
      const zw = z - dir * 5;
      batch.box('ishigaki', x + s * (TRACK.half + 1.5), base + 1.6, zw, 0.6, 4.2, 10, 0, { rotZ: s * -0.12 });
    }
  }
}

/** Painted and cast details on the streets: manholes, stop lines and their lettering. */
function buildStreetDetails(ctx) {
  const { batch } = ctx;
  const y = (x, z) => ctx.ground(x, z) + 0.014;
  // manhole covers along the main street and lanes
  for (const [x, z] of [
    [-62.5, 0.7], [-38, -0.8], [-12, 0.6], [22, -0.7], [48, 0.5], [-58, -22], [-26, 20], [16, -30], [-90, -12], [-90, 22]
  ]) {
    ctx.decalFlat('manhole', x, z, 0.72, 0.72, 0);
  }
  // stop lines + "止まれ" where the lanes meet the main street
  for (const [x, s] of [
    [-58, -1], [-58, 1], [-26, -1], [-26, 1], [16, -1], [16, 1]
  ]) {
    const z = s * 3.5;
    const yy = y(x, z);
    batch.box('roadPaint', x, yy, z, 3.4, 0.006, 0.34, 0, { cast: false, occlude: false });
    ctx.decalFlat('tomare', x, s * 6.4, 1.5, 3.2, s > 0 ? Math.PI : 0, 'decalAlpha');
  }
  // zebra stripes on both approaches to the railway crossing
  for (const x0 of [-72.6, -85.4]) {
    for (let i = 0; i < 5; i++) {
      const z = -2 + i * 1.0;
      batch.box('roadPaint', x0, y(x0, z), z, 1.5, 0.006, 0.48, 0, { cast: false, occlude: false });
    }
  }
  // diagonal yellow warning hatch between the rails approaches
  for (const x0 of [-74.3, -81.7]) batch.box('roadPaintYellow', x0, y(x0, 0), 0, 0.16, 0.006, 5.0, 0, { cast: false, occlude: false });
}

/**
 * Build the ground of the whole town.
 * @param {object} ctx build context (see WorldBuilder)
 */
export function buildStreets(ctx) {
  buildTerrain(ctx);
  buildRoads(ctx);
  buildRiver(ctx);
  buildFootbridge(ctx);
  buildSteppingStones(ctx);
  buildCoast(ctx);
  buildShrineStair(ctx);
  buildRailway(ctx);
  buildStreetDetails(ctx);
}
