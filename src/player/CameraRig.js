import { Config } from '../core/Config.js';
import { clamp } from '../core/Noise.js';
const TAU = Math.PI * 2; const wrap = (a) => a - Math.round(a / TAU) * TAU; const DEG = Math.PI / 180;
/**
 * Owns the only gameplay camera. A source (walker, car, activity, photo, ending) supplies a global pose each frame; the
 * rig adds glide transitions, assisted looks, head bob and shake, then writes local render coordinates.
 */
export class CameraRig {
  constructor(camera, { input, settings, origin }) { this.camera = camera; this.input = input; this.settings = settings; this.origin = origin; this.pose = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, fov: 75 }; this.from = null; this.glideT = 1; this.glideD = 1; this.m = { x: 0, y: 0 }; this.assistT = null; this.shakeA = 0; this.shakeT = 0; this.shakeD = 1; this.phase = 0; this.bobK = 0; this.smooth = { x: 0, y: 0 }; this.dir = { x: 0, y: 0, z: -1 }; camera.rotation.order = 'YXZ'; }
  get reduced() { return this.settings.reducedMotion; }
  /** Mouse travel in radians, scaled by sensitivity, inverted and optionally smoothed. */
  takeLook(dt) { const s = this.settings, m = this.input.takeMouse(this.m), k = Config.player.sens * s.sensitivity; let x = m.x * k, y = m.y * k * (s.invertY ? -1 : 1); if (s.smoothing) { const a = 1 - Math.exp(-Math.max(dt, 1 / 240) * 24); this.smooth.x += x; this.smooth.y += y; x = this.smooth.x * a; y = this.smooth.y * a; this.smooth.x -= x; this.smooth.y -= y; } this.look = { x, y, raw: Math.abs(m.x) + Math.abs(m.y) }; return this.look; }
  /** Raw look on the walker with pitch clamped to 85 degrees. */
  lookWalk(player, dt) { const l = this.takeLook(dt); player.yaw = wrap(player.yaw - l.x); const lim = Config.player.pitchMax * DEG; player.pitch = clamp(player.pitch - l.y, -lim, lim); if (this.assistT) { this.assistT.moved += l.raw; if (this.assistT.moved > 45) this.cancelAssist(); } }
  /** Ease the walker's view towards a global point. Any real mouse movement cancels it. */
  assist(point, time = 0.7, done) { this.assistT = { p: point, t: 0, time: this.reduced ? 0.01 : time, moved: 0, done }; } cancelAssist() { const a = this.assistT; this.assistT = null; a?.done?.(false); }
  stepAssist(player, dt) { const a = this.assistT; if (!a) return; a.t += dt; const p = player.pos, dx = a.p.x - p.x, dz = a.p.z - p.z, dy = a.p.y - (player.eyeY + player.eye); const yaw = Math.atan2(-dx, -dz), pitch = Math.atan2(dy, Math.hypot(dx, dz)); const k = Math.min(1, dt / Math.max(dt, a.time - a.t + dt) * 1.6); player.yaw = wrap(player.yaw + wrap(yaw - player.yaw) * k); player.pitch += (pitch - player.pitch) * k; if (a.t >= a.time) { this.assistT = null; a.done?.(true); } }
  /** Blend from the present picture to whatever the source shows next. */
  glide(time) { this.from = { ...this.pose }; this.glideT = 0; this.glideD = this.reduced ? 0.12 : time; }
  get gliding() { return this.glideT < 1; }
  /** Fixed-step part: transition and tremor clocks follow simulated time. */
  tick(h) { if (this.glideT < 1) this.glideT = Math.min(1, this.glideT + h / this.glideD); if (this.shakeA > 0) { this.shakeT += h / this.shakeD; if (this.shakeT >= 1) { this.shakeA = 0; this.shakeT = 0; } } }
  /** Small decaying tremor for a train passing close by. Reduced Motion removes it. */
  shake(amplitude, duration) { if (this.reduced) return; if (amplitude > this.shakeA * (1 - this.shakeT)) { this.shakeA = amplitude; this.shakeT = 0; this.shakeD = duration; } }
  /** Walking source pose. */
  walkPose(player, alpha, dt, out) { const q = player.sample(alpha, this._q || (this._q = {})); const h = this.settings.headMovement * 2 * (this.reduced ? 0 : 1); const sp = player.speed || 0, moving = player.grounded && sp > 0.15 ? 1 : 0; this.bobK += (moving - this.bobK) * Math.min(1, dt * 7); this.phase += dt * Config.player.bobHz * TAU * Math.min(1.5, Math.max(0.55, sp / Config.player.walk)); const b = Config.player.bobAmp * h * this.bobK; out.x = q.x + Math.cos(player.yaw) * Math.cos(this.phase * 0.5) * b * 0.45; out.z = q.z - Math.sin(player.yaw) * Math.cos(this.phase * 0.5) * b * 0.45; out.y = q.y + player.eye + Math.sin(this.phase) * b - (player.crouch || 0); out.yaw = player.yaw; out.pitch = player.pitch; out.roll = 0; out.fov = this.settings.fov; return out; }
  /** Commit a source pose for this frame. */
  apply(src) {
    const P = this.pose; let k = 1; if (this.glideT < 1 && this.from) { k = this.glideT * this.glideT * (3 - 2 * this.glideT); } const F = this.from; for (const c of ['x', 'y', 'z', 'roll', 'fov']) P[c] = k < 1 ? F[c] + (src[c] - F[c]) * k : src[c]; P.yaw = k < 1 ? F.yaw + wrap(src.yaw - F.yaw) * k : src.yaw; P.pitch = k < 1 ? F.pitch + (src.pitch - F.pitch) * k : src.pitch;
    let sx = 0, sy = 0; if (this.shakeA > 0) { { const a = this.shakeA * (1 - this.shakeT) ** 2, t = this.shakeT * this.shakeD; sx = a * Math.sin(t * 61) * Math.sin(t * 23); sy = a * Math.sin(t * 53 + 1.3); } }
    const c = this.camera; c.position.set(P.x - this.origin.x, P.y + sy, P.z - this.origin.z); c.rotation.set(P.pitch + sx * 0.25, P.yaw, P.roll); const fov = clamp(P.fov, 4, 110); if (c.fov !== fov) { c.fov = fov; c.updateProjectionMatrix(); } c.updateMatrixWorld(); const cp = Math.cos(P.pitch); this.dir.x = -Math.sin(P.yaw) * cp; this.dir.y = Math.sin(P.pitch); this.dir.z = -Math.cos(P.yaw) * cp;
  }
  snapshot() { return { ...this.pose, dir: { ...this.dir }, gliding: this.gliding, shake: this.shakeA }; }
}
