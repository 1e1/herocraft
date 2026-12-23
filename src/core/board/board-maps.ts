/**
 * [SPEC-BRD-001] Module « plateau » : les quatre cartes de données du plateau (contrat gelé, synthèse
 * d'ambiance § 5), produites par le cœur pour les shaders du terrain, du kit et de l'eau.
 *
 * Cœur pur : ni moteur ni rendu, des `Uint8Array` RGBA8 déterministes, rangés ligne par ligne (texel (sx, sy) à
 * l'octet 4·(sy·W + sx) ; sy = 0 au nord, comme les tuiles). Les cartes ne sont pas stockées dans `GeneratedMap` :
 * `computeBoardMaps` les recalcule à la demande, `updateBoardMaps` les remet à jour par rectangle après l'ajout ou
 * le retrait d'une pose (OMB-1), avec exactement les octets d'un calcul complet.
 *
 * Le module ne modifie jamais la carte (NAV-1) et ne tire son aléa que dans le flux `ambiance` (DET-2).
 */
import { DEFAULT_SURFACE_OPTIONS, SurfaceOptions, pieceBaseY, surfaceY, tileToWorld, tileTopY } from '../terrain/surface';
import { RESERVED } from '../navigation/nav-skeleton';
import { requireKitPiece, kitPiece } from '../dressing/kit';
import { blockedCells, rotatedSize } from '../dressing/geometry';
import { legacyPropPoses, hashTile } from '../dressing/legacy-props';
import type { PieceDef, Placement } from '../dressing/types';
import type { GeneratedMap } from '../types';
import { RandomStream, ambianceStream, requireStream } from '../math/streams';
import { GROUND_LAYER_COUNT, layerContext, tileLayerWeights } from './layers';
import { DISTANCE_INF, squaredDistanceTo } from './distance';

/** Texels par tuile, de côté, des cartes `surface`, `overlay`, `groundState`. */
export const BOARD_SUB = 4;
/** Texels par tuile, de côté, de la carte `boardLight`. */
export const LIGHT_SUB = 2;

/** AO (chapitre 07, d) : 8 directions, 6 pas de 0,5 tuile, pente plafonnée à 1,5, AO bornée à [0,55 ; 1]. */
export const AO_STEPS = 6;
export const AO_STEP_TEXELS = 2;
export const AO_SLOPE_CAP = 1.5;
export const AO_MIN = 0.55;
/** Part de la hauteur d'une pièce feuillue (arbre) qui occulte : AO 60 %, ombre 70 % (chapitres 07 et 08). */
export const FOLIAGE_AO = 0.6;
export const FOLIAGE_SHADOW = 0.7;
/**
 * Feuillage (arbre), forme de l'occulteur dans sa tuile de 4×4 texels : fût central de 2×2 texels à pleine hauteur,
 * couronne de 8 texels (bords sans les coins) à `FOLIAGE_RING` de la hauteur, coins libres. Le sol sous le
 * feuillage RESTE récepteur d'ombre : l'ombre part du pied de l'arbre au lieu du bord de sa tuile (maquette A1 :
 * ombres d'arbres détachées du tronc et carrées).
 */
export const FOLIAGE_RING = 0.45;

/**
 * Soleil fixe (synthèse § 3) : direction vers le soleil (1, 2, 1)/√6 de `diorama-scene.ts`. Sur la grille,
 * dx = +1, dy = −1 (gy = −z) : le soleil est au nord-est, l'ombre tombe au sud-ouest. Pente k = 2/√2 = √2.
 * Pas de marche : un texel en diagonale (0,25·√2 tuile), soit une descente de k·0,25·√2 = 0,5 unité par pas.
 */
export const SUN_STEP = { dx: 1, dy: -1 } as const;
export const SHADOW_DROP_PER_STEP = 0.5;
/** Hauteur d'ombre : [0 ; 8] unités monde sur un octet (pas de 0,031), chapitre 08 (f). */
export const SHADOW_RANGE = 8;
/** En dessous de cet écart à la hauteur propre du texel, rien ne lui fait de l'ombre : octet 0. */
export const SHADOW_EPS = 0.05;

/** Masque de chemin et de lisibilité (`overlay.B`) : rampe 0…170 du chemin, 255 sur les points clés. */
export const PATH_LEVEL = 170;
export const KEY_LEVEL = 255;
/** Distance au rivage (`overlay.A`) : 128 = rivage, +1 par texel dans le fluide, −1 par texel hors du fluide. */
export const SHORE_ZERO = 128;

/**
 * Lumière de la lave (`boardLight`). Couleur : `LAVA_GLOW` de `src/renderer/palette.ts` (#e04b16), recopiée car
 * le cœur n'importe pas le rendu. Rayon et intensité : PROVISOIRES, aucun document ne les fixe (à régler sur
 * maquette, jalon A3 / A4).
 */
export const LAVA_LIGHT = { r: 0xe0 / 255, g: 0x4b / 255, b: 0x16 / 255, radius: 2, intensity: 0.6 } as const;

export interface BoardMapsOptions {
  /** Mode de relief (défaut : terrasses, comme le rendu). */
  surface?: SurfaceOptions;
  /** Flux d'ambiance ; défaut : `ambianceStream` de la graine et du chunk de la carte. Un flux `simulation` est refusé. */
  ambiance?: RandomStream;
}

/** Rectangle de texels, bornes incluses. */
export interface TexelRect { x0: number; y0: number; x1: number; y1: number }
/** Rectangle de tuiles, bornes incluses. */
export interface TileRect { x0: number; y0: number; x1: number; y1: number }

export interface BoardMaps {
  /** Dimensions des cartes `surface`, `overlay`, `groundState` (4 texels par tuile de côté). */
  width: number;
  height: number;
  /** Dimensions de `boardLight` (2 texels par tuile de côté). */
  lightWidth: number;
  lightHeight: number;
  /** R couche A, G couche B (indices 0…15), B poids de A sur 255 (celui de B : 255 − B), A variation. */
  surface: Uint8Array;
  /** R occlusion ambiante, G hauteur d'ombre, B masque de chemin et de lisibilité, A distance signée au rivage. */
  overlay: Uint8Array;
  /** R usure, G humidité, B couverture (neige ou cendre), A brûlure. Neutre (zéros) à la génération. */
  groundState: Uint8Array;
  /** R, G, B lumière ajoutée ; A libre (0). */
  boardLight: Uint8Array;
  /** État interne du recalcul partiel (champs d'occultation, sel d'ambiance). Ne pas lire depuis le rendu. */
  internal: BoardInternal;
}

export interface BoardInternal {
  options: SurfaceOptions;
  /** Sel de la variation, tiré dans le flux d'ambiance. */
  salt: number;
  /** Champ d'occultation pour l'AO et pour l'ombre, unités monde, par texel. */
  aoField: Float64Array;
  shadowField: Float64Array;
  /** Cote qui reçoit l'ombre : le champ d'ombre, sauf sous un feuillage (le sol). */
  receiverField: Float64Array;
  shadowMin: number;
  shadowMax: number;
}

type BoardMap = Pick<GeneratedMap, 'seed' | 'chunkX' | 'chunkY' | 'width' | 'height' | 'tiles' | 'rooms' | 'corridors' | 'reserved' | 'placements' | 'heroSpawn' | 'objective' | 'exits'> &
  Partial<Pick<GeneratedMap, 'semisPieces'>>;

const clampByte = (v: number) => (v <= 0 ? 0 : v >= 255 ? 255 : Math.round(v));

// ---------------------------------------------------------------------------------------------------------
// Champ d'occultation

const isFoliage = (def: PieceDef) => def.id.includes('.tree');

/** Rectangle de tuiles couvert par l'empreinte d'une pose. */
export function placementRect(p: Placement): TileRect {
  const { w, h } = rotatedSize(requireKitPiece(p.pieceId), p.rot);
  return { x0: p.x, y0: p.y, x1: p.x + w - 1, y1: p.y + h - 1 };
}

/**
 * Hauteurs par texel : dessus du terrain, porté au sommet des pièces qui le couvrent. Poses : cellules bloquées
 * (masque 1) seulement — un passage (2) ou une dalle (0) ne projette rien ; sommet = base de pose
 * (`pieceBaseY` : `footprintBaseY` en terrasses) − enfoncement + hauteur. Semis (`tile.prop` rendu par une pièce) : tuile entière pour un
 * arbre, 2×2 texels centraux sinon ; sommet = dessus de la tuile − enfoncement + hauteur × échelle.
 * Arbres : 60 % de la hauteur pour l'AO, 70 % pour l'ombre.
 */
/**
 * Pièces fines du kit (étiquettes de rôle) : poteaux, mâts, piliers et angles occupent le centre de leur tuile ; murs,
 * clôtures et palissades une bande le long de leur axe (x à la rotation 0). Les autres pièces occultent leur tuile entière.
 */
export function slimOccluder(def: Pick<PieceDef, 'tags'>): 'post' | 'wall' | null {
  if (def.tags.includes('wall')) return 'wall';
  if (def.tags.includes('post') || def.tags.includes('mast') || def.tags.includes('corner')) return 'post';
  return null;
}

function buildFields(map: BoardMap, opts: SurfaceOptions): { ao: Float64Array; shadow: Float64Array; receiver: Float64Array } {
  const W = map.width * BOARD_SUB;
  const H = map.height * BOARD_SUB;
  const ground = new Float64Array(W * H);
  for (let sy = 0; sy < H; sy++) {
    for (let sx = 0; sx < W; sx++) {
      const tx = (sx + 0.5) / BOARD_SUB - 0.5;
      const ty = (sy + 0.5) / BOARD_SUB - 0.5;
      if (opts.terraceMode) ground[sy * W + sx] = tileTopY(map, Math.floor(sx / BOARD_SUB), Math.floor(sy / BOARD_SUB), opts);
      else {
        const w = tileToWorld(map, tx, ty);
        ground[sy * W + sx] = surfaceY(map, w.x, w.z, opts);
      }
    }
  }
  const ao = Float64Array.from(ground);
  const shadow = Float64Array.from(ground);
  /** Texels couverts par un feuillage : leur sol reste récepteur d'ombre. */
  const underFoliage = new Uint8Array(W * H);
  const solidTop = Float64Array.from(ground);
  const raise = (x0: number, y0: number, x1: number, y1: number, base: number, height: number, foliage: boolean, scale = 1) => {
    const topAo = base + height * scale * (foliage ? FOLIAGE_AO : 1);
    const topSh = base + height * scale * (foliage ? FOLIAGE_SHADOW : 1);
    for (let sy = Math.max(0, y0); sy <= Math.min(H - 1, y1); sy++) {
      for (let sx = Math.max(0, x0); sx <= Math.min(W - 1, x1); sx++) {
        const i = sy * W + sx;
        if (topAo > ao[i]) ao[i] = topAo;
        if (topSh > shadow[i]) shadow[i] = topSh;
        if (foliage) underFoliage[i] = 1;
        else if (topSh > solidTop[i]) solidTop[i] = topSh;
      }
    }
  };
  /** Arbre sur la tuile dont le coin de texels est (x0, y0) : fût central, couronne basse, coins libres. */
  const raiseTree = (x0: number, y0: number, base: number, height: number) => {
    raise(x0 + 1, y0 + 1, x0 + 2, y0 + 2, base, height, true);
    for (const [ax, ay, bx, by] of [[x0 + 1, y0, x0 + 2, y0], [x0 + 1, y0 + 3, x0 + 2, y0 + 3], [x0, y0 + 1, x0, y0 + 2], [x0 + 3, y0 + 1, x0 + 3, y0 + 2]]) {
      raise(ax, ay, bx, by, base, height, true, FOLIAGE_RING);
    }
  };
  for (const p of map.placements) {
    const def = requireKitPiece(p.pieceId);
    const { w, h } = rotatedSize(def, p.rot);
    const base = pieceBaseY(map, p.x, p.y, w, h, opts) - def.sink;
    const slim = slimOccluder(def);
    for (const c of blockedCells(def, p)) {
      const x0 = c.x * BOARD_SUB, y0 = c.y * BOARD_SUB;
      if (isFoliage(def)) raiseTree(x0, y0, base, def.height);
      // pièce fine : l'occulteur suit la pièce (fût de 2×2 texels, ou bande de 2 texels le long du mur), pas sa tuile
      // entière, si bien que l'ombre et l'occlusion touchent son pied au lieu de dessiner un carré décalé
      else if (slim === 'post') raise(x0 + 1, y0 + 1, x0 + 2, y0 + 2, base, def.height, false);
      else if (slim === 'wall' && p.rot % 2 === 0) raise(x0, y0 + 1, x0 + BOARD_SUB - 1, y0 + 2, base, def.height, false);
      else if (slim === 'wall') raise(x0 + 1, y0, x0 + 2, y0 + BOARD_SUB - 1, base, def.height, false);
      else raise(x0, y0, x0 + BOARD_SUB - 1, y0 + BOARD_SUB - 1, base, def.height, false);
    }
  }
  for (const pose of legacyPropPoses(map)) {
    if (!pose.pieceId) continue;
    const def = kitPiece(pose.pieceId);
    if (!def) continue;
    const base = tileTopY(map, pose.x, pose.y, opts) - pose.sink;
    if (isFoliage(def)) { raiseTree(pose.x * BOARD_SUB, pose.y * BOARD_SUB, base, def.height * pose.scale); continue; }
    const x0 = pose.x * BOARD_SUB + 1;
    const y0 = pose.y * BOARD_SUB + 1;
    raise(x0, y0, x0 + BOARD_SUB - 3, y0 + BOARD_SUB - 3, base, def.height * pose.scale, false);
  }
  // récepteur : sous un feuillage seul, le sol ; ailleurs, le dessus de ce qui y est posé (toit éclairé)
  const receiver = Float64Array.from(shadow);
  for (let i = 0; i < W * H; i++) if (underFoliage[i]) receiver[i] = solidTop[i];
  return { ao, shadow, receiver };
}

// ---------------------------------------------------------------------------------------------------------
// Canaux par texel (fonctions pures du champ : le recalcul partiel redonne les mêmes octets)

const DIRS: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
/** Inverse de la distance (tuiles) du pas k dans la direction d : AO_INV_DIST[d·AO_STEPS + k − 1]. */
const AO_INV_DIST = new Float64Array(DIRS.length * AO_STEPS);
for (let d = 0; d < DIRS.length; d++) {
  const len = DIRS[d][0] !== 0 && DIRS[d][1] !== 0 ? Math.SQRT2 : 1;
  for (let k = 1; k <= AO_STEPS; k++) AO_INV_DIST[d * AO_STEPS + k - 1] = BOARD_SUB / (k * AO_STEP_TEXELS * len);
}

function aoByte(field: Float64Array, W: number, H: number, sx: number, sy: number): number {
  const h0 = field[sy * W + sx];
  let occ = 0;
  for (let d = 0; d < DIRS.length; d++) {
    const dx = DIRS[d][0];
    const dy = DIRS[d][1];
    let best = 0;
    for (let k = 1; k <= AO_STEPS; k++) {
      let qx = sx + dx * k * AO_STEP_TEXELS;
      let qy = sy + dy * k * AO_STEP_TEXELS;
      qx = qx < 0 ? 0 : qx >= W ? W - 1 : qx;
      qy = qy < 0 ? 0 : qy >= H ? H - 1 : qy;
      const v = (field[qy * W + qx] - h0) * AO_INV_DIST[d * AO_STEPS + k - 1];
      if (v > best) best = v;
    }
    occ += best > AO_SLOPE_CAP ? AO_SLOPE_CAP : best;
  }
  const ao = 1 - (0.5 * occ) / 12;
  return clampByte((ao < AO_MIN ? AO_MIN : ao) * 255);
}

function shadowByte(field: Float64Array, receiver: Float64Array, W: number, H: number, sx: number, sy: number, fieldMax: number): number {
  const h0 = receiver[sy * W + sx];
  let s = field[sy * W + sx];
  for (let i = 1; h0 + SHADOW_DROP_PER_STEP * i < fieldMax; i++) {
    const qx = sx + SUN_STEP.dx * i;
    const qy = sy + SUN_STEP.dy * i;
    if (qx < 0 || qy < 0 || qx >= W || qy >= H) break;
    const v = field[qy * W + qx] - SHADOW_DROP_PER_STEP * i;
    if (v > s) s = v;
  }
  if (s - h0 < SHADOW_EPS) return 0;
  return Math.max(1, clampByte((s / SHADOW_RANGE) * 255));
}

/** Sommets du réseau de la variation (une tuile de pas), hachés une fois : (mw + 1) × (mh + 1) valeurs dans [0, 1]. */
function variationCorners(salt: number, mw: number, mh: number): Float64Array {
  const c = new Float64Array((mw + 1) * (mh + 1));
  for (let y = 0; y <= mh; y++) for (let x = 0; x <= mw; x++) c[y * (mw + 1) + x] = hashTile(x, y, salt) / 4294967295;
  return c;
}

/** Valeur lisse sur le réseau d'une tuile (sommets hachés), plus un grain par texel. */
function variationByte(salt: number, corners: Float64Array, mw: number, sx: number, sy: number): number {
  const gx = (sx + 0.5) / BOARD_SUB;
  const gy = (sy + 0.5) / BOARD_SUB;
  const ix = Math.floor(gx);
  const iy = Math.floor(gy);
  const fx = gx - ix;
  const fy = gy - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const cw = mw + 1;
  const c00 = corners[iy * cw + ix];
  const c10 = corners[iy * cw + ix + 1];
  const c01 = corners[(iy + 1) * cw + ix];
  const c11 = corners[(iy + 1) * cw + ix + 1];
  const top = c00 + (c10 - c00) * ux;
  const bottom = c01 + (c11 - c01) * ux;
  const smooth = top + (bottom - top) * uy;
  const grain = hashTile(sx, sy, salt ^ 0x5bd1e995) / 4294967295;
  return clampByte((0.75 * smooth + 0.25 * grain) * 255);
}

/** Écrit les quatre canaux de `surface` au texel (sx, sy) à partir des poids des tuiles. */
function writeSurfaceTexel(out: Uint8Array, W: number, sx: number, sy: number, tileWeights: Float64Array[], mw: number, mh: number, salt: number, corners: Float64Array): void {
  // Interpolation bilinéaire des poids entre centres de tuiles (centres aux entiers), bornée au bord.
  const gx = Math.min(mw - 1, Math.max(0, (sx + 0.5) / BOARD_SUB - 0.5));
  const gy = Math.min(mh - 1, Math.max(0, (sy + 0.5) / BOARD_SUB - 0.5));
  const x0 = Math.min(mw - 1, Math.floor(gx));
  const y0 = Math.min(mh - 1, Math.floor(gy));
  const x1 = Math.min(mw - 1, x0 + 1);
  const y1 = Math.min(mh - 1, y0 + 1);
  const u = gx - x0;
  const v = gy - y0;
  const a = tileWeights[y0 * mw + x0];
  const b = tileWeights[y0 * mw + x1];
  const c = tileWeights[y1 * mw + x0];
  const d = tileWeights[y1 * mw + x1];
  let i0 = -1;
  let i1 = -1;
  let w0 = -1;
  let w1 = -1;
  for (let l = 0; l < GROUND_LAYER_COUNT; l++) {
    const w = (1 - v) * ((1 - u) * a[l] + u * b[l]) + v * ((1 - u) * c[l] + u * d[l]);
    if (w > w0) { i1 = i0; w1 = w0; i0 = l; w0 = w; }
    else if (w > w1) { i1 = l; w1 = w; }
  }
  // Deux couches au plus ; si la seconde est nulle, B = A et le poids de A vaut 255.
  if (w1 <= 0) { i1 = i0; w1 = 0; }
  const o = 4 * (sy * W + sx);
  out[o] = i0;
  out[o + 1] = i1;
  out[o + 2] = w1 <= 0 ? 255 : clampByte((255 * w0) / (w0 + w1));
  out[o + 3] = variationByte(salt, corners, mw, sx, sy);
}

// ---------------------------------------------------------------------------------------------------------
// Canaux globaux : rivage et chemin

const isFluidTile = (t: GeneratedMap['tiles'][number][number]) => t.isWater || t.fluid !== 'NONE';

/** Masque fluide (eau, gué ou lave) par texel. */
export function fluidMask(map: Pick<GeneratedMap, 'width' | 'height' | 'tiles'>): Uint8Array {
  const W = map.width * BOARD_SUB;
  const H = map.height * BOARD_SUB;
  const m = new Uint8Array(W * H);
  for (let sy = 0; sy < H; sy++) for (let sx = 0; sx < W; sx++) m[sy * W + sx] = isFluidTile(map.tiles[Math.floor(sy / BOARD_SUB)][Math.floor(sx / BOARD_SUB)]) ? 1 : 0;
  return m;
}

/**
 * Octet de distance signée : 128 + min(d_dedans, 127) − min(d_dehors, 128), d = distance euclidienne arrondie,
 * en texels, du centre du texel au centre du texel le plus proche de l'autre nature (≥ 1). Le rivage tombe entre
 * 127 et 129, à 128 en filtrage bilinéaire. 1 octet = 1 texel = 0,25 tuile ; portée ±32 tuiles.
 */
export function shoreByte(inside: boolean, squaredDistance: number): number {
  if (squaredDistance >= DISTANCE_INF) return inside ? 255 : 0;
  const d = Math.round(Math.sqrt(squaredDistance));
  return inside ? SHORE_ZERO + Math.min(d, 127) : SHORE_ZERO - Math.min(d, 128);
}

function writeShore(map: BoardMap, overlay: Uint8Array): void {
  const W = map.width * BOARD_SUB;
  const H = map.height * BOARD_SUB;
  const mask = fluidMask(map);
  const toDry = squaredDistanceTo(mask, W, H, 0);
  const toFluid = squaredDistanceTo(mask, W, H, 1);
  for (let i = 0; i < W * H; i++) overlay[4 * i + 3] = mask[i] ? shoreByte(true, toDry[i]) : shoreByte(false, toFluid[i]);
}

/**
 * Masque de chemin et de lisibilité (`overlay.B`), monotone pour rester juste en filtrage bilinéaire :
 * chemin = tuiles `RESERVED.PATH | SPAWN` suréchantillonnées, dilatées d'un texel puis floutées par une boîte
 * 3×3, sur 0…170 (toute tuile du squelette vaut 170 sur ses 16 texels, SOL-1) ; points clés (empreinte du spawn,
 * objectif et son liseré, ancre 2×2 de chaque sortie) : 255.
 */
function writePath(map: BoardMap, overlay: Uint8Array): void {
  const W = map.width * BOARD_SUB;
  const H = map.height * BOARD_SUB;
  const raw = new Uint8Array(W * H);
  for (let sy = 0; sy < H; sy++) {
    for (let sx = 0; sx < W; sx++) {
      const r = map.reserved[Math.floor(sy / BOARD_SUB)][Math.floor(sx / BOARD_SUB)];
      raw[sy * W + sx] = r & (RESERVED.PATH | RESERVED.SPAWN) ? 1 : 0;
    }
  }
  const dilated = new Uint8Array(W * H);
  const blurred = new Uint8Array(W * H);
  for (const [src, dst, op] of [[raw, dilated, 'max'], [dilated, blurred, 'mean']] as const) {
    for (let sy = 0; sy < H; sy++) {
      for (let sx = 0; sx < W; sx++) {
        let acc = 0;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const qx = Math.min(W - 1, Math.max(0, sx + dx));
            const qy = Math.min(H - 1, Math.max(0, sy + dy));
            const v = src[qy * W + qx];
            acc = op === 'max' ? Math.max(acc, v) : acc + v;
          }
        }
        dst[sy * W + sx] = op === 'max' ? acc : clampByte((acc * PATH_LEVEL) / 9);
      }
    }
  }
  const key = new Uint8Array(map.width * map.height);
  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) if (map.reserved[y][x] & (RESERVED.SPAWN | RESERVED.OBJECTIVE)) key[y * map.width + x] = 1;
  }
  for (const e of map.exits) {
    for (let dy = 0; dy < 2; dy++) {
      for (let dx = 0; dx < 2; dx++) {
        const x = e.anchor.x + dx;
        const y = e.anchor.y + dy;
        if (x >= 0 && y >= 0 && x < map.width && y < map.height) key[y * map.width + x] = 1;
      }
    }
  }
  for (let sy = 0; sy < H; sy++) {
    for (let sx = 0; sx < W; sx++) {
      const i = sy * W + sx;
      overlay[4 * i + 2] = key[Math.floor(sy / BOARD_SUB) * map.width + Math.floor(sx / BOARD_SUB)] ? KEY_LEVEL : blurred[i];
    }
  }
}

// ---------------------------------------------------------------------------------------------------------
// Lumière

export interface BoardLightSource {
  /** `lava` : tuile de lave ; `kit` : pièce du kit étiquetée `light` (feu de camp, torche, lanterne…). */
  kind: 'lava' | 'kit';
  /** Centre, en coordonnées de tuile (centres aux entiers ; centre de l'empreinte pour une pièce). */
  x: number;
  y: number;
  r: number;
  g: number;
  b: number;
  /** Rayon en tuiles. */
  radius: number;
  intensity: number;
  /** Pièce source (`kind === 'kit'`). */
  pieceId?: string;
}

/**
 * Sources de lumière fixes que la carte contient : chaque tuile de lave, puis chaque pose d'une pièce du kit qui porte
 * une lumière (`PieceDef.light`, étiquette `light` du manifeste : `gen.campfire`, `dgn.torch.lit`,
 * `hlw.lantern.standing`, `gen.gatepost.fence`), au centre de son empreinte. Rayon et intensité : réglages prudents
 * du manifeste (`tools/kit/pieces.mjs`, `LIGHTS`), à juger sur capture.
 */
export function boardLightSources(map: Pick<GeneratedMap, 'width' | 'height' | 'tiles'> & Partial<Pick<GeneratedMap, 'placements'>>): BoardLightSource[] {
  const out: BoardLightSource[] = [];
  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      if (map.tiles[y][x].fluid === 'LAVA') out.push({ kind: 'lava', x, y, ...LAVA_LIGHT });
    }
  }
  for (const p of map.placements ?? []) {
    const def = kitPiece(p.pieceId);
    if (!def?.light) continue;
    const { w, h } = rotatedSize(def, p.rot);
    out.push({ kind: 'kit', x: p.x + (w - 1) / 2, y: p.y + (h - 1) / 2, ...def.light, pieceId: p.pieceId });
  }
  return out;
}

/** Une pose porte-t-elle une lumière (`boardLight` à renvoyer au GPU après son ajout ou son retrait) ? */
export const emitsLight = (p: Pick<Placement, 'pieceId'>) => kitPiece(p.pieceId)?.light !== undefined;

function writeLight(map: BoardMap, light: Uint8Array): void {
  const LW = map.width * LIGHT_SUB;
  const LH = map.height * LIGHT_SUB;
  const acc = new Float64Array(LW * LH * 3);
  for (const s of boardLightSources(map)) {
    const reach = Math.ceil(s.radius * LIGHT_SUB) + 1;
    const cx = (s.x + 0.5) * LIGHT_SUB;
    const cy = (s.y + 0.5) * LIGHT_SUB;
    for (let ly = Math.max(0, Math.floor(cy) - reach); ly <= Math.min(LH - 1, Math.floor(cy) + reach); ly++) {
      for (let lx = Math.max(0, Math.floor(cx) - reach); lx <= Math.min(LW - 1, Math.floor(cx) + reach); lx++) {
        const dx = (lx + 0.5 - cx) / LIGHT_SUB;
        const dy = (ly + 0.5 - cy) / LIGHT_SUB;
        const d2 = (dx * dx + dy * dy) / (s.radius * s.radius);
        if (d2 >= 1) continue;
        const k = s.intensity * (1 - d2) * (1 - d2);
        const i = 3 * (ly * LW + lx);
        acc[i] += s.r * k;
        acc[i + 1] += s.g * k;
        acc[i + 2] += s.b * k;
      }
    }
  }
  for (let i = 0; i < LW * LH; i++) {
    light[4 * i] = clampByte(acc[3 * i] * 255);
    light[4 * i + 1] = clampByte(acc[3 * i + 1] * 255);
    light[4 * i + 2] = clampByte(acc[3 * i + 2] * 255);
    light[4 * i + 3] = 0;
  }
}

// ---------------------------------------------------------------------------------------------------------
// API

function fieldRange(f: Float64Array): { min: number; max: number } {
  let min = Infinity;
  let max = -Infinity;
  for (let i = 0; i < f.length; i++) {
    if (f[i] < min) min = f[i];
    if (f[i] > max) max = f[i];
  }
  return { min, max };
}

function tileWeightsOf(map: BoardMap): Float64Array[] {
  const ctx = layerContext(map);
  const out: Float64Array[] = [];
  for (let y = 0; y < map.height; y++) for (let x = 0; x < map.width; x++) out.push(tileLayerWeights(map, x, y, ctx));
  return out;
}

/**
 * Recalcule `surface` et les canaux R (AO) et G (ombre) d'`overlay` dans le rectangle de texels donné, à partir
 * des champs déjà rangés dans `maps.internal`. Ne connaît pas la portée d'une pose : `updateBoardMaps` l'élargit.
 */
export function recomputeTexelRect(maps: BoardMaps, map: BoardMap, rect: TexelRect, tileWeights: Float64Array[] = tileWeightsOf(map)): void {
  const { width: W, height: H, internal } = maps;
  const x0 = Math.max(0, rect.x0);
  const y0 = Math.max(0, rect.y0);
  const x1 = Math.min(W - 1, rect.x1);
  const y1 = Math.min(H - 1, rect.y1);
  const corners = variationCorners(internal.salt, map.width, map.height);
  for (let sy = y0; sy <= y1; sy++) {
    for (let sx = x0; sx <= x1; sx++) {
      writeSurfaceTexel(maps.surface, W, sx, sy, tileWeights, map.width, map.height, internal.salt, corners);
      const o = 4 * (sy * W + sx);
      maps.overlay[o] = aoByte(internal.aoField, W, H, sx, sy);
      maps.overlay[o + 1] = shadowByte(internal.shadowField, internal.receiverField, W, H, sx, sy, internal.shadowMax);
    }
  }
}

/** Les quatre cartes de plateau d'une carte générée. Pur : la carte n'est pas modifiée. */
export function computeBoardMaps(map: BoardMap, options: BoardMapsOptions = {}): BoardMaps {
  const opts = options.surface ?? DEFAULT_SURFACE_OPTIONS;
  const stream = requireStream(options.ambiance ?? ambianceStream(`${map.seed}:${map.chunkX},${map.chunkY}`), 'ambiance');
  const salt = stream.nextUint32();
  const W = map.width * BOARD_SUB;
  const H = map.height * BOARD_SUB;
  const { ao, shadow, receiver } = buildFields(map, opts);
  const range = fieldRange(shadow);
  const maps: BoardMaps = {
    width: W,
    height: H,
    lightWidth: map.width * LIGHT_SUB,
    lightHeight: map.height * LIGHT_SUB,
    surface: new Uint8Array(W * H * 4),
    overlay: new Uint8Array(W * H * 4),
    groundState: new Uint8Array(W * H * 4),
    boardLight: new Uint8Array(map.width * LIGHT_SUB * map.height * LIGHT_SUB * 4),
    internal: { options: opts, salt, aoField: ao, shadowField: shadow, receiverField: receiver, shadowMin: range.min, shadowMax: range.max }
  };
  recomputeTexelRect(maps, map, { x0: 0, y0: 0, x1: W - 1, y1: H - 1 });
  writePath(map, maps.overlay);
  writeShore(map, maps.overlay);
  writeLight(map, maps.boardLight);
  return maps;
}

/**
 * Rectangle de texels touché par un changement d'occultation dans `tiles` : AO, 12 texels autour ; ombre, vers
 * le sud-ouest (opposé au soleil), jusqu'à 2·(hauteur max − hauteur min) pas, avant et après le changement.
 */
export function dirtyTexelRect(tiles: TileRect, heightSpan: number, W: number, H: number): TexelRect {
  const ao = AO_STEPS * AO_STEP_TEXELS;
  const sh = Math.ceil(heightSpan / SHADOW_DROP_PER_STEP) + 1;
  return {
    x0: Math.max(0, tiles.x0 * BOARD_SUB - Math.max(ao, sh)),
    y0: Math.max(0, tiles.y0 * BOARD_SUB - ao),
    x1: Math.min(W - 1, tiles.x1 * BOARD_SUB + BOARD_SUB - 1 + ao),
    y1: Math.min(H - 1, tiles.y1 * BOARD_SUB + BOARD_SUB - 1 + Math.max(ao, sh))
  };
}

/**
 * OMB-1 — remise à jour après l'ajout ou le retrait d'une pose (ou d'un prop de semis) couvrant `tiles`. `map`
 * est la carte APRÈS le changement. Reconstruit le champ d'occultation (peu coûteux), puis recalcule les texels
 * du rectangle sale (cartes `surface` et `overlay`), renvoyé pour `engine.updateTextureData`. Rivage, chemin et état
 * du sol ne dépendent pas des poses et ne sont pas touchés. `boardLight` est réécrite en entier, parce qu'une pose
 * peut porter une lumière (`emitsLight`) : le rendu la renvoie au GPU quand la pose ajoutée ou retirée en porte une.
 * Résultat : octet pour octet celui de `computeBoardMaps(map)`.
 */
export function updateBoardMaps(maps: BoardMaps, map: BoardMap, tiles: TileRect): TexelRect {
  const { ao, shadow, receiver } = buildFields(map, maps.internal.options);
  const before = { min: maps.internal.shadowMin, max: maps.internal.shadowMax };
  const after = fieldRange(shadow);
  const span = Math.max(before.max, after.max) - Math.min(before.min, after.min);
  maps.internal.aoField = ao;
  maps.internal.shadowField = shadow;
  maps.internal.receiverField = receiver;
  maps.internal.shadowMin = after.min;
  maps.internal.shadowMax = after.max;
  const rect = dirtyTexelRect(tiles, span, maps.width, maps.height);
  recomputeTexelRect(maps, map, rect);
  // Les pièces du kit peuvent porter une lumière : `boardLight` est réécrite en entier (144×80 texels, peu coûteux),
  // octet pour octet comme un calcul complet.
  writeLight(map, maps.boardLight);
  return rect;
}

/** Poids décodés d'un texel de `surface` : couche A, couche B et leurs poids, de somme 1 (SOL-1). */
export function decodeSurfaceTexel(surface: Uint8Array, i: number): { a: number; b: number; wa: number; wb: number } {
  const wa = surface[4 * i + 2] / 255;
  return { a: surface[4 * i], b: surface[4 * i + 1], wa, wb: 1 - wa };
}
