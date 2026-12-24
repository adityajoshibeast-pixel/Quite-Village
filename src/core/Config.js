/**
 * Config.js — every tunable number of the game lives here (spec section 4).
 * Systems read from this object; Settings/QualityManager write the user-facing subset.
 */

/** Quality presets. Every key is consumed by QualityManager.apply(). */
const presets = {
  high: {
    label: 'High',
    msaa: 4, // samples on the scene render target
    smaa: true, // post AA pass (final polish)
    softness: 1.0, // filmic diffusion strength (0..1)
    aoScale: 1.0, // AO buffer resolution relative to the frame (0 = off)
    aoSamples: 10,
    dof: true,
    bloom: true,
    bloomScale: 1.0,
    grain: true,
    shadows: 'high',
    shadowMapSize: 2048,
    shadowTaps: 10,
    shadowEveryNFrames: 1,
    anisotropy: 8,
    pixelRatioCap: 1.0,
    grassBlades: 30000,
    petals: 2000,
    drawDistance: 520,
    skyCubeSize: 512,
    foliageDensity: 1.0,
    npcShadows: true
  },
  medium: {
    label: 'Medium',
    msaa: 2,
    smaa: true,
    softness: 1.0,
    aoScale: 0.5,
    aoSamples: 8,
    dof: false,
    bloom: true,
    bloomScale: 1.0,
    grain: true,
    shadows: 'high',
    shadowMapSize: 1024,
    shadowTaps: 8,
    shadowEveryNFrames: 1,
    anisotropy: 4,
    pixelRatioCap: 1.0,
    grassBlades: 14000,
    petals: 1000,
    drawDistance: 420,
    skyCubeSize: 256,
    foliageDensity: 0.75,
    npcShadows: true
  },
  low: {
    label: 'Low',
    msaa: 0,
    smaa: true,
    softness: 1.0,
    aoScale: 0,
    aoSamples: 0,
    dof: false,
    bloom: true,
    bloomScale: 0.5,
    grain: true,
    shadows: 'low',
    shadowMapSize: 512,
    shadowTaps: 5,
    shadowEveryNFrames: 2,
    anisotropy: 1,
    pixelRatioCap: 0.75,
    grassBlades: 5000,
    petals: 500,
    drawDistance: 320,
    skyCubeSize: 256,
    foliageDensity: 0.5,
    npcShadows: false
  }
};

export const Config = {
  version: 1,

  player: {
    height: 1.65,
    radius: 0.3,
    walkSpeed: 1.5,
    runSpeed: 3.2,
    accel: 12,
    friction: 10,
    eyeBobAmp: 0.012,
    eyeBobFreq: 1.8,
    mouseSensitivity: 0.0022,
    fovDeg: 75,
    headMovement: 0.5,
    maxStepUp: 0.27, // auto-step height (m), a little above the 0.25 m spec for tolerance
    maxDrop: 0.6, // ledges higher than this are treated as walls
    subStep: 0.08, // collision sub-step length (m) for continuous checks
    eyeSmoothing: 14, // 1/s, eye-height smoothing over steps
    stepLength: { walk: 0.72, run: 1.15 } // metres per footstep
  },

  time: {
    dayLengthRealSeconds: 1200,
    startHour: 7.0,
    endHour: 18.5,
    timeScale: 1,
    sunrise: 5.4, // drives the sun arc only (the playable day is startHour..endHour)
    sunset: 18.95,
    maxSunElevationDeg: 61
  },

  render: {
    exposure: 0.9,
    fogDensityDay: 0.012,
    fogDensityDusk: 0.02,
    fogScale: 0.22, // world-scale multiplier for the spec densities (see DECISIONS.md)
    shadowMapSize: { high: 2048, med: 1024, low: 512 },
    pixelRatioCap: { high: 1.0, med: 1.0, low: 0.75 },
    shadowBoxSize: 60, // metres covered by the dynamic sun shadow around the player
    shadowBias: -0.00012,
    shadowNormalBias: 0.04,
    shadowRadius: 3.2, // PCF radius in shadow texels
    near: 0.08,
    bloom: { strength: 0.18, radius: 0.6, threshold: 0.9, knee: 0.5, maxLuminance: 4 },
    ao: { radius: 0.75, intensity: 1.15, bias: 0.035, strength: 0.85, fadeStart: 45, fadeEnd: 70 },
    dof: { strength: 3.2, maxCoc: 7.0 }, // circle of confusion in pixels at 1080p
    film: { vignette: 0.26, grain: 0.016, chromaticAberration: 0.35 },
    softnessRadius: 1.5, // diffusion tap offset in pixels at softness = 1
    canvasMsaa: true, // MSAA on the main framebuffer (spec 5.1)
    toneMapping: 'aces' // 'aces' | 'agx'
  },

  quality: {
    presets,
    defaultPreset: 'auto',
    adaptive: { enabled: true, targetFps: 30, downAfterSec: 3, upAfterSec: 15, minChangeIntervalSec: 20 }
  },

  interact: { reach: 2.2, holdTimeDefault: 0.6 },

  audio: { master: 0.8, music: 0.5, ambience: 0.8, sfx: 0.8 },

  world: {
    seed: 20260424,
    halfX: 110, // playable area is 220 m x 160 m
    halfZ: 80,
    terrainCell: 1.0,
    colliderCell: 4 // spatial hash cell size (m)
  },

  train: {
    intervalSec: 240, // "every ~4 game-minutes" read as minutes of play (see DECISIONS.md)
    firstAfterSec: 75,
    warnSec: 4, // lights + bell before the barriers move
    lowerSec: 3,
    passSec: 6,
    raiseSec: 3,
    speed: 16,
    shakeRadius: 6
  },

  tasks: {
    lanternHold: 1.0,
    lanternFadeIn: 2.0,
    leafPiles: 8,
    leafPileDoneFraction: 0.05,
    bellPullPixels: 140,
    stripShowSec: 3
  },

  pourOver: {
    bloomTarget: 0.16, // fraction of the dripper filled during the bloom pour
    pourTarget: 0.3, // per main pour
    flowRate: 0.11, // dripper fill fraction per second while pouring
    drainRate: 0.045, // fraction per second leaving through the bed
    waitLevel: 0.07, // bed must drain below this before the next pour
    overflowLevel: 0.92,
    idealRadius: [0.28, 0.6], // in dripper radii
    paperEdge: 0.84,
    idealRevPerSec: [0.45, 1.6],
    passScore: 40
  },

  photo: { range: 3.0, focalMin: 18, focalMax: 200, sensorHeight: 24, defaultWidth: 1920, defaultHeight: 1080, maxDirect: 2560 },

  save: { key: 'quietvillage.save', version: 3 }
};

/** Keys of the settings the player may change (defaults). Persisted by SaveManager. */
export const DefaultSettings = {
  quality: 'auto', // low | medium | high | auto
  resolutionScale: 1.0, // 0.5..1.0
  antialiasing: 'msaa+smaa', // msaa+smaa | smaa | taa | off
  shadows: 'high', // off | low | high
  ambientOcclusion: true,
  dof: true,
  bloom: true,
  filmGrain: true,
  toneMapping: 'aces',
  fov: 75,
  lookSpeed: 1.0,
  headMovement: 0.5,
  reducedMotion: false,
  invertY: false,
  volumeMaster: 0.8,
  volumeMusic: 0.5,
  volumeAmbience: 0.8,
  volumeSfx: 0.8,
  language: 'both', // jp | en | both
  showFps: false,
  timeScale: 1.0,
  noTiming: false,
  photoFreezeTime: true
};
