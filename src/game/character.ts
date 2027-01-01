import * as THREE from 'three';
import type { AssetLibrary } from './assets';
import { HumanRig, type OutfitStyle } from './human';
import { applyCurvedWorld } from './shader';
import type { CharacterDef, SkinDef } from './types';
import { CHARACTERS } from './worlds';

export interface CourierAnimState {
  mode: 'idle' | 'run' | 'jump' | 'roll' | 'jetpack' | 'hoverboard' | 'stumble' | 'victory' | 'crash';
  time: number;
  speedRatio: number;
  laneTilt: number;
  yOffset: number;
}

function roundedBoxShape(w: number, h: number, r: number): THREE.Shape {
  const s = new THREE.Shape();
  const hw = w / 2;
  const hh = h / 2;
  s.moveTo(-hw + r, -hh);
  s.lineTo(hw - r, -hh);
  s.quadraticCurveTo(hw, -hh, hw, -hh + r);
  s.lineTo(hw, hh - r);
  s.quadraticCurveTo(hw, hh, hw - r, hh);
  s.lineTo(-hw + r, hh);
  s.quadraticCurveTo(-hw, hh, -hw, hh - r);
  s.lineTo(-hw, -hh + r);
  s.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
  return s;
}

function courierStyle(skin: SkinDef, char: CharacterDef): OutfitStyle {
  return {
    jacket: skin.jacket,
    pants: skin.pants,
    shoes: skin.sneakers,
    cap: skin.cap,
    hair: char.hairColor,
    stripe: 0xe8eef5,
    pack: { color: skin.pack, glow: skin.packGlow },
    bodyKey: char.bodyKey,
    hairKey: char.hairKey,
    beardKey: char.beardKey,
    showCap: char.showCap,
  };
}

const OFFICER_STYLE: OutfitStyle = {
  jacket: 0x1d3557,
  pants: 0x0f172a,
  shoes: 0x0b0f14,
  cap: 0x15264a,
  hair: 0x9a8a7a,
  stripe: 0xd4ee3a,
  pack: null,
  officer: true,
};

export class CourierMesh {
  public readonly root = new THREE.Group();
  public readonly body = new THREE.Group();
  public readonly shadow: THREE.Mesh;
  /** Fired on each foot strike while running (used for dust, footstep sound, camera bump). */
  public onFootfall: ((side: 'l' | 'r') => void) | null = null;

  private rig: HumanRig | null = null;
  private assets: AssetLibrary | null = null;
  private currentSkin: SkinDef;
  private currentChar: CharacterDef = CHARACTERS[0];
  private jetpackOn = false;
  private readonly hoverboardGroup = new THREE.Group();
  private prevMode: CourierAnimState['mode'] = 'idle';
  private modeTime = 0;
  private landTimer = 0;
  private exitTimer = 0;
  private night = false;
  private bank = 0;

  constructor(skin: SkinDef, shadowTex: THREE.Texture) {
    this.currentSkin = skin;
    this.root.add(this.body);

    const boardGeo = new THREE.ExtrudeGeometry(roundedBoxShape(0.68, 1.56, 0.32), {
      depth: 0.065,
      bevelEnabled: true,
      bevelThickness: 0.02,
      bevelSize: 0.02,
      bevelSegments: 2,
    });
    boardGeo.rotateX(Math.PI / 2);
    const boardMat = applyCurvedWorld(
      new THREE.MeshStandardMaterial({
        color: 0x06b6d4,
        emissive: 0x22d3ee,
        emissiveIntensity: 1.45,
        metalness: 0.65,
        roughness: 0.18,
      })
    );
    const deck = new THREE.Mesh(boardGeo, boardMat);
    deck.position.y = 0.08;
    const deckGlow = new THREE.Mesh(
      new THREE.PlaneGeometry(0.62, 1.32),
      new THREE.MeshBasicMaterial({ color: 0x67e8f9, transparent: true, opacity: 0.72 })
    );
    deckGlow.rotation.x = Math.PI / 2;
    deckGlow.position.y = 0.015;
    this.hoverboardGroup.add(deck, deckGlow);
    this.hoverboardGroup.visible = false;
    this.root.add(this.hoverboardGroup);

    this.shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(1.25, 1.25),
      new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity: 0.42 })
    );
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.position.y = 0.02;
  }

  attachAssets(assets: AssetLibrary, skin: SkinDef, char: CharacterDef): void {
    this.assets = assets;
    this.currentSkin = skin;
    this.currentChar = char;
    this.rebuildRig();
  }

  setCharacter(char: CharacterDef, skin: SkinDef): void {
    const changed = char.id !== this.currentChar.id;
    this.currentChar = char;
    this.currentSkin = skin;
    if (!this.assets) return;
    if (changed || !this.rig) {
      this.rebuildRig();
    } else {
      this.rig.setStyle(courierStyle(skin, char));
    }
  }

  private rebuildRig(): void {
    if (!this.assets) return;
    if (this.rig) {
      this.body.remove(this.rig.root);
      this.rig.dispose();
      this.rig = null;
    }
    try {
      this.rig = new HumanRig(this.assets, courierStyle(this.currentSkin, this.currentChar));
    } catch (err) {
      console.warn('[CourierMesh] could not build rig', err);
      return;
    }
    this.rig.onFootfall = (side) => {
      if (this.prevMode === 'run' && this.landTimer <= 0) this.onFootfall?.(side);
    };
    this.rig.setNight(this.night);
    if (this.rig.pack) this.rig.pack.jetpack.visible = this.jetpackOn;
    this.body.add(this.rig.root);
    this.rig.play(this.prevMode === 'idle' ? 'idle' : 'sprint', { fade: 0.01 });
  }

  applySkin(skin: SkinDef): void {
    this.currentSkin = skin;
    this.rig?.setStyle(courierStyle(skin, this.currentChar));
  }

  setNightMode(isNight: boolean): void {
    this.night = isNight;
    this.rig?.setNight(isNight);
  }

  setPowerupVisuals(jetpack: boolean, hoverboard: boolean): void {
    this.jetpackOn = jetpack;
    if (this.rig?.pack) this.rig.pack.jetpack.visible = jetpack;
    this.hoverboardGroup.visible = hoverboard;
  }

  /** Chooses the clip for the current gameplay state and handles jump / slide transitions. */
  private drive(state: CourierAnimState, dt: number): void {
    const rig = this.rig;
    if (!rig) return;
    const m = state.mode;
    const changed = m !== this.prevMode;
    if (changed) this.modeTime = 0;
    this.modeTime += dt;
    this.landTimer = Math.max(0, this.landTimer - dt);
    this.exitTimer = Math.max(0, this.exitTimer - dt);
    const sprintSpeed = 1.0 + state.speedRatio * 0.5;

    if (changed) {
      if (this.prevMode === 'jump' && (m === 'run' || m === 'hoverboard')) this.landTimer = 0.18;
      if (this.prevMode === 'roll' && m === 'run') {
        this.exitTimer = 0.18;
        rig.play('slideExit', { once: true, speed: 2.5, fade: 0.04 });
      }
    }

    switch (m) {
      case 'idle':
        rig.play('idle');
        break;
      case 'run':
        if (this.exitTimer > 0) break; // finishing the slide-exit clip
        if (this.landTimer > 0) {
          rig.play('jumpLand', { once: true, speed: 3.0, fade: 0.04, at: 0.02 });
        } else {
          rig.play('sprint', { speed: sprintSpeed, fade: 0.14 });
        }
        break;
      case 'jump':
        if (changed) rig.play('jumpStart', { once: true, speed: 1.7, at: 0.06, fade: 0.04 });
        else if (this.modeTime > 0.18) rig.play('jumpLoop', { fade: 0.18 });
        break;
      case 'roll':
        if (changed) rig.play('slideStart', { once: true, speed: 2.8, fade: 0.04 });
        else if (this.modeTime > 0.22) rig.play('slideLoop', { fade: 0.08 });
        break;
      case 'jetpack':
        rig.play('float', { fade: 0.2 });
        break;
      case 'hoverboard':
        rig.play('crouch', { fade: 0.15 });
        break;
      case 'stumble':
        rig.play('hit', { once: true, speed: 1.1, fade: 0.04 });
        break;
      case 'victory':
        rig.play('dance', { fade: 0.2 });
        break;
      case 'crash':
        rig.play('knockback', { once: true, speed: 1.0, fade: 0.05 });
        break;
    }
    this.prevMode = m;
  }

  update(dt: number, state: CourierAnimState): void {
    this.drive(state, dt);
    this.rig?.update(dt);

    // Lean and turn into lane changes with exact frame-rate-independent damping.
    this.bank = THREE.MathUtils.damp(this.bank, state.laneTilt, 14, dt);
    this.body.rotation.z = -this.bank * 0.15;
    this.body.rotation.y = THREE.MathUtils.damp(
      this.body.rotation.y,
      state.mode === 'hoverboard' ? 0.38 : -this.bank * 0.22,
      12,
      dt
    );
    this.body.rotation.x = THREE.MathUtils.damp(
      this.body.rotation.x,
      state.mode === 'jetpack' ? -0.5 : state.mode === 'run' ? 0.04 * state.speedRatio : 0,
      10,
      dt
    );
    this.body.position.y = state.mode === 'hoverboard' ? 0.2 + Math.sin(state.time * 6) * 0.03 : 0;

    if (state.mode === 'hoverboard') {
      this.hoverboardGroup.position.y = Math.sin(state.time * 6) * 0.03;
      this.hoverboardGroup.rotation.z = -state.laneTilt * 0.25;
    }

    const sScale = Math.max(0.45, 1 - state.yOffset * 0.1);
    this.shadow.scale.set(sScale, sScale, 1);
    (this.shadow.material as THREE.MeshBasicMaterial).opacity = Math.max(0.1, 0.35 - state.yOffset * 0.05);
  }
}

export class ChaserGroup {
  public readonly root = new THREE.Group();
  private officer: HumanRig | null = null;
  private huskyMixer: THREE.AnimationMixer | null = null;
  private attached = false;

  attachAssets(assets: AssetLibrary, shadowTex?: THREE.Texture): void {
    if (this.attached) return;
    this.attached = true;

    try {
      this.officer = new HumanRig(assets, OFFICER_STYLE);
      this.officer.root.position.x = 0.85; // keeps the officer off the courier's lane line
      this.officer.play('sprint', { speed: 1.12, fade: 0.01 });
      this.root.add(this.officer.root);
      if (shadowTex) {
        const s = new THREE.Mesh(
          new THREE.PlaneGeometry(1.25, 1.25),
          new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity: 0.44 })
        );
        s.rotation.x = -Math.PI / 2;
        s.position.set(0.85, 0.025, 0);
        this.root.add(s);
      }
    } catch (err) {
      console.warn('[ChaserGroup] could not build officer', err);
    }

    const husky = assets.cloneCharacter('char_husky', 0.88);
    if (husky) {
      husky.rotation.y = Math.PI;
      husky.position.set(-0.9, 0, -1.4);
      this.huskyMixer = new THREE.AnimationMixer(husky);
      const gallop = assets.huskyClips.find((c) => /gallop$/i.test(c.name)) ?? assets.huskyClips[0];
      if (gallop) {
        const act = this.huskyMixer.clipAction(gallop);
        act.setEffectiveTimeScale(1.35);
        act.play();
      }
      this.root.add(husky);
      if (shadowTex) {
        const hs = new THREE.Mesh(
          new THREE.PlaneGeometry(0.95, 1.25),
          new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity: 0.42 })
        );
        hs.rotation.x = -Math.PI / 2;
        hs.position.set(-0.9, 0.025, -1.4);
        this.root.add(hs);
      }
    }
  }

  update(dt: number, proximity: number): void {
    this.root.visible = proximity > 0.04;
    if (!this.root.visible) return;
    this.officer?.update(dt);
    this.huskyMixer?.update(dt);
  }
}
