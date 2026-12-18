/**
 * [SPEC-DRS-003] Gabarits de site par thème (données). Chaque gabarit n'utilise qu'un sous-ensemble du
 * kit : l'union des six thèmes tient en 35 maillages sources (budget VIS-2 par construction).
 */
import type { RoomPOIType } from '../../types';
import { FAMILIES, EnclosureSpec } from './enclosure';

export type ThemeId = 'camp' | 'ruin' | 'sanctuary' | 'village' | 'outpost' | 'wild';

/** Règle de position d'une dépendance ou d'un prop. */
export type PlaceRule =
  | 'north'    // moitié nord, près de l'ancre
  | 'ring'     // cercle autour de l'ancre (distance 2 à 3), pièces écartées les unes des autres
  | 'wall'     // contre une pièce de mur ou un prop déjà posé (dans la salle)
  | 'any';     // n'importe où dans la salle

export interface StageSpec {
  pieces: string[];
  count: [number, number];
  rule: PlaceRule;
}

export interface ClusterSpec {
  pieces: string[];
  /** Nombre d'amas, et nombre de pièces par amas. */
  clusters: [number, number];
  size: [number, number];
}

export interface AmbientSpec {
  pieces: string[];
  count: [number, number];
  /** `gate` : contre un poteau de porte, côté salle ; `center` : près du centre ; `any` : n'importe où. */
  rule: 'gate' | 'center' | 'any';
}

export interface Theme {
  id: ThemeId;
  /** Ancres essayées dans l'ordre (la première qui passe). */
  anchors: string[];
  deps: StageSpec[];
  enclosure?: EnclosureSpec;
  clusters?: ClusterSpec;
  /** Props hauts ou isolés (bannières, colonnes) posés contre les murs ou les amas. */
  accents?: StageSpec;
  ambient: AmbientSpec[];
  /** Minimums du gabarit complet. */
  minDeps: number;
  minProps: number;
}

const BARRELS = ['dgn.barrel.small', 'dgn.box.small'];

export const THEMES: Record<ThemeId, Theme> = {
  camp: {
    id: 'camp',
    anchors: ['gen.tent.large', 'gen.tent', 'gen.campfire'],
    deps: [
      { pieces: ['gen.totem'], count: [1, 1], rule: 'north' },
      { pieces: ['gen.tent', 'gen.shelter'], count: [1, 2], rule: 'north' }
    ],
    enclosure: { family: FAMILIES.palisade },
    clusters: { pieces: BARRELS, clusters: [2, 3], size: [2, 4] },
    accents: { pieces: ['gen.banner'], count: [1, 2], rule: 'wall' },
    ambient: [
      { pieces: ['gen.campfire'], count: [1, 1], rule: 'center' },
      { pieces: ['dgn.torch.lit'], count: [1, 2], rule: 'gate' }
    ],
    minDeps: 1,
    minProps: 2
  },
  ruin: {
    id: 'ruin',
    anchors: ['dgn.chest', 'dgn.rubble'],
    deps: [
      { pieces: ['dgn.rubble'], count: [1, 1], rule: 'any' },
      { pieces: ['gen.column.full'], count: [1, 2], rule: 'north' },
      { pieces: ['gen.column.broken'], count: [1, 1], rule: 'any' }
    ],
    enclosure: { family: FAMILIES.ruin, fragments: { length: [5, 9], gap: [1, 1] } },
    clusters: { pieces: ['gen.column.broken', 'gen.column.broken', 'gen.rock.medium'], clusters: [1, 2], size: [2, 3] },
    accents: { pieces: ['gen.column.full', 'gen.column.broken'], count: [1, 2], rule: 'wall' },
    ambient: [
      { pieces: ['gen.rock'], count: [2, 4], rule: 'any' },
      { pieces: ['dgn.torch.lit'], count: [0, 1], rule: 'gate' }
    ],
    minDeps: 1,
    minProps: 1
  },
  sanctuary: {
    id: 'sanctuary',
    anchors: ['hlw.shrine', 'gen.altar', 'gen.stele'],
    deps: [
      { pieces: ['gen.stele'], count: [3, 5], rule: 'ring' },
      { pieces: ['gen.column.full'], count: [0, 2], rule: 'ring' }
    ],
    enclosure: { family: FAMILIES.fence },
    clusters: { pieces: ['hlw.gravestone'], clusters: [1, 2], size: [1, 2] },
    ambient: [{ pieces: ['hlw.lantern.standing'], count: [2, 3], rule: 'gate' }],
    minDeps: 2,
    minProps: 1
  },
  village: {
    id: 'village',
    anchors: ['hex.house.small', 'gen.house.3', 'dgn.chest'],
    deps: [{ pieces: ['gen.tower'], count: [0, 1], rule: 'north' }],
    enclosure: { family: FAMILIES.stone, fragments: { length: [6, 12], gap: [2, 2] } },
    clusters: { pieces: [...BARRELS, 'hlw.bench'], clusters: [1, 2], size: [2, 3] },
    ambient: [{ pieces: ['hlw.lantern.standing'], count: [1, 3], rule: 'gate' }],
    minDeps: 0,
    minProps: 1
  },
  outpost: {
    id: 'outpost',
    anchors: ['gen.campfire', 'gen.tent'],
    deps: [],
    clusters: { pieces: BARRELS, clusters: [1, 1], size: [2, 3] },
    accents: { pieces: ['gen.banner'], count: [1, 1], rule: 'wall' },
    ambient: [],
    minDeps: 0,
    minProps: 2
  },
  wild: {
    id: 'wild',
    anchors: ['gen.stele', 'dgn.rubble'],
    deps: [
      { pieces: ['hlw.tree.dead'], count: [1, 2], rule: 'north' },
      { pieces: ['gen.rock.large', 'gen.rock.medium'], count: [1, 3], rule: 'any' }
    ],
    ambient: [{ pieces: ['gen.rock'], count: [1, 3], rule: 'any' }],
    minDeps: 1,
    minProps: 0
  }
};

export function themeOf(poi: RoomPOIType): ThemeId {
  switch (poi) {
    case 'ROOM_MONSTER_LAIR': return 'camp';
    case 'ROOM_TREASURE_VAULT': return 'ruin';
    case 'ROOM_ANCIENT_SANCTUARY': return 'sanctuary';
    case 'ROOM_WORKSHOP_CAMP': return 'village';
    case 'ROOM_SPAWN': return 'outpost';
    case 'ROOM_CATACLYSM_EPICENTER':
    case 'ROOM_AMBUSH_GLADE':
    default: return 'wild';
  }
}

/** Toutes les pièces que le générateur peut poser (sous-ensemble du kit). */
export function themePieces(): string[] {
  const ids = new Set<string>();
  for (const t of Object.values(THEMES)) {
    t.anchors.forEach(i => ids.add(i));
    t.deps.forEach(d => d.pieces.forEach(i => ids.add(i)));
    t.clusters?.pieces.forEach(i => ids.add(i));
    t.accents?.pieces.forEach(i => ids.add(i));
    t.ambient.forEach(a => a.pieces.forEach(i => ids.add(i)));
    if (t.enclosure) Object.values(t.enclosure.family).forEach(i => ids.add(i));
  }
  return [...ids].sort();
}
