/**
 * ThinLines.js — anti-aliased thin geometry (power cables, wires) — spec 5.8.
 * Each line is a camera-facing ribbon whose on-screen width never drops below a minimum
 * pixel size; when it is widened its opacity drops by the same factor, so distant cables
 * fade softly instead of breaking into dotted, shimmering pixels. (Added file.)
 */
import { BufferAttribute, BufferGeometry, Color, DoubleSide, Mesh, NormalBlending, ShaderMaterial, UniformsLib, UniformsUtils } from 'three';
import { WIND_GLSL, windUniforms } from './Foliage.js';
import { HDR_COMPRESS_GLSL } from './PostFX.js';

const VERTEX = /* glsl */ `
attribute vec3 aPrev;
attribute vec3 aNext;
attribute vec3 aParams; // x: side (-1 / +1), y: radius in metres, z: sway weight
uniform float uPixelScale; // world size of one pixel at unit distance
uniform float uMinPixels;
varying float vDist;
varying float vHalf;
varying float vFeather;
varying float vAlpha;
#include <fog_pars_vertex>
${WIND_GLSL}
void main() {
	vec2 w = qvWind( position.xz, uWindTime ) * aParams.z * 0.06;
	vec3 p = position + vec3( w.x, 0.0, w.y );
	vec4 mvPosition = modelViewMatrix * vec4( p, 1.0 );
	vec3 a = ( modelViewMatrix * vec4( aPrev + vec3( w.x, 0.0, w.y ), 1.0 ) ).xyz;
	vec3 b = ( modelViewMatrix * vec4( aNext + vec3( w.x, 0.0, w.y ), 1.0 ) ).xyz;
	vec3 t = normalize( b - a );
	vec3 perp = normalize( cross( t, normalize( mvPosition.xyz ) ) );
	float px = max( - mvPosition.z, 0.05 ) * uPixelScale;
	float halfW = max( aParams.y, 0.5 * uMinPixels * px );
	float feather = px * 0.75;
	vAlpha = clamp( aParams.y / halfW, 0.0, 1.0 );
	vHalf = halfW;
	vFeather = feather;
	vDist = aParams.x * ( halfW + feather );
	mvPosition.xyz += perp * vDist;
	gl_Position = projectionMatrix * mvPosition;
	#include <fog_vertex>
}
`;

const FRAGMENT = /* glsl */ `
uniform vec3 uColor;
uniform vec3 uLight;
varying float vDist;
varying float vHalf;
varying float vFeather;
varying float vAlpha;
#include <common>
#include <fog_pars_fragment>
${HDR_COMPRESS_GLSL}
void main() {
	float edge = 1.0 - smoothstep( vHalf - vFeather, vHalf + vFeather, abs( vDist ) );
	gl_FragColor = vec4( uColor * uLight, edge * vAlpha );
	#include <fog_fragment>
	gl_FragColor.rgb = qvCompress( gl_FragColor.rgb );
}
`;

/**
 * A batch of thin ribbons (one draw call).
 */
export class ThinLines {
  /** @param {import('three').Object3D} parent */
  constructor(parent) {
    this.parent = parent;
    this.pos = [];
    this.prev = [];
    this.next = [];
    this.params = [];
    this.idx = [];
    this.count = 0;
    this.mesh = null;
    this.material = new ShaderMaterial({
      uniforms: UniformsUtils.merge([
        UniformsLib.fog,
        {
          uPixelScale: { value: 0.001 },
          uMinPixels: { value: 1.7 },
          uColor: { value: new Color(0.035, 0.035, 0.04) },
          uLight: { value: new Color(1, 1, 1) }
        }
      ]),
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      transparent: true,
      depthWrite: false,
      side: DoubleSide, // a camera-facing ribbon can wind either way on screen
      blending: NormalBlending,
      fog: true
    });
    this.material.uniforms.uWindTime = windUniforms.uWindTime;
    this.material.uniforms.uWindDir = windUniforms.uWindDir;
    this.material.uniforms.uWindStrength = windUniforms.uWindStrength;
  }

  /**
   * Add a polyline.
   * @param {Array<{x:number,y:number,z:number}>} points
   * @param {number} radius metres
   * @param {number[]} [sway] per-point sway weight (0 at fixed ends, 1 mid-span)
   */
  addLine(points, radius, sway) {
    const n = points.length;
    if (n < 2) return;
    const base = this.count;
    for (let i = 0; i < n; i++) {
      const p = points[i];
      const a = points[Math.max(i - 1, 0)];
      const b = points[Math.min(i + 1, n - 1)];
      const s = sway ? sway[i] : 0;
      for (let side = -1; side <= 1; side += 2) {
        this.pos.push(p.x, p.y, p.z);
        this.prev.push(a.x, a.y, a.z);
        this.next.push(b.x, b.y, b.z);
        this.params.push(side, radius, s);
      }
      if (i < n - 1) {
        const k = base + i * 2;
        this.idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
      }
    }
    this.count += n * 2;
  }

  /**
   * Add a hanging cable between two points (catenary approximated by a parabola).
   * @param {{x:number,y:number,z:number}} a @param {{x:number,y:number,z:number}} b end points
   * @param {number} sag metres of droop at mid-span
   * @param {number} radius metres
   * @param {number} [segments]
   * @returns {Array<{x:number,y:number,z:number}>} the generated points
   */
  addCable(a, b, sag, radius, segments = 14) {
    const pts = [];
    const sway = [];
    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      const k = 4 * t * (1 - t);
      pts.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t - sag * k, z: a.z + (b.z - a.z) * t });
      sway.push(k);
    }
    this.addLine(pts, radius, sway);
    return pts;
  }

  /** Create the mesh. */
  build() {
    if (this.mesh || this.count === 0) return;
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute('aPrev', new BufferAttribute(new Float32Array(this.prev), 3));
    g.setAttribute('aNext', new BufferAttribute(new Float32Array(this.next), 3));
    g.setAttribute('aParams', new BufferAttribute(new Float32Array(this.params), 3));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    this.mesh = new Mesh(g, this.material);
    this.mesh.name = 'ThinLines';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2000; // after the sky dome
    this.parent.add(this.mesh);
    this.pos = this.prev = this.next = this.params = this.idx = null;
  }

  /**
   * Per-frame update.
   * @param {import('three').PerspectiveCamera} camera
   * @param {number} heightPx render height in pixels
   * @param {Color} ambient @param {Color} sunColor @param {number} sunIntensity
   */
  update(camera, heightPx, ambient, sunColor, sunIntensity) {
    const u = this.material.uniforms;
    u.uPixelScale.value = 2 / (camera.projectionMatrix.elements[5] * Math.max(heightPx, 1));
    const k = sunIntensity * 0.22;
    u.uLight.value.setRGB(ambient.r * 0.9 + sunColor.r * k, ambient.g * 0.9 + sunColor.g * k, ambient.b * 0.9 + sunColor.b * k);
  }

  /** Free GPU resources. */
  dispose() {
    if (this.mesh) {
      this.parent.remove(this.mesh);
      this.mesh.geometry.dispose();
      this.mesh = null;
    }
    this.material.dispose();
  }
}
