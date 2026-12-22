/**
 * [SPEC-DRS-003] Rendu des poses du kit (jalon H4) : un maillage source par type de pièce utilisé,
 * toutes les occurrences en thin instances, un seul matériau et un seul atlas.
 *
 * Chaque instance est posée par sa base : bas de la pièce = `pieceBaseY` (`footprintBaseY` en terrasses, surface la plus basse en organique) − `sink`, centrée sur
 * son empreinte (après rotation), tournée par quarts de tour horaires vus de dessus.
 * Repli : kit absent, ou pièce absente du kit → boîte de même empreinte et même hauteur, sans erreur.
 *
 * [V1-semis] Le même rendu affiche aussi des instances « libres » (l'ancien semis de `tile.prop`) :
 * position monde déjà calculée, échelle uniforme. Elles partagent les maillages sources des poses,
 * donc une pièce déjà utilisée par l'habillage ne coûte aucun draw call de plus.
 * Les maillages sources sont réutilisés d'un affichage à l'autre (seul leur tampon d'instances change) ;
 * ceux qui ne servent plus sont détruits.
 */
import { Scene } from '@babylonjs/core/scene';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import '@babylonjs/core/Meshes/thinInstanceMesh';
import type { PieceDef, Placement } from '../../core/dressing/types';
import { kitPiece, kitSourceMeshOf, rotatedFootprint } from '../../core/dressing/kit';
import { DEFAULT_SURFACE_OPTIONS, SurfaceMap, SurfaceOptions, footprintCenterWorld, pieceBaseY } from '../../core/terrain/surface';
import { KitData, KitMeshEntry, meshArrays } from './kit-data';

/** Métadonnées posées sur chaque maillage source créé. */
export interface KitSourceMetadata {
  kitSource: string;
  /** true = boîte de repli */
  fallback: boolean;
  /** Une entrée par pose, dans l'ordre des matrices (les poses d'abord). */
  instances: { pieceId: string; placement: Placement }[];
  /** Instances libres, à la suite des poses dans le tampon de matrices. */
  loose: KitLooseInstance[];
}

/** Instance libre : pièce posée par sa base au point monde (x, baseY, z). */
export interface KitLooseInstance {
  pieceId: string;
  x: number;
  z: number;
  /** Cote monde du bas de la pièce (enfoncement déjà déduit). */
  baseY: number;
  /** Quarts de tour horaires vus de dessus. */
  rot: number;
  /** Échelle uniforme (multipliée par l'échelle verticale de variante du kit). */
  scale: number;
  /** Donnée de l'appelant (ex. tuile et type de prop). */
  tag?: unknown;
}

export interface KitRenderStats {
  sources: number;
  /** Instances de poses. */
  instances: number;
  /** Instances libres (semis). */
  looseInstances: number;
  fallbackSources: number;
  skipped: number;
  triangles: number;
}

const emptyStats = (): KitRenderStats => ({ sources: 0, instances: 0, looseInstances: 0, fallbackSources: 0, skipped: 0, triangles: 0 });

type Lookup = (id: string) => PieceDef | undefined;

export class KitRenderer {
  private readonly scene: Scene;
  private kit: KitData | null = null;
  private surface: SurfaceOptions = { ...DEFAULT_SURFACE_OPTIONS };
  private sources: Mesh[] = [];
  /** Maillages sources par clé de regroupement, réutilisés d'un affichage à l'autre. */
  private pool = new Map<string, Mesh>();
  private material: StandardMaterial | null = null;
  private fallbackMaterial: StandardMaterial | null = null;
  private meshById = new Map<string, KitMeshEntry>();
  private map: SurfaceMap | null = null;
  private placements: readonly Placement[] = [];
  private loose: readonly KitLooseInstance[] = [];
  private stats: KitRenderStats = emptyStats();
  private readonly lookup: Lookup;
  /** [SPEC-RND-005] Appelé à la création de chaque matériau du kit (atlas, repli) : pose du greffon du plateau. */
  private materialHook: ((m: StandardMaterial) => void) | null = null;

  constructor(scene: Scene, lookup: Lookup = kitPiece) {
    this.scene = scene;
    this.lookup = lookup;
  }

  public setSurfaceOptions(opts: SurfaceOptions): void {
    this.surface = { ...opts };
  }

  /** Branche le kit (ou `null` pour le repli). Si des poses étaient déjà affichées, elles sont refaites. */
  public setKit(kit: KitData | null): void {
    this.kit = kit;
    this.meshById = new Map((kit?.index.meshes ?? []).map(m => [m.id, m]));
    // les sources portent l'ancien matériau ou l'ancienne géométrie : on les refait toutes
    this.disposeSources();
    this.material?.dispose(false, true);
    this.material = null;
    if (this.placements.length > 0 || this.loose.length > 0) this.rebuild();
  }

  /** [SPEC-RND-005] Branche le rappel de création de matériau ; appelé aussitôt pour les matériaux existants. */
  public setMaterialHook(hook: ((m: StandardMaterial) => void) | null): void {
    this.materialHook = hook;
    if (!hook) return;
    if (this.material) hook(this.material);
    if (this.fallbackMaterial) hook(this.fallbackMaterial);
  }

  public getSourceMeshes(): readonly Mesh[] {
    return this.sources;
  }

  public getStats(): Readonly<KitRenderStats> {
    return this.stats;
  }

  /** Efface tout : poses, instances libres et maillages sources. */
  public clear(): void {
    this.disposeSources();
    this.map = null;
    this.placements = [];
    this.loose = [];
    this.stats = emptyStats();
  }

  /**
   * Affiche les poses. Remplace les poses précédentes (les instances libres restent). Une pose dont la
   * pièce est inconnue du manifeste est ignorée (comptée dans `stats.skipped`) : sans empreinte, rien à dessiner.
   */
  public renderPlacements(map: SurfaceMap, placements: readonly Placement[]): void {
    this.map = map;
    this.placements = placements;
    this.rebuild();
  }

  /** Affiche les instances libres. Remplace les précédentes (les poses restent). */
  public renderLoose(items: readonly KitLooseInstance[]): void {
    if (items.length === 0 && this.loose.length === 0) return;
    this.loose = items;
    this.rebuild();
  }

  private disposeSources(): void {
    for (const m of this.pool.values()) m.dispose(false, false);
    this.pool.clear();
    this.sources = [];
  }

  /** Clé de regroupement (maillage source du kit, ou boîte de repli) et échelle verticale de variante. */
  private sourceOf(def: PieceDef): { key: string; fallback: boolean; scaleY: number } {
    const r = this.kit?.index.pieces[def.id];
    const entry = r ? this.meshById.get(r.mesh) : undefined;
    return entry
      ? { key: entry.id, fallback: false, scaleY: r!.scaleY }
      : { key: `fallback:${kitSourceMeshOf(def.id) ?? def.id}`, fallback: true, scaleY: 1 };
  }

  private rebuild(): void {
    this.stats = emptyStats();
    // regroupement par maillage source (variantes basse et haute ensemble), poses puis instances libres
    type Item = { def: PieceDef; scaleY: number; p?: Placement; l?: KitLooseInstance };
    const groups = new Map<string, { fallback: boolean; items: Item[] }>();
    const add = (pieceId: string, item: Omit<Item, 'def' | 'scaleY'>) => {
      const def = this.lookup(pieceId);
      if (!def) {
        this.stats.skipped++;
        return;
      }
      const src = this.sourceOf(def);
      let g = groups.get(src.key);
      if (!g) groups.set(src.key, (g = { fallback: src.fallback, items: [] }));
      g.items.push({ def, scaleY: src.scaleY, ...item });
    };
    for (const p of this.placements) add(p.pieceId, { p });
    for (const l of this.loose) add(l.pieceId, { l });

    for (const [key, mesh] of this.pool) {
      if (!groups.has(key)) {
        mesh.dispose(false, false);
        this.pool.delete(key);
      }
    }
    this.sources = [];
    const scale = new Vector3();
    const t = new Vector3();
    for (const [key, g] of groups) {
      let mesh = this.pool.get(key);
      if (!mesh) {
        mesh = g.fallback ? this.createFallbackSource(key) : this.createSource(this.meshById.get(key)!);
        this.pool.set(key, mesh);
      }
      const meta: KitSourceMetadata = { kitSource: key, fallback: g.fallback, instances: [], loose: [] };
      const buf = new Float32Array(16 * g.items.length);
      g.items.forEach(({ def, p, l, scaleY }, i) => {
        let rot: number;
        if (p) {
          const fp = rotatedFootprint(def, p.rot);
          const c = footprintCenterWorld(this.map!, p.x, p.y, fp.w, fp.h);
          const base = pieceBaseY(this.map!, p.x, p.y, fp.w, fp.h, this.surface) - def.sink;
          if (g.fallback) scale.set(def.footprint.w, def.height + def.sink, def.footprint.h);
          else scale.set(1, scaleY, 1);
          t.set(c.x, base, c.z);
          rot = p.rot;
          meta.instances.push({ pieceId: p.pieceId, placement: p });
        } else {
          const s = l!.scale;
          if (g.fallback) scale.set(def.footprint.w * s, (def.height + def.sink) * s, def.footprint.h * s);
          else scale.set(s, s * scaleY, s);
          t.set(l!.x, l!.baseY, l!.z);
          rot = l!.rot;
          meta.loose.push(l!);
        }
        // quart de tour horaire vu de dessus = +π/2 autour de y dans le repère main gauche de Babylon
        Matrix.ComposeToRef(scale, Quaternion.RotationYawPitchRoll((rot * Math.PI) / 2, 0, 0), t, TMP).copyToArray(buf, i * 16);
      });
      mesh.thinInstanceSetBuffer('matrix', buf, 16, true);
      mesh.thinInstanceRefreshBoundingInfo(false);
      mesh.metadata = meta;
      this.sources.push(mesh);
      this.stats.instances += meta.instances.length;
      this.stats.looseInstances += meta.loose.length;
      this.stats.triangles += (mesh.getTotalIndices() / 3) * g.items.length;
      if (g.fallback) this.stats.fallbackSources++;
    }
    this.stats.sources = this.sources.length;
  }

  private kitMaterial(): StandardMaterial {
    if (this.material) return this.material;
    const m = new StandardMaterial('kit_atlas', this.scene);
    m.specularColor = Color3.Black();
    if (this.kit?.atlasUrl) {
      const tex = new Texture(this.kit.atlasUrl, this.scene, false, false);
      tex.wrapU = Texture.CLAMP_ADDRESSMODE;
      tex.wrapV = Texture.CLAMP_ADDRESSMODE;
      m.diffuseTexture = tex;
    }
    m.freeze();
    this.material = m;
    this.materialHook?.(m);
    return m;
  }

  private createSource(e: KitMeshEntry): Mesh {
    const a = meshArrays(this.kit!, e);
    const vd = new VertexData();
    // copies : le binaire peut être relâché ou partagé entre scènes
    vd.positions = Float32Array.from(a.positions);
    vd.normals = Float32Array.from(a.normals);
    vd.uvs = Float32Array.from(a.uvs);
    vd.indices = Uint32Array.from(a.indices);
    const mesh = new Mesh(`kit_${e.id}`, this.scene);
    vd.applyToMesh(mesh, false);
    mesh.material = this.kitMaterial();
    mesh.isPickable = false;
    return mesh;
  }

  private createFallbackSource(key: string): Mesh {
    const mesh = CreateBox(`kit_${key}`, { size: 1 }, this.scene);
    mesh.bakeTransformIntoVertices(Matrix.Translation(0, 0.5, 0)); // base à y = 0
    if (!this.fallbackMaterial) {
      this.fallbackMaterial = new StandardMaterial('kit_fallback', this.scene);
      this.fallbackMaterial.diffuseColor = new Color3(0.55, 0.5, 0.45);
      this.fallbackMaterial.specularColor = Color3.Black();
      this.materialHook?.(this.fallbackMaterial);
    }
    mesh.material = this.fallbackMaterial;
    mesh.isPickable = false;
    return mesh;
  }
}

const TMP = new Matrix();
