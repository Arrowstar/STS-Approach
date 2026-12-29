import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CHUTE_CANOPY_RADIUS_M,
  CHUTE_MAX_RISER_LEN_M,
  CHUTE_MAX_SHROUD_LEN_M,
  classifyChuteStage,
  evaluateChutePose,
  sampleRingSailVertex,
} from './chuteAnimation';
import { buildChuteDemoReplay } from './chuteDemo';

test('classifyChuteStage maps state ranges and non-finite inputs cleanly', () => {
  assert.equal(classifyChuteStage(0), 'stowed');
  assert.equal(classifyChuteStage(-1), 'stowed');
  assert.equal(classifyChuteStage(Number.NaN), 'stowed');
  assert.equal(classifyChuteStage(Number.POSITIVE_INFINITY), 'stowed');
  assert.equal(classifyChuteStage(0.1), 'mortar');
  assert.equal(classifyChuteStage(0.3), 'line_stretch');
  assert.equal(classifyChuteStage(0.55), 'reefed');
  assert.equal(classifyChuteStage(0.85), 'blooming');
  assert.equal(classifyChuteStage(1.0), 'deployed');
  assert.equal(classifyChuteStage(2.0), 'jettisoned');
});

test('evaluateChutePose keeps stowed chute hidden with tailcone door closed', () => {
  const pose = evaluateChutePose({ chuteState: 0, time: 12, groundSpeedKt: 180 });
  assert.equal(pose.visible, false);
  assert.equal(pose.stage, 'stowed');
  assert.equal(pose.doorOpenRad, 0);
  assert.equal(pose.canopyVisible, false);
  assert.equal(pose.pilotVisible, false);
  assert.equal(pose.mortarPuff, 0);
});

test('evaluateChutePose drives mortar fire, pilot chute lead, reefed tulip, bloom overshoot, and settled deploy', () => {
  const mortar = evaluateChutePose({ chuteState: 0.1, time: 1.0, groundSpeedKt: 170 });
  assert.equal(mortar.visible, true);
  assert.equal(mortar.stage, 'mortar');
  assert.ok(mortar.doorOpenRad > 1.5, 'door should pop open quickly on mortar fire');
  assert.ok(mortar.mortarPuff > 0.2, 'mortar puff should emit during initial launch');
  assert.equal(mortar.pilotVisible, true);
  assert.equal(mortar.bagVisible, true);
  assert.equal(mortar.canopyVisible, false);

  const stretch = evaluateChutePose({ chuteState: 0.3, time: 1.4, groundSpeedKt: 165 });
  assert.equal(stretch.stage, 'line_stretch');
  assert.equal(stretch.canopyVisible, true);
  assert.ok(stretch.pilotDist > stretch.canopyMouthDist, 'pilot chute should trail ahead of canopy mouth');

  const reefed = evaluateChutePose({ chuteState: 0.55, time: 2.0, groundSpeedKt: 155 });
  assert.equal(reefed.stage, 'reefed');
  assert.ok(reefed.canopyTulipFactor > 0.5, 'reefed canopy should maintain tulip constriction');

  // Scan blooming stage for elastic overshoot above 1.0 before settling near 1.0
  let maxBloomRadius = 0;
  for (let s = 0.68; s <= 0.99; s += 0.01) {
    const p = evaluateChutePose({ chuteState: s, time: 2.5, groundSpeedKt: 145 });
    if (p.canopyRadiusScale > maxBloomRadius) maxBloomRadius = p.canopyRadiusScale;
  }
  assert.ok(maxBloomRadius > 1.02, `expected elastic bloom overshoot > 1.02, got ${maxBloomRadius}`);
  assert.ok(maxBloomRadius > reefed.canopyRadiusScale * 2, 'bloom should significantly expand over reefed width');

  const deployedA = evaluateChutePose({ chuteState: 1.0, time: 4.0, groundSpeedKt: 140 });
  const deployedB = evaluateChutePose({ chuteState: 1.0, time: 5.3, groundSpeedKt: 140 });
  assert.equal(deployedA.stage, 'deployed');
  assert.equal(deployedA.canopyTulipFactor, 0);
  assert.ok(Math.abs(deployedA.canopyRadiusScale - 1.0) < 0.06);
  assert.notEqual(deployedA.canopySwayX, deployedB.canopySwayX, 'deployed canopy should sway continuously');
  assert.notEqual(deployedA.canopyRadiusScale, deployedB.canopyRadiusScale, 'deployed canopy should breathe');
  assert.ok(
    deployedA.pilotDist > CHUTE_MAX_RISER_LEN_M + CHUTE_MAX_SHROUD_LEN_M,
    'pilot chute should trail aft of canopy mouth'
  );
});

test('evaluateChutePose reacts to airspeed droop and jettison collapse/fade', () => {
  const fast = evaluateChutePose({ chuteState: 1.0, time: 6.0, groundSpeedKt: 160 });
  const slow = evaluateChutePose({ chuteState: 1.0, time: 6.0, groundSpeedKt: 60 });
  assert.ok(slow.canopySwayY < fast.canopySwayY, 'chute should droop lower at 60 kt than at 160 kt');
  assert.ok(slow.lineSagM > fast.lineSagM, 'riser/shroud lines should sag more at low speed');

  const jetEarly = evaluateChutePose({
    chuteState: 2.0,
    time: 10.0,
    groundSpeedKt: 54,
    jettisonElapsed: 0.4,
  });
  const jetMid = evaluateChutePose({
    chuteState: 2.0,
    time: 12.0,
    groundSpeedKt: 50,
    jettisonElapsed: 2.4,
  });
  const jetLate = evaluateChutePose({
    chuteState: 2.0,
    time: 27.0,
    groundSpeedKt: 10,
    jettisonElapsed: 17.0,
  });

  assert.equal(jetEarly.visible, true);
  assert.ok(jetMid.jettisonDriftZ > jetEarly.jettisonDriftZ, 'jettisoned chute should drift aft');
  assert.ok(jetMid.canopySwayY < jetEarly.canopySwayY, 'jettisoned canopy should drop toward runway');
  assert.ok(jetMid.canopyRadiusScale < jetEarly.canopyRadiusScale, 'jettisoned canopy should collapse');
  assert.equal(jetLate.visible, false);
  assert.equal(jetLate.canopyOpacity, 0);
});

test('sampleRingSailVertex produces finite scalloped gore geometry and respects tulip constriction', () => {
  const outOpen = { x: 0, y: 0, z: 0 };
  const outTulip = { x: 0, y: 0, z: 0 };
  const outSeam = { x: 0, y: 0, z: 0 };
  const outCenter = { x: 0, y: 0, z: 0 };

  sampleRingSailVertex({
    theta: 1.56,
    phi: 0,
    radialOffset: 1.0,
    radiusScale: 1.0,
    lengthScale: 1.0,
    tulipFactor: 0,
    breatheAmp: 0,
    skirtFlutterAmp: 0,
    time: 0,
    out: outOpen,
  });
  sampleRingSailVertex({
    theta: 1.56,
    phi: 0,
    radialOffset: 1.0,
    radiusScale: 1.0,
    lengthScale: 1.0,
    tulipFactor: 1,
    breatheAmp: 0,
    skirtFlutterAmp: 0,
    time: 0,
    out: outTulip,
  });
  assert.ok(Number.isFinite(outOpen.x) && Number.isFinite(outOpen.y) && Number.isFinite(outOpen.z));
  assert.ok(Math.hypot(outOpen.x, outOpen.y) > CHUTE_CANOPY_RADIUS_M * 0.9);
  assert.ok(
    Math.hypot(outTulip.x, outTulip.y) < Math.hypot(outOpen.x, outOpen.y) * 0.65,
    'tulipFactor=1 should constrict canopy mouth radius'
  );

  // Scallop billow peaks halfway between radial gore seams (28 gores -> half gore = PI / 28)
  sampleRingSailVertex({
    theta: 1.25,
    phi: 0,
    radialOffset: 1.0,
    radiusScale: 1.0,
    lengthScale: 1.0,
    tulipFactor: 0,
    breatheAmp: 0,
    skirtFlutterAmp: 0,
    time: 0,
    out: outSeam,
  });
  sampleRingSailVertex({
    theta: 1.25,
    phi: Math.PI / 28,
    radialOffset: 1.0,
    radiusScale: 1.0,
    lengthScale: 1.0,
    tulipFactor: 0,
    breatheAmp: 0,
    skirtFlutterAmp: 0,
    time: 0,
    out: outCenter,
  });
  assert.ok(
    Math.hypot(outCenter.x, outCenter.y) > Math.hypot(outSeam.x, outSeam.y),
    'gore center should billow slightly outward past seam'
  );
});

test('buildChuteDemoReplay covers stowed -> deploying -> deployed -> jettisoned -> STOPPED', () => {
  const demo = buildChuteDemoReplay();
  assert.ok(demo.frames.length > 40, 'demo replay should contain rich rollout frames');
  const stages = new Set(demo.frames.map((f) => classifyChuteStage(f.chuteState)));
  assert.ok(stages.has('stowed'), 'expected stowed frames before deploy');
  assert.ok(
    stages.has('mortar') || stages.has('line_stretch') || stages.has('reefed') || stages.has('blooming'),
    'expected intermediate deployment frames'
  );
  assert.ok(stages.has('deployed'), 'expected fully deployed frames');
  assert.ok(stages.has('jettisoned'), 'expected jettisoned frames below 55 kt');
  assert.ok(demo.jettisonTime !== null && demo.jettisonTime > demo.chuteDeployTime);
  assert.equal(demo.frames[demo.frames.length - 1].phase, 'STOPPED');
});
