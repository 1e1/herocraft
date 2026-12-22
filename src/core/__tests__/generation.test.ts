import { describe, expect, it } from 'vitest';
import { breathe } from './breathe';
import { MapGenerator } from '../generator/map-generator';
import { AStarPathfinder } from '../navigation/pathfinding';
import { BuildingSystem } from '../construction/building-system';
import { GeneratedMap, MapGenOptions } from '../types';

const SEEDS = Array.from({ length: 200 }, (_, i) => `s${i}`);

/** Le héros 2x2 (coin haut-gauche) peut-il atteindre une case touchant l'empreinte de l'objectif ? */
function heroReachesObjective(map: GeneratedMap): boolean {
  const clearance = map.tiles.map(r => r.map(t => t.clearance));
  const elevation = map.tiles.map(r => r.map(t => t.elevation));
  const shallow = map.tiles.map(r => r.map(t => t.isShallowWater));
  const o = map.objective;
  for (let y = o.y - 2; y <= o.y + o.height; y++) {
    for (let x = o.x - 2; x <= o.x + o.width; x++) {
      if ((clearance[y]?.[x] ?? 0) < 2) continue;
      if (AStarPathfinder.findPath(map.heroSpawn.x, map.heroSpawn.y, x, y, clearance, elevation, shallow, 2).found) {
        return true;
      }
    }
  }
  return false;
}

describe('MapGenerator', () => {
  it('est déterministe pour une même graine', async () => {
    const a = MapGenerator.generate({ architecture: false, seed: 'det' });
    const b = MapGenerator.generate({ architecture: false, seed: 'det' });
    expect(a.tiles).toEqual(b.tiles);
  });

  it('relie toujours le spawn à l’objectif pour un héros 2x2 (200 graines)', async () => {
    const blocked: string[] = [];
    for (const seed of SEEDS) {
      if (!heroReachesObjective(MapGenerator.generate({ architecture: false, seed }))) blocked.push(seed);
      await breathe();
    }
    expect(blocked).toEqual([]);
  });

  it.each(['CRATER', 'VOLCANO', 'RIFT', 'NONE'] as const)(
    'relie toujours le spawn à l’objectif avec le cataclysme %s (200 graines)',
    async cataclysm => {
      const blocked: string[] = [];
      for (const seed of SEEDS) {
        if (!heroReachesObjective(MapGenerator.generate({ architecture: false, seed, cataclysm }))) blocked.push(seed);
        await breathe();
      }
      expect(blocked).toEqual([]);
    }
  );

  it('relie toujours le spawn à l’objectif aux réglages extrêmes des curseurs', async () => {
    const extremes: MapGenOptions[] = [
      { waterLevel: 0.38, roughness: 1.8, treeDensity: 0.25 },
      { waterLevel: 0.12, roughness: 1.8, treeDensity: 0.25, thermalErosionPasses: 0, hydraulicDroplets: 0 },
      { waterLevel: 0.38, roughness: 0.5, treeDensity: 0.25, activeBiomes: ['FOREST'] }
    ];
    const blocked: string[] = [];
    for (const opts of extremes) {
      for (const seed of SEEDS.slice(0, 100)) {
        if (!heroReachesObjective(MapGenerator.generate({ architecture: false, ...opts, seed }))) blocked.push(`${seed} ${JSON.stringify(opts)}`);
        await breathe();
      }
    }
    expect(blocked).toEqual([]);
  });

  it('place le héros sur une empreinte 2x2 praticable', async () => {
    for (const seed of SEEDS) {
      const map = MapGenerator.generate({ architecture: false, seed, waterLevel: 0.38, treeDensity: 0.25 });
      expect(map.tiles[map.heroSpawn.y][map.heroSpawn.x].clearance, seed).toBeGreaterThanOrEqual(2);
      await breathe();
    }
  });

  it('ne met jamais de lave sur le pont naturel du rift', async () => {
    for (const seed of SEEDS.slice(0, 60)) {
      await breathe();
      const map = MapGenerator.generate({ architecture: false, seed, cataclysm: 'RIFT' });
      const cy = map.cataclysm.centerY;
      for (let y = cy - 1; y <= cy + 1; y++) {
        const lava = map.tiles[y].filter(t => t.fluid === 'LAVA').map(t => t.x);
        expect(lava, `seed ${seed}, ligne ${y}`).toEqual([]);
      }
    }
  });
});

describe('BuildingSystem.canBuild', () => {
  it('refuse une palissade sur de la lave', async () => {
    for (const seed of SEEDS.slice(0, 50)) {
      await breathe();
      const map = MapGenerator.generate({ architecture: false, seed, cataclysm: 'VOLCANO' });
      for (const row of map.tiles) {
        for (const t of row) {
          if (t.fluid !== 'LAVA') continue;
          expect(BuildingSystem.canBuild('STRUCTURE_PALISADE', t.x, t.y, map).valid, `seed ${seed} (${t.x},${t.y})`).toBe(false);
        }
      }
    }
  });

  it('refuse un bâtiment sur un bâtiment déjà posé, mais accepte un terrain libre', async () => {
    let placedCount = 0;
    for (const seed of SEEDS.slice(0, 50)) {
      await breathe();
      const map = MapGenerator.generate({ architecture: false, seed });
      let placed = null;
      for (let y = 1; y < map.height - 4 && !placed; y++) {
        for (let x = 1; x < map.width - 4 && !placed; x++) {
          placed = BuildingSystem.placeBuilding('STRUCTURE_CAMP', x, y, map);
        }
      }
      if (!placed) continue;
      placedCount++;
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          expect(BuildingSystem.canBuild('STRUCTURE_CAMP', placed.x + dx, placed.y + dy, map).valid).toBe(false);
        }
      }
    }
    // Garde-fou : la validation ne doit pas tout refuser.
    expect(placedCount).toBeGreaterThan(40);
  });
});
