import { clamp } from '../core/Noise.js';
/** Pull the striped rope down with the mouse, let go, and the bell answers. */
export class BellTask {
  constructor({ tasks, bus, interiors, petals }) { this.tasks = tasks; this.bus = bus; this.interiors = interiors; this.petals = petals; this.active = false; this.pull = 0; this.vel = 0; this.swing = 0; this.sv = 0; this.rung = 0; this.best = 0; tasks.register('ringBell', { label: 'Ring the shrine bell', jp: '鈴を鳴らす', reset: () => { this.rung = 0; } }); }
  start() { this.active = true; this.pull = 0; this.vel = 0; this.best = 0; this.released = false; this.tasks.start('ringBell'); this.bus.emit('sfx', { id: 'rope', at: this.at(), vol: 0.6 }); }
  at() { const s = this.interiors.site('shrineHall'); return s ? s.world(0, 2.9, -0.75, {}) : { x: 0, y: 0, z: 0 }; }
  /** @param {{dy:number,down:boolean}} m mouse travel in pixels and whether the rope is still held */
  drag(dt, m) { if (!this.active) return; if (m.down) { const g = clamp(this.pull + m.dy * 0.0022, 0, 1); this.vel = (g - this.pull) / dt; this.pull = g; this.best = Math.max(this.best, g); } else this.release(); }
  release() { if (!this.active) return; this.active = false; const p = this.pull; if (p > 0.32) { this.sv += 1.6 + 3.4 * p; this.rung++; this.bus.emit('sfx', { id: 'shrine_bell', at: this.at(), vol: 0.55 + 0.45 * p }); this.petals.burst(0.9 + 0.5 * p); this.bus.emit('gust', 0.8 + p * 0.5); this.tasks.complete('ringBell', { pull: +p.toFixed(2) }); } else this.bus.emit('sfx', { id: 'rope', at: this.at(), vol: 0.3 }); this.vel = -p * 9; this.bus.emit('bell:release', p); }
  cancel() { this.active = false; }
  update(dt) {
    if (!this.active) { this.vel += (-this.pull * 160 - this.vel * 9) * dt; this.pull += this.vel * dt; } this.sv += (-this.swing * 30 - this.sv * 0.85) * dt; this.swing += this.sv * dt; const it = this.interiors.item('shrine.rope'); if (!it) return; const r = it.parts.rope, b = it.parts.main; if (r) { r.position.y = -clamp(this.pull, -0.15, 1) * 0.24; r.scale.y = 1 + clamp(this.pull, 0, 1) * 0.05; r.rotation.x = this.swing * 0.16; r.rotation.z = Math.sin(this.swing * 3) * 0.03; } if (b) { b.position.y = -clamp(this.pull, 0, 1) * 0.02; b.rotation.x = clamp(this.swing, -0.6, 0.6) * 0.55; }
  }
  snapshot() { return { active: this.active, pull: this.pull, swing: this.swing, rung: this.rung }; }
}
