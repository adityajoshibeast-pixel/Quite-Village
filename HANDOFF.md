# HANDOFF — continuing "Quiet Village" in a cloud session

Written 2026-12-24, when the build moved from the owner's laptop to a cloud session (the laptop
is switched off overnight). Read, in this order: this file, `SPEC.md` (the full brief, verbatim),
`PROGRESS.md`, `DECISIONS.md`, `TESTING.md`. Remove this file in the final commit, once
everything in it is done or recorded elsewhere.

## 1. How to work

- `SPEC.md` is the contract. Its rules of engagement (section 0) apply unchanged: work
  autonomously through the stages of section 13; at the end of each stage run that stage's
  checks, fix failures, commit, update `PROGRESS.md`; record every decision the spec does not
  cover in `DECISIONS.md` (one line: decision + reason); never leave a stub; never fake a
  verification; finish with `REPORT.md`. Do not ask for permission between stages.
- **Performance is the owner's stated priority** ("pay attention to FPS"). The target is a weak
  machine: Lenovo IdeaPad Slim 3, i3-1115G4 (2 cores / 4 threads), 8 GB RAM, Intel UHD
  integrated graphics, 1920x1080, Chrome/Edge on Windows 11. See section 7.
- **Real FPS cannot be measured in the cloud.** Tests run in SwiftShader, where FPS is not
  asserted. Never write an FPS number that was not measured on the laptop. Build the measuring
  tools (section 7) and leave the FPS cells of `REPORT.md` explicitly "not yet measured — run
  `npm run benchmark` on the laptop".

## 2. Where things stand

| Stage | State |
|---|---|
| 1 Foundations + soft-edge renderer | Done, verified 5/5 (T01, T02, T05, T06, T07), commit `f4b91f1` |
| 2 World | **In progress.** Code written, **never executed, linted or rendered** (commit `a211c3c`, marked WIP) |
| 3-6 | Not started |

Stage 2 files and their state:

- `src/world/GeoBatch.js` — Stage 1 file, extended: occluder recording (`recordOccluders`,
  `occluders`), `gable()`, `limb()`, `decal()`, material-level `cast: false`. The patch was
  smoke-tested in Node once; nothing else was.
- `src/world/Layout.js` — pure data and maths: levels, terrain height, roads, 10 landmarks,
  52 building plots, café, garden, shrine, river, railway, nav graph. Runs in Node (checked:
  `terrainHeight` gives the expected levels).
- `src/world/Colliders.js` — 2.5D collision (boxes, oriented boxes, spatial hash, capsule
  resolve, raycast). Untested.
- `src/world/Streets.js` — terrain, roads, river, footbridge, stepping stones, coast, shrine
  stair, railway, street markings; helpers `gridSurface`, `railRun`, `wallRun`, `groundPieces`,
  `openIntervals`. Untested.
- `src/world/Buildings.js` — house generator, enterable café with interior, garden house,
  shrine buildings, torii. Untested.
- `src/world/Props.js` — plot walls / fences / hedges / gates, utility poles and cables,
  shop-front goods, vending machines, bicycles, benches, stone lanterns, map boards, plaza,
  overlook, shrine court, garden, edge barriers. Untested.
- **Not written yet:** `src/world/{WorldBuilder,Vegetation,TrainCrossing}.js`, the decal atlas,
  the grass renderer, `tools/bake/fake_bake.js`, `tools/bake/bake_lightmaps.py`,
  `tools/benchmark.mjs`, tests 03, 04 and 08-25, everything in `src/player`, `src/gameplay`,
  `src/ui`, `QualityManager`, `SaveManager`, `PetalSystem`, `REPORT.md`, `README.md`,
  `public/assets/CREDITS.md`.
- `src/audio/` + `tools/audio/smoke.mjs` — written by a helper, lint-clean, sound synthesis
  smoke-tested in Node, not reviewed and not integrated (see section 6).

`Game.js` still shows the Stage 1 probe stage (`ProbeScene`, at the origin) as the scene. Tests
T05-T07 depend on that stage: keep it, but move it far from the village (or toggle it) when the
world is integrated, and rerun T05-T07.

## 3. Environment facts

- Node 26 / npm 11 on the laptop, three **0.188.0**, vite 8, playwright 1.66, pngjs, eslint.
  `npm run lint` must stay clean (`eslint src tests tools`).
- three r188 differences that already cost time: `PCFSoftShadowMap` is gone (use
  `PCFShadowMap`); there is no `GTAOPass` / `SAOPass` / `TAARenderPass` (Stage 1 has its own
  SAO); the `Sky` addon has built-in clouds and deprecates `turbidity`; a directional light's
  radiance is albedo x I x cos / pi; `alphatest_fragment` already sharpens alpha with `fwidth`
  when `alphaToCoverage` is on; the vertex prefix always declares `attribute vec2 uv`.
- Tests: `node tests/run-all.mjs [--only=T05] [--no-build]`; modules export
  `{ id, name, async run(ctx) }`. Rendering tests took 40-100 s each on the laptop.
  `tools/shot.mjs --out=name.png [--w= --h=] [--eval="js"] [--file=snippet.js] [--gpu]` boots
  `dist`, freezes the game, runs a snippet and saves a screenshot — use it to look at the world.
- **In the cloud:** run `npm ci`, then make a headless Chromium available
  (`npx playwright install chromium`, with `--with-deps` if system libraries are missing).
  Check `tests/helpers/browser.mjs` and `tools/shot.mjs` for Windows-only assumptions (browser
  channel / paths, `--gpu`) and make them work on Linux without breaking Windows. If no
  browser can be installed, say so in `PROGRESS.md`, verify what Node can verify (world build
  smoke test, colliders, bake, lint, `vite build`) and list the browser tests as "not run".
- No Blender anywhere: the bake uses the JS fallback (`tools/bake/fake_bake.js`); still write
  `tools/bake/bake_lightmaps.py` as the spec asks, and say in `REPORT.md` which path was used.

## 4. Conventions already fixed (do not change without a reason)

- **Axes:** east = +X, south = +Z, west = -X (the sea), north = -Z. `computeSunDirection`:
  7:00 east-south-east at 22 deg, noon due south at 61 deg.
- **Soft-edge pipeline (Stage 1):** MSAA HalfFloat target + per-sample HDR compression ->
  custom SAO -> half-res DOF -> combine -> patched bloom -> output -> SMAA -> filmic finish
  (5-px diffusion tent, CA, grade, vignette, grain).
- **Bake format:** vertex attribute `bake` (Uint8 x4, normalised). `bake.x` = AO (multiplies
  indirect diffuse; specular by mix 0.75); `bake.yzw` = sun visibility at 8 h / 12 h / 16.5 h,
  blended by `uBakeWeights` and used as the far shadow term (`qvFarShadow`) beyond the 60 m
  dynamic shadow box. Planned output: `public/assets/bake/bake.bin` + `bake.json` (per bucket
  key: vertex count, offset, checksum), produced by a `prebuild` step that is skipped when the
  geometry hash is unchanged; fetched at runtime and applied by bucket key; status exposed in
  `__game.stats()`.
- **Build pipeline:** pure-geometry builders (`buildStreets(ctx)`, `buildBuildings(ctx)`,
  `buildProps(ctx)`, later `buildVegetation`, `buildTrainCrossing`) fill one build context that
  is shared by the browser (`WorldBuilder`) and by Node (`fake_bake.js`). Everything static
  merges into one mesh per material through `GeoBatch`; `recordOccluders` collects big boxes
  for the bake (rays against occluder boxes + a terrain height march + soft tree-crown
  spheres).
- **Collision model:** capsule = circle in XZ against boxes with `yMin` / `yMax`; a box whose
  top is within `stepUp` (0.27) of the feet is a floor or a step; drops over `maxDrop` (0.6) and
  terrain steeper than `maxSlope` (0.84) block movement; hard clamp to `BOUNDS`. Rotation
  convention in `Colliders.js`: world->local `lx = dx*cos - dz*sin; lz = dx*sin + dz*cos`.
- **Town:** sea level 0, lower town 2, middle bench 6.5, upper bench 11, shrine 17, overlook 21.
  The profile depends on x only, so north-south lanes are level; ramps along the main street
  (z = 0). River channel z 42-50 flowing west, railway at x = -78 with the crossing at z = 0,
  sea wall at x = -98, shrine stair x 66-80, plaza (spawn) on the upper bench, café
  x -45.5…-35.5, z -11.6…-3.6. All numbers live in `Layout.js`. The playable area is about
  204 x 116 m, smaller than the spec's "~220 x 160" (record in `DECISIONS.md`).
- `LANDMARKS.cafe` is a view inside the café (the spec allows dark interiors in T03).

## 5. What the new world code expects but does not exist yet

Written from memory of the code — verify each item against the files.

**Build context (`ctx`)**, to be created in `WorldBuilder.js`: `batch` (GeoBatch), `colliders`,
`rng`, `facades[]`, `anchors{}`, `lights[]`, `indoor[]`, `interactables[]`,
`ground(x, z)` (terrain + road lift; `Layout.js` still lacks a `groundLevel` helper),
`addLocalBox(cx, cy, cz, w, h, d, opts)` (transforms by the batch's current matrix; `addBox`
when axis-aligned, `addOBB` otherwise), `decalWall(name, u, v, w, h, out, material)`,
`decalFlat(name, x, z, w, d, yaw, material)`, `cloth(material, u, v, w, h, out)`,
`card(texName, pos, size, center, colour, lodNear, lodFar, euler, phase)` (a foliage card),
`cable(a, b, sag, radius)` (ThinLines), `atlasScale(name)` / `atlasOffset(name)`.

**GeoBatch** has `push(matrix)`, `pushAt(x, y, z, rotY)`, `pop()`,
`box(material, cx, cy, cz, w, h, d, rotY, opts)`,
`cyl(material, cx, cy, cz, rBottom, rTop, h, segments, opts)` (`opts.open` = no caps),
`gable`, `limb(material, a, b, r0, r1, segments, opts)`, `decal`, `quad`, `add`,
`tilt(rotX, rotZ)` (a matrix for `push()`), and in `add()` the options `uvScale` (kept UVs x
`uvScale` x `def.uv` + `uvOffset`) and per-vertex `color` copying for vertex-coloured buckets
(terrain splat). Those last three were added and tested in Node at the handoff.

**Checked at the handoff:** all six files in `src/world` pass `node --check`, and `Streets`,
`Buildings`, `Props` and `Colliders` import cleanly in Node (so every cross-file import
resolves); `npx eslint src/world` is clean. No function in them has been called yet.

**Materials** (add to `MaterialDefs.js`, with `MaterialLibrary` support where they need
shader work): `terrain` (splat: grass map + soil / gravel blended by vertex colour r/g with
noise), `paving`, `riverBed`, `water` and `sea` (two scrolling `waterNormal` samples in world
XZ, time uniform), `waterStill`, `rail`, `tunnelDark`, `decal` / `decalLit` / `decalAlpha`
(atlas, polygon offset), `woodFloor`, `tile`, `glassClear`, `glassBottle`, `lampAlways`,
`noren` / `norenWhite` (cloth with wind sway, `uv.y` = metres below the pole), `rope`,
`paperWhite`, `concreteBlock`, `concretePole`, `hedge`; an indoor variant for dynamic
materials (`get(name, 'indoor')`).

**Decal atlas cells** (canvas-drawn, kanji shop signs etc.; the rect table must be usable in
Node): `manhole`, `tomare`, `signTabako`, `signBarber`, `signSake`, `signBike`, `signYaoya`,
`signBooks`, `signKome`, `signCafe`, `signCafeTall`, `menuBoard`, `picture1`, `picture2`,
`poleSign`, `vending1`, `vending2`, `nameplate1`…`nameplate4`, `barberPole`, `sakeLabel`,
`aboard`, `mapBoard`, `markerKanji`, `busStop`, `timetable`.

**Still to design and build:** `Vegetation.js` (cherry trees = trunk + limbs + blossom cards in
3 LOD bands 0-35 / 35-80 / 80+ m with per-instance white-to-pink colour, pines, cedars,
broadleaf, bamboo, shrubs, reeds, forest backdrop on the hills); camera-following instanced
grass within 25 m using a height / mask data texture; `Foliage` needs a `customDepthMaterial`
and a camera-position uniform for LOD; card textures should become DataTextures so fully
transparent texels keep the mean colour (today they are black, which gives dark fringes and
blocky blossoms); `TrainCrossing.js` (static signals and crossbucks + dynamic barrier arms,
lights, two-car train; logic in Stage 4); sliding café door as a dynamic collider; interior
lights from `ctx.lights`; the coast road has no bridge deck over the river mouth yet (it just
ends at a railing).

**Suggested order:** make the five world files load in Node -> `WorldBuilder` with a Node-safe
static assembly -> a Node smoke script (triangles per material, collider count, no exceptions)
-> vegetation and crossing geometry -> integrate in `Game.js` (`__game.teleport(name)`,
`__game.landmarks()`) -> bake tool -> look at all ten landmarks with `tools/shot.mjs` and fix
what is wrong -> tests T03, T04, T18 (draw-call part), T24, rerun T01, T02, T05-T07 -> commit.

## 6. Audio

A helper wrote the procedural audio system (every sound is synthesised, nothing downloaded)
and was stopped at the handoff, before its final report. State on the laptop: all four files
exist, `npx eslint src/audio tools/audio` is clean, and `node tools/audio/smoke.mjs` passes
(37 sounds, 62 variations, 21.1 MB of Float32 data, generated in 518 ms). `Sfx.js` is thereby
exercised; `AudioManager.js` and `AmbientMixer.js` have **never run** (they need Web Audio)
and nobody has reviewed any of the three. Review them against this contract and integrate
them in Stage 5 (T21):

- `Sfx.js`: `SOUND_DEFS` (id -> `{bus, loop, variations, sampleRate, channels, gain,
  refDistance?, generate(sampleRate, rng, variationIndex) -> Float32Array[]}`),
  `listSoundIds()`, `renderSound(id, variationIndex, seed) -> {sampleRate, channels}`. Ids:
  `step_asphalt`, `step_gravel`, `step_wood`, `step_grass`, `step_stone` (4 variations each),
  `door_slide`, `cup_clink`, `pour_water` (loop), `kettle` (loop), `drip`, `splash`,
  `steam_puff`, `broom_sweep`, `leaf_rustle`, `bell_shrine`, `bell_rope`, `bird_flap`,
  `lantern_light`, `parcel_pick`, `parcel_place`, `shutter`, `ui_click`, `ui_soft`,
  `task_chime`, `phase_chime`, `crossing_bell` (loop), `train_pass`, `train_horn`,
  `wind_chime`, `amb_wind`, `amb_birds`, `amb_cicada`, `amb_crickets`, `amb_river`, `amb_sea`,
  `amb_village`, `music_pad` (stereo loop).
- `AudioManager({bus, settings})`: `async init(onProgress)`, `async unlock()`, `get unlocked`,
  `play(id, {position, volume, rate, loop, bus, refDistance, maxDistance, variation})` ->
  voice `{id, playing, stop(fadeSec), setVolume(v, rampSec), setRate(r, rampSec),
  setPosition(x, y, z)}` or `null`, `stopAll(fadeSec)`, `setBusVolume(bus, v)`,
  `getBusVolume(bus)`, `setListener(camera)`, `update(dt)`, `async suspend()`,
  `async resume()`, `getState()`, `hasSound(id)`, `dispose()`; emits `audio:play {id}` (even
  while locked) and `audio:unlocked`.
- `AmbientMixer(audio)`: `init()`, `update(dt, env {hours, riverDistance, seaDistance,
  shrineDistance, streetDistance, indoors, focus, ending})`, `getLevels()`, `setEnabled(on)`,
  `dispose()`.
- `tools/audio/smoke.mjs`: renders every sound in Node and checks length, peak and silence.

## 7. Performance plan (the owner's priority)

- Budgets from the spec: draw calls < 300 (< 150 on Low), triangles < 1.5 M (< 600 k on Low),
  30 FPS minimum on High at 1920x1080 and on Low in every case, JS heap < 1.2 GB, GPU textures
  < 1 GB, load < 20 s. `renderer.info` also counts the shadow and post passes, so aim for a
  main pass of 70-90 calls, a shadow pass under 40 and about 200 k static triangles.
- One merged mesh per material, instancing for everything repeated, no allocation in per-frame
  code, no per-object materials. Keep the number of GeoBatch buckets (materials x cast flag x
  region) small — every bucket is a draw call in the main pass and possibly in the shadow pass.
- The Stage 1 post chain is expensive for an integrated GPU. Low must really strip it (MSAA 0,
  pixel-ratio cap 0.75, no DOF, no AO, small shadow map) and Medium must sit clearly between.
  `QualityManager` adapts in the spec's order (DOF off -> AO off -> shadow size down ->
  resolution 90 / 80 / 70 % -> petals / grass down) with at least 20 s hysteresis.
- Build `__game.benchmark(seconds)` (walks a fixed camera path through the town, returns mean
  / 1 % low FPS, frame-time percentiles, draw calls, triangles, heap) and `tools/benchmark.mjs`
  (`npm run benchmark`: starts the installed Chrome or Edge **with the real GPU** at 1920x1080,
  runs the benchmark on Low, Medium and High, writes `tests/out/benchmark.json` and prints a
  table). Document both in `TESTING.md`. The owner runs them on the laptop afterwards; presets
  are then tuned from those numbers.
- The frame-time budget table of spec section 12 (no system over 1.5 ms across 1000 steps) can
  be measured in the cloud: it is CPU time of the game systems, not GPU time. Say in the
  report which machine it was measured on.

## 8. Known weak points seen in Stage 1 (fix in passing)

Blossom cards look blocky and dark-fringed when magnified; cables are faint at distance (use a
radius of about 0.016-0.02 m for village lines); the bark texture is low-resolution; the noon
image is pale on large concrete surfaces; the horizon is brighter than the fog colour.
