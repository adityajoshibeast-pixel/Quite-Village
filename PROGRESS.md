# PROGRESS

## Stage 1 — Foundations + soft-edge renderer

**Built:** project setup (Vite, ESLint, Playwright), Config, EventBus, fixed-step Clock, Game loop,
RendererFactory (context loss overlay), PostFX (MSAA HDR target, custom AO + DOF, bloom, SMAA,
FilmicFinish), SkyAtmosphere (analytic sky -> cube -> dome + PMREM, time-of-day key table),
LightingRig (sun with following 60 m shadow box, hemisphere, interior light pool),
MaterialLibrary + procedural TextureFactory, Foliage (alpha-to-coverage cards), ThinLines
(cables), GeoBatch, the probe stage and `edgeProbe`, the test runner and helpers.

**Tests (software GL, measured):**

| Test | Result | Key numbers |
|------|--------|-------------|
| T01 Boot | PASS | ready in < 5 s, 0 exceptions, `__game.errors()` empty |
| T02 Assets (partial: probe stage only) | PASS | 0 failed requests, 0 % magenta |
| T05 Edge softness | PASS | default: 3-4 intermediate levels at all 24 positions, gradient 2.8-3.4 px, staircase 79 % lower than Off; SMAA only: 76 % lower |
| T06 Lighting | PASS | lit/shade ratio 2.2, 0 % clipped |
| T07 Shadows | PASS | penumbra 12-14 px at 960x540, no acne, shadow present 27 m away |

**What failed on the way and how it was fixed:**

1. *First frame was almost white.* Isolated with pipeline variants to the bloom stage: the stock
   UnrealBloomPass passes whole pixels above the threshold and sums five mips with total weight
   3, so the HDR sky became a veil. Fixed with a soft-knee, clamped high-pass and normalised mip
   weights (spec values kept).
2. *Lighting flat, T06 ratio 1.25.* Measured the sky cube: it lit the scene ~10x too strongly
   relative to the sun. Recalibrated sun / sky / exposure keys against measurements, added
   ground bounce to the lower IBL hemisphere, corrected material albedos. Ratio now 2.2.
3. *Cable invisible (T05: 837 gaps).* The camera-facing ribbon was back-face culled; made the
   material double sided.
4. *T05: only 2 intermediate levels at pixel-aligned positions.* Widened the diffusion kernel to
   a 5-pixel support (taps 1.5 px out) so aligned edges also get a gradient.
5. *T05 staircase score exploded after the relighting.* The analysis strip was long enough to
   reach the dark verge under the ridge near the gable; shortened the strip and skipped the
   first fifth of the ridge. Baseline now matches theory (0.085 px^2 ~ 1/12).
6. *T07: sun-lit ground 6 % darker with shadows on.* Added receiver-plane depth bias to the
   shadow filter (kept), then found the measuring patch itself sat in the penumbra of the house
   shadow; moved it to open ground.

**Looked at:** `t05_off_vs_default.png` (stair-steps on the ridge with AA off, smooth ~3 px
gradient with the default; cable continuous in both), `t05_edge_default.png`,
`t06_lighting_probe.png`, `t07_shadow_on.png` (soft trunk shadow, dappled blossom shadow, bluish
soft house shadow, no acne).

**Noted for later stages:** blossom cards look blocky when magnified close to the camera
(fix in Stage 2 with the real trees); cables need a slightly larger radius to read at distance.

---

## Stage 2 — World (in progress; checkpoint 2026-12-24)

**Status: not verified.** The work was interrupted to move the build from the laptop to a
cloud session; nothing below has been executed in a browser, linted or rendered yet.

**Written:** `src/world/Layout.js` (town design: levels, terrain, roads, 10 landmarks, 52
plots, café, garden, shrine, river, railway), `Colliders.js`, `Streets.js`, `Buildings.js`,
`Props.js`; `GeoBatch.js` extended (occluder recording, `gable`, `limb`, `decal`).

**Checked so far:** `Layout.terrainHeight` in Node at 22 points (levels 2 / 6.5 / 11 / 17 / 21
as designed, sea below 0, river bed 0.3, hills rising outside the bounds); the GeoBatch patch
in Node (box + gable + limb with occluder recording). Nothing else.

**Not written:** `WorldBuilder`, `Vegetation`, `TrainCrossing`, decal atlas, grass, new
materials, bake tools, tests T03 / T04 / T18 / T24. See `HANDOFF.md` for the full list, the
conventions and the missing pieces the new files rely on.

**Audio (ahead of Stage 5):** a helper wrote `src/audio/{Sfx,AudioManager,AmbientMixer}.js` and
`tools/audio/smoke.mjs` (all sounds synthesised). Measured: eslint clean; the Node smoke test
passes (37 sounds, 62 variations, 21.1 MB, 518 ms). Not reviewed, not integrated, and
`AudioManager` / `AmbientMixer` have never run in a browser.
