import * as THREE from 'three';
import {
  EDWARDS_MAP_DEPTH,
  EDWARDS_MAP_MIN_X,
  EDWARDS_MAP_MIN_Z,
  EDWARDS_MAP_WIDTH,
  type EdwardsVariant,
  fbm2,
  getCompassRoseCenter,
  getEdwardsTerrainHeightWithSdf,
  isInsideEdwardsRunwayClearZone,
  rogersLakebedSdfMaster,
  rosamondLakebedSdfMaster,
  worldToMaster,
} from './edwardsLayout';

function applyTexDefaults(
  tex: THREE.CanvasTexture,
  anisotropy: number,
  isColor: boolean
): THREE.CanvasTexture {
  tex.anisotropy = anisotropy;
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates high-resolution regional Mojave Desert / Edwards AFB / Rogers Dry Lakebed
 * satellite albedo + PBR roughness + subtle night lights emissive map.
 */
export function createEdwardsRegionalTextures(
  variant: EdwardsVariant,
  anisotropy: number
): {
  groundMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  nightLightsMap: THREE.CanvasTexture;
} {
  const w = 1024;
  const h = 1024;

  const colCanvas = document.createElement('canvas');
  colCanvas.width = w;
  colCanvas.height = h;
  const colCtx = colCanvas.getContext('2d')!;
  const colImg = colCtx.createImageData(w, h);
  const cd = colImg.data;

  const rghCanvas = document.createElement('canvas');
  rghCanvas.width = w;
  rghCanvas.height = h;
  const rghCtx = rghCanvas.getContext('2d')!;
  const rghImg = rghCtx.createImageData(w, h);
  const rd = rghImg.data;

  // Pass 1: Precompute smooth macro fields on a 256×256 grid (bilinearly sampled to full 1024×1024!)
  const gw = 256;
  const gh = 256;
  const elevGrid = new Float32Array(gw * gh);
  const rogersGrid = new Float32Array(gw * gh);
  const rosamondGrid = new Float32Array(gw * gh);
  const n1Grid = new Float32Array(gw * gh);
  const gStepX = EDWARDS_MAP_WIDTH / (gw - 1);
  const gStepZ = EDWARDS_MAP_DEPTH / (gh - 1);
  for (let gy = 0; gy < gh; gy++) {
    const wz = EDWARDS_MAP_MIN_Z + gy * gStepZ;
    const rowOff = gy * gw;
    for (let gx = 0; gx < gw; gx++) {
      const wx = EDWARDS_MAP_MIN_X + gx * gStepX;
      const { mx, mz } = worldToMaster(wx, wz, variant);
      const rogers = rogersLakebedSdfMaster(mx, mz);
      const gIdx = rowOff + gx;
      rogersGrid[gIdx] = rogers;
      rosamondGrid[gIdx] = rogers >= 0.05 ? rosamondLakebedSdfMaster(mx, mz) : 1;
      elevGrid[gIdx] = getEdwardsTerrainHeightWithSdf(wx, wz, mx, mz, rogers);
      n1Grid[gIdx] = fbm2(wx * 0.00045 + 3.1, wz * 0.00045 + 1.9, 3);
    }
  }

  // Pass 2: Shade full 1024×1024 albedo + roughness using bilinear macro lookup & crisp pixel micro-detail
  const stepX = EDWARDS_MAP_WIDTH / (w - 1);
  const stepZ = EDWARDS_MAP_DEPTH / (h - 1);
  const bilerp = (g: Float32Array, i00: number, i10: number, i01: number, i11: number, fx: number, fy: number) =>
    (g[i00] * (1 - fx) + g[i10] * fx) * (1 - fy) + (g[i01] * (1 - fx) + g[i11] * fx) * fy;

  for (let py = 0; py < h; py++) {
    const wz = EDWARDS_MAP_MIN_Z + py * stepZ;
    const gyf = (py / (h - 1)) * (gh - 1);
    const gy0 = gyf | 0;
    const fy = gyf - gy0;
    const gy1 = gy0 < gh - 1 ? gy0 + 1 : gy0;
    const gRow0 = gy0 * gw;
    const gRow1 = gy1 * gw;
    const rowOff = py * w;
    for (let px = 0; px < w; px++) {
      const wx = EDWARDS_MAP_MIN_X + px * stepX;
      const gxf = (px / (w - 1)) * (gw - 1);
      const gx0 = gxf | 0;
      const fx = gxf - gx0;
      const gx1 = gx0 < gw - 1 ? gx0 + 1 : gx0;
      const i00 = gRow0 + gx0;
      const i10 = gRow0 + gx1;
      const i01 = gRow1 + gx0;
      const i11 = gRow1 + gx1;

      const rogers = bilerp(rogersGrid, i00, i10, i01, i11, fx, fy);
      const elev = bilerp(elevGrid, i00, i10, i01, i11, fx, fy);
      const n1 = bilerp(n1Grid, i00, i10, i01, i11, fx, fy);

      let surf: 'cleared' | 'playa' | 'alkali' | 'apron' | 'rocky' | 'alluvial' | 'desert';
      if (isInsideEdwardsRunwayClearZone(wx, wz, variant)) {
        surf = 'cleared';
      } else if (rogers < -0.05) {
        surf = 'playa';
      } else if (rogers < 0.05) {
        surf = 'alkali';
      } else {
        const rosamond = bilerp(rosamondGrid, i00, i10, i01, i11, fx, fy);
        if (rosamond < -0.05) {
          surf = 'playa';
        } else if (rosamond < 0.06) {
          surf = 'alkali';
        } else {
          const { mx, mz } = worldToMaster(wx, wz, variant);
          if (mx > -1080 && mx < -140 && mz > -3600 && mz < -600) {
            surf = 'apron';
          } else if (elev > 42) {
            surf = 'rocky';
          } else if (elev > 6) {
            surf = 'alluvial';
          } else {
            surf = 'desert';
          }
        }
      }

      const n2 = fbm2(wx * 0.0022 + 9.2, wz * 0.0022 - 5.4, 2);
      const grain = (n1 - 0.5) * 26 + (n2 - 0.5) * 14;

      let r = 166;
      let g = 140;
      let b = 104;
      let rgh = 242;

      switch (surf) {
        case 'playa': {
          const crack = Math.abs(fbm2(wx * 0.0042 + 1.1, wz * 0.0042 - 3.7, 2) - 0.5);
          const crackDim = crack < 0.03 ? (0.03 - crack) * 280 : 0;
          const clayVar = (n1 - 0.5) * 22 + (n2 - 0.5) * 14 - crackDim;
          r = 206 + clayVar;
          g = 185 + clayVar * 0.92;
          b = 146 + clayVar * 0.84;
          rgh = 208 + Math.round((n2 - 0.5) * 24);
          break;
        }
        case 'alkali': {
          const saltVar = (n2 - 0.5) * 20;
          r = 219 + saltVar;
          g = 205 + saltVar;
          b = 174 + saltVar;
          rgh = 222;
          break;
        }
        case 'apron': {
          const joint = ((Math.floor(wx / 48) + Math.floor(wz / 48)) % 2) * 5;
          r = 96 + grain * 0.4 + joint;
          g = 94 + grain * 0.4 + joint;
          b = 88 + grain * 0.36 + joint;
          rgh = 214;
          break;
        }
        case 'cleared': {
          r = 158 + grain * 0.65;
          g = 135 + grain * 0.58;
          b = 100 + grain * 0.5;
          rgh = 236;
          break;
        }
        case 'rocky': {
          const rockVar = fbm2(wx * 0.00095 - 2.3, wz * 0.00095 + 6.1, 3);
          const ridgeMask = Math.min(1, elev / 520);
          const rustPatch = Math.max(0, n1 - 0.46) * 48;
          const darkBasalt = Math.max(0, 0.5 - rockVar) * 56;
          r = 122 + grain * 0.9 + rustPatch - darkBasalt - ridgeMask * 18;
          g = 96 + grain * 0.78 + rustPatch * 0.42 - darkBasalt * 0.85 - ridgeMask * 16;
          b = 76 + grain * 0.64 + rustPatch * 0.2 - darkBasalt * 0.65 - ridgeMask * 6;
          rgh = 248;
          break;
        }
        case 'alluvial': {
          const wash = Math.abs(fbm2(wx * 0.0014 + n1 * 0.4, wz * 0.0014 + n1 * 0.4, 2) - 0.5);
          const washDark = wash < 0.045 ? (0.045 - wash) * 260 : 0;
          r = 144 + grain * 0.88 - washDark;
          g = 116 + grain * 0.78 - washDark * 0.85;
          b = 84 + grain * 0.66 - washDark * 0.72;
          rgh = 245;
          break;
        }
        case 'desert':
        default: {
          const scrubPatch = n2 > 0.48 ? (n2 - 0.48) * 78 : 0;
          const micro = (n1 - 0.5) * 18;
          r = 142 + grain * 0.75 + micro - scrubPatch * 0.82;
          g = 116 + grain * 0.68 + micro * 0.85 - scrubPatch * 0.56;
          b = 80 + grain * 0.56 + micro * 0.7 - scrubPatch * 0.68;
          rgh = 246;
          break;
        }
      }

      if (elev > 1.5) {
        const slopeX = (elevGrid[i10] - elevGrid[i00]) / gStepX;
        const slopeZ = (elevGrid[i01] - elevGrid[i00]) / gStepZ;
        const ndl = slopeX * -0.58 + slopeZ * -0.42;
        const shade = Math.max(-44, Math.min(36, ndl * 115));
        r += shade;
        g += shade * 0.94;
        b += shade * (shade < 0 ? 0.72 : 0.84);
      }

      const idx = (rowOff + px) * 4;
      cd[idx] = Math.max(0, Math.min(255, r));
      cd[idx + 1] = Math.max(0, Math.min(255, g));
      cd[idx + 2] = Math.max(0, Math.min(255, b));
      cd[idx + 3] = 255;

      rd[idx] = rgh;
      rd[idx + 1] = rgh;
      rd[idx + 2] = rgh;
      rd[idx + 3] = 255;
    }
  }
  colCtx.putImageData(colImg, 0, 0);
  rghCtx.putImageData(rghImg, 0, 0);

  // Faint desert wash channels & Antelope Valley unpaved tracks
  colCtx.save();
  colCtx.strokeStyle = 'rgba(130, 108, 78, 0.24)';
  colCtx.lineWidth = 2;
  for (let i = 0; i < 16; i++) {
    const sx = (i / 16) * w;
    colCtx.beginPath();
    colCtx.moveTo(sx, 0);
    colCtx.quadraticCurveTo(sx + Math.sin(i * 1.9) * 90, h * 0.5, sx + Math.cos(i * 1.1) * 140, h);
    colCtx.stroke();
  }
  colCtx.restore();

  // Night lights emissive texture: Edwards Base flightline, Rosamond Blvd & Lancaster/Mojave highway glow
  const nCanvas = document.createElement('canvas');
  nCanvas.width = 512;
  nCanvas.height = 512;
  const nCtx = nCanvas.getContext('2d')!;
  nCtx.fillStyle = '#000000';
  nCtx.fillRect(0, 0, 512, 512);

  const worldToNight = (wx: number, wz: number): [number, number] => [
    ((wx - EDWARDS_MAP_MIN_X) / EDWARDS_MAP_WIDTH) * 512,
    ((wz - EDWARDS_MAP_MIN_Z) / EDWARDS_MAP_DEPTH) * 512,
  ];

  // Warm sodium clusters for distant desert communities (west/southwest Antelope Valley)
  const clusters: Array<[number, number, number, string]> = [
    [-11200, -5400, 46, 'rgba(255, 190, 96, 0.42)'], // Lancaster/Palmdale glow
    [-10600, 4800, 32, 'rgba(255, 186, 98, 0.36)'], // Mojave town
    [-4200, -1800, 22, 'rgba(255, 206, 126, 0.34)'], // Edwards base housing
    [-1450, -2100, 16, 'rgba(205, 226, 255, 0.48)'], // Main base ramp / NASA Armstrong
  ];
  for (const [cx, cz, rad, color] of clusters) {
    const [nx, ny] = worldToNight(cx, cz);
    const grad = nCtx.createRadialGradient(nx, ny, 0, nx, ny, rad);
    grad.addColorStop(0, color);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    nCtx.fillStyle = grad;
    nCtx.beginPath();
    nCtx.arc(nx, ny, rad, 0, Math.PI * 2);
    nCtx.fill();
  }

  // Subtle desert highway sodium lines
  nCtx.strokeStyle = 'rgba(255, 188, 92, 0.28)';
  nCtx.lineWidth = 1.4;
  const drawRoad = (ax: number, az: number, bx: number, bz: number) => {
    const [x0, y0] = worldToNight(ax, az);
    const [x1, y1] = worldToNight(bx, bz);
    nCtx.beginPath();
    nCtx.moveTo(x0, y0);
    nCtx.lineTo(x1, y1);
    nCtx.stroke();
  };
  drawRoad(-15000, -1600, -700, -1600); // Rosamond Blvd
  drawRoad(-9800, -14000, -9800, 18000); // Hwy 14 corridor

  // Bake subtle compass rose hint directly into color map under the crisp 3D overlay
  const rose = getCompassRoseCenter(variant);
  const rx = ((rose.x - EDWARDS_MAP_MIN_X) / EDWARDS_MAP_WIDTH) * w;
  const ry = ((rose.z - EDWARDS_MAP_MIN_Z) / EDWARDS_MAP_DEPTH) * h;
  colCtx.save();
  colCtx.strokeStyle = 'rgba(54, 46, 36, 0.25)';
  colCtx.lineWidth = 2;
  colCtx.beginPath();
  colCtx.arc(rx, ry, 20, 0, Math.PI * 2);
  colCtx.stroke();
  colCtx.restore();

  return {
    groundMap: applyTexDefaults(new THREE.CanvasTexture(colCanvas), anisotropy, true),
    roughnessMap: applyTexDefaults(new THREE.CanvasTexture(rghCanvas), anisotropy, false),
    nightLightsMap: applyTexDefaults(new THREE.CanvasTexture(nCanvas), anisotropy, true),
  };
}

/**
 * Generates crisp Edwards AFB Runway 22/04 grooved concrete texture with real "22" / "04" numerals.
 */
export function createEdwardsConcreteRunwayTexture(anisotropy: number): THREE.CanvasTexture {
  const w = 512;
  const h = 2048;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Weathered Mojave concrete (darker charcoal tone gives crisp contrast against pale dry lakebed)
  ctx.fillStyle = '#484540';
  ctx.fillRect(0, 0, w, h);

  // Subtle weathered concrete slabs & grooves
  for (let i = 0; i < 1600; i++) {
    const x = Math.random() * w;
    const y = Math.random() * h;
    const s = 82 + Math.floor(Math.random() * 24);
    ctx.fillStyle = `rgba(${s + 4}, ${s}, ${s - 6}, 0.22)`;
    ctx.fillRect(x, y, 2 + Math.random() * 4, 22 + Math.random() * 70);
  }

  // Rubber touchdown streaks
  for (let i = 0; i < 210; i++) {
    const isRight = Math.random() > 0.5;
    const cx = w * (isRight ? 0.54 : 0.46) + (Math.random() - 0.5) * 44;
    const cy = h * 0.1 + Math.random() * h * 0.25;
    ctx.fillStyle = `rgba(22, 20, 18, ${0.14 + Math.random() * 0.24})`;
    ctx.fillRect(cx, cy, 3 + Math.random() * 5, 45 + Math.random() * 130);
  }

  // Edge stripes
  ctx.fillStyle = '#f3f1ea';
  ctx.fillRect(14, 0, 7, h);
  ctx.fillRect(w - 21, 0, 7, h);

  const drawEnd = (isNear: boolean, num: string) => {
    const baseY = isNear ? h - 22 : 22;
    const dir = isNear ? -1 : 1;
    ctx.fillStyle = '#f5f4ee';
    const keyCount = 14;
    const step = (w - 68) / keyCount;
    for (let i = 0; i < keyCount; i++) {
      if (i === 6 || i === 7) continue;
      ctx.fillRect(34 + i * step + 4, isNear ? baseY - 62 : baseY, step - 9, 62);
    }
    ctx.save();
    ctx.translate(w / 2, isNear ? h - 148 : 148);
    if (!isNear) ctx.rotate(Math.PI);
    ctx.font = 'bold 96px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(num, 0, 0);
    ctx.restore();

    const aimY = isNear ? h - 285 : 285;
    ctx.fillRect(w * 0.23, aimY - 22, 46, 44);
    ctx.fillRect(w * 0.77 - 46, aimY - 22, 46, 44);
    for (let j = 1; j <= 3; j++) {
      const yp = aimY + dir * j * 82;
      ctx.fillRect(w * 0.26, yp - 14, 14, 28);
      ctx.fillRect(w * 0.29, yp - 14, 14, 28);
      ctx.fillRect(w * 0.74 - 14, yp - 14, 14, 28);
      ctx.fillRect(w * 0.71 - 14, yp - 14, 14, 28);
    }
  };
  drawEnd(true, '22');
  drawEnd(false, '04');

  // Centerline dashes
  ctx.fillStyle = '#f5f4ee';
  const count = 46;
  const span = h - 420;
  for (let i = 0; i < count; i++) {
    ctx.fillRect(w / 2 - 4, 210 + i * (span / count), 8, (span / count) * 0.56);
  }

  return applyTexDefaults(new THREE.CanvasTexture(canvas), anisotropy, true);
}

/**
 * Generates authentic Rogers Dry Lakebed runway strip texture: pale cracked Mojave clay
 * with iconic high-contrast dark charcoal painted border lines, tire tracks, and bold "17" / "35".
 */
export function createLakebedRunwayTexture(
  anisotropy: number,
  nearLabel = '17',
  farLabel = '35',
  transparentOutside = true
): THREE.CanvasTexture {
  const w = 512;
  const h = 2048;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  if (transparentOutside) {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(202, 182, 148, 0.72)';
    ctx.fillRect(0, 0, w, h);
  } else {
    ctx.fillStyle = '#c9b592';
    ctx.fillRect(0, 0, w, h);
  }

  // Subtle clay cracking & tire dust tracks down the centerline
  for (let i = 0; i < 900; i++) {
    const x = Math.random() * w;
    const y = Math.random() * h;
    ctx.fillStyle = `rgba(148, 126, 94, ${0.12 + Math.random() * 0.16})`;
    ctx.fillRect(x, y, 2 + Math.random() * 6, 12 + Math.random() * 55);
  }

  // Iconic thick black/charcoal painted boundary borders (visible from orbit!)
  ctx.fillStyle = '#262421';
  ctx.fillRect(8, 0, 14, h);
  ctx.fillRect(w - 22, 0, 14, h);

  // Subtle inner bright lime-white edge accent
  ctx.fillStyle = 'rgba(248, 246, 238, 0.7)';
  ctx.fillRect(24, 0, 4, h);
  ctx.fillRect(w - 28, 0, 4, h);

  // Dark centerline dashes (black paint contrasts sharply on pale tan lakebed clay)
  ctx.fillStyle = '#262421';
  const count = 44;
  const span = h - 420;
  for (let i = 0; i < count; i++) {
    ctx.fillRect(w / 2 - 5, 210 + i * (span / count), 10, (span / count) * 0.52);
  }

  const drawLabel = (isNear: boolean, txt: string) => {
    ctx.save();
    ctx.translate(w / 2, isNear ? h - 140 : 140);
    if (!isNear) ctx.rotate(Math.PI);
    ctx.fillStyle = '#24221f';
    ctx.font = 'bold 104px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(txt, 0, 0);
    ctx.restore();

    // Bold black threshold block bar
    ctx.fillStyle = '#24221f';
    const ty = isNear ? h - 46 : 24;
    ctx.fillRect(26, ty, w - 52, 22);
    // Bold aimpoint boxes
    const ay = isNear ? h - 300 : 300;
    ctx.fillRect(w * 0.22, ay - 20, 44, 40);
    ctx.fillRect(w * 0.78 - 44, ay - 20, 44, 40);
  };
  drawLabel(true, nearLabel);
  drawLabel(false, farLabel);

  return applyTexDefaults(new THREE.CanvasTexture(canvas), anisotropy, true);
}

/**
 * Generates the iconic ~1.2 km painted Compass Rose on Rogers Dry Lakebed.
 */
export function createCompassRoseTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  const cx = size / 2;
  const cy = size / 2;
  const rOuter = size * 0.45;
  const rInner = size * 0.14;

  // Outer charcoal ring
  ctx.strokeStyle = 'rgba(34, 31, 27, 0.82)';
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.arc(cx, cy, rOuter, 0, Math.PI * 2);
  ctx.stroke();

  // Middle degree ring
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(cx, cy, rOuter * 0.86, 0, Math.PI * 2);
  ctx.stroke();

  // 360/10-degree radial ticks
  for (let d = 0; d < 360; d += 10) {
    const a = (d - 90) * (Math.PI / 180);
    const isMajor = d % 30 === 0;
    const r0 = isMajor ? rOuter * 0.76 : rOuter * 0.86;
    ctx.strokeStyle = 'rgba(34, 31, 27, 0.78)';
    ctx.lineWidth = isMajor ? 7 : 3;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
    ctx.lineTo(cx + Math.cos(a) * rOuter, cy + Math.sin(a) * rOuter);
    ctx.stroke();

    if (isMajor) {
      ctx.save();
      ctx.translate(cx + Math.cos(a) * (rOuter * 0.65), cy + Math.sin(a) * (rOuter * 0.65));
      ctx.rotate(a + Math.PI / 2);
      ctx.fillStyle = 'rgba(34, 31, 27, 0.84)';
      ctx.font = 'bold 34px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(d === 0 ? 'N' : d === 90 ? 'E' : d === 180 ? 'S' : d === 270 ? 'W' : String(d / 10), 0, 0);
      ctx.restore();
    }
  }

  // Cardinal 4-point star inside compass rose
  ctx.fillStyle = 'rgba(34, 31, 27, 0.78)';
  for (let k = 0; k < 4; k++) {
    const a = k * (Math.PI / 2);
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * rOuter * 0.54, cy + Math.sin(a) * rOuter * 0.54);
    ctx.lineTo(cx + Math.cos(a + 0.25) * rInner, cy + Math.sin(a + 0.25) * rInner);
    ctx.lineTo(cx + Math.cos(a - 0.25) * rInner, cy + Math.sin(a - 0.25) * rInner);
    ctx.closePath();
    ctx.fill();
  }

  // Center ring
  ctx.fillStyle = 'rgba(210, 192, 158, 0.8)';
  ctx.beginPath();
  ctx.arc(cx, cy, rInner * 0.55, 0, Math.PI * 2);
  ctx.fill();

  return applyTexDefaults(new THREE.CanvasTexture(canvas), anisotropy, true);
}
