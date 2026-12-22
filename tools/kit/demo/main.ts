/**
 * H4 — page de démonstration du kit (hors application) : vraie carte en mode terrasses,
 * habillage écrit à la main (~300 poses), rendu par `KitRenderer` (thin instances, atlas unique).
 *
 * Paramètres d'URL :
 *   seed=s10                 graine de la carte
 *   view=canon|enclosure|village|gen|camp|ruin|sanctuary|crossing|terrace   caméra canonique ou gros plans
 *   radius=17                rayon de la caméra des gros plans
 *   kit=1|0                  0 = repli procédural (kit absent)
 *   char=0|1|merged          personnage KayKit (Knight) à 2,5 de haut ; merged = sous-maillages skinnés fusionnés
 *   hud=0                    masque le texte
 *   scene=v1                 V1 : carte aplanie, scènes écrites à la main (v1-scenes.ts) ; view=canon|enclosures|stone|
 *                            palisade|fence|camp|village ; un héros de 2,5 dans chaque scène
 *   props=old                V1 : props de pack ramenés à leur ancienne échelle (×1 ; pierre tombale ×1, coffre ×0,65)
 * Résultat dans window.__h4 (lu par capture.mjs).
 */
import { Engine } from '@babylonjs/core/Engines/engine';
import { Scene } from '@babylonjs/core/scene';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { SceneInstrumentation } from '@babylonjs/core/Instrumentation/sceneInstrumentation';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader';
import '@babylonjs/loaders/glTF';

import { MapGenerator } from '../../../src/core/generator/map-generator';
import { DEFAULT_SURFACE_OPTIONS, footprintBaseY, tileToWorld } from '../../../src/core/terrain/surface';
import { TerrainMeshBuilder } from '../../../src/renderer/terrain-mesh';
import { createDioramaCamera } from '../../../src/renderer/camera';
import { KitRenderer } from '../../../src/renderer/kit/kit-renderer';
import { fetchKit } from '../../../src/renderer/kit/kit-data';
import { buildDemoDressing } from './dressing';
import { buildV1Scene, flattenMap } from './v1-scenes';
import { Matrix } from '@babylonjs/core/Maths/math.vector';
import type { KitSourceMetadata } from '../../../src/renderer/kit/kit-renderer';

declare const __ASSET_CACHE__: string;

const q = new URLSearchParams(location.search);
const SEED = q.get('seed') ?? 's10';
const VIEW = q.get('view') ?? 'canon';
const USE_KIT = q.get('kit') !== '0';
const CHAR = q.get('char') ?? '0';
const V1 = q.get('scene') === 'v1';
const OLD_PROPS = q.get('props') === 'old';
/** Facteur qui ramène chaque prop de pack de son échelle V1 à son échelle d'avant V1. */
const OLD_PROP_FACTOR: Record<string, number> = {
  'dgn.barrel.small': 1 / 0.65, 'dgn.box.small': 1 / 0.65, 'hlw.bench': 1 / 0.65, 'hlw.lantern.standing': 1 / 0.65,
  'dgn.torch.lit': 1 / 0.65, 'hlw.shrine': 1 / 0.65, 'hlw.gravestone': 1 / 0.46, 'dgn.chest': 1
};
const hud = document.getElementById('hud')!;
if (q.get('hud') === '0') hud.style.display = 'none';
const log = (s: string) => { hud.textContent += '\n' + s; console.log(s); };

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
const camera = createDioramaCamera(scene);
const instr = new SceneInstrumentation(scene);
instr.captureFrameTime = false;

const surface = { ...DEFAULT_SURFACE_OPTIONS } /* [SPEC-RND-004] relief par défaut (organique) */;
const map = MapGenerator.generate({ seed: SEED });
if (V1) flattenMap(map);
TerrainMeshBuilder.createTerrainMesh(scene, map, 'BOTW_DIORAMA', surface);
const v1 = V1 ? buildV1Scene(map) : null;
const dressing = v1 ? { placements: v1.placements, focus: v1.focus as Record<string, { x: number; y: number } | null> } : buildDemoDressing(map);

/** V1 — héros KayKit à 2,5 de haut, un par position (coin nord-ouest de l'empreinte 2×2). */
async function loadHeroes(at: { x: number; y: number }[]) {
  const base = `/@fs${__ASSET_CACHE__}/adventurers/addons/kaykit_character_pack_adventures/Characters/gltf`;
  const c = await LoadAssetContainerAsync(`${base}/Knight.glb`, scene);
  const EXTRA = /(1H_Sword_Offhand|Badge_Shield|Rectangle_Shield|Spike_Shield|2H_Sword)/;
  let k = 0, minY = 0;
  for (let i = 0; i < at.length; i++) {
    const inst = c.instantiateModelsToScene(n => `${n}_${i}`, false);
    const root = inst.rootNodes[0] as AbstractMesh;
    const meshes = root.getChildMeshes(false);
    for (const m of meshes) if (EXTRA.test(m.name)) m.setEnabled(false);
    const idle = inst.animationGroups.find(g => /idle/i.test(g.name));
    for (const g of inst.animationGroups) g.stop();
    idle?.start(true);
    if (i === 0) {
      let mn = Infinity, mx = -Infinity;
      for (const m of meshes) {
        if (!m.isEnabled() || m.getTotalVertices() === 0) continue;
        m.computeWorldMatrix(true);
        m.refreshBoundingInfo({ applySkeleton: false });
        const bb = m.getBoundingInfo().boundingBox;
        mn = Math.min(mn, bb.minimumWorld.y); mx = Math.max(mx, bb.maximumWorld.y);
      }
      k = 2.5 / (mx - mn); minY = mn;
    }
    root.scaling.scaleInPlace(k);
    const w = tileToWorld(map, at[i].x + 1, at[i].y + 1);
    root.position.set(w.x, footprintBaseY(map, at[i].x, at[i].y, 2, 2, surface) - minY * k, w.z);
  }
  return { count: at.length, height: 2.5, scale: k };
}

async function settle(frames = 10) {
  await scene.whenReadyAsync();
  for (let i = 0; i < frames; i++) { scene.render(); await new Promise(r => requestAnimationFrame(r)); }
  scene.render();
  return { drawCalls: instr.drawCallsCounter.current, activeTris: scene.getActiveIndices() / 3, activeMeshes: scene.getActiveMeshes().length };
}

/** Personnage KayKit à 2,5 de haut (pas étiré à l'empreinte 2×2), posé dans l'enceinte. */
async function loadCharacter(merge: boolean, at: { x: number; y: number } | null) {
  const base = `/@fs${__ASSET_CACHE__}/adventurers/addons/kaykit_character_pack_adventures/Characters/gltf`;
  const c = await LoadAssetContainerAsync(`${base}/Knight.glb`, scene);
  c.addAllToScene();
  for (const g of c.animationGroups) g.stop();
  const idle = c.animationGroups.find(g => /idle/i.test(g.name));
  idle?.start(true);
  const root = c.meshes[0];
  const EXTRA = /^(1H_Sword_Offhand|Badge_Shield|Rectangle_Shield|Spike_Shield|2H_Sword)/;
  for (const m of c.meshes) if (EXTRA.test(m.name)) m.setEnabled(false);
  const visible = () => c.meshes.filter(m => m.getTotalVertices() > 0 && m.isEnabled());
  let mn = new Vector3(Infinity, Infinity, Infinity), mx = new Vector3(-Infinity, -Infinity, -Infinity);
  for (const m of visible()) {
    m.computeWorldMatrix(true);
    m.refreshBoundingInfo({ applySkeleton: false });
    const bb = m.getBoundingInfo().boundingBox;
    mn = Vector3.Minimize(mn, bb.minimumWorld); mx = Vector3.Maximize(mx, bb.maximumWorld);
  }
  const k = 2.5 / (mx.y - mn.y);
  root.scaling.scaleInPlace(k);
  const f = at ?? dressing.focus.enclosure ?? { x: map.width / 2, y: map.height / 2 };
  const tx = Math.round(f.x) - 1, ty = Math.round(f.y) + 1;
  const w = tileToWorld(map, tx + 0.5, ty + 0.5);
  root.position.set(w.x, footprintBaseY(map, tx, ty, 2, 2, surface) - mn.y * k, w.z);
  const before = visible().map(m => ({ name: m.name, skinned: !!(m as Mesh).skeleton, material: m.material?.name ?? null, parent: m.parent?.name ?? null }));
  let merge_: Record<string, unknown> | null = null;
  if (merge) merge_ = mergeSkinned(visible());
  const after = visible().map(m => ({ name: m.name, skinned: !!(m as Mesh).skeleton, material: m.material?.name ?? null }));
  return { height: 2.5, scale: k, before, after, merge: merge_, materials: [...new Set(before.map(b => b.material))] };
}

/**
 * Tentative K8 : fusionner les sous-maillages skinnés (même squelette, même parent, même matériau)
 * en un seul, dans leur repère local, en gardant squelette et animation. Les pièces rigides
 * accrochées aux os (casque, armes) restent séparées.
 */
function mergeSkinned(meshes: AbstractMesh[]) {
  const skinned = meshes.filter((m): m is Mesh => m instanceof Mesh && !!m.skeleton);
  if (skinned.length < 2) return { merged: false, reason: `${skinned.length} sous-maillage skinné` };
  const sk = skinned[0].skeleton!, parent = skinned[0].parent, mat = skinned[0].material;
  const bad = skinned.filter(m => m.skeleton !== sk || m.parent !== parent || m.material !== mat || !m.position.equals(Vector3.Zero()));
  if (bad.length) return { merged: false, reason: `squelette, parent, matériau ou position différents : ${bad.map(b => b.name).join(', ')}` };
  const vds = skinned.map(m => VertexData.ExtractFromMesh(m, true, true));
  const vd = vds[0];
  vd.merge(vds.slice(1), true);
  const out = new Mesh('Knight_merged', scene);
  vd.applyToMesh(out, false);
  out.parent = parent;
  out.material = mat;
  out.skeleton = sk;
  out.numBoneInfluencers = Math.max(...skinned.map(m => m.numBoneInfluencers));
  out.rotationQuaternion = skinned[0].rotationQuaternion?.clone() ?? null;
  out.scaling.copyFrom(skinned[0].scaling);
  for (const m of skinned) m.dispose(false, false);
  out.refreshBoundingInfo({ applySkeleton: true });
  return { merged: true, from: skinned.map(m => m.name), vertices: out.getTotalVertices(), tris: out.getTotalIndices() / 3 };
}

async function main() {
  const kitData = USE_KIT ? await fetchKit('/kit/') : null;
  const kr = new KitRenderer(scene);
  kr.setSurfaceOptions(surface);
  kr.setKit(kitData);
  kr.renderPlacements(map, dressing.placements);
  if (OLD_PROPS) {
    // échelle d'avant V1, autour de la base de chaque instance (pivot au centre de l'empreinte, base à y = 0)
    for (const src of kr.getSourceMeshes()) {
      const meta = src.metadata as KitSourceMetadata;
      const mats = src.thinInstanceGetWorldMatrices();
      if (!meta.instances.some(inst => (OLD_PROP_FACTOR[inst.pieceId] ?? 1) !== 1)) continue;
      // buffer réécrit en entier : celui du rendu est statique (thinInstanceSetMatrixAt n'y serait pas relu)
      const buf = new Float32Array(16 * mats.length);
      meta.instances.forEach((inst, i) => {
        const f = OLD_PROP_FACTOR[inst.pieceId] ?? 1;
        Matrix.Scaling(f, f, f).multiply(mats[i]).copyToArray(buf, 16 * i);
      });
      src.thinInstanceSetBuffer('matrix', buf, 16, true);
      src.thinInstanceRefreshBoundingInfo(false);
    }
  }
  const stats = { ...kr.getStats() };
  log(`seed ${SEED} : ${dressing.placements.length} poses, ${new Set(dressing.placements.map(p => p.pieceId)).size} ids, ${stats.sources} sources, ${stats.instances} instances, repli ${stats.fallbackSources}`);

  const FOCUS: Record<string, string> = V1 ? { enclosures: 'enclosures', stone: 'stone', palisade: 'palisade', fence: 'fence', camp: 'camp', village: 'village' } : { enclosure: 'enclosure', village: 'enclosure', gen: 'camp', camp: 'camp', ruin: 'ruin', crossing: 'crossing', sanctuary: 'sanctuary', terrace: 'terrace', corner: 'corner' };
  const focus = FOCUS[VIEW] ? dressing.focus[FOCUS[VIEW]] : null;
  if (focus) {
    const w = tileToWorld(map, focus.x, focus.y);
    camera.target = new Vector3(w.x, footprintBaseY(map, Math.round(focus.x), Math.round(focus.y), 1, 1, surface), w.z);
    const radius = Number(q.get('radius') ?? (VIEW === 'terrace' ? 12 : 17));
    camera.lowerRadiusLimit = Math.min(camera.lowerRadiusLimit ?? radius, radius); // gros plans de mesure seulement
    camera.radius = radius;
  }

  const sceneOnly = await settle();
  let character = null, withChar = null;
  if (v1) {
    character = await loadHeroes(v1.heroes);
    withChar = await settle();
  } else if (CHAR !== '0') {
    character = await loadCharacter(CHAR === 'merged', focus);
    withChar = await settle();
  }
  const res = {
    seed: SEED, view: VIEW, kit: USE_KIT, char: CHAR, scene: V1 ? 'v1' : 'h4', props: OLD_PROPS ? 'old' : 'v1',
    poses: dressing.placements.length,
    pieceIds: new Set(dressing.placements.map(p => p.pieceId)).size,
    kitSources: stats.sources, kitInstances: stats.instances, kitFallbackSources: stats.fallbackSources, kitTriangles: stats.triangles,
    sceneWithoutCharacter: sceneOnly,
    withCharacter: withChar,
    characterDrawCalls: withChar ? withChar.drawCalls - sceneOnly.drawCalls : null,
    character,
    focus: dressing.focus,
  };
  log(JSON.stringify({ dc: sceneOnly.drawCalls, tris: sceneOnly.activeTris, charDc: res.characterDrawCalls }));
  (window as unknown as { __h4: unknown }).__h4 = { done: true, ...res };
  engine.runRenderLoop(() => scene.render());
}
main().catch(e => { log('ERREUR ' + (e?.stack ?? e)); (window as unknown as { __h4: unknown }).__h4 = { done: true, error: String(e?.stack ?? e) }; });
