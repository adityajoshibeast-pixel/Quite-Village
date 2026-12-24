/**
 * Game.js — owns every system and runs the main loop (fixed-step simulation, variable render).
 */
import { FogExp2, PerspectiveCamera, Scene, Vector2, Vector3 } from 'three';
import { Foliage } from '../render/Foliage.js';
import { installShadowFilterPatch, LightingRig } from '../render/LightingRig.js';
import { MaterialLibrary } from '../render/MaterialLibrary.js';
import { installHdrResolvePatch, PostFX } from '../render/PostFX.js';
import { ProbeScene } from '../render/ProbeScene.js';
import { attachContextHandlers, attachResize, createRenderer, setToneMapping } from '../render/RendererFactory.js';
import { SkyAtmosphere } from '../render/SkyAtmosphere.js';
import { Clock } from './Clock.js';
import { Config, DefaultSettings } from './Config.js';
import { EventBus } from './EventBus.js';

const _size = new Vector2();

/**
 * The game object. Nothing outside it holds mutable global state (except window.__game).
 */
export class Game {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {HTMLElement} uiRoot container for DOM UI
   */
  constructor(canvas, uiRoot) {
    this.canvas = canvas;
    this.uiRoot = uiRoot;
    this.config = Config;
    this.settings = { ...DefaultSettings };
    this.bus = new EventBus();
    this.clock = new Clock(1 / 60, 5);
    this.ready = false;
    this.frozen = false;
    this.paused = false;
    this.disposed = false;
    this.viewOverride = false;
    this.frameIndex = 0;
    this.hours = Config.time.startHour;
    this.qualityName = 'high';
    this.resolutionScale = 1;
    /** Fixed internal render size ({width,height}) or null to follow the window. */
    this.fixedRenderSize = null;
    this.frameStats = { fps: 0, frameMs: 0, drawCalls: 0, triangles: 0 };
    this._fpsAccum = 0;
    this._fpsFrames = 0;
    this._lastNow = 0;
    this._raf = 0;
    /** Ordered simulation steps: [{name, fn(dt)}]. */
    this.steps = [];
    /** Profiling accumulator (ms per step name) or null. */
    this.profile = null;
    this._loop = this._loop.bind(this);
    this._focus = new Vector3();
  }

  /**
   * Create all systems.
   * @param {(fraction:number, label:string) => void} [onProgress] loading progress callback
   */
  async init(onProgress = () => {}) {
    onProgress(0.02, 'renderer');
    // shader chunk patches must be installed before any material compiles
    installHdrResolvePatch();
    this.shadowPatchOk = installShadowFilterPatch();
    if (!this.shadowPatchOk) console.warn('Quiet Village: shadow filter patch did not apply to this three.js version');

    this.renderer = createRenderer(this.canvas, this.qualityName);
    this.scene = new Scene();
    this.scene.fog = new FogExp2(0xb4c6dc, Config.render.fogDensityDay * Config.render.fogScale);
    this.camera = new PerspectiveCamera(Config.player.fovDeg, 16 / 9, Config.render.near, Config.quality.presets[this.qualityName].drawDistance);
    this.camera.position.set(0, 1.65, 8);
    this.scene.add(this.camera);

    this.context = attachContextHandlers(this.canvas, {
      onLost: () => this.bus.emit('render:contextlost'),
      onRestored: () => this._onContextRestored()
    });
    this._detachResize = attachResize(() => this.resize());

    onProgress(0.1, 'materials');
    this.materials = new MaterialLibrary({ seed: Config.world.seed });
    this.materials.init();
    this.postfx = new PostFX(this.renderer, this.scene, this.camera);
    this.resize();
    this.postfx.init();

    onProgress(0.2, 'sky');
    this.sky = new SkyAtmosphere(this.renderer, this.scene);
    this.sky.init(Config.quality.presets[this.qualityName].skyCubeSize);
    this.lighting = new LightingRig(this.scene, this.renderer, this.sky);
    this.lighting.init();
    this.foliage = new Foliage(this.scene, this.materials);

    onProgress(0.4, 'world');
    this.probe = new ProbeScene(this, new Vector3(0, 0, 0));
    this.probe.build();
    this.probe.group.visible = true;
    this.probe.blossomMesh.visible = true;
    this.camera.position.set(-10, 1.6, 7);
    this.camera.lookAt(0.5, 4.4, 0);

    this.steps = [
      { name: 'sky', fn: (dt) => this.sky.update(this.hours, dt) },
      { name: 'lighting', fn: () => this.lighting.update(this.hours, this._focus.copy(this.camera.position)) },
      { name: 'materials', fn: () => this.materials.update(this.hours, this.sky.duskFactor) },
      { name: 'foliage', fn: (dt) => this.foliage.update(dt, this.camera, this.sky.getSunDirection()) }
    ];

    this.applyTime(this.hours, true);
    onProgress(1, 'ready');
  }

  /** Start the animation loop. */
  start() {
    this._lastNow = performance.now();
    this._raf = requestAnimationFrame(this._loop);
  }

  /** @param {number} now high-resolution timestamp */
  _loop(now) {
    if (this.disposed) return;
    this._raf = requestAnimationFrame(this._loop);
    const frameMs = now - this._lastNow;
    this._lastNow = now;
    if (this.frozen || this.context.isLost()) return;
    if (!this.paused) {
      const steps = this.clock.advance(frameMs / 1000);
      for (let i = 0; i < steps; i++) this.update(this.clock.fixedDt);
    }
    this.render(Math.min(frameMs / 1000, 0.1));
    this._trackFrame(frameMs);
  }

  /** @param {number} frameMs wall-clock duration of the last frame */
  _trackFrame(frameMs) {
    this._fpsAccum += frameMs;
    this._fpsFrames++;
    if (this._fpsAccum >= 500) {
      this.frameStats.frameMs = this._fpsAccum / this._fpsFrames;
      this.frameStats.fps = 1000 / this.frameStats.frameMs;
      this._fpsAccum = 0;
      this._fpsFrames = 0;
    }
  }

  /**
   * One fixed simulation step.
   * @param {number} dt seconds
   */
  update(dt) {
    this.clock.tick(dt);
    const prof = this.profile;
    for (let i = 0; i < this.steps.length; i++) {
      const s = this.steps[i];
      if (prof) {
        const t0 = performance.now();
        s.fn(dt);
        prof[s.name] = (prof[s.name] || 0) + (performance.now() - t0);
      } else {
        s.fn(dt);
      }
    }
  }

  /**
   * Render one frame.
   * @param {number} dt seconds since the last rendered frame (0 for deterministic test frames)
   * @param {boolean} [forceShadows] refresh the shadow map regardless of throttling
   */
  render(dt, forceShadows = false) {
    const renderer = this.renderer;
    renderer.info.reset();
    this.frameIndex++;
    this.lighting.beforeRender(forceShadows);
    if (this.probe && this.probe.lines) {
      this.probe.lines.update(this.camera, this.postfx.height, this.sky.ambientColor, this.sky.sunColor, this.sky.sunIntensity);
    }
    this.postfx.setGrade(this.sky.getGrade());
    renderer.toneMappingExposure = Config.render.exposure * this.sky.exposure;
    this.postfx.render(dt);
    this.frameStats.drawCalls = renderer.info.render.calls;
    this.frameStats.triangles = renderer.info.render.triangles;
    if (!this.ready) {
      this.ready = true;
      this.bus.emit('game:ready');
    }
  }

  /** Render exactly one frame synchronously (deterministic: no time advance). */
  renderFrame() {
    this.camera.updateMatrixWorld(true);
    this.foliage.update(0, this.camera, this.sky.getSunDirection());
    this.render(0, true);
  }

  /**
   * Render one frame and return it as a PNG data URL.
   * @returns {string}
   */
  screenshot() {
    this.renderFrame();
    return this.canvas.toDataURL('image/png');
  }

  /**
   * Advance the simulation without wall-clock time.
   * @param {number} n number of steps
   * @param {number} [dt] step length in seconds
   */
  step(n, dt = this.clock.fixedDt) {
    for (let i = 0; i < n; i++) this.update(dt);
    this.clock.reset();
  }

  /**
   * Stop/resume automatic time advance and rendering (frames then render on demand).
   * @param {boolean} on
   */
  freeze(on) {
    this.frozen = !!on;
    this.clock.reset();
    this._lastNow = performance.now();
  }

  /**
   * Apply a time of day to sky, lights and materials immediately.
   * @param {number} hours
   * @param {boolean} [force] rebuild the sky cube / environment now
   */
  applyTime(hours, force = false) {
    this.hours = hours;
    this.sky.update(hours, 0, force);
    this.lighting.update(hours, this._focus.copy(this.camera.position));
    this.materials.update(hours, this.sky.duskFactor);
    this.postfx.setGrade(this.sky.getGrade());
  }

  /** @returns {{width:number, height:number}} current drawing-buffer size */
  getRenderSize() {
    this.renderer.getDrawingBufferSize(_size);
    return { width: _size.x, height: _size.y };
  }

  /**
   * Force a fixed internal render size (benchmark, photo capture) or null to follow the window.
   * @param {number|null} width @param {number} [height]
   */
  setRenderSize(width, height) {
    this.fixedRenderSize = width ? { width: Math.round(width), height: Math.round(height) } : null;
    this.resize();
  }

  /** Recompute the drawing-buffer size from the window, pixel ratio and resolution scale. */
  resize() {
    const preset = Config.quality.presets[this.qualityName];
    let w;
    let h;
    if (this.fixedRenderSize) {
      this.renderer.setPixelRatio(1);
      w = this.fixedRenderSize.width;
      h = this.fixedRenderSize.height;
    } else {
      const pr = Math.min(window.devicePixelRatio || 1, preset.pixelRatioCap) * this.resolutionScale;
      this.renderer.setPixelRatio(pr);
      w = Math.max(16, window.innerWidth);
      h = Math.max(16, window.innerHeight);
    }
    this.renderer.setSize(w, h, false);
    this.renderer.getDrawingBufferSize(_size);
    if (!this.viewOverride) {
      this.camera.aspect = _size.x / _size.y;
      this.camera.updateProjectionMatrix();
    }
    if (this.postfx) this.postfx.resize(_size.x, _size.y);
    this.bus.emit('render:resize', { width: _size.x, height: _size.y });
  }

  /**
   * Quality preset (full QualityManager arrives with the settings UI).
   * @param {string} name 'low' | 'medium' | 'high'
   */
  setQuality(name) {
    const preset = Config.quality.presets[name];
    if (!preset) return;
    this.qualityName = name;
    this.aaMode = preset.msaa > 0 ? 'msaa+smaa' : 'smaa';
    this.postfx.setQuality(preset);
    this.lighting.setShadowQuality(preset);
    this.materials.applyQuality(preset);
    this.foliage.setQuality(preset);
    this.sky.setCubeSize(preset.skyCubeSize);
    this.camera.far = preset.drawDistance;
    this.camera.updateProjectionMatrix();
    this.resize();
  }

  /** @returns {string} current anti-aliasing mode */
  getAAMode() {
    return this.aaMode || 'msaa+smaa';
  }

  /**
   * Anti-aliasing mode.
   * @param {string} mode 'msaa+smaa' | 'smaa' | 'taa' | 'off'
   */
  setAAMode(mode) {
    const preset = Config.quality.presets[this.qualityName];
    this.aaMode = mode;
    if (mode === 'off') this.postfx.setQuality({ msaa: 0, smaa: false, softness: 0 });
    else if (mode === 'smaa') this.postfx.setQuality({ msaa: 0, smaa: true, softness: preset.softness });
    else this.postfx.setQuality({ msaa: preset.msaa || 2, smaa: true, softness: preset.softness });
    this.foliage.setQuality({ msaa: this.postfx.state.msaa });
  }

  /** While true, gameplay systems must not move the camera (probe / photo captures). */
  setViewOverride(on) {
    this.viewOverride = !!on;
  }

  /** @returns {object} snapshot of camera + time, for restoreViewState */
  saveViewState() {
    const c = this.camera;
    return { pos: c.position.clone(), quat: c.quaternion.clone(), fov: c.fov, aspect: c.aspect, hours: this.hours };
  }

  /** @param {object} s snapshot from saveViewState */
  restoreViewState(s) {
    const c = this.camera;
    c.position.copy(s.pos);
    c.quaternion.copy(s.quat);
    c.fov = s.fov;
    c.aspect = s.aspect;
    c.updateProjectionMatrix();
    c.updateMatrixWorld(true);
    this.applyTime(s.hours, true);
  }

  /**
   * Tone mapping operator.
   * @param {string} name 'aces' | 'agx'
   */
  setToneMapping(name) {
    setToneMapping(this.renderer, name);
  }

  _onContextRestored() {
    this.sky.invalidate();
    this.renderer.shadowMap.needsUpdate = true;
    this.resize();
    this.bus.emit('render:contextrestored');
  }

  /** Tear everything down. */
  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this._raf);
    this._detachResize();
    this.context.detach();
    this.probe.dispose();
    this.foliage.dispose();
    this.lighting.dispose();
    this.sky.dispose();
    this.postfx.dispose();
    this.materials.dispose();
    this.renderer.dispose();
    this.bus.dispose();
  }
}
