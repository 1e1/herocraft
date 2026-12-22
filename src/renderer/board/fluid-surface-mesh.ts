/**
 * [SPEC-WAT-003] Surface de l'eau et de la lave dans la scène (jalon A3) : un maillage (opaque, sauf le dernier pixel
 * du rivage, anticrénelé en alpha), un
 * `StandardMaterial` qui porte le greffon du plateau (famille `water`), le champ des fluides en texture W × H.
 * Données et règles : `water-surface.ts`. Créé seulement à la première demande du mode `toon-eau` (relief continu,
 * vue du diorama) ; masqué hors de ce mode : un seul draw call quand il est affiché, aucun sinon.
 */
import type { Scene } from '@babylonjs/core/scene';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Material } from '@babylonjs/core/Materials/material';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import type { GeneratedMap } from '../../core/types';
import type { SurfaceOptions } from '../../core/terrain/surface';
import { buildFluidField, buildFluidMesh, type FluidField, type FluidMesh } from './water-surface';

export interface FluidSurfaceStats { triangles: number; skirtTriangles: number; cells: number; vertices: number; fieldBytes: number; buildMs: number }

export class FluidSurface {
  private readonly scene: Scene;
  readonly material: StandardMaterial;
  private mesh: Mesh | null = null;
  private texture: RawTexture | null = null;
  private builtFor: GeneratedMap | null = null;
  field: FluidField | null = null;
  geometry: FluidMesh | null = null;
  stats: FluidSurfaceStats | null = null;

  constructor(scene: Scene) {
    this.scene = scene;
    this.material = new StandardMaterial('fluid_mat', scene);
    this.material.diffuseColor = new Color3(1, 1, 1);
    this.material.specularColor = new Color3(0, 0, 0);
    // bord du rivage anticrénelé : le shader écrit la couverture du dernier pixel en alpha (mélange, profondeur écrite)
    this.material.transparencyMode = Material.MATERIAL_ALPHABLEND;
  }

  /** Construit (ou reconstruit pour une nouvelle carte) le maillage et le champ. */
  build(map: GeneratedMap, surface: SurfaceOptions): void {
    if (this.builtFor === map && this.mesh) return;
    const t0 = performance.now();
    const field = buildFluidField(map);
    const geo = buildFluidMesh(map, surface);
    this.mesh?.dispose();
    const mesh = new Mesh('fluid_surface', this.scene);
    const vd = new VertexData();
    vd.positions = geo.positions;
    vd.indices = geo.indices;
    vd.normals = geo.normals;
    vd.colors = geo.colors;
    vd.applyToMesh(mesh);
    mesh.material = this.material;
    mesh.isPickable = false; // un clic sur l'eau désigne la tuile du terrain dessous, comme avant
    mesh.setEnabled(geo.triangles > 0);
    this.mesh = mesh;
    if (this.texture && this.texture.getSize().width === field.width && this.texture.getSize().height === field.height) this.texture.update(field.data);
    else {
      this.texture?.dispose();
      this.texture = RawTexture.CreateRGBATexture(field.data, field.width, field.height, this.scene, false, false, Texture.BILINEAR_SAMPLINGMODE);
      this.texture.name = 'board_fluid';
      this.texture.wrapU = Texture.CLAMP_ADDRESSMODE;
      this.texture.wrapV = Texture.CLAMP_ADDRESSMODE;
    }
    this.field = field;
    this.geometry = geo;
    this.builtFor = map;
    this.stats = { triangles: geo.triangles, skirtTriangles: geo.skirtTriangles, cells: geo.cells, vertices: geo.positions.length / 3, fieldBytes: field.data.length, buildMs: performance.now() - t0 };
  }

  getTexture(): RawTexture | null {
    return this.texture;
  }

  getMesh(): Mesh | null {
    return this.mesh;
  }

  setVisible(on: boolean): void {
    this.mesh?.setEnabled(on && !!this.geometry && this.geometry.triangles > 0);
  }

  dispose(): void {
    this.mesh?.dispose();
    this.mesh = null;
    this.texture?.dispose();
    this.texture = null;
    this.material.dispose();
    this.builtFor = null;
  }
}
