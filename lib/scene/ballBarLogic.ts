import {
  DEG_TO_RAD,
  INNER_GLIDESLOPE_DEG,
  RAD_TO_DEG,
  TARGET_TOUCHDOWN_Z,
} from '../shuttlePhysics';

/**
 * Physical world coordinates of KSC Runway 15's historic Shuttle Ball-Bar visual aid.
 *
 * Located along the pilot's LEFT side (-X when approaching Runway 15 along -Z),
 * cleanly outside the left PAPI bank (x = -72..-105 at z = -550) and well inside
 * the mowed Bahia shoulder before the west drainage canal (bank starts at x ≈ -179).
 *
 * Real KSC SLF Ball-Bar geometry:
 * - Aft Red Horizontal Bar: 24 red lamps in 6 horizontal clusters of 4 at the touchdown zone.
 * - Forward Elevated White Ball: 3 bright white lamps mounted ~500 ft (150 m) closer to the
 *   threshold at a higher elevation so the Ball-to-Bar sightline defines the 1.5° IGS angle.
 *
 * Reading rule (identical to NASA SLF):
 * - White Ball centered ON Red Bar   -> ON 1.5° inner glideslope
 * - White Ball BELOW Red Bar         -> HIGH (above 1.5° slope, including steep 19° OGS)
 * - White Ball ABOVE Red Bar         -> LOW (below 1.5° slope)
 */
export const BALL_BAR_BAR_Z = TARGET_TOUCHDOWN_Z; // -610 m (2,000 ft past threshold)
export const BALL_BAR_BALL_Z = -460; // 150 m (~492 ft) closer to threshold than the red bar
export const BALL_BAR_SLOPE_DEG = INNER_GLIDESLOPE_DEG; // 1.5° IGS reference

/** Pilot eye height at nominal touchdown aimpoint (matches cockpit camera +2.35 m offset). */
export const BALL_BAR_BAR_Y = 2.35;
export const BALL_BAR_BALL_Y =
  BALL_BAR_BAR_Y +
  (BALL_BAR_BALL_Z - BALL_BAR_BAR_Z) * Math.tan(BALL_BAR_SLOPE_DEG * DEG_TO_RAD);

/** Left-shoulder lateral layout (clear of PAPI outer box at x = -107.5 and canal at x = -179). */
export const BALL_BAR_BAR_CENTER_X = -137;
export const BALL_BAR_STANCHION_COUNT = 6;
export const BALL_BAR_STANCHION_SPACING_M = 8.0;
export const BALL_BAR_LAMPS_PER_STANCHION = 4;
export const BALL_BAR_LAMP_SPACING_M = 1.25;

/** Perspective-compensated white ball X so it projects over the red bar from final approach. */
export const BALL_BAR_BALL_X = -127;
export const BALL_BAR_BALL_LAMP_COUNT = 3;
export const BALL_BAR_BALL_LAMP_SPACING_M = 2.0;

/** Horizontal beam spread matching directional runway optical aids (facing +Z approach). */
const BEAM_FULL_HALF_ANGLE_DEG = 34;
const BEAM_CUTOFF_HALF_ANGLE_DEG = 58;

/** Angular deadband around exact alignment for discrete ON / HIGH / LOW status readout. */
export const BALL_BAR_ON_SLOPE_TOLERANCE_DEG = 0.025;

export const BALL_BAR_RED_RGB = { r: 1.0, g: 0.12, b: 0.1 } as const;
export const BALL_BAR_WHITE_RGB = { r: 1.0, g: 0.99, b: 0.95 } as const;
export const BALL_BAR_OFF_RGB = { r: 0.08, g: 0.09, b: 0.11 } as const;

export type BallBarStatus = 'ON' | 'HIGH' | 'LOW' | 'OFF';

export interface BallBarRgb {
  r: number;
  g: number;
  b: number;
}

export interface BallBarLampPosition {
  x: number;
  y: number;
  z: number;
  stanchionIdx: number;
}

export interface BallBarLayout {
  stanchionXs: number[];
  barMinX: number;
  barMaxX: number;
  barLamps: BallBarLampPosition[];
  ballLamps: Array<{ x: number; y: number; z: number }>;
}

export interface BallBarState {
  status: BallBarStatus;
  barBeamVisibility: number;
  ballBeamVisibility: number;
  barElevationDeg: number;
  ballElevationDeg: number;
  /**
   * elevBall - elevBar (degrees):
   *   < 0 -> white ball appears BELOW red bar (aircraft is HIGH)
   *   > 0 -> white ball appears ABOVE red bar (aircraft is LOW)
   *   ≈ 0 -> white ball superimposed ON red bar (aircraft is ON 1.5° IGS)
   */
  deltaDeg: number;
  /** Horizontal X coordinate where the viewer-to-ball ray intersects z = BALL_BAR_BAR_Z. */
  projectedBallXOnBarPlane: number;
  redBulbRgb: BallBarRgb;
  redGlowRgb: BallBarRgb;
  whiteBulbRgb: BallBarRgb;
  whiteGlowRgb: BallBarRgb;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function computeForwardBeamVisibility(viewerX: number, viewerZ: number, refX: number, refZ: number): number {
  const dz = viewerZ - refZ;
  if (dz <= 0.5) return 0;
  const azDeg = Math.abs(Math.atan2(viewerX - refX, dz) * RAD_TO_DEG);
  if (azDeg <= BEAM_FULL_HALF_ANGLE_DEG) return 1;
  if (azDeg >= BEAM_CUTOFF_HALF_ANGLE_DEG) return 0;
  return 1 - smoothstep(BEAM_FULL_HALF_ANGLE_DEG, BEAM_CUTOFF_HALF_ANGLE_DEG, azDeg);
}

/**
 * Computes exact deterministic world coordinates for all 6 red bar stanchions
 * (24 red lamps) and the elevated 3-lamp white ball cluster.
 */
export function getBallBarLampLayout(): BallBarLayout {
  const stanchionXs: number[] = [];
  const barLamps: BallBarLampPosition[] = [];
  const halfStanchions = (BALL_BAR_STANCHION_COUNT - 1) / 2;
  const halfLamps = (BALL_BAR_LAMPS_PER_STANCHION - 1) / 2;

  for (let s = 0; s < BALL_BAR_STANCHION_COUNT; s++) {
    const sx = BALL_BAR_BAR_CENTER_X + (s - halfStanchions) * BALL_BAR_STANCHION_SPACING_M;
    stanchionXs.push(sx);
    for (let l = 0; l < BALL_BAR_LAMPS_PER_STANCHION; l++) {
      barLamps.push({
        x: sx + (l - halfLamps) * BALL_BAR_LAMP_SPACING_M,
        y: BALL_BAR_BAR_Y,
        z: BALL_BAR_BAR_Z,
        stanchionIdx: s,
      });
    }
  }

  const ballLamps: Array<{ x: number; y: number; z: number }> = [];
  const halfBall = (BALL_BAR_BALL_LAMP_COUNT - 1) / 2;
  for (let i = 0; i < BALL_BAR_BALL_LAMP_COUNT; i++) {
    ballLamps.push({
      x: BALL_BAR_BALL_X + (i - halfBall) * BALL_BAR_BALL_LAMP_SPACING_M,
      y: BALL_BAR_BALL_Y,
      z: BALL_BAR_BALL_Z,
    });
  }

  return {
    stanchionXs,
    barMinX: Math.min(...barLamps.map((l) => l.x)),
    barMaxX: Math.max(...barLamps.map((l) => l.x)),
    barLamps,
    ballLamps,
  };
}

/**
 * Computes optical Ball-Bar alignment and directional visibility for a viewer at (x, y, z).
 */
export function computeBallBarState(viewerX: number, viewerY: number, viewerZ: number): BallBarState {
  const barDz = viewerZ - BALL_BAR_BAR_Z;
  const ballDz = viewerZ - BALL_BAR_BALL_Z;

  const barBeamVisibility = computeForwardBeamVisibility(viewerX, viewerZ, BALL_BAR_BAR_CENTER_X, BALL_BAR_BAR_Z);
  const ballBeamVisibility = computeForwardBeamVisibility(viewerX, viewerZ, BALL_BAR_BALL_X, BALL_BAR_BALL_Z);

  const visible = barBeamVisibility > 0.01 && ballBeamVisibility > 0.01 && ballDz > 0.5 && barDz > 0.5;

  const barElevationDeg = barDz > 0.5 ? Math.atan2(BALL_BAR_BAR_Y - viewerY, barDz) * RAD_TO_DEG : 0;
  const ballElevationDeg = ballDz > 0.5 ? Math.atan2(BALL_BAR_BALL_Y - viewerY, ballDz) * RAD_TO_DEG : 0;
  const deltaDeg = visible ? ballElevationDeg - barElevationDeg : 0;

  const projectedBallXOnBarPlane =
    ballDz > 0.5
      ? viewerX + ((BALL_BAR_BALL_X - viewerX) * barDz) / ballDz
      : BALL_BAR_BALL_X;

  let status: BallBarStatus = 'OFF';
  if (visible) {
    if (Math.abs(deltaDeg) <= BALL_BAR_ON_SLOPE_TOLERANCE_DEG) {
      status = 'ON';
    } else if (deltaDeg < 0) {
      status = 'HIGH'; // White ball appears below red bar
    } else {
      status = 'LOW'; // White ball appears above red bar
    }
  }

  return {
    status,
    barBeamVisibility,
    ballBeamVisibility,
    barElevationDeg,
    ballElevationDeg,
    deltaDeg,
    projectedBallXOnBarPlane,
    redBulbRgb: {
      r: BALL_BAR_OFF_RGB.r + (BALL_BAR_RED_RGB.r - BALL_BAR_OFF_RGB.r) * barBeamVisibility,
      g: BALL_BAR_OFF_RGB.g + (BALL_BAR_RED_RGB.g - BALL_BAR_OFF_RGB.g) * barBeamVisibility,
      b: BALL_BAR_OFF_RGB.b + (BALL_BAR_RED_RGB.b - BALL_BAR_OFF_RGB.b) * barBeamVisibility,
    },
    redGlowRgb: {
      r: BALL_BAR_RED_RGB.r * barBeamVisibility,
      g: BALL_BAR_RED_RGB.g * barBeamVisibility,
      b: BALL_BAR_RED_RGB.b * barBeamVisibility,
    },
    whiteBulbRgb: {
      r: BALL_BAR_OFF_RGB.r + (BALL_BAR_WHITE_RGB.r - BALL_BAR_OFF_RGB.r) * ballBeamVisibility,
      g: BALL_BAR_OFF_RGB.g + (BALL_BAR_WHITE_RGB.g - BALL_BAR_OFF_RGB.g) * ballBeamVisibility,
      b: BALL_BAR_OFF_RGB.b + (BALL_BAR_WHITE_RGB.b - BALL_BAR_OFF_RGB.b) * ballBeamVisibility,
    },
    whiteGlowRgb: {
      r: BALL_BAR_WHITE_RGB.r * ballBeamVisibility,
      g: BALL_BAR_WHITE_RGB.g * ballBeamVisibility,
      b: BALL_BAR_WHITE_RGB.b * ballBeamVisibility,
    },
  };
}
