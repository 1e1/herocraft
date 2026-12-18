/**
 * [SPEC-BLD-003] Rendu 3D des Bâtiments et Curseur Fantôme de Placement
 */
import { Scene } from '@babylonjs/core/scene';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { GeneratedMap, PlacedBuilding, StructureType } from '../core/types';
import { STRUCTURE_CATALOG } from '../core/construction/building-system';
import { DEFAULT_SURFACE_OPTIONS, SurfaceOptions, footprintBaseY, footprintCenterWorld } from '../core/terrain/surface';
import { sitOnBase } from './props-mesh';

export class BuildingRenderer {
  private scene: Scene;
  private ghostMesh: Mesh | null = null;
  private ghostMatValid: StandardMaterial;
  private ghostMatInvalid: StandardMaterial;
  private placedMeshes: Mesh[] = [];
  private placed: PlacedBuilding[] = [];
  private mapWidth = 0;
  private surface: SurfaceOptions = { ...DEFAULT_SURFACE_OPTIONS };

  constructor(scene: Scene) {
    this.scene = scene;

    // Matériau fantôme valide (Vert transparent luminescent)
    this.ghostMatValid = new StandardMaterial('ghost_valid_mat', this.scene);
    this.ghostMatValid.diffuseColor = Color3.FromHexString('#22c55e');
    this.ghostMatValid.emissiveColor = new Color3(0.1, 0.4, 0.1);
    this.ghostMatValid.alpha = 0.55;

    // Matériau fantôme invalide (Rouge transparent d'alerte)
    this.ghostMatInvalid = new StandardMaterial('ghost_invalid_mat', this.scene);
    this.ghostMatInvalid.diffuseColor = Color3.FromHexString('#ef4444');
    this.ghostMatInvalid.emissiveColor = new Color3(0.4, 0.05, 0.05);
    this.ghostMatInvalid.alpha = 0.55;
  }

  /** Mode et paliers du terrain courant (fournis par DioramaScene). */
  public setSurfaceOptions(opts: SurfaceOptions): void {
    this.surface = { ...opts };
  }

  public getGhostMesh(): Mesh | null {
    return this.ghostMesh;
  }

  public clear(): void {
    if (this.ghostMesh) {
      this.ghostMesh.dispose();
      this.ghostMesh = null;
    }
    for (const m of this.placedMeshes) {
      // chaque bâtiment a ses propres matériaux : on les libère avec lui
      m.dispose(false, true);
    }
    this.placedMeshes = [];
    this.placed = [];
  }

  /** Tuiles couvertes par les bâtiments posés, en index `y × largeur + x`. */
  public coveredTiles(): Set<number> {
    const out = new Set<number>();
    for (const b of this.placed) {
      for (let dy = 0; dy < b.height; dy++) for (let dx = 0; dx < b.width; dx++) out.add((b.y + dy) * this.mapWidth + b.x + dx);
    }
    return out;
  }

  public hideGhost(): void {
    if (this.ghostMesh) {
      this.ghostMesh.setEnabled(false);
    }
  }

  /**
   * Met à jour la position et la validité du curseur fantôme 3D
   */
  public updateGhost(
    type: StructureType,
    gridX: number,
    gridY: number,
    valid: boolean,
    mapData: GeneratedMap
  ): void {
    const def = STRUCTURE_CATALOG[type];
    // Base = plus haute tuile de l'empreinte, comme le bâtiment posé.
    const center = footprintCenterWorld(mapData, gridX, gridY, def.width, def.height);
    const baseY = footprintBaseY(mapData, gridX, gridY, def.width, def.height, this.surface);

    if (!this.ghostMesh || this.ghostMesh.name !== `ghost_${type}`) {
      if (this.ghostMesh) this.ghostMesh.dispose();
      this.ghostMesh = sitOnBase(MeshBuilder.CreateBox(`ghost_${type}`, {
        width: def.width * 0.95,
        height: 0.6,
        depth: def.height * 0.95
      }, this.scene));
    }

    this.ghostMesh.setEnabled(true);
    this.ghostMesh.material = valid ? this.ghostMatValid : this.ghostMatInvalid;
    this.ghostMesh.position.set(center.x, baseY, center.z);
  }

  /**
   * Instancie le modèle 3D du bâtiment posé
   */
  public renderBuilding(
    building: PlacedBuilding,
    mapData: GeneratedMap
  ): Mesh {
    // Enfants modelés avec leur base à y = 0 ; racine posée sur la plus haute tuile de l'empreinte.
    const center = footprintCenterWorld(mapData, building.x, building.y, building.width, building.height);
    const baseY = footprintBaseY(mapData, building.x, building.y, building.width, building.height, this.surface);

    const rootMesh = new Mesh(`building_${building.id}`, this.scene);

    if (building.type === 'STRUCTURE_CAMP') {
      // 1. Campement Fortifié (Feu de camp central + 3 tentes coniques)
      const fireBase = MeshBuilder.CreateCylinder('fire_base', { height: 0.3, diameter: 1.0, tessellation: 8 }, this.scene);
      const fireMat = new StandardMaterial('fireMat', this.scene);
      fireMat.diffuseColor = Color3.FromHexString('#ea580c');
      fireMat.emissiveColor = new Color3(0.8, 0.3, 0.05);
      fireBase.material = fireMat;
      fireBase.parent = rootMesh;
      fireBase.position.y = 0.15;

      const tentMat = new StandardMaterial('tentMat', this.scene);
      tentMat.diffuseColor = Color3.FromHexString('#d97706');

      const tentPositions = [
        [-0.9, -0.9], [0.9, -0.9], [0, 0.9]
      ];

      for (const [tx, tz] of tentPositions) {
        const tent = MeshBuilder.CreateCylinder('tent', { height: 0.9, diameterTop: 0.05, diameterBottom: 1.1, tessellation: 5 }, this.scene);
        tent.position.set(tx, 0.45, tz);
        tent.material = tentMat;
        tent.parent = rootMesh;
      }
    } else if (building.type === 'STRUCTURE_PIROGUE') {
      // 2. Cale & Pirogue (Coque élancée en bois)
      const boatMat = new StandardMaterial('boatMat', this.scene);
      boatMat.diffuseColor = Color3.FromHexString('#78350f');

      const hull = MeshBuilder.CreateBox('pirogue_hull', { width: 1.2, height: 0.5, depth: 3.2 }, this.scene);
      hull.material = boatMat;
      hull.position.y = 0.25;
      hull.parent = rootMesh;

      const mast = MeshBuilder.CreateCylinder('pirogue_mast', { height: 1.8, diameter: 0.1 }, this.scene);
      mast.position.y = 1.0;
      mast.parent = rootMesh;

      const sailMat = new StandardMaterial('sailMat', this.scene);
      sailMat.diffuseColor = Color3.FromHexString('#fef3c7');
      const sail = MeshBuilder.CreatePlane('pirogue_sail', { width: 1.1, height: 1.1 }, this.scene);
      sail.position.set(0, 1.2, 0.3);
      sail.material = sailMat;
      sail.parent = rootMesh;
    } else if (building.type === 'STRUCTURE_AIRSHIP') {
      // 3. Aéronef d'Évasion (Ballon zeppelin stylisé + nacelle)
      const balloonMat = new StandardMaterial('balloonMat', this.scene);
      balloonMat.diffuseColor = Color3.FromHexString('#b45309');
      balloonMat.emissiveColor = new Color3(0.2, 0.1, 0.02);

      const balloon = MeshBuilder.CreateSphere('airship_balloon', { diameterX: 3.2, diameterY: 1.8, diameterZ: 2.2, segments: 12 }, this.scene);
      balloon.position.y = 1.9;
      balloon.material = balloonMat;
      balloon.parent = rootMesh;

      const gondolaMat = new StandardMaterial('gondolaMat', this.scene);
      gondolaMat.diffuseColor = Color3.FromHexString('#451a03');
      const gondola = MeshBuilder.CreateBox('airship_gondola', { width: 1.4, height: 0.6, depth: 1.8 }, this.scene);
      gondola.position.y = 0.3; // nacelle posée au sol
      gondola.material = gondolaMat;
      gondola.parent = rootMesh;
    } else if (building.type === 'STRUCTURE_PALISADE') {
      // 4. Palissade Défensive (Pieux de bois pointus)
      const woodMat = new StandardMaterial('woodMat', this.scene);
      woodMat.diffuseColor = Color3.FromHexString('#573318');

      for (let i = -0.3; i <= 0.3; i += 0.3) {
        const spike = MeshBuilder.CreateCylinder('palisade_spike', { height: 1.2, diameterTop: 0.05, diameterBottom: 0.25, tessellation: 5 }, this.scene);
        spike.position.set(i, 0.6, 0);
        spike.material = woodMat;
        spike.parent = rootMesh;
      }
    }

    rootMesh.position.set(center.x, baseY, center.z);
    this.placedMeshes.push(rootMesh);
    this.placed.push(building);
    this.mapWidth = mapData.width;
    return rootMesh;
  }
}

