/**
 * [SPEC-DRS-003] Oracle du générateur d'architecture : mesures pures sur une carte habillée.
 *
 * N'utilise que la carte, ses poses et le manifeste du kit (jamais le générateur) : sert aux témoins
 * (`architecture.test.ts`) et à la sonde (`tools/probes/architecture-report.ts`).
 */
import { NavigationAnalyzer } from '../../navigation/clearance';
import { BORDER_COLUMNS, RESERVED } from '../../navigation/nav-skeleton';
import type { Corridor, FunctionalRoom, GeneratedMap, Point, PropType } from '../../types';
import { footprintCells, rotatedSize } from '../geometry';
import { isTerminalPiece, kitPiece, socketsMate } from '../kit';
import { OCCLUSION_PROTECTED } from '../session';
import { shadowTiles } from '../occlusion';
import type { PieceDef, Placement } from '../types';

export type Side = 'n' | 'e' | 's' | 'w';
const SIDES: Side[] = ['n', 'e', 's', 'w'];
const OPPOSITE: Record<Side, Side> = { n: 's', e: 'w', s: 'n', w: 'e' };
const ORTHO: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1]];

/** Anciens props thématiques de `props.ts`, remplacés par le kit dans une salle habillée. */
export const OLD_THEMED_PROPS: readonly PropType[] = [
  'RUIN_COLUMN', 'MONSTER_BARRICADE', 'MONSTER_TOTEM', 'BARREL', 'CRATE', 'TREASURE_CHEST', 'RUNIC_ALTAR'
];

/** Salles à thème fort (critère A2). */
export const STRONG_THEME_POIS = ['ROOM_MONSTER_LAIR', 'ROOM_TREASURE_VAULT', 'ROOM_ANCIENT_SANCTUARY', 'ROOM_WORKSHOP_CAMP'] as const;

export const def = (p: Pick<Placement, 'pieceId'>): PieceDef => {
  const d = kitPiece(p.pieceId);
  if (!d) throw new Error(`pièce de kit inconnue : ${p.pieceId}`);
  return d;
};

/** Pièce de mur au sens des chaînes : rôle `wall`, `corner` ou `post`. */
export const isWallPiece = (d: PieceDef) => d.tags.includes('wall') || d.tags.includes('corner') || d.tags.includes('post');
export const isAnchorPiece = (d: PieceDef) => d.tags.includes('anchor');
/** Prop bloquant (critère A3) : rôle `prop`, au moins une cellule bloquée. */
export const isBlockingProp = (d: PieceDef) => d.tags.includes('prop') && d.pathMask.includes(1);

/** Sockets après rotation (quarts de tour horaires : le nord passe à l'est). */
export function rotatedSockets(d: PieceDef, rot: number): Record<Side, string> {
  const out = {} as Record<Side, string>;
  SIDES.forEach((side, i) => { out[side] = d.sockets[SIDES[(i - (rot % 4) + 4) % 4]]; });
  return out;
}

/** Tuiles en face d'une arête de l'empreinte tournée. */
export function facingTiles(d: PieceDef, p: Placement, side: Side): Point[] {
  const { w, h } = rotatedSize(d, p.rot);
  const out: Point[] = [];
  if (side === 'n' || side === 's') for (let i = 0; i < w; i++) out.push({ x: p.x + i, y: side === 'n' ? p.y - 1 : p.y + h });
  else for (let j = 0; j < h; j++) out.push({ x: side === 'w' ? p.x - 1 : p.x + w, y: p.y + j });
  return out;
}

/** Infranchissable par le terrain seul (hors carte compris) : falaise, eau profonde, lave. */
export function terrainBlocked(map: GeneratedMap, x: number, y: number): boolean {
  const t = map.tiles[y]?.[x];
  if (!t) return true;
  return t.isCliff || t.fluid === 'LAVA' || (t.isWater && !t.isShallowWater);
}

/** Index de la pose dont l'empreinte couvre chaque tuile (-1 sinon). */
export function footprintOwner(map: GeneratedMap): Int32Array {
  const owner = new Int32Array(map.width * map.height).fill(-1);
  map.placements.forEach((p, i) => {
    for (const c of footprintCells(def(p), p)) owner[c.y * map.width + c.x] = i;
  });
  return owner;
}

export interface Orphan { index: number; pieceId: string; side: Side; x: number; y: number }

/**
 * A4 (OBJ-2, OBJ-3) : arêtes à socket non `none` d'une pièce de mur sans partenaire. Partenaire = pièce
 * en face dont l'arête opposée se raccorde (`socketsMate`) ; sont permises une pièce terminale
 * (`isTerminalPiece`) et une tuile en face infranchissable par le terrain ou hors carte.
 */
export function orphanSockets(map: GeneratedMap): Orphan[] {
  const owner = footprintOwner(map);
  const out: Orphan[] = [];
  map.placements.forEach((p, i) => {
    const d = def(p);
    if (!isWallPiece(d) || isTerminalPiece(d)) return;
    const sockets = rotatedSockets(d, p.rot);
    for (const side of SIDES) {
      if (sockets[side] === 'none') continue;
      for (const t of facingTiles(d, p, side)) {
        if (terrainBlocked(map, t.x, t.y)) continue;
        const j = owner[t.y * map.width + t.x];
        const q = j >= 0 ? map.placements[j] : null;
        if (q && socketsMate(sockets[side], rotatedSockets(def(q), q.rot)[OPPOSITE[side]])) continue;
        out.push({ index: i, pieceId: p.pieceId, side, x: t.x, y: t.y });
      }
    }
  });
  return out;
}

/** Deux poses de mur se raccordent si l'une est en face de l'autre par des arêtes appariées. */
function mated(map: GeneratedMap, a: Placement, b: Placement): boolean {
  const da = def(a);
  const db = def(b);
  const sa = rotatedSockets(da, a.rot);
  const sb = rotatedSockets(db, b.rot);
  const cellsB = new Set(footprintCells(db, b).map(c => c.y * map.width + c.x));
  return SIDES.some(side =>
    socketsMate(sa[side], sb[OPPOSITE[side]]) && facingTiles(da, a, side).some(t => cellsB.has(t.y * map.width + t.x))
  );
}

/** A3 : chaînes de mur (pièces wall / corner / post reliées par raccord), longueur en tuiles. */
export function wallChains(map: GeneratedMap): { roomId: number | undefined; tiles: number; pieces: number }[] {
  const owner = footprintOwner(map);
  const walls = map.placements.map((p, i) => ({ p, i })).filter(({ p }) => isWallPiece(def(p)));
  const parent = new Map<number, number>(walls.map(({ i }) => [i, i]));
  const find = (i: number): number => { while (parent.get(i)! !== i) i = parent.get(i)!; return i; };
  for (const { p, i } of walls) {
    const d = def(p);
    for (const side of SIDES) {
      for (const t of facingTiles(d, p, side)) {
        const j = owner[t.y * map.width + t.x] ?? -1;
        if (j < 0 || j === i || !parent.has(j)) continue;
        if (mated(map, p, map.placements[j]) || mated(map, map.placements[j], p)) parent.set(find(i), find(j));
      }
    }
  }
  const chains = new Map<number, { roomId: number | undefined; tiles: number; pieces: number }>();
  for (const { p, i } of walls) {
    const r = find(i);
    const c = chains.get(r) ?? { roomId: p.roomId, tiles: 0, pieces: 0 };
    c.tiles += footprintCells(def(p), p).length;
    c.pieces++;
    chains.set(r, c);
  }
  return [...chains.values()];
}

// -------------------------------------------------------------------------------------------
// Ligne d'enceinte (v1.1) : rectangle de la salle, partagé par le générateur et l'oracle
// -------------------------------------------------------------------------------------------

export interface Rect { x0: number; y0: number; x1: number; y1: number }

/** Décalage maximal de chaque côté du rectangle autour de la ligne par défaut (boîte englobante + 1). */
export const RECT_SHIFT = 2;

/**
 * Rectangle de l'enceinte (v1.2) : parmi les rectangles dont chaque côté se décale de −2 à +2 tuiles autour de
 * la boîte englobante des cellules de la salle élargie d'une tuile (rognés à la carte et à la bande réservée des
 * bords, intérieur d'au moins 5×5 contenant le centre de la salle et au moins 70 % de ses cellules), celui qui
 * se FERME le mieux :
 *  1. le moins de tuiles de ligne forcément ouvertes (`lineCost` : tuile marchable réservée, d'une autre salle ou,
 *     v1.3, d'eau peu profonde, et 3 tuiles par traversée d'un couloir non réservé, la porte qu'il y faudra) ;
 *  2. à égalité, la plus grande longueur murable ;
 *  3. puis le plus proche de la ligne par défaut, puis l'ordre d'énumération.
 * v1.3 : parmi les `RECT_POCKET_CANDIDATES` premiers dans cet ordre, le premier dont la ligne murée n'isole pas plus de
 * `RECT_POCKET_MAX` ancres (`pocketAnchors`) ; à défaut, le premier.
 * Un côté sur du terrain infranchissable ne coûte rien (il compte comme fermé). Le choix lit la carte AVANT
 * l'habillage (cellules, réservations, terrain et, v1.3, semis) ; sur une carte habillée, l'oracle relit le rectangle
 * retenu dans le compte rendu (`architecture.rooms[].rect`). Mis en cache par carte (clé : le tableau `reserved`,
 * propre à chaque passe) et par salle.
 */
export function enclosureRect(map: GeneratedMap, room: FunctionalRoom): Rect {
  // v1.3 : sur une carte habillée, le rectangle retenu par le générateur (compte rendu d'architecture).
  const stored = map.architecture?.rooms.find(r => r.id === room.id)?.rect;
  if (stored) return stored;
  let cache = RECT_CACHE.get(map.reserved);
  if (!cache) { cache = new Map(); RECT_CACHE.set(map.reserved, cache); }
  let r = cache.get(room.id);
  if (!r) { r = chooseRect(map, room).rect; cache.set(room.id, r); }
  return r;
}

const RECT_CACHE = new WeakMap<object, Map<number, Rect>>();

export interface RectChoice {
  rect: Rect;
  /** Tuiles de ligne forcément ouvertes (critère 1). */
  open: number;
  /** Tuiles murables. */
  wallable: number;
  /** Tuiles de terrain infranchissable. */
  terrain: number;
  /** Tuiles de la ligne. */
  perimeter: number;
}

/** Évalue une ligne : tuiles forcément ouvertes, murables, terrain (voir `enclosureRect`). */
export function lineCost(map: GeneratedMap, room: FunctionalRoom, r: Rect): RectChoice {
  const W = map.width;
  const cells = staticCells(map);
  const line = rectPerimeter(W, r);
  let open = 0;
  let wallable = 0;
  let terrain = 0;
  const corridorRuns: number[] = [];
  let run = 0;
  const flush = () => { if (run > 0) corridorRuns.push(run); run = 0; };
  for (const t of line) {
    if (terrainBlocked(map, t.x, t.y)) { terrain++; flush(); continue; }
    const tile = map.tiles[t.y][t.x];
    const other = cells.rooms.has(t.k) && tile.roomId !== room.id;
    // v1.3 : l'eau peu profonde (gué, berge noyée) ne porte pas de mur : forcément ouverte.
    if (map.reserved[t.y][t.x] !== 0 || other || tile.isWater || tile.fluid !== 'NONE') { open++; flush(); continue; }
    if (cells.corridors.has(t.k)) run++;
    else flush();
    wallable++;
  }
  flush();
  for (const n of corridorRuns) { const d = Math.min(3, n); open += d; wallable -= d; }
  return { rect: r, open, wallable, terrain, perimeter: line.length };
}

/** Tuiles libres de l'intérieur exigées pour l'ancre et ses dépendances (et près de l'objectif s'il est dans la salle). */
export const RECT_MIN_FREE = 16;
export const RECT_MIN_FREE_NEAR_OBJECTIVE = 12;

/**
 * L'intérieur du rectangle laisse-t-il la place de l'ancre et de ses dépendances ? Au moins `RECT_MIN_FREE` tuiles
 * libres (ni réservées, ni d'une autre salle ou d'un couloir, ni terrain) ; si l'objectif est dans la salle, au moins
 * `RECT_MIN_FREE_NEAR_OBJECTIVE` d'entre elles à 4 tuiles au plus de son liseré (règle d'ancre `objective`).
 */
function roomForAnchors(map: GeneratedMap, room: FunctionalRoom, r: Rect): boolean {
  const W = map.width;
  const cells = staticCells(map);
  const o = map.objective;
  const own = new Set(room.cells.map(c => c.y * W + c.x));
  const hasObjective = own.has((o.y + 1) * W + o.x + 1);
  let free = 0;
  let near = 0;
  for (let y = r.y0 + 1; y < r.y1; y++) for (let x = r.x0 + 1; x < r.x1; x++) {
    const k = y * W + x;
    if (map.reserved[y][x] !== 0 || terrainBlocked(map, x, y) || cells.corridors.has(k) || (cells.rooms.has(k) && !own.has(k))) continue;
    free++;
    if (Math.max(o.x - 1 - x, 0, x - (o.x + o.width), o.y - 1 - y, y - (o.y + o.height)) <= 4) near++;
  }
  return free >= RECT_MIN_FREE && (!hasObjective || near >= RECT_MIN_FREE_NEAR_OBJECTIVE);
}

/**
 * v1.3 — ancres 2×2 atteignables depuis le départ que la ligne, murée partout où elle peut l'être, isolerait (recoin
 * entre le mur et le terrain infranchissable, le semis ou le bord de la carte, que le moteur refuserait de fermer au-delà
 * de sa tolérance). Lit la carte telle qu'elle est au moment du choix, AVANT l'habillage : terrain, semis, réservations,
 * cellules, départ. Les tuiles de couloir, d'eau, réservées et d'autres salles restent ouvertes (une porte y ira ou rien
 * n'y sera bâti).
 */
export function pocketAnchors(map: GeneratedMap, room: FunctionalRoom, r: Rect): number {
  const W = map.width;
  const cells = staticCells(map);
  const { free, reach: base } = openGround(map);
  const tiles = free.slice();
  for (const t of rectPerimeter(W, r)) {
    if (!free[t.k]) continue;
    const tile = map.tiles[t.y][t.x];
    const other = cells.rooms.has(t.k) && tile.roomId !== room.id;
    if (map.reserved[t.y][t.x] !== 0 || other || tile.isWater || tile.fluid !== 'NONE' || cells.corridors.has(t.k)) continue;
    tiles[t.k] = 0;
  }
  const reach = anchorReach(map, tiles);
  let lost = 0;
  for (let k = 0; k < W * map.height; k++) {
    if (base[k] && !reach[k] && tiles[k] && tiles[k + 1] && tiles[k + W] && tiles[k + W + 1]) lost++;
  }
  return lost;
}

/** Tuiles libres (terrain et semis) et ancres atteignables depuis le départ avant toute ligne (cache par carte). */
const OPEN_GROUND = new WeakMap<object, { free: Uint8Array; reach: Uint8Array }>();
function openGround(map: GeneratedMap): { free: Uint8Array; reach: Uint8Array } {
  let g = OPEN_GROUND.get(map.reserved);
  if (!g) {
    const W = map.width;
    const free = new Uint8Array(W * map.height);
    for (let y = 0; y < map.height; y++) for (let x = 0; x < W; x++) free[y * W + x] = map.tiles[y][x].walkable && !terrainBlocked(map, x, y) ? 1 : 0;
    g = { free, reach: anchorReach(map, free) };
    OPEN_GROUND.set(map.reserved, g);
  }
  return g;
}

/** BFS orthogonal d'ancres 2×2 depuis le départ sur les tuiles libres `free`. */
function anchorReach(map: GeneratedMap, free: Uint8Array): Uint8Array {
  const W = map.width;
  const H = map.height;
  const valid = (x: number, y: number) => {
    if (x < 0 || y < 0 || x > W - 2 || y > H - 2) return false;
    const k = y * W + x;
    return free[k] === 1 && free[k + 1] === 1 && free[k + W] === 1 && free[k + W + 1] === 1;
  };
  const seen = new Uint8Array(W * H);
  const s = map.heroSpawn;
  if (!valid(s.x, s.y)) return seen;
  const queue = new Int32Array(W * H);
  let n = 0;
  queue[n++] = s.y * W + s.x;
  seen[queue[0]] = 1;
  for (let i = 0; i < n; i++) {
    const k = queue[i];
    const x = k % W;
    const y = (k - x) / W;
    for (const [dx, dy] of ORTHO) {
      const nx = x + dx;
      const ny = y + dy;
      if (!valid(nx, ny) || seen[ny * W + nx]) continue;
      seen[ny * W + nx] = 1;
      queue[n++] = ny * W + nx;
    }
  }
  return seen;
}

/** v1.3 — recoin toléré au choix du rectangle (ancres isolées par la ligne murée), comme le moteur (`POCKET_TOLERANCE`). */
export const RECT_POCKET_MAX = 8;
/** v1.3 — rectangles candidats, dans l'ordre de préférence, dont on vérifie les recoins. */
export const RECT_POCKET_CANDIDATES = 12;

const better = (a: { c: RectChoice; dist: number }, b: { c: RectChoice; dist: number }) =>
  a.c.open - b.c.open || b.c.wallable - a.c.wallable || a.dist - b.dist;

/** Choix du rectangle (voir `enclosureRect`), avec son évaluation (cache par carte et par salle). */
export function chooseRect(map: GeneratedMap, room: FunctionalRoom): RectChoice {
  let cache = CHOICE_CACHE.get(map.reserved);
  if (!cache) { cache = new Map(); CHOICE_CACHE.set(map.reserved, cache); }
  let c = cache.get(room.id);
  if (!c) { c = computeRect(map, room); cache.set(room.id, c); }
  return c;
}
const CHOICE_CACHE = new WeakMap<object, Map<number, RectChoice>>();

function computeRect(map: GeneratedMap, room: FunctionalRoom): RectChoice {
  let bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity;
  for (const c of room.cells) {
    if (c.x < bx0) bx0 = c.x;
    if (c.x > bx1) bx1 = c.x;
    if (c.y < by0) by0 = c.y;
    if (c.y > by1) by1 = c.y;
  }
  const clip = (x0: number, y0: number, x1: number, y1: number): Rect => ({
    x0: Math.max(BORDER_COLUMNS, x0),
    y0: Math.max(0, y0),
    x1: Math.min(map.width - 1 - BORDER_COLUMNS, x1),
    y1: Math.min(map.height - 1, y1)
  });
  const base = clip(bx0 - 1, by0 - 1, bx1 + 1, by1 + 1);
  const S = RECT_SHIFT;
  const seen = new Set<string>();
  const all: { c: RectChoice; dist: number }[] = [];
  for (let a = -S; a <= S; a++) for (let b = -S; b <= S; b++) for (let c = -S; c <= S; c++) for (let d = -S; d <= S; d++) {
    // Décalage positif = vers l'extérieur.
    const r = clip(bx0 - 1 - a, by0 - 1 - b, bx1 + 1 + c, by1 + 1 + d);
    const key = `${r.x0},${r.y0},${r.x1},${r.y1}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (r.x1 - r.x0 - 1 < 5 || r.y1 - r.y0 - 1 < 5) continue;
    if (room.centerX <= r.x0 || room.centerX >= r.x1 || room.centerY <= r.y0 || room.centerY >= r.y1) continue;
    const kept = room.cells.filter(p => p.x >= r.x0 && p.x <= r.x1 && p.y >= r.y0 && p.y <= r.y1).length;
    if (kept < 0.7 * room.cells.length) continue;
    if (!roomForAnchors(map, room, r)) continue;
    const dist = Math.abs(r.x0 - base.x0) + Math.abs(r.y0 - base.y0) + Math.abs(r.x1 - base.x1) + Math.abs(r.y1 - base.y1);
    all.push({ c: lineCost(map, room, r), dist });
  }
  if (all.length === 0) return lineCost(map, room, base);
  // Ordre d'énumération conservé à égalité (tri stable).
  all.sort(better);
  // v1.3 : parmi les meilleurs, le premier dont la ligne murée n'isole pas de recoin (le moteur y refuserait le mur).
  for (const cand of all.slice(0, RECT_POCKET_CANDIDATES)) {
    if (pocketAnchors(map, room, cand.c.rect) <= RECT_POCKET_MAX) return cand.c;
  }
  return all[0].c;
}

/** Cellules de salles et de couloirs, mises en cache par carte (elles ne changent pas après la topologie). */
const STATIC_CELLS = new WeakMap<object, { rooms: Set<number>; corridors: Set<number> }>();
function staticCells(map: GeneratedMap): { rooms: Set<number>; corridors: Set<number> } {
  let c = STATIC_CELLS.get(map.rooms);
  if (!c) { c = roomAndCorridorCells(map); STATIC_CELLS.set(map.rooms, c); }
  return c;
}

export interface LineTile extends Point {
  /** Indice y·W + x. */
  k: number;
  /** Côtés du rectangle qui passent par la tuile (deux pour un angle). */
  sides: Side[];
  corner: boolean;
}

/** Tuiles du pourtour du rectangle, dans le sens horaire à partir de l'angle nord-ouest. */
export function rectPerimeter(W: number, r: Rect): LineTile[] {
  const out: LineTile[] = [];
  const push = (x: number, y: number) => {
    const sides: Side[] = [];
    if (y === r.y0) sides.push('n');
    if (x === r.x1) sides.push('e');
    if (y === r.y1) sides.push('s');
    if (x === r.x0) sides.push('w');
    out.push({ x, y, k: y * W + x, sides, corner: sides.length === 2 });
  };
  for (let x = r.x0; x <= r.x1; x++) push(x, r.y0);
  for (let y = r.y0 + 1; y <= r.y1; y++) push(r.x1, y);
  for (let x = r.x1 - 1; x >= r.x0; x--) push(x, r.y1);
  for (let y = r.y1 - 1; y > r.y0; y--) push(r.x0, y);
  return out;
}

export const enclosureLine = (map: GeneratedMap, room: FunctionalRoom) => rectPerimeter(map.width, enclosureRect(map, room));

/** Cellules de toutes les salles et de tous les couloirs (indices y·W + x). */
export function roomAndCorridorCells(map: GeneratedMap): { rooms: Set<number>; corridors: Set<number> } {
  const W = map.width;
  return {
    rooms: new Set(map.rooms.flatMap(r => r.cells.map(c => c.y * W + c.x))),
    corridors: new Set(map.corridors.flatMap(c => c.cells.map(p => p.y * W + p.x)))
  };
}

/**
 * Tuiles de la ligne qui peuvent porter un mur : ni réservées, ni infranchissables par le terrain, ni
 * cellule d'une salle ou d'un couloir (une embouchure ou un couloir qui croise la ligne est une porte).
 */
export function coverableLine(map: GeneratedMap, room: FunctionalRoom, cells = roomAndCorridorCells(map)): LineTile[] {
  return enclosureLine(map, room).filter(t =>
    map.reserved[t.y][t.x] === 0 && !terrainBlocked(map, t.x, t.y) && !cells.rooms.has(t.k) && !cells.corridors.has(t.k));
}

/** A3 : part de la ligne d'enceinte couvrable que couvrent les pièces de mur de la salle. */
export function enclosureCoverage(map: GeneratedMap, room: FunctionalRoom): number {
  const line = coverableLine(map, room);
  if (line.length === 0) return 0;
  const covered = new Set<number>();
  for (const p of map.placements) {
    if (p.roomId !== room.id || !isWallPiece(def(p))) continue;
    for (const c of footprintCells(def(p), p)) covered.add(c.y * map.width + c.x);
  }
  return line.filter(t => covered.has(t.k)).length / line.length;
}

/** Pièces de mur d'une salle. */
export const roomWalls = (map: GeneratedMap, roomId: number) => map.placements.filter(p => p.roomId === roomId && isWallPiece(def(p)));

/**
 * B1 : chaque pièce de mur de la salle est sur un côté du rectangle (toutes ses cellules ont le x d'un
 * côté vertical ou le y d'un côté horizontal). Renvoie les poses hors ligne.
 */
export function offRectWalls(map: GeneratedMap, room: FunctionalRoom): Placement[] {
  const r = enclosureRect(map, room);
  return roomWalls(map, room.id).filter(p => !footprintCells(def(p), p).every(c => c.x === r.x0 || c.x === r.x1 || c.y === r.y0 || c.y === r.y1));
}

/** B1 : vrais angles d'une salle (pièces `corner`). */
export const cornerCount = (map: GeneratedMap, roomId: number) => roomWalls(map, roomId).filter(p => def(p).tags.includes('corner')).length;

/** B1 : poteaux ordinaires (rôle `post` sans `gate-post`). */
export const isOrdinaryPost = (d: PieceDef) => d.tags.includes('post') && !d.tags.includes('gate-post');
export const isGatePost = (d: PieceDef) => d.tags.includes('gate-post');

/**
 * B1 : tronçons droits — sur chaque côté du rectangle d'une salle, suites maximales de tuiles consécutives
 * couvertes par les pièces de mur de la salle ; longueur en tuiles (un angle compte pour ses deux côtés).
 * Un angle seul sur un côté n'est pas un tronçon de ce côté : c'est l'extrémité du tronçon perpendiculaire.
 */
export function straightRuns(map: GeneratedMap, room: FunctionalRoom): number[] {
  const W = map.width;
  const covered = new Set<number>();
  for (const p of roomWalls(map, room.id)) for (const c of footprintCells(def(p), p)) covered.add(c.y * W + c.x);
  if (covered.size === 0) return [];
  const r = enclosureRect(map, room);
  const sides: Point[][] = [
    Array.from({ length: r.x1 - r.x0 + 1 }, (_, i) => ({ x: r.x0 + i, y: r.y0 })),
    Array.from({ length: r.x1 - r.x0 + 1 }, (_, i) => ({ x: r.x0 + i, y: r.y1 })),
    Array.from({ length: r.y1 - r.y0 + 1 }, (_, i) => ({ x: r.x0, y: r.y0 + i })),
    Array.from({ length: r.y1 - r.y0 + 1 }, (_, i) => ({ x: r.x1, y: r.y0 + i }))
  ];
  const isCorner = (t: Point) => (t.x === r.x0 || t.x === r.x1) && (t.y === r.y0 || t.y === r.y1);
  const runs: number[] = [];
  for (const side of sides) {
    let run: Point[] = [];
    const flush = () => { if (run.length > 1 || (run.length === 1 && !isCorner(run[0]))) runs.push(run.length); run = []; };
    for (const t of side) {
      if (covered.has(t.y * W + t.x)) run.push(t);
      else flush();
    }
    flush();
  }
  return runs;
}

export const hasEnclosure = (map: GeneratedMap, room: FunctionalRoom) =>
  map.placements.some(p => p.roomId === room.id && isWallPiece(def(p)));

/** A3 : au moins une ancre dont la moitié au moins de l'empreinte est dans la salle. */
export function anchorsInRoom(map: GeneratedMap, room: FunctionalRoom): number {
  const cells = new Set(room.cells.map(c => c.y * map.width + c.x));
  return map.placements.filter(p => {
    if (p.roomId !== room.id || !isAnchorPiece(def(p))) return false;
    const fp = footprintCells(def(p), p);
    return fp.filter(c => cells.has(c.y * map.width + c.x)).length * 2 >= fp.length;
  }).length;
}

/** A3 : props bloquants, et ceux qui touchent (4-voisinage) un mur, une ancre ou un autre prop. */
export function propClustering(map: GeneratedMap): { blocking: number; touching: number } {
  const owner = footprintOwner(map);
  let blocking = 0;
  let touching = 0;
  map.placements.forEach((p, i) => {
    const d = def(p);
    if (!isBlockingProp(d)) return;
    blocking++;
    const touches = footprintCells(d, p).some(c => ORTHO.some(([dx, dy]) => {
      const x = c.x + dx;
      const y = c.y + dy;
      if (x < 0 || y < 0 || x >= map.width || y >= map.height) return false;
      const j = owner[y * map.width + x];
      if (j < 0 || j === i) return false;
      const q = def(map.placements[j]);
      return isWallPiece(q) || isAnchorPiece(q) || isBlockingProp(q);
    }));
    if (touches) touching++;
  });
  return { blocking, touching };
}

/** A6 : pièces `.tall` de mur dont une cellule est au sud de la ligne au-dessus du centre de leur salle. */
export function tallSouthViolations(map: GeneratedMap): Placement[] {
  return map.placements.filter(p => {
    const d = def(p);
    if (!d.tags.includes('tall') || !isWallPiece(d) || p.roomId === undefined) return false;
    const room = map.rooms.find(r => r.id === p.roomId)!;
    return footprintCells(d, p).some(c => c.y >= room.centerY);
  });
}

/** A6 : pièces de plus de 1,2 dont l'ombre de caméra couvre une tuile protégée. */
export function occlusionViolations(map: GeneratedMap, cap = 1.2): Placement[] {
  return map.placements.filter(p => {
    const d = def(p);
    if (d.height <= cap) return false;
    const shadow = shadowTiles(footprintCells(d, p), d.height, map.width, map.height);
    return shadow.some(t => (map.reserved[t.y][t.x] & OCCLUSION_PROTECTED) !== 0);
  });
}

/** NAV-10 : cellules bloquées posées sur une tuile réservée. */
export function reservedViolations(map: GeneratedMap): Point[] {
  const out: Point[] = [];
  for (const p of map.placements) {
    for (const c of footprintCells(def(p), p)) if (c.cell === 1 && map.reserved[c.y][c.x] !== 0) out.push({ x: c.x, y: c.y });
  }
  return out;
}

/** A9 : anciens props thématiques encore présents sur les cellules d'une salle. */
export function oldPropsInRoom(map: GeneratedMap, room: FunctionalRoom): PropType[] {
  return room.cells.map(c => map.tiles[c.y][c.x].prop).filter((p): p is PropType => p !== null && OLD_THEMED_PROPS.includes(p));
}

// -------------------------------------------------------------------------------------------
// A5 / B2 — portes
// -------------------------------------------------------------------------------------------

/**
 * Ce qui borde une ouverture : poteau de porte ; terrain infranchissable ; semis ; `post` : poteau ordinaire ou
 * module de mur (cadre des portes des ruines, qui n'ont pas de poteau à bannière) ; autre pose.
 */
export type FrameKind = 'gate-post' | 'terrain' | 'nature' | 'post' | 'other';

/** Salles de thème ruine (POI du trésor) : leurs portes sont encadrées de piliers ou de murs cassés. */
export const RUIN_POIS: readonly string[] = ['ROOM_TREASURE_VAULT'];
export const isRuinRoom = (room: Pick<FunctionalRoom, 'poi'>) => RUIN_POIS.includes(room.poi);

/** Cadre de porte accepté : poteau de porte ou terrain ; pour une ruine, aussi un pilier ou un mur. */
export const frameAccepted = (f: FrameKind, ruin: boolean) => f === 'gate-post' || f === 'terrain' || (ruin && f === 'post');
export type EnclosureKind = 'complete' | 'partial' | 'none';

export interface GateCheck {
  roomId: number;
  /** Couloir de la salle jugé ; −1 pour une traversée du squelette hors couloir de la salle. */
  corridorId: number;
  /** Tuiles de l'ouverture sur la ligne d'enceinte (la plus étroite si le couloir croise la ligne plusieurs fois). */
  width: number;
  /** Plus grand côté de la boîte englobante de l'ouverture (≥ 3 : pas une porte en coin). */
  span: number;
  /** Ce qui borde l'ouverture sur la ligne, de chaque côté. */
  frame: FrameKind[];
  /** Tuiles correspondantes (même ordre que `frame`). */
  frameAt: Point[];
  /** Poteaux de porte du cadre qui ne sont pas à la rotation 0 (bannière tournée). */
  turnedPosts: number;
  /** Salle de thème ruine (cadre `post` accepté). */
  ruin: boolean;
  /** Traversée 2×2 par cette porte, sur la carte habillée. */
  crossing: boolean;
  /** Traversée 2×2 par cette porte, poses retirées (la porte existe-t-elle sans habillage ?). */
  crossingWithoutDressing: boolean;
  /**
   * Le couloir ne croise pas la ligne d'enceinte (couloir tout entier dans le rectangle), ou seulement sur un
   * côté non bâti d'une enceinte partielle : largeur et cadre n'y sont pas jugés, la traversée si.
   */
  offEnclosure: boolean;
  ok: boolean;
}

/**
 * Traversée 2×2 de la salle vers ce couloir sans sortir de la salle, de sa couronne et du couloir : BFS
 * d'une ancre entièrement dans la salle vers une ancre sans tuile de salle qui touche le couloir.
 */
function crossingThrough(map: GeneratedMap, clearance: number[][], room: FunctionalRoom, corridor: Corridor): boolean {
  const W = map.width;
  const H = map.height;
  const roomCells = new Set(room.cells.map(c => c.y * W + c.x));
  const corrCells = new Set(corridor.cells.map(c => c.y * W + c.x));
  const rimCells = new Set(room.rim.map(c => c.y * W + c.x));
  const region = (k: number) => roomCells.has(k) || corrCells.has(k) || rimCells.has(k);
  const valid = (x: number, y: number) => {
    if (x < 0 || y < 0 || x > W - 2 || y > H - 2 || clearance[y][x] < 2) return false;
    return [0, 1, W, W + 1].every(o => region(y * W + x + o));
  };
  const inside = (k: number) => [0, 1, W, W + 1].every(o => roomCells.has(k + o));
  const outside = (k: number) => [0, 1, W, W + 1].every(o => !roomCells.has(k + o)) && [0, 1, W, W + 1].some(o => corrCells.has(k + o));
  const seen = new Uint8Array(W * H);
  const queue: number[] = [];
  for (const c of room.cells) {
    const k = c.y * W + c.x;
    if (valid(c.x, c.y) && inside(k)) { seen[k] = 1; queue.push(k); }
  }
  for (let i = 0; i < queue.length; i++) {
    const k = queue[i];
    if (outside(k)) return true;
    const x = k % W;
    const y = (k - x) / W;
    for (const [dx, dy] of ORTHO) {
      const nx = x + dx;
      const ny = y + dy;
      const nk = ny * W + nx;
      if (!valid(nx, ny) || seen[nk]) continue;
      seen[nk] = 1;
      queue.push(nk);
    }
  }
  return false;
}

/** Ouverture sur la ligne : indices des tuiles ouvertes reliées aux graines, et indices qui l'arrêtent. */
export function lineStretch(n: number, seeds: number[], open: (i: number) => boolean): { opening: number[]; stops: number[] } {
  const inOpening = new Set<number>();
  const stops = new Set<number>();
  const stack = seeds.filter(i => open(i));
  stack.forEach(i => inOpening.add(i));
  while (stack.length > 0) {
    const i = stack.pop()!;
    for (const j of [(i + 1) % n, (i - 1 + n) % n]) {
      if (inOpening.has(j)) continue;
      if (open(j)) { inOpening.add(j); stack.push(j); } else stops.add(j);
    }
  }
  return { opening: [...inOpening].sort((a, b) => a - b), stops: [...stops].sort((a, b) => a - b) };
}

/** Composantes d'indices consécutifs (le pourtour est cyclique). */
function cyclicComponents(n: number, idx: number[]): number[][] {
  const set = new Set(idx);
  const seen = new Set<number>();
  const out: number[][] = [];
  for (const i of idx) {
    if (seen.has(i)) continue;
    const comp: number[] = [];
    const stack = [i];
    seen.add(i);
    while (stack.length > 0) {
      const j = stack.pop()!;
      comp.push(j);
      for (const m of [(j + 1) % n, (j - 1 + n) % n]) if (set.has(m) && !seen.has(m)) { seen.add(m); stack.push(m); }
    }
    out.push(comp);
  }
  return out;
}

/**
 * A5 (NAV-9) et B2, sur la ligne d'enceinte (pourtour du rectangle) de chaque salle qui a des murs.
 * Une porte est l'ouverture de la ligne (tuiles marchables sans pose bloquante, reliées le long de la ligne)
 * qui contient une cellule d'un couloir de la salle ; une traversée du squelette (tuile réservée chemin ou
 * spawn) hors de ces ouvertures est jugée aussi (`corridorId` −1). Chaque ouverture fait au moins 3 tuiles,
 * s'étend sur au moins 3 tuiles dans un axe (pas un coin), est bordée de chaque côté par un poteau de porte
 * (`gate-post`, rotation 0) ou par du terrain infranchissable — un poteau ordinaire, un mur, un obstacle du
 * semis ne comptent pas — et laisse passer le héros 2×2 de la salle au couloir. Un couloir que le héros ne
 * franchit pas déjà sans aucune pose (relief, eau) n'est pas une porte : il est compté, pas jugé.
 */
export function gateChecks(
  map: GeneratedMap,
  onlyRoom?: number | ReadonlySet<number>,
  kindOf: (roomId: number) => EnclosureKind = id => map.architecture?.rooms.find(r => r.id === id)?.enclosure ?? 'complete'
): GateCheck[] {
  const W = map.width;
  const owner = footprintOwner(map);
  const blockedByPose = (k: number) => {
    const j = owner[k];
    if (j < 0) return false;
    const p = map.placements[j];
    return footprintCells(def(p), p).some(c => c.cell === 1 && c.y * W + c.x === k);
  };
  const out: GateCheck[] = [];
  const realClearance = map.tiles.map(r => r.map(t => t.clearance));
  let bareClearance: number[][] | null = null;
  const bare = () => (bareClearance ??= NavigationAnalyzer.computeClearanceField(map.tiles.map(r => r.map(t =>
    t.walkable || (blockedByPose(t.y * W + t.x) && !terrainBlocked(map, t.x, t.y))))));
  const wanted = (id: number) => onlyRoom === undefined || (typeof onlyRoom === 'number' ? onlyRoom === id : onlyRoom.has(id));
  for (const room of map.rooms) {
    if (!wanted(room.id) || !hasEnclosure(map, room)) continue;
    const line = enclosureLine(map, room);
    const n = line.length;
    const open = (i: number) => map.tiles[line[i].y][line[i].x].walkable && !blockedByPose(line[i].k);
    const frameOf = (i: number): FrameKind => {
      const t = line[i];
      if (terrainBlocked(map, t.x, t.y)) return 'terrain';
      const j = owner[t.k];
      if (j >= 0 && isGatePost(def(map.placements[j]))) return 'gate-post';
      if (j >= 0 && isWallPiece(def(map.placements[j]))) return 'post';
      if (j < 0 && map.tiles[t.y][t.x].prop !== null && !map.tiles[t.y][t.x].walkable) return 'nature';
      return 'other';
    };
    const partial = kindOf(room.id) === 'partial';
    const ruin = isRuinRoom(room);
    // Enceinte partielle : côtés qui portent un mur de la salle (hors angles).
    const built = new Set<Side>();
    for (const t of line) if (!t.corner && owner[t.k] >= 0 && map.placements[owner[t.k]].roomId === room.id && isWallPiece(def(map.placements[owner[t.k]]))) t.sides.forEach(sd => built.add(sd));
    /**
     * Juge chaque composante de l'ouverture. Une composante qu'aucune pose ne borde est un passage du terrain,
     * pas une porte de mur. Enceinte partielle : une composante bordée d'un côté par le semis débouche sur un
     * côté non bâti — c'est un côté ouvert, pas une porte.
     */
    const judge = (seeds: number[]) => {
      const comps = cyclicComponents(n, lineStretch(n, seeds, open).opening);
      let width = Infinity;
      let span = Infinity;
      let shaped = true;
      let gates = 0;
      const frameIdx: number[] = [];
      for (const comp of comps) {
        const { stops } = lineStretch(n, comp, open);
        const kinds = stops.map(frameOf);
        // Ouverture bordée d'aucune pose : passage du terrain (ou côté non bâti), pas une porte de mur.
        if (!kinds.some(f => f === 'gate-post' || f === 'post' || f === 'other')) continue;
        if (partial && kinds.includes('nature')) continue;
        // Enceinte partielle : une ouverture qui passe un angle ou longe un côté sans mur est un côté ouvert.
        if (partial && comp.some(i => line[i].corner || line[i].sides.every(sd => !built.has(sd)))) continue;
        gates++;
        frameIdx.push(...stops);
        const xs = comp.map(i => line[i].x);
        const ys = comp.map(i => line[i].y);
        const w = comp.length;
        const sp = Math.max(Math.max(...xs) - Math.min(...xs) + 1, Math.max(...ys) - Math.min(...ys) + 1);
        width = Math.min(width, w);
        span = Math.min(span, sp);
        const turned = stops.filter(i => frameOf(i) === 'gate-post' && map.placements[owner[line[i].k]].rot !== 0).length;
        if (w < 3 || sp < 3 || turned > 0 || !kinds.every(f => frameAccepted(f, ruin))) shaped = false;
      }
      const fi = [...new Set(frameIdx)].sort((a, b) => a - b);
      const turnedPosts = fi.filter(i => frameOf(i) === 'gate-post' && map.placements[owner[line[i].k]].rot !== 0).length;
      return { comps, gates, width: gates ? width : 0, span: gates ? span : 0, frame: fi.map(frameOf), frameAt: fi.map(i => ({ x: line[i].x, y: line[i].y })), turnedPosts, shaped };
    };
    const judged = new Set<number>();
    for (const corridor of map.corridors) {
      for (const mouth of corridor.mouths) {
        if (mouth.roomId !== room.id || mouth.cells.length === 0) continue;
        const corr = new Set(corridor.cells.map(c => c.y * W + c.x));
        const seeds = line.map((t, i) => (corr.has(t.k) ? i : -1)).filter(i => i >= 0);
        const j = judge(seeds);
        j.comps.flat().forEach(i => judged.add(i));
        // L'embouchure n'est pas entièrement bouchée par des poses (certaines de ses cellules peuvent être de l'eau
        // ou une falaise : c'est la traversée 2×2 qui juge le passage). v1.3 : quand la ligne d'enceinte longe
        // l'embouchure d'un couloir large, le mur peut en prendre une partie de part et d'autre de la porte, comme
        // sur un couloir large qui croise la ligne ; la traversée 2×2 reste exigée.
        const mouthOpen = !mouth.cells.every(c => blockedByPose(c.y * W + c.x));
        const crossing = mouthOpen && crossingThrough(map, realClearance, room, corridor);
        const crossingWithoutDressing = crossing || crossingThrough(map, bare(), room, corridor);
        // v1.2 : un couloir large peut être muré de part et d'autre de sa porte ; il est bouché si toutes ses
        // tuiles sur la ligne portent une pose.
        const sealed = seeds.length > 0 && seeds.every(i => blockedByPose(line[i].k));
        const offEnclosure = seeds.length === 0 || j.gates === 0;
        const ok = !crossingWithoutDressing || (crossing && !sealed && (offEnclosure || j.shaped));
        out.push({ roomId: room.id, corridorId: corridor.id, width: j.width, span: j.span, frame: j.frame, frameAt: j.frameAt, turnedPosts: j.turnedPosts, ruin, crossing, crossingWithoutDressing, offEnclosure, ok });
      }
    }
    // Traversées du squelette hors des ouvertures des couloirs de la salle.
    const pathSeeds = line.map((t, i) => ((map.reserved[t.y][t.x] & (RESERVED.PATH | RESERVED.SPAWN)) !== 0 && !judged.has(i) ? i : -1)).filter(i => i >= 0);
    for (const comp of cyclicComponents(n, lineStretch(n, pathSeeds, open).opening)) {
      if (comp.some(i => judged.has(i))) continue;
      comp.forEach(i => judged.add(i));
      const j = judge(comp);
      if (j.gates === 0) continue;
      // Le moteur garde le squelette franchissable : la traversée est celle de ses tuiles, toutes ouvertes.
      const crossing = comp.length > 0;
      out.push({ roomId: room.id, corridorId: -1, width: j.width, span: j.span, frame: j.frame, frameAt: j.frameAt, turnedPosts: j.turnedPosts, ruin, crossing, crossingWithoutDressing: true, offEnclosure: false, ok: crossing && j.shaped });
    }
  }
  return out;
}

// -------------------------------------------------------------------------------------------
// v1.2 — fermeture des enceintes, ouvertures, nature intérieure
// -------------------------------------------------------------------------------------------

/** Tuiles de la ligne d'une salle fermées par un mur ou un bâtiment de la salle, ou par le terrain. */
export function closedLine(map: GeneratedMap, room: FunctionalRoom): boolean[] {
  const W = map.width;
  const closed = new Set<number>();
  for (const p of map.placements) {
    if (p.roomId !== room.id) continue;
    const d = def(p);
    if (!isWallPiece(d) && !d.tags.includes('building')) continue;
    for (const c of footprintCells(d, p)) if (c.cell === 1) closed.add(c.y * W + c.x);
  }
  return enclosureLine(map, room).map(t => closed.has(t.k) || terrainBlocked(map, t.x, t.y));
}

/** C1 : part du pourtour du rectangle fermée (mur, bâtiment adossé, terrain infranchissable). */
export function perimeterClosure(map: GeneratedMap, room: FunctionalRoom): number {
  const c = closedLine(map, room);
  return c.filter(Boolean).length / c.length;
}

/**
 * C1 : ouvertures du pourtour — suites maximales (cycliques) de tuiles non fermées, quelle qu'en soit la cause
 * (porte, tuile refusée, arbre) ; longueur de chacune. Une enceinte sans aucun mur n'en a pas.
 */
export function perimeterOpenings(map: GeneratedMap, room: FunctionalRoom): number[] {
  const c = closedLine(map, room);
  const n = c.length;
  const first = c.indexOf(true);
  if (first < 0) return [];
  const out: number[] = [];
  let run = 0;
  for (let s = 1; s <= n; s++) {
    const i = (first + s) % n;
    if (!c[i]) run++;
    else if (run > 0) { out.push(run); run = 0; }
  }
  return out;
}

/** Props de nature du semis (`tile.prop`). */
export const NATURE_PROPS: readonly PropType[] = ['TREE_DECIDUOUS', 'TREE_PINE', 'TREE_AUTUMN', 'BOULDER', 'FLOWER_CLUSTER', 'REEDS'];

/** C5 : props de nature (semis, ou pièces `nature` posées) strictement à l'intérieur du rectangle d'une salle. */
export function natureInside(map: GeneratedMap, room: FunctionalRoom): number {
  const r = enclosureRect(map, room);
  let n = 0;
  for (let y = r.y0 + 1; y < r.y1; y++) for (let x = r.x0 + 1; x < r.x1; x++) {
    const p = map.tiles[y][x].prop;
    if (p !== null && NATURE_PROPS.includes(p)) n++;
  }
  for (const p of map.placements) {
    const d = def(p);
    if (!d.tags.includes('nature')) continue;
    if (footprintCells(d, p).some(c => c.x > r.x0 && c.x < r.x1 && c.y > r.y0 && c.y < r.y1)) n++;
  }
  return n;
}

/** Tuiles réservées par un bit donné (aide aux témoins). */
export const reservedBit = (map: GeneratedMap, p: Point, bit: number) => (map.reserved[p.y][p.x] & bit) !== 0;
export { RESERVED };
