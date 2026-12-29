import test from 'node:test';
import assert from 'node:assert/strict';
import { M_TO_FT, createInitialShuttleState } from './shuttlePhysics';
import { evaluateLandingScore, loadBestScore, saveBestScore } from './scoring';
import { WEATHER_PRESETS, type TouchdownSnapshot } from './types';

function makeStoppedState(tdOverrides: Partial<TouchdownSnapshot> = {}, finalZ = -2400) {
  const s = createInitialShuttleState('final', WEATHER_PRESETS.fair.config);
  s.time = 58.4;
  s.mainGearOnGround = true;
  s.noseGearOnGround = true;
  s.phase = 'STOPPED';
  s.crashed = false;
  s.z = finalZ;
  s.touchdown = {
    time: 48,
    distancePastThresholdFt: 2250,
    centerlineOffsetFt: 0,
    verticalSpeedFps: 1.5,
    horizontalSpeedKeas: 195,
    groundSpeedKt: 192,
    bankAngleDeg: 0.5,
    headingDeg: 150,
    headingErrorDeg: 0.5,
    pitchDeg: 9.5,
    onRunway: true,
    gearWasDown: true,
    x: 0,
    z: -686,
    ...tdOverrides,
  };
  return s;
}

function installMockWindow(storageMap: Map<string, string>, throwOnAccess = false) {
  const original = (globalThis as { window?: unknown }).window;
  const mockStorage = {
    getItem(key: string) {
      if (throwOnAccess) throw new Error('denied');
      return storageMap.get(key) ?? null;
    },
    setItem(key: string, value: string) {
      if (throwOnAccess) throw new Error('quota');
      storageMap.set(key, value);
    },
  };
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    writable: true,
    value: { localStorage: mockStorage },
  });
  return () => {
    if (original === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      Object.defineProperty(globalThis, 'window', {
        configurable: true,
        writable: true,
        value: original,
      });
    }
  };
}

test('Perfect touchdown scores 100/100 S grade with optimal metrics and CL label', () => {
  const s = makeStoppedState({ centerlineOffsetFt: 0.4 });
  const score = evaluateLandingScore(s);
  assert.equal(score.total, 100);
  assert.equal(score.grade, 'S');
  assert.equal(score.crashed, false);
  assert.equal(score.overrun, false);
  assert.equal(score.metrics.length, 5);
  assert.ok(score.metrics.every((m) => m.status === 'optimal'));
  assert.ok(score.metrics.find((m) => m.id === 'location')?.measured.includes('CL'));
  assert.ok(Math.abs(score.rolloutDistanceFt - (2400 - 686) * M_TO_FT) < 1);
  assert.equal(score.elapsedTimeS, 58.4);
});

test('Safe landing grades step cleanly through S, A, B, C, and D', () => {
  // Grade A (83-92): slightly firm sink rate (~5.5 ft/s) and small drift
  const aScore = evaluateLandingScore(
    makeStoppedState({ verticalSpeedFps: 6.0, horizontalSpeedKeas: 208, centerlineOffsetFt: 35 })
  );
  assert.equal(aScore.grade, 'A', `Expected A, got ${aScore.grade} (${aScore.total})`);

  // Grade B (70-82)
  const bScore = evaluateLandingScore(
    makeStoppedState({ verticalSpeedFps: 7.5, horizontalSpeedKeas: 215, centerlineOffsetFt: -55, bankAngleDeg: 4.5 })
  );
  assert.equal(bScore.grade, 'B', `Expected B, got ${bScore.grade} (${bScore.total})`);
  assert.ok(bScore.metrics.find((m) => m.id === 'location')?.measured.includes('L'));

  // Grade C (55-69)
  const cScore = evaluateLandingScore(
    makeStoppedState({
      verticalSpeedFps: 8.5,
      horizontalSpeedKeas: 225,
      centerlineOffsetFt: 70,
      bankAngleDeg: 5.5,
      headingErrorDeg: 6.0,
    })
  );
  assert.equal(cScore.grade, 'C', `Expected C, got ${cScore.grade} (${cScore.total})`);
  assert.ok(cScore.metrics.find((m) => m.id === 'location')?.measured.includes('R'));

  // Grade D (< 55)
  const dScore = evaluateLandingScore(
    makeStoppedState({
      distancePastThresholdFt: 5200,
      centerlineOffsetFt: 95,
      verticalSpeedFps: 8.8,
      horizontalSpeedKeas: 228,
      bankAngleDeg: 6.2,
      headingErrorDeg: 8.0,
    })
  );
  assert.equal(dScore.grade, 'D', `Expected D, got ${dScore.grade} (${dScore.total})`);
  assert.ok(dScore.total < 55);
});

test('Zero-point worst-case safe landing never goes negative', () => {
  const s = makeStoppedState({
    verticalSpeedFps: 20,
    horizontalSpeedKeas: 320,
    distancePastThresholdFt: 9000,
    centerlineOffsetFt: 300,
    bankAngleDeg: 25,
    headingErrorDeg: 40,
  });
  const score = evaluateLandingScore(s);
  assert.equal(score.total, 0);
  assert.equal(score.grade, 'D');
  assert.ok(score.metrics.every((m) => m.points === 0 && m.status === 'critical'));
});

test('Crash with touchdown, without touchdown, runway overrun, and lateral excursion', () => {
  // Crash with touchdown
  const sImpact = makeStoppedState({ verticalSpeedFps: 18.2, onRunway: true });
  sImpact.crashed = true;
  sImpact.phase = 'CRASHED';
  sImpact.crashReason = 'Excessive vertical velocity (18.2 ft/s). Structural limit exceeded.';
  const impactScore = evaluateLandingScore(sImpact);
  assert.equal(impactScore.grade, 'F');
  assert.equal(impactScore.crashed, true);
  assert.equal(impactScore.overrun, false);
  assert.equal(impactScore.total, 0);
  assert.equal(impactScore.metrics.length, 5);
  assert.equal(impactScore.metrics.find((m) => m.id === 'vertical')?.status, 'critical');
  assert.equal(impactScore.metrics.find((m) => m.id === 'vertical')?.target, '≤ 2.5 ft/s');
  assert.equal(impactScore.metrics.find((m) => m.id === 'horizontal')?.label, 'Horizontal Velocity');

  // Crash without touchdown record
  const sNoTd = createInitialShuttleState('final', WEATHER_PRESETS.fair.config);
  sNoTd.crashed = true;
  sNoTd.touchdown = null;
  const noTdScore = evaluateLandingScore(sNoTd);
  assert.equal(noTdScore.grade, 'F');
  assert.equal(noTdScore.total, 0);
  assert.equal(noTdScore.metrics.length, 0);
  assert.equal(noTdScore.rolloutDistanceFt, 0);

  // Runway overrun
  const sOverrun = makeStoppedState({ onRunway: true }, -4950);
  sOverrun.crashed = true;
  sOverrun.crashReason = 'Runway overrun — failed to stop within KSC Runway 15.';
  const overrunScore = evaluateLandingScore(sOverrun);
  assert.equal(overrunScore.grade, 'F');
  assert.equal(overrunScore.overrun, true);
  assert.equal(overrunScore.total, 18);
  assert.equal(overrunScore.ratingTitle, 'Runway Overrun');

  // Lateral excursion
  const sExcursion = makeStoppedState({ onRunway: false }, -2500);
  sExcursion.crashed = true;
  sExcursion.crashReason = 'Runway lateral excursion — departed paved surface.';
  const excursionScore = evaluateLandingScore(sExcursion);
  assert.equal(excursionScore.grade, 'F');
  assert.equal(excursionScore.overrun, true);
  assert.equal(excursionScore.total, 18);
  assert.equal(excursionScore.metrics.find((m) => m.id === 'location')?.points, 0);
});

test('loadBestScore and saveBestScore track bests, counts, and sanitize corrupt storage', () => {
  const store = new Map<string, string>();
  const restore = installMockWindow(store);
  try {
    assert.deepEqual(loadBestScore(), {
      bestTotal: 0,
      bestGrade: '—',
      totalLandings: 0,
      safeLandings: 0,
    });

    const sA = evaluateLandingScore(makeStoppedState({ verticalSpeedFps: 5.5 }));
    const afterFirst = saveBestScore(sA);
    assert.equal(afterFirst.totalLandings, 1);
    assert.equal(afterFirst.safeLandings, 1);
    assert.equal(afterFirst.bestTotal, sA.total);
    assert.equal(afterFirst.bestGrade, sA.grade);

    // Lower score does not overwrite bestTotal or bestGrade, but increments totalLandings
    const sCrash = evaluateLandingScore({ ...makeStoppedState(), crashed: true });
    const afterCrash = saveBestScore(sCrash);
    assert.equal(afterCrash.totalLandings, 2);
    assert.equal(afterCrash.safeLandings, 1);
    assert.equal(afterCrash.bestTotal, sA.total);
    assert.equal(afterCrash.bestGrade, sA.grade);

    // Higher score updates best
    const sPerfect = evaluateLandingScore(makeStoppedState());
    const afterPerfect = saveBestScore(sPerfect);
    assert.equal(afterPerfect.totalLandings, 3);
    assert.equal(afterPerfect.safeLandings, 2);
    assert.equal(afterPerfect.bestTotal, 100);
    assert.equal(afterPerfect.bestGrade, 'S');

    // Corrupt / out-of-range storage sanitization
    store.set('sts_approach_best_v1', '{invalid');
    assert.equal(loadBestScore().bestTotal, 0);

    store.set(
      'sts_approach_best_v1',
      JSON.stringify({ bestTotal: 999, bestGrade: '', totalLandings: -4, safeLandings: 2.9 })
    );
    const sanitized = loadBestScore();
    assert.equal(sanitized.bestTotal, 100);
    assert.equal(sanitized.bestGrade, '—');
    assert.equal(sanitized.totalLandings, 0);
    assert.equal(sanitized.safeLandings, 2);

    store.set('sts_approach_best_v1', 'null');
    assert.equal(loadBestScore().bestGrade, '—');
  } finally {
    restore();
  }
});

test('saveBestScore survives storage errors without throwing', () => {
  const restore = installMockWindow(new Map(), true);
  try {
    const score = evaluateLandingScore(makeStoppedState());
    const saved = saveBestScore(score);
    assert.equal(saved.bestTotal, score.total);
    assert.equal(saved.totalLandings, 1);
  } finally {
    restore();
  }
});
