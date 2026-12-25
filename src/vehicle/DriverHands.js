import * as THREE from 'three';
import { Config } from '../core/Config.js';
import { Hand, sleeve, solveTwoBone, aimSegment } from './Hand.js';
const H = Config.hands, TAU = Math.PI * 2;
const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), v4 = new THREE.Vector3(), m4 = new THREE.Matrix4(), q1 = new THREE.Quaternion();
const wrap = (a) => a - Math.round(a / TAU) * TAU;
/**
 * Two arms on the steering wheel. A planted hand owns a grip target that is a child of the rim, so rim, hand and road
 * wheel can never disagree. When the wheel carries a hand past its comfortable range the hand lifts, travels back and
 * grips again while the other one holds; both are never off the rim at once.
 */
export class DriverHands {
  constructor({ lib, parts, handModel }) {
    const CAR = this.car = parts.car, cab = parts.cab || ''; this.parts = parts; this.group = new THREE.Group(); this.group.name = 'driverHands'; parts.chassis.add(this.group); this.arms = [-1, 1].map((side, i) => { const hand = new Hand(handModel, lib, side, true, cab), upper = sleeve(lib, H.upper, 0.058, 0.047, false, undefined, 'cabinS' + cab), fore = sleeve(lib, H.fore - 0.018, 0.047, 0.033, true, undefined, 'cabinS' + cab); this.group.add(hand.node, upper, fore); for (const o of [hand.node, upper, fore]) o.traverse(q => { if (q.isMesh) q.castShadow = false; }); const grip = new THREE.Object3D(); grip.name = side < 0 ? 'gripL' : 'gripR'; parts.steering.add(grip); return { side, hand, upper, fore, grip, shoulder: new THREE.Vector3(CAR.wheel[0] + side * 0.185, ...CAR.shoulder), elbow: new THREE.Vector3(), angle: H.nominal[i], nominal: H.nominal[i], state: 'planted', t: 0, from: 0, to: 0, away: 0, reach: null, error: 0, slack: 0 }; }); this.wheel = 0; this.regrips = 0; this.releasedTime = 0; this.visible = true;
  }
  setVisible(v) { this.group.visible = v; this.visible = v; }
  /** Send one hand to a control for a moment (selector, handbrake, ignition), then back to the rim. */
  reachFor(side, target, pose = 'knob', time = 0.75) { const a = this.arms[side < 0 ? 0 : 1]; if (a.state !== 'planted') return false; a.state = 'reach'; a.t = 0; a.reach = { p: target.clone(), pose, time }; return true; }
  /** Pose of a hand on the rim at world-fixed rim angle th, lifted by `lift` metres, in chassis space. */
  rimPose(a, th, lift, pos, quat) {
    const col = this.parts.column, c = Math.cos(th), s = Math.sin(th), R = this.car.rim; const r = v1.set(c, s, 0).applyQuaternion(col.quaternion), n = v2.set(0, 0, 1).applyQuaternion(col.quaternion), t = v3.set(-s, c, 0).applyQuaternion(col.quaternion); const g = pos.copy(r).multiplyScalar(R).add(col.position);
    // turn the hand about the rim so that the wrist points back towards the elbow
    const f = v4.subVectors(g, a.elbow.lengthSq() ? a.elbow : a.shoulder).normalize(); let al = Math.atan2(f.dot(r), -f.dot(n)); al = Math.max(-0.15, Math.min(1.15, al + 0.18)); const ca = Math.cos(al), sa = Math.sin(al); const zx = r.x * ca + n.x * sa, zy = r.y * ca + n.y * sa, zz = r.z * ca + n.z * sa, yx = -n.x * ca + r.x * sa, yy = -n.y * ca + r.y * sa, yz = -n.z * ca + r.z * sa; m4.set(-t.x, yx, zx, 0, -t.y, yy, zy, 0, -t.z, yz, zz, 0, 0, 0, 0, 1); quat.setFromRotationMatrix(m4); pos.x += zx * lift; pos.y += zy * lift; pos.z += zz * lift; return pos;
  }
  update(dt, steerColumn) {
    const w = steerColumn, dw = w - this.wheel; this.wheel = w; const [A, B] = this.arms; let released = false; const rate = dt > 0 ? dw / dt : 0; this.rate = (this.rate || 0) + (rate - (this.rate || 0)) * Math.min(1, dt * 20); const spin = Math.abs(this.rate), dir = Math.sign(this.rate); this.calm = spin < 0.12 ? (this.calm || 0) + dt : 0; if (spin < 0.12 || dir !== this.turning) { this.turning = dir; this.run = 0; } this.run += Math.abs(dw); const long = this.run > H.small; // a small correction keeps both hands where they are, a real turn is fed from hand to hand
    for (const a of this.arms) { const o = a === A ? B : A; if (a.state === 'planted') { a.angle += dw; const off = wrap(a.angle - a.nominal); a.off = off; const lim = spin > H.fast && long ? H.early : H.range[1], lead = spin > 0.12 ? off * dir : Math.abs(off); const other = wrap(o.angle - o.nominal); const oLead = spin > 0.12 ? other * dir : Math.abs(other); if (o.state === 'planted' && lead > lim && lead >= oLead - 1e-6) { a.state = 'regrip'; a.t = 0; a.from = a.angle; a.goal = a.nominal - Math.sign(off) * H.regripTo; a.time = H.regripTime; this.regrips++; } else if (o.state === 'planted' && this.calm > H.settle && Math.abs(off) > 0.22 && Math.abs(off) >= Math.abs(other) - 1e-6) { a.state = 'regrip'; a.t = 0; a.from = a.angle; a.goal = a.nominal; a.time = 0.42; this.regrips++; } } /* the wheel is still: walk the hands back to nine and three */
      else if (a.state === 'regrip') { a.t += dt / a.time; const target = a.goal; const e = Math.min(1, a.t) ** 2 * (3 - 2 * Math.min(1, a.t)); a.angle = a.from + wrap(target - a.from) * e; if (a.t >= 1) { a.state = 'planted'; a.t = 0; a.angle = target; } released = true; }
      else if (a.state === 'reach') { a.t += dt / a.reach.time; released = true; if (a.t >= 1) { a.state = 'planted'; a.angle = a.nominal + wrap(a.angle - a.nominal); a.reach = null; } } }
    if (released) this.releasedTime += dt; for (const a of this.arms) this.place(a, dt);
  }
  place(a, dt) {
    const st = a.state, up = st === 'regrip' ? Math.sin(Math.PI * Math.min(1, a.t)) : 0; const pos = a.pos || (a.pos = new THREE.Vector3()), quat = a.quat || (a.quat = new THREE.Quaternion()); if (!a.elbow.lengthSq()) a.elbow.copy(a.shoulder).add(v1.set(a.side * 0.05, -0.2, -0.15)); this.rimPose(a, a.angle, up * H.lift, pos, quat); let pose = st === 'regrip' && a.t > 0.12 && a.t < 0.8 ? 'open' : 'rim'; if (st === 'reach') { const k = a.t < 0.5 ? smooth(a.t / 0.42) : smooth((1 - a.t) / 0.42); pos.lerp(a.reach.p, k); q1.setFromEuler(E.set(-0.95, a.side * -0.25, a.side * 0.35)); quat.slerp(q1, k); if (k > 0.35) pose = a.reach.pose; }
    a.hand.pose(pose, dt > 0 ? 1 - Math.exp(-dt * 22) : 1); // the palm anchor sits on the grip point; the wrist follows from the hand's own geometry
    a.hand.node.quaternion.copy(quat); a.hand.node.position.copy(a.hand.palm.position).applyQuaternion(quat).multiplyScalar(-1).add(pos); const wrist = v1.copy(a.hand.node.position).addScaledVector(v2.set(0, -1, 0).applyQuaternion(quat), 0.012); const wr = a.wrist || (a.wrist = new THREE.Vector3()); wr.copy(wrist); const pole = v3.set(a.side * 0.62, -0.75, 0.22); a.slack = solveTwoBone(a.shoulder, wr, H.upper, H.fore, pole, a.elbow); aimSegment(a.upper, a.shoulder, a.elbow); aimSegment(a.fore, a.elbow, wr); a.grip.position.set(Math.cos(a.angle - this.wheel) * this.car.rim, Math.sin(a.angle - this.wheel) * this.car.rim, 0);
  }
  /** Global-space palms and grips plus state, for the grip-error test. */
  snapshot(origin) { const W = (o) => { o.updateWorldMatrix(true, false); const e = o.matrixWorld.elements; return { x: e[12] + origin.x, y: e[13], z: e[14] + origin.z }; }; return { regrips: this.regrips, releasedTime: this.releasedTime, visible: this.visible, hands: this.arms.map(a => { const p = W(a.hand.palm), g = W(a.grip), bend = a.wrist ? Math.acos(Math.max(-1, Math.min(1, v1.subVectors(a.wrist, a.elbow).normalize().dot(v2.set(0, 1, 0).applyQuaternion(a.quat))))) : 0; return { side: a.side < 0 ? 'left' : 'right', state: a.state, rimAngle: a.angle, palm: p, grip: g, error: Math.hypot(p.x - g.x, p.y - g.y, p.z - g.z), stretch: a.slack, wristBend: bend }; }) }; }
}
const E = new THREE.Euler(); const smooth = (t) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
