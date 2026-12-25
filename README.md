# Quiet Village | The Long Way Home

A quiet browser game about walking and driving alone through Kasuga-machi, an invented rural district in Japan. There is nobody else:
no people, no animals, no dialogue. The signed scenic road is 87.9 km long and the small blue car reaches 40 km/h, so one full round takes
more than two hours. A second, red car reaches 200 mph on a straight of its own. All ten marked buildings can be entered.

## Start

You need Node.js 20 or newer and a current Chrome, Edge or Firefox with WebGL 2.

```
npm install
npm run dev        # development server, http://127.0.0.1:5173
npm run build      # writes dist/
npm run preview    # serves dist/ at http://127.0.0.1:4173
```

`dist/` is a plain folder of static files. Any web server can deliver it; opening `index.html` directly from disk does not work,
because browsers block module loading there. `tools/starter/` holds a small server for people who only have that folder, in Node.js and
in Python, with a file to double-click on Windows: copy its four files next to `index.html`. (Python's own `http.server` can fail on
Windows, where `.js` files are sometimes labelled as plain text.)

`node tools/host.mjs` makes `host/` from `dist/`, a copy for artifact pages on claude.ai.

## Controls

| On foot | Key | In the car | Key |
|---|---|---|---|
| Walk | W A S D or arrows | Accelerate, brake | W, S |
| Run | Shift | Steer | A, D |
| Look | Mouse | Gear P R N D (at rest) | G |
| Use, pick up, open | E (some things are held) | Handbrake | Space |
| Confirm | Space | Engine | I |
| Sweep, pour | Left mouse button | Get out (at rest) | E |
| | | Camera: driver, dashboard, chase, bumper | C |
| | | Indicators left, right, hazard lights | Q, Z, H |
| | | Lights, look back, look ahead | L, V, X |
| | | Garage shutter, from the seat near home | O |

| Anywhere | Key | Photo mode | Key |
|---|---|---|---|
| Map | M or Tab | Move within 3 m | W A S D |
| Photo mode | P | Zoom 18 to 200 mm | Mouse wheel |
| Pause, back | Esc | Brightness | [ and ] |
| | | Natural, warm, faded, mono | 1 2 3 4 |
| | | Lock focus, grid, freeze time | F, G, T |
| | | Take the picture | Space or click |

Every key can be changed under Pause, Controls. A gamepad works too.

**On a phone or tablet** the controls appear on the screen; landscape shows more of the road. Drag on the left to walk or steer (push far to
run), drag on the right to look, pour and sweep. In the car: KEY engine, PRND gear, (P) handbrake, large green triangle accelerate, large red
square brake, arrows indicators, C camera, E get out. The gear in use stands out on the PRND button, KEY is yellow while the engine runs, (P) is red
while the brake holds, and near home a shutter button appears at the top. Menu, map and camera are there too. The game starts on Low there and draws about
0.8 million pixels; Pause, Settings changes both.

**First drive:** go through the side door into the garage and press E at the car. From there a small prompt names the next step and its key,
and on a phone the button to press is lit: engine (I), shutter (O, or the switch beside the side door before you sit down), gear to R (G),
handbrake (Space), accelerator (W). On the lane shift to D and drive on the left. Later the prompt only returns when you press the
accelerator and the car cannot move: it then says why. The selector turns at rest; while the car rolls at walking pace it stops first by itself.

## The red car

It stands on the concrete beside the garage, nose towards the lane. Press E at its right-hand door, then engine (I), gear to D (G), handbrake
(Space) and accelerator (W), as in the blue car. Whichever car you get into is the one you drive; the other stays where it was parked, and both
are kept when you save.

| | Blue car | Red car |
|---|---|---|
| Top speed | 40 km/h | 200 mph (322 km/h) |
| From rest to 60, 100, 200 mph | | 3.4 s, 5.4 s, 12.7 s (630 m) |
| From top speed to a stop | 12 m | 268 m |
| Gears | one | seven, they change by themselves |
| Speed display | needle, km/h | mph and km/h, in every camera view |

These figures were measured in the game, not taken from a real car. T32 repeats the measurement of the top speed.

The lanes of the district are narrow and winding, so the red car has a road for itself: the **Kasuga Straight** (春日直線), four lanes wide, 2.4 km
long, 2.1 km of it without a bend. From the house: left up the lane, round the hairpin, and straight on at the blue sign, less than half a
kilometre. On the first drive the small map shows the way. A prompt says when to brake before the road bends at the far end.

Above 50 mph the car holds its lane while you leave the steering alone; any touch of A or D takes over at once. "Lane keeping in the red car"
under Settings, Play, switches that off. After leaving the road choose Pause, "Put the car back on the road".

## Settings

Picture quality (Low, Medium, High, Auto), internal resolution 50 to 100 %, edge smoothing, shadows, ambient occlusion, depth of field,
bloom, grain, tone mapping, mirror quality, FPS display; field of view, sensitivity, smoothing, inverted look, head movement, reduced
motion, car camera; four volumes; language, day speed, "No timing", small map while driving, lane keeping in the red car. They are kept in the browser. The game
saves by itself at safe stops, on entering and leaving the car and while walking.

"Auto" lowers the picture step by step when frames take longer than 33 ms for three seconds, and raises it again after 15 good seconds.

## Measuring speed on a laptop

The machine this was built on has no graphics card, so **no frame rate for real hardware has been measured**. To measure yours:

1. `npm run build`, then `npm run preview`. Close other programs and plug in the charger.
2. Open http://127.0.0.1:4173 in Chrome or Edge, in a window of 1920 × 1080 (F11 on a Full HD screen).
3. Press Start, then Esc, Settings, Picture. Set Quality to **Low** and Internal resolution to 100 %. Close the menu.
4. Press F12, open the Console and run `await __game.benchmark(60)`.
5. Write down `averageFps` and `onePercentLowFps`. Check that `gpu` names your graphics chip and that `softwareGL` is `false`.
6. Repeat with **High**.

`averageFps` is all frames divided by the time they took. `onePercentLowFps` is the average speed of the slowest hundredth of the
frames, which is what you feel as stutter. A game at 60 average with a 1 % low of 15 feels worse than a steady 35. The minute covers
walking at home and on the plaza, the café, driving down the main street with mirrors, the shrine hall and the overlook, always in the
same shares. The target is 30 or more on both presets.

## Replacing assets

Files are read by name from `public/assets`. Keep the name and format and the game uses the new one after a rebuild.

| File | Format |
|---|---|
| `audio/<id>.mp3` | Any length, mono or stereo. `audio/sounds.json` holds `gain`, `vary` (random pitch), `ref` and `roll` (distance) and, for loops, `loop: [start, end]` in seconds |
| `audio/music_day.mp3`, `audio/music_ending.mp3` | Not included. Add the files and these entries to `sounds.json`: `"music_day": {"file": "music_day.mp3", "gain": 0.5, "vary": 0}` and the same for `music_ending`. Day music then plays once, rests two and a half minutes and plays again |
| `textures/surf/NN_a.webp` | Tileable 1024 × 1024. RGB colour in sRGB, alpha = cavity shading. `layers.json` names the numbers |
| `textures/surf/NN_n.webp` | Tileable 1024 × 1024. R and G normal, B roughness, alpha occlusion |
| `textures/signs.webp` with `signs.json` | Sign atlas and the pixel box of every sign |
| `textures/bake/<place>.webp` | 1024 × 1024, square-root encoded. R sky visibility, G B A sun bounce at 8.4, 12 and 16.2 h, on the second UV set of that building |
| `models/hand.glb` | One skinned right hand with 17 joints, wrist at the origin, fingers along +Y, back of the hand towards +Z |
| `models/*.glb` with Draco or KTX2 | Loaders and decoders are included (`lib/`); list extra models in `manifest.json` |

Scripts that made the originals: `npm run assets:textures`, `assets:foliage`, `assets:signs`, `assets:noise`, `assets:hand`,
`assets:audio`, `world`. They need Python 3 with numpy, scipy, Pillow, cairocffi and scikit-image, ffmpeg and the Noto CJK fonts.

### Baking indoor light again

After changing the walls or furniture of a building:

```
npm run bake:export                                  # geometry with second UVs -> tools/bake/work
python tools/bake/bake_lightmaps.py --quality LOW    # Blender 5 as the Python module "bpy"; 128 samples
python tools/bake/bake_lightmaps.py --quality FINAL  # 1024 samples
npm run bake:js                                      # without Blender: rays against the real colliders, coarser
```

`--sites cafe,home` limits the work, `--samples` and `--size` override the preset. On two CPU cores one building took 1.7 to 3.9 minutes at
40 samples and 1024 pixels, which is what the shipped files use.

## Tests

`npm run build && npm test` runs T01 to T30, one extra test for touch screens and one for the red car against `dist/`; `node tests/run-all.mjs --only T05,T12` runs
a few. `node tools/world/check.mjs` checks the roads and the ground of the finished map. See `TESTING.md`.

## Licences

Code and assets of this project are original and have no open licence attached (`UNLICENSED` in `package.json`); they belong to whoever ordered them.
three.js is MIT, the Draco and Basis decoders are Apache 2.0, the letters on the signs come from Noto CJK (SIL OFL). Details in
`public/assets/CREDITS.md`.
