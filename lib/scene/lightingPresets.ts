import type { SceneBiome } from '../sites';
import type { TimeOfDayId } from '../types';

export interface RgbTuple {
  r: number;
  g: number;
  b: number;
}

export interface ComputedLightingState {
  timeOfDay: TimeOfDayId;
  // Sky dome colors (linear hex or 0-1 RGB)
  skyTopHex: number;
  skyMidHex: number;
  skyHorizonHex: number;
  horizonScatterHex: number;
  horizonScatterStrength: number;
  // Primary celestial direction (normalized: +X east/Atlantic, -X west/Indian River, +Z north, -Z south)
  sunDir: { x: number; y: number; z: number };
  sunColorHex: number;
  sunDiscScale: number;
  sunGlowStrength: number;
  // Moon direction for night / twilight visibility
  moonDir: { x: number; y: number; z: number };
  moonIntensity: number;
  // Stars
  starVisibility: number;
  nightFactor: number;
  // Three.js scene lights
  keyLightColorHex: number;
  keyLightIntensity: number;
  keyLightPos: { x: number; y: number; z: number };
  hemiSkyHex: number;
  hemiGroundHex: number;
  hemiIntensity: number;
  rimColorHex: number;
  rimIntensity: number;
  // Exposure & environment map reflection scaling
  toneMappingExposure: number;
  envIntensity: number;
  // Water & cloud appearance
  oceanColorHex: number;
  canalColorHex: number;
  cloudTint: RgbTuple;
  cloudOpacity: number;
  // Fog
  fogColorHex: number;
  fogDensity: number;
  // Artificial ground lighting intensity (0 = off/minimal daylight, 1 = full night ops)
  groundLightIntensity: number;
  nightMapIntensity: number;
  contactShadowOpacity: number;
}

interface RawTimePreset {
  skyTop: number;
  skyMid: number;
  skyHorizon: number;
  skyTopOvercast: number;
  skyMidOvercast: number;
  skyHorizonOvercast: number;
  horizonScatter: number;
  horizonScatterStrength: number;
  sunDir: { x: number; y: number; z: number };
  sunColor: number;
  sunDiscScale: number;
  sunGlowStrength: number;
  moonDir: { x: number; y: number; z: number };
  moonIntensity: number;
  starVisibility: number;
  nightFactor: number;
  keyLightColor: number;
  keyLightIntensity: number;
  keyLightDistance: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  rimColor: number;
  rimIntensity: number;
  exposure: number;
  envIntensity: number;
  oceanColor: number;
  oceanOvercast: number;
  canalColor: number;
  canalOvercast: number;
  cloudBase: RgbTuple;
  cloudOvercast: RgbTuple;
  cloudOpacityBase: number;
  groundLightIntensity: number;
  nightMapIntensity: number;
  contactShadowOpacity: number;
}

function normalizeVec(v: { x: number; y: number; z: number }): { x: number; y: number; z: number } {
  const len = Math.hypot(v.x, v.y, v.z) || 1;
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

/**
 * Geographically grounded KSC lighting presets:
 * - Runway 15 faces south (-Z), so East/Atlantic Ocean is +X and West/Indian River is -X.
 * - Day: bright high afternoon Florida sun slightly east-southeast casting crisp shadow relief.
 * - Dusk: low golden-amber sun setting in the west (-X, -Z) across the Indian River Lagoon.
 * - Night: dark indigo coastal sky, waxing silver moon high-east over the Atlantic, full stars & ground lights.
 * - Dawn: crisp rose-gold sun rising in the east (+X, -Z) over Cape Canaveral & the Atlantic Ocean.
 */
const RAW_PRESETS: Record<TimeOfDayId, RawTimePreset> = {
  day: {
    skyTop: 0x225ca8,
    skyMid: 0x5c97d4,
    skyHorizon: 0xc2dcf0,
    skyTopOvercast: 0x4f5e6e,
    skyMidOvercast: 0x6f7f8f,
    skyHorizonOvercast: 0x8d9aa6,
    horizonScatter: 0xf4e8c9,
    horizonScatterStrength: 0.16,
    sunDir: normalizeVec({ x: 0.56, y: 0.52, z: -0.64 }),
    sunColor: 0xfff5de,
    sunDiscScale: 1.0,
    sunGlowStrength: 0.34,
    moonDir: normalizeVec({ x: -0.62, y: -0.35, z: 0.65 }),
    moonIntensity: 0.0,
    starVisibility: 0.0,
    nightFactor: 0.0,
    keyLightColor: 0xfff0d2,
    keyLightIntensity: 2.08,
    keyLightDistance: 3000,
    hemiSky: 0xcbe2fb,
    hemiGround: 0x3c4d30,
    hemiIntensity: 0.72,
    rimColor: 0x9ec5f8,
    rimIntensity: 0.55,
    exposure: 1.08,
    envIntensity: 0.92,
    oceanColor: 0x0e3450,
    oceanOvercast: 0x3a4f5e,
    canalColor: 0x163d4f,
    canalOvercast: 0x3a4f5e,
    cloudBase: { r: 0.98, g: 0.99, b: 1.0 },
    cloudOvercast: { r: 0.68, g: 0.71, b: 0.76 },
    cloudOpacityBase: 0.36,
    groundLightIntensity: 0.16, // PAPI/threshold still subtly legible on day approach
    nightMapIntensity: 0.0,
    contactShadowOpacity: 0.45,
  },
  dusk: {
    skyTop: 0x162140,
    skyMid: 0x4c4069,
    skyHorizon: 0xc97e5c,
    skyTopOvercast: 0x262936,
    skyMidOvercast: 0x453b4a,
    skyHorizonOvercast: 0x6b4e4c,
    horizonScatter: 0xe8995a,
    horizonScatterStrength: 0.42,
    sunDir: normalizeVec({ x: -0.78, y: 0.085, z: -0.62 }),
    sunColor: 0xffc88a,
    sunDiscScale: 1.2,
    sunGlowStrength: 0.48,
    moonDir: normalizeVec({ x: 0.72, y: 0.34, z: 0.56 }),
    moonIntensity: 0.25,
    starVisibility: 0.48,
    nightFactor: 0.58,
    keyLightColor: 0xffaa6b,
    keyLightIntensity: 1.48,
    keyLightDistance: 3200,
    hemiSky: 0x736096,
    hemiGround: 0x2c2220,
    hemiIntensity: 0.44,
    rimColor: 0x5278ba,
    rimIntensity: 0.44,
    exposure: 1.05,
    envIntensity: 0.36,
    oceanColor: 0x16283e,
    oceanOvercast: 0x28303b,
    canalColor: 0x1e2e40,
    canalOvercast: 0x272f3a,
    cloudBase: { r: 0.94, g: 0.68, b: 0.56 },
    cloudOvercast: { r: 0.42, g: 0.34, b: 0.38 },
    cloudOpacityBase: 0.34,
    groundLightIntensity: 0.88,
    nightMapIntensity: 0.78,
    contactShadowOpacity: 0.24,
  },
  night: {
    skyTop: 0x02050d,
    skyMid: 0x060e1f,
    skyHorizon: 0x10203a,
    skyTopOvercast: 0x04060c,
    skyMidOvercast: 0x090d16,
    skyHorizonOvercast: 0x141d2b,
    horizonScatter: 0x1c3152,
    horizonScatterStrength: 0.16,
    sunDir: normalizeVec({ x: -0.78, y: -0.45, z: -0.4 }),
    sunColor: 0x000000,
    sunDiscScale: 0.0,
    sunGlowStrength: 0.0,
    moonDir: normalizeVec({ x: 0.64, y: 0.46, z: -0.61 }),
    moonIntensity: 0.95,
    starVisibility: 1.0,
    nightFactor: 1.0,
    keyLightColor: 0x8cb4eb,
    keyLightIntensity: 0.34,
    keyLightDistance: 3000,
    hemiSky: 0x16284a,
    hemiGround: 0x04070d,
    hemiIntensity: 0.19,
    rimColor: 0x5c86cc,
    rimIntensity: 0.32,
    exposure: 1.02,
    envIntensity: 0.08,
    oceanColor: 0x030b16,
    oceanOvercast: 0x060d17,
    canalColor: 0x05111e,
    canalOvercast: 0x08101b,
    cloudBase: { r: 0.14, g: 0.19, b: 0.3 },
    cloudOvercast: { r: 0.09, g: 0.11, b: 0.16 },
    cloudOpacityBase: 0.26,
    groundLightIntensity: 1.0,
    nightMapIntensity: 1.0,
    contactShadowOpacity: 0.12,
  },
  dawn: {
    skyTop: 0x1b3463,
    skyMid: 0x626b99,
    skyHorizon: 0xdba88f,
    skyTopOvercast: 0x353c4c,
    skyMidOvercast: 0x565564,
    skyHorizonOvercast: 0x8a7d7e,
    horizonScatter: 0xf7c59c,
    horizonScatterStrength: 0.36,
    sunDir: normalizeVec({ x: 0.76, y: 0.105, z: -0.64 }),
    sunColor: 0xffe0b8,
    sunDiscScale: 1.1,
    sunGlowStrength: 0.42,
    moonDir: normalizeVec({ x: -0.68, y: 0.28, z: 0.62 }),
    moonIntensity: 0.22,
    starVisibility: 0.34,
    nightFactor: 0.42,
    keyLightColor: 0xffcca3,
    keyLightIntensity: 1.54,
    keyLightDistance: 3200,
    hemiSky: 0x8d99c7,
    hemiGround: 0x302e2a,
    hemiIntensity: 0.5,
    rimColor: 0x7d98cc,
    rimIntensity: 0.46,
    exposure: 1.05,
    envIntensity: 0.42,
    oceanColor: 0x17354f,
    oceanOvercast: 0x2d3b47,
    canalColor: 0x1c3c52,
    canalOvercast: 0x2e3b47,
    cloudBase: { r: 0.98, g: 0.84, b: 0.76 },
    cloudOvercast: { r: 0.52, g: 0.5, b: 0.54 },
    cloudOpacityBase: 0.34,
    groundLightIntensity: 0.72,
    nightMapIntensity: 0.58,
    contactShadowOpacity: 0.28,
  },
};

export function lerpHex(hexA: number, hexB: number, t: number): number {
  const k = Math.max(0, Math.min(1, t));
  const ar = (hexA >> 16) & 255;
  const ag = (hexA >> 8) & 255;
  const ab = hexA & 255;
  const br = (hexB >> 16) & 255;
  const bg = (hexB >> 8) & 255;
  const bb = hexB & 255;
  const r = Math.round(ar + (br - ar) * k);
  const g = Math.round(ag + (bg - ag) * k);
  const b = Math.round(ab + (bb - ab) * k);
  return (r << 16) | (g << 8) | b;
}

function lerpNum(a: number, b: number, t: number): number {
  const k = Math.max(0, Math.min(1, t));
  return a + (b - a) * k;
}

export function getTimeOfDayPreset(
  timeOfDay: TimeOfDayId,
  biome: SceneBiome = 'coastal'
): ComputedLightingState {
  return computeLightingState(timeOfDay, 18, 14, biome);
}

/**
 * Computes final physically-inspired lighting, sky, fog, water, cloud, and artificial
 * ground-light intensities by blending time-of-day preset with live weather conditions
 * and landing site biome ('coastal' | 'mojave' | 'gypsum').
 */
export function computeLightingState(
  timeOfDay: TimeOfDayId,
  cloudCoverPct: number,
  visibilityNm: number,
  biome: SceneBiome = 'coastal'
): ComputedLightingState {
  const p = RAW_PRESETS[timeOfDay];
  const cov = Math.max(0, Math.min(1, cloudCoverPct / 100));

  let skyTopBase = p.skyTop;
  let skyMidBase = p.skyMid;
  let skyHorizonBase = p.skyHorizon;
  let hemiGroundBase = p.hemiGround;
  let horizonScatterBase = p.horizonScatter;
  let visFactorBias = 1.0;
  let groundBounceBoost = 1.0;
  let starBoost = 1.0;
  let exposureBias = 0.0;

  if (biome === 'mojave') {
    if (timeOfDay === 'day') {
      skyTopBase = 0x184b9e;
      skyMidBase = 0x5288c9;
      skyHorizonBase = 0xd2c8b8; // crisp warm Mojave horizon
      horizonScatterBase = 0xf2dbb5;
      hemiGroundBase = 0x6f5b3f;
      groundBounceBoost = 1.06;
      exposureBias = -0.06;
    } else if (timeOfDay === 'dusk') {
      skyTopBase = 0x151e3d;
      skyMidBase = 0x5a3e63;
      skyHorizonBase = 0xd67e4f;
      horizonScatterBase = 0xff9d5c;
      hemiGroundBase = 0x4b3526;
      groundBounceBoost = 1.08;
    } else if (timeOfDay === 'dawn') {
      skyTopBase = 0x1a305d;
      skyMidBase = 0x68658f;
      skyHorizonBase = 0xe3b18a;
      hemiGroundBase = 0x4f3e2e;
    } else {
      skyTopBase = 0x02040a;
      skyMidBase = 0x050c1b;
      skyHorizonBase = 0x121d33;
      hemiGroundBase = 0x100c08;
      starBoost = 1.18;
    }
    visFactorBias = 0.62;
  } else if (biome === 'gypsum') {
    if (timeOfDay === 'day') {
      skyTopBase = 0x0f3c8c; // deep high-altitude sapphire zenith
      skyMidBase = 0x447ec7;
      skyHorizonBase = 0xc2d5e8; // crisp cool high-basin horizon contrasting white dunes
      horizonScatterBase = 0xf6f3ea;
      hemiGroundBase = 0x8e96a0;
      groundBounceBoost = 1.04;
      exposureBias = -0.14; // keep bright gypsum crisp with shadow definition
    } else if (timeOfDay === 'dusk') {
      skyTopBase = 0x131e3d;
      skyMidBase = 0x5b4a76;
      skyHorizonBase = 0xdc9a80; // alpenglow against San Andres Mountains
      horizonScatterBase = 0xffb388;
      hemiGroundBase = 0x5d5058;
      groundBounceBoost = 1.12;
    } else if (timeOfDay === 'dawn') {
      skyTopBase = 0x152f61;
      skyMidBase = 0x6574a8;
      skyHorizonBase = 0xe5c8b8;
      hemiGroundBase = 0x68656c;
    } else {
      skyTopBase = 0x010309;
      skyMidBase = 0x040a18;
      skyHorizonBase = 0x121f36;
      hemiGroundBase = 0x181c24;
      starBoost = 1.28; // crystal high-basin night sky
    }
    visFactorBias = 0.54; // dry 4,000 ft New Mexico visibility
  }

  const skyTopHex = lerpHex(skyTopBase, p.skyTopOvercast, cov * 0.92);
  const skyMidHex = lerpHex(skyMidBase, p.skyMidOvercast, cov * 0.9);
  const skyHorizonHex = lerpHex(skyHorizonBase, p.skyHorizonOvercast, cov * 0.88);

  const keyDir = timeOfDay === 'night' ? p.moonDir : p.sunDir;
  const keyLightPos = {
    x: keyDir.x * p.keyLightDistance,
    y: Math.max(120, keyDir.y * p.keyLightDistance),
    z: keyDir.z * p.keyLightDistance,
  };

  // Overcast softens direct sunlight/moonlight & increases diffuse cloud cover damping
  const overcastDim = 1 - cov * (timeOfDay === 'night' ? 0.45 : 0.56);
  const keyLightIntensity = p.keyLightIntensity * overcastDim;
  const hemiIntensity = p.hemiIntensity * groundBounceBoost * (1 - cov * 0.18);
  const rimIntensity = p.rimIntensity * (1 - cov * 0.28);

  // Cloud cover hides stars & softens sun/moon discs (stars remain crisp under sparse <= 15% clouds)
  const starCloudFade = Math.max(0, (cov - 0.15) / 0.72);
  const starVisibility = Math.min(1.0, p.starVisibility * starBoost * Math.max(0, 1 - starCloudFade));
  const moonIntensity = p.moonIntensity * (1 - cov * 0.78);
  const sunGlowStrength = p.sunGlowStrength * (1 - cov * 0.72);
  const horizonScatterStrength = p.horizonScatterStrength * (1 - cov * 0.68);

  // Artificial lights ramp slightly brighter during overcast daytime storms (> 50% clouds)
  const heavyCloudFactor = Math.max(0, (cov - 0.5) / 0.5);
  const stormDayBoost = timeOfDay === 'day' ? heavyCloudFactor * 0.48 : cov * 0.08;
  const groundLightIntensity = Math.min(1.0, p.groundLightIntensity + stormDayBoost);
  const nightMapIntensity = Math.min(
    1.0,
    p.nightMapIntensity + (timeOfDay === 'day' ? heavyCloudFactor * 0.22 : cov * 0.05)
  );

  // Fog matches horizon seamlessly; slightly lower base density at night so city & runway lights stay crisp
  const visM = Math.max(700, visibilityNm * 1852);
  const baseFactor =
    (timeOfDay === 'night' ? 1.85 : timeOfDay === 'dusk' || timeOfDay === 'dawn' ? 2.2 : 2.45) *
    visFactorBias;
  const fogDensity = Math.min(0.0022, baseFactor / visM);

  return {
    timeOfDay,
    skyTopHex,
    skyMidHex,
    skyHorizonHex,
    horizonScatterHex: horizonScatterBase,
    horizonScatterStrength,
    sunDir: p.sunDir,
    sunColorHex: p.sunColor,
    sunDiscScale: p.sunDiscScale,
    sunGlowStrength,
    moonDir: p.moonDir,
    moonIntensity,
    starVisibility,
    nightFactor: p.nightFactor,
    keyLightColorHex: lerpHex(p.keyLightColor, p.skyHorizonOvercast, cov * 0.32),
    keyLightIntensity,
    keyLightPos,
    hemiSkyHex: lerpHex(p.hemiSky, p.skyMidOvercast, cov * 0.42),
    hemiGroundHex: hemiGroundBase,
    hemiIntensity,
    rimColorHex: p.rimColor,
    rimIntensity,
    toneMappingExposure: p.exposure + exposureBias + cov * 0.04,
    envIntensity: p.envIntensity * (1 - cov * 0.25),
    oceanColorHex: lerpHex(p.oceanColor, p.oceanOvercast, cov * 0.85),
    canalColorHex: lerpHex(p.canalColor, p.canalOvercast, cov * 0.82),
    cloudTint: {
      r: lerpNum(p.cloudBase.r, p.cloudOvercast.r, cov),
      g: lerpNum(p.cloudBase.g, p.cloudOvercast.g, cov),
      b: lerpNum(p.cloudBase.b, p.cloudOvercast.b, cov),
    },
    cloudOpacity: Math.min(0.84, p.cloudOpacityBase + cov * 0.46),
    fogColorHex: skyHorizonHex,
    fogDensity,
    groundLightIntensity,
    nightMapIntensity,
    contactShadowOpacity: p.contactShadowOpacity * (1 - cov * 0.38),
  };
}

export interface StarSeed {
  x: number;
  y: number;
  z: number;
  r: number;
  g: number;
  b: number;
}

/**
 * Deterministic spectral starfield distributed across the upper celestial hemisphere
 * inside the sky dome radius (zero external files, zero per-frame allocations).
 */
export function generateStarfield(count = 1400, radius = 32000, seedStart = 9187): StarSeed[] {
  let s = seedStart >>> 0;
  const rand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };

  const stars: StarSeed[] = [];
  for (let i = 0; i < count; i++) {
    // Concentrate slightly more stars above horizon while covering all azimuths
    const az = rand() * Math.PI * 2;
    const u = rand();
    // Sin(el) in [0.025, 1.0] so stars avoid below-horizon ground clipping
    const sinEl = 0.025 + Math.pow(u, 0.85) * 0.975;
    const cosEl = Math.sqrt(Math.max(0, 1 - sinEl * sinEl));

    const x = Math.cos(az) * cosEl * radius;
    const y = sinEl * radius;
    const z = Math.sin(az) * cosEl * radius;

    // Magnitude brightness falloff (few bright navigational stars, many delicate faint ones)
    const bright = 0.38 + Math.pow(rand(), 2.8) * 0.62;
    const temp = rand();
    let r = bright;
    let g = bright;
    let b = bright;
    if (temp < 0.22) {
      // Blue-white B/A star
      r *= 0.82;
      g *= 0.92;
      b *= 1.0;
    } else if (temp > 0.78) {
      // Warm amber K/G star
      r *= 1.0;
      g *= 0.88;
      b *= 0.72;
    } else {
      // Crisp white F/G star
      r *= 0.98;
      g *= 0.98;
      b *= 0.96;
    }

    stars.push({ x, y, z, r, g, b });
  }
  return stars;
}
