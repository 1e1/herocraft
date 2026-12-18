/**
 * [SPEC-DRS-003] Rendu des poses du kit (jalon H4) : un maillage source par type de pièce utilisé,
 * toutes les occurrences en thin instances, un seul matériau et un seul atlas.
 *
 * Chaque instance est posée par sa base : bas de la pièce = `footprintBaseY` − `sink`, centrée sur
 * son empreinte (après rotation), tournée par quarts de tour horaires vus de dessus.
 * Repli : kit absent, ou pièce absente du kit → boîte de même empreinte et même hauteur, sans erreur.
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
import { DEFAULT_SURFACE_OPTIONS, SurfaceMap, SurfaceOptions, footprintBaseY, footprintCenterWorld } from '../../core/terrain/surface';
import { KitData, KitMeshEntry, meshArrays } from './kit-data';

/** Métadonnées posées sur chaque maillage source créé. */
export interface KitSourceMetadata {
  kitSource: string;
  /** true = boîte de repli */
  fallback: boolean;
  /** Une entrée par thin instance, dans l'ordre des matrices. */
  instances: { pieceId: string; placement: Placement }[];
}

export interface KitRenderStats {
  sources: number;
  instances: number;
  fallbackSources: number;
  skipped: number;
  triangles: number;
}

type Lookup = (id: string) => PieceDef | undefined;

export class KitRenderer {
  private readonly scene: Scene;
  private kit: KitData | null = null;
  private surface: SurfaceOptions = { ...DEFAULT_SURFACE_OPTIONS };
  private sources: Mesh[] = [];
  private material: StandardMaterial | null = null;
  private fallbackMaterial: StandardMaterial | null = null;
  private meshById = new Map<string, KitMeshEntry>();
  private last: { map: SurfaceMap; placements: readonly Placement[] } | null = null;
  private stats: KitRenderStats = { sources: 0, instances: 0, fallbackSources: 0, skipped: 0, triangles: 0 };
  private readonly lookup: Lookup;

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
    this.material?.dispose(false, true);
    this.material = null;
    if (this.last) this.renderPlacements(this.last.map, this.last.placements);
  }

  public getSourceMeshes(): readonly Mesh[] {
    return this.sources;
  }

  public getStats(): Readonly<KitRenderStats> {
    return this.stats;
  }

  public clear(): void {
    for (const m of this.sources) m.dispose(false, false);
    this.sources = [];
    this.last = null;
    this.stats = { sources: 0, instances: 0, fallbackSources: 0, skipped: 0, triangles: 0 };
  }

  /**
   * Affiche les poses. Remplace l'affichage précédent. Une pose dont la pièce est inconnue du
   * manifeste est ignorée (comptée dans `stats.skipped`) : sans empreinte, rien à dessiner.
   */
  public renderPlacements(map: SurfaceMap, placements: readonly Placement[]): void {
    this.clear();
    this.last = { map, placements };
    // regroupement par maillage source (variantes basse et haute ensemble)
    const groups = new Map<string, { fallback: boolean; items: { def: PieceDef; p: Placement; scaleY: number }[] }>();
    for (const p of placements) {
      const def = this.lookup(p.pieceId);
      if (!def) {
        this.stats.skipped++;
        continue;
      }
      const r = this.kit?.index.pieces[p.pieceId];
      const entry = r ? this.meshById.get(r.mesh) : undefined;
      const key = entry ? entry.id : `fallback:${kitSourceMeshOf(def.id) ?? def.id}`;
      let g = groups.get(key);
      if (!g) groups.set(key, (g = { fallback: !entry, items: [] }));
      g.items.push({ def, p, scaleY: entry ? r!.scaleY : 1 });
    }

    const scale = new Vector3();
    const t = new Vector3();
    for (const [key, g] of groups) {
      const mesh = g.fallback ? this.createFallbackSource(key) : this.createSource(this.meshById.get(key)!);
      const meta: KitSourceMetadata = { kitSource: key, fallback: g.fallback, instances: [] };
      const buf = new Float32Array(16 * g.items.length);
      g.items.forEach(({ def, p, scaleY }, i) => {
        const fp = rotatedFootprint(def, p.rot);
        const c = footprintCenterWorld(map, p.x, p.y, fp.w, fp.h);
        const base = footprintBaseY(map, p.x, p.y, fp.w, fp.h, this.surface) - def.sink;
        if (g.fallback) scale.set(def.footprint.w, def.height + def.sink, def.footprint.h);
        else scale.set(1, scaleY, 1);
        t.set(c.x, base, c.z);
        // quart de tour horaire vu de dessus = +π/2 autour de y dans le repère main gauche de Babylon
        Matrix.ComposeToRef(scale, Quaternion.RotationYawPitchRoll((p.rot * Math.PI) / 2, 0, 0), t, TMP).copyToArray(buf, i * 16);
        meta.instances.push({ pieceId: p.pieceId, placement: p });
      });
      mesh.thinInstanceSetBuffer('matrix', buf, 16, true);
      mesh.thinInstanceRefreshBoundingInfo(false);
      mesh.metadata = meta;
      this.sources.push(mesh);
      this.stats.instances += g.items.length;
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
    }
    mesh.material = this.fallbackMaterial;
    mesh.isPickable = false;
    return mesh;
  }
}

const TMP = new Matrix();
