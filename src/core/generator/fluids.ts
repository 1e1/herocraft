/**
 * [SPEC-FLU-001] Simulateur Multi-Fluides : Écoulement d'Eau & Lave Magmatique
 * Modélise la physique d'écoulement gravitaire et les réactions de trempe (lave + eau = basalte).
 */
import { PRNG } from '../math/prng';
import { CataclysmFeature, FluidType, LithologyType, MAP_CONFIG } from '../types';
import type { HydrologyResult } from './water';

export interface MultiFluidResult {
  fluidMap: FluidType[][];
  fluidDepth: number[][];
  shallowWaterMap: boolean[][];
  riverMap: boolean[][];
  lavaMap: boolean[][];
}

export class FluidSimulator {
  /** Le PRNG n'est plus consommé (la rivière a quitté ce module pour `water.ts`) ; signature conservée. */
  constructor(_prng: PRNG) {}

  /**
   * Superpose la lave à l'eau de l'hydrologie ([SPEC-WAT-001], `water.ts`), source de vérité de l'eau.
   * Les cartes d'eau reçues sont copiées, jamais modifiées.
   */
  public simulateFluids(
    heightmap: number[][],
    cataclysm: CataclysmFeature,
    lithology: LithologyType[][],
    hydrology: Pick<HydrologyResult, 'waterMap' | 'shallowWaterMap' | 'riverMap' | 'waterDepth'>
  ): MultiFluidResult {
    const width = heightmap[0].length;
    const height = heightmap.length;

    const fluidMap: FluidType[][] = hydrology.waterMap.map(row => row.map(w => (w ? 'WATER' : 'NONE') as FluidType));
    const fluidDepth: number[][] = hydrology.waterDepth.map(row => row.slice());
    const shallowWaterMap: boolean[][] = hydrology.shallowWaterMap.map(row => row.slice());
    const riverMap: boolean[][] = hydrology.riverMap.map(row => row.slice());
    const lavaMap: boolean[][] = Array.from({ length: height }, () => new Array(width).fill(false));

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

          // [SPEC-FLU-001] Réaction de trempe : au contact de l'eau, la coulée s'arrête et une croûte de basalte
          // franchissable se forme sous l'eau (lit volcanique, gué) ; l'eau reste, si bien que lacs et rivières
          // gardent leur tracé.
          if (fluidMap[ly][lx] === 'WATER') {
            lithology[ly][lx] = 'LITHO_VOLCANIC';
            shallowWaterMap[ly][lx] = true;
            fluidDepth[ly][lx] = Math.min(fluidDepth[ly][lx], MAP_CONFIG.SHALLOW_WATER_MAX_DEPTH);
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
