/**
 * Jalon H3 — Moteur de pose transactionnel. Témoins des critères C1 à C8 ([SPEC-DRS-002]).
 *
 * - Règles locales et filet : sur une carte synthétique construite ici (plate, un lac, une tuile de lave,
 *   une falaise, une barrière percée d'un goulot, un réduit fermé par une ouverture de 2 tuiles).
 * - Invariants globaux : « habilleur aléatoire » (80 tentatives) sur s0…s199 et s0…s49 par cataclysme forcé.
 */
import { describe, expect, it, vi } from 'vitest';
import { breathe } from './breathe';
import { MapGenerator } from '../generator/map-generator';
import { BuildingSystem, OBJECTIVE_STRUCTURE } from '../construction/building-system';
import { NavigationAnalyzer } from '../navigation/clearance';
import { NavSkeletonBuilder, RESERVED } from '../navigation/nav-skeleton';
import { ReachabilityGuard } from '../navigation/reachability';
import {
  DEFAULT_SHADOW_DIRECTION,
  DressingGuard,
  DressingSession,
  OCCUPANCY,
  PlaceResult,
  REFUSAL_REASONS,
  blockedCells,
  footprintCells,
  haloCells,
  passageCells,
  rotatedMask,
  rotatedSize,
  shadowTiles
} from '../dressing';
import type { PieceDef, Placement, Rot } from '../dressing/types';
import { GeneratedMap, MAP_CONFIG, MapGenOptions, Point, PropType, TileData } from '../types';
import {
  ANYWHERE,
  BLOCK,
  BUILDING,
  DRESSER_ATTEMPTS,
  HIGH,
  LOW,
  PORTAL3,
  PORTAL5,
  RUG,
  SHORE,
  TEST_CATALOGUE,
  WALL,
  dresserDraws
} from './dressing-fixtures';

vi.setConfig({ testTimeout: 120_000 });

const W = MAP_CONFIG.WIDTH;
const H = MAP_CONFIG.HEIGHT;
const DEFS = new Map(TEST_CATALOGUE.map(d => [d.id, d]));
const at = (def: PieceDef, x: number, y: number, rot: Rot = 0): Placement => ({ pieceId: def.id, x, y, rot, variant: 0 });
const refused = (reason: string) => ({ ok: false, reason });
const OK = { ok: true };

// ---------------------------------------------------------------------------------------------
// Carte synthétique
// ---------------------------------------------------------------------------------------------

const LAKE = { x0: 20, x1: 25, y0: 2, y1: 6 };
const LAVA_TILE = { x: 30, y: 4 };
const CLIFF_TILE = { x: 32, y: 4 };
const RELIEF_TILE = { x: 10, y: 24 };
/** Barrière de falaise en x = 35, percée sur les rangées 14 et 15 (le goulot). */
const BARRIER_X = 35;
/** Réduit : anneau de falaise x 43..48, y 21..26, ouvert en (44,21) et (45,21). */
const NOOK = { x0: 43, x1: 48, y0: 21, y1: 26 };

function syntheticMap(): GeneratedMap {
  const tiles: TileData[][] = [];
  for (let y = 0; y < H; y++) {
    const row: TileData[] = [];
    for (let x = 0; x < W; x++) {
      row.push({
        x, y, elevation: 0.5, stepLevel: 4, temperature: 0.5, moisture: 0.5, biome: 'PLAINS',
        biomeWeights: { PLAINS: 1, FOREST: 0, HIGHLANDS: 0, SWAMP: 0 }, lithology: 'LITHO_GRANITE',
        fluid: 'NONE', fluidDepth: 0, isWater: false, isShallowWater: false, isRiver: false,
        waterSurface: 0, waterBodyId: -1, flowX: 0, flowY: 0, riverOrder: -1, slope: 0,
        isCliff: false, prop: null, walkable: true, clearance: 0, buildable: true
      });
    }
    tiles.push(row);
  }
  const block = (t: TileData) => { t.walkable = false; t.buildable = false; };
  for (let y = LAKE.y0; y <= LAKE.y1; y++) {
    for (let x = LAKE.x0; x <= LAKE.x1; x++) Object.assign(tiles[y][x], { isWater: true, fluid: 'WATER', fluidDepth: 0.3 }), block(tiles[y][x]);
  }
  Object.assign(tiles[LAVA_TILE.y][LAVA_TILE.x], { fluid: 'LAVA', fluidDepth: 0.2 }); block(tiles[LAVA_TILE.y][LAVA_TILE.x]);
  tiles[CLIFF_TILE.y][CLIFF_TILE.x].isCliff = true; block(tiles[CLIFF_TILE.y][CLIFF_TILE.x]);
  tiles[RELIEF_TILE.y][RELIEF_TILE.x].elevation = 0.7;
  for (let y = 0; y < H; y++) if (y !== 14 && y !== 15) { tiles[y][BARRIER_X].isCliff = true; block(tiles[y][BARRIER_X]); }
  for (let y = NOOK.y0; y <= NOOK.y1; y++) {
    for (let x = NOOK.x0; x <= NOOK.x1; x++) {
      const ring = x === NOOK.x0 || x === NOOK.x1 || y === NOOK.y0 || y === NOOK.y1;
      const opening = y === NOOK.y0 && (x === 44 || x === 45);
      if (ring && !opening) { tiles[y][x].isCliff = true; block(tiles[y][x]); }
    }
  }
  const clearance = NavigationAnalyzer.computeClearanceField(tiles.map(r => r.map(t => t.walkable)));
  for (const t of tiles.flat()) t.clearance = clearance[t.y][t.x];

  const reserved = Array.from({ length: H }, () => new Array(W).fill(0));
  for (let y = 0; y < H; y++) for (const x of [0, 1, 2, W - 3, W - 2, W - 1]) reserved[y][x] |= RESERVED.BORDER;
  for (const y of [14, 15]) for (let x = 0; x < W; x++) reserved[y][x] |= RESERVED.PATH;
  const heroSpawn = { x: 5, y: 14 };
  for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) reserved[heroSpawn.y + dy][heroSpawn.x + dx] |= RESERVED.SPAWN;
  const objective = { type: 'CAMP' as const, x: 40, y: 8, width: 3, height: 3, label: 'test' };
  for (let y = objective.y - 1; y <= objective.y + objective.height; y++) {
    for (let x = objective.x - 1; x <= objective.x + objective.width; x++) reserved[y][x] |= RESERVED.OBJECTIVE;
  }

  return {
    seed: 'synthetic', chunkX: 0, chunkY: 0, width: W, height: H, tiles, hydrology: { bodies: [], rivers: [] },
    exits: [
      { direction: 'EAST', x: W - 1, y: 14, elevation: 0.5, biome: 'PLAINS', anchor: { x: W - 2, y: 14 } },
      { direction: 'WEST', x: 0, y: 14, elevation: 0.5, biome: 'PLAINS', anchor: { x: 0, y: 14 } }
    ],
    heroSpawn, objective,
    cataclysm: { type: 'NONE', centerX: 0, centerY: 0, radius: 0, intensity: 0 },
    rooms: [], corridors: [],
    navRepairs: { objective: [], exits: [], rooms: [], afterDressing: [] },
    reserved,
    dressingOccupancy: Array.from({ length: H }, () => new Array(W).fill(0)),
    genVersion: 2, placements: [], generationDurationMs: 0
  };
}

/**
 * Variante « porte » : la barrière est percée sur 5 rangées (12 à 16) ; un portail 5×1 vertical
 * posé dans la brèche en est le seul passage (ses poteaux ferment les rangées 12 et 16).
 */
function gateMap(): GeneratedMap {
  const m = syntheticMap();
  for (const y of [12, 13, 16]) Object.assign(m.tiles[y][BARRIER_X], { isCliff: false, walkable: true, buildable: true });
  const cl = NavigationAnalyzer.computeClearanceField(m.tiles.map(r => r.map(t => t.walkable)));
  for (const t of m.tiles.flat()) t.clearance = cl[t.y][t.x];
  return m;
}

/** Même carte, sans aucune réservation : seul le filet (revalidation) protège encore les buts. */
function withoutReserved(m: GeneratedMap): GeneratedMap {
  return { ...m, reserved: m.reserved.map(r => r.map(() => 0)) };
}

const session = (m: GeneratedMap, opts?: ConstructorParameters<typeof DressingSession>[2]) => new DressingSession(m, TEST_CATALOGUE, opts);

// ---------------------------------------------------------------------------------------------
// Oracle indépendant des invariants (n'utilise pas le moteur, seulement la géométrie des pièces)
// ---------------------------------------------------------------------------------------------

interface NavState { dist: Int32Array; objective: number; exits: number[]; rooms: boolean[] }

function navState(m: GeneratedMap): NavState {
  const clearance = m.tiles.map(r => r.map(t => t.clearance));
  const dist = NavSkeletonBuilder.distances(clearance, m.heroSpawn);
  const costOf = (goals: Point[]) => goals.reduce((best, g) => {
    const d = dist[g.y * W + g.x];
    return d >= 0 && (best < 0 || d < best) ? d : best;
  }, -1);
  return {
    dist,
    objective: costOf(ReachabilityGuard.objectiveApproaches(m.objective, 2, m.width, m.height)),
    exits: m.exits.map(e => dist[e.anchor.y * W + e.anchor.x]),
    rooms: m.rooms.map(r => r.cells.some(c => c.x <= W - 2 && c.y <= H - 2 && dist[c.y * W + c.x] >= 0))
  };
}

const tileKey = (p: Point) => p.y * W + p.x;

/** Invariants de C4 rompus par la carte habillée, comparée à la carte nue. */
function brokenInvariants(bare: GeneratedMap, dressed: GeneratedMap, opts: { audit?: boolean } = {}): string[] {
  const broken = new Set<string>();
  const a = navState(bare);
  const b = navState(dressed);
  if (b.objective < 0) broken.add('NAV-1');
  if (b.exits.some(d => d < 0)) broken.add('NAV-2');
  if (b.rooms.some((r, i) => a.rooms[i] && !r)) broken.add('NAV-3');
  if (b.objective !== a.objective || b.exits.some((d, i) => d !== a.exits[i])) broken.add('NAV-6');

  const covered = new Set<number>();
  const feet = new Map<number, number>();
  dressed.placements.forEach((p, i) => {
    const def = DEFS.get(p.pieceId)!;
    for (const c of footprintCells(def, p)) {
      covered.add(tileKey(c));
      if (feet.has(tileKey(c))) broken.add('OBJ-1');
      feet.set(tileKey(c), i);
    }
    for (const c of haloCells(def, p, W, H)) covered.add(tileKey(c));
  });
  dressed.placements.forEach((p, i) => {
    for (const c of haloCells(DEFS.get(p.pieceId)!, p, W, H)) {
      const owner = feet.get(tileKey(c));
      if (owner !== undefined && owner !== i) broken.add('OBJ-1');
    }
  });
  for (let k = 0; k < W * H; k++) {
    if (a.dist[k] < 0 || b.dist[k] >= 0) continue;
    const x = k % W;
    const y = (k - x) / W;
    const excused = [[0, 0], [1, 0], [0, 1], [1, 1]].some(([dx, dy]) => covered.has((y + dy) * W + x + dx));
    if (!excused) { broken.add('NAV-7'); break; }
  }

  const structure = OBJECTIVE_STRUCTURE[bare.objective.type];
  if (BuildingSystem.canBuild(structure, bare.objective.x, bare.objective.y, bare).valid &&
      !BuildingSystem.canBuild(structure, dressed.objective.x, dressed.objective.y, dressed).valid) broken.add('NAV-8');

  for (const p of dressed.placements) {
    for (const c of blockedCells(DEFS.get(p.pieceId)!, p)) {
      if (dressed.tiles[c.y][c.x].walkable) broken.add('COH-walkable');
    }
  }
  const recomputed = NavigationAnalyzer.computeClearanceField(dressed.tiles.map(r => r.map(t => t.walkable)));
  if (dressed.tiles.some(r => r.some(t => t.clearance !== recomputed[t.y][t.x]))) broken.add('COH-clearance');
  if (opts.audit !== false && DressingGuard.audit(dressed).length > 0) broken.add('NAV-5');
  return [...broken].sort();
}

/** Pose directe, sans aucune règle ni revalidation (mutation « sans filet »). */
function directPose(m: GeneratedMap, p: Placement): void {
  const def = DEFS.get(p.pieceId)!;
  // Une empreinte hors carte ne peut pas exister : seul ce cas est écarté.
  if (footprintCells(def, p).some(c => c.x < 0 || c.y < 0 || c.x >= W || c.y >= H)) return;
  for (const c of blockedCells(def, p)) m.tiles[c.y][c.x].walkable = false;
  const cl = NavigationAnalyzer.computeClearanceField(m.tiles.map(r => r.map(t => t.walkable)));
  for (const t of m.tiles.flat()) t.clearance = cl[t.y][t.x];
  m.placements.push(p);
}

// ---------------------------------------------------------------------------------------------
// Jeux de cartes partagés
// ---------------------------------------------------------------------------------------------

const SEEDS = Array.from({ length: 200 }, (_, i) => `s${i}`);
const CATACLYSMS = ['CRATER', 'VOLCANO', 'RIFT', 'NONE'] as const;
const CASES: { label: string; opts: MapGenOptions }[] = [
  ...SEEDS.map(seed => ({ label: seed, opts: { seed } })),
  ...CATACLYSMS.flatMap(cataclysm => SEEDS.slice(0, 50).map(seed => ({ label: `${seed} ${cataclysm}`, opts: { seed, cataclysm } })))
];

interface Run { label: string; bare: GeneratedMap; dressed: GeneratedMap; draws: Placement[]; results: PlaceResult[] }
let runsCache: Run[] | null = null;
async function runs(): Promise<Run[]> {
  if (runsCache) return runsCache;
  const out: Run[] = [];
  for (const { label, opts } of CASES) {
    const bare = MapGenerator.generate({ ...opts, architecture: false });
    const dressed = structuredClone(bare);
    const draws = dresserDraws(label);
    const s = session(dressed);
    const results = draws.map(d => s.tryPlace(d));
    out.push({ label, bare, dressed, draws, results });
    await breathe();
  }
  return (runsCache = out);
}

// ---------------------------------------------------------------------------------------------
// C1 — API
// ---------------------------------------------------------------------------------------------

describe('C1 — géométrie des pièces', () => {
  const L: PieceDef = { ...BLOCK, id: 'test.L', footprint: { w: 3, h: 2 }, pathMask: [1, 2, 0, 0, 0, 1], noBuildHalo: 1 };

  it('tourne empreinte et masque par quarts de tour horaires', async () => {
    expect(rotatedSize(L, 0)).toEqual({ w: 3, h: 2 });
    expect(rotatedSize(L, 1)).toEqual({ w: 2, h: 3 });
    expect(rotatedSize(L, 2)).toEqual({ w: 3, h: 2 });
    expect(rotatedSize(L, 3)).toEqual({ w: 2, h: 3 });
    expect(rotatedMask(L, 0)).toEqual([1, 2, 0, 0, 0, 1]);
    expect(rotatedMask(L, 1)).toEqual([0, 1, 0, 2, 1, 0]);
    expect(rotatedMask(L, 2)).toEqual([1, 0, 0, 0, 2, 1]);
    expect(rotatedMask(L, 3)).toEqual([0, 1, 2, 0, 1, 0]);
  });

  it('donne cellules bloquées, passages et liseré d’une pose', async () => {
    const p = { pieceId: L.id, x: 10, y: 5, rot: 1 as Rot, variant: 0 };
    expect(footprintCells(L, p).map(c => [c.x, c.y, c.cell])).toEqual([[10, 5, 0], [11, 5, 1], [10, 6, 0], [11, 6, 2], [10, 7, 1], [11, 7, 0]]);
    expect(blockedCells(L, p)).toEqual([{ x: 11, y: 5 }, { x: 10, y: 7 }]);
    expect(passageCells(L, p)).toEqual([{ x: 11, y: 6 }]);
    expect(haloCells(L, p, W, H)).toHaveLength(4 * 5 - 6);
    // Liseré rogné au bord de la carte.
    expect(haloCells(BUILDING, at(BUILDING, 0, 0), W, H)).toHaveLength(4 * 4 - 9);
  });
});

describe('C1 — session de pose', () => {
  it('énumère les raisons de refus', async () => {
    expect([...REFUSAL_REASONS].sort()).toEqual(
      ['detour', 'objective', 'occlusion', 'out_of_bounds', 'overlap', 'passage', 'pocket', 'relief', 'reserved', 'support', 'unknown_piece', 'unreachable'].sort()
    );
    expect(session(syntheticMap()).tryPlace({ pieceId: 'nope', x: 10, y: 10, rot: 0, variant: 0 })).toEqual(refused('unknown_piece'));
  });

  it('mute walkable, clearance, buildable, occupation et placements de façon cohérente', async () => {
    const m = syntheticMap();
    const s = session(m);
    expect(s.tryPlace(at(BUILDING, 12, 18))).toEqual(OK);
    for (let y = 18; y <= 20; y++) for (let x = 12; x <= 14; x++) {
      expect(m.tiles[y][x].walkable).toBe(false);
      expect(m.tiles[y][x].buildable).toBe(false);
      expect(m.dressingOccupancy[y][x] & OCCUPANCY.FOOTPRINT).toBeTruthy();
    }
    expect(m.tiles[17][11].walkable).toBe(true);
    expect(m.tiles[17][11].buildable).toBe(false);
    expect(m.dressingOccupancy[17][11]).toBe(OCCUPANCY.HALO);
    const recomputed = NavigationAnalyzer.computeClearanceField(m.tiles.map(r => r.map(t => t.walkable)));
    expect(m.tiles.map(r => r.map(t => t.clearance))).toEqual(recomputed);
    expect(m.placements).toEqual([at(BUILDING, 12, 18)]);
    expect(s.placements).toEqual(m.placements);
  });

  it('rollback rend une carte strictement identique (graines réelles et carte synthétique)', async () => {
    for (const m of [syntheticMap(), ...['s0', 's1', 's2', 's3', 's4'].map(seed => MapGenerator.generate({ seed, architecture: false }))]) {
      const before = structuredClone(m);
      const s = session(m);
      s.begin();
      let accepted = 0;
      for (const d of dresserDraws(`rollback:${m.seed}`)) if (s.tryPlace(d).ok) accepted++;
      expect(accepted, m.seed).toBeGreaterThan(0);
      s.rollback();
      expect(m.tiles, m.seed).toEqual(before.tiles);
      expect(m.dressingOccupancy, m.seed).toEqual(before.dressingOccupancy);
      expect(m.placements, m.seed).toEqual([]);
      await breathe();
    }
  });

  it('un refus laisse la carte intacte', async () => {
    const m = MapGenerator.generate({ seed: 's7', architecture: false });
    const s = session(m);
    let refusals = 0;
    for (const d of dresserDraws('refusal:s7')) {
      const before = structuredClone({ tiles: m.tiles, occ: m.dressingOccupancy, placements: m.placements });
      if (!s.tryPlace(d).ok) {
        refusals++;
        expect({ tiles: m.tiles, occ: m.dressingOccupancy, placements: m.placements }).toEqual(before);
      }
      await breathe();
    }
    expect(refusals).toBeGreaterThan(0);
  });

  it('gère des groupes imbriqués : commit garde, rollback n’annule que le groupe courant', async () => {
    const m = syntheticMap();
    const s = session(m);
    s.begin();
    expect(s.tryPlace(at(BLOCK, 10, 20))).toEqual(OK);
    s.begin();
    expect(s.tryPlace(at(BLOCK, 12, 20))).toEqual(OK);
    s.rollback();
    expect(m.tiles[20][12].walkable).toBe(true);
    s.commit();
    expect(m.placements).toEqual([at(BLOCK, 10, 20)]);
    expect(() => s.commit()).toThrow();
    expect(() => s.rollback()).toThrow();
  });
});

// ---------------------------------------------------------------------------------------------
// C2 — règles de refus locales (témoins positif et négatif)
// ---------------------------------------------------------------------------------------------

describe('C2 — règles de refus', () => {
  it('hors carte', async () => {
    expect(session(syntheticMap()).tryPlace(at(BLOCK, -1, 10))).toEqual(refused('out_of_bounds'));
    expect(session(syntheticMap()).tryPlace(at(BUILDING, W - 2, 20))).toEqual(refused('out_of_bounds'));
    expect(session(syntheticMap()).tryPlace(at(WALL, 10, H - 1, 1))).toEqual(refused('out_of_bounds'));
    expect(session(syntheticMap()).tryPlace(at(WALL, 10, H - 2, 1))).toEqual(OK);
  });

  it('chevauchement d’une pose ou de son liseré, dans les deux sens', async () => {
    const s = session(syntheticMap());
    expect(s.tryPlace(at(BLOCK, 10, 20))).toEqual(OK);
    expect(s.tryPlace(at(BLOCK, 10, 20))).toEqual(refused('overlap'));
    expect(s.tryPlace(at(BUILDING, 12, 18))).toEqual(OK);
    expect(s.tryPlace(at(BLOCK, 15, 19))).toEqual(refused('overlap')); // dans le liseré
    expect(s.tryPlace(at(BLOCK, 16, 19))).toEqual(OK);
    expect(s.tryPlace(at(BLOCK, 30, 25))).toEqual(OK);
    expect(s.tryPlace(at(BUILDING, 31, 24))).toEqual(refused('overlap')); // son liseré couvrirait le bloc
    expect(s.tryPlace(at(BUILDING, 32, 24))).toEqual(OK);
  });

  it('objectif et son liseré : ni empreinte ni liseré de pièce', async () => {
    const s = session(syntheticMap());
    expect(s.tryPlace(at(RUG, 40, 8))).toEqual(refused('objective'));
    expect(s.tryPlace(at(RUG, 39, 7))).toEqual(refused('objective'));
    expect(s.tryPlace(at(BUILDING, 44, 11))).toEqual(refused('objective'));
    expect(s.tryPlace(at(BUILDING, 45, 11))).toEqual(OK);
  });

  it('cellule bloquée interdite sur une tuile réservée ; cellules libre et passage y sont permises', async () => {
    expect(session(syntheticMap()).tryPlace(at(WALL, 15, 14))).toEqual(refused('reserved'));
    expect(session(syntheticMap()).tryPlace(at(BLOCK, 1, 5))).toEqual(refused('reserved'));
    expect(session(syntheticMap()).tryPlace(at(RUG, 15, 14))).toEqual(OK);
    expect(session(syntheticMap()).tryPlace(at(PORTAL5, 15, 12, 1))).toEqual(OK); // passages en (15,13..15)
  });

  it('support : sec, rive, eau ; lave et falaise toujours refusées', async () => {
    expect(session(syntheticMap()).tryPlace(at(BLOCK, 22, 4))).toEqual(refused('support'));
    expect(session(syntheticMap()).tryPlace(at(SHORE, 10, 10))).toEqual(refused('support'));
    expect(session(syntheticMap()).tryPlace(at(SHORE, 20, 7))).toEqual(OK);
    expect(session(syntheticMap()).tryPlace(at(ANYWHERE, 22, 4))).toEqual(OK);
    expect(session(syntheticMap()).tryPlace(at(ANYWHERE, LAVA_TILE.x, LAVA_TILE.y))).toEqual(refused('support'));
    expect(session(syntheticMap()).tryPlace(at(ANYWHERE, CLIFF_TILE.x, CLIFF_TILE.y))).toEqual(refused('support'));
  });

  it('dénivelé sous l’empreinte, en unités monde', async () => {
    // Terrasses (explicites depuis que le défaut est l'organique) : 0,5 → 1,9 et 0,7 → 2,375, soit 0,475 > 0,2.
    const terraces = { surface: { terraceMode: true, terraceSteps: 8 } };
    expect(session(syntheticMap(), terraces).tryPlace(at(WALL, 10, 24))).toEqual(refused('relief'));
    expect(session(syntheticMap(), terraces).tryPlace(at(WALL, 9, 24))).toEqual(refused('relief'));
    expect(session(syntheticMap(), terraces).tryPlace(at(WALL, 12, 24))).toEqual(OK);
    // Organique : 0,2 × 3,8 = 0,76.
    expect(session(syntheticMap(), { surface: { terraceMode: false, terraceSteps: 8 } }).tryPlace(at(WALL, 10, 24))).toEqual(refused('relief'));
    // Même mur avec une tolérance de 0,5 : passe sur la marche.
    const loose: PieceDef = { ...WALL, id: 'test.wall.loose', maxRelief: 0.5 };
    expect(new DressingSession(syntheticMap(), [loose], terraces).tryPlace(at(loose, 10, 24))).toEqual(OK);
  });

  it('passage obligé : la porte doit laisser passer le héros 2×2', async () => {
    expect(session(syntheticMap()).tryPlace(at(PORTAL3, 8, 20))).toEqual(refused('passage'));
    expect(session(syntheticMap()).tryPlace(at(PORTAL5, 8, 20))).toEqual(OK);
    expect(session(syntheticMap()).tryPlace(at(PORTAL5, 8, 20, 1))).toEqual(OK);
    // Contre le lac (rangée 2 en eau) : pas de parvis au sud.
    expect(session(syntheticMap()).tryPlace(at(PORTAL5, 20, 1))).toEqual(refused('passage'));
  });

  it('occultation : rien de plus haut que le plafond devant du sol marchable', async () => {
    expect(session(syntheticMap(), { occlusion: { protect: 'walkable' } }).tryPlace(at(HIGH, 10, 8))).toEqual(refused('occlusion'));
    expect(session(syntheticMap()).tryPlace(at(LOW, 10, 8))).toEqual(OK);
    expect(session(syntheticMap()).tryPlace(at(HIGH, 10, 0))).toEqual(OK); // ombre hors carte
    expect(session(syntheticMap(), { occlusion: { enabled: false } }).tryPlace(at(HIGH, 10, 8))).toEqual(OK);
    expect(session(syntheticMap(), { occlusion: { maxHeightInFrontOfWalkable: 3 } }).tryPlace(at(HIGH, 10, 8))).toEqual(OK);
  });

  it('ombre de caméra : vers le nord (dérive ouest), longueur 1,5 × hauteur', async () => {
    expect(DEFAULT_SHADOW_DIRECTION.dy).toBeLessThan(0);
    expect(Math.abs(DEFAULT_SHADOW_DIRECTION.dx)).toBeLessThan(Math.abs(DEFAULT_SHADOW_DIRECTION.dy));
    const keys = (pts: Point[]) => new Set(pts.map(p => `${p.x},${p.y}`));
    const shadow = keys(shadowTiles([{ x: 10, y: 10 }], 2, W, H));
    expect(shadow.has('10,9')).toBe(true);
    expect(shadow.has('10,11')).toBe(false);
    expect(shadow.has('10,10')).toBe(false);
    expect([...shadow].every(k => Number(k.split(',')[1]) >= 10 - 3)).toBe(true);
    expect(keys(shadowTiles([{ x: 10, y: 10 }], 4, W, H)).size).toBeGreaterThan(shadow.size);
  });
});

// ---------------------------------------------------------------------------------------------
// C3 — revalidation après application (le filet)
// ---------------------------------------------------------------------------------------------

describe('C3 — revalidation', () => {
  it('(a) refuse une pose qui coupe un but, même hors squelette réservé', async () => {
    // Mur vertical dans le goulot de la barrière : l'objectif et la sortie est deviennent inatteignables.
    expect(session(syntheticMap()).tryPlace(at(WALL, BARRIER_X, 14, 1))).toEqual(refused('reserved'));
    expect(session(withoutReserved(syntheticMap())).tryPlace(at(WALL, BARRIER_X, 14, 1))).toEqual(refused('unreachable'));
  });

  it('(b) refuse une poche, mais pas la perte des ancres sous l’empreinte', async () => {
    expect(session(syntheticMap()).tryPlace(at(WALL, 44, 21))).toEqual(refused('pocket'));
    expect(session(syntheticMap()).tryPlace(at(BLOCK, 46, 23))).toEqual(OK);
  });

  it('(c) refuse un détour sur spawn→objectif ou spawn→sortie', async () => {
    expect(session(withoutReserved(syntheticMap())).tryPlace(at(BLOCK, 15, 14))).toEqual(refused('detour'));
    expect(session(withoutReserved(syntheticMap())).tryPlace(at(BLOCK, 15, 20))).toEqual(OK);
  });
});

// ---------------------------------------------------------------------------------------------
// C4 — habilleur aléatoire
// ---------------------------------------------------------------------------------------------

describe('C4 — habilleur aléatoire (s0…s199 + s0…s49 × 4 cataclysmes)', () => {
  it(`pose réellement : au moins 15 poses acceptées pour 80 tentatives en moyenne (${DRESSER_ATTEMPTS} tentatives, seuil au prorata)`, async () => {
    const accepted = (await runs()).map(r => r.results.filter(x => x.ok).length);
    const mean = accepted.reduce((s, v) => s + v, 0) / accepted.length;
    expect((await runs())[0].draws).toHaveLength(DRESSER_ATTEMPTS);
    // Seuil d'origine 15 / 80 (54×30) ; les tentatives suivent la surface du plateau, le seuil aussi.
    expect(mean).toBeGreaterThanOrEqual((15 * DRESSER_ATTEMPTS) / 80);
  });

  it('ne casse aucun invariant : NAV-1…4, NAV-5 (garde), NAV-6, NAV-7, NAV-8, OBJ-1, cohérence carte ↔ poses', async () => {
    const bad: string[] = [];
    for (const r of await runs()) {
      await breathe();
      const broken = brokenInvariants(r.bare, r.dressed);
      if (broken.length) bad.push(`${r.label}: ${broken.join(', ')}`);
      expect(r.dressed.placements, r.label).toEqual(r.draws.filter((_, i) => r.results[i].ok));
      for (const p of r.dressed.placements) {
        for (const c of blockedCells(DEFS.get(p.pieceId)!, p)) if (r.bare.reserved[c.y][c.x] !== 0) bad.push(`${r.label}: bloqué sur réservé`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('NAV-5 : la garde ne taille rien après l’habillage (navRepairs.afterDressing vide)', async () => {
    for (const r of await runs()) {
      await breathe();
      expect(r.bare.navRepairs.afterDressing, r.label).toEqual([]);
      expect(DressingGuard.audit(r.dressed), r.label).toEqual([]);
    }
  });
});

// ---------------------------------------------------------------------------------------------
// C5 — mutations
// ---------------------------------------------------------------------------------------------

describe('C5 — tests de mutation', () => {
  it('sans filet : les mêmes tirages posés directement cassent un invariant sur une part substantielle des cartes', async () => {
    let brokenNav = 0;
    let brokenAny = 0;
    let auditBites = 0;
    for (const r of await runs()) {
      await breathe();
      const m = structuredClone(r.bare);
      for (const d of r.draws) directPose(m, d);
      const broken = brokenInvariants(r.bare, m, { audit: false });
      if (broken.length) brokenAny++;
      if (broken.some(b => b.startsWith('NAV'))) brokenNav++;
      if (DressingGuard.audit(m).length > 0) auditBites++;
    }
    const n = (await runs()).length;
    // Mesuré par la sonde dressing-stress (s0…s199) : 100 % des cartes cassent NAV-1/2, 6 ou 7
    // (84 % ont un objectif ou une sortie coupés), audit de la garde non vide sur 86 %. Seuils avec marge.
    expect(brokenAny / n).toBeGreaterThanOrEqual(0.95);
    expect(brokenNav / n).toBeGreaterThanOrEqual(0.95);
    expect(auditBites / n).toBeGreaterThanOrEqual(0.75);
  });

  it('fermer le portail qui est le seul passage coupe objectif et sortie est (NAV-1, NAV-2)', async () => {
    const m = gateMap();
    const bare = structuredClone(m);
    const gate = at(PORTAL5, BARRIER_X, 12, 1);
    expect(session(m).tryPlace(gate)).toEqual(OK);
    expect(brokenInvariants(bare, m)).toEqual([]);
    for (const c of passageCells(PORTAL5, gate)) m.tiles[c.y][c.x].walkable = false;
    const cl = NavigationAnalyzer.computeClearanceField(m.tiles.map(r => r.map(t => t.walkable)));
    for (const t of m.tiles.flat()) t.clearance = cl[t.y][t.x];
    const broken = brokenInvariants(bare, m);
    expect(broken).toContain('NAV-1');
    expect(broken).toContain('NAV-2');
    expect(broken).toContain('NAV-5');
  });

  it('fermer le passage d’un portail en plein squelette impose un détour (NAV-6)', async () => {
    const m = syntheticMap();
    const bare = structuredClone(m);
    expect(session(m).tryPlace(at(PORTAL5, 15, 12, 1))).toEqual(OK);
    expect(brokenInvariants(bare, m)).toEqual([]);
    for (const c of passageCells(PORTAL5, at(PORTAL5, 15, 12, 1))) m.tiles[c.y][c.x].walkable = false;
    const cl = NavigationAnalyzer.computeClearanceField(m.tiles.map(r => r.map(t => t.walkable)));
    for (const t of m.tiles.flat()) t.clearance = cl[t.y][t.x];
    expect(brokenInvariants(bare, m, { audit: false })).toContain('NAV-6');
  });

  it('fermer le passage d’un portail ancré posé sur le squelette casse un invariant NAV (graines réelles, part mesurée)', async () => {
    let posed = 0;
    let broken = 0;
    for (const seed of SEEDS.slice(0, 50)) {
      await breathe();
      const bare = MapGenerator.generate({ seed, architecture: false });
      const m = structuredClone(bare);
      const s = session(m);
      let portal: Placement | null = null;
      search: for (const rot of [0, 1] as Rot[]) {
        for (let y = 0; y < H; y++) {
          for (let x = 0; x < W; x++) {
            const p = at(PORTAL5, x, y, rot);
            const cells = footprintCells(PORTAL5, p);
            if (cells.some(c => c.x < 0 || c.y < 0 || c.x >= W || c.y >= H)) continue;
            if (cells.some(c => c.cell === 1 && bare.reserved[c.y][c.x] !== 0)) continue;
            if (!cells.some(c => c.cell === 2 && bare.reserved[c.y][c.x] & RESERVED.PATH)) continue;
            // Portail ancré : chaque poteau est sur, ou contre, une tuile infranchissable (il ferme une brèche).
            const [dx, dy] = rot === 0 ? [1, 0] : [0, 1];
            const blockedAt = (tx: number, ty: number) => tx < 0 || ty < 0 || tx >= W || ty >= H || !bare.tiles[ty][tx].walkable;
            const first = cells[0];
            const last = cells[cells.length - 1];
            if (!(blockedAt(first.x, first.y) || blockedAt(first.x - dx, first.y - dy))) continue;
            if (!(blockedAt(last.x, last.y) || blockedAt(last.x + dx, last.y + dy))) continue;
            if (s.tryPlace(p).ok) { portal = p; break search; }
          }
        }
      }
      if (!portal) continue;
      posed++;
      expect(brokenInvariants(bare, m), seed).toEqual([]);
      for (const c of passageCells(PORTAL5, portal)) m.tiles[c.y][c.x].walkable = false;
      const cl = NavigationAnalyzer.computeClearanceField(m.tiles.map(r => r.map(t => t.walkable)));
      for (const t of m.tiles.flat()) t.clearance = cl[t.y][t.x];
      if (brokenInvariants(bare, m, { audit: false }).some(b => b.startsWith('NAV'))) broken++;
    }
    // Mesuré sur 54×30 : 45 portails ancrés posés sur 50 cartes, fermeture détectée sur 16 (36 %). Les autres
    // brèches se contournent à coût égal : fermer une porte non dominante ne doit rien casser.
    // Plateau 72×40 (couloirs de 5 et 7 tuiles : moins de brèches de 5 bordées des deux côtés) : 39 posés
    // sur 50. Seuil abaissé de 40 à 35 pour ce seul compte ; la part détectée garde son seuil.
    // `GEN_VERSION` 7 : toujours 39 posés, 14 fermetures détectées (cartes NUES, `architecture: false` : le générateur
    // d'architecture n'y joue aucun rôle). Seuil relevé à 38, la mesure moins une carte ; 40 dépend du préréglage
    // `large` (largeur des couloirs), décision du propriétaire.
    // `GEN_VERSION` 8 (forme des lacs) : 33 posés. Le compte ne mesure pas la qualité des cartes : il dit seulement
    // si l'échantillon suffit pour juger la part détectée. Il dépend du tirage des arbres et varie de 33 à 40 d'une
    // version à l'autre (écart-type binomial ≈ 3 autour de 37) : le caler sur « la mesure moins une carte » le
    // faisait échouer au hasard. Garde de taille d'échantillon : 25 cartes au moins.
    console.log('C5 portails ancrés posés', posed, 'fermetures détectées', broken);
    expect(posed).toBeGreaterThanOrEqual(25);
    expect(broken / posed).toBeGreaterThanOrEqual(0.25);
  });
});

// ---------------------------------------------------------------------------------------------
// C6 — déterminisme
// ---------------------------------------------------------------------------------------------

describe('C6 — déterminisme (DET-1)', () => {
  it('mêmes graine et tirages → mêmes placements et mêmes tuiles', async () => {
    for (const seed of SEEDS.slice(0, 50)) {
      await breathe();
      const [a, b] = [0, 1].map(() => {
        const m = MapGenerator.generate({ seed, architecture: false });
        const s = session(m);
        for (const d of dresserDraws(seed)) s.tryPlace(d);
        return m;
      });
      expect(a.placements, seed).toEqual(b.placements);
      expect(a.tiles, seed).toEqual(b.tiles);
    }
  });

  it('un groupe annulé ne laisse aucune trace sur les groupes suivants', async () => {
    for (const seed of SEEDS.slice(0, 50)) {
      await breathe();
      const draws = dresserDraws(seed);
      const m1 = MapGenerator.generate({ seed, architecture: false });
      const s1 = session(m1);
      s1.begin();
      for (const d of draws.slice(0, 40)) s1.tryPlace(d);
      s1.rollback();
      const r1 = draws.slice(40).map(d => s1.tryPlace(d));
      const m2 = MapGenerator.generate({ seed, architecture: false });
      const s2 = session(m2);
      const r2 = draws.slice(40).map(d => s2.tryPlace(d));
      expect(r1, seed).toEqual(r2);
      expect(m1.tiles, seed).toEqual(m2.tiles);
    }
  });

  it('l’ordre des poses d’un groupe n’influence les groupes suivants que par l’occupation', async () => {
    let compared = 0;
    for (const seed of SEEDS.slice(0, 50)) {
      await breathe();
      const draws = dresserDraws(seed);
      const m1 = MapGenerator.generate({ seed, architecture: false });
      const s1 = session(m1);
      s1.begin();
      const group1 = draws.slice(0, 40).filter(d => s1.tryPlace(d).ok);
      s1.commit();
      const r1 = draws.slice(40).map(d => s1.tryPlace(d));

      const m2 = MapGenerator.generate({ seed, architecture: false });
      const s2 = session(m2);
      s2.begin();
      if (![...group1].reverse().every(d => s2.tryPlace(d).ok)) { s2.rollback(); continue; }
      s2.commit();
      compared++;
      const r2 = draws.slice(40).map(d => s2.tryPlace(d));
      expect(r2, seed).toEqual(r1);
      expect(m2.tiles, seed).toEqual(m1.tiles);
      expect(m2.dressingOccupancy, seed).toEqual(m1.dressingOccupancy);
    }
    expect(compared).toBeGreaterThanOrEqual(40);
  });
});

// ---------------------------------------------------------------------------------------------
// C7 — pipeline et garde
// ---------------------------------------------------------------------------------------------

describe('C7 — pipeline et garde en assertion', () => {
  it('generate ouvre une session sans pose et expose un compteur de taille post-habillage vide', async () => {
    for (const seed of SEEDS.slice(0, 20)) {
      await breathe();
      const m = MapGenerator.generate({ seed, architecture: false });
      expect(m.placements).toEqual([]);
      expect(m.navRepairs.afterDressing).toEqual([]);
      expect(m.dressingOccupancy.flat().every(v => v === 0)).toBe(true);
    }
  });

  it('l’audit de la garde mord : une carte coupée y apparaît', async () => {
    const m = withoutReserved(syntheticMap());
    directPose(m, at(WALL, BARRIER_X, 14, 1));
    expect(DressingGuard.audit(m).length).toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------------------------------------
// C8 — construction par le joueur
// ---------------------------------------------------------------------------------------------

describe('C8 — BuildingSystem et habillage', () => {
  it('refuse une structure sur une pose (empreinte, cellule libre, liseré) ; accepte à côté', async () => {
    const m = syntheticMap();
    const s = session(m);
    expect(s.tryPlace(at(BUILDING, 12, 18))).toEqual(OK);
    expect(s.tryPlace(at(RUG, 20, 20))).toEqual(OK);
    expect(BuildingSystem.canBuild('STRUCTURE_PALISADE', 13, 19, m).valid).toBe(false);
    expect(BuildingSystem.canBuild('STRUCTURE_PALISADE', 11, 19, m).valid).toBe(false);
    expect(BuildingSystem.canBuild('STRUCTURE_PALISADE', 20, 20, m).valid).toBe(false);
    expect(BuildingSystem.canBuild('STRUCTURE_CAMP', 19, 19, m).valid).toBe(false);
    expect(BuildingSystem.canBuild('STRUCTURE_PALISADE', 16, 19, m).valid).toBe(true);
    expect(BuildingSystem.canBuild('STRUCTURE_PALISADE', 21, 21, m).valid).toBe(true);
  });

  it('accepte toujours le bâtiment d’objectif sur l’objectif après habillage', async () => {
    const m = syntheticMap();
    const s = session(m);
    expect(s.tryPlace(at(BUILDING, 45, 11))).toEqual(OK);
    expect(BuildingSystem.canBuild(OBJECTIVE_STRUCTURE[m.objective.type], m.objective.x, m.objective.y, m).valid).toBe(true);
    let checked = 0;
    for (const r of await runs()) {
      await breathe();
      const st = OBJECTIVE_STRUCTURE[r.bare.objective.type];
      if (!BuildingSystem.canBuild(st, r.bare.objective.x, r.bare.objective.y, r.bare).valid) continue;
      checked++;
      expect(BuildingSystem.canBuild(st, r.dressed.objective.x, r.dressed.objective.y, r.dressed).valid, r.label).toBe(true);
    }
    expect(checked).toBeGreaterThan(0);
  });

  it('le joueur n’est pas soumis au masque reserved (barricader un goulot est du jeu)', async () => {
    const m = syntheticMap();
    expect(m.reserved[14][15] & RESERVED.PATH).toBeTruthy();
    expect(BuildingSystem.canBuild('STRUCTURE_PALISADE', 15, 14, m).valid).toBe(true);
    expect(BuildingSystem.canBuild('STRUCTURE_PALISADE', BARRIER_X, 14, m).valid).toBe(true);
  });
});

// ---------------------------------------------------------------------------------------------
// H5-M1 — occultation limitée aux tuiles qui comptent (réservées hors BORDER seul)
// ---------------------------------------------------------------------------------------------

describe('H5-M1 — occultation : protéger le squelette, pas tout le sol marchable', () => {
  const walkableMode = { occlusion: { protect: 'walkable' as const } };

  it('pièce haute au nord du chemin acceptée ; au sud (ombre sur le chemin) refusée ; basse au sud acceptée', async () => {
    // Chemin réservé sur les rangées 14 et 15. HIGH (2×2, h = 3) : ombre de 4,5 tuiles vers le nord.
    expect(session(syntheticMap()).tryPlace(at(HIGH, 10, 12))).toEqual(OK);
    expect(session(syntheticMap()).tryPlace(at(HIGH, 10, 16))).toEqual(refused('occlusion'));
    expect(session(syntheticMap()).tryPlace(at(LOW, 10, 16))).toEqual(OK);
    // Plafond strict : une pièce de 1,2 exactement passe, même ombre sur le chemin.
    expect(BUILDING.height).toBe(1.2);
    expect(session(syntheticMap()).tryPlace(at(BUILDING, 10, 16))).toEqual(OK);
  });

  it('protège aussi l’objectif et les couloirs étroits ; pas une bordure seule', async () => {
    // Au sud de l'objectif (réservé jusqu'à la rangée 11) : l'ombre couvre son liseré.
    expect(session(syntheticMap()).tryPlace(at(HIGH, 40, 12))).toEqual(refused('occlusion'));
    // Couloir étroit au nord d'une pièce haute.
    const narrow = syntheticMap();
    narrow.reserved[8][10] |= RESERVED.CORRIDOR_NARROW;
    expect(session(narrow).tryPlace(at(HIGH, 10, 10))).toEqual(refused('occlusion'));
    expect(session(syntheticMap()).tryPlace(at(HIGH, 10, 10))).toEqual(OK);
    // Bordure seule (BORDER) dans l'ombre, rien d'autre de protégé : acceptée.
    const m = syntheticMap();
    const shadow = shadowTiles(footprintCells(HIGH, at(HIGH, 3, 20)), HIGH.height, W, H);
    expect(shadow.some(t => m.reserved[t.y][t.x] === RESERVED.BORDER)).toBe(true);
    expect(shadow.every(t => (m.reserved[t.y][t.x] & ~RESERVED.BORDER) === 0)).toBe(true);
    expect(session(m).tryPlace(at(HIGH, 3, 20))).toEqual(OK);
    expect(session(syntheticMap(), walkableMode).tryPlace(at(HIGH, 3, 20))).toEqual(refused('occlusion'));
  });

  it('mode protect: walkable : comportement d’origine (toute tuile marchable protégée)', async () => {
    expect(session(syntheticMap(), walkableMode).tryPlace(at(HIGH, 10, 12))).toEqual(refused('occlusion'));
    expect(session(syntheticMap(), walkableMode).tryPlace(at(HIGH, 10, 16))).toEqual(refused('occlusion'));
    expect(session(syntheticMap(), walkableMode).tryPlace(at(LOW, 10, 16))).toEqual(OK);
    expect(session(syntheticMap(), walkableMode).tryPlace(at(HIGH, 10, 0))).toEqual(OK); // ombre hors carte
  });
});

// ---------------------------------------------------------------------------------------------
// H5-M2 — dégagement du semis sous les empreintes
// ---------------------------------------------------------------------------------------------

/** Tapis d'eau 1×1 (cellule 0) : le retrait d'un prop ne rend pas marchable une eau profonde. */
const WATER_RUG: PieceDef = { ...RUG, id: 'test.water-rug', support: ['water'], maxRelief: 10 };
const PROP_DEFS = new Map([...DEFS, [WATER_RUG.id, WATER_RUG]]);

/** Marchabilité attendue : terrain, prop solide restant, cellules 1 des poses (recalcul complet). */
function walkableRecomputed(m: GeneratedMap, defs = DEFS): boolean[][] {
  const blocked = new Set(m.placements.flatMap(p => blockedCells(defs.get(p.pieceId)!, p).map(tileKey)));
  return m.tiles.map(r => r.map(t =>
    !t.isCliff && t.fluid !== 'LAVA' && !(t.isWater && !t.isShallowWater) &&
    !NavigationAnalyzer.isSolidObstacle(t.prop) && !blocked.has(tileKey(t))));
}

/** Props sous les empreintes des poses de la carte. */
function propsUnderFootprints(m: GeneratedMap, defs = DEFS): string[] {
  return m.placements.flatMap(p => footprintCells(defs.get(p.pieceId)!, p)
    .filter(c => m.tiles[c.y][c.x].prop !== null)
    .map(c => `${p.pieceId}@${c.x},${c.y}:${m.tiles[c.y][c.x].prop}`));
}

/** Carte synthétique semée : arbres, fleurs, rocher, roseaux, foyer de l'objectif. */
function seededMap(): GeneratedMap {
  const m = syntheticMap();
  const seed: [number, number, PropType][] = [
    [12, 18, 'TREE_PINE'], [13, 19, 'TREE_DECIDUOUS'], [14, 20, 'FLOWER_CLUSTER'], // sous le bâtiment (12,18)
    [11, 19, 'BOULDER'],                                                          // dans son liseré
    [20, 20, 'TREE_AUTUMN'],                                                      // sous un tapis
    [5, 22, 'TREE_PINE'], [6, 22, 'BOULDER'],                                     // sous les passages du portail (4,22)
    [22, 4, 'REEDS'],                                                             // lac profond, sous un tapis d'eau
    [41, 9, 'CAMP_FIRE_SITE']                                                     // foyer de l'objectif
  ];
  for (const [x, y, prop] of seed) {
    const t = m.tiles[y][x];
    t.prop = prop;
    if (NavigationAnalyzer.isSolidObstacle(prop)) { t.walkable = false; t.buildable = false; }
  }
  const cl = NavigationAnalyzer.computeClearanceField(m.tiles.map(r => r.map(t => t.walkable)));
  for (const t of m.tiles.flat()) t.clearance = cl[t.y][t.x];
  return m;
}

describe('H5-M2 — une pose dégage le semis de son empreinte', () => {
  const propSession = (m: GeneratedMap) => new DressingSession(m, [...TEST_CATALOGUE, WATER_RUG]);
  const poses = [at(BUILDING, 12, 18), at(RUG, 20, 20), at(PORTAL5, 4, 22), at(WATER_RUG, 22, 4)];

  it('retire les props de toute l’empreinte (masques 0, 1, 2), pas du liseré ; marchabilité et clearance recalculées', async () => {
    const m = seededMap();
    expect(walkableRecomputed(m, PROP_DEFS)).toEqual(m.tiles.map(r => r.map(t => t.walkable)));
    const s = propSession(m);
    for (const p of poses) expect(s.tryPlace(p), p.pieceId).toEqual(OK);
    expect(propsUnderFootprints(m, PROP_DEFS)).toEqual([]);
    expect(m.tiles[19][11].prop).toBe('BOULDER'); // liseré : intact
    expect(m.tiles[19][11].walkable).toBe(false);
    expect(m.tiles[18][12].walkable).toBe(false); // cellule 1 : reste bloquée
    expect(m.tiles[20][20].walkable).toBe(true);  // cellule 0 : l'arbre retiré, redevient marchable
    expect(m.tiles[22][5].walkable).toBe(true);   // cellules 2
    expect(m.tiles[22][6].walkable).toBe(true);
    expect(m.tiles[4][22].walkable).toBe(false);  // eau profonde : rien ne change
    expect(m.tiles[9][41].prop).toBe('CAMP_FIRE_SITE');
    expect(m.tiles.map(r => r.map(t => t.walkable))).toEqual(walkableRecomputed(m, PROP_DEFS));
    const cl = NavigationAnalyzer.computeClearanceField(m.tiles.map(r => r.map(t => t.walkable)));
    expect(m.tiles.map(r => r.map(t => t.clearance))).toEqual(cl);
  });

  it('rollback restaure les tuiles, props compris, à l’identique', async () => {
    const m = seededMap();
    const before = structuredClone(m);
    const s = propSession(m);
    s.begin();
    for (const p of poses) expect(s.tryPlace(p), p.pieceId).toEqual(OK);
    expect(m.tiles[18][12].prop).toBeNull();
    s.rollback();
    expect(m.tiles).toEqual(before.tiles);
    expect(m.dressingOccupancy).toEqual(before.dressingOccupancy);
    expect(m.placements).toEqual([]);
  });

  it('un refus (avant ou après application) laisse les props intacts', async () => {
    const m = seededMap();
    const before = structuredClone(m);
    const s = propSession(m);
    expect(s.tryPlace(at(PORTAL3, 4, 22))).toEqual(refused('passage')); // refusé après application
    expect(s.tryPlace(at(RUG, 41, 9))).toEqual(refused('objective'));   // foyer de l'objectif
    expect(s.tryPlace(at(BLOCK, 22, 4))).toEqual(refused('support'));
    expect(m.tiles).toEqual(before.tiles);
    expect(m.tiles[22][5].prop).toBe('TREE_PINE');
    expect(m.tiles[9][41].prop).toBe('CAMP_FIRE_SITE');
  });

  it('habilleur aléatoire (s0…s199 + cataclysmes) : aucun prop sous une empreinte ; marchabilité = recalcul ; foyer intact', async () => {
    const bad: string[] = [];
    let cleared = 0;
    for (const r of await runs()) {
      await breathe();
      bad.push(...propsUnderFootprints(r.dressed).map(e => `${r.label}: ${e}`));
      if (JSON.stringify(r.dressed.tiles.map(row => row.map(t => t.walkable))) !== JSON.stringify(walkableRecomputed(r.dressed))) {
        bad.push(`${r.label}: walkable ≠ recalcul`);
      }
      const { x, y } = r.bare.objective;
      if (r.bare.tiles[y + 1][x + 1].prop === 'CAMP_FIRE_SITE' && r.dressed.tiles[y + 1][x + 1].prop !== 'CAMP_FIRE_SITE') {
        bad.push(`${r.label}: foyer retiré`);
      }
      for (const p of r.dressed.placements) {
        cleared += footprintCells(DEFS.get(p.pieceId)!, p).filter(c => r.bare.tiles[c.y][c.x].prop !== null).length;
      }
    }
    expect(bad).toEqual([]);
    expect(cleared).toBeGreaterThan(0); // le dégagement a réellement servi
  });
});

// ---------------------------------------------------------------------------------------------
// H5-M4 — couvertures manquantes de H3
// ---------------------------------------------------------------------------------------------

describe('H5-M4 — réouverture d’une session et mode organique', () => {
  it('une session ouverte sur une carte déjà habillée reconstruit son occupation', async () => {
    const m = syntheticMap();
    const s1 = session(m);
    expect(s1.tryPlace(at(BUILDING, 12, 18))).toEqual(OK);
    s1.close();
    const s2 = session(m);
    expect(s2.placements).toEqual([at(BUILDING, 12, 18)]);
    expect(s2.tryPlace(at(BLOCK, 13, 19))).toEqual(refused('overlap')); // empreinte
    expect(s2.tryPlace(at(BLOCK, 15, 19))).toEqual(refused('overlap')); // liseré
    expect(s2.tryPlace(at(BLOCK, 16, 19))).toEqual(OK);

    for (const seed of ['s3', 's11']) {
      const real = MapGenerator.generate({ seed, architecture: false });
      const a = session(real);
      const accepted = dresserDraws(seed).filter(d => a.tryPlace(d).ok);
      a.close();
      expect(accepted.length, seed).toBeGreaterThan(0);
      const tiles = structuredClone(real.tiles);
      const b = session(real);
      for (const d of accepted) expect(b.tryPlace(d), `${seed} ${d.pieceId}`).toEqual(refused('overlap'));
      expect(real.tiles, seed).toEqual(tiles);
    }
  });

  it('habilleur aléatoire en mode organique (s0…s49) : aucun invariant cassé', async () => {
    const organic = { terraceMode: false, terraceSteps: 8 };
    const bad: string[] = [];
    let accepted = 0;
    for (const seed of SEEDS.slice(0, 50)) {
      await breathe();
      const bare = MapGenerator.generate({ seed, ...organic, architecture: false });
      const dressed = structuredClone(bare);
      const s = session(dressed, { surface: organic });
      for (const d of dresserDraws(seed)) if (s.tryPlace(d).ok) accepted++;
      const broken = brokenInvariants(bare, dressed);
      if (broken.length) bad.push(`${seed}: ${broken.join(', ')}`);
      if (propsUnderFootprints(dressed).length) bad.push(`${seed}: prop sous une empreinte`);
    }
    expect(bad).toEqual([]);
    expect(accepted / 50).toBeGreaterThanOrEqual(15);
  });
});

// ---------------------------------------------------------------------------------------------
// v1.2 — recoins morts tolérés (option `pocketTolerance`, absente par défaut)
// ---------------------------------------------------------------------------------------------

describe('v1.2 — recoins morts tolérés (pocketTolerance)', () => {
  /**
   * Recoin de 3 ancres : anneau de falaise x 9..12, y 2..7, intérieur 2×4 (x 10..11, y 3..6), ouvert au
   * nord en (10,2) et (11,2). Un mur 2×1 posé dans l'ouverture isole les ancres (10,3), (10,4), (10,5).
   */
  const nookMap = (mod?: (m: GeneratedMap) => void) => {
    const m = syntheticMap();
    for (let y = 2; y <= 7; y++) {
      for (let x = 9; x <= 12; x++) {
        const ring = x === 9 || x === 12 || y === 2 || y === 7;
        if (ring && !(y === 2 && (x === 10 || x === 11))) Object.assign(m.tiles[y][x], { isCliff: true, walkable: false, buildable: false });
      }
    }
    mod?.(m);
    const cl = NavigationAnalyzer.computeClearanceField(m.tiles.map(r => r.map(t => t.walkable)));
    for (const t of m.tiles.flat()) t.clearance = cl[t.y][t.x];
    return m;
  };
  const TOL = { pocketTolerance: { maxAnchors: 8 } };
  const shut = at(WALL, 10, 2);
  const nook = [3, 4, 5].map(y => y * W + 10);

  it('recoin de 3 ancres sans intérêt : accepté avec la tolérance (et consigné), refusé sans', async () => {
    expect(session(nookMap()).tryPlace(shut)).toEqual(refused('pocket'));
    const s = session(nookMap(), TOL);
    expect(s.tryPlace(shut)).toEqual(OK);
    expect(s.toleratedPockets).toEqual([nook]);
    // Sans tolérance, rien n'est jamais consigné.
    const s0 = session(nookMap());
    s0.tryPlace(at(BLOCK, 30, 20));
    expect(s0.toleratedPockets).toEqual([]);
  });

  it('refusé même avec la tolérance : tuile de salle, tuile réservée, filon de minerai', async () => {
    expect(session(nookMap(m => { m.tiles[4][10].roomId = 99; }), TOL).tryPlace(shut)).toEqual(refused('pocket'));
    expect(session(nookMap(m => { m.reserved[5][11] |= RESERVED.CORRIDOR_NARROW; }), TOL).tryPlace(shut)).toEqual(refused('pocket'));
    // Filon dans le recoin (tuile bloquée par le minerai) : le recoin ne compte plus que 2 ancres, mais il a de la valeur.
    expect(session(nookMap(m => { Object.assign(m.tiles[6][11], { prop: 'ORE_VEIN_IRON', walkable: false, buildable: false }); }), TOL).tryPlace(shut))
      .toEqual(refused('pocket'));
    // Coffre posé du kit contre le recoin : refusé aussi.
    const chest: PieceDef = { ...BLOCK, id: 'test.chest', tags: ['treasure'] };
    const m = nookMap();
    const s = new DressingSession(m, [...TEST_CATALOGUE, chest], TOL);
    expect(s.tryPlace(at(chest, 10, 6))).toEqual(OK);
    expect(s.tryPlace(shut)).toEqual(refused('pocket'));
  });

  it('recoin trop grand : refusé ; le réduit de 9 ancres passe avec maxAnchors 9', async () => {
    expect(session(syntheticMap(), TOL).tryPlace(at(WALL, 44, 21))).toEqual(refused('pocket'));
    const s = session(syntheticMap(), { pocketTolerance: { maxAnchors: 9 } });
    expect(s.tryPlace(at(WALL, 44, 21))).toEqual(OK);
    expect(s.toleratedPockets.map(p => p.length)).toEqual([9]);
  });

  it('rollback retire les recoins consignés par le groupe', async () => {
    const s = session(nookMap(), TOL);
    s.begin();
    expect(s.tryPlace(shut)).toEqual(OK);
    expect(s.toleratedPockets.length).toBe(1);
    s.rollback();
    expect(s.toleratedPockets.length).toBe(0);
  });
});
