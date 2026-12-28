/**
 * [SPEC-SND-004] Pas des héros selon le sol (jalon A6, partie cœur). PUR.
 *
 * - Matière sous un héros (`footGround(carte).materialAt(ax, ay)`, ancre 2×2 éventuellement fractionnaire) : bois
 *   sous un pont ou un quai posé ; gué si au moins 2 des 4 tuiles sont de l'eau ; verre si au moins 2 sont de verre
 *   d'impact ; sinon couche de sol dominante des 4 tuiles (somme des poids `tileLayerWeights`, `[SPEC-BRD-001]`, ceux
 *   que peint le terrain). Variantes d'état (mouillé, neige) : `footstepSound(matière, mix)`.
 * - Cadence : un pas à chaque demi-foulée de l'allure jouée (`[SPEC-MOV-001]`, `gait.ts`) : la phase de l'allure
 *   est la distance divisée par la foulée, les deux appuis tombent aux phases 0 et 0,5. Le son et l'image partent donc
 *   de la même distance parcourue.
 */
import { GROUND_LAYER, GROUND_LAYER_COUNT, layerContext, tileLayerWeights } from '../board';
import { kitPiece } from '../dressing/kit';
import { rotatedSize } from '../dressing/geometry';
import { GAITS, Gait, gaitWeights } from '../movement/gait';
import type { GeneratedMap } from '../types';
import type { AmbianceMix } from './mix';
import type { SoundId } from './sounds';

export type FootMaterial = 'grass' | 'dirt' | 'leaves' | 'stone' | 'paving' | 'gravel' | 'mud' | 'cinder' | 'glass' | 'ford' | 'wood';
export const FOOT_MATERIALS: readonly FootMaterial[] = ['grass', 'dirt', 'leaves', 'stone', 'paving', 'gravel', 'mud', 'cinder', 'glass', 'ford', 'wood'];

/** Couche de sol (`GROUND_LAYER`) → matière. */
export const LAYER_MATERIAL: readonly FootMaterial[] = (() => {
  const m: FootMaterial[] = new Array(GROUND_LAYER_COUNT);
  m[GROUND_LAYER.GRASS] = 'grass';
  m[GROUND_LAYER.ROCK] = 'stone';
  m[GROUND_LAYER.DIRT] = 'dirt';
  m[GROUND_LAYER.SAND] = 'gravel';
  m[GROUND_LAYER.BASALT] = 'cinder';
  m[GROUND_LAYER.HUMUS] = 'leaves';
  m[GROUND_LAYER.MUD] = 'mud';
  m[GROUND_LAYER.PAVING] = 'paving';
  return Object.freeze(m);
})();

/** Banque de sons par matière (par temps sec, sans neige). Dallage et roche partagent une banque. */
export const MATERIAL_BANK: Readonly<Record<FootMaterial, SoundId>> = Object.freeze({
  grass: 'step.grass', dirt: 'step.dirt', leaves: 'step.leaves', stone: 'step.stone', paving: 'step.stone', gravel: 'step.gravel',
  mud: 'step.mud', cinder: 'step.cinder', glass: 'step.glass', ford: 'step.splash', wood: 'step.wood'
});

/** Pièces du kit sur lesquelles on marche en bois (étiquette `crossing` du manifeste). */
const isCrossing = (pieceId: string) => kitPiece(pieceId)?.tags.includes('crossing') ?? false;

export interface FootGround {
  /** Matière par tuile (avant la règle des 4 tuiles), rangée `y · W + x`. */
  readonly tileMaterial: readonly FootMaterial[];
  /** Matière sous l'empreinte 2×2 d'ancre (ax, ay), arrondie à l'ancre entière la plus proche. */
  materialAt(ax: number, ay: number): FootMaterial;
}

/** Précalcul pour une carte (un passage sur les tuiles, ≈ quelques ms). Ne modifie pas la carte. */
export function footGround(map: GeneratedMap): FootGround {
  const W = map.width, H = map.height;
  const ctx = layerContext(map);
  const wood = new Uint8Array(W * H);
  for (const p of map.placements) {
    if (!isCrossing(p.pieceId)) continue;
    const { w, h } = rotatedSize(kitPiece(p.pieceId)!, p.rot);
    for (let y = p.y; y < p.y + h; y++) for (let x = p.x; x < p.x + w; x++) if (x >= 0 && y >= 0 && x < W && y < H) wood[y * W + x] = 1;
  }
  const weights: Float64Array[] = new Array(W * H);
  const tileMaterial: FootMaterial[] = new Array(W * H);
  const special: (FootMaterial | null)[] = new Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, t = map.tiles[y][x];
    weights[i] = tileLayerWeights(map, x, y, ctx);
    special[i] = wood[i] ? 'wood' : t.isWater || t.fluid === 'WATER' ? 'ford' : t.lithology === 'LITHO_METEORIC' ? 'glass' : null;
    tileMaterial[i] = special[i] ?? LAYER_MATERIAL[argmax(weights[i])];
  }
  const cl = (v: number, hi: number) => Math.max(0, Math.min(hi, v));
  return {
    tileMaterial,
    materialAt(ax, ay) {
      const x = cl(Math.round(ax), W - 2), y = cl(Math.round(ay), H - 2);
      const cells = [y * W + x, y * W + x + 1, (y + 1) * W + x, (y + 1) * W + x + 1];
      if (cells.some(i => special[i] === 'wood')) return 'wood';
      for (const m of ['ford', 'glass'] as const) if (cells.filter(i => special[i] === m).length >= 2) return m;
      const sum = new Float64Array(GROUND_LAYER_COUNT);
      for (const i of cells) for (let k = 0; k < GROUND_LAYER_COUNT; k++) sum[k] += weights[i][k];
      return LAYER_MATERIAL[argmax(sum)];
    }
  };
}

function argmax(w: ArrayLike<number>): number {
  let b = 0;
  for (let k = 1; k < w.length; k++) if (w[k] > w[b] + 1e-12) b = k;
  return b;
}

/** Seuils des variantes d'état : pluie à partir de laquelle le sol sonne mouillé. */
export const WET_RAIN = 0.25;
const WET_BANK: Partial<Record<FootMaterial, SoundId>> = { grass: 'step.grass.wet', stone: 'step.stone.wet', paving: 'step.stone.wet', dirt: 'step.mud' };

/** Son d'un pas : neige (hors gué et bois) → `step.snow` ; pluie ≥ `WET_RAIN` → variante mouillée ; sinon la banque. */
export function footstepSound(m: FootMaterial, mix: Pick<AmbianceMix, 'rain' | 'snow'>): SoundId {
  if (mix.snow > 0.2 && m !== 'ford' && m !== 'wood') return 'step.snow';
  if (mix.rain >= WET_RAIN && WET_BANK[m]) return WET_BANK[m]!;
  return MATERIAL_BANK[m];
}

/** Allure qui donne la cadence à la vitesse `v` (celle de plus grand poids, `gaitWeights`) ; `null` à l'arrêt. */
export function footstepGait(v: number, gaits: readonly Gait[] = GAITS): Gait | null {
  const w = gaitWeights(v, 'auto', gaits);
  let best: Gait | null = null, bw = 0;
  for (const g of gaits) if ((w[g.name] ?? 0) > bw) { bw = w[g.name]; best = g; }
  return best;
}

/** Distance entre deux pas (demi-foulée) d'une allure, en tuiles. */
export const stepLength = (g: Gait): number => (g.natural * g.cycle) / 2;

/** Pas par seconde à la vitesse `v` (0 à l'arrêt). À 3,2 t/s en course : ≈ 1,98 pas/s. */
export function stepCadence(v: number, gaits: readonly Gait[] = GAITS): number {
  const g = footstepGait(v, gaits);
  return g ? v / stepLength(g) : 0;
}

/**
 * Pas tombés entre les distances parcourues `s0` (exclue) et `s1` (incluse), à l'allure `g` : distances des appuis
 * (multiples de la demi-foulée).
 */
export function footfallsBetween(s0: number, s1: number, g: Gait): number[] {
  const h = stepLength(g);
  const out: number[] = [];
  for (let k = Math.floor(s0 / h) + 1; k * h <= s1 + 1e-9; k++) out.push(k * h);
  return out;
}
