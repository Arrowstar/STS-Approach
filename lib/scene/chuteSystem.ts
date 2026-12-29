import * as THREE from 'three';
import {
  CHUTE_HOUSING_ANCHOR,
  CHUTE_RADIAL_GORES,
  RING_SAIL_BANDS,
  evaluateChutePose,
  sampleRingSailVertex,
  type ChutePose,
} from './chuteAnimation';
import { createDragChuteTextures } from './chuteTextures';
import { createSmokeTexture } from './textures';

export interface DragChuteHandle {
  group: THREE.Group;
  /** Latest computed canopy world-relative offset (used by canvas for soft runway shadow placement) */
  getCanopyLocalOffset: () => THREE.Vector3;
  getLastPose: () => ChutePose;
  update: (params: {
    chuteState: number;
    time: number;
    groundSpeedKt?: number;
    crosswindRatio?: number;
    jettisonElapsed?: number;
  }) => void;
  dispose: () => void;
}

interface RingMeshMeta {
  thetaStart: number;
  thetaEnd: number;
  meridionalSegments: number;
  radialOffset: number;
  baseVertex: number;
  cols: number;
}

const _tmpVec = { x: 0, y: 0, z: 0 };
const _canopyCenterOffset = new THREE.Vector3();
const _yokePos = new THREE.Vector3();
const _pilotPos = new THREE.Vector3();
const _crownApexPos = new THREE.Vector3();
const _mouthLocalPos = new THREE.Vector3();
const _canopyQuat = new THREE.Quaternion();
const _canopyEuler = new THREE.Euler(0, 0, 0, 'YXZ');

/**
 * Builds an authentic multi-part NASA Space Shuttle 40-ft ring-sail drag chute assembly.
 * Pivots cleanly at the aft tailcone housing exit (0, 2.52, 13.75) in Shuttle local space.
 * Zero allocations inside update() — all vertex buffers and math objects are pre-allocated.
 */
export function buildDragChuteAssembly(anisotropy: number): DragChuteHandle {
  const group = new THREE.Group();
  group.position.set(CHUTE_HOUSING_ANCHOR.x, CHUTE_HOUSING_ANCHOR.y, CHUTE_HOUSING_ANCHOR.z);

  const disposables: Array<{ dispose: () => void }> = [];
  const texSet = createDragChuteTextures(anisotropy);
  const mortarSmokeTex = createSmokeTexture();
  disposables.push(
    texSet.canopyMap,
    texSet.canopyRoughnessMap,
    texSet.canopyBumpMap,
    texSet.pilotMap,
    mortarSmokeTex
  );

  // =========================================================================
  // 1. TAILCONE HOUSING CAVITY & HINGED DEPLOYMENT DOOR
  // =========================================================================
  const cavityGeo = new THREE.CircleGeometry(0.39, 16);
  const cavityMat = new THREE.MeshBasicMaterial({ color: 0x0b0e13 });
  const cavityMesh = new THREE.Mesh(cavityGeo, cavityMat);
  cavityMesh.position.set(0, 0, 0.03);
  group.add(cavityMesh);
  disposables.push(cavityGeo, cavityMat);

  const doorPivot = new THREE.Group();
  doorPivot.position.set(0, 0.38, 0.04); // hinge at upper rim of tailcone pod
  const doorGeo = new THREE.CylinderGeometry(0.41, 0.42, 0.08, 16);
  doorGeo.rotateX(Math.PI / 2);
  doorGeo.translate(0, -0.38, 0.02);
  const doorMat = new THREE.MeshStandardMaterial({
    color: 0xe6e8eb,
    roughness: 0.56,
    metalness: 0.08,
  });
  const doorMesh = new THREE.Mesh(doorGeo, doorMat);
  doorPivot.add(doorMesh);
  group.add(doorPivot);
  disposables.push(doorGeo, doorMat);

  // Subtle mortar ejection gas puff sprites (expanding white burst during stage 1)
  const mortarMat = new THREE.SpriteMaterial({
    map: mortarSmokeTex,
    color: 0xf4f6f9,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  const mortarSpriteA = new THREE.Sprite(mortarMat);
  const mortarSpriteB = new THREE.Sprite(mortarMat);
  mortarSpriteA.visible = false;
  mortarSpriteB.visible = false;
  group.add(mortarSpriteA, mortarSpriteB);
  disposables.push(mortarMat);

  // =========================================================================
  // 2. DYNAMIC SEPARABLE ROOT (moves aft as one unit during jettison)
  // =========================================================================
  const assemblyRoot = new THREE.Group();
  group.add(assemblyRoot);

  // =========================================================================
  // 3. MAIN 40-FT RING-SAIL CANOPY (4 concentric panels with REAL exhaust gaps!)
  // =========================================================================
  const radialSegs = CHUTE_RADIAL_GORES;
  const cols = radialSegs + 1;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const ringMetas: RingMeshMeta[] = [];

  for (const band of RING_SAIL_BANDS) {
    const baseVertex = positions.length / 3;
    const rows = band.meridionalSegments + 1;

    for (let i = 0; i < rows; i++) {
      const ti = i / band.meridionalSegments;
      const theta = band.thetaStart + (band.thetaEnd - band.thetaStart) * ti;
      const v = band.vStart + (band.vEnd - band.vStart) * ti;

      for (let j = 0; j < cols; j++) {
        const u = j / radialSegs;
        const phi = u * Math.PI * 2;
        sampleRingSailVertex({
          theta,
          phi,
          radialOffset: band.radialOffset,
          radiusScale: 1,
          lengthScale: 1,
          tulipFactor: 0,
          breatheAmp: 0,
          skirtFlutterAmp: 0,
          time: 0,
          out: _tmpVec,
        });
        positions.push(_tmpVec.x, _tmpVec.y, _tmpVec.z);
        uvs.push(u, v);
      }
    }

    // Winding: outward normals along +r and +z
    for (let i = 0; i < band.meridionalSegments; i++) {
      for (let j = 0; j < radialSegs; j++) {
        const a = baseVertex + i * cols + j;
        const b = baseVertex + i * cols + j + 1;
        const c = baseVertex + (i + 1) * cols + j;
        const d = baseVertex + (i + 1) * cols + j + 1;
        indices.push(a, c, d);
        indices.push(a, d, b);
      }
    }

    ringMetas.push({
      thetaStart: band.thetaStart,
      thetaEnd: band.thetaEnd,
      meridionalSegments: band.meridionalSegments,
      radialOffset: band.radialOffset,
      baseVertex,
      cols,
    });
  }

  const canopyGeo = new THREE.BufferGeometry();
  const canopyPosAttr = new THREE.BufferAttribute(new Float32Array(positions), 3);
  canopyPosAttr.setUsage(THREE.DynamicDrawUsage);
  canopyGeo.setAttribute('position', canopyPosAttr);
  canopyGeo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uvs), 2));
  canopyGeo.setIndex(indices);
  canopyGeo.computeVertexNormals();

  const canopyMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: texSet.canopyMap,
    roughnessMap: texSet.canopyRoughnessMap,
    roughness: 1.0,
    bumpMap: texSet.canopyBumpMap,
    bumpScale: 0.045,
    metalness: 0.0,
    side: THREE.DoubleSide,
    transparent: false,
    opacity: 1.0,
  });
  const canopyMesh = new THREE.Mesh(canopyGeo, canopyMat);
  canopyMesh.castShadow = true;
  canopyMesh.receiveShadow = true;
  canopyMesh.frustumCulled = false;
  assemblyRoot.add(canopyMesh);
  disposables.push(canopyGeo, canopyMat);

  // Subtle reefing constriction ring band around the mouth waist during reefed inflation stage
  const reefCordGeo = new THREE.TorusGeometry(1.0, 0.032, 6, CHUTE_RADIAL_GORES);
  const reefCordMat = new THREE.MeshStandardMaterial({
    color: 0x3b352d,
    roughness: 0.85,
    metalness: 0.05,
  });
  const reefCordMesh = new THREE.Mesh(reefCordGeo, reefCordMat);
  reefCordMesh.visible = false;
  assemblyRoot.add(reefCordMesh);
  disposables.push(reefCordGeo, reefCordMat);

  // =========================================================================
  // 4. METALLIC SWIVEL YOKE COLLAR + TWIN MAIN RISER HARNESS (with catenary sag)
  // =========================================================================
  const yokeGroup = new THREE.Group();
  const yokeMat = new THREE.MeshStandardMaterial({
    color: 0x8e98a6,
    roughness: 0.34,
    metalness: 0.86,
  });
  const yokeRingGeo = new THREE.TorusGeometry(0.18, 0.042, 6, 16);
  const yokeBarGeo = new THREE.CylinderGeometry(0.08, 0.11, 0.42, 10);
  yokeBarGeo.rotateX(Math.PI / 2);
  yokeGroup.add(new THREE.Mesh(yokeRingGeo, yokeMat), new THREE.Mesh(yokeBarGeo, yokeMat));
  assemblyRoot.add(yokeGroup);
  disposables.push(yokeMat, yokeRingGeo, yokeBarGeo);

  // Twin main riser harness lines (2 straps x 6 segments each = 12 LineSegments)
  const riserVerts = new Float32Array(2 * 6 * 2 * 3);
  const riserGeo = new THREE.BufferGeometry();
  const riserPosAttr = new THREE.BufferAttribute(riserVerts, 3);
  riserPosAttr.setUsage(THREE.DynamicDrawUsage);
  riserGeo.setAttribute('position', riserPosAttr);
  const riserMat = new THREE.LineBasicMaterial({ color: 0xe6e0d2 });
  const riserLines = new THREE.LineSegments(riserGeo, riserMat);
  riserLines.frustumCulled = false;
  assemblyRoot.add(riserLines);
  disposables.push(riserGeo, riserMat);

  // =========================================================================
  // 5. 28 DYNAMIC KEVLAR SUSPENSION SHROUD LINES (yoke -> exact animated mouth rim)
  //    Each shroud has 2 segments so lines gracefully bow/sag when speed drops!
  // =========================================================================
  const shroudVerts = new Float32Array(CHUTE_RADIAL_GORES * 2 * 2 * 3);
  const shroudGeo = new THREE.BufferGeometry();
  const shroudPosAttr = new THREE.BufferAttribute(shroudVerts, 3);
  shroudPosAttr.setUsage(THREE.DynamicDrawUsage);
  shroudGeo.setAttribute('position', shroudPosAttr);
  const shroudMat = new THREE.LineBasicMaterial({
    color: 0xeee9dd,
    transparent: true,
    opacity: 0.92,
  });
  const shroudLines = new THREE.LineSegments(shroudGeo, shroudMat);
  shroudLines.frustumCulled = false;
  assemblyRoot.add(shroudLines);
  disposables.push(shroudGeo, shroudMat);

  // =========================================================================
  // 6. SOFT WHITE DEPLOYMENT BAG (strips off main canopy during line stretch)
  // =========================================================================
  const bagPts = [
    new THREE.Vector2(0.05, -0.95),
    new THREE.Vector2(0.36, -0.78),
    new THREE.Vector2(0.46, -0.25),
    new THREE.Vector2(0.44, 0.45),
    new THREE.Vector2(0.28, 0.85),
    new THREE.Vector2(0.06, 0.95),
  ];
  const bagGeo = new THREE.LatheGeometry(bagPts, 14);
  bagGeo.rotateX(Math.PI / 2);
  const bagMat = new THREE.MeshStandardMaterial({
    color: 0xe9e6df,
    roughness: 0.88,
    metalness: 0.0,
  });
  const bagMesh = new THREE.Mesh(bagGeo, bagMat);
  bagMesh.visible = false;
  assemblyRoot.add(bagMesh);
  disposables.push(bagGeo, bagMat);

  // =========================================================================
  // 7. HIGH-VIS 9-FT CONICAL PILOT CHUTE + 8 BRIDLES (trails behind crown vent)
  // =========================================================================
  const pilotGroup = new THREE.Group();
  const pilotPts = [
    new THREE.Vector2(0.14, 0.72), // apex vent
    new THREE.Vector2(0.58, 0.56),
    new THREE.Vector2(1.02, 0.24),
    new THREE.Vector2(1.22, -0.18), // conical mouth rim
  ];
  const pilotGeo = new THREE.LatheGeometry(pilotPts, 16);
  pilotGeo.rotateX(Math.PI / 2);
  const pilotMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: texSet.pilotMap,
    roughness: 0.82,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });
  const pilotCap = new THREE.Mesh(pilotGeo, pilotMat);
  pilotGroup.add(pilotCap);

  // 8 pilot chute suspension lines converging to center bridle point
  const pilotShroudPts: number[] = [];
  const pilotLineCount = 8;
  for (let i = 0; i < pilotLineCount; i++) {
    const a = (i / pilotLineCount) * Math.PI * 2;
    pilotShroudPts.push(0, 0, -2.15, Math.cos(a) * 1.18, Math.sin(a) * 1.18, -0.16);
  }
  const pilotShroudGeo = new THREE.BufferGeometry();
  pilotShroudGeo.setAttribute('position', new THREE.Float32BufferAttribute(pilotShroudPts, 3));
  const pilotShroudMat = new THREE.LineBasicMaterial({ color: 0xe6e0d2 });
  pilotGroup.add(new THREE.LineSegments(pilotShroudGeo, pilotShroudMat));
  pilotGroup.visible = false;
  assemblyRoot.add(pilotGroup);
  disposables.push(pilotGeo, pilotMat, pilotShroudGeo, pilotShroudMat);

  // Main pilot bridle line (housing/crown apex -> pilot chute swivel point)
  const bridleVerts = new Float32Array(2 * 3 * 3); // 3-segment curved bridle
  const bridleGeo = new THREE.BufferGeometry();
  const bridlePosAttr = new THREE.BufferAttribute(bridleVerts, 3);
  bridlePosAttr.setUsage(THREE.DynamicDrawUsage);
  bridleGeo.setAttribute('position', bridlePosAttr);
  const bridleLines = new THREE.LineSegments(bridleGeo, pilotShroudMat);
  bridleLines.frustumCulled = false;
  assemblyRoot.add(bridleLines);
  disposables.push(bridleGeo);

  // Store the 28 animated mouth rim positions in Shuttle-chute local space (pre-allocated)
  const mouthRimWorldPts = Array.from({ length: CHUTE_RADIAL_GORES }, () => new THREE.Vector3());

  let lastPose: ChutePose = evaluateChutePose({ chuteState: 0, time: 0 });
  let lastCanopyTransparent = false;

  const update: DragChuteHandle['update'] = ({
    chuteState,
    time,
    groundSpeedKt = 140,
    crosswindRatio = 0,
    jettisonElapsed = 0,
  }) => {
    const pose = evaluateChutePose({
      chuteState,
      time,
      groundSpeedKt,
      crosswindRatio,
      jettisonElapsed,
    });
    lastPose = pose;

    // Hinged door stays closed when stowed, swings open upward cleanly on deploy & jettison
    doorPivot.rotation.x = -pose.doorOpenRad;

    // Mortar ejection smoke puff right behind tailcone pod
    if (pose.mortarPuff > 0.02) {
      mortarSpriteA.visible = true;
      mortarSpriteB.visible = true;
      mortarMat.opacity = Math.min(0.75, pose.mortarPuff * 0.72);
      const sA = 1.6 + pose.mortarPuffDist * 0.55;
      mortarSpriteA.position.set(0, -0.05, pose.mortarPuffDist * 0.65);
      mortarSpriteA.scale.set(sA, sA * 0.9, 1);
      const sB = 1.1 + pose.mortarPuffDist * 0.38;
      mortarSpriteB.position.set(
        Math.sin(time * 9) * 0.25,
        0.1,
        pose.mortarPuffDist * 0.32
      );
      mortarSpriteB.scale.set(sB, sB * 0.85, 1);
    } else {
      mortarSpriteA.visible = false;
      mortarSpriteB.visible = false;
    }

    if (!pose.visible) {
      assemblyRoot.visible = false;
      _canopyCenterOffset.set(0, 0, 0);
      return;
    }

    assemblyRoot.visible = true;

    // Switch canopy opacity cleanly only when needed (fades out gently >10s post-jettison)
    const needsTransparent = pose.canopyOpacity < 0.995;
    if (needsTransparent !== lastCanopyTransparent) {
      lastCanopyTransparent = needsTransparent;
      canopyMat.transparent = needsTransparent;
      canopyMat.depthWrite = !needsTransparent;
      canopyMat.needsUpdate = true;
    }
    canopyMat.opacity = pose.canopyOpacity;
    shroudMat.opacity = pose.canopyOpacity * 0.92;

    // Detached jettison transform translates the whole assembly aft along Runway 15
    // without rotating around the front riser tip (which previously dipped the canopy underground).
    assemblyRoot.position.set(0, 0, pose.jettisonDriftZ);
    assemblyRoot.rotation.set(0, 0, 0);

    // 1) Update Swivel Yoke position & orientation
    _yokePos.set(pose.yokeSwayX, pose.yokeSwayY, pose.yokeDist);
    yokeGroup.position.copy(_yokePos);
    yokeGroup.visible = pose.yokeDist > 0.3;

    // 2) Update Twin Main Riser Straps (housing -> yoke with realistic catenary droop)
    riserLines.visible = pose.yokeDist > 0.3;
    if (riserLines.visible) {
      const segs = 6;
      let ptr = 0;
      for (let side = 0; side < 2; side++) {
        const sSign = side === 0 ? -1 : 1;
        const startX = sSign * 0.14;
        const endX = _yokePos.x + sSign * 0.14;
        for (let k = 0; k < segs; k++) {
          const t0 = k / segs;
          const t1 = (k + 1) / segs;
          const sag0 = 4 * t0 * (1 - t0) * pose.lineSagM * 0.55;
          const sag1 = 4 * t1 * (1 - t1) * pose.lineSagM * 0.55;
          const wh0 = Math.sin(time * 9 + t0 * 5 + side) * (1 - pose.lineTension) * 0.08;
          const wh1 = Math.sin(time * 9 + t1 * 5 + side) * (1 - pose.lineTension) * 0.08;
          riserVerts[ptr++] = startX + (endX - startX) * t0 + wh0;
          riserVerts[ptr++] = _yokePos.y * t0 - sag0;
          riserVerts[ptr++] = _yokePos.z * t0;

          riserVerts[ptr++] = startX + (endX - startX) * t1 + wh1;
          riserVerts[ptr++] = _yokePos.y * t1 - sag1;
          riserVerts[ptr++] = _yokePos.z * t1;
        }
      }
      riserPosAttr.needsUpdate = true;
    }

    // 3) Update Deformed Ring-Sail Canopy Mesh
    canopyMesh.visible = pose.canopyVisible;
    if (pose.canopyVisible) {
      canopyMesh.position.set(pose.canopySwayX, pose.canopySwayY, pose.canopyMouthDist);
      _canopyEuler.set(pose.canopyPitchRad, pose.canopyYawRad, pose.canopyRollRad, 'YXZ');
      _canopyQuat.setFromEuler(_canopyEuler);
      canopyMesh.quaternion.copy(_canopyQuat);

      const posArr = canopyPosAttr.array as Float32Array;
      const lastBandIdx = ringMetas.length - 1;

      for (let bIdx = 0; bIdx < ringMetas.length; bIdx++) {
        const meta = ringMetas[bIdx];
        const rows = meta.meridionalSegments + 1;
        const isMouthBand = bIdx === lastBandIdx;

        for (let i = 0; i < rows; i++) {
          const ti = i / meta.meridionalSegments;
          const theta = meta.thetaStart + (meta.thetaEnd - meta.thetaStart) * ti;
          const isMouthRimRow = isMouthBand && i === meta.meridionalSegments;

          for (let j = 0; j < meta.cols; j++) {
            const u = j / radialSegs;
            const phi = u * Math.PI * 2;
            sampleRingSailVertex({
              theta,
              phi,
              radialOffset: meta.radialOffset,
              radiusScale: pose.canopyRadiusScale,
              lengthScale: pose.canopyLengthScale,
              tulipFactor: pose.canopyTulipFactor,
              breatheAmp: pose.canopyBreatheAmp,
              skirtFlutterAmp: pose.canopySkirtFlutterAmp,
              time,
              out: _tmpVec,
            });
            const vIdx = (meta.baseVertex + i * meta.cols + j) * 3;
            posArr[vIdx] = _tmpVec.x;
            posArr[vIdx + 1] = _tmpVec.y;
            posArr[vIdx + 2] = _tmpVec.z;

            if (isMouthRimRow && j < CHUTE_RADIAL_GORES) {
              _mouthLocalPos.set(_tmpVec.x, _tmpVec.y, _tmpVec.z).applyQuaternion(_canopyQuat);
              mouthRimWorldPts[j].set(
                canopyMesh.position.x + _mouthLocalPos.x,
                canopyMesh.position.y + _mouthLocalPos.y,
                canopyMesh.position.z + _mouthLocalPos.z
              );
            }
          }
        }
      }

      canopyPosAttr.needsUpdate = true;
      canopyGeo.computeVertexNormals();

      // Track approximate canopy center for contact shadow grounding on runway
      _canopyCenterOffset.set(
        pose.canopySwayX,
        pose.canopySwayY + pose.jettisonDropY,
        pose.canopyMouthDist + 2.2 * pose.canopyLengthScale + pose.jettisonDriftZ
      );

      // Show reefing constriction cord during early tulip inflation
      if (pose.canopyTulipFactor > 0.14 && pose.stage !== 'jettisoned') {
        reefCordMesh.visible = true;
        reefCordMesh.position.copy(canopyMesh.position);
        reefCordMesh.position.z += 0.25;
        reefCordMesh.quaternion.copy(_canopyQuat);
        const reefR = Math.max(0.45, 6.0 * pose.canopyRadiusScale * (1 - pose.canopyTulipFactor * 0.45));
        reefCordMesh.scale.set(reefR, reefR, 1);
      } else {
        reefCordMesh.visible = false;
      }
    } else {
      reefCordMesh.visible = false;
      _canopyCenterOffset.set(pose.pilotSwayX, pose.pilotSwayY, pose.pilotDist);
    }

    // 4) Update 28 Dynamic Kevlar Suspension Shroud Lines (swivel yoke -> exact animated skirt vertices!)
    shroudLines.visible = pose.canopyVisible && pose.yokeDist > 0.2;
    if (shroudLines.visible) {
      let ptr = 0;
      const lineSag = pose.lineSagM;
      for (let j = 0; j < CHUTE_RADIAL_GORES; j++) {
        const endPt = mouthRimWorldPts[j];
        const midX = (_yokePos.x + endPt.x) * 0.5;
        const midY = (_yokePos.y + endPt.y) * 0.5 - lineSag;
        const midZ = (_yokePos.z + endPt.z) * 0.5;

        // Segment 1: yoke -> sagged midpoint
        shroudVerts[ptr++] = _yokePos.x;
        shroudVerts[ptr++] = _yokePos.y;
        shroudVerts[ptr++] = _yokePos.z;
        shroudVerts[ptr++] = midX;
        shroudVerts[ptr++] = midY;
        shroudVerts[ptr++] = midZ;

        // Segment 2: sagged midpoint -> exact animated canopy skirt rim vertex
        shroudVerts[ptr++] = midX;
        shroudVerts[ptr++] = midY;
        shroudVerts[ptr++] = midZ;
        shroudVerts[ptr++] = endPt.x;
        shroudVerts[ptr++] = endPt.y;
        shroudVerts[ptr++] = endPt.z;
      }
      shroudPosAttr.needsUpdate = true;
    }

    // 5) Update White Deployment Bag stripping aft during stages 1-2
    bagMesh.visible = pose.bagVisible;
    if (pose.bagVisible) {
      bagMesh.position.set(
        pose.canopySwayX * 0.65,
        pose.canopySwayY * 0.55 - 0.15,
        pose.bagDist
      );
      bagMesh.rotation.set(
        Math.sin(time * 8.5) * 0.08,
        Math.cos(time * 7.2) * 0.12,
        Math.sin(time * 5.0) * 0.2
      );
      bagMesh.scale.set(pose.bagScale, pose.bagScale, 0.9 + pose.bagScale * 0.35);
    }

    // 6) Update 9-ft Conical Pilot Chute trailing behind crown apex
    pilotGroup.visible = pose.pilotVisible;
    if (pose.pilotVisible) {
      _pilotPos.set(pose.pilotSwayX, pose.pilotSwayY, pose.pilotDist);
      pilotGroup.position.copy(_pilotPos);
      pilotGroup.scale.set(
        pose.pilotScale * (0.45 + pose.pilotOpen * 0.55),
        pose.pilotScale * (0.45 + pose.pilotOpen * 0.55),
        pose.pilotScale * (1.25 - pose.pilotOpen * 0.25)
      );
      pilotGroup.rotation.set(
        Math.cos(time * 4.5) * 0.12 - pose.canopyPitchRad * 0.5,
        Math.sin(time * 3.8) * 0.18 + pose.canopyYawRad * 0.6,
        Math.sin(time * 2.9) * 0.15
      );

      // Bridle line connects either from housing/bag (early mortar) or canopy crown apex (deployed)
      if (pose.canopyVisible) {
        _mouthLocalPos.set(0, 0, 4.1 * pose.canopyLengthScale).applyQuaternion(_canopyQuat);
        _crownApexPos.set(
          canopyMesh.position.x + _mouthLocalPos.x,
          canopyMesh.position.y + _mouthLocalPos.y,
          canopyMesh.position.z + _mouthLocalPos.z
        );
      } else {
        _crownApexPos.set(0, 0, 0.08);
      }

      const bEndX = _pilotPos.x;
      const bEndY = _pilotPos.y;
      const bEndZ = _pilotPos.z - 2.1 * pose.pilotScale;
      let bPtr = 0;
      const bSegs = 3;
      for (let k = 0; k < bSegs; k++) {
        const t0 = k / bSegs;
        const t1 = (k + 1) / bSegs;
        const sag0 = 4 * t0 * (1 - t0) * (0.35 + pose.lineSagM * 0.8);
        const sag1 = 4 * t1 * (1 - t1) * (0.35 + pose.lineSagM * 0.8);
        bridleVerts[bPtr++] = _crownApexPos.x + (bEndX - _crownApexPos.x) * t0;
        bridleVerts[bPtr++] = _crownApexPos.y + (bEndY - _crownApexPos.y) * t0 - sag0;
        bridleVerts[bPtr++] = _crownApexPos.z + (bEndZ - _crownApexPos.z) * t0;

        bridleVerts[bPtr++] = _crownApexPos.x + (bEndX - _crownApexPos.x) * t1;
        bridleVerts[bPtr++] = _crownApexPos.y + (bEndY - _crownApexPos.y) * t1 - sag1;
        bridleVerts[bPtr++] = _crownApexPos.z + (bEndZ - _crownApexPos.z) * t1;
      }
      bridlePosAttr.needsUpdate = true;
      bridleLines.visible = true;
    } else {
      bridleLines.visible = false;
    }
  };

  return {
    group,
    getCanopyLocalOffset: () => _canopyCenterOffset,
    getLastPose: () => lastPose,
    update,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}
