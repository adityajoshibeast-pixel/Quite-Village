# Report

Quiet Village | The Long Way Home, build of 25 December 2026. The tables were measured on the delivered `dist/` and are filled by
`node tools/report.mjs` from `tests/out/*.json`. Targets and measurements stand in separate columns. What was not measured is listed under
"Limitations" and nowhere else counted as done.

## Delivered

| What | Where |
|---|---|
| Playable build, static files | `dist/` |
| Source | `src/`, `tools/`, `public/assets/` |
| Tests, results and test pictures | `tests/`, `tests/out/` |
| Landmarks at noon and in golden light | `evidence/contact/landmarks.jpg` |
| Cabin and interiors | `evidence/contact/cabin-interiors.jpg` |
| The three weakest views, before and after | `evidence/weakest/` |
| Every picture taken on the way to the first delivery, grouped by view, mistake next to correction | `evidence/gallery/index.html` |
| Both cars at home, and the red one at 200 mph | `evidence/second-car/` |
| Soft edges, Off next to MSAA next to the default | `tests/out/T05-compare-high.png`, `-medium.png`, `-low.png` |
| Controls, settings, asset replacement, licences, laptop measurement | `README.md` |
| Choices and their reasons, order of work, test rules and findings | `DECISIONS.md`, `PROGRESS.md`, `TESTING.md` |

## Device and environment

Linux in a cloud workspace, two CPU cores, **no graphics card**. Headless Chromium from Playwright 1.63; WebGL 2 is computed on the processor by
Mesa llvmpipe, the name the browser reported (`tests/out/T01.json`). Node.js 22, three.js 0.188.0, Vite 8.4.6. Flags are in `TESTING.md`.
One High frame at 1920 × 1080 takes several seconds there. **No frame rate for a real computer has been measured or is claimed**; `README.md`
has the exact steps for a laptop.

## Tests T01 to T30

T31 is an addition: the same game played with fingers on a phone-sized screen. T32 is another: the second car.

This is the third delivery. After the first one the player could not get the car out of the garage: the shutter was closed and nothing said so,
and 31 passed tests had not noticed. T26 and T31 now start there and press only what the screen shows. The third delivery adds the red car, which
the player asked for against the "exactly one car" of the brief; see "The second car" in `DECISIONS.md`. All tests were run again on this program.

<!-- tests -->
| Test | Result | Checks | Time | Key figure |
|---|---|---|---|---|
| T01 Boot | pass | 10/10 | 50 s | ready in 30.6 s, on 40 Mbit/s in 15.6 s |
| T02 Assets | pass | 7/7 | 206 s |  |
| T03 Tour pictures | pass | 5/5 | 489 s | 71 pictures |
| T04 Daylight | pass | 10/10 | 220 s |  |
| T05 Soft edges, stage gate | pass | 27/27 | 48 s | see table below |
| T06 Sun and shade on one wall | pass | 6/6 | 34 s |  |
| T07 Shadows | pass | 15/15 | 162 s | penumbra 60 / 71 / 49 px |
| T08 Movement and collision | pass | 16/16 | 34 s | deepest wall contact 0.2 mm |
| T09 Bounds, slopes, stairs, seams | pass | 16/16 | 19 s |  |
| T10 Interaction | pass | 13/13 | 19 s |  |
| T11 Five quiet tasks | pass | 12/12 | 38 s | hand-drawn pour 98 points |
| T12 Coffee | pass | 9/9 | 12 s | steady circle 98, careless pour 0 |
| T13 Level crossing | pass | 15/15 | 19 s | arms 4.6 s, train 7.4 s |
| T14 Solitude | pass | 8/8 | 34 s |  |
| T15 Photo mode | pass | 16/16 | 91 s |  |
| T16 Map | pass | 13/13 | 12 s |  |
| T17 Save and reload | pass | 16/16 | 74 s |  |
| T18 Quality presets and budgets | pass | 23/23 | 908 s |  |
| T19 Adaptive quality | pass | 11/11 | 11 s |  |
| T20 Memory | pass | 11/11 | 334 s | peak heap 65 MB, textures 199 MB |
| T21 Audio | pass | 22/22 | 307 s |  |
| T22 Ending | pass | 18/18 | 62 s |  |
| T23 Resize and context loss | pass | 10/10 | 64 s |  |
| T24 Lint, build, sizes | pass | 9/9 | 18 s | 202 files, 44.4 MB |
| T25 Soak | pass | 7/7 | 70 s | 619 simulated seconds |
| T26 Garage and control handoff | pass | 28/28 | 80 s |  |
| T27 Cockpit sync | pass | 26/26 | 118 s |  |
| T28 Two-hour drive | pass | 17/17 | 178 s | 87.97 km, 137.5 moving minutes |
| T29 Ten places on foot | pass | 21/21 | 164 s |  |
| T30 Streaming | pass | 18/18 | 403 s | 11 border drives |
| T31 Touch screen (extra) | pass | 38/38 | 126 s |  |
| T32 Second car at 200 mph | pass | 33/33 | 43 s | 200 mph over the ground, 625 m to get there |
<!-- /tests -->

## Soft edges (T05)

Variance of the edge offset after subtracting a straight line, in pixels squared, at the same internal resolution. Target: at least 60 %
less than with anti-aliasing Off, three or more in-between levels, 20 or more strips.

<!-- edges -->
| Preset | Edge | Offset variance Off | Default | Less | Levels | Strips |
|---|---|---|---|---|---|---|
| High (MSAA 4x + SMAA, 960x540) | roof ridge | 0.0656 | 0.018 | 73 % | 25 | 47 |
| High (MSAA 4x + SMAA, 960x540) | power cable | 0.0243 | 0.0063 | 74 % | 10 | 46 |
| Medium (MSAA 2x + SMAA, 960x540) | roof ridge | 0.0652 | 0.0192 | 71 % | 27 | 47 |
| Medium (MSAA 2x + SMAA, 960x540) | power cable | 0.0243 | 0.0065 | 73 % | 10 | 46 |
| Low (SMAA, 720x405) | roof ridge | 0.0721 | 0.0169 | 77 % | 24 | 48 |
| Low (SMAA, 720x405) | power cable | 0.0407 | 0.0051 | 87 % | 9 | 46 |
<!-- /edges -->

## Quality presets (T18)

<!-- budget -->
| Preset | Internal size in play | Most draw calls | Limit | Most triangles | Limit | Textures and targets |
|---|---|---|---|---|---|---|
| High | 1920 x 1080 | 233 | 300 | 927,520 | 1,500,000 | 470 MB |
| Medium | 1920 x 1080 | 221 | 300 | 863,584 | 1,500,000 | 178 MB |
| Low | 1440 x 810 | 140 | 150 | 538,559 | 600,000 | 164 MB |
<!-- /budget -->

Largest values over all landmarks and, from the four cameras of the cars, seven places; on Low also over 76 points along the streets, in both cars.

## Processor time per system

`node tools/cpu_budget.mjs`: 1,500 fixed steps per situation in the shipped build. Target: average below 1.5 ms per system. The browser's clock
has a resolution of 0.1 ms, so single values below that read as zero and only the averages mean something. Drawing is not part of this table.

<!-- cpu -->
| System (1,500 steps each) | Walking avg / p95 | Driving avg / p95 | Indoors avg / p95 |
|---|---|---|---|
| clock+input | 0.001 / 0.000 ms | 0.001 / 0.000 ms | 0.002 / 0.000 ms |
| player | 0.007 / 0.100 ms | - | 0.005 / 0.000 ms |
| interactor | 0.003 / 0.000 ms | - | 0.004 / 0.000 ms |
| vehicle | 0.010 / 0.100 ms | 0.033 / 0.100 ms | 0.013 / 0.100 ms |
| hands | 0.000 / 0.000 ms | 0.015 / 0.100 ms | 0.000 / 0.000 ms |
| train+garage | 0.002 / 0.000 ms | 0.012 / 0.100 ms | 0.033 / 0.100 ms |
| interiors | 0.002 / 0.000 ms | 0.009 / 0.100 ms | 0.010 / 0.000 ms |
| tasks | 0.003 / 0.000 ms | 0.002 / 0.000 ms | 0.003 / 0.000 ms |
| streaming | 0.001 / 0.000 ms | 0.181 / 0.200 ms | 0.002 / 0.000 ms |
| housekeeping | 0.001 / 0.000 ms | 0.003 / 0.000 ms | 0.001 / 0.000 ms |
| total | 0.030 / 0.100 ms | 0.257 / 2.300 ms | 0.073 / 0.200 ms |
<!-- /cpu -->

### Streaming, reported apart

Steps in which new ground is built take longer than the rest. T30 drives over every regional border:

<!-- streaming -->
| Border | Metres | Steps over 33 ms | Worst step | Near / far tiles |
|---|---|---|---|---|
| hillside to riverside | 430 | 0 | 20.6 ms | 17 / 38 |
| riverside to terraces | 430 | 0 | 15.6 ms | 18 / 41 |
| terraces to cedar | 430 | 0 | 12.2 ms | 19 / 40 |
| cedar to reservoir | 430 | 0 | 13.4 ms | 19 / 38 |
| reservoir to coast | 430 | 0 | 16.3 ms | 18 / 40 |
| coast to tea | 430 | 4 | 48.1 ms | 17 / 38 |
| tea to ridge | 430 | 1 | 33.6 ms | 20 / 40 |
| ridge to hillside | 430 | 0 | 16.1 ms | 18 / 38 |
| hillside to riverside (other way) | 430 | 1 | 33.7 ms | 17 / 39 |
| riverside to terraces (other way) | 430 | 0 | 11.1 ms | 17 / 40 |
| terraces to cedar (other way) | 430 | 0 | 9.6 ms | 17 / 40 |
<!-- /streaming -->

## The two-hour drive (T28)

Driven in the fixed-step simulator with the keys A, D, W and S, ordinary collision and ordinary streaming, without jumps. Simulated and elapsed
time are different things: the drive takes more than two simulated hours and a few minutes on the clock.

<!-- drive -->
| Region entered | At kilometre | After |
|---|---|---|
| hillside | 87.9 | 0 min |
| riverside | 0.8 | 1 min |
| terraces | 2.7 | 5 min |
| cedar | 13.2 | 22 min |
| reservoir | 32.8 | 53 min |
| coast | 39.1 | 63 min |
| tea | 52.3 | 83 min |
| ridge | 73.3 | 116 min |
| hillside | 85.3 | 134 min |
| ridge | 87.3 | 138 min |
| hillside | 87.8 | 138 min |
<!-- /drive -->

## The second car (T32)

Driven from a fresh start with keys: out of the house, into the car, along the lane to the Kasuga Straight, then the accelerator held down with no
hand on the steering. Speed is the distance covered on the ground in one second of simulated time, compared with the number on the display.

<!-- supercar -->
| What | Target | Measured |
|---|---|---|
| Top speed over the ground | 200 mph (89.408 m/s) | 200 mph |
| Shown on the display and on the overlay | the same | 200 mph, 322 km/h |
| 60, 100, 150, 200 mph after (rolling start at 7 mph) | - | 2.8 s / 38 m, 4.7 s / 109 m, 7.5 s / 268 m, 12 s / 625 m |
| Sideways drift without a hand on the wheel | under 0.35 m | 0.26 m |
| Steps on ground that was not loaded | 0 | 0 |
| From 200 mph to a stop | before the bend | 268 m in 6.1 s, 203 m left |
| Draw calls and triangles on Low at speed | 150 / 600,000 | 113 / 305,435 |
| By touch on a phone-sized screen | 200 mph | 200 mph |
<!-- /supercar -->

The figures follow from the numbers in `Config.superCar`, which were chosen so that 200 mph fits on the road with room to stop. They describe this
game and no real car. On a slow computer the simulation keeps its fixed steps, so the speed on the ground is the same; how smooth it looks there
has not been measured.

## Indoor light

Ten buildings, baked with Cycles from Blender 5.3.1 (module `bpy`) on the processor: `tools/bake/bake_lightmaps.py`, 1024 × 1024 texels per
building on a second UV set, up to four diffuse bounces, 40 samples per texel and an edge-aware denoiser that never mixes two surfaces. The
brief names 128 samples for LOW and 1024 for FINAL. 128 would have taken about an hour and a half here, so the shipped files are **below the LOW
setting of the brief**; `--quality LOW` and `--quality FINAL` make the others. One building took 1.7 to 3.9 minutes.

Each file holds the share of sky seen from a texel and one bounce of sunlight at 8:24, 12:00 and 16:12. The game blends between the three
hours and tints them with the current sky and sun. Direct sun and all lamps are computed live and are not in the files, so no light is
counted twice. Movable things such as cups and cushions are not part of the bake and take the light of the spot where they stand.

## The pictures, looked at

Both contact sheets, the drive pictures and the border pictures were opened and looked at. What they show:

1. **Views.** Ten landmarks and eight regions can be told apart at thumbnail size. The cherry crown over the plaza board, the red gate against dark
   cedars and the valley from the overlook are the strongest pictures. The stair street is the plainest: a bare house wall fills a quarter of it.
2. **Regions.** Each stretch has a mark of its own: houses and poles, cherry rows on the river plain, water and rape in the terraces, trunks close
   to the road in the cedar pass, broadleaf wood at the reservoir, pines with guard rail and sea, tea rows, cherry and cedar mixed on the ridge.
3. **Repetition.** Asphalt, meadow and walls show no tiles, but the road is the same dark strip with white lines for 88 km and fills a third of
   every driving picture. The clouds are one layer, so all noon skies look related. The planks of the boardwalk are smeared close to the eye.
4. **Light outside.** At 16:30 the red-to-blue ratio is 12 % higher than at noon and shadows are four and a half times as long. In golden light the main
   street and the cedar pass lie in the shade and are the darkest pictures of the sheet. Dusk is violet with lit windows and falls evenly.
5. **Light inside.** Sun patches, glowing paper doors and the reflection on the station floor read as real light. Corners are soft and no seam
   of the baked light is visible. Farm shop, pottery and bathhouse stay a little cold and grey at noon.
6. **Cabin.** Speed and revs can be read from the driver's seat, the small gear letter from a picture about 1280 pixels wide; fuel and temperature
   only with the dashboard camera. The mirrors show the road behind. Shaded trim is still a little bluer than a real cabin would be.
7. **Steering.** Hands sit at nine and three and turn with the rim through small corrections. At full lock one hand holds the upper rim while the
   other has gone below the picture to take a new grip, which looks like a hand missing for a moment. No finger passes through the rim.
8. **Edges.** Roof ridge, cables and railings have no steps on any preset; on Low the cables get paler instead of breaking up.
9. **Pop-in.** Ground, houses and roads are always there before the car arrives. Trees change to a simpler shape at 40 m and to a flat picture at
   125 m, in one step and without a cross-fade. The outline stays, the leaves get coarser; on a single tree against the sky one can see it happen.

**Realism, honestly.** It looks like a carefully lit, hand-made miniature of a Japanese valley, not like a photograph. Light, colour and distance carry
the mood. Plants up close, the plain far hills and the simple hands give the computer picture away.

## Three weakest views

Chosen from the first complete contact sheet, before any test had complained about them:

| View | What was weak | What was done | Pictures |
|---|---|---|---|
| Shrine approach | The place is called "Shrine Torii" and had no torii. A forest path like many others | Red gate with name board, straw rope and paper strips, two lit lanterns, a name stone, a stone gate at the top of the steps | `evidence/weakest/torii-*` |
| Garden | A lawn with heaps of leaves | Raked gravel with stones, lantern, water basin, bench, pine, azaleas, moss, a bamboo fence and stepping stones | `evidence/weakest/garden-*` |
| Overlook | The last picture of the game had a bare, stadium-like embankment in the middle | Both slopes of that hairpin wooded, the knoll in front of the terrace cut | `evidence/weakest/overlook-*` |

`before` and `after` are the same camera at noon and in golden light.

## Limitations

- **Frame rate on real hardware: not measured.** There is no graphics card here. The 30 frames per second in the brief are a target, nothing more.
  Draw calls, triangles and texture memory were measured and stay inside their limits.
- **No music.** No sound plugin was available, no CC0 piano recording could be reached from here, and the brief rules out generated music code.
  Two slots are wired and tested with substitute files; README says how to fill them. All other sounds are synthesised, not recorded.
- **Indoor light at 40 samples** instead of 128, see above.
- **The gate T05 was passed late.** Features of stages 2 to 4 had been started before the soft edges passed. `PROGRESS.md` tells it in order.
- **No temporal anti-aliasing.** The three.js release used here has none. MSAA with SMAA is the documented choice.
- Checked in Chromium only. Firefox and Safari were not available. Touch controls were checked by simulated touches, not on a phone.
- The houses along the streets are closed. Ten buildings can be entered, as the brief asks.
- Plants, hills and houses are built from a limited set of parts. On the long open stretches between the villages the same kinds of tree and
  meadow return, and the hills far away are plain green shapes.
- Two small hamlets in the cedar pass and on the coast have only one house each. The builder found no more level ground beside the road.
