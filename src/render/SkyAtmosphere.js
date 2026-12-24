/**
 * SkyAtmosphere.js — physically based sky, soft clouds, image-based lighting and the
 * time-of-day colour script (spec 5.3).
 *
 * The analytic sky (three's Sky addon: Preetham scattering + soft volumetric-style clouds) is
 * rendered into a small HDR cube map that is refreshed one face at a time. The visible sky dome
 * samples that cube (cheap on integrated GPUs, and naturally soft), and the same cube feeds the
 * PMREM generator for reflections and ambient light, so lighting always matches the sky.
 */
import {
  BackSide,
  Color,
  CubeCamera,
  HalfFloatType,
  LinearFilter,
  Mesh,
  PMREMGenerator,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
  WebGLCubeRenderTarget
} from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { Config } from '../core/Config.js';
import { HDR_COMPRESS_GLSL } from './PostFX.js';

/**
 * Time-of-day keyframes. Colours are linear RGB. Every channel is interpolated smoothly
 * (Catmull-Rom on scalars) so adjacent hours never flicker.
 *
 * Light levels are calibrated against measurements of the sky cube (tools/measure in
 * TESTING.md): `sunI` is the sun irradiance, `env` scales the sky cube when it LIGHTS the scene
 * so that an up-facing surface receives `skyUp` (about a quarter of the sun, like a clear day),
 * and `sky` scales the same cube when it is LOOKED AT (the visible dome is shown brighter than
 * it lights, which keeps the sky airy without flattening the shadows).
 */
/** Mean albedo of the town's ground, used for the bounce light in the lower half of the IBL. */
const GROUND_ALBEDO = [0.24, 0.23, 0.19];
const KEYS = [
  {
    h: 5.4, sun: [1.0, 0.55, 0.32], sunI: 0.5, hemiSky: [0.42, 0.5, 0.68], hemiGround: [0.2, 0.19, 0.2], hemiI: 0.25,
    env: 0.2, skyUp: 0.12, fog: [0.6, 0.62, 0.72], fogK: 1.25, turb: 7, ray: 2.4, mie: 0.008, mieG: 0.8, cloud: 0.42, expo: 1.12,
    lift: [0.02, 0.02, 0.03], gamma: [1.0, 1.0, 1.02], gain: [0.98, 1.0, 1.04], sat: 0.94, tint: [1.02, 1.0, 0.98], sky: 0.5
  },
  {
    h: 7.0, sun: [1.0, 0.9, 0.78], sunI: 3.6, hemiSky: [0.55, 0.68, 0.9], hemiGround: [0.3, 0.29, 0.27], hemiI: 0.3,
    env: 0.13, skyUp: 0.28, fog: [0.7, 0.78, 0.88], fogK: 1.1, turb: 5, ray: 1.5, mie: 0.006, mieG: 0.8, cloud: 0.4, expo: 1.03,
    lift: [0.014, 0.016, 0.024], gamma: [1.0, 1.0, 1.02], gain: [0.98, 1.0, 1.03], sat: 0.96, tint: [1.02, 1.0, 0.97], sky: 0.45
  },
  {
    h: 9.5, sun: [1.0, 0.95, 0.88], sunI: 5.0, hemiSky: [0.55, 0.7, 0.95], hemiGround: [0.33, 0.31, 0.28], hemiI: 0.3,
    env: 0.112, skyUp: 0.34, fog: [0.7, 0.8, 0.92], fogK: 1.0, turb: 3.5, ray: 1.1, mie: 0.005, mieG: 0.8, cloud: 0.38, expo: 0.98,
    lift: [0.012, 0.012, 0.016], gamma: [1.0, 1.0, 1.0], gain: [1.0, 1.0, 1.0], sat: 1.0, tint: [1.03, 1.0, 0.96], sky: 0.42
  },
  {
    h: 12.0, sun: [1.0, 0.97, 0.92], sunI: 5.5, hemiSky: [0.55, 0.7, 0.97], hemiGround: [0.34, 0.32, 0.29], hemiI: 0.3,
    env: 0.111, skyUp: 0.36, fog: [0.7, 0.81, 0.94], fogK: 1.0, turb: 3, ray: 1.0, mie: 0.005, mieG: 0.8, cloud: 0.36, expo: 0.95,
    lift: [0.012, 0.012, 0.016], gamma: [1.0, 1.0, 1.0], gain: [1.0, 1.0, 1.0], sat: 1.0, tint: [1.03, 1.0, 0.96], sky: 0.42
  },
  {
    h: 15.0, sun: [1.0, 0.93, 0.82], sunI: 5.0, hemiSky: [0.56, 0.69, 0.93], hemiGround: [0.34, 0.31, 0.27], hemiI: 0.3,
    env: 0.108, skyUp: 0.34, fog: [0.74, 0.8, 0.9], fogK: 1.05, turb: 3.5, ray: 1.1, mie: 0.005, mieG: 0.8, cloud: 0.38, expo: 0.97,
    lift: [0.013, 0.012, 0.015], gamma: [1.0, 1.0, 1.0], gain: [1.0, 1.0, 0.99], sat: 1.0, tint: [1.04, 1.0, 0.95], sky: 0.42
  },
  {
    h: 16.5, sun: [1.0, 0.84, 0.64], sunI: 4.4, hemiSky: [0.6, 0.66, 0.86], hemiGround: [0.36, 0.3, 0.25], hemiI: 0.3,
    env: 0.123, skyUp: 0.3, fog: [0.84, 0.79, 0.76], fogK: 1.15, turb: 5, ray: 1.5, mie: 0.006, mieG: 0.82, cloud: 0.4, expo: 1.0,
    lift: [0.016, 0.012, 0.012], gamma: [1.0, 1.0, 0.99], gain: [1.02, 1.0, 0.96], sat: 1.03, tint: [1.06, 1.0, 0.92], sky: 0.45
  },
  {
    h: 18.0, sun: [1.0, 0.66, 0.38], sunI: 3.0, hemiSky: [0.66, 0.6, 0.72], hemiGround: [0.38, 0.28, 0.22], hemiI: 0.28,
    env: 0.16, skyUp: 0.22, fog: [0.93, 0.7, 0.55], fogK: 1.45, turb: 8, ray: 2.3, mie: 0.009, mieG: 0.84, cloud: 0.44, expo: 1.06,
    lift: [0.022, 0.012, 0.012], gamma: [1.0, 0.99, 0.98], gain: [1.05, 1.0, 0.92], sat: 1.06, tint: [1.08, 1.0, 0.9], sky: 0.5
  },
  {
    h: 18.5, sun: [1.0, 0.5, 0.3], sunI: 1.6, hemiSky: [0.62, 0.5, 0.66], hemiGround: [0.34, 0.23, 0.2], hemiI: 0.25,
    env: 0.2, skyUp: 0.16, fog: [0.86, 0.56, 0.5], fogK: 1.67, turb: 10, ray: 3.0, mie: 0.011, mieG: 0.86, cloud: 0.46, expo: 1.12,
    lift: [0.026, 0.012, 0.018], gamma: [1.0, 0.98, 0.98], gain: [1.06, 0.98, 0.94], sat: 1.05, tint: [1.08, 0.98, 0.92], sky: 0.55
  },
  {
    h: 19.2, sun: [1.0, 0.42, 0.3], sunI: 0.3, hemiSky: [0.4, 0.36, 0.56], hemiGround: [0.2, 0.15, 0.16], hemiI: 0.2,
    env: 0.25, skyUp: 0.1, fog: [0.52, 0.4, 0.5], fogK: 1.7, turb: 10, ray: 3.2, mie: 0.011, mieG: 0.86, cloud: 0.46, expo: 1.2,
    lift: [0.024, 0.014, 0.026], gamma: [1.0, 0.98, 1.0], gain: [1.02, 0.97, 1.0], sat: 0.98, tint: [1.04, 0.98, 0.96], sky: 0.55
  }
];

const SCALAR_KEYS = ['sunI', 'hemiI', 'env', 'skyUp', 'fogK', 'turb', 'ray', 'mie', 'mieG', 'cloud', 'expo', 'sat', 'sky'];
const VECTOR_KEYS = ['sun', 'hemiSky', 'hemiGround', 'fog', 'lift', 'gamma', 'gain', 'tint'];

/** Monotone cubic (Catmull-Rom) interpolation of one scalar between keys. */
function catmull(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  const v = 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
  // clamp overshoot so values stay between the two surrounding keys
  const lo = Math.min(p1, p2);
  const hi = Math.max(p1, p2);
  return v < lo ? lo : v > hi ? hi : v;
}

const DOME_VERTEX = /* glsl */ `
varying vec3 vDir;
void main() {
	vDir = position;
	vec4 p = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
	gl_Position = p.xyww; // always on the far plane
}
`;

const DOME_FRAGMENT = /* glsl */ `
uniform samplerCube tSky;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform float uSunDisc;
uniform float uIntensity;
uniform vec3 uBelow;
varying vec3 vDir;
${HDR_COMPRESS_GLSL}
void main() {
	vec3 dir = normalize( vDir );
	// the lower half of the cube holds ground bounce for lighting; what is seen below the
	// horizon is the horizon colour sinking into haze
	vec3 look = normalize( vec3( dir.x, max( dir.y, 0.006 ), dir.z ) );
	vec3 col = textureCube( tSky, look ).rgb * uIntensity;
	col = mix( col, uBelow, smoothstep( 0.0, -0.3, dir.y ) );
	float c = max( dot( dir, uSunDir ), 0.0 );
	// soft sun: a slightly enlarged disc with a smooth limb plus two glow lobes
	float disc = smoothstep( 0.99988, 0.99996, c );
	float glow = pow( c, 900.0 ) * 0.9 + pow( c, 90.0 ) * 0.10 + pow( c, 12.0 ) * 0.02;
	col += uSunColor * ( disc * 40.0 + glow * 1.3 ) * uSunDisc * step( -0.02, dir.y );
	gl_FragColor = vec4( qvCompress( col ), 1.0 );
}
`;

const GROUND_FRAGMENT = /* glsl */ `
uniform vec3 uColor;
void main() { gl_FragColor = vec4( uColor, 1.0 ); }
`;

/**
 * Sky, clouds, IBL and the colour script.
 */
export class SkyAtmosphere {
  /**
   * @param {import('three').WebGLRenderer} renderer
   * @param {import('three').Scene} scene main scene (receives the dome, fog and environment)
   */
  constructor(renderer, scene) {
    this.renderer = renderer;
    this.scene = scene;
    this.hours = 12;
    this.sunDir = new Vector3(0, 1, 0);
    this.sunColor = new Color(1, 1, 1);
    this.sunIntensity = 3;
    this.ambientColor = new Color(0.5, 0.6, 0.8);
    this.groundColor = new Color(0.3, 0.3, 0.3);
    this.hemiIntensity = 0.6;
    this.fogColor = new Color(0.7, 0.8, 0.9);
    this.fogDensity = 0.003;
    this.exposure = 1;
    /** Interpolated key values for the current hour. */
    this.params = {};
    for (const k of SCALAR_KEYS) this.params[k] = 0;
    for (const k of VECTOR_KEYS) this.params[k] = [0, 0, 0];
    /** 0 by day, 1 at deep dusk — drives lanterns and interior lights. */
    this.duskFactor = 0;
    this.cubeSize = 256;
    this._faceCursor = 0;
    this._facesPending = 0;
    this._lastGenHours = -99;
    this._lastEnvHours = -99;
    this._cloudClock = 0;
    /** When not null, clouds are drawn for this fixed clock value (deterministic captures). */
    this.cloudClockOverride = null;
    /** When not null, replaces the cloud coverage (0 = clear sky, used by the edge probe). */
    this.cloudCoverageOverride = null;
    this._refreshTimer = 0;
    this._envDirty = true;
    this._tmp = new Vector3();
  }

  /**
   * Build GPU resources.
   * @param {number} [cubeSize] sky cube face size
   */
  init(cubeSize = 256) {
    this.cubeSize = cubeSize;
    this.genScene = new Scene();
    this._createSky();
    // the lower hemisphere of the environment is the ground bounce, not sky
    this.groundMaterial = new ShaderMaterial({
      uniforms: { uColor: { value: new Color(0.3, 0.3, 0.3) } },
      vertexShader: 'void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
      fragmentShader: GROUND_FRAGMENT,
      side: BackSide
    });
    this.groundDome = new Mesh(new SphereGeometry(900, 24, 8, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5), this.groundMaterial);
    this.groundDome.position.y = -6;
    this.genScene.add(this.groundDome);

    this._createCube(cubeSize);
    this.pmrem = new PMREMGenerator(this.renderer);
    this.envTarget = null;

    this.domeMaterial = new ShaderMaterial({
      uniforms: {
        tSky: { value: this.cubeRT.texture },
        uSunDir: { value: this.sunDir },
        uSunColor: { value: new Color(1, 1, 1) },
        uSunDisc: { value: 1 },
        uIntensity: { value: 1 },
        uBelow: { value: new Color(0.7, 0.8, 0.9) }
      },
      vertexShader: DOME_VERTEX,
      fragmentShader: DOME_FRAGMENT,
      side: BackSide,
      depthWrite: false,
      fog: false
    });
    this.dome = new Mesh(new SphereGeometry(1, 32, 16), this.domeMaterial);
    this.dome.name = 'SkyDome';
    this.dome.frustumCulled = false;
    this.dome.renderOrder = 1000; // after opaque geometry: the depth test skips hidden sky
    this.dome.matrixAutoUpdate = false;
    this.dome.onBeforeRender = (_r, _s, camera) => {
      // keep the dome centred on whichever camera renders it
      this.dome.matrixWorld.makeScale(camera.far * 0.9, camera.far * 0.9, camera.far * 0.9);
      this.dome.matrixWorld.setPosition(camera.getWorldPosition(this._tmp));
    };
    this.scene.add(this.dome);
    this.update(this.hours, 0, true);
  }

  /** (Re)create the analytic sky generator; its cloud-noise texture is baked on first draw. */
  _createSky() {
    if (this.sky) {
      this.genScene.remove(this.sky);
      this.sky.dispose();
    }
    this.sky = new Sky();
    this.sky.scale.setScalar(2000);
    this.sky.material.uniforms.showSunDisc.value = 0;
    this.genScene.add(this.sky);
  }

  /** @param {number} size cube face size */
  _createCube(size) {
    if (this.cubeRT) this.cubeRT.dispose();
    this.cubeRT = new WebGLCubeRenderTarget(size, { type: HalfFloatType, generateMipmaps: false, minFilter: LinearFilter, magFilter: LinearFilter });
    this.cubeCamera = new CubeCamera(1, 4000, this.cubeRT);
    this._cubeInitialised = false;
    if (this.domeMaterial) this.domeMaterial.uniforms.tSky.value = this.cubeRT.texture;
  }

  /**
   * Change the sky cube resolution (quality presets).
   * @param {number} size face size in pixels
   */
  setCubeSize(size) {
    if (size === this.cubeSize || !this.sky) return;
    this.cubeSize = size;
    this._createCube(size);
    this.update(this.hours, 0, true);
  }

  /**
   * Sun direction for an hour of the day.
   * @param {number} hours
   * @param {Vector3} out
   * @returns {Vector3} unit vector pointing towards the sun
   */
  computeSunDirection(hours, out) {
    const t = Config.time;
    const theta = (hours - t.sunrise) / (t.sunset - t.sunrise);
    const el = ((t.maxSunElevationDeg * Math.PI) / 180) * Math.sin(Math.PI * Math.min(Math.max(theta, -0.05), 1.05));
    const az = Math.PI * theta; // east (+X) -> south (+Z) -> west (-X)
    const ce = Math.cos(el);
    return out.set(Math.cos(az) * ce, Math.sin(el), Math.sin(az) * ce).normalize();
  }

  /** Interpolate the key table into this.params. */
  _evaluate(hours) {
    const n = KEYS.length;
    let i = 0;
    while (i < n - 2 && hours > KEYS[i + 1].h) i++;
    const k1 = KEYS[i];
    const k2 = KEYS[i + 1];
    const k0 = KEYS[Math.max(i - 1, 0)];
    const k3 = KEYS[Math.min(i + 2, n - 1)];
    const t = Math.min(Math.max((hours - k1.h) / (k2.h - k1.h), 0), 1);
    const p = this.params;
    for (const key of SCALAR_KEYS) p[key] = catmull(k0[key], k1[key], k2[key], k3[key], t);
    for (const key of VECTOR_KEYS) {
      const out = p[key];
      for (let c = 0; c < 3; c++) out[c] = catmull(k0[key][c], k1[key][c], k2[key][c], k3[key][c], t);
    }
  }

  /**
   * Advance the atmosphere.
   * @param {number} timeOfDayHours current hour (float)
   * @param {number} [dt] seconds since the last call (cloud drift, refresh pacing)
   * @param {boolean} [force] refresh the sky cube and environment immediately
   */
  update(timeOfDayHours, dt = 0, force = false) {
    this.hours = timeOfDayHours;
    this._evaluate(timeOfDayHours);
    const p = this.params;
    this.computeSunDirection(timeOfDayHours, this.sunDir);
    this.sunColor.setRGB(p.sun[0], p.sun[1], p.sun[2]);
    // fade the direct light out as the sun reaches the horizon
    const horizonFade = Math.min(Math.max((this.sunDir.y + 0.02) / 0.1, 0), 1);
    this.sunIntensity = p.sunI * horizonFade;
    this.ambientColor.setRGB(p.hemiSky[0], p.hemiSky[1], p.hemiSky[2]);
    this.groundColor.setRGB(p.hemiGround[0], p.hemiGround[1], p.hemiGround[2]);
    this.hemiIntensity = p.hemiI;
    this.fogColor.setRGB(p.fog[0], p.fog[1], p.fog[2]);
    this.fogDensity = Config.render.fogDensityDay * Config.render.fogScale * p.fogK;
    this.exposure = p.expo;
    this.duskFactor = Math.min(Math.max((timeOfDayHours - 16.6) / 1.7, 0), 1);

    if (this.scene.fog) {
      this.scene.fog.color.copy(this.fogColor);
      this.scene.fog.density = this.fogDensity;
    }
    this.scene.environmentIntensity = p.env;

    if (!this.sky) return;
    const u = this.sky.material.uniforms;
    u.rayleigh.value = p.ray;
    // r188 deprecates the turbidity uniform: fold it into the Mie coefficient instead
    u.mieCoefficient.value = (p.mie * p.turb) / 2;
    u.mieDirectionalG.value = p.mieG;
    u.sunPosition.value.copy(this.sunDir);
    u.cloudCoverage.value = this.cloudCoverageOverride === null ? p.cloud : this.cloudCoverageOverride;
    u.cloudDensity.value = 0.42;
    u.cloudElevation.value = 0.55;
    this._cloudClock += dt;
    u.time.value = this.cloudClockOverride === null ? this._cloudClock : this.cloudClockOverride;
    // radiance leaving the sun-lit ground, in cube units (the cube is scaled by `env` when it lights)
    const kSun = (this.sunIntensity * Math.max(this.sunDir.y, 0)) / Math.PI;
    const kSky = p.skyUp / (0.2126 * p.hemiSky[0] + 0.7152 * p.hemiSky[1] + 0.0722 * p.hemiSky[2]);
    this.groundMaterial.uniforms.uColor.value.setRGB(
      (GROUND_ALBEDO[0] * (p.sun[0] * kSun + p.hemiSky[0] * kSky)) / p.env,
      (GROUND_ALBEDO[1] * (p.sun[1] * kSun + p.hemiSky[1] * kSky)) / p.env,
      (GROUND_ALBEDO[2] * (p.sun[2] * kSun + p.hemiSky[2] * kSky)) / p.env
    );

    const du = this.domeMaterial.uniforms;
    du.uSunColor.value.copy(this.sunColor);
    du.uSunDisc.value = horizonFade;
    du.uIntensity.value = p.sky;
    du.uBelow.value.copy(this.fogColor);

    // --- sky cube refresh: immediate when forced, otherwise one face per call
    this._refreshTimer += dt;
    const moved = Math.abs(timeOfDayHours - this._lastGenHours);
    if (force) {
      this._renderFaces(6);
      this._facesPending = 0;
      this._lastGenHours = timeOfDayHours;
      this._refreshTimer = 0;
      this._updateEnvironment();
    } else {
      if (this._facesPending === 0 && (moved > 0.02 || this._refreshTimer > 2.5)) {
        this._facesPending = 6;
        this._lastGenHours = timeOfDayHours;
        this._refreshTimer = 0;
      }
      if (this._facesPending > 0) {
        this._renderFaces(1);
        this._facesPending--;
        if (this._facesPending === 0 && (Math.abs(timeOfDayHours - this._lastEnvHours) > 0.12 || this._envDirty)) {
          this._updateEnvironment();
        }
      }
    }
  }

  /** @param {number} count number of cube faces to render now */
  _renderFaces(count) {
    const renderer = this.renderer;
    const prevTarget = renderer.getRenderTarget();
    const prevFace = renderer.getActiveCubeFace();
    const prevMip = renderer.getActiveMipmapLevel();
    if (!this._cubeInitialised) {
      this.cubeCamera.update(renderer, this.genScene);
      this._cubeInitialised = true;
    } else {
      const cams = this.cubeCamera.children;
      for (let n = 0; n < count; n++) {
        const face = this._faceCursor;
        this._faceCursor = (this._faceCursor + 1) % 6;
        renderer.setRenderTarget(this.cubeRT, face);
        renderer.render(this.genScene, cams[face]);
      }
    }
    renderer.setRenderTarget(prevTarget, prevFace, prevMip);
  }

  /** Rebuild the PMREM environment from the sky cube. */
  _updateEnvironment() {
    this.envTarget = this.pmrem.fromCubemap(this.cubeRT.texture, this.envTarget);
    this.scene.environment = this.envTarget.texture;
    this._lastEnvHours = this.hours;
    this._envDirty = false;
  }

  /** Call after a WebGL context restore: all cached sky renders are gone. */
  invalidate() {
    this._createSky();
    this._cubeInitialised = false;
    this._envDirty = true;
    this.update(this.hours, 0, true);
  }

  /** @returns {Vector3} unit vector towards the sun (do not modify) */
  getSunDirection() {
    return this.sunDir;
  }

  /** @returns {Color} ambient (sky hemisphere) colour */
  getAmbientColor() {
    return this.ambientColor;
  }

  /** @returns {object} colour-grade parameters for PostFX.setGrade */
  getGrade() {
    const p = this.params;
    return { lift: p.lift, gamma: p.gamma, gain: p.gain, saturation: p.sat, highlightTint: p.tint };
  }

  /** Free GPU resources. */
  dispose() {
    if (!this.sky) return;
    this.scene.remove(this.dome);
    this.dome.geometry.dispose();
    this.domeMaterial.dispose();
    this.sky.dispose();
    this.groundDome.geometry.dispose();
    this.groundMaterial.dispose();
    this.cubeRT.dispose();
    if (this.envTarget) this.envTarget.dispose();
    this.pmrem.dispose();
    this.scene.environment = null;
    this.sky = null;
  }
}
