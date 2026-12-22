/**
 * Jalon H1 — Socle de navigation. Témoins des critères A1 à A6 (voir SPECS.md :
 * [SPEC-NAV-004], [SPEC-NAV-005], [SPEC-TOP-004]).
 */
import { describe, expect, it, vi } from 'vitest';
import { breathe } from './breathe';
import { MapGenerator } from '../generator/map-generator';
import { ReachabilityGuard } from '../navigation/reachability';
import { NavigationAnalyzer } from '../navigation/clearance';
import { NavSkeletonBuilder, RESERVED } from '../navigation/nav-skeleton';
import { GEN_VERSION, GeneratedMap, MapGenOptions, MAP_CONFIG, Point } from '../types';

// 1 000 cartes partagées : la première génération prend plusieurs secondes.
vi.setConfig({ testTimeout: 120_000 });

const W = MAP_CONFIG.WIDTH;
const H = MAP_CONFIG.HEIGHT;
const SEEDS = Array.from({ length: 200 }, (_, i) => `s${i}`);
const CATACLYSMS = ['CRATER', 'VOLCANO', 'RIFT', 'NONE'] as const;
const EXTREMES: MapGenOptions[] = [
  { waterLevel: 0.38, roughness: 1.8, treeDensity: 0.25 },
  { waterLevel: 0.12, roughness: 1.8, treeDensity: 0.25, thermalErosionPasses: 0, hydraulicDroplets: 0 },
  { waterLevel: 0.38, roughness: 0.5, treeDensity: 0.25, activeBiomes: ['FOREST'] }
];

/** Tous les jeux de graines des témoins : 200 par défaut, 100 par cataclysme forcé, 100 par réglage extrême. */
function* allMaps(): Generator<{ label: string; map: GeneratedMap }> {
  for (const seed of SEEDS) yield { label: seed, map: MapGenerator.generate({ architecture: false, seed }) };
  for (const cataclysm of CATACLYSMS) {
    for (const seed of SEEDS.slice(0, 100)) yield { label: `${seed} ${cataclysm}`, map: MapGenerator.generate({ architecture: false, seed, cataclysm }) };
  }
  for (const opts of EXTREMES) {
    for (const seed of SEEDS.slice(0, 100)) {
      yield { label: `${seed} ${JSON.stringify(opts)}`, map: MapGenerator.generate({ architecture: false, ...opts, seed }) };
    }
  }
}

// Génère une seule fois les 1 000 cartes partagées par les témoins.
let cache: { label: string; map: GeneratedMap }[] | null = null;
async function collect() {
  const out: { label: string; map: GeneratedMap }[] = [];
  for (const m of allMaps()) { out.push(m); await breathe(); }
  return out;
}
const maps = async () => (cache ??= await collect());

const clearanceOf = (m: GeneratedMap) => m.tiles.map(r => r.map(t => t.clearance));
const key = (p: Point) => `${p.x},${p.y}`;

/** Ancres d'une salle : ancres 2x2 de clearance ≥ 2 dont la tuile haut-gauche porte ce roomId. */
function roomAnchors(m: GeneratedMap, roomId: number, clearance: number[][]): Point[] {
  const goals: Point[] = [];
  for (const t of m.tiles.flat()) {
    if (t.roomId === roomId && t.x <= W - 2 && t.y <= H - 2 && clearance[t.y][t.x] >= 2) goals.push({ x: t.x, y: t.y });
  }
  return goals;
}

/** Buts « pire habillage » qui doivent rester atteignables depuis le spawn. */
function failingGoals(m: GeneratedMap, blocked: (x: number, y: number) => boolean): string[] {
  const walk = m.tiles.map(r => r.map(t => t.walkable && !blocked(t.x, t.y)));
  const clearance = NavigationAnalyzer.computeClearanceField(walk);
  const fails: string[] = [];
  if (!ReachabilityGuard.isReachable(clearance, m.heroSpawn, ReachabilityGuard.objectiveApproaches(m.objective, 2, m.width, m.height))) fails.push('objectif');
  for (const e of m.exits) if (!ReachabilityGuard.isReachable(clearance, m.heroSpawn, [e.anchor])) fails.push(e.direction);
  for (const r of m.rooms) {
    // Les ancres de salle sont prises sur la carte d'origine : le but est la salle, pas une ancre précise.
    if (!ReachabilityGuard.isReachable(clearance, m.heroSpawn, roomAnchors(m, r.id, clearanceOf(m)))) fails.push(`salle ${r.id}`);
  }
  return fails;
}

describe('A1 — topologie exportée [SPEC-TOP-004]', () => {
  it('exporte des couloirs non vides, avec une embouchure par salle reliée', async () => {
    const bad: string[] = [];
    for (const { label, map } of (await maps())) {
      await breathe();
      expect(map.corridors.length, label).toBeGreaterThan(0);
      for (const c of map.corridors) {
        if (c.cells.length === 0) bad.push(`${label} couloir ${c.id} vide`);
        for (const roomId of [c.fromRoomId, c.toRoomId]) {
          const mouth = c.mouths.find(mo => mo.roomId === roomId);
          if (!mouth || mouth.cells.length === 0) bad.push(`${label} couloir ${c.id} sans embouchure vers ${roomId}`);
        }
      }
    }
    expect(bad).toEqual([]);
  });

  it('décrit des embouchures cohérentes : cellules du couloir 4-voisines de la salle', async () => {
    for (const { label, map } of (await maps()).slice(0, 200)) {
      await breathe();
      for (const c of map.corridors) {
        const cells = new Set(c.cells.map(key));
        for (const mouth of c.mouths) {
          for (const p of mouth.cells) {
            expect(cells.has(key(p)), label).toBe(true);
            const touches = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => map.tiles[p.y + dy]?.[p.x + dx]?.roomId === mouth.roomId);
            expect(touches, `${label} couloir ${c.id} (${p.x},${p.y})`).toBe(true);
          }
        }
      }
    }
  });

  it('fait coïncider les cellules de salle avec roomId, sans recouvrement salle/couloir', async () => {
    for (const { label, map } of (await maps())) {
      await breathe();
      for (const r of map.rooms) {
        const expected = map.tiles.flat().filter(t => t.roomId === r.id).map(t => key(t)).sort();
        expect(r.cells.map(key).sort(), `${label} salle ${r.id}`).toEqual(expected);
      }
      const corridorCells = new Set(map.corridors.flatMap(c => c.cells.map(key)));
      for (const k of corridorCells) {
        const [x, y] = k.split(',').map(Number);
        expect(map.tiles[y][x].roomId, `${label} (${k})`).toBeUndefined();
      }
      for (const r of map.rooms) {
        for (const p of r.rim) {
          expect(map.tiles[p.y][p.x].roomId, label).toBeUndefined();
          expect(corridorCells.has(key(p)), label).toBe(false);
          const near = [-1, 0, 1].some(dy => [-1, 0, 1].some(dx => map.tiles[p.y + dy]?.[p.x + dx]?.roomId === r.id));
          expect(near, label).toBe(true);
        }
      }
    }
  });
});

describe('A2/A3 — sorties garanties et réparations tracées [SPEC-NAV-004]', () => {
  it('a exactement une sortie EAST et une WEST, chacune atteignable depuis le spawn', async () => {
    const bad: string[] = [];
    for (const { label, map } of (await maps())) {
      await breathe();
      const dirs = map.exits.map(e => e.direction).sort();
      if (JSON.stringify(dirs) !== JSON.stringify(['EAST', 'WEST'])) bad.push(`${label} sorties ${dirs}`);
      const clearance = clearanceOf(map);
      for (const e of map.exits) {
        if ((clearance[e.anchor.y]?.[e.anchor.x] ?? 0) < 2) bad.push(`${label} ${e.direction} ancre clearance < 2`);
        if (!ReachabilityGuard.isReachable(clearance, map.heroSpawn, [e.anchor])) bad.push(`${label} ${e.direction} inatteignable`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('place l’ancre de sortie contre le bord concerné', async () => {
    for (const { label, map } of (await maps()).slice(0, 200)) {
      await breathe();
      for (const e of map.exits) {
        expect(e.anchor.x, label).toBe(e.direction === 'EAST' ? W - 2 : 0);
        expect(e.anchor.y, label).toBe(e.y);
      }
    }
  });

  it('liste des réparations marchables, et seulement quand quelque chose a été taillé', async () => {
    let exitRepairs = 0;
    for (const { label, map } of (await maps())) {
      await breathe();
      for (const p of [...map.navRepairs.objective, ...map.navRepairs.exits, ...map.navRepairs.rooms]) {
        expect(map.tiles[p.y][p.x].walkable, `${label} (${p.x},${p.y})`).toBe(true);
      }
      if (map.navRepairs.exits.length > 0) exitRepairs++;
    }
    // La sonde mesurait 19 % de cartes sans sorties toutes atteignables : la garde doit avoir taillé.
    expect(exitRepairs).toBeGreaterThan(0);
  });
});

describe('A4 — squelette protégé [SPEC-NAV-005]', () => {
  it('exporte un masque de bits par tuile', async () => {
    const m = (await maps())[0].map;
    expect(m.reserved.length).toBe(H);
    expect(m.reserved.every(r => r.length === W)).toBe(true);
    const all = RESERVED.PATH | RESERVED.SPAWN | RESERVED.OBJECTIVE | RESERVED.BORDER | RESERVED.CORRIDOR_NARROW;
    expect(m.reserved.flat().every(v => Number.isInteger(v) && (v & ~all) === 0)).toBe(true);
    for (let y = 0; y < H; y++) {
      for (const x of [0, 1, 2, W - 3, W - 2, W - 1]) expect(m.reserved[y][x] & RESERVED.BORDER).toBeTruthy();
      expect(m.reserved[y][3] & RESERVED.BORDER).toBe(0);
    }
    const { x, y } = m.heroSpawn;
    for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) expect(m.reserved[y + dy][x + dx] & RESERVED.SPAWN).toBeTruthy();
    const o = m.objective;
    for (let ty = o.y - 1; ty <= o.y + o.height; ty++) {
      for (let tx = o.x - 1; tx <= o.x + o.width; tx++) expect(m.reserved[ty][tx] & RESERVED.OBJECTIVE).toBeTruthy();
    }
    // Plateau par défaut 72×40 : couloirs de 5 et 7 tuiles, aucun couloir étroit, donc aucun bit CORRIDOR_NARROW.
    expect(m.corridors.filter(c => c.width <= 3)).toEqual([]);
    expect(m.reserved.flat().some(v => v & RESERVED.CORRIDOR_NARROW)).toBe(false);
    // Le bit reste vérifié là où des couloirs étroits existent : ancien plateau 54×30 (`actuel`).
    for (const n of [m, MapGenerator.generate({ seed: 's0', board: 'actuel' })]) {
      const narrow = new Set(n.corridors.filter(c => c.width <= 3).flatMap(c => c.cells.map(key)));
      if (n !== m) expect(narrow.size).toBeGreaterThan(0);
      for (const c of n.corridors) {
        // Une cellule d'un couloir large peut aussi appartenir à un couloir étroit qui le croise.
        for (const p of c.cells) expect(Boolean(n.reserved[p.y][p.x] & RESERVED.CORRIDOR_NARROW)).toBe(narrow.has(key(p)));
      }
    }
  });

  it('pire habillage : tout ce qui n’est pas réservé devient infranchissable, tous les buts restent atteignables', async () => {
    const bad: string[] = [];
    for (const { label, map } of (await maps())) {
      await breathe();
      const fails = failingGoals(map, (x, y) => map.reserved[y][x] === 0);
      if (fails.length) bad.push(`${label}: ${fails.join(', ')}`);
    }
    expect(bad).toEqual([]);
  });

  it('mutation : sans les tuiles du chemin spawn→objectif, le pire habillage casse au moins un but', async () => {
    // Le chemin est recalculé par le module ; on bloque ses tuiles (hors empreintes SPAWN et OBJECTIVE).
    let broken = 0;
    const sample = (await maps()).slice(0, 200);
    for (const { map } of sample) {
      await breathe();
      const skeleton = NavSkeletonBuilder.build(clearanceOf(map), map);
      const removed = new Set(ReachabilityGuard.footprintTiles(skeleton.paths.objective).map(key));
      const keep = RESERVED.SPAWN | RESERVED.OBJECTIVE;
      const fails = failingGoals(map, (x, y) =>
        map.reserved[y][x] === 0 || (removed.has(`${x},${y}`) && (map.reserved[y][x] & keep) === 0));
      if (fails.length) broken++;
    }
    // Mesuré : 197/200 cartes (98,5 %) à GEN_VERSION 2 ; 171/200 (85,5 %) à GEN_VERSION 3, où les types de salle
    // sont tirés : quand le spawn et l'objectif sont voisins, un autre chemin réservé les relie. Seuil : 80 %.
    expect(broken / sample.length).toBeGreaterThanOrEqual(0.8);
  });

  it('expose des chemins déterministes cohérents avec le masque PATH', async () => {
    for (const { label, map } of (await maps()).slice(0, 50)) {
      await breathe();
      const sk = NavSkeletonBuilder.build(clearanceOf(map), map);
      expect(sk.reserved, label).toEqual(map.reserved);
      for (const path of [sk.paths.objective, ...sk.paths.exits, ...sk.paths.rooms]) {
        expect(path.length, label).toBeGreaterThan(0);
        expect(path[0], label).toEqual(map.heroSpawn);
        for (const p of ReachabilityGuard.footprintTiles(path)) expect(map.reserved[p.y][p.x] & RESERVED.PATH, label).toBeTruthy();
      }
    }
  });
});

describe('A5/A6 — version et déterminisme', () => {
  it('porte la version du générateur', async () => {
    expect(GEN_VERSION).toBe(8);
    expect((await maps())[0].map.genVersion).toBe(GEN_VERSION);
  });

  it('est déterministe sur les nouveaux champs', async () => {
    for (const base of [{ seed: 'det' }, { seed: 's17' }, { seed: 's38', cataclysm: 'RIFT' as const }]) {
      const opts = { ...base, architecture: false };
      const a = MapGenerator.generate(opts);
      const b = MapGenerator.generate(opts);
      expect(a.corridors).toEqual(b.corridors);
      expect(a.exits).toEqual(b.exits);
      expect(a.reserved).toEqual(b.reserved);
      expect(a.navRepairs).toEqual(b.navRepairs);
      expect(a.rooms).toEqual(b.rooms);
    }
  });
});
