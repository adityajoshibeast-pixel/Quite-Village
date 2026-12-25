import * as THREE from 'three';
import { ITEM } from '../world/sites/items.js';
import { Geo } from '../world/Kit.js';
import { Hand, sleeve, aimSegment } from '../vehicle/Hand.js';
import { BLOCK } from '../world/Colliders.js';
/** Builds one live object from the shared item library as a group of named meshes. */
export function itemMesh(lib, name, arg) { const P = ITEM[name](arg), n = new THREE.Group(); n.name = 'item:' + name; n.userData.parts = {}; for (const k in P) { const m = new THREE.Mesh(P[k].build(), lib.get(k === 'paper' ? 'paper' : k === 'glass' ? 'glass' : 'held')); m.castShadow = k !== 'glass'; m.receiveShadow = k !== 'glass'; if (k === 'glass') m.renderOrder = 21; m.name = name + ':' + k; n.add(m); n.userData.parts[k] = m; } return n; }
export const CUP_TIERS = { best: { band: 0xc9a040, body: 0x8fb0a4 }, good: { band: 0x35507a, body: 0xf6f1e6 }, fair: { band: 0x8a5a3c, body: 0xe9dfcc } };
/** Filled cup: tinted body band by tier, coffee surface and a crema ring. */
export function filledCup(lib, tier = 'good') { const n = itemMesh(lib, 'cup'), T = CUP_TIERS[tier] || CUP_TIERS.good; const g = new Geo({ cap: 512 }); g.mat('walltile', T.band, { r: 0.7, scale: 9 }); g.lathe([[0.0396, 0.040], [0.0416, 0.052]], 28); g.mat('plain', 0x24120a, { r: 0.16 }); g.cyl(0, 0.0545, 0, 0.0385, 0.0385, 0.0008, 28, { caps: 'top' }); g.mat('plain', 0xb07b45, { r: 0.6 }); g.torus(0, 0, 0, 0.0001, 0.00005, 3, 3); g.push().translate(0, 0.0557, 0).rotX(Math.PI / 2); g.torus(0, 0, 0, 0.0372, 0.0012, 30, 5); g.pop(); const m = new THREE.Mesh(g.build(), lib.get('held')); m.name = 'cup:coffee'; n.add(m); n.userData.tier = tier; return n; }
const RIGHT = 1, LEFT = -1; const mt = new THREE.Matrix4(), X = new THREE.Vector3(), Yv = new THREE.Vector3(), Zv = new THREE.Vector3(), t1 = new THREE.Vector3(), t2 = new THREE.Vector3();
/** Orient a hand by where its fingers point and which way the palm faces. */
export function orientHand(hand, fingers, palm) { Yv.copy(fingers).normalize(); Zv.copy(palm).multiplyScalar(-1); Zv.addScaledVector(Yv, -Zv.dot(Yv)).normalize(); X.crossVectors(Yv, Zv); mt.makeBasis(X, Yv, Zv); hand.node.quaternion.setFromRotationMatrix(mt); }
const LAYOUT = {
  cup: { p: [0.155, -0.185, -0.40], hands: [[RIGHT, [0.076, 0.030, 0.012], [-0.35, 0.16, -0.95], [-0.95, 0.05, 0.20], 'pinch']] },
  parcel: { p: [0.0, -0.335, -0.46], s: 1, hands: [[LEFT, [-0.168, 0.085, 0.03], [0.30, -0.28, -0.91], [0.95, 0.02, 0.28], 'flat'], [RIGHT, [0.168, 0.085, 0.03], [-0.30, -0.28, -0.91], [-0.95, 0.02, 0.28], 'flat']] },
  broom: { p: [0.10, -0.86, -0.60], r: [0.36, 0.0, -0.30], hands: [[RIGHT, [0, 1.10, 0], [-0.55, 0.42, -0.72], [-0.62, -0.05, 0.78], 'handle'], [LEFT, [0, 0.82, 0], [0.62, 0.30, -0.72], [0.50, -0.05, 0.86], 'handle']] },
};
/** First-person props. The group rides on the camera with a little lag; it draws in when a wall is close. */
export class HeldItems {
  constructor({ camera, lib, handModel, colliders }) { this.lib = lib; this.colliders = colliders; this.group = new THREE.Group(); this.group.name = 'held'; camera.add(this.group); this.item = null; this.kind = null; this.hands = [LEFT, RIGHT].map(s => { const h = new Hand(handModel, lib, s), a = sleeve(lib, 0.30, 0.052, 0.033, true); this.group.add(h.node, a); h.node.visible = a.visible = false; return { s, h, a }; }); this.sway = { x: 0, y: 0 }; this.t = 0; this.raise = 0; this.pull = 0; this.tilt = 0; this.sweep = 0; this.extra = { x: 0, y: 0, z: 0 }; }
  /** Show an object in hand. Pass null to put it away. */
  hold(kind, node) { if (this.item) { this.item.removeFromParent(); } this.kind = kind; this.item = node || null; for (const q of this.hands) q.h.node.visible = q.a.visible = false; if (!kind) return; const L = LAYOUT[kind]; if (node) { node.position.set(0, 0, 0); node.rotation.set(0, 0, 0); node.traverse(o => { o.frustumCulled = false; }); this.root = this.root || new THREE.Group(); this.root.position.set(...L.p); this.root.rotation.set(...(L.r || [0, 0, 0])); this.root.add(node); this.group.add(this.root); } this.raise = 0; for (const [s, , , , pose] of L.hands) { const q = this.hands[s < 0 ? 0 : 1]; q.h.node.visible = q.a.visible = true; q.h.pose(pose, 1); } }
  get active() { return !!this.kind; }
  /** Fixed-step part of the raise animation. */
  tick(h) { if (this.kind) this.raise = Math.min(1, this.raise + h / 0.35); }
  update(dt, look, player, eye, dir, o = {}) {
    if (!this.kind) return; const k = 1 - Math.exp(-dt * 7), L = LAYOUT[this.kind]; this.sway.x += ((look?.x || 0) * 1.6 - this.sway.x) * k; this.sway.y += ((look?.y || 0) * 1.6 - this.sway.y) * k; this.t += dt * Math.min(1.4, player.speed || 0) * 5.2; const b = o.reduced ? 0 : 1, e = 1 - (1 - this.raise) ** 3; let near = 1; if (eye) { const hit = this.colliders.raycast(eye, dir, 0.72, BLOCK.SIGHT); near = hit ? Math.max(0.30, (hit.dist - 0.12) / 0.6) : 1; } this.pull += (Math.min(1, near) - this.pull) * (1 - Math.exp(-dt * 14)); const p = this.root.position; p.set(L.p[0] + this.sway.x * 0.5 * b + Math.sin(this.t) * 0.004 * b + this.extra.x, L.p[1] - (1 - e) * 0.35 + this.sway.y * 0.35 * b + Math.abs(Math.sin(this.t)) * -0.006 * b - (1 - this.pull) * 0.16 + this.extra.y, L.p[2] * (0.45 + 0.55 * this.pull) + this.extra.z); const r = L.r || [0, 0, 0]; this.root.rotation.set(r[0] + this.sway.y * 0.4 * b + this.tilt, r[1] + this.sway.x * 0.5 * b, r[2] + this.sweep + Math.sin(this.t * 0.5) * 0.008 * b); if (this.kind === 'cup') this.root.rotation.x += -(player.pitch || 0) * 0.85; // a full cup stays level
    this.root.updateMatrix(); for (const [s, at, f, pl] of L.hands) { const q = this.hands[s < 0 ? 0 : 1]; t1.set(...f).applyQuaternion(this.root.quaternion); t2.set(...pl).applyQuaternion(this.root.quaternion); orientHand(q.h, t1, t2); const n = q.h.node; t1.set(...at).applyMatrix4(this.root.matrix); n.position.copy(q.h.palm.position).applyQuaternion(n.quaternion).multiplyScalar(-1).add(t1); t1.set(0, -1, 0).applyQuaternion(n.quaternion); t2.copy(n.position).addScaledVector(t1, 0.012); const el = t1.set(s * 0.26, -0.42, 0.02).lerp(t2, 0.12); aimSegment(q.a, el, t2); q.a.scale.y = el.distanceTo(t2) / 0.30; }
  }
  setVisible(v) { this.group.visible = v; }
  snapshot() { return { kind: this.kind, visible: this.group.visible }; }
}
