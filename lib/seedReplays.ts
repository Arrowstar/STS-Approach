import { evaluateLandingScore } from './scoring';
import {
  DEG_TO_RAD,
  FT_TO_M,
  GEAR_HEIGHT_M,
  KT_TO_MS,
  M_TO_FT,
  createInitialShuttleState,
  keasToTas,
  MS_TO_KT,
} from './shuttlePhysics';
import { getLandingSite } from './sites';
import type { ValidatedLeaderboardInput } from './leaderboard';
import {
  WEATHER_PRESETS,
  type ReplayFrame,
  type SiteId,
  type StartPointId,
  type TimeOfDayId,
  type WeatherConfig,
} from './types';

interface SeedSpec {
  siteId: SiteId;
  pilotName: string;
  startPoint: StartPointId;
  timeOfDay: TimeOfDayId;
  weather: WeatherConfig;
  createdAt: string;
  tdDistFt: number;
  centerlineFt: number;
  sinkFps: number;
  tdKeas: number;
  bankDeg: number;
  hdgErrDeg: number;
  rolloutFt: number;
  deployChute: boolean;
}

function buildSeedEntry(spec: SeedSpec): ValidatedLeaderboardInput & { createdAt: string } {
  const site = getLandingSite(spec.siteId);
  const tdZ = -spec.tdDistFt * FT_TO_M;
  const tdX = spec.centerlineFt * FT_TO_M;
  const finalZ = tdZ - spec.rolloutFt * FT_TO_M;

  // Timeline: 14s approach + flare + touchdown + derotation + rollout to wheel stop
  const approachDuration = 12.0;
  const derotationDuration = 2.6;
  const rolloutDuration = 20.4;
  const totalDuration = approachDuration + derotationDuration + rolloutDuration;
  const dt = 0.25;
  const frames: ReplayFrame[] = [];

  const approachStartZ = tdZ + 1320; // ~4,330 ft short of touchdown
  const approachStartY = 148; // ~470 ft AGL
  const approachStartX = tdX + (spec.hdgErrDeg > 0 ? -18 : 14);
  const headingRadOffset = -spec.hdgErrDeg * DEG_TO_RAD;

  const tdTasMs = keasToTas(spec.tdKeas, site.elevationM);
  const tdGsKt = tdTasMs * MS_TO_KT;
  const steps = Math.round(totalDuration / dt);

  for (let i = 0; i <= steps; i++) {
    const t = Math.round(i * dt * 100) / 100;
    let x: number;
    let y: number;
    let z: number;
    let pitchDeg: number;
    let rollDeg: number;
    let yawRad: number;
    let keas: number;
    let sinkFps: number;
    let gearExt: number;
    let chuteState: number;
    let speedbrake: number;
    let mainOnGround = false;
    let noseOnGround = false;
    let phase: ReplayFrame['phase'] = 'IGS';
    let callout = '';

    if (t < approachDuration) {
      const p = t / approachDuration;
      // Smooth final flare easing sink rate from steep glideslope to spec.sinkFps
      const glideCurve = 1 - p;
      const flareBlend = Math.max(0, (p - 0.55) / 0.45);
      const flareEase = flareBlend * flareBlend;

      x = approachStartX + (tdX - approachStartX) * (p * 0.85 + 0.15 * p * p);
      z = approachStartZ + (tdZ - approachStartZ) * p;

      const linearY = GEAR_HEIGHT_M + approachStartY * Math.pow(glideCurve, 1.38);
      y = Math.max(GEAR_HEIGHT_M, linearY * (1 - 0.12 * Math.sin(p * Math.PI)));
      if (t === approachDuration) y = GEAR_HEIGHT_M;

      pitchDeg = -2.8 + flareEase * 12.2;
      rollDeg = spec.bankDeg * Math.sin(p * Math.PI * 0.5) + (1 - p) * (spec.bankDeg * -0.4);
      yawRad = headingRadOffset * (0.4 + 0.6 * p);
      keas = spec.tdKeas + 34 * (1 - p);
      sinkFps = 36 * (1 - flareEase) + spec.sinkFps * flareEase;
      gearExt = p < 0.15 ? 0.65 + (p / 0.15) * 0.35 : 1;
      chuteState = 0;
      speedbrake = 0.55 - flareEase * 0.25;
      phase = p > 0.65 ? 'FLARE' : 'IGS';
      if (y - GEAR_HEIGHT_M < 16) callout = '50 FT';
      else if (y - GEAR_HEIGHT_M < 32) callout = '100 FT';
    } else if (t <= approachDuration + derotationDuration) {
      const p = (t - approachDuration) / derotationDuration;
      const ease = 1 - (1 - p) * (1 - p);
      x = tdX * (1 - 0.25 * ease);
      y = GEAR_HEIGHT_M;
      z = tdZ + (finalZ - tdZ) * (p * 0.24);
      pitchDeg = 9.4 * (1 - ease);
      rollDeg = spec.bankDeg * (1 - ease);
      yawRad = headingRadOffset * (1 - ease * 0.7);
      keas = spec.tdKeas * (1 - 0.14 * p);
      sinkFps = 0;
      gearExt = 1;
      chuteState = spec.deployChute && p > 0.55 ? Math.min(1, (p - 0.55) / 0.45) : 0;
      speedbrake = 0.65 + 0.35 * p;
      mainOnGround = true;
      noseOnGround = p > 0.92;
      phase = 'DEROTATION';
      callout = p < 0.3 ? 'TOUCHDOWN' : spec.deployChute && p > 0.55 ? 'CHUTE DEPLOY' : 'DEROTATE';
    } else {
      const p = (t - approachDuration - derotationDuration) / rolloutDuration;
      // Realistic deceleration curve arriving at zero velocity at finalZ
      const rem = 1 - p;
      const distProgress = 0.24 + 0.76 * (1 - rem * rem);
      x = tdX * 0.75 * (1 - Math.min(1, p * 1.4));
      y = GEAR_HEIGHT_M;
      z = tdZ + (finalZ - tdZ) * distProgress;
      pitchDeg = 0;
      rollDeg = 0;
      yawRad = headingRadOffset * 0.3 * (1 - Math.min(1, p * 1.8));
      keas = spec.tdKeas * 0.86 * rem;
      sinkFps = 0;
      gearExt = 1;
      chuteState = spec.deployChute ? (keas < 55 ? 2 : 1) : 0;
      speedbrake = 1;
      mainOnGround = true;
      noseOnGround = true;
      phase = p >= 0.995 ? 'STOPPED' : 'ROLLOUT';
      callout = p >= 0.995 ? 'WHEEL STOP' : keas < 55 && spec.deployChute ? 'CHUTE JETTISON' : '';
    }

    const altFt = Math.max(0, (y - GEAR_HEIGHT_M) * M_TO_FT);
    const tasKt = keasToTas(keas, site.elevationM) * MS_TO_KT;
    const gsKt = mainOnGround ? (tdGsKt * Math.max(0, keas / spec.tdKeas)) : tasKt;
    const hdgDeg = ((site.headingDeg - yawRad * (180 / Math.PI)) % 360 + 360) % 360;

    frames.push({
      t,
      x: Math.round(x * 100) / 100,
      y: Math.round(y * 100) / 100,
      z: Math.round(z * 100) / 100,
      pitch: Math.round(pitchDeg * DEG_TO_RAD * 10000) / 10000,
      yaw: Math.round(yawRad * 10000) / 10000,
      roll: Math.round(rollDeg * DEG_TO_RAD * 10000) / 10000,
      keas: Math.round(keas * 10) / 10,
      tasKt: Math.round(tasKt * 10) / 10,
      altFt: Math.round(altFt * 10) / 10,
      altMslFt: Math.round((altFt + site.elevationFt) * 10) / 10,
      siteId: spec.siteId,
      sinkRateFps: Math.round(sinkFps * 100) / 100,
      headingDeg: Math.round(hdgDeg * 10) / 10,
      gLoad: mainOnGround ? 1 : phase === 'FLARE' ? 1.18 : 1.02,
      speedbrake: Math.round(speedbrake * 100) / 100,
      gearExtension: Math.round(gearExt * 100) / 100,
      chuteState: Math.round(chuteState * 100) / 100,
      elevonDeflection: phase === 'FLARE' ? 0.35 : 0.05,
      aileronDeflection: Math.round(Math.max(-0.4, Math.min(0.4, rollDeg * 0.05)) * 100) / 100,
      rudderDeflection: 0,
      phase,
      distanceToThresholdFt: Math.round(z * M_TO_FT * 10) / 10,
      crossTrackErrorFt: Math.round(x * M_TO_FT * 10) / 10,
      guidanceRollCmdDeg: 0,
      guidancePitchCmdDeg: 0,
      flightPathAngleDeg: mainOnGround ? 0 : Math.round((-Math.atan2(sinkFps * FT_TO_M, Math.max(10, gsKt * KT_TO_MS)) * 180) / Math.PI * 100) / 100,
      aoaDeg: mainOnGround ? Math.round(pitchDeg * 10) / 10 : Math.round((pitchDeg + 6.5) * 10) / 10,
      windSpeedKt: spec.weather.windSpeedKt,
      windDirDeg: spec.weather.windDirectionDeg,
      groundSpeedKt: Math.round(gsKt * 10) / 10,
      mainGearOnGround: mainOnGround,
      noseGearOnGround: noseOnGround,
      calloutText: callout,
    });
  }

  // Evaluate authoritative score via the exact same scoring engine players use
  const finalState = createInitialShuttleState(spec.startPoint, spec.weather, spec.siteId);
  finalState.time = totalDuration;
  finalState.x = 0;
  finalState.y = GEAR_HEIGHT_M;
  finalState.z = finalZ;
  finalState.mainGearOnGround = true;
  finalState.noseGearOnGround = true;
  finalState.onRunway = true;
  finalState.crashed = false;
  finalState.phase = 'STOPPED';
  finalState.runwayCondition = spec.weather.runwayCondition;
  finalState.touchdown = {
    time: approachDuration,
    distancePastThresholdFt: spec.tdDistFt,
    centerlineOffsetFt: spec.centerlineFt,
    verticalSpeedFps: spec.sinkFps,
    horizontalSpeedKeas: spec.tdKeas,
    groundSpeedKt: tdGsKt,
    bankAngleDeg: spec.bankDeg,
    headingDeg: (site.headingDeg + spec.hdgErrDeg + 360) % 360,
    headingErrorDeg: spec.hdgErrDeg,
    pitchDeg: 9.4,
    onRunway: true,
    gearWasDown: true,
    x: tdX,
    z: tdZ,
    siteId: spec.siteId,
  };

  const score = evaluateLandingScore(finalState);

  return {
    pilotName: spec.pilotName,
    siteId: spec.siteId,
    startPoint: spec.startPoint,
    timeOfDay: spec.timeOfDay,
    weather: spec.weather,
    totalScore: score.total,
    grade: score.grade,
    ratingTitle: score.ratingTitle,
    summary: score.summary,
    crashed: score.crashed,
    overrun: score.overrun,
    rolloutDistanceFt: Math.round(score.rolloutDistanceFt * 10) / 10,
    elapsedTimeS: score.elapsedTimeS,
    touchdownTime: approachDuration,
    metrics: score.metrics,
    replayFrames: frames,
    createdAt: spec.createdAt,
  };
}

const SEED_SPECS: ReadonlyArray<SeedSpec> = [
  // KSC Runway 15
  {
    siteId: 'ksc15',
    pilotName: 'CDR. V. Hayes',
    startPoint: 'hac',
    timeOfDay: 'day',
    weather: { ...WEATHER_PRESETS.fair.config, windDirectionDeg: 135 },
    createdAt: '2026-12-20T19:14:00.000Z',
    tdDistFt: 2210,
    centerlineFt: 4,
    sinkFps: 1.9,
    tdKeas: 196,
    bankDeg: 0.7,
    hdgErrDeg: 0.6,
    rolloutFt: 7420,
    deployChute: true,
  },
  {
    siteId: 'ksc15',
    pilotName: 'PLT. S. Okafor',
    startPoint: 'final',
    timeOfDay: 'dusk',
    weather: { ...WEATHER_PRESETS.crosswind.config, windDirectionDeg: 65 },
    createdAt: '2026-12-22T23:41:00.000Z',
    tdDistFt: 2680,
    centerlineFt: -22,
    sinkFps: 3.4,
    tdKeas: 204,
    bankDeg: 2.3,
    hdgErrDeg: -1.9,
    rolloutFt: 8110,
    deployChute: true,
  },
  {
    siteId: 'ksc15',
    pilotName: 'CDR. R. Sato',
    startPoint: 'final',
    timeOfDay: 'night',
    weather: { ...WEATHER_PRESETS.lowCeiling.config, windDirectionDeg: 165 },
    createdAt: '2026-12-24T03:18:00.000Z',
    tdDistFt: 3320,
    centerlineFt: 38,
    sinkFps: 4.9,
    tdKeas: 211,
    bankDeg: 3.1,
    hdgErrDeg: 2.8,
    rolloutFt: 8940,
    deployChute: true,
  },

  // KSC Runway 33
  {
    siteId: 'ksc33',
    pilotName: 'CDR. E. Navarro',
    startPoint: 'final',
    timeOfDay: 'dawn',
    weather: { ...WEATHER_PRESETS.fair.config, windDirectionDeg: 315 },
    createdAt: '2026-12-19T11:22:00.000Z',
    tdDistFt: 2340,
    centerlineFt: -6,
    sinkFps: 2.2,
    tdKeas: 193,
    bankDeg: 1.1,
    hdgErrDeg: 0.9,
    rolloutFt: 7650,
    deployChute: true,
  },
  {
    siteId: 'ksc33',
    pilotName: 'PLT. H. Kowalski',
    startPoint: 'hac',
    timeOfDay: 'day',
    weather: { ...WEATHER_PRESETS.crosswind.config, windDirectionDeg: 250 },
    createdAt: '2026-12-21T18:05:00.000Z',
    tdDistFt: 2940,
    centerlineFt: 28,
    sinkFps: 4.1,
    tdKeas: 207,
    bankDeg: 2.9,
    hdgErrDeg: -2.4,
    rolloutFt: 8380,
    deployChute: true,
  },
  {
    siteId: 'ksc33',
    pilotName: 'CDR. D. Mercer',
    startPoint: 'final',
    timeOfDay: 'night',
    weather: { ...WEATHER_PRESETS.storm.config, windDirectionDeg: 290 },
    createdAt: '2026-12-26T04:50:00.000Z',
    tdDistFt: 3680,
    centerlineFt: -44,
    sinkFps: 5.8,
    tdKeas: 214,
    bankDeg: 4.2,
    hdgErrDeg: 3.6,
    rolloutFt: 9420,
    deployChute: true,
  },

  // Edwards AFB Runway 22
  {
    siteId: 'edw22',
    pilotName: 'CDR. T. Lindqvist',
    startPoint: 'hac',
    timeOfDay: 'day',
    weather: { ...WEATHER_PRESETS.fair.config, windDirectionDeg: 205 },
    createdAt: '2026-12-18T22:10:00.000Z',
    tdDistFt: 2150,
    centerlineFt: 9,
    sinkFps: 2.4,
    tdKeas: 199,
    bankDeg: 0.9,
    hdgErrDeg: -0.7,
    rolloutFt: 8420,
    deployChute: true,
  },
  {
    siteId: 'edw22',
    pilotName: 'PLT. A. Chen',
    startPoint: 'final',
    timeOfDay: 'dusk',
    weather: { ...WEATHER_PRESETS.crosswind.config, windDirectionDeg: 140 },
    createdAt: '2026-12-23T01:36:00.000Z',
    tdDistFt: 2790,
    centerlineFt: -31,
    sinkFps: 3.9,
    tdKeas: 208,
    bankDeg: 2.6,
    hdgErrDeg: 2.1,
    rolloutFt: 9010,
    deployChute: true,
  },
  {
    siteId: 'edw22',
    pilotName: 'PLT. J. Baptiste',
    startPoint: 'final',
    timeOfDay: 'dawn',
    weather: { ...WEATHER_PRESETS.fair.config, windDirectionDeg: 220, windSpeedKt: 11 },
    createdAt: '2026-12-25T14:04:00.000Z',
    tdDistFt: 3560,
    centerlineFt: 49,
    sinkFps: 6.1,
    tdKeas: 218,
    bankDeg: 3.8,
    hdgErrDeg: -3.2,
    rolloutFt: 9680,
    deployChute: true,
  },

  // Edwards AFB Lakebed 17
  {
    siteId: 'edw17',
    pilotName: 'CDR. N. Al-Mansoor',
    startPoint: 'final',
    timeOfDay: 'day',
    weather: { ...WEATHER_PRESETS.fair.config, windDirectionDeg: 155 },
    createdAt: '2026-12-20T21:30:00.000Z',
    tdDistFt: 2420,
    centerlineFt: -11,
    sinkFps: 2.1,
    tdKeas: 194,
    bankDeg: 1.2,
    hdgErrDeg: 1.1,
    rolloutFt: 9120,
    deployChute: true,
  },
  {
    siteId: 'edw17',
    pilotName: 'PLT. K. Lindholm',
    startPoint: 'hac',
    timeOfDay: 'dusk',
    weather: { ...WEATHER_PRESETS.crosswind.config, windDirectionDeg: 95 },
    createdAt: '2026-12-24T00:19:00.000Z',
    tdDistFt: 3110,
    centerlineFt: 36,
    sinkFps: 4.3,
    tdKeas: 206,
    bankDeg: 2.8,
    hdgErrDeg: -2.2,
    rolloutFt: 9840,
    deployChute: true,
  },
  {
    siteId: 'edw17',
    pilotName: 'CDR. M. Reyes',
    startPoint: 'final',
    timeOfDay: 'night',
    weather: { ...WEATHER_PRESETS.fair.config, windDirectionDeg: 175, windSpeedKt: 9 },
    createdAt: '2026-12-27T05:11:00.000Z',
    tdDistFt: 3740,
    centerlineFt: -58,
    sinkFps: 5.5,
    tdKeas: 215,
    bankDeg: 4.4,
    hdgErrDeg: 3.9,
    rolloutFt: 10420,
    deployChute: false,
  },

  // White Sands Space Harbor 23
  {
    siteId: 'wssh23',
    pilotName: 'CDR. L. Gallagher',
    startPoint: 'final',
    timeOfDay: 'dawn',
    weather: { ...WEATHER_PRESETS.fair.config, windDirectionDeg: 215 },
    createdAt: '2026-12-19T13:45:00.000Z',
    tdDistFt: 2290,
    centerlineFt: 8,
    sinkFps: 2.5,
    tdKeas: 198,
    bankDeg: 1.0,
    hdgErrDeg: -0.8,
    rolloutFt: 9560,
    deployChute: true,
  },
  {
    siteId: 'wssh23',
    pilotName: 'PLT. P. Desai',
    startPoint: 'hac',
    timeOfDay: 'day',
    weather: { ...WEATHER_PRESETS.crosswind.config, windDirectionDeg: 160 },
    createdAt: '2026-12-22T20:28:00.000Z',
    tdDistFt: 3040,
    centerlineFt: -29,
    sinkFps: 4.5,
    tdKeas: 210,
    bankDeg: 3.2,
    hdgErrDeg: 2.5,
    rolloutFt: 10310,
    deployChute: true,
  },
  {
    siteId: 'wssh23',
    pilotName: 'PLT. B. Novak',
    startPoint: 'final',
    timeOfDay: 'dusk',
    weather: { ...WEATHER_PRESETS.lowCeiling.config, windDirectionDeg: 240 },
    createdAt: '2026-12-26T00:52:00.000Z',
    tdDistFt: 3890,
    centerlineFt: 52,
    sinkFps: 6.3,
    tdKeas: 219,
    bankDeg: 4.7,
    hdgErrDeg: -3.8,
    rolloutFt: 11240,
    deployChute: true,
  },
];

export function buildSeedLeaderboardEntries(): Array<
  ValidatedLeaderboardInput & { createdAt: string }
> {
  return SEED_SPECS.map((spec) => buildSeedEntry(spec));
}
