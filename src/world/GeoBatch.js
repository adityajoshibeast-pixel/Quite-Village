/**
 * GeoBatch.js — merges all static geometry into one mesh per material (spec section 6).
 * Geometry is appended directly into per-material buffers (equivalent to
 * BufferGeometryUtils.mergeGeometries, without the intermediate clones), UVs are projected
 * in world metres, and every vertex gets the `bake` attribute used for baked lighting.
 * Runs in the browser and in Node (bake tool). (Added file; see DECISIONS.md.)
 */
import { BoxGeometry, BufferAttribute, BufferGeometry, Color, CylinderGeometry, Euler, Matrix3, Matrix4, Mesh, Quaternion, Vector3 } from 'three';
import { MATERIAL_DEFS } from '../render/MaterialDefs.js';

const _m = new Matrix4();
const _m2 = new Matrix4();
const _n = new Matrix3();
const _v = new Vector3();
const _p = new Vector3();
const _q = new Quaternion();
const _s = new Vector3();
const _c = new Color();
const _yAxis = new Vector3(0, 1, 0);
const _e = new Euler();

/** Shared prototype geometries (never mutated). */
const PROTO = { box: null, cyl: new Map() };

function protoBox() {
  if (!PROTO.box) PROTO.box = new BoxGeometry(1, 1, 1);
  return PROTO.box;
}

function protoCyl(segments, taper, open) {
  const key = `${segments}|${taper.toFixed(3)}|${open ? 1 : 0}`;
  let g = PROTO.cyl.get(key);
  if (!g) {
    g = new CylinderGeometry(taper, 1, 1, segments, 1, open);
    PROTO.cyl.set(key, g);
  }
  return g;
}

/**
 * Convert an sRGB hex colour to linear rgb.
 * @param {number} hex 0xRRGGBB
 * @param {number[]} [out]
 * @returns {number[]} [r, g, b] linear
 */
export function linearRgb(hex, out = [0, 0, 0]) {
  _c.setHex(hex);
  out[0] = _c.r;
  out[1] = _c.g;
  out[2] = _c.b;
  return out;
}

/**
 * Accumulates transformed geometry per material.
 */
export class GeoBatch {
  constructor() {
    /** @type {Map<string, object>} */
    this.buckets = new Map();
    /** @type {Matrix4[]} */
    this.stack = [];
    this.parent = new Matrix4();
    this.triangles = 0;
  }

  /**
   * Push a parent transform; subsequent adds are placed relative to it.
   * @param {Matrix4} matrix
   */
  push(matrix) {
    this.stack.push(this.parent.clone());
    this.parent.multiply(matrix);
  }

  /**
   * Push a parent transform given as position + rotation about Y.
   * @param {number} x @param {number} y @param {number} z @param {number} [rotY]
   */
  pushAt(x, y, z, rotY = 0) {
    _q.setFromAxisAngle(_yAxis, rotY);
    _m2.compose(_p.set(x, y, z), _q, _s.set(1, 1, 1));
    this.push(_m2);
  }

  /** Restore the previous parent transform. */
  pop() {
    this.parent.copy(this.stack.pop());
  }

  _bucket(material, cast, region) {
    const key = `${material}|${cast ? 1 : 0}|${region || ''}`;
    let b = this.buckets.get(key);
    if (!b) {
      const def = MATERIAL_DEFS[material];
      if (!def) throw new Error(`GeoBatch: unknown material "${material}"`);
      b = {
        key,
        material,
        cast,
        region: region || '',
        uv: def.uv || [1, 1],
        textured: !!def.tex,
        colors: !!def.vertexColors,
        pos: [],
        nor: [],
        uvs: [],
        col: [],
        idx: [],
        count: 0
      };
      this.buckets.set(key, b);
    }
    return b;
  }

  /**
   * Append a geometry.
   * @param {string} material material name (MaterialDefs)
   * @param {BufferGeometry} geometry source (not modified)
   * @param {Matrix4|null} [matrix] local transform (combined with the pushed parent)
   * @param {{color?: number, uv?: string, cast?: boolean, region?: string, uvOffset?: number[]}} [opts]
   *        color: sRGB hex for vertex-coloured materials; uv: 'world' (box projection in metres,
   *        default) or 'keep' (use the geometry's own UVs, expected in metres)
   */
  add(material, geometry, matrix = null, opts = {}) {
    const b = this._bucket(material, opts.cast !== false, opts.region);
    _m.copy(this.parent);
    if (matrix) _m.multiply(matrix);
    _n.getNormalMatrix(_m);
    const pos = geometry.attributes.position;
    const nor = geometry.attributes.normal;
    const uv = geometry.attributes.uv;
    const keepUv = opts.uv === 'keep' && uv;
    const base = b.count;
    const su = b.uv[0];
    const sv = b.uv[1];
    let cr = 1;
    let cg = 1;
    let cb = 1;
    if (b.colors && opts.color !== undefined) {
      _c.setHex(opts.color);
      cr = _c.r;
      cg = _c.g;
      cb = _c.b;
    }
    const uo = opts.uvOffset ? opts.uvOffset[0] : 0;
    const vo = opts.uvOffset ? opts.uvOffset[1] : 0;
    for (let i = 0; i < pos.count; i++) {
      _v.fromBufferAttribute(pos, i).applyMatrix4(_m);
      const x = _v.x;
      const y = _v.y;
      const z = _v.z;
      b.pos.push(x, y, z);
      _v.fromBufferAttribute(nor, i).applyMatrix3(_n).normalize();
      b.nor.push(_v.x, _v.y, _v.z);
      if (keepUv) {
        b.uvs.push(uv.getX(i) * su + uo, uv.getY(i) * sv + vo);
      } else {
        const ax = Math.abs(_v.x);
        const ay = Math.abs(_v.y);
        const az = Math.abs(_v.z);
        if (ay >= ax && ay >= az) b.uvs.push(x * su + uo, z * sv + vo);
        else if (ax >= az) b.uvs.push(z * su + uo, y * sv + vo);
        else b.uvs.push(x * su + uo, y * sv + vo);
      }
      if (b.colors) b.col.push(cr, cg, cb);
    }
    const index = geometry.index;
    // a mirrored transform flips the winding: swap two indices to keep faces outward
    const flip = _m.determinant() < 0;
    if (index) {
      for (let i = 0; i < index.count; i += 3) {
        const a = index.getX(i);
        const c1 = index.getX(i + 1);
        const c2 = index.getX(i + 2);
        if (flip) b.idx.push(base + a, base + c2, base + c1);
        else b.idx.push(base + a, base + c1, base + c2);
      }
      this.triangles += index.count / 3;
    } else {
      for (let i = 0; i < pos.count; i += 3) {
        if (flip) b.idx.push(base + i, base + i + 2, base + i + 1);
        else b.idx.push(base + i, base + i + 1, base + i + 2);
      }
      this.triangles += pos.count / 3;
    }
    b.count += pos.count;
  }

  /**
   * Append a box.
   * @param {string} material
   * @param {number} cx @param {number} cy @param {number} cz centre
   * @param {number} w @param {number} h @param {number} d size
   * @param {number} [rotY] rotation about Y
   * @param {object} [opts] see add(); opts.rotX / opts.rotZ tilt the box
   */
  box(material, cx, cy, cz, w, h, d, rotY = 0, opts) {
    if (opts && (opts.rotX || opts.rotZ)) {
      _q.setFromEuler(_e.set(opts.rotX || 0, rotY, opts.rotZ || 0, 'YXZ'));
    } else {
      _q.setFromAxisAngle(_yAxis, rotY);
    }
    _m2.compose(_p.set(cx, cy, cz), _q, _s.set(w, h, d));
    this.add(material, protoBox(), _m2, opts);
  }

  /**
   * Append a vertical cylinder (or cone frustum).
   * @param {string} material
   * @param {number} cx @param {number} cy @param {number} cz centre
   * @param {number} rBottom @param {number} rTop radii @param {number} h height
   * @param {number} [segments]
   * @param {object} [opts] see add(); opts.rotX / opts.rotZ / opts.rotY tilt, opts.open = no caps
   */
  cyl(material, cx, cy, cz, rBottom, rTop, h, segments = 10, opts) {
    const g = protoCyl(segments, rBottom > 0 ? rTop / rBottom : 1, !!(opts && opts.open));
    if (opts && (opts.rotX || opts.rotZ || opts.rotY)) {
      _q.setFromEuler(_e.set(opts.rotX || 0, opts.rotY || 0, opts.rotZ || 0, 'YXZ'));
    } else {
      _q.identity();
    }
    _m2.compose(_p.set(cx, cy, cz), _q, _s.set(rBottom, h, rBottom));
    this.add(material, g, _m2, opts);
  }

  /**
   * Append a flat quad from four corners (counter-clockwise seen from the front), with UVs in
   * metres measured along its edges: u along a->b, v along a->d.
   * @param {string} material
   * @param {number[]} a @param {number[]} b @param {number[]} c @param {number[]} d corner [x,y,z]
   * @param {object} [opts] see add(); uv defaults to 'keep' here
   */
  quad(material, a, b, c, d, opts = {}) {
    const g = new BufferGeometry();
    const ux = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const vy = Math.hypot(d[0] - a[0], d[1] - a[1], d[2] - a[2]);
    g.setAttribute('position', new BufferAttribute(new Float32Array([...a, ...b, ...c, ...d]), 3));
    const e1 = _v.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const e2 = _p.set(d[0] - a[0], d[1] - a[1], d[2] - a[2]);
    const n = e1.clone().cross(e2).normalize();
    g.setAttribute('normal', new BufferAttribute(new Float32Array([n.x, n.y, n.z, n.x, n.y, n.z, n.x, n.y, n.z, n.x, n.y, n.z]), 3));
    g.setAttribute('uv', new BufferAttribute(new Float32Array([0, 0, ux, 0, ux, vy, 0, vy]), 2));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    this.add(material, g, null, { uv: 'keep', ...opts });
    g.dispose();
  }

  /**
   * Create the merged geometries.
   * @returns {Array<{key:string, material:string, cast:boolean, region:string, geometry:BufferGeometry}>}
   */
  buildGeometries() {
    const out = [];
    for (const b of this.buckets.values()) {
      if (b.count === 0) continue;
      const g = new BufferGeometry();
      g.setAttribute('position', new BufferAttribute(new Float32Array(b.pos), 3));
      g.setAttribute('normal', new BufferAttribute(new Float32Array(b.nor), 3));
      g.setAttribute('uv', new BufferAttribute(new Float32Array(b.uvs), 2));
      if (b.colors) g.setAttribute('color', new BufferAttribute(new Float32Array(b.col), 3));
      g.setAttribute('bake', new BufferAttribute(new Uint8Array(b.count * 4).fill(255), 4, true));
      g.setIndex(new BufferAttribute(b.count > 65535 ? new Uint32Array(b.idx) : new Uint16Array(b.idx), 1));
      g.computeBoundingSphere();
      g.computeBoundingBox();
      out.push({ key: b.key, material: b.material, cast: b.cast, region: b.region, geometry: g });
    }
    return out;
  }

  /**
   * Create meshes and add them to a scene.
   * @param {import('three').Object3D} parent
   * @param {import('../render/MaterialLibrary.js').MaterialLibrary} materials
   * @returns {Mesh[]}
   */
  build(parent, materials) {
    const meshes = [];
    for (const item of this.buildGeometries()) {
      const mesh = new Mesh(item.geometry, materials.get(item.material));
      mesh.name = `Static:${item.key}`;
      mesh.castShadow = item.cast;
      mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      mesh.userData.bakeKey = item.key;
      parent.add(mesh);
      meshes.push(mesh);
    }
    this.buckets.clear();
    return meshes;
  }
}
