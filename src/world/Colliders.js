/**
 * Colliders.js — static collision world (spec 6.1).
 *  - boxes: axis-aligned and oriented (rotated about Y), each with a vertical extent;
 *    a box whose top is within auto-step reach is a floor/step, otherwise a wall;
 *  - ground: an analytic height function (terrain + road surfaces) plus the box tops;
 *  - a spatial hash grid (cell 4 m) for fast queries;
 *  - dynamic blockers (crossing barriers, doors) that can be moved or switched off.
 * Pure maths (three.js Vector3 only), so it also runs in Node (bake tool, tests).
 */
import { Vector3 } from 'three';

const KEY_OFFSET = 2048;
const KEY_SPAN = 4096;

/**
 * @typedef {object} Box
 * @property {number} id
 * @property {number} cx centre x @property {number} cz centre z
 * @property {number} hx half extent along local x @property {number} hz half extent along local z
 * @property {number} cos @property {number} sin rotation about Y
 * @property {number} minY @property {number} maxY vertical extent
 * @property {boolean} enabled
 * @property {boolean} dynamic
 * @property {boolean} walkable its top can be stood on
 * @property {boolean} solid blocks movement (false = floor only)
 * @property {boolean} blocksSight stops interaction rays
 * @property {string} surface footstep surface when standing on it ('' = from the ground)
 * @property {string} tag free-form label (tests, debugging)
 */

/**
 * The collision world.
 */
export class Colliders {
  /**
   * @param {object} opts
   * @param {(x:number, z:number) => number} opts.heightFn ground height without boxes
   * @param {(x:number, z:number) => string} [opts.surfaceFn] footstep surface of the ground
   * @param {{minX:number, maxX:number, minZ:number, maxZ:number}} opts.bounds playable rectangle
   * @param {number} [opts.cell] hash cell size (m)
   * @param {number} [opts.stepUp] auto-step height (m)
   * @param {number} [opts.maxDrop] ledges higher than this block movement (m)
   * @param {number} [opts.maxSlope] terrain gradient (rise/run) that can still be climbed
   */
  constructor(opts) {
    this.heightFn = opts.heightFn;
    this.surfaceFn = opts.surfaceFn || (() => 'asphalt');
    this.bounds = opts.bounds;
    this.cell = opts.cell || 4;
    this.stepUp = opts.stepUp !== undefined ? opts.stepUp : 0.27;
    this.maxDrop = opts.maxDrop !== undefined ? opts.maxDrop : 0.6;
    this.maxSlope = opts.maxSlope !== undefined ? opts.maxSlope : 0.84;
    /** @type {Box[]} */
    this.boxes = [];
    /** @type {Box[]} */
    this.dynamic = [];
    /** @type {Map<number, Box[]>} */
    this.grid = new Map();
    this._stamp = 0;
    this._result = { pos: new Vector3(), grounded: false, blocked: false };
    this._hit = { distance: 0, point: new Vector3(), normal: new Vector3(), collider: null, kind: 'box' };
    this._n = new Vector3();
  }

  /** Nothing to prepare: colliders are added by the world builder. */
  init() {}

  /** Static world: nothing to advance (dynamic blockers are moved by their owners). */
  update() {}

  _key(ix, iz) {
    return (ix + KEY_OFFSET) * KEY_SPAN + (iz + KEY_OFFSET);
  }

  _make(cx, cz, hx, hz, rotY, minY, maxY, o) {
    return {
      id: this.boxes.length + this.dynamic.length,
      cx,
      cz,
      hx,
      hz,
      cos: Math.cos(rotY),
      sin: Math.sin(rotY),
      minY,
      maxY,
      enabled: true,
      dynamic: false,
      walkable: o.walkable !== false,
      solid: o.solid !== false,
      blocksSight: o.blocksSight !== false,
      surface: o.surface || '',
      tag: o.tag || '',
      _stamp: 0
    };
  }

  _insert(b) {
    // world-space bounding rectangle of the (possibly rotated) box
    const ex = Math.abs(b.hx * b.cos) + Math.abs(b.hz * b.sin);
    const ez = Math.abs(b.hx * b.sin) + Math.abs(b.hz * b.cos);
    const c = this.cell;
    const x0 = Math.floor((b.cx - ex) / c);
    const x1 = Math.floor((b.cx + ex) / c);
    const z0 = Math.floor((b.cz - ez) / c);
    const z1 = Math.floor((b.cz + ez) / c);
    for (let ix = x0; ix <= x1; ix++) {
      for (let iz = z0; iz <= z1; iz++) {
        const k = this._key(ix, iz);
        let list = this.grid.get(k);
        if (!list) {
          list = [];
          this.grid.set(k, list);
        }
        list.push(b);
      }
    }
  }

  /**
   * Add an axis-aligned box.
   * @param {number} minX @param {number} minY @param {number} minZ
   * @param {number} maxX @param {number} maxY @param {number} maxZ
   * @param {{walkable?: boolean, solid?: boolean, blocksSight?: boolean, surface?: string, tag?: string}} [o]
   * @returns {Box}
   */
  addBox(minX, minY, minZ, maxX, maxY, maxZ, o = {}) {
    const b = this._make((minX + maxX) / 2, (minZ + maxZ) / 2, (maxX - minX) / 2, (maxZ - minZ) / 2, 0, minY, maxY, o);
    this.boxes.push(b);
    this._insert(b);
    return b;
  }

  /**
   * Add a box rotated about Y.
   * @param {number} cx @param {number} cz centre
   * @param {number} hx @param {number} hz half extents along the box's own axes
   * @param {number} rotY rotation (radians)
   * @param {number} minY @param {number} maxY
   * @param {object} [o] see addBox
   * @returns {Box}
   */
  addOBB(cx, cz, hx, hz, rotY, minY, maxY, o = {}) {
    const b = this._make(cx, cz, hx, hz, rotY, minY, maxY, o);
    this.boxes.push(b);
    this._insert(b);
    return b;
  }

  /**
   * Add a dynamic blocker (barrier, door). It is tested on every query, not hashed.
   * @param {number} cx @param {number} cz @param {number} hx @param {number} hz
   * @param {number} rotY @param {number} minY @param {number} maxY
   * @param {object} [o] see addBox
   * @returns {Box} handle: change `enabled`, or call setDynamicPose()
   */
  addDynamic(cx, cz, hx, hz, rotY, minY, maxY, o = {}) {
    const b = this._make(cx, cz, hx, hz, rotY, minY, maxY, { walkable: false, ...o });
    b.dynamic = true;
    this.dynamic.push(b);
    return b;
  }

  /**
   * Move a dynamic blocker.
   * @param {Box} b @param {number} cx @param {number} cz @param {number} [rotY]
   */
  setDynamicPose(b, cx, cz, rotY) {
    b.cx = cx;
    b.cz = cz;
    if (rotY !== undefined) {
      b.cos = Math.cos(rotY);
      b.sin = Math.sin(rotY);
    }
  }

  /**
   * Remove a dynamic blocker.
   * @param {Box} b
   */
  removeDynamic(b) {
    const i = this.dynamic.indexOf(b);
    if (i >= 0) this.dynamic.splice(i, 1);
  }

  _contains(b, x, z, grow) {
    const dx = x - b.cx;
    const dz = z - b.cz;
    const lx = dx * b.cos - dz * b.sin;
    const lz = dx * b.sin + dz * b.cos;
    return Math.abs(lx) <= b.hx + grow && Math.abs(lz) <= b.hz + grow;
  }

  /**
   * Height of the walkable ground under a point.
   * @param {number} x @param {number} z
   * @param {number} [yRef] only surfaces up to yRef + auto-step count (so roofs above are ignored)
   * @returns {number}
   */
  groundHeightAt(x, z, yRef = Infinity) {
    let h = this.heightFn(x, z);
    const limit = yRef + this.stepUp;
    const list = this.grid.get(this._key(Math.floor(x / this.cell), Math.floor(z / this.cell)));
    if (list) {
      for (let i = 0; i < list.length; i++) {
        const b = list[i];
        if (b.walkable && b.enabled && b.maxY > h && b.maxY <= limit && this._contains(b, x, z, 0)) h = b.maxY;
      }
    }
    return h;
  }

  /**
   * Footstep surface under a point ('asphalt' | 'gravel' | 'wood' | 'grass' | 'stone').
   * @param {number} x @param {number} z @param {number} [yRef]
   * @returns {string}
   */
  surfaceAt(x, z, yRef = Infinity) {
    let h = this.heightFn(x, z);
    let surface = '';
    const limit = yRef + this.stepUp;
    const list = this.grid.get(this._key(Math.floor(x / this.cell), Math.floor(z / this.cell)));
    if (list) {
      for (let i = 0; i < list.length; i++) {
        const b = list[i];
        if (b.walkable && b.enabled && b.maxY > h && b.maxY <= limit && this._contains(b, x, z, 0)) {
          h = b.maxY;
          surface = b.surface || 'stone';
        }
      }
    }
    return surface || this.surfaceFn(x, z);
  }

  /** Push a circle out of one box; returns true when it moved. Writes this._px / this._pz. */
  _pushOut(b, x, z, radius) {
    const dx = x - b.cx;
    const dz = z - b.cz;
    let lx = dx * b.cos - dz * b.sin;
    let lz = dx * b.sin + dz * b.cos;
    const qx = lx < -b.hx ? -b.hx : lx > b.hx ? b.hx : lx;
    const qz = lz < -b.hz ? -b.hz : lz > b.hz ? b.hz : lz;
    const ex = lx - qx;
    const ez = lz - qz;
    const d2 = ex * ex + ez * ez;
    if (d2 >= radius * radius) return false;
    if (d2 > 1e-10) {
      const d = Math.sqrt(d2);
      const k = (radius - d) / d;
      lx += ex * k;
      lz += ez * k;
    } else {
      // centre inside the box: leave through the nearest face
      const px = b.hx - Math.abs(lx);
      const pz = b.hz - Math.abs(lz);
      if (px < pz) lx = (lx < 0 ? -1 : 1) * (b.hx + radius);
      else lz = (lz < 0 ? -1 : 1) * (b.hz + radius);
    }
    this._px = b.cx + lx * b.cos + lz * b.sin;
    this._pz = b.cz - lx * b.sin + lz * b.cos;
    return true;
  }

  /**
   * Resolve a standing capsule against the world.
   * @param {Vector3} pos feet position (not modified)
   * @param {number} radius capsule radius
   * @param {number} height capsule height
   * @param {Vector3} [prev] previous feet position: enables slope and ledge blocking
   * @returns {{pos: Vector3, grounded: boolean, blocked: boolean}} corrected position (the returned
   *          object is reused by the next call)
   */
  resolveCapsule(pos, radius, height, prev) {
    const res = this._result;
    let x = pos.x;
    let z = pos.z;
    const y = pos.y;
    const c = this.cell;
    const top = y + height;
    const stepTop = y + this.stepUp;
    let blocked = false;

    for (let iter = 0; iter < 4; iter++) {
      let moved = false;
      this._stamp++;
      const x0 = Math.floor((x - radius) / c);
      const x1 = Math.floor((x + radius) / c);
      const z0 = Math.floor((z - radius) / c);
      const z1 = Math.floor((z + radius) / c);
      for (let ix = x0; ix <= x1; ix++) {
        for (let iz = z0; iz <= z1; iz++) {
          const list = this.grid.get(this._key(ix, iz));
          if (!list) continue;
          for (let i = 0; i < list.length; i++) {
            const b = list[i];
            if (b._stamp === this._stamp) continue;
            b._stamp = this._stamp;
            if (!b.enabled || !b.solid || b.maxY <= stepTop || b.minY >= top) continue;
            if (this._pushOut(b, x, z, radius)) {
              x = this._px;
              z = this._pz;
              moved = true;
            }
          }
        }
      }
      for (let i = 0; i < this.dynamic.length; i++) {
        const b = this.dynamic[i];
        if (!b.enabled || !b.solid || b.maxY <= stepTop || b.minY >= top) continue;
        if (this._pushOut(b, x, z, radius)) {
          x = this._px;
          z = this._pz;
          moved = true;
        }
      }
      if (!moved) break;
      blocked = true;
    }

    // playable rectangle
    const bd = this.bounds;
    if (x < bd.minX + radius) x = bd.minX + radius;
    else if (x > bd.maxX - radius) x = bd.maxX - radius;
    if (z < bd.minZ + radius) z = bd.minZ + radius;
    else if (z > bd.maxZ - radius) z = bd.maxZ - radius;

    // steep terrain and high ledges behave like walls
    if (prev && !this._canStand(prev, x, z, y)) {
      blocked = true;
      if (this._canStand(prev, x, prev.z, y)) z = prev.z;
      else if (this._canStand(prev, prev.x, z, y)) x = prev.x;
      else {
        x = prev.x;
        z = prev.z;
      }
    }

    const g = this.groundHeightAt(x, z, y);
    const grounded = y <= g + this.stepUp;
    res.pos.set(x, grounded ? g : Math.max(y, g), z);
    res.grounded = grounded;
    res.blocked = blocked;
    return res;
  }

  /** May the capsule move from prev to (x, z)? False for too steep a climb or too high a drop. */
  _canStand(prev, x, z, y) {
    const run = Math.hypot(x - prev.x, z - prev.z);
    if (run < 1e-6) return true;
    const g = this.groundHeightAt(x, z, y);
    if (g < y - this.maxDrop) return false;
    const rise = this.heightFn(x, z) - this.heightFn(prev.x, prev.z);
    return rise <= run * this.maxSlope + 0.004;
  }

  /**
   * The solid box (if any) that a standing capsule overlaps.
   * @param {number} x @param {number} y feet height @param {number} z
   * @param {number} radius @param {number} height
   * @returns {Box|null}
   */
  overlap(x, y, z, radius, height) {
    const c = this.cell;
    const eps = 0.004;
    const r = radius - eps;
    const x0 = Math.floor((x - radius) / c);
    const x1 = Math.floor((x + radius) / c);
    const z0 = Math.floor((z - radius) / c);
    const z1 = Math.floor((z + radius) / c);
    for (let ix = x0; ix <= x1; ix++) {
      for (let iz = z0; iz <= z1; iz++) {
        const list = this.grid.get(this._key(ix, iz));
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          const b = list[i];
          if (!b.enabled || !b.solid || b.maxY <= y + this.stepUp || b.minY >= y + height) continue;
          if (this._pushOut(b, x, z, r)) return b;
        }
      }
    }
    for (let i = 0; i < this.dynamic.length; i++) {
      const b = this.dynamic[i];
      if (!b.enabled || !b.solid || b.maxY <= y + this.stepUp || b.minY >= y + height) continue;
      if (this._pushOut(b, x, z, r)) return b;
    }
    return null;
  }

  /** Ray against one box; returns the entry distance or -1. Writes the normal into this._n. */
  _rayBox(b, ox, oy, oz, dx, dy, dz, maxDist) {
    const rx = ox - b.cx;
    const rz = oz - b.cz;
    const lox = rx * b.cos - rz * b.sin;
    const loz = rx * b.sin + rz * b.cos;
    const ldx = dx * b.cos - dz * b.sin;
    const ldz = dx * b.sin + dz * b.cos;
    let tMin = 0;
    let tMax = maxDist;
    let axis = -1;
    let sign = 0;
    // x slab
    if (Math.abs(ldx) < 1e-9) {
      if (lox < -b.hx || lox > b.hx) return -1;
    } else {
      let t1 = (-b.hx - lox) / ldx;
      let t2 = (b.hx - lox) / ldx;
      let s = -1;
      if (t1 > t2) {
        const t = t1;
        t1 = t2;
        t2 = t;
        s = 1;
      }
      if (t1 > tMin) {
        tMin = t1;
        axis = 0;
        sign = s;
      }
      if (t2 < tMax) tMax = t2;
      if (tMin > tMax) return -1;
    }
    // y slab
    if (Math.abs(dy) < 1e-9) {
      if (oy < b.minY || oy > b.maxY) return -1;
    } else {
      let t1 = (b.minY - oy) / dy;
      let t2 = (b.maxY - oy) / dy;
      let s = -1;
      if (t1 > t2) {
        const t = t1;
        t1 = t2;
        t2 = t;
        s = 1;
      }
      if (t1 > tMin) {
        tMin = t1;
        axis = 1;
        sign = s;
      }
      if (t2 < tMax) tMax = t2;
      if (tMin > tMax) return -1;
    }
    // z slab
    if (Math.abs(ldz) < 1e-9) {
      if (loz < -b.hz || loz > b.hz) return -1;
    } else {
      let t1 = (-b.hz - loz) / ldz;
      let t2 = (b.hz - loz) / ldz;
      let s = -1;
      if (t1 > t2) {
        const t = t1;
        t1 = t2;
        t2 = t;
        s = 1;
      }
      if (t1 > tMin) {
        tMin = t1;
        axis = 2;
        sign = s;
      }
      if (t2 < tMax) tMax = t2;
      if (tMin > tMax) return -1;
    }
    if (axis < 0) return -1; // the ray starts inside the box
    if (axis === 0) this._n.set(sign * b.cos, 0, -sign * b.sin);
    else if (axis === 1) this._n.set(0, sign, 0);
    else this._n.set(sign * b.sin, 0, sign * b.cos);
    return tMin;
  }

  /**
   * Cast a ray against boxes, dynamic blockers and the ground.
   * @param {Vector3} origin
   * @param {Vector3} dir normalised direction
   * @param {number} maxDist
   * @param {{ground?: boolean, sightOnly?: boolean}} [opts] ground: also test the terrain (default
   *        true); sightOnly: skip boxes flagged blocksSight = false
   * @returns {{distance:number, point:Vector3, normal:Vector3, collider:Box|null, kind:string}|null}
   *          nearest hit (the returned object is reused by the next call) or null
   */
  raycast(origin, dir, maxDist, opts) {
    const ground = !opts || opts.ground !== false;
    const sightOnly = !!(opts && opts.sightOnly);
    const hit = this._hit;
    let best = maxDist;
    let found = false;
    const ox = origin.x;
    const oy = origin.y;
    const oz = origin.z;
    const dx = dir.x;
    const dy = dir.y;
    const dz = dir.z;
    const c = this.cell;
    this._stamp++;

    // walk the hash cells along the ray (2D DDA in the XZ plane)
    let ix = Math.floor(ox / c);
    let iz = Math.floor(oz / c);
    const stepX = dx > 0 ? 1 : -1;
    const stepZ = dz > 0 ? 1 : -1;
    const invX = Math.abs(dx) > 1e-9 ? 1 / Math.abs(dx) : Infinity;
    const invZ = Math.abs(dz) > 1e-9 ? 1 / Math.abs(dz) : Infinity;
    let tX = invX === Infinity ? Infinity : (dx > 0 ? (ix + 1) * c - ox : ox - ix * c) * invX;
    let tZ = invZ === Infinity ? Infinity : (dz > 0 ? (iz + 1) * c - oz : oz - iz * c) * invZ;
    let tCell = 0;
    for (let guard = 0; guard < 512 && tCell <= best; guard++) {
      const list = this.grid.get(this._key(ix, iz));
      if (list) {
        for (let i = 0; i < list.length; i++) {
          const b = list[i];
          if (b._stamp === this._stamp) continue;
          b._stamp = this._stamp;
          if (!b.enabled || (sightOnly && !b.blocksSight)) continue;
          const t = this._rayBox(b, ox, oy, oz, dx, dy, dz, best);
          if (t >= 0 && t < best) {
            best = t;
            found = true;
            hit.collider = b;
            hit.kind = 'box';
            hit.normal.copy(this._n);
          }
        }
      }
      if (tX < tZ) {
        tCell = tX;
        tX += c * invX;
        ix += stepX;
      } else {
        tCell = tZ;
        tZ += c * invZ;
        iz += stepZ;
      }
    }
    for (let i = 0; i < this.dynamic.length; i++) {
      const b = this.dynamic[i];
      if (!b.enabled || (sightOnly && !b.blocksSight)) continue;
      const t = this._rayBox(b, ox, oy, oz, dx, dy, dz, best);
      if (t >= 0 && t < best) {
        best = t;
        found = true;
        hit.collider = b;
        hit.kind = 'box';
        hit.normal.copy(this._n);
      }
    }

    if (ground) {
      // march the height field, then refine by bisection
      const step = 0.5;
      let tPrev = 0;
      for (let t = step; t < best + step; t += step) {
        const tt = Math.min(t, best);
        if (oy + dy * tt < this.heightFn(ox + dx * tt, oz + dz * tt)) {
          let lo = tPrev;
          let hi = tt;
          for (let k = 0; k < 7; k++) {
            const mid = (lo + hi) / 2;
            if (oy + dy * mid < this.heightFn(ox + dx * mid, oz + dz * mid)) hi = mid;
            else lo = mid;
          }
          best = hi;
          found = true;
          hit.collider = null;
          hit.kind = 'ground';
          hit.normal.set(0, 1, 0);
          break;
        }
        tPrev = tt;
      }
    }

    if (!found) return null;
    hit.distance = best;
    hit.point.set(ox + dx * best, oy + dy * best, oz + dz * best);
    return hit;
  }

  /**
   * Collect the solid boxes near a point (NPC steering, tests).
   * @param {number} x @param {number} z @param {number} radius
   * @param {Box[]} out cleared and filled
   * @returns {Box[]} out
   */
  queryNear(x, z, radius, out) {
    out.length = 0;
    const c = this.cell;
    this._stamp++;
    const x0 = Math.floor((x - radius) / c);
    const x1 = Math.floor((x + radius) / c);
    const z0 = Math.floor((z - radius) / c);
    const z1 = Math.floor((z + radius) / c);
    for (let ix = x0; ix <= x1; ix++) {
      for (let iz = z0; iz <= z1; iz++) {
        const list = this.grid.get(this._key(ix, iz));
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          const b = list[i];
          if (b._stamp === this._stamp) continue;
          b._stamp = this._stamp;
          if (b.solid && b.enabled) out.push(b);
        }
      }
    }
    return out;
  }

  /** Drop every collider. */
  dispose() {
    this.boxes.length = 0;
    this.dynamic.length = 0;
    this.grid.clear();
  }
}
