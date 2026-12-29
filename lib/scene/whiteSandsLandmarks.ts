import * as THREE from 'three';
import { WSSH_LANDMARKS } from './whiteSandsLayout';

export interface WhiteSandsLandmarksHandle {
  group: THREE.Group;
  towerCamPos: THREE.Vector3;
  setNightLighting: (intensity: number, time: number) => void;
  dispose: () => void;
}

export function buildWhiteSandsLandmarks(_anisotropy: number): WhiteSandsLandmarksHandle {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];
  const beaconMats: THREE.MeshBasicMaterial[] = [];
  const windowMats: THREE.MeshBasicMaterial[] = [];

  const whiteMat = new THREE.MeshStandardMaterial({
    color: 0xe9e6df,
    roughness: 0.68,
    metalness: 0.1,
    envMapIntensity: 0.35,
  });
  const sandstoneMat = new THREE.MeshStandardMaterial({
    color: 0xc8baa4,
    roughness: 0.85,
    metalness: 0.04,
  });
  const darkMetalMat = new THREE.MeshStandardMaterial({
    color: 0x3b4048,
    roughness: 0.62,
    metalness: 0.45,
  });
  const orangeMat = new THREE.MeshStandardMaterial({
    color: 0xd95f18,
    roughness: 0.65,
    metalness: 0.12,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x26445f,
    roughness: 0.14,
    metalness: 0.72,
    envMapIntensity: 0.9,
  });
  const winMat = new THREE.MeshBasicMaterial({ color: 0x3c5268 });
  windowMats.push(winMat);
  disposables.push(whiteMat, sandstoneMat, darkMetalMat, orangeMat, glassMat, winMat);

  const addBeacon = (parent: THREE.Object3D, x: number, y: number, z: number) => {
    const g = new THREE.SphereGeometry(1.4, 6, 6);
    const m = new THREE.MeshBasicMaterial({ color: 0xff2820 });
    const mesh = new THREE.Mesh(g, m);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    beaconMats.push(m);
    disposables.push(g, m);
  };

  const makeNode = (id: string) => {
    const lm = WSSH_LANDMARKS[id];
    const g = new THREE.Group();
    g.position.set(lm.x, 0, lm.z);
    group.add(g);
    return g;
  };

  // 1. White Sands Space Harbor Range Control Tower
  const tower = makeNode('controlTower');
  const tBase = new THREE.Mesh(new THREE.BoxGeometry(14, 7, 14), sandstoneMat);
  tBase.position.y = 3.5;
  const tShaft = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 4.4, 30, 8), whiteMat);
  tShaft.position.y = 22;
  const tOrangeBand = new THREE.Mesh(new THREE.CylinderGeometry(4.0, 4.1, 3.4, 8), orangeMat);
  tOrangeBand.position.y = 30;
  const tCab = new THREE.Mesh(new THREE.CylinderGeometry(7.2, 6.2, 5.2, 8), glassMat);
  tCab.position.y = 39.2;
  const tRoof = new THREE.Mesh(new THREE.CylinderGeometry(8.2, 7.8, 1.5, 8), darkMetalMat);
  tRoof.position.y = 42.6;
  const tMast = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.45, 9, 6), whiteMat);
  tMast.position.y = 47.6;
  tower.add(tBase, tShaft, tOrangeBand, tCab, tRoof, tMast);
  addBeacon(tower, 0, 52.8, 0);
  const towerCamPos = new THREE.Vector3(WSSH_LANDMARKS.controlTower.x, 40.5, WSSH_LANDMARKS.controlTower.z);
  disposables.push(
    tBase.geometry,
    tShaft.geometry,
    tOrangeBand.geometry,
    tCab.geometry,
    tRoof.geometry,
    tMast.geometry
  );

  // 2. Range Ops Building & Portable Equipment Hangar
  const ops = makeNode('opsBuilding');
  const opsBody = new THREE.Mesh(new THREE.BoxGeometry(46, 10, 74), sandstoneMat);
  opsBody.position.y = 5;
  const opsWin = new THREE.Mesh(new THREE.BoxGeometry(46.8, 2.0, 62), winMat);
  opsWin.position.y = 6.8;
  const opsRoof = new THREE.Mesh(new THREE.BoxGeometry(48, 1.6, 76), whiteMat);
  opsRoof.position.y = 10.8;
  ops.add(opsBody, opsWin, opsRoof);
  disposables.push(opsBody.geometry, opsWin.geometry, opsRoof.geometry);

  const hangar = makeNode('hangar');
  const hBody = new THREE.Mesh(new THREE.BoxGeometry(62, 16, 72), whiteMat);
  hBody.position.y = 8;
  const hTrim = new THREE.Mesh(new THREE.BoxGeometry(63.2, 2.0, 73.2), orangeMat);
  hTrim.position.y = 14.5;
  const hDoor = new THREE.Mesh(new THREE.BoxGeometry(2.5, 12.2, 52), darkMetalMat);
  hDoor.position.set(-31.2, 6.1, 0);
  hangar.add(hBody, hTrim, hDoor);
  addBeacon(hangar, 28, 18.2, 32);
  disposables.push(hBody.geometry, hTrim.geometry, hDoor.geometry);

  // 3. Mobile Radar Tracking Dishes & Telemetry Trailers
  const buildRadarSite = (id: string, yawOffset: number) => {
    const g = makeNode(id);
    const pad = new THREE.Mesh(new THREE.BoxGeometry(58, 1.2, 58), sandstoneMat);
    pad.position.y = 0.6;
    const ped = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 4.6, 10, 8), darkMetalMat);
    ped.position.set(-6, 6, 0);
    const dishGroup = new THREE.Group();
    dishGroup.position.set(-6, 13.5, 0);
    dishGroup.rotation.y = yawOffset;
    dishGroup.rotation.x = -0.55;
    const dish = new THREE.Mesh(
      new THREE.SphereGeometry(9.5, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.42),
      whiteMat
    );
    dish.material.side = THREE.DoubleSide;
    dish.rotation.x = Math.PI;
    const feed = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.7, 8, 6), orangeMat);
    feed.position.y = 2.8;
    dishGroup.add(dish, feed);
    const trailer = new THREE.Mesh(new THREE.BoxGeometry(10, 5.2, 22), whiteMat);
    trailer.position.set(16, 3.8, 4);
    g.add(pad, ped, dishGroup, trailer);
    addBeacon(g, -6, 22, 0);
    disposables.push(pad.geometry, ped.geometry, dish.geometry, feed.geometry, trailer.geometry);
  };
  buildRadarSite('radarSiteA', -0.9);
  buildRadarSite('radarSiteB', 1.1);

  // 4. Propellant & Cryogenic Storage Bunkers
  const bunkers = makeNode('propellantBunkers');
  const bGeo = new THREE.CylinderGeometry(8.5, 8.5, 22, 12);
  bGeo.rotateZ(Math.PI / 2);
  for (const bz of [-26, 0, 26]) {
    const tank = new THREE.Mesh(bGeo, whiteMat);
    tank.position.set(0, 8.5, bz);
    bunkers.add(tank);
  }
  const berm = new THREE.Mesh(new THREE.BoxGeometry(46, 2.5, 88), sandstoneMat);
  berm.position.y = 1.25;
  bunkers.add(berm);
  disposables.push(bGeo, berm.geometry);

  // 5. Iconic White Sands Cinetheodolite Optical Tracking Domes
  const domeBaseGeo = new THREE.BoxGeometry(12, 8, 12);
  const domeCapGeo = new THREE.SphereGeometry(5.6, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2);
  disposables.push(domeBaseGeo, domeCapGeo);
  for (const id of ['cinetheodolite1', 'cinetheodolite2', 'cinetheodolite3']) {
    const g = makeNode(id);
    const base = new THREE.Mesh(domeBaseGeo, sandstoneMat);
    base.position.y = 4;
    const cap = new THREE.Mesh(domeCapGeo, whiteMat);
    cap.position.y = 8;
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(12.4, 1.4, 12.4), orangeMat);
    stripe.position.y = 6.8;
    g.add(base, cap, stripe);
    disposables.push(stripe.geometry);
  }

  const setNightLighting = (intensity: number, time: number) => {
    const gl = Math.max(0, Math.min(1, intensity));
    const pulse = 0.35 + 0.65 * Math.pow(0.5 + 0.5 * Math.sin(time * 3.1), 3);
    for (const bm of beaconMats) {
      bm.color.setRGB(1.0, 0.14 * (0.5 + 0.5 * gl), 0.12).multiplyScalar(0.55 + gl * pulse * 1.15);
    }
    const wb = 0.25 + gl * 0.92;
    windowMats[0].color.setRGB(0.56 * wb, 0.8 * wb, 1.0 * wb);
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
