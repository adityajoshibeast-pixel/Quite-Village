import { Config } from '../core/Config.js';
/**
 * Floating local origin. Simulation keeps global metre coordinates in JavaScript doubles; everything handed to
 * the GPU or to WebAudio is expressed relative to this origin. `rebase` notifies every subsystem in one call so
 * visual, audio and physics-derived transforms move together.
 */
export class Origin {
  constructor() { this.x = 0; this.z = 0; this.count = 0; this.listeners = new Set(); }
  onRebase(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  set(x, z) { const dx = x - this.x, dz = z - this.z; if (!dx && !dz) return; this.x = x; this.z = z; this.count++; for (const fn of this.listeners) fn(dx, dz); }
  maybe(x, z) { if (Math.abs(x - this.x) > Config.stream.rebase || Math.abs(z - this.z) > Config.stream.rebase) { const t = Config.stream.tile; this.set(Math.round(x / t) * t, Math.round(z / t) * t); return true; } return false; }
  toLocal(v, gx, gy, gz) { return v.set(gx - this.x, gy, gz - this.z); }
}
