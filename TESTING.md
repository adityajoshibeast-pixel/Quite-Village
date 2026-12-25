# Testing

## Run

```
npm install
npx playwright install chromium     # once
npm run build
npm test                            # T01 to T30, T31 (touch) and T32 (second car) against dist/
node tests/run-all.mjs --only T05,T12
node tests/run-all.mjs --from T10
```

Results go to `tests/out/`: one `T##.json` per test with every measured value next to its limit, pictures, and `summary.json`. The runner
starts its own static server (`tests/helpers/harness.mjs`, 20 lines of Node) that only reads files, so a pass also shows that the build
needs no build tool at run time.

## Machine and flags

Two CPU cores, 8 GB of memory, **no graphics card**, Linux, headless Chromium from Playwright 1.63. These flags give a working WebGL 2
context on the processor:

```
--use-angle=swiftshader --use-gl=angle --enable-unsafe-swiftshader --ignore-gpu-blocklist
--autoplay-policy=no-user-gesture-required --js-flags=--expose-gc --enable-precise-memory-info
```

They ask for SwiftShader. The browser of this workspace answered with another software renderer, Mesa llvmpipe; the name it reported is in
`tests/out/T01.json`. On an ordinary machine the same flags give SwiftShader.

A frame at 960 × 540 on High takes about two seconds there. **No frame rate in these files says anything about a real computer.** The
laptop measurement is described in `README.md` and has not been done.

## Rules the tests follow

- Walking, driving, pouring, sweeping and ringing go through `__game.input`, the same key, mouse and click layer that real events use.
  The step loop is advanced by hand, so an hour of play does not take an hour. Simulated and elapsed time are reported apart.
- `teleport`, `placeCar` and `viewpoint` only set a scene up. A claim that a place can be reached comes from walking or driving.
- Pixels are read back from the composed canvas of the shipped build. There is no test-only material, and grain is the only effect that
  is switched off where frames are compared.
- Any uncaught error, unexplained console warning or failed request fails the test. Four messages are accepted because they describe the
  software renderer itself (`KNOWN` in the harness).
- The world files have their own check, `node tools/world/check.mjs`. It needs two seconds and no browser: nothing may stand on a road, no
  two roads may cross without a junction or a bridge, no ground may cover paving, no road may lie under water.

## Limits fixed before measuring

**T05, soft edges.** Two real edges: the ridge of the home roof and an overhead cable on the lane. At least 20 strips of single pixel
centres are read across each edge and converted to linear luminance. The reference line is the projected 3D edge, moved by a least-squares
straight line. Demanded against anti-aliasing Off at the same internal resolution: at least 20 strips, at least three in-between levels,
spread over at least two pixels, and at least 60 % less variance of the edge offset. Every preset is tested against its own Off.

**T07, shadows at 16:30.** Each value is the ratio of a frame with sun shadow to the same frame without, so ground texture cancels out.
Penumbra: 10 to 90 % width across a trunk's shadow, at least 2 px. Shadow noise on open sunlit ground: at most 1 % of pixels more than 6 %
darker than unshadowed, and at most 0.02 rms after subtracting the 9 px mean.

**T32, the red car at 200 mph.** The car has to get there by itself: the player walks out of the front door, opens it with E, starts it and
drives the 500 m to the straight with W, A, S and D. Speed is taken from the metres the car covers on the ground in one second, not from its
display; the display and the line on the screen are then compared with that. 200 mph is 89.408 m/s, allowed are 199.5 to 201. The ground must
be there under the car in every step, no hand may leave the rim, the car must stop before the straight ends, and it must stand where it was
left after a reload. The same run is repeated with simulated fingers only.

**T06**: sunlit to shaded part of one wall 1.6 to 6, clipped pixels under 1 %. **T03**: no outdoor picture more than 97 % one colour or more
than 2 % black.

## What went wrong on the way, and what was changed

The limits above were never moved. Where a set-up was wrong it was corrected, and where the game was wrong the game was.

| Test | First result | Cause | Change |
|---|---|---|---|
| T04 | the entrance hall was brighter in the evening than at noon; light at dusk fell by 0.037 in five game minutes | **Game.** Rooms had been made brighter for the whole day, the last sunlight went out within ten minutes, and in a fast day the picture of the sky lagged up to an hour and a half behind the clock | Rooms have an adaptation of their own and are brightest at noon; the last light fades longer while the eye opens; the sky keeps pace (largest step now 0.029, limit 0.03) |
| T05 | failed: cable got worse, ridge only 14 % better | **Game.** SMAA's edge buffer was cleared to the sky colour, bright sky won every MSAA average, and the cable was a thin tan tube of nine straight pieces | Black clear, packed HDR resolve, cables as ribbons with coverage |
| T05 | estimator reported slopes as jitter | **Test.** Luminance was compared display-referred and the reference ignored a constant tilt | Linear luminance, straight-line fit. Hour moved from 12:00 to 16:12, when both edges stand against clear sky |
| T05 | passes, with a remark | In a single strip the median number of in-between levels is one or two; the three levels are counted over all strips of an edge | none, stated here |
| T05 | picture of the final build much brighter than the street | **Test.** The player stood in the hall, so the frame had the exposure of a room | Stands on the lane now; passes with both |
| T02 | eight places not visited | **Test.** The regions were asked for by a wrong name | Fixed |
| T03 | numbers and picture did not belong together | **Test.** They came from two different frames | One frame for both |
| T02, T04, T15 | browser killed for lack of memory | **Test environment.** While a page holds the pointer lock, headless Chromium keeps re-centring a cursor that does not exist and queues about 100,000 mouse moves a second. An earlier note in the history that blames queued frames was only half right | The lock request is only counted in tests. T08 takes the real lock |
| T07 | shadow noise 0.045 | **Test.** The main street lies in the shade of its houses at 16:30, so only a few pixels at shadow edges were left | Measured at the pottery, the river and the dam, on open sunlit ground |
| T09 | reservoir start in 4.7 m of water | **Test.** Start point | Starts on the road beside the shore |
| T09 | walker stopped at the arched bridge | **Game.** The railing of the boardwalk ran across the bridge entrance | Railings leave a gap where ways meet |
| T10, T29 | bell could not be rung | **Game.** The held key was dropped when the mode changed | Keys that belong to the gesture carry over |
| T11 | cup not in hand | **Game.** Taking the cup asked for the same long press as lifting the kettle | A tap is enough |
| T13 | walker walked through the closed arm | **Test.** The previous train had not left the valley, so no new one came | Waits for it |
| T14 | system "interactor" counted as an actor | **Test.** Word pattern | Pattern matches whole words |
| T18 | failed on Low: 223 draw calls, 794,555 triangles | **Game.** The mirrors drew cabin, rooms and cables a second time; cups, books and needles were drawn from any distance | See "Economies on Low" in `DECISIONS.md`. The limits stayed |
| T18 | with the second car 150 draw calls at the home, limit "less than 150" | **Game.** A parked car behind a wall was drawn complete, and the one in the garage as well | Parked cars are drawn in steps by distance, only the nearer one complete |
| T18 | had passed, but a sweep along all streets found up to 174 calls and 958,000 triangles on Low between the landmarks | **Game, and a gap in the test.** The test looked at landmarks only | Low made lighter, see "Economies on Low"; the test now drives 76 street points in both cars |
| T04 | on Low the last sunlight fell by 0.0313 in five game minutes, limit 0.03 | **Game.** The first attempt to make Low lighter let full trees end at 24 m, and only full trees throw shadows, so the meadow behind lay in the sun | Full trees keep their 31 m and throw the shadow of their reduced shape; 0.0283 |
| T17, T32 | stopped once each | **Test environment.** A third browser was started next to them and the kernel ended processes for lack of memory | Repeated alone, passed |
| T21 | no cicadas | **Test.** They need trees, the plaza has too few | Listens in the cedars at 14:00 |
| T22 | gold lasted three seconds | **Game.** The day ran through at even speed | Nine seconds for the day, seventeen for the gold |
| T22 | title card missing in the picture | **Test.** Taken before the card had faded in | Waits, and checks its opacity |
| T23 | no sun shadows after a lost context | **Game.** A state reset had switched the reversed depth range off, and the shadow map kept the other convention | The reset is gone |
| T23 | hundreds of warnings after a lost context | **Game.** Old handles were deleted in the new context | Handles carry their context generation |
| T25 | car 31 m away after loading | **Test.** It had been saved in a meadow, and by design such a save goes back to the last place on the road | Compared with the saved place, which must lie on the road |
| T26 | reversed into a utility pole | **Game and test.** A pole stood exactly opposite the garage, and the test turned the wheel too late | Pole removed; turn starts when the nose is clear |
| T27 | "hands never planted" | **Test.** Wrong name of the state | Fixed |
| T28 | "whole circuit driven" after two seconds | **Test.** The start lies two metres before the seam of the loop | The end is measured in distance driven |
| T28 | car hit a shop in the main street | **Game.** Twelve shops stood up to 6 m on the road, because it is relaxed after planning | Shop rows follow the finished road |
| T28 | car hit a stone after 79.8 km | **Game.** The name stone of the new shrine gate stood on the lane | Gate moved to the foot of the steps |
| T28 | passed with wet wheels, seen in a picture | **Game.** 85 m of the circuit lay under water, no limit asked for that | Lake ends at its shore, `tools/world/check.mjs` written |
| T28 | hands left the wheel at every touch of a key | **Game.** Not a failure, but visible in the pictures: 712 new grips in fifteen minutes | Small corrections keep both hands on the rim, 30 grips |
| T29 | car drove along the boardwalk and up the shrine steps | **Game.** The car ignored footpath surfaces and drove on the terrain under them | Steps and raised decks stop the wheels; bollards at car parks and on the bridge |
| T29 | last metres to a door not proven | **Test.** The route ended where the road graph ends | The rest is walked to the door and driven into the bay |
| T31 | on a phone one could neither walk nor look | **Game.** The cursor was captured as on a computer, so fingers reported no position, and the frame loop cleared the on-screen stick, because it looked for a gamepad there | No capture on touch screens, the stick keeps its value. The test goes through the real frame function |
| after delivery | the first player could not get the car out of the garage | **Game, and a gap in the tests.** The car stood against the closed shutter and nothing said so; the hint named keyboard keys on a phone; the mirrors looked through the shutter and showed a free street. T26 had opened the shutter because its author knew about it, and T31 had started with the car already on the lane | Prompts, shutter opener, mirrors moved inside the tail. T26 and T31 now begin in the closed garage and press only what the screen shows |
| T31 | after braking and getting out every frame failed, and the prompts were gone | **Game.** The brake sound changed from "inside the cabin" to "over there" while it was still sounding, and the second kind needs a place that the first does not have. T26 got out as well, but without drawing frames right after braking | Such a loop starts anew. T31 brakes, gets out and keeps drawing |
| T31 | the first press of E in the car was ignored | **Game.** The button that a finger pressed was removed when the mode changed, so it never heard that the finger left, and its key stayed down | Buttons stay in the page and are only hidden; when no finger is left nothing is pressed |

`PROGRESS.md` has the order in which this happened. `evidence/gallery` shows the pictures.
