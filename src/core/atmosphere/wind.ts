/**
 * [SPEC-ATM-006] Vent : une seule fonction du cœur pour l'image et le son (synthèse d'ambiance, § 3).
 *
 * - Global : direction et force de l'état (`windVector`, octets 3 et 4), rafales lentes tirées de la graine de l'état
 *   et du temps écoulé sur la carte (`gustFactor`) : deux téléviseurs à la même horloge voient les mêmes rafales.
 * - Local : exposition de chaque tuile (`windExposure`), parce que la végétation qui ploie (chapitre 09) et le fond
 *   sonore du vent (sonde des émetteurs : un tiers des tuiles exposées) ont besoin de savoir où le vent porte. Une
 *   tuile est abritée par un relief plus haut en amont du vent (6 tuiles), et plus exposée en hauteur.
 * Aucun effet de jeu.
 */
import { DEFAULT_SURFACE_OPTIONS, SurfaceOptions, tileTopY } from '../terrain/surface';
import type { GeneratedMap } from '../types';
import { windVector } from './params';
import type { AtmosphereState } from './state';

/** Portée de l'abri en amont du vent, en tuiles, et pente (unités monde par tuile) qui abrite entièrement. */
export const WIND_FETCH = 6;
export const WIND_SHELTER_SLOPE = 0.6;
/** Période des rafales, en secondes, et amplitude relative à force pleine. */
export const GUST_PERIOD = 3;
export const GUST_AMPLITUDE = 0.35;

function hash01(seed: number, i: number): number {
  let h = Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(i, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Multiplicateur de force du vent à l'instant `t` (secondes depuis l'entrée sur la carte), dans [1 − A, 1 + A]. */
export function gustFactor(s: Pick<AtmosphereState, 'seed' | 'windForce'>, t: number): number {
  const x = t / GUST_PERIOD;
  const i = Math.floor(x);
  const f = x - i;
  const u = f * f * (3 - 2 * f);
  const n = hash01(s.seed, i) + (hash01(s.seed, i + 1) - hash01(s.seed, i)) * u;
  return 1 + GUST_AMPLITUDE * (s.windForce / 255) * (2 * n - 1);
}

/**
 * Exposition au vent de chaque tuile, octet 0 (abritée) à 255 (exposée), rangée ligne par ligne (`y · W + x`).
 * Force locale du vent : `force · (0,4 + 0,6 · exposition / 255)`.
 */
export function windExposure(
  map: Pick<GeneratedMap, 'width' | 'height' | 'tiles'>,
  s: Pick<AtmosphereState, 'windDir'>,
  surface: SurfaceOptions = DEFAULT_SURFACE_OPTIONS
): Uint8Array {
  const [dx, dy] = windVector(s);
  const W = map.width;
  const H = map.height;
  const top = new Float64Array(W * H);
  let minY = Infinity;
  let maxY = -Infinity;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const v = tileTopY(map, x, y, surface);
      top[y * W + x] = v;
      if (v < minY) minY = v;
      if (v > maxY) maxY = v;
    }
  }
  const span = Math.max(maxY - minY, 1e-6);
  const out = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const here = top[y * W + x];
      let rise = 0;
      for (let k = 1; k <= WIND_FETCH; k++) {
        const ux = Math.round(x - k * dx);
        const uy = Math.round(y - k * dy);
        if (ux < 0 || uy < 0 || ux >= W || uy >= H) break;
        rise = Math.max(rise, (top[uy * W + ux] - here) / k);
      }
      const shelter = Math.min(1, rise / WIND_SHELTER_SLOPE);
      const height = (here - minY) / span;
      out[y * W + x] = Math.round(255 * (1 - shelter) * (0.2 + 0.8 * height));
    }
  }
  return out;
}

/** Force locale du vent (0..1) pour une exposition (octet). */
export const localWindForce = (s: Pick<AtmosphereState, 'windForce'>, exposure: number): number => (s.windForce / 255) * (0.4 + (0.6 * exposure) / 255);
