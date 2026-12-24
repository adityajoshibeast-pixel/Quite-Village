/**
 * Foliage.js — soft-edged foliage cards (alpha-to-coverage), the shared global wind
 * function, and near-player grass (spec 5.6).
 */
import {
  Color,
  DoubleSide,
  Euler,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  MeshStandardMaterial,
  PlaneGeometry,
  Quaternion,
  Vector2,
  Vector3
} from 'three';

/** Uniforms shared by everything that moves with the wind. */
export const windUniforms = {
  uWindTime: { value: 0 },
  uWindDir: { value: new Vector2(0.86, 0.5) },
  uWindStrength: { value: 1.0 },
  uSunDirView: { value: new Vector3(0, 1, 0) }
};

/** GLSL version of wind(): returns the horizontal wind vector at a world position. */
export const WIND_GLSL = /* glsl */ `
uniform float uWindTime;
uniform vec2 uWindDir;
uniform float uWindStrength;
float qvWindAmount( vec2 p, float t ) {
	float d = dot( p, uWindDir );
	float c = dot( p, vec2( - uWindDir.y, uWindDir.x ) );
	float a = sin( d * 0.07 - t * 0.6 );
	float b = sin( c * 0.13 + t * 0.37 + a );
	float e = sin( d * 0.31 - t * 1.7 );
	return uWindStrength * ( 0.55 + 0.3 * a + 0.1 * b + 0.05 * e );
}
vec2 qvWind( vec2 p, float t ) {
	return uWindDir * qvWindAmount( p, t );
}
`;

/**
 * The one global wind function (spec 5.6): gusts travelling along the wind direction.
 * Mirrors qvWind() in WIND_GLSL exactly.
 * @param {number} x world x
 * @param {number} z world z
 * @param {number} t wind clock in seconds
 * @param {{x:number, y:number}} out receives the horizontal wind vector (x, z -> y)
 * @returns {{x:number, y:number}} out
 */
export function wind(x, z, t, out) {
  const dir = windUniforms.uWindDir.value;
  const d = x * dir.x + z * dir.y;
  const c = -x * dir.y + z * dir.x;
  const a = Math.sin(d * 0.07 - t * 0.6);
  const b = Math.sin(c * 0.13 + t * 0.37 + a);
  const e = Math.sin(d * 0.31 - t * 1.7);
  const amount = windUniforms.uWindStrength.value * (0.55 + 0.3 * a + 0.1 * b + 0.05 * e);
  out.x = dir.x * amount;
  out.y = dir.y * amount;
  return out;
}

const CARD_VERTEX_PARS = /* glsl */ `
attribute vec3 aCenter; // crown centre: LOD distance + soft spherical normals
attribute vec3 aLod;    // x: near edge of the LOD band, y: far edge, z: random phase
${WIND_GLSL}
`;

const CARD_PROJECT = /* glsl */ `
vec4 mvPosition = vec4( transformed, 1.0 );
vec3 qvCardCentre = vec3( 0.0 );
#ifdef USE_INSTANCING
	mvPosition = instanceMatrix * mvPosition;
	qvCardCentre = instanceMatrix[ 3 ].xyz;
#endif
// shader LOD: a card is only shown inside its distance band, shrinking smoothly at the edges
float qvDist = distance( cameraPosition, aCenter );
float qvVis = smoothstep( aLod.x - 4.0, aLod.x, qvDist ) * ( 1.0 - smoothstep( aLod.y, aLod.y + 4.0, qvDist ) );
mvPosition.xyz = mix( qvCardCentre, mvPosition.xyz, qvVis );
// wind: the whole cluster leans with the gust, each card flutters a little
vec2 qvW = qvWind( qvCardCentre.xz, uWindTime );
float qvFl = sin( uWindTime * 2.3 + aLod.z * 6.2831 + position.x * 2.0 ) * uWindStrength;
mvPosition.xz += qvW * 0.07 + uWindDir * qvFl * 0.018;
mvPosition.y += qvFl * 0.012;
mvPosition = modelViewMatrix * mvPosition;
gl_Position = projectionMatrix * mvPosition;
if ( qvVis < 0.004 ) gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 );
`;

const CARD_NORMAL = /* glsl */ `
#include <defaultnormal_vertex>
{
	// shade the card like a puff of the crown instead of a flat plane
	vec3 qvC = vec3( 0.0 );
	#ifdef USE_INSTANCING
		qvC = instanceMatrix[ 3 ].xyz;
	#endif
	vec3 qvN = normalize( qvC - aCenter + vec3( 0.0, 0.6, 0.0 ) );
	transformedNormal = normalize( ( viewMatrix * vec4( qvN, 0.0 ) ).xyz );
}
`;

/**
 * Foliage card batches.
 */
export class Foliage {
  /**
   * @param {import('three').Scene} scene
   * @param {import('./MaterialLibrary.js').MaterialLibrary} materials
   */
  constructor(scene, materials) {
    this.scene = scene;
    this.materials = materials;
    /** @type {Map<string, {material: MeshStandardMaterial, items: object[], mesh: InstancedMesh|null}>} */
    this.batches = new Map();
    this.msaa = true;
    this._m = new Matrix4();
    this._q = new Quaternion();
    this._s = new Vector3();
    this._p = new Vector3();
    this._c = new Color();
    this._e = new Vector3();
    this._eu = new Euler();
    this.instanceCount = 0;
  }

  /**
   * Material for alpha cards: alpha-to-coverage (soft edges with MSAA), wrap lighting and wind.
   * @param {string} texName TextureFactory card name ('blossomCard', 'leafCard', 'reedCard')
   * @param {{wrap?: number, roughness?: number}} [opts]
   * @returns {MeshStandardMaterial}
   */
  createCardMaterial(texName, opts = {}) {
    const set = this.materials.textures.get(texName);
    const m = new MeshStandardMaterial({
      name: `card:${texName}`,
      map: set.map,
      roughness: opts.roughness !== undefined ? opts.roughness : 0.85,
      metalness: 0,
      side: DoubleSide,
      alphaTest: 0.38,
      alphaToCoverage: this.msaa
    });
    m.envMapIntensity = 0.7;
    const wrap = opts.wrap !== undefined ? opts.wrap : 0.55;
    m.defines = { QV_SHADOW_TAPS: 5 };
    m.onBeforeCompile = (shader) => {
      shader.uniforms.uWindTime = windUniforms.uWindTime;
      shader.uniforms.uWindDir = windUniforms.uWindDir;
      shader.uniforms.uWindStrength = windUniforms.uWindStrength;
      shader.uniforms.uSunDirView = windUniforms.uSunDirView;
      shader.uniforms.uWrap = { value: wrap };
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\n' + CARD_VERTEX_PARS)
        .replace('#include <defaultnormal_vertex>', CARD_NORMAL)
        .replace('#include <project_vertex>', CARD_PROJECT);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform vec3 uSunDirView;\nuniform float uWrap;')
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
	// spherical normal on both faces, bent towards the sun: cheap translucency ("wrap" light)
	normal = normalize( normalize( vNormal ) + uSunDirView * uWrap );`
        );
    };
    m.customProgramCacheKey = () => 'qv-card';
    return m;
  }

  /**
   * Declare a card batch (one InstancedMesh, one draw call).
   * @param {string} id batch id
   * @param {string} texName card texture
   * @param {object} [opts] forwarded to createCardMaterial
   */
  addBatch(id, texName, opts) {
    if (this.batches.has(id)) return;
    this.batches.set(id, { material: this.createCardMaterial(texName, opts), items: [], mesh: null });
  }

  /**
   * Queue one card.
   * @param {string} id batch id
   * @param {{x:number,y:number,z:number}} pos card centre
   * @param {number} size edge length in metres
   * @param {{x:number,y:number,z:number}} center crown centre
   * @param {number[]} color linear rgb tint
   * @param {number} lodNear band start (m) @param {number} lodFar band end (m)
   * @param {number[]} euler rotation [x, y, z]
   * @param {number} phase 0..1 wind phase
   */
  addCard(id, pos, size, center, color, lodNear, lodFar, euler, phase) {
    this.batches.get(id).items.push({ x: pos.x, y: pos.y, z: pos.z, size, cx: center.x, cy: center.y, cz: center.z, color, lodNear, lodFar, euler, phase });
  }

  /** Create the instanced meshes from the queued cards. */
  build() {
    for (const [id, batch] of this.batches) {
      if (batch.mesh || batch.items.length === 0) continue;
      const n = batch.items.length;
      const geo = new PlaneGeometry(1, 1);
      const centers = new Float32Array(n * 3);
      const lods = new Float32Array(n * 3);
      const mesh = new InstancedMesh(geo, batch.material, n);
      mesh.name = `Foliage:${id}`;
      for (let i = 0; i < n; i++) {
        const it = batch.items[i];
        this._q.setFromEuler(this._eu.set(it.euler[0], it.euler[1], it.euler[2], 'YXZ'));
        this._p.set(it.x, it.y, it.z);
        this._s.set(it.size, it.size, it.size);
        this._m.compose(this._p, this._q, this._s);
        mesh.setMatrixAt(i, this._m);
        mesh.setColorAt(i, this._c.setRGB(it.color[0], it.color[1], it.color[2]));
        centers[i * 3] = it.cx;
        centers[i * 3 + 1] = it.cy;
        centers[i * 3 + 2] = it.cz;
        lods[i * 3] = it.lodNear;
        lods[i * 3 + 1] = it.lodFar;
        lods[i * 3 + 2] = it.phase;
      }
      geo.setAttribute('aCenter', new InstancedBufferAttribute(centers, 3));
      geo.setAttribute('aLod', new InstancedBufferAttribute(lods, 3));
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor.needsUpdate = true;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false; // instances span the whole town
      this.scene.add(mesh);
      batch.mesh = mesh;
      this.instanceCount += n;
      batch.items.length = 0;
    }
  }

  /**
   * Toggle alpha-to-coverage with MSAA availability (Low preset has no MSAA).
   * @param {{msaa?: number}} preset
   */
  setQuality(preset) {
    if (preset.msaa === undefined) return;
    const on = preset.msaa > 0;
    if (on === this.msaa) return;
    this.msaa = on;
    for (const b of this.batches.values()) {
      b.material.alphaToCoverage = on;
      b.material.needsUpdate = true;
    }
  }

  /**
   * Per-frame update of wind and sun uniforms.
   * @param {number} dt seconds
   * @param {import('three').Camera} camera
   * @param {Vector3} sunDirWorld
   */
  update(dt, camera, sunDirWorld) {
    windUniforms.uWindTime.value += dt;
    this._e.copy(sunDirWorld).transformDirection(camera.matrixWorldInverse);
    windUniforms.uSunDirView.value.copy(this._e);
  }

  /** Remove meshes and free resources. */
  dispose() {
    for (const b of this.batches.values()) {
      if (b.mesh) {
        this.scene.remove(b.mesh);
        b.mesh.geometry.dispose();
        b.mesh.dispose();
      }
      b.material.dispose();
    }
    this.batches.clear();
    this.instanceCount = 0;
  }
}
