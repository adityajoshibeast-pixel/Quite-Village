import { Config } from '../core/Config.js';
import { BLOCK } from '../world/Colliders.js';
/**
 * Centre-ray interaction. Targets are small spheres in global space; the nearest one in reach that no collider hides is
 * current. Hold progress and cancellation live here so every object behaves the same way.
 */
export class Interactor {
  constructor({ input, colliders, bus }) { this.input = input; this.colliders = colliders; this.bus = bus; this.targets = new Map(); this.cur = null; this.progress = 0; this.holding = false; this.enabled = true; this.armed = true; this.reach = Config.interact.reach; this._d = { x: 0, y: 0, z: 0 }; }
  /**
   * @param {object} t {id, object3D|pos, r, label:{jp,en}|fn, holdTime:seconds|fn, canInteract(), onInteract(), onHoldProgress(k), onHoldCancel(), ignore, context}
   * `pos` may be a point or a function returning one (global metres). `ignore` is a collider tag that belongs to the object itself.
   */
  register(t) { if (!t.id) throw new Error('interactable needs an id'); this.targets.set(t.id, { r: 0.35, holdTime: 0, ...t }); return () => this.unregister(t.id); }
  unregister(id) { this.targets.delete(id); if (this.cur?.id === id) this.clear(); }
  unregisterPrefix(p) { for (const k of [...this.targets.keys()]) if (k.startsWith(p)) this.unregister(k); }
  current() { return this.cur; }
  clear() { if (this.holding) this.cancelHold(); this.cur = null; }
  position(t) { if (typeof t.pos === 'function') return t.pos(); if (t.pos) return t.pos; const o = t.object3D; o.updateWorldMatrix(true, false); const e = o.matrixWorld.elements; return { x: e[12] + this.origin.x, y: e[13], z: e[14] + this.origin.z }; }
  labelOf(t) { return typeof t.label === 'function' ? t.label() : t.label; }
  /** Pick the target under the centre ray. eye and dir are global. */
  pick(eye, dir) {
    let best = null, bt = 1e9; for (const t of this.targets.values()) { const p = this.position(t); if (!p) continue; const dx = p.x - eye.x, dy = p.y - eye.y, dz = p.z - eye.z, d2 = dx * dx + dy * dy + dz * dz, R = this.reach + (t.far || 0); if (d2 > R * R) continue; const a = dx * dir.x + dy * dir.y + dz * dir.z; if (a <= 0.02) continue; const m = Math.sqrt(Math.max(0, d2 - a * a)), rr = t.r; if (m > rr) continue; const score = a + m * 1.4; if (score >= bt) continue; if (t.canInteract && !t.canInteract()) continue; const s = Math.max(0.05, a - Math.sqrt(rr * rr - m * m) * 0.5); /* nearest visible part of the sphere along the ray, else its centre */ if (!this.visible(eye, eye.x + dir.x * s, eye.y + dir.y * s, eye.z + dir.z * s, t) && !this.visible(eye, p.x, p.y, p.z, t, rr * 0.6)) continue; best = t; bt = score; }
    return best;
  }
  visible(eye, x, y, z, t, slack = 0.12) { const D = this._d; D.x = x - eye.x; D.y = y - eye.y; D.z = z - eye.z; const L = Math.hypot(D.x, D.y, D.z); if (L < 0.05) return true; D.x /= L; D.y /= L; D.z /= L; const off = []; if (t.ignore) for (const c of this.colliders.items.values()) if (c.on && c.tag === t.ignore && Math.hypot(c.x - x, c.z - z) < 4) { c.on = false; off.push(c); } const h = this.colliders.raycast(eye, D, Math.max(0.05, L - slack), BLOCK.SIGHT); for (const c of off) c.on = true; return !h; }
  /** Called once per rendered frame (or simulated step) while the owning context is active. */
  update(eye, dir) { const t = this.enabled ? this.pick(eye, dir) : null; if (t !== this.cur) { if (this.holding) this.cancelHold(); this.cur = t; this.progress = 0; } return t; }
  /** Fixed-step input handling. */
  /** Seconds of holding this target asks for right now; 0 is a tap. */
  holdOf(t) { return typeof t.holdTime === 'function' ? t.holdTime() : t.holdTime; }
  step(dt) { const t = this.cur; if (!t || !this.enabled) { if (this.holding) this.cancelHold(); return; } const press = this.input.consumePressed('use'), H = this.holdOf(t); if (!H) { if (press) this.fire(t); return; } if (press) { this.holding = true; this.progress = 0; } if (this.holding) { if (!this.input.isDown('use')) { this.cancelHold(); return; } this.progress = Math.min(1, this.progress + dt / H); t.onHoldProgress?.(this.progress); if (this.progress >= 1) { this.holding = false; this.progress = 0; this.fire(t); } } }
  cancelHold() { const t = this.cur; this.holding = false; if (this.progress > 0) { this.progress = 0; t?.onHoldProgress?.(0); t?.onHoldCancel?.(); } }
  fire(t) { this.bus?.emit('interact', t.id); t.onInteract(); }
  list() { return [...this.targets.values()].map(t => { const p = this.position(t) || { x: NaN, y: NaN, z: NaN }; return { id: t.id, x: p.x, y: p.y, z: p.z, r: t.r, hold: this.holdOf(t), label: this.labelOf(t), enabled: !t.canInteract || !!t.canInteract() }; }); }
}
