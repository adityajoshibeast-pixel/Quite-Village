/**
 * MaterialDefs.js — pure-data material table shared by MaterialLibrary (browser) and the
 * geometry batcher / bake tool (which also run in Node, without a DOM).
 * (Added file; see DECISIONS.md.)
 */

/**
 * Material definitions. `tex` names a TextureFactory set, `uv` is tiles per metre
 * (geometry UVs are authored in metres and scaled when added to a batch).
 * `color` multiplies the texture; the products were measured and tuned so the mean albedo of
 * each surface is physically plausible (asphalt ~0.08, concrete ~0.35, white plaster ~0.7,
 * kawara ~0.1, grass ~0.1), which is why some multipliers are above 1.
 */
export const MATERIAL_DEFS = {
  // --- ground & streets
  asphalt: { tex: 'asphalt', uv: [0.25, 0.25], color: [2.15, 2.15, 2.15], env: 0.75, normal: 1.0 },
  roadPaint: { tex: 'concrete', uv: [0.5, 0.5], color: [2.0, 2.0, 1.95], rough: 0.85, env: 0.5 },
  roadPaintYellow: { tex: 'concrete', uv: [0.5, 0.5], color: [1.93, 1.39, 0.28], rough: 0.85, env: 0.5 },
  concrete: { tex: 'concrete', uv: [0.4, 0.4], color: [1.17, 1.17, 1.16], env: 0.5 },
  concreteDark: { tex: 'concrete', uv: [0.4, 0.4], color: [0.65, 0.65, 0.66], env: 0.5 },
  grass: { tex: 'grass', uv: [0.2, 0.2], color: [1.25, 1.12, 1.9], env: 0.35 },
  moss: { tex: 'moss', uv: [0.5, 0.5], color: [1.25, 1.0, 2.1], env: 0.3 },
  gravel: { tex: 'gravel', uv: [0.5, 0.5], color: [1.52, 1.53, 1.52], env: 0.4 },
  dirt: { tex: 'dirt', uv: [0.3, 0.3], color: [0.875, 0.925, 1.11], env: 0.35 },
  stone: { tex: 'stone', uv: [0.6, 0.6], color: [1.25, 1.25, 1.26], env: 0.45 },
  stoneDark: { tex: 'stone', uv: [0.6, 0.6], color: [0.74, 0.74, 0.75], env: 0.45 },
  ishigaki: { tex: 'ishigaki', uv: [0.3, 0.3], color: [1.53, 1.45, 1.57], env: 0.4 },
  // --- architecture
  plaster: { tex: 'plaster', uv: [0.5, 0.5], color: [0.98, 0.985, 0.965], env: 0.45 },
  plasterWarm: { tex: 'plaster', uv: [0.5, 0.5], color: [0.9, 0.82, 0.68], env: 0.45 },
  plasterGrey: { tex: 'plaster', uv: [0.5, 0.5], color: [0.7, 0.71, 0.7], env: 0.45 },
  plasterOchre: { tex: 'plaster', uv: [0.5, 0.5], color: [0.78, 0.64, 0.42], env: 0.45 },
  darkWood: { tex: 'wood', uv: [0.8, 0.8], color: [0.24, 0.333, 0.59], env: 0.5 },
  wood: { tex: 'wood', uv: [0.8, 0.8], color: [0.9, 1.2, 1.76], env: 0.5 },
  woodRed: { tex: 'wood', uv: [0.8, 0.8], color: [1.5, 0.46, 0.56], env: 0.55 }, // torii vermilion
  roofTile: { tex: 'roofTile', uv: [0.48, 0.69], color: [1.5, 1.45, 1.4], env: 0.9, normal: 1.0 },
  roofTileDark: { tex: 'roofTile', uv: [0.48, 0.69], color: [0.9, 0.83, 0.78], env: 0.9 },
  roofTileBrown: { tex: 'roofTile', uv: [0.48, 0.69], color: [2.3, 1.23, 0.72], env: 0.9 },
  metal: { tex: 'metal', uv: [0.5, 0.5], color: [0.78, 0.8, 0.82], env: 1.0 },
  metalRust: { tex: 'metal', uv: [0.5, 0.5], color: [0.72, 0.56, 0.44], env: 0.8 },
  metalGreen: { tex: 'metal', uv: [0.5, 0.5], color: [0.32, 0.45, 0.4], env: 0.9 },
  metalDark: { tex: 'metal', uv: [0.5, 0.5], color: [0.2, 0.21, 0.22], env: 0.9 },
  paper: { tex: 'paper', uv: [1.0, 1.0], color: [1, 1, 1], env: 0.3, emissive: [1.0, 0.82, 0.55], emissiveDusk: 0.55 },
  fabric: { tex: 'fabric', uv: [2.0, 2.0], color: [0.11, 0.17, 0.36], env: 0.3, side: 'double' },
  fabricRed: { tex: 'fabric', uv: [2.0, 2.0], color: [0.62, 0.14, 0.12], env: 0.3, side: 'double' },
  fabricCream: { tex: 'fabric', uv: [2.0, 2.0], color: [0.92, 0.88, 0.78], env: 0.3, side: 'double' },
  bark: { tex: 'bark', uv: [1.4, 0.5], color: [1.17, 1.38, 1.42], env: 0.35 },
  // --- untextured
  glass: { color: [0.2, 0.25, 0.28], rough: 0.05, metal: 0.4, env: 1.25 },
  windowLit: { color: [0.2, 0.25, 0.28], rough: 0.08, metal: 0.3, env: 1.0, emissive: [1.0, 0.74, 0.42], emissiveDusk: 1.6 },
  ceramic: { color: [0.94, 0.93, 0.89], rough: 0.2, metal: 0.0, env: 1.0 },
  ceramicBlue: { color: [0.2, 0.3, 0.52], rough: 0.22, metal: 0.0, env: 1.0 },
  copper: { color: [0.96, 0.58, 0.4], rough: 0.26, metal: 1.0, env: 1.1 },
  steel: { color: [0.79, 0.8, 0.82], rough: 0.3, metal: 1.0, env: 1.1 },
  lampGlow: { color: [1.0, 0.95, 0.85], rough: 0.6, metal: 0.0, env: 0.3, emissive: [1.0, 0.78, 0.48], emissiveDusk: 3.2 },
  // --- vertex-coloured prop batches (one draw call for many small objects)
  propsMatte: { color: [1, 1, 1], rough: 0.85, metal: 0.0, env: 0.45, vertexColors: true },
  propsGloss: { color: [1, 1, 1], rough: 0.35, metal: 0.0, env: 0.9, vertexColors: true },
  propsMetal: { color: [1, 1, 1], rough: 0.42, metal: 0.8, env: 1.0, vertexColors: true }
};
