/** three.js layers as bit masks. 0 holds what stands in the world, 1 the small things a mirror of 64 lines cannot show (wires, cloth, shrubs, rooms, far houses), 2 land, water, roads and sky. */
export const LAYER = { things: 1, small: 2, land: 4, all: 7 };
/** Put an object on one of them. */
export const layer = (o, mask) => { o.layers.mask = mask; return o; };
