import * as THREE from 'three';
import { fbm2 } from './edwardsLayout';
import {
  WSSH_MAP_DEPTH,
  WSSH_MAP_MIN_X,
  WSSH_MAP_MIN_Z,
  WSSH_MAP_WIDTH,
  alkaliFlatSdf,
  getWhiteSandsTerrainHeightWithSdf,
  gypsumDuneFieldSdf,
  isInsideWsshRunwayClearZone,
  lakeLuceroSdf,
} from './whiteSandsLayout';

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
 * Generates high-resolution Tularosa Basin / White Sands regional albedo, PBR roughness,
 * metalness (for glistening Lake Lucero mineral salt crust), and subtle night emissive map.
 */
export function createWhiteSandsRegionalTextures(anisotropy: number): {
  groundMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  metalnessMap: THREE.CanvasTexture;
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

  const metCanvas = document.createElement('canvas');
  metCanvas.width = w;
  metCanvas.height = h;
  const metCtx = metCanvas.getContext('2d')!;
  const metImg = metCtx.createImageData(w, h);
  const md = metImg.data;

  // Pass 1: Precompute smooth macro fields on a 256×256 grid (bilinearly sampled to full 1024×1024!)
  const gw = 256;
  const gh = 256;
  const elevGrid = new Float32Array(gw * gh);
  const luceroGrid = new Float32Array(gw * gh);
  const duneGrid = new Float32Array(gw * gh);
  const alkaliGrid = new Float32Array(gw * gh);
  const n1Grid = new Float32Array(gw * gh);
  const warpGrid = new Float32Array(gw * gh);
  const gStepX = WSSH_MAP_WIDTH / (gw - 1);
  const gStepZ = WSSH_MAP_DEPTH / (gh - 1);
  for (let gy = 0; gy < gh; gy++) {
    const wz = WSSH_MAP_MIN_Z + gy * gStepZ;
    const rowOff = gy * gw;
    for (let gx = 0; gx < gw; gx++) {
      const wx = WSSH_MAP_MIN_X + gx * gStepX;
      const lucero = lakeLuceroSdf(wx, wz);
      const dune = wx < -1150 ? gypsumDuneFieldSdf(wx, wz) : 1;
      const gIdx = rowOff + gx;
      luceroGrid[gIdx] = lucero;
      duneGrid[gIdx] = dune;
      alkaliGrid[gIdx] = lucero >= 0 && dune >= 0 ? alkaliFlatSdf(wx, wz) : 1;
      elevGrid[gIdx] = getWhiteSandsTerrainHeightWithSdf(wx, wz, dune, lucero);
      n1Grid[gIdx] = fbm2(wx * 0.00048 + 1.3, wz * 0.00048 + 4.9, 3);
      warpGrid[gIdx] = dune < 0.08 && wx < -1150 ? fbm2(wx * 0.00075, wz * 0.00075, 2) * 1800 : 0;
    }
  }

  // Pass 2: Shade full 1024×1024 albedo + roughness + metalness using bilinear macro lookup & crisp pixel detail
  const stepX = WSSH_MAP_WIDTH / (w - 1);
  const stepZ = WSSH_MAP_DEPTH / (h - 1);
  const bilerp = (g: Float32Array, i00: number, i10: number, i01: number, i11: number, fx: number, fy: number) =>
    (g[i00] * (1 - fx) + g[i10] * fx) * (1 - fy) + (g[i01] * (1 - fx) + g[i11] * fx) * fy;

  for (let py = 0; py < h; py++) {
    const wz = WSSH_MAP_MIN_Z + py * stepZ;
    const gyf = (py / (h - 1)) * (gh - 1);
    const gy0 = gyf | 0;
    const fy = gyf - gy0;
    const gy1 = gy0 < gh - 1 ? gy0 + 1 : gy0;
    const gRow0 = gy0 * gw;
    const gRow1 = gy1 * gw;
    const rowOff = py * w;
    for (let px = 0; px < w; px++) {
      const wx = WSSH_MAP_MIN_X + px * stepX;
      const gxf = (px / (w - 1)) * (gw - 1);
      const gx0 = gxf | 0;
      const fx = gxf - gx0;
      const gx1 = gx0 < gw - 1 ? gx0 + 1 : gx0;
      const i00 = gRow0 + gx0;
      const i10 = gRow0 + gx1;
      const i01 = gRow1 + gx0;
      const i11 = gRow1 + gx1;

      const elev = bilerp(elevGrid, i00, i10, i01, i11, fx, fy);
      const lucero = bilerp(luceroGrid, i00, i10, i01, i11, fx, fy);
      const dune = bilerp(duneGrid, i00, i10, i01, i11, fx, fy);
      const n1 = bilerp(n1Grid, i00, i10, i01, i11, fx, fy);

      let surf: 'cleared' | 'lakeLucero' | 'mountain' | 'alluvialFan' | 'dunes' | 'gypsumFlat' | 'alkaliRim' | 'basin';
      let alkali = 1;
      if (isInsideWsshRunwayClearZone(wx, wz)) {
        surf = 'cleared';
      } else if (lucero < 0) {
        surf = 'lakeLucero';
      } else if (elev > 165) {
        surf = 'mountain';
      } else if ((elev > 22 && wx > 3600) || (elev > 45 && wx < -7600)) {
        surf = 'alluvialFan';
      } else if (dune < 0 && wx < -1150) {
        surf = 'dunes';
      } else {
        alkali = bilerp(alkaliGrid, i00, i10, i01, i11, fx, fy);
        surf = alkali < -0.06 ? 'gypsumFlat' : alkali < 0.06 ? 'alkaliRim' : 'basin';
      }

      const n2 = fbm2(wx * 0.002 + 5.7, wz * 0.002 - 2.4, 2);
      const grain = (n1 - 0.5) * 20 + (n2 - 0.5) * 12;

      let r = 188;
      let g = 176;
      let b = 152;
      let rgh = 238;
      let met = 0;

      switch (surf) {
        case 'dunes': {
          const warp = bilerp(warpGrid, i00, i10, i01, i11, fx, fy);
          const phase = (wx * 0.88 + wz * 0.46 + warp) * 0.0072;
          const crest = 0.5 + 0.5 * Math.sin(phase + 0.45 * Math.sin(phase));
          const sunlit = Math.pow(crest, 1.15);
          r = 166 + sunlit * 74 + grain * 0.28;
          g = 179 + sunlit * 59 + grain * 0.28;
          b = 198 + sunlit * 36 + grain * 0.28;
          rgh = 216 + Math.round((1 - sunlit) * 20);
          break;
        }
        case 'gypsumFlat': {
          const streak = (fbm2(wx * 0.0018 + wz * 0.0004, wz * 0.0005, 2) - 0.5) * 18;
          r = 202 + grain * 0.5 + streak;
          g = 196 + grain * 0.5 + streak;
          b = 184 + grain * 0.48 + streak * 0.9;
          rgh = 216;
          break;
        }
        case 'cleared': {
          r = 194 + grain * 0.42;
          g = 187 + grain * 0.42;
          b = 174 + grain * 0.4;
          rgh = 222;
          break;
        }
        case 'lakeLucero': {
          const sheen = (n2 - 0.5) * 18;
          r = 196 + sheen;
          g = 212 + sheen;
          b = 226 + sheen;
          rgh = 96;
          met = 72;
          break;
        }
        case 'alkaliRim': {
          const t = Math.max(0, Math.min(1, (alkali + 0.06) / 0.12));
          const sm = t * t * (3 - 2 * t);
          const bush = n2 > 0.46 ? (n2 - 0.46) * 76 : 0;
          const flatR = 200 + grain * 0.52;
          const flatG = 194 + grain * 0.5;
          const flatB = 180 + grain * 0.46;
          const rimR = 136 + grain * 0.72 - bush * 0.86;
          const rimG = 122 + grain * 0.66 - bush * 0.56;
          const rimB = 94 + grain * 0.58 - bush * 0.66;
          r = flatR + (rimR - flatR) * sm;
          g = flatG + (rimG - flatG) * sm;
          b = flatB + (rimB - flatB) * sm;
          rgh = Math.round(218 + 28 * sm);
          break;
        }
        case 'alluvialFan': {
          const arroyo = Math.abs(fbm2(wx * 0.0009, wz * 0.0022 + n1 * 0.5, 2) - 0.5);
          const channelDark = arroyo < 0.045 ? (0.045 - arroyo) * 320 : 0;
          r = 144 + grain * 0.78 - channelDark;
          g = 104 + grain * 0.66 - channelDark * 0.85;
          b = 80 + grain * 0.56 - channelDark * 0.72;
          rgh = 246;
          break;
        }
        case 'mountain': {
          const crag = fbm2(wx * 0.0011 - 3.4, wz * 0.0011 + 2.8, 3);
          const elevDark = Math.min(1, elev / 980);
          const scree = Math.max(0, 0.52 - crag) * 58;
          if (wx < -6000) {
            r = 88 + grain * 0.75 - scree * 0.5 - elevDark * 18;
            g = 96 + grain * 0.78 - scree * 0.4 - elevDark * 12;
            b = 88 + grain * 0.68 - scree * 0.35 - elevDark * 4;
          } else {
            const sienna = Math.max(0, n1 - 0.42) * 44;
            r = 122 + grain * 0.85 + sienna - scree - elevDark * 26;
            g = 96 + grain * 0.74 + sienna * 0.52 - scree * 0.9 - elevDark * 24;
            b = 84 + grain * 0.64 + sienna * 0.28 - scree * 0.72 - elevDark * 10;
          }
          rgh = 248;
          break;
        }
        case 'basin':
        default: {
          const bush = n2 > 0.46 ? (n2 - 0.46) * 76 : 0;
          r = 136 + grain * 0.72 - bush * 0.86;
          g = 122 + grain * 0.66 - bush * 0.56;
          b = 94 + grain * 0.58 - bush * 0.66;
          rgh = 246;
          break;
        }
      }

      if (elev > 1.2) {
        const ndl =
          ((elevGrid[i10] - elevGrid[i00]) / gStepX) * -0.6 +
          ((elevGrid[i01] - elevGrid[i00]) / gStepZ) * -0.4;
        const shade = Math.max(-52, Math.min(40, ndl * 128));
        r += shade;
        g += shade * 0.96;
        b += shade * (shade < 0 ? 0.68 : 0.88);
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

      md[idx] = met;
      md[idx + 1] = met;
      md[idx + 2] = met;
      md[idx + 3] = 255;
    }
  }
  colCtx.putImageData(colImg, 0, 0);
  rghCtx.putImageData(rghImg, 0, 0);
  metCtx.putImageData(metImg, 0, 0);

  // Subtle night lights emissive: isolated range ops cluster + distant Alamogordo/Las Cruces horizon glow
  const nCanvas = document.createElement('canvas');
  nCanvas.width = 512;
  nCanvas.height = 512;
  const nCtx = nCanvas.getContext('2d')!;
  nCtx.fillStyle = '#000000';
  nCtx.fillRect(0, 0, 512, 512);

  const toN = (wx: number, wz: number): [number, number] => [
    ((wx - WSSH_MAP_MIN_X) / WSSH_MAP_WIDTH) * 512,
    ((wz - WSSH_MAP_MIN_Z) / WSSH_MAP_DEPTH) * 512,
  ];
  const glows: Array<[number, number, number, string]> = [
    [420, -1750, 14, 'rgba(210, 232, 255, 0.52)'], // WSSH Range Ops floodlights
    [-11200, 1500, 34, 'rgba(255, 194, 108, 0.28)'], // Distant Alamogordo glow east
    [9800, -11500, 28, 'rgba(255, 186, 98, 0.22)'], // Far SW valley glow
  ];
  for (const [gx, gz, rad, col] of glows) {
    const [nx, ny] = toN(gx, gz);
    const grad = nCtx.createRadialGradient(nx, ny, 0, nx, ny, rad);
    grad.addColorStop(0, col);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    nCtx.fillStyle = grad;
    nCtx.beginPath();
    nCtx.arc(nx, ny, rad, 0, Math.PI * 2);
    nCtx.fill();
  }

  return {
    groundMap: applyTexDefaults(new THREE.CanvasTexture(colCanvas), anisotropy, true),
    roughnessMap: applyTexDefaults(new THREE.CanvasTexture(rghCanvas), anisotropy, false),
    metalnessMap: applyTexDefaults(new THREE.CanvasTexture(metCanvas), anisotropy, false),
    nightLightsMap: applyTexDefaults(new THREE.CanvasTexture(nCanvas), anisotropy, true),
  };
}

/**
 * Generates crisp White Sands Northrup Strip 23/05 packed gypsum runway texture.
 * High-contrast dark charcoal/black boundary stripes make it unmistakable against pale alkali flat.
 */
export function createGypsumRunwayTexture(
  anisotropy: number,
  nearLabel = '23',
  farLabel = '05',
  transparentBase = false
): THREE.CanvasTexture {
  const w = 512;
  const h = 2048;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  if (transparentBase) {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(222, 217, 206, 0.65)';
    ctx.fillRect(0, 0, w, h);
  } else {
    ctx.fillStyle = '#dbd6cb';
    ctx.fillRect(0, 0, w, h);
  }

  // Subtle compacted dust tracks & tire streaks
  for (let i = 0; i < 820; i++) {
    const x = Math.random() * w;
    const y = Math.random() * h;
    ctx.fillStyle = `rgba(176, 168, 154, ${0.12 + Math.random() * 0.18})`;
    ctx.fillRect(x, y, 2 + Math.random() * 5, 16 + Math.random() * 68);
  }
  for (let i = 0; i < 160; i++) {
    const isRight = Math.random() > 0.5;
    const cx = w * (isRight ? 0.54 : 0.46) + (Math.random() - 0.5) * 40;
    const cy = h * 0.1 + Math.random() * h * 0.25;
    ctx.fillStyle = `rgba(92, 86, 78, ${0.08 + Math.random() * 0.14})`;
    ctx.fillRect(cx, cy, 3 + Math.random() * 5, 45 + Math.random() * 140);
  }

  // Bold high-contrast dark charcoal edges & high-visibility orange guide dashes
  ctx.fillStyle = '#181b1f';
  ctx.fillRect(6, 0, 21, h);
  ctx.fillRect(w - 27, 0, 21, h);

  ctx.fillStyle = '#ea580c';
  for (let y = 120; y < h - 120; y += 160) {
    ctx.fillRect(32, y, 8, 72);
    ctx.fillRect(w - 40, y, 8, 72);
  }

  // Dark centerline dashes
  ctx.fillStyle = '#202328';
  const count = 46;
  const span = h - 420;
  for (let i = 0; i < count; i++) {
    ctx.fillRect(w / 2 - 5, 210 + i * (span / count), 10, (span / count) * 0.54);
  }

  const drawEnd = (isNear: boolean, txt: string) => {
    ctx.save();
    ctx.translate(w / 2, isNear ? h - 144 : 144);
    if (!isNear) ctx.rotate(Math.PI);
    ctx.fillStyle = '#1f2226';
    ctx.font = 'bold 104px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(txt, 0, 0);
    ctx.restore();

    ctx.fillStyle = '#1f2226';
    ctx.fillRect(26, isNear ? h - 46 : 24, w - 52, 22);
    const ay = isNear ? h - 300 : 300;
    ctx.fillRect(w * 0.22, ay - 20, 44, 40);
    ctx.fillRect(w * 0.78 - 44, ay - 20, 44, 40);
  };
  drawEnd(true, nearLabel);
  drawEnd(false, farLabel);

  return applyTexDefaults(new THREE.CanvasTexture(canvas), anisotropy, true);
}
