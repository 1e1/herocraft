/**
 * [SPEC-RND-002] & [SPEC-NAV-002] Rendu 3D des Props, du Héros 2x2 et du Tracé A*
 */
import { Scene } from '@babylonjs/core/scene';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector';
import '@babylonjs/core/Meshes/thinInstanceMesh';
import { GeneratedMap, PropType } from '../core/types';
import {
  DEFAULT_SURFACE_OPTIONS,
  SurfaceOptions,
  footprintBaseY,
  footprintCenterWorld,
  tileToWorld,
  tileTopY
} from '../core/terrain/surface';
import { LEGACY_PROP_SINK, LegacyProcedural, legacyPropPoses } from '../core/dressing/legacy-props';
import { COMMON_COLORS } from './palette';
import type { HeroCharacter } from './hero-character';
import { heroBaseY } from '../core/movement/terrain';
import { GaitBlender } from '../core/movement/gait';
import { KitLooseInstance, KitRenderer, KitSourceMetadata } from './kit/kit-renderer';

const WHITE = new Color4(1, 1, 1, 1);

/** Remplace les thin instances d'un maillage ; sans instance, le maillage est masqué (sinon Babylon dessinerait l'original). */
function setThinMatrices(mesh: Mesh, matrices: Float32Array, colors?: Float32Array): void {
  mesh.thinInstanceSetBuffer('matrix', matrices.length ? matrices : null, 16, true);
  if (colors) mesh.thinInstanceSetBuffer('color', colors.length ? colors : null, 4, true);
  mesh.setEnabled(matrices.length > 0);
  if (matrices.length) mesh.thinInstanceRefreshBoundingInfo(false);
}

/**
 * Pièces volontairement enfoncées sous la surface (profondeur en unités monde, mesurée à la base).
 * Source : la table du semis (`LEGACY_PROP_SINK`) ; une pièce du kit peut s'enfoncer davantage (son `sink`).
 */
export const PROP_SINK_DEPTH: Partial<Record<PropType, number>> = LEGACY_PROP_SINK;

/** Hauteur de l'axe du ruban de chemin au-dessus de la base du héros 2×2. */
export const PATH_RIBBON_LIFT = 0.22;
export const PATH_RIBBON_RADIUS = 0.16;
export const PATH_RIBBON_TESSELLATION = 8;

/** Empreinte du héros [SPEC-MAP-003]. */
const HERO_FOOTPRINT = 2;

export interface PropMeshMetadata {
  tileX: number;
  tileY: number;
  prop: PropType;
  /** Objets multi-tuiles (marqueur d'objectif) : empreinte qui fixe la base. */
  footprint?: { x: number; y: number; w: number; h: number };
}

/** Une instance du semis : quel maillage source la porte, à quel rang de son tampon de matrices. */
export interface PropInstanceInfo extends PropMeshMetadata {
  mesh: Mesh;
  index: number;
  /** Pièce du kit, ou null pour un gabarit procédural. */
  pieceId: string | null;
  /** Profondeur de la base sous la cote de pose (surface, ou empreinte de l'objectif). */
  sink: number;
}

/** Métadonnées d'un maillage source procédural du semis. */
export interface PropProceduralMetadata {
  procedural: LegacyProcedural;
  instances: PropMeshMetadata[];
}

const ORE_COLORS: Partial<Record<PropType, Color4>> = {
  ORE_VEIN_IRON: Color4.FromHexString('#94a3b8ff'),
  ORE_VEIN_GOLD: Color4.FromHexString('#facc15ff')
};

/** Recale la géométrie pour que le pivot soit au bas de la boîte englobante (Y local = 0). */
export function sitOnBase(mesh: Mesh): Mesh {
  mesh.refreshBoundingInfo();
  const minY = mesh.getBoundingInfo().boundingBox.minimum.y;
  mesh.bakeTransformIntoVertices(Matrix.Translation(0, -minY, 0));
  mesh.refreshBoundingInfo();
  return mesh;
}

export class PropsRenderer {
  private scene: Scene;
  /** Rendu du kit qui porte le semis (partagé avec les poses d'habillage dans DioramaScene). */
  private kitRenderer: KitRenderer;
  /** Gabarits procéduraux (filons, balise d'objectif) : créés une fois, puis seul leur tampon change. */
  private procedural = new Map<LegacyProcedural, Mesh>();
  private proceduralMaterials: StandardMaterial[] = [];
  /** Props affichés, dans l'ordre des tuiles (tag des instances libres, ou rang procédural). */
  private shown: { info: Omit<PropInstanceInfo, 'mesh' | 'index'>; tag?: object; kind?: LegacyProcedural; rank?: number }[] = [];
  /** Héros affiché : le personnage s'il est chargé, sinon le pion procédural. Créé une fois, déplacé ensuite. */
  private heroPawn: Mesh | null = null;
  private proceduralPawn: Mesh | null = null;
  private heroCharacter: HeroCharacter | null = null;
  private lastHero: { x: number; y: number; heading: number; map: GeneratedMap } | null = null;
  /** [SPEC-MOV-001] Cap du héros (radians, convention grille : π/2 = vers +y, face à la caméra canonique). */
  private heroHeading = Math.PI / 2;
  /** [SPEC-MAP-003] Poids et phases des animations du héros, lissés dans le temps. */
  private gait = new GaitBlender();
  private pathMesh: Mesh | null = null;
  private surface: SurfaceOptions = { ...DEFAULT_SURFACE_OPTIONS };

  /** Sans `kitRenderer`, le semis a son propre rendu du kit (kit absent : boîtes de repli). */
  constructor(scene: Scene, kitRenderer?: KitRenderer) {
    this.scene = scene;
    this.kitRenderer = kitRenderer ?? new KitRenderer(scene);
  }

  /** Mode et paliers du terrain courant (fournis par DioramaScene). */
  public setSurfaceOptions(opts: SurfaceOptions): void {
    this.surface = { ...opts };
  }

  public getKitRenderer(): KitRenderer {
    return this.kitRenderer;
  }

  /** Maillages sources qui portent au moins une instance du semis (kit et gabarits procéduraux). */
  public getPropMeshes(): readonly Mesh[] {
    return [...new Set(this.getPropInstances().map(i => i.mesh))];
  }

  /**
   * Une entrée par prop affiché, dans l'ordre des tuiles. Résolue à l'appel : le rendu du kit refait
   * ses tampons quand les poses changent ou que le kit arrive (rang et maillage peuvent changer).
   */
  public getPropInstances(): PropInstanceInfo[] {
    const looseAt = new Map<unknown, { mesh: Mesh; index: number }>();
    for (const src of this.kitRenderer.getSourceMeshes()) {
      const meta = src.metadata as KitSourceMetadata;
      meta.loose.forEach((l, i) => looseAt.set(l.tag, { mesh: src, index: meta.instances.length + i }));
    }
    const out: PropInstanceInfo[] = [];
    for (const s of this.shown) {
      if (s.kind) out.push({ ...s.info, mesh: this.procedural.get(s.kind)!, index: s.rank! });
      else {
        const at = looseAt.get(s.tag);
        if (at) out.push({ ...s.info, ...at }); // absent seulement si la pièce est inconnue du manifeste
      }
    }
    return out;
  }

  public getHeroPawn(): Mesh | null {
    return this.heroPawn;
  }

  public getPathMesh(): Mesh | null {
    return this.pathMesh;
  }

  public clear(): void {
    this.shown = [];
    this.kitRenderer.renderLoose([]);
    for (const m of this.procedural.values()) setThinMatrices(m, new Float32Array(0));
    // Le héros n'est pas détruit : il est replacé par le prochain renderHeroPawn.
    if (this.pathMesh) {
      this.pathMesh.dispose();
      this.pathMesh = null;
    }
  }

  /**
   * [V1-semis] Affiche l'ancien semis (`tile.prop`, vérité du jeu) par les pièces du kit en thin
   * instances (table `LEGACY_PROP_VISUALS`), et les filons et la balise d'objectif par deux gabarits
   * procéduraux, eux aussi en thin instances. Remplace l'affichage précédent ; aucun maillage n'est
   * cloné, aucun matériau recréé. `hidden` masque des tuiles (empreintes de bâtiments posés).
   */
  public renderProps(mapData: GeneratedMap, hidden?: (x: number, y: number) => boolean): void {
    const poses = legacyPropPoses(mapData, hidden);
    const loose: KitLooseInstance[] = [];
    const proc = new Map<LegacyProcedural, { matrices: number[]; colors: number[]; meta: PropMeshMetadata[] }>();
    const o = mapData.objective;
    this.shown = [];

    for (const p of poses) {
      const c = tileToWorld(mapData, p.x, p.y);
      const meta: PropMeshMetadata = { tileX: p.x, tileY: p.y, prop: p.prop };
      if (p.pieceId) {
        const baseY = tileTopY(mapData, p.x, p.y, this.surface) - p.sink;
        const tag = { tileX: p.x, tileY: p.y };
        loose.push({ pieceId: p.pieceId, x: c.x, z: c.z, baseY, rot: p.rot, scale: p.scale, tag });
        this.shown.push({ info: { ...meta, pieceId: p.pieceId, sink: p.sink }, tag });
        continue;
      }
      const kind = p.procedural!;
      let baseY: number;
      if (kind === 'objective') {
        // Objet multi-tuiles : base = la plus haute tuile de l'empreinte de l'objectif.
        meta.footprint = { x: o.x, y: o.y, w: o.width, h: o.height };
        baseY = footprintBaseY(mapData, o.x, o.y, o.width, o.height, this.surface) - p.sink;
      } else {
        baseY = tileTopY(mapData, p.x, p.y, this.surface) - p.sink;
      }
      let g = proc.get(kind);
      if (!g) proc.set(kind, (g = { matrices: [], colors: [], meta: [] }));
      Matrix.Translation(c.x, baseY, c.z).copyToArray(g.matrices, g.matrices.length);
      const col = ORE_COLORS[p.prop] ?? WHITE;
      g.colors.push(col.r, col.g, col.b, col.a);
      this.shown.push({ info: { ...meta, pieceId: null, sink: p.sink }, kind, rank: g.meta.length });
      g.meta.push(meta);
    }

    this.kitRenderer.renderLoose(loose);

    for (const kind of ['ore', 'objective'] as LegacyProcedural[]) {
      const g = proc.get(kind);
      if (!g && !this.procedural.has(kind)) continue;
      const mesh = this.proceduralSource(kind);
      setThinMatrices(mesh, new Float32Array(g?.matrices ?? []), g ? new Float32Array(g.colors) : undefined);
      mesh.metadata = { procedural: kind, instances: g?.meta ?? [] } satisfies PropProceduralMetadata;
    }
  }

  /** Gabarit procédural, créé à la première demande avec son matériau, puis réutilisé. */
  private proceduralSource(kind: LegacyProcedural): Mesh {
    const existing = this.procedural.get(kind);
    if (existing) return existing;
    const mat = new StandardMaterial(`semis_${kind}_mat`, this.scene);
    let mesh: Mesh;
    if (kind === 'ore') {
      // octaèdre ; la couleur (fer, or) vient du tampon de couleurs par instance
      mesh = sitOnBase(MeshBuilder.CreatePolyhedron('semis_ore', { type: 1, size: 0.38 }, this.scene));
      mat.diffuseColor = Color3.White();
      mat.specularColor = new Color3(0.3, 0.3, 0.3);
    } else {
      // Balise visuelle de l'objectif de mission
      mesh = sitOnBase(MeshBuilder.CreateCylinder('semis_objective', { height: 0.3, diameter: 1.8, tessellation: 8 }, this.scene));
      mat.diffuseColor = COMMON_COLORS.OBJECTIVE_COLOR;
      mat.emissiveColor = new Color3(0.4, 0.1, 0.1);
    }
    mesh.material = mat;
    mesh.isPickable = false;
    this.proceduralMaterials.push(mat);
    this.procedural.set(kind, mesh);
    return mesh;
  }

  /**
   * Personnage du héros (chargé à part) : remplace le pion procédural, qui reste le repli.
   * `null` revient au pion procédural. Le héros est replacé à sa dernière position connue.
   */
  public setHeroCharacter(character: HeroCharacter | null): void {
    if (this.heroCharacter === character) return;
    this.heroCharacter?.root.setEnabled(false);
    this.heroCharacter = character;
    if (this.proceduralPawn) this.proceduralPawn.setEnabled(!character);
    if (character) character.root.setEnabled(true);
    if (this.lastHero) this.placeHero(this.lastHero.x, this.lastHero.y, this.lastHero.heading, this.lastHero.map);
  }

  public getHeroCharacter(): HeroCharacter | null {
    return this.heroCharacter;
  }

  /**
   * [SPEC-MAP-003] Place le héros (empreinte 2×2 ancrée en (gridX, gridY)) : centre de l'empreinte,
   * base sur `footprintBaseY`. Le maillage est créé une seule fois puis déplacé. Le cap est conservé.
   */
  public renderHeroPawn(gridX: number, gridY: number, mapData: GeneratedMap): Mesh {
    return this.placeHero(gridX, gridY, this.heroHeading, mapData);
  }

  /**
   * [SPEC-MOV-001] Place le héros à une ancre FRACTIONNAIRE (déplacement continu), tourné vers `heading`
   * (radians, convention grille). Cote : `heroBaseY` (= `footprintBaseY` aux ancres entières, marche de terrasse
   * gravie sur la fin du pas, sans flotter au-dessus de la tuile basse).
   */
  public placeHero(ax: number, ay: number, heading: number, mapData: GeneratedMap): Mesh {
    this.lastHero = { x: ax, y: ay, heading, map: mapData };
    this.heroHeading = heading;
    // Le héros 2x2 est centré entre (ax, ay) et (ax + 1, ay + 1).
    const center = footprintCenterWorld(mapData, ax, ay, HERO_FOOTPRINT, HERO_FOOTPRINT);
    const baseY = heroBaseY(mapData, ax, ay, this.surface, heading);

    const pawn = this.heroCharacter?.root ?? (this.proceduralPawn ??= this.createProceduralPawn());
    pawn.position.set(center.x, baseY, center.z);
    // grille (x, y) → monde (x, −z) ; le personnage regarde vers +z local (π/2 → π, face à la caméra canonique)
    if (this.heroCharacter) pawn.rotation.y = Math.atan2(Math.cos(heading), -Math.sin(heading));
    this.heroPawn = pawn;
    return pawn;
  }

  /**
   * [SPEC-MAP-003] Anime le héros pour cette image : `v` vitesse réelle (tuiles/s), `distance` distance totale
   * parcourue (phase des allures). Sans personnage (pion procédural), rien à faire.
   */
  public animateHero(dt: number, v: number, distance: number): void {
    const frame = this.gait.update(dt, v, distance);
    this.heroCharacter?.animate(frame);
  }

  /** Repos immédiat, sans fondu (nouvelle carte, évacuation). */
  public resetHeroAnimation(): void {
    this.gait.reset();
  }

  /** Pion procédural (socle HeroQuest, buste, casque) : repli quand le personnage manque. */
  private createProceduralPawn(): Mesh {
    // Socle rond HeroQuest de 2 unités de diamètre
    const pawnBase = sitOnBase(MeshBuilder.CreateCylinder('hero_pawn_base', {
      height: 0.25,
      diameter: 1.85,
      tessellation: 24
    }, this.scene));

    const baseMat = new StandardMaterial('pawn_base_mat', this.scene);
    baseMat.diffuseColor = COMMON_COLORS.HERO_COLOR;
    baseMat.emissiveColor = new Color3(0.1, 0.2, 0.5);
    pawnBase.material = baseMat;

    // Figurine stylisée (buste + casque à cornes/cimier doré)
    const body = MeshBuilder.CreateCylinder('hero_body', {
      height: 1.0,
      diameterTop: 0.5,
      diameterBottom: 0.7,
      tessellation: 12
    }, this.scene);
    body.position.y = 0.725;
    body.parent = pawnBase;

    const bodyMat = new StandardMaterial('hero_body_mat', this.scene);
    bodyMat.diffuseColor = Color3.FromHexString('#2563eb');
    body.material = bodyMat;

    const head = MeshBuilder.CreateSphere('hero_head', { diameter: 0.6, segments: 8 }, this.scene);
    head.position.y = 1.475;
    head.parent = pawnBase;

    const crest = MeshBuilder.CreateBox('hero_crest', { width: 0.15, height: 0.35, depth: 0.5 }, this.scene);
    crest.position.y = 1.775;
    crest.parent = pawnBase;
    const goldMat = new StandardMaterial('goldMat', this.scene);
    goldMat.diffuseColor = COMMON_COLORS.HERO_ACCENT;
    goldMat.emissiveColor = new Color3(0.3, 0.2, 0.05);
    crest.material = goldMat;

    pawnBase.isPickable = false;
    for (const c of pawnBase.getChildMeshes()) c.isPickable = false;
    return pawnBase;
  }

  /**
   * [SPEC-NAV-003] Affiche le ruban lumineux du chemin A* 2x2
   */
  public renderPathRibbon(path: { x: number; y: number }[], mapData: GeneratedMap): void {
    if (this.pathMesh) {
      this.pathMesh.dispose();
      this.pathMesh = null;
    }

    if (path.length <= 1) return;

    // Axe du ruban : base du héros 2×2 à chaque pas + décalage constant.
    const points: Vector3[] = path.map(p => {
      const c = footprintCenterWorld(mapData, p.x, p.y, HERO_FOOTPRINT, HERO_FOOTPRINT);
      const baseY = footprintBaseY(mapData, p.x, p.y, HERO_FOOTPRINT, HERO_FOOTPRINT, this.surface);
      return new Vector3(c.x, baseY + PATH_RIBBON_LIFT, c.z);
    });

    const pathLine = MeshBuilder.CreateTube('astar_path_tube', {
      path: points,
      radius: PATH_RIBBON_RADIUS,
      tessellation: PATH_RIBBON_TESSELLATION,
      updatable: false
    }, this.scene);

    const pathMat = new StandardMaterial('path_mat', this.scene);
    pathMat.diffuseColor = COMMON_COLORS.PATH_RIBBON;
    pathMat.emissiveColor = new Color3(0.2, 0.6, 0.9);
    pathLine.material = pathMat;

    this.pathMesh = pathLine;
  }
}
