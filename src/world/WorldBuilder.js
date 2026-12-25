import * as THREE from 'three';
import { Terrain } from './Terrain.js';
import { Land } from './Land.js';
import { Streets } from './Streets.js';
import { Vegetation } from './Vegetation.js';
import { WorldStreamer } from './WorldStreamer.js';
import { Colliders } from './Colliders.js';
import { RoadGraph } from './RoadGraph.js';
import { Interiors } from './Interiors.js';
import { TrainCrossing } from './TrainCrossing.js';
import { TreeRenderer, GrassField } from '../render/Foliage.js';
import { setSignRects } from './Kit.js';
import { Layout } from './Layout.js';
/** Loads compiled world data and wires terrain, streaming, planting, interiors and the railway together. */
export class WorldBuilder {
  static async load(assets) { const [world, h, r, signs] = await Promise.all([assets.json('world/world.json'), assets.buffer('world/height.bin'), assets.buffer('world/region.bin'), assets.json('textures/signs.json')]); setSignRects(signs); const u = new Uint16Array(h), f = new Float32Array(u.length), g = world.grid; for (let i = 0; i < u.length; i++) f[i] = u[i] * g.sc + g.off; const terrain = new Terrain(g, f, world, { ...world.regionGrid, data: new Uint8Array(r) }); return { world, terrain }; }
  /**
   * @param {THREE.Scene} scene @param {object} quality preset
   * @returns {{colliders,interactables,navPoints,landmarks,streamer,graph,interiors,train,...}}
   */
  static build(scene, quality, ctx) {
    const { lib, origin, bus, wind, renderer, data } = ctx; const root = new THREE.Group(); root.name = 'world'; scene.add(root); origin.onRebase(() => { root.position.set(-origin.x, 0, -origin.z); root.updateMatrixWorld(); lib.U.uOriginT.value.set(origin.x / 128, origin.z / 128, 0, 0); });
    const { world, terrain } = data; const colliders = new Colliders(), land = new Land(terrain, world), streets = new Streets(terrain, world), veg = new Vegetation(terrain, land); const trees = new TreeRenderer(renderer, scene, lib, wind); trees.build(); const graph = new RoadGraph(world, Layout);
    const streamer = new WorldStreamer({ root, lib, terrain, land, streets, veg, colliders, trees, origin, world, bus }); const grass = new GrassField(scene, lib, (x, z, d, o) => { const c = veg.cover(x, z, d, o); if (c) { const m = streamer.meshHeight(x, z); if (Math.abs(m - c.y) < 0.6) c.y = m - 0.03; } return c; }); const interiors = new Interiors({ root, scene, lib, colliders, world, terrain, origin, bus, assets: ctx.assets, streamer }); streamer.siteLod = (g, id) => interiors.lod(g, id); const train = new TrainCrossing({ root, scene, lib, colliders, world, origin, bus, streamer });
    const navPoints = Layout.landmarks.map(l => ({ id: l.id, x: l.x, y: l.y, z: l.z, region: l.region, access: l.access })).concat(train.navPoints());
    return { root, colliders, interactables: ctx.interactables, navPoints, landmarks: Layout.landmarks, streamer, graph, terrain, land, trees, grass, interiors, train, world };
  }
}
