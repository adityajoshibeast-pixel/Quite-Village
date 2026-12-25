import { Config } from './Config.js';
/** Fixed-step game clock. Rendering may run at any rate; simulation always advances in 1/60 s steps. */
export class Clock {
  constructor() { this.h = 1 / Config.physics.hz; this.acc = 0; this.time = 0; this.steps = 0; this.paused = false; this.alpha = 0; }
  /** Convert wall-clock delta into a number of fixed steps. */
  advance(realDt) { if (this.paused) return 0; this.acc += Math.min(realDt, this.h * Config.physics.maxSub); let n = 0; while (this.acc >= this.h - 1e-9 && n < Config.physics.maxSub) { this.acc -= this.h; n++; } this.alpha = this.acc / this.h; return n; }
  tick(dt = this.h) { this.time += dt; this.steps++; }
  pause() { this.paused = true; } resume() { this.paused = false; this.acc = 0; }
}
