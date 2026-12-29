import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { GEAR_HEIGHT_M } from '../shuttlePhysics';
import {
  FUSELAGE_STATIONS,
  RUNWAY_SURFACE_Y,
  SHUTTLE_GEAR_METRICS,
  WING_STATIONS_RIGHT,
  buildDoubleDeltaWingGeometry,
  buildLoftedFuselageGeometry,
  buildOmsPodGeometry,
  buildVerticalFinGeometry,
  computeGearBottomOffsetsY,
  computeLowestGearOffsetY,
  computeOrbiterRenderY,
} from './shuttleGeometry';

function assertFiniteGeometry(geo: THREE.BufferGeometry, name: string) {
  const pos = geo.getAttribute('position');
  const norm = geo.getAttribute('normal');
  assert.ok(pos && pos.count > 0, `${name} must have vertices`);
  assert.ok(norm && norm.count === pos.count, `${name} must have normals matching vertices`);
  for (let i = 0; i < pos.count; i++) {
    assert.ok(Number.isFinite(pos.getX(i)), `${name} pos.x[${i}] finite`);
    assert.ok(Number.isFinite(pos.getY(i)), `${name} pos.y[${i}] finite`);
    assert.ok(Number.isFinite(pos.getZ(i)), `${name} pos.z[${i}] finite`);
    const nx = norm.getX(i);
    const ny = norm.getY(i);
    const nz = norm.getZ(i);
    const len = Math.hypot(nx, ny, nz);
    assert.ok(Number.isFinite(len) && len > 0.5, `${name} normal[${i}] unit-length`);
  }
}

test('fuselage stations run monotonically nose-to-tail and taper smoothly aft from nose tip', () => {
  for (let i = 1; i < FUSELAGE_STATIONS.length; i++) {
    assert.ok(
      FUSELAGE_STATIONS[i].z > FUSELAGE_STATIONS[i - 1].z,
      `station ${i} z must strictly increase`
    );
  }
  // Forward nose widens strictly monotonically from tip to payload bay (prevents inverted cone bug)
  const forwardStations = FUSELAGE_STATIONS.filter((s) => s.z >= -16.6 && s.z <= -4.8);
  assert.ok(forwardStations.length >= 10);
  for (let i = 1; i < forwardStations.length; i++) {
    assert.ok(
      forwardStations[i].halfWidth > forwardStations[i - 1].halfWidth,
      `forward nose halfWidth must widen aft at station z=${forwardStations[i].z}`
    );
  }
});

test('lofted fuselage has strictly outward-facing normals around cross-section', () => {
  const geo = buildLoftedFuselageGeometry(32);
  assertFiniteGeometry(geo, 'fuselage');
  const pos = geo.getAttribute('position');
  const norm = geo.getAttribute('normal');

  // Check mid-payload bay ring (around z = 1.5, well away from nose/tail poles)
  let checked = 0;
  for (let i = 0; i < pos.count; i++) {
    const z = pos.getZ(i);
    if (z > 0 && z < 3) {
      const x = pos.getX(i);
      const y = pos.getY(i) - 0.35; // approximate centerline Y
      const dot = x * norm.getX(i) + y * norm.getY(i);
      assert.ok(dot > 0, `fuselage normal at (${x.toFixed(2)}, ${y.toFixed(2)}, ${z.toFixed(2)}) must point outward (dot=${dot.toFixed(3)})`);
      checked++;
    }
  }
  assert.ok(checked > 20, 'must check mid-fuselage vertices');
  geo.dispose();
});

test('double-delta wings span 23.8m with outward upper/lower normals', () => {
  const wingR = buildDoubleDeltaWingGeometry(1, 12);
  const wingL = buildDoubleDeltaWingGeometry(-1, 12);
  assertFiniteGeometry(wingR, 'wingR');
  assertFiniteGeometry(wingL, 'wingL');

  wingR.computeBoundingBox();
  wingL.computeBoundingBox();
  const fullSpan = wingR.boundingBox!.max.x - wingL.boundingBox!.min.x;
  assert.ok(Math.abs(fullSpan - 23.8) < 0.05, `expected 23.8m span, got ${fullSpan}`);

  // Spot check upper surface normal points +Y and lower points -Y on both wings
  for (const [geo, label] of [[wingR, 'wingR'], [wingL, 'wingL']] as const) {
    const pos = geo.getAttribute('position');
    const norm = geo.getAttribute('normal');
    let upperGood = 0;
    let lowerGood = 0;
    for (let i = 0; i < pos.count; i++) {
      const x = Math.abs(pos.getX(i));
      const z = pos.getZ(i);
      const y = pos.getY(i);
      if (x > 5.0 && x < 9.0 && z > 6.0 && z < 10.0) {
        if (y > -1.35) {
          assert.ok(norm.getY(i) > 0.5, `${label} upper normal should point +Y, got ${norm.getY(i)}`);
          upperGood++;
        } else if (y < -1.52) {
          assert.ok(norm.getY(i) < -0.5, `${label} lower normal should point -Y, got ${norm.getY(i)}`);
          lowerGood++;
        }
      }
    }
    assert.ok(upperGood > 0 && lowerGood > 0, `${label} must verify both upper and lower surfaces`);
  }

  assert.equal(WING_STATIONS_RIGHT[WING_STATIONS_RIGHT.length - 1].x, 11.9);
  wingR.dispose();
  wingL.dispose();
});

test('vertical stabilizer and OMS pod geometries are finite and outward-facing', () => {
  const fin = buildVerticalFinGeometry(10);
  const oms = buildOmsPodGeometry(16);
  assertFiniteGeometry(fin, 'verticalFin');
  assertFiniteGeometry(oms, 'omsPod');

  const finPos = fin.getAttribute('position');
  const finNorm = fin.getAttribute('normal');
  let finChecked = 0;
  for (let i = 0; i < finPos.count; i++) {
    const y = finPos.getY(i);
    const z = finPos.getZ(i);
    const x = finPos.getX(i);
    if (y > 4 && y < 9 && z > 10 && z < 13 && Math.abs(x) > 0.1) {
      assert.ok(x * finNorm.getX(i) > 0, `fin normal must point outward in X at (${x.toFixed(2)}, ${y.toFixed(2)})`);
      finChecked++;
    }
  }
  assert.ok(finChecked > 4);

  const omsPos = oms.getAttribute('position');
  const omsNorm = oms.getAttribute('normal');
  let omsChecked = 0;
  for (let i = 0; i < omsPos.count; i++) {
    const z = omsPos.getZ(i);
    if (z > -0.5 && z < 1.5) {
      const dot = omsPos.getX(i) * omsNorm.getX(i) + omsPos.getY(i) * omsNorm.getY(i);
      assert.ok(dot > 0, `omsPod normal must point outward (dot=${dot.toFixed(3)})`);
      omsChecked++;
    }
  }
  assert.ok(omsChecked > 10);

  fin.dispose();
  oms.dispose();
});

test('landing gear tire bottoms sit flush at -GEAR_HEIGHT_M (-4.20m)', () => {
  assert.equal(SHUTTLE_GEAR_METRICS.targetGroundY, -GEAR_HEIGHT_M);
  const noseBottom =
    SHUTTLE_GEAR_METRICS.nose.pivotY -
    SHUTTLE_GEAR_METRICS.nose.strutLength -
    SHUTTLE_GEAR_METRICS.nose.wheelRadius;
  const mainBottom =
    SHUTTLE_GEAR_METRICS.main.pivotY -
    SHUTTLE_GEAR_METRICS.main.strutLength -
    SHUTTLE_GEAR_METRICS.main.wheelRadius;

  assert.ok(Math.abs(noseBottom - -GEAR_HEIGHT_M) < 1e-6, `nose tire bottom ${noseBottom} !== -${GEAR_HEIGHT_M}`);
  assert.ok(Math.abs(mainBottom - -GEAR_HEIGHT_M) < 1e-6, `main tire bottom ${mainBottom} !== -${GEAR_HEIGHT_M}`);
});

test('computeOrbiterRenderY keeps main gear flush on pavement across nose-high touchdown and derotation', () => {
  const deg = Math.PI / 180;
  let prevRenderY = Infinity;

  for (const pitchDeg of [15, 12, 10, 8, 5, 2, 0]) {
    const pitch = pitchDeg * deg;
    const renderY = computeOrbiterRenderY({
      physicsY: GEAR_HEIGHT_M,
      pitch,
      roll: 0,
      gearExtension: 1,
      mainGearOnGround: true,
    });
    const offsets = computeGearBottomOffsetsY(pitch, 0, 1);

    // Cross-check main wheel center using Three.js Euler('YXZ') directly
    const euler = new THREE.Euler(pitch, 0.37, 0, 'YXZ');
    const mainWheelCenter = new THREE.Vector3(
      SHUTTLE_GEAR_METRICS.main.pivotX,
      SHUTTLE_GEAR_METRICS.main.pivotY - SHUTTLE_GEAR_METRICS.main.strutLength,
      SHUTTLE_GEAR_METRICS.main.pivotZ
    ).applyEuler(euler);
    const threeMainBottom = renderY + mainWheelCenter.y - SHUTTLE_GEAR_METRICS.main.wheelRadius;

    assert.ok(
      Math.abs(threeMainBottom - RUNWAY_SURFACE_Y) < 1e-5,
      `pitch=${pitchDeg}° main gear bottom ${threeMainBottom} !== ${RUNWAY_SURFACE_Y}`
    );
    assert.ok(
      Math.abs(renderY + offsets.mainLeft - RUNWAY_SURFACE_Y) < 1e-6,
      `pitch=${pitchDeg}° left main bottom mismatch`
    );
    assert.ok(
      Math.abs(renderY + offsets.mainRight - RUNWAY_SURFACE_Y) < 1e-6,
      `pitch=${pitchDeg}° right main bottom mismatch`
    );

    if (pitchDeg > 0) {
      assert.ok(
        renderY + offsets.nose > RUNWAY_SURFACE_Y,
        `pitch=${pitchDeg}° nose gear must remain above pavement`
      );
    } else {
      assert.ok(
        Math.abs(renderY + offsets.nose - RUNWAY_SURFACE_Y) < 1e-6,
        'level nose gear must sit flush on pavement'
      );
    }

    assert.ok(renderY < prevRenderY, `renderY must decrease monotonically during derotation at ${pitchDeg}°`);
    prevRenderY = renderY;
  }
});

test('computeOrbiterRenderY prevents tire sink under combined pitch and roll or nose-down attitudes', () => {
  const deg = Math.PI / 180;
  for (const [pitchDeg, rollDeg] of [
    [10, 6],
    [10, -8],
    [4, 10],
    [-3, 0],
    [-3, 5],
  ] as const) {
    const pitch = pitchDeg * deg;
    const roll = rollDeg * deg;
    const renderY = computeOrbiterRenderY({
      physicsY: GEAR_HEIGHT_M,
      pitch,
      roll,
      gearExtension: 1,
      mainGearOnGround: true,
    });
    const lowest = renderY + computeLowestGearOffsetY(pitch, roll, 1);
    assert.ok(
      Math.abs(lowest - RUNWAY_SURFACE_Y) < 1e-6,
      `pitch=${pitchDeg}° roll=${rollDeg}° lowest tire ${lowest} !== ${RUNWAY_SURFACE_Y}`
    );
  }
});

test('computeOrbiterRenderY blends smoothly during flare and leaves high-altitude y untouched', () => {
  const pitch = (11 * Math.PI) / 180;
  const lowestRelY = computeLowestGearOffsetY(pitch, 0, 1);
  const groundFlushY = RUNWAY_SURFACE_Y - lowestRelY;

  let prevBottom = Infinity;
  for (let alt = 30; alt >= 0; alt -= 1) {
    const renderY = computeOrbiterRenderY({
      physicsY: GEAR_HEIGHT_M + alt,
      pitch,
      roll: 0,
      gearExtension: 1,
      mainGearOnGround: false,
    });
    const bottom = renderY + lowestRelY;
    assert.ok(bottom >= RUNWAY_SURFACE_Y - 1e-6, `flare alt=${alt}m tire bottom ${bottom} sank below pavement`);
    assert.ok(bottom <= prevBottom + 1e-6, `flare alt=${alt}m bottom must descend monotonically`);
    prevBottom = bottom;
  }

  // Zero discontinuity at touchdown boundary
  const atTouchdownAir = computeOrbiterRenderY({
    physicsY: GEAR_HEIGHT_M,
    pitch,
    roll: 0,
    gearExtension: 1,
    mainGearOnGround: false,
  });
  const atTouchdownGround = computeOrbiterRenderY({
    physicsY: GEAR_HEIGHT_M,
    pitch,
    roll: 0,
    gearExtension: 1,
    mainGearOnGround: true,
  });
  assert.ok(Math.abs(atTouchdownAir - groundFlushY) < 1e-6);
  assert.ok(Math.abs(atTouchdownGround - groundFlushY) < 1e-6);

  // High altitude: extending gear never shifts Orbiter origin
  const highY = GEAR_HEIGHT_M + 160;
  assert.equal(
    computeOrbiterRenderY({ physicsY: highY, pitch, roll: 0, gearExtension: 0, mainGearOnGround: false }),
    highY
  );
  assert.equal(
    computeOrbiterRenderY({ physicsY: highY, pitch, roll: 0, gearExtension: 1, mainGearOnGround: false }),
    highY
  );

  // Stowed gear on ground does not elevate fuselage onto retracted wheels
  assert.equal(
    computeOrbiterRenderY({ physicsY: GEAR_HEIGHT_M, pitch, roll: 0, gearExtension: 0, mainGearOnGround: true }),
    GEAR_HEIGHT_M
  );
});
