import assert from 'node:assert/strict';
import test from 'node:test';
import {
  GEAR_DOOR_OPEN_RAD,
  GEAR_STOWED_ANGLE_RAD,
  classifyGearStage,
  evaluateGearPose,
  latchGearCommand,
} from './gearAnimation';
import { buildGearDemoReplay } from './gearDemo';

test('classifyGearStage maps extension ranges and non-finite inputs cleanly', () => {
  assert.equal(classifyGearStage(0), 'stowed');
  assert.equal(classifyGearStage(-0.5), 'stowed');
  assert.equal(classifyGearStage(Number.NaN), 'stowed');
  assert.equal(classifyGearStage(0.1), 'doors_opening');
  assert.equal(classifyGearStage(0.5), 'extending');
  assert.equal(classifyGearStage(0.9), 'locking');
  assert.equal(classifyGearStage(1.0), 'locked');
});

test('latchGearCommand strictly prevents retracting gear once deployed', () => {
  assert.equal(latchGearCommand(false, false), false);
  assert.equal(latchGearCommand(false, true), true);
  assert.equal(latchGearCommand(true, true), true);
  assert.equal(latchGearCommand(true, false), true, 'once commanded down, false must never retract gear');
});

test('evaluateGearPose transitions sequentially: stowed -> doors open -> struts extend -> oleo lock -> exact flush zero', () => {
  const stowed = evaluateGearPose({ gearExtension: 0, rudder: 0.8 });
  assert.equal(stowed.stage, 'stowed');
  assert.equal(stowed.doorOpenRad, 0);
  assert.equal(stowed.wellVisible, false);
  assert.equal(stowed.gearVisible, false);
  assert.equal(stowed.noseSteerRad, 0);
  assert.equal(stowed.landingLightFactor, 0);
  assert.equal(stowed.noseStrutAngleRad, GEAR_STOWED_ANGLE_RAD);
  assert.equal(stowed.mainStrutAngleRad, GEAR_STOWED_ANGLE_RAD);

  const doors = evaluateGearPose({ gearExtension: 0.12, rudder: 0.8 });
  assert.equal(doors.stage, 'doors_opening');
  assert.equal(doors.wellVisible, true);
  assert.ok(doors.doorOpenRad > 0.8, 'belly doors should swing open before struts drop');
  assert.equal(doors.gearVisible, false, 'struts should stay tucked until doors clear');

  const extending = evaluateGearPose({ gearExtension: 0.52, rudder: 0.8 });
  assert.equal(extending.stage, 'extending');
  assert.equal(extending.gearVisible, true);
  assert.ok(extending.doorOpenRad > GEAR_DOOR_OPEN_RAD * 0.98, 'doors should be fully open during extension');
  assert.ok(
    extending.noseStrutAngleRad < extending.mainStrutAngleRad,
    'nose gear should lead main gear slightly during sequence'
  );
  assert.ok(extending.oleoExtension > 0.25 && extending.oleoExtension < 0.98);
  assert.equal(extending.noseSteerRad, 0, 'nose wheel steering stays locked straight until downlock');

  const locking = evaluateGearPose({ gearExtension: 0.88, rudder: 0.8 });
  assert.equal(locking.stage, 'locking');
  assert.ok(locking.landingLightFactor > 0.9, 'nose landing light should be on near downlock');

  const locked = evaluateGearPose({ gearExtension: 1.0, rudder: 0.8 });
  assert.equal(locked.stage, 'locked');
  assert.equal(locked.noseStrutAngleRad, 0, 'locked nose strut must be exact vertical 0 for flush tire ground contact');
  assert.equal(locked.mainStrutAngleRad, 0, 'locked main strut must be exact vertical 0 for flush tire ground contact');
  assert.equal(locked.oleoExtension, 1.0);
  assert.equal(locked.braceUnfold, 1.0);
  assert.ok(locked.noseSteerRad < 0, 'steering follows rudder once locked');
});

test('buildGearDemoReplay sequences through all gear stages and never retracts when input drops false', () => {
  const demo = buildGearDemoReplay();
  assert.ok(demo.frames.length > 40);
  const stages = new Set(demo.frames.map((f) => classifyGearStage(f.gearExtension)));
  assert.ok(stages.has('stowed'));
  assert.ok(stages.has('doors_opening'));
  assert.ok(stages.has('extending'));
  assert.ok(stages.has('locking'));
  assert.ok(stages.has('locked'));
  assert.ok(demo.lockedTime !== null && demo.lockedTime > demo.deployTime + 1.8);

  // Strict monotonicity: gearExtension must never decrease on any consecutive frame
  for (let i = 1; i < demo.frames.length; i++) {
    assert.ok(
      demo.frames[i].gearExtension >= demo.frames[i - 1].gearExtension,
      `gear retracted from ${demo.frames[i - 1].gearExtension} to ${demo.frames[i].gearExtension} at frame ${i}`
    );
  }
  assert.equal(demo.frames[demo.frames.length - 1].gearExtension, 1);
});
