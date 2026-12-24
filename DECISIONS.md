# DECISIONS

One line per decision the spec does not cover (decision — reason).

## Environment and tooling
- Plain JavaScript (ES modules) instead of TypeScript — the spec allows either; no compile step keeps the edit/run/test loop short on this laptop.
- three r188 (latest stable at build time), Vite 8, Playwright 1.66 with the Chromium headless shell — "latest stable" per the spec.
- Blender is not installed on this machine, so the bake path is the pure-JS fallback (`tools/bake/fake_bake.js`); `tools/bake/bake_lightmaps.py` is provided for users who have Blender but was not run here.
- Automated tests run at 960x540 (T05 at 1280x720) in SwiftShader — software rendering is ~0.4 s per frame at that size; the pipeline is resolution independent (kernel sizes are in pixels).

## Files added to the prescribed layout
- `src/core/Rng.js` — seeded random + value noise shared by world generation, textures and tests (deterministic builds).
- `src/render/TextureFactory.js` — procedural PBR texture generators; no texture downloads are needed, so the game works offline and stays tiny.
- `src/render/MaterialDefs.js` — material table as pure data so the Node bake tool can read it without a DOM.
- `src/render/ThinLines.js` — camera-facing ribbons for cables (spec 5.8 thin-geometry rule needs a dedicated shader).
- `src/render/ProbeScene.js` — the Stage 1 test stage (roof ridge, cable, fence, tree, sun/shade walls) and the analytic probe views for T05-T07.
- `src/world/GeoBatch.js` — geometry batcher (see "World" below).
- `tools/shot.mjs` — developer screenshot utility used while tuning; `tests/helpers/edgecheck.mjs` — T05 logic shared with T18.

## Renderer
- `PCFShadowMap` instead of `PCFSoftShadowMap` — r188 removed the soft variant (it logs a deprecation warning and falls back); `PCFShadowMap` is now the soft filter (Vogel disk + hardware PCF).
- The shadow shader chunk is patched: configurable tap count (10 High / 8 Medium), receiver-plane depth bias, and a fade to the baked sun visibility at the edge of the 60 m shadow box — wide soft penumbrae without acne or peter-panning, and no hard cut where the dynamic shadow ends.
- Custom ambient-occlusion pass and custom depth-of-field pass — r188 ships no GTAOPass/SAOPass/TAARenderPass in `examples/jsm/postprocessing`; the custom AO is a SAO-style pass from the depth buffer and is cheaper on integrated graphics.
- Scene colour is range-compressed per sample (`c / (1 + max(c))`) before the MSAA resolve and expanded afterwards — a plain HDR resolve leaves hard stair-steps where a bright sky meets a dark roof; this makes the resolve behave like a tone-mapped one.
- Pass order differs from spec 5.2 in one place: OutputPass (tone mapping + sRGB) runs before SMAA and FilmicFinish instead of last — SMAA needs perceptual (display) values to find edges, and grain/vignette/grade are display-referred effects; everything before it (AO, DOF, bloom) stays in linear HDR.
- "SMAA with low weight on High" is implemented as full SMAA followed by the diffusion blur of FilmicFinish — SMAAPass has no weight uniform; the diffusion stage is what sets the final softness.
- FilmicFinish contains a "diffusion" stage (tent blur, taps 1.5 px out, 5-pixel support) — this is what guarantees a gradient of >= 2 px on every edge, including pixel-aligned ones that MSAA/SMAA leave as a clean 1-px step.
- UnrealBloomPass keeps the spec values (0.18 / 0.6 / 0.9) but its high-pass is replaced by a soft-knee, clamped one and its five mip weights are normalised — the stock pass lets whole pixels through above the threshold and sums weights totalling 3, which turned the HDR daytime sky into a white veil over the frame.
- TAA: the "TAA" setting maps to MSAA+SMAA — r188 has no TAARenderPass and a custom jitter+history TAA was not attempted; the spec's fallback rule applies.
- Anti-aliasing "Off" (the T05 baseline) = MSAA 0, SMAA off, diffusion 0 — the diffusion blur is part of the anti-aliasing chain, so "Off" must remove it to be a true baseline.
- The canvas is created with `antialias: true` as required, although the scene is rendered into PostFX's own multisampled target.

## Sky and light
- The analytic sky (three `Sky`, which now includes soft procedural clouds) is rendered into an HDR cube map, one face per frame; the visible dome samples the cube and the same cube feeds PMREM — one expensive sky evaluation serves both the picture and the image-based lighting, which keeps the sky affordable on integrated graphics. No HDRI file is downloaded.
- The sky cube is scaled by `env` when it lights the scene and by `sky` when it is looked at (the visible sky is ~4x brighter than its lighting contribution) — measured: at equal scale the sky lit the scene ten times too strongly and flattened every shadow; the split keeps an airy sky with a ~4:1 sun-to-sky ratio on the ground.
- The lower half of the IBL cube is the bounce light of the sun-lit ground (ground albedo x sun + sky), not sky — gives walls the warm fill that baked GI would, and stops shaded walls from going dead.
- Sun path: rises in the east (+X), culminates in the south (+Z) at 61 degrees, sets in the west (-X); sunrise 5.4 h, sunset 18.95 h — so the overlook must face west for the sunset ending.
- Fog densities from the spec (0.012 day / 0.02 dusk) are multiplied by `fogScale` 0.22 — with FogExp2 the literal values hide everything beyond ~120 m, which would erase the overlook view and the far hills.
- Material colour multipliers above 1 for some textures — albedos were measured (texture mean x colour) and corrected to physically plausible values instead of re-authoring the generators.

## Tests
- Allowed console warnings (T01): "GPU stall due to ReadPixels" (Chromium note when a test reads the canvas back) and "Automatic fallback to software WebGL" (SwiftShader notice). Nothing else is allowed.
- T05 staircase metric: the 50 % luminance crossing is located on every pixel column across the analytic ridge line; the score is the variance of those positions around the best-fit straight line. Intermediate levels are counted inside the 5 %-95 % band of the local contrast.
- T05 probe uses a cloudless sky and a fixed cloud clock — cloud edges behind the cable would be measured as "line", and drifting clouds would make runs differ.
- T05 holds the cable to absolute limits (no gaps, >= 2 px soft profile, position variance < 0.02 px^2) instead of "60 % better than Off" — the ribbon's analytic feathering is not switched off by the AA setting, so the baseline is already smooth.
- T07 measures the shadow on the ratio image (shadows on / shadows off) — dividing cancels the ground texture, which otherwise dominates the profile.
- T06/T07 luminance ratios use relative luminance (sRGB decoded to linear light).
- `SPEC.md` (the brief, verbatim) and `HANDOFF.md` (state notes) sit at the project root — the build moved from the laptop to a cloud session at the owner's request and the new session needs both; `HANDOFF.md` is removed at the end.
- Checkpoint commit in the middle of Stage 2 (`a211c3c`, marked WIP, not verified) — the only way to carry unfinished work to the cloud session; the proper Stage 2 commit follows its verification.
- Real FPS is measured on the laptop after the cloud work, with `npm run benchmark` — a cloud machine has no comparable GPU, so `REPORT.md` may not contain FPS numbers from anywhere else.
- Playable area is about 204 x 116 m instead of "~220 x 160 m" — the town is laid out on five terraces along one main street; more width would only add empty ground, triangles and draw calls on a weak GPU.
- `Layout.js` holds the terrain maths (levels, `terrainHeight`, roads, plots) besides the landmark coordinates — one pure-data module that Node can load for the bake tool and the tests.
- Landmark `cafe` teleports inside the café — the spec describes that landmark by its interior (counter, pour-over station, tables), and T03 allows intentionally dark interiors.
