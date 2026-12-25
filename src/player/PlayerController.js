import { Config } from '../core/Config.js';
import { BLOCK } from '../world/Colliders.js';
import { LAKE_LEVEL, inLakeBox, behindDamXZ } from '../world/waterlines.js';
const FOOT = { asphalt: 'stone', concrete: 'stone', stone: 'stone', flagstone: 'stone', gravel: 'gravel', dirt: 'dirt', wood: 'wood', board: 'wood', grass: 'grass' };
/**
 * Grounded walker in global metres. `pos` is the feet position. Movement is swept in sub-steps no longer than a third of
 * the capsule radius, floors come from paving, stairs, terrain and walkable collider tops.
 */
export class PlayerController {
  constructor({ colliders, terrain, input, bus, settings }) {
    this.colliders = colliders; this.terrain = terrain; this.input = input; this.bus = bus; this.settings = settings; this.pos = { x: 0, y: 0, z: 0 }; this.prev = { x: 0, y: 0, z: 0 }; this.vel = { x: 0, z: 0 }; this.vy = 0; this.yaw = 0; this.pitch = 0; this.grounded = true; this.eye = Config.player.height; this.eyeY = null; this.enabled = true; this.odometer = 0; this.stride = 0; this.foot = 0; this.bob = 0; this.surface = 'stone'; this.contacts = 0; this.axis = { x: 0, y: 0 }; this.info = {}; this.speedK = 1; this.room = null; this.crouch = 0;
    this.bounds = { x0: -5200, x1: 5900, z0: -4850, z1: 4850 };
  }
  /** Place the walker on the floor under (x,z). */
  set(x, y, z, yaw = this.yaw, pitch = 0) { const P = this.pos; P.x = x; P.z = z; P.y = y === undefined || y === null ? this.colliders.groundHeightAt(x, z) : this.colliders.floorAt(x, z, y + 0.6, 0.02); this.yaw = yaw; this.pitch = pitch; this.vel.x = this.vel.z = this.vy = 0; this.grounded = true; Object.assign(this.prev, P); this.eyeY = P.y; }
  /** Depth of open water over the ground at a point. */
  waterDepth(x, z) { const g = this.terrain.height(x, z, this.info), I = this.info; let d = 0; if (I.riverD < 1.2) d = Math.max(d, I.water - g); if (g < 0 && x > 2500) d = Math.max(d, -g); if (g < LAKE_LEVEL && inLakeBox(x, z, x, z) && !behindDamXZ(x, z)) d = Math.max(d, LAKE_LEVEL - g); return d; }
  update(dt) {
    const C = Config.player, P = this.pos, V = this.vel; this.prev.x = P.x; this.prev.y = P.y; this.prev.z = P.z; const a = this.enabled ? this.input.getAxis(this.axis) : (this.axis.x = this.axis.y = 0, this.axis); const run = this.enabled && this.input.isDown('run'); const sp = (run ? C.run : C.walk) * this.speedK; const s = Math.sin(this.yaw), c = Math.cos(this.yaw); const wx = (a.x * c - a.y * s) * sp, wz = (-a.x * s - a.y * c) * sp;
    // constant-rate approach to the wanted velocity: acceleration under input, friction without
    const ex = wx - V.x, ez = wz - V.z, el = Math.hypot(ex, ez), rate = (Math.abs(a.x) + Math.abs(a.y) > 0.01 ? C.accel : C.friction) * dt; if (el <= rate) { V.x = wx; V.z = wz; } else { V.x += ex / el * rate; V.z += ez / el * rate; }
    const dist = Math.hypot(V.x, V.z) * dt; let moved = 0; this.contacts = 0; const n = Math.max(1, Math.ceil(dist / (C.radius / 3))); const h = dt / n; const x0 = P.x, z0 = P.z;
    for (let i = 0; i < n; i++) { const ox = P.x, oy = P.y, oz = P.z; if (dist > 1e-6) { P.x += V.x * h; P.z += V.z * h; if (!this.settle(ox, oy, oz)) { // slide along one axis when the direct step is refused
            const tx = P.x, tz = P.z; P.x = tx; P.z = oz; P.y = oy; if (!this.settle(ox, oy, oz)) { P.x = ox; P.z = tz; P.y = oy; if (!this.settle(ox, oy, oz)) { P.x = ox; P.y = oy; P.z = oz; } } } } else { this.contacts += this.colliders.resolveCapsule(P, C.radius, 1.7, BLOCK.WALK, C.step); this.fall(h); }
      moved += Math.hypot(P.x - ox, P.z - oz); }
    if (!Number.isFinite(P.x + P.y + P.z)) { P.x = x0; P.z = z0; P.y = this.colliders.groundHeightAt(x0, z0); }
    // measured velocity after collisions keeps footsteps and bob honest against a wall
    const real = Math.hypot(P.x - x0, P.z - z0); if (real < dist * 0.5) { V.x = (P.x - x0) / dt; V.z = (P.z - z0) / dt; } this.speed = real / dt; this.odometer += real; this.steps(real, run);
    // steps and kerbs are eased at eye level only
    if (this.eyeY === null) this.eyeY = P.y; const k = 1 - Math.exp(-dt * 14); this.eyeY += (P.y - this.eyeY) * k; if (Math.abs(P.y - this.eyeY) > 0.6) this.eyeY = P.y;
    return moved;
  }
  /** Resolve the pending horizontal move. Returns false when the ground ahead is a wall, a cliff, deep water or the edge of the district. */
  settle(ox, oy, oz) { const C = Config.player, P = this.pos, B = this.bounds; if (P.x < B.x0 || P.x > B.x1 || P.z < B.z0 || P.z > B.z1) return false; P.y = oy; this.contacts += this.colliders.resolveCapsule(P, C.radius, 1.7, BLOCK.WALK, C.step); const f = this.colliders.floorAt(P.x, P.z, oy + C.step + 0.02, 0.06), up = f - oy, run = Math.hypot(P.x - ox, P.z - oz); if (up > C.step + 0.02) return false; const onBox = this.colliders._floor, s = onBox ? null : this.terrain.surface(P.x, P.z); if (!onBox && !s && run > 1e-4 && up / run > C.maxSlope && up > 0.012) return false; if (!onBox && !s) { const d = this.waterDepth(P.x, P.z); if (d > C.wade && d > this.waterDepth(ox, oz) - 0.001) return false; } if (up >= -0.36 && this.grounded) { P.y = f; this.vy = 0; } else if (P.y > f + 0.001) { this.grounded = false; this.fall(1 / 60, f); } else { P.y = f; this.vy = 0; this.grounded = true; } this.surf = s; this.box = onBox; return true; }
  fall(dt, f) { const P = this.pos; if (f === undefined) f = this.colliders.floorAt(P.x, P.z, P.y + Config.player.step + 0.02, 0.06); if (P.y - f > 0.02 && !(this.grounded && P.y - f < 0.36)) { this.grounded = false; this.vy -= Config.player.gravity * dt; P.y += this.vy * dt; if (P.y <= f) { P.y = f; if (this.vy < -3) this.bus?.emit('sfx', { id: 'foot_dirt1', vol: 1 }); this.vy = 0; this.grounded = true; } } else { P.y = f; this.vy = 0; this.grounded = true; } }
  steps(d, run) { if (!this.grounded || d < 1e-5) { this.bob *= 0.9; return; } this.stride += d; const L = run ? 1.05 : 0.72; this.bob = Math.min(1, this.bob + 0.06); if (this.stride > L) { this.stride -= L; this.foot ^= 1; this.surface = this.surfaceId(); this.bus?.emit('foot', { surface: this.surface, run, foot: this.foot }); } }
  surfaceId() { if (this.room) return this.room === 'tatami' ? 'tatami' : this.room === 'tiled' || this.room === 'garage' ? 'stone' : 'wood'; const s = this.surf; if (s?.surf) { if (s.flag & 1) return 'wood'; return FOOT[s.surf] || 'dirt'; } if (this.box) return this.box.tag === 'wood' ? 'wood' : 'stone'; this.terrain.height(this.pos.x, this.pos.z, this.info); return this.info.river > 0.5 || (this.pos.x > 2500 && this.pos.y < 1.2) ? 'sand' : 'grass'; }
  /** Interpolated feet position for rendering between fixed steps. */
  sample(alpha, out) { const a = this.prev, b = this.pos; out.x = a.x + (b.x - a.x) * alpha; out.y = this.eyeY ?? b.y; out.z = a.z + (b.z - a.z) * alpha; return out; }
  getState() { const P = this.pos; return { x: P.x, y: P.y, z: P.z, yaw: this.yaw, pitch: this.pitch, speed: this.speed || 0, grounded: this.grounded, surface: this.surface, odometer: this.odometer, contacts: this.contacts, height: Config.player.height }; }
}
