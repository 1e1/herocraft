/**
 * H5 — démonstration du générateur d'architecture : VRAIES cartes générées (aucune pose écrite à la main),
 * rendues par la vraie `DioramaScene` de l'application.
 *
 * Paramètres d'URL :
 *   seed=s1                         graine
 *   cataclysm=CRATER|VOLCANO|RIFT|NONE   cataclysme forcé (défaut : celui de la graine)
 *   view=canon                      vue canonique de l'application (défaut)
 *   view=room&room=3                gros plan sur une salle (caméra recentrée, même angle)
 *   view=camp|ruin|sanctuary|village|outpost|wild   gros plan sur la salle de ce thème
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
import type { CataclysmType } from '../../src/core/types';

const q = new URLSearchParams(location.search);
const SEED = q.get('seed') ?? 's1';
const VIEW = q.get('view') ?? 'canon';
const hud = document.getElementById('hud')!;
if (q.get('hud') === '0') hud.style.display = 'none';
const log = (s: string) => { hud.textContent += '\n' + s; console.log(s); };
const done = (v: Record<string, unknown>) => { (window as unknown as { __h5: unknown }).__h5 = { done: true, ...v }; };

async function main() {
  const cataclysm = (q.get('cataclysm') ?? undefined) as CataclysmType | undefined;
  const surface = { ...DEFAULT_SURFACE_OPTIONS, terraceMode: true };
  const map = MapGenerator.generate({ seed: SEED, cataclysm, architecture: q.get('architecture') !== '0' });
  hud.textContent = `seed ${SEED}${cataclysm ? ' ' + cataclysm : ''} : ${map.placements.length} poses, ${map.generationDurationMs.toFixed(1)} ms`;
  for (const r of map.architecture?.rooms ?? []) log(`salle ${r.id} ${r.theme} : ${r.level}${r.failures.length ? ' (' + r.failures.join(', ') + ')' : ''}`);

  const canvas = document.getElementById('renderCanvas') as HTMLCanvasElement;
  const diorama = new DioramaScene(canvas);
  diorama.loadMap(map, 'BOTW_DIORAMA', surface);
  const scene = diorama.getScene();
  const instr = new SceneInstrumentation(scene);
  const kr = diorama.getKitRenderer();

  // Gros plan : même angle que la vue canonique, cible sur la salle demandée.
  let focusRoom: number | null = null;
  if (VIEW === 'room') focusRoom = Number(q.get('room') ?? 0);
  else if (VIEW !== 'canon') focusRoom = map.architecture?.rooms.find(r => r.theme === VIEW)?.id ?? null;
  if (focusRoom !== null) {
    const room = map.rooms[focusRoom];
    const cam = scene.activeCamera as ArcRotateCamera;
    const w = tileToWorld(map, room.centerX + 0.5, room.centerY + 0.5);
    cam.target = new Vector3(w.x, footprintBaseY(map, room.centerX, room.centerY, 1, 1, surface), w.z);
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
    kitRender: stats,
    drawCalls: instr.drawCallsCounter.current,
    activeTriangles: scene.getActiveIndices() / 3,
    generationMs: map.generationDurationMs
  };
  log(JSON.stringify({ dc: res.drawCalls, tris: res.activeTriangles, kit: stats }));
  done(res);
}
main().catch(e => { log('ERREUR ' + (e?.stack ?? e)); done({ error: String(e?.stack ?? e) }); });
