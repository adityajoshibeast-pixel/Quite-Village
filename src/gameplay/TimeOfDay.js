import { Config } from '../core/Config.js';
const PHASES = [['morning', 0], ['noon', 10.5], ['afternoon', 13.5], ['golden', 16.5], ['dusk', 18]];
/** The day clock: 07:00 to 18:30 in four real hours at scale 1, independent of how fast the car moves. */
export class TimeOfDay {
  constructor(bus) { this.bus = bus; this.hours = Config.time.start; this.scale = Config.time.scale; this.paused = false; this.noTiming = false; this.ended = false; this.phase = this.getPhase(); this.lastHour = Math.floor(this.hours); }
  get rate() { return (Config.time.end - Config.time.start) / Config.time.dayRealSeconds * this.scale; }
  update(dt) { if (this.paused) return; const h = Math.min(Config.time.end, this.hours + dt * this.rate); if (this.noTiming && h > 18.2) return; this._move(h, true); }
  /** Jump to an hour. Crossing events still fire at most once each. */
  setHours(h) { this._move(Math.max(5, Math.min(20, h)), false); this.ended = this.hours >= Config.time.end; }
  _move(h, live) { this.hours = h; const k = Math.floor(h); if (k !== this.lastHour) { this.lastHour = k; this.bus.emit('time:hour', k); } const p = this.getPhase(); if (p !== this.phase) { this.phase = p; this.bus.emit('time:phase', p); } if (live && !this.ended && h >= Config.time.end) { this.ended = true; this.bus.emit('time:end'); } }
  pause() { this.paused = true; } resume() { this.paused = false; }
  getPhase() { let p = 'morning'; for (const [n, a] of PHASES) if (this.hours >= a) p = n; return p; }
  label() { const h = Math.floor(this.hours), m = Math.floor((this.hours - h) * 60 / 5) * 5; return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`; }
  reset() { this.hours = Config.time.start; this.ended = false; this.paused = false; this.phase = this.getPhase(); this.lastHour = Math.floor(this.hours); }
}
export const PHASE_LABEL = { morning: ['朝', 'Morning'], noon: ['昼', 'Midday'], afternoon: ['午後', 'Afternoon'], golden: ['夕映え', 'Golden hour'], dusk: ['黄昏', 'Dusk'] };
