/**
 * [SPEC-DRS-002] Ombre de caméra (VIS-1) : tuiles qu'une pièce haute cache au joueur.
 *
 * Source des deux angles de la caméra du jeu : le rendu les importe d'ici (`src/renderer/camera-follow.ts`,
 * CANONICAL_VIEW) et ne les change jamais hors caméra libre de débogage (`[SPEC-SYS-001]`).
 */
import type { Point } from '../types';

/** CANONICAL_VIEW.alpha (ArcRotateCamera Babylon) : angle horizontal. */
export const CAMERA_ALPHA = -Math.PI / 2.3;
/** CANONICAL_VIEW.beta : angle depuis la verticale (56,25°), soit 33,75° au-dessus de l'horizon. */
export const CAMERA_BETA = Math.PI / 3.2;

/**
 * Longueur d'ombre par unité de hauteur : cot(33,75°) ≈ 1,497, arrondi à 1,5 (plan, principe 8).
 */
export const SHADOW_FACTOR = 1.5;

/**
 * Direction de l'ombre en tuiles (vecteur unitaire, y vers le sud), opposée à la caméra.
 * Babylon place la caméra en cible + r·(cos α sin β, cos β, sin α sin β) ; le monde a z = −(y − c)
 * (`terrain/surface.ts`). La caméra est donc au sud, un peu à l'est : l'ombre part vers le nord,
 * avec une légère dérive vers l'ouest, soit (−cos α, sin α) en tuiles ≈ (−0,203, −0,979).
 */
export const DEFAULT_SHADOW_DIRECTION: Readonly<{ dx: number; dy: number }> = Object.freeze({
  dx: -Math.cos(CAMERA_ALPHA),
  dy: Math.sin(CAMERA_ALPHA)
});

/**
 * Tuiles dans l'ombre d'une empreinte de hauteur `height` : tuile T hors empreinte telle que, pour une
 * cellule C de l'empreinte, v = T − C (centres) vérifie 0 < v·d < factor × height et |v × d| ≤ 0,5
 * (le rayon traverse la tuile). Rognées à la carte, triées par indice de tuile.
 */
export function shadowTiles(
  cells: Point[],
  height: number,
  width: number,
  mapHeight: number,
  direction: { dx: number; dy: number } = DEFAULT_SHADOW_DIRECTION,
  factor = SHADOW_FACTOR
): Point[] {
  const length = factor * height;
  if (length <= 0 || cells.length === 0) return [];
  const inside = new Set(cells.map(c => c.y * width + c.x));
  const reach = Math.ceil(length) + 1;
  const found = new Set<number>();
  for (const c of cells) {
    for (let y = Math.max(0, c.y - reach); y <= Math.min(mapHeight - 1, c.y + reach); y++) {
      for (let x = Math.max(0, c.x - reach); x <= Math.min(width - 1, c.x + reach); x++) {
        const k = y * width + x;
        if (inside.has(k) || found.has(k)) continue;
        const vx = x - c.x;
        const vy = y - c.y;
        const along = vx * direction.dx + vy * direction.dy;
        const across = Math.abs(vx * direction.dy - vy * direction.dx);
        if (along > 0 && along < length && across <= 0.5) found.add(k);
      }
    }
  }
  return [...found].sort((a, b) => a - b).map(k => ({ x: k % width, y: Math.floor(k / width) }));
}
