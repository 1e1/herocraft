#!/usr/bin/env node
// P2 — produit public/characters/knight.glb à partir du Knight.glb de KayKit Adventurers (CC0).
// Allègement sans dépendance : ne garde que les animations du jeu (repos « Idle », petite course
// « Running_B », course « Running_A » ; [SPEC-MOV-001]), retire les maillages
// des armes et boucliers non portés, puis ne recopie que les accessors / bufferViews encore référencés.
// Le fichier source est lu comme une donnée (JSON + binaire) ; rien n'en est exécuté.
// Usage (racine du dépôt) : node tools/characters/build-knight.mjs [<Knight.glb>] [<sortie.glb>] [--animations Idle,Walking_A,…]
// --animations : autre liste d'animations (défaut : celles du jeu, `GAME_ANIMATIONS`).
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const argv = process.argv.slice(2);
const animFlag = argv.indexOf('--animations');
const animList = animFlag >= 0 ? argv.splice(animFlag, 2)[1] : undefined;
if (animFlag >= 0 && !animList) throw new Error('--animations attend une liste');
const src = resolve(argv[0] ?? resolve(repo, 'tools/spikes/h0/.cache/adventurers/addons/kaykit_character_pack_adventures/Characters/gltf/Knight.glb'));
const dst = resolve(argv[1] ?? resolve(repo, 'public/characters/knight.glb'));
/** Animations du jeu : repos et allures de `src/core/movement/gait.ts` (`HERO_ANIMATIONS`), sans la marche. */
const GAME_ANIMATIONS = ['Idle', 'Running_B', 'Running_A'];
const KEEP_ANIMATIONS = new Set(animList ? animList.split(',') : GAME_ANIMATIONS);
/** Accessoires non portés par le chevalier par défaut (le H4 les masquait déjà). */
const DROP_NODE_MESHES = /^(1H_Sword_Offhand|Badge_Shield|Rectangle_Shield|Spike_Shield|2H_Sword)$/;

const glb = readFileSync(src);
if (glb.readUInt32LE(0) !== 0x46546c67 || glb.readUInt32LE(4) !== 2) throw new Error('pas un GLB v2');
const jsonLen = glb.readUInt32LE(12);
if (glb.readUInt32LE(16) !== 0x4e4f534a) throw new Error('premier bloc non JSON');
const j = JSON.parse(glb.subarray(20, 20 + jsonLen).toString('utf8'));
const binStart = 20 + jsonLen;
const binLen = glb.readUInt32LE(binStart);
if (glb.readUInt32LE(binStart + 4) !== 0x004e4942) throw new Error('second bloc non BIN');
const bin = glb.subarray(binStart + 8, binStart + 8 + binLen);
if (j.buffers?.length !== 1) throw new Error('un seul buffer attendu');

const before = { bytes: glb.length, animations: j.animations?.length ?? 0, meshes: j.meshes.length };

// 1. Animations et maillages retirés
j.animations = (j.animations ?? []).filter(a => KEEP_ANIMATIONS.has(a.name));
if (j.animations.length !== KEEP_ANIMATIONS.size) throw new Error('animation introuvable parmi : ' + [...KEEP_ANIMATIONS].join(', '));
for (const n of j.nodes) if (n.mesh !== undefined && DROP_NODE_MESHES.test(n.name ?? '')) delete n.mesh;

// 2. Maillages encore référencés, renumérotés
const meshMap = new Map();
const meshes = [];
for (const n of j.nodes) {
  if (n.mesh === undefined) continue;
  if (!meshMap.has(n.mesh)) { meshMap.set(n.mesh, meshes.length); meshes.push(j.meshes[n.mesh]); }
  n.mesh = meshMap.get(n.mesh);
}
j.meshes = meshes;

// 3. Accessors et bufferViews encore référencés
const accMap = new Map();
const accessors = [];
const useAcc = i => {
  if (i === undefined) return undefined;
  if (!accMap.has(i)) { accMap.set(i, accessors.length); accessors.push(j.accessors[i]); }
  return accMap.get(i);
};
for (const m of j.meshes) for (const p of m.primitives) {
  for (const k of Object.keys(p.attributes)) p.attributes[k] = useAcc(p.attributes[k]);
  if (p.indices !== undefined) p.indices = useAcc(p.indices);
  if (p.targets) throw new Error('morph targets non gérées');
}
for (const s of j.skins ?? []) if (s.inverseBindMatrices !== undefined) s.inverseBindMatrices = useAcc(s.inverseBindMatrices);
for (const a of j.animations) for (const s of a.samplers) { s.input = useAcc(s.input); s.output = useAcc(s.output); }
j.accessors = accessors;

const viewMap = new Map();
const views = [];
const chunks = [];
let offset = 0;
const useView = i => {
  if (i === undefined) return undefined;
  if (viewMap.has(i)) return viewMap.get(i);
  const v = j.bufferViews[i];
  const bytes = bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength);
  const pad = (4 - (offset % 4)) % 4;
  if (pad) { chunks.push(Buffer.alloc(pad)); offset += pad; }
  const nv = { ...v, buffer: 0, byteOffset: offset };
  chunks.push(bytes); offset += bytes.length;
  viewMap.set(i, views.length); views.push(nv);
  return viewMap.get(i);
};
for (const a of j.accessors) {
  if (a.sparse) throw new Error('accessors creux non gérés');
  a.bufferView = useView(a.bufferView);
}
for (const im of j.images ?? []) if (im.bufferView !== undefined) im.bufferView = useView(im.bufferView);
j.bufferViews = views;
const pad = (4 - (offset % 4)) % 4;
if (pad) { chunks.push(Buffer.alloc(pad)); offset += pad; }
j.buffers = [{ byteLength: offset }];
j.asset = { ...j.asset, extras: { ...(j.asset?.extras ?? {}), herocraft: 'KayKit Adventurers Knight (CC0, Kay Lousberg) — allégé par tools/characters/build-knight.mjs' } };

// 4. Écriture GLB
let jsonBuf = Buffer.from(JSON.stringify(j), 'utf8');
const jpad = (4 - (jsonBuf.length % 4)) % 4;
if (jpad) jsonBuf = Buffer.concat([jsonBuf, Buffer.alloc(jpad, 0x20)]);
const binBuf = Buffer.concat(chunks);
const total = 12 + 8 + jsonBuf.length + 8 + binBuf.length;
const head = Buffer.alloc(12);
head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(total, 8);
const jh = Buffer.alloc(8); jh.writeUInt32LE(jsonBuf.length, 0); jh.writeUInt32LE(0x4e4f534a, 4);
const bh = Buffer.alloc(8); bh.writeUInt32LE(binBuf.length, 0); bh.writeUInt32LE(0x004e4942, 4);
mkdirSync(dirname(dst), { recursive: true });
writeFileSync(dst, Buffer.concat([head, jh, jsonBuf, bh, binBuf]));
console.log(JSON.stringify({ src, dst, before, after: { bytes: total, animations: j.animations.map(a => a.name), meshes: j.meshes.length, accessors: j.accessors.length, bufferViews: j.bufferViews.length } }));
