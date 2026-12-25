import { DAM_INFO } from './Terrain.js';
export const LAKE_LEVEL = 236, SEA_LEVEL = 0;
/** Downstream side of the dam axis. */
export const behindDamXZ = (x, z) => (x - DAM_INFO.x) * DAM_INFO.nx + (z - DAM_INFO.z) * DAM_INFO.nz < 0;
/** Does a rectangle (or a point) touch the reservoir? Hollows elsewhere may lie lower than the lake and stay dry. */
export const inLakeBox = (x0, z0, x1, z1) => x1 > 890 && x0 < 3170 && z1 > -4640 && z0 < -3545;
