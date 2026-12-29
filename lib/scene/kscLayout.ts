/**
 * Deterministic real-world-inspired Kennedy Space Center (KSC) / Merritt Island
 * coastal geography & landmark layout.
 *
 * Coordinate system (matches shuttlePhysics.ts):
 * - Runway 15 threshold at (0, 0, 0)
 * - Runway runs toward -Z (SSE heading ~150° mag) to (0, 0, -4572)
 * - +X is east/northeast (left of pilot on approach -> VAB, LC-39A/B, Banana River, Atlantic Ocean)
 * - -X is west/southwest (right of pilot on approach -> SLF Tower, MDD, Indian River Lagoon, Titusville mainland)
 * - +Z is north/northwest (final approach from north, HAC turn)
 */

export type KscSurfaceType = 'ocean' | 'lagoon' | 'marsh' | 'beach' | 'land' | 'cleared';

export interface LandmarkFootprint {
  id: string;
  x: number;
  z: number;
  halfW: number;
  halfD: number;
}

/**
 * World region covered by the high-resolution regional KSC satellite map texture.
 * Sized to cover from HAC entry & Titusville mainland west to the Atlantic Ocean east.
 */
export const KSC_MAP_MIN_X = -13000;
export const KSC_MAP_MAX_X = 13000;
export const KSC_MAP_MIN_Z = -13000;
export const KSC_MAP_MAX_Z = 15000;
export const KSC_MAP_WIDTH = KSC_MAP_MAX_X - KSC_MAP_MIN_X; // 26 km
export const KSC_MAP_DEPTH = KSC_MAP_MAX_Z - KSC_MAP_MIN_Z; // 28 km
export const KSC_MAP_CENTER_X = (KSC_MAP_MIN_X + KSC_MAP_MAX_X) / 2;
export const KSC_MAP_CENTER_Z = (KSC_MAP_MIN_Z + KSC_MAP_MAX_Z) / 2;

export const KSC_LANDMARKS: Record<string, LandmarkFootprint> = {
  slfTower: { id: 'slfTower', x: -245, z: -1450, halfW: 36, halfD: 36 },
  slfOps: { id: 'slfOps', x: -335, z: -1580, halfW: 55, halfD: 75 },
  fireStation: { id: 'fireStation', x: -250, z: -1240, halfW: 42, halfD: 32 },
  mdd: { id: 'mdd', x: -260, z: -2420, halfW: 65, halfD: 75 },
  slfHangar: { id: 'slfHangar', x: -365, z: -2220, halfW: 55, halfD: 65 },
  slfWaterTower: { id: 'slfWaterTower', x: -395, z: -1790, halfW: 22, halfD: 22 },
  vab: { id: 'vab', x: 2650, z: -3150, halfW: 240, halfD: 200 },
  lcc: { id: 'lcc', x: 2940, z: -3360, halfW: 90, halfD: 70 },
  opf: { id: 'opf', x: 2290, z: -2920, halfW: 150, halfD: 130 },
  kscWaterTower: { id: 'kscWaterTower', x: 2460, z: -3520, halfW: 30, halfD: 30 },
  lc39a: { id: 'lc39a', x: 4720, z: -3650, halfW: 220, halfD: 220 },
  lc39b: { id: 'lc39b', x: 4460, z: -1450, halfW: 220, halfD: 220 },
};

/**
 * Iconic Merritt Island / Cape Canaveral Atlantic shoreline X coordinate for a given Z.
 * Slight convex Cape Canaveral curve bulging east around the launch complex.
 */
export function getAtlanticBeachX(z: number): number {
  const capeBulge = Math.exp(-Math.pow((z + 3200) / 7800, 2)) * 1350;
  const gentleWave = Math.sin(z * 0.00028) * 280 + Math.cos(z * 0.00072 + 1.1) * 140;
  return 5850 + capeBulge + gentleWave;
}

/**
 * Indian River Lagoon east & west banks (separating Titusville mainland from Merritt Island).
 * Lies west (-X) of Runway 15.
 */
export function getIndianRiverBanks(z: number): { westBankX: number; eastBankX: number } {
  const curve = Math.sin(z * 0.00024 + 0.5) * 420 + Math.cos(z * 0.00063) * 170;
  // Slightly wider lagoon near the south end (toward NASA Causeway)
  const widthFactor = 1 + 0.25 * Math.sin((z + 1000) * 0.00018);
  const eastBankX = -1750 + curve - (z > 3000 ? (z - 3000) * 0.06 : 0);
  const westBankX = eastBankX - 2450 * widthFactor;
  return { westBankX, eastBankX };
}

/**
 * Banana River Lagoon separating Merritt Island from Cape Canaveral barrier strip / east coast.
 * Lies south-east and north-east, framing the VAB & crawlerway peninsula without drowning them!
 */
export function isInBananaRiver(x: number, z: number): boolean {
  // Southern Banana River channel below the VAB & Turn Basin (curved natural northern shore)
  const southShore = -4350 + Math.sin(x * 0.00055) * 260 + Math.cos(x * 0.0011) * 140;
  if (z < southShore && x > 560 && x < getAtlanticBeachX(z) - 820) {
    // Preserve Merritt Island spine south of SLF
    const westEdge = 920 + Math.sin(z * 0.00045) * 280;
    if (z > -6200 && x < westEdge) return false;
    return true;
  }

  // Smooth organic east lagoon arm curving up north of LC-39B (no straight horizontal cut!)
  const eastArmCenter = 4580 + Math.sin(z * 0.00032 + 0.4) * 340;
  const eastArmHalfW = 780 + Math.cos(z * 0.00046) * 190;
  if (z > 400 && z < 12600) {
    const northFade = Math.min(1, (z - 400) / 1400);
    if (Math.abs(x - eastArmCenter) < eastArmHalfW * northFade) {
      return true;
    }
  }

  // Organic curved Mosquito Lagoon basin well north of Runway 15 approach (elliptical natural basin!)
  const mlDx = (x - 2450 + Math.sin(z * 0.0005) * 420) / 1380;
  const mlDz = (z - 8400 + Math.cos(x * 0.0004) * 340) / 4100;
  if (mlDx * mlDx + mlDz * mlDz < 1.0) {
    return true;
  }

  // Curved southern pocket of Mosquito Lagoon connecting smoothly toward east arm
  const ml2Dx = (x - 3550 + Math.sin(z * 0.0007) * 240) / 960;
  const ml2Dz = (z - 4750) / 1550;
  if (ml2Dx * ml2Dx + ml2Dz * ml2Dz < 1.0) {
    return true;
  }

  // VAB Turning Basin right east/south of VAB (iconic KSC barge basin!)
  if (x > 2920 && x < 3420 && z > -3060 && z < -2740) {
    return true;
  }

  return false;
}

/**
 * Spoil islands & marsh hammocks inside Indian River and Banana River lagoons.
 */
const SPOIL_ISLANDS: Array<{ x: number; z: number; rx: number; rz: number }> = [
  // Indian River spoil islands (visible west from final approach & title screen)
  { x: -2450, z: 450, rx: 140, rz: 240 },
  { x: -2750, z: -1150, rx: 160, rz: 290 },
  { x: -2320, z: -2650, rx: 130, rz: 210 },
  { x: -3150, z: -4100, rx: 180, rz: 310 },
  { x: -2850, z: 2400, rx: 190, rz: 330 },
  { x: -3350, z: 4600, rx: 220, rz: 390 },
  // Mosquito / Banana Lagoon islands
  { x: 2450, z: 5800, rx: 320, rz: 480 },
  { x: 1950, z: 8100, rx: 410, rz: 520 },
  { x: 4600, z: 3200, rx: 290, rz: 420 },
  { x: 4300, z: 5900, rx: 310, rz: 460 },
  { x: 2300, z: -6100, rx: 340, rz: 500 },
  { x: 3750, z: -6900, rx: 390, rz: 440 },
];

/**
 * Small organic wetland marsh ponds across Merritt Island near the SLF.
 * Gives that unmistakable Florida marshland texture on approach.
 */
const MARSH_PONDS: Array<{ x: number; z: number; rx: number; rz: number }> = [
  { x: 760, z: -850, rx: 180, rz: 260 },
  { x: 1120, z: -1950, rx: 230, rz: 320 },
  { x: 960, z: -3800, rx: 240, rz: 190 },
  { x: -940, z: -900, rx: 170, rz: 250 },
  { x: -1020, z: -3150, rx: 210, rz: 310 },
  { x: 880, z: 1450, rx: 220, rz: 300 },
  { x: -860, z: 1950, rx: 190, rz: 270 },
  { x: 1380, z: -200, rx: 210, rz: 250 },
  { x: 1780, z: -480, rx: 180, rz: 280 },
  { x: -1150, z: 420, rx: 160, rz: 240 },
  { x: 640, z: 2950, rx: 240, rz: 290 },
  { x: -980, z: 3650, rx: 220, rz: 260 },
];

/**
 * Keep Runway 15, overruns, ALS corridor, taxiway apron, and close-in approach clear of trees.
 */
export function isInsideRunwayClearZone(x: number, z: number): boolean {
  // Runway + overruns + wide mowed shoulders & flanking drainage canals
  if (Math.abs(x) < 235 && z > -5350 && z < 1650) return true;
  // Western SLF apron, MDD, Tower, Ops & Fire Station cleared campus
  if (x >= -490 && x <= 0 && z > -2650 && z < -1120) return true;
  return false;
}

export function isInsideStructureClearZone(x: number, z: number): boolean {
  for (const key of Object.keys(KSC_LANDMARKS)) {
    const lm = KSC_LANDMARKS[key];
    if (Math.abs(x - lm.x) < lm.halfW + 95 && Math.abs(z - lm.z) < lm.halfD + 95) {
      return true;
    }
  }
  // Keep Crawlerways clear
  if (isOnCrawlerway(x, z, 65)) return true;
  // Keep SLF Towway clear
  if (isOnTowway(x, z, 42)) return true;
  // Keep NASA Causeways clear
  if (Math.abs(z - NASA_CAUSEWAY_Z) < 60 && x > -5600 && x < 3100) return true;
  if (Math.abs(z - MAX_BREWER_CAUSEWAY_Z) < 55 && x > -6200 && x < 600) return true;
  return false;
}

export const NASA_CAUSEWAY_Z = -4850;
export const MAX_BREWER_CAUSEWAY_Z = 3350;

/**
 * Twin crawlerway paths connecting VAB (2650, -3150) to LC-39A (4720, -3650) and LC-39B (4460, -1450).
 */
export function distToSegment(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number
): number {
  const dx = bx - ax;
  const dz = bz - az;
  const lenSq = dx * dx + dz * dz;
  if (lenSq < 1e-6) return Math.hypot(px - ax, pz - az);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / lenSq));
  return Math.hypot(px - (ax + t * dx), pz - (az + t * dz));
}

export function isOnCrawlerway(x: number, z: number, halfWidth = 28): boolean {
  // Common trunk east out of VAB
  if (distToSegment(x, z, 2820, -3150, 3680, -3150) < halfWidth) return true;
  // Branch to LC-39A
  if (distToSegment(x, z, 3680, -3150, 4720, -3650) < halfWidth) return true;
  // Branch to LC-39B
  if (distToSegment(x, z, 3680, -3150, 4460, -1450) < halfWidth) return true;
  return false;
}

/**
 * Paved SLF Orbiter Towway connecting the SLF south-mid apron (-160, -2420)
 * around the south end of Runway 15 to the OPF/VAB complex (2290, -2920).
 */
export function isOnTowway(x: number, z: number, halfWidth = 18): boolean {
  if (distToSegment(x, z, -210, -2420, -440, -2950) < halfWidth) return true;
  if (distToSegment(x, z, -440, -2950, -440, -3720) < halfWidth) return true;
  if (distToSegment(x, z, -440, -3720, 480, -3720) < halfWidth) return true;
  if (distToSegment(x, z, 480, -3720, 1180, -3180) < halfWidth) return true;
  if (distToSegment(x, z, 1180, -3180, 2290, -2920) < halfWidth) return true;
  return false;
}

/**
 * Primary deterministic classifier for every (x, z) point in the KSC region.
 * Single source of truth shared by textures, water geometry, causeways, and foliage placement!
 */
export function getKscSurfaceType(x: number, z: number): KscSurfaceType {
  const beachX = getAtlanticBeachX(z);
  if (x > beachX + 180) return 'ocean';
  if (x > beachX - 160) return 'beach';

  // Spoil islands & marsh hammocks always rise above lagoons
  for (const isl of SPOIL_ISLANDS) {
    const d = Math.pow((x - isl.x) / isl.rx, 2) + Math.pow((z - isl.z) / isl.rz, 2);
    if (d < 0.72) return 'land';
    if (d < 1.0) return 'marsh';
  }

  // Indian River Lagoon (west of Merritt Island)
  const ir = getIndianRiverBanks(z);
  if (x > ir.westBankX && x < ir.eastBankX) {
    // Shallow marsh fringe near shoreline
    if (x < ir.westBankX + 130 || x > ir.eastBankX - 140) return 'marsh';
    return 'lagoon';
  }

  // Banana River & Mosquito Lagoon
  if (isInBananaRiver(x, z)) return 'lagoon';

  // Cleared Runway / SLF / VAB / LC-39 zones
  if (isInsideRunwayClearZone(x, z)) return 'cleared';
  for (const key of Object.keys(KSC_LANDMARKS)) {
    const lm = KSC_LANDMARKS[key];
    if (Math.abs(x - lm.x) < lm.halfW + 30 && Math.abs(z - lm.z) < lm.halfD + 30) {
      return 'cleared';
    }
  }

  // Coastal wetland ponds around Merritt Island
  for (const pond of MARSH_PONDS) {
    const d = Math.pow((x - pond.x) / pond.rx, 2) + Math.pow((z - pond.z) / pond.rz, 2);
    if (d < 0.65) return 'lagoon';
    if (d < 1.05) return 'marsh';
  }

  // Broad coastal salt marsh fringe just behind the Indian River east bank & Banana River
  if (x >= ir.eastBankX && x < ir.eastBankX + 260) return 'marsh';
  if (x > beachX - 420 && x <= beachX - 160) return 'marsh';

  return 'land';
}
