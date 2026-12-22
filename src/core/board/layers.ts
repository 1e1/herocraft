/**
 * [SPEC-BRD-001] Couches de sol de la carte `surface` : palette d'indices et poids par tuile.
 *
 * Huit couches (chapitre 07, § b), indexées de 0 à 7 ; le contrat en permet 16. Les poids d'une tuile sont
 * dérivés de `biomeWeights`, `lithology`, `slope`, `isCliff`, du fluide, du rivage, des couloirs et du type de
 * salle. Chaque règle est un mélange convexe : la somme reste 1 (SOL-1). Aucun tirage aléatoire.
 */
import type { BiomeType, GeneratedMap, TileData } from '../types';

/** Indices des couches de sol, dans l'ordre du tableau de textures (`sampler2DArray`). */
export const GROUND_LAYER = {
  GRASS: 0,   // herbe peinte
  ROCK: 1,    // roche striée (pentes, falaises, hauts plateaux)
  DIRT: 2,    // terre battue (couloirs, camps)
  SAND: 3,    // sable et galets mouillés (lit et rive)
  BASALT: 4,  // basalte et croûte (lave, roche volcanique)
  HUMUS: 5,   // humus de forêt
  MUD: 6,     // vase de marais
  PAVING: 7   // dallage des abords (sanctuaires)
} as const;

export const GROUND_LAYER_COUNT = 8;

/** Pente à partir de laquelle la roche commence, et pente où elle est pure (`[SPEC-TEX-001]`). */
export const ROCK_SLOPE_START = 0.08;
export const ROCK_SLOPE_FULL = 0.12;

const BIOME_BASE: Record<BiomeType, [number, number][]> = {
  PLAINS: [[GROUND_LAYER.GRASS, 1]],
  FOREST: [[GROUND_LAYER.HUMUS, 1]],
  HIGHLANDS: [[GROUND_LAYER.GRASS, 0.5], [GROUND_LAYER.ROCK, 0.5]],
  SWAMP: [[GROUND_LAYER.MUD, 1]]
};

/** w ← (1 − a)·w + a·δ(layer) : mélange convexe, somme conservée. */
function mixToward(w: Float64Array, layer: number, a: number): void {
  if (a <= 0) return;
  for (let i = 0; i < w.length; i++) w[i] *= 1 - a;
  w[layer] += a;
}

/** Contexte précalculé d'une carte : appartenance aux couloirs et rivage. */
export interface LayerContext {
  corridor: Uint8Array;
}

export function layerContext(map: Pick<GeneratedMap, 'width' | 'height' | 'corridors'>): LayerContext {
  const corridor = new Uint8Array(map.width * map.height);
  for (const c of map.corridors) for (const p of c.cells) corridor[p.y * map.width + p.x] = 1;
  return { corridor };
}

const isFluid = (t: TileData) => t.isWater || t.fluid !== 'NONE';

/**
 * Poids des huit couches pour la tuile (x, y) ; somme égale à 1 à l'arrondi flottant près (SOL-1).
 * `roomType` : type de la salle de la tuile, s'il y en a une.
 */
export function tileLayerWeights(
  map: Pick<GeneratedMap, 'width' | 'height' | 'tiles' | 'rooms'>,
  x: number,
  y: number,
  ctx: LayerContext
): Float64Array {
  const w = new Float64Array(GROUND_LAYER_COUNT);
  const t = map.tiles[y][x];

  // Base : biomes, normalisés (une tuile sans poids est de l'herbe).
  let total = 0;
  for (const b of Object.keys(BIOME_BASE) as BiomeType[]) total += Math.max(0, t.biomeWeights[b] ?? 0);
  if (total <= 0) w[GROUND_LAYER.GRASS] = 1;
  else {
    for (const b of Object.keys(BIOME_BASE) as BiomeType[]) {
      const bw = Math.max(0, t.biomeWeights[b] ?? 0) / total;
      for (const [layer, share] of BIOME_BASE[b]) w[layer] += bw * share;
    }
  }

  if (t.fluid === 'LAVA') {
    mixToward(w, GROUND_LAYER.BASALT, 1);
    return w;
  }
  if (t.lithology === 'LITHO_VOLCANIC') mixToward(w, GROUND_LAYER.BASALT, 0.5);

  // Roche selon la pente ; falaise : roche pure.
  const rock = t.isCliff ? 1 : Math.min(1, Math.max(0, (t.slope - ROCK_SLOPE_START) / (ROCK_SLOPE_FULL - ROCK_SLOPE_START)));
  mixToward(w, GROUND_LAYER.ROCK, rock);

  if (isFluid(t)) {
    // Lit de l'eau : sable et galets ; vase au fond des eaux profondes.
    mixToward(w, GROUND_LAYER.SAND, 1);
    if (!t.isShallowWater) mixToward(w, GROUND_LAYER.MUD, 0.35);
    return w;
  }

  // Rive : une tuile sèche 8-voisine d'une eau.
  let shore = false;
  for (let dy = -1; dy <= 1 && !shore; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const n = map.tiles[y + dy]?.[x + dx];
      if (n && n.isWater) { shore = true; break; }
    }
  }
  if (shore) mixToward(w, GROUND_LAYER.SAND, 0.5);

  if (ctx.corridor[y * map.width + x] && t.roomId === undefined) mixToward(w, GROUND_LAYER.DIRT, 0.4);
  if (t.roomId !== undefined) {
    const room = map.rooms.find(r => r.id === t.roomId);
    if (room?.type === 'SANCTUARY') mixToward(w, GROUND_LAYER.PAVING, 0.5);
    else if (room?.type === 'CAMP_SITE' || room?.type === 'SPAWN') mixToward(w, GROUND_LAYER.DIRT, 0.4);
  }
  return w;
}
