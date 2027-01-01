import fs from 'node:fs';
import path from 'node:path';

const Q_BASE = 'https://raw.githubusercontent.com/trebeljahr/quaternius-showcase/main/public/glb';
const K_BASE = 'https://raw.githubusercontent.com/Arslan12216775/kenney_car-kit/master/Models/GLB%20format';

const ASSETS = [
  // Rigged humans come from scripts/build-courier.mjs (Quaternius Universal Base Character + Animation Library)
  // Rigged chasing dog (Quaternius CC0)
  ['characters/husky.glb', `${Q_BASE}/animals_pack/Husky.glb`],

  // Sculpted vehicles & traffic cone (Kenney CC0)
  ['vehicles/taxi.glb', `${K_BASE}/taxi.glb`],
  ['vehicles/sedan_sports.glb', `${K_BASE}/sedan-sports.glb`],
  ['vehicles/suv_luxury.glb', `${K_BASE}/suv-luxury.glb`],
  ['vehicles/van.glb', `${K_BASE}/van.glb`],
  ['vehicles/delivery.glb', `${K_BASE}/delivery.glb`],
  ['vehicles/truck.glb', `${K_BASE}/truck.glb`],
  ['vehicles/garbage_truck.glb', `${K_BASE}/garbage-truck.glb`],
  ['vehicles/police.glb', `${K_BASE}/police.glb`],
  ['vehicles/sedan.glb', `${K_BASE}/sedan.glb`],
  ['vehicles/suv.glb', `${K_BASE}/suv.glb`],
  ['vehicles/hatchback_sports.glb', `${K_BASE}/hatchback-sports.glb`],
  ['vehicles/ambulance.glb', `${K_BASE}/ambulance.glb`],
  ['props/cone.glb', `${K_BASE}/cone.glb`],

  // Sculpted buildings (Quaternius CC0)
  ['buildings/house1.glb', `${Q_BASE}/buildings_pack_2/House1.glb`],
  ['buildings/house2.glb', `${Q_BASE}/buildings_pack_2/House2.glb`],
  ['buildings/bldg1.glb', `${Q_BASE}/buildings_pack_2/Building1_Large.glb`],
  ['buildings/bldg2.glb', `${Q_BASE}/buildings_pack_2/Building2_Large.glb`],
  ['buildings/bldg3.glb', `${Q_BASE}/buildings_pack_2/Building3_Big.glb`],
  ['buildings/bldg4.glb', `${Q_BASE}/buildings_pack_2/Building4.glb`],
  ['buildings/store_balcony.glb', `${Q_BASE}/buildings_pack_3/2Story_Balcony_Mat.glb`],
  ['buildings/store_columns.glb', `${Q_BASE}/buildings_pack_3/2Story_Columns_Mat.glb`],
  ['buildings/store_sign.glb', `${Q_BASE}/buildings_pack_3/1Story_Sign_Mat.glb`],

  // Street clutter & nature (Quaternius CC0)
  ['props/streetlight.glb', `${Q_BASE}/street_pack/Streetlight_Single.glb`],
  ['props/traffic_light.glb', `${Q_BASE}/street_pack/TrafficLight.glb`],
  ['props/sign_stop.glb', `${Q_BASE}/street_pack/Sign_Stop.glb`],
  ['props/tree1.glb', `${Q_BASE}/simple_nature_pack/Tree1.glb`],
  ['props/tree2.glb', `${Q_BASE}/simple_nature_pack/Tree2.glb`],
  ['props/bush1.glb', `${Q_BASE}/simple_nature_pack/Bush1.glb`],
  ['props/neon_sign1.glb', `${Q_BASE}/cyberpunk_pack/Sign_1.glb`],
  ['props/neon_sign2.glb', `${Q_BASE}/cyberpunk_pack/Sign_2.glb`],
  ['props/ac_stacked.glb', `${Q_BASE}/cyberpunk_pack/AC_Stacked.glb`],

  // Indian City Map packs (Mumbai, Pune, Nashik, Nagpur — Quaternius CC0)
  // Mumbai: coastal skyscrapers, palms & Marine Drive double lamps
  ['buildings/bldg_stack6.glb', `${Q_BASE}/buildings_pack_3/6Story_Stack_Mat.glb`],
  ['props/palm1.glb', `${Q_BASE}/nature_pack/PalmTree_1.glb`],
  ['props/palm2.glb', `${Q_BASE}/nature_pack/PalmTree_3.glb`],
  ['props/streetlight_double.glb', `${Q_BASE}/street_pack/Streetlight_Double.glb`],

  // Pune: Deccan heritage fort gate, 4-story avenue buildings, lush trees & benches
  ['buildings/bldg_4story.glb', `${Q_BASE}/buildings_pack_3/4Story_Wide_2Doors_Roof_Mat.glb`],
  ['buildings/bldg_fort_gate.glb', `${Q_BASE}/real_time_strategy_pack/WallTowers_Door_SecondAge.glb`],
  ['props/common_tree1.glb', `${Q_BASE}/nature_pack/CommonTree_1.glb`],
  ['props/common_tree2.glb', `${Q_BASE}/nature_pack/CommonTree_3.glb`],
  ['props/bench1.glb', `${Q_BASE}/medieval_village_pack/Bench_1.glb`],

  // Nashik: Godavari ghat temple, Sahyadri hills, pine trees & vineyard stalls
  ['buildings/bldg_temple.glb', `${Q_BASE}/real_time_strategy_pack/Temple_SecondAge_Level2.glb`],
  ['buildings/bldg_2story_round.glb', `${Q_BASE}/buildings_pack_3/2Story_RoundRoof_Mat.glb`],
  ['props/gazebo.glb', `${Q_BASE}/medieval_village_pack/Gazebo.glb`],
  ['props/market_stall1.glb', `${Q_BASE}/medieval_village_pack/MarketStand_1.glb`],
  ['props/berry_bush.glb', `${Q_BASE}/nature_pack/BushBerries_2.glb`],
  ['props/pine1.glb', `${Q_BASE}/nature_pack/PineTree_1.glb`],
  ['props/mountain_group.glb', `${Q_BASE}/real_time_strategy_pack/Mountain_Group_1.glb`],

  // Nagpur: Orange City citrus trees, Zero Mile monument & market stalls
  ['buildings/bldg_monument.glb', `${Q_BASE}/real_time_strategy_pack/Wonder_SecondAge_Level2.glb`],
  ['buildings/bldg_3story_balcony.glb', `${Q_BASE}/buildings_pack_3/3Story_Balcony_Mat.glb`],
  ['props/orange_tree.glb', `${Q_BASE}/crops_pack/Orange_4.glb`],
  ['props/autumn_tree.glb', `${Q_BASE}/nature_pack/CommonTree_Autumn_2.glb`],
  ['props/market_stall2.glb', `${Q_BASE}/medieval_village_pack/MarketStand_2.glb`],

  // Street pedestrians (Quaternius Modular Men/Women, CC0 — skinned, used as standing street life)
  ['people/man_casual.glb', `${Q_BASE}/modular_men/Casual.glb`],
  ['people/man_casual2.glb', `${Q_BASE}/modular_men/Casual2.glb`],
  ['people/man_worker.glb', `${Q_BASE}/modular_men/Worker.glb`],
  ['people/woman_casual.glb', `${Q_BASE}/modular_women/Casual.glb`],
  ['people/woman_worker.glb', `${Q_BASE}/modular_women/Worker.glb`],
];

const OUT_DIR = path.resolve('public/models');

function parseGlbSummary(buf) {
  if (buf.length < 20 || buf.toString('ascii', 0, 4) !== 'glTF') {
    return { valid: false };
  }
  const chunkLen = buf.readUInt32LE(12);
  const chunkType = buf.toString('ascii', 16, 20);
  if (chunkType !== 'JSON') return { valid: true, note: 'no JSON chunk' };
  const json = JSON.parse(buf.toString('utf8', 20, 20 + chunkLen));
  const anims = (json.animations || []).map((a) => a.name);
  const bones = (json.nodes || [])
    .filter((n) => n.name && /spine|chest|torso|upper|neck|hips|root/i.test(n.name))
    .map((n) => n.name);
  return { valid: true, anims, bones, meshes: (json.meshes || []).length };
}

async function run() {
  let totalBytes = 0;
  for (const [rel, url] of ASSETS) {
    const dest = path.join(OUT_DIR, rel);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    let buf;
    if (fs.existsSync(dest) && fs.statSync(dest).size > 256) {
      buf = fs.readFileSync(dest);
    } else {
      const res = await fetch(url);
      if (!res.ok) {
        console.error(`FAIL ${rel}: HTTP ${res.status} from ${url}`);
        process.exitCode = 1;
        continue;
      }
      buf = Buffer.from(await res.arrayBuffer());
      fs.writeFileSync(dest, buf);
    }
    const info = parseGlbSummary(buf);
    if (!info.valid) {
      console.error(`INVALID GLB ${rel}`);
      process.exitCode = 1;
      continue;
    }
    totalBytes += buf.length;
    const kb = (buf.length / 1024).toFixed(0);
    const animStr = info.anims?.length ? ` anims=[${info.anims.join(', ')}]` : '';
    const boneStr = info.bones?.length ? ` bones=[${info.bones.slice(0, 6).join(', ')}]` : '';
    console.log(`OK ${rel.padEnd(28)} ${kb.padStart(5)}KB  meshes=${info.meshes}${animStr}${boneStr}`);
  }
  console.log(`\nTotal downloaded/verified: ${(totalBytes / (1024 * 1024)).toFixed(2)} MB across ${ASSETS.length} GLBs`);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
