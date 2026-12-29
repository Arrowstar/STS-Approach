import * as THREE from 'three';
import {
  SHUTTLE_GEAR_METRICS,
  WING_STATIONS_RIGHT,
  buildDoubleDeltaWingGeometry,
  buildLoftedFuselageGeometry,
  buildOmsPodGeometry,
  buildVerticalFinGeometry,
} from './shuttleGeometry';
import {
  createOrbiterFinTextures,
  createOrbiterFuselageTextures,
  createOrbiterOmsTexture,
  createOrbiterWingTextures,
} from './shuttleTextures';
import { createShuttleTileTexture } from './textures';
import { createLightHaloTexture } from './nightTextures';
import { buildDragChuteAssembly, type DragChuteHandle } from './chuteSystem';
import { evaluateGearPose, type GearPose } from './gearAnimation';

export interface ShuttleModelHandle {
  group: THREE.Group;
  speedbrakeLeft: THREE.Mesh;
  speedbrakeRight: THREE.Mesh;
  elevonLeft: THREE.Mesh;
  elevonRight: THREE.Mesh;
  noseGear: THREE.Group;
  mainGearLeft: THREE.Group;
  mainGearRight: THREE.Group;
  chuteGroup: THREE.Group;
  chuteHandle: DragChuteHandle;
  getLastGearPose: () => GearPose;
  updateArticulation: (params: {
    speedbrake: number;
    elevon: number;
    aileron: number;
    rudder: number;
    gearExtension: number;
    chuteState: number;
    time: number;
    groundSpeedKt?: number;
    crosswindRatio?: number;
    jettisonElapsed?: number;
  }) => void;
  setNightLighting: (intensity: number, gearExtension: number, time: number) => void;
  dispose: () => void;
}

/**
 * Builds a high-fidelity composite NASA Space Shuttle Orbiter (~37m long, 23.8m span).
 * Oriented facing -Z (nose toward -Z, tail toward +Z, wings along +/-X, dorsal fin +Y).
 * Landing gear tire bottoms rest flush at y = -GEAR_HEIGHT_M (-4.20m) when gearExtension = 1.
 */
export function buildShuttleOrbiter(anisotropy: number): ShuttleModelHandle {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  // Paired PBR livery textures (albedo sRGB + linear roughness & bump maps)
  const fuselageTex = createOrbiterFuselageTextures(anisotropy);
  const wingTex = createOrbiterWingTextures(anisotropy);
  const finTex = createOrbiterFinTextures(anisotropy);
  const omsTex = createOrbiterOmsTexture(anisotropy);
  const whiteTileFallback = createShuttleTileTexture(anisotropy, false);
  const blackTileTex = createShuttleTileTexture(anisotropy, true);
  disposables.push(
    fuselageTex.map,
    fuselageTex.roughnessMap,
    fuselageTex.bumpMap,
    wingTex.map,
    wingTex.roughnessMap,
    wingTex.bumpMap,
    finTex.map,
    finTex.roughnessMap,
    finTex.bumpMap,
    omsTex,
    whiteTileFallback,
    blackTileTex
  );

  // Calibrated PBR Materials (varied roughness >= 0.25 & metalness across adjacent materials!)
  const fuselageMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: fuselageTex.map,
    roughnessMap: fuselageTex.roughnessMap,
    roughness: 1.0,
    bumpMap: fuselageTex.bumpMap,
    bumpScale: 0.035,
    metalness: 0.06,
  });

  const wingMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: wingTex.map,
    roughnessMap: wingTex.roughnessMap,
    roughness: 1.0,
    bumpMap: wingTex.bumpMap,
    bumpScale: 0.03,
    metalness: 0.06,
  });

  const finMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: finTex.map,
    roughnessMap: finTex.roughnessMap,
    roughness: 1.0,
    bumpMap: finTex.bumpMap,
    bumpScale: 0.025,
    metalness: 0.06,
  });

  const omsMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: omsTex,
    roughness: 0.56,
    metalness: 0.08,
  });

  const whiteDoorMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: whiteTileFallback,
    roughness: 0.54,
    metalness: 0.08,
  });

  const blackTpsMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: blackTileTex,
    roughness: 0.84,
    metalness: 0.12,
  });

  const rccMat = new THREE.MeshStandardMaterial({
    color: 0x1a1d22,
    roughness: 0.62,
    metalness: 0.28,
  });

  const cockpitGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0a1728,
    roughness: 0.08,
    metalness: 0.88,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    emissive: new THREE.Color(0x52d6a0),
    emissiveIntensity: 0.0,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const metalNozzleMat = new THREE.MeshStandardMaterial({
    color: 0x5c6470,
    roughness: 0.30,
    metalness: 0.88,
  });

  const nozzleBandMat = new THREE.MeshStandardMaterial({
    color: 0x3b424d,
    roughness: 0.36,
    metalness: 0.82,
  });

  const strutWhiteMat = new THREE.MeshStandardMaterial({
    color: 0xd9dde2,
    roughness: 0.42,
    metalness: 0.22,
  });

  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xd8dee6,
    roughness: 0.14,
    metalness: 0.94,
  });

  const hubMat = new THREE.MeshStandardMaterial({
    color: 0x9aa3ae,
    roughness: 0.34,
    metalness: 0.82,
  });

  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x181a1e,
    roughness: 0.92,
    metalness: 0.04,
  });

  const gearDoorMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: blackTileTex,
    roughness: 0.84,
    metalness: 0.12,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const bayInteriorMat = new THREE.MeshBasicMaterial({ color: 0x0c0e12, side: THREE.DoubleSide });

  const orbiterHaloTex = createLightHaloTexture();
  const landingLightMat = new THREE.MeshBasicMaterial({ color: 0x1e242b });
  const navRedMat = new THREE.MeshBasicMaterial({ color: 0xff3b30 });
  const navGreenMat = new THREE.MeshBasicMaterial({ color: 0x22d95c });
  const navWhiteMat = new THREE.MeshBasicMaterial({ color: 0xf4f7fb });
  const navRedHaloMat = new THREE.SpriteMaterial({
    map: orbiterHaloTex,
    color: 0xff3b30,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const navGreenHaloMat = new THREE.SpriteMaterial({
    map: orbiterHaloTex,
    color: 0x22d95c,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const tailStrobeHaloMat = new THREE.SpriteMaterial({
    map: orbiterHaloTex,
    color: 0xf8fbff,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const landingHaloMat = new THREE.SpriteMaterial({
    map: orbiterHaloTex,
    color: 0xfff2c8,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  disposables.push(orbiterHaloTex, navRedHaloMat, navGreenHaloMat, tailStrobeHaloMat, landingHaloMat);

  disposables.push(
    fuselageMat,
    wingMat,
    finMat,
    omsMat,
    whiteDoorMat,
    blackTpsMat,
    rccMat,
    cockpitGlassMat,
    metalNozzleMat,
    nozzleBandMat,
    strutWhiteMat,
    chromeMat,
    hubMat,
    tireMat,
    gearDoorMat,
    bayInteriorMat,
    landingLightMat,
    navRedMat,
    navGreenMat,
    navWhiteMat
  );

  // =========================================================================
  // 1. CONTINUOUS LOFTED FUSELAGE (nose cap -> flight deck -> payload bay -> aft bulkhead)
  // =========================================================================
  const fuselageGeo = buildLoftedFuselageGeometry(36);
  const fuselageMesh = new THREE.Mesh(fuselageGeo, fuselageMat);
  fuselageMesh.castShadow = true;
  fuselageMesh.receiveShadow = true;
  group.add(fuselageMesh);
  disposables.push(fuselageGeo);

  // Glossy flush 6-pane forward flight-deck windshield array + 2 side windows
  // Positioned directly along the lofted brow slope (z = -10.45..-9.4, y = 2.02..2.65)
  const paneGeo = new THREE.PlaneGeometry(0.58, 0.50);
  const sidePaneGeo = new THREE.PlaneGeometry(0.76, 0.36);
  const overheadPaneGeo = new THREE.PlaneGeometry(0.54, 0.42);
  disposables.push(paneGeo, sidePaneGeo, overheadPaneGeo);

  const forwardWindowSpecs = [
    { x: -0.36, y: 2.32, z: -10.24, rx: -0.78, ry: -0.10, rz: 0.04 },
    { x:  0.36, y: 2.32, z: -10.24, rx: -0.78, ry:  0.10, rz: -0.04 },
    { x: -0.98, y: 2.22, z: -10.04, rx: -0.74, ry: -0.38, rz: 0.12 },
    { x:  0.98, y: 2.22, z: -10.04, rx: -0.74, ry:  0.38, rz: -0.12 },
    { x: -1.52, y: 2.08, z:  -9.72, rx: -0.66, ry: -0.72, rz: 0.18 },
    { x:  1.52, y: 2.08, z:  -9.72, rx: -0.66, ry:  0.72, rz: -0.18 },
  ];
  for (const w of forwardWindowSpecs) {
    const m = new THREE.Mesh(paneGeo, cockpitGlassMat);
    m.position.set(w.x, w.y, w.z);
    // PlaneGeometry faces +Z by default; tilt up (-X) then flip outward to face forward (-Z) & up (+Y)
    m.rotation.order = 'YXZ';
    m.rotation.y = Math.PI + w.ry;
    m.rotation.x = w.rx;
    m.rotation.z = w.rz;
    group.add(m);
  }

  // Two sleek side flight-deck windows facing +/-X
  const sideWinL = new THREE.Mesh(sidePaneGeo, cockpitGlassMat);
  sideWinL.position.set(-1.92, 2.02, -9.05);
  sideWinL.rotation.order = 'YXZ';
  sideWinL.rotation.y = -Math.PI * 0.5 + 0.18;
  sideWinL.rotation.x = -0.35;
  const sideWinR = new THREE.Mesh(sidePaneGeo, cockpitGlassMat);
  sideWinR.position.set(1.92, 2.02, -9.05);
  sideWinR.rotation.order = 'YXZ';
  sideWinR.rotation.y = Math.PI * 0.5 - 0.18;
  sideWinR.rotation.x = -0.35;
  group.add(sideWinL, sideWinR);

  // Two overhead rendezvous windows recessed on cockpit roof
  for (const side of [-1, 1]) {
    const ov = new THREE.Mesh(overheadPaneGeo, cockpitGlassMat);
    ov.position.set(side * 0.44, 2.86, -8.98);
    ov.rotation.x = -Math.PI * 0.5 + 0.12;
    group.add(ov);
  }

  // Subtle dorsal payload-bay spine fairing ridge running cleanly between cockpit bulkhead and tail root
  const spineGeo = new THREE.BoxGeometry(0.10, 0.05, 11.4);
  const spine = new THREE.Mesh(spineGeo, rccMat);
  spine.position.set(0, 2.665, 0.1);
  group.add(spine);
  disposables.push(spineGeo);

  // =========================================================================
  // 2. AIRFOILED DOUBLE-DELTA WINGS + SCULPTED RCC LEADING EDGES + SPLIT ELEVONS
  // =========================================================================
  const wingRGeo = buildDoubleDeltaWingGeometry(1, 14);
  const wingLGeo = buildDoubleDeltaWingGeometry(-1, 14);
  const wingR = new THREE.Mesh(wingRGeo, wingMat);
  const wingL = new THREE.Mesh(wingLGeo, wingMat);
  wingR.castShadow = true;
  wingR.receiveShadow = true;
  wingL.castShadow = true;
  wingL.receiveShadow = true;
  group.add(wingR, wingL);
  disposables.push(wingRGeo, wingLGeo);

  // Continuous sculpted rounded RCC leading-edge tubes tracing exact wing planform sweep
  for (const side of [-1, 1] as const) {
    const lePts = WING_STATIONS_RIGHT.map(
      (st) => new THREE.Vector3(st.x * side, st.yBottom + st.thickness * 0.18, st.leZ)
    );
    const leCurve = new THREE.CatmullRomCurve3(lePts, false, 'catmullrom', 0.25);
    const leTubeGeo = new THREE.TubeGeometry(leCurve, 28, 0.20, 8, false);
    const leTube = new THREE.Mesh(leTubeGeo, rccMat);
    group.add(leTube);
    disposables.push(leTubeGeo);
  }

  // Wingtip navigation lights (port red, starboard green) + additive glow halos
  const navGeo = new THREE.SphereGeometry(0.11, 8, 8);
  const navPort = new THREE.Mesh(navGeo, navRedMat);
  navPort.position.set(-11.96, -1.08, 9.25);
  const navStbd = new THREE.Mesh(navGeo, navGreenMat);
  navStbd.position.set(11.96, -1.08, 9.25);
  const navPortHalo = new THREE.Sprite(navRedHaloMat);
  navPortHalo.position.copy(navPort.position);
  navPortHalo.scale.set(2.4, 2.4, 1);
  const navStbdHalo = new THREE.Sprite(navGreenHaloMat);
  navStbdHalo.position.copy(navStbd.position);
  navStbdHalo.scale.set(2.4, 2.4, 1);
  group.add(navPort, navStbd, navPortHalo, navStbdHalo);
  disposables.push(navGeo);

  // Articulated wedge-profile Elevons hinged flush along wing trailing edge
  const elevonShape = new THREE.Shape();
  elevonShape.moveTo(0, 0.18);
  elevonShape.lineTo(1.75, 0.04);
  elevonShape.lineTo(1.75, -0.05);
  elevonShape.lineTo(0, -0.14);
  elevonShape.closePath();

  const elevonGeoR = new THREE.ExtrudeGeometry(elevonShape, {
    depth: 8.65,
    bevelEnabled: true,
    bevelThickness: 0.03,
    bevelSize: 0.02,
    bevelSegments: 1,
  });
  // Rotate so chord extends +Z aft and span extends +X along trailing edge
  elevonGeoR.rotateY(-Math.PI / 2);
  elevonGeoR.translate(4.325, 0, 0);

  const elevonR = new THREE.Mesh(elevonGeoR, blackTpsMat);
  elevonR.position.set(7.2, -1.48, 12.22);
  elevonR.rotation.y = 0.06; // matches slight trailing-edge sweep angle

  const elevonL = new THREE.Mesh(elevonGeoR, blackTpsMat);
  elevonL.position.set(-7.2, -1.48, 12.22);
  elevonL.rotation.y = -0.06;

  // Thin white upper elevon skin plates aligned flush with wing trailing-edge slope
  const elevonCapGeo = new THREE.BoxGeometry(8.56, 0.05, 1.56);
  elevonCapGeo.translate(0, 0.125, 0.80);
  const elevonCapR = new THREE.Mesh(elevonCapGeo, whiteDoorMat);
  elevonCapR.rotation.x = -0.07;
  const elevonCapL = new THREE.Mesh(elevonCapGeo, whiteDoorMat);
  elevonCapL.rotation.x = -0.07;
  elevonR.add(elevonCapR);
  elevonL.add(elevonCapL);

  group.add(elevonL, elevonR);
  disposables.push(elevonGeoR, elevonCapGeo);

  // =========================================================================
  // 3. SCULPTED OMS / RCS PODS + CANTED OMS ENGINES
  // =========================================================================
  const omsGeo = buildOmsPodGeometry(20);
  const omsL = new THREE.Mesh(omsGeo, omsMat);
  omsL.position.set(-2.22, 1.88, 10.75);
  omsL.rotation.y = 0.04;
  omsL.castShadow = true;
  const omsR = new THREE.Mesh(omsGeo, omsMat);
  omsR.position.set(2.22, 1.88, 10.75);
  omsR.rotation.y = -0.04;
  omsR.castShadow = true;
  group.add(omsL, omsR);
  disposables.push(omsGeo);

  // Twin OMS maneuvering engine bells extending aft from pods
  const omsBellPts = [
    new THREE.Vector2(0.18, 0),
    new THREE.Vector2(0.32, 0.35),
    new THREE.Vector2(0.48, 0.85),
    new THREE.Vector2(0.60, 1.32),
  ];
  const omsNozGeo = new THREE.LatheGeometry(omsBellPts, 16);
  omsNozGeo.rotateX(Math.PI / 2);
  const omsThroatGeo = new THREE.CircleGeometry(0.54, 14);
  for (const side of [-1, 1]) {
    const oNoz = new THREE.Mesh(omsNozGeo, metalNozzleMat);
    oNoz.position.set(side * 2.26, 1.94, 13.75);
    oNoz.rotation.y = side * 0.14;
    oNoz.rotation.x = -0.10;
    const oThroat = new THREE.Mesh(omsThroatGeo, bayInteriorMat);
    oThroat.position.set(0, 0, 1.28);
    oNoz.add(oThroat);
    group.add(oNoz);
  }
  disposables.push(omsNozGeo, omsThroatGeo);

  // =========================================================================
  // 4. CONTOURED AFT ENGINE COMPARTMENT, 3 SSME BELLS, BODY FLAP & DRAG CHUTE HOUSING
  // =========================================================================
  const aftShieldGeo = new THREE.CylinderGeometry(2.38, 2.52, 0.95, 24);
  aftShieldGeo.rotateX(Math.PI / 2);
  aftShieldGeo.scale(1.06, 0.82, 1.0);
  const aftShield = new THREE.Mesh(aftShieldGeo, blackTpsMat);
  aftShield.position.set(0, 0.15, 13.02);
  group.add(aftShield);
  disposables.push(aftShieldGeo);

  // Three detailed SSME main engine nozzles with circumferential stiffening hoops
  const ssmeBellPts = [
    new THREE.Vector2(0.28, 0.0),
    new THREE.Vector2(0.42, 0.42),
    new THREE.Vector2(0.68, 1.08),
    new THREE.Vector2(0.96, 1.85),
    new THREE.Vector2(1.16, 2.68),
  ];
  const ssmeGeo = new THREE.LatheGeometry(ssmeBellPts, 24);
  ssmeGeo.rotateX(Math.PI / 2); // wide bell mouth opens aft (+Z)

  const hoopGeo1 = new THREE.TorusGeometry(0.76, 0.045, 6, 24);
  const hoopGeo2 = new THREE.TorusGeometry(1.01, 0.045, 6, 24);
  const hoopGeo3 = new THREE.TorusGeometry(1.15, 0.055, 6, 24);
  const collarGeo = new THREE.CylinderGeometry(0.62, 0.72, 0.45, 16);
  collarGeo.rotateX(Math.PI / 2);
  const ssmeThroatGeo = new THREE.CircleGeometry(1.08, 20);
  const ssmeConfigs = [
    { x:  0.00, y:  1.15, z: 13.38, rx: -0.14, ry:  0.00 },
    { x: -1.24, y: -0.45, z: 13.28, rx:  0.04, ry: -0.09 },
    { x:  1.24, y: -0.45, z: 13.28, rx:  0.04, ry:  0.09 },
  ];
  for (const cfg of ssmeConfigs) {
    const engine = new THREE.Group();
    engine.position.set(cfg.x, cfg.y, cfg.z);
    engine.rotation.set(cfg.rx, cfg.ry, 0);

    const bell = new THREE.Mesh(ssmeGeo, metalNozzleMat);
    const collar = new THREE.Mesh(collarGeo, nozzleBandMat);
    collar.position.z = 0.12;
    const h1 = new THREE.Mesh(hoopGeo1, nozzleBandMat);
    h1.position.z = 1.28;
    const h2 = new THREE.Mesh(hoopGeo2, nozzleBandMat);
    h2.position.z = 2.02;
    const h3 = new THREE.Mesh(hoopGeo3, nozzleBandMat);
    h3.position.z = 2.58;
    const throat = new THREE.Mesh(ssmeThroatGeo, bayInteriorMat);
    throat.position.z = 2.60;

    engine.add(bell, collar, h1, h2, h3, throat);
    group.add(engine);
  }
  disposables.push(ssmeGeo, hoopGeo1, hoopGeo2, hoopGeo3, collarGeo, ssmeThroatGeo);

  // Sculpted beveled aft thermal body flap beneath SSMEs
  const flapShape = new THREE.Shape();
  flapShape.moveTo(-2.45, -1.6);
  flapShape.lineTo(2.45, -1.6);
  flapShape.lineTo(2.22, 1.55);
  flapShape.lineTo(-2.22, 1.55);
  flapShape.closePath();
  const flapGeo = new THREE.ExtrudeGeometry(flapShape, {
    depth: 0.28,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.06,
    bevelSegments: 2,
  });
  flapGeo.rotateX(Math.PI / 2);
  const bodyFlap = new THREE.Mesh(flapGeo, blackTpsMat);
  bodyFlap.position.set(0, -1.66, 14.25);
  group.add(bodyFlap);
  disposables.push(flapGeo);

  // Drag chute housing fairing cone at base of vertical tail above center SSME
  const chutePodGeo = new THREE.CylinderGeometry(0.42, 0.56, 1.85, 14);
  chutePodGeo.rotateX(Math.PI / 2);
  const chutePod = new THREE.Mesh(chutePodGeo, whiteDoorMat);
  chutePod.position.set(0, 2.52, 12.85);
  group.add(chutePod);
  disposables.push(chutePodGeo);

  // =========================================================================
  // 5. AIRFOILED VERTICAL STABILIZER + SWEPT SPLIT RUDDER / SPEEDBRAKE
  // =========================================================================
  const finGeo = buildVerticalFinGeometry(12);
  const finMesh = new THREE.Mesh(finGeo, finMat);
  finMesh.castShadow = true;
  finMesh.receiveShadow = true;
  group.add(finMesh);
  disposables.push(finGeo);

  // Tail navigation strobe beacon on fin tip
  const tailBeacon = new THREE.Mesh(navGeo, navWhiteMat);
  tailBeacon.position.set(0, 11.24, 14.2);
  const tailStrobeHalo = new THREE.Sprite(tailStrobeHaloMat);
  tailStrobeHalo.position.copy(tailBeacon.position);
  tailStrobeHalo.scale.set(3.2, 3.2, 1);
  group.add(tailBeacon, tailStrobeHalo);

  // Swept hinge axis pivot aligned with trailing edge:
  // Root TE (y=2.38, z=12.95) -> Tip TE (y=11.15, z=14.56) => tilt angle = atan2(1.61, 8.77) ≈ 0.1815 rad
  const hingePivot = new THREE.Group();
  hingePivot.position.set(0, 6.85, 13.78);
  hingePivot.rotation.x = Math.atan2(1.61, 8.77); // tilts +Y aft to match exact trailing edge sweep!
  group.add(hingePivot);

  const sbShape = new THREE.Shape();
  sbShape.moveTo(0, -4.35);
  sbShape.lineTo(1.72, -4.05);
  sbShape.lineTo(1.48, 4.30);
  sbShape.lineTo(0, 4.35);
  sbShape.closePath();

  const sbGeoL = new THREE.ExtrudeGeometry(sbShape, {
    depth: 0.16,
    bevelEnabled: true,
    bevelThickness: 0.03,
    bevelSize: 0.02,
    bevelSegments: 1,
  });
  sbGeoL.rotateY(-Math.PI / 2); // chord runs aft (+Z), thickness in X

  const sbLeft = new THREE.Mesh(sbGeoL, whiteDoorMat);
  sbLeft.position.set(-0.04, 0, 0);
  const sbRight = new THREE.Mesh(sbGeoL, whiteDoorMat);
  sbRight.position.set(0.20, 0, 0);

  // Dark thermal trailing-edge trim matching the exact swept speedbrake taper (1.72 bottom -> 1.48 top)
  const sbTrimGeo = new THREE.BoxGeometry(0.08, 8.35, 0.20);
  const sbTrimL = new THREE.Mesh(sbTrimGeo, rccMat);
  sbTrimL.position.set(-0.08, 0.12, 1.54);
  sbTrimL.rotation.x = -0.029;
  const sbTrimR = new THREE.Mesh(sbTrimGeo, rccMat);
  sbTrimR.position.set(-0.08, 0.12, 1.54);
  sbTrimR.rotation.x = -0.029;
  sbLeft.add(sbTrimL);
  sbRight.add(sbTrimR);

  hingePivot.add(sbLeft, sbRight);
  disposables.push(sbGeoL, sbTrimGeo);

  // =========================================================================
  // 6. GROUNDED TRICYCLE LANDING GEAR (tire bottoms flush at y = -4.20m!)
  // =========================================================================
  const buildTireGeometry = (outerR: number, width: number): THREE.LatheGeometry => {
    const hw = width * 0.5;
    const rimR = outerR * 0.48;
    const pts = [
      new THREE.Vector2(rimR, -hw * 0.85),
      new THREE.Vector2(outerR * 0.82, -hw),
      new THREE.Vector2(outerR, -hw * 0.72),
      new THREE.Vector2(outerR, hw * 0.72),
      new THREE.Vector2(outerR * 0.82, hw),
      new THREE.Vector2(rimR, hw * 0.85),
    ];
    const geo = new THREE.LatheGeometry(pts, 20);
    geo.rotateZ(Math.PI / 2); // axle along X
    return geo;
  };

  interface ArticulatedGear {
    leg: THREE.Group;
    doors: THREE.Group;
    well: THREE.Mesh;
    doorLeftPivot: THREE.Group;
    doorRightPivot: THREE.Group;
    lowerAssembly: THREE.Group;
    oleoTravelM: number;
    bracePivot: THREE.Group;
    linkUpperPivot: THREE.Group;
    linkLowerPivot: THREE.Group;
    linkUpperBaseY: number;
    linkLowerBaseY: number;
    isMain: boolean;
  }

  const buildDetailedGear = (isMain: boolean): ArticulatedGear => {
    const metrics = isMain ? SHUTTLE_GEAR_METRICS.main : SHUTTLE_GEAR_METRICS.nose;
    const leg = new THREE.Group();
    const totalLen = metrics.strutLength; // exact drop from pivot to axle center
    const upperLen = totalLen * 0.56;
    const lowerLen = totalLen * 0.44;
    const oleoTravelM = lowerLen * 0.58; // smooth telescoping compression stroke inside bay

    // Upper painted oleo cylinder housing (remains anchored at trunnion pivot)
    const upperGeo = new THREE.CylinderGeometry(isMain ? 0.18 : 0.14, isMain ? 0.16 : 0.12, upperLen, 12);
    const upper = new THREE.Mesh(upperGeo, strutWhiteMat);
    upper.position.y = -upperLen * 0.5;
    leg.add(upper);

    // Subtle upper trunnion yoke collar flange
    const collarGeo = new THREE.CylinderGeometry(isMain ? 0.24 : 0.18, isMain ? 0.24 : 0.18, 0.16, 12);
    collarGeo.rotateZ(Math.PI / 2);
    const trunnion = new THREE.Mesh(collarGeo, hubMat);
    trunnion.position.y = -0.06;
    leg.add(trunnion);

    // Lower telescoping chrome oleo shaft + axle + dual tires (slides cleanly up/down along -Y)
    const lowerAssembly = new THREE.Group();
    const lowerGeo = new THREE.CylinderGeometry(isMain ? 0.115 : 0.088, isMain ? 0.115 : 0.088, lowerLen + 0.34, 12);
    const lower = new THREE.Mesh(lowerGeo, chromeMat);
    lower.position.y = -upperLen - lowerLen * 0.5 + 0.14;
    lowerAssembly.add(lower);

    // Axle bar + torque collar ring
    const wheelOffsetX = metrics.wheelOffsetX;
    const axleGeo = new THREE.CylinderGeometry(0.085, 0.085, wheelOffsetX * 2 + 0.18, 10);
    axleGeo.rotateZ(Math.PI / 2);
    const axle = new THREE.Mesh(axleGeo, hubMat);
    axle.position.y = -totalLen;
    lowerAssembly.add(axle);

    // Sculpted dual tires + metallic wheel rims
    const tireWidth = metrics.tireWidth;
    const tGeo = buildTireGeometry(metrics.wheelRadius, tireWidth);
    const hubGeo = new THREE.CylinderGeometry(metrics.wheelRadius * 0.48, metrics.wheelRadius * 0.48, tireWidth * 0.88, 14);
    hubGeo.rotateZ(Math.PI / 2);

    for (const side of [-1, 1]) {
      const tire = new THREE.Mesh(tGeo, tireMat);
      tire.position.set(side * wheelOffsetX, -totalLen, 0);
      const hub = new THREE.Mesh(hubGeo, hubMat);
      hub.position.set(side * wheelOffsetX, -totalLen, 0);
      lowerAssembly.add(tire, hub);
    }
    leg.add(lowerAssembly);

    // Articulating scissor torque links connecting upper oleo collar <-> lower chrome sleeve
    const linkGeo = new THREE.BoxGeometry(0.09, 0.34, 0.06);
    const linkUpperBaseY = -upperLen + 0.08;
    const linkLowerBaseY = -upperLen - lowerLen * 0.48;
    const linkUpperPivot = new THREE.Group();
    linkUpperPivot.position.set(0, linkUpperBaseY, isMain ? 0.18 : 0.14);
    const linkUpperMesh = new THREE.Mesh(linkGeo, hubMat);
    linkUpperMesh.position.y = -0.15;
    linkUpperPivot.add(linkUpperMesh);
    const linkLowerPivot = new THREE.Group();
    linkLowerPivot.position.set(0, linkLowerBaseY, isMain ? 0.18 : 0.14);
    const linkLowerMesh = new THREE.Mesh(linkGeo, hubMat);
    linkLowerMesh.position.y = 0.15;
    linkLowerPivot.add(linkLowerMesh);
    leg.add(linkUpperPivot, linkLowerPivot);

    // Folding drag brace strut hinged at forward bay wall (unfolds straight as leg locks)
    const bracePivot = new THREE.Group();
    bracePivot.position.set(0, -0.08, isMain ? -0.96 : -0.82);
    const braceLen = Math.hypot(totalLen * 0.56, isMain ? 0.96 : 0.82);
    const braceGeo = new THREE.CylinderGeometry(0.055, 0.055, braceLen, 8);
    braceGeo.translate(0, -braceLen * 0.5, 0);
    const braceMesh = new THREE.Mesh(braceGeo, strutWhiteMat);
    bracePivot.add(braceMesh);
    leg.add(bracePivot);

    // Taxi / landing light mounted on nose gear collar (fades on smoothly after doors open)
    if (!isMain) {
      const lightGeo = new THREE.CylinderGeometry(0.11, 0.11, 0.08, 10);
      lightGeo.rotateX(Math.PI / 2);
      const light = new THREE.Mesh(lightGeo, landingLightMat);
      light.position.set(0, -upperLen * 0.72, -0.19);
      const lHalo = new THREE.Sprite(landingHaloMat);
      lHalo.position.set(0, -upperLen * 0.72, -0.36);
      lHalo.scale.set(3.4, 3.4, 1);
      leg.add(light, lHalo);
      disposables.push(lightGeo);
    }

    // Recessed wheel-well bay + outer-edge hinged bi-parting black TPS belly doors
    // Doors sit flush at belly level when stowed (angle = 0) and swing outward downward to ~93°!
    const doors = new THREE.Group();
    const bayW = isMain ? 1.66 : 1.06;
    const bayHalfW = bayW * 0.5;
    const bayLen = isMain ? 2.86 : 2.25;
    const bayCenterZ = isMain ? -1.04 : -0.82; // bay sits forward (-Z) of rear trunnion pivot!

    const wellGeo = new THREE.PlaneGeometry(bayW - 0.06, bayLen - 0.06);
    wellGeo.rotateX(Math.PI / 2);
    const well = new THREE.Mesh(wellGeo, bayInteriorMat);
    well.position.set(0, -0.02, bayCenterZ);
    well.visible = false;
    doors.add(well);

    const doorThickness = 0.06;
    const doorHalfGeo = new THREE.BoxGeometry(bayHalfW - 0.015, doorThickness, bayLen);
    // Shift geometry relative to outer hinge edge so rotation.z swings door cleanly like a real hinge!
    const leftDoorGeo = doorHalfGeo.clone();
    leftDoorGeo.translate(bayHalfW * 0.5 - 0.005, -doorThickness * 0.5, 0);
    const rightDoorGeo = doorHalfGeo.clone();
    rightDoorGeo.translate(-bayHalfW * 0.5 + 0.005, -doorThickness * 0.5, 0);

    const doorLeftPivot = new THREE.Group();
    doorLeftPivot.position.set(-bayHalfW, -0.03, bayCenterZ);
    doorLeftPivot.add(new THREE.Mesh(leftDoorGeo, gearDoorMat));

    const doorRightPivot = new THREE.Group();
    doorRightPivot.position.set(bayHalfW, -0.03, bayCenterZ);
    doorRightPivot.add(new THREE.Mesh(rightDoorGeo, gearDoorMat));

    doors.add(doorLeftPivot, doorRightPivot);

    disposables.push(
      upperGeo,
      collarGeo,
      lowerGeo,
      axleGeo,
      linkGeo,
      braceGeo,
      tGeo,
      hubGeo,
      wellGeo,
      doorHalfGeo,
      leftDoorGeo,
      rightDoorGeo
    );

    return {
      leg,
      doors,
      well,
      doorLeftPivot,
      doorRightPivot,
      lowerAssembly,
      oleoTravelM,
      bracePivot,
      linkUpperPivot,
      linkLowerPivot,
      linkUpperBaseY,
      linkLowerBaseY,
      isMain,
    };
  };

  const noseBuilt = buildDetailedGear(false);
  noseBuilt.leg.position.set(0, SHUTTLE_GEAR_METRICS.nose.pivotY, SHUTTLE_GEAR_METRICS.nose.pivotZ);
  noseBuilt.doors.position.set(0, -1.80, SHUTTLE_GEAR_METRICS.nose.pivotZ);

  const mainLBuilt = buildDetailedGear(true);
  mainLBuilt.leg.position.set(-SHUTTLE_GEAR_METRICS.main.pivotX, SHUTTLE_GEAR_METRICS.main.pivotY, SHUTTLE_GEAR_METRICS.main.pivotZ);
  mainLBuilt.doors.position.set(-SHUTTLE_GEAR_METRICS.main.pivotX, -1.78, SHUTTLE_GEAR_METRICS.main.pivotZ);

  const mainRBuilt = buildDetailedGear(true);
  mainRBuilt.leg.position.set(SHUTTLE_GEAR_METRICS.main.pivotX, SHUTTLE_GEAR_METRICS.main.pivotY, SHUTTLE_GEAR_METRICS.main.pivotZ);
  mainRBuilt.doors.position.set(SHUTTLE_GEAR_METRICS.main.pivotX, -1.78, SHUTTLE_GEAR_METRICS.main.pivotZ);

  const noseGear = noseBuilt.leg;
  const mainGearLeft = mainLBuilt.leg;
  const mainGearRight = mainRBuilt.leg;
  group.add(noseGear, noseBuilt.doors, mainGearLeft, mainLBuilt.doors, mainGearRight, mainRBuilt.doors);

  let lastGearPose: GearPose = evaluateGearPose({ gearExtension: 0, rudder: 0, time: 0 });
  const _lampOffColor = new THREE.Color(0x1e242b);
  const _lampOnColor = new THREE.Color(0xfff8e0);

  // =========================================================================
  // 7. DEPLOYABLE 40-FT RING-SAIL DRAG CHUTE (composite multi-stage assembly)
  // =========================================================================
  const chuteHandle = buildDragChuteAssembly(anisotropy);
  const chuteGroup = chuteHandle.group;
  group.add(chuteGroup);
  disposables.push(chuteHandle);

  // =========================================================================
  // 8. ARTICULATION UPDATE
  // =========================================================================
  const updateArticulation: ShuttleModelHandle['updateArticulation'] = ({
    speedbrake,
    elevon,
    aileron,
    rudder,
    gearExtension,
    chuteState,
    time,
    groundSpeedKt,
    crosswindRatio,
    jettisonElapsed,
  }) => {
    // Split rudder / speedbrake opens outward cleanly around exact swept trailing-edge axis
    const sbAngle = speedbrake * 0.72;
    const rudAngle = rudder * 0.25;
    sbLeft.rotation.y = -sbAngle + rudAngle;
    sbRight.rotation.y = sbAngle + rudAngle;

    // Elevons combine pitch + differential roll
    elevonL.rotation.x = (-elevon + aileron * 0.65) * 0.34;
    elevonR.rotation.x = (-elevon - aileron * 0.65) * 0.34;

    // Multi-stage sequential landing gear animation:
    //   1) bi-parting hinged belly doors swing cleanly open outward
    //   2) full-scale 1.0x nose & main struts swing forward-to-aft down (zero scale snapping)
    //   3) telescoping chrome oleo piston, torque scissor links & folding drag brace lock
    const gp = evaluateGearPose({ gearExtension, rudder, time });
    lastGearPose = gp;

    const applyGear = (built: ArticulatedGear, strutAngleRad: number, steerRad: number) => {
      // Doors remain visible when stowed as flush belly tile seams, swinging down past vertical when open
      built.doors.visible = true;
      built.well.visible = gp.wellVisible;
      built.doorLeftPivot.rotation.z = -gp.doorOpenRad;
      built.doorRightPivot.rotation.z = gp.doorOpenRad;

      built.leg.visible = gp.gearVisible;
      built.leg.rotation.x = strutAngleRad;
      built.leg.rotation.y = steerRad;
      built.leg.scale.setScalar(1.0);

      // Telescoping oleo shock-absorber compresses up into bay when stowed, extends down to exact flush -4.20m when locked
      const compressY = (1 - gp.oleoExtension) * built.oleoTravelM;
      built.lowerAssembly.position.y = compressY;

      // Torque scissor links open/flatten smoothly with oleo stroke
      built.linkLowerPivot.position.y = built.linkLowerBaseY + compressY * 0.85;
      built.linkUpperPivot.rotation.x = gp.scissorAngleRad;
      built.linkLowerPivot.rotation.x = -gp.scissorAngleRad;

      // Folding drag brace tracks forward-to-vertical as leg locks straight
      const lockedBraceAngle = built.isMain ? -0.76 : -0.72;
      built.bracePivot.rotation.x = lockedBraceAngle * gp.braceUnfold - (1 - gp.braceUnfold) * 1.48;
    };

    applyGear(noseBuilt, gp.noseStrutAngleRad, gp.noseSteerRad);
    applyGear(mainLBuilt, gp.mainStrutAngleRad, 0);
    applyGear(mainRBuilt, gp.mainStrutAngleRad, 0);
    landingLightMat.color.lerpColors(_lampOffColor, _lampOnColor, gp.landingLightFactor);

    // Multi-stage 3D ring-sail drag chute deployment, wake sway & jettison
    chuteHandle.update({
      chuteState,
      time,
      groundSpeedKt,
      crosswindRatio,
      jettisonElapsed,
    });
  };

  const setNightLighting: ShuttleModelHandle['setNightLighting'] = (intensity, gearExtension, time) => {
    const k = Math.max(0, Math.min(1, intensity));
    cockpitGlassMat.emissiveIntensity = k * 0.65;
    navRedHaloMat.opacity = k * 0.92;
    navGreenHaloMat.opacity = k * 0.92;
    const strobe = (time * 1.4) % 1 < 0.14 ? 1.0 : 0.18;
    tailStrobeHaloMat.opacity = k * strobe * 0.95;
    landingHaloMat.opacity = lastGearPose.landingLightFactor * (0.35 + k * 0.65);
  };

  return {
    group,
    speedbrakeLeft: sbLeft,
    speedbrakeRight: sbRight,
    elevonLeft: elevonL,
    elevonRight: elevonR,
    noseGear,
    mainGearLeft,
    mainGearRight,
    chuteGroup,
    chuteHandle,
    getLastGearPose: () => lastGearPose,
    updateArticulation,
    setNightLighting,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}
