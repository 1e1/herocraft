/**
 * [SPEC-DRS-003] Gabarits de site par thème (données), v1.1 : deux variantes par thème fort, tirées par la
 * sous-graine de la salle. Le budget de 35 maillages sources par carte compte le semis (≈ 10 maillages) ET
 * les poses : les gabarits partagent leurs pièces (pierre pour la ruine et le village, tonneaux, colonnes et
 * rochers du semis) et la liste des maillages permis est fixée d'avance par carte (`index.ts`).
 */
import type { RoomPOIType } from '../../types';
import { FAMILIES, EnclosureSpec } from './enclosure';

export type ThemeId = 'camp' | 'ruin' | 'sanctuary' | 'village' | 'outpost' | 'wild';

/** Règle de position d'une dépendance ou d'un prop. */
export type PlaceRule =
  | 'near'      // près de l'ancre (distance ≤ 5, idéalement 2 à 3), plutôt au nord
  | 'ring'      // cercle autour de l'ancre (distance 2 à 4), pièces écartées les unes des autres
  | 'wall'      // contre une pièce de mur ou un prop déjà posé
  | 'objective' // autour de l'objectif (≤ 4 tuiles), au plus près de son liseré réservé (sans le toucher)
  | 'house'     // bâtiment adossé au côté nord : intégré à la ligne, juste derrière, sinon dans l'enceinte
  | 'alley'     // colonnade : deux rangées parallèles bordant l'allée qui part de la façade de l'ancre
  | 'any';      // n'importe où dans l'enceinte

export interface StageSpec {
  /** Pièces essayées pour chaque exemplaire (ordre mélangé par la sous-graine, la première qui passe). */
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

export interface Variant {
  /** `<thème>.<variante>`. */
  id: string;
  /** Ancres essayées dans l'ordre (la première qui passe). */
  anchors: string[];
  /** `north` : ancre haute au nord ; `objective` : autour de l'objectif. */
  anchorRule: 'north' | 'objective';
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

export interface Theme {
  id: ThemeId;
  variants: Variant[];
}

const BARRELS = ['dgn.barrel.small', 'dgn.box.small'];
const HOUSES = ['gen.house.2'];
/** v1.2 : grands bâtiments (3,1 et 4,5 de haut), tentés d'abord là où leur ombre ne couvre rien de protégé. */
const BIG_BUILDINGS = ['gen.tower', 'gen.house.3'];
const VILLAGE_ANCHORS = ['gen.cart', 'gen.stall', 'gen.well'];

export const THEMES: Record<ThemeId, Theme> = {
  camp: {
    id: 'camp',
    variants: [
      {
        // Camp fermé : palissade basse sur les quatre côtés (maquette V1-a), portes à bannière.
        id: 'camp.fort',
        anchors: ['gen.tent.large', 'gen.tent', 'gen.campfire'],
        anchorRule: 'north',
        deps: [{ pieces: ['gen.totem', 'gen.tent', 'gen.shelter'], count: [1, 2], rule: 'near' }],
        enclosure: { family: FAMILIES.palisade, kind: 'complete', sides: 'all', tallNorth: false, minCoverage: 0.5 },
        clusters: { pieces: BARRELS, clusters: [2, 3], size: [2, 4] },
        accents: { pieces: ['gen.banner'], count: [1, 2], rule: 'wall' },
        ambient: [
          { pieces: ['gen.campfire'], count: [1, 1], rule: 'center' },
          { pieces: ['hlw.lantern.standing'], count: [1, 2], rule: 'gate' }
        ],
        minDeps: 1,
        minProps: 2
      },
      {
        // Camp ouvert : tente ou feu, un abri et un totem autour, amas de tonneaux ; pas d'enceinte.
        id: 'camp.open',
        anchors: ['gen.tent', 'gen.campfire'],
        anchorRule: 'north',
        deps: [
          { pieces: ['gen.shelter', 'gen.tent'], count: [1, 1], rule: 'near' },
          { pieces: ['gen.totem'], count: [0, 1], rule: 'near' }
        ],
        clusters: { pieces: BARRELS, clusters: [2, 3], size: [2, 3] },
        accents: { pieces: ['gen.banner'], count: [1, 2], rule: 'wall' },
        ambient: [{ pieces: ['gen.campfire'], count: [1, 1], rule: 'center' }],
        minDeps: 1,
        minProps: 2
      }
    ]
  },
  ruin: {
    id: 'ruin',
    variants: [
      {
        // Cour murée : deux ou trois côtés en murs cassés, coffre et colonnes.
        id: 'ruin.court',
        anchors: ['dgn.chest', 'dgn.rubble'],
        anchorRule: 'north',
        deps: [
          { pieces: ['dgn.rubble'], count: [1, 1], rule: 'any' },
          { pieces: ['gen.column.full', 'gen.column.broken'], count: [1, 2], rule: 'near' }
        ],
        enclosure: { family: FAMILIES.ruin, kind: 'partial', sides: 'two-three', tallNorth: true, minCoverage: 0.5 },
        clusters: { pieces: ['gen.column.broken', 'gen.column.broken', 'gen.rock.medium'], clusters: [1, 2], size: [2, 3] },
        ambient: [{ pieces: ['hlw.lantern.standing'], count: [0, 1], rule: 'gate' }],
        minDeps: 1,
        minProps: 1
      },
      {
        // Colonnade : cercle de colonnes debout et brisées autour du coffre ; pas de mur.
        id: 'ruin.colonnade',
        anchors: ['dgn.chest', 'dgn.rubble'],
        anchorRule: 'north',
        deps: [{ pieces: ['gen.column.full', 'gen.column.broken'], count: [5, 7], rule: 'alley' }],
        clusters: { pieces: ['gen.rock.medium'], clusters: [1, 1], size: [2, 3] },
        ambient: [],
        minDeps: 4,
        minProps: 0
      }
    ]
  },
  sanctuary: {
    id: 'sanctuary',
    variants: [
      {
        // Sanctuaire clos : clôture sur les quatre côtés (haute au nord), stèles autour de l'autel.
        id: 'sanctuary.closed',
        anchors: ['hlw.shrine', 'gen.altar', 'gen.stele'],
        anchorRule: 'north',
        deps: [{ pieces: ['gen.stele'], count: [2, 4], rule: 'ring' }],
        enclosure: { family: FAMILIES.fence, kind: 'complete', sides: 'all', tallNorth: true, minCoverage: 0.5 },
        clusters: { pieces: ['hlw.gravestone'], clusters: [1, 2], size: [1, 2] },
        ambient: [{ pieces: ['hlw.lantern.standing'], count: [2, 3], rule: 'gate' }],
        minDeps: 2,
        minProps: 1
      },
      {
        // Cercle de stèles ouvert : autel au centre, cinq à sept stèles, tombes ; pas de clôture.
        id: 'sanctuary.circle',
        anchors: ['gen.altar', 'hlw.shrine', 'gen.stele'],
        anchorRule: 'north',
        deps: [{ pieces: ['gen.stele'], count: [5, 7], rule: 'ring' }],
        clusters: { pieces: ['hlw.gravestone'], clusters: [1, 2], size: [1, 2] },
        ambient: [{ pieces: ['hlw.lantern.standing'], count: [1, 2], rule: 'center' }],
        minDeps: 4,
        minProps: 0
      }
    ]
  },
  village: {
    id: 'village',
    variants: [
      {
        // Village à place : puits, étal, charrette autour de l'objectif ; maisons au nord si la place existe ;
        // mur de pierre bas au nord, avec ses amorces latérales.
        id: 'village.square',
        anchors: ['gen.stall', 'gen.cart', 'gen.well'],
        anchorRule: 'objective',
        deps: [
          { pieces: BIG_BUILDINGS, count: [1, 1], rule: 'house' },
          { pieces: HOUSES, count: [1, 2], rule: 'house' },
          { pieces: ['gen.well', 'gen.cart', 'gen.stall'], count: [1, 2], rule: 'objective' }
        ],
        enclosure: { family: FAMILIES.stone, kind: 'partial', sides: 'north-stubs', tallNorth: false, minCoverage: 0.5 },
        clusters: { pieces: BARRELS, clusters: [1, 2], size: [2, 3] },
        ambient: [{ pieces: ['hlw.lantern.standing'], count: [1, 3], rule: 'gate' }],
        minDeps: 1,
        minProps: 1
      },
      {
        // Hameau : maisons d'abord (là où elles tiennent), une charrette ou un étal près de l'objectif,
        // mur bas au nord avec ses amorces.
        id: 'village.hamlet',
        anchors: ['gen.cart', 'gen.stall', 'gen.well'],
        anchorRule: 'objective',
        deps: [
          { pieces: BIG_BUILDINGS, count: [1, 1], rule: 'house' },
          { pieces: HOUSES, count: [1, 3], rule: 'house' },
          { pieces: VILLAGE_ANCHORS, count: [1, 1], rule: 'objective' }
        ],
        enclosure: { family: FAMILIES.stone, kind: 'partial', sides: 'north-stubs', tallNorth: false, minCoverage: 0.5 },
        clusters: { pieces: BARRELS, clusters: [1, 2], size: [2, 3] },
        ambient: [{ pieces: ['hlw.lantern.standing'], count: [1, 2], rule: 'any' }],
        minDeps: 1,
        minProps: 1
      }
    ]
  },
  outpost: {
    id: 'outpost',
    variants: [
      {
        id: 'outpost',
        anchors: ['gen.campfire', 'gen.tent'],
        anchorRule: 'north',
        deps: [],
        clusters: { pieces: BARRELS, clusters: [1, 1], size: [2, 3] },
        accents: { pieces: ['gen.banner'], count: [1, 1], rule: 'wall' },
        ambient: [],
        minDeps: 0,
        minProps: 2
      }
    ]
  },
  wild: {
    id: 'wild',
    variants: [
      {
        id: 'wild',
        anchors: ['gen.stele', 'dgn.rubble'],
        anchorRule: 'north',
        deps: [
          { pieces: ['gen.column.broken', 'gen.rock.large'], count: [1, 2], rule: 'near' },
          { pieces: ['gen.rock.large', 'gen.rock.medium'], count: [1, 3], rule: 'any' }
        ],
        ambient: [],
        minDeps: 1,
        minProps: 0
      }
    ]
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

/** Pièces d'une variante. */
export function variantPieces(v: Variant): string[] {
  const ids = new Set<string>(v.anchors);
  v.deps.forEach(d => d.pieces.forEach(i => ids.add(i)));
  v.clusters?.pieces.forEach(i => ids.add(i));
  v.accents?.pieces.forEach(i => ids.add(i));
  v.ambient.forEach(a => a.pieces.forEach(i => ids.add(i)));
  if (v.enclosure) Object.values(v.enclosure.family).forEach(i => ids.add(i));
  return [...ids].sort();
}

/** Toutes les pièces que le générateur peut poser (sous-ensemble du kit, variantes `.tall` en plus). */
export function themePieces(): string[] {
  const ids = new Set<string>();
  for (const t of Object.values(THEMES)) for (const v of t.variants) variantPieces(v).forEach(i => ids.add(i));
  return [...ids].sort();
}
