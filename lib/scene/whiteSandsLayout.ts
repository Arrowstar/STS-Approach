/**
 * Deterministic White Sands Space Harbor / Northrup Strip 23 (Tularosa Basin, NM)
 * geography, elevation heightfield (gypsum dune field + San Andres & Sacramento Mountains),
 * and range landmark layout.
 *
 * Pure module (zero Three.js imports) for unit testing.
 *
 * Canonical frame for Runway 23 (heading 230° SW):
 * - Threshold at (0, 0, 0), landing toward -Z (SW)
 * - +X is pilot right (NW -> steep San Andres Mountains & alluvial fans)
 * - -X is pilot left (SE -> sculpted white gypsum dune field & distant Sacramento Mountains)
 * - +Z is NE (approach end over Tularosa Basin)
 */

import { fbm2 } from './edwardsLayout';

export type WhiteSandsSurfaceType =
  | 'gypsumFlat' // Hard-packed chalky-white Northrup Strip alkali flat
  | 'dunes' // Luminous wind-sculpted white gypsum dune field
  | 'lakeLucero' // Glistening mineral salt-crust ephemeral basin
  | 'alkaliRim' // Tan-ivory transition crust
  | 'alluvialFan' // Warm terracotta / pinkish gravelly bajada spilling off mountains
  | 'mountain' // Limestone/granite steep peaks (San Andres & Sacramento)
  | 'basin' // High-desert scrub plain
  | 'cleared'; // Runway corridor

export interface WhiteSandsLandmarkFootprint {
  id: string;
  x: number;
  z: number;
  halfW: number;
  halfD: number;
}

export const WSSH_MAP_MIN_X = -16000;
export const WSSH_MAP_MAX_X = 16000;
export const WSSH_MAP_MIN_Z = -15000;
export const WSSH_MAP_MAX_Z = 19000;
export const WSSH_MAP_WIDTH = WSSH_MAP_MAX_X - WSSH_MAP_MIN_X; // 32 km
export const WSSH_MAP_DEPTH = WSSH_MAP_MAX_Z - WSSH_MAP_MIN_Z; // 34 km
export const WSSH_MAP_CENTER_X = (WSSH_MAP_MIN_X + WSSH_MAP_MAX_X) / 2;
export const WSSH_MAP_CENTER_Z = (WSSH_MAP_MIN_Z + WSSH_MAP_MAX_Z) / 2;

export const WSSH_LANDMARKS: Record<string, WhiteSandsLandmarkFootprint> = {
  controlTower: { id: 'controlTower', x: 265, z: -1580, halfW: 32, halfD: 32 },
  opsBuilding: { id: 'opsBuilding', x: 350, z: -1420, halfW: 56, halfD: 68 },
  hangar: { id: 'hangar', x: 420, z: -1950, halfW: 72, halfD: 64 },
  radarSiteA: { id: 'radarSiteA', x: 580, z: -980, halfW: 48, halfD: 48 },
  radarSiteB: { id: 'radarSiteB', x: -340, z: -2650, halfW: 46, halfD: 46 },
  propellantBunkers: { id: 'propellantBunkers', x: 640, z: -2420, halfW: 85, halfD: 75 },
  cinetheodolite1: { id: 'cinetheodolite1', x: -290, z: -480, halfW: 24, halfD: 24 },
  cinetheodolite2: { id: 'cinetheodolite2', x: 310, z: -3850, halfW: 24, halfD: 24 },
  cinetheodolite3: { id: 'cinetheodolite3', x: -330, z: -4680, halfW: 24, halfD: 24 },
};

/**
 * Signed distance (< 0 inside) to the primary gypsum alkali flat containing Northrup Strip 23 & 17/35.
 */
export function alkaliFlatSdf(x: number, z: number): number {
  const dx = (x + 220) / 2150;
  const dz = (z + 2800) / 6200;
  const wobble = (fbm2(x * 0.00032 + 2.4, z * 0.00032 - 1.7, 3) - 0.5) * 0.16;
  return Math.hypot(dx, dz) - 1 + wobble;
}

/**
 * Signed distance (< 0 inside) to the iconic glistening salt crust of Lake Lucero.
 */
export function lakeLuceroSdf(x: number, z: number): number {
  const dx = (x - 2100) / 1450;
  const dz = (z + 8200) / 2600;
  const wobble = (fbm2(x * 0.00045 - 3.1, z * 0.00045 + 5.2, 3) - 0.5) * 0.2;
  return Math.hypot(dx, dz) - 1 + wobble;
}

/**
 * Signed distance (< 0 inside) to the sculpted White Sands gypsum dune field east/left of the strip.
 */
export function gypsumDuneFieldSdf(x: number, z: number): number {
  const dx = (x + 4250) / 2650;
  const dz = (z + 1800) / 6900;
  const lobe2Dx = (x + 2900) / 1900;
  const lobe2Dz = (z - 5200) / 3600;
  const d1 = Math.hypot(dx, dz) - 1;
  const d2 = Math.hypot(lobe2Dx, lobe2Dz) - 1;
  const wobble = (fbm2(x * 0.00028 + 7.5, z * 0.00028 + 1.1, 3) - 0.5) * 0.18;
  return Math.min(d1, d2) + wobble;
}

export function getWhiteSandsTerrainHeightWithSdf(
  x: number,
  z: number,
  duneSdf: number,
  luceroSdf: number
): number {
  if (Math.abs(x) < 1200 && z > -7600 && z < 7800) return 0;
  if (luceroSdf < 0.08) return 0;

  let h = 0;

  if (duneSdf < 0.08 && x < -1150) {
    const mask = Math.max(0, Math.min(1, (0.08 - duneSdf) / 0.35));
    const warp = fbm2(x * 0.00075, z * 0.00075, 3) * 1800;
    const phase = (x * 0.88 + z * 0.46 + warp) * 0.0072;
    const wave = Math.pow(0.5 + 0.5 * Math.sin(phase + 0.45 * Math.sin(phase)), 1.35);
    const mod = 0.55 + 0.65 * fbm2(x * 0.00035 + 4.1, z * 0.00035 - 2.3, 3);
    h = Math.max(h, mask * mask * (4 + wave * 28) * mod);
  }

  const saLine = 5400 + Math.sin(z * 0.00024) * 950;
  const saDist = x - saLine;
  const sacLine = -9200 - Math.cos(z * 0.0002) * 800;
  const sacDist = sacLine - x;
  const orgDist = -z - 10800;
  const oscDist = z - 12800;

  if (saDist <= 0 && sacDist <= 0 && orgDist <= 0 && oscDist <= 0) {
    return h;
  }

  const ridgeBase = fbm2(x * 0.0002 + 6.4, z * 0.0002 - 8.1, 5);
  const crag = fbm2(x * 0.00072 - 1.3, z * 0.00072 + 4.7, 4);
  const jagged = Math.pow(Math.max(0, ridgeBase), 1.3) * 0.72 + Math.pow(Math.max(0, crag), 1.55) * 0.28;

  if (saDist > 0) {
    const t = Math.min(1, saDist / 7200);
    const fan = t * 140;
    const wall = Math.pow(t, 1.85) * (760 + jagged * 880);
    h = Math.max(h, fan + wall);
  }
  if (sacDist > 0) {
    const t = Math.min(1, sacDist / 6800);
    h = Math.max(h, Math.pow(t, 1.75) * (540 + jagged * 680));
  }
  if (orgDist > 0) {
    const t = Math.min(1, orgDist / 5800);
    h = Math.max(h, Math.pow(t, 1.8) * (420 + jagged * 560));
  }
  if (oscDist > 0) {
    const t = Math.min(1, oscDist / 6400);
    h = Math.max(h, Math.pow(t, 1.9) * (310 + jagged * 420));
  }

  return h;
}

/**
 * Returns crisp heightfield in meters above Northrup Strip elevation.
 * Keeps the active runway, safety corridor, Lake Lucero, and ops apron dead flat (0 m).
 */
export function getWhiteSandsTerrainHeight(x: number, z: number): number {
  if (Math.abs(x) < 1200 && z > -7600 && z < 7800) return 0;
  const luceroSdf = lakeLuceroSdf(x, z);
  if (luceroSdf < 0.08) return 0;
  const duneSdf = x < -1150 ? gypsumDuneFieldSdf(x, z) : 1;
  return getWhiteSandsTerrainHeightWithSdf(x, z, duneSdf, luceroSdf);
}

export function getWhiteSandsSurfaceType(x: number, z: number): WhiteSandsSurfaceType {
  if (isInsideWsshRunwayClearZone(x, z)) return 'cleared';
  if (lakeLuceroSdf(x, z) < 0) return 'lakeLucero';

  const elev = getWhiteSandsTerrainHeight(x, z);
  if (elev > 165) return 'mountain';
  if (elev > 22 && x > 3600) return 'alluvialFan';
  if (elev > 45 && x < -7600) return 'alluvialFan';

  if (gypsumDuneFieldSdf(x, z) < 0 && x < -1150) return 'dunes';
  if (alkaliFlatSdf(x, z) < -0.06) return 'gypsumFlat';
  if (alkaliFlatSdf(x, z) < 0.06) return 'alkaliRim';
  return 'basin';
}

export function isInsideWsshRunwayClearZone(x: number, z: number): boolean {
  return Math.abs(x) <= 180 && z <= 1050 && z >= -6550;
}

export function isInsideWsshStructureClearZone(x: number, z: number): boolean {
  for (const lm of Object.values(WSSH_LANDMARKS)) {
    if (Math.abs(x - lm.x) <= lm.halfW + 90 && Math.abs(z - lm.z) <= lm.halfD + 90) {
      return true;
    }
  }
  return false;
}
