/**
 * [SPEC-RND-005] Greffon de matériau du plateau (`MaterialPluginBase`), un par matériau des familles terrain, kit et
 * eau ([SPEC-WAT-003], A3), sur les `StandardMaterial` existants (verdict de l'essai de dérisquage A1 : `tools/probes/reports/a1-shaders/`).
 *
 * Point d'accroche : `CUSTOM_FRAGMENT_BEFORE_FOG`, après le calcul de `color` et avant brouillard et traitement
 * d'image. La couleur y est RECALCULÉE par `hcShade(albedo, normalW, vPositionW)` de la bibliothèque commune :
 * l'albédo garde couleurs de sommet, atlas et couleur diffuse du matériau (`baseColor.rgb * diffuseColor`), la
 * normale est celle du sommet transformée par la matrice d'instance (thin instances comprises). Le crochet
 * `CUSTOMUSERLIGHTING` (appelé pour chaque lumière, sans les distinguer) n'est PAS utilisé : il quantifie aussi
 * l'hémisphérique et donne plus de trois niveaux (mesuré par l'essai).
 *
 * Actif, le greffon coupe l'éclairage de Babylon sur le matériau (`disableLighting`) : rien n'est calculé deux
 * fois ; il force alors les normales (`_needNormals`), que Babylon ne demande plus sans lumière.
 * Inactif (`enabled = false`), son code est retiré par les défines et l'éclairage d'origine rétabli.
 */
import { MaterialPluginBase } from '@babylonjs/core/Materials/materialPluginBase';
import type { Material } from '@babylonjs/core/Materials/material';
import type { MaterialDefines } from '@babylonjs/core/Materials/materialDefines';
import type { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import type { UniformBuffer } from '@babylonjs/core/Materials/uniformBuffer';
import type { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { Scene } from '@babylonjs/core/scene';
import type { AbstractEngine } from '@babylonjs/core/Engines/abstractEngine';
import type { SubMesh } from '@babylonjs/core/Meshes/subMesh';
import type { Nullable } from '@babylonjs/core/types';
import { ShaderStore } from '@babylonjs/core/Engines/shaderStore';
import { BOARD_FLUID_SAMPLER, BOARD_GLSL, BOARD_GLSL_INCLUDE, BOARD_GROUND_SAMPLER, BOARD_LEGIBILITY_SAMPLER, BOARD_SAMPLERS, BOARD_UBO } from './board-glsl';
import { FIELD_RANGE } from './water-surface';
import { MAX_KEYS, type SolLook } from './ground-sol';
import type { AtmosphereUniformValues } from './atmosphere-render';

/** Familles du greffon : terrain, kit, et surface des fluides ([SPEC-WAT-003], A3). */
export type BoardFamily = 'terrain' | 'kit' | 'water';

/**
 * Niveau de rendu du plateau. `controle` : maquette + masque de chemin en couleur (orientation des cartes).
 * `toon-sol` : [SPEC-TEX-002] toon + cartes + sol net (A2, étape 1, maquette) ; `toon-sol-biomes` : idem, couleur de
 * chaque tuile prise sur son biome dominant (limites de biome nettes, voir `ground-sol.ts`). `toon-eau` : [SPEC-WAT-003]
 * `toon-sol` + surface de l'eau et de la lave (A3, maquette ; relief continu seulement).
 */
export type BoardShadingMode = 'actuel' | 'toon' | 'toon-cartes' | 'controle' | 'toon-sol' | 'toon-sol-biomes' | 'toon-eau';
export const BOARD_SHADING_MODES: readonly BoardShadingMode[] = ['actuel', 'toon', 'toon-cartes', 'controle', 'toon-sol', 'toon-sol-biomes', 'toon-eau'];

/**
 * [SPEC-RND-005] Rendu du jeu au chargement (décision du propriétaire du 22/12/2026, maquettes A1 à A3 validées) :
 * toon à 3 bandes + ombres et lumière de carte + sol net + surface de l'eau et de la lave. `actuel` (le rendu
 * d'avant, couleurs de sommet et éclairage de Babylon) reste accessible pour comparer (`?toon=actuel` ou `?toon=0`,
 * panneau de débogage).
 */
export const DEFAULT_BOARD_SHADING: BoardShadingMode = 'toon-eau';

export function modeReadsMaps(mode: BoardShadingMode): boolean {
  return mode === 'toon-cartes' || mode === 'controle' || modeGround(mode);
}

/** [SPEC-TEX-002] Le sol net est-il actif dans ce mode ? (famille terrain seulement) */
export function modeGround(mode: BoardShadingMode): boolean {
  return mode === 'toon-sol' || mode === 'toon-sol-biomes' || mode === 'toon-eau';
}

/** [SPEC-WAT-003] La surface des fluides est-elle affichée dans ce mode ? (relief continu seulement) */
export function modeWater(mode: BoardShadingMode): boolean {
  return mode === 'toon-eau';
}

/** Paramètres partagés par tous les greffons d'une scène (une seule instance, lue à chaque liaison). */
export interface BoardShadingParams {
  mode: BoardShadingMode;
  /** Vers le soleil, normalisé. */
  sunDir: [number, number, number];
  /** `boardUvTransform` de la carte courante. */
  xform: readonly [number, number, number, number];
  /** rgb = niveau × teinte des trois bandes. */
  toonHi: [number, number, number];
  toonMid: [number, number, number];
  toonLo: [number, number, number];
  /** Bande basse du kit (pièces sombres moins noires côté caméra) ; défaut : celle du terrain. */
  toonLoKit: [number, number, number];
  /** Seuils de N·L (0,50 et 0,15) et largeur d'anticrénelage (× fwidth). */
  thresholds: [number, number, number];
  /** Part de l'occlusion par famille (chapitre 07, f : 60 % sur le sol). */
  aoStrength: Record<BoardFamily, number>;
  lightGain: number;
  /** Lumière ajoutée par famille : gain et part reçue par les faces verticales (voir `LIGHT_LOOK`). */
  lightFamily: Record<BoardFamily, { gain: number; side: number }>;
  /** Demi-largeur du bord d'ombre, unités monde. */
  shadowSoftness: number;
  /** Plage de la hauteur d'ombre codée sur un octet (SHADOW_RANGE). */
  shadowRange: number;
  /** Temps de rendu (s), 0 en temps figé. */
  time: number;
  /** Force de l'ombre portée (1 = bande basse pleine) et rayon du flou (texels). */
  shadowStrength: number;
  shadowBlur: number;
  /** Ombre du héros : x, cote du sol, z (monde, centre de l'empreinte), rayon (0 = aucune). */
  hero: [number, number, number, number];
  overlay: BaseTexture | null;
  boardLight: BaseTexture | null;
  /** [SPEC-TEX-002] Palette par tuile (W × H, au plus proche) et réglages du sol net. */
  tiles: BaseTexture | null;
  /** Taille de la carte en tuiles et relief continu (vrai) ou terrasses. */
  grid: { width: number; height: number; organic: boolean };
  sol: SolLook;
  pathColor: readonly [number, number, number];
  /** Points clés arrondis (`keyShapes`, coordonnées de grille) : au plus `MAX_KEYS`. */
  keys: [number, number, number, number][];
  /** [SPEC-WAT-003] Champ des fluides (W × H) ; vrai quand la surface des fluides est construite et affichée. */
  fluid: BaseTexture | null;
  fluidSurface: boolean;
  /** [SPEC-RND-007] Masque de lisibilité étendu (brume franche : couloirs fondus), lu sous `HC_BOARD_ATMOS`. */
  legibilityWide: BaseTexture | null;
  /** [SPEC-RND-007] Brume, nuages et vent (A4) ; neutres (aucun effet) par défaut et à midi clair. */
  atmosphere: AtmosphereUniformValues;
}

/** Enregistre la bibliothèque commune (idempotent : un seul source pour toutes les familles). */
export function registerBoardGlsl(): void {
  ShaderStore.IncludesShadersStore[BOARD_GLSL_INCLUDE] = BOARD_GLSL;
}

const DEFINES = { HC_BOARD: false, HC_BOARD_MAPS: false, HC_BOARD_DEBUG_PATH: false, HC_BOARD_GROUND: false, HC_BOARD_WATER: false, HC_BOARD_FLUID_SURFACE: false, HC_BOARD_ATMOS: false };

/**
 * [SPEC-RND-007] L'état porte-t-il brume ou ombres de nuages ? Sinon (midi clair, nuit claire), le shader garde les corps
 * neutres de la bibliothèque : même texte qu'avant A4, aucun coût.
 */
export function atmosphereActive(p: Pick<BoardShadingParams, 'atmosphere'>): boolean {
  const a = p.atmosphere;
  // brume, nuages ; [SPEC-ATM-007] eau de nuit, bancs de brouillard, voile de pluie ou de neige, sol mouillé
  return a.fog[2] > 0 || (a.cloud[1] > 0 && a.cloud[2] > 0) || a.accent[2] > 0 || a.accent[3] > 0 || a.rain[0] > 0 || a.rain[1] > 0
    || a.night[0] > 0 || a.night[1] > 0 || a.family[0] > 0 || a.heroGlow[0] > 0;
}

export class BoardShadingPlugin extends MaterialPluginBase {
  readonly family: BoardFamily;
  private readonly params: BoardShadingParams;
  private _enabled = false;
  private readonly lightingBefore: boolean;

  constructor(material: Material, family: BoardFamily, params: BoardShadingParams) {
    registerBoardGlsl();
    // priorité haute (après les greffons de Babylon), ajouté à la liste, activé, includes résolus
    super(material, 'HerocraftBoard', 200, { ...DEFINES }, true, true, true);
    this.family = family;
    this.params = params;
    this.lightingBefore = (material as StandardMaterial).disableLighting ?? false;
  }

  get enabled(): boolean {
    return this._enabled;
  }

  set enabled(v: boolean) {
    if (this._enabled === v) return;
    this._enabled = v;
    const m = this._material as StandardMaterial;
    if ('disableLighting' in m) m.disableLighting = v ? true : this.lightingBefore;
    this.markAllDefinesAsDirty();
  }

  /** À appeler quand le mode partagé change (défines de lecture des cartes et de contrôle). */
  refresh(): void {
    this.markAllDefinesAsDirty();
  }

  override getClassName(): string {
    return 'HerocraftBoardPlugin';
  }

  override prepareDefinesBeforeAttributes(defines: MaterialDefines, _scene: Scene, _mesh: AbstractMesh): void {
    // sans lumière, Babylon ne demande plus les normales : le toon en a besoin
    if (this._enabled) defines._needNormals = true;
  }

  /** Sol net actif sur ce matériau : greffon actif, mode `toon-sol`, famille terrain. */
  private get ground(): boolean {
    return this._enabled && this.family === 'terrain' && modeGround(this.params.mode);
  }

  /** [SPEC-WAT-003] Surface des fluides : greffon de la famille eau actif en mode `toon-eau`. */
  private get water(): boolean {
    return this._enabled && this.family === 'water' && modeWater(this.params.mode) && this.params.fluidSurface;
  }

  override prepareDefines(defines: MaterialDefines, _scene: Scene, _mesh: AbstractMesh): void {
    const maps = this._enabled && modeReadsMaps(this.params.mode);
    defines['HC_BOARD'] = this._enabled;
    defines['HC_BOARD_MAPS'] = maps;
    defines['HC_BOARD_DEBUG_PATH'] = maps && this.params.mode === 'controle';
    defines['HC_BOARD_GROUND'] = this.ground;
    defines['HC_BOARD_WATER'] = this.water;
    // terrain sous la surface des fluides : ne peint plus l'eau ni la lave (lit, berge mouillée)
    defines['HC_BOARD_FLUID_SURFACE'] = this.ground && modeWater(this.params.mode) && this.params.fluidSurface;
    // A4 : brume et nuages seulement avec le masque de lisibilité (cartes lues) et un état qui en porte
    defines['HC_BOARD_ATMOS'] = maps && atmosphereActive(this.params);
  }

  override isReadyForSubMesh(_defines: MaterialDefines, _scene: Scene, _engine: AbstractEngine, _subMesh: SubMesh): boolean {
    if (!this._enabled || !modeReadsMaps(this.params.mode)) return true;
    if (this.ground && !this.params.tiles?.isReady()) return false;
    if (this.water && !this.params.fluid?.isReady()) return false;
    if (this.atmos && !this.params.legibilityWide?.isReady()) return false;
    return !!this.params.overlay?.isReady() && !!this.params.boardLight?.isReady();
  }

  /** [SPEC-RND-007] Variante avec atmosphère (défine `HC_BOARD_ATMOS`) active sur ce matériau. */
  private get atmos(): boolean {
    return this._enabled && modeReadsMaps(this.params.mode) && atmosphereActive(this.params);
  }

  override getUniforms(): { ubo: { name: string; size: number; type: string }[]; fragment: string } {
    return {
      ubo: BOARD_UBO.map(name => ({ name, size: 4, type: 'vec4' })),
      fragment: `#ifdef HC_BOARD\n${BOARD_UBO.map(n => `uniform vec4 ${n};`).join('\n')}\n#endif`
    };
  }

  override getSamplers(samplers: string[]): void {
    samplers.push(...BOARD_SAMPLERS);
    if (this.family === 'terrain') samplers.push(BOARD_GROUND_SAMPLER);
    if (this.family === 'water') samplers.push(BOARD_FLUID_SAMPLER);
    samplers.push(BOARD_LEGIBILITY_SAMPLER);
  }

  override bindForSubMesh(ubo: UniformBuffer, _scene: Scene, _engine: AbstractEngine, _subMesh: SubMesh): void {
    if (!this._enabled) return;
    const p = this.params;
    ubo.updateFloat4('hcSunDir', p.sunDir[0], p.sunDir[1], p.sunDir[2], 0);
    ubo.updateFloat4('hcBoardXform', p.xform[0], p.xform[1], p.xform[2], p.xform[3]);
    ubo.updateFloat4('hcToonHi', p.toonHi[0], p.toonHi[1], p.toonHi[2], 1);
    ubo.updateFloat4('hcToonMid', p.toonMid[0], p.toonMid[1], p.toonMid[2], 1);
    const lo = this.family === 'kit' ? p.toonLoKit : p.toonLo;
    ubo.updateFloat4('hcToonLo', lo[0], lo[1], lo[2], 1);
    ubo.updateFloat4('hcToonThr', p.thresholds[0], p.thresholds[1], p.thresholds[2], 0);
    ubo.updateFloat4('hcMapGains', p.aoStrength[this.family], p.lightGain, p.shadowSoftness, p.shadowRange);
    ubo.updateFloat4('hcAtmos', p.time, 0, 0, 0);
    ubo.updateFloat4('hcShadowP', p.shadowStrength, p.shadowBlur, 0, 0);
    ubo.updateFloat4('hcHero', p.hero[0], p.hero[1], p.hero[2], p.hero[3]);
    const lp = p.lightFamily[this.family];
    const a = p.atmosphere;
    // z : plancher de luminosité (kit, nuit franche) ; w : part de la brume reçue (kit, eau) — lus sous HC_BOARD_ATMOS
    const floor = this.family === 'kit' ? a.family[0] : 0;
    const fogPart = this.family === 'kit' ? a.family[1] : this.family === 'water' ? a.family[2] : 1;
    ubo.updateFloat4('hcLightP', lp.gain, lp.side, floor, fogPart);
    ubo.updateFloat4('hcFog', a.fog[0], a.fog[1], a.fog[2], a.fog[3]);
    ubo.updateFloat4('hcFogColor', a.fogColor[0], a.fogColor[1], a.fogColor[2], 0);
    ubo.updateFloat4('hcCloud', a.cloud[0], a.cloud[1], a.cloud[2], a.cloud[3]);
    ubo.updateFloat4('hcWind', a.wind[0], a.wind[1], a.wind[2], a.wind[3]);
    ubo.updateFloat4('hcAccent', a.accent[0], a.accent[1], a.accent[2], a.accent[3]);
    ubo.updateFloat4('hcRain', a.rain[0], a.rain[1], a.rain[2], a.rain[3]);
    ubo.updateFloat4('hcNight', a.night[0], a.night[1], a.night[2], a.night[3]);
    ubo.updateFloat4('hcHeroGlow', a.heroGlow[0], a.heroGlow[1], a.heroGlow[2], a.heroGlow[3]);
    if (this.atmos && p.legibilityWide) ubo.setTexture(BOARD_LEGIBILITY_SAMPLER, p.legibilityWide);
    if (modeReadsMaps(p.mode)) {
      ubo.setTexture('hcOverlaySampler', p.overlay);
      ubo.setTexture('hcBoardLightSampler', p.boardLight);
    }
    if (this.ground) {
      const s = p.sol;
      ubo.updateFloat4('hcGroundP', p.grid.width, p.grid.height, p.grid.organic ? 1 : 0, s.sharpness);
      ubo.updateFloat4('hcGroundQ', s.simNear, s.simFar, s.warpFreq, s.warpAmp);
      ubo.updateFloat4('hcGroundR', p.pathColor[0], p.pathColor[1], p.pathColor[2], s.pathStrength);
      ubo.updateFloat4('hcGroundS', s.variation, s.cliffTint, s.strataStrength, s.cliffOutline);
      ubo.updateFloat4('hcGroundT', s.strataPeriod, s.keyLighten, s.keyRing, s.pathRim);
      ubo.updateFloat4('hcGroundU', s.edgeMode, s.edgeClassAmp, s.edgeKindAmp, s.interior);
      ubo.updateFloat4('hcGroundV', s.pathHalfWidth, s.pathEdgeNoise, s.hatchFreq, s.grainCells);
      ubo.updateFloat4('hcGroundW', s.cliffRim, s.cliffFoot, s.cliffBands, s.rockLum);
      ubo.updateFloat4('hcGroundX', s.cliffDarkRatio, s.cliffLightRatio, s.cliffPivotLo, s.cliffPivotHi);
      for (let i = 0; i < MAX_KEYS; i++) {
        const k = p.keys[i];
        ubo.updateFloat4(`hcKey${i}`, k ? k[0] : 0, k ? k[1] : 0, k ? k[2] : 0, k ? k[3] : 0);
      }
      ubo.setTexture(BOARD_GROUND_SAMPLER, p.tiles);
    }
    if (this.water) {
      ubo.updateFloat4('hcWaterP', p.grid.width, p.grid.height, FIELD_RANGE.lo, FIELD_RANGE.hi - FIELD_RANGE.lo);
      ubo.setTexture(BOARD_FLUID_SAMPLER, p.fluid);
    }
  }

  override getActiveTextures(active: BaseTexture[]): void {
    if (!this._enabled || !modeReadsMaps(this.params.mode)) return;
    if (this.params.overlay) active.push(this.params.overlay);
    if (this.params.boardLight) active.push(this.params.boardLight);
    if (this.ground && this.params.tiles) active.push(this.params.tiles);
    if (this.water && this.params.fluid) active.push(this.params.fluid);
    if (this.atmos && this.params.legibilityWide) active.push(this.params.legibilityWide);
  }

  override hasTexture(texture: BaseTexture): boolean {
    if (!this._enabled || !modeReadsMaps(this.params.mode)) return false;
    return texture === this.params.overlay || texture === this.params.boardLight || (this.ground && texture === this.params.tiles) || (this.water && texture === this.params.fluid) || (this.atmos && texture === this.params.legibilityWide);
  }

  override getCustomCode(shaderType: string): Nullable<{ [pointName: string]: string }> {
    if (shaderType !== 'fragment') return null;
    return {
      CUSTOM_FRAGMENT_DEFINITIONS: [
        '#ifdef HC_BOARD',
        '#ifdef HC_BOARD_MAPS',
        ...BOARD_SAMPLERS.map(s => `uniform sampler2D ${s};`),
        '#endif',
        '#ifdef HC_BOARD_GROUND',
        `uniform highp sampler2D ${BOARD_GROUND_SAMPLER};`,
        '#endif',
        '#ifdef HC_BOARD_WATER',
        `uniform sampler2D ${BOARD_FLUID_SAMPLER};`,
        '#endif',
        '#ifdef HC_BOARD_ATMOS',
        `uniform sampler2D ${BOARD_LEGIBILITY_SAMPLER};`,
        '#endif',
        `#include<${BOARD_GLSL_INCLUDE}>`,
        '#endif'
      ].join('\n'),
      // [SPEC-WAT-003] famille eau : au-delà du rivage (ligne 1/2 du champ) d'un pixel, le fragment n'est pas dessiné ;
      // sur ce pixel, couverture anticrénelée (alpha, matériau en mélange) : plus de bord d'écume en escalier
      CUSTOM_FRAGMENT_MAIN_BEGIN: [
        '#ifdef HC_BOARD_WATER',
        'vec4 hcF = hcFluidField(hcGridOf(vPositionW));',
        'float hcFm = max(hcF.x, hcF.y) - HC_FLUID_THRESHOLD;',
        'float hcFa = max(fwidth(hcFm) * 0.75, 1e-5);',
        'if (hcFm < -hcFa) discard;',
        '#endif'
      ].join('\n'),
      CUSTOM_FRAGMENT_BEFORE_FOG: [
        '#ifdef HC_BOARD',
        '#ifdef HC_BOARD_WATER',
        'color.rgb = hcWaterShade(hcF, vPositionW, vColor);',
        'color.a = smoothstep(-hcFa, hcFa, hcFm);',
        '#else',
        'color.rgb = hcShade(baseColor.rgb * diffuseColor, normalW, vPositionW) + emissiveColor;',
        '#endif',
        '#endif'
      ].join('\n')
    };
  }
}
