/**
 * MAQUETTE caméra — rejoue un scénario à pas fixe avec un réglage de caméra et mesure.
 * Pur (aucun Babylon) : servi à la fois par la sonde Node (`probe.ts`) et par la page.
 */
import type { GeneratedMap } from '../../src/core/types';
import { CameraPose, CameraSettings, PolarCamera, PoiInput, eyeOf, onScreen, tilePixels, toDeg, HERO_H } from './polar-camera';
import { DT, Timeline, heroWorld, meanGround } from './scenarios';
import { Occluder, heroOcclusion } from './occlusion-any';

export interface Step { pose: CameraPose; input: PoiInput; inDeadZone: boolean; cran: number; poi: { x: number; z: number } }

/** Rejoue toute la timeline ; renvoie une pose par image. */
export function simulate(map: GeneratedMap, tl: Timeline, settings: Partial<CameraSettings>): Step[] {
  const cam = new PolarCamera({ width: map.width, height: map.height, groundY: meanGround(map) }, settings);
  const out: Step[] = [];
  tl.frames.forEach((fr, i) => {
    const input: PoiInput = { heroes: fr.pos.map(p => heroWorld(map, p)), active: fr.active, leader: 0 };
    const pose = i === 0 ? cam.reset(input) : cam.update(DT, input);
    out.push({ pose: { ...pose, target: { ...pose.target } }, input, inDeadZone: cam.state.inDeadZone, cran: cam.state.cran, poi: { x: cam.state.poi.x - cam.cx, z: cam.state.poi.z - cam.cz } });
  });
  return out;
}

export interface RunMetrics {
  frames: number;
  durationS: number;
  totalRotationDeg: number;
  maxAngSpeed: number;
  p95AngSpeed: number;
  /** Épisodes où la caméra tourne de plus de 60° en moins d'une seconde. */
  abruptRotations: number;
  cranChanges: number;
  /** Vitesse maximale de la cible (unités monde = tuiles par seconde). */
  maxSlideSpeed: number;
  /** Part du temps où chaque héros est entièrement à l'écran (pied et tête dans le cadre). */
  heroOnScreen: number[];
  /** Part des images où au moins un héros est caché par une pièce > 1,2 : pied (ombre VIS-1 généralisée) / torse (rayon). */
  occFoot: number; occTorso: number;
  /** Idem avec les variantes `.tall` remplacées par leurs variantes basses. */
  occFootLow: number; occTorsoLow: number;
  /** Idem en comptant aussi le semis (arbres, rochers), variantes hautes conservées. */
  occTorsoSemis: number;
  /** Pièces les plus souvent en cause (poses, variantes hautes conservées) : pied, torse. */
  topFoot: string | null; topTorso: string | null;
  tilePx: { min: number; max: number };
  /** Distance moyenne (tuiles) du point d'intérêt au centre du plateau, et part du temps dans la zone morte. */
  meanCenterDist: number; deadZoneShare: number;
}

const pct = (a: number[], q: number) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(q * (s.length - 1)))]; };

export function measure(map: GeneratedMap, tl: Timeline, steps: Step[], occ: Occluder[], occLow: Occluder[], occSemis: Occluder[]): RunMetrics {
  const n = steps.length;
  const speeds: number[] = [];
  let total = 0, maxSlide = 0, cranChanges = 0;
  for (let i = 1; i < n; i++) {
    const d = Math.abs(steps[i].pose.alpha - steps[i - 1].pose.alpha);
    total += d; speeds.push(toDeg(d) / DT);
    const a = steps[i].pose.target, b = steps[i - 1].pose.target;
    maxSlide = Math.max(maxSlide, Math.hypot(a.x - b.x, a.z - b.z) / DT);
    if (steps[i].cran !== steps[i - 1].cran) cranChanges++;
  }
  // rotations brusques : fenêtre glissante d'une seconde, un épisode compté puis une seconde sautée
  const win = Math.round(1 / DT);
  let abrupt = 0;
  for (let i = 0; i + 1 < n;) {
    let hit = -1;
    for (let j = i + 1; j < Math.min(n, i + win + 1); j++) if (Math.abs(toDeg(steps[j].pose.alpha - steps[i].pose.alpha)) > 60) { hit = j; break; }
    if (hit >= 0) { abrupt++; i = hit + win; } else i++;
  }
  const H = tl.heroes;
  const seen = new Array(H).fill(0);
  let foot = 0, torso = 0, footL = 0, torsoL = 0, torsoS = 0;
  const who = new Map<string, number>(), whoF = new Map<string, number>();
  for (let i = 0; i < n; i++) {
    const { pose, input } = steps[i];
    const eye = eyeOf(pose);
    let f = false, t = false, fl = false, tl2 = false, ts = false;
    input.heroes.forEach((h, k) => {
      if (onScreen(pose, h) && onScreen(pose, { x: h.x, y: h.y + HERO_H, z: h.z })) seen[k]++;
      const anchor = tl.frames[i].pos[k];
      const o = heroOcclusion(map, occ, eye, anchor, h);
      if (o.foot) { f = true; whoF.set(o.byFoot!, (whoF.get(o.byFoot!) ?? 0) + 1); }
      if (o.torso) { t = true; who.set(o.byTorso!, (who.get(o.byTorso!) ?? 0) + 1); }
      const ol = heroOcclusion(map, occLow, eye, anchor, h);
      if (ol.foot) fl = true;
      if (ol.torso) tl2 = true;
      if (heroOcclusion(map, occSemis, eye, anchor, h).torso) ts = true;
    });
    foot += +f; torso += +t; footL += +fl; torsoL += +tl2; torsoS += +ts;
  }
  const px = steps.map(s => tilePixels(s.pose));
  return {
    frames: n, durationS: n * DT,
    totalRotationDeg: toDeg(total), maxAngSpeed: Math.max(0, ...speeds), p95AngSpeed: pct(speeds, 0.95),
    abruptRotations: abrupt, cranChanges, maxSlideSpeed: maxSlide,
    heroOnScreen: seen.map(s => s / n),
    occFoot: foot / n, occTorso: torso / n, occFootLow: footL / n, occTorsoLow: torsoL / n, occTorsoSemis: torsoS / n,
    topFoot: [...whoF.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null,
    topTorso: [...who.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null,
    tilePx: { min: Math.min(...px), max: Math.max(...px) },
    meanCenterDist: steps.reduce((a, s) => a + Math.hypot(s.poi.x, s.poi.z), 0) / n,
    deadZoneShare: steps.filter(s => s.inDeadZone).length / n
  };
}
