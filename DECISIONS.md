# Decisions

Choices the brief left open, or where the installed tools forced a change. Newest concerns last in each section.

## Platform

| Decision | Reason |
|---|---|
| three.js 0.188.0, `WebGLRenderer`, plain ES modules, Vite 8 | Latest stable release that Vite and Playwright handle here. WebGL2 runs on 11th-gen Intel graphics in every current browser. |
| Changes in three r188 that touched the brief | `PCFSoftShadowMap` was removed (plain PCF is now the soft one). The GTAO, SAO, SSAO and TAA add-on passes are gone. `Clock` is deprecated. `RGBELoader` became `HDRLoader`. `LightProbe` is gone. PMREM results are cube targets. |
| Own ambient occlusion pass inside `PostFX.js` | The add-on no longer exists. Half resolution on High and Medium, off on Low. |
| No TAA option | Nothing in this release provides it, and a home-made version would have to be proven free of ghosting on thin cables. MSAA plus SMAA is the documented choice; Settings says so. |
| Reversed depth buffer | Thin roof tiles near the eye and mountains 9 km away share one depth range. |
| Fixed step of 1/60 s for everything that matters, drawing separate | The same code runs in play, in the two-hour drive test and in saves. |
| Floating origin, moved every 768 m | Keeps positions near the camera small, so nothing trembles 5 km from home. |

## Soft edges

| Decision | Reason |
|---|---|
| Scene colour is packed as `c / (c + 0.6)` before the MSAA resolve and unpacked afterwards | A bright sky sample otherwise wins every average and roof edges stay jagged. The picture is not blurred and materials are the same in tests and in play. |
| Overhead cables are camera-facing ribbons that never get thinner than about a pixel, and fade instead | A 2 cm cable 40 m away covers a third of a pixel. Real thickness is kept close up. |
| Anti-aliasing "Off" also switches off that cable fade | "Off" is the honest baseline of test T05. |
| SMAA's edge buffer is cleared to black in a small subclass | With the stock pass it inherited the sky colour and SMAA did nothing. |
| Own shadow filter: a tent over 7, 5 or 3 shadow texels (High, Medium, Low) | The stock filter turns five samples by a noise pattern, visible as a dotted weave on the dashboard. |
| Ambient occlusion reads the depth of whole pixels | Between two pixels the depth of a slope is wrong, and flat ground got dark bars on Medium. |
| Blur of the lens follows the thin-lens formula, with a small opening while walking | A first version blurred by distance alone. Everything nearer than 80 m went soft when the eye rested on the hills. |
| The edge gate T05 was passed late | Stage 2 to 4 work had already begun when T05 first failed. The order in the brief was not kept; `PROGRESS.md` says so. |

## World

| Decision | Reason |
|---|---|
| The region is compiled offline by `tools/world/build_world.mjs` into a height field and a road graph | The 87.9 km circuit is relaxed until every bend can be driven, which takes too long at start-up. |
| Two bends have 5.6 m and 6.3 m radius | They sit in the cedar pass as real hairpins. The car turns within about 3.4 m, and T28 drives both. |
| Terrain mesh has near and far tiles of different density, trees have three stages down to flat pictures | Budget of 1.5 million triangles with a 9 km view. |
| Houses along the streets are closed; the ten destinations are open | The brief asks for ten different furnished interiors. Closed houses have no door handle and show no prompt. |
| Pieces lower than 0.3 m (sills, kerbs, stone edges) can be stepped on | Otherwise a 12 cm door sill stops the walker. |
| Bollards, stone kerbs, steps and bridge rails block the car, not a sign or an invisible wall | Asked for in the brief. |
| Bollards leave the middle of a path free | A walker must never have to go around one. |
| Ground is kept below every road, footpath and paved yard, whatever shaped it before | Three neighbours can each be right and still push a meadow through the asphalt together. |
| The river bed is cut last | The terrace of the town and the ramps of two bridges had filled half of it. |
| The reservoir ends at its real shore and at the dam | Before this, any hollow below its level was filled, and 85 m of the circuit lay under water. |
| The Gorge Road meets the circuit in a junction | It had crossed the circuit 4.6 m higher up without a bridge. |
| Shops stand along the finished road, not along the planned one | The road is relaxed after planning. Twelve shops stood up to 6 m on it. |
| `tools/world/check.mjs` tests the finished files | Every house, pole, tree, sign and rail against every road; every crossing for height; 716,000 points of paving against the ground. |
| Indoor light: sky visibility plus one bounce of sunlight at 8:24, 12:00 and 16:12, baked with Cycles | Blended over the day. Direct sun and lamps stay live, so light is not counted twice. |
| Bake quality: 40 samples per texel and denoising, instead of the 128 named for LOW | On two CPU cores 128 samples would have taken about an hour and a half. `--samples 128` does it. |
| Each room has its own exposure, highest at noon | Eyes adapt. Without it the café counter was black next to its window. Less when the low morning sun shines in or the lamps take over. |
| Light deep inside a room loses the blue of the sky | It has bounced off wood and straw. Raw sky light made the corners look like moonlight. |

## Walking, car, tasks

| Decision | Reason |
|---|---|
| One press of E opens the car door, sits down and shuts it | Three presses for one intention felt like work. The three moves are still separate and visible. |
| Getting out puts the selector in P, sets the handbrake and stops the engine | A car must never roll away while its driver walks. |
| Gear order P, R, N, D with G, only at rest | Matches a real selector. |
| While the car rolls below 2.4 m/s without accelerator, G brings it to a stop and then moves the lever | A car in D or R creeps as soon as the brake is let go, and a thumb needs longer than that to get from the brake to the selector. The lever still moves only at rest. |
| A small prompt names the next step until the car has rolled 25 m, later only when the accelerator is pressed and the car cannot move | The first player could not find out why the car stood still. One line that names the cause is no tutorial, and somebody who knows the car never sees it. |
| The shutter can also be opened from the seat (O, or a button on phones), within 16 m | Whoever sits down first and then meets a closed shutter had to get out again, and nothing said so. The shutter stays a solid, moving obstacle, and the two wall switches still work. |
| On a phone the buttons show the state of the car | There is no room for the instrument panel on a small screen. |
| Extra keys: H hazard lights, X look ahead again | Both have a visible control in the cabin. |
| Mirrors share one low-resolution rear view, redrawn every few frames | Three separate cameras would cost three scenes per frame. "Low" halves size and rate. |
| Steering is ±450° at the wheel | Matches the example in the brief. Hands let go and take a new grip beyond comfortable reach. |
| Small corrections keep both hands on the wheel | The first version took a new grip at every touch of a key: 712 times in fifteen minutes of driving, now 30. |
| Sunlight in the cabin is found by following the ray through the panes of the car | A shadow map wide enough for the street has texels of several centimetres, and the roof edge crossed the dashboard in steps. |
| Lifting the kettle needs a held E, taking the finished cup only a tap | The first starts a longer action, the second does not. |
| Sweeping, pulling the rope and pouring are measured in mouse travel | They are gestures, not timers. |
| When an early visitor sits on the bench, the day runs through in nine seconds and the gold takes the next seventeen | Before this change the gold lasted three seconds after a morning start. |
| "Timescale" changes only the clock, never the car or the walker | A faster day must not make driving faster. |
| Touch controls (stick, look area, buttons) with a test of their own (T31) | Not asked for. The link will be opened on phones as well. |
| A phone gets a number of pixels instead of a pixel ratio | It reports a small page with a high ratio. The preset alone would have drawn 309 × 686 pixels for the whole screen. |
| The copy for the hosted page carries its three binary files as text (`tools/host.mjs`) | That host hands .bin and .glb files to the owner only. The first copy opened for nobody else. The program itself is the tested one, byte for byte. |
| On the hosted page a photo goes to the page's own save dialog, or stays on screen to be kept by a long press | Artifact pages block ordinary downloads. From `npm run preview` the picture is downloaded as usual. |

## The second car

The brief says "exactly one car" and 40 km/h. After delivery the player asked for a second car that reaches 200 mph, and what the player asks for
now goes before what the brief said then. The blue car, its limits and its tests are unchanged.

| Decision | Reason |
|---|---|
| An original red mid-engine car, no make and no badge | "Super car" names a kind of car, not a model. All its shapes come from curves in `SuperShape.js`. |
| 200 mph is a top speed of 89.408 m/s that the car really covers on the ground | The number on the display alone would prove nothing. T32 measures metres per second. |
| A road was added, the old ones were not changed | On the winding lanes nobody gets past a third of that speed. The straight lies on the empty plain between home and the rice terraces and joins two existing roads. |
| Power, grip and brakes are those of a very fast road car, with a little help | 560 W per kilogram, 1.1 g to launch, 1.3 g in bends at low speed and more with speed because of the wing. Real tyres at 200 mph would need a longer road than fits here. |
| It holds its lane while nobody steers | On a phone a finger on a stick cannot hold a line at 90 metres a second. Any touch of the steering switches it off; so does a setting. |
| The display stands above the steering wheel | On a phone the hands and the rim would cover it. |
| Doors open upwards | They need no room at the side, so the car can stand beside the garage wall. |
| A look back shows a camera picture from the tail | The engine sits where the rear window would be. |
| "Put the car back on the road" in the pause menu | At 200 mph one leaves the road further than one can reverse. |
| A parked car is drawn in steps: all its parts within reach, then four or five joined meshes, further away two with dark windows, beyond 520 m not at all | Two complete cars side by side would have broken the limit of 150 draw calls on Low. Only the nearer of the two is ever drawn in all its parts. |

## Economies on Low

Low must stay within 150 draw calls and 600,000 triangles with two mirrors in view. Nothing was removed that a player would look for:
needles and levers are drawn only near the car, cups and books only within 21 m, interior trim throws no shadow, the mirror picture leaves
out cables and far scenery, and in a frame that redraws the mirror the shadow map of the frame before is used again.

The first version held these limits at the landmarks, where T18 looked, and not along every street: a sweep with the second car found up to
174 calls and 958,000 triangles between the landmarks. Since then, on Low only:

- Trees behind the car are flat pictures in the mirror. They had been drawn there leaf by leaf, for a picture 64 lines high.
- The mirror is made in two halves, land and sky in one frame, what stands there in the next, and shown when both are done.
- Doors, wires, cloth, papers and leaf piles throw no shadow: one point of the small shadow map covers 12 cm.
- The glow has three steps instead of five. It starts at half size, where the two widest steps are a handful of pixels.
- Full trees throw the shadow of their reduced shape, a sixth of the triangles, and trees become flat pictures from 70 m on instead of 97 m.
- Ground tiles left behind are dropped sooner.

T18 now drives the streets as well, in both cars.

## Sound

| Decision | Reason |
|---|---|
| 94 sounds are synthesised offline into mp3 files | No recordings were available under a clear licence. The files are ordinary audio and can be replaced one by one. |
| No music | No sound plugin was available, the libraries with CC0 piano could not be reached, and the brief forbids generated music code. Two slots are wired and tested; see README. |

## Code layout

The folders of the brief are kept. Added modules: `core/{Assets,Noise,Layers}`, `render/shaders`, `world/{Terrain,Land,Kit,Origin,Discoveries,
waterlines}`, `world/sites/{build,items,kit,meta}`, `vehicle/{CarModel,SuperShape,SuperCarModel,SuperCabin,Hand}`, `player/HeldItems`, `gameplay/{SiteActions,Steam}` and
`ui/TouchControls`. Each took a part out of a file that had grown too long, or holds data that two others share. `dev.html` with
`src/dev.js` is the roof, cable, fence and tree fixture of Stage 1; it is not part of the build.

## Tests

| Decision | Reason |
|---|---|
| Tests drive the game with the same key and mouse layer as a player and step the clock themselves | A software renderer draws about one frame a second here. Simulated and elapsed time are reported apart. |
| The browser's pointer lock is stubbed in all tests but T08 | Headless Chromium keeps re-centring a pointer that does not exist and queues about 100,000 fake mouse moves a second. That filled the memory and looked like a leak in the game. |
| `teleport` and `placeCar` only set a scene up | Every claim about reachability comes from walking or driving there. |
