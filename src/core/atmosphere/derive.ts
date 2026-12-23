/**
 * [SPEC-ATM-002] Dérivation déterministe de l'atmosphère d'une carte, et sa transmission d'une carte à la suivante.
 *
 * L'atmosphère d'un secteur est une fonction pure de la graine du monde, de la place du secteur dans le graphe
 * ([SPEC-TRN-001], `chunkX`, `chunkY`) et des parts de biomes de sa carte. Elle ne dépend donc PAS du chemin pris pour
 * y arriver : revenir sur une carte redonne la même heure et le même temps (D5 : l'heure est fixe par carte).
 * La continuité d'une carte à sa voisine vient de champs lisses posés sur la grille des secteurs (bruit de valeur à
 * interpolation d'Hermite, mailles de 4 à 6 secteurs) : un pas orthogonal ne fait bouger chaque champ que d'une
 * quantité bornée (voir `TRANSITION_LIMITS`).
 *
 * Aléa : uniquement des flux `ambiance` (`RandomStream`), un par nœud du réseau de bruit (`<graine>:atmo:<champ>:i,j`),
 * un pour le monde, un pour la graine de l'état ; jamais le flux de simulation (DET-2, garde `requireStream`).
 * Arithmétique : additions, produits, divisions et arrondis seulement (pas de trigonométrie), donc les mêmes octets
 * sous Node et dans le navigateur du téléviseur.
 */
import { RandomStream, ambianceStream, requireStream } from '../math/streams';
import type { BiomeType, GeneratedMap } from '../types';
import { rampAt } from './ramps';
import { AtmosphereState, HOUR_STEPS, WEATHER, Weather, hourOf, toByte, validateAtmosphere } from './state';

/** Ce dont la dérivation a besoin : rien d'autre que L0. */
export interface AtmosphereContext {
  /** Graine du monde (`GeneratedMap.seed`). */
  seed: string;
  chunkX: number;
  chunkY: number;
  /** Part de chaque biome dominant sur les tuiles de la carte (somme 1). */
  biomes: Record<BiomeType, number>;
}

/** Fabrique de flux par clé ; par défaut des flux `ambiance`. Injectable pour les témoins (garde DET-2). */
export type AtmosphereStreams = (key: string) => RandomStream;
const AMBIANCE_STREAMS: AtmosphereStreams = key => ambianceStream(key);

export interface DeriveOptions {
  streams?: AtmosphereStreams;
}

/** Contexte d'une carte générée : graine, secteur, parts de biomes. */
export function atmosphereContext(map: Pick<GeneratedMap, 'seed' | 'chunkX' | 'chunkY' | 'tiles'>): AtmosphereContext {
  const biomes: Record<BiomeType, number> = { PLAINS: 0, FOREST: 0, HIGHLANDS: 0, SWAMP: 0 };
  let n = 0;
  for (const row of map.tiles) for (const t of row) { biomes[t.biome]++; n++; }
  for (const k of Object.keys(biomes) as BiomeType[]) biomes[k] = n > 0 ? biomes[k] / n : 0;
  return { seed: String(map.seed), chunkX: map.chunkX, chunkY: map.chunkY, biomes };
}

// ---------------------------------------------------------------------------------------------------------
// Champs lisses sur la grille des secteurs

/** Mailles du bruit, en secteurs. Plus large = transitions plus douces. */
export const FIELD_SPACING = { hour: 4, wet: 8, wind: 4, windDir: 6, mist: 5, cold: 6 } as const;
type Field = keyof typeof FIELD_SPACING;

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (t: number) => t * t * (3 - 2 * t);

function draw(streams: AtmosphereStreams, key: string): RandomStream {
  return requireStream(streams(key), 'ambiance');
}

/** Bruit de valeur 2D dans [0, 1] sur la grille des secteurs ; pente au plus 1,5 / maille par secteur. */
function fieldNoise(streams: AtmosphereStreams, seed: string, field: Field, X: number, Y: number): number {
  const s = FIELD_SPACING[field];
  const gx = X / s;
  const gy = Y / s;
  const i = Math.floor(gx);
  const j = Math.floor(gy);
  const fx = smooth(gx - i);
  const fy = smooth(gy - j);
  const v = (a: number, b: number) => draw(streams, `${seed}:atmo:${field}:${a},${b}`).next();
  const top = v(i, j) + (v(i + 1, j) - v(i, j)) * fx;
  const bottom = v(i, j + 1) + (v(i + 1, j + 1) - v(i, j + 1)) * fx;
  return top + (bottom - top) * fy;
}

/** Grandeurs continues avant quantification (exposées pour les témoins et la sonde). */
export interface AtmosphereDrivers {
  /** Heure décimale, non quantifiée, dans [0, 24). */
  hour: number;
  wet: number;
  cloud: number;
  precip: number;
  wind: number;
  /** Direction en crans (non bornée, avant le modulo 256). */
  windDir: number;
  fog: number;
  fogHeight: number;
  cold: boolean;
}

/** Avance de l'heure par secteur vers l'est et vers le sud, et amplitude du bruit horaire (heures). */
export const HOUR_DRIFT = { east: 1.25, south: 0.75, noise: 4 } as const;
/** Densité maximale de la brume (opacité), avant le masque de lisibilité. */
export const FOG_MAX = 0.7;

export function atmosphereDrivers(ctx: AtmosphereContext, options: DeriveOptions = {}): AtmosphereDrivers {
  const streams = options.streams ?? AMBIANCE_STREAMS;
  const { seed, chunkX: X, chunkY: Y, biomes } = ctx;
  const world = draw(streams, `${seed}:atmo:monde`);
  const hour0 = world.next() * 24;
  const windBase = world.next() * 256;
  const n = (f: Field) => fieldNoise(streams, seed, f, X, Y);

  const rawHour = hour0 + HOUR_DRIFT.east * X + HOUR_DRIFT.south * Y + HOUR_DRIFT.noise * (n('hour') - 0.5);
  const hour = ((rawHour % 24) + 24) % 24;
  const swamp = biomes.SWAMP ?? 0;
  const highlands = biomes.HIGHLANDS ?? 0;

  const wet = clamp01(0.5 + 1.2 * (n('wet') - 0.5) + 0.04 * swamp - 0.02 * highlands);
  const cloud = clamp01((wet - 0.2) / 0.6);
  const precip = clamp01((wet - 0.6) / 0.5);
  const wind = clamp01(0.15 + 0.6 * n('wind') + 0.3 * precip);
  const windDir = windBase + 112 * (n('windDir') - 0.5);
  const mistHour = rampAt(hour).mist;
  const fog = clamp01(1.5 * (0.55 * n('mist') + 0.3 * mistHour + 0.1 * swamp + 0.2 * (wet - 0.5) - 0.35 * wind) - 0.3);
  const fogHeight = clamp01(0.3 + 0.3 * mistHour + 0.15 * fog);
  const cold = n('cold') - 0.35 * highlands < 0.1;
  return { hour, wet, cloud, precip, wind, windDir, fog, fogHeight, cold };
}

/** Étiquette de météo tirée des grandeurs continues (seuils fixes ; l'étiquette suit donc leur continuité). */
export function weatherOf(d: Pick<AtmosphereDrivers, 'precip' | 'wind' | 'fog' | 'cloud' | 'cold'>): Weather {
  if (d.precip >= 0.1) {
    if (d.cold) return WEATHER.SNOW;
    return d.precip >= 0.5 && d.wind >= 0.65 ? WEATHER.STORM : WEATHER.RAIN;
  }
  if (d.fog >= 0.3) return WEATHER.FOG;
  return d.cloud >= 0.5 ? WEATHER.CLOUDY : WEATHER.CLEAR;
}

/**
 * Atmosphère « brute » d'un secteur (avant le masque de lisibilité, `boundAtmosphere`). Pure et déterministe.
 * L'état transmis au passage de carte est `atmosphereForMap` (brute puis bornée sur la carte d'arrivée).
 */
export function deriveAtmosphere(ctx: AtmosphereContext, options: DeriveOptions = {}): AtmosphereState {
  const streams = options.streams ?? AMBIANCE_STREAMS;
  const d = atmosphereDrivers(ctx, options);
  const seed = draw(streams, `${ctx.seed}:${ctx.chunkX},${ctx.chunkY}:atmo`).nextUint32() & 0xffffff;
  return validateAtmosphere({
    hour: Math.round(d.hour * 4) % HOUR_STEPS,
    weather: weatherOf(d),
    precipitation: toByte(d.precip),
    windDir: ((Math.round(d.windDir) % 256) + 256) % 256,
    windForce: toByte(d.wind),
    cloudCover: toByte(d.cloud),
    fogDensity: toByte(FOG_MAX * d.fog),
    fogHeight: toByte(d.fogHeight),
    seed
  });
}

// ---------------------------------------------------------------------------------------------------------
// Transmission

export type Direction = 'NORTH' | 'EAST' | 'SOUTH' | 'WEST';
export const STEP: Record<Direction, [number, number]> = { EAST: [1, 0], WEST: [-1, 0], NORTH: [0, -1], SOUTH: [0, 1] };

/**
 * Plafonds de variation entre deux cartes voisines, sur l'état brut, quelles que soient les parts de biomes des deux
 * cartes. Pente d'un champ : au plus 1,5 × amplitude / maille par secteur (interpolation d'Hermite). Humidité :
 * 1,2 × 1,5 / 8 = 0,225, plus 0,06 de biomes = 0,285 par pas.
 */
export const TRANSITION_LIMITS = {
  /** Heures. 1,25 + 4 × 1,5 / 4 = 2,75 h, plus l'arrondi au quart d'heure. Par construction. */
  hour: 3,
  /** Crans de 1/256 de tour. 112 × 1,5 / 6 = 28 crans (39°), plus l'arrondi : ≤ 32 crans = 45°. Par construction. */
  windDir: 32,
  /** Octets. Couverture = (humidité − 0,2) / 0,6 : 0,285 / 0,6 × 255 = 121, plus l'arrondi. Par construction. */
  cloudCover: 128,
  /** Octets. Précipitations = (humidité − 0,6) / 0,5 : 0,285 / 0,5 × 255 = 145, plus l'arrondi. Par construction. */
  precipitation: 150,
  /** Octets. Force = 0,15 + 0,6 × bruit + 0,3 × précip. : (0,225 + 0,3 × 0,57) × 255 = 101, plus l'arrondi. Par construction. */
  windForce: 104,
  /** Octets. Borne théorique lâche (≈ 182) ; plafond MESURÉ (79 au pire sur 5 000 paires adverses), témoin. */
  fogDensity: 128
} as const;

/**
 * Étiquettes qui ne se suivent jamais d'une carte à la voisine : ciel clair et orage (« pas de midi clair suivi d'une
 * nuit d'orage »). Garanti par les seuils : clair ⇒ couverture < 0,5 ⇒ humidité < 0,5 ; orage ⇒ précipitations ≥ 0,5
 * ⇒ humidité ≥ 0,85 ; l'écart (0,35) dépasse la pente du champ d'humidité (0,285 par pas). L'heure, elle, ne bouge que
 * de 3 h au plus : midi ne devient jamais nuit en un pas.
 */
export const FORBIDDEN_TRANSITIONS: readonly [Weather, Weather][] = [[WEATHER.CLEAR, WEATHER.STORM]];

/** Écart circulaire d'heure, en heures. */
export function hourGap(a: AtmosphereState, b: AtmosphereState): number {
  const d = Math.abs(hourOf(a) - hourOf(b)) % 24;
  return Math.min(d, 24 - d);
}

/** Écart circulaire de direction du vent, en crans. */
export function windDirGap(a: AtmosphereState, b: AtmosphereState): number {
  const d = Math.abs(a.windDir - b.windDir) % 256;
  return Math.min(d, 256 - d);
}

/** Violations des plafonds de transition entre deux états voisins (liste vide : transition plausible). */
export function transitionViolations(a: AtmosphereState, b: AtmosphereState): string[] {
  const out: string[] = [];
  if (hourGap(a, b) > TRANSITION_LIMITS.hour) out.push(`heure ${hourOf(a)} → ${hourOf(b)}`);
  if (windDirGap(a, b) > TRANSITION_LIMITS.windDir) out.push(`vent ${a.windDir} → ${b.windDir}`);
  for (const f of ['cloudCover', 'precipitation', 'fogDensity', 'windForce'] as const) {
    if (Math.abs(a[f] - b[f]) > TRANSITION_LIMITS[f]) out.push(`${f} ${a[f]} → ${b[f]}`);
  }
  for (const [x, y] of FORBIDDEN_TRANSITIONS) {
    if ((a.weather === x && b.weather === y) || (a.weather === y && b.weather === x)) out.push(`météo ${a.weather} → ${b.weather}`);
  }
  return out;
}
