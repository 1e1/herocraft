/**
 * MAQUETTE caméra — scénarios déterministes S1 à S4, à pas de temps fixe.
 *
 * Tout lit `map.width` / `map.height` : un A* local (même règle que `src/core/navigation/pathfinding.ts` :
 * 8 voisins, pas de coupe d'angle, empreinte 2×2 via `clearance`) remplace celui du cœur, qui lit encore
 * MAP_CONFIG.WIDTH / HEIGHT. Vitesse du héros : un pas toutes les 110 ms, comme `src/main.ts`.
 */
import type { GeneratedMap, Point } from '../../src/core/types';
import { DEFAULT_SURFACE_OPTIONS, footprintBaseY, footprintCenterWorld, type SurfaceOptions } from '../../src/core/terrain/surface';
import type { V3 } from './polar-camera';

export const STEP_S = 0.11;
export const DT = 1 / 30;
export const SURFACE: SurfaceOptions = { ...DEFAULT_SURFACE_OPTIONS } /* [SPEC-RND-004] relief par défaut (organique) */;
export type ScenarioId = 'S1' | 'S2' | 'S3' | 'S4';
export const SCENARIOS: readonly ScenarioId[] = ['S1', 'S2', 'S3', 'S4'];

const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]] as const;

export class Grid {
  readonly w: number; readonly h: number;
  readonly clear: number[][];
  constructor(readonly map: GeneratedMap) {
    this.w = map.width; this.h = map.height;
    this.clear = map.tiles.map(r => r.map(t => t.clearance));
  }
  ok(x: number, y: number): boolean { return x >= 0 && y >= 0 && x <= this.w - 2 && y <= this.h - 2 && this.clear[y][x] >= 2; }
  private canStep(x: number, y: number, dx: number, dy: number): boolean {
    if (!this.ok(x + dx, y + dy)) return false;
    if (dx && dy) return this.ok(x + dx, y) && this.ok(x, y + dy);
    return true;
  }
  /** Ancres atteignables depuis `from` (BFS). */
  reachable(from: Point): Set<number> {
    const seen = new Set<number>([from.y * this.w + from.x]);
    const q = [from];
    while (q.length) {
      const c = q.pop()!;
      for (const [dx, dy] of DIRS) {
        if (!this.canStep(c.x, c.y, dx, dy)) continue;
        const k = (c.y + dy) * this.w + c.x + dx;
        if (!seen.has(k)) { seen.add(k); q.push({ x: c.x + dx, y: c.y + dy }); }
      }
    }
    return seen;
  }
  /** A* 8 voisins, coûts du cœur (eau peu profonde ×2, montée ×2,5). */
  path(a: Point, b: Point): Point[] {
    const W = this.w, key = (x: number, y: number) => y * W + x;
    const hf = (x: number, y: number) => { const dx = Math.abs(x - b.x), dy = Math.abs(y - b.y); return dx + dy + (Math.SQRT2 - 2) * Math.min(dx, dy); };
    const g = new Map<number, number>([[key(a.x, a.y), 0]]);
    const parent = new Map<number, number>();
    const open: [number, number][] = [[hf(a.x, a.y), key(a.x, a.y)]];
    const closed = new Set<number>();
    while (open.length) {
      let bi = 0; for (let i = 1; i < open.length; i++) if (open[i][0] < open[bi][0]) bi = i;
      const [, k] = open.splice(bi, 1)[0];
      if (closed.has(k)) continue;
      closed.add(k);
      const x = k % W, y = Math.floor(k / W);
      if (x === b.x && y === b.y) {
        const out: Point[] = []; let c: number | undefined = k;
        while (c !== undefined) { out.unshift({ x: c % W, y: Math.floor(c / W) }); c = parent.get(c); }
        return out;
      }
      for (const [dx, dy] of DIRS) {
        if (!this.canStep(x, y, dx, dy)) continue;
        const nx = x + dx, ny = y + dy, nk = key(nx, ny);
        if (closed.has(nk)) continue;
        const t = this.map.tiles[ny][nx];
        let c = dx && dy ? Math.SQRT2 : 1;
        if (t.isShallowWater) c *= 2;
        const up = t.elevation - this.map.tiles[y][x].elevation;
        if (up > 0) c += up * 2.5;
        const ng = g.get(k)! + c;
        if (ng < (g.get(nk) ?? Infinity)) { g.set(nk, ng); parent.set(nk, k); open.push([ng + hf(nx, ny), nk]); }
      }
    }
    return [];
  }
}

/** Ancre atteignable la plus proche d'un point (centre d'empreinte visé). */
export function nearestAnchor(reach: Set<number>, w: number, cx: number, cy: number, avoid?: Set<number>): Point {
  let best = -1, bd = Infinity;
  for (const k of reach) {
    if (avoid?.has(k)) continue;
    const x = k % w, y = Math.floor(k / w);
    const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
    if (d < bd) { bd = d; best = k; }
  }
  return { x: best % w, y: Math.floor(best / w) };
}

/** Trajet d'un héros : suite de mouvements, chacun une liste d'ancres. */
export interface HeroTrack { anchors: Point[] }

/** Timeline : à chaque pas d'animation, l'ancre (fractionnaire) de chaque héros et le héros actif. */
export interface Timeline {
  id: ScenarioId;
  heroes: number;
  frames: { pos: { x: number; y: number }[]; active: number }[];
  /** Distance minimale (tuiles) entre le centre d'un héros et le centre du plateau. */
  minCenterDist: number;
  notes: string[];
}

function concatPaths(grid: Grid, stops: Point[]): Point[] {
  const out: Point[] = [stops[0]];
  for (let i = 1; i < stops.length; i++) {
    const p = grid.path(out[out.length - 1], stops[i]);
    if (p.length === 0) throw new Error(`pas de chemin vers ${stops[i].x},${stops[i].y}`);
    out.push(...p.slice(1));
  }
  return out;
}

/** Positions continues d'un chemin d'ancres à DT près (un pas = STEP_S). */
function sample(path: Point[]): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  const total = (path.length - 1) * STEP_S;
  for (let t = 0; t <= total + 1e-9; t += DT) {
    const f = t / STEP_S, i = Math.min(path.length - 2, Math.floor(f)), u = Math.min(1, f - i);
    if (path.length === 1) { out.push({ ...path[0] }); continue; }
    out.push({ x: path[i].x + (path[i + 1].x - path[i].x) * u, y: path[i].y + (path[i + 1].y - path[i].y) * u });
  }
  return out;
}

const hold = (p: { x: number; y: number }, s: number) => Array.from({ length: Math.round(s / DT) }, () => ({ ...p }));

export function buildScenario(map: GeneratedMap, id: ScenarioId): Timeline {
  const grid = new Grid(map);
  const W = map.width, H = map.height;
  const spawn = map.heroSpawn;
  const reach = grid.reachable(spawn);
  const cxT = W / 2, cyT = H / 2; // centre du plateau, en coordonnées de tuiles (bords)
  const o = map.objective;
  const goal = nearestAnchor(reach, W, o.x + o.width / 2, o.y + o.height / 2);
  const notes: string[] = [];
  const angle = (x: number, y: number) => Math.atan2(y - cyT, x - cxT);
  const rooms = map.rooms.map(r => ({ id: r.id, a: nearestAnchor(reach, W, r.centerX + 0.5, r.centerY + 0.5) }))
    .filter(r => Math.hypot(r.a.x + 1 - cxT, r.a.y + 1 - cyT) > 0);

  let tracks: { x: number; y: number }[][] = [];
  let active: number[] = [];
  if (id === 'S1') {
    const p = concatPaths(grid, [spawn, goal]);
    tracks = [[...hold(p[0], 0.5), ...sample(p), ...hold(p[p.length - 1], 1)]];
    notes.push(`spawn (${spawn.x},${spawn.y}) → objectif (${goal.x},${goal.y}), ${p.length - 1} pas`);
  } else if (id === 'S2') {
    // passage au centre : départ = salle la plus éloignée du centre, arrivée = salle la plus opposée
    const far = [...rooms].sort((a, b) => Math.hypot(b.a.x - cxT, b.a.y - cyT) - Math.hypot(a.a.x - cxT, a.a.y - cyT))[0];
    const a0 = angle(far.a.x + 1, far.a.y + 1);
    const opp = [...rooms].filter(r => r !== far).sort((a, b) =>
      Math.abs(Math.abs(angDelta(angle(a.a.x + 1, a.a.y + 1), a0)) - Math.PI) - Math.abs(Math.abs(angDelta(angle(b.a.x + 1, b.a.y + 1), a0)) - Math.PI))[0];
    const via = nearestAnchor(reach, W, cxT, cyT);
    const p = concatPaths(grid, [far.a, via, opp.a]);
    tracks = [[...hold(p[0], 0.5), ...sample(p), ...hold(p[p.length - 1], 1)]];
    notes.push(`salle ${far.id} → centre (${via.x},${via.y}) → salle ${opp.id}, ${p.length - 1} pas`);
  } else if (id === 'S3') {
    // tour : toutes les salles par angle croissant autour du centre, depuis la salle la plus proche du spawn
    const sorted = [...rooms].sort((a, b) => angle(a.a.x + 1, a.a.y + 1) - angle(b.a.x + 1, b.a.y + 1));
    const start = sorted.reduce((bi, r, i) => Math.hypot(r.a.x - spawn.x, r.a.y - spawn.y) < Math.hypot(sorted[bi].a.x - spawn.x, sorted[bi].a.y - spawn.y) ? i : bi, 0);
    const order = [...sorted.slice(start), ...sorted.slice(0, start)];
    const p = concatPaths(grid, [spawn, ...order.map(r => r.a), order[0].a]);
    tracks = [[...hold(p[0], 0.5), ...sample(p), ...hold(p[p.length - 1], 1)]];
    notes.push(`tour des ${order.length} salles (${order.map(r => r.id).join(' → ')}), ${p.length - 1} pas`);
  } else {
    // S4 : quatre héros, tours de jeu (6 pas chacun, à tour de rôle), dispersion vers 4 salles puis regroupement
    const used = new Set<number>();
    const starts: Point[] = [];
    for (let i = 0; i < 4; i++) {
      const a = nearestAnchor(reach, W, spawn.x + 1 + (i % 2) * 2, spawn.y + 1 + Math.floor(i / 2) * 2, used);
      starts.push(a);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) used.add((a.y + dy) * W + a.x + dx);
    }
    // 4 salles les plus dispersées (glouton : la plus loin du spawn, puis la plus loin des choisies)
    const pick: typeof rooms = [];
    const cand = rooms.filter(r => Math.hypot(r.a.x - spawn.x, r.a.y - spawn.y) > 6 && Math.hypot(r.a.x - goal.x, r.a.y - goal.y) > 3);
    while (pick.length < 4 && cand.length) {
      cand.sort((a, b) => minD(b.a, pick, spawn) - minD(a.a, pick, spawn));
      pick.push(cand.shift()!);
    }
    const ends: Point[] = [];
    const used2 = new Set<number>();
    for (let i = 0; i < 4; i++) {
      const a = nearestAnchor(reach, W, goal.x + 1 + ((i % 2) * 2 - 1), goal.y + 1 + (Math.floor(i / 2) * 2 - 1), used2);
      ends.push(a);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) used2.add((a.y + dy) * W + a.x + dx);
    }
    const paths = starts.map((s, i) => concatPaths(grid, [s, pick[i % pick.length].a, ends[i]]));
    notes.push(`4 héros vers les salles ${pick.map(r => r.id).join(', ')} puis l'objectif ; tours de 6 pas, 0,3 s entre deux tours`);
    const cur = paths.map(() => 0);
    const pos = starts.map(s => ({ ...s }));
    tracks = [[], [], [], []];
    const push = (act: number, n: number, mover?: { i: number; pts: { x: number; y: number }[] }) => {
      for (let f = 0; f < n; f++) {
        for (let h = 0; h < 4; h++) tracks[h].push(mover && mover.i === h ? mover.pts[f] : { ...pos[h] });
        active.push(act);
      }
    };
    push(0, Math.round(0.5 / DT));
    while (cur.some((c, i) => c < paths[i].length - 1)) {
      for (let h = 0; h < 4; h++) {
        if (cur[h] >= paths[h].length - 1) continue;
        const seg = paths[h].slice(cur[h], Math.min(paths[h].length, cur[h] + 7));
        const pts = sample(seg);
        push(h, pts.length, { i: h, pts });
        cur[h] += seg.length - 1;
        pos[h] = { ...paths[h][cur[h]] };
        push(h, Math.round(0.3 / DT));
      }
    }
    push(active[active.length - 1], Math.round(1 / DT));
  }
  const n = Math.max(...tracks.map(t => t.length));
  if (active.length === 0) active = new Array(n).fill(0);
  const frames = Array.from({ length: n }, (_, f) => ({ pos: tracks.map(t => t[Math.min(f, t.length - 1)]), active: active[f] }));
  let minCenterDist = Infinity;
  for (const fr of frames) for (const p of fr.pos) minCenterDist = Math.min(minCenterDist, Math.hypot(p.x + 1 - cxT, p.y + 1 - cyT));
  return { id, heroes: tracks.length, frames, minCenterDist, notes };
}

function angDelta(a: number, b: number): number { let d = a - b; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; }
function minD(p: Point, pick: { a: Point }[], spawn: Point): number {
  const ds = [Math.hypot(p.x - spawn.x, p.y - spawn.y), ...pick.map(q => Math.hypot(p.x - q.a.x, p.y - q.a.y))];
  return Math.min(...ds);
}

/** Position monde (base au sol, centre de l'empreinte 2×2) d'une ancre fractionnaire. */
export function heroWorld(map: GeneratedMap, p: { x: number; y: number }): V3 {
  const c = footprintCenterWorld(map, p.x, p.y, 2, 2);
  const x0 = Math.floor(p.x), y0 = Math.floor(p.y);
  const x1 = Math.min(map.width - 2, Math.ceil(p.x)), y1 = Math.min(map.height - 2, Math.ceil(p.y));
  const b0 = footprintBaseY(map, x0, y0, 2, 2, SURFACE), b1 = footprintBaseY(map, x1, y1, 2, 2, SURFACE);
  const u = Math.max(p.x - x0, p.y - y0);
  return { x: c.x, y: b0 + (b1 - b0) * u, z: c.z };
}

/** Cote moyenne du sol (cadrage « entier »). */
export function meanGround(map: GeneratedMap): number {
  let s = 0;
  for (let y = 0; y < map.height; y += 2) for (let x = 0; x < map.width; x += 2) s += footprintBaseY(map, x, y, 1, 1, SURFACE);
  return s / (Math.ceil(map.height / 2) * Math.ceil(map.width / 2));
}
