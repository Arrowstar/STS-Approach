import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeLightingState,
  generateStarfield,
  getTimeOfDayPreset,
  lerpHex,
} from './lightingPresets';

test('lerpHex interpolates endpoints and clamps out-of-range alpha', () => {
  assert.equal(lerpHex(0x000000, 0xffffff, 0), 0x000000);
  assert.equal(lerpHex(0x000000, 0xffffff, 1), 0xffffff);
  assert.equal(lerpHex(0x000000, 0xffffff, -2), 0x000000);
  assert.equal(lerpHex(0x000000, 0xffffff, 3), 0xffffff);
  assert.equal(lerpHex(0x000000, 0x643210, 0.5), 0x321908);
});

test('Day, Dusk, Night, and Dawn sun/moon geometry aligns with KSC Runway 15 geography', () => {
  const day = getTimeOfDayPreset('day');
  const dusk = getTimeOfDayPreset('dusk');
  const night = getTimeOfDayPreset('night');
  const dawn = getTimeOfDayPreset('dawn');

  // Day sun is well above horizon
  assert.ok(day.sunDir.y > 0.4, 'Day sun must be high');
  assert.equal(day.starVisibility, 0, 'No stars during clear midday');
  assert.equal(day.nightMapIntensity, 0, 'No city night glow map during clear day');

  // Dusk sets west (-X across Indian River Lagoon)
  assert.ok(dusk.sunDir.x < -0.5, 'Dusk sun sets in the west (-X)');
  assert.ok(dusk.sunDir.y > 0 && dusk.sunDir.y < 0.2, 'Dusk sun is low on horizon');
  assert.ok(dusk.starVisibility > 0.2, 'Early stars appear at dusk');
  assert.ok(dusk.groundLightIntensity > 0.7, 'Ground lights illuminate at dusk');

  // Dawn rises east (+X over Cape Canaveral / Atlantic Ocean)
  assert.ok(dawn.sunDir.x > 0.5, 'Dawn sun rises in the east (+X)');
  assert.ok(dawn.sunDir.y > 0 && dawn.sunDir.y < 0.2, 'Dawn sun is low on horizon');
  assert.ok(dawn.groundLightIntensity > 0.5, 'Runway lighting remains active at dawn');

  // Night sun is below horizon, moon is up, full stars & full ground lighting
  assert.ok(night.sunDir.y < 0, 'Night sun is below horizon');
  assert.ok(night.moonDir.y > 0.2, 'Night moon illuminates from above horizon');
  assert.ok(night.starVisibility > 0.9, 'Stars are brightly visible on fair night');
  assert.equal(night.groundLightIntensity, 1.0);
  assert.equal(night.nightMapIntensity, 1.0);
  assert.ok(night.keyLightIntensity < day.keyLightIntensity);
  assert.ok(night.envIntensity < day.envIntensity);
});

test('Overcast weather dims sunlight, hides stars, increases fog density, and boosts daytime ground lights', () => {
  const clearDay = computeLightingState('day', 10, 14);
  const stormDay = computeLightingState('day', 98, 1.8);
  assert.ok(stormDay.keyLightIntensity < clearDay.keyLightIntensity);
  assert.ok(stormDay.fogDensity > clearDay.fogDensity);
  assert.ok(stormDay.groundLightIntensity > clearDay.groundLightIntensity);
  assert.ok(stormDay.cloudOpacity > clearDay.cloudOpacity);

  const clearNight = computeLightingState('night', 5, 14);
  const overcastNight = computeLightingState('night', 95, 2.0);
  assert.equal(clearNight.starVisibility, 1.0);
  assert.equal(overcastNight.starVisibility, 0, 'Heavy overcast obscures night stars');
  assert.ok(overcastNight.moonIntensity < clearNight.moonIntensity);
});

test('generateStarfield is deterministic and keeps all stars in the upper hemisphere', () => {
  const a = generateStarfield(120, 32000, 42);
  const b = generateStarfield(120, 32000, 42);
  assert.equal(a.length, 120);
  assert.deepEqual(a, b);
  for (const s of a) {
    assert.ok(s.y > 0, 'Stars must stay above horizon');
    const dist = Math.hypot(s.x, s.y, s.z);
    assert.ok(Math.abs(dist - 32000) < 1e-2, 'Stars lie on celestial dome radius');
    assert.ok(s.r >= 0 && s.r <= 1);
    assert.ok(s.g >= 0 && s.g <= 1);
    assert.ok(s.b >= 0 && s.b <= 1);
  }
});
