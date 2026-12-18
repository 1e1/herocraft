/**
 * [SPEC-DRS-003] Générateur d'architecture v1 (jalon H5) : habille chaque salle selon son type.
 *
 * Le générateur propose, le moteur (`DressingSession.tryPlace`) dispose : un refus est une information,
 * pas une erreur. Par salle, dans l'ordre des ids, une transaction de groupe :
 *   begin → ancre → dépendances → enceinte → props en amas → accents → ambiance → commit.
 * Chaîne de repli : gabarit complet → gabarit réduit (sans enceinte) → salle nue (rollback).
 * Sous-graines : `<graine>:<chunk>:<niveau>:room<id>:<passe>` ; candidats énumérés ligne par ligne,
 * départagés par score + bruit de la sous-graine, puis par indice de tuile et rotation.
 */
import type { PRNG } from '../../math/prng';
import type { SurfaceOptions } from '../../terrain/surface';
import type { FunctionalRoom, GeneratedMap, PropType, RoomDressingLevel } from '../../types';
import { footprintCells, haloCells, rotatedSize, FootprintCell } from '../geometry';
import { shadowTiles } from '../occlusion';
import { KIT_MAX_SOURCE_MESHES, KIT_TRIANGLE_BUDGET, kitSourceMeshCount, kitTriangleCount, requireKitPiece } from '../kit';
import { OCCLUSION_PROTECTED, type DressingSession } from '../session';
import type { PieceDef, Placement, Rot } from '../types';
import { OLD_THEMED_PROPS, enclosureCoverage, gateChecks, isAnchorPiece, isBlockingProp, isWallPiece } from './audit';
import { PlaceStats, RoomContext } from './context';
import { buildEnclosure } from './enclosure';
import { AmbientSpec, ClusterSpec, StageSpec, THEMES, Theme, themeOf } from './themes';

export { THEMES, themeOf, themePieces } from './themes';
export type { ThemeId } from './themes';
export { OLD_THEMED_PROPS } from './audit';

/** Part minimale de la couronne couverte pour qu'une enceinte compte (gabarit complet). */
export const MIN_ENCLOSURE_COVERAGE = 0.5;
/** Part maximale des tuiles d'une salle bloquées par ses props et ancres (hors enceinte). */
const MAX_BLOCKED_RATIO = 0.25;
/** Tentatives du moteur par pièce recherchée. */
const TRIES = 24;

export interface ArchitectureOptions {
  surface: SurfaceOptions;
  /** Préfixe des sous-graines (graine de la carte et chunk). */
  seed: string;
  /** Salles à laisser nues (option de test DET-1). */
  skipRooms?: readonly number[];
  /** Salles qui ont gardé leurs anciens props (nues d'une passe précédente) : laissées nues. */
  oldPropRooms?: readonly number[];
}

export interface ArchitectureResult {
  levels: RoomDressingLevel[];
  stats: PlaceStats;
  rooms: { id: number; theme: string; level: RoomDressingLevel; failures: string[] }[];
}

/**
 * Retire des cellules des salles listées les anciens props thématiques de `props.ts` (le kit les
 * remplace). À appeler AVANT tout calcul qui dépend des props (marchabilité, spawn, squelette).
 * Renvoie, par salle, le nombre de props retirés.
 */
export function stripOldProps(props: (PropType | null)[][], rooms: readonly FunctionalRoom[], roomIds: ReadonlySet<number>): Map<number, number> {
  const removed = new Map<number, number>();
  for (const room of rooms) {
    if (!roomIds.has(room.id)) continue;
    let n = 0;
    for (const c of room.cells) {
      const p = props[c.y][c.x];
      if (p !== null && OLD_THEMED_PROPS.includes(p)) { props[c.y][c.x] = null; n++; }
    }
    removed.set(room.id, n);
  }
  return removed;
}

/**
 * Habille toutes les salles de la carte par la session ouverte ; écrit `room.dressing`.
 * Une salle est un groupe : validé au niveau atteint, ou annulé (salle nue) si l'ancre manque, si rien
 * d'autre ne passe ou si le budget VIS-2 de la carte serait dépassé.
 */
export function dressArchitecture(map: GeneratedMap, session: DressingSession, opts: ArchitectureOptions): ArchitectureResult {
  const stats: PlaceStats = { attempts: 0, refusals: {} };
  const levels: RoomDressingLevel[] = [];
  const rooms: ArchitectureResult['rooms'] = [];
  const skip = new Set(opts.skipRooms ?? []);
  const kept = new Set(opts.oldPropRooms ?? []);
  const ordered = [...map.rooms].sort((a, b) => a.id - b.id);
  // Allées et poteaux de porte de toutes les salles, sur la carte avant tout habillage : aucune salle
  // ne pose de pièce bloquante sur la porte d'une voisine.
  const contexts = new Map(ordered.map(r => [r.id, new RoomContext(map, session, r, opts.surface, stats, opts.seed)]));
  const lanes = new Set([...contexts.values()].flatMap(c => [...c.lanes]));
  const gateSlots = new Set([...contexts.values()].flatMap(c => [...c.gateSlots]));
  for (const c of contexts.values()) { c.lanes = lanes; c.gateSlots = gateSlots; }
  for (const room of ordered) {
    let level: RoomDressingLevel = 'bare';
    let failures: string[] = [skip.has(room.id) ? 'skipped' : 'old-props'];
    const theme = THEMES[themeOf(room.poi)];
    if (!skip.has(room.id) && !kept.has(room.id)) {
      const ctx = contexts.get(room.id)!;
      session.begin();
      const planner = new RoomPlanner(ctx, theme);
      const reached = planner.run();
      failures = planner.failures;
      if (reached && withinBudget(map)) {
        session.commit();
        level = reached;
      } else {
        if (reached) failures.push('budget');
        session.rollback();
      }
    }
    room.dressing = level;
    levels[room.id] = level;
    rooms.push({ id: room.id, theme: theme.id, level, failures });
  }
  return { levels, stats, rooms };
}

function withinBudget(map: GeneratedMap): boolean {
  return kitSourceMeshCount(map.placements) <= KIT_MAX_SOURCE_MESHES && kitTriangleCount(map.placements) <= KIT_TRIANGLE_BUDGET;
}

// -------------------------------------------------------------------------------------------

class RoomPlanner {
  private readonly cx: number;
  private readonly cy: number;
  private anchor: Placement | null = null;
  private props = 0;
  private others = 0;
  /** Ce qui a manqué au gabarit complet (ou fait échouer la salle). */
  public readonly failures: string[] = [];

  constructor(private readonly ctx: RoomContext, private readonly theme: Theme) {
    this.cx = ctx.room.centerX;
    this.cy = ctx.room.centerY;
  }

  /**
   * Du grossier au fin. Gabarit complet = ancre, dépendances (minimum du thème), enceinte couvrant au
   * moins la moitié de la couronne (thèmes à enceinte) ou props (minimum du thème, autres thèmes).
   * Repli sur place : si une dépendance manque, l'enceinte n'est pas tentée ; si l'enceinte ne couvre
   * pas assez, son groupe est annulé ; la salle est alors « réduite » (ancre + dépendances + props).
   */
  public run(): RoomDressingLevel | null {
    const { ctx, theme } = this;
    // 1. Ancre (la première de la liste qui passe)
    const rngA = ctx.rng('anchor');
    for (const id of theme.anchors) {
      this.anchor = this.tryList(this.enumerate(id, rngA, (cells, d, p) => this.anchorOk(cells, d, p), (cells, d, p) => this.anchorScore(cells, d, p), 1.5, true));
      if (this.anchor) break;
    }
    if (!this.anchor) { this.failures.push('anchor'); return null; }
    let full = true;

    // 2. Dépendances
    const rngD = ctx.rng('deps');
    let deps = 0;
    for (const spec of theme.deps) {
      const n = rngD.rangeInt(spec.count[0], spec.count[1]);
      // Liseré hors couronne exigé, sauf tant que le minimum du thème n'est pas atteint.
      for (let i = 0; i < n; i++) if (this.placeRule(spec, rngD, deps >= theme.minDeps ? 'strict' : 'prefer')) deps++;
    }
    if (deps < theme.minDeps) { full = false; this.failures.push('deps'); }
    this.others += deps;

    // 3. Enceinte, dans son propre groupe
    if (theme.enclosure && full) {
      ctx.session.begin();
      buildEnclosure(ctx, theme.enclosure, ctx.rng('enclosure'));
      if (enclosureCoverage(ctx.map, ctx.room) < MIN_ENCLOSURE_COVERAGE) { ctx.session.rollback(); full = false; this.failures.push('enclosure'); }
      else if (!this.gatesOk()) { ctx.session.rollback(); full = false; this.failures.push('gates'); }
      else ctx.session.commit();
    }

    // 4. Props en amas, puis accents ; 5. ambiance non bloquante. Groupe annulé s'il ferme une porte.
    ctx.session.begin();
    const before = { props: this.props, others: this.others };
    if (theme.clusters) this.clusters(theme.clusters, ctx.rng('props'));
    if (theme.accents) {
      const rngP = ctx.rng('accents');
      const n = rngP.rangeInt(theme.accents.count[0], theme.accents.count[1]);
      for (let i = 0; i < n; i++) if (this.placeRule(theme.accents, rngP, 'free')) this.props++;
    }
    const rngM = ctx.rng('ambient');
    for (const spec of theme.ambient) this.ambient(spec, rngM);
    if (this.gatesOk()) ctx.session.commit();
    else {
      ctx.session.rollback();
      this.props = before.props;
      this.others = before.others;
      this.failures.push('props-gates');
    }

    if (!theme.enclosure && this.props < theme.minProps) { full = false; this.failures.push('props'); }
    if (full) return 'full';
    if (this.props + this.others >= 1) return 'reduced';
    this.failures.push('empty');
    return null;
  }

  /** Les portes de l'enceinte de la salle restent conformes (oracle A5, NAV-9). */
  private gatesOk(): boolean {
    return gateChecks(this.ctx.map, this.ctx.room.id).every(g => g.ok);
  }

  // ----- énumération -----

  /**
   * Candidats d'une pièce dans la boîte de la salle, filtrés par `accept` puis par les règles locales
   * du moteur qu'il est inutile de lui soumettre (ombre d'une pièce haute sur une tuile protégée), triés
   * par score + bruit de la sous-graine (tirage dans l'ordre d'énumération), puis indice et rotation.
   */
  private enumerate(
    id: string,
    rng: PRNG,
    accept: (cells: FootprintCell[], d: PieceDef, p: Placement) => boolean,
    score: (cells: FootprintCell[], d: PieceDef, p: Placement) => number,
    jitter: number,
    face = false
  ): Placement[] {
    const { ctx } = this;
    const d = requireKitPiece(id);
    const square = d.footprint.w === d.footprint.h;
    const rots: Rot[] = square ? [0] : [0, 1];
    const out: { p: Placement; s: number; k: number }[] = [];
    const { x0, y0, x1, y1 } = ctx.box;
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const k0 = y * ctx.W + x;
        if (!ctx.cells.has(k0) && !ctx.rim.has(k0)) continue;
        for (const rot of rots) {
          const { w, h } = rotatedSize(d, rot);
          if (x + w > ctx.W || y + h > ctx.H) continue;
          const p: Placement = { pieceId: id, x, y, rot, variant: 0, roomId: ctx.room.id };
          const cells = footprintCells(d, p);
          if (!accept(cells, d, p) || this.shadowed(cells, d)) continue;
          const s = score(cells, d, p) + rng.next() * jitter;
          if (square) p.rot = face ? this.facing(cells) : (rng.rangeInt(0, 3) as Rot);
          else if (rng.next() < 0.5) p.rot = (rot + 2) as Rot;
          out.push({ p, s, k: k0 * 4 + rot });
        }
      }
    }
    out.sort((a, b) => a.s - b.s || a.k - b.k);
    return out.map(o => o.p);
  }

  private tryList(cands: Placement[], limit = TRIES): Placement | null {
    for (const p of cands.slice(0, limit)) if (this.ctx.place(p)) return p;
    return null;
  }

  // ----- prédicats -----

  private key(c: { x: number; y: number }) { return c.y * this.ctx.W + c.x; }

  /** Tuile libre pour une pièce : sol sec, hors squelette, hors empreinte et liseré existants. */
  private free(c: { x: number; y: number }, blocking: boolean): boolean {
    const { map } = this.ctx;
    const t = map.tiles[c.y][c.x];
    if (map.reserved[c.y][c.x] !== 0 || map.dressingOccupancy[c.y][c.x] !== 0) return false;
    if (t.isWater || t.fluid !== 'NONE' || t.isCliff) return false;
    if (blocking && (this.ctx.lanes.has(this.key(c)) || this.ctx.gateSlots.has(this.key(c)))) return false;
    // Une pièce non bloquante ne dégage pas le semis (un raccourci changerait les coûts) : tuile nue.
    return blocking || (t.walkable && t.prop === null);
  }

  /** Règle d'occultation du moteur, appliquée d'avance pour ne pas gaspiller de tentatives. */
  private shadowed(cells: FootprintCell[], d: PieceDef): boolean {
    if (!this.tall(d)) return false;
    const { map } = this.ctx;
    return shadowTiles(cells, d.height, map.width, map.height).some(t => (map.reserved[t.y][t.x] & OCCLUSION_PROTECTED) !== 0);
  }

  /** Tuiles de couronne sous le liseré de la pièce (autant de tuiles perdues pour l'enceinte). */
  private haloOnRim(d: PieceDef, p: Placement): number {
    return haloCells(d, p, this.ctx.W, this.ctx.H).filter(c => this.ctx.rim.has(this.key(c))).length;
  }

  /**
   * Tuile à distance de Tchebychev ≤ r d'une porte : embouchure de la salle, ou tuile de couronne
   * marchable traversée par le squelette (une ouverture aussi).
   */
  private nearDoor(c: { x: number; y: number }, r: number): boolean {
    const { map, W } = this.ctx;
    for (let y = c.y - r; y <= c.y + r; y++) {
      for (let x = c.x - r; x <= c.x + r; x++) {
        const k = y * W + x;
        if (this.ctx.mouths.has(k)) return true;
        if (this.ctx.rim.has(k) && (map.reserved[y][x] & 3) !== 0 && map.tiles[y][x].walkable) return true;
      }
    }
    return false;
  }

  private inRoom = (c: { x: number; y: number }) => this.ctx.cells.has(this.key(c));
  private inRoomOrRim = (c: { x: number; y: number }) => this.ctx.cells.has(this.key(c)) || this.ctx.rim.has(this.key(c));
  private tall = (d: PieceDef) => d.height > 1.2;
  private center(cells: { x: number; y: number }[]) {
    return { x: cells.reduce((s, c) => s + c.x, 0) / cells.length, y: cells.reduce((s, c) => s + c.y, 0) / cells.length };
  }

  /** Rotation qui tourne la façade (sud à la rotation 0) vers le centre de la salle. */
  private facing(cells: FootprintCell[]): Rot {
    const c = this.center(cells);
    const vx = this.cx - c.x;
    const vy = this.cy - c.y;
    if (Math.abs(vy) >= Math.abs(vx)) return vy >= 0 ? 0 : 2;
    return vx > 0 ? 3 : 1;
  }

  private blocks = (d: PieceDef) => d.pathMask.includes(1);

  private anchorOk(cells: FootprintCell[], d: PieceDef, _p: Placement): boolean {
    // L'ancre est dans la salle pour moitié au moins ; elle peut mordre la couronne (ligne de l'enceinte),
    // mais pas près d'une porte, que seuls des poteaux encadrent.
    if (!cells.every(this.inRoomOrRim) || cells.filter(this.inRoom).length * 2 < cells.length) return false;
    if (cells.some(c => !this.inRoom(c) && this.nearDoor(c, 1))) return false;
    if (!cells.every(c => this.free(c, this.blocks(d)))) return false;
    // Ancre haute : moitié nord de la salle.
    return !this.tall(d) || cells.every(c => c.y <= this.cy - 1);
  }

  private anchorScore(cells: FootprintCell[], d: PieceDef, p: Placement): number {
    const c = this.center(cells);
    const ty = this.tall(d) ? this.cy - this.ctx.room.radiusY / 2 : this.cy;
    return Math.abs(c.x - this.cx) + 2 * Math.abs(c.y - ty) + 1.5 * cells.filter(k => !this.inRoom(k)).length + 1.5 * this.haloOnRim(d, p);
  }

  /** Index de la pose qui couvre chaque tuile. */
  private owners(): Int32Array {
    const { map } = this.ctx;
    const owner = new Int32Array(map.width * map.height).fill(-1);
    map.placements.forEach((p, i) => { for (const c of footprintCells(requireKitPiece(p.pieceId), p)) owner[this.key(c)] = i; });
    return owner;
  }

  /** Une cellule touche (4-voisinage) un mur, un prop bloquant ou une ancre sans liseré. */
  private touchesStructure(cells: FootprintCell[], owner: Int32Array): boolean {
    const { map } = this.ctx;
    const own = new Set(cells.map(c => this.key(c)));
    return cells.some(c => this.ctx.neighbours4(this.key(c)).some(n => {
      if (own.has(n) || owner[n] < 0) return false;
      const d = requireKitPiece(map.placements[owner[n]].pieceId);
      return isWallPiece(d) || isBlockingProp(d) || (isAnchorPiece(d) && d.noBuildHalo === 0 && this.blocks(d));
    }));
  }

  private blockedRatioOk(extra: number): boolean {
    const { map, room } = this.ctx;
    let blocked = 0;
    for (const p of map.placements) {
      if (p.roomId !== room.id) continue;
      const d = requireKitPiece(p.pieceId);
      if (isWallPiece(d)) continue;
      blocked += footprintCells(d, p).filter(c => c.cell === 1 && this.inRoom(c)).length;
    }
    return blocked + extra <= MAX_BLOCKED_RATIO * room.cells.length;
  }

  // ----- étapes -----

  /**
   * Pose une pièce de la liste selon sa règle ; renvoie vrai si posée. Une dépendance garde son liseré
   * hors de la couronne, pour laisser passer l'enceinte qui vient après elle : exigé (`strict`) ou
   * seulement préféré (`prefer`, tant que le minimum du thème n'est pas atteint).
   */
  private placeRule(spec: StageSpec, rng: PRNG, rim: 'strict' | 'prefer' | 'free'): boolean {
    const dependency = rim !== 'free';
    const id = rng.pick(spec.pieces);
    const d = requireKitPiece(id);
    if (this.blocks(d) && !this.blockedRatioOk(d.pathMask.filter(v => v === 1).length)) return false;
    const anchorCells = footprintCells(requireKitPiece(this.anchor!.pieceId), this.anchor!);
    const ac = this.center(anchorCells);
    const base = (cells: FootprintCell[], p: Placement) => cells.every(this.inRoom) && cells.every(c => this.free(c, this.blocks(d))) &&
      (rim !== 'strict' || this.haloOnRim(d, p) === 0);
    const rimPenalty = (p: Placement) => (dependency ? 3 * this.haloOnRim(d, p) : 0);
    const southPenalty = (cells: FootprintCell[], p: Placement) => (this.tall(d) && cells.some(c => c.y >= this.cy) ? 6 : 0) + rimPenalty(p);
    let cands: Placement[];
    switch (spec.rule) {
      case 'north':
        cands = this.enumerate(id, rng,
          (cells, _d, p) => base(cells, p) && (!this.tall(d) || cells.every(c => c.y <= this.cy - 1)),
          (cells, _d, p) => { const c = this.center(cells); return Math.abs(Math.max(Math.abs(c.x - ac.x), Math.abs(c.y - ac.y)) - 2.5) + rimPenalty(p); }, 2, true);
        break;
      case 'ring': {
        const ring = this.ctx.map.placements.filter(p => p.roomId === this.ctx.room.id && spec.pieces.includes(p.pieceId))
          .map(p => this.center(footprintCells(requireKitPiece(p.pieceId), p)));
        const first = anchorCells[0];
        const last = anchorCells[anchorCells.length - 1];
        const dist = (c: { x: number; y: number }) => Math.max(first.x - c.x, 0, c.x - last.x, first.y - c.y, c.y - last.y);
        cands = this.enumerate(id, rng,
          (cells, _d, p) => base(cells, p) && cells.every(c => dist(c) >= 2 && dist(c) <= 3),
          (cells, _d, p) => { const c = this.center(cells); return -2 * Math.min(3, ...ring.map(r => Math.hypot(r.x - c.x, r.y - c.y))) + southPenalty(cells, p); }, 1);
        break;
      }
      case 'wall': {
        const owner = this.owners();
        cands = this.enumerate(id, rng,
          (cells, _d, p) => base(cells, p),
          (cells, _d, p) => (this.touchesStructure(cells, owner) ? 0 : 8) + southPenalty(cells, p), 2);
        break;
      }
      case 'any':
      default:
        cands = this.enumerate(id, rng, (cells, _d, p) => base(cells, p), (cells, _d, p) => southPenalty(cells, p), 4);
    }
    return this.tryList(cands) !== null;
  }

  /** Amas de 2 à 4 props bloquants, collés à un mur ou à un prop, plutôt au sud. */
  private clusters(spec: ClusterSpec, rng: PRNG): void {
    const n = rng.rangeInt(spec.clusters[0], spec.clusters[1]);
    for (let c = 0; c < n; c++) {
      const size = rng.rangeInt(spec.size[0], spec.size[1]);
      const placed: Placement[] = [];
      for (let i = 0; i < size; i++) {
        const id = rng.pick(spec.pieces);
        const d = requireKitPiece(id);
        if (!this.blockedRatioOk(d.pathMask.filter(v => v === 1).length)) return;
        const owner = this.owners();
        const mine = new Set(placed.flatMap(p => footprintCells(requireKitPiece(p.pieceId), p).map(k => this.key(k))));
        const touchesMine = (cells: FootprintCell[]) => cells.some(k => this.ctx.neighbours4(this.key(k)).some(nb => mine.has(nb)));
        const cands = this.enumerate(id, rng,
          cells => cells.every(this.inRoom) && cells.every(k => this.free(k, true)) && (placed.length === 0 || touchesMine(cells)),
          cells => (placed.length === 0 ? (this.touchesStructure(cells, owner) ? 0 : 6) : 0) + (cells.some(k => k.y < this.cy) && !this.tall(d) ? 2 : 0), 3);
        const p = this.tryList(cands, placed.length === 0 ? TRIES : 8);
        if (!p) break;
        placed.push(p);
        if (isBlockingProp(d)) this.props++; else this.others++;
      }
    }
  }

  /** Pièces d'ambiance non bloquantes, écartées les unes des autres (une seule de chaque ancre). */
  private ambient(spec: AmbientSpec, rng: PRNG): void {
    const { map, room } = this.ctx;
    const n = rng.rangeInt(spec.count[0], spec.count[1]);
    for (let i = 0; i < n; i++) {
      const id = rng.pick(spec.pieces);
      const d = requireKitPiece(id);
      if (isAnchorPiece(d) && map.placements.some(p => p.roomId === room.id && p.pieceId === id)) continue;
      const owner = this.owners();
      const ambient = map.placements.filter(p => p.roomId === room.id && !this.blocks(requireKitPiece(p.pieceId)))
        .flatMap(p => footprintCells(requireKitPiece(p.pieceId), p));
      const spaced = (cells: FootprintCell[]) => cells.every(c => ambient.every(a => Math.max(Math.abs(a.x - c.x), Math.abs(a.y - c.y)) >= 2));
      const byGate = (cells: FootprintCell[]) => cells.some(c => this.ctx.neighbours4(this.key(c)).some(nb =>
        owner[nb] >= 0 && requireKitPiece(map.placements[owner[nb]].pieceId).tags.includes('gate-post')));
      const score = (cells: FootprintCell[]) => {
        const c = this.center(cells);
        if (spec.rule === 'center') return Math.abs(c.x - this.cx) + Math.abs(c.y - this.cy);
        if (spec.rule === 'gate') return byGate(cells) ? 0 : 5;
        return 0;
      };
      const cands = this.enumerate(id, rng, cells => cells.every(this.inRoom) && cells.every(c => this.free(c, this.blocks(d))) && spaced(cells), score, 2);
      if (this.tryList(cands, 12)) this.others++;
    }
  }
}
