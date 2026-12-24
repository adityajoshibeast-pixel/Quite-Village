/**
 * ProbeScene.js — a small, fully known test stage (roof ridge, power cable, fence, tree card,
 * sun-lit and shaded walls) plus the analytic "probe" views used by the verification suite:
 * edge softness (T05), lighting sanity (T06) and shadow quality (T07).
 * The stage is hidden during normal play; probes show it, render, and restore everything.
 * (Added file; see DECISIONS.md.)
 */
import { Group, Vector3 } from 'three';
import { makeRng } from '../core/Rng.js';
import { GeoBatch } from '../world/GeoBatch.js';
import { ThinLines } from './ThinLines.js';

const _v = new Vector3();

/**
 * The probe stage and its capture helpers.
 */
export class ProbeScene {
  /**
   * @param {import('../core/Game.js').Game} game
   * @param {Vector3} origin world position of the stage (kept far from the village)
   */
  constructor(game, origin) {
    this.game = game;
    this.origin = origin.clone();
    this.group = new Group();
    this.group.name = 'ProbeStage';
    this.group.position.copy(this.origin);
    this.group.visible = false;
    this.built = false;
    this.cable = { a: new Vector3(), b: new Vector3() };
    this.ridge = { a: new Vector3(-4.6, 4.751, 0.034), b: new Vector3(4.6, 4.751, 0.034) };
    this.edgeCam = { pos: new Vector3(-10, 1.6, 7), target: new Vector3(0.5, 4.4, 0), fov: 60 };
  }

  /** Build the stage geometry (idempotent). */
  build() {
    if (this.built) return;
    this.built = true;
    const game = this.game;
    const batch = new GeoBatch();
    // ground slab and a distant tall block (far-shadow check)
    batch.box('concrete', 0, -0.2, 0, 70, 0.4, 70);
    batch.box('plasterGrey', 25, 3, 0, 1.2, 6, 1.2);
    // house: plaster walls + dark kawara gable roof (ridge along X)
    batch.box('plaster', 0, 1.5, 0, 8, 3, 5);
    const pitch = Math.atan2(1.95, 3.1);
    batch.box('roofTileDark', 0, 3.725, 1.55, 9.2, 0.12, 3.66, 0, { rotX: pitch });
    batch.box('roofTileDark', 0, 3.725, -1.55, 9.2, 0.12, 3.66, 0, { rotX: -pitch });
    // gable infill
    batch.box('plaster', 0, 3.4, 0, 7.9, 1.0, 2.2);
    batch.box('plaster', 0, 4.1, 0, 7.9, 0.6, 1.0);
    // fence
    for (let i = 0; i <= 6; i++) batch.box('darkWood', -8 + i * 1.5, 0.6, 5.2, 0.1, 1.2, 0.1);
    batch.box('darkWood', -3.5, 1.0, 5.2, 9.2, 0.07, 0.04);
    batch.box('darkWood', -3.5, 0.55, 5.2, 9.2, 0.07, 0.04);
    // tree trunk
    batch.cyl('bark', 5, 1.3, 4, 0.2, 0.13, 2.6, 10, { uv: 'keep' });
    this.meshes = batch.build(this.group, game.materials);

    // blossom cards (alpha-to-coverage)
    const foliage = game.foliage;
    foliage.addBatch('probeBlossom', 'blossomCard');
    const rnd = makeRng(4242);
    const o = this.origin;
    const center = { x: o.x + 5, y: o.y + 3.5, z: o.z + 4 };
    for (let i = 0; i < 46; i++) {
      const a = rnd() * Math.PI * 2;
      const b = Math.acos(2 * rnd() - 1);
      const r = 0.5 + rnd() * 1.25;
      const pos = { x: center.x + Math.sin(b) * Math.cos(a) * r, y: center.y + Math.cos(b) * r * 0.75, z: center.z + Math.sin(b) * Math.sin(a) * r };
      const tint = 0.86 + rnd() * 0.14;
      foliage.addCard('probeBlossom', pos, 1.1 + rnd() * 0.5, center, [1.0 * tint, (0.9 + rnd() * 0.1) * tint, (0.93 + rnd() * 0.07) * tint], 0, 1e5, [rnd() * 0.8 - 0.4, rnd() * 6.28, rnd() * 0.8 - 0.4], rnd());
    }
    foliage.build();
    this.blossomMesh = foliage.batches.get('probeBlossom').mesh;
    this.blossomMesh.visible = false;

    // a straight thin cable placed so that it crosses the sky part of the edge view
    this.lines = new ThinLines(this.group);
    const cam = this._poseCamera(this.edgeCam, 16 / 9);
    this._pointInView(cam, -0.82, 0.78, 12, this.cable.a);
    this._pointInView(cam, 0.82, 0.5, 22, this.cable.b);
    const a = this.cable.a.clone().sub(this.origin);
    const b = this.cable.b.clone().sub(this.origin);
    this.lines.addLine([a, a.clone().lerp(b, 0.5), b], 0.012);
    this.lines.build();
    game.scene.add(this.group);
    this.group.updateMatrixWorld(true);
  }

  /** Configure a scratch camera pose (stage-local coordinates). */
  _poseCamera(pose, aspect) {
    const cam = this.game.camera;
    cam.fov = pose.fov || 60;
    cam.aspect = aspect;
    cam.updateProjectionMatrix();
    cam.position.copy(pose.pos).add(this.origin);
    cam.up.set(0, 1, 0);
    cam.lookAt(_v.copy(pose.target).add(this.origin));
    cam.updateMatrixWorld(true);
    return cam;
  }

  /** World point at a given NDC position and view depth. */
  _pointInView(cam, ndcX, ndcY, depth, out) {
    const t = Math.tan((cam.fov * Math.PI) / 360);
    out.set(ndcX * depth * t * cam.aspect, ndcY * depth * t, -depth).applyMatrix4(cam.matrixWorld);
    return out;
  }

  /** Project a stage-local point to canvas pixels. */
  _project(local, w, h, isWorld = false) {
    _v.copy(local);
    if (!isWorld) _v.add(this.origin);
    _v.project(this.game.camera);
    return [(_v.x * 0.5 + 0.5) * w, (1 - (_v.y * 0.5 + 0.5)) * h];
  }

  /**
   * Run a probe view: show the stage, pose the camera, set the time, render, restore.
   * @param {{pos: Vector3, target: Vector3, fov?: number}} pose stage-local camera pose
   * @param {number} hours time of day
   * @param {(w:number, h:number) => object} describe builds the analytic metadata (pixel coords)
   * @param {{blossoms?: boolean, clearSky?: boolean}} [opts]
   * @returns {object} { dataURL, width, height, ...metadata }
   */
  capture(pose, hours, describe, opts = {}) {
    const game = this.game;
    const saved = game.saveViewState();
    this.build();
    this.group.visible = true;
    this.blossomMesh.visible = opts.blossoms !== false;
    const size = game.getRenderSize();
    game.setViewOverride(true);
    this._poseCamera(pose, size.width / size.height);
    // captures must not depend on how long the game has been running
    game.sky.cloudClockOverride = 30;
    game.sky.cloudCoverageOverride = opts.clearSky ? 0 : null;
    game.applyTime(hours, true);
    game.lighting.update(hours, game.camera.position);
    // focus on the subject, exactly as the centre raycast does during play
    const prevFocus = game.postfx.focusTarget;
    game.postfx.setFocus(pose.pos.distanceTo(pose.target), true);
    const dataURL = game.screenshot();
    game.postfx.setFocus(prevFocus, true);
    const meta = describe(size.width, size.height);
    this.group.visible = false;
    this.blossomMesh.visible = false;
    game.setViewOverride(false);
    game.sky.cloudClockOverride = null;
    game.sky.cloudCoverageOverride = null;
    game.restoreViewState(saved);
    return { dataURL, width: size.width, height: size.height, hours, ...meta };
  }

  /**
   * T05 view: dark roof ridge against the sky + a thin straight cable.
   * @returns {object} dataURL plus the analytic edge end points in pixels
   */
  edgeProbe() {
    return this.capture(this.edgeCam, 12, (w, h) => ({
      ridge: { a: this._project(this.ridge.a, w, h), b: this._project(this.ridge.b, w, h), darkSide: 'below' },
      cable: { a: this._project(this.cable.a, w, h, true), b: this._project(this.cable.b, w, h, true) }
    }), { clearSky: true });
  }

  /**
   * T06 view: one wall in the sun and one in the shade at noon.
   * @returns {object} dataURL plus the pixel centres of a lit and a shaded wall patch
   */
  lightingProbe() {
    const pose = { pos: new Vector3(9, 1.6, 8.5), target: new Vector3(3.4, 0.9, 1.6), fov: 55 };
    return this.capture(pose, 12, (w, h) => ({
      lit: this._project(new Vector3(2.4, 0.75, 2.51), w, h),
      shade: this._project(new Vector3(4.01, 0.75, 0.6), w, h),
      patch: Math.round(h * 0.03)
    }), { blossoms: false });
  }

  /**
   * T07 view: the ground next to the tree at 16:30, looking down at the trunk shadow.
   * @param {{shadows?: boolean}} [opts] shadows=false renders the same view without the shadow map
   * @returns {object} dataURL plus pixel coordinates of a segment crossing the shadow edge
   */
  shadowProbe(opts = {}) {
    const game = this.game;
    const sun = game.sky.computeSunDirection(16.5, new Vector3());
    // direction the shadow falls along the ground, and its perpendicular
    const dx = -sun.x;
    const dz = -sun.z;
    const len = Math.hypot(dx, dz);
    const sx = dx / len;
    const sz = dz / len;
    const px = -sz;
    const pz = sx;
    const base = new Vector3(5, 0.001, 4);
    const mid = base.clone().add(new Vector3(sx * 1.6, 0, sz * 1.6)); // on the trunk shadow, 1.6 m out
    const pose = { pos: new Vector3(mid.x + 0.4, 3.4, mid.z + 3.2), target: mid, fov: 50 };
    const prevShadow = game.lighting.shadowEnabled;
    if (opts.shadows === false) game.lighting.setShadowQuality({ shadows: 'off' });
    const result = this.capture(pose, 16.5, (w, h) => ({
      // segment crossing the trunk shadow at right angles
      cross: {
        a: this._project(new Vector3(mid.x - px * 0.9, 0.001, mid.z - pz * 0.9), w, h),
        b: this._project(new Vector3(mid.x + px * 0.9, 0.001, mid.z + pz * 0.9), w, h)
      },
      // open, sun-lit ground south-west of the trunk, clear of every shadow at this hour
      litPatch: this._project(new Vector3(4.4, 0.001, 4.9), w, h),
      patch: Math.round(h * 0.035),
      shadowsOn: opts.shadows !== false
    }), { blossoms: true });
    if (opts.shadows === false) game.lighting.setShadowQuality({ shadows: prevShadow ? 'high' : 'off' });
    return result;
  }

  /**
   * T07 helper: view of the far block's shadow from a camera 20+ m away (still inside the
   * 60 m shadow box) to prove that distant shadows are present.
   * @returns {object} dataURL plus pixel centres of an in-shadow and a lit ground patch
   */
  farShadowProbe() {
    const game = this.game;
    const sun = game.sky.computeSunDirection(16.5, new Vector3());
    const len = Math.hypot(sun.x, sun.z);
    const sx = -sun.x / len;
    const sz = -sun.z / len;
    const reach = (6 / Math.tan(Math.asin(Math.max(sun.y, 0.05)))) * 0.5;
    const inShadow = new Vector3(25 + sx * reach, 0.001, sz * reach);
    const lit = new Vector3(inShadow.x - sz * 2.5, 0.001, inShadow.z + sx * 2.5);
    const pose = { pos: new Vector3(3, 1.65, 6), target: inShadow.clone().lerp(lit, 0.5), fov: 40 };
    return this.capture(pose, 16.5, (w, h) => ({
      inShadow: this._project(inShadow, w, h),
      lit: this._project(lit, w, h),
      patch: Math.round(h * 0.012),
      distance: pose.pos.distanceTo(inShadow)
    }), { blossoms: false });
  }

  /** Remove the stage. */
  dispose() {
    if (!this.built) return;
    this.game.scene.remove(this.group);
    for (const m of this.meshes) m.geometry.dispose();
    this.lines.dispose();
    this.built = false;
  }
}
