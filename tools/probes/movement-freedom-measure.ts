/**
 * Mesures « liberté de mouvement » du héros 2×2 d'une carte, partagées par `movement-freedom.ts` et
 * `a1-hydrologie.ts` (extraites telles quelles de `movement-freedom.ts`, sans changement de calcul).
 *
 * Conventions : une ANCRE est le coin haut-gauche d'une empreinte 2×2 (clearance ≥ 2, champ final de la carte,
 * habillage compris). Les déplacements sont orthogonaux, d'une tuile, comme `NavSkeletonBuilder.distances`.
 * Un héros arrêté est un obstacle 2×2 : une ancre est interdite si son empreinte chevauche la sienne.
 */
import { NavSkeletonBuilder } from '../../src/core/navigation/nav-skeleton';
import { ReachabilityGuard } from '../../src/core/navigation/reachability';
import { DressingGuard } from '../../src/core/dressing';
import { DEFAULT_SURFACE_OPTIONS, tileTopY } from '../../src/core/terrain/surface';
import type { GeneratedMap, Point, RoomPOIType } from '../../src/core/types';

export const CANDIDATES = process.argv.includes('--candidats');
export const ORTHO = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;
export const HERO = 2;
/** Largeur libre à partir de laquelle deux héros 2×2 se croisent ou marchent de front. */
export const TWO_ABREAST = 4;
/** Seuil « grande zone ouverte » : union d'empreintes 4×4 connexes couvrant au moins 8×8 tuiles. */
export const OPEN_ZONE_TILES = 64;


// ---------------------------------------------------------------------------------------------
// Mesures d'une carte
// ---------------------------------------------------------------------------------------------

export interface RoomMeasure {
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

export interface PathMeasure {
  length: number;
  /** Largeur libre en chaque ancre du chemin. */
  widths: number[];
}

export interface MapMeasure {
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
export function reach(cl: number[][], start: Point, blockers: readonly Point[] = []): Int32Array {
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
export function coverWidth(cl: number[][], x: number, y: number, fw: number, maxSide = 16): number {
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
export function greedyPack(anchors: readonly Point[]): Point[] {
  const sorted = [...anchors].sort((a, b) => a.y - b.y || a.x - b.x);
  const placed: Point[] = [];
  for (const a of sorted) if (!stopped(placed, a.x, a.y)) placed.push(a);
  return placed;
}

/** Chaque héros a-t-il au moins un pas orthogonal libre (ancre valide, sans chevaucher les autres) ? */
export function allMobile(cl: number[][], heroes: readonly Point[]): boolean {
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
export function fourMobile(cl: number[][], packing: readonly Point[], cap = 20_000): boolean {
  const n = packing.length;
  let tried = 0;
  for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) for (let c = b + 1; c < n; c++) for (let d = c + 1; d < n; d++) {
    if (++tried > cap) return false;
    if (allMobile(cl, [packing[a], packing[b], packing[c], packing[d]])) return true;
  }
  return false;
}

export function measureMap(m: GeneratedMap): MapMeasure {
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
export function oneLaneRuns(widths: readonly number[]): number[] {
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

export function solutionBreaks(m: GeneratedMap): string[] {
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
export function terrainTriangles(m: GeneratedMap): number {
  const top = (x: number, y: number) => tileTopY(m, x, y, DEFAULT_SURFACE_OPTIONS);
  let faces = 0;
  for (let y = 0; y < m.height; y++) for (let x = 0; x < m.width; x++) {
    if (x + 1 < m.width && top(x + 1, y) !== top(x, y)) faces++;
    if (y + 1 < m.height && top(x, y + 1) !== top(x, y)) faces++;
  }
  return 2 * m.width * m.height + 2 * faces + 2 * (2 * m.width + 2 * m.height);
}
