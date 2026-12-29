import test from 'node:test';
import assert from 'node:assert/strict';
import {
  KSC_LANDMARKS,
  KSC_MAP_CENTER_X,
  KSC_MAP_CENTER_Z,
  KSC_MAP_DEPTH,
  KSC_MAP_MAX_X,
  KSC_MAP_MAX_Z,
  KSC_MAP_MIN_X,
  KSC_MAP_MIN_Z,
  KSC_MAP_WIDTH,
  MAX_BREWER_CAUSEWAY_Z,
  NASA_CAUSEWAY_Z,
  distToSegment,
  getAtlanticBeachX,
  getIndianRiverBanks,
  getKscSurfaceType,
  isInBananaRiver,
  isInsideRunwayClearZone,
  isInsideStructureClearZone,
  isOnCrawlerway,
  isOnTowway,
} from './kscLayout';
import { RUNWAY_LENGTH_M, RUNWAY_OVERRUN_M } from '../shuttlePhysics';

test('KSC map constants stay consistent', () => {
  assert.equal(KSC_MAP_WIDTH, KSC_MAP_MAX_X - KSC_MAP_MIN_X);
  assert.equal(KSC_MAP_DEPTH, KSC_MAP_MAX_Z - KSC_MAP_MIN_Z);
  assert.equal(KSC_MAP_CENTER_X, 0);
  assert.equal(KSC_MAP_CENTER_Z, 1000);
});

test('Runway 15 surface and overruns sit entirely on cleared dry land', () => {
  for (let z = RUNWAY_OVERRUN_M; z >= -RUNWAY_LENGTH_M - RUNWAY_OVERRUN_M; z -= 150) {
    assert.equal(getKscSurfaceType(0, z), 'cleared', `Runway centerline at z=${z} must be cleared`);
    assert.equal(getKscSurfaceType(-45, z), 'cleared', `Runway west edge at z=${z} must be cleared`);
    assert.equal(getKscSurfaceType(45, z), 'cleared', `Runway east edge at z=${z} must be cleared`);
  }
});

test('All iconic KSC landmarks and their full bounding corners sit on cleared dry land', () => {
  for (const [key, lm] of Object.entries(KSC_LANDMARKS)) {
    const samples: Array<[number, number]> = [
      [lm.x, lm.z],
      [lm.x - lm.halfW, lm.z - lm.halfD],
      [lm.x + lm.halfW, lm.z - lm.halfD],
      [lm.x - lm.halfW, lm.z + lm.halfD],
      [lm.x + lm.halfW, lm.z + lm.halfD],
    ];
    for (const [x, z] of samples) {
      assert.equal(getKscSurfaceType(x, z), 'cleared', `Landmark ${key} sample (${x}, ${z}) must be cleared`);
    }
    if (lm.z > -5000 && lm.z < 500) {
      assert.ok(Math.abs(lm.x) > 120, `Landmark ${key} encroaches on runway centerline`);
    }
  }
});

test('Coastal geography orders mainland, Indian River, Merritt Island, beach, and Atlantic Ocean across latitudes', () => {
  for (const z of [-3400, -200, 3000]) {
    const ir = getIndianRiverBanks(z);
    const beachX = getAtlanticBeachX(z);
    assert.ok(ir.westBankX < ir.eastBankX);
    assert.ok(ir.eastBankX < 0);
    assert.ok(beachX > 5000);

    assert.equal(getKscSurfaceType(ir.westBankX - 900, z), 'land');
    assert.equal(getKscSurfaceType((ir.westBankX + ir.eastBankX) / 2, z), 'lagoon');
    assert.equal(getKscSurfaceType(ir.eastBankX - 50, z), 'marsh');
    assert.equal(getKscSurfaceType(beachX, z), 'beach');
    assert.equal(getKscSurfaceType(beachX + 1200, z), 'ocean');
  }
  assert.equal(getKscSurfaceType(-2750, -1150), 'land', 'Spoil island rises above lagoon');
  assert.equal(getKscSurfaceType(0, -200), 'cleared', 'SLF sits on Merritt Island');
  assert.equal(getKscSurfaceType(760, -850), 'lagoon', 'Marsh pond center is water');
});

test('isInBananaRiver covers VAB turning basin while sparing VAB pad', () => {
  assert.equal(isInBananaRiver(3150, -2900), true, 'VAB turning basin is water');
  assert.equal(isInBananaRiver(KSC_LANDMARKS.vab.x, KSC_LANDMARKS.vab.z), false);
  assert.equal(isInBananaRiver(0, -1500), false);
  assert.equal(isInBananaRiver(2450, 8400), true, 'Mosquito Lagoon north basin is water');
});

test('distToSegment handles interior projections, clamped endpoints, and zero-length segments', () => {
  assert.equal(distToSegment(5, 3, 0, 0, 10, 0), 3);
  assert.equal(distToSegment(-4, 3, 0, 0, 10, 0), 5);
  assert.equal(distToSegment(14, 3, 0, 0, 10, 0), 5);
  assert.equal(distToSegment(3, 4, 0, 0, 0, 0), 5);
});

test('Twin crawlerway and SLF towway connect terminals without crossing unrelated areas', () => {
  assert.equal(isOnCrawlerway(3200, -3150), true, 'Common trunk east of VAB');
  assert.equal(isOnCrawlerway(4720, -3650), true, 'LC-39A terminal');
  assert.equal(isOnCrawlerway(4460, -1450), true, 'LC-39B terminal');
  assert.equal(isOnCrawlerway(0, -1000), false);

  assert.equal(isOnTowway(-210, -2420), true, 'SLF south-mid apron start');
  assert.equal(isOnTowway(0, -3720), true, 'South perimeter leg');
  assert.equal(isOnTowway(2290, -2920), true, 'OPF/VAB terminal');
  assert.equal(isOnTowway(0, 0), false);
});

test('Clear zones protect runway, landmarks, crawlerways, towways, and causeways from foliage', () => {
  assert.equal(isInsideRunwayClearZone(0, -2000), true);
  assert.equal(isInsideRunwayClearZone(0, 600), true);
  assert.equal(isInsideRunwayClearZone(-320, -1600), true);
  assert.equal(isInsideRunwayClearZone(950, -2000), false);

  assert.equal(isInsideStructureClearZone(KSC_LANDMARKS.vab.x, KSC_LANDMARKS.vab.z), true);
  assert.equal(isInsideStructureClearZone(3200, -3150), true);
  assert.equal(isInsideStructureClearZone(0, -3720), true);
  assert.equal(isInsideStructureClearZone(0, NASA_CAUSEWAY_Z), true);
  assert.equal(isInsideStructureClearZone(-3000, MAX_BREWER_CAUSEWAY_Z), true);
  assert.equal(isInsideStructureClearZone(-1200, 1000), false);
});
