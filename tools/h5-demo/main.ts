/**
 * H5 / v1.1 — démonstration du générateur d'architecture : VRAIES cartes générées (aucune pose écrite à la
 * main), rendues par la vraie `DioramaScene` de l'application.
 *
 * Paramètres d'URL :
 *   seed=s1                         graine
 *   cataclysm=CRATER|VOLCANO|RIFT|NONE   cataclysme forcé (défaut : celui de la graine)
 *   view=canon                      vue canonique de l'application (défaut)
 *   view=room&room=3                gros plan sur une salle (caméra recentrée, même angle)
 *   view=camp|ruin|sanctuary|village|outpost|wild   gros plan sur la salle de ce thème
 *   view=forest                     gros plan sur la fenêtre 7×7 la plus boisée (choisie par calcul)
 *   radius=16                       rayon de caméra des gros plans
 *   architecture=0                  carte nue (comparaison)
 *   hud=0                           masque le texte
 * Résultat dans window.__h5 (lu par capture.ts).
 */
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera';
import { SceneInstrumentation } from '@babylonjs/core/Instrumentation/sceneInstrumentation';
import { DioramaScene } from '../../src/renderer/diorama-scene';
import { MapGenerator } from '../../src/core/generator/map-generator';
import { DEFAULT_SURFACE_OPTIONS, footprintBaseY, tileToWorld } from '../../src/core/terrain/surface';
import { kitSourceMeshCount, kitTriangleCount } from '../../src/core/dressing/kit';
import { legacyBudget } from '../../src/core/dressing/legacy-props';
import type { CataclysmType, GeneratedMap } from '../../src/core/types';
import type { Scene } from '@babylonjs/core/scene';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';

const q = new URLSearchParams(location.search);
const SEED = q.get('seed') ?? 's1';
const VIEW = q.get('view') ?? 'canon';
const hud = document.getElementById('hud')!;
if (q.get('hud') === '0') hud.style.display = 'none';
const log = (s: string) => { hud.textContent += '\n' + s; console.log(s); };
const done = (v: Record<string, unknown>) => { (window as unknown as { __h5: unknown }).__h5 = { done: true, ...v }; };

async function main() {
  const cataclysm = (q.get('cataclysm') ?? undefined) as CataclysmType | undefined;
  const surface = { ...DEFAULT_SURFACE_OPTIONS } /* [SPEC-RND-004] relief par défaut (organique) */;
  const map = MapGenerator.generate({ seed: SEED, cataclysm, architecture: q.get('architecture') !== '0' });
  hud.textContent = `seed ${SEED}${cataclysm ? ' ' + cataclysm : ''} : ${map.placements.length} poses, ${map.generationDurationMs.toFixed(1)} ms`;
  for (const r of map.architecture?.rooms ?? []) log(`salle ${r.id} ${r.variant} : ${r.level}${r.failures.length ? ' (' + r.failures.join(', ') + ')' : ''}`);

  const canvas = document.getElementById('renderCanvas') as HTMLCanvasElement;
  const diorama = new DioramaScene(canvas);
  diorama.loadMap(map, 'BOTW_DIORAMA', surface);
  const scene = diorama.getScene();
  const instr = new SceneInstrumentation(scene);
  const kr = diorama.getKitRenderer();

  // Gros plan : même angle que la vue canonique, cible sur la salle demandée.
  let focusRoom: number | null = null;
  let focus: { x: number; y: number } | null = null;
  if (VIEW === 'room') focusRoom = Number(q.get('room') ?? 0);
  else if (VIEW === 'forest') focus = densestForest(map);
  else if (VIEW !== 'canon') focusRoom = map.architecture?.rooms.find(r => r.theme === VIEW)?.id ?? null;
  if (focusRoom !== null) focus = { x: map.rooms[focusRoom].centerX, y: map.rooms[focusRoom].centerY };
  if (focus) {
    const cam = scene.activeCamera as ArcRotateCamera;
    const w = tileToWorld(map, focus.x + 0.5, focus.y + 0.5);
    cam.target = new Vector3(w.x, footprintBaseY(map, focus.x, focus.y, 1, 1, surface), w.z);
    const radius = Number(q.get('radius') ?? 16);
    cam.lowerRadiusLimit = Math.min(cam.lowerRadiusLimit ?? radius, radius);
    cam.radius = radius;
  }

  // Attend le kit (chargé à la première pose) ; sans pose, rien à attendre.
  for (let i = 0; i < 200 && map.placements.length > 0; i++) {
    const s = kr.getStats();
    if (s.sources > 0 && s.fallbackSources === 0) break;
    await new Promise(r => setTimeout(r, 50));
  }
  await scene.whenReadyAsync();
  for (let i = 0; i < 10; i++) await new Promise(r => requestAnimationFrame(r));
  const stats = kr.getStats();
  const res = {
    seed: SEED, cataclysm: cataclysm ?? null, view: VIEW, focusRoom,
    poses: map.placements.length,
    rooms: map.architecture?.rooms ?? [],
    sourceMeshes: map.placements.length ? kitSourceMeshCount(map.placements) : 0,
    kitTriangles: map.placements.length ? kitTriangleCount(map.placements) : 0,
    /** Budget VIS-2 réuni, semis + poses (cœur). */
    budget: legacyBudget(map),
    kitRender: stats,
    focus,
    drawCalls: instr.drawCallsCounter.current,
    activeTriangles: scene.getActiveIndices() / 3,
    activeMeshes: activeMeshList(scene),
    generationMs: map.generationDurationMs
  };
  log(JSON.stringify({ dc: res.drawCalls, tris: res.activeTriangles, kit: stats }));
  done(res);
}
/** Centre de la fenêtre 7×7 qui porte le plus d'arbres (TREE_*), hors bords. */
function densestForest(map: GeneratedMap): { x: number; y: number } {
  let best = { x: map.width >> 1, y: map.height >> 1 }, bestN = -1;
  for (let cy = 3; cy < map.height - 3; cy++) for (let cx = 3; cx < map.width - 3; cx++) {
    let n = 0;
    for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) if (map.tiles[cy + dy][cx + dx].prop?.startsWith('TREE_')) n++;
    if (n > bestN) { bestN = n; best = { x: cx, y: cy }; }
  }
  return best;
}

/** Maillages actifs à la dernière image : un draw call par sous-maillage (thin instances comprises). */
function activeMeshList(scene: Scene) {
  const out: { name: string; subMeshes: number; thinInstances: number; triangles: number; material: string | null }[] = [];
  const list = scene.getActiveMeshes();
  for (let i = 0; i < list.length; i++) {
    const m = list.data[i] as AbstractMesh;
    const thin = (m as Mesh).thinInstanceCount ?? 0;
    out.push({ name: m.name, subMeshes: m.subMeshes?.length ?? 0, thinInstances: thin, triangles: (m.getTotalIndices() / 3) * Math.max(1, thin), material: m.material?.name ?? null });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

main().catch(e => { log('ERREUR ' + (e?.stack ?? e)); done({ error: String(e?.stack ?? e) }); });
