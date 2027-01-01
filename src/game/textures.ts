import * as THREE from 'three';
import type { LightingPreset, WorldTheme } from './types';

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  repeatX = 1,
  repeatY = 1,
  srgb = true
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = repeatX > 1 ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapT = repeatY > 1 ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

export interface RoadMaps {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

export interface SidewalkMaps {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
}

export interface BuildingMaps {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  emissiveMap: THREE.CanvasTexture;
}

export class TextureBank {
  private readonly cache = new Map<string, THREE.CanvasTexture>();

  getRoadMaps(theme: WorldTheme, preset: LightingPreset): RoadMaps {
    const wet = theme.wetRoad || preset.wetBoost;
    const key = `road_pbr_${theme.id}_${wet ? 'wet' : 'dry'}`;
    if (this.cache.has(`${key}_map`)) {
      return {
        map: this.cache.get(`${key}_map`)!,
        bumpMap: this.cache.get(`${key}_bump`)!,
        roughnessMap: this.cache.get(`${key}_rough`)!,
      };
    }

    const [cMap, mCtx] = makeCanvas(512, 512);
    const [cBump, bCtx] = makeCanvas(512, 512);
    const [cRough, rCtx] = makeCanvas(512, 512);

    // Base realistic asphalt tones (slightly darker when wet, always legible at night)
    mCtx.fillStyle = wet ? '#31394a' : theme.id === 1 ? '#4b515c' : '#3a404c';
    mCtx.fillRect(0, 0, 512, 512);
    bCtx.fillStyle = '#808080';
    bCtx.fillRect(0, 0, 512, 512);
    rCtx.fillStyle = wet ? '#b0b0b0' : '#dedede';
    rCtx.fillRect(0, 0, 512, 512);

    // Fine aggregate mineral grain
    for (let i = 0; i < 9000; i++) {
      const x = Math.random() * 512;
      const y = Math.random() * 512;
      const s = 1 + (Math.random() > 0.7 ? 1 : 0);
      const bright = Math.random() > 0.5;
      mCtx.fillStyle = bright
        ? `rgba(255,255,255,${0.03 + Math.random() * 0.055})`
        : `rgba(0,0,0,${0.05 + Math.random() * 0.08})`;
      mCtx.fillRect(x, y, s, s);
      bCtx.fillStyle = bright ? 'rgba(220,220,220,0.32)' : 'rgba(40,40,40,0.35)';
      bCtx.fillRect(x, y, s, s);
    }

    // Worn tire tracks across 3 lanes (slightly smoother roughness!)
    const laneCenters = [108, 256, 404];
    for (const cx of laneCenters) {
      for (const off of [-24, 24]) {
        const g = mCtx.createLinearGradient(cx + off - 14, 0, cx + off + 14, 0);
        g.addColorStop(0, 'rgba(0,0,0,0)');
        g.addColorStop(0.5, 'rgba(0,0,0,0.16)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        mCtx.fillStyle = g;
        mCtx.fillRect(cx + off - 14, 0, 28, 512);

        rCtx.fillStyle = wet ? 'rgba(70,70,70,0.55)' : 'rgba(180,180,180,0.45)';
        rCtx.fillRect(cx + off - 9, 0, 18, 512);
      }
    }

    // Subtle sealed tar expansion seams
    mCtx.fillStyle = 'rgba(15,18,24,0.42)';
    bCtx.fillStyle = '#383838';
    mCtx.fillRect(0, 184, 512, 3);
    bCtx.fillRect(0, 184, 512, 3);
    mCtx.fillRect(0, 418, 512, 2);
    bCtx.fillRect(0, 418, 512, 2);

    // Wet mirror puddles in roughness map (dark = shiny reflection!)
    if (wet) {
      for (let i = 0; i < 12; i++) {
        const px = 48 + Math.random() * 416;
        const py = Math.random() * 512;
        const rx = 28 + Math.random() * 55;
        const ry = 22 + Math.random() * 68;
        const pg = rCtx.createRadialGradient(px, py, 4, px, py, Math.max(rx, ry));
        pg.addColorStop(0, 'rgba(20,20,20,0.92)');
        pg.addColorStop(0.7, 'rgba(35,35,35,0.65)');
        pg.addColorStop(1, 'rgba(160,160,160,0)');
        rCtx.fillStyle = pg;
        rCtx.beginPath();
        rCtx.ellipse(px, py, rx, ry, 0, 0, Math.PI * 2);
        rCtx.fill();

        const mg = mCtx.createRadialGradient(px, py, 4, px, py, Math.max(rx, ry));
        mg.addColorStop(0, 'rgba(10,15,28,0.38)');
        mg.addColorStop(1, 'rgba(10,15,28,0)');
        mCtx.fillStyle = mg;
        mCtx.beginPath();
        mCtx.ellipse(px, py, rx, ry, 0, 0, Math.PI * 2);
        mCtx.fill();
      }
    }

    // Road edge solid stripes & worn painted dashes
    mCtx.fillStyle = theme.roadEdgeColor;
    mCtx.fillRect(16, 0, 12, 512);
    mCtx.fillRect(484, 0, 12, 512);

    mCtx.fillStyle = theme.id === 2 ? '#f6d247' : '#f1f5f9';
    for (let y = 0; y < 512; y += 128) {
      mCtx.fillRect(178, y + 18, 9, 64);
      mCtx.fillRect(325, y + 18, 9, 64);
      // Slight paint grain wear
      rCtx.fillStyle = '#cfcfcf';
      rCtx.fillRect(178, y + 18, 9, 64);
      rCtx.fillRect(325, y + 18, 9, 64);
    }

    const map = finalizeTexture(cMap, 1, 2, true);
    const bumpMap = finalizeTexture(cBump, 1, 2, false);
    const roughnessMap = finalizeTexture(cRough, 1, 2, false);

    this.cache.set(`${key}_map`, map);
    this.cache.set(`${key}_bump`, bumpMap);
    this.cache.set(`${key}_rough`, roughnessMap);
    return { map, bumpMap, roughnessMap };
  }

  getSidewalkMaps(theme: WorldTheme): SidewalkMaps {
    const key = `sidewalk_pbr_${theme.id}`;
    if (this.cache.has(`${key}_map`)) {
      return {
        map: this.cache.get(`${key}_map`)!,
        bumpMap: this.cache.get(`${key}_bump`)!,
      };
    }

    const [cMap, mCtx] = makeCanvas(256, 256);
    const [cBump, bCtx] = makeCanvas(256, 256);
    mCtx.fillStyle = theme.id === 3 ? '#3b344d' : theme.id === 5 ? '#353e4a' : '#cfc9bf';
    mCtx.fillRect(0, 0, 256, 256);
    bCtx.fillStyle = '#b0b0b0';
    bCtx.fillRect(0, 0, 256, 256);

    // Individual concrete stone tile variation
    for (let ty = 0; ty < 4; ty++) {
      for (let tx = 0; tx < 4; tx++) {
        const shade = ((tx * 7 + ty * 13) % 5) * 4 - 8;
        mCtx.fillStyle = `rgba(${shade > 0 ? 255 : 0},${shade > 0 ? 255 : 0},${shade > 0 ? 255 : 0},${Math.abs(shade) / 140})`;
        mCtx.fillRect(tx * 64 + 3, ty * 64 + 3, 58, 58);
      }
    }
    // Concrete grit
    for (let i = 0; i < 1600; i++) {
      mCtx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.08)';
      mCtx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
    }

    // Recessed grout lines
    mCtx.strokeStyle = 'rgba(20,22,26,0.42)';
    mCtx.lineWidth = 3;
    bCtx.strokeStyle = '#303030';
    bCtx.lineWidth = 4;
    for (let i = 0; i <= 256; i += 64) {
      mCtx.beginPath(); mCtx.moveTo(0, i); mCtx.lineTo(256, i); mCtx.stroke();
      mCtx.beginPath(); mCtx.moveTo(i, 0); mCtx.lineTo(i, 256); mCtx.stroke();
      bCtx.beginPath(); bCtx.moveTo(0, i); bCtx.lineTo(256, i); bCtx.stroke();
      bCtx.beginPath(); bCtx.moveTo(i, 0); bCtx.lineTo(i, 256); bCtx.stroke();
    }

    const map = finalizeTexture(cMap, 1, 3, true);
    const bumpMap = finalizeTexture(cBump, 1, 3, false);
    this.cache.set(`${key}_map`, map);
    this.cache.set(`${key}_bump`, bumpMap);
    return { map, bumpMap };
  }

  getBuildingMaps(theme: WorldTheme, variant: number, lit: boolean): BuildingMaps {
    const key = `bldg_pbr_${theme.id}_${variant}_${lit ? 'lit' : 'day'}`;
    if (this.cache.has(`${key}_map`)) {
      return {
        map: this.cache.get(`${key}_map`)!,
        bumpMap: this.cache.get(`${key}_bump`)!,
        emissiveMap: this.cache.get(`${key}_emit`)!,
      };
    }

    const basePalettes: Record<number, string[]> = {
      1: ['#d8cfc2', '#c8b8a6', '#b86f58', '#d5c1a8', '#9ea9b2', '#dfd8ce'],
      2: ['#7b8a99', '#5a6b7c', '#9daab5', '#4b5c6e', '#a49b91', '#677787'],
      3: ['#2d2740', '#382a3e', '#263042', '#3c2e45', '#2a3345', '#342c3c'],
      4: ['#7d584b', '#6b4e5a', '#8c6953', '#5c4b5c', '#946f5c', '#6e5863'],
      5: ['#2b3b52', '#354354', '#273647', '#3a4a5e', '#2f3d4f', '#243040'],
    };
    const base = basePalettes[theme.id][variant % 6];
    const [cMap, mCtx] = makeCanvas(256, 512);
    const [cBump, bCtx] = makeCanvas(256, 512);
    const [cEmit, eCtx] = makeCanvas(256, 512);

    // Base plaster / brick / steel facade
    mCtx.fillStyle = base;
    mCtx.fillRect(0, 0, 256, 512);
    bCtx.fillStyle = '#c8c8c8';
    bCtx.fillRect(0, 0, 256, 512);
    eCtx.fillStyle = '#000000';
    eCtx.fillRect(0, 0, 256, 512);

    // Subtle stone/brick masonry texture
    for (let y = 0; y < 512; y += 16) {
      mCtx.fillStyle = 'rgba(0,0,0,0.06)';
      mCtx.fillRect(0, y, 256, 1);
      bCtx.fillStyle = '#a8a8a8';
      bCtx.fillRect(0, y, 256, 1);
    }
    for (let i = 0; i < 1800; i++) {
      mCtx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.045)';
      mCtx.fillRect(Math.random() * 256, Math.random() * 512, 3, 2);
    }

    // Architectural concrete pilasters on edges
    mCtx.fillStyle = 'rgba(0,0,0,0.16)';
    mCtx.fillRect(0, 0, 14, 512);
    mCtx.fillRect(242, 0, 14, 512);
    bCtx.fillStyle = '#f0f0f0';
    bCtx.fillRect(0, 0, 14, 512);
    bCtx.fillRect(242, 0, 14, 512);

    const cols = theme.id === 2 ? 4 : 3;
    const rows = theme.id === 1 ? 4 : 6;
    const padX = 24;
    const gapX = 16;
    const winW = (256 - padX * 2 - gapX * (cols - 1)) / cols;
    const winH = theme.id === 2 ? 46 : 42;
    const floorStep = 408 / rows;

    for (let r = 0; r < rows; r++) {
      const fy = 22 + r * floorStep;
      // Floor ledge / cornice line
      mCtx.fillStyle = 'rgba(255,255,255,0.16)';
      mCtx.fillRect(8, fy + winH + 10, 240, 5);
      mCtx.fillStyle = 'rgba(0,0,0,0.22)';
      mCtx.fillRect(8, fy + winH + 15, 240, 3);
      bCtx.fillStyle = '#ffffff';
      bCtx.fillRect(8, fy + winH + 10, 240, 6);

      for (let col = 0; col < cols; col++) {
        const x = padX + col * (winW + gapX);
        const y = fy + 4;
        // Recessed window frame shadow
        mCtx.fillStyle = '#1e242b';
        mCtx.fillRect(x - 3, y - 3, winW + 6, winH + 6);
        bCtx.fillStyle = '#303030';
        bCtx.fillRect(x, y, winW, winH);

        const isRoomLit = lit && ((r * 7 + col * 5 + variant * 3) % 3 !== 0);
        if (isRoomLit) {
          const warmTone =
            theme.id === 3 && (r + col) % 3 === 0
              ? '#5fe8ff'
              : (r + col + variant) % 2 === 0
                ? '#ffd28a'
                : '#ffe8b8';
          const wg = mCtx.createLinearGradient(x, y, x, y + winH);
          wg.addColorStop(0, warmTone);
          wg.addColorStop(1, '#c98842');
          mCtx.fillStyle = wg;
          mCtx.fillRect(x, y, winW, winH);

          eCtx.fillStyle = warmTone;
          eCtx.fillRect(x + 2, y + 2, winW - 4, winH - 4);
          // Interior blind/curtain silhouette
          eCtx.fillStyle = 'rgba(0,0,0,0.35)';
          eCtx.fillRect(x + 2, y + 2, winW - 4, winH * 0.25);
        } else {
          // Daytime sky-reflecting tinted glass
          const gg = mCtx.createLinearGradient(x, y, x + winW, y + winH);
          gg.addColorStop(0, lit ? '#162238' : '#3a5570');
          gg.addColorStop(0.45, lit ? '#203252' : '#7aa2c2');
          gg.addColorStop(1, lit ? '#0f172a' : '#26384d');
          mCtx.fillStyle = gg;
          mCtx.fillRect(x, y, winW, winH);
        }

        // Window mullions (crossbars)
        mCtx.fillStyle = '#1f2933';
        mCtx.fillRect(x + winW * 0.5 - 1.5, y, 3, winH);
        mCtx.fillRect(x, y + winH * 0.55, winW, 2.5);
        eCtx.fillStyle = '#000000';
        eCtx.fillRect(x + winW * 0.5 - 1.5, y, 3, winH);
        eCtx.fillRect(x, y + winH * 0.55, winW, 2.5);

        // Sill below window
        mCtx.fillStyle = 'rgba(255,255,255,0.28)';
        mCtx.fillRect(x - 4, y + winH + 2, winW + 8, 4);
      }
    }

    // Ground floor dark storefront glazing
    mCtx.fillStyle = '#1b2028';
    mCtx.fillRect(14, 442, 228, 70);
    for (let sx = 24; sx < 224; sx += 52) {
      mCtx.fillStyle = lit ? '#f7c57c' : '#53738f';
      mCtx.fillRect(sx, 456, 42, 48);
      if (lit) {
        eCtx.fillStyle = '#d99a52';
        eCtx.fillRect(sx, 456, 42, 48);
      }
    }

    const map = finalizeTexture(cMap, 1, 1, true);
    const bumpMap = finalizeTexture(cBump, 1, 1, false);
    const emissiveMap = finalizeTexture(cEmit, 1, 1, true);

    this.cache.set(`${key}_map`, map);
    this.cache.set(`${key}_bump`, bumpMap);
    this.cache.set(`${key}_emit`, emissiveMap);
    return { map, bumpMap, emissiveMap };
  }

  getBarkTexture(): THREE.CanvasTexture {
    const key = 'tree_bark';
    if (this.cache.has(key)) return this.cache.get(key)!;
    const [c, ctx] = makeCanvas(128, 128);
    ctx.fillStyle = '#5a4332';
    ctx.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 42; i++) {
      ctx.fillStyle = i % 2 === 0 ? 'rgba(30,20,12,0.45)' : 'rgba(130,98,72,0.25)';
      ctx.fillRect(Math.random() * 124, 0, 2 + Math.random() * 4, 128);
    }
    const tex = finalizeTexture(c, 1, 2, true);
    this.cache.set(key, tex);
    return tex;
  }

  getMetalPlateTexture(): THREE.CanvasTexture {
    const key = 'metal_plate';
    if (this.cache.has(key)) return this.cache.get(key)!;
    const [c, ctx] = makeCanvas(128, 128);
    ctx.fillStyle = '#64748b';
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = '#94a3b8';
    for (let y = 8; y < 128; y += 16) {
      for (let x = 8; x < 128; x += 16) {
        ctx.fillRect(x, y, 6, 2);
      }
    }
    const tex = finalizeTexture(c, 2, 2, true);
    this.cache.set(key, tex);
    return tex;
  }

  getCurbTexture(theme: WorldTheme): THREE.CanvasTexture {
    const key = `curb_real_${theme.id}`;
    if (this.cache.has(key)) return this.cache.get(key)!;
    const [c, ctx] = makeCanvas(64, 256);
    for (let y = 0; y < 256; y += 64) {
      ctx.fillStyle = (y / 64) % 2 === 0 ? (theme.id === 3 ? '#c026d3' : '#b84a2a') : '#d9d4cc';
      ctx.fillRect(0, y, 64, 64);
      ctx.fillStyle = 'rgba(0,0,0,0.16)';
      ctx.fillRect(0, y + 60, 64, 4);
    }
    const tex = finalizeTexture(c, 1, 2, true);
    this.cache.set(key, tex);
    return tex;
  }

  getHazardStripeTexture(primary = '#d95326', secondary = '#f1ece4'): THREE.CanvasTexture {
    const key = `hazard_real_${primary}_${secondary}`;
    if (this.cache.has(key)) return this.cache.get(key)!;
    const [c, ctx] = makeCanvas(256, 64);
    ctx.fillStyle = secondary;
    ctx.fillRect(0, 0, 256, 64);
    ctx.fillStyle = primary;
    for (let x = -64; x < 320; x += 48) {
      ctx.beginPath();
      ctx.moveTo(x, 64);
      ctx.lineTo(x + 24, 64);
      ctx.lineTo(x + 56, 0);
      ctx.lineTo(x + 32, 0);
      ctx.closePath();
      ctx.fill();
    }
    const tex = finalizeTexture(c, 1, 1, true);
    this.cache.set(key, tex);
    return tex;
  }

  getParcelTexture(): THREE.CanvasTexture {
    const key = 'parcel_box_real';
    if (this.cache.has(key)) return this.cache.get(key)!;
    const [c, ctx] = makeCanvas(256, 256);
    ctx.fillStyle = '#c8925a';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 600; i++) {
      ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.04)' : 'rgba(60,30,10,0.06)';
      ctx.fillRect(Math.random() * 256, Math.random() * 256, 12, 2);
    }
    ctx.fillStyle = '#efe2c6';
    ctx.fillRect(108, 0, 40, 256);
    ctx.fillRect(0, 112, 256, 30);
    ctx.fillStyle = '#e04f26';
    ctx.fillRect(26, 28, 72, 54);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(46, 55); ctx.lineTo(76, 40); ctx.lineTo(76, 70); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(158, 168, 74, 56);
    ctx.fillStyle = '#1e293b';
    for (let x = 166; x < 224; x += 7) {
      ctx.fillRect(x, 178, (x % 3) + 2, 36);
    }
    const tex = finalizeTexture(c, 1, 1, true);
    this.cache.set(key, tex);
    return tex;
  }

  getFinishBannerTexture(): THREE.CanvasTexture {
    const key = 'finish_banner_real';
    if (this.cache.has(key)) return this.cache.get(key)!;
    const [c, ctx] = makeCanvas(512, 128);
    const sq = 32;
    for (let y = 0; y < 128; y += sq) {
      for (let x = 0; x < 512; x += sq) {
        if (x < 96 || x >= 416) {
          ctx.fillStyle = ((x / sq + y / sq) % 2 === 0) ? '#f8fafc' : '#0f172a';
          ctx.fillRect(x, y, sq, sq);
        }
      }
    }
    const grad = ctx.createLinearGradient(96, 0, 416, 0);
    grad.addColorStop(0, '#dc481e');
    grad.addColorStop(0.5, '#ff7b3d');
    grad.addColorStop(1, '#dc481e');
    ctx.fillStyle = grad;
    ctx.fillRect(96, 0, 320, 128);
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 54px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('DROP OFF', 256, 66);
    const tex = finalizeTexture(c, 1, 1, true);
    this.cache.set(key, tex);
    return tex;
  }

  getLightPoolTexture(colorHex = '#ffcf87'): THREE.CanvasTexture {
    const key = `light_pool_${colorHex}`;
    if (this.cache.has(key)) return this.cache.get(key)!;
    const [c, ctx] = makeCanvas(128, 128);
    const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
    g.addColorStop(0, colorHex);
    g.addColorStop(0.45, colorHex + '55');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    const tex = finalizeTexture(c, 1, 1, true);
    this.cache.set(key, tex);
    return tex;
  }

  getLightConeTexture(colorHex = '#ffd796'): THREE.CanvasTexture {
    const key = `light_cone_${colorHex}`;
    if (this.cache.has(key)) return this.cache.get(key)!;
    const [c, ctx] = makeCanvas(64, 256);
    const g = ctx.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0.0, colorHex + 'cc');
    g.addColorStop(0.18, colorHex + '55');
    g.addColorStop(0.55, colorHex + '18');
    g.addColorStop(1.0, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 256);
    const tex = finalizeTexture(c, 1, 1, true);
    this.cache.set(key, tex);
    return tex;
  }

  getVehicleSideTexture(style: 'taxi' | 'van' | 'bus', baseHex: string): THREE.CanvasTexture {
    const key = `veh_side_${style}_${baseHex}`;
    if (this.cache.has(key)) return this.cache.get(key)!;
    const [c, ctx] = makeCanvas(512, 256);
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, 512, 256);

    // Lower body trim shadow
    ctx.fillStyle = 'rgba(0,0,0,0.16)';
    ctx.fillRect(0, 198, 512, 58);
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fillRect(0, 192, 512, 5);

    if (style === 'taxi') {
      // Classic checkered cab stripe
      for (let x = 24; x < 488; x += 24) {
        ctx.fillStyle = ((x / 24) % 2 === 0) ? '#111827' : '#ffffff';
        ctx.fillRect(x, 152, 24, 14);
        ctx.fillStyle = ((x / 24) % 2 === 1) ? '#111827' : '#ffffff';
        ctx.fillRect(x, 166, 24, 14);
      }
      // Door seams & handles
      ctx.strokeStyle = 'rgba(0,0,0,0.38)';
      ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(256, 40); ctx.lineTo(256, 224); ctx.stroke();
      ctx.fillStyle = '#1f2937';
      ctx.fillRect(216, 132, 28, 8);
      ctx.fillRect(360, 132, 28, 8);
    } else if (style === 'bus') {
      // Modern transit horizontal livery band + multi-pane windows
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 148, 512, 24);
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(0, 172, 512, 10);
      for (let wx = 20; wx < 485; wx += 92) {
        ctx.fillStyle = '#162032';
        ctx.fillRect(wx, 34, 78, 92);
        // Glass specular diagonal streak
        ctx.fillStyle = 'rgba(186,230,253,0.26)';
        ctx.beginPath();
        ctx.moveTo(wx + 8, 126); ctx.lineTo(wx + 38, 34); ctx.lineTo(wx + 52, 34); ctx.lineTo(wx + 22, 126);
        ctx.closePath(); ctx.fill();
      }
    } else {
      // Cargo van side panel ribs + express courier stripe
      ctx.fillStyle = 'rgba(255,255,255,0.88)';
      ctx.fillRect(0, 130, 512, 22);
      ctx.fillStyle = '#ff5a2a';
      ctx.fillRect(0, 152, 512, 10);
      ctx.strokeStyle = 'rgba(0,0,0,0.2)';
      ctx.lineWidth = 3;
      for (let x = 128; x < 420; x += 128) {
        ctx.beginPath(); ctx.moveTo(x, 30); ctx.lineTo(x, 220); ctx.stroke();
      }
      ctx.fillStyle = '#1f2937';
      ctx.fillRect(390, 140, 26, 8);
    }

    const tex = finalizeTexture(c, 1, 1, true);
    this.cache.set(key, tex);
    return tex;
  }

  getLicensePlateTexture(): THREE.CanvasTexture {
    const key = 'license_plate';
    if (this.cache.has(key)) return this.cache.get(key)!;
    const [c, ctx] = makeCanvas(128, 48);
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, 128, 48);
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, 124, 44);
    ctx.fillStyle = '#1d4ed8';
    ctx.fillRect(4, 4, 16, 40);
    ctx.fillStyle = '#0f172a';
    ctx.font = '900 22px system-ui, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('DD 100', 74, 25);
    const tex = finalizeTexture(c, 1, 1, true);
    this.cache.set(key, tex);
    return tex;
  }

  getShadowDiscTexture(): THREE.CanvasTexture {
    const key = 'shadow_disc_soft';
    if (this.cache.has(key)) return this.cache.get(key)!;
    const [c, ctx] = makeCanvas(128, 128);
    const g = ctx.createRadialGradient(64, 64, 8, 64, 64, 60);
    g.addColorStop(0, 'rgba(0,0,0,0.28)');
    g.addColorStop(0.65, 'rgba(0,0,0,0.1)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    const tex = finalizeTexture(c, 1, 1, false);
    this.cache.set(key, tex);
    return tex;
  }

  getSkyDomeTexture(preset: LightingPreset): THREE.CanvasTexture {
    const key = `skydome_${preset.id}`;
    if (this.cache.has(key)) return this.cache.get(key)!;
    const [c, ctx] = makeCanvas(256, 512);
    const g = ctx.createLinearGradient(0, 0, 0, 512);
    g.addColorStop(0.0, preset.skyTop);
    g.addColorStop(0.38, preset.skyMid);
    g.addColorStop(0.56, preset.skyHorizon);
    g.addColorStop(0.62, preset.envSkyBottom);
    g.addColorStop(1.0, '#111622');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 512);

    if (preset.cloudsVisible) {
      for (let i = 0; i < 20; i++) {
        const cx = Math.random() * 256;
        const cy = 140 + Math.random() * 125;
        const rx = 20 + Math.random() * 44;
        const ry = 4 + Math.random() * 10;
        ctx.fillStyle =
          preset.id === 'sunset'
            ? `rgba(255,205,160,${0.12 + Math.random() * 0.14})`
            : `rgba(255,255,255,${0.14 + Math.random() * 0.18})`;
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    const tex = finalizeTexture(c, 1, 1, true);
    tex.mapping = THREE.EquirectangularReflectionMapping;
    this.cache.set(key, tex);
    return tex;
  }

  dispose(): void {
    for (const tex of this.cache.values()) {
      tex.dispose();
    }
    this.cache.clear();
  }
}
