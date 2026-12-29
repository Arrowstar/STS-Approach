import * as THREE from 'three';
import {
  KSC_LANDMARKS,
  KSC_MAP_DEPTH,
  KSC_MAP_MIN_X,
  KSC_MAP_MIN_Z,
  KSC_MAP_WIDTH,
  MAX_BREWER_CAUSEWAY_Z,
  NASA_CAUSEWAY_Z,
  getAtlanticBeachX,
  getIndianRiverBanks,
} from './kscLayout';

/**
 * Generates a paired 1024x1024 regional KSC night-lights emissive map aligned exactly
 * to kscLayout.ts coordinates:
 * - Titusville mainland street grids & sodium-vapor clusters west of Indian River
 * - Causeways, US-1, SR-3, SLF Towway, and Crawlerway lighting beads
 * - Warm shoreline light reflections along Indian River & Banana River
 * - Xenon floodlight campus aprons around VAB, OPF, LC-39A/B, and SLF Tower/MDD
 */
export function createKscNightLightsTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, size, size);

  const toPx = (wx: number, wz: number) => ({
    x: ((wx - KSC_MAP_MIN_X) / KSC_MAP_WIDTH) * size,
    y: ((wz - KSC_MAP_MIN_Z) / KSC_MAP_DEPTH) * size,
  });
  const metersToPx = (m: number) => (m / KSC_MAP_WIDTH) * size;

  // Deterministic PRNG for realistic organic Florida coastal settlement clusters
  let s = 2654435761;
  const rand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };

  // 1. Titusville Mainland urban glow + neighborhood amber sodium-vapor light grids
  ctx.save();
  for (let wz = -10500; wz <= 11500; wz += 240) {
    const ir = getIndianRiverBanks(wz);
    const coastX = ir.westBankX - 180;
    for (let wx = coastX - 6500; wx <= coastX; wx += 260) {
      if (wx < KSC_MAP_MIN_X + 200) continue;
      // Stronger urban density near the riverfront & causeway intersections
      const nearCoast = Math.exp(-Math.pow((coastX - wx) / 2800, 2));
      const nearNasa = Math.exp(-Math.pow((wz - NASA_CAUSEWAY_Z) / 2600, 2));
      const nearMax = Math.exp(-Math.pow((wz - MAX_BREWER_CAUSEWAY_Z) / 2400, 2));
      const density = 0.28 + nearCoast * 0.42 + (nearNasa + nearMax) * 0.35;
      if (rand() > density) continue;

      const jitterX = (rand() - 0.5) * 140;
      const jitterZ = (rand() - 0.5) * 140;
      const p = toPx(wx + jitterX, wz + jitterZ);
      const r = 1.6 + rand() * 3.8 + nearNasa * 1.4;
      const isCoolLed = rand() > 0.78;
      const grad = ctx.createRadialGradient(p.x, p.y, 0.2, p.x, p.y, r);
      if (isCoolLed) {
        grad.addColorStop(0, 'rgba(220, 236, 255, 0.92)');
        grad.addColorStop(0.45, 'rgba(130, 175, 235, 0.34)');
        grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      } else {
        grad.addColorStop(0, 'rgba(255, 210, 130, 0.95)');
        grad.addColorStop(0.45, 'rgba(240, 140, 52, 0.38)');
        grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      }
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fill();

      // Subtle waterfront reflection shimmer stretching east onto Indian River Lagoon
      if (coastX - wx < 520 && rand() < 0.48) {
        const refP = toPx(ir.westBankX + 80 + rand() * 340, wz + jitterZ);
        const refGrad = ctx.createRadialGradient(refP.x, refP.y, 0.2, refP.x, refP.y, 5.5);
        refGrad.addColorStop(0, 'rgba(255, 175, 92, 0.22)');
        refGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = refGrad;
        ctx.beginPath();
        ctx.arc(refP.x, refP.y, 5.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // 2. Subtle Cape Canaveral beach/barrier island distant coastal lights south-east
  for (let wz = -11500; wz <= -4600; wz += 420) {
    const bx = getAtlanticBeachX(wz);
    for (let ox = -680; ox <= -220; ox += 220) {
      if (rand() < 0.42) {
        const p = toPx(bx + ox + (rand() - 0.5) * 80, wz + (rand() - 0.5) * 140);
        const grad = ctx.createRadialGradient(p.x, p.y, 0.2, p.x, p.y, 3.2);
        grad.addColorStop(0, 'rgba(255, 204, 128, 0.65)');
        grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // 3. Helper for glowing highway / causeway lines + individual streetlight beads
  const drawLitRoad = (
    pts: Array<[number, number]>,
    glowWidthM: number,
    beadSpacingM: number,
    colorCore: string,
    colorGlow: string
  ) => {
    ctx.save();
    ctx.strokeStyle = colorGlow;
    ctx.lineWidth = Math.max(1.8, metersToPx(glowWidthM));
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    pts.forEach(([wx, wz], i) => {
      const p = toPx(wx, wz);
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.stroke();

    // Crisp individual streetlight nodes along segments
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i];
      const [bx, bz] = pts[i + 1];
      const segLen = Math.hypot(bx - ax, bz - az);
      const steps = Math.max(2, Math.floor(segLen / beadSpacingM));
      for (let k = 0; k <= steps; k++) {
        const t = k / steps;
        const p = toPx(ax + (bx - ax) * t, az + (bz - az) * t);
        const grad = ctx.createRadialGradient(p.x, p.y, 0.1, p.x, p.y, 2.6);
        grad.addColorStop(0, colorCore);
        grad.addColorStop(0.5, colorGlow);
        grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 2.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  };

  // US-1 Coastal Highway (bright amber corridor)
  drawLitRoad(
    [
      [-5400, -12000],
      [-5150, -6000],
      [-4950, 0],
      [-5250, 6000],
      [-5600, 14000],
    ],
    95,
    240,
    'rgba(255, 226, 165, 0.96)',
    'rgba(245, 152, 58, 0.34)'
  );

  // SR-3 / Kennedy Parkway spine
  drawLitRoad(
    [
      [1350, -12000],
      [1220, -4900],
      [1080, -2400],
      [920, 1000],
      [820, 5200],
      [650, 12000],
    ],
    65,
    310,
    'rgba(255, 214, 142, 0.85)',
    'rgba(220, 132, 48, 0.25)'
  );

  // NASA Causeway & Max Brewer Causeway glowing across Indian River Lagoon
  drawLitRoad(
    [
      [-6200, NASA_CAUSEWAY_Z],
      [2400, NASA_CAUSEWAY_Z],
    ],
    105,
    190,
    'rgba(255, 232, 175, 0.98)',
    'rgba(248, 164, 68, 0.4)'
  );
  drawLitRoad(
    [
      [-6800, MAX_BREWER_CAUSEWAY_Z],
      [900, MAX_BREWER_CAUSEWAY_Z],
    ],
    90,
    200,
    'rgba(255, 228, 168, 0.95)',
    'rgba(242, 156, 60, 0.36)'
  );

  // SLF Towway linking MDD apron around Runway 15 south to OPF/VAB (cool industrial floodlamps)
  drawLitRoad(
    [
      [-210, -2420],
      [-440, -2950],
      [-440, -3720],
      [480, -3720],
      [1180, -3180],
      [2290, -2920],
    ],
    64,
    240,
    'rgba(220, 236, 255, 0.72)',
    'rgba(120, 170, 230, 0.22)'
  );

  // Twin Crawlerway subtle security lighting
  drawLitRoad(
    [
      [2780, -3150],
      [3680, -3150],
      [4720, -3650],
    ],
    80,
    260,
    'rgba(226, 238, 255, 0.55)',
    'rgba(130, 175, 220, 0.16)'
  );
  drawLitRoad(
    [
      [3680, -3150],
      [4460, -1450],
    ],
    80,
    260,
    'rgba(226, 238, 255, 0.55)',
    'rgba(130, 175, 220, 0.16)'
  );

  // 4. Floodlit KSC Operational Aprons (VAB, OPF, LCC, LC-39A/B, SLF Campus)
  const paintApronGlow = (wx: number, wz: number, radiusM: number, inner: string, mid: string) => {
    const p = toPx(wx, wz);
    const pr = Math.max(4, metersToPx(radiusM));
    const grad = ctx.createRadialGradient(p.x, p.y, 1, p.x, p.y, pr);
    grad.addColorStop(0, inner);
    grad.addColorStop(0.42, mid);
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(p.x, p.y, pr, 0, Math.PI * 2);
    ctx.fill();
  };

  paintApronGlow(KSC_LANDMARKS.vab.x, KSC_LANDMARKS.vab.z, 540, 'rgba(235, 244, 255, 0.92)', 'rgba(165, 200, 245, 0.34)');
  paintApronGlow(KSC_LANDMARKS.lcc.x, KSC_LANDMARKS.lcc.z, 260, 'rgba(255, 232, 185, 0.85)', 'rgba(240, 175, 95, 0.32)');
  paintApronGlow(KSC_LANDMARKS.opf.x, KSC_LANDMARKS.opf.z, 360, 'rgba(230, 242, 255, 0.8)', 'rgba(150, 185, 235, 0.28)');
  paintApronGlow(KSC_LANDMARKS.lc39a.x, KSC_LANDMARKS.lc39a.z, 460, 'rgba(235, 245, 255, 0.96)', 'rgba(170, 210, 255, 0.36)');
  paintApronGlow(KSC_LANDMARKS.lc39b.x, KSC_LANDMARKS.lc39b.z, 460, 'rgba(235, 245, 255, 0.96)', 'rgba(170, 210, 255, 0.36)');
  paintApronGlow(KSC_LANDMARKS.slfTower.x, KSC_LANDMARKS.slfTower.z, 280, 'rgba(255, 234, 195, 0.88)', 'rgba(225, 172, 100, 0.32)');
  paintApronGlow(KSC_LANDMARKS.mdd.x, KSC_LANDMARKS.mdd.z, 340, 'rgba(225, 240, 255, 0.88)', 'rgba(155, 195, 245, 0.32)');

  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = anisotropy;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Soft HDR-style radial glow halo sprite for runway lights, ALS strobes, PAPI banks & streetlamps.
 */
export function createLightHaloTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const half = size / 2;
  const g = ctx.createRadialGradient(half, half, 0, half, half, half);
  g.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
  g.addColorStop(0.14, 'rgba(255, 255, 255, 0.88)');
  g.addColorStop(0.36, 'rgba(255, 255, 255, 0.28)');
  g.addColorStop(0.68, 'rgba(255, 255, 255, 0.06)');
  g.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Soft ground-illumination light pool texture used on Runway 15 concrete, aprons, and road pools.
 */
export function createLightPoolTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const half = size / 2;
  const g = ctx.createRadialGradient(half, half, 0, half, half, half);
  g.addColorStop(0.0, 'rgba(255, 255, 255, 0.88)');
  g.addColorStop(0.28, 'rgba(255, 255, 255, 0.42)');
  g.addColorStop(0.62, 'rgba(255, 255, 255, 0.11)');
  g.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Crisp illuminated office/tower window grid texture (mapped as emissiveMap at dusk/night/dawn).
 */
export function createWindowEmissiveTexture(rows = 4, cols = 12, seedOffset = 7): THREE.CanvasTexture {
  const w = 256;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#060a10';
  ctx.fillRect(0, 0, w, h);

  let s = (9973 + seedOffset * 4099) >>> 0;
  const rand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };

  const padX = 4;
  const padY = 6;
  const cw = w / cols;
  const ch = h / rows;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (rand() < 0.22) continue; // realistic dark unoccupied offices
      const warm = rand() > 0.35;
      const lum = 0.58 + rand() * 0.42;
      ctx.fillStyle = warm
        ? `rgba(${Math.round(255 * lum)}, ${Math.round(212 * lum)}, ${Math.round(138 * lum)}, 1)`
        : `rgba(${Math.round(175 * lum)}, ${Math.round(220 * lum)}, ${Math.round(255 * lum)}, 1)`;
      ctx.fillRect(c * cw + padX, r * ch + padY, Math.max(2, cw - padX * 2), Math.max(2, ch - padY * 2));
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}
