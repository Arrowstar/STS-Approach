import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { ValidatedLeaderboardInput } from './leaderboard';
import {
  getLeaderboardEntryWithReplay,
  getSiteCounts,
  insertLeaderboardEntry,
  listLeaderboardEntries,
  openLeaderboardDb,
} from './leaderboardDb';
import { WEATHER_PRESETS, type ReplayFrame } from './types';

function makeSampleFrame(t: number, mainGearOnGround: boolean): ReplayFrame {
  return {
    t,
    x: 0,
    y: mainGearOnGround ? 4.2 : 28,
    z: mainGearOnGround ? -680 : 120,
    pitch: 0.1,
    yaw: 0,
    roll: 0,
    keas: 195,
    altFt: mainGearOnGround ? 0 : 78,
    sinkRateFps: mainGearOnGround ? 0 : 2.1,
    headingDeg: 150,
    gLoad: 1,
    speedbrake: 0.45,
    gearExtension: 1,
    chuteState: mainGearOnGround ? 1 : 0,
    elevonDeflection: 0.1,
    aileronDeflection: 0,
    rudderDeflection: 0,
    phase: mainGearOnGround ? 'ROLLOUT' : 'FLARE',
    distanceToThresholdFt: mainGearOnGround ? -2230 : 394,
    crossTrackErrorFt: 0,
    guidanceRollCmdDeg: 0,
    guidancePitchCmdDeg: 0,
    flightPathAngleDeg: mainGearOnGround ? 0 : -1.5,
    aoaDeg: 8.5,
    windSpeedKt: 6,
    windDirDeg: 135,
    groundSpeedKt: 195,
    mainGearOnGround,
    noseGearOnGround: mainGearOnGround,
    calloutText: mainGearOnGround ? 'TOUCHDOWN' : '50 FT',
  };
}

function makeEntryInput(overrides: Partial<ValidatedLeaderboardInput> = {}): ValidatedLeaderboardInput {
  return {
    pilotName: 'Pilot One',
    siteId: 'ksc15',
    startPoint: 'final',
    timeOfDay: 'day',
    weather: { ...WEATHER_PRESETS.fair.config },
    totalScore: 95,
    grade: 'S',
    ratingTitle: 'Commander Precision',
    summary: 'Clean touchdown.',
    crashed: false,
    overrun: false,
    rolloutDistanceFt: 7400,
    elapsedTimeS: 34.5,
    touchdownTime: 12.0,
    metrics: [
      {
        id: 'vertical',
        label: 'Vertical Velocity',
        measured: '2.0 ft/s',
        target: '≤ 2.5 ft/s',
        points: 25,
        maxPoints: 25,
        status: 'optimal',
      },
    ],
    replayFrames: [makeSampleFrame(0, false), makeSampleFrame(12, true)],
    ...overrides,
  };
}

test('leaderboardDb starts empty, purges legacy seed rows, ranks per site, and resists SQL injection', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sts-lb-test-'));
  const dbPath = path.join(tmpDir, 'leaderboard.sqlite');

  try {
    const db = openLeaderboardDb(dbPath);

    // Fresh database must contain zero placeholder entries
    const counts = getSiteCounts(db);
    assert.equal(counts.ksc15, 0);
    assert.equal(counts.ksc33, 0);
    assert.equal(counts.edw22, 0);
    assert.equal(counts.edw17, 0);
    assert.equal(counts.wssh23, 0);
    assert.equal(listLeaderboardEntries('ksc15', 20, db).length, 0);

    // Insert a legacy placeholder row (is_seed = 1) alongside a real pilot entry (is_seed = 0)
    const sample = makeEntryInput();
    const realUser = insertLeaderboardEntry(
      makeEntryInput({ pilotName: 'Real Pilot', totalScore: 88, grade: 'A', elapsedTimeS: 40 }),
      db
    );
    const seedRowResult = db
      .prepare(
        `
        INSERT INTO leaderboard_entries (
          site_id, pilot_name, total_score, grade, rating_title, summary,
          crashed, overrun, rollout_distance_ft, elapsed_time_s,
          start_point, time_of_day, weather_json, touchdown_time,
          metrics_json, frame_count, is_seed, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
        `
      )
      .run(
        sample.siteId,
        'Legacy Placeholder',
        100,
        'S',
        sample.ratingTitle,
        sample.summary,
        0,
        0,
        sample.rolloutDistanceFt,
        10,
        sample.startPoint,
        sample.timeOfDay,
        JSON.stringify(sample.weather),
        sample.touchdownTime,
        JSON.stringify(sample.metrics),
        sample.replayFrames.length,
        new Date().toISOString()
      );
    db.prepare(
      'INSERT INTO leaderboard_replays (entry_id, replay_frames_json) VALUES (?, ?)'
    ).run(Number(seedRowResult.lastInsertRowid), JSON.stringify(sample.replayFrames));
    db.close();

    // Re-opening must purge the placeholder row and its replay while preserving the real pilot entry
    const dbReopened = openLeaderboardDb(dbPath);
    assert.equal(getSiteCounts(dbReopened).ksc15, 1);
    assert.equal(getLeaderboardEntryWithReplay(Number(seedRowResult.lastInsertRowid), dbReopened), null);
    assert.equal(listLeaderboardEntries('ksc15', 20, dbReopened)[0].id, realUser.entry.id);

    // Insert a top-scoring entry with SQL-special characters in pilotName
    const maliciousName = "O'Brien; DROP TABLE leaderboard_entries;--";
    const inserted = insertLeaderboardEntry(
      makeEntryInput({
        pilotName: maliciousName,
        siteId: 'ksc15',
        totalScore: 100,
        grade: 'S',
        elapsedTimeS: 12.5,
      }),
      dbReopened
    );

    assert.equal(inserted.rank, 1);
    assert.equal(inserted.totalForSite, 2);
    assert.equal(inserted.entry.pilotName, maliciousName);
    assert.equal(inserted.entry.hasReplay, true);

    const kscList = listLeaderboardEntries('ksc15', 20, dbReopened);
    assert.equal(kscList.length, 2);
    assert.equal(kscList[0].id, inserted.entry.id);
    assert.equal(kscList[0].rank, 1);
    assert.ok(kscList[0].totalScore >= kscList[1].totalScore);

    // Other site remains empty
    assert.equal(listLeaderboardEntries('edw22', 20, dbReopened).length, 0);

    // Full replay loads on demand
    const withReplay = getLeaderboardEntryWithReplay(inserted.entry.id, dbReopened);
    assert.ok(withReplay);
    assert.equal(withReplay.replayFrames.length, sample.replayFrames.length);
    assert.equal(withReplay.pilotName, maliciousName);

    // Non-existent id returns null
    assert.equal(getLeaderboardEntryWithReplay(999999, dbReopened), null);

    dbReopened.close();
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
