/**
 * Jalon H3 — pièces synthétiques et « habilleur aléatoire » partagés par
 * `dressing-engine.test.ts` et la sonde `tools/probes/dressing-stress.ts`.
 * Aucune pièce du vrai kit : seules comptent empreinte, masque, hauteur, support et relief.
 */
import { PRNG } from '../math/prng';
import type { PathCell, PieceDef, Placement, Rot, SupportKind } from '../dressing/types';
import { MAP_CONFIG } from '../types';

function piece(
  id: string,
  w: number,
  h: number,
  pathMask: PathCell[],
  extra: { height?: number; halo?: number; support?: SupportKind[]; maxRelief?: number } = {}
): PieceDef {
  return {
    id,
    footprint: { w, h },
    pathMask,
    noBuildHalo: extra.halo ?? 0,
    height: extra.height ?? 1,
    sink: 0,
    sockets: { n: 'none', e: 'none', s: 'none', w: 'none' },
    support: extra.support ?? ['dry'],
    maxRelief: extra.maxRelief ?? 0.5,
    tris: 100,
    tags: ['test']
  };
}

/** Bloc 1×1. */
export const BLOCK = piece('test.block', 1, 1, [1], { height: 0.8 });
/** Bâtiment 3×3 plein, liseré non constructible d'une tuile. */
export const BUILDING = piece('test.building', 3, 3, [1, 1, 1, 1, 1, 1, 1, 1, 1], { height: 1.2, halo: 1 });
/** Segment de mur 2×1, tolérance de relief serrée (témoin de la règle de dénivelé). */
export const WALL = piece('test.wall', 2, 1, [1, 1], { height: 1, maxRelief: 0.2 });
/** Portail 3×1 du brief : un seul passage obligé entre deux poteaux (infranchissable pour un héros 2×2). */
export const PORTAL3 = piece('test.portal3', 3, 1, [1, 2, 1], { height: 1 });
/** Portail 5×1 : porte de 3 tuiles entre deux poteaux, la forme retenue par le plan. */
export const PORTAL5 = piece('test.portal5', 5, 1, [1, 2, 2, 2, 1], { height: 1 });
/** Pièce basse (sous le plafond d'occultation). */
export const LOW = piece('test.low', 1, 1, [1], { height: 0.5 });
/** Pièce haute 2×2 (au-dessus du plafond d'occultation : ombre de 4,5 tuiles). */
export const HIGH = piece('test.high', 2, 2, [1, 1, 1, 1], { height: 3 });
/** Pièce de rive 2×1. */
export const SHORE = piece('test.shore', 2, 1, [1, 1], { height: 0.6, support: ['shore'] });
/** Tapis 1×1 entièrement libre (cellule 0) : posable sur le squelette. */
export const RUG = piece('test.rug', 1, 1, [0], { height: 0.05 });
/** Pièce qui accepte tout support (témoin : lave et falaise restent refusées). */
export const ANYWHERE = piece('test.anywhere', 1, 1, [1], { height: 0.5, support: ['dry', 'shore', 'water'], maxRelief: 10 });

export const TEST_CATALOGUE: PieceDef[] = [BLOCK, BUILDING, WALL, PORTAL3, PORTAL5, LOW, HIGH, SHORE, RUG, ANYWHERE];

/** Pièces tirées par l'habilleur aléatoire (le tapis, toujours posable, gonflerait le compte des poses). */
export const DRESSER_PIECES: PieceDef[] = [BLOCK, BUILDING, WALL, PORTAL3, PORTAL5, LOW, HIGH, SHORE];

/**
 * Densité de tirages : 80 tentatives sur l'ancien plateau 54×30 (1 620 tuiles), calibrage d'origine des témoins.
 * Sur le plateau par défaut, le nombre suit la surface (même densité par tuile) : 142 sur 72×40.
 */
export const REFERENCE_TILES = 54 * 30;
const scaleToBoard = (n: number) => Math.round((n * MAP_CONFIG.WIDTH * MAP_CONFIG.HEIGHT) / REFERENCE_TILES);
export const DRESSER_ATTEMPTS = scaleToBoard(80);

/**
 * Tirages de l'habilleur aléatoire : pièce, rotation et position quelconques (débordements compris).
 * Ne dépend que de la graine de la carte : la même liste sert à la pose validée et à la pose directe.
 */
export function dresserDraws(seed: string, attempts = DRESSER_ATTEMPTS, pieces: readonly PieceDef[] = DRESSER_PIECES): Placement[] {
  const prng = new PRNG(`dress:${seed}`);
  const draws: Placement[] = [];
  for (let i = 0; i < attempts; i++) {
    const def = prng.pick(pieces);
    const rot = prng.rangeInt(0, 3) as Rot;
    const x = prng.rangeInt(-2, MAP_CONFIG.WIDTH);
    const y = prng.rangeInt(-2, MAP_CONFIG.HEIGHT);
    draws.push({ pieceId: def.id, x, y, rot, variant: 0 });
  }
  return draws;
}

/** Jalon H5 — habilleur aléatoire sur le kit réel : tentatives par carte (témoin `kit-engine.test.ts` et sonde). */
export const KIT_DRESSER_ATTEMPTS = scaleToBoard(150); // 150 sur 54×30, 267 sur 72×40

/** Tirages de l'habilleur aléatoire sur un catalogue réel (même loi que `dresserDraws`, graine distincte). */
export function kitDraws(seed: string, pieces: readonly PieceDef[], attempts = KIT_DRESSER_ATTEMPTS): Placement[] {
  return dresserDraws(`kit:${seed}`, attempts, pieces);
}
