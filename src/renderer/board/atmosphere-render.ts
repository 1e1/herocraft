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
  deriveAtmosphere,
  legibilityBoard,
  reliefSpan
} from '../../core/atmosphere';
import { KEY_LEVEL, PATH_LEVEL } from '../../core/board';
import type { BoardMaps } from '../../core/board';
import type { GeneratedMap } from '../../core/types';
import type { SurfaceOptions } from '../../core/terrain/surface';

export type AtmosphereChoice = ReferenceName | 'carte';
export const ATMOSPHERE_CHOICES: readonly AtmosphereChoice[] = ['midi', 'pluie', 'brume', 'nuit', 'carte'];
/** Défaut : midi clair (rendu validé inchangé) tant que le propriétaire n'a pas jugé la maquette. */
export const DEFAULT_ATMOSPHERE: AtmosphereChoice = 'midi';

export function atmosphereFromUrl(v: string | null): AtmosphereChoice {
  return ATMOSPHERE_CHOICES.includes(v as AtmosphereChoice) ? (v as AtmosphereChoice) : DEFAULT_ATMOSPHERE;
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
export function resolveAtmosphere(choice: AtmosphereChoice, map: GeneratedMap, board: LegibilityBoard | null, surface: SurfaceOptions): ResolvedAtmosphere {
  const raw = choice === 'carte' ? deriveAtmosphere(atmosphereContext(map)) : REFERENCE_ATMOSPHERES[choice];
  if (!board) return { choice, raw, state: raw, params: atmosphereParams(raw, reliefSpan(map, surface)), board: null, report: null };
  const state = boundAtmosphere(raw, board);
  return { choice, raw, state, params: atmosphereParams(state, board.relief), board, report: checkAtmosphere(state, board) };
}

const glf = (n: number) => {
  const s = n.toFixed(6);
  return s.includes('.') ? s : `${s}.0`;
};

/**
 * Corps GLSL de `hcLegibilityCap` : l'atténuation `k` de `legibilityAttenuation` (cœur, [SPEC-ATM-005]) pour l'octet
 * de masque lu en bilinéaire (`legibility` dans 0..1). Écrit à partir des constantes du cœur, pas recopié. Le corps
 * n'utilise que `float`, des opérations et un ternaire : le témoin l'évalue tel quel (types retirés) sur les 256 octets.
 */
export function legibilityCapGlsl(): string {
  const { path, key } = LEGIBILITY_ATTENUATION;
  return [
    'float hcLegibilityCap(float legibility) {',
    '  float m = legibility * 255.0;',
    `  return m <= ${glf(PATH_LEVEL)} ? 1.0 + (${glf(path)} - 1.0) * (m / ${glf(PATH_LEVEL)}) : ${glf(path)} + (${glf(key)} - ${glf(path)}) * ((m - ${glf(PATH_LEVEL)}) / ${glf(KEY_LEVEL - PATH_LEVEL)});`,
    '}'
  ].join('\n');
}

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
}

/** Uniformes A4 de l'état : `atmosphereUniforms` du cœur, w des nuages = décalage tiré de la graine. */
export function atmosphereUniformValues(p: AtmosphereParams, state: Pick<AtmosphereState, 'seed'>): AtmosphereUniformValues {
  const u = atmosphereUniforms(p);
  return {
    fog: [u.hcFog[0], u.hcFog[1], u.hcFog[2], 0],
    fogColor: [u.hcFogColor[0], u.hcFogColor[1], u.hcFogColor[2]],
    cloud: [u.hcCloud[0], u.hcCloud[1], u.hcCloud[2], cloudSeedOffset(state.seed)],
    wind: [u.hcWind[0], u.hcWind[1], u.hcWind[2], u.hcWind[3]]
  };
}

/** Uniformes neutres : ni brume ni nuage. */
export function neutralAtmosphereUniforms(): AtmosphereUniformValues {
  return { fog: [0, 1, 0, 0], fogColor: [0, 0, 0], cloud: [1 / 12, 0, 0, 0], wind: [0, 0, 0, 1] };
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
  return { clear, hemiDiffuse: mul(R.hemiDiffuse, amb), hemiGround: mul(R.hemiGround, amb), sunDiffuse: mul(R.sunDiffuse, sun) };
}
