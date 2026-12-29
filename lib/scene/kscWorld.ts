import * as THREE from 'three';
import {
  HAC_CENTER_X,
  HAC_CENTER_Z,
  HAC_ENTRY_ANGLE_RAD,
  HAC_RADIUS_M,
  OGS_AIMPOINT_Z,
  RUNWAY_LENGTH_M,
  RUNWAY_OVERRUN_M,
  RUNWAY_WIDTH_M,
  buildApproachPathPoints,
} from '../shuttlePhysics';
import type { TimeOfDayId, WeatherConfig } from '../types';
import {
  KSC_LANDMARKS,
  KSC_MAP_CENTER_X,
  KSC_MAP_CENTER_Z,
  KSC_MAP_DEPTH,
  KSC_MAP_WIDTH,
  MAX_BREWER_CAUSEWAY_Z,
  NASA_CAUSEWAY_Z,
  getIndianRiverBanks,
  getKscSurfaceType,
  isInsideRunwayClearZone,
  isInsideStructureClearZone,
} from './kscLayout';
import { buildKscLandmarks } from './kscLandmarks';
import {
  type ComputedLightingState,
  computeLightingState,
  generateStarfield,
} from './lightingPresets';
import {
  createKscNightLightsTexture,
  createLightHaloTexture,
  createLightPoolTexture,
} from './nightTextures';
import {
  PAPI_BASE_X_M,
  PAPI_LIGHT_Y,
  PAPI_SPACING_X_M,
  PAPI_UNIT_COUNT,
  PAPI_Z,
  computePapiState,
} from './papiLogic';
import { buildBallBar } from './ballBarBuilder';
import type { BallBarStatus } from './ballBarLogic';
import {
  computePrecipitationState,
  computeRunwayWetVisuals,
} from '../weatherEffects';
import {
  createCloudTexture,
  createDistanceSignTexture,
  createKscRegionalTextures,
  createMowedShoulderTexture,
  createRunwayTexture,
  createRunwayWetRoughnessTexture,
  createWaterNormalTexture,
  createWetReflectionStreakTexture,
} from './textures';

import type { SiteWorldHandle } from './worldTypes';

export type KscWorldHandle = SiteWorldHandle;

const CLOUD_COUNT = 110;
const PINE_COUNT = 720;
const PALM_COUNT = 340;
const OAK_MANGROVE_COUNT = 920;

export function buildKscWorld(
  anisotropy: number,
  _isSoftwareGl: boolean,
  options?: { runwayEnd?: '15' | '33' }
): KscWorldHandle {
  const isRunway33 = options?.runwayEnd === '33';
  const group = new THREE.Group();
  const envGroup = new THREE.Group();
  if (isRunway33) {
    // Rotate static KSC world 180 deg around runway midpoint so old Runway 33 threshold sits at (0,0,0)
    // and the southern lagoon/causeway lies beneath the active final approach (+Z).
    envGroup.rotation.y = Math.PI;
    envGroup.position.set(0, 0, -RUNWAY_LENGTH_M);
  }
  group.add(envGroup);
  const disposables: Array<{ dispose: () => void }> = [];

  // Shared procedural glow textures for night lighting
  const lightHaloTex = createLightHaloTexture();
  const lightPoolTex = createLightPoolTexture();
  disposables.push(lightHaloTex, lightPoolTex);

  // 1. Dynamic Physically-Inspired Day / Dusk / Night / Dawn Coastal Sky Dome
  const skyUniforms = {
    topColor: { value: new THREE.Color(0x225ca8) },
    midColor: { value: new THREE.Color(0x5c97d4) },
    horizonColor: { value: new THREE.Color(0xc2dcf0) },
    horizonScatterColor: { value: new THREE.Color(0xf4e8c9) },
    horizonScatterStrength: { value: 0.16 },
    sunDir: { value: new THREE.Vector3(0.56, 0.52, -0.64).normalize() },
    sunColor: { value: new THREE.Color(0xfff5de) },
    sunDiscScale: { value: 1.0 },
    sunGlowStrength: { value: 0.34 },
    moonDir: { value: new THREE.Vector3(0.64, 0.46, -0.61).normalize() },
    moonIntensity: { value: 0.0 },
    cloudCover: { value: 0.18 },
    nightFactor: { value: 0.0 },
  };
  const skyGeo = new THREE.SphereGeometry(34000, 32, 20);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: skyUniforms,
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 midColor;
      uniform vec3 horizonColor;
      uniform vec3 horizonScatterColor;
      uniform float horizonScatterStrength;
      uniform vec3 sunDir;
      uniform vec3 sunColor;
      uniform float sunDiscScale;
      uniform float sunGlowStrength;
      uniform vec3 moonDir;
      uniform float moonIntensity;
      uniform float cloudCover;
      uniform float nightFactor;
      varying vec3 vWorldPos;
      void main() {
        vec3 dir = normalize(vWorldPos);
        float h = clamp(dir.y, 0.0, 1.0);
        // 3-stop atmospheric sky gradient: horizon -> mid -> zenith
        float midT = smoothstep(0.0, 0.30, h);
        float topT = smoothstep(0.18, 0.85, h);
        vec3 col = mix(horizonColor, midColor, midT);
        col = mix(col, topColor, topT);

        // Directional twilight/coastal atmospheric Mie scattering band faded smoothly into fog at h=0
        vec2 horizDir = vec2(dir.x, dir.z);
        float horizLen = max(length(horizDir), 0.0001);
        vec2 sunHoriz = vec2(sunDir.x, sunDir.z);
        float sunHorizLen = max(length(sunHoriz), 0.0001);
        float sunAzimuthAmt = pow(max(dot(horizDir / horizLen, sunHoriz / sunHorizLen), 0.0), 2.4);
        float bandHeight = smoothstep(0.0, 0.045, h) * pow(1.0 - h, 4.2);
        float scatterMask = bandHeight * (0.25 + 0.75 * sunAzimuthAmt);
        col += horizonScatterColor * scatterMask * horizonScatterStrength;

        // Subtle warm coastal light-pollution dome low over Titusville (west) at night
        float westDir = clamp(${isRunway33 ? 'dir.x' : '-dir.x'}, 0.0, 1.0);
        col += vec3(0.24, 0.14, 0.07) * smoothstep(0.0, 0.03, h) * pow(1.0 - h, 9.0) * westDir * nightFactor * (0.45 + 0.55 * cloudCover);

        // Realistic-scale sun disc & multi-lobe solar halo
        if (sunDiscScale > 0.01) {
          float sunAmt = max(dot(dir, sunDir), 0.0);
          float discInner = 0.99982 - clamp(sunDiscScale, 0.6, 1.6) * 0.00011;
          float discOuter = discInner + 0.00009;
          float sunDisc = smoothstep(discInner, discOuter, sunAmt) * (1.0 - cloudCover * 0.88);
          float tightGlow = pow(sunAmt, 64.0) * sunGlowStrength * 1.15;
          float wideGlow = pow(sunAmt, 10.0) * sunGlowStrength * 0.36;
          col += sunColor * (wideGlow + tightGlow + sunDisc * 1.85);
        }

        // Crisp Moon disc & soft silver lunar aureole for night & twilight
        if (moonIntensity > 0.01) {
          float moonAmt = max(dot(dir, moonDir), 0.0);
          float moonDisc = smoothstep(0.99968, 0.99978, moonAmt);
          float moonHalo = pow(moonAmt, 48.0) * 0.22 + pow(moonAmt, 10.0) * 0.07;
          col += vec3(0.76, 0.86, 1.0) * moonHalo * moonIntensity;
          col += vec3(0.92, 0.95, 1.0) * moonDisc * moonIntensity * 1.35;
        }

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const sky = new THREE.Mesh(skyGeo, skyMat);
  group.add(sky);
  disposables.push(skyGeo, skyMat);

  // 1B. Spectral Starfield Dome (visible at Dusk, Night, Dawn; fades under overcast)
  const starsData = generateStarfield(1500, 32000, 9187);
  const starPositions = new Float32Array(starsData.length * 3);
  const starColors = new Float32Array(starsData.length * 3);
  for (let i = 0; i < starsData.length; i++) {
    const st = starsData[i];
    starPositions[i * 3] = st.x;
    starPositions[i * 3 + 1] = st.y;
    starPositions[i * 3 + 2] = st.z;
    starColors[i * 3] = st.r;
    starColors[i * 3 + 1] = st.g;
    starColors[i * 3 + 2] = st.b;
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
  starGeo.setAttribute('color', new THREE.BufferAttribute(starColors, 3));
  const starMat = new THREE.PointsMaterial({
    size: 1.9,
    sizeAttenuation: false,
    vertexColors: true,
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
    fog: false,
  });
  const starField = new THREE.Points(starGeo, starMat);
  group.add(starField);
  disposables.push(starGeo, starMat);

  // 2. Infinite Horizon Base Land (West/North/South) & Outer Atlantic Ocean (East)
  // Cleanly lowered well below regional map so zero Z-fighting occurs at any altitude!
  const outerLandGeo = new THREE.PlaneGeometry(58000, 58000, 1, 1);
  outerLandGeo.rotateX(-Math.PI / 2);
  const outerLandMat = new THREE.MeshStandardMaterial({
    color: 0x2f4628,
    roughness: 0.96,
    metalness: 0.0,
    envMapIntensity: 0.12,
  });
  const outerLand = new THREE.Mesh(outerLandGeo, outerLandMat);
  outerLand.position.set(-16000, -3.0, 1000);
  envGroup.add(outerLand);

  const outerOceanGeo = new THREE.PlaneGeometry(34000, 58000, 1, 1);
  outerOceanGeo.rotateX(-Math.PI / 2);
  const outerOceanMat = new THREE.MeshStandardMaterial({
    color: 0x0e3450,
    roughness: 0.32,
    metalness: 0.18,
    envMapIntensity: 0.32,
  });
  const outerOcean = new THREE.Mesh(outerOceanGeo, outerOceanMat);
  outerOcean.position.set(29000, -2.5, 1000);
  envGroup.add(outerOcean);
  disposables.push(outerLandGeo, outerLandMat, outerOceanGeo, outerOceanMat);

  // 3. Single Z-Fighting-Free Regional KSC Satellite Terrain + Reflective Water + Night Lights Emissive Map
  const { groundMap, roughnessMap, metalnessMap } = createKscRegionalTextures(anisotropy);
  const nightLightsTex = createKscNightLightsTexture(anisotropy);
  const waterNormalTex = createWaterNormalTexture(anisotropy);

  const regionalGeo = new THREE.PlaneGeometry(KSC_MAP_WIDTH, KSC_MAP_DEPTH, 1, 1);
  regionalGeo.rotateX(-Math.PI / 2);

  const regionalMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: groundMap,
    emissive: new THREE.Color(0xffffff),
    emissiveMap: nightLightsTex,
    emissiveIntensity: 0.0,
    roughness: 1.0,
    roughnessMap,
    metalness: 1.0,
    metalnessMap,
    envMapIntensity: 0.22,
  });
  const regionalTerrain = new THREE.Mesh(regionalGeo, regionalMat);
  regionalTerrain.position.set(KSC_MAP_CENTER_X, -0.22, KSC_MAP_CENTER_Z);
  regionalTerrain.receiveShadow = true;
  envGroup.add(regionalTerrain);

  disposables.push(groundMap, nightLightsTex, roughnessMap, metalnessMap, waterNormalTex, regionalGeo, regionalMat);

  // 4. Runway 15 Concrete Surface, Mowed Bahia Shoulders, Overruns & Parallel Drainage Canals
  const mowedTex = createMowedShoulderTexture(anisotropy);
  const shoulderGeo = new THREE.PlaneGeometry(116, RUNWAY_LENGTH_M + RUNWAY_OVERRUN_M * 2 + 240);
  shoulderGeo.rotateX(-Math.PI / 2);
  const shoulderMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: mowedTex,
    roughness: 0.96,
    metalness: 0.0,
    envMapIntensity: 0.14,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const shoulderL = new THREE.Mesh(shoulderGeo, shoulderMat);
  shoulderL.position.set(-RUNWAY_WIDTH_M / 2 - 58, 0.02, -RUNWAY_LENGTH_M / 2);
  const shoulderR = new THREE.Mesh(shoulderGeo, shoulderMat);
  shoulderR.position.set(RUNWAY_WIDTH_M / 2 + 58, 0.02, -RUNWAY_LENGTH_M / 2);
  envGroup.add(shoulderL, shoulderR);

  // Iconic SLF Perimeter Drainage Canals flanking both sides of Runway 15
  const canalGeo = new THREE.PlaneGeometry(24, RUNWAY_LENGTH_M + RUNWAY_OVERRUN_M * 2 + 480);
  canalGeo.rotateX(-Math.PI / 2);
  const canalMat = new THREE.MeshStandardMaterial({
    color: 0x163d4f,
    normalMap: waterNormalTex,
    normalScale: new THREE.Vector2(0.14, 0.14),
    roughness: 0.28,
    metalness: 0.18,
    envMapIntensity: 0.28,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const canalBankGeo = new THREE.PlaneGeometry(8, RUNWAY_LENGTH_M + RUNWAY_OVERRUN_M * 2 + 480);
  canalBankGeo.rotateX(-Math.PI / 2);
  const canalBankMat = new THREE.MeshStandardMaterial({
    color: 0x8f876f,
    roughness: 0.96,
    metalness: 0.0,
    envMapIntensity: 0.14,
  });
  for (const side of [-1, 1]) {
    const cx = side * (RUNWAY_WIDTH_M / 2 + 148);
    const canal = new THREE.Mesh(canalGeo, canalMat);
    canal.position.set(cx, 0.04, -RUNWAY_LENGTH_M / 2);
    const bankInner = new THREE.Mesh(canalBankGeo, canalBankMat);
    bankInner.position.set(cx - side * 15, 0.015, -RUNWAY_LENGTH_M / 2);
    const bankOuter = new THREE.Mesh(canalBankGeo, canalBankMat);
    bankOuter.position.set(cx + side * 15, 0.015, -RUNWAY_LENGTH_M / 2);
    envGroup.add(canal, bankInner, bankOuter);
  }
  disposables.push(mowedTex, shoulderGeo, shoulderMat, canalGeo, canalMat, canalBankGeo, canalBankMat);

  // Main Runway 15 grooved concrete surface (supports dynamic wet/puddle roughness & sheen)
  const runwayTex = createRunwayTexture(anisotropy);
  const runwayWetRoughnessTex = createRunwayWetRoughnessTexture(anisotropy);
  const runwayGeo = new THREE.PlaneGeometry(RUNWAY_WIDTH_M, RUNWAY_LENGTH_M);
  runwayGeo.rotateX(-Math.PI / 2);
  const runwayMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: runwayTex,
    roughness: 0.88,
    metalness: 0.02,
    envMapIntensity: 0.18,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });
  const runway = new THREE.Mesh(runwayGeo, runwayMat);
  runway.position.set(0, 0.14, -RUNWAY_LENGTH_M / 2);
  runway.receiveShadow = true;
  envGroup.add(runway);
  disposables.push(runwayTex, runwayWetRoughnessTex, runwayGeo, runwayMat);

  // Paved overruns (305m each end)
  const overrunMat = new THREE.MeshStandardMaterial({
    color: 0x36393d,
    roughness: 0.9,
    metalness: 0.02,
    envMapIntensity: 0.16,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  const overrunGeo = new THREE.PlaneGeometry(RUNWAY_WIDTH_M, RUNWAY_OVERRUN_M);
  overrunGeo.rotateX(-Math.PI / 2);
  const overrunNorth = new THREE.Mesh(overrunGeo, overrunMat);
  overrunNorth.position.set(0, 0.09, RUNWAY_OVERRUN_M / 2);
  const overrunSouth = new THREE.Mesh(overrunGeo, overrunMat);
  overrunSouth.position.set(0, 0.09, -RUNWAY_LENGTH_M - RUNWAY_OVERRUN_M / 2);
  envGroup.add(overrunNorth, overrunSouth);

  // Taxiway connector + MDD Apron + Yellow Centerline Guidelines
  const taxiLinkGeo = new THREE.PlaneGeometry(185, 92);
  taxiLinkGeo.rotateX(-Math.PI / 2);
  const taxiLink = new THREE.Mesh(taxiLinkGeo, overrunMat);
  taxiLink.position.set(-138, 0.08, -2420);
  const apronGeo = new THREE.PlaneGeometry(250, 380);
  apronGeo.rotateX(-Math.PI / 2);
  const apron = new THREE.Mesh(apronGeo, overrunMat);
  apron.position.set(-245, 0.07, -2400);
  const yellowMat = new THREE.MeshBasicMaterial({ color: 0xeab308 });
  const taxiStripeGeo = new THREE.PlaneGeometry(175, 1.8);
  taxiStripeGeo.rotateX(-Math.PI / 2);
  const taxiStripe = new THREE.Mesh(taxiStripeGeo, yellowMat);
  taxiStripe.position.set(-136, 0.18, -2420);
  envGroup.add(taxiLink, apron, taxiStripe);

  // Yellow overrun chevron bars before threshold
  const chevGeo = new THREE.PlaneGeometry(42, 4);
  chevGeo.rotateX(-Math.PI / 2);
  for (let i = 0; i < 4; i++) {
    const cz = 45 + i * 65;
    const cL = new THREE.Mesh(chevGeo, yellowMat);
    cL.position.set(-16, 0.18, cz);
    cL.rotation.y = 0.65;
    const cR = new THREE.Mesh(chevGeo, yellowMat);
    cR.position.set(16, 0.18, cz);
    cR.rotation.y = -0.65;
    group.add(cL, cR);
  }

  // Close-in Outer Glideslope Aimpoint marker chevrons on approach terrain (z = OGS_AIMPOINT_Z)
  const whiteMarkerMat = new THREE.MeshBasicMaterial({ color: 0xf1f5f9 });
  const aimPadGeo = new THREE.PlaneGeometry(60, 12);
  aimPadGeo.rotateX(-Math.PI / 2);
  const aimPad = new THREE.Mesh(aimPadGeo, whiteMarkerMat);
  aimPad.position.set(0, 0.19, OGS_AIMPOINT_Z);
  group.add(aimPad);
  const aimSideGeo = new THREE.PlaneGeometry(18, 8);
  aimSideGeo.rotateX(-Math.PI / 2);
  for (let i = 0; i < 5; i++) {
    const zPos = OGS_AIMPOINT_Z - 350 - i * 260;
    const m = new THREE.Mesh(aimSideGeo, whiteMarkerMat);
    m.position.set(0, 0.17, zPos);
    group.add(m);
  }
  disposables.push(
    overrunMat,
    overrunGeo,
    taxiLinkGeo,
    apronGeo,
    taxiStripeGeo,
    yellowMat,
    chevGeo,
    whiteMarkerMat,
    aimPadGeo,
    aimSideGeo
  );

  // 5. Instanced Runway Lights + ALS Steel Approach Gantry Poles + PAPI Housings
  const lightPositions: Array<{ x: number; y: number; z: number; color: number; scale: number }> = [];
  const alsPoles: Array<{ x: number; z: number; h: number }> = [];

  for (let z = 0; z >= -RUNWAY_LENGTH_M; z -= 120) {
    lightPositions.push({ x: -RUNWAY_WIDTH_M / 2 - 4, y: 1.0, z, color: 0xfff3d1, scale: 1.1 });
    lightPositions.push({ x: RUNWAY_WIDTH_M / 2 + 4, y: 1.0, z, color: 0xfff3d1, scale: 1.1 });
  }
  for (let z = -30; z >= -RUNWAY_LENGTH_M + 30; z -= 180) {
    lightPositions.push({ x: 0, y: 0.35, z, color: z < -RUNWAY_LENGTH_M + 900 ? 0xff4444 : 0xeef6ff, scale: 0.85 });
  }
  for (let x = -42; x <= 42; x += 10.5) {
    lightPositions.push({ x, y: 1.1, z: 4, color: 0x22ff77, scale: 1.3 });
  }
  for (let x = -42; x <= 42; x += 10.5) {
    lightPositions.push({ x, y: 1.1, z: -RUNWAY_LENGTH_M - 4, color: 0xff3b3b, scale: 1.3 });
  }
  for (let z = 80; z <= 1250; z += 90) {
    const poleH = 2.2 + (z / 1250) * 1.4;
    lightPositions.push({ x: 0, y: poleH, z, color: 0xfff8e6, scale: 1.35 });
    alsPoles.push({ x: 0, z, h: poleH });
    if (z % 270 === 80 || z === 350) {
      for (const ox of [-28, -14, 14, 28]) {
        lightPositions.push({ x: ox, y: poleH, z, color: 0xffffff, scale: 1.15 });
        alsPoles.push({ x: ox, z, h: poleH });
      }
    }
  }
  // KSC PAPI lights flanking inner-glideslope aimpoint + ground mounting boxes.
  // Ordered inner (i=0, closest to runway, lowest angle) -> outer (i=3, highest angle),
  // so on the 1.5° nominal glideslope inner 2 are white and outer 2 are red (left bank: RRWW).
  const papiLightRefs: Array<{ unitIdx: number; instIdx: number }> = [];
  const papiBoxGeo = new THREE.BoxGeometry(5, 1.8, 3);
  const papiBoxMat = new THREE.MeshStandardMaterial({ color: 0x272a2f, roughness: 0.72, metalness: 0.4 });
  for (let i = 0; i < PAPI_UNIT_COUNT; i++) {
    const col = i < 2 ? 0xfffaf0 : 0xff241f;
    for (const side of [-1, 1]) {
      const px = side * (PAPI_BASE_X_M + i * PAPI_SPACING_X_M);
      const instIdx = lightPositions.length;
      lightPositions.push({ x: px, y: PAPI_LIGHT_Y, z: PAPI_Z, color: col, scale: 2.0 });
      papiLightRefs.push({ unitIdx: i, instIdx });
      const pBox = new THREE.Mesh(papiBoxGeo, papiBoxMat);
      pBox.position.set(px, 0.9, PAPI_Z);
      group.add(pBox);
    }
  }
  disposables.push(papiBoxGeo, papiBoxMat);

  const dummy = new THREE.Object3D();
  const colorObj = new THREE.Color();

  const lightGeo = new THREE.SphereGeometry(0.95, 6, 6);
  const lightMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const lightsInst = new THREE.InstancedMesh(lightGeo, lightMat, lightPositions.length);
  lightPositions.forEach((lp, i) => {
    dummy.position.set(lp.x, lp.y, lp.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(lp.scale);
    dummy.updateMatrix();
    lightsInst.setMatrixAt(i, dummy.matrix);
    colorObj.setHex(lp.color);
    lightsInst.setColorAt(i, colorObj);
  });
  lightsInst.instanceMatrix.needsUpdate = true;
  if (lightsInst.instanceColor) lightsInst.instanceColor.needsUpdate = true;
  lightsInst.computeBoundingSphere();
  group.add(lightsInst);

  const alsPoleGeo = new THREE.CylinderGeometry(0.28, 0.36, 1, 5);
  alsPoleGeo.translate(0, 0.5, 0);
  const alsPoleMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.65, metalness: 0.35 });
  const alsPoleInst = new THREE.InstancedMesh(alsPoleGeo, alsPoleMat, alsPoles.length);
  alsPoles.forEach((p, i) => {
    dummy.position.set(p.x, 0, p.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, p.h, 1);
    dummy.updateMatrix();
    alsPoleInst.setMatrixAt(i, dummy.matrix);
  });
  alsPoleInst.instanceMatrix.needsUpdate = true;
  alsPoleInst.computeBoundingSphere();
  group.add(alsPoleInst);
  disposables.push(lightGeo, lightMat, alsPoleGeo, alsPoleMat);

  // 5B. Additive Ground Illumination Pools directly beneath Runway 15, Threshold, ALS & PAPI lights
  const rwyPoolGeo = new THREE.PlaneGeometry(1, 1);
  rwyPoolGeo.rotateX(-Math.PI / 2);
  const rwyPoolMat = new THREE.MeshBasicMaterial({
    map: lightPoolTex,
    color: 0xffffff,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -4,
  });
  const rwyPoolInst = new THREE.InstancedMesh(rwyPoolGeo, rwyPoolMat, lightPositions.length);
  lightPositions.forEach((lp, i) => {
    const poolSize = lp.scale >= 1.9 ? 32 : lp.scale >= 1.25 ? 24 : 19;
    dummy.position.set(lp.x, 0.21, lp.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(poolSize, 1, poolSize);
    dummy.updateMatrix();
    rwyPoolInst.setMatrixAt(i, dummy.matrix);
    colorObj.setHex(lp.color);
    rwyPoolInst.setColorAt(i, colorObj);
  });
  rwyPoolInst.instanceMatrix.needsUpdate = true;
  if (rwyPoolInst.instanceColor) rwyPoolInst.instanceColor.needsUpdate = true;
  rwyPoolInst.computeBoundingSphere();
  group.add(rwyPoolInst);

  // 5B-2. Elongated Additive Wet-Runway Reflection Streaks (emulates smeared light reflections on wet/standing concrete)
  const wetStreakTex = createWetReflectionStreakTexture();
  const wetStreakGeo = new THREE.PlaneGeometry(1, 1);
  wetStreakGeo.rotateX(-Math.PI / 2);
  const wetStreakMat = new THREE.MeshBasicMaterial({
    map: wetStreakTex,
    color: 0xffffff,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -5,
  });
  const wetStreaksInst = new THREE.InstancedMesh(wetStreakGeo, wetStreakMat, lightPositions.length);
  lightPositions.forEach((lp, i) => {
    // Only runway/threshold/edge/PAPI lights (near pavement) cast long shimmer streaks
    const onRunwayArea = lp.z <= 24 && lp.z >= -RUNWAY_LENGTH_M - 24 && Math.abs(lp.x) <= RUNWAY_WIDTH_M / 2 + 18;
    const isPapi = lp.scale >= 1.9;
    if (onRunwayArea || isPapi) {
      const w = isPapi ? 10 : lp.scale >= 1.25 ? 6.5 : 5.5;
      const len = isPapi ? 135 : lp.scale >= 1.25 ? 115 : 85;
      dummy.position.set(lp.x, 0.22, lp.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(w, 1, len);
    } else {
      dummy.position.set(lp.x, -50, lp.z);
      dummy.scale.set(0.01, 1, 0.01);
    }
    dummy.updateMatrix();
    wetStreaksInst.setMatrixAt(i, dummy.matrix);
    colorObj.setHex(lp.color);
    wetStreaksInst.setColorAt(i, colorObj);
  });
  wetStreaksInst.instanceMatrix.needsUpdate = true;
  if (wetStreaksInst.instanceColor) wetStreaksInst.instanceColor.needsUpdate = true;
  wetStreaksInst.computeBoundingSphere();
  wetStreaksInst.visible = false;
  group.add(wetStreaksInst);
  disposables.push(wetStreakTex, wetStreakGeo, wetStreakMat);

  // 5B-3. KSC Runway 15 Shuttle Ball-Bar visual aid (left shoulder alongside PAPI)
  const ballBar = buildBallBar(lightHaloTex, lightPoolTex, wetStreakTex);
  group.add(ballBar.group);

  // 5C. Crossed-Quad Additive Glow Halos on every Runway/ALS/PAPI light (crisp at 5 NM on night final!)
  const haloQuadGeo = new THREE.PlaneGeometry(1, 1);
  const haloMat = new THREE.MeshBasicMaterial({
    map: lightHaloTex,
    color: 0xffffff,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const haloCount = lightPositions.length * 2;
  const halosInst = new THREE.InstancedMesh(haloQuadGeo, haloMat, haloCount);
  lightPositions.forEach((lp, i) => {
    const hs = lp.scale * 11.5;
    colorObj.setHex(lp.color);
    // Quad facing along approach axis (Z)
    dummy.position.set(lp.x, lp.y, lp.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(hs, hs, 1);
    dummy.updateMatrix();
    halosInst.setMatrixAt(i * 2, dummy.matrix);
    halosInst.setColorAt(i * 2, colorObj);
    // Crossed quad facing east/west (X) for side/orbit/tower replay views
    dummy.rotation.set(0, Math.PI / 2, 0);
    dummy.updateMatrix();
    halosInst.setMatrixAt(i * 2 + 1, dummy.matrix);
    halosInst.setColorAt(i * 2 + 1, colorObj);
  });
  halosInst.instanceMatrix.needsUpdate = true;
  if (halosInst.instanceColor) halosInst.instanceColor.needsUpdate = true;
  halosInst.computeBoundingSphere();
  group.add(halosInst);

  // 5D. Animated Sequenced Flashers (ALS "Rabbit" Strobe) racing toward Runway 15 threshold
  const rabbitNodes: THREE.Sprite[] = [];
  const rabbitMatBase = new THREE.SpriteMaterial({
    map: lightHaloTex,
    color: 0xeaf6ff,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const rabbitMats: THREE.SpriteMaterial[] = [];
  for (let z = 1250; z >= 80; z -= 90) {
    const poleH = 2.4 + (z / 1250) * 1.4;
    const mat = rabbitMatBase.clone();
    const sp = new THREE.Sprite(mat);
    sp.position.set(0, poleH + 0.6, z);
    sp.scale.set(22, 22, 1);
    group.add(sp);
    rabbitNodes.push(sp);
    rabbitMats.push(mat);
  }
  disposables.push(rwyPoolGeo, rwyPoolMat, haloQuadGeo, haloMat, rabbitMatBase, ...rabbitMats);

  // 5E. Instanced Causeway, Highway & Towway Sodium-Vapor Streetlight Beads (3D ground pools + halos)
  const streetPts: Array<{ x: number; z: number; color: number; size: number }> = [];
  // NASA Causeway & Max Brewer Causeway spanning the Indian River Lagoon
  for (let x = -5600; x <= 2200; x += 210) {
    streetPts.push({ x, z: NASA_CAUSEWAY_Z, color: 0xffc66d, size: 1.0 });
  }
  for (let x = -6000; x <= 600; x += 230) {
    streetPts.push({ x, z: MAX_BREWER_CAUSEWAY_Z, color: 0xffc66d, size: 0.95 });
  }
  // SR-3 / Kennedy Parkway north-south spine east of Runway 15
  for (let z = -6200; z <= 5800; z += 320) {
    const sx = 1080 - (z + 2400) * 0.032;
    streetPts.push({ x: sx, z, color: 0xffbe63, size: 0.9 });
  }
  // US-1 waterfront corridor along Titusville mainland
  for (let z = -6200; z <= 6400; z += 360) {
    const ir = getIndianRiverBanks(z);
    streetPts.push({ x: ir.westBankX - 240, z, color: 0xffbe63, size: 1.15 });
  }
  // SLF Perimeter Apron & Towway cool halide lights
  for (let z = -2550; z <= -1220; z += 130) {
    streetPts.push({ x: -165, z, color: 0xd0e6ff, size: 0.85 });
  }
  const streetPoolMat = new THREE.MeshBasicMaterial({
    map: lightPoolTex,
    color: 0xffffff,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -3,
  });
  const streetPoolsInst = new THREE.InstancedMesh(rwyPoolGeo, streetPoolMat, streetPts.length);
  const streetHaloMat = new THREE.MeshBasicMaterial({
    map: lightHaloTex,
    color: 0xffffff,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const streetHalosInst = new THREE.InstancedMesh(haloQuadGeo, streetHaloMat, streetPts.length * 2);
  streetPts.forEach((sp, i) => {
    colorObj.setHex(sp.color);
    dummy.position.set(sp.x, 0.25, sp.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(42 * sp.size, 1, 42 * sp.size);
    dummy.updateMatrix();
    streetPoolsInst.setMatrixAt(i, dummy.matrix);
    streetPoolsInst.setColorAt(i, colorObj);

    const hs = 18 * sp.size;
    dummy.position.set(sp.x, 12, sp.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(hs, hs, 1);
    dummy.updateMatrix();
    streetHalosInst.setMatrixAt(i * 2, dummy.matrix);
    streetHalosInst.setColorAt(i * 2, colorObj);
    dummy.rotation.set(0, Math.PI / 2, 0);
    dummy.updateMatrix();
    streetHalosInst.setMatrixAt(i * 2 + 1, dummy.matrix);
    streetHalosInst.setColorAt(i * 2 + 1, colorObj);
  });
  streetPoolsInst.instanceMatrix.needsUpdate = true;
  if (streetPoolsInst.instanceColor) streetPoolsInst.instanceColor.needsUpdate = true;
  streetPoolsInst.computeBoundingSphere();
  streetHalosInst.instanceMatrix.needsUpdate = true;
  if (streetHalosInst.instanceColor) streetHalosInst.instanceColor.needsUpdate = true;
  streetHalosInst.computeBoundingSphere();
  envGroup.add(streetPoolsInst, streetHalosInst);
  disposables.push(streetPoolMat, streetHaloMat);

  // 5F. Localized PBR Night PointLights (budget: 3 unshadowed) for genuine surface illumination
  const thresholdLight = new THREE.PointLight(0xfff0cc, 0, 520, 1.15);
  thresholdLight.position.set(0, 22, -60);
  const mddLight = new THREE.PointLight(0xcbe2ff, 0, 480, 1.15);
  mddLight.position.set(KSC_LANDMARKS.mdd.x + 28, 38, KSC_LANDMARKS.mdd.z);
  const vabLight = new THREE.PointLight(0xdcebff, 0, 760, 1.1);
  vabLight.position.set(KSC_LANDMARKS.vab.x - 185, 110, KSC_LANDMARKS.vab.z + 90);
  group.add(thresholdLight);
  envGroup.add(mddLight, vabLight);

  // 5G. SLF Apron & Touchdown Zone Xenon Floodlight Masts
  const floodTowerHalos: THREE.SpriteMaterial[] = [];
  const floodMastGeo = new THREE.CylinderGeometry(0.4, 0.65, 22, 6);
  const floodMastMat = new THREE.MeshStandardMaterial({ color: 0x3f4752, roughness: 0.55, metalness: 0.6 });
  const floodHeadGeo = new THREE.BoxGeometry(3.8, 1.2, 1.6);
  const floodHeadMat = new THREE.MeshBasicMaterial({ color: 0xeef5ff });
  const floodTowers: Array<[number, number]> = [
    [-165, -1380],
    [-165, -1580],
    [-165, -2310],
    [-165, -2520],
  ];
  for (const [fx, fz] of floodTowers) {
    const mast = new THREE.Mesh(floodMastGeo, floodMastMat);
    mast.position.set(fx, 11, fz);
    const head = new THREE.Mesh(floodHeadGeo, floodHeadMat);
    head.position.set(fx + 1.2, 22.4, fz);
    const halo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: lightHaloTex,
        color: 0xd8ebff,
        transparent: true,
        opacity: 0.0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    halo.position.set(fx + 1.4, 22.6, fz);
    halo.scale.set(22, 22, 1);
    envGroup.add(mast, head, halo);
    floodTowerHalos.push(halo.material as THREE.SpriteMaterial);
    disposables.push(halo.material as THREE.SpriteMaterial);
  }
  disposables.push(floodMastGeo, floodMastMat, floodHeadGeo, floodHeadMat);

  // Readable Distance-Remaining Signs along west/left side of Runway 15 (14 .. 1)
  const signPostGeo = new THREE.BoxGeometry(0.45, 3.2, 0.45);
  const signPostMat = new THREE.MeshStandardMaterial({ color: 0x374151, roughness: 0.7, metalness: 0.5 });
  const signBoardGeo = new THREE.BoxGeometry(11.5, 5.2, 0.65);
  disposables.push(signPostGeo, signPostMat, signBoardGeo);
  for (let d = 1; d <= 14; d++) {
    const remaining = 15 - d;
    if (remaining % 2 === 1 || remaining === 14 || remaining === 2) {
      const signZ = -(d / 15) * RUNWAY_LENGTH_M;
      const sx = -RUNWAY_WIDTH_M / 2 - 22;
      const sTex = createDistanceSignTexture(String(remaining), anisotropy);
      const sMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: sTex,
        roughness: 0.55,
        metalness: 0.1,
      });
      const board = new THREE.Mesh(signBoardGeo, sMat);
      board.position.set(sx, 3.6, signZ);
      const p1 = new THREE.Mesh(signPostGeo, signPostMat);
      p1.position.set(sx - 3.6, 1.6, signZ);
      const p2 = new THREE.Mesh(signPostGeo, signPostMat);
      p2.position.set(sx + 3.6, 1.6, signZ);
      group.add(board, p1, p2);
      disposables.push(sTex, sMat);
    }
  }

  // 6. Detailed Multi-Part KSC Landmarks (VAB w/ Flag, LCC, OPF, LC-39A/B, Tower, MDD, Bridges)
  const landmarks = buildKscLandmarks(anisotropy);
  envGroup.add(landmarks.group);
  const towerCamPos = isRunway33
    ? new THREE.Vector3(
        -landmarks.towerCamPos.x,
        landmarks.towerCamPos.y,
        -RUNWAY_LENGTH_M - landmarks.towerCamPos.z
      )
    : landmarks.towerCamPos.clone();

  // 7. Instanced Multi-Species Florida Coastal Vegetation (Slash Pines, Sabal Palms, Live Oaks/Mangroves)
  let seed = 104729;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  // Pre-seed natural Florida pine flatwood hammocks & shoreline groves so trees cluster organically!
  const groveCenters: Array<{ x: number; z: number; r: number }> = [];
  for (let g = 0; g < 68; g++) {
    const gx = -6600 + rand() * 12800;
    const gz = -5800 + rand() * 12400;
    if (getKscSurfaceType(gx, gz) === 'land' && !isInsideRunwayClearZone(gx, gz) && !isInsideStructureClearZone(gx, gz)) {
      groveCenters.push({ x: gx, z: gz, r: 220 + rand() * 440 });
    }
  }

  const sampleTreeSpot = (allowMarsh: boolean, maxTries = 40): { x: number; z: number; surf: string } | null => {
    for (let t = 0; t < maxTries; t++) {
      let x: number;
      let z: number;
      if (groveCenters.length > 0 && rand() < 0.72) {
        const gc = groveCenters[Math.floor(rand() * groveCenters.length)];
        const ang = rand() * Math.PI * 2;
        const rad = Math.sqrt(rand()) * gc.r;
        x = gc.x + Math.cos(ang) * rad;
        z = gc.z + Math.sin(ang) * rad;
      } else {
        x = -7200 + rand() * 14200;
        z = -6600 + rand() * 13600;
      }
      if (isInsideRunwayClearZone(x, z)) continue;
      if (isInsideStructureClearZone(x, z)) continue;
      const surf = getKscSurfaceType(x, z);
      if (surf === 'land' || (allowMarsh && surf === 'marsh')) {
        return { x, z, surf };
      }
    }
    return null;
  };

  // 7A. Florida Slash Pines (trunk + wide irregular flat-top pine canopy)
  const pineTrunkGeo = new THREE.CylinderGeometry(1.4, 2.3, 22, 5);
  pineTrunkGeo.translate(0, 11, 0);
  const pineTrunkMat = new THREE.MeshStandardMaterial({ color: 0x4d3a29, roughness: 0.96, metalness: 0, envMapIntensity: 0.14 });
  const pineCrownGeo = new THREE.DodecahedronGeometry(13.5, 0);
  pineCrownGeo.scale(1.25, 0.42, 1.18);
  pineCrownGeo.translate(0, 22, 0);
  const pineCrownMat = new THREE.MeshStandardMaterial({ color: 0x22381c, roughness: 0.92, metalness: 0, envMapIntensity: 0.14 });

  const pineTrunkInst = new THREE.InstancedMesh(pineTrunkGeo, pineTrunkMat, PINE_COUNT);
  const pineCrownInst = new THREE.InstancedMesh(pineCrownGeo, pineCrownMat, PINE_COUNT);
  let placedPines = 0;
  for (let i = 0; i < PINE_COUNT; i++) {
    const spot = sampleTreeSpot(false, 45);
    if (!spot) break;
    const sc = 0.85 + rand() * 0.95;
    const hy = sc * (0.85 + rand() * 0.44);
    const ry = rand() * Math.PI * 2;
    dummy.position.set(spot.x, 0, spot.z);
    dummy.rotation.set(0, ry, 0);
    dummy.scale.set(sc, hy, sc);
    dummy.updateMatrix();
    pineTrunkInst.setMatrixAt(placedPines, dummy.matrix);
    pineCrownInst.setMatrixAt(placedPines, dummy.matrix);
    const shade = 0.78 + rand() * 0.48;
    colorObj.setRGB(0.16 * shade, 0.28 * shade, 0.13 * shade);
    pineCrownInst.setColorAt(placedPines, colorObj);
    placedPines++;
  }
  pineTrunkInst.count = placedPines;
  pineCrownInst.count = placedPines;
  pineTrunkInst.instanceMatrix.needsUpdate = true;
  pineCrownInst.instanceMatrix.needsUpdate = true;
  if (pineCrownInst.instanceColor) pineCrownInst.instanceColor.needsUpdate = true;
  pineTrunkInst.computeBoundingSphere();
  pineCrownInst.computeBoundingSphere();
  envGroup.add(pineTrunkInst, pineCrownInst);

  // 7B. Sabal / Cabbage Palms (Florida state tree — slender trunk + splayed radial crown)
  const palmTrunkGeo = new THREE.CylinderGeometry(0.85, 1.4, 17, 5);
  palmTrunkGeo.translate(0, 8.5, 0);
  const palmTrunkMat = new THREE.MeshStandardMaterial({ color: 0x675542, roughness: 0.94, metalness: 0, envMapIntensity: 0.14 });
  const palmCrownGeo = new THREE.IcosahedronGeometry(7.8, 0);
  palmCrownGeo.scale(1.3, 0.52, 1.3);
  palmCrownGeo.translate(0, 17.2, 0);
  const palmCrownMat = new THREE.MeshStandardMaterial({ color: 0x355823, roughness: 0.9, metalness: 0, envMapIntensity: 0.16 });

  const palmTrunkInst = new THREE.InstancedMesh(palmTrunkGeo, palmTrunkMat, PALM_COUNT);
  const palmCrownInst = new THREE.InstancedMesh(palmCrownGeo, palmCrownMat, PALM_COUNT);
  let placedPalms = 0;
  for (let i = 0; i < PALM_COUNT; i++) {
    const spot = sampleTreeSpot(true, 45);
    if (!spot) break;
    const sc = 0.78 + rand() * 0.72;
    const tiltX = (rand() - 0.5) * 0.15;
    const tiltZ = (rand() - 0.5) * 0.15;
    dummy.position.set(spot.x, 0, spot.z);
    dummy.rotation.set(tiltX, rand() * Math.PI * 2, tiltZ);
    dummy.scale.set(sc, sc * (0.85 + rand() * 0.36), sc);
    dummy.updateMatrix();
    palmTrunkInst.setMatrixAt(placedPalms, dummy.matrix);
    palmCrownInst.setMatrixAt(placedPalms, dummy.matrix);
    const shade = 0.8 + rand() * 0.44;
    colorObj.setRGB(0.22 * shade, 0.37 * shade, 0.14 * shade);
    palmCrownInst.setColorAt(placedPalms, colorObj);
    placedPalms++;
  }
  palmTrunkInst.count = placedPalms;
  palmCrownInst.count = placedPalms;
  palmTrunkInst.instanceMatrix.needsUpdate = true;
  palmCrownInst.instanceMatrix.needsUpdate = true;
  if (palmCrownInst.instanceColor) palmCrownInst.instanceColor.needsUpdate = true;
  palmTrunkInst.computeBoundingSphere();
  palmCrownInst.computeBoundingSphere();
  envGroup.add(palmTrunkInst, palmCrownInst);

  // 7C. Coastal Live Oaks / Mangroves / Hammock Scrub (low wide merged canopy carpets along shores & marshes)
  const oakGeo = new THREE.DodecahedronGeometry(21, 1);
  oakGeo.scale(1.42, 0.44, 1.3);
  oakGeo.translate(0, 6.2, 0);
  const oakMat = new THREE.MeshStandardMaterial({ color: 0x2c4724, roughness: 0.96, metalness: 0, envMapIntensity: 0.12 });
  const oakInst = new THREE.InstancedMesh(oakGeo, oakMat, OAK_MANGROVE_COUNT);
  let placedOaks = 0;
  for (let i = 0; i < OAK_MANGROVE_COUNT; i++) {
    const spot = sampleTreeSpot(true, 45);
    if (!spot) break;
    const sc = 0.78 + rand() * 1.25;
    dummy.position.set(spot.x, 0, spot.z);
    dummy.rotation.set(0, rand() * Math.PI * 2, 0);
    dummy.scale.set(sc, sc * (0.62 + rand() * 0.46), sc);
    dummy.updateMatrix();
    oakInst.setMatrixAt(placedOaks, dummy.matrix);
    const shade = 0.74 + rand() * 0.48;
    if (spot.surf === 'marsh') {
      colorObj.setRGB(0.24 * shade, 0.34 * shade, 0.15 * shade);
    } else {
      colorObj.setRGB(0.18 * shade, 0.3 * shade, 0.14 * shade);
    }
    oakInst.setColorAt(placedOaks, colorObj);
    placedOaks++;
  }
  oakInst.count = placedOaks;
  oakInst.instanceMatrix.needsUpdate = true;
  if (oakInst.instanceColor) oakInst.instanceColor.needsUpdate = true;
  oakInst.computeBoundingSphere();
  envGroup.add(oakInst);

  disposables.push(
    pineTrunkGeo,
    pineTrunkMat,
    pineCrownGeo,
    pineCrownMat,
    palmTrunkGeo,
    palmTrunkMat,
    palmCrownGeo,
    palmCrownMat,
    oakGeo,
    oakMat
  );

  // 8. Heading Alignment Cylinder (HAC) & Approach Trajectory Guide
  const hacGroup = new THREE.Group();
  const pathPts = buildApproachPathPoints().map((p) => new THREE.Vector3(p.x, p.y, p.z));
  const pathGeo = new THREE.BufferGeometry().setFromPoints(pathPts);
  const pathMat = new THREE.LineBasicMaterial({
    color: 0x3cff82,
    transparent: true,
    opacity: 0.42,
  });
  hacGroup.add(new THREE.Line(pathGeo, pathMat));
  disposables.push(pathGeo, pathMat);

  const cylRingMat = new THREE.LineBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.24,
  });
  for (const h of [1200, 2200, 3200, 4200]) {
    const ringPts: THREE.Vector3[] = [];
    for (let i = 0; i <= 24; i++) {
      const a = (i / 24) * HAC_ENTRY_ANGLE_RAD;
      ringPts.push(new THREE.Vector3(HAC_CENTER_X - HAC_RADIUS_M * Math.cos(a), h, HAC_CENTER_Z + HAC_RADIUS_M * Math.sin(a)));
    }
    const rGeo = new THREE.BufferGeometry().setFromPoints(ringPts);
    hacGroup.add(new THREE.Line(rGeo, cylRingMat));
    disposables.push(rGeo);
  }
  disposables.push(cylRingMat);
  group.add(hacGroup);

  // 9. Dynamic Instanced Cloud Layer
  const cloudTex = createCloudTexture();
  const cloudGeo = new THREE.PlaneGeometry(1, 1);
  const cloudMat = new THREE.MeshBasicMaterial({
    map: cloudTex,
    transparent: true,
    opacity: 0.65,
    depthWrite: false,
    color: 0xf4f7fb,
  });
  const cloudMesh = new THREE.InstancedMesh(cloudGeo, cloudMat, CLOUD_COUNT);
  cloudMesh.frustumCulled = false;

  const cloudData: KscWorldHandle['cloudData'] = [];
  for (let i = 0; i < CLOUD_COUNT; i++) {
    const angle = rand() * Math.PI * 2;
    const dist = 800 + rand() * 14500;
    const bx = Math.cos(angle) * dist;
    const bz = 3200 + Math.sin(angle) * dist;
    const by = 780 + rand() * 1750;
    const sc = 720 + rand() * 1150;
    cloudData.push({ baseX: bx, baseY: by, baseZ: bz, scale: sc, phase: rand() * Math.PI * 2 });
  }
  group.add(cloudMesh);
  disposables.push(cloudTex, cloudGeo, cloudMat);

  let currentGroundLightIntensity = 0.16;

  const updateWeather: KscWorldHandle['updateWeather'] = (weather, scene, timeOfDay = 'day') => {
    const ls = computeLightingState(timeOfDay, weather.cloudCover, weather.visibilityNm, 'coastal');
    const cov = weather.cloudCover / 100;

    skyUniforms.topColor.value.setHex(ls.skyTopHex);
    skyUniforms.midColor.value.setHex(ls.skyMidHex);
    skyUniforms.horizonColor.value.setHex(ls.skyHorizonHex);
    skyUniforms.horizonScatterColor.value.setHex(ls.horizonScatterHex);
    skyUniforms.horizonScatterStrength.value = ls.horizonScatterStrength;
    const azFlip = isRunway33 ? -1 : 1;
    skyUniforms.sunDir.value.set(ls.sunDir.x * azFlip, ls.sunDir.y, ls.sunDir.z * azFlip);
    skyUniforms.sunColor.value.setHex(ls.sunColorHex);
    skyUniforms.sunDiscScale.value = ls.sunDiscScale;
    skyUniforms.sunGlowStrength.value = ls.sunGlowStrength;
    skyUniforms.moonDir.value.set(ls.moonDir.x * azFlip, ls.moonDir.y, ls.moonDir.z * azFlip);
    skyUniforms.moonIntensity.value = ls.moonIntensity;
    skyUniforms.cloudCover.value = cov;
    skyUniforms.nightFactor.value = ls.nightFactor;

    scene.background = skyUniforms.horizonColor.value.clone();
    const precip = computePrecipitationState(weather.precipitation ?? 0);
    scene.fog = new THREE.FogExp2(ls.fogColorHex, Math.min(0.0028, ls.fogDensity + precip.fogDensityBoost));

    // Wet runway concrete PBR response & elongated specular light reflections
    const wetVis = computeRunwayWetVisuals(
      weather.runwayCondition ?? 'dry',
      ls.groundLightIntensity,
      weather.precipitation ?? 0
    );
    const useWetMap = wetVis.puddleBlend > 0.08;
    const hadWetMap = runwayMat.roughnessMap === runwayWetRoughnessTex;
    if (useWetMap !== hadWetMap) {
      runwayMat.roughnessMap = useWetMap ? runwayWetRoughnessTex : null;
      runwayMat.needsUpdate = true;
    }
    // Scale color down as concrete darkens from water saturation
    runwayMat.color.setScalar(wetVis.colorScale);
    // When roughnessMap is active, Three.js multiplies roughness * map, so compensate for puddle sheen contrast
    runwayMat.roughness = useWetMap
      ? Math.max(0.18, 0.95 - wetVis.puddleBlend * 0.62)
      : wetVis.roughness;
    runwayMat.envMapIntensity = wetVis.envMapIntensity * (1 - ls.nightFactor * 0.35);

    const ovBase = 0x36 / 255;
    overrunMat.color.setRGB(
      ovBase * wetVis.overrunColorScale,
      (0x39 / 255) * wetVis.overrunColorScale,
      (0x3d / 255) * wetVis.overrunColorScale
    );
    overrunMat.roughness = wetVis.overrunRoughness;
    overrunMat.envMapIntensity = 0.16 + wetVis.puddleBlend * 0.68;

    wetStreaksInst.visible = wetVis.reflectionStreakOpacity > 0.02;
    wetStreakMat.opacity = Math.min(0.72, wetVis.reflectionStreakOpacity);

    // Update water & cloud tinting
    outerOceanMat.color.setHex(ls.oceanColorHex);
    canalMat.color.setHex(ls.canalColorHex);
    // Modulate regional terrain reflectivity & emissive night glow for realistic dark Florida nights
    regionalMat.emissiveIntensity = ls.nightMapIntensity * 1.48;
    regionalMat.envMapIntensity = 0.04 + (1 - ls.nightFactor * 0.8) * 0.18;
    const landDim = 1 - ls.nightFactor * 0.45;
    outerLandMat.color.setRGB(0.184 * landDim, 0.275 * landDim, 0.157 * landDim);
    outerOceanMat.envMapIntensity = 0.08 + (1 - ls.nightFactor * 0.72) * 0.24;
    canalMat.envMapIntensity = 0.08 + (1 - ls.nightFactor * 0.72) * 0.22;
    outerLandMat.envMapIntensity = 0.04 + (1 - ls.nightFactor * 0.78) * 0.08;

    cloudMat.color.setRGB(ls.cloudTint.r, ls.cloudTint.g, ls.cloudTint.b);
    cloudMat.opacity = ls.cloudOpacity;

    // Stars visibility
    starMat.opacity = ls.starVisibility;

    // Ground artificial lighting intensities
    currentGroundLightIntensity = ls.groundLightIntensity;
    const gl = ls.groundLightIntensity;
    rwyPoolMat.opacity = Math.max(0.0, Math.min(0.95, (gl - 0.1) * 0.94));
    haloMat.opacity = Math.max(0.08, Math.min(1.0, gl * 1.0));
    streetPoolMat.opacity = Math.max(0.0, Math.min(0.85, (gl - 0.16) * 0.72));
    streetHaloMat.opacity = Math.max(0.0, Math.min(1.0, (gl - 0.16) * 0.96));
    for (const fm of floodTowerHalos) {
      fm.opacity = Math.max(0.0, Math.min(1.0, (gl - 0.15) * 0.94));
    }

    // Real PBR point lights active during twilight / night (scaled for physical decay)
    const pFactor = Math.max(0, (gl - 0.2) / 0.8);
    thresholdLight.intensity = pFactor * 220;
    mddLight.intensity = pFactor * 280;
    vabLight.intensity = pFactor * 1200;

    // Keep runway lights vivid at night, slightly dimmer/cleaner in midday sun
    lightMat.color.setRGB(0.88 + gl * 0.12, 0.88 + gl * 0.12, 0.88 + gl * 0.12);
    ballBar.setLighting(gl, wetVis.reflectionStreakOpacity);

    return ls;
  };

  const updateAtmosphere: KscWorldHandle['updateAtmosphere'] = (time, cameraPos) => {
    const gl = currentGroundLightIntensity;
    // Keep starfield & sky dome centered horizontally around the camera so parallax never distorts
    starField.position.set(cameraPos.x, 0, cameraPos.z);
    sky.position.set(cameraPos.x, 0, cameraPos.z);

    // Sequenced ALS "Rabbit" strobe racing toward Runway 15 threshold (z = 1250 -> 80)
    const n = rabbitMats.length;
    if (n > 0) {
      const head = (time * 11.5) % (n + 4);
      const vis = Math.max(0, (gl - 0.25) / 0.75);
      for (let i = 0; i < n; i++) {
        const dist = head - i;
        const flash = dist >= 0 && dist < 1.35 ? Math.max(0, 1 - dist / 1.35) : 0;
        rabbitMats[i].opacity = vis * flash * 0.95;
      }
    }

    // Update architectural windows, floodlight aprons & synchronized red aviation beacons
    landmarks.setNightLighting(gl, time);
  };

  let lastPapiKey = '';
  const papiColor = new THREE.Color();
  const updatePapi: KscWorldHandle['updatePapi'] = (viewerX, viewerY, viewerZ) => {
    const state = computePapiState(viewerX, viewerY, viewerZ);
    const key = [
      state.code,
      state.beamVisibility.toFixed(2),
      ...state.whiteMix.map((w) => w.toFixed(2)),
    ].join('|');
    if (key !== lastPapiKey) {
      lastPapiKey = key;
      for (const ref of papiLightRefs) {
        const b = state.bulbRgb[ref.unitIdx];
        const g = state.glowRgb[ref.unitIdx];
        papiColor.setRGB(b.r, b.g, b.b, THREE.SRGBColorSpace);
        lightsInst.setColorAt(ref.instIdx, papiColor);
        papiColor.setRGB(g.r, g.g, g.b, THREE.SRGBColorSpace);
        rwyPoolInst.setColorAt(ref.instIdx, papiColor);
        wetStreaksInst.setColorAt(ref.instIdx, papiColor);
        halosInst.setColorAt(ref.instIdx * 2, papiColor);
        halosInst.setColorAt(ref.instIdx * 2 + 1, papiColor);
      }
      if (lightsInst.instanceColor) lightsInst.instanceColor.needsUpdate = true;
      if (rwyPoolInst.instanceColor) rwyPoolInst.instanceColor.needsUpdate = true;
      if (wetStreaksInst.instanceColor) wetStreaksInst.instanceColor.needsUpdate = true;
      if (halosInst.instanceColor) halosInst.instanceColor.needsUpdate = true;
    }
    return state.code;
  };

  const updateClouds: KscWorldHandle['updateClouds'] = (time, windX, windZ, cameraPos, cover) => {
    const activeCount = Math.round((cover / 100) * CLOUD_COUNT);
    cloudMesh.count = activeCount;
    for (let i = 0; i < activeCount; i++) {
      const cd = cloudData[i];
      const cx = cd.baseX + ((time * windX * 0.6) % 8000);
      const cz = cd.baseZ + ((time * windZ * 0.6) % 8000);
      dummy.position.set(cx, cd.baseY + Math.sin(time * 0.2 + cd.phase) * 18, cz);
      dummy.lookAt(cameraPos);
      dummy.scale.set(cd.scale * 1.45, cd.scale * 0.62, 1);
      dummy.updateMatrix();
      cloudMesh.setMatrixAt(i, dummy.matrix);
    }
    cloudMesh.instanceMatrix.needsUpdate = true;
  };

  const updateWater: KscWorldHandle['updateWater'] = (time) => {
    waterNormalTex.offset.set(time * 0.012, time * 0.008);
  };

  const updateBallBar: KscWorldHandle['updateBallBar'] = (viewerX, viewerY, viewerZ) => {
    return ballBar.update(viewerX, viewerY, viewerZ);
  };

  return {
    siteId: isRunway33 ? 'ksc33' : 'ksc15',
    group,
    towerCamPos,
    hacGroup,
    cloudMesh,
    cloudData,
    skyUniforms,
    getGroundLightIntensity: () => currentGroundLightIntensity,
    updateWeather,
    updateAtmosphere,
    updatePapi,
    updateBallBar,
    updateClouds,
    updateWater,
    dispose: () => {
      landmarks.dispose();
      ballBar.dispose();
      for (const d of disposables) d.dispose();
    },
  };
}
