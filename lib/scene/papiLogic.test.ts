import test from 'node:test';
import assert from 'node:assert/strict';
import { DEG_TO_RAD, INNER_GLIDESLOPE_DEG, nominalAltitudeForTrackDist } from '../shuttlePhysics';
import {
  PAPI_LIGHT_Y,
  PAPI_TRANSITION_ANGLES_DEG,
  PAPI_Z,
  computePapiState,
} from './papiLogic';

function viewerAtAngle(angleDeg: number, distFromPapi = 1000, x = 0) {
  const y = PAPI_LIGHT_Y + distFromPapi * Math.tan(angleDeg * DEG_TO_RAD);
  const z = PAPI_Z + distFromPapi;
  return computePapiState(x, y, z);
}

test('PAPI transition angles are ordered ascending from innermost to outermost unit around 1.5°', () => {
  const [u0, u1, u2, u3] = PAPI_TRANSITION_ANGLES_DEG;
  assert.ok(u0 < u1 && u1 < u2 && u2 < u3);
  assert.ok(Math.abs((u0 + u3) / 2 - INNER_GLIDESLOPE_DEG) < 1e-6);
  assert.ok(Math.abs((u1 + u2) / 2 - INNER_GLIDESLOPE_DEG) < 1e-6);
});

test('PAPI displays correct 4W, 3W1R, 2W2R, 1W3R, 4R patterns on left bank (outer to inner)', () => {
  assert.equal(viewerAtAngle(2.5).code, 'WWWW');
  assert.equal(viewerAtAngle(19.0).code, 'WWWW'); // steep outer glideslope appears all white
  assert.equal(viewerAtAngle(1.83).code, 'RWWW'); // slightly high: outermost unit red, inner 3 white
  assert.equal(viewerAtAngle(1.5).code, 'RRWW'); // on 1.5° glideslope: outer 2 red, inner 2 white
  assert.equal(viewerAtAngle(1.17).code, 'RRRW'); // slightly low: outer 3 red, innermost 1 white
  assert.equal(viewerAtAngle(0.7).code, 'RRRR'); // dangerously low: all red
});

test('PAPI reads on-slope (RRWW) along the entire Shuttle nominal inner glideslope', () => {
  for (const trackZ of [0, 250, 500, 750, 1000]) {
    const nom = nominalAltitudeForTrackDist(trackZ);
    const st = computePapiState(0, nom.altM, trackZ);
    assert.equal(
      st.code,
      'RRWW',
      `Expected RRWW at z=${trackZ} (alt=${nom.altM.toFixed(2)}m, elev=${st.elevationDeg.toFixed(3)}°), got ${st.code}`
    );
  }
});

test('PAPI blends smoothly pink-to-white inside the 0.05° optical transition band', () => {
  const threshold = PAPI_TRANSITION_ANGLES_DEG[1];
  const justBelow = viewerAtAngle(threshold - 0.05);
  const exact = viewerAtAngle(threshold);
  const justAbove = viewerAtAngle(threshold + 0.05);

  assert.equal(justBelow.whiteMix[1], 0);
  assert.ok(Math.abs(exact.whiteMix[1] - 0.5) < 1e-6);
  assert.equal(justAbove.whiteMix[1], 1);
  assert.ok(exact.bulbRgb[1].g > justBelow.bulbRgb[1].g && exact.bulbRgb[1].g < justAbove.bulbRgb[1].g);
});

test('PAPI is dark from behind housings and fades off outside the horizontal approach beam', () => {
  const behind = computePapiState(0, 40, PAPI_Z - 10);
  assert.equal(behind.code, 'OFF');
  assert.equal(behind.beamVisibility, 0);
  assert.equal(behind.glowRgb[0].r, 0);

  const farSide = computePapiState(3000, 40, PAPI_Z + 1000);
  assert.equal(farSide.code, 'OFF');
  assert.equal(farSide.beamVisibility, 0);

  const mildOffset = computePapiState(200, 40, PAPI_Z + 1000);
  assert.equal(mildOffset.beamVisibility, 1);
  assert.notEqual(mildOffset.code, 'OFF');
});
