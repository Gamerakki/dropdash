import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import type { AssetLibrary } from './assets';
import type { AudioEngine } from './audio';
import { ChaserGroup, CourierMesh, type CourierAnimState } from './character';
import { InputController, type GameAction } from './input';
import { generateLevelLayout, getLevelConfig } from './levels';
import { ParticleSystem } from './particles';
import { worldCurveUniforms } from './shader';
import type { SaveStore } from './store';
import { TextureBank } from './textures';
import {
  BUS_ROOF_HEIGHT,
  LANE_POSITIONS,
  type ActivePowerups,
  type GamePhase,
  type LevelConfig,
  type LightingPreset,
  type RunHudState,
  type SkinId,
  type TimeOfDay,
  type TimeOfDayMode,
  type WorldTheme,
} from './types';
import { LIGHTING_PRESETS, WORLD_THEMES, getSkinById, getUpgradeDuration } from './worlds';
import { WorldBuilder, type ActiveObstacle, type ActivePickup } from './worldBuilder';

export interface EngineCallbacks {
  onHudUpdate: (hud: RunHudState) => void;
  onPhaseChange: (phase: GamePhase, hud: RunHudState) => void;
  onHaptic: (type: 'light' | 'medium' | 'heavy' | 'success') => void;
  onPopup: (text: string, color: string) => void;
}

const GRAVITY = -38;
const JUMP_VELOCITY = 14.6;
const ROLL_DURATION = 0.62;
const PLAYER_HALF_W = 0.5;
const JETPACK_HEIGHT = 6.2;

export class GameEngine {
  private readonly renderer: THREE.WebGLRenderer;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private gradePass: ShaderPass | null = null;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly ambient: THREE.AmbientLight;
  private readonly hemi: THREE.HemisphereLight;
  private readonly sun: THREE.DirectionalLight;
  private readonly nightRimLight: THREE.PointLight;
  private readonly pmrem: THREE.PMREMGenerator;
  private readonly envCache = new Map<TimeOfDay, THREE.WebGLRenderTarget>();
  private readonly celestialDisc: THREE.Mesh;
  private readonly starField: THREE.Points;

  private readonly textures = new TextureBank();
  private readonly worldBuilder: WorldBuilder;
  private readonly particles = new ParticleSystem(150);
  private readonly courier: CourierMesh;
  private readonly chaser = new ChaserGroup();
  private readonly input: InputController;

  private currentTheme: WorldTheme = WORLD_THEMES[1];
  private currentPreset: LightingPreset = LIGHTING_PRESETS.day;
  private currentConfig: LevelConfig = getLevelConfig(1);
  private phase: GamePhase = 'title';
  private rafId: number | null = null;
  private lastFrameTime = 0;
  private animTime = 0;
  private hudTimer = 0;

  // Dynamic level entities
  private obstacles: ActiveObstacle[] = [];
  private pickups: ActivePickup[] = [];
  private jetpackCoinsGroup = new THREE.Group();
  private jetpackCoins: { mesh: THREE.Mesh; z: number; lane: 0 | 1 | 2; collected: boolean }[] = [];

  // Run physics & state
  private lane: 0 | 1 | 2 = 1;
  private prevLane: 0 | 1 | 2 = 1;
  private playerX = 0;
  private playerY = 0;
  private playerVy = 0;
  private groundY = 0;
  private distanceRun = 0;
  private speed = 17;
  private elapsedSec = 0;
  private coinsCollected = 0;
  private parcelsCollected = 0;
  private score = 0;
  private combo = 0;
  private comboTimer = 0;
  private rollTimer = 0;
  private stumbleTimer = 0;
  private invulnTimer = 0;
  private hasStumbled = false;
  private chaserTimer = 0; // > 0 means chaser is surging right behind courier
  private chaserProximity = 0.65;
  private shakeTimer = 0;
  private shakeMagnitude = 0;
  private landingDip = 0;
  private nearMissBoost = 0;
  private strideKick = 0;
  private boardCharge = 100; // start with a ready Turbo Board!
  private lightningTimer = 5;
  private failReason: 'crash' | 'caught' | 'parcels' | null = null;
  private starsEarned = 0;
  private rewardCoins = 0;
  private newBest = false;
  private victoryTime = 0;
  private crashTime = 0;

  private powerups: ActivePowerups = {
    magnet: 0,
    magnetMax: 7,
    hoverboard: 0,
    hoverboardMax: 10,
    jetpack: 0,
    jetpackMax: 6,
    multiplier: 0,
    multiplierMax: 8,
  };

  private readonly coinSkyGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.1, 12);
  private readonly coinSkyMat = new THREE.MeshStandardMaterial({
    color: 0xffd166,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.55,
    metalness: 0.8,
    roughness: 0.2,
  });

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly store: SaveStore,
    private readonly audio: AudioEngine,
    private readonly callbacks: EngineCallbacks
  ) {
    this.coinSkyGeo.rotateX(Math.PI / 2);

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    // Real angled directional shadows!
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    this.pmrem.compileEquirectangularShader();

    const aspect = Math.max(0.5, canvas.clientWidth / Math.max(1, canvas.clientHeight));
    this.camera = new THREE.PerspectiveCamera(60, aspect, 0.5, 280);
    this.camera.position.set(0, 4.4, 8.2);

    this.ambient = new THREE.AmbientLight(0xdbeafe, 0.42);
    this.hemi = new THREE.HemisphereLight(0x99d6ff, 0x6b6052, 0.72);
    this.sun = new THREE.DirectionalLight(0xfff4dd, 2.35);
    this.sun.position.set(18, 22, 10);
    this.sun.castShadow = true;
    const isMobile = /Android|iPhone|iPad/i.test(navigator.userAgent);
    this.sun.shadow.mapSize.set(isMobile ? 1024 : 2048, isMobile ? 1024 : 2048);
    this.sun.shadow.camera.near = 2;
    this.sun.shadow.camera.far = 105;
    this.sun.shadow.camera.left = -24;
    this.sun.shadow.camera.right = 24;
    this.sun.shadow.camera.top = 36;
    this.sun.shadow.camera.bottom = -22;
    this.sun.shadow.bias = -0.0005;
    this.sun.shadow.normalBias = 0.032;
    this.sun.shadow.radius = 3;
    this.scene.add(this.sun.target);
    this.sun.target.position.set(0, 0, -6);

    // Subtle warm dynamic streetlight bounce near courier during sunset/night
    this.nightRimLight = new THREE.PointLight(0xffcb78, 0, 18, 1.5);
    this.nightRimLight.position.set(3.2, 4.8, 1.0);

    // Visible glowing Sun / Moon disc aligned with shadow light direction
    this.celestialDisc = new THREE.Mesh(
      new THREE.SphereGeometry(4.2, 18, 16),
      new THREE.MeshBasicMaterial({ color: 0xfff8dc, fog: false })
    );
    this.scene.add(this.celestialDisc);

    // Starfield for Night sky
    const starPositions = new Float32Array(240 * 3);
    for (let i = 0; i < 240; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI * 0.42;
      const r = 135;
      starPositions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      starPositions[i * 3 + 1] = r * Math.cos(phi) + 8;
      starPositions[i * 3 + 2] = -Math.abs(r * Math.sin(phi) * Math.sin(theta)) - 12;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
    this.starField = new THREE.Points(
      starGeo,
      new THREE.PointsMaterial({ color: 0xe6f0ff, size: 1.1, sizeAttenuation: true, fog: false })
    );
    this.starField.visible = false;
    this.scene.add(this.starField);

    this.scene.add(this.ambient, this.hemi, this.sun, this.nightRimLight);

    this.worldBuilder = new WorldBuilder(this.textures);
    this.scene.add(this.worldBuilder.skylineGroup);
    this.scene.add(this.worldBuilder.environmentGroup);
    this.scene.add(this.worldBuilder.levelGroup);
    this.scene.add(this.jetpackCoinsGroup);
    this.scene.add(this.particles.group);

    // Selective HDR Bloom post-processing (glows headlights, neon, streetlights, coins, sun)
    try {
      const w = Math.max(1, canvas.clientWidth || window.innerWidth);
      const h = Math.max(1, canvas.clientHeight || window.innerHeight);
      const isMobile = /Android|iPhone|iPad/i.test(navigator.userAgent);
      const rt = new THREE.WebGLRenderTarget(w, h, {
        type: THREE.HalfFloatType,
        samples: isMobile ? 0 : 4,
      });
      this.composer = new EffectComposer(this.renderer, rt);
      this.composer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.bloomPass = new UnrealBloomPass(
        new THREE.Vector2(w, h),
        0.26, // strength (tuned dynamically per Day/Sunset/Night)
        0.42, // soft radius
        0.92  // high threshold so only bright HDR emitters glow!
      );
      this.composer.addPass(this.bloomPass);
      // Saturation/contrast grade in linear HDR, before tone mapping (fixes washed-out look)
      this.gradePass = new ShaderPass({
        uniforms: {
          tDiffuse: { value: null },
          saturation: { value: 1.18 },
          contrast: { value: 1.06 },
        },
        vertexShader: `varying vec2 vUv;
          void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: `uniform sampler2D tDiffuse; uniform float saturation; uniform float contrast; varying vec2 vUv;
          void main() {
            vec4 c = texture2D(tDiffuse, vUv);
            float l = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722));
            vec3 col = mix(vec3(l), c.rgb, saturation);
            col = (col - 0.18) * contrast + 0.18;
            gl_FragColor = vec4(max(col, 0.0), c.a);
          }`,
      });
      this.composer.addPass(this.gradePass);
      this.composer.addPass(new OutputPass());
    } catch {
      this.composer = null;
      this.bloomPass = null;
      this.gradePass = null;
    }

    this.courier = new CourierMesh(
      getSkinById(this.store.state.equippedSkin),
      this.textures.getShadowDiscTexture()
    );
    this.courier.onFootfall = (side) => {
      if (
        this.phase === 'playing' &&
        this.powerups.jetpack <= 0 &&
        this.playerY <= this.groundY + 0.12 &&
        this.rollTimer <= 0
      ) {
        this.audio.footstep(side);
        this.particles.burst(
          this.playerX + (side === 'l' ? -0.18 : 0.18),
          this.groundY + 0.05,
          0.25,
          0x9ca3af,
          2,
          1.4,
          -5,
          0.36,
          0.2
        );
        this.strideKick = 0.028;
      }
    };
    this.scene.add(this.courier.root);
    this.scene.add(this.courier.shadow);
    this.chaser.root.visible = false;
    this.scene.add(this.chaser.root);

    this.input = new InputController(canvas, (action) => this.handleAction(action));

    this.applyWorldTheme(WORLD_THEMES[this.getShowcaseWorld()]);
    this.handleResize = this.handleResize.bind(this);
    window.addEventListener('resize', this.handleResize);
    this.handleResize();

    this.startLoop();
  }

  private getShowcaseWorld(): 1 | 2 | 3 | 4 | 5 {
    const cfg = getLevelConfig(Math.min(100, this.store.state.highestUnlocked));
    return cfg.world;
  }

  attachAssets(assets: AssetLibrary): void {
    this.worldBuilder.attachAssets(assets);
    this.courier.attachAssets(assets, getSkinById(this.store.state.equippedSkin));
    this.chaser.attachAssets(assets);
    this.applyWorldTheme(this.currentTheme, this.currentPreset.id);
  }

  private resolveTimeOfDay(levelDefault?: TimeOfDay): TimeOfDay {
    const mode = this.store.state.settings.timeOfDayMode;
    if (mode === 'day' || mode === 'sunset' || mode === 'night') return mode;
    return levelDefault ?? getLevelConfig(Math.min(100, this.store.state.highestUnlocked)).defaultTimeOfDay;
  }

  private applyWorldTheme(theme: WorldTheme, timeOfDay?: TimeOfDay): void {
    const tod = timeOfDay ?? this.resolveTimeOfDay();
    const preset = LIGHTING_PRESETS[tod];
    this.currentTheme = theme;
    this.currentPreset = preset;

    const skyTex = this.textures.getSkyDomeTexture(preset);
    this.scene.background = skyTex;
    this.scene.fog = new THREE.Fog(preset.fogColor, preset.fogNear, preset.fogFar);
    this.renderer.toneMappingExposure = preset.exposure;

    // Cached PMREM environment map for glossy vehicle/building/coin sky reflections
    let envRt = this.envCache.get(tod);
    if (!envRt) {
      envRt = this.pmrem.fromEquirectangular(skyTex);
      this.envCache.set(tod, envRt);
    }
    this.scene.environment = envRt.texture;

    this.ambient.color.setHex(preset.ambientColor);
    this.ambient.intensity = preset.ambientIntensity;
    this.hemi.color.setHex(preset.hemiSky);
    this.hemi.groundColor.setHex(preset.hemiGround);
    this.hemi.intensity = preset.hemiIntensity;

    this.sun.color.setHex(preset.sunColor);
    this.sun.intensity = preset.sunIntensity;
    this.sun.position.set(preset.sunPosition[0], preset.sunPosition[1], preset.sunPosition[2]);

    // Position visible Sun / Moon disc far behind skyline along light direction
    const lVec = new THREE.Vector3(...preset.sunPosition).normalize();
    this.celestialDisc.position.set(lVec.x * 65, Math.max(10, lVec.y * 55), -110);
    (this.celestialDisc.material as THREE.MeshBasicMaterial).color.setHex(preset.sunDiscColor);
    this.starField.visible = preset.starsVisible;

    this.nightRimLight.intensity = tod === 'night' ? 14 : tod === 'sunset' ? 4 : 0;
    this.courier.setNightMode(tod === 'night' || theme.id === 3);
    if (this.bloomPass) {
      this.bloomPass.strength = tod === 'night' ? 0.58 : tod === 'sunset' ? 0.36 : 0.22;
      this.bloomPass.threshold = tod === 'night' ? 0.84 : 0.94;
    }
    if (this.gradePass) {
      this.gradePass.uniforms.saturation.value = tod === 'night' ? 1.06 : tod === 'sunset' ? 1.12 : 1.2;
      this.gradePass.uniforms.contrast.value = tod === 'night' ? 1.04 : 1.07;
    }

    worldCurveUniforms.uCurveY.value = theme.curveYBase;
    this.particles.setRain(theme.hasRain);
    this.worldBuilder.buildEnvironment(theme, preset);
  }

  setTimeOfDayMode(mode: TimeOfDayMode): void {
    this.store.updateSettings({ timeOfDayMode: mode });
    const nextTod = this.resolveTimeOfDay(this.currentConfig.defaultTimeOfDay);
    this.applyWorldTheme(this.currentTheme, nextTod);
  }

  setSkin(skinId: SkinId): void {
    this.courier.applySkin(getSkinById(skinId));
  }

  previewWorld(worldId: 1 | 2 | 3 | 4 | 5): void {
    this.applyWorldTheme(WORLD_THEMES[worldId]);
  }

  setPhase(phase: GamePhase): void {
    this.phase = phase;
    this.input.setEnabled(phase === 'playing');
    if (phase === 'title' || phase === 'map' || phase === 'shop') {
      this.audio.stopMusic();
      this.chaser.root.visible = false;
      this.courier.setPowerupVisuals(false, false);
      this.playerX = 0;
      this.playerY = 0;
      this.groundY = 0;
      this.courier.root.position.set(0, 0, 0);
      this.courier.shadow.position.set(0, 0.03, 0);
      if (phase === 'title') {
        this.applyWorldTheme(WORLD_THEMES[this.getShowcaseWorld()]);
      }
      this.worldBuilder.clearLevel();
      this.clearJetpackCoins();
      this.particles.clear();
    }
    this.callbacks.onPhaseChange(phase, this.buildHudState());
  }

  startLevel(levelId: number): void {
    this.audio.unlock();
    const layout = generateLevelLayout(levelId);
    this.currentConfig = layout.config;
    this.applyWorldTheme(WORLD_THEMES[layout.config.world], this.resolveTimeOfDay(layout.config.defaultTimeOfDay));

    const built = this.worldBuilder.populateLevel(layout, this.currentTheme, this.currentPreset);
    this.obstacles = built.obstacles;
    this.pickups = built.pickups;
    this.clearJetpackCoins();
    this.particles.clear();

    // Reset player physics
    this.lane = 1;
    this.prevLane = 1;
    this.playerX = 0;
    this.playerY = 0;
    this.playerVy = 0;
    this.groundY = 0;
    this.distanceRun = 0;
    this.speed = this.currentConfig.baseSpeed;
    this.elapsedSec = 0;
    this.coinsCollected = 0;
    this.parcelsCollected = 0;
    this.score = 0;
    this.combo = 0;
    this.comboTimer = 0;
    this.rollTimer = 0;
    this.stumbleTimer = 0;
    this.invulnTimer = 0;
    this.hasStumbled = false;
    this.chaserTimer = 2.8; // exciting chase right out the gate!
    this.chaserProximity = 0.85;
    this.shakeTimer = 0;
    this.landingDip = 0;
    this.nearMissBoost = 0;
    this.strideKick = 0;
    this.boardCharge = 100;
    this.failReason = null;
    this.starsEarned = 0;
    this.rewardCoins = 0;
    this.newBest = false;
    this.victoryTime = 0;
    this.crashTime = 0;
    this.lightningTimer = 4 + Math.random() * 5;

    this.powerups = {
      magnet: 0,
      magnetMax: getUpgradeDuration('magnet', this.store.state.upgrades.magnet),
      hoverboard: 0,
      hoverboardMax: getUpgradeDuration('hoverboard', this.store.state.upgrades.hoverboard),
      jetpack: 0,
      jetpackMax: getUpgradeDuration('jetpack', this.store.state.upgrades.jetpack),
      multiplier: 0,
      multiplierMax: getUpgradeDuration('multiplier', this.store.state.upgrades.multiplier),
    };

    this.courier.applySkin(getSkinById(this.store.state.equippedSkin));
    this.courier.setPowerupVisuals(false, false);
    this.courier.root.position.set(0, 0, 0);
    this.worldBuilder.levelGroup.position.z = 0;
    this.worldBuilder.updateEnvironmentScroll(0);

    this.phase = 'playing';
    this.input.setEnabled(true);
    this.audio.startMusic(this.currentTheme.musicBpm, this.currentTheme.musicRootMidi);
    this.callbacks.onPhaseChange('playing', this.buildHudState());
  }

  retryLevel(): void {
    this.startLevel(this.currentConfig.id);
  }

  nextLevel(): void {
    const next = Math.min(100, this.currentConfig.id + 1);
    this.startLevel(next);
  }

  togglePause(): void {
    if (this.phase === 'playing') {
      this.phase = 'paused';
      this.input.setEnabled(false);
      this.audio.suspend();
      this.callbacks.onPhaseChange('paused', this.buildHudState());
    } else if (this.phase === 'paused') {
      this.phase = 'playing';
      this.input.setEnabled(true);
      this.lastFrameTime = performance.now();
      this.audio.resumeMusicIfEnabled();
      this.callbacks.onPhaseChange('playing', this.buildHudState());
    }
  }

  pauseIfPlaying(): void {
    if (this.phase === 'playing') {
      this.togglePause();
    }
  }

  activateHoverboardManual(): void {
    if (this.phase !== 'playing') return;
    if (this.powerups.hoverboard > 0) return;
    if (this.powerups.jetpack > 0) return;
    if (this.boardCharge < 100) return;
    this.boardCharge = 0;
    this.activatePowerup('hoverboard');
    this.callbacks.onPopup('TURBO BOARD!', '#22d3ee');
  }

  private handleAction(action: GameAction): void {
    if (action === 'pause') {
      if (this.phase === 'playing' || this.phase === 'paused') {
        this.togglePause();
      }
      return;
    }
    if (this.phase !== 'playing') return;

    this.audio.unlock();

    if (action === 'left') {
      if (this.lane > 0) {
        this.prevLane = this.lane;
        this.lane = (this.lane - 1) as 0 | 1 | 2;
        this.audio.swipe();
        this.callbacks.onHaptic('light');
      }
    } else if (action === 'right') {
      if (this.lane < 2) {
        this.prevLane = this.lane;
        this.lane = (this.lane + 1) as 0 | 1 | 2;
        this.audio.swipe();
        this.callbacks.onHaptic('light');
      }
    } else if (action === 'jump') {
      if (this.powerups.jetpack > 0) return;
      if (this.playerY <= this.groundY + 0.14) {
        this.playerVy = JUMP_VELOCITY;
        this.rollTimer = 0;
        this.audio.jump();
        this.callbacks.onHaptic('light');
        this.particles.burst(this.playerX, this.groundY + 0.1, 0, 0xf8fafc, 6, 4, -8, 0.7, 0.32);
      } else {
        this.input.buffer('jump');
      }
    } else if (action === 'roll') {
      if (this.powerups.jetpack > 0) return;
      if (this.playerY > this.groundY + 0.18) {
        // Snappy mid-air slam straight into slide!
        this.playerVy = -26;
      }
      this.rollTimer = ROLL_DURATION;
      this.audio.roll();
      this.callbacks.onHaptic('light');
      this.particles.burst(this.playerX, this.groundY + 0.08, 0.2, 0xcbd5e1, 5, 2.8, -6, 0.5, 0.25);
    } else if (action === 'board') {
      this.activateHoverboardManual();
    }
  }

  private activatePowerup(type: 'magnet' | 'hoverboard' | 'jetpack' | 'multiplier'): void {
    const dur = getUpgradeDuration(type, this.store.state.upgrades[type]);
    this.powerups[type] = dur;
    this.powerups[`${type}Max`] = dur;
    this.audio.powerup();
    this.callbacks.onHaptic('medium');

    if (type === 'jetpack') {
      this.spawnJetpackCoins(dur);
      this.particles.burst(this.playerX, this.playerY + 1, 0, 0xf97316, 16, 8, -4, 1.1, 0.6);
      this.callbacks.onPopup('PARCEL JET!', '#f97316');
    } else if (type === 'magnet') {
      this.callbacks.onPopup('MAGNET!', '#ef4444');
    } else if (type === 'multiplier') {
      this.callbacks.onPopup('2X TIPS!', '#facc15');
    } else if (type === 'hoverboard') {
      this.particles.burst(this.playerX, this.playerY + 0.4, 0, 0x22d3ee, 16, 8, -6, 1.0, 0.55);
    }
  }

  private spawnJetpackCoins(durationSec: number): void {
    this.clearJetpackCoins();
    const travel = Math.min(this.currentConfig.distance - this.distanceRun - 28, durationSec * this.speed);
    const startZ = this.distanceRun + 14;
    let lane: 0 | 1 | 2 = this.lane;
    for (let dz = 0; dz < travel; dz += 2.8) {
      if (Math.floor(dz / 18) % 2 === 1 && dz % 18 < 2.8) {
        lane = lane === 1 ? (Math.random() < 0.5 ? 0 : 2) : 1;
      }
      const mesh = new THREE.Mesh(this.coinSkyGeo, this.coinSkyMat);
      const z = startZ + dz;
      mesh.position.set(LANE_POSITIONS[lane], JETPACK_HEIGHT + 0.6, -z);
      this.jetpackCoinsGroup.add(mesh);
      this.jetpackCoins.push({ mesh, z, lane, collected: false });
    }
  }

  private clearJetpackCoins(): void {
    while (this.jetpackCoinsGroup.children.length > 0) {
      this.jetpackCoinsGroup.remove(this.jetpackCoinsGroup.children[0]);
    }
    this.jetpackCoins.length = 0;
  }

  private startLoop(): void {
    this.lastFrameTime = performance.now();
    const tick = (now: number) => {
      this.rafId = requestAnimationFrame(tick);
      const dt = Math.min(0.05, Math.max(0.001, (now - this.lastFrameTime) / 1000));
      this.lastFrameTime = now;
      this.update(dt);
      if (this.composer) {
        this.composer.render();
      } else {
        this.renderer.render(this.scene, this.camera);
      }
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private update(dt: number): void {
    this.animTime += dt;

    // Gentle living horizon sway
    worldCurveUniforms.uCurveX.value =
      Math.sin(this.animTime * 0.22) * this.currentTheme.curveXAmplitude;

    if (this.phase === 'title' || this.phase === 'map' || this.phase === 'shop') {
      // Smooth live showcase scene behind menu
      this.worldBuilder.updateEnvironmentScroll((this.animTime * 7.5) % 200);
      this.particles.update(dt);
      const anim: CourierAnimState = {
        mode: this.phase === 'shop' ? 'idle' : 'run',
        time: this.animTime,
        speedRatio: 0.35,
        laneTilt: 0,
        yOffset: 0,
      };
      this.courier.update(dt, anim);

      if (this.phase === 'shop') {
        this.courier.root.rotation.y = Math.sin(this.animTime * 0.8) * 0.42 + Math.PI * 0.86;
        this.camera.position.lerp(new THREE.Vector3(0.28, 1.55, 5.1), Math.min(1, dt * 6));
        this.camera.lookAt(0, 0.05, 0);
      } else {
        this.courier.root.rotation.y = Math.sin(this.animTime * 0.55) * 0.14;
        const camX = Math.sin(this.animTime * 0.35) * 0.95;
        this.camera.position.lerp(new THREE.Vector3(camX, 3.1, 6.6), Math.min(1, dt * 5));
        this.camera.lookAt(0, 1.15, -6);
      }
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, 60, dt * 4);
      this.camera.updateProjectionMatrix();
      return;
    }

    this.courier.root.rotation.y = 0;

    if (this.phase === 'paused') {
      return;
    }

    if (this.phase === 'victory') {
      this.victoryTime += dt;
      this.particles.update(dt);
      this.courier.update(dt, {
        mode: 'victory',
        time: this.animTime,
        speedRatio: 0,
        laneTilt: 0,
        yOffset: 0,
      });
      this.courier.root.rotation.y = Math.PI + Math.sin(this.victoryTime * 1.2) * 0.25;
      const vx = Math.sin(this.victoryTime * 0.7) * 2.8;
      this.camera.position.lerp(new THREE.Vector3(vx, 3.1, 6.2), Math.min(1, dt * 4));
      this.camera.lookAt(0, 1.5, 0);
      return;
    }

    if (this.phase === 'gameover') {
      this.crashTime += dt;
      this.particles.update(dt);
      if (this.failReason === 'parcels') {
        this.courier.update(dt, {
          mode: this.crashTime < 0.45 ? 'stumble' : 'idle',
          time: this.animTime,
          speedRatio: 0,
          laneTilt: 0,
          yOffset: 0,
        });
        this.chaser.root.visible = false;
        this.camera.position.lerp(new THREE.Vector3(this.playerX * 0.5, 3.6, 6.8), dt * 4);
        this.camera.lookAt(this.playerX, 1.1, -1);
      } else {
        this.courier.update(dt, {
          mode: 'crash',
          time: this.animTime,
          speedRatio: 0,
          laneTilt: 0,
          yOffset: 0,
        });
        this.chaser.update(dt, 1);
        this.chaser.root.position.lerp(new THREE.Vector3(this.playerX, 0, 1.7), dt * 6);
        this.camera.position.lerp(new THREE.Vector3(this.playerX * 0.5, 4.4, 7.8), dt * 4);
        this.camera.lookAt(this.playerX, 1.1, -1);
      }
      return;
    }

    // === PLAYING ===
    this.elapsedSec += dt;

    // Progressive speed ramp across level
    const progress = Math.min(1, this.distanceRun / Math.max(1, this.currentConfig.distance));
    const targetSpeed =
      THREE.MathUtils.lerp(this.currentConfig.baseSpeed, this.currentConfig.maxSpeed, progress) +
      (this.powerups.jetpack > 0 ? 7.5 : 0) +
      (this.powerups.hoverboard > 0 ? 2.5 : 0);
    this.speed = THREE.MathUtils.lerp(this.speed, targetSpeed, Math.min(1, dt * 3));

    const prevDist = this.distanceRun;
    this.distanceRun += this.speed * dt;
    const mult = this.powerups.multiplier > 0 ? 2 : 1;
    this.score += (this.distanceRun - prevDist) * 1.4 * mult;

    // Charge Turbo Board passively while running
    if (this.powerups.hoverboard <= 0) {
      this.boardCharge = Math.min(100, this.boardCharge + dt * 5.2);
    }

    // Powerup timers (grant brief landing grace when jetpack expires)
    const wasJetpacking = this.powerups.jetpack > 0;
    this.powerups.magnet = Math.max(0, this.powerups.magnet - dt);
    this.powerups.hoverboard = Math.max(0, this.powerups.hoverboard - dt);
    this.powerups.jetpack = Math.max(0, this.powerups.jetpack - dt);
    this.powerups.multiplier = Math.max(0, this.powerups.multiplier - dt);
    if (wasJetpacking && this.powerups.jetpack <= 0) {
      this.invulnTimer = Math.max(this.invulnTimer, 1.4);
    }
    this.courier.setPowerupVisuals(this.powerups.jetpack > 0, this.powerups.hoverboard > 0);

    // Invulnerability / stumble / chaser timers
    this.invulnTimer = Math.max(0, this.invulnTimer - dt);
    this.stumbleTimer = Math.max(0, this.stumbleTimer - dt);
    this.chaserTimer = Math.max(0, this.chaserTimer - dt);
    if (this.chaserTimer === 0) this.hasStumbled = false;
    this.chaserProximity = THREE.MathUtils.lerp(
      this.chaserProximity,
      this.chaserTimer > 0 ? 0.92 : 0.0,
      Math.min(1, dt * 2.8)
    );
    this.comboTimer = Math.max(0, this.comboTimer - dt);
    if (this.comboTimer === 0) this.combo = 0;

    // Storm Highway lightning flash!
    if (this.currentTheme.hasLightning) {
      this.lightningTimer -= dt;
      if (this.lightningTimer <= 0) {
        this.lightningTimer = 4.5 + Math.random() * 6.5;
        this.ambient.intensity = 2.6;
      } else {
        this.ambient.intensity = THREE.MathUtils.lerp(
          this.ambient.intensity,
          this.currentPreset.ambientIntensity,
          Math.min(1, dt * 8)
        );
      }
    }

    // Pulse warm passing-streetlight bounce on courier at night/sunset
    if (this.currentPreset.streetlightsOn) {
      const polePassZ = ((this.distanceRun + 10) % 20) - 10;
      this.nightRimLight.position.set(this.playerX > 0 ? 3.2 : -3.2, 4.4, polePassZ);
    }

    // Lane lerp & roll timer
    const targetX = LANE_POSITIONS[this.lane];
    const laneDelta = targetX - this.playerX;
    this.playerX += laneDelta * Math.min(1, dt * 18);
    this.rollTimer = Math.max(0, this.rollTimer - dt);

    // Shift world relative to player (player sits at z=0)
    this.worldBuilder.levelGroup.position.z = this.distanceRun;
    this.jetpackCoinsGroup.position.z = this.distanceRun;
    this.worldBuilder.updateEnvironmentScroll(this.distanceRun);

    // Compute supporting surface height (ramps & bus roofs)
    let surfaceY = 0;
    if (this.powerups.jetpack <= 0) {
      for (const obs of this.obstacles) {
        if (obs.destroyed) continue;
        const dx = Math.abs(this.playerX - LANE_POSITIONS[obs.data.lane]);
        if (dx > 1.05) continue;
        const relZ = obs.currentZ - this.distanceRun;
        const halfLen = obs.data.length * 0.5;
        if (obs.data.type === 'ramp') {
          if (relZ >= -halfLen - 0.3 && relZ <= halfLen + 0.3) {
            // Front of ramp (near player) is +halfLen (height 0); back (bus side) is -halfLen (topHeight)
            const t = THREE.MathUtils.clamp((halfLen - relZ) / obs.data.length, 0, 1);
            surfaceY = Math.max(surfaceY, t * (obs.data.rampTopHeight ?? BUS_ROOF_HEIGHT));
          }
        } else if (obs.data.isRoofable) {
          if (relZ >= -halfLen - 0.25 && relZ <= halfLen + 0.25) {
            if (this.playerY >= obs.data.height - 0.72) {
              surfaceY = Math.max(surfaceY, obs.data.height);
            }
          }
        }
      }
    }
    this.groundY = surfaceY;

    // Vertical physics (Jetpack vs normal jump/gravity)
    if (this.powerups.jetpack > 0) {
      this.playerY = THREE.MathUtils.lerp(this.playerY, JETPACK_HEIGHT, Math.min(1, dt * 6));
      this.playerVy = 0;
      if (Math.random() < 0.7) {
        this.particles.burst(this.playerX - 0.42, this.playerY + 0.7, 0.55, 0xff7b00, 1, 2.5, -2, 0.9, 0.24);
        this.particles.burst(this.playerX + 0.42, this.playerY + 0.7, 0.55, 0xffd166, 1, 2.5, -2, 0.9, 0.24);
      }
    } else {
      const wasAirborne = this.playerY > this.groundY + 0.05;
      this.playerVy += GRAVITY * dt;
      this.playerY += this.playerVy * dt;
      if (this.playerY <= this.groundY) {
        if (wasAirborne && this.playerVy < -8) {
          this.particles.burst(this.playerX, this.groundY + 0.1, 0, 0xf1f5f9, 7, 3.6, -8, 0.72, 0.28);
          this.landingDip = Math.min(0.28, Math.abs(this.playerVy) * 0.011);
          this.audio.land(Math.min(1.4, Math.abs(this.playerVy) / 16));
        }
        this.playerY = this.groundY;
        this.playerVy = 0;
        const buffered = this.input.consumeBuffered();
        if (buffered === 'jump') {
          this.playerVy = JUMP_VELOCITY;
          this.audio.jump();
        }
      }
    }

    // Light scuff dust while sliding along the ground
    if (this.powerups.jetpack <= 0 && this.playerY <= this.groundY + 0.1 && this.rollTimer > 0 && Math.random() < 0.25) {
      this.particles.burst(this.playerX, this.groundY + 0.05, 0.3, 0xcbd5e1, 1, 1.5, -6, 0.34, 0.2);
    }

    // Hoverboard spark trail
    if (this.powerups.hoverboard > 0 && Math.random() < 0.4) {
      this.particles.burst(this.playerX, this.playerY + 0.1, 0.85, 0x22d3ee, 1, 3, -6, 0.7, 0.22);
    }

    // Position courier & shadow
    this.courier.root.position.set(this.playerX, this.playerY, 0);
    this.courier.shadow.position.set(this.playerX, this.groundY + 0.03, 0);

    // Position chaser behind courier (clearly framed with both Officer and Husky visible!)
    const chaserZ = THREE.MathUtils.lerp(11.0, 3.7, this.chaserProximity);
    this.chaser.root.position.set(
      THREE.MathUtils.lerp(this.chaser.root.position.x, this.playerX, dt * 6),
      0,
      chaserZ
    );
    this.chaser.update(dt, this.chaserProximity);

    // Update obstacles (moving vehicles + collisions)
    this.updateObstacles(dt);
    // Update pickups & jetpack sky coins
    this.updatePickups(dt);
    this.particles.update(dt);

    // Courier animation state
    const mode: CourierAnimState['mode'] =
      this.stumbleTimer > 0
        ? 'stumble'
        : this.powerups.jetpack > 0
          ? 'jetpack'
          : this.rollTimer > 0
            ? 'roll'
            : this.playerY > this.groundY + 0.22
              ? 'jump'
              : this.powerups.hoverboard > 0
                ? 'hoverboard'
                : 'run';
    const speedRatio = THREE.MathUtils.clamp((this.speed - 16) / 22, 0, 1);
    this.courier.update(dt, {
      mode,
      time: this.animTime,
      speedRatio,
      laneTilt: THREE.MathUtils.clamp(laneDelta * 0.55, -1, 1),
      yOffset: Math.max(0, this.playerY - this.groundY),
    });

    // Dynamic chase camera with stride bob, lane banking tilt, landing dip & adrenaline FOV kick
    let shakeX = 0;
    let shakeY = 0;
    if (this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - dt);
      shakeX = (Math.random() - 0.5) * this.shakeMagnitude;
      shakeY = (Math.random() - 0.5) * this.shakeMagnitude;
    }
    this.landingDip = THREE.MathUtils.lerp(this.landingDip, 0, Math.min(1, dt * 11));
    this.strideKick = THREE.MathUtils.lerp(this.strideKick, 0, Math.min(1, dt * 16));
    this.nearMissBoost = Math.max(0, this.nearMissBoost - dt);

    const grounded = this.powerups.jetpack <= 0 && this.playerY <= this.groundY + 0.12 && this.rollTimer <= 0;
    const strideBob = grounded ? Math.sin(this.animTime * (11.2 + speedRatio * 6.5) * 2) * 0.028 : 0;

    const camTargetX = this.playerX * 0.62;
    const camTargetY = 4.45 + this.playerY * 0.66 - this.landingDip - this.strideKick + strideBob;
    const camTargetZ = 8.15 + (this.powerups.jetpack > 0 ? 1.5 : 0);
    this.camera.position.x = THREE.MathUtils.lerp(this.camera.position.x, camTargetX, Math.min(1, dt * 8)) + shakeX;
    this.camera.position.y = THREE.MathUtils.lerp(this.camera.position.y, camTargetY, Math.min(1, dt * 9)) + shakeY;
    this.camera.position.z = THREE.MathUtils.lerp(this.camera.position.z, camTargetZ, Math.min(1, dt * 5));
    this.camera.lookAt(this.playerX * 0.45, 1.52 + this.playerY * 0.6, -10.5);

    // Subtle Dutch-tilt bank into lane swaps for authentic kinetic running feel
    const targetBank = THREE.MathUtils.clamp(-laneDelta * 0.022, -0.045, 0.045);
    this.camera.rotation.z = THREE.MathUtils.lerp(this.camera.rotation.z, targetBank, Math.min(1, dt * 12));

    const targetFov = 61 + speedRatio * 10 + (this.powerups.jetpack > 0 ? 7 : 0) + (this.nearMissBoost > 0 ? 3.5 : 0);
    this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, Math.min(1, dt * 5));
    this.camera.updateProjectionMatrix();

    // Check finish line! Must collect all target parcels to advance.
    if (this.distanceRun >= this.currentConfig.distance) {
      if (this.parcelsCollected < this.currentConfig.targetParcels) {
        this.triggerMissingParcels();
      } else {
        this.handleVictory();
      }
      return;
    }

    // Throttled HUD update (~20 Hz keeps DOM snappy & lightweight)
    this.hudTimer += dt;
    if (this.hudTimer >= 0.05) {
      this.hudTimer = 0;
      this.callbacks.onHudUpdate(this.buildHudState());
    }
  }

  private updateObstacles(dt: number): void {
    const isRolling = this.rollTimer > 0;
    const playerH = isRolling ? 0.85 : 1.72;
    const playerBottom = this.playerY;
    const playerTop = this.playerY + playerH;

    for (const obs of this.obstacles) {
      if (obs.destroyed) continue;

      // Move oncoming traffic when close enough to enter camera view
      if (obs.data.type === 'moving_vehicle' && obs.data.speed) {
        const rel = obs.currentZ - this.distanceRun;
        if (rel < 95 && rel > -20) {
          obs.currentZ -= obs.data.speed * dt;
          obs.mesh.position.z = -obs.currentZ;
        }
      }

      if (this.powerups.jetpack > 0 || this.invulnTimer > 0) continue;

      const relZ = obs.currentZ - this.distanceRun;
      const halfLen = obs.data.length * 0.5;
      if (relZ > halfLen + 0.55 || relZ < -halfLen - 0.55) continue;

      // Ramps are climbable, never harmful
      if (obs.data.type === 'ramp') continue;

      const obsX = LANE_POSITIONS[obs.data.lane];
      const dx = Math.abs(this.playerX - obsX);

      // Adrenaline Near-Miss reward when shaving right past a hazard!
      if (!obs.nearMissed && relZ <= 0.25 && relZ >= -halfLen - 0.4) {
        const closeSide = dx > PLAYER_HALF_W + 0.72 && dx < PLAYER_HALF_W + 1.85;
        const cleanJump = obs.data.type === 'low_barrier' && dx < 1.1 && playerBottom >= 1.02;
        const cleanSlide = obs.data.type === 'high_gate' && dx < 1.1 && playerTop <= 1.24;
        if (closeSide || cleanJump || cleanSlide) {
          obs.nearMissed = true;
          this.score += 50;
          this.nearMissBoost = 0.4;
          this.audio.nearMiss();
          this.callbacks.onHaptic('light');
          this.callbacks.onPopup(cleanJump ? 'NICE JUMP! +50' : cleanSlide ? 'SMOOTH! +50' : 'CLOSE CALL! +50', '#38bdf8');
          this.particles.burst(this.playerX, this.playerY + 1.0, 0, 0x38bdf8, 6, 5, -8, 0.7, 0.28);
        }
      }

      if (dx > PLAYER_HALF_W + 0.72) continue;

      if (obs.data.type === 'low_barrier') {
        if (playerBottom >= 1.02) continue; // cleanly jumped over!
      } else if (obs.data.type === 'high_gate') {
        if (playerTop <= 1.24 || playerBottom >= 2.55) continue; // cleanly slid under or jumped over!
      } else {
        // Vehicle / bus / taxi / van
        if (obs.data.isRoofable && playerBottom >= obs.data.height - 0.55) continue;
        if (playerBottom >= obs.data.height - 0.25) continue;
      }

      // Collision detected!
      if (this.powerups.hoverboard > 0) {
        this.consumeHoverboardSmash();
        return;
      }

      // Side-swipe glance vs head-on impact (opening chase never causes instant caught death)
      const isSideGlance = dx > 0.72;
      if (isSideGlance && this.stumbleTimer <= 0 && (!this.hasStumbled || this.chaserTimer <= 0)) {
        this.triggerStumble(obsX);
      } else if (isSideGlance && this.hasStumbled && this.chaserTimer > 0) {
        this.triggerCrash('caught');
      } else {
        this.triggerCrash('crash');
      }
      return;
    }
  }

  private consumeHoverboardSmash(): void {
    this.powerups.hoverboard = 0;
    this.invulnTimer = 1.35;
    this.shakeTimer = 0.28;
    this.shakeMagnitude = 0.35;
    this.audio.smash();
    this.callbacks.onHaptic('heavy');
    this.callbacks.onPopup('SMASH!', '#22d3ee');

    // Blast away nearby obstacles ahead for a heroic recovery
    for (const obs of this.obstacles) {
      if (obs.destroyed) continue;
      const rel = obs.currentZ - this.distanceRun;
      if (rel > -4 && rel < 18) {
        obs.destroyed = true;
        obs.mesh.visible = false;
        this.particles.burst(
          LANE_POSITIONS[obs.data.lane],
          1.2,
          -rel,
          0xff7b3d,
          14,
          10,
          -14,
          1.2,
          0.6
        );
      }
    }
  }

  private triggerStumble(obsX: number): void {
    this.stumbleTimer = 0.45;
    this.invulnTimer = 0.75;
    this.hasStumbled = true;
    this.chaserTimer = 5.5;
    this.shakeTimer = 0.22;
    this.shakeMagnitude = 0.24;
    // Bounce back toward previous lane safely
    if (this.prevLane !== this.lane) {
      this.lane = this.prevLane;
    } else {
      this.lane = obsX < this.playerX ? Math.min(2, this.lane + 1) as 0 | 1 | 2 : Math.max(0, this.lane - 1) as 0 | 1 | 2;
    }
    this.audio.stumble();
    this.callbacks.onHaptic('medium');
    this.callbacks.onPopup('WATCH OUT!', '#fb923c');
    this.particles.burst(this.playerX, this.playerY + 1, 0, 0xfbbf24, 10, 6, -12, 0.85, 0.4);
  }

  private triggerCrash(reason: 'crash' | 'caught'): void {
    this.failReason = reason;
    this.phase = 'gameover';
    this.input.setEnabled(false);
    this.shakeTimer = 0.35;
    this.shakeMagnitude = 0.42;
    this.audio.stopMusic();
    this.audio.crash();
    this.callbacks.onHaptic('heavy');
    this.particles.burst(this.playerX, this.playerY + 1, 0, 0xef4444, 22, 9, -14, 1.15, 0.65);

    // Keep coins collected during the attempt so progress always feels rewarding
    this.store.awardRunCoins(this.coinsCollected);
    this.callbacks.onPhaseChange('gameover', this.buildHudState());
  }

  private resetPlayerOnFinish(): void {
    this.powerups.jetpack = 0;
    this.powerups.hoverboard = 0;
    this.powerups.magnet = 0;
    this.powerups.multiplier = 0;
    this.courier.setPowerupVisuals(false, false);
    this.clearJetpackCoins();
    this.playerY = 0;
    this.groundY = 0;
    this.playerVy = 0;
    this.rollTimer = 0;
    this.courier.root.position.set(this.playerX, 0, 0);
    this.courier.shadow.position.set(this.playerX, 0.03, 0);
  }

  private triggerMissingParcels(): void {
    this.resetPlayerOnFinish();
    this.failReason = 'parcels';
    this.phase = 'gameover';
    this.input.setEnabled(false);
    this.audio.stopMusic();
    this.audio.stumble();
    this.callbacks.onHaptic('medium');
    this.callbacks.onPopup('MISSING PARCELS!', '#fb923c');

    // Keep coins collected during the run, but do not unlock the next level
    this.store.awardRunCoins(this.coinsCollected);
    this.callbacks.onPhaseChange('gameover', this.buildHudState());
  }

  private handleVictory(): void {
    this.resetPlayerOnFinish();
    this.phase = 'victory';
    this.input.setEnabled(false);
    this.audio.stopMusic();
    this.audio.victory();
    this.callbacks.onHaptic('success');
    this.particles.confetti(this.playerX, this.playerY, 0);

    // All target parcels are guaranteed collected on victory; reward time, coins, and bonus parcels
    const metTime = this.elapsedSec <= this.currentConfig.parTimeSec;
    const metCoins = this.coinsCollected >= this.currentConfig.targetCoins * 0.7;
    const bonusParcel = this.parcelsCollected > this.currentConfig.targetParcels;
    const stars = metTime && (metCoins || bonusParcel) ? 3 : metTime || metCoins || bonusParcel ? 2 : 1;

    const bonusScore = this.parcelsCollected * 250 + Math.max(0, Math.round((this.currentConfig.parTimeSec - this.elapsedSec) * 40));
    this.score += bonusScore;

    const res = this.store.recordLevelComplete(
      this.currentConfig.id,
      this.score,
      this.coinsCollected,
      stars
    );
    this.starsEarned = res.stars;
    this.rewardCoins = res.rewardCoins;
    this.newBest = res.newBest;
    this.callbacks.onPhaseChange('victory', this.buildHudState());
  }

  private updatePickups(dt: number): void {
    const magnetOn = this.powerups.magnet > 0;
    const mult = this.powerups.multiplier > 0 ? 2 : 1;

    for (const pk of this.pickups) {
      if (pk.collected) continue;
      const relZ = pk.data.z - this.distanceRun;
      if (relZ < -5) continue;
      if (relZ > 75) continue;

      // Spin & gentle float
      pk.mesh.rotation.y += dt * (pk.data.type === 'coin' ? 4.2 : 2.6);
      if (pk.data.type !== 'coin') {
        pk.mesh.position.y = pk.baseY + Math.sin(this.animTime * 4 + pk.data.z * 0.2) * 0.16;
      }

      // Coin Magnet pull + Jetpack auto-collects parcels overhead so flight never makes levels unwinnable
      if (pk.data.type === 'coin' && magnetOn && relZ < 16 && relZ > -2) {
        pk.magnetized = true;
      }
      if (pk.data.type === 'parcel' && this.powerups.jetpack > 0 && relZ < 18 && relZ > -2) {
        pk.magnetized = true;
      }
      if (pk.magnetized) {
        pk.mesh.position.x = THREE.MathUtils.lerp(pk.mesh.position.x, this.playerX, Math.min(1, dt * 16));
        pk.mesh.position.y = THREE.MathUtils.lerp(pk.mesh.position.y, this.playerY + 1.0, Math.min(1, dt * 16));
        const dx = Math.abs(pk.mesh.position.x - this.playerX);
        if (dx < 1.45 && Math.abs(relZ) < 2.8) {
          this.collectPickup(pk, mult);
        }
        continue;
      }

      // Normal pickup collision check
      const dx = Math.abs(pk.mesh.position.x - this.playerX);
      const dy = Math.abs(pk.mesh.position.y - (this.playerY + 0.95));
      const rangeZ = pk.data.type === 'coin' ? 1.35 : 1.55;
      const rangeX = pk.data.type === 'coin' ? 0.95 : 1.15;
      const rangeY = pk.data.type === 'coin' ? 1.25 : 1.5;

      if (Math.abs(relZ) <= rangeZ && dx <= rangeX && dy <= rangeY) {
        this.collectPickup(pk, mult);
      }
    }

    // Jetpack sky coin stream
    for (const jc of this.jetpackCoins) {
      if (jc.collected) continue;
      jc.mesh.rotation.y += dt * 4.5;
      const relZ = jc.z - this.distanceRun;
      if (Math.abs(relZ) < 1.5 && Math.abs(jc.mesh.position.x - this.playerX) < 1.2 && Math.abs(jc.mesh.position.y - (this.playerY + 0.8)) < 1.6) {
        jc.collected = true;
        jc.mesh.visible = false;
        this.coinsCollected += mult;
        this.score += 20 * mult;
        this.combo++;
        this.comboTimer = 1.6;
        this.audio.coin(this.combo);
        this.particles.burst(this.playerX, this.playerY + 1.0, 0, 0xffd166, 4, 4, -8, 0.7, 0.25);
      }
    }
  }

  private collectPickup(pk: ActivePickup, mult: number): void {
    pk.collected = true;
    pk.mesh.visible = false;
    const t = pk.data.type;

    if (t === 'coin') {
      this.coinsCollected += mult;
      this.score += 15 * mult;
      this.combo++;
      this.comboTimer = 1.6;
      this.audio.coin(this.combo);
      this.particles.burst(this.playerX, this.playerY + 1.0, 0, 0xffd166, 4, 4.5, -10, 0.7, 0.28);
    } else if (t === 'parcel') {
      this.parcelsCollected++;
      this.score += 120 * mult;
      this.audio.parcel();
      if (this.parcelsCollected === this.currentConfig.targetParcels) {
        this.callbacks.onHaptic('success');
        this.callbacks.onPopup('ALL PARCELS! DELIVER!', '#22c55e');
      } else {
        this.callbacks.onHaptic('medium');
        this.callbacks.onPopup(`PARCEL ${this.parcelsCollected}/${this.currentConfig.targetParcels}`, '#ff7b3d');
      }
      this.particles.burst(this.playerX, this.playerY + 1.2, 0, 0xff7b3d, 14, 7, -12, 0.95, 0.48);
    } else if (t === 'magnet' || t === 'hoverboard' || t === 'jetpack' || t === 'multiplier') {
      this.activatePowerup(t);
    }
  }

  private buildHudState(): RunHudState {
    return {
      levelId: this.currentConfig.id,
      levelName: this.currentConfig.name,
      worldId: this.currentConfig.world,
      progress: THREE.MathUtils.clamp(this.distanceRun / Math.max(1, this.currentConfig.distance), 0, 1),
      distanceRun: Math.min(this.currentConfig.distance, Math.floor(this.distanceRun)),
      distanceTotal: this.currentConfig.distance,
      coins: this.coinsCollected,
      parcels: this.parcelsCollected,
      targetParcels: this.currentConfig.targetParcels,
      score: Math.floor(this.score),
      combo: this.combo,
      speed: Math.round(this.speed),
      elapsedSec: this.elapsedSec,
      parTimeSec: this.currentConfig.parTimeSec,
      multiplier: this.powerups.multiplier > 0 ? 2 : 1,
      boardCharge: Math.floor(this.boardCharge),
      boardActive: this.powerups.hoverboard > 0,
      chaserClose: this.chaserTimer > 0,
      powerups: { ...this.powerups },
      starsEarned: this.starsEarned,
      rewardCoins: this.rewardCoins,
      failReason: this.failReason,
      newBest: this.newBest,
    };
  }

  private handleResize(): void {
    const w = Math.max(1, this.canvas.clientWidth || window.innerWidth);
    const h = Math.max(1, this.canvas.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
    if (this.composer) {
      this.composer.setSize(w, h);
    }
  }

  dispose(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    window.removeEventListener('resize', this.handleResize);
    this.input.dispose();
    this.clearJetpackCoins();
    this.coinSkyGeo.dispose();
    this.coinSkyMat.dispose();
    this.particles.dispose();
    this.worldBuilder.dispose();
    this.textures.dispose();
    for (const rt of this.envCache.values()) rt.dispose();
    this.envCache.clear();
    this.pmrem.dispose();
    this.renderer.dispose();
  }
}
