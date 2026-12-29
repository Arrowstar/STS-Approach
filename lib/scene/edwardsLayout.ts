/**
 * Deterministic Edwards Air Force Base / Rogers Dry Lakebed (Mojave Desert)
 * geography, elevation heightfield, intersecting lakebed runways, and landmark layout.
 *
 * Pure module (zero Three.js imports) so layout & clearance invariants are unit-tested.
 *
 * Canonical frame per active runway:
 * - Threshold at (0, 0, 0), landing toward -Z
 * - +X is pilot right, -X is pilot left
 * - +Z is approach side (before threshold)
 */

export type EdwardsVariant = 'edw22' | 'edw17';

export type EdwardsSurfaceType =
  | 'playa' // Rogers / Rosamond Dry Lake hard-packed tan clay
  | 'alkali' // Bright salt/mineral rim around lakebed edges
  | 'desert' // Mojave buff-ochre alluvial sand & creosote floor
  | 'alluvial' // Slightly darker gravelly bajada / alluvial fan
  | 'rocky' // Foothill scrub / oxidized sandstone ridge
  | 'apron' // Base flightline / concrete ramp
  | 'cleared'; // Runway safety corridor

export interface EdwardsLandmarkFootprint {
  id: string;
  x: number;
  z: number;
  halfW: number;
  halfD: number;
}

export interface LakebedStripSpec {
  id: string;
  label: string;
  cx: number;
  cz: number;
  lengthM: number;
  widthM: number;
  /** Y-rotation in radians (0 = aligned along Z axis) */
  rotYRad: number;
}

export const EDWARDS_MAP_MIN_X = -16000;
export const EDWARDS_MAP_MAX_X = 16000;
export const EDWARDS_MAP_MIN_Z = -15000;
export const EDWARDS_MAP_MAX_Z = 19000;
export const EDWARDS_MAP_WIDTH = EDWARDS_MAP_MAX_X - EDWARDS_MAP_MIN_X; // 32 km
export const EDWARDS_MAP_DEPTH = EDWARDS_MAP_MAX_Z - EDWARDS_MAP_MIN_Z; // 34 km
export const EDWARDS_MAP_CENTER_X = (EDWARDS_MAP_MIN_X + EDWARDS_MAP_MAX_X) / 2;
export const EDWARDS_MAP_CENTER_Z = (EDWARDS_MAP_MIN_Z + EDWARDS_MAP_MAX_Z) / 2;

const DEG = Math.PI / 180;

/**
 * Transform an Edwards "master" coordinate (oriented for Runway 22: heading 220° along -Z)
 * into the active canonical frame.
 * For `edw17`, Rogers Dry Lakebed is rotated by -50° (220 - 170 = 50°) and translated
 * so Lakebed Runway 17 threshold sits squarely at (0, 0, 0) running toward -Z.
 */
function masterToWorld(
  mx: number,
  mz: number,
  variant: EdwardsVariant
): { x: number; z: number } {
  if (variant === 'edw22') return { x: mx, z: mz };
  // In master edw22 coords, Lakebed 17 centerline runs through (~3250, -3550) toward azimuth -50 deg
  const ox = 2580;
  const oz = -1620;
  const dx = mx - ox;
  const dz = mz - oz;
  const ang = -50 * DEG;
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  return {
    x: dx * c - dz * s,
    z: dx * s + dz * c,
  };
}

export function worldToMaster(
  x: number,
  z: number,
  variant: EdwardsVariant
): { mx: number; mz: number } {
  if (variant === 'edw22') return { mx: x, mz: z };
  const ang = 50 * DEG;
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  return {
    mx: x * c - z * s + 2580,
    mz: x * s + z * c - 1620,
  };
}

/**
 * Fast deterministic integer bitwise pseudo-noise for natural Mojave arroyos, dry lake shorelines & ridges.
 */
export function hash2(x: number, z: number): number {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(z | 0, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function smoothNoise(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

export function fbm2(x: number, z: number, octaves = 4): number {
  let val = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    val += smoothNoise(x * freq, z * freq) * amp;
    freq *= 2.04;
    amp *= 0.48;
  }
  return val;
}

/**
 * Signed distance (< 0 inside) to Rogers Dry Lakebed's distinctive figure-8 / kidney playa
 * in master (edw22) coordinates.
 */
export function rogersLakebedSdfMaster(mx: number, mz: number): number {
  // Main central/south lobe right under Runway 17/35 and east of Runway 04/22
  const aX = (mx - 3150) / 2650;
  const aZ = (mz + 3950) / 4850;
  const lobeA = Math.hypot(aX, aZ) - 1;

  // Northern lobe curving slightly west toward North Base
  const bX = (mx - 2050) / 2150;
  const bZ = (mz + 7200) / 2850;
  const lobeB = Math.hypot(bX, bZ) - 1;

  // Southern rounded basin off Runway 22 overrun
  const cX = (mx - 2100) / 2050;
  const cZ = (mz + 100) / 2650;
  const lobeC = Math.hypot(cX, cZ) - 1;

  // Smooth union of the three organic lobes + scalloped shoreline wobble
  const k = 0.28;
  const dAB = Math.min(lobeA, lobeB) - Math.pow(Math.max(k - Math.abs(lobeA - lobeB), 0), 2) / (4 * k);
  const d = Math.min(dAB, lobeC) - Math.pow(Math.max(k - Math.abs(dAB - lobeC), 0), 2) / (4 * k);
  const wobble = (fbm2(mx * 0.00028, mz * 0.00028, 3) - 0.5) * 0.14;
  return d + wobble;
}

/**
 * Signed distance (< 0 inside) to Rosamond Dry Lake further southwest off the Runway 22 corridor.
 */
export function rosamondLakebedSdfMaster(mx: number, mz: number): number {
  const dx = (mx + 5600) / 2450;
  const dz = (mz + 9600) / 1850;
  const wobble = (fbm2(mx * 0.00034 + 5.1, mz * 0.00034 + 2.3, 3) - 0.5) * 0.16;
  return Math.hypot(dx, dz) - 1 + wobble;
}

export function isInRogersLakebed(x: number, z: number, variant: EdwardsVariant): boolean {
  const { mx, mz } = worldToMaster(x, z, variant);
  return rogersLakebedSdfMaster(mx, mz) < 0;
}

export function isInRosamondLakebed(x: number, z: number, variant: EdwardsVariant): boolean {
  const { mx, mz } = worldToMaster(x, z, variant);
  return rosamondLakebedSdfMaster(mx, mz) < 0;
}

/**
 * Returns the painted center of the famous ~1.2 km Rogers Dry Lakebed compass rose.
 */
export function getCompassRoseCenter(variant: EdwardsVariant): { x: number; z: number } {
  return masterToWorld(3850, -3450, variant);
}

/**
 * Returns Rogers Dry Lakebed intersecting runway markings (plus the concrete 04/22 runway
 * when viewing from the Lakebed 17 site).
 */
export function getEdwardsAuxiliaryRunways(variant: EdwardsVariant): LakebedStripSpec[] {
  const masterStrips: Array<{
    id: string;
    label: string;
    mx: number;
    mz: number;
    lengthM: number;
    widthM: number;
    masterRotY: number;
  }> = [
    { id: '15_33', label: '15/33', mx: 3320, mz: -3680, lengthM: 6100, widthM: 92, masterRotY: -70 * DEG },
    { id: '05_23', label: '05/23', mx: 2880, mz: -4150, lengthM: 5200, widthM: 88, masterRotY: 10 * DEG },
    { id: '07_25', label: '07/25', mx: 3050, mz: -2450, lengthM: 4600, widthM: 84, masterRotY: 30 * DEG },
    { id: '18_36', label: '18/36', mx: 2180, mz: -5700, lengthM: 4200, widthM: 82, masterRotY: -40 * DEG },
    { id: '12_30', label: '12/30', mx: 3650, mz: -5450, lengthM: 3800, widthM: 80, masterRotY: -100 * DEG },
  ];

  // For edw22, also paint Lakebed 17/35 across Rogers Dry Lake
  if (variant === 'edw22') {
    masterStrips.push({
      id: '17_35',
      label: '17/35',
      mx: 2820,
      mz: -4350,
      lengthM: 5486,
      widthM: 122,
      masterRotY: -50 * DEG,
    });
  }

  return masterStrips.map((s) => {
    const pos = masterToWorld(s.mx, s.mz, variant);
    const rotYRad = variant === 'edw22' ? s.masterRotY : s.masterRotY + 50 * DEG;
    return {
      id: s.id,
      label: s.label,
      cx: pos.x,
      cz: pos.z,
      lengthM: s.lengthM,
      widthM: s.widthM,
      rotYRad,
    };
  });
}

/**
 * Location & orientation of the main concrete Runway 04/22 when viewing from edw17.
 */
export function getConcreteRunwayTransformInEdw17(): { x: number; z: number; rotY: number } {
  const mid = masterToWorld(0, -2289.5, 'edw17');
  return { x: mid.x, z: mid.z, rotY: 50 * DEG };
}

/**
 * Authentic Edwards AFB landmarks positioned relative to master (edw22) coordinates
 * and automatically transformed for Lakebed 17.
 */
const EDWARDS_LANDMARKS_CACHE: Partial<Record<EdwardsVariant, Record<string, EdwardsLandmarkFootprint>>> = {};

export function getEdwardsLandmarks(variant: EdwardsVariant): Record<string, EdwardsLandmarkFootprint> {
  const cached = EDWARDS_LANDMARKS_CACHE[variant];
  if (cached) return cached;
  const master: Record<string, { mx: number; mz: number; halfW: number; halfD: number }> = {
    // Active Main Base flightline along the west/right side of Runway 22
    atcTower: { mx: -320, mz: -1820, halfW: 36, halfD: 36 },
    baseOps: { mx: -420, mz: -1620, halfW: 70, halfD: 95 },
    nasaArmstrong: { mx: -540, mz: -2450, halfW: 160, halfD: 190 }, // DFRC / AFRC main complex
    mdd: { mx: -380, mz: -2920, halfW: 75, halfD: 80 }, // Iconic yellow Mate-Demate Device
    nasaWaterTower: { mx: -680, mz: -2140, halfW: 24, halfD: 24 },
    hangar1600: { mx: -460, mz: -1180, halfW: 115, halfD: 85 },
    hangar1400: { mx: -480, mz: -840, halfW: 95, halfD: 75 },
    benefieldAnechoic: { mx: -780, mz: -3180, halfW: 105, halfD: 95 },
    fuelFarm: { mx: -860, mz: -1450, halfW: 95, halfD: 95 },
    southBase: { mx: -140, mz: -5850, halfW: 140, halfD: 110 },
    northBase: { mx: 1550, mz: -9200, halfW: 140, halfD: 120 },
  };
  const out: Record<string, EdwardsLandmarkFootprint> = {};
  for (const [id, m] of Object.entries(master)) {
    const p = masterToWorld(m.mx, m.mz, variant);
    out[id] = { id, x: p.x, z: p.z, halfW: m.halfW, halfD: m.halfD };
  }
  EDWARDS_LANDMARKS_CACHE[variant] = out;
  return out;
}

/**
 * Classifies ground surface material across Antelope Valley & Mojave Desert.
 */
export function getEdwardsSurfaceType(
  x: number,
  z: number,
  variant: EdwardsVariant
): EdwardsSurfaceType {
  if (isInsideEdwardsRunwayClearZone(x, z, variant)) return 'cleared';

  const { mx, mz } = worldToMaster(x, z, variant);
  const rogers = rogersLakebedSdfMaster(mx, mz);
  if (rogers < -0.05) return 'playa';
  if (rogers < 0.05) return 'alkali';

  const rosamond = rosamondLakebedSdfMaster(mx, mz);
  if (rosamond < -0.05) return 'playa';
  if (rosamond < 0.06) return 'alkali';

  // Concrete flightline apron west of Runway 22
  if (mx > -1080 && mx < -140 && mz > -3600 && mz < -600) {
    return 'apron';
  }

  const h = getEdwardsTerrainHeight(x, z, variant);
  if (h > 42) return 'rocky';
  if (h > 6) return 'alluvial';
  return 'desert';
}

const EDWARDS_BUTTES: ReadonlyArray<readonly [number, number, number, number]> = [
  [9600, 3200, 1850, 290], // Castle Butte NE
  [8200, -7600, 1950, 320], // Haystack / Saddleback Butte SE
  [-7600, 6800, 1600, 220], // Bissell Hill west
];

/**
 * Pure master-coordinate height evaluation accepting a precomputed Rogers Dry Lake SDF.
 */
export function getEdwardsTerrainHeightWithSdf(
  x: number,
  z: number,
  mx: number,
  mz: number,
  rogers: number
): number {
  if (rogers < 0.14) return 0;

  // Keep Runway 22 corridor and Main Base completely flat
  if (Math.abs(mx) < 1800 && mz > -7600 && mz < 7800) return 0;
  // Keep edw17 active approach corridor completely flat too
  if (Math.abs(x) < 1600 && z > -7800 && z < 8400) return 0;

  // Check range/butte proximity BEFORE computing expensive multi-octave mountain FBM
  const sgDist = (-mz - 10200) - Math.max(0, mx - 2500) * 0.22;
  const tehDist = (-mx - 9200) + Math.max(0, -mz - 2000) * 0.18;
  const eastDist = mx - 9800;
  const northDist = mz - 12200;

  let nearButte = false;
  for (let i = 0; i < EDWARDS_BUTTES.length; i++) {
    const b = EDWARDS_BUTTES[i];
    const ddx = mx - b[0];
    const ddz = mz - b[1];
    if (ddx * ddx + ddz * ddz < b[2] * b[2]) {
      nearButte = true;
      break;
    }
  }
  if (sgDist <= 0 && tehDist <= 0 && eastDist <= 0 && northDist <= 0 && !nearButte) {
    return 0;
  }

  const ridgeNoise = fbm2(mx * 0.00018 + 11.4, mz * 0.00018 + 3.7, 5);
  const detail = fbm2(mx * 0.00055 - 4.2, mz * 0.00055 + 7.1, 4);
  const peaked = Math.pow(Math.max(0, ridgeNoise), 1.45) * 0.72 + Math.pow(Math.max(0, detail), 1.6) * 0.28;

  let h = 0;

  if (sgDist > 0) {
    const t = Math.min(1, sgDist / 6500);
    h = Math.max(h, t * t * (620 + peaked * 720));
  }
  if (tehDist > 0) {
    const t = Math.min(1, tehDist / 6200);
    h = Math.max(h, t * t * (580 + peaked * 780));
  }
  if (eastDist > 0) {
    const t = Math.min(1, eastDist / 5800);
    h = Math.max(h, t * t * (280 + peaked * 460));
  }
  if (northDist > 0) {
    const t = Math.min(1, northDist / 6400);
    h = Math.max(h, t * t * (260 + peaked * 410));
  }
  if (nearButte) {
    for (let i = 0; i < EDWARDS_BUTTES.length; i++) {
      const [bx, bz, rad, peak] = EDWARDS_BUTTES[i];
      const dist = Math.hypot(mx - bx, mz - bz);
      if (dist < rad) {
        const k = 1 - dist / rad;
        const mesa = Math.pow(k, 1.35) * peak * (0.76 + detail * 0.42);
        h = Math.max(h, mesa);
      }
    }
  }

  // Smooth fade-out right around the Rogers Lakebed & active runway protection apron
  const lakeClear = Math.max(0, Math.min(1, (rogers - 0.14) / 0.28));
  return h * lakeClear;
}

/**
 * Realistic Mojave basin + surrounding 3D mountain range heightfield (meters above runway elevation).
 * Guarantees dead-flat 0 m elevation across both lakebeds, both runways, approach corridor, and base apron.
 */
export function getEdwardsTerrainHeight(
  x: number,
  z: number,
  variant: EdwardsVariant
): number {
  const { mx, mz } = worldToMaster(x, z, variant);
  const rogers = rogersLakebedSdfMaster(mx, mz);
  return getEdwardsTerrainHeightWithSdf(x, z, mx, mz, rogers);
}

export function isInsideEdwardsRunwayClearZone(
  x: number,
  z: number,
  variant: EdwardsVariant
): boolean {
  const halfW = variant === 'edw17' ? 220 : 165;
  const len = variant === 'edw17' ? 5486 : 4579;
  const overrun = variant === 'edw17' ? 914 : 610;
  return Math.abs(x) <= halfW && z <= overrun + 160 && z >= -len - overrun - 160;
}

export function isInsideEdwardsStructureClearZone(
  x: number,
  z: number,
  variant: EdwardsVariant
): boolean {
  const landmarks = getEdwardsLandmarks(variant);
  for (const lm of Object.values(landmarks)) {
    if (Math.abs(x - lm.x) <= lm.halfW + 90 && Math.abs(z - lm.z) <= lm.halfD + 90) {
      return true;
    }
  }
  return false;
}
