import * as THREE from 'three';

interface Particle {
  mesh: THREE.Mesh;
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
  private readonly sharedGeo = new THREE.BoxGeometry(0.18, 0.18, 0.18);
  private readonly rainLines: THREE.LineSegments;
  private readonly rainPositions: Float32Array;
  private rainEnabled = false;

  constructor(maxParticles = 140) {
    for (let i = 0; i < maxParticles; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xffffff });
      const mesh = new THREE.Mesh(this.sharedGeo, mat);
      mesh.visible = false;
      this.group.add(mesh);
      this.pool.push({
        mesh,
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
    let spawned = 0;
    for (const p of this.pool) {
      if (p.life > 0) continue;
      p.life = life * (0.75 + Math.random() * 0.45);
      p.maxLife = p.life;
      p.vx = (Math.random() - 0.5) * speed * 1.4;
      p.vy = Math.random() * speed * 0.9 + 1.5;
      p.vz = (Math.random() - 0.5) * speed;
      p.gravity = gravity;
      p.spin = (Math.random() - 0.5) * 14;
      p.scale0 = scale * (0.7 + Math.random() * 0.6);
      p.mesh.position.set(x, y, z);
      p.mesh.scale.setScalar(p.scale0);
      (p.mesh.material as THREE.MeshBasicMaterial).color.setHex(color);
      p.mesh.visible = true;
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
        p.mesh.visible = false;
        continue;
      }
      p.vy += p.gravity * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      p.mesh.rotation.x += p.spin * dt;
      p.mesh.rotation.y += p.spin * dt;
      const s = p.scale0 * (p.life / p.maxLife);
      p.mesh.scale.setScalar(Math.max(0.01, s));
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
      p.mesh.visible = false;
    }
  }

  dispose(): void {
    this.sharedGeo.dispose();
    for (const p of this.pool) {
      (p.mesh.material as THREE.Material).dispose();
    }
    this.rainLines.geometry.dispose();
    (this.rainLines.material as THREE.Material).dispose();
  }
}
