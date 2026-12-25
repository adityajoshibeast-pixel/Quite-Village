import { entrance, landmark } from '../world/Layout.js';
/**
 * Offers the overlook when all tasks are done or the day runs out, and stages the sunset only when the player sits down.
 * States: none, invited, deferred, seated, title, done. It never takes the wheel: a moving car just postpones the card.
 */
export class EndingDirector {
  constructor(game) { this.g = game; this.state = 'none'; this.reason = null; this.pending = false; this.t = 0; this.pathK = 0; this.fade = 0; this.offs = [game.bus.on('tasks:all', () => this.begin('tasks')), game.bus.on('time:end', () => this.begin('time'))]; }
  /** Announce the overlook as a destination. */
  begin(reason = 'tasks') { if (this.state === 'seated' || this.state === 'title' || this.state === 'done') return false; this.reason = reason; const v = this.g.vehicle; if (this.g.mode === 'drive' && Math.abs(v.v) > 0.3) { this.pending = true; return false; } return this.invite(); }
  invite() { this.pending = false; if (this.state === 'invited') return false; this.state = 'invited'; const l = entrance('lookout'); this.g.map.setPin({ x: l.arrive.x, z: l.arrive.z, y: l.arrive.y, id: 'lookout', auto: true }); this.g.ui.invite(true, this.reason); this.g.bus.emit('ending:invited', this.reason); this.g.autosaveSoon(); return true; }
  /** Keep exploring; the invitation stays on the map and on the lodge bench. */
  defer() { if (this.state === 'invited') { this.state = 'deferred'; this.g.ui.invite(false); } }
  get open() { return this.state === 'invited' || this.state === 'deferred'; }
  /** Called when the player sits on the balcony bench. */
  seated() { if (!this.open) return false; this.state = 'seated'; this.t = 0; this.h0 = this.g.time.hours; this.g.ui.invite(false); this.g.time.pause(); this.g.world.train.forceTrigger(1); this.g.audio.playMusic?.('ending'); this.g.bus.emit('ending:start'); return true; }
  update(dt) {
    const g = this.g; if (this.pending && !(g.mode === 'drive' && Math.abs(g.vehicle.v) > 0.05)) this.invite(); const want = this.open || this.state === 'seated' ? 1 : 0; this.pathK += (want - this.pathK) * Math.min(1, dt * 0.6);
    if (this.state === 'seated') { this.t += dt; g.time.setHours(this.sunset(this.t)); if (this.t > 9 && this.t - dt <= 9) { if (!g.world.train.train) g.world.train.forceTrigger(-1); } if (this.t > 5) g.petals.gust = Math.max(g.petals.gust, 0.25); if (this.t > 24) this.fade = Math.min(1, this.fade + dt / 5); g.post.fade = this.fade; if (this.fade >= 1 && this.state === 'seated') { this.state = 'title'; g.ui.endingTitle(true); g.bus.emit('ending:title'); } }
    else if (this.state !== 'title' && this.fade > 0) { this.fade = Math.max(0, this.fade - dt / 2.5); g.post.fade = this.fade; }
  }
  /** Clock during the sunset: an early arrival runs through the day in the first nine seconds, then the gold takes its time. */
  sunset(t) { const S = (a) => { const k = Math.min(1, t / a); return k * k * (3 - 2 * k); }, h = this.h0, gold = 17.05, to = 18.12; if (h > to) return h + (Math.min(18.28, h) - h) * S(26); if (h > gold) return h + (to - h) * S(26); return h + (gold - h) * S(3 + 6 * Math.min(1, (gold - h) / 8)) + (to - gold) * S(26); }
  /** Skip the remaining cinematic and go straight to the title. */
  skip() { if (this.state === 'seated') { this.t = Math.max(this.t, 24); this.fade = Math.max(this.fade, 0.98); return true; } return false; }
  /** Wander on at dusk with the clock stopped. */
  continue() { if (this.state !== 'title') return false; this.state = 'done'; this.g.ui.endingTitle(false); this.g.time.setHours(18.25); this.g.time.pause(); this.g.stand(); this.g.audio.stopMusic?.(); this.g.bus.emit('ending:continue'); this.g.save(); return true; }
  restart() { this.g.ui.endingTitle(false); this.g.restartDay(); return true; }
  /** Lanterns along the last footpath, in local render space. */
  lamps(out, origin, path) { if (this.pathK < 0.02 || !path) return; for (const [i, p] of path.entries()) out.push({ id: 'path' + i, x: p.x - origin.x, y: p.y + 0.55, z: p.z - origin.z, color: 0xffa14a, intensity: 1.7 * this.pathK, distance: 5.5 }); }
  save() { return { state: this.state === 'seated' || this.state === 'title' ? 'deferred' : this.state, reason: this.reason }; }
  load(o) { const s = o?.state; this.state = ['none', 'invited', 'deferred', 'done'].includes(s) ? (s === 'invited' ? 'deferred' : s) : 'none'; this.reason = o?.reason || null; this.fade = 0; this.t = 0; this.pending = false; if (this.state === 'done') this.g.time.pause(); }
  reset() { this.state = 'none'; this.reason = null; this.pending = false; this.fade = 0; this.t = 0; this.g.post.fade = 0; }
  snapshot() { return { state: this.state, reason: this.reason, pending: this.pending, t: this.t, fade: this.fade, path: this.pathK }; }
  dispose() { for (const f of this.offs) f(); }
}
export const OVERLOOK = () => landmark('overlook');
