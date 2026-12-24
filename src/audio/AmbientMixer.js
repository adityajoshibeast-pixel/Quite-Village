/**
 * AmbientMixer.js — cross-fades the looping ambience layers and the music by time of day and
 * by place, and rings the shrine's wind chime now and then. Levels are smoothed with dt, so
 * they are valid (and testable) even while audio is locked; the looping voices themselves are
 * started lazily once the AudioManager is unlocked.
 */
import { Config } from '../core/Config.js';
import { clamp, lerp, makeRng, smoothstep } from '../core/Rng.js';

const LAYERS = ['wind', 'birds', 'cicada', 'crickets', 'river', 'sea', 'village', 'music'];
const SOUND_IDS = ['amb_wind', 'amb_birds', 'amb_cicada', 'amb_crickets', 'amb_river', 'amb_sea', 'amb_village', 'music_pad'];
const WIND = 0;
const BIRDS = 1;
const CICADA = 2;
const CRICKETS = 3;
const RIVER = 4;
const SEA = 5;
const VILLAGE = 6;
const MUSIC = 7;

/** Time constant (s) of every level change. */
const SMOOTH_TAU = 1.5;
/** Level of everything except the music when fully indoors. */
const INDOOR_LEVEL = 0.35;
/** Music level during normal play, and its factor while the player is busy with a task. */
const MUSIC_BASE = 0.5;
const MUSIC_FOCUS = 0.25;
/** A loop starts above this level and is stopped after staying below it for IDLE_STOP_SEC. */
const AUDIBLE = 0.004;
const IDLE_STOP_SEC = 3;
/** Pause (s) before asking the manager again for a loop it could not start. */
const RETRY_SEC = 2;
/** Smallest level change that is sent to a voice. */
const LEVEL_STEP = 0.005;
/** Wind chime: audible radius around the shrine (m) and the range of its random interval (s). */
const CHIME_RADIUS = 30;
const CHIME_MIN_SEC = 6;
const CHIME_MAX_SEC = 18;

const DEFAULT_ENV = Object.freeze({
  hours: 12,
  riverDistance: Infinity,
  seaDistance: Infinity,
  shrineDistance: Infinity,
  streetDistance: Infinity,
  indoors: 0,
  focus: 0,
  ending: 0
});

/**
 * @param {*} v candidate @param {number} fallback
 * @returns {number} v when it is a number (Infinity allowed), else the fallback
 */
function num(v, fallback) {
  return typeof v === 'number' && !Number.isNaN(v) ? v : fallback;
}

/**
 * Distance falloff of a place-bound layer.
 * @param {number} d distance in metres (Infinity allowed)
 * @param {number} near full level within this distance @param {number} far silent beyond this
 * @returns {number} 0..1
 */
function proximity(d, near, far) {
  if (d <= near) return 1;
  if (!(d < far)) return 0;
  const t = (far - d) / (far - near);
  return t * t;
}

/**
 * The ambience and music mixer.
 */
export class AmbientMixer {
  /** @param {import('./AudioManager.js').AudioManager} audio */
  constructor(audio) {
    this._audio = audio;
    this._rng = makeRng((Config.world.seed ^ 0x0a3b1e7) >>> 0);
    const n = LAYERS.length;
    this._targets = new Float64Array(n);
    this._levels = new Float64Array(n);
    this._applied = new Float64Array(n);
    this._idle = new Float64Array(n);
    this._retry = new Float64Array(n);
    /** Looping voice of each layer (null while it is not playing). */
    this._voices = new Array(n).fill(null);
    this._enabled = true;
    this._windSwell = 0.5;
    this._windSwellTarget = 0.5;
    this._windTimer = 0;
    this._chimeTimer = CHIME_MIN_SEC;
    this._loopOptions = { loop: true, volume: 0 };
    this._chimeOptions = { volume: 1 };
  }

  /** Reset levels and timers. Nothing is audible before the first update() after the unlock. */
  init() {
    this._stopVoices(0.1);
    this._targets.fill(0);
    this._levels.fill(0);
    this._applied.fill(0);
    this._idle.fill(0);
    this._retry.fill(0);
    this._windSwell = 0.5;
    this._windSwellTarget = this._rng();
    this._windTimer = 3 + 5 * this._rng();
    this._chimeTimer = CHIME_MIN_SEC + (CHIME_MAX_SEC - CHIME_MIN_SEC) * this._rng();
  }

  /**
   * Advance the mix.
   * @param {number} dt seconds
   * @param {{hours?:number, riverDistance?:number, seaDistance?:number, shrineDistance?:number,
   *   streetDistance?:number, indoors?:number, focus?:number, ending?:number}} [env]
   *   hours 7..18.5; distances in metres (Infinity allowed); indoors, focus and ending are 0..1
   */
  update(dt, env) {
    const e = env || DEFAULT_ENV;
    const step = dt > 0 ? dt : 0;
    this._computeTargets(e, step);
    const k = 1 - Math.exp(-step / SMOOTH_TAU);
    const levels = this._levels;
    const targets = this._targets;
    for (let i = 0; i < levels.length; i++) levels[i] += (targets[i] - levels[i]) * k;
    this._updateChime(e, step);
    this._syncVoices(step);
  }

  /**
   * Target level of every layer for the given surroundings.
   * @param {object} e environment (see update) @param {number} dt seconds
   */
  _computeTargets(e, dt) {
    const t = this._targets;
    if (!this._enabled) {
      t.fill(0);
      return;
    }
    const h = num(e.hours, DEFAULT_ENV.hours);
    const indoors = clamp(num(e.indoors, 0), 0, 1);
    const focus = clamp(num(e.focus, 0), 0, 1);
    const ending = clamp(num(e.ending, 0), 0, 1);
    const outdoor = 1 - (1 - INDOOR_LEVEL) * indoors;

    // the wind never stops, it only swells slowly and at random
    this._windTimer -= dt;
    if (this._windTimer <= 0) {
      this._windTimer = 4 + 6 * this._rng();
      this._windSwellTarget = this._rng();
    }
    this._windSwell += (this._windSwellTarget - this._windSwell) * (1 - Math.exp(-dt / 3));
    t[WIND] = (0.5 + 0.3 * this._windSwell) * outdoor;

    // time of day: birds in the morning, insects in the afternoon, crickets into dusk
    t[BIRDS] = (0.16 + 0.84 * (1 - smoothstep(9.5, 11.5, h))) * (1 - 0.6 * smoothstep(16.5, 18.5, h)) * outdoor;
    t[CICADA] = smoothstep(11.5, 12.5, h) * (1 - smoothstep(16, 17, h)) * outdoor;
    t[CRICKETS] = smoothstep(16.75, 18.25, h) * outdoor;

    // place: river, coast and the main street
    t[RIVER] = proximity(num(e.riverDistance, Infinity), 12, 45) * outdoor;
    t[SEA] = proximity(num(e.seaDistance, Infinity), 15, 60) * outdoor;
    t[VILLAGE] = proximity(num(e.streetDistance, Infinity), 8, 40) * (1 - 0.4 * smoothstep(17, 18.5, h)) * outdoor;

    // music: low by default, ducked while the player concentrates, swelling for the ending
    t[MUSIC] = lerp(MUSIC_BASE * (1 - (1 - MUSIC_FOCUS) * focus), 1, ending);
  }

  /**
   * Ring the wind chime at random intervals while the player is near the shrine.
   * @param {object} e environment (see update) @param {number} dt seconds
   */
  _updateChime(e, dt) {
    if (!this._enabled || !this._audio) return;
    const d = num(e.shrineDistance, Infinity);
    if (!(d < CHIME_RADIUS)) return;
    this._chimeTimer -= dt;
    if (this._chimeTimer > 0) return;
    this._chimeTimer = CHIME_MIN_SEC + (CHIME_MAX_SEC - CHIME_MIN_SEC) * this._rng();
    const indoors = clamp(num(e.indoors, 0), 0, 1);
    this._chimeOptions.volume = (0.35 + 0.65 * (1 - Math.max(0, d) / CHIME_RADIUS)) * (1 - (1 - INDOOR_LEVEL) * indoors);
    this._audio.play('wind_chime', this._chimeOptions);
  }

  /**
   * Start, adjust and stop the looping voices so they follow the smoothed levels.
   * @param {number} dt seconds
   */
  _syncVoices(dt) {
    const audio = this._audio;
    if (!audio || !audio.unlocked) return;
    const voices = this._voices;
    for (let i = 0; i < voices.length; i++) {
      const level = this._levels[i];
      let voice = voices[i];
      if (voice && !voice.playing) {
        voice = null; // stopped from outside (for example AudioManager.stopAll)
        voices[i] = null;
      }
      if (!voice) {
        if (level < AUDIBLE || this._targets[i] <= 0) continue;
        this._retry[i] -= dt;
        if (this._retry[i] > 0) continue;
        voice = audio.play(SOUND_IDS[i], this._loopOptions);
        if (!voice) {
          this._retry[i] = RETRY_SEC;
          continue;
        }
        voices[i] = voice;
        this._applied[i] = 0;
        this._idle[i] = 0;
      }
      if (Math.abs(level - this._applied[i]) >= LEVEL_STEP) {
        voice.setVolume(level, 0.15);
        this._applied[i] = level;
      }
      if (level < AUDIBLE) {
        this._idle[i] += dt;
        if (this._idle[i] >= IDLE_STOP_SEC) {
          voice.stop(0.3);
          voices[i] = null;
        }
      } else {
        this._idle[i] = 0;
      }
    }
  }

  /**
   * Current smoothed level (0..1) of every layer.
   * @param {object} [target] object to fill (a new one by default)
   * @returns {{wind:number, birds:number, cicada:number, crickets:number, river:number, sea:number, village:number, music:number}}
   */
  getLevels(target = {}) {
    for (let i = 0; i < LAYERS.length; i++) target[LAYERS[i]] = this._levels[i];
    return target;
  }

  /**
   * Switch the whole mix on or off (levels fade with the usual smoothing; no chimes while off).
   * @param {boolean} on
   */
  setEnabled(on) {
    this._enabled = !!on;
  }

  /**
   * Stop all looping voices of the mixer.
   * @param {number} fadeSec fade-out length in seconds
   */
  _stopVoices(fadeSec) {
    for (let i = 0; i < this._voices.length; i++) {
      if (this._voices[i]) this._voices[i].stop(fadeSec);
      this._voices[i] = null;
    }
  }

  /** Stop the mixer's voices and drop the reference to the AudioManager. */
  dispose() {
    this._stopVoices(0.1);
    this._audio = null;
  }
}
