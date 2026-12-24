/**
 * Layout.js — the plan of Kasuga-machi: exact coordinates of every landmark, the terrain
 * profile, streets, water, the railway and every building plot (spec section 6).
 * Pure data and maths (no three.js, no DOM), so the bake tool and the tests can import it.
 *
 * Axes: right-handed, Y up, metres. +X = east (uphill, shrine), -X = west (sea),
 * +Z = south (river), -Z = north. The sun travels east -> south -> west.
 */

/** Ground levels of the town's benches (m above the sea). */
export const LEVEL = { sea: 0, lower: 2, mid: 6.5, upper: 11, shrine: 17, overlook: 21 };

/** Hard limits of the playable area (the visible boundaries sit just inside). */
export const BOUNDS = { minX: -97.3, maxX: 106.5, minZ: -59, maxZ: 54.2 };

/** Slopes between the benches: [x0, x1, y0, y1]. */
export const RAMPS = [
  [-22, 6, LEVEL.lower, LEVEL.mid],
  [30, 56, LEVEL.mid, LEVEL.upper]
];

/** The river: a walled channel flowing west into the sea. */
export const RIVER = { zMin: 42, zMax: 50, depth: 1.7, water: 0.45, xMin: -98, xMax: 130 };

/** Single-track railway running north-south across the lower town. */
export const TRACK = { x: -78, half: 2.6, gauge: 1.07, zNorthPortal: -70, zSouthPortal: 66, bridgeZ0: 41, bridgeZ1: 51 };

/** Sea wall and coast. */
export const COAST = { wallX: -98, wallTop: 2.95 };

/** Shrine precinct and its stair. */
export const SHRINE = { x0: 80, x1: 108, z0: -18, z1: 18, stairX0: 66, stairX1: 80, stairHalf: 3, steps: 36 };

/** Overlook plateau. */
export const OVERLOOK = { x0: 80, x1: 97, z0: -58, z1: -44 };

/**
 * Ramp with rounded ends: 0 at t<=0, 1 at t>=1, constant slope in between.
 * @param {number} t
 * @returns {number}
 */
export function softRamp(t) {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  const a = 0.12;
  const s = 1 / (1 - a);
  if (t < a) return (s * t * t) / (2 * a);
  if (t > 1 - a) return 1 - (s * (1 - t) * (1 - t)) / (2 * a);
  return s * (t - a / 2);
}

/**
 * Height of the town's benches and ramps (depends on x only).
 * @param {number} x
 * @returns {number}
 */
export function baseProfile(x) {
  if (x <= RAMPS[0][0]) return LEVEL.lower;
  if (x < RAMPS[0][1]) return LEVEL.lower + (LEVEL.mid - LEVEL.lower) * softRamp((x - RAMPS[0][0]) / (RAMPS[0][1] - RAMPS[0][0]));
  if (x <= RAMPS[1][0]) return LEVEL.mid;
  if (x < RAMPS[1][1]) return LEVEL.mid + (LEVEL.upper - LEVEL.mid) * softRamp((x - RAMPS[1][0]) / (RAMPS[1][1] - RAMPS[1][0]));
  return LEVEL.upper;
}

/** Level of the eastern highland (shrine terrace, overlook) as a function of z. */
function eastLevel(z) {
  if (z < -42) return LEVEL.overlook;
  if (z < -18) return LEVEL.shrine + (LEVEL.overlook - LEVEL.shrine) * softRamp((-18 - z) / 24);
  if (z <= 26) return LEVEL.shrine;
  if (z < 38) return LEVEL.shrine - (LEVEL.shrine - LEVEL.upper) * softRamp((z - 26) / 12);
  return LEVEL.upper;
}

/**
 * Height of the stone retaining wall that carries the shrine terrace above the upper bench.
 * @param {number} z
 * @returns {number} metres (0 where the highland is level with the bench)
 */
export function terraceJump(z) {
  return Math.min(3, 0.5 * (eastLevel(z) - LEVEL.upper));
}

/** Wooded hillside rising beyond a boundary; d = distance past the foot of the hill. */
function hill(d) {
  return d <= 0 ? 0 : 13 * (1 - Math.exp(-d / 16)) + 0.18 * d;
}

function smooth01(t) {
  const c = t < 0 ? 0 : t > 1 ? 1 : t;
  return c * c * (3 - 2 * c);
}

/**
 * x of the shoreline for a given z: the town lies in a bay between two wooded capes.
 * @param {number} z
 * @returns {number}
 */
export function coastX(z) {
  return COAST.wallX - 46 * smooth01((-62 - z) / 34) - 34 * smooth01((z - 58) / 30);
}

/**
 * Height of the river bed below the surrounding ground.
 * @param {number} x
 * @returns {number} bed height (m)
 */
export function riverBed(x) {
  return Math.min(baseProfile(x), LEVEL.upper) - RIVER.depth;
}

/**
 * Terrain height (bare ground, without roads, floors or steps).
 * @param {number} x
 * @param {number} z
 * @returns {number} y in metres
 */
export function terrainHeight(x, z) {
  let h = baseProfile(x);
  if (x > SHRINE.stairX0 + 0.7) {
    // behind its retaining wall the highland climbs to the shrine terrace / the overlook
    const jump = terraceJump(z);
    const top = eastLevel(z);
    const t = Math.min((x - SHRINE.stairX0 - 0.7) / (SHRINE.stairX1 - SHRINE.stairX0 - 0.7), 1);
    h = LEVEL.upper + jump + (top - LEVEL.upper - jump) * softRamp(t);
    // the stair corridor is cut a little deeper so the stone steps sit on top of it
    const az = Math.abs(z);
    if (az < SHRINE.stairHalf + 1.6 && x < SHRINE.stairX1 + 0.5) {
      const ts = Math.min((x - SHRINE.stairX0) / (SHRINE.stairX1 - SHRINE.stairX0), 1);
      const stair = LEVEL.upper + (LEVEL.shrine - LEVEL.upper) * ts - 0.45;
      const k = smooth01((az - SHRINE.stairHalf - 0.4) / 1.2);
      h = stair + (h - stair) * k;
    }
  }
  // wooded hills north, south and east
  const dHill = Math.max(-61 - z, z - 56.5, x - 109);
  h += hill(-61 - z) + hill(z - 56.5) + hill(x - 109);
  if (dHill > 0) {
    // uneven ridge lines on the surrounding hills (outside the playable area only)
    const k = Math.min(dHill / 45, 1);
    h += k * (4.5 * Math.sin(x * 0.021 + 1.3) * Math.cos(z * 0.017 - 0.4) + 2.4 * Math.sin(x * 0.047 - z * 0.039) + 3.5);
  }
  // railway cuttings towards the two tunnel portals
  if (Math.abs(x - TRACK.x) < TRACK.half + 1.2 && ((z < -59 && z > TRACK.zNorthPortal - 1.2) || (z > 55 && z < TRACK.zSouthPortal + 1.2))) {
    const k = smooth01((Math.abs(x - TRACK.x) - TRACK.half - 0.2) / 1.0);
    h = LEVEL.lower + (h - LEVEL.lower) * k;
  }
  // river channel
  if (z > RIVER.zMin && z < RIVER.zMax && x > RIVER.xMin - 30 && x < RIVER.xMax) h = Math.min(h, riverBed(x));
  // sea: rock revetment below the sea wall, cliffs around the capes
  const cx = coastX(z);
  if (x < cx) {
    const t = cx - x;
    h = Math.max(Math.min(h, 1.15 - t * 0.34), -3.2);
  }
  return h;
}

/**
 * Road surfaces. Rectangles are axis-aligned: [x0, z0, x1, z1].
 * kind: 'asphalt' (lanes), 'stone' (paving), 'path' (gravel), 'concrete' (promenade).
 * lines: painted edge lines ('both' | 'none').
 */
export const ROADS = [
  { id: 'main', kind: 'asphalt', rect: [-87, -2.6, 62, 2.6], lines: 'both', axis: 'x' },
  { id: 'coast', kind: 'asphalt', rect: [-93, -58, -87, 41.5], lines: 'both', axis: 'z' },
  { id: 'laneA-n', kind: 'asphalt', rect: [-60, -46, -56, -2.6], lines: 'none', axis: 'z' },
  { id: 'laneA-s', kind: 'asphalt', rect: [-60, 2.6, -56, 37], lines: 'none', axis: 'z' },
  { id: 'laneB-n', kind: 'asphalt', rect: [-28, -46, -24, -2.6], lines: 'none', axis: 'z' },
  { id: 'laneB-s', kind: 'asphalt', rect: [-28, 2.6, -24, 37], lines: 'none', axis: 'z' },
  { id: 'laneC-n', kind: 'asphalt', rect: [14, -46, 18, -2.6], lines: 'none', axis: 'z' },
  { id: 'laneC-s', kind: 'asphalt', rect: [14, 2.6, 18, 37], lines: 'none', axis: 'z' },
  { id: 'north-1', kind: 'asphalt', rect: [-56, -46, -28, -42], lines: 'none', axis: 'x' },
  { id: 'north-2', kind: 'asphalt', rect: [-24, -46, 14, -42], lines: 'none', axis: 'x' },
  { id: 'upper', kind: 'asphalt', rect: [57, -32, 61, -2.6], lines: 'none', axis: 'z' },
  { id: 'riverside', kind: 'path', rect: [-72, 37, 18, 40.5], axis: 'x' },
  { id: 'southbank', kind: 'path', rect: [-56, 50.7, -22, 53.7], axis: 'x' },
  { id: 'promenade', kind: 'concrete', rect: [-97.35, -58, -93, 41.5], axis: 'z' },
  { id: 'plaza', kind: 'stone', rect: [54.5, 2.6, 66, 26], axis: 'x' },
  { id: 'forecourt', kind: 'stone', rect: [62, -4.2, 66, 2.6], axis: 'x' },
  { id: 'sando', kind: 'stone', rect: [80, -1.7, 98.6, 1.7], axis: 'x' },
  { id: 'overlookPath', kind: 'path', rect: [86.4, -44, 89.6, -18], axis: 'z' },
  { id: 'overlookYard', kind: 'path', rect: [80.5, -57, 95.5, -44], axis: 'x' }
];

/** Height offsets of road surfaces above the bare terrain, by kind. */
export const ROAD_LIFT = { asphalt: 0.03, concrete: 0.05, stone: 0.06, path: 0.02 };

/**
 * Landmarks: where `__game.teleport(name)` puts the player (feet position) and what they look at.
 * `label` is shown on the walking map (Japanese / English).
 */
export const LANDMARKS = {
  spawn: { pos: [60.6, 11.06, 15.6], target: [-40, 12.2, 24], jp: '桜の広場', en: 'Cherry plaza' },
  mainStreet: { pos: [-51, 2.03, 0.5], target: [0, 5.6, -0.4], jp: '本通り', en: 'Main street' },
  crossing: { pos: [-68.6, 2.03, 0.7], target: [-100, 2.9, -0.6], jp: '踏切', en: 'Crossing' },
  cafe: { pos: [-43.3, 2.17, -5.6], target: [-39.4, 3.25, -9.9], jp: '喫茶店', en: 'Cafe' },
  shrine: { pos: [82.6, 17, 0], target: [100, 18.6, 0], jp: '神社', en: 'Shrine' },
  mapBoard: { pos: [62.3, 11.06, 6.4], target: [64.4, 12.5, 6.4], jp: '案内板', en: 'Map board' },
  parcelHouse: { pos: [-47.9, 2.03, -43.3], target: [-48.05, 2.9, -47], jp: '届け物の家', en: 'Parcel house' },
  garden: { pos: [20.3, 6.5, 30.6], target: [26.5, 6.9, 29.2], jp: '庭', en: 'Garden' },
  riverside: { pos: [-57.2, 2.02, 38.9], target: [-40, 1.9, 44.8], jp: '川辺', en: 'Riverside' },
  overlook: { pos: [84.4, 21.02, -50.4], target: [-15, 13.4, -16], jp: '見晴らし台', en: 'Overlook' }
};

/** Extra named viewpoints (tests, map boards, benchmark path); not shown on the map. */
export const VIEWPOINTS = {
  cafeFront: { pos: [-40.4, 2.03, 1.7], target: [-40.6, 3.7, -4] },
  mapBoardCrossing: { pos: [-69.3, 2.03, 4.3], target: [-71.4, 3.5, 4.3] },
  shrineSteps: { pos: [60, 11.03, 0], target: [80, 16, 0] },
  seaWall: { pos: [-94.6, 2.05, 8], target: [-140, 1.5, 14] },
  upperStreet: { pos: [40, 8.4, 0.4], target: [-60, 3.2, 0] },
  bridge: { pos: [-50, 2.1, 46], target: [-20, 1.4, 46] },
  northLane: { pos: [-30, 2.03, -44], target: [10, 6.4, -44] }
};

/**
 * Building plots. Each row: id, centre x, centre z, frontage width, depth, facing
 * ('S' front towards +Z, 'N', 'E' towards +X, 'W'), floors, style, roof, options.
 * Styles: plaster (white walls, exposed timber), board (dark charred boards),
 * machiya (lattice town house), mortar (grey post-war house).
 */
export const BUILDINGS = [
  // main street, lower town, north side (fronts face the sun)
  { id: 'tabako', cx: -66.75, cz: -7.8, w: 8.5, d: 8.4, face: 'S', floors: 2, style: 'plaster', roof: 'roofTile', shop: 'tabako' },
  { id: 'barber', cx: -50.75, cz: -7.8, w: 7.5, d: 8.4, face: 'S', floors: 2, style: 'mortar', roof: 'roofTileBrown', shop: 'barber' },
  { id: 'sake', cx: -31.55, cz: -7.8, w: 5.9, d: 8.4, face: 'S', floors: 2, style: 'machiya', roof: 'roofTileDark', shop: 'sake' },
  // main street, lower town, south side
  { id: 'bike', cx: -66.75, cz: 7.8, w: 8.5, d: 8.4, face: 'N', floors: 2, style: 'board', roof: 'roofTileDark', shop: 'bike' },
  { id: 'yaoya', cx: -50.5, cz: 7.8, w: 8, d: 8.4, face: 'N', floors: 2, style: 'plaster', roof: 'roofTile', shop: 'yaoya' },
  { id: 'books', cx: -41.5, cz: 7.8, w: 8, d: 8.4, face: 'N', floors: 2, style: 'machiya', roof: 'roofTile', shop: 'books' },
  { id: 'ls4', cx: -32.55, cz: 7.8, w: 7.9, d: 8.4, face: 'N', floors: 2, style: 'mortar', roof: 'roofTileBrown', vending: true },
  // main street on the first slope
  { id: 'rn1', cx: -18.5, cz: -7.8, w: 8, d: 8.4, face: 'S', floors: 2, style: 'plaster', roof: 'roofTileDark' },
  { id: 'rn2', cx: -8.5, cz: -7.8, w: 8, d: 8.4, face: 'S', floors: 2, style: 'machiya', roof: 'roofTile' },
  { id: 'rn3', cx: 1.25, cz: -7.6, w: 7.5, d: 8, face: 'S', floors: 1, style: 'board', roof: 'roofTile' },
  { id: 'rs1', cx: -18.5, cz: 7.8, w: 8, d: 8.4, face: 'N', floors: 2, style: 'board', roof: 'roofTile' },
  { id: 'rs2', cx: -8, cz: 7.8, w: 8, d: 8.4, face: 'N', floors: 1, style: 'plaster', roof: 'roofTileDark' },
  { id: 'rs3', cx: 1.5, cz: 7.6, w: 7, d: 8, face: 'N', floors: 2, style: 'mortar', roof: 'roofTile' },
  // mid bench
  { id: 'kome', cx: 10, cz: -7.8, w: 6.8, d: 8.4, face: 'S', floors: 2, style: 'machiya', roof: 'roofTileDark', shop: 'kome' },
  { id: 'mn2', cx: 22.8, cz: -7.8, w: 8.4, d: 8.4, face: 'S', floors: 2, style: 'plaster', roof: 'roofTile' },
  { id: 'ms1', cx: 10, cz: 7.8, w: 6.8, d: 8.4, face: 'N', floors: 2, style: 'board', roof: 'roofTile' },
  { id: 'ms2', cx: 23.5, cz: 7.6, w: 9, d: 8, face: 'N', floors: 1, style: 'plaster', roof: 'roofTileDark' },
  // second slope, north side (the south side is the cherry slope below the plaza)
  { id: 'un1', cx: 34.8, cz: -7.8, w: 7.6, d: 8.4, face: 'S', floors: 1, style: 'plaster', roof: 'roofTile' },
  { id: 'un2', cx: 43.8, cz: -7.8, w: 7.6, d: 8.4, face: 'S', floors: 2, style: 'board', roof: 'roofTileDark' },
  // upper bench
  { id: 'up1', cx: 52.6, cz: -11.4, w: 9.4, d: 8, face: 'E', floors: 2, style: 'plaster', roof: 'roofTile' },
  { id: 'up2', cx: 52.6, cz: -23, w: 10, d: 8, face: 'E', floors: 1, style: 'machiya', roof: 'roofTileDark' },
  { id: 'up3', cx: 57.5, cz: -36.6, w: 10, d: 8, face: 'S', floors: 2, style: 'board', roof: 'roofTile' },
  // north lane, north side
  { id: 'parcelHouse', cx: -51.5, cz: -50.6, w: 9, d: 8, face: 'S', floors: 2, style: 'plaster', roof: 'roofTile', door: 'right', doorW: 0.95 },
  { id: 'nl2', cx: -41.25, cz: -50.6, w: 7.5, d: 8, face: 'S', floors: 1, style: 'board', roof: 'roofTileDark' },
  { id: 'nl3', cx: -32, cz: -50.6, w: 7, d: 8, face: 'S', floors: 2, style: 'mortar', roof: 'roofTileBrown' },
  { id: 'nl4', cx: -17, cz: -50.6, w: 8, d: 8, face: 'S', floors: 2, style: 'plaster', roof: 'roofTileDark' },
  { id: 'nl5', cx: -6, cz: -50.6, w: 8, d: 8, face: 'S', floors: 1, style: 'machiya', roof: 'roofTile' },
  { id: 'nl6', cx: 8.5, cz: -50.6, w: 8, d: 8, face: 'S', floors: 2, style: 'board', roof: 'roofTile' },
  // north lane, south side
  { id: 'ns1', cx: -50.5, cz: -37.6, w: 8, d: 7.6, face: 'N', floors: 1, style: 'plaster', roof: 'roofTileDark' },
  { id: 'ns2', cx: -40, cz: -37.6, w: 8, d: 7.6, face: 'N', floors: 2, style: 'machiya', roof: 'roofTile' },
  { id: 'ns3', cx: -31.3, cz: -37.6, w: 5.4, d: 7.6, face: 'N', floors: 2, style: 'board', roof: 'roofTileBrown' },
  { id: 'ns4', cx: -17, cz: -37.6, w: 8, d: 7.6, face: 'N', floors: 1, style: 'mortar', roof: 'roofTile' },
  { id: 'ns5', cx: -5, cz: -37.6, w: 8, d: 7.6, face: 'N', floors: 2, style: 'plaster', roof: 'roofTile' },
  { id: 'ns6', cx: 8, cz: -37.6, w: 8, d: 7.6, face: 'N', floors: 1, style: 'board', roof: 'roofTileDark' },
  // houses on the side lanes, north half
  { id: 'aw1', cx: -64.8, cz: -20.5, w: 9, d: 8.4, face: 'E', floors: 2, style: 'board', roof: 'roofTile' },
  { id: 'aw2', cx: -64.8, cz: -35, w: 10, d: 8.4, face: 'E', floors: 1, style: 'plaster', roof: 'roofTileDark' },
  { id: 'ae1', cx: -51.4, cz: -24.5, w: 9, d: 8, face: 'W', floors: 2, style: 'machiya', roof: 'roofTile' },
  { id: 'bw1', cx: -32.6, cz: -23.5, w: 9, d: 8, face: 'E', floors: 1, style: 'plaster', roof: 'roofTile' },
  { id: 'be1', cx: -19.4, cz: -25, w: 10, d: 8, face: 'W', floors: 2, style: 'mortar', roof: 'roofTileDark' },
  { id: 'cw1', cx: 9.9, cz: -25, w: 10, d: 7, face: 'E', floors: 2, style: 'plaster', roof: 'roofTile' },
  { id: 'ce1', cx: 22.6, cz: -27, w: 10, d: 8, face: 'W', floors: 1, style: 'board', roof: 'roofTileDark' },
  // houses on the side lanes, south half
  { id: 'aw3', cx: -64.8, cz: 18.5, w: 9, d: 8.4, face: 'E', floors: 1, style: 'machiya', roof: 'roofTileDark' },
  { id: 'aw4', cx: -64.8, cz: 30.5, w: 9, d: 8.4, face: 'E', floors: 2, style: 'plaster', roof: 'roofTile' },
  { id: 'ae2', cx: -51.4, cz: 19, w: 10, d: 8, face: 'W', floors: 2, style: 'board', roof: 'roofTile' },
  { id: 'bw2', cx: -32.6, cz: 19, w: 10, d: 8, face: 'E', floors: 2, style: 'plaster', roof: 'roofTileDark' },
  { id: 'be2', cx: -19.4, cz: 18.5, w: 10, d: 8, face: 'W', floors: 1, style: 'plaster', roof: 'roofTile' },
  { id: 'be3', cx: -19.4, cz: 30, w: 9, d: 8, face: 'W', floors: 2, style: 'machiya', roof: 'roofTileBrown' },
  { id: 'cw2', cx: 9.9, cz: 19, w: 10, d: 7, face: 'E', floors: 1, style: 'board', roof: 'roofTile' },
  { id: 'cw3', cx: 9.9, cz: 30.5, w: 9, d: 7, face: 'E', floors: 2, style: 'mortar', roof: 'roofTileDark' },
  // riverside houses (fronts face the river)
  { id: 'rv1', cx: -50.75, cz: 32.4, w: 7.5, d: 8, face: 'S', floors: 2, style: 'machiya', roof: 'roofTile' },
  { id: 'rv2', cx: -41, cz: 32.4, w: 8, d: 8, face: 'S', floors: 1, style: 'board', roof: 'roofTileDark' },
  { id: 'rv3', cx: -32.05, cz: 32.4, w: 6.9, d: 8, face: 'S', floors: 2, style: 'plaster', roof: 'roofTile' },
  { id: 'rv4', cx: -8, cz: 32.4, w: 8, d: 8, face: 'S', floors: 1, style: 'plaster', roof: 'roofTileBrown' }
];

/** The café (enterable): outer footprint and door. Front faces south onto the main street. */
export const CAFE = { x0: -45.5, x1: -35.5, z0: -11.6, z1: -3.6, floor: 2.17, ceiling: 5.15, doorX: -43.3, doorW: 1.0, wall: 0.16 };

/** The garden house and its walled garden (leaf-sweep task). */
export const GARDEN = { house: { cx: 25, cz: 21.2, w: 9, d: 7.4 }, x0: 18.7, x1: 29.7, z0: 25.4, z1: 35.6, gateZ: 30.6 };

/** Footbridge and stepping stones across the river. */
export const FOOTBRIDGE = { x: -50, half: 1.05, z0: 40.9, z1: 50.9 };
export const STEPPING = { x: -28, z0: 42, z1: 50, top: 1.02, count: 9 };

/** Map boards: [x, z, facing yaw (radians, 0 = facing +Z)]. */
export const MAP_BOARDS = [
  { id: 'mapBoard', x: 64.6, z: 6.4, yaw: -Math.PI / 2 },
  { id: 'mapBoardCrossing', x: -71.6, z: 4.3, yaw: Math.PI / 2 }
];

/** Waypoint graph for ambient characters: nodes [x, z] and links by index. */
export const NAV = {
  nodes: [
    [-86, 0], [-70, 0], [-58, 0], [-42, 0], [-26, 0], [-8, 0], [16, 0], [36, 0], [59, 0], // 0-8 main street
    [-58, -44], [-26, -44], [16, -44], // 9-11 north lane
    [-58, 38.6], [-26, 38.6], [16, 38.6], // 12-14 riverside
    [-90, 0], [-90, -40], [-90, 32], // 15-17 coast road
    [59, -28], [59, 14] // 18-19 upper lane, plaza
  ],
  links: [
    [0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 7], [7, 8],
    [2, 9], [4, 10], [6, 11], [9, 10], [10, 11],
    [2, 12], [4, 13], [6, 14], [12, 13], [13, 14],
    [0, 15], [15, 16], [15, 17], [8, 18], [8, 19]
  ],
  /** Closed loops walked by the ambient characters (node indices). */
  routes: {
    elder: [3, 4, 10, 9, 2, 3],
    cyclist: [16, 15, 0, 1, 2, 3, 4, 13, 12, 2, 1, 0, 15, 17, 15, 16]
  }
};

/**
 * True when a point lies inside a rectangle [x0, z0, x1, z1] grown by a margin.
 * @param {number[]} r @param {number} x @param {number} z @param {number} [m]
 * @returns {boolean}
 */
export function inRect(r, x, z, m = 0) {
  return x >= r[0] - m && x <= r[2] + m && z >= r[1] - m && z <= r[3] + m;
}

/**
 * The road under a point, if any (higher surfaces win where they overlap).
 * @param {number} x @param {number} z @param {number} [margin]
 * @returns {object|null} entry of ROADS
 */
export function roadAt(x, z, margin = 0) {
  let best = null;
  for (let i = 0; i < ROADS.length; i++) {
    const r = ROADS[i];
    if (inRect(r.rect, x, z, margin) && (!best || ROAD_LIFT[r.kind] > ROAD_LIFT[best.kind])) best = r;
  }
  return best;
}

/** Footprint rectangle [x0, z0, x1, z1] of a building plot. */
export function footprint(b) {
  const alongX = b.face === 'S' || b.face === 'N';
  const hx = (alongX ? b.w : b.d) / 2;
  const hz = (alongX ? b.d : b.w) / 2;
  return [b.cx - hx, b.cz - hz, b.cx + hx, b.cz + hz];
}

/** Rectangles covered by buildings (plots plus the special buildings). */
export const FOOTPRINTS = [
  ...BUILDINGS.map(footprint),
  [CAFE.x0, CAFE.z0, CAFE.x1, CAFE.z1],
  [GARDEN.house.cx - GARDEN.house.w / 2, GARDEN.house.cz - GARDEN.house.d / 2, GARDEN.house.cx + GARDEN.house.w / 2, GARDEN.house.cz + GARDEN.house.d / 2],
  [98.6, -7.5, 107, 7.5] // shrine hall
];

/**
 * Ground cover weights of the bare terrain at a point: how much grass, gravel and bare soil.
 * Drives the terrain texture blend, where grass blades grow and the footstep sound.
 * @param {number} x @param {number} z
 * @param {{grass:number, gravel:number}} out receives the weights (soil = 1 - grass - gravel)
 * @returns {{grass:number, gravel:number}} out
 */
export function groundCover(x, z, out) {
  let grass = 0;
  let gravel = 0;
  const inTown = x > -97 && x < 66 && z > -60 && z < 41.5;
  if (!inTown) grass = 1;
  // shrine court and overlook yard are raked gravel
  if (x > SHRINE.x0 - 0.5 && x < SHRINE.x1 && z > SHRINE.z0 && z < SHRINE.z1) {
    gravel = 1;
    grass = 0;
  }
  if (inTown) {
    // yards: soil with weeds; lawns on the river bank, the cherry slope and the plaza edge
    grass = 0.28;
    if (z > 40.3) grass = 1;
    if (x > 29 && x < 55 && z > 3.4 && z < 37) grass = 1; // cherry slope
    if (x > 53 && z > 26 && z < 41.5) grass = 1;
    if (x > GARDEN.x0 && x < GARDEN.x1 && z > GARDEN.z0 && z < GARDEN.z1) grass = 0.85;
    if (x < -73.5 && x > -84) gravel = 0.85; // beside the track
    if (x > 53 && x < 66 && z > -32 && z < 2.6) gravel = 0.5; // upper bench yards
  }
  // track ballast
  if (Math.abs(x - TRACK.x) < TRACK.half + 0.6) {
    gravel = 1;
    grass = 0;
  }
  if (z > RIVER.zMin && z < RIVER.zMax) {
    gravel = 0.9;
    grass = 0;
  }
  out.grass = grass;
  out.gravel = gravel;
  return out;
}
