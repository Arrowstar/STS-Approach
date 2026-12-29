import type { RunwayConditionId, RunwaySurfaceKind } from './types';

export interface RunwayConditionMeta {
  id: RunwayConditionId;
  label: string;
  shortLabel: string;
  hudTag: string;
  description: string;
}

export const RUNWAY_CONDITIONS: ReadonlyArray<RunwayConditionMeta> = [
  {
    id: 'dry',
    label: 'Dry',
    shortLabel: 'Dry',
    hudTag: '',
    description: 'Nominal grooved concrete · Full anti-skid braking',
  },
  {
    id: 'damp',
    label: 'Damp',
    shortLabel: 'Damp',
    hudTag: 'RWY DAMP',
    description: 'Light moisture film · Slight braking reduction',
  },
  {
    id: 'wet',
    label: 'Wet',
    shortLabel: 'Wet',
    hudTag: 'RWY WET',
    description: 'Slick wet concrete · Extended rollout & spray',
  },
  {
    id: 'standing',
    label: 'Standing',
    shortLabel: 'Puddles',
    hudTag: 'RWY STND',
    description: 'Standing water · Hydroplaning risk above 110 kt',
  },
];

export function getRunwayConditionMeta(id: RunwayConditionId): RunwayConditionMeta {
  return RUNWAY_CONDITIONS.find((c) => c.id === id) ?? RUNWAY_CONDITIONS[0];
}

export interface RunwayFrictionResult {
  rollingMu: number;
  brakeMuMax: number;
  latGripScale: number;
  hydroplaningFactor: number; // 0 (full tire contact) to 1 (severe hydroplaning)
  isHydroplaning: boolean;
  wetness: number; // 0 (dry) to 1 (standing water)
  sprayIntensity: number; // 0..1 visual water spray multiplier
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/**
 * Computes physically grounded runway friction, rolling drag, lateral tire grip,
 * and dynamic hydroplaning factor across grooved concrete, dry clay lakebed,
 * and packed gypsum desert strips.
 */
export function computeRunwayFriction(
  condition: RunwayConditionId,
  groundSpeedKt: number,
  onPavement: boolean,
  surfaceKind: RunwaySurfaceKind = 'concrete'
): RunwayFrictionResult {
  const gs = Math.max(0, groundSpeedKt);

  if (!onPavement) {
    if (surfaceKind === 'lakebed' || surfaceKind === 'gypsum') {
      // Off-centerline desert playa / alkali flat remains relatively firm & flat
      const offWet =
        condition === 'standing' ? 1 : condition === 'wet' ? 0.8 : condition === 'damp' ? 0.42 : 0;
      return {
        rollingMu: (surfaceKind === 'gypsum' ? 0.044 : 0.038) + offWet * 0.055,
        brakeMuMax: Math.max(0.06, (surfaceKind === 'gypsum' ? 0.145 : 0.155) - offWet * 0.06),
        latGripScale: (surfaceKind === 'gypsum' ? 0.82 : 0.86) * (1 - offWet * 0.28),
        hydroplaningFactor: 0,
        isHydroplaning: false,
        wetness: offWet,
        sprayIntensity: offWet * clamp((gs - 18) / 120, 0, 1),
      };
    }
    // Soft coastal grass / compacted sandy shoulder absorbs heavy rolling drag
    const offPavementWet =
      condition === 'standing' ? 1 : condition === 'wet' ? 0.8 : condition === 'damp' ? 0.42 : 0;
    return {
      rollingMu: 0.18 + offPavementWet * 0.04,
      brakeMuMax: 0.2 - offPavementWet * 0.04,
      latGripScale: 1 - offPavementWet * 0.18,
      hydroplaningFactor: 0,
      isHydroplaning: false,
      wetness: offPavementWet,
      sprayIntensity: 0,
    };
  }

  let baseRolling = 0.02;
  let baseBrake = 0.21;
  let latGrip = 1.0;
  let wetness = 0.0;
  let hydroStartKt = 999;
  let hydroFullKt = 999;
  let hydroBrakeFloor = 0.21;

  if (surfaceKind === 'lakebed') {
    // Hard-packed Rogers Dry Lake clay: slightly lower braking & cornering grip than grooved concrete
    baseRolling = 0.024;
    baseBrake = 0.165;
    latGrip = 0.88;
    hydroBrakeFloor = 0.165;
  } else if (surfaceKind === 'gypsum') {
    // Packed White Sands gypsum strip: slightly softer rolling resistance & looser dust film
    baseRolling = 0.027;
    baseBrake = 0.155;
    latGrip = 0.84;
    hydroBrakeFloor = 0.155;
  }

  const gripScale = surfaceKind === 'concrete' ? 1.0 : surfaceKind === 'lakebed' ? 0.82 : 0.78;

  switch (condition) {
    case 'damp':
      baseRolling = Math.max(baseRolling + 0.002, 0.021);
      baseBrake = 0.175 * gripScale;
      latGrip = 0.91 * (surfaceKind === 'concrete' ? 1.0 : 0.9);
      wetness = 0.42;
      hydroStartKt = surfaceKind === 'concrete' ? 165 : 145;
      hydroFullKt = surfaceKind === 'concrete' ? 240 : 215;
      hydroBrakeFloor = 0.125 * gripScale;
      break;
    case 'wet':
      baseRolling = Math.max(baseRolling + 0.006, 0.024);
      baseBrake = 0.13 * gripScale;
      latGrip = 0.78 * (surfaceKind === 'concrete' ? 1.0 : 0.86);
      wetness = 0.8;
      hydroStartKt = surfaceKind === 'concrete' ? 132 : 112;
      hydroFullKt = surfaceKind === 'concrete' ? 205 : 185;
      hydroBrakeFloor = 0.068 * gripScale;
      break;
    case 'standing':
      baseRolling = Math.max(baseRolling + 0.015, 0.032);
      baseBrake = 0.09 * gripScale;
      latGrip = 0.62 * (surfaceKind === 'concrete' ? 1.0 : 0.82);
      wetness = 1.0;
      hydroStartKt = surfaceKind === 'concrete' ? 105 : 92;
      hydroFullKt = surfaceKind === 'concrete' ? 172 : 158;
      hydroBrakeFloor = 0.042 * gripScale;
      break;
    case 'dry':
    default:
      break;
  }

  let hydroplaningFactor = 0;
  if (gs > hydroStartKt) {
    const raw = (gs - hydroStartKt) / Math.max(1, hydroFullKt - hydroStartKt);
    const t = clamp(raw, 0, 1);
    // Smoothstep ramp mirrors water-wedge lift developing beneath spinning tires
    hydroplaningFactor = t * t * (3 - 2 * t);
  }

  const brakeMuMax = baseBrake + (hydroBrakeFloor - baseBrake) * hydroplaningFactor;
  // Displacing standing water creates extra hydrodynamic tire drag at high speed
  const waterDragBonus = wetness * wetness * 0.008 * Math.min(1, gs / 160);
  const rollingMu = baseRolling + waterDragBonus;
  const latGripScale = latGrip * (1 - hydroplaningFactor * 0.34);
  const sprayIntensity = wetness > 0 ? wetness * clamp((gs - 12) / 110, 0, 1) : 0;

  return {
    rollingMu,
    brakeMuMax,
    latGripScale,
    hydroplaningFactor,
    isHydroplaning: hydroplaningFactor >= 0.25 && gs > 95,
    wetness,
    sprayIntensity,
  };
}

export interface PrecipitationState {
  intensity: number; // 0..1 normalized precipitation rate
  streakCountRatio: number; // 0..1 fraction of rain particle buffer active
  fallSpeedMs: number; // downward terminal speed
  opacity: number; // base alpha for rain streaks
  audioLevel: number; // 0..1 cockpit rain patter audio gain
  fogDensityBoost: number; // subtle extra rain-curtain atmospheric haze
}

/**
 * Derives 3D rain particle density, fall velocity, opacity, fog curtain boost,
 * and cockpit audio intensity from precipitation percentage (0..100).
 */
export function computePrecipitationState(precipitationPct: number): PrecipitationState {
  const pct = clamp(Number.isFinite(precipitationPct) ? precipitationPct : 0, 0, 100);
  const intensity = pct / 100;
  if (intensity < 0.01) {
    return {
      intensity: 0,
      streakCountRatio: 0,
      fallSpeedMs: 0,
      opacity: 0,
      audioLevel: 0,
      fogDensityBoost: 0,
    };
  }
  return {
    intensity,
    streakCountRatio: clamp(0.18 + Math.pow(intensity, 0.8) * 0.82, 0, 1),
    fallSpeedMs: 24 + intensity * 18,
    opacity: clamp(0.2 + intensity * 0.42, 0, 0.62),
    audioLevel: clamp(Math.pow(intensity, 0.9) * 0.22, 0, 0.22),
    fogDensityBoost: Math.pow(intensity, 1.35) * 0.00055,
  };
}

export interface RunwayWetVisualParams {
  colorScale: number; // darkens concrete when saturated with water
  roughness: number; // base roughness scalar
  envMapIntensity: number; // reflection sheen from sky/clouds/lights
  reflectionStreakOpacity: number; // elongated light streaks down wet runway
  puddleBlend: number; // 0 (dry uniform) to 1 (strong puddle roughness contrast)
  overrunColorScale: number;
  overrunRoughness: number;
}

/**
 * Computes PBR material targets for Runway 15 & paved overruns so dry concrete
 * transitions smoothly into dark, glossy, reflective wet/standing pavement.
 */
export function computeRunwayWetVisuals(
  condition: RunwayConditionId,
  groundLightIntensity: number,
  precipitationPct = 0
): RunwayWetVisualParams {
  const baseWetness =
    condition === 'standing' ? 1.0 : condition === 'wet' ? 0.8 : condition === 'damp' ? 0.44 : 0.0;
  // Active rain subtly dampens even a "dry" selected surface slightly only if > 20%
  const rainHint = condition === 'dry' ? clamp((precipitationPct - 10) / 250, 0, 0.22) : 0;
  const w = clamp(Math.max(baseWetness, rainHint), 0, 1);
  const gl = clamp(groundLightIntensity, 0, 1);

  return {
    colorScale: 1 - w * 0.34,
    roughness: 0.88 - w * 0.72, // 0.88 dry -> 0.16 standing
    envMapIntensity: 0.18 + w * 1.15,
    reflectionStreakOpacity: w * (0.14 + gl * 0.64),
    puddleBlend: w,
    overrunColorScale: 1 - w * 0.3,
    overrunRoughness: 0.9 - w * 0.62,
  };
}

/**
 * Suggests a realistic default runway condition when user moves the precipitation slider.
 */
export function inferRunwayConditionFromPrecip(precipitationPct: number): RunwayConditionId {
  if (precipitationPct >= 75) return 'wet';
  if (precipitationPct >= 20) return 'damp';
  return 'dry';
}
