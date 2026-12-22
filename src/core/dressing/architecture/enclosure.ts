/**
 * [SPEC-DRS-003] Enceinte d'une salle, v1.1 : tracée sur le pourtour d'un RECTANGLE (`enclosureRect`, boîte
 * englobante des cellules de la salle élargie d'une tuile, rognée à la carte et à la bande réservée), comme
 * la maquette validée (`tools/kit/demo/v1-scenes.ts`).
 *
 * 1. Statut de chaque tuile de la ligne (sens horaire depuis l'angle nord-ouest) : hôte (`H`, un mur peut y
 *    aller), porte (`D` : cellule de couloir, squelette ou spawn marchable, allée de porte), ouverte (`O` :
 *    autre tuile marchable non hôte, ou côté non bâti), fermée (`N` : semis ou pose), terrain (`T`).
 * 2. Ouvertures : tuiles ouvertes reliées le long de la ligne à une porte. Une ouverture de moins de 3 tuiles,
 *    ou qui ne s'étend pas sur 3 tuiles dans un axe (porte en coin), est élargie d'une tuile hôte à la fois.
 *    Les tuiles hôtes qui la bordent reçoivent un poteau de porte de la famille, à la rotation 0.
 * 3. Tronçons : suites de tuiles hôtes. Un tronçon de 1 ou 2 tuiles qui n'encadre aucune porte est abandonné.
 *    Extrémité → poteau (de porte s'il encadre une ouverture, ordinaire sinon) ; une extrémité contre du
 *    terrain infranchissable n'en a pas besoin. Angle du rectangle → vrai angle. Ligne droite → modules de 2
 *    sur deux tuiles de même niveau ou (v1.4) sur pente douce — écart de cote sous le `maxRelief` du module — si le
 *    module de 2 ne coûte pas plus de triangles que deux modules de 1 ; module de 1 pour le reste. Côté nord en `.tall` si toute sa longueur
 *    passe la règle d'occultation (sinon tout bas).
 * 4. Pose dans l'ordre de la ligne, une pièce par groupe imbriqué. Un refus du moteur retire la tuile (ou
 *    sépare le module de 2), puis le plan est recalculé ; seules les pièces qui en diffèrent sont reprises.
 * v1.2 : une porte de 3 tuiles par traversée. v1.3 : la porte d'un couloir de la salle est choisie en simulant la
 * traversée 2×2 de l'oracle (`crossingWindow`) ; tout couloir qui croise la ligne y garde une porte ; les ouvertures
 * signalées par le contrôle des goulets sont élargies à `WIDE_DOOR`.
 */
import type { PRNG } from '../../math/prng';
import { RESERVED } from '../../navigation/nav-skeleton';
import { tileTopY } from '../../terrain/surface';
import type { Point } from '../../types';
import { footprintCells, haloCells } from '../geometry';
import { requireKitPiece, tallVariantOf } from '../kit';
import { shadowTiles } from '../occlusion';
import { OCCLUSION_PROTECTED } from '../session';
import type { Placement, Rot } from '../types';
import { LineTile, Rect, Side, lineStretch, terrainBlocked } from './audit';
import type { RoomContext } from './context';

export interface WallFamily {
  wall: string;
  half: string;
  corner: string;
  post: string;
  gate: string;
}

export const FAMILIES = {
  palisade: { wall: 'gen.palisade.2', half: 'gen.palisade.1', corner: 'gen.palisade.corner', post: 'gen.palisade.post', gate: 'gen.gatepost.palisade' },
  fence: { wall: 'hlw.fence.straight', half: 'hlw.fence.1', corner: 'hlw.fence.corner', post: 'hlw.fence.pillar', gate: 'gen.gatepost.fence' },
  stone: { wall: 'dgn.wall.straight', half: 'dgn.wall.half', corner: 'dgn.wall.corner', post: 'dgn.pillar', gate: 'gen.gatepost.stone' },
  // v1.2 : une ruine n'a pas de poteau à bannière ; ses ouvertures sont encadrées de piliers ordinaires.
  ruin: { wall: 'dgn.wall.broken', half: 'dgn.wall.half', corner: 'dgn.wall.corner', post: 'dgn.pillar', gate: 'dgn.pillar' }
} as const satisfies Record<string, WallFamily>;

export interface EnclosureSpec {
  family: WallFamily;
  /** `complete` : les quatre côtés ; `partial` : côtés choisis (`sides`), le reste assumé ouvert. */
  kind: 'complete' | 'partial';
  /**
   * Côtés bâtis : `all` ; `north` ; `north-stubs` (nord et amorces de 3 à 5 tuiles des côtés est et ouest) ;
   * `two-three` (deux ou trois côtés tirés par la sous-graine).
   */
  sides: 'all' | 'north' | 'north-stubs' | 'two-three';
  /** Variante `.tall` sur le côté nord. */
  tallNorth: boolean;
  /** Part minimale des tuiles couvrables des côtés bâtis effectivement couvertes (gabarit complet). */
  minCoverage: number;
}

export type Status = 'H' | 'D' | 'O' | 'N' | 'T';

/** v1.3 — largeur d'une porte élargie parce qu'un héros arrêté y couperait le chemin de l'objectif ou d'une sortie. */
export const WIDE_DOOR = 5;

/** Rotation de l'angle (raccords nord + est à la rotation 0) selon ses deux bras. */
const CORNER_ROT: Record<string, Rot> = { 'e,n': 0, 'e,s': 1, 's,w': 2, 'n,w': 3 };
const OPP: Record<Side, Side> = { n: 's', e: 'w', s: 'n', w: 'e' };

const dirTo = (a: Point, b: Point): Side => (b.x > a.x ? 'e' : b.x < a.x ? 'w' : b.y > a.y ? 's' : 'n');

/**
 * Côtés bâtis ; masque sur la ligne (un angle est bâti si l'un de ses côtés l'est). `two-three` (v1.2) : parmi les
 * combinaisons, celle dont les côtés sont les mieux fermables (`openOf` : part forcément ouverte d'un côté),
 * à égalité tirée par la sous-graine.
 */
export function sideMask(line: LineTile[], rect: Rect, spec: EnclosureSpec, rng: PRNG, openOf: (s: Side) => number = () => 0): boolean[] {
  let sides: Side[] = ['n', 'e', 's', 'w'];
  let stub = Infinity;
  if (spec.sides === 'north') sides = ['n'];
  else if (spec.sides === 'north-stubs') { sides = ['n']; stub = rng.rangeInt(3, 5); }
  else if (spec.sides === 'two-three') {
    const options: Side[][] = [['n', 'e', 'w'], ['n', 'e', 's'], ['n', 'w', 's'], ['e', 's', 'w'], ['n', 'e'], ['n', 'w']];
    const noise = options.map(() => rng.next() * 0.01);
    const cost = (o: Side[]) => o.reduce((a, sd) => a + openOf(sd), 0) / o.length;
    sides = options.map((o, i) => ({ o, c: cost(o) + noise[i] })).sort((a, b) => a.c - b.c)[0].o;
  }
  // Un angle n'est bâti que si ses deux côtés le sont (sinon le côté bâti s'arrête sur un poteau avant lui) ;
  // les amorces descendent des angles nord.
  const stubbed = (t: LineTile) => stub !== Infinity && (t.sides.includes('e') || t.sides.includes('w')) && t.y - rect.y0 <= stub;
  return line.map(t => (t.corner ? t.sides.every(s => sides.includes(s)) || (t.sides.includes('n') && stubbed(t)) : t.sides.some(s => sides.includes(s))) || stubbed(t));
}

interface Planned {
  placement: Placement;
  /** Indices de la ligne couverts. */
  idx: number[];
  key: string;
}

export interface EnclosurePlan {
  pieces: Planned[];
  status: Status[];
  /** Indices des tuiles qui encadrent une ouverture (poteaux de porte). */
  frames: Set<number>;
}

export class EnclosureBuilder {
  public readonly line: LineTile[];
  private readonly n: number;
  /** Statut d'origine (avant refus du moteur). */
  private readonly base: Status[];
  private readonly refused = new Set<number>();
  private readonly noPair = new Set<number>();
  /** Début du parcours : juste après une tuile non hôte (ordre stable d'un plan à l'autre). */
  private readonly start: number;
  /** Indices de la ligne retenus comme porte d'un couloir large (non réservé) qui la traverse. */
  private readonly corridorDoors: Set<number>;
  public tall = false;

  constructor(
    private readonly ctx: RoomContext,
    private readonly spec: EnclosureSpec,
    public readonly mask: boolean[],
    /**
     * Largeur des portes de traversée (v1.2) : 3 par défaut ; repli `Infinity` = toute l'allée de porte
     * reste ouverte sur la ligne (porte large, comme en v1.1).
     */
    private readonly doorWidth = 3,
    /**
     * v1.3 — tuiles (indices y·W + x) autour des positions où un héros arrêté couperait l'objectif ou une sortie :
     * toute ouverture qui en touche une est élargie à `WIDE_DOOR` tuiles (une porte de 3 sur le chemin de
     * l'objectif est un goulet).
     */
    private readonly widenAt: ReadonlySet<number> = new Set()
  ) {
    this.line = ctx.line;
    this.n = this.line.length;
    this.corridorDoors = this.chooseCorridorDoors();
    this.base = this.line.map((t, i) => this.classify(t, i));
    const firstNonHost = this.base.findIndex(s => s !== 'H');
    this.start = firstNonHost < 0 ? 0 : (firstNonHost + 1) % this.n;
  }

  /** Porte forcée (hors couloir large) : squelette, spawn, couloir étroit, allée de porte, ouverture voisine. */
  private forcedDoor(t: LineTile): boolean {
    const res = this.ctx.map.reserved[t.y][t.x];
    return (res & (RESERVED.PATH | RESERVED.SPAWN | RESERVED.CORRIDOR_NARROW)) !== 0 || this.ctx.foreignOpenings.has(t.k) ||
      (this.doorWidth === Infinity && this.ctx.lanes.has(t.k));
  }

  /**
   * v1.2 — une porte par traversée. Suites de tuiles de la ligne qui sont cellule de couloir ou allée de porte
   * (`lanes`) : une suite qui contient déjà une porte forcée (squelette, couloir étroit, ouverture voisine) n'a
   * besoin de rien ; sinon elle reçoit UNE porte de 3 tuiles, à l'endroit où l'allée ou le couloir traverse
   * vraiment la ligne (tuile voisine dehors et dedans dans l'allée, le couloir ou la salle), la plus marchable,
   * puis la plus centrée. Le reste de la suite peut être muré.
   */
  private chooseCorridorDoors(): Set<number> {
    const { line, ctx } = this;
    const n = line.length;
    const W = ctx.W;
    const passage = (k: number) => ctx.cellsOfCorridors.has(k) || ctx.lanes.has(k);
    const cand = (i: number) => passage(line[i].k) && !terrainBlocked(ctx.map, line[i].x, line[i].y);
    const OUT: Record<Side, [number, number]> = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] };
    /** La tuile i est-elle une vraie traversée (dehors : passage ; dedans : passage ou salle) ? */
    const crossing = (i: number) => {
      const t = line[i];
      if (t.corner) return false;
      const [dx, dy] = OUT[t.sides[0]];
      const ox = t.x + dx, oy = t.y + dy, ix = t.x - dx, iy = t.y - dy;
      if (ox < 0 || oy < 0 || ox >= W || oy >= ctx.H) return false;
      const inK = iy * W + ix;
      return passage(oy * W + ox) && (passage(inK) || ctx.cells.has(inK));
    };
    const out = new Set<number>();
    // v1.3 — d'abord une porte par couloir de la salle, choisie en simulant la traversée 2×2 (voir `crossingWindow`).
    if (Number.isFinite(this.doorWidth)) {
      const W2 = ctx.W;
      const own = ctx.map.corridors.filter(c => c.mouths.some(m => m.roomId === ctx.room.id && m.cells.length > 0)).sort((a, b) => a.id - b.id);
      for (const c of own) {
        const win = this.crossingWindow(new Set(c.cells.map(p => p.y * W2 + p.x)), out);
        if (win) win.forEach(i => out.add(i));
      }
      // Puis tout couloir (de la salle ou non) qui croise la ligne sans y garder une tuile ouverte : une porte de 3
      // sur ses propres tuiles, là où il traverse vraiment la ligne (un couloir ne finit pas en cul-de-sac contre
      // le mur, et l'oracle le tiendrait pour bouché).
      const hostOf = line.map((t, i) => !terrainBlocked(ctx.map, t.x, t.y) && !this.forcedDoor(t) && this.hostable(t, i));
      for (const c of [...ctx.map.corridors].sort((a, b) => a.id - b.id)) {
        const cells = new Set(c.cells.map(p => p.y * W2 + p.x));
        const onLine = line.map((t, i) => (cells.has(t.k) ? i : -1)).filter(i => i >= 0);
        if (onLine.length === 0) continue;
        if (onLine.some(i => this.walkable(i) && (out.has(i) || !hostOf[i]))) continue;
        let best: number[] | null = null;
        let bestScore = -Infinity;
        for (const s0 of onLine) {
          for (let shift = -2; shift <= 0; shift++) {
            const win = [0, 1, 2].map(j => (s0 + shift + j + n) % n);
            const side = line[win[0]].sides[0];
            if (!win.every(i => !line[i].corner && line[i].sides[0] === side && this.walkable(i) && !terrainBlocked(ctx.map, line[i].x, line[i].y))) continue;
            const mid = onLine.filter(i => line[i].sides[0] === side);
            const centre = mid.reduce((a, i) => a + i, 0) / mid.length;
            const score = win.filter(i => cells.has(line[i].k)).length * 100 + win.filter(crossing).length * 10 - Math.abs(win[1] - centre);
            if (score > bestScore) { bestScore = score; best = win; }
          }
        }
        if (best) best.forEach(i => out.add(i));
      }
    }
    const firstOut = line.findIndex((_, i) => !cand(i));
    if (firstOut < 0) return out;
    let run: number[] = [];
    const flush = () => {
      // Une suite qui touche déjà une porte forcée (ou une porte de couloir déjà choisie) passe par elle : pas de
      // seconde porte à côté.
      const touches = run.length > 0 && [(run[0] - 1 + n) % n, (run[run.length - 1] + 1) % n, ...run].some(i => this.forcedDoor(line[i]) || out.has(i));
      if (run.length > 0 && !touches) {
        const w = Math.min(this.doorWidth, run.length);
        const mid = (run.length - w) / 2;
        let best = -1;
        let bestScore = -Infinity;
        for (let s0 = 0; s0 + w <= run.length; s0++) {
          const win = run.slice(s0, s0 + w);
          const score = win.filter(i => this.walkable(i)).length * 100 + win.filter(crossing).length * 10 - Math.abs(s0 - mid);
          if (score > bestScore) { bestScore = score; best = s0; }
        }
        for (let j = best; j < best + w; j++) out.add(run[j]);
      }
      run = [];
    };
    for (let s = 1; s <= n; s++) {
      const i = (firstOut + s) % n;
      if (cand(i)) run.push(i); else flush();
    }
    flush();
    return out;
  }

  /** Statut d'une tuile de la ligne d'après l'état courant de la carte. */
  private classify(t: LineTile, i: number): Status {
    const { map } = this.ctx;
    const tile = map.tiles[t.y][t.x];
    if (terrainBlocked(map, t.x, t.y)) return 'T';
    const door = this.forcedDoor(t) || this.corridorDoors.has(i);
    if (door) return tile.walkable ? 'D' : 'N';
    if (this.hostable(t, i)) return 'H';
    return tile.walkable ? 'O' : 'N';
  }

  /**
   * Tuile de la ligne qui peut porter un mur (hors porte) : non réservée, sol sec, libre, hors autre salle et cadre
   * prévu d'une voisine, sur un côté bâti. Les cellules de la salle elle-même et des couloirs larges en portent un.
   */
  private hostable(t: LineTile, i: number): boolean {
    const { map } = this.ctx;
    const tile = map.tiles[t.y][t.x];
    const otherRoom = this.ctx.cellsOfRooms.has(t.k) && !this.ctx.cells.has(t.k);
    return this.mask[i] && map.reserved[t.y][t.x] === 0 && !tile.isWater && tile.fluid === 'NONE' && !tile.isCliff &&
      map.dressingOccupancy[t.y][t.x] === 0 && !otherRoom && !this.ctx.foreignFrames.has(t.k);
  }

  /**
   * v1.3 — porte d'un couloir de la salle choisie par simulation : la ligne est supposée murée partout où elle peut
   * l'être, sauf les portes forcées et les portes déjà retenues (`open`). Si le héros 2×2 passe déjà de la salle au
   * couloir (traversée de l'oracle : salle ∪ couronne ∪ couloir), aucune porte n'est ajoutée ; sinon, la fenêtre de
   * 3 tuiles (puis 4, puis 5) d'un même côté, hors angle, toutes marchables, à 3 tuiles au plus du couloir, qui
   * rétablit la traversée : d'abord celle qui recouvre le plus de cellules du couloir, puis d'allée de porte, puis la
   * plus proche du milieu de la partie de la ligne voisine du couloir. `null` : aucune fenêtre ne suffit (la
   * recherche par suites d'allée prend le relais).
   */
  private crossingWindow(corr: Set<number>, open: Set<number>): number[] | null {
    const { line, ctx } = this;
    const { map, W, H } = ctx;
    const n = line.length;
    const lineIdx = new Map(line.map((t, i) => [t.k, i]));
    const hostable = line.map((t, i) => !terrainBlocked(map, t.x, t.y) && !this.forcedDoor(t) && this.hostable(t, i));
    const region = (k: number) => ctx.cells.has(k) || ctx.rim.has(k) || corr.has(k);
    const crosses = (window: ReadonlySet<number>): boolean => {
      const walk = (k: number) => {
        const x = k % W;
        const y = (k - x) / W;
        if (!map.tiles[y][x].walkable) return false;
        const i = lineIdx.get(k);
        return i === undefined || !hostable[i] || open.has(i) || window.has(i);
      };
      const valid = (k: number) => {
        const x = k % W;
        const y = (k - x) / W;
        if (x > W - 2 || y > H - 2) return false;
        return [k, k + 1, k + W, k + W + 1].every(q => region(q) && walk(q));
      };
      const seen = new Set<number>();
      const queue: number[] = [];
      for (const k of ctx.cells) {
        if ([k, k + 1, k + W, k + W + 1].every(q => ctx.cells.has(q)) && valid(k)) { seen.add(k); queue.push(k); }
      }
      for (let q = 0; q < queue.length; q++) {
        const k = queue[q];
        const quad = [k, k + 1, k + W, k + W + 1];
        if (quad.every(c => !ctx.cells.has(c)) && quad.some(c => corr.has(c))) return true;
        const x = k % W;
        for (const nk of [k - W, k + W, x > 0 ? k - 1 : -1, x < W - 1 ? k + 1 : -1]) {
          if (nk < 0 || nk >= W * H || seen.has(nk) || !valid(nk)) continue;
          seen.add(nk);
          queue.push(nk);
        }
      }
      return false;
    };
    if (crosses(new Set())) return null;
    const corrPts = [...corr].map(k => ({ x: k % W, y: Math.floor(k / W) }));
    const near = line.map(t => corrPts.some(p => Math.max(Math.abs(p.x - t.x), Math.abs(p.y - t.y)) <= 3));
    const nearIdx = line.map((_, i) => i).filter(i => near[i]);
    if (nearIdx.length === 0) return null;
    const mid = nearIdx.reduce((a, i) => a + i, 0) / nearIdx.length;
    for (const w of [3, 4, 5]) {
      const cands: { win: number[]; s: number }[] = [];
      for (let s0 = 0; s0 < n; s0++) {
        const win = Array.from({ length: w }, (_, j) => (s0 + j) % n);
        const side = line[win[0]].sides[0];
        if (!win.every(i => near[i] && !line[i].corner && line[i].sides[0] === side && map.tiles[line[i].y][line[i].x].walkable)) continue;
        const onCorr = win.filter(i => corr.has(line[i].k)).length;
        const onLane = win.filter(i => ctx.lanes.has(line[i].k)).length;
        const centre = s0 + (w - 1) / 2;
        const off = Math.min(Math.abs(centre - mid), n - Math.abs(centre - mid));
        cands.push({ win, s: -100 * onCorr - 10 * onLane + off });
      }
      cands.sort((a, b) => a.s - b.s || a.win[0] - b.win[0]);
      for (const c of cands) if (crosses(new Set(c.win))) return c.win;
    }
    return null;
  }

  private isOpenStatus = (s: Status) => s === 'D' || s === 'O';
  private walkable = (i: number) => this.ctx.map.tiles[this.line[i].y][this.line[i].x].walkable;
  private next = (i: number) => (i + 1) % this.n;
  private prev = (i: number) => (i - 1 + this.n) % this.n;

  /** Ouvertures (composantes reliées à une porte) et leurs bornes, sur un statut donné. */
  private openings(status: Status[]): { comps: number[][]; stops: Map<number, number[]> } {
    const isOpen = (i: number) => status[i] === 'D' || status[i] === 'O';
    const seeds = status.map((s, i) => (s === 'D' ? i : -1)).filter(i => i >= 0);
    const seen = new Set<number>();
    const comps: number[][] = [];
    const stops = new Map<number, number[]>();
    for (const s of seeds) {
      if (seen.has(s)) continue;
      const st = lineStretch(this.n, [s], isOpen);
      st.opening.forEach(i => seen.add(i));
      stops.set(comps.length, st.stops);
      comps.push(st.opening);
    }
    return { comps, stops };
  }

  private span(idx: number[]): number {
    const xs = idx.map(i => this.line[i].x);
    const ys = idx.map(i => this.line[i].y);
    return Math.max(Math.max(...xs) - Math.min(...xs) + 1, Math.max(...ys) - Math.min(...ys) + 1);
  }

  /** Plan complet sur l'état courant (refus compris). */
  public plan(): EnclosurePlan {
    const status = this.base.map((s, i) => (this.refused.has(i) ? (this.ctx.map.tiles[this.line[i].y][this.line[i].x].walkable ? 'O' : 'N') : s));
    // 2. Élargir les ouvertures trop étroites ou en coin.
    for (let iter = 0; iter < 12; iter++) {
      const { comps, stops } = this.openings(status);
      let changed = false;
      comps.forEach((comp, c) => {
        if (changed || (comp.length >= 3 && this.span(comp) >= 3)) return;
        // Seule une tuile hôte marchable ouvre la porte (un arbre du semis resterait en travers).
        const options = stops.get(c)!.filter(i => status[i] === 'H' && this.walkable(i));
        if (options.length === 0) return;
        // L'ouverture s'étend de préférence le long d'un côté, sans prendre un angle.
        const best = options.map(i => ({ i, s: this.span([...comp, i]), c: this.line[i].corner ? 1 : 0 }))
          .sort((a, b) => b.s - a.s || a.c - b.c || a.i - b.i)[0];
        status[best.i] = 'O';
        changed = true;
      });
      if (!changed) break;
    }
    // 2 bis (v1.3). Élargir à `WIDE_DOOR` les ouvertures qui touchent un goulet signalé.
    if (this.widenAt.size > 0) {
      for (let iter = 0; iter < 4 * WIDE_DOOR; iter++) {
        const { comps, stops } = this.openings(status);
        let changed = false;
        comps.forEach((comp, c) => {
          if (changed || comp.length >= WIDE_DOOR) return;
          const st = stops.get(c)!;
          if (![...comp, ...st].some(i => this.widenAt.has(this.line[i].k))) return;
          const options = st.filter(i => status[i] === 'H' && this.walkable(i));
          if (options.length === 0) return;
          const best = options.map(i => ({ i, s: this.span([...comp, i]), c: this.line[i].corner ? 1 : 0 }))
            .sort((a, b) => a.c - b.c || b.s - a.s || a.i - b.i)[0];
          status[best.i] = 'O';
          changed = true;
        });
        if (!changed) break;
      }
    }
    // 3. Bornes des ouvertures ; tronçons ; abandon des tronçons courts sans porte.
    const frames = new Set<number>();
    const { stops } = this.openings(status);
    for (const st of stops.values()) for (const i of st) if (status[i] === 'H') frames.add(i);
    // Un tronçon de 1 ou 2 tuiles sans porte est abandonné ; coincé entre deux portes sur un même côté
    // (sans angle), il est abandonné aussi : les deux portes n'en font qu'une, encadrée par les tronçons voisins.
    let dropped = false;
    for (const run of this.runs(status)) {
      if (run.length > 2) continue;
      const between = frames.has(run[0]) && frames.has(run[run.length - 1]) && !run.some(i => this.line[i].corner) &&
        this.isOpenStatus(status[this.prev(run[0])]) && this.isOpenStatus(status[this.next(run[run.length - 1])]);
      if ((!run.some(i => frames.has(i)) || between) && run.every(i => this.walkable(i))) { for (const i of run) status[i] = 'O'; dropped = true; }
    }
    if (dropped) {
      frames.clear();
      for (const st of this.openings(status).stops.values()) for (const i of st) if (status[i] === 'H') frames.add(i);
    }
    // Porte contre un angle : si la tuile d'ouverture voisine de l'angle est constructible et que l'ouverture
    // garde 3 tuiles hors coin, le poteau de porte y passe et l'angle redevient un vrai angle.
    for (const f of [...frames]) {
      if (!this.line[f].corner) continue;
      for (const j of [this.prev(f), this.next(f)]) {
        if (status[j] !== 'O' || this.base[j] !== 'H' || this.refused.has(j) || !this.walkable(j)) continue;
        status[j] = 'H';
        if (this.openings(status).comps.every(c => c.length >= 3 && this.span(c) >= 3)) break;
        status[j] = 'O';
      }
    }
    frames.clear();
    for (const st of this.openings(status).stops.values()) for (const i of st) if (status[i] === 'H') frames.add(i);
    const pieces: Planned[] = [];
    for (const run of this.runs(status)) pieces.push(...this.pieces(run, status, frames, run.length === this.n));
    return { pieces, status, frames };
  }

  /** Suites maximales de tuiles hôtes, dans l'ordre de la ligne à partir de `start`. */
  private runs(status: Status[]): number[][] {
    const out: number[][] = [];
    let cur: number[] = [];
    for (let s = 0; s < this.n; s++) {
      const i = (this.start + s) % this.n;
      if (status[i] === 'H') cur.push(i);
      else if (cur.length > 0) { out.push(cur); cur = []; }
    }
    if (cur.length > 0) out.push(cur);
    return out;
  }

  private pieces(run: number[], status: Status[], frames: Set<number>, cyclic: boolean): Planned[] {
    const { line } = this;
    const fam = this.spec.family;
    const m = run.length;
    type Role = { kind: 'post' | 'gate' | 'corner' | 'straight'; rot: Rot; axis?: 'h' | 'v' };
    const roles: Role[] = run.map((i, p) => {
      let a: number | null = p > 0 ? run[p - 1] : cyclic ? run[m - 1] : null;
      let b: number | null = p < m - 1 ? run[p + 1] : cyclic ? run[0] : null;
      // Une extrémité contre du terrain infranchissable se prolonge virtuellement (raccord permis).
      if (a === null && status[this.prev(i)] === 'T') a = this.prev(i);
      if (b === null && status[this.next(i)] === 'T') b = this.next(i);
      if (a === null || b === null) return { kind: frames.has(i) ? 'gate' : 'post', rot: 0 };
      const da = dirTo(line[i], line[a]);
      const db = dirTo(line[i], line[b]);
      if (da === OPP[db]) return { kind: 'straight', rot: 0, axis: da === 'e' || da === 'w' ? 'h' : 'v' };
      return { kind: 'corner', rot: CORNER_ROT[[da, db].sort().join(',')] };
    });
    const out: Planned[] = [];
    const add = (pieceId: string, idx: number[], rot: Rot) => {
      const x = Math.min(...idx.map(i => line[i].x));
      const y = Math.min(...idx.map(i => line[i].y));
      const placement: Placement = { pieceId, x, y, rot, variant: 0, roomId: this.ctx.room.id };
      out.push({ placement, idx, key: `${pieceId}@${x},${y},${rot}` });
    };
    const top = (i: number) => tileTopY(this.ctx.map, line[i].x, line[i].y, this.ctx.surface);
    const wallRelief = requireKitPiece(fam.wall).maxRelief;
    const slopePairOk = requireKitPiece(fam.wall).tris <= 2 * requireKitPiece(fam.half).tris;
    for (let p = 0; p < m; p++) {
      const i = run[p];
      const r = roles[p];
      if (r.kind === 'gate') { add(fam.gate, [i], 0); continue; }
      if (r.kind === 'post') { add(fam.post, [i], 0); continue; }
      if (r.kind === 'corner') { add(fam.corner, [i], r.rot); continue; }
      const rot: Rot = r.axis === 'h' ? 0 : 1;
      const q = p + 1 < m ? run[p + 1] : -1;
      // v1.4 : module de 2 sur deux tuiles de même niveau, et aussi sur pente douce (écart de cote sous le dénivelé
      // admis par la pièce) quand il ne coûte pas plus de triangles que deux modules de 1 (budget du kit, 45 000 par
      // carte) ; le moteur tranche, et un refus sépare le module en deux modules de 1.
      const dTop = q >= 0 ? Math.abs(top(i) - top(q)) : Infinity;
      if (q >= 0 && roles[p + 1].kind === 'straight' && roles[p + 1].axis === r.axis && !this.noPair.has(i) && !this.noPair.has(q) &&
        (dTop < 1e-6 || (dTop <= wallRelief + 1e-9 && slopePairOk))) {
        add(fam.wall, [i, q], rot);
        p++;
        continue;
      }
      add(fam.half, [i], rot);
    }
    return out.map(pl => this.withHeight(pl));
  }

  /** Variante `.tall` des pièces du côté nord (sauf poteaux de porte), si `tall` est retenu. */
  private withHeight(pl: Planned): Planned {
    if (!this.tall || !pl.idx.every(i => this.line[i].sides.includes('n'))) return pl;
    const id = tallVariantOf(pl.placement.pieceId);
    if (!id) return pl;
    return { ...pl, placement: { ...pl.placement, pieceId: id }, key: pl.key.replace(pl.placement.pieceId, id) };
  }

  /** Le côté nord tout entier passe-t-il la règle d'occultation en `.tall` ? */
  public northCanBeTall(plan: EnclosurePlan): boolean {
    const { map } = this.ctx;
    const north = plan.pieces.filter(p => p.idx.every(i => this.line[i].sides.includes('n')));
    if (north.length === 0) return false;
    return north.every(p => {
      const id = tallVariantOf(p.placement.pieceId);
      if (!id) return true;
      const d = requireKitPiece(id);
      return !shadowTiles(footprintCells(d, p.placement), d.height, map.width, map.height)
        .some(t => (map.reserved[t.y][t.x] & OCCLUSION_PROTECTED) !== 0);
    });
  }

  /**
   * Pose l'enceinte dans le groupe courant. Renvoie les poses validées. Chaque pièce a son propre groupe
   * imbriqué pour pouvoir reprendre la fin du plan après un refus.
   */
  public build(maxAttempts = 160): Planned[] {
    const { session } = this.ctx;
    let plan = this.plan();
    this.tall = this.spec.tallNorth && this.northCanBeTall(plan);
    const placed: Planned[] = [];
    let attempts = 0;
    for (let iter = 0; iter < 40; iter++) {
      plan = this.plan();
      let m = 0;
      while (m < placed.length && m < plan.pieces.length && placed[m].key === plan.pieces[m].key) m++;
      while (placed.length > m) { session.rollback(); placed.pop(); }
      let failed: Planned | null = null;
      for (let j = m; j < plan.pieces.length; j++) {
        if (attempts++ >= maxAttempts) break;
        const piece = plan.pieces[j];
        session.begin();
        if (this.ctx.place(piece.placement)) { placed.push(piece); continue; }
        session.rollback();
        failed = piece;
        break;
      }
      if (!failed || attempts >= maxAttempts) break;
      if (failed.idx.length === 2 && !failed.idx.some(i => this.noPair.has(i))) failed.idx.forEach(i => this.noPair.add(i));
      else failed.idx.forEach(i => this.refused.add(i));
    }
    for (let j = 0; j < placed.length; j++) session.commit();
    return placed;
  }

  /** Part des tuiles couvrables des côtés bâtis effectivement couvertes par les poses de la salle. */
  public coverage(): number {
    const { map } = this.ctx;
    const coverable = this.line.filter((t, i) => this.mask[i] && map.reserved[t.y][t.x] === 0 && !terrainBlocked(map, t.x, t.y) &&
      !this.ctx.cellsOfRooms.has(t.k) && !this.ctx.cellsOfCorridors.has(t.k));
    if (coverable.length === 0) return 0;
    const covered = new Set<number>();
    const halo = new Set<number>();
    for (const p of map.placements) {
      if (p.roomId !== this.ctx.room.id) continue;
      const d = requireKitPiece(p.pieceId);
      // v1.2 : un bâtiment adossé à la ligne la ferme aussi ; son liseré, que le mur ne peut prendre, n'est pas compté.
      const building = d.tags.includes('building');
      if (!(d.tags.includes('wall') || d.tags.includes('corner') || d.tags.includes('post') || building)) continue;
      for (const c of footprintCells(d, p)) covered.add(c.y * map.width + c.x);
      if (building) for (const c of haloCells(d, p, map.width, map.height)) halo.add(c.y * map.width + c.x);
    }
    const counted = coverable.filter(t => covered.has(t.k) || !halo.has(t.k));
    return counted.length === 0 ? 0 : counted.filter(t => covered.has(t.k)).length / counted.length;
  }

  /** Ouvertures et bornes prévues sur la carte d'origine (pour les autres salles). */
  public staticOpenings(): { open: number[]; frames: number[] } {
    const plan = this.plan();
    const { comps } = this.openings(plan.status);
    return { open: comps.flat().map(i => this.line[i].k), frames: [...plan.frames].map(i => this.line[i].k) };
  }
}
