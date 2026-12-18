/**
 * [SPEC-DRS-002] Géométrie d'une pose : empreinte et masque après rotation, cellules bloquées,
 * passages obligés et liseré. Tout en tuiles entières ; aucune dépendance au rendu.
 *
 * Rotation : quarts de tour horaires vus de dessus, y vers le sud. Un quart de tour envoie la
 * cellule (cx, cy) d'une grille w×h en (h − 1 − cy, cx) d'une grille h×w (le nord passe à l'est).
 */
import type { Point } from '../types';
import type { PathCell, PieceDef, Placement, Rot } from './types';

export interface FootprintCell extends Point {
  cell: PathCell;
}

/** Empreinte après rotation. */
export function rotatedSize(def: PieceDef, rot: Rot): { w: number; h: number } {
  const { w, h } = def.footprint;
  return rot % 2 === 0 ? { w, h } : { w: h, h: w };
}

/** Masque après rotation, ligne par ligne sur l'empreinte tournée. */
export function rotatedMask(def: PieceDef, rot: Rot): PathCell[] {
  let { w, h } = def.footprint;
  let mask = def.pathMask.slice();
  for (let r = 0; r < rot; r++) {
    const next: PathCell[] = new Array(w * h);
    // (cx, cy) dans w×h → (h − 1 − cy, cx) dans h×w
    for (let cy = 0; cy < h; cy++) {
      for (let cx = 0; cx < w; cx++) next[cx * h + (h - 1 - cy)] = mask[cy * w + cx];
    }
    mask = next;
    [w, h] = [h, w];
  }
  return mask;
}

/** Toutes les cellules de l'empreinte posée, ligne par ligne, avec leur valeur de masque. */
export function footprintCells(def: PieceDef, p: Placement): FootprintCell[] {
  const { w, h } = rotatedSize(def, p.rot);
  const mask = rotatedMask(def, p.rot);
  const cells: FootprintCell[] = [];
  for (let cy = 0; cy < h; cy++) {
    for (let cx = 0; cx < w; cx++) cells.push({ x: p.x + cx, y: p.y + cy, cell: mask[cy * w + cx] });
  }
  return cells;
}

/** Cellules qui rendent la tuile infranchissable (masque 1). */
export function blockedCells(def: PieceDef, p: Placement): Point[] {
  return footprintCells(def, p).filter(c => c.cell === 1).map(({ x, y }) => ({ x, y }));
}

/** Cellules de passage obligé (masque 2). */
export function passageCells(def: PieceDef, p: Placement): Point[] {
  return footprintCells(def, p).filter(c => c.cell === 2).map(({ x, y }) => ({ x, y }));
}

/**
 * Liseré non constructible : tuiles à distance de Tchebychev 1…noBuildHalo de l'empreinte,
 * rognées à la carte, hors empreinte.
 */
export function haloCells(def: PieceDef, p: Placement, width: number, height: number): Point[] {
  const r = def.noBuildHalo;
  if (r <= 0) return [];
  const { w, h } = rotatedSize(def, p.rot);
  const cells: Point[] = [];
  for (let y = Math.max(0, p.y - r); y <= Math.min(height - 1, p.y + h - 1 + r); y++) {
    for (let x = Math.max(0, p.x - r); x <= Math.min(width - 1, p.x + w - 1 + r); x++) {
      const inside = x >= p.x && x < p.x + w && y >= p.y && y < p.y + h;
      if (!inside) cells.push({ x, y });
    }
  }
  return cells;
}
