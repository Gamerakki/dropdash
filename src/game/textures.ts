import * as THREE from 'three';
import type { CityDef, CityId, LightingPreset, WorldTheme } from './types';

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  return [canvas, ctx];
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

export interface StoneMaps {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
}

export class TextureBank {
  private readonly cache = new Map<string, THREE.CanvasTexture>();
  private maxAnisotropy = 8;

  setMaxAnisotropy(val: number): void {
    this.maxAnisotropy = Math.max(4, Math.min(16, val));
    for (const tex of this.cache.values()) {
      tex.anisotropy = this.maxAnisotropy;
      tex.needsUpdate = true;
    }
  }

  private finalizeTexture(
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
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.anisotropy = this.maxAnisotropy;
    tex.needsUpdate = true;
    return tex;
  }

  getRoadMaps(theme: WorldTheme, preset: LightingPreset, city?: CityDef): RoadMaps {
    const wet = theme.wetRoad || preset.wetBoost;
    const key = `road_hd_${theme.id}_${city?.id ?? 'def'}_${wet ? 'wet' : 'dry'}`;
    if (this.cache.has(`${key}_map`)) {
      return {
        map: this.cache.get(`${key}_map`)!,
        bumpMap: this.cache.get(`${key}_bump`)!,
        roughnessMap: this.cache.get(`${key}_rough`)!,
      };
    }

    const [cMap, mCtx] = makeCanvas(1024, 1024);
    const [cBump, bCtx] = makeCanvas(1024, 1024);
    const [cRough, rCtx] = makeCanvas(1024, 1024);
    mCtx.scale(2, 2);
    bCtx.scale(2, 2);
    rCtx.scale(2, 2);

    // Base neutral charcoal bitumen gradient for realistic road crown lighting
    const crownGrad = mCtx.createLinearGradient(0, 0, 512, 0);
    if (wet) {
      crownGrad.addColorStop(0, '#181a1e');
      crownGrad.addColorStop(0.5, '#25282e');
      crownGrad.addColorStop(1, '#181a1e');
    } else {
      crownGrad.addColorStop(0, '#25262a');
      crownGrad.addColorStop(0.5, '#34363b');
      crownGrad.addColorStop(1, '#25262a');
    }
    mCtx.fillStyle = crownGrad;
    mCtx.fillRect(0, 0, 512, 512);
    bCtx.fillStyle = '#808080';
    bCtx.fillRect(0, 0, 512, 512);
    rCtx.fillStyle = wet ? '#a6a6a6' : '#e6e6e6';
    rCtx.fillRect(0, 0, 512, 512);

    // Multi-scale fine aggregate mineral grain (sharper at 1024px)
    for (let i = 0; i < 14000; i++) {
      const x = Math.random() * 512;
      const y = Math.random() * 512;
      const s = 0.5 + Math.random() * 1.1;
      const bright = Math.random() > 0.5;
      mCtx.fillStyle = bright
        ? `rgba(255,255,255,${0.02 + Math.random() * 0.045})`
        : `rgba(0,0,0,${0.04 + Math.random() * 0.07})`;
      mCtx.fillRect(x, y, s, s);
      bCtx.fillStyle = bright ? 'rgba(220,220,220,0.28)' : 'rgba(40,40,40,0.3)';
      bCtx.fillRect(x, y, s, s);
    }

    // Subtle feathered bitumen repair patches for authentic street character
    const patches = [
      [58, 72, 66, 54],
      [340, 224, 84, 62],
      [196, 368, 72, 46],
      [96, 430, 52, 38],
    ];
    for (const [px, py, pw, ph] of patches) {
      mCtx.fillStyle = 'rgba(14,15,18,0.26)';
      mCtx.fillRect(px, py, pw, ph);
      mCtx.strokeStyle = 'rgba(8,9,11,0.42)';
      mCtx.lineWidth = 1.4;
      mCtx.strokeRect(px, py, pw, ph);
      rCtx.fillStyle = 'rgba(128,128,128,0.32)';
      rCtx.fillRect(px, py, pw, ph);
    }

    // Soft feathered worn tire tracks across 3 lanes
    const laneCenters = [108, 256, 404];
    for (const cx of laneCenters) {
      for (const off of [-24, 24]) {
        const g = mCtx.createLinearGradient(cx + off - 18, 0, cx + off + 18, 0);
        g.addColorStop(0, 'rgba(0,0,0,0)');
        g.addColorStop(0.5, 'rgba(0,0,0,0.18)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        mCtx.fillStyle = g;
        mCtx.fillRect(cx + off - 18, 0, 36, 512);

        const rg = rCtx.createLinearGradient(cx + off - 14, 0, cx + off + 14, 0);
        rg.addColorStop(0, 'rgba(180,180,180,0)');
        rg.addColorStop(0.5, wet ? 'rgba(60,60,60,0.58)' : 'rgba(165,165,165,0.48)');
        rg.addColorStop(1, 'rgba(180,180,180,0)');
        rCtx.fillStyle = rg;
        rCtx.fillRect(cx + off - 14, 0, 28, 512);
      }
    }

    // Subtle sealed tar expansion seams
    mCtx.fillStyle = 'rgba(15,18,24,0.38)';
    bCtx.fillStyle = '#3c3c3c';
    mCtx.fillRect(0, 184, 512, 2.5);
    bCtx.fillRect(0, 184, 512, 2.5);
    mCtx.fillRect(0, 418, 512, 2);
    bCtx.fillRect(0, 418, 512, 2);

    // Wet mirror puddles in roughness map
    if (wet) {
      for (let i = 0; i < 14; i++) {
        const px = 48 + Math.random() * 416;
        const py = Math.random() * 512;
        const rx = 28 + Math.random() * 55;
        const ry = 22 + Math.random() * 68;
        const pg = rCtx.createRadialGradient(px, py, 4, px, py, Math.max(rx, ry));
        pg.addColorStop(0, 'rgba(18,18,18,0.92)');
        pg.addColorStop(0.7, 'rgba(35,35,35,0.62)');
        pg.addColorStop(1, 'rgba(160,160,160,0)');
        rCtx.fillStyle = pg;
        rCtx.beginPath();
        rCtx.ellipse(px, py, rx, ry, 0, 0, Math.PI * 2);
        rCtx.fill();
      }
    }

    // Crisp anti-aliased edge stripes & painted lane dashes with subtle tire wear
    mCtx.fillStyle = city?.roadEdgeColor ?? theme.roadEdgeColor;
    mCtx.fillRect(16, 0, 11, 512);
    mCtx.fillRect(485, 0, 11, 512);

    mCtx.fillStyle = city?.roadStripeColor ?? (theme.id === 2 ? '#f6d247' : '#f1f5f9');
    for (let y = 0; y < 512; y += 128) {
      mCtx.fillRect(178, y + 18, 9, 64);
      mCtx.fillRect(325, y + 18, 9, 64);
      rCtx.fillStyle = '#cfcfcf';
      rCtx.fillRect(178, y + 18, 9, 64);
      rCtx.fillRect(325, y + 18, 9, 64);
    }

    const map = this.finalizeTexture(cMap, 1, 2, true);
    const bumpMap = this.finalizeTexture(cBump, 1, 2, false);
    const roughnessMap = this.finalizeTexture(cRough, 1, 2, false);
    this.cache.set(`${key}_map`, map);
    this.cache.set(`${key}_bump`, bumpMap);
    this.cache.set(`${key}_rough`, roughnessMap);
    return { map, bumpMap, roughnessMap };
  }

  getSidewalkMaps(theme: WorldTheme, city?: CityDef): SidewalkMaps {
    const key = `sidewalk_hd_${theme.id}_${city?.id ?? 'def'}`;
    if (this.cache.has(`${key}_map`)) {
      return {
        map: this.cache.get(`${key}_map`)!,
        bumpMap: this.cache.get(`${key}_bump`)!,
      };
    }

    const [cMap, mCtx] = makeCanvas(512, 512);
    const [cBump, bCtx] = makeCanvas(512, 512);
    mCtx.scale(2, 2);
    bCtx.scale(2, 2);

    mCtx.fillStyle = city ? '#7e766e' : (theme.id === 3 ? '#3b344d' : theme.id === 5 ? '#353e4a' : '#cfc9bf');
    mCtx.fillRect(0, 0, 256, 256);
    bCtx.fillStyle = '#343434';
    bCtx.fillRect(0, 0, 256, 256);

    if (city) {
      // Interlocking beveled paver blocks (warm concrete grey & terracotta)
      const pw = 32;
      const ph = 16;
      for (let row = 0; row < 256 / ph; row++) {
        const offsetX = (row % 2) * (pw / 2);
        for (let col = -1; col <= 256 / pw; col++) {
          const x = col * pw + offsetX;
          const y = row * ph;
          const alt = (row + col + 8) % 2 === 0;
          const grad = mCtx.createLinearGradient(x, y, x, y + ph);
          if (alt) {
            grad.addColorStop(0, '#c6c0b6');
            grad.addColorStop(1, '#a9a298');
          } else {
            grad.addColorStop(0, '#b8705c');
            grad.addColorStop(1, '#945240');
          }
          mCtx.fillStyle = grad;
          mCtx.fillRect(x + 1.4, y + 1.4, pw - 2.8, ph - 2.8);
          // Soft top bevel highlight & bottom lip shadow
          mCtx.fillStyle = 'rgba(255,255,255,0.16)';
          mCtx.fillRect(x + 1.4, y + 1.4, pw - 2.8, 1.4);
          mCtx.fillStyle = 'rgba(0,0,0,0.18)';
          mCtx.fillRect(x + 1.4, y + ph - 2.8, pw - 2.8, 1.4);

          bCtx.fillStyle = '#cbcbcb';
          bCtx.fillRect(x + 1.8, y + 1.8, pw - 3.6, ph - 3.6);
        }
      }
      for (let i = 0; i < 2400; i++) {
        mCtx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.06)';
        mCtx.fillRect(Math.random() * 256, Math.random() * 256, 1.2, 1.2);
      }
    } else {
      bCtx.fillStyle = '#b0b0b0';
      bCtx.fillRect(0, 0, 256, 256);
      for (let ty = 0; ty < 4; ty++) {
        for (let tx = 0; tx < 4; tx++) {
          const shade = ((tx * 7 + ty * 13) % 5) * 4 - 8;
          mCtx.fillStyle = `rgba(${shade > 0 ? 255 : 0},${shade > 0 ? 255 : 0},${shade > 0 ? 255 : 0},${Math.abs(shade) / 140})`;
          mCtx.fillRect(tx * 64 + 3, ty * 64 + 3, 58, 58);
        }
      }
      for (let i = 0; i < 2000; i++) {
        mCtx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.07)';
        mCtx.fillRect(Math.random() * 256, Math.random() * 256, 1.4, 1.4);
      }
      mCtx.strokeStyle = 'rgba(20,22,26,0.42)';
      mCtx.lineWidth = 2.5;
      bCtx.strokeStyle = '#303030';
      bCtx.lineWidth = 3.5;
      for (let i = 0; i <= 256; i += 64) {
        mCtx.beginPath(); mCtx.moveTo(0, i); mCtx.lineTo(256, i); mCtx.stroke();
        mCtx.beginPath(); mCtx.moveTo(i, 0); mCtx.lineTo(i, 256); mCtx.stroke();
        bCtx.beginPath(); bCtx.moveTo(0, i); bCtx.lineTo(256, i); bCtx.stroke();
        bCtx.beginPath(); bCtx.moveTo(i, 0); bCtx.lineTo(i, 256); bCtx.stroke();
      }
    }

    const map = this.finalizeTexture(cMap, 1, 3, true);
    const bumpMap = this.finalizeTexture(cBump, 1, 3, false);
    this.cache.set(`${key}_map`, map);
    this.cache.set(`${key}_bump`, bumpMap);
    return { map, bumpMap };
  }

  getBuildingMaps(theme: WorldTheme, variant: number, lit: boolean): BuildingMaps {
    const key = `bldg_hd_${theme.id}_${variant}_${lit ? 'lit' : 'day'}`;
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
    const [cMap, mCtx] = makeCanvas(512, 1024);
    const [cBump, bCtx] = makeCanvas(512, 1024);
    const [cEmit, eCtx] = makeCanvas(512, 1024);
    mCtx.scale(2, 2);
    bCtx.scale(2, 2);
    eCtx.scale(2, 2);

    mCtx.fillStyle = base;
    mCtx.fillRect(0, 0, 256, 512);
    bCtx.fillStyle = '#c8c8c8';
    bCtx.fillRect(0, 0, 256, 512);
    eCtx.fillStyle = '#000000';
    eCtx.fillRect(0, 0, 256, 512);

    // Subtle vertical ambient occlusion gradient
    const ao = mCtx.createLinearGradient(0, 0, 0, 512);
    ao.addColorStop(0, 'rgba(255,255,255,0.08)');
    ao.addColorStop(0.65, 'rgba(0,0,0,0)');
    ao.addColorStop(1, 'rgba(0,0,0,0.22)');
    mCtx.fillStyle = ao;
    mCtx.fillRect(0, 0, 256, 512);

    for (let i = 0; i < 2400; i++) {
      mCtx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.04)';
      mCtx.fillRect(Math.random() * 256, Math.random() * 512, 2, 1.5);
    }

    const cols = theme.id === 2 ? 4 : 3;
    const rows = theme.id === 1 ? 4 : 6;
    const padX = 24;
    const gapX = 16;
    const winW = (256 - padX * 2 - gapX * (cols - 1)) / cols;
    const winH = theme.id === 2 ? 46 : 42;
    const floorStep = 408 / rows;

    for (let r = 0; r < rows; r++) {
      const fy = 22 + r * floorStep;
      mCtx.fillStyle = 'rgba(255,255,255,0.16)';
      mCtx.fillRect(8, fy + winH + 10, 240, 5);
      mCtx.fillStyle = 'rgba(0,0,0,0.22)';
      mCtx.fillRect(8, fy + winH + 15, 240, 3);
      bCtx.fillStyle = '#ffffff';
      bCtx.fillRect(8, fy + winH + 10, 240, 6);

      for (let col = 0; col < cols; col++) {
        const x = padX + col * (winW + gapX);
        const y = fy + 4;
        mCtx.fillStyle = '#1e242b';
        mCtx.fillRect(x - 3, y - 3, winW + 6, winH + 6);
        bCtx.fillStyle = '#303030';
        bCtx.fillRect(x, y, winW, winH);

        const isRoomLit = lit && ((r * 7 + col * 5 + variant * 3) % 3 !== 0);
        if (isRoomLit) {
          const warmTone =
            theme.id === 3 && (r + col) % 3 === 0 ? '#5fe8ff' : (r + col + variant) % 2 === 0 ? '#ffd28a' : '#ffe8b8';
          const wg = mCtx.createLinearGradient(x, y, x, y + winH);
          wg.addColorStop(0, warmTone);
          wg.addColorStop(1, '#c98842');
          mCtx.fillStyle = wg;
          mCtx.fillRect(x, y, winW, winH);
          eCtx.fillStyle = warmTone;
          eCtx.fillRect(x + 2, y + 2, winW - 4, winH - 4);
        } else {
          const gg = mCtx.createLinearGradient(x, y, x + winW, y + winH);
          gg.addColorStop(0, lit ? '#162238' : '#3a5570');
          gg.addColorStop(0.45, lit ? '#203252' : '#7aa2c2');
          gg.addColorStop(1, lit ? '#0f172a' : '#26384d');
          mCtx.fillStyle = gg;
          mCtx.fillRect(x, y, winW, winH);
          // Diagonal sky specular glint
          mCtx.fillStyle = 'rgba(255,255,255,0.14)';
          mCtx.beginPath();
          mCtx.moveTo(x + 3, y + winH - 4);
          mCtx.lineTo(x + winW * 0.52, y + 3);
          mCtx.lineTo(x + winW * 0.72, y + 3);
          mCtx.lineTo(x + winW * 0.24, y + winH - 4);
          mCtx.closePath();
          mCtx.fill();
        }
        mCtx.fillStyle = '#1f2933';
        mCtx.fillRect(x + winW * 0.5 - 1.2, y, 2.4, winH);
        mCtx.fillRect(x, y + winH * 0.55, winW, 2);
      }
    }

    const map = this.finalizeTexture(cMap, 1, 1, true);
    const bumpMap = this.finalizeTexture(cBump, 1, 1, false);
    const emissiveMap = this.finalizeTexture(cEmit, 1, 1, true);
    this.cache.set(`${key}_map`, map);
    this.cache.set(`${key}_bump`, bumpMap);
    this.cache.set(`${key}_emit`, emissiveMap);
    return { map, bumpMap, emissiveMap };
  }

  getIndianBuildingMaps(cityId: CityId, variant: number, lit: boolean): BuildingMaps {
    const key = `ind_bldg_hd_${cityId}_${variant % 4}_${lit ? 'lit' : 'day'}`;
    if (this.cache.has(`${key}_map`)) {
      return {
        map: this.cache.get(`${key}_map`)!,
        bumpMap: this.cache.get(`${key}_bump`)!,
        emissiveMap: this.cache.get(`${key}_emit`)!,
      };
    }

    const palettes: Record<CityId, string[]> = {
      mumbai: ['#d9cdb8', '#c9b89c', '#b8aa98', '#8c9aa6'],
      pune: ['#7e7b76', '#d6cbb8', '#c49a7c', '#667c91'],
      nashik: ['#d8b994', '#c98863', '#e0cfb6', '#b87654'],
      nagpur: ['#d6b48c', '#c77c52', '#d9cbb8', '#b58963'],
    };
    const isGlass = (cityId === 'mumbai' || cityId === 'pune') && variant % 4 === 3;
    const base = palettes[cityId][variant % 4];
    const [cMap, mCtx] = makeCanvas(1024, 1024);
    const [cBump, bCtx] = makeCanvas(1024, 1024);
    const [cEmit, eCtx] = makeCanvas(1024, 1024);
    mCtx.scale(2, 2);
    bCtx.scale(2, 2);
    eCtx.scale(2, 2);

    mCtx.fillStyle = base;
    mCtx.fillRect(0, 0, 512, 512);
    bCtx.fillStyle = '#c4c4c4';
    bCtx.fillRect(0, 0, 512, 512);
    eCtx.fillStyle = '#000000';
    eCtx.fillRect(0, 0, 512, 512);

    // Vertical ambient occlusion gradient (bright near roof, grounded near street)
    const vAo = mCtx.createLinearGradient(0, 0, 0, 512);
    vAo.addColorStop(0, 'rgba(255,255,255,0.12)');
    vAo.addColorStop(0.7, 'rgba(0,0,0,0)');
    vAo.addColorStop(1, 'rgba(0,0,0,0.26)');
    mCtx.fillStyle = vAo;
    mCtx.fillRect(0, 0, 512, 512);

    // Subtle stucco / stone grain
    for (let i = 0; i < 4500; i++) {
      mCtx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.04)';
      mCtx.fillRect(Math.random() * 512, Math.random() * 512, 2.2, 2.2);
    }

    // Soft monsoon weathering streaks under parapet
    for (let sx = 12; sx < 500; sx += 18) {
      const sh = 24 + ((sx * 13 + variant * 29) % 72);
      const sg = mCtx.createLinearGradient(0, 0, 0, sh);
      sg.addColorStop(0, 'rgba(38,34,28,0.24)');
      sg.addColorStop(1, 'rgba(38,34,28,0)');
      mCtx.fillStyle = sg;
      mCtx.fillRect(sx, 0, 5 + (sx % 4), sh);
    }

    // Corner concrete pilasters
    mCtx.fillStyle = 'rgba(0,0,0,0.14)';
    mCtx.fillRect(0, 0, 18, 512);
    mCtx.fillRect(494, 0, 18, 512);
    bCtx.fillStyle = '#f0f0f0';
    bCtx.fillRect(0, 0, 18, 512);
    bCtx.fillRect(494, 0, 18, 512);

    const rows = isGlass ? 6 : 4;
    const cols = isGlass ? 5 : 3;
    const topPad = 24;
    const upperHeight = 382;
    const floorStep = upperHeight / rows;

    for (let r = 0; r < rows; r++) {
      const fy = topPad + r * floorStep;
      // Soft blurred drop shadow under cornice ledge
      mCtx.save();
      mCtx.shadowColor = 'rgba(0,0,0,0.34)';
      mCtx.shadowBlur = 8;
      mCtx.shadowOffsetY = 4;
      mCtx.fillStyle = isGlass ? 'rgba(220,232,244,0.45)' : 'rgba(245,238,225,0.6)';
      mCtx.fillRect(10, fy + floorStep - 12, 492, 6);
      mCtx.restore();
      bCtx.fillStyle = '#f8f8f8';
      bCtx.fillRect(10, fy + floorStep - 12, 492, 7);

      const padX = isGlass ? 26 : 38;
      const gapX = isGlass ? 14 : 28;
      const winW = (512 - padX * 2 - gapX * (cols - 1)) / cols;
      const winH = floorStep - 28;

      for (let col = 0; col < cols; col++) {
        const x = padX + col * (winW + gapX);
        const y = fy + 6;
        mCtx.fillStyle = '#1e2226';
        mCtx.fillRect(x - 4, y - 4, winW + 8, winH + 8);
        bCtx.fillStyle = '#303030';
        bCtx.fillRect(x, y, winW, winH);

        const roomLit = lit && ((r * 7 + col * 5 + variant * 3) % 3 !== 0);
        if (roomLit) {
          const tone = (r + col + variant) % 2 === 0 ? '#ffd088' : '#ffe6b0';
          const wg = mCtx.createLinearGradient(x, y, x, y + winH);
          wg.addColorStop(0, tone);
          wg.addColorStop(1, '#c98a3c');
          mCtx.fillStyle = wg;
          mCtx.fillRect(x, y, winW, winH);
          eCtx.fillStyle = tone;
          eCtx.fillRect(x + 2, y + 2, winW - 4, winH - 4);
        } else {
          const gg = mCtx.createLinearGradient(x, y, x + winW, y + winH);
          gg.addColorStop(0, isGlass ? '#5d829c' : '#324455');
          gg.addColorStop(0.42, isGlass ? '#a8c8de' : '#6584a0');
          gg.addColorStop(1, isGlass ? '#263a4a' : '#1b2632');
          mCtx.fillStyle = gg;
          mCtx.fillRect(x, y, winW, winH);
          // Diagonal sky specular sheen
          mCtx.fillStyle = 'rgba(255,255,255,0.18)';
          mCtx.beginPath();
          mCtx.moveTo(x + 6, y + winH - 4);
          mCtx.lineTo(x + winW * 0.56, y + 4);
          mCtx.lineTo(x + winW * 0.72, y + 4);
          mCtx.lineTo(x + winW * 0.22, y + winH - 4);
          mCtx.closePath();
          mCtx.fill();
        }

        if (!isGlass) {
          mCtx.fillStyle = '#181c20';
          for (let gx = x + 14; gx < x + winW - 6; gx += 18) {
            mCtx.fillRect(gx, y, 2, winH);
          }
          mCtx.fillRect(x, y + winH * 0.35, winW, 2);
          mCtx.fillRect(x, y + winH * 0.7, winW, 2);
          eCtx.fillStyle = '#000000';
          for (let gx = x + 14; gx < x + winW - 6; gx += 18) {
            eCtx.fillRect(gx, y, 2, winH);
          }
          eCtx.fillRect(x, y + winH * 0.35, winW, 2);
          eCtx.fillRect(x, y + winH * 0.7, winW, 2);
        } else {
          mCtx.fillStyle = '#243340';
          mCtx.fillRect(x + winW * 0.5 - 2, y, 4, winH);
        }

        mCtx.fillStyle = 'rgba(0,0,0,0.28)';
        mCtx.fillRect(x - 6, y + winH + 2, winW + 12, 6);
      }
    }

    // Ground-floor corrugated metal shop shutters
    mCtx.fillStyle = '#1c1d20';
    mCtx.fillRect(0, 412, 512, 100);
    for (let i = 0; i < 3; i++) {
      const sx = 22 + i * 160;
      const sw = 144;
      const sy = 420;
      const sh = 92;
      const state = (variant + i) % 3;
      if (state === 0) {
        const sg = mCtx.createLinearGradient(sx, sy, sx, sy + sh);
        sg.addColorStop(0, lit ? '#f3be72' : '#433c33');
        sg.addColorStop(1, lit ? '#b87a36' : '#24201b');
        mCtx.fillStyle = sg;
        mCtx.fillRect(sx, sy, sw, sh);
        if (lit) {
          eCtx.fillStyle = '#d49648';
          eCtx.fillRect(sx + 6, sy + 12, sw - 12, sh - 16);
        }
        mCtx.fillStyle = 'rgba(0,0,0,0.45)';
        mCtx.fillRect(sx + 10, sy + 36, sw - 20, 8);
        mCtx.fillRect(sx + 10, sy + 64, sw - 20, 8);
      } else {
        mCtx.fillStyle = lit ? '#8e6232' : '#141518';
        mCtx.fillRect(sx, sy, sw, sh);
        const shutterH = state === 1 ? 46 : sh;
        const shutterCol = ['#606870', '#546e7a', '#6b5f58'][(variant + i) % 3];
        mCtx.fillStyle = shutterCol;
        mCtx.fillRect(sx, sy, sw, shutterH);
        for (let ry = sy + 4; ry < sy + shutterH; ry += 7) {
          mCtx.fillStyle = 'rgba(0,0,0,0.3)';
          mCtx.fillRect(sx, ry, sw, 2);
          bCtx.fillStyle = '#585858';
          bCtx.fillRect(sx, ry, sw, 2);
          mCtx.fillStyle = 'rgba(255,255,255,0.16)';
          mCtx.fillRect(sx, ry + 2, sw, 2);
        }
      }
      mCtx.strokeStyle = '#26292e';
      mCtx.lineWidth = 4;
      mCtx.strokeRect(sx, sy, sw, sh);
    }

    const map = this.finalizeTexture(cMap, 1, 1, true);
    const bumpMap = this.finalizeTexture(cBump, 1, 1, false);
    const emissiveMap = this.finalizeTexture(cEmit, 1, 1, true);
    this.cache.set(`${key}_map`, map);
    this.cache.set(`${key}_bump`, bumpMap);
    this.cache.set(`${key}_emit`, emissiveMap);
    return { map, bumpMap, emissiveMap };
  }

  getShopSignTexture(cityId: CityId, variant: number): THREE.CanvasTexture {
    const key = `shop_sign_hd_${cityId}_${variant % 6}`;
    if (this.cache.has(key)) return this.cache.get(key)!;

    const signs: Record<CityId, [string, string, string][]> = {
      mumbai: [
        ['MARINE DRIVE CHAI', '#0f4c81', '#fde047'],
        ['SHREE VADA PAV', '#b91c1c', '#ffffff'],
        ['COLABA BAKERY', '#7c2d12', '#fef3c7'],
        ['MUMBAI EXPRESS', '#1e293b', '#facc15'],
        ['DADAR MEDICAL', '#047857', '#ffffff'],
        ['JUHU JUICE', '#c2410c', '#fef9c3'],
      ],
      pune: [
        ['BEDEKAR MISAL', '#991b1b', '#fef08a'],
        ['FC ROAD CAFE', '#1e3a5f', '#f8fafc'],
        ['DECCAN SWEETS', '#b45309', '#ffffff'],
        ['SHANIWAR PUSTAK', '#14532d', '#fde68a'],
        ['KOTHRUD MART', '#1d4ed8', '#ffffff'],
        ['PUNE IT HUB', '#0f172a', '#38bdf8'],
      ],
      nashik: [
        ['PANCHAVATI PRASAD', '#c2410c', '#fef3c7'],
        ['NASHIK GRAPES', '#581c87', '#fde68a'],
        ['GODAVARI THALI', '#9a3412', '#ffffff'],
        ['SULA ROAD MART', '#7c2d12', '#fde047'],
        ['RAMKUND FLOWERS', '#b91c1c', '#fef9c3'],
        ['TAPOVAN CHAI', '#065f46', '#fef3c7'],
      ],
      nagpur: [
        ['NAGPUR SANTRA', '#ea580c', '#fff7ed'],
        ['SITABULDI BAZAAR', '#1e3a8a', '#fde047'],
        ['SAOJI SPICE', '#991b1b', '#fef3c7'],
        ['ZERO MILE CAFE', '#1f2937', '#fb923c'],
        ['ORANGE CITY MART', '#c2410c', '#ffffff'],
        ['VIDARBHA SWEETS', '#b45309', '#fef9c3'],
      ],
    };

    const [label, bg, fg] = signs[cityId][variant % 6];
    const [c, ctx] = makeCanvas(512, 128);
    ctx.scale(2, 2);

    const g = ctx.createLinearGradient(0, 0, 0, 64);
    g.addColorStop(0, bg);
    g.addColorStop(1, '#090b10');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 64);
    // Subtle glossy top highlight
    const gloss = ctx.createLinearGradient(0, 0, 0, 28);
    gloss.addColorStop(0, 'rgba(255,255,255,0.22)');
    gloss.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = gloss;
    ctx.fillRect(0, 0, 256, 28);

    ctx.strokeStyle = fg;
    ctx.lineWidth = 3.5;
    ctx.strokeRect(4, 4, 248, 56);
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.6)';
    ctx.shadowBlur = 4;
    ctx.shadowOffsetY = 2;
    ctx.fillStyle = fg;
    ctx.font = '900 20px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 128, 33, 232);
    ctx.restore();

    const tex = this.finalizeTexture(c, 1, 1, true);
    this.cache.set(key, tex);
    return tex;
  }

  getHighwayGantryTexture(cityId: CityId): THREE.CanvasTexture {
    const key = `nhai_gantry_hd_${cityId}`;
    if (this.cache.has(key)) return this.cache.get(key)!;

    const info: Record<CityId, { badge: string; left: string; mid: string; right: string }> = {
      mumbai: { badge: 'NH 48 · MUMBAI', left: '↑ MARINE DRIVE', mid: 'SEA LINK ↗', right: 'CST 2 km' },
      pune: { badge: 'NH 60 · PUNE', left: '↑ SHANIWAR WADA', mid: 'FC ROAD ↗', right: 'HINJEWADI' },
      nashik: { badge: 'NH 160 · NASHIK', left: '↑ PANCHAVATI', mid: 'RAMKUND GHAT ↗', right: 'SULA 4 km' },
      nagpur: { badge: 'NH 44 · NAGPUR', left: '↑ ZERO MILE', mid: 'DEEKSHABHOOMI ↗', right: 'SITABULDI' },
    };

    const d = info[cityId];
    const [c, ctx] = makeCanvas(1024, 256);
    ctx.scale(2, 2);

    const bg = ctx.createLinearGradient(0, 0, 0, 128);
    bg.addColorStop(0, '#0f8046');
    bg.addColorStop(0.5, '#0b6b3a');
    bg.addColorStop(1, '#08522d');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 512, 128);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 4.5;
    ctx.strokeRect(6, 6, 500, 116);
    ctx.lineWidth = 1.8;
    ctx.strokeRect(12, 12, 488, 104);

    // Top yellow highway badge
    ctx.fillStyle = '#facc15';
    ctx.fillRect(178, 18, 156, 26);
    ctx.fillStyle = '#0f172a';
    ctx.font = '900 15px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(d.badge, 256, 31);

    ctx.fillStyle = 'rgba(255,255,255,0.82)';
    ctx.fillRect(182, 54, 2, 50);
    ctx.fillRect(352, 54, 2, 50);

    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.35)';
    ctx.shadowBlur = 3;
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 16px system-ui, -apple-system, sans-serif';
    ctx.fillText(d.left, 98, 79, 152);
    ctx.fillText(d.mid, 267, 79, 152);
    ctx.fillText(d.right, 428, 79, 130);
    ctx.restore();

    const tex = this.finalizeTexture(c, 1, 1, true);
    this.cache.set(key, tex);
    return tex;
  }

  getIndianBusSideTexture(cityId: CityId): THREE.CanvasTexture {
    const key = `ind_bus_side_hd_${cityId}`;
    if (this.cache.has(key)) return this.cache.get(key)!;

    const agency: Record<CityId, string> = {
      mumbai: 'BEST MUMBAI',
      pune: 'PMPML PUNE',
      nashik: 'CITILINC NASHIK',
      nagpur: 'AAPALI BUS NAGPUR',
    };
    const [c, ctx] = makeCanvas(1024, 512);
    ctx.scale(2, 2);

    // Glossy painted-metal red-and-cream vertical gradients
    const redGrad = ctx.createLinearGradient(0, 0, 0, 256);
    redGrad.addColorStop(0, '#dc2626');
    redGrad.addColorStop(0.55, '#b91c1c');
    redGrad.addColorStop(1, '#7f1d1d');
    ctx.fillStyle = redGrad;
    ctx.fillRect(0, 0, 512, 256);

    const creamGrad = ctx.createLinearGradient(0, 24, 0, 138);
    creamGrad.addColorStop(0, '#fbf8f1');
    creamGrad.addColorStop(1, '#e7decb');
    ctx.fillStyle = creamGrad;
    ctx.fillRect(0, 24, 512, 114);

    ctx.fillStyle = '#facc15';
    ctx.fillRect(0, 138, 512, 11);
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.fillRect(0, 149, 512, 2);

    // Body panel seams
    ctx.strokeStyle = 'rgba(0,0,0,0.18)';
    ctx.lineWidth = 1.5;
    for (let sx = 128; sx < 512; sx += 128) {
      ctx.beginPath(); ctx.moveTo(sx, 149); ctx.lineTo(sx, 224); ctx.stroke();
    }

    // Dark tinted passenger windows with bevels & soft diagonal reflections
    for (let wx = 18; wx < 486; wx += 78) {
      const wg = ctx.createLinearGradient(wx, 38, wx + 66, 122);
      wg.addColorStop(0, '#2a3b52');
      wg.addColorStop(0.45, '#172230');
      wg.addColorStop(1, '#0b1017');
      ctx.fillStyle = wg;
      ctx.fillRect(wx, 38, 66, 84);
      ctx.fillStyle = 'rgba(226,232,240,0.24)';
      ctx.beginPath();
      ctx.moveTo(wx + 8, 122);
      ctx.lineTo(wx + 30, 38);
      ctx.lineTo(wx + 44, 38);
      ctx.lineTo(wx + 22, 122);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 3;
      ctx.strokeRect(wx, 38, 66, 84);
    }

    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.45)';
    ctx.shadowBlur = 4;
    ctx.fillStyle = '#fef9c3';
    ctx.font = '900 32px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(agency[cityId], 256, 188, 460);
    ctx.restore();

    const tex = this.finalizeTexture(c, 1, 1, true);
    this.cache.set(key, tex);
    return tex;
  }

  getBusDestTexture(cityId: CityId): THREE.CanvasTexture {
    const key = `ind_bus_dest_hd_${cityId}`;
    if (this.cache.has(key)) return this.cache.get(key)!;

    const dest: Record<CityId, string> = {
      mumbai: 'MARINE DRIVE',
      pune: 'SHANIWAR WADA',
      nashik: 'PANCHAVATI',
      nagpur: 'ZERO MILE',
    };
    const [c, ctx] = makeCanvas(512, 96);
    ctx.scale(2, 2);
    ctx.fillStyle = '#090a0c';
    ctx.fillRect(0, 0, 256, 48);
    ctx.strokeStyle = '#27272a';
    ctx.lineWidth = 3.5;
    ctx.strokeRect(2, 2, 252, 44);
    ctx.save();
    ctx.shadowColor = '#f59e0b';
    ctx.shadowBlur = 8;
    ctx.fillStyle = '#fde047';
    ctx.font = '900 22px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(dest[cityId], 128, 25, 232);
    ctx.restore();

    const tex = this.finalizeTexture(c, 1, 1, true);
    this.cache.set(key, tex);
    return tex;
  }

  /**
   * Procedural architectural stone/masonry textures for iconic Indian city landmarks.
   */
  getArchitecturalStoneTexture(
    kind: 'basalt' | 'red_brick' | 'sandstone' | 'marble' | 'concrete'
  ): StoneMaps {
    const key = `arch_stone_hd_${kind}`;
    if (this.cache.has(`${key}_map`)) {
      return {
        map: this.cache.get(`${key}_map`)!,
        bumpMap: this.cache.get(`${key}_bump`)!,
      };
    }

    const cfg: Record<
      typeof kind,
      { base: string; alt: string; mortar: string; cw: number; ch: number; grain: number }
    > = {
      basalt: { base: '#6b6a66', alt: '#585753', mortar: '#3b3a38', cw: 64, ch: 32, grain: 0.08 },
      red_brick: { base: '#964232', alt: '#7e3528', mortar: '#b8a898', cw: 48, ch: 20, grain: 0.07 },
      sandstone: { base: '#cfa06e', alt: '#bf8e5c', mortar: '#8a643d', cw: 64, ch: 32, grain: 0.065 },
      marble: { base: '#f7f4ee', alt: '#ebe6dc', mortar: '#d6cfc2', cw: 96, ch: 48, grain: 0.025 },
      concrete: { base: '#e2e8f0', alt: '#d5dde7', mortar: '#b8c3d0', cw: 128, ch: 64, grain: 0.035 },
    };
    const s = cfg[kind];
    const [cMap, mCtx] = makeCanvas(512, 512);
    const [cBump, bCtx] = makeCanvas(512, 512);

    mCtx.fillStyle = s.mortar;
    mCtx.fillRect(0, 0, 512, 512);
    bCtx.fillStyle = '#404040';
    bCtx.fillRect(0, 0, 512, 512);

    for (let row = 0; row * s.ch < 512; row++) {
      const y = row * s.ch;
      const off = (row % 2) * (s.cw * 0.5);
      for (let col = -1; col * s.cw < 512 + s.cw; col++) {
        const x = col * s.cw + off;
        const grad = mCtx.createLinearGradient(x, y, x, y + s.ch);
        const pick = (row * 3 + col * 5 + 32) % 3 === 0 ? s.alt : s.base;
        grad.addColorStop(0, pick);
        grad.addColorStop(1, s.alt);
        mCtx.fillStyle = grad;
        mCtx.fillRect(x + 2, y + 2, s.cw - 4, s.ch - 4);
        bCtx.fillStyle = '#c8c8c8';
        bCtx.fillRect(x + 2.5, y + 2.5, s.cw - 5, s.ch - 5);
      }
    }

    // Subtle weathering & natural mineral grain
    for (let i = 0; i < 6500; i++) {
      mCtx.fillStyle = Math.random() > 0.5
        ? `rgba(255,255,255,${s.grain * Math.random()})`
        : `rgba(0,0,0,${s.grain * 1.15 * Math.random()})`;
      mCtx.fillRect(Math.random() * 512, Math.random() * 512, 2, 2);
    }

    const map = this.finalizeTexture(cMap, 2, 2, true);
    const bumpMap = this.finalizeTexture(cBump, 2, 2, false);
    this.cache.set(`${key}_map`, map);
    this.cache.set(`${key}_bump`, bumpMap);
    return { map, bumpMap };
  }

  /**
   * Metallic clearcoat gradient + subtle flake noise for vehicle bodies.
   */
  getPaintedMetalTexture(baseHex: string, highlightHex: string, shadowHex: string): THREE.CanvasTexture {
    const key = `metal_paint_${baseHex}_${highlightHex}_${shadowHex}`;
    if (this.cache.has(key)) return this.cache.get(key)!;
    const [c, ctx] = makeCanvas(256, 256);
    const g = ctx.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, highlightHex);
    g.addColorStop(0.38, baseHex);
    g.addColorStop(1, shadowHex);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
    // Ultra-fine metallic flake micro-shimmer
    for (let i = 0; i < 2200; i++) {
      ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.03)';
      ctx.fillRect(Math.random() * 256, Math.random() * 256, 1.5, 1.5);
    }
    const tex = this.finalizeTexture(c, 1, 1, true);
    this.cache.set(key, tex);
    return tex;
  }

  /**
   * Smooth radial-gradient particle sprite textures (soft dust puff & glowing spark star).
   */
  getParticleTexture(kind: 'soft' | 'spark'): THREE.CanvasTexture {
    const key = `particle_hd_${kind}`;
    if (this.cache.has(key)) return this.cache.get(key)!;
    const [c, ctx] = makeCanvas(128, 128);
    if (kind === 'soft') {
      const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 60);
      g.addColorStop(0, 'rgba(255,255,255,0.92)');
      g.addColorStop(0.35, 'rgba(255,255,255,0.52)');
      g.addColorStop(0.75, 'rgba(255,255,255,0.14)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 128, 128);
    } else {
      const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 58);
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(0.2, 'rgba(255,255,255,0.85)');
      g.addColorStop(0.5, 'rgba(255,255,255,0.22)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 128, 128);
    }
    const tex = this.finalizeTexture(c, 1, 1, true);
    this.cache.set(key, tex);
    return tex;
  }

  /** Iconic Indian rear-bumper slogan art (e.g. HORN OK PLEASE). */
  getRearSloganTexture(text: string, bgHex: string, fgHex: string): THREE.CanvasTexture {
    const key = `rear_slogan_${text}_${bgHex}`;
    if (this.cache.has(key)) return this.cache.get(key)!;
    const [c, ctx] = makeCanvas(512, 96);
    ctx.scale(2, 2);
    ctx.fillStyle = bgHex;
    ctx.fillRect(0, 0, 256, 48);
    ctx.strokeStyle = fgHex;
    ctx.lineWidth = 2.5;
    ctx.strokeRect(3, 3, 250, 42);
    // Truck-art border dots
    ctx.fillStyle = fgHex;
    for (let x = 10; x < 250; x += 12) {
      ctx.beginPath();
      ctx.arc(x, 7, 1.4, 0, Math.PI * 2);
      ctx.arc(x, 41, 1.4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.font = '900 20px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 128, 25, 232);
    const tex = this.finalizeTexture(c, 1, 1, true);
    this.cache.set(key, tex);
    return tex;
  }

  getBarkTexture(): THREE.CanvasTexture {
    const key = 'tree_bark_hd';
    if (this.cache.has(key)) return this.cache.get(key)!;
    const [c, ctx] = makeCanvas(256, 256);
    ctx.scale(2, 2);
    ctx.fillStyle = '#5a4332';
    ctx.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 64; i++) {
      ctx.fillStyle = i % 2 === 0 ? 'rgba(30,20,12,0.42)' : 'rgba(130,98,72,0.22)';
      ctx.fillRect(Math.random() * 124, 0, 1.8 + Math.random() * 3.5, 128);
    }
    const tex = this.finalizeTexture(c, 1, 2, true);
    this.cache.set(key, tex);
    return tex;
  }

  getMetalPlateTexture(): THREE.CanvasTexture {
    const key = 'metal_plate_hd';
    if (this.cache.has(key)) return this.cache.get(key)!;
    const [c, ctx] = makeCanvas(256, 256);
    ctx.scale(2, 2);
    const g = ctx.createLinearGradient(0, 0, 0, 128);
    g.addColorStop(0, '#7c8ba0');
    g.addColorStop(1, '#4b5563');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = 'rgba(226,232,240,0.45)';
    for (let y = 8; y < 128; y += 16) {
      for (let x = 8; x < 128; x += 16) {
        ctx.fillRect(x, y, 6, 2);
      }
    }
    const tex = this.finalizeTexture(c, 2, 2, true);
    this.cache.set(key, tex);
    return tex;
  }

  getCurbTexture(theme: WorldTheme, city?: CityDef): THREE.CanvasTexture {
    const key = `curb_hd_${theme.id}_${city?.id ?? 'def'}`;
    if (this.cache.has(key)) return this.cache.get(key)!;
    const [c, ctx] = makeCanvas(128, 512);
    ctx.scale(2, 2);
    const colA = city?.curbColorA ?? (theme.id === 3 ? '#c026d3' : '#b84a2a');
    const colB = city?.curbColorB ?? '#d9d4cc';
    for (let y = 0; y < 256; y += 64) {
      const grad = ctx.createLinearGradient(0, y, 64, y);
      grad.addColorStop(0, (y / 64) % 2 === 0 ? colA : colB);
      grad.addColorStop(1, (y / 64) % 2 === 0 ? colA : colB);
      ctx.fillStyle = grad;
      ctx.fillRect(0, y, 64, 64);
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.fillRect(0, y, 64, 2);
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.fillRect(0, y + 60, 64, 4);
    }
    const tex = this.finalizeTexture(c, 1, 2, true);
    this.cache.set(key, tex);
    return tex;
  }

  getHazardStripeTexture(primary = '#d95326', secondary = '#f1ece4'): THREE.CanvasTexture {
    const key = `hazard_hd_${primary}_${secondary}`;
    if (this.cache.has(key)) return this.cache.get(key)!;
    const [c, ctx] = makeCanvas(512, 128);
    ctx.scale(2, 2);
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
    const tex = this.finalizeTexture(c, 1, 1, true);
    this.cache.set(key, tex);
    return tex;
  }

  getParcelTexture(): THREE.CanvasTexture {
    const key = 'parcel_box_hd';
    if (this.cache.has(key)) return this.cache.get(key)!;
    const [c, ctx] = makeCanvas(512, 512);
    ctx.scale(2, 2);
    const cg = ctx.createLinearGradient(0, 0, 256, 256);
    cg.addColorStop(0, '#d6a066');
    cg.addColorStop(1, '#b87f47');
    ctx.fillStyle = cg;
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 800; i++) {
      ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(60,30,10,0.05)';
      ctx.fillRect(Math.random() * 256, Math.random() * 256, 12, 1.5);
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
    const tex = this.finalizeTexture(c, 1, 1, true);
    this.cache.set(key, tex);
    return tex;
  }

  getFinishBannerTexture(): THREE.CanvasTexture {
    const key = 'finish_banner_hd';
    if (this.cache.has(key)) return this.cache.get(key)!;
    const [c, ctx] = makeCanvas(1024, 256);
    ctx.scale(2, 2);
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
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.45)';
    ctx.shadowBlur = 6;
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 54px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('DROP OFF', 256, 66);
    ctx.restore();
    const tex = this.finalizeTexture(c, 1, 1, true);
    this.cache.set(key, tex);
    return tex;
  }

  getLightPoolTexture(colorHex = '#ffcf87'): THREE.CanvasTexture {
    const key = `light_pool_hd_${colorHex}`;
    if (this.cache.has(key)) return this.cache.get(key)!;
    const [c, ctx] = makeCanvas(256, 256);
    const g = ctx.createRadialGradient(128, 128, 6, 128, 128, 124);
    g.addColorStop(0, colorHex);
    g.addColorStop(0.45, colorHex + '55');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
    const tex = this.finalizeTexture(c, 1, 1, true);
    this.cache.set(key, tex);
    return tex;
  }

  getLightConeTexture(colorHex = '#ffd796'): THREE.CanvasTexture {
    const key = `light_cone_hd_${colorHex}`;
    if (this.cache.has(key)) return this.cache.get(key)!;
    const [c, ctx] = makeCanvas(128, 512);
    const g = ctx.createLinearGradient(0, 0, 0, 512);
    g.addColorStop(0.0, colorHex + 'cc');
    g.addColorStop(0.18, colorHex + '55');
    g.addColorStop(0.55, colorHex + '18');
    g.addColorStop(1.0, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 512);
    const tex = this.finalizeTexture(c, 1, 1, true);
    this.cache.set(key, tex);
    return tex;
  }

  getLicensePlateTexture(cityId?: CityId, commercial = false): THREE.CanvasTexture {
    const rtoMap: Record<CityId, string> = {
      mumbai: 'MH 01',
      pune: 'MH 12',
      nashik: 'MH 15',
      nagpur: 'MH 31',
    };
    const code = cityId ? rtoMap[cityId] : 'MH 12';
    const key = `license_plate_hd_${code}_${commercial ? 'com' : 'pvt'}`;
    if (this.cache.has(key)) return this.cache.get(key)!;
    const [c, ctx] = makeCanvas(256, 96);
    ctx.scale(2, 2);
    ctx.fillStyle = commercial ? '#facc15' : '#f8fafc';
    ctx.fillRect(0, 0, 128, 48);
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 3.5;
    ctx.strokeRect(2, 2, 124, 44);
    ctx.fillStyle = commercial ? '#0f172a' : '#1d4ed8';
    ctx.fillRect(4, 4, 16, 40);
    ctx.fillStyle = '#0f172a';
    ctx.font = '900 20px system-ui, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(code, 74, 25);
    const tex = this.finalizeTexture(c, 1, 1, true);
    this.cache.set(key, tex);
    return tex;
  }

  /**
   * Painterly organic foliage canopy texture with overlapping leaves, shadow pockets,
   * and city blossom/citrus flecks for smooth HD trees.
   */
  getFoliageTexture(
    palette: 'rain_green' | 'gulmohar' | 'sahyadri' | 'citrus' | 'amaltas'
  ): StoneMaps {
    const key = `foliage_hd_${palette}`;
    if (this.cache.has(`${key}_map`)) {
      return {
        map: this.cache.get(`${key}_map`)!,
        bumpMap: this.cache.get(`${key}_bump`)!,
      };
    }

    const cfg: Record<
      typeof palette,
      { base: string; dark: string; mid: string; light: string; fleck?: string; fleckChance?: number }
    > = {
      rain_green: { base: '#2c5a2c', dark: '#1c3c1e', mid: '#3b7333', light: '#65a34e' },
      gulmohar: { base: '#2e5929', dark: '#1f3b1c', mid: '#417033', light: '#69994a', fleck: '#ef4444', fleckChance: 0.24 },
      sahyadri: { base: '#2b5431', dark: '#1a3620', mid: '#3b6d3c', light: '#649e56' },
      citrus: { base: '#1e4d26', dark: '#123318', mid: '#2c6b32', light: '#4e9143' },
      amaltas: { base: '#345e29', dark: '#213f1a', mid: '#4b7a35', light: '#76a64c', fleck: '#facc15', fleckChance: 0.26 },
    };
    const p = cfg[palette];
    const [cMap, mCtx] = makeCanvas(512, 512);
    const [cBump, bCtx] = makeCanvas(512, 512);

    mCtx.fillStyle = p.base;
    mCtx.fillRect(0, 0, 512, 512);
    bCtx.fillStyle = '#505050';
    bCtx.fillRect(0, 0, 512, 512);

    // Shadow pockets
    for (let i = 0; i < 420; i++) {
      const x = Math.random() * 512;
      const y = Math.random() * 512;
      const rx = 10 + Math.random() * 14;
      const ry = 6 + Math.random() * 9;
      mCtx.fillStyle = p.dark;
      mCtx.beginPath();
      mCtx.ellipse(x, y, rx, ry, Math.random() * Math.PI, 0, Math.PI * 2);
      mCtx.fill();
      bCtx.fillStyle = '#383838';
      bCtx.beginPath();
      bCtx.ellipse(x, y, rx, ry, Math.random() * Math.PI, 0, Math.PI * 2);
      bCtx.fill();
    }

    // Mid and sunlit leaf clusters
    for (let i = 0; i < 950; i++) {
      const x = Math.random() * 512;
      const y = Math.random() * 512;
      const rx = 6 + Math.random() * 10;
      const ry = 3.5 + Math.random() * 5.5;
      const ang = Math.random() * Math.PI;
      const isLight = i > 520;
      mCtx.fillStyle = isLight ? p.light : p.mid;
      mCtx.beginPath();
      mCtx.ellipse(x, y, rx, ry, ang, 0, Math.PI * 2);
      mCtx.fill();
      bCtx.fillStyle = isLight ? '#d8d8d8' : '#969696';
      bCtx.beginPath();
      bCtx.ellipse(x, y, rx, ry, ang, 0, Math.PI * 2);
      bCtx.fill();
    }

    // Optional seasonal blossom clusters (Gulmohar coral-red / Amaltas gold)
    if (p.fleck && p.fleckChance) {
      const count = Math.floor(260 * p.fleckChance / 0.24);
      for (let i = 0; i < count; i++) {
        const x = Math.random() * 512;
        const y = Math.random() * 512;
        const r = 4 + Math.random() * 6;
        mCtx.fillStyle = i % 3 === 0 ? (palette === 'gulmohar' ? '#f97316' : '#fde047') : p.fleck;
        mCtx.beginPath();
        mCtx.arc(x, y, r, 0, Math.PI * 2);
        mCtx.fill();
        bCtx.fillStyle = '#e8e8e8';
        bCtx.beginPath();
        bCtx.arc(x, y, r, 0, Math.PI * 2);
        bCtx.fill();
      }
    }

    const map = this.finalizeTexture(cMap, 1, 1, true);
    const bumpMap = this.finalizeTexture(cBump, 1, 1, false);
    this.cache.set(`${key}_map`, map);
    this.cache.set(`${key}_bump`, bumpMap);
    return { map, bumpMap };
  }

  /**
   * Vertically stacked Indian commercial blade sign (protruding over sidewalk).
   */
  getVerticalBladeSignTexture(label: string, bgHex: string, fgHex: string): THREE.CanvasTexture {
    const key = `blade_sign_${label}_${bgHex}`;
    if (this.cache.has(key)) return this.cache.get(key)!;
    const [c, ctx] = makeCanvas(128, 384);
    const bg = ctx.createLinearGradient(0, 0, 128, 384);
    bg.addColorStop(0, bgHex);
    bg.addColorStop(1, '#0b0f17');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 128, 384);
    ctx.strokeStyle = fgHex;
    ctx.lineWidth = 6;
    ctx.strokeRect(8, 8, 112, 368);

    const chars = label.split('');
    const step = 300 / Math.max(1, chars.length);
    ctx.save();
    ctx.shadowColor = fgHex;
    ctx.shadowBlur = 8;
    ctx.fillStyle = fgHex;
    ctx.font = '900 42px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    chars.forEach((ch, idx) => {
      ctx.fillText(ch, 64, 52 + idx * step + step * 0.4);
    });
    ctx.restore();

    const tex = this.finalizeTexture(c, 1, 1, true);
    this.cache.set(key, tex);
    return tex;
  }

  /**
   * Smooth 5-stop Gaussian radial falloff for soft blurred ground drop shadows.
   */
  getShadowDiscTexture(): THREE.CanvasTexture {
    const key = 'shadow_disc_hd';
    if (this.cache.has(key)) return this.cache.get(key)!;
    const [c, ctx] = makeCanvas(256, 256);
    const g = ctx.createRadialGradient(128, 128, 10, 128, 128, 122);
    g.addColorStop(0.0, 'rgba(0,0,0,0.44)');
    g.addColorStop(0.28, 'rgba(0,0,0,0.3)');
    g.addColorStop(0.55, 'rgba(0,0,0,0.14)');
    g.addColorStop(0.8, 'rgba(0,0,0,0.04)');
    g.addColorStop(1.0, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
    const tex = this.finalizeTexture(c, 1, 1, false);
    this.cache.set(key, tex);
    return tex;
  }

  /**
   * Smooth high-resolution Rayleigh sky gradient with soft volumetric clouds.
   */
  getSkyDomeTexture(preset: LightingPreset): THREE.CanvasTexture {
    const key = `skydome_hd_${preset.id}`;
    if (this.cache.has(key)) return this.cache.get(key)!;
    const [c, ctx] = makeCanvas(512, 1024);
    const g = ctx.createLinearGradient(0, 0, 0, 1024);
    g.addColorStop(0.0, preset.skyTop);
    g.addColorStop(0.32, preset.skyMid);
    g.addColorStop(0.53, preset.skyHorizon);
    g.addColorStop(0.61, preset.envSkyBottom);
    g.addColorStop(1.0, '#111622');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 1024);

    if (preset.cloudsVisible) {
      const tint = preset.id === 'sunset' ? '255,205,165' : '255,255,255';
      for (let i = 0; i < 18; i++) {
        const cx = Math.random() * 512;
        const cy = 280 + Math.random() * 240;
        const puffs = 4 + (i % 4);
        for (let p = 0; p < puffs; p++) {
          const px = cx + (p - puffs * 0.5) * (20 + Math.random() * 14);
          const py = cy + (Math.random() - 0.5) * 14;
          const pr = 22 + Math.random() * 28;
          const pg = ctx.createRadialGradient(px, py, 2, px, py, pr);
          pg.addColorStop(0, `rgba(${tint},${0.16 + Math.random() * 0.1})`);
          pg.addColorStop(0.55, `rgba(${tint},${0.07 + Math.random() * 0.05})`);
          pg.addColorStop(1, `rgba(${tint},0)`);
          ctx.fillStyle = pg;
          ctx.fillRect(px - pr, py - pr, pr * 2, pr * 2);
        }
      }
    }

    const tex = this.finalizeTexture(c, 1, 1, true);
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
