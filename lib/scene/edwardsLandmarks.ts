import * as THREE from 'three';
import { type EdwardsVariant, getEdwardsLandmarks } from './edwardsLayout';

export interface EdwardsLandmarksHandle {
  group: THREE.Group;
  towerCamPos: THREE.Vector3;
  setNightLighting: (intensity: number, time: number) => void;
  dispose: () => void;
}

export function buildEdwardsLandmarks(
  variant: EdwardsVariant,
  _anisotropy: number
): EdwardsLandmarksHandle {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];
  const landmarks = getEdwardsLandmarks(variant);
  const beaconMats: THREE.MeshBasicMaterial[] = [];
  const windowMats: THREE.MeshBasicMaterial[] = [];

  const rotY = variant === 'edw17' ? 50 * (Math.PI / 180) : 0;

  // Shared PBR desert-aerospace materials
  const beigeMetalMat = new THREE.MeshStandardMaterial({
    color: 0xc9beaa,
    roughness: 0.72,
    metalness: 0.18,
    envMapIntensity: 0.35,
  });
  const whiteSteelMat = new THREE.MeshStandardMaterial({
    color: 0xe6e3dc,
    roughness: 0.62,
    metalness: 0.14,
    envMapIntensity: 0.38,
  });
  const darkSlateMat = new THREE.MeshStandardMaterial({
    color: 0x3a3f46,
    roughness: 0.68,
    metalness: 0.32,
  });
  const roofGrayMat = new THREE.MeshStandardMaterial({
    color: 0x8d8981,
    roughness: 0.85,
    metalness: 0.1,
  });
  const concreteMat = new THREE.MeshStandardMaterial({
    color: 0xb6ad9d,
    roughness: 0.88,
    metalness: 0.04,
  });
  const yellowTrussMat = new THREE.MeshStandardMaterial({
    color: 0xdca52a,
    roughness: 0.56,
    metalness: 0.38,
  });
  const nasaBlueMat = new THREE.MeshStandardMaterial({
    color: 0x1d4f8c,
    roughness: 0.58,
    metalness: 0.2,
  });
  const nasaRedMat = new THREE.MeshStandardMaterial({
    color: 0xb9382b,
    roughness: 0.62,
    metalness: 0.15,
  });
  const orangeMat = new THREE.MeshStandardMaterial({
    color: 0xd96b27,
    roughness: 0.65,
    metalness: 0.12,
  });
  const doorShadowMat = new THREE.MeshStandardMaterial({
    color: 0x202328,
    roughness: 0.78,
    metalness: 0.28,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x2a455d,
    roughness: 0.15,
    metalness: 0.65,
    envMapIntensity: 0.9,
  });

  disposables.push(
    beigeMetalMat,
    whiteSteelMat,
    darkSlateMat,
    roofGrayMat,
    concreteMat,
    yellowTrussMat,
    nasaBlueMat,
    nasaRedMat,
    orangeMat,
    doorShadowMat,
    glassMat
  );

  const makeWindowStripMat = (hex: number) => {
    const m = new THREE.MeshBasicMaterial({ color: hex });
    windowMats.push(m);
    disposables.push(m);
    return m;
  };
  const warmWinMat = makeWindowStripMat(0x524532);
  const coolWinMat = makeWindowStripMat(0x3a4d61);

  const addBeacon = (parent: THREE.Object3D, x: number, y: number, z: number) => {
    const g = new THREE.SphereGeometry(1.5, 6, 6);
    const m = new THREE.MeshBasicMaterial({ color: 0xff2820 });
    const mesh = new THREE.Mesh(g, m);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    beaconMats.push(m);
    disposables.push(g, m);
  };

  const makeSiteNode = (id: string) => {
    const lm = landmarks[id];
    const g = new THREE.Group();
    g.position.set(lm.x, 0, lm.z);
    g.rotation.y = rotY;
    group.add(g);
    return g;
  };

  // 1. Main Edwards ATC Control Tower (returns towerCamPos in world space)
  const atc = makeSiteNode('atcTower');
  const tBase = new THREE.Mesh(new THREE.BoxGeometry(16, 8, 16), concreteMat);
  tBase.position.y = 4;
  const tShaft = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 5.8, 36, 8), concreteMat);
  tShaft.position.y = 26;
  const tDeck = new THREE.Mesh(new THREE.CylinderGeometry(9.6, 5.6, 3.8, 8), whiteSteelMat);
  tDeck.position.y = 45;
  const tCab = new THREE.Mesh(new THREE.CylinderGeometry(8.8, 7.6, 5.6, 8), glassMat);
  tCab.position.y = 49.4;
  const tRoof = new THREE.Mesh(new THREE.CylinderGeometry(10.2, 9.8, 1.8, 8), darkSlateMat);
  tRoof.position.y = 53.0;
  const tMast = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.5, 11, 6), whiteSteelMat);
  tMast.position.y = 59.0;
  atc.add(tBase, tShaft, tDeck, tCab, tRoof, tMast);
  addBeacon(atc, 0, 65.2, 0);
  const towerCamPos = new THREE.Vector3(landmarks.atcTower.x, 51, landmarks.atcTower.z);
  disposables.push(
    tBase.geometry,
    tShaft.geometry,
    tDeck.geometry,
    tCab.geometry,
    tRoof.geometry,
    tMast.geometry
  );

  // 2. NASA Armstrong Flight Research Center (DFRC) — iconic white hangar complex + blue/red trim
  const nasa = makeSiteNode('nasaArmstrong');
  const mainHangar = new THREE.Mesh(new THREE.BoxGeometry(92, 24, 150), whiteSteelMat);
  mainHangar.position.set(0, 12, 0);
  const hangarRoof = new THREE.Mesh(new THREE.BoxGeometry(96, 2.5, 154), roofGrayMat);
  hangarRoof.position.set(0, 25.2, 0);
  const blueBand = new THREE.Mesh(new THREE.BoxGeometry(93.6, 2.8, 151.6), nasaBlueMat);
  blueBand.position.set(0, 20.5, 0);
  const redAccent = new THREE.Mesh(new THREE.BoxGeometry(93.8, 0.9, 151.8), nasaRedMat);
  redAccent.position.set(0, 18.6, 0);
  const bayDoor = new THREE.Mesh(new THREE.BoxGeometry(3.5, 18, 92), doorShadowMat);
  bayDoor.position.set(46.2, 9, 0);
  const opsWing = new THREE.Mesh(new THREE.BoxGeometry(58, 12, 110), concreteMat);
  opsWing.position.set(-72, 6, -10);
  const opsWin = new THREE.Mesh(new THREE.BoxGeometry(59, 2.2, 92), coolWinMat);
  opsWin.position.set(-72, 8.6, -10);
  // Roof HVAC boxes
  const hvacGeo = new THREE.BoxGeometry(8, 3.6, 12);
  for (const hz of [-42, -8, 28]) {
    const hvac = new THREE.Mesh(hvacGeo, darkSlateMat);
    hvac.position.set(-14, 28, hz);
    nasa.add(hvac);
  }
  nasa.add(mainHangar, hangarRoof, blueBand, redAccent, bayDoor, opsWing, opsWin);
  addBeacon(nasa, 42, 28, 70);
  addBeacon(nasa, -42, 28, -70);
  disposables.push(
    mainHangar.geometry,
    hangarRoof.geometry,
    blueBand.geometry,
    redAccent.geometry,
    bayDoor.geometry,
    opsWing.geometry,
    opsWin.geometry,
    hvacGeo
  );

  // 3. Edwards Mate-Demate Device (yellow steel gantry frame for Orbiter/747 mating)
  const mdd = makeSiteNode('mdd');
  const mddColGeo = new THREE.BoxGeometry(5.5, 42, 5.5);
  for (const cx of [-22, 22]) {
    for (const cz of [-28, 28]) {
      const col = new THREE.Mesh(mddColGeo, yellowTrussMat);
      col.position.set(cx, 21, cz);
      mdd.add(col);
    }
  }
  const mddCrossGeo = new THREE.BoxGeometry(52, 4.8, 6.2);
  const mddSideGeo = new THREE.BoxGeometry(5.2, 4.2, 62);
  for (const hy of [18, 30, 41]) {
    const b1 = new THREE.Mesh(mddCrossGeo, yellowTrussMat);
    b1.position.set(0, hy, -28);
    const b2 = new THREE.Mesh(mddCrossGeo, yellowTrussMat);
    b2.position.set(0, hy, 28);
    const s1 = new THREE.Mesh(mddSideGeo, yellowTrussMat);
    s1.position.set(-22, hy, 0);
    const s2 = new THREE.Mesh(mddSideGeo, yellowTrussMat);
    s2.position.set(22, hy, 0);
    mdd.add(b1, b2, s1, s2);
  }
  const mddTop = new THREE.Mesh(new THREE.BoxGeometry(56, 3.2, 16), yellowTrussMat);
  mddTop.position.set(0, 44.5, -24);
  mdd.add(mddTop);
  addBeacon(mdd, 22, 48, 28);
  addBeacon(mdd, -22, 48, -28);
  disposables.push(mddColGeo, mddCrossGeo, mddSideGeo, mddTop.geometry);

  // 4. NASA Checkered Orange/White Water Tower
  const wt = makeSiteNode('nasaWaterTower');
  const wtLegGeo = new THREE.CylinderGeometry(0.85, 1.15, 28, 6);
  for (let k = 0; k < 4; k++) {
    const a = (k * Math.PI) / 2 + Math.PI / 4;
    const leg = new THREE.Mesh(wtLegGeo, whiteSteelMat);
    leg.position.set(Math.cos(a) * 5.2, 14, Math.sin(a) * 5.2);
    wt.add(leg);
  }
  const wtTankBot = new THREE.Mesh(new THREE.CylinderGeometry(8.6, 7.6, 6, 12), orangeMat);
  wtTankBot.position.y = 30.5;
  const wtTankTop = new THREE.Mesh(new THREE.CylinderGeometry(7.2, 8.6, 6.2, 12), whiteSteelMat);
  wtTankTop.position.y = 36.4;
  const wtCap = new THREE.Mesh(new THREE.SphereGeometry(7.2, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), orangeMat);
  wtCap.position.y = 39.4;
  wt.add(wtTankBot, wtTankTop, wtCap);
  addBeacon(wt, 0, 48.2, 0);
  disposables.push(wtLegGeo, wtTankBot.geometry, wtTankTop.geometry, wtCap.geometry);

  // 5. Flight Test Hangars 1600 & 1400 + Base Ops
  const buildHangar = (id: string, w: number, h: number, d: number, mat: THREE.Material) => {
    const g = makeSiteNode(id);
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    body.position.y = h / 2;
    const roof = new THREE.Mesh(new THREE.BoxGeometry(w + 4, 2.2, d + 4), roofGrayMat);
    roof.position.y = h + 1.1;
    const door = new THREE.Mesh(new THREE.BoxGeometry(2.6, h * 0.72, d * 0.76), doorShadowMat);
    door.position.set(w / 2 + 0.2, h * 0.36, 0);
    const win = new THREE.Mesh(new THREE.BoxGeometry(w * 0.85, 2.2, d + 0.6), warmWinMat);
    win.position.set(0, h * 0.78, 0);
    g.add(body, roof, door, win);
    disposables.push(body.geometry, roof.geometry, door.geometry, win.geometry);
    return g;
  };
  buildHangar('hangar1600', 84, 22, 118, beigeMetalMat);
  buildHangar('hangar1400', 72, 18, 96, beigeMetalMat);
  buildHangar('baseOps', 52, 13, 128, concreteMat);
  buildHangar('southBase', 96, 20, 120, beigeMetalMat);
  buildHangar('northBase', 88, 19, 108, concreteMat);

  // 6. Benefield Anechoic Hangar (massive dark RF-shielded box hangar)
  const baf = makeSiteNode('benefieldAnechoic');
  const bafBody = new THREE.Mesh(new THREE.BoxGeometry(118, 30, 124), darkSlateMat);
  bafBody.position.y = 15;
  const bafTrim = new THREE.Mesh(new THREE.BoxGeometry(121, 3.2, 127), beigeMetalMat);
  bafTrim.position.y = 28.8;
  baf.add(bafBody, bafTrim);
  addBeacon(baf, 56, 33, 58);
  disposables.push(bafBody.geometry, bafTrim.geometry);

  // 7. Fuel Farm (clustered cylindrical white storage tanks inside berm)
  const ff = makeSiteNode('fuelFarm');
  const bermGeo = new THREE.BoxGeometry(115, 2.4, 115);
  const berm = new THREE.Mesh(bermGeo, concreteMat);
  berm.position.y = 1.2;
  ff.add(berm);
  const tankGeo = new THREE.CylinderGeometry(11, 11, 11, 14);
  const tankPositions: Array<[number, number]> = [
    [-30, -28],
    [0, -28],
    [30, -28],
    [-30, 16],
    [0, 16],
    [30, 16],
  ];
  for (const [tx, tz] of tankPositions) {
    const tank = new THREE.Mesh(tankGeo, whiteSteelMat);
    tank.position.set(tx, 6.8, tz);
    ff.add(tank);
  }
  disposables.push(bermGeo, tankGeo);

  const setNightLighting = (intensity: number, time: number) => {
    const gl = Math.max(0, Math.min(1, intensity));
    const pulse = 0.35 + 0.65 * Math.pow(0.5 + 0.5 * Math.sin(time * 3.1), 3);
    for (const bm of beaconMats) {
      bm.color.setRGB(1.0, 0.14 * (0.5 + 0.5 * gl), 0.12).multiplyScalar(0.55 + gl * pulse * 1.15);
    }
    const winBright = 0.25 + gl * 0.9;
    windowMats[0].color.setRGB(0.95 * winBright, 0.74 * winBright, 0.42 * winBright);
    windowMats[1].color.setRGB(0.52 * winBright, 0.78 * winBright, 1.0 * winBright);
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
