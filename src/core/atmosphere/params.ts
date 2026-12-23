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

/**
 * [SPEC-ATM-007] Niveau d'accentuation de l'atmosphère (maquette, en attente de validation). `actuel` : les réglages
 * d'origine (A4), inchangés. `franc`, `fort` : nuit plus sombre, brume plus dense avec des bancs de brouillard, ciel de
 * pluie plombé, sol mouillé, voile de pluie. La lisibilité reste garantie par le même modèle (LIS-1, LIS-2) : on baisse
 * l'atténuation du masque sur le squelette et les points clés, et l'état est borné par le masque comme avant.
 */
export type AccentLevel = 'actuel' | 'franc' | 'fort';
export const ACCENT_LEVELS: readonly AccentLevel[] = ['actuel', 'franc', 'fort'];

export interface AccentTuning {
  /** Lumière (soleil et ambiante) en pleine nuit, en part de la rampe d'origine. */
  nightLight: number;
  /** Désaturation de l'ambiante de nuit vers son gris (0..1) : moins de bleu, sol sec hors de la gamme de l'eau. */
  nightDesat: number;
  /** Gain des lumières de la carte en pleine nuit, en part de la rampe d'origine (feux, lanternes, lave). */
  nightLightGain: number;
  /** Désaturation de l'eau en pleine nuit (0..1, rendu). */
  nightWater: number;
  /** Densité de la brume, en part de l'état (plafonnée à `FOG_DENSITY_CAP`). */
  fogDensity: number;
  /** Frange de la brume, en part de `FOG_FRINGE` (plus large : bord haut plus doux). */
  fogFringe: number;
  /** Opacité maximale des bancs de brouillard (0 : aucun), pondérée par la propension de l'heure et la brume de l'état. */
  fogBanks: number;
  /** Force des ombres de nuages, en part de `CLOUD_SHADE_MAX`. */
  cloudShade: number;
  /** Atténuation du soleil par la couverture, en part de l'origine (0,45 × couverture). */
  overcast: number;
  /** Voile de pluie (rideaux, lointains), opacité maximale × intensité × couverture. */
  rainVeil: number;
  /** Sol mouillé : assombrissement relatif de l'albédo sous la pluie, × intensité. */
  rainWet: number;
  /** Atténuation du masque de lisibilité sur le squelette et sur un point clé (`LEGIBILITY_ATTENUATION` d'origine). */
  attPath: number;
  attKey: number;
}

export const ACCENT: Readonly<Record<AccentLevel, AccentTuning>> = Object.freeze({
  actuel: { nightLight: 1, nightDesat: 0, nightLightGain: 1, nightWater: 0, fogDensity: 1, fogFringe: 1, fogBanks: 0, cloudShade: 1, overcast: 1, rainVeil: 0, rainWet: 0, attPath: 0.5, attKey: 0.15 },
  franc: { nightLight: 0.55, nightDesat: 0.55, nightLightGain: 1.35, nightWater: 0.45, fogDensity: 1.6, fogFringe: 1.8, fogBanks: 0.3, cloudShade: 1.45, overcast: 1.35, rainVeil: 0.45, rainWet: 0.45, attPath: 0.2, attKey: 0.08 },
  fort: { nightLight: 0.38, nightDesat: 0.7, nightLightGain: 1.7, nightWater: 0.6, fogDensity: 2.2, fogFringe: 2.2, fogBanks: 0.55, cloudShade: 1.8, overcast: 1.6, rainVeil: 0.65, rainWet: 0.6, attPath: 0.12, attKey: 0.06 }
});
/** Densité maximale de la brume après accentuation. */
export const FOG_DENSITY_CAP = 0.95;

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
  /** [SPEC-ATM-007] Niveau d'accentuation et part de nuit de l'heure (rampe). */
  accent: AccentLevel;
  night: number;
  /** Désaturation de l'eau (rendu) : part de nuit × `nightWater`. */
  waterDesat: number;
  /**
   * Brume de hauteur : opacité `density · clamp((ceilingY − y) / thickness, 0, 1)`, Y monde. `banks` : opacité maximale
   * des bancs de brouillard (motif localisé qui dérive avec le vent, même couleur).
   */
  fog: { color: RGB; density: number; ceilingY: number; thickness: number; banks: number };
  /** Pluie ou neige (sans particules, A5) : voile maximal (rideaux, lointains), sol mouillé (pluie seulement), neige. */
  rain: { veil: number; wet: number; snow: boolean };
  /** Atténuation du masque de lisibilité (squelette, point clé), voir `legibilityAttenuation`. */
  legibility: { path: number; key: number };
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

const clamp01 = (v: number) => (v <= 0 ? 0 : v >= 1 ? 1 : v);

/** Paramètres de rendu d'un état, pour une carte de relief `relief` (Y monde), au niveau d'accentuation `accent`. */
export function atmosphereParams(s: AtmosphereState, relief: ReliefSpan = DEFAULT_RELIEF, accent: AccentLevel = 'actuel'): AtmosphereParams {
  const A = ACCENT[accent];
  const hour = hourOf(s);
  const ramp = rampAt(hour);
  const cover = s.cloudCover / 255;
  const kind = precipitationKind(s);
  const intensity = kind === 'none' ? 0 : s.precipitation / 255;
  const nw = ramp.night;
  // nuit : lumière réduite, ambiante ramenée vers son gris (niveau `actuel` : facteurs 1 et 0, rampes d'origine)
  const kNight = 1 - nw * (1 - A.nightLight);
  const overcast = Math.min(0.9, 0.45 * A.overcast);
  const sunColor = scale3(ramp.sun, (1 - overcast * cover) * (1 - 0.25 * intensity) * kNight);
  let amb = ramp.ambient;
  const desat = nw * A.nightDesat;
  if (desat > 0) {
    const g = (amb[0] + amb[1] + amb[2]) / 3;
    amb = [amb[0] + (g - amb[0]) * desat, amb[1] + (g - amb[1]) * desat, amb[2] + (g - amb[2]) * desat];
  }
  const ambientColor = scale3(amb, (1 + 0.08 * cover) * kNight);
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
    lightGain: ramp.lightGain * (1 + nw * (A.nightLightGain - 1)),
    accent,
    night: nw,
    waterDesat: nw * A.nightWater,
    fog: {
      color: ramp.fog,
      density: Math.min(FOG_DENSITY_CAP, (s.fogDensity / 255) * A.fogDensity),
      ceilingY: relief.minY + (s.fogHeight / 255) * span,
      thickness: FOG_FRINGE * A.fogFringe * span,
      // bancs : à l'aube (propension de l'heure au-delà de 0,6) et dans un état brumeux
      banks: A.fogBanks * clamp01((ramp.mist - 0.6) / 0.4 + 1.5 * (s.fogDensity / 255))
    },
    rain: { veil: A.rainVeil * intensity * cover, wet: kind === 'rain' ? A.rainWet * intensity : 0, snow: kind === 'snow' },
    legibility: { path: A.attPath, key: A.attKey },
    cloud: {
      cover,
      strength: Math.min(0.9, CLOUD_SHADE_MAX * A.cloudShade) * cover,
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
    hcWind: [p.cloud.velocity[0], p.cloud.velocity[1], p.wind.force, p.lightGain],
    /** [SPEC-ATM-007] x atténuation sur le squelette, y sur un point clé, z désaturation de l'eau (nuit), w bancs de brouillard. */
    hcAccent: [p.legibility.path, p.legibility.key, p.waterDesat, p.fog.banks],
    /** x voile de pluie ou de neige, y sol mouillé, z 1 si neige, w libre (variante de pluie, rendu). */
    hcRain: [p.rain.veil, p.rain.wet, p.rain.snow ? 1 : 0, 0]
  };
}
