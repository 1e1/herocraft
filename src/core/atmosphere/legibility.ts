/**
 * [SPEC-ATM-005] Lisibilité calculée dans le cœur (LIS-1, LIS-2 du plan d'ambiance) et masque de lisibilité.
 *
 * Modèle d'opacité au-dessus d'un point du sol (centre d'un texel de la carte `overlay`, 4×4 par tuile), tel que les
 * shaders doivent l'appliquer :
 *
 *   a = 1 − (1 − k·a_brume(y)) · (1 − k·a_nuage) · (1 − a_précip)
 *
 * - `a_brume(y)` : brume de hauteur à la cote du sol (`fogOpacity`) ;
 * - `a_nuage` : force de l'ombre de nuage, prise au pire (les nuages bougent : tout point finit sous un nuage) ;
 * - `a_précip` : opacité moyenne des précipitations (quads, partout, sans masque) ;
 * - `k` : atténuation du masque de lisibilité, lue sur l'octet de masque (`overlay.B`, plus les portes) : 1 hors du
 *   squelette, `path` (0,5) sur le squelette (170), `key` (0,15) sur un point clé (255), linéaire entre les deux.
 *
 * Seuils : squelette ≤ 0,25 (LIS-1) ; point clé (spawn, objectif, sortie, porte) ≤ 0,10 (LIS-2). Au-dessus d'un
 * héros : le héros n'est ni embrumé ni ombré par les nuages (son matériau n'a pas le greffon), seules les
 * précipitations passent devant lui : ≤ 0,10.
 *
 * `boundAtmosphere` fait céder l'atmosphère devant le jeu : elle réduit ensemble la densité de la brume et la
 * couverture nuageuse (même facteur), et l'intensité des précipitations, jusqu'à ce que les seuils tiennent.
 */
import { KEY_LEVEL, PATH_LEVEL } from '../board';
import type { BoardMaps } from '../board';
import { kitPiece } from '../dressing/kit';
import { rotatedSize } from '../dressing/geometry';
import { RESERVED } from '../navigation/nav-skeleton';
import { DEFAULT_SURFACE_OPTIONS, SurfaceOptions, surfaceY, tileToWorld, tileTopY } from '../terrain/surface';
import type { GeneratedMap, Point } from '../types';
import { AccentLevel, AtmosphereParams, PRECIP_ALPHA, ReliefSpan, atmosphereParams, fogOpacity, precipitationKind } from './params';
import type { AtmosphereState } from './state';

export const LIS_LIMITS = { skeleton: 0.25, key: 0.1, hero: 0.1 } as const;
/** Atténuation des effets de brume et de nuage par le masque, sur le squelette et sur un point clé. */
export const LEGIBILITY_ATTENUATION = { path: 0.5, key: 0.15 } as const;
/** Sous-échantillonnage du masque (celui de la carte `overlay`). */
export const LEGIBILITY_SUB = 4;

/**
 * Atténuation `k` pour un octet de masque (0 libre, 170 squelette, 255 point clé). Monotone : juste en bilinéaire.
 * `att` : atténuations du squelette et d'un point clé (d'origine `LEGIBILITY_ATTENUATION` ; [SPEC-ATM-007] : celles du
 * niveau d'accentuation, `AtmosphereParams.legibility`).
 */
export function legibilityAttenuation(mask: number, att: { path: number; key: number } = LEGIBILITY_ATTENUATION): number {
  const { path, key } = att;
  if (mask <= PATH_LEVEL) return 1 + (path - 1) * (mask / PATH_LEVEL);
  return path + (key - path) * ((mask - PATH_LEVEL) / (KEY_LEVEL - PATH_LEVEL));
}

type DoorMap = Pick<GeneratedMap, 'width' | 'height' | 'tiles' | 'corridors' | 'reserved' | 'placements'>;

/**
 * Portes : aucune donnée ne les désigne. Proposition sans toucher à la génération : (1) les cellules d'embouchure de
 * couloir (`Corridor.mouths`, [SPEC-TOP-004]) que le squelette traverse (`RESERVED.PATH`) — le passage d'une salle à
 * un couloir ; (2) les tuiles praticables au contact (8-voisinage) d'un poteau de porte posé (étiquette `gate-post`).
 * Tuiles distinctes, ordre ligne par ligne.
 */
export function doorTiles(map: DoorMap): Point[] {
  const mark = new Uint8Array(map.width * map.height);
  const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < map.width && y < map.height;
  for (const c of map.corridors) {
    for (const m of c.mouths) {
      for (const p of m.cells) if (inside(p.x, p.y) && (map.reserved[p.y][p.x] & RESERVED.PATH) !== 0) mark[p.y * map.width + p.x] = 1;
    }
  }
  for (const pl of map.placements) {
    const def = kitPiece(pl.pieceId);
    if (!def?.tags.includes('gate-post')) continue;
    const { w, h } = rotatedSize(def, pl.rot);
    for (let y = pl.y - 1; y <= pl.y + h; y++) {
      for (let x = pl.x - 1; x <= pl.x + w; x++) if (inside(x, y) && map.tiles[y][x].walkable) mark[y * map.width + x] = 1;
    }
  }
  const out: Point[] = [];
  for (let i = 0; i < mark.length; i++) if (mark[i]) out.push({ x: i % map.width, y: Math.floor(i / map.width) });
  return out;
}

/** Bornes du relief de la carte (dessus des tuiles, Y monde). */
export function reliefSpan(map: Pick<GeneratedMap, 'width' | 'height' | 'tiles'>, surface: SurfaceOptions = DEFAULT_SURFACE_OPTIONS): ReliefSpan {
  let minY = Infinity;
  let maxY = -Infinity;
  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      const v = tileTopY(map, x, y, surface);
      if (v < minY) minY = v;
      if (v > maxY) maxY = v;
    }
  }
  return { minY, maxY };
}

/** Ce que la lisibilité lit d'une carte : masque, cote du sol et classe de chaque texel. Calculé une fois par carte. */
export interface LegibilityBoard {
  /** Taille en texels (4×4 par tuile). */
  width: number;
  height: number;
  /** Octet de masque par texel : `overlay.B`, porté à 255 sur les portes. À téléverser à la place de `overlay.B`. */
  mask: Uint8Array;
  /** Cote du sol au centre du texel (Y monde). */
  groundY: Float32Array;
  /** Texels des tuiles du squelette (`RESERVED.PATH | SPAWN`), où vaut LIS-1. */
  skeleton: Uint32Array;
  /** Texels des points clés (masque 255 : spawn, objectif et liseré, ancre des sorties, portes), où vaut LIS-2. */
  keys: Uint32Array;
  relief: ReliefSpan;
  doors: Point[];
}

type LegibilityMap = DoorMap & Pick<GeneratedMap, 'tiles'>;

export function legibilityBoard(map: LegibilityMap, maps: Pick<BoardMaps, 'width' | 'height' | 'overlay'>, surface: SurfaceOptions = DEFAULT_SURFACE_OPTIONS): LegibilityBoard {
  const W = maps.width;
  const H = maps.height;
  const sub = W / map.width;
  const doors = doorTiles(map);
  const doorMask = new Uint8Array(map.width * map.height);
  for (const d of doors) doorMask[d.y * map.width + d.x] = 1;
  const mask = new Uint8Array(W * H);
  const groundY = new Float32Array(W * H);
  const skeleton: number[] = [];
  const keys: number[] = [];
  for (let sy = 0; sy < H; sy++) {
    const ty = Math.floor(sy / sub);
    for (let sx = 0; sx < W; sx++) {
      const tx = Math.floor(sx / sub);
      const i = sy * W + sx;
      const m = doorMask[ty * map.width + tx] ? KEY_LEVEL : maps.overlay[4 * i + 2];
      mask[i] = m;
      const w = tileToWorld(map, (sx + 0.5) / sub - 0.5, (sy + 0.5) / sub - 0.5);
      groundY[i] = surfaceY(map, w.x, w.z, surface);
      if ((map.reserved[ty][tx] & (RESERVED.PATH | RESERVED.SPAWN)) !== 0) skeleton.push(i);
      if (m === KEY_LEVEL) keys.push(i);
    }
  }
  return { width: W, height: H, mask, groundY, skeleton: Uint32Array.from(skeleton), keys: Uint32Array.from(keys), relief: reliefSpan(map, surface), doors };
}

/**
 * Opacité cumulée au-dessus du texel `i` (modèle de l'en-tête). [SPEC-ATM-007] : s'y ajoutent, atténués par `k` comme
 * la brume, les bancs de brouillard (pris au pire, `fog.banks`) et le voile de pluie (au pire, `rain.veil`) ; nuls au
 * niveau `actuel`.
 */
export function opacityAt(p: AtmosphereParams, board: LegibilityBoard, i: number): number {
  const k = legibilityAttenuation(board.mask[i], p.legibility);
  return 1 - (1 - k * fogOpacity(p, board.groundY[i])) * (1 - k * p.fog.banks) * (1 - k * p.rain.veil) * (1 - k * p.cloud.strength) * (1 - p.precipitation.alpha);
}

/** Opacité cumulée sur tout le plateau (un nombre par texel de la carte `overlay`). */
export function opacityField(p: AtmosphereParams, board: LegibilityBoard): Float32Array {
  const out = new Float32Array(board.width * board.height);
  for (let i = 0; i < out.length; i++) out[i] = opacityAt(p, board, i);
  return out;
}

export interface LegibilityReport {
  /** Opacité maximale au-dessus du squelette (LIS-1 : ≤ 0,25). */
  skeletonMax: number;
  /** Opacité maximale au-dessus d'un point clé (LIS-2 : ≤ 0,10). */
  keyMax: number;
  /** Opacité au-dessus d'un héros (précipitations seules ; LIS-2 : ≤ 0,10). */
  heroMax: number;
  lis1: boolean;
  lis2: boolean;
}

/** Calcule LIS-1 et LIS-2 pour des paramètres de rendu sur une carte. */
export function checkLegibility(p: AtmosphereParams, board: LegibilityBoard): LegibilityReport {
  let skeletonMax = 0;
  let keyMax = 0;
  for (const i of board.skeleton) skeletonMax = Math.max(skeletonMax, opacityAt(p, board, i));
  for (const i of board.keys) keyMax = Math.max(keyMax, opacityAt(p, board, i));
  const heroMax = p.precipitation.alpha;
  return {
    skeletonMax,
    keyMax,
    heroMax,
    lis1: skeletonMax <= LIS_LIMITS.skeleton,
    lis2: keyMax <= LIS_LIMITS.key && heroMax <= LIS_LIMITS.hero
  };
}

/** Vérifie un état sur une carte (paramètres calculés avec le relief de la carte, au niveau `accent`). */
export function checkAtmosphere(s: AtmosphereState, board: LegibilityBoard, accent: AccentLevel = 'actuel'): LegibilityReport {
  return checkLegibility(atmosphereParams(s, board.relief, accent), board);
}

/**
 * Masque de lisibilité côté état : le plus grand état sous `s` (brume et nuages réduits d'un même facteur, puis
 * précipitations) qui tient LIS-1 et LIS-2 sur la carte. Rend `s` lui-même s'il tient déjà. Déterministe, entier.
 */
export function boundAtmosphere(s: AtmosphereState, board: LegibilityBoard, accent: AccentLevel = 'actuel'): AtmosphereState {
  const ok = (c: AtmosphereState) => {
    const r = checkAtmosphere(c, board, accent);
    return r.lis1 && r.lis2;
  };
  if (ok(s)) return s;
  let base = s;
  // Précipitations : seules au-dessus d'un héros, elles doivent tenir le seuil à elles seules.
  const kind = precipitationKind(s);
  if (kind !== 'none') {
    const maxByte = Math.floor((255 * LIS_LIMITS.hero) / PRECIP_ALPHA[kind]);
    if (s.precipitation > maxByte) base = { ...s, precipitation: maxByte };
  }
  const scaled = (f: number): AtmosphereState => ({ ...base, fogDensity: Math.floor(base.fogDensity * f), cloudCover: Math.floor(base.cloudCover * f) });
  if (ok(scaled(1))) return scaled(1);
  let lo = 0;
  let hi = 1;
  for (let it = 0; it < 16; it++) {
    const mid = (lo + hi) / 2;
    if (ok(scaled(mid))) lo = mid;
    else hi = mid;
  }
  if (ok(scaled(lo))) return scaled(lo);
  // Dernier recours (précipitations trop opaques même sans brume ni nuage) : on les éteint.
  return { ...scaled(0), precipitation: 0 };
}
