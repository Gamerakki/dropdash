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
