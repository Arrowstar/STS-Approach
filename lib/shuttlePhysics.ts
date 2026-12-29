import type {
  ControlInput,
  FlightPhase,
  ReplayFrame,
  ShuttleState,
  SiteId,
  StartPointId,
  WeatherConfig,
} from './types';
import { getLandingSite } from './sites';
import { computeRunwayFriction } from './weatherEffects';
import { latchGearCommand } from './scene/gearAnimation';

// Conversion constants
export const M_TO_FT = 3.280839895;
export const FT_TO_M = 0.3048;
export const MS_TO_KT = 1.943844492;
export const KT_TO_MS = 0.514444444;
export const M_TO_NM = 1 / 1852;
export const DEG_TO_RAD = Math.PI / 180;
export const RAD_TO_DEG = 180 / Math.PI;
export const GRAVITY = 9.80665;
export const RHO_0 = 1.225; // sea level ISA air density kg/m^3

// Kennedy Space Center Shuttle Landing Facility — Runway 15
export const RUNWAY_LENGTH_M = 4572; // 15,000 ft
export const RUNWAY_WIDTH_M = 91.44; // 300 ft
export const RUNWAY_HALF_WIDTH_M = RUNWAY_WIDTH_M / 2;
export const RUNWAY_OVERRUN_M = 305; // 1,000 ft paved overrun each end
export const RUNWAY_HEADING_DEG = 150;
export const TARGET_TOUCHDOWN_Z = -610; // 2,000 ft past threshold
export const OGS_AIMPOINT_Z = 1650; // close-in pre-flare aimpoint (short of threshold)
export const OUTER_GLIDESLOPE_DEG = 19; // steep Shuttle outer glideslope
export const INNER_GLIDESLOPE_DEG = 1.5; // shallow inner glideslope post pre-flare
export const PRE_FLARE_ALT_M = 533; // ~1,750 ft AGL
export const FINAL_FLARE_ALT_M = 28; // ~92 ft AGL
export const GEAR_HEIGHT_M = 4.2; // pilot eye / CG clearance when wheels touch ground (main gear)

// Heading Alignment Cylinder (right-hand turn onto Runway 15 final)
export const HAC_CENTER_X = 3200;
export const HAC_CENTER_Z = 7400; // final rollout tangent point at (0, 7400)
export const HAC_RADIUS_M = 3200;
export const HAC_ENTRY_ANGLE_RAD = 110 * DEG_TO_RAD; // 110 deg sweeping turn

// Real Space Shuttle Orbiter physical constants (nominal landing)
const MASS_KG = 95254; // ~210,000 lb
const WING_AREA_M2 = 249.9; // 2,690 sq ft
const WING_SPAN_M = 23.79;
const ASPECT_RATIO = (WING_SPAN_M * WING_SPAN_M) / WING_AREA_M2; // ~2.264
const OSWALD_E = 0.6; // double-delta wing effective Oswald span efficiency (vortex/suction loss)
const CD0_CLEAN = 0.052; // clean subsonic Orbiter parasitic drag coefficient
const K_INDUCED = 1 / (Math.PI * ASPECT_RATIO * OSWALD_E); // ~0.234
const WHEEL_BASE_GEAR_DRAG = 0.028; // 3 gear doors, struts, and 10 tires
const SPEEDBRAKE_MAX_DRAG = 0.088; // 87.2 deg split-rudder speedbrake drag increment
const CHUTE_CDA_M2 = 42.0; // 40-ft ring-sail drag chute effective wake-adjusted drag area
const CY_BETA = -0.48; // lateral side-force slope (/rad) from vertical tail & blunt fuselage
const CD_BETA = 0.32; // crossflow drag coefficient in sideslip
const GROUND_EFFECT_CL_BOOST = 0.14; // +14% lift cushion at wheel contact
const GROUND_EFFECT_CDI_REDUCTION = 0.38; // -38% induced drag at wheel contact

// Structural safety limits
export const MAX_SAFE_SINK_FPS = 9.6;
export const CRASH_SINK_FPS = 15.0;
export const MAX_SAFE_BANK_DEG = 10.5;
export const MIN_GEAR_EXTENSION_FOR_LANDING = 0.85;

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * C2-continuous quintic Hermite interpolation on t in [0, 1] with zero endpoint
 * second derivatives (ddh/dt2 = 0 at t = 0 and t = 1) so curvature transitions smoothly
 * into and out of straight glideslope segments.
 */
function quinticHermite(
  t: number,
  h0: number,
  h1: number,
  d0: number,
  d1: number
): { h: number; dhDt: number } {
  const t2 = t * t;
  const t3 = t2 * t;
  const t4 = t3 * t;
  const t5 = t4 * t;
  const h =
    (1 - 10 * t3 + 15 * t4 - 6 * t5) * h0 +
    (t - 6 * t3 + 8 * t4 - 3 * t5) * d0 +
    (10 * t3 - 15 * t4 + 6 * t5) * h1 +
    (-4 * t3 + 7 * t4 - 3 * t5) * d1;
  const dhDt =
    (-30 * t2 + 60 * t3 - 30 * t4) * h0 +
    (1 - 18 * t2 + 32 * t3 - 15 * t4) * d0 +
    (30 * t2 - 60 * t3 + 30 * t4) * h1 +
    (-12 * t2 + 28 * t3 - 15 * t4) * d1;
  return { h, dhDt };
}

export function normalizeHeading(deg: number): number {
  let h = deg % 360;
  if (h < 0) h += 360;
  return h;
}

export function shortestAngleDiffDeg(targetDeg: number, currentDeg: number): number {
  let diff = ((targetDeg - currentDeg + 540) % 360) - 180;
  if (diff < -180) diff += 360;
  return diff;
}

export function airDensityAtAltitude(altM: number): number {
  const h = Math.max(0, Math.min(altM, 11000));
  const T0 = 288.15;
  const L = 0.0065;
  const T = T0 - L * h;
  return RHO_0 * Math.pow(T / T0, 4.25588);
}

export function speedOfSoundAtAltitude(altM: number): number {
  const h = Math.max(0, Math.min(altM, 11000));
  const T = 288.15 - 0.0065 * h;
  return Math.sqrt(1.4 * 287.05 * T);
}

export function tasToKeas(tasMs: number, altM: number): number {
  const rho = airDensityAtAltitude(altM);
  const easMs = tasMs * Math.sqrt(rho / RHO_0);
  return easMs * MS_TO_KT;
}

export function keasToTas(keas: number, altM: number): number {
  const rho = airDensityAtAltitude(altM);
  const easMs = keas * KT_TO_MS;
  return easMs / Math.sqrt(rho / RHO_0);
}

/**
 * Normalized ground-effect proximity factor: 1.0 at wheel contact (0 m AGL),
 * decaying smoothly to 0 at one wingspan (23.79 m AGL).
 */
export function computeGroundEffect(altAGLM: number): number {
  const h = Math.max(0, altAGLM);
  if (h >= WING_SPAN_M) return 0;
  return Math.pow(1 - h / WING_SPAN_M, 1.8);
}

/**
 * Real Space Shuttle Orbiter subsonic double-delta lift coefficient CL(alpha, groundEffect, mach).
 * Models AR=2.26 linear slope (~0.0445/deg), Polhamus-style vortex lift above 6 deg,
 * slender-delta compressibility scaling, ground-effect cushion, and gentle post-stall
 * vortex-burst rolloff above 29 deg AoA.
 */
export function computeLiftCoefficient(
  aoaDeg: number,
  groundEffect = 0,
  mach = 0.3
): number {
  const m = clamp(mach, 0, 0.8);
  // Slender low-AR delta compressibility factor (milder than 2D Prandtl-Glauert)
  const comp = 1 / Math.pow(Math.max(0.4, 1 - 0.6 * m * m), 0.25);
  const ge = clamp(groundEffect, 0, 1);

  const linear = 0.01 + 0.0445 * aoaDeg;
  const vortexPos = aoaDeg > 6 ? 0.00058 * Math.pow(Math.min(aoaDeg, 29) - 6, 1.85) : 0;
  const vortexNeg = aoaDeg < -6 ? -0.00045 * Math.pow(Math.min(-aoaDeg, 24) - 6, 1.8) : 0;
  const stallLoss =
    aoaDeg > 29
      ? 0.055 * (aoaDeg - 29)
      : aoaDeg < -24
        ? -0.055 * (-aoaDeg - 24)
        : 0;

  const clFree = (linear + vortexPos + vortexNeg - stallLoss) * comp;
  return clamp(clFree * (1 + GROUND_EFFECT_CL_BOOST * ge), -0.8, 1.48);
}

export interface ShuttleDragBreakdown {
  cd0: number;
  cdInduced: number;
  cdSpeedbrake: number;
  cdGear: number;
  cdBeta: number;
  cdSep: number;
  cdWave: number;
  cdTotal: number;
}

/**
 * Full Orbiter drag polar breakdown matching NASA subsonic/TAEM flight data.
 * Separated-flow pressure drag rises monotonically above 18 deg AoA so stall
 * always increases drag and reduces L/D.
 */
export function computeDragBreakdown(params: {
  aoaDeg: number;
  cl: number;
  betaRad?: number;
  speedbrake?: number;
  gearExtension?: number;
  groundEffect?: number;
  mach?: number;
}): ShuttleDragBreakdown {
  const {
    aoaDeg,
    cl,
    betaRad = 0,
    speedbrake = 0,
    gearExtension = 0,
    groundEffect = 0,
    mach = 0.3,
  } = params;

  const sb = clamp(speedbrake, 0, 1);
  const gear = clamp(gearExtension, 0, 1);
  const ge = clamp(groundEffect, 0, 1);
  const absAoa = Math.abs(aoaDeg);
  const sinBeta = Math.sin(betaRad);

  const cd0 = CD0_CLEAN;
  const cdInduced = K_INDUCED * cl * cl * (1 - GROUND_EFFECT_CDI_REDUCTION * ge);
  // Hinged V-wedge split-rudder projected area grows nonlinearly with deployment
  const cdSpeedbrake = SPEEDBRAKE_MAX_DRAG * (0.35 * sb + 0.65 * Math.pow(sb, 1.35));
  const cdGear = WHEEL_BASE_GEAR_DRAG * gear;
  const cdBeta = CD_BETA * sinBeta * sinBeta;
  // Vortex breakdown / flow separation drag rises continuously above 18 deg AoA
  const cdSep = absAoa > 18 ? 0.0022 * Math.pow(absAoa - 18, 1.75) : 0;
  // Mild transonic wave drag onset above Mach 0.62
  const cdWave = mach > 0.62 ? 0.38 * Math.pow(mach - 0.62, 2) : 0;

  return {
    cd0,
    cdInduced,
    cdSpeedbrake,
    cdGear,
    cdBeta,
    cdSep,
    cdWave,
    cdTotal: cd0 + cdInduced + cdSpeedbrake + cdGear + cdBeta + cdSep + cdWave,
  };
}

/**
 * Compute full aerodynamic summary for a given flight condition.
 */
export function computeShuttleAero(params: {
  aoaDeg: number;
  betaRad?: number;
  speedbrake?: number;
  gearExtension?: number;
  altAGLM?: number;
  mach?: number;
}): ShuttleDragBreakdown & { cl: number; cy: number; ld: number; groundEffect: number } {
  const groundEffect = computeGroundEffect(params.altAGLM ?? 100);
  const mach = params.mach ?? 0.3;
  const betaRad = params.betaRad ?? 0;
  const cl = computeLiftCoefficient(params.aoaDeg, groundEffect, mach);
  const drag = computeDragBreakdown({
    aoaDeg: params.aoaDeg,
    cl,
    betaRad,
    speedbrake: params.speedbrake,
    gearExtension: params.gearExtension,
    groundEffect,
    mach,
  });
  const cy = CY_BETA * Math.sin(betaRad);
  const ld = drag.cdTotal > 1e-6 ? cl / drag.cdTotal : 0;
  return { ...drag, cl, cy, ld, groundEffect };
}

/**
 * Invert computeLiftCoefficient over [-10, 26] deg via bisection so initial trim
 * and flight director guidance match the exact Orbiter polar.
 */
export function solveAoAForLift(
  targetCl: number,
  groundEffect = 0,
  mach = 0.3
): number {
  let lo = -10;
  let hi = 26;
  const clLo = computeLiftCoefficient(lo, groundEffect, mach);
  if (targetCl <= clLo) return lo;
  const clHi = computeLiftCoefficient(hi, groundEffect, mach);
  if (targetCl >= clHi) return hi;

  for (let i = 0; i < 20; i++) {
    const mid = 0.5 * (lo + hi);
    if (computeLiftCoefficient(mid, groundEffect, mach) < targetCl) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return 0.5 * (lo + hi);
}

interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/**
 * Orthonormal Orbiter body axes matching Three.js Euler(pitch, yaw, -roll, 'YXZ').
 * forward: nose (-Z local), right: right wing (+X local), up: dorsal spine (+Y local).
 */
export function computeBodyAxes(
  pitch: number,
  yaw: number,
  roll: number
): { forward: Vec3; right: Vec3; up: Vec3 } {
  const cp = Math.cos(pitch);
  const sp = Math.sin(pitch);
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  const cr = Math.cos(roll);
  const sr = Math.sin(roll);

  const forward: Vec3 = {
    x: -sy * cp,
    y: sp,
    z: -cy * cp,
  };
  const right: Vec3 = {
    x: cy * cr - sy * sr * sp,
    y: -sr * cp,
    z: -sy * cr - cy * sr * sp,
  };
  const up: Vec3 = {
    x: cy * sr + sy * cr * sp,
    y: cr * cp,
    z: -sy * sr + cy * cr * sp,
  };
  return { forward, right, up };
}

/**
 * Compute true 3D aerodynamic angle of attack (alpha) and sideslip (beta) from
 * world air-relative velocity projected into Orbiter body axes.
 */
export function computeAerodynamicAngles(
  vax: number,
  vay: number,
  vaz: number,
  pitch: number,
  yaw: number,
  roll: number
): {
  aoaRad: number;
  aoaDeg: number;
  betaRad: number;
  sideslipDeg: number;
  axes: { forward: Vec3; right: Vec3; up: Vec3 };
} {
  const axes = computeBodyAxes(pitch, yaw, roll);
  const tas = Math.max(1e-3, Math.hypot(vax, vay, vaz));
  const vf = vax * axes.forward.x + vay * axes.forward.y + vaz * axes.forward.z;
  const vr = vax * axes.right.x + vay * axes.right.y + vaz * axes.right.z;
  const vu = vax * axes.up.x + vay * axes.up.y + vaz * axes.up.z;

  const rawAoaRad = Math.atan2(-vu, Math.max(1, vf));
  const clampedAoaRad = clamp(rawAoaRad, -16 * DEG_TO_RAD, 38 * DEG_TO_RAD);
  const aoaRad = clampedAoaRad === 0 ? 0 : clampedAoaRad;
  const aoaDeg = aoaRad === 0 ? 0 : aoaRad * RAD_TO_DEG;
  const rawBetaRad = Math.asin(clamp(vr / tas, -1, 1));
  const betaRad = rawBetaRad === 0 ? 0 : rawBetaRad;
  const sideslipDeg = betaRad === 0 ? 0 : betaRad * RAD_TO_DEG;
  return {
    aoaRad,
    aoaDeg,
    betaRad,
    sideslipDeg,
    axes,
  };
}

/**
 * Compute world wind vector (m/s) blowing toward (x, z) from meteorological wind direction.
 * Meteorological wind direction is where wind comes FROM relative to magnetic north.
 * Runway 15 heads 150 deg along -Z. So relative angle = windFromDeg - 150.
 */
export function computeWindVector(
  weather: WeatherConfig,
  altM: number,
  timeS: number,
  runwayHeadingDeg: number = RUNWAY_HEADING_DEG
): { wx: number; wz: number; speedKt: number; dirDeg: number } {
  // Subtle boundary layer wind shear: slightly stronger aloft, calms very close to ground
  const shearFactor = clamp(0.68 + 0.32 * Math.min(1, altM / 300), 0.68, 1.15);
  // Smooth multi-frequency gusts
  const gustWave =
    0.55 * Math.sin(timeS * 0.63) +
    0.3 * Math.sin(timeS * 1.47 + 1.2) +
    0.15 * Math.sin(timeS * 2.85 + 2.4);
  const gustKt = Math.max(0, weather.gustIntensityKt * (0.45 + 0.55 * gustWave));
  const speedKt = (weather.windSpeedKt + gustKt) * shearFactor;
  const speedMs = speedKt * KT_TO_MS;

  // Direction wind blows FROM, relative to active runway heading (-Z)
  const relFromDeg = weather.windDirectionDeg - runwayHeadingDeg;
  const relFromRad = relFromDeg * DEG_TO_RAD;

  // If wind is FROM straight ahead (relFrom = 0), headwind blows toward +Z
  // If wind is FROM right (relFrom = +90), crosswind blows toward -X
  const wx = -Math.sin(relFromRad) * speedMs;
  const wz = Math.cos(relFromRad) * speedMs;

  return {
    wx,
    wz,
    speedKt,
    dirDeg: normalizeHeading(weather.windDirectionDeg + gustWave * 6),
  };
}

/**
 * Compute ideal glideslope altitude for a given track distance from threshold (positive = before threshold)
 */
export function nominalAltitudeForTrackDist(distBeforeThresholdM: number): {
  altM: number;
  targetGammaDeg: number;
  phase: 'HAC' | 'OGS' | 'PRE_FLARE' | 'IGS' | 'FLARE';
} {
  // HAC phase beyond Z = 7400
  if (distBeforeThresholdM > HAC_CENTER_Z) {
    const distToOgsAim = distBeforeThresholdM - OGS_AIMPOINT_Z;
    return {
      altM: distToOgsAim * Math.tan(OUTER_GLIDESLOPE_DEG * DEG_TO_RAD),
      targetGammaDeg: -OUTER_GLIDESLOPE_DEG,
      phase: 'HAC',
    };
  }
  // Steep outer glideslope down to pre-flare (~3200 m before threshold -> ~1,750 ft AGL)
  const preFlareStartZ = OGS_AIMPOINT_Z + PRE_FLARE_ALT_M / Math.tan(OUTER_GLIDESLOPE_DEG * DEG_TO_RAD);
  if (distBeforeThresholdM > preFlareStartZ) {
    const distToOgsAim = distBeforeThresholdM - OGS_AIMPOINT_Z;
    return {
      altM: distToOgsAim * Math.tan(OUTER_GLIDESLOPE_DEG * DEG_TO_RAD),
      targetGammaDeg: -OUTER_GLIDESLOPE_DEG,
      phase: 'OGS',
    };
  }
  // Smooth C2-continuous quintic Hermite pre-flare curve from z = preFlareStartZ to z = 1000 m
  const preFlareEndZ = 1000;
  const igsEndAltM = (preFlareEndZ - TARGET_TOUCHDOWN_Z) * Math.tan(INNER_GLIDESLOPE_DEG * DEG_TO_RAD);
  if (distBeforeThresholdM > preFlareEndZ) {
    const span = preFlareStartZ - preFlareEndZ;
    const t = clamp((preFlareStartZ - distBeforeThresholdM) / span, 0, 1);
    const d0 = -span * Math.tan(OUTER_GLIDESLOPE_DEG * DEG_TO_RAD);
    const d1 = -span * Math.tan(INNER_GLIDESLOPE_DEG * DEG_TO_RAD);
    const { h: altM, dhDt: dAltDt } = quinticHermite(t, PRE_FLARE_ALT_M, igsEndAltM, d0, d1);
    const targetGammaDeg = Math.atan2(dAltDt, span) * RAD_TO_DEG;
    return { altM, targetGammaDeg, phase: 'PRE_FLARE' };
  }
  // Inner shallow glideslope (1.5 deg) across threshold
  if (distBeforeThresholdM > 0) {
    const altM = Math.max(GEAR_HEIGHT_M, (distBeforeThresholdM - TARGET_TOUCHDOWN_Z) * Math.tan(INNER_GLIDESLOPE_DEG * DEG_TO_RAD));
    return { altM, targetGammaDeg: -INNER_GLIDESLOPE_DEG, phase: 'IGS' };
  }
  // Smooth C2-continuous final flare from threshold (1.5 deg) to touchdown at TARGET_TOUCHDOWN_Z (-0.35 deg)
  const flareSpan = -TARGET_TOUCHDOWN_Z;
  const thresholdAltM = flareSpan * Math.tan(INNER_GLIDESLOPE_DEG * DEG_TO_RAD);
  const t = clamp(-distBeforeThresholdM / flareSpan, 0, 1);
  if (t >= 1) {
    return { altM: GEAR_HEIGHT_M, targetGammaDeg: -0.35, phase: 'FLARE' };
  }
  const d0 = -flareSpan * Math.tan(INNER_GLIDESLOPE_DEG * DEG_TO_RAD);
  const d1 = -flareSpan * Math.tan(0.35 * DEG_TO_RAD);
  const { h: rawFlareAlt, dhDt: dFlareDt } = quinticHermite(t, thresholdAltM, GEAR_HEIGHT_M, d0, d1);
  const flareAlt = Math.max(GEAR_HEIGHT_M, rawFlareAlt);
  const flareGammaDeg = Math.atan2(dFlareDt, flareSpan) * RAD_TO_DEG;
  return { altM: flareAlt, targetGammaDeg: flareGammaDeg, phase: 'FLARE' };
}

/**
 * Compute initial Shuttle state for either HAC Entry or Final Approach (HAC Exit)
 */
export function createInitialShuttleState(
  startPoint: StartPointId,
  weather: WeatherConfig,
  siteId?: SiteId
): ShuttleState {
  const site = getLandingSite(siteId);
  const elevM = site.elevationM;
  let x = 0;
  let y = 0;
  let z = 0;
  let yaw = 0;
  let pitch = -11 * DEG_TO_RAD;
  let roll = 0;
  let startKeas = 290;
  let startGammaDeg = -OUTER_GLIDESLOPE_DEG;
  let phase: FlightPhase = 'OGS';
  let speedbrake = 0.25;

  if (startPoint === 'final') {
    // Just concluded HAC: aligned cleanly with active runway centerline on 19 deg outer glideslope
    x = 0;
    z = HAC_CENTER_Z; // 7400 m (~4.0 NM from threshold)
    y = (z - OGS_AIMPOINT_Z) * Math.tan(OUTER_GLIDESLOPE_DEG * DEG_TO_RAD); // ~1,980 m (6,500 ft AGL)
    yaw = 0;
    startKeas = 290;
    startGammaDeg = -18.5;
    pitch = -11.5 * DEG_TO_RAD;
    roll = 0;
    phase = 'OGS';
    speedbrake = 0.3;
  } else {
    // Start of Heading Alignment Cylinder sweeping right turn into active runway
    const a = HAC_ENTRY_ANGLE_RAD;
    x = HAC_CENTER_X - HAC_RADIUS_M * Math.cos(a);
    z = HAC_CENTER_Z + HAC_RADIUS_M * Math.sin(a);
    const arcRemainM = HAC_RADIUS_M * a;
    const totalTrackM = HAC_CENTER_Z + arcRemainM;
    y = Math.min(4350, (totalTrackM - OGS_AIMPOINT_Z) * Math.tan(OUTER_GLIDESLOPE_DEG * DEG_TO_RAD));
    // Tangent vector pointing toward decreasing alpha: (-sin(a), -cos(a))
    yaw = a;
    startKeas = 295;
    startGammaDeg = -OUTER_GLIDESLOPE_DEG;
    const initTas = keasToTas(startKeas, elevM + y);
    roll = Math.atan2(initTas * initTas, GRAVITY * HAC_RADIUS_M);
    // Solve exact equilibrium pitch at initial HAC bank angle so frame 0 matches guidance
    const initMach = initTas / speedOfSoundAtAltitude(elevM + y);
    const initQ = 0.5 * RHO_0 * Math.pow(startKeas * KT_TO_MS, 2);
    const initCl = (MASS_KG * GRAVITY * Math.cos(startGammaDeg * DEG_TO_RAD)) / (initQ * WING_AREA_M2 * Math.max(0.35, Math.cos(roll)));
    const initAoADeg = clamp(solveAoAForLift(initCl, 0, initMach), 1.5, 18);
    pitch = (startGammaDeg + initAoADeg) * DEG_TO_RAD;
    phase = 'HAC';
    speedbrake = 0.35;
  }

  const tasMs = keasToTas(startKeas, elevM + y);
  const initMach = tasMs / speedOfSoundAtAltitude(elevM + y);
  const gRad = startGammaDeg * DEG_TO_RAD;
  const vHoriz = tasMs * Math.cos(gRad);
  const vxAir = -Math.sin(yaw) * vHoriz;
  const vzAir = -Math.cos(yaw) * vHoriz;
  const vy = tasMs * Math.sin(gRad);

  const wind = computeWindVector(weather, y, 0, site.headingDeg);
  const vx = vxAir + wind.wx * 0.3;
  const vz = vzAir + wind.wz * 0.3;

  // Match initial pitch on final approach to equilibrium AoA for 290 KEAS at -19 deg
  if (startPoint === 'final') {
    const initQ = 0.5 * RHO_0 * Math.pow(startKeas * KT_TO_MS, 2);
    const initCl = (MASS_KG * GRAVITY * Math.cos(startGammaDeg * DEG_TO_RAD)) / (initQ * WING_AREA_M2);
    const initAoADeg = clamp(solveAoAForLift(initCl, 0, initMach), 1.5, 18);
    pitch = (startGammaDeg + initAoADeg) * DEG_TO_RAD;
    speedbrake = 0.35;
  }

  const initAngles = computeAerodynamicAngles(vx - wind.wx, vy, vz - wind.wz, pitch, yaw, roll);
  const headingDeg = normalizeHeading(site.headingDeg - yaw * RAD_TO_DEG);
  const groundSpeedMs = Math.hypot(vx, vz);

  const state: ShuttleState = {
    time: 0,
    x,
    y,
    z,
    vx,
    vy,
    vz,
    pitch,
    yaw,
    roll,
    pitchRate: 0,
    rollRate: 0,
    yawRate: 0,
    speedbrake,
    gearExtension: 0,
    gearDownCommand: false,
    chuteState: 0,
    chuteDeployedCommand: false,
    chuteJettisoned: false,
    elevonDeflection: 0,
    aileronDeflection: 0,
    rudderDeflection: 0,
    siteId: site.id,
    elevationM: elevM,
    tasMs,
    tasKt: tasMs * MS_TO_KT,
    altMslFt: (elevM + Math.max(0, y - GEAR_HEIGHT_M)) * M_TO_FT,
    keas: startKeas,
    groundSpeedMs,
    groundSpeedKt: groundSpeedMs * MS_TO_KT,
    aoaDeg: initAngles.aoaDeg,
    sideslipDeg: initAngles.sideslipDeg,
    flightPathAngleDeg: Math.atan2(vy, groundSpeedMs) * RAD_TO_DEG,
    airFlightPathAngleDeg: startGammaDeg,
    headingDeg,
    sinkRateFps: -vy * M_TO_FT,
    gLoad: 1.0,
    mach: initMach,
    windXMs: wind.wx,
    windZMs: wind.wz,
    windSpeedKt: wind.speedKt,
    windDirDeg: wind.dirDeg,
    distanceToThresholdM: z,
    crossTrackErrorM: x,
    phase,
    mainGearOnGround: false,
    noseGearOnGround: false,
    onRunway: false,
    hydroplaning: false,
    runwayCondition: weather.runwayCondition ?? 'dry',
    crashed: false,
    touchdown: null,
    guidanceRollCmdDeg: startPoint === 'hac' ? 36 : 0,
    guidancePitchCmdDeg: pitch * RAD_TO_DEG,
    guidanceCrossTrackDeg: 0,
    guidanceGlideslopeDeg: 0,
    calloutText: startPoint === 'hac' ? 'HAC TURN' : 'OUTER GS 19°',
  };

  updateGuidance(state);
  return state;
}

/**
 * Update Flight Director guidance diamond & phase callouts (mirrors Shuttle HUD F/D logic)
 */
export function updateGuidance(state: ShuttleState): void {
  const site = getLandingSite(state.siteId);
  const runwayHdg = site.headingDeg;
  const dx = state.x - HAC_CENTER_X;
  const dz = state.z - HAC_CENTER_Z;

  // Smoothly blend HAC arc guidance into aligned final centerline guidance over the rollout zone
  // (8,200 m down to 7,400 m tangent exit) so bank, track distance, and cross-track cues never snap.
  const HAC_BLEND_SPAN_M = 800;
  const hacBlend = state.mainGearOnGround
    ? 0
    : smoothstep(HAC_CENTER_Z, HAC_CENTER_Z + HAC_BLEND_SPAN_M, state.z);
  const onHacArc = hacBlend > 0.15;

  const vAirHoriz = Math.max(40, Math.hypot(state.vx - state.windXMs, state.vz - state.windZMs));

  // HAC arc lateral guidance
  const radialDist = Math.hypot(dx, dz);
  const alpha = Math.atan2(dz, -dx); // 0 at (0, cz), PI/2 at (cx, cz+R)
  const clampedAlpha = clamp(alpha, 0, Math.PI * 0.9);
  const hacTrackDistM = HAC_CENTER_Z + HAC_RADIUS_M * clampedAlpha;
  const radialErrM = radialDist - HAC_RADIUS_M; // positive = outside cylinder (left of right turn)
  const hacCrossTrackErrM = -radialErrM;
  const tangentHeadingDeg = normalizeHeading(runwayHdg - clampedAlpha * RAD_TO_DEG);
  const hacTrackCorrDeg = clamp(radialErrM * 0.06, -28, 28);
  const hacDesiredTrackHdg = normalizeHeading(tangentHeadingDeg + hacTrackCorrDeg);
  const hacRelTrackRad = (hacDesiredTrackHdg - runwayHdg) * DEG_TO_RAD;
  const hacWindCross = state.windXMs * Math.cos(hacRelTrackRad) + state.windZMs * Math.sin(hacRelTrackRad);
  const hacCrabDeg = Math.asin(clamp(-hacWindCross / vAirHoriz, -0.45, 0.45)) * RAD_TO_DEG;
  const hacTargetHdgDeg = normalizeHeading(hacDesiredTrackHdg + hacCrabDeg);
  const gsSq = Math.max(8000, state.groundSpeedMs * state.groundSpeedMs);
  const nomBankDeg = Math.atan2(gsSq, GRAVITY * HAC_RADIUS_M) * RAD_TO_DEG;
  const radialCorrDeg = clamp(radialErrM * 0.045, -20, 20);
  const hacHdgDiff = shortestAngleDiffDeg(hacTargetHdgDeg, state.headingDeg);
  const hacTargetRollDeg = clamp(nomBankDeg + radialCorrDeg + hacHdgDiff * 0.9, -48, 52);
  const hacCrossTrackDeg = hacHdgDiff * 0.5;

  // Aligned final approach lateral guidance (smoothly scheduled intercept gain and bank limit)
  const interceptGain = lerp(0.05, 0.09, smoothstep(2600, 1400, state.z));
  const interceptAngleDeg = clamp(-state.x * interceptGain, -28, 28);
  const finalDesiredTrackHdg = normalizeHeading(runwayHdg + interceptAngleDeg);
  const finalRelTrackRad = (finalDesiredTrackHdg - runwayHdg) * DEG_TO_RAD;
  const finalWindCross = state.windXMs * Math.cos(finalRelTrackRad) + state.windZMs * Math.sin(finalRelTrackRad);
  const finalCrabDeg = Math.asin(clamp(-finalWindCross / vAirHoriz, -0.45, 0.45)) * RAD_TO_DEG;
  const finalTargetHdgDeg = normalizeHeading(finalDesiredTrackHdg + finalCrabDeg);
  const finalHdgDiff = shortestAngleDiffDeg(finalTargetHdgDeg, state.headingDeg);
  const altAGL = Math.max(0, state.y - GEAR_HEIGHT_M);
  const maxBankDeg = lerp(30, 5, smoothstep(45, 12, altAGL));
  // Gently level commanded bank in the final few meters to avoid a step at touchdown
  const tdLevelScale = smoothstep(0, 8, altAGL);
  const finalTargetRollDeg = clamp(finalHdgDiff * 1.45, -maxBankDeg, maxBankDeg) * tdLevelScale;
  const finalCrossTrackDeg =
    Math.atan2(-state.x, Math.max(400, state.z - TARGET_TOUCHDOWN_Z)) * RAD_TO_DEG * 3.0;

  const trackDistM = lerp(state.z, hacTrackDistM, hacBlend);
  const targetRollDeg = state.mainGearOnGround
    ? 0
    : lerp(finalTargetRollDeg, hacTargetRollDeg, hacBlend);
  const crossTrackErrM = lerp(state.x, hacCrossTrackErrM, hacBlend);

  const nom = nominalAltitudeForTrackDist(trackDistM);
  const altErrM = state.y - nom.altM;

  // Guidance pitch/glideslope deviation (inertial track error) with smoothstep-blended gains and clamps
  const gsErrorDeg = clamp(Math.atan2(altErrM, Math.max(400, trackDistM - TARGET_TOUCHDOWN_Z)) * RAD_TO_DEG, -8, 8);
  const preFlareStartZ = OGS_AIMPOINT_Z + PRE_FLARE_ALT_M / Math.tan(OUTER_GLIDESLOPE_DEG * DEG_TO_RAD);
  const pfBlend = smoothstep(preFlareStartZ + 250, preFlareStartZ - 250, trackDistM);
  const igsBlend = smoothstep(1250, 750, trackDistM);
  const flareBlend = smoothstep(220, -220, trackDistM);

  const altErrGain = lerp(lerp(lerp(0.03, 0.06, pfBlend), 0.09, igsBlend), 0.12, flareBlend);
  const altCorrMin = lerp(lerp(lerp(-6.0, -5.5, pfBlend), -4.0, igsBlend), -2.5, flareBlend);
  const altCorrMax = lerp(lerp(lerp(6.5, 9.5, pfBlend), 7.0, igsBlend), 4.5, flareBlend);
  const altCorrectionDeg = clamp(altErrM * altErrGain, altCorrMin, altCorrMax);

  const maxGammaDeg = lerp(lerp(lerp(-11, 1.5, pfBlend), 0.5, igsBlend), -0.2, flareBlend);
  const targetGammaDeg = clamp(nom.targetGammaDeg - altCorrectionDeg, -26, maxGammaDeg);

  // Convert desired inertial flight path angle to air-mass flight path angle (compensates headwind/tailwind)
  const vGndHoriz = Math.max(10, state.groundSpeedMs);
  const vAirGammaHoriz = Math.max(10, Math.hypot(state.vx - state.windXMs, state.vz - state.windZMs));
  const targetVy = vGndHoriz * Math.tan(targetGammaDeg * DEG_TO_RAD);
  const targetAirGammaDeg = Math.atan2(targetVy, vAirGammaHoriz) * RAD_TO_DEG;

  // Invert exact Orbiter double-delta lift curve (with bank load factor, ground effect, continuous curvature feedforward, and gamma pull)
  const nomBehind = nominalAltitudeForTrackDist(trackDistM + 10);
  const nomAhead = nominalAltitudeForTrackDist(trackDistM - 10);
  const dGammaRad = (nomAhead.targetGammaDeg - nomBehind.targetGammaDeg) * DEG_TO_RAD;
  const curveG = clamp((vGndHoriz * vGndHoriz * (dGammaRad / 20)) / GRAVITY, -0.2, 0.75);
  const groundEffect = computeGroundEffect(altAGL);
  const easMs = Math.max(30, state.keas * KT_TO_MS);
  const qBar = 0.5 * RHO_0 * easMs * easMs;
  const targetRollRad = targetRollDeg * DEG_TO_RAD;
  const cosBank = Math.max(0.35, Math.cos(targetRollRad));
  const gammaErrDeg = targetGammaDeg - state.flightPathAngleDeg;
  const gammaPullG = clamp(gammaErrDeg * 0.08, -0.4, 0.65);
  const targetG = clamp((Math.cos(targetAirGammaDeg * DEG_TO_RAD) + curveG + gammaPullG) / cosBank, 0.55, 2.2);
  const reqCl = (targetG * MASS_KG * GRAVITY) / (qBar * WING_AREA_M2);
  const mach = state.tasMs / speedOfSoundAtAltitude(site.elevationM + Math.max(0, state.y));
  const targetAoA = clamp(solveAoAForLift(reqCl, groundEffect, mach), 0.5, 20);

  state.guidancePitchCmdDeg = clamp(targetAirGammaDeg + targetAoA, -20, 18);
  state.guidanceRollCmdDeg = targetRollDeg;
  state.guidanceCrossTrackDeg = clamp(
    lerp(finalCrossTrackDeg, hacCrossTrackDeg, hacBlend),
    -15,
    15
  );
  state.guidanceGlideslopeDeg = gsErrorDeg;
  state.crossTrackErrorM = crossTrackErrM;
  state.distanceToThresholdM = state.z;

  // Determine active flight phase & HUD guidance prompt
  if (state.crashed) {
    state.phase = 'CRASHED';
    state.calloutText = 'IMPACT';
  } else if (state.mainGearOnGround && state.groundSpeedKt < 2.0) {
    state.phase = 'STOPPED';
    state.calloutText = 'WHEEL STOP';
  } else if (state.mainGearOnGround && !state.noseGearOnGround) {
    state.phase = 'DEROTATION';
    state.calloutText = state.chuteDeployedCommand ? 'DEROTATE' : 'CHUTE / DEROT';
  } else if (state.mainGearOnGround) {
    state.phase = 'ROLLOUT';
    if (!state.chuteDeployedCommand && state.groundSpeedKt > 110) {
      state.calloutText = 'DEPLOY CHUTE';
    } else if (state.groundSpeedKt > 40) {
      state.calloutText = 'WHEEL BRAKES';
    } else {
      state.calloutText = 'ROLLOUT';
    }
  } else if (onHacArc) {
    state.phase = 'HAC';
    state.calloutText = 'HAC TURN';
  } else if (state.z <= 0 || state.y <= FINAL_FLARE_ALT_M) {
    state.phase = 'FLARE';
    state.calloutText = state.gearExtension < 0.5 ? 'GEAR DOWN!' : 'FINAL FLARE';
  } else if (nom.phase === 'IGS' || state.y <= 95) {
    state.phase = 'IGS';
    state.calloutText = state.gearExtension < 0.5 ? 'GEAR DOWN!' : 'INNER GS 1.5°';
  } else if (nom.phase === 'PRE_FLARE' || state.y <= PRE_FLARE_ALT_M + 40) {
    state.phase = 'PRE_FLARE';
    state.calloutText = state.gearExtension < 0.5 && state.y < 140 ? 'DEPLOY GEAR' : 'PRE-FLARE';
  } else {
    state.phase = 'OGS';
    state.calloutText = state.keas > 305 ? 'SPD BRK HIGH' : 'OUTER GS 19°';
  }
}

/**
 * Check whether (x, z) is within paved Runway 15 bounds (including slight overrun tolerance for rollout)
 */
export function isWithinRunwaySurface(x: number, z: number, siteId?: SiteId): boolean {
  const site = getLandingSite(siteId);
  return (
    Math.abs(x) <= site.runwayHalfWidthM &&
    z <= 40 &&
    z >= -site.runwayLengthM - 30
  );
}

/**
 * Step Space Shuttle physics forward by dt seconds (fixed small timestep recommended, e.g., <= 0.03s)
 */
export function stepShuttlePhysics(
  state: ShuttleState,
  input: ControlInput,
  weather: WeatherConfig,
  dt: number
): void {
  if (state.crashed || state.phase === 'STOPPED' || !Number.isFinite(dt) || dt <= 0) {
    return;
  }

  const site = getLandingSite(state.siteId);
  state.siteId = site.id;
  state.elevationM = site.elevationM;

  const stepDt = clamp(dt, 0.001, 0.05);
  state.time += stepDt;

  // Update wind vector at current altitude and time
  const wind = computeWindVector(weather, state.y, state.time, site.headingDeg);
  state.windXMs = wind.wx;
  state.windZMs = wind.wz;
  state.windSpeedKt = wind.speedKt;
  state.windDirDeg = wind.dirDeg;

  // Smoothly actuate speedbrake (real Shuttle takes ~4 seconds full travel)
  const sbRate = 0.35;
  const sbTarget = clamp(input.speedbrake, 0, 1);
  if (state.speedbrake < sbTarget) {
    state.speedbrake = Math.min(sbTarget, state.speedbrake + sbRate * stepDt);
  } else {
    state.speedbrake = Math.max(sbTarget, state.speedbrake - sbRate * stepDt);
  }

  // Landing gear deploys fast via pyrotechnic/hydraulic assist (~2.4 seconds; strictly one-way, cannot retract!)
  state.gearDownCommand = latchGearCommand(state.gearDownCommand, input.gearDown);
  if (state.gearDownCommand && state.gearExtension < 1) {
    state.gearExtension = Math.min(1, Math.max(state.gearExtension, state.gearExtension + 0.42 * stepDt));
  }

  // Drag chute deployment (one-shot; auto-jettisons below 55 kt)
  if (input.chuteDeployed && !state.chuteJettisoned && state.y < 15) {
    state.chuteDeployedCommand = true;
  }
  if (state.chuteDeployedCommand && !state.chuteJettisoned) {
    if (state.groundSpeedKt < 55 && state.mainGearOnGround && state.chuteState >= 0.9) {
      state.chuteJettisoned = true;
      state.chuteState = 2; // jettisoned marker
    } else if (state.chuteState < 1) {
      state.chuteState = Math.min(1, state.chuteState + 0.42 * stepDt);
    }
  }

  // Control surface visual deflections
  state.elevonDeflection += (input.pitch - state.elevonDeflection) * Math.min(1, stepDt * 12);
  state.aileronDeflection += (input.roll - state.aileronDeflection) * Math.min(1, stepDt * 12);
  state.rudderDeflection += (input.yaw - state.rudderDeflection) * Math.min(1, stepDt * 10);

  state.runwayCondition = weather.runwayCondition ?? 'dry';
  if (state.mainGearOnGround) {
    stepGroundRollout(state, input, weather, stepDt);
  } else {
    state.hydroplaning = false;
    stepAirborneFlight(state, input, stepDt);
  }

  const altMslM = site.elevationM + Math.max(0, state.y);
  // Derived kinematics
  state.headingDeg = normalizeHeading(site.headingDeg - state.yaw * RAD_TO_DEG);
  state.groundSpeedMs = Math.hypot(state.vx, state.vz);
  state.groundSpeedKt = state.groundSpeedMs * MS_TO_KT;
  state.tasKt = state.tasMs * MS_TO_KT;
  state.altMslFt = (site.elevationM + Math.max(0, state.y - GEAR_HEIGHT_M)) * M_TO_FT;
  state.sinkRateFps = state.vy === 0 ? 0 : -state.vy * M_TO_FT;
  state.mach = state.tasMs / speedOfSoundAtAltitude(altMslM);
  state.onRunway = isWithinRunwaySurface(state.x, state.z, site.id);

  updateGuidance(state);
}

function stepAirborneFlight(state: ShuttleState, input: ControlInput, dt: number): void {
  const site = getLandingSite(state.siteId);
  const altMslM = site.elevationM + Math.max(0, state.y);
  const rho = airDensityAtAltitude(altMslM);

  // Air-relative velocity vector
  const vax = state.vx - state.windXMs;
  const vay = state.vy;
  const vaz = state.vz - state.windZMs;
  const tas = Math.max(25, Math.hypot(vax, vay, vaz));
  state.tasMs = tas;
  state.keas = tasToKeas(tas, altMslM);

  const qBar = 0.5 * rho * tas * tas; // dynamic pressure (Pa)
  const mach = tas / speedOfSoundAtAltitude(altMslM);

  // Shuttle Digital Fly-By-Wire CSS: Rate-Command / Attitude-Hold feel
  const maxPitchRate = 0.28; // ~16 deg/s max crisp flare authority
  const maxRollRate = 0.55; // ~31 deg/s roll rate
  const maxYawRate = 0.22;

  const targetPitchRate = input.pitch * maxPitchRate;
  const targetRollRate = input.roll * maxRollRate;
  const targetYawRate = -input.yaw * maxYawRate;

  // Elevon/aileron effectiveness scales gently with DFCS q-bar schedule, softening below 160 KEAS
  const authority =
    state.keas >= 165
      ? clamp(0.95 + (state.keas - 165) / 600, 0.95, 1.15)
      : clamp(Math.pow(Math.max(40, state.keas) / 165, 1.5), 0.35, 0.95);
  state.pitchRate += (targetPitchRate * authority - state.pitchRate) * Math.min(1, dt * 8.5);
  state.rollRate += (targetRollRate * authority - state.rollRate) * Math.min(1, dt * 9.0);
  state.yawRate += (targetYawRate * authority - state.yawRate) * Math.min(1, dt * 7.0);

  // Gentle natural nose-down stability past deep vortex-burst AoA (> 26 deg)
  const stallNoseDropRate =
    state.aoaDeg > 26 ? -(state.aoaDeg - 26) * 0.018 : state.aoaDeg < -18 ? (-state.aoaDeg - 18) * 0.018 : 0;
  state.pitch = clamp(state.pitch + (state.pitchRate + stallNoseDropRate) * dt, -32 * DEG_TO_RAD, 30 * DEG_TO_RAD);
  state.roll = clamp(state.roll + state.rollRate * dt, -68 * DEG_TO_RAD, 68 * DEG_TO_RAD);

  // Air-mass flight path angle & true 3D body-frame AoA / sideslip
  const vAirHoriz = Math.max(10, Math.hypot(vax, vaz));
  const airGammaRad = Math.atan2(vay, vAirHoriz);
  state.airFlightPathAngleDeg = airGammaRad * RAD_TO_DEG;
  state.flightPathAngleDeg = Math.atan2(state.vy, Math.max(10, Math.hypot(state.vx, state.vz))) * RAD_TO_DEG;

  const { aoaDeg, betaRad, sideslipDeg, axes } = computeAerodynamicAngles(
    vax,
    vay,
    vaz,
    state.pitch,
    state.yaw,
    state.roll
  );
  state.aoaDeg = aoaDeg;
  state.sideslipDeg = sideslipDeg;

  // Double-delta Orbiter lift, drag, side force, and ground effect
  const altAGL = Math.max(0, state.y - GEAR_HEIGHT_M);
  const aero = computeShuttleAero({
    aoaDeg,
    betaRad,
    speedbrake: state.speedbrake,
    gearExtension: state.gearExtension,
    altAGLM: altAGL,
    mach,
  });

  // Magnitudes of Lift, Drag, and Side forces
  const liftN = qBar * WING_AREA_M2 * aero.cl;
  let dragN = qBar * WING_AREA_M2 * aero.cdTotal;
  if (state.chuteState > 0 && state.chuteState <= 1) {
    dragN += qBar * CHUTE_CDA_M2 * state.chuteState;
  }
  const sideForceN = qBar * WING_AREA_M2 * aero.cy;

  // Unit air velocity direction (drag opposes this)
  const ux = vax / tas;
  const uy = vay / tas;
  const uz = vaz / tas;

  // Horizontal right vector perpendicular to air velocity
  const hLen = Math.max(1e-4, Math.hypot(vax, vaz));
  const airRightX = -vaz / hLen;
  const airRightZ = vax / hLen;

  // Aerodynamic lift direction: project Orbiter body dorsal axis perpendicular to air velocity
  const upDotU = axes.up.x * ux + axes.up.y * uy + axes.up.z * uz;
  let lx = axes.up.x - upDotU * ux;
  let ly = axes.up.y - upDotU * uy;
  let lz = axes.up.z - upDotU * uz;
  const lLen = Math.hypot(lx, ly, lz);
  if (lLen > 1e-4) {
    lx /= lLen;
    ly /= lLen;
    lz /= lLen;
  } else {
    lx = -uy * (vax / hLen);
    ly = hLen / tas;
    lz = -uy * (vaz / hLen);
  }

  // Aerodynamic side-force direction: project body right axis perpendicular to air velocity
  const rDotU = axes.right.x * ux + axes.right.y * uy + axes.right.z * uz;
  let yx = axes.right.x - rDotU * ux;
  let yy = axes.right.y - rDotU * uy;
  let yz = axes.right.z - rDotU * uz;
  const yLen = Math.hypot(yx, yy, yz);
  if (yLen > 1e-4) {
    yx /= yLen;
    yy /= yLen;
    yz /= yLen;
  } else {
    yx = airRightX;
    yy = 0;
    yz = airRightZ;
  }

  // Total acceleration in world frame
  const ax = (liftN * lx - dragN * ux + sideForceN * yx) / MASS_KG;
  const ay = (liftN * ly - dragN * uy + sideForceN * yy) / MASS_KG - GRAVITY;
  const az = (liftN * lz - dragN * uz + sideForceN * yz) / MASS_KG;

  // Pilot-felt normal load factor along body up axis (includes lift + aerodynamic normal forces)
  const normalAeroN =
    (liftN * lx - dragN * ux + sideForceN * yx) * axes.up.x +
    (liftN * ly - dragN * uy + sideForceN * yy) * axes.up.y +
    (liftN * lz - dragN * uz + sideForceN * yz) * axes.up.z;
  state.gLoad = clamp(normalAeroN / (MASS_KG * GRAVITY), -1.0, 3.2);

  state.vx += ax * dt;
  state.vy += ay * dt;
  state.vz += az * dt;

  // Lift-coupled coordinated bank-to-turn yaw rate (zero lift = zero phantom bank turn)
  const aLatLift = (liftN * (lx * airRightX + lz * airRightZ)) / MASS_KG;
  const bankTurnRate = clamp(-(aLatLift / vAirHoriz), -0.45, 0.45);
  // DFCS weathercocking & yaw damping gently aligns nose into relative wind
  const weathercockRate = -betaRad * 0.24 * Math.max(0.4, authority);
  state.yaw += (bankTurnRate + state.yawRate + weathercockRate) * dt;

  // Integrate position
  state.x += state.vx * dt;
  state.y += state.vy * dt;
  state.z += state.vz * dt;

  // Check ground contact (main landing gear height)
  if (state.y <= GEAR_HEIGHT_M) {
    state.y = GEAR_HEIGHT_M;
    const sinkFps = Math.max(0, -state.vy * M_TO_FT);
    const bankAbsDeg = Math.abs(state.roll * RAD_TO_DEG);
    const onRunway = isWithinRunwaySurface(state.x, state.z, site.id);
    const gearReady = state.gearExtension >= MIN_GEAR_EXTENSION_FOR_LANDING;
    const hdgDeg = normalizeHeading(site.headingDeg - state.yaw * RAD_TO_DEG);
    const headingErrDeg = shortestAngleDiffDeg(site.headingDeg, hdgDeg);
    const groundSpdKt = Math.hypot(state.vx, state.vz) * MS_TO_KT;

    let crashReason: string | undefined;
    if (!gearReady) {
      crashReason = 'Belly landing — landing gear was not deployed.';
    } else if (sinkFps > CRASH_SINK_FPS) {
      crashReason = `Excessive vertical velocity (${sinkFps.toFixed(1)} ft/s). Structural limit exceeded.`;
    } else if (bankAbsDeg > MAX_SAFE_BANK_DEG + 4) {
      crashReason = `Severe wingstrike at touchdown (${bankAbsDeg.toFixed(1)}° bank angle).`;
    } else if (!onRunway && state.z > 60) {
      crashReason = `Landed short of ${site.runwayName} (${Math.round(state.z * M_TO_FT)} ft before threshold).`;
    } else if (!onRunway && state.z < -site.runwayLengthM - site.overrunM) {
      crashReason = `Landed beyond ${site.runwayName} overrun (${Math.round((-state.z - site.runwayLengthM) * M_TO_FT)} ft past runway end).`;
    } else if (!onRunway && Math.abs(state.x) > site.runwayHalfWidthM + site.touchdownLateralGraceM) {
      crashReason = `Landed off runway surface (${Math.round(Math.abs(state.x) * M_TO_FT)} ft off centerline).`;
    }

    state.touchdown = {
      time: state.time,
      distancePastThresholdFt: -state.z * M_TO_FT,
      centerlineOffsetFt: state.x * M_TO_FT,
      verticalSpeedFps: sinkFps,
      horizontalSpeedKeas: state.keas,
      groundSpeedKt: groundSpdKt,
      bankAngleDeg: state.roll * RAD_TO_DEG,
      headingDeg: hdgDeg,
      headingErrorDeg: headingErrDeg,
      pitchDeg: state.pitch * RAD_TO_DEG,
      onRunway,
      gearWasDown: gearReady,
      x: state.x,
      z: state.z,
      siteId: site.id,
      crashReason,
    };

    state.mainGearOnGround = true;
    state.vy = 0;
    state.roll = crashReason ? state.roll : state.roll * 0.2;
    state.rollRate = 0;

    if (crashReason) {
      state.crashed = true;
      state.crashReason = crashReason;
      state.phase = 'CRASHED';
    } else {
      state.phase = state.pitch > 0.03 ? 'DEROTATION' : 'ROLLOUT';
      if (state.pitch <= 0.03) {
        state.noseGearOnGround = true;
      }
    }
  }
}

function stepGroundRollout(
  state: ShuttleState,
  input: ControlInput,
  weather: WeatherConfig,
  dt: number
): void {
  const site = getLandingSite(state.siteId);
  const rho = airDensityAtAltitude(site.elevationM);
  state.y = GEAR_HEIGHT_M;
  state.vy = 0;

  // Roll levels rapidly on main landing gear
  state.roll += (0 - state.roll) * Math.min(1, dt * 8);
  state.rollRate = 0;

  const vax = state.vx - state.windXMs;
  const vaz = state.vz - state.windZMs;
  const tas = Math.hypot(vax, vaz);
  state.tasMs = tas;
  state.keas = tasToKeas(tas, site.elevationM);

  const qBar = 0.5 * rho * tas * tas;
  const mach = tas / speedOfSoundAtAltitude(site.elevationM);
  const gs = Math.hypot(state.vx, state.vz);

  // Update true aerodynamic angles during rollout (no longer frozen at touchdown values)
  const gndAngles = computeAerodynamicAngles(vax, 0, vaz, state.pitch, state.yaw, state.roll);
  state.aoaDeg = gndAngles.aoaDeg;
  state.sideslipDeg = gndAngles.sideslipDeg;
  state.airFlightPathAngleDeg = 0;
  state.flightPathAngleDeg = 0;

  // Aerodynamic pitch & nose derotation (CG ahead of main gear + braking pitch-down torque)
  const brakeNorm = clamp(input.brakes, 0, 1);
  if (!state.noseGearOnGround) {
    // Elevon pitch-hold authority scales with dynamic pressure (qBar)
    const aeroHold = clamp(Math.pow(state.keas / 170, 1.5), 0.12, 1.0);
    const brakePitchDown = brakeNorm * 0.045;
    const pitchCmd = input.pitch * 0.16 * aeroHold - 0.062 - brakePitchDown;
    state.pitchRate += (pitchCmd - state.pitchRate) * Math.min(1, dt * 5);
    state.pitch = clamp(state.pitch + state.pitchRate * dt, 0, 16 * DEG_TO_RAD);
    if (state.pitch <= 0.005 || state.keas < 125) {
      state.pitch = 0;
      state.pitchRate = 0;
      state.noseGearOnGround = true;
      state.phase = 'ROLLOUT';
    }
  } else {
    state.pitch = 0;
    state.pitchRate = 0;
  }

  // Forward unit vector along Shuttle nose
  const fwdX = -Math.sin(state.yaw);
  const fwdZ = -Math.cos(state.yaw);
  const rightX = Math.cos(state.yaw);
  const rightZ = -Math.sin(state.yaw);

  // Forward ground speed and lateral tire velocity
  let vFwd = state.vx * fwdX + state.vz * fwdZ;
  let vLat = state.vx * rightX + state.vz * rightZ;

  // Steering: rudder + subtle crosswind weathercocking torque (vertical tail & chute)
  const steerAuthority = state.noseGearOnGround
    ? clamp(0.18 + (1 - Math.min(1, gs / 75)) * 0.45, 0.18, 0.6)
    : 0.14;
  const weathercockBoost = state.chuteState > 0 && state.chuteState <= 1 ? 0.06 : 0.03;
  const gndWeathercock = -gndAngles.betaRad * weathercockBoost * Math.min(1, qBar / 3500);
  if (gs > 1) {
    state.yaw -= (input.yaw * steerAuthority * Math.min(1, gs / 15) - gndWeathercock) * dt;
  }

  // Unified aerodynamic drag & residual wing lift (with full ground effect — zero touchdown discontinuity)
  const aero = computeShuttleAero({
    aoaDeg: Math.max(0, state.pitch * RAD_TO_DEG),
    betaRad: gndAngles.betaRad,
    speedbrake: state.speedbrake,
    gearExtension: state.gearExtension,
    altAGLM: 0,
    mach,
  });
  let dragN = qBar * WING_AREA_M2 * aero.cdTotal;
  if (state.chuteState > 0 && state.chuteState <= 1) {
    dragN += qBar * CHUTE_CDA_M2 * state.chuteState;
  }

  const onPavement =
    isWithinRunwaySurface(state.x, state.z, site.id) ||
    (Math.abs(state.x) <= site.runwayHalfWidthM + 10 &&
      state.z <= 120 &&
      state.z >= -site.runwayLengthM - site.overrunM);
  const friction = computeRunwayFriction(
    weather.runwayCondition ?? 'dry',
    gs * MS_TO_KT,
    onPavement,
    site.surfaceKind
  );
  state.hydroplaning = friction.isHydroplaning;
  const rollingMu = friction.rollingMu;
  // Carbon-carbon anti-skid brakes modulate gently prior to nose-gear touchdown and lose effectiveness on wet/standing concrete
  const brakeAuthority = state.noseGearOnGround ? 1.0 : 0.35;
  const brakeMu = friction.brakeMuMax * brakeNorm * brakeAuthority;

  // Weight on wheels reduces at high speed due to residual wing lift in ground effect
  const liftN = Math.max(0, qBar * WING_AREA_M2 * aero.cl);
  const normalForceN = Math.max(MASS_KG * GRAVITY * 0.15, MASS_KG * GRAVITY - liftN);
  state.gLoad = 1.0;

  // Headwind component assists aero drag along rollout axis
  const airFwd = vax * fwdX + vaz * fwdZ;
  const dragSign = airFwd >= 0 ? 1 : -1;
  const totalDecelMs2 = (dragN * dragSign + normalForceN * (rollingMu + brakeMu)) / MASS_KG;

  if (vFwd > 0) {
    vFwd = Math.max(0, vFwd - totalDecelMs2 * dt);
  } else {
    vFwd = 0;
  }

  // Lateral tire friction counters crosswind side force on vertical tail (reduced on wet/hydroplaning pavement)
  const latWindForceN = qBar * WING_AREA_M2 * aero.cy;
  vLat += (latWindForceN / MASS_KG) * dt;
  vLat *= Math.exp(-8.5 * friction.latGripScale * dt);

  state.vx = fwdX * vFwd + rightX * vLat;
  state.vz = fwdZ * vFwd + rightZ * vLat;

  state.x += state.vx * dt;
  state.z += state.vz * dt;

  // Check runway overrun / excursion
  if (state.z < -site.runwayLengthM - site.overrunM) {
    state.crashed = true;
    state.crashReason = `Runway overrun — failed to stop within ${site.fullLabel}.`;
    state.phase = 'CRASHED';
    if (state.touchdown) {
      state.touchdown.crashReason = state.crashReason;
    }
    return;
  }

  if (Math.abs(state.x) > site.runwayHalfWidthM + site.rolloutExcursionMarginM) {
    state.crashed = true;
    state.crashReason = `Runway lateral excursion — departed ${site.surfaceLabel.toLowerCase()} surface.`;
    state.phase = 'CRASHED';
    if (state.touchdown) {
      state.touchdown.crashReason = state.crashReason;
    }
    return;
  }

  // Wheel stop!
  if (vFwd < 1.3) {
    state.vx = 0;
    state.vz = 0;
    state.phase = 'STOPPED';
  }
}

export function snapshotReplayFrame(state: ShuttleState): ReplayFrame {
  return {
    t: state.time,
    x: state.x,
    y: state.y,
    z: state.z,
    pitch: state.pitch,
    yaw: state.yaw,
    roll: state.roll,
    keas: state.keas,
    tasKt: state.tasKt ?? state.tasMs * MS_TO_KT,
    altFt: Math.max(0, (state.y - GEAR_HEIGHT_M) * M_TO_FT),
    altMslFt: state.altMslFt ?? ((state.elevationM ?? 0) + Math.max(0, state.y - GEAR_HEIGHT_M)) * M_TO_FT,
    siteId: state.siteId,
    sinkRateFps: state.sinkRateFps,
    headingDeg: state.headingDeg,
    gLoad: state.gLoad,
    speedbrake: state.speedbrake,
    gearExtension: state.gearExtension,
    chuteState: state.chuteState,
    elevonDeflection: state.elevonDeflection,
    aileronDeflection: state.aileronDeflection,
    rudderDeflection: state.rudderDeflection,
    phase: state.phase,
    distanceToThresholdFt: state.distanceToThresholdM * M_TO_FT,
    crossTrackErrorFt: state.crossTrackErrorM * M_TO_FT,
    guidanceRollCmdDeg: state.guidanceRollCmdDeg,
    guidancePitchCmdDeg: state.guidancePitchCmdDeg,
    guidanceCrossTrackDeg: state.guidanceCrossTrackDeg,
    guidanceGlideslopeDeg: state.guidanceGlideslopeDeg,
    flightPathAngleDeg: state.flightPathAngleDeg,
    aoaDeg: state.aoaDeg,
    sideslipDeg: state.sideslipDeg,
    windSpeedKt: state.windSpeedKt,
    windDirDeg: state.windDirDeg,
    groundSpeedKt: state.groundSpeedKt,
    mainGearOnGround: state.mainGearOnGround,
    noseGearOnGround: state.noseGearOnGround,
    calloutText: state.calloutText,
  };
}

/**
 * Sample precomputed HAC centerline points for 3D visualization & guidance ribbon
 */
export function buildApproachPathPoints(): Array<{ x: number; y: number; z: number; phase: string }> {
  const pts: Array<{ x: number; y: number; z: number; phase: string }> = [];

  // HAC arc from entry angle down to 0
  const hacSteps = 32;
  for (let i = 0; i <= hacSteps; i++) {
    const a = HAC_ENTRY_ANGLE_RAD * (1 - i / hacSteps);
    const x = HAC_CENTER_X - HAC_RADIUS_M * Math.cos(a);
    const z = HAC_CENTER_Z + HAC_RADIUS_M * Math.sin(a);
    const totalTrackM = HAC_CENTER_Z + HAC_RADIUS_M * a;
    const y = Math.min(4350, (totalTrackM - OGS_AIMPOINT_Z) * Math.tan(OUTER_GLIDESLOPE_DEG * DEG_TO_RAD));
    pts.push({ x, y, z, phase: 'HAC' });
  }

  // Final approach from z = HAC_CENTER_Z down to TARGET_TOUCHDOWN_Z
  const finalSteps = 36;
  for (let i = 1; i <= finalSteps; i++) {
    const t = i / finalSteps;
    const z = HAC_CENTER_Z * (1 - t) + TARGET_TOUCHDOWN_Z * t;
    const nom = nominalAltitudeForTrackDist(z);
    pts.push({ x: 0, y: nom.altM, z, phase: nom.phase });
  }

  return pts;
}
