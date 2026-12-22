/**
 * Sonde « liberté de mouvement » du héros 2×2 ([SPEC-MAP-001] exploration de la taille du plateau).
 *
 * Usage (racine du dépôt) :
 *   npx vite-node tools/probes/movement-freedom.ts               → partie 1 : plateau actuel, s0…s199, habillé et nu
 *   npx vite-node tools/probes/movement-freedom.ts --candidats   → partie 3 : préréglages de plateau, s0…s99 chacun
 *   option --quick : 30 graines (contrôle rapide)
 * Rapports : tools/probes/reports/explo-plateau/movement-freedom.md et candidats.md.
 *
 * Conventions : une ANCRE est le coin haut-gauche d'une empreinte 2×2 (clearance ≥ 2, champ final de la carte,
 * habillage compris). Les déplacements sont orthogonaux, d'une tuile, comme `NavSkeletonBuilder.distances`.
 * Un héros arrêté est un obstacle 2×2 : une ancre est interdite si son empreinte chevauche la sienne.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { MapGenerator } from '../../src/core/generator/map-generator';
import { BOARD_PRESETS, BoardPresetName } from '../../src/core/generator/board';
import { NavSkeletonBuilder } from '../../src/core/navigation/nav-skeleton';
import { ReachabilityGuard } from '../../src/core/navigation/reachability';
import { DressingGuard } from '../../src/core/dressing';
import { kitSourceMeshCount, kitTriangleCount } from '../../src/core/dressing/kit';
import { legacyBudget } from '../../src/core/dressing/legacy-props';
import { orphanSockets } from '../../src/core/dressing/architecture/audit';
import { BuildingSystem, OBJECTIVE_STRUCTURE } from '../../src/core/construction/building-system';
import { DEFAULT_SURFACE_OPTIONS, tileTopY } from '../../src/core/terrain/surface';
import type { GeneratedMap, MapGenOptions, Point, RoomPOIType } from '../../src/core/types';

const QUICK = process.argv.includes('--quick');
const CANDIDATES = process.argv.includes('--candidats');
const ORTHO = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;
const HERO = 2;
/** Largeur libre à partir de laquelle deux héros 2×2 se croisent ou marchent de front. */
const TWO_ABREAST = 4;
/** Seuil « grande zone ouverte » : union d'empreintes 4×4 connexes couvrant au moins 8×8 tuiles. */
const OPEN_ZONE_TILES = 64;

// ---------------------------------------------------------------------------------------------
// Mesures d'une carte
// ---------------------------------------------------------------------------------------------

interface RoomMeasure {
  poi: RoomPOIType;
  tiles: number;
  freeAnchors: number;
  reachAnchors: number;
  capacity: number;
  fits4: boolean;
  fits4Mobile: boolean;
  /** Diamètre moyen (tuiles) : (2rx+1 + 2ry+1) / 2. */
  diameter: number;
}

interface PathMeasure {
  length: number;
  /** Largeur libre en chaque ancre du chemin. */
  widths: number[];
}

interface MapMeasure {
  W: number;
  H: number;
  anchorPositions: number;
  freeAnchors: number;
  reachAnchors: number;
  walkableTiles: number;
  reachTiles: number;
  rooms: RoomMeasure[];
  objectivePath: PathMeasure;
  exitPaths: PathMeasure[];
  corridorTiles: number;
  corridorTilesWide: number;
  corridorSteps: number[];
  /** Héros (sur n) qui atteignent l'objectif, les autres arrêtés dans la salle de départ. */
  leaving: Record<2 | 3 | 4, number>;
  /** Positions des chemins où un seul héros arrêté coupe l'objectif ou une sortie. */
  cutPositions: number;
  /** … dont celles qui coupent l'objectif (les autres ne coupent qu'une sortie). */
  cutObjective: number;
  /** … dont celles à plus de 3 tuiles (Tchebychev) de toute ancre de sortie : goulots hors du pied de sortie. */
  cutFar: number;
  testedPositions: number;
  localFreedom: number;
  bigZoneAnchors: number;
  bigZoneTiles: number;
}

const stopped = (blockers: readonly Point[], x: number, y: number) =>
  blockers.some(b => Math.abs(b.x - x) < HERO && Math.abs(b.y - y) < HERO);

/** BFS orthogonal sur les ancres, héros arrêtés = obstacles 2×2. -1 = non atteint. */
function reach(cl: number[][], start: Point, blockers: readonly Point[] = []): Int32Array {
  const H = cl.length;
  const W = cl[0].length;
  const dist = new Int32Array(W * H).fill(-1);
  if ((cl[start.y]?.[start.x] ?? 0) < HERO || stopped(blockers, start.x, start.y)) return dist;
  const queue = [start.y * W + start.x];
  dist[queue[0]] = 0;
  for (let i = 0; i < queue.length; i++) {
    const k = queue[i];
    const x = k % W;
    const y = (k - x) / W;
    for (const [dx, dy] of ORTHO) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx > W - HERO || ny > H - HERO) continue;
      const nk = ny * W + nx;
      if (dist[nk] !== -1 || cl[ny][nx] < HERO || stopped(blockers, nx, ny)) continue;
      dist[nk] = dist[k] + 1;
      queue.push(nk);
    }
  }
  return dist;
}

/**
 * Largeur libre du passage en (x, y) pour une empreinte `fw × fw` : côté du plus grand carré de tuiles
 * marchables qui couvre l'empreinte (0 si l'empreinte n'est pas libre).
 */
function coverWidth(cl: number[][], x: number, y: number, fw: number, maxSide = 16): number {
  let best = 0;
  for (let ay = Math.max(0, y - maxSide); ay <= y; ay++) {
    for (let ax = Math.max(0, x - maxSide); ax <= x; ax++) {
      const c = cl[ay][ax];
      if (c > best && c >= Math.max(x + fw - ax, y + fw - ay)) best = c;
    }
  }
  return best;
}

/** Empilement glouton ligne par ligne (haut-gauche d'abord) d'empreintes 2×2 disjointes parmi `anchors`. */
function greedyPack(anchors: readonly Point[]): Point[] {
  const sorted = [...anchors].sort((a, b) => a.y - b.y || a.x - b.x);
  const placed: Point[] = [];
  for (const a of sorted) if (!stopped(placed, a.x, a.y)) placed.push(a);
  return placed;
}

/** Chaque héros a-t-il au moins un pas orthogonal libre (ancre valide, sans chevaucher les autres) ? */
function allMobile(cl: number[][], heroes: readonly Point[]): boolean {
  const H = cl.length;
  const W = cl[0].length;
  return heroes.every((h, i) => {
    const others = heroes.filter((_, j) => j !== i);
    return ORTHO.some(([dx, dy]) => {
      const nx = h.x + dx;
      const ny = h.y + dy;
      return nx >= 0 && ny >= 0 && nx <= W - HERO && ny <= H - HERO && cl[ny][nx] >= HERO && !stopped(others, nx, ny);
    });
  });
}

/** 4 héros parmi les positions de l'empilement glouton, chacun gardant un pas libre (borne basse). */
function fourMobile(cl: number[][], packing: readonly Point[], cap = 20_000): boolean {
  const n = packing.length;
  let tried = 0;
  for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) for (let c = b + 1; c < n; c++) for (let d = c + 1; d < n; d++) {
    if (++tried > cap) return false;
    if (allMobile(cl, [packing[a], packing[b], packing[c], packing[d]])) return true;
  }
  return false;
}

function measureMap(m: GeneratedMap): MapMeasure {
  const W = m.width;
  const H = m.height;
  const cl = m.tiles.map(r => r.map(t => t.clearance));
  const isAnchor = (x: number, y: number) => x <= W - HERO && y <= H - HERO && cl[y][x] >= HERO;
  const dist = NavSkeletonBuilder.distances(cl, m.heroSpawn);
  const reached = (x: number, y: number) => dist[y * W + x] >= 0;

  // Espace praticable
  let freeAnchors = 0;
  let reachAnchors = 0;
  let walkableTiles = 0;
  const covered = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (m.tiles[y][x].walkable) walkableTiles++;
    if (!isAnchor(x, y)) continue;
    freeAnchors++;
    if (!reached(x, y)) continue;
    reachAnchors++;
    covered[y * W + x] = covered[y * W + x + 1] = covered[(y + 1) * W + x] = covered[(y + 1) * W + x + 1] = 1;
  }
  const reachTiles = covered.reduce((a, b) => a + b, 0);

  // Salles
  const rooms: RoomMeasure[] = m.rooms.map(r => {
    const cells = new Set(r.cells.map(c => c.y * W + c.x));
    const inRoom = (x: number, y: number) => cells.has(y * W + x) && cells.has(y * W + x + 1) && cells.has((y + 1) * W + x) && cells.has((y + 1) * W + x + 1);
    const free = r.cells.filter(c => isAnchor(c.x, c.y) && inRoom(c.x, c.y));
    const reachable = free.filter(c => reached(c.x, c.y));
    const packing = greedyPack(reachable);
    return {
      poi: r.poi,
      tiles: r.cells.length,
      freeAnchors: free.length,
      reachAnchors: reachable.length,
      capacity: packing.length,
      fits4: packing.length >= 4,
      fits4Mobile: packing.length >= 4 && fourMobile(cl, packing),
      diameter: (2 * r.radiusX + 1 + 2 * r.radiusY + 1) / 2
    };
  });

  // Chemins spawn → objectif et spawn → sorties
  const approaches = ReachabilityGuard.objectiveApproaches(m.objective, HERO, W, H);
  const objPath = NavSkeletonBuilder.pathTo(cl, dist, approaches);
  const exitPaths = m.exits.map(e => NavSkeletonBuilder.pathTo(cl, dist, [e.anchor]));
  const pathMeasure = (p: Point[]): PathMeasure => ({ length: Math.max(0, p.length - 1), widths: p.map(a => coverWidth(cl, a.x, a.y, HERO)) });

  // Couloirs : tuiles de couloir couvertes par un carré libre ≥ 4 ; longueur ≈ tuiles / largeur nominale
  let corridorTiles = 0;
  let corridorTilesWide = 0;
  for (const c of m.corridors) for (const p of c.cells) {
    if (!m.tiles[p.y][p.x].walkable) continue;
    corridorTiles++;
    if (coverWidth(cl, p.x, p.y, 1) >= TWO_ABREAST) corridorTilesWide++;
  }
  const corridorSteps = m.corridors.map(c => c.cells.length / c.width / HERO);

  // Blocage à plusieurs : n héros posés au spawn puis aux ancres libres les plus proches (ordre BFS)
  const order = [...dist.keys()].filter(k => dist[k] >= 0).sort((a, b) => dist[a] - dist[b] || a - b);
  const party: Point[] = [];
  for (const k of order) {
    if (party.length === 4) break;
    const p = { x: k % W, y: Math.floor(k / W) };
    if (!stopped(party, p.x, p.y)) party.push(p);
  }
  const leaving = { 2: 0, 3: 0, 4: 0 } as Record<2 | 3 | 4, number>;
  for (const n of [2, 3, 4] as const) {
    const heroes = party.slice(0, n);
    for (let i = 0; i < heroes.length; i++) {
      const d = reach(cl, heroes[i], heroes.filter((_, j) => j !== i));
      if (approaches.some(g => d[g.y * W + g.x] >= 0)) leaving[n]++;
    }
  }

  // Un seul héros arrêté sur un chemin coupe-t-il l'objectif ou une sortie ?
  const positions = new Map<number, Point>();
  for (const p of [...objPath, ...exitPaths.flat()]) positions.set(p.y * W + p.x, p);
  const spawn = m.heroSpawn;
  let cutPositions = 0;
  let cutObjective = 0;
  let cutFar = 0;
  let testedPositions = 0;
  for (const p of positions.values()) {
    if (stopped([p], spawn.x, spawn.y)) continue;
    if (m.exits.some(e => stopped([p], e.anchor.x, e.anchor.y))) continue;
    testedPositions++;
    const d = reach(cl, spawn, [p]);
    const objOk = approaches.some(g => d[g.y * W + g.x] >= 0);
    const exitsOk = m.exits.every(e => d[e.anchor.y * W + e.anchor.x] >= 0);
    if (!objOk || !exitsOk) cutPositions++;
    if (!objOk) cutObjective++;
    if ((!objOk || !exitsOk) && m.exits.every(e => Math.max(Math.abs(e.anchor.x - p.x), Math.abs(e.anchor.y - p.y)) > 3)) cutFar++;
  }

  // Liberté locale le long du chemin de l'objectif : ancres atteignables à distance euclidienne ≤ 5
  const local = objPath.map(p => {
    let n = 0;
    for (let dy = -5; dy <= 5; dy++) for (let dx = -5; dx <= 5; dx++) {
      const x = p.x + dx;
      const y = p.y + dy;
      if (dx * dx + dy * dy > 25 || x < 0 || y < 0 || x > W - HERO || y > H - HERO) continue;
      if (isAnchor(x, y) && reached(x, y)) n++;
    }
    return n;
  });

  // Plus grande zone d'ancres de clearance ≥ 4 (4-connexes) ; tuiles couvertes par leurs carrés 4×4
  const seen = new Uint8Array(W * H);
  let bigZoneAnchors = 0;
  let bigZoneTiles = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const k0 = y * W + x;
    if (seen[k0] || cl[y][x] < 4) continue;
    const comp: number[] = [k0];
    seen[k0] = 1;
    for (let i = 0; i < comp.length; i++) {
      const cx = comp[i] % W;
      const cy = (comp[i] - cx) / W;
      for (const [dx, dy] of ORTHO) {
        const nx = cx + dx;
        const ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const nk = ny * W + nx;
        if (seen[nk] || cl[ny][nx] < 4) continue;
        seen[nk] = 1;
        comp.push(nk);
      }
    }
    if (comp.length <= bigZoneAnchors) continue;
    const tiles = new Set<number>();
    for (const k of comp) {
      const cx = k % W;
      const cy = (k - cx) / W;
      for (let dy = 0; dy < 4; dy++) for (let dx = 0; dx < 4; dx++) tiles.add((cy + dy) * W + cx + dx);
    }
    bigZoneAnchors = comp.length;
    bigZoneTiles = tiles.size;
  }

  return {
    W, H,
    anchorPositions: (W - 1) * (H - 1),
    freeAnchors, reachAnchors, walkableTiles, reachTiles,
    rooms,
    objectivePath: pathMeasure(objPath),
    exitPaths: exitPaths.map(pathMeasure),
    corridorTiles, corridorTilesWide, corridorSteps,
    leaving,
    cutPositions, cutObjective, cutFar, testedPositions,
    localFreedom: local.length ? local.reduce((a, b) => a + b, 0) / local.length : 0,
    bigZoneAnchors, bigZoneTiles
  };
}

/** Tronçons consécutifs d'un chemin où la largeur libre est < 4 (un seul héros passe). */
function oneLaneRuns(widths: readonly number[]): number[] {
  const runs: number[] = [];
  let cur = 0;
  for (const w of widths) {
    if (w < TWO_ABREAST) cur++;
    else if (cur > 0) { runs.push(cur); cur = 0; }
  }
  if (cur > 0) runs.push(cur);
  return runs;
}

// ---------------------------------------------------------------------------------------------
// Invariants et budget (partie 3)
// ---------------------------------------------------------------------------------------------

function solutionBreaks(m: GeneratedMap): string[] {
  const W = m.width;
  const H = m.height;
  const dist = NavSkeletonBuilder.distances(m.tiles.map(r => r.map(t => t.clearance)), m.heroSpawn);
  const ok = (x: number, y: number) => dist[y * W + x] >= 0;
  const out: string[] = [];
  if (!ReachabilityGuard.objectiveApproaches(m.objective, HERO, W, H).some(g => ok(g.x, g.y))) out.push('objectif');
  m.exits.forEach(e => { if (!ok(e.anchor.x, e.anchor.y)) out.push(`sortie ${e.direction}`); });
  m.rooms.forEach(r => { if (!r.cells.some(c => c.x <= W - HERO && c.y <= H - HERO && ok(c.x, c.y))) out.push(`salle ${r.id}`); });
  if (DressingGuard.audit(m).length > 0) out.push('audit');
  if (m.navRepairs.afterDressing.length > 0) out.push('afterDressing');
  return out;
}

/** Triangles du terrain en terrasses (`terrain-mesh.ts`) : 2 par dalle, 2 par marche entre voisines, tranches du bord. */
function terrainTriangles(m: GeneratedMap): number {
  const top = (x: number, y: number) => tileTopY(m, x, y, DEFAULT_SURFACE_OPTIONS);
  let faces = 0;
  for (let y = 0; y < m.height; y++) for (let x = 0; x < m.width; x++) {
    if (x + 1 < m.width && top(x + 1, y) !== top(x, y)) faces++;
    if (y + 1 < m.height && top(x, y + 1) !== top(x, y)) faces++;
  }
  return 2 * m.width * m.height + 2 * faces + 2 * (2 * m.width + 2 * m.height);
}

// ---------------------------------------------------------------------------------------------
// Statistiques et mise en forme
// ---------------------------------------------------------------------------------------------

const mean = (xs: readonly number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);
const quant = (xs: readonly number[], q: number) => {
  if (!xs.length) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor((s.length - 1) * q + 0.5))];
};
const fr = (x: number, d = 1) => (Number.isFinite(x) ? x.toFixed(d).replace('.', ',') : '—');
const pct = (a: number, b: number) => (b === 0 ? '—' : `${fr((100 * a) / b)} %`);
const share = (xs: readonly boolean[]) => pct(xs.filter(Boolean).length, xs.length);
const row = (label: string, xs: readonly number[], d = 1) =>
  `| ${label} | ${fr(mean(xs), d)} | ${fr(quant(xs, 0.5), d)} | ${fr(quant(xs, 0.05), d)} | ${fr(quant(xs, 0.95), d)} |`;
const yieldLoop = () => new Promise(r => setTimeout(r, 0));

const POIS: RoomPOIType[] = ['ROOM_SPAWN', 'ROOM_WORKSHOP_CAMP', 'ROOM_MONSTER_LAIR', 'ROOM_TREASURE_VAULT', 'ROOM_ANCIENT_SANCTUARY', 'ROOM_CATACLYSM_EPICENTER', 'ROOM_AMBUSH_GLADE'];
const POI_NAME: Record<string, string> = {
  ROOM_SPAWN: 'départ → avant-poste', ROOM_WORKSHOP_CAMP: 'atelier (objectif) → village', ROOM_MONSTER_LAIR: 'repaire → camp',
  ROOM_TREASURE_VAULT: 'trésor → ruine', ROOM_ANCIENT_SANCTUARY: 'sanctuaire', ROOM_CATACLYSM_EPICENTER: 'épicentre → sauvage',
  ROOM_AMBUSH_GLADE: 'clairière (salles en surnombre) → sauvage'
};
const isThemed = (r: { poi: RoomPOIType }) => r.poi !== 'ROOM_AMBUSH_GLADE';

interface Sample { m: GeneratedMap; f: MapMeasure }

async function sample(opts: MapGenOptions[]): Promise<Sample[]> {
  const out: Sample[] = [];
  for (const o of opts) {
    const m = MapGenerator.generate(o);
    out.push({ m, f: measureMap(m) });
    await yieldLoop();
  }
  return out;
}

/** Tableau des mesures de la partie 1 pour un échantillon. */
function freedomTables(s: Sample[]): string[] {
  const L: string[] = [];
  const f = s.map(x => x.f);
  const rooms = f.flatMap(x => x.rooms);
  const themed = rooms.filter(isThemed);
  const objW = f.flatMap(x => x.objectivePath.widths);
  const allW = f.flatMap(x => [x.objectivePath, ...x.exitPaths].flatMap(p => p.widths));
  const objRuns = f.map(x => oneLaneRuns(x.objectivePath.widths));
  const allRuns = f.map(x => [x.objectivePath, ...x.exitPaths].flatMap(p => oneLaneRuns(p.widths)));
  L.push('| Mesure (par carte sauf mention) | moyenne | médiane | p5 | p95 |', '|---|---|---|---|---|');
  L.push('| **Espace praticable** | | | | |');
  L.push(row('Ancres 2×2 atteignables depuis le spawn', f.map(x => x.reachAnchors), 0));
  L.push(row('… en % des ancres libres de la carte', f.map(x => (100 * x.reachAnchors) / x.freeAnchors)));
  L.push(row('… en % des positions d\'ancre ((L−1)×(H−1))', f.map(x => (100 * x.reachAnchors) / x.anchorPositions)));
  L.push(row('Surface marchable réellement atteignable (% des tuiles marchables)', f.map(x => (100 * x.reachTiles) / x.walkableTiles)));
  L.push(row('Surface atteignable (% de la carte)', f.map(x => (100 * x.reachTiles) / (x.W * x.H))));
  L.push('| **Salles (toutes, par salle)** | | | | |');
  L.push(row('Tuiles de la salle', rooms.map(r => r.tiles), 0));
  L.push(row('Ancres 2×2 libres entièrement dans la salle (champ final)', rooms.map(r => r.freeAnchors), 0));
  L.push(row('Capacité : héros 2×2 posables ensemble (glouton)', rooms.map(r => r.capacity), 0));
  L.push('| **Couloirs et passages** | | | | |');
  L.push(row('Longueur spawn → objectif (tuiles)', f.map(x => x.objectivePath.length), 0));
  L.push(row('Largeur libre le long de spawn → objectif (par position)', objW, 1));
  L.push(row('Part de spawn → objectif à largeur ≥ 4 (%)', f.map(x => (100 * x.objectivePath.widths.filter(w => w >= TWO_ABREAST).length) / Math.max(1, x.objectivePath.widths.length))));
  L.push(row('Part de tous les chemins (objectif + sorties) à largeur ≥ 4 (%)', f.map(x => { const w = [x.objectivePath, ...x.exitPaths].flatMap(p => p.widths); return (100 * w.filter(v => v >= TWO_ABREAST).length) / Math.max(1, w.length); })));
  L.push(row('Goulots d\'une voie sur spawn → objectif (nombre)', objRuns.map(r => r.length), 1));
  L.push(row('… longueur cumulée (tuiles)', objRuns.map(r => r.reduce((a, b) => a + b, 0)), 1));
  L.push(row('… longueur d\'un goulot (par goulot)', objRuns.flat(), 1));
  L.push(row('Goulots d\'une voie, tous chemins (nombre)', allRuns.map(r => r.length), 1));
  L.push(row('Tuiles de couloir couvertes par un carré libre ≥ 4 (%)', f.map(x => (100 * x.corridorTilesWide) / Math.max(1, x.corridorTiles))));
  L.push('| **Blocage à plusieurs** | | | | |');
  for (const n of [2, 3, 4] as const) L.push(row(`${n} héros partis ensemble du spawn : nombre qui atteint l'objectif, les autres arrêtés`, f.map(x => x.leaving[n]), 2));
  L.push(row('Positions des chemins où UN héros arrêté coupe objectif ou sortie', f.map(x => x.cutPositions), 1));
  L.push(row('… en % des positions testées', f.map(x => (100 * x.cutPositions) / Math.max(1, x.testedPositions))));
  L.push(row('… dont positions qui coupent l\'objectif', f.map(x => x.cutObjective), 1));
  L.push(row('… dont positions à plus de 3 tuiles d\'une ancre de sortie', f.map(x => x.cutFar), 1));
  L.push('| **Liberté locale** | | | | |');
  L.push(row('Ancres atteignables à ≤ 5 tuiles, moyenne le long de spawn → objectif (max 81)', f.map(x => x.localFreedom)));
  L.push(row('Plus grande zone d\'ancres de clearance ≥ 4 (ancres)', f.map(x => x.bigZoneAnchors), 0));
  L.push(row('… surface couverte (tuiles)', f.map(x => x.bigZoneTiles), 0));
  L.push('| **Échelle** | | | | |');
  L.push(row('Empreinte du héros / tuiles d\'une salle (%)', rooms.map(r => (100 * 4) / r.tiles)));
  L.push(row('Pas de héros (2 tuiles) pour traverser une salle (diamètre moyen / 2)', rooms.map(r => r.diameter / 2)));
  L.push(row('Pas de héros pour parcourir un couloir (tuiles / largeur / 2)', f.flatMap(x => x.corridorSteps)));
  L.push(row('Pas de héros spawn → objectif', f.map(x => x.objectivePath.length / 2)));
  L.push(row('Pas de héros pour traverser la carte d\'ouest en est', f.map(x => x.W / 2)));
  L.push('');
  L.push('Parts globales :');
  L.push('');
  L.push(`- salles à thème qui accueillent 4 héros : **${share(themed.map(r => r.fits4))}** ; en laissant à chacun un pas libre : **${share(themed.map(r => r.fits4Mobile))}** (${themed.length} salles) ;`);
  L.push(`- toutes salles : 4 héros ${share(rooms.map(r => r.fits4))}, 4 héros mobiles ${share(rooms.map(r => r.fits4Mobile))} (${rooms.length} salles) ;`);
  L.push(`- positions de chemin (toutes cartes) à largeur ≥ 4 : spawn → objectif ${share(objW.map(w => w >= TWO_ABREAST))}, tous chemins ${share(allW.map(w => w >= TWO_ABREAST))} ; à largeur ≥ 5 : ${share(allW.map(w => w >= 5))} ;`);
  for (const n of [2, 3, 4] as const) L.push(`- ${n} héros : cartes où tous atteignent l'objectif ${share(f.map(x => x.leaving[n] === n))} ;`);
  L.push(`- cartes où un seul héros arrêté sur un chemin coupe l'objectif ou une sortie aux autres : **${share(f.map(x => x.cutPositions > 0))}** ; l'objectif seul : **${share(f.map(x => x.cutObjective > 0))}** ; par un goulot à plus de 3 tuiles d'une ancre de sortie : **${share(f.map(x => x.cutFar > 0))}** ;`);
  L.push(`- cartes avec une grande zone ouverte (zone de clearance ≥ 4 couvrant ≥ ${OPEN_ZONE_TILES} tuiles) : ${share(f.map(x => x.bigZoneTiles >= OPEN_ZONE_TILES))}.`);
  return L;
}

function roomsByTheme(s: Sample[]): string[] {
  const L = ['| Salle → thème | n | tuiles (méd.) | ancres libres (méd.) | capacité (méd. ; p5) | accueille 4 | 4 avec un pas libre |', '|---|---|---|---|---|---|---|'];
  for (const poi of POIS) {
    const rs = s.flatMap(x => x.f.rooms.filter(r => r.poi === poi));
    if (!rs.length) continue;
    L.push(`| ${POI_NAME[poi]} | ${rs.length} | ${quant(rs.map(r => r.tiles), 0.5)} | ${quant(rs.map(r => r.freeAnchors), 0.5)} | ${quant(rs.map(r => r.capacity), 0.5)} ; ${quant(rs.map(r => r.capacity), 0.05)} | ${share(rs.map(r => r.fits4))} | ${share(rs.map(r => r.fits4Mobile))} |`);
  }
  return L;
}

// ---------------------------------------------------------------------------------------------
// Partie 1 : plateau actuel
// ---------------------------------------------------------------------------------------------

async function partOne(): Promise<void> {
  const N = QUICK ? 30 : 200;
  const seeds = Array.from({ length: N }, (_, i) => `s${i}`);
  const t0 = performance.now();
  const dressed = await sample(seeds.map(seed => ({ seed })));
  const bare = await sample(seeds.map(seed => ({ seed, architecture: false })));
  const L: string[] = [];
  L.push('# Liberté de mouvement du héros 2×2 — plateau actuel (54×30)');
  L.push('');
  L.push(`> Généré par \`npx vite-node tools/probes/movement-freedom.ts${QUICK ? ' --quick' : ''}\` le ${new Date().toISOString().slice(0, 10)}. Graines s0…s${N - 1}, options par défaut (habillage activé, terrasses) ; colonne de contrôle : mêmes graines avec \`architecture: false\` (carte nue, anciens props).`);
  L.push('');
  L.push('Définitions : une **ancre** est le coin haut-gauche d\'une empreinte 2×2 libre (clearance ≥ 2, champ final). **Largeur libre** en une position : côté du plus grand carré de tuiles marchables qui couvre l\'empreinte du héros ; deux héros se croisent ou marchent de front à partir de 4. **Capacité** d\'une salle : empilement glouton ligne par ligne (haut-gauche d\'abord) d\'empreintes 2×2 disjointes, entièrement dans la salle et atteignables. **4 héros avec un pas libre** : on cherche 4 positions parmi cet empilement telles que chaque héros puisse faire un pas orthogonal sans chevaucher les autres (borne basse : on ne cherche pas hors de l\'empilement). **Blocage** : les n héros sont posés au spawn puis aux ancres libres les plus proches (ordre BFS) ; pour chacun, les autres sont des obstacles 2×2 immobiles. **Coupure** : un héros arrêté en une position des chemins spawn → objectif / sorties (hors spawn et ancres de sortie) ; on regarde si le spawn atteint encore l\'objectif et les deux sorties.');
  L.push('');
  L.push('## 1. Carte habillée (défaut)');
  L.push('');
  L.push(...freedomTables(dressed));
  L.push('');
  L.push('### Par salle et par thème (habillée)');
  L.push('');
  L.push(...roomsByTheme(dressed));
  L.push('');
  L.push('## 2. Contrôle : carte nue (`architecture: false`)');
  L.push('');
  L.push(...freedomTables(bare));
  L.push('');
  L.push('### Par salle et par thème (nue)');
  L.push('');
  L.push(...roomsByTheme(bare));
  L.push('');
  L.push(`Durée de la sonde : ${fr((performance.now() - t0) / 1000)} s (Node ${process.version}).`);
  L.push('');
  write('movement-freedom.md', L);
}

// ---------------------------------------------------------------------------------------------
// Partie 3 : plateaux candidats
// ---------------------------------------------------------------------------------------------

async function partThree(): Promise<void> {
  const N = QUICK ? 30 : 100;
  const seeds = Array.from({ length: N }, (_, i) => `s${i}`);
  const names = Object.keys(BOARD_PRESETS) as BoardPresetName[];
  const t0 = performance.now();
  const results = new Map<BoardPresetName, Sample[]>();
  const errors = new Map<BoardPresetName, string[]>();
  for (const board of names) {
    const ok: Sample[] = [];
    const errs: string[] = [];
    for (const seed of seeds) {
      try {
        const m = MapGenerator.generate({ seed, board });
        ok.push({ m, f: measureMap(m) });
      } catch (e) {
        errs.push(`${seed}: ${String(e).slice(0, 160)}`);
      }
      await yieldLoop();
    }
    results.set(board, ok);
    errors.set(board, errs);
  }

  const L: string[] = [];
  L.push('# Plateaux candidats — comparaison ([SPEC-MAP-001], EXPLORATION non décidée)');
  L.push('');
  L.push(`> Généré par \`npx vite-node tools/probes/movement-freedom.ts --candidats${QUICK ? ' --quick' : ''}\` le ${new Date().toISOString().slice(0, 10)}. Graines s0…s${N - 1} par préréglage, options par défaut (habillage, terrasses). Mêmes définitions que [movement-freedom.md](movement-freedom.md).`);
  L.push('');
  L.push('## Préréglages');
  L.push('');
  L.push('| Préréglage | taille | grille de salles | rayons x ; y | rayon min | couloirs (largeur) | retrait du centre | objectif | sorties | rayon cataclysme | gouttes |');
  L.push('|---|---|---|---|---|---|---|---|---|---|---|');
  for (const n of names) {
    const b = BOARD_PRESETS[n];
    L.push(`| \`${n}\` | ${b.width}×${b.height} | ${b.roomCols}×${b.roomRows} | ${b.radiusX.join('–')} ; ${b.radiusY.join('–')} | ${b.minRadius} | ${2 * b.corridorRadius + 1} ; plaine ${2 * b.plainCorridorRadius + 1} | ${b.centerInset} | ${b.objectiveAtCenter ? 'salle centrale' : 'tirée'} | ${b.exitRows === 'middle' ? 'milieu des bords E/O' : 'plus haute rangée E/O'} | ×${fr(b.cataclysmScale, 2)} | ${b.hydraulicDroplets} |`);
  }
  L.push('');
  L.push('## Tableau comparatif');
  L.push('');
  const header = `| Mesure | ${names.map(n => `\`${n}\``).join(' | ')} |`;
  L.push(header, `|---|${names.map(() => '---').join('|')}|`);
  const line = (label: string, fn: (s: Sample[], n: BoardPresetName) => string) => L.push(`| ${label} | ${names.map(n => fn(results.get(n)!, n)).join(' | ')} |`);
  const med = (xs: number[], d = 0) => fr(quant(xs, 0.5), d);
  const mp = (xs: number[], d = 0) => `${fr(mean(xs), d)} / ${fr(quant(xs, 0.95), d)}`;
  line('Cartes générées sans exception', (s, n) => `${s.length} / ${N}${errors.get(n)!.length ? ` (${errors.get(n)!.length} erreurs)` : ''}`);
  line('Solution intacte (objectif, sorties, salles, garde muette)', s => share(s.map(x => solutionBreaks(x.m).length === 0)));
  line('Objectif constructible', s => share(s.map(x => BuildingSystem.canBuild(OBJECTIVE_STRUCTURE[x.m.objective.type], x.m.objective.x, x.m.objective.y, x.m).valid)));
  line('Sockets orphelins (total)', s => String(s.reduce((a, x) => a + orphanSockets(x.m).length, 0)));
  line('Salles par carte (dont à thème)', s => `${s[0]?.m.rooms.length ?? '—'} (${s[0]?.m.rooms.filter(isThemed).length ?? '—'})`);
  line('Tuiles (= dalles du terrain)', s => String(s[0] ? s[0].m.width * s[0].m.height : '—'));
  line('Triangles de terrain en terrasses, moy. / p95', s => mp(s.map(x => terrainTriangles(x.m))));
  line('Génération (ms), moy. / p95', s => mp(s.map(x => x.m.generationDurationMs)));
  line('Poses par carte, moy. / p95', s => mp(s.map(x => x.m.placements.length)));
  line('Maillages sources des poses, moy. / max', s => `${fr(mean(s.map(x => kitSourceMeshCount(x.m.placements))))} / ${Math.max(...s.map(x => kitSourceMeshCount(x.m.placements)))}`);
  line('Triangles des poses, moy. / max', s => `${fr(mean(s.map(x => kitTriangleCount(x.m.placements))), 0)} / ${Math.max(...s.map(x => kitTriangleCount(x.m.placements)))}`);
  const budgets = new Map(names.map(n => [n, results.get(n)!.map(x => legacyBudget(x.m))]));
  line('Semis + poses : maillages sources, moy. / max (plafond 35)', (_, n) => `${fr(mean(budgets.get(n)!.map(b => b.kitSourceMeshes)))} / ${Math.max(...budgets.get(n)!.map(b => b.kitSourceMeshes))}`);
  line('Semis + poses : triangles, moy. / max (plafond 85 000)', (_, n) => `${fr(mean(budgets.get(n)!.map(b => b.triangles)), 0)} / ${Math.max(...budgets.get(n)!.map(b => b.triangles))}`);
  line('Semis : instances, moy.', (_, n) => fr(mean(budgets.get(n)!.map(b => b.semisInstances)), 0));
  line('Cartes hors budget semis + poses', (_, n) => `${budgets.get(n)!.filter(b => !b.ok).length}`);
  const strong = (s: Sample[]) => s.flatMap(x => x.m.rooms.filter(r => ['ROOM_MONSTER_LAIR', 'ROOM_TREASURE_VAULT', 'ROOM_ANCIENT_SANCTUARY', 'ROOM_WORKSHOP_CAMP'].includes(r.poi)));
  line('Thèmes forts habillés (complet + réduit)', s => share(strong(s).map(r => r.dressing === 'full' || r.dressing === 'reduced')));
  line('… complets', s => share(strong(s).map(r => r.dressing === 'full')));
  line('Toutes salles habillées', s => share(s.flatMap(x => x.m.rooms).map(r => r.dressing !== 'bare')));
  line('**Ancres atteignables**, médiane', s => med(s.map(x => x.f.reachAnchors)));
  line('… % des ancres libres, médiane', s => med(s.map(x => (100 * x.f.reachAnchors) / x.f.freeAnchors), 1));
  line('Surface atteignable (% de la carte), médiane', s => med(s.map(x => (100 * x.f.reachTiles) / (x.f.W * x.f.H)), 1));
  line('Tuiles d\'une salle à thème, médiane (p5)', s => { const r = s.flatMap(x => x.f.rooms.filter(isThemed)); return `${med(r.map(v => v.tiles))} (${quant(r.map(v => v.tiles), 0.05)})`; });
  line('Capacité d\'une salle à thème, médiane (p5)', s => { const r = s.flatMap(x => x.f.rooms.filter(isThemed)); return `${med(r.map(v => v.capacity))} (${quant(r.map(v => v.capacity), 0.05)})`; });
  line('**Salles à thème qui accueillent 4 héros**', s => share(s.flatMap(x => x.f.rooms.filter(isThemed)).map(r => r.fits4)));
  line('**… 4 héros avec chacun un pas libre**', s => share(s.flatMap(x => x.f.rooms.filter(isThemed)).map(r => r.fits4Mobile)));
  line('Salle de départ : 4 héros mobiles', s => share(s.flatMap(x => x.f.rooms.filter(r => r.poi === 'ROOM_SPAWN')).map(r => r.fits4Mobile)));
  line('Salle de l\'objectif : 4 héros mobiles', s => share(s.flatMap(x => x.f.rooms.filter(r => r.poi === 'ROOM_WORKSHOP_CAMP')).map(r => r.fits4Mobile)));
  line('Positions de chemin à largeur ≥ 4 (tous chemins)', s => share(s.flatMap(x => [x.f.objectivePath, ...x.f.exitPaths].flatMap(p => p.widths)).map(w => w >= 4)));
  line('… à largeur ≥ 5', s => share(s.flatMap(x => [x.f.objectivePath, ...x.f.exitPaths].flatMap(p => p.widths)).map(w => w >= 5)));
  line('Tuiles de couloir couvertes par un carré libre ≥ 4', s => pct(s.reduce((a, x) => a + x.f.corridorTilesWide, 0), s.reduce((a, x) => a + x.f.corridorTiles, 0)));
  line('Goulots d\'une voie sur spawn → objectif, moy. ; longueur cumulée moy.', s => { const r = s.map(x => oneLaneRuns(x.f.objectivePath.widths)); return `${fr(mean(r.map(v => v.length)))} ; ${fr(mean(r.map(v => v.reduce((a, b) => a + b, 0))))}`; });
  line('Goulots d\'une voie, tous chemins, moy.', s => fr(mean(s.map(x => [x.f.objectivePath, ...x.f.exitPaths].flatMap(p => oneLaneRuns(p.widths)).length))));
  for (const n of [2, 3, 4] as const) line(`${n} héros : moy. qui atteignent l'objectif ; cartes où tous passent`, s => `${fr(mean(s.map(x => x.f.leaving[n])), 2)} ; ${share(s.map(x => x.f.leaving[n] === n))}`);
  line('**Cartes où UN héros arrêté coupe objectif ou sortie**', s => share(s.map(x => x.f.cutPositions > 0)));
  line('… dont l\'objectif coupé', s => share(s.map(x => x.f.cutObjective > 0)));
  line('… dont par un goulot à plus de 3 tuiles d\'une sortie', s => share(s.map(x => x.f.cutFar > 0)));
  line('… positions coupantes par carte, moy.', s => fr(mean(s.map(x => x.f.cutPositions))));
  line('Liberté locale le long de spawn → objectif (ancres à ≤ 5, max 81), moy.', s => fr(mean(s.map(x => x.f.localFreedom))));
  line('Plus grande zone clearance ≥ 4 (tuiles), médiane (p5)', s => `${med(s.map(x => x.f.bigZoneTiles))} (${quant(s.map(x => x.f.bigZoneTiles), 0.05)})`);
  line(`Cartes avec une grande zone ouverte (≥ ${OPEN_ZONE_TILES} tuiles)`, s => share(s.map(x => x.f.bigZoneTiles >= OPEN_ZONE_TILES)));
  line('Pas de héros spawn → objectif, médiane', s => med(s.map(x => x.f.objectivePath.length / 2), 1));
  line('Pas de héros pour traverser une salle, médiane', s => med(s.flatMap(x => x.f.rooms.map(r => r.diameter / 2)), 1));
  line('Pas de héros pour traverser la carte (O → E ; N → S)', s => s[0] ? `${fr(s[0].f.W / 2, 0)} ; ${fr(s[0].f.H / 2, 0)}` : '—');
  L.push('');
  const errs = names.flatMap(n => errors.get(n)!.map(e => `- \`${n}\` ${e}`));
  if (errs.length) { L.push('Exceptions :', '', ...errs, ''); }
  const broken = names.flatMap(n => results.get(n)!.map(x => [n, x.m.seed, solutionBreaks(x.m)] as const).filter(([, , b]) => b.length > 0).map(([n, seed, b]) => `- \`${n}\` ${seed} : ${b.join(', ')}`));
  if (broken.length) { L.push('Solutions cassées :', '', ...broken, ''); }
  L.push('### Couverture de l\'habillage par thème');
  L.push('');
  L.push(`| Salle → thème | ${names.map(n => `\`${n}\` complète / réduite / nue`).join(' | ')} |`);
  L.push(`|---|${names.map(() => '---').join('|')}|`);
  for (const poi of POIS) {
    L.push(`| ${POI_NAME[poi]} | ${names.map(n => {
      const rs = results.get(n)!.flatMap(x => x.m.rooms.filter(r => r.poi === poi));
      if (!rs.length) return '—';
      return `${pct(rs.filter(r => r.dressing === 'full').length, rs.length)} / ${pct(rs.filter(r => r.dressing === 'reduced').length, rs.length)} / ${pct(rs.filter(r => r.dressing === 'bare').length, rs.length)}`;
    }).join(' | ')} |`);
  }
  L.push('');
  for (const n of names) {
    L.push(`## Détail \`${n}\``);
    L.push('');
    L.push(...freedomTables(results.get(n)!));
    L.push('');
    L.push(...roomsByTheme(results.get(n)!));
    L.push('');
  }
  L.push(`Durée de la sonde : ${fr((performance.now() - t0) / 1000)} s (Node ${process.version}, ${process.platform}/${process.arch} ; temps de génération pris sans contrôle de la charge).`);
  L.push('');
  write('candidats.md', L);
}

/** Écrit le rapport ; la section rédigée à la main (à partir de `## Lecture`) d'un rapport existant est conservée. */
function write(file: string, lines: string[]): void {
  const path = `tools/probes/reports/explo-plateau/${file}`;
  const old = existsSync(path) ? readFileSync(path, 'utf8') : '';
  const at = old.indexOf('\n## Lecture');
  const md = lines.join('\n') + (at >= 0 ? old.slice(at) : '');
  console.log(lines.join('\n'));
  mkdirSync('tools/probes/reports/explo-plateau', { recursive: true });
  writeFileSync(path, md);
}

await (CANDIDATES ? partThree() : partOne());
