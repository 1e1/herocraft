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

export class BuildingRenderer {
  private scene: Scene;
  private ghostMesh: Mesh | null = null;
  private ghostMatValid: StandardMaterial;
  private ghostMatInvalid: StandardMaterial;
  private placedMeshes: Mesh[] = [];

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

  public clear(): void {
    if (this.ghostMesh) {
      this.ghostMesh.dispose();
      this.ghostMesh = null;
    }
    for (const m of this.placedMeshes) {
      m.dispose();
    }
    this.placedMeshes = [];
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
    mapData: GeneratedMap,
    heightScale = 3.8,
    cellSize = 1.0
  ): void {
    const def = STRUCTURE_CATALOG[type];
    const halfW = (mapData.width - 1) * 0.5;
    const halfH = (mapData.height - 1) * 0.5;

    const centerX = gridX + (def.width - 1) * 0.5;
    const centerY = gridY + (def.height - 1) * 0.5;
    const posX = (centerX - halfW) * cellSize;
    const posZ = -(centerY - halfH) * cellSize;

    // Altitude moyenne sous l'empreinte
    let totalElev = 0;
    for (let dy = 0; dy < def.height; dy++) {
      for (let dx = 0; dx < def.width; dx++) {
        const tx = Math.min(mapData.width - 1, gridX + dx);
        const ty = Math.min(mapData.height - 1, gridY + dy);
        totalElev += mapData.tiles[ty][tx].elevation;
      }
    }
    const avgElev = totalElev / (def.width * def.height);
    const posY = avgElev * heightScale + 0.15;

    if (!this.ghostMesh || this.ghostMesh.name !== `ghost_${type}`) {
      if (this.ghostMesh) this.ghostMesh.dispose();
      this.ghostMesh = MeshBuilder.CreateBox(`ghost_${type}`, {
        width: def.width * cellSize * 0.95,
        height: 0.6,
        depth: def.height * cellSize * 0.95
      }, this.scene);
    }

    this.ghostMesh.setEnabled(true);
    this.ghostMesh.material = valid ? this.ghostMatValid : this.ghostMatInvalid;
    this.ghostMesh.position.set(posX, posY, posZ);
  }

  /**
   * Instancie le modèle 3D du bâtiment posé
   */
  public renderBuilding(
    building: PlacedBuilding,
    mapData: GeneratedMap,
    heightScale = 3.8,
    cellSize = 1.0
  ): Mesh {
    const halfW = (mapData.width - 1) * 0.5;
    const halfH = (mapData.height - 1) * 0.5;

    const centerX = building.x + (building.width - 1) * 0.5;
    const centerY = building.y + (building.height - 1) * 0.5;
    const posX = (centerX - halfW) * cellSize;
    const posZ = -(centerY - halfH) * cellSize;

    const tile = mapData.tiles[building.y][building.x];
    const posY = tile.elevation * heightScale;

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
      balloon.position.y = 2.4;
      balloon.material = balloonMat;
      balloon.parent = rootMesh;

      const gondolaMat = new StandardMaterial('gondolaMat', this.scene);
      gondolaMat.diffuseColor = Color3.FromHexString('#451a03');
      const gondola = MeshBuilder.CreateBox('airship_gondola', { width: 1.4, height: 0.6, depth: 1.8 }, this.scene);
      gondola.position.y = 0.8;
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

    rootMesh.position.set(posX, posY, posZ);
    this.placedMeshes.push(rootMesh);
    return rootMesh;
  }
}

