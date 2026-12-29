import {
  GEAR_HEIGHT_M,
  createInitialShuttleState,
  snapshotReplayFrame,
  stepShuttlePhysics,
} from '@/lib/shuttlePhysics';
import { WEATHER_PRESETS, type ReplayFrame, type ShuttleState } from '@/lib/types';

/**
 * Generates a deterministic airborne final-approach replay demonstrating the sequential
 * Space Shuttle Orbiter landing gear deployment:
 *   - closed flush belly doors (`stowed`)
 *   - bi-parting doors swinging open (`doors_opening`)
 *   - nose & main struts swinging down (`extending`)
 *   - oleo telescoping & downlock bounce (`locking`)
 *   - locked down with attempted retract input ignored (`locked`)
 */
export function buildGearDemoReplay(): {
  frames: ReplayFrame[];
  deployTime: number;
  lockedTime: number | null;
} {
  const weather = WEATHER_PRESETS.fair.config;
  const st: ShuttleState = createInitialShuttleState('final', weather);
  // Start comfortably airborne above Runway 15 approach corridor so belly doors & gear read clearly
  st.x = 0;
  st.y = GEAR_HEIGHT_M + 160;
  st.z = -120;
  st.vx = 0;
  st.vy = -8;
  st.vz = -92; // ~179 kt steady approach
  st.pitch = 0.02;
  st.yaw = 0;
  st.roll = 0;
  st.gearExtension = 0;
  st.gearDownCommand = false;
  st.mainGearOnGround = false;
  st.noseGearOnGround = false;
  st.speedbrake = 0.25;
  st.phase = 'IGS';

  const frames: ReplayFrame[] = [snapshotReplayFrame(st)];
  const dt = 1 / 30;
  const deployAt = 0.8;
  let lockedTime: number | null = null;

  for (let i = 1; i <= 210; i++) {
    const t = i * dt;
    // Deliberately send gearDown: false after t = 1.15s to prove gear cannot retract once deployed!
    const gearInput = t >= deployAt && t < 1.15;
    stepShuttlePhysics(
      st,
      {
        pitch: 0.08,
        roll: 0,
        yaw: 0,
        speedbrake: 0.25,
        gearDown: gearInput,
        chuteDeployed: false,
        brakes: 0,
      },
      weather,
      dt
    );
    if (st.gearExtension >= 0.995 && lockedTime === null) {
      lockedTime = st.time;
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
    deployTime: deployAt,
    lockedTime,
  };
}
