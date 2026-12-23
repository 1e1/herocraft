/**
 * [SPEC-MAP-002] Altitude unique du diorama (jalon H2).
 *
 * Module pur : aucune dépendance au DOM ni à WebGL. Le mesh du terrain, les props, le héros,
 * les bâtiments et le ruban de chemin dérivent TOUS leur Y d'ici. `tile.elevation` reste la
 * vérité du cœur ; ce module ne fait que la projeter en unités monde.
 *
 * - Mode organique : un sommet au centre de chaque tuile, quads coupés par la diagonale
 *   (x+1, y)–(x, y+1). `surfaceY` interpole exactement sur ces triangles.
 * - Mode terrasses : une dalle plate par tuile à la cote de son palier `floor(e·K)/K · 3,8` (`TERRACE_HEIGHT_SCALE`).
 *   Les faces verticales entre paliers n'ont pas d'emprise au sol.
 * - Eau profonde : cote du niveau d'eau global × 0,95 (traitement historique conservé).
 */
import { GeneratedMap, MAP_CONFIG, TileData } from '../types';

/**
 * Amplitude du relief organique (défaut) : 1,0 d'élévation = `HEIGHT_SCALE` unités monde. 4,75 = 3,8 × 1,25 depuis
 * `GEN_VERSION` 9 (demande du propriétaire : relief un peu plus accentué ; mesures :
 * tools/probes/reports/coeur-murs-relief-lumieres/). Réglable par carte et par vue avec `SurfaceOptions.heightScale`
 * (sondes : `HEIGHT_SCALE_CHOICES`).
 */
export const HEIGHT_SCALE = 4.75;
/** Amplitude du mode terrasses, fixe : les marches et socles du kit rachètent un palier de 3,8 / 8. */
export const TERRACE_HEIGHT_SCALE = 3.8;
/** Amplitudes comparées par la sonde `tools/probes/coeur-amplitude.ts` (actuelle, ×1,25, ×1,5). */
export const HEIGHT_SCALE_CHOICES = Object.freeze({ x1: 3.8, 'x1.25': 4.75, 'x1.5': 5.7 });
/** Pas horizontal : 1 tuile = 1 unité monde. */
export const CELL_SIZE = 1;
/** Nombre de paliers par défaut du mode terrasses. */
export const DEFAULT_TERRACE_STEPS = 8;
/** Abaissement de la surface d'eau profonde par rapport à la surface de son étendue (`TileData.waterSurface`). */
export const DEEP_WATER_FACTOR = 0.95;

export interface SurfaceOptions {
  terraceMode: boolean;
  terraceSteps: number;
  /** Amplitude du relief organique (absente : `HEIGHT_SCALE`) ; sans effet en terrasses. */
  heightScale?: number;
}

export const DEFAULT_SURFACE_OPTIONS: Readonly<SurfaceOptions> = Object.freeze({
  terraceMode: false,
  terraceSteps: DEFAULT_TERRACE_STEPS
});

/** Ce dont le module a besoin d'une carte. */
export type SurfaceMap = Pick<GeneratedMap, 'width' | 'height' | 'tiles'>;

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

/** Centre (ou point fractionnaire) de grille → monde. Accepte des coordonnées non entières. */
export function tileToWorld(map: SurfaceMap, x: number, y: number): { x: number; z: number } {
  return {
    x: (x - (map.width - 1) * 0.5) * CELL_SIZE,
    z: -(y - (map.height - 1) * 0.5) * CELL_SIZE
  };
}

/** Monde → coordonnées de grille fractionnaires (centre de tuile = entiers). */
export function worldToTile(map: SurfaceMap, wx: number, wz: number): { x: number; y: number } {
  return {
    x: wx / CELL_SIZE + (map.width - 1) * 0.5,
    y: -wz / CELL_SIZE + (map.height - 1) * 0.5
  };
}

/** Tuile qui contient le point monde, ou null hors carte. */
export function worldToTileIndex(map: SurfaceMap, wx: number, wz: number): { x: number; y: number } | null {
  const g = worldToTile(map, wx, wz);
  const x = Math.round(g.x);
  const y = Math.round(g.y);
  return x >= 0 && x < map.width && y >= 0 && y < map.height ? { x, y } : null;
}

/** Centre monde d'une empreinte w×h ancrée en (x, y) (coin haut-gauche, [SPEC-MAP-003]). */
export function footprintCenterWorld(map: SurfaceMap, x: number, y: number, w: number, h: number): { x: number; z: number } {
  return tileToWorld(map, x + (w - 1) * 0.5, y + (h - 1) * 0.5);
}

function isDeepWater(t: TileData): boolean {
  return t.isWater && !t.isShallowWater;
}

/** Élévation (0..1) → Y monde selon le mode. */
function elevationToY(e: number, opts: SurfaceOptions): number {
  if (!opts.terraceMode) return e * (opts.heightScale ?? HEIGHT_SCALE);
  const k = opts.terraceSteps;
  return (Math.floor(e * k) / k) * TERRACE_HEIGHT_SCALE;
}

/** Cote du dessus de la tuile (x, y), coordonnées hors carte ramenées au bord. */
export function tileTopY(map: SurfaceMap, x: number, y: number, opts: SurfaceOptions): number {
  const t = map.tiles[clamp(Math.round(y), 0, map.height - 1)][clamp(Math.round(x), 0, map.width - 1)];
  // [SPEC-WAT-001] Surface propre à chaque étendue (lac, rivière) ; à défaut (tuile construite à la main), la nappe.
  if (isDeepWater(t)) return elevationToY(t.waterSurface > 0 ? t.waterSurface : MAP_CONFIG.WATER_LEVEL, opts) * DEEP_WATER_FACTOR;
  return elevationToY(t.elevation, opts);
}

/**
 * Hauteur exacte du mesh du terrain au point monde (wx, wz).
 * Hors de la carte, le point est ramené au bord.
 * Terrasses : sur une arête entre deux dalles, la tuile retenue est celle de `Math.round`.
 */
export function surfaceY(map: SurfaceMap, wx: number, wz: number, opts: SurfaceOptions): number {
  const g = worldToTile(map, wx, wz);
  if (opts.terraceMode) return tileTopY(map, g.x, g.y, opts);

  const gx = clamp(g.x, 0, map.width - 1);
  const gy = clamp(g.y, 0, map.height - 1);
  const x0 = clamp(Math.floor(gx), 0, map.width - 2);
  const y0 = clamp(Math.floor(gy), 0, map.height - 2);
  const u = gx - x0;
  const v = gy - y0;
  const h = (dx: number, dy: number) => tileTopY(map, x0 + dx, y0 + dy, opts);
  if (u + v <= 1) {
    // triangle (i0, i2, i1) de terrain-mesh
    const h0 = h(0, 0);
    return h0 + u * (h(1, 0) - h0) + v * (h(0, 1) - h0);
  }
  // triangle (i1, i2, i3)
  const h3 = h(1, 1);
  return h3 + (1 - u) * (h(0, 1) - h3) + (1 - v) * (h(1, 0) - h3);
}

/**
 * Cote de pose d'un objet w×h ancré en (x, y) : la plus haute des tuiles de l'empreinte.
 * L'objet n'est donc jamais enterré ; il peut flotter au-dessus des tuiles plus basses
 * (le terrassement viendra plus tard).
 */
export function footprintBaseY(map: SurfaceMap, x: number, y: number, w: number, h: number, opts: SurfaceOptions): number {
  let max = -Infinity;
  for (let dy = 0; dy < h; dy++) {
    for (let dx = 0; dx < w; dx++) {
      max = Math.max(max, tileTopY(map, x + dx, y + dy, opts));
    }
  }
  return max;
}

/** Retrait (tuiles) des points d'assise par rapport au bord de l'empreinte, en relief organique. */
export const PIECE_SEAT_INSET = 0.15;

/**
 * [SPEC-RND-004] Cote d'assise d'une pièce du kit posée sur l'empreinte w×h ancrée en (x, y).
 * - Terrasses : `footprintBaseY` (la dalle la plus haute ; les dalles sont plates).
 * - Relief organique : la plus basse surface sur une grille de 3×3 points de l'empreinte, rentrés de
 *   `PIECE_SEAT_INSET` : la pièce ne flotte plus au-dessus de la pente (jusqu'à 0,61 avec `footprintBaseY`), elle
 *   s'enfonce du côté amont d'au plus le dénivelé sous son empreinte, que l'habillage borne (`maxRelief`).
 */
export function pieceBaseY(map: SurfaceMap, x: number, y: number, w: number, h: number, opts: SurfaceOptions): number {
  if (opts.terraceMode) return footprintBaseY(map, x, y, w, h, opts);
  let min = Infinity;
  for (const fx of [0, 0.5, 1]) for (const fy of [0, 0.5, 1]) {
    const gx = x - 0.5 + PIECE_SEAT_INSET + fx * (w - 2 * PIECE_SEAT_INSET);
    const gy = y - 0.5 + PIECE_SEAT_INSET + fy * (h - 2 * PIECE_SEAT_INSET);
    const p = tileToWorld(map, gx, gy);
    min = Math.min(min, surfaceY(map, p.x, p.z, opts));
  }
  return min;
}
