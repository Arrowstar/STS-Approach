import * as THREE from 'three';
import {
  KSC_LANDMARKS,
  MAX_BREWER_CAUSEWAY_Z,
  NASA_CAUSEWAY_Z,
  getIndianRiverBanks,
} from './kscLayout';
import { createVabFacadeTexture } from './textures';
import { createLightHaloTexture, createLightPoolTexture, createWindowEmissiveTexture } from './nightTextures';

export interface KscLandmarksHandle {
  group: THREE.Group;
  towerCamPos: THREE.Vector3;
  setNightLighting: (intensity: number, time: number) => void;
  dispose: () => void;
}

/**
 * Builds composite, multi-part, bottom-center grounded KSC landmark architecture:
 * VAB (w/ American Flag + NASA meatball), LCC, OPF 1-3, LC-39A/B pads, SLF ATC Tower,
 * Mate-Demate Device gantry, Fire Station, Hangars, Water Towers, and Lagoon Bridges.
 */
export function buildKscLandmarks(anisotropy: number): KscLandmarksHandle {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  // Shared calibrated PBR materials (varied roughness & metalness for crisp sunlit contrast)
  const whiteCladdingMat = new THREE.MeshStandardMaterial({
    color: 0xe6e8eb,
    roughness: 0.68,
    metalness: 0.08,
  });
  const concreteMat = new THREE.MeshStandardMaterial({
    color: 0xc2c5c8,
    roughness: 0.85,
    metalness: 0.03,
  });
  const darkConcreteMat = new THREE.MeshStandardMaterial({
    color: 0x62666b,
    roughness: 0.92,
    metalness: 0.02,
  });
  const darkMetalMat = new THREE.MeshStandardMaterial({
    color: 0x262e39,
    roughness: 0.42,
    metalness: 0.72,
  });
  const steelTrussMat = new THREE.MeshStandardMaterial({
    color: 0x808892,
    roughness: 0.48,
    metalness: 0.58,
  });
  const yellowGantryMat = new THREE.MeshStandardMaterial({
    color: 0xd49b24,
    roughness: 0.52,
    metalness: 0.32,
  });
  const nasaOrangeMat = new THREE.MeshStandardMaterial({
    color: 0xcf4c24,
    roughness: 0.62,
    metalness: 0.12,
  });
  const fireRedMat = new THREE.MeshStandardMaterial({
    color: 0xa82a2a,
    roughness: 0.58,
    metalness: 0.1,
  });
  const lccWindowTex = createWindowEmissiveTexture(3, 14, 11);
  const opsWindowTex = createWindowEmissiveTexture(2, 16, 23);
  const lightPoolTex = createLightPoolTexture();
  const lightHaloTex = createLightHaloTexture();

  const towerGlassMat = new THREE.MeshStandardMaterial({
    color: 0x17364e,
    roughness: 0.12,
    metalness: 0.88,
    emissive: new THREE.Color(0x9be2cc),
    emissiveIntensity: 0.0,
  });
  const lccGlassMat = new THREE.MeshStandardMaterial({
    color: 0x17364e,
    roughness: 0.14,
    metalness: 0.85,
    emissive: new THREE.Color(0xffdfa6),
    emissiveMap: lccWindowTex,
    emissiveIntensity: 0.0,
  });
  const opsWindowStripMat = new THREE.MeshStandardMaterial({
    color: 0x182636,
    roughness: 0.25,
    metalness: 0.45,
    emissive: new THREE.Color(0xffd28c),
    emissiveMap: opsWindowTex,
    emissiveIntensity: 0.0,
  });
  const padDeckLightMat = new THREE.MeshBasicMaterial({
    color: 0xfff0cc,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const sphereWhiteMat = new THREE.MeshStandardMaterial({
    color: 0xf1f3f6,
    roughness: 0.38,
    metalness: 0.18,
  });
  const beaconRedMat = new THREE.MeshBasicMaterial({ color: 0xff3b3b });
  const beaconHaloMat = new THREE.SpriteMaterial({
    map: lightHaloTex,
    color: 0xff3b3b,
    transparent: true,
    opacity: 0.25,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const floodWarmMat = new THREE.MeshBasicMaterial({
    map: lightPoolTex,
    color: 0xffcf88,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -4,
  });
  const floodCoolMat = new THREE.MeshBasicMaterial({
    map: lightPoolTex,
    color: 0xc2ddff,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -4,
  });
  const floodFixtureMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });

  const vabFlagTex = createVabFacadeTexture(anisotropy, true);
  const vabDoorTex = createVabFacadeTexture(anisotropy, false);
  const vabFlagMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: vabFlagTex,
    emissive: new THREE.Color(0xdbe8f8),
    emissiveMap: vabFlagTex,
    emissiveIntensity: 0.0,
    roughness: 0.64,
    metalness: 0.1,
  });
  const vabDoorMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: vabDoorTex,
    emissive: new THREE.Color(0xd4e2f5),
    emissiveMap: vabDoorTex,
    emissiveIntensity: 0.0,
    roughness: 0.66,
    metalness: 0.12,
  });

  const poolGeo = new THREE.PlaneGeometry(1, 1);
  poolGeo.rotateX(-Math.PI / 2);
  const beaconSprites: THREE.Sprite[] = [];
  const addBeaconHalo = (parent: THREE.Object3D, x: number, y: number, z: number, scale: number) => {
    const sp = new THREE.Sprite(beaconHaloMat);
    sp.position.set(x, y, z);
    sp.scale.set(scale, scale, 1);
    parent.add(sp);
    beaconSprites.push(sp);
  };
  const addGroundWash = (
    parent: THREE.Object3D,
    x: number,
    z: number,
    w: number,
    d: number,
    cool = true,
    y = 0.22
  ) => {
    const wash = new THREE.Mesh(poolGeo, cool ? floodCoolMat : floodWarmMat);
    wash.position.set(x, y, z);
    wash.scale.set(w, 1, d);
    parent.add(wash);
  };

  disposables.push(
    whiteCladdingMat,
    concreteMat,
    darkConcreteMat,
    darkMetalMat,
    steelTrussMat,
    yellowGantryMat,
    nasaOrangeMat,
    fireRedMat,
    towerGlassMat,
    lccGlassMat,
    opsWindowStripMat,
    padDeckLightMat,
    sphereWhiteMat,
    beaconRedMat,
    beaconHaloMat,
    floodWarmMat,
    floodCoolMat,
    floodFixtureMat,
    lccWindowTex,
    opsWindowTex,
    lightPoolTex,
    lightHaloTex,
    poolGeo,
    vabFlagTex,
    vabDoorTex,
    vabFlagMat,
    vabDoorMat
  );

  // ------------------------------------------------------------------
  // 1. Vehicle Assembly Building (VAB) — Monumental KSC Focal Anchor
  // ------------------------------------------------------------------
  const vabPos = KSC_LANDMARKS.vab;
  const vabGroup = new THREE.Group();

  // Main High Bay (mapped with Flag + NASA meatball on West & North faces visible from Runway 15!)
  const vabGeo = new THREE.BoxGeometry(160, 160, 218);
  const vabMaterials = [
    vabDoorMat, // +X (east facing pads)
    vabFlagMat, // -X (west facing Runway 15!)
    concreteMat, // +Y roof
    concreteMat, // -Y
    vabFlagMat, // +Z (north facing final approach!)
    vabDoorMat, // -Z (south)
  ];
  const vabMain = new THREE.Mesh(vabGeo, vabMaterials);
  vabMain.position.y = 80;
  vabMain.castShadow = true;
  vabMain.receiveShadow = true;
  vabGroup.add(vabMain);

  // Stepped Low Bay & Transfer Aisle attached to south/west
  const lowBayGeo = new THREE.BoxGeometry(120, 66, 130);
  const lowBay = new THREE.Mesh(lowBayGeo, whiteCladdingMat);
  lowBay.position.set(-138, 33, -24);
  lowBay.castShadow = true;
  vabGroup.add(lowBay);

  const transferGeo = new THREE.BoxGeometry(36, 98, 92);
  const transferAisle = new THREE.Mesh(transferGeo, concreteMat);
  transferAisle.position.set(-92, 49, 10);
  vabGroup.add(transferAisle);

  // Roofline parapet, elevator penthouses & HVAC stacks
  const roofCapGeo = new THREE.BoxGeometry(166, 6, 224);
  const roofCap = new THREE.Mesh(roofCapGeo, darkMetalMat);
  roofCap.position.y = 162;
  vabGroup.add(roofCap);

  const hvacGeo = new THREE.BoxGeometry(28, 12, 36);
  for (const [hx, hz] of [
    [-42, -55], [40, -55], [-42, 55], [40, 55],
  ]) {
    const hvac = new THREE.Mesh(hvacGeo, concreteMat);
    hvac.position.set(hx, 169, hz);
    vabGroup.add(hvac);
  }

  // Tall corner lightning masts + red aviation beacons + glowing night halos
  const mastGeo = new THREE.CylinderGeometry(0.6, 1.2, 32, 6);
  const beaconGeo = new THREE.SphereGeometry(2.2, 6, 6);
  for (const [mx, mz] of [
    [-76, -104], [76, -104], [-76, 104], [76, 104],
  ]) {
    const mast = new THREE.Mesh(mastGeo, steelTrussMat);
    mast.position.set(mx, 179, mz);
    const beacon = new THREE.Mesh(beaconGeo, beaconRedMat);
    beacon.position.set(mx, 196, mz);
    vabGroup.add(mast, beacon);
    addBeaconHalo(vabGroup, mx, 196, mz, 28);
  }

  // VAB perimeter xenon ground floodlight aprons
  addGroundWash(vabGroup, -145, 0, 220, 320, true, 0.25);
  addGroundWash(vabGroup, 145, 0, 220, 320, true, 0.25);
  addGroundWash(vabGroup, 0, 165, 290, 210, true, 0.25);
  addGroundWash(vabGroup, 0, -165, 290, 210, true, 0.25);

  vabGroup.position.set(vabPos.x, 0, vabPos.z);
  group.add(vabGroup);
  disposables.push(vabGeo, lowBayGeo, transferGeo, roofCapGeo, hvacGeo, mastGeo, beaconGeo);

  // ------------------------------------------------------------------
  // 2. Launch Control Center (LCC) adjacent east/south of VAB
  // ------------------------------------------------------------------
  const lccPos = KSC_LANDMARKS.lcc;
  const lccGroup = new THREE.Group();
  const lccBaseGeo = new THREE.BoxGeometry(118, 14, 86);
  const lccBase = new THREE.Mesh(lccBaseGeo, concreteMat);
  lccBase.position.y = 7;
  const lccUpperGeo = new THREE.BoxGeometry(128, 22, 92);
  const lccUpper = new THREE.Mesh(lccUpperGeo, whiteCladdingMat);
  lccUpper.position.y = 25;
  // Iconic slanted firing-room tinted glass curtain wall facing pads (+X)
  const lccGlassGeo = new THREE.BoxGeometry(6, 15, 82);
  const lccGlass = new THREE.Mesh(lccGlassGeo, lccGlassMat);
  lccGlass.position.set(64, 25, 0);
  lccGlass.rotation.z = -0.18;
  const lccWinW = new THREE.Mesh(new THREE.BoxGeometry(3.2, 10, 74), opsWindowStripMat);
  lccWinW.position.set(-64.2, 24, 0);
  const lccRoofGeo = new THREE.BoxGeometry(134, 4, 98);
  const lccRoof = new THREE.Mesh(lccRoofGeo, darkMetalMat);
  lccRoof.position.y = 38;
  addGroundWash(lccGroup, 0, 0, 230, 190, false, 0.24);
  lccGroup.add(lccBase, lccUpper, lccGlass, lccWinW, lccRoof);
  lccGroup.position.set(lccPos.x, 0, lccPos.z);
  group.add(lccGroup);
  disposables.push(lccBaseGeo, lccUpperGeo, lccGlassGeo, lccWinW.geometry, lccRoofGeo);

  // ------------------------------------------------------------------
  // 3. Orbiter Processing Facilities (OPF-1, OPF-2, OPF-3)
  // ------------------------------------------------------------------
  const opfPos = KSC_LANDMARKS.opf;
  const opfGroup = new THREE.Group();
  const opfHallGeo = new THREE.BoxGeometry(72, 26, 98);
  const opfDoorGeo = new THREE.BoxGeometry(44, 18, 4);
  for (let i = 0; i < 3; i++) {
    const ox = (i - 1) * 92;
    const oz = i === 2 ? -24 : 0;
    const hall = new THREE.Mesh(opfHallGeo, whiteCladdingMat);
    hall.position.set(ox, 13, oz);
    const roofTrim = new THREE.Mesh(new THREE.BoxGeometry(74, 2.5, 100), darkMetalMat);
    roofTrim.position.set(ox, 27, oz);
    disposables.push(roofTrim.geometry);
    const door = new THREE.Mesh(opfDoorGeo, darkMetalMat);
    door.position.set(ox, 9, oz + 50);
    addGroundWash(opfGroup, ox, oz + 66, 95, 85, true, 0.24);
    opfGroup.add(hall, roofTrim, door);
  }
  opfGroup.position.set(opfPos.x, 0, opfPos.z);
  group.add(opfGroup);
  disposables.push(opfHallGeo, opfDoorGeo);

  // Helper: iconic elevated KSC Water Tower
  const buildWaterTower = (x: number, z: number, height: number, radius: number) => {
    const wt = new THREE.Group();
    const legGeo = new THREE.CylinderGeometry(0.9, 1.3, height * 0.72, 6);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const leg = new THREE.Mesh(legGeo, steelTrussMat);
      leg.position.set(Math.cos(a) * radius * 0.85, height * 0.36, Math.sin(a) * radius * 0.85);
      leg.rotation.z = Math.cos(a) * 0.08;
      leg.rotation.x = -Math.sin(a) * 0.08;
      wt.add(leg);
    }
    const tankGeo = new THREE.SphereGeometry(radius, 14, 10);
    const tank = new THREE.Mesh(tankGeo, sphereWhiteMat);
    tank.scale.set(1.0, 0.74, 1.0);
    tank.position.y = height * 0.76;
    const finialGeo = new THREE.CylinderGeometry(0.3, 0.6, 8, 6);
    const finial = new THREE.Mesh(finialGeo, steelTrussMat);
    finial.position.y = height * 0.76 + radius * 0.82 + 4;
    const bcn = new THREE.Mesh(beaconGeo, beaconRedMat);
    bcn.position.y = height * 0.76 + radius * 0.82 + 8.5;
    wt.add(tank, finial, bcn);
    addBeaconHalo(wt, 0, height * 0.76 + radius * 0.82 + 8.5, 0, 18);
    wt.position.set(x, 0, z);
    group.add(wt);
    disposables.push(legGeo, tankGeo, finialGeo);
  };

  buildWaterTower(KSC_LANDMARKS.kscWaterTower.x, KSC_LANDMARKS.kscWaterTower.z, 76, 18);
  buildWaterTower(KSC_LANDMARKS.slfWaterTower.x, KSC_LANDMARKS.slfWaterTower.z, 46, 10);

  // ------------------------------------------------------------------
  // 4. Launch Complexes 39A & 39B (Octagonal Pads + Truss Towers + LH2/LOX Spheres!)
  // ------------------------------------------------------------------
  const padMoundGeo = new THREE.CylinderGeometry(118, 162, 16, 8);
  const trenchGeo = new THREE.BoxGeometry(28, 17, 130);
  const fssGeo = new THREE.BoxGeometry(18, 86, 18);
  const fssDeckGeo = new THREE.BoxGeometry(26, 2.5, 26);
  const armGeo = new THREE.BoxGeometry(26, 4, 5);
  const rssGeo = new THREE.BoxGeometry(22, 68, 32);
  const lmTowerGeo = new THREE.CylinderGeometry(1.4, 3.2, 128, 6);
  const dewarGeo = new THREE.SphereGeometry(16, 12, 10);
  const padLightStripGeo = new THREE.BoxGeometry(22, 1.4, 22);
  disposables.push(padMoundGeo, trenchGeo, fssGeo, fssDeckGeo, armGeo, rssGeo, lmTowerGeo, dewarGeo, padLightStripGeo);

  const buildLaunchPad = (x: number, z: number) => {
    const pad = new THREE.Group();
    const mound = new THREE.Mesh(padMoundGeo, darkConcreteMat);
    mound.position.y = 8;
    const trench = new THREE.Mesh(trenchGeo, darkMetalMat);
    trench.position.y = 8.4;

    // Fixed Service Structure (FSS) steel tower + horizontal platforms + orange swing arm + work lights
    const fss = new THREE.Mesh(fssGeo, steelTrussMat);
    fss.position.set(-28, 59, 0);
    for (let h = 28; h <= 96; h += 17) {
      const deck = new THREE.Mesh(fssDeckGeo, darkMetalMat);
      deck.position.set(-28, h, 0);
      const deckGlow = new THREE.Mesh(padLightStripGeo, padDeckLightMat);
      deckGlow.position.set(-28, h - 1.4, 0);
      pad.add(deck, deckGlow);
    }
    const swingArm = new THREE.Mesh(armGeo, nasaOrangeMat);
    swingArm.position.set(-10, 68, 0);
    const rss = new THREE.Mesh(rssGeo, whiteCladdingMat);
    rss.position.set(-52, 50, -14);

    // 4 peripheral tall lightning protection towers (unmistakable KSC pad skyline)
    for (const [lx, lz] of [
      [-92, -92], [92, -92], [-92, 92], [92, 92],
    ]) {
      const lt = new THREE.Mesh(lmTowerGeo, steelTrussMat);
      lt.position.set(lx, 64, lz);
      const bcn = new THREE.Mesh(beaconGeo, beaconRedMat);
      bcn.position.set(lx, 129, lz);
      pad.add(lt, bcn);
      addBeaconHalo(pad, lx, 129, lz, 28);
    }

    // Iconic KSC launch pad xenon floodlight glow apron + top pad wash
    addGroundWash(pad, 0, 0, 420, 420, true, 0.25);
    addGroundWash(pad, -18, 0, 210, 210, true, 16.4);

    // Spherical white LH2 / LOX propellant dewars on diagonal pad corners
    const lox = new THREE.Mesh(dewarGeo, sphereWhiteMat);
    lox.position.set(132, 16, -110);
    const lh2 = new THREE.Mesh(dewarGeo, sphereWhiteMat);
    lh2.position.set(-132, 16, 110);

    pad.add(mound, trench, fss, swingArm, rss, lox, lh2);
    pad.position.set(x, 0, z);
    group.add(pad);
  };

  buildLaunchPad(KSC_LANDMARKS.lc39a.x, KSC_LANDMARKS.lc39a.z);
  buildLaunchPad(KSC_LANDMARKS.lc39b.x, KSC_LANDMARKS.lc39b.z);

  // ------------------------------------------------------------------
  // 5. Upgraded SLF Air Traffic Control Tower & Operations Campus
  // ------------------------------------------------------------------
  const twPos = KSC_LANDMARKS.slfTower;
  const towerGroup = new THREE.Group();
  const tBaseGeo = new THREE.BoxGeometry(24, 9, 28);
  const tBase = new THREE.Mesh(tBaseGeo, whiteCladdingMat);
  tBase.position.y = 4.5;
  const tShaftGeo = new THREE.CylinderGeometry(4.2, 5.8, 36, 8);
  const tShaft = new THREE.Mesh(tShaftGeo, concreteMat);
  tShaft.position.y = 26;
  const tCatwalkGeo = new THREE.CylinderGeometry(8.6, 6.2, 2.2, 8);
  const tCatwalk = new THREE.Mesh(tCatwalkGeo, concreteMat);
  tCatwalk.position.y = 42.5;
  const tCabGeo = new THREE.CylinderGeometry(7.8, 5.9, 6.2, 8);
  const tCab = new THREE.Mesh(tCabGeo, towerGlassMat);
  tCab.position.y = 46.5;
  const tRoofGeo = new THREE.CylinderGeometry(9.2, 8.6, 1.8, 8);
  const tRoof = new THREE.Mesh(tRoofGeo, whiteCladdingMat);
  tRoof.position.y = 50.4;
  const radomeGeo = new THREE.SphereGeometry(2.6, 10, 8);
  const radome = new THREE.Mesh(radomeGeo, sphereWhiteMat);
  radome.position.set(-2.5, 53, 0);
  const tMastGeo = new THREE.CylinderGeometry(0.3, 0.55, 13, 6);
  const tMast = new THREE.Mesh(tMastGeo, darkMetalMat);
  tMast.position.set(2.5, 57, 0);
  const tBeacon = new THREE.Mesh(new THREE.SphereGeometry(0.9, 6, 6), beaconRedMat);
  tBeacon.position.set(2.5, 64, 0);
  towerGroup.add(tBase, tShaft, tCatwalk, tCab, tRoof, radome, tMast, tBeacon);
  addBeaconHalo(towerGroup, 2.5, 64, 0, 14);
  addGroundWash(towerGroup, 0, 0, 110, 110, false, 0.24);
  towerGroup.position.set(twPos.x, 0, twPos.z);
  group.add(towerGroup);
  const towerCamPos = new THREE.Vector3(twPos.x + 14, 49, twPos.z);
  disposables.push(
    tBaseGeo,
    tShaftGeo,
    tCatwalkGeo,
    tCabGeo,
    tRoofGeo,
    radomeGeo,
    tMastGeo,
    tBeacon.geometry
  );

  // SLF Operations Building & Crash/Fire Station
  const opsPos = KSC_LANDMARKS.slfOps;
  const opsGroup = new THREE.Group();
  const opsHallGeo = new THREE.BoxGeometry(44, 12, 92);
  const opsHall = new THREE.Mesh(opsHallGeo, whiteCladdingMat);
  opsHall.position.y = 6;
  const opsTrimGeo = new THREE.BoxGeometry(46, 1.8, 94);
  const opsTrim = new THREE.Mesh(opsTrimGeo, darkMetalMat);
  opsTrim.position.y = 12.6;
  const opsWinGeo = new THREE.BoxGeometry(45, 3.6, 82);
  const opsWin = new THREE.Mesh(opsWinGeo, opsWindowStripMat);
  opsWin.position.y = 6.8;
  addGroundWash(opsGroup, 14, 0, 120, 165, false, 0.24);
  opsGroup.add(opsHall, opsTrim, opsWin);
  opsGroup.position.set(opsPos.x, 0, opsPos.z);
  group.add(opsGroup);
  disposables.push(opsHallGeo, opsTrimGeo, opsWinGeo);

  const firePos = KSC_LANDMARKS.fireStation;
  const fireGroup = new THREE.Group();
  const fireBodyGeo = new THREE.BoxGeometry(36, 9, 44);
  const fireBody = new THREE.Mesh(fireBodyGeo, concreteMat);
  fireBody.position.y = 4.5;
  const fireBandGeo = new THREE.BoxGeometry(37.5, 2.2, 45.5);
  const fireBand = new THREE.Mesh(fireBandGeo, fireRedMat);
  fireBand.position.y = 8.4;
  const fireBayGeo = new THREE.BoxGeometry(2.5, 4.5, 32);
  const fireBay = new THREE.Mesh(fireBayGeo, opsWindowStripMat);
  fireBay.position.set(17.5, 3.0, 0);
  addGroundWash(fireGroup, 18, 0, 88, 90, false, 0.24);
  fireGroup.add(fireBody, fireBand, fireBay);
  fireGroup.position.set(firePos.x, 0, firePos.z);
  group.add(fireGroup);
  disposables.push(fireBodyGeo, fireBandGeo, fireBayGeo);

  // ------------------------------------------------------------------
  // 6. Mate-Demate Device (MDD) Open-Truss Yellow Steel Gantry + SLF Hangar
  // ------------------------------------------------------------------
  const mddPos = KSC_LANDMARKS.mdd;
  const mddGroup = new THREE.Group();
  const mddLegGeo = new THREE.BoxGeometry(3.6, 36, 3.6);
  const mddBeamXGeo = new THREE.BoxGeometry(38, 2.2, 2.6);
  const mddBeamZGeo = new THREE.BoxGeometry(2.6, 2.2, 56);
  for (const [mx, mz] of [
    [-18, -26], [18, -26], [-18, 26], [18, 26],
  ]) {
    const leg = new THREE.Mesh(mddLegGeo, yellowGantryMat);
    leg.position.set(mx, 18, mz);
    mddGroup.add(leg);
  }
  // 3 horizontal maintenance platform levels
  for (const py of [12, 24, 35]) {
    const b1 = new THREE.Mesh(mddBeamXGeo, yellowGantryMat);
    b1.position.set(0, py, -26);
    const b2 = b1.clone();
    b2.position.z = 26;
    const s1 = new THREE.Mesh(mddBeamZGeo, steelTrussMat);
    s1.position.set(-18, py, 0);
    const s2 = s1.clone();
    s2.position.x = 18;
    mddGroup.add(b1, b2, s1, s2);
  }
  const mddCrownGeo = new THREE.BoxGeometry(42, 3.8, 12);
  const mddCrown = new THREE.Mesh(mddCrownGeo, darkMetalMat);
  mddCrown.position.set(0, 38, 0);
  mddGroup.add(mddCrown);
  // Bright xenon ramp floodlight apron beneath MDD
  addGroundWash(mddGroup, 0, 0, 175, 195, true, 0.25);
  const mddLampGeo = new THREE.BoxGeometry(2.5, 1.2, 2.5);
  for (const [lx, lz] of [
    [-18, -26], [18, -26], [-18, 26], [18, 26],
  ]) {
    const lamp = new THREE.Mesh(mddLampGeo, floodFixtureMat);
    lamp.position.set(lx, 36.6, lz);
    mddGroup.add(lamp);
  }
  mddGroup.position.set(mddPos.x, 0, mddPos.z);
  group.add(mddGroup);
  disposables.push(mddLegGeo, mddBeamXGeo, mddBeamZGeo, mddCrownGeo, mddLampGeo);

  // SLF Maintenance Hangar beside MDD
  const hangPos = KSC_LANDMARKS.slfHangar;
  const hangGroup = new THREE.Group();
  const hangGeo = new THREE.BoxGeometry(48, 18, 68);
  const hangBody = new THREE.Mesh(hangGeo, whiteCladdingMat);
  hangBody.position.y = 9;
  const hangDoorGeo = new THREE.BoxGeometry(4, 13, 38);
  const hangDoor = new THREE.Mesh(hangDoorGeo, darkMetalMat);
  hangDoor.position.set(24.5, 6.5, 0);
  addGroundWash(hangGroup, 42, 0, 110, 125, true, 0.24);
  hangGroup.add(hangBody, hangDoor);
  hangGroup.position.set(hangPos.x, 0, hangPos.z);
  group.add(hangGroup);
  disposables.push(hangGeo, hangDoorGeo);

  // ------------------------------------------------------------------
  // 7. Elevated Lagoon Bridge Spans on NASA Causeway & Max Brewer Causeway
  // ------------------------------------------------------------------
  const pierGeo = new THREE.CylinderGeometry(3.2, 4.2, 16, 6);
  const bridgeLampMat = new THREE.SpriteMaterial({
    map: lightHaloTex,
    color: 0xffc66d,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  disposables.push(bridgeLampMat);
  const addCausewayBridge = (zPos: number, spanWidth: number) => {
    const ir = getIndianRiverBanks(zPos);
    const midX = (ir.westBankX + ir.eastBankX) * 0.5;
    const bridge = new THREE.Group();

    const deckGeo = new THREE.BoxGeometry(spanWidth, 2.8, 28);
    const deck = new THREE.Mesh(deckGeo, concreteMat);
    deck.position.set(midX, 9.5, zPos);

    const railGeo = new THREE.BoxGeometry(spanWidth, 1.8, 1.4);
    const rN = new THREE.Mesh(railGeo, darkConcreteMat);
    rN.position.set(midX, 11.4, zPos + 13.4);
    const rS = rN.clone();
    rS.position.z = zPos - 13.4;

    const rampGeo = new THREE.BoxGeometry(190, 2.6, 26);
    const rW = new THREE.Mesh(rampGeo, concreteMat);
    rW.position.set(midX - spanWidth * 0.5 - 92, 4.8, zPos);
    rW.rotation.z = 0.05;
    const rE = new THREE.Mesh(rampGeo, concreteMat);
    rE.position.set(midX + spanWidth * 0.5 + 92, 4.8, zPos);
    rE.rotation.z = -0.05;

    bridge.add(deck, rN, rS, rW, rE);
    for (let px = -spanWidth * 0.45; px <= spanWidth * 0.45; px += 68) {
      const p1 = new THREE.Mesh(pierGeo, darkConcreteMat);
      p1.position.set(midX + px, 2, zPos - 8);
      const p2 = p1.clone();
      p2.position.z = zPos + 8;
      bridge.add(p1, p2);
      // Warm sodium bridge deck lamp halo
      const lamp = new THREE.Sprite(bridgeLampMat);
      lamp.position.set(midX + px, 16, zPos);
      lamp.scale.set(22, 22, 1);
      bridge.add(lamp);
    }
    group.add(bridge);
    disposables.push(deckGeo, railGeo, rampGeo);
  };

  addCausewayBridge(NASA_CAUSEWAY_Z, 520);
  addCausewayBridge(MAX_BREWER_CAUSEWAY_Z, 440);
  disposables.push(pierGeo);

  const setNightLighting: KscLandmarksHandle['setNightLighting'] = (intensity, time) => {
    const k = Math.max(0, Math.min(1, intensity));
    // Illuminated control tower cab & LCC firing room windows
    towerGlassMat.emissiveIntensity = k * 1.15;
    lccGlassMat.emissiveIntensity = k * 1.45;
    opsWindowStripMat.emissiveIntensity = k * 1.25;
    // Dramatic xenon ground-to-roof wash keeping VAB flag & NASA meatball visible at night
    vabFlagMat.emissiveIntensity = k * 0.28;
    vabDoorMat.emissiveIntensity = k * 0.16;
    // Ground floodlight pools & pad service tower deck illumination
    floodCoolMat.opacity = k * 0.48;
    floodWarmMat.opacity = k * 0.42;
    padDeckLightMat.opacity = k * 0.72;
    bridgeLampMat.opacity = k * 0.85;
    // Subtle synchronized aviation red beacon flash
    const pulse = 0.55 + 0.45 * Math.sin(time * 3.1);
    beaconHaloMat.opacity = (0.22 + k * 0.72) * pulse;
  };

  return {
    group,
    towerCamPos,
    setNightLighting,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}
