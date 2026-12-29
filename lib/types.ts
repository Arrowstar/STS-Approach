export type StartPointId = 'hac' | 'final';

export type SiteId = 'ksc15' | 'ksc33' | 'edw22' | 'edw17' | 'wssh23';

export type RunwaySurfaceKind = 'concrete' | 'lakebed' | 'gypsum';

export type TimeOfDayId = 'day' | 'dusk' | 'night' | 'dawn';

export const TIME_OF_DAY_OPTIONS: ReadonlyArray<{
  id: TimeOfDayId;
  label: string;
  description: string;
}> = [
  { id: 'day', label: 'Day', description: 'Mid-afternoon Florida sun · 15:20 EDT' },
  { id: 'dusk', label: 'Dusk', description: 'Golden sunset west of Indian River · 19:48 EDT' },
  { id: 'night', label: 'Night', description: 'Starlit approach · Full SLF runway lighting · 22:15 EDT' },
  { id: 'dawn', label: 'Dawn', description: 'Atlantic sunrise glow · 06:18 EDT' },
];

export type WeatherPresetId = 'fair' | 'crosswind' | 'lowCeiling' | 'storm' | 'custom';

export type RunwayConditionId = 'dry' | 'damp' | 'wet' | 'standing';

export interface WeatherConfig {
  preset: WeatherPresetId;
  cloudCover: number; // 0 to 100 (%)
  windSpeedKt: number; // 0 to 35 knots
  windDirectionDeg: number; // 0 to 360 degrees (meteorological: FROM direction)
  gustIntensityKt: number; // 0 to 20 knots
  visibilityNm: number; // 0.5 to 15 nautical miles
  precipitation: number; // 0 to 100 (%) rain intensity
  runwayCondition: RunwayConditionId;
}

export const WEATHER_PRESETS: Record<Exclude<WeatherPresetId, 'custom'>, { label: string; config: WeatherConfig }> = {
  fair: {
    label: 'KSC Fair',
    config: {
      preset: 'fair',
      cloudCover: 18,
      windSpeedKt: 6,
      windDirectionDeg: 135,
      gustIntensityKt: 2,
      visibilityNm: 14,
      precipitation: 0,
      runwayCondition: 'dry',
    },
  },
  crosswind: {
    label: 'Crosswind',
    config: {
      preset: 'crosswind',
      cloudCover: 35,
      windSpeedKt: 22,
      windDirectionDeg: 65,
      gustIntensityKt: 10,
      visibilityNm: 10,
      precipitation: 0,
      runwayCondition: 'dry',
    },
  },
  lowCeiling: {
    label: 'Low Ceiling',
    config: {
      preset: 'lowCeiling',
      cloudCover: 88,
      windSpeedKt: 12,
      windDirectionDeg: 165,
      gustIntensityKt: 5,
      visibilityNm: 3.2,
      precipitation: 40,
      runwayCondition: 'damp',
    },
  },
  storm: {
    label: 'Storm Front',
    config: {
      preset: 'storm',
      cloudCover: 98,
      windSpeedKt: 28,
      windDirectionDeg: 245,
      gustIntensityKt: 18,
      visibilityNm: 1.8,
      precipitation: 85,
      runwayCondition: 'wet',
    },
  },
};

export type AppScreen = 'title' | 'playing' | 'paused' | 'results' | 'replay';

export type FlightPhase =
  | 'HAC'
  | 'OGS'
  | 'PRE_FLARE'
  | 'IGS'
  | 'FLARE'
  | 'DEROTATION'
  | 'ROLLOUT'
  | 'STOPPED'
  | 'CRASHED';

export interface ControlInput {
  pitch: number; // -1 (push nose down) to +1 (pull nose up)
  roll: number; // -1 (bank left) to +1 (bank right)
  yaw: number; // -1 (left rudder/steer) to +1 (right rudder/steer)
  speedbrake: number; // 0 to 1
  gearDown: boolean;
  chuteDeployed: boolean;
  brakes: number; // 0 to 1
}

export interface TouchdownSnapshot {
  time: number;
  distancePastThresholdFt: number;
  centerlineOffsetFt: number;
  verticalSpeedFps: number; // positive = sink rate downward
  horizontalSpeedKeas: number;
  groundSpeedKt: number;
  bankAngleDeg: number;
  headingDeg: number;
  headingErrorDeg: number;
  pitchDeg: number;
  onRunway: boolean;
  gearWasDown: boolean;
  x: number;
  z: number;
  siteId?: SiteId;
  crashReason?: string;
}

export interface ShuttleState {
  time: number;
  // Position in meters (Runway 15 threshold at 0,0,0; runway runs toward -Z; +X right; +Y up)
  x: number;
  y: number;
  z: number;
  // Velocity in world m/s
  vx: number;
  vy: number;
  vz: number;
  // Attitude in radians (YXZ order: pitch + up, yaw + left, roll + right wing down)
  pitch: number;
  yaw: number;
  roll: number;
  // Body angular rates (rad/s)
  pitchRate: number;
  rollRate: number;
  yawRate: number;
  // Control surface states (0-1 or -1 to +1)
  speedbrake: number;
  gearExtension: number; // 0 (retracted) to 1 (locked down)
  gearDownCommand: boolean;
  chuteState: number; // 0 (stowed), 0-1 (inflating), 1 (full), 2 (jettisoned)
  chuteDeployedCommand: boolean;
  chuteJettisoned: boolean;
  elevonDeflection: number; // -1 to +1
  aileronDeflection: number; // -1 to +1
  rudderDeflection: number; // -1 to +1
  // Derived flight metrics
  siteId?: SiteId;
  elevationM?: number;
  tasMs: number; // true airspeed m/s
  tasKt?: number; // true airspeed knots
  altMslFt?: number; // altitude MSL (feet)
  keas: number; // knots equivalent airspeed
  groundSpeedMs: number;
  groundSpeedKt: number;
  aoaDeg: number; // angle of attack (deg)
  sideslipDeg: number; // beta (deg)
  flightPathAngleDeg: number; // inertial gamma (deg)
  airFlightPathAngleDeg: number; // air-mass gamma (deg)
  headingDeg: number; // 0-360 magnetic
  sinkRateFps: number; // positive = descending (ft/s)
  gLoad: number; // normal load factor
  mach: number;
  windXMs: number;
  windZMs: number;
  windSpeedKt: number;
  windDirDeg: number;
  distanceToThresholdM: number;
  crossTrackErrorM: number;
  // Ground / phase state
  phase: FlightPhase;
  mainGearOnGround: boolean;
  noseGearOnGround: boolean;
  onRunway: boolean;
  hydroplaning?: boolean;
  runwayCondition?: RunwayConditionId;
  crashed: boolean;
  crashReason?: string;
  touchdown: TouchdownSnapshot | null;
  guidanceRollCmdDeg: number;
  guidancePitchCmdDeg: number;
  guidanceCrossTrackDeg: number;
  guidanceGlideslopeDeg: number;
  calloutText: string;
}

export interface ReplayFrame {
  t: number;
  x: number;
  y: number;
  z: number;
  pitch: number;
  yaw: number;
  roll: number;
  keas: number;
  tasKt?: number;
  altFt: number;
  altMslFt?: number;
  siteId?: SiteId;
  sinkRateFps: number;
  headingDeg: number;
  gLoad: number;
  speedbrake: number;
  gearExtension: number;
  chuteState: number;
  elevonDeflection: number;
  aileronDeflection: number;
  rudderDeflection: number;
  phase: FlightPhase;
  distanceToThresholdFt: number;
  crossTrackErrorFt: number;
  guidanceRollCmdDeg: number;
  guidancePitchCmdDeg: number;
  guidanceCrossTrackDeg?: number;
  guidanceGlideslopeDeg?: number;
  flightPathAngleDeg: number;
  aoaDeg: number;
  sideslipDeg?: number;
  windSpeedKt: number;
  windDirDeg: number;
  groundSpeedKt: number;
  mainGearOnGround: boolean;
  noseGearOnGround: boolean;
  calloutText: string;
}

export interface ScoreMetric {
  id: string;
  label: string;
  measured: string;
  target: string;
  points: number;
  maxPoints: number;
  status: 'optimal' | 'nominal' | 'marginal' | 'critical';
}

export interface LandingScore {
  total: number;
  grade: 'S' | 'A' | 'B' | 'C' | 'D' | 'F';
  ratingTitle: string;
  summary: string;
  crashed: boolean;
  overrun: boolean;
  crashReason?: string;
  rolloutDistanceFt: number;
  elapsedTimeS: number;
  runwayCondition?: RunwayConditionId;
  siteId?: SiteId;
  siteLabel?: string;
  elevationFt?: number;
  metrics: ScoreMetric[];
}

export interface BestScoreRecord {
  bestTotal: number;
  bestGrade: string;
  totalLandings: number;
  safeLandings: number;
}
