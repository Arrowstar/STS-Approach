import * as THREE from 'three';
import { CHUTE_RADIAL_GORES, RING_SAIL_BANDS } from './chuteAnimation';

export interface ChuteTextureSet {
  canopyMap: THREE.CanvasTexture;
  canopyRoughnessMap: THREE.CanvasTexture;
  canopyBumpMap: THREE.CanvasTexture;
  pilotMap: THREE.CanvasTexture;
}

function finalizeCanvasTexture(
  canvas: HTMLCanvasElement,
  anisotropy: number,
  isColor: boolean,
  wrapS: THREE.Wrapping = THREE.RepeatWrapping
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = anisotropy;
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = wrapS;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

function seededRng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Generates high-resolution procedural PBR textures for the NASA Space Shuttle 40-ft
 * Kevlar/nylon ring-sail drag chute (albedo sRGB, linear roughness, linear bump)
 * plus a crisp alternating gore texture for the 9-ft conical pilot chute.
 */
export function createDragChuteTextures(anisotropy: number): ChuteTextureSet {
  const W = 1024;
  const H = 512;
  const cCanvas = document.createElement('canvas');
  cCanvas.width = W;
  cCanvas.height = H;
  const ctx = cCanvas.getContext('2d')!;

  const rCanvas = document.createElement('canvas');
  rCanvas.width = W;
  rCanvas.height = H;
  const rCtx = rCanvas.getContext('2d')!;

  const bCanvas = document.createElement('canvas');
  bCanvas.width = W;
  bCanvas.height = H;
  const bCtx = bCanvas.getContext('2d')!;

  const rand = seededRng(54107);

  // Neutral dark seam base (gaps between UV bands stay clean)
  ctx.fillStyle = '#ddd7cb';
  ctx.fillRect(0, 0, W, H);
  // Nylon ripstop base roughness (~0.78 = 199)
  rCtx.fillStyle = 'rgb(202,202,202)';
  rCtx.fillRect(0, 0, W, H);
  // Bump mid-plane
  bCtx.fillStyle = 'rgb(132,132,132)';
  bCtx.fillRect(0, 0, W, H);

  // Paint each of the 4 authentic alternating international orange & bleached cream ring-sail bands
  for (const spec of RING_SAIL_BANDS) {
    // Three.js flipY = true => canvas y = (1 - v) * H
    const yTop = (1 - spec.vEnd) * H;
    const yBot = (1 - spec.vStart) * H;
    const bandH = yBot - yTop;

    const grad = ctx.createLinearGradient(0, yTop, 0, yBot);
    if (spec.band === 'orange') {
      grad.addColorStop(0, '#cf3d14');
      grad.addColorStop(0.18, '#e34e1c');
      grad.addColorStop(0.5, '#ea5c24');
      grad.addColorStop(0.84, '#d94518');
      grad.addColorStop(1, '#bd3611');
    } else {
      grad.addColorStop(0, '#e6e0d5');
      grad.addColorStop(0.2, '#f5f2eb');
      grad.addColorStop(0.55, '#faf8f3');
      grad.addColorStop(0.85, '#eee9df');
      grad.addColorStop(1, '#dfd8cc');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, yTop, W, bandH);

    // Subtle matte fabric roughness slightly rougher on reinforced orange panels
    rCtx.fillStyle = spec.band === 'orange' ? 'rgb(212,212,212)' : 'rgb(198,198,198)';
    rCtx.fillRect(0, yTop, W, bandH);

    // Fine ripstop nylon cross-hatch weave grid in bump + delicate albedo tint
    const gridPx = 8;
    bCtx.fillStyle = 'rgb(148,148,148)';
    ctx.fillStyle = spec.band === 'orange' ? 'rgba(130,30,8,0.06)' : 'rgba(120,112,96,0.05)';
    for (let x = 0; x < W; x += gridPx) {
      bCtx.fillRect(x, yTop, 1, bandH);
      ctx.fillRect(x, yTop, 1, bandH);
    }
    for (let y = yTop; y < yBot; y += gridPx) {
      bCtx.fillRect(0, y, W, 1);
      ctx.fillRect(0, y, W, 1);
    }

    // Slight panel-to-panel gore weathering variation
    const goreW = W / CHUTE_RADIAL_GORES;
    for (let g = 0; g < CHUTE_RADIAL_GORES; g++) {
      const gx = g * goreW;
      const shade = (rand() - 0.5) * 0.06;
      ctx.fillStyle = shade > 0 ? `rgba(255,248,236,${shade})` : `rgba(38,28,22,${-shade})`;
      ctx.fillRect(gx, yTop, goreW, bandH);
    }

    // Heavy stitched reinforcement hem tape along leading & trailing edges of each ring sail
    const tapeH = 6;
    ctx.fillStyle = spec.band === 'orange' ? '#a62c0c' : '#cfc7b9';
    ctx.fillRect(0, yTop, W, tapeH);
    ctx.fillRect(0, yBot - tapeH, W, tapeH);
    bCtx.fillStyle = 'rgb(184,184,184)';
    bCtx.fillRect(0, yTop, W, tapeH);
    bCtx.fillRect(0, yBot - tapeH, W, tapeH);

    // Subtle dark stitch dashed line inside hem tape
    ctx.fillStyle = 'rgba(28,24,20,0.28)';
    for (let x = 0; x < W; x += 6) {
      ctx.fillRect(x, yTop + 2, 3, 2);
      ctx.fillRect(x, yBot - 4, 3, 2);
    }
  }

  // 28 crisp Kevlar radial suspension seam ribbons running crown-to-skirt
  const goreStep = W / CHUTE_RADIAL_GORES;
  for (let g = 0; g < CHUTE_RADIAL_GORES; g++) {
    const rx = Math.round(g * goreStep);
    ctx.fillStyle = '#d4cec1';
    ctx.fillRect(rx - 2, 0, 4, H);
    ctx.fillStyle = 'rgba(42,38,34,0.34)';
    ctx.fillRect(rx - 1, 0, 1, H);
    ctx.fillRect(rx + 1, 0, 1, H);

    bCtx.fillStyle = 'rgb(198,198,198)';
    bCtx.fillRect(rx - 2, 0, 4, H);
    rCtx.fillStyle = 'rgb(182,182,182)';
    rCtx.fillRect(rx - 2, 0, 4, H);
  }

  // Pilot chute texture (512x256): high-vis alternating orange & white radial panels
  const pW = 512;
  const pH = 256;
  const pCanvas = document.createElement('canvas');
  pCanvas.width = pW;
  pCanvas.height = pH;
  const pCtx = pCanvas.getContext('2d')!;
  const pGores = 8;
  for (let g = 0; g < pGores; g++) {
    pCtx.fillStyle = g % 2 === 0 ? '#e64d1c' : '#f4f0e7';
    pCtx.fillRect((g * pW) / pGores, 0, pW / pGores + 1, pH);
    pCtx.fillStyle = 'rgba(35,30,26,0.32)';
    pCtx.fillRect((g * pW) / pGores, 0, 2, pH);
  }
  // Darkened crown trim & reinforced skirt rim
  pCtx.fillStyle = '#b8320f';
  pCtx.fillRect(0, 0, pW, 18);
  pCtx.fillStyle = '#cbc3b4';
  pCtx.fillRect(0, pH - 18, pW, 18);

  return {
    canopyMap: finalizeCanvasTexture(cCanvas, anisotropy, true, THREE.RepeatWrapping),
    canopyRoughnessMap: finalizeCanvasTexture(rCanvas, anisotropy, false, THREE.RepeatWrapping),
    canopyBumpMap: finalizeCanvasTexture(bCanvas, anisotropy, false, THREE.RepeatWrapping),
    pilotMap: finalizeCanvasTexture(pCanvas, anisotropy, true, THREE.RepeatWrapping),
  };
}
