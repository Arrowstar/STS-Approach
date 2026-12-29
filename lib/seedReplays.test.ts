import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSeedLeaderboardEntries } from './seedReplays';
import { LANDING_SITE_LIST } from './sites';
import { validateLeaderboardSubmission } from './leaderboard';

test('seed leaderboard entries cover every landing site with valid replays and exact scores', () => {
  const seeds = buildSeedLeaderboardEntries();
  assert.equal(seeds.length, LANDING_SITE_LIST.length * 3);

  for (const site of LANDING_SITE_LIST) {
    const forSite = seeds.filter((s) => s.siteId === site.id);
    assert.equal(forSite.length, 3, `expected 3 seed entries for ${site.id}`);
  }

  for (const entry of seeds) {
    assert.ok(entry.replayFrames.length > 50, `${entry.pilotName} replay should be detailed`);
    assert.equal(entry.metrics.length, 5, `${entry.pilotName} should have 5 score metrics`);
    const metricSum = entry.metrics.reduce((acc, m) => acc + m.points, 0);
    assert.ok(
      Math.abs(metricSum - entry.totalScore) <= 2,
      `metric sum ${metricSum} should match total ${entry.totalScore} for ${entry.pilotName}`
    );

    const tdFrame = entry.replayFrames.find((f) => f.mainGearOnGround);
    assert.ok(tdFrame, `${entry.pilotName} replay must include touchdown frame`);
    assert.equal(entry.touchdownTime, tdFrame.t);

    for (let i = 1; i < entry.replayFrames.length; i++) {
      assert.ok(
        entry.replayFrames[i].t > entry.replayFrames[i - 1].t,
        'seed replay timestamps must be strictly ascending'
      );
    }

    const check = validateLeaderboardSubmission({
      pilotName: entry.pilotName,
      siteId: entry.siteId,
      startPoint: entry.startPoint,
      timeOfDay: entry.timeOfDay,
      weather: entry.weather,
      touchdownTime: entry.touchdownTime,
      score: {
        total: entry.totalScore,
        grade: entry.grade,
        ratingTitle: entry.ratingTitle,
        summary: entry.summary,
        crashed: entry.crashed,
        overrun: entry.overrun,
        rolloutDistanceFt: entry.rolloutDistanceFt,
        elapsedTimeS: entry.elapsedTimeS,
        metrics: entry.metrics,
      },
      replayFrames: entry.replayFrames,
    });
    assert.equal(check.ok, true, `seed entry ${entry.pilotName} failed validation`);
  }
});
