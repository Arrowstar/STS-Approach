import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GEAR_HEIGHT_M,
  HAC_CENTER_Z,
  MAX_SAFE_BANK_DEG,
  M_TO_FT,
  RUNWAY_HALF_WIDTH_M,
  RUNWAY_HEADING_DEG,
  RUNWAY_LENGTH_M,
  RUNWAY_OVERRUN_M,
  TARGET_TOUCHDOWN_Z,
  airDensityAtAltitude,
  buildApproachPathPoints,
  clamp,
  computeAerodynamicAngles,
  computeBodyAxes,
  computeGroundEffect,
  computeLiftCoefficient,
  computeShuttleAero,
  computeWindVector,
  createInitialShuttleState,
  isWithinRunwaySurface,
  keasToTas,
  nominalAltitudeForTrackDist,
  normalizeHeading,
  shortestAngleDiffDeg,
  snapshotReplayFrame,
  solveAoAForLift,
  speedOfSoundAtAltitude,
  stepShuttlePhysics,
  tasToKeas,
  updateGuidance,
} from './shuttlePhysics';
import { WEATHER_PRESETS, type ControlInput, type WeatherConfig } from './types';

const CALM_WEATHER: WeatherConfig = {
  preset: 'custom',
  cloudCover: 0,
  windSpeedKt: 0,
  windDirectionDeg: RUNWAY_HEADING_DEG,
  gustIntensityKt: 0,
  visibilityNm: 15,
  precipitation: 0,
  runwayCondition: 'dry',
};

const NEUTRAL_INPUT: ControlInput = {
  pitch: 0,
  roll: 0,
  yaw: 0,
  speedbrake: 0.3,
  gearDown: false,
  chuteDeployed: false,
  brakes: 0,
};

test('Math helpers clamp, normalize headings, and compute shortest angle differences', () => {
  assert.equal(clamp(5, 0, 10), 5);
  assert.equal(clamp(-2, 0, 10), 0);
  assert.equal(clamp(15, 0, 10), 10);

  assert.equal(normalizeHeading(0), 0);
  assert.equal(normalizeHeading(360), 0);
  assert.equal(normalizeHeading(-10), 350);
  assert.equal(normalizeHeading(725), 5);

  assert.equal(shortestAngleDiffDeg(10, 350), 20);
  assert.equal(shortestAngleDiffDeg(350, 10), -20);
  assert.equal(shortestAngleDiffDeg(150, 150), 0);
  assert.equal(Math.abs(shortestAngleDiffDeg(0, 180)), 180);
});

test('ISA atmosphere, speed of sound, and KEAS/TAS conversions are accurate and clamped', () => {
  const rho0 = airDensityAtAltitude(0);
  const rhoNeg = airDensityAtAltitude(-500);
  const rhoHigh = airDensityAtAltitude(4000);
  const rhoTropo = airDensityAtAltitude(11000);
  const rhoAbove = airDensityAtAltitude(25000);
  assert.equal(rhoNeg, rho0);
  assert.ok(rho0 > rhoHigh && rhoHigh > rhoTropo);
  assert.equal(rhoAbove, rhoTropo);

  assert.ok(speedOfSoundAtAltitude(0) > 340);
  assert.ok(speedOfSoundAtAltitude(10000) < speedOfSoundAtAltitude(0));
  assert.equal(speedOfSoundAtAltitude(20000), speedOfSoundAtAltitude(11000));

  const tas = keasToTas(290, 3500);
  assert.ok(tas > 290 * 0.51444, 'TAS should exceed EAS at altitude');
  assert.ok(Math.abs(tasToKeas(tas, 3500) - 290) < 0.01);
});

test('Wind vector directions, shear, and gusts behave physically relative to Runway 15', () => {
  const headwind: WeatherConfig = { ...CALM_WEATHER, windSpeedKt: 20, windDirectionDeg: 150 };
  const hw = computeWindVector(headwind, 500, 0);
  assert.ok(Math.abs(hw.wx) < 0.1);
  assert.ok(hw.wz > 8, 'Headwind from 150 blows toward +Z');

  const tailwind = computeWindVector({ ...headwind, windDirectionDeg: 330 }, 500, 0);
  assert.ok(tailwind.wz < -8, 'Tailwind from 330 blows toward -Z');

  const rightCross = computeWindVector({ ...headwind, windDirectionDeg: 240 }, 500, 0);
  assert.ok(rightCross.wx < -8, 'Wind from right (240) blows toward -X');

  const leftCross = computeWindVector({ ...headwind, windDirectionDeg: 60 }, 500, 0);
  assert.ok(leftCross.wx > 8, 'Wind from left (60) blows toward +X');

  const lowAlt = computeWindVector(headwind, 10, 0);
  assert.ok(lowAlt.speedKt < hw.speedKt, 'Boundary layer shear reduces wind near surface');

  const gusty = computeWindVector({ ...headwind, gustIntensityKt: 16 }, 500, 1.0);
  assert.ok(gusty.speedKt >= hw.speedKt);
});

test('nominalAltitudeForTrackDist transitions continuously across all approach phases', () => {
  const hac = nominalAltitudeForTrackDist(HAC_CENTER_Z + 500);
  const ogs = nominalAltitudeForTrackDist(HAC_CENTER_Z - 100);
  const preFlare = nominalAltitudeForTrackDist(2000);
  const igs = nominalAltitudeForTrackDist(500);
  const flare = nominalAltitudeForTrackDist(-300);
  const td = nominalAltitudeForTrackDist(TARGET_TOUCHDOWN_Z);

  assert.equal(hac.phase, 'HAC');
  assert.equal(ogs.phase, 'OGS');
  assert.equal(preFlare.phase, 'PRE_FLARE');
  assert.equal(igs.phase, 'IGS');
  assert.equal(flare.phase, 'FLARE');
  assert.ok(hac.altM > ogs.altM && ogs.altM > preFlare.altM && preFlare.altM > igs.altM && igs.altM > flare.altM);
  assert.equal(td.altM, GEAR_HEIGHT_M);
});

test('buildApproachPathPoints starts on HAC arc and terminates at target touchdown point', () => {
  const pts = buildApproachPathPoints();
  assert.equal(pts.length, 33 + 36);
  assert.equal(pts[0].phase, 'HAC');
  assert.ok(pts[0].x > 0 && pts[0].z > HAC_CENTER_Z);
  const last = pts[pts.length - 1];
  assert.equal(last.x, 0);
  assert.equal(last.z, TARGET_TOUCHDOWN_Z);
  assert.equal(last.y, GEAR_HEIGHT_M);
});

test('isWithinRunwaySurface enforces paved length and width bounds', () => {
  assert.equal(isWithinRunwaySurface(0, 0), true);
  assert.equal(isWithinRunwaySurface(RUNWAY_HALF_WIDTH_M, -RUNWAY_LENGTH_M), true);
  assert.equal(isWithinRunwaySurface(RUNWAY_HALF_WIDTH_M + 1, -1000), false);
  assert.equal(isWithinRunwaySurface(0, 41), false);
  assert.equal(isWithinRunwaySurface(0, -RUNWAY_LENGTH_M - 31), false);
});

test('stepShuttlePhysics ignores invalid dt and freezes crashed or stopped states', () => {
  const s = createInitialShuttleState('final', CALM_WEATHER);
  const initialTime = s.time;
  stepShuttlePhysics(s, NEUTRAL_INPUT, CALM_WEATHER, 0);
  stepShuttlePhysics(s, NEUTRAL_INPUT, CALM_WEATHER, -0.1);
  stepShuttlePhysics(s, NEUTRAL_INPUT, CALM_WEATHER, Number.NaN);
  assert.equal(s.time, initialTime);

  s.crashed = true;
  stepShuttlePhysics(s, NEUTRAL_INPUT, CALM_WEATHER, 0.02);
  assert.equal(s.time, initialTime);

  s.crashed = false;
  s.phase = 'STOPPED';
  stepShuttlePhysics(s, NEUTRAL_INPUT, CALM_WEATHER, 0.02);
  assert.equal(s.time, initialTime);
});

test('Final approach start glides stably hands-off without instant stall', () => {
  const state = createInitialShuttleState('final', WEATHER_PRESETS.fair.config);
  assert.equal(state.x, 0);
  assert.equal(Math.round(state.headingDeg), 150);
  assert.equal(state.phase, 'OGS');

  const startAlt = state.y;
  const startZ = state.z;
  for (let i = 0; i < 120; i++) {
    stepShuttlePhysics(state, { ...NEUTRAL_INPUT, speedbrake: 0.35 }, WEATHER_PRESETS.fair.config, 0.025);
  }
  assert.ok(state.y < startAlt);
  assert.ok(state.z < startZ);
  assert.ok(!state.crashed);
  assert.ok(state.keas > 180 && state.keas < 360);
});

test('HAC start establishes right bank and turns toward Runway 15 centerline', () => {
  const state = createInitialShuttleState('hac', WEATHER_PRESETS.fair.config);
  assert.equal(state.phase, 'HAC');
  assert.ok(state.x > 0);
  assert.ok(state.roll > 0.3);

  const startX = state.x;
  for (let i = 0; i < 200; i++) {
    stepShuttlePhysics(state, { ...NEUTRAL_INPUT, speedbrake: 0.25 }, WEATHER_PRESETS.fair.config, 0.025);
  }
  assert.ok(state.x < startX);
  assert.ok(!state.crashed);
});

test('Airborne rudder direction matches ground steering (KeyQ=-1 left, KeyE=+1 right)', () => {
  const airLeft = createInitialShuttleState('final', CALM_WEATHER);
  const airRight = createInitialShuttleState('final', CALM_WEATHER);
  for (let i = 0; i < 90; i++) {
    stepShuttlePhysics(airLeft, { ...NEUTRAL_INPUT, yaw: -1 }, CALM_WEATHER, 1 / 60);
    stepShuttlePhysics(airRight, { ...NEUTRAL_INPUT, yaw: 1 }, CALM_WEATHER, 1 / 60);
  }
  assert.ok(airLeft.headingDeg < 150, `Left rudder (yaw=-1) must decrease heading, got ${airLeft.headingDeg}`);
  assert.ok(airRight.headingDeg > 150, `Right rudder (yaw=+1) must increase heading, got ${airRight.headingDeg}`);

  // Ground steering matches same sign convention
  const gndLeft = createInitialShuttleState('final', CALM_WEATHER);
  gndLeft.y = GEAR_HEIGHT_M;
  gndLeft.z = -500;
  gndLeft.vx = 0;
  gndLeft.vy = 0;
  gndLeft.vz = -50;
  gndLeft.pitch = 0;
  gndLeft.mainGearOnGround = true;
  gndLeft.noseGearOnGround = true;
  gndLeft.gearExtension = 1;
  gndLeft.gearDownCommand = true;
  stepShuttlePhysics(gndLeft, { ...NEUTRAL_INPUT, yaw: -1 }, CALM_WEATHER, 0.05);
  assert.ok(gndLeft.headingDeg < 150, `Ground left steer (yaw=-1) must decrease heading, got ${gndLeft.headingDeg}`);
});

test('Crosswind from right pushes Shuttle left (-X) instead of fighting the wind', () => {
  const rightCross: WeatherConfig = {
    ...CALM_WEATHER,
    windSpeedKt: 25,
    windDirectionDeg: 240,
  };
  const s = createInitialShuttleState('final', rightCross);
  for (let i = 0; i < 600; i++) {
    stepShuttlePhysics(s, NEUTRAL_INPUT, rightCross, 1 / 60);
  }
  assert.ok(s.x < -50, `Expected significant leftward drift from 25kt right crosswind, got x=${s.x}`);
  assert.ok(s.headingDeg > 150, 'Weathercocking should gently turn nose right into the wind');
});

test('Gear deployment is one-way and drag chute deploys under 15m and auto-jettisons below 55 kt', () => {
  const s = createInitialShuttleState('final', CALM_WEATHER);
  s.y = GEAR_HEIGHT_M;
  s.z = -500;
  s.vx = 0;
  s.vy = 0;
  s.vz = -95;
  s.pitch = 0;
  s.mainGearOnGround = true;
  s.noseGearOnGround = true;
  s.gearExtension = 0;
  s.gearDownCommand = false;

  // Gear latches down even after input returns false
  stepShuttlePhysics(s, { ...NEUTRAL_INPUT, gearDown: true, chuteDeployed: true }, CALM_WEATHER, 0.05);
  assert.equal(s.gearDownCommand, true);
  assert.equal(s.chuteDeployedCommand, true);
  for (let i = 0; i < 60; i++) {
    stepShuttlePhysics(s, { ...NEUTRAL_INPUT, gearDown: false, chuteDeployed: false }, CALM_WEATHER, 0.05);
  }
  assert.equal(s.gearExtension, 1);
  assert.equal(s.chuteState, 1, 'Chute fully inflates while fast');

  // Brake to wheel stop -> chute auto-jettisons below 55 kt and phase becomes STOPPED
  for (let i = 0; i < 600 && s.phase !== 'STOPPED'; i++) {
    stepShuttlePhysics(
      s,
      { ...NEUTRAL_INPUT, speedbrake: 1, gearDown: true, chuteDeployed: true, brakes: 1 },
      CALM_WEATHER,
      0.05
    );
  }
  assert.equal(s.chuteJettisoned, true);
  assert.equal(s.chuteState, 2);
  assert.equal(s.phase, 'STOPPED');
  assert.equal(s.groundSpeedKt, 0);
  assert.ok(Object.is(s.sinkRateFps, 0), 'sinkRateFps must not be -0');
});

test('Speedbrake and drag chute significantly increase deceleration during rollout', () => {
  const s1 = createInitialShuttleState('final', WEATHER_PRESETS.fair.config);
  s1.x = 0;
  s1.y = GEAR_HEIGHT_M;
  s1.z = -500;
  s1.vx = 0;
  s1.vy = 0;
  s1.vz = -100;
  s1.pitch = 0.02;
  s1.yaw = 0;
  s1.roll = 0;
  s1.gearExtension = 1;
  s1.gearDownCommand = true;
  s1.mainGearOnGround = true;
  s1.noseGearOnGround = true;
  s1.phase = 'ROLLOUT';

  const s2 = structuredClone(s1);
  for (let i = 0; i < 240; i++) {
    stepShuttlePhysics(s1, { ...NEUTRAL_INPUT, speedbrake: 0, gearDown: true }, WEATHER_PRESETS.fair.config, 0.025);
    stepShuttlePhysics(
      s2,
      { ...NEUTRAL_INPUT, speedbrake: 1, gearDown: true, chuteDeployed: true, brakes: 1 },
      WEATHER_PRESETS.fair.config,
      0.025
    );
  }
  assert.ok(s2.groundSpeedKt < s1.groundSpeedKt - 45);
});

test('Touchdown crash detection covers belly landing, excessive sink, wingstrike, short, off-runway, and beyond-overrun', () => {
  const makeApproachNearGround = (overrides: Partial<ReturnType<typeof createInitialShuttleState>>) => {
    const s = createInitialShuttleState('final', CALM_WEATHER);
    Object.assign(s, {
      x: 0,
      y: GEAR_HEIGHT_M + 0.05,
      z: -600,
      vx: 0,
      vy: -1.5,
      vz: -98,
      pitch: 0.1,
      roll: 0,
      yaw: 0,
      gearExtension: 1,
      gearDownCommand: true,
      ...overrides,
    });
    return s;
  };

  // Belly landing
  const belly = makeApproachNearGround({ gearExtension: 0, gearDownCommand: false });
  stepShuttlePhysics(belly, NEUTRAL_INPUT, CALM_WEATHER, 0.05);
  assert.equal(belly.crashed, true);
  assert.ok(belly.crashReason?.toLowerCase().includes('gear'));
  assert.ok(Object.is(belly.sinkRateFps, 0));

  // Hard sink (> 15 ft/s)
  const hard = makeApproachNearGround({ vy: -6.5 });
  stepShuttlePhysics(hard, { ...NEUTRAL_INPUT, gearDown: true }, CALM_WEATHER, 0.05);
  assert.equal(hard.crashed, true);
  assert.ok(hard.crashReason?.toLowerCase().includes('vertical velocity'));
  assert.ok(hard.touchdown!.verticalSpeedFps * M_TO_FT > 0);

  // Wingstrike
  const wing = makeApproachNearGround({ roll: (MAX_SAFE_BANK_DEG + 6) * (Math.PI / 180) });
  stepShuttlePhysics(wing, { ...NEUTRAL_INPUT, gearDown: true }, CALM_WEATHER, 0.05);
  assert.equal(wing.crashed, true);
  assert.ok(wing.crashReason?.toLowerCase().includes('wingstrike'));

  // Short of threshold
  const short = makeApproachNearGround({ z: 250 });
  stepShuttlePhysics(short, { ...NEUTRAL_INPUT, gearDown: true }, CALM_WEATHER, 0.05);
  assert.equal(short.crashed, true);
  assert.ok(short.crashReason?.toLowerCase().includes('short'));

  // Off runway centerline
  const offCl = makeApproachNearGround({ x: RUNWAY_HALF_WIDTH_M + 40 });
  stepShuttlePhysics(offCl, { ...NEUTRAL_INPUT, gearDown: true }, CALM_WEATHER, 0.05);
  assert.equal(offCl.crashed, true);
  assert.ok(offCl.crashReason?.toLowerCase().includes('off runway'));

  // Beyond overrun immediately flags crash on touchdown tick
  const long = makeApproachNearGround({ z: -RUNWAY_LENGTH_M - RUNWAY_OVERRUN_M - 50 });
  stepShuttlePhysics(long, { ...NEUTRAL_INPUT, gearDown: true }, CALM_WEATHER, 0.05);
  assert.equal(long.crashed, true);
  assert.ok(long.crashReason?.toLowerCase().includes('overrun'));
});

test('Rollout triggers overrun and lateral excursion crashes when departing paved limits', () => {
  const overrun = createInitialShuttleState('final', CALM_WEATHER);
  Object.assign(overrun, {
    x: 0,
    y: GEAR_HEIGHT_M,
    z: -RUNWAY_LENGTH_M - RUNWAY_OVERRUN_M - 1,
    vx: 0,
    vy: 0,
    vz: -40,
    pitch: 0,
    mainGearOnGround: true,
    noseGearOnGround: true,
    gearExtension: 1,
    touchdown: {
      time: 40,
      distancePastThresholdFt: 2000,
      centerlineOffsetFt: 0,
      verticalSpeedFps: 2,
      horizontalSpeedKeas: 195,
      groundSpeedKt: 195,
      bankAngleDeg: 0,
      headingDeg: 150,
      headingErrorDeg: 0,
      pitchDeg: 8,
      onRunway: true,
      gearWasDown: true,
      x: 0,
      z: -610,
    },
  });
  stepShuttlePhysics(overrun, NEUTRAL_INPUT, CALM_WEATHER, 0.05);
  assert.equal(overrun.crashed, true);
  assert.ok(overrun.crashReason?.toLowerCase().includes('overrun'));
  assert.equal(overrun.touchdown?.crashReason, overrun.crashReason);

  const excursion = structuredClone(overrun);
  excursion.crashed = false;
  excursion.crashReason = undefined;
  excursion.phase = 'ROLLOUT';
  excursion.z = -2000;
  excursion.x = RUNWAY_HALF_WIDTH_M + 120;
  stepShuttlePhysics(excursion, NEUTRAL_INPUT, CALM_WEATHER, 0.05);
  assert.equal(excursion.crashed, true);
  assert.ok(excursion.crashReason?.toLowerCase().includes('excursion'));
});

test('updateGuidance steers back to centerline and snapshotReplayFrame copies key telemetry', () => {
  const rightOfCl = createInitialShuttleState('final', CALM_WEATHER);
  rightOfCl.x = 200;
  updateGuidance(rightOfCl);
  assert.ok(rightOfCl.guidanceRollCmdDeg < 0, 'Should command left bank when right of centerline');
  assert.ok(rightOfCl.guidanceCrossTrackDeg < 0);

  const leftOfCl = createInitialShuttleState('final', CALM_WEATHER);
  leftOfCl.x = -200;
  updateGuidance(leftOfCl);
  assert.ok(leftOfCl.guidanceRollCmdDeg > 0, 'Should command right bank when left of centerline');
  assert.ok(leftOfCl.guidanceCrossTrackDeg > 0);

  // Low altitude without gear warns GEAR DOWN!
  leftOfCl.y = 40;
  leftOfCl.gearExtension = 0;
  updateGuidance(leftOfCl);
  assert.equal(leftOfCl.phase, 'IGS');
  assert.equal(leftOfCl.calloutText, 'GEAR DOWN!');

  const frame = snapshotReplayFrame(leftOfCl);
  assert.equal(frame.t, leftOfCl.time);
  assert.equal(frame.phase, 'IGS');
  assert.equal(frame.calloutText, 'GEAR DOWN!');
  assert.equal(frame.guidanceCrossTrackDeg, leftOfCl.guidanceCrossTrackDeg);
  assert.equal(frame.guidanceGlideslopeDeg, leftOfCl.guidanceGlideslopeDeg);
  assert.equal(frame.sideslipDeg, leftOfCl.sideslipDeg);
  assert.ok(Math.abs(frame.altFt - (leftOfCl.y - GEAR_HEIGHT_M) * M_TO_FT) < 0.01);
  assert.ok(Math.abs(frame.distanceToThresholdFt - leftOfCl.z * M_TO_FT) < 0.01);
});

test('nominalAltitudeForTrackDist slope matches actual curve derivative through PRE_FLARE and FLARE', () => {
  const sampleZs = [3000, 2200, 1500, 1050, -100, -300, -500];
  for (const z of sampleZs) {
    const a = nominalAltitudeForTrackDist(z + 2);
    const b = nominalAltitudeForTrackDist(z - 2);
    const curveGammaDeg = (Math.atan2(b.altM - a.altM, 4) * 180) / Math.PI;
    assert.ok(
      Math.abs(curveGammaDeg - a.targetGammaDeg) < 0.25,
      `At z=${z}, targetGammaDeg (${a.targetGammaDeg.toFixed(2)}) must match curve slope (${curveGammaDeg.toFixed(2)})`
    );
  }
});

test('HAC initial state sits on nominal glideslope and outside-arc cross-track sign agrees with roll guidance', () => {
  const hac = createInitialShuttleState('hac', CALM_WEATHER);
  assert.ok(
    Math.abs(hac.guidanceGlideslopeDeg) < 0.1,
    `HAC spawn should start on nominal OGS, got gsErr=${hac.guidanceGlideslopeDeg}`
  );
  assert.ok(
    Math.abs(hac.guidancePitchCmdDeg - (hac.pitch * 180) / Math.PI) < 2.0,
    'HAC spawn pitch should closely match initial guidance pitch command'
  );

  // Move further outside the right-hand HAC turn (to the pilot's left)
  hac.x += 250;
  updateGuidance(hac);
  assert.ok(
    hac.crossTrackErrorM < 0,
    `Outside right-hand HAC turn should be negative crossTrackErrorM (path is to right), got ${hac.crossTrackErrorM}`
  );
  assert.ok(hac.guidanceCrossTrackDeg > 0);
  assert.ok(hac.guidanceRollCmdDeg > 40, 'Should command steeper right bank when outside HAC arc');
});

test('Following HUD guidance diamond safely lands on Runway 15 in fair and crosswind weather', () => {
  for (const [start, weather] of [
    ['final', WEATHER_PRESETS.fair.config],
    ['final', WEATHER_PRESETS.crosswind.config],
    ['hac', WEATHER_PRESETS.fair.config],
  ] as const) {
    const s = createInitialShuttleState(start, weather);
    for (let i = 0; i < 160 * 60 && !s.mainGearOnGround && !s.crashed; i++) {
      const pitchErr = s.guidancePitchCmdDeg - (s.pitch * 180) / Math.PI;
      const rollErr = s.guidanceRollCmdDeg - (s.roll * 180) / Math.PI;
      stepShuttlePhysics(
        s,
        {
          pitch: clamp(pitchErr * 0.35, -1, 1),
          roll: clamp(rollErr * 0.2, -1, 1),
          yaw: 0,
          speedbrake: s.phase === 'HAC' || s.phase === 'OGS' ? (s.keas > 300 ? 0.6 : 0.25) : 0,
          gearDown: s.y < 140,
          chuteDeployed: false,
          brakes: 0,
        },
        weather,
        1 / 60
      );
    }
    assert.equal(s.crashed, false, `${start}/${weather.preset} crashed: ${s.crashReason}`);
    assert.ok(s.touchdown, `${start}/${weather.preset} should touch down`);
    assert.equal(s.touchdown!.onRunway, true, `${start}/${weather.preset} must land on Runway 15`);
    assert.ok(s.touchdown!.verticalSpeedFps < 5, `Sink rate too high: ${s.touchdown!.verticalSpeedFps}`);
    assert.ok(
      s.touchdown!.distancePastThresholdFt > 1400 && s.touchdown!.distancePastThresholdFt < 3000,
      `Touchdown zone miss: ${s.touchdown!.distancePastThresholdFt} ft`
    );
    assert.ok(
      s.touchdown!.horizontalSpeedKeas >= 185 && s.touchdown!.horizontalSpeedKeas <= 210,
      `${start}/${weather.preset} touchdown KEAS out of envelope: ${s.touchdown!.horizontalSpeedKeas}`
    );
    assert.ok(
      s.touchdown!.pitchDeg >= 9.0 && s.touchdown!.pitchDeg <= 13.5,
      `${start}/${weather.preset} touchdown pitch out of envelope: ${s.touchdown!.pitchDeg}°`
    );
  }
});

test('nominalAltitudeForTrackDist is C2-continuous across PRE_FLARE and FLARE transitions', () => {
  const preFlareStartZ = 1650 + 533 / Math.tan((19 * Math.PI) / 180);
  const boundaries = [HAC_CENTER_Z, preFlareStartZ, 1000, 0, TARGET_TOUCHDOWN_Z];

  for (const bz of boundaries) {
    const left = nominalAltitudeForTrackDist(bz + 1);
    const right = nominalAltitudeForTrackDist(bz - 1);
    assert.ok(
      Math.abs(left.altM - right.altM) < 0.75,
      `Altitude discontinuity at z=${bz.toFixed(1)}: ${left.altM.toFixed(3)} vs ${right.altM.toFixed(3)}`
    );
    assert.ok(
      Math.abs(left.targetGammaDeg - right.targetGammaDeg) < 0.05,
      `Slope discontinuity at z=${bz.toFixed(1)}: ${left.targetGammaDeg.toFixed(4)}° vs ${right.targetGammaDeg.toFixed(4)}°`
    );

    // Check finite-difference curvature continuity (dGamma/dz)
    const h = 4;
    const gLeft =
      (nominalAltitudeForTrackDist(bz + 1).targetGammaDeg -
        nominalAltitudeForTrackDist(bz + 1 + h).targetGammaDeg) /
      h;
    const gRight =
      (nominalAltitudeForTrackDist(bz - 1 - h).targetGammaDeg -
        nominalAltitudeForTrackDist(bz - 1).targetGammaDeg) /
      h;
    assert.ok(
      Math.abs(gLeft - gRight) < 0.002,
      `Curvature discontinuity at z=${bz.toFixed(1)}: ${gLeft.toFixed(6)} vs ${gRight.toFixed(6)} deg/m`
    );
  }
});

test('HUD guidance commands stay continuous across every phase transition (on- and off-nominal)', () => {
  // 1. Static boundary probes with significant altitude and cross-track offsets
  const preFlareStartZ = 1650 + 533 / Math.tan((19 * Math.PI) / 180);
  const probeZs = [
    HAC_CENTER_Z + 800,
    HAC_CENTER_Z + 120,
    HAC_CENTER_Z,
    preFlareStartZ,
    2000,
    1000,
    0,
  ];
  for (const [altErr, x] of [
    [40, 0],
    [-40, 150],
  ] as const) {
    for (const bz of probeZs) {
      const a = createInitialShuttleState('final', WEATHER_PRESETS.fair.config);
      const b = createInitialShuttleState('final', WEATHER_PRESETS.fair.config);
      const nomA = nominalAltitudeForTrackDist(bz + 2);
      const nomB = nominalAltitudeForTrackDist(bz - 2);
      Object.assign(a, {
        z: bz + 2,
        y: Math.max(10, nomA.altM + altErr),
        x,
        vx: 0,
        vz: -140,
        vy: -140 * Math.tan((nomA.targetGammaDeg * Math.PI) / 180),
        groundSpeedMs: 140,
        keas: 270,
        flightPathAngleDeg: nomA.targetGammaDeg,
      });
      Object.assign(b, {
        z: bz - 2,
        y: Math.max(10, nomB.altM + altErr),
        x,
        vx: 0,
        vz: -140,
        vy: -140 * Math.tan((nomB.targetGammaDeg * Math.PI) / 180),
        groundSpeedMs: 140,
        keas: 270,
        flightPathAngleDeg: nomB.targetGammaDeg,
      });
      updateGuidance(a);
      updateGuidance(b);
      assert.ok(
        Math.abs(a.guidancePitchCmdDeg - b.guidancePitchCmdDeg) < 0.25,
        `Pitch guidance jump at z=${bz.toFixed(1)} (altErr=${altErr}, x=${x}): ${a.guidancePitchCmdDeg.toFixed(3)} -> ${b.guidancePitchCmdDeg.toFixed(3)}`
      );
      assert.ok(
        Math.abs(a.guidanceRollCmdDeg - b.guidanceRollCmdDeg) < 0.25,
        `Roll guidance jump at z=${bz.toFixed(1)} (altErr=${altErr}, x=${x}): ${a.guidanceRollCmdDeg.toFixed(3)} -> ${b.guidanceRollCmdDeg.toFixed(3)}`
      );
      assert.ok(
        Math.abs(a.guidanceCrossTrackDeg - b.guidanceCrossTrackDeg) < 0.25,
        `Cross-track guidance jump at z=${bz.toFixed(1)} (altErr=${altErr}, x=${x}): ${a.guidanceCrossTrackDeg.toFixed(3)} -> ${b.guidanceCrossTrackDeg.toFixed(3)}`
      );
    }
  }

  // 2. Full closed-loop flights through HAC -> OGS -> PRE_FLARE -> IGS -> FLARE -> DEROTATION
  for (const [start, weather] of [
    ['hac', WEATHER_PRESETS.fair.config],
    ['hac', WEATHER_PRESETS.crosswind.config],
    ['final', WEATHER_PRESETS.fair.config],
    ['final', WEATHER_PRESETS.crosswind.config],
  ] as const) {
    const s = createInitialShuttleState(start, weather);
    let prevPitch = s.guidancePitchCmdDeg;
    let prevRoll = s.guidanceRollCmdDeg;
    let prevXtk = s.guidanceCrossTrackDeg;
    for (let i = 0; i < 160 * 60 && !s.mainGearOnGround && !s.crashed; i++) {
      const pitchErr = s.guidancePitchCmdDeg - (s.pitch * 180) / Math.PI;
      const rollErr = s.guidanceRollCmdDeg - (s.roll * 180) / Math.PI;
      stepShuttlePhysics(
        s,
        {
          pitch: clamp(pitchErr * 0.35, -1, 1),
          roll: clamp(rollErr * 0.2, -1, 1),
          yaw: 0,
          speedbrake: s.phase === 'HAC' || s.phase === 'OGS' ? (s.keas > 300 ? 0.6 : 0.25) : 0,
          gearDown: s.y < 140,
          chuteDeployed: false,
          brakes: 0,
        },
        weather,
        1 / 60
      );
      // Skip initial frame-0 wind settle step on spawn
      if (i > 2) {
        assert.ok(
          Math.abs(s.guidancePitchCmdDeg - prevPitch) < 0.2,
          `${start}/${weather.preset} pitch jump at t=${s.time.toFixed(2)}s phase=${s.phase}: ${prevPitch.toFixed(3)} -> ${s.guidancePitchCmdDeg.toFixed(3)}`
        );
        assert.ok(
          Math.abs(s.guidanceRollCmdDeg - prevRoll) < 0.35,
          `${start}/${weather.preset} roll jump at t=${s.time.toFixed(2)}s phase=${s.phase}: ${prevRoll.toFixed(3)} -> ${s.guidanceRollCmdDeg.toFixed(3)}`
        );
        assert.ok(
          Math.abs(s.guidanceCrossTrackDeg - prevXtk) < 0.2,
          `${start}/${weather.preset} xtk jump at t=${s.time.toFixed(2)}s phase=${s.phase}: ${prevXtk.toFixed(3)} -> ${s.guidanceCrossTrackDeg.toFixed(3)}`
        );
      }
      prevPitch = s.guidancePitchCmdDeg;
      prevRoll = s.guidanceRollCmdDeg;
      prevXtk = s.guidanceCrossTrackDeg;
    }
  }
});

test('Orbiter double-delta aero polar hits real subsonic L/D and strictly increases drag in stall', () => {
  let maxLd = 0;
  let maxLdAoa = 0;
  for (let aoa = 0; aoa <= 20; aoa += 1) {
    const a = computeShuttleAero({ aoaDeg: aoa, mach: 0.3 });
    if (a.ld > maxLd) {
      maxLd = a.ld;
      maxLdAoa = aoa;
    }
  }
  assert.ok(maxLd >= 4.2 && maxLd <= 4.9, `Clean max L/D should be ~4.5, got ${maxLd.toFixed(2)}`);
  assert.ok(maxLdAoa >= 8 && maxLdAoa <= 12, `Max L/D AoA should be 8–12°, got ${maxLdAoa}°`);

  // Post-stall separated pressure drag must increase strictly and L/D must drop monotonically
  const a18 = computeShuttleAero({ aoaDeg: 18, mach: 0.3 });
  const a24 = computeShuttleAero({ aoaDeg: 24, mach: 0.3 });
  const a30 = computeShuttleAero({ aoaDeg: 30, mach: 0.3 });
  const a36 = computeShuttleAero({ aoaDeg: 36, mach: 0.3 });
  assert.ok(a18.cdTotal < a24.cdTotal && a24.cdTotal < a30.cdTotal && a30.cdTotal < a36.cdTotal);
  assert.ok(a18.ld > a24.ld && a24.ld > a30.ld && a30.ld > a36.ld);
  assert.ok(a36.cl < a30.cl, 'Lift should roll off past peak vortex burst');

  // Speedbrake, gear, and sideslip drag components stay monotonic and physically signed
  const sbHalf = computeShuttleAero({ aoaDeg: 8, speedbrake: 0.5 });
  const sbFull = computeShuttleAero({ aoaDeg: 8, speedbrake: 1 });
  assert.ok(sbHalf.cdSpeedbrake > 0 && sbFull.cdSpeedbrake > sbHalf.cdSpeedbrake);
  assert.ok(sbFull.cdSpeedbrake < 0.11, 'Real split-rudder speedbrake should not exceed ~0.11 dCD');

  const gearFull = computeShuttleAero({ aoaDeg: 8, gearExtension: 1 });
  assert.ok(gearFull.cdGear > 0.02 && gearFull.cdGear < 0.04);

  const slipRight = computeShuttleAero({ aoaDeg: 8, betaRad: 0.15 });
  assert.ok(slipRight.cdBeta > 0);
  assert.ok(slipRight.cy < 0, 'Positive sideslip (wind on right cheek) produces leftward restoring force');
});

test('Ground effect, compressibility, and solveAoAForLift remain physically consistent', () => {
  const free = computeShuttleAero({ aoaDeg: 11, altAGLM: 60, mach: 0.3 });
  const nearGnd = computeShuttleAero({ aoaDeg: 11, altAGLM: 0, mach: 0.3 });
  assert.equal(computeGroundEffect(60), 0);
  assert.equal(computeGroundEffect(0), 1);
  assert.ok(nearGnd.cl > free.cl * 1.1 && nearGnd.cl < free.cl * 1.2);
  assert.ok(nearGnd.cdInduced < free.cdInduced);
  assert.ok(nearGnd.ld > free.ld);

  // Mild compressibility lift rise at Mach 0.6 vs Mach 0.25
  const clLowM = computeLiftCoefficient(10, 0, 0.25);
  const clHighM = computeLiftCoefficient(10, 0, 0.6);
  assert.ok(clHighM > clLowM && clHighM < clLowM * 1.15);

  // Bisection solver accurately inverts computeLiftCoefficient
  for (const targetCl of [0.15, 0.45, 0.85]) {
    const aoa = solveAoAForLift(targetCl, 0.5, 0.4);
    const recovered = computeLiftCoefficient(aoa, 0.5, 0.4);
    assert.ok(Math.abs(recovered - targetCl) < 0.005, `Solver error for CL=${targetCl}: ${recovered}`);
  }
});

test('True 3D body axes are orthonormal and aerodynamic angles reflect bank and sideslip', () => {
  const axes = computeBodyAxes(0.18, -0.4, 0.65);
  const dot = (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }) =>
    a.x * b.x + a.y * b.y + a.z * b.z;
  assert.ok(Math.abs(dot(axes.forward, axes.forward) - 1) < 1e-9);
  assert.ok(Math.abs(dot(axes.right, axes.right) - 1) < 1e-9);
  assert.ok(Math.abs(dot(axes.up, axes.up) - 1) < 1e-9);
  assert.ok(Math.abs(dot(axes.forward, axes.right)) < 1e-9);
  assert.ok(Math.abs(dot(axes.forward, axes.up)) < 1e-9);
  assert.ok(Math.abs(dot(axes.right, axes.up)) < 1e-9);

  // Wings level pitched +10 deg moving straight -Z -> AoA ~10°, beta = 0°
  const level = computeAerodynamicAngles(0, 0, -100, (10 * Math.PI) / 180, 0, 0);
  assert.ok(Math.abs(level.aoaDeg - 10) < 0.05);
  assert.ok(Math.abs(level.sideslipDeg) < 0.05);

  // Rolling 45° right with nose still straight -Z shifts belly normal sideways (alpha shrinks, beta > 0)
  const banked = computeAerodynamicAngles(0, 0, -100, (10 * Math.PI) / 180, 0, Math.PI / 4);
  assert.ok(banked.aoaDeg < level.aoaDeg);
  assert.ok(banked.sideslipDeg > 5);
});

test('Bank-to-turn yaw rate scales with aerodynamic lift (zero-G bank avoids phantom turn)', () => {
  const zeroLift = createInitialShuttleState('final', CALM_WEATHER);
  zeroLift.roll = 0.6;
  zeroLift.pitch = zeroLift.airFlightPathAngleDeg * (Math.PI / 180); // ~0 AoA -> near-zero lift
  zeroLift.yaw = 0;

  const highLift = structuredClone(zeroLift);
  highLift.pitch = (zeroLift.airFlightPathAngleDeg + 10) * (Math.PI / 180); // ~10° AoA -> strong lift

  stepShuttlePhysics(zeroLift, NEUTRAL_INPUT, CALM_WEATHER, 0.02);
  stepShuttlePhysics(highLift, NEUTRAL_INPUT, CALM_WEATHER, 0.02);

  assert.ok(
    Math.abs(highLift.yaw) > Math.abs(zeroLift.yaw) * 4,
    `High-lift banked flight should turn much faster than near-zero-lift flight (high=${highLift.yaw}, zero=${zeroLift.yaw})`
  );
});

test('Rollout updates live AoA and flight path angle instead of freezing touchdown telemetry', () => {
  const s = createInitialShuttleState('final', CALM_WEATHER);
  Object.assign(s, {
    x: 0,
    y: GEAR_HEIGHT_M,
    z: -610,
    vx: 0,
    vy: 0,
    vz: -80,
    pitch: (10 * Math.PI) / 180,
    roll: 0,
    yaw: 0,
    aoaDeg: 12,
    flightPathAngleDeg: -1.5,
    mainGearOnGround: true,
    noseGearOnGround: false,
    gearExtension: 1,
    gearDownCommand: true,
    phase: 'DEROTATION',
  });
  for (let i = 0; i < 300; i++) {
    stepShuttlePhysics(s, { ...NEUTRAL_INPUT, pitch: -0.5, speedbrake: 1, gearDown: true, brakes: 0.6 }, CALM_WEATHER, 0.02);
  }
  assert.equal(s.noseGearOnGround, true);
  assert.equal(s.aoaDeg, 0);
  assert.equal(s.flightPathAngleDeg, 0);
});
