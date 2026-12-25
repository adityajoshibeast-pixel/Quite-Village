import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { Geo } from '../world/Kit.js';
// Finger bends in radians for each pose: [mcp, pip, dip] for index..pinky, then the thumb [base, middle, tip, sideways].
export const POSES = {
  rim: { f: [[1.02, 1.18, 0.62], [1.05, 1.22, 0.62], [1.05, 1.22, 0.60], [1.02, 1.16, 0.58]], t: [0.30, 0.42, 0.42, 0.62] },
  open: { f: [[0.22, 0.34, 0.20], [0.20, 0.34, 0.20], [0.24, 0.38, 0.22], [0.30, 0.42, 0.24]], t: [0.12, 0.16, 0.14, 0.10] },
  knob: { f: [[0.70, 0.86, 0.40], [0.74, 0.92, 0.42], [0.82, 0.98, 0.44], [0.90, 1.02, 0.46]], t: [0.30, 0.34, 0.30, 0.42] },
  handle: { f: [[1.10, 1.30, 0.70], [1.12, 1.34, 0.70], [1.12, 1.34, 0.70], [1.08, 1.30, 0.66]], t: [0.36, 0.50, 0.46, 0.80] },
  pinch: { f: [[0.86, 0.80, 0.42], [0.92, 0.86, 0.44], [1.06, 1.12, 0.55], [1.12, 1.18, 0.58]], t: [0.26, 0.40, 0.44, 0.72] },
  flat: { f: [[0.30, 0.18, 0.10], [0.30, 0.18, 0.10], [0.32, 0.20, 0.10], [0.34, 0.22, 0.12]], t: [0.10, 0.10, 0.10, 0.46] },
};
const NAMES = ['index', 'middle', 'ring', 'pinky'];
/** A skinned hand with blendable poses. side +1 is the right hand, -1 the mirrored left hand. */
export class Hand {
  /** @param {object} src loaded glTF, or null for the simple procedural fallback */
  constructor(src, lib, side, car = false, cab = '') {
    this.side = side; this.node = new THREE.Group(); this.node.name = side > 0 ? 'handR' : 'handL'; this.inner = new THREE.Group(); this.inner.scale.x = side; this.node.add(this.inner); this.bones = {}; this.palm = new THREE.Object3D(); this.palm.position.set(0, 0.083, -0.0265); this.palm.name = 'palm'; this.node.add(this.palm); const mat = Hand.material(lib, car, cab);
    if (src) { const o = cloneSkinned(src.scene); o.traverse((n) => { if (n.isBone) this.bones[n.name] = n; if (n.isSkinnedMesh) { n.material = mat; n.castShadow = true; n.receiveShadow = true; n.frustumCulled = false; n.name = this.node.name + ':skin'; this.mesh = n; } }); this.inner.add(o); }
    else { const g = new Geo({ cap: 1024 }); g.mat('plain', 0xd9a883, { r: 0.9 }); g.sphere(0, 0.05, -0.004, 0.045, 14, { sy: 1.1 }); g.torus(0, 0.083, -0.0265, 0.024, 0.011, 16, 8, { arc: 4.6, a0: -0.6 }); this.mesh = new THREE.Mesh(g.build(), lib.get('surface')); this.inner.add(this.mesh); }
    this.now = structuredClone(POSES.open); this.pose('open', 1);
  }
  static material(lib, car, cab = '') { const key = (car ? 'skinCar' : 'skin') + cab; let m = lib.mats.get(key); if (m) return m; const o = { key: car ? 'skinCar' : 'skin', fLightEnd: '#include <lights_fragment_end>\n#if NUM_DIR_LIGHTS > 0\n{ float sss = saturate((dot(geometryNormal, directLight.direction) + 0.45) / 1.45) - saturate(dot(geometryNormal, directLight.direction)); reflectedLight.directDiffuse += directLight.color * material.diffuseColor * vec3(0.42, 0.12, 0.07) * sss; }\n#endif\nreflectedLight.indirectDiffuse *= vec3(1.26, 0.97, 0.82);' }; m = lib.patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.56 }), car ? lib.inCar(o, cab) : o); m.name = key; lib.mats.set(key, m); return m; }
  /** Move towards a named pose; k = 1 snaps. */
  pose(name, k = 1, squeeze = 0) { const p = POSES[name] || POSES.open, q = this.now; for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) q.f[i][j] += (p.f[i][j] + squeeze * 0.08 - q.f[i][j]) * k; for (let j = 0; j < 4; j++) q.t[j] += (p.t[j] - q.t[j]) * k; for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) { const b = this.bones[NAMES[i] + (j + 1)]; if (b) b.rotation.set(-q.f[i][j], 0, j ? 0 : (i - 1.4) * -0.03 * (1 - Math.min(1, q.f[i][0]))); } const a = this.bones.thumb1, b = this.bones.thumb2, c = this.bones.thumb3; if (a) { a.rotation.set(-0.35 * q.t[3], -0.95 * q.t[3], -q.t[0] * 0.9, 'ZYX'); b.rotation.set(-q.t[1] * 0.45, 0, -q.t[1] * 0.85); c.rotation.set(-q.t[2] * 0.45, 0, -q.t[2] * 0.85); } }
  setVisible(v) { this.node.visible = v; }
}
/** Knitted sleeve segment between two points; built along +Y with its origin at the start. */
export function sleeve(lib, len, r0, r1, cuff, color = 0x3f5a6b, mat = 'surface') { const g = new Geo({ cap: 1024 }); g.mat('weave', color, { r: 1.15, scale: 0.5 }); const prof = []; const n = 9; for (let i = 0; i <= n; i++) { const t = i / n; prof.push([r0 + (r1 - r0) * t + 0.0022 * Math.sin(i * 2.4) + 0.003 * Math.sin(Math.PI * t), len * t]); } if (cuff) { prof.splice(prof.length - 1, 1, [r1 + 0.002, len * 0.90], [r1 + 0.0045, len * 0.905], [r1 + 0.0045, len], [r1 - 0.003, len + 0.002], [r1 - 0.006, len - 0.02]); } g.lathe(prof, 18); const m = new THREE.Mesh(g.build(), lib.get(mat)); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.name = 'sleeve'; return m; }
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
/** Analytic two-bone solve. Writes the elbow into `elbow`, returns the unreachable remainder in metres. */
export function solveTwoBone(shoulder, wrist, upper, fore, pole, elbow) { _a.subVectors(wrist, shoulder); const D = _a.length(), max = (upper + fore) * 0.999, d = Math.min(max, Math.max(Math.abs(upper - fore) + 1e-3, D)); _a.divideScalar(D || 1); const x = (upper * upper - fore * fore + d * d) / (2 * d), h = Math.sqrt(Math.max(0, upper * upper - x * x)); _b.copy(pole).addScaledVector(_a, -pole.dot(_a)); if (_b.lengthSq() < 1e-8) _b.set(0, -1, 0); _b.normalize(); elbow.copy(shoulder).addScaledVector(_a, x).addScaledVector(_b, h); return Math.max(0, D - max); }
/** Orient a +Y segment from a to b. */
export function aimSegment(o, a, b) { o.position.copy(a); _c.subVectors(b, a); const l = _c.length() || 1; _c.divideScalar(l); o.quaternion.setFromUnitVectors(Y, _c); return l; }
void _d;
