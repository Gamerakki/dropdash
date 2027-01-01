import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { applyCurvedWorld } from './shader';

const MODEL_PATHS = {
  // Quaternius Universal Base Character + Universal Animation Library (CC0), built by scripts/build-courier.mjs
  courier_body: './models/courier/courier.glb',
  courier_female: './models/courier/courier_female.glb',
  courier_hair: './models/courier/hair.glb',
  courier_hair_parted: './models/courier/hair_parted.glb',
  courier_hair_beard: './models/courier/hair_beard.glb',
  courier_hair_buns: './models/courier/hair_buns.glb',
  courier_hair_long: './models/courier/hair_long.glb',
  courier_hair_buzzed_female: './models/courier/hair_buzzed_female.glb',
  courier_anims: './models/courier/anims.glb',
  char_husky: './models/characters/husky.glb',

  // Sculpted Kenney vehicles & cone
  veh_taxi: './models/vehicles/taxi.glb',
  veh_sedan_sports: './models/vehicles/sedan_sports.glb',
  veh_suv_luxury: './models/vehicles/suv_luxury.glb',
  veh_van: './models/vehicles/van.glb',
  veh_delivery: './models/vehicles/delivery.glb',
  veh_truck: './models/vehicles/truck.glb',
  veh_garbage_truck: './models/vehicles/garbage_truck.glb',
  veh_police: './models/vehicles/police.glb',
  veh_sedan: './models/vehicles/sedan.glb',
  veh_suv: './models/vehicles/suv.glb',
  veh_hatchback: './models/vehicles/hatchback_sports.glb',
  veh_ambulance: './models/vehicles/ambulance.glb',
  prop_cone: './models/props/cone.glb',

  // Sculpted Quaternius buildings
  bldg_house1: './models/buildings/house1.glb',
  bldg_house2: './models/buildings/house2.glb',
  bldg_1: './models/buildings/bldg1.glb',
  bldg_2: './models/buildings/bldg2.glb',
  bldg_3: './models/buildings/bldg3.glb',
  bldg_4: './models/buildings/bldg4.glb',
  bldg_store_balcony: './models/buildings/store_balcony.glb',
  bldg_store_columns: './models/buildings/store_columns.glb',
  bldg_store_sign: './models/buildings/store_sign.glb',

  // Street props & nature
  prop_streetlight: './models/props/streetlight.glb',
  prop_traffic_light: './models/props/traffic_light.glb',
  prop_sign_stop: './models/props/sign_stop.glb',
  prop_tree1: './models/props/tree1.glb',
  prop_tree2: './models/props/tree2.glb',
  prop_bush1: './models/props/bush1.glb',
  prop_neon_sign1: './models/props/neon_sign1.glb',
  prop_neon_sign2: './models/props/neon_sign2.glb',
  prop_ac_stacked: './models/props/ac_stacked.glb',

  // Indian City Map models (Mumbai, Pune, Nashik, Nagpur — Quaternius CC0)
  bldg_stack6: './models/buildings/bldg_stack6.glb',
  bldg_4story: './models/buildings/bldg_4story.glb',
  bldg_fort_gate: './models/buildings/bldg_fort_gate.glb',
  bldg_temple: './models/buildings/bldg_temple.glb',
  bldg_2story_round: './models/buildings/bldg_2story_round.glb',
  bldg_monument: './models/buildings/bldg_monument.glb',
  bldg_3story_balcony: './models/buildings/bldg_3story_balcony.glb',

  prop_palm1: './models/props/palm1.glb',
  prop_palm2: './models/props/palm2.glb',
  prop_streetlight_double: './models/props/streetlight_double.glb',
  prop_common_tree1: './models/props/common_tree1.glb',
  prop_common_tree2: './models/props/common_tree2.glb',
  prop_bench1: './models/props/bench1.glb',
  prop_gazebo: './models/props/gazebo.glb',
  prop_market_stall1: './models/props/market_stall1.glb',
  prop_market_stall2: './models/props/market_stall2.glb',
  prop_berry_bush: './models/props/berry_bush.glb',
  prop_pine1: './models/props/pine1.glb',
  prop_mountain_group: './models/props/mountain_group.glb',
  prop_orange_tree: './models/props/orange_tree.glb',
  prop_autumn_tree: './models/props/autumn_tree.glb',

  // Street pedestrians (Quaternius Modular Men/Women, CC0)
  ped_man_casual: './models/people/man_casual.glb',
  ped_man_casual2: './models/people/man_casual2.glb',
  ped_man_worker: './models/people/man_worker.glb',
  ped_woman_casual: './models/people/woman_casual.glb',
  ped_woman_worker: './models/people/woman_worker.glb',
} as const;

export type ModelKey = keyof typeof MODEL_PATHS;

export function upgradeMaterials(root: THREE.Object3D, curved = true, envIntensity = 1.0): void {
  const seen = new Set<THREE.Material>();
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    if ((mesh as THREE.SkinnedMesh).isSkinnedMesh) {
      mesh.frustumCulled = false;
    }

    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const upgraded = mats.map((orig) => {
      if (!orig || seen.has(orig)) return orig;
      const cloned = orig.clone() as THREE.MeshStandardMaterial;
      if (cloned.isMeshStandardMaterial) {
        cloned.envMapIntensity = Math.max(cloned.envMapIntensity ?? 1, envIntensity);
        if (cloned.roughness > 0.9) cloned.roughness = 0.85;
      }
      if (curved) {
        applyCurvedWorld(cloned);
      }
      seen.add(cloned);
      return cloned;
    });
    mesh.material = Array.isArray(mesh.material) ? upgraded : upgraded[0];
  });
}

export class AssetLibrary {
  private readonly loader = new GLTFLoader();
  private readonly raw = new Map<ModelKey, GLTF>();
  private readonly normalizedStatic = new Map<string, THREE.Group>();
  public huskyClips: THREE.AnimationClip[] = [];
  public loaded = false;

  async loadAll(onProgress?: (fraction: number) => void): Promise<void> {
    if (this.loaded) {
      onProgress?.(1);
      return;
    }
    const entries = Object.entries(MODEL_PATHS) as [ModelKey, string][];
    let done = 0;

    await Promise.all(
      entries.map(async ([key, url]) => {
        try {
          const gltf = await this.loader.loadAsync(url);
          this.raw.set(key, gltf);
        } catch (err) {
          console.warn(`[AssetLibrary] Failed to load ${key} (${url}):`, err);
        } finally {
          done++;
          onProgress?.(done / entries.length);
        }
      })
    );

    const huskyGltf = this.raw.get('char_husky');
    if (huskyGltf) {
      this.huskyClips = huskyGltf.animations;
    }

    this.loaded = true;
  }

  has(key: ModelKey): boolean {
    return this.raw.has(key);
  }

  get(key: ModelKey): GLTF | undefined {
    return this.raw.get(key);
  }

  /**
   * Returns a fresh independent skinned clone for rigged humans & husky,
   * scaled so its vertical height matches targetHeight and feet touch y = 0.
   */
  cloneCharacter(key: ModelKey, targetHeight: number): THREE.Group | null {
    const gltf = this.raw.get(key);
    if (!gltf) return null;

    const cloned = SkeletonUtils.clone(gltf.scene) as THREE.Group;
    // IMPORTANT: Keep curved=false on SkinnedMesh characters (they run at z≈0 where bend=0,
    // and replacing #include <project_vertex> must never conflict with skinning matrices!)
    upgradeMaterials(cloned, false, 0.9);
    // Source rigs ship metalness 0.4 on skin & cloth, which reflects the sky and turns faces grey.
    cloned.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats as THREE.MeshStandardMaterial[]) {
        if (!m.isMeshStandardMaterial) continue;
        m.metalness = 0;
        m.roughness = m.name === 'Eye' ? 0.25 : m.name === 'Skin' ? 0.55 : 0.78;
        m.envMapIntensity = 0.6;
      }
    });
    cloned.updateMatrixWorld(true);

    // Measure current bounds & normalize height + grounding
    const box = new THREE.Box3().setFromObject(cloned);
    const size = new THREE.Vector3();
    box.getSize(size);
    const rawScale = targetHeight / Math.max(0.01, size.y);
    const scale = Number.isFinite(rawScale) && rawScale > 0.001 && rawScale < 50 ? rawScale : 1;
    cloned.scale.setScalar(scale);
    cloned.updateMatrixWorld(true);

    const scaledBox = new THREE.Box3().setFromObject(cloned);
    const center = new THREE.Vector3();
    scaledBox.getCenter(center);
    cloned.position.set(-center.x, -scaledBox.min.y, -center.z);

    const wrap = new THREE.Group();
    wrap.add(cloned);
    return wrap;
  }

  /**
   * Clones a static prop/vehicle/building normalized to exact target dimensions,
   * grounded cleanly at y = 0, centered on X/Z, with PBR shadow & curve shader enabled.
   */
  cloneStatic(
    key: ModelKey,
    opts: {
      targetWidth?: number;
      targetHeight?: number;
      targetLength?: number;
      rotateY?: number;
      envIntensity?: number;
      curved?: boolean;
      uniform?: boolean;
      roughness?: number;
      metalness?: number;
      clearcoat?: number;
    } = {}
  ): THREE.Group | null {
    const cacheKey = `${key}_${opts.targetWidth ?? ''}_${opts.targetHeight ?? ''}_${opts.targetLength ?? ''}_${opts.rotateY ?? 0}_${opts.uniform ?? true}_${opts.clearcoat ?? 0}`;
    let template = this.normalizedStatic.get(cacheKey);

    if (!template) {
      const gltf = this.raw.get(key);
      if (!gltf) return null;
      const src = gltf.scene.clone(true);
      if (opts.rotateY) src.rotation.y = opts.rotateY;
      upgradeMaterials(src, opts.curved ?? true, opts.envIntensity ?? 1.15);
      if (opts.clearcoat && opts.clearcoat > 0) {
        src.traverse((o) => {
          const mesh = o as THREE.Mesh;
          if (!mesh.isMesh) return;
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          const upgraded = mats.map((orig) => {
            const m = orig as THREE.MeshStandardMaterial;
            if (!m || !m.isMeshStandardMaterial) return orig;
            const pm = new THREE.MeshPhysicalMaterial({
              color: m.color.clone(),
              map: m.map,
              normalMap: m.normalMap,
              roughnessMap: m.roughnessMap,
              roughness: opts.roughness ?? 0.3,
              metalness: opts.metalness ?? 0.2,
              clearcoat: opts.clearcoat,
              clearcoatRoughness: 0.14,
              envMapIntensity: opts.envIntensity ?? 1.55,
            });
            return (opts.curved ?? true) ? applyCurvedWorld(pm) : pm;
          });
          mesh.material = Array.isArray(mesh.material) ? upgraded : upgraded[0];
        });
      } else if (opts.roughness !== undefined || opts.metalness !== undefined) {
        src.traverse((o) => {
          const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
          if (!m || !m.isMeshStandardMaterial) return;
          if (opts.roughness !== undefined) m.roughness = opts.roughness;
          if (opts.metalness !== undefined) m.metalness = opts.metalness;
        });
      }

      const box = new THREE.Box3().setFromObject(src);
      const size = new THREE.Vector3();
      box.getSize(size);

      let sx = 1;
      let sy = 1;
      let sz = 1;
      if (opts.uniform !== false) {
        if (opts.targetHeight) {
          sx = sy = sz = opts.targetHeight / Math.max(0.01, size.y);
        } else if (opts.targetLength) {
          sx = sy = sz = opts.targetLength / Math.max(0.01, size.z);
        } else if (opts.targetWidth) {
          sx = sy = sz = opts.targetWidth / Math.max(0.01, size.x);
        }
      } else {
        sx = opts.targetWidth ? opts.targetWidth / Math.max(0.01, size.x) : 1;
        sy = opts.targetHeight ? opts.targetHeight / Math.max(0.01, size.y) : 1;
        sz = opts.targetLength ? opts.targetLength / Math.max(0.01, size.z) : 1;
      }

      src.scale.set(sx, sy, sz);
      src.updateMatrixWorld(true);

      const sb = new THREE.Box3().setFromObject(src);
      const center = new THREE.Vector3();
      sb.getCenter(center);
      src.position.set(-center.x, -sb.min.y, -center.z);

      template = new THREE.Group();
      template.add(src);
      this.normalizedStatic.set(cacheKey, template);
    }

    return template.clone(true);
  }
}
