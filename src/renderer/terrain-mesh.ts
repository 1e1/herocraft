/**
 * [SPEC-RND-001], [SPEC-RND-002], [SPEC-RND-004] Rendu 3D Diorama & Terrasses Tabletop
 * Supporte le mode terrasses étagées (Warcraft III / HeroQuest) et les calques de diagnostic.
 */
import { Scene } from '@babylonjs/core/scene';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { GeneratedMap, MAP_CONFIG, TileData } from '../core/types';
import { SurfaceOptions, tileTopY, tileToWorld } from '../core/terrain/surface';
import { BIOME_PALETTES, COMMON_COLORS } from './palette';

export type DisplayMode = 
  | 'BOTW_DIORAMA' 
  | 'HEROQUEST_ROOMS' 
  | 'LITHOLOGY' 
  | 'HEIGHTMAP' 
  | 'BIOMES' 
  | 'SLOPES' 
  | 'WALKABLE' 
  | 'CLEARANCE';

export class TerrainMeshBuilder {
  /**
   * Construit le terrain. Toutes les cotes viennent de `tileTopY` (cœur) :
   * le mesh est, par construction, la fonction `surfaceY`.
   * - organique : un sommet au centre de chaque tuile, quads triangulés (i0, i2, i1) / (i1, i2, i3) ;
   * - terrasses : une dalle plate par tuile et des faces verticales entre paliers différents.
   */
  public static createTerrainMesh(
    scene: Scene,
    mapData: GeneratedMap,
    mode: DisplayMode,
    surface: SurfaceOptions
  ): Mesh {
    const width = mapData.width;
    const height = mapData.height;

    const positions: number[] = [];
    const indices: number[] = [];
    const normals: number[] = [];
    const colors: number[] = [];
    const uvs: number[] = [];

    const slabBottomY = -2.5;

    const getTile = (x: number, y: number): TileData => {
      const cx = Math.max(0, Math.min(width - 1, x));
      const cy = Math.max(0, Math.min(height - 1, y));
      return mapData.tiles[cy][cx];
    };
    const topY = (x: number, y: number): number => tileTopY(mapData, x, y, surface);

    // Détermination de la couleur selon le mode
    const getVertexColor = (tile: TileData): Color3 => {
      switch (mode) {
        case 'HEROQUEST_ROOMS': {
          if (tile.isChokePoint) return new Color3(1.0, 0.85, 0.1); // Jaune or pour les goulots d'étranglement
          if (tile.roomId !== undefined) {
            const roomColors = [
              new Color3(0.2, 0.6, 0.9), // Salle 0 (Spawn)
              new Color3(0.8, 0.4, 0.8), // Salle 1
              new Color3(0.2, 0.8, 0.4), // Salle 2 (Camp)
              new Color3(0.9, 0.6, 0.2), // Salle 3
              new Color3(0.9, 0.3, 0.3), // Salle 4 (Cataclysme)
              new Color3(0.4, 0.5, 0.9)  // Salle 5
            ];
            return roomColors[tile.roomId % roomColors.length];
          }
          if (tile.walkable) return new Color3(0.65, 0.55, 0.45); // Couloir praticable
          return new Color3(0.2, 0.2, 0.25); // Mur / falaise
        }
        case 'LITHOLOGY': {
          switch (tile.lithology) {
            case 'LITHO_GRANITE': return COMMON_COLORS.LITHO_GRANITE;
            case 'LITHO_SANDSTONE': return COMMON_COLORS.LITHO_SANDSTONE;
            case 'LITHO_ALLUVIUM': return COMMON_COLORS.LITHO_ALLUVIUM;
            case 'LITHO_VOLCANIC': return COMMON_COLORS.LITHO_VOLCANIC;
            case 'LITHO_METEORIC': return COMMON_COLORS.LITHO_METEORIC;
          }
          break;
        }
        case 'HEIGHTMAP': {
          const h = tile.elevation;
          return new Color3(h, h, h);
        }
        case 'BIOMES': {
          switch (tile.biome) {
            case 'PLAINS': return new Color3(0.35, 0.85, 0.25);
            case 'FOREST': return new Color3(0.85, 0.45, 0.15);
            case 'HIGHLANDS': return new Color3(0.65, 0.6, 0.55);
            case 'SWAMP': return new Color3(0.2, 0.35, 0.3);
          }
          break;
        }
        case 'SLOPES': {
          if (tile.isCliff) return new Color3(0.95, 0.15, 0.15);
          const ratio = Math.min(1.0, tile.slope / MAP_CONFIG.CLIFF_THRESHOLD);
          return new Color3(ratio, 1.0 - ratio * 0.5, 0.15);
        }
        case 'WALKABLE': {
          return tile.walkable ? new Color3(0.2, 0.8, 0.35) : new Color3(0.9, 0.2, 0.2);
        }
        case 'CLEARANCE': {
          if (tile.clearance === 0) return new Color3(0.2, 0.2, 0.2);
          if (tile.clearance === 1) return new Color3(0.85, 0.65, 0.2);
          if (tile.clearance === 2) return new Color3(0.2, 0.75, 0.95); // Héros 2x2
          return new Color3(0.4, 0.45, 0.98); // 3+
        }
        case 'BOTW_DIORAMA':
        default: {
          // Écoulements de fluides [SPEC-FLU-001]
          if (tile.fluid === 'LAVA') {
            return COMMON_COLORS.LAVA_GLOW;
          }
          if (tile.fluid === 'WATER' && !tile.isShallowWater) {
            return COMMON_COLORS.WATER_DEEP;
          }
          if (tile.fluid === 'WATER' && tile.isShallowWater) {
            return COMMON_COLORS.WATER_SHALLOW;
          }

          // Effets cataclysmiques
          if (tile.lithology === 'LITHO_METEORIC') {
            return Color3.Lerp(COMMON_COLORS.LITHO_METEORIC, COMMON_COLORS.METEOR_CORE, 0.35);
          }
          if (tile.lithology === 'LITHO_VOLCANIC') {
            return tile.elevation > 0.55 ? COMMON_COLORS.LAVA_GLOW : COMMON_COLORS.LITHO_VOLCANIC;
          }

          if (tile.isCliff) {
            return COMMON_COLORS.CLIFF_EDGE;
          }

          // Blending multi-biomes
          let r = 0, g = 0, b = 0;
          for (const [biomeKey, w] of Object.entries(tile.biomeWeights)) {
            if (w <= 0) continue;
            const pal = BIOME_PALETTES[biomeKey as keyof typeof BIOME_PALETTES];
            const tElev = Math.min(1.0, tile.elevation * 1.3);
            const groundCol = Color3.Lerp(pal.groundLow, pal.groundHigh, tElev);
            r += groundCol.r * w;
            g += groundCol.g * w;
            b += groundCol.b * w;
          }

          // Si c'est un couloir battu
          if (tile.walkable && tile.roomId === undefined) {
            const pathTint = COMMON_COLORS.PATH_WAY;
            r = r * 0.7 + pathTint.r * 0.3;
            g = g * 0.7 + pathTint.g * 0.3;
            b = b * 0.7 + pathTint.b * 0.3;
          }

          return new Color3(r, g, b);
        }
      }
    };

    const pushVertex = (gx: number, gy: number, y: number, c: Color3): number => {
      const w = tileToWorld(mapData, gx, gy);
      positions.push(w.x, y, w.z);
      uvs.push(gx / (width - 1), gy / (height - 1));
      colors.push(c.r, c.g, c.b, 1.0);
      return positions.length / 3 - 1;
    };

    /**
     * Ajoute un triangle orienté vers `outward` selon la convention de VertexData.ComputeNormals
     * (normale = (p1 − p2) × (p3 − p2), main gauche).
     */
    const pushTri = (a: number, b: number, c: number, outward: [number, number, number]): void => {
      const p = (i: number, k: number) => positions[i * 3 + k];
      const ux = p(a, 0) - p(b, 0), uy = p(a, 1) - p(b, 1), uz = p(a, 2) - p(b, 2);
      const vx = p(c, 0) - p(b, 0), vy = p(c, 1) - p(b, 1), vz = p(c, 2) - p(b, 2);
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      if (nx * outward[0] + ny * outward[1] + nz * outward[2] >= 0) indices.push(a, b, c);
      else indices.push(a, c, b);
    };

    /** Quad vertical sur l'arête (gx0, gy0)–(gx1, gy1), entre yLow et yHigh. */
    const pushWall = (
      gx0: number, gy0: number, gx1: number, gy1: number,
      yLow: number, yHigh: number, c: Color3, outward: [number, number, number]
    ): void => {
      const t0 = pushVertex(gx0, gy0, yHigh, c);
      const t1 = pushVertex(gx1, gy1, yHigh, c);
      const b0 = pushVertex(gx0, gy0, yLow, c);
      const b1 = pushVertex(gx1, gy1, yLow, c);
      pushTri(t0, b0, t1, outward);
      pushTri(t1, b0, b1, outward);
    };

    const rockCol = COMMON_COLORS.ROCK_SLAB;

    if (!surface.terraceMode) {
      // 1. Surface organique : un sommet au centre de chaque tuile
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          pushVertex(x, y, topY(x, y), getVertexColor(getTile(x, y)));
        }
      }
      for (let y = 0; y < height - 1; y++) {
        for (let x = 0; x < width - 1; x++) {
          const i0 = y * width + x;
          const i1 = y * width + (x + 1);
          const i2 = (y + 1) * width + x;
          const i3 = (y + 1) * width + (x + 1);
          indices.push(i0, i2, i1);
          indices.push(i1, i2, i3);
        }
      }

      // 2. Tranches du diorama, le long des centres des tuiles de bord
      const addSideWall = (edge: [number, number][], outward: [number, number, number]) => {
        for (let i = 0; i < edge.length - 1; i++) {
          const [x0, y0] = edge[i];
          const [x1, y1] = edge[i + 1];
          const v0 = pushVertex(x0, y0, Math.max(topY(x0, y0), 0), rockCol);
          const v1 = pushVertex(x1, y1, Math.max(topY(x1, y1), 0), rockCol);
          const v2 = pushVertex(x0, y0, slabBottomY, rockCol);
          const v3 = pushVertex(x1, y1, slabBottomY, rockCol);
          pushTri(v0, v2, v1, outward);
          pushTri(v1, v2, v3, outward);
        }
      };
      const north: [number, number][] = [];
      const south: [number, number][] = [];
      for (let x = 0; x < width; x++) { north.push([x, 0]); south.push([x, height - 1]); }
      const east: [number, number][] = [];
      const west: [number, number][] = [];
      for (let y = 0; y < height; y++) { east.push([width - 1, y]); west.push([0, y]); }
      addSideWall(north, [0, 0, 1]);
      addSideWall(south, [0, 0, -1]);
      addSideWall(east, [1, 0, 0]);
      addSideWall(west, [-1, 0, 0]);
    } else {
      // 1. Une dalle plate par tuile (sommets non partagés : normales franches)
      const up: [number, number, number] = [0, 1, 0];
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const yTop = topY(x, y);
          const c = getVertexColor(getTile(x, y));
          const a = pushVertex(x - 0.5, y - 0.5, yTop, c);
          const b = pushVertex(x + 0.5, y - 0.5, yTop, c);
          const cc = pushVertex(x - 0.5, y + 0.5, yTop, c);
          const d = pushVertex(x + 0.5, y + 0.5, yTop, c);
          pushTri(a, cc, b, up);
          pushTri(b, cc, d, up);
        }
      }

      // 2. Faces verticales entre tuiles voisines de paliers différents, tournées vers la plus basse
      const cliffColor = (hx: number, hy: number): Color3 =>
        mode === 'BOTW_DIORAMA' ? COMMON_COLORS.CLIFF_EDGE : getVertexColor(getTile(hx, hy)).scale(0.7);
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const here = topY(x, y);
          if (x + 1 < width) {
            const east = topY(x + 1, y);
            if (east !== here) {
              const eastLower = east < here;
              pushWall(x + 0.5, y - 0.5, x + 0.5, y + 0.5, Math.min(here, east), Math.max(here, east),
                eastLower ? cliffColor(x, y) : cliffColor(x + 1, y), eastLower ? [1, 0, 0] : [-1, 0, 0]);
            }
          }
          if (y + 1 < height) {
            const south = topY(x, y + 1);
            if (south !== here) {
              const southLower = south < here;
              // +y de grille = −z monde
              pushWall(x - 0.5, y + 0.5, x + 0.5, y + 0.5, Math.min(here, south), Math.max(here, south),
                southLower ? cliffColor(x, y) : cliffColor(x, y + 1), southLower ? [0, 0, -1] : [0, 0, 1]);
            }
          }
        }
      }

      // 3. Tranches du diorama, sur le bord extérieur des dalles
      for (let x = 0; x < width; x++) {
        pushWall(x - 0.5, -0.5, x + 0.5, -0.5, slabBottomY, topY(x, 0), rockCol, [0, 0, 1]);
        pushWall(x - 0.5, height - 0.5, x + 0.5, height - 0.5, slabBottomY, topY(x, height - 1), rockCol, [0, 0, -1]);
      }
      for (let y = 0; y < height; y++) {
        pushWall(-0.5, y - 0.5, -0.5, y + 0.5, slabBottomY, topY(0, y), rockCol, [-1, 0, 0]);
        pushWall(width - 0.5, y - 0.5, width - 0.5, y + 0.5, slabBottomY, topY(width - 1, y), rockCol, [1, 0, 0]);
      }
    }

    VertexData.ComputeNormals(positions, indices, normals);

    const customMesh = new Mesh('terrain_diorama', scene);
    const vertexData = new VertexData();
    vertexData.positions = positions;
    vertexData.indices = indices;
    vertexData.normals = normals;
    vertexData.colors = colors;
    vertexData.uvs = uvs;
    vertexData.applyToMesh(customMesh);

    const mat = new StandardMaterial('terrain_mat', scene);
    mat.specularColor = new Color3(0.04, 0.04, 0.04);
    mat.ambientColor = new Color3(0.42, 0.42, 0.42);
    customMesh.material = mat;

    return customMesh;
  }
}
