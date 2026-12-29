import * as THREE from 'three';
import {
  HAC_CENTER_X,
  HAC_CENTER_Z,
  HAC_ENTRY_ANGLE_RAD,
  HAC_RADIUS_M,
  OGS_AIMPOINT_Z,
  buildApproachPathPoints,
} from '../shuttlePhysics';
import { getLandingSite } from '../sites';
import type { TimeOfDayId, WeatherConfig } from '../types';
import { computePrecipitationState, computeRunwayWetVisuals } from '../weatherEffects';
import { buildBallBar } from './ballBarBuilder';
import type { BallBarStatus } from './ballBarLogic';
import {
  EDWARDS_MAP_CENTER_X,
  EDWARDS_MAP_CENTER_Z,
  EDWARDS_MAP_DEPTH,
  EDWARDS_MAP_WIDTH,
  type EdwardsVariant,
  getCompassRoseCenter,
  getConcreteRunwayTransformInEdw17,
  getEdwardsAuxiliaryRunways,
  getEdwardsSurfaceType,
  getEdwardsTerrainHeight,
  isInsideEdwardsRunwayClearZone,
  isInsideEdwardsStructureClearZone,
} from './edwardsLayout';
import { buildEdwardsLandmarks } from './edwardsLandmarks';
import {
  createCompassRoseTexture,
  createEdwardsConcreteRunwayTexture,
  createEdwardsRegionalTextures,
  createLakebedRunwayTexture,
} from './edwardsTextures';
import {
  type ComputedLightingState,
  computeLightingState,
  generateStarfield,
} from './lightingPresets';
import { createLightHaloTexture, createLightPoolTexture } from './nightTextures';
import {
  PAPI_BASE_X_M,
  PAPI_LIGHT_Y,
  PAPI_SPACING_X_M,
  PAPI_UNIT_COUNT,
  PAPI_Z,
  computePapiState,
} from './papiLogic';
import {
  createCloudTexture,
  createDistanceSignTexture,
  createRunwayWetRoughnessTexture,
  createWetReflectionStreakTexture,
} from './textures';
import type { SiteWorldHandle } from './worldTypes';

const CLOUD_COUNT = 92;
const JOSHUA_TREE_COUNT = 420;
const CREOSOTE_SCRUB_COUNT = 950;
const BOULDER_COUNT = 260;

export function buildEdwardsWorld(
  variant: EdwardsVariant,
  anisotropy: number,
  isSoftwareGl: boolean
): SiteWorldHandle {
  const site = getLandingSite(variant);
  const rwyLen = site.runwayLengthM;
  const rwyWidth = site.runwayWidthM;
  const rwyOverrun = site.overrunM;
  const isLakebed = variant === 'edw17';

  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  const lightHaloTex = createLightHaloTexture();
  const lightPoolTex = createLightPoolTexture();
  disposables.push(lightHaloTex, lightPoolTex);

  // 1. Mojave High-Desert Sky Dome
  const skyUniforms = {
    topColor: { value: new THREE.Color(0x1b4e9c) },
    midColor: { value: new THREE.Color(0x5c8fc9) },
    horizonColor: { value: new THREE.Color(0xd9cdb8) },
    horizonScatterColor: { value: new THREE.Color(0xf4dfbc) },
    horizonScatterStrength: { value: 0.2 },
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
        float midT = smoothstep(0.0, 0.28, h);
        float topT = smoothstep(0.18, 0.85, h);
        vec3 col = mix(horizonColor, midColor, midT);
        col = mix(col, topColor, topT);

        vec2 horizDir = vec2(dir.x, dir.z);
        float horizLen = max(length(horizDir), 0.0001);
        vec2 sunHoriz = vec2(sunDir.x, sunDir.z);
        float sunHorizLen = max(length(sunHoriz), 0.0001);
        float sunAzimuthAmt = pow(max(dot(horizDir / horizLen, sunHoriz / sunHorizLen), 0.0), 2.4);
        float bandHeight = smoothstep(0.0, 0.05, h) * pow(1.0 - h, 4.0);
        col += horizonScatterColor * bandHeight * (0.28 + 0.72 * sunAzimuthAmt) * horizonScatterStrength;

        // Faint Antelope Valley / Lancaster night glow low to the southwest (-X, -Z)
        float swDir = clamp((-dir.x * 0.7 - dir.z * 0.5), 0.0, 1.0);
        col += vec3(0.26, 0.16, 0.08) * smoothstep(0.0, 0.03, h) * pow(1.0 - h, 8.5) * swDir * nightFactor * (0.4 + 0.6 * cloudCover);

        if (sunDiscScale > 0.01) {
          float sunAmt = max(dot(dir, sunDir), 0.0);
          float discInner = 0.99982 - clamp(sunDiscScale, 0.6, 1.6) * 0.00011;
          float discOuter = discInner + 0.00009;
          float sunDisc = smoothstep(discInner, discOuter, sunAmt) * (1.0 - cloudCover * 0.88);
          float tightGlow = pow(sunAmt, 64.0) * sunGlowStrength * 1.15;
          float wideGlow = pow(sunAmt, 10.0) * sunGlowStrength * 0.36;
          col += sunColor * (wideGlow + tightGlow + sunDisc * 1.85);
        }
        if (moonIntensity > 0.01) {
          float moonAmt = max(dot(dir, moonDir), 0.0);
          float moonDisc = smoothstep(0.99968, 0.99978, moonAmt);
          float moonHalo = pow(moonAmt, 48.0) * 0.22 + pow(moonAmt, 10.0) * 0.07;
          col += vec3(0.76, 0.86, 1.0) * moonHalo * moonIntensity;
          col += vec3(0.94, 0.96, 1.0) * moonDisc * moonIntensity * 1.35;
        }
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const sky = new THREE.Mesh(skyGeo, skyMat);
  group.add(sky);
  disposables.push(skyGeo, skyMat);

  // Starfield (extra crisp in dry desert air)
  const starsData = generateStarfield(1650, 32000, 4219);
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
    size: 2.0,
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

  // 2. Infinite Horizon Mojave Desert Floor
  const outerDesertGeo = new THREE.PlaneGeometry(66000, 66000, 1, 1);
  outerDesertGeo.rotateX(-Math.PI / 2);
  const outerDesertMat = new THREE.MeshStandardMaterial({
    color: 0x866d4b,
    roughness: 0.96,
    metalness: 0.0,
    envMapIntensity: 0.14,
  });
  const outerDesert = new THREE.Mesh(outerDesertGeo, outerDesertMat);
  outerDesert.position.set(0, -4.5, 2000);
  group.add(outerDesert);
  disposables.push(outerDesertGeo, outerDesertMat);

  // 3. 3D Sculpted Regional Mojave Terrain & Surrounding Mountain Ranges (San Gabriel, Tehachapi, Kramer Hills)
  const { groundMap, roughnessMap, nightLightsMap } = createEdwardsRegionalTextures(
    variant,
    anisotropy
  );
  const segs = isSoftwareGl ? 68 : 96;
  const terrainGeo = new THREE.PlaneGeometry(EDWARDS_MAP_WIDTH, EDWARDS_MAP_DEPTH, segs, segs);
  terrainGeo.rotateX(-Math.PI / 2);
  const posAttr = terrainGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < posAttr.count; i++) {
    const wx = posAttr.getX(i) + EDWARDS_MAP_CENTER_X;
    const wz = posAttr.getZ(i) + EDWARDS_MAP_CENTER_Z;
    const h = getEdwardsTerrainHeight(wx, wz, variant);
    posAttr.setY(i, h - 0.25);
  }
  terrainGeo.computeVertexNormals();

  const terrainMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: groundMap,
    emissive: new THREE.Color(0xffffff),
    emissiveMap: nightLightsMap,
    emissiveIntensity: 0.0,
    roughness: 1.0,
    roughnessMap,
    metalness: 0.0,
    envMapIntensity: 0.16,
  });
  const regionalTerrain = new THREE.Mesh(terrainGeo, terrainMat);
  regionalTerrain.position.set(EDWARDS_MAP_CENTER_X, 0, EDWARDS_MAP_CENTER_Z);
  regionalTerrain.receiveShadow = true;
  group.add(regionalTerrain);
  disposables.push(groundMap, roughnessMap, nightLightsMap, terrainGeo, terrainMat);

  // 4. Giant Painted Compass Rose on Rogers Dry Lakebed (~1.25 km diameter)
  const roseCenter = getCompassRoseCenter(variant);
  const compassTex = createCompassRoseTexture(anisotropy);
  const compassGeo = new THREE.PlaneGeometry(1260, 1260);
  compassGeo.rotateX(-Math.PI / 2);
  const compassMat = new THREE.MeshBasicMaterial({
    map: compassTex,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const compassMesh = new THREE.Mesh(compassGeo, compassMat);
  compassMesh.position.set(roseCenter.x, 0.08, roseCenter.z);
  compassMesh.rotation.y = variant === 'edw17' ? 50 * (Math.PI / 180) : 0;
  group.add(compassMesh);
  disposables.push(compassTex, compassGeo, compassMat);

  // 5. Intersecting Rogers Dry Lakebed Runways
  const auxStrips = getEdwardsAuxiliaryRunways(variant);
  const auxStripMats: THREE.Material[] = [];
  for (const s of auxStrips) {
    const [nLbl, fLbl] = s.label.split('/');
    const tex = createLakebedRunwayTexture(anisotropy, nLbl, fLbl, true);
    const geo = new THREE.PlaneGeometry(s.widthM, s.lengthM);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      transparent: true,
      opacity: 0.9,
      roughness: 0.9,
      metalness: 0.0,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(s.cx, 0.07, s.cz);
    mesh.rotation.y = s.rotYRad;
    group.add(mesh);
    auxStripMats.push(mat);
    disposables.push(tex, geo, mat);
  }

  // When on Lakebed 17, render the concrete Runway 04/22 off the right wing for authentic visual reference!
  const concreteTex = createEdwardsConcreteRunwayTexture(anisotropy);
  disposables.push(concreteTex);
  if (isLakebed) {
    const cXf = getConcreteRunwayTransformInEdw17();
    const auxConcGeo = new THREE.PlaneGeometry(91.44, 4579);
    auxConcGeo.rotateX(-Math.PI / 2);
    const auxConcMat = new THREE.MeshStandardMaterial({
      map: concreteTex,
      roughness: 0.88,
      metalness: 0.02,
      envMapIntensity: 0.16,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    const auxConc = new THREE.Mesh(auxConcGeo, auxConcMat);
    auxConc.position.set(cXf.x, 0.12, cXf.z);
    auxConc.rotation.y = cXf.rotY;
    group.add(auxConc);
    disposables.push(auxConcGeo, auxConcMat);
  }

  // 6. Active Primary Runway (Concrete 22 OR Rogers Lakebed 17)
  const runwayWetRoughnessTex = createRunwayWetRoughnessTexture(anisotropy);
  const activeRunwayTex = isLakebed
    ? createLakebedRunwayTexture(anisotropy, '17', '35', false)
    : concreteTex;
  if (isLakebed) disposables.push(activeRunwayTex);

  const runwayGeo = new THREE.PlaneGeometry(rwyWidth, rwyLen);
  runwayGeo.rotateX(-Math.PI / 2);
  const runwayMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: activeRunwayTex,
    roughness: isLakebed ? 0.86 : 0.88,
    metalness: isLakebed ? 0.0 : 0.02,
    envMapIntensity: 0.18,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });
  const runway = new THREE.Mesh(runwayGeo, runwayMat);
  runway.position.set(0, 0.14, -rwyLen / 2);
  runway.receiveShadow = true;
  group.add(runway);
  disposables.push(runwayWetRoughnessTex, runwayGeo, runwayMat);

  // Overruns & Graded Lakebed Extensions
  const overrunMat = new THREE.MeshStandardMaterial({
    color: isLakebed ? 0xc2ab84 : 0x4b4741,
    roughness: 0.9,
    metalness: 0.0,
    envMapIntensity: 0.14,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  const overrunGeo = new THREE.PlaneGeometry(rwyWidth, rwyOverrun);
  overrunGeo.rotateX(-Math.PI / 2);
  const overrunNear = new THREE.Mesh(overrunGeo, overrunMat);
  overrunNear.position.set(0, 0.09, rwyOverrun / 2);
  const overrunFar = new THREE.Mesh(overrunGeo, overrunMat);
  overrunFar.position.set(0, 0.09, -rwyLen - rwyOverrun / 2);
  group.add(overrunNear, overrunFar);

  // Threshold chevron bars & OGS aimpoint markers
  const chevMat = new THREE.MeshBasicMaterial({ color: isLakebed ? 0x262421 : 0xeab308 });
  const chevGeo = new THREE.PlaneGeometry(42, 4);
  chevGeo.rotateX(-Math.PI / 2);
  for (let i = 0; i < 4; i++) {
    const cz = 55 + i * 78;
    const cL = new THREE.Mesh(chevGeo, chevMat);
    cL.position.set(-16, 0.18, cz);
    cL.rotation.y = 0.65;
    const cR = new THREE.Mesh(chevGeo, chevMat);
    cR.position.set(16, 0.18, cz);
    cR.rotation.y = -0.65;
    group.add(cL, cR);
  }
  const whiteMarkerMat = new THREE.MeshBasicMaterial({ color: 0xf1f5f9 });
  const aimPadGeo = new THREE.PlaneGeometry(60, 12);
  aimPadGeo.rotateX(-Math.PI / 2);
  const aimPad = new THREE.Mesh(aimPadGeo, whiteMarkerMat);
  aimPad.position.set(0, 0.19, OGS_AIMPOINT_Z);
  group.add(aimPad);
  disposables.push(overrunMat, overrunGeo, chevMat, chevGeo, whiteMarkerMat, aimPadGeo);

  // 7. Instanced Runway Lights + ALS Approach Poles + PAPI + Ball-Bar
  const lightPositions: Array<{ x: number; y: number; z: number; color: number; scale: number }> = [];
  const alsPoles: Array<{ x: number; z: number; h: number }> = [];

  for (let z = 0; z >= -rwyLen; z -= 140) {
    lightPositions.push({ x: -rwyWidth / 2 - 4, y: 1.0, z, color: 0xfff3d1, scale: 1.1 });
    lightPositions.push({ x: rwyWidth / 2 + 4, y: 1.0, z, color: 0xfff3d1, scale: 1.1 });
  }
  for (let z = -30; z >= -rwyLen + 30; z -= 200) {
    lightPositions.push({
      x: 0,
      y: 0.35,
      z,
      color: z < -rwyLen + 950 ? 0xff4444 : 0xeef6ff,
      scale: isLakebed ? 0.6 : 0.85,
    });
  }
  for (let x = -42; x <= 42; x += 10.5) {
    lightPositions.push({ x, y: 1.1, z: 4, color: 0x22ff77, scale: 1.3 });
    lightPositions.push({ x, y: 1.1, z: -rwyLen - 4, color: 0xff3b3b, scale: 1.3 });
  }
  for (let z = 80; z <= 1250; z += 90) {
    const poleH = 2.2 + (z / 1250) * 1.4;
    lightPositions.push({ x: 0, y: poleH, z, color: 0xfff8e6, scale: 1.3 });
    alsPoles.push({ x: 0, z, h: poleH });
    if (z % 270 === 80 || z === 350) {
      for (const ox of [-28, -14, 14, 28]) {
        lightPositions.push({ x: ox, y: poleH, z, color: 0xffffff, scale: 1.12 });
        alsPoles.push({ x: ox, z, h: poleH });
      }
    }
  }

  const papiLightRefs: Array<{ unitIdx: number; instIdx: number }> = [];
  const papiBoxGeo = new THREE.BoxGeometry(5, 1.8, 3);
  const papiBoxMat = new THREE.MeshStandardMaterial({ color: 0x272a2f, roughness: 0.72, metalness: 0.4 });
  const papiOffsetX = isLakebed ? PAPI_BASE_X_M + 15 : PAPI_BASE_X_M;
  for (let i = 0; i < PAPI_UNIT_COUNT; i++) {
    const col = i < 2 ? 0xfffaf0 : 0xff241f;
    for (const side of [-1, 1]) {
      const px = side * (papiOffsetX + i * PAPI_SPACING_X_M);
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
    const poolSize = lp.scale >= 1.9 ? 32 : lp.scale >= 1.25 ? 24 : 18;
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
    const onArea = lp.z <= 24 && lp.z >= -rwyLen - 24 && Math.abs(lp.x) <= rwyWidth / 2 + 18;
    const isPapi = lp.scale >= 1.9;
    if (onArea || isPapi) {
      dummy.position.set(lp.x, 0.22, lp.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(isPapi ? 10 : 5.5, 1, isPapi ? 130 : 95);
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

  const ballBar = buildBallBar(lightHaloTex, lightPoolTex, wetStreakTex);
  group.add(ballBar.group);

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
  const halosInst = new THREE.InstancedMesh(haloQuadGeo, haloMat, lightPositions.length * 2);
  lightPositions.forEach((lp, i) => {
    const hs = lp.scale * 11.5;
    colorObj.setHex(lp.color);
    dummy.position.set(lp.x, lp.y, lp.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(hs, hs, 1);
    dummy.updateMatrix();
    halosInst.setMatrixAt(i * 2, dummy.matrix);
    halosInst.setColorAt(i * 2, colorObj);
    dummy.rotation.set(0, Math.PI / 2, 0);
    dummy.updateMatrix();
    halosInst.setMatrixAt(i * 2 + 1, dummy.matrix);
    halosInst.setColorAt(i * 2 + 1, colorObj);
  });
  halosInst.instanceMatrix.needsUpdate = true;
  if (halosInst.instanceColor) halosInst.instanceColor.needsUpdate = true;
  halosInst.computeBoundingSphere();
  group.add(halosInst);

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
    rabbitMats.push(mat);
  }
  disposables.push(rwyPoolGeo, rwyPoolMat, haloQuadGeo, haloMat, rabbitMatBase, ...rabbitMats);

  // Distance-remaining signs along left side of active runway
  const totalDistK = Math.round((rwyLen * 3.28084) / 1000);
  const signPostGeo = new THREE.BoxGeometry(0.45, 3.2, 0.45);
  const signPostMat = new THREE.MeshStandardMaterial({ color: 0x374151, roughness: 0.7, metalness: 0.5 });
  const signBoardGeo = new THREE.BoxGeometry(11.5, 5.2, 0.65);
  disposables.push(signPostGeo, signPostMat, signBoardGeo);
  for (let d = 1; d < totalDistK; d++) {
    const remaining = totalDistK - d;
    if (remaining % 2 === 1 || remaining === totalDistK - 1 || remaining === 2) {
      const signZ = -(d / totalDistK) * rwyLen;
      const sx = -rwyWidth / 2 - 22;
      const sTex = createDistanceSignTexture(String(remaining), anisotropy);
      const sMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: sTex, roughness: 0.55, metalness: 0.1 });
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

  // Localized night PBR point lights
  const thresholdLight = new THREE.PointLight(0xfff0cc, 0, 520, 1.15);
  thresholdLight.position.set(0, 22, -60);
  group.add(thresholdLight);

  // 8. Detailed Multi-Part Edwards AFB Landmarks
  const landmarks = buildEdwardsLandmarks(variant, anisotropy);
  group.add(landmarks.group);
  const towerCamPos = landmarks.towerCamPos;

  // 9. Authentic Mojave Desert Vegetation & Boulders (strictly outside lakebeds & runways!)
  let seed = 881723;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  const sampleDesertSpot = (maxTries = 40): { x: number; z: number; h: number } | null => {
    for (let t = 0; t < maxTries; t++) {
      const x = -11500 + rand() * 23000;
      const z = -10800 + rand() * 23600;
      if (isInsideEdwardsRunwayClearZone(x, z, variant)) continue;
      if (isInsideEdwardsStructureClearZone(x, z, variant)) continue;
      const surf = getEdwardsSurfaceType(x, z, variant);
      if (surf === 'desert' || surf === 'alluvial') {
        const h = getEdwardsTerrainHeight(x, z, variant);
        if (h < 35) return { x, z, h };
      }
    }
    return null;
  };

  // Joshua Trees (tall gnarled yucca trunks + spiky rosette tuft)
  const jtTrunkGeo = new THREE.CylinderGeometry(0.65, 1.1, 11.5, 5);
  jtTrunkGeo.translate(0, 5.75, 0);
  const jtTrunkMat = new THREE.MeshStandardMaterial({ color: 0x6b5c48, roughness: 0.96, metalness: 0 });
  const jtCrownGeo = new THREE.DodecahedronGeometry(4.2, 0);
  jtCrownGeo.scale(1.15, 0.72, 1.15);
  jtCrownGeo.translate(0, 11.8, 0);
  const jtCrownMat = new THREE.MeshStandardMaterial({ color: 0x4e5932, roughness: 0.94, metalness: 0 });

  const jtTrunkInst = new THREE.InstancedMesh(jtTrunkGeo, jtTrunkMat, JOSHUA_TREE_COUNT);
  const jtCrownInst = new THREE.InstancedMesh(jtCrownGeo, jtCrownMat, JOSHUA_TREE_COUNT);
  let placedJt = 0;
  for (let i = 0; i < JOSHUA_TREE_COUNT; i++) {
    const spot = sampleDesertSpot(45);
    if (!spot) break;
    const sc = 0.75 + rand() * 0.95;
    dummy.position.set(spot.x, spot.h - 0.3, spot.z);
    dummy.rotation.set((rand() - 0.5) * 0.14, rand() * Math.PI * 2, (rand() - 0.5) * 0.14);
    dummy.scale.set(sc, sc * (0.85 + rand() * 0.45), sc);
    dummy.updateMatrix();
    jtTrunkInst.setMatrixAt(placedJt, dummy.matrix);
    jtCrownInst.setMatrixAt(placedJt, dummy.matrix);
    const shade = 0.8 + rand() * 0.38;
    colorObj.setRGB(0.32 * shade, 0.38 * shade, 0.2 * shade);
    jtCrownInst.setColorAt(placedJt, colorObj);
    placedJt++;
  }
  jtTrunkInst.count = placedJt;
  jtCrownInst.count = placedJt;
  jtTrunkInst.instanceMatrix.needsUpdate = true;
  jtCrownInst.instanceMatrix.needsUpdate = true;
  if (jtCrownInst.instanceColor) jtCrownInst.instanceColor.needsUpdate = true;
  jtTrunkInst.computeBoundingSphere();
  jtCrownInst.computeBoundingSphere();
  group.add(jtTrunkInst, jtCrownInst);

  // Creosote / Sage Scrub tufts across Antelope Valley floor
  const scrubGeo = new THREE.DodecahedronGeometry(6.8, 0);
  scrubGeo.scale(1.35, 0.38, 1.3);
  scrubGeo.translate(0, 1.8, 0);
  const scrubMat = new THREE.MeshStandardMaterial({ color: 0x5c5b3e, roughness: 0.97, metalness: 0 });
  const scrubInst = new THREE.InstancedMesh(scrubGeo, scrubMat, CREOSOTE_SCRUB_COUNT);
  let placedScrub = 0;
  for (let i = 0; i < CREOSOTE_SCRUB_COUNT; i++) {
    const spot = sampleDesertSpot(40);
    if (!spot) break;
    const sc = 0.7 + rand() * 1.4;
    dummy.position.set(spot.x, spot.h - 0.25, spot.z);
    dummy.rotation.set(0, rand() * Math.PI * 2, 0);
    dummy.scale.set(sc, sc * (0.65 + rand() * 0.45), sc);
    dummy.updateMatrix();
    scrubInst.setMatrixAt(placedScrub, dummy.matrix);
    const sh = 0.76 + rand() * 0.46;
    colorObj.setRGB(0.38 * sh, 0.37 * sh, 0.24 * sh);
    scrubInst.setColorAt(placedScrub, colorObj);
    placedScrub++;
  }
  scrubInst.count = placedScrub;
  scrubInst.instanceMatrix.needsUpdate = true;
  if (scrubInst.instanceColor) scrubInst.instanceColor.needsUpdate = true;
  scrubInst.computeBoundingSphere();
  group.add(scrubInst);

  // Mojave Sandstone Rock Outcrops near foothills
  const rockGeo = new THREE.DodecahedronGeometry(14, 0);
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x8f7254, roughness: 0.96, metalness: 0 });
  const rockInst = new THREE.InstancedMesh(rockGeo, rockMat, BOULDER_COUNT);
  let placedRocks = 0;
  for (let i = 0; i < BOULDER_COUNT; i++) {
    const spot = sampleDesertSpot(35);
    if (!spot || spot.h < 2) continue;
    const sc = 0.65 + rand() * 1.8;
    dummy.position.set(spot.x, spot.h - 1.5, spot.z);
    dummy.rotation.set(rand() * 0.5, rand() * Math.PI * 2, rand() * 0.5);
    dummy.scale.set(sc * 1.25, sc * 0.62, sc);
    dummy.updateMatrix();
    rockInst.setMatrixAt(placedRocks, dummy.matrix);
    const sh = 0.78 + rand() * 0.36;
    colorObj.setRGB(0.56 * sh, 0.44 * sh, 0.33 * sh);
    rockInst.setColorAt(placedRocks, colorObj);
    placedRocks++;
  }
  rockInst.count = placedRocks;
  rockInst.instanceMatrix.needsUpdate = true;
  if (rockInst.instanceColor) rockInst.instanceColor.needsUpdate = true;
  rockInst.computeBoundingSphere();
  group.add(rockInst);
  disposables.push(
    jtTrunkGeo,
    jtTrunkMat,
    jtCrownGeo,
    jtCrownMat,
    scrubGeo,
    scrubMat,
    rockGeo,
    rockMat
  );

  // 10. Heading Alignment Cylinder (HAC) & Approach Trajectory Guide
  const hacGroup = new THREE.Group();
  const pathPts = buildApproachPathPoints().map((p) => new THREE.Vector3(p.x, p.y, p.z));
  const pathGeo = new THREE.BufferGeometry().setFromPoints(pathPts);
  const pathMat = new THREE.LineBasicMaterial({ color: 0x3cff82, transparent: true, opacity: 0.42 });
  hacGroup.add(new THREE.Line(pathGeo, pathMat));
  disposables.push(pathGeo, pathMat);

  const cylRingMat = new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.24 });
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

  // 11. Dynamic Sparse High-Desert Cloud Layer
  const cloudTex = createCloudTexture();
  const cloudGeo = new THREE.PlaneGeometry(1, 1);
  const cloudMat = new THREE.MeshBasicMaterial({
    map: cloudTex,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
    color: 0xf6f4ee,
  });
  const cloudMesh = new THREE.InstancedMesh(cloudGeo, cloudMat, CLOUD_COUNT);
  cloudMesh.frustumCulled = false;
  const cloudData: SiteWorldHandle['cloudData'] = [];
  for (let i = 0; i < CLOUD_COUNT; i++) {
    const angle = rand() * Math.PI * 2;
    const dist = 1000 + rand() * 15500;
    cloudData.push({
      baseX: Math.cos(angle) * dist,
      baseY: 1100 + rand() * 1950,
      baseZ: 3000 + Math.sin(angle) * dist,
      scale: 780 + rand() * 1250,
      phase: rand() * Math.PI * 2,
    });
  }
  group.add(cloudMesh);
  disposables.push(cloudTex, cloudGeo, cloudMat);

  let currentGroundLightIntensity = 0.16;

  const updateWeather: SiteWorldHandle['updateWeather'] = (weather, scene, timeOfDay = 'day') => {
    const ls = computeLightingState(timeOfDay, weather.cloudCover, weather.visibilityNm, 'mojave');
    const cov = weather.cloudCover / 100;

    skyUniforms.topColor.value.setHex(ls.skyTopHex);
    skyUniforms.midColor.value.setHex(ls.skyMidHex);
    skyUniforms.horizonColor.value.setHex(ls.skyHorizonHex);
    skyUniforms.horizonScatterColor.value.setHex(ls.horizonScatterHex);
    skyUniforms.horizonScatterStrength.value = ls.horizonScatterStrength;
    skyUniforms.sunDir.value.set(ls.sunDir.x, ls.sunDir.y, ls.sunDir.z);
    skyUniforms.sunColor.value.setHex(ls.sunColorHex);
    skyUniforms.sunDiscScale.value = ls.sunDiscScale;
    skyUniforms.sunGlowStrength.value = ls.sunGlowStrength;
    skyUniforms.moonDir.value.set(ls.moonDir.x, ls.moonDir.y, ls.moonDir.z);
    skyUniforms.moonIntensity.value = ls.moonIntensity;
    skyUniforms.cloudCover.value = cov;
    skyUniforms.nightFactor.value = ls.nightFactor;

    scene.background = skyUniforms.horizonColor.value.clone();
    const precip = computePrecipitationState(weather.precipitation ?? 0);
    scene.fog = new THREE.FogExp2(ls.fogColorHex, Math.min(0.0028, ls.fogDensity + precip.fogDensityBoost));

    const wetVis = computeRunwayWetVisuals(
      weather.runwayCondition ?? 'dry',
      ls.groundLightIntensity,
      weather.precipitation ?? 0
    );
    const useWetMap = !isLakebed && wetVis.puddleBlend > 0.08;
    const hadWetMap = runwayMat.roughnessMap === runwayWetRoughnessTex;
    if (useWetMap !== hadWetMap) {
      runwayMat.roughnessMap = useWetMap ? runwayWetRoughnessTex : null;
      runwayMat.needsUpdate = true;
    }
    runwayMat.color.setScalar(wetVis.colorScale);
    runwayMat.roughness = isLakebed
      ? Math.max(0.28, 0.88 - wetVis.puddleBlend * 0.56)
      : useWetMap
        ? Math.max(0.18, 0.95 - wetVis.puddleBlend * 0.62)
        : wetVis.roughness;
    runwayMat.envMapIntensity = wetVis.envMapIntensity * (1 - ls.nightFactor * 0.35);

    wetStreaksInst.visible = wetVis.reflectionStreakOpacity > 0.02;
    wetStreakMat.opacity = Math.min(0.68, wetVis.reflectionStreakOpacity);

    const landDim = 1 - ls.nightFactor * 0.42;
    outerDesertMat.color.setRGB(0.52 * landDim, 0.43 * landDim, 0.3 * landDim);
    terrainMat.emissiveIntensity = ls.nightMapIntensity * 1.4;
    terrainMat.envMapIntensity = 0.04 + (1 - ls.nightFactor * 0.78) * 0.14;
    cloudMat.color.setRGB(ls.cloudTint.r, ls.cloudTint.g, ls.cloudTint.b);
    cloudMat.opacity = ls.cloudOpacity * 0.88;
    starMat.opacity = ls.starVisibility;

    currentGroundLightIntensity = ls.groundLightIntensity;
    const gl = ls.groundLightIntensity;
    rwyPoolMat.opacity = Math.max(0.0, Math.min(0.95, (gl - 0.1) * 0.94));
    haloMat.opacity = Math.max(0.08, Math.min(1.0, gl));
    const pFactor = Math.max(0, (gl - 0.2) / 0.8);
    thresholdLight.intensity = pFactor * 220;
    lightMat.color.setRGB(0.88 + gl * 0.12, 0.88 + gl * 0.12, 0.88 + gl * 0.12);
    ballBar.setLighting(gl, wetVis.reflectionStreakOpacity);
    return ls;
  };

  const updateAtmosphere: SiteWorldHandle['updateAtmosphere'] = (time, cameraPos) => {
    const gl = currentGroundLightIntensity;
    starField.position.set(cameraPos.x, 0, cameraPos.z);
    sky.position.set(cameraPos.x, 0, cameraPos.z);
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
    landmarks.setNightLighting(gl, time);
  };

  let lastPapiKey = '';
  const papiColor = new THREE.Color();
  const updatePapi: SiteWorldHandle['updatePapi'] = (viewerX, viewerY, viewerZ) => {
    const state = computePapiState(viewerX, viewerY, viewerZ);
    const key = [state.code, state.beamVisibility.toFixed(2), ...state.whiteMix.map((w) => w.toFixed(2))].join('|');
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

  const updateClouds: SiteWorldHandle['updateClouds'] = (time, windX, windZ, cameraPos, cover) => {
    const activeCount = Math.round((cover / 100) * CLOUD_COUNT);
    cloudMesh.count = activeCount;
    for (let i = 0; i < activeCount; i++) {
      const cd = cloudData[i];
      dummy.position.set(
        cd.baseX + ((time * windX * 0.6) % 8000),
        cd.baseY + Math.sin(time * 0.2 + cd.phase) * 18,
        cd.baseZ + ((time * windZ * 0.6) % 8000)
      );
      dummy.lookAt(cameraPos);
      dummy.scale.set(cd.scale * 1.45, cd.scale * 0.56, 1);
      dummy.updateMatrix();
      cloudMesh.setMatrixAt(i, dummy.matrix);
    }
    cloudMesh.instanceMatrix.needsUpdate = true;
  };

  return {
    siteId: variant,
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
    updateBallBar: (vx, vy, vz) => ballBar.update(vx, vy, vz),
    updateClouds,
    updateWater: () => {},
    dispose: () => {
      landmarks.dispose();
      ballBar.dispose();
      for (const d of disposables) d.dispose();
    },
  };
}
