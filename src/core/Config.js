/** Central tunables. Values required by the brief are marked [brief]. */
export const Config = {
  version: 3,
  player: { height: 1.65, radius: 0.30, walk: 1.5, run: 3.2, accel: 12, friction: 10, bobAmp: 0.012, bobHz: 1.8, sens: 0.0022, fov: 75, headMovement: 0.5, pitchMax: 85, step: 0.25, gravity: 9.8, maxSlope: 0.95, wade: 0.55 }, // [brief]
  time: { dayRealSeconds: 14400, start: 7, end: 18.5, scale: 1 }, // [brief]
  render: { exposure: 0.9, fogDay: 0.012, fogDusk: 0.02, shadow: { high: 2048, medium: 1024, low: 512 }, pixelRatioCap: { high: 1, medium: 1, low: 0.75 }, shadowBox: 60, near: 0.07, far: 15000, bloom: { strength: 0.18, radius: 0.6, threshold: 0.9 }, grain: 0.015, aniso: { high: 8, medium: 4, low: 1 }, samples: { high: 4, medium: 2, low: 0 } }, // [brief]
  aerial: { sigma: 0.000085, scaleHeight: 1500, mistHeight: 2.4, mistCap: { day: 0.16, dusk: 0.34 }, mistRadius: 420 }, // regional haze is tuned apart from the village mist
  adaptive: { target: 30, downAfter: 3, upAfter: 15, lockout: 20 }, // [brief]
  interact: { reach: 2.2, hold: 0.6 }, // [brief]
  audio: { master: 0.8, music: 0.5, ambience: 0.8, sfx: 0.8 }, // [brief]
  physics: { hz: 60, maxSub: 6 },
  vehicle: {
    length: 3.40, width: 1.475, height: 1.55, wheelbase: 2.40, track: 1.30, wheelR: 0.272, tyreW: 0.155, rearOverhang: 0.44, mass: 780,
    maxFwd: 40 / 3.6, maxRev: 8 / 3.6, accel: 2.1, accelRev: 1.1, brake: 5.6, handbrake: 4.2, engineDrag: 0.55, rolling: 0.12, drag: 0.0016, creep: 1.3, creepAccel: 0.5, slope: 9.81,
    steerMax: 0.62, steerRatio: 12.667, steerRate: 0.40, steerReturn: 0.50, steerAccel: 5.5, latAccel: 3.2, offRoadDrag: 1.0, offRoadMax: 3.4, idleRpm: 820, maxRpm: 4800, substep: 0.06, stopSpeed: 0.05, shiftCrawl: 2.4, enterReach: 1.1, odo: 48213.4, id: 'mini', door: { x: 0.70, z: -0.62, len: 0.99 }, stand: [[1.20, 0.22], [1.32, 0.45], [1.16, 0.75]], reach: [0.74, 0.08], roof: 1.52,
  }, // steering column travel = steerMax * steerRatio = 450 degrees
  /** The second car. 200 mph is 89.408 m/s; the engine gives `power` watts per kilogram, the tyres hold `accel`, wings press harder with speed. */
  superCar: {
    length: 4.50, width: 1.96, height: 1.17, wheelbase: 2.63, track: 1.62, wheelR: 0.345, tyreW: 0.27, rearOverhang: 0.98, mass: 1420,
    maxFwd: 200 * 0.44704, maxRev: 14 / 3.6, accel: 10.4, launch: 0.42, power: 560, accelRev: 2.2, brake: 12.5, handbrake: 4.6, engineDrag: 1.5, rolling: 0.12, drag: 0.00031, creep: 1.3, creepAccel: 0.6, slope: 9.81,
    steerMax: 0.60, steerRatio: 12.667, steerRate: 0.52, steerReturn: 0.62, steerAccel: 5.5, steerQuick: 2.3, latAccel: 12.5, downforce: 0.0011, offRoadDrag: 1.2, offRoadSlow: 0.12, offRoadMax: 9, idleRpm: 950, maxRpm: 8600, substep: 0.06, stopSpeed: 0.05, shiftCrawl: 2.4, enterReach: 1.1, odo: 120.6,
    cogs: [3.10, 2.15, 1.62, 1.28, 1.04, 0.87, 0.74], final: 4.37, shiftUp: 8200, shiftDown: 4300, snd: { start: 'super_start', stop: 'super_off', crank: 0.62 }, id: 'super', door: { x: 0.92, z: -0.60, len: 1.10, lift: true }, stand: [[1.46, 0.10], [1.60, 0.40], [1.42, 0.75]], reach: [0.90, 0.05], roof: 1.15,
  },
  hands: { nominal: [2.90, 0.24], range: [-1.15, 1.15], early: 0.10, fast: 1.2, small: 0.62, regripTo: 0.70, regripTime: 0.25, settle: 0.45, lift: 0.045, gripTol: 0.02, upper: 0.30, fore: 0.28 }, // rim angles in radians; range is the comfortable travel either side of nominal
  road: { sample: 3, lineW: 0.12, tourMin: 84000 },
  map: { cells: 160 },
  cameras: { order: ['eye', 'dash', 'chase', 'bumper'], eyeFov: 66, dashFov: 46, chaseFov: 58, bumperFov: 66, chaseDist: 5.4, chaseHeight: 2.0, mirrorHz: 12, mirrorSize: { high: [384, 128], medium: [320, 104], low: [192, 64] } },
  stream: { tile: 128, grid: 2, r0: 1.35, keep: 2.2, far: 512, farRadius: 3, farGrid: 16, siteNear: 330, siteKeep: 460, interiorNear: 34, itemNear: 21, budgetMs: 4.5, rebase: 768 },
  interiors: { maxLights: 4 },
  foliage: { grassRadius: 25, treeNear: 42, treeMid: 130, treeFar: 900, petals: { high: 2000, medium: 1100, low: 500 }, petalRadius: 30 },
  budgets: { draws: { high: 300, medium: 300, low: 150 }, tris: { high: 1.5e6, medium: 1.5e6, low: 6e5 }, heapMB: 1200, textureMB: 1000 }, // [brief]
};

export const PRESETS = {
  high: { name: 'high', samples: 4, smaa: 'polish', shadow: 2048, dpr: 1, ao: 'full', dof: true, bloom: true, aniso: 8, grass: 1, petals: 2000, trees: 1, texSize: 1024, mirrorHz: 15, mirror: 'high', vsm: false, detail: 1, lights: 4 },
  medium: { name: 'medium', samples: 2, smaa: 'on', shadow: 1024, dpr: 1, ao: 'half', dof: false, bloom: true, aniso: 4, grass: 0.6, petals: 1100, trees: 0.8, texSize: 512, mirrorHz: 10, mirror: 'medium', vsm: false, detail: 0.8, lights: 4 },
  low: { name: 'low', samples: 0, smaa: 'on', shadow: 512, dpr: 0.75, ao: 'off', dof: false, bloom: true, aniso: 1, grass: 0.25, petals: 500, trees: 0.5, texSize: 512, mirrorHz: 6, mirror: 'low', vsm: false, detail: 0.2, lights: 4 },
};

export const DEFAULT_SETTINGS = {
  quality: 'auto', resolution: 100, aa: 'auto', shadows: 'auto', ao: true, dof: true, bloom: true, grain: true, toneMapping: 'aces',
  fov: 75, sensitivity: 1, headMovement: 0.5, reducedMotion: false, invertY: false, smoothing: false,
  master: 0.8, music: 0.5, ambience: 0.8, sfx: 0.8, language: 'both', showFps: false, timescale: 1, noTiming: false, vehicleCamera: 'eye', mirrorQuality: 'auto', carMap: false, laneAssist: true, bindings: {},
};
