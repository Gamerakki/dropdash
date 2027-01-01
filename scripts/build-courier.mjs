// Builds the delivery-courier character assets from Quaternius CC0 packs:
//   Universal Base Characters [Standard] (Superhero_Male) + Universal Animation Library 1 & 2 [Standard].
// Output (public/models/courier): courier.glb, courier_female.glb, hair*.glb, anims.glb, LICENSE.txt
// Run once:  node scripts/build-courier.mjs   (downloads are cached in scripts/.cache/courier)
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { Document, NodeIO } from '@gltf-transform/core';

const REPO = 'https://raw.githubusercontent.com/NafisRayan/Animate-Rigged-Humanoid-No-Blender/main';
const BASE = 'Universal Base Characters[Standard]/Universal Base Characters[Standard]';
const BODY_DIR = `${BASE}/Base Characters/Godot - UE`;
const HAIR_DIR = `${BASE}/Hairstyles/Rigged to Head Bone/glTF (Godot -Unreal)`;
const UAL1 = 'Universal Animation Library[Standard]/Universal Animation Library[Standard]/Unreal-Godot/UAL1_Standard.glb';
const UAL2 = 'Universal Animation Library 2[Standard]/Universal Animation Library 2[Standard]/Unreal-Godot/UAL2_Standard.glb';

const CACHE = path.resolve('scripts/.cache/courier');
const OUT = path.resolve('public/models/courier');
fs.mkdirSync(CACHE, { recursive: true });
fs.mkdirSync(OUT, { recursive: true });

const WANTED_UAL1 = [
  'Idle_Loop', 'Sprint_Loop', 'Jog_Fwd_Loop', 'Jump_Start', 'Jump_Loop', 'Jump_Land', 'Roll',
  'Hit_Chest', 'Hit_Head', 'Death01', 'Dance_Loop', 'Crouch_Idle_Loop', 'Walk_Loop',
];
const WANTED_UAL2 = ['Slide_Start', 'Slide_Loop', 'Slide_Exit', 'Hit_Knockback', 'NinjaJump_Idle_Loop'];

async function download(rel, dest) {
  if (fs.existsSync(dest) && fs.statSync(dest).size > 64) return;
  const url = `${REPO}/${rel.split('/').map(encodeURIComponent).join('/')}`;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(90000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      fs.writeFileSync(dest, Buffer.from(await res.arrayBuffer()));
      return;
    } catch (err) {
      if (attempt === 3) throw new Error(`download failed ${rel}: ${err.message}`);
    }
  }
}

function resize(src, dest, px, format = 'jpeg', quality = 88) {
  const args = ['-Z', String(px), '-s', 'format', format];
  if (format === 'jpeg') args.push('-s', 'formatOptions', String(quality));
  execFileSync('sips', [...args, src, '--out', dest], { stdio: 'ignore' });
  return fs.readFileSync(dest);
}

// ---- downloads ----
const bodyFiles = [
  'Superhero_Male_FullBody.gltf', 'Superhero_Male_FullBody.bin', 'T_Eye_Brown.png', 'T_Eye_Normal.png',
  'T_Hair_1_BaseColor.png', 'T_Hair_1_Normal.png', 'T_Superhero_Male_Dark.png',
  'T_Superhero_Male_Normal.png', 'T_Superhero_Male_Roughness.png',
  'Superhero_Female_FullBody.gltf', 'Superhero_Female_FullBody.bin',
  'T_Hair_2_BaseColor.png', 'T_Hair_2_Normal.png', 'T_Superhero_Female_Dark_BaseColor.png',
  'T_Superhero_Female_Normal.png', 'T_Superhero_Female_Roughness.png',
];
for (const f of bodyFiles) await download(`${BODY_DIR}/${f}`, path.join(CACHE, f));

const hairPacks = [
  ['Hair_Buzzed', 'hair.glb'],
  ['Hair_SimpleParted', 'hair_parted.glb'],
  ['Hair_Beard', 'hair_beard.glb'],
  ['Hair_Buns', 'hair_buns.glb'],
  ['Hair_Long', 'hair_long.glb'],
  ['Hair_BuzzedFemale', 'hair_buzzed_female.glb'],
];
for (const [stem] of hairPacks) {
  for (const ext of ['gltf', 'bin']) await download(`${HAIR_DIR}/${stem}.${ext}`, path.join(CACHE, `${stem}.${ext}`));
}
await download(UAL1, path.join(CACHE, 'ual1.glb'));
await download(UAL2, path.join(CACHE, 'ual2.glb'));
await download(`${BASE}/License_Standard.txt`, path.join(CACHE, 'License_Standard.txt'));

// The body .gltf references some textures as *_png.png; provide those aliases.
for (const base of ['T_Hair_1_Normal', 'T_Hair_2_Normal', 'T_Hair_1_BaseColor', 'T_Hair_2_BaseColor', 'T_Eye_Normal']) {
  const src = path.join(CACHE, `${base}.png`);
  const dst = path.join(CACHE, `${base}_png.png`);
  if (fs.existsSync(src) && !fs.existsSync(dst)) fs.copyFileSync(src, dst);
}

const io = new NodeIO();
const TMP = path.join(CACHE, 'tmp');
fs.mkdirSync(TMP, { recursive: true });

// ---- courier.glb & courier_female.glb (body + eyes + eyebrows, textures shrunk for mobile) ----
const buildBody = async (gltfName, outName) => {
  const doc = await io.read(path.join(CACHE, gltfName));
  for (const tex of doc.getRoot().listTextures()) {
    const name = tex.getURI() || tex.getName();
    const clean = path.basename(name).replace(/\.png$/i, '').replace(/_png$/i, '');
    const candidates = [
      path.join(CACHE, path.basename(name).replace(/\.png$/i, '') + '.png'),
      path.join(CACHE, `${clean}.png`),
      path.join(CACHE, `${tex.getName().replace(/\.png$/i, '')}.png`),
    ];
    const srcFile = candidates.find((p) => fs.existsSync(p));
    if (!srcFile) {
      console.warn('missing texture', name);
      continue;
    }
    const base = path.basename(srcFile, '.png');
    let buf;
    if (/Eye_Brown/.test(base)) {
      buf = resize(srcFile, path.join(TMP, `${base}.jpg`), 256);
    } else if (/Normal/.test(base) && /Superhero/.test(base)) {
      buf = resize(srcFile, path.join(TMP, `${base}.jpg`), 1024, 'jpeg', 92);
    } else if (/Superhero/.test(base)) {
      buf = resize(srcFile, path.join(TMP, `${base}.jpg`), 1024, 'jpeg', 90);
    } else if (/Hair_\d_BaseColor/.test(base)) {
      buf = resize(srcFile, path.join(TMP, `${base}.jpg`), 512);
    } else {
      buf = resize(srcFile, path.join(TMP, `${base}.jpg`), 256, 'jpeg', 90);
    }
    tex.setImage(new Uint8Array(buf)).setMimeType('image/jpeg').setURI('');
  }
  await io.write(path.join(OUT, outName), doc);
};
await buildBody('Superhero_Male_FullBody.gltf', 'courier.glb');
await buildBody('Superhero_Female_FullBody.gltf', 'courier_female.glb');

// ---- hair*.glb ----
for (const [stem, outName] of hairPacks) {
  const doc = await io.read(path.join(CACHE, `${stem}.gltf`));
  for (const tex of doc.getRoot().listTextures()) {
    const raw = (tex.getURI() || tex.getName()).replace(/\.png$/i, '').replace(/_png$/i, '');
    const srcFile = path.join(CACHE, `${raw}.png`);
    if (!fs.existsSync(srcFile)) continue;
    const small = /Normal/.test(raw) ? 128 : 512;
    tex.setImage(new Uint8Array(resize(srcFile, path.join(TMP, `hair_${raw}.jpg`), small))).setMimeType('image/jpeg').setURI('');
  }
  await io.write(path.join(OUT, outName), doc);
}

// ---- anims.glb (selected clips from UAL1 + UAL2, no mesh) ----
// Built as a fresh document: only rotation tracks + the pelvis translation survive. Rotations drive the pose;
// pelvis translation gives body bounce / slide height. Scale and other translations only encode mannequin bone lengths.
{
  const src1 = await io.read(path.join(CACHE, 'ual1.glb'));
  const src2 = await io.read(path.join(CACHE, 'ual2.glb'));
  const out = new Document();
  out.createBuffer();
  const scene = out.createScene('Scene');

  // Skeleton node hierarchy (names + rest transform) so GLTFLoader can bind tracks by bone name.
  const nodeMap = new Map();
  for (const n of src1.getRoot().listNodes()) {
    nodeMap.set(
      n.getName(),
      out.createNode(n.getName()).setTranslation(n.getTranslation()).setRotation(n.getRotation())
    );
  }
  for (const n of src1.getRoot().listNodes()) {
    for (const child of n.listChildren()) nodeMap.get(n.getName()).addChild(nodeMap.get(child.getName()));
  }
  for (const n of src1.getRoot().listNodes()) {
    if (!n.getParentNode()) scene.addChild(nodeMap.get(n.getName()));
  }

  const copyClips = (srcDoc, wanted) => {
    for (const a of srcDoc.getRoot().listAnimations()) {
      if (!wanted.includes(a.getName())) continue;
      const anim = out.createAnimation(a.getName());
      for (const ch of a.listChannels()) {
        const p = ch.getTargetPath();
        const nodeName = ch.getTargetNode()?.getName();
        const target = nodeMap.get(nodeName);
        if (!target) continue;
        if (!(p === 'rotation' || (p === 'translation' && nodeName === 'pelvis'))) continue;
        const s = ch.getSampler();
        const input = out.createAccessor().setType('SCALAR').setArray(s.getInput().getArray().slice());
        const output = out.createAccessor().setType(s.getOutput().getType()).setArray(s.getOutput().getArray().slice());
        const sampler = out.createAnimationSampler().setInput(input).setOutput(output).setInterpolation(s.getInterpolation());
        const channel = out.createAnimationChannel().setTargetNode(target).setTargetPath(p).setSampler(sampler);
        anim.addSampler(sampler).addChannel(channel);
      }
    }
  };
  copyClips(src1, WANTED_UAL1);
  copyClips(src2, WANTED_UAL2);
  await io.write(path.join(OUT, 'anims.glb'), out);
}

fs.writeFileSync(
  path.join(OUT, 'LICENSE.txt'),
  'Character, hair and animations: Quaternius "Universal Base Characters" and "Universal Animation Library" (Standard),\nCC0 1.0 Universal (Public Domain). https://quaternius.com\n'
);

for (const f of fs.readdirSync(OUT)) console.log(f.padEnd(14), (fs.statSync(path.join(OUT, f)).size / 1024).toFixed(0).padStart(6), 'KB');
