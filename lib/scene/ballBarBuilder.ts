import * as THREE from 'three';
import {
  BALL_BAR_BALL_X,
  BALL_BAR_BALL_Y,
  BALL_BAR_BALL_Z,
  BALL_BAR_BAR_Y,
  BALL_BAR_BAR_Z,
  type BallBarStatus,
  computeBallBarState,
  getBallBarLampLayout,
} from './ballBarLogic';

export interface BallBarHandle {
  group: THREE.Group;
  setLighting: (groundLightIntensity: number, wetStreakOpacity: number) => void;
  update: (viewerX: number, viewerY: number, viewerZ: number) => BallBarStatus;
  dispose: () => void;
}

const _color = new THREE.Color();

/**
 * Builds KSC Runway 15's composite multi-part Shuttle Ball-Bar visual aid:
 * - Aft Red Horizontal Bar: 6 grounded orange-steel stanchion modules with concrete pads,
 *   diagonal cross-braces, dark anti-glare baffle hoods, and 24 emissive red lamps.
 * - Forward Elevated White Ball: tapered 4-leg aviation-orange/white lattice tower topped
 *   with a dark contrast target baffle shield and 3 high-intensity white lamps.
 * - Cohesive additive glow halos, ground illumination pools, and wet-runway reflection streaks.
 */
export function buildBallBar(
  lightHaloTex: THREE.Texture,
  lightPoolTex: THREE.Texture,
  wetStreakTex: THREE.Texture
): BallBarHandle {
  const group = new THREE.Group();
  group.name = 'ksc-ball-bar';
  const disposables: Array<{ dispose: () => void }> = [];
  const layout = getBallBarLampLayout();

  // Shared calibrated PBR materials (varied roughness & metalness for sunlit crispness)
  const concreteMat = new THREE.MeshStandardMaterial({
    color: 0xaab0b6,
    roughness: 0.92,
    metalness: 0.02,
  });
  const safetyOrangeMat = new THREE.MeshStandardMaterial({
    color: 0xd95f18,
    roughness: 0.56,
    metalness: 0.28,
  });
  const whiteSteelMat = new THREE.MeshStandardMaterial({
    color: 0xecf0f4,
    roughness: 0.52,
    metalness: 0.22,
  });
  const steelBraceMat = new THREE.MeshStandardMaterial({
    color: 0x737d87,
    roughness: 0.45,
    metalness: 0.62,
  });
  const baffleDarkMat = new THREE.MeshStandardMaterial({
    color: 0x171c22,
    roughness: 0.82,
    metalness: 0.22,
  });
  disposables.push(concreteMat, safetyOrangeMat, whiteSteelMat, steelBraceMat, baffleDarkMat);

  // ------------------------------------------------------------------
  // 1. Aft Red Horizontal Bar (6 stanchion modules × 4 red lamps = 24)
  // ------------------------------------------------------------------
  const barPadGeo = new THREE.BoxGeometry(5.8, 0.36, 2.8);
  const barLegGeo = new THREE.CylinderGeometry(0.18, 0.22, BALL_BAR_BAR_Y - 0.1, 6);
  const barBraceGeo = new THREE.BoxGeometry(4.2, 0.14, 0.14);
  const barHoodGeo = new THREE.BoxGeometry(5.8, 1.85, 1.5);
  const barVisorGeo = new THREE.BoxGeometry(6.0, 0.18, 1.25);
  disposables.push(barPadGeo, barLegGeo, barBraceGeo, barHoodGeo, barVisorGeo);

  for (let sIdx = 0; sIdx < layout.stanchionXs.length; sIdx++) {
    const sx = layout.stanchionXs[sIdx];
    const unit = new THREE.Group();
    unit.position.set(sx, 0, BALL_BAR_BAR_Z);

    const pad = new THREE.Mesh(barPadGeo, concreteMat);
    pad.position.y = 0.18;

    const legL = new THREE.Mesh(barLegGeo, safetyOrangeMat);
    legL.position.set(-1.9, (BALL_BAR_BAR_Y - 0.1) * 0.5 + 0.18, 0);
    const legR = new THREE.Mesh(barLegGeo, safetyOrangeMat);
    legR.position.set(1.9, (BALL_BAR_BAR_Y - 0.1) * 0.5 + 0.18, 0);

    const brace = new THREE.Mesh(barBraceGeo, steelBraceMat);
    brace.position.set(0, 1.05, -0.15);
    brace.rotation.z = 0.24;

    const hood = new THREE.Mesh(barHoodGeo, baffleDarkMat);
    hood.position.set(0, BALL_BAR_BAR_Y, -0.22);

    const topVisor = new THREE.Mesh(barVisorGeo, baffleDarkMat);
    topVisor.position.set(0, BALL_BAR_BAR_Y + 0.92, 0.05);

    const botVisor = new THREE.Mesh(barVisorGeo, baffleDarkMat);
    botVisor.position.set(0, BALL_BAR_BAR_Y - 0.92, 0.05);

    unit.add(pad, legL, legR, brace, hood, topVisor, botVisor);

    // High-visibility aviation-orange end markers on outer stanchions for daytime acquisition
    if (sIdx === 0 || sIdx === layout.stanchionXs.length - 1) {
      const markerGeo = new THREE.BoxGeometry(0.45, 2.2, 0.25);
      const marker = new THREE.Mesh(markerGeo, safetyOrangeMat);
      marker.position.set(sIdx === 0 ? -3.1 : 3.1, BALL_BAR_BAR_Y, 0.2);
      unit.add(marker);
      disposables.push(markerGeo);
    }

    group.add(unit);
  }

  // Shared 24 red bar lamp lenses (unlit optical emitter updated by beam visibility)
  const redLampGeo = new THREE.SphereGeometry(0.68, 8, 8);
  const redLampMat = new THREE.MeshBasicMaterial({ color: 0xff1f1a });
  const redLampsInst = new THREE.InstancedMesh(redLampGeo, redLampMat, layout.barLamps.length);
  const dummy = new THREE.Object3D();
  layout.barLamps.forEach((lp, i) => {
    dummy.position.set(lp.x, lp.y, lp.z + 0.65);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    redLampsInst.setMatrixAt(i, dummy.matrix);
  });
  redLampsInst.instanceMatrix.needsUpdate = true;
  redLampsInst.computeBoundingSphere();
  group.add(redLampsInst);
  disposables.push(redLampGeo, redLampMat);

  // ------------------------------------------------------------------
  // 2. Forward Elevated White Ball Gantry Tower (3 bright white lamps)
  // ------------------------------------------------------------------
  const ballTower = new THREE.Group();
  ballTower.position.set(BALL_BAR_BALL_X, 0, BALL_BAR_BALL_Z);

  const towerTopY = BALL_BAR_BALL_Y - 1.1; // ~5.18 m
  const towerPadGeo = new THREE.BoxGeometry(7.8, 0.48, 5.4);
  const towerPad = new THREE.Mesh(towerPadGeo, concreteMat);
  towerPad.position.y = 0.24;
  ballTower.add(towerPad);

  const legHeight = towerTopY - 0.2;
  const towerLegGeo = new THREE.CylinderGeometry(0.18, 0.28, legHeight, 6);
  for (const [lx, lz, rx, rz] of [
    [-2.4, -1.5, 0.08, -0.09],
    [2.4, -1.5, 0.08, 0.09],
    [-2.4, 1.5, -0.08, -0.09],
    [2.4, 1.5, -0.08, 0.09],
  ]) {
    const leg = new THREE.Mesh(towerLegGeo, safetyOrangeMat);
    leg.position.set(lx, legHeight * 0.5 + 0.25, lz);
    leg.rotation.set(rx, 0, rz);
    ballTower.add(leg);
  }

  // Alternating aviation orange / white horizontal collar frames + X-bracing
  const collarXGeo = new THREE.BoxGeometry(5.1, 0.26, 0.26);
  const collarZGeo = new THREE.BoxGeometry(0.26, 0.26, 3.2);
  const diagXGeo = new THREE.BoxGeometry(5.4, 0.14, 0.14);
  const tiers: Array<[number, THREE.Material]> = [
    [1.75, whiteSteelMat],
    [3.35, safetyOrangeMat],
    [4.95, whiteSteelMat],
  ];
  for (const [ty, mat] of tiers) {
    const tScale = 1 - (ty / towerTopY) * 0.14;
    const fFront = new THREE.Mesh(collarXGeo, mat);
    fFront.position.set(0, ty, 1.5 * tScale);
    fFront.scale.x = tScale;
    const fBack = new THREE.Mesh(collarXGeo, mat);
    fBack.position.set(0, ty, -1.5 * tScale);
    fBack.scale.x = tScale;
    const sLeft = new THREE.Mesh(collarZGeo, mat);
    sLeft.position.set(-2.4 * tScale, ty, 0);
    sLeft.scale.z = tScale;
    const sRight = new THREE.Mesh(collarZGeo, mat);
    sRight.position.set(2.4 * tScale, ty, 0);
    sRight.scale.z = tScale;
    ballTower.add(fFront, fBack, sLeft, sRight);
  }
  const xBraceA = new THREE.Mesh(diagXGeo, steelBraceMat);
  xBraceA.position.set(0, 2.55, 1.38);
  xBraceA.rotation.z = 0.31;
  const xBraceB = new THREE.Mesh(diagXGeo, steelBraceMat);
  xBraceB.position.set(0, 2.55, 1.38);
  xBraceB.rotation.z = -0.31;
  ballTower.add(xBraceA, xBraceB);

  // High-contrast dark target baffle shield & rounded side cheeks framing the white ball
  const ballShieldGeo = new THREE.BoxGeometry(8.8, 3.8, 1.4);
  const ballShield = new THREE.Mesh(ballShieldGeo, baffleDarkMat);
  ballShield.position.set(0, BALL_BAR_BALL_Y, -0.22);

  const ballRimGeo = new THREE.CylinderGeometry(1.9, 1.9, 1.4, 16);
  ballRimGeo.rotateX(Math.PI / 2);
  const ballRimL = new THREE.Mesh(ballRimGeo, baffleDarkMat);
  ballRimL.position.set(-4.4, BALL_BAR_BALL_Y, -0.22);
  const ballRimR = new THREE.Mesh(ballRimGeo, baffleDarkMat);
  ballRimR.position.set(4.4, BALL_BAR_BALL_Y, -0.22);

  const ballVisorGeo = new THREE.BoxGeometry(9.0, 0.22, 1.25);
  const ballTopVisor = new THREE.Mesh(ballVisorGeo, baffleDarkMat);
  ballTopVisor.position.set(0, BALL_BAR_BALL_Y + 1.88, 0.06);
  const ballBotVisor = new THREE.Mesh(ballVisorGeo, baffleDarkMat);
  ballBotVisor.position.set(0, BALL_BAR_BALL_Y - 1.88, 0.06);

  // Crisp subtle white/orange aviation trim bar along bottom of shield
  const trimGeo = new THREE.BoxGeometry(7.8, 0.34, 0.18);
  const trim = new THREE.Mesh(trimGeo, whiteSteelMat);
  trim.position.set(0, BALL_BAR_BALL_Y - 2.04, 0.56);

  ballTower.add(ballShield, ballRimL, ballRimR, ballTopVisor, ballBotVisor, trim);
  group.add(ballTower);
  disposables.push(
    towerPadGeo,
    towerLegGeo,
    collarXGeo,
    collarZGeo,
    diagXGeo,
    ballShieldGeo,
    ballRimGeo,
    ballVisorGeo,
    trimGeo
  );

  // 3 bright white high-intensity ball lamps
  const whiteLampGeo = new THREE.SphereGeometry(1.18, 10, 10);
  const whiteLampMat = new THREE.MeshBasicMaterial({ color: 0xfffdf2 });
  const whiteLampsInst = new THREE.InstancedMesh(whiteLampGeo, whiteLampMat, layout.ballLamps.length);
  layout.ballLamps.forEach((lp, i) => {
    dummy.position.set(lp.x, lp.y, lp.z + 0.65);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    whiteLampsInst.setMatrixAt(i, dummy.matrix);
  });
  whiteLampsInst.instanceMatrix.needsUpdate = true;
  whiteLampsInst.computeBoundingSphere();
  group.add(whiteLampsInst);
  disposables.push(whiteLampGeo, whiteLampMat);

  // ------------------------------------------------------------------
  // 3. Optical Additive Glow Halos, Ground Pools & Wet Reflection Streaks
  // ------------------------------------------------------------------
  const haloQuadGeo = new THREE.PlaneGeometry(1, 1);
  const redHaloMat = new THREE.MeshBasicMaterial({
    map: lightHaloTex,
    color: 0xff221c,
    transparent: true,
    opacity: 0.3,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const whiteHaloMat = new THREE.MeshBasicMaterial({
    map: lightHaloTex,
    color: 0xfffef5,
    transparent: true,
    opacity: 0.32,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  // One halo per stanchion (6 wide red horizontal bar glows) + one crisp central halo per ball lamp (3)
  const redHalosInst = new THREE.InstancedMesh(haloQuadGeo, redHaloMat, layout.stanchionXs.length * 2);
  layout.stanchionXs.forEach((sx, i) => {
    dummy.position.set(sx, BALL_BAR_BAR_Y, BALL_BAR_BAR_Z + 0.9);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(24.0, 12.5, 1);
    dummy.updateMatrix();
    redHalosInst.setMatrixAt(i * 2, dummy.matrix);

    dummy.rotation.set(0, Math.PI / 2, 0);
    dummy.scale.set(16.0, 11.0, 1);
    dummy.updateMatrix();
    redHalosInst.setMatrixAt(i * 2 + 1, dummy.matrix);
  });
  redHalosInst.instanceMatrix.needsUpdate = true;
  redHalosInst.computeBoundingSphere();

  const whiteHalosInst = new THREE.InstancedMesh(haloQuadGeo, whiteHaloMat, layout.ballLamps.length * 2);
  layout.ballLamps.forEach((lp, i) => {
    dummy.position.set(lp.x, lp.y, lp.z + 0.9);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(26.0, 26.0, 1);
    dummy.updateMatrix();
    whiteHalosInst.setMatrixAt(i * 2, dummy.matrix);

    dummy.rotation.set(0, Math.PI / 2, 0);
    dummy.scale.set(18.0, 18.0, 1);
    dummy.updateMatrix();
    whiteHalosInst.setMatrixAt(i * 2 + 1, dummy.matrix);
  });
  whiteHalosInst.instanceMatrix.needsUpdate = true;
  whiteHalosInst.computeBoundingSphere();
  group.add(redHalosInst, whiteHalosInst);

  // Ground illumination pools beneath red bar stanchions & white ball gantry
  const poolGeo = new THREE.PlaneGeometry(1, 1);
  poolGeo.rotateX(-Math.PI / 2);
  const redPoolMat = new THREE.MeshBasicMaterial({
    map: lightPoolTex,
    color: 0xff221c,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -4,
  });
  const whitePoolMat = new THREE.MeshBasicMaterial({
    map: lightPoolTex,
    color: 0xfffef5,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -4,
  });

  const redPoolsInst = new THREE.InstancedMesh(poolGeo, redPoolMat, layout.stanchionXs.length);
  layout.stanchionXs.forEach((sx, i) => {
    dummy.position.set(sx, 0.21, BALL_BAR_BAR_Z + 8);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(22, 1, 26);
    dummy.updateMatrix();
    redPoolsInst.setMatrixAt(i, dummy.matrix);
  });
  redPoolsInst.instanceMatrix.needsUpdate = true;
  redPoolsInst.computeBoundingSphere();

  const whitePool = new THREE.Mesh(poolGeo, whitePoolMat);
  whitePool.position.set(BALL_BAR_BALL_X, 0.21, BALL_BAR_BALL_Z + 12);
  whitePool.scale.set(32, 1, 36);
  group.add(redPoolsInst, whitePool);

  // Wet-surface reflection streaks (subtle shimmer during damp/wet/storm landings)
  const streakGeo = new THREE.PlaneGeometry(1, 1);
  streakGeo.rotateX(-Math.PI / 2);
  const redStreakMat = new THREE.MeshBasicMaterial({
    map: wetStreakTex,
    color: 0xff221c,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -5,
  });
  const whiteStreakMat = new THREE.MeshBasicMaterial({
    map: wetStreakTex,
    color: 0xfffef5,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -5,
  });
  const redStreak = new THREE.Mesh(streakGeo, redStreakMat);
  redStreak.position.set(-137, 0.22, BALL_BAR_BAR_Z + 55);
  redStreak.scale.set(52, 1, 125);
  redStreak.visible = false;

  const whiteStreak = new THREE.Mesh(streakGeo, whiteStreakMat);
  whiteStreak.position.set(BALL_BAR_BALL_X, 0.22, BALL_BAR_BALL_Z + 58);
  whiteStreak.scale.set(14, 1, 130);
  whiteStreak.visible = false;
  group.add(redStreak, whiteStreak);

  disposables.push(
    haloQuadGeo,
    redHaloMat,
    whiteHaloMat,
    poolGeo,
    redPoolMat,
    whitePoolMat,
    streakGeo,
    redStreakMat,
    whiteStreakMat
  );

  let currentGroundLight = 0.16;
  let currentWetOpacity = 0.0;
  let currentBarVis = 1.0;
  let currentBallVis = 1.0;
  let lastKey = '';

  const applyOpacities = () => {
    // Keep Ball-Bar halos crisply legible even in bright midday Florida sun
    const haloBase = Math.max(0.36, Math.min(1.0, 0.28 + currentGroundLight * 0.72));
    redHaloMat.opacity = haloBase * currentBarVis;
    whiteHaloMat.opacity = Math.min(1.0, haloBase * 1.08) * currentBallVis;

    const poolBase = Math.max(0.0, Math.min(0.88, (currentGroundLight - 0.12) * 0.86));
    redPoolMat.opacity = poolBase * currentBarVis;
    whitePoolMat.opacity = poolBase * currentBallVis;

    const wetBase = Math.min(0.68, currentWetOpacity);
    redStreak.visible = wetBase > 0.02 && currentBarVis > 0.02;
    whiteStreak.visible = wetBase > 0.02 && currentBallVis > 0.02;
    redStreakMat.opacity = wetBase * currentBarVis;
    whiteStreakMat.opacity = wetBase * currentBallVis;
  };

  const setLighting: BallBarHandle['setLighting'] = (groundLightIntensity, wetStreakOpacity) => {
    currentGroundLight = groundLightIntensity;
    currentWetOpacity = wetStreakOpacity;
    applyOpacities();
  };

  const update: BallBarHandle['update'] = (viewerX, viewerY, viewerZ) => {
    const state = computeBallBarState(viewerX, viewerY, viewerZ);
    const key = `${state.status}|${state.barBeamVisibility.toFixed(2)}|${state.ballBeamVisibility.toFixed(2)}`;
    if (key !== lastKey) {
      lastKey = key;
      currentBarVis = state.barBeamVisibility;
      currentBallVis = state.ballBeamVisibility;

      _color.setRGB(state.redBulbRgb.r, state.redBulbRgb.g, state.redBulbRgb.b, THREE.SRGBColorSpace);
      redLampMat.color.copy(_color);

      _color.setRGB(
        state.whiteBulbRgb.r,
        state.whiteBulbRgb.g,
        state.whiteBulbRgb.b,
        THREE.SRGBColorSpace
      );
      whiteLampMat.color.copy(_color);

      applyOpacities();
    }
    return state.status;
  };

  return {
    group,
    setLighting,
    update,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}
