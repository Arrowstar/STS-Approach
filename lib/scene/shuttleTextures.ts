import * as THREE from 'three';
import {
  SHUTTLE_FUSELAGE_Z_MAX,
  SHUTTLE_FUSELAGE_Z_MIN,
  WING_STATIONS_RIGHT,
} from './shuttleGeometry';

export interface PbrTextureSet {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  anisotropy: number,
  isColor: boolean
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = anisotropy;
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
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

function drawUsFlag(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number
) {
  ctx.save();
  const stripeH = h / 13;
  for (let i = 0; i < 13; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#a81c22' : '#f4f6f8';
    ctx.fillRect(x, y + i * stripeH, w, stripeH + 0.5);
  }
  const cw = w * 0.42;
  const ch = stripeH * 7;
  ctx.fillStyle = '#14336b';
  ctx.fillRect(x, y, cw, ch);
  ctx.fillStyle = '#eef2f6';
  for (let r = 0; r < 5; r++) {
    for (let c = 0; c < 6; c++) {
      ctx.beginPath();
      ctx.arc(x + cw * (0.1 + c * 0.16), y + ch * (0.12 + r * 0.19), Math.max(0.8, h * 0.025), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.strokeStyle = 'rgba(20, 24, 30, 0.25)';
  ctx.lineWidth = 1;
  ctx.strokeRect(x, y, w, h);
  ctx.restore();
}

function drawNasaMeatball(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number
) {
  ctx.save();
  ctx.fillStyle = '#153b7e';
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fill();

  // Subtle white orbital ellipse
  ctx.strokeStyle = 'rgba(255,255,255,0.8)';
  ctx.lineWidth = Math.max(1, radius * 0.07);
  ctx.beginPath();
  ctx.ellipse(cx, cy, radius * 0.88, radius * 0.34, -0.35, 0, Math.PI * 2);
  ctx.stroke();

  // Red chevron swoosh
  ctx.strokeStyle = '#cf2229';
  ctx.lineWidth = Math.max(1.5, radius * 0.15);
  ctx.beginPath();
  ctx.moveTo(cx - radius * 0.92, cy + radius * 0.56);
  ctx.quadraticCurveTo(cx + radius * 0.04, cy - radius * 0.18, cx + radius * 0.92, cy - radius * 0.62);
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.font = `bold ${Math.max(8, Math.round(radius * 0.44))}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('NASA', cx, cy + 1);
  ctx.restore();
}

/**
 * Generates paired albedo, roughness, and bump maps (1024x1024) for the lofted Orbiter fuselage.
 * UV convention (Three.js flipY = true):
 * - u in [0..1]: 0.0 = belly bottom, 0.25 = starboard (+X), 0.50 = dorsal spine, 0.75 = port (-X), 1.0 = belly bottom
 * - v in [0..1]: 0.0 = nose tip (z = -16.6, canvas y = H), 1.0 = aft bulkhead (z = +13.18, canvas y = 0)
 */
export function createOrbiterFuselageTextures(anisotropy: number): PbrTextureSet {
  const W = 1024;
  const H = 1024;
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

  const rand = seededRng(10305);
  const zSpan = SHUTTLE_FUSELAGE_Z_MAX - SHUTTLE_FUSELAGE_Z_MIN;
  const zToY = (z: number) => (1 - (z - SHUTTLE_FUSELAGE_Z_MIN) / zSpan) * H;
  const uToX = (u: number) => u * W;

  // Base white thermal blanket coat
  ctx.fillStyle = '#e7e9ec';
  ctx.fillRect(0, 0, W, H);
  // Roughness base (~0.52 = 132)
  rCtx.fillStyle = 'rgb(134,134,134)';
  rCtx.fillRect(0, 0, W, H);
  // Bump base
  bCtx.fillStyle = 'rgb(136,136,136)';
  bCtx.fillRect(0, 0, W, H);

  // Subtle white AFRSI quilted thermal blanket & LRSI tile mosaic
  const tileW = 16;
  const tileH = 14;
  for (let y = 0; y < H; y += tileH) {
    const rowOff = (Math.floor(y / tileH) % 2) * (tileW * 0.5);
    for (let x = -tileW; x < W + tileW; x += tileW) {
      const shade = 224 + Math.floor(rand() * 19);
      const warm = Math.floor(rand() * 5);
      ctx.fillStyle = `rgb(${shade}, ${shade - warm * 0.4}, ${shade - warm})`;
      ctx.fillRect(x + rowOff + 1, y + 1, tileW - 1.5, tileH - 1.5);
      // Faint seam groove in bump map
      bCtx.fillStyle = 'rgb(104,104,104)';
      bCtx.fillRect(x + rowOff, y, tileW, 1);
      bCtx.fillRect(x + rowOff, y, 1, tileH);
    }
  }

  // Subtle lengthwise atmospheric re-entry weathering streaks
  for (let i = 0; i < 160; i++) {
    const sx = rand() * W;
    const sy = rand() * H;
    const len = 45 + rand() * 140;
    const grad = ctx.createLinearGradient(sx, sy, sx, sy - len);
    grad.addColorStop(0, `rgba(110, 102, 92, ${0.03 + rand() * 0.045})`);
    grad.addColorStop(1, 'rgba(110, 102, 92, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(sx, sy - len, 2 + rand() * 4, len);
  }

  // Helper: test whether (u, z) belongs to the black HRSI belly thermal shield or RCC nose cap
  const isBlackThermalZone = (u: number, z: number): boolean => {
    if (z < -14.78) return true; // Full black RCC nose cap wrapping around tip
    // Belly wrap half-width measured in U from bottom centerline (u = 0 / u = 1)
    let wrap = 0.165;
    if (z < -10.8) {
      // Sweeps gracefully higher up the nose sides toward the RCC cap
      const t = (-10.8 - z) / (-10.8 - -14.78);
      wrap = 0.165 + Math.pow(t, 1.45) * 0.34;
    } else if (z > 9.5) {
      // Rises gently around aft engine compartment shoulders
      const t = (z - 9.5) / (13.18 - 9.5);
      wrap = 0.165 + t * 0.11;
    }
    const distFromBelly = Math.min(u, 1 - u);
    return distFromBelly <= wrap;
  };

  // Paint staggered black HRSI silica belly tiles + RCC nose cap
  const btW = 10;
  const btH = 10;
  for (let y = 0; y < H; y += btH) {
    const v = 1 - (y + btH * 0.5) / H;
    const z = SHUTTLE_FUSELAGE_Z_MIN + v * zSpan;
    const rowOff = (Math.floor(y / btH) % 2) * (btW * 0.5);
    for (let x = -btW; x < W + btW; x += btW) {
      const u = (((x + rowOff + btW * 0.5) / W) % 1 + 1) % 1;
      if (!isBlackThermalZone(u, z)) continue;

      const isRcc = z < -14.78;
      const baseV = isRcc ? 24 + Math.floor(rand() * 14) : 26 + Math.floor(rand() * 24);
      ctx.fillStyle = `rgb(${baseV}, ${baseV + 2}, ${baseV + 4})`;
      ctx.fillRect(x + rowOff, y, btW, btH);
      // Slight tile-face relief gap
      if (!isRcc) {
        ctx.strokeStyle = 'rgba(72, 76, 84, 0.25)';
        ctx.lineWidth = 0.8;
        ctx.strokeRect(x + rowOff + 0.5, y + 0.5, btW - 1, btH - 1);
      }

      const roughV = isRcc ? 162 : 210 + Math.floor(rand() * 16);
      rCtx.fillStyle = `rgb(${roughV},${roughV},${roughV})`;
      rCtx.fillRect(x + rowOff, y, btW, btH);

      bCtx.fillStyle = 'rgb(160,160,160)';
      bCtx.fillRect(x + rowOff + 1, y + 1, btW - 2, btH - 2);
      bCtx.fillStyle = 'rgb(82,82,82)';
      bCtx.fillRect(x + rowOff, y, btW, 1);
      bCtx.fillRect(x + rowOff, y, 1, btH);
    }
  }

  // Soft scorched tan boundary feather along black-to-white chine transition
  for (let side of [-1, 1]) {
    ctx.strokeStyle = 'rgba(74, 68, 60, 0.35)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    for (let z = -14.75; z <= 13.0; z += 0.25) {
      let wrap = 0.165;
      if (z < -10.8) wrap = 0.165 + Math.pow((-10.8 - z) / 3.98, 1.45) * 0.34;
      else if (z > 9.5) wrap = 0.165 + ((z - 9.5) / 3.68) * 0.11;
      const u = side === 1 ? wrap : 1 - wrap;
      const px = uToX(u);
      const py = zToY(z);
      if (z === -14.75) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
  }

  // Subtle RCC nose cap stagnation highlight seam band
  const rccY = zToY(-14.78);
  ctx.fillStyle = 'rgba(18, 20, 24, 0.65)';
  ctx.fillRect(0, rccY - 3, W, 6);

  // Subtle dorsal anti-glare black windshield frame strip baked onto brow region (backed by flush 3D glass panes!)
  const browTop = zToY(-8.75);
  const browBot = zToY(-10.85);
  ctx.fillStyle = '#20242a';
  ctx.fillRect(uToX(0.355), browTop, uToX(0.29), browBot - browTop);
  rCtx.fillStyle = 'rgb(200,200,200)';
  rCtx.fillRect(uToX(0.355), browTop, uToX(0.29), browBot - browTop);

  // Forward Reaction Control System (RCS) thruster port panels on nose sides
  const drawRcsPanel = (uCenter: number, zCenter: number) => {
    const cx = uToX(uCenter);
    const cy = zToY(zCenter);
    ctx.strokeStyle = 'rgba(55, 60, 68, 0.55)';
    ctx.lineWidth = 2;
    ctx.strokeRect(cx - 28, cy - 26, 56, 52);
    // Cluster of tiny dark circular thruster ports
    const pts = [
      [-14, -12], [0, -14], [14, -12],
      [-16, 4], [16, 4], [0, 14],
    ];
    ctx.fillStyle = '#181b20';
    for (const [dx, dy] of pts) {
      ctx.beginPath();
      ctx.arc(cx + dx, cy + dy, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
  };
  drawRcsPanel(0.34, -13.1);
  drawRcsPanel(0.66, -13.1);

  // Port-side Star-Tracker optical door recesses
  ctx.fillStyle = '#272c34';
  ctx.fillRect(uToX(0.635), zToY(-11.3), 18, 12);
  ctx.fillRect(uToX(0.635), zToY(-11.95), 18, 12);

  // Payload Bay Doors seam lines, radiator panel ribbing & latch dots (z = -5.6 to +12.3, u = 0.29..0.71)
  const pbdTop = zToY(12.25);
  const pbdBot = zToY(-5.6);
  const pbdL = uToX(0.29);
  const pbdR = uToX(0.71);

  // Faint off-white recessed interior shade for radiator panels inside payload bay doors
  ctx.fillStyle = 'rgba(202, 210, 220, 0.26)';
  ctx.fillRect(pbdL + 8, pbdTop + 6, pbdR - pbdL - 16, pbdBot - pbdTop - 12);

  // Crisp centerline parting seam (u = 0.50)
  ctx.fillStyle = '#333840';
  ctx.fillRect(uToX(0.5) - 2.5, pbdTop, 5, pbdBot - pbdTop);
  bCtx.fillStyle = 'rgb(40,40,40)';
  bCtx.fillRect(uToX(0.5) - 2.5, pbdTop, 5, pbdBot - pbdTop);

  // Outer hinge seams (port & starboard)
  ctx.fillStyle = '#484f58';
  ctx.fillRect(pbdL - 1.5, pbdTop, 3, pbdBot - pbdTop);
  ctx.fillRect(pbdR - 1.5, pbdTop, 3, pbdBot - pbdTop);

  // Transverse bulkhead seam dividers along payload bay doors (4 segments per door)
  ctx.strokeStyle = 'rgba(62, 68, 76, 0.55)';
  ctx.lineWidth = 2;
  for (let i = 0; i <= 4; i++) {
    const py = pbdTop + (i / 4) * (pbdBot - pbdTop);
    ctx.beginPath();
    ctx.moveTo(pbdL, py);
    ctx.lineTo(pbdR, py);
    ctx.stroke();
    bCtx.strokeStyle = 'rgb(65,65,65)';
    bCtx.lineWidth = 2;
    bCtx.beginPath();
    bCtx.moveTo(pbdL, py);
    bCtx.lineTo(pbdR, py);
    bCtx.stroke();
  }

  // Subtle latch rivets flanking center parting seam
  ctx.fillStyle = 'rgba(40, 46, 54, 0.55)';
  for (let y = pbdTop + 18; y < pbdBot - 12; y += 26) {
    ctx.fillRect(uToX(0.5) - 8, y, 3, 5);
    ctx.fillRect(uToX(0.5) + 5, y, 3, 5);
  }

  // Port-side Crew Entry Hatch (just forward of left wing strake)
  const hx = uToX(0.75);
  const hy = zToY(-6.6);
  ctx.save();
  ctx.strokeStyle = '#383e47';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(hx, hy, 18, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#18202b';
  ctx.beginPath();
  ctx.arc(hx, hy - 3, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Crisp subtle black thermal border band around aft fuselage face
  ctx.fillStyle = '#1d2025';
  ctx.fillRect(0, 0, W, zToY(12.88));
  rCtx.fillStyle = 'rgb(212,212,212)';
  rCtx.fillRect(0, 0, W, zToY(12.88));

  // Side Flank Livery: Upright American Flag & NASA Meatball (oriented cleanly nose->tail on BOTH sides!)
  // Starboard (+X, u ~ 0.25): nose is toward +y (down in canvas), so rotate +PI/2 so text is upright & horizontal along fuselage!
  const drawSideLivery = (uPos: number, isStarboard: boolean) => {
    const cx = uToX(uPos);
    const cy = zToY(5.8);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(isStarboard ? Math.PI / 2 : -Math.PI / 2);
    // American flag + bold USA lettering
    drawUsFlag(ctx, -44, -20, 44, 24);
    ctx.fillStyle = '#18202c';
    ctx.font = 'bold 24px sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('USA', 8, -7);
    ctx.restore();

    // Classic NASA circular meatball further forward on upper flank
    const ny = zToY(-1.8);
    ctx.save();
    ctx.translate(cx, ny);
    ctx.rotate(isStarboard ? Math.PI / 2 : -Math.PI / 2);
    drawNasaMeatball(ctx, 0, 0, 22);
    ctx.restore();
  };
  drawSideLivery(0.245, true);
  drawSideLivery(0.755, false);

  return {
    map: finalizeTexture(cCanvas, anisotropy, true),
    roughnessMap: finalizeTexture(rCanvas, anisotropy, false),
    bumpMap: finalizeTexture(bCanvas, anisotropy, false),
  };
}

/**
 * Generates paired albedo, roughness, and bump maps (1024x1024) for BOTH double-delta wings.
 * UV atlas matches shuttleGeometry.ts buildDoubleDeltaWingGeometry():
 * - Upper wing surface: v in [0.52..0.98] -> canvas y in [0.02H..0.48H]
 * - Lower wing surface: v in [0.02..0.48] -> canvas y in [0.52H..0.98H]
 * - Full wingspan u in [0..1] covers x = -11.9 .. +11.9
 */
export function createOrbiterWingTextures(anisotropy: number): PbrTextureSet {
  const W = 1024;
  const H = 1024;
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

  const rand = seededRng(20409);
  const maxSpan = 11.9;
  const zMin = -10.8;
  const zMax = 12.6;

  const xToPx = (x: number) => ((x + maxSpan) / (maxSpan * 2)) * W;
  const upperZToPy = (z: number) => (1 - (0.52 + ((z - zMin) / (zMax - zMin)) * 0.46)) * H;
  const lowerZToPy = (z: number) => (1 - (0.02 + ((z - zMin) / (zMax - zMin)) * 0.46)) * H;

  // --- UPPER HALF (canvas y = 0..H/2): white LRSI/AFRSI tiles ---
  ctx.fillStyle = '#e7eaee';
  ctx.fillRect(0, 0, W, H * 0.5);
  rCtx.fillStyle = 'rgb(132,132,132)';
  rCtx.fillRect(0, 0, W, H * 0.5);
  bCtx.fillStyle = 'rgb(136,136,136)';
  bCtx.fillRect(0, 0, W, H * 0.5);

  for (let y = 0; y < H * 0.5; y += 16) {
    for (let x = 0; x < W; x += 16) {
      const s = 224 + Math.floor(rand() * 20);
      ctx.fillStyle = `rgb(${s}, ${s - 1}, ${s - 2})`;
      ctx.fillRect(x + 1, y + 1, 14, 14);
      bCtx.fillStyle = 'rgb(106,106,106)';
      bCtx.fillRect(x, y, 16, 1);
      bCtx.fillRect(x, y, 1, 16);
    }
  }

  // Subtle wing inspection panel grid & re-entry flow streaks
  ctx.strokeStyle = 'rgba(85, 92, 102, 0.25)';
  ctx.lineWidth = 1.5;
  for (const wx of [-9.5, -7.0, -4.5, 4.5, 7.0, 9.5]) {
    ctx.beginPath();
    ctx.moveTo(xToPx(wx), 0);
    ctx.lineTo(xToPx(wx), H * 0.5);
    ctx.stroke();
  }

  // Paint bold black RCC leading edge strip + black wingtips + elevon hinge border on UPPER wing
  const drawRccWingEdge = (side: 1 | -1) => {
    ctx.save();
    ctx.strokeStyle = '#181b20';
    ctx.lineWidth = 34;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    WING_STATIONS_RIGHT.forEach((st, idx) => {
      const px = xToPx(st.x * side);
      const py = upperZToPy(st.leZ);
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.stroke();

    // Matching rough matte RCC band
    rCtx.strokeStyle = 'rgb(174,174,174)';
    rCtx.lineWidth = 34;
    rCtx.lineCap = 'round';
    rCtx.lineJoin = 'round';
    rCtx.beginPath();
    WING_STATIONS_RIGHT.forEach((st, idx) => {
      const px = xToPx(st.x * side);
      const py = upperZToPy(st.leZ);
      if (idx === 0) rCtx.moveTo(px, py);
      else rCtx.lineTo(px, py);
    });
    rCtx.stroke();

    // Wingtip black thermal cap stripe
    ctx.fillStyle = '#1a1d22';
    const tipX = side === 1 ? xToPx(11.42) : xToPx(-11.95);
    ctx.fillRect(tipX, upperZToPy(12.6), 24, upperZToPy(8.0) - upperZToPy(12.6));
    ctx.restore();
  };
  drawRccWingEdge(1);
  drawRccWingEdge(-1);

  // Subtle trailing edge black hinge border on upper wing
  ctx.fillStyle = '#20242a';
  ctx.fillRect(0, upperZToPy(12.65), W, upperZToPy(11.55) - upperZToPy(12.65));

  // Iconic NASA wing markings: American flag on port (-X) wing, bold USA on starboard (+X) wing
  // Starboard (+X) wing: "USA"
  ctx.save();
  ctx.translate(xToPx(6.9), upperZToPy(7.6));
  ctx.fillStyle = '#141923';
  ctx.font = 'bold 52px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('USA', 0, 0);
  ctx.restore();

  // Port (-X) wing: Crisp American Flag
  drawUsFlag(ctx, xToPx(-8.8), upperZToPy(9.2), 108, 60);

  // Subtle NASA red/blue accent line & dark wing-root walkways
  ctx.fillStyle = 'rgba(42, 48, 56, 0.45)';
  ctx.fillRect(xToPx(2.8), upperZToPy(10.8), 10, upperZToPy(0.5) - upperZToPy(10.8));
  ctx.fillRect(xToPx(-3.0), upperZToPy(10.8), 10, upperZToPy(0.5) - upperZToPy(10.8));

  // --- LOWER HALF (canvas y = H/2..H): black HRSI thermal protection belly tiles ---
  ctx.fillStyle = '#1b1e23';
  ctx.fillRect(0, H * 0.5, W, H * 0.5);
  rCtx.fillStyle = 'rgb(214,214,214)';
  rCtx.fillRect(0, H * 0.5, W, H * 0.5);
  bCtx.fillStyle = 'rgb(130,130,130)';
  bCtx.fillRect(0, H * 0.5, W, H * 0.5);

  const tSz = 10;
  for (let y = Math.floor(H * 0.5); y < H; y += tSz) {
    const rowOff = (Math.floor(y / tSz) % 2) * (tSz * 0.5);
    for (let x = -tSz; x < W + tSz; x += tSz) {
      const s = 22 + Math.floor(rand() * 26);
      ctx.fillStyle = `rgb(${s}, ${s + 1}, ${s + 4})`;
      ctx.fillRect(x + rowOff + 0.5, y + 0.5, tSz - 1, tSz - 1);
      bCtx.fillStyle = 'rgb(88,88,88)';
      bCtx.fillRect(x + rowOff, y, tSz, 1);
      bCtx.fillRect(x + rowOff, y, 1, tSz);
    }
  }

  // Plasma heating scorch streaks flowing aft from leading edges on underside
  for (let i = 0; i < 140; i++) {
    const px = rand() * W;
    const py = H * 0.52 + rand() * H * 0.44;
    ctx.fillStyle = `rgba(92, 86, 78, ${0.06 + rand() * 0.08})`;
    ctx.fillRect(px, py, 2 + rand() * 3, 25 + rand() * 65);
  }

  // Outlined Main Landing Gear Bay Doors on underside at x = +/-3.45, z = +4.8..+9.0
  for (const side of [-1, 1]) {
    const lx = xToPx(side * 3.45) - 34;
    const ly = lowerZToPy(9.2);
    const lh = lowerZToPy(4.6) - ly;
    ctx.strokeStyle = 'rgba(130, 136, 146, 0.48)';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(lx, ly, 68, lh);
  }

  return {
    map: finalizeTexture(cCanvas, anisotropy, true),
    roughnessMap: finalizeTexture(rCanvas, anisotropy, false),
    bumpMap: finalizeTexture(bCanvas, anisotropy, false),
  };
}

/**
 * Generates paired albedo, roughness, and bump maps (512x512) for the vertical stabilizer fin.
 * UV u = chord front->back (0..1), v = root->tip (0..1).
 */
export function createOrbiterFinTextures(anisotropy: number): PbrTextureSet {
  const W = 512;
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

  const rand = seededRng(30511);

  ctx.fillStyle = '#e7eaee';
  ctx.fillRect(0, 0, W, H);
  rCtx.fillStyle = 'rgb(132,132,132)';
  rCtx.fillRect(0, 0, W, H);
  bCtx.fillStyle = 'rgb(138,138,138)';
  bCtx.fillRect(0, 0, W, H);

  for (let y = 0; y < H; y += 20) {
    for (let x = 0; x < W; x += 20) {
      const s = 224 + Math.floor(rand() * 20);
      ctx.fillStyle = `rgb(${s}, ${s - 1}, ${s - 2})`;
      ctx.fillRect(x + 1, y + 1, 18, 18);
      bCtx.fillStyle = 'rgb(106,106,106)';
      bCtx.fillRect(x, y, 20, 1);
      bCtx.fillRect(x, y, 1, 20);
    }
  }

  // Dark thermal leading-edge protection strip along swept front edge
  ctx.fillStyle = '#1b1f25';
  ctx.fillRect(0, 0, 42, H);
  rCtx.fillStyle = 'rgb(192,192,192)';
  rCtx.fillRect(0, 0, 42, H);

  // Dark vertical hinge divider seam near rudder/speedbrake attachment
  ctx.fillStyle = '#313740';
  ctx.fillRect(W - 18, 0, 18, H);

  // Dark upper tail cap trim band
  ctx.fillStyle = '#1f2329';
  ctx.fillRect(0, 0, W, 22);

  // Classic crisp American flag + subtle technical striping on tail
  drawUsFlag(ctx, 180, 140, 175, 96);
  ctx.fillStyle = '#1f2937';
  ctx.font = 'bold 28px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('NASA', 268, 285);

  return {
    map: finalizeTexture(cCanvas, anisotropy, true),
    roughnessMap: finalizeTexture(rCanvas, anisotropy, false),
    bumpMap: finalizeTexture(bCanvas, anisotropy, false),
  };
}

/**
 * Generates OMS/RCS pod livery texture with white thermal blankets, black thermal leading trim,
 * and dark aft RCS nozzle bulkhead.
 */
export function createOrbiterOmsTexture(anisotropy: number): THREE.CanvasTexture {
  const W = 512;
  const H = 256;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  const rand = seededRng(40617);

  ctx.fillStyle = '#e7eaee';
  ctx.fillRect(0, 0, W, H);
  for (let y = 0; y < H; y += 16) {
    for (let x = 0; x < W; x += 16) {
      const s = 224 + Math.floor(rand() * 20);
      ctx.fillStyle = `rgb(${s}, ${s - 1}, ${s - 2})`;
      ctx.fillRect(x + 1, y + 1, 14, 14);
    }
  }

  // Forward fairing dark thermal tip (v=0 -> canvas y=H)
  ctx.fillStyle = '#20242a';
  ctx.fillRect(0, H * 0.82, W, H * 0.18);
  // Aft RCS bulkhead dark TPS face (v=1 -> canvas y=0)
  ctx.fillStyle = '#191c22';
  ctx.fillRect(0, 0, W, H * 0.14);

  // Subtle dark lower edge thermal band matching fuselage chine
  ctx.fillStyle = '#20242a';
  ctx.fillRect(0, H * 0.14, W * 0.14, H * 0.7);
  ctx.fillRect(W * 0.86, H * 0.14, W * 0.14, H * 0.7);

  // Subtle red/orange aft RCS warning stripe & panel line
  ctx.strokeStyle = 'rgba(40, 44, 52, 0.45)';
  ctx.lineWidth = 2;
  ctx.strokeRect(12, H * 0.2, W - 24, H * 0.56);

  return finalizeTexture(canvas, anisotropy, true);
}
