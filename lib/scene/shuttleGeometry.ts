import * as THREE from 'three';
import { evaluateGearPose } from './gearAnimation';

export interface FuselageStation {
  z: number;
  halfWidth: number;
  bellyY: number;
  topY: number;
  chineY: number;
  /** 0 = pure circular/elliptical (nose tip), 1 = boxy flat-belly payload bay */
  flatness: number;
  /** Subtle cockpit dorsal ridge/brow bump factor (0..1) */
  cockpitBump: number;
}

/**
 * Exact longitudinal cross-section profile of a NASA Space Shuttle Orbiter
 * facing -Z (nose cap tip at z = -16.6, aft bulkhead at z = +13.0).
 * Dimensions match shuttlePhysics.ts (GEAR_HEIGHT_M = 4.2, wingspan = 23.8m)
 * and cockpit eye camera at (0, 2.35, -10.3).
 */
export const FUSELAGE_STATIONS: readonly FuselageStation[] = [
  // RCC nose tip dome (closed cleanly at pole)
  { z: -16.60, halfWidth: 0.03, bellyY: -0.22, topY: -0.18, chineY: -0.20, flatness: 0.0, cockpitBump: 0.0 },
  { z: -16.45, halfWidth: 0.42, bellyY: -0.58, topY: 0.16, chineY: -0.22, flatness: 0.0, cockpitBump: 0.0 },
  { z: -16.12, halfWidth: 0.78, bellyY: -0.92, topY: 0.48, chineY: -0.28, flatness: 0.08, cockpitBump: 0.0 },
  { z: -15.65, halfWidth: 1.08, bellyY: -1.20, topY: 0.76, chineY: -0.35, flatness: 0.18, cockpitBump: 0.0 },
  { z: -15.05, halfWidth: 1.38, bellyY: -1.44, topY: 1.00, chineY: -0.45, flatness: 0.30, cockpitBump: 0.0 },
  // Forward nose tapering cleanly into crew module lower chine
  { z: -14.20, halfWidth: 1.72, bellyY: -1.66, topY: 1.24, chineY: -0.62, flatness: 0.46, cockpitBump: 0.0 },
  { z: -13.10, halfWidth: 2.04, bellyY: -1.80, topY: 1.44, chineY: -0.82, flatness: 0.62, cockpitBump: 0.0 },
  { z: -11.90, halfWidth: 2.28, bellyY: -1.88, topY: 1.56, chineY: -0.98, flatness: 0.74, cockpitBump: 0.0 },
  // Windshield base & steep iconic flight-deck brow rise
  { z: -11.00, halfWidth: 2.40, bellyY: -1.91, topY: 1.66, chineY: -1.06, flatness: 0.80, cockpitBump: 0.12 },
  { z: -10.45, halfWidth: 2.47, bellyY: -1.92, topY: 2.02, chineY: -1.10, flatness: 0.84, cockpitBump: 0.55 },
  { z: -9.80,  halfWidth: 2.54, bellyY: -1.92, topY: 2.58, chineY: -1.12, flatness: 0.88, cockpitBump: 0.92 },
  { z: -9.00,  halfWidth: 2.60, bellyY: -1.92, topY: 2.86, chineY: -1.14, flatness: 0.92, cockpitBump: 1.00 },
  { z: -8.00,  halfWidth: 2.64, bellyY: -1.92, topY: 2.88, chineY: -1.14, flatness: 0.94, cockpitBump: 0.95 },
  { z: -7.00,  halfWidth: 2.66, bellyY: -1.92, topY: 2.80, chineY: -1.15, flatness: 0.96, cockpitBump: 0.65 },
  // Smooth blend from crew module top deck into cylindrical payload bay spine
  { z: -6.10,  halfWidth: 2.68, bellyY: -1.92, topY: 2.70, chineY: -1.15, flatness: 0.98, cockpitBump: 0.18 },
  { z: -4.80,  halfWidth: 2.69, bellyY: -1.92, topY: 2.66, chineY: -1.15, flatness: 1.00, cockpitBump: 0.0 },
  { z: -2.00,  halfWidth: 2.70, bellyY: -1.92, topY: 2.66, chineY: -1.15, flatness: 1.00, cockpitBump: 0.0 },
  { z:  1.50,  halfWidth: 2.70, bellyY: -1.92, topY: 2.66, chineY: -1.15, flatness: 1.00, cockpitBump: 0.0 },
  { z:  5.00,  halfWidth: 2.70, bellyY: -1.92, topY: 2.66, chineY: -1.15, flatness: 1.00, cockpitBump: 0.0 },
  { z:  8.50,  halfWidth: 2.70, bellyY: -1.92, topY: 2.66, chineY: -1.15, flatness: 1.00, cockpitBump: 0.0 },
  { z: 11.40,  halfWidth: 2.68, bellyY: -1.91, topY: 2.64, chineY: -1.14, flatness: 0.98, cockpitBump: 0.0 },
  // Aft engine compartment slight shoulder taper
  { z: 12.60,  halfWidth: 2.60, bellyY: -1.86, topY: 2.52, chineY: -1.10, flatness: 0.92, cockpitBump: 0.0 },
  { z: 13.05,  halfWidth: 2.46, bellyY: -1.78, topY: 2.34, chineY: -1.04, flatness: 0.86, cockpitBump: 0.0 },
  // Cleanly closed aft heatshield cap pole
  { z: 13.18,  halfWidth: 0.03, bellyY: 0.22, topY: 0.26, chineY: 0.24, flatness: 0.0, cockpitBump: 0.0 },
];

export const SHUTTLE_FUSELAGE_Z_MIN = FUSELAGE_STATIONS[0].z;
export const SHUTTLE_FUSELAGE_Z_MAX = FUSELAGE_STATIONS[FUSELAGE_STATIONS.length - 1].z;

/**
 * Evaluates a point (x, y) on a fuselage cross-section ring at angle theta:
 * - theta = 0: bottom centerline (belly)
 * - theta = PI/2: starboard (+X)
 * - theta = PI: top centerline (spine/roof)
 * - theta = 3*PI/2: port (-X)
 */
export function sampleFuselageCrossSection(
  station: FuselageStation,
  theta: number
): { x: number; y: number } {
  const sinT = Math.sin(theta);
  const cosT = -Math.cos(theta); // -1 at bottom (theta=0), +1 at top (theta=PI)

  const midY = (station.bellyY + station.topY) * 0.5;
  const halfH = (station.topY - station.bellyY) * 0.5;

  // Base smooth ellipse
  const ex = sinT * station.halfWidth;
  const ey = midY + cosT * halfH;

  // Sculpted orbiter cross-section: flat belly, full lower chines, straight upper walls, circular payload bay arc
  const f = station.flatness;
  const sideSign = sinT >= 0 ? 1 : -1;
  const absS = Math.abs(sinT);

  let sx = ex;
  let sy = ey;

  if (cosT <= 0) {
    // Lower half (belly -> chine): flatten underside with tight superellipse rounding
    const tDown = Math.min(1, Math.max(0, -cosT));
    const flatWidth = Math.pow(absS, 0.58) * sideSign * station.halfWidth;
    const chineHeight = station.bellyY + (station.chineY - station.bellyY) * (1 - Math.pow(tDown, 2.4));
    sx = THREE.MathUtils.lerp(ex, flatWidth, f);
    sy = THREE.MathUtils.lerp(ey, chineHeight, f);
  } else {
    // Upper half (chine -> top crown): fuller shoulders, cylindrical payload bay roof
    const tUp = Math.min(1, Math.max(0, cosT));
    const archWidth = Math.pow(absS, 0.82 - station.cockpitBump * 0.14) * sideSign * station.halfWidth;
    const roofBase = station.chineY + (station.topY - station.chineY) * Math.sin(tUp * Math.PI * 0.5);
    // Slightly flatten very top of flight deck canopy brow where windows sit
    const canopyFlat = station.cockpitBump > 0.2 ? Math.pow(Math.sin(tUp * Math.PI * 0.5), 0.72) : Math.sin(tUp * Math.PI * 0.5);
    const roofY = station.chineY + (station.topY - station.chineY) * THREE.MathUtils.lerp(Math.sin(tUp * Math.PI * 0.5), canopyFlat, station.cockpitBump);
    sx = THREE.MathUtils.lerp(ex, archWidth, f);
    sy = THREE.MathUtils.lerp(ey, THREE.MathUtils.lerp(roofBase, roofY, station.cockpitBump), f);
  }

  return { x: sx, y: sy };
}

/**
 * Generates a continuous, smooth, outward-facing lofted BufferGeometry for the Orbiter fuselage.
 * U wraps symmetrically around perimeter (u = 0 at belly bottom, 0.25 starboard, 0.5 dorsal top, 0.75 port, 1.0 belly bottom).
 * V runs nose-to-tail (v = 0 at nose tip, v = 1 at aft bulkhead).
 */
export function buildLoftedFuselageGeometry(radialSegments = 36): THREE.BufferGeometry {
  const stations = FUSELAGE_STATIONS;
  const ringCount = stations.length;
  const cols = radialSegments + 1;

  const positions = new Float32Array(ringCount * cols * 3);
  const uvs = new Float32Array(ringCount * cols * 2);
  const indices: number[] = [];

  const zSpan = SHUTTLE_FUSELAGE_Z_MAX - SHUTTLE_FUSELAGE_Z_MIN;

  for (let i = 0; i < ringCount; i++) {
    const st = stations[i];
    const v = (st.z - SHUTTLE_FUSELAGE_Z_MIN) / zSpan;

    for (let j = 0; j < cols; j++) {
      const u = j / radialSegments;
      const theta = u * Math.PI * 2;
      const { x, y } = sampleFuselageCrossSection(st, theta);
      const idx = i * cols + j;
      positions[idx * 3] = x;
      positions[idx * 3 + 1] = y;
      positions[idx * 3 + 2] = st.z;
      uvs[idx * 2] = u;
      uvs[idx * 2 + 1] = v;
    }
  }

  // Wind triangles so face normals point strictly OUTWARD!
  // Check: going +i (+Z aft), going +j (increasing theta: bottom -> +X -> top -> -X)
  // Vector A = nextZ - curr (roughly +Z), Vector B = nextTheta - curr (at +X, roughly +Y)
  // Cross(A, B) = +Z x +Y = -X (inward!). So we want Cross(B, A) = +Y x +Z = +X (outward!).
  for (let i = 0; i < ringCount - 1; i++) {
    for (let j = 0; j < radialSegments; j++) {
      const a = i * cols + j;
      const b = i * cols + j + 1;
      const c = (i + 1) * cols + j;
      const d = (i + 1) * cols + j + 1;
      indices.push(a, b, d);
      indices.push(a, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export interface WingStation {
  x: number;
  leZ: number;
  teZ: number;
  /** Bottom surface Y (wing camber line base) */
  yBottom: number;
  /** Airfoil thickness in meters */
  thickness: number;
}

/**
 * Right-wing (+X) double-delta planform stations matching real Space Shuttle Orbiter:
 * - Inner wing strake (81° sweep): x = 1.65..3.85
 * - Main delta leading edge (45° sweep): x = 3.85..11.90 (23.8m full span)
 * - Slight dihedral (+3.5°) from root to tip
 */
export const WING_STATIONS_RIGHT: readonly WingStation[] = [
  { x:  1.65, leZ: -10.80, teZ: 12.60, yBottom: -1.86, thickness: 1.38 },
  { x:  2.35, leZ:  -8.10, teZ: 12.60, yBottom: -1.82, thickness: 1.24 },
  { x:  3.10, leZ:  -5.05, teZ: 12.56, yBottom: -1.78, thickness: 1.10 },
  { x:  3.85, leZ:  -2.40, teZ: 12.50, yBottom: -1.74, thickness: 0.96 }, // strake-wing knee
  { x:  5.45, leZ:  -0.25, teZ: 12.40, yBottom: -1.64, thickness: 0.80 },
  { x:  7.40, leZ:   2.45, teZ: 12.28, yBottom: -1.52, thickness: 0.64 },
  { x:  9.55, leZ:   5.55, teZ: 12.14, yBottom: -1.39, thickness: 0.49 },
  { x: 11.45, leZ:   8.35, teZ: 12.02, yBottom: -1.27, thickness: 0.37 },
  { x: 11.90, leZ:   9.05, teZ: 11.96, yBottom: -1.24, thickness: 0.30 }, // wingtip
];

/**
 * Evaluates normalized cambered airfoil height (0..1) for chord position t in [0..1]
 * (t=0 leading edge, t=1 trailing edge). Nearly flat bottom for thermal tiles, curved upper camber.
 */
export function sampleAirfoilHalfHeights(t: number): { upper: number; lower: number } {
  const tc = Math.max(0, Math.min(1, t));
  // Normalized NACA thickness curve (polynomial peaks at ~0.10, so scale by 9.95 to peak at 1.0)
  const raw =
    0.2969 * Math.sqrt(tc) -
    0.126 * tc -
    0.3516 * tc * tc +
    0.2843 * tc * tc * tc -
    0.1015 * tc * tc * tc * tc;
  const thickness = Math.max(0, raw * 9.95);
  // Nearly flat thermal-tile bottom, convex upper aerodynamic skin
  const upper = Math.max(0.06, thickness * 0.96);
  const lower = Math.max(0.0, thickness * 0.16 * (1 - tc * 0.7));
  return { upper, lower };
}

/**
 * Generates an airfoiled double-delta wing BufferGeometry for one side (+1 right, -1 left).
 * UV mapping splits upper surface (v in [0.5, 1.0]) and lower black TPS surface (v in [0.0, 0.5])
 * OR uses a dedicated wing planform UV so textures map crisp USA/flag markings directly on top!
 */
export function buildDoubleDeltaWingGeometry(side: 1 | -1, chordSegments = 16): THREE.BufferGeometry {
  const stations = WING_STATIONS_RIGHT;
  const nSpan = stations.length;
  // Loop around airfoil: start TE bottom -> LE -> TE top -> close (no duplicate crease on top/bottom split)
  const loopPts = chordSegments * 2 + 1;

  // Build separate upper and lower surfaces for clean planar UV mapping + crisp lighting!
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const maxSpan = 11.9;
  const zMin = -10.8;
  const zMax = 12.6;

  const pushSide = (isUpper: boolean) => {
    const baseVertex = positions.length / 3;
    for (let i = 0; i < nSpan; i++) {
      const st = stations[i];
      const x = st.x * side;
      const chord = st.teZ - st.leZ;

      for (let j = 0; j <= chordSegments; j++) {
        const t = j / chordSegments;
        const z = st.leZ + chord * t;
        const { upper, lower } = sampleAirfoilHalfHeights(t);
        const y = isUpper
          ? st.yBottom + st.thickness * upper
          : st.yBottom - st.thickness * lower * 0.35;

        positions.push(x, y, z);

        // Clean top-down planform UVs:
        // u runs 0..1 across FULL wingspan (-11.9 -> +11.9) for upper, mirrored for lower
        // Upper uses v in [0.52, 0.99], Lower uses v in [0.01, 0.48] (single atlas texture!)
        const normX = (st.x * side + maxSpan) / (maxSpan * 2);
        const normZ = (z - zMin) / (zMax - zMin);
        if (isUpper) {
          uvs.push(normX, 0.52 + normZ * 0.46);
        } else {
          uvs.push(normX, 0.02 + normZ * 0.46);
        }
      }
    }

    const row = chordSegments + 1;
    for (let i = 0; i < nSpan - 1; i++) {
      for (let j = 0; j < chordSegments; j++) {
        const a = baseVertex + i * row + j;
        const b = baseVertex + (i + 1) * row + j;
        const c = baseVertex + i * row + j + 1;
        const d = baseVertex + (i + 1) * row + j + 1;

        // Right wing (+1): span grows +X, chord grows +Z.
        // Upper surface outward normal = +Y.
        // (+Z) x (+X) = +Y -> (a, c, d), (a, d, b)
        // Left wing (-1): span grows -X, flip winding to keep +Y outward!
        const flip = (side === 1) !== isUpper;
        if (flip) {
          indices.push(a, b, d);
          indices.push(a, d, c);
        } else {
          indices.push(a, c, d);
          indices.push(a, d, b);
        }
      }
    }
  };

  // Avoid unused var warning
  void loopPts;

  pushSide(true);
  pushSide(false);

  // Close the wingtip cap (outermost station i = nSpan - 1) so no hollow edge shows
  const tip = stations[nSpan - 1];
  const tipBase = positions.length / 3;
  const tx = tip.x * side;
  const tipChord = tip.teZ - tip.leZ;
  for (let j = 0; j <= chordSegments; j++) {
    const t = j / chordSegments;
    const z = tip.leZ + tipChord * t;
    const { upper, lower } = sampleAirfoilHalfHeights(t);
    positions.push(tx, tip.yBottom + tip.thickness * upper, z);
    uvs.push(0.05, 0.25); // dark RCC border color in atlas
    positions.push(tx, tip.yBottom - tip.thickness * lower * 0.35, z);
    uvs.push(0.05, 0.25);
  }
  for (let j = 0; j < chordSegments; j++) {
    const u0 = tipBase + j * 2;
    const l0 = u0 + 1;
    const u1 = u0 + 2;
    const l1 = u0 + 3;
    if (side === 1) {
      indices.push(u0, l0, l1);
      indices.push(u0, l1, u1);
    } else {
      indices.push(u0, l1, l0);
      indices.push(u0, u1, l1);
    }
  }

  // Close trailing edge strip so elevon seam never reveals hollow wing interior
  const teBase = positions.length / 3;
  for (let i = 0; i < nSpan; i++) {
    const st = stations[i];
    const x = st.x * side;
    const { upper, lower } = sampleAirfoilHalfHeights(1);
    positions.push(x, st.yBottom + st.thickness * upper, st.teZ);
    uvs.push(0.05, 0.25);
    positions.push(x, st.yBottom - st.thickness * lower * 0.35, st.teZ);
    uvs.push(0.05, 0.25);
  }
  for (let i = 0; i < nSpan - 1; i++) {
    const u0 = teBase + i * 2;
    const l0 = u0 + 1;
    const u1 = u0 + 2;
    const l1 = u0 + 3;
    if (side === 1) {
      indices.push(u0, u1, l1);
      indices.push(u0, l1, l0);
    } else {
      indices.push(u0, l1, u1);
      indices.push(u0, l0, l1);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(positions), 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uvs), 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Generates an airfoiled, swept vertical stabilizer fin (symmetric airfoil tapering from root to tip).
 */
export function buildVerticalFinGeometry(chordSegments = 12): THREE.BufferGeometry {
  const levels = [
    { y: 2.38, leZ:  5.85, teZ: 12.95, halfThick: 0.62 }, // fuselage root fairing
    { y: 3.10, leZ:  6.50, teZ: 13.08, halfThick: 0.56 },
    { y: 5.50, leZ:  8.32, teZ: 13.52, halfThick: 0.44 },
    { y: 8.50, leZ: 10.48, teZ: 14.08, halfThick: 0.31 },
    { y: 11.15, leZ: 12.30, teZ: 14.56, halfThick: 0.22 },
  ];

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const nY = levels.length;

  const yMin = levels[0].y;
  const yMax = levels[nY - 1].y;
  const zMin = levels[0].leZ;
  const zMax = levels[nY - 1].teZ;

  const pushSide = (side: 1 | -1) => {
    const base = positions.length / 3;
    for (let i = 0; i < nY; i++) {
      const lv = levels[i];
      const chord = lv.teZ - lv.leZ;
      for (let j = 0; j <= chordSegments; j++) {
        const t = j / chordSegments;
        const z = lv.leZ + chord * t;
        // Normalized symmetric airfoil thickness tapering cleanly to trailing edge hinge
        const raw =
          0.2969 * Math.sqrt(t) -
          0.126 * t -
          0.3516 * t * t +
          0.2843 * t * t * t -
          0.1015 * t * t * t * t;
        const prof = Math.max(0.08, raw * 9.95);
        const x = side * lv.halfThick * prof;
        positions.push(x, lv.y, z);
        uvs.push((z - zMin) / (zMax - zMin), (lv.y - yMin) / (yMax - yMin));
      }
    }
    const row = chordSegments + 1;
    for (let i = 0; i < nY - 1; i++) {
      for (let j = 0; j < chordSegments; j++) {
        const a = base + i * row + j;
        const b = base + (i + 1) * row + j;
        const c = base + i * row + j + 1;
        const d = base + (i + 1) * row + j + 1;
        // +Y x +Z = +X (starboard outward)
        if (side === 1) {
          indices.push(a, b, d);
          indices.push(a, d, c);
        } else {
          indices.push(a, d, b);
          indices.push(a, c, d);
        }
      }
    }
  };

  pushSide(1);
  pushSide(-1);

  // Close top cap
  const topLv = levels[nY - 1];
  const topBase = positions.length / 3;
  const topChord = topLv.teZ - topLv.leZ;
  for (let j = 0; j <= chordSegments; j++) {
    const t = j / chordSegments;
    const z = topLv.leZ + topChord * t;
    const raw =
      0.2969 * Math.sqrt(t) -
      0.126 * t -
      0.3516 * t * t +
      0.2843 * t * t * t -
      0.1015 * t * t * t * t;
    const prof = Math.max(0.08, raw * 9.95);
    const hx = topLv.halfThick * prof;
    positions.push(hx, topLv.y, z);
    uvs.push(t, 0.99);
    positions.push(-hx, topLv.y, z);
    uvs.push(t, 0.99);
  }
  for (let j = 0; j < chordSegments; j++) {
    const r0 = topBase + j * 2;
    const l0 = r0 + 1;
    const r1 = r0 + 2;
    const l1 = r0 + 3;
    indices.push(r0, l1, r1);
    indices.push(r0, l0, l1);
  }

  // Close trailing edge face inside rudder hinge
  const teBase = positions.length / 3;
  for (let i = 0; i < nY; i++) {
    const lv = levels[i];
    const hx = lv.halfThick * 0.22;
    positions.push(hx, lv.y, lv.teZ);
    uvs.push(0.99, (lv.y - yMin) / (yMax - yMin));
    positions.push(-hx, lv.y, lv.teZ);
    uvs.push(0.99, (lv.y - yMin) / (yMax - yMin));
  }
  for (let i = 0; i < nY - 1; i++) {
    const r0 = teBase + i * 2;
    const l0 = r0 + 1;
    const r1 = r0 + 2;
    const l1 = r0 + 3;
    indices.push(r0, r1, l1);
    indices.push(r0, l1, l0);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(positions), 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uvs), 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Generates a streamlined teardrop OMS/RCS pod fairing curving smoothly from the upper fuselage
 * shoulders aft to its flat circular/oval thruster bulkhead.
 */
export function buildOmsPodGeometry(radialSegments = 20): THREE.BufferGeometry {
  const stations = [
    { z: -3.90, rx: 0.04, ry: 0.04, yOff: -0.58 },
    { z: -3.20, rx: 0.56, ry: 0.42, yOff: -0.42 },
    { z: -2.10, rx: 0.96, ry: 0.78, yOff: -0.18 },
    { z: -0.60, rx: 1.18, ry: 1.02, yOff: -0.02 },
    { z:  1.10, rx: 1.24, ry: 1.08, yOff:  0.04 },
    { z:  2.75, rx: 1.20, ry: 1.04, yOff:  0.02 },
    { z:  3.35, rx: 1.10, ry: 0.94, yOff: -0.02 },
    { z:  3.45, rx: 0.04, ry: 0.04, yOff: -0.02 },
  ];

  const ringCount = stations.length;
  const cols = radialSegments + 1;
  const positions = new Float32Array(ringCount * cols * 3);
  const uvs = new Float32Array(ringCount * cols * 2);
  const indices: number[] = [];

  for (let i = 0; i < ringCount; i++) {
    const st = stations[i];
    const v = i / (ringCount - 1);
    for (let j = 0; j < cols; j++) {
      const u = j / radialSegments;
      const theta = u * Math.PI * 2;
      const idx = i * cols + j;
      positions[idx * 3] = Math.sin(theta) * st.rx;
      positions[idx * 3 + 1] = -Math.cos(theta) * st.ry + st.yOff;
      positions[idx * 3 + 2] = st.z;
      uvs[idx * 2] = u;
      uvs[idx * 2 + 1] = v;
    }
  }

  for (let i = 0; i < ringCount - 1; i++) {
    for (let j = 0; j < radialSegments; j++) {
      const a = i * cols + j;
      const b = i * cols + j + 1;
      const c = (i + 1) * cols + j;
      const d = (i + 1) * cols + j + 1;
      indices.push(a, b, d);
      indices.push(a, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Top Y coordinate of paved runway surfaces across all landing sites (KSC, Edwards, White Sands).
 */
export const RUNWAY_SURFACE_Y = 0.14;

/**
 * Exact landing gear geometry metrics matching GEAR_HEIGHT_M = 4.2 in shuttlePhysics.ts
 * so bottom of tires sits flush on the runway surface with zero sinking or hovering.
 */
export const SHUTTLE_GEAR_METRICS = {
  targetGroundY: -4.2,
  nose: {
    pivotY: -1.78,
    pivotZ: -11.4,
    wheelRadius: 0.42,
    wheelOffsetX: 0.30,
    tireWidth: 0.24,
    get strutLength(): number {
      return this.pivotY - (SHUTTLE_GEAR_METRICS.targetGroundY + this.wheelRadius);
    },
  },
  main: {
    pivotX: 3.45,
    pivotY: -1.76,
    pivotZ: 6.8,
    wheelRadius: 0.56,
    wheelOffsetX: 0.44,
    tireWidth: 0.36,
    get strutLength(): number {
      return this.pivotY - (SHUTTLE_GEAR_METRICS.targetGroundY + this.wheelRadius);
    },
  },
} as const;

const GROUND_BLEND_ALT_M = 30;

function smoothstep01(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Computes the world-Y offset (relative to the Orbiter origin) of the lowest tread point
 * of each landing gear assembly under Three.js Euler(pitch, yaw, -roll, 'YXZ').
 * Pure scalar math matching shuttleModel.ts kinematics with zero allocations.
 */
export function computeGearBottomOffsetsY(
  pitch: number,
  roll: number,
  gearExtension: number
): { nose: number; mainLeft: number; mainRight: number; visible: boolean } {
  const gp = evaluateGearPose({ gearExtension });
  if (!gp.gearVisible) {
    const fallback = SHUTTLE_GEAR_METRICS.targetGroundY;
    return { nose: fallback, mainLeft: fallback, mainRight: fallback, visible: false };
  }

  const cp = Math.cos(pitch);
  const sp = Math.sin(pitch);
  const cr = Math.cos(roll);
  const sr = Math.sin(roll);

  // World-Y components of Orbiter body axes for Euler(pitch, yaw, -roll, 'YXZ')
  const rightY = -sr * cp;
  const upY = cr * cp;
  const aftY = -sp; // local +Z
  const radialProj = Math.sqrt(Math.max(0, 1 - rightY * rightY));
  const absRightY = Math.abs(rightY);

  const evalGear = (
    pivotX: number,
    pivotY: number,
    pivotZ: number,
    totalLen: number,
    wheelRadius: number,
    wheelOffsetX: number,
    tireWidth: number,
    strutAngleRad: number
  ): number => {
    const oleoTravelM = totalLen * 0.44 * 0.58;
    const compressY = (1 - gp.oleoExtension) * oleoTravelM;
    const effLen = totalLen - compressY;
    // leg.rotation.x = strutAngleRad rotates (0, -effLen, 0) forward (-Z)
    const wheelLocalY = pivotY - effLen * Math.cos(strutAngleRad);
    const wheelLocalZ = pivotZ - effLen * Math.sin(strutAngleRad);
    const centerY = pivotX * rightY + wheelLocalY * upY + wheelLocalZ * aftY;
    // Exact tread contact edge matching buildTireGeometry (±0.72 * halfWidth flat tread band)
    const treadHalfSpan = wheelOffsetX + tireWidth * 0.5 * 0.72;
    return centerY - wheelRadius * radialProj - treadHalfSpan * absRightY;
  };

  const noseM = SHUTTLE_GEAR_METRICS.nose;
  const mainM = SHUTTLE_GEAR_METRICS.main;
  const nose = evalGear(
    0,
    noseM.pivotY,
    noseM.pivotZ,
    noseM.strutLength,
    noseM.wheelRadius,
    noseM.wheelOffsetX,
    noseM.tireWidth,
    gp.noseStrutAngleRad
  );
  const mainLeft = evalGear(
    -mainM.pivotX,
    mainM.pivotY,
    mainM.pivotZ,
    mainM.strutLength,
    mainM.wheelRadius,
    mainM.wheelOffsetX,
    mainM.tireWidth,
    gp.mainStrutAngleRad
  );
  const mainRight = evalGear(
    mainM.pivotX,
    mainM.pivotY,
    mainM.pivotZ,
    mainM.strutLength,
    mainM.wheelRadius,
    mainM.wheelOffsetX,
    mainM.tireWidth,
    gp.mainStrutAngleRad
  );

  return { nose, mainLeft, mainRight, visible: true };
}

/**
 * Lowest landing-gear tire tread world-Y offset relative to the Orbiter origin.
 */
export function computeLowestGearOffsetY(
  pitch: number,
  roll: number,
  gearExtension: number
): number {
  const offsets = computeGearBottomOffsetsY(pitch, roll, gearExtension);
  if (!offsets.visible) return SHUTTLE_GEAR_METRICS.targetGroundY;
  return Math.min(offsets.nose, offsets.mainLeft, offsets.mainRight);
}

/**
 * Computes the rendered world-Y position for the Orbiter origin so that the lowest extended
 * landing-gear tire rests flush on the runway surface (RUNWAY_SURFACE_Y) at any pitch/roll angle
 * during touchdown, nose-high derotation, and rollout, blending smoothly back to physicsY aloft.
 */
export function computeOrbiterRenderY(params: {
  physicsY: number;
  pitch: number;
  roll: number;
  gearExtension: number;
  mainGearOnGround: boolean;
  groundY?: number;
}): number {
  const {
    physicsY,
    pitch,
    roll,
    gearExtension,
    mainGearOnGround,
    groundY = RUNWAY_SURFACE_Y,
  } = params;

  const levelGroundY = -SHUTTLE_GEAR_METRICS.targetGroundY; // 4.2m
  const offsets = computeGearBottomOffsetsY(pitch, roll, gearExtension);
  if (!offsets.visible) {
    return physicsY;
  }

  const lowestRelY = Math.min(offsets.nose, offsets.mainLeft, offsets.mainRight);
  const groundFlushY = groundY - lowestRelY;
  const altAboveDatum = Math.max(0, physicsY - levelGroundY);

  if (mainGearOnGround || altAboveDatum <= 0) {
    return groundFlushY;
  }
  if (altAboveDatum >= GROUND_BLEND_ALT_M) {
    return physicsY;
  }

  const w = 1 - smoothstep01(0, GROUND_BLEND_ALT_M, altAboveDatum);
  return physicsY + w * (groundFlushY - levelGroundY);
}
