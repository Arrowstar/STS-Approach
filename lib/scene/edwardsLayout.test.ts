import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getCompassRoseCenter,
  getConcreteRunwayTransformInEdw17,
  getEdwardsAuxiliaryRunways,
  getEdwardsLandmarks,
  getEdwardsSurfaceType,
  getEdwardsTerrainHeight,
  isInRogersLakebed,
  isInsideEdwardsRunwayClearZone,
} from './edwardsLayout';

test('Edwards active runways and approach corridors are strictly flat (0 m)', () => {
  for (const variant of ['edw22', 'edw17'] as const) {
    for (let z = -5600; z <= 6000; z += 400) {
      assert.equal(
        getEdwardsTerrainHeight(0, z, variant),
        0,
        `${variant} centerline at z=${z} must be dead flat`
      );
      assert.equal(
        getEdwardsTerrainHeight(150, z, variant),
        0,
        `${variant} right safety margin at z=${z} must be dead flat`
      );
      assert.equal(
        getEdwardsTerrainHeight(-150, z, variant),
        0,
        `${variant} left safety margin at z=${z} must be dead flat`
      );
    }
  }
});

test('Rogers Dry Lakebed compass rose lies inside the flat playa', () => {
  for (const variant of ['edw22', 'edw17'] as const) {
    const cr = getCompassRoseCenter(variant);
    assert.equal(isInRogersLakebed(cr.x, cr.z, variant), true);
    assert.equal(getEdwardsTerrainHeight(cr.x, cr.z, variant), 0);
    const surf = getEdwardsSurfaceType(cr.x, cr.z, variant);
    assert.ok(surf === 'playa' || surf === 'alkali' || surf === 'cleared');
  }
});

test('Edwards surrounding Mojave mountain ranges rise substantially', () => {
  // San Gabriel (-Z), Tehachapi (-X), Kramer Hills (+X)
  const sanGabriel = getEdwardsTerrainHeight(0, -14200, 'edw22');
  const tehachapi = getEdwardsTerrainHeight(-14000, -4000, 'edw22');
  const kramer = getEdwardsTerrainHeight(14000, 0, 'edw22');
  assert.ok(sanGabriel > 250, `San Gabriel peak expected >250 m, got ${sanGabriel}`);
  assert.ok(tehachapi > 250, `Tehachapi peak expected >250 m, got ${tehachapi}`);
  assert.ok(kramer > 100, `Kramer Hills expected >100 m, got ${kramer}`);
});

test('Edwards landmarks are clear of the active runway safety corridor', () => {
  for (const variant of ['edw22', 'edw17'] as const) {
    const lms = getEdwardsLandmarks(variant);
    for (const lm of Object.values(lms)) {
      assert.equal(
        isInsideEdwardsRunwayClearZone(lm.x, lm.z, variant),
        false,
        `${variant} landmark ${lm.id} must stay clear of runway zone`
      );
    }
  }
});

test('Edwards auxiliary strips and edw17 concrete runway reference are valid', () => {
  const strips22 = getEdwardsAuxiliaryRunways('edw22');
  const strips17 = getEdwardsAuxiliaryRunways('edw17');
  assert.ok(strips22.some((s) => s.id === '17_35'));
  assert.ok(!strips17.some((s) => s.id === '17_35'));
  const conc = getConcreteRunwayTransformInEdw17();
  assert.ok(Number.isFinite(conc.x) && Number.isFinite(conc.z) && Number.isFinite(conc.rotY));
});
