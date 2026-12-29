import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_PILOT_NAME_LENGTH,
  downsampleReplayFrames,
  validateLeaderboardSubmission,
  validatePilotName,
} from './leaderboard';
import { WEATHER_PRESETS, type ReplayFrame } from './types';

function makeFrame(t: number, mainGearOnGround = false, chuteState = 0): ReplayFrame {
  return {
    t,
    x: 0,
    y: mainGearOnGround ? 4.2 : Math.max(4.2, 100 - t * 5),
    z: -t * 80,
    pitch: 0.05,
    yaw: 0,
    roll: 0,
    keas: 195,
    altFt: mainGearOnGround ? 0 : Math.max(0, (100 - t * 5 - 4.2) * 3.28),
    sinkRateFps: mainGearOnGround ? 0 : 12,
    headingDeg: 150,
    gLoad: 1,
    speedbrake: 0.5,
    gearExtension: 1,
    chuteState,
    elevonDeflection: 0,
    aileronDeflection: 0,
    rudderDeflection: 0,
    phase: mainGearOnGround ? 'ROLLOUT' : 'IGS',
    distanceToThresholdFt: -t * 260,
    crossTrackErrorFt: 0,
    guidanceRollCmdDeg: 0,
    guidancePitchCmdDeg: 0,
    flightPathAngleDeg: mainGearOnGround ? 0 : -4,
    aoaDeg: 8,
    windSpeedKt: 6,
    windDirDeg: 135,
    groundSpeedKt: 195,
    mainGearOnGround,
    noseGearOnGround: mainGearOnGround,
    calloutText: '',
  };
}

test('validatePilotName trims whitespace, strips control chars, and enforces bounds', () => {
  assert.deepEqual(validatePilotName('   '), { ok: false, error: 'Please enter a pilot name.' });
  assert.deepEqual(validatePilotName(null), { ok: false, error: 'Please enter a pilot name.' });
  assert.deepEqual(validatePilotName('  CDR.   A.\u0007 Harden  '), {
    ok: true,
    value: 'CDR. A. Harden',
  });
  const tooLong = 'X'.repeat(MAX_PILOT_NAME_LENGTH + 1);
  assert.equal(validatePilotName(tooLong).ok, false);
});

test('downsampleReplayFrames preserves first, last, touchdown, and chute frames', () => {
  const frames: ReplayFrame[] = [];
  for (let i = 0; i < 200; i++) {
    frames.push(makeFrame(i * 0.25, i >= 73, i >= 91 ? 1 : 0));
  }
  const sampled = downsampleReplayFrames(frames, 25);
  assert.equal(sampled.length, 25);
  assert.equal(sampled[0].t, frames[0].t);
  assert.equal(sampled[sampled.length - 1].t, frames[frames.length - 1].t);
  assert.ok(sampled.some((f) => f.t === frames[73].t && f.mainGearOnGround));
  assert.ok(sampled.some((f) => f.t === frames[91].t && f.chuteState === 1));
  for (let i = 1; i < sampled.length; i++) {
    assert.ok(sampled[i].t > sampled[i - 1].t, 'timestamps must remain strictly ascending');
  }
});

test('validateLeaderboardSubmission sanitizes scores, metrics, weather, and rejects invalid site', () => {
  const badSite = validateLeaderboardSubmission({
    pilotName: 'Test',
    siteId: 'mars99',
    score: { total: 90, grade: 'A', metrics: [] },
  });
  assert.equal(badSite.ok, false);

  const valid = validateLeaderboardSubmission({
    pilotName: '  PLT. K. Vance  ',
    siteId: 'edw22',
    startPoint: 'hac',
    timeOfDay: 'dusk',
    weather: { ...WEATHER_PRESETS.crosswind.config, windSpeedKt: 999 },
    touchdownTime: 10.5,
    score: {
      total: 104,
      grade: 'S',
      ratingTitle: 'Commander Precision',
      summary: 'Clean touchdown.',
      crashed: false,
      overrun: false,
      rolloutDistanceFt: 7200,
      elapsedTimeS: 44.2,
      metrics: [
        {
          id: 'vertical',
          label: 'Vertical Velocity',
          measured: '1.8 ft/s',
          target: '≤ 2.5 ft/s',
          points: 99,
          maxPoints: 25,
          status: 'optimal',
        },
      ],
    },
    replayFrames: [makeFrame(0), makeFrame(10.5, true), makeFrame(20, true, 1)],
  });

  assert.equal(valid.ok, true);
  if (!valid.ok) return;
  assert.equal(valid.value.pilotName, 'PLT. K. Vance');
  assert.equal(valid.value.totalScore, 100);
  assert.equal(valid.value.weather.windSpeedKt, 60);
  assert.equal(valid.value.metrics[0].points, 25);
  assert.equal(valid.value.replayFrames.length, 3);
  assert.equal(valid.value.touchdownTime, 10.5);
});
