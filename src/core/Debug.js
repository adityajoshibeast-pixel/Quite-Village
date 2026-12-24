/**
 * Debug.js — error capture and the window.__game test/debug API (spec 11.5).
 * The API object is tiny and costs nothing when unused.
 */
import { Config } from './Config.js';

/** @type {Array<{type:string, message:string}>} */
const captured = [];
let captureInstalled = false;

/**
 * Warnings that are known and accepted (each one is listed in DECISIONS.md).
 * Anything not matching ends up in __game.errors().
 */
const ALLOWED = [
  /GPU stall due to ReadPixels/i, // Chromium note when a test reads the canvas back
  /Automatic fallback to software WebGL/i // SwiftShader notice in the headless test browser
];

function format(args) {
  return args
    .map((a) => {
      if (a instanceof Error) return `${a.name}: ${a.message}`;
      if (typeof a === 'object') {
        try {
          return JSON.stringify(a);
        } catch {
          return String(a);
        }
      }
      return String(a);
    })
    .join(' ');
}

/**
 * Start recording uncaught errors, unhandled rejections, console.error and console.warn.
 * Call once, before the game is created.
 */
export function installErrorCapture() {
  if (captureInstalled) return;
  captureInstalled = true;
  window.addEventListener('error', (e) => {
    captured.push({ type: 'error', message: e.message || String(e.error) });
  });
  window.addEventListener('unhandledrejection', (e) => {
    captured.push({ type: 'unhandledrejection', message: e.reason && e.reason.message ? e.reason.message : String(e.reason) });
  });
  const origError = console.error.bind(console);
  const origWarn = console.warn.bind(console);
  console.error = (...args) => {
    captured.push({ type: 'console.error', message: format(args) });
    origError(...args);
  };
  console.warn = (...args) => {
    captured.push({ type: 'console.warn', message: format(args) });
    origWarn(...args);
  };
}

/**
 * Expose window.__game.
 * @param {import('./Game.js').Game} game
 * @returns {object} the API object
 */
export function installDebugApi(game) {
  const api = {
    /** true after the first rendered frame */
    get ready() {
      return game.ready;
    },
    game,
    config: Config,

    /** @returns {object} frame statistics */
    stats() {
      const info = game.renderer.info;
      const mem = performance.memory;
      return {
        fps: game.frameStats.fps,
        frameMs: game.frameStats.frameMs,
        drawCalls: game.frameStats.drawCalls,
        triangles: game.frameStats.triangles,
        geometries: info.memory.geometries,
        textures: info.memory.textures,
        programs: info.programs ? info.programs.length : 0,
        heapMB: mem ? mem.usedJSHeapSize / 1048576 : 0,
        quality: game.quality ? game.quality.getState() : { preset: game.qualityName, ...game.postfx.state },
        renderSize: game.getRenderSize(),
        simTime: game.clock.simTime
      };
    },

    /** @param {number} hours set the time of day */
    setTime(hours) {
      if (game.timeOfDay) game.timeOfDay.setHours(hours);
      else game.applyTime(hours, true);
    },

    /** @param {string} preset 'low' | 'medium' | 'high' | 'auto' */
    setQuality(preset) {
      game.setQuality(preset);
    },

    /** @param {boolean} on stop time/animation advance; frames then render on demand */
    freeze(on) {
      game.freeze(on);
    },

    /** @param {number} n steps @param {number} [dt] seconds per step */
    step(n, dt) {
      game.step(n, dt);
    },

    /** Render exactly one frame synchronously. */
    renderFrame() {
      game.renderFrame();
    },

    /** @returns {string} PNG data URL of a freshly rendered frame */
    screenshot() {
      return game.screenshot();
    },

    /** @param {number|null} w @param {number} [h] fixed internal render size, null = window */
    setRenderSize(w, h) {
      game.setRenderSize(w, h);
    },

    /**
     * Free camera override for inspection screenshots.
     * @param {number[]|null} pos [x,y,z] or null to release @param {number[]} [target] look-at point
     * @param {number} [fov]
     */
    view(pos, target, fov) {
      if (!pos) {
        game.setViewOverride(false);
        return;
      }
      game.setViewOverride(true);
      game.camera.position.set(pos[0], pos[1], pos[2]);
      if (fov) {
        game.camera.fov = fov;
        game.camera.updateProjectionMatrix();
      }
      game.camera.up.set(0, 1, 0);
      game.camera.lookAt(target[0], target[1], target[2]);
      game.camera.updateMatrixWorld(true);
      game.lighting.update(game.hours, game.camera.position);
    },

    test: {
      /**
       * T05: render the fixed edge-softness view.
       * @param {{aa?: string}} [opts] aa: 'off' | 'smaa' | 'msaa+smaa' (default: current config)
       * @returns {object} { dataURL, width, height, ridge:{a,b}, cable:{a,b}, aa }
       */
      edgeProbe(opts = {}) {
        const prev = game.getAAMode();
        if (opts.aa) game.setAAMode(opts.aa);
        const result = game.probe.edgeProbe();
        result.aa = game.getAAMode();
        result.fx = { ...game.postfx.state };
        if (opts.aa) game.setAAMode(prev);
        return result;
      },
      /** T06 view. @returns {object} */
      lightingProbe() {
        return game.probe.lightingProbe();
      },
      /** T07 views. @param {object} [opts] @returns {object} */
      shadowProbe(opts) {
        return game.probe.shadowProbe(opts);
      },
      /** T07 far shadow view. @returns {object} */
      farShadowProbe() {
        return game.probe.farShadowProbe();
      }
    },

    /** @returns {Array<{type:string,message:string}>} captured errors and unexpected warnings */
    errors() {
      return captured.filter((e) => !ALLOWED.some((re) => re.test(e.message)));
    },

    /** @returns {Array<{type:string,message:string}>} everything captured, including allowed warnings */
    allMessages() {
      return captured.slice();
    },

    /**
     * Average update cost per system (frame-time budget table).
     * @param {number} [steps] number of fixed steps to simulate
     * @returns {object} { steps, totalMs, perSystemMs: {name: avgMs} }
     */
    profile(steps = 1000) {
      game.profile = {};
      const t0 = performance.now();
      game.step(steps);
      const total = performance.now() - t0;
      const per = {};
      for (const k of Object.keys(game.profile)) per[k] = game.profile[k] / steps;
      game.profile = null;
      return { steps, totalMs: total, avgStepMs: total / steps, perSystemMs: per };
    }
  };
  window.__game = api;
  return api;
}
