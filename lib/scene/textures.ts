import * as THREE from 'three';
import {
  KSC_MAP_DEPTH,
  KSC_MAP_MIN_X,
  KSC_MAP_MIN_Z,
  KSC_MAP_WIDTH,
  MAX_BREWER_CAUSEWAY_Z,
  NASA_CAUSEWAY_Z,
  getAtlanticBeachX,
  getIndianRiverBanks,
  getKscSurfaceType,
} from './kscLayout';

function applyAnisotropy(tex: THREE.CanvasTexture, anisotropy: number, isColor = true): THREE.CanvasTexture {
  tex.anisotropy = anisotropy;
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates high-contrast KSC Shuttle Landing Facility Runway 15 surface texture.
 * Mapped so U spans runway width (-45.7m to +45.7m) and V spans runway length (threshold at V=1 -> z=0, end at V=0 -> z=-4572).
 */
export function createRunwayTexture(anisotropy: number): THREE.CanvasTexture {
  const w = 512;
  const h = 2048;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Base concrete / grooved asphalt color (warm weathered Florida concrete)
  ctx.fillStyle = '#47494c';
  ctx.fillRect(0, 0, w, h);

  // Subtle concrete longitudinal grooves & texture variation
  for (let i = 0; i < 1800; i++) {
    const x = Math.random() * w;
    const y = Math.random() * h;
    const shade = 64 + Math.floor(Math.random() * 24);
    ctx.fillStyle = `rgba(${shade}, ${shade + 1}, ${shade + 3}, 0.25)`;
    ctx.fillRect(x, y, 2 + Math.random() * 4, 18 + Math.random() * 65);
  }

  // Slight darkening along center from shuttle tire tracks
  const tireGrad = ctx.createLinearGradient(w * 0.28, 0, w * 0.72, 0);
  tireGrad.addColorStop(0, 'rgba(18,18,20,0)');
  tireGrad.addColorStop(0.35, 'rgba(18,18,20,0.32)');
  tireGrad.addColorStop(0.5, 'rgba(15,15,18,0.18)');
  tireGrad.addColorStop(0.65, 'rgba(18,18,20,0.32)');
  tireGrad.addColorStop(1, 'rgba(18,18,20,0)');
  ctx.fillStyle = tireGrad;
  ctx.fillRect(0, 0, w, h);

  // Heavy rubber touchdown marks near 1,500–3,500 ft past threshold (V near 0.76..0.9 -> canvas y near 200..490)
  for (let i = 0; i < 240; i++) {
    const isRight = Math.random() > 0.5;
    const cx = w * (isRight ? 0.545 : 0.455) + (Math.random() - 0.5) * 48;
    const cy = h * 0.08 + Math.random() * h * 0.24;
    ctx.fillStyle = `rgba(14, 14, 16, ${0.15 + Math.random() * 0.28})`;
    ctx.fillRect(cx, cy, 3 + Math.random() * 6, 40 + Math.random() * 140);
  }

  // Crisp outer edge lines
  ctx.fillStyle = '#e5e7eb';
  ctx.fillRect(14, 0, 7, h);
  ctx.fillRect(w - 21, 0, 7, h);

  // Runway 15 Threshold "piano keys" at TOP of canvas (y=0 maps to z=0 threshold when rotated properly)
  // Wait: PlaneGeometry rotated -PI/2 around X puts +Y(top of canvas, V=1) at -Z!
  // Let's handle UV clearly: canvas y = h (bottom, V=0) will be threshold (z=0), canvas y = 0 (top, V=1) will be far end (z=-4572).
  // Wait — we want BOTH ends nicely painted so threshold ALWAYS has "15"!
  const drawThresholdEnd = (isNearThreshold: boolean) => {
    const baseY = isNearThreshold ? h - 22 : 22;
    const dir = isNearThreshold ? -1 : 1;
    // Piano keys (16 stripes)
    ctx.fillStyle = '#f1f5f9';
    const keyCount = 14;
    const totalW = w - 68;
    const step = totalW / keyCount;
    for (let i = 0; i < keyCount; i++) {
      if (i === 6 || i === 7) continue; // gap for centerline
      const kx = 34 + i * step + 4;
      const ky = isNearThreshold ? baseY - 62 : baseY;
      ctx.fillRect(kx, ky, step - 9, 62);
    }

    // Large runway numbers ("15" near threshold, "33" far end)
    ctx.save();
    ctx.translate(w / 2, isNearThreshold ? h - 148 : 148);
    if (!isNearThreshold) ctx.rotate(Math.PI);
    ctx.fillStyle = '#f1f5f9';
    ctx.font = 'bold 96px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(isNearThreshold ? '15' : '33', 0, 0);
    ctx.restore();

    // Touchdown Zone Aimpoint Bars (1,000 ft markers ~ 1/15 down the runway)
    const aimY = isNearThreshold ? h - 190 - 95 : 190 + 95;
    ctx.fillStyle = '#f1f5f9';
    ctx.fillRect(w * 0.23, aimY - 22, 46, 44);
    ctx.fillRect(w * 0.77 - 46, aimY - 22, 46, 44);

    // Secondary TDZ markers
    for (let j = 1; j <= 3; j++) {
      const yPos = aimY + dir * (j * 82);
      ctx.fillRect(w * 0.26, yPos - 14, 14, 28);
      ctx.fillRect(w * 0.29, yPos - 14, 14, 28);
      ctx.fillRect(w * 0.74 - 14, yPos - 14, 14, 28);
      ctx.fillRect(w * 0.71 - 14, yPos - 14, 14, 28);
    }
  };

  drawThresholdEnd(true);
  drawThresholdEnd(false);

  // Dashed centerline
  ctx.fillStyle = '#f1f5f9';
  const dashCount = 46;
  const dashStart = 210;
  const dashSpan = h - 420;
  const dashStep = dashSpan / dashCount;
  for (let i = 0; i < dashCount; i++) {
    ctx.fillRect(w / 2 - 4, dashStart + i * dashStep, 8, dashStep * 0.56);
  }

  const tex = new THREE.CanvasTexture(canvas);
  return applyAnisotropy(tex, anisotropy, true);
}

/**
 * Generates realistic Cape Canaveral Florida coastal terrain tile texture
 */
export function createTerrainTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  // Rich Florida coastal palmetto base tone
  ctx.fillStyle = '#3b4e33';
  ctx.fillRect(0, 0, size, size);

  // Seamless tileable 2D value noise (zero diagonal grid banding from altitude!)
  const makeGrid = (cells: number, seedOffset: number) => {
    const g = new Float32Array(cells * cells);
    let s = 1337 + seedOffset * 7919;
    for (let i = 0; i < g.length; i++) {
      s = (s * 1664525 + 1013904223) >>> 0;
      g[i] = s / 4294967296;
    }
    return g;
  };
  const sampleGrid = (grid: Float32Array, cells: number, u: number, v: number) => {
    const fx = u * cells;
    const fy = v * cells;
    const x0 = Math.floor(fx) % cells;
    const y0 = Math.floor(fy) % cells;
    const x1 = (x0 + 1) % cells;
    const y1 = (y0 + 1) % cells;
    const tx = fx - Math.floor(fx);
    const ty = fy - Math.floor(fy);
    const sx = tx * tx * (3 - 2 * tx);
    const sy = ty * ty * (3 - 2 * ty);
    const a = grid[y0 * cells + x0];
    const b = grid[y0 * cells + x1];
    const c = grid[y1 * cells + x0];
    const d = grid[y1 * cells + x1];
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  };

  const g1 = makeGrid(6, 1);
  const g2 = makeGrid(14, 2);
  const g3 = makeGrid(32, 3);
  const g4 = makeGrid(64, 4);

  const imageData = ctx.getImageData(0, 0, size, size);
  const data = imageData.data;
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const n =
        sampleGrid(g1, 6, u, v) * 0.45 +
        sampleGrid(g2, 14, u, v) * 0.28 +
        sampleGrid(g3, 32, u, v) * 0.17 +
        sampleGrid(g4, 64, u, v) * 0.1;

      const idx = (y * size + x) * 4;
      // Subtle natural Florida coastal green / palmetto / marsh tonal variation
      data[idx] = Math.round(44 + n * 48);
      data[idx + 1] = Math.round(62 + n * 50);
      data[idx + 2] = Math.round(38 + n * 34);
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(imageData, 0, 0);

  // Subtle organic sandy patches
  for (let i = 0; i < 180; i++) {
    const px = Math.random() * size;
    const py = Math.random() * size;
    const r = 6 + Math.random() * 18;
    const grad = ctx.createRadialGradient(px, py, 1, px, py, r);
    grad.addColorStop(0, 'rgba(134, 128, 98, 0.14)');
    grad.addColorStop(1, 'rgba(134, 128, 98, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(16, 16);
  return applyAnisotropy(tex, anisotropy, true);
}

/**
 * Generates Space Shuttle thermal protection blanket & seam texture
 */
export function createShuttleTileTexture(anisotropy: number, darkBelly = false): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  if (darkBelly) {
    ctx.fillStyle = '#1d2024';
    ctx.fillRect(0, 0, size, size);
    const tile = 16;
    for (let y = 0; y < size; y += tile) {
      const offset = (y / tile) % 2 === 0 ? 0 : tile / 2;
      for (let x = -tile; x < size + tile; x += tile) {
        const v = 22 + Math.floor(Math.random() * 24);
        ctx.fillStyle = `rgb(${v}, ${v + 1}, ${v + 3})`;
        ctx.fillRect(x + offset + 1, y + 1, tile - 2, tile - 2);
      }
    }
  } else {
    ctx.fillStyle = '#dfe3e8';
    ctx.fillRect(0, 0, size, size);
    const step = 32;
    for (let y = 0; y < size; y += step) {
      for (let x = 0; x < size; x += step) {
        const v = 216 + Math.floor(Math.random() * 24);
        ctx.fillStyle = `rgb(${v}, ${v - 2}, ${v - 5})`;
        ctx.fillRect(x + 1, y + 1, step - 2, step - 2);
      }
    }
    // Subtle weathering streaks from re-entry
    for (let i = 0; i < 45; i++) {
      ctx.fillStyle = `rgba(90, 82, 74, ${0.04 + Math.random() * 0.06})`;
      ctx.fillRect(Math.random() * size, Math.random() * size, 2 + Math.random() * 5, 24 + Math.random() * 60);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  return applyAnisotropy(tex, anisotropy, true);
}

/**
 * Generates soft radial cloud puff sprite/billboard texture
 */
export function createCloudTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  const puffs = [
    { x: 128, y: 128, r: 96, a: 0.52 },
    { x: 86, y: 138, r: 68, a: 0.42 },
    { x: 170, y: 140, r: 66, a: 0.40 },
    { x: 108, y: 102, r: 60, a: 0.36 },
    { x: 152, y: 108, r: 58, a: 0.34 },
  ];

  for (const p of puffs) {
    const g = ctx.createRadialGradient(p.x, p.y, 4, p.x, p.y, p.r);
    g.addColorStop(0, `rgba(255, 255, 255, ${p.a})`);
    g.addColorStop(0.55, `rgba(240, 244, 248, ${p.a * 0.6})`);
    g.addColorStop(1, 'rgba(225, 232, 240, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Soft contact shadow disc placed under the Orbiter on rollout / final
 */
export function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(0, 0, 0, 0.7)');
  g.addColorStop(0.55, 'rgba(0, 0, 0, 0.3)');
  g.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Soft smoke puff texture for main gear touchdown & braking dust
 */
export function createSmokeTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(242, 244, 247, 0.8)');
  g.addColorStop(0.5, 'rgba(220, 224, 230, 0.45)');
  g.addColorStop(1, 'rgba(210, 215, 222, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}


function makeTileableNoise(cells: number, seedOffset: number) {
  const g = new Float32Array(cells * cells);
  let s = (4099 + seedOffset * 7919) >>> 0;
  for (let i = 0; i < g.length; i++) {
    s = (s * 1664525 + 1013904223) >>> 0;
    g[i] = s / 4294967296;
  }
  return (u: number, v: number) => {
    const fx = (((u * cells) % cells) + cells) % cells;
    const fy = (((v * cells) % cells) + cells) % cells;
    const x0 = Math.floor(fx);
    const y0 = Math.floor(fy);
    const x1 = (x0 + 1) % cells;
    const y1 = (y0 + 1) % cells;
    const tx = fx - x0;
    const ty = fy - y0;
    const sx = tx * tx * (3 - 2 * tx);
    const sy = ty * ty * (3 - 2 * ty);
    const a = g[y0 * cells + x0];
    const b = g[y0 * cells + x1];
    const c = g[y1 * cells + x0];
    const d = g[y1 * cells + x1];
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  };
}

/**
 * Generates a paired KSC / Merritt Island satellite ground albedo map AND matching water alpha mask.
 * Single source of truth driven by kscLayout.ts so coastlines, beaches, marshes, lagoons,
 * crawlerways, causeways, and Titusville mainland align exactly with 3D buildings and trees.
 */
export function createKscRegionalTextures(anisotropy: number): {
  groundMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  metalnessMap: THREE.CanvasTexture;
} {
  const size = 1024;
  const gCanvas = document.createElement('canvas');
  gCanvas.width = size;
  gCanvas.height = size;
  const gCtx = gCanvas.getContext('2d')!;

  const rCanvas = document.createElement('canvas');
  rCanvas.width = size;
  rCanvas.height = size;
  const rCtx = rCanvas.getContext('2d')!;

  const mCanvas = document.createElement('canvas');
  mCanvas.width = size;
  mCanvas.height = size;
  const mCtx = mCanvas.getContext('2d')!;

  const gImg = gCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);
  const mImg = mCtx.createImageData(size, size);
  const gData = gImg.data;
  const rData = rImg.data;
  const mData = mImg.data;

  const n1 = makeTileableNoise(8, 1);
  const n2 = makeTileableNoise(22, 2);
  const n3 = makeTileableNoise(56, 3);
  const n4 = makeTileableNoise(118, 4);
  const n5 = makeTileableNoise(192, 5);

  for (let py = 0; py < size; py++) {
    const v = py / size;
    const wz = KSC_MAP_MIN_Z + v * KSC_MAP_DEPTH;
    const beachX = getAtlanticBeachX(wz);
    const ir = getIndianRiverBanks(wz);

    for (let px = 0; px < size; px++) {
      const u = px / size;
      const wx = KSC_MAP_MIN_X + u * KSC_MAP_WIDTH;

      const fbm =
        n1(u, v) * 0.4 +
        n2(u, v) * 0.26 +
        n3(u, v) * 0.17 +
        n4(u, v) * 0.11 +
        n5(u, v) * 0.06;
      const detail = n4(u, v) * 0.6 + n5(u, v) * 0.4;

      // Subtle organic jitter for softer natural shorelines (never disrupt runway/pads)
      const inCore = Math.abs(wx) < 380 && wz > -5400 && wz < 1700;
      const jitter = inCore ? 0 : (fbm - 0.5) * 260;
      const surf = getKscSurfaceType(wx + jitter, wz + jitter * 0.85);

      let r = 34;
      let g = 54;
      let b = 29;
      let rough = 244; // ~0.96 matte land
      let metal = 0; // 0.0 non-metallic land

      if (surf === 'ocean') {
        const distOffshore = Math.max(0, wx - (beachX + 180));
        const depthT = Math.min(1, distOffshore / 2000);
        // Turquoise nearshore surf breaking into deep rich Atlantic navy
        r = 22 * (1 - depthT) + 12 * depthT + detail * 6;
        g = 86 * (1 - depthT) + 42 * depthT + detail * 8;
        b = 112 * (1 - depthT) + 74 * depthT + detail * 10;
        rough = 122;
        metal = 18;

        // Soft organic white surf foam line lapping the curved Cape Canaveral beach
        const surfWave = Math.sin(wz * 0.011 + fbm * 6.0) * 20;
        if (distOffshore < 105 + surfWave) {
          const foam = Math.max(0, 1 - Math.abs(distOffshore - (46 + surfWave * 0.5)) / 44);
          r += (210 - r) * foam * 0.78;
          g += (220 - g) * foam * 0.78;
          b += (226 - b) * foam * 0.78;
          rough = Math.round(rough + foam * 130);
          metal = Math.round(metal * (1 - foam));
        }
      } else if (surf === 'lagoon') {
        // Rich Florida Indian/Banana River brackish teal-blue with subtle shallow shoals
        const shoal = Math.max(0, Math.min(1, (fbm - 0.42) * 1.8));
        r = 16 + shoal * 18 + detail * 5;
        g = 56 + shoal * 32 + detail * 7;
        b = 76 + shoal * 20 + detail * 6;
        rough = 118;
        metal = 20;
      } else if (surf === 'beach') {
        // Warm Cape Canaveral quartz-shell sand blending into vegetated dune ridge
        const duneT = Math.max(0, Math.min(1, (beachX + 180 - wx) / 340));
        r = 198 - duneT * 58 + (detail - 0.5) * 28;
        g = 182 - duneT * 46 + (detail - 0.5) * 24;
        b = 142 - duneT * 48 + (detail - 0.5) * 20;
        if (duneT > 0.65) {
          const oats = (duneT - 0.65) / 0.35;
          r -= oats * 48;
          g -= oats * 26;
          b -= oats * 38;
        }
        rough = 248;
        metal = 0;
      } else if (surf === 'marsh') {
        // Authentic Florida golden-ochre & olive sawgrass salt marsh + dark tidal pockets
        r = 62 + fbm * 46 + (detail - 0.5) * 18;
        g = 72 + fbm * 38 + (detail - 0.5) * 18;
        b = 34 + fbm * 22 + (detail - 0.5) * 12;
        if (fbm < 0.36) {
          // Damp brackish tidal creek puddle inside the marsh
          r = 22 + detail * 10;
          g = 50 + detail * 14;
          b = 58 + detail * 12;
          rough = 132;
          metal = 16;
        }
      } else if (surf === 'cleared') {
        // Maintained sandy Florida Bahia turf around KSC facilities
        r = 56 + fbm * 28 + (detail - 0.5) * 12;
        g = 76 + fbm * 26 + (detail - 0.5) * 14;
        b = 38 + fbm * 18 + (detail - 0.5) * 10;
        rough = 246;
      } else {
        const isWestMainland = wx < ir.westBankX - 180;
        if (isWestMainland) {
          // Titusville mainland mosaic: deep oak canopies + subtle sunlit coastal town grid
          const blockX = Math.abs(Math.sin(wx * 0.011));
          const blockZ = Math.abs(Math.sin(wz * 0.011));
          const isGrid = blockX < 0.07 || blockZ < 0.07;
          const urbanFade = Math.max(0, Math.min(1, (ir.westBankX - 240 - wx) / 3000));
          r = 34 + fbm * 42 + (detail - 0.5) * 16 + (isGrid ? 26 * urbanFade : fbm > 0.62 ? 20 * urbanFade : 0);
          g = 54 + fbm * 40 + (detail - 0.5) * 16 + (isGrid ? 24 * urbanFade : fbm > 0.62 ? 16 * urbanFade : 0);
          b = 32 + fbm * 24 + (detail - 0.5) * 12 + (isGrid ? 26 * urbanFade : fbm > 0.62 ? 16 * urbanFade : 0);
        } else {
          // Rich Merritt Island pine flatwoods, dark cypress hammocks & dry Florida sand scrub
          const hammock = fbm < 0.44 ? 1 : 0;
          r = (hammock ? 22 : 38) + fbm * 46 + (detail - 0.5) * 22;
          g = (hammock ? 40 : 58) + fbm * 48 + (detail - 0.5) * 24;
          b = (hammock ? 20 : 28) + fbm * 24 + (detail - 0.5) * 14;
          if (fbm > 0.67) {
            // Sunlit dry sandy Florida scrub opening
            const sandAmt = (fbm - 0.67) / 0.33;
            r += sandAmt * 66;
            g += sandAmt * 50;
            b += sandAmt * 28;
          }
        }
        rough = 246;
      }

      const idx = (py * size + px) * 4;
      gData[idx] = Math.max(0, Math.min(255, Math.round(r)));
      gData[idx + 1] = Math.max(0, Math.min(255, Math.round(g)));
      gData[idx + 2] = Math.max(0, Math.min(255, Math.round(b)));
      gData[idx + 3] = 255;

      rData[idx] = rough;
      rData[idx + 1] = rough;
      rData[idx + 2] = rough;
      rData[idx + 3] = 255;

      mData[idx] = metal;
      mData[idx + 1] = metal;
      mData[idx + 2] = metal;
      mData[idx + 3] = 255;
    }
  }

  gCtx.putImageData(gImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  mCtx.putImageData(mImg, 0, 0);

  // World-to-pixel helper for crisp roads, crawlerways, causeways & coastal highways
  const toPx = (wx: number, wz: number) => ({
    x: ((wx - KSC_MAP_MIN_X) / KSC_MAP_WIDTH) * size,
    y: ((wz - KSC_MAP_MIN_Z) / KSC_MAP_DEPTH) * size,
  });
  const metersToPx = (m: number) => (m / KSC_MAP_WIDTH) * size;

  const paintRoad = (
    pts: Array<[number, number]>,
    widthM: number,
    color: string,
    clearWater = true
  ) => {
    const drawOn = (ctx: CanvasRenderingContext2D, style: string, extraM = 0) => {
      ctx.save();
      ctx.strokeStyle = style;
      ctx.lineWidth = Math.max(1.8, metersToPx(widthM + extraM));
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      pts.forEach(([wx, wz], idx) => {
        const p = toPx(wx, wz);
        if (idx === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      });
      ctx.stroke();
      ctx.restore();
    };
    drawOn(gCtx, color);
    if (clearWater) {
      drawOn(rCtx, '#f5f5f5', 14);
      drawOn(mCtx, '#000000', 14);
    }
  };

  // Subtle organic tidal creeks meandering across Merritt Island marshland
  const creekColor = '#1c4d60';
  const paintCreek = (pts: Array<[number, number]>, wM: number) => {
    paintRoad(pts, wM, creekColor, false);
    gCtx.save();
    gCtx.strokeStyle = '#556134';
    gCtx.lineWidth = Math.max(2.5, metersToPx(wM + 26));
    gCtx.globalAlpha = 0.25;
    gCtx.beginPath();
    pts.forEach(([wx, wz], idx) => {
      const p = toPx(wx, wz);
      if (idx === 0) gCtx.moveTo(p.x, p.y);
      else gCtx.lineTo(p.x, p.y);
    });
    gCtx.stroke();
    gCtx.restore();
  };
  paintCreek([[-1750, 2600], [-1250, 2150], [-860, 1950], [-640, 1450]], 42);
  paintCreek([[1700, 1200], [1380, 350], [1380, -200], [1120, -1050], [1120, -1950]], 48);
  paintCreek([[-1650, -3400], [-1250, -3250], [-1020, -3150], [-740, -2680]], 40);

  // Coastal highways & KSC road network
  const us1Pts: Array<[number, number]> = [
    [-5400, -12000], [-5150, -6000], [-4950, 0], [-5250, 6000], [-5600, 14000],
  ];
  paintRoad(us1Pts, 72, '#6b6a5f', false);
  paintRoad(us1Pts, 34, '#3e4246', false);

  // Kennedy Parkway / SR-3 spine
  const sr3Pts: Array<[number, number]> = [
    [1350, -12000], [1220, -4900], [1080, -2400], [920, 1000], [820, 5200], [650, 12000],
  ];
  paintRoad(sr3Pts, 54, '#676b5c', true);
  paintRoad(sr3Pts, 26, '#3d4145', true);

  // NASA Causeway & Max Brewer Causeway embankments (crossing Indian & Banana Rivers)
  paintRoad([[-6200, NASA_CAUSEWAY_Z], [2400, NASA_CAUSEWAY_Z]], 92, '#7d7761', true);
  paintRoad([[-6200, NASA_CAUSEWAY_Z], [2400, NASA_CAUSEWAY_Z]], 40, '#44494e', true);
  paintRoad([[-6800, MAX_BREWER_CAUSEWAY_Z], [900, MAX_BREWER_CAUSEWAY_Z]], 80, '#7c7660', true);
  paintRoad([[-6800, MAX_BREWER_CAUSEWAY_Z], [900, MAX_BREWER_CAUSEWAY_Z]], 36, '#44494e', true);

  // SLF Towway linking MDD apron around south of runway to OPF/VAB
  const towwayPts: Array<[number, number]> = [
    [-210, -2420], [-440, -2950], [-440, -3720], [480, -3720], [1180, -3180], [2290, -2920],
  ];
  paintRoad(towwayPts, 62, '#807d6d', true);
  paintRoad(towwayPts, 32, '#53565a', true);

  // Twin River-Rock Crawlerway (VAB -> LC-39A and LC-39B)
  paintRoad([[2780, -3150], [3680, -3150], [4720, -3650]], 116, '#8f8b79', true);
  paintRoad([[3680, -3150], [4460, -1450]], 116, '#8f8b79', true);
  paintRoad([[2820, -3150], [3680, -3150], [4720, -3650]], 26, '#394f30', false);
  paintRoad([[3680, -3150], [4460, -1450]], 26, '#394f30', false);

  // Concrete / gravel campus aprons around VAB, OPF, SLF & LC-39A/B pads
  const fillPad = (wx: number, wz: number, wM: number, dM: number, color: string) => {
    const p = toPx(wx - wM / 2, wz - dM / 2);
    const pw = metersToPx(wM);
    const pd = metersToPx(dM);
    gCtx.fillStyle = color;
    gCtx.fillRect(p.x, p.y, pw, pd);
    rCtx.fillStyle = '#f2f2f2';
    rCtx.fillRect(p.x, p.y, pw, pd);
    mCtx.fillStyle = '#000000';
    mCtx.fillRect(p.x, p.y, pw, pd);
  };
  fillPad(2650, -3150, 560, 480, '#7c7f7c');
  fillPad(2290, -2920, 340, 290, '#707372');
  fillPad(4720, -3650, 460, 460, '#888578');
  fillPad(4460, -1450, 460, 460, '#888578');
  fillPad(-280, -1860, 340, 1480, '#696f5e');

  const groundMap = new THREE.CanvasTexture(gCanvas);
  groundMap.anisotropy = anisotropy;
  groundMap.colorSpace = THREE.SRGBColorSpace;
  groundMap.needsUpdate = true;

  const roughnessMap = new THREE.CanvasTexture(rCanvas);
  roughnessMap.anisotropy = anisotropy;
  roughnessMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.needsUpdate = true;

  const metalnessMap = new THREE.CanvasTexture(mCanvas);
  metalnessMap.anisotropy = anisotropy;
  metalnessMap.colorSpace = THREE.NoColorSpace;
  metalnessMap.needsUpdate = true;

  return { groundMap, roughnessMap, metalnessMap };
}

/**
 * Tileable isotropic organic micro-ripple normal map for coastal water (linear space, zero banding!).
 */
export function createWaterNormalTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const data = img.data;

  const r1 = makeTileableNoise(16, 41);
  const r2 = makeTileableNoise(36, 42);
  const r3 = makeTileableNoise(72, 43);

  const hGrid = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      hGrid[y * size + x] = r1(u, v) * 0.45 + r2(u, v) * 0.35 + r3(u, v) * 0.2;
    }
  }

  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const dx = (hGrid[y * size + xp] - hGrid[y * size + xm]) * 1.1;
      const dy = (hGrid[yp * size + x] - hGrid[ym * size + x]) * 1.1;
      const len = Math.hypot(dx, dy, 1);
      const idx = (y * size + x) * 4;
      data[idx] = Math.round((-dx / len * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round((-dy / len * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round((1 / len * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(42, 42);
  tex.anisotropy = anisotropy;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Iconic Vehicle Assembly Building (VAB) facade texture:
 * corrugated white vertical siding, dark bay stripes, giant American Flag & NASA meatball!
 */
export function createVabFacadeTexture(anisotropy: number, withFlag = true): THREE.CanvasTexture {
  const w = 512;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // White weathered corrugated aluminum base
  ctx.fillStyle = '#e5e7ea';
  ctx.fillRect(0, 0, w, h);

  // Fine vertical corrugation ribbing
  for (let x = 0; x < w; x += 4) {
    ctx.fillStyle = x % 8 === 0 ? 'rgba(170,176,184,0.34)' : 'rgba(255,255,255,0.22)';
    ctx.fillRect(x, 0, 2, h);
  }

  // Dark slate architectural banding at top & base
  ctx.fillStyle = '#252e3a';
  ctx.fillRect(0, 0, w, 28);
  ctx.fillRect(0, h - 26, w, 26);

  // Recessed vertical structural rib lines
  ctx.fillStyle = '#9aa2ac';
  ctx.fillRect(w * 0.25, 0, 4, h);
  ctx.fillRect(w * 0.75, 0, 4, h);

  if (withFlag) {
    // Prominent high-contrast American Flag (209 ft tall!) painted on the VAB face
    const fx = 52;
    const fy = 58;
    const fw = 178;
    const fh = 290;

    const stripeW = fw / 13;
    for (let i = 0; i < 13; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#9e1920' : '#f4f5f7';
      ctx.fillRect(fx + i * stripeW, fy, stripeW + 0.5, fh);
    }
    const cw = stripeW * 7;
    const ch = fh * 0.42;
    ctx.fillStyle = '#122e5e';
    ctx.fillRect(fx, fy, cw, ch);
    ctx.fillStyle = '#eef2f6';
    for (let r = 0; r < 6; r++) {
      for (let c = 0; c < 5; c++) {
        ctx.beginPath();
        ctx.arc(fx + 9 + c * 18, fy + 11 + r * 19.5, 2.7, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Blue NASA circular meatball emblem to right of flag
    ctx.fillStyle = '#173a75';
    ctx.beginPath();
    ctx.arc(356, 178, 66, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#c82424';
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(294, 218);
    ctx.quadraticCurveTo(360, 162, 418, 138);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 31px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('NASA', 356, 178);

    // Tall vertical red/blue bicentennial stripe accent lower right
    ctx.fillStyle = '#9e1920';
    ctx.fillRect(326, 272, 22, 204);
    ctx.fillStyle = '#122e5e';
    ctx.fillRect(366, 272, 22, 204);
  } else {
    ctx.fillStyle = '#2b333d';
    ctx.fillRect(w * 0.28, 36, 80, h - 62);
    ctx.fillRect(w * 0.57, 36, 80, h - 62);
    ctx.fillStyle = 'rgba(18, 22, 28, 0.35)';
    for (let y = 52; y < h - 30; y += 16) {
      ctx.fillRect(w * 0.28, y, 80, 2);
      ctx.fillRect(w * 0.57, y, 80, 2);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  return applyAnisotropy(tex, anisotropy, true);
}

/**
 * Natural muted Bahia grass striping flanking Runway 15 for grounded speed cues on flare & rollout.
 */
export function createMowedShoulderTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const stripeH = 32;
  for (let y = 0; y < size; y += stripeH) {
    ctx.fillStyle = (y / stripeH) % 2 === 0 ? '#384e2a' : '#415931';
    ctx.fillRect(0, y, size, stripeH);
  }
  for (let i = 0; i < 900; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(98, 114, 62, 0.22)' : 'rgba(28, 42, 20, 0.24)';
    ctx.fillRect(x, y, 2 + Math.random() * 5, 2 + Math.random() * 5);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 52);
  return applyAnisotropy(tex, anisotropy, true);
}

/**
 * High-contrast aviation distance-remaining sign texture (e.g. "14" .. "1")
 */
export function createDistanceSignTexture(label: string, anisotropy: number): THREE.CanvasTexture {
  const w = 128;
  const h = 64;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#11161d';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#6b7280';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, w - 4, h - 4);
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 42px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, w / 2, h / 2 + 2);

  const tex = new THREE.CanvasTexture(canvas);
  return applyAnisotropy(tex, anisotropy, true);
}

/**
 * Procedural linear roughness map representing damp concrete, smooth tire-rubber
 * tracks, and scattered low-spot puddles along KSC Runway 15.
 * Lower values (darker) = glossier puddle reflection; higher values (brighter) = rougher damp concrete.
 */
export function createRunwayWetRoughnessTexture(anisotropy: number): THREE.CanvasTexture {
  const w = 256;
  const h = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Damp aggregate base (medium roughness)
  ctx.fillStyle = 'rgb(168, 168, 168)';
  ctx.fillRect(0, 0, w, h);

  // Smooth dampened tire-rubber tracks along touchdown/rollout lanes
  const tireGrad = ctx.createLinearGradient(w * 0.24, 0, w * 0.76, 0);
  tireGrad.addColorStop(0, 'rgba(95, 95, 95, 0)');
  tireGrad.addColorStop(0.32, 'rgba(72, 72, 72, 0.72)');
  tireGrad.addColorStop(0.5, 'rgba(130, 130, 130, 0.35)');
  tireGrad.addColorStop(0.68, 'rgba(72, 72, 72, 0.72)');
  tireGrad.addColorStop(1, 'rgba(95, 95, 95, 0)');
  ctx.fillStyle = tireGrad;
  ctx.fillRect(0, 0, w, h);

  // Deterministic pseudo-random standing puddles & wet drainage patches
  let seed = 42071;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 190; i++) {
    const px = rand() * w;
    const py = rand() * h;
    const rx = 14 + rand() * 34;
    const ry = 32 + rand() * 95;
    const grad = ctx.createRadialGradient(px, py, rx * 0.1, px, py, Math.max(rx, ry));
    const dark = Math.floor(22 + rand() * 38);
    grad.addColorStop(0, `rgba(${dark}, ${dark}, ${dark}, 0.85)`);
    grad.addColorStop(0.6, `rgba(${dark + 25}, ${dark + 25}, ${dark + 25}, 0.45)`);
    grad.addColorStop(1, 'rgba(140, 140, 140, 0)');
    ctx.save();
    ctx.translate(px, py);
    ctx.scale(rx / Math.max(rx, ry), ry / Math.max(rx, ry));
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, Math.max(rx, ry), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Fine grooved drainage micro-variation
  for (let i = 0; i < 900; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const s = 135 + Math.floor(rand() * 85);
    ctx.fillStyle = `rgba(${s}, ${s}, ${s}, 0.18)`;
    ctx.fillRect(x, y, 2, 18 + rand() * 48);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return applyAnisotropy(tex, anisotropy, false);
}

/**
 * Soft elongated specular streak texture used for wet-runway reflections of
 * edge lights, threshold bars, and PAPI units during wet/stormy landings.
 */
export function createWetReflectionStreakTexture(): THREE.CanvasTexture {
  const w = 64;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, w, h);
  const vGrad = ctx.createLinearGradient(0, 0, 0, h);
  vGrad.addColorStop(0, 'rgba(255,255,255,0)');
  vGrad.addColorStop(0.28, 'rgba(255,255,255,0.45)');
  vGrad.addColorStop(0.5, 'rgba(255,255,255,0.92)');
  vGrad.addColorStop(0.72, 'rgba(255,255,255,0.45)');
  vGrad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = vGrad;
  ctx.fillRect(0, 0, w, h);

  // Mask edges horizontally to create a smooth glossy reflection ribbon
  ctx.globalCompositeOperation = 'destination-in';
  const hGrad = ctx.createLinearGradient(0, 0, w, 0);
  hGrad.addColorStop(0, 'rgba(255,255,255,0)');
  hGrad.addColorStop(0.32, 'rgba(255,255,255,0.55)');
  hGrad.addColorStop(0.5, 'rgba(255,255,255,1)');
  hGrad.addColorStop(0.68, 'rgba(255,255,255,0.55)');
  hGrad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = hGrad;
  ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = 'source-over';

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}


