import * as THREE from 'three';
import { Config } from '../core/Config.js';
import { LAYER } from '../core/Layers.js';
import { lerp, smoothstep, clamp } from '../core/Noise.js';
/** One shadowed sun in a 60 m box around the player or car, sky light, local lamps and dusk emissives. */
export class LightingRig {
  constructor(renderer, scene, sky, lib) {
    this.renderer = renderer; this.scene = scene; this.sky = sky; this.lib = lib; const B = Config.render.shadowBox / 2;
    this.sun = new THREE.DirectionalLight(0xffffff, 1); this.sun.castShadow = true; const c = this.sun.shadow.camera; c.left = c.bottom = -B; c.right = c.top = B; c.near = 1; c.far = 190; this.sun.shadow.bias = -0.00012; this.sun.shadow.normalBias = 0.02; this.sun.shadow.radius = 2.4; this.sun.shadow.blurSamples = 8; scene.add(this.sun, this.sun.target);
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x6b6a55, 0.12); scene.add(this.hemi); this.sun.layers.mask = this.hemi.layers.mask = LAYER.all;
    this.points = []; for (let i = 0; i < Config.interiors.maxLights; i++) { const p = new THREE.PointLight(0xffd9a0, 0, 9, 2); p.layers.mask = LAYER.all; p.userData.want = null; p.userData.cur = 0; scene.add(p); this.points.push(p); }
    this.candidates = []; this.focus = new THREE.Vector3(); this.interior = 0; this.shadowDirty = true; this._v = new THREE.Vector3(); this._r = new THREE.Vector3(); this._u = new THREE.Vector3(); this.boost = {}; this.frame = 0;
  }
  setShadowQuality(p) { const s = p.shadow, L = this.sun.shadow; this.sun.castShadow = s > 0; if (s > 0 && L.mapSize.x !== s) { L.mapSize.set(s, s); L.map?.dispose(); L.map = null; } L.radius = s >= 2048 ? 2.6 : s >= 1024 ? 1.7 : 1.2; L.normalBias = s >= 2048 ? 0.022 : s >= 1024 ? 0.04 : 0.08; L.bias = s >= 2048 ? -0.00012 : s >= 1024 ? -0.0002 : -0.0004; this.shadowDirty = true; }
  /** Candidate lamps in local coordinates: {x,y,z,color,intensity,distance,id}. The four most relevant are lit. */
  setActiveInteriorLights(list) { this.candidates = list; }
  update(hours, dt, focus, opts = {}) {
    this.focus.copy(focus); const s = this.sky; s.refreshEnvironment(opts.forceEnv); const d = s.sun; const night = s.night, U = this.lib.U; this.renderer.toneMappingExposure = Config.render.exposure * s.exposure * (opts.exposure || 1);
    // keep the light above the horizon for stable shadow maps; intensity fades to zero below it
    const v = this._v.copy(d); if (v.y < 0.06) { v.y = 0.06; v.normalize(); } this.sun.color.copy(s.sunColor); const m = Math.max(s.sunColor.r, s.sunColor.g, s.sunColor.b, 1e-4); this.sun.color.multiplyScalar(1 / m); this.sun.intensity = s.sunIntensity * m;
    const texel = Config.render.shadowBox / this.sun.shadow.mapSize.x; const r = this._r.set(v.z, 0, -v.x).normalize(), u = this._u.crossVectors(v, r); const a = Math.round(focus.dot(r) / texel) * texel, b = Math.round(focus.dot(u) / texel) * texel, e = focus.dot(v); this.sun.target.position.set(0, 0, 0).addScaledVector(r, a).addScaledVector(u, b).addScaledVector(v, e); this.sun.position.copy(this.sun.target.position).addScaledVector(v, 95); this.sun.target.updateMatrixWorld(); this.sun.updateMatrixWorld(); this.lib.uCab.uSunW.value.copy(v); this.lib.uCab.uSunMat.value = this.sun.shadow.matrix;
    this.hemi.color.copy(s.ambient); this.hemi.groundColor.copy(s.ground); this.hemi.intensity = 0.35; this.scene.environmentIntensity = 1;
    // aerial perspective
    const dusk = smoothstep(16.6, 18.3, hours), morn = smoothstep(9.6, 7, hours), mz = opts.mist ?? 0; U.uFogA.value.set(Config.aerial.sigma * lerp(1, 1.5, morn) * lerp(1, 1.25, dusk) * (opts.haze ?? 1), Config.aerial.scaleHeight, lerp(Config.render.fogDay, Config.render.fogDusk, dusk) * mz, opts.mistRef ?? 0); U.uFogB.value.set(Config.aerial.mistHeight * lerp(1, 1.7, morn), lerp(Config.aerial.mistCap.day * lerp(1, 1.9, morn), Config.aerial.mistCap.dusk, dusk), 0.8, 0); U.uFogCol.value.copy(s.fog); U.uFogSun.value.copy(s.fogSun); U.uSunDir.value.copy(d); U.uNight.value = night;
    // baked sun bounce: morning, noon and late-afternoon pages
    const wm = smoothstep(12, 8, hours), wa = smoothstep(12.5, 16.5, hours); U.uBakeMix.value.set(wm, Math.max(0, 1 - wm - wa), wa); U.uBakeSun.value.copy(s.sunColor).multiplyScalar(s.sunIntensity / Math.PI);
    // emissive channels
    const dk = smoothstep(16.9, 18.1, hours), E = U.uEmis.value, b1 = this.boost; const set = (i, r0, g0, b0, k) => E[i].setRGB(r0 * k, g0 * k, b0 * k); set(1, 1.0, 0.72, 0.40, 1.5 * smoothstep(17.0, 17.9, hours)); set(2, 1.0, 0.80, 0.54, 1.35 * smoothstep(17.5, 18.3, hours)); set(3, 1.0, 0.82, 0.58, 0.04 + 3.4 * dk); set(4, 0.95, 1.0, 1.0, 0.35 + 1.25 * dk); set(5, 1.0, 0.80, 0.55, 0.55 + 1.7 * dk); set(6, 1.0, 0.12, 0.08, (b1.signal || 0) * 6); set(7, 1.0, 0.62, 0.26, b1.lantern ?? 1);
    // local lamps
    for (let pass = dt > 0.25 ? 2 : 1; pass--;) this.localLamps(dt, focus, opts); // a long gap frees the old lamps and lights the new ones in one go
    this.renderer.shadowMap.needsUpdate = true;
  }
  localLamps(dt, focus, opts) {
    const P = this.points, C = this.candidates; for (const c of C) { const dx = c.x - focus.x, dy = c.y - focus.y, dz = c.z - focus.z; c._s = c.intensity / (1.5 + dx * dx + dy * dy * 2 + dz * dz); } C.sort((p, q) => q._s - p._s); const top = C.slice(0, P.length);
    for (const p of P) { const cur = p.userData.want; if (cur && !top.includes(cur) && !top.some(t => t.id === cur.id)) p.userData.drop = true; else if (cur) { const t = top.find(t => t.id === cur.id); if (t) { p.userData.want = t; p.userData.drop = false; } } }
    for (const t of top) if (!P.some(p => p.userData.want && p.userData.want.id === t.id)) { const f = P.find(p => !p.userData.want || (p.userData.drop && p.userData.cur < 0.02)); if (f) { f.userData.want = t; f.userData.drop = false; f.userData.cur = opts.snap ? t.intensity : 0; } }
    for (const p of P) { const w = p.userData.want; const goal = w && !p.userData.drop ? w.intensity : 0; p.userData.cur += (goal - p.userData.cur) * (opts.snap ? 1 : clamp(dt * 3.2, 0, 1)); p.intensity = p.userData.cur; if (w) { p.position.set(w.x, w.y, w.z); p.color.set(w.color ?? 0xffd2a0); p.distance = w.distance ?? 9; } if (w && p.userData.drop && p.userData.cur < 0.02) { p.userData.want = null; p.intensity = 0; } }
  }
  get activeLights() { return this.points.filter(p => p.intensity > 0.01).length; }
  dispose() { this.sun.shadow.map?.dispose(); this.scene.remove(this.sun, this.sun.target, this.hemi, ...this.points); }
}
