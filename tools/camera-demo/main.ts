/**
 * MAQUETTE — caméra polaire sur la vraie `DioramaScene` et une vraie carte générée.
 *
 * En direct (sans `scenario`) : flèches = un pas du héros actif, clic = chemin A* vers la tuile, Tab = héros
 * actif suivant. En lecture (`scenario=S1..S4`) : rejeu déterministe à pas fixe (mêmes poses que la sonde).
 * Touches et paramètres d'URL : voir LISEZMOI.md et l'aide affichée en bas à droite.
 * `window.__cam` (lu par capture.ts) : { ready, frames, seek(i) }.
 */
import '@babylonjs/core/Culling/ray'; // effet de bord : sans lui, scene.pick ne touche rien dans un build ES6 découpé
import { Vector3, Matrix } from '@babylonjs/core/Maths/math.vector';
import { Viewport } from '@babylonjs/core/Maths/math.viewport';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import type { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { DioramaScene } from '../../src/renderer/diorama-scene';
import { HERO_CHARACTER_PATH, loadHeroCharacter } from '../../src/renderer/hero-character';
import { MapGenerator } from '../../src/core/generator/map-generator';
import type { BoardPresetName } from '../../src/core/generator/board';
import { surfaceY } from '../../src/core/terrain/surface';
import type { GeneratedMap } from '../../src/core/types';
import {
  CameraPose, CameraSettings, DEFAULT_SETTINGS, POI_MODES, PolarCamera, ROTATION_MODES, ZOOM_LEVELS,
  RotationMode, ZoomLevel, Framing, PoiMode, projectNdc, onScreen, tilePixels, toDeg, wrap, eyeOf, HERO_H
} from './polar-camera';
import { DT, Grid, STEP_S, SURFACE, ScenarioId, Timeline, buildScenario, heroWorld, meanGround } from './scenarios';
import { lowerPlacements, occludersOf, heroOcclusion } from './occlusion-any';
import { simulate, Step } from './simulate';
import { mirrorMosaic } from './mosaic';

const q = new URLSearchParams(location.search);
const hud = document.getElementById('hud')!;
const help = document.getElementById('help')!;
if (q.get('hud') === '0') { hud.style.display = 'none'; help.style.display = 'none'; }
if (q.get('aide') === '0') help.style.display = 'none';
const num = (k: string, d: number) => (q.has(k) ? Number(q.get(k)) : d);

const settings: CameraSettings = {
  ...DEFAULT_SETTINGS,
  rotation: (q.get('mode') as RotationMode) ?? DEFAULT_SETTINGS.rotation,
  zoom: (q.get('zoom') as ZoomLevel) ?? DEFAULT_SETTINGS.zoom,
  framing: (q.get('cadrage') as Framing) ?? DEFAULT_SETTINGS.framing,
  poi: (q.get('poi') as PoiMode) ?? DEFAULT_SETTINGS.poi,
  deadZone: num('dz', DEFAULT_SETTINGS.deadZone),
  smoothTime: num('lissage', DEFAULT_SETTINGS.smoothTime),
  maxAngSpeed: num('vmax', DEFAULT_SETTINGS.maxAngSpeed),
  hysteresis: num('hyst', DEFAULT_SETTINGS.hysteresis)
};
const SEED = q.get('seed') ?? 's46';
/** Préréglage de plateau du cœur : actuel, actuelOuvert, large, carre, grandCarre. */
const BOARD = (q.get('board') ?? 'actuel') as BoardPresetName;
const SCENARIO = q.get('scenario') as ScenarioId | null;
const HERO_COLORS = ['#3b82f6', '#ef4444', '#22c55e', '#eab308'];

function makeMap(): GeneratedMap {
  let m = MapGenerator.generate({ seed: SEED, board: BOARD });
  if (q.get('big') === '1') m = mirrorMosaic(m);
  if (q.get('low') === '1') m = { ...m, placements: lowerPlacements(m.placements) };
  return m;
}

async function main() {
  const map = makeMap();
  const grid = new Grid(map);
  const canvas = document.getElementById('renderCanvas') as HTMLCanvasElement;
  const diorama = new DioramaScene(canvas);
  diorama.loadMap(map, 'BOTW_DIORAMA', SURFACE);
  const scene = diorama.getScene();
  const cam = scene.activeCamera as ArcRotateCamera;
  cam.lowerRadiusLimit = 1; cam.upperRadiusLimit = 2000; cam.lowerBetaLimit = 0.01; cam.upperBetaLimit = Math.PI / 2;
  const groundY = meanGround(map);
  const occ = occludersOf(map, map.placements, false);

  // Scénario (lecture) ou position de départ (direct)
  let tl: Timeline | null = SCENARIO ? buildScenario(map, SCENARIO) : null;
  const nHeroes = tl ? tl.heroes : Math.max(1, Math.min(4, num('heros', 1)));
  const start = nHeroes > 1 ? buildScenario(map, 'S4').frames[0].pos.slice(0, nHeroes) : [{ ...map.heroSpawn }];
  const anchors = start.map(p => ({ ...p }));
  let active = 0;

  // Héros : le personnage de la scène pour le premier, trois chargements de plus au besoin
  const kr = diorama.getKitRenderer();
  for (let i = 0; i < 200; i++) {
    const s = kr.getStats();
    if (diorama.getPropsRenderer().getHeroCharacter() && (map.placements.length === 0 || (s.sources > 0 && s.fallbackSources === 0))) break;
    await new Promise(r => setTimeout(r, 50));
  }
  const roots: Mesh[] = [];
  const first = diorama.getPropsRenderer().getHeroCharacter();
  if (first) roots.push(first.root); else roots.push(diorama.getPropsRenderer().getHeroPawn()!);
  for (let i = 1; i < nHeroes; i++) roots.push((await loadHeroCharacter(scene, new URL(HERO_CHARACTER_PATH, document.baseURI).href)).root);
  const rings = roots.map((_, i) => {
    const r = MeshBuilder.CreateTorus(`ring_${i}`, { diameter: 1.9, thickness: 0.14, tessellation: 32 }, scene);
    const mat = new StandardMaterial(`ring_mat_${i}`, scene);
    mat.emissiveColor = Color3.FromHexString(HERO_COLORS[i]); mat.diffuseColor = mat.emissiveColor; mat.disableLighting = true;
    r.material = mat; r.isPickable = false;
    return r;
  });
  // Repères : centre du plateau, zone morte, point d'intérêt
  const cy0 = surfaceY(map, 0, 0, SURFACE);
  const centerMark = MeshBuilder.CreateCylinder('center_mark', { height: 4, diameter: 0.25 }, scene);
  centerMark.position.set(0, cy0 + 2, 0);
  const dz = MeshBuilder.CreateTorus('deadzone', { diameter: 2, thickness: 0.08, tessellation: 64 }, scene);
  dz.position.set(0, cy0 + 0.2, 0);
  const poiMark = MeshBuilder.CreateSphere('poi_mark', { diameter: 0.5 }, scene);
  for (const [m, c] of [[centerMark, '#f472b6'], [dz, '#f472b6'], [poiMark, '#fde047']] as const) {
    const mat = new StandardMaterial(m.name + '_mat', scene); mat.emissiveColor = Color3.FromHexString(c); mat.disableLighting = true; m.material = mat; m.isPickable = false;
  }
  const showMarks = q.get('reperes') !== '0';
  for (const m of [centerMark, dz, poiMark]) m.setEnabled(showMarks);

  const facing = anchors.map(() => Math.PI);
  function placeHeroes(pos: { x: number; y: number }[], act: number, prev?: { x: number; y: number }[]) {
    pos.forEach((p, i) => {
      const w = heroWorld(map, p);
      roots[i].position.set(w.x, w.y, w.z);
      if (prev) {
        const dx = p.x - prev[i].x, dy = p.y - prev[i].y;
        if (Math.hypot(dx, dy) > 1e-4) facing[i] = Math.atan2(dx, -dy); // monde z = -y
      }
      roots[i].rotation.y = facing[i];
      rings[i].position.set(w.x, w.y + 0.08, w.z);
      rings[i].scaling.setAll(i === act ? 1.25 : 1);
    });
  }
  function applyPose(p: CameraPose) {
    cam.alpha = p.alpha; cam.beta = p.beta; cam.radius = p.radius;
    cam.target.set(p.target.x, p.target.y, p.target.z);
    dz.scaling.set(settings.deadZone, 1, settings.deadZone);
  }

  // ---- état de lecture
  let steps: Step[] = tl ? simulate(map, tl, settings) : [];
  let tPlay = 0, paused = false;
  const controller = new PolarCamera({ width: map.width, height: map.height, groundY }, settings);
  const inputOf = () => ({ heroes: anchors.map(a => heroWorld(map, a)), active, leader: 0 });
  controller.reset(inputOf());
  let lastTheta = controller.state.theta, omega = 0;
  let capturing = false;
  const queues: { x: number; y: number }[][] = anchors.map(() => []);
  const moveT = anchors.map(() => 0);
  const from = anchors.map(a => ({ ...a }));

  function rebuild() {
    // un réglage a changé : on rejoue (lecture) ou on garde l'état (direct, réglages lus à chaque pas)
    if (tl) steps = simulate(map, tl, settings);
  }

  function heroInfo(pose: CameraPose, pos: { x: number; y: number }[]) {
    const eye = eyeOf(pose);
    return pos.map(p => {
      const w = heroWorld(map, p);
      const o = heroOcclusion(map, occ, eye, p, w);
      return { vis: onScreen(pose, w) && onScreen(pose, { x: w.x, y: w.y + HERO_H, z: w.z }), foot: o.foot, torso: o.torso, by: o.byTorso ?? o.byFoot };
    });
  }

  function hudText(pose: CameraPose, w: number, extra: string, info: ReturnType<typeof heroInfo>, dead: boolean, cran: number) {
    const st = settings;
    return [
      `${SEED} ${BOARD}${q.get('big') === '1' ? ' mosaïque' : ''}${q.get('low') === '1' ? ' sans .tall' : ''} ${map.width}×${map.height}  ${extra}`,
      `mode ${st.rotation}${st.rotation.startsWith('cran') ? ` (cran ${cran})` : ''}   zoom ${st.zoom}   cadrage ${st.framing}   PI ${st.poi}`,
      `θ ${toDeg(wrap(pose.alpha)).toFixed(0).padStart(4)}°   ω ${w.toFixed(0).padStart(4)}°/s   rayon ${pose.radius.toFixed(1)}   tuile ${tilePixels(pose).toFixed(0)} px @1080p`,
      `zone morte ${st.deadZone} t ${dead ? '[GELÉ]' : ''}   lissage ${st.smoothTime} s   ω max ${st.maxAngSpeed}°/s   hyst ${st.hysteresis}°`,
      info.map((h, i) => `héros ${i + 1}${i === active ? '*' : ' '} ${h.vis ? 'visible' : 'HORS CADRE'}${h.torso ? ' TORSE CACHÉ' : h.foot ? ' pied caché' : ''}${h.by ? ' (' + h.by + ')' : ''}`).join('\n')
    ].join('\n');
  }

  help.textContent = [
    tl ? 'lecture : Espace pause, Début recommencer, ←/→ ±1 s' : 'direct : flèches = 1 pas, clic = aller (A*), Tab = héros suivant',
    'M mode de rotation   Z zoom   C cadrage   P point d\'intérêt',
    '+/- zone morte   [/] lissage   ,/. ω max   H repères'
  ].join('\n');

  const cycle = <T,>(list: readonly T[], v: T) => list[(list.indexOf(v) + 1) % list.length];
  window.addEventListener('keydown', e => {
    let changed = true;
    switch (e.key) {
      case 'm': case 'M': settings.rotation = cycle(ROTATION_MODES, settings.rotation); break;
      case 'z': case 'Z': settings.zoom = cycle(ZOOM_LEVELS, settings.zoom); break;
      case 'c': case 'C': settings.framing = settings.framing === 'centre' ? 'tiers' : 'centre'; break;
      case 'p': case 'P': settings.poi = cycle(POI_MODES, settings.poi); break;
      case '+': case '=': settings.deadZone += 1; break;
      case '-': settings.deadZone = Math.max(0, settings.deadZone - 1); break;
      case ']': settings.smoothTime = +(settings.smoothTime + 0.1).toFixed(1); break;
      case '[': settings.smoothTime = Math.max(0.1, +(settings.smoothTime - 0.1).toFixed(1)); break;
      case '.': settings.maxAngSpeed += 15; break;
      case ',': settings.maxAngSpeed = Math.max(15, settings.maxAngSpeed - 15); break;
      case 'h': case 'H': for (const m of [centerMark, dz, poiMark]) m.setEnabled(!m.isEnabled()); changed = false; break;
      case ' ': paused = !paused; changed = false; break;
      case 'Home': tPlay = 0; changed = false; break;
      case 'Tab': e.preventDefault(); active = (active + 1) % anchors.length; changed = false; break;
      default: changed = false;
    }
    if (tl && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) tPlay = Math.max(0, tPlay + (e.key === 'ArrowLeft' ? -1 : 1));
    else if (!tl && e.key.startsWith('Arrow')) {
      e.preventDefault();
      const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]!;
      // « haut » = loin de la caméra : on tourne le pas selon le cap de la caméra (quart de tour le plus proche)
      const k = Math.round(wrap(cam.alpha - (-Math.PI / 2)) / (Math.PI / 2));
      let [dx, dy] = d;
      for (let i = 0; i < ((k % 4) + 4) % 4; i++) [dx, dy] = [dy, -dx];
      const qd = queues[active];
      const last = qd.length ? qd[qd.length - 1] : anchors[active];
      const nx = Math.round(last.x) + dx, ny = Math.round(last.y) + dy;
      if (grid.ok(nx, ny) && qd.length < 3) qd.push({ x: nx, y: ny });
    }
    if (changed) rebuild();
  });
  let lastClick: { tile: { x: number; y: number } | null; steps: number } | null = null;
  canvas.addEventListener('pointerdown', e => {
    if (tl) return;
    const g = diorama.pickGridCoordinates(e.offsetX, e.offsetY);
    lastClick = { tile: g, steps: 0 };
    if (!g) return;
    // ancre 2×2 libre la plus proche de la tuile cliquée (rayon 3)
    let goal: { x: number; y: number } | null = null;
    for (let r = 0; r <= 3 && !goal; r++) for (let dy = -r; dy <= r && !goal; dy++) for (let dx = -r; dx <= r && !goal; dx++) if (grid.ok(g.x + dx, g.y + dy)) goal = { x: g.x + dx, y: g.y + dy };
    if (!goal) return;
    const a = anchors[active];
    const path = grid.path({ x: Math.round(a.x), y: Math.round(a.y) }, goal);
    lastClick.steps = path.length - 1;
    if (path.length > 1) queues[active] = path.slice(1);
  });

  // Vérification : notre projection (mesures hors navigateur) contre celle de Babylon
  function projectionCheck(pose: CameraPose): number {
    const w = engineW(), h = engineH();
    const tm = scene.getTransformMatrix();
    const pts = [...roots.map(r => ({ x: r.position.x, y: r.position.y + 1, z: r.position.z })), { x: 0, y: groundY, z: 0 }, pose.target];
    let err = 0, n = 0;
    for (const p of pts) {
      const ours = projectNdc(pose, p, w / h, cam.fov);
      if (!ours) continue;
      n++;
      const b = Vector3.Project(new Vector3(p.x, p.y, p.z), Matrix.Identity(), tm, new Viewport(0, 0, w, h));
      err = Math.max(err, Math.hypot((ours.x + 1) / 2 * w - b.x, (1 - ours.y) / 2 * h - b.y));
    }
    return n ? err : -1;
  }
  const engineW = () => scene.getEngine().getRenderWidth(), engineH = () => scene.getEngine().getRenderHeight();

  let hudClock = 0;
  scene.onBeforeRenderObservable.add(() => {
    if (capturing) return;
    const dt = Math.min(0.1, scene.getEngine().getDeltaTime() / 1000);
    let pose: CameraPose, dead: boolean, cran: number, extra: string, pos: { x: number; y: number }[], prev: { x: number; y: number }[];
    if (tl) {
      if (!paused) tPlay += dt;
      if (tPlay >= steps.length * DT + 1) tPlay = 0;
      const f = Math.min(steps.length - 1, Math.floor(tPlay / DT));
      prev = tl.frames[Math.max(0, f - 1)].pos;
      pos = tl.frames[f].pos; active = tl.frames[f].active;
      pose = steps[f].pose; dead = steps[f].inDeadZone; cran = steps[f].cran;
      omega = f > 0 ? Math.abs(toDeg(steps[f].pose.alpha - steps[f - 1].pose.alpha)) / DT : 0;
      extra = `${tl.id} t=${(f * DT).toFixed(1)} / ${(steps.length * DT).toFixed(1)} s${paused ? ' (pause)' : ''}`;
    } else {
      prev = anchors.map(a => ({ ...a }));
      anchors.forEach((a, i) => {
        const qd = queues[i];
        if (!qd.length) { from[i] = { ...a }; moveT[i] = 0; return; }
        moveT[i] += dt;
        const u = Math.min(1, moveT[i] / STEP_S);
        a.x = from[i].x + (qd[0].x - from[i].x) * u; a.y = from[i].y + (qd[0].y - from[i].y) * u;
        if (u >= 1) { from[i] = { ...qd[0] }; qd.shift(); moveT[i] = 0; }
      });
      pos = anchors;
      pose = controller.update(dt, inputOf());
      dead = controller.state.inDeadZone; cran = controller.state.cran;
      omega = dt > 0 ? Math.abs(toDeg(pose.alpha - lastTheta)) / dt : 0; lastTheta = pose.alpha;
      extra = 'direct';
    }
    placeHeroes(pos, active, prev);
    applyPose(pose);
    const P = controller.poiOf({ heroes: pos.map(p => heroWorld(map, p)), active, leader: 0 });
    poiMark.position.set(P.x, P.y + 0.3, P.z);
    hudClock += dt;
    if (hudClock > 0.1) { hudClock = 0; hud.textContent = hudText(pose, omega, extra, heroInfo(pose, pos), dead, cran); }
  });

  // ---- capture : positionne l'image i, rend, et renvoie de quoi légender
  const api = {
    ready: true, seed: SEED, board: { width: map.width, height: map.height }, frames: steps.length, notes: tl?.notes ?? [],
    /** Ancres courantes des héros (mode direct). */
    anchors: () => anchors.map(a => ({ x: +a.x.toFixed(2), y: +a.y.toFixed(2) })),
    lastClick: () => lastClick,
    /** Images où un héros a le torse caché (pour la capture du pire cas). */
    occFrames(): number[] {
      const out: number[] = [];
      steps.forEach((st, f) => { if (heroInfo(st.pose, tl!.frames[f].pos).some(h => h.torso)) out.push(f); });
      return out;
    },
    async seek(i: number) {
      capturing = true;
      const f = Math.max(0, Math.min(steps.length - 1, i));
      const fr = tl!.frames[f];
      active = fr.active;
      placeHeroes(fr.pos, fr.active, tl!.frames[Math.max(0, f - 3)].pos);
      const pose = steps[f].pose;
      applyPose(pose);
      const P = controller.poiOf({ heroes: fr.pos.map(p => heroWorld(map, p)), active, leader: 0 });
      poiMark.position.set(P.x, P.y + 0.3, P.z);
      const w = f > 0 ? Math.abs(toDeg(steps[f].pose.alpha - steps[f - 1].pose.alpha)) / DT : 0;
      const info = heroInfo(pose, fr.pos);
      hud.textContent = hudText(pose, w, `${tl!.id} t=${(f * DT).toFixed(1)} s`, info, steps[f].inDeadZone, steps[f].cran);
      for (let k = 0; k < 3; k++) await new Promise(r => requestAnimationFrame(r));
      return { f, t: f * DT, theta: toDeg(wrap(pose.alpha)), omega: w, radius: pose.radius, dead: steps[f].inDeadZone, heroes: info, projErrPx: projectionCheck(pose) };
    }
  };
  await scene.whenReadyAsync();
  for (let i = 0; i < 5; i++) await new Promise(r => requestAnimationFrame(r));
  (window as unknown as { __cam: unknown }).__cam = api;
}

main().catch(e => { hud.textContent += '\nERREUR ' + (e?.stack ?? e); (window as unknown as { __cam: unknown }).__cam = { error: String(e?.stack ?? e) }; });
