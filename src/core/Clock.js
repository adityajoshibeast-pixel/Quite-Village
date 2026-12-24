/**
 * Clock.js — fixed-step simulation clock with a variable render rate.
 * The game clock (simTime) is the only time source gameplay may use.
 */
export class Clock {
  /**
   * @param {number} [fixedDt] simulation step in seconds
   * @param {number} [maxSubSteps] cap on steps per rendered frame (spiral-of-death guard)
   */
  constructor(fixedDt = 1 / 60, maxSubSteps = 5) {
    this.fixedDt = fixedDt;
    this.maxSubSteps = maxSubSteps;
    this.accumulator = 0;
    /** Interpolation factor between the last two fixed states (0..1). */
    this.alpha = 0;
    /** Total simulated seconds. */
    this.simTime = 0;
    /** Number of fixed steps taken so far. */
    this.stepCount = 0;
  }

  /**
   * Feed wall-clock frame time and get the number of fixed steps to run.
   * @param {number} frameSeconds seconds since the previous frame
   * @returns {number} steps to simulate this frame
   */
  advance(frameSeconds) {
    this.accumulator += Math.min(Math.max(frameSeconds, 0), 0.25);
    let steps = 0;
    while (this.accumulator >= this.fixedDt && steps < this.maxSubSteps) {
      this.accumulator -= this.fixedDt;
      steps++;
    }
    if (steps === this.maxSubSteps) this.accumulator = 0;
    this.alpha = this.accumulator / this.fixedDt;
    return steps;
  }

  /**
   * Record one simulated step (called by Game for real and for manual stepping).
   * @param {number} dt step length in seconds
   */
  tick(dt) {
    this.simTime += dt;
    this.stepCount++;
  }

  /** Drop any accumulated time (after pauses, tab switches, manual stepping). */
  reset() {
    this.accumulator = 0;
    this.alpha = 0;
  }
}
