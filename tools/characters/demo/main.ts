/**
 * P2 — page de démonstration du rendu : la vraie `DioramaScene` (terrain, props, kit, héros).
 *
 * Paramètres d'URL :
 *   seed=s10           graine
 *   terrace=1|0        mode terrasses / organique
 *   view=canon|crater|hero|at   vue canonique, gros plan du cratère, gros plan du héros, ou point (x, y)
 *   x=, y=, r=         pour view=at : tuile visée et rayon de caméra
 *   char=1|0           1 : attend le personnage ; 0 : pion procédural (le personnage est retiré)
 *   frame=<n>          fige l'animation de repos à l'image n (sinon elle joue)
 *   hidehero=1         masque le héros (mesure des draw calls sans lui)
 * Résultat dans window.__p2 (lu par capture.mjs).
 */
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera';
import { SceneInstrumentation } from '@babylonjs/core/Instrumentation/sceneInstrumentation';
import { MapGenerator } from '../../../src/core/generator/map-generator';
import { DEFAULT_TERRACE_STEPS, footprintBaseY, tileToWorld } from '../../../src/core/terrain/surface';
import { DioramaScene } from '../../../src/renderer/diorama-scene';

const q = new URLSearchParams(location.search);
const SEED = q.get('seed') ?? 's10';
const TERRACE = q.get('terrace') === '1'; // [SPEC-RND-004] organique par défaut
const VIEW = q.get('view') ?? 'canon';
const CHAR = q.get('char') !== '0';
const FRAME = q.get('frame');
const hud = document.getElementById('hud')!;
if (q.get('hud') === '0') hud.style.display = 'none';
const log = (s: string) => { hud.textContent += '\n' + s; console.log(s); };
const W = window as unknown as { __p2: unknown };

async function main() {
  const canvas = document.getElementById('renderCanvas') as HTMLCanvasElement;
  const ds = new DioramaScene(canvas);
  const scene = ds.getScene();
  const surface = { terraceMode: TERRACE, terraceSteps: DEFAULT_TERRACE_STEPS };
  const map = MapGenerator.generate({ seed: SEED });
  ds.loadMap(map, 'BOTW_DIORAMA', surface);
  const props = ds.getPropsRenderer() as unknown as {
    getHeroCharacter?: () => { root: { setEnabled(b: boolean): void }; idle: { goToFrame(f: number): void; pause(): void; from: number; to: number } | null; report: unknown } | null;
    setHeroCharacter?: (c: null) => void;
    getHeroPawn(): { setEnabled(b: boolean): void; isEnabled(): boolean } | null;
  };
  const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
  let character = null;
  if (props.getHeroCharacter) {
    for (let i = 0; i < 150 && !props.getHeroCharacter(); i++) await sleep(100);
    character = props.getHeroCharacter();
    if (!CHAR && character) { props.setHeroCharacter!(null); character = null; }
  }
  if (character?.idle && FRAME !== null) { character.idle.goToFrame(Number(FRAME)); character.idle.pause(); }

  const cam = scene.activeCamera as ArcRotateCamera;
  const hero = map.heroSpawn;
  const focus = VIEW === 'crater' ? { x: map.cataclysm.centerX, y: map.cataclysm.centerY, r: 22 }
    : VIEW === 'hero' ? { x: hero.x + 0.5, y: hero.y + 0.5, r: Number(q.get('r') ?? 7) }
    : VIEW === 'at' ? { x: Number(q.get('x')), y: Number(q.get('y')), r: Number(q.get('r') ?? 16) }
    : null;
  if (focus) {
    const w = tileToWorld(map, focus.x, focus.y);
    const by = footprintBaseY(map, Math.round(focus.x), Math.round(focus.y), 1, 1, surface);
    cam.target = new Vector3(w.x, by + (VIEW === 'hero' ? 1.2 : 0), w.z);
    cam.lowerRadiusLimit = 2;
    cam.radius = focus.r;
  }

  const instr = new SceneInstrumentation(scene);
  const measure = async () => {
    for (let i = 0; i < 20; i++) await new Promise(r => requestAnimationFrame(r));
    return { drawCalls: instr.drawCallsCounter.current, activeMeshes: scene.getActiveMeshes().length, activeTris: scene.getActiveIndices() / 3 };
  };
  await scene.whenReadyAsync();
  await sleep(1500); // kit chargé, matériaux compilés
  const withHero = await measure();
  const pawn = props.getHeroPawn();
  pawn?.setEnabled(false);
  const withoutHero = await measure();
  if (q.get('hidehero') !== '1') pawn?.setEnabled(true);
  await measure();
  const res = {
    done: true, seed: SEED, terrace: TERRACE, view: VIEW,
    hero: character ? 'knight' : 'procedural',
    cataclysm: map.cataclysm,
    withHero, withoutHero, heroDrawCalls: withHero.drawCalls - withoutHero.drawCalls,
    character: character?.report ?? null,
    frame: FRAME,
  };
  log(JSON.stringify({ hero: res.hero, dc: withHero.drawCalls, dcNoHero: withoutHero.drawCalls }));
  W.__p2 = res;
}
main().catch(e => { log('ERREUR ' + (e?.stack ?? e)); W.__p2 = { done: true, error: String(e?.stack ?? e) }; });
