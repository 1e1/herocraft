/**
 * [SPEC-DRS-003] Enceinte d'une salle : chaînes de mur posées sur la couronne (`room.rim`).
 *
 * 1. Tuiles hôtes : couronne non réservée, sol sec, libre de toute empreinte ou liseré, et, si elle est
 *    marchable, pas 4-voisine d'une tuile de couronne réservée et marchable (un chemin du squelette qui
 *    traverse la couronne devient une ouverture d'au moins 4 tuiles). Les embouchures de couloir ne sont pas dans la couronne :
 *    l'enceinte s'y interrompt d'elle-même, sur la largeur du couloir.
 * 2. Chemins : les tuiles hôtes sont décomposées en chemins 4-connexes (parcours glouton, tout droit
 *    d'abord, égalités par indice de tuile), puis, pour les familles « en tronçons » (ruine, village),
 *    découpés en tronçons de longueur tirée par la sous-graine.
 * 3. Pièces : extrémité → poteau (terminal, `gate-post`) ; virage → angle de la famille (sinon poteau) ;
 *    ligne droite → modules de 2 sur deux tuiles de même niveau, sinon demi-module (sinon poteau).
 *    Variante `.tall` si toutes les cellules sont au nord du centre de la salle, basse sinon ou si le
 *    moteur refuse la haute.
 * 4. Pose : un groupe par tronçon ; un refus du moteur annule le tronçon, retire les tuiles de la pièce
 *    refusée et repose les morceaux restants (jamais de socket orphelin).
 */
import { PRNG } from '../../math/prng';
import { RESERVED } from '../../navigation/nav-skeleton';
import { tileTopY } from '../../terrain/surface';
import { tallVariantOf } from '../kit';
import type { Placement, Rot } from '../types';
import type { RoomContext } from './context';

export interface WallFamily {
  wall: string;
  half?: string;
  corner?: string;
  post: string;
}

export const FAMILIES = {
  palisade: { wall: 'gen.palisade.2', post: 'gen.palisade.post' },
  fence: { wall: 'hlw.fence.straight', post: 'hlw.fence.pillar' },
  stone: { wall: 'dgn.wall.straight', half: 'dgn.wall.half', corner: 'dgn.wall.corner', post: 'dgn.pillar' },
  ruin: { wall: 'dgn.wall.broken', half: 'dgn.wall.half', corner: 'dgn.wall.corner', post: 'dgn.pillar' }
} as const satisfies Record<string, WallFamily>;

export interface EnclosureSpec {
  family: WallFamily;
  /** Découpage en tronçons : longueur [min, max] et écart [min, max] en tuiles ; absent = chemins entiers. */
  fragments?: { length: [number, number]; gap: [number, number] };
}

type Dir = 'n' | 'e' | 's' | 'w';
const OPP: Record<Dir, Dir> = { n: 's', e: 'w', s: 'n', w: 'e' };
/** Rotation de l'angle (sockets nord + est à la rotation 0) selon les deux bras voulus. */
const CORNER_ROT: Record<string, Rot> = { 'e,n': 0, 'e,s': 1, 's,w': 2, 'n,w': 3 };
const MIN_TRONCON = 3;

const dirBetween = (W: number, a: number, b: number): Dir => {
  const d = b - a;
  return d === 1 ? 'e' : d === -1 ? 'w' : d === W ? 's' : 'n';
};

/** Tuiles de couronne où l'enceinte peut passer, d'après l'état courant de la carte. */
export function hostTiles(ctx: RoomContext): Set<number> {
  const { map, W } = ctx;
  const doors = new Set<number>();
  for (const k of ctx.rim) {
    const x = k % W;
    const y = (k - x) / W;
    if ((map.reserved[y][x] & (RESERVED.PATH | RESERVED.SPAWN)) && map.tiles[y][x].walkable) doors.add(k);
  }
  const host = new Set<number>();
  for (const k of [...ctx.rim].sort((a, b) => a - b)) {
    const x = k % W;
    const y = (k - x) / W;
    const t = map.tiles[y][x];
    if (map.reserved[y][x] !== 0 || t.isWater || t.fluid !== 'NONE' || t.isCliff) continue;
    if (map.dressingOccupancy[y][x] !== 0 || ctx.lanes.has(k)) continue;
    // Élargit une traversée du squelette, sauf sur un obstacle du semis (qui resterait en place).
    if (t.walkable && ctx.neighbours4(k).some(n => doors.has(n))) continue;
    host.add(k);
  }
  return host;
}

/** Décomposition des tuiles hôtes en chemins 4-connexes (tout droit d'abord, puis plus petit indice). */
export function tracePaths(W: number, host: Set<number>, neighbours: (k: number) => number[]): number[][] {
  const left = new Set(host);
  const paths: number[][] = [];
  const degree = (k: number) => neighbours(k).filter(n => left.has(n)).length;
  while (left.size > 0) {
    const sorted = [...left].sort((a, b) => a - b);
    const start = sorted.find(k => degree(k) <= 1) ?? sorted[0];
    const path = [start];
    left.delete(start);
    let cur = start;
    let dir: Dir | null = null;
    for (;;) {
      const next = neighbours(cur).filter(n => left.has(n)).sort((a, b) => a - b);
      if (next.length === 0) break;
      const straight = dir ? next.find(n => dirBetween(W, cur, n) === dir) : undefined;
      const n = straight ?? next[0];
      dir = dirBetween(W, cur, n);
      left.delete(n);
      path.push(n);
      cur = n;
    }
    paths.push(path);
  }
  return paths;
}

/**
 * Découpe un chemin en tronçons (longueurs et écarts tirés par la sous-graine). Un chemin trop court
 * pour un tronçon n'est gardé que s'il borde une embouchure : il devient un ou deux poteaux de porte.
 */
function fragment(ctx: RoomContext, path: number[], spec: EnclosureSpec, rng: PRNG): number[][] {
  if (path.length < MIN_TRONCON) return path.some(k => ctx.neighbours4(k).some(n => ctx.mouths.has(n))) ? path.map(k => [k]) : [];
  if (!spec.fragments) return [path];
  const out: number[][] = [];
  const { length, gap } = spec.fragments;
  let i = 0;
  while (i < path.length) {
    const len = rng.rangeInt(length[0], length[1]);
    let piece = path.slice(i, i + len);
    i += len;
    // Un reste trop court est rattaché au tronçon courant plutôt que perdu.
    if (path.length - i < MIN_TRONCON && path.length - i > 0 && path.length - i <= 2) { piece = piece.concat(path.slice(i)); i = path.length; }
    if (piece.length >= MIN_TRONCON) out.push(piece);
    i += rng.rangeInt(gap[0], gap[1]);
  }
  return out;
}

interface Planned { placement: Placement; tiles: number[]; tall?: string }

/** Pièces d'un tronçon (extrémités en poteaux, angles aux virages, modules de 2 en ligne droite). */
function planTroncon(ctx: RoomContext, tiles: number[], spec: EnclosureSpec): Planned[] {
  const { W } = ctx;
  const fam = spec.family;
  const n = tiles.length;
  const at = (k: number) => ({ x: k % W, y: Math.floor(k / W) });
  const out: Planned[] = [];
  const add = (pieceId: string, x: number, y: number, rot: Rot, cells: number[]) => {
    const tall = cells.every(k => Math.floor(k / W) < ctx.room.centerY) ? tallVariantOf(pieceId) : undefined;
    out.push({ placement: { pieceId, x, y, rot, variant: 0, roomId: ctx.room.id }, tiles: cells, tall });
  };
  const top = (k: number) => { const p = at(k); return tileTopY(ctx.map, p.x, p.y, ctx.surface); };
  // Variantes de rotation tirées par position (pas par un flux séquentiel) : un tronçon raccourci ailleurs
  // ne décale pas les rotations des autres pièces.
  const flip = (k: number) => (PRNG.hashString(`${ctx.room.id}:${k}`) & 1 ? 2 : 0);

  let i = 0;
  while (i < n) {
    const k = tiles[i];
    const p = at(k);
    const prev = i > 0 ? dirBetween(W, k, tiles[i - 1]) : null;
    const next = i < n - 1 ? dirBetween(W, k, tiles[i + 1]) : null;
    if (!prev || !next) { add(fam.post, p.x, p.y, (PRNG.hashString(`${ctx.room.id}:${k}`) & 3) as Rot, [k]); i++; continue; }
    if (prev !== OPP[next]) {
      const key = [prev, next].sort().join(',');
      if (fam.corner) add(fam.corner, p.x, p.y, CORNER_ROT[key], [k]);
      else add(fam.post, p.x, p.y, 0, [k]);
      i++;
      continue;
    }
    // Ligne droite : module de 2 si la tuile suivante est droite aussi, alignée, au même niveau.
    const horizontal = next === 'e' || next === 'w';
    const k2 = tiles[i + 1];
    const next2 = i + 2 < n ? dirBetween(W, k2, tiles[i + 2]) : null;
    const k2Straight = i + 1 < n - 1 && next2 === next;
    if (k2Straight && Math.abs(top(k) - top(k2)) < 1e-6) {
      const q = at(k2);
      const x = Math.min(p.x, q.x);
      const y = Math.min(p.y, q.y);
      add(fam.wall, x, y, ((horizontal ? 0 : 1) + flip(k)) as Rot, [k, k2]);
      i += 2;
      continue;
    }
    if (fam.half) add(fam.half, p.x, p.y, ((horizontal ? 0 : 1) + flip(k)) as Rot, [k]);
    else add(fam.post, p.x, p.y, 0, [k]);
    i++;
  }
  return out;
}

/**
 * Pose l'enceinte de la salle. Renvoie le nombre de pièces posées. Chaque tronçon est une transaction :
 * il est posé en entier ou pas du tout (puis reposé en morceaux sans la pièce refusée).
 */
export function buildEnclosure(ctx: RoomContext, spec: EnclosureSpec, rng: PRNG): number {
  const host = hostTiles(ctx);
  const queue = tracePaths(ctx.W, host, k => ctx.neighbours4(k)).flatMap(p => fragment(ctx, p, spec, rng));
  let placed = 0;
  let guard = 0;
  while (queue.length > 0 && guard++ < 64) {
    const tiles = queue.shift()!;
    const plan = planTroncon(ctx, tiles, spec);
    ctx.session.begin();
    let failed: Planned | null = null;
    for (const piece of plan) {
      const tall = piece.tall ? ctx.place({ ...piece.placement, pieceId: piece.tall }) : false;
      if (tall || ctx.place(piece.placement)) continue;
      failed = piece;
      break;
    }
    if (!failed) {
      ctx.session.commit();
      placed += plan.length;
      continue;
    }
    ctx.session.rollback();
    // Repose les morceaux de part et d'autre de la pièce refusée.
    const cut = new Set(failed.tiles);
    let run: number[] = [];
    for (const k of tiles) {
      if (cut.has(k)) { if (run.length >= MIN_TRONCON) queue.unshift(run); run = []; continue; }
      run.push(k);
    }
    if (run.length >= MIN_TRONCON) queue.unshift(run);
  }
  return placed;
}
