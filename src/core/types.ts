/**
 * [SPEC-MAP-001] à [SPEC-BLD-002] Définition des types et constantes formelles.
 */

import type { Placement } from './dressing/types';
import { BOARD_PRESETS, DEFAULT_BOARD } from './generator/board';
import type { BoardLayout, BoardPresetName } from './generator/board';

export const MAP_CONFIG = {
  // [SPEC-MAP-001] Taille du plateau par défaut, dérivée de `DEFAULT_BOARD` (`large`). Le cœur lit
  // `map.width/height` ou les dimensions de ses grilles ; ces deux valeurs ne servent que de défaut.
  WIDTH: BOARD_PRESETS[DEFAULT_BOARD].width,   // [SPEC-MAP-001] 72 colonnes
  HEIGHT: BOARD_PRESETS[DEFAULT_BOARD].height, // [SPEC-MAP-001] 40 lignes
  TILE_SIZE_PX: 72,    // Taille native en pixels 4K
  HERO_SIZE: 2,        // [SPEC-MAP-003] Empreinte du héros 2x2
  WATER_LEVEL: 0.22,   // [SPEC-WAT-001] Niveau de la nappe (aucune tuile ne l'atteint au réglage par défaut)
  SHALLOW_WATER_MAX_DEPTH: 0.05, // [SPEC-WAT-001] Profondeur maximale d'un gué praticable
  CLIFF_THRESHOLD: 0.18 // [SPEC-NAV-001] Seuil de dénivelé critique falaise
} as const;

/**
 * [SPEC-NAV-004] Version du générateur : incrémentée quand une même graine peut donner une autre carte.
 * 4 : architecture v1.2 (cartes habillées changées ; avec `architecture: false`, carte identique à la version 3).
 * 5 : plateau par défaut `large` 72×40 (avec `board: 'actuel'`, carte identique à la version 4, numéro excepté).
 * 6 : hydrologie rebranchée, jalon A1 (lacs, profondeur variable, rivières orientées) ; toutes les cartes changent,
 *     `board: 'actuel'` et `architecture: false` compris.
 * 7 : architecture v1.3 (reprise du générateur pour 72×40 avec eau) ; cartes habillées changées, `board: 'actuel'`
 *     compris ; avec `architecture: false`, carte identique à la version 6.
 * 8 : lacs de forme naturelle (contour sinueux, tailles variées, profondeur selon la distance à la rive) ; toutes les
 *     cartes changent, `board: 'actuel'` et `architecture: false` compris.
 * 9 : relief organique accentué (`HEIGHT_SCALE` 3,8 → 4,75) et modules de mur de 2 tuiles sur pente douce ;
 *     les cartes habillées en organique changent ; en terrasses et avec `architecture: false`,
 *     carte identique à la version 8.
 */
export const GEN_VERSION = 9;

export interface Point { x: number; y: number; }

export type BiomeType = 'PLAINS' | 'FOREST' | 'HIGHLANDS' | 'SWAMP';

export type LithologyType = 
  | 'LITHO_GRANITE' 
  | 'LITHO_SANDSTONE' 
  | 'LITHO_ALLUVIUM' 
  | 'LITHO_VOLCANIC' 
  | 'LITHO_METEORIC';

export type CataclysmType = 'NONE' | 'CRATER' | 'VOLCANO' | 'RIFT';

export type RoomPOIType = 
  | 'ROOM_SPAWN' 
  | 'ROOM_TREASURE_VAULT' 
  | 'ROOM_MONSTER_LAIR' 
  | 'ROOM_ANCIENT_SANCTUARY' 
  | 'ROOM_WORKSHOP_CAMP' 
  | 'ROOM_CATACLYSM_EPICENTER' 
  | 'ROOM_AMBUSH_GLADE';

export type CorridorType = 
  | 'CORRIDOR_WINDING' 
  | 'CORRIDOR_PLAIN' 
  | 'CORRIDOR_GORGE' 
  | 'CORRIDOR_BRIDGE';

export type FluidType = 'NONE' | 'WATER' | 'LAVA';

export interface CataclysmFeature {
  type: CataclysmType;
  centerX: number;
  centerY: number;
  radius: number;
  intensity: number;
}

export interface FunctionalRoom {
  id: number;
  name: string;
  poi: RoomPOIType;
  centerX: number;
  centerY: number;
  radiusX: number;
  radiusY: number;
  type: 'SPAWN' | 'CAMP_SITE' | 'SANCTUARY' | 'WILD_CLEARING' | 'CATACLYSM_ZONE';
  /** [SPEC-TOP-004] Tuiles portant ce roomId (ordre ligne par ligne). */
  cells: Point[];
  /** [SPEC-TOP-004] Couronne : tuiles hors salle et hors couloir, 8-voisines d'une tuile de la salle. */
  rim: Point[];
  /**
   * [SPEC-DRS-003] Niveau d'habillage atteint par la salle : gabarit complet, gabarit réduit (sans
   * enceinte) ou salle nue. Absent quand le générateur d'architecture est désactivé.
   */
  dressing?: RoomDressingLevel;
}

/** [SPEC-DRS-003] Niveau atteint par la chaîne de repli d'une salle. */
export type RoomDressingLevel = 'full' | 'reduced' | 'bare';

/** [SPEC-DRS-003] Compte rendu du générateur d'architecture (absent quand il est désactivé). */
export interface ArchitectureReport {
  /** Appels à `DressingSession.tryPlace`. */
  attempts: number;
  /** Poses refusées par le moteur, par raison. */
  refusals: Record<string, number>;
  /**
   * Passes d'habillage : 1, plus une par régénération rendant leurs anciens props aux salles restées
   * nues (les props retirés avant le squelette doivent y revenir).
   */
  passes: number;
  /** Durée des étapes 9 à 15 (marchabilité, spawn, sorties, squelette, habillage), toutes passes, en ms. */
  durationMs: number;
  /**
   * Par salle (dernière passe) : thème, variante de gabarit tirée par la sous-graine, nature de son enceinte
   * (`complete` : quatre côtés ; `partial` : côtés choisis ; `none`), niveau atteint et étape qui a fait
   * échouer chaque gabarit essayé.
   */
  rooms: {
    id: number; theme: string; variant: string; enclosure: 'complete' | 'partial' | 'none'; level: RoomDressingLevel; failures: string[];
    /**
     * v1.3 — rectangle d'enceinte retenu (ligne d'enceinte = son pourtour), choisi sur la carte avant habillage ;
     * l'oracle le relit ici (le choix lit le semis, que les poses modifient).
     */
    rect: { x0: number; y0: number; x1: number; y1: number };
  }[];
  /**
   * v1.2 — recoins morts tolérés par le moteur (`pocketTolerance`) dans la dernière passe : ancres 2×2
   * (indices y·W + x) de chaque recoin isolé par une pose validée.
   */
  deadPockets: number[][];
}

/** [SPEC-TOP-004] Embouchure : cellules du couloir 4-voisines d'une tuile de la salle. */
export interface CorridorMouth {
  roomId: number;
  cells: Point[];
}

/** [SPEC-TOP-004] Couloir gravé entre deux salles. */
export interface Corridor {
  id: number;
  type: CorridorType;
  fromRoomId: number;
  toRoomId: number;
  /** Largeur nominale du tracé en tuiles (3, ou 5 pour CORRIDOR_PLAIN). */
  width: number;
  /** Tuiles gravées pour ce couloir, hors tuiles de salle (ordre ligne par ligne). */
  cells: Point[];
  /** Une embouchure par salle reliée : [fromRoomId, toRoomId]. */
  mouths: CorridorMouth[];
}

export type PropType = 
  | 'TREE_DECIDUOUS' 
  | 'TREE_PINE' 
  | 'TREE_AUTUMN'
  | 'BOULDER' 
  | 'RUIN_COLUMN' 
  | 'CAMP_FIRE_SITE' 
  | 'FLOWER_CLUSTER'
  | 'REEDS'
  // Nouveaux props interactifs et destructibles [SPEC-PRP-001]
  | 'BARREL'
  | 'CRATE'
  | 'TREASURE_CHEST'
  | 'RUNIC_ALTAR'
  | 'ORE_VEIN_IRON'
  | 'ORE_VEIN_GOLD'
  | 'MONSTER_BARRICADE'
  | 'MONSTER_TOTEM';

export interface TileData {
  x: number;
  y: number;
  elevation: number;       // [SPEC-GEO-004] Hauteur continue [0, 1]
  stepLevel: number;       // [SPEC-GEO-004] Palier discret [0, 7]
  temperature: number;     // [0, 1]
  moisture: number;        // [0, 1]
  biome: BiomeType;        // Biome dominant
  biomeWeights: Record<BiomeType, number>; // [SPEC-BIO-002] Poids pour le blending
  lithology: LithologyType; // [SPEC-GEO-005] Type géologique du sous-sol
  roomId?: number;         // [SPEC-TOP-001] Salle HeroQuest d'appartenance
  isChokePoint?: boolean;  // [SPEC-TOP-001] Défilé ou passage stratégique
  fluid: FluidType;        // [SPEC-FLU-001] Fluide actif (eau, lave ou aucun)
  fluidDepth: number;      // Profondeur du fluide (eau : surface − lit)
  isWater: boolean;        // [SPEC-WAT-001]
  isShallowWater: boolean; // Gué franchissable
  isRiver: boolean;        // [SPEC-WAT-002]
  /** [SPEC-WAT-001] Cote de la surface de l'eau (0 hors de l'eau) ; `elevation` est celle du lit. */
  waterSurface: number;
  /** [SPEC-WAT-001] Étendue d'eau (`GeneratedMap.hydrology.bodies`), -1 hors de l'eau. */
  waterBodyId: number;
  /** [SPEC-WAT-002] Sens d'écoulement d'une tuile de rivière (vecteur orthogonal unitaire vers l'aval) ; (0, 0) ailleurs. */
  flowX: number;
  flowY: number;
  /** [SPEC-WAT-002] Rang dans le tracé de la rivière, de l'amont (0) vers l'aval ; -1 ailleurs. */
  riverOrder: number;
  slope: number;           // Gradient max avec les 4 voisins orthogonaux
  isCliff: boolean;        // [SPEC-NAV-001] Infranchissable si pente trop forte
  prop: PropType | null;   // Élément décoratif / ressource
  walkable: boolean;       // [SPEC-NAV-001]
  clearance: number;       // [SPEC-NAV-002] Dégagement pour entités NxN
  buildable: boolean;      // [SPEC-BLD-002] Zone plate constructible
}

/** [SPEC-WAT-001] Étendue d'eau : nappe (sous `waterLevel`), lac creusé ou rivière. */
export interface WaterBody {
  id: number;
  kind: 'nappe' | 'lake' | 'river';
  /** Cote de la surface ; pour une rivière, celle de sa dernière tuile (la surface décroît le long du tracé). */
  surface: number;
  /** Tuiles à la génération (la trempe de lave peut en retirer). */
  tiles: number;
}

/** [SPEC-WAT-002] Rivière tracée de l'amont vers l'aval. */
export interface RiverTrace {
  /** Identifiant de son étendue d'eau (`WaterBody.kind = 'river'`). */
  id: number;
  /** Tuiles dans l'ordre du tracé, source d'abord ; chacune est 4-voisine de la suivante. */
  tiles: Point[];
  /**
   * Embouchure : la tuile d'eau rejointe (lac ou nappe : `lake` ; rivière tracée avant : `river`), ou, pour
   * `edge`, le point hors carte voisin de la dernière tuile. `bodyId` = -1 pour `edge`.
   */
  mouth: { kind: 'lake' | 'river' | 'edge'; bodyId: number; x: number; y: number };
}

export interface MapExit {
  direction: 'NORTH' | 'EAST' | 'SOUTH' | 'WEST';
  x: number;
  y: number;
  elevation: number;
  biome: BiomeType;
  /** [SPEC-NAV-004] Ancre 2x2 (coin haut-gauche) à atteindre pour sortir ; clearance ≥ 2. */
  anchor: Point;
}

/** [SPEC-NAV-004] Tuiles modifiées par la garde d'accessibilité (vides si rien n'a été taillé). */
export interface NavRepairs {
  objective: Point[];
  exits: Point[];
  /** Extension H1 : passages taillés vers une salle sans ancre atteignable. */
  rooms: Point[];
  /**
   * [SPEC-DRS-002] NAV-5 : tuiles que la garde aurait à tailler APRÈS l'habillage. Depuis H3, la garde
   * n'y taille plus rien : elle audite (`DressingGuard.audit`) et cette liste doit rester vide.
   */
  afterDressing: Point[];
}

export type ObjectiveType = 'CAMP' | 'PIROGUE' | 'AIRSHIP' | 'SHELTER';

export type StructureType = 
  | 'STRUCTURE_CAMP' 
  | 'STRUCTURE_PIROGUE' 
  | 'STRUCTURE_AIRSHIP' 
  | 'STRUCTURE_PALISADE';

export interface StructureDefinition {
  type: StructureType;
  name: string;
  width: number;
  height: number;
  requiresWater?: boolean;
  minElevation?: number;
}

export interface PlacedBuilding {
  id: string;
  type: StructureType;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface MapObjective {
  type: ObjectiveType;
  x: number;
  y: number;
  width: number;
  height: number;
  label: string;
}

export interface GeneratedMap {
  seed: string;
  chunkX: number;
  chunkY: number;
  width: number;
  height: number;
  tiles: TileData[][];
  exits: MapExit[];
  heroSpawn: { x: number; y: number };
  objective: MapObjective;
  cataclysm: CataclysmFeature;
  rooms: FunctionalRoom[];
  /** [SPEC-TOP-004] Couloirs entre salles. */
  corridors: Corridor[];
  /** [SPEC-NAV-004] Tuiles taillées par la garde. */
  navRepairs: NavRepairs;
  /** [SPEC-WAT-001] & [SPEC-WAT-002] Étendues d'eau et rivières (ordre du tracé). */
  hydrology: { bodies: WaterBody[]; rivers: RiverTrace[] };
  /** [SPEC-NAV-005] Masque de bits RESERVED par tuile (0 = libre pour l'habillage). */
  reserved: number[][];
  genVersion: number;
  /** [SPEC-DRS-001] Pièces d'habillage posées, dans l'ordre de pose. */
  placements: Placement[];
  /**
   * [SPEC-DRS-002] Couche d'occupation de l'habillage, par tuile : bits `OCCUPANCY` (`dressing/session.ts`),
   * FOOTPRINT (1) sous une empreinte posée, HALO (2) dans un liseré non constructible. 0 = libre.
   */
  dressingOccupancy: number[][];
  /** [SPEC-DRS-003] Compte rendu du générateur d'architecture (absent avec `architecture: false`). */
  architecture?: ArchitectureReport;
  /**
   * [SPEC-DRS-003] v1.2 — pièces du kit permises à l'affichage du semis (`legacyPropPoses`), fixées par le
   * générateur d'architecture pour tenir le budget de maillages ; absent = toutes les variantes de la table.
   */
  semisPieces?: string[];
  generationDurationMs: number;
}

export interface MapGenOptions {
  seed?: string | number;
  /**
   * [SPEC-MAP-001] Préréglage de plateau (dimensions et mise à l'échelle de la topologie,
   * `generator/board.ts`). Défaut : `large` (72×40, 6 salles). `actuel` : l'ancien plateau 54×30.
   */
  board?: BoardPresetName | BoardLayout;
  /** [SPEC-MAP-001] Largeur en tuiles (défaut : celle du préréglage, 72). Seules les dimensions changent. */
  width?: number;
  /** [SPEC-MAP-001] Hauteur en tuiles (défaut : celle du préréglage, 40). */
  height?: number;
  chunkX?: number;
  chunkY?: number;
  activeBiomes?: BiomeType[];
  cataclysm?: CataclysmType;
  waterLevel?: number;
  thermalErosionPasses?: number;
  hydraulicDroplets?: number;
  roughness?: number;
  treeDensity?: number;
  terraceMode?: boolean;
  terraceSteps?: number;
  /**
   * [SPEC-GEO-004] Amplitude du relief organique (unités monde par unité d'élévation ; défaut `HEIGHT_SCALE`). La carte en
   * dépend (l'habillage mesure le dénivelé) : l'afficher avec la même amplitude (`SurfaceOptions.heightScale`).
   */
  heightScale?: number;
  /** [SPEC-DRS-003] Générateur d'architecture (défaut : vrai). À faux, carte strictement nue (jalon H4). */
  architecture?: boolean;
  /**
   * [SPEC-DRS-003] Option de test (DET-1) : salles dont l'habillage est désactivé. Elles restent nues
   * sans changer la décision de retrait de leurs anciens props, si bien que le reste du pipeline est inchangé.
   */
  architectureSkipRooms?: number[];
}

