/**
 * [SPEC-NAV-005] Squelette de navigation protégé.
 *
 * Masque de bits par tuile que l'habillage n'a pas le droit d'obstruer. Si toutes les tuiles
 * marchables non réservées deviennent infranchissables, le spawn atteint encore l'objectif,
 * l'ancre de chaque sortie et chaque salle : le bit PATH contient un chemin 2x2 vers chacun.
 * Chemins : plus courts en pas orthogonaux sur le champ de clearance (même sémantique que
 * ReachabilityGuard.isReachable), but et prédécesseurs départagés par le plus petit indice de tuile
 * (y * largeur + x). Aucun tirage PRNG.
 */
import { Corridor, FunctionalRoom, MAP_CONFIG, MapExit, MapObjective, Point } from '../types';
import { ReachabilityGuard } from './reachability';

export const RESERVED = {
  /** Union des empreintes 2x2 des chemins spawn→objectif, spawn→ancre de sortie, spawn→salle. */
  PATH: 1,
  /** Empreinte 2x2 du spawn. */
  SPAWN: 2,
  /** Empreinte de l'objectif + liseré d'une tuile. */
  OBJECTIVE: 4,
  /** 3 colonnes de chaque bord est et ouest. */
  BORDER: 8,
  /** Cellules des couloirs de largeur ≤ 3. */
  CORRIDOR_NARROW: 16
} as const;

export const BORDER_COLUMNS = 3;
export const NARROW_CORRIDOR_MAX_WIDTH = 3;

export interface NavSkeletonInput {
  heroSpawn: Point;
  objective: MapObjective;
  exits: MapExit[];
  rooms: FunctionalRoom[];
  corridors: Corridor[];
}

export interface NavSkeleton {
  reserved: number[][];
  /** Chemins d'ancres 2x2 partant du spawn ([] si le but est inatteignable). */
  paths: { objective: Point[]; exits: Point[][]; rooms: Point[][] };
}

const ORTHO = [[1, 0], [-1, 0], [0, 1], [0, -1]];

export class NavSkeletonBuilder {
  public static build(clearance: number[][], input: NavSkeletonInput, footprint = MAP_CONFIG.HERO_SIZE): NavSkeleton {
    const width = clearance[0].length;
    const height = clearance.length;
    const reserved: number[][] = Array.from({ length: height }, () => new Array(width).fill(0));
    const mark = (x: number, y: number, bit: number) => {
      if (x >= 0 && y >= 0 && x < width && y < height) reserved[y][x] |= bit;
    };

    const dist = this.distances(clearance, input.heroSpawn, footprint);
    const objective = this.pathTo(clearance, dist, ReachabilityGuard.objectiveApproaches(input.objective, footprint, width, height), footprint);
    const exits = input.exits.map(e => this.pathTo(clearance, dist, [e.anchor], footprint));
    const rooms = input.rooms.map(r =>
      this.pathTo(
        clearance,
        dist,
        r.cells.filter(c => c.x <= width - footprint && c.y <= height - footprint && clearance[c.y][c.x] >= footprint),
        footprint
      )
    );

    for (const path of [objective, ...exits, ...rooms]) {
      for (const p of ReachabilityGuard.footprintTiles(path, footprint)) mark(p.x, p.y, RESERVED.PATH);
    }
    for (let dy = 0; dy < footprint; dy++) {
      for (let dx = 0; dx < footprint; dx++) mark(input.heroSpawn.x + dx, input.heroSpawn.y + dy, RESERVED.SPAWN);
    }
    const o = input.objective;
    for (let y = o.y - 1; y <= o.y + o.height; y++) {
      for (let x = o.x - 1; x <= o.x + o.width; x++) mark(x, y, RESERVED.OBJECTIVE);
    }
    for (let y = 0; y < height; y++) {
      for (let i = 0; i < BORDER_COLUMNS; i++) {
        mark(i, y, RESERVED.BORDER);
        mark(width - 1 - i, y, RESERVED.BORDER);
      }
    }
    for (const c of input.corridors) {
      if (c.width > NARROW_CORRIDOR_MAX_WIDTH) continue;
      for (const p of c.cells) mark(p.x, p.y, RESERVED.CORRIDOR_NARROW);
    }

    return { reserved, paths: { objective, exits, rooms } };
  }

  /** Distances BFS orthogonales en ancres 2x2 depuis le départ (-1 = non atteint). */
  public static distances(clearance: number[][], start: Point, footprint = MAP_CONFIG.HERO_SIZE): Int32Array {
    const width = clearance[0].length;
    const height = clearance.length;
    const dist = new Int32Array(width * height).fill(-1);
    if ((clearance[start.y]?.[start.x] ?? 0) < footprint) return dist;
    const queue = [start.y * width + start.x];
    dist[queue[0]] = 0;
    for (let i = 0; i < queue.length; i++) {
      const k = queue[i];
      const x = k % width;
      const y = (k - x) / width;
      for (const [dx, dy] of ORTHO) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx > width - footprint || ny > height - footprint) continue;
        const nk = ny * width + nx;
        if (dist[nk] !== -1 || clearance[ny][nx] < footprint) continue;
        dist[nk] = dist[k] + 1;
        queue.push(nk);
      }
    }
    return dist;
  }

  /**
   * Plus court chemin du départ (distance 0) vers le but atteint le plus proche.
   * Égalités : plus petit indice de tuile pour le but, puis pour chaque prédécesseur.
   */
  public static pathTo(clearance: number[][], dist: Int32Array, goals: Point[], footprint = MAP_CONFIG.HERO_SIZE): Point[] {
    const width = clearance[0].length;
    const height = clearance.length;
    let best = -1;
    for (const g of goals) {
      const k = g.y * width + g.x;
      if (dist[k] < 0) continue;
      if (best === -1 || dist[k] < dist[best] || (dist[k] === dist[best] && k < best)) best = k;
    }
    if (best === -1) return [];

    const path: Point[] = [];
    let k = best;
    while (true) {
      const x = k % width;
      const y = (k - x) / width;
      path.push({ x, y });
      if (dist[k] === 0) break;
      let prev = -1;
      for (const [dx, dy] of ORTHO) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx > width - footprint || ny > height - footprint) continue;
        const nk = ny * width + nx;
        if (dist[nk] === dist[k] - 1 && clearance[ny][nx] >= footprint && (prev === -1 || nk < prev)) prev = nk;
      }
      k = prev;
    }
    return path.reverse();
  }
}
