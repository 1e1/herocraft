/**
 * [SPEC-MOV-001] Terrain vu par le déplacement du héros (pur) : types de sol et cotes de pose des ancres 2×2,
 * et cote affichée du héros entre deux ancres.
 */
import type { GeneratedMap } from '../types';
import { DEFAULT_SURFACE_OPTIONS, SurfaceOptions, footprintBaseY, surfaceY, tileToWorld, tileTopY } from '../terrain/surface';
import { GroundKind, Terrain, groundKindOfTile } from './movement-model';

/**
 * [SPEC-MOV-001] Relief organique : rayon (tuiles) du cercle des pieds autour du centre de l'empreinte 2×2. La cote
 * de pose est la plus haute surface sous ce cercle : aucun pied n'est enterré, le pied aval flotte d'au plus
 * 2 × rayon × pente (mesuré : 0,45 tuile au pire, 0,26 au 99e centile, contre 0,63 et 0,35 avec la règle des terrasses).
 */
export const HERO_FOOT_RADIUS = 0.3;

const FOOT_SAMPLES = 16;
/** Cote de pose organique : maximum de la surface au centre de l'empreinte et sur 16 points du cercle des pieds. */
export function organicFootY(map: GeneratedMap, ax: number, ay: number, surface: SurfaceOptions): number {
  const cx = ax + 0.5, cy = ay + 0.5;
  const at = (gx: number, gy: number) => { const w = tileToWorld(map, gx, gy); return surfaceY(map, w.x, w.z, surface); };
  let y = at(cx, cy);
  for (let k = 0; k < FOOT_SAMPLES; k++) {
    const a = (k * 2 * Math.PI) / FOOT_SAMPLES;
    y = Math.max(y, at(cx + HERO_FOOT_RADIUS * Math.cos(a), cy + HERO_FOOT_RADIUS * Math.sin(a)));
  }
  return y;
}

/**
 * Terrain du modèle lu sur une carte : types de sol des 4 tuiles ; cote de pose `footprintBaseY` en terrasses
 * (marches), `organicFootY` en relief organique (pente continue, lue au centre de l'empreinte).
 */
export function terrainOf(map: GeneratedMap, surface: SurfaceOptions = DEFAULT_SURFACE_OPTIONS): Terrain {
  const W = map.width, H = map.height;
  const kind: GroundKind[] = new Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) kind[y * W + x] = groundKindOfTile(map.tiles[y][x]);
  const base = new Map<number, number>();
  const cl = (v: number, hi: number) => Math.max(0, Math.min(hi, v));
  return {
    kinds(ax, ay) {
      const x = cl(Math.round(ax), W - 2), y = cl(Math.round(ay), H - 2);
      return [kind[y * W + x], kind[y * W + x + 1], kind[(y + 1) * W + x], kind[(y + 1) * W + x + 1]];
    },
    baseY(ax, ay) {
      const x = cl(Math.round(ax), W - 2), y = cl(Math.round(ay), H - 2), k = y * W + x;
      let v = base.get(k);
      if (v === undefined) { v = surface.terraceMode ? footprintBaseY(map, x, y, 2, 2, surface) : organicFootY(map, x, y, surface); base.set(k, v); }
      return v;
    }
  };
}

/**
 * Distance (tuiles) sur laquelle une tuile qui ENTRE dans l'empreinte (devant le héros) compte progressivement
 * dans sa cote : une marche de terrasse est gravie sur la fin du pas (≈ 0,1 s à 3,2 t/s), au lieu d'une rampe
 * sur toute la tuile qui faisait flotter le héros au-dessus de la tuile basse.
 */
export const HERO_STEP_BLEND = 0.35;
/**
 * Une tuile qui SORT de l'empreinte (derrière le héros) garde tout son poids tant que le pied arrière peut encore
 * s'y poser (demi-foulée : 0,3 tuile au-delà de l'empreinte), puis s'efface sur `HERO_STEP_DROP` : en descente,
 * le héros ne s'enfonce pas dans la marche qu'il quitte ; il en descend d'un petit saut.
 */
export const HERO_REAR_REACH = 0.3;
export const HERO_STEP_DROP = 0.15;

const smoothstep = (u: number) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));

/**
 * Cote de pose du héros pour une ancre FRACTIONNAIRE (ax, ay) (coin haut-gauche de l'empreinte 2×2), le héros
 * marchant vers `heading` (radians, convention grille ; absent = pas de sens de marche).
 * Relief organique : `organicFootY` (continue par construction). Terrasses : règle des marches ci-dessous.
 * - Ancre entière : exactement `footprintBaseY` (la plus haute des 4 tuiles ; le héros n'est jamais enterré).
 * - Entre deux ancres : chaque tuile pèse φ ∈ [0, 1], produit d'un poids par axe : 1 sous l'empreinte (centre de
 *   tuile à au plus une demi-tuile du centre de l'empreinte) ; devant, montée sur `HERO_STEP_BLEND` ; derrière,
 *   plein poids jusqu'à `HERO_REAR_REACH` puis effacement sur `HERO_STEP_DROP`. Cote = plancher + max φ·(cote −
 *   plancher), le plancher étant la plus basse des tuiles entièrement sous l'empreinte. Continue, sans saut.
 * Limite connue : au coin d'une marche en biais (une seule des 4 tuiles est haute), la cote est celle de la tuile
 * haute alors qu'un pied peut être au-dessus d'une tuile basse : il flotte d'une marche (pas de cinématique inverse).
 */
export function heroBaseY(map: GeneratedMap, ax: number, ay: number, surface: SurfaceOptions = DEFAULT_SURFACE_OPTIONS, heading?: number): number {
  // [SPEC-MOV-001] relief organique : pas de marche, la cote suit la surface sous le cercle des pieds
  if (!surface.terraceMode) return organicFootY(map, ax, ay, surface);
  const cx = ax + 0.5, cy = ay + 0.5; // centre de l'empreinte, en coordonnées de tuile
  const dir = heading === undefined ? null : { x: Math.cos(heading), y: Math.sin(heading) };
  const near = (d: number) => Math.abs(d) <= 0.5 + 1e-9;
  const axisWeight = (d: number, along: number | undefined) => {
    const e = Math.abs(d) - 0.5; // distance au-delà du bord de l'empreinte
    if (e <= 1e-9) return 1;
    if (along !== undefined && d * along < -1e-6) return smoothstep(1 - (e - HERO_REAR_REACH) / HERO_STEP_DROP); // derrière
    return smoothstep(1 - e / HERO_STEP_BLEND);
  };
  const reach = 0.5 + Math.max(HERO_STEP_BLEND, HERO_REAR_REACH + HERO_STEP_DROP);
  const x0 = Math.floor(cx - reach), x1 = Math.ceil(cx + reach);
  const y0 = Math.floor(cy - reach), y1 = Math.ceil(cy + reach);
  let floor = Infinity;
  const cand: { h: number; w: number }[] = [];
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    if (x < 0 || y < 0 || x >= map.width || y >= map.height) continue;
    const dx = x - cx, dy = y - cy;
    const h = tileTopY(map, x, y, surface);
    if (near(dx) && near(dy)) { floor = Math.min(floor, h); cand.push({ h, w: 1 }); continue; }
    const w = axisWeight(dx, dir?.x) * axisWeight(dy, dir?.y);
    if (w > 0) cand.push({ h, w });
  }
  if (!Number.isFinite(floor)) return footprintBaseY(map, Math.round(ax), Math.round(ay), 2, 2, surface);
  let out = floor;
  for (const c of cand) if (c.h > floor) out = Math.max(out, floor + c.w * (c.h - floor));
  return out;
}
