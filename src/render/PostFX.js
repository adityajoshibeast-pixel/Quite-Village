import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { Config } from '../core/Config.js';
import { UNPACK } from './shaders.js';
const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const DEPTH = `uniform sampler2D tDepth; uniform mat4 uPInv; uniform float uRev; vec3 vpos(vec2 uv){ float d = texture2D(tDepth, uv).r; vec4 p = uPInv * vec4(uv * 2.0 - 1.0, uRev > 0.5 ? d : d * 2.0 - 1.0, 1.0); return p.xyz / p.w; }`;
const mat = (fragmentShader, uniforms, defines = {}) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader, uniforms, defines, depthTest: false, depthWrite: false, toneMapped: false });

/** Renders the scene into its own multisampled target, then applies ambient occlusion while resolving into the composer chain. */
class ScenePass extends Pass {
  constructor(scene, camera) { super(); this.scene = scene; this.camera = camera; this.needsSwap = true; this.samples = 4; this.ao = 'full'; this.rt = null; this.w = this.h = 1;
    this.aoU = { tDepth: { value: null }, uPInv: { value: new THREE.Matrix4() }, uRev: { value: 0 }, uRes: { value: new THREE.Vector2() }, uP: { value: new THREE.Vector2() }, uStep: { value: 1 }, uRadius: { value: 0.75 } };
    this.aoM = mat(/* glsl */`${DEPTH} uniform vec2 uRes; uniform vec2 uP; uniform float uRadius; varying vec2 vUv;
      // Depth and position are taken from one and the same texel, by its integer index. At half resolution the pixel centre lies on a texel
      // corner, and beyond the frame the depth repeats while the position runs on; both put dark bands on flat ground.
      uniform float uStep; vec3 tpos(ivec2 i){ i = clamp(i, ivec2(0), ivec2(uRes) - 1); float d = texelFetch(tDepth, i, 0).r; vec2 uv = (vec2(i) + 0.5) / uRes; vec4 p = uPInv * vec4(uv * 2.0 - 1.0, uRev > 0.5 ? d : d * 2.0 - 1.0, 1.0); return p.xyz / p.w; } vec3 spos(vec2 uv){ return tpos(ivec2(floor(uv * uRes))); }
      #define SL 2
      #define ST 4
      float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
      void main(){ ivec2 I = ivec2(gl_FragCoord.xy) * int(uStep); vec2 u0 = (vec2(I) + 0.5) / uRes; vec3 c = tpos(I); float z = -c.z; if (z > 140.0) { gl_FragColor = vec4(1.0, z, 0.0, 1.0); return; } vec3 r = tpos(I + ivec2(1, 0)), l = tpos(I - ivec2(1, 0)), t = tpos(I + ivec2(0, 1)), b = tpos(I - ivec2(0, 1)); bvec2 lo = lessThan(I, ivec2(1)), hi = greaterThanEqual(I + 1, ivec2(uRes)); vec3 dx = lo.x || (!hi.x && abs(r.z - c.z) < abs(l.z - c.z)) ? r - c : c - l; vec3 dy = lo.y || (!hi.y && abs(t.z - c.z) < abs(b.z - c.z)) ? t - c : c - b; vec3 N = normalize(cross(dx, dy)); vec3 V = normalize(-c); if (dot(N, V) < 0.0) N = -N; c += N * z * 0.0012;
        float sr = clamp(uRadius * uP.y * 0.5 / z, 0.004, 0.16); float n0 = ign(gl_FragCoord.xy), n1 = ign(gl_FragCoord.yx + 17.0); float vis = 0.0;
        for (int s = 0; s < SL; s++) { float phi = (float(s) + n0) * 3.14159265 / float(SL); vec2 om = vec2(cos(phi), sin(phi)); vec3 D = vec3(om, 0.0); vec3 O = D - dot(D, V) * V; vec3 A = normalize(cross(O, V)); vec3 PN = N - A * dot(N, A); float pl = length(PN) + 1e-5; float cn = clamp(dot(PN, V) / pl, 0.0, 1.0); float n = sign(dot(O, PN)) * acos(cn); float l0 = cos(n + 1.5707963), l1 = cos(n - 1.5707963), h0 = l0, h1 = l1;
          for (int k = 0; k < ST; k++) { float q = (float(k) + n1) / float(ST); q = q * q + 0.012; vec2 o = om * q * sr * vec2(uP.x / uP.y, 1.0); vec3 a = spos(u0 + o) - c, b2 = spos(u0 - o) - c; float da = length(a), db = length(b2); h0 = max(h0, mix(l0, dot(a / da, V), clamp(1.0 - (da / uRadius - 0.6) / 0.4, 0.0, 1.0))); h1 = max(h1, mix(l1, dot(b2 / db, V), clamp(1.0 - (db / uRadius - 0.6) / 0.4, 0.0, 1.0))); }
          float a0 = -acos(clamp(h1, -1.0, 1.0)), a1 = acos(clamp(h0, -1.0, 1.0)); vis += pl * ((cn + 2.0 * a0 * sin(n) - cos(2.0 * a0 - n)) + (cn + 2.0 * a1 * sin(n) - cos(2.0 * a1 - n))) * 0.25; }
        vis = clamp(vis / float(SL), 0.0, 1.0); gl_FragColor = vec4(mix(vis, 1.0, smoothstep(70.0, 140.0, z)), z, 0.0, 1.0); }`, this.aoU);
    this.blU = { tA: { value: null }, uD: { value: new THREE.Vector2() } }; this.blM = mat('uniform sampler2D tA; uniform vec2 uD; varying vec2 vUv; void main(){ vec2 c = texture2D(tA, vUv).rg; float s = c.r * 1.0, w = 1.0; for (int i = 1; i <= 3; i++) for (int k = -1; k <= 1; k += 2) { vec2 v = texture2D(tA, vUv + uD * float(i * k)).rg; float q = exp(-float(i * i) * 0.18) * max(0.0, 1.0 - abs(v.g - c.g) / (0.05 * c.g + 0.02)); s += v.r * q; w += q; } gl_FragColor = vec4(s / w, c.g, 0.0, 1.0); }', this.blU);
    this.coU = { tC: { value: null }, tA: { value: null }, uK: { value: 0 } }; this.coM = mat(UNPACK + 'uniform sampler2D tC; uniform sampler2D tA; uniform float uK; varying vec2 vUv; void main(){ vec4 c = texture2D(tC, vUv); c.rgb = unpackHdr(c.rgb); if (uK > 0.0) { float a = texture2D(tA, vUv).r; float l = dot(c.rgb, vec3(0.3, 0.6, 0.1)); a = mix(a, 1.0, clamp(l * 0.45, 0.0, 0.6)); c.rgb *= mix(1.0, a, uK); } gl_FragColor = vec4(min(c.rgb, vec3(60.0)), 1.0); }', this.coU); this.q = new FullScreenQuad(null); }
  setSize(w, h) { this.w = Math.max(1, w); this.h = Math.max(1, h); this.build(); }
  build() { this.rt?.dispose(); this.rt?.depthTexture?.dispose(); this.a1?.dispose(); this.a2?.dispose(); const { w, h } = this; const dt = new THREE.DepthTexture(w, h, THREE.FloatType); dt.format = THREE.DepthFormat; dt.minFilter = dt.magFilter = THREE.NearestFilter; this.rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: this.samples, depthTexture: dt, depthBuffer: true, stencilBuffer: false }); this.rt.texture.name = 'scene'; const k = this.ao === 'half' ? 2 : 1, o = { type: THREE.HalfFloatType, format: THREE.RGFormat, depthBuffer: false }; if (this.ao !== 'off') { this.a1 = new THREE.WebGLRenderTarget(Math.ceil(w / k), Math.ceil(h / k), o); this.a2 = this.a1.clone(); } else { this.a1 = this.a2 = null; } }
  render(renderer, writeBuffer) { if (!this.rt) this.build(); renderer.setRenderTarget(this.rt); renderer.clear(true, true, false); renderer.render(this.scene, this.camera); this.sceneInfo = { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles }; const q = this.q;
    if (this.a1 && this.aoOn !== false) { const c = this.camera, U = this.aoU; U.tDepth.value = this.rt.depthTexture; U.uPInv.value.copy(c.projectionMatrixInverse); U.uRev.value = renderer.state.buffers.depth.getReversed?.() ? 1 : 0; U.uRes.value.set(this.w, this.h); U.uStep.value = Math.round(this.w / this.a1.width); U.uP.value.set(c.projectionMatrix.elements[0], c.projectionMatrix.elements[5]); q.material = this.aoM; renderer.setRenderTarget(this.a1); q.render(renderer); const tw = this.a1.width, th = this.a1.height; q.material = this.blM; this.blU.tA.value = this.a1.texture; this.blU.uD.value.set(1 / tw, 0); renderer.setRenderTarget(this.a2); q.render(renderer); this.blU.tA.value = this.a2.texture; this.blU.uD.value.set(0, 1 / th); renderer.setRenderTarget(this.a1); q.render(renderer); this.coU.tA.value = this.a1.texture; this.coU.uK.value = 0.92; } else this.coU.uK.value = 0;
    q.material = this.coM; this.coU.tC.value = this.rt.texture; renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer); q.render(renderer); }
  dispose() { this.rt?.depthTexture?.dispose(); this.rt?.dispose(); this.a1?.dispose(); this.a2?.dispose(); this.aoM.dispose(); this.blM.dispose(); this.coM.dispose(); this.q.dispose(); }
}
/** Modest depth of field driven by a centre raycast (High preset and photo mode). */
class FocusPass extends Pass {
  constructor(sp) { super(); this.sp = sp; this.focus = 8; this.target = 8; this.aperture = 0.35; this.U = { tC: { value: null }, tDepth: { value: null }, uPInv: { value: new THREE.Matrix4() }, uRev: { value: 0 }, uF: { value: 8 }, uAp: { value: 0.35 }, uPx: { value: new THREE.Vector2() }, uMax: { value: 5 } };
    this.m = mat(/* glsl */`uniform sampler2D tC; uniform float uF; uniform float uAp; uniform vec2 uPx; uniform float uMax; varying vec2 vUv; ${DEPTH}
      float coc(float z){ float c = abs(z - uF) / (max(z, 0.05) * max(uF, 1.2)) * uAp * 6.0; return clamp(c, 0.0, 1.0) * uMax; } /* thin lens: looking into the distance leaves only what is right in front of the eye soft */
      void main(){ float z = -vpos(vUv).z; float c0 = coc(z); vec3 s = texture2D(tC, vUv).rgb; float w = 1.0; if (c0 > 0.35) { for (int i = 1; i < 22; i++) { float a = float(i) * 2.39996323; float r = sqrt(float(i) / 22.0) * c0; vec2 o = vec2(cos(a), sin(a)) * r * uPx; float zs = -vpos(vUv + o).z; float cs = coc(zs); float k = zs > z ? 1.0 : clamp(cs - r + 1.0, 0.0, 1.0); s += min(texture2D(tC, vUv + o).rgb, vec3(12.0)) * k; w += k; } } gl_FragColor = vec4(s / w, 1.0); }`, this.U); this.q = new FullScreenQuad(this.m); }
  setSize(w, h) { this.U.uPx.value.set(1 / w, 1 / h); this.U.uMax.value = 5 * h / 1080; }
  render(renderer, writeBuffer, readBuffer, dt) { this.focus += (this.target - this.focus) * Math.min(1, dt * 5); const U = this.U; U.tC.value = readBuffer.texture; U.tDepth.value = this.sp.rt.depthTexture; U.uPInv.value.copy(this.sp.camera.projectionMatrixInverse); U.uRev.value = renderer.state.buffers.depth.getReversed?.() ? 1 : 0; U.uF.value = this.focus; U.uAp.value = this.aperture; renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer); this.q.render(renderer); }
  dispose() { this.m.dispose(); this.q.dispose(); }
}
/** The edge shader discards and leaves its target alone, so it must start from black whatever colour the scene clears to. */
class Smaa extends SMAAPass { constructor() { super(); this.clear = true; this._c = new THREE.Color(); } render(r, w, b, dt, m) { const a = r.getClearAlpha(); r.getClearColor(this._c); r.setClearColor(0x000000, 0); super.render(r, w, b, dt, m); r.setClearColor(this._c, a); } }
/** Display-referred finish: lift/gamma/gain, vignette, grain, sub-pixel edge aberration, photo filters. */
class FilmicFinish extends Pass {
  constructor() { super(); this.U = { tC: { value: null }, uT: { value: 0 }, uGrain: { value: Config.render.grain }, uLift: { value: new THREE.Vector3() }, uGamma: { value: new THREE.Vector3(1, 1, 1) }, uGain: { value: new THREE.Vector3(1, 1, 1) }, uSat: { value: 1.03 }, uVig: { value: 0.16 }, uCA: { value: 0.35 }, uPx: { value: new THREE.Vector2(1, 1) }, uFil: { value: 0 }, uFade: { value: 0 } };
    this.m = mat(/* glsl */`uniform sampler2D tC; uniform float uT; uniform float uGrain; uniform vec3 uLift; uniform vec3 uGamma; uniform vec3 uGain; uniform float uSat; uniform float uVig; uniform float uCA; uniform vec2 uPx; uniform float uFil; uniform float uFade; varying vec2 vUv; float h(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      void main(){ vec2 d = vUv - 0.5; float r2 = dot(d, d); vec3 c; if (uCA > 0.0) { vec2 o = d * 2.0 * r2 * 2.0 * uCA * uPx; c = vec3(texture2D(tC, vUv + o).r, texture2D(tC, vUv).g, texture2D(tC, vUv - o).b); } else c = texture2D(tC, vUv).rgb;
        c = pow(max(c * uGain + uLift * (1.0 - c), 0.0), 1.0 / uGamma); float l = dot(c, vec3(0.2126, 0.7152, 0.0722)); c = mix(vec3(l), c, uSat);
        if (uFil > 0.5 && uFil < 1.5) { c = mix(c, c * vec3(1.10, 1.0, 0.86) + vec3(0.025, 0.010, -0.012), 0.9); } else if (uFil > 1.5 && uFil < 2.5) { c = mix(vec3(l), c, 0.62) * 0.86 + vec3(0.085, 0.080, 0.092); } else if (uFil > 2.5) { float m = dot(c, vec3(0.30, 0.55, 0.15)); c = vec3(smoothstep(-0.04, 1.02, m)); }
        c *= 1.0 - uVig * smoothstep(0.12, 0.62, r2 * 1.25); float g = h(gl_FragCoord.xy + fract(uT * 7.13) * 317.0) - 0.5; c += g * uGrain * (1.0 - 0.5 * l) * step(1e-5, uGrain) * 1.6; c = mix(c, vec3(0.02, 0.018, 0.02), uFade); c += (h(gl_FragCoord.yx + 3.7) - 0.5) / 255.0 * step(1e-5, uGrain); gl_FragColor = vec4(c, 1.0); }`, this.U); this.q = new FullScreenQuad(this.m); }
  setSize(w, h) { this.U.uPx.value.set(1 / w, 1 / h); }
  render(renderer, writeBuffer, readBuffer, dt) { this.U.uT.value = (this.U.uT.value + dt) % 97; this.U.tC.value = readBuffer.texture; renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer); this.q.render(renderer); }
  dispose() { this.m.dispose(); this.q.dispose(); }
}
export class PostFX {
  constructor(renderer, scene, camera, preset) {
    this.renderer = renderer; this.scene = scene; this.camera = camera; const s = renderer.getDrawingBufferSize(new THREE.Vector2()); this.size = s; const rt = new THREE.WebGLRenderTarget(s.x, s.y, { type: THREE.HalfFloatType, depthBuffer: false, samples: 0 }); this.composer = new EffectComposer(renderer, rt); this.composer.setPixelRatio(1);
    this.scenePass = new ScenePass(scene, camera); this.focusPass = new FocusPass(this.scenePass); this.bloom = new UnrealBloomPass(new THREE.Vector2(s.x, s.y), Config.render.bloom.strength, Config.render.bloom.radius, Config.render.bloom.threshold); this.output = new OutputPass(); this.smaa = new Smaa(); this.finish = new FilmicFinish();
    for (const p of [this.scenePass, this.focusPass, this.bloom, this.output, this.smaa, this.finish]) this.composer.addPass(p); this.opts = { ao: true, dof: true, bloom: true, grain: true, aa: 'auto' }; this.focusPass.enabled = false; this.setQuality(preset); this.resize(s.x, s.y);
  }
  setCamera(c) { this.camera = c; this.scenePass.camera = c; }
  /** @param preset PRESETS entry @param opts user toggles {ao,dof,bloom,grain,aa} */
  setQuality(preset, opts = {}) { this.preset = preset; Object.assign(this.opts, opts); const o = this.opts; const aa = o.aa === 'auto' ? (preset.samples ? 'msaa' : 'smaa') : o.aa; this.aaMode = aa; const sm = aa === 'msaa' ? Math.max(2, preset.samples || 4) : 0; const ao = o.ao ? preset.ao : 'off'; if (this.scenePass.samples !== sm || this.scenePass.ao !== ao) { this.scenePass.samples = sm; this.scenePass.ao = ao; this.scenePass.build(); } this.smaa.enabled = aa !== 'off'; this.dofAllowed = o.dof && preset.dof; this.focusPass.enabled = this.dofAllowed; this.bloom.enabled = o.bloom && preset.bloom; this.finish.U.uGrain.value = o.grain ? Config.render.grain : 0; }
  /** Explicit anti-aliasing mode for the comparison gate: 'off' | 'smaa' | 'msaa'. */
  setAA(mode) { this.setQuality(this.preset, { aa: mode }); }
  setFocus(dist, aperture) { if (dist !== undefined) this.focusPass.target = Math.max(0.3, dist); if (aperture !== undefined) this.focusPass.aperture = aperture; }
  snapFocus() { this.focusPass.focus = this.focusPass.target; }
  setGrade(g) { const U = this.finish.U; if (g.lift) U.uLift.value.set(...g.lift); if (g.gamma) U.uGamma.value.set(...g.gamma); if (g.gain) U.uGain.value.set(...g.gain); if (g.sat !== undefined) U.uSat.value = g.sat; if (g.vignette !== undefined) U.uVig.value = g.vignette; }
  /** Colour script of the day in display space. */
  gradeForTime(h) { const st = (a, b) => Math.min(1, Math.max(0, (h - a) / (b - a))); const morn = 1 - st(7.2, 10), aft = st(14, 16.6), dusk = st(17.1, 18.3); this.setGrade({ lift: [0.004 * morn + 0.012 * dusk, 0.006 * morn + 0.004 * dusk, 0.014 * morn + 0.016 * dusk], gamma: [1 + 0.01 * aft, 1, 1 + 0.02 * morn - 0.02 * aft], gain: [1 - 0.02 * morn + 0.035 * aft + 0.02 * dusk, 1 - 0.004 * morn + 0.004 * aft - 0.03 * dusk, 1 + 0.02 * morn - 0.045 * aft + 0.0 * dusk], sat: 1.04 + 0.05 * dusk }); }
  set fade(v) { this.finish.U.uFade.value = v; } get fade() { return this.finish.U.uFade.value; }
  set filter(i) { this.finish.U.uFil.value = i; }
  render(dt) { this.composer.render(dt); }
  resize(w, h) { this.size.set(w, h); this.composer.setSize(w, h); if (this.preset?.name === 'low') this.bloom.setSize(Math.ceil(w / 2), Math.ceil(h / 2)); this.glowSteps(); }
  /** Low starts its glow at half size, where the two widest of the five blurs are a handful of pixels: it does three, a little stronger. */
  glowSteps() { const b = this.bloom, n = this.preset?.name === 'low' ? 3 : 5; if (b.nMips === n) return; b.nMips = n; b.strength = Config.render.bloom.strength * (n === 3 ? 1.4 : 1); const r = this.renderer, t = r.getRenderTarget(), c = r.getClearColor(new THREE.Color()), a = r.getClearAlpha(); r.setClearColor(0, 0); for (let i = n; i < 5; i++) { r.setRenderTarget(b.renderTargetsVertical[i]); r.clear(true, false, false); } r.setRenderTarget(t); r.setClearColor(c, a); if (n === 5) b.setSize(this.size.x, this.size.y); }
  dispose() { this.scenePass.dispose(); this.focusPass.dispose(); this.bloom.dispose(); this.output.dispose(); this.smaa.dispose(); this.finish.dispose(); this.composer.dispose(); }
  targetBytes() { const { w, h, samples, ao } = this.scenePass; const px = w * h; return px * (8 + 4) * (1 + samples) + px * 8 * 2 + (ao === 'off' ? 0 : px * 4 * 2 / (ao === 'half' ? 4 : 1)) + px * 8 * 2 + px * 8 * 0.7; }
}
