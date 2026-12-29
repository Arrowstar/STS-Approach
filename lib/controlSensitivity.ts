const SETTINGS_STORAGE_KEY = 'sts_approach_settings_v1';

export const MIN_SENSITIVITY_PCT = 25;
export const MAX_SENSITIVITY_PCT = 150;
export const DEFAULT_SENSITIVITY_PCT = 65;

export function clampSensitivity(pct: number): number {
  if (!Number.isFinite(pct)) return DEFAULT_SENSITIVITY_PCT;
  return Math.round(Math.max(MIN_SENSITIVITY_PCT, Math.min(MAX_SENSITIVITY_PCT, pct)));
}

/**
 * Applies a pilot-friendly deadzone + exponential precision curve + linear sensitivity scale
 * to a normalized virtual flight stick axis in [-1, 1].
 */
export function applyTouchStickCurve(rawAxis: number, sensitivityPct: number): number {
  if (!Number.isFinite(rawAxis)) return 0;
  const clamped = Math.max(-1, Math.min(1, rawAxis));
  const mag = Math.abs(clamped);
  const deadzone = 0.04;
  if (mag <= deadzone) return 0;

  const normalized = (mag - deadzone) / (1 - deadzone);
  const scale = clampSensitivity(sensitivityPct) / 100;
  // Slightly stronger exponential softening at lower sensitivity for gentle flare precision
  const expo = scale < 0.8 ? 1.8 : 1.45;
  const curved = Math.pow(normalized, expo) * scale;
  const out = Math.min(1, curved) * Math.sign(clamped);
  return out === 0 ? 0 : out;
}

export function sensitivityLabel(pct: number): string {
  const val = clampSensitivity(pct);
  if (val <= 45) return 'Very gentle';
  if (val <= 75) return 'Gentle';
  if (val <= 110) return 'Balanced';
  return 'Responsive';
}

export function loadTouchSensitivity(): number {
  if (typeof window === 'undefined') return DEFAULT_SENSITIVITY_PCT;
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_SENSITIVITY_PCT;
    const parsed = JSON.parse(raw) as { touchSensitivityPct?: unknown };
    if (!parsed || typeof parsed !== 'object' || typeof parsed.touchSensitivityPct !== 'number') {
      return DEFAULT_SENSITIVITY_PCT;
    }
    return clampSensitivity(parsed.touchSensitivityPct);
  } catch {
    return DEFAULT_SENSITIVITY_PCT;
  }
}

export function saveTouchSensitivity(pct: number): number {
  const next = clampSensitivity(pct);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(
        SETTINGS_STORAGE_KEY,
        JSON.stringify({ touchSensitivityPct: next })
      );
    } catch {
      // Ignore storage quota/privacy errors
    }
  }
  return next;
}
