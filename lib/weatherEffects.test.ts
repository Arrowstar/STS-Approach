import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computePrecipitationState,
  computeRunwayFriction,
  computeRunwayWetVisuals,
  getRunwayConditionMeta,
  inferRunwayConditionFromPrecip,
} from './weatherEffects';
import {
  GEAR_HEIGHT_M,
  KT_TO_MS,
  RUNWAY_HEADING_DEG,
  createInitialShuttleState,
  stepShuttlePhysics,
} from './shuttlePhysics';
import type { ControlInput, RunwayConditionId, WeatherConfig } from './types';

function makeWeather(condition: RunwayConditionId, precipitation = 0): WeatherConfig {
  return {
    preset: 'custom',
    cloudCover: precipitation > 0 ? 85 : 0,
    windSpeedKt: 0,
    windDirectionDeg: RUNWAY_HEADING_DEG,
    gustIntensityKt: 0,
    visibilityNm: 10,
    precipitation,
    runwayCondition: condition,
  };
}

test('Runway friction orders dry > damp > wet > standing at braking speed', () => {
  const dry = computeRunwayFriction('dry', 120, true);
  const damp = computeRunwayFriction('damp', 120, true);
  const wet = computeRunwayFriction('wet', 120, true);
  const standing = computeRunwayFriction('standing', 120, true);

  assert.ok(dry.brakeMuMax > damp.brakeMuMax);
  assert.ok(damp.brakeMuMax > wet.brakeMuMax);
  assert.ok(wet.brakeMuMax > standing.brakeMuMax);

  assert.ok(dry.latGripScale > damp.latGripScale);
  assert.ok(damp.latGripScale > wet.latGripScale);
  assert.ok(wet.latGripScale > standing.latGripScale);

  assert.ok(standing.rollingMu > wet.rollingMu);
  assert.ok(wet.rollingMu > dry.rollingMu);
});

test('Standing water induces hydroplaning at high speed and none on dry runway', () => {
  const dryFast = computeRunwayFriction('dry', 180, true);
  assert.equal(dryFast.isHydroplaning, false);
  assert.equal(dryFast.hydroplaningFactor, 0);

  const stndSlow = computeRunwayFriction('standing', 55, true);
  assert.equal(stndSlow.isHydroplaning, false);

  const stndFast = computeRunwayFriction('standing', 175, true);
  assert.equal(stndFast.isHydroplaning, true);
  assert.ok(stndFast.hydroplaningFactor > 0.8);
  assert.ok(stndFast.brakeMuMax < 0.06);
  assert.ok(stndFast.sprayIntensity > 0.8);
});

test('Off-pavement surface disables hydroplaning and wheel spray', () => {
  const off = computeRunwayFriction('standing', 150, false);
  assert.equal(off.isHydroplaning, false);
  assert.equal(off.sprayIntensity, 0);
  assert.ok(off.rollingMu > 0.18);
});

test('Precipitation state scales smoothly from dry (0%) to downpour (100%)', () => {
  const dry = computePrecipitationState(0);
  assert.equal(dry.intensity, 0);
  assert.equal(dry.streakCountRatio, 0);
  assert.equal(dry.audioLevel, 0);

  const light = computePrecipitationState(25);
  const heavy = computePrecipitationState(95);
  assert.ok(heavy.streakCountRatio > light.streakCountRatio);
  assert.ok(heavy.fallSpeedMs > light.fallSpeedMs);
  assert.ok(heavy.audioLevel > light.audioLevel);
  assert.ok(heavy.fogDensityBoost > light.fogDensityBoost);

  // Clamps out-of-range inputs cleanly
  const clamped = computePrecipitationState(150);
  assert.equal(clamped.intensity, 1);
  assert.equal(computePrecipitationState(-20).intensity, 0);
});

test('Wet runway PBR visuals darken concrete, lower roughness, and boost reflections', () => {
  const dryVis = computeRunwayWetVisuals('dry', 0.2, 0);
  const wetNightVis = computeRunwayWetVisuals('wet', 1.0, 80);
  const standNightVis = computeRunwayWetVisuals('standing', 1.0, 90);

  assert.ok(wetNightVis.colorScale < dryVis.colorScale);
  assert.ok(wetNightVis.roughness < dryVis.roughness);
  assert.ok(wetNightVis.envMapIntensity > dryVis.envMapIntensity);
  assert.ok(standNightVis.reflectionStreakOpacity > wetNightVis.reflectionStreakOpacity);
  assert.equal(dryVis.reflectionStreakOpacity, 0);
});

test('Infer runway condition and metadata lookup stay consistent', () => {
  assert.equal(inferRunwayConditionFromPrecip(0), 'dry');
  assert.equal(inferRunwayConditionFromPrecip(40), 'damp');
  assert.equal(inferRunwayConditionFromPrecip(85), 'wet');
  assert.equal(getRunwayConditionMeta('standing').hudTag, 'RWY STND');
  assert.equal(getRunwayConditionMeta('dry').hudTag, '');
});

test('Shuttle rollout stopping distance is longer on wet and standing runways than dry', () => {
  const simulateRollout = (condition: RunwayConditionId) => {
    const weather = makeWeather(condition, condition === 'dry' ? 0 : 85);
    const state = createInitialShuttleState('final', weather);
    // Place directly on Runway 15 centerline at 165 kt, nose down, gear locked, full brakes
    state.x = 0;
    state.y = GEAR_HEIGHT_M;
    state.z = -600;
    state.vx = 0;
    state.vy = 0;
    state.vz = -165 * KT_TO_MS;
    state.pitch = 0;
    state.yaw = 0;
    state.roll = 0;
    state.gearExtension = 1;
    state.gearDownCommand = true;
    state.mainGearOnGround = true;
    state.noseGearOnGround = true;
    state.phase = 'ROLLOUT';

    const input: ControlInput = {
      pitch: 0,
      roll: 0,
      yaw: 0,
      speedbrake: 1,
      gearDown: true,
      chuteDeployed: false,
      brakes: 1,
    };

    let sawHydroplane = false;
    for (let i = 0; i < 60 * 35; i++) {
      stepShuttlePhysics(state, input, weather, 1 / 60);
      if (state.hydroplaning) sawHydroplane = true;
      if (state.phase === 'STOPPED' || state.crashed) break;
    }

    return { distM: -600 - state.z, sawHydroplane, crashed: state.crashed };
  };

  const dry = simulateRollout('dry');
  const wet = simulateRollout('wet');
  const standing = simulateRollout('standing');

  assert.equal(dry.sawHydroplane, false);
  assert.equal(standing.sawHydroplane, true);
  assert.ok(wet.distM > dry.distM * 1.15, `expected wet (${wet.distM.toFixed(0)}m) > dry (${dry.distM.toFixed(0)}m)`);
  assert.ok(
    standing.distM > wet.distM * 1.1,
    `expected standing (${standing.distM.toFixed(0)}m) > wet (${wet.distM.toFixed(0)}m)`
  );
});
