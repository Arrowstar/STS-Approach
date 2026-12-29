import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CLICK_DEDUPE_WINDOW_MS,
  combineYawInputs,
  computeRudderAxis,
  computeSteeringMode,
  computeStickVector,
  formatYawReadout,
  isPrimaryPointerDown,
  shouldAcceptPointer,
  shouldFireClick,
  shouldReleasePointer,
} from './touchControls';

test('shouldAcceptPointer locks onto the first active pointer and ignores secondary pointers', () => {
  assert.equal(shouldAcceptPointer(null, 1), true);
  assert.equal(shouldAcceptPointer(1, 1), true);
  assert.equal(shouldAcceptPointer(1, 2), false);
});

test('shouldReleasePointer only releases when the matching active pointer ends or cancels', () => {
  assert.equal(shouldReleasePointer(null, 1), false);
  assert.equal(shouldReleasePointer(1, 2), false);
  assert.equal(shouldReleasePointer(1, 1), true);
});

test('isPrimaryPointerDown allows touch/pen pointers and only primary mouse button', () => {
  assert.equal(isPrimaryPointerDown(0, 'mouse'), true);
  assert.equal(isPrimaryPointerDown(2, 'mouse'), false);
  assert.equal(isPrimaryPointerDown(1, 'mouse'), false);
  assert.equal(isPrimaryPointerDown(0, 'touch'), true);
  assert.equal(isPrimaryPointerDown(-1, 'touch'), true);
  assert.equal(isPrimaryPointerDown(0, 'pen'), true);
});

test('shouldFireClick always allows keyboard activations and dedupes immediate synthetic clicks', () => {
  // Keyboard activation (detail === 0)
  assert.equal(shouldFireClick(0, 1000, 1050), true);
  // Click with no prior pointerdown
  assert.equal(shouldFireClick(1, null, 1050), true);
  // Synthetic click right after pointerdown should be skipped
  assert.equal(shouldFireClick(1, 1000, 1020), false);
  assert.equal(shouldFireClick(1, 1000, 1000 + CLICK_DEDUPE_WINDOW_MS), false);
  // Later click after dedupe window should fire
  assert.equal(shouldFireClick(1, 1000, 1001 + CLICK_DEDUPE_WINDOW_MS), true);
});

test('computeStickVector clamps stick displacement to max radius and handles invalid radii', () => {
  const zero = computeStickVector(10, 20, 0);
  assert.deepEqual(zero, { x: 0, y: 0, normX: 0, normY: 0 });

  const inside = computeStickVector(15, -20, 50);
  assert.equal(inside.x, 15);
  assert.equal(inside.y, -20);
  assert.equal(inside.normX, 0.3);
  assert.equal(inside.normY, -0.4);

  const outside = computeStickVector(60, 80, 50);
  assert.equal(Math.round(outside.x), 30);
  assert.equal(Math.round(outside.y), 40);
  assert.ok(Math.abs(outside.normX - 0.6) < 1e-9);
  assert.ok(Math.abs(outside.normY - 0.8) < 1e-9);
});

test('computeRudderAxis normalizes and clamps horizontal offset without returning -0', () => {
  assert.equal(computeRudderAxis(20, 0), 0);
  assert.equal(computeRudderAxis(20, -10), 0);
  assert.equal(computeRudderAxis(Number.NaN, 50), 0);
  assert.ok(Object.is(computeRudderAxis(-0, 50), 0));
  assert.equal(computeRudderAxis(25, 50), 0.5);
  assert.equal(computeRudderAxis(-25, 50), -0.5);
  assert.equal(computeRudderAxis(120, 50), 1);
  assert.equal(computeRudderAxis(-120, 50), -1);
});

test('combineYawInputs sums active sources cleanly and clamps to [-1, 1]', () => {
  assert.ok(Object.is(combineYawInputs(0, -0, Number.NaN), 0));
  assert.equal(combineYawInputs(0.4, 0.35), 0.75);
  assert.equal(combineYawInputs(0.8, 0.6), 1);
  assert.equal(combineYawInputs(-0.8, -0.6), -1);
  assert.equal(combineYawInputs(-0.5, 0.5), 0);
});

test('computeSteeringMode matches airborne, derotation, and nose-gear rollout phases', () => {
  assert.equal(computeSteeringMode(false, false), 'rudder');
  assert.equal(computeSteeringMode(true, false), 'derotate');
  assert.equal(computeSteeringMode(true, true), 'nws');
  assert.equal(computeSteeringMode(false, true), 'nws');
});

test('formatYawReadout produces concise centered and directional readouts', () => {
  assert.equal(formatYawReadout(0), 'CTR');
  assert.equal(formatYawReadout(0.004), 'CTR');
  assert.equal(formatYawReadout(Number.NaN), 'CTR');
  assert.equal(formatYawReadout(-0.42), 'L 42%');
  assert.equal(formatYawReadout(0.854), 'R 85%');
  assert.equal(formatYawReadout(-1.5), 'L 100%');
  assert.equal(formatYawReadout(1.5), 'R 100%');
});

