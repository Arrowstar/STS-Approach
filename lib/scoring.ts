import type { BestScoreRecord, LandingScore, ScoreMetric, ShuttleState } from './types';
import { M_TO_FT } from './shuttlePhysics';
import { getLandingSite } from './sites';

const STORAGE_KEY = 'sts_approach_best_v1';

function scoreLinearRange(
  value: number,
  idealMax: number,
  zeroAt: number,
  maxPoints: number
): number {
  const absVal = Math.abs(value);
  if (absVal <= idealMax) return maxPoints;
  if (absVal >= zeroAt) return 0;
  return maxPoints * (1 - (absVal - idealMax) / (zeroAt - idealMax));
}

function statusFromRatio(ratio: number): ScoreMetric['status'] {
  if (ratio >= 0.9) return 'optimal';
  if (ratio >= 0.7) return 'nominal';
  if (ratio >= 0.4) return 'marginal';
  return 'critical';
}

export function evaluateLandingScore(state: ShuttleState): LandingScore {
  const site = getLandingSite(state.siteId);
  const td = state.touchdown;
  const elapsedTimeS = state.time;

  if (!td || state.crashed) {
    const reason = state.crashReason ?? td?.crashReason ?? 'Flight terminated prior to safe wheel stop.';
    const isOverrun = reason.toLowerCase().includes('overrun') || reason.toLowerCase().includes('excursion');

    const metrics: ScoreMetric[] = td
      ? [
          {
            id: 'vertical',
            label: 'Vertical Velocity',
            measured: `${td.verticalSpeedFps.toFixed(1)} ft/s`,
            target: '≤ 2.5 ft/s',
            points: Math.round(scoreLinearRange(td.verticalSpeedFps, 2.5, 13, 25)),
            maxPoints: 25,
            status: td.verticalSpeedFps > 9.6 ? 'critical' : 'nominal',
          },
          {
            id: 'horizontal',
            label: 'Horizontal Velocity',
            measured: `${Math.round(td.horizontalSpeedKeas)} KEAS`,
            target: '185–205 KEAS',
            points: Math.round(scoreLinearRange(td.horizontalSpeedKeas - 195, 10, 55, 20)),
            maxPoints: 20,
            status: Math.abs(td.horizontalSpeedKeas - 195) <= 15 ? 'nominal' : 'marginal',
          },
          {
            id: 'location',
            label: 'Touchdown Zone',
            measured: `${Math.round(td.distancePastThresholdFt)} ft · ${Math.round(Math.abs(td.centerlineOffsetFt))} ft ${td.centerlineOffsetFt >= 0 ? 'R' : 'L'}`,
            target: '1,500–3,000 ft · ±15 ft',
            points: td.onRunway ? 10 : 0,
            maxPoints: 25,
            status: td.onRunway ? 'marginal' : 'critical',
          },
          {
            id: 'bank',
            label: 'Bank Angle',
            measured: `${Math.abs(td.bankAngleDeg).toFixed(1)}°`,
            target: '≤ 1.5°',
            points: Math.round(scoreLinearRange(td.bankAngleDeg, 1.5, 12, 15)),
            maxPoints: 15,
            status: Math.abs(td.bankAngleDeg) > 10 ? 'critical' : 'nominal',
          },
          {
            id: 'heading',
            label: 'Heading Alignment',
            measured: `${Math.round(td.headingDeg)}° (${td.headingErrorDeg >= 0 ? '+' : ''}${td.headingErrorDeg.toFixed(1)}°)`,
            target: `${site.headingDeg}° (±2°)`,
            points: Math.round(scoreLinearRange(td.headingErrorDeg, 2, 15, 15)),
            maxPoints: 15,
            status: Math.abs(td.headingErrorDeg) > 8 ? 'critical' : 'nominal',
          },
        ]
      : [];

    return {
      total: isOverrun ? 18 : 0,
      grade: 'F',
      ratingTitle: isOverrun ? 'Runway Overrun' : 'Unsafe Impact',
      summary: reason,
      crashed: true,
      overrun: isOverrun,
      crashReason: reason,
      rolloutDistanceFt: td ? Math.max(0, (-state.z - -td.z) * M_TO_FT) : 0,
      elapsedTimeS,
      runwayCondition: state.runwayCondition,
      siteId: site.id,
      siteLabel: site.fullLabel,
      elevationFt: site.elevationFt,
      metrics,
    };
  }

  // 1. Vertical velocity (25 pts) — butter <= 2.5 ft/s, safe <= 9.6 ft/s
  const vPts = scoreLinearRange(td.verticalSpeedFps, 2.5, 12.5, 25);

  // 2. Horizontal velocity / KEAS (20 pts) — nominal STS touchdown 185–205 KEAS
  const hPts = scoreLinearRange(td.horizontalSpeedKeas - 195, 10, 55, 20);

  // 3. Touchdown location (25 pts): 15 pts along-track + 10 pts centerline
  const alongIdealDist = td.distancePastThresholdFt - 2250; // 1500..3000 ft ideal window
  const alongPts = scoreLinearRange(alongIdealDist, 750, 4200, 15);
  const crossPts = scoreLinearRange(td.centerlineOffsetFt, 15, 125, 10);
  const locPts = alongPts + crossPts;

  // 4. Bank angle at touchdown (15 pts)
  const bankPts = scoreLinearRange(td.bankAngleDeg, 1.5, 10.5, 15);

  // 5. Heading alignment (15 pts)
  const hdgPts = scoreLinearRange(td.headingErrorDeg, 2.0, 14.0, 15);

  const total = Math.round(vPts + hPts + locPts + bankPts + hdgPts);

  let grade: LandingScore['grade'] = 'F';
  let ratingTitle = 'Marginal Arrival';
  let summary = `Orbiter stopped safely on ${site.runwayName}. Review the 3D replay to tighten your energy management.`;

  if (total >= 93) {
    grade = 'S';
    ratingTitle = 'Commander Precision';
    summary = 'Textbook STS touchdown on centerline with minimal sink rate and balanced rollout energy.';
  } else if (total >= 83) {
    grade = 'A';
    ratingTitle = 'Nominal Touchdown';
    summary = `Clean approach and controlled flare straight into ${site.fullLabel}.`;
  } else if (total >= 70) {
    grade = 'B';
    ratingTitle = 'Qualified Arrival';
    summary = 'Safe Orbiter recovery within structural envelopes. Slight dispersion on flare or aimpoint.';
  } else if (total >= 55) {
    grade = 'C';
    ratingTitle = 'Firm Arrival';
    summary = 'Touchdown remained within limits, though sink rate, speed, or alignment drifted from target.';
  } else {
    grade = 'D';
    ratingTitle = 'Hard Landing';
    summary = 'Orbiter recovered intact, but maintenance inspection would be required after touchdown.';
  }

  const rolloutDistanceFt = Math.max(0, (-state.z - -td.z) * M_TO_FT);
  const sideLabel = Math.abs(td.centerlineOffsetFt) < 1 ? 'CL' : td.centerlineOffsetFt > 0 ? 'R' : 'L';

  const metrics: ScoreMetric[] = [
    {
      id: 'vertical',
      label: 'Vertical Velocity',
      measured: `${td.verticalSpeedFps.toFixed(1)} ft/s`,
      target: '≤ 2.5 ft/s',
      points: Math.round(vPts),
      maxPoints: 25,
      status: statusFromRatio(vPts / 25),
    },
    {
      id: 'horizontal',
      label: 'Horizontal Velocity',
      measured: `${Math.round(td.horizontalSpeedKeas)} KEAS`,
      target: '185–205 KEAS',
      points: Math.round(hPts),
      maxPoints: 20,
      status: statusFromRatio(hPts / 20),
    },
    {
      id: 'location',
      label: 'Touchdown Location',
      measured: `${Math.round(td.distancePastThresholdFt)} ft · ${Math.round(Math.abs(td.centerlineOffsetFt))} ft ${sideLabel}`,
      target: '1,500–3,000 ft · ±15 ft',
      points: Math.round(locPts),
      maxPoints: 25,
      status: statusFromRatio(locPts / 25),
    },
    {
      id: 'bank',
      label: 'Bank Angle',
      measured: `${Math.abs(td.bankAngleDeg).toFixed(1)}°`,
      target: '≤ 1.5°',
      points: Math.round(bankPts),
      maxPoints: 15,
      status: statusFromRatio(bankPts / 15),
    },
    {
      id: 'heading',
      label: 'Heading Alignment',
      measured: `${Math.round(td.headingDeg)}° (${td.headingErrorDeg >= 0 ? '+' : ''}${td.headingErrorDeg.toFixed(1)}°)`,
      target: `${site.headingDeg}° (±2°)`,
      points: Math.round(hdgPts),
      maxPoints: 15,
      status: statusFromRatio(hdgPts / 15),
    },
  ];

  return {
    total,
    grade,
    ratingTitle,
    summary,
    crashed: false,
    overrun: false,
    rolloutDistanceFt,
    elapsedTimeS,
    runwayCondition: state.runwayCondition,
    siteId: site.id,
    siteLabel: site.fullLabel,
    elevationFt: site.elevationFt,
    metrics,
  };
}

export function loadBestScore(): BestScoreRecord {
  if (typeof window === 'undefined') {
    return { bestTotal: 0, bestGrade: '—', totalLandings: 0, safeLandings: 0 };
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { bestTotal: 0, bestGrade: '—', totalLandings: 0, safeLandings: 0 };
    const parsed = JSON.parse(raw) as Partial<BestScoreRecord>;
    if (!parsed || typeof parsed !== 'object') {
      return { bestTotal: 0, bestGrade: '—', totalLandings: 0, safeLandings: 0 };
    }
    const safeNonNeg = (v: unknown, max = Infinity): number => {
      const n = typeof v === 'number' ? v : Number.NaN;
      return Number.isFinite(n) && n >= 0 ? Math.min(n, max) : 0;
    };
    return {
      bestTotal: safeNonNeg(parsed.bestTotal, 100),
      bestGrade: typeof parsed.bestGrade === 'string' && parsed.bestGrade.length > 0 ? parsed.bestGrade : '—',
      totalLandings: Math.floor(safeNonNeg(parsed.totalLandings)),
      safeLandings: Math.floor(safeNonNeg(parsed.safeLandings)),
    };
  } catch {
    return { bestTotal: 0, bestGrade: '—', totalLandings: 0, safeLandings: 0 };
  }
}

export function saveBestScore(score: LandingScore): BestScoreRecord {
  const prev = loadBestScore();
  const next: BestScoreRecord = {
    bestTotal: Math.max(prev.bestTotal, score.total),
    bestGrade: score.total >= prev.bestTotal ? score.grade : prev.bestGrade,
    totalLandings: prev.totalLandings + 1,
    safeLandings: prev.safeLandings + (score.crashed ? 0 : 1),
  };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
  }
  return next;
}
