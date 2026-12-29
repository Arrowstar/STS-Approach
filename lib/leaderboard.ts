import {
  WEATHER_PRESETS,
  type LandingScore,
  type ReplayFrame,
  type RunwayConditionId,
  type ScoreMetric,
  type SiteId,
  type StartPointId,
  type TimeOfDayId,
  type WeatherConfig,
  type WeatherPresetId,
} from './types';
import { isSiteId } from './sites';

export const MAX_PILOT_NAME_LENGTH = 32;
export const MAX_REPLAY_FRAMES = 600;
export const MAX_INCOMING_REPLAY_FRAMES = 1800;

export interface LeaderboardEntry {
  id: number;
  rank: number;
  siteId: SiteId;
  pilotName: string;
  totalScore: number;
  grade: LandingScore['grade'];
  ratingTitle: string;
  summary: string;
  crashed: boolean;
  overrun: boolean;
  rolloutDistanceFt: number;
  elapsedTimeS: number;
  startPoint: StartPointId;
  timeOfDay: TimeOfDayId;
  weather: WeatherConfig;
  touchdownTime: number | null;
  metrics: ScoreMetric[];
  hasReplay: boolean;
  frameCount: number;
  isSeed: boolean;
  createdAt: string;
}

export interface LeaderboardEntryWithReplay extends LeaderboardEntry {
  replayFrames: ReplayFrame[];
}

export interface LeaderboardSubmitPayload {
  pilotName: string;
  siteId: SiteId;
  startPoint: StartPointId;
  timeOfDay: TimeOfDayId;
  weather: WeatherConfig;
  score: LandingScore;
  touchdownTime: number | null;
  replayFrames: ReplayFrame[];
}

export interface ValidatedLeaderboardInput {
  pilotName: string;
  siteId: SiteId;
  startPoint: StartPointId;
  timeOfDay: TimeOfDayId;
  weather: WeatherConfig;
  totalScore: number;
  grade: LandingScore['grade'];
  ratingTitle: string;
  summary: string;
  crashed: boolean;
  overrun: boolean;
  rolloutDistanceFt: number;
  elapsedTimeS: number;
  touchdownTime: number | null;
  metrics: ScoreMetric[];
  replayFrames: ReplayFrame[];
}

export type ValidationResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: string };

const VALID_GRADES = new Set<LandingScore['grade']>(['S', 'A', 'B', 'C', 'D', 'F']);
const VALID_METRIC_STATUSES = new Set<ScoreMetric['status']>([
  'optimal',
  'nominal',
  'marginal',
  'critical',
]);
const VALID_PHASES = new Set<ReplayFrame['phase']>([
  'HAC',
  'OGS',
  'PRE_FLARE',
  'IGS',
  'FLARE',
  'DEROTATION',
  'ROLLOUT',
  'STOPPED',
  'CRASHED',
]);
const VALID_TIMES = new Set<TimeOfDayId>(['day', 'dusk', 'night', 'dawn']);
const VALID_STARTS = new Set<StartPointId>(['hac', 'final']);
const VALID_RUNWAY_CONDS = new Set<RunwayConditionId>(['dry', 'damp', 'wet', 'standing']);
const VALID_WEATHER_PRESETS = new Set<WeatherPresetId>([
  'fair',
  'crosswind',
  'lowCeiling',
  'storm',
  'custom',
]);

function stripControlChars(str: string): string {
  return str.replace(/[\u0000-\u001F\u007F]/g, '');
}

function clampFinite(val: unknown, min: number, max: number, fallback = 0): number {
  const n = typeof val === 'number' ? val : Number.NaN;
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function roundNum(val: number, decimals = 3): number {
  const factor = 10 ** decimals;
  return Math.round(val * factor) / factor;
}

export function validatePilotName(raw: unknown): ValidationResult<string> {
  if (typeof raw !== 'string') {
    return { ok: false, error: 'Please enter a pilot name.' };
  }
  const cleaned = stripControlChars(raw).replace(/\s+/g, ' ').trim();
  if (cleaned.length === 0) {
    return { ok: false, error: 'Please enter a pilot name.' };
  }
  if (cleaned.length > MAX_PILOT_NAME_LENGTH) {
    return {
      ok: false,
      error: `Pilot name must be ${MAX_PILOT_NAME_LENGTH} characters or fewer.`,
    };
  }
  return { ok: true, value: cleaned };
}

export function sanitizeWeatherConfig(raw: unknown): WeatherConfig {
  const base = WEATHER_PRESETS.fair.config;
  if (!raw || typeof raw !== 'object') return { ...base };
  const w = raw as Record<string, unknown>;
  const preset =
    typeof w.preset === 'string' && VALID_WEATHER_PRESETS.has(w.preset as WeatherPresetId)
      ? (w.preset as WeatherPresetId)
      : 'custom';
  const runwayCondition =
    typeof w.runwayCondition === 'string' &&
    VALID_RUNWAY_CONDS.has(w.runwayCondition as RunwayConditionId)
      ? (w.runwayCondition as RunwayConditionId)
      : 'dry';
  return {
    preset,
    cloudCover: Math.round(clampFinite(w.cloudCover, 0, 100, base.cloudCover)),
    windSpeedKt: roundNum(clampFinite(w.windSpeedKt, 0, 60, base.windSpeedKt), 1),
    windDirectionDeg: Math.round(clampFinite(w.windDirectionDeg, 0, 360, base.windDirectionDeg)),
    gustIntensityKt: roundNum(clampFinite(w.gustIntensityKt, 0, 40, base.gustIntensityKt), 1),
    visibilityNm: roundNum(clampFinite(w.visibilityNm, 0.2, 30, base.visibilityNm), 1),
    precipitation: Math.round(clampFinite(w.precipitation, 0, 100, 0)),
    runwayCondition,
  };
}

export function sanitizeMetric(raw: unknown): ScoreMetric | null {
  if (!raw || typeof raw !== 'object') return null;
  const m = raw as Record<string, unknown>;
  const id = typeof m.id === 'string' ? stripControlChars(m.id).trim().slice(0, 32) : '';
  const label = typeof m.label === 'string' ? stripControlChars(m.label).trim().slice(0, 60) : '';
  const measured =
    typeof m.measured === 'string' ? stripControlChars(m.measured).trim().slice(0, 80) : '';
  const target =
    typeof m.target === 'string' ? stripControlChars(m.target).trim().slice(0, 80) : '';
  if (!id || !label) return null;

  const maxPoints = Math.round(clampFinite(m.maxPoints, 1, 100, 20));
  const points = Math.round(clampFinite(m.points, 0, maxPoints, 0));
  const status =
    typeof m.status === 'string' && VALID_METRIC_STATUSES.has(m.status as ScoreMetric['status'])
      ? (m.status as ScoreMetric['status'])
      : 'nominal';

  return { id, label, measured, target, points, maxPoints, status };
}

export function sanitizeReplayFrame(raw: unknown): ReplayFrame | null {
  if (!raw || typeof raw !== 'object') return null;
  const f = raw as Record<string, unknown>;
  const phase =
    typeof f.phase === 'string' && VALID_PHASES.has(f.phase as ReplayFrame['phase'])
      ? (f.phase as ReplayFrame['phase'])
      : 'IGS';
  const siteId = typeof f.siteId === 'string' && isSiteId(f.siteId) ? f.siteId : undefined;

  return {
    t: roundNum(clampFinite(f.t, 0, 7200, 0), 3),
    x: roundNum(clampFinite(f.x, -50000, 50000, 0), 2),
    y: roundNum(clampFinite(f.y, -20, 40000, 0), 2),
    z: roundNum(clampFinite(f.z, -50000, 50000, 0), 2),
    pitch: roundNum(clampFinite(f.pitch, -Math.PI, Math.PI, 0), 4),
    yaw: roundNum(clampFinite(f.yaw, -Math.PI * 2, Math.PI * 2, 0), 4),
    roll: roundNum(clampFinite(f.roll, -Math.PI, Math.PI, 0), 4),
    keas: roundNum(clampFinite(f.keas, 0, 1000, 0), 1),
    tasKt: f.tasKt !== undefined ? roundNum(clampFinite(f.tasKt, 0, 1500, 0), 1) : undefined,
    altFt: roundNum(clampFinite(f.altFt, 0, 130000, 0), 1),
    altMslFt: f.altMslFt !== undefined ? roundNum(clampFinite(f.altMslFt, 0, 140000, 0), 1) : undefined,
    siteId,
    sinkRateFps: roundNum(clampFinite(f.sinkRateFps, -500, 500, 0), 2),
    headingDeg: roundNum(clampFinite(f.headingDeg, 0, 360, 0), 1),
    gLoad: roundNum(clampFinite(f.gLoad, -10, 15, 1), 2),
    speedbrake: roundNum(clampFinite(f.speedbrake, 0, 1, 0), 3),
    gearExtension: roundNum(clampFinite(f.gearExtension, 0, 1, 0), 3),
    chuteState: roundNum(clampFinite(f.chuteState, 0, 2, 0), 3),
    elevonDeflection: roundNum(clampFinite(f.elevonDeflection, -1, 1, 0), 3),
    aileronDeflection: roundNum(clampFinite(f.aileronDeflection, -1, 1, 0), 3),
    rudderDeflection: roundNum(clampFinite(f.rudderDeflection, -1, 1, 0), 3),
    phase,
    distanceToThresholdFt: roundNum(clampFinite(f.distanceToThresholdFt, -100000, 200000, 0), 1),
    crossTrackErrorFt: roundNum(clampFinite(f.crossTrackErrorFt, -100000, 100000, 0), 1),
    guidanceRollCmdDeg: roundNum(clampFinite(f.guidanceRollCmdDeg, -90, 90, 0), 1),
    guidancePitchCmdDeg: roundNum(clampFinite(f.guidancePitchCmdDeg, -90, 90, 0), 1),
    guidanceCrossTrackDeg:
      f.guidanceCrossTrackDeg !== undefined
        ? roundNum(clampFinite(f.guidanceCrossTrackDeg, -90, 90, 0), 1)
        : undefined,
    guidanceGlideslopeDeg:
      f.guidanceGlideslopeDeg !== undefined
        ? roundNum(clampFinite(f.guidanceGlideslopeDeg, -90, 90, 0), 1)
        : undefined,
    flightPathAngleDeg: roundNum(clampFinite(f.flightPathAngleDeg, -90, 90, 0), 2),
    aoaDeg: roundNum(clampFinite(f.aoaDeg, -45, 90, 0), 2),
    sideslipDeg:
      f.sideslipDeg !== undefined ? roundNum(clampFinite(f.sideslipDeg, -90, 90, 0), 2) : undefined,
    windSpeedKt: roundNum(clampFinite(f.windSpeedKt, 0, 100, 0), 1),
    windDirDeg: roundNum(clampFinite(f.windDirDeg, 0, 360, 0), 1),
    groundSpeedKt: roundNum(clampFinite(f.groundSpeedKt, 0, 1500, 0), 1),
    mainGearOnGround: Boolean(f.mainGearOnGround),
    noseGearOnGround: Boolean(f.noseGearOnGround),
    calloutText:
      typeof f.calloutText === 'string' ? stripControlChars(f.calloutText).slice(0, 60) : '',
  };
}

/**
 * Downsamples a replay array evenly while always preserving the first frame,
 * the last frame, and the first main-gear touchdown frame (plus its neighbor)
 * so touchdown timing and visual impact remain crisp in stored replays.
 */
export function downsampleReplayFrames(
  frames: ReplayFrame[],
  maxFrames = MAX_REPLAY_FRAMES
): ReplayFrame[] {
  if (frames.length <= maxFrames) return frames;
  if (maxFrames < 4) return frames.slice(0, Math.max(0, maxFrames));

  const keepIndices = new Set<number>([0, frames.length - 1]);
  const tdIdx = frames.findIndex((f) => f.mainGearOnGround);
  if (tdIdx >= 0) {
    keepIndices.add(tdIdx);
    if (tdIdx > 0) keepIndices.add(tdIdx - 1);
    if (tdIdx < frames.length - 1) keepIndices.add(tdIdx + 1);
  }
  const chuteIdx = frames.findIndex((f) => f.chuteState > 0.01);
  if (chuteIdx >= 0) keepIndices.add(chuteIdx);

  const remainingSlots = Math.max(0, maxFrames - keepIndices.size);
  if (remainingSlots > 0) {
    const step = (frames.length - 1) / (remainingSlots + 1);
    for (let i = 1; i <= remainingSlots; i++) {
      const idx = Math.min(frames.length - 1, Math.round(i * step));
      if (!keepIndices.has(idx)) {
        keepIndices.add(idx);
      }
    }
    // If collisions with mandatory indices left spare slots, fill evenly from missing indices
    if (keepIndices.size < maxFrames) {
      for (let idx = 1; idx < frames.length - 1 && keepIndices.size < maxFrames; idx++) {
        if (!keepIndices.has(idx)) {
          keepIndices.add(idx);
        }
      }
    }
  }

  return Array.from(keepIndices)
    .sort((a, b) => a - b)
    .map((idx) => frames[idx]);
}

export function validateLeaderboardSubmission(
  raw: unknown
): ValidationResult<ValidatedLeaderboardInput> {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'Invalid submission payload.' };
  }
  const body = raw as Record<string, unknown>;

  const nameRes = validatePilotName(body.pilotName);
  if (!nameRes.ok) return nameRes;

  const siteIdRaw = typeof body.siteId === 'string' ? body.siteId : '';
  if (!isSiteId(siteIdRaw)) {
    return { ok: false, error: 'Invalid landing site.' };
  }

  const startPoint: StartPointId =
    typeof body.startPoint === 'string' && VALID_STARTS.has(body.startPoint as StartPointId)
      ? (body.startPoint as StartPointId)
      : 'final';

  const timeOfDay: TimeOfDayId =
    typeof body.timeOfDay === 'string' && VALID_TIMES.has(body.timeOfDay as TimeOfDayId)
      ? (body.timeOfDay as TimeOfDayId)
      : 'day';

  const scoreObj = body.score;
  if (!scoreObj || typeof scoreObj !== 'object') {
    return { ok: false, error: 'Missing landing score data.' };
  }
  const sc = scoreObj as Record<string, unknown>;

  const totalScore = Math.round(clampFinite(sc.total, 0, 100, Number.NaN));
  if (!Number.isFinite(totalScore)) {
    return { ok: false, error: 'Invalid total score.' };
  }

  const grade: LandingScore['grade'] =
    typeof sc.grade === 'string' && VALID_GRADES.has(sc.grade as LandingScore['grade'])
      ? (sc.grade as LandingScore['grade'])
      : 'F';

  const ratingTitle =
    typeof sc.ratingTitle === 'string'
      ? stripControlChars(sc.ratingTitle).trim().slice(0, 60) || 'Landing Attempt'
      : 'Landing Attempt';

  const summary =
    typeof sc.summary === 'string'
      ? stripControlChars(sc.summary).trim().slice(0, 260)
      : '';

  const crashed = Boolean(sc.crashed);
  const overrun = Boolean(sc.overrun);
  const rolloutDistanceFt = roundNum(clampFinite(sc.rolloutDistanceFt, 0, 50000, 0), 1);
  const elapsedTimeS = roundNum(clampFinite(sc.elapsedTimeS, 0, 7200, 0), 2);

  const metricsRaw = Array.isArray(sc.metrics) ? sc.metrics.slice(0, 10) : [];
  const metrics = metricsRaw
    .map((m) => sanitizeMetric(m))
    .filter((m): m is ScoreMetric => m !== null);

  if (body.replayFrames !== undefined && !Array.isArray(body.replayFrames)) {
    return { ok: false, error: 'Invalid replay data.' };
  }
  const rawFrames = Array.isArray(body.replayFrames)
    ? body.replayFrames.slice(0, MAX_INCOMING_REPLAY_FRAMES)
    : [];
  const sanitizedFrames = rawFrames
    .map((f) => sanitizeReplayFrame(f))
    .filter((f): f is ReplayFrame => f !== null);
  const replayFrames = downsampleReplayFrames(sanitizedFrames, MAX_REPLAY_FRAMES);

  const maxReplayT = replayFrames.length > 0 ? replayFrames[replayFrames.length - 1].t : 7200;
  const touchdownTime =
    typeof body.touchdownTime === 'number' && Number.isFinite(body.touchdownTime)
      ? roundNum(Math.max(0, Math.min(maxReplayT, body.touchdownTime)), 3)
      : null;

  return {
    ok: true,
    value: {
      pilotName: nameRes.value,
      siteId: siteIdRaw,
      startPoint,
      timeOfDay,
      weather: sanitizeWeatherConfig(body.weather),
      totalScore,
      grade,
      ratingTitle,
      summary,
      crashed,
      overrun,
      rolloutDistanceFt,
      elapsedTimeS,
      touchdownTime,
      metrics,
      replayFrames,
    },
  };
}

export function formatEntryDate(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function gradeAccentClass(grade: LandingScore['grade']): string {
  if (grade === 'S' || grade === 'A') return 'text-[#3cff82]';
  if (grade === 'B') return 'text-[#a7f3d0]';
  if (grade === 'C' || grade === 'D') return 'text-[#f5a623]';
  return 'text-[#ef4444]';
}

export function statusColorClass(status: ScoreMetric['status']): string {
  if (status === 'optimal') return 'text-[#3cff82]';
  if (status === 'nominal') return 'text-[#a7f3d0]';
  if (status === 'marginal') return 'text-[#f5a623]';
  return 'text-[#ef4444]';
}

export function statusBarColorClass(status: ScoreMetric['status']): string {
  if (status === 'optimal') return 'bg-[#3cff82]';
  if (status === 'nominal') return 'bg-[#6ee7b7]';
  if (status === 'marginal') return 'bg-[#f5a623]';
  return 'bg-[#ef4444]';
}
