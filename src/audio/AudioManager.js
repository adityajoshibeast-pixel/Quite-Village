/**
 * AudioManager.js — plays the procedurally synthesised sounds (Sfx.js) through Web Audio.
 * Graph: voice gain -> [HRTF panner] -> bus gain (music | ambience | sfx) -> master gain
 *        -> limiter -> output trim -> destination.
 * Sounds are synthesised in init() (no AudioContext needed); the context is created in
 * unlock(), which must be called from a user gesture. Everything degrades to a silent no-op
 * when Web Audio is missing or the context cannot start, and getState() reports it truthfully.
 */
import { Vector3 } from 'three';
import { Config } from '../core/Config.js';
import { makeRng } from '../core/Rng.js';
import { SOUND_DEFS, listSoundIds, renderSound } from './Sfx.js';

const MAX_VOICES = 28;
const VOICE_BUSES = ['music', 'ambience', 'sfx'];
/** Time constant (s) of bus volume changes. */
const BUS_RAMP = 0.05;
/** Master fades (s) around suspend / resume. */
const SUSPEND_FADE = 0.08;
const RESUME_FADE = 0.2;
/** How long unlock()/resume() wait for the context to start before giving up (ms). */
const START_TIMEOUT_MS = 1500;
/** Compensates the automatic make-up gain of the limiter, so overall loudness stays as mixed. */
const OUTPUT_TRIM = 0.75;
/** Fade-in time constant (s) of looping voices, whose first sample need not be zero. */
const LOOP_FADE_IN = 0.008;
const NO_OPTIONS = Object.freeze({});

/**
 * @param {number} ms
 * @returns {Promise<void>} resolves after a timer (only used to wait for audio fades)
 */
function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Yield to the event loop so rendering and input can run between two synthesis slices.
 * A message channel is used because timers are clamped (and throttled in hidden tabs).
 * @returns {Promise<void>} resolves in a later macrotask
 */
function nextMacrotask() {
  return new Promise((resolve) => {
    if (typeof MessageChannel === 'undefined') {
      setTimeout(resolve, 0);
      return;
    }
    const channel = new MessageChannel();
    channel.port1.onmessage = () => {
      channel.port1.close();
      resolve();
    };
    channel.port2.postMessage(0);
  });
}

/**
 * Freeze an AudioParam at its present value, discarding scheduled automation, so that a new
 * ramp can start from where the parameter is right now.
 * @param {AudioParam} param @param {number} now context time
 */
function holdParam(param, now) {
  const value = param.value;
  param.cancelScheduledValues(now);
  param.setValueAtTime(value, now);
}

/**
 * First finite candidate, clamped to 0..1.
 * @param {*} a preferred value @param {*} b alternative @param {number} fallback
 * @returns {number}
 */
function pickVolume(a, b, fallback) {
  const v = Number.isFinite(a) ? a : Number.isFinite(b) ? b : fallback;
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/**
 * @param {*} v candidate @param {number} fallback
 * @returns {number} v when it is a positive finite number, else the fallback
 */
function positive(v, fallback) {
  return Number.isFinite(v) && v > 0 ? v : fallback;
}

/**
 * Handle of one playing sound, returned by AudioManager.play().
 */
class Voice {
  /**
   * @param {AudioManager} manager owner
   * @param {string} id sound id
   * @param {AudioBufferSourceNode} source @param {GainNode} gain @param {PannerNode|null} panner
   * @param {number} baseGain default gain of the sound @param {number} volume volume factor
   * @param {boolean} loop
   */
  constructor(manager, id, source, gain, panner, baseGain, volume, loop) {
    this.id = id;
    /** True from play() until stop() is called or the sound has finished. */
    this.playing = true;
    this.loop = loop;
    this._manager = manager;
    this._source = source;
    this._gain = gain;
    this._panner = panner;
    this._baseGain = baseGain;
    this._volume = volume;
    this._order = 0;
    this._ended = false;
    this._stopping = false;
    this._stopTimer = 0;
    this._onEnded = () => {
      this._ended = true;
      this.playing = false;
    };
    source.addEventListener('ended', this._onEnded);
  }

  /**
   * Stop the sound with a short fade-out.
   * @param {number} [fadeSec] fade length in seconds
   */
  stop(fadeSec = 0.05) {
    if (!this.playing) return;
    this.playing = false;
    const ctx = this._manager._ctx;
    if (!ctx || !this._source) return;
    const fade = Number.isFinite(fadeSec) ? Math.max(0.005, fadeSec) : 0.05;
    const now = ctx.currentTime;
    try {
      holdParam(this._gain.gain, now);
      this._gain.gain.linearRampToValueAtTime(0, now + fade);
      this._source.stop(now + fade + 0.02);
    } catch {
      this._ended = true; // the node is already gone: update() frees the voice
    }
    this._stopping = true;
    this._stopTimer = fade + 0.5;
  }

  /**
   * Set the volume, relative to the sound's default gain.
   * @param {number} v volume factor (1 = default level)
   * @param {number} [rampSec] time to get (almost) there; 0 = immediately
   */
  setVolume(v, rampSec = 0.05) {
    const value = v > 0 ? v : 0;
    this._volume = value;
    const ctx = this._manager._ctx;
    if (!this.playing || !ctx || !this._gain) return;
    const now = ctx.currentTime;
    const param = this._gain.gain;
    holdParam(param, now);
    if (rampSec > 0) param.setTargetAtTime(this._baseGain * value, now, rampSec / 3);
    else param.setValueAtTime(this._baseGain * value, now);
  }

  /**
   * Set the playback rate (pitch and speed).
   * @param {number} r rate (1 = original)
   * @param {number} [rampSec] time to get (almost) there; 0 = immediately
   */
  setRate(r, rampSec = 0) {
    const ctx = this._manager._ctx;
    if (!this.playing || !ctx || !this._source || !Number.isFinite(r)) return;
    const rate = Math.min(8, Math.max(0.05, r));
    const now = ctx.currentTime;
    const param = this._source.playbackRate;
    holdParam(param, now);
    if (rampSec > 0) param.setTargetAtTime(rate, now, rampSec / 3);
    else param.setValueAtTime(rate, now);
  }

  /**
   * Move a spatial voice (no effect on voices started without a position).
   * @param {number} x @param {number} y @param {number} z world position in metres
   */
  setPosition(x, y, z) {
    const p = this._panner;
    if (!p || !Number.isFinite(x + y + z)) return;
    if (p.positionX) {
      p.positionX.value = x;
      p.positionY.value = y;
      p.positionZ.value = z;
    } else {
      p.setPosition(x, y, z);
    }
  }

  /** Disconnect and drop the audio nodes (called by the manager once the voice has ended). */
  _release() {
    const source = this._source;
    if (!source) return;
    source.removeEventListener('ended', this._onEnded);
    try {
      source.stop();
    } catch {
      // never started or already stopped
    }
    source.disconnect();
    this._gain.disconnect();
    if (this._panner) this._panner.disconnect();
    this._source = null;
    this._gain = null;
    this._panner = null;
    this._ended = true;
    this.playing = false;
  }
}

/**
 * Owns the AudioContext, the mixer buses and all playing voices.
 */
export class AudioManager {
  /**
   * @param {{bus?: import('../core/EventBus.js').EventBus, settings?: object}} [options]
   *   bus: receives `audio:play` ({ id }) and `audio:unlocked`; settings: object with numeric
   *   masterVolume, musicVolume, ambienceVolume, sfxVolume in 0..1 (read again at init)
   */
  constructor({ bus = null, settings = null } = {}) {
    this._bus = bus;
    this._settings = settings;
    this._volumes = { master: 0, music: 0, ambience: 0, sfx: 0 };
    this._readSettings();
    this._rng = makeRng((Config.world.seed ^ 0x51f15e) >>> 0);
    this._Context = globalThis.AudioContext || globalThis.webkitAudioContext || null;
    this._available = !!this._Context;
    /** @type {AudioContext|null} */
    this._ctx = null;
    this._master = null;
    this._limiter = null;
    this._output = null;
    this._hrtfWarm = null;
    this._busGains = { music: null, ambience: null, sfx: null };
    /** Synthesised samples waiting to become AudioBuffers. @type {Map<string, {sampleRate:number, channels:Float32Array[]}[]>} */
    this._rendered = new Map();
    /** @type {Map<string, AudioBuffer[]>} */
    this._buffers = new Map();
    this._meta = listSoundIds().map((id) => {
      const def = SOUND_DEFS[id];
      return { id, loaded: false, variations: def.variations, duration: 0, bus: def.bus, loop: def.loop };
    });
    /** @type {Map<string, number>} */
    this._lastVariation = new Map();
    /** @type {Voice[]} */
    this._voices = [];
    this._voiceCounter = 0;
    this._camera = null;
    this._pos = new Vector3();
    this._fwd = new Vector3();
    this._up = new Vector3();
    this._listenerState = new Float64Array(9).fill(NaN);
    this._unlocked = false;
    this._suspended = false;
    this._disposed = false;
    this._suspendToken = 0;
    this._initPromise = null;
    this._unlockPromise = null;
    this._onStateChange = () => {
      if (this._ctx && this._ctx.state === 'running') this._markUnlocked();
    };
  }

  /** Read the four volumes from the settings object (either naming), falling back to Config.audio. */
  _readSettings() {
    const s = this._settings || NO_OPTIONS;
    const d = Config.audio;
    this._volumes.master = pickVolume(s.masterVolume, s.volumeMaster, d.master);
    this._volumes.music = pickVolume(s.musicVolume, s.volumeMusic, d.music);
    this._volumes.ambience = pickVolume(s.ambienceVolume, s.volumeAmbience, d.ambience);
    this._volumes.sfx = pickVolume(s.sfxVolume, s.volumeSfx, d.sfx);
  }

  /**
   * Synthesise every sound, one per time slice so a loading screen stays responsive.
   * Needs no AudioContext; safe to call more than once (the same promise is returned).
   * @param {(fraction:number) => void} [onProgress] called with 0..1 after each sound
   * @returns {Promise<void>}
   */
  init(onProgress) {
    if (!this._initPromise) this._initPromise = this._synthesiseAll(onProgress);
    return this._initPromise;
  }

  /** @param {(fraction:number) => void} [onProgress] */
  async _synthesiseAll(onProgress) {
    this._readSettings();
    for (const name of VOICE_BUSES) this.setBusVolume(name, this._volumes[name]);
    this.setBusVolume('master', this._volumes.master);
    let total = 0;
    for (const meta of this._meta) total += meta.variations;
    let done = 0;
    for (const meta of this._meta) {
      if (this._disposed) return;
      try {
        const list = [];
        let duration = 0;
        for (let v = 0; v < meta.variations; v++) {
          const rendered = renderSound(meta.id, v, Config.world.seed);
          list.push(rendered);
          duration = Math.max(duration, rendered.channels[0].length / rendered.sampleRate);
        }
        this._rendered.set(meta.id, list);
        meta.duration = duration;
        meta.loaded = true;
        this._convert(meta.id);
      } catch {
        meta.loaded = false; // this sound stays silent; getState() shows it as not loaded
      }
      done += meta.variations;
      if (onProgress) onProgress(done / total);
      await nextMacrotask();
    }
  }

  /**
   * Create/resume the AudioContext, build the bus graph and turn the synthesised sounds into
   * AudioBuffers. Call from the first user gesture; idempotent.
   * @returns {Promise<boolean>} true once the context is running (audio is unlocked)
   */
  unlock() {
    if (this._disposed || !this._available) return Promise.resolve(false);
    if (this._unlocked) return Promise.resolve(true);
    if (!this._unlockPromise) {
      this._unlockPromise = this._startContext().finally(() => {
        this._unlockPromise = null;
      });
    }
    return this._unlockPromise;
  }

  /** @returns {Promise<boolean>} true when the context reached the running state */
  async _startContext() {
    if (!this._ctx) {
      try {
        this._ctx = new this._Context({ latencyHint: 'interactive' });
        this._buildGraph();
      } catch {
        this._dropContext();
        this._available = false;
        return false;
      }
    }
    const ctx = this._ctx;
    let started = null;
    try {
      started = ctx.resume();
    } catch {
      // resume() unsupported: the state check below decides
    }
    for (const meta of this._meta) this._convert(meta.id);
    if (ctx.state !== 'running') {
      await Promise.race([Promise.resolve(started).catch(() => {}), wait(START_TIMEOUT_MS)]);
    }
    if (this._disposed || this._ctx !== ctx || ctx.state !== 'running') return false;
    this._markUnlocked();
    return true;
  }

  /** Flag the manager as unlocked (once) and honour a suspend() requested while it was locked. */
  _markUnlocked() {
    if (this._unlocked || this._disposed) return;
    this._unlocked = true;
    if (this._bus) this._bus.emit('audio:unlocked');
    if (this._suspended) this._haltContext();
  }

  /** Master -> limiter -> trim -> destination, and the three voice buses into the master. */
  _buildGraph() {
    const ctx = this._ctx;
    ctx.addEventListener('statechange', this._onStateChange);
    this._master = ctx.createGain();
    this._master.gain.value = this._suspended ? 0 : this._volumes.master;
    this._limiter = ctx.createDynamicsCompressor();
    this._limiter.threshold.value = -9;
    this._limiter.knee.value = 9;
    this._limiter.ratio.value = 6;
    this._limiter.attack.value = 0.004;
    this._limiter.release.value = 0.25;
    this._output = ctx.createGain();
    this._output.gain.value = OUTPUT_TRIM;
    this._master.connect(this._limiter);
    this._limiter.connect(this._output);
    this._output.connect(ctx.destination);
    for (const name of VOICE_BUSES) {
      const node = ctx.createGain();
      node.gain.value = this._volumes[name];
      node.connect(this._master);
      this._busGains[name] = node;
    }
    // Chromium loads its HRTF database lazily and renders HRTF panners silent until it is
    // there: creating one panner now makes the first spatial sound audible
    this._hrtfWarm = ctx.createPanner();
    this._hrtfWarm.panningModel = 'HRTF';
  }

  /** Disconnect the graph and close the context (after a failed start, or on dispose). */
  _dropContext() {
    const ctx = this._ctx;
    if (!ctx) return;
    ctx.removeEventListener('statechange', this._onStateChange);
    const nodes = [this._busGains.music, this._busGains.ambience, this._busGains.sfx, this._master, this._limiter, this._output, this._hrtfWarm];
    for (const node of nodes) if (node) node.disconnect();
    try {
      const closing = ctx.close();
      if (closing && closing.catch) closing.catch(() => {});
    } catch {
      // already closed
    }
    this._ctx = null;
    this._master = null;
    this._limiter = null;
    this._output = null;
    this._hrtfWarm = null;
    this._busGains.music = null;
    this._busGains.ambience = null;
    this._busGains.sfx = null;
    this._buffers.clear();
  }

  /**
   * Turn the rendered samples of one sound into AudioBuffers and release the raw copy.
   * @param {string} id
   */
  _convert(id) {
    const list = this._rendered.get(id);
    if (!list || !this._ctx || this._buffers.has(id)) return;
    try {
      const buffers = [];
      for (const rendered of list) {
        const buffer = this._ctx.createBuffer(rendered.channels.length, rendered.channels[0].length, rendered.sampleRate);
        for (let c = 0; c < rendered.channels.length; c++) buffer.getChannelData(c).set(rendered.channels[c]);
        buffers.push(buffer);
      }
      this._buffers.set(id, buffers);
      this._rendered.delete(id);
    } catch {
      // this sound stays unavailable (play() returns null for it); the others are unaffected
    }
  }

  /** @returns {boolean} true once unlock() has succeeded */
  get unlocked() {
    return this._unlocked;
  }

  /**
   * @param {string} id
   * @returns {boolean} true when the id exists in the sound catalogue
   */
  hasSound(id) {
    return typeof id === 'string' && Object.hasOwn(SOUND_DEFS, id);
  }

  /**
   * Play a sound. Emits `audio:play` ({ id }) for every known id, even while locked.
   * @param {string} id sound id
   * @param {{position?: {x:number, y:number, z:number}, volume?: number, rate?: number, loop?: boolean,
   *   bus?: string, refDistance?: number, maxDistance?: number, rolloff?: number, variation?: number}} [opts]
   *   position makes the voice spatial (HRTF panner, inverse distance model)
   * @returns {Voice|null} voice handle { id, playing, stop, setVolume, setRate, setPosition }, or null
   *   (unknown id, locked, one-shot while suspended, or no free voice)
   */
  play(id, opts) {
    if (this._disposed || !this.hasSound(id)) return null;
    if (this._bus) this._bus.emit('audio:play', { id });
    const ctx = this._ctx;
    const buffers = this._buffers.get(id);
    if (!this._unlocked || !ctx || !buffers) return null;
    const def = SOUND_DEFS[id];
    const o = opts || NO_OPTIONS;
    const loop = o.loop !== undefined ? !!o.loop : def.loop;
    // one-shots requested while the context is halted would all burst out together on resume
    if (!loop && ctx.state !== 'running') return null;
    if (this._countPlaying() >= MAX_VOICES && !this._stealVoice()) return null;
    const variation = this._pickVariation(id, buffers.length, o.variation);
    let rate = Number.isFinite(o.rate) ? o.rate : 1;
    if (def.pitchVar) rate *= 1 + (this._rng() * 2 - 1) * def.pitchVar;
    const volume = Number.isFinite(o.volume) ? Math.max(0, o.volume) : 1;
    const busName = VOICE_BUSES.includes(o.bus) ? o.bus : def.bus;
    try {
      const source = ctx.createBufferSource();
      source.buffer = buffers[variation];
      source.loop = loop;
      source.playbackRate.value = Math.min(8, Math.max(0.05, rate));
      const gain = ctx.createGain();
      let panner = null;
      source.connect(gain);
      if (o.position) {
        panner = ctx.createPanner();
        panner.panningModel = 'HRTF';
        panner.distanceModel = 'inverse';
        panner.refDistance = positive(o.refDistance, positive(def.refDistance, 2));
        panner.maxDistance = positive(o.maxDistance, 80);
        panner.rolloffFactor = positive(o.rolloff, 1);
        gain.connect(panner);
        panner.connect(this._busGains[busName]);
      } else {
        gain.connect(this._busGains[busName]);
      }
      const voice = new Voice(this, id, source, gain, panner, def.gain, volume, loop);
      voice._order = this._voiceCounter++;
      if (panner) voice.setPosition(o.position.x, o.position.y, o.position.z);
      if (loop) {
        gain.gain.value = 0;
        gain.gain.setTargetAtTime(def.gain * volume, ctx.currentTime, LOOP_FADE_IN);
      } else {
        gain.gain.value = def.gain * volume;
      }
      source.start();
      this._voices.push(voice);
      return voice;
    } catch {
      return null;
    }
  }

  /**
   * Choose which variation to play: the requested one, or a random one that differs from the last.
   * @param {string} id @param {number} count @param {number} [requested]
   * @returns {number} variation index
   */
  _pickVariation(id, count, requested) {
    let v = 0;
    if (Number.isInteger(requested)) {
      v = ((requested % count) + count) % count;
    } else if (count > 1) {
      const last = this._lastVariation.has(id) ? this._lastVariation.get(id) : -1;
      if (last < 0) {
        v = Math.floor(this._rng() * count);
      } else {
        v = Math.floor(this._rng() * (count - 1));
        if (v >= last) v++;
      }
    }
    this._lastVariation.set(id, v);
    return v;
  }

  /** @returns {number} voices that are playing (not stopped, not finished) */
  _countPlaying() {
    let n = 0;
    for (let i = 0; i < this._voices.length; i++) if (this._voices[i].playing) n++;
    return n;
  }

  /**
   * Make room for a new voice: stop the quietest (then oldest) non-looping voice.
   * @returns {boolean} false when every voice is a loop and nothing can be dropped
   */
  _stealVoice() {
    let victim = null;
    let victimLevel = Infinity;
    for (let i = 0; i < this._voices.length; i++) {
      const v = this._voices[i];
      if (!v.playing || v.loop) continue;
      const level = v._baseGain * v._volume;
      if (level < victimLevel || (level === victimLevel && v._order < victim._order)) {
        victim = v;
        victimLevel = level;
      }
    }
    if (!victim) return false;
    victim.stop(0.03);
    return true;
  }

  /**
   * Stop every voice.
   * @param {number} [fadeSec] fade-out length in seconds
   */
  stopAll(fadeSec = 0.05) {
    for (let i = 0; i < this._voices.length; i++) this._voices[i].stop(fadeSec);
  }

  /**
   * Set a bus volume (smoothly) and remember it.
   * @param {'master'|'music'|'ambience'|'sfx'} bus
   * @param {number} v volume 0..1
   */
  setBusVolume(bus, v) {
    if (!Object.hasOwn(this._volumes, bus) || !Number.isFinite(v)) return;
    const value = v < 0 ? 0 : v > 1 ? 1 : v;
    this._volumes[bus] = value;
    const node = bus === 'master' ? this._master : this._busGains[bus];
    // while suspended the master stays at zero; resume() ramps it back to the stored volume
    if (!node || !this._ctx || (bus === 'master' && this._suspended)) return;
    const now = this._ctx.currentTime;
    holdParam(node.gain, now);
    node.gain.setTargetAtTime(value, now, BUS_RAMP);
  }

  /**
   * @param {'master'|'music'|'ambience'|'sfx'} bus
   * @returns {number} stored volume 0..1 (0 for an unknown bus)
   */
  getBusVolume(bus) {
    return Object.hasOwn(this._volumes, bus) ? this._volumes[bus] : 0;
  }

  /**
   * Choose the camera whose world position and orientation the listener follows in update().
   * @param {import('three').Camera|null} camera
   */
  setListener(camera) {
    this._camera = camera || null;
    this._listenerState.fill(NaN);
  }

  /**
   * Per-frame work: listener sync and freeing finished voices.
   * @param {number} dt seconds
   */
  update(dt) {
    const ctx = this._ctx;
    if (!ctx || this._disposed) return;
    this._syncListener();
    const running = ctx.state === 'running';
    const voices = this._voices;
    for (let i = voices.length - 1; i >= 0; i--) {
      const voice = voices[i];
      if (voice._stopping && running) {
        // safety net in case the 'ended' event never arrives
        voice._stopTimer -= dt;
        if (voice._stopTimer <= 0) voice._ended = true;
      }
      if (voice._ended) {
        voice._release();
        voices[i] = voices[voices.length - 1];
        voices.pop();
      }
    }
  }

  /** Copy the camera's world position, forward and up vectors to the AudioListener when they changed. */
  _syncListener() {
    const camera = this._camera;
    if (!camera) return;
    camera.updateWorldMatrix(true, false);
    const e = camera.matrixWorld.elements;
    const pos = this._pos.set(e[12], e[13], e[14]);
    const fwd = this._fwd.set(-e[8], -e[9], -e[10]).normalize();
    const up = this._up.set(e[4], e[5], e[6]).normalize();
    if (!Number.isFinite(pos.x + pos.y + pos.z) || !(fwd.lengthSq() > 0.5) || !(up.lengthSq() > 0.5)) return;
    const s = this._listenerState;
    if (
      s[0] === pos.x && s[1] === pos.y && s[2] === pos.z &&
      s[3] === fwd.x && s[4] === fwd.y && s[5] === fwd.z &&
      s[6] === up.x && s[7] === up.y && s[8] === up.z
    ) {
      return;
    }
    s[0] = pos.x;
    s[1] = pos.y;
    s[2] = pos.z;
    s[3] = fwd.x;
    s[4] = fwd.y;
    s[5] = fwd.z;
    s[6] = up.x;
    s[7] = up.y;
    s[8] = up.z;
    const listener = this._ctx.listener;
    if (listener.positionX) {
      listener.positionX.value = pos.x;
      listener.positionY.value = pos.y;
      listener.positionZ.value = pos.z;
      listener.forwardX.value = fwd.x;
      listener.forwardY.value = fwd.y;
      listener.forwardZ.value = fwd.z;
      listener.upX.value = up.x;
      listener.upY.value = up.y;
      listener.upZ.value = up.z;
    } else {
      listener.setPosition(pos.x, pos.y, pos.z);
      listener.setOrientation(fwd.x, fwd.y, fwd.z, up.x, up.y, up.z);
    }
  }

  /**
   * Fade the master gain to zero, then suspend the context: afterwards nothing is audible.
   * Safe while locked (the request is honoured as soon as the context exists).
   * @returns {Promise<void>}
   */
  async suspend() {
    this._suspended = true;
    const token = ++this._suspendToken;
    const ctx = this._ctx;
    if (!ctx || !this._unlocked || this._disposed) return;
    if (ctx.state === 'running') {
      const now = ctx.currentTime;
      holdParam(this._master.gain, now);
      this._master.gain.linearRampToValueAtTime(0, now + SUSPEND_FADE);
      await wait((SUSPEND_FADE + 0.04) * 1000);
      if (token !== this._suspendToken || this._disposed) return;
    }
    await this._haltContext();
  }

  /** Pin the master gain at zero and suspend the context. @returns {Promise<void>} */
  async _haltContext() {
    const ctx = this._ctx;
    if (!ctx || !this._master) return;
    try {
      const now = ctx.currentTime;
      this._master.gain.cancelScheduledValues(now);
      this._master.gain.setValueAtTime(0, now);
      await ctx.suspend();
    } catch {
      // suspend() unsupported or the context is closed: the master gain is already at zero
    }
  }

  /**
   * Resume the context and ramp the master gain back to its bus volume.
   * @returns {Promise<void>}
   */
  async resume() {
    this._suspended = false;
    const token = ++this._suspendToken;
    const ctx = this._ctx;
    if (!ctx || !this._unlocked || this._disposed) return;
    try {
      const started = ctx.resume();
      if (ctx.state !== 'running') await Promise.race([started, wait(START_TIMEOUT_MS)]);
    } catch {
      // the context stays suspended; getState() reports it
    }
    if (token !== this._suspendToken || this._disposed || this._ctx !== ctx) return;
    const now = ctx.currentTime;
    holdParam(this._master.gain, now);
    this._master.gain.linearRampToValueAtTime(this._volumes.master, now + RESUME_FADE);
  }

  /**
   * Snapshot for the debug overlay and the tests.
   * @returns {{available:boolean, unlocked:boolean, contextState:string, suspended:boolean,
   *   buses:{master:number, music:number, ambience:number, sfx:number},
   *   gains:{master:number, music:number, ambience:number, sfx:number},
   *   sounds:{id:string, loaded:boolean, variations:number, duration:number, bus:string, loop:boolean}[],
   *   activeVoices:number, listenerSet:boolean}} buses are the stored volumes, gains the live
   *   GainNode values (all 0 while locked or suspended, when nothing is audible)
   */
  getState() {
    const ctx = this._ctx;
    const audible = !!ctx && this._unlocked && !this._suspended && ctx.state === 'running';
    return {
      available: this._available,
      unlocked: this._unlocked,
      contextState: ctx ? ctx.state : 'none',
      suspended: this._suspended,
      buses: { master: this._volumes.master, music: this._volumes.music, ambience: this._volumes.ambience, sfx: this._volumes.sfx },
      gains: {
        master: audible ? this._master.gain.value : 0,
        music: audible ? this._busGains.music.gain.value : 0,
        ambience: audible ? this._busGains.ambience.gain.value : 0,
        sfx: audible ? this._busGains.sfx.gain.value : 0
      },
      sounds: this._meta.map((m) => ({ id: m.id, loaded: m.loaded, variations: m.variations, duration: m.duration, bus: m.bus, loop: m.loop })),
      activeVoices: this._countPlaying(),
      listenerSet: !!this._camera
    };
  }

  /** Stop everything, free nodes and buffers, close the context. The manager is unusable afterwards. */
  dispose() {
    if (this._disposed) return;
    this._disposed = true;
    this._suspendToken++;
    for (let i = 0; i < this._voices.length; i++) this._voices[i]._release();
    this._voices.length = 0;
    this._dropContext();
    this._rendered.clear();
    this._lastVariation.clear();
    for (const meta of this._meta) meta.loaded = false;
    this._unlocked = false;
    this._camera = null;
    this._bus = null;
    this._settings = null;
  }
}
