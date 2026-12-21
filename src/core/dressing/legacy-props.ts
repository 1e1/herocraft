/**
 * [SPEC-DRS-003] Affichage de l'ancien semis (`tile.prop`) par les pièces du kit (jalon V1-semis).
 *
 * Module pur. `tile.prop` reste la vérité du jeu (ressources, obstacles, navigation) : on ne choisit
 * ici que la FAÇON de l'afficher. Chaque type de prop est rendu par une ou plusieurs pièces du kit
 * (variante choisie par un hachage de la position), tournée par quarts de tour et légèrement mise à
 * l'échelle, toujours de façon déterministe (hachage de x, y ; jamais `Math.random`).
 * Les filons et la balise d'objectif gardent un gabarit procédural (aucune pièce ne les distingue).
 *
 * Le rendu pose chaque prop au centre de sa tuile, base = surface − `legacyPropSink`.
 */
import type { GeneratedMap, PropType } from '../types';
import type { PieceDef, Placement, Rot } from './types';
import { KIT_MAX_SOURCE_MESHES, KIT_TRIANGLE_BUDGET, kitPiece, kitSourceMeshOf, kitTriangleCount } from './kit';

/** Une variante : pièce du kit et échelle de base (uniforme) appliquée au maillage de la pièce. */
export interface LegacyPropVariant {
  pieceId: string;
  scale: number;
}

/** Gabarits procéduraux restants, dessinés par le rendu (un maillage source chacun). */
export type LegacyProcedural = 'ore' | 'objective';

export type LegacyPropVisual =
  | { kind: 'kit'; variants: readonly LegacyPropVariant[] }
  | { kind: 'procedural'; template: LegacyProcedural };

/** Variation d'échelle déterministe : facteur dans [1 − v, 1 + v]. */
export const LEGACY_SCALE_JITTER = 0.1;

const kit = (...variants: [string, number][]): LegacyPropVisual =>
  ({ kind: 'kit', variants: variants.map(([pieceId, scale]) => ({ pieceId, scale })) });

/**
 * Table de correspondance. Une pièce répétée pèse plus dans le tirage. Les échelles visent l'ordre de
 * grandeur des anciens gabarits (≈ 1 tuile d'emprise, arbres ≈ 2 de haut) pour garder la carte lisible
 * sous la caméra basse ; les pièces 2×1 ou 2×2 sont donc réduites pour tenir sur leur tuile.
 */
export const LEGACY_PROP_VISUALS: Readonly<Record<PropType, LegacyPropVisual>> = Object.freeze({
  TREE_DECIDUOUS: kit(['gen.tree.leafy', 0.75]),
  TREE_PINE: kit(['gen.tree.pine', 0.85]),
  TREE_AUTUMN: kit(['hlw.tree.pine', 0.5]),
  BOULDER: kit(['gen.rock.medium', 1.1], ['gen.rock.medium', 1.1], ['gen.rock.large', 0.6]),
  RUIN_COLUMN: kit(['gen.column.broken', 0.8], ['gen.column.broken', 0.8], ['gen.column.full', 0.6]),
  CAMP_FIRE_SITE: { kind: 'procedural', template: 'objective' },
  FLOWER_CLUSTER: kit(['gen.bush', 0.6]),
  REEDS: kit(['gen.bush', 0.45]),
  BARREL: kit(['dgn.barrel.small', 0.85]),
  CRATE: kit(['dgn.box.small', 0.85]),
  TREASURE_CHEST: kit(['dgn.chest', 0.7]),
  RUNIC_ALTAR: kit(['gen.altar', 0.55]),
  ORE_VEIN_IRON: { kind: 'procedural', template: 'ore' },
  ORE_VEIN_GOLD: { kind: 'procedural', template: 'ore' },
  MONSTER_BARRICADE: kit(['gen.palisade.2', 0.5], ['gen.palisade.post', 0.9]),
  MONSTER_TOTEM: kit(['gen.totem', 0.6])
});

/**
 * Enfoncements déclarés des anciens gabarits (unités monde, mesurés à la base). Une pièce du kit
 * apporte aussi le sien (`PieceDef.sink` × échelle) : on retient le plus grand des deux.
 */
export const LEGACY_PROP_SINK: Readonly<Partial<Record<PropType, number>>> = Object.freeze({
  BOULDER: 0.1,
  ORE_VEIN_IRON: 0.15,
  ORE_VEIN_GOLD: 0.15
});

/** Hachage entier 32 bits de (x, y, sel), bien mélangé (variante de « lowbias32 »). */
export function hashTile(x: number, y: number, salt = 0): number {
  let h = (Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(salt | 0, 0x9e3779b9)) >>> 0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x7feb352d);
  h ^= h >>> 15;
  h = Math.imul(h, 0x846ca68b);
  h ^= h >>> 16;
  return h >>> 0;
}

/** Comment afficher le prop de la tuile (x, y). */
export interface LegacyPropPose {
  x: number;
  y: number;
  prop: PropType;
  /** Pièce du kit, ou gabarit procédural. */
  pieceId: string | null;
  procedural: LegacyProcedural | null;
  rot: Rot;
  /** Échelle uniforme finale (base de la table × variation). 1 pour les gabarits procéduraux. */
  scale: number;
  /** Profondeur de la base sous la surface, en unités monde (≥ 0). */
  sink: number;
}

/** Profondeur de base d'un prop rendu par `def` à l'échelle `scale`. */
export function legacyPropSink(prop: PropType, def: Pick<PieceDef, 'sink'> | null, scale: number): number {
  return Math.max(LEGACY_PROP_SINK[prop] ?? 0, def ? def.sink * scale : 0);
}

/**
 * v1.2 — repli d'un prop dont aucune variante n'est permise sur la carte (`GeneratedMap.semisPieces`) : la pièce
 * la plus proche d'aspect parmi celles que le semis garde toujours.
 */
export const LEGACY_PROP_FALLBACK: Readonly<Partial<Record<PropType, readonly LegacyPropVariant[]>>> = Object.freeze({
  TREE_AUTUMN: [{ pieceId: 'gen.tree.pine', scale: 0.85 }],
  MONSTER_BARRICADE: [{ pieceId: 'gen.palisade.2', scale: 0.5 }],
  RUIN_COLUMN: [{ pieceId: 'gen.column.broken', scale: 0.8 }],
  BOULDER: [{ pieceId: 'gen.rock.medium', scale: 1.1 }]
});

/**
 * v1.2 — réduction déterministe du semis, dans l'ordre, quand semis et architecture dépasseraient le plafond de
 * maillages sources : chaque étape retire une pièce de la table (variante secondaire d'abord, puis l'arbre
 * d'automne, rendu par le pin). Une pièce retirée n'est plus jamais tirée sur la carte.
 */
export const SEMIS_REDUCTION: readonly string[] = ['gen.rock.large', 'gen.column.full', 'gen.palisade.post', 'hlw.tree.pine'];

/** Variantes permises d'un prop (`allowed` absent = toutes) ; repli si aucune ne l'est. */
function allowedVariants(prop: PropType, variants: readonly LegacyPropVariant[], allowed?: ReadonlySet<string>): readonly LegacyPropVariant[] {
  if (!allowed) return variants;
  const kept = variants.filter(v => allowed.has(v.pieceId));
  if (kept.length > 0) return kept;
  return LEGACY_PROP_FALLBACK[prop] ?? variants;
}

/**
 * Choix déterministe pour un prop à une position donnée. `allowed` : pièces permises sur la carte
 * (`GeneratedMap.semisPieces`) ; absent, toute la table.
 */
export function legacyPropPose(prop: PropType, x: number, y: number, allowed?: ReadonlySet<string>): LegacyPropPose {
  const visual = LEGACY_PROP_VISUALS[prop];
  if (visual.kind === 'procedural') {
    return { x, y, prop, pieceId: null, procedural: visual.template, rot: 0, scale: 1, sink: LEGACY_PROP_SINK[prop] ?? 0 };
  }
  const h = hashTile(x, y);
  const variants = allowedVariants(prop, visual.variants, allowed);
  const v = variants[h % variants.length];
  const rot = ((h >>> 8) & 3) as Rot;
  const jitter = ((h >>> 16) & 0xffff) / 0xffff; // [0, 1]
  const scale = v.scale * (1 - LEGACY_SCALE_JITTER + 2 * LEGACY_SCALE_JITTER * jitter);
  return { x, y, prop, pieceId: v.pieceId, procedural: null, rot, scale, sink: legacyPropSink(prop, kitPiece(v.pieceId) ?? null, scale) };
}

/** Ce dont il faut connaître la carte. */
export type LegacyPropMap = Pick<GeneratedMap, 'width' | 'height' | 'tiles'> & Partial<Pick<GeneratedMap, 'semisPieces'>>;

/**
 * Props affichables de la carte, dans l'ordre des tuiles (ligne par ligne). Tout `tile.prop` non nul
 * est affichable, sauf les tuiles que `hidden` masque (empreintes de bâtiments posés par le joueur).
 */
export function legacyPropPoses(map: LegacyPropMap, hidden?: (x: number, y: number) => boolean): LegacyPropPose[] {
  const out: LegacyPropPose[] = [];
  const allowed = map.semisPieces ? new Set(map.semisPieces) : undefined;
  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      const prop = map.tiles[y][x].prop;
      if (!prop || hidden?.(x, y)) continue;
      out.push(legacyPropPose(prop, x, y, allowed));
    }
  }
  return out;
}

/** Pièces du kit nécessaires au semis d'une carte (distinctes, triées). */
export function legacyPropPieces(map: LegacyPropMap): string[] {
  const ids = new Set<string>();
  for (const p of legacyPropPoses(map)) if (p.pieceId) ids.add(p.pieceId);
  return [...ids].sort();
}

/** Toutes les pièces que la table (replis compris) peut demander. */
export function legacyPropAllPieces(): string[] {
  const ids = new Set<string>();
  for (const v of Object.values(LEGACY_PROP_VISUALS)) if (v.kind === 'kit') for (const x of v.variants) ids.add(x.pieceId);
  for (const vs of Object.values(LEGACY_PROP_FALLBACK)) for (const x of vs ?? []) ids.add(x.pieceId);
  return [...ids].sort();
}

/**
 * v1.2 — pièces permises au semis d'une carte : la table entière, réduite pas à pas (`SEMIS_REDUCTION`) tant que
 * les maillages du semis et ceux que l'architecture demande (`wanted`) dépassent `cap`. Renvoie `undefined` si
 * aucune réduction n'est nécessaire (affichage inchangé).
 */
export function semisAllowance(map: LegacyPropMap, wanted: ReadonlySet<string>, cap = KIT_MAX_SOURCE_MESHES): string[] | undefined {
  const all = legacyPropAllPieces();
  const count = (allowed: Set<string> | undefined) => {
    const meshes = new Set([...wanted].map(id => kitSourceMeshOf(id) ?? id));
    for (const id of legacyPropPieces({ ...map, semisPieces: allowed ? [...allowed] : undefined })) meshes.add(kitSourceMeshOf(id) ?? id);
    return meshes.size;
  };
  if (count(undefined) <= cap) return undefined;
  const allowed = new Set(all);
  for (const id of SEMIS_REDUCTION) {
    allowed.delete(id);
    if (count(allowed) <= cap) break;
  }
  return [...allowed].sort();
}

/** Triangles des gabarits procéduraux (doivent correspondre au rendu ; vérifié par un test). */
export const LEGACY_PROCEDURAL_TRIS: Readonly<Record<LegacyProcedural, number>> = Object.freeze({ ore: 8, objective: 32 });

export interface LegacyBudget {
  /** Maillages sources du kit distincts, semis + poses (un draw call chacun). */
  kitSourceMeshes: number;
  /** Gabarits procéduraux distincts du semis (un draw call chacun en plus). */
  proceduralSources: number;
  /** Triangles du kit (poses + semis) et des gabarits procéduraux. */
  triangles: number;
  semisInstances: number;
  ok: boolean;
}

/** Budget VIS-2 vérifié sur le semis ET les poses d'une carte réunis. */
export function legacyBudget(map: LegacyPropMap & { placements: readonly Pick<Placement, 'pieceId'>[] }): LegacyBudget {
  const poses = legacyPropPoses(map);
  const meshes = new Set<string>();
  for (const p of map.placements) meshes.add(kitSourceMeshOf(p.pieceId) ?? p.pieceId);
  const procedural = new Set<LegacyProcedural>();
  let triangles = kitTriangleCount(map.placements);
  for (const p of poses) {
    if (p.pieceId) {
      meshes.add(kitSourceMeshOf(p.pieceId) ?? p.pieceId);
      triangles += kitPiece(p.pieceId)?.tris ?? 0;
    } else if (p.procedural) {
      procedural.add(p.procedural);
      triangles += LEGACY_PROCEDURAL_TRIS[p.procedural];
    }
  }
  return {
    kitSourceMeshes: meshes.size,
    proceduralSources: procedural.size,
    triangles,
    semisInstances: poses.length,
    ok: meshes.size <= KIT_MAX_SOURCE_MESHES && triangles <= KIT_TRIANGLE_BUDGET
  };
}
