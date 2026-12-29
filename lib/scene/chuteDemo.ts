import {
  GEAR_HEIGHT_M,
  createInitialShuttleState,
  snapshotReplayFrame,
  stepShuttlePhysics,
} from '@/lib/shuttlePhysics';
import { WEATHER_PRESETS, type ReplayFrame, type ShuttleState } from '@/lib/types';

/**
 * Generates a realistic deterministic Runway 15 rollout replay covering touchdown,
 * nose derotation, mortar-fired ring-sail drag chute deployment, full deployed
 * deceleration, and auto-jettison below 55 kt.
 * Used for `?demo=chute` replay preview verification without needing external assets.
 */
export function buildChuteDemoReplay(): {
  frames: ReplayFrame[];
  touchdownTime: number;
  chuteDeployTime: number;
  jettisonTime: number | null;
} {
  const weather = WEATHER_PRESETS.crosswind.config;
  const st: ShuttleState = createInitialShuttleState('final', weather);
  st.x = 0;
  st.y = GEAR_HEIGHT_M;
  st.z = -580;
  st.vx = 0;
  st.vy = 0;
  st.vz = -92; // ~179 kt touchdown rollout speed
  st.pitch = 0.14;
  st.yaw = 0;
  st.roll = 0;
  st.gearExtension = 1;
  st.gearDownCommand = true;
  st.mainGearOnGround = true;
  st.noseGearOnGround = false;
  st.speedbrake = 0.55;
  st.phase = 'DEROTATION';
  st.touchdown = {
    time: 0,
    distancePastThresholdFt: 1903,
    centerlineOffsetFt: 0,
    verticalSpeedFps: 2.1,
    horizontalSpeedKeas: 179,
    groundSpeedKt: 179,
    bankAngleDeg: 0,
    headingDeg: 150,
    headingErrorDeg: 0,
    pitchDeg: 8.0,
    onRunway: true,
    gearWasDown: true,
    x: 0,
    z: -580,
  };

  const frames: ReplayFrame[] = [snapshotReplayFrame(st)];
  const dt = 1 / 30;
  const deployAt = 1.4;
  let jettisonTime: number | null = null;

  for (let i = 1; i <= 1200; i++) {
    const t = i * dt;
    // Gentle rudder/NWS centerline hold (yaw > 0 steers right / +X; st.yaw > 0 turns left in heading)
    const steerYaw = Math.max(-0.45, Math.min(0.45, -st.x * 0.045 + st.yaw * 2.2));
    stepShuttlePhysics(
      st,
      {
        pitch: t < 2.2 ? -0.15 : 0,
        roll: 0,
        yaw: steerYaw,
        speedbrake: 0.9,
        gearDown: true,
        chuteDeployed: t >= deployAt,
        brakes: t > 9.5 ? 0.85 : t > 6.5 ? 0.55 : 0,
      },
      weather,
      dt
    );
    if (st.chuteState === 2 && jettisonTime === null) {
      jettisonTime = st.time;
    }
    const frame = snapshotReplayFrame(st);
    const done = frame.phase === 'STOPPED' || frame.phase === 'CRASHED';
    if (i % 2 === 0 || done) {
      frames.push(frame);
    }
    if (done) break;
  }

  return {
    frames,
    touchdownTime: 0,
    chuteDeployTime: deployAt,
    jettisonTime,
  };
}
