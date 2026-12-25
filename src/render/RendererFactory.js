import * as THREE from 'three';
import { Config } from '../core/Config.js';
/**
 * Sun shadow filter. The stock one takes five taps turned by a per-pixel noise, which shows as a dotted weave on smooth surfaces near
 * the eye (the dashboard above all). A tent over 3, 5 or 7 texels, sampled between texels, has the same softness and no pattern.
 */
const TENT = /* glsl */`
  float tentShadow( sampler2DShadow m, vec3 c, vec2 size, float radius ) {
    vec2 uv = c.xy * size, b = floor( uv + 0.5 ), s = uv + 0.5 - b, k = 1.0 / size; b = ( b - 0.5 ) * k; float r = 0.0;
    if ( radius > 2.3 ) {
      vec4 w = vec4( 5.0 * s.x - 6.0, 11.0 * s.x - 28.0, - ( 11.0 * s.x + 17.0 ), - ( 5.0 * s.x + 1.0 ) ), h = vec4( 5.0 * s.y - 6.0, 11.0 * s.y - 28.0, - ( 11.0 * s.y + 17.0 ), - ( 5.0 * s.y + 1.0 ) );
      vec4 u = ( vec4( 4.0 * s.x - 5.0, 4.0 * s.x - 16.0, - ( 7.0 * s.x + 5.0 ), - s.x ) / w + vec4( - 3.0, - 1.0, 1.0, 3.0 ) ) * k.x, v = ( vec4( 4.0 * s.y - 5.0, 4.0 * s.y - 16.0, - ( 7.0 * s.y + 5.0 ), - s.y ) / h + vec4( - 3.0, - 1.0, 1.0, 3.0 ) ) * k.y;
      for ( int j = 0; j < 4; j ++ ) for ( int i = 0; i < 4; i ++ ) r += w[ i ] * h[ j ] * texture( m, vec3( b + vec2( u[ i ], v[ j ] ), c.z ) );
      return r / 2704.0;
    }
    if ( radius > 1.5 ) {
      vec3 w = vec3( 4.0 - 3.0 * s.x, 7.0, 1.0 + 3.0 * s.x ), h = vec3( 4.0 - 3.0 * s.y, 7.0, 1.0 + 3.0 * s.y ), u = ( vec3( 3.0 - 2.0 * s.x, 3.0 + s.x, s.x ) / w + vec3( - 2.0, 0.0, 2.0 ) ) * k.x, v = ( vec3( 3.0 - 2.0 * s.y, 3.0 + s.y, s.y ) / h + vec3( - 2.0, 0.0, 2.0 ) ) * k.y;
      for ( int j = 0; j < 3; j ++ ) for ( int i = 0; i < 3; i ++ ) r += w[ i ] * h[ j ] * texture( m, vec3( b + vec2( u[ i ], v[ j ] ), c.z ) );
      return r / 144.0;
    }
    vec2 w = vec2( 3.0 - 2.0 * s.x, 1.0 + 2.0 * s.x ), h = vec2( 3.0 - 2.0 * s.y, 1.0 + 2.0 * s.y ), u = ( vec2( 2.0 - s.x, s.x ) / w + vec2( - 1.0, 1.0 ) ) * k.x, v = ( vec2( 2.0 - s.y, s.y ) / h + vec2( - 1.0, 1.0 ) ) * k.y;
    for ( int j = 0; j < 2; j ++ ) for ( int i = 0; i < 2; i ++ ) r += w[ i ] * h[ j ] * texture( m, vec3( b + vec2( u[ i ], v[ j ] ), c.z ) );
    return r / 16.0;
  }
`;
function softShadows() {
  const C = THREE.ShaderChunk, k = 'shadowmap_pars_fragment', src = C[k]; if (src.includes('tentShadow')) return; const f = src.indexOf('float getShadow( sampler2DShadow'), a = src.indexOf('vec2 texelSize = vec2( 1.0 ) / shadowMapSize;', f), e = ') * 0.2;', b = src.indexOf(e, a);
  if (f < 0 || a < 0 || b < 0) { console.warn('shadow filter not replaced: three.js changed its PCF code'); return; }
  C[k] = src.slice(0, f) + TENT + src.slice(f, a) + 'shadow = tentShadow( shadowMap, shadowCoord.xyz, shadowMapSize, shadowRadius );' + src.slice(b + e.length);
}
/** Creates the WebGL2 renderer with colour management, tone mapping, soft shadows and context-loss hooks. */
export const RendererFactory = {
  /** @param {HTMLCanvasElement} canvas @param {object} preset one of PRESETS */
  createRenderer(canvas, preset) {
    softShadows();
    const r = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', stencil: false, alpha: false, reversedDepthBuffer: true, preserveDrawingBuffer: false });
    r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = Config.render.exposure;
    r.shadowMap.enabled = true; r.shadowMap.type = preset.vsm ? THREE.VSMShadowMap : THREE.PCFShadowMap; r.shadowMap.autoUpdate = false; r.info.autoReset = false; r.setClearColor(0x9fb4c4, 1);
    r.debug.checkShaderErrors = true; this.guardDeletes(r.getContext(), canvas); return r;
  },
  /**
   * After a lost context three.js still holds handles made in the old one and deletes them when tiles or targets are replaced, which
   * the browser reports as foreign objects. Every handle is stamped with its context generation and old ones are simply dropped.
   */
  guardDeletes(gl, canvas) { let gen = 0; canvas.addEventListener('webglcontextlost', () => { gen++; }, true); for (const k of ['Texture', 'Buffer', 'Framebuffer', 'Renderbuffer', 'Program', 'Shader', 'VertexArray', 'Sampler', 'Query', 'TransformFeedback']) { const mk = gl['create' + k], rm = gl['delete' + k]; if (!mk || !rm) continue; const G = new WeakMap(); gl['create' + k] = (...a) => { const o = mk.apply(gl, a); if (o && gen) G.set(o, gen); return o; }; gl['delete' + k] = (o) => { if (o && (G.get(o) || 0) !== gen) return; rm.call(gl, o); }; } },
  /**
   * Internal pixel ratio: device ratio clamped by the preset, times the adjustable resolution scale. A phone reports a small page with a
   * high device ratio, so there the preset is a number of pixels instead: 0.8 million on Low, 1.4 million on Medium and High.
   */
  pixelRatio(preset, scale, w, h) { const phone = globalThis.matchMedia?.('(pointer: coarse)').matches && !matchMedia('(pointer: fine)').matches, cap = phone ? Math.max(preset.dpr, Math.sqrt((preset.dpr < 1 ? 0.8e6 : 1.4e6) / (w * h))) : preset.dpr; return Math.min(globalThis.devicePixelRatio || 1, cap) * scale; },
  setToneMapping(r, id) { r.toneMapping = id === 'agx' ? THREE.AgXToneMapping : THREE.ACESFilmicToneMapping; },
};
