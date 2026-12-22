/**
 * [SPEC-DRS-003] v1.3 — liberté de mouvement à plusieurs héros, contrôlée par le générateur d'architecture (mêmes
 * définitions que la sonde `tools/probes/movement-freedom-measure.ts`) :
 * - goulets (`heroCuts`) : positions des chemins de l'objectif et des sorties, aux abords d'un rectangle, où UN héros
 *   2×2 arrêté coupe l'objectif ou une sortie aux autres ;
 * - capacité (`holdsFourMobile`) : la salle tient 4 héros atteignables, chacun gardant un pas libre.
 *
 * Le générateur compare les positions coupées avant et après l'enceinte (puis les props) d'une salle : une position
 * coupée qui ne l'était pas avant est un goulet créé par la salle (porte de 3 tuiles sur le chemin de l'objectif,
 * mur qui longe un chemin). La franchissabilité examinée est celle de la carte AVANT l'habillage, plus les poses de la
 * salle seule (`roomWalkable`) : le verdict ne dépend pas des autres salles (DET-1). Lecture seule de la carte.
 */
import { NavigationAnalyzer } from '../../navigation/clearance';
import { NavSkeletonBuilder } from '../../navigation/nav-skeleton';
import { footprintCells } from '../geometry';
import { requireKitPiece } from '../kit';
import { ReachabilityGuard } from '../../navigation/reachability';
import type { GeneratedMap, Point } from '../../types';
import type { Rect } from './audit';

const HERO = 2;
const ORTHO: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1]];

/** Abords du rectangle examinés, en tuiles. */
export const CHOKE_MARGIN = 3;

const stoppedBy = (b: Point, x: number, y: number) => Math.abs(b.x - x) < HERO && Math.abs(b.y - y) < HERO;

/** Ancres atteintes depuis le départ, un héros arrêté en `blocker`. */
function reachWith(cl: number[][], start: Point, blocker: Point): Uint8Array {
  const H = cl.length;
  const W = cl[0].length;
  const seen = new Uint8Array(W * H);
  if (cl[start.y][start.x] < HERO || stoppedBy(blocker, start.x, start.y)) return seen;
  const queue = [start.y * W + start.x];
  seen[queue[0]] = 1;
  for (let i = 0; i < queue.length; i++) {
    const k = queue[i];
    const x = k % W;
    const y = (k - x) / W;
    for (const [dx, dy] of ORTHO) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx > W - HERO || ny > H - HERO) continue;
      const nk = ny * W + nx;
      if (seen[nk] || cl[ny][nx] < HERO || stoppedBy(blocker, nx, ny)) continue;
      seen[nk] = 1;
      queue.push(nk);
    }
  }
  return seen;
}

/** Demi-côté de la boîte du contournement local. */
const LOCAL = 3;

/**
 * Raccourci exact : si, dans la boîte de ±`LOCAL` ancres autour du héros arrêté, les ancres libres qui ne le chevauchent
 * pas restent toutes reliées entre elles (sans sortir de la boîte), tout chemin qui passait par lui se reroute dans la
 * boîte : il ne coupe rien, sauf si un but (départ, approche de l'objectif, sortie) est dans la boîte.
 */
function bypassedLocally(cl: number[][], p: Point, goals: readonly Point[]): boolean {
  const H = cl.length;
  const W = cl[0].length;
  const x0 = Math.max(0, p.x - LOCAL);
  const y0 = Math.max(0, p.y - LOCAL);
  const x1 = Math.min(W - HERO, p.x + LOCAL);
  const y1 = Math.min(H - HERO, p.y + LOCAL);
  if (goals.some(g => g.x >= x0 && g.x <= x1 && g.y >= y0 && g.y <= y1)) return false;
  const bw = x1 - x0 + 1;
  const free = (x: number, y: number) => cl[y][x] >= HERO && !stoppedBy(p, x, y);
  const seen = new Uint8Array(bw * (y1 - y0 + 1));
  let total = 0;
  let start = -1;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (free(x, y)) { total++; if (start < 0) start = (y - y0) * bw + (x - x0); }
  if (total === 0) return true;
  const queue = [start];
  seen[start] = 1;
  for (let i = 0; i < queue.length; i++) {
    const k = queue[i];
    const x = x0 + (k % bw);
    const y = y0 + Math.floor(k / bw);
    for (const [dx, dy] of ORTHO) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < x0 || ny < y0 || nx > x1 || ny > y1) continue;
      const nk = (ny - y0) * bw + (nx - x0);
      if (seen[nk] || !free(nx, ny)) continue;
      seen[nk] = 1;
      queue.push(nk);
    }
  }
  return queue.length === total;
}

/**
 * Positions (indices y·W + x d'ancre) des chemins départ → objectif et départ → sorties, à `CHOKE_MARGIN` tuiles au
 * plus du rectangle, où un héros arrêté coupe l'objectif ou une sortie ; les positions au départ ou au pied d'une
 * sortie ne comptent pas (comme dans la sonde).
 */
export function heroCuts(map: GeneratedMap, rect: Rect, walkable: boolean[][]): Set<number> {
  const W = map.width;
  const H = map.height;
  const cl = NavigationAnalyzer.computeClearanceField(walkable);
  const dist = NavSkeletonBuilder.distances(cl, map.heroSpawn);
  const approaches = ReachabilityGuard.objectiveApproaches(map.objective, HERO, W, H);
  const paths = [NavSkeletonBuilder.pathTo(cl, dist, approaches), ...map.exits.map(e => NavSkeletonBuilder.pathTo(cl, dist, [e.anchor]))];
  const m = CHOKE_MARGIN;
  const positions = new Map<number, Point>();
  for (const p of paths.flat()) {
    if (p.x + 1 < rect.x0 - m || p.x > rect.x1 + m || p.y + 1 < rect.y0 - m || p.y > rect.y1 + m) continue;
    positions.set(p.y * W + p.x, p);
  }
  const spawn = map.heroSpawn;
  const goals = [spawn, ...approaches, ...map.exits.map(e => e.anchor)];
  const out = new Set<number>();
  for (const [k, p] of positions) {
    if (stoppedBy(p, spawn.x, spawn.y) || map.exits.some(e => stoppedBy(p, e.anchor.x, e.anchor.y))) continue;
    if (bypassedLocally(cl, p, goals)) continue;
    const seen = reachWith(cl, spawn, p);
    const objOk = approaches.some(g => seen[g.y * W + g.x] === 1);
    const exitsOk = map.exits.every(e => seen[e.anchor.y * W + e.anchor.x] === 1);
    if (!objOk || !exitsOk) out.add(k);
  }
  return out;
}

/**
 * Franchissabilité de la carte avant l'habillage (`base`), plus les poses de la salle `roomId` : cellules bloquées
 * infranchissables, cellules libres selon la carte courante (un prop du semis dégagé par la pose).
 */
export function roomWalkable(map: GeneratedMap, base: readonly (readonly boolean[])[], roomId: number): boolean[][] {
  const walk = base.map(r => [...r]);
  for (const p of map.placements) {
    if (p.roomId !== roomId) continue;
    for (const c of footprintCells(requireKitPiece(p.pieceId), p)) walk[c.y][c.x] = c.cell === 1 ? false : map.tiles[c.y][c.x].walkable;
  }
  return walk;
}

/** Positions coupées dans `after` qui ne l'étaient pas dans `before`. */
export const newCuts = (before: ReadonlySet<number>, after: ReadonlySet<number>) => [...after].filter(k => !before.has(k));

/**
 * v1.3 — la salle tient-elle 4 héros 2×2 atteignables depuis le départ, chacun gardant un pas libre ? (même mesure que
 * la sonde de liberté de mouvement : empilement glouton d'empreintes disjointes entièrement dans la salle, puis
 * recherche bornée de 4 positions mobiles), sur la franchissabilité `walkable`.
 */
export function holdsFourMobile(map: GeneratedMap, cells: ReadonlySet<number>, walkable: boolean[][]): boolean {
  const W = map.width;
  const H = map.height;
  const cl = NavigationAnalyzer.computeClearanceField(walkable);
  const dist = NavSkeletonBuilder.distances(cl, map.heroSpawn);
  const anchors: Point[] = [];
  for (const k of [...cells].sort((a, b) => a - b)) {
    const x = k % W;
    const y = (k - x) / W;
    if (x > W - HERO || y > H - HERO || cl[y][x] < HERO || dist[k] < 0) continue;
    if (cells.has(k + 1) && cells.has(k + W) && cells.has(k + W + 1)) anchors.push({ x, y });
  }
  const packing: Point[] = [];
  for (const a of anchors) if (!packing.some(b => stoppedBy(b, a.x, a.y))) packing.push(a);
  const mobile = (heroes: Point[]) => heroes.every((h, i) => ORTHO.some(([dx, dy]) => {
    const nx = h.x + dx;
    const ny = h.y + dy;
    return nx >= 0 && ny >= 0 && nx <= W - HERO && ny <= H - HERO && cl[ny][nx] >= HERO && !heroes.some((o, j) => j !== i && stoppedBy(o, nx, ny));
  }));
  const n = packing.length;
  let tried = 0;
  for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) for (let c = b + 1; c < n; c++) for (let d = c + 1; d < n; d++) {
    if (++tried > 20_000) return false;
    if (mobile([packing[a], packing[b], packing[c], packing[d]])) return true;
  }
  return false;
}
