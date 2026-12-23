/**
 * [SPEC-RND-005] Rendu du plateau, maquette A1 : un greffon par matériau des familles terrain et kit, des
 * paramètres partagés, les quatre cartes de plateau en textures.
 *
 * Option, éteinte par défaut (`actuel`) : tant qu'elle n'a jamais été allumée, aucun greffon n'est posé, aucune
 * carte calculée, aucune texture créée — le rendu est exactement celui d'avant. Allumée puis éteinte, les
 * greffons restent posés mais inactifs (code retiré par les défines, éclairage de Babylon rétabli).
 * Les cartes ne sont calculées (≈ 25 ms) qu'à la première demande d'un niveau qui les lit.
 */
import type { Scene } from '@babylonjs/core/scene';
import type { Material } from '@babylonjs/core/Materials/material';
import { computeBoardMaps, emitsLight, updateBoardMaps } from '../../core/board';
import type { Placement } from '../../core/dressing/types';
import type { BoardMaps, TexelRect, TileRect } from '../../core/board';
import type { GeneratedMap } from '../../core/types';
import type { SurfaceOptions } from '../../core/terrain/surface';
import { BoardTextures } from './board-textures';
import { boardUvTransform } from './board-uv';
import { BoardFamily, BoardShadingMode, BoardShadingParams, BoardShadingPlugin, modeGround, modeReadsMaps, modeWater } from './board-plugin';
import { FluidSurface } from './fluid-surface-mesh';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { SOL_PATH_COLOR, buildTilePalette, defaultSolLook, keyShapes, pathAxes, pathAxisDistance } from './ground-sol';
import { GAIT_REFERENCE_HEIGHT, HERO_DISPLAY_HEIGHT } from '../../core/movement/gait';

/** Direction vers le soleil : celle de la lumière `sunLight` de `diorama-scene.ts` ((−1, −2, −1) inversée). */
export const BOARD_SUN_DIR: [number, number, number] = [1 / Math.sqrt(6), 2 / Math.sqrt(6), 1 / Math.sqrt(6)];

/** [SPEC-RND-003] Niveaux et seuils des trois bandes (maquette : gris neutres, sans teinte). */
export const TOON_LEVELS = { hi: 1.0, mid: 0.72, lo: 0.45, loKit: 0.6, thresholdHi: 0.5, thresholdLo: 0.15, aaWidth: 1.0 } as const;

/**
 * Ombres de la maquette, corrigées après le premier jugement (22/12/2026) : force 0,6 (ombre éclaircie), bord sur
 * 0,35 unité au-dessus du point (pas de liseré des pièces basses), flou de 1,2 texel (0,8 avant les retouches du 23/12/2026 : gradins visibles) ; tache du héros de 0,6 tuile
 * pour un héros de 2,5, proportionnelle à sa taille affichée (0,53 à 2,2).
 */
export const SHADOW_LOOK = { strength: 0.6, softness: 0.35, blur: 1.2, heroRadius: (0.6 * HERO_DISPLAY_HEIGHT) / GAIT_REFERENCE_HEIGHT } as const;

/**
 * [SPEC-BRD-001] Lumière ajoutée des feux, lanternes et de la lave (`boardLight`), retouches du 23/12/2026 : le sol la
 * reçoit sur ses faces tournées vers le haut (gain 1, comme avant) ; les pièces du kit plus fort (gain 1,3) et aussi sur
 * leurs faces verticales (60 %), pour qu'une tente ou un tonneau près d'un feu en soient teintés ; le héros (matériau
 * hors du toon) reçoit la lumière lue sous ses pieds en couleur émissive, × 0,4 (0,9 essayé : héros délavé, blanchâtre, debout près du feu du spawn).
 */
export const LIGHT_LOOK = { terrainGain: 1, kitGain: 1.3, kitSide: 0.6, heroGain: 0.4 } as const;

export function defaultBoardParams(): BoardShadingParams {
  const g = (v: number): [number, number, number] => [v, v, v];
  return {
    mode: 'actuel',
    sunDir: [...BOARD_SUN_DIR],
    xform: [0, 0, 0.5, 0.5],
    toonHi: g(TOON_LEVELS.hi),
    toonMid: g(TOON_LEVELS.mid),
    toonLo: g(TOON_LEVELS.lo),
    toonLoKit: g(TOON_LEVELS.loKit),
    thresholds: [TOON_LEVELS.thresholdHi, TOON_LEVELS.thresholdLo, TOON_LEVELS.aaWidth],
    aoStrength: { terrain: 0.6, kit: 0.3, water: 0 },
    lightGain: 1.0,
    lightFamily: { terrain: { gain: LIGHT_LOOK.terrainGain, side: 0 }, kit: { gain: LIGHT_LOOK.kitGain, side: LIGHT_LOOK.kitSide }, water: { gain: 1, side: 0 } },
    shadowSoftness: SHADOW_LOOK.softness,
    shadowRange: 8,
    time: 0,
    shadowStrength: SHADOW_LOOK.strength,
    shadowBlur: SHADOW_LOOK.blur,
    hero: [0, 0, 0, 0],
    overlay: null,
    boardLight: null,
    tiles: null,
    grid: { width: 1, height: 1, organic: true },
    sol: defaultSolLook(),
    pathColor: SOL_PATH_COLOR,
    keys: [],
    fluid: null,
    fluidSurface: false
  };
}

interface Entry { material: Material; family: BoardFamily; plugin: BoardShadingPlugin | null; frozenBefore: boolean }

export class BoardShading {
  private readonly scene: Scene;
  readonly params: BoardShadingParams = defaultBoardParams();
  private readonly entries = new Map<Material, Entry>();
  private map: GeneratedMap | null = null;
  private surface: SurfaceOptions | null = null;
  private maps: BoardMaps | null = null;
  private textures: BoardTextures | null = null;
  /** [SPEC-TEX-002] Palette par tuile du sol net (créée à la première demande du mode `toon-sol`). */
  private tiles: RawTexture | null = null;
  private tilesFor: { map: GeneratedMap; biomeSharp: boolean } | null = null;
  /** Durée du dernier calcul complet des cartes (ms). */
  lastMapsMs = 0;
  /** Durée du dernier calcul de la palette par tuile (ms). */
  lastTilesMs = 0;
  /** [SPEC-WAT-003] Surface des fluides (créée à la première demande du mode `toon-eau`). */
  private fluid: FluidSurface | null = null;
  /** La carte courante est-elle affichée en diorama (et non en calque de diagnostic) ? */
  private diorama = true;

  constructor(scene: Scene) {
    this.scene = scene;
  }

  get mode(): BoardShadingMode {
    return this.params.mode;
  }

  /** Matériau d'une famille (terrain, kit) : le greffon n'est posé que si le rendu du plateau est allumé. */
  register(material: Material, family: BoardFamily): void {
    if (this.entries.has(material)) return;
    const e: Entry = { material, family, plugin: null, frozenBefore: material.isFrozen };
    this.entries.set(material, e);
    material.onDisposeObservable.addOnce(() => this.entries.delete(material));
    this.apply(e);
  }

  /**
   * Nouvelle carte (et mode de relief, à passer tel que le rendu l'utilise : rapport a1-plateau, écart 11).
   * `diorama` : faux pour les calques de diagnostic (aucune surface des fluides).
   */
  setMap(map: GeneratedMap, surface: SurfaceOptions, diorama = true): void {
    this.map = map;
    this.surface = { ...surface };
    this.diorama = diorama;
    this.maps = null;
    this.params.xform = boardUvTransform(map);
    this.params.grid = { width: map.width, height: map.height, organic: !surface.terraceMode };
    if (modeReadsMaps(this.params.mode)) this.ensureMaps();
    if (modeGround(this.params.mode)) this.ensureTiles();
    this.syncFluid();
    for (const e of this.entries.values()) if (e.plugin) e.plugin.refresh();
  }

  setMode(mode: BoardShadingMode): void {
    if (mode === this.params.mode) return;
    this.params.mode = mode;
    if (modeReadsMaps(mode)) this.ensureMaps();
    if (modeGround(mode)) this.ensureTiles();
    this.syncFluid();
    for (const e of this.entries.values()) this.apply(e);
  }

  /** [SPEC-WAT-003] Surface des fluides, ou null si le mode `toon-eau` n'a jamais été demandé. */
  getFluidSurface(): FluidSurface | null {
    return this.fluid;
  }

  /**
   * Surface des fluides : construite à la première demande du mode `toon-eau` (relief continu, diorama), masquée
   * dans les autres modes. Jamais demandée, rien n'est créé.
   */
  private syncFluid(): void {
    const want = modeWater(this.params.mode) && !!this.map && !!this.surface && !this.surface.terraceMode && this.diorama;
    if (want) {
      if (!this.fluid) {
        this.fluid = new FluidSurface(this.scene);
        this.register(this.fluid.material, 'water');
      }
      this.fluid.build(this.map!, this.surface!);
      this.params.fluid = this.fluid.getTexture();
    }
    this.params.fluidSurface = want;
    this.fluid?.setVisible(want);
  }

  /** Ombre du héros : centre monde de son empreinte et cote de ses pieds ; `null` l'efface. */
  setHero(p: { x: number; y: number; z: number } | null): void {
    this.params.hero = p ? [p.x, p.y, p.z, SHADOW_LOOK.heroRadius] : [0, 0, 0, 0];
  }

  /**
   * Lumière ajoutée (`boardLight`, rgb 0…1, filtrage bilinéaire comme le shader) au point monde (x, z), × `lightGain` ;
   * noire si le mode ne lit pas les cartes. Sert à éclairer le héros près d'un feu (`LIGHT_LOOK.heroGain`).
   */
  lightAt(x: number, z: number): [number, number, number] {
    const m = this.maps;
    if (!m || !modeReadsMaps(this.params.mode) || this.params.mode === 'controle') return [0, 0, 0];
    const t = this.params.xform;
    const u = x * t[0] + t[2], v = z * t[1] + t[3];
    const W = m.lightWidth, H = m.lightHeight;
    const fx = u * W - 0.5, fy = v * H - 0.5;
    const x0 = Math.floor(fx), y0 = Math.floor(fy), ax = fx - x0, ay = fy - y0;
    const at = (xx: number, yy: number, c: number) => m.boardLight[4 * (Math.min(H - 1, Math.max(0, yy)) * W + Math.min(W - 1, Math.max(0, xx))) + c] / 255;
    const out: [number, number, number] = [0, 0, 0];
    for (let c = 0; c < 3; c++) {
      const top = at(x0, y0, c) * (1 - ax) + at(x0 + 1, y0, c) * ax, bot = at(x0, y0 + 1, c) * (1 - ax) + at(x0 + 1, y0 + 1, c) * ax;
      out[c] = (top * (1 - ay) + bot * ay) * this.params.lightGain;
    }
    return out;
  }

  /** Temps de rendu transmis aux shaders (0 en temps figé). */
  setTime(t: number): void {
    this.params.time = t;
  }

  /**
   * Une pose a été ajoutée ou retirée sur `rect` (tuiles) : recalcul partiel des cartes ([SPEC-BRD-001],
   * OMB-1) et téléversement du seul rectangle sale ; `boardLight` est renvoyée en entier si une des poses `changed`
   * porte une lumière (`emitsLight` : feu de camp, torche, lanterne), ou si l'appelant ne dit pas lesquelles ont changé.
   * Sans cartes calculées, rien à faire (elles le seront à la demande, à jour).
   */
  placementsChanged(rect: TileRect, changed?: readonly Pick<Placement, 'pieceId'>[]): TexelRect | null {
    if (!this.maps || !this.map) return null;
    const dirty = updateBoardMaps(this.maps, this.map, rect);
    this.textures?.applyDirty(dirty, changed ? changed.some(emitsLight) : true);
    return dirty;
  }

  getMaps(): BoardMaps | null {
    return this.maps;
  }

  getTextures(): BoardTextures | null {
    return this.textures;
  }

  /** [SPEC-TEX-002] Palette par tuile du sol net, ou null si le mode `toon-sol` n'a jamais été demandé. */
  getTileTexture(): RawTexture | null {
    return this.tiles;
  }

  /** Greffon posé sur un matériau (null s'il ne l'a jamais été). */
  pluginOf(material: Material): BoardShadingPlugin | null {
    return this.entries.get(material)?.plugin ?? null;
  }

  registeredMaterials(): { material: Material; family: BoardFamily }[] {
    return [...this.entries.values()].map(e => ({ material: e.material, family: e.family }));
  }

  dispose(): void {
    this.textures?.dispose();
    this.textures = null;
    this.tiles?.dispose();
    this.tiles = null;
    this.fluid?.dispose();
    this.fluid = null;
  }

  /**
   * Palette par tuile (`buildTilePalette`) : couleurs de sommet du jeu et nature du sol, W × H texels RGBA8, au plus
   * proche, bord recopié, sans retournement (ligne 0 au nord). Ne dépend que des tuiles : pas de mise à jour par pose.
   */
  private ensureTiles(): void {
    const biomeSharp = this.params.mode === 'toon-sol-biomes';
    if (!this.map || !this.surface || (this.tilesFor?.map === this.map && this.tilesFor.biomeSharp === biomeSharp)) return;
    const t0 = performance.now();
    const axis = pathAxisDistance(this.map, pathAxes(this.map));
    const data = buildTilePalette(this.map, this.surface.terraceMode ? 'terrasses' : 'organique', undefined, biomeSharp, axis);
    this.params.keys = keyShapes(this.map);
    const { width: w, height: h } = this.map;
    if (this.tiles && this.tiles.getSize().width === w && this.tiles.getSize().height === h) this.tiles.update(data);
    else {
      this.tiles?.dispose();
      this.tiles = RawTexture.CreateRGBATexture(data, w, h, this.scene, false, false, Texture.NEAREST_SAMPLINGMODE);
      this.tiles.name = 'board_tiles';
      this.tiles.wrapU = Texture.CLAMP_ADDRESSMODE;
      this.tiles.wrapV = Texture.CLAMP_ADDRESSMODE;
    }
    this.tilesFor = { map: this.map, biomeSharp };
    this.lastTilesMs = performance.now() - t0;
    this.params.tiles = this.tiles;
  }

  private ensureMaps(): void {
    if (this.maps || !this.map || !this.surface) return;
    const t0 = performance.now();
    this.maps = computeBoardMaps(this.map, { surface: this.surface });
    this.lastMapsMs = performance.now() - t0;
    if (this.textures && this.textures.fits(this.maps)) this.textures.replace(this.maps);
    else {
      this.textures?.dispose();
      this.textures = new BoardTextures(this.scene, this.maps);
    }
    this.params.overlay = this.textures.textures.overlay;
    this.params.boardLight = this.textures.textures.boardLight;
  }

  private apply(e: Entry): void {
    const on = this.params.mode !== 'actuel';
    if (!on && !e.plugin) return; // jamais allumé : on ne touche à rien
    e.plugin ??= new BoardShadingPlugin(e.material, e.family, this.params);
    // un matériau gelé ne relit ni ses défines ni ses uniformes : dégelé tant que le greffon est actif
    if (on && e.material.isFrozen) e.material.unfreeze();
    e.plugin.enabled = on;
    e.plugin.refresh();
    if (!on && e.frozenBefore) e.material.freeze();
    else e.material.markDirty(true);
  }
}
