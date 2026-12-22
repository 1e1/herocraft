/**
 * [SPEC-DRS-002] Moteur de pose transactionnel.
 *
 * Toute pièce d'habillage passe par `DressingSession.tryPlace` : règles locales, application à la
 * carte, revalidation globale (le filet), puis validation ou annulation exacte. Les groupes
 * (`begin` / `commit` / `rollback`) annulent d'un coup toutes les poses d'une salle.
 *
 * Revalidation, par rapport à l'état AVANT la pose pour les poches, et par rapport à l'état à
 * l'ouverture de la session pour les buts et les coûts :
 *  (a) spawn → objectif, ancre de chaque sortie, chaque salle : encore atteints (NAV-4) ;
 *  (b) aucune ancre 2×2 atteignable avant ne devient inatteignable, sauf si elle touche l'empreinte
 *      ou le liseré de la pièce (NAV-7, « poche ») ; option `pocketTolerance` (v1.2, absente par défaut) :
 *      un groupe d'ancres ainsi isolé est toléré s'il est un « recoin mort » (petit, hors salle, hors
 *      réservation, sans prop de valeur ni sortie), et consigné dans `toleratedPockets` ;
 *  (c) distance BFS en ancres spawn → objectif et spawn → chaque sortie : inchangée (NAV-6), ni plus
 *      longue ni plus courte (le dégagement du semis peut ouvrir un raccourci).
 * Application : les cellules 1 deviennent infranchissables ; le semis (`tile.prop`) est retiré de toute
 * l'empreinte, et une cellule libre (0 ou 2) que seul un prop solide bloquait redevient marchable.
 * Aucun tirage aléatoire ; le résultat ne dépend que de l'état de la carte et de la pose.
 */
import { NavigationAnalyzer } from '../navigation/clearance';
import { NavSkeletonBuilder, RESERVED } from '../navigation/nav-skeleton';
import { ReachabilityGuard } from '../navigation/reachability';
import { DEFAULT_SURFACE_OPTIONS, SurfaceOptions, tileTopY } from '../terrain/surface';
import { GeneratedMap, MAP_CONFIG, Point, PropType, TileData } from '../types';
import { FootprintCell, footprintCells, haloCells } from './geometry';
import { DEFAULT_SHADOW_DIRECTION, SHADOW_FACTOR, shadowTiles } from './occlusion';
import type { PieceDef, Placement, SupportKind } from './types';

/** Bits de `GeneratedMap.dressingOccupancy`. */
export const OCCUPANCY = {
  /** Sous l'empreinte d'une pose (toutes cellules, même libres). */
  FOOTPRINT: 1,
  /** Dans le liseré non constructible d'une pose. */
  HALO: 2
} as const;

/** Raisons de refus, dans l'ordre où elles sont testées. */
export const REFUSAL_REASONS = [
  'unknown_piece', // pièce absente du catalogue de la session
  'out_of_bounds', // une cellule de l'empreinte sort de la carte
  'overlap',       // empreinte sur empreinte ou liseré d'une pose, ou liseré sur empreinte
  'objective',     // empreinte ou liseré sur l'objectif ou son liseré (RESERVED.OBJECTIVE) : NAV-8
  'reserved',      // cellule bloquée sur une tuile réservée (squelette)
  'support',       // tuile hors des supports acceptés ; lave et falaise toujours refusées
  'relief',        // dénivelé de surface sous l'empreinte > maxRelief (unités monde)
  'occlusion',     // pièce trop haute avec une tuile protégée dans son ombre de caméra
  'passage',       // cellule de passage obligé non franchissable par le héros 2×2
  'unreachable',   // (a) un but n'est plus atteint
  'pocket',        // (b) une ancre atteignable devient isolée
  'detour'         // (c) le coût d'un chemin vers un but change
] as const;

export type RefusalReason = (typeof REFUSAL_REASONS)[number];
export type PlaceResult = { ok: true } | { ok: false; reason: RefusalReason };

/**
 * Tuiles protégées par l'occultation en mode `'reserved'` : squelette, spawn, objectif, couloirs étroits.
 * `BORDER` seul n'en fait pas partie (les bandes de bord ne sont pas un chemin).
 */
export const OCCLUSION_PROTECTED = RESERVED.PATH | RESERVED.SPAWN | RESERVED.OBJECTIVE | RESERVED.CORRIDOR_NARROW;

export interface OcclusionOptions {
  enabled: boolean;
  /**
   * Tuiles qu'une pièce haute ne doit pas cacher : `'reserved'` (défaut) = tuiles portant un bit de
   * `OCCLUSION_PROTECTED` ; `'walkable'` = toute tuile marchable (règle d'origine, H3).
   */
  protect: 'reserved' | 'walkable';
  /** Plafond de hauteur (unités monde) pour une pièce ayant une tuile protégée dans son ombre. */
  maxHeightInFrontOfWalkable: number;
  /** Direction de l'ombre en tuiles. */
  direction: { dx: number; dy: number };
  /** Longueur d'ombre par unité de hauteur. */
  shadowFactor: number;
}

export const DEFAULT_OCCLUSION: Readonly<OcclusionOptions> = Object.freeze({
  enabled: true,
  protect: 'reserved',
  maxHeightInFrontOfWalkable: 1.2,
  direction: DEFAULT_SHADOW_DIRECTION,
  shadowFactor: SHADOW_FACTOR
});

export interface PocketTolerance {
  /** Taille maximale d'un recoin mort, en ancres 2×2 (4-connexes entre elles). */
  maxAnchors: number;
}

export interface DressingOptions {
  /** Mode de surface pour mesurer le dénivelé (défaut : terrasses). */
  surface?: SurfaceOptions;
  occlusion?: Partial<OcclusionOptions>;
  /**
   * Recoins morts tolérés (défaut : aucun, toute poche est refusée). Une pose qui isole des ancres
   * atteignables est acceptée si CHAQUE groupe isolé (ancres perdues hors empreinte et liseré, 4-connexes)
   * compte au plus `maxAnchors` ancres, ne touche aucune tuile de salle (`roomId`) ni réservée, et n'a dans
   * ses tuiles ou leur 8-voisinage ni prop de valeur (`VALUABLE_PROPS`, pièces `treasure` ou autel) ni sortie.
   */
  pocketTolerance?: PocketTolerance;
}

/** Props du semis qui donnent sa valeur à un recoin (minerai, coffre, autel, foyer de l'objectif). */
export const VALUABLE_PROPS: readonly PropType[] = ['ORE_VEIN_IRON', 'ORE_VEIN_GOLD', 'TREASURE_CHEST', 'RUNIC_ALTAR', 'CAMP_FIRE_SITE'];
/** Pièces du kit qui donnent sa valeur à un recoin, en plus de l'étiquette `treasure`. */
const VALUABLE_PIECES: readonly string[] = ['gen.altar', 'hlw.shrine'];

interface Snapshot {
  walkable: Uint8Array;
  buildable: Uint8Array;
  clearance: Int32Array;
  props: (PropType | null)[];
  occupancy: Uint8Array;
  foot: Uint8Array;
  halo: Uint16Array;
  placements: number;
  dist: Int32Array;
  pockets: number;
}

const HERO = MAP_CONFIG.HERO_SIZE;

/** Franchissabilité du seul terrain ([SPEC-NAV-001] sans les props) : ni falaise, ni lave, ni eau profonde. */
const terrainWalkable = (t: TileData) => !t.isCliff && t.fluid !== 'LAVA' && !(t.isWater && !t.isShallowWater);
const OK: PlaceResult = { ok: true };
const refuse = (reason: RefusalReason): PlaceResult => ({ ok: false, reason });

export class DressingSession {
  private readonly defs: Map<string, PieceDef>;
  private readonly surface: SurfaceOptions;
  private readonly occlusion: OcclusionOptions;
  private readonly width: number;
  private readonly height: number;
  private readonly tiles: TileData[];
  /** Nombre d'empreintes et de liserés par tuile (les liserés peuvent se superposer). */
  private readonly foot: Uint8Array;
  private readonly halo: Uint16Array;
  private readonly objectiveGoals: number[];
  private readonly exitGoals: number[];
  private readonly roomGoals: number[][];
  private readonly baseline: { objective: number; exits: number[]; rooms: boolean[] };
  /** Distances BFS en ancres depuis le spawn, état courant. */
  private dist: Int32Array;
  private readonly groups: Snapshot[] = [];
  private closed = false;
  private readonly pocketTolerance: PocketTolerance | null;
  private readonly pockets: number[][] = [];

  constructor(private readonly map: GeneratedMap, catalogue: readonly PieceDef[], options: DressingOptions = {}) {
    this.defs = new Map(catalogue.map(d => [d.id, d]));
    this.surface = options.surface ?? DEFAULT_SURFACE_OPTIONS;
    this.occlusion = { ...DEFAULT_OCCLUSION, ...options.occlusion };
    this.pocketTolerance = options.pocketTolerance ?? null;
    this.width = map.width;
    this.height = map.height;
    this.tiles = map.tiles.flat();
    const n = this.width * this.height;
    this.foot = new Uint8Array(n);
    this.halo = new Uint16Array(n);
    map.dressingOccupancy ??= Array.from({ length: this.height }, () => new Array(this.width).fill(0));
    for (const p of map.placements) {
      const def = this.defs.get(p.pieceId);
      if (!def) throw new Error(`[SPEC-DRS-002] Pose existante d'une pièce hors catalogue : ${p.pieceId}`);
      for (const c of footprintCells(def, p)) this.foot[this.key(c)]++;
      for (const c of haloCells(def, p, this.width, this.height)) this.halo[this.key(c)]++;
    }

    const W = this.width;
    const anchor = (p: Point) => p.x <= W - HERO && p.y <= this.height - HERO;
    this.objectiveGoals = ReachabilityGuard.objectiveApproaches(map.objective, HERO, this.width, this.height).map(p => this.key(p));
    this.exitGoals = map.exits.map(e => this.key(e.anchor));
    this.roomGoals = map.rooms.map(r => r.cells.filter(anchor).map(p => this.key(p)));
    this.dist = this.bfs();
    this.baseline = this.goals(this.dist);
  }

  /** Poses validées (groupes ouverts compris), dans l'ordre de pose : c'est `map.placements`. */
  public get placements(): readonly Placement[] {
    return this.map.placements;
  }

  /**
   * Recoins morts tolérés par les poses validées (groupes ouverts compris), un tableau d'ancres (indices
   * y·W + x, triés) par recoin. Toujours vide sans `pocketTolerance`.
   */
  public get toleratedPockets(): readonly (readonly number[])[] {
    return this.pockets;
  }

  /** Ouvre un groupe : tout ce qui suit pourra être annulé d'un coup. Les groupes s'imbriquent. */
  public begin(): void {
    this.assertOpen();
    this.groups.push(this.snapshot());
  }

  /** Valide le groupe courant (ses poses restent, et appartiennent au groupe parent s'il existe). */
  public commit(): void {
    this.assertOpen();
    if (!this.groups.pop()) throw new Error('[SPEC-DRS-002] commit() sans begin()');
  }

  /** Annule toutes les poses du groupe courant : la carte revient exactement à son état au begin(). */
  public rollback(): void {
    this.assertOpen();
    const s = this.groups.pop();
    if (!s) throw new Error('[SPEC-DRS-002] rollback() sans begin()');
    this.restore(s);
  }

  /** Ferme la session (aucun groupe ne doit rester ouvert) et renvoie les poses. */
  public close(): readonly Placement[] {
    this.assertOpen();
    if (this.groups.length > 0) throw new Error('[SPEC-DRS-002] close() avec un groupe ouvert');
    this.closed = true;
    return this.map.placements;
  }

  public tryPlace(p: Placement): PlaceResult {
    this.assertOpen();
    const def = this.defs.get(p.pieceId);
    if (!def) return refuse('unknown_piece');

    const cells = footprintCells(def, p);
    if (cells.some(c => c.x < 0 || c.y < 0 || c.x >= this.width || c.y >= this.height)) return refuse('out_of_bounds');
    const halo = haloCells(def, p, this.width, this.height);

    if (cells.some(c => this.foot[this.key(c)] > 0 || this.halo[this.key(c)] > 0)) return refuse('overlap');
    if (halo.some(c => this.foot[this.key(c)] > 0)) return refuse('overlap');

    const reserved = this.map.reserved;
    if ([...cells, ...halo].some(c => reserved[c.y][c.x] & RESERVED.OBJECTIVE)) return refuse('objective');
    if (cells.some(c => c.cell === 1 && reserved[c.y][c.x] !== 0)) return refuse('reserved');

    if (cells.some(c => !this.supports(def.support, c.x, c.y))) return refuse('support');

    let lo = Infinity;
    let hi = -Infinity;
    for (const c of cells) {
      const y = tileTopY(this.map, c.x, c.y, this.surface);
      if (y < lo) lo = y;
      if (y > hi) hi = y;
    }
    if (hi - lo > def.maxRelief) return refuse('relief');

    const occ = this.occlusion;
    if (occ.enabled && def.height > occ.maxHeightInFrontOfWalkable) {
      const shadow = shadowTiles(cells, def.height, this.width, this.height, occ.direction, occ.shadowFactor);
      const hidden = occ.protect === 'walkable'
        ? (t: Point) => this.map.tiles[t.y][t.x].walkable
        : (t: Point) => (reserved[t.y][t.x] & OCCLUSION_PROTECTED) !== 0;
      if (shadow.some(hidden)) return refuse('occlusion');
    }

    // Application, puis revalidation ; tout échec restaure l'instantané.
    const before = this.snapshot();
    for (const c of cells) {
      const t = this.map.tiles[c.y][c.x];
      if (t.prop !== null) {
        // Dégagement du semis : seul un prop solide rendait la tuile infranchissable ; sans lui, le
        // terrain décide (falaise, lave et eau profonde restent bloquantes).
        if (!t.walkable && NavigationAnalyzer.isSolidObstacle(t.prop) && terrainWalkable(t)) t.walkable = true;
        t.prop = null;
      }
      if (c.cell === 1) t.walkable = false;
      t.buildable = false;
      this.foot[this.key(c)]++;
      this.writeOccupancy(c);
    }
    for (const c of halo) {
      this.map.tiles[c.y][c.x].buildable = false;
      this.halo[this.key(c)]++;
      this.writeOccupancy(c);
    }
    this.map.placements.push(p);
    this.recomputeClearance();

    const failure = this.revalidate(def, p, cells, halo);
    if (failure) {
      this.restore(before);
      return refuse(failure);
    }
    return OK;
  }

  // -------------------------------------------------------------------------------------------

  private revalidate(def: PieceDef, p: Placement, cells: FootprintCell[], halo: Point[]): RefusalReason | null {
    if (!this.passagesOpen(def, p, cells)) return 'passage';

    const dist = this.bfs();
    const now = this.goals(dist);
    const base = this.baseline;
    if (base.objective >= 0 && now.objective < 0) return 'unreachable';
    if (base.exits.some((d, i) => d >= 0 && now.exits[i] < 0)) return 'unreachable';
    if (base.rooms.some((r, i) => r && !now.rooms[i])) return 'unreachable';

    const W = this.width;
    const covered = new Uint8Array(W * this.height);
    for (const c of cells) covered[this.key(c)] = 1;
    for (const c of halo) covered[this.key(c)] = 1;
    const prev = this.dist;
    const lost: number[] = [];
    for (let k = 0; k < prev.length; k++) {
      if (prev[k] < 0 || dist[k] >= 0) continue;
      if (!(covered[k] || covered[k + 1] || covered[k + W] || covered[k + W + 1])) {
        if (!this.pocketTolerance) return 'pocket';
        lost.push(k);
      }
    }
    const dead = lost.length > 0 ? this.deadNooks(lost) : [];
    if (dead === null) return 'pocket';

    if (now.objective !== base.objective) return 'detour';
    if (now.exits.some((d, i) => d !== base.exits[i])) return 'detour';

    this.dist = dist;
    this.pockets.push(...dead);
    return null;
  }

  /**
   * Groupes 4-connexes des ancres perdues ; `null` si l'un d'eux n'est pas un recoin mort (trop grand, tuile de
   * salle ou réservée, prop ou pièce de valeur, sortie dans ses tuiles ou leur 8-voisinage).
   */
  private deadNooks(lost: number[]): number[][] | null {
    const W = this.width;
    const H = this.height;
    const max = this.pocketTolerance!.maxAnchors;
    const set = new Set(lost);
    const seen = new Set<number>();
    const groups: number[][] = [];
    const valuable = new Set<number>();
    for (const p of this.map.placements) {
      const def = this.defs.get(p.pieceId)!;
      if (def.tags.includes('treasure') || VALUABLE_PIECES.includes(def.id)) for (const c of footprintCells(def, p)) valuable.add(this.key(c));
    }
    const exits = new Set(this.map.exits.flatMap(e => [this.key(e.anchor), this.key(e)]));
    for (const start of lost) {
      if (seen.has(start)) continue;
      const group = [start];
      seen.add(start);
      for (let i = 0; i < group.length; i++) {
        const k = group[i];
        const x = k % W;
        for (const n of [k - W, k + W, x > 0 ? k - 1 : -1, x < W - 1 ? k + 1 : -1]) {
          if (n >= 0 && set.has(n) && !seen.has(n)) { seen.add(n); group.push(n); }
        }
        if (group.length > max) return null;
      }
      const tiles = new Set<number>();
      for (const k of group) for (const t of [k, k + 1, k + W, k + W + 1]) tiles.add(t);
      for (const t of tiles) {
        const x = t % W;
        const y = (t - x) / W;
        if (this.map.tiles[y][x].roomId !== undefined || this.map.reserved[y][x] !== 0) return null;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const nx = x + dx;
            const ny = y + dy;
            if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
            const n = ny * W + nx;
            const prop = this.map.tiles[ny][nx].prop;
            if ((prop !== null && VALUABLE_PROPS.includes(prop)) || valuable.has(n) || exits.has(n)) return null;
          }
        }
      }
      groups.push(group.sort((a, b) => a - b));
    }
    return groups;
  }

  /**
   * Chaque cellule de passage obligé doit rester marchable et être traversable par le héros :
   * deux ancres 2×2 de clearance ≥ 2 la contiennent, décalées d'un pas de part et d'autre du segment.
   * Axe de traversée : perpendiculaire au grand côté de l'empreinte tournée (y si w ≥ h).
   */
  private passagesOpen(def: PieceDef, p: Placement, cells: FootprintCell[]): boolean {
    const across = (p.rot % 2 === 0 ? def.footprint.w >= def.footprint.h : def.footprint.h >= def.footprint.w) ? 'y' : 'x';
    for (const c of cells) {
      if (c.cell !== 2) continue;
      if (!this.map.tiles[c.y][c.x].walkable) return false;
      // Nord-sud : ancres (x+d, y−1) puis (x+d, y) ; est-ouest : (x−1, y+d) puis (x, y+d), d ∈ {−1, 0}.
      const open = [-1, 0].some(d =>
        across === 'y'
          ? this.validAnchor(c.x + d, c.y - 1) && this.validAnchor(c.x + d, c.y)
          : this.validAnchor(c.x - 1, c.y + d) && this.validAnchor(c.x, c.y + d)
      );
      if (!open) return false;
    }
    return true;
  }

  private validAnchor(x: number, y: number): boolean {
    if (x < 0 || y < 0 || x > this.width - HERO || y > this.height - HERO) return false;
    return this.map.tiles[y][x].clearance >= HERO;
  }

  /** Une tuile relève-t-elle de l'un des supports ? Lave et falaise : jamais. */
  private supports(kinds: SupportKind[], x: number, y: number): boolean {
    const t = this.map.tiles[y][x];
    if (t.fluid === 'LAVA' || t.isCliff) return false;
    const dry = !t.isWater && t.fluid === 'NONE';
    if (kinds.includes('dry') && dry) return true;
    if (kinds.includes('water') && t.isWater) return true;
    if (kinds.includes('shore') && (dry || t.isWater)) {
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const n = this.map.tiles[y + dy]?.[x + dx];
          if (!n || (dx === 0 && dy === 0)) continue;
          if (dry ? n.isWater : !n.isWater && n.fluid === 'NONE') return true;
        }
      }
    }
    return false;
  }

  private goals(dist: Int32Array): { objective: number; exits: number[]; rooms: boolean[] } {
    let objective = -1;
    for (const k of this.objectiveGoals) if (dist[k] >= 0 && (objective < 0 || dist[k] < objective)) objective = dist[k];
    return {
      objective,
      exits: this.exitGoals.map(k => dist[k]),
      rooms: this.roomGoals.map(g => g.some(k => dist[k] >= 0))
    };
  }

  private bfs(): Int32Array {
    const clearance = this.map.tiles.map(r => r.map(t => t.clearance));
    return NavSkeletonBuilder.distances(clearance, this.map.heroSpawn);
  }

  private recomputeClearance(): void {
    const field = NavigationAnalyzer.computeClearanceField(this.map.tiles.map(r => r.map(t => t.walkable)));
    for (const t of this.tiles) t.clearance = field[t.y][t.x];
  }

  private writeOccupancy(c: Point): void {
    const k = this.key(c);
    this.map.dressingOccupancy[c.y][c.x] = (this.foot[k] > 0 ? OCCUPANCY.FOOTPRINT : 0) | (this.halo[k] > 0 ? OCCUPANCY.HALO : 0);
  }

  private snapshot(): Snapshot {
    const n = this.tiles.length;
    const s: Snapshot = {
      walkable: new Uint8Array(n),
      buildable: new Uint8Array(n),
      clearance: new Int32Array(n),
      props: new Array(n),
      occupancy: new Uint8Array(n),
      foot: this.foot.slice(),
      halo: this.halo.slice(),
      placements: this.map.placements.length,
      dist: this.dist,
      pockets: this.pockets.length
    };
    for (let k = 0; k < n; k++) {
      const t = this.tiles[k];
      s.walkable[k] = t.walkable ? 1 : 0;
      s.buildable[k] = t.buildable ? 1 : 0;
      s.clearance[k] = t.clearance;
      s.props[k] = t.prop;
      s.occupancy[k] = this.map.dressingOccupancy[t.y][t.x];
    }
    return s;
  }

  private restore(s: Snapshot): void {
    for (let k = 0; k < this.tiles.length; k++) {
      const t = this.tiles[k];
      t.walkable = s.walkable[k] === 1;
      t.buildable = s.buildable[k] === 1;
      t.clearance = s.clearance[k];
      t.prop = s.props[k];
      this.map.dressingOccupancy[t.y][t.x] = s.occupancy[k];
    }
    this.foot.set(s.foot);
    this.halo.set(s.halo);
    this.map.placements.length = s.placements;
    this.dist = s.dist;
    this.pockets.length = s.pockets;
  }

  private key(p: Point): number {
    return p.y * this.width + p.x;
  }

  private assertOpen(): void {
    if (this.closed) throw new Error('[SPEC-DRS-002] Session d’habillage fermée');
  }
}
