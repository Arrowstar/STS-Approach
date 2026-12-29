import { INNER_GLIDESLOPE_DEG, RAD_TO_DEG } from '../shuttlePhysics';

/**
 * Physical world coordinates of the dual 4-light KSC Runway 15 PAPI banks.
 * Positioned just ahead of the 1.5° inner glideslope touchdown zone (z = -610).
 */
export const PAPI_Z = -550;
export const PAPI_LIGHT_Y = 2.3;
export const PAPI_BASE_X_M = 72;
export const PAPI_SPACING_X_M = 11;
export const PAPI_UNIT_COUNT = 4;

/**
 * Standard 4-unit PAPI transition angles (degrees), ordered from index 0
 * (innermost, closest to runway) to index 3 (outermost, furthest from runway).
 *
 * Uses FAA 20-arcminute (1/3°) spacing centered on the Shuttle's 1.5° inner glideslope:
 *   - > 2.00°          : 4 white (well above glideslope)
 *   - 1.67° .. 2.00°   : 3 white, 1 red (slightly high)
 *   - 1.33° .. 1.67°   : 2 white, 2 red (on 1.5° glideslope)
 *   - 1.00° .. 1.33°   : 1 white, 3 red (slightly low)
 *   - <= 1.00°         : 4 red (well below glideslope)
 */
const PAPI_STEP_DEG = 1 / 3;
export const PAPI_TRANSITION_ANGLES_DEG: readonly [number, number, number, number] = [
  INNER_GLIDESLOPE_DEG - 1.5 * PAPI_STEP_DEG, // 1.000° (innermost unit, turns white first when high)
  INNER_GLIDESLOPE_DEG - 0.5 * PAPI_STEP_DEG, // 1.333°
  INNER_GLIDESLOPE_DEG + 0.5 * PAPI_STEP_DEG, // 1.667°
  INNER_GLIDESLOPE_DEG + 1.5 * PAPI_STEP_DEG, // 2.000° (outermost unit, stays red longest when high)
];

/** Realistic optical pink-to-white crossover band width (3 arcminutes ≈ 0.05°). */
const TRANSITION_BAND_DEG = 0.05;

/** Directional horizontal beam spread from Runway 15 approach centerline (+Z). */
const BEAM_FULL_HALF_ANGLE_DEG = 32;
const BEAM_CUTOFF_HALF_ANGLE_DEG = 56;

export const PAPI_RED_RGB = { r: 1.0, g: 0.14, b: 0.12 } as const;
export const PAPI_WHITE_RGB = { r: 1.0, g: 0.98, b: 0.94 } as const;
export const PAPI_OFF_LENS_RGB = { r: 0.08, g: 0.09, b: 0.11 } as const;

export interface PapiUnitRgb {
  r: number;
  g: number;
  b: number;
}

export interface PapiBankState {
  elevationDeg: number;
  /** 0 = dark/behind housing, 1 = full forward beam intensity */
  beamVisibility: number;
  /** White fraction per unit [0=red, 1=white], ordered inner (index 0) -> outer (index 3) */
  whiteMix: [number, number, number, number];
  /** Computed linear RGB colors for light spheres, ordered inner (0) -> outer (3) */
  bulbRgb: [PapiUnitRgb, PapiUnitRgb, PapiUnitRgb, PapiUnitRgb];
  /** Computed additive RGB colors for pools & glow halos, ordered inner (0) -> outer (3) */
  glowRgb: [PapiUnitRgb, PapiUnitRgb, PapiUnitRgb, PapiUnitRgb];
  /**
   * Compact left-bank reading looking toward Runway 15 (outermost -> innermost, left to right),
   * e.g. 'RRWW' when on slope, 'WWWW' when high, 'RRRR' when low, or 'OFF' from behind.
   */
  code: string;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Computes the optical PAPI state for a viewer/aircraft at (x, y, z).
 * Runway 15 approaches from +Z toward -Z, so units are visible only when z > PAPI_Z.
 */
export function computePapiState(viewerX: number, viewerY: number, viewerZ: number): PapiBankState {
  const dz = viewerZ - PAPI_Z;
  if (dz <= 0.5) {
    return {
      elevationDeg: 0,
      beamVisibility: 0,
      whiteMix: [0, 0, 0, 0],
      bulbRgb: [PAPI_OFF_LENS_RGB, PAPI_OFF_LENS_RGB, PAPI_OFF_LENS_RGB, PAPI_OFF_LENS_RGB],
      glowRgb: [
        { r: 0, g: 0, b: 0 },
        { r: 0, g: 0, b: 0 },
        { r: 0, g: 0, b: 0 },
        { r: 0, g: 0, b: 0 },
      ],
      code: 'OFF',
    };
  }

  const azDeg = Math.abs(Math.atan2(viewerX, dz) * RAD_TO_DEG);
  const beamVisibility =
    azDeg <= BEAM_FULL_HALF_ANGLE_DEG
      ? 1
      : azDeg >= BEAM_CUTOFF_HALF_ANGLE_DEG
        ? 0
        : 1 - smoothstep(BEAM_FULL_HALF_ANGLE_DEG, BEAM_CUTOFF_HALF_ANGLE_DEG, azDeg);

  const elevationDeg = Math.atan2(viewerY - PAPI_LIGHT_Y, dz) * RAD_TO_DEG;
  const halfBand = TRANSITION_BAND_DEG * 0.5;

  const whiteMix: [number, number, number, number] = [0, 0, 0, 0];
  const bulbRgb: PapiUnitRgb[] = [];
  const glowRgb: PapiUnitRgb[] = [];

  for (let i = 0; i < PAPI_UNIT_COUNT; i++) {
    const threshold = PAPI_TRANSITION_ANGLES_DEG[i];
    const w = smoothstep(threshold - halfBand, threshold + halfBand, elevationDeg);
    whiteMix[i] = w;

    const r = PAPI_RED_RGB.r + (PAPI_WHITE_RGB.r - PAPI_RED_RGB.r) * w;
    const g = PAPI_RED_RGB.g + (PAPI_WHITE_RGB.g - PAPI_RED_RGB.g) * w;
    const b = PAPI_RED_RGB.b + (PAPI_WHITE_RGB.b - PAPI_RED_RGB.b) * w;

    bulbRgb.push({
      r: PAPI_OFF_LENS_RGB.r + (r - PAPI_OFF_LENS_RGB.r) * beamVisibility,
      g: PAPI_OFF_LENS_RGB.g + (g - PAPI_OFF_LENS_RGB.g) * beamVisibility,
      b: PAPI_OFF_LENS_RGB.b + (b - PAPI_OFF_LENS_RGB.b) * beamVisibility,
    });
    glowRgb.push({
      r: r * beamVisibility,
      g: g * beamVisibility,
      b: b * beamVisibility,
    });
  }

  // Left bank reads outer (index 3) to inner (index 0) from left to right when facing Runway 15
  const code =
    beamVisibility <= 0.01
      ? 'OFF'
      : [3, 2, 1, 0].map((idx) => (whiteMix[idx] >= 0.5 ? 'W' : 'R')).join('');

  return {
    elevationDeg,
    beamVisibility,
    whiteMix,
    bulbRgb: bulbRgb as [PapiUnitRgb, PapiUnitRgb, PapiUnitRgb, PapiUnitRgb],
    glowRgb: glowRgb as [PapiUnitRgb, PapiUnitRgb, PapiUnitRgb, PapiUnitRgb],
    code,
  };
}
