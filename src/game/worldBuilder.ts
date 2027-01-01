import * as THREE from 'three';
import type { AssetLibrary, ModelKey } from './assets';
import {
  buildBougainvilleaPlanter,
  buildCityHeroVista,
  buildCitySidewalkFeature,
  buildHDTree,
  buildHighwayGantry,
  buildIndianBuilding,
  buildIndianVehicle,
  buildOverheadWires,
  buildScooter,
} from './indianCities';
import { applyCurvedWorld } from './shader';
import type { TextureBank } from './textures';
import {
  BUS_ROOF_HEIGHT,
  LANE_POSITIONS,
  ROAD_WIDTH,
  type CityDef,
  type LevelLayout,
  type LightingPreset,
  type ObstacleData,
  type PickupData,
  type WorldTheme,
} from './types';

export interface ActiveObstacle {
  data: ObstacleData;
  mesh: THREE.Group;
  destroyed: boolean;
  currentZ: number;
  nearMissed?: boolean;
}

export interface ActivePickup {
  data: PickupData;
  mesh: THREE.Object3D;
  collected: boolean;
  baseY: number;
  magnetized: boolean;
}

const SCENERY_SEGMENTS = 10;
const SEGMENT_LENGTH = 20;

const WORLD_BUILDINGS: Record<number, ModelKey[]> = {
  1: ['bldg_house1', 'bldg_house2', 'bldg_store_balcony', 'bldg_store_sign'],
  2: ['bldg_1', 'bldg_2', 'bldg_3', 'bldg_4', 'bldg_store_columns'],
  3: ['bldg_store_sign', 'bldg_store_balcony', 'bldg_2', 'bldg_4'],
  4: ['bldg_3', 'bldg_4', 'bldg_store_columns', 'bldg_1'],
  5: ['bldg_1', 'bldg_2', 'bldg_3', 'bldg_4'],
};

const PED_KEYS: ModelKey[] = ['ped_man_casual', 'ped_woman_casual', 'ped_man_worker', 'ped_woman_worker', 'ped_man_casual2'];
const TAXI_KEYS: ModelKey[] = ['veh_taxi', 'veh_sedan', 'veh_hatchback', 'veh_suv', 'veh_sedan_sports'];
const VAN_KEYS: ModelKey[] = ['veh_van', 'veh_suv_luxury', 'veh_delivery', 'veh_ambulance'];
const BUS_KEYS: ModelKey[] = ['veh_delivery', 'veh_truck', 'veh_garbage_truck'];

export class WorldBuilder {
  public readonly environmentGroup = new THREE.Group();
  public readonly levelGroup = new THREE.Group();
  public readonly skylineGroup = new THREE.Group();

  private readonly segmentGroups: THREE.Group[] = [];
  private sharedMaterials: THREE.Material[] = [];
  private sharedGeometries: THREE.BufferGeometry[] = [];
  private levelMaterials: THREE.Material[] = [];
  private levelGeometries: THREE.BufferGeometry[] = [];
  private skylineMaterials: THREE.Material[] = [];
  private skylineGeometries: THREE.BufferGeometry[] = [];
  private skylineTextures: THREE.Texture[] = [];

  private readonly coinGeo: THREE.CylinderGeometry;
  private readonly coinMat: THREE.MeshStandardMaterial;
  private readonly parcelGeo: THREE.BoxGeometry;
  private readonly parcelMat: THREE.MeshStandardMaterial;
  private readonly powerupMats: Record<string, THREE.MeshStandardMaterial>;
  private readonly ringGeo: THREE.TorusGeometry;
  private assets: AssetLibrary | null = null;
  private envKey = '';
  private pedestrians: { obj: THREE.Object3D; baseY: number; phase: number }[] = [];

  constructor(private readonly textures: TextureBank) {
    this.coinGeo = new THREE.CylinderGeometry(0.38, 0.38, 0.085, 28);
    this.coinGeo.rotateX(Math.PI / 2);
    this.coinMat = applyCurvedWorld(
      new THREE.MeshStandardMaterial({
        color: 0xffd166,
        emissive: 0xf59e0b,
        emissiveIntensity: 0.72,
        metalness: 0.9,
        roughness: 0.14,
        envMapIntensity: 1.5,
      })
    );

    this.parcelGeo = new THREE.BoxGeometry(0.82, 0.72, 0.82);
    this.parcelMat = applyCurvedWorld(
      new THREE.MeshStandardMaterial({
        map: this.textures.getParcelTexture(),
        roughness: 0.7,
        metalness: 0.04,
      })
    );

    this.powerupMats = {
      magnet: applyCurvedWorld(
        new THREE.MeshStandardMaterial({
          color: 0xef4444,
          emissive: 0xef4444,
          emissiveIntensity: 1.45,
          roughness: 0.2,
          metalness: 0.5,
        })
      ),
      hoverboard: applyCurvedWorld(
        new THREE.MeshStandardMaterial({
          color: 0x06b6d4,
          emissive: 0x22d3ee,
          emissiveIntensity: 1.55,
          roughness: 0.18,
          metalness: 0.6,
        })
      ),
      jetpack: applyCurvedWorld(
        new THREE.MeshStandardMaterial({
          color: 0xf97316,
          emissive: 0xf97316,
          emissiveIntensity: 1.6,
          roughness: 0.2,
          metalness: 0.45,
        })
      ),
      multiplier: applyCurvedWorld(
        new THREE.MeshStandardMaterial({
          color: 0xfacc15,
          emissive: 0xfacc15,
          emissiveIntensity: 1.6,
          roughness: 0.18,
          metalness: 0.65,
        })
      ),
    };
    this.ringGeo = new THREE.TorusGeometry(0.66, 0.075, 16, 36);
  }

  /** Rest rig is a stiff T/A-pose: swing both upper arms down to a relaxed idle hang. */
  private relaxArms(root: THREE.Object3D): void {
    root.updateMatrixWorld(true);
    const bones: Record<string, THREE.Object3D> = {};
    root.traverse((o) => {
      const m = /^(UpperArm|LowerArm)\.?([LR])$/.exec(o.name);
      if (m) bones[m[1] + m[2]] = o;
    });
    for (const s of ['L', 'R']) {
      const up = bones['UpperArm' + s];
      const lo = bones['LowerArm' + s];
      if (!up || !lo || !up.parent) continue;
      const a = up.getWorldPosition(new THREE.Vector3());
      const d = lo.getWorldPosition(new THREE.Vector3()).sub(a).normalize();
      const t = new THREE.Vector3(Math.sign(d.x || 1) * 0.1, -1, 0.05).normalize();
      const q = new THREE.Quaternion().setFromUnitVectors(d, t);
      const worldQ = up.getWorldQuaternion(new THREE.Quaternion());
      const parentQ = up.parent.getWorldQuaternion(new THREE.Quaternion());
      up.quaternion.copy(parentQ.invert().multiply(q.multiply(worldQ)));
      up.updateMatrixWorld(true);
    }
  }

  attachAssets(assets: AssetLibrary): void {
    this.assets = assets;
    this.envKey = '';
  }

  private disposeSkyline(): void {
    while (this.skylineGroup.children.length > 0) {
      this.skylineGroup.remove(this.skylineGroup.children[0]);
    }
    for (const g of this.skylineGeometries) g.dispose();
    for (const m of this.skylineMaterials) m.dispose();
    for (const t of this.skylineTextures) t.dispose();
    this.skylineGeometries = [];
    this.skylineMaterials = [];
    this.skylineTextures = [];
  }

  private buildSkyline(theme: WorldTheme, preset: LightingPreset, city?: CityDef): void {
    this.disposeSkyline();
    const isDark = preset.id === 'night';
    const lit = preset.windowsLit;
    // Window-textured towers instead of flat grey boxes (tiled vertically, lit at sunset/night)
    const towerMats = [0, 1, 2, 3].map((v) => {
      const maps = this.textures.getBuildingMaps(theme, v, lit);
      const tile = (t: THREE.Texture) => {
        const c = t.clone();
        c.wrapS = c.wrapT = THREE.RepeatWrapping;
        c.repeat.set(1, city?.tallSkyline ? 3.2 : 2.5);
        c.needsUpdate = true;
        this.skylineTextures.push(c);
        return c;
      };
      const m = new THREE.MeshStandardMaterial({
        map: tile(maps.map),
        color: isDark ? 0x8090b0 : preset.id === 'sunset' ? 0xd8b0a8 : 0xdde6f0,
        roughness: 0.7,
        metalness: 0.25,
        emissive: lit ? 0xffffff : 0x000000,
        emissiveMap: lit ? tile(maps.emissiveMap) : null,
        emissiveIntensity: isDark ? 0.9 : 0.4,
      });
      this.skylineMaterials.push(m);
      return m;
    });
    const winDotMat = new THREE.MeshBasicMaterial({
      color: isDark ? 0xff5a5a : 0xffe4b5,
      fog: false,
    });
    const beaconGeo = new THREE.SphereGeometry(0.6, 6, 6);
    this.skylineMaterials.push(winDotMat);
    this.skylineGeometries.push(beaconGeo);

    for (let i = 0; i < 24; i++) {
      const angle = (i / 24) * Math.PI - Math.PI; // semicircle behind horizon (-Z)
      const dist = 112 + (i % 3) * 14;
      const x = Math.cos(angle) * dist;
      const z = Math.sin(angle) * dist - 18;
      // Keep the central highway vista corridor completely clear for iconic city landmarks!
      if (city && Math.abs(x) < 28) continue;
      const w = 10 + (i % 4) * 3.5;
      const baseH = city?.tallSkyline
        ? 36 + ((i * 17) % 38)
        : city?.id === 'nashik' || city?.id === 'nagpur'
          ? 14 + ((i * 11) % 14)
          : 24 + ((i * 13) % 28);
      const h = baseH;
      const boxGeo = new THREE.BoxGeometry(w, h, 8);
      this.skylineGeometries.push(boxGeo);
      const t = new THREE.Mesh(boxGeo, towerMats[i % towerMats.length]);
      t.position.set(x, h * 0.5 - 6, z);
      this.skylineGroup.add(t);

      // Subtle glowing beacon dots on distant towers at night/sunset
      if (preset.streetlightsOn && i % 2 === 0) {
        const beacon = new THREE.Mesh(beaconGeo, winDotMat);
        beacon.position.set(t.position.x, t.position.y + h * 0.5 + 0.5, t.position.z);
        this.skylineGroup.add(beacon);
      }
    }

    // Iconic real-world skyline hero landmark for Mumbai, Pune, Nashik, and Nagpur
    if (city) {
      const vista = buildCityHeroVista(
        city.id,
        preset,
        this.textures,
        this.skylineGeometries,
        this.skylineMaterials
      );
      this.skylineGroup.add(vista);
    }
  }

  buildEnvironment(theme: WorldTheme, preset: LightingPreset, city?: CityDef): void {
    const key = `${theme.id}_${preset.id}_${city?.id ?? 'default'}_${this.assets?.loaded ? 'glb' : 'fallback'}`;
    if (this.envKey === key && this.segmentGroups.length > 0) return;
    this.clearEnvironment();
    this.envKey = key;

    this.buildSkyline(theme, preset, city);

    const lightsOn = preset.streetlightsOn || theme.id === 3;
    const wet = theme.wetRoad || preset.wetBoost;

    const roadMaps = this.textures.getRoadMaps(theme, preset, city);
    const roadGeo = new THREE.PlaneGeometry(ROAD_WIDTH, SEGMENT_LENGTH, 1, 8);
    roadGeo.rotateX(-Math.PI / 2);
    const roadMat = applyCurvedWorld(
      new THREE.MeshStandardMaterial({
        map: roadMaps.map,
        bumpMap: roadMaps.bumpMap,
        bumpScale: 0.045,
        roughnessMap: roadMaps.roughnessMap,
        roughness: wet ? 0.45 : 0.92,
        metalness: wet ? 0.3 : 0.02,
        envMapIntensity: wet ? 0.85 : 0.16,
      })
    );

    const swMaps = this.textures.getSidewalkMaps(theme, city);
    const sidewalkGeo = new THREE.BoxGeometry(6.8, 0.28, SEGMENT_LENGTH);
    const sidewalkMat = applyCurvedWorld(
      new THREE.MeshStandardMaterial({
        map: swMaps.map,
        bumpMap: swMaps.bumpMap,
        bumpScale: 0.035,
        roughness: 0.88,
      })
    );

    const curbGeo = new THREE.BoxGeometry(0.32, 0.32, SEGMENT_LENGTH);
    const curbMat = applyCurvedWorld(
      new THREE.MeshStandardMaterial({
        map: this.textures.getCurbTexture(theme, city),
        roughness: 0.8,
      })
    );

    const stripeMat = applyCurvedWorld(
      new THREE.MeshBasicMaterial({ color: 0xf8fafc, transparent: true, opacity: 0.82 })
    );
    const lightGlowHex = city?.lightGlowHex ?? (theme.id === 3 ? '#ff8ad4' : theme.id === 5 ? '#7dd3fc' : '#ffd796');
    const lampHaloMat = new THREE.SpriteMaterial({
      map: this.textures.getLightPoolTexture(lightGlowHex),
      transparent: true,
      opacity: preset.id === 'night' ? 0.92 : 0.42,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const lightPoolMat = new THREE.MeshBasicMaterial({
      map: this.textures.getLightPoolTexture(lightGlowHex),
      transparent: true,
      opacity: preset.id === 'night' ? 0.52 : 0.24,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const bulbEmissiveMat = new THREE.MeshBasicMaterial({
      color: lightsOn ? (theme.id === 3 ? 0xff70c6 : 0xffe4aa) : 0x94a3b8,
    });
    const redLensMat = new THREE.MeshBasicMaterial({ color: 0xff2b2b });
    const greenLensMat = new THREE.MeshBasicMaterial({ color: 0x22ff66 });
    const poleMat = applyCurvedWorld(
      new THREE.MeshStandardMaterial({ color: 0x3b4450, roughness: 0.4, metalness: 0.72 })
    );

    this.sharedGeometries.push(roadGeo, sidewalkGeo, curbGeo);
    this.sharedMaterials.push(
      roadMat, sidewalkMat, curbMat, stripeMat, lampHaloMat, lightPoolMat,
      bulbEmissiveMat, redLensMat, greenLensMat, poleMat
    );

    const bldgPool = (city?.buildings ?? WORLD_BUILDINGS[theme.id] ?? WORLD_BUILDINGS[1]) as ModelKey[];
    const treePool = (city?.trees ?? ['prop_tree1', 'prop_tree2']) as ModelKey[];
    const propPool = (city?.sideProps ?? []) as ModelKey[];
    const streetLightKey: ModelKey = city?.streetLightKey ?? 'prop_streetlight';

    for (let i = 0; i < SCENERY_SEGMENTS; i++) {
      const seg = new THREE.Group();
      seg.position.z = -i * SEGMENT_LENGTH + SEGMENT_LENGTH * 0.5;

      const road = new THREE.Mesh(roadGeo, roadMat);
      road.receiveShadow = true;
      seg.add(road);

      // Zebra crosswalk every 3rd segment for authentic city intersection feel!
      if (i % 3 === 0) {
        for (let sx = -3.1; sx <= 3.1; sx += 0.95) {
          const bar = new THREE.Mesh(new THREE.PlaneGeometry(0.54, 2.2), stripeMat);
          bar.rotation.x = -Math.PI / 2;
          bar.position.set(sx, 0.018, 0);
          seg.add(bar);
        }
      }

      for (const side of [-1, 1]) {
        const curb = new THREE.Mesh(curbGeo, curbMat);
        curb.position.set(side * (ROAD_WIDTH * 0.5 + 0.16), 0.16, 0);
        curb.receiveShadow = true;
        curb.castShadow = true;
        seg.add(curb);

        const sw = new THREE.Mesh(sidewalkGeo, sidewalkMat);
        sw.position.set(side * (ROAD_WIDTH * 0.5 + 3.68), 0.14, 0);
        sw.receiveShadow = true;
        seg.add(sw);

        // City buildings: realistic Indian facades when city is selected, Quaternius otherwise
        for (let b = 0; b < 2; b++) {
          if (city) {
            const targetH = city.tallSkyline
              ? 15 + ((i * 3 + b + (side === 1 ? 1 : 0)) % 4) * 3.8
              : city.id === 'pune'
                ? 11 + ((i * 2 + b + (side === 1 ? 1 : 0)) % 4) * 2.8
                : city.id === 'nashik'
                  ? 9.5 + ((i + b) % 3) * 2.1
                  : 10.5 + ((i + b + (side === 1 ? 1 : 0)) % 3) * 2.4;
            const bldg = buildIndianBuilding(
              city.id,
              i * 2 + b + (side === 1 ? 3 : 0),
              side as -1 | 1,
              targetH,
              preset,
              this.textures,
              this.sharedGeometries,
              this.sharedMaterials
            );
            bldg.position.set(side * (ROAD_WIDTH * 0.5 + 9.4), 0.2, (b - 0.5) * 10.0);
            seg.add(bldg);
          } else {
            const bKey = bldgPool[(i + b + (side === 1 ? 1 : 0)) % bldgPool.length];
            const targetH = theme.id === 1
              ? 8.5 + ((i + b) % 3) * 2.0
              : theme.id === 2
                ? 17 + ((i * 3 + b) % 4) * 3.8
                : theme.id === 3
                  ? 11 + ((i + b) % 3) * 2.6
                  : theme.id === 4
                    ? 10.5 + ((i + b) % 3) * 2.8
                    : 15 + ((i + b) % 3) * 3.2;
            const bModel = this.assets?.cloneStatic(bKey, {
              targetHeight: targetH,
              rotateY: side === -1 ? Math.PI / 2 : -Math.PI / 2,
              envIntensity: theme.id === 2 ? 1.25 : 0.75,
            });
            if (bModel) {
              bModel.position.set(side * (ROAD_WIDTH * 0.5 + 9.2), 0.2, (b - 0.5) * 10.2);
              seg.add(bModel);
            }
          }
        }

        // City streetlights (double-arm Marine Drive lamps in Mumbai!)
        const poleX = side * (ROAD_WIDTH * 0.5 + 0.85);
        const slModel = this.assets?.cloneStatic(streetLightKey, {
          targetHeight: city?.streetLightKey === 'prop_streetlight_double' ? 6.4 : 5.8,
          rotateY: side === -1 ? Math.PI / 2 : -Math.PI / 2,
        });
        if (slModel) {
          slModel.position.set(poleX, 0.24, 0);
          seg.add(slModel);
        }

        if (lightsOn) {
          const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 8), bulbEmissiveMat);
          bulb.position.set(poleX - side * 1.15, 5.5, 0);
          const halo = new THREE.Sprite(lampHaloMat);
          halo.position.copy(bulb.position);
          halo.scale.set(2.8, 2.8, 1);
          const pool = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 7.6), lightPoolMat);
          pool.rotation.x = -Math.PI / 2;
          pool.position.set(poleX - side * 1.35, 0.025, 0);
          seg.add(bulb, halo, pool);
        }

        // Traffic lights right at crosswalk intersections!
        if (i % 3 === 0) {
          const tl = this.assets?.cloneStatic('prop_traffic_light', {
            targetHeight: 4.8,
            rotateY: side === -1 ? Math.PI : 0,
          });
          if (tl) {
            tl.position.set(side * (ROAD_WIDTH * 0.5 + 1.1), 0.24, 2.8);
            seg.add(tl);
            const lens = new THREE.Mesh(
              new THREE.SphereGeometry(0.16, 8, 8),
              i % 6 === 0 ? redLensMat : greenLensMat
            );
            lens.position.set(side * (ROAD_WIDTH * 0.5 + 1.1), 4.1, 2.62);
            seg.add(lens);
          }
        }

        // Smooth organic HD trees for Pune/Nashik/Nagpur, sculpted palms + bougainvillea planters for Mumbai
        if (city && city.id !== 'mumbai') {
          const hdTree = buildHDTree(
            city.id,
            i + (side === 1 ? 1 : 0),
            this.textures,
            this.sharedGeometries,
            this.sharedMaterials
          );
          hdTree.position.set(side * (ROAD_WIDTH * 0.5 + 2.75), 0.24, 5.8);
          seg.add(hdTree);
        } else {
          const tKey = treePool[(i + (side === 1 ? 1 : 0)) % treePool.length];
          const tree = this.assets?.cloneStatic(tKey, { targetHeight: city?.treeHeight ?? 4.8 });
          if (tree) {
            tree.position.set(side * (ROAD_WIDTH * 0.5 + 2.65), 0.24, 5.8);
            seg.add(tree);
          }
          if (city?.id === 'mumbai' && i % 2 === 0) {
            const planter = buildBougainvilleaPlanter(
              side as -1 | 1,
              this.sharedGeometries,
              this.sharedMaterials
            );
            planter.position.set(side * (ROAD_WIDTH * 0.5 + 3.2), 0.24, 2.2);
            seg.add(planter);
          }
        }

        // Subtle overhead catenary utility wires strung between streetlights over sidewalks
        if (city) {
          seg.add(buildOverheadWires(side as -1 | 1, SEGMENT_LENGTH, this.sharedGeometries, this.sharedMaterials));

          // Sidewalk street life: standing pedestrians facing the road
          if (this.assets && (i + (side === 1 ? 1 : 0)) % 2 === 0) {
            const crowd = i % 3 === 1 ? 2 : 1;
            for (let p = 0; p < crowd; p++) {
              const pk = PED_KEYS[(i * 3 + p * 2 + (side === 1 ? 1 : 0)) % PED_KEYS.length];
              const ped = this.assets.cloneCharacter(pk, 1.62 + ((i + p) % 4) * 0.045);
              if (!ped) continue;
              this.relaxArms(ped);
              ped.traverse((o) => {
                const mesh = o as THREE.Mesh;
                if (!mesh.isMesh) return;
                const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
                for (const m of mats) {
                  applyCurvedWorld(m);
                  this.sharedMaterials.push(m);
                }
              });
              ped.position.set(side * (ROAD_WIDTH * 0.5 + 3.5 + p * 0.6), 0.24, -1.4 + p * 1.05);
              ped.rotation.y = (side === -1 ? Math.PI / 2 : -Math.PI / 2) + (p === 1 ? 0.5 * side : 0);
              seg.add(ped);
              this.pedestrians.push({ obj: ped, baseY: ped.rotation.y, phase: i * 1.9 + p * 2.7 + (side === 1 ? 1.3 : 0) });
              const pShadow = new THREE.Mesh(
                new THREE.PlaneGeometry(0.95, 0.95),
                new THREE.MeshBasicMaterial({
                  map: this.textures.getShadowDiscTexture(),
                  transparent: true,
                  depthWrite: false,
                  opacity: 0.4,
                })
              );
              this.sharedGeometries.push(pShadow.geometry);
              this.sharedMaterials.push(pShadow.material as THREE.Material);
              pShadow.rotation.x = -Math.PI / 2;
              pShadow.position.set(ped.position.x, 0.285, ped.position.z);
              seg.add(pShadow);
            }
          }

          // Parked scooter near the shopfronts (iconic Indian two-wheeler)
          if (i % 3 === 0) {
            const scooter = buildScooter(i + (side === 1 ? 2 : 0), this.textures, this.sharedGeometries, this.sharedMaterials);
            scooter.position.set(side * (ROAD_WIDTH * 0.5 + 4.7), 0.24, 2.4);
            scooter.rotation.y = (i % 2 === 0 ? 0 : Math.PI) + 0.06 * side;
            seg.add(scooter);
          }
        }

        // City signature sidewalk features (bus stops, Deepstambh, Nagpur Santra orange stalls)
        if (city && i % 3 === 1) {
          const feature = buildCitySidewalkFeature(
            city.id,
            i,
            side as -1 | 1,
            preset,
            this.textures,
            this.sharedGeometries,
            this.sharedMaterials
          );
          feature.position.set(0, 0.24, -4.4);
          seg.add(feature);
        } else if (propPool.length > 0 && i % 2 === 0) {
          const pKey = propPool[(i + (side === 1 ? 1 : 0)) % propPool.length];
          const isNeon = pKey === 'prop_neon_sign1' || pKey === 'prop_neon_sign2';
          const isGazebo = pKey === 'prop_gazebo';
          const isBush = pKey === 'prop_berry_bush' || pKey === 'prop_bush1';
          const pH = isNeon ? 2.2 : isGazebo ? 3.8 : isBush ? 1.15 : pKey === 'prop_bench1' ? 0.95 : 2.5;
          const prop = this.assets?.cloneStatic(pKey, {
            targetHeight: pH,
            rotateY: side === -1 ? Math.PI / 2 : -Math.PI / 2,
          });
          if (prop) {
            prop.position.set(
              side * (ROAD_WIDTH * 0.5 + (isNeon ? 3.8 : isGazebo ? 3.6 : 2.85)),
              isNeon ? 2.8 : 0.24,
              isNeon ? 4.2 : -4.6
            );
            seg.add(prop);
          }
        }

        if (theme.id === 3 && !city) {
          const signKey: ModelKey = i % 2 === 0 ? 'prop_neon_sign1' : 'prop_neon_sign2';
          const sign = this.assets?.cloneStatic(signKey, {
            targetHeight: 2.2,
            rotateY: side === -1 ? Math.PI / 2 : -Math.PI / 2,
          });
          if (sign) {
            sign.position.set(side * (ROAD_WIDTH * 0.5 + 3.8), 2.8, 4.2);
            seg.add(sign);
          }
        }

        if (theme.id === 4) {
          const ac = this.assets?.cloneStatic('prop_ac_stacked', { targetHeight: 2.1 });
          if (ac) {
            ac.position.set(side * (ROAD_WIDTH * 0.5 + 3.1), 0.26, 4.4);
            seg.add(ac);
          }
        }

        if (i % 4 === 1) {
          const stop = this.assets?.cloneStatic('prop_sign_stop', { targetHeight: 2.5 });
          if (stop) {
            stop.position.set(side * (ROAD_WIDTH * 0.5 + 1.3), 0.24, -5.2);
            seg.add(stop);
          }
        }

        if (theme.hasRooftopRails) {
          const rail = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.85, SEGMENT_LENGTH), poleMat);
          rail.position.set(side * (ROAD_WIDTH * 0.5 + 0.45), 0.72, 0);
          rail.castShadow = true;
          seg.add(rail);
        }
      }

      // Overhead Indian NHAI / municipal green highway directional gantry (i % 5 === 3 clears City Maps title!)
      if (city && i % 5 === 3) {
        const gantry = buildHighwayGantry(
          city.id,
          preset,
          this.textures,
          this.sharedGeometries,
          this.sharedMaterials
        );
        seg.add(gantry);
      }

      if ((theme.hasLanternArches || city?.hasLanternArches) && i % 2 === 0) {
        const archY = city?.id === 'nashik' ? 7.4 : 6.2;
        const beam = new THREE.Mesh(new THREE.BoxGeometry(ROAD_WIDTH + 2.6, 0.14, 0.14), poleMat);
        beam.position.set(0, archY, 0);
        seg.add(beam);
        const [lcA, lcB] = city?.lanternColors ?? [0xff4d94, 0xffdf7a];
        for (let k = -3; k <= 3; k++) {
          const lantern = new THREE.Mesh(
            new THREE.SphereGeometry(0.28, 10, 8),
            new THREE.MeshBasicMaterial({ color: k % 2 === 0 ? lcA : lcB })
          );
          lantern.position.set(k * 1.15, archY - 0.32, 0);
          seg.add(lantern);
        }
      }

      if (theme.hasBridgeTruss && i % 2 === 0) {
        const arch = new THREE.Mesh(new THREE.BoxGeometry(ROAD_WIDTH + 3.4, 0.65, 0.85), poleMat);
        arch.position.set(0, 7.6, 0);
        arch.castShadow = true;
        const strip = new THREE.Mesh(
          new THREE.BoxGeometry(ROAD_WIDTH + 1.2, 0.14, 0.9),
          new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
        );
        strip.position.set(0, 7.28, 0);
        seg.add(arch, strip);
      }

      this.segmentGroups.push(seg);
      this.environmentGroup.add(seg);
    }
  }

  /** Subtle idle life for sidewalk pedestrians: weight shift, slow head-turn yaw, breathing. */
  updateAmbient(t: number): void {
    for (const p of this.pedestrians) {
      p.obj.rotation.y = p.baseY + Math.sin(t * 0.55 + p.phase) * 0.09;
      p.obj.rotation.z = Math.sin(t * 0.85 + p.phase * 1.7) * 0.02;
      p.obj.scale.y = 1 + Math.sin(t * 1.9 + p.phase) * 0.0045;
    }
  }

  updateEnvironmentScroll(playerDistance: number): void {
    const totalLength = SCENERY_SEGMENTS * SEGMENT_LENGTH;
    for (let i = 0; i < this.segmentGroups.length; i++) {
      const seg = this.segmentGroups[i];
      const baseZ = -i * SEGMENT_LENGTH + SEGMENT_LENGTH * 0.5;
      let relZ = (baseZ + playerDistance) % totalLength;
      if (relZ > SEGMENT_LENGTH * 1.5) relZ -= totalLength;
      if (relZ < -(totalLength - SEGMENT_LENGTH * 1.5)) relZ += totalLength;
      seg.position.z = relZ;
    }
  }

  populateLevel(
    layout: LevelLayout,
    theme: WorldTheme,
    preset: LightingPreset,
    city?: CityDef
  ): {
    obstacles: ActiveObstacle[];
    pickups: ActivePickup[];
  } {
    this.clearLevel();

    const activeObstacles: ActiveObstacle[] = [];
    const activePickups: ActivePickup[] = [];
    const headlightsOn = preset.headlightsOn || theme.id === 3 || theme.id === 5;

    const hazardMat = applyCurvedWorld(
      new THREE.MeshStandardMaterial({
        map: this.textures.getHazardStripeTexture('#dc481e', '#f5f0e6'),
        roughness: 0.42,
        metalness: 0.15,
      })
    );
    const steelMat = applyCurvedWorld(
      new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.36, metalness: 0.78 })
    );
    const headlightMat = new THREE.MeshBasicMaterial({ color: 0xfff8c2 });
    const tailMat = new THREE.MeshBasicMaterial({ color: 0xff3333 });
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xfff4c2,
      transparent: true,
      opacity: preset.id === 'night' ? 0.14 : 0.06,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    const beamPoolMat = new THREE.MeshBasicMaterial({
      map: this.textures.getLightPoolTexture('#fff2bd'),
      transparent: true,
      opacity: preset.id === 'night' ? 0.6 : 0.25,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const rampMat = applyCurvedWorld(
      new THREE.MeshStandardMaterial({
        map: this.textures.getMetalPlateTexture(),
        color: 0xd99b26,
        roughness: 0.45,
        metalness: 0.58,
      })
    );
    const beaconMat = new THREE.MeshBasicMaterial({ color: 0xffa726 });
    const gateStripMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
    const parcelRingMat = applyCurvedWorld(new THREE.MeshBasicMaterial({ color: 0xffd166 }));
    const powerupHaloMat = applyCurvedWorld(new THREE.MeshBasicMaterial({ color: 0xffffff }));
    const powerupCoreGeo = new THREE.OctahedronGeometry(0.44, 1);

    this.levelMaterials.push(
      hazardMat, steelMat, headlightMat, tailMat, beamMat, beamPoolMat, rampMat,
      beaconMat, gateStripMat, parcelRingMat, powerupHaloMat
    );
    this.levelGeometries.push(powerupCoreGeo);

    for (const obs of layout.obstacles) {
      const group = this.createObstacleMesh(
        obs,
        theme,
        headlightsOn,
        hazardMat,
        steelMat,
        headlightMat,
        tailMat,
        beamMat,
        beamPoolMat,
        rampMat,
        beaconMat,
        gateStripMat,
        city
      );
      group.position.set(LANE_POSITIONS[obs.lane], 0, -obs.z);
      this.levelGroup.add(group);
      activeObstacles.push({
        data: obs,
        mesh: group,
        destroyed: false,
        currentZ: obs.z,
      });
    }

    for (const pk of layout.pickups) {
      const mesh = this.createPickupMesh(pk, parcelRingMat, powerupHaloMat, powerupCoreGeo);
      mesh.position.set(LANE_POSITIONS[pk.lane], pk.y, -pk.z);
      this.levelGroup.add(mesh);
      activePickups.push({
        data: pk,
        mesh,
        collected: false,
        baseY: pk.y,
        magnetized: false,
      });
    }

    const finishArch = this.createFinishArch(theme, preset.streetlightsOn);
    finishArch.position.set(0, 0, -layout.config.distance);
    this.levelGroup.add(finishArch);

    return { obstacles: activeObstacles, pickups: activePickups };
  }

  private trackLevelGeo<T extends THREE.BufferGeometry>(g: T): T {
    this.levelGeometries.push(g);
    return g;
  }

  private trackLevelMat<T extends THREE.Material>(m: T): T {
    this.levelMaterials.push(m);
    return m;
  }

  private createObstacleMesh(
    obs: ObstacleData,
    _theme: WorldTheme,
    headlightsOn: boolean,
    hazardMat: THREE.Material,
    steelMat: THREE.Material,
    headlightMat: THREE.Material,
    tailMat: THREE.Material,
    beamMat: THREE.Material,
    beamPoolMat: THREE.Material,
    rampMat: THREE.Material,
    beaconMat: THREE.Material,
    gateStripMat: THREE.Material,
    city?: CityDef
  ): THREE.Group {
    const g = new THREE.Group();

    if (obs.type === 'low_barrier') {
      const bar = new THREE.Mesh(this.trackLevelGeo(new THREE.BoxGeometry(1.98, 0.44, 0.16)), hazardMat);
      bar.position.y = 0.84;
      bar.castShadow = true;
      const bar2 = new THREE.Mesh(this.trackLevelGeo(new THREE.BoxGeometry(1.88, 0.12, 0.12)), steelMat);
      bar2.position.y = 0.46;
      for (const side of [-1, 1]) {
        const leg = new THREE.Mesh(this.trackLevelGeo(new THREE.CylinderGeometry(0.055, 0.065, 1.0, 8)), steelMat);
        leg.position.set(side * 0.84, 0.5, 0);
        leg.castShadow = true;
        const cone = this.assets?.cloneStatic('prop_cone', { targetHeight: 0.62 });
        if (cone) {
          cone.position.set(side * 0.72, 0, 0.52);
          g.add(cone);
        }
        const beacon = new THREE.Mesh(this.trackLevelGeo(new THREE.SphereGeometry(0.09, 8, 8)), beaconMat);
        beacon.position.set(side * 0.84, 1.12, 0);
        g.add(leg, beacon);
      }
      g.add(bar, bar2);
      const bShadow = new THREE.Mesh(
        this.trackLevelGeo(new THREE.PlaneGeometry(2.3, 1.3)),
        this.trackLevelMat(
          new THREE.MeshBasicMaterial({
            map: this.textures.getShadowDiscTexture(),
            transparent: true,
            depthWrite: false,
            opacity: 0.42,
          })
        )
      );
      bShadow.rotation.x = -Math.PI / 2;
      bShadow.position.y = 0.025;
      g.add(bShadow);
      return g;
    }

    if (obs.type === 'high_gate') {
      const topBar = new THREE.Mesh(this.trackLevelGeo(new THREE.BoxGeometry(2.12, 1.28, 0.24)), hazardMat);
      topBar.position.y = 2.0;
      topBar.castShadow = true;
      for (const side of [-1, 1]) {
        const post = new THREE.Mesh(this.trackLevelGeo(new THREE.CylinderGeometry(0.075, 0.09, 2.75, 10)), steelMat);
        post.position.set(side * 1.0, 1.38, 0);
        post.castShadow = true;
        g.add(post);
      }
      const strip = new THREE.Mesh(this.trackLevelGeo(new THREE.BoxGeometry(1.5, 0.1, 0.28)), gateStripMat);
      strip.position.y = 1.32;
      g.add(topBar, strip);
      return g;
    }

    if (obs.type === 'ramp') {
      const slopeLen = obs.length;
      const topH = obs.rampTopHeight ?? BUS_ROOF_HEIGHT;
      const shape = new THREE.Shape();
      shape.moveTo(-slopeLen * 0.5, 0);
      shape.lineTo(slopeLen * 0.5, 0);
      shape.lineTo(slopeLen * 0.5, topH);
      shape.closePath();

      const extrude = this.trackLevelGeo(new THREE.ExtrudeGeometry(shape, { depth: 1.98, bevelEnabled: false }));
      extrude.translate(0, 0, -0.99);
      extrude.rotateY(Math.PI / 2);

      const rampMesh = new THREE.Mesh(extrude, rampMat);
      rampMesh.castShadow = true;
      rampMesh.receiveShadow = true;
      g.add(rampMesh);

      const angle = Math.atan2(topH, slopeLen);
      const railLen = Math.hypot(slopeLen, topH);
      for (const side of [-1, 1]) {
        const rail = new THREE.Mesh(this.trackLevelGeo(new THREE.BoxGeometry(0.1, 0.22, railLen)), hazardMat);
        rail.position.set(side * 0.96, topH * 0.5 + 0.1, 0);
        rail.rotation.x = angle;
        rail.castShadow = true;
        g.add(rail);
      }
      return g;
    }

    // === Authentic Indian Vehicles (Auto-Rickshaw, Kaali-Peeli, BEST/PMPML/CITILINC/AAPALI Bus) ===
    const style = obs.type === 'moving_vehicle' ? obs.vehicleStyle ?? 'taxi' : obs.type;
    const isOncoming = obs.type === 'moving_vehicle';
    const isBus = style === 'bus';
    const isVan = style === 'van';
    const targetLen = obs.length;
    const targetH = isBus ? BUS_ROOF_HEIGHT : obs.height;
    const targetW = isBus ? 2.08 : isVan ? 1.92 : 1.88;

    if (city && (isBus || (style === 'taxi' && (obs.colorIndex ?? 0) % 2 === 0))) {
      const indStyle = isBus ? 'indian_bus' : 'auto';
      const indVeh = buildIndianVehicle(
        indStyle,
        city.id,
        isOncoming,
        targetW,
        targetH,
        targetLen,
        headlightsOn,
        this.textures,
        this.levelGeometries,
        this.levelMaterials
      );
      g.add(indVeh);
    } else {
      const pool = isBus ? BUS_KEYS : isVan ? VAN_KEYS : TAXI_KEYS;
      const vKey = pool[(obs.colorIndex ?? 0) % pool.length];
      // Kenney cars face +Z by default; parked face away (-Z = Math.PI), oncoming face player (+Z = 0)
      const vModel = this.assets?.cloneStatic(vKey, {
        targetWidth: targetW,
        targetHeight: targetH,
        targetLength: targetLen,
        rotateY: isOncoming ? 0 : Math.PI,
        uniform: false,
        envIntensity: 1.55,
        roughness: 0.28,
        metalness: 0.22,
        clearcoat: isVan ? 0.75 : 0.85,
      });
      if (vModel) {
        g.add(vModel);
      }
      if (city && !isOncoming) {
        const pMat = this.trackLevelMat(
          applyCurvedWorld(
            new THREE.MeshStandardMaterial({
              map: this.textures.getLicensePlateTexture(city.id, style === 'taxi'),
              roughness: 0.4,
            })
          )
        );
        const plate = new THREE.Mesh(this.trackLevelGeo(new THREE.PlaneGeometry(0.5, 0.17)), pMat);
        plate.position.set(0, 0.5, targetLen * 0.5 + 0.03);
        g.add(plate);
      }
      const vShadow = new THREE.Mesh(
        this.trackLevelGeo(new THREE.PlaneGeometry(targetW * 1.24, targetLen * 1.16)),
        this.trackLevelMat(
          new THREE.MeshBasicMaterial({
            map: this.textures.getShadowDiscTexture(),
            transparent: true,
            depthWrite: false,
            opacity: 0.5,
          })
        )
      );
      vShadow.rotation.x = -Math.PI / 2;
      vShadow.position.y = 0.025;
      g.add(vShadow);
    }

    // Crisp HDR glowing headlights (oncoming) / brake taillights (parked) facing player (+Z)
    const lampMat = isOncoming ? headlightMat : tailMat;
    for (const side of [-1, 1]) {
      const lamp = new THREE.Mesh(this.trackLevelGeo(new THREE.BoxGeometry(0.32, 0.14, 0.08)), lampMat);
      lamp.position.set(side * (targetW * 0.31), 0.72, targetLen * 0.5 + 0.02);
      g.add(lamp);

      if (isOncoming && headlightsOn) {
        const beam = new THREE.Mesh(this.trackLevelGeo(new THREE.ConeGeometry(1.1, 5.6, 10, 1, true)), beamMat);
        beam.rotation.x = -Math.PI / 2;
        beam.position.set(side * (targetW * 0.31), 0.58, targetLen * 0.5 + 2.8);
        g.add(beam);
      }
    }
    if (isOncoming && headlightsOn) {
      const poolMesh = new THREE.Mesh(this.trackLevelGeo(new THREE.PlaneGeometry(3.4, 6.2)), beamPoolMat);
      poolMesh.rotation.x = -Math.PI / 2;
      poolMesh.position.set(0, 0.03, targetLen * 0.5 + 3.2);
      g.add(poolMesh);
    }

    return g;
  }

  private createPickupMesh(
    pk: PickupData,
    parcelRingMat: THREE.Material,
    powerupHaloMat: THREE.Material,
    powerupCoreGeo: THREE.BufferGeometry
  ): THREE.Object3D {
    if (pk.type === 'coin') {
      const m = new THREE.Mesh(this.coinGeo, this.coinMat);
      m.castShadow = true;
      return m;
    }

    if (pk.type === 'parcel') {
      const g = new THREE.Group();
      const box = new THREE.Mesh(this.parcelGeo, this.parcelMat);
      box.castShadow = true;
      const glowRing = new THREE.Mesh(this.ringGeo, parcelRingMat);
      glowRing.rotation.x = Math.PI / 2;
      glowRing.position.y = -0.5;
      g.add(box, glowRing);
      return g;
    }

    const g = new THREE.Group();
    const mat = this.powerupMats[pk.type] ?? this.powerupMats.magnet;
    const core = new THREE.Mesh(powerupCoreGeo, mat);
    core.castShadow = true;
    const halo = new THREE.Mesh(this.ringGeo, powerupHaloMat);
    g.add(core, halo);
    return g;
  }

  private createFinishArch(theme: WorldTheme, isLit: boolean): THREE.Group {
    const g = new THREE.Group();
    const pillarMat = this.trackLevelMat(
      applyCurvedWorld(
        new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.32, metalness: 0.78 })
      )
    );
    const accentMat = this.trackLevelMat(
      applyCurvedWorld(
        new THREE.MeshStandardMaterial({
          color: theme.accentHex,
          emissive: theme.accentHex,
          emissiveIntensity: isLit ? 1.8 : 0.65,
        })
      )
    );
    const bannerMat = this.trackLevelMat(
      applyCurvedWorld(
        new THREE.MeshStandardMaterial({
          map: this.textures.getFinishBannerTexture(),
          emissive: isLit ? 0xffffff : 0x000000,
          emissiveMap: isLit ? this.textures.getFinishBannerTexture() : undefined,
          emissiveIntensity: isLit ? 0.9 : 0,
          roughness: 0.4,
        })
      )
    );

    const pillarGeo = this.trackLevelGeo(new THREE.BoxGeometry(0.68, 5.8, 0.68));
    const stripeGeo = this.trackLevelGeo(new THREE.BoxGeometry(0.76, 0.36, 0.76));
    for (const side of [-1, 1]) {
      const pillar = new THREE.Mesh(pillarGeo, pillarMat);
      pillar.position.set(side * (ROAD_WIDTH * 0.5 + 0.1), 2.9, 0);
      pillar.castShadow = true;
      const stripe = new THREE.Mesh(stripeGeo, accentMat);
      stripe.position.set(side * (ROAD_WIDTH * 0.5 + 0.1), 1.6, 0);
      const stripe2 = stripe.clone();
      stripe2.position.y = 3.6;
      g.add(pillar, stripe, stripe2);
    }

    const banner = new THREE.Mesh(this.trackLevelGeo(new THREE.BoxGeometry(ROAD_WIDTH + 0.9, 1.8, 0.45)), bannerMat);
    banner.position.set(0, 5.1, 0);
    banner.castShadow = true;
    g.add(banner);

    const pad = new THREE.Mesh(
      this.trackLevelGeo(new THREE.PlaneGeometry(ROAD_WIDTH - 0.6, 5.5)),
      this.trackLevelMat(
        applyCurvedWorld(
          new THREE.MeshBasicMaterial({
            color: 0x22c55e,
            transparent: true,
            opacity: isLit ? 0.6 : 0.35,
          })
        )
      )
    );
    pad.rotation.x = -Math.PI / 2;
    pad.position.y = 0.03;
    g.add(pad);

    return g;
  }

  clearLevel(): void {
    while (this.levelGroup.children.length > 0) {
      this.levelGroup.remove(this.levelGroup.children[0]);
    }
    for (const g of this.levelGeometries) g.dispose();
    for (const m of this.levelMaterials) m.dispose();
    this.levelGeometries = [];
    this.levelMaterials = [];
  }

  clearEnvironment(): void {
    this.disposeSkyline();
    while (this.environmentGroup.children.length > 0) {
      this.environmentGroup.remove(this.environmentGroup.children[0]);
    }
    this.segmentGroups.length = 0;
    this.pedestrians.length = 0;
    for (const g of this.sharedGeometries) g.dispose();
    for (const m of this.sharedMaterials) m.dispose();
    this.sharedGeometries = [];
    this.sharedMaterials = [];
    this.envKey = '';
  }

  dispose(): void {
    this.clearLevel();
    this.clearEnvironment();
    this.coinGeo.dispose();
    this.coinMat.dispose();
    this.parcelGeo.dispose();
    this.parcelMat.dispose();
    this.ringGeo.dispose();
    for (const m of Object.values(this.powerupMats)) m.dispose();
  }
}
