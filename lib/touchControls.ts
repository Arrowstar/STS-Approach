/**
 * Pure helpers for multi-touch pointer isolation and instant button activation.
 */

export const CLICK_DEDUPE_WINDOW_MS = 700;

export function shouldAcceptPointer(
  activePointerId: number | null,
  incomingPointerId: number
): boolean {
  return activePointerId === null || activePointerId === incomingPointerId;
}

export function shouldReleasePointer(
  activePointerId: number | null,
  incomingPointerId: number
): boolean {
  return activePointerId !== null && activePointerId === incomingPointerId;
}

export function isPrimaryPointerDown(button: number, pointerType: string): boolean {
  if (pointerType === 'mouse') {
    return button === 0;
  }
  return true;
}

/**
 * Prevents double invocation when a control triggers immediately on pointerdown
 * and the browser subsequently emits a synthetic click event.
 * Keyboard activations (detail === 0) are always allowed.
 */
export function shouldFireClick(
  detail: number,
  lastPointerDownMs: number | null,
  nowMs: number,
  windowMs: number = CLICK_DEDUPE_WINDOW_MS
): boolean {
  if (detail === 0) return true;
  if (lastPointerDownMs === null) return true;
  const elapsed = nowMs - lastPointerDownMs;
  return elapsed < 0 || elapsed > windowMs;
}

export interface StickVector {
  x: number;
  y: number;
  normX: number;
  normY: number;
}

export function computeStickVector(dx: number, dy: number, maxR: number): StickVector {
  if (!Number.isFinite(maxR) || maxR <= 0) {
    return { x: 0, y: 0, normX: 0, normY: 0 };
  }
  const safeDx = Number.isFinite(dx) ? dx : 0;
  const safeDy = Number.isFinite(dy) ? dy : 0;
  const dist = Math.hypot(safeDx, safeDy);
  let clampedX = safeDx;
  let clampedY = safeDy;
  if (dist > maxR) {
    const scale = maxR / dist;
    clampedX = safeDx * scale;
    clampedY = safeDy * scale;
  }
  return {
    x: clampedX,
    y: clampedY,
    normX: clampedX / maxR,
    normY: clampedY / maxR,
  };
}

export type SteeringMode = 'rudder' | 'derotate' | 'nws';

/**
 * Computes normalized horizontal rudder / nose-wheel steering input in [-1, 1]
 * from pointer offset relative to track center. Avoids returning -0.
 */
export function computeRudderAxis(dx: number, halfTrackWidth: number): number {
  if (!Number.isFinite(halfTrackWidth) || halfTrackWidth <= 0) return 0;
  if (!Number.isFinite(dx)) return 0;
  const raw = Math.max(-1, Math.min(1, dx / halfTrackWidth));
  return raw === 0 ? 0 : raw;
}

/**
 * Combines multiple yaw input sources (keyboard Q/E, rudder/NWS bar, stick NWS)
 * into a single clamped command in [-1, 1]. Avoids returning -0.
 */
export function combineYawInputs(...sources: number[]): number {
  let sum = 0;
  for (const val of sources) {
    if (Number.isFinite(val)) sum += val;
  }
  const clamped = Math.max(-1, Math.min(1, sum));
  return clamped === 0 ? 0 : clamped;
}

/**
 * Resolves the active yaw/steering authority mode matching shuttlePhysics.ts.
 */
export function computeSteeringMode(
  mainGearOnGround: boolean,
  noseGearOnGround: boolean
): SteeringMode {
  if (noseGearOnGround) return 'nws';
  if (mainGearOnGround) return 'derotate';
  return 'rudder';
}

/**
 * Formats a compact monospaced deflection readout for the mobile Rudder/NWS bar.
 */
export function formatYawReadout(yaw: number): string {
  if (!Number.isFinite(yaw)) return 'CTR';
  const pct = Math.round(Math.max(-1, Math.min(1, yaw)) * 100);
  if (pct === 0) return 'CTR';
  return pct < 0 ? `L ${Math.abs(pct)}%` : `R ${pct}%`;
}

