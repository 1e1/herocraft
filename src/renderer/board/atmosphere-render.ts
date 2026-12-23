/**
 * [SPEC-RND-007] Atmosphère affichée (jalon A4, partie rendu ; maquette, en attente de validation).
 *
 * Le cœur (`src/core/atmosphere/`, [SPEC-ATM-001…006]) calcule l'état d'une carte et ses paramètres ; ce module les
 * choisit, les borne par le masque de lisibilité et les traduit pour la scène :
 * - choix de l'atmosphère (`midi`, `pluie`, `brume`, `nuit` : états de référence du cœur ; `carte` : état dérivé de la
 *   carte, comportement visé par le plan). **Défaut : `midi`** tant que le propriétaire n'a pas validé ; à midi clair les
 *   paramètres du cœur redonnent exactement les constantes du rendu validé (le rendu ne change pas d'un pixel) ;
 * - état affiché = état choisi borné par le masque de la carte (`boundAtmosphere`) : un état de référence brut peut
 *   sortir de LIS-1 / LIS-2 (la brume de référence le fait sur toutes les cartes), la lisibilité prime ;
 * - atténuation de lisibilité en GLSL (`hcLegibilityCap`), écrite à partir des constantes du cœur
 *   (`LEGIBILITY_ATTENUATION`, `PATH_LEVEL`, `KEY_LEVEL`) : même formule que `legibilityAttenuation` (témoin) ;
 * - teinte de l'heure hors du toon : fond de scène (vide autour du diorama) et lumières de Babylon, qui n'éclairent plus
 *   que le héros, les gabarits procéduraux et les bâtiments du joueur (les familles du plateau ont le greffon).
 */
import {
  AccentLevel,
  ACCENT_LEVELS,
  AtmosphereParams,
  AtmosphereState,
  LEGIBILITY_ATTENUATION,
  LegibilityBoard,
  LegibilityReport,
  REFERENCE_ATMOSPHERES,
  ReferenceName,
  TOON_REFERENCE,
  atmosphereContext,
  atmosphereParams,
  atmosphereUniforms,
  boundAtmosphere,
  checkAtmosphere,
  decodeAtmosphere,
  deriveAtmosphere,
  legibilityBoard,
  reliefSpan
} from '../../core/atmosphere';
import { KEY_LEVEL, PATH_LEVEL } from '../../core/board';
import type { BoardMaps } from '../../core/board';
import type { GeneratedMap } from '../../core/types';
import type { SurfaceOptions } from '../../core/terrain/surface';

/**
 * [SPEC-RND-007] Exploration (A4, accentuation) : états jamais vus jusqu'ici, chacun exactement l'état dérivé du secteur
 * (0, 0) d'une graine du jeu (choisis parmi s0…s199) : aube s38 (6 h 30, clair), crépuscule s96 (18 h 30, clair),
 * orage s20 (14 h, précipitations 0,8), neige s108 (14 h 30, 0,8).
 */
export const EXPLORATION_BYTES = {
  aube: [26, 0, 0, 66, 113, 0, 0, 141, 1, 248, 70, 89],
  crepuscule: [74, 0, 0, 175, 63, 0, 1, 99, 1, 11, 243, 93],
  orage: [56, 3, 204, 26, 191, 255, 6, 78, 1, 175, 189, 157],
  neige: [58, 5, 204, 243, 119, 255, 72, 93, 1, 48, 236, 53]
} as const;
export type ExplorationName = keyof typeof EXPLORATION_BYTES;
const EXPLORATION: Record<ExplorationName, AtmosphereState> = Object.fromEntries(Object.entries(EXPLORATION_BYTES).map(([k, v]) => [k, decodeAtmosphere(Uint8Array.from(v))])) as Record<ExplorationName, AtmosphereState>;

export type AtmosphereChoice = ReferenceName | ExplorationName | 'carte';
export const ATMOSPHERE_CHOICES: readonly AtmosphereChoice[] = ['midi', 'pluie', 'brume', 'nuit', 'aube', 'crepuscule', 'orage', 'neige', 'carte'];
/** Défaut : midi clair (rendu validé inchangé) tant que le propriétaire n'a pas jugé la maquette. */
export const DEFAULT_ATMOSPHERE: AtmosphereChoice = 'midi';

export function atmosphereFromUrl(v: string | null): AtmosphereChoice {
  return ATMOSPHERE_CHOICES.includes(v as AtmosphereChoice) ? (v as AtmosphereChoice) : DEFAULT_ATMOSPHERE;
}

/** [SPEC-ATM-007] Niveau d'accentuation : `actuel` par défaut (réglages de la première maquette). */
export const DEFAULT_ACCENT: AccentLevel = 'actuel';
export function accentFromUrl(v: string | null): AccentLevel {
  return ACCENT_LEVELS.includes(v as AccentLevel) ? (v as AccentLevel) : DEFAULT_ACCENT;
}

/**
 * Variante de la pluie (sans gouttes, A5) : `averses` (averses localisées, intensité en cloche autour de leur centre,
 * qui dérivent avec le vent ; sol mouillé et rideaux sous les averses) ou `voile` (voile doux uniforme qui estompe les
 * lointains ; sol mouillé partout).
 */
export type RainVariant = 'averses' | 'voile';
export const RAIN_VARIANTS: readonly RainVariant[] = ['averses', 'voile'];
export const DEFAULT_RAIN_VARIANT: RainVariant = 'averses';
export function rainVariantFromUrl(v: string | null): RainVariant {
  return RAIN_VARIANTS.includes(v as RainVariant) ? (v as RainVariant) : DEFAULT_RAIN_VARIANT;
}

/** Atmosphère résolue pour une carte. */
export interface ResolvedAtmosphere {
  choice: AtmosphereChoice;
  /** État choisi (référence ou dérivé de la carte), avant le masque. */
  raw: AtmosphereState;
  /** État affiché : borné par le masque de la carte (égal à `raw` sans cartes de plateau). */
  state: AtmosphereState;
  params: AtmosphereParams;
  /** Masque et cotes (null si le mode de rendu ne lit pas les cartes : brume et nuages sont alors coupés). */
  board: LegibilityBoard | null;
  report: LegibilityReport | null;
}

/** Masque de lisibilité de la carte (cœur, `legibilityBoard`), à partir de ses cartes de plateau. Une fois par carte. */
export function mapLegibility(map: GeneratedMap, maps: Pick<BoardMaps, 'width' | 'height' | 'overlay'>, surface: SurfaceOptions): LegibilityBoard {
  return legibilityBoard(map, maps, surface);
}

/**
 * Atmosphère `choice` sur la carte `map`. Avec le masque de la carte (`board`), même calcul que `atmosphereForMap`
 * (état borné par le masque, paramètres au relief de la carte) ; sans, paramètres de l'état brut (toon et lumières
 * seulement, le shader coupe brume et nuages faute de masque).
 */
export function resolveAtmosphere(choice: AtmosphereChoice, map: GeneratedMap, board: LegibilityBoard | null, surface: SurfaceOptions, accent: AccentLevel = DEFAULT_ACCENT): ResolvedAtmosphere {
  const raw = choice === 'carte' ? deriveAtmosphere(atmosphereContext(map)) : choice in EXPLORATION ? EXPLORATION[choice as ExplorationName] : REFERENCE_ATMOSPHERES[choice as ReferenceName];
  if (!board) return { choice, raw, state: raw, params: atmosphereParams(raw, reliefSpan(map, surface), accent), board: null, report: null };
  const state = boundAtmosphere(raw, board, accent);
  return { choice, raw, state, params: atmosphereParams(state, board.relief, accent), board, report: checkAtmosphere(state, board, accent) };
}

const glf = (n: number) => {
  const s = n.toFixed(6);
  return s.includes('.') ? s : `${s}.0`;
};

/**
 * Corps GLSL de `hcLegibilityCap` : l'atténuation `k` de `legibilityAttenuation` (cœur, [SPEC-ATM-005]) pour l'octet
 * de masque lu en bilinéaire (`legibility` dans 0..1). Niveaux du masque écrits à partir des constantes du cœur ;
 * atténuations du squelette et d'un point clé lues dans `hcAccent.xy` (celles du niveau d'accentuation,
 * `AtmosphereParams.legibility` ; d'origine `LEGIBILITY_ATTENUATION`). Le corps n'utilise que `float`, des opérations et
 * un ternaire : le témoin l'évalue tel quel (types retirés) sur les 256 octets.
 */
export function legibilityCapGlsl(): string {
  return [
    'float hcLegibilityCap(float legibility) {',
    '  float m = legibility * 255.0;',
    `  return m <= ${glf(PATH_LEVEL)} ? 1.0 + (hcAccent.x - 1.0) * (m / ${glf(PATH_LEVEL)}) : hcAccent.x + (hcAccent.y - hcAccent.x) * ((m - ${glf(PATH_LEVEL)}) / ${glf(KEY_LEVEL - PATH_LEVEL)});`,
    '}'
  ].join('\n');
}
/** Atténuations d'origine (niveau `actuel`), pour mémoire du témoin. */
export const ORIGINAL_ATTENUATION = LEGIBILITY_ATTENUATION;

/** Graine des nuages → décalage du bruit (unités de bruit), entier : même motif sur deux téléviseurs. */
export function cloudSeedOffset(seed: number): number {
  return (seed % 1021) + 0.5;
}

/** Uniformes A4 du greffon, tirés des paramètres du cœur (`atmosphereUniforms`, w libres utilisés ici). */
export interface AtmosphereUniformValues {
  /** x plafond (Y monde), y épaisseur de la frange, z densité, w libre (0). */
  fog: [number, number, number, number];
  fogColor: [number, number, number];
  /** x échelle, y couverture, z force de l'ombre, w décalage du bruit (graine). */
  cloud: [number, number, number, number];
  /** xy vitesse des nuages (monde, unités/s), z force du vent, w gain de la carte de lumière. */
  wind: [number, number, number, number];
  /** [SPEC-ATM-007] x, y atténuations du masque (squelette, point clé), z désaturation de l'eau (nuit), w bancs. */
  accent: [number, number, number, number];
  /** x voile de pluie ou de neige, y sol mouillé, z 1 si neige, w variante (0 averses, 1 voile). */
  rain: [number, number, number, number];
}

/** Uniformes A4 de l'état : `atmosphereUniforms` du cœur, w des nuages = décalage tiré de la graine. */
export function atmosphereUniformValues(p: AtmosphereParams, state: Pick<AtmosphereState, 'seed'>, variant: RainVariant = DEFAULT_RAIN_VARIANT): AtmosphereUniformValues {
  const u = atmosphereUniforms(p);
  return {
    // w : forme de la frange, quadratique dès qu'on accentue (bord haut sans cassure)
    fog: [u.hcFog[0], u.hcFog[1], u.hcFog[2], p.accent === 'actuel' ? 0 : 1],
    fogColor: [u.hcFogColor[0], u.hcFogColor[1], u.hcFogColor[2]],
    cloud: [u.hcCloud[0], u.hcCloud[1], u.hcCloud[2], cloudSeedOffset(state.seed)],
    wind: [u.hcWind[0], u.hcWind[1], u.hcWind[2], u.hcWind[3]],
    accent: [u.hcAccent[0], u.hcAccent[1], u.hcAccent[2], u.hcAccent[3]],
    rain: [u.hcRain[0], u.hcRain[1], u.hcRain[2], variant === 'voile' ? 1 : 0]
  };
}

/** Uniformes neutres : ni brume ni nuage. */
export function neutralAtmosphereUniforms(): AtmosphereUniformValues {
  const a = LEGIBILITY_ATTENUATION;
  return { fog: [0, 1, 0, 0], fogColor: [0, 0, 0], cloud: [1 / 12, 0, 0, 0], wind: [0, 0, 0, 1], accent: [a.path, a.key, 0, 0], rain: [0, 0, 0, 0] };
}

/** Mélange linéaire de deux jeux d'uniformes (transition au passage de carte). `t` = 0 : `a` exactement ; 1 : `b`. */
export function mixAtmosphereUniforms(a: AtmosphereUniformValues, b: AtmosphereUniformValues, t: number): AtmosphereUniformValues {
  const m = <T extends number[]>(x: T, y: T): T => x.map((v, i) => v + (y[i] - v) * t) as T;
  return { fog: m(a.fog, b.fog), fogColor: m(a.fogColor, b.fogColor), cloud: m(a.cloud, b.cloud), wind: m(a.wind, b.wind), accent: m(a.accent, b.accent), rain: m(a.rain, b.rain) };
}

/** Lumières de Babylon et fond de scène du rendu validé (midi clair), ceux de `diorama-scene.ts`. */
export const SCENE_LOOK_REFERENCE = {
  clear: [0.05, 0.07, 0.1] as const,
  hemiDiffuse: [1.0, 0.98, 0.95] as const,
  hemiGround: [0.2, 0.22, 0.25] as const,
  sunDiffuse: [1.0, 0.92, 0.8] as const
};

export interface SceneLook {
  clear: [number, number, number];
  hemiDiffuse: [number, number, number];
  hemiGround: [number, number, number];
  sunDiffuse: [number, number, number];
}

/**
 * Teinte de l'heure hors du toon. Les lumières de Babylon (héros, gabarits) sont mises à l'échelle canal par canal par
 * le rapport ambiante / ambiante de midi (hémisphérique) et soleil / soleil de midi (directionnelle) : le héros prend la
 * couleur de l'heure comme le plateau, sans brume ni ombre de nuage. Fond de scène : même rapport que l'ambiante,
 * désaturé par la couverture nuageuse, tiré vers la couleur de la brume par sa densité. À midi clair, rapports = 1 :
 * valeurs du rendu validé exactement.
 */
export function sceneLook(p: AtmosphereParams): SceneLook {
  const R = SCENE_LOOK_REFERENCE;
  const amb = p.ambientColor.map(c => c / TOON_REFERENCE.lo);
  const sunRef = TOON_REFERENCE.hi - TOON_REFERENCE.lo;
  const sun = p.sunColor.map(c => c / sunRef);
  const mul = (a: readonly number[], k: number[]): [number, number, number] => [a[0] * k[0], a[1] * k[1], a[2] * k[2]];
  let clear = mul(R.clear, amb);
  const cover = p.cloud.cover;
  if (cover > 0) {
    const g = (clear[0] + clear[1] + clear[2]) / 3;
    clear = clear.map(c => c + (g - c) * 0.6 * cover) as [number, number, number];
  }
  const d = p.fog.density;
  if (d > 0) clear = clear.map((c, i) => c + (p.fog.color[i] * 0.35 - c) * Math.min(1, d)) as [number, number, number];
  // [SPEC-ATM-007] pluie : ciel plombé (fond assombri par le voile)
  if (p.rain.veil > 0 && !p.rain.snow) {
    const lead = [0.16, 0.17, 0.19];
    const k = Math.min(1, 2 * p.rain.veil);
    clear = clear.map((c, i) => c + (lead[i] - c) * k) as [number, number, number];
  }
  return { clear, hemiDiffuse: mul(R.hemiDiffuse, amb), hemiGround: mul(R.hemiGround, amb), sunDiffuse: mul(R.sunDiffuse, sun) };
}
