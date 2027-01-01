import * as THREE from 'three';
import { applyCurvedWorld, applyWind } from './shader';
import type { TextureBank } from './textures';
import { ROAD_WIDTH, type CityId, type LightingPreset } from './types';

function track<T extends THREE.BufferGeometry>(arr: THREE.BufferGeometry[], g: T): T {
  arr.push(g);
  return g;
}

function trackMat<T extends THREE.Material>(arr: THREE.Material[], m: T): T {
  arr.push(m);
  return m;
}

function makeRoundedBoxGeo(
  w: number,
  h: number,
  l: number,
  r: number,
  outGeo: THREE.BufferGeometry[]
): THREE.BufferGeometry {
  const hw = Math.max(0.05, w * 0.5 - r);
  const hl = Math.max(0.05, l * 0.5 - r);
  const s = new THREE.Shape();
  s.moveTo(-hw, -hl - r);
  s.lineTo(hw, -hl - r);
  s.quadraticCurveTo(hw + r, -hl - r, hw + r, -hl);
  s.lineTo(hw + r, hl);
  s.quadraticCurveTo(hw + r, hl + r, hw, hl + r);
  s.lineTo(-hw, hl + r);
  s.quadraticCurveTo(-hw - r, hl + r, -hw - r, hl);
  s.lineTo(-hw - r, -hl);
  s.quadraticCurveTo(-hw - r, -hl - r, -hw, -hl - r);
  const bevel = Math.min(0.045, r * 0.45, h * 0.16);
  const geo = new THREE.ExtrudeGeometry(s, {
    depth: Math.max(0.04, h - bevel * 2),
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 3,
    curveSegments: 6,
  });
  geo.rotateX(Math.PI / 2);
  geo.center();
  return track(outGeo, geo);
}

function makeCable(
  a: THREE.Vector3,
  b: THREE.Vector3,
  radius: number,
  mat: THREE.Material,
  outGeo: THREE.BufferGeometry[]
): THREE.Mesh {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const geo = track(outGeo, new THREE.CylinderGeometry(radius, radius, len, 8));
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.copy(a).add(b).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  return mesh;
}

/**
 * Uncurved iconic horizon vista for each Indian city with procedural masonry/marble/concrete maps.
 */
export function buildCityHeroVista(
  cityId: CityId,
  preset: LightingPreset,
  textures: TextureBank,
  outGeo: THREE.BufferGeometry[],
  outMat: THREE.Material[]
): THREE.Group {
  const g = new THREE.Group();
  const isNight = preset.id === 'night';
  const isSunset = preset.id === 'sunset';

  if (cityId === 'mumbai') {
    const concreteMaps = textures.getArchitecturalStoneTexture('concrete');
    const pylonMat = trackMat(
      outMat,
      new THREE.MeshStandardMaterial({
        map: concreteMaps.map,
        bumpMap: concreteMaps.bumpMap,
        bumpScale: 0.08,
        color: isNight ? 0xdbeafe : 0xf1f5f9,
        emissive: isNight ? 0x60a5fa : isSunset ? 0xffb37a : 0x000000,
        emissiveIntensity: isNight ? 0.55 : isSunset ? 0.25 : 0,
        roughness: 0.45,
        metalness: 0.12,
      })
    );
    const cableMat = trackMat(
      outMat,
      new THREE.MeshBasicMaterial({
        color: isNight ? 0xe0f2fe : isSunset ? 0xffe8cc : 0xffffff,
        transparent: true,
        opacity: isNight ? 0.9 : 0.78,
      })
    );
    const deckMat = trackMat(
      outMat,
      new THREE.MeshStandardMaterial({
        map: concreteMaps.map,
        color: isNight ? 0x334155 : 0x94a3b8,
        roughness: 0.72,
        metalness: 0.2,
      })
    );

    const bridgeZ = -108;
    const deckY = 6;
    const deck = new THREE.Mesh(track(outGeo, new THREE.BoxGeometry(116, 2.2, 5.2)), deckMat);
    deck.position.set(0, deckY, bridgeZ);
    g.add(deck);

    const lampMat = trackMat(
      outMat,
      new THREE.MeshBasicMaterial({ color: isNight || isSunset ? 0xffcf6e : 0xf8fafc, fog: false })
    );
    const lampGeo = track(outGeo, new THREE.SphereGeometry(0.42, 10, 8));
    for (let x = -50; x <= 50; x += 6.2) {
      const lamp = new THREE.Mesh(lampGeo, lampMat);
      lamp.position.set(x, deckY + 2.0, bridgeZ + 2.5);
      g.add(lamp);
    }

    const pylonTops = [new THREE.Vector3(-4.2, 46, bridgeZ), new THREE.Vector3(4.2, 46, bridgeZ)];
    const legPairs: [THREE.Vector3, THREE.Vector3][] = [
      [new THREE.Vector3(-14.5, -4, bridgeZ), pylonTops[0]],
      [new THREE.Vector3(14.5, -4, bridgeZ), pylonTops[1]],
      [new THREE.Vector3(-11.5, -4, bridgeZ + 2.8), pylonTops[0]],
      [new THREE.Vector3(11.5, -4, bridgeZ + 2.8), pylonTops[1]],
    ];
    for (const [base, top] of legPairs) {
      const dir = new THREE.Vector3().subVectors(top, base);
      const len = dir.length();
      const legGeo = track(outGeo, new THREE.CylinderGeometry(1.05, 2.1, len, 18));
      const leg = new THREE.Mesh(legGeo, pylonMat);
      leg.position.copy(base).add(top).multiplyScalar(0.5);
      leg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
      g.add(leg);
    }
    for (const [y, w] of [[24, 15.5], [35, 11.2], [44.5, 9.5]] as [number, number][]) {
      const bar = new THREE.Mesh(track(outGeo, new THREE.BoxGeometry(w, 1.5, 2.8)), pylonMat);
      bar.position.set(0, y, bridgeZ + 0.8);
      g.add(bar);
    }
    for (const top of pylonTops) {
      const sign = top.x < 0 ? -1 : 1;
      for (let i = 0; i < 14; i++) {
        const anchorX = sign * (6.5 + i * 3.2);
        const cableTop = new THREE.Vector3(top.x, 30 + i * 1.05, bridgeZ + 0.6);
        const cableBot = new THREE.Vector3(anchorX, deckY + 1.0, bridgeZ + 1.4);
        g.add(makeCable(cableTop, cableBot, 0.14, cableMat, outGeo));
      }
    }

    const seaMat = trackMat(
      outMat,
      new THREE.MeshStandardMaterial({
        color: isNight ? 0x0b1f3a : isSunset ? 0x2c4b6e : 0x0e6ba8,
        emissive: isNight ? 0x061326 : isSunset ? 0x42241a : 0x042840,
        roughness: 0.22,
        metalness: 0.62,
      })
    );
    const sea = new THREE.Mesh(track(outGeo, new THREE.PlaneGeometry(110, 56)), seaMat);
    sea.rotation.x = -Math.PI / 2;
    sea.position.set(54, -2.5, -124);
    g.add(sea);

    const pearlMat = trackMat(
      outMat,
      new THREE.MeshBasicMaterial({
        color: isNight ? 0xffd27a : isSunset ? 0xffb86c : 0xffe9b5,
        fog: false,
      })
    );
    const pearlGeo = track(outGeo, new THREE.SphereGeometry(isNight ? 0.58 : 0.35, 10, 8));
    for (let i = 0; i < 18; i++) {
      const t = i / 17;
      const px = 14 + t * 54;
      const pz = -100 - Math.sin(t * Math.PI * 0.9) * 28;
      const pearl = new THREE.Mesh(pearlGeo, pearlMat);
      pearl.position.set(px, -1.2, pz);
      g.add(pearl);
    }

    const sandMaps = textures.getArchitecturalStoneTexture('sandstone');
    const gwMat = trackMat(
      outMat,
      new THREE.MeshStandardMaterial({
        map: sandMaps.map,
        bumpMap: sandMaps.bumpMap,
        bumpScale: 0.08,
        color: isNight ? 0x80705f : isSunset ? 0xd9a87a : 0xd6b88e,
        roughness: 0.84,
      })
    );
    const gw = new THREE.Group();
    gw.position.set(-34, -2.5, -98);
    for (const sx of [-7.2, 7.2]) {
      const pier = new THREE.Mesh(track(outGeo, new THREE.BoxGeometry(6.8, 19, 6.2)), gwMat);
      pier.position.set(sx, 9.5, 0);
      gw.add(pier);
    }
    const lintel = new THREE.Mesh(track(outGeo, new THREE.BoxGeometry(21.2, 7.2, 6.2)), gwMat);
    lintel.position.set(0, 19.6, 0);
    const gwDome = new THREE.Mesh(
      track(outGeo, new THREE.SphereGeometry(4.2, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.55)),
      gwMat
    );
    gwDome.position.set(0, 23.0, 0);
    gw.add(lintel, gwDome);
    for (const sx of [-9.2, 9.2]) {
      for (const sz of [-2.4, 2.4]) {
        const turret = new THREE.Mesh(track(outGeo, new THREE.CylinderGeometry(1.1, 1.35, 25, 16)), gwMat);
        turret.position.set(sx, 12.5, sz);
        const cap = new THREE.Mesh(track(outGeo, new THREE.ConeGeometry(1.45, 3.0, 16)), gwMat);
        cap.position.set(sx, 26.5, sz);
        gw.add(turret, cap);
      }
    }
    g.add(gw);
    return g;
  }

  if (cityId === 'pune') {
    const basaltMaps = textures.getArchitecturalStoneTexture('basalt');
    const brickMaps = textures.getArchitecturalStoneTexture('red_brick');
    const basaltMat = trackMat(
      outMat,
      new THREE.MeshStandardMaterial({
        map: basaltMaps.map,
        bumpMap: basaltMaps.bumpMap,
        bumpScale: 0.09,
        color: isNight ? 0x6b6c6f : isSunset ? 0x9b8c80 : 0xa6a39c,
        roughness: 0.9,
      })
    );
    const brickMat = trackMat(
      outMat,
      new THREE.MeshStandardMaterial({
        map: brickMaps.map,
        bumpMap: brickMaps.bumpMap,
        bumpScale: 0.08,
        color: isNight ? 0x804238 : isSunset ? 0xc45e48 : 0xb85642,
        roughness: 0.84,
      })
    );
    const timberMat = trackMat(
      outMat,
      new THREE.MeshStandardMaterial({ color: 0x3b2618, roughness: 0.86 })
    );
    const flagMat = trackMat(
      outMat,
      new THREE.MeshBasicMaterial({ color: 0xff6b00, side: THREE.DoubleSide })
    );
    const winMat = trackMat(
      outMat,
      new THREE.MeshBasicMaterial({ color: isNight || isSunset ? 0xffcf7d : 0x1e1b18 })
    );

    const wada = new THREE.Group();
    wada.position.set(0, -2.5, -104);

    const lowerWall = new THREE.Mesh(track(outGeo, new THREE.BoxGeometry(28, 13, 8)), basaltMat);
    lowerWall.position.set(0, 6.5, 0);
    wada.add(lowerWall);

    for (const sx of [-14.2, 14.2]) {
      const bastion = new THREE.Mesh(track(outGeo, new THREE.CylinderGeometry(4.4, 5.1, 14.5, 24)), basaltMat);
      bastion.position.set(sx, 7.25, 1.8);
      wada.add(bastion);
      for (let m = 0; m < 8; m++) {
        const ang = (m / 8) * Math.PI * 2;
        const merlon = new THREE.Mesh(track(outGeo, new THREE.BoxGeometry(1.4, 2.1, 0.9)), basaltMat);
        merlon.position.set(sx + Math.cos(ang) * 3.9, 15.3, 1.8 + Math.sin(ang) * 3.9);
        merlon.rotation.y = -ang;
        wada.add(merlon);
      }
    }

    for (let x = -11.5; x <= 11.5; x += 2.3) {
      const m = new THREE.Mesh(track(outGeo, new THREE.BoxGeometry(1.45, 2.2, 0.85)), basaltMat);
      m.position.set(x, 14.0, 3.6);
      wada.add(m);
    }

    const door = new THREE.Mesh(track(outGeo, new THREE.BoxGeometry(6.8, 8.6, 1.2)), timberMat);
    door.position.set(0, 4.3, 3.9);
    const archTop = new THREE.Mesh(
      track(outGeo, new THREE.CylinderGeometry(3.4, 3.4, 1.2, 24, 1, false, Math.PI / 2, Math.PI)),
      timberMat
    );
    archTop.rotation.x = Math.PI / 2;
    archTop.position.set(0, 8.6, 3.9);
    wada.add(door, archTop);

    const nagar = new THREE.Mesh(track(outGeo, new THREE.BoxGeometry(20, 8.5, 6.2)), brickMat);
    nagar.position.set(0, 17.2, 0);
    const roof = new THREE.Mesh(track(outGeo, new THREE.BoxGeometry(22.2, 1.1, 7.6)), basaltMat);
    roof.position.set(0, 21.8, 0);
    wada.add(nagar, roof);
    for (const wx of [-5.8, 0, 5.8]) {
      const win = new THREE.Mesh(track(outGeo, new THREE.BoxGeometry(2.8, 4.6, 0.4)), winMat);
      win.position.set(wx, 17.2, 3.1);
      wada.add(win);
    }

    const poleMat = trackMat(outMat, new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.72, roughness: 0.28 }));
    const pole = new THREE.Mesh(track(outGeo, new THREE.CylinderGeometry(0.18, 0.24, 11, 14)), poleMat);
    pole.position.set(0, 27.2, 0);
    const flag = new THREE.Mesh(track(outGeo, new THREE.PlaneGeometry(5.6, 2.8)), flagMat);
    flag.position.set(2.9, 30.8, 0);
    wada.add(pole, flag);
    g.add(wada);

    const mesaMat = trackMat(
      outMat,
      new THREE.MeshStandardMaterial({
        color: isNight ? 0x162233 : isSunset ? 0x4f3d4f : 0x486258,
        roughness: 0.96,
      })
    );
    const mesas = [
      [-48, 22, 34, -126],
      [-18, 17, 26, -132],
      [24, 20, 32, -130],
      [58, 25, 36, -128],
    ];
    for (const [mx, mh, mw, mz] of mesas) {
      const mesa = new THREE.Mesh(track(outGeo, new THREE.CylinderGeometry(mw * 0.45, mw * 0.78, mh, 16)), mesaMat);
      mesa.position.set(mx, mh * 0.5 - 5, mz);
      g.add(mesa);
    }

    const glassMat = trackMat(
      outMat,
      new THREE.MeshStandardMaterial({
        color: isNight ? 0x1e3a5f : 0x3b6e94,
        emissive: isNight ? 0x1d4ed8 : 0x000000,
        emissiveIntensity: isNight ? 0.35 : 0,
        roughness: 0.2,
        metalness: 0.75,
      })
    );
    for (const [tx, th, tw] of [[36, 36, 9], [46, 44, 10], [56, 30, 8.5]]) {
      const tower = new THREE.Mesh(track(outGeo, new THREE.BoxGeometry(tw, th, 9)), glassMat);
      tower.position.set(tx, th * 0.5 - 4, -106);
      g.add(tower);
    }
    return g;
  }

  if (cityId === 'nashik') {
    const sandMaps = textures.getArchitecturalStoneTexture('sandstone');
    const stoneMat = trackMat(
      outMat,
      new THREE.MeshStandardMaterial({
        map: sandMaps.map,
        bumpMap: sandMaps.bumpMap,
        bumpScale: 0.08,
        color: isNight ? 0x8a7055 : isSunset ? 0xefc08e : 0xead0b0,
        roughness: 0.85,
      })
    );
    const spireMat = trackMat(
      outMat,
      new THREE.MeshStandardMaterial({
        map: sandMaps.map,
        bumpMap: sandMaps.bumpMap,
        bumpScale: 0.08,
        color: isNight ? 0x995830 : isSunset ? 0xf29354 : 0xe39456,
        roughness: 0.8,
      })
    );
    const goldMat = trackMat(
      outMat,
      new THREE.MeshStandardMaterial({
        color: 0xfbbf24,
        emissive: 0xd97706,
        emissiveIntensity: isNight ? 0.9 : 0.35,
        metalness: 0.88,
        roughness: 0.18,
      })
    );
    const flagMat = trackMat(
      outMat,
      new THREE.MeshBasicMaterial({ color: 0xff6b00, side: THREE.DoubleSide })
    );

    const ghat = new THREE.Group();
    ghat.position.set(0, -2.5, -102);

    for (let s = 0; s < 4; s++) {
      const step = new THREE.Mesh(track(outGeo, new THREE.BoxGeometry(48 - s * 2, 1.4, 16 - s * 1.8)), stoneMat);
      step.position.set(0, s * 1.25 + 0.7, -s * 0.8);
      ghat.add(step);
    }

    const riverMat = trackMat(
      outMat,
      new THREE.MeshStandardMaterial({
        color: isNight ? 0x0f2544 : isSunset ? 0x6b4d63 : 0x1e6f8c,
        roughness: 0.18,
        metalness: 0.62,
      })
    );
    const river = new THREE.Mesh(track(outGeo, new THREE.PlaneGeometry(110, 22)), riverMat);
    river.rotation.x = -Math.PI / 2;
    river.position.set(0, 0.2, 12);
    ghat.add(river);

    const temples = [
      { x: -13, baseH: 8, tiers: 5, scale: 0.82 },
      { x: 0, baseH: 11, tiers: 6, scale: 1.05 },
      { x: 13.5, baseH: 8, tiers: 5, scale: 0.86 },
    ];
    for (const t of temples) {
      const tg = new THREE.Group();
      tg.position.set(t.x, 4.8, -1.5);
      const sanctum = new THREE.Mesh(
        track(outGeo, new THREE.BoxGeometry(8.5 * t.scale, t.baseH, 8.5 * t.scale)),
        stoneMat
      );
      sanctum.position.y = t.baseH * 0.5;
      tg.add(sanctum);

      let curY = t.baseH;
      for (let tier = 0; tier < t.tiers; tier++) {
        const w = (7.8 - tier * 1.05) * t.scale;
        const h = 2.6 * t.scale;
        const block = new THREE.Mesh(track(outGeo, new THREE.BoxGeometry(w, h, w)), spireMat);
        block.position.y = curY + h * 0.5;
        tg.add(block);
        curY += h * 0.9;
      }
      const amalaka = new THREE.Mesh(
        track(outGeo, new THREE.CylinderGeometry(1.7 * t.scale, 1.9 * t.scale, 1.1 * t.scale, 24)),
        stoneMat
      );
      amalaka.position.y = curY + 0.6;
      const kalasha = new THREE.Mesh(
        track(outGeo, new THREE.ConeGeometry(0.95 * t.scale, 3.2 * t.scale, 20)),
        goldMat
      );
      kalasha.position.y = curY + 2.6 * t.scale;
      const flag = new THREE.Mesh(track(outGeo, new THREE.PlaneGeometry(3.2 * t.scale, 1.5 * t.scale)), flagMat);
      flag.position.set(1.6 * t.scale, curY + 4.1 * t.scale, 0);
      tg.add(amalaka, kalasha, flag);
      ghat.add(tg);
    }
    g.add(ghat);

    const ridgeNearMat = trackMat(
      outMat,
      new THREE.MeshStandardMaterial({
        color: isNight ? 0x182138 : isSunset ? 0x6c4256 : 0x526356,
        roughness: 0.98,
      })
    );
    const ridgeFarMat = trackMat(
      outMat,
      new THREE.MeshStandardMaterial({
        color: isNight ? 0x10182e : isSunset ? 0x4c2f4f : 0x6c7c88,
        roughness: 0.98,
      })
    );
    for (const [px, ph, pr] of [[-52, 26, 26], [-24, 34, 28], [16, 30, 26], [48, 28, 24]]) {
      const m = new THREE.Mesh(track(outGeo, new THREE.ConeGeometry(pr, ph, 14)), ridgeNearMat);
      m.position.set(px, ph * 0.5 - 6, -122);
      g.add(m);
    }
    for (const [px, ph, pr] of [[-64, 42, 34], [-10, 48, 38], [32, 44, 34], [68, 38, 30]]) {
      const m = new THREE.Mesh(track(outGeo, new THREE.ConeGeometry(pr, ph, 14)), ridgeFarMat);
      m.position.set(px, ph * 0.5 - 6, -138);
      g.add(m);
    }
    return g;
  }

  // === NAGPUR: DEEKSHABHOOMI STUPA & ZERO MILE STONE ===
  const marbleMaps = textures.getArchitecturalStoneTexture('marble');
  const stupaWhiteMat = trackMat(
    outMat,
    new THREE.MeshStandardMaterial({
      map: marbleMaps.map,
      bumpMap: marbleMaps.bumpMap,
      bumpScale: 0.06,
      color: isNight ? 0xe2e8f0 : 0xffffff,
      emissive: isNight ? 0xfff3d4 : 0x000000,
      emissiveIntensity: isNight ? 0.36 : 0,
      roughness: 0.42,
      metalness: 0.08,
    })
  );
  const sandMaps = textures.getArchitecturalStoneTexture('sandstone');
  const toranaMat = trackMat(
    outMat,
    new THREE.MeshStandardMaterial({
      map: sandMaps.map,
      bumpMap: sandMaps.bumpMap,
      bumpScale: 0.08,
      color: isNight ? 0x8f553b : 0xcc7b52,
      roughness: 0.78,
    })
  );
  const goldMat = trackMat(
    outMat,
    new THREE.MeshStandardMaterial({
      color: 0xfbbf24,
      emissive: 0xd97706,
      emissiveIntensity: isNight ? 1.0 : 0.4,
      metalness: 0.9,
      roughness: 0.16,
    })
  );

  const stupa = new THREE.Group();
  stupa.position.set(0, -2.5, -108);

  const drum = new THREE.Mesh(track(outGeo, new THREE.CylinderGeometry(18, 18.8, 7.5, 40)), stupaWhiteMat);
  drum.position.y = 3.75;
  stupa.add(drum);
  const rim = new THREE.Mesh(track(outGeo, new THREE.CylinderGeometry(18.9, 18.9, 0.9, 40)), toranaMat);
  rim.position.y = 7.6;
  stupa.add(rim);

  const dome = new THREE.Mesh(
    track(outGeo, new THREE.SphereGeometry(15, 40, 24, 0, Math.PI * 2, 0, Math.PI * 0.52)),
    stupaWhiteMat
  );
  dome.position.y = 7.6;
  stupa.add(dome);

  for (const ang of [0, Math.PI * 0.5, Math.PI, Math.PI * 1.5]) {
    const gate = new THREE.Group();
    gate.rotation.y = ang;
    for (const px of [-2.4, 2.4]) {
      const col = new THREE.Mesh(track(outGeo, new THREE.BoxGeometry(1.1, 8.2, 1.4)), toranaMat);
      col.position.set(px, 4.1, 19.2);
      gate.add(col);
    }
    const bar1 = new THREE.Mesh(track(outGeo, new THREE.BoxGeometry(8.4, 1.0, 1.6)), toranaMat);
    bar1.position.set(0, 7.8, 19.2);
    const bar2 = new THREE.Mesh(track(outGeo, new THREE.BoxGeometry(6.8, 0.8, 1.4)), stupaWhiteMat);
    bar2.position.set(0, 9.2, 19.2);
    gate.add(bar1, bar2);
    stupa.add(gate);
  }

  const harmika = new THREE.Mesh(track(outGeo, new THREE.BoxGeometry(4.2, 2.4, 4.2)), goldMat);
  harmika.position.y = 22.8;
  const spire = new THREE.Mesh(track(outGeo, new THREE.ConeGeometry(1.8, 7.5, 24)), goldMat);
  spire.position.y = 27.6;
  const ring1 = new THREE.Mesh(track(outGeo, new THREE.TorusGeometry(2.2, 0.35, 14, 28)), goldMat);
  ring1.rotation.x = Math.PI / 2;
  ring1.position.y = 25.0;
  stupa.add(harmika, spire, ring1);
  g.add(stupa);

  const zm = new THREE.Group();
  zm.position.set(-26, -2.5, -94);
  const plinth = new THREE.Mesh(track(outGeo, new THREE.CylinderGeometry(4.8, 5.8, 2.2, 6)), stupaWhiteMat);
  plinth.position.y = 1.1;
  const obelisk = new THREE.Mesh(track(outGeo, new THREE.CylinderGeometry(0.45, 1.85, 16, 4)), stupaWhiteMat);
  obelisk.position.y = 10.2;
  const tip = new THREE.Mesh(track(outGeo, new THREE.ConeGeometry(0.48, 2.4, 4)), goldMat);
  tip.position.y = 19.4;
  zm.add(plinth, obelisk, tip);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const ped = new THREE.Mesh(track(outGeo, new THREE.BoxGeometry(1.2, 2.8, 1.2)), toranaMat);
    ped.position.set(Math.cos(a) * 3.8, 3.0, Math.sin(a) * 3.8);
    zm.add(ped);
  }
  g.add(zm);

  const hillMat = trackMat(
    outMat,
    new THREE.MeshStandardMaterial({
      color: isNight ? 0x1a2030 : isSunset ? 0x6b4b42 : 0x706a5c,
      roughness: 0.96,
    })
  );
  for (const [hx, hh, hr] of [[-52, 16, 26], [48, 18, 28], [72, 14, 24]]) {
    const hill = new THREE.Mesh(track(outGeo, new THREE.ConeGeometry(hr, hh, 14)), hillMat);
    hill.position.set(hx, hh * 0.5 - 5, -124);
    g.add(hill);
  }
  return g;
}

interface LoftSection {
  z: number;
  w: number;
  yb: number;
  yt: number;
  rt: number;
  rb: number;
}

function loftRing(s: LoftSection, n = 6): [number, number][] {
  const pts: [number, number][] = [];
  const hw = s.w / 2;
  const half = (s.yt - s.yb) / 2;
  let rb = Math.min(s.rb, hw, half);
  let rt = Math.min(s.rt, hw, half);
  if (rb + rt > s.yt - s.yb) {
    const k = (s.yt - s.yb) / (rb + rt);
    rb *= k;
    rt *= k;
  }
  const arc = (cx: number, cy: number, r: number, a0: number, a1: number) => {
    for (let i = 0; i <= n; i++) {
      const a = a0 + ((a1 - a0) * i) / n;
      pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
    }
  };
  arc(hw - rb, s.yb + rb, rb, -Math.PI / 2, 0);
  arc(hw - rt, s.yt - rt, rt, 0, Math.PI / 2);
  arc(-hw + rt, s.yt - rt, rt, Math.PI / 2, Math.PI);
  arc(-hw + rb, s.yb + rb, rb, Math.PI, Math.PI * 1.5);
  return pts;
}

/**
 * Smooth sculpted hull lofted through rounded-rectangle cross-sections (front +Z to rear -Z).
 * UVs map the bus livery texture: u along length (mirrored on the left side), v by height.
 */
function loftBody(sections: LoftSection[], outGeo: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const rings = sections.map((s) => loftRing(s));
  const P = rings[0].length;
  const zF = sections[0].z;
  const zR = sections[sections.length - 1].z;
  const L = Math.max(0.01, zF - zR);
  const yb0 = Math.min(...sections.map((s) => s.yb));
  const yt0 = Math.max(...sections.map((s) => s.yt));
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const vOf = (y: number) => THREE.MathUtils.clamp(0.9 * ((y - yb0) / Math.max(0.01, yt0 - yb0)), 0, 0.9);
  for (let si = 0; si < sections.length; si++) {
    const t = (zF - sections[si].z) / L;
    for (const [x, y] of rings[si]) {
      pos.push(x, y, sections[si].z);
      uv.push(x >= 0 ? t : 1 - t, vOf(y));
    }
  }
  for (let si = 0; si < sections.length - 1; si++) {
    for (let i = 0; i < P; i++) {
      const a = si * P + i;
      const b = si * P + ((i + 1) % P);
      const c = (si + 1) * P + i;
      const d = (si + 1) * P + ((i + 1) % P);
      idx.push(a, c, b, b, c, d);
    }
  }
  const addCap = (si: number, front: boolean) => {
    const ring = rings[si];
    const z = sections[si].z;
    const base = pos.length / 3;
    const cy = (sections[si].yb + sections[si].yt) / 2;
    pos.push(0, cy, z);
    uv.push(0.99, vOf(cy));
    for (const [x, y] of ring) {
      pos.push(x, y, z);
      uv.push(0.99, vOf(y));
    }
    for (let i = 0; i < P; i++) {
      const p0 = base + 1 + i;
      const p1 = base + 1 + ((i + 1) % P);
      if (front) idx.push(base, p0, p1);
      else idx.push(base, p1, p0);
    }
  };
  addCap(0, true);
  addCap(sections.length - 1, false);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return track(outGeo, geo);
}

/**
 * Lush smooth organic HD sidewalk tree (zero faceted low-poly triangles).
 */
export function buildHDTree(
  cityId: CityId,
  variant: number,
  textures: TextureBank,
  outGeo: THREE.BufferGeometry[],
  outMat: THREE.Material[]
): THREE.Group {
  const g = new THREE.Group();

  const palette =
    cityId === 'pune'
      ? variant % 2 === 0
        ? 'rain_green'
        : 'gulmohar'
      : cityId === 'nashik'
        ? 'sahyadri'
        : variant % 2 === 0
          ? 'citrus'
          : 'amaltas';

  const barkMat = trackMat(
    outMat,
    applyCurvedWorld(
      new THREE.MeshStandardMaterial({
        map: textures.getBarkTexture(),
        color: 0x6e533e,
        roughness: 0.92,
      })
    )
  );
  const fMaps = textures.getFoliageTexture(palette);
  const leafMat = trackMat(
    outMat,
    applyWind(
      applyCurvedWorld(
        new THREE.MeshStandardMaterial({
          map: fMaps.map,
          bumpMap: fMaps.bumpMap,
          bumpScale: 0.08,
          roughness: 0.8,
          metalness: 0.02,
        })
      ),
      0.09
    )
  );
  const brickMaps = textures.getArchitecturalStoneTexture('red_brick');
  const ringMat = trackMat(
    outMat,
    applyCurvedWorld(
      new THREE.MeshStandardMaterial({
        map: brickMaps.map,
        bumpMap: brickMaps.bumpMap,
        bumpScale: 0.05,
        color: 0x9c6e58,
        roughness: 0.88,
      })
    )
  );
  const soilMat = trackMat(
    outMat,
    applyCurvedWorld(new THREE.MeshStandardMaterial({ color: 0x3b2c20, roughness: 0.96 }))
  );

  // Municipal brick/stone tree planter ring + soil disc
  const ring = new THREE.Mesh(track(outGeo, new THREE.CylinderGeometry(0.68, 0.72, 0.24, 16)), ringMat);
  ring.position.y = 0.12;
  ring.receiveShadow = true;
  const soil = new THREE.Mesh(track(outGeo, new THREE.CylinderGeometry(0.58, 0.58, 0.26, 14)), soilMat);
  soil.position.y = 0.12;
  g.add(ring, soil);

  // Gently curving main trunk
  const bendX = (variant % 2 === 0 ? 1 : -1) * 0.22;
  const trunkCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.1, 0),
    new THREE.Vector3(bendX * 0.4, 1.3, 0.08),
    new THREE.Vector3(bendX, 2.55, -0.05),
    new THREE.Vector3(bendX * 0.65, 3.55, 0),
  ]);
  const trunk = new THREE.Mesh(track(outGeo, new THREE.TubeGeometry(trunkCurve, 10, 0.2, 10, false)), barkMat);
  trunk.castShadow = true;
  trunk.receiveShadow = true;
  g.add(trunk);

  // 3-4 spreading upper branches
  const branchTips: THREE.Vector3[] = [];
  const branchCount = 4;
  for (let b = 0; b < branchCount; b++) {
    const ang = (b / branchCount) * Math.PI * 2 + variant * 0.7;
    const tip = new THREE.Vector3(
      bendX * 0.7 + Math.cos(ang) * 1.15,
      4.1 + (b % 2) * 0.45,
      Math.sin(ang) * 1.15
    );
    branchTips.push(tip);
    const bCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(bendX * 0.85, 2.65 + (b % 2) * 0.25, 0),
      new THREE.Vector3(bendX * 0.75 + Math.cos(ang) * 0.6, 3.45, Math.sin(ang) * 0.6),
      tip,
    ]);
    const bMesh = new THREE.Mesh(track(outGeo, new THREE.TubeGeometry(bCurve, 6, 0.095, 7, false)), barkMat);
    bMesh.castShadow = true;
    g.add(bMesh);
  }

  // 15 overlapping smooth organic foliage clusters forming an asymmetric multi-tier crown
  const clusterGeo = track(outGeo, new THREE.SphereGeometry(1, 14, 10));
  const crownScale = cityId === 'pune' ? 1.12 : cityId === 'nagpur' ? 0.96 : 1.02;
  const clusterSpecs: [number, number, number, number, number][] = [
    [0, 4.75, 0, 1.35, 0.86],
    [0.95, 4.45, 0.4, 1.05, 0.76],
    [-0.95, 4.5, -0.35, 1.08, 0.74],
    [0.25, 4.35, -0.95, 1.02, 0.78],
    [-0.25, 4.42, 0.92, 0.98, 0.76],
    [1.35, 4.0, -0.55, 0.85, 0.7],
    [-1.32, 4.05, 0.55, 0.86, 0.68],
    [0.65, 5.25, -0.35, 0.92, 0.72],
    [-0.6, 5.3, 0.35, 0.88, 0.7],
    [0, 5.55, 0, 0.78, 0.66],
    [0.72, 3.9, 0.82, 0.76, 0.65],
    [-0.78, 3.92, -0.78, 0.78, 0.65],
    [1.1, 4.55, 0.75, 0.72, 0.68],
    [-1.08, 4.6, -0.72, 0.74, 0.68],
    [0.15, 4.85, 0.95, 0.68, 0.66],
  ];
  for (let i = 0; i < clusterSpecs.length; i++) {
    const [cx, cy, cz, r, sy] = clusterSpecs[i];
    const puff = new THREE.Mesh(clusterGeo, leafMat);
    puff.position.set(bendX * 0.65 + cx * crownScale, cy, cz * crownScale);
    puff.scale.set(r * crownScale, r * sy * crownScale, r * crownScale);
    puff.rotation.set(i * 0.5, i * 1.1 + variant, i * 0.3);
    puff.castShadow = true;
    puff.receiveShadow = true;
    g.add(puff);
  }

  // Nagpur Santra citrus fruits hanging visibly around outer canopy!
  if (cityId === 'nagpur' && palette === 'citrus') {
    const orangeMat = trackMat(
      outMat,
      applyCurvedWorld(
        new THREE.MeshStandardMaterial({
          color: 0xff7b00,
          emissive: 0xd95f00,
          emissiveIntensity: 0.14,
          roughness: 0.36,
        })
      )
    );
    const fruitGeo = track(outGeo, new THREE.SphereGeometry(0.115, 10, 8));
    for (let f = 0; f < 14; f++) {
      const ang = (f / 14) * Math.PI * 2 + variant * 0.4;
      const rad = 1.15 + (f % 3) * 0.25;
      const fy = 3.65 + (f % 4) * 0.36;
      const fruit = new THREE.Mesh(fruitGeo, orangeMat);
      fruit.position.set(bendX * 0.65 + Math.cos(ang) * rad, fy, Math.sin(ang) * rad);
      g.add(fruit);
    }
  }

  // Soft blurred contact shadow beneath tree canopy
  const shadow = new THREE.Mesh(
    track(outGeo, new THREE.PlaneGeometry(3.8, 3.8)),
    trackMat(
      outMat,
      new THREE.MeshBasicMaterial({
        map: textures.getShadowDiscTexture(),
        transparent: true,
        depthWrite: false,
        opacity: 0.36,
      })
    )
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.02;
  g.add(shadow);

  // Per-tree size / height / facing variety so no two trees in a row match
  const vs = 0.86 + ((variant * 7) % 9) * 0.036;
  g.scale.set(vs, vs * (0.94 + ((variant * 5) % 4) * 0.045), vs * (0.95 + ((variant * 3) % 3) * 0.05));
  g.rotation.y = variant * 1.3;

  return g;
}

/**
 * Coastal bougainvillea planter box for Mumbai sidewalks.
 */
export function buildBougainvilleaPlanter(
  side: -1 | 1,
  outGeo: THREE.BufferGeometry[],
  outMat: THREE.Material[]
): THREE.Group {
  const g = new THREE.Group();
  const boxMat = trackMat(
    outMat,
    applyCurvedWorld(new THREE.MeshStandardMaterial({ color: 0xd9cfc0, roughness: 0.85 }))
  );
  const leafMat = trackMat(
    outMat,
    applyCurvedWorld(new THREE.MeshStandardMaterial({ color: 0x2f6830, roughness: 0.84 }))
  );
  const bloomMat = trackMat(
    outMat,
    applyCurvedWorld(new THREE.MeshStandardMaterial({ color: 0xd92678, roughness: 0.58 }))
  );
  const box = new THREE.Mesh(track(outGeo, new THREE.BoxGeometry(0.95, 0.52, 2.1)), boxMat);
  box.position.y = 0.26;
  box.castShadow = true;
  g.add(box);

  const puffGeo = track(outGeo, new THREE.SphereGeometry(0.32, 10, 8));
  for (let i = -2; i <= 2; i++) {
    const leaf = new THREE.Mesh(puffGeo, leafMat);
    leaf.position.set(0, 0.68 + (Math.abs(i) % 2) * 0.1, i * 0.36);
    leaf.scale.set(1.1, 0.8, 1.0);
    g.add(leaf);
    if (i % 2 === 0) {
      const bloom = new THREE.Mesh(puffGeo, bloomMat);
      bloom.position.set(-side * 0.12, 0.92, i * 0.36 + 0.1);
      bloom.scale.set(0.65, 0.55, 0.65);
      g.add(bloom);
    }
  }
  return g;
}

/**
 * Subtle catenary overhead utility wires strung between streetlights over each sidewalk.
 */
export function buildOverheadWires(
  side: -1 | 1,
  segLen: number,
  outGeo: THREE.BufferGeometry[],
  outMat: THREE.Material[]
): THREE.Group {
  const g = new THREE.Group();
  const wireMat = trackMat(
    outMat,
    applyCurvedWorld(
      new THREE.MeshBasicMaterial({ color: 0x1c1e22, transparent: true, opacity: 0.72 })
    )
  );
  const xBase = side * (ROAD_WIDTH * 0.5 + 1.05);
  for (const [dx, sag] of [[0, 0.55], [side * 0.35, 0.78]]) {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(xBase + dx, 5.45, -segLen * 0.5),
      new THREE.Vector3(xBase + dx, 5.45 - sag, 0),
      new THREE.Vector3(xBase + dx, 5.45, segLen * 0.5),
    ]);
    const wire = new THREE.Mesh(track(outGeo, new THREE.TubeGeometry(curve, 10, 0.025, 5, false)), wireMat);
    g.add(wire);
  }
  return g;
}

/**
 * Realistic 3D Indian street-facing building with 4 distinct architectural silhouettes:
 * 0 = Art Deco stepped crown, 1 = Heritage Mangalore-tile sloped roof,
 * 2 = Modern curtain-wall fin tower, 3 = Commercial complex with vertical blade sign.
 */
export function buildIndianBuilding(
  cityId: CityId,
  variant: number,
  side: -1 | 1,
  height: number,
  preset: LightingPreset,
  textures: TextureBank,
  outGeo: THREE.BufferGeometry[],
  outMat: THREE.Material[]
): THREE.Group {
  const g = new THREE.Group();
  const arch = variant % 4;
  const accentOn = (arch === 0 || arch === 2) && ((variant >> 2) & 1) === 1;
  const width = 8.6 + (variant % 3) * 0.45;
  const depth = 8.4;
  const setback = (variant % 3) * 0.32;

  const bMaps = textures.getIndianBuildingMaps(cityId, variant, preset.windowsLit);
  const facadeMat = trackMat(
    outMat,
    applyCurvedWorld(
      new THREE.MeshStandardMaterial({
        map: bMaps.map,
        bumpMap: bMaps.bumpMap,
        bumpScale: 0.055,
        emissive: preset.windowsLit ? 0xffffff : 0x000000,
        emissiveMap: preset.windowsLit ? bMaps.emissiveMap : undefined,
        emissiveIntensity: preset.id === 'night' ? 1.05 : preset.id === 'sunset' ? 0.55 : 0,
        roughness: 0.82,
        metalness: arch === 2 ? 0.32 : 0.08,
      })
    )
  );
  const body = new THREE.Mesh(track(outGeo, new THREE.BoxGeometry(width, height, depth)), facadeMat);
  body.position.set(0, height * 0.5, -setback);
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);

  const frontZ = depth * 0.5 - setback;
  const trimCol = cityId === 'mumbai' ? 0xc2b6a3 : cityId === 'pune' ? 0x6b6762 : cityId === 'nashik' ? 0xb58660 : 0xa87654;
  const concreteMat = trackMat(
    outMat,
    applyCurvedWorld(new THREE.MeshStandardMaterial({ color: trimCol, roughness: 0.86 }))
  );
  const ironMat = trackMat(
    outMat,
    applyCurvedWorld(new THREE.MeshStandardMaterial({ color: 0x22262c, roughness: 0.45, metalness: 0.72 }))
  );

  // Archetype-specific roofline silhouettes
  if (arch === 0) {
    // 0: Art Deco stepped crown + vertical fins + rooftop mumty stairwell
    const crown1 = new THREE.Mesh(track(outGeo, new THREE.BoxGeometry(width + 0.25, 0.9, depth + 0.15)), concreteMat);
    crown1.position.set(0, height + 0.45, -setback);
    const crown2 = new THREE.Mesh(track(outGeo, new THREE.BoxGeometry(width * 0.54, 1.35, 2.2)), concreteMat);
    crown2.position.set(0, height + 1.5, frontZ - 1.1);
    const crown3 = new THREE.Mesh(track(outGeo, new THREE.BoxGeometry(width * 0.26, 1.0, 2.0)), concreteMat);
    crown3.position.set(0, height + 2.65, frontZ - 1.0);
    g.add(crown1);
    if (!accentOn) g.add(crown2, crown3);
    for (const fx of [-width * 0.34, 0, width * 0.34]) {
      const fin = new THREE.Mesh(track(outGeo, new THREE.BoxGeometry(0.28, height - 3.6, 0.48)), concreteMat);
      fin.position.set(fx, 3.6 + (height - 3.6) * 0.5, frontZ + 0.18);
      g.add(fin);
    }
  } else if (arch === 1) {
    // 1: Heritage Mangalore-tile sloped terracotta pitched roof
    const tileMaps = textures.getArchitecturalStoneTexture('red_brick');
    const roofMat = trackMat(
      outMat,
      applyCurvedWorld(
        new THREE.MeshStandardMaterial({
          map: tileMaps.map,
          bumpMap: tileMaps.bumpMap,
          bumpScale: 0.09,
          color: cityId === 'mumbai' ? 0xb55a3e : 0xa64632,
          roughness: 0.84,
        })
      )
    );
    const roofGeo = track(outGeo, new THREE.ConeGeometry(Math.max(width, depth) * 0.72, 2.8, 4));
    const roof = new THREE.Mesh(roofGeo, roofMat);
    roof.rotation.y = Math.PI / 4;
    roof.scale.set(width / Math.max(width, depth), 1, depth / Math.max(width, depth));
    roof.position.set(0, height + 1.35, -setback);
    roof.castShadow = true;
    const eave = new THREE.Mesh(track(outGeo, new THREE.BoxGeometry(width + 0.9, 0.26, depth + 0.9)), concreteMat);
    eave.position.set(0, height + 0.1, -setback);
    g.add(eave, roof);
  } else if (arch === 2) {
    // 2: Modern curtain-wall tower with vertical aluminum mullions & lit top accent strip
    const alumMat = trackMat(
      outMat,
      applyCurvedWorld(new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.3, metalness: 0.82 }))
    );
    const canopyFin = new THREE.Mesh(track(outGeo, new THREE.BoxGeometry(width + 0.5, 0.4, 1.4)), alumMat);
    canopyFin.position.set(0, height + 0.18, frontZ + 0.3);
    g.add(canopyFin);
    for (let m = -2; m <= 2; m++) {
      const mullion = new THREE.Mesh(track(outGeo, new THREE.BoxGeometry(0.14, height - 3.6, 0.24)), alumMat);
      mullion.position.set(m * (width * 0.19), 3.6 + (height - 3.6) * 0.5, frontZ + 0.1);
      g.add(mullion);
    }
    if (preset.streetlightsOn) {
      const stripMat = trackMat(
        outMat,
        applyCurvedWorld(new THREE.MeshBasicMaterial({ color: cityId === 'mumbai' ? 0x38bdf8 : 0xfbbf24 }))
      );
      const strip = new THREE.Mesh(track(outGeo, new THREE.BoxGeometry(width + 0.4, 0.18, 0.16)), stripMat);
      strip.position.set(0, height + 0.05, frontZ + 0.98);
      g.add(strip);
    }
  } else {
    // 3: Commercial complex with stepped terrace + protruding vertical illuminated blade sign
    const terrace = new THREE.Mesh(track(outGeo, new THREE.BoxGeometry(width * 0.72, 2.2, depth * 0.65)), concreteMat);
    terrace.position.set(-0.6, height + 1.1, -setback - 0.8);
    g.add(terrace);
    const blades: Record<CityId, [string, string, string]> = {
      mumbai: ['CHAI', '#0f4c81', '#fde047'],
      pune: ['CAFE', '#991b1b', '#fef08a'],
      nashik: ['MART', '#c2410c', '#fef9c3'],
      nagpur: ['SANTRA', '#ea580c', '#fff7ed'],
    };
    const [bLabel, bBg, bFg] = blades[cityId];
    const bTex = textures.getVerticalBladeSignTexture(bLabel, bBg, bFg);
    const bMat = trackMat(
      outMat,
      applyCurvedWorld(
        new THREE.MeshStandardMaterial({
          map: bTex,
          emissive: preset.windowsLit ? 0xffffff : 0x000000,
          emissiveMap: preset.windowsLit ? bTex : undefined,
          emissiveIntensity: preset.id === 'night' ? 0.9 : 0.3,
          roughness: 0.35,
        })
      )
    );
    const blade = new THREE.Mesh(track(outGeo, new THREE.BoxGeometry(0.18, 2.8, 0.92)), bMat);
    blade.position.set(side === -1 ? -width * 0.36 : width * 0.36, 5.9, frontZ + 0.55);
    g.add(blade);
  }

  // City-specific rooftop / facade accents: Mumbai hoarding, Pune chhatri domes, Nashik shrine, Nagpur jharokha
  if (accentOn) {
    const sandMaps = textures.getArchitecturalStoneTexture('sandstone');
    const stoneAccent = trackMat(
      outMat,
      applyCurvedWorld(
        new THREE.MeshStandardMaterial({
          map: sandMaps.map,
          bumpMap: sandMaps.bumpMap,
          bumpScale: 0.06,
          color: cityId === 'pune' ? 0xd9c9b0 : 0xe2bf94,
          roughness: 0.84,
        })
      )
    );
    const goldAccent = trackMat(
      outMat,
      applyCurvedWorld(
        new THREE.MeshStandardMaterial({ color: 0xfbbf24, emissive: 0xb45309, emissiveIntensity: 0.3, metalness: 0.88, roughness: 0.2 })
      )
    );
    const roofY = height + (arch === 0 ? 0.9 : 0.4);

    if (cityId === 'mumbai') {
      const adTex = textures.getShopSignTexture(cityId, variant + 3);
      const adMat = trackMat(
        outMat,
        applyCurvedWorld(
          new THREE.MeshStandardMaterial({
            map: adTex,
            emissive: 0xffffff,
            emissiveMap: adTex,
            emissiveIntensity: preset.id === 'night' ? 0.85 : 0.3,
            roughness: 0.9,
            metalness: 0,
          })
        )
      );
      const board = new THREE.Mesh(track(outGeo, new THREE.BoxGeometry(7.0, 2.5, 0.2)), adMat);
      board.position.set(0, roofY + 2.5, frontZ - 1.2);
      board.rotation.x = -0.1;
      g.add(board);
      for (const px of [-2.8, 2.8]) {
        const post = new THREE.Mesh(track(outGeo, new THREE.BoxGeometry(0.16, 2.6, 0.16)), ironMat);
        post.position.set(px, roofY + 1.3, frontZ - 1.25);
        g.add(post);
      }
    } else if (cityId === 'pune') {
      for (const sx of [-1, 1]) {
        const chh = new THREE.Group();
        chh.position.set(sx * width * 0.36, roofY, frontZ - 1.1);
        for (const [px, pz] of [[-0.42, -0.42], [0.42, -0.42], [-0.42, 0.42], [0.42, 0.42]]) {
          const pil = new THREE.Mesh(track(outGeo, new THREE.CylinderGeometry(0.07, 0.08, 1.3, 10)), stoneAccent);
          pil.position.set(px, 0.65, pz);
          chh.add(pil);
        }
        const slab = new THREE.Mesh(track(outGeo, new THREE.BoxGeometry(1.1, 0.1, 1.1)), stoneAccent);
        slab.position.y = 1.35;
        const dome = new THREE.Mesh(
          track(outGeo, new THREE.SphereGeometry(0.62, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.5)),
          stoneAccent
        );
        dome.position.y = 1.4;
        const kalash = new THREE.Mesh(track(outGeo, new THREE.ConeGeometry(0.07, 0.34, 10)), goldAccent);
        kalash.position.y = 2.2;
        chh.add(slab, dome, kalash);
        g.add(chh);
      }
    } else if (cityId === 'nashik') {
      const shrine = new THREE.Group();
      shrine.position.set((variant % 2 === 0 ? 1 : -1) * width * 0.22, roofY, frontZ - 2.6);
      const base = new THREE.Mesh(track(outGeo, new THREE.BoxGeometry(1.7, 1.0, 1.7)), stoneAccent);
      base.position.y = 0.5;
      shrine.add(base);
      for (let t = 0; t < 3; t++) {
        const w = 1.4 - t * 0.38;
        const tier = new THREE.Mesh(track(outGeo, new THREE.BoxGeometry(w, 0.55, w)), stoneAccent);
        tier.position.y = 1.28 + t * 0.5;
        shrine.add(tier);
      }
      const kal = new THREE.Mesh(track(outGeo, new THREE.ConeGeometry(0.15, 0.6, 12)), goldAccent);
      kal.position.y = 3.05;
      const flagMat = trackMat(outMat, new THREE.MeshBasicMaterial({ color: 0xff6b00, side: THREE.DoubleSide }));
      const flag = new THREE.Mesh(track(outGeo, new THREE.PlaneGeometry(0.75, 0.42)), flagMat);
      flag.position.set(0.4, 3.3, 0);
      shrine.add(kal, flag);
      g.add(shrine);
    } else {
      // Nagpur: protruding jharokha oriel window bays with small domed roofs
      for (const sx of [-1, 1]) {
        const bay = new THREE.Mesh(makeRoundedBoxGeo(1.5, 1.7, 0.9, 0.12, outGeo), stoneAccent);
        bay.position.set(sx * width * 0.27, height * 0.62, frontZ + 1.05);
        bay.castShadow = true;
        const cap = new THREE.Mesh(
          track(outGeo, new THREE.SphereGeometry(0.85, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.5)),
          stoneAccent
        );
        cap.scale.set(1, 0.55, 0.62);
        cap.position.set(sx * width * 0.27, height * 0.62 + 0.92, frontZ + 1.05);
        g.add(bay, cap);
      }
    }
  }

  const acMat = trackMat(
    outMat,
    applyCurvedWorld(new THREE.MeshStandardMaterial({ color: 0xe5e7eb, roughness: 0.52, metalness: 0.28 }))
  );
  const floors = Math.max(2, Math.min(3, Math.floor((height - 3.5) / 3.4)));
  for (let f = 0; f < floors; f++) {
    const by = 4.2 + f * ((height - 5.2) / Math.max(1, floors));
    const slab = new THREE.Mesh(track(outGeo, new THREE.BoxGeometry(width - 0.9, 0.22, 0.9)), concreteMat);
    slab.position.set(0, by, frontZ + 0.42);
    slab.castShadow = true;
    const rail = new THREE.Mesh(track(outGeo, new THREE.BoxGeometry(width - 0.9, 0.12, 0.1)), ironMat);
    rail.position.set(0, by + 0.88, frontZ + 0.82);
    const railMid = new THREE.Mesh(track(outGeo, new THREE.BoxGeometry(width - 0.9, 0.08, 0.06)), ironMat);
    railMid.position.set(0, by + 0.46, frontZ + 0.82);
    g.add(slab, rail, railMid);

    if (f < 2) {
      const ac = new THREE.Mesh(track(outGeo, new THREE.BoxGeometry(0.85, 0.6, 0.38)), acMat);
      ac.position.set((f === 0 ? -1 : 1) * (width * 0.3), by + 0.45, frontZ + 0.25);
      g.add(ac);
    }
  }

  const awningCol = ['#b91c1c', '#0f4c81', '#047857', '#c2410c'][variant % 4];
  const awningMat = trackMat(
    outMat,
    applyCurvedWorld(new THREE.MeshStandardMaterial({ color: awningCol, roughness: 0.68 }))
  );
  const awning = new THREE.Mesh(track(outGeo, new THREE.BoxGeometry(width - 0.4, 0.18, 1.35)), awningMat);
  awning.position.set(0, 3.05, frontZ + 0.62);
  awning.rotation.x = 0.2;
  awning.castShadow = true;
  g.add(awning);

  const signTex = textures.getShopSignTexture(cityId, variant);
  const signMat = trackMat(
    outMat,
    applyCurvedWorld(
      new THREE.MeshStandardMaterial({
        map: signTex,
        emissive: preset.windowsLit ? 0xffffff : 0x000000,
        emissiveMap: preset.windowsLit ? signTex : undefined,
        emissiveIntensity: preset.id === 'night' ? 0.75 : preset.id === 'sunset' ? 0.35 : 0,
        roughness: 0.38,
      })
    )
  );
  const sign = new THREE.Mesh(track(outGeo, new THREE.BoxGeometry(Math.min(6.8, width - 1.2), 1.15, 0.24)), signMat);
  sign.position.set(0, 3.68, frontZ + 0.26);
  g.add(sign);

  if (arch !== 1) {
    const tankMat = trackMat(
      outMat,
      applyCurvedWorld(new THREE.MeshStandardMaterial({ color: 0x181a1d, roughness: 0.58 }))
    );
    const tank = new THREE.Mesh(track(outGeo, new THREE.CylinderGeometry(0.75, 0.75, 1.35, 18)), tankMat);
    tank.position.set((variant % 2 === 0 ? -1 : 1) * 2.2, height + 0.72, 1.0 - setback);
    g.add(tank);
  }

  g.rotation.y = side === -1 ? Math.PI / 2 : -Math.PI / 2;
  return g;
}

export function buildHighwayGantry(
  cityId: CityId,
  preset: LightingPreset,
  textures: TextureBank,
  outGeo: THREE.BufferGeometry[],
  outMat: THREE.Material[]
): THREE.Group {
  const g = new THREE.Group();
  const steelMat = trackMat(
    outMat,
    applyCurvedWorld(
      new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.34, metalness: 0.82 })
    )
  );
  const colX = ROAD_WIDTH * 0.5 + 2.35;
  for (const side of [-1, 1]) {
    const col = new THREE.Mesh(track(outGeo, new THREE.CylinderGeometry(0.2, 0.24, 8.6, 14)), steelMat);
    col.position.set(side * colX, 4.3, 0);
    col.castShadow = true;
    g.add(col);
  }
  const beam = new THREE.Mesh(track(outGeo, new THREE.BoxGeometry(colX * 2 + 0.6, 0.36, 0.36)), steelMat);
  beam.position.set(0, 8.1, 0);
  const beamTop = new THREE.Mesh(track(outGeo, new THREE.BoxGeometry(colX * 2 + 0.6, 0.2, 0.2)), steelMat);
  beamTop.position.set(0, 9.0, 0);
  g.add(beam, beamTop);

  const gTex = textures.getHighwayGantryTexture(cityId);
  const signMat = trackMat(
    outMat,
    applyCurvedWorld(
      new THREE.MeshStandardMaterial({
        map: gTex,
        emissive: preset.streetlightsOn ? 0xffffff : 0x000000,
        emissiveMap: preset.streetlightsOn ? gTex : undefined,
        emissiveIntensity: preset.id === 'night' ? 0.55 : preset.id === 'sunset' ? 0.28 : 0,
        roughness: 0.32,
        metalness: 0.14,
      })
    )
  );
  const board = new THREE.Mesh(track(outGeo, new THREE.BoxGeometry(9.6, 2.0, 0.24)), signMat);
  board.position.set(0, 8.2, 0.16);
  g.add(board);
  return g;
}

export function buildCitySidewalkFeature(
  cityId: CityId,
  segIndex: number,
  side: -1 | 1,
  preset: LightingPreset,
  _textures: TextureBank,
  outGeo: THREE.BufferGeometry[],
  outMat: THREE.Material[]
): THREE.Group {
  const g = new THREE.Group();
  const baseX = side * (ROAD_WIDTH * 0.5 + 2.95);
  const steelMat = trackMat(
    outMat,
    applyCurvedWorld(new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.38, metalness: 0.74 }))
  );

  if (cityId === 'mumbai' || cityId === 'pune') {
    const brandCol = cityId === 'mumbai' ? 0xc81e1e : 0x15803d;
    const brandMat = trackMat(
      outMat,
      applyCurvedWorld(new THREE.MeshStandardMaterial({ color: brandCol, roughness: 0.46 }))
    );
    const roof = new THREE.Mesh(track(outGeo, new THREE.BoxGeometry(2.2, 0.18, 4.4)), brandMat);
    roof.position.set(baseX, 2.85, 0);
    roof.castShadow = true;
    const backPanel = new THREE.Mesh(track(outGeo, new THREE.BoxGeometry(0.16, 2.4, 4.2)), brandMat);
    backPanel.position.set(baseX + side * 0.95, 1.45, 0);
    const bench = new THREE.Mesh(track(outGeo, new THREE.BoxGeometry(0.65, 0.14, 3.0)), steelMat);
    bench.position.set(baseX + side * 0.5, 0.65, 0);
    g.add(roof, backPanel, bench);
    for (const pz of [-1.85, 1.85]) {
      const post = new THREE.Mesh(track(outGeo, new THREE.CylinderGeometry(0.08, 0.08, 2.8, 12)), steelMat);
      post.position.set(baseX + side * 0.85, 1.4, pz);
      g.add(post);
    }
    if (cityId === 'mumbai' && side === 1 && segIndex % 2 === 1) {
      const paraMat = trackMat(
        outMat,
        applyCurvedWorld(new THREE.MeshStandardMaterial({ color: 0xe6dcc8, roughness: 0.84 }))
      );
      const para = new THREE.Mesh(track(outGeo, new THREE.BoxGeometry(0.55, 0.95, 9.0)), paraMat);
      para.position.set(ROAD_WIDTH * 0.5 + 4.35, 0.6, 0);
      g.add(para);
    }
    return g;
  }

  if (cityId === 'nashik') {
    if (segIndex % 2 === 0) {
      const stoneMat = trackMat(
        outMat,
        applyCurvedWorld(new THREE.MeshStandardMaterial({ color: 0xc28858, roughness: 0.86 }))
      );
      const flameMat = trackMat(
        outMat,
        new THREE.MeshBasicMaterial({ color: preset.streetlightsOn ? 0xffcf56 : 0xf59e0b })
      );
      const pillar = new THREE.Mesh(track(outGeo, new THREE.CylinderGeometry(0.32, 0.72, 4.4, 14)), stoneMat);
      pillar.position.set(baseX, 2.2, 0);
      pillar.castShadow = true;
      g.add(pillar);
      for (let t = 0; t < 4; t++) {
        const ty = 1.1 + t * 0.88;
        const tr = 0.76 - t * 0.1;
        const ring = new THREE.Mesh(track(outGeo, new THREE.CylinderGeometry(tr, tr * 0.9, 0.12, 14)), stoneMat);
        ring.position.set(baseX, ty, 0);
        g.add(ring);
        if (preset.streetlightsOn) {
          for (let a = 0; a < 4; a++) {
            const ang = (a / 4) * Math.PI * 2 + t * 0.5;
            const diya = new THREE.Mesh(track(outGeo, new THREE.SphereGeometry(0.08, 8, 8)), flameMat);
            diya.position.set(baseX + Math.cos(ang) * tr, ty + 0.12, Math.sin(ang) * tr);
            g.add(diya);
          }
        }
      }
    } else {
      const woodMat = trackMat(
        outMat,
        applyCurvedWorld(new THREE.MeshStandardMaterial({ color: 0x6b4423, roughness: 0.84 }))
      );
      const vineMat = trackMat(
        outMat,
        applyCurvedWorld(new THREE.MeshStandardMaterial({ color: 0x3f6212, roughness: 0.88 }))
      );
      const top = new THREE.Mesh(track(outGeo, new THREE.BoxGeometry(2.1, 0.25, 3.8)), vineMat);
      top.position.set(baseX, 2.85, 0);
      g.add(top);
      for (const px of [-0.85, 0.85]) {
        for (const pz of [-1.6, 1.6]) {
          const post = new THREE.Mesh(track(outGeo, new THREE.BoxGeometry(0.16, 2.8, 0.16)), woodMat);
          post.position.set(baseX + px, 1.4, pz);
          g.add(post);
        }
      }
    }
    return g;
  }

  const woodMat = trackMat(
    outMat,
    applyCurvedWorld(new THREE.MeshStandardMaterial({ color: 0x784c28, roughness: 0.86 }))
  );
  const awningMat = trackMat(
    outMat,
    applyCurvedWorld(new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.62 }))
  );
  const orangeMat = trackMat(
    outMat,
    applyCurvedWorld(new THREE.MeshStandardMaterial({ color: 0xff7b00, roughness: 0.36 }))
  );
  const table = new THREE.Mesh(track(outGeo, new THREE.BoxGeometry(1.65, 0.82, 3.2)), woodMat);
  table.position.set(baseX, 0.41, 0);
  table.castShadow = true;
  const canopy = new THREE.Mesh(track(outGeo, new THREE.BoxGeometry(2.1, 0.16, 3.6)), awningMat);
  canopy.position.set(baseX, 2.55, 0);
  canopy.rotation.z = side === -1 ? -0.18 : 0.18;
  canopy.castShadow = true;
  g.add(table, canopy);
  for (const pz of [-1.45, 1.45]) {
    const post = new THREE.Mesh(track(outGeo, new THREE.CylinderGeometry(0.06, 0.06, 2.5, 10)), woodMat);
    post.position.set(baseX + side * 0.72, 1.25, pz);
    g.add(post);
  }
  const crateGeo = track(outGeo, new THREE.BoxGeometry(0.75, 0.28, 0.82));
  const orangeGeo = track(outGeo, new THREE.SphereGeometry(0.14, 12, 10));
  for (let c = -1; c <= 1; c++) {
    const crate = new THREE.Mesh(crateGeo, woodMat);
    crate.position.set(baseX, 0.96, c * 0.95);
    g.add(crate);
    for (let ox = -1; ox <= 1; ox++) {
      for (let oz = -1; oz <= 1; oz++) {
        const fruit = new THREE.Mesh(orangeGeo, orangeMat);
        fruit.position.set(baseX + ox * 0.2, 1.15 + (ox === 0 && oz === 0 ? 0.12 : 0), c * 0.95 + oz * 0.22);
        g.add(fruit);
      }
    }
  }
  return g;
}

/**
 * Sculpted beveled clearcoat PBR Indian vehicles with alloy rims, side mirrors,
 * license plates, radiator grilles, and soft contact drop shadows.
 */
export function buildIndianVehicle(
  style: 'auto' | 'kaali_peeli' | 'indian_bus',
  cityId: CityId,
  isOncoming: boolean,
  targetW: number,
  targetH: number,
  targetLen: number,
  headlightsOn: boolean,
  textures: TextureBank,
  outGeo: THREE.BufferGeometry[],
  outMat: THREE.Material[]
): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Group();

  const rubberMat = trackMat(
    outMat,
    applyCurvedWorld(new THREE.MeshStandardMaterial({ color: 0x17181c, roughness: 0.92 }))
  );
  const chromeMat = trackMat(
    outMat,
    applyCurvedWorld(new THREE.MeshStandardMaterial({ color: 0xe4e4e7, roughness: 0.2, metalness: 0.92, envMapIntensity: 1.5 }))
  );
  const glassMat = trackMat(
    outMat,
    applyCurvedWorld(
      new THREE.MeshPhysicalMaterial({
        color: 0x162231,
        roughness: 0.06,
        metalness: 0.35,
        clearcoat: 1.0,
        clearcoatRoughness: 0.05,
        envMapIntensity: 1.9,
      })
    )
  );
  const blackBodyMat = trackMat(
    outMat,
    applyCurvedWorld(
      new THREE.MeshPhysicalMaterial({
        map: textures.getPaintedMetalTexture('#1a1b20', '#31343d', '#0d0e11'),
        roughness: 0.3,
        metalness: 0.24,
        clearcoat: 0.88,
        clearcoatRoughness: 0.14,
        envMapIntensity: 1.45,
      })
    )
  );
  const yellowMat = trackMat(
    outMat,
    applyCurvedWorld(
      new THREE.MeshPhysicalMaterial({
        map: textures.getPaintedMetalTexture('#facc15', '#fef08a', '#ca8a04'),
        roughness: 0.3,
        metalness: 0.18,
        clearcoat: 0.82,
        clearcoatRoughness: 0.16,
        envMapIntensity: 1.35,
      })
    )
  );
  const greenMat = trackMat(
    outMat,
    applyCurvedWorld(
      new THREE.MeshPhysicalMaterial({
        map: textures.getPaintedMetalTexture('#15803d', '#22c55e', '#14532d'),
        roughness: 0.32,
        metalness: 0.2,
        clearcoat: 0.84,
        clearcoatRoughness: 0.16,
        envMapIntensity: 1.35,
      })
    )
  );
  const creamMat = trackMat(
    outMat,
    applyCurvedWorld(
      new THREE.MeshPhysicalMaterial({
        map: textures.getPaintedMetalTexture('#f5efe2', '#ffffff', '#d6cbb8'),
        roughness: 0.34,
        metalness: 0.1,
        clearcoat: 0.65,
        clearcoatRoughness: 0.2,
        envMapIntensity: 1.2,
      })
    )
  );
  const plateMat = trackMat(
    outMat,
    applyCurvedWorld(
      new THREE.MeshStandardMaterial({ map: textures.getLicensePlateTexture(cityId, true), roughness: 0.4 })
    )
  );

  const addWheel = (x: number, y: number, z: number, r: number, w: number) => {
    const tire = new THREE.Mesh(track(outGeo, new THREE.CylinderGeometry(r, r, w, 20)), rubberMat);
    tire.rotation.z = Math.PI / 2;
    tire.position.set(x, y, z);
    tire.castShadow = true;
    const rim = new THREE.Mesh(track(outGeo, new THREE.CylinderGeometry(r * 0.56, r * 0.56, w + 0.025, 16)), chromeMat);
    rim.rotation.z = Math.PI / 2;
    rim.position.set(x, y, z);
    body.add(tire, rim);
  };

  if (style === 'auto') {
    // === SCULPTED OPEN-CABIN INDIAN BAJAJ AUTO-RICKSHAW ===
    const w = Math.min(targetW, 1.56);
    const h = Math.min(targetH, 1.72);
    const l = Math.min(targetLen, 3.0);
    const isClassicYellow = cityId === 'mumbai' || cityId === 'pune';
    const lowerMat = isClassicYellow ? blackBodyMat : greenMat;
    const seatMat = trackMat(
      outMat,
      applyCurvedWorld(new THREE.MeshStandardMaterial({ color: 0x5c2020, roughness: 0.72 }))
    );
    const tailRedMat = trackMat(outMat, new THREE.MeshBasicMaterial({ color: 0xef4444 }));
    const turnAmbMat = trackMat(outMat, new THREE.MeshBasicMaterial({ color: 0xf59e0b }));

    // Lower steel tub + recessed interior floor pan
    const floorPan = new THREE.Mesh(makeRoundedBoxGeo(w * 0.92, 0.14, l * 0.86, 0.12, outGeo), blackBodyMat);
    floorPan.position.set(0, 0.3, -l * 0.04);
    const rearEngineBox = new THREE.Mesh(
      loftBody(
        [
          { z: -l * 0.06, w: w * 0.94, yb: 0.3, yt: 0.64, rt: 0.1, rb: 0.05 },
          { z: -l * 0.3, w: w * 0.96, yb: 0.28, yt: 0.72, rt: 0.13, rb: 0.05 },
          { z: -l * 0.5, w: w * 0.86, yb: 0.3, yt: 0.8, rt: 0.13, rb: 0.08 },
        ],
        outGeo
      ),
      lowerMat
    );
    rearEngineBox.castShadow = true;
    body.add(floorPan, rearEngineBox);

    // Flared curved rear wheel-arch mudguards + rubber mudflaps
    for (const sx of [-1, 1]) {
      const arch = new THREE.Mesh(
        track(outGeo, new THREE.CylinderGeometry(0.32, 0.32, 0.28, 16, 1, false, Math.PI / 2, Math.PI)),
        lowerMat
      );
      arch.rotation.set(Math.PI / 2, 0, Math.PI / 2);
      arch.position.set(sx * (w * 0.44), 0.32, -l * 0.28);
      const flap = new THREE.Mesh(track(outGeo, new THREE.BoxGeometry(0.24, 0.22, 0.04)), rubberMat);
      flap.position.set(sx * (w * 0.44), 0.2, -l * 0.46);
      body.add(arch, flap);
    }

    // Dark louvered rear engine bay door + chrome exhaust pipe
    const louver = new THREE.Mesh(track(outGeo, new THREE.BoxGeometry(w * 0.56, h * 0.2, 0.04)), rubberMat);
    louver.position.set(0, 0.48, -l * 0.485);
    const exhaust = new THREE.Mesh(track(outGeo, new THREE.CylinderGeometry(0.045, 0.045, 0.42, 10)), chromeMat);
    exhaust.rotation.x = Math.PI / 2;
    exhaust.position.set(w * 0.32, 0.26, -l * 0.44);
    body.add(louver, exhaust);

    // True OPEN passenger cabin: visible burgundy rear bench + backrest + driver seat + handlebar!
    const rearBench = new THREE.Mesh(makeRoundedBoxGeo(w * 0.78, 0.16, 0.46, 0.06, outGeo), seatMat);
    rearBench.position.set(0, 0.6, -l * 0.12);
    const rearBack = new THREE.Mesh(makeRoundedBoxGeo(w * 0.78, 0.42, 0.12, 0.05, outGeo), seatMat);
    rearBack.position.set(0, 0.84, -l * 0.26);
    const driverSeat = new THREE.Mesh(makeRoundedBoxGeo(0.42, 0.14, 0.38, 0.05, outGeo), seatMat);
    driverSeat.position.set(0, 0.58, l * 0.16);
    const hBar = new THREE.Mesh(track(outGeo, new THREE.CylinderGeometry(0.025, 0.025, 0.68, 8)), chromeMat);
    hBar.rotation.z = Math.PI / 2;
    hBar.position.set(0, 0.92, l * 0.28);
    body.add(rearBench, rearBack, driverSeat, hBar);

    // Slim black tubular steel corner pillars framing the open sides
    for (const sx of [-1, 1]) {
      for (const pz of [l * 0.22, -l * 0.18, -l * 0.4]) {
        const pillar = new THREE.Mesh(track(outGeo, new THREE.CylinderGeometry(0.026, 0.026, 0.72, 8)), blackBodyMat);
        pillar.position.set(sx * (w * 0.43), 1.0, pz);
        pillar.rotation.x = pz > 0 ? -0.1 : 0;
        body.add(pillar);
      }
    }

    // Sloped contoured front fairing + curved windshield + wiper + front mudguard
    const cowl = new THREE.Mesh(
      loftBody(
        [
          { z: l * 0.5, w: w * 0.34, yb: 0.28, yt: 0.62, rt: 0.14, rb: 0.1 },
          { z: l * 0.42, w: w * 0.5, yb: 0.24, yt: 0.86, rt: 0.18, rb: 0.08 },
          { z: l * 0.3, w: w * 0.7, yb: 0.24, yt: 1.02, rt: 0.2, rb: 0.06 },
          { z: l * 0.16, w: w * 0.78, yb: 0.26, yt: 0.9, rt: 0.14, rb: 0.05 },
          { z: l * 0.08, w: w * 0.76, yb: 0.3, yt: 0.66, rt: 0.1, rb: 0.05 },
        ],
        outGeo
      ),
      lowerMat
    );
    const windshield = new THREE.Mesh(makeRoundedBoxGeo(w * 0.82, h * 0.28, 0.06, 0.02, outGeo), glassMat);
    windshield.position.set(0, 1.14, l * 0.27);
    windshield.rotation.x = -0.18;
    const fFender = new THREE.Mesh(
      track(outGeo, new THREE.CylinderGeometry(0.28, 0.28, 0.22, 14, 1, false, Math.PI / 2, Math.PI)),
      lowerMat
    );
    fFender.rotation.set(Math.PI / 2, 0, Math.PI / 2);
    fFender.position.set(0, 0.28, l * 0.34);
    body.add(cowl, windshield, fFender);

    // Curved arched canvas canopy roof + stitched rear panel & dark oval vinyl window!
    const roofCanopy = new THREE.Mesh(
      loftBody(
        [
          { z: l * 0.26, w: w * 0.74, yb: h - 0.3, yt: h - 0.08, rt: 0.16, rb: 0.1 },
          { z: l * 0.2, w: w * 0.96, yb: h - 0.26, yt: h, rt: 0.2, rb: 0.08 },
          { z: -l * 0.38, w: w * 0.96, yb: h - 0.26, yt: h - 0.02, rt: 0.2, rb: 0.08 },
          { z: -l * 0.47, w: w * 0.88, yb: h - 0.34, yt: h - 0.1, rt: 0.16, rb: 0.1 },
        ],
        outGeo
      ),
      yellowMat
    );
    roofCanopy.castShadow = true;
    const rearCurtain = new THREE.Mesh(makeRoundedBoxGeo(w * 0.88, 0.44, 0.08, 0.06, outGeo), yellowMat);
    rearCurtain.position.set(0, h - 0.52, -l * 0.42);
    const rearWin = new THREE.Mesh(makeRoundedBoxGeo(w * 0.56, 0.26, 0.06, 0.08, outGeo), glassMat);
    rearWin.position.set(0, h - 0.52, -l * 0.455);
    const rearTrim = new THREE.Mesh(makeRoundedBoxGeo(w * 0.62, 0.3, 0.04, 0.09, outGeo), blackBodyMat);
    rearTrim.position.set(0, h - 0.52, -l * 0.445);
    body.add(roofCanopy, rearCurtain, rearTrim, rearWin);

    // Twin round red brake lamps + amber turn indicators
    for (const sx of [-1, 1]) {
      const tail = new THREE.Mesh(track(outGeo, new THREE.CylinderGeometry(0.065, 0.065, 0.05, 12)), tailRedMat);
      tail.rotation.x = Math.PI / 2;
      tail.position.set(sx * (w * 0.32), 0.52, -l * 0.485);
      const ind = new THREE.Mesh(track(outGeo, new THREE.CylinderGeometry(0.045, 0.045, 0.05, 10)), turnAmbMat);
      ind.rotation.x = Math.PI / 2;
      ind.position.set(sx * (w * 0.42), 0.52, -l * 0.485);
      body.add(tail, ind);
    }

    // Chrome round front headlight bezel & glowing lens
    const bezel = new THREE.Mesh(track(outGeo, new THREE.CylinderGeometry(0.17, 0.17, 0.07, 18)), chromeMat);
    bezel.rotation.x = Math.PI / 2;
    bezel.position.set(0, 0.62, l * 0.49);
    const hlMat = trackMat(outMat, new THREE.MeshBasicMaterial({ color: headlightsOn ? 0xfff8b8 : 0xfef3c7 }));
    const hl = new THREE.Mesh(track(outGeo, new THREE.CylinderGeometry(0.13, 0.13, 0.08, 18)), hlMat);
    hl.rotation.x = Math.PI / 2;
    hl.position.set(0, 0.62, l * 0.5);
    body.add(bezel, hl);

    const bumper = new THREE.Mesh(track(outGeo, new THREE.BoxGeometry(w * 0.94, 0.12, 0.1)), chromeMat);
    bumper.position.set(0, 0.32, -l * 0.495);
    const plate = new THREE.Mesh(track(outGeo, new THREE.PlaneGeometry(0.46, 0.16)), plateMat);
    plate.rotation.y = Math.PI;
    plate.position.set(0, 0.36, -l * 0.51);
    body.add(bumper, plate);

    // Truck-art rear slogan panel + marigold garland draped across the windshield (very Indian touches)
    const autoSlogan: Record<CityId, [string, string, string]> = {
      mumbai: ['MUMBAI MERI JAAN', '#facc15', '#7f1d1d'],
      pune: ['PUNERI AUTO', '#fde047', '#14532d'],
      nashik: ['JAI GODAVARI', '#fb923c', '#fff7ed'],
      nagpur: ['ORANGE CITY', '#86efac', '#9a3412'],
    };
    const [asT, asB, asF] = autoSlogan[cityId];
    const asMat = trackMat(
      outMat,
      applyCurvedWorld(
        new THREE.MeshStandardMaterial({ map: textures.getRearSloganTexture(asT, asB, asF), roughness: 0.5 })
      )
    );
    const asPlane = new THREE.Mesh(track(outGeo, new THREE.PlaneGeometry(w * 0.7, 0.17)), asMat);
    asPlane.rotation.y = Math.PI;
    asPlane.position.set(0, 0.7, -l * 0.502);
    const garlandMat = trackMat(
      outMat,
      applyCurvedWorld(new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.6 }))
    );
    const garland = new THREE.Mesh(track(outGeo, new THREE.TorusGeometry(w * 0.36, 0.028, 8, 22, Math.PI)), garlandMat);
    garland.rotation.z = Math.PI;
    garland.position.set(0, 1.3, l * 0.235);
    const blossomMat = trackMat(outMat, applyCurvedWorld(new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.5 })));
    const blossomGeo = track(outGeo, new THREE.SphereGeometry(0.045, 8, 6));
    for (let b = 0; b < 7; b++) {
      const a = Math.PI + (b / 6) * Math.PI;
      const bl = new THREE.Mesh(blossomGeo, blossomMat);
      bl.position.set(Math.cos(a) * w * 0.36, 1.3 + Math.sin(a) * w * 0.36, l * 0.235);
      body.add(bl);
    }
    body.add(asPlane, garland);

    addWheel(0, 0.24, l * 0.34, 0.24, 0.18);
    addWheel(-w * 0.46, 0.24, -l * 0.28, 0.24, 0.2);
    addWheel(w * 0.46, 0.24, -l * 0.28, 0.24, 0.2);
  } else if (style === 'kaali_peeli') {
    const w = Math.min(targetW, 1.84);
    const h = Math.min(targetH, 1.56);
    const l = Math.min(targetLen, 4.25);

    const lower = new THREE.Mesh(makeRoundedBoxGeo(w, h * 0.44, l, 0.2, outGeo), blackBodyMat);
    lower.position.set(0, 0.28 + h * 0.22, 0);
    lower.castShadow = true;
    const belt = new THREE.Mesh(makeRoundedBoxGeo(w + 0.02, h * 0.1, l + 0.02, 0.18, outGeo), yellowMat);
    belt.position.set(0, 0.28 + h * 0.4, 0);
    const cabin = new THREE.Mesh(makeRoundedBoxGeo(w * 0.88, h * 0.36, l * 0.56, 0.16, outGeo), glassMat);
    cabin.position.set(0, 0.28 + h * 0.62, -l * 0.04);
    const roof = new THREE.Mesh(makeRoundedBoxGeo(w * 0.86, 0.18, l * 0.52, 0.14, outGeo), yellowMat);
    roof.position.set(0, h - 0.1, -l * 0.04);
    roof.castShadow = true;
    const sign = new THREE.Mesh(
      makeRoundedBoxGeo(0.56, 0.18, 0.22, 0.06, outGeo),
      trackMat(outMat, new THREE.MeshBasicMaterial({ color: headlightsOn ? 0xfef08a : 0xfacc15 }))
    );
    sign.position.set(0, h + 0.05, 0.1);
    const fBumper = new THREE.Mesh(track(outGeo, new THREE.BoxGeometry(w + 0.04, 0.16, 0.14)), chromeMat);
    fBumper.position.set(0, 0.36, l * 0.5);
    const rBumper = fBumper.clone();
    rBumper.position.z = -l * 0.5;
    // Radiator grille + wing mirrors + rear license plate
    const grille = new THREE.Mesh(track(outGeo, new THREE.BoxGeometry(w * 0.52, 0.18, 0.08)), chromeMat);
    grille.position.set(0, 0.56, l * 0.51);
    for (const sx of [-1, 1]) {
      const mirror = new THREE.Mesh(track(outGeo, new THREE.BoxGeometry(0.18, 0.12, 0.12)), blackBodyMat);
      mirror.position.set(sx * (w * 0.52), 0.92, l * 0.16);
      body.add(mirror);
    }
    const rPlate = new THREE.Mesh(track(outGeo, new THREE.PlaneGeometry(0.52, 0.18)), plateMat);
    rPlate.rotation.y = Math.PI;
    rPlate.position.set(0, 0.52, -l * 0.51);
    body.add(lower, belt, cabin, roof, sign, fBumper, rBumper, grille, rPlate);

    addWheel(-w * 0.46, 0.28, l * 0.31, 0.28, 0.22);
    addWheel(w * 0.46, 0.28, l * 0.31, 0.28, 0.22);
    addWheel(-w * 0.46, 0.28, -l * 0.31, 0.28, 0.22);
    addWheel(w * 0.46, 0.28, -l * 0.31, 0.28, 0.22);
  } else {
    const sideMat = trackMat(
      outMat,
      applyCurvedWorld(
        new THREE.MeshPhysicalMaterial({
          map: textures.getIndianBusSideTexture(cityId),
          roughness: 0.32,
          metalness: 0.2,
          clearcoat: 0.85,
          clearcoatRoughness: 0.15,
          envMapIntensity: 1.4,
        })
      )
    );
    const destTex = textures.getBusDestTexture(cityId);
    const destMat = trackMat(
      outMat,
      applyCurvedWorld(new THREE.MeshBasicMaterial({ map: destTex }))
    );

    const busH = targetH - 0.22;
    const Hh = targetH;
    const Lh = targetLen;
    const hull = new THREE.Mesh(
      loftBody(
        [
          { z: Lh * 0.5, w: targetW * 0.9, yb: 0.3, yt: Hh * 0.86, rt: 0.2, rb: 0.08 },
          { z: Lh * 0.5 - 0.2, w: targetW * 0.99, yb: 0.24, yt: Hh * 0.975, rt: 0.16, rb: 0.06 },
          { z: Lh * 0.5 - 0.55, w: targetW, yb: 0.22, yt: Hh, rt: 0.12, rb: 0.05 },
          { z: -Lh * 0.5 + 0.55, w: targetW, yb: 0.22, yt: Hh, rt: 0.12, rb: 0.05 },
          { z: -Lh * 0.5 + 0.16, w: targetW * 0.985, yb: 0.24, yt: Hh * 0.98, rt: 0.16, rb: 0.06 },
          { z: -Lh * 0.5, w: targetW * 0.9, yb: 0.3, yt: Hh * 0.9, rt: 0.2, rb: 0.08 },
        ],
        outGeo
      ),
      sideMat
    );
    hull.castShadow = true;
    hull.receiveShadow = true;
    body.add(hull);

    // Recessed panoramic front & rear windshields with black gasket frame + wipers
    const gasket = new THREE.Mesh(track(outGeo, new THREE.BoxGeometry(targetW * 0.92, busH * 0.4, 0.08)), blackBodyMat);
    gasket.position.set(0, 0.22 + busH * 0.62, targetLen * 0.5 - 0.02);
    const ws = new THREE.Mesh(track(outGeo, new THREE.BoxGeometry(targetW * 0.86, busH * 0.34, 0.09)), glassMat);
    ws.position.set(0, 0.22 + busH * 0.62, targetLen * 0.5);
    const gasketR = new THREE.Mesh(track(outGeo, new THREE.BoxGeometry(targetW * 0.84, busH * 0.32, 0.08)), blackBodyMat);
    gasketR.position.set(0, 0.22 + busH * 0.64, -targetLen * 0.5 + 0.02);
    const wsRear = new THREE.Mesh(track(outGeo, new THREE.BoxGeometry(targetW * 0.78, busH * 0.26, 0.09)), glassMat);
    wsRear.position.set(0, 0.22 + busH * 0.64, -targetLen * 0.5);
    body.add(gasket, ws, gasketR, wsRear);

    // Dual wiper blades on front windshield
    for (const wx of [-0.36, 0.36]) {
      const wiper = new THREE.Mesh(track(outGeo, new THREE.BoxGeometry(0.45, 0.03, 0.03)), blackBodyMat);
      wiper.rotation.z = 0.28;
      wiper.position.set(wx, 0.22 + busH * 0.49, targetLen * 0.5 + 0.06);
      body.add(wiper);
    }

    // Dark rear engine louvers & glowing amber LED destination boxes
    const rearLouver = new THREE.Mesh(track(outGeo, new THREE.BoxGeometry(targetW * 0.58, 0.42, 0.05)), blackBodyMat);
    rearLouver.position.set(0, 0.88, -targetLen * 0.5 + 0.02);
    const destF = new THREE.Mesh(track(outGeo, new THREE.PlaneGeometry(targetW * 0.64, 0.28)), destMat);
    destF.position.set(0, targetH - 0.32, targetLen * 0.5 + 0.03);
    const destR = new THREE.Mesh(track(outGeo, new THREE.PlaneGeometry(targetW * 0.64, 0.28)), destMat);
    destR.rotation.y = Math.PI;
    destR.position.set(0, targetH - 0.32, -targetLen * 0.5 - 0.03);
    const rPlate = new THREE.Mesh(track(outGeo, new THREE.PlaneGeometry(0.58, 0.2)), plateMat);
    rPlate.rotation.y = Math.PI;
    rPlate.position.set(0, 0.54, -targetLen * 0.5 - 0.02);
    const slogans: Record<CityId, [string, string, string]> = {
      mumbai: ['HORN OK PLEASE', '#b91c1c', '#fde047'],
      pune: ['SAFE JOURNEY', '#14532d', '#fef08a'],
      nashik: ['JAI MAHARASHTRA', '#c2410c', '#fff7ed'],
      nagpur: ['SANTRA EXPRESS', '#ea580c', '#ffffff'],
    };
    const [sgText, sgBg, sgFg] = slogans[cityId];
    const sgMat = trackMat(
      outMat,
      applyCurvedWorld(
        new THREE.MeshStandardMaterial({ map: textures.getRearSloganTexture(sgText, sgBg, sgFg), roughness: 0.5 })
      )
    );
    const sloganPlane = new THREE.Mesh(track(outGeo, new THREE.PlaneGeometry(targetW * 0.74, 0.24)), sgMat);
    sloganPlane.rotation.y = Math.PI;
    sloganPlane.position.set(0, 1.08, -targetLen * 0.5 - 0.032);
    body.add(rearLouver, destF, destR, rPlate, sloganPlane);

    // Front headlight clusters with chrome bezels, rear tail lamps, and recessed passenger doors
    const busHeadMat = trackMat(outMat, new THREE.MeshBasicMaterial({ color: headlightsOn ? 0xfff8c2 : 0xf3ecd2 }));
    const busTailMat = trackMat(outMat, new THREE.MeshBasicMaterial({ color: 0xef4444 }));
    for (const sx of [-1, 1]) {
      const bez = new THREE.Mesh(makeRoundedBoxGeo(0.44, 0.26, 0.07, 0.08, outGeo), chromeMat);
      bez.position.set(sx * targetW * 0.36, 0.64, targetLen * 0.5 + 0.02);
      const lamp = new THREE.Mesh(makeRoundedBoxGeo(0.34, 0.17, 0.08, 0.07, outGeo), busHeadMat);
      lamp.position.set(sx * targetW * 0.36, 0.64, targetLen * 0.5 + 0.045);
      const tail = new THREE.Mesh(makeRoundedBoxGeo(0.32, 0.17, 0.08, 0.06, outGeo), busTailMat);
      tail.position.set(sx * targetW * 0.38, 0.66, -targetLen * 0.5 - 0.02);
      const door = new THREE.Mesh(track(outGeo, new THREE.PlaneGeometry(0.92, 1.6)), glassMat);
      door.rotation.y = sx * Math.PI / 2;
      door.position.set(sx * (targetW * 0.5 + 0.008), 0.22 + 0.95, targetLen * 0.26);
      const doorFrame = new THREE.Mesh(track(outGeo, new THREE.PlaneGeometry(1.0, 1.7)), blackBodyMat);
      doorFrame.rotation.y = sx * Math.PI / 2;
      doorFrame.position.set(sx * (targetW * 0.5 + 0.004), 0.22 + 0.95, targetLen * 0.26);
      body.add(bez, lamp, tail, doorFrame, door);
    }

    // Side mirrors + twin rounded AC pods + rails
    for (const sx of [-1, 1]) {
      const rail = new THREE.Mesh(track(outGeo, new THREE.BoxGeometry(0.08, 0.14, targetLen - 0.7)), chromeMat);
      rail.position.set(sx * (targetW * 0.44), targetH + 0.04, 0);
      const mirror = new THREE.Mesh(makeRoundedBoxGeo(0.14, 0.32, 0.1, 0.05, outGeo), blackBodyMat);
      mirror.position.set(sx * (targetW * 0.62), targetH * 0.72, targetLen * 0.44);
      const arm = new THREE.Mesh(track(outGeo, new THREE.CylinderGeometry(0.018, 0.018, targetW * 0.14, 8)), chromeMat);
      arm.rotation.z = Math.PI / 2;
      arm.position.set(sx * (targetW * 0.55), targetH * 0.78, targetLen * 0.44);
      body.add(rail, mirror, arm);
    }
    for (const az of [-1.2, 1.0]) {
      const acPod = new THREE.Mesh(makeRoundedBoxGeo(1.16, 0.2, 1.5, 0.16, outGeo), creamMat);
      acPod.position.set(0, targetH + 0.08, az);
      body.add(acPod);
    }

    const bF = new THREE.Mesh(makeRoundedBoxGeo(targetW + 0.06, 0.24, 0.2, 0.06, outGeo), chromeMat);
    bF.position.set(0, 0.34, targetLen * 0.5 - 0.02);
    const bR = bF.clone();
    bR.position.z = -targetLen * 0.5 + 0.02;
    body.add(bF, bR);

    for (const zOff of [targetLen * 0.33, -targetLen * 0.12, -targetLen * 0.34]) {
      addWheel(-targetW * 0.48, 0.34, zOff, 0.34, 0.24);
      addWheel(targetW * 0.48, 0.34, zOff, 0.34, 0.24);
      // Dark wheel-arch cut-outs over every wheel so the tyres sit inside the body
      for (const sx of [-1, 1]) {
        const arch = new THREE.Mesh(track(outGeo, new THREE.CircleGeometry(0.44, 28, 0, Math.PI)), rubberMat);
        arch.rotation.y = sx * Math.PI / 2;
        arch.position.set(sx * (targetW * 0.5 + 0.012), 0.34, zOff);
        body.add(arch);
      }
    }
  }

  // Soft blurred ground contact shadow disc beneath every Indian vehicle
  const shadow = new THREE.Mesh(
    track(outGeo, new THREE.PlaneGeometry(targetW * 1.25, targetLen * 1.18)),
    trackMat(
      outMat,
      new THREE.MeshBasicMaterial({
        map: textures.getShadowDiscTexture(),
        transparent: true,
        depthWrite: false,
        opacity: 0.52,
      })
    )
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.025;
  g.add(shadow);

  body.rotation.y = isOncoming ? 0 : Math.PI;
  g.add(body);
  return g;
}

/**
 * Parked Indian scooter (Activa / Jupiter style) for sidewalk street life. Faces +Z.
 */
export function buildScooter(
  variant: number,
  textures: TextureBank,
  outGeo: THREE.BufferGeometry[],
  outMat: THREE.Material[]
): THREE.Group {
  const g = new THREE.Group();
  const paintCols = ['#b91c1c', '#1d4ed8', '#e5e7eb', '#111827', '#047857'];
  const base = paintCols[variant % paintCols.length];
  const paint = trackMat(
    outMat,
    applyCurvedWorld(
      new THREE.MeshPhysicalMaterial({
        map: textures.getPaintedMetalTexture(base, '#ffffff', '#000000'),
        color: base,
        roughness: 0.3,
        metalness: 0.2,
        clearcoat: 0.85,
        clearcoatRoughness: 0.14,
        envMapIntensity: 1.4,
      })
    )
  );
  const rubber = trackMat(outMat, applyCurvedWorld(new THREE.MeshStandardMaterial({ color: 0x15161a, roughness: 0.92 })));
  const chrome = trackMat(
    outMat,
    applyCurvedWorld(new THREE.MeshStandardMaterial({ color: 0xe4e4e7, roughness: 0.2, metalness: 0.92 }))
  );
  const seatMat = trackMat(outMat, applyCurvedWorld(new THREE.MeshStandardMaterial({ color: 0x1c1917, roughness: 0.7 })));
  const headMat = trackMat(outMat, new THREE.MeshBasicMaterial({ color: 0xfff3c4 }));
  const tailMat = trackMat(outMat, new THREE.MeshBasicMaterial({ color: 0xef4444 }));

  for (const z of [0.62, -0.62]) {
    const tire = new THREE.Mesh(track(outGeo, new THREE.CylinderGeometry(0.27, 0.27, 0.1, 20)), rubber);
    tire.rotation.z = Math.PI / 2;
    tire.position.set(0, 0.27, z);
    const hub = new THREE.Mesh(track(outGeo, new THREE.CylinderGeometry(0.13, 0.13, 0.12, 14)), chrome);
    hub.rotation.z = Math.PI / 2;
    hub.position.set(0, 0.27, z);
    g.add(tire, hub);
  }
  const floor = new THREE.Mesh(makeRoundedBoxGeo(0.44, 0.08, 0.56, 0.05, outGeo), paint);
  floor.position.set(0, 0.32, 0.12);
  const rear = new THREE.Mesh(makeRoundedBoxGeo(0.4, 0.34, 0.74, 0.12, outGeo), paint);
  rear.position.set(0, 0.5, -0.36);
  const seat = new THREE.Mesh(makeRoundedBoxGeo(0.34, 0.1, 0.62, 0.05, outGeo), seatMat);
  seat.position.set(0, 0.73, -0.3);
  const shield = new THREE.Mesh(makeRoundedBoxGeo(0.42, 0.66, 0.12, 0.06, outGeo), paint);
  shield.position.set(0, 0.62, 0.42);
  shield.rotation.x = -0.16;
  const fork = new THREE.Mesh(track(outGeo, new THREE.CylinderGeometry(0.028, 0.028, 0.6, 8)), chrome);
  fork.position.set(0, 0.52, 0.6);
  fork.rotation.x = 0.22;
  const bar = new THREE.Mesh(track(outGeo, new THREE.CylinderGeometry(0.02, 0.02, 0.66, 8)), chrome);
  bar.rotation.z = Math.PI / 2;
  bar.position.set(0, 1.0, 0.5);
  const head = new THREE.Mesh(track(outGeo, new THREE.SphereGeometry(0.09, 12, 10)), headMat);
  head.position.set(0, 0.95, 0.6);
  const tail = new THREE.Mesh(track(outGeo, new THREE.BoxGeometry(0.16, 0.05, 0.04)), tailMat);
  tail.position.set(0, 0.62, -0.75);
  g.add(floor, rear, seat, shield, fork, bar, head, tail);
  for (const sx of [-1, 1]) {
    const mir = new THREE.Mesh(track(outGeo, new THREE.BoxGeometry(0.1, 0.07, 0.02)), chrome);
    mir.position.set(sx * 0.3, 1.12, 0.5);
    g.add(mir);
  }
  const shadow = new THREE.Mesh(
    track(outGeo, new THREE.PlaneGeometry(0.95, 2.0)),
    trackMat(
      outMat,
      new THREE.MeshBasicMaterial({ map: textures.getShadowDiscTexture(), transparent: true, depthWrite: false, opacity: 0.45 })
    )
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.02;
  g.add(shadow);
  g.rotation.z = 0.05; // rests slightly on its side stand
  return g;
}
