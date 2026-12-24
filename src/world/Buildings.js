/**
 * Buildings.js — the houses and shops of the town (generated from the plots in Layout.js),
 * the enterable café, the garden house and the shrine buildings.
 * Pure geometry (GeoBatch + Colliders), shared by the game and the bake tool.
 */
import { Random } from '../core/Rng.js';
import { BUILDINGS, CAFE, GARDEN, LEVEL, SHRINE, terrainHeight } from './Layout.js';
import { wallRun } from './Streets.js';

const FACE_ROT = { S: 0, E: Math.PI / 2, N: Math.PI, W: -Math.PI / 2 };
const FLOOR_H = [2.75, 2.45];
const PITCH = 0.44; // roof pitch in radians (about 25 degrees)

const STYLES = {
  plaster: { wall: 'plaster', upper: 'plaster', trim: 'darkWood', frame: true, skirt: 'darkWood', window: 'wood' },
  board: { wall: 'darkWood', upper: 'darkWood', trim: 'darkWood', frame: false, skirt: null, window: 'wood', band: 'plaster' },
  machiya: { wall: 'plasterWarm', upper: 'plasterWarm', trim: 'darkWood', frame: true, skirt: 'darkWood', window: 'lattice' },
  mortar: { wall: 'plasterGrey', upper: 'plasterGrey', trim: 'metal', frame: false, skirt: null, window: 'alu' }
};

const SHOPS = {
  tabako: { sign: 'signTabako', noren: null, awning: 'fabricRed', glass: 0.55 },
  barber: { sign: 'signBarber', noren: null, awning: null, glass: 0.6, pole: true },
  sake: { sign: 'signSake', noren: 'noren', awning: null, glass: 0.4 },
  bike: { sign: 'signBike', noren: null, awning: 'fabricCream', glass: 0.7 },
  yaoya: { sign: 'signYaoya', noren: null, awning: 'fabricCream', glass: 0.0, stall: true },
  books: { sign: 'signBooks', noren: 'norenWhite', awning: null, glass: 0.6 },
  kome: { sign: 'signKome', noren: 'noren', awning: null, glass: 0.45 }
};

function hashString(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/**
 * Helpers for drawing on one wall of a building. Inside `fn` the local frame is:
 * x = along the wall (0 at its left end seen from outside), y = up from the floor, z = outwards.
 */
function onSide(batch, k, w, d, fn) {
  if (k === 0) batch.pushAt(-w / 2, 0, d / 2, 0);
  else if (k === 1) batch.pushAt(w / 2, 0, d / 2, Math.PI / 2);
  else if (k === 2) batch.pushAt(w / 2, 0, -d / 2, Math.PI);
  else batch.pushAt(-w / 2, 0, -d / 2, -Math.PI / 2);
  fn(k === 0 || k === 2 ? w : d);
  batch.pop();
}

/** Box given by its lower-left corner on the wall, its size and its offset from the wall. */
function P(batch, mat, u, v, uw, vh, out, thick, opts) {
  batch.box(mat, u + uw / 2, v + vh / 2, out + thick / 2, uw, vh, thick, 0, opts);
}

/**
 * A window on the current wall.
 * @param {import('./GeoBatch.js').GeoBatch} batch
 * @param {number} u @param {number} v lower-left corner @param {number} ww @param {number} wh size
 * @param {'wood'|'lattice'|'alu'|'shoji'} kind
 * @param {boolean} lit glows at dusk
 * @param {string} trim frame material
 */
function windowAt(batch, u, v, ww, wh, kind, lit, trim) {
  const frame = kind === 'alu' ? 'metal' : trim;
  const pane = kind === 'shoji' ? 'paper' : lit ? 'windowLit' : 'glass';
  P(batch, pane, u, v, ww, wh, 0.008, 0.02, { occlude: false });
  const f = 0.065;
  P(batch, frame, u - f, v - f, ww + 2 * f, f, 0, 0.075);
  P(batch, frame, u - f, v + wh, ww + 2 * f, f, 0, 0.075);
  P(batch, frame, u - f, v, f, wh, 0, 0.075);
  P(batch, frame, u + ww, v, f, wh, 0, 0.075);
  // sill
  P(batch, frame, u - f - 0.03, v - f - 0.035, ww + 2 * f + 0.06, 0.035, 0, 0.13);
  if (kind === 'lattice') {
    const n = Math.max(3, Math.round(ww / 0.13));
    for (let i = 1; i < n; i++) P(batch, trim, u + (ww * i) / n - 0.016, v, 0.032, wh, 0.05, 0.032, { occlude: false });
    P(batch, trim, u, v + wh * 0.5 - 0.02, ww, 0.04, 0.045, 0.03);
  } else if (kind === 'shoji') {
    for (let i = 1; i < 4; i++) P(batch, trim, u + (ww * i) / 4 - 0.012, v, 0.024, wh, 0.03, 0.02);
    for (let i = 1; i < 4; i++) P(batch, trim, u, v + (wh * i) / 4 - 0.012, ww, 0.024, 0.03, 0.02);
  } else {
    P(batch, frame, u + ww / 2 - 0.022, v, 0.044, wh, 0.02, 0.05);
    if (wh > 1.0) P(batch, frame, u, v + wh * 0.56, ww, 0.04, 0.02, 0.05);
  }
}

/**
 * A sliding entrance door (kōshi-do) on the current wall, with its stone steps.
 * @returns {number} number of steps built
 */
function doorAt(ctx, u, dw, trim, drop) {
  const batch = ctx.batch;
  const dh = 1.98;
  P(batch, 'paper', u, 0.42, dw, dh - 0.42, 0.01, 0.02, { occlude: false });
  P(batch, trim, u, 0.02, dw, 0.42, 0.01, 0.035);
  const f = 0.09;
  P(batch, trim, u - f, 0, f, dh + f, 0, 0.09);
  P(batch, trim, u + dw, 0, f, dh + f, 0, 0.09);
  P(batch, trim, u - f, dh, dw + 2 * f, f, 0, 0.1);
  P(batch, trim, u + dw / 2 - 0.03, 0, 0.06, dh, 0.03, 0.035);
  const bars = Math.max(4, Math.round(dw / 0.16));
  for (let i = 1; i < bars; i++) P(batch, trim, u + (dw * i) / bars - 0.012, 0.44, 0.024, dh - 0.44, 0.03, 0.022, { occlude: false });
  for (const vv of [0.95, 1.5]) P(batch, trim, u, vv, dw, 0.03, 0.03, 0.024);
  // steps down to the street
  const steps = Math.max(1, Math.ceil(drop / 0.19));
  const rise = drop / steps;
  for (let i = 0; i < steps; i++) {
    const top = -(i + 1) * rise + rise;
    const depth = 0.3;
    P(batch, 'stone', u - 0.2, top - rise - 0.25, dw + 0.4, rise + 0.25, i * depth, depth);
    ctx.addLocalBox(u + dw / 2, top - rise / 2 - 0.125, i * depth + depth / 2, dw + 0.4, rise + 0.25, depth, { tag: 'doorStep', surface: 'stone' });
  }
  return steps;
}

/**
 * Gable roof over a rectangle (ridge along local X), resting on walls that end at y.
 * @param {object} ctx build context
 * @param {string} mat roof tile material
 * @param {number} w length along the ridge @param {number} d span @param {number} y wall-top height
 * @param {string} wall gable infill material
 * @param {{eave?: number, over?: number, pitch?: number}} [o]
 * @returns {number} ridge height above y
 */
function gableRoof(ctx, mat, w, d, y, wall, o = {}) {
  const batch = ctx.batch;
  const eave = o.eave !== undefined ? o.eave : 0.72;
  const over = o.over !== undefined ? o.over : 0.45;
  const pitch = o.pitch || PITCH;
  const t = 0.11;
  const half = d / 2;
  const tan = Math.tan(pitch);
  const cos = Math.cos(pitch);
  const rise = tan * half;
  const run = half + eave;
  const len = run / cos;
  const lift = t / 2 / cos + 0.012;
  for (const s of [-1, 1]) {
    const cy = y + rise - (tan * run) / 2 + lift;
    const cz = (s * run) / 2;
    batch.box(mat, 0, cy, cz, w + 2 * over, t, len + 0.02, 0, { rotX: s * pitch, uv: 'keep', uvScale: [w + 2 * over, len] });
    // timber soffit under the tiles
    batch.box('wood', 0, cy - 0.085 / cos, cz, w + 2 * over - 0.08, 0.05, len - 0.06, 0, { rotX: s * pitch, occlude: false });
    // gutter along the eave
    batch.box('copper', 0, y - tan * eave + 0.02, s * (run + 0.05), w + 2 * over - 0.1, 0.07, 0.09, 0, { occlude: false, cast: false });
    // barge boards under the gable ends
    for (const e of [-1, 1]) {
      batch.box('darkWood', e * (w / 2 + over - 0.03), cy - 0.1 / cos, cz, 0.05, 0.16, len - 0.04, 0, { rotX: s * pitch, occlude: false });
    }
  }
  // ridge: a low course of tiles capped by round tiles, with end ornaments
  const ry = y + rise + lift + 0.04;
  batch.box(mat, 0, ry + 0.07, 0, w + 2 * over - 0.06, 0.2, 0.3, 0, { uv: 'keep', uvScale: [w, 0.5] });
  batch.cyl(mat, 0, ry + 0.2, 0, 0.1, 0.1, w + 2 * over, 8, { rotZ: Math.PI / 2, uv: 'keep', uvScale: [0.6, w] });
  for (const e of [-1, 1]) batch.box(mat, e * (w / 2 + over - 0.02), ry + 0.14, 0, 0.1, 0.4, 0.36);
  // gable infill
  for (const e of [-1, 1]) {
    batch.gable(wall, e * (w / 2 - 0.085), y, 0, d, rise, 0.17, Math.PI / 2);
    batch.box('darkWood', e * (w / 2 + 0.012), y + rise * 0.42, 0, 0.03, 0.42, 0.5, 0, { occlude: false });
  }
  return rise + 0.3;
}

/** Lean-to roof (hisashi) above the ground floor on the current wall side. */
function leanTo(batch, mat, u, uw, v, depth) {
  const pitch = 0.3;
  const len = depth / Math.cos(pitch);
  batch.box(mat, u + uw / 2, v - (Math.tan(pitch) * depth) / 2, depth / 2 + 0.02, uw, 0.08, len, 0, { rotX: pitch, uv: 'keep', uvScale: [uw, len] });
  batch.box('wood', u + uw / 2, v - (Math.tan(pitch) * depth) / 2 - 0.065, depth / 2 + 0.02, uw - 0.06, 0.04, len - 0.05, 0, { rotX: pitch, occlude: false });
  const n = Math.max(2, Math.round(uw / 1.9));
  for (let i = 0; i <= n; i++) {
    const x = u + 0.08 + ((uw - 0.16) * i) / n;
    batch.box('darkWood', x, v - 0.36, depth * 0.42, 0.07, 0.07, depth * 0.86, 0, { rotX: 0.52, occlude: false });
  }
}

/**
 * One generated house or shop.
 * @param {object} ctx build context
 * @param {object} b plot from Layout.BUILDINGS
 */
function buildHouse(ctx, b) {
  const { batch } = ctx;
  const rnd = new Random(hashString(b.id) ^ 0x5bd1);
  const st = STYLES[b.style];
  const rot = FACE_ROT[b.face];
  const w = b.w;
  const d = b.d;
  const toWorld = (lx, lz) => [b.cx + lx * Math.cos(rot) + lz * Math.sin(rot), b.cz - lx * Math.sin(rot) + lz * Math.cos(rot)];
  const hAt = (lx, lz) => {
    const p = toWorld(lx, lz);
    return terrainHeight(p[0], p[1]);
  };
  // floor level follows the street in front; the plinth takes up the slope
  const fl = hAt(-w / 2, d / 2 + 0.7);
  const fr = hAt(w / 2, d / 2 + 0.7);
  const y0 = Math.max(fl, fr) + 0.14;
  const lowest = Math.min(fl, fr, hAt(-w / 2, -d / 2), hAt(w / 2, -d / 2));
  const floors = b.floors;
  const wallH = floors === 2 ? FLOOR_H[0] + FLOOR_H[1] : FLOOR_H[0] + 0.25;
  const shop = b.shop ? SHOPS[b.shop] : null;
  // door at the uphill end of the frontage
  const doorPick = rnd.chance(0.5) ? 1.6 : 0.95;
  const sidePick = rnd.chance(0.5);
  const doorW = b.doorW || (shop ? 1.7 : doorPick);
  const doorLeft = b.door ? b.door === 'left' : fl > fr + 0.05 ? true : fr > fl + 0.05 ? false : sidePick;
  const doorU = doorLeft ? 0.55 : w - 0.55 - doorW;

  batch.pushAt(b.cx, y0, b.cz, rot);
  // plinth
  const plinthH = y0 - lowest + 0.5;
  batch.box(b.style === 'mortar' ? 'concrete' : 'stoneDark', 0, -plinthH / 2, 0, w + 0.12, plinthH, d + 0.12);
  // walls
  batch.box(st.wall, 0, FLOOR_H[0] / 2, 0, w, FLOOR_H[0], d);
  if (floors === 2) batch.box(st.upper, 0, FLOOR_H[0] + FLOOR_H[1] / 2, 0, w, FLOOR_H[1], d);
  else batch.box(st.upper, 0, FLOOR_H[0] + 0.125, 0, w, 0.25, d);
  if (st.band) batch.box(st.band, 0, wallH - 0.3, 0, w + 0.02, 0.6, d + 0.02, 0, { occlude: false });

  const ridgeAlongX = !b.gableFront && (w >= d || rnd.chance(0.75));
  for (let k = 0; k < 4; k++) {
    onSide(batch, k, w, d, (len) => {
      // exposed timber frame
      if (st.frame) {
        const bays = Math.max(2, Math.round(len / 1.9));
        for (let i = 0; i <= bays; i++) P(batch, st.trim, Math.min(len - 0.13, Math.max(0, (len * i) / bays - 0.065)), 0, 0.13, wallH, 0, 0.028, { occlude: false });
        P(batch, st.trim, 0, FLOOR_H[0] - 0.09, len, 0.18, 0, 0.032, { occlude: false });
        P(batch, st.trim, 0, wallH - 0.16, len, 0.16, 0, 0.032, { occlude: false });
      }
      if (st.skirt) P(batch, st.skirt, 0, 0, len, 0.92, 0, 0.022, { occlude: false });
      const front = k === 0;
      const side = k === 1 || k === 3;
      // ground floor
      if (front) {
        const drop = y0 - (doorLeft ? fl : fr) + 0.02;
        doorAt(ctx, doorU, doorW, st.trim, Math.max(0.12, drop));
        const wu0 = doorLeft ? doorU + doorW + 0.7 : 0.6;
        const wu1 = doorLeft ? len - 0.6 : doorU - 0.7;
        if (shop) {
          if (shop.glass > 0) {
            const gw = (wu1 - wu0) * Math.max(0.5, shop.glass + 0.3);
            windowAt(batch, wu0, 0.5, gw, 1.55, 'alu', true, st.trim);
          }
          // sign board above the entrance
          const sw = Math.min(2.6, len * 0.42);
          const su = doorLeft ? doorU + 0.1 : doorU + doorW - sw - 0.1;
          P(batch, 'darkWood', Math.max(0.2, su), 2.18, sw, 0.5, 0.94, 0.05);
          ctx.decalWall(shop.sign, Math.max(0.2, su) + 0.04, 2.2, sw - 0.08, 0.46, 0.995, 'decal');
          if (shop.noren) {
            const nw = doorW / 3;
            for (let i = 0; i < 3; i++) ctx.cloth(shop.noren, doorU + i * nw + 0.015, 1.98, nw - 0.03, 0.52, 0.14);
            P(batch, 'darkWood', doorU - 0.1, 1.97, doorW + 0.2, 0.035, 0.125, 0.035, { occlude: false });
          }
          if (shop.awning) {
            const aw = wu1 - wu0 + 0.3;
            batch.box(shop.awning, wu0 - 0.15 + aw / 2, 2.05, 0.6, aw, 0.03, 1.1, 0, { rotX: 0.36 });
          }
        } else if (wu1 - wu0 > 1.1) {
          const kind = st.window === 'lattice' ? 'lattice' : st.window;
          windowAt(batch, wu0, 0.82, Math.min(wu1 - wu0, 2.6), 1.18, kind, rnd.chance(0.6), st.trim);
          if (wu1 - wu0 > 4.4) windowAt(batch, wu1 - 1.5, 0.82, 1.5, 1.18, kind, rnd.chance(0.5), st.trim);
        }
        if (floors === 2) leanTo(batch, b.roof, 0.05, len - 0.1, FLOOR_H[0] + 0.12, 0.95);
      } else if (rnd.chance(side ? 0.7 : 0.85)) {
        const ww = rnd.range(1.0, 1.7);
        const u = rnd.range(0.7, Math.max(0.75, len - ww - 0.7));
        windowAt(batch, u, 0.9, ww, 1.05, st.window === 'lattice' ? 'wood' : st.window, rnd.chance(0.45), st.trim);
      }
      // upper floor
      if (floors === 2) {
        const v = FLOOR_H[0] + 0.78;
        if (front) {
          const n = len > 7 ? 2 : 1;
          for (let i = 0; i < n; i++) {
            const ww = n === 2 ? len * 0.3 : len * 0.5;
            const u = n === 2 ? len * (0.1 + i * 0.5) : len * 0.25;
            windowAt(batch, u, v, ww, 1.08, b.style === 'machiya' ? 'lattice' : st.window === 'lattice' ? 'wood' : st.window, rnd.chance(0.55), st.trim);
            // low balustrade
            if (b.style !== 'mortar') {
              P(batch, st.trim, u - 0.1, v - 0.38, ww + 0.2, 0.05, 0.16, 0.05, { occlude: false });
              for (let j = 0; j <= 6; j++) P(batch, st.trim, u - 0.1 + ((ww + 0.15) * j) / 6, v - 0.72, 0.035, 0.36, 0.165, 0.035, { occlude: false });
            }
          }
        } else if (rnd.chance(0.8)) {
          const ww = rnd.range(0.9, 1.5);
          windowAt(batch, rnd.range(0.7, Math.max(0.75, len - ww - 0.7)), v, ww, 1.0, st.window === 'lattice' ? 'wood' : st.window, rnd.chance(0.4), st.trim);
        }
      }
      // services on the side walls
      if (k === 1 && rnd.chance(0.75)) {
        // air-conditioner unit on a small slab, with its pipe
        const u = rnd.range(0.6, len - 1.5);
        batch.box('propsMatte', u + 0.4, -0.02 + 0.3, 0.28, 0.8, 0.56, 0.3, 0, { color: 0xd9d7cf, occlude: false });
        batch.box('propsMatte', u + 0.4, 0.3, 0.435, 0.46, 0.46, 0.012, 0, { color: 0x8f918c, occlude: false });
        batch.box('propsMatte', u + 0.72, 1.3, 0.03, 0.05, 2.0, 0.05, 0, { color: 0xcfcdc4, occlude: false });
      }
      if (k === 3 && rnd.chance(0.7)) {
        // gas meter and downpipe
        const u = rnd.range(0.5, len - 0.9);
        batch.box('propsMetal', u + 0.15, 0.9, 0.09, 0.3, 0.36, 0.16, 0, { color: 0x9aa0a0, occlude: false });
        batch.box('propsMetal', u + 0.15, 0.36, 0.05, 0.035, 0.72, 0.035, 0, { color: 0x8a8f8f, occlude: false });
      }
      if (side) batch.cyl('copper', k === 1 ? 0.12 : len - 0.12, wallH / 2, 0.07, 0.035, 0.035, wallH, 6, { occlude: false });
    });
  }
  // roof
  if (ridgeAlongX) gableRoof(ctx, b.roof, w, d, wallH, st.upper);
  else {
    batch.pushAt(0, 0, 0, Math.PI / 2);
    gableRoof(ctx, b.roof, d, w, wallH, st.upper);
    batch.pop();
  }
  // TV aerial on some roofs
  if (rnd.chance(0.45)) {
    const ax = rnd.range(-w * 0.3, w * 0.3);
    const top = wallH + Math.tan(PITCH) * (ridgeAlongX ? d : w) * 0.5 + 0.3;
    batch.cyl('metalDark', ax, top + 0.8, 0.2, 0.018, 0.018, 1.6, 5, { occlude: false, cast: false });
    for (let i = 0; i < 4; i++) batch.box('metalDark', ax, top + 1.0 + i * 0.16, 0.2, 0.9 - i * 0.16, 0.018, 0.018, rnd.range(-0.1, 0.1), { occlude: false, cast: false });
  }
  // concrete apron between the facade and the street
  if (Math.abs(fl - fr) < 0.08) batch.box('concrete', 0, -0.16, d / 2 + 0.33, w, 0.14, 0.66, 0, { cast: false, occlude: false });
  ctx.addLocalBox(0, (wallH - plinthH) / 2, 0, w + 0.1, wallH + plinthH, d + 0.1, { tag: `house:${b.id}`, walkable: false });
  batch.pop();

  // anchors for props placed against the facade (world space)
  const front = (lu, out) => {
    const p = toWorld(-w / 2 + lu, d / 2 + out);
    return { x: p[0], z: p[1], y: terrainHeight(p[0], p[1]), yaw: rot };
  };
  ctx.facades.push({ id: b.id, plot: b, shop: b.shop || null, front, width: w, doorU, doorW, y0, wallH, rot });
}

/**
 * A wall of the café with openings, in side-frame coordinates (the wall is `t` thick and lies
 * inside the wall plane: local z from -t to 0).
 */
function wallWithOpenings(ctx, mat, len, h, t, openings, tag) {
  const batch = ctx.batch;
  const piece = (u, v, uw, vh) => {
    if (uw <= 0.001 || vh <= 0.001) return;
    batch.box(mat, u + uw / 2, v + vh / 2, -t / 2, uw, vh, t);
    ctx.addLocalBox(u + uw / 2, v + vh / 2, -t / 2, uw, vh, t, { tag, walkable: false });
  };
  let u = 0;
  for (const o of openings) {
    piece(u, 0, o.u0 - u, h);
    piece(o.u0, 0, o.u1 - o.u0, o.v0);
    piece(o.u0, o.v1, o.u1 - o.u0, h - o.v1);
    u = o.u1;
  }
  piece(u, 0, len - u, h);
}

/** Glazing with timber mullions filling an opening of the current wall. */
function glazing(batch, o, t, panes) {
  const uw = o.u1 - o.u0;
  const vh = o.v1 - o.v0;
  P(batch, 'glassClear', o.u0, o.v0, uw, vh, -t / 2 - 0.006, 0.012, { occlude: false, cast: false });
  for (let i = 0; i <= panes; i++) P(batch, 'darkWood', o.u0 + (uw * i) / panes - 0.03, o.v0, 0.06, vh, -t / 2 - 0.035, 0.07, { occlude: false });
  P(batch, 'darkWood', o.u0, o.v0 - 0.05, uw, 0.07, -t - 0.03, t + 0.1);
  P(batch, 'darkWood', o.u0, o.v1 - 0.02, uw, 0.07, -t - 0.01, t + 0.04);
  P(batch, 'darkWood', o.u0, o.v0 + vh * 0.72, uw, 0.035, -t / 2 - 0.02, 0.04, { occlude: false });
}

/** The café: a timber building the player can enter. */
function buildCafe(ctx) {
  const { batch, colliders } = ctx;
  const c = CAFE;
  const w = c.x1 - c.x0;
  const d = c.z1 - c.z0;
  const cx = (c.x0 + c.x1) / 2;
  const cz = (c.z0 + c.z1) / 2;
  const t = c.wall;
  const H = c.ceiling - c.floor + 0.12;
  batch.pushAt(cx, c.floor, cz, 0);
  // floor slab (also the plinth) and ceiling
  batch.box('stoneDark', 0, -0.32, 0, w + 0.14, 0.5, d + 0.14);
  batch.box('woodFloor', 0, -0.035, 0, w - 2 * t, 0.07, d - 2 * t, 0, { cast: false, occlude: false });
  batch.box('plasterWarm', 0, c.ceiling - c.floor + 0.05, 0, w - 0.02, 0.1, d - 0.02);
  for (let i = 0; i < 5; i++) batch.box('darkWood', -w / 2 + 1 + i * 2, c.ceiling - c.floor - 0.07, 0, 0.14, 0.14, d - 2 * t, 0, { occlude: false });
  colliders.addBox(c.x0 + t, LEVEL.lower - 0.5, c.z0 + t, c.x1 - t, c.floor, c.z1 - t, { tag: 'cafeFloor', surface: 'wood' });

  // front wall (south): door and the long window
  const du = c.doorX - c.doorW / 2 - c.x0;
  const openF = [
    { u0: du, u1: du + c.doorW, v0: 0, v1: 2.06 },
    { u0: 3.55, u1: 8.95, v0: 0.82, v1: 2.18 }
  ];
  const openE = [{ u0: 2.2, u1: 5.2, v0: 0.82, v1: 2.18 }];
  const openW = [{ u0: 4.9, u1: 6.4, v0: 1.0, v1: 2.1 }];
  onSide(batch, 0, w, d, (len) => {
    wallWithOpenings(ctx, 'plasterWarm', len, H, t, openF, 'cafeWall');
    glazing(batch, openF[1], t, 4);
    // exterior: charred board skirt, posts, door frame
    P(batch, 'darkWood', 0, -0.3, du - 0.06, 1.12, 0, 0.03);
    P(batch, 'darkWood', du + c.doorW + 0.06, -0.3, len - du - c.doorW - 0.06, 1.12, 0, 0.03);
    for (const u of [0, du - 0.14, du + c.doorW + 0.02, 3.4, 8.97, len - 0.14]) P(batch, 'darkWood', u, -0.3, 0.14, H + 0.3, 0, 0.04, { occlude: false });
    P(batch, 'darkWood', 0, H - 0.2, len, 0.2, 0, 0.045, { occlude: false });
    P(batch, 'darkWood', du - 0.14, 2.06, c.doorW + 0.3, 0.12, 0, 0.06);
    // canopy over the whole front and the shop sign
    leanTo(batch, 'roofTileDark', -0.3, len + 0.6, 2.56, 1.25);
    // sign board standing on the canopy, and a vertical board beside the door
    P(batch, 'darkWood', 4.4, 2.5, 2.7, 0.52, 0.5, 0.05);
    ctx.decalWall('signCafe', 4.45, 2.53, 2.6, 0.46, 0.555, 'decal');
    for (const u of [4.7, 6.8]) P(batch, 'darkWood', u, 2.3, 0.05, 0.3, 0.5, 0.05, { occlude: false });
    batch.pushAt(du - 0.2, 0, 0.04, -Math.PI / 2);
    P(batch, 'darkWood', 0, 1.0, 0.36, 1.2, -0.02, 0.04);
    ctx.decalWall('signCafeTall', 0.02, 1.03, 0.32, 1.14, 0.021, 'decal');
    batch.pop();
    batch.pushAt(du - 0.2, 0, 0.4, Math.PI / 2);
    ctx.decalWall('signCafeTall', -0.34, 1.03, 0.32, 1.14, 0.021, 'decal');
    batch.pop();
    // noren across the door
    const nw = c.doorW / 3;
    for (let i = 0; i < 3; i++) ctx.cloth('noren', du + i * nw + 0.012, 2.04, nw - 0.024, 0.46, 0.1);
    P(batch, 'darkWood', du - 0.1, 2.03, c.doorW + 0.2, 0.035, 0.085, 0.035, { occlude: false });
    // door step
    P(batch, 'stone', du - 0.25, -0.17, c.doorW + 0.5, 0.17 - 0.07, 0, 0.5);
    ctx.addLocalBox(du + c.doorW / 2, -0.12, 0.25, c.doorW + 0.5, 0.1, 0.5, { tag: 'cafeStep', surface: 'stone' });
  });
  onSide(batch, 1, w, d, (len) => {
    wallWithOpenings(ctx, 'plasterWarm', len, H, t, openE, 'cafeWall');
    glazing(batch, openE[0], t, 3);
    P(batch, 'darkWood', 0, -0.3, len, 1.12, 0, 0.03);
    for (const u of [0, 2.06, 5.2, len - 0.14]) P(batch, 'darkWood', u, -0.3, 0.14, H + 0.3, 0, 0.04, { occlude: false });
  });
  onSide(batch, 2, w, d, (len) => {
    wallWithOpenings(ctx, 'plasterWarm', len, H, t, [], 'cafeWall');
    P(batch, 'darkWood', 0, -0.3, len, H + 0.3, 0, 0.03);
    // inside: white tiles behind the counter
    P(batch, 'tile', 0.5, 0.0, len - 1.0, 2.3, -t - 0.012, 0.012, { occlude: false, cast: false });
  });
  onSide(batch, 3, w, d, (len) => {
    wallWithOpenings(ctx, 'plasterWarm', len, H, t, openW, 'cafeWall');
    glazing(batch, openW[0], t, 2);
    P(batch, 'darkWood', 0, -0.3, len, 1.12, 0, 0.03);
    for (const u of [0, len - 0.14]) P(batch, 'darkWood', u, -0.3, 0.14, H + 0.3, 0, 0.04, { occlude: false });
  });
  // interior wainscot on the three walls with windows
  const ix = w / 2 - t;
  const iz = d / 2 - t;
  const dl = du - w / 2; // door opening in local x
  batch.box('wood', (-ix + dl - 0.06) / 2, 0.4, iz - 0.011, dl - 0.06 + ix, 0.8, 0.02, 0, { occlude: false, cast: false });
  batch.box('wood', (dl + c.doorW + 0.06 + ix) / 2, 0.4, iz - 0.011, ix - dl - c.doorW - 0.06, 0.8, 0.02, 0, { occlude: false, cast: false });
  batch.box('wood', ix - 0.011, 0.4, 0, 0.02, 0.8, d - 2 * t, 0, { occlude: false, cast: false });
  batch.box('wood', -ix + 0.011, 0.4, 0, 0.02, 0.8, d - 2 * t, 0, { occlude: false, cast: false });

  // roof
  gableRoof(ctx, 'roofTileDark', w, d, H, 'plasterWarm', { eave: 0.8 });

  // counter: runs east-west, the master stands behind it (north side)
  const cz0 = -d / 2 + t + 2.05; // front face of the counter (local z)
  const cu0 = -w / 2 + 3.3;
  const cu1 = w / 2 - t - 0.5;
  const cw = cu1 - cu0;
  batch.box('darkWood', (cu0 + cu1) / 2, 0.47, cz0 - 0.28, cw, 0.94, 0.5);
  batch.box('wood', (cu0 + cu1) / 2, 0.97, cz0 - 0.22, cw + 0.12, 0.06, 0.72);
  batch.box('darkWood', cu0 + 0.25, 0.47, cz0 - 0.9, 0.5, 0.94, 0.8);
  batch.box('wood', cu0 + 0.25, 0.97, cz0 - 0.9, 0.62, 0.06, 0.86);
  ctx.addLocalBox((cu0 + cu1) / 2, 0.5, cz0 - 0.24, cw + 0.12, 1.0, 0.72, { tag: 'cafeCounter', walkable: false });
  ctx.addLocalBox(cu0 + 0.25, 0.5, cz0 - 0.9, 0.62, 1.0, 0.86, { tag: 'cafeCounter', walkable: false });
  // foot rail and three stools
  batch.box('copper', (cu0 + cu1) / 2 + 0.3, 0.16, cz0 + 0.06, cw - 0.9, 0.035, 0.035, 0, { occlude: false });
  for (let i = 0; i < 3; i++) {
    const sx = cu0 + 1.25 + i * 1.15;
    batch.cyl('darkWood', sx, 0.7, cz0 + 0.5, 0.17, 0.17, 0.05, 12);
    batch.cyl('metalDark', sx, 0.34, cz0 + 0.5, 0.03, 0.03, 0.68, 6, { occlude: false });
    batch.cyl('metalDark', sx, 0.02, cz0 + 0.5, 0.16, 0.16, 0.03, 10, { occlude: false });
    ctx.addLocalBox(sx, 0.37, cz0 + 0.5, 0.34, 0.74, 0.34, { tag: 'cafeStool', walkable: false, blocksSight: false });
  }
  // back shelves with cups, tins and bottles
  const rnd = new Random(7741);
  for (let s = 0; s < 3; s++) {
    const sy = 1.25 + s * 0.42;
    batch.box('wood', 1.1, sy, -iz + 0.14, 5.6, 0.035, 0.24, 0, { occlude: false });
    for (let i = 0; i < 16; i++) {
      const x = -1.5 + i * 0.34 + rnd.range(-0.04, 0.04);
      const kind = (i + s * 2) % 5;
      const z = -iz + 0.14 + rnd.range(-0.03, 0.03);
      if (kind < 2) batch.cyl(kind === 0 ? 'ceramic' : 'ceramicBlue', x, sy + 0.065, z, 0.04, 0.045, 0.09, 10, { occlude: false, cast: false });
      else if (kind === 2) batch.cyl('propsMetal', x, sy + 0.1, z, 0.055, 0.055, 0.16, 10, { color: [0x8a2f22, 0x26453a, 0xb08a3a][i % 3], occlude: false, cast: false });
      else if (kind === 3) batch.cyl('glassBottle', x, sy + 0.13, z, 0.04, 0.028, 0.24, 8, { occlude: false, cast: false });
      else batch.box('propsMatte', x, sy + 0.085, z, 0.12, 0.13, 0.12, 0, { color: [0xd8c9a8, 0x5b4636, 0x9c9a8f][i % 3], occlude: false, cast: false });
    }
  }
  // back counter (work surface under the shelves) with a sink and a hand grinder
  batch.box('darkWood', 1.1, 0.44, -iz + 0.27, 5.8, 0.88, 0.5);
  batch.box('steel', 1.1, 0.895, -iz + 0.27, 5.86, 0.03, 0.54, 0, { occlude: false });
  batch.box('steel', 3.2, 0.9, -iz + 0.27, 0.6, 0.02, 0.4, 0, { occlude: false, cast: false });
  batch.box('darkWood', -0.9, 1.0, -iz + 0.25, 0.14, 0.18, 0.14, 0, { occlude: false });
  batch.cyl('copper', -0.9, 1.13, -iz + 0.25, 0.05, 0.07, 0.08, 10, { occlude: false });
  ctx.addLocalBox(1.1, 0.45, -iz + 0.27, 5.86, 0.9, 0.54, { tag: 'cafeBackCounter', walkable: false });

  // three tables by the window, two chairs each
  for (let i = 0; i < 3; i++) {
    const tx = -0.65 + i * 1.85;
    const tz = iz - 0.72;
    batch.box('wood', tx, 0.72, tz, 0.72, 0.045, 0.72);
    batch.cyl('metalDark', tx, 0.36, tz, 0.035, 0.035, 0.7, 6, { occlude: false });
    batch.cyl('metalDark', tx, 0.015, tz, 0.22, 0.22, 0.03, 10, { occlude: false });
    ctx.addLocalBox(tx, 0.37, tz, 0.72, 0.74, 0.72, { tag: 'cafeTable', walkable: false, blocksSight: false });
    for (const s of [-1, 1]) {
      const chx = tx + s * 0.62;
      batch.box('darkWood', chx, 0.44, tz, 0.4, 0.04, 0.4);
      batch.box('darkWood', chx + s * 0.18, 0.72, tz, 0.035, 0.52, 0.38);
      for (const [lx, lz] of [[-0.17, -0.17], [0.17, -0.17], [-0.17, 0.17], [0.17, 0.17]]) batch.box('darkWood', chx + lx, 0.21, tz + lz, 0.035, 0.42, 0.035, 0, { occlude: false });
      ctx.addLocalBox(chx, 0.3, tz, 0.42, 0.6, 0.42, { tag: 'cafeChair', walkable: false, blocksSight: false });
    }
    // a small vase on each table
    batch.cyl('ceramicBlue', tx + 0.2, 0.8, tz - 0.2, 0.03, 0.04, 0.11, 8, { occlude: false, cast: false });
  }
  // pendant lamps over the counter
  for (let i = 0; i < 3; i++) {
    const lx = cu0 + 1.25 + i * 1.6;
    const ly = c.ceiling - c.floor - 0.85;
    batch.cyl('metalDark', lx, ly + 0.47, cz0 - 0.2, 0.008, 0.008, 0.76, 4, { occlude: false, cast: false });
    batch.cyl('copper', lx, ly + 0.05, cz0 - 0.2, 0.17, 0.05, 0.16, 12, { occlude: false, cast: false });
    batch.cyl('lampAlways', lx, ly - 0.035, cz0 - 0.2, 0.06, 0.05, 0.07, 8, { occlude: false, cast: false });
  }
  // framed pictures and the menu board on the west wall
  batch.pushAt(-ix, 0, 0, Math.PI / 2);
  ctx.decalWall('menuBoard', -1.6, 1.25, 0.9, 0.62, 0.02, 'decal');
  ctx.decalWall('picture1', 1.0, 1.35, 0.5, 0.38, 0.02, 'decal');
  ctx.decalWall('picture2', 1.7, 1.3, 0.38, 0.5, 0.02, 'decal');
  batch.pop();
  batch.pop();

  // world-space anchors used by gameplay
  const lx = (u) => cx + u;
  const lz = (v) => cz + v;
  ctx.anchors.cafeDoor = { x: c.doorX, y: c.floor, z: c.z1 - t / 2, width: c.doorW, height: 2.04, slide: [-1, 0, 0], thick: 0.05 };
  ctx.anchors.pourStation = { x: lx(cu0 + 2.85), y: c.floor + 1.0, z: lz(cz0 - 0.2), standX: lx(cu0 + 2.85), standZ: lz(cz0 + 0.85) };
  ctx.anchors.counterDrop = { x: lx(cu0 + 4.6), y: c.floor + 1.0, z: lz(cz0 - 0.16) };
  ctx.anchors.master = { x: lx(cu0 + 2.9), y: c.floor, z: lz(cz0 - 1.05), yaw: 0 };
  ctx.anchors.cupWall = { x: lx(-ix + 0.03), y: c.floor + 1.95, z: lz(-0.3), yaw: Math.PI / 2 };
  ctx.lights.push({ id: 'cafe1', x: lx(cu0 + 1.6), y: c.ceiling - 0.95, z: lz(cz0 - 0.2), color: [1.0, 0.76, 0.5], intensity: 7.5, distance: 9, always: true });
  ctx.lights.push({ id: 'cafe2', x: lx(cu0 + 4.4), y: c.ceiling - 0.95, z: lz(cz0 + 1.2), color: [1.0, 0.76, 0.5], intensity: 6.5, distance: 9, always: true });
  ctx.indoor.push([c.x0 + t, c.z0 + t, c.x1 - t, c.z1 - t]);
  ctx.facades.push({
    id: 'cafe',
    plot: { cx, cz, w, d, face: 'S' },
    shop: 'cafe',
    front: (lu, out) => ({ x: c.x0 + lu, z: c.z1 + out, y: LEVEL.lower, yaw: 0 }),
    width: w,
    doorU: du,
    doorW: c.doorW,
    y0: c.floor,
    wallH: H,
    rot: 0
  });
}

/** The garden house: a low dwelling with an engawa (veranda) facing its walled garden. */
function buildGardenHouse(ctx) {
  const { batch } = ctx;
  const g = GARDEN.house;
  const y0 = LEVEL.mid + 0.42;
  const w = g.w;
  const d = g.d;
  const bd = d - 1.1; // body depth: the front 1.1 m is the veranda
  const H = 2.6;
  batch.pushAt(g.cx, y0, g.cz, 0);
  batch.box('stoneDark', 0, -0.5, -0.55, w + 0.1, 1.0, bd + 0.1);
  batch.box('plaster', 0, H / 2, -0.55, w, H, bd);
  batch.pushAt(0, 0, -0.55, 0);
  onSide(batch, 0, w, bd, (len) => {
    // sliding paper screens along the whole south side
    for (let i = 0; i < 4; i++) windowAt(batch, 0.35 + i * 2.1, 0.12, 1.95, 1.95, 'shoji', true, 'darkWood');
    for (let i = 0; i <= 4; i++) P(batch, 'darkWood', Math.min(len - 0.13, 0.2 + i * 2.1), 0, 0.13, H, 0, 0.03, { occlude: false });
    P(batch, 'darkWood', 0, H - 0.18, len, 0.18, 0, 0.03, { occlude: false });
  });
  for (const k of [1, 2, 3]) {
    onSide(batch, k, w, bd, (len) => {
      const bays = Math.max(2, Math.round(len / 1.9));
      for (let i = 0; i <= bays; i++) P(batch, 'darkWood', Math.min(len - 0.13, Math.max(0, (len * i) / bays - 0.065)), 0, 0.13, H, 0, 0.028, { occlude: false });
      P(batch, 'darkWood', 0, 0, len, 0.9, 0, 0.022, { occlude: false });
      if (k !== 2) windowAt(batch, len / 2 - 0.7, 0.95, 1.4, 1.0, 'wood', false, 'darkWood');
    });
  }
  batch.pop();
  // engawa: timber veranda with posts on stones, one step down to the garden
  const ez = d / 2 - 0.55;
  batch.box('wood', 0, -0.06, ez, w, 0.08, 1.14);
  for (let i = 0; i <= 4; i++) {
    const px = -w / 2 + 0.1 + (i * (w - 0.2)) / 4;
    batch.box('darkWood', px, H / 2, d / 2 - 0.08, 0.12, H, 0.12);
    batch.box('stone', px, -0.3, d / 2 - 0.08, 0.3, 0.4, 0.3);
    ctx.addLocalBox(px, 1.2, d / 2 - 0.08, 0.14, 3, 0.14, { tag: 'engawaPost', walkable: false });
  }
  batch.box('stone', 0.6, -0.27, d / 2 + 0.28, 1.3, 0.2, 0.5);
  gableRoof(ctx, 'roofTileDark', w, d, H, 'plaster', { eave: 0.6 });
  ctx.addLocalBox(0, 1.2, -0.55, w + 0.1, 5.5, bd + 0.1, { tag: 'gardenHouse', walkable: false });
  ctx.addLocalBox(0, -0.3, ez, w, 0.56, 1.14, { tag: 'engawa', surface: 'wood' });
  ctx.addLocalBox(0.6, -0.27, d / 2 + 0.28, 1.3, 0.2, 0.5, { tag: 'engawaStep', surface: 'stone' });
  batch.pop();
}

/** A torii gate across the path at (x, z); `along` is the walking axis. */
function torii(ctx, x, y, z, span, height, big) {
  const { batch, colliders } = ctx;
  const r = big ? 0.24 : 0.17;
  for (const s of [-1, 1]) {
    batch.cyl('woodRed', x, y + height / 2, z + (s * span) / 2, r * 1.12, r, height, 12, { rotX: s * -0.035, uv: 'keep', uvScale: [1.2, height] });
    batch.cyl('metalDark', x, y + 0.22, z + (s * span) / 2, r * 1.35, r * 1.3, 0.44, 12);
    colliders.addBox(x - r * 1.3, y - 0.5, z + (s * span) / 2 - r * 1.3, x + r * 1.3, y + height, z + (s * span) / 2 + r * 1.3, { tag: 'torii', walkable: false });
  }
  // nuki (tie beam), shimaki and the curved kasagi on top
  batch.box('woodRed', x, y + height * 0.8, z, r * 1.5, r * 1.5, span + r * 5, 0, { uv: 'keep', uvScale: [span, 0.4] });
  batch.box('woodRed', x, y + height + r * 0.6, z, r * 2.2, r * 1.3, span + r * 7.5, 0, { uv: 'keep', uvScale: [span, 0.4] });
  for (const s of [-1, 1]) {
    batch.box('metalDark', x, y + height + r * 1.62, z + s * (span / 4 + r * 2.05), r * 2.7, r * 0.75, span / 2 + r * 4.2, 0, { rotX: s * -0.045 });
  }
  batch.box('woodRed', x, y + height * 0.9 + r * 0.3, z, r * 1.2, height * 0.2 - r * 0.9, r * 1.6);
  batch.box('darkWood', x - r * 0.8, y + height * 0.9 + r * 0.3, z, 0.04, 0.5, 0.36);
}

/** Shrine precinct: worship hall, purification basin, both torii. */
function buildShrine(ctx) {
  const { batch, colliders } = ctx;
  const y = LEVEL.shrine;
  // torii at the foot and at the head of the stair
  torii(ctx, 63.2, LEVEL.upper, 0, 4.6, 5.0, true);
  torii(ctx, SHRINE.x0 + 1.4, y, 0, 4.2, 4.4, false);

  // haiden (worship hall): raised timber hall, eaves towards the approach
  const hx = 102.8;
  const hw = 8.4; // along x
  const hd = 12; // along z
  const fy = y + 0.9;
  batch.pushAt(hx, fy, 0, -Math.PI / 2); // local +Z = world -X: the front faces the approach
  // stone podium and floor
  batch.box('stone', 0, -0.55, 0, hd + 1.2, 0.7, hw + 1.2);
  batch.box('wood', 0, -0.1, 0, hd + 0.5, 0.2, hw + 0.5);
  // hall body: timber posts, plaster panels at the back and sides, open lattice front
  batch.box('plaster', 0, 1.7, -0.6, hd - 0.4, 3.4, hw - 1.6);
  for (let i = 0; i <= 6; i++) {
    const px = -hd / 2 + 0.2 + (i * (hd - 0.4)) / 6;
    for (const pz of [hw / 2 - 0.25, -hw / 2 + 0.25]) batch.cyl('darkWood', px, 1.7, pz, 0.15, 0.15, 3.4, 10, { uv: 'keep', uvScale: [1, 3.4] });
  }
  onSide(batch, 0, hd, hw - 1.6, (len) => {
    batch.pushAt(0, 0, -0.6, 0);
    P(batch, 'darkWood', 0, 0, len, 0.5, 0, 0.04);
    for (let i = 0; i < 5; i++) {
      const u = 0.5 + i * ((len - 1.0) / 5);
      const ww = (len - 1.0) / 5 - 0.2;
      if (i === 2) continue; // open centre bay
      windowAt(batch, u + 0.1, 0.62, ww, 2.2, 'lattice', false, 'darkWood');
    }
    P(batch, 'tunnelDark', 0.6 + 2 * ((len - 1.0) / 5), 0.5, (len - 1.0) / 5 - 0.2, 2.4, 0.0, 0.02, { occlude: false });
    P(batch, 'darkWood', 0, 2.95, len, 0.3, 0, 0.06);
    batch.pop();
  });
  // great roof (ridge along z) with deep eaves, and the porch roof over the steps
  gableRoof(ctx, 'roofTileDark', hd + 0.6, hw, 3.4, 'plaster', { eave: 1.5, over: 1.0, pitch: 0.56 });
  batch.box('roofTileDark', 0, 3.05, hw / 2 + 2.0, 5.4, 0.12, 2.9, 0, { rotX: 0.3, uv: 'keep', uvScale: [5.4, 2.9] });
  batch.box('wood', 0, 2.97, hw / 2 + 2.0, 5.3, 0.05, 2.8, 0, { rotX: 0.3, occlude: false });
  for (const s of [-1, 1]) {
    batch.cyl('darkWood', s * 2.3, 1.2, hw / 2 + 2.9, 0.14, 0.14, 2.8, 10, { uv: 'keep', uvScale: [1, 2.8] });
    batch.box('stone', s * 2.3, -0.3, hw / 2 + 2.9, 0.5, 0.3, 0.5);
  }
  batch.box('darkWood', 0, 2.55, hw / 2 + 2.9, 5.2, 0.24, 0.2);
  // steps up to the hall
  for (let i = 0; i < 4; i++) {
    batch.box('stone', 0, -0.9 + 0.225 * (i + 0.5) - 0.2, hw / 2 + 0.6 + (3 - i) * 0.34 + 0.17, 4.6, 0.225 + 0.4, 0.34);
    ctx.addLocalBox(0, -0.9 + 0.225 * (i + 1) - 0.3, hw / 2 + 0.6 + (3 - i) * 0.34 + 0.17, 4.6, 0.6, 0.34, { tag: 'hallStep', surface: 'stone' });
  }
  // offering box (saisen-bako) in front of the steps
  batch.box('darkWood', 0, -0.9 + 0.36, hw / 2 + 2.75, 1.5, 0.72, 0.72);
  for (let i = 0; i < 9; i++) batch.box('wood', -0.62 + i * 0.155, -0.9 + 0.735, hw / 2 + 2.75, 0.05, 0.03, 0.64, 0, { occlude: false });
  ctx.addLocalBox(0, -0.5, hw / 2 + 2.75, 1.5, 0.8, 0.72, { tag: 'offeringBox', walkable: false, blocksSight: false });
  // shimenawa rope with paper streamers across the porch
  batch.cyl('rope', 0, 2.3, hw / 2 + 2.9, 0.07, 0.07, 4.4, 8, { rotZ: Math.PI / 2, occlude: false });
  for (let i = 0; i < 4; i++) batch.box('paperWhite', -1.5 + i * 1.0, 2.02, hw / 2 + 2.9, 0.16, 0.44, 0.012, 0, { rotZ: 0.2, occlude: false });
  ctx.addLocalBox(0, 2.2, -0.3, hd + 0.5, 7.4, hw + 0.4, { tag: 'haiden', walkable: false });
  ctx.addLocalBox(0, -0.45, 0, hd + 0.5, 0.9, hw + 0.5, { tag: 'haidenFloor', surface: 'wood' });
  for (const s of [-1, 1]) ctx.addLocalBox(s * 2.3, 0.6, hw / 2 + 2.9, 0.4, 3.2, 0.4, { tag: 'porchPost', walkable: false });
  batch.pop();
  // bell anchor: hangs from the porch beam, the rope reaches down to the offering box
  ctx.anchors.bell = { x: hx - hw / 2 - 2.9, y: fy + 2.36, z: 0, ropeLength: 1.75, standX: hx - hw / 2 - 4.2, standZ: 0 };

  // chōzuya: purification basin under a small roof
  batch.pushAt(86.5, y, 10.5, 0);
  for (const [px, pz] of [[-1.1, -0.8], [1.1, -0.8], [-1.1, 0.8], [1.1, 0.8]]) batch.cyl('darkWood', px, 1.15, pz, 0.08, 0.08, 2.3, 8);
  gableRoof(ctx, 'roofTileDark', 2.6, 2.0, 2.3, 'plaster', { eave: 0.5, over: 0.4 });
  batch.box('stoneDark', 0, 0.36, 0, 1.5, 0.72, 0.8);
  batch.box('waterStill', 0, 0.725, 0, 1.24, 0.01, 0.54, 0, { occlude: false, cast: false });
  batch.box('wood', 0, 0.86, 0, 1.6, 0.03, 0.03, 0, { occlude: false });
  for (let i = 0; i < 3; i++) batch.cyl('wood', -0.4 + i * 0.4, 0.9, 0.05, 0.045, 0.04, 0.07, 8, { occlude: false });
  ctx.addLocalBox(0, 0.4, 0, 1.6, 0.9, 0.9, { tag: 'chozuya', walkable: false, blocksSight: false });
  batch.pop();

  // ema rack (votive plaques)
  batch.pushAt(88, y, -11.5, 0);
  for (const s of [-1, 1]) batch.box('darkWood', s * 1.3, 0.9, 0, 0.1, 1.8, 0.1);
  batch.box('darkWood', 0, 1.75, 0, 2.9, 0.08, 0.3, 0, { rotX: 0.0 });
  for (const yy of [0.95, 1.4]) batch.box('darkWood', 0, yy, 0, 2.6, 0.04, 0.04, 0, { occlude: false });
  const rnd = new Random(88);
  for (let i = 0; i < 22; i++) {
    const row = i % 2;
    batch.box('wood', -1.15 + (i >> 1) * 0.22 + rnd.range(-0.02, 0.02), 0.82 + row * 0.45 + rnd.range(-0.02, 0.02), 0.03, 0.17, 0.13, 0.012, 0, { rotZ: rnd.range(-0.12, 0.12), occlude: false });
  }
  ctx.addLocalBox(0, 0.9, 0, 2.9, 1.9, 0.3, { tag: 'emaRack', walkable: false, blocksSight: false });
  batch.pop();

  // low stone fence (tamagaki) around the precinct, open at the stair and at the north gate
  const seg = (x0, z0, x1, z1) => wallRun(ctx, 'stone', x0, z0, x1, z1, 0.3, 0.95, { cap: 'stoneDark', base: y });
  seg(SHRINE.x0 + 0.3, SHRINE.z0, SHRINE.x0 + 0.3, -3.6);
  seg(SHRINE.x0 + 0.3, 3.6, SHRINE.x0 + 0.3, SHRINE.z1);
  seg(SHRINE.x0 + 0.3, SHRINE.z1, SHRINE.x1 - 0.5, SHRINE.z1);
  seg(SHRINE.x0 + 0.3, SHRINE.z0, 86.2, SHRINE.z0);
  seg(89.8, SHRINE.z0, SHRINE.x1 - 0.5, SHRINE.z0);
  seg(SHRINE.x1 - 0.5, SHRINE.z0, SHRINE.x1 - 0.5, SHRINE.z1);
  // gate posts of the path to the overlook
  for (const gx of [86.2, 89.8]) {
    batch.box('stone', gx, y + 0.8, SHRINE.z0, 0.4, 1.6, 0.4);
    colliders.addBox(gx - 0.2, y - 0.5, SHRINE.z0 - 0.2, gx + 0.2, y + 1.6, SHRINE.z0 + 0.2, { tag: 'gatePost', walkable: false });
  }
  // shrine office kiosk on the upper bench
  batch.pushAt(63.6, LEVEL.upper + 0.1, -8.6, -Math.PI / 2);
  batch.box('stoneDark', 0, -0.3, 0, 4.2, 0.6, 3.2);
  batch.box('plaster', 0, 1.25, 0, 4.0, 2.5, 3.0);
  onSide(batch, 0, 4.0, 3.0, (len) => {
    windowAt(batch, 0.5, 0.9, len - 1.0, 1.1, 'wood', true, 'darkWood');
    P(batch, 'darkWood', 0, 0, len, 0.85, 0, 0.025);
    P(batch, 'wood', 0.4, 0.85, len - 0.8, 0.04, 0, 0.3);
  });
  gableRoof(ctx, 'roofTileDark', 4.0, 3.0, 2.5, 'plaster', { eave: 0.55 });
  ctx.addLocalBox(0, 1.2, 0, 4.1, 3.6, 3.1, { tag: 'kiosk', walkable: false });
  batch.pop();
}

/**
 * Build every building.
 * @param {object} ctx build context (see WorldBuilder)
 */
export function buildBuildings(ctx) {
  for (const b of BUILDINGS) buildHouse(ctx, b);
  buildCafe(ctx);
  buildGardenHouse(ctx);
  buildShrine(ctx);
}
