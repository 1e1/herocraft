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
import { BIOME_PALETTES, CLIFF_FACE_TINT, CLIFF_TOP_TINT, COMMON_COLORS, ORGANIC_CLIFF_TINT, STEP_FACE_TINT } from './palette';

export type DisplayMode = 
  | 'BOTW_DIORAMA' 
  | 'HEROQUEST_ROOMS' 
  | 'LITHOLOGY' 
  | 'HEIGHTMAP' 
  | 'BIOMES' 
  | 'SLOPES' 
  | 'WALKABLE' 
  | 'CLEARANCE';

/** Roche d'une tuile : roche de ses biomes (pondérée), ou de sa lithologie de cataclysme. */
export function rockColor(tile: TileData): Color3 {
  if (tile.lithology === 'LITHO_METEORIC') return COMMON_COLORS.LITHO_METEORIC.clone();
  let r = 0, g = 0, b = 0, sum = 0;
  for (const [biomeKey, w] of Object.entries(tile.biomeWeights)) {
    if (w <= 0) continue;
    const rock = BIOME_PALETTES[biomeKey as keyof typeof BIOME_PALETTES].rock;
    r += rock.r * w; g += rock.g * w; b += rock.b * w; sum += w;
  }
  const biomeRock = sum > 0 ? new Color3(r / sum, g / sum, b / sum) : BIOME_PALETTES[tile.biome].rock.clone();
  // Basalte : roche du biome noircie vers la lithologie volcanique.
  return tile.lithology === 'LITHO_VOLCANIC' ? Color3.Lerp(biomeRock, COMMON_COLORS.LITHO_VOLCANIC, 0.5) : biomeRock;
}

/**
 * Face verticale entre deux paliers : roche de la tuile haute (affichée légèrement assombrie,
 * voir STEP_FACE_TINT). Si l'une des deux tuiles est une falaise (`isCliff`, infranchissable),
 * la face est nettement plus sombre.
 */
export function stepFaceColor(high: TileData, low: TileData): Color3 {
  return rockColor(high).scale(high.isCliff || low.isCliff ? CLIFF_FACE_TINT : STEP_FACE_TINT);
}

/**
 * Couleur du dessus d'une tuile en mode diorama (eau, lave, sol, falaise).
 * `organique` ([SPEC-RND-004]) : une falaise n'y est pas une paroi mais une pente continue ; sa roche n'est éclaircie
 * que de `ORGANIC_CLIFF_TINT` (la teinte des terrasses, 0,55, y dessinait de longues traînées presque noires).
 * `corridorTint` (vrai par défaut, couleurs de sommet du jeu) : 30 % de `PATH_WAY` sur toute tuile praticable hors
 * salle ; le sol net de `[SPEC-TEX-002]` le retire et peint le chemin sur le squelette à la place.
 */
export function dioramaGroundColor(tile: TileData, relief: 'terrasses' | 'organique' = 'terrasses', corridorTint = true): Color3 {
  // Écoulements de fluides [SPEC-FLU-001]
  if (tile.fluid === 'LAVA') return COMMON_COLORS.LAVA_GLOW;
  if (tile.fluid === 'WATER') return tile.isShallowWater ? COMMON_COLORS.WATER_SHALLOW : COMMON_COLORS.WATER_DEEP;

  // Effets cataclysmiques. Sol d'impact : verre sombre violacé, hors de la gamme de l'eau.
  // L'accent cyan du cœur a été retiré : au fond de la cuvette, il se lisait comme une flaque.
  if (tile.lithology === 'LITHO_METEORIC') return COMMON_COLORS.LITHO_METEORIC;
  // Sol volcanique sec : basalte sombre qui vire aux scories brun-rouge avec l'altitude.
  // La couleur de la lave est réservée aux tuiles qui portent réellement de la lave.
  if (tile.lithology === 'LITHO_VOLCANIC') {
    const t = Math.min(1, Math.max(0, (tile.elevation - 0.3) / 0.5));
    return Color3.Lerp(COMMON_COLORS.LITHO_VOLCANIC, COMMON_COLORS.LITHO_VOLCANIC_HIGH, t);
  }

  // Falaise infranchissable : roche nue, plus sombre qu'une marche
  if (tile.isCliff) return rockColor(tile).scale(relief === 'organique' ? ORGANIC_CLIFF_TINT : CLIFF_TOP_TINT);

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
  if (corridorTint && tile.walkable && tile.roomId === undefined) {
    const pathTint = COMMON_COLORS.PATH_WAY;
    r = r * 0.7 + pathTint.r * 0.3;
    g = g * 0.7 + pathTint.g * 0.3;
    b = b * 0.7 + pathTint.b * 0.3;
  }

  return new Color3(r, g, b);
}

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
    const getVertexColor = (x: number, y: number): Color3 => {
      const tile = getTile(x, y);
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
        default:
          return dioramaGroundColor(tile, surface.terraceMode ? 'terrasses' : 'organique');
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
      yLow: number, yHigh: number, c: Color3, outward: [number, number, number], cLow: Color3 = c
    ): void => {
      const t0 = pushVertex(gx0, gy0, yHigh, c);
      const t1 = pushVertex(gx1, gy1, yHigh, c);
      const b0 = pushVertex(gx0, gy0, yLow, cLow);
      const b1 = pushVertex(gx1, gy1, yLow, cLow);
      pushTri(t0, b0, t1, outward);
      pushTri(t1, b0, b1, outward);
    };

    const rockCol = COMMON_COLORS.ROCK_SLAB;
    /**
     * Haut des tranches extérieures : en diorama, la roche de la tuile de bord (même famille que les
     * faces de palier), qui se fond vers le socle sombre ROCK_SLAB en bas ; ailleurs, le socle uni.
     */
    const sliceTop = (x: number, y: number): Color3 =>
      mode === 'BOTW_DIORAMA' ? rockColor(getTile(x, y)).scale(STEP_FACE_TINT * 0.8) : rockCol;

    if (!surface.terraceMode) {
      // 1. Surface organique : un sommet au centre de chaque tuile
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          pushVertex(x, y, topY(x, y), getVertexColor(x, y));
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
          const v0 = pushVertex(x0, y0, Math.max(topY(x0, y0), 0), sliceTop(x0, y0));
          const v1 = pushVertex(x1, y1, Math.max(topY(x1, y1), 0), sliceTop(x1, y1));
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
          const c = getVertexColor(x, y);
          const a = pushVertex(x - 0.5, y - 0.5, yTop, c);
          const b = pushVertex(x + 0.5, y - 0.5, yTop, c);
          const cc = pushVertex(x - 0.5, y + 0.5, yTop, c);
          const d = pushVertex(x + 0.5, y + 0.5, yTop, c);
          pushTri(a, cc, b, up);
          pushTri(b, cc, d, up);
        }
      }

      // 2. Faces verticales entre tuiles voisines de paliers différents, tournées vers la plus basse
      // Diorama : roche de la tuile haute, assombrie modérément (plus fortement contre une falaise isCliff).
      const cliffColor = (hx: number, hy: number, lx: number, ly: number): Color3 =>
        mode === 'BOTW_DIORAMA' ? stepFaceColor(getTile(hx, hy), getTile(lx, ly)) : getVertexColor(hx, hy).scale(0.7);
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const here = topY(x, y);
          if (x + 1 < width) {
            const east = topY(x + 1, y);
            if (east !== here) {
              const eastLower = east < here;
              pushWall(x + 0.5, y - 0.5, x + 0.5, y + 0.5, Math.min(here, east), Math.max(here, east),
                eastLower ? cliffColor(x, y, x + 1, y) : cliffColor(x + 1, y, x, y), eastLower ? [1, 0, 0] : [-1, 0, 0]);
            }
          }
          if (y + 1 < height) {
            const south = topY(x, y + 1);
            if (south !== here) {
              const southLower = south < here;
              // +y de grille = −z monde
              pushWall(x - 0.5, y + 0.5, x + 0.5, y + 0.5, Math.min(here, south), Math.max(here, south),
                southLower ? cliffColor(x, y, x, y + 1) : cliffColor(x, y + 1, x, y), southLower ? [0, 0, -1] : [0, 0, 1]);
            }
          }
        }
      }

      // 3. Tranches du diorama, sur le bord extérieur des dalles
      for (let x = 0; x < width; x++) {
        pushWall(x - 0.5, -0.5, x + 0.5, -0.5, slabBottomY, topY(x, 0), sliceTop(x, 0), [0, 0, 1], rockCol);
        pushWall(x - 0.5, height - 0.5, x + 0.5, height - 0.5, slabBottomY, topY(x, height - 1), sliceTop(x, height - 1), [0, 0, -1], rockCol);
      }
      for (let y = 0; y < height; y++) {
        pushWall(-0.5, y - 0.5, -0.5, y + 0.5, slabBottomY, topY(0, y), sliceTop(0, y), [-1, 0, 0], rockCol);
        pushWall(width - 0.5, y - 0.5, width - 0.5, y + 0.5, slabBottomY, topY(width - 1, y), sliceTop(width - 1, y), [1, 0, 0], rockCol);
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
