/**
 * H0 — essai jetable : habillage à la main de la salle de l'objectif avec le kit KayKit
 * (Dungeon + Halloween), pièces en thin instances, atlas fusionné, mesures de rendu.
 *
 * Paramètres d'URL :
 *   scale=1|0.5       échelle du kit en plan (et en hauteur, uniforme)
 *   wallH=full|1.2    hauteur des pièces linéaires (1.2 = mise à l'échelle verticale non uniforme)
 *   low=1             barrières basses du kit (barrier, barrier_column) à la place des murs
 *   atlas=1|0         1 = atlas fusionné, un seul matériau ; 0 = un matériau par pack
 *   view=canon|close|back   caméra canonique, gros plan sur l'enceinte, gros plan vu de l'autre côté
 *   cull=1|0          backFaceCulling du matériau du kit
 *   seed=s0
 * Résultat exposé dans window.__h0 (lu par capture.mjs).
 */
import { Engine } from '@babylonjs/core/Engines/engine';
import { Scene } from '@babylonjs/core/scene';
import { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { Vector3, Matrix, Quaternion } from '@babylonjs/core/Maths/math.vector';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { SceneInstrumentation } from '@babylonjs/core/Instrumentation/sceneInstrumentation';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader';
import '@babylonjs/core/Meshes/thinInstanceMesh';
import '@babylonjs/loaders/glTF';

import { MapGenerator } from '../../../src/core/generator/map-generator';
import { TerrainMeshBuilder } from '../../../src/renderer/terrain-mesh';
import { MAP_CONFIG, GeneratedMap } from '../../../src/core/types';
import { HEIGHT_SCALE } from '../../../src/core/terrain/surface';

// ---------------------------------------------------------------- paramètres
const q = new URLSearchParams(location.search);
const KIT = Number(q.get('scale') ?? '0.5');
const WALL_H = q.get('wallH') === '1.2' ? 1.2 : null;
const LOW = q.get('low') === '1';
const ATLAS = q.get('atlas') !== '0';
const VIEW = q.get('view') ?? 'canon';
const CULL = q.get('cull') !== '0';
const SEED = q.get('seed') ?? 's0';
const FIX_WINDING = q.get('fix') !== '0'; // 0 = montre le piège (cuisson sans correction de l'ordre des indices)
// 1,595 = facteur mesuré sur fichier (Knight, profondeur Z du corps 1,25 → 2 tuiles ; voir mesures-fichiers.md)
const CHAR_SCALE = Number(q.get('charScale') ?? '1.595');

const TERRACE_STEPS = 7;

const DGN = '/.cache/dungeon/addons/kaykit_dungeon_remastered/Assets';
const HLW = '/.cache/halloween/addons/kaykit_halloween_bits/Assets';
const ADV = '/.cache/adventurers/addons/kaykit_character_pack_adventures/Characters/gltf';

type Pack = 'dgn' | 'hlw';
const PIECES: Record<string, { pack: Pack; file: string }> = {
  wall: { pack: 'dgn', file: 'wall.gltf.glb' },
  pillar: { pack: 'dgn', file: 'pillar.gltf.glb' },
  barrier: { pack: 'dgn', file: 'barrier.gltf.glb' },
  barrier_column: { pack: 'dgn', file: 'barrier_column.gltf.glb' },
  barrel_small: { pack: 'dgn', file: 'barrel_small.gltf.glb' },
  box_small: { pack: 'dgn', file: 'box_small.gltf.glb' },
  chest: { pack: 'dgn', file: 'chest.glb' },
  torch_lit: { pack: 'dgn', file: 'torch_lit.gltf.glb' },
  lantern_standing: { pack: 'hlw', file: 'lantern_standing.gltf' },
  gravestone: { pack: 'hlw', file: 'gravestone.gltf' },
  fence: { pack: 'hlw', file: 'fence.gltf' },
};
const pieceUrl = (id: string) => {
  const p = PIECES[id];
  return p.pack === 'dgn' ? `${DGN}/gltf/${p.file}` : `${HLW}/gltf/${p.file}`;
};

const hud = document.getElementById('hud')!;
if (q.get('hud') === '0') hud.style.display = 'none';
const log = (s: string) => { hud.textContent += '\n' + s; console.log(s); };

// ---------------------------------------------------------------- scène (copie de diorama-scene.ts)
const canvas = document.getElementById('c') as HTMLCanvasElement;
const engine = new Engine(canvas, true, { preserveDrawingBuffer: true, stencil: true, antialias: true });
const scene = new Scene(engine);
scene.clearColor = new Color4(0.05, 0.07, 0.1, 1.0);
const hemi = new HemisphericLight('hemi', new Vector3(0, 1, 0), scene);
hemi.diffuse = new Color3(1.0, 0.98, 0.95);
hemi.groundColor = new Color3(0.2, 0.22, 0.25);
hemi.intensity = 0.85;
const sun = new DirectionalLight('sun', new Vector3(-1, -2, -1), scene);
sun.diffuse = new Color3(1.0, 0.92, 0.8);
sun.intensity = 0.95;
const camera = new ArcRotateCamera('cam', -Math.PI / 2.3, Math.PI / 3.2, 46, new Vector3(0, 0.8, 0), scene);
camera.attachControl(canvas, true);
const instr = new SceneInstrumentation(scene);

// ---------------------------------------------------------------- terrain
const map: GeneratedMap = MapGenerator.generate({ seed: SEED });
const terrain = TerrainMeshBuilder.createTerrainMesh(scene, map, 'BOTW_DIORAMA', HEIGHT_SCALE, 1.0, true, TERRACE_STEPS);
const halfW = (map.width - 1) * 0.5;
const halfH = (map.height - 1) * 0.5;
const toWorld = (tx: number, ty: number) => ({ x: tx - halfW, z: -(ty - halfH) });

// Même formule que computeMeshElevation (terrain-mesh.ts, mode terrasses)
function tileY(tx: number, ty: number): number {
  const t = map.tiles[Math.max(0, Math.min(map.height - 1, ty))][Math.max(0, Math.min(map.width - 1, tx))];
  const elev = (e: number) => {
    const s = Math.floor(e * TERRACE_STEPS) / TERRACE_STEPS;
    const f = e * TERRACE_STEPS - Math.floor(e * TERRACE_STEPS);
    return (s + (f * f * (3 - 2 * f) * 0.25) / TERRACE_STEPS) * HEIGHT_SCALE;
  };
  if (t.isWater && !t.isShallowWater) return elev(MAP_CONFIG.WATER_LEVEL) * 0.95;
  return elev(t.elevation);
}
/** min / max de hauteur du terrain sur un rectangle monde (échantillonné aux sommets = centres de tuiles) */
function groundRange(x0: number, z0: number, x1: number, z1: number) {
  let lo = Infinity, hi = -Infinity;
  for (let tx = Math.floor(Math.min(x0, x1) + halfW); tx <= Math.ceil(Math.max(x0, x1) + halfW); tx++)
    for (let ty = Math.floor(-Math.max(z0, z1) + halfH); ty <= Math.ceil(-Math.min(z0, z1) + halfH); ty++) {
      const y = tileY(tx, ty); lo = Math.min(lo, y); hi = Math.max(hi, y);
    }
  return { lo, hi };
}

// ---------------------------------------------------------------- matériaux / atlas
async function loadImage(url: string): Promise<HTMLImageElement> {
  const img = new Image();
  img.src = url;
  await img.decode();
  return img;
}
const PACK_OFFSET: Record<Pack, number> = { dgn: 0, hlw: 0.5 };
async function buildMaterials(): Promise<Record<Pack, StandardMaterial>> {
  const mk = (name: string, tex: Texture) => {
    const m = new StandardMaterial(name, scene);
    m.diffuseTexture = tex;
    m.specularColor = Color3.Black();
    m.backFaceCulling = CULL;
    return m;
  };
  if (ATLAS) {
    const [d, h] = await Promise.all([loadImage(`${DGN}/texture/dungeon_texture.png`), loadImage(`${HLW}/textures/halloweenbits_texture.png`)]);
    const c = document.createElement('canvas');
    c.width = 2048; c.height = 1024;
    const g = c.getContext('2d')!;
    g.drawImage(d, 0, 0, 1024, 1024);
    g.drawImage(h, 1024, 0, 1024, 1024);
    const tex = new Texture(c.toDataURL('image/png'), scene, false, false);
    tex.wrapU = Texture.CLAMP_ADDRESSMODE; tex.wrapV = Texture.CLAMP_ADDRESSMODE;
    const m = mk('kit_atlas', tex);
    return { dgn: m, hlw: m };
  }
  return {
    dgn: mk('kit_dgn', new Texture(`${DGN}/texture/dungeon_texture.png`, scene, false, false)),
    hlw: mk('kit_hlw', new Texture(`${HLW}/textures/halloweenbits_texture.png`, scene, false, false)),
  };
}

// ---------------------------------------------------------------- chargement d'une pièce → mesh source cuit
interface Source { mesh: Mesh; size: Vector3; minY: number; tris: number; winding: number }
const sources: Record<string, Source> = {};

/** fraction des triangles dont la normale géométrique (ordre des indices) est du même côté que la normale stockée */
function windingAgreement(vd: VertexData): number {
  const p = vd.positions!, n = vd.normals!, ix = vd.indices!;
  let ok = 0, tot = 0;
  for (let i = 0; i < ix.length; i += 3) {
    const a = ix[i] * 3, b = ix[i + 1] * 3, c = ix[i + 2] * 3;
    const e1 = new Vector3(p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]);
    const e2 = new Vector3(p[c] - p[a], p[c + 1] - p[a + 1], p[c + 2] - p[a + 2]);
    const g = Vector3.Cross(e1, e2);
    if (g.lengthSquared() < 1e-12) continue;
    const nn = new Vector3(n[a] + n[b] + n[c], n[a + 1] + n[b + 1] + n[c + 1], n[a + 2] + n[b + 2] + n[c + 2]);
    tot++; if (Vector3.Dot(g, nn) > 0) ok++;
  }
  return tot ? ok / tot : NaN;
}

async function loadPiece(id: string, mats: Record<Pack, StandardMaterial>): Promise<Source> {
  const c = await LoadAssetContainerAsync(pieceUrl(id), scene);
  const parts: VertexData[] = [];
  for (const m of c.meshes) {
    if (!(m instanceof Mesh) || !m.getTotalVertices()) continue;
    const vd = VertexData.ExtractFromMesh(m, true, true);
    // Cuisson : matrice monde du glTF (inclut __root__ : rotation Y π + échelle Z −1, conversion main droite → gauche)
    // puis échelle du kit. VertexData.transform inverse l'ordre des indices si le déterminant est négatif.
    vd.transform(m.computeWorldMatrix(true).multiply(Matrix.Scaling(KIT, KIT, KIT)));
    parts.push(vd);
  }
  const vd = parts[0];
  if (parts.length > 1) vd.merge(parts.slice(1), true);
  // Piège mesuré : après transform(), l'ordre des indices reste « CCW = face avant » (convention glTF),
  // alors qu'un Mesh Babylon neuf (sideOrientation par défaut, scène main gauche) attend l'inverse.
  // On réinverse donc l'ordre des indices une fois (équivalent : mesh.sideOrientation = CounterClockWise).
  if (FIX_WINDING) {
    const ix = vd.indices!;
    for (let i = 0; i < ix.length; i += 3) { const t = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = t; }
  }
  // Recalage UV par pack dans l'atlas 2048×1024
  if (ATLAS && vd.uvs) {
    const off = PACK_OFFSET[PIECES[id].pack];
    for (let i = 0; i < vd.uvs.length; i += 2) vd.uvs[i] = vd.uvs[i] * 0.5 + off;
  }
  const mesh = new Mesh(`src_${id}`, scene);
  vd.applyToMesh(mesh, false);
  mesh.material = mats[PIECES[id].pack];
  mesh.isPickable = false;
  c.dispose();
  mesh.refreshBoundingInfo();
  const bb = mesh.getBoundingInfo().boundingBox;
  const src = { mesh, size: bb.maximum.subtract(bb.minimum), minY: bb.minimum.y, tris: vd.indices!.length / 3, winding: windingAgreement(vd) };
  mesh.isVisible = false; // rendu seulement s'il a des instances
  sources[id] = src;
  return src;
}

/** pose une instance : position du pivot au sol, rotation Y, échelles non uniformes en plus de l'échelle cuite */
function place(id: string, x: number, y: number, z: number, rotY = 0, sx = 1, sy = 1) {
  const s = sources[id];
  const m = Matrix.Compose(new Vector3(sx, sy, 1), Quaternion.RotationYawPitchRoll(rotY, 0, 0), new Vector3(x, y - s.minY * sy, z));
  s.mesh.thinInstanceAdd(m, false);
  s.mesh.isVisible = true;
}

// ---------------------------------------------------------------- habillage de la salle de l'objectif
interface Joint { piece: string; lo: number; hi: number }
const joints: Joint[] = [];

function dressObjectiveRoom() {
  const o = map.objective;
  const ocx = Math.round(o.x + o.width / 2), ocy = Math.round(o.y + o.height / 2);
  let roomId = map.tiles[ocy]?.[ocx]?.roomId;
  if (roomId === undefined) {
    let best = Infinity;
    for (const r of map.rooms) { const d = (r.centerX - ocx) ** 2 + (r.centerY - ocy) ** 2; if (d < best) { best = d; roomId = r.id; } }
  }
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const row of map.tiles) for (const t of row) if (t.roomId === roomId) {
    x0 = Math.min(x0, t.x); x1 = Math.max(x1, t.x); y0 = Math.min(y0, t.y); y1 = Math.max(y1, t.y);
  }
  const room = map.rooms.find(r => r.id === roomId)!;
  log(`objectif ${o.type} @(${o.x},${o.y}) ${o.width}x${o.height} ; salle ${roomId} « ${room?.name} » bbox x ${x0}..${x1} y ${y0}..${y1}`);

  const wallId = LOW ? 'barrier' : 'wall';
  const cornerId = LOW ? 'barrier_column' : 'pillar';
  const W = sources[wallId];
  const L = W.size.x; // longueur d'un module, échelle du kit cuite
  const hNat = W.size.y;
  const sy = WALL_H && !LOW ? WALL_H / hNat : 1;
  const cornerSy = WALL_H && !LOW ? WALL_H / sources[cornerId].size.y : 1;

  // côté de l'ouverture : celui qui fait face au spawn
  const dx = map.heroSpawn.x - (x0 + x1) / 2, dy = map.heroSpawn.y - (y0 + y1) / 2;
  const gapSide = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'E' : 'W') : (dy > 0 ? 'S' : 'N');
  const GAP = 3;

  const a = toWorld(x0, y0), b = toWorld(x1, y1); // a = coin nord-ouest, b = coin sud-est (z décroît vers le sud)
  const sides: { name: string; from: number; to: number; fixed: number; alongX: boolean }[] = [
    { name: 'N', from: a.x, to: b.x, fixed: a.z, alongX: true },
    { name: 'S', from: a.x, to: b.x, fixed: b.z, alongX: true },
    { name: 'W', from: b.z, to: a.z, fixed: a.x, alongX: false },
    { name: 'E', from: b.z, to: a.z, fixed: b.x, alongX: false },
  ];
  let stretched = 0;
  for (const s of sides) {
    let spans: [number, number][] = [[s.from, s.to]];
    if (s.name === gapSide) {
      const mid = (s.from + s.to) / 2;
      spans = [[s.from, mid - GAP / 2], [mid + GAP / 2, s.to]];
    }
    for (const [p, e] of spans) {
      const len = e - p;
      if (len <= 0.01) continue;
      const centers: number[] = [];
      let sx = 1;
      if (len < L) { centers.push((p + e) / 2); sx = len / L; stretched++; }
      else {
        const n = Math.ceil(len / L - 1e-6);
        for (let i = 0; i < n - 1; i++) centers.push(p + L / 2 + i * L);
        centers.push(e - L / 2); // dernier module aligné sur le bord (recouvrement)
      }
      for (const c of centers) {
        const x = s.alongX ? c : s.fixed, z = s.alongX ? s.fixed : c;
        const half = (L * sx) / 2, th = W.size.z / 2;
        const g = s.alongX ? groundRange(x - half, z - th, x + half, z + th) : groundRange(x - th, z - half, x + th, z + half);
        joints.push({ piece: wallId, lo: g.lo, hi: g.hi });
        place(wallId, x, g.lo, z, s.alongX ? 0 : Math.PI / 2, sx, sy);
      }
    }
  }
  for (const [cx, cz] of [[a.x, a.z], [b.x, a.z], [a.x, b.z], [b.x, b.z]]) {
    const g = groundRange(cx - 0.5, cz - 0.5, cx + 0.5, cz + 0.5);
    place(cornerId, cx, g.lo, cz, 0, 1, cornerSy);
  }

  // props près du mur nord, à l'échelle du kit
  const propIds = ['barrel_small', 'box_small', 'chest', 'torch_lit', 'lantern_standing', 'gravestone'];
  propIds.forEach((id, i) => {
    const px = a.x + 2 + i * ((b.x - a.x - 4) / (propIds.length - 1));
    const pz = a.z - 2;
    place(id, px, groundRange(px, pz, px, pz).lo, pz, i * 0.4);
  });

  const center = toWorld((x0 + x1) / 2, (y0 + y1) / 2);
  return { roomId, bbox: { x0, x1, y0, y1 }, gapSide, wallId, moduleLength: L, wallHeight: hNat * sy, wallThickness: W.size.z, stretched, center, southZ: b.z, a, b };
}

// ---------------------------------------------------------------- personnage
async function loadCharacter(southZ: number, xs: number, gapSide: string, cx: number, wallT: number) {
  const c = await LoadAssetContainerAsync(`${ADV}/Knight.glb`, scene);
  c.addAllToScene();
  for (const g of c.animationGroups) g.stop();
  const idle = c.animationGroups.find(g => /idle/i.test(g.name));
  idle?.start(true);
  const root = c.meshes[0];
  // le fichier porte toutes les armes et boucliers ; on garde une épée et un bouclier
  const PROPS = /^(1H_Sword_Offhand|Badge_Shield|Rectangle_Shield|Spike_Shield|2H_Sword)/;
  for (const m of c.meshes) if (PROPS.test(m.name)) m.setEnabled(false);
  // boîte en pose de repos (avant animation) pour l'échelle
  let mn = new Vector3(Infinity, Infinity, Infinity), mx = new Vector3(-Infinity, -Infinity, -Infinity);
  for (const m of c.meshes) {
    if (!m.getTotalVertices() || !m.isEnabled()) continue;
    m.computeWorldMatrix(true); m.refreshBoundingInfo({ applySkeleton: false });
    const bb = m.getBoundingInfo().boundingBox;
    mn = Vector3.Minimize(mn, bb.minimumWorld); mx = Vector3.Maximize(mx, bb.maximumWorld);
  }
  const size = mx.subtract(mn);
  const k = Number.isFinite(CHAR_SCALE) ? CHAR_SCALE : 2 / Math.max(size.z, 1e-3); // profondeur (hors T-pose) → 2 tuiles
  root.scaling.scaleInPlace(k);
  // 1 tuile derrière la face intérieure du mur sud, empreinte 2×2 ; décalé de l'ouverture si elle est au sud
  const z = southZ + wallT / 2 + 1 + 1;
  const x = gapSide === 'S' ? cx - xs : cx;
  const g = groundRange(x - 1, z - 1, x + 1, z + 1);
  root.position.set(x, g.lo - mn.y * k, z);
  root.rotationQuaternion = null; root.rotation.y = 0;
  let tris = 0; for (const m of c.meshes) if (m.isEnabled()) tris += (m.getTotalIndices?.() ?? 0) / 3;
  return { restSize: { x: size.x, y: size.y, z: size.z }, scale: k, height: size.y * k, tris, animation: idle?.name ?? null, meshes: c.meshes.filter(m => m.getTotalVertices() && m.isEnabled()).length, names: c.meshes.filter(m => m.getTotalVertices() && m.isEnabled()).map(m => m.name) };
}

// ---------------------------------------------------------------- main
async function main() {
  const mats = await buildMaterials();
  await Promise.all(Object.keys(PIECES).map(id => loadPiece(id, mats)));
  const box = CreateBox('ref', { size: 1 }, scene);
  const refWinding = windingAgreement(VertexData.ExtractFromMesh(box));
  box.dispose();

  const dress = dressObjectiveRoom();
  for (const s of Object.values(sources)) if (s.mesh.thinInstanceCount) { s.mesh.thinInstanceBufferUpdated('matrix'); s.mesh.thinInstanceRefreshBoundingInfo(false); }
  const charInfo = await loadCharacter(dress.southZ, Math.min(4, (dress.b.x - dress.a.x) / 4), dress.gapSide, dress.center.x, dress.wallThickness);

  const cy = groundRange(dress.center.x, dress.center.z, dress.center.x, dress.center.z).lo;
  if (VIEW === 'close' || VIEW === 'back') {
    camera.target = new Vector3(dress.center.x, cy, dress.center.z);
    camera.radius = 22;
    if (VIEW === 'back') camera.alpha += Math.PI;
  }

  await scene.whenReadyAsync();
  for (let i = 0; i < 20; i++) { scene.render(); await new Promise(r => requestAnimationFrame(r)); }
  scene.render();
  const drawCalls = instr.drawCallsCounter.current;
  const activeTris = scene.getActiveIndices() / 3;
  const kitSources = Object.values(sources).filter(s => s.mesh.isVisible);
  const kitInstances = kitSources.reduce((n, s) => n + s.mesh.thinInstanceCount, 0);
  const kitTris = kitSources.reduce((n, s) => n + s.tris * s.mesh.thinInstanceCount, 0);
  const res = {
    params: { fix: FIX_WINDING, scale: KIT, wallH: WALL_H ?? 'full', low: LOW, atlas: ATLAS, view: VIEW, cull: CULL, seed: SEED },
    drawCalls, activeTris, activeMeshes: scene.getActiveMeshes().length,
    kitSourceMeshes: kitSources.length, kitInstances, kitTris,
    terrainTris: terrain.getTotalIndices() / 3,
    materials: new Set(kitSources.map(s => s.mesh.material!.name)).size,
    dress, character: charInfo,
    winding: { referenceBox: refWinding, pieces: Object.fromEntries(Object.entries(sources).map(([k, s]) => [k, +s.winding.toFixed(3)])) },
    pieces: Object.fromEntries(Object.entries(sources).map(([k, s]) => [k, { size: [s.size.x, s.size.y, s.size.z].map(v => +v.toFixed(3)), tris: s.tris, inst: s.mesh.thinInstanceCount }])),
    joints: { count: joints.length, maxStep: Math.max(...joints.map(j => j.hi - j.lo)), meanStep: joints.reduce((s, j) => s + j.hi - j.lo, 0) / joints.length },
  };
  log(JSON.stringify({ drawCalls, activeTris, kitSources: kitSources.length, kitInstances }));
  (window as any).__h0 = { done: true, ...res };
  engine.runRenderLoop(() => scene.render());
}
main().catch(e => { log('ERREUR ' + (e?.stack ?? e)); (window as any).__h0 = { done: true, error: String(e?.stack ?? e) }; });
