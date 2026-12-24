/**
 * MaterialLibrary.js — every surface material of the game (spec 5.5).
 * Only MeshStandardMaterial / MeshPhysicalMaterial are used for surfaces.
 *
 * All static-world materials share one shader patch that adds:
 *   - baked vertex lighting (attribute `bake`: ao, sun visibility morning/noon/evening),
 *   - a low-frequency world-space tone variation that breaks up texture tiling.
 */
import { Color, DataTexture, DoubleSide, LinearFilter, MeshStandardMaterial, RepeatWrapping, RGBAFormat, UnsignedByteType, Vector2, Vector3 } from 'three';
import { fbm } from '../core/Rng.js';
import { MATERIAL_DEFS as DEFS } from './MaterialDefs.js';
import { TextureFactory } from './TextureFactory.js';

const BAKE_VERTEX_PARS = /* glsl */ `
#ifdef QV_BAKE
	attribute vec4 bake;
	varying vec4 vQvBake;
#endif
varying vec3 vQvWorldPos;
`;

const BAKE_VERTEX_MAIN = /* glsl */ `
#ifdef QV_BAKE
	vQvBake = bake;
#endif
{
	vec4 qvWp = vec4( transformed, 1.0 );
	#ifdef USE_INSTANCING
		qvWp = instanceMatrix * qvWp;
	#endif
	vQvWorldPos = ( modelMatrix * qvWp ).xyz;
}
`;

const BAKE_FRAGMENT_PARS = /* glsl */ `
#ifdef QV_BAKE
	varying vec4 vQvBake;
	uniform vec3 uBakeWeights;
#endif
varying vec3 vQvWorldPos;
uniform sampler2D uMacro;
uniform float uMacroStrength;
`;

/**
 * Owns every surface material.
 */
export class MaterialLibrary {
  /**
   * @param {{seed?: number, textureSize?: number}} [opts]
   */
  constructor(opts = {}) {
    this.textures = new TextureFactory(opts.seed || 7, opts.textureSize || 512);
    /** @type {Map<string, MeshStandardMaterial>} */
    this.materials = new Map();
    /** @type {MeshStandardMaterial[]} materials registered from other systems (foliage, NPCs...) */
    this.external = [];
    this.shadowTaps = 8;
    this.duskFactor = 0;
    /** Uniforms shared by every patched material. */
    this.shared = {
      uBakeWeights: { value: new Vector3(0, 1, 0) },
      uMacro: { value: null },
      uMacroStrength: { value: 0.16 }
    };
    this._duskMaterials = [];
  }

  /** Build the shared lookup textures. */
  init() {
    const n = 64;
    const data = new Uint8Array(n * n * 4);
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const i = (y * n + x) * 4;
        data[i] = fbm(x / n, y / n, 4, 3, 91) * 255;
        data[i + 1] = fbm(x / n, y / n, 12, 2, 37) * 255;
        data[i + 2] = fbm(x / n, y / n, 2, 2, 53) * 255;
        data[i + 3] = 255;
      }
    }
    const tex = new DataTexture(data, n, n, RGBAFormat, UnsignedByteType);
    tex.wrapS = RepeatWrapping;
    tex.wrapT = RepeatWrapping;
    tex.magFilter = LinearFilter;
    tex.minFilter = LinearFilter;
    tex.needsUpdate = true;
    this.macroTexture = tex;
    this.shared.uMacro.value = tex;
  }

  /**
   * Names of all defined materials.
   * @returns {string[]}
   */
  names() {
    return Object.keys(DEFS);
  }

  /**
   * Texture tiling (tiles per metre) for a material; geometry builders scale their UVs by it.
   * @param {string} name
   * @returns {number[]} [u, v]
   */
  uvScale(name) {
    const def = DEFS[name];
    return def && def.uv ? def.uv : [1, 1];
  }

  /**
   * Get (and lazily create) a material.
   * @param {string} name key of the definition table
   * @param {boolean} [dynamic] variant for moving objects: no baked vertex lighting
   *        (the mesh needs no `bake` attribute) and no world-space tone variation
   * @returns {MeshStandardMaterial}
   */
  get(name, dynamic = false) {
    const key = dynamic ? `${name}:dyn` : name;
    let m = this.materials.get(key);
    if (m) return m;
    const def = DEFS[name];
    if (!def) throw new Error(`MaterialLibrary: unknown material "${name}"`);
    m = new MeshStandardMaterial({ name: key });
    m.color = new Color().setRGB(def.color[0], def.color[1], def.color[2]);
    if (def.tex) {
      const set = this.textures.get(def.tex);
      m.map = set.map;
      m.normalMap = set.normalMap;
      m.normalScale = new Vector2(def.normal || 1, def.normal || 1);
      m.roughnessMap = set.ormMap;
      m.metalnessMap = set.ormMap;
      m.aoMap = set.ormMap;
      m.roughness = def.rough !== undefined ? def.rough : 1;
      m.metalness = 1; // scaled by the map's blue channel
    } else {
      m.roughness = def.rough !== undefined ? def.rough : 0.8;
      m.metalness = def.metal !== undefined ? def.metal : 0;
    }
    m.envMapIntensity = def.env !== undefined ? def.env : 0.6;
    if (def.vertexColors) m.vertexColors = true;
    if (def.side === 'double') m.side = DoubleSide;
    if (def.emissive) {
      m.emissive = new Color().setRGB(def.emissive[0], def.emissive[1], def.emissive[2]);
      m.emissiveIntensity = 0;
      m.userData.emissiveDusk = def.emissiveDusk || 1;
      this._duskMaterials.push(m);
    }
    this.patch(m, { bake: !dynamic });
    this.materials.set(key, m);
    return m;
  }

  /**
   * Apply the shared static-world shader patch to a material.
   * @param {MeshStandardMaterial} material
   * @param {{bake?: boolean, extraKey?: string, onCompile?: (shader: object) => void}} [opts]
   *        bake: the mesh has the `bake` vertex attribute; onCompile: further shader edits
   * @returns {MeshStandardMaterial} the same material
   */
  patch(material, opts = {}) {
    const shared = this.shared;
    const bake = opts.bake !== false;
    material.defines = material.defines || {};
    if (bake) material.defines.QV_BAKE = '';
    material.defines.QV_SHADOW_TAPS = this.shadowTaps;
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uBakeWeights = shared.uBakeWeights;
      shader.uniforms.uMacro = shared.uMacro;
      shader.uniforms.uMacroStrength = shared.uMacroStrength;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\n' + BAKE_VERTEX_PARS)
        .replace('#include <project_vertex>', '#include <project_vertex>\n' + BAKE_VERTEX_MAIN);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\n' + BAKE_FRAGMENT_PARS)
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
	#ifdef QV_BAKE
	{
		vec3 qvM = texture2D( uMacro, vQvWorldPos.xz * 0.023 + vQvWorldPos.y * 0.011 ).rgb;
		diffuseColor.rgb *= 1.0 + ( qvM.r * 0.65 + qvM.g * 0.35 - 0.5 ) * 2.0 * uMacroStrength;
		qvFarShadow = clamp( dot( vQvBake.yzw, uBakeWeights ), 0.0, 1.0 );
	}
	#endif`
        )
        .replace(
          '#include <aomap_fragment>',
          `#include <aomap_fragment>
	#ifdef QV_BAKE
		reflectedLight.indirectDiffuse *= vQvBake.x;
		reflectedLight.indirectSpecular *= mix( 1.0, vQvBake.x, 0.75 );
	#endif`
        );
      if (opts.onCompile) opts.onCompile(shader);
    };
    material.customProgramCacheKey = () => `qv-static-${bake ? 'b' : 'n'}-${opts.extraKey || ''}`;
    return material;
  }

  /**
   * Register a material created elsewhere so quality changes reach it too.
   * @param {MeshStandardMaterial} material
   * @returns {MeshStandardMaterial}
   */
  register(material) {
    this.external.push(material);
    material.defines = material.defines || {};
    material.defines.QV_SHADOW_TAPS = this.shadowTaps;
    return material;
  }

  /**
   * Blend weights of the three baked sun-visibility terms and dusk-driven emissives.
   * @param {number} hours time of day
   * @param {number} duskFactor 0..1
   */
  update(hours, duskFactor) {
    // morning key at 8h, noon at 12h, evening at 16.5h
    const w = this.shared.uBakeWeights.value;
    if (hours <= 8) w.set(1, 0, 0);
    else if (hours < 12) w.set(1 - (hours - 8) / 4, (hours - 8) / 4, 0);
    else if (hours < 16.5) w.set(0, 1 - (hours - 12) / 4.5, (hours - 12) / 4.5);
    else w.set(0, 0, 1);
    if (duskFactor !== this.duskFactor) {
      this.duskFactor = duskFactor;
      for (const m of this._duskMaterials) m.emissiveIntensity = m.userData.emissiveDusk * duskFactor;
    }
  }

  /**
   * Apply quality-dependent material settings.
   * @param {{anisotropy?: number, shadowTaps?: number}} preset
   */
  applyQuality(preset) {
    if (preset.anisotropy !== undefined) this.textures.setAnisotropy(preset.anisotropy);
    if (preset.shadowTaps !== undefined && preset.shadowTaps !== this.shadowTaps) {
      this.shadowTaps = preset.shadowTaps;
      const all = [...this.materials.values(), ...this.external];
      for (const m of all) {
        m.defines.QV_SHADOW_TAPS = this.shadowTaps;
        m.needsUpdate = true;
      }
    }
  }

  /** Free materials and textures. */
  dispose() {
    for (const m of this.materials.values()) m.dispose();
    for (const m of this.external) m.dispose();
    this.materials.clear();
    this.external.length = 0;
    this._duskMaterials.length = 0;
    this.textures.dispose();
    if (this.macroTexture) this.macroTexture.dispose();
  }
}
