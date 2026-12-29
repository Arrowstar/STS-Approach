export type GearStage = 'stowed' | 'doors_opening' | 'extending' | 'locking' | 'locked';

export interface GearPoseParams {
  /** Normalized landing gear extension [0..1] (0 = stowed flush, 1 = locked down) */
  gearExtension: number;
  /** Rudder / nose wheel steering command [-1..1] */
  rudder?: number;
  /** Elapsed simulation time in seconds */
  time?: number;
}

export interface GearPose {
  stage: GearStage;
  /** True once uplock opens — reveals dark interior wheel well behind doors */
  wellVisible: boolean;
  /** True once doors clear slightly — keeps full-scale hardware hidden cleanly when bay is sealed */
  gearVisible: boolean;
  /** Bi-parting hinged belly door angle (rad; 0 = flush closed, ~1.62 = open downward past vertical) */
  doorOpenRad: number;
  /** Nose gear strut swing angle around +X (rad; +1.56 = stowed forward inside bay, 0 = vertical locked) */
  noseStrutAngleRad: number;
  /** Main gear strut swing angle around +X (rad; +1.56 = stowed forward inside bay, 0 = vertical locked) */
  mainStrutAngleRad: number;
  /** Oleo shock-absorber piston extension [0.15 compressed in bay -> 1.0 extended locked] */
  oleoExtension: number;
  /** Folding drag brace unfold progress [0..1] */
  braceUnfold: number;
  /** Articulating torque scissor link fold angle (rad) */
  scissorAngleRad: number;
  /** Nose wheel steering deflection (rad; active only once gear is nearly/fully locked) */
  noseSteerRad: number;
  /** Smoothly ramped nose taxi/landing light intensity [0..1] */
  landingLightFactor: number;
  /** Brief downlock click indicator [0..1] right as leg seats into downlock */
  downlockSettle: number;
}

export const GEAR_STOWED_ANGLE_RAD = 1.56; // ~89.4° folded forward (-Z) inside wheel well
export const GEAR_DOOR_OPEN_RAD = 1.62; // ~92.8° swung outward past vertical to clear dual tires

function clamp01(v: number): number {
  if (v <= 0) return 0;
  if (v >= 1) return 1;
  return v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / Math.max(1e-6, edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function easeInOutCubic(t: number): number {
  const c = clamp01(t);
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
}

function easeOutCubic(t: number): number {
  const c = clamp01(t);
  return 1 - Math.pow(1 - c, 3);
}

/**
 * Pure one-way latch ensuring Space Shuttle landing gear can never be retracted once commanded down.
 */
export function latchGearCommand(currentCommand: boolean, requestedDown: boolean): boolean {
  return Boolean(currentCommand || requestedDown);
}

/**
 * Classifies discrete landing gear deployment stage for HUD, telemetry, and verification.
 */
export function classifyGearStage(gearExtension: number): GearStage {
  if (!Number.isFinite(gearExtension) || gearExtension <= 0.005) return 'stowed';
  if (gearExtension >= 0.995) return 'locked';
  if (gearExtension < 0.24) return 'doors_opening';
  if (gearExtension < 0.78) return 'extending';
  return 'locking';
}

/**
 * Pure deterministic evaluator for sequential Space Shuttle Orbiter landing gear deployment:
 *   1. stowed (0..0.005): belly doors closed flush, dark bay & gear hidden cleanly inside fuselage/wing
 *   2. doors_opening (0.005..0.24): bi-parting hinged belly doors swing cleanly outward to ~93°
 *   3. extending (0.24..0.78): nose & main struts swing aft/down from bay (+1.56 -> 0 rad) with full 1.0x scale
 *   4. locking (0.78..0.995): oleo shock absorber finishes telescoping, drag brace locks, tiny damped downlock bounce
 *   5. locked (>=0.995): exact 0.000 vertical lock so tire bottoms sit flush at -GEAR_HEIGHT_M (-4.20m)
 */
export function evaluateGearPose(params: GearPoseParams): GearPose {
  const g = Number.isFinite(params.gearExtension) ? clamp01(params.gearExtension) : 0;
  const rudder = Number.isFinite(params.rudder) ? Math.max(-1, Math.min(1, params.rudder as number)) : 0;
  const stage = classifyGearStage(g);

  if (stage === 'stowed') {
    return {
      stage: 'stowed',
      wellVisible: false,
      gearVisible: false,
      doorOpenRad: 0,
      noseStrutAngleRad: GEAR_STOWED_ANGLE_RAD,
      mainStrutAngleRad: GEAR_STOWED_ANGLE_RAD,
      oleoExtension: 0.15,
      braceUnfold: 0,
      scissorAngleRad: 1.08,
      noseSteerRad: 0,
      landingLightFactor: 0,
      downlockSettle: 0,
    };
  }

  // Stage 1: Hinged bi-parting bay doors swing smoothly open (complete by g = 0.28)
  const doorProgress = easeOutCubic(g / 0.28);
  const doorOpenRad = doorProgress * GEAR_DOOR_OPEN_RAD;

  // Stage 2: Main & nose legs swing forward-to-aft down once doors are sufficiently open.
  // Nose gear drops slightly ahead of main gear (realistic hydraulic sequence feel).
  const noseSwingRaw = smoothstep(0.16, 0.78, g);
  const mainSwingRaw = smoothstep(0.22, 0.84, g);

  const noseSwing = easeInOutCubic(noseSwingRaw);
  const mainSwing = easeInOutCubic(mainSwingRaw);

  // Subtle damped downlock overshoot bounce as struts snap into over-center downlock (vanishes cleanly at g = 1!)
  const noseLockPhase = clamp01((g - 0.78) / 0.215);
  const mainLockPhase = clamp01((g - 0.84) / 0.155);
  const noseBounce =
    stage === 'locked' ? 0 : Math.sin(noseLockPhase * Math.PI * 2) * (1 - noseLockPhase) * 0.042;
  const mainBounce =
    stage === 'locked' ? 0 : Math.sin(mainLockPhase * Math.PI * 2) * (1 - mainLockPhase) * 0.036;

  // Positive rotation.x swings leg forward (-Z). Zero angle = exact vertical locked pose!
  const noseStrutAngleRad =
    stage === 'locked' ? 0 : Math.max(-0.05, (1 - noseSwing) * GEAR_STOWED_ANGLE_RAD - noseBounce);
  const mainStrutAngleRad =
    stage === 'locked' ? 0 : Math.max(-0.05, (1 - mainSwing) * GEAR_STOWED_ANGLE_RAD - mainBounce);

  // Stage 3: Telescoping oleo shock-absorber piston extends smoothly from compressed bay stow (0.15) to full (1.0)
  const oleoRaw = smoothstep(0.38, 0.94, g);
  const oleoExtension = stage === 'locked' ? 1.0 : 0.15 + easeOutCubic(oleoRaw) * 0.85;

  // Drag brace unfolds & locks straight along with strut drop
  const braceUnfold = stage === 'locked' ? 1.0 : smoothstep(0.22, 0.92, g);

  // Torque scissor links flatten downward as oleo piston extends
  const scissorAngleRad = 1.08 - oleoExtension * 0.54;

  // Steering unlocks only once nose gear is firmly seated near downlock
  const noseSteerRad = g >= 0.92 ? -rudder * 0.22 : 0;

  // Landing/taxi light ramps on smoothly once nose bay opens and strut emerges into airstream
  const landingLightFactor = smoothstep(0.42, 0.82, g);

  // Crisp settle envelope for downlock indicator
  const downlockSettle =
    g > 0.78 && g < 0.995 ? Math.sin(clamp01((g - 0.78) / 0.215) * Math.PI) : 0;

  return {
    stage,
    wellVisible: doorOpenRad > 0.05,
    gearVisible: g > 0.14,
    doorOpenRad,
    noseStrutAngleRad,
    mainStrutAngleRad,
    oleoExtension,
    braceUnfold,
    scissorAngleRad,
    noseSteerRad,
    landingLightFactor,
    downlockSettle,
  };
}
