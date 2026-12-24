/**
 * LightingRig.js — sun (with a soft shadow that follows the player), hemisphere fill,
 * and a fixed pool of interior point lights (spec 5.4).
 */
import { Color, DirectionalLight, HemisphereLight, PointLight, ShaderChunk, Vector3 } from 'three';
import { Config } from '../core/Config.js';

const MAX_INTERIOR = 4;
let shadowPatchInstalled = false;

/**
 * Patch three's shadow shader chunks (idempotent, before any material compiles):
 *  - configurable number of Vogel-disk PCF taps (QV_SHADOW_TAPS) for smoother penumbrae,
 *  - receiver-plane depth bias, so the wide filter needs almost no constant bias (no acne and
 *    no peter-panning),
 *  - the dynamic shadow fades into the baked sun visibility (qvFarShadow) at the edge of the
 *    shadow box, so distant buildings keep their (baked) shadows and nothing is lit twice.
 * @returns {boolean} true when the PCF block was found and replaced
 */
export function installShadowFilterPatch() {
  if (shadowPatchInstalled) return true;
  shadowPatchInstalled = true;
  let ok = true;

  // global baked-visibility term; materials with baked data assign it at the top of main()
  ShaderChunk.lights_pars_begin = 'float qvFarShadow = 1.0;\n' + ShaderChunk.lights_pars_begin;

  const pcf = /shadow = \(\s*texture\( shadowMap, vec3\( shadowCoord\.xy \+ vogelDiskSample\( 0, 5, phi \) \* radius, shadowCoord\.z \) \) \+[\s\S]*?\) \* 0\.2;/;
  let src = ShaderChunk.shadowmap_pars_fragment;
  if (pcf.test(src)) {
    src = src.replace(
      pcf,
      `shadow = 0.0;
				for ( int qvI = 0; qvI < QV_SHADOW_TAPS; qvI ++ ) {
					vec2 qvOff = vogelDiskSample( qvI, QV_SHADOW_TAPS, phi ) * radius;
					shadow += texture( shadowMap, vec3( shadowCoord.xy + qvOff, shadowCoord.z + dot( qvOff, qvGrad ) ) );
				}
				shadow /= float( QV_SHADOW_TAPS );
				vec2 qvEdge = abs( shadowCoord.xy - 0.5 ) * 2.0;
				shadow = mix( shadow, qvFarShadow, smoothstep( 0.8, 0.98, max( qvEdge.x, qvEdge.y ) ) );

			} else {

				shadow = qvFarShadow;`
    );
    // Receiver-plane depth bias: every tap is compared with the depth the receiving surface
    // itself has under that tap, so the wide soft filter cannot self-shadow sloped surfaces
    // (derivatives are taken before the branch; they are clamped because they explode on edges).
    const fn = src.indexOf('float getShadow( sampler2DShadow shadowMap');
    const anchor = src.indexOf('bool inFrustum', fn);
    if (fn >= 0 && anchor > fn) {
      src =
        src.slice(0, anchor) +
        `vec3 qvDx = dFdx( shadowCoord.xyz );
			vec3 qvDy = dFdy( shadowCoord.xyz );
			float qvDet = qvDx.x * qvDy.y - qvDx.y * qvDy.x;
			vec2 qvGrad = abs( qvDet ) > 1e-14
				? clamp( vec2( qvDy.y * qvDx.z - qvDx.y * qvDy.z, qvDx.x * qvDy.z - qvDy.x * qvDx.z ) / qvDet, - QV_SHADOW_MAX_SLOPE, QV_SHADOW_MAX_SLOPE )
				: vec2( 0.0 );

			` +
        src.slice(anchor);
    } else {
      ok = false;
    }
    src = '#ifndef QV_SHADOW_TAPS\n\t#define QV_SHADOW_TAPS 8\n#endif\n#define QV_SHADOW_MAX_SLOPE 1.5\n' + src;
    ShaderChunk.shadowmap_pars_fragment = src;
  } else {
    ok = false;
  }

  // when a light has no shadow map (shadows off), still apply the baked sun visibility
  const dirShadowEnd = /(directLight\.color \*= \( directLight\.visible && receiveShadow \) \? getShadow\( directionalShadowMap\[ i \][^;]*;\s*#endif)/;
  const lf = ShaderChunk.lights_fragment_begin;
  if (dirShadowEnd.test(lf)) {
    ShaderChunk.lights_fragment_begin = lf.replace(
      dirShadowEnd,
      `$1
		#if ! defined( USE_SHADOWMAP ) || ( UNROLLED_LOOP_INDEX >= NUM_DIR_LIGHT_SHADOWS )
		directLight.color *= qvFarShadow;
		#endif`
    );
  } else {
    ok = false;
  }
  return ok;
}

/**
 * @typedef {object} InteriorLight
 * @property {string} id
 * @property {Vector3} position
 * @property {Color} color
 * @property {number} intensity candela-like intensity at full level
 * @property {number} distance cutoff distance in metres
 * @property {number} level 0..1 current fade level (animated by gameplay)
 * @property {boolean} duskOnly scale by the dusk factor
 * @property {number} _dist2 scratch: squared distance to the focus point
 */

/**
 * The dynamic light rig.
 */
export class LightingRig {
  /**
   * @param {import('three').Scene} scene
   * @param {import('three').WebGLRenderer} renderer
   * @param {import('./SkyAtmosphere.js').SkyAtmosphere} sky
   */
  constructor(scene, renderer, sky) {
    this.scene = scene;
    this.renderer = renderer;
    this.sky = sky;
    /** @type {InteriorLight[]} */
    this.interior = [];
    /** @type {InteriorLight[]} */
    this.activeInterior = [];
    this._candidates = [];
    this.shadowEnabled = true;
    this.shadowEvery = 1;
    this.shadowMapSize = 2048;
    this.boxSize = Config.render.shadowBoxSize;
    this._focus = new Vector3();
    this._right = new Vector3();
    this._up = new Vector3();
    this._center = new Vector3();
    this._worldUp = new Vector3(0, 1, 0);
    this._frame = 0;
  }

  /** Create the lights. */
  init() {
    this.sun = new DirectionalLight(0xffffff, 3);
    this.sun.name = 'Sun';
    this.sun.castShadow = true;
    const sh = this.sun.shadow;
    sh.mapSize.set(this.shadowMapSize, this.shadowMapSize);
    sh.bias = Config.render.shadowBias;
    sh.normalBias = Config.render.shadowNormalBias;
    sh.radius = Config.render.shadowRadius;
    const half = this.boxSize / 2;
    sh.camera.left = -half;
    sh.camera.right = half;
    sh.camera.top = half;
    sh.camera.bottom = -half;
    sh.camera.near = 20;
    sh.camera.far = 240;
    sh.camera.updateProjectionMatrix();
    this.scene.add(this.sun);
    this.scene.add(this.sun.target);

    this.hemi = new HemisphereLight(0xffffff, 0x444444, 0.6);
    this.hemi.name = 'SkyFill';
    this.scene.add(this.hemi);

    this.pool = [];
    for (let i = 0; i < MAX_INTERIOR; i++) {
      const p = new PointLight(0xffc890, 0, 9, 2);
      p.name = `Interior${i}`;
      p.castShadow = false;
      this.scene.add(p);
      this.pool.push(p);
    }
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;
  }

  /**
   * Register a small local light (cafe lamp, lantern...). At most four are active at once.
   * @param {{id:string, position:Vector3, color?:number, intensity?:number, distance?:number, level?:number, duskOnly?:boolean}} desc
   * @returns {InteriorLight}
   */
  registerInteriorLight(desc) {
    const light = {
      id: desc.id,
      position: desc.position.clone(),
      color: new Color(desc.color !== undefined ? desc.color : 0xffc890),
      intensity: desc.intensity !== undefined ? desc.intensity : 6,
      distance: desc.distance !== undefined ? desc.distance : 9,
      level: desc.level !== undefined ? desc.level : 1,
      duskOnly: !!desc.duskOnly,
      _dist2: 0
    };
    this.interior.push(light);
    return light;
  }

  /** @param {string} id */
  removeInteriorLight(id) {
    const i = this.interior.findIndex((l) => l.id === id);
    if (i >= 0) this.interior.splice(i, 1);
  }

  /**
   * Assign the pooled point lights.
   * @param {InteriorLight[]} list lights to show (extra entries beyond four are ignored)
   */
  setActiveInteriorLights(list) {
    this.activeInterior.length = 0;
    const dusk = this.sky.duskFactor;
    for (let i = 0; i < MAX_INTERIOR; i++) {
      const p = this.pool[i];
      const l = list[i];
      if (l) {
        this.activeInterior.push(l);
        p.position.copy(l.position);
        p.color.copy(l.color);
        p.distance = l.distance;
        p.intensity = l.intensity * l.level * (l.duskOnly ? dusk : 1);
      } else {
        p.intensity = 0;
      }
    }
  }

  /**
   * Shadow quality.
   * @param {{shadows?:string, shadowMapSize?:number, shadowEveryNFrames?:number}} preset
   */
  setShadowQuality(preset) {
    if (preset.shadows !== undefined) this.shadowEnabled = preset.shadows !== 'off';
    if (preset.shadowEveryNFrames !== undefined) this.shadowEvery = Math.max(1, preset.shadowEveryNFrames);
    if (preset.shadowMapSize !== undefined && preset.shadowMapSize !== this.shadowMapSize) {
      this.shadowMapSize = preset.shadowMapSize;
      const sh = this.sun.shadow;
      sh.mapSize.set(this.shadowMapSize, this.shadowMapSize);
      if (sh.map) {
        sh.map.dispose();
        sh.map = null;
      }
    }
    this._applyShadowToggle();
    this.renderer.shadowMap.needsUpdate = true;
  }

  _applyShadowToggle() {
    const on = this.shadowEnabled && this.sky.sunIntensity > 0.02;
    if (this.sun.castShadow !== on) {
      this.sun.castShadow = on;
      this.renderer.shadowMap.needsUpdate = true;
    }
  }

  /**
   * Per-step update: light colours from the sky, interior light selection.
   * @param {number} _timeOfDay hours (the values come from SkyAtmosphere, already updated)
   * @param {Vector3} focus player/camera position
   */
  update(_timeOfDay, focus) {
    const sky = this.sky;
    this.sun.color.copy(sky.sunColor);
    this.sun.intensity = sky.sunIntensity;
    this.hemi.color.copy(sky.ambientColor);
    this.hemi.groundColor.copy(sky.groundColor);
    this.hemi.intensity = sky.hemiIntensity;
    this._focus.copy(focus);
    this._applyShadowToggle();

    // choose the nearest visible interior lights
    const cand = this._candidates;
    cand.length = 0;
    const dusk = sky.duskFactor;
    for (let i = 0; i < this.interior.length; i++) {
      const l = this.interior[i];
      if (l.level * (l.duskOnly ? dusk : 1) <= 0.002) continue;
      l._dist2 = l.position.distanceToSquared(focus);
      cand.push(l);
    }
    if (cand.length > MAX_INTERIOR) cand.sort((a, b) => a._dist2 - b._dist2);
    this.setActiveInteriorLights(cand);
  }

  /**
   * Call right before rendering: moves the shadow box with the player (texel-snapped, so
   * shadow edges do not swim) and schedules the shadow map refresh.
   * @param {boolean} [force] refresh the shadow map this frame regardless of throttling
   */
  beforeRender(force = false) {
    this._frame++;
    if (!force && this._frame % this.shadowEvery !== 0) return;
    const d = this.sky.getSunDirection();
    this._right.crossVectors(this._worldUp, d);
    if (this._right.lengthSq() < 1e-6) this._right.set(1, 0, 0);
    this._right.normalize();
    this._up.crossVectors(d, this._right).normalize();
    const texel = this.boxSize / this.shadowMapSize;
    const cx = Math.round(this._focus.dot(this._right) / texel) * texel;
    const cy = Math.round(this._focus.dot(this._up) / texel) * texel;
    const cz = this._focus.dot(d);
    this._center.set(0, 0, 0).addScaledVector(this._right, cx).addScaledVector(this._up, cy).addScaledVector(d, cz);
    this.sun.position.copy(this._center).addScaledVector(d, 120);
    this.sun.target.position.copy(this._center);
    this.sun.updateMatrixWorld();
    this.sun.target.updateMatrixWorld();
    if (this.sun.castShadow) this.renderer.shadowMap.needsUpdate = true;
  }

  /** Remove the lights and free the shadow map. */
  dispose() {
    if (!this.sun) return;
    this.scene.remove(this.sun, this.sun.target, this.hemi, ...this.pool);
    this.sun.dispose();
    this.hemi.dispose();
    for (const p of this.pool) p.dispose();
    this.interior.length = 0;
    this.sun = null;
  }
}
