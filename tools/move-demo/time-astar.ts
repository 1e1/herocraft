/**
 * MAQUETTE mouvement — chercheur de chemin local (même règle que `src/core/navigation/pathfinding.ts` :
 * 8 voisins, empreinte 2×2 via `clearance`, pas de coupe d'angle), avec trois coûts :
 *   'actuel'      : coût du cœur (diagonale √2, eau peu profonde ×2 sur la tuile d'ancre, +2,5 × montée d'élévation) ;
 *   'temps'       : durée du pas selon le modèle (`stepTime`), sans virage ;
 *   'tempsVirage' : idem + perte de virage (table simulée du modèle) ; l'état devient (tuile, direction d'arrivée).
 * File de priorité en tas binaire pour les trois (le cœur, lui, parcourt un tableau : temps donnés à part).
 * Ne modifie rien de `src/`.
 */
import type { GeneratedMap } from '../../src/core/types';
import { DEFAULT_SURFACE_OPTIONS, footprintBaseY } from '../../src/core/terrain/surface';
import { GroundKind, MovementParams, Pt, Terrain, groundKindOfTile, stepTime, turnLossTable } from './movement-model';

export type CostMode = 'actuel' | 'temps' | 'tempsVirage';
export const SURFACE = { ...DEFAULT_SURFACE_OPTIONS, terraceMode: true };
const DIRS = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]] as const;

/** Terrain du modèle lu sur une carte générée (mode terrasses, comme l'affichage). */
export function terrainOf(map: GeneratedMap): Terrain {
  const W = map.width, H = map.height;
  const kind: GroundKind[] = new Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) kind[y * W + x] = groundKindOfTile(map.tiles[y][x]);
  const base = new Map<number, number>();
  const cl = (v: number, hi: number) => Math.max(0, Math.min(hi, v));
  return {
    kinds(ax, ay) {
      const x = cl(Math.round(ax), W - 2), y = cl(Math.round(ay), H - 2);
      return [kind[y * W + x], kind[y * W + x + 1], kind[(y + 1) * W + x], kind[(y + 1) * W + x + 1]];
    },
    baseY(ax, ay) {
      const x = cl(Math.round(ax), W - 2), y = cl(Math.round(ay), H - 2), k = y * W + x;
      let v = base.get(k);
      if (v === undefined) { v = footprintBaseY(map, x, y, 2, 2, SURFACE); base.set(k, v); }
      return v;
    }
  };
}

class Heap {
  private k: number[] = []; private v: number[] = [];
  get size() { return this.k.length; }
  push(key: number, val: number) {
    const k = this.k, v = this.v; let i = k.length; k.push(key); v.push(val);
    while (i > 0) { const p = (i - 1) >> 1; if (k[p] <= k[i]) break; [k[p], k[i]] = [k[i], k[p]]; [v[p], v[i]] = [v[i], v[p]]; i = p; }
  }
  pop(): number {
    const k = this.k, v = this.v; const top = v[0];
    const lk = k.pop()!, lv = v.pop()!;
    if (k.length) {
      k[0] = lk; v[0] = lv; let i = 0;
      for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < k.length && k[l] < k[m]) m = l; if (r < k.length && k[r] < k[m]) m = r; if (m === i) break; [k[m], k[i]] = [k[i], k[m]]; [v[m], v[i]] = [v[i], v[m]]; i = m; }
    }
    return top;
  }
}

export interface Search { path: Pt[]; cost: number; expanded: number; ms: number }

export class Pathfinder {
  readonly W: number; readonly H: number;
  private clear: Int32Array;
  readonly terrain: Terrain;
  private turnLoss: number[] = [0, 0, 0, 0, 0];
  constructor(readonly map: GeneratedMap, readonly params: MovementParams) {
    this.W = map.width; this.H = map.height;
    this.clear = new Int32Array(this.W * this.H);
    for (let y = 0; y < this.H; y++) for (let x = 0; x < this.W; x++) this.clear[y * this.W + x] = map.tiles[y][x].clearance;
    this.terrain = terrainOf(map);
    const t = turnLossTable(params);
    this.turnLoss = [t[0], t[45], t[90], t[135], t[180]];
  }
  ok(x: number, y: number): boolean { return x >= 0 && y >= 0 && x <= this.W - 2 && y <= this.H - 2 && this.clear[y * this.W + x] >= 2; }
  canStep(x: number, y: number, dx: number, dy: number): boolean {
    if (!this.ok(x + dx, y + dy)) return false;
    return !(dx && dy) || (this.ok(x + dx, y) && this.ok(x, y + dy));
  }
  /** Ancres atteignables depuis `from`. */
  reachable(from: Pt): Set<number> {
    const seen = new Set<number>([from.y * this.W + from.x]); const q = [from];
    while (q.length) { const c = q.pop()!; for (const [dx, dy] of DIRS) { if (!this.canStep(c.x, c.y, dx, dy)) continue; const k = (c.y + dy) * this.W + c.x + dx; if (!seen.has(k)) { seen.add(k); q.push({ x: c.x + dx, y: c.y + dy }); } } }
    return seen;
  }
  private edge(mode: CostMode, x: number, y: number, dx: number, dy: number): number {
    const nx = x + dx, ny = y + dy;
    if (mode === 'actuel') {
      const t = this.map.tiles;
      let c = dx && dy ? Math.SQRT2 : 1;
      if (t[ny][nx].isShallowWater) c *= 2;
      const up = t[ny][nx].elevation - t[y][x].elevation;
      if (up > 0) c += up * 2.5;
      return c;
    }
    return stepTime(this.params, this.terrain, { x, y }, { x: nx, y: ny });
  }
  find(a: Pt, b: Pt, mode: CostMode): Search {
    const t0 = performance.now();
    const W = this.W, N = W * this.H;
    const turn = mode === 'tempsVirage';
    const S = turn ? 9 : 1; // direction d'arrivée (8 = aucune, au départ)
    const g = new Float64Array(N * S).fill(Infinity);
    const parent = new Int32Array(N * S).fill(-1);
    const closed = new Uint8Array(N * S);
    const speed = mode === 'actuel' ? 1 : this.params.baseSpeed;
    const hf = (x: number, y: number) => { const dx = Math.abs(x - b.x), dy = Math.abs(y - b.y); return (dx + dy + (Math.SQRT2 - 2) * Math.min(dx, dy)) / speed; };
    const start = (a.y * W + a.x) * S + (turn ? 8 : 0);
    g[start] = 0;
    const open = new Heap(); open.push(hf(a.x, a.y), start);
    let expanded = 0;
    while (open.size) {
      const st = open.pop();
      if (closed[st]) continue;
      closed[st] = 1; expanded++;
      const cell = Math.floor(st / S), din = st % S, x = cell % W, y = Math.floor(cell / W);
      if (x === b.x && y === b.y) {
        const path: Pt[] = []; let c = st;
        while (c >= 0) { const cc = Math.floor(c / S); path.unshift({ x: cc % W, y: Math.floor(cc / W) }); c = parent[c]; }
        return { path, cost: g[st], expanded, ms: performance.now() - t0 };
      }
      for (let d = 0; d < 8; d++) {
        const [dx, dy] = DIRS[d];
        if (!this.canStep(x, y, dx, dy)) continue;
        const ns = ((y + dy) * W + x + dx) * S + (turn ? d : 0);
        if (closed[ns]) continue;
        let c = this.edge(mode, x, y, dx, dy);
        if (turn && din !== 8) { const k = Math.abs(d - din); c += this.turnLoss[Math.min(k, 8 - k)]; }
        const ng = g[st] + c;
        if (ng < g[ns]) { g[ns] = ng; parent[ns] = st; open.push(ng + hf(x + dx, y + dy), ns); }
      }
    }
    return { path: [], cost: Infinity, expanded, ms: performance.now() - t0 };
  }
}

/** Ancre atteignable la plus proche d'un point (centre d'empreinte visé). */
export function nearestAnchor(reach: Set<number>, w: number, cx: number, cy: number): Pt {
  let best = -1, bd = Infinity;
  for (const k of reach) { const x = k % w, y = Math.floor(k / w); const d = Math.hypot(x + 1 - cx, y + 1 - cy); if (d < bd) { bd = d; best = k; } }
  return { x: best % w, y: Math.floor(best / w) };
}
