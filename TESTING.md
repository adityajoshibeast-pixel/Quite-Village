# TESTING

## Run

```
npm install
npx playwright install --only-shell chromium   # once
npm run build
node tests/run-all.mjs                # whole suite
node tests/run-all.mjs --only=T05,T06 # selected tests (results.json is merged)
node tests/run-all.mjs --no-build     # reuse dist/
```

The runner builds the game if needed, serves `dist/` from a local static server on a free port
(equivalent to `npm run preview`), launches headless Chromium and runs every
`tests/NN-*.test.mjs`. Artefacts go to `tests/out/`: screenshots, `results.json` (all checks with
measured values) and `results.md` (the table used in REPORT.md).

## Working software-GL flags

Chromium is launched with (see `tests/helpers/browser.mjs`):

```
--use-angle=swiftshader --use-gl=angle --enable-unsafe-swiftshader --ignore-gpu-blocklist
--disable-gpu-vsync --autoplay-policy=no-user-gesture-required
--enable-precise-memory-info --js-flags=--expose-gc
```

Verified on this machine with Playwright 1.66 (Chromium headless shell): WebGL2 context,
half-float render targets, multisampled render targets with depth textures and hardware shadow
comparison all work under SwiftShader. A 960x540 frame of the full pipeline takes about 0.4 s
in software, so FPS is never asserted in the suite.

## How tests stay deterministic

- `__game.freeze(true)` stops the real-time loop; frames are rendered on demand with
  `__game.renderFrame()` / `__game.screenshot()`, time advances only through `__game.step(n, dt)`.
- Probe captures pin the cloud clock, set the time of day explicitly and restore the previous
  camera and time afterwards.
- World generation, textures and task layouts use seeded random numbers (`Config.world.seed`).

## Developer utilities

- `node tools/shot.mjs --out=name.png [--w=960 --h=540] [--file=snippet.js]` boots the built game
  headless and saves a screenshot to `tests/out/`; the optional snippet runs in the page first.
- `node tools/benchmark.mjs` opens the game in a real, GPU-accelerated Chrome window and runs
  `__game.benchmark()` (see README) — this is the only place where FPS is measured.
