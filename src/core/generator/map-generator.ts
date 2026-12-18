/**
 * [SPEC-GEO-002] & [SPEC-BLD-001] Générateur Principal de Carte Déterministe
 * Assemble le pipeline géologique, l'érosion, les biomes, le pathfinding et les objectifs.
 */
import { PRNG } from '../math/prng';
import { SimplexNoise } from '../math/noise';
import { FunctionalTopologyGenerator } from './functional-topology';
import { GeologyGenerator } from './geology';
import { ErosionSimulator } from './erosion';
import { FluidSimulator } from './fluids';
import { BiomeGenerator } from './biomes';
import { PropsGenerator } from './props';
import { NavigationAnalyzer } from '../navigation/clearance';
import { ReachabilityGuard } from '../navigation/reachability';
import { NavSkeletonBuilder } from '../navigation/nav-skeleton';
import { DressingGuard } from '../dressing/guard';
import { DressingSession } from '../dressing/session';
import { DEFAULT_SURFACE_OPTIONS } from '../terrain/surface';
import { 
  GEN_VERSION,
  GeneratedMap, 
  MapGenOptions, 
  MapObjective, 
  MapExit, 
  TileData, 
  MAP_CONFIG, 
  NavRepairs,
  ObjectiveType,
  Point
} from '../types';

export class MapGenerator {
  /**
   * Génère une carte complète de façon 100% déterministe
   */
  public static generate(options: MapGenOptions = {}): GeneratedMap {
    const tStart = performance.now();
    const seed = options.seed !== undefined ? String(options.seed) : 'herocraft-seed-42';
    const chunkX = options.chunkX ?? 0;
    const chunkY = options.chunkY ?? 0;

    const prng = new PRNG(`${seed}:${chunkX},${chunkY}`);
    const noise = new SimplexNoise(prng);

    const width = MAP_CONFIG.WIDTH;
    const height = MAP_CONFIG.HEIGHT;
    const waterLevel = options.waterLevel ?? MAP_CONFIG.WATER_LEVEL;
    const activeBiomes = options.activeBiomes ?? ['PLAINS', 'FOREST', 'HIGHLANDS', 'SWAMP'];
    const thermalPasses = options.thermalErosionPasses ?? 8;
    const hydraulicDrops = options.hydraulicDroplets ?? 3000;
    const treeDensity = options.treeDensity ?? 0.12;

    // 1. [SPEC-TOP-001] Topologie fonctionnelle HeroQuest (Salles & Couloirs)
    const topoGen = new FunctionalTopologyGenerator(prng);
    const topology = topoGen.generateLayout();

    // 2. [SPEC-GEO-002] & [SPEC-GEO-006] Géologie, Lithologie et Cataclysme remarquable
    const geology = new GeologyGenerator(prng, noise);
    const geoResult = geology.generateGeology(
      topology,
      chunkX,
      chunkY,
      options.cataclysm,
      options.roughness ?? 1.0
    );
    let elevation = geoResult.elevation;
    const lithology = geoResult.lithology;
    const cataclysm = geoResult.cataclysm;

    // 3. Érosion thermique
    const erosion = new ErosionSimulator(prng);
    if (thermalPasses > 0) {
      elevation = erosion.simulateThermalErosion(elevation, thermalPasses, MAP_CONFIG.CLIFF_THRESHOLD);
    }

    // 4. Érosion hydraulique
    if (hydraulicDrops > 0) {
      const erosionResult = erosion.simulateHydraulicErosion(elevation, hydraulicDrops);
      elevation = erosionResult.heightmap;
    }

    // 5. [SPEC-FLU-001] Simulation Multi-Fluides (Eau & Lave Magmatique)
    const fluidSim = new FluidSimulator(prng);
    const { fluidMap, fluidDepth, shallowWaterMap, riverMap } = fluidSim.simulateFluids(
      elevation,
      cataclysm,
      lithology,
      waterLevel
    );

    // 6. Biomes & Climat (1 à 4 biomes)
    const waterMask = fluidMap.map(row => row.map(f => f === 'WATER'));
    const biomes = new BiomeGenerator(noise);
    const { dominantBiome, weights, temperatureMap, moistureMap } = biomes.generateBiomes(
      elevation,
      waterMask,
      activeBiomes,
      chunkX,
      chunkY
    );

    // 7. Analyse des pentes & falaises
    const { slopeMap, cliffMap } = NavigationAnalyzer.computeSlopesAndCliffs(elevation, MAP_CONFIG.CLIFF_THRESHOLD);

    // 8. [SPEC-PRP-001] Végétation, Décors et POIs Destructibles
    const propsGen = new PropsGenerator(prng);
    const props = propsGen.generateProps(
      elevation,
      fluidMap,
      shallowWaterMap,
      cliffMap,
      dominantBiome,
      topology.rooms,
      topology.corridorMask,
      treeDensity
    );

    // 9. Franchissabilité & Clearance
    // La lave et l'eau profonde bloquent le passage
    let impassableFluids = fluidMap.map((row, y) => row.map((f, x) => f === 'LAVA' || (f === 'WATER' && !shallowWaterMap[y][x])));
    let walkable = NavigationAnalyzer.computeWalkability(impassableFluids, shallowWaterMap, cliffMap, props);
    let clearance = NavigationAnalyzer.computeClearanceField(walkable);

    // 10. Recherche d'une zone de Spawn pour le héros 2x2
    const spawnRoom = topology.rooms.find(r => r.type === 'SPAWN') ?? topology.rooms[0];
    let heroSpawn = { x: spawnRoom.centerX, y: spawnRoom.centerY };
    let foundSpawn = false;

    for (let r = 0; r <= 3; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          const sx = spawnRoom.centerX + dx;
          const sy = spawnRoom.centerY + dy;
          if (sx >= 1 && sx < width - 2 && sy >= 1 && sy < height - 2) {
            if (clearance[sy][sx] >= 2 && fluidMap[sy][sx] === 'NONE') {
              heroSpawn = { x: sx, y: sy };
              foundSpawn = true;
              break;
            }
          }
        }
        if (foundSpawn) break;
      }
      if (foundSpawn) break;
    }

    // Si aucune empreinte libre n'est trouvée, la passe 11b taille le spawn.

    // 11. Emplacement de l'objectif de mission
    const campRoom = topology.rooms.find(r => r.type === 'CAMP_SITE') ?? topology.rooms[topology.rooms.length - 1];
    let objectiveType: ObjectiveType = 'CAMP';
    if (cataclysm.type === 'CRATER') {
      objectiveType = 'SHELTER';
    } else if (elevation[campRoom.centerY][campRoom.centerX] > 0.58) {
      objectiveType = 'AIRSHIP';
    } else if (elevation[campRoom.centerY][campRoom.centerX] < 0.35) {
      objectiveType = 'PIROGUE';
    }

    const objective: MapObjective = {
      type: objectiveType,
      x: campRoom.centerX - 1,
      y: campRoom.centerY - 1,
      width: 3,
      height: 3,
      label: objectiveType === 'PIROGUE' 
        ? 'Construction Pirogue côtière' 
        : objectiveType === 'AIRSHIP' 
        ? 'Assemblage Aéronef d\'évasion' 
        : 'Établissement du Campement Fortifié'
    };

    props[objective.y + 1][objective.x + 1] = 'CAMP_FIRE_SITE';

    // [SPEC-NAV-004] Taille un passage 2x2 du spawn vers l'un des buts (Dijkstra le moins destructeur)
    // et renvoie les tuiles effectivement modifiées.
    const carveTowards = (goals: Point[]): Point[] => {
      const carvePath = ReachabilityGuard.findCarvePath(
        {
          solidProp: props.map(row => row.map(p => NavigationAnalyzer.isSolidObstacle(p))),
          deepWater: impassableFluids.map((row, y) => row.map((blocked, x) => blocked && fluidMap[y][x] === 'WATER')),
          lava: fluidMap.map(row => row.map(f => f === 'LAVA')),
          cliff: cliffMap
        },
        heroSpawn,
        goals
      );
      const modified: Point[] = [];
      for (const { x, y } of ReachabilityGuard.footprintTiles(carvePath)) {
        let changed = false;
        if (NavigationAnalyzer.isSolidObstacle(props[y][x])) { props[y][x] = null; changed = true; } // Props abattus
        if (fluidMap[y][x] === 'LAVA') {
          fluidMap[y][x] = 'NONE'; // Croûte de basalte
          fluidDepth[y][x] = 0;
          lithology[y][x] = 'LITHO_VOLCANIC';
          changed = true;
        } else if (fluidMap[y][x] === 'WATER' && !shallowWaterMap[y][x]) {
          shallowWaterMap[y][x] = true; // Gué
          fluidDepth[y][x] = Math.min(fluidDepth[y][x], 0.05);
          changed = true;
        }
        if (cliffMap[y][x]) { cliffMap[y][x] = false; changed = true; } // Rampe taillée dans la falaise
        if (changed) modified.push({ x, y });
      }
      impassableFluids = fluidMap.map((row, y) => row.map((f, x) => f === 'LAVA' || (f === 'WATER' && !shallowWaterMap[y][x])));
      walkable = NavigationAnalyzer.computeWalkability(impassableFluids, shallowWaterMap, cliffMap, props);
      clearance = NavigationAnalyzer.computeClearanceField(walkable);
      dist = NavSkeletonBuilder.distances(clearance, heroSpawn);
      return modified;
    };

    // 11b. [SPEC-NAV-004] Garantie d'accessibilité spawn → objectif pour le héros 2x2
    walkable = NavigationAnalyzer.computeWalkability(impassableFluids, shallowWaterMap, cliffMap, props);
    clearance = NavigationAnalyzer.computeClearanceField(walkable);
    const navRepairs: NavRepairs = { objective: [], exits: [], rooms: [], afterDressing: [] };
    // Distances BFS du spawn en ancres 2x2, tenues à jour après chaque passage taillé
    let dist = NavSkeletonBuilder.distances(clearance, heroSpawn);
    const approaches = ReachabilityGuard.objectiveApproaches(objective);
    if (!ReachabilityGuard.isReachable(clearance, heroSpawn, approaches)) {
      navRepairs.objective = carveTowards(approaches);
    }

    // 12. [SPEC-NAV-004] Sorties garanties : une EAST, une WEST.
    // Ancre 2x2 collée au bord (x = largeur-2 à l'est, x = 0 à l'ouest), rangées y ∈ [1, hauteur-3].
    // Règle : la plus petite rangée dont l'ancre est atteignable depuis le spawn ; à défaut,
    // passage taillé vers l'ancre candidate la moins coûteuse (findCarvePath). Aucun tirage PRNG.
    const exits: MapExit[] = [];
    const exitSides = [
      { direction: 'EAST' as const, tileX: width - 1, anchorX: width - 2, sampleX: width - 2 },
      { direction: 'WEST' as const, tileX: 0, anchorX: 0, sampleX: 1 }
    ];
    for (const side of exitSides) {
      const candidates: Point[] = [];
      for (let y = 1; y < height - 2; y++) candidates.push({ x: side.anchorX, y });
      const firstReachable = () => candidates.find(c => dist[c.y * width + c.x] >= 0);
      let anchor = firstReachable();
      if (!anchor) {
        navRepairs.exits.push(...carveTowards(candidates));
        anchor = firstReachable();
        if (!anchor) throw new Error(`[SPEC-NAV-004] Sortie ${side.direction} introuvable pour la graine ${seed}`);
      }
      exits.push({
        direction: side.direction,
        x: side.tileX,
        y: anchor.y,
        elevation: elevation[anchor.y][side.sampleX],
        biome: dominantBiome[anchor.y][side.sampleX],
        anchor
      });
    }

    // 12b. [SPEC-NAV-004] Chaque salle a une ancre atteignable (tuile haut-gauche dans la salle) ;
    // sinon passage taillé, salles traitées par id croissant.
    for (const room of topology.rooms) {
      const goals = room.cells.filter(c => c.x <= width - 2 && c.y <= height - 2);
      if (!goals.some(g => dist[g.y * width + g.x] >= 0)) navRepairs.rooms.push(...carveTowards(goals));
    }

    // 12c. [SPEC-NAV-005] Squelette protégé
    const { reserved } = NavSkeletonBuilder.build(clearance, {
      heroSpawn,
      objective,
      exits,
      rooms: topology.rooms,
      corridors: topology.corridors
    });

    // 13. Assemblage final
    const tiles: TileData[][] = [];
    const chokeSet = new Set(topology.chokePoints.map(p => `${p.x},${p.y}`));

    for (let y = 0; y < height; y++) {
      const row: TileData[] = [];
      for (let x = 0; x < width; x++) {
        const elev = elevation[y][x];
        const step = Math.min(7, Math.floor(elev * 8));
        const isWater = fluidMap[y][x] === 'WATER';

        const isBuildable = (
          walkable[y][x] && 
          !isWater && 
          fluidMap[y][x] === 'NONE' &&
          slopeMap[y][x] <= 0.06 && 
          !NavigationAnalyzer.isSolidObstacle(props[y][x])
        );

        row.push({
          x,
          y,
          elevation: elev,
          stepLevel: step,
          temperature: temperatureMap[y][x],
          moisture: moistureMap[y][x],
          biome: dominantBiome[y][x],
          biomeWeights: weights[y][x],
          lithology: lithology[y][x],
          roomId: topology.roomMask[y][x] !== -1 ? topology.roomMask[y][x] : undefined,
          isChokePoint: chokeSet.has(`${x},${y}`),
          fluid: fluidMap[y][x],
          fluidDepth: fluidDepth[y][x],
          isWater,
          isShallowWater: shallowWaterMap[y][x],
          isRiver: riverMap[y][x],
          slope: slopeMap[y][x],
          isCliff: cliffMap[y][x],
          prop: props[y][x],
          walkable: walkable[y][x],
          clearance: clearance[y][x],
          buildable: isBuildable
        });
      }
      tiles.push(row);
    }

    const map: GeneratedMap = {
      seed,
      chunkX,
      chunkY,
      width,
      height,
      tiles,
      exits,
      heroSpawn,
      objective,
      cataclysm,
      rooms: topology.rooms,
      corridors: topology.corridors,
      navRepairs,
      reserved,
      genVersion: GEN_VERSION,
      placements: [],
      dressingOccupancy: Array.from({ length: height }, () => new Array(width).fill(0)),
      generationDurationMs: 0
    };

    // 14. [SPEC-DRS-002] Habillage : toute pose passe par une session transactionnelle, après le squelette.
    // Aucune pièce n'est posée tant que le générateur d'architecture (jalon H5) n'existe pas.
    const dressing = new DressingSession(map, [], {
      surface: {
        terraceMode: options.terraceMode ?? DEFAULT_SURFACE_OPTIONS.terraceMode,
        terraceSteps: options.terraceSteps ?? DEFAULT_SURFACE_OPTIONS.terraceSteps
      }
    });
    dressing.close();

    // 15. [SPEC-DRS-002] NAV-5 : la garde ne taille plus, elle audite (liste attendue vide).
    navRepairs.afterDressing = DressingGuard.audit(map);

    map.generationDurationMs = performance.now() - tStart;
    return map;
  }
}
