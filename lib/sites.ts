import type { RunwaySurfaceKind, SiteId } from './types';

export type SceneBiome = 'coastal' | 'mojave' | 'gypsum';

export interface LandingSiteConfig {
  id: SiteId;
  shortCode: string; // e.g. 'KSC 15', 'EDW 22', 'WSSH 23'
  facilityName: string; // e.g. 'Kennedy Space Center'
  runwayName: string; // e.g. 'Runway 15'
  runwayDesignator: string; // e.g. '15', '33', '22', '17', '23'
  oppositeDesignator: string; // e.g. '33', '15', '04', '35', '05'
  fullLabel: string; // e.g. 'Kennedy Space Center · Runway 15'
  regionDescription: string;
  biome: SceneBiome;
  elevationM: number; // runway elevation MSL (meters)
  elevationFt: number; // runway elevation MSL (feet)
  runwayLengthM: number; // usable runway length (meters)
  runwayWidthM: number; // runway width (meters)
  runwayHalfWidthM: number;
  overrunM: number; // overrun length each end (meters)
  headingDeg: number; // magnetic approach heading
  targetTouchdownZ: number; // nominal touchdown point along -Z (negative)
  surfaceKind: RunwaySurfaceKind;
  surfaceLabel: string;
  /** Extra lateral tolerance (m) beyond half-width before crashing as off-runway on touchdown/rollout */
  touchdownLateralGraceM: number;
  rolloutExcursionMarginM: number;
  /** Default calm/fair wind heading aligned slightly across the active runway */
  defaultWindDirDeg: number;
  /** Subtle dust vs smoke color tint for touchdown/rollout plumes */
  dustTintHex: number;
  /** Historical note shown succinctly on flight setup tab */
  airNote: string;
}

export const DEFAULT_SITE_ID: SiteId = 'ksc15';

export const LANDING_SITES: Record<SiteId, LandingSiteConfig> = {
  ksc15: {
    id: 'ksc15',
    shortCode: 'KSC 15',
    facilityName: 'Kennedy Space Center',
    runwayName: 'Runway 15',
    runwayDesignator: '15',
    oppositeDesignator: '33',
    fullLabel: 'Kennedy Space Center · Runway 15',
    regionDescription: 'Merritt Island SLF · Grooved concrete',
    biome: 'coastal',
    elevationM: 3,
    elevationFt: 10,
    runwayLengthM: 4572, // 15,000 ft
    runwayWidthM: 91.44, // 300 ft
    runwayHalfWidthM: 45.72,
    overrunM: 305, // 1,000 ft
    headingDeg: 150,
    targetTouchdownZ: -610,
    surfaceKind: 'concrete',
    surfaceLabel: 'Concrete',
    touchdownLateralGraceM: 20,
    rolloutExcursionMarginM: 110,
    defaultWindDirDeg: 135,
    dustTintHex: 0xdfe4ea,
    airNote: 'Sea level · Standard air density',
  },
  ksc33: {
    id: 'ksc33',
    shortCode: 'KSC 33',
    facilityName: 'Kennedy Space Center',
    runwayName: 'Runway 33',
    runwayDesignator: '33',
    oppositeDesignator: '15',
    fullLabel: 'Kennedy Space Center · Runway 33',
    regionDescription: 'Opposite lagoon approach over Banana River',
    biome: 'coastal',
    elevationM: 3,
    elevationFt: 10,
    runwayLengthM: 4572, // 15,000 ft
    runwayWidthM: 91.44, // 300 ft
    runwayHalfWidthM: 45.72,
    overrunM: 305, // 1,000 ft
    headingDeg: 330,
    targetTouchdownZ: -610,
    surfaceKind: 'concrete',
    surfaceLabel: 'Concrete',
    touchdownLateralGraceM: 20,
    rolloutExcursionMarginM: 110,
    defaultWindDirDeg: 315,
    dustTintHex: 0xdfe4ea,
    airNote: 'Sea level · Lagoon final over southern shore',
  },
  edw22: {
    id: 'edw22',
    shortCode: 'EDW 22',
    facilityName: 'Edwards AFB',
    runwayName: 'Runway 22',
    runwayDesignator: '22',
    oppositeDesignator: '04',
    fullLabel: 'Edwards AFB · Runway 22',
    regionDescription: 'Mojave main concrete · Rogers Dry Lake off left wing',
    biome: 'mojave',
    elevationM: 702,
    elevationFt: 2302,
    runwayLengthM: 4579, // 15,024 ft
    runwayWidthM: 91.44, // 300 ft
    runwayHalfWidthM: 45.72,
    overrunM: 610, // 2,000 ft lakebed extension beyond Runway 22
    headingDeg: 220,
    targetTouchdownZ: -610,
    surfaceKind: 'concrete',
    surfaceLabel: 'Concrete',
    touchdownLateralGraceM: 24,
    rolloutExcursionMarginM: 130,
    defaultWindDirDeg: 205,
    dustTintHex: 0xdccbb0,
    airNote: 'High desert · Thinner air raises TAS & rollout energy',
  },
  edw17: {
    id: 'edw17',
    shortCode: 'EDW 17',
    facilityName: 'Edwards AFB',
    runwayName: 'Lakebed 17',
    runwayDesignator: '17',
    oppositeDesignator: '35',
    fullLabel: 'Edwards AFB · Lakebed Runway 17',
    regionDescription: 'Rogers Dry Lakebed clay playa · Compass rose',
    biome: 'mojave',
    elevationM: 693,
    elevationFt: 2272,
    runwayLengthM: 5486, // 18,000 ft marked lakebed landing corridor
    runwayWidthM: 121.92, // 400 ft marked lakebed strip
    runwayHalfWidthM: 60.96,
    overrunM: 914, // 3,000 ft open dry lakebed beyond end
    headingDeg: 170,
    targetTouchdownZ: -610,
    surfaceKind: 'lakebed',
    surfaceLabel: 'Dry Lake',
    touchdownLateralGraceM: 220, // Vast flat playa surrounds the painted strip
    rolloutExcursionMarginM: 480,
    defaultWindDirDeg: 155,
    dustTintHex: 0xd2be9b,
    airNote: 'Hard-packed clay · Lower braking grip, vast overrun',
  },
  wssh23: {
    id: 'wssh23',
    shortCode: 'WSSH 23',
    facilityName: 'White Sands Space Harbor',
    runwayName: 'Runway 23',
    runwayDesignator: '23',
    oppositeDesignator: '05',
    fullLabel: 'White Sands · Northrup Strip 23',
    regionDescription: 'Tularosa Basin gypsum flat · San Andres Mountains',
    biome: 'gypsum',
    elevationM: 1193,
    elevationFt: 3914,
    runwayLengthM: 5486, // 18,000 ft graded primary gypsum strip (real WSSH is 35,000 ft)
    runwayWidthM: 91.44, // 300 ft marked corridor
    runwayHalfWidthM: 45.72,
    overrunM: 914, // 3,000 ft open alkali flat overrun
    headingDeg: 230,
    targetTouchdownZ: -610,
    surfaceKind: 'gypsum',
    surfaceLabel: 'Gypsum',
    touchdownLateralGraceM: 140,
    rolloutExcursionMarginM: 380,
    defaultWindDirDeg: 215,
    dustTintHex: 0xf1ece2,
    airNote: 'High basin · Thin air boosts TAS ~6% & rollout energy',
  },
};

export const LANDING_SITE_LIST: ReadonlyArray<LandingSiteConfig> = [
  LANDING_SITES.ksc15,
  LANDING_SITES.ksc33,
  LANDING_SITES.edw22,
  LANDING_SITES.edw17,
  LANDING_SITES.wssh23,
];

export function isSiteId(value: string | null | undefined): value is SiteId {
  return (
    value === 'ksc15' ||
    value === 'ksc33' ||
    value === 'edw22' ||
    value === 'edw17' ||
    value === 'wssh23'
  );
}

export function getLandingSite(siteId?: SiteId): LandingSiteConfig {
  return (siteId && LANDING_SITES[siteId]) || LANDING_SITES[DEFAULT_SITE_ID];
}

export function parseSiteIdParam(raw: string | null | undefined): SiteId | null {
  if (!raw) return null;
  const v = raw.trim().toLowerCase();
  if (isSiteId(v)) return v;
  if (v === 'ksc' || v === '15') return 'ksc15';
  if (v === '33') return 'ksc33';
  if (v === 'edw' || v === 'edwards' || v === '22') return 'edw22';
  if (v === 'lakebed' || v === 'rogers' || v === '17') return 'edw17';
  if (v === 'wssh' || v === 'whitesands' || v === 'northrup' || v === '23') return 'wssh23';
  return null;
}
