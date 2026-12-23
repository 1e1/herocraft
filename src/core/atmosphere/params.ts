/**
 * [SPEC-ATM-004] Paramètres de rendu tirés de l'état d'atmosphère : des nombres simples, prêts à devenir des
 * uniformes. Le cœur calcule, le rendu affiche.
 *
 * Compatibilité avec le rendu validé (toon à 3 bandes, ombres cuites, `[SPEC-RND-003]`, `[SPEC-RND-005]`) :
 * - le soleil garde sa direction (`SUN_DIR`, celle des ombres cuites) : seules sa couleur et sa force suivent l'heure ;
 * - les bandes du toon (`hcToonHi`, `hcToonMid`, `hcToonLo`, bande basse du kit) sont REMPLACÉES par des niveaux
 *   teintés : bande = ambiante + soleil × t, t = 1 / 0,49 / 0 ; à midi, ciel clair, on retombe exactement sur
 *   1,00 / 0,72 / 0,45 et 0,60 ;
 * - le gain de la carte de lumière (`hcMapGains.y`) est REMPLACÉ par `lightGain` (1,0 à midi, 2,2 la nuit) ;
 * - brume, ombres de nuages, précipitations, vent et masque de lisibilité S'AJOUTENT (corps réservés de la bibliothèque
 *   GLSL : `hcHeightFog`, `hcCloudShadow`, `hcLegibilityCap` ; composantes réservées de `hcAtmos`).
 */
import { HEIGHT_SCALE } from '../terrain/surface';
import { RGB, rampAt } from './ramps';
import { AtmosphereState, WEATHER, hourOf } from './state';

/** Direction vers le soleil, fixe : (1, 2, 1)/√6 (`BOARD_SUN_DIR` du rendu, `overlay.G` du cœur). */
export const SUN_DIR: RGB = [1 / Math.sqrt(6), 2 / Math.sqrt(6), 1 / Math.sqrt(6)];

/** Bandes du toon validé ([SPEC-RND-003]) : référence de midi clair. */
export const TOON_REFERENCE = { hi: 1, mid: 0.72, lo: 0.45, loKit: 0.6 } as const;
const MID_T = (TOON_REFERENCE.mid - TOON_REFERENCE.lo) / (TOON_REFERENCE.hi - TOON_REFERENCE.lo);

/** Assombrissement maximal d'une ombre de nuage à couverture pleine (multiplié par la couverture). */
export const CLOUD_SHADE_MAX = 0.35;
/** Taille d'un nuage, en unités monde (une tuile = 1). */
export const CLOUD_SIZE = 12;
/** Opacité moyenne d'un rideau de précipitations à intensité pleine (couverture moyenne des quads, A5). */
export const PRECIP_ALPHA = { rain: 0.06, snow: 0.08 } as const;
/** Nombre de quads de précipitations à intensité pleine (chapitre 10, niveau « vivant »). */
export const PRECIP_MAX_QUADS = 2400;
/** Épaisseur de la frange de la brume, en fraction du relief de la carte. */
export const FOG_FRINGE = 0.15;

/** Bornes du relief de la carte, en Y monde : la brume se règle en fraction de cet écart. */
export interface ReliefSpan {
  minY: number;
  maxY: number;
}
export const DEFAULT_RELIEF: ReliefSpan = { minY: 0, maxY: HEIGHT_SCALE };

export type PrecipitationKind = 'none' | 'rain' | 'snow';

export interface AtmosphereParams {
  /** Heure décimale de la carte. */
  hour: number;
  sunDir: RGB;
  /** Couleur et force du soleil (part des bandes au-dessus de la bande basse). */
  sunColor: RGB;
  /** Lumière ambiante = bande basse du terrain. */
  ambientColor: RGB;
  toonHi: RGB;
  toonMid: RGB;
  toonLo: RGB;
  toonLoKit: RGB;
  /** Gain de la carte de lumière (`boardLight`) : un feu compte peu à midi, beaucoup la nuit. */
  lightGain: number;
  /** Brume de hauteur : opacité `density · clamp((ceilingY − y) / thickness, 0, 1)`, Y monde. */
  fog: { color: RGB; density: number; ceilingY: number; thickness: number };
  /** Ombres de nuages : bruit en position monde × `scale`, décalé de `velocity · t` ; assombrit de `strength · ombre`. */
  cloud: { cover: number; strength: number; scale: number; velocity: [number, number] };
  precipitation: { kind: PrecipitationKind; intensity: number; alpha: number; quads: number };
  /** Vent global : direction unitaire en monde (x, z), force 0..1. Modulation locale : `windExposure`. */
  wind: { dirWorld: [number, number]; force: number };
}

const scale3 = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k];
const add3 = (a: RGB, b: RGB): RGB => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

export function precipitationKind(s: Pick<AtmosphereState, 'weather'>): PrecipitationKind {
  if (s.weather === WEATHER.RAIN || s.weather === WEATHER.STORM) return 'rain';
  return s.weather === WEATHER.SNOW ? 'snow' : 'none';
}

/** Opacité moyenne des précipitations de l'état (0 sans pluie ni neige). */
export function precipitationAlpha(s: Pick<AtmosphereState, 'weather' | 'precipitation'>): number {
  const kind = precipitationKind(s);
  return kind === 'none' ? 0 : PRECIP_ALPHA[kind] * (s.precipitation / 255);
}

/** Direction du vent dans le repère des tuiles (x est, y sud), unitaire. */
export function windVector(s: Pick<AtmosphereState, 'windDir'>): [number, number] {
  const a = (s.windDir / 256) * 2 * Math.PI;
  return [Math.cos(a), Math.sin(a)];
}

/** Paramètres de rendu d'un état, pour une carte de relief `relief` (Y monde). */
export function atmosphereParams(s: AtmosphereState, relief: ReliefSpan = DEFAULT_RELIEF): AtmosphereParams {
  const hour = hourOf(s);
  const ramp = rampAt(hour);
  const cover = s.cloudCover / 255;
  const kind = precipitationKind(s);
  const intensity = kind === 'none' ? 0 : s.precipitation / 255;
  const sunColor = scale3(ramp.sun, (1 - 0.45 * cover) * (1 - 0.25 * intensity));
  const ambientColor = scale3(ramp.ambient, 1 + 0.08 * cover);
  const span = Math.max(relief.maxY - relief.minY, 1e-6);
  const [wx, wy] = windVector(s);
  const force = s.windForce / 255;
  return {
    hour,
    sunDir: [...SUN_DIR],
    sunColor,
    ambientColor,
    toonHi: add3(ambientColor, sunColor),
    toonMid: add3(ambientColor, scale3(sunColor, MID_T)),
    toonLo: ambientColor,
    toonLoKit: scale3(ambientColor, TOON_REFERENCE.loKit / TOON_REFERENCE.lo),
    lightGain: ramp.lightGain,
    fog: {
      color: ramp.fog,
      density: s.fogDensity / 255,
      ceilingY: relief.minY + (s.fogHeight / 255) * span,
      thickness: FOG_FRINGE * span
    },
    cloud: {
      cover,
      strength: CLOUD_SHADE_MAX * cover,
      scale: 1 / CLOUD_SIZE,
      velocity: [wx * (0.3 + 1.2 * force), -wy * (0.3 + 1.2 * force)]
    },
    precipitation: { kind, intensity, alpha: kind === 'none' ? 0 : PRECIP_ALPHA[kind] * intensity, quads: Math.round(PRECIP_MAX_QUADS * intensity) },
    wind: { dirWorld: [wx, -wy], force }
  };
}

/** Opacité de la brume à la cote `y` (Y monde), avant le masque de lisibilité. */
export function fogOpacity(p: Pick<AtmosphereParams, 'fog'>, y: number): number {
  const t = (p.fog.ceilingY - y) / p.fog.thickness;
  return p.fog.density * (t <= 0 ? 0 : t >= 1 ? 1 : t);
}

/**
 * Proposition d'empaquetage en `vec4` pour la bibliothèque GLSL (`board-glsl.ts`). Les quatre premiers remplacent
 * les valeurs actuelles ; les suivants sont nouveaux (ou prennent les composantes réservées de `hcAtmos`).
 */
export function atmosphereUniforms(p: AtmosphereParams): Record<string, [number, number, number, number]> {
  return {
    hcToonHi: [...p.toonHi, 1],
    hcToonMid: [...p.toonMid, 1],
    hcToonLo: [...p.toonLo, 1],
    hcToonLoKit: [...p.toonLoKit, 1],
    /** x plafond (Y monde), y épaisseur de la frange, z densité, w libre. */
    hcFog: [p.fog.ceilingY, p.fog.thickness, p.fog.density, 0],
    hcFogColor: [...p.fog.color, 0],
    /** x échelle, y couverture, z force de l'ombre, w libre. */
    hcCloud: [p.cloud.scale, p.cloud.cover, p.cloud.strength, 0],
    /** xy vitesse des nuages (monde, unités/s), z force du vent, w gain de la carte de lumière (remplace hcMapGains.y). */
    hcWind: [p.cloud.velocity[0], p.cloud.velocity[1], p.wind.force, p.lightGain]
  };
}
