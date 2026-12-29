import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPitchLadderRungs,
  computeGuidanceDiamondPos,
  computeVelocityVectorPos,
  projectHudOffset,
} from './hudMath';

test('projectHudOffset matches ShuttleHud CCW pitch ladder rotation under bank', () => {
  const level = projectHudOffset(10, 0, 0, 8);
  assert.equal(Math.round(level.x), 0);
  assert.equal(Math.round(level.y), -80);

  // Right wing down (+90 deg) tilts sky (+pitch) CCW to -X (left on screen), matching SVG rotate(-rollDeg)
  const rightBank = projectHudOffset(10, 0, 90, 8);
  assert.ok(rightBank.x < -79, `Expected sky to rotate left (-X), got ${rightBank.x}`);
  assert.ok(Math.abs(rightBank.y) < 1);

  // Left wing down (-90 deg) tilts sky (+pitch) CW to +X (right on screen)
  const leftBank = projectHudOffset(10, 0, -90, 8);
  assert.ok(leftBank.x > 79, `Expected sky to rotate right (+X), got ${leftBank.x}`);
  assert.ok(Math.abs(leftBank.y) < 1);

  // Verify exact alignment with ShuttleHud transform: rotate(-rollDeg) translate(0, pitchDeg * ppd)
  // for a rung at targetDeg = -19 while flying at pitchDeg = -10, rollDeg = +45 (HAC turn)
  const ppd = 5.6;
  const pitchDeg = -10;
  const rollDeg = 45;
  const targetDeg = -19;
  const vv = projectHudOffset(targetDeg - pitchDeg, 0, rollDeg, ppd);

  const rungLocalY = -targetDeg * ppd + pitchDeg * ppd;
  const rad = (-rollDeg * Math.PI) / 180;
  const ladderX = -rungLocalY * Math.sin(rad);
  const ladderY = rungLocalY * Math.cos(rad);
  assert.ok(Math.abs(vv.x - ladderX) < 1e-9, `VV x (${vv.x}) must match ladder x (${ladderX})`);
  assert.ok(Math.abs(vv.y - ladderY) < 1e-9, `VV y (${vv.y}) must match ladder y (${ladderY})`);
});

test('Velocity vector lies below boresight on positive AoA and shifts left when nose is right of track', () => {
  const pos = computeVelocityVectorPos({
    pitchDeg: 10,
    rollDeg: 0,
    flightPathAngleDeg: -19,
    guidancePitchCmdDeg: 0,
    guidanceRollCmdDeg: 0,
    headingDeg: 150,
    pixelsPerDeg: 6,
  });
  assert.ok(pos.y > 0, 'Negative flight path relative to nose projects downward on HUD');
  assert.equal(pos.x, 0);

  // sideslipDeg = yaw - airTrackYaw; -5 deg means nose is 5 deg right of track -> VV is 5 deg left (-X)
  const crabbedRight = computeVelocityVectorPos({
    pitchDeg: 0,
    rollDeg: 0,
    flightPathAngleDeg: 0,
    guidancePitchCmdDeg: 0,
    guidanceRollCmdDeg: 0,
    headingDeg: 155,
    sideslipDeg: -5,
    pixelsPerDeg: 6,
  });
  assert.equal(crabbedRight.x, -30);
  assert.equal(Math.round(crabbedRight.y), 0);

  const crabbedLeft = computeVelocityVectorPos({
    pitchDeg: 0,
    rollDeg: 0,
    flightPathAngleDeg: 0,
    guidancePitchCmdDeg: 0,
    guidanceRollCmdDeg: 0,
    headingDeg: 145,
    sideslipDeg: 5,
    pixelsPerDeg: 6,
  });
  assert.equal(crabbedLeft.x, 30);
});

test('Guidance diamond centers without -0, directs toward target, and clamps to combiner bounds', () => {
  const centered = computeGuidanceDiamondPos({
    pitchDeg: -11,
    rollDeg: 30,
    flightPathAngleDeg: -19,
    guidancePitchCmdDeg: -11,
    guidanceRollCmdDeg: 30,
    headingDeg: 150,
    pixelsPerDeg: 6,
  });
  assert.ok(Object.is(centered.x, 0));
  assert.ok(Object.is(centered.y, 0));

  // Target higher pitch & more right bank -> diamond above (-Y) and right (+X)
  const steerUpRight = computeGuidanceDiamondPos({
    pitchDeg: -10,
    rollDeg: 10,
    flightPathAngleDeg: -18,
    guidancePitchCmdDeg: -5,
    guidanceRollCmdDeg: 30,
    headingDeg: 150,
    pixelsPerDeg: 6,
  });
  assert.equal(steerUpRight.x, 30); // (30 - 10) * 0.25 * 6
  assert.equal(steerUpRight.y, -30); // -(-5 - -10) * 6

  // Extreme errors clamp to [-110, 110] horizontally and [-90, 90] vertically
  const clampedHigh = computeGuidanceDiamondPos({
    pitchDeg: -30,
    rollDeg: -60,
    flightPathAngleDeg: -20,
    guidancePitchCmdDeg: 30,
    guidanceRollCmdDeg: 60,
    headingDeg: 150,
    pixelsPerDeg: 10,
  });
  assert.equal(clampedHigh.x, 110);
  assert.equal(clampedHigh.y, -90);

  const clampedLow = computeGuidanceDiamondPos({
    pitchDeg: 30,
    rollDeg: 60,
    flightPathAngleDeg: 0,
    guidancePitchCmdDeg: -30,
    guidanceRollCmdDeg: -60,
    headingDeg: 150,
    pixelsPerDeg: 10,
  });
  assert.equal(clampedLow.x, -110);
  assert.equal(clampedLow.y, 90);
});

test('Pitch ladder filters rungs to combiner field of view and includes horizon and -19 deg OGS ref', () => {
  const rungs = buildPitchLadderRungs(-12, 0, 7);
  assert.ok(rungs.some((r) => r.isHorizon && r.deg === 0));
  assert.ok(rungs.some((r) => r.deg === -19 && r.isGlideslopeRef));
  assert.ok(rungs.some((r) => r.deg === -20 && r.isGlideslopeRef));
  assert.ok(!rungs.some((r) => r.deg === 25), '+25 deg rung is outside 28 deg FOV window at -12 pitch');

  const horizonRung = rungs.find((r) => r.deg === 0)!;
  assert.equal(horizonRung.yOffset, -12 * 7);

  // At +15 deg pitch, -19 deg OGS ref is > 24 deg away and should be excluded
  const highPitchRungs = buildPitchLadderRungs(15, 0, 7);
  assert.ok(!highPitchRungs.some((r) => r.deg === -19));
  assert.ok(highPitchRungs.some((r) => r.deg === 25));
});
