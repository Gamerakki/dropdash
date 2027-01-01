import * as THREE from 'three';

interface Particle {
  sprite: THREE.Sprite;
  mat: THREE.SpriteMaterial;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  gravity: number;
  spin: number;
  scale0: number;
}

export class ParticleSystem {
  public readonly group = new THREE.Group();
  private readonly pool: Particle[] = [];
  private softTex: THREE.Texture | null = null;
  private sparkTex: THREE.Texture | null = null;
  private readonly rainLines: THREE.LineSegments;
  private readonly rainPositions: Float32Array;
  private rainEnabled = false;

  constructor(maxParticles = 150) {
    for (let i = 0; i < maxParticles; i++) {
      const mat = new THREE.SpriteMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.visible = false;
      this.group.add(sprite);
      this.pool.push({
        sprite,
        mat,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 1,
        gravity: -16,
        spin: 0,
        scale0: 1,
      });
    }

    // Rain streak system for Storm Highway (World 5)
    const rainCount = 260;
    this.rainPositions = new Float32Array(rainCount * 6);
    for (let i = 0; i < rainCount; i++) {
      const x = (Math.random() - 0.5) * 26;
      const y = Math.random() * 18;
      const z = -Math.random() * 44 + 4;
      const idx = i * 6;
      this.rainPositions[idx] = x;
      this.rainPositions[idx + 1] = y;
      this.rainPositions[idx + 2] = z;
      this.rainPositions[idx + 3] = x - 0.25;
      this.rainPositions[idx + 4] = y - 1.35;
      this.rainPositions[idx + 5] = z + 0.5;
    }
    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute('position', new THREE.BufferAttribute(this.rainPositions, 3));
    const rainMat = new THREE.LineBasicMaterial({
      color: 0xbae6fd,
      transparent: true,
      opacity: 0.55,
    });
    this.rainLines = new THREE.LineSegments(rainGeo, rainMat);
    this.rainLines.visible = false;
    this.group.add(this.rainLines);
  }

  attachTextures(softTex: THREE.Texture, sparkTex: THREE.Texture): void {
    this.softTex = softTex;
    this.sparkTex = sparkTex;
    for (const p of this.pool) {
      p.mat.map = softTex;
      p.mat.needsUpdate = true;
    }
  }

  setRain(enabled: boolean): void {
    this.rainEnabled = enabled;
    this.rainLines.visible = enabled;
  }

  burst(
    x: number,
    y: number,
    z: number,
    color: number,
    count = 10,
    speed = 6,
    gravity = -18,
    scale = 1,
    life = 0.48
  ): void {
    const isSpark =
      color === 0xffd166 ||
      color === 0x22d3ee ||
      color === 0x38bdf8 ||
      color === 0xff7b00 ||
      color === 0xfbbf24;
    const tex = isSpark ? (this.sparkTex ?? this.softTex) : this.softTex;
    let spawned = 0;
    for (const p of this.pool) {
      if (p.life > 0) continue;
      p.life = life * (0.75 + Math.random() * 0.45);
      p.maxLife = p.life;
      p.vx = (Math.random() - 0.5) * speed * 1.4;
      p.vy = Math.random() * speed * 0.9 + 1.5;
      p.vz = (Math.random() - 0.5) * speed;
      p.gravity = gravity;
      p.spin = (Math.random() - 0.5) * 10;
      p.scale0 = scale * (isSpark ? 0.34 : 0.42) * (0.7 + Math.random() * 0.6);
      p.sprite.position.set(x, y, z);
      p.sprite.scale.set(p.scale0, p.scale0, 1);
      p.mat.color.setHex(color);
      p.mat.blending = isSpark ? THREE.AdditiveBlending : THREE.NormalBlending;
      p.mat.opacity = isSpark ? 0.95 : 0.72;
      if (tex && p.mat.map !== tex) {
        p.mat.map = tex;
        p.mat.needsUpdate = true;
      }
      p.mat.rotation = Math.random() * Math.PI * 2;
      p.sprite.visible = true;
      spawned++;
      if (spawned >= count) break;
    }
  }

  confetti(x: number, y: number, z: number): void {
    const colors = [0xff5a2a, 0xffd166, 0x22d3ee, 0x22c55e, 0xec4899, 0xffffff];
    for (const c of colors) {
      this.burst(x, y + 1.2, z, c, 8, 9, -9, 1.15, 1.4);
    }
  }

  update(dt: number): void {
    for (const p of this.pool) {
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.sprite.visible = false;
        continue;
      }
      p.vy += p.gravity * dt;
      p.sprite.position.x += p.vx * dt;
      p.sprite.position.y += p.vy * dt;
      p.sprite.position.z += p.vz * dt;
      p.mat.rotation += p.spin * dt;
      const t = p.life / p.maxLife;
      const s = p.scale0 * (p.mat.blending === THREE.AdditiveBlending ? t : 1.15 - t * 0.35);
      p.sprite.scale.set(Math.max(0.01, s), Math.max(0.01, s), 1);
      p.mat.opacity = t * 0.85;
    }

    if (this.rainEnabled) {
      const pos = this.rainPositions;
      for (let i = 0; i < pos.length; i += 6) {
        pos[i + 1] -= 34 * dt;
        pos[i + 4] -= 34 * dt;
        pos[i + 2] += 18 * dt;
        pos[i + 5] += 18 * dt;
        if (pos[i + 1] < 0) {
          const x = (Math.random() - 0.5) * 26;
          const y = 16 + Math.random() * 6;
          const z = -Math.random() * 44;
          pos[i] = x;
          pos[i + 1] = y;
          pos[i + 2] = z;
          pos[i + 3] = x - 0.25;
          pos[i + 4] = y - 1.35;
          pos[i + 5] = z + 0.5;
        }
      }
      (this.rainLines.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    }
  }

  clear(): void {
    for (const p of this.pool) {
      p.life = 0;
      p.sprite.visible = false;
    }
  }

  dispose(): void {
    for (const p of this.pool) {
      p.mat.dispose();
    }
    this.rainLines.geometry.dispose();
    (this.rainLines.material as THREE.Material).dispose();
  }
}
