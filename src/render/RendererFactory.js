/**
 * RendererFactory.js — creates and configures the WebGLRenderer (spec 5.1),
 * and wires resize + context loss/restore handling.
 */
import {
  ACESFilmicToneMapping,
  AgXToneMapping,
  PCFShadowMap,
  SRGBColorSpace,
  VSMShadowMap,
  WebGLRenderer
} from 'three';
import { Config } from '../core/Config.js';

/**
 * Create the renderer for a canvas.
 * @param {HTMLCanvasElement} canvas target canvas
 * @param {string} qualityPreset 'low' | 'medium' | 'high'
 * @returns {WebGLRenderer}
 */
export function createRenderer(canvas, qualityPreset) {
  const preset = Config.quality.presets[qualityPreset] || Config.quality.presets.medium;
  const renderer = new WebGLRenderer({
    canvas,
    antialias: Config.render.canvasMsaa,
    powerPreference: 'high-performance',
    stencil: false,
    alpha: false,
    depth: true
  });
  renderer.outputColorSpace = SRGBColorSpace;
  setToneMapping(renderer, Config.render.toneMapping);
  renderer.toneMappingExposure = Config.render.exposure;
  renderer.shadowMap.enabled = true;
  // three r186+ removed PCFSoftShadowMap; PCFShadowMap is now the soft (Vogel disk) filter.
  renderer.shadowMap.type = PCFShadowMap;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, preset.pixelRatioCap));
  // Draw-call statistics are accumulated over every pass of a frame and reset by Game.
  renderer.info.autoReset = false;
  return renderer;
}

/**
 * Select the tone mapping operator.
 * @param {WebGLRenderer} renderer
 * @param {string} name 'aces' | 'agx'
 */
export function setToneMapping(renderer, name) {
  renderer.toneMapping = name === 'agx' ? AgXToneMapping : ACESFilmicToneMapping;
}

/**
 * Select the shadow filter.
 * @param {WebGLRenderer} renderer
 * @param {boolean} vsm use variance shadow maps (optional High setting)
 */
export function setShadowType(renderer, vsm) {
  const type = vsm ? VSMShadowMap : PCFShadowMap;
  if (renderer.shadowMap.type !== type) {
    renderer.shadowMap.type = type;
    renderer.shadowMap.needsUpdate = true;
  }
}

/**
 * Keep the drawing buffer in sync with the window size.
 * @param {(width:number, height:number) => void} onResize called with CSS pixel size
 * @returns {() => void} detach function
 */
export function attachResize(onResize) {
  let raf = 0;
  const handler = () => {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => onResize(window.innerWidth, window.innerHeight));
  };
  window.addEventListener('resize', handler);
  window.addEventListener('orientationchange', handler);
  return () => {
    cancelAnimationFrame(raf);
    window.removeEventListener('resize', handler);
    window.removeEventListener('orientationchange', handler);
  };
}

/**
 * Handle WebGL context loss without crashing: show a calm overlay, pause, and recover.
 * @param {HTMLCanvasElement} canvas
 * @param {{onLost?: () => void, onRestored?: () => void}} hooks
 * @returns {{detach: () => void, isLost: () => boolean}}
 */
export function attachContextHandlers(canvas, hooks = {}) {
  let lost = false;
  const overlay = document.createElement('div');
  overlay.id = 'qv-context-overlay';
  overlay.setAttribute('aria-live', 'polite');
  overlay.style.cssText =
    'position:fixed;inset:0;display:none;align-items:center;justify-content:center;flex-direction:column;gap:14px;' +
    'background:rgba(27,26,31,0.92);color:#f3ece4;font:500 15px system-ui,"Yu Gothic UI","Meiryo",sans-serif;z-index:1000;';
  overlay.innerHTML =
    '<div style="width:34px;height:34px;border-radius:50%;border:3px solid rgba(243,236,228,.25);border-top-color:#f3b7c4;animation:qvspin 1.2s linear infinite"></div>' +
    '<div>再読み込み中 · Reloading</div><style>@keyframes qvspin{to{transform:rotate(360deg)}}</style>';
  document.body.appendChild(overlay);

  const onLost = (e) => {
    e.preventDefault();
    lost = true;
    overlay.style.display = 'flex';
    if (hooks.onLost) hooks.onLost();
  };
  const onRestored = () => {
    lost = false;
    overlay.style.display = 'none';
    if (hooks.onRestored) hooks.onRestored();
  };
  canvas.addEventListener('webglcontextlost', onLost, false);
  canvas.addEventListener('webglcontextrestored', onRestored, false);
  return {
    detach() {
      canvas.removeEventListener('webglcontextlost', onLost, false);
      canvas.removeEventListener('webglcontextrestored', onRestored, false);
      overlay.remove();
    },
    isLost: () => lost
  };
}
