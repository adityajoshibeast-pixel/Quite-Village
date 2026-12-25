import { Config, PRESETS } from './Config.js';
const A = Config.adaptive;
// Order of sacrifice; recovery walks the same list backwards.
export const LADDER = [{ id: 'dof', dof: false }, { id: 'ao', ao: 'off' }, { id: 'shadow', shadow: 0.5 }, { id: 'res90', res: 0.9 }, { id: 'res80', res: 0.8 }, { id: 'res70', res: 0.7 }, { id: 'foliage', foliage: 0.5 }];
/** Applies presets and trades detail for frame time. `tick` takes measured frame milliseconds, so it can be fed by tests. */
export class QualityManager {
  constructor(onApply) { this.onApply = onApply; this.name = 'high'; this.level = 0; this.auto = false; this.slow = 0; this.fast = 0; this.sinceDown = 1e9; this.sinceUp = 1e9; this.avg = 1000 / 60; this.buf = new Float32Array(45); this.bi = 0; this.bn = 0; this.sum = 0; this.log = []; this.time = 0; }
  /** @param {'low'|'medium'|'high'|'auto'} name @param {string} [guess] preset used while adaptive */
  apply(name, guess = 'medium') { this.auto = name === 'auto'; this.name = this.auto ? guess : name; this.level = 0; this.resetTimers(); this.sinceDown = this.sinceUp = 1e9; this.push(); return this.effective(); }
  resetTimers() { this.slow = this.fast = 0; this.bn = this.bi = 0; this.sum = 0; }
  /** Preset with the active ladder steps folded in. */
  effective() { const p = { ...PRESETS[this.name], resScale: 1 }; for (let i = 0; i < this.level; i++) { const s = LADDER[i]; if (s.dof === false) p.dof = false; if (s.ao) p.ao = s.ao; if (s.shadow) p.shadow = Math.max(512, p.shadow * s.shadow); if (s.res) p.resScale = s.res; if (s.foliage) { p.grass *= s.foliage; p.petals = Math.round(p.petals * s.foliage); p.trees *= 0.8; } } return p; }
  push() { this.onApply?.(this.effective(), this); }
  /** Feed one frame. Returns 'down', 'up' or null. */
  tick(ms) {
    if (!(ms > 0) || ms > 1000) return null; const dt = ms / 1000; this.time += dt; this.sinceDown += dt; this.sinceUp += dt; const n = this.buf.length; if (this.bn === n) this.sum -= this.buf[this.bi]; else this.bn++; this.buf[this.bi] = ms; this.sum += ms; this.bi = (this.bi + 1) % n; this.avg = this.sum / this.bn; if (!this.auto || this.bn < 10) return null; const budget = 1000 / A.target;
    if (this.avg > budget * 1.06) { this.slow += dt; this.fast = 0; } else if (this.avg < budget * 0.70) { this.fast += dt; this.slow = 0; } else this.slow = this.fast = 0;
    if (this.slow >= A.downAfter && this.level < LADDER.length && this.sinceUp >= A.lockout) { this.level++; this.sinceDown = 0; this.slow = 0; this.bn = this.bi = 0; this.sum = 0; this.log.push({ t: this.time, dir: 'down', step: LADDER[this.level - 1].id }); this.push(); return 'down'; }
    if (this.fast >= A.upAfter && this.level > 0 && this.sinceDown >= A.lockout) { this.level--; this.sinceUp = 0; this.fast = 0; this.log.push({ t: this.time, dir: 'up', step: LADDER[this.level].id }); this.push(); return 'up'; } return null;
  }
  getState() { return { preset: this.name, auto: this.auto, level: this.level, steps: LADDER.slice(0, this.level).map(s => s.id), avgMs: this.avg, slow: this.slow, fast: this.fast, sinceDown: this.sinceDown, sinceUp: this.sinceUp, log: this.log.slice(-40) }; }
  /** Conservative first guess from the reported GPU. */
  static guess(renderer) { try { const gl = renderer.getContext(), e = gl.getExtension('WEBGL_debug_renderer_info'), n = String(e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)).toLowerCase(); this.gpu = n; if (/swiftshader|llvmpipe|software|basic render/.test(n)) return 'low'; if (/adreno|mali|powervr|apple gpu|videocore/.test(n) && matchMedia('(pointer: coarse)').matches) return 'low'; if (/intel|uhd|iris|vega|radeon graphics/.test(n)) return 'medium'; return 'high'; } catch { return 'medium'; } }
}
