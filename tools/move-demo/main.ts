/**
 * MAQUETTE — déplacement continu du héros selon `movement-model.ts`, animé (Idle / marche / course en fondu).
 *
 * Vraie `DioramaScene`, plateau `large`, caméra « fixe » de la maquette caméra (angle fixe, travelling, zoom moyen).
 * Clic sur le terrain = aller (chercheur local au coût « temps + virage »). Paramètres d'URL : voir LISEZMOI.md.
 * `scene=ligne|virage|montee|eau` : scène scriptée en boucle (planches). `window.__move` : API de capture.
 *
 * Le personnage est l'asset du jeu (`public/characters/knight.glb` : Idle, Running_B, Running_A), chargé ici avec
 * la même fusion (`mergeCharacter`) que `loadHeroCharacter`, pour garder l'accès aux nœuds des pieds (mesure du
 * glissement). Modèle et allures : `src/core/movement/` (mêmes modules que le jeu).
 */
import '@babylonjs/core/Culling/ray'; // effet de bord : sans lui, scene.pick ne touche rien dans un build ES6 découpé
import { Vector3, Matrix } from '@babylonjs/core/Maths/math.vector';
import { Viewport } from '@babylonjs/core/Maths/math.viewport';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';
import type { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera';
import type { AnimationGroup } from '@babylonjs/core/Animations/animationGroup';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader';
import { DioramaScene } from '../../src/renderer/diorama-scene';
import { HERO_CHARACTER_PATH, HERO_DISPLAY_HEIGHT, mergeCharacter, skinnedWorldBounds } from '../../src/renderer/hero-character';
import { MapGenerator } from '../../src/core/generator/map-generator';
import type { BoardPresetName } from '../../src/core/generator/board';
import { surfaceY } from '../../src/core/terrain/surface';
import { DEFAULT_SETTINGS, PolarCamera, CameraPose, ZoomLevel } from '../camera-demo/polar-camera';
import { heroWorld, meanGround } from '../camera-demo/scenarios';
import { DEFAULT_PARAMS, MovementParams, Pt, SimResult, Sample, TurnMode, sampleAt, simulatePath } from '../../src/core/movement/movement-model';
import { Pathfinder, SURFACE } from './time-astar';
import { GAITS, IDLE, IDLE_CYCLE, gaitPhase, gaitWeights } from '../../src/core/movement/gait';
import { SceneId, findScene, scenePath } from './scenes';

const q = new URLSearchParams(location.search);
const hud = document.getElementById('hud')!;
const help = document.getElementById('help')!;
if (q.get('hud') === '0') { hud.style.display = 'none'; help.style.display = 'none'; }
if (q.get('aide') === '0') help.style.display = 'none';
const num = (k: string, d: number) => (q.has(k) ? Number(q.get(k)) : d);

const params: MovementParams = {
  ...DEFAULT_PARAMS,
  baseSpeed: num('v', DEFAULT_PARAMS.baseSpeed),
  turnMode: (q.get('virage') as TurnMode) ?? DEFAULT_PARAMS.turnMode,
  turnRate: num('vrot', DEFAULT_PARAMS.turnRate),
  turnPenaltyPer45: num('pen', DEFAULT_PARAMS.turnPenaltyPer45),
  turnMinFactor: num('vmin', DEFAULT_PARAMS.turnMinFactor),
  accelTime: num('acc', DEFAULT_PARAMS.accelTime),
  decelTime: num('frein', DEFAULT_PARAMS.decelTime),
  ground: q.get('sol') !== '0',
  relief: q.get('relief') !== '0'
};
const ANIM = q.get('anim') ?? 'auto';
const SEED = q.get('seed') ?? 's1';
const BOARD = (q.get('board') ?? 'large') as BoardPresetName;
const ZOOM = (q.get('zoom') ?? 'moyen') as ZoomLevel;
const SCENE = q.get('scene') as SceneId | null;
const SIM_DT = 1 / 120;
/** Pied « en appui » s'il est à moins de cette hauteur au-dessus du sol (tuiles). */
const STANCE_GAP = 0.06;
const CAM_DT = 1 / 30;

interface AnimatedHero { root: Mesh; groups: Map<string, AnimationGroup>; feet: { l: TransformNode[]; r: TransformNode[] } }

/** Comme `loadHeroCharacter`, sans jeter les animations ; même mise à l'échelle et même fusion. */
async function loadAnimatedHero(scene: Scene, url: string): Promise<AnimatedHero> {
  await Promise.all([import('@babylonjs/loaders/glTF/glTFFileLoader'), import('@babylonjs/loaders/glTF/2.0')]);
  const container = await LoadAssetContainerAsync(url, scene, { pluginExtension: '.glb' });
  container.addAllToScene();
  const gltfRoot = container.meshes.find(m => m.name === '__root__') ?? container.meshes[0];
  for (const g of container.animationGroups) g.stop();
  const idle = container.animationGroups.find(g => g.name === IDLE)!;
  const root = new Mesh('hero_anim', scene);
  gltfRoot.parent = root;
  idle.start(true); idle.goToFrame(idle.from); idle.pause();
  root.computeWorldMatrix(true);
  for (const n of container.transformNodes) n.computeWorldMatrix(true);
  const { mesh } = mergeCharacter(scene, container.meshes.filter(m => m !== gltfRoot), 'hero_anim_mesh');
  let b = skinnedWorldBounds(mesh);
  const k = HERO_DISPLAY_HEIGHT / (b.max.y - b.min.y);
  gltfRoot.scaling.scaleInPlace(k); gltfRoot.position.scaleInPlace(k);
  for (const n of container.transformNodes) n.computeWorldMatrix(true);
  b = skinnedWorldBounds(mesh);
  gltfRoot.position.y -= b.min.y;
  gltfRoot.position.x -= (b.min.x + b.max.x) / 2;
  gltfRoot.position.z -= (b.min.z + b.max.z) / 2;
  mesh.alwaysSelectAsActiveMesh = true;
  mesh.isPickable = false; gltfRoot.isPickable = false; root.isPickable = false;
  idle.stop();
  const groups = new Map<string, AnimationGroup>();
  for (const g of container.animationGroups) {
    // En pause : la phase est imposée à chaque image par goToFrame (distance parcourue). Ni speedRatio = 0
    // (le moteur ramène alors l'animation à son image de départ et la mélange à celle demandée), ni goToFrame sur
    // un groupe de poids nul (le mélange des quaternions divise alors 0 par 0 : os en NaN).
    g.start(true, 1);
    g.pause();
    g.weight = g === idle ? 1 : 0;
    groups.set(g.name, g);
  }
  const node = (n: string) => container.transformNodes.find(t => t.name === n)!;
  return { root, groups, feet: { l: [node('foot.l'), node('toes.l')], r: [node('foot.r'), node('toes.r')] } };
}

async function main() {
  const map = MapGenerator.generate({ seed: SEED, board: BOARD });
  const canvas = document.getElementById('renderCanvas') as HTMLCanvasElement;
  const diorama = new DioramaScene(canvas);
  diorama.loadMap(map, 'BOTW_DIORAMA', SURFACE);
  const scene = diorama.getScene();
  const cam = scene.activeCamera as ArcRotateCamera;
  cam.lowerRadiusLimit = 1; cam.upperRadiusLimit = 2000; cam.lowerBetaLimit = 0.01; cam.upperBetaLimit = Math.PI / 2;
  const pf = new Pathfinder(map, params);
  const terrain = pf.terrain;

  // Héros du jeu : on attend son chargement (comme la maquette caméra) puis on le masque.
  const kr = diorama.getKitRenderer();
  for (let i = 0; i < 200; i++) {
    const s = kr.getStats();
    if (diorama.getPropsRenderer().getHeroCharacter() && (map.placements.length === 0 || (s.sources > 0 && s.fallbackSources === 0))) break;
    await new Promise(r => setTimeout(r, 50));
  }
  diorama.getPropsRenderer().getHeroCharacter()?.root.setEnabled(false);
  diorama.getPropsRenderer().getHeroPawn()?.setEnabled(false);
  const hero = await loadAnimatedHero(scene, new URL(HERO_CHARACTER_PATH, document.baseURI).href);

  // ---- état
  let pos: Pt = { ...map.heroSpawn };
  let heading = Math.PI / 2; // vers +y de la grille = vers la caméra canonique
  let sim: SimResult | null = null, simT = 0, sBase = 0, clock = 0;
  let scripted: { path: Pt[]; heading: number } | null = null;
  if (SCENE) {
    const sc = findScene(map, pf, SCENE);
    if (!sc) throw new Error(`scène ${SCENE} introuvable sur ${SEED}`);
    const path = scenePath(pf, sc);
    const h0 = Math.atan2(path[1].y - path[0].y, path[1].x - path[0].x);
    scripted = { path, heading: h0 };
    pos = { ...path[0] }; heading = h0;
    sim = simulatePath(path, terrain, params, SIM_DT, h0);
  }
  const controller = new PolarCamera({ width: map.width, height: map.height, groundY: meanGround(map) }, { ...DEFAULT_SETTINGS, rotation: 'fixe', zoom: ZOOM });
  const camIn = () => ({ heroes: [heroWorld(map, pos)], active: 0, leader: 0 });
  controller.reset(camIn());
  let cur: Sample | null = null;

  function applyPose(p: CameraPose) { cam.alpha = p.alpha; cam.beta = p.beta; cam.radius = p.radius; cam.target.set(p.target.x, p.target.y, p.target.z); }

  /** Pose le héros et les animations pour la distance totale parcourue `dist` et la vitesse `v`. */
  function poseHero(v: number, dist: number) {
    const w = heroWorld(map, pos);
    hero.root.position.set(w.x, w.y, w.z);
    hero.root.rotation.y = Math.atan2(Math.cos(heading), -Math.sin(heading)); // grille (x, y) → monde (x, −z)
    const weights = gaitWeights(v, ANIM);
    for (const [name, g] of hero.groups) {
      const wt = weights[name] ?? 0;
      g.weight = wt;
      const gait = GAITS.find(x => x.name === name);
      const phase = gait ? gaitPhase(gait, dist) : ((clock / IDLE_CYCLE) % 1);
      if (wt > 1e-4) g.goToFrame(g.from + phase * (g.to - g.from), true);
    }
    return weights;
  }

  let lastWeights: Record<string, number> = {};
  function step(dt: number) {
    clock += dt;
    let v = 0, dist = sBase;
    if (sim) {
      simT += dt;
      cur = sampleAt(sim, simT);
      pos = { x: cur.x, y: cur.y }; heading = cur.heading; v = cur.v; dist = sBase + cur.s;
      if (simT >= sim.duration) {
        sBase += sim.length; sim = null; v = 0; dist = sBase;
        if (scripted) setTimeout(() => restartScripted(), 1000);
      }
    }
    lastWeights = poseHero(v, dist);
    return v;
  }
  function restartScripted() {
    if (!scripted || capturing) return;
    pos = { ...scripted.path[0] }; heading = scripted.heading; sBase = 0; simT = 0;
    sim = simulatePath(scripted.path, terrain, params, SIM_DT, scripted.heading);
    controller.reset(camIn());
  }

  canvas.addEventListener('pointerdown', e => {
    if (scripted) return;
    const g = diorama.pickGridCoordinates(e.offsetX, e.offsetY);
    if (!g) return;
    let goal: Pt | null = null;
    for (let r = 0; r <= 3 && !goal; r++) for (let dy = -r; dy <= r && !goal; dy++) for (let dx = -r; dx <= r && !goal; dx++) if (pf.ok(g.x + dx, g.y + dy)) goal = { x: g.x + dx, y: g.y + dy };
    if (!goal) return;
    const from = { x: Math.round(pos.x), y: Math.round(pos.y) };
    const path = pf.find(from, goal, 'tempsVirage').path;
    if (path.length < 2 && Math.hypot(from.x - pos.x, from.y - pos.y) < 1e-6) return;
    const full = Math.hypot(path[0].x - pos.x, path[0].y - pos.y) > 1e-6 ? [{ ...pos }, ...path] : path;
    if (sim) sBase += cur?.s ?? 0;
    sim = simulatePath(full, terrain, params, SIM_DT, heading); simT = 0;
  });

  help.textContent = [
    scripted ? `scène « ${SCENE} » en boucle` : 'clic = aller (A* au coût « temps + virage »)',
    'URL : v, virage (pivot|penalite|aucun), vrot, pen, vmin, acc, frein, sol, relief, anim, seed, zoom, scene'
  ].join('\n');

  const f2 = (x: number) => x.toFixed(2);
  function hudText(v: number) {
    const s = cur;
    const wts = Object.entries(lastWeights).filter(([, w]) => w > 0.005).map(([n, w]) => `${n} ${Math.round(w * 100)}%`).join(' + ');
    const rate = GAITS.filter(g => (lastWeights[g.name] ?? 0) > 0.005).map(g => `${g.name} ×${f2(v / g.natural)}`).join(', ');
    return [
      `${SEED} ${BOARD} ${map.width}×${map.height}${SCENE ? '  scène ' + SCENE : ''}   base ${params.baseSpeed} t/s   virage ${params.turnMode}${params.turnMode === 'pivot' ? ` ${params.turnRate}°/s` : params.turnMode === 'penalite' ? ` ${params.turnPenaltyPer45} s/45°` : ''}   sol ${params.ground ? 'oui' : 'non'}   relief ${params.relief ? 'oui' : 'non'}`,
      `vitesse ${f2(v)} t/s (${f2(v / HERO_DISPLAY_HEIGHT)} hauteurs/s)   cap ${Math.round(((heading * 180) / Math.PI + 360) % 360)}°`,
      `facteurs : sol ${f2(s?.fGround ?? 1)}  relief ${f2(s?.fRelief ?? 1)}  virage ${f2(s?.fTurn ?? 1)}${s?.pivoting ? ' (arrêt de virage)' : ''}`,
      `sol sous le héros : ${terrain.kinds(Math.round(pos.x), Math.round(pos.y)).join(', ')}`,
      `animation : ${wts || IDLE}${rate ? '   cadence ' + rate : ''}`
    ].join('\n');
  }

  let capturing = false, hudClock = 0;
  scene.onBeforeRenderObservable.add(() => {
    if (capturing) return;
    const dt = Math.min(0.1, scene.getEngine().getDeltaTime() / 1000);
    const v = step(dt);
    applyPose(controller.update(dt, camIn()));
    hudClock += dt;
    if (hudClock > 0.1) { hudClock = 0; hud.textContent = hudText(v); }
  });

  // ---- API de capture (scènes scriptées) : tout dérive du temps t, déterministe
  function poseAt(t: number) {
    if (!scripted) throw new Error('seek : seulement avec scene=');
    const full = simulatePath(scripted.path, terrain, params, SIM_DT, scripted.heading);
    sim = null; sBase = 0;
    const s = sampleAt(full, t);
    cur = s; pos = { x: s.x, y: s.y }; heading = s.heading; clock = t;
    lastWeights = poseHero(s.v, s.s);
    return { full, s };
  }
  function nodeWorld(n: TransformNode): Vector3 {
    const chain: TransformNode[] = [];
    for (let x: any = n; x; x = x.parent) chain.unshift(x);
    for (const c of chain) c.computeWorldMatrix(true);
    return n.getAbsolutePosition().clone();
  }
  function contact(side: 'l' | 'r'): Vector3 {
    const [a, b] = hero.feet[side].map(nodeWorld);
    return a.y <= b.y ? a : b;
  }
  const api = {
    ready: true, seed: SEED, scene: SCENE, params,
    /** Position (ancre fractionnaire), cap (degrés) et vitesse courants (mode direct). */
    state: () => ({ x: +pos.x.toFixed(2), y: +pos.y.toFixed(2), heading: Math.round((heading * 180) / Math.PI), v: +(cur?.v ?? 0).toFixed(2), moving: !!sim }),
    duration: scripted ? simulatePath(scripted.path, terrain, params, SIM_DT, scripted.heading).duration : 0,
    async seek(t: number) {
      capturing = true;
      const { s } = poseAt(t);
      // caméra rejouée depuis 0 à pas fixe : même cadrage quelle que soit la machine
      const full = simulatePath(scripted!.path, terrain, params, SIM_DT, scripted!.heading);
      const p0 = full.samples[0];
      let pose = controller.reset({ heroes: [heroWorld(map, { x: p0.x, y: p0.y })], active: 0, leader: 0 });
      for (let u = CAM_DT; u <= t + 1e-9; u += CAM_DT) { const su = sampleAt(full, u); pose = controller.update(CAM_DT, { heroes: [heroWorld(map, { x: su.x, y: su.y })], active: 0, leader: 0 }); }
      poseAt(t);
      applyPose(pose);
      hud.textContent = hudText(s.v);
      for (let k = 0; k < 3; k++) await new Promise(r => requestAnimationFrame(r));
      const w = heroWorld(map, pos);
      const scr = Vector3.Project(new Vector3(w.x, w.y + HERO_DISPLAY_HEIGHT / 2, w.z), Matrix.Identity(), scene.getTransformMatrix(), new Viewport(0, 0, scene.getEngine().getRenderWidth(), scene.getEngine().getRenderHeight()));
      return { t, v: s.v, fGround: s.fGround, fRelief: s.fRelief, fTurn: s.fTurn, kind: s.kind, pivoting: s.pivoting, heading: (s.heading * 180) / Math.PI, weights: lastWeights, screen: { x: scr.x, y: scr.y } };
    },
    /** Glissement du pied en appui et enfoncement, mesurés sur les os animés (scène scriptée, 60 Hz, une image rendue par échantillon). */
    async footStats() {
      capturing = true;
      const full = simulatePath(scripted!.path, terrain, params, SIM_DT, scripted!.heading);
      const slides: number[] = [], speeds: number[] = [], along: number[] = [];
      let moving = 0;
      let minGap = Infinity, maxGap = -Infinity, nan = 0, prev: { side: 'l' | 'r'; p: Vector3 } | null = null;
      const dt = 1 / 60;
      for (let t = 0; t <= full.duration; t += dt) {
        const { s } = poseAt(t);
        await new Promise(r => requestAnimationFrame(r)); // le rendu applique les poids (liaisons tardives) comme à l'affichage
        const L = contact('l'), R = contact('r');
        if (![L.x, L.y, L.z, R.x, R.y, R.z].every(Number.isFinite)) { nan++; prev = null; continue; }
        const side = L.y <= R.y ? 'l' : 'r';
        const P = side === 'l' ? L : R;
        const g = surfaceY(map, P.x, P.z, SURFACE);
        minGap = Math.min(minGap, P.y - g); maxGap = Math.max(maxGap, P.y - g);
        // appui : pied le plus bas, à moins de STANCE_GAP du sol, deux échantillons de suite
        const stance = P.y - g < STANCE_GAP;
        if (prev && prev.side === side && stance && s.v > 0.5) {
          const dx = P.x - prev.p.x, dz = P.z - prev.p.z;
          slides.push(Math.hypot(dx, dz) / dt); speeds.push(s.v);
          // composante le long de la marche (monde : x = cos cap, z = −sin cap) : > 0 = le pied avance avec le héros
          along.push((dx * Math.cos(s.heading) - dz * Math.sin(s.heading)) / dt);
        }
        moving += s.v > 0.5 ? 1 : 0;
        prev = stance ? { side, p: P } : null;
      }
      const qt = (a: number[], f: number) => { const x = [...a].sort((u, v) => u - v); return x.length ? x[Math.floor(f * (x.length - 1))] : NaN; };
      return { samples: slides.length, movingSamples: moving, nanSamples: nan, alongMedian: qt(along, 0.5), slideMedian: qt(slides, 0.5), slideP90: qt(slides, 0.9), heroSpeedMedian: qt(speeds, 0.5), lowestFootMinAboveGround: minGap, lowestFootMaxAboveGround: maxGap };
    }
  };
  await scene.whenReadyAsync();
  for (let i = 0; i < 5; i++) await new Promise(r => requestAnimationFrame(r));
  (window as unknown as { __move: unknown }).__move = api;
}

main().catch(e => { hud.textContent += '\nERREUR ' + (e?.stack ?? e); (window as unknown as { __move: unknown }).__move = { error: String(e?.stack ?? e) }; });
