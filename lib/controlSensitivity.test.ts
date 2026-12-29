import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_SENSITIVITY_PCT,
  MAX_SENSITIVITY_PCT,
  MIN_SENSITIVITY_PCT,
  applyTouchStickCurve,
  clampSensitivity,
  loadTouchSensitivity,
  saveTouchSensitivity,
  sensitivityLabel,
} from './controlSensitivity';

function installMockWindow(storageMap: Map<string, string>, throwOnAccess = false) {
  const original = (globalThis as { window?: unknown }).window;
  const mockStorage = {
    getItem(key: string) {
      if (throwOnAccess) throw new Error('Storage denied');
      return storageMap.get(key) ?? null;
    },
    setItem(key: string, value: string) {
      if (throwOnAccess) throw new Error('Quota exceeded');
      storageMap.set(key, value);
    },
  };
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    writable: true,
    value: { localStorage: mockStorage },
  });
  return () => {
    if (original === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      Object.defineProperty(globalThis, 'window', {
        configurable: true,
        writable: true,
        value: original,
      });
    }
  };
}

test('clampSensitivity keeps values strictly within configured bounds and handles non-finite inputs', () => {
  assert.equal(clampSensitivity(10), MIN_SENSITIVITY_PCT);
  assert.equal(clampSensitivity(0), MIN_SENSITIVITY_PCT);
  assert.equal(clampSensitivity(-50), MIN_SENSITIVITY_PCT);
  assert.equal(clampSensitivity(240), MAX_SENSITIVITY_PCT);
  assert.equal(clampSensitivity(72.4), 72);
  assert.equal(clampSensitivity(72.6), 73);
  assert.equal(clampSensitivity(Number.NaN), DEFAULT_SENSITIVITY_PCT);
  assert.equal(clampSensitivity(Number.POSITIVE_INFINITY), DEFAULT_SENSITIVITY_PCT);
  assert.equal(clampSensitivity(Number.NEGATIVE_INFINITY), DEFAULT_SENSITIVITY_PCT);
});

test('applyTouchStickCurve zeroes deadzone and non-finite inputs without returning -0', () => {
  assert.equal(applyTouchStickCurve(0, 100), 0);
  assert.ok(Object.is(applyTouchStickCurve(-0, 100), 0));
  assert.equal(applyTouchStickCurve(0.02, 100), 0);
  assert.equal(applyTouchStickCurve(0.04, 100), 0);
  assert.equal(applyTouchStickCurve(-0.04, 100), 0);
  assert.equal(applyTouchStickCurve(Number.NaN, 65), 0);
  assert.equal(applyTouchStickCurve(Number.POSITIVE_INFINITY, 65), 0);
  assert.equal(applyTouchStickCurve(Number.NEGATIVE_INFINITY, 65), 0);
});

test('applyTouchStickCurve is strictly odd-symmetric and monotonic outside deadzone', () => {
  const inputs = [0.1, 0.25, 0.5, 0.75, 1.0];
  for (const sens of [25, 65, 100, 150]) {
    let prev = 0;
    for (const x of inputs) {
      const y = applyTouchStickCurve(x, sens);
      assert.ok(y > prev, `Expected curve to increase at x=${x}, sens=${sens}`);
      assert.ok(y <= 1, `Expected curve <= 1 at x=${x}, sens=${sens}`);
      assert.equal(applyTouchStickCurve(-x, sens), -y, 'Curve should be odd-symmetric');
      prev = y;
    }
  }
});

test('lower sensitivity produces gentler deflection than higher sensitivity', () => {
  const gentle = applyTouchStickCurve(0.5, 45);
  const medium = applyTouchStickCurve(0.5, 80);
  const high = applyTouchStickCurve(0.5, 130);
  assert.ok(gentle > 0 && gentle < medium);
  assert.ok(medium < high);
  assert.ok(high <= 1);
  assert.ok(applyTouchStickCurve(0.5, 50) / 0.5 < applyTouchStickCurve(1, 50), 'Exponential softening near center');
});

test('full stick deflection clamps to [-1, 1] and handles out-of-range axes', () => {
  assert.equal(applyTouchStickCurve(1, 150), 1);
  assert.equal(applyTouchStickCurve(-1, 150), -1);
  assert.equal(applyTouchStickCurve(3.5, 150), 1);
  assert.equal(applyTouchStickCurve(-3.5, 50), -0.5);
  assert.equal(applyTouchStickCurve(1, 50), 0.5);
});

test('sensitivityLabel maps every boundary accurately', () => {
  assert.equal(sensitivityLabel(25), 'Very gentle');
  assert.equal(sensitivityLabel(45), 'Very gentle');
  assert.equal(sensitivityLabel(46), 'Gentle');
  assert.equal(sensitivityLabel(75), 'Gentle');
  assert.equal(sensitivityLabel(76), 'Balanced');
  assert.equal(sensitivityLabel(110), 'Balanced');
  assert.equal(sensitivityLabel(111), 'Responsive');
  assert.equal(sensitivityLabel(150), 'Responsive');
});

test('loadTouchSensitivity and saveTouchSensitivity round-trip and sanitize invalid localStorage values', () => {
  const store = new Map<string, string>();
  const restore = installMockWindow(store);
  try {
    assert.equal(loadTouchSensitivity(), DEFAULT_SENSITIVITY_PCT);

    assert.equal(saveTouchSensitivity(112.6), 113);
    assert.equal(loadTouchSensitivity(), 113);

    assert.equal(saveTouchSensitivity(999), MAX_SENSITIVITY_PCT);
    assert.equal(loadTouchSensitivity(), MAX_SENSITIVITY_PCT);

    // Invalid / corrupted / null fields must fall back to DEFAULT_SENSITIVITY_PCT, never clamp null->0->25
    store.set('sts_approach_settings_v1', '{bad json');
    assert.equal(loadTouchSensitivity(), DEFAULT_SENSITIVITY_PCT);

    store.set('sts_approach_settings_v1', 'null');
    assert.equal(loadTouchSensitivity(), DEFAULT_SENSITIVITY_PCT);

    store.set('sts_approach_settings_v1', JSON.stringify({ touchSensitivityPct: null }));
    assert.equal(loadTouchSensitivity(), DEFAULT_SENSITIVITY_PCT);

    store.set('sts_approach_settings_v1', JSON.stringify({ touchSensitivityPct: '' }));
    assert.equal(loadTouchSensitivity(), DEFAULT_SENSITIVITY_PCT);

    store.set('sts_approach_settings_v1', JSON.stringify({ touchSensitivityPct: '90' }));
    assert.equal(loadTouchSensitivity(), DEFAULT_SENSITIVITY_PCT);

    store.set('sts_approach_settings_v1', JSON.stringify({ touchSensitivityPct: 10 }));
    assert.equal(loadTouchSensitivity(), MIN_SENSITIVITY_PCT);
  } finally {
    restore();
  }
});

test('loadTouchSensitivity and saveTouchSensitivity handle storage errors gracefully', () => {
  const restore = installMockWindow(new Map(), true);
  try {
    assert.equal(loadTouchSensitivity(), DEFAULT_SENSITIVITY_PCT);
    assert.equal(saveTouchSensitivity(88), 88);
  } finally {
    restore();
  }
});
