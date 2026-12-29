import * as THREE from 'three';
import { computePrecipitationState } from '../weatherEffects';

export interface RainSystemHandle {
  object: THREE.LineSegments;
  update: (params: {
    dt: number;
    time: number;
    cameraPos: THREE.Vector3;
    precipitationPct: number;
    windXMs: number;
    windZMs: number;
    airSpeedXMs: number;
    airSpeedYMs: number;
    airSpeedZMs: number;
    daylightFactor: number; // 0 = dark night, 1 = bright day
  }) => void;
  dispose: () => void;
}

const MAX_RAIN_DROPS = 900;
const BOX_W = 140;
const BOX_H = 92;
const BOX_D = 180;

/**
 * Single-draw-call 3D falling rain streak system centered on the active camera.
 * Streaks slant dynamically with wind and aircraft forward airspeed so high-speed
 * approach rain reads convincingly across the cockpit windscreen and in replay views.
 */
export function buildRainSystem(): RainSystemHandle {
  const positions = new Float32Array(MAX_RAIN_DROPS * 2 * 3);
  const drops = Array.from({ length: MAX_RAIN_DROPS }, (_, i) => {
    // Deterministic seeded scatter for crisp repeatable distribution
    const s1 = Math.sin(i * 12.9898 + 1.23) * 43758.5453;
    const s2 = Math.sin(i * 78.233 + 4.56) * 24634.6345;
    const s3 = Math.sin(i * 39.425 + 7.89) * 19532.4231;
    const f1 = s1 - Math.floor(s1);
    const f2 = s2 - Math.floor(s2);
    const f3 = s3 - Math.floor(s3);
    return {
      ox: (f1 - 0.5) * BOX_W,
      oy: (f2 - 0.5) * BOX_H,
      oz: (f3 - 0.5) * BOX_D,
      speedScale: 0.8 + (i % 7) * 0.06,
      lenScale: 0.78 + (i % 5) * 0.14,
    };
  });

  const geometry = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(positions, 3);
  posAttr.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position', posAttr);
  geometry.setDrawRange(0, 0);

  const material = new THREE.LineBasicMaterial({
    color: 0xcfe4ff,
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
    fog: false,
  });

  const object = new THREE.LineSegments(geometry, material);
  object.frustumCulled = false;
  object.visible = false;
  object.renderOrder = 12;

  const wrap = (val: number, span: number): number => {
    const half = span * 0.5;
    let r = (val + half) % span;
    if (r < 0) r += span;
    return r - half;
  };

  let initialized = false;
  let lastCamX = 0;
  let lastCamY = 0;
  let lastCamZ = 0;

  const update: RainSystemHandle['update'] = ({
    dt,
    cameraPos,
    precipitationPct,
    windXMs,
    windZMs,
    airSpeedXMs,
    airSpeedYMs,
    airSpeedZMs,
    daylightFactor,
  }) => {
    const state = computePrecipitationState(precipitationPct);
    if (state.intensity < 0.01) {
      object.visible = false;
      geometry.setDrawRange(0, 0);
      return;
    }

    object.visible = true;
    const activeCount = Math.max(120, Math.round(MAX_RAIN_DROPS * state.streakCountRatio));
    geometry.setDrawRange(0, activeCount * 2);

    // Subtle lighting tint: cool crisp silver in daylight, dimmer moonlight slate at night
    const dl = Math.max(0, Math.min(1, daylightFactor));
    material.color.setRGB(0.68 + dl * 0.24, 0.78 + dl * 0.18, 0.92 + dl * 0.08);
    material.opacity = state.opacity * (0.58 + dl * 0.42);

    // Relative airflow past camera (rain moves opposite to aircraft motion, with wind)
    const relVx = Math.max(-95, Math.min(95, windXMs * 0.65 - airSpeedXMs * 0.42));
    const relVz = Math.max(-95, Math.min(95, windZMs * 0.65 - airSpeedZMs * 0.42));
    const relVy = Math.max(-75, Math.min(-18, -state.fallSpeedMs - airSpeedYMs * 0.25));

    // Stretch length slightly with relative speed so storm-speed approach rain looks brisk
    const streakDur = 0.055 + state.intensity * 0.032;
    const sx = relVx * streakDur;
    const sy = relVy * streakDur;
    const sz = relVz * streakDur;

    // Shift drop offsets opposite to camera delta so streaks stream seamlessly past aircraft
    const dCamX = initialized ? cameraPos.x - lastCamX : 0;
    const dCamY = initialized ? cameraPos.y - lastCamY : 0;
    const dCamZ = initialized ? cameraPos.z - lastCamZ : 0;
    lastCamX = cameraPos.x;
    lastCamY = cameraPos.y;
    lastCamZ = cameraPos.z;
    initialized = true;

    const camX = cameraPos.x;
    const camY = cameraPos.y;
    const camZ = cameraPos.z;
    const safeDt = Math.min(dt, 0.05);

    for (let i = 0; i < activeCount; i++) {
      const d = drops[i];
      // Prevent rain dropping endlessly below ground when viewing near surface
      d.ox = wrap(d.ox + relVx * safeDt * d.speedScale - dCamX, BOX_W);
      d.oy = wrap(d.oy + relVy * safeDt * d.speedScale - dCamY, BOX_H);
      d.oz = wrap(d.oz + relVz * safeDt * d.speedScale - dCamZ, BOX_D);

      const x0 = camX + d.ox;
      const y0 = camY + d.oy;
      const z0 = camZ + d.oz;
      const ls = d.lenScale;
      const base = i * 6;
      positions[base] = x0;
      positions[base + 1] = y0;
      positions[base + 2] = z0;
      positions[base + 3] = x0 + sx * ls;
      positions[base + 4] = y0 + sy * ls;
      positions[base + 5] = z0 + sz * ls;
    }

    posAttr.needsUpdate = true;
  };

  return {
    object,
    update,
    dispose: () => {
      geometry.dispose();
      material.dispose();
    },
  };
}
