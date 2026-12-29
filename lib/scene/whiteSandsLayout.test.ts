import assert from 'node:assert/strict';
import test from 'node:test';
import {
  WSSH_LANDMARKS,
  getWhiteSandsSurfaceType,
  getWhiteSandsTerrainHeight,
  gypsumDuneFieldSdf,
  isInsideWsshRunwayClearZone,
  lakeLuceroSdf,
} from './whiteSandsLayout';

test('Northrup Strip 23 and approach corridor are strictly flat (0 m)', () => {
  for (let z = -6400; z <= 6400; z += 400) {
    assert.equal(getWhiteSandsTerrainHeight(0, z), 0, `Centerline at z=${z} must be flat`);
    assert.equal(getWhiteSandsTerrainHeight(160, z), 0, `Right margin at z=${z} must be flat`);
    assert.equal(getWhiteSandsTerrainHeight(-160, z), 0, `Left margin at z=${z} must be flat`);
  }
});

test('Lake Lucero salt flat is flat and classified accurately', () => {
  const lx = 2100;
  const lz = -8200;
  assert.ok(lakeLuceroSdf(lx, lz) < 0);
  assert.equal(getWhiteSandsTerrainHeight(lx, lz), 0);
  assert.equal(getWhiteSandsSurfaceType(lx, lz), 'lakeLucero');
});

test('White Sands gypsum dune field forms real sculpted relief off the left wing', () => {
  let maxDuneH = 0;
  let foundDunes = false;
  for (let x = -6000; x <= -1800; x += 250) {
    for (let z = -4000; z <= 2000; z += 250) {
      if (gypsumDuneFieldSdf(x, z) < -0.1) {
        foundDunes = true;
        maxDuneH = Math.max(maxDuneH, getWhiteSandsTerrainHeight(x, z));
      }
    }
  }
  assert.equal(foundDunes, true, 'Dune field SDF should cover area left of Northrup Strip');
  assert.ok(maxDuneH > 6, `Gypsum dunes expected >6 m relief, got ${maxDuneH}`);
});

test('San Andres and Sacramento Mountains rise sharply around Tularosa Basin', () => {
  const sanAndres = getWhiteSandsTerrainHeight(12500, -1500);
  const sacramento = getWhiteSandsTerrainHeight(-14500, -2000);
  assert.ok(sanAndres > 400, `San Andres wall expected >400 m, got ${sanAndres}`);
  assert.ok(sacramento > 250, `Sacramento range expected >250 m, got ${sacramento}`);
});

test('All White Sands range landmarks stay clear of the active runway corridor', () => {
  for (const lm of Object.values(WSSH_LANDMARKS)) {
    assert.equal(
      isInsideWsshRunwayClearZone(lm.x, lm.z),
      false,
      `Landmark ${lm.id} must stay clear of Northrup Strip 23`
    );
  }
});
