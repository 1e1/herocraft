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

declare const __ASSET_CACHE__: string;

const q = new URLSearchParams(location.search);
const SEED = q.get('seed') ?? 's10';
const VIEW = q.get('view') ?? 'canon';
const USE_KIT = q.get('kit') !== '0';
const CHAR = q.get('char') ?? '0';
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

const surface = { ...DEFAULT_SURFACE_OPTIONS, terraceMode: true };
const map = MapGenerator.generate({ seed: SEED });
TerrainMeshBuilder.createTerrainMesh(scene, map, 'BOTW_DIORAMA', surface);
const dressing = buildDemoDressing(map);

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
  const stats = { ...kr.getStats() };
  log(`seed ${SEED} : ${dressing.placements.length} poses, ${new Set(dressing.placements.map(p => p.pieceId)).size} ids, ${stats.sources} sources, ${stats.instances} instances, repli ${stats.fallbackSources}`);

  const FOCUS: Record<string, keyof typeof dressing.focus> = { enclosure: 'enclosure', village: 'enclosure', gen: 'camp', camp: 'camp', ruin: 'ruin', crossing: 'crossing', sanctuary: 'sanctuary', terrace: 'terrace', corner: 'corner' };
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
  if (CHAR !== '0') {
    character = await loadCharacter(CHAR === 'merged', focus);
    withChar = await settle();
  }
  const res = {
    seed: SEED, view: VIEW, kit: USE_KIT, char: CHAR,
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
