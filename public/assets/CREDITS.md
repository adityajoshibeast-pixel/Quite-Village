# Credits and provenance

Every picture, model, sound and height field in this folder was made for this project by the scripts named below. Nothing was
downloaded from an asset store or a sample library. Names of shops, places and products are invented.

## Made for this project (tool and script)

| Files | What | Made with |
|---|---|---|
| `textures/surf/NN_a.webp`, `NN_n.webp` (68 files) | 34 tileable surfaces: albedo + cavity, normal + roughness + occlusion | `tools/assets/make_textures.py` (Python, numpy, scipy, Pillow) |
| `textures/foliage.webp`, `textures/cluster.webp` | Leaves, blossom, reeds, grass and blossom clusters | `tools/assets/make_foliage.py` (cairo) |
| `textures/signs.webp`, `signs.json` | Shop signs, labels, stamps, timetable, instrument faces | `tools/assets/make_signs.py` (Pillow, Noto CJK letters, see below) |
| `textures/water_n.webp`, `textures/noise.png` | Ripple normals and packed noise | `tools/assets/make_noise.py` |
| `textures/bake/*.webp` | Sky visibility and indirect light for the ten interiors | Blender 5.3.1, Cycles on the CPU, `tools/bake/bake_lightmaps.py` |
| `models/hand.glb` | The player's hand, 17 joints | `tools/assets/make_hand.py` (numpy, scikit-image marching cubes) |
| `world/height.bin`, `world/world.json` | Terrain, roads, footpaths, plots | `tools/world/build_world.mjs`, then `tools/world/straight.mjs` for the Kasuga Straight |
| `audio/*.mp3` (94 files) | Ambience and effects, listed below | `tools/assets/make_audio.py` (numpy synthesis, ffmpeg/libmp3lame) |

All buildings, props, both cars and the train are built from code at run time (`src/world`, `src/vehicle`). The red car is a design of its own,
made from a plan outline and a few height lines (`src/vehicle/SuperShape.js`); it follows no make or model and carries no badge. The sky and its reflections are
computed; no HDR photograph is used, so `hdri/` is empty.

## Third-party material

| What | Where | Licence | Source |
|---|---|---|---|
| three.js 0.188.0 | bundled in `dist/js/` | MIT | https://github.com/mrdoob/three.js |
| Draco decoder | `lib/draco/` | Apache 2.0 | https://github.com/google/draco |
| Basis Universal transcoder | `lib/basis/` | Apache 2.0 | https://github.com/BinomialLLC/basis_universal |
| Noto Sans CJK, Noto Serif CJK | rasterised into `textures/signs.webp`; no font file is shipped | SIL Open Font License 1.1 | https://github.com/notofonts/noto-cjk |

Interface text uses the fonts already on the player's computer, so `fonts/` is empty.

Build and test tools (Vite MIT, Playwright Apache 2.0, ESLint MIT, Blender GPL) are not part of the shipped game.

## Music: missing on purpose

The brief asks for quiet piano or guitar from a sound plugin, or a licensed recording. No such plugin was available, and the
network of the machine that built this allows neither OpenGameArt nor similar libraries. The brief also rules out generated music code. So the
game ships **without music**, and its two music slots stay silent. To add your own licensed files, see "Replacing assets" in
`README.md` (slots `music_day` and `music_ending`).

## Sounds

Synthesised from noise, resonators and frequency sweeps. No recordings, no speech.

| File | Used for | How it is built |
|---|---|---|
| `wind.mp3` | wind | filtered noise with slow swells |
| `leaves.mp3` | leaves | granular noise |
| `cedar.mp3` | cedar | broad sigh of needles |
| `river.mp3` | river | noise and bubble chirps |
| `stream.mp3` | stream | small channel |
| `surf.mp3` | surf | three breaking waves |
| `bird_warbler.mp3` | bird_warbler | bush warbler style call |
| `bird_tit.mp3` | bird_tit | tit style call |
| `bird_sparrow.mp3` | bird_sparrow | sparrow style chirps |
| `bird_cuckoo.mp3` | bird_cuckoo | two falling tones |
| `bird_lark.mp3` | bird_lark | quick trill |
| `bird_kite.mp3` | bird_kite | falling tremolo whistle |
| `birds.mp3` | birds | distant dawn chorus |
| `cicada.mp3` | cicada | amplitude-modulated narrow noise |
| `cricket.mp3` | cricket | pulsed tones |
| `room.mp3` | room | room tone |
| `engine.mp3` | engine | three-cylinder pulse train at 1500 rpm |
| `engine_load.mp3` | engine_load | same engine under load |
| `tyre.mp3` | tyre | road roar |
| `tyre_gravel.mp3` | tyre_gravel | loose stones |
| `brake.mp3` | brake | light disc whisper |
| `ignition.mp3` | ignition | starter whirr |
| `engine_off.mp3` | engine_off |  |
| `cardoor_open.mp3` | cardoor_open |  |
| `cardoor_close.mp3` | cardoor_close |  |
| `selector.mp3` | selector |  |
| `handbrake_on.mp3` | handbrake_on |  |
| `handbrake_off.mp3` | handbrake_off |  |
| `switch.mp3` | switch |  |
| `ind_on.mp3` | ind_on |  |
| `ind_off.mp3` | ind_off |  |
| `bump.mp3` | bump |  |
| `blocked.mp3` | blocked |  |
| `super_low.mp3` | super_low | red car: orders of an eight-cylinder engine at 2400 rpm |
| `super_high.mp3` | super_high | the same engine at 6000 rpm |
| `super_load.mp3` | super_load | the same engine at 3900 rpm, throttle open |
| `super_start.mp3` | super_start | starter, then the revs flare and settle |
| `super_off.mp3` | super_off | engine running down |
| `cog_up.mp3` | cog_up | short cut of the ignition between two gears |
| `cog_down.mp3` | cog_down | throttle blip |
| `rush.mp3` | rush | air over the body at speed |
| `foot_stone1.mp3` | foot_stone1 |  |
| `foot_gravel1.mp3` | foot_gravel1 |  |
| `foot_dirt1.mp3` | foot_dirt1 |  |
| `foot_wood1.mp3` | foot_wood1 |  |
| `foot_grass1.mp3` | foot_grass1 |  |
| `foot_tatami1.mp3` | foot_tatami1 |  |
| `foot_sand1.mp3` | foot_sand1 |  |
| `foot_stone2.mp3` | foot_stone2 |  |
| `foot_gravel2.mp3` | foot_gravel2 |  |
| `foot_dirt2.mp3` | foot_dirt2 |  |
| `foot_wood2.mp3` | foot_wood2 |  |
| `foot_grass2.mp3` | foot_grass2 |  |
| `foot_tatami2.mp3` | foot_tatami2 |  |
| `foot_sand2.mp3` | foot_sand2 |  |
| `foot_stone3.mp3` | foot_stone3 |  |
| `foot_gravel3.mp3` | foot_gravel3 |  |
| `foot_dirt3.mp3` | foot_dirt3 |  |
| `foot_wood3.mp3` | foot_wood3 |  |
| `foot_grass3.mp3` | foot_grass3 |  |
| `foot_tatami3.mp3` | foot_tatami3 |  |
| `foot_sand3.mp3` | foot_sand3 |  |
| `slide.mp3` | slide |  |
| `door_open.mp3` | door_open |  |
| `door_close.mp3` | door_close |  |
| `garage.mp3` | garage | motor, rollers and panel rattle |
| `button.mp3` | button |  |
| `kettle_lift.mp3` | kettle_lift |  |
| `kettle_down.mp3` | kettle_down |  |
| `cup_down.mp3` | cup_down |  |
| `drip.mp3` | drip |  |
| `parcel_up.mp3` | parcel_up |  |
| `parcel_down.mp3` | parcel_down |  |
| `stamp.mp3` | stamp |  |
| `coin.mp3` | coin |  |
| `valve.mp3` | valve |  |
| `wheel.mp3` | wheel |  |
| `rope.mp3` | rope |  |
| `shrine_bell.mp3` | shrine_bell | large hollow bell, several strikes, long ring |
| `match.mp3` | match |  |
| `broom1.mp3` | broom1 |  |
| `broom2.mp3` | broom2 |  |
| `broom3.mp3` | broom3 |  |
| `shutter.mp3` | shutter |  |
| `paper.mp3` | paper |  |
| `chime_done.mp3` | chime_done | one small bell |
| `chime1.mp3` | chime1 | glass wind bell |
| `chime2.mp3` | chime2 | glass wind bell |
| `chime3.mp3` | chime3 | glass wind bell |
| `chime4.mp3` | chime4 | glass wind bell |
| `crossing_bell.mp3` | crossing_bell | level crossing strike |
| `train.mp3` | train | diesel railcar with rail joints |
| `tap.mp3` | tap | water into a basin |
| `pour.mp3` | pour | thin stream into coffee |
