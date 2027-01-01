export type WorldId = 1 | 2 | 3 | 4 | 5;

export type TimeOfDay = 'day' | 'sunset' | 'night';

export type TimeOfDayMode = 'auto' | TimeOfDay;

export interface LightingPreset {
  id: TimeOfDay;
  label: string;
  skyTop: string;
  skyMid: string;
  skyHorizon: string;
  envSkyTop: string;
  envSkyBottom: string;
  sunDiscColor: number;
  sunPosition: [number, number, number];
  sunColor: number;
  sunIntensity: number;
  ambientColor: number;
  ambientIntensity: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  fogColor: number;
  fogNear: number;
  fogFar: number;
  exposure: number;
  streetlightsOn: boolean;
  headlightsOn: boolean;
  windowsLit: boolean;
  wetBoost: boolean;
  starsVisible: boolean;
  cloudsVisible: boolean;
  shadowOpacity: number;
}

export type ObstacleType =
  | 'low_barrier'
  | 'high_gate'
  | 'bus'
  | 'van'
  | 'taxi'
  | 'ramp'
  | 'moving_vehicle';

export type PickupType =
  | 'coin'
  | 'parcel'
  | 'magnet'
  | 'hoverboard'
  | 'jetpack'
  | 'multiplier';

export type UpgradeKey = 'magnet' | 'hoverboard' | 'jetpack' | 'multiplier';

export type SkinId = 'classic' | 'midnight' | 'golden' | 'cyber' | 'arctic';

export type CharacterGender = 'male' | 'female';

export type CharacterId = 'leo' | 'maya' | 'zoe' | 'marcus' | 'aria' | 'kai';

export interface CharacterDef {
  id: CharacterId;
  name: string;
  gender: CharacterGender;
  role: string;
  cost: number;
  bodyKey: 'courier_body' | 'courier_female';
  hairKey:
    | 'courier_hair'
    | 'courier_hair_parted'
    | 'courier_hair_buns'
    | 'courier_hair_long'
    | 'courier_hair_buzzed_female';
  beardKey?: 'courier_hair_beard';
  hairColor: number;
  showCap: boolean;
  swatchCss: string;
}

export type CityId = 'mumbai' | 'pune' | 'nashik' | 'nagpur';

export interface CityDef {
  id: CityId;
  name: string;
  stateTag: string;
  subtitle: string;
  badgeIcon: string;
  cost: number;
  unlockLevel: number;
  swatchCss: string;
  accentHex: string;
  roadEdgeColor: string;
  roadStripeColor: string;
  curbColorA: string;
  curbColorB: string;
  sidewalkColor: string;
  lightGlowHex: string;
  hasLanternArches?: boolean;
  lanternColors?: [number, number];
  hasMountains?: boolean;
  tallSkyline?: boolean;
  buildings: string[];
  landmarkKey: string;
  landmarkHeight: number;
  trees: string[];
  treeHeight: number;
  sideProps: string[];
  streetLightKey: 'prop_streetlight' | 'prop_streetlight_double';
}

export type GamePhase =
  | 'title'
  | 'map'
  | 'cities'
  | 'shop'
  | 'playing'
  | 'paused'
  | 'victory'
  | 'gameover';

export interface WorldTheme {
  id: WorldId;
  name: string;
  shortName: string;
  subtitle: string;
  range: [number, number];
  accentHex: string;
  badgeBg: string;
  skyTop: string;
  skyMid: string;
  skyBottom: string;
  fogColor: number;
  fogNear: number;
  fogFar: number;
  ambientColor: number;
  ambientIntensity: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  sunColor: number;
  sunIntensity: number;
  roadColor: string;
  roadStripeColor: string;
  roadEdgeColor: string;
  roadRoughness: number;
  roadMetalness: number;
  wetRoad: boolean;
  sidewalkColor: string;
  curbColorA: string;
  curbColorB: string;
  buildingPalette: string[];
  windowGlow: string;
  windowLit: boolean;
  hasLanternArches: boolean;
  hasRain: boolean;
  hasLightning: boolean;
  hasRooftopRails: boolean;
  hasBridgeTruss: boolean;
  musicBpm: number;
  musicRootMidi: number;
  curveXAmplitude: number;
  curveYBase: number;
}

export interface LevelConfig {
  id: number;
  world: WorldId;
  name: string;
  milestone: 'none' | 'checkpoint' | 'boss';
  distance: number;
  baseSpeed: number;
  maxSpeed: number;
  targetParcels: number;
  targetCoins: number;
  parTimeSec: number;
  defaultTimeOfDay: TimeOfDay;
  hasRamps: boolean;
  hasMovingVehicles: boolean;
  hasHighGates: boolean;
  hasPowerups: boolean;
  chunkDensity: number;
}

export interface ObstacleData {
  id: string;
  type: ObstacleType;
  lane: 0 | 1 | 2;
  z: number; // positive distance ahead along track (rendered at -z)
  length: number;
  height: number;
  speed?: number; // units/sec moving toward player (positive) for moving_vehicle
  vehicleStyle?: 'taxi' | 'van' | 'bus';
  isRoofable?: boolean;
  rampTopHeight?: number;
  colorIndex?: number;
}

export interface PickupData {
  id: string;
  type: PickupType;
  lane: 0 | 1 | 2;
  z: number; // positive distance ahead along track (rendered at -z)
  y: number;
}

export interface LevelLayout {
  levelId: number;
  config: LevelConfig;
  obstacles: ObstacleData[];
  pickups: PickupData[];
}

export interface SkinDef {
  id: SkinId;
  name: string;
  cost: number;
  jacket: number;
  pants: number;
  cap: number;
  pack: number;
  packGlow: number;
  sneakers: number;
  skinTone: number;
  swatchCss: string;
}

export interface SettingsData {
  sfx: boolean;
  music: boolean;
  haptics: boolean;
  sandboxUnlockAll: boolean;
  timeOfDayMode: TimeOfDayMode;
}

export interface SaveData {
  highestUnlocked: number;
  stars: Record<number, number>;
  bestScores: Record<number, number>;
  coins: number;
  upgrades: Record<UpgradeKey, number>;
  ownedSkins: SkinId[];
  equippedSkin: SkinId;
  ownedCharacters: CharacterId[];
  equippedCharacter: CharacterId;
  ownedCities: CityId[];
  equippedCity: CityId;
  settings: SettingsData;
  tutorialSeen: boolean;
}

export interface ActivePowerups {
  magnet: number;
  magnetMax: number;
  hoverboard: number;
  hoverboardMax: number;
  jetpack: number;
  jetpackMax: number;
  multiplier: number;
  multiplierMax: number;
}

export interface RunHudState {
  levelId: number;
  levelName: string;
  worldId: WorldId;
  progress: number; // 0..1
  distanceRun: number;
  distanceTotal: number;
  coins: number;
  parcels: number;
  targetParcels: number;
  score: number;
  combo: number;
  speed: number;
  elapsedSec: number;
  parTimeSec: number;
  multiplier: number;
  boardCharge: number; // 0..100
  boardActive: boolean;
  chaserClose: boolean;
  powerups: ActivePowerups;
  starsEarned: number;
  rewardCoins: number;
  failReason: 'crash' | 'caught' | 'parcels' | null;
  newBest: boolean;
}

export interface LevelCompleteResult {
  stars: number;
  previousStars: number;
  rewardCoins: number;
  score: number;
  newBest: boolean;
  unlockedLevel: number;
}

export const LANE_POSITIONS: readonly [number, number, number] = [-2.4, 0, 2.4];
export const LANE_WIDTH = 2.4;
export const ROAD_WIDTH = 8.4;
export const BUS_ROOF_HEIGHT = 2.35;
