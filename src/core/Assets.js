import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
/** All network access goes through here so failed requests can be asserted by the tests. Relative URLs keep the build host-agnostic. */
export class Assets {
  constructor(base = './assets/') { this.base = base; this.failed = []; this.loaded = 0; this.manifest = { ktx2: [], models: [] }; this.gltf = null; }
  async init(renderer) { try { this.manifest = await this.json('manifest.json'); } catch { /* optional */ } this.renderer = renderer; this.rawAlpha = await this.testAlpha(renderer).catch(() => false); }
  /** Light and material pages keep data in alpha. Check that this browser hands the colour channels over untouched. */
  async testAlpha(renderer) { const gl = renderer?.getContext?.(); if (!gl) return true; const raw = atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGM4kWLEDAAEuAFih/+f6QAAAABJRU5ErkJggg=='), b = new Blob([Uint8Array.from(raw, c => c.charCodeAt(0))], { type: 'image/png' }), bmp = await createImageBitmap(b, { premultiplyAlpha: 'none', colorSpaceConversion: 'none', resizeWidth: 1, resizeHeight: 1 }); const S = renderer.state, t = gl.createTexture(), f = gl.createFramebuffer(), o = new Uint8Array(4); S.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bmp); S.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, o); S.bindFramebuffer(gl.FRAMEBUFFER, null); S.unbindTexture(); gl.deleteTexture(t); gl.deleteFramebuffer(f); bmp.close?.(); /* no resetState here: it would switch the reversed depth range off for good */ return Math.abs(o[0] - 200) < 4 && Math.abs(o[1] - 100) < 4; }
  async _get(path) { let r; try { r = await fetch(this.base + path); } catch (e) { this.failed.push(path); throw e; } if (!r.ok) { this.failed.push(path); throw new Error(`${r.status} ${path}`); } this.loaded++; return r; }
  async json(p) { return (await this._get(p)).json(); }
  async buffer(p) { return (await this._get(p)).arrayBuffer(); }
  async bitmap(p, size) { const b = await (await this._get(p)).blob(); if (this.rawAlpha === false) { const u = URL.createObjectURL(b), i = new Image(); i.src = u; await i.decode(); URL.revokeObjectURL(u); i.close = () => {}; return i; } const o = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }; if (size) { o.resizeWidth = o.resizeHeight = size; o.resizeQuality = 'medium'; } return createImageBitmap(b, o); }
  /** KTX2 when the manifest lists a compressed twin, otherwise the ordinary image. */
  async texture(p, srgb = true, repeat = false, aniso = 1) {
    const alt = p.replace(/\.\w+$/, '.ktx2'); if (this.manifest.ktx2?.includes(alt) && this.renderer) { try { this.ktx = this.ktx || new KTX2Loader().setTranscoderPath(this.base + 'lib/basis/').detectSupport(this.renderer); const t = await this.ktx.loadAsync(this.base + alt); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping; return t; } catch (e) { console.info('KTX2 fallback for', p, e?.message); } }
    const bmp = await this.bitmap(p); const t = new THREE.Texture(bmp); t.flipY = false; t.premultiplyAlpha = false; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = aniso; t.needsUpdate = true; return t;
  }
  /** glTF with Draco and KTX2 support. Returns null when the file is absent so the procedural fallback stays in use. */
  async model(p) { if (!this.manifest.models?.includes(p)) return null; if (!this.gltf) { const d = new DRACOLoader().setDecoderPath(this.base + 'lib/draco/'); this.gltf = new GLTFLoader().setDRACOLoader(d); if (this.renderer) { this.ktx = this.ktx || new KTX2Loader().setTranscoderPath(this.base + 'lib/basis/').detectSupport(this.renderer); this.gltf.setKTX2Loader(this.ktx); } } try { const g = await this.gltf.loadAsync(this.base + 'models/' + p); this.loaded++; return g; } catch (e) { this.failed.push('models/' + p); console.warn('model fallback', p, e?.message); return null; } }
  dispose() { this.ktx?.dispose(); this.gltf?.dracoLoader?.dispose(); }
}
