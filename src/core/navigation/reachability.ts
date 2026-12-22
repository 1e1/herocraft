/**
 * [SPEC-NAV-004] Garantie d'accessibilité spawn → objectif pour le héros 2x2.
 *
 * Si la carte générée ne relie pas le spawn à l'objectif, un passage est taillé le long
 * du chemin le moins destructeur (Dijkstra sur les empreintes 2x2) :
 * props abattus, lave figée en basalte, eau profonde changée en gué, falaise taillée en rampe.
 * Aucun tirage PRNG : le résultat reste déterministe pour une graine donnée.
 */
import { MAP_CONFIG, Point } from '../types';

export type { Point } from '../types';

/** Coût de franchissement d'une case bloquante quand on y taille le passage. */
export interface CarveCosts {
  prop: number;
  deepWater: number;
  lava: number;
  cliff: number;
}

export interface TileBlockers {
  solidProp: boolean[][];
  deepWater: boolean[][];
  lava: boolean[][];
  cliff: boolean[][];
}

const DEFAULT_COSTS: CarveCosts = { prop: 4, deepWater: 8, lava: 12, cliff: 10 };
const ORTHO = [[1, 0], [-1, 0], [0, 1], [0, -1]];

export class ReachabilityGuard {
  /**
   * Empreintes 2x2 (coin haut-gauche) qui touchent l'empreinte de l'objectif.
   * `width` / `height` : dimensions de la carte ([SPEC-MAP-001]) ; les valeurs par défaut (54×30) ne
   * servent qu'aux appelants hors cœur : le cœur passe toujours celles de la carte.
   */
  public static objectiveApproaches(
    o: { x: number; y: number; width: number; height: number },
    footprint: number = MAP_CONFIG.HERO_SIZE,
    width: number = MAP_CONFIG.WIDTH,
    height: number = MAP_CONFIG.HEIGHT
  ): Point[] {
    const goals: Point[] = [];
    for (let y = o.y - footprint; y <= o.y + o.height; y++) {
      for (let x = o.x - footprint; x <= o.x + o.width; x++) {
        if (x >= 0 && y >= 0 && x <= width - footprint && y <= height - footprint) {
          goals.push({ x, y });
        }
      }
    }
    return goals;
  }

  /**
   * Accessibilité par déplacements orthogonaux sur le champ de clearance.
   * Équivalente à l'A* : un pas diagonal exige déjà que ses deux coins orthogonaux soient libres.
   */
  public static isReachable(clearance: number[][], start: Point, goals: Point[], footprint = MAP_CONFIG.HERO_SIZE): boolean {
    const width = clearance[0].length;
    const height = clearance.length;
    if ((clearance[start.y]?.[start.x] ?? 0) < footprint) return false;

    const goalSet = new Set(goals.map(g => g.y * width + g.x));
    const seen = new Uint8Array(width * height);
    const stack = [start.y * width + start.x];
    seen[stack[0]] = 1;

    while (stack.length > 0) {
      const k = stack.pop()!;
      if (goalSet.has(k)) return true;
      const x = k % width;
      const y = (k - x) / width;
      for (const [dx, dy] of ORTHO) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx > width - footprint || ny > height - footprint) continue;
        const nk = ny * width + nx;
        if (seen[nk] || clearance[ny][nx] < footprint) continue;
        seen[nk] = 1;
        stack.push(nk);
      }
    }
    return false;
  }

  /**
   * Chemin d'empreintes 2x2 le moins coûteux à tailler, du spawn à l'une des approches de l'objectif.
   */
  public static findCarvePath(
    blockers: TileBlockers,
    start: Point,
    goals: Point[],
    footprint = MAP_CONFIG.HERO_SIZE,
    costs: CarveCosts = DEFAULT_COSTS
  ): Point[] {
    const width = blockers.solidProp[0].length;
    const height = blockers.solidProp.length;

    const tileCost = (x: number, y: number): number => {
      let c = 0;
      if (blockers.solidProp[y][x]) c += costs.prop;
      if (blockers.deepWater[y][x]) c += costs.deepWater;
      if (blockers.lava[y][x]) c += costs.lava;
      if (blockers.cliff[y][x]) c += costs.cliff;
      return c;
    };
    const nodeCost = (x: number, y: number): number => {
      let c = 1;
      for (let dy = 0; dy < footprint; dy++) {
        for (let dx = 0; dx < footprint; dx++) c += tileCost(x + dx, y + dy);
      }
      return c;
    };

    const goalSet = new Set(goals.map(g => g.y * width + g.x));
    const dist = new Float64Array(width * height).fill(Infinity);
    const prev = new Int32Array(width * height).fill(-1);
    const done = new Uint8Array(width * height);
    const startK = start.y * width + start.x;
    dist[startK] = nodeCost(start.x, start.y);
    const open: number[] = [startK];

    while (open.length > 0) {
      // Grille de ~1 500 nœuds : un balayage linéaire suffit.
      let best = 0;
      for (let i = 1; i < open.length; i++) {
        if (dist[open[i]] < dist[open[best]] || (dist[open[i]] === dist[open[best]] && open[i] < open[best])) best = i;
      }
      const k = open.splice(best, 1)[0];
      if (done[k]) continue;
      done[k] = 1;

      if (goalSet.has(k)) {
        const path: Point[] = [];
        for (let c = k; c !== -1; c = prev[c]) path.unshift({ x: c % width, y: Math.floor(c / width) });
        return path;
      }

      const x = k % width;
      const y = (k - x) / width;
      for (const [dx, dy] of ORTHO) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx > width - footprint || ny > height - footprint) continue;
        const nk = ny * width + nx;
        if (done[nk]) continue;
        const d = dist[k] + nodeCost(nx, ny);
        if (d < dist[nk]) {
          dist[nk] = d;
          prev[nk] = k;
          open.push(nk);
        }
      }
    }
    return [];
  }

  /**
   * Tuiles couvertes par les empreintes du chemin.
   */
  public static footprintTiles(path: Point[], footprint = MAP_CONFIG.HERO_SIZE): Point[] {
    const seen = new Set<string>();
    const tiles: Point[] = [];
    for (const p of path) {
      for (let dy = 0; dy < footprint; dy++) {
        for (let dx = 0; dx < footprint; dx++) {
          const key = `${p.x + dx},${p.y + dy}`;
          if (!seen.has(key)) {
            seen.add(key);
            tiles.push({ x: p.x + dx, y: p.y + dy });
          }
        }
      }
    }
    return tiles;
  }
}
