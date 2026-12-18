/**
 * [SPEC-DRS-003] Oracle du générateur d'architecture : mesures pures sur une carte habillée.
 *
 * N'utilise que la carte, ses poses et le manifeste du kit (jamais le générateur) : sert aux témoins
 * (`architecture.test.ts`) et à la sonde (`tools/probes/architecture-report.ts`).
 */
import { NavigationAnalyzer } from '../../navigation/clearance';
import { RESERVED } from '../../navigation/nav-skeleton';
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

/** Tuiles de couronne comptées pour la couverture : non réservées et franchissables par le terrain. */
export function coverableRim(map: GeneratedMap, room: FunctionalRoom): Point[] {
  return room.rim.filter(p => map.reserved[p.y][p.x] === 0 && !terrainBlocked(map, p.x, p.y));
}

/** A3 : part de la couronne couverte par les pièces de mur de la salle. */
export function enclosureCoverage(map: GeneratedMap, room: FunctionalRoom): number {
  const rim = coverableRim(map, room);
  if (rim.length === 0) return 0;
  const covered = new Set<number>();
  for (const p of map.placements) {
    if (p.roomId !== room.id || !isWallPiece(def(p))) continue;
    for (const c of footprintCells(def(p), p)) covered.add(c.y * map.width + c.x);
  }
  return rim.filter(p => covered.has(p.y * map.width + p.x)).length / rim.length;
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
// A5 — portes
// -------------------------------------------------------------------------------------------

export interface GateCheck {
  roomId: number;
  corridorId: number;
  /** Tuiles de l'ouverture : embouchure + couronne libre qui la prolonge. */
  width: number;
  /** Plus grand côté de la boîte englobante de l'ouverture (≥ 3 : pas une porte en coin). */
  span: number;
  /** Tuiles de couronne qui bordent l'ouverture et ce qui les occupe. */
  frame: ('gate-post' | 'terrain' | 'nature' | 'other')[];
  /** Tuiles correspondantes (même ordre que `frame`). */
  frameAt: Point[];
  /** Traversée 2×2 par cette porte, sur la carte habillée. */
  crossing: boolean;
  /** Traversée 2×2 par cette porte, poses retirées (la porte existe-t-elle sans habillage ?). */
  crossingWithoutDressing: boolean;
  /**
   * L'ouverture ne touche aucune tuile de couronne : l'embouchure n'est pas sur la ligne de l'enceinte
   * (couloir accolé à la salle sans couronne entre eux). Largeur et cadre n'y sont pas jugés, la traversée si.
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

/**
 * A5 (NAV-9) : pour chaque salle à enceinte et chaque embouchure de couloir de la salle, l'ouverture
 * (cellules de l'embouchure + tuiles de couronne libres qui la prolongent) fait au moins 3 tuiles, s'étend
 * sur au moins 3 tuiles dans un axe (pas un coin), est bordée sur la couronne par des poteaux de porte, du
 * terrain infranchissable ou un obstacle du semis resté en place (`nature`, compté à part), et laisse passer
 * le héros 2×2 de la salle au couloir. Une embouchure que le héros ne franchit pas déjà sans aucune pose
 * (relief, eau) n'est pas une porte : elle est comptée, pas jugée.
 */
export function gateChecks(map: GeneratedMap, onlyRoom?: number): GateCheck[] {
  const W = map.width;
  const owner = footprintOwner(map);
  const blockedByPose = (k: number) => {
    const j = owner[k];
    if (j < 0) return false;
    const p = map.placements[j];
    return footprintCells(def(p), p).some(c => c.cell === 1 && c.y * W + c.x === k);
  };
  const out: GateCheck[] = [];
  // Clearance réelle (tenue à jour par le moteur) et clearance « sans habillage » : une tuile bloquée par
  // une pose redevient ce que dit le terrain (le semis n'y est plus). Calculée une fois, à la demande.
  const realClearance = map.tiles.map(r => r.map(t => t.clearance));
  let bareClearance: number[][] | null = null;
  const bare = () => (bareClearance ??= NavigationAnalyzer.computeClearanceField(map.tiles.map(r => r.map(t =>
    t.walkable || (blockedByPose(t.y * W + t.x) && !terrainBlocked(map, t.x, t.y))))));
  for (const room of map.rooms) {
    if ((onlyRoom !== undefined && room.id !== onlyRoom) || !hasEnclosure(map, room)) continue;
    const rim = new Set(room.rim.map(p => p.y * W + p.x));
    for (const corridor of map.corridors) {
      for (const mouth of corridor.mouths) {
        if (mouth.roomId !== room.id || mouth.cells.length === 0) continue;
        const flood = (open: (x: number, y: number) => boolean) => {
          const opening = new Set<number>();
          const frameTiles = new Set<number>();
          const stack: number[] = [];
          for (const c of mouth.cells) {
            const k = c.y * W + c.x;
            if (!opening.has(k)) { opening.add(k); stack.push(k); }
          }
          while (stack.length > 0) {
            const k = stack.pop()!;
            const x = k % W;
            const y = (k - x) / W;
            for (const [dx, dy] of ORTHO) {
              const nx = x + dx;
              const ny = y + dy;
              if (nx < 0 || ny < 0 || nx >= W || ny >= map.height) continue;
              const nk = ny * W + nx;
              if (!rim.has(nk) || opening.has(nk)) continue;
              if (open(nx, ny)) { opening.add(nk); stack.push(nk); } else frameTiles.add(nk);
            }
          }
          return { opening, frameTiles };
        };
        const { opening, frameTiles } = flood((x, y) => map.tiles[y][x].walkable && !blockedByPose(y * W + x));
        const pts = [...opening].map(k => ({ x: k % W, y: Math.floor(k / W) }));
        const span = Math.max(
          Math.max(...pts.map(p => p.x)) - Math.min(...pts.map(p => p.x)) + 1,
          Math.max(...pts.map(p => p.y)) - Math.min(...pts.map(p => p.y)) + 1
        );
        const frame = [...frameTiles].sort((a, b) => a - b).map(k => {
          const x = k % W;
          const y = (k - x) / W;
          if (terrainBlocked(map, x, y)) return 'terrain' as const;
          const j = owner[k];
          if (j >= 0 && def(map.placements[j]).tags.includes('gate-post')) return 'gate-post' as const;
          // Obstacle du semis (arbre, rocher, colonne) laissé en place hors de toute pose.
          if (j < 0 && map.tiles[y][x].prop !== null && !map.tiles[y][x].walkable) return 'nature' as const;
          return 'other' as const;
        });
        // Aucune pose sur l'embouchure (certaines de ses cellules peuvent être de l'eau ou une falaise :
        // c'est la traversée 2×2 qui juge le passage).
        const mouthOpen = mouth.cells.every(c => !blockedByPose(c.y * W + c.x));
        const crossing = mouthOpen && crossingThrough(map, realClearance, room, corridor);
        const crossingWithoutDressing = crossing || crossingThrough(map, bare(), room, corridor);
        const frameAt = [...frameTiles].sort((a, b) => a - b).map(k => ({ x: k % W, y: Math.floor(k / W) }));
        const offEnclosure = frameTiles.size === 0 && [...opening].every(k => !rim.has(k));
        const shaped = offEnclosure || (opening.size >= 3 && span >= 3 && frame.every(f => f !== 'other'));
        const ok = !crossingWithoutDressing || (crossing && shaped);
        out.push({ roomId: room.id, corridorId: corridor.id, width: opening.size, span, frame, frameAt, crossing, crossingWithoutDressing, offEnclosure, ok });
      }
    }
  }
  return out;
}

/** Tuiles réservées par un bit donné (aide aux témoins). */
export const reservedBit = (map: GeneratedMap, p: Point, bit: number) => (map.reserved[p.y][p.x] & bit) !== 0;
export { RESERVED };
