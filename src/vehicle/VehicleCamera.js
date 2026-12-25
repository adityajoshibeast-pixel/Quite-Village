import { Config } from '../core/Config.js';
import { CAR } from './CarModel.js';
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
import { BLOCK } from '../world/Colliders.js';
import { clamp } from '../core/Noise.js';
const C = Config.cameras;
/** Four seated and outside views. Switching never touches the vehicle; it only chooses where the picture is taken from. */
export class VehicleCamera {
  constructor({ colliders }) { this.colliders = colliders; this.car = CAR; this.rush = 0; this.mode = 'eye'; this.lookYaw = 0; this.lookPitch = 0; this.glance = 0; this.dist = C.chaseDist; this.want = C.chaseDist; this.yawLag = null; this.pose = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, fov: C.eyeFov }; this.out = {}; }
  set(mode) { if (C.order.includes(mode)) { this.mode = mode; this.recenter(true); this.yawLag = null; } return this.mode; }
  cycle() { return this.set(C.order[(C.order.indexOf(this.mode) + 1) % C.order.length]); }
  get inside() { return this.mode === 'eye' || this.mode === 'dash'; }
  recenter(now) { this.recentering = !now; if (now) this.lookYaw = this.lookPitch = 0; }
  look(dx, dy) { if (dx || dy) this.recentering = false; this.lookYaw = clamp(this.lookYaw - dx, this.mode === 'chase' ? -3.1 : -2.45, this.mode === 'chase' ? 3.1 : 2.45); this.lookPitch = clamp(this.lookPitch - dy, -0.95, 0.75); }
  /** Fixed-step smoothing so a glance or a recentre takes the same time at any frame rate. */
  tick(dt, v, glance) { if (this.recentering) { const k = Math.exp(-dt * 9); this.lookYaw *= k; this.lookPitch *= k; if (Math.abs(this.lookYaw) + Math.abs(this.lookPitch) < 0.004) this.recenter(true); } this.glance += ((glance ? 1 : 0) - this.glance) * (1 - Math.exp(-dt * 11)); if (this.yawLag === null) this.yawLag = v.h; let d = v.h - this.yawLag; d -= Math.round(d / 6.283185) * 6.283185; this.yawLag += d * (1 - Math.exp(-dt * 3.4)); this.dist += (this.want - this.dist) * (this.want < this.dist ? 1 : 1 - Math.exp(-dt * 2.5)); this.rush += ((v.C.power && !this.still ? smooth(16, 90, Math.abs(v.v)) : 0) - this.rush) * (1 - Math.exp(-dt * 2)); }
  /** @param {object} q interpolated vehicle pose {x,y,z,h,pitch,roll} */
  update(dt, v, q, o = {}) {
    const P = this.pose, s = Math.sin(q.h), c = Math.cos(q.h); void dt; const g = this.glance * this.glance * (3 - 2 * this.glance); const W = (x, y, z) => { const cp = Math.cos(q.pitch), sp = Math.sin(q.pitch), Y = y * cp - z * sp, Z = y * sp + z * cp, X = x * Math.cos(q.roll) + Y * Math.sin(q.roll); P.x = q.x + X * c + Z * s; P.y = q.y + Y - x * Math.sin(q.roll); P.z = q.z - X * s + Z * c; };
    const lv = o.level ?? 0.75; // share of road pitch removed so the horizon stays calm
    if (this.mode === 'eye' || this.mode === 'dash') { const d = this.mode === 'dash'; const e = d ? this.car.dash : this.car.eye; const yaw = this.lookYaw * (1 - g) + 2.62 * g, back = Math.max(0, (Math.abs(yaw) - 0.9) / 1.6); W(e[0] - 0.17 * g - 0.10 * back * Math.sign(yaw), e[1] + 0.03 * g + (o.bob || 0), e[2] + 0.02 * g - 0.06 * back); P.yaw = q.h + yaw; const base = d ? -0.62 : this.car.pitch ?? -0.165; P.pitch = base * (1 - g) - 0.12 * g + this.lookPitch * (1 - g) + q.pitch * Math.cos(yaw) * (d ? 1 : 1 - lv * 0.35); P.roll = -q.roll * (d ? 1 : 0.45) * Math.cos(yaw); P.fov = d ? C.dashFov : C.eyeFov + g * 6 + this.rush * 13; if (this.car.blind && g > 0.5) { /* an engine where the rear window would be: a camera in the tail shows what is behind */ W(0, ...this.car.tail); P.yaw = q.h + Math.PI; P.pitch = -0.10 - q.pitch * 0.8; P.roll = 0; P.fov = C.bumperFov; } }
    else if (this.mode === 'bumper') { W(0, ...this.car.nose); P.yaw = q.h + (g > 0.5 ? Math.PI : this.lookYaw * 0.8); if (g > 0.5) W(0, ...this.car.tail); P.pitch = -0.03 + this.lookPitch + q.pitch * (g > 0.5 ? -1 : 1) * 0.8; P.roll = -q.roll * 0.4; P.fov = C.bumperFov + this.rush * 13; }
    else { if (this.yawLag === null) this.yawLag = q.h; const yaw = this.yawLag + this.lookYaw + (g > 0.5 ? Math.PI : 0), far = C.chaseDist * (this.car.chase || 1) + this.rush * 1.1, top = this.car.over || 1.28, up = C.chaseHeight * (this.car.chaseUp || 1) + clamp(-this.lookPitch, -0.4, 0.9) * 2.4; const ox = q.x, oy = q.y + top, oz = q.z; const wx = Math.sin(yaw), wz = Math.cos(yaw); const D = Math.hypot(far, up - top), dy = (up - top) / D, hk = far / D; const m = v.body.mask; v.body.mask = 0; const hit = this.colliders.raycast({ x: ox, y: oy, z: oz }, { x: wx * hk, y: dy, z: wz * hk }, D + 0.35, BLOCK.CAR | BLOCK.SIGHT); v.body.mask = m; const want = hit ? Math.max(1.4, hit.dist - 0.35) : D; this.want = want; if (want < this.dist) this.dist = want; P.x = ox + wx * hk * this.dist; P.y = oy + dy * this.dist; P.z = oz + wz * hk * this.dist; const gr = this.colliders.groundHeightAt(P.x, P.z) + 0.42; if (P.y < gr) P.y = gr; P.yaw = yaw; P.pitch = -Math.atan2(P.y - (q.y + top - 0.28), Math.hypot(P.x - q.x, P.z - q.z)); P.roll = 0; P.fov = C.chaseFov + this.rush * 15; }
    return P;
  }
  snapshot() { return { mode: this.mode, lookYaw: this.lookYaw, lookPitch: this.lookPitch, glance: this.glance, pose: { ...this.pose } }; }
}
