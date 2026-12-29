export type ChuteStage =
  | 'stowed'
  | 'mortar'
  | 'line_stretch'
  | 'reefed'
  | 'blooming'
  | 'deployed'
  | 'jettisoned';

export interface ChutePoseParams {
  /** 0 = stowed, (0..1) = deploying/inflating, 1 = fully deployed, 2 = jettisoned */
  chuteState: number;
  /** Elapsed simulation / replay time in seconds (drives wake oscillation & flutter) */
  time: number;
  /** Orbiter groundspeed in knots (drives tension, wake frequency, and riser droop) */
  groundSpeedKt?: number;
  /** Lateral crosswind bias normalized to [-1, 1] (+ = wind blowing toward +X) */
  crosswindRatio?: number;
  /** Seconds elapsed since jettison (when chuteState === 2) */
  jettisonElapsed?: number;
}

export interface RingSailBandSpec {
  /** Start polar angle from apex (0 = crown vent, PI/2 = skirt mouth rim) */
  thetaStart: number;
  /** End polar angle from apex */
  thetaEnd: number;
  /** Color band type matching NASA Orbiter 40-ft ring-sail drag chute */
  band: 'orange' | 'white';
  /** Number of meridional subdivisions across this ring panel */
  meridionalSegments: number;
  /** Radial fullness multiplier so overlapping sails visually vent air aft */
  radialOffset: number;
  /** UV vertical start/end inside canopy atlas */
  vStart: number;
  vEnd: number;
}

/**
 * Real Space Shuttle Orbiter 40-ft (12.2m dia -> ~6.1m radius) ring-sail canopy geometry constants.
 * Oriented along +Z aft of the tailcone housing at (0, 2.52, 13.75).
 */
export const CHUTE_CANOPY_RADIUS_M = 6.0;
export const CHUTE_CANOPY_DEPTH_M = 4.35;
export const CHUTE_RADIAL_GORES = 28;
export const CHUTE_HOUSING_ANCHOR = { x: 0, y: 2.52, z: 13.75 } as const;
export const CHUTE_MAX_RISER_LEN_M = 11.5;
export const CHUTE_MAX_SHROUD_LEN_M = 12.6;

/**
 * Four concentric ring-sail bands separated by physical annular exhaust slots
 * (visible sky gaps let sunlight break cleanly through just like NASA landing photography).
 * Crown vent sits open around theta < 0.28 rad (~1.65m vent radius at rear apex).
 */
export const RING_SAIL_BANDS: readonly RingSailBandSpec[] = [
  {
    thetaStart: 0.28,
    thetaEnd: 0.62,
    band: 'orange',
    meridionalSegments: 2,
    radialOffset: 0.94,
    vStart: 0.04,
    vEnd: 0.24,
  },
  {
    thetaStart: 0.68,
    thetaEnd: 0.96,
    band: 'white',
    meridionalSegments: 2,
    radialOffset: 0.97,
    vStart: 0.28,
    vEnd: 0.49,
  },
  {
    thetaStart: 1.02,
    thetaEnd: 1.28,
    band: 'orange',
    meridionalSegments: 2,
    radialOffset: 1.0,
    vStart: 0.53,
    vEnd: 0.74,
  },
  {
    thetaStart: 1.33,
    thetaEnd: 1.56,
    band: 'white',
    meridionalSegments: 2,
    radialOffset: 1.02,
    vStart: 0.78,
    vEnd: 0.98,
  },
];

export interface ChutePose {
  visible: boolean;
  stage: ChuteStage;
  /** Hinged aft tailcone door opening angle (radians; 0 = closed, ~1.72 = open upward) */
  doorOpenRad: number;
  /** Mortar deployment gas puff intensity (0..1) */
  mortarPuff: number;
  /** Mortar smoke travel distance aft of housing (m) */
  mortarPuffDist: number;
  /** 9-ft conical pilot chute trailing behind the main canopy crown */
  pilotVisible: boolean;
  pilotDist: number;
  pilotScale: number;
  pilotOpen: number;
  pilotSwayX: number;
  pilotSwayY: number;
  /** Soft nylon deployment bag that strips off the main canopy during line stretch */
  bagVisible: boolean;
  bagDist: number;
  bagScale: number;
  /** Main twin riser harness anchor (housing -> swivel yoke) */
  yokeDist: number;
  yokeSwayX: number;
  yokeSwayY: number;
  /** Main 40-ft ring-sail canopy state */
  canopyVisible: boolean;
  /** Distance from tailcone housing to canopy mouth skirt rim (m) */
  canopyMouthDist: number;
  /** Normalized radial expansion (0.12 packed sock -> 1.06 overshoot -> 1.00 full) */
  canopyRadiusScale: number;
  /** Longitudinal stretch multiplier (elongated during snatch, taut hemisphere when open) */
  canopyLengthScale: number;
  /** 1 = tight reefed squid/tulip waist, 0 = wide open ring-sail dome */
  canopyTulipFactor: number;
  /** Canopy mouth center lateral/vertical offset relative to housing (m) */
  canopySwayX: number;
  canopySwayY: number;
  /** Multi-axis wake orientation angles (rad) */
  canopyPitchRad: number;
  canopyYawRad: number;
  canopyRollRad: number;
  /** Continuous pressure breathing amplitude (normalized fraction of radius) */
  canopyBreatheAmp: number;
  /** Continuous mouth skirt edge flutter amplitude (m) */
  canopySkirtFlutterAmp: number;
  /** Catenary tautness of riser & suspension lines (1 = razor taut, 0.3 = drooping) */
  lineTension: number;
  /** Dynamic downward droop in meters (greater at low groundspeed) */
  lineSagM: number;
  /** Jettison detachment translation / collapse (all 0 when attached) */
  jettisonDriftZ: number;
  jettisonDropY: number;
  jettisonCollapse: number;
  jettisonTiltX: number;
  jettisonTiltZ: number;
  canopyOpacity: number;
}

function clamp01(v: number): number {
  if (v <= 0) return 0;
  if (v >= 1) return 1;
  return v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / Math.max(1e-6, edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function easeOutCubic(t: number): number {
  const c = clamp01(t);
  return 1 - Math.pow(1 - c, 3);
}

function easeOutBack(t: number, overshoot = 1.65): number {
  const c = clamp01(t);
  const s = overshoot;
  return 1 + (s + 1) * Math.pow(c - 1, 3) + s * Math.pow(c - 1, 2);
}

/**
 * Classifies discrete deployment stage for telemetry, HUD, and tests.
 */
export function classifyChuteStage(chuteState: number): ChuteStage {
  if (!Number.isFinite(chuteState) || chuteState <= 0.005) return 'stowed';
  if (chuteState >= 1.95) return 'jettisoned';
  if (chuteState >= 0.995) return 'deployed';
  if (chuteState < 0.22) return 'mortar';
  if (chuteState < 0.42) return 'line_stretch';
  if (chuteState < 0.68) return 'reefed';
  return 'blooming';
}

/**
 * Pure deterministic evaluator for the 3D NASA Space Shuttle drag chute pose.
 * Produces smooth C1 transitions from stowed -> mortar -> line stretch -> reefed squid
 * -> disreef bloom overshoot -> steady breathing/swaying deployed state -> jettison drop.
 */
export function evaluateChutePose(params: ChutePoseParams): ChutePose {
  const rawState = Number.isFinite(params.chuteState) ? params.chuteState : 0;
  const time = Number.isFinite(params.time) ? params.time : 0;
  const speedKt = Math.max(0, Number.isFinite(params.groundSpeedKt) ? (params.groundSpeedKt as number) : 140);
  const crosswind = Math.max(-1, Math.min(1, Number.isFinite(params.crosswindRatio) ? (params.crosswindRatio as number) : 0));
  const jettisonElapsed = Math.max(0, Number.isFinite(params.jettisonElapsed) ? (params.jettisonElapsed as number) : 0);

  const stage = classifyChuteStage(rawState);

  if (stage === 'stowed') {
    return {
      visible: false,
      stage: 'stowed',
      doorOpenRad: 0,
      mortarPuff: 0,
      mortarPuffDist: 0,
      pilotVisible: false,
      pilotDist: 0,
      pilotScale: 0,
      pilotOpen: 0,
      pilotSwayX: 0,
      pilotSwayY: 0,
      bagVisible: false,
      bagDist: 0,
      bagScale: 0,
      yokeDist: 0,
      yokeSwayX: 0,
      yokeSwayY: 0,
      canopyVisible: false,
      canopyMouthDist: 0,
      canopyRadiusScale: 0.01,
      canopyLengthScale: 0.01,
      canopyTulipFactor: 1,
      canopySwayX: 0,
      canopySwayY: 0,
      canopyPitchRad: 0,
      canopyYawRad: 0,
      canopyRollRad: 0,
      canopyBreatheAmp: 0,
      canopySkirtFlutterAmp: 0,
      lineTension: 1,
      lineSagM: 0,
      jettisonDriftZ: 0,
      jettisonDropY: 0,
      jettisonCollapse: 0,
      jettisonTiltX: 0,
      jettisonTiltZ: 0,
      canopyOpacity: 0,
    };
  }

  // Normalized speed factor: 0 at 45 kt (soft drooping wake), 1 at >=155 kt (rigid screaming airflow)
  const spdNorm = clamp01((speedKt - 45) / 110);
  const wakeFreq = 1.45 + spdNorm * 1.15;

  // Jettisoned chute drifts aft, collapses, falls onto Runway 15 surface, and gently fades past 14s
  if (stage === 'jettisoned') {
    const fadeStart = 10.0;
    const fadeEnd = 16.0;
    const opacity = 1 - smoothstep(fadeStart, fadeEnd, jettisonElapsed);
    if (opacity <= 0.01) {
      return {
        visible: false,
        stage: 'jettisoned',
        doorOpenRad: 1.72,
        mortarPuff: 0,
        mortarPuffDist: 0,
        pilotVisible: false,
        pilotDist: 0,
        pilotScale: 0,
        pilotOpen: 0,
        pilotSwayX: 0,
        pilotSwayY: 0,
        bagVisible: false,
        bagDist: 0,
        bagScale: 0,
        yokeDist: 0,
        yokeSwayX: 0,
        yokeSwayY: 0,
        canopyVisible: false,
        canopyMouthDist: 0,
        canopyRadiusScale: 0.01,
        canopyLengthScale: 0.01,
        canopyTulipFactor: 1,
        canopySwayX: 0,
        canopySwayY: 0,
        canopyPitchRad: 0,
        canopyYawRad: 0,
        canopyRollRad: 0,
        canopyBreatheAmp: 0,
        canopySkirtFlutterAmp: 0,
        lineTension: 0,
        lineSagM: 0,
        jettisonDriftZ: 0,
        jettisonDropY: 0,
        jettisonCollapse: 1,
        jettisonTiltX: 0,
        jettisonTiltZ: 0,
        canopyOpacity: 0,
      };
    }

    const collapseT = easeOutCubic(jettisonElapsed / 2.4);
    // Drop from elevated deployed height (~6.7m housing + lift above runway) cleanly down near pavement (~1.2m center)
    const dropT = Math.min(1, Math.pow(jettisonElapsed / 1.85, 1.45));
    // Relative aft separation as Orbiter rolls away while chute collapses & settles on runway
    const driftSpeed = Math.min(11.5, Math.max(4, speedKt * 0.2));
    const driftZ = jettisonElapsed * driftSpeed * Math.exp(-jettisonElapsed * 0.1);

    return {
      visible: true,
      stage: 'jettisoned',
      doorOpenRad: 1.72,
      mortarPuff: 0,
      mortarPuffDist: 0,
      pilotVisible: true,
      pilotDist: CHUTE_MAX_RISER_LEN_M + CHUTE_MAX_SHROUD_LEN_M + CHUTE_CANOPY_DEPTH_M + 5.8,
      pilotScale: 1.0 - collapseT * 0.42,
      pilotOpen: 1 - collapseT * 0.72,
      pilotSwayX: crosswind * 2.2 + Math.sin(time * 2.2) * 0.35,
      pilotSwayY: -dropT * 3.8,
      bagVisible: false,
      bagDist: 0,
      bagScale: 0,
      yokeDist: CHUTE_MAX_RISER_LEN_M,
      yokeSwayX: crosswind * 0.65,
      yokeSwayY: -dropT * 4.5,
      canopyVisible: true,
      canopyMouthDist: CHUTE_MAX_RISER_LEN_M + CHUTE_MAX_SHROUD_LEN_M,
      canopyRadiusScale: 1.0 - collapseT * 0.62,
      canopyLengthScale: 1.0 + collapseT * 0.28,
      canopyTulipFactor: collapseT * 0.85,
      canopySwayX: crosswind * (1.4 + collapseT * 1.8),
      canopySwayY: -dropT * 3.6,
      canopyPitchRad: 0.08 + collapseT * 0.24,
      canopyYawRad: crosswind * 0.14 + Math.sin(jettisonElapsed * 1.8) * 0.12,
      canopyRollRad: jettisonElapsed * 0.42 * Math.exp(-jettisonElapsed * 0.25),
      canopyBreatheAmp: 0,
      canopySkirtFlutterAmp: 0.06 * (1 - collapseT),
      lineTension: 0.18 * (1 - collapseT),
      lineSagM: 0.6 + collapseT * 1.1,
      jettisonDriftZ: driftZ,
      jettisonDropY: 0,
      jettisonCollapse: collapseT,
      jettisonTiltX: 0,
      jettisonTiltZ: 0,
      canopyOpacity: opacity,
    };
  }

  // Active deployment progress p in (0..1]
  const p = clamp01(rawState);

  // Hinged aft tailcone door pops open immediately on mortar fire
  const doorOpenRad = easeOutCubic(p / 0.08) * 1.72;

  // White mortar gas puff expands briefly behind tailcone housing
  const mortarPuff = p < 0.26 ? Math.sin(clamp01(p / 0.26) * Math.PI) * (1 - p * 1.6) : 0;
  const mortarPuffDist = 0.8 + easeOutCubic(p / 0.26) * 8.5;

  // Continuous wake sway (grows gentler in pitch/yaw as speed climbs, wider droop when slow)
  const wakeAmp = 0.45 + (1 - spdNorm) * 0.55;
  const swayWaveX =
    Math.sin(time * wakeFreq * 0.72) * 0.55 +
    Math.sin(time * wakeFreq * 1.38 + 0.9) * 0.28 +
    Math.sin(time * wakeFreq * 2.1 + 2.1) * 0.12;
  const swayWaveY =
    Math.cos(time * wakeFreq * 0.94 + 0.5) * 0.58 +
    Math.sin(time * wakeFreq * 1.75 + 1.8) * 0.24;

  // Elevation offset: lifted cleanly above SSME exhaust centerline when fast, drooping down toward runway when slow
  const speedDroopY = -Math.pow(1 - spdNorm, 1.5) * 2.05;
  const highSpeedLiftY = 0.85 + spdNorm * 0.95;

  // Stage-driven distances along +Z aft of housing
  // 1) Pilot chute shoots rapidly out on mortar fire (0 -> 26m -> 35.5m trailing behind crown)
  const pilotShoot = easeOutCubic(p / 0.22);
  const pilotFinalExtend = smoothstep(0.20, 0.52, p);
  const pilotBaseDist = pilotShoot * 23.0 + pilotFinalExtend * (CHUTE_MAX_RISER_LEN_M + CHUTE_MAX_SHROUD_LEN_M + CHUTE_CANOPY_DEPTH_M + 7.2 - 23.0);
  const pilotOpen = smoothstep(0.03, 0.16, p);
  const pilotScale = 0.35 + pilotOpen * 0.65;

  // 2) Deployment bag pulls out with pilot chute, then strips off the main canopy (visible p < 0.56)
  const bagVisible = p > 0.02 && p < 0.58;
  const bagDist =
    smoothstep(0.02, 0.24, p) * 14.5 +
    smoothstep(0.24, 0.52, p) * 17.5;
  const bagScale = p < 0.44 ? 1.0 : Math.max(0.2, 1 - smoothstep(0.44, 0.58, p) * 0.8);

  // 3) Twin main riser & swivel yoke stretch cleanly taut by p = 0.36
  const yokeStretch = easeOutCubic(p / 0.36);
  const yokeDist = yokeStretch * CHUTE_MAX_RISER_LEN_M;

  // 4) Main 40-ft ring-sail canopy emerges at p = 0.20, stretches out as a narrow reefed sock,
  //    then disreefs & blooms with authentic slight elastic overshoot (1.07x) before settling at 1.00x!
  const canopyVisible = p >= 0.16;
  const mouthStretch = easeOutCubic((p - 0.16) / 0.24);
  const snatchSnap = p >= 0.62 ? Math.sin(clamp01((p - 0.62) / 0.38) * Math.PI) * 0.85 : 0;
  const canopyMouthDist = mouthStretch * (CHUTE_MAX_RISER_LEN_M + CHUTE_MAX_SHROUD_LEN_M) + snatchSnap;

  // Multi-stage radial inflation profile:
  //   0.16..0.42: tight packed sock (0.11 -> 0.20)
  //   0.42..0.68: reefed squid/tulip partial inflation (0.20 -> 0.46) with mild surge
  //   0.68..0.94: disreef full bloom with crisp overshoot (0.46 -> 1.07 -> 1.00)
  let canopyRadiusScale = 0.11;
  let canopyTulipFactor = 1.0;
  let canopyLengthScale = 1.48;

  if (p >= 0.16 && p < 0.42) {
    const t = smoothstep(0.16, 0.42, p);
    canopyRadiusScale = 0.10 + t * 0.12;
    canopyLengthScale = 1.62 - t * 0.16;
    canopyTulipFactor = 1.0;
  } else if (p >= 0.42 && p < 0.68) {
    const t = smoothstep(0.42, 0.68, p);
    const reefRipple = Math.sin(time * 11.0) * 0.025 * t;
    canopyRadiusScale = 0.22 + t * 0.25 + reefRipple;
    canopyLengthScale = 1.46 - t * 0.18;
    canopyTulipFactor = 0.96 - t * 0.24;
  } else if (p >= 0.68 && p < 0.995) {
    const t = clamp01((p - 0.68) / 0.315);
    const bloom = easeOutBack(t, 1.85); // peaks smoothly near ~1.085 then relaxes to 1.0
    canopyRadiusScale = 0.47 + bloom * 0.53;
    canopyLengthScale = 1.28 - easeOutCubic(t) * 0.28 - Math.max(0, bloom - 1) * 0.18;
    canopyTulipFactor = Math.max(0, 0.72 * (1 - easeOutCubic(t)));
  } else if (p >= 0.995) {
    // Full deployed sustained aerodynamic breathing
    const breathe =
      Math.sin(time * (1.85 + spdNorm * 0.85)) * (0.018 + (1 - spdNorm) * 0.012) +
      Math.sin(time * 3.9 + 1.1) * 0.008;
    canopyRadiusScale = 1.0 + breathe;
    canopyLengthScale = 1.0 - breathe * 0.65;
    canopyTulipFactor = 0.0;
  }

  // Dynamic snatch & continuous wake sway
  const deployStability = smoothstep(0.68, 1.0, p);
  const deployWhip = p > 0.42 && p < 0.98 ? Math.sin(p * Math.PI * 5) * 0.28 * (1 - deployStability) : 0;

  const crosswindBiasX = crosswind * (1.1 + deployStability * 1.65) * (0.45 + 0.55 * (1 - spdNorm));
  const canopySwayX = crosswindBiasX + swayWaveX * (0.42 + deployStability * 0.58) * wakeAmp + deployWhip;
  const canopySwayY =
    highSpeedLiftY * deployStability +
    speedDroopY * (0.45 + 0.55 * deployStability) +
    swayWaveY * (0.28 + 0.46 * deployStability) * wakeAmp;

  const yokeSwayX = canopySwayX * 0.36;
  const yokeSwayY = canopySwayY * 0.28 + (1 - spdNorm) * -0.45 * deployStability;

  const pilotSwayX = canopySwayX * 1.25 + Math.sin(time * 3.4 + 0.8) * 0.52;
  const pilotSwayY = canopySwayY * 1.15 + Math.cos(time * 4.1) * 0.44 + 0.45;

  // Rotational breathing / wake pendulum tilt
  const canopyYawRad = canopySwayX * 0.048 + Math.sin(time * wakeFreq * 0.82) * 0.025;
  const canopyPitchRad =
    -canopySwayY * 0.036 + Math.cos(time * wakeFreq * 0.96) * 0.02 + (1 - spdNorm) * -0.055 * deployStability;
  const canopyRollRad = Math.sin(time * wakeFreq * 0.55 + 0.3) * 0.055 * wakeAmp;

  // Breathing & mouth skirt flutter amplitudes
  const canopyBreatheAmp =
    stage === 'deployed'
      ? 0.018 + (1 - spdNorm) * 0.012
      : stage === 'blooming'
        ? 0.032
        : 0.042;
  const canopySkirtFlutterAmp =
    stage === 'deployed'
      ? 0.14 + spdNorm * 0.10
      : stage === 'reefed'
        ? 0.22
        : stage === 'blooming'
          ? 0.26
          : 0.08;

  // Tension decreases smoothly as groundspeed drops
  const lineTension = clamp01(0.42 + spdNorm * 0.58);
  const lineSagM = (1 - lineTension) * 1.05 * deployStability;

  return {
    visible: true,
    stage,
    doorOpenRad,
    mortarPuff: Math.max(0, mortarPuff),
    mortarPuffDist,
    pilotVisible: p > 0.01,
    pilotDist: pilotBaseDist,
    pilotScale,
    pilotOpen,
    pilotSwayX,
    pilotSwayY,
    bagVisible,
    bagDist,
    bagScale,
    yokeDist,
    yokeSwayX,
    yokeSwayY,
    canopyVisible,
    canopyMouthDist,
    canopyRadiusScale,
    canopyLengthScale,
    canopyTulipFactor,
    canopySwayX,
    canopySwayY,
    canopyPitchRad,
    canopyYawRad,
    canopyRollRad,
    canopyBreatheAmp,
    canopySkirtFlutterAmp,
    lineTension,
    lineSagM,
    jettisonDriftZ: 0,
    jettisonDropY: 0,
    jettisonCollapse: 0,
    jettisonTiltX: 0,
    jettisonTiltZ: 0,
    canopyOpacity: 1,
  };
}

/**
 * Computes deformed local vertex coordinates for a single vertex on the ring-sail canopy mesh.
 * Local canopy space has mouth skirt rim at z = 0 and crown vent aft toward +z.
 */
export function sampleRingSailVertex(params: {
  theta: number; // polar angle from rear apex (0 = vent, PI/2 = skirt mouth rim)
  phi: number; // azimuth around canopy [0..2PI]
  radialOffset: number;
  radiusScale: number;
  lengthScale: number;
  tulipFactor: number;
  breatheAmp: number;
  skirtFlutterAmp: number;
  time: number;
  out: { x: number; y: number; z: number };
}): void {
  const {
    theta,
    phi,
    radialOffset,
    radiusScale,
    lengthScale,
    tulipFactor,
    breatheAmp,
    skirtFlutterAmp,
    time,
    out,
  } = params;

  const sinT = Math.sin(theta);
  const cosT = Math.cos(theta);

  // Scalloped gore billow: each of the 28 radial gore panels puffs gently outward between tape seams
  const gorePhase = phi * CHUTE_RADIAL_GORES;
  const goreScallop = Math.abs(Math.sin(gorePhase * 0.5));
  const fullness = 1 + 0.048 * goreScallop * sinT * (1 - tulipFactor * 0.72);

  // Classic reefed tulip waist narrowing near mouth skirt when reefed
  const mouthWeight = clamp01((theta - 0.55) / 1.01);
  const tulipPinch = 1 - tulipFactor * (0.48 * mouthWeight * mouthWeight);
  const waistBulge = 1 + tulipFactor * 0.22 * Math.sin(clamp01((theta - 0.28) / 1.28) * Math.PI);

  // Travelling pressure ripple from mouth skirt aft toward crown vent
  const pressureWave =
    Math.sin(time * 3.8 - theta * 4.2 + Math.sin(phi * 2) * 0.6) * breatheAmp;

  // High-frequency aeroelastic flutter focused along the leading mouth skirt lip
  const flutterLip = Math.pow(mouthWeight, 2.2);
  const flutter =
    flutterLip *
    skirtFlutterAmp *
    (0.6 * Math.sin(time * 13.5 + phi * 5.0) + 0.4 * Math.cos(time * 19.2 - phi * 7.0));

  const rBase =
    CHUTE_CANOPY_RADIUS_M *
    sinT *
    radialOffset *
    radiusScale *
    fullness *
    tulipPinch *
    waistBulge *
    (1 + pressureWave);

  const r = Math.max(0.08, rBase + flutter);
  // Subtle mouth scalloping longitudinally at the hem between shroud attach points
  const hemPull = Math.pow(mouthWeight, 3.0) * (1 - goreScallop) * 0.28 * (1 - tulipFactor * 0.5);
  const z = CHUTE_CANOPY_DEPTH_M * cosT * lengthScale - hemPull + flutter * 0.35;

  out.x = Math.cos(phi) * r;
  out.y = Math.sin(phi) * r;
  out.z = z;
}
