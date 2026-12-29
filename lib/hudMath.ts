/**
 * Pure projection helpers for the authentic collimated Space Shuttle HUD.
 * Mirrors the Kaiser Electronics / NASA STS-110+ Orbiter HUD coordinate math.
 */

export interface HudProjectionInput {
  pitchDeg: number; // + nose up
  rollDeg: number; // + right wing down
  flightPathAngleDeg: number; // inertial gamma (+ up)
  guidancePitchCmdDeg: number;
  guidanceRollCmdDeg: number;
  headingDeg: number;
  sideslipDeg?: number;
  pixelsPerDeg: number;
}

export interface HudPoint {
  x: number;
  y: number;
}

/**
 * Rotate a point in HUD pitch/yaw space into screen offsets around boresight (0, 0).
 * Positive roll (right wing down) tilts the horizon line CCW on screen.
 */
export function projectHudOffset(
  deltaPitchDeg: number,
  deltaYawDeg: number,
  rollDeg: number,
  pixelsPerDeg: number
): HudPoint {
  const px = deltaYawDeg * pixelsPerDeg;
  const py = -deltaPitchDeg * pixelsPerDeg; // screen +Y is down
  // Positive roll (right wing down) tilts horizon/sky CCW in SVG (+Y down)
  const r = (-rollDeg * Math.PI) / 180;
  const cosR = Math.cos(r);
  const sinR = Math.sin(r);
  return {
    x: px * cosR - py * sinR,
    y: px * sinR + py * cosR,
  };
}

/**
 * Compute Flight Path Marker (Velocity Vector) position relative to boresight.
 */
export function computeVelocityVectorPos(input: HudProjectionInput): HudPoint {
  const deltaPitch = input.flightPathAngleDeg - input.pitchDeg;
  // sideslipDeg = yaw - airTrackYaw; negative means nose is right of track, so velocity vector is left of boresight
  const deltaYaw = input.sideslipDeg ?? 0;
  return projectHudOffset(deltaPitch, deltaYaw, input.rollDeg, input.pixelsPerDeg);
}

/**
 * Compute Flight Director Guidance Diamond steering cue relative to boresight.
 */
export function computeGuidanceDiamondPos(input: HudProjectionInput): HudPoint {
  const pitchErr = input.guidancePitchCmdDeg - input.pitchDeg;
  const rollErr = (input.guidanceRollCmdDeg - input.rollDeg) * 0.25;
  const clampedX = Math.max(-110, Math.min(110, rollErr * input.pixelsPerDeg));
  const clampedY = Math.max(-90, Math.min(90, -pitchErr * input.pixelsPerDeg));
  return { x: clampedX === 0 ? 0 : clampedX, y: clampedY === 0 ? 0 : clampedY };
}

/**
 * Compute pitch ladder rungs to render inside the HUD combiner glass.
 */
export function buildPitchLadderRungs(
  pitchDeg: number,
  rollDeg: number,
  pixelsPerDeg: number
): Array<{
  deg: number;
  yOffset: number;
  isHorizon: boolean;
  isGlideslopeRef: boolean;
}> {
  const rungs: Array<{
    deg: number;
    yOffset: number;
    isHorizon: boolean;
    isGlideslopeRef: boolean;
  }> = [];

  for (let deg = -35; deg <= 25; deg += 5) {
    const delta = deg - pitchDeg;
    if (Math.abs(delta) > 28) continue;
    rungs.push({
      deg,
      yOffset: -delta * pixelsPerDeg,
      isHorizon: deg === 0,
      isGlideslopeRef: deg === -20,
    });
  }

  // Keep subtle precision mark for exact 19 deg outer glideslope if near view
  if (Math.abs(-19 - pitchDeg) <= 24) {
    rungs.push({
      deg: -19,
      yOffset: -(-19 - pitchDeg) * pixelsPerDeg,
      isHorizon: false,
      isGlideslopeRef: true,
    });
  }

  void rollDeg;
  return rungs;
}
