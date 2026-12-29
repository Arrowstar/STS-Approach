import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEG_TO_RAD,
  RUNWAY_WIDTH_M,
  nominalAltitudeForTrackDist,
} from '../shuttlePhysics';
import { PAPI_BASE_X_M, PAPI_SPACING_X_M, PAPI_UNIT_COUNT } from './papiLogic';
import {
  BALL_BAR_BALL_LAMP_COUNT,
  BALL_BAR_BALL_X,
  BALL_BAR_BALL_Y,
  BALL_BAR_BALL_Z,
  BALL_BAR_BAR_Y,
  BALL_BAR_BAR_Z,
  BALL_BAR_LAMPS_PER_STANCHION,
  BALL_BAR_SLOPE_DEG,
  BALL_BAR_STANCHION_COUNT,
  computeBallBarState,
  getBallBarLampLayout,
} from './ballBarLogic';

const PILOT_EYE_OFFSET_M = 2.35;

test('Ball-Bar layout matches KSC 24-lamp red bar and 3-lamp elevated white ball on left side clear of PAPI and canal', () => {
  const layout = getBallBarLampLayout();
  assert.equal(layout.stanchionXs.length, BALL_BAR_STANCHION_COUNT);
  assert.equal(layout.barLamps.length, BALL_BAR_STANCHION_COUNT * BALL_BAR_LAMPS_PER_STANCHION);
  assert.equal(layout.barLamps.length, 24);
  assert.equal(layout.ballLamps.length, BALL_BAR_BALL_LAMP_COUNT);
  assert.equal(layout.ballLamps.length, 3);

  // Pilot's left side (-X) clear of PAPI bank outer edge and inside mowed shoulder before canal
  const papiLeftOuterEdge = -(PAPI_BASE_X_M + (PAPI_UNIT_COUNT - 1) * PAPI_SPACING_X_M) - 2.5;
  const shoulderOuterEdge = -(RUNWAY_WIDTH_M / 2 + 116);
  assert.ok(
    layout.barMaxX < papiLeftOuterEdge - 5,
    `Red bar right edge (${layout.barMaxX}) must clear PAPI outer edge (${papiLeftOuterEdge})`
  );
  assert.ok(
    layout.barMinX > shoulderOuterEdge + 1,
    `Red bar left edge (${layout.barMinX}) must sit inside mowed shoulder (${shoulderOuterEdge})`
  );
  assert.ok(BALL_BAR_BALL_X < papiLeftOuterEdge - 10);
  assert.ok(BALL_BAR_BALL_Z > BALL_BAR_BAR_Z, 'White ball must sit closer to threshold (+Z) than red bar');
  assert.ok(BALL_BAR_BALL_Y > BALL_BAR_BAR_Y, 'White ball must sit elevated above red bar');
});

test('Ball-Bar slope equals exact 1.5° nominal inner glideslope', () => {
  const slopeDeg =
    Math.atan2(BALL_BAR_BALL_Y - BALL_BAR_BAR_Y, BALL_BAR_BALL_Z - BALL_BAR_BAR_Z) / DEG_TO_RAD;
  assert.ok(Math.abs(slopeDeg - BALL_BAR_SLOPE_DEG) < 1e-6);
});

test('Ball-Bar reads ON along the nominal Shuttle 1.5° inner glideslope (pilot eye height)', () => {
  for (const trackZ of [100, 350, 600, 850, 1000]) {
    const nom = nominalAltitudeForTrackDist(trackZ);
    const eyeY = nom.altM + PILOT_EYE_OFFSET_M;
    const st = computeBallBarState(0, eyeY, trackZ);
    assert.equal(
      st.status,
      'ON',
      `Expected ON at z=${trackZ} (eyeY=${eyeY.toFixed(2)}m, delta=${st.deltaDeg.toFixed(4)}°), got ${st.status}`
    );
    assert.ok(Math.abs(st.deltaDeg) < 0.005);
  }
});

test('Ball-Bar parallax reads HIGH (ball below bar) when high or on 19° OGS, and LOW (ball above bar) when low', () => {
  const trackZ = 800;
  const eyeOnSlope = nominalAltitudeForTrackDist(trackZ).altM + PILOT_EYE_OFFSET_M;

  const high = computeBallBarState(0, eyeOnSlope + 22, trackZ);
  assert.equal(high.status, 'HIGH');
  assert.ok(high.deltaDeg < -0.025, 'Ball must appear below bar when above slope');

  const steepOgs = computeBallBarState(0, 290, 2500);
  assert.equal(steepOgs.status, 'HIGH');
  assert.ok(steepOgs.deltaDeg < -0.1, 'Steep 19° approach must show ball well below bar');

  const low = computeBallBarState(0, eyeOnSlope - 16, trackZ);
  assert.equal(low.status, 'LOW');
  assert.ok(low.deltaDeg > 0.025, 'Ball must appear above bar when below slope');
});

test('White ball projects squarely over the red bar span along centerline final approach', () => {
  const layout = getBallBarLampLayout();
  for (const trackZ of [250, 500, 1000, 2000, 5000]) {
    const st = computeBallBarState(0, 40, trackZ);
    assert.ok(
      st.projectedBallXOnBarPlane >= layout.barMinX && st.projectedBallXOnBarPlane <= layout.barMaxX,
      `At z=${trackZ}, projected ball X (${st.projectedBallXOnBarPlane.toFixed(1)}) should lie within [${layout.barMinX.toFixed(1)}, ${layout.barMaxX.toFixed(1)}]`
    );
  }
});

test('Ball-Bar is dark (OFF) from behind the stanchions and fades off outside approach azimuth', () => {
  const behind = computeBallBarState(-130, 30, BALL_BAR_BAR_Z - 20);
  assert.equal(behind.status, 'OFF');
  assert.equal(behind.barBeamVisibility, 0);
  assert.equal(behind.ballBeamVisibility, 0);
  assert.equal(behind.redGlowRgb.r, 0);
  assert.equal(behind.whiteGlowRgb.r, 0);

  const farSide = computeBallBarState(4000, 40, 400);
  assert.equal(farSide.status, 'OFF');
  assert.equal(farSide.barBeamVisibility, 0);
});
