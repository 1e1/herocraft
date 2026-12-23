/**
 * MAQUETTE mouvement — scènes scriptées des planches, cherchées par calcul sur une carte (déterministe) :
 *   ligne  : 10 tuiles en ligne droite (axe x), sol neutre et plat ;
 *   virage : 6 tuiles vers +x puis retour vers le point de départ décalé de 3 (virage de ~150°), zone plate et dégagée ;
 *   montee : 4 tuiles à plat, une marche de terrasse montée, 4 tuiles à plat ;
 *   eau    : traversée en ligne droite d'un gué (au moins 3 ancres les pieds dans l'eau), départ et arrivée au sec.
 * Les ancres de départ et d'arrivée sont reliées par le chercheur local (coût « temps + virage »).
 */
import type { GeneratedMap } from '../../src/core/types';
import type { Pt } from '../../src/core/movement/movement-model';
import type { Pathfinder } from './time-astar';
import { DEFAULT_TERRACE_STEPS, TERRACE_HEIGHT_SCALE } from '../../src/core/terrain/surface';

export type SceneId = 'ligne' | 'virage' | 'montee' | 'eau';
export const SCENE_IDS: readonly SceneId[] = ['ligne', 'virage', 'montee', 'eau'];
export interface Scene { id: SceneId; stops: Pt[] }

const PALIER = TERRACE_HEIGHT_SCALE / DEFAULT_TERRACE_STEPS; // palier des terrasses (amplitude fixe 3,8)
const DIRS: Pt[] = [{ x: 1, y: 0 }, { x: 0, y: 1 }, { x: -1, y: 0 }, { x: 0, y: -1 }];

export function findScene(map: GeneratedMap, pf: Pathfinder, id: SceneId): Scene | null {
  const W = map.width;
  const reach = pf.reachable(map.heroSpawn);
  const T = pf.terrain;
  const ok = (x: number, y: number) => reach.has(y * W + x);
  const dry = (x: number, y: number) => T.kinds(x, y).every(k => k !== 'eau' && k !== 'roseaux');
  const neutral = (x: number, y: number) => T.kinds(x, y).every(k => k === 'chemin' || k === 'salle');
  const wet = (x: number, y: number) => T.kinds(x, y).filter(k => k === 'eau' || k === 'roseaux').length >= 2;
  // parcours en ordre stable, du centre vers les bords (scènes près du milieu du plateau)
  const cells = [...reach].sort((a, b) => {
    const da = Math.hypot(a % W - W / 2, Math.floor(a / W) - map.height / 2), db = Math.hypot(b % W - W / 2, Math.floor(b / W) - map.height / 2);
    return da - db || a - b;
  });
  for (const k of cells) {
    const x = k % W, y = Math.floor(k / W), y0 = T.baseY(x, y);
    if (id === 'ligne') {
      let good = true;
      for (let i = 0; i <= 10 && good; i++) good = ok(x + i, y) && neutral(x + i, y) && Math.abs(T.baseY(x + i, y) - y0) < 1e-6;
      if (good) return { id, stops: [{ x, y }, { x: x + 10, y }] };
    } else if (id === 'virage') {
      let good = true;
      for (let dy = -1; dy <= 4 && good; dy++) for (let i = -1; i <= 7 && good; i++) good = ok(x + i, y + dy) && dry(x + i, y + dy) && Math.abs(T.baseY(x + i, y + dy) - y0) < 1e-6;
      if (good) return { id, stops: [{ x, y }, { x: x + 6, y }, { x, y: y + 3 }] };
    } else if (id === 'montee') {
      for (const d of DIRS) {
        let good = true;
        for (let i = 0; i <= 8 && good; i++) {
          const px = x + d.x * i, py = y + d.y * i;
          good = ok(px, py) && dry(px, py) && Math.abs(T.baseY(px, py) - (i <= 4 ? y0 : y0 + PALIER)) < 1e-6;
        }
        if (good) return { id, stops: [{ x, y }, { x: x + d.x * 8, y: y + d.y * 8 }] };
      }
    } else {
      if (!dry(x, y)) continue;
      for (const d of DIRS) {
        let n = 0, wetCount = 0;
        for (n = 1; n <= 16; n++) {
          const px = x + d.x * n, py = y + d.y * n;
          if (!ok(px, py)) { n = 99; break; }
          if (wet(px, py)) wetCount++;
          else if (wetCount > 0 && dry(px, py)) break;
        }
        if (n <= 16 && wetCount >= 3) {
          const e = Math.min(16, n + 2);
          let end = n;
          for (let m = n; m <= e && ok(x + d.x * m, y + d.y * m) && dry(x + d.x * m, y + d.y * m); m++) end = m;
          return { id, stops: [{ x, y }, { x: x + d.x * end, y: y + d.y * end }] };
        }
      }
    }
  }
  return null;
}

/** Chemin complet d'une scène (concaténation des tronçons A*). */
export function scenePath(pf: Pathfinder, s: Scene): Pt[] {
  const out: Pt[] = [s.stops[0]];
  for (let i = 1; i < s.stops.length; i++) {
    const p = pf.find(out[out.length - 1], s.stops[i], 'tempsVirage').path;
    if (!p.length) throw new Error(`scène ${s.id} : pas de chemin`);
    out.push(...p.slice(1));
  }
  return out;
}
