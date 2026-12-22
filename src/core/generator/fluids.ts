/**
 * [SPEC-FLU-001] Simulateur Multi-Fluides : Écoulement d'Eau & Lave Magmatique
 * Modélise la physique d'écoulement gravitaire et les réactions de trempe (lave + eau = basalte).
 */
import { PRNG } from '../math/prng';
import { CataclysmFeature, FluidType, LithologyType, MAP_CONFIG } from '../types';

export interface MultiFluidResult {
  fluidMap: FluidType[][];
  fluidDepth: number[][];
  shallowWaterMap: boolean[][];
  riverMap: boolean[][];
  lavaMap: boolean[][];
}

export class FluidSimulator {
  private prng: PRNG;

  constructor(prng: PRNG) {
    this.prng = prng;
  }

  /**
   * Simule les masses d'eau, cours d'eau et coulées de lave magmatique
   */
  public simulateFluids(
    heightmap: number[][],
    cataclysm: CataclysmFeature,
    lithology: LithologyType[][],
    waterLevel: number = MAP_CONFIG.WATER_LEVEL
  ): MultiFluidResult {
    const width = heightmap[0].length;
    const height = heightmap.length;

    const fluidMap: FluidType[][] = Array.from({ length: height }, () => new Array(width).fill('NONE'));
    const fluidDepth: number[][] = Array.from({ length: height }, () => new Array(width).fill(0));
    const shallowWaterMap: boolean[][] = Array.from({ length: height }, () => new Array(width).fill(false));
    const riverMap: boolean[][] = Array.from({ length: height }, () => new Array(width).fill(false));
    const lavaMap: boolean[][] = Array.from({ length: height }, () => new Array(width).fill(false));

    // 1. Remplissage gravitaire des nappes d'eau
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const h = heightmap[y][x];
        if (h <= waterLevel) {
          fluidMap[y][x] = 'WATER';
          const depth = waterLevel - h;
          fluidDepth[y][x] = depth;
          if (depth <= 0.05) {
            shallowWaterMap[y][x] = true;
          }
        }
      }
    }

    // 2. Traçage d'une rivière de source en altitude
    let sourceCandidates: { x: number; y: number; h: number }[] = [];
    for (let y = 2; y < height - 2; y++) {
      for (let x = 2; x < width - 2; x++) {
        if (heightmap[y][x] > 0.52 && fluidMap[y][x] === 'NONE') {
          sourceCandidates.push({ x, y, h: heightmap[y][x] });
        }
      }
    }

    if (sourceCandidates.length > 0) {
      sourceCandidates.sort((a, b) => b.h - a.h);
      const source = this.prng.pick(sourceCandidates.slice(0, 4));

      let cx = source.x;
      let cy = source.y;
      const visited = new Set<string>();

      for (let step = 0; step < 70; step++) {
        riverMap[cy][cx] = true;
        fluidMap[cy][cx] = 'WATER';
        shallowWaterMap[cy][cx] = true;
        fluidDepth[cy][cx] = Math.max(fluidDepth[cy][cx], 0.04);
        visited.add(`${cx},${cy}`);

        if (cx <= 0 || cx >= width - 1 || cy <= 0 || cy >= height - 1) break;

        let lowest: { x: number; y: number; h: number } | null = null;
        const neighbors = [[1, 0], [-1, 0], [0, 1], [0, -1]];

        for (const [dx, dy] of neighbors) {
          const nx = cx + dx;
          const ny = cy + dy;
          if (nx >= 0 && nx < width && ny >= 0 && ny < height) {
            if (!visited.has(`${nx},${ny}`)) {
              const nh = heightmap[ny][nx];
              if (!lowest || nh < lowest.h) {
                lowest = { x: nx, y: ny, h: nh };
              }
            }
          }
        }

        if (lowest) {
          cx = lowest.x;
          cy = lowest.y;
        } else {
          break;
        }
      }
    }

    // 3. Écoulement de Lave Magmatique [SPEC-FLU-001]
    // Si le cataclysme est un volcan ou un rift
    if (cataclysm.type === 'VOLCANO' || cataclysm.type === 'RIFT') {
      const lavaSources: { x: number; y: number }[] = [];

      if (cataclysm.type === 'VOLCANO') {
        lavaSources.push({ x: cataclysm.centerX, y: cataclysm.centerY });
      } else {
        // Faille de rift : 2 sources de lave au fond du gouffre (droite dx + 0.75·dy = 0),
        // de part et d'autre du pont naturel (|dy| < 2, cf. geology.ts) pour ne jamais le couvrir.
        lavaSources.push({ x: cataclysm.centerX - 4, y: cataclysm.centerY + 5 });
        lavaSources.push({ x: cataclysm.centerX + 4, y: cataclysm.centerY - 5 });
      }

      for (const src of lavaSources) {
        let lx = src.x;
        let ly = src.y;
        const visitedLava = new Set<string>();

        for (let step = 0; step < 30; step++) {
          if (lx < 0 || lx >= width || ly < 0 || ly >= height) break;
          // Le pont naturel du rift reste praticable : la coulée s'y fige
          if (cataclysm.type === 'RIFT' && Math.abs(ly - cataclysm.centerY) < 2) break;

          visitedLava.add(`${lx},${ly}`);

          // [SPEC-FLU-001] Réaction de trempe : Lave rencontre Eau -> Croûte de basalte
          if (fluidMap[ly][lx] === 'WATER') {
            lithology[ly][lx] = 'LITHO_VOLCANIC';
            fluidMap[ly][lx] = 'NONE'; // L'eau s'évapore et la lave se fige en roche
            shallowWaterMap[ly][lx] = false;
            break;
          }

          fluidMap[ly][lx] = 'LAVA';
          lavaMap[ly][lx] = true;
          fluidDepth[ly][lx] = 0.08;
          lithology[ly][lx] = 'LITHO_VOLCANIC';

          let lowest: { x: number; y: number; h: number } | null = null;
          const neighbors = [[1, 0], [-1, 0], [0, 1], [0, -1]];

          for (const [dx, dy] of neighbors) {
            const nx = lx + dx;
            const ny = ly + dy;
            if (nx >= 0 && nx < width && ny >= 0 && ny < height) {
              if (!visitedLava.has(`${nx},${ny}`)) {
                const nh = heightmap[ny][nx];
                if (!lowest || nh < lowest.h) {
                  lowest = { x: nx, y: ny, h: nh };
                }
              }
            }
          }

          if (lowest && lowest.h < heightmap[ly][lx]) {
            lx = lowest.x;
            ly = lowest.y;
          } else {
            break;
          }
        }
      }
    }

    return {
      fluidMap,
      fluidDepth,
      shallowWaterMap,
      riverMap,
      lavaMap
    };
  }
}
