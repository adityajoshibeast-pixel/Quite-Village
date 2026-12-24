/**
 * PostFX.js — the soft-edge post-processing pipeline (spec 5.2).
 *
 * Pass order (see DECISIONS.md for the two deliberate deviations):
 *   1. ScenePass      scene -> multisampled HDR target (HDR is range-compressed per sample so the
 *                     MSAA resolve of bright-sky/dark-roof edges stays smooth)
 *   2. AOPass         ambient occlusion from the depth buffer (+ depth-aware blur)
 *   3. DofBlurPass    half-resolution bokeh blur (High only)
 *   4. CombinePass    decompress HDR, apply AO, mix in the DOF blur
 *   5. UnrealBloom    subtle bloom
 *   6. OutputPass     tone mapping + sRGB
 *   7. SMAAPass       morphological AA in display space
 *   8. FilmicFinish   diffusion, vignette, grain, chromatic aberration, colour grade -> screen
 */
import {
  Color,
  DepthTexture,
  HalfFloatType,
  LinearFilter,
  NoBlending,
  ShaderChunk,
  ShaderLib,
  ShaderMaterial,
  UnsignedByteType,
  UnsignedIntType,
  Vector2,
  Vector3,
  WebGLRenderTarget
} from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { FullScreenQuad, Pass } from 'three/addons/postprocessing/Pass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { Config } from '../core/Config.js';

/** GLSL helper for custom scene shaders: range-compress HDR before it is written. */
export const HDR_COMPRESS_GLSL = /* glsl */ `
vec3 qvCompress( vec3 c ) {
	return c / ( 1.0 + max( 0.0, max( c.r, max( c.g, c.b ) ) ) );
}
`;

const COMPRESS_STATEMENT =
  '\n\tgl_FragColor.rgb = gl_FragColor.rgb / ( 1.0 + max( 0.0, max( gl_FragColor.r, max( gl_FragColor.g, gl_FragColor.b ) ) ) );\n';

let hdrPatchInstalled = false;

/**
 * Patch three's built-in material shaders so every surface writes range-compressed HDR.
 * Averaging compressed samples (MSAA resolve) and decompressing afterwards gives a
 * tone-mapped resolve: no hard stair-steps where a very bright sky meets a dark roof.
 * Must be called before any material is compiled. Idempotent.
 */
export function installHdrResolvePatch() {
  if (hdrPatchInstalled) return;
  hdrPatchInstalled = true;
  ShaderChunk.dithering_fragment = ShaderChunk.dithering_fragment + COMPRESS_STATEMENT;
  for (const key of ['points', 'sprite', 'shadow']) {
    const lib = ShaderLib[key];
    if (lib && lib.fragmentShader.includes('#include <fog_fragment>')) {
      lib.fragmentShader = lib.fragmentShader.replace('#include <fog_fragment>', '#include <fog_fragment>' + COMPRESS_STATEMENT);
    }
  }
}

const FS_VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
	vUv = uv;
	gl_Position = vec4( position.xy, 0.0, 1.0 );
}
`;

const DEPTH_GLSL = /* glsl */ `
uniform sampler2D tDepth;
uniform vec2 uDepthParams; // projection elements [10], [14]
uniform vec2 uProjInfo;    // 1 / P00, 1 / P11
uniform vec2 uProjOffset;  // P[8], P[9] (non-zero with view offsets)
float qvViewZ( vec2 uv ) {
	float d = texture2D( tDepth, uv ).x;
	return - uDepthParams.y / ( 2.0 * d - 1.0 + uDepthParams.x );
}
vec3 qvViewPos( vec2 uv, float z ) {
	vec2 ndc = uv * 2.0 - 1.0;
	return vec3( ( ndc + uProjOffset ) * uProjInfo * - z, z );
}
`;

/* ------------------------------------------------------------------ AO */

const AO_FRAGMENT = /* glsl */ `
#include <common>
${DEPTH_GLSL}
uniform vec2 uTexel;       // texel of the depth texture
uniform float uRadius;     // world radius in metres
uniform float uProjScale;  // pixels covered by one metre at one metre distance
uniform float uIntensity;
uniform float uBias;
uniform float uFar;
uniform vec2 uFade;        // start, end distance
varying vec2 vUv;

vec2 pack16( float v ) {
	v = clamp( v, 0.0, 0.99999 ) * 255.0;
	return vec2( floor( v ) / 255.0, fract( v ) );
}

void main() {
	float z = qvViewZ( vUv );
	float dist = - z;
	if ( dist > uFade.y || dist >= uFar * 0.98 ) {
		gl_FragColor = vec4( 1.0, pack16( dist / uFar ), 1.0 );
		return;
	}
	vec3 P = qvViewPos( vUv, z );
	// normal from depth, picking the smoother neighbour on each axis
	vec2 dx = vec2( uTexel.x, 0.0 );
	vec2 dy = vec2( 0.0, uTexel.y );
	float zl = qvViewZ( vUv - dx ), zr = qvViewZ( vUv + dx );
	float zd = qvViewZ( vUv - dy ), zu = qvViewZ( vUv + dy );
	vec3 ddx = abs( zr - z ) < abs( z - zl ) ? qvViewPos( vUv + dx, zr ) - P : P - qvViewPos( vUv - dx, zl );
	vec3 ddy = abs( zu - z ) < abs( z - zd ) ? qvViewPos( vUv + dy, zu ) - P : P - qvViewPos( vUv - dy, zd );
	vec3 n = normalize( cross( ddx, ddy ) );

	float diskPx = clamp( uProjScale * uRadius / dist, 2.0, 96.0 );
	float phi = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ) * 6.2831853;
	float r2 = uRadius * uRadius;
	float sum = 0.0;
	for ( int i = 0; i < AO_SAMPLES; i ++ ) {
		float t = ( float( i ) + 0.5 ) / float( AO_SAMPLES );
		float ang = t * 6.2831853 * 3.0 + phi;
		vec2 uv2 = vUv + vec2( cos( ang ), sin( ang ) ) * ( t * diskPx ) * uTexel;
		float z2 = qvViewZ( uv2 );
		vec3 v = qvViewPos( uv2, z2 ) - P;
		float vv = dot( v, v );
		float vn = dot( v, n ) - uBias * ( 1.0 + dist * 0.05 );
		float f = max( r2 - vv, 0.0 );
		sum += f * f * f * max( vn / ( 0.01 + vv ), 0.0 );
	}
	float ao = max( 0.0, 1.0 - sum * uIntensity * 5.0 / ( r2 * r2 * r2 * float( AO_SAMPLES ) ) );
	ao = mix( ao, 1.0, smoothstep( uFade.x, uFade.y, dist ) );
	gl_FragColor = vec4( ao, pack16( dist / uFar ), 1.0 );
}
`;

const AO_BLUR_FRAGMENT = /* glsl */ `
uniform sampler2D tAO;
uniform vec2 uStep; // one AO texel along the blur axis
varying vec2 vUv;
float key( vec4 s ) { return s.g + s.b / 255.0; }
void main() {
	vec4 c = texture2D( tAO, vUv );
	float kc = key( c );
	float sum = c.r * 0.227;
	float wsum = 0.227;
	for ( int i = 1; i <= 3; i ++ ) {
		float g = i == 1 ? 0.194 : ( i == 2 ? 0.121 : 0.054 );
		for ( int s = -1; s <= 1; s += 2 ) {
			vec4 t = texture2D( tAO, vUv + uStep * float( i * s ) );
			float w = g * max( 0.0, 1.0 - abs( key( t ) - kc ) * 60.0 / max( kc, 0.0005 ) );
			sum += t.r * w;
			wsum += w;
		}
	}
	gl_FragColor = vec4( sum / wsum, c.g, c.b, 1.0 );
}
`;

/* ------------------------------------------------------------------ DOF */

const COC_GLSL = /* glsl */ `
uniform float uFocus;
uniform float uDofStrength; // CoC in pixels for an object at infinity
uniform float uMaxCoc;
float qvCoc( vec2 uv ) {
	float dist = max( - qvViewZ( uv ), 0.05 );
	float c = uDofStrength * ( 1.0 - uFocus / dist );
	// the near field grows fast: halve it so close props stay readable
	c = c < 0.0 ? - c * 0.5 : c;
	return min( c, uMaxCoc );
}
`;

const DOF_BLUR_FRAGMENT = /* glsl */ `
${DEPTH_GLSL}
${COC_GLSL}
uniform sampler2D tScene;
uniform vec2 uTexel; // full resolution texel
varying vec2 vUv;
vec3 decompress( vec3 c ) { return c / max( 1.0 - max( c.r, max( c.g, c.b ) ), 0.02 ); }
void main() {
	float coc = qvCoc( vUv );
	vec3 center = decompress( texture2D( tScene, vUv ).rgb );
	if ( coc < 0.6 ) {
		gl_FragColor = vec4( center, coc / uMaxCoc );
		return;
	}
	float phi = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ) * 6.2831853;
	vec3 acc = center;
	float wsum = 1.0;
	for ( int i = 0; i < 12; i ++ ) {
		float r = sqrt( ( float( i ) + 0.5 ) / 12.0 );
		float a = float( i ) * 2.39996323 + phi;
		vec2 uv2 = vUv + vec2( cos( a ), sin( a ) ) * r * coc * uTexel;
		// a tap contributes only if its own blur reaches back to this pixel
		float w = clamp( qvCoc( uv2 ) / max( coc * r, 0.25 ), 0.0, 1.0 );
		acc += decompress( texture2D( tScene, uv2 ).rgb ) * w;
		wsum += w;
	}
	gl_FragColor = vec4( acc / wsum, coc / uMaxCoc );
}
`;

/* ------------------------------------------------------------------ Combine */

const COMBINE_FRAGMENT = /* glsl */ `
${DEPTH_GLSL}
${COC_GLSL}
uniform sampler2D tScene;
uniform sampler2D tAO;
uniform sampler2D tDof;
uniform float uAoStrength;
varying vec2 vUv;
void main() {
	vec3 c = texture2D( tScene, vUv ).rgb;
	c = c / max( 1.0 - max( c.r, max( c.g, c.b ) ), 0.02 );
	#ifdef USE_AO
		float ao = texture2D( tAO, vUv ).r;
		// occlusion belongs to ambient light: ease it off on brightly sun-lit pixels
		float l = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
		ao = mix( ao, 1.0, smoothstep( 0.35, 1.6, l ) * 0.65 );
		c *= mix( vec3( 1.0 ), vec3( ao, ao * 0.98 + 0.02, ao * 0.96 + 0.04 ), uAoStrength );
	#endif
	#ifdef USE_DOF
		float coc = qvCoc( vUv );
		vec4 blurred = texture2D( tDof, vUv );
		c = mix( c, blurred.rgb, smoothstep( 0.7, 2.2, coc ) );
	#endif
	gl_FragColor = vec4( c, 1.0 );
}
`;

/* ------------------------------------------------------------------ Filmic finish */

const FINISH_FRAGMENT = /* glsl */ `
uniform sampler2D tDiffuse;
uniform vec2 uTexel;
uniform float uTime;
uniform float uSoft;
uniform float uSoftRadius;
uniform float uVignette;
uniform float uGrain;
uniform float uCA;        // chromatic aberration at the frame corner, in pixels
uniform vec3 uLift;
uniform vec3 uGamma;
uniform vec3 uGain;
uniform float uSaturation;
uniform vec3 uHighlightTint;
uniform float uMono;
uniform vec4 uTile;       // xy = tile origin, zw = tile size in global uv (photo tiles)
varying vec2 vUv;

float hash12( vec2 p ) {
	vec3 p3 = fract( vec3( p.xyx ) * 0.1031 );
	p3 += dot( p3, p3.yzx + 33.33 );
	return fract( ( p3.x + p3.y ) * p3.z );
}

void main() {
	vec2 guv = uTile.xy + vUv * uTile.zw;      // uv on the whole picture
	vec2 fromCenter = guv - 0.5;
	float r2 = dot( fromCenter, fromCenter ) * 2.0; // 1.0 at the corners

	// --- diffusion: a tent blur whose taps sit 1.5 px out, so with bilinear filtering it covers
	// five pixels per axis (weights 1 1 4 1 1) and even a pixel-aligned edge becomes a gradient
	vec2 d = uTexel * uSoftRadius;
	vec3 sharp = texture2D( tDiffuse, vUv ).rgb;
	vec3 blur = sharp * 4.0;
	blur += ( texture2D( tDiffuse, vUv + vec2( d.x, 0.0 ) ).rgb + texture2D( tDiffuse, vUv - vec2( d.x, 0.0 ) ).rgb
		+ texture2D( tDiffuse, vUv + vec2( 0.0, d.y ) ).rgb + texture2D( tDiffuse, vUv - vec2( 0.0, d.y ) ).rgb ) * 2.0;
	blur += texture2D( tDiffuse, vUv + d ).rgb + texture2D( tDiffuse, vUv - d ).rgb
		+ texture2D( tDiffuse, vUv + vec2( d.x, - d.y ) ).rgb + texture2D( tDiffuse, vUv + vec2( - d.x, d.y ) ).rgb;
	blur *= 1.0 / 16.0;
	vec3 c = mix( sharp, blur, uSoft );

	// --- gentle chromatic aberration towards the frame edge (< 0.4 px)
	#ifdef USE_CA
		vec2 caOff = fromCenter * r2 * uCA * uTexel * 2.0;
		float cr = texture2D( tDiffuse, vUv + caOff ).r;
		float cb = texture2D( tDiffuse, vUv - caOff ).b;
		c.r = mix( c.r, mix( cr, blur.r, uSoft * 0.5 ), 0.85 );
		c.b = mix( c.b, mix( cb, blur.b, uSoft * 0.5 ), 0.85 );
	#endif

	// --- colour grade (display space): lift / gamma / gain, warm highlights, saturation
	c = c * uGain + uLift * ( 1.0 - c );
	c = pow( max( c, vec3( 0.0 ) ), 1.0 / uGamma );
	float luma = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
	c = mix( c, c * uHighlightTint, smoothstep( 0.45, 1.0, luma ) );
	c = mix( vec3( luma ), c, uSaturation );
	c = mix( c, vec3( luma ), uMono );

	// --- vignette
	c *= 1.0 - uVignette * smoothstep( 0.25, 1.15, r2 );

	// --- animated film grain (1-2 %), weaker in highlights
	#ifdef USE_GRAIN
		float g = hash12( gl_FragCoord.xy + fract( uTime * 7.31 ) * vec2( 173.0, 311.0 ) ) - 0.5;
		c += g * uGrain * ( 1.25 - luma );
	#endif

	gl_FragColor = vec4( clamp( c, 0.0, 1.0 ), 1.0 );
}
`;

/* ------------------------------------------------------------------ Bloom high-pass */

const BLOOM_HIGHPASS_FRAGMENT = /* glsl */ `
uniform sampler2D tDiffuse;
uniform float luminosityThreshold;
uniform float smoothWidth;     // knee width
uniform float uMaxLuminance;
varying vec2 vUv;
void main() {
	vec3 c = clamp( texture2D( tDiffuse, vUv ).rgb, 0.0, 64.0 );
	float v = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
	float over = max( v - luminosityThreshold, 0.0 );
	float glow = min( over * over / ( over + smoothWidth ), uMaxLuminance );
	gl_FragColor = vec4( c * ( glow / max( v, 0.0001 ) ), 1.0 );
}
`;

/** Renders the scene into the multisampled HDR target owned by PostFX. */
class ScenePass extends Pass {
  /** @param {PostFX} fx */
  constructor(fx) {
    super();
    this.fx = fx;
    this.needsSwap = false;
  }

  /** @param {import('three').WebGLRenderer} renderer */
  render(renderer) {
    const fx = this.fx;
    renderer.setRenderTarget(fx.sceneRT);
    renderer.clear(true, true, false);
    renderer.render(fx.scene, fx.camera);
  }
}

/** Ambient occlusion from depth, with a separable depth-aware blur. */
class AOPass extends Pass {
  /** @param {PostFX} fx */
  constructor(fx) {
    super();
    this.fx = fx;
    this.needsSwap = false;
    this.scale = 1;
    const opts = { type: UnsignedByteType, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false };
    this.rtA = new WebGLRenderTarget(4, 4, opts);
    this.rtB = new WebGLRenderTarget(4, 4, opts);
    this.aoMaterial = new ShaderMaterial({
      defines: { AO_SAMPLES: 10 },
      uniforms: {
        tDepth: { value: null },
        uDepthParams: fx.shared.uDepthParams,
        uProjInfo: fx.shared.uProjInfo,
        uProjOffset: fx.shared.uProjOffset,
        uTexel: { value: new Vector2() },
        uRadius: { value: Config.render.ao.radius },
        uProjScale: { value: 500 },
        uIntensity: { value: Config.render.ao.intensity },
        uBias: { value: Config.render.ao.bias },
        uFar: fx.shared.uFar,
        uFade: { value: new Vector2(Config.render.ao.fadeStart, Config.render.ao.fadeEnd) }
      },
      vertexShader: FS_VERTEX,
      fragmentShader: AO_FRAGMENT,
      depthTest: false,
      depthWrite: false,
      blending: NoBlending
    });
    this.blurMaterial = new ShaderMaterial({
      uniforms: { tAO: { value: null }, uStep: { value: new Vector2() } },
      vertexShader: FS_VERTEX,
      fragmentShader: AO_BLUR_FRAGMENT,
      depthTest: false,
      depthWrite: false,
      blending: NoBlending
    });
    this.quad = new FullScreenQuad(this.aoMaterial);
  }

  /** @returns {import('three').Texture} blurred AO texture */
  get texture() {
    return this.rtA.texture;
  }

  /** @param {number} n sample count */
  setSamples(n) {
    if (this.aoMaterial.defines.AO_SAMPLES !== n) {
      this.aoMaterial.defines.AO_SAMPLES = n;
      this.aoMaterial.needsUpdate = true;
    }
  }

  /** @param {number} width @param {number} height full frame size in pixels */
  setSize(width, height) {
    this.fullW = width;
    this.fullH = height;
    const w = Math.max(2, Math.round(width * this.scale));
    const h = Math.max(2, Math.round(height * this.scale));
    this.rtA.setSize(w, h);
    this.rtB.setSize(w, h);
  }

  /** @param {import('three').WebGLRenderer} renderer */
  render(renderer) {
    const fx = this.fx;
    const u = this.aoMaterial.uniforms;
    u.tDepth.value = fx.sceneRT.depthTexture;
    u.uTexel.value.set(1 / fx.sceneRT.width, 1 / fx.sceneRT.height);
    u.uProjScale.value = 0.5 * fx.sceneRT.height * fx.camera.projectionMatrix.elements[5];
    this.quad.material = this.aoMaterial;
    renderer.setRenderTarget(this.rtA);
    this.quad.render(renderer);

    const b = this.blurMaterial.uniforms;
    this.quad.material = this.blurMaterial;
    b.tAO.value = this.rtA.texture;
    b.uStep.value.set(1 / this.rtA.width, 0);
    renderer.setRenderTarget(this.rtB);
    this.quad.render(renderer);
    b.tAO.value = this.rtB.texture;
    b.uStep.value.set(0, 1 / this.rtA.height);
    renderer.setRenderTarget(this.rtA);
    this.quad.render(renderer);
  }

  dispose() {
    this.rtA.dispose();
    this.rtB.dispose();
    this.aoMaterial.dispose();
    this.blurMaterial.dispose();
    this.quad.dispose();
  }
}

/** Half-resolution bokeh blur; CombinePass mixes it in by circle of confusion. */
class DofBlurPass extends Pass {
  /** @param {PostFX} fx */
  constructor(fx) {
    super();
    this.fx = fx;
    this.needsSwap = false;
    this.rt = new WebGLRenderTarget(4, 4, { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false });
    this.material = new ShaderMaterial({
      uniforms: {
        tScene: { value: null },
        tDepth: { value: null },
        uDepthParams: fx.shared.uDepthParams,
        uProjInfo: fx.shared.uProjInfo,
        uProjOffset: fx.shared.uProjOffset,
        uFocus: fx.shared.uFocus,
        uDofStrength: fx.shared.uDofStrength,
        uMaxCoc: fx.shared.uMaxCoc,
        uTexel: { value: new Vector2() }
      },
      vertexShader: FS_VERTEX,
      fragmentShader: DOF_BLUR_FRAGMENT,
      depthTest: false,
      depthWrite: false,
      blending: NoBlending
    });
    this.quad = new FullScreenQuad(this.material);
  }

  /** @param {number} width @param {number} height */
  setSize(width, height) {
    this.rt.setSize(Math.max(2, Math.round(width / 2)), Math.max(2, Math.round(height / 2)));
  }

  /** @param {import('three').WebGLRenderer} renderer */
  render(renderer) {
    const fx = this.fx;
    const u = this.material.uniforms;
    u.tScene.value = fx.sceneRT.texture;
    u.tDepth.value = fx.sceneRT.depthTexture;
    u.uTexel.value.set(1 / fx.sceneRT.width, 1 / fx.sceneRT.height);
    renderer.setRenderTarget(this.rt);
    this.quad.render(renderer);
  }

  dispose() {
    this.rt.dispose();
    this.material.dispose();
    this.quad.dispose();
  }
}

/** Decompresses the scene HDR, applies AO and mixes in the DOF blur. */
class CombinePass extends Pass {
  /** @param {PostFX} fx */
  constructor(fx) {
    super();
    this.fx = fx;
    this.needsSwap = true;
    this.material = new ShaderMaterial({
      defines: {},
      uniforms: {
        tScene: { value: null },
        tAO: { value: null },
        tDof: { value: null },
        tDepth: { value: null },
        uDepthParams: fx.shared.uDepthParams,
        uProjInfo: fx.shared.uProjInfo,
        uProjOffset: fx.shared.uProjOffset,
        uFocus: fx.shared.uFocus,
        uDofStrength: fx.shared.uDofStrength,
        uMaxCoc: fx.shared.uMaxCoc,
        uAoStrength: { value: Config.render.ao.strength }
      },
      vertexShader: FS_VERTEX,
      fragmentShader: COMBINE_FRAGMENT,
      depthTest: false,
      depthWrite: false,
      blending: NoBlending
    });
    this.quad = new FullScreenQuad(this.material);
  }

  /**
   * @param {boolean} ao @param {boolean} dof
   */
  setFeatures(ao, dof) {
    const d = this.material.defines;
    const hadAo = 'USE_AO' in d;
    const hadDof = 'USE_DOF' in d;
    if (hadAo === ao && hadDof === dof) return;
    if (ao) d.USE_AO = '';
    else delete d.USE_AO;
    if (dof) d.USE_DOF = '';
    else delete d.USE_DOF;
    this.material.needsUpdate = true;
  }

  /**
   * @param {import('three').WebGLRenderer} renderer
   * @param {WebGLRenderTarget} writeBuffer
   */
  render(renderer, writeBuffer) {
    const fx = this.fx;
    const u = this.material.uniforms;
    u.tScene.value = fx.sceneRT.texture;
    u.tDepth.value = fx.sceneRT.depthTexture;
    u.tAO.value = fx.aoPass.texture;
    u.tDof.value = fx.dofPass.rt.texture;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.quad.render(renderer);
  }

  dispose() {
    this.material.dispose();
    this.quad.dispose();
  }
}

/** Final display-space pass: diffusion, CA, grade, vignette, grain. */
class FilmicFinishPass extends Pass {
  constructor() {
    super();
    this.needsSwap = true;
    this.material = new ShaderMaterial({
      defines: { USE_GRAIN: '', USE_CA: '' },
      uniforms: {
        tDiffuse: { value: null },
        uTexel: { value: new Vector2() },
        uTime: { value: 0 },
        uSoft: { value: 1 },
        uSoftRadius: { value: Config.render.softnessRadius },
        uVignette: { value: Config.render.film.vignette },
        uGrain: { value: Config.render.film.grain },
        uCA: { value: Config.render.film.chromaticAberration },
        uLift: { value: new Vector3(0.012, 0.012, 0.016) },
        uGamma: { value: new Vector3(1, 1, 1) },
        uGain: { value: new Vector3(1, 1, 1) },
        uSaturation: { value: 1 },
        uHighlightTint: { value: new Vector3(1.03, 1.0, 0.96) },
        uMono: { value: 0 },
        uTile: { value: new Float32Array([0, 0, 1, 1]) }
      },
      vertexShader: FS_VERTEX,
      fragmentShader: FINISH_FRAGMENT,
      depthTest: false,
      depthWrite: false,
      blending: NoBlending
    });
    this.quad = new FullScreenQuad(this.material);
  }

  /** @param {number} width @param {number} height */
  setSize(width, height) {
    this.material.uniforms.uTexel.value.set(1 / width, 1 / height);
  }

  /**
   * @param {import('three').WebGLRenderer} renderer
   * @param {WebGLRenderTarget} writeBuffer @param {WebGLRenderTarget} readBuffer
   */
  render(renderer, writeBuffer, readBuffer) {
    this.material.uniforms.tDiffuse.value = readBuffer.texture;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.quad.render(renderer);
  }

  dispose() {
    this.material.dispose();
    this.quad.dispose();
  }
}

const _c = new Color();

/**
 * The post-processing pipeline.
 */
export class PostFX {
  /**
   * @param {import('three').WebGLRenderer} renderer
   * @param {import('three').Scene} scene
   * @param {import('three').PerspectiveCamera} camera
   */
  constructor(renderer, scene, camera) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.width = 4;
    this.height = 4;
    this.time = 0;
    /** Active feature state (read by QualityManager/tests). */
    this.state = { msaa: 4, smaa: true, softness: 1, aoScale: 1, aoSamples: 10, dof: true, bloom: true, bloomScale: 1, grain: true, ca: true };
    this.focusTarget = 12;
    this.focusCurrent = 12;
    this.dofBoost = 1;
    /** Uniform objects shared between passes. */
    this.shared = {
      uDepthParams: { value: new Vector2() },
      uProjInfo: { value: new Vector2() },
      uProjOffset: { value: new Vector2() },
      uFar: { value: 500 },
      uFocus: { value: 12 },
      uDofStrength: { value: Config.render.dof.strength },
      uMaxCoc: { value: Config.render.dof.maxCoc }
    };
    this.sceneRT = null;
    this.composer = null;
  }

  /** Create render targets and passes. */
  init() {
    const size = this.renderer.getDrawingBufferSize(new Vector2());
    this.width = Math.max(4, size.x);
    this.height = Math.max(4, size.y);
    this._createSceneTarget(this.state.msaa);

    const buffer = new WebGLRenderTarget(this.width, this.height, { type: HalfFloatType, depthBuffer: false });
    this.composer = new EffectComposer(this.renderer, buffer);
    this.composer.setPixelRatio(1);
    this.composer.setSize(this.width, this.height);

    this.scenePass = new ScenePass(this);
    this.aoPass = new AOPass(this);
    this.dofPass = new DofBlurPass(this);
    this.combinePass = new CombinePass(this);
    this.bloomPass = new UnrealBloomPass(
      new Vector2(this.width, this.height),
      Config.render.bloom.strength,
      Config.render.bloom.radius,
      Config.render.bloom.threshold
    );
    // Two corrections so the pass behaves in a scene-linear HDR chain (see DECISIONS.md):
    //  - its composite sums five blurred mips whose weights always total 3, so the tints are set
    //    to 1/3 and "strength" becomes the real fraction of glow that is added;
    //  - its high-pass lets a pixel through whole once it is over the threshold, which turns a
    //    bright daytime sky into a white veil. Only the energy above the threshold glows here,
    //    through a soft knee, and very bright sources (the sun disc) are limited.
    for (const tint of this.bloomPass.bloomTintColors) tint.setScalar(1 / 3);
    const hp = this.bloomPass.materialHighPassFilter;
    hp.fragmentShader = BLOOM_HIGHPASS_FRAGMENT;
    hp.needsUpdate = true;
    this.bloomPass.highPassUniforms.smoothWidth.value = Config.render.bloom.knee;
    this.bloomPass.highPassUniforms.uMaxLuminance = { value: Config.render.bloom.maxLuminance };
    this.outputPass = new OutputPass();
    this.smaaPass = new SMAAPass();
    this.finishPass = new FilmicFinishPass();

    this.composer.addPass(this.scenePass);
    this.composer.addPass(this.aoPass);
    this.composer.addPass(this.dofPass);
    this.composer.addPass(this.combinePass);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(this.outputPass);
    this.composer.addPass(this.smaaPass);
    this.composer.addPass(this.finishPass);
    this._applyState();
    this.resize(this.width, this.height);
  }

  /** @param {number} samples MSAA sample count for the scene target */
  _createSceneTarget(samples) {
    if (this.sceneRT) {
      this.sceneRT.depthTexture.dispose();
      this.sceneRT.dispose();
    }
    const depthTexture = new DepthTexture(this.width, this.height, UnsignedIntType);
    this.sceneRT = new WebGLRenderTarget(this.width, this.height, {
      type: HalfFloatType,
      samples,
      depthBuffer: true,
      depthTexture,
      minFilter: LinearFilter,
      magFilter: LinearFilter
    });
    this.sceneRT.texture.name = 'PostFX.scene';
  }

  /** Push this.state into the passes. */
  _applyState() {
    const s = this.state;
    if (!this.composer) return;
    if (this.sceneRT.samples !== s.msaa) this._createSceneTarget(s.msaa);
    const aoOn = s.aoScale > 0;
    this.aoPass.enabled = aoOn;
    if (aoOn) {
      if (this.aoPass.scale !== s.aoScale) {
        this.aoPass.scale = s.aoScale;
        this.aoPass.setSize(this.width, this.height);
      }
      this.aoPass.setSamples(s.aoSamples || 8);
    }
    this.dofPass.enabled = s.dof;
    this.combinePass.setFeatures(aoOn, s.dof);
    this.bloomPass.enabled = s.bloom;
    this.smaaPass.enabled = s.smaa;
    const fm = this.finishPass.material;
    fm.uniforms.uSoft.value = s.softness;
    const hadGrain = 'USE_GRAIN' in fm.defines;
    const hadCA = 'USE_CA' in fm.defines;
    if (hadGrain !== s.grain || hadCA !== s.ca) {
      if (s.grain) fm.defines.USE_GRAIN = '';
      else delete fm.defines.USE_GRAIN;
      if (s.ca) fm.defines.USE_CA = '';
      else delete fm.defines.USE_CA;
      fm.needsUpdate = true;
    }
    this._sizeBloom();
  }

  _sizeBloom() {
    const k = this.state.bloomScale || 1;
    this.bloomPass.setSize(Math.max(8, Math.round(this.width * k)), Math.max(8, Math.round(this.height * k)));
  }

  /**
   * Apply a quality preset (object from Config.quality.presets) or a partial feature override.
   * @param {object} preset fields: msaa, smaa, softness, aoScale, aoSamples, dof, bloom, bloomScale, grain
   */
  setQuality(preset) {
    const s = this.state;
    for (const key of ['msaa', 'smaa', 'softness', 'aoScale', 'aoSamples', 'dof', 'bloom', 'bloomScale', 'grain', 'ca']) {
      if (preset[key] !== undefined) s[key] = preset[key];
    }
    this._applyState();
  }

  /**
   * Focus distance for depth of field (smoothed inside render()).
   * @param {number} distance metres from the camera
   * @param {boolean} [immediate] skip smoothing
   */
  setFocus(distance, immediate = false) {
    this.focusTarget = Math.min(Math.max(distance, 0.25), 400);
    if (immediate) this.focusCurrent = this.focusTarget;
  }

  /**
   * Scale the depth-of-field strength (photo mode aperture, mini-game close-ups).
   * @param {number} k multiplier, 1 = default
   */
  setDofBoost(k) {
    this.dofBoost = k;
  }

  /**
   * Colour grade parameters.
   * @param {{lift?:number[], gamma?:number[], gain?:number[], saturation?:number, highlightTint?:number[], mono?:number, vignette?:number, grain?:number}} p
   */
  setGrade(p) {
    const u = this.finishPass.material.uniforms;
    if (p.lift) u.uLift.value.fromArray(p.lift);
    if (p.gamma) u.uGamma.value.fromArray(p.gamma);
    if (p.gain) u.uGain.value.fromArray(p.gain);
    if (p.saturation !== undefined) u.uSaturation.value = p.saturation;
    if (p.highlightTint) u.uHighlightTint.value.fromArray(p.highlightTint);
    if (p.mono !== undefined) u.uMono.value = p.mono;
    if (p.vignette !== undefined) u.uVignette.value = p.vignette;
    if (p.grain !== undefined) u.uGrain.value = p.grain;
  }

  /**
   * Tell the finish pass which part of the whole picture this frame covers (photo tiles).
   * @param {number} x @param {number} y @param {number} w @param {number} h in global uv
   */
  setTile(x, y, w, h) {
    const t = this.finishPass.material.uniforms.uTile.value;
    t[0] = x;
    t[1] = y;
    t[2] = w;
    t[3] = h;
  }

  /**
   * Render one frame through the pipeline.
   * @param {number} dt seconds since the previous rendered frame (drives grain + focus smoothing)
   */
  render(dt) {
    this.time += dt;
    const cam = this.camera;
    const e = cam.projectionMatrix.elements;
    const sh = this.shared;
    sh.uDepthParams.value.set(e[10], e[14]);
    sh.uProjInfo.value.set(1 / e[0], 1 / e[5]);
    sh.uProjOffset.value.set(e[8], e[9]);
    sh.uFar.value = cam.far;
    const k = 1 - Math.exp(-6 * Math.min(dt, 0.1));
    this.focusCurrent += (this.focusTarget - this.focusCurrent) * (dt > 0 ? k : 1);
    sh.uFocus.value = this.focusCurrent;
    const resScale = this.height / 1080;
    sh.uDofStrength.value = Config.render.dof.strength * this.dofBoost * resScale;
    sh.uMaxCoc.value = Config.render.dof.maxCoc * Math.max(1, Math.sqrt(this.dofBoost)) * resScale;
    const fu = this.finishPass.material.uniforms;
    fu.uTime.value = this.time;
    const prevClear = this.renderer.getClearColor(_c).getHex();
    const prevAlpha = this.renderer.getClearAlpha();
    this.renderer.setClearColor(0x000000, 1);
    this.composer.render(dt);
    this.renderer.setClearColor(prevClear, prevAlpha);
  }

  /**
   * Resize all targets.
   * @param {number} w drawing-buffer width in pixels
   * @param {number} h drawing-buffer height in pixels
   */
  resize(w, h) {
    this.width = Math.max(4, Math.floor(w));
    this.height = Math.max(4, Math.floor(h));
    if (!this.composer) return;
    this.sceneRT.setSize(this.width, this.height);
    this.composer.setPixelRatio(1);
    this.composer.setSize(this.width, this.height);
    this.aoPass.setSize(this.width, this.height);
    this.dofPass.setSize(this.width, this.height);
    this.finishPass.setSize(this.width, this.height);
    this._sizeBloom();
  }

  /** Free every GPU resource owned by the pipeline. */
  dispose() {
    if (!this.composer) return;
    this.aoPass.dispose();
    this.dofPass.dispose();
    this.combinePass.dispose();
    this.bloomPass.dispose();
    this.outputPass.dispose();
    this.smaaPass.dispose();
    this.finishPass.dispose();
    this.composer.dispose();
    this.sceneRT.depthTexture.dispose();
    this.sceneRT.dispose();
    this.composer = null;
    this.sceneRT = null;
  }
}
