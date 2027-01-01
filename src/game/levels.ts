import {
  BUS_ROOF_HEIGHT,
  type LevelConfig,
  type LevelLayout,
  type ObstacleData,
  type ObstacleType,
  type PickupData,
  type PickupType,
  type WorldId,
} from './types';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const LEVEL_NAMES_BY_WORLD: Record<WorldId, string[]> = {
  1: [
    'Morning Mail', 'Bakery Corner', 'Maple Lane', 'Scooter Row', 'First Rush',
    'Parkside Drop', 'Breeze Alley', 'Cafe Sprint', 'Sunny Square', 'Midday Express',
    'Bungalow Beat', 'Juice Stand', 'School Zone', 'Garden Curve', 'Corner Block',
    'Postmark Run', 'Lemonade Dash', 'Hilltop Stop', 'Suburb Sprint', 'Suburb Boss Run',
  ],
  2: [
    'Metro Entry', 'Cab Crawl', 'Ticker Tape', 'Market Plaza', 'Rush Hour',
    'Tower Shadow', 'Crosswalk Jam', 'Bus Terminal', 'Espresso Dash', 'Midtown Surge',
    'Broadway Blur', 'Steel Avenue', 'Clocktower', 'Subway Grate', 'Avenue 42',
    'Gridlock Skip', 'Financial Mile', 'Apex Plaza', 'Downtown Sprint', 'Downtown Boss Run',
  ],
  3: [
    'Lantern Gate', 'Noodle Steam', 'Neon Drizzle', 'Spice Alley', 'Night Shift',
    'Arcade Glow', 'Wok & Roll', 'Cyber Stall', 'Moonlight Curb', 'Velvet Strip',
    'Paper Lantern', 'Midnight Tea', 'Bazaar Blitz', 'Magenta Mile', 'Signboard Run',
    'Festival Lane', 'Glow Reflect', 'Late Craving', 'Market Sprint', 'Market Boss Run',
  ],
  4: [
    'Skyway Lift', 'AC Alley', 'Amber Edge', 'Solar Deck', 'Updraft Run',
    'Penthouse Hop', 'Copper Glow', 'Crane Swing', 'Billboard Top', 'Sunset Drift',
    'Terrace Leap', 'Golden Vent', 'Cloudline', 'Helipad Dash', 'Horizon Gap',
    'Violet Beam', 'Highwire Box', 'Skyline Rush', 'Roof Sprint', 'Rooftop Boss Run',
  ],
  5: [
    'Cloudbreak', 'Rain Gate', 'Thunder Toll', 'Flash Bridge', 'Storm Surge',
    'Siren Strip', 'Slippery Mile', 'Tunnel Exit', 'Overpass Fury', 'Lightning Arc',
    'Pylon Chase', 'Squall Line', 'Hydro Sprint', 'Night Convoy', 'Volt Highway',
    'Gale Force', 'Express Hauler', 'Tempest Run', 'Final Approach', 'Storm Grand Finale',
  ],
};

function buildLevelConfig(id: number): LevelConfig {
  const world = Math.ceil(id / 20) as WorldId;
  const worldIndex = (id - 1) % 20; // 0..19
  const t = (id - 1) / 99; // 0..1
  const milestone = id % 20 === 0 ? 'boss' : id % 5 === 0 ? 'checkpoint' : 'none';

  const distance = Math.round((380 + t * 880 + (milestone === 'boss' ? 90 : 0)) / 10) * 10;
  const baseSpeed = +(19.5 + t * 15.5 + (milestone === 'boss' ? 1.5 : 0)).toFixed(1);
  const maxSpeed = +(baseSpeed + 4.8 + t * 2.4).toFixed(1);
  const targetParcels = Math.min(12, 4 + Math.floor(id / 12) + (milestone === 'boss' ? 1 : 0));
  const targetCoins = Math.round((35 + id * 1.5) / 5) * 5;
  const avgSpeed = (baseSpeed + maxSpeed) * 0.5;
  const parTimeSec = Math.round(distance / avgSpeed + 3.0);

  const defaultTimeOfDay =
    world === 3
      ? 'night'
      : world === 4
        ? 'sunset'
        : world === 5
          ? (worldIndex % 3 === 0 ? 'sunset' : 'night')
          : worldIndex % 5 === 4
            ? 'night'
            : worldIndex % 3 === 2
              ? 'sunset'
              : 'day';

  return {
    id,
    world,
    name: LEVEL_NAMES_BY_WORLD[world][worldIndex],
    milestone,
    distance,
    baseSpeed,
    maxSpeed,
    targetParcels,
    targetCoins,
    parTimeSec,
    defaultTimeOfDay,
    hasRamps: id >= 2,
    hasMovingVehicles: id >= 3,
    hasHighGates: id >= 1,
    hasPowerups: id >= 1,
    chunkDensity: 0.8 + t * 0.2,
  };
}

export const LEVELS: LevelConfig[] = Array.from({ length: 100 }, (_, i) => buildLevelConfig(i + 1));

export function getLevelConfig(levelId: number): LevelConfig {
  const clamped = Math.max(1, Math.min(100, Math.round(levelId)));
  return LEVELS[clamped - 1];
}

const START_CLEAR_Z = 32;
const END_CLEAR_Z = 36;
const SLICE_STEP = 4;

interface ObstacleSpec {
  length: number;
  height: number;
  isRoofable?: boolean;
  rampTopHeight?: number;
}

const OBSTACLE_SPECS: Record<ObstacleType, ObstacleSpec> = {
  low_barrier: { length: 1.1, height: 1.2 },
  high_gate: { length: 1.2, height: 3.1 },
  taxi: { length: 4.4, height: 1.7 },
  van: { length: 5.8, height: 2.15 },
  bus: { length: 10.2, height: BUS_ROOF_HEIGHT, isRoofable: true },
  ramp: { length: 5.4, height: BUS_ROOF_HEIGHT, rampTopHeight: BUS_ROOF_HEIGHT },
  moving_vehicle: { length: 5.2, height: 2.0 },
};

function otherLanes(lane: 0 | 1 | 2): (0 | 1 | 2)[] {
  return ([0, 1, 2] as (0 | 1 | 2)[]).filter((l) => l !== lane);
}

function pick<T>(rng: () => number, items: readonly T[]): T {
  return items[Math.floor(rng() * items.length)];
}

export function generateLevelLayout(levelId: number): LevelLayout {
  const config = getLevelConfig(levelId);
  const rng = mulberry32(levelId * 7919 + 4241);
  const obstacles: ObstacleData[] = [];
  const pickups: PickupData[] = [];

  let obsCounter = 0;
  let pickCounter = 0;

  const pushObs = (
    type: ObstacleType,
    lane: 0 | 1 | 2,
    z: number,
    extra: Partial<ObstacleData> = {}
  ) => {
    const spec = OBSTACLE_SPECS[type];
    obstacles.push({
      id: `o_${levelId}_${obsCounter++}`,
      type,
      lane,
      z,
      length: extra.length ?? spec.length,
      height: extra.height ?? spec.height,
      isRoofable: extra.isRoofable ?? spec.isRoofable,
      rampTopHeight: extra.rampTopHeight ?? spec.rampTopHeight,
      speed: extra.speed,
      vehicleStyle: extra.vehicleStyle,
      colorIndex: extra.colorIndex ?? Math.floor(rng() * 5),
    });
  };

  const pushPickup = (type: PickupType, lane: 0 | 1 | 2, z: number, y = 1.05) => {
    pickups.push({
      id: `p_${levelId}_${pickCounter++}`,
      type,
      lane,
      z,
      y,
    });
  };

  const pushCoinLine = (lane: 0 | 1 | 2, startZ: number, count: number, spacing = 2.6, y = 1.05) => {
    for (let i = 0; i < count; i++) {
      pushPickup('coin', lane, startZ + i * spacing, y);
    }
  };

  const pushCoinArc = (lane: 0 | 1 | 2, centerZ: number, count = 5, spacing = 1.9, peak = 2.95) => {
    for (let i = 0; i < count; i++) {
      const u = count === 1 ? 0.5 : i / (count - 1);
      const y = 1.15 + Math.sin(u * Math.PI) * (peak - 1.15);
      pushPickup('coin', lane, centerZ + (i - (count - 1) / 2) * spacing, y);
    }
  };

  // Opening coin runway so player immediately feels rewarded
  pushCoinLine(1, 14, 5, 2.8, 1.05);

  const playableEnd = config.distance - END_CLEAR_Z;
  let z = START_CLEAR_Z;
  let safeLane: 0 | 1 | 2 = 1;
  let parcelsPlaced = 0;
  let powerupsPlaced = 0;
  const maxPowerups = Math.max(2, Math.min(6, Math.floor(config.distance / 170)));
  const powerupTypes: PickupType[] = ['magnet', 'hoverboard', 'jetpack', 'multiplier'];

  // Cap bonus bus-roof parcels so ground parcels alone always suffice to pass
  const maxRoofParcels = Math.min(2, Math.floor(config.targetParcels * 0.4));
  let roofParcelsPlaced = 0;

  // Compute target chunk spacing — punchy flow-state rhythm with fair reaction windows
  const gapScale = 0.94 - (config.chunkDensity - 0.8) * 0.7;

  while (z < playableEnd - 22) {
    const progress = (z - START_CLEAR_Z) / Math.max(1, playableEnd - START_CLEAR_Z);
    const shouldPlacePowerup =
      config.hasPowerups &&
      powerupsPlaced < maxPowerups &&
      progress > (powerupsPlaced + 0.55) / (maxPowerups + 0.4);

    // Choose adjacent next safe lane so transitions are always reachable
    const nextCandidates: (0 | 1 | 2)[] =
      safeLane === 0 ? [0, 1] : safeLane === 2 ? [1, 2] : [0, 1, 2];
    const nextSafe = pick(rng, nextCandidates);

    // Choose pattern
    const r = rng();
    let chunkEnd = z;

    if (shouldPlacePowerup) {
      // Generous powerup runway
      const pType = powerupTypes[(levelId + powerupsPlaced) % powerupTypes.length];
      pushPickup(pType, nextSafe, z + 3, 1.25);
      const blocked = pick(rng, otherLanes(nextSafe));
      pushObs('low_barrier', blocked, z + 3);
      pushCoinLine(nextSafe, z + 7, 4, 2.5, 1.05);
      powerupsPlaced++;
      chunkEnd = z + 18;
    } else if (config.hasRamps && r < 0.2 && z + 26 < playableEnd) {
      // Ramp to bus roof chain!
      const rampLane = nextSafe;
      pushObs('ramp', rampLane, z + 2.7);
      pushObs('bus', rampLane, z + 10.6);
      // Optional extra bus length in later worlds
      const doubleBus = config.world >= 2 && z + 32 < playableEnd && rng() < 0.55;
      if (doubleBus) {
        pushObs('bus', rampLane, z + 21.0);
        pushCoinLine(rampLane, z + 7, 7, 2.8, BUS_ROOF_HEIGHT + 1.1);
        chunkEnd = z + 28;
      } else {
        pushCoinLine(rampLane, z + 7, 4, 2.6, BUS_ROOF_HEIGHT + 1.1);
        chunkEnd = z + 18;
      }
      // Optional bonus parcel reward on the bus roof (never mandatory to pass)
      if (roofParcelsPlaced < maxRoofParcels && parcelsPlaced < config.targetParcels + 2) {
        pushPickup('parcel', rampLane, z + 10.6, BUS_ROOF_HEIGHT + 1.35);
        roofParcelsPlaced++;
        parcelsPlaced++;
      }
      // Flank another lane with a parked vehicle for exciting framing
      const side = pick(rng, otherLanes(rampLane));
      pushObs(config.world >= 2 ? 'bus' : 'van', side, z + 10.6);
    } else if (r < 0.44) {
      // Jump-Then-Slide Rhythm Combo OR Jumpable barrier slalom
      if (rng() < 0.48 && z + 18 < playableEnd) {
        pushObs('low_barrier', nextSafe, z + 2);
        pushCoinArc(nextSafe, z + 2, 3, 1.5, 2.75);
        pushObs('high_gate', nextSafe, z + 10.5);
        pushCoinLine(nextSafe, z + 8.5, 3, 1.8, 0.72);
        const side = pick(rng, otherLanes(nextSafe));
        pushObs('taxi', side, z + 5.5);
        chunkEnd = z + 15;
      } else {
        const [l1, l2] = otherLanes(nextSafe);
        pushObs('low_barrier', l1, z + 2);
        pushCoinArc(l1, z + 2, 3, 1.6, 2.75);
        if (rng() < 0.72 + config.world * 0.05) {
          pushObs('low_barrier', l2, z + 2);
        }
        pushCoinLine(nextSafe, z + 2, 4, 2.4, 1.05);
        chunkEnd = z + 12;
      }
    } else if (config.hasHighGates && r < 0.58) {
      // Overhead roll gate set-piece (all lanes have rollable gate or 2 gates + 1 clear)
      const [l1, l2] = otherLanes(nextSafe);
      pushObs('high_gate', nextSafe, z + 2);
      pushCoinLine(nextSafe, z - 1.5, 4, 2.2, 0.72);
      pushObs(rng() < 0.5 ? 'low_barrier' : 'high_gate', l1, z + 2);
      if (config.world >= 2 && rng() < 0.7) {
        pushObs('taxi', l2, z + 2.5);
      }
      chunkEnd = z + 14;
    } else if (config.hasMovingVehicles && r < 0.75 && z + 28 < playableEnd) {
      // Oncoming moving vehicle in a non-safe lane (safe lane stays open!)
      const threatLane = pick(rng, otherLanes(nextSafe));
      const vStyle = pick(rng, ['taxi', 'van', 'bus'] as const);
      const vSpeed = 7 + config.world * 2.2;
      pushObs('moving_vehicle', threatLane, z + 14, {
        vehicleStyle: vStyle,
        length: vStyle === 'bus' ? 8.6 : vStyle === 'van' ? 5.6 : 4.4,
        height: vStyle === 'bus' ? 2.2 : vStyle === 'van' ? 2.0 : 1.65,
        speed: vSpeed,
      });
      // Safe lane bonus coins
      pushCoinLine(nextSafe, z + 2, 5, 2.6, 1.05);
      // Optionally add a low barrier in the remaining lane well away from safe
      const thirdLane = ([0, 1, 2] as (0 | 1 | 2)[]).find((l) => l !== nextSafe && l !== threatLane)!;
      if (rng() < 0.55) {
        pushObs('low_barrier', thirdLane, z + 8);
      }
      chunkEnd = z + 19;
    } else if (r < 0.9) {
      // Vehicle corridor (2 lanes occupied by parked buses/vans/taxis, safeLane open!)
      const [l1, l2] = otherLanes(nextSafe);
      const t1 = pick(rng, ['bus', 'van', 'taxi'] as const);
      const t2 = pick(rng, ['van', 'taxi', 'low_barrier'] as const);
      pushObs(t1, l1, z + 5.5);
      if (rng() < 0.78) {
        pushObs(t2, l2, z + 5.5);
      }
      pushCoinLine(nextSafe, z + 1.5, 5, 2.5, 1.05);
      chunkEnd = z + 16;
    } else {
      // Quick double-step zig-zag (always adjacent transitions)
      const midLane = nextSafe;
      const [b1] = otherLanes(midLane);
      pushObs('taxi', b1, z + 2.5);
      pushCoinLine(midLane, z + 0.5, 3, 2.3, 1.05);
      const step2Safe: 0 | 1 | 2 = midLane === 1 ? (rng() < 0.5 ? 0 : 2) : 1;
      const b2 = pick(rng, otherLanes(step2Safe));
      pushObs('low_barrier', b2, z + 11);
      pushCoinLine(step2Safe, z + 8.5, 4, 2.3, 1.05);
      safeLane = step2Safe;
      chunkEnd = z + 19;
      z = chunkEnd + Math.max(8, 12 * gapScale);
      continue;
    }

    safeLane = nextSafe;
    const reactionGap = Math.max(7.2, (9.4 + (config.baseSpeed - 19) * 0.14) * gapScale);
    z = chunkEnd + reactionGap;
  }

  // Prune or move any oncoming moving_vehicle that clips static obstacles or forms a 3-lane wall
  for (let pass = 0; pass < 6; pass++) {
    const sim = simulateMovingVehicles(config, obstacles);
    const badIds = new Set<string>();
    for (const c of sim.clips) badIds.add(c.mvId);
    for (const w of sim.walls) for (const id of w.mvIds) badIds.add(id);
    for (const o of obstacles) {
      if (o.type !== 'moving_vehicle') continue;
      const meetZ = sim.meetZById.get(o.id);
      if (meetZ === undefined || meetZ < 28 || o.z > config.distance - 28) {
        badIds.add(o.id);
      }
    }
    if (badIds.size === 0) break;

    let changed = false;
    for (const id of badIds) {
      const idx = obstacles.findIndex((o) => o.id === id);
      if (idx === -1) continue;
      const mv = obstacles[idx];
      const origLane = mv.lane;
      let fixed = false;
      for (const alt of otherLanes(origLane)) {
        mv.lane = alt;
        const testSim = simulateMovingVehicles(config, obstacles);
        const altMeetZ = testSim.meetZById.get(mv.id);
        const hasClip = testSim.clips.some((c) => c.mvId === mv.id);
        const hasWall = testSim.walls.some((w) => w.mvIds.includes(mv.id));
        if (!hasClip && !hasWall && altMeetZ !== undefined && altMeetZ >= 28) {
          fixed = true;
          changed = true;
          break;
        }
      }
      if (!fixed) {
        obstacles.splice(idx, 1);
        changed = true;
      }
    }
    if (!changed) break;
  }

  // Compute final oncoming-vehicle meeting positions so parcels never overlap traffic
  const finalSim = simulateMovingVehicles(config, obstacles);
  const meetZById = finalSim.meetZById;

  const isLaneClearForParcel = (lane: 0 | 1 | 2, pz: number, minParcelGap = 10): boolean => {
    const blockedStatic = obstacles.some(
      (o) =>
        o.lane === lane &&
        o.type !== 'moving_vehicle' &&
        Math.abs(o.z - pz) < o.length * 0.5 + 3.5
    );
    if (blockedStatic) return false;
    const blockedMoving = obstacles.some((o) => {
      if (o.type !== 'moving_vehicle' || o.lane !== lane) return false;
      const mz = meetZById.get(o.id);
      return mz !== undefined && Math.abs(mz - pz) < o.length * 0.5 + 3.0;
    });
    if (blockedMoving) return false;
    const nearParcel = pickups.some(
      (p) => p.type === 'parcel' && Math.abs(p.z - pz) < minParcelGap
    );
    return !nearParcel;
  };

  // Guarantee enough ground parcels exist so players can always clear the level on foot
  const desiredParcels = config.targetParcels + 2;
  let groundParcels = pickups.filter((p) => p.type === 'parcel' && p.y < 2.0).length;
  let extraAttempts = 0;
  while ((groundParcels < config.targetParcels || parcelsPlaced < desiredParcels) && extraAttempts < 80) {
    extraAttempts++;
    const slotFrac = (extraAttempts * 0.6180339) % 1;
    const pz = Math.round(START_CLEAR_Z + 4 + slotFrac * Math.max(10, playableEnd - START_CLEAR_Z - 8));
    const candidateLanes = ([0, 1, 2] as (0 | 1 | 2)[]).sort(() => rng() - 0.5);
    let placed = false;
    for (const lane of candidateLanes) {
      if (isLaneClearForParcel(lane, pz, extraAttempts > 40 ? 6 : 10)) {
        pushPickup('parcel', lane, pz, 1.35);
        parcelsPlaced++;
        groundParcels++;
        placed = true;
        break;
      }
    }
    if (!placed && extraAttempts > 30) {
      const spot = findClearLaneAt(obstacles, pz, meetZById, playableEnd - 6);
      if (spot) {
        const dup = pickups.some((p) => p.type === 'parcel' && Math.abs(p.z - spot.z) < 4 && p.lane === spot.lane);
        if (!dup) {
          pushPickup('parcel', spot.lane, spot.z, 1.35);
          parcelsPlaced++;
          groundParcels++;
        }
      }
    }
  }

  // Final victory stretch coins leading right into the Drop-Off Arch
  pushCoinLine(1, config.distance - 22, 5, 3.0, 1.15);

  return {
    levelId: config.id,
    config,
    obstacles: obstacles.sort((a, b) => a.z - b.z),
    pickups: pickups.sort((a, b) => a.z - b.z),
  };
}

export interface MovingVehicleSimResult {
  clips: { mvId: string; staticId: string; lane: 0 | 1 | 2; atDist: number }[];
  walls: { atDist: number; mvIds: string[] }[];
  meetZById: Map<string, number>;
}

/** Simulates oncoming traffic with the exact engine.ts speed ramp and activation radius. */
export function simulateMovingVehicles(
  config: LevelConfig,
  obstacles: ObstacleData[]
): MovingVehicleSimResult {
  const DT = 1 / 60;
  const sim = obstacles.map((o) => ({ data: o, curZ: o.z }));
  const hasRampSet = new Set<string>();
  for (const o of sim) {
    if (o.data.isRoofable) {
      const hasR = sim.some(
        (r) =>
          (r.data.type === 'ramp' || r.data.isRoofable) &&
          r.data.lane === o.data.lane &&
          r.data.z < o.data.z &&
          o.data.z - o.data.length * 0.5 - (r.data.z + r.data.length * 0.5) < 2.2
      );
      if (hasR) hasRampSet.add(o.data.id);
    }
  }

  const clips: { mvId: string; staticId: string; lane: 0 | 1 | 2; atDist: number }[] = [];
  const seenClips = new Set<string>();
  const walls: { atDist: number; mvIds: string[] }[] = [];
  const seenWalls = new Set<number>();
  const minDistById = new Map<string, number>();
  const meetZById = new Map<string, number>();

  let d = 0;
  let sp = config.baseSpeed;
  while (d < config.distance) {
    const prog = Math.min(1, d / Math.max(1, config.distance));
    const tgt = config.baseSpeed + (config.maxSpeed - config.baseSpeed) * prog;
    sp += (tgt - sp) * Math.min(1, DT * 3);
    d += sp * DT;

    for (const o of sim) {
      if (o.data.type === 'moving_vehicle' && o.data.speed) {
        const rel = o.curZ - d;
        if (rel < 95 && rel > -20) {
          o.curZ -= o.data.speed * DT;
        }
        const absRel = Math.abs(o.curZ - d);
        const prevMin = minDistById.get(o.data.id) ?? Infinity;
        if (absRel < prevMin) {
          minDistById.set(o.data.id, absRel);
          meetZById.set(o.data.id, o.curZ);
        }
      }
    }

    for (const mv of sim) {
      if (mv.data.type !== 'moving_vehicle') continue;
      const rel = mv.curZ - d;
      if (rel < -2 || rel > 65) continue;
      for (const st of sim) {
        if (st === mv || st.data.lane !== mv.data.lane || st.data.type === 'moving_vehicle') continue;
        if (Math.abs(mv.curZ - st.curZ) < (mv.data.length + st.data.length) * 0.5 - 0.1) {
          const k = `${mv.data.id}|${st.data.id}`;
          if (!seenClips.has(k)) {
            seenClips.add(k);
            clips.push({ mvId: mv.data.id, staticId: st.data.id, lane: mv.data.lane, atDist: d });
          }
        }
      }
    }

    const solidBlocked = new Set<0 | 1 | 2>();
    const wallMvIds: string[] = [];
    for (const o of sim) {
      if (o.data.type === 'low_barrier' || o.data.type === 'high_gate' || o.data.type === 'ramp') continue;
      if (hasRampSet.has(o.data.id)) continue;
      if (Math.abs(o.curZ - d) <= o.data.length * 0.5 + 0.55) {
        solidBlocked.add(o.data.lane);
        if (o.data.type === 'moving_vehicle') wallMvIds.push(o.data.id);
      }
    }
    if (solidBlocked.size === 3) {
      const bucket = Math.floor(d / 6);
      if (!seenWalls.has(bucket)) {
        seenWalls.add(bucket);
        walls.push({ atDist: d, mvIds: wallMvIds });
      }
    }
  }

  return { clips, walls, meetZById };
}

function findClearLaneAt(
  obstacles: ObstacleData[],
  z: number,
  meetZById: Map<string, number>,
  maxZ: number
): { lane: 0 | 1 | 2; z: number } | null {
  for (let k = 0; k <= 8; k++) {
    const offsets = k === 0 ? [0] : [k * 4, -k * 4];
    for (const off of offsets) {
      const cz = z + off;
      if (cz < START_CLEAR_Z + 2 || cz > maxZ) continue;
      for (const lane of [1, 0, 2] as (0 | 1 | 2)[]) {
        const blocked = obstacles.some((o) => {
          if (o.lane !== lane) return false;
          if (o.type === 'moving_vehicle') {
            const mz = meetZById.get(o.id);
            return mz !== undefined && Math.abs(mz - cz) < o.length * 0.5 + 2.5;
          }
          return Math.abs(o.z - cz) < o.length * 0.5 + 2.2;
        });
        if (!blocked) return { lane, z: cz };
      }
    }
  }
  return null;
}

export function validateLevelLayout(layout: LevelLayout): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  const { config, obstacles, pickups } = layout;

  if (config.distance <= START_CLEAR_Z + END_CLEAR_Z) {
    errors.push(`Level ${config.id}: distance ${config.distance} too short`);
  }

  // Check start and finish clear zones (ignore moving vehicles' spawn distance)
  for (const o of obstacles) {
    const minZ = o.z - o.length * 0.5;
    const maxZ = o.z + o.length * 0.5;
    if (o.type !== 'moving_vehicle') {
      if (minZ < 24) {
        errors.push(`Level ${config.id}: obstacle ${o.id} intrudes start zone (minZ=${minZ.toFixed(1)})`);
      }
      if (maxZ > config.distance - 26) {
        errors.push(`Level ${config.id}: obstacle ${o.id} intrudes finish zone (maxZ=${maxZ.toFixed(1)})`);
      }
    }
  }

  // Slice-by-slice reachability check: at every longitudinal slice, at least one lane
  // is completely passable (no full-blocking static obstacle — ramps, low barriers, and high gates are traversable)
  // AND adjacent passable lane sets remain reachable.
  let reachable: Set<0 | 1 | 2> = new Set([0, 1, 2]);
  for (let z = START_CLEAR_Z; z < config.distance - END_CLEAR_Z; z += SLICE_STEP) {
    const blocked = new Set<0 | 1 | 2>();
    for (const o of obstacles) {
      if (
        o.type === 'low_barrier' ||
        o.type === 'high_gate' ||
        o.type === 'ramp' ||
        o.type === 'moving_vehicle'
      ) {
        continue;
      }
      // Roofable buses with a ramp immediately before them are traversable on top
      if (o.isRoofable) {
        const hasRamp = obstacles.some(
          (r) =>
            (r.type === 'ramp' || r.isRoofable) &&
            r.lane === o.lane &&
            r.z < o.z &&
            o.z - o.length * 0.5 - (r.z + r.length * 0.5) < 2.2
        );
        if (hasRamp) continue;
      }
      if (z >= o.z - o.length * 0.5 - 0.6 && z <= o.z + o.length * 0.5 + 0.6) {
        blocked.add(o.lane);
      }
    }

    const open: (0 | 1 | 2)[] = ([0, 1, 2] as (0 | 1 | 2)[]).filter((l) => !blocked.has(l));
    if (open.length === 0) {
      errors.push(`Level ${config.id}: impassable 3-lane wall at z=${z}`);
      break;
    }

    const nextReachable = new Set<0 | 1 | 2>();
    for (const l of open) {
      for (const prev of reachable) {
        if (Math.abs(l - prev) <= 1) {
          nextReachable.add(l);
          break;
        }
      }
    }
    if (nextReachable.size === 0) {
      // Allow lane hop across a 2-step jump when gap is large (just warn if truly impossible)
      // Since chunks reset reachability at gaps, widen if current slice is completely open
      errors.push(`Level ${config.id}: unreachable open lanes at z=${z}`);
      break;
    }

    // Expand reachability by 1 step per open slice
    const expanded = new Set<0 | 1 | 2>(nextReachable);
    for (const l of nextReachable) {
      if (l > 0 && !blocked.has((l - 1) as 0 | 1 | 2)) expanded.add((l - 1) as 0 | 1 | 2);
      if (l < 2 && !blocked.has((l + 1) as 0 | 1 | 2)) expanded.add((l + 1) as 0 | 1 | 2);
    }
    reachable = expanded;
  }

  // Dynamic moving-vehicle wall & clipping check
  const mvSim = simulateMovingVehicles(config, obstacles);
  for (const w of mvSim.walls) {
    errors.push(`Level ${config.id}: impassable 3-lane moving wall at d=${w.atDist.toFixed(1)}`);
  }
  for (const c of mvSim.clips) {
    errors.push(
      `Level ${config.id}: moving vehicle ${c.mvId} clips ${c.staticId} in lane ${c.lane} at d=${c.atDist.toFixed(1)}`
    );
  }

  // Parcel count & placement checks
  const allParcels = pickups.filter((p) => p.type === 'parcel');
  const groundParcels = allParcels.filter((p) => p.y < 2.0);
  if (groundParcels.length < config.targetParcels) {
    errors.push(
      `Level ${config.id}: only ${groundParcels.length} ground parcels placed, needs >= ${config.targetParcels}`
    );
  }
  if (allParcels.length < config.targetParcels + 2) {
    errors.push(
      `Level ${config.id}: only ${allParcels.length} total parcels placed, needs >= ${config.targetParcels + 2}`
    );
  }
  for (const p of groundParcels) {
    for (const o of obstacles) {
      if (o.lane !== p.lane) continue;
      if (o.type === 'moving_vehicle') {
        const mz = mvSim.meetZById.get(o.id);
        if (mz !== undefined && Math.abs(mz - p.z) < o.length * 0.5 + 0.6) {
          errors.push(`Level ${config.id}: parcel at z=${p.z} overlaps moving vehicle ${o.id}`);
        }
      } else if (Math.abs(p.z - o.z) <= o.length * 0.5 + 0.55) {
        if (
          o.type === 'high_gate' ||
          o.type === 'taxi' ||
          o.type === 'van' ||
          (o.type === 'bus' && p.y < o.height)
        ) {
          errors.push(`Level ${config.id}: parcel at z=${p.z} overlaps ${o.type} ${o.id}`);
        }
      }
    }
  }

  return { valid: errors.length === 0, errors };
}
