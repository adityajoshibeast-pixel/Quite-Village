

<pasted_content id="27dd">
# MASTER PROMPT: "Quiet Village" — A Soft, Near-Realistic Japanese Village Walking Game (Three.js)

You are building a complete, playable 3D browser game, and you will **run it yourself, test it yourself, and fix it until every check in Section 12 passes**. Do not hand back work you have not run. Do not say "should work". Show evidence (test output, screenshots you have looked at, measured numbers).

---

## 0. RULES OF ENGAGEMENT (read first)

1. Work autonomously. Make reasonable decisions yourself; do not stop to ask unless something is truly impossible. When you make a decision the spec does not cover, write it in `DECISIONS.md` (one line: decision + reason).
2. Build in the stages of Section 13. At the end of each stage: run the verification for that stage, fix failures, commit (if git is available), then move on.
3. Never leave a stub. Every function named in this spec must exist, be wired into the game, and be exercised by a test.
4. Never fake verification. If a test cannot run (e.g. no browser), say so, install what is needed, or build the closest honest alternative and state its limits.
5. Keep a running `PROGRESS.md`: stage, what passed, what failed, what you fixed.
6. When finished, produce `REPORT.md` containing the results table from Section 12, measured numbers, and screenshots list.

---

## 1. PRODUCT VISION

A quiet, wordless, first-person walking game set in a small Japanese hillside town ("Kasuga-machi", invented) over one day, morning to dusk. There is **no dialogue, no subtitles, no tutorial text paragraphs**. The player wanders, notices details, and performs a few small, satisfying tasks. The mood is calm, warm and cinematic: dappled light through cherry blossoms, soft shadows, gentle wind, distant train crossing bells.

**The most important visual requirement: edges must be SOFT.** No staircase/jagged aliasing on roof lines, power cables, fences, tree silhouettes or shadow edges. The image should feel filmic and slightly diffused, not like a sharp "3D demo".

Target feel: a polished indie game with baked-looking global illumination. It does NOT need to match photoscanned AAA. It must not look like plastic default Three.js.

---

## 2. HARDWARE TARGET & CONSTRAINTS (hard limits)

- Target machine: Lenovo IdeaPad Slim 3, Intel Core i3 (11th gen), 8 GB RAM, **Intel integrated graphics, no dedicated GPU**. Windows, Chrome/Edge.
- No cloud GPU, no paid services, no paid assets. Everything free/CC0 or procedurally generated.
- Targets: 1920x1080 window, **30 FPS minimum, 60 FPS where possible** on the High preset of the target machine; Low preset must hold 30 FPS.
- Memory: total JS heap < 1.2 GB, GPU texture memory < 1 GB, total download of built game < 300 MB (aim < 150 MB).
- Draw calls per frame: < 300 (< 150 on Low). Triangles on screen: < 1.5M (< 600k on Low).
- Load time to first interactive frame: < 20 s on a normal connection (use a loading screen with progress).
- Offline-capable after first load is a bonus, not required.

Because the test sandbox likely has no GPU, **automated tests run with software rendering** (SwiftShader). Therefore FPS is NOT asserted in the sandbox; instead assert rendering correctness, draw calls, triangle counts, memory, and frame-time of the *logic* (see Section 12). Real FPS is measured through an in-game benchmark mode the user can run on their own laptop (Section 11, `benchmark`).

---

## 3. TECH STACK & PROJECT STRUCTURE

- Vite + vanilla JavaScript (ES modules) or TypeScript (your choice; if TS, strict mode). three (latest stable), `three/examples/jsm` for loaders/postprocessing. `vite-plugin-glsl` optional.
- Asset loaders: GLTFLoader + DRACOLoader + KTX2Loader (with fallback to PNG/JPG if KTX2 unavailable), RGBELoader/EXRLoader for HDRI.
- Testing: Playwright (Chromium) + a small Node test runner (Vitest or plain Node). Install Playwright browsers yourself.
- Launch Chromium for tests with software GL flags: `--use-angle=swiftshader --use-gl=angle --enable-unsafe-swiftshader --ignore-gpu-blocklist` (adjust if needed; document the working flags in `TESTING.md`).

Project layout (create exactly this, adjust only with a DECISIONS.md note):

```
quiet-village/
  index.html
  package.json
  vite.config.js
  DECISIONS.md  PROGRESS.md  REPORT.md  TESTING.md  README.md
  public/
    assets/
      models/  textures/  hdri/  audio/
  src/
    main.js                 // bootstraps everything
    core/
      Game.js               // owns systems, main loop
      Clock.js              // fixed-step + variable render
      EventBus.js
      Config.js             // all tunables in one place
      QualityManager.js
      SaveManager.js
      Debug.js              // exposes window.__game test API
    render/
      RendererFactory.js
      PostFX.js
      SkyAtmosphere.js
      LightingRig.js
      MaterialLibrary.js
      Foliage.js
      PetalSystem.js
    world/
      WorldBuilder.js       // assembles the town from layout data
      Layout.js             // coordinates of every landmark
      Streets.js  Buildings.js  Props.js  Vegetation.js
      TrainCrossing.js
      Colliders.js
    player/
      PlayerController.js
      CameraRig.js
      Interactor.js
    gameplay/
      TimeOfDay.js
      TaskManager.js
      PourOverGame.js
      LanternTask.js  BellTask.js  LeafSweepTask.js  DeliveryTask.js
      Npc.js  NpcBrain.js
      MapBoard.js
      PhotoMode.js
      EndingDirector.js
    audio/
      AudioManager.js  AmbientMixer.js  Sfx.js
    ui/
      HUD.js  Menu.js  Settings.js  LoadingScreen.js  Prompts.js
  tests/
    run-all.mjs
    helpers/ (browser launch, screenshot, pixel analysis)
    01-boot.test.mjs ... (one file per area, see Section 12)
  tools/
    bake/ (Blender scripts for lightmap baking, see Section 7)
    assets/ (download/convert scripts, procedural generators)
```

---

## 4. CONFIG (src/core/Config.js)

All numbers live here, nothing magic in code. Required keys (with defaults):

```
player: { height:1.65, radius:0.3, walkSpeed:1.5, runSpeed:3.2, accel:12, friction:10,
          eyeBobAmp:0.012, eyeBobFreq:1.8, mouseSensitivity:0.0022, fovDeg:75, headMovement:0.5 }
time:   { dayLengthRealSeconds:1200, startHour:7.0, endHour:18.5, timeScale:1 }
render: { exposure:0.9, fogDensityDay:0.012, fogDensityDusk:0.02, shadowMapSize:{high:2048,med:1024,low:512},
          pixelRatioCap:{high:1.0,med:1.0,low:0.75} }
quality:{ presets:{ high:{...}, medium:{...}, low:{...} }, adaptive:{enabled:true, targetFps:30, downAfterSec:3, upAfterSec:15} }
interact:{ reach:2.2, holdTimeDefault:0.6 }
audio:  { master:0.8, music:0.5, ambience:0.8, sfx:0.8 }
```

---

## 5. RENDERING SPEC (the soft-edge pipeline) — every item mandatory

### 5.1 RendererFactory.createRenderer(canvas, qualityPreset) -> WebGLRenderer
- `antialias:true` (MSAA on the main framebuffer where available), `powerPreference:"high-performance"`, `stencil:false`.
- `outputColorSpace = SRGBColorSpace`, `toneMapping = ACESFilmicToneMapping` (AgX selectable in settings), `toneMappingExposure = Config.render.exposure`.
- `shadowMap.enabled = true`, type `PCFSoftShadowMap` (VSMShadowMap as an option for High).
- `setPixelRatio(min(devicePixelRatio, Config.render.pixelRatioCap[preset]))`.
- Handles resize and context-loss/restore gracefully (show a calm "reloading" overlay; do not crash).

### 5.2 PostFX (src/render/PostFX.js)
Uses EffectComposer with a **multisampled render target** (`samples:4` on High, 2 on Medium, 0 + SMAA on Low).
Pass order (each can be toggled per preset):
1. RenderPass
2. SAO/GTAO ambient occlusion (half-resolution on Medium, off on Low)
3. Bokeh/DOF (focus distance driven by raycast to screen centre, smoothed; High only; strength modest)
4. UnrealBloom (low strength 0.18, radius 0.6, threshold 0.9)
5. SMAA (always on when MSAA samples = 0; on High as final polish with low weight) **or** TAA with jitter + history if you can make it stable (no ghosting on camera motion; if ghosting appears in tests, fall back to MSAA+SMAA and note it in DECISIONS.md)
6. Custom "FilmicFinish" shader: subtle vignette, 1-2% film grain (animated), gentle chromatic aberration at screen edges (< 0.4 px), colour grade (warm highlights, slightly lifted blacks, LUT or lift/gamma/gain uniforms driven by time of day)
7. OutputPass (tone mapping + sRGB)

Functions: `PostFX.setQuality(preset)`, `PostFX.setFocus(distance)`, `PostFX.setGrade(params)`, `PostFX.render(dt)`, `PostFX.resize(w,h)`, `PostFX.dispose()`.

### 5.3 SkyAtmosphere (src/render/SkyAtmosphere.js)
- Physically-based sky (Three `Sky` addon or a custom analytic sky) + HDRI-based image-based lighting (PMREM) for reflections/ambient.
- `SkyAtmosphere.update(timeOfDayHours)`: sun position/colour/intensity, sky turbidity, ambient colour, fog colour, fog density, exposure nudge. Smooth across the whole day (7:00 cool soft, 12:00 bright neutral, 16:30 warm, 18:00 golden, 18:30 deep orange/pink).
- Soft clouds: a few large, slowly drifting cloud layers (billboards or noise-sky), no hard edges.
- `SkyAtmosphere.getSunDirection()`, `getAmbientColor()`.

### 5.4 LightingRig (src/render/LightingRig.js)
- 1 directional sun (shadow-casting, **cascaded or follows the player within a 60 m box**; soft `radius`/`blurSamples`, `bias` and `normalBias` tuned so no acne or peter-panning, verify visually).
- Hemisphere/ambient light + IBL from HDRI.
- Lightmaps: static architecture uses **baked lightmaps/AO** (Section 7) on UV2 (`lightMap` / `aoMap`). Dynamic objects (player hands, NPC, props the player moves) use the dynamic rig.
- Interior lights (cafe, shrine lanterns): a small number of point lights max (≤ 4 active), plus emissive materials with bloom. Lights fade in as dusk approaches.
- `LightingRig.update(timeOfDay)`, `LightingRig.setShadowQuality(preset)`, `LightingRig.setActiveInteriorLights(list)`.

### 5.5 MaterialLibrary (src/render/MaterialLibrary.js)
- `MeshStandardMaterial` / `MeshPhysicalMaterial` only (no Basic/Lambert except for sky/billboards).
- Each material has albedo, normal, roughness (and AO if not baked). Textures 1K by default, 2K for hero surfaces only; mipmaps on, anisotropy 8 on High / 4 Medium / 1 Low, `colorSpace` set correctly (sRGB for colour, linear for data).
- Required material set: asphalt (wet-ish, painted lines), concrete, dark wood (aged), plaster wall, roof tile (kawara, grey-blue), metal (rust, railing), glass (cheap: transmission off, reflective roughness 0.05 with envMap), paper (shoji), grass, moss, gravel/sand, cherry-blossom petals, fabric (noren curtain), ceramic (cup), coffee (liquid shader), copper/steel kettle.
- `MaterialLibrary.get(name)`, `MaterialLibrary.applyQuality(preset)`, `MaterialLibrary.dispose()`.

### 5.6 Foliage and Cherry Blossoms (src/render/Foliage.js, Vegetation.js)
- Trees use instanced alpha-**hashed/ALPHA_TO_COVERAGE** cards (NOT alpha-test hard cutouts) so leaf edges are soft. Enable `alphaToCoverage` with MSAA.
- Cherry tree: trunk mesh + 3 LODs of blossom cluster cards; per-instance colour variation (white to pale pink), subsurface-like translucency faked with a wrap-lighting term.
- Grass: instanced blades near player (radius 25 m), faded out with distance, wind sway via vertex shader.
- Wind: one global wind function `wind(x,z,t)` shared by grass, leaves, cables, noren curtains, flags.

### 5.7 PetalSystem (src/render/PetalSystem.js)
- GPU instanced (≤ 2000 on High, 500 Low) petals drifting on the wind, spawn near the player, recycle when below ground or beyond 30 m. Soft-edged, slightly translucent, tumble rotation.
- `PetalSystem.update(dt, windVec, playerPos)`, `PetalSystem.setDensity(n)`.

### 5.8 Anti-aliasing special cases (must all look soft)
Overhead power cables (thin lines), railway crossing barriers, fence rails, window frames, roof ridges, distant tree silhouettes against sky. For thin geometry use slightly thicker meshes with distance-based thickness compensation and rely on MSAA/SMAA; verify with the edge-softness test (Section 12, T05).

---

## 6. WORLD DESIGN (src/world)

The town is a compact hillside area, ~220 m x 160 m playable, surrounded by invisible-but-natural boundaries (hedges, walls, steep slopes, a river). Use a right-handed coordinate system, Y up, units = metres. `Layout.js` must export exact coordinates for every landmark below so tests can teleport to them.

Landmarks (name, purpose):
1. `spawn` — a cherry-blossom viewpoint plaza with bench and stone marker (start).
2. `mainStreet` — narrow tarmac lane, white painted markings, manhole covers, utility poles with cables, vending machine, barber pole, small shop signs (kanji textures).
3. `crossing` — railway crossing with animated barriers, flashing red lights, bell sound, a small train that passes on a schedule (every ~4 game-minutes). Player is blocked by barriers while down.
4. `cafe` — wooden, tiled-wall interior; counter; NPC "Master" (barista) who gestures but never speaks; pour-over station; 3 tables. Door opens on interaction.
5. `shrine` — stone steps, torii gate, stone lantern x4, bell with rope, offering box.
6. `mapBoard` — village walking map board near the spawn and one at the crossing.
7. `parcelHouse` — a house where a small parcel waits at the door (delivery task).
8. `garden` — a small residential garden with fallen leaves (leaf-sweep task).
9. `riverside` — path along a small river with a footbridge, reeds, stepping stones.
10. `overlook` — end-of-day location with a bench facing the sea/valley at sunset (ending).

`WorldBuilder.build(scene, quality)` returns `{ colliders, interactables, navPoints, landmarks }`. All static meshes merged per material where possible (`BufferGeometryUtils.mergeGeometries`); instanced where repeated.

### 6.1 Colliders (src/world/Colliders.js)
- Static colliders: axis-aligned boxes + a few oriented boxes + a ground height function `groundHeightAt(x,z)` (terrain/streets have gentle slopes and steps/stairs up to 0.25 m auto-step).
- Spatial hash grid (cell 4 m) for fast queries.
- `Colliders.resolveCapsule(pos, radius, height) -> correctedPos, grounded`
- `Colliders.raycast(origin, dir, maxDist) -> hit | null`
- Dynamic blockers: crossing barriers, doors.

---

## 7. LIGHTING BAKE PIPELINE (tools/bake)

Because the laptop has no strong GPU, global illumination is **baked offline**:
- `tools/bake/bake_lightmaps.py` — a Blender (Cycles, CPU) script run with `blender -b scene.blend -P bake_lightmaps.py`. For each static mesh: smart-UV to UV2, bake combined/diffuse-lighting + AO at 512–1024 px per atlas page, denoise, export PNG/KTX2. Provide time estimate and a LOW setting (fast, 128 samples) and FINAL setting.
- If Blender is not available in your sandbox, implement a **fallback in pure JS** (`tools/bake/fake_bake.js`): bake ambient occlusion by hemisphere raycasting against the collider set into vertex colours / small AO textures, and bake a sun-shadow term for 3 sun angles (morning, noon, evening) blended at runtime. State clearly in REPORT.md which path was used.
- Runtime: static materials receive `lightMap` + `aoMap`; the dynamic sun is still used for specular and the moving shadows near the player. Blend baked/dynamic so there is no double-lighting (verify no over-bright result, T06).

---

## 8. PLAYER, CAMERA, INPUT

### 8.1 Input (Game input layer, inside PlayerController or its own file)
- Keyboard: W/A/S/D (or arrows) move, Shift run, E interact, Tab or M map, P photo mode, Esc menu, Space (no jump; reserved for confirm), 1–4 (photo-mode filter presets).
- Mouse: pointer-lock look; left click = primary action (hold/drag in mini-games); wheel = zoom (photo mode).
- Gamepad (bonus): left stick move, right stick look, A interact.
- `Input.getAxis()`, `Input.isDown(action)`, `Input.consumePressed(action)`, `Input.rebind(action, key)`; supports a **synthetic input injection** API for tests (`__game.input.press('KeyW', durationMs)`).

### 8.2 PlayerController.update(dt)
- Accel/friction movement with walk/run, slope handling, step-up, no sliding on slopes < 35°, footstep timing by distance (surface-aware: asphalt, gravel, wood, grass, stone).
- Eye height smoothing, subtle head bob (disabled when Reduced Motion is on).
- Collision via `Colliders.resolveCapsule`; cannot leave the playable area; cannot clip through walls even at run speed (continuous check with sub-steps).

### 8.3 CameraRig
- Pitch clamp ±85°, FOV from settings (60–100), smooth look (no mouse smoothing by default; optional), "look-at" assist during mini-games (camera eases to the interaction target; player may cancel with Esc).
- `CameraRig.shake(amplitude, duration)` (used lightly for train passing).

### 8.4 Interactor
- Each frame raycast from camera centre within `interact.reach`. If an interactable is hit, show a **small icon prompt** (no paragraphs): a circle with "E" and a 1–3 word label in Japanese + English (e.g. "開ける / Open"). Hold-interactions show a radial progress ring.
- `Interactor.register({id, object3D, label, holdTime, canInteract(), onInteract(), onHoldProgress(p)})`, `Interactor.unregister(id)`, `Interactor.current()`.

---

## 9. GAMEPLAY SYSTEMS (function-level)

### 9.1 TimeOfDay
- `TimeOfDay.hours` (float), `update(dt)`, `setHours(h)`, `pause()/resume()`, `getPhase()` -> `"morning"|"noon"|"afternoon"|"golden"|"dusk"`. Emits events on the EventBus: `time:hour`, `time:phase`, `time:end` (at endHour -> triggers ending).
- A tasteful clock text appears briefly when the phase changes (like the reference "Passed. 5:51 PM" card), nothing permanent on screen.

### 9.2 TaskManager
Tracks tasks: `cafePourOver`, `lightLanterns`(4), `ringBell`, `sweepLeaves`(8 piles), `deliverParcel`. Required API:
- `TaskManager.register(task)`, `start(id)`, `progress(id, value)`, `complete(id)`, `getState()`, `allDone()`.
- Task completion visibly changes the world (see each task) and plays a gentle chime. Order is free. When `allDone()` or time hits endHour, call `EndingDirector.begin()`.
- No quest log text. A subtle **icon strip** (5 small glyphs, filled when done) fades in for 3 s when the player opens the map or finishes a task.

### 9.3 PourOverGame (cafe mini-game) — detailed
Station: kettle, dripper cone with filter and grounds, glass server, cup.
Flow:
1. Interact with the kettle (hold E to pick up). Camera eases to a close-up of the dripper.
2. **Bloom pour:** hold left mouse and draw small circles with the mouse. The pour stream follows a circular path; the app measures circle regularity (angular coverage, radius consistency, centre stability). Feedback is visual only (the water ring on the grounds, the bloom swelling, steam).
3. **Main pours:** 3 pours separated by waiting periods (a visible drawdown timer via the liquid level, no numbers). Too fast/too wide/off-centre lowers the final quality; pouring on the paper edge or overflowing triggers a gentle splash and "try slower" feedback (an animated hint icon).
4. Liquid: a simple custom shader/cylinder for coffee level with a thin crema highlight; droplets from the filter tip; steam particles (soft sprites).
5. Result: quality score 0–100 computed in `PourOverGame.score()`. Serve the cup to the NPC; NPC reacts with an animation per tier (nod / smile / small bow). Any score ≥ 40 completes the task; the tier only changes the NPC reaction and a small cup design on the café wall.
API: `PourOverGame.start()`, `update(dt, mouse)`, `getPourStreamPath()`, `getCircleMetrics()`, `score()`, `finish()`, `cancel()`.
Test hooks: `__game.test.pourPerfect()` simulates perfect circles; `__game.test.pourBad()` simulates bad input; both must yield scores in the expected ranges (≥ 85 and ≤ 40).

### 9.4 LanternTask
4 stone lanterns at the shrine. Hold E to light each (flame particle + warm point light that fades in over 2 s + emissive paper). After lighting, lanterns stay lit; at dusk they glow more. `LanternTask.state()` -> count.

### 9.5 BellTask
Pull the rope: mouse drag down then release. Bell sound with realistic long decay; ripple of birds taking off (instanced birds, soft). Completes on one good pull.

### 9.6 LeafSweepTask
8 piles of leaves; hold left mouse and sweep with a bamboo broom (visible in hands) over each pile; each pile shrinks as leaves are displaced by particles. Pile removed when volume < 5%.

### 9.7 DeliveryTask
Pick up the parcel at `parcelHouse` (E), walk to the cafe, place it on the counter (E). The NPC bows. Parcel is a physical prop carried in front of the camera with sway.

### 9.8 NPC system (Npc.js, NpcBrain.js)
- Skinned character (use a free CC0 rigged model, or a stylised procedural fallback), 3 states: idle, work (barista), wave/bow. A few ambient NPCs: cyclist passing on the street, an elder walking slowly, a cat on a wall (animated tail/ears). They never talk.
- `NpcBrain.update(dt)`: waypoint-based walking along `navPoints`, avoids the player (gentle path bend), pauses to look at the player within 3 m.

### 9.9 TrainCrossing
Schedule: barrier lights flash, bell loops, barriers lower over 3 s, train (low-poly, detailed enough up close) passes for ~6 s with a doppler-ish pass-by and slight camera shake if the player is within 6 m, barriers raise. `TrainCrossing.isBlocking()`, `TrainCrossing.forceTrigger()` (for tests).

### 9.10 MapBoard
Interact with a board -> a full-screen illustrated map (hand-drawn style, generated procedurally on a canvas from `Layout.js`, Japanese + English labels) with a "you are here" marker and landmark icons. Tab/M toggles the same map anywhere. Closes with Esc.

### 9.11 PhotoMode
- Toggle P: HUD hides, time freezes optionally (checkbox).
- Controls: free-ish camera within 3 m of the player's position; wheel zoom (focal length 18–200 mm mapped to FOV), `[`/`]` exposure ±2 EV, `F` toggle focus lock/auto-focus (raycast), aperture slider (DOF strength), filters 1–4 (Natural, Warm Film, Faded, Mono), grid overlay toggle.
- Capture: Space or click -> `PhotoMode.capture()` renders at the chosen resolution (1080p default, up to 4K if GPU allows; on low-end, render tile-by-tile to avoid freezing), downloads PNG named `quietvillage_YYYYMMDD_HHMMSS.png`, and shows a brief shutter flash + sound.
- API: `PhotoMode.enter()`, `exit()`, `setFocalLength(mm)`, `setEV(v)`, `setAperture(f)`, `setFilter(id)`, `capture(width,height) -> Blob`.

### 9.12 EndingDirector
At the end (all tasks done or time reached): the player is guided by a path of petals/lanterns to the overlook; control is softly taken; camera sits on a bench; golden hour to dusk, lanterns glow, train passes in the distance, music swells; slow fade to a simple title card "また明日 — See you tomorrow", then a menu with "Continue wandering" (free roam with time paused at dusk) and "Restart day".
API: `EndingDirector.begin()`, `update(dt)`, `skip()`.

---

## 10. AUDIO (src/audio)

- Web Audio based `AudioManager`: master/music/ambience/sfx buses, user-gesture unlock, spatialised (PannerNode HRTF) sources with distance rolloff.
- Ambience layers crossfaded by area/time: wind, distant birds (morning), cicada-like insects (afternoon), crickets (dusk), river, village hum, train bell, shrine wind chimes.
- Footsteps by surface, door, cup clink, pour water, kettle, broom sweep, bell, camera shutter, UI soft clicks, task chime.
- Music: one soft, slow ambient piano/guitar loop (CC0 or generate a procedural pad with Web Audio if no CC0 file is available), very low volume, fades near tasks.
- No speech at all. `AudioManager.play(id, {position, volume})`, `setBusVolume(bus, v)`, `setListener(camera)`, `suspend()/resume()`; all audio must stop cleanly on pause.

---

## 11. UI, SETTINGS, QUALITY, SAVE, DEBUG

### 11.1 HUD/Prompts/Menu
- Minimalist: centre dot (tiny), interaction prompt icon, brief phase card, task icon strip. Font: a clean humanist sans (system font stack; optionally Noto Sans JP via local file). Soft white text with subtle shadow.
- Main menu: Start, Settings, Credits (credits listing every asset licence), Quit-to-title. Pause menu on Esc (releases pointer lock).
- Loading screen: soft illustration, progress bar tied to real asset progress, tips are icons not text.

### 11.2 Settings (Settings.js) — all persisted via SaveManager
Quality preset (Low/Medium/High/Auto), Resolution scale (50–100%), Anti-aliasing (MSAA+SMAA / SMAA / TAA / Off), Shadows (Off/Low/High), Ambient occlusion on/off, DOF on/off, Bloom on/off, Film grain on/off, Field of view (60–100), Look speed, Head movement (0–100%), **Reduced motion** on/off, Invert Y, Volume sliders (master/music/ambience/sfx), Language labels (JP/EN/Both), Show FPS, Time scale (0.5x–3x), "No timing" (tasks have no time pressure).

### 11.3 QualityManager (src/core/QualityManager.js)
- `QualityManager.apply(preset)` configures renderer, PostFX, shadows, textures, instance counts, grass/petal density, draw distance, anisotropy.
- **Adaptive:** `QualityManager.tick(frameMs)` keeps a rolling average; if FPS < target for `downAfterSec`, step down one notch in this order: DOF off -> AO off -> shadow size down -> resolution scale -90% -> 80% -> 70% -> petals/grass density down; step back up only after `upAfterSec` of headroom (hysteresis, never oscillates more than once per 20 s).
- `QualityManager.getState()` returns the active settings (used by tests).

### 11.4 SaveManager
`SaveManager.load()/save()/reset()` to localStorage: settings, completed tasks, time of day, player position, photos taken count. Versioned; corrupt data must not crash (fall back to defaults).

### 11.5 Debug/Test API (src/core/Debug.js) — REQUIRED, this is how you verify the game
Expose `window.__game` (always available, no cost when unused):
```
__game.ready                      // true after first rendered frame
__game.stats()                    // {fps, frameMs, drawCalls, triangles, geometries, textures, heapMB, quality}
__game.teleport(landmarkName)     // puts player at a landmark facing a defined view direction
__game.setTime(hours)
__game.setQuality(preset)
__game.freeze(true|false)         // stops time/animation advance; rendering continues on demand
__game.step(n, dt)                // advance simulation n fixed steps without wall-clock
__game.renderFrame()              // render exactly one frame synchronously (for deterministic screenshots)
__game.screenshot() -> dataURL    // canvas capture right after renderFrame()
__game.input.press(code, ms) / hold(code) / release(code) / mouse(dx,dy) / click(button,ms)
__game.player.getState()          // pos, vel, grounded, yaw, pitch
__game.interactables()            // list with ids + distance
__game.tasks.getState() / .forceComplete(id)
__game.test.pourPerfect() / pourBad()
__game.test.triggerTrain()
__game.test.edgeProbe()           // see Section 12, T05
__game.errors()                   // list of console errors/warnings captured by the game
__game.benchmark(seconds)         // flies a scripted camera path and reports avg/1%low FPS (for the USER's laptop)
```

---

## 12. VERIFICATION PROTOCOL — YOU MUST RUN THIS YOURSELF

Run with: `npm run build && npm run preview` (or dev server) and `node tests/run-all.mjs`. Every test writes artefacts to `tests/out/` (screenshots, JSON). After running, **open the screenshots yourself and describe what you see**; fix anything that looks wrong (black screens, missing textures, z-fighting, floating objects, harsh edges, over-bright baked light, pink missing-texture, wrong colours).

Pass criteria are strict. If any fail: fix, rerun the whole suite, repeat until all pass or until you hit a documented, truly-impossible limit (then record it in REPORT.md honestly).

| ID | Test | How | Pass criteria |
|----|------|-----|---------------|
| T01 | Boot | Load page headless, wait for `__game.ready` | Ready within 60 s (software GL), zero uncaught exceptions, `__game.errors()` empty (warnings allowed only if listed in DECISIONS.md) |
| T02 | No missing assets | Crawl all requests | 0 failed (404/500) requests; no pink/magenta fallback textures in any teleport screenshot (pixel check for #FF00FF-like dominant regions) |
| T03 | Landmark tour | For each landmark: teleport, `renderFrame`, screenshot | 10 screenshots, none >97% a single colour (not blank), none >2% pure-black pixels outside intentional dark interiors, each looked at and described by you |
| T04 | Time of day | Teleport `spawn`, set time 7, 12, 16.5, 18, 18.5, screenshot each | Mean luminance follows plausible curve (noon brightest, 18.5 darker); colour temperature warmer at 16.5–18 (mean R/B ratio rises); no flicker between adjacent hours |
| T05 | **Edge softness (CRITICAL)** | `__game.test.edgeProbe()` renders a fixed view of a high-contrast diagonal roof ridge against the sky and of a thin power cable; analyse pixel strips perpendicular to the edge. Run for AA configs: Off, SMAA, MSAA+SMAA | With the default config: along ≥ 20 sampled edge positions, the transition from dark to light spans ≥ 3 distinct intermediate luminance levels (i.e. a gradient of ≥ 2 px, no 1-px hard step), AND the "staircase score" (variance of edge-position offsets along a straight edge) is ≥ 60% lower than the AA-Off baseline. Save a side-by-side Off vs Default image and look at it yourself |
| T06 | Lighting sanity | Screenshot a wall in sun and in shade at noon | Lit/shade luminance ratio between 1.6 and 6 (not flat, not blown out); no pixel clipping > 1% of the image |
| T07 | Shadows | Screenshot ground near a tree at 16.5 | Shadow edges are soft (penumbra ≥ 2 px), no acne stripes (high-frequency noise metric below threshold), no missing shadow near player within 60 m |
| T08 | Movement | Hold W 3 s, then run, then strafe | Distance matches speed within 10%; player never ends inside a collider; walking into a wall for 5 s at run speed leaves the player outside it (check 20 random wall teleports + run-into tests) |
| T09 | Collision / bounds | Try to walk off the map from 6 directions | Player cannot leave bounds; never falls below `groundHeightAt - 0.05` |
| T10 | Interaction | For each interactable: teleport near, raycast prompt, press E | Prompt appears within reach, not beyond; interaction triggers the right handler; hold interactions show progress and can be cancelled |
| T11 | Tasks | Complete each task through real simulated input (not only `forceComplete`) at least once; use `forceComplete` for the rest | `tasks.getState()` correct after each; world change observed (lanterns lit emissive > 0, leaf piles removed, parcel on counter); `allDone()` triggers ending |
| T12 | Pour-over | `pourPerfect()` and `pourBad()` plus one scripted real-input run | perfect ≥ 85, bad ≤ 40, real-input run produces a score and completes; no exceptions; liquid level changes monotonic during pour |
| T13 | Train crossing | `triggerTrain()` | Barriers lower then raise; player blocked while down (test by walking into barrier); train mesh traverses fully; audio event fired; no stuck state afterwards |
| T14 | NPCs | Step simulation 60 s | NPCs move along navPoints, never walk through walls, no NaN transforms, animations playing |
| T15 | Photo mode | Enter, change EV/focal/filter, capture | Returns a PNG blob of the requested size; HUD hidden in capture; filter changes mean colour as expected; exits cleanly restoring the previous camera and settings |
| T16 | Map | Open map, close map | Map shows markers for all 10 landmarks; "you are here" matches player position within one map cell; closes with Esc |
| T17 | Settings & persistence | Change 6 settings, reload page | Values persist; corrupt localStorage (inject garbage JSON) -> game still boots with defaults |
| T18 | Quality presets | Cycle Low/Medium/High | `stats()` shows draw calls < 300 (<150 on Low) and triangles under limits on every landmark view; the three presets visibly differ (screenshots differ) while all still pass T05 (edges soft even on Low via SMAA) |
| T19 | Adaptive quality | Simulate slow frames (`QualityManager.tick(50)` x 200) then fast (`tick(8)` x 1000) | Quality steps down in the specified order, then back up with hysteresis, no oscillation faster than 20 s |
| T20 | Memory / leaks | Run 5 min of simulated gameplay, teleport across all landmarks 5 times, toggle photo mode 20 times | JS heap growth < 15%; `renderer.info.memory` geometries/textures do not grow monotonically after warm-up; no unbounded listeners |
| T21 | Audio | Headless audio context | AudioManager initialises after a synthetic gesture, all sound ids resolve to loaded buffers, buses respond to volume, `suspend()` silences everything (check gain nodes) |
| T22 | Ending | Force all tasks + time end | Ending sequence plays to the title card, then both menu options work |
| T23 | Resize / context loss | Resize to 1280x720, 800x600, portrait; call `WEBGL_lose_context` | No crash, UI relayouts, game recovers |
| T24 | Build | `npm run build` | Succeeds, total `dist` size < 300 MB, no warnings about huge chunks > 5 MB without lazy loading |
| T25 | Soak | 10 min of random-walk input with random interactions | No exceptions, no NaN positions, no stuck states |

Additional required evidence:
- **Contact sheet:** a single image with all landmark screenshots at noon and one at golden hour. Look at it and write 5–10 honest sentences on what looks good and what looks weak (jagged edges, flat lighting, repetitive textures, pop-in) and fix the top 3 weaknesses.
- **Frame-time budget table** for the logic (not GPU): average ms per update system over 1000 steps, to prove no system exceeds 1.5 ms per frame on the sandbox CPU.
- **`__game.benchmark(60)` script** for the user: documented in README with exactly how to run it on his laptop and how to read the result; do not claim FPS you did not measure.

Be honest in `REPORT.md`: list every failing/weak item and what is still not at target quality.

---

## 13. STAGES (do them in order; verify each before moving on)

**Stage 1: Foundations + soft-edge renderer.** Project setup, Config, Game loop (fixed step + render), RendererFactory, PostFX (MSAA/SMAA, tone mapping, bloom, grain), SkyAtmosphere + LightingRig basics, a test scene (roof ridge, power cable, fence, tree card) and `edgeProbe`. Tests: T01, T02 (partial), T05, T06, T07. **Do not proceed until T05 passes and you have looked at the Off-vs-Default image.**

**Stage 2: World.** Layout, WorldBuilder, Streets, Buildings, Props, Vegetation, Foliage (alpha-to-coverage), Colliders, TrainCrossing geometry, materials, baked AO (JS fallback or Blender). Tests: T03, T04, T18 (draw calls), T24.

**Stage 3: Player + interaction + UI.** PlayerController, CameraRig, Input (+ synthetic), Interactor, HUD, Menu, Settings, QualityManager, SaveManager, Debug API complete. Tests: T08, T09, T10, T17, T18, T19, T23.

**Stage 4: Gameplay.** TimeOfDay, TaskManager, Lantern/Bell/LeafSweep/Delivery tasks, PourOverGame, Npc + NpcBrain, TrainCrossing logic, MapBoard. Tests: T11, T12, T13, T14, T16.

**Stage 5: Audio, PetalSystem, PhotoMode, Ending, polish.** Tests: T15, T21, T22, T20, T25, final T03–T07 rerun.

**Stage 6: Final pass.** Weakness fixes from the contact-sheet review, README (how to run, controls, settings, how to run benchmark, asset credits), REPORT.md, full suite green.

---

## 14. ASSETS

- Prefer CC0: Poly Haven (textures, HDRIs, models), ambientCG textures, Kenney assets, Sketchfab CC0 models, freesound CC0 audio. Record every asset in `public/assets/CREDITS.md` (name, author, licence, URL). Check network access first: if downloads are blocked in your sandbox, **generate procedural fallbacks** (noise textures, simple procedural buildings, synthesized audio) so the game still runs, and list "replace with real assets" tasks in README with exact filenames to drop in.
- Compress: textures to KTX2/WebP/JPG at max 2K, models via gltf-transform (Draco/meshopt), audio as OGG/MP3 at 96–128 kbps.
- Total size target in Section 2.

---

## 15. CODE QUALITY RULES

- No global mutable state outside the Game object (except `window.__game`).
- Every system has `init()`, `update(dt)`, `dispose()`; dispose frees geometries, materials, textures, listeners.
- No allocations in hot loops (reuse Vector3/Quaternion); no `new` inside `update` for per-frame objects.
- All timing uses the game clock, never `Date.now()` in gameplay.
- Every public function has a short JSDoc (params, returns). No dead code.
- Lint (ESLint) must pass; run it.

---

## 16. DEFINITION OF DONE

The game is done only when:
1. `npm run build` passes and the game runs from `dist` via a static server.
2. All tests T01–T25 pass and artefacts exist in `tests/out/`.
3. You have personally viewed the screenshots and the contact sheet and recorded your honest assessment, with the top weaknesses fixed.
4. README explains: run, controls, settings, benchmark, asset swap-in, licences.
5. REPORT.md contains the test table with measured values, known limitations, and a plain statement of how realistic the final look is.

Start with Stage 1 now. Do not ask for permission between stages.
</pasted_content id="27dd">
