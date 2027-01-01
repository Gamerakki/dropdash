import * as THREE from 'three';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { AssetLibrary } from './assets';

/**
 * A fully dressed human built from the Quaternius Universal Base Character (CC0) and animated with the
 * Universal Animation Library (CC0). Both share one UE-style skeleton, so clips apply 1:1.
 *
 * The free base character ships as a bare body, so the outfit is made from "shell" layers: copies of the
 * skinned body, pushed out along the normals and trimmed per region in the fragment shader (jacket,
 * pants, shoes). Because they share the body's skeleton they deform exactly like skin under every clip.
 */

export interface OutfitStyle {
  jacket: number;
  pants: number;
  shoes: number;
  cap: number;
  hair: number;
  stripe: number; // reflective / hi-vis trim
  pack: { color: number; glow: number } | null;
  officer?: boolean; // hi-vis vest instead of trim bands
  bodyKey?: 'courier_body' | 'courier_female';
  hairKey?:
    | 'courier_hair'
    | 'courier_hair_parted'
    | 'courier_hair_buns'
    | 'courier_hair_long'
    | 'courier_hair_buzzed_female';
  beardKey?: 'courier_hair_beard';
  showCap?: boolean;
}

export type ClipName =
  | 'idle' | 'sprint' | 'jog' | 'jumpStart' | 'jumpLoop' | 'jumpLand'
  | 'slideStart' | 'slideLoop' | 'slideExit' | 'hit' | 'knockback' | 'death'
  | 'dance' | 'crouch' | 'float';

const CLIP_SOURCE: Record<ClipName, string> = {
  idle: 'Idle_Loop',
  sprint: 'Sprint_Loop',
  jog: 'Jog_Fwd_Loop',
  jumpStart: 'Jump_Start',
  jumpLoop: 'Jump_Loop',
  jumpLand: 'Jump_Land',
  slideStart: 'Slide_Start',
  slideLoop: 'Slide_Loop',
  slideExit: 'Slide_Exit',
  hit: 'Hit_Chest',
  knockback: 'Hit_Knockback',
  death: 'Death01',
  dance: 'Dance_Loop',
  crouch: 'Crouch_Idle_Loop',
  float: 'NinjaJump_Idle_Loop',
};

export interface PlayOptions {
  fade?: number;
  speed?: number;
  once?: boolean;
  at?: number;
  restart?: boolean;
}

// ---------------------------------------------------------------------------------------------
// Region weights: which part of the body each vertex belongs to (from skin weights)
// ---------------------------------------------------------------------------------------------
const REGIONS_READY = '__dropdashRegions';

function boneGroup(name: string): number {
  if (/^spine_0[123]$/.test(name)) return 0; // torso
  if (/^(clavicle|upperarm|lowerarm)_/.test(name)) return 1; // arm
  if (/^(thigh|calf)_/.test(name)) return 2; // leg
  if (/^(foot|ball)_/.test(name)) return 3; // foot
  if (name === 'pelvis') return 4;
  if (/^(hand|index|middle|ring|pinky|thumb)_/.test(name)) return 5;
  if (/^(neck_01|Head)/.test(name)) return 6;
  return -1;
}

function prepareRegions(mesh: THREE.SkinnedMesh): void {
  const g = mesh.geometry;
  if (g.userData[REGIONS_READY]) return;
  const groups = mesh.skeleton.bones.map((b) => boneGroup(b.name));
  const idx = g.getAttribute('skinIndex');
  const wt = g.getAttribute('skinWeight');
  const n = g.getAttribute('position').count;
  const a = new Float32Array(n * 4); // torso, arm, leg, foot
  const b = new Float32Array(n * 4); // pelvis, hand, neck+head
  for (let v = 0; v < n; v++) {
    for (let k = 0; k < 4; k++) {
      const grp = groups[idx.getComponent(v, k)];
      const w = wt.getComponent(v, k);
      if (grp >= 0 && grp <= 3) a[v * 4 + grp] += w;
      else if (grp >= 4) b[v * 4 + (grp - 4)] += w;
    }
  }
  g.setAttribute('aRegA', new THREE.BufferAttribute(a, 4));
  g.setAttribute('aRegB', new THREE.BufferAttribute(b, 4));
  g.userData[REGIONS_READY] = true;
}

// The base body is a muscular anatomy sculpt. Clothes must not echo every muscle, so the shells use a
// volume-preserving Taubin-smoothed copy of the body (same topology + skin weights, so it deforms identically).
const smoothCache = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();

function smoothedShellGeometry(
  src: THREE.BufferGeometry,
  iterations = 16,
  lambda = 0.5,
  mu = -0.52
): THREE.BufferGeometry {
  const cached = smoothCache.get(src);
  if (cached) return cached;
  const pos = src.getAttribute('position');
  const index = src.getIndex();
  if (!index) return src;
  const n = pos.count;

  // weld duplicated vertices (UV / normal seams) so smoothing does not tear the mesh
  const ids = new Map<string, number>();
  const uid = new Int32Array(n);
  const base: number[] = [];
  for (let v = 0; v < n; v++) {
    const key = `${Math.round(pos.getX(v) * 2e4)},${Math.round(pos.getY(v) * 2e4)},${Math.round(pos.getZ(v) * 2e4)}`;
    let id = ids.get(key);
    if (id === undefined) {
      id = base.length / 3;
      ids.set(key, id);
      base.push(pos.getX(v), pos.getY(v), pos.getZ(v));
    }
    uid[v] = id;
  }
  const m = base.length / 3;
  const nb: Set<number>[] = Array.from({ length: m }, () => new Set<number>());
  const tri = index.count / 3;
  for (let t = 0; t < tri; t++) {
    const a = uid[index.getX(t * 3)];
    const b = uid[index.getX(t * 3 + 1)];
    const c = uid[index.getX(t * 3 + 2)];
    nb[a].add(b).add(c);
    nb[b].add(a).add(c);
    nb[c].add(a).add(b);
  }
  const adj = nb.map((s) => Array.from(s));
  let cur = Float32Array.from(base);
  let nxt = new Float32Array(cur.length);
  for (let it = 0; it < iterations; it++) {
    const step = it % 2 === 0 ? lambda : mu;
    for (let i = 0; i < m; i++) {
      const list = adj[i];
      if (list.length === 0) {
        nxt[i * 3] = cur[i * 3];
        nxt[i * 3 + 1] = cur[i * 3 + 1];
        nxt[i * 3 + 2] = cur[i * 3 + 2];
        continue;
      }
      let ax = 0;
      let ay = 0;
      let az = 0;
      for (const j of list) {
        ax += cur[j * 3];
        ay += cur[j * 3 + 1];
        az += cur[j * 3 + 2];
      }
      const k = 1 / list.length;
      nxt[i * 3] = cur[i * 3] + step * (ax * k - cur[i * 3]);
      nxt[i * 3 + 1] = cur[i * 3 + 1] + step * (ay * k - cur[i * 3 + 1]);
      nxt[i * 3 + 2] = cur[i * 3 + 2] + step * (az * k - cur[i * 3 + 2]);
    }
    [cur, nxt] = [nxt, cur];
  }

  // area-weighted normals on the welded, smoothed surface
  const nrm = new Float32Array(m * 3);
  const va = new THREE.Vector3();
  const vb = new THREE.Vector3();
  const vc = new THREE.Vector3();
  for (let t = 0; t < tri; t++) {
    const a = uid[index.getX(t * 3)];
    const b = uid[index.getX(t * 3 + 1)];
    const c = uid[index.getX(t * 3 + 2)];
    va.fromArray(cur, a * 3);
    vb.fromArray(cur, b * 3);
    vc.fromArray(cur, c * 3);
    vb.sub(va);
    vc.sub(va);
    vb.cross(vc);
    for (const id of [a, b, c]) {
      nrm[id * 3] += vb.x;
      nrm[id * 3 + 1] += vb.y;
      nrm[id * 3 + 2] += vb.z;
    }
  }
  const outPos = new Float32Array(n * 3);
  const outNrm = new Float32Array(n * 3);
  for (let v = 0; v < n; v++) {
    const id = uid[v];
    outPos[v * 3] = cur[id * 3];
    outPos[v * 3 + 1] = cur[id * 3 + 1];
    outPos[v * 3 + 2] = cur[id * 3 + 2];
    const x = nrm[id * 3];
    const y = nrm[id * 3 + 1];
    const z = nrm[id * 3 + 2];
    const len = Math.hypot(x, y, z) || 1;
    outNrm[v * 3] = x / len;
    outNrm[v * 3 + 1] = y / len;
    outNrm[v * 3 + 2] = z / len;
  }
  const geo = src.clone();
  geo.setAttribute('position', new THREE.BufferAttribute(outPos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(outNrm, 3));
  geo.computeBoundingSphere();
  smoothCache.set(src, geo);
  return geo;
}

// ---------------------------------------------------------------------------------------------
// Shell clothing material
// ---------------------------------------------------------------------------------------------
type ShellKind = 'jacket' | 'pants';

const SHELL_DISCARD: Record<ShellKind, string> = {
  jacket: `
    float sMask = 0.0; float dark = 0.0; float zip = 0.0; float logo = 0.0; float strap = 0.0;
    float armW = vRegA.y;
    // Straight horizontal hem above hip/thigh split + clean wrist cuff + smooth round neckline
    if (vRegB.z > 0.42 || vRegB.y > 0.45) discard;
    if (armW < 0.5 && vRest.y < uHemY) discard;
    if (armW >= 0.5 && abs(vRest.x) > uWristX) discard;
    if (vRest.y > uNeckY + 0.008 && length(vec2(vRest.x, vRest.z + uNeckZ)) < uNeckCutR) discard;
    if (uVest > 0.5) {
      sMask = armW < 0.5 ? 1.0 : 0.0;
    } else {
      float tb = step(uBandA.x, vRest.y) * step(vRest.y, uBandA.y) + step(uBandA.z, vRest.y) * step(vRest.y, uBandA.w);
      float ab = step(uArmBand.x, abs(vRest.x)) * step(abs(vRest.x), uArmBand.y);
      sMask = armW < 0.5 ? clamp(tb, 0.0, 1.0) : ab;
    }
    dark = armW < 0.5 ? step(vRest.y, uHemY + 0.045) : step(uCuffX, abs(vRest.x));
    if (armW < 0.5 && vRest.z > 0.0) {
      zip = step(abs(vRest.x), 0.0045) * step(uHemY + 0.045, vRest.y) * step(vRest.y, uNeckY);
      logo = step(abs(vRest.x - uLogoPos.x) + abs(vRest.y - uLogoPos.y), 0.024);
    }
    // Skinned backpack straps wrap continuously over shoulders without arm-weight clipping
    if (uPackStraps > 0.5 && vRest.y > uHemY + 0.08 && abs(vRest.x) < uStrapRange.y + 0.03) {
      float sx = abs(vRest.x);
      strap = step(uStrapRange.x, sx) * step(sx, uStrapRange.y);
    }`,
  pants: `
    float sMask = 0.0; float dark = 0.0; float zip = 0.0; float logo = 0.0; float strap = 0.0;
    if (vRest.y > uWaistY || vRest.y < uAnkleY || vRegA.y > 0.35 || vRegA.x > 0.7) discard;
    dark = 1.0 - step(uCuffY, vRest.y);`,
};

function fabricTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 2) {
    for (let x = 0; x < 128; x += 2) {
      const v = ((x + y) / 2) % 4 < 2 ? 150 : 108;
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(x, y, 2, 2);
    }
  }
  for (let i = 0; i < 900; i++) {
    const v = 90 + Math.random() * 90;
    ctx.fillStyle = `rgba(${v},${v},${v},0.22)`;
    ctx.fillRect(Math.random() * 128, Math.random() * 128, 1, 1);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(26, 26);
  tex.anisotropy = 4;
  return tex;
}

let sharedFabric: THREE.CanvasTexture | null = null;

interface ShellUniforms {
  [k: string]: { value: unknown };
}

function createShellMaterial(kind: ShellKind, color: number, stripe: number, thick: number): {
  material: THREE.MeshStandardMaterial;
  uniforms: ShellUniforms;
} {
  sharedFabric ??= fabricTexture();
  const material = new THREE.MeshStandardMaterial({
    color,
    roughness: 0.84,
    metalness: 0,
    bumpMap: sharedFabric,
    bumpScale: 0.55,
    envMapIntensity: 0.45,
  });
  const uniforms: ShellUniforms = {
    uThick: { value: thick },
    uStripe: { value: new THREE.Color(stripe) },
    uGlow: { value: 0.0 },
    uHemY: { value: 0.9 },
    uWaistY: { value: 1.0 },
    uCuffY: { value: 0.1 },
    uAnkleY: { value: 0.09 },
    uVest: { value: 0 },
    uBandA: { value: new THREE.Vector4(0, 0, 0, 0) },
    uArmBand: { value: new THREE.Vector2(0, 0) },
    uNeckY: { value: 1.5 },
    uNeckZ: { value: 0.022 },
    uNeckCutR: { value: 0.072 },
    uStrapRange: { value: new THREE.Vector2(0.092, 0.13) },
    uCuffX: { value: 0.6 },
    uWristX: { value: 0.69 },
    uPackStraps: { value: 0 },
    uLogoPos: { value: new THREE.Vector2(0.095, 1.38) },
    uAccent: { value: new THREE.Color(0xff5a2a) },
    uFlare: { value: 0 },
    uFlareTop: { value: 1.2 },
  };
  material.customProgramCacheKey = () => `dropdash_shell_${kind}`;
  material.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         attribute vec4 aRegA; attribute vec4 aRegB;
         varying vec4 vRegA; varying vec4 vRegB; varying vec3 vRest;
         uniform float uThick; uniform float uFlare; uniform float uFlareTop; uniform float uHemY;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         vRegA = aRegA; vRegB = aRegB; vRest = position;
         transformed += normalize(normal) * uThick;
         ${kind === 'jacket' ? `float hf = clamp((uFlareTop - position.y) / max(0.05, uFlareTop - uHemY), 0.0, 1.0);
         hf = hf * hf * step(0.6, aRegA.x);
         transformed.xz += normalize(normal.xz + vec2(0.0001)) * hf * uFlare;` : ''}`
      );
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         varying vec4 vRegA; varying vec4 vRegB; varying vec3 vRest;
         uniform vec3 uStripe; uniform float uGlow;
         uniform float uHemY; uniform float uWaistY; uniform float uCuffY; uniform float uAnkleY;
         uniform float uVest; uniform vec4 uBandA; uniform vec2 uArmBand;
         uniform float uNeckY; uniform float uNeckZ; uniform float uNeckCutR;
         uniform vec2 uStrapRange; uniform float uCuffX; uniform float uWristX; uniform float uPackStraps;
         uniform vec2 uLogoPos; uniform vec3 uAccent;`
      )
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\n${SHELL_DISCARD[kind]}`)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
         diffuseColor.rgb = mix(diffuseColor.rgb, uStripe, sMask);
         diffuseColor.rgb *= 1.0 - 0.24 * dark;
         diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.12, 0.13, 0.15), zip);
         diffuseColor.rgb = mix(diffuseColor.rgb, uAccent, logo);
         diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.08, 0.1, 0.14), strap);`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
         roughnessFactor = mix(roughnessFactor, ${kind === 'jacket' ? '0.3' : '0.6'}, sMask);`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
         totalEmissiveRadiance += uStripe * sMask * uGlow;`
      );
  };
  return { material, uniforms };
}

// ---------------------------------------------------------------------------------------------
// Props: delivery cap and backpack
// ---------------------------------------------------------------------------------------------
function logoTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 64, 64);
  ctx.translate(32, 32);
  ctx.rotate(Math.PI / 4);
  ctx.fillStyle = '#ff5a2a';
  ctx.fillRect(-16, -16, 32, 32);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(-7, -7, 14, 14);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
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

export interface BackpackParts {
  group: THREE.Group;
  packMat: THREE.MeshStandardMaterial;
  glowMat: THREE.MeshStandardMaterial;
  jetpack: THREE.Group;
}

/** Insulated delivery backpack, 0.42 wide. Back face (emblem + LED strip) points toward -Z. */
export function buildDeliveryBackpack(packColor: number, glowColor: number): BackpackParts {
  const group = new THREE.Group();
  const packMat = new THREE.MeshStandardMaterial({ color: packColor, roughness: 0.42, metalness: 0.05, envMapIntensity: 0.9 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.7, metalness: 0.15 });
  const glowMat = new THREE.MeshStandardMaterial({ color: glowColor, emissive: glowColor, emissiveIntensity: 1.4, roughness: 0.25 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.5 });

  const geo = new THREE.ExtrudeGeometry(roundedBoxShape(0.42, 0.46, 0.08), {
    depth: 0.2,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.022,
    bevelSegments: 3,
  });
  geo.translate(0, 0, -0.1);
  const body = new THREE.Mesh(geo, packMat);

  const lid = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.07, 0.28), darkMat);
  lid.position.y = 0.22;
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.066, 0.014, 6, 12, Math.PI), darkMat);
  handle.position.set(0, 0.25, 0);
  const led = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.036, 0.024), glowMat);
  led.position.set(0, 0.09, -0.135);
  const emblem = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.13, 0.02), whiteMat);
  emblem.position.set(0, -0.06, -0.135);
  emblem.rotation.z = Math.PI / 4;
  const inner = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.024), packMat);
  inner.position.set(0, -0.06, -0.137);
  inner.rotation.z = Math.PI / 4;
  group.add(body, lid, handle, led, emblem, inner);

  const jetpack = new THREE.Group();
  const metalMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.85, roughness: 0.2 });
  const flameMat = new THREE.MeshStandardMaterial({ color: 0xff7b00, emissive: 0xff5500, emissiveIntensity: 2.2 });
  for (const side of [-1, 1]) {
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.085, 0.4, 12), metalMat);
    tank.position.set(side * 0.285, -0.02, 0);
    const nozzle = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.18, 12), flameMat);
    nozzle.position.set(side * 0.285, -0.3, 0);
    nozzle.rotation.x = Math.PI;
    jetpack.add(tank, nozzle);
  }
  jetpack.visible = false;
  group.add(jetpack);
  group.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  return { group, packMat, glowMat, jetpack };
}

/** Re-parents an object already placed in rig space onto a bone, preserving its world placement. */
function mountOnBone(bone: THREE.Object3D, obj: THREE.Object3D): void {
  obj.updateMatrixWorld(true);
  bone.updateWorldMatrix(true, false);
  const m = new THREE.Matrix4().copy(bone.matrixWorld).invert().multiply(obj.matrixWorld);
  m.decompose(obj.position, obj.quaternion, obj.scale);
  bone.add(obj);
}

// ---------------------------------------------------------------------------------------------
// HumanRig
// ---------------------------------------------------------------------------------------------
export class HumanRig {
  /** Faces -Z, feet on y = 0. */
  public readonly root = new THREE.Group();
  public readonly mixer: THREE.AnimationMixer;
  public pack: BackpackParts | null = null;
  // Secondary-motion spring for the delivery backpack (lags behind jumps, lane swaps and landings)
  private packBaseQuat = new THREE.Quaternion();
  private packBasePos = new THREE.Vector3();
  private packPitch = 0;
  private packPitchV = 0;
  private packRoll = 0;
  private packRollV = 0;
  private packBob = 0;
  private packBobV = 0;
  private prevRootPos = new THREE.Vector3();
  private prevRootVel = new THREE.Vector3();
  private hasPrevRoot = false;
  private jacketU: ShellUniforms | null = null;
  private flare = 0.004;
  private flareV = 0;
  private hairMesh: THREE.Mesh | null = null;
  private hairBaseQuat = new THREE.Quaternion();
  private hairPitch = 0;
  private hairPitchV = 0;
  private hairRoll = 0;
  private hairRollV = 0;
  public onFootfall: ((side: 'l' | 'r') => void) | null = null;

  private readonly model: THREE.Group;
  private readonly actions = new Map<ClipName, THREE.AnimationAction>();
  private current: THREE.AnimationAction | null = null;
  private currentName: ClipName | null = null;
  private readonly shells: { kind: ShellKind; material: THREE.MeshStandardMaterial; uniforms: ShellUniforms }[] = [];
  private capMat: THREE.MeshStandardMaterial | null = null;
  private readonly sneakerUpperMat: THREE.MeshStandardMaterial;
  private readonly sneakerAccentMat: THREE.MeshStandardMaterial;
  private readonly bodyMat: THREE.MeshStandardMaterial;
  private hairMat: THREE.MeshStandardMaterial | null = null;
  private beardMat: THREE.MeshStandardMaterial | null = null;
  private browMats: THREE.MeshStandardMaterial[] = [];
  private readonly footL: THREE.Object3D | null;
  private readonly footR: THREE.Object3D | null;
  private readonly footRestY: number;
  private footDown = { l: true, r: true };
  private readonly tmp = new THREE.Vector3();
  private readonly tmp2 = new THREE.Vector3();
  private readonly tmp3 = new THREE.Vector3();
  private readonly tmpQ1 = new THREE.Quaternion();
  private readonly tmpQ2 = new THREE.Quaternion();
  private readonly tmpQ3 = new THREE.Quaternion();
  private readonly tmpE = new THREE.Euler();

  constructor(assets: AssetLibrary, style: OutfitStyle) {
    const src = assets.get(style.bodyKey ?? 'courier_body') ?? assets.get('courier_body');
    const animSrc = assets.get('courier_anims');
    if (!src || !animSrc) throw new Error('courier assets missing');

    this.model = SkeletonUtils.clone(src.scene) as THREE.Group;
    const model = this.model;
    const bones = new Map<string, THREE.Object3D>();
    const skinned: THREE.SkinnedMesh[] = [];
    model.traverse((o) => {
      if (o.name) bones.set(o.name, o);
      const sm = o as THREE.SkinnedMesh;
      if (sm.isSkinnedMesh) skinned.push(sm);
    });
    model.updateMatrixWorld(true);

    // Natural skin & eyebrows: clone materials so characters and officer stay independent.
    for (const sm of skinned) {
      sm.frustumCulled = false;
      sm.castShadow = true;
      sm.receiveShadow = true;
      const m = sm.material as THREE.MeshStandardMaterial;
      if (m.isMeshStandardMaterial) {
        if (/Hair/i.test(m.name)) {
          const bm = m.clone();
          bm.metalness = 0;
          bm.roughness = 0.8;
          bm.color.setHex(style.hair);
          sm.material = bm;
          this.browMats.push(bm);
        } else {
          m.metalness = 0;
          m.envMapIntensity = 0.5;
          if (/Eye/i.test(m.name)) m.roughness = 0.22;
        }
      }
    }
    const bodyMesh = skinned.reduce((a, b) =>
      a.geometry.getAttribute('position').count >= b.geometry.getAttribute('position').count ? a : b
    );
    prepareRegions(bodyMesh);

    // Discard all body skin covered by jacket/pants/sneakers so zero bare skin can poke through in any pose.
    this.bodyMat = (bodyMesh.material as THREE.MeshStandardMaterial).clone();
    this.bodyMat.metalness = 0;
    this.bodyMat.envMapIntensity = 0.5;
    this.bodyMat.customProgramCacheKey = () => 'dropdash_body_skin';
    this.bodyMat.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
           attribute vec4 aRegA; attribute vec4 aRegB;
           varying vec4 vRegA; varying vec4 vRegB;`
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           vRegA = aRegA; vRegB = aRegB;`
        );
      sh.fragmentShader = sh.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
           varying vec4 vRegA; varying vec4 vRegB;`
        )
        .replace(
          '#include <clipping_planes_fragment>',
          `#include <clipping_planes_fragment>
           if (vRegB.z < 0.25 && vRegB.y < 0.30) discard;`
        );
    };
    bodyMesh.material = this.bodyMat;

    const pos = (name: string): THREE.Vector3 => (bones.get(name) ?? model).getWorldPosition(new THREE.Vector3());
    const pelvisY = pos('pelvis').y;
    const ankleY = pos('foot_l').y;

    // --- measurements for shells & props (adapts cleanly to both male and female proportions) ---
    const posAttr = bodyMesh.geometry.getAttribute('position');
    const regA = bodyMesh.geometry.getAttribute('aRegA');
    const regB = bodyMesh.geometry.getAttribute('aRegB');
    const torso = new THREE.Box3();
    const head = new THREE.Box3();
    const neckBox = new THREE.Box3();
    const footBoxL = new THREE.Box3();
    const footBoxR = new THREE.Box3();
    const headJointY = pos('Head').y;
    const neckJointY = pos('neck_01').y;
    let thighMaxY = pelvisY + 0.04;
    for (let v = 0; v < posAttr.count; v++) {
      this.tmp.set(posAttr.getX(v), posAttr.getY(v), posAttr.getZ(v));
      if (regA.getX(v) > 0.6) torso.expandByPoint(this.tmp);
      if (regA.getZ(v) > 0.55) thighMaxY = Math.max(thighMaxY, this.tmp.y);
      if (regB.getZ(v) > 0.5 && this.tmp.y > headJointY + 0.02) head.expandByPoint(this.tmp);
      if (regB.getZ(v) > 0.4 && this.tmp.y > neckJointY - 0.02 && this.tmp.y < neckJointY + 0.035) {
        neckBox.expandByPoint(this.tmp);
      }
      if (regA.getW(v) > 0.5) (this.tmp.x >= 0 ? footBoxL : footBoxR).expandByPoint(this.tmp);
    }

    const torsoWidth = Math.max(0.28, torso.max.x - torso.min.x);
    const neckHalfW = neckBox.isEmpty() ? 0.07 : Math.max(0.055, (neckBox.max.x - neckBox.min.x) * 0.5);
    const neckCenterZ = neckBox.isEmpty() ? -0.022 : -(neckBox.min.z + neckBox.max.z) * 0.5;

    // --- shell clothing ---
    const makeShell = (kind: ShellKind, color: number, stripe: number, thick: number) => {
      const { material, uniforms } = createShellMaterial(kind, color, stripe, thick);
      const shell = new THREE.SkinnedMesh(smoothedShellGeometry(bodyMesh.geometry), material);
      shell.bind(bodyMesh.skeleton, bodyMesh.bindMatrix);
      shell.frustumCulled = false;
      shell.castShadow = true;
      shell.receiveShadow = true;
      bodyMesh.parent?.add(shell);
      this.shells.push({ kind, material, uniforms });
      return uniforms;
    };
    const ju = makeShell('jacket', style.jacket, style.stripe, 0.022);
    const pu = makeShell('pants', style.pants, 0x000000, 0.015);

    const chestY = pos('spine_02').y;
    const elbowX = Math.abs(pos('lowerarm_l').x);
    const handX = Math.abs(pos('hand_l').x);
    const fore = handX - elbowX;

    // Straight horizontal hem above pelvis/thigh split for both male and female bodies
    const hemY = Math.max(pelvisY + 0.04, thighMaxY - 0.005);
    ju.uHemY.value = hemY;
    ju.uFlareTop.value = chestY - 0.02;
    this.jacketU = ju;
    ju.uVest.value = style.officer ? 1 : 0;
    ju.uGlow.value = 0.0;
    ju.uPackStraps.value = style.pack ? 1 : 0;
    (ju.uAccent.value as THREE.Color).setHex(style.officer ? 0xfacc15 : style.pack?.color ?? 0xff5a2a);
    ju.uNeckY.value = neckJointY - 0.006;
    ju.uNeckZ.value = neckCenterZ;
    ju.uNeckCutR.value = neckHalfW * 1.05;
    (ju.uStrapRange.value as THREE.Vector2).set(torsoWidth * 0.22, torsoWidth * 0.31);
    (ju.uLogoPos.value as THREE.Vector2).set(torsoWidth * 0.145, pos('spine_03').y + 0.025);
    (ju.uBandA.value as THREE.Vector4).set(chestY - 0.015, chestY + 0.02, hemY + 0.055, hemY + 0.085);
    (ju.uArmBand.value as THREE.Vector2).set(elbowX + fore * 0.4, elbowX + fore * 0.4 + 0.032);
    ju.uWristX.value = handX - 0.015;
    ju.uCuffX.value = handX - 0.068;

    pu.uWaistY.value = hemY + 0.05;
    pu.uCuffY.value = ankleY + 0.1;
    pu.uAnkleY.value = ankleY - 0.006;

    // --- hair ---
    const hairGltf = assets.get(style.hairKey ?? 'courier_hair') ?? assets.get('courier_hair');
    let hairBox = new THREE.Box3();
    if (hairGltf) {
      const hairMeshes: THREE.Mesh[] = [];
      hairGltf.scene.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) hairMeshes.push(o as THREE.Mesh);
      });
      const hairSrc = hairMeshes[0];
      if (hairSrc) {
        const geo = hairSrc.geometry.clone();
        geo.deleteAttribute('skinIndex');
        geo.deleteAttribute('skinWeight');
        geo.computeBoundingBox();
        hairBox = geo.boundingBox!.clone();
        const hairMat = (hairSrc.material as THREE.MeshStandardMaterial).clone();
        hairMat.metalness = 0;
        hairMat.roughness = 0.78;
        hairMat.normalMap = null;
        hairMat.color.setHex(style.hair);
        const mesh = new THREE.Mesh(geo, hairMat);
        mesh.castShadow = true;
        // Scale hair slightly if head width differs between male and female base bodies
        const hW = Math.max(0.05, head.max.x - head.min.x);
        if (style.bodyKey === 'courier_female' && style.hairKey === 'courier_hair') {
          mesh.scale.setScalar(hW / 0.19);
        }
        mountOnBone(bones.get('Head') ?? model, mesh);
        this.hairMat = hairMat;
        this.hairMesh = mesh;
        this.hairBaseQuat.copy(mesh.quaternion);
      }
    }

    // --- optional beard ---
    if (style.beardKey) {
      const beardGltf = assets.get(style.beardKey);
      if (beardGltf) {
        const beardMeshes: THREE.Mesh[] = [];
        beardGltf.scene.traverse((o) => {
          if ((o as THREE.Mesh).isMesh) beardMeshes.push(o as THREE.Mesh);
        });
        const beardSrc = beardMeshes[0];
        if (beardSrc) {
          const geo = beardSrc.geometry.clone();
          geo.deleteAttribute('skinIndex');
          geo.deleteAttribute('skinWeight');
          const beardMat = (beardSrc.material as THREE.MeshStandardMaterial).clone();
          beardMat.metalness = 0;
          beardMat.roughness = 0.82;
          beardMat.normalMap = null;
          beardMat.color.setHex(style.hair);
          const mesh = new THREE.Mesh(geo, beardMat);
          mesh.castShadow = true;
          mountOnBone(bones.get('Head') ?? model, mesh);
          this.beardMat = beardMat;
        }
      }
    }

    // --- cap (optional per character; hides nicely on buns / long hair styles) ---
    if (style.showCap !== false) {
      this.capMat = new THREE.MeshStandardMaterial({
        color: style.cap,
        roughness: 0.74,
        metalness: 0,
        bumpMap: (sharedFabric ??= fabricTexture()),
        bumpScale: 0.5,
        side: THREE.DoubleSide,
      });
      let browTop = head.min.y + 0.06;
      for (const sm of skinned) {
        if (sm === bodyMesh) continue;
        sm.geometry.computeBoundingBox();
        browTop = Math.max(browTop, sm.geometry.boundingBox!.max.y);
      }
      const hairTop = hairBox.isEmpty() ? head.max.y : Math.min(head.max.y + 0.02, hairBox.max.y);
      const hairCenterZ = head.isEmpty() ? (hairBox.min.z + hairBox.max.z) / 2 : (head.min.z + head.max.z) / 2;
      const headHalfW = (head.max.x - head.min.x) / 2;
      const headHalfD = (head.max.z - head.min.z) / 2;
      const baseY = browTop + 0.018;
      const cap = this.buildCap(
        headHalfW + 0.012,
        Math.max(0.088, hairTop + 0.012 - baseY),
        headHalfD + 0.015,
        style.officer === true
      );
      cap.position.set(0, baseY, hairCenterZ - 0.003);
      cap.rotation.x = -0.07;
      model.add(cap);
      mountOnBone(bones.get('Head') ?? model, cap);
    }

    // --- sculpted 3D athletic running sneakers ---
    this.sneakerUpperMat = new THREE.MeshStandardMaterial({
      color: style.shoes,
      roughness: 0.65,
      metalness: 0,
      bumpMap: (sharedFabric ??= fabricTexture()),
      bumpScale: 0.35,
    });
    this.sneakerAccentMat = new THREE.MeshStandardMaterial({
      color: style.officer ? 0x334155 : (style.pack?.color ?? style.cap),
      roughness: 0.5,
      metalness: 0.05,
    });
    for (const [side, box] of [['l', footBoxL], ['r', footBoxR]] as const) {
      const foot = bones.get(`foot_${side}`);
      if (!foot || box.isEmpty()) continue;
      const sneaker = this.buildSneaker(box, side, ankleY, style.officer === true);
      model.add(sneaker);
      mountOnBone(foot, sneaker);
    }

    // --- backpack tucked snugly against the back (straps are rendered in the skinned jacket shader) ---
    if (style.pack) {
      const pk = buildDeliveryBackpack(style.pack.color, style.pack.glow);
      const tw = torso.max.x - torso.min.x;
      const s = Math.min(1.0, (tw * 0.9) / 0.42);
      pk.group.scale.setScalar(s);
      const top = torso.max.y - 0.085;
      const packZ = torso.min.z - 0.105 * s - 0.008;
      pk.group.position.set(0, top - 0.255 * s, packZ);
      model.add(pk.group);
      mountOnBone(bones.get('spine_03') ?? model, pk.group);
      this.pack = pk;
      this.packBaseQuat.copy(pk.group.quaternion);
      this.packBasePos.copy(pk.group.position);
    }

    // --- animation ---
    const restAnim = animSrc.scene.getObjectByName('pelvis');
    const restBody = bones.get('pelvis');
    const ratio = restAnim && restBody ? restBody.position.length() / Math.max(1e-4, restAnim.position.length()) : 1;
    this.mixer = new THREE.AnimationMixer(model);
    for (const [name, source] of Object.entries(CLIP_SOURCE) as [ClipName, string][]) {
      const clip = animSrc.animations.find((c) => c.name === source);
      if (!clip) continue;
      const tracks: THREE.KeyframeTrack[] = [];
      for (const t of clip.tracks) {
        const bone = t.name.slice(0, t.name.indexOf('.'));
        if (!bones.has(bone)) continue;
        const track = t.clone();
        if (t.name === 'pelvis.position') {
          const v = track.values as Float32Array;
          for (let i = 0; i < v.length; i++) v[i] *= ratio;
        }
        tracks.push(track);
      }
      const action = this.mixer.clipAction(new THREE.AnimationClip(clip.name, clip.duration, tracks));
      this.actions.set(name, action);
    }

    this.footL = bones.get('foot_l') ?? null;
    this.footR = bones.get('foot_r') ?? null;
    this.footRestY = this.footL ? this.footL.getWorldPosition(new THREE.Vector3()).y : 0.08;

    // Outer wrapper turns the rig (glTF faces +Z) to run toward -Z and places sneaker soles flush on y = 0.
    model.rotation.y = Math.PI;
    model.position.y = 0.004;
    this.root.add(model);
  }

  private buildSneaker(box: THREE.Box3, side: 'l' | 'r', ankleY: number, officer: boolean): THREE.Group {
    const g = new THREE.Group();
    const cx = (box.min.x + box.max.x) * 0.5;
    const width = Math.max(0.092, (box.max.x - box.min.x) * 1.0);
    const zHeel = box.min.z - 0.012;
    const zToe = box.max.z + 0.022;
    const length = zToe - zHeel;
    const zMid = (zHeel + zToe) * 0.5;
    const yBase = box.min.y - 0.002;
    const outSign = side === 'l' ? 1 : -1;

    const soleShape = (w: number, len: number): THREE.Shape => {
      const s = new THREE.Shape();
      const hw = w * 0.5;
      const hl = len * 0.5;
      // 2D shape in XY where +Y maps to +Z (toe) after rotateX(+PI/2)
      s.moveTo(-hw * 0.68, -hl);
      s.quadraticCurveTo(0, -hl - 0.01, hw * 0.68, -hl);
      s.quadraticCurveTo(hw * 0.92, -hl * 0.35, hw * 0.98, hl * 0.2);
      s.quadraticCurveTo(hw * 0.94, hl * 0.72, hw * 0.52, hl * 0.96);
      s.quadraticCurveTo(0, hl + 0.014, -hw * 0.52, hl * 0.96);
      s.quadraticCurveTo(-hw * 0.94, hl * 0.72, -hw * 0.98, hl * 0.2);
      s.quadraticCurveTo(-hw * 0.92, -hl * 0.35, -hw * 0.68, -hl);
      return s;
    };

    const outsoleMat = new THREE.MeshStandardMaterial({ color: 0x181c24, roughness: 0.86, metalness: 0 });
    const midsoleMat = new THREE.MeshStandardMaterial({
      color: officer ? 0x262c36 : 0xf8fafc,
      roughness: 0.48,
      metalness: 0,
    });
    const linerMat = new THREE.MeshStandardMaterial({ color: 0x1e2430, roughness: 0.84, metalness: 0 });

    // Low-profile outsole tread
    const outsoleGeo = new THREE.ExtrudeGeometry(soleShape(width * 1.03, length * 1.01), {
      depth: 0.009,
      bevelEnabled: false,
    });
    outsoleGeo.rotateX(Math.PI / 2);
    const outsole = new THREE.Mesh(outsoleGeo, outsoleMat);
    outsole.position.set(cx, yBase + 0.009, zMid);

    // Sleek athletic midsole (thicker at heel, tapered toward toe)
    const midsoleDepth = 0.024;
    const midsoleGeo = new THREE.ExtrudeGeometry(soleShape(width * 1.01, length), {
      depth: midsoleDepth,
      bevelEnabled: true,
      bevelThickness: 0.004,
      bevelSize: 0.003,
      bevelSegments: 2,
    });
    midsoleGeo.rotateX(Math.PI / 2);
    const mp = midsoleGeo.getAttribute('position');
    for (let i = 0; i < mp.count; i++) {
      const z = mp.getZ(i);
      const y = mp.getY(i); // 0 = top, -midsoleDepth = bottom
      const t = THREE.MathUtils.clamp((z + length * 0.5) / length, 0, 1); // 0 heel, 1 toe
      const hNorm = THREE.MathUtils.clamp((y + midsoleDepth) / midsoleDepth, 0, 1);
      const topScale = THREE.MathUtils.lerp(1.0, 0.58, t);
      mp.setY(i, -midsoleDepth + hNorm * midsoleDepth * topScale + (1 - hNorm) * t * 0.006);
    }
    mp.needsUpdate = true;
    midsoleGeo.computeVertexNormals();
    const midsole = new THREE.Mesh(midsoleGeo, midsoleMat);
    midsole.position.set(cx, yBase + 0.008 + midsoleDepth, zMid);

    // Contoured sneaker upper (proper negative-Y normalization so toe slopes down sleekly)
    const upperH = Math.max(0.06, ankleY + 0.018 - (yBase + 0.028));
    const upperGeo = new THREE.ExtrudeGeometry(soleShape(width * 0.88, length * 0.91), {
      depth: upperH,
      bevelEnabled: true,
      bevelThickness: 0.008,
      bevelSize: 0.006,
      bevelSegments: 3,
    });
    upperGeo.rotateX(Math.PI / 2);
    const up = upperGeo.getAttribute('position');
    for (let i = 0; i < up.count; i++) {
      const z = up.getZ(i);
      const y = up.getY(i); // 0 = top, -upperH = bottom
      const t = THREE.MathUtils.clamp((z + length * 0.455) / (length * 0.91), 0, 1);
      const hNorm = THREE.MathUtils.clamp((y + upperH) / upperH, 0, 1);
      // Taper height smoothly from collar at heel down to low sleek rounded toebox
      const targetTop = THREE.MathUtils.lerp(1.0, 0.34, Math.pow(t, 0.92));
      up.setY(i, -upperH + hNorm * upperH * targetTop);
      // Taper sides slightly inward near the top for tailored runner silhouette
      const pinch = THREE.MathUtils.lerp(1.0, 0.8, hNorm * (0.4 + 0.6 * t));
      up.setX(i, (up.getX(i) as number) * pinch);
    }
    up.needsUpdate = true;
    upperGeo.computeVertexNormals();
    const upper = new THREE.Mesh(upperGeo, this.sneakerUpperMat);
    upper.position.set(cx, yBase + 0.028 + upperH, zMid - 0.003);

    // Snug padded ankle collar lining
    const collarGeo = new THREE.CylinderGeometry(width * 0.35, width * 0.38, 0.02, 18);
    collarGeo.scale(1, 1, 1.15);
    const collar = new THREE.Mesh(collarGeo, linerMat);
    collar.position.set(cx, ankleY + 0.015, zHeel + length * 0.3);

    // Sleek raised tongue
    const tongueGeo = new THREE.BoxGeometry(width * 0.42, 0.044, 0.014);
    const tongue = new THREE.Mesh(tongueGeo, this.sneakerUpperMat);
    tongue.position.set(cx, ankleY + 0.012, zHeel + length * 0.48);
    tongue.rotation.x = -0.45;

    g.add(outsole, midsole, upper, collar, tongue);

    // 3 crisp lace bars hugging the sloped instep
    const laceMat = officer ? outsoleMat : midsoleMat;
    for (let i = 0; i < 3; i++) {
      const lt = 0.48 + i * 0.11;
      const ly = yBase + 0.028 + upperH * THREE.MathUtils.lerp(1.0, 0.34, Math.pow(lt, 0.92)) + 0.002;
      const lace = new THREE.Mesh(new THREE.BoxGeometry(width * 0.48, 0.007, 0.01), laceMat);
      lace.position.set(cx, ly, zHeel + length * lt);
      lace.rotation.x = 0.42;
      g.add(lace);
    }

    // Sleek angled side accent stripe
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.014, length * 0.38), this.sneakerAccentMat);
    stripe.position.set(cx + outSign * (width * 0.42), yBase + 0.044, zMid - 0.006);
    stripe.rotation.x = -0.2;
    g.add(stripe);

    g.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
    return g;
  }

  private buildCap(rx: number, ry: number, rz: number, officer: boolean): THREE.Group {
    const g = new THREE.Group();
    // Naturally domed baseball cap crown (no vertical pillbox walls)
    const profile = [
      [1.0, 0.0], [0.99, 0.18], [0.94, 0.42], [0.82, 0.66], [0.62, 0.84], [0.34, 0.96], [0.0, 1.0],
    ].map(([r, y]) => new THREE.Vector2(r, y));
    const dome = new THREE.Mesh(new THREE.LatheGeometry(profile, 40), this.capMat!);
    dome.scale.set(rx, ry, rz);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 40, 1, true), this.capMat!);
    band.scale.set(rx * 1.002, 0.018, rz * 1.002);
    band.position.y = -0.004;

    // Smoothly subdivided curved visor brim (no center crease)
    const brimGeo = new THREE.BoxGeometry(2, 0.008, 1, 24, 1, 12);
    const p = brimGeo.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const nx = p.getX(i); // -1..1
      const ny = p.getY(i);
      const nz = p.getZ(i) + 0.5; // 0 (crown) .. 1 (front edge)
      // Round the front visor silhouette smoothly into a baseball bill curve
      const widthAtZ = Math.sqrt(Math.max(0.08, 1 - nz * nz * 0.72));
      const x = nx * widthAtZ;
      const zCurve = nz * (1 - 0.18 * nx * nx);
      const yCurve = -0.032 * x * x - 0.01 * nz * nz;
      p.setXYZ(i, x, ny + yCurve, zCurve);
    }
    p.needsUpdate = true;
    brimGeo.computeVertexNormals();
    const brim = new THREE.Mesh(brimGeo, this.capMat!);
    brim.scale.set(rx * 0.95, 1, rz * 0.92);
    brim.position.set(0, 0.006, rz * 0.68);
    brim.rotation.x = 0.11;

    const button = new THREE.Mesh(new THREE.SphereGeometry(0.01, 8, 8), new THREE.MeshStandardMaterial({ color: 0x111827 }));
    button.position.y = ry * 0.99;

    const logo = new THREE.Mesh(
      new THREE.PlaneGeometry(0.046, 0.034),
      new THREE.MeshStandardMaterial({ map: logoTexture(), roughness: 0.6 })
    );
    logo.position.set(0, ry * 0.44, rz * 0.92);
    logo.rotation.x = -0.26;
    logo.visible = !officer;

    if (officer) {
      const badge = new THREE.Mesh(
        new THREE.CylinderGeometry(0.02, 0.02, 0.006, 6),
        new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.8, roughness: 0.3 })
      );
      badge.rotation.x = Math.PI / 2 - 0.26;
      badge.position.set(0, ry * 0.44, rz * 0.93);
      g.add(badge);
    }

    g.add(dome, band, brim, button, logo);
    g.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) o.castShadow = true;
    });
    return g;
  }

  setStyle(style: OutfitStyle): void {
    const colors: Record<ShellKind, number> = { jacket: style.jacket, pants: style.pants };
    for (const s of this.shells) {
      s.material.color.setHex(colors[s.kind]);
      if (s.kind === 'jacket') (s.uniforms.uStripe.value as THREE.Color).setHex(style.stripe);
    }
    this.capMat?.color.setHex(style.cap);
    this.sneakerUpperMat.color.setHex(style.shoes);
    this.sneakerAccentMat.color.setHex(style.officer ? 0x334155 : (style.pack?.color ?? style.cap));
    this.hairMat?.color.setHex(style.hair);
    this.beardMat?.color.setHex(style.hair);
    for (const bm of this.browMats) bm.color.setHex(style.hair);
    if (this.pack && style.pack) {
      this.pack.packMat.color.setHex(style.pack.color);
      this.pack.glowMat.color.setHex(style.pack.glow);
      this.pack.glowMat.emissive.setHex(style.pack.glow);
    }
  }

  /** Reflective trim glows brighter at night. */
  setNight(isNight: boolean): void {
    for (const s of this.shells) if (s.kind === 'jacket') s.uniforms.uGlow.value = isNight ? 0.5 : 0.0;
    if (this.pack) this.pack.glowMat.emissiveIntensity = isNight ? 2.4 : 0.8;
  }

  get clip(): ClipName | null {
    return this.currentName;
  }

  /** Seconds left in the current one-shot clip (Infinity for loops). */
  get remaining(): number {
    const a = this.current;
    if (!a || a.loop !== THREE.LoopOnce) return Infinity;
    return Math.max(0, (a.getClip().duration - a.time) / Math.max(0.01, Math.abs(a.getEffectiveTimeScale())));
  }

  /** Poses the rig at time t of a clip with full weight (tools and tests). */
  pose(name: ClipName, t: number): void {
    const a = this.actions.get(name);
    if (!a) return;
    this.mixer.stopAllAction();
    a.reset();
    a.setEffectiveWeight(1);
    a.setEffectiveTimeScale(1);
    a.play();
    this.mixer.setTime(t);
  }

  get clipDuration(): (name: ClipName) => number {
    return (name) => this.actions.get(name)?.getClip().duration ?? 1;
  }

  play(name: ClipName, o: PlayOptions = {}): void {
    const next = this.actions.get(name);
    if (!next) return;
    const fade = o.fade ?? 0.12;
    next.setEffectiveTimeScale(o.speed ?? 1);
    next.setEffectiveWeight(1);
    if (this.current === next && !o.restart) return;
    next.setLoop(o.once ? THREE.LoopOnce : THREE.LoopRepeat, Infinity);
    next.clampWhenFinished = !!o.once;
    next.reset();
    if (o.at) next.time = o.at;
    next.fadeIn(fade).play();
    if (this.current && this.current !== next) this.current.fadeOut(fade);
    this.current = next;
    this.currentName = name;
  }

  private updatePackSpring(dt: number): void {
    if (dt <= 0) return;
    const step = Math.min(dt, 0.033);
    const pos = this.root.getWorldPosition(this.tmp2);
    if (!this.hasPrevRoot) {
      this.prevRootPos.copy(pos);
      this.hasPrevRoot = true;
      return;
    }
    const vel = this.tmp3.copy(pos).sub(this.prevRootPos).divideScalar(Math.max(0.001, dt));
    const accY = THREE.MathUtils.clamp((vel.y - this.prevRootVel.y) / Math.max(0.001, dt), -60, 60);
    const accX = THREE.MathUtils.clamp((vel.x - this.prevRootVel.x) / Math.max(0.001, dt), -60, 60);
    this.prevRootPos.copy(pos);
    this.prevRootVel.copy(vel);

    // Jacket hem billows outward in free fall / on upward snaps and settles when running
    if (this.jacketU) {
      this.flareV += (-130 * (this.flare - 0.006) - 9 * this.flareV - accY * 0.0005) * step;
      this.flare = THREE.MathUtils.clamp(this.flare + this.flareV * step, -0.006, 0.04);
      this.jacketU.uFlare.value = this.flare;
    }

    // Hair lags behind head motion with a softer spring than the backpack
    if (this.hairMesh && this.hairMesh.parent) {
      this.hairPitchV += (-90 * this.hairPitch - 7 * this.hairPitchV - accY * 0.008) * step;
      this.hairPitch = THREE.MathUtils.clamp(this.hairPitch + this.hairPitchV * step, -0.22, 0.22);
      this.hairRollV += (-90 * this.hairRoll - 7 * this.hairRollV + accX * 0.007) * step;
      this.hairRoll = THREE.MathUtils.clamp(this.hairRoll + this.hairRollV * step, -0.22, 0.22);
      const hp = this.hairMesh.parent.getWorldQuaternion(this.tmpQ1);
      const hd = this.tmpQ2.setFromEuler(this.tmpE.set(this.hairPitch, 0, this.hairRoll));
      const hl = this.tmpQ3.copy(hp).invert().multiply(hd).multiply(hp);
      this.hairMesh.quaternion.copy(hl).multiply(this.hairBaseQuat);
    }

    const pk = this.pack;
    if (!pk || !pk.group.parent) return;
    // Damped springs driven by inertial acceleration (bag swings opposite to body acceleration)
    this.packPitchV += (-140 * this.packPitch - 10 * this.packPitchV - accY * 0.012) * step;
    this.packPitch = THREE.MathUtils.clamp(this.packPitch + this.packPitchV * step, -0.32, 0.32);
    this.packRollV += (-140 * this.packRoll - 10 * this.packRollV + accX * 0.01) * step;
    this.packRoll = THREE.MathUtils.clamp(this.packRoll + this.packRollV * step, -0.32, 0.32);
    this.packBobV += (-220 * this.packBob - 14 * this.packBobV - accY * 0.0009) * step;
    this.packBob = THREE.MathUtils.clamp(this.packBob + this.packBobV * step, -0.04, 0.04);

    const parentQ = pk.group.parent.getWorldQuaternion(this.tmpQ1);
    const worldDelta = this.tmpQ2.setFromEuler(this.tmpE.set(this.packPitch, 0, this.packRoll));
    const localDelta = this.tmpQ3.copy(parentQ).invert().multiply(worldDelta).multiply(parentQ);
    pk.group.quaternion.copy(localDelta).multiply(this.packBaseQuat);
    pk.group.position.copy(this.packBasePos);
    pk.group.position.y += this.packBob;
  }

  update(dt: number): void {
    this.mixer.update(dt);
    this.updatePackSpring(dt);
    if (!this.onFootfall || !this.footL || !this.footR) return;
    this.root.updateMatrixWorld(true);
    const rootY = this.root.getWorldPosition(this.tmp).y;
    const limit = this.footRestY + 0.05;
    for (const [side, foot] of [['l', this.footL], ['r', this.footR]] as const) {
      foot.getWorldPosition(this.tmp);
      const y = this.tmp.y - rootY;
      const down = y < limit;
      if (down && !this.footDown[side]) this.onFootfall(side);
      this.footDown[side] = down;
    }
  }

  dispose(): void {
    this.mixer.stopAllAction();
    for (const s of this.shells) s.material.dispose();
    this.capMat?.dispose();
    this.sneakerUpperMat.dispose();
    this.sneakerAccentMat.dispose();
    this.bodyMat.dispose();
    for (const bm of this.browMats) bm.dispose();
    this.beardMat?.dispose();
    this.hairMat?.dispose();
  }
}
