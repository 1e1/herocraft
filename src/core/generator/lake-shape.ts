/**
 * [SPEC-WAT-001] Indicateurs de forme d'une étendue d'eau (pur), pour juger qu'un lac n'est pas un bassin rectangulaire.
 *
 * - `straightShare` : part des arêtes de rive (côtés de tuile entre l'eau et la terre) qui appartiennent à un segment
 *   droit d'au moins `STRAIGHT_RUN` arêtes alignées. Un rectangle d'au moins 4×4 vaut 1.
 * - `bboxFill` : tuiles / aire de la boîte englobante. Un rectangle vaut 1, une ellipse pleine environ 0,785.
 */
import type { Point } from '../types';

/** Longueur (en arêtes de tuile) à partir de laquelle un bout de rive compte comme un segment droit. */
export const STRAIGHT_RUN = 4;

export interface LakeShape {
  area: number;
  /** Arêtes de rive. */
  perimeter: number;
  straightShare: number;
  bboxFill: number;
  /** Plus long segment droit de la rive, en arêtes. */
  longestRun: number;
}

export function lakeShape(cells: readonly Point[]): LakeShape {
  const key = (x: number, y: number) => `${x},${y}`;
  const set = new Set(cells.map(c => key(c.x, c.y)));
  // Arêtes de rive, regroupées par droite : horizontales (haut / bas) indexées par y, verticales (gauche / droite) par x.
  const lines = new Map<string, number[]>();
  const add = (line: string, pos: number) => { const l = lines.get(line); if (l) l.push(pos); else lines.set(line, [pos]); };
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const { x, y } of cells) {
    x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
    if (!set.has(key(x, y - 1))) add(`N${y}`, x);
    if (!set.has(key(x, y + 1))) add(`S${y}`, x);
    if (!set.has(key(x - 1, y))) add(`W${x}`, y);
    if (!set.has(key(x + 1, y))) add(`E${x}`, y);
  }
  let perimeter = 0, straight = 0, longestRun = 0;
  for (const pos of lines.values()) {
    pos.sort((a, b) => a - b);
    let run = 1;
    for (let i = 1; i <= pos.length; i++) {
      if (i < pos.length && pos[i] === pos[i - 1] + 1) { run++; continue; }
      perimeter += run;
      if (run >= STRAIGHT_RUN) straight += run;
      longestRun = Math.max(longestRun, run);
      run = 1;
    }
  }
  const area = cells.length;
  return {
    area,
    perimeter,
    straightShare: perimeter ? straight / perimeter : 0,
    bboxFill: area ? area / ((x1 - x0 + 1) * (y1 - y0 + 1)) : 0,
    longestRun
  };
}

/**
 * Bassin : lac qui se lit comme un rectangle (boîte englobante remplie à 90 % ou plus, et au moins 60 % de la rive en
 * segments droits). Le générateur écarte ces formes ; le témoin de forme les compte.
 */
export function looksLikeBasin(s: LakeShape): boolean {
  return s.bboxFill >= 0.9 && s.straightShare >= 0.6;
}
