/**
 * [SPEC-DRS-003] Générateur d'architecture v1.1 : habille chaque salle selon son type et la variante de
 * gabarit tirée par sa sous-graine.
 *
 * Le générateur propose, le moteur (`DressingSession.tryPlace`) dispose : un refus est une information,
 * pas une erreur. Par salle, dans l'ordre des ids, une transaction de groupe :
 *   begin → ancre → dépendances → enceinte rectangulaire → props en amas → accents → ambiance → commit.
 * Chaîne de repli : gabarit complet → gabarit réduit (sans enceinte) → salle nue (rollback).
 * Sous-graines : `<graine>:<chunk>:<niveau>:room<id>:<passe>` ; candidats énumérés ligne par ligne,
 * départagés par score + bruit de la sous-graine, puis par indice de tuile et rotation.
 * Budget VIS-2 (semis + poses ≤ 35 maillages sources) : la liste des maillages permis est fixée d'avance pour la
 * carte (`MeshBudget`) ; une pièce hors de cette liste n'est pas tentée.
 * v1.3 (plateau 72×40 avec eau) : salle-carrefour quand le plan d'enceinte prévoit plus de 2 ouvertures ; contrôle
 * des goulets et de la capacité à 4 héros après l'enceinte et après les props (`chokepoints.ts`) ; aucune pièce
 * bloquante près du départ.
 */
import { PRNG } from '../../math/prng';
import type { SurfaceOptions } from '../../terrain/surface';
import type { FunctionalRoom, GeneratedMap, PropType, RoomDressingLevel } from '../../types';
import { footprintCells, haloCells, rotatedSize, FootprintCell } from '../geometry';
import { shadowTiles } from '../occlusion';
import { KIT_MAX_SOURCE_MESHES, kitSourceMeshOf, requireKitPiece } from '../kit';
import { legacyBudget, legacyPropPieces, semisAllowance } from '../legacy-props';
import { OCCLUSION_PROTECTED, type DressingSession } from '../session';
import type { PieceDef, Placement, Rot } from '../types';
import { EnclosureKind, NATURE_PROPS, OLD_THEMED_PROPS, RECT_SHIFT, Rect, chooseRect, gateChecks, isAnchorPiece, isBlockingProp, isWallPiece } from './audit';
import { heroCuts, holdsFourMobile, newCuts, roomWalkable } from './chokepoints';
import { PlaceStats, RoomContext } from './context';
import { EnclosureBuilder, EnclosurePlan, FAMILIES, sideMask } from './enclosure';
import { AmbientSpec, ClusterSpec, StageSpec, THEMES, Variant, themeOf } from './themes';

export { THEMES, themeOf, themePieces, variantPieces } from './themes';
export type { ThemeId, Variant } from './themes';
export { OLD_THEMED_PROPS } from './audit';

/** Part maximale des tuiles d'une salle bloquées par ses props et ancres (hors enceinte). */
const MAX_BLOCKED_RATIO = 0.25;
/** v1.3 — distance de Tchebychev au carré 2×2 du départ en deçà de laquelle aucune pièce bloquante n'est proposée. */
export const SPAWN_CLEARANCE = 3;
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
  rooms: { id: number; theme: string; variant: string; enclosure: EnclosureKind; level: RoomDressingLevel; failures: string[]; rect: Rect }[];
}

/** v1.2 — recoins morts tolérés par le moteur pendant l'habillage d'architecture (taille maximale en ancres 2×2). */
export const POCKET_TOLERANCE = Object.freeze({ maxAnchors: 8 });

/**
 * v1.2 — part minimale du pourtour du meilleur rectangle qui peut être fermé (murable ou terrain) pour qu'une
 * variante à enceinte complète soit tentée ; en dessous, la salle-carrefour prend la variante ouverte du thème.
 */
export const CLOSABLE_MIN = 0.8;
/**
 * v1.3 — nombre maximal d'ouvertures que prévoit le plan de l'enceinte complète sur la carte avant habillage (portes
 * des couloirs et du squelette, tuiles qui ne portent pas de mur) pour que la variante soit tentée ; au-delà, la salle
 * est un carrefour et prend la variante ouverte de son thème.
 */
export const MAX_PLANNED_OPENINGS = 2;
/** Variante ouverte de chaque variante à enceinte complète. */
const OPEN_VARIANT: Record<string, string> = { 'camp.fort': 'camp.open', 'sanctuary.closed': 'sanctuary.circle' };

/** Variante tirée par la sous-graine `variant` de la salle (préfixe : graine de la carte et chunk). */
export function drawVariant(seedPrefix: string, room: Pick<FunctionalRoom, 'id' | 'poi'>): Variant {
  const theme = THEMES[themeOf(room.poi)];
  return theme.variants[new PRNG(`${seedPrefix}:room${room.id}:variant`).rangeInt(0, theme.variants.length - 1)];
}

/**
 * Retire, AVANT tout calcul qui dépend des props (marchabilité, spawn, squelette), dans les salles listées :
 * les anciens props thématiques de `props.ts` (le kit les remplace) sur les cellules de la salle ; v1.2, pour une
 * salle dont la variante tirée a une enceinte complète, le semis de nature (arbres, rochers, fleurs) de tout
 * l'intérieur possible de son rectangle (boîte englobante ± `RECT_SHIFT`), hors cellules d'une autre salle.
 * Renvoie, par salle, le nombre de props retirés (une salle restée nue les retrouve à la passe suivante).
 */
export function stripForDressing(props: (PropType | null)[][], rooms: readonly FunctionalRoom[], roomIds: ReadonlySet<number>, seedPrefix: string): Map<number, number> {
  const removed = new Map<number, number>();
  const H = props.length;
  const W = props[0].length;
  const owner = new Map<number, number>();
  for (const r of rooms) for (const c of r.cells) owner.set(c.y * W + c.x, r.id);
  for (const room of rooms) {
    if (!roomIds.has(room.id)) continue;
    let n = 0;
    for (const c of room.cells) {
      const p = props[c.y][c.x];
      if (p !== null && OLD_THEMED_PROPS.includes(p)) { props[c.y][c.x] = null; n++; }
    }
    if (drawVariant(seedPrefix, room).enclosure?.kind === 'complete') {
      const xs = room.cells.map(c => c.x);
      const ys = room.cells.map(c => c.y);
      for (let y = Math.max(0, Math.min(...ys) - RECT_SHIFT); y <= Math.min(H - 1, Math.max(...ys) + RECT_SHIFT); y++) {
        for (let x = Math.max(0, Math.min(...xs) - RECT_SHIFT); x <= Math.min(W - 1, Math.max(...xs) + RECT_SHIFT); x++) {
          const o = owner.get(y * W + x);
          const p = props[y][x];
          if ((o === undefined || o === room.id) && p !== null && NATURE_PROPS.includes(p)) { props[y][x] = null; n++; }
        }
      }
    }
    removed.set(room.id, n);
  }
  return removed;
}

/**
 * v1.2 — variante retenue : la variante tirée, sauf une variante à enceinte complète dont aucun rectangle ne se
 * ferme assez (`CLOSABLE_MIN`) : la salle-carrefour prend alors délibérément la variante ouverte du thème.
 * v1.3 : aussi quand le plan de son enceinte, sur la carte avant habillage, prévoit plus de `MAX_PLANNED_OPENINGS`
 * ouvertures (salle traversée par trois couloirs ou chemins du squelette, ou plus).
 */
export function settleVariant(map: GeneratedMap, room: FunctionalRoom, drawn: Variant, ctx?: RoomContext): Variant {
  const open = OPEN_VARIANT[drawn.id];
  if (!open) return drawn;
  const c = chooseRect(map, room);
  const closable = (c.wallable + c.terrain) / c.perimeter >= CLOSABLE_MIN;
  if (closable && (!ctx || plannedOpenings(ctx, drawn) <= MAX_PLANNED_OPENINGS)) return drawn;
  return THEMES[themeOf(room.poi)].variants.find(v => v.id === open)!;
}

/** v1.3 — ouvertures (suites cycliques de tuiles qui ne seront ni mur ni terrain) du plan d'une enceinte complète. */
function plannedOpenings(ctx: RoomContext, v: Variant): number {
  const status = new EnclosureBuilder(ctx, v.enclosure!, ctx.line.map(() => true)).plan().status;
  const closed = status.map(st => st === 'H' || st === 'T');
  const first = closed.indexOf(true);
  if (first < 0) return closed.length > 0 ? 1 : 0;
  let runs = 0;
  for (let s = 1; s <= closed.length; s++) {
    const i = (first + s) % closed.length;
    if (!closed[i] && closed[(i - 1 + closed.length) % closed.length]) runs++;
  }
  return runs;
}

/** Pièces qu'une variante demande en priorité (ancres, enceinte, dépendances, premier prop) : budget v1.2. */
function wantedPieces(v: Variant): string[] {
  return [...v.anchors, ...(v.enclosure ? Object.values(v.enclosure.family) : []), ...v.deps.flatMap(d => d.pieces),
    ...(v.clusters ? [v.clusters.pieces[0]] : [])];
}

/**
 * Maillages sources permis sur la carte (budget VIS-2, semis + poses ≤ 35), fixés AVANT l'habillage et
 * indépendants de ce qui sera réellement posé : semis de la carte, puis, par paliers et salles dans l'ordre
 * des ids, pièces qu'exige le gabarit complet (première ancre, famille d'enceinte, première pièce de chaque
 * dépendance, premier prop d'une variante sans enceinte), ancres de repli, dépendances de repli, amas,
 * accents, ambiance, tant que le total reste dans le budget. Désactiver une salle ne change donc pas ce qui
 * est permis aux autres (DET-1).
 */
class MeshBudget {
  private readonly allowed = new Set<string>();

  constructor(map: GeneratedMap, variants: Variant[]) {
    const mesh = (id: string) => kitSourceMeshOf(id) ?? id;
    for (const id of legacyPropPieces(map)) this.allowed.add(mesh(id));
    const tiers: ((v: Variant) => string[])[] = [
      // Ce que le gabarit complet exige : ancre, famille d'enceinte, première pièce de chaque dépendance,
      // premier prop d'une variante sans enceinte.
      v => [v.anchors[0], ...(v.enclosure ? Object.values(v.enclosure.family) : []), ...v.deps.map(d => d.pieces[0]),
        ...(!v.enclosure && v.minProps > 0 && v.clusters ? [v.clusters.pieces[0]] : [])],
      v => v.anchors.slice(1),
      v => v.deps.flatMap(d => d.pieces.slice(1)),
      v => v.clusters?.pieces ?? [],
      v => v.accents?.pieces ?? [],
      v => v.ambient.flatMap(a => a.pieces)
    ];
    for (const tier of tiers) {
      for (const v of variants) {
        for (const id of tier(v)) {
          const m = mesh(id);
          if (!this.allowed.has(m) && this.allowed.size < KIT_MAX_SOURCE_MESHES) this.allowed.add(m);
        }
      }
    }
  }

  public allows(id: string): boolean {
    return this.allowed.has(kitSourceMeshOf(id) ?? id);
  }
}

/**
 * Habille toutes les salles de la carte par la session ouverte ; écrit `room.dressing`.
 * Une salle est un groupe : validé au niveau atteint, ou annulé (salle nue) si l'ancre manque, si rien
 * d'autre ne passe ou si le budget VIS-2 de la carte (semis + poses) serait dépassé.
 */
export function dressArchitecture(map: GeneratedMap, session: DressingSession, opts: ArchitectureOptions): ArchitectureResult {
  const stats: PlaceStats = { attempts: 0, refusals: {} };
  const levels: RoomDressingLevel[] = [];
  const rooms: ArchitectureResult['rooms'] = [];
  const skip = new Set(opts.skipRooms ?? []);
  const kept = new Set(opts.oldPropRooms ?? []);
  const ordered = [...map.rooms].sort((a, b) => a.id - b.id);
  const W = map.width;
  // Allées de porte, ouvertures et cadres de porte de toutes les salles, sur la carte avant tout habillage :
  // aucune salle ne pose de pièce bloquante sur la porte d'une voisine, ni de mur dans son ouverture.
  const contexts = new Map(ordered.map(r => [r.id, new RoomContext(map, session, r, opts.surface, stats, opts.seed)]));
  const lanes = new Set([...contexts.values()].flatMap(c => [...c.lanes]));
  const cellsOfRooms = new Set(map.rooms.flatMap(r => r.cells.map(c => c.y * W + c.x)));
  const cellsOfCorridors = new Set(map.corridors.flatMap(c => c.cells.map(p => p.y * W + p.x)));
  // v1.3 : franchissabilité avant tout habillage, base des contrôles de goulets (indépendants des autres salles).
  const baseWalkable = map.tiles.map(r => r.map(t => t.walkable));
  for (const c of contexts.values()) { c.lanes = lanes; c.cellsOfRooms = cellsOfRooms; c.cellsOfCorridors = cellsOfCorridors; c.baseWalkable = baseWalkable; }
  const planned = new Map<number, { open: number[]; frames: number[] }>();
  for (const [id, c] of contexts) planned.set(id, new EnclosureBuilder(c, { family: FAMILIES.stone, kind: 'complete', sides: 'all', tallNorth: false, minCoverage: 0 }, c.line.map(() => true)).staticOpenings());
  // Lignes d'enceinte de toutes les salles comprises : une pièce bloquante d'une salle voisine n'y va pas.
  const doorTiles = new Set([...planned.values()].flatMap(p => [...p.open, ...p.frames]));
  for (const c of contexts.values()) for (const t of c.line) doorTiles.add(t.k);
  for (const [id, c] of contexts) {
    for (const [other, p] of planned) {
      if (other === id) continue;
      p.open.forEach(k => c.foreignOpenings.add(k));
      p.frames.forEach(k => c.foreignFrames.add(k));
    }
    c.doorTiles = doorTiles;
  }
  const variants = new Map(ordered.map(r => [r.id, settleVariant(map, r, drawVariant(opts.seed, r), contexts.get(r.id))]));
  const kinds = new Map<number, EnclosureKind>(ordered.map(r => [r.id, variants.get(r.id)!.enclosure?.kind ?? 'none']));
  const active = ordered.filter(r => !kept.has(r.id)).map(r => variants.get(r.id)!);
  // v1.2 : priorité à l'architecture — le semis perd des variantes si semis + architecture dépasseraient le plafond.
  const semis = semisAllowance(map, new Set(active.flatMap(wantedPieces)));
  if (semis) map.semisPieces = semis;
  const budget = new MeshBudget(map, active);

  for (const room of ordered) {
    let level: RoomDressingLevel = 'bare';
    let failures: string[] = [skip.has(room.id) ? 'skipped' : 'old-props'];
    const variant = variants.get(room.id)!;
    if (!skip.has(room.id) && !kept.has(room.id)) {
      const ctx = contexts.get(room.id)!;
      session.begin();
      const neighbours = new Set(ordered.filter(o => o.id === room.id || rectsNear(contexts.get(o.id)!.rect, ctx.rect, 2)).map(o => o.id));
      const planner = new RoomPlanner(ctx, variant, budget, () => gateChecks(map, neighbours, id => kinds.get(id) ?? 'complete').every(g => g.ok));
      let reached = planner.run();
      failures = planner.failures;
      // Garde finale : la salle (dépendances comprises) ne ferme mal aucune porte, la sienne ou une voisine.
      if (reached && !planner.gatesFinal()) { failures.push('gates-final'); reached = null; }
      if (reached && legacyBudget(map).ok) {
        session.commit();
        level = reached;
      } else {
        if (reached) failures.push('budget');
        session.rollback();
      }
    }
    room.dressing = level;
    levels[room.id] = level;
    rooms.push({ id: room.id, theme: themeOf(room.poi), variant: variant.id, enclosure: variant.enclosure?.kind ?? 'none', level, failures, rect: { ...contexts.get(room.id)!.rect } });
  }
  return { levels, stats, rooms };
}

const rectsNear = (a: Rect, b: Rect, d: number) => a.x0 - d <= b.x1 && b.x0 - d <= a.x1 && a.y0 - d <= b.y1 && b.y0 - d <= a.y1;

// -------------------------------------------------------------------------------------------

class RoomPlanner {
  private readonly cx: number;
  private readonly cy: number;
  private anchor: Placement | null = null;
  private props = 0;
  private others = 0;
  /** Tuiles de la ligne que l'enceinte de la variante bâtira (aucun liseré ni empreinte n'y va avant elle). */
  private readonly builtLine = new Set<number>();
  private readonly mask: boolean[];
  /** Ce qui a manqué au gabarit complet (ou fait échouer la salle). */
  public readonly failures: string[] = [];

  constructor(
    private readonly ctx: RoomContext,
    private readonly variant: Variant,
    private readonly budget: MeshBudget,
    private readonly gatesOk: () => boolean
  ) {
    this.cx = ctx.room.centerX;
    this.cy = ctx.room.centerY;
    const enc = variant.enclosure;
    this.mask = enc ? sideMask(ctx.line, ctx.rect, enc, ctx.rng('sides'), side => this.sideOpen(side)) : ctx.line.map(() => false);
    ctx.line.forEach((t, i) => { if (this.mask[i]) this.builtLine.add(t.k); });
  }

  /**
   * Du grossier au fin. Gabarit complet = ancre, dépendances (minimum de la variante), enceinte couvrant au
   * moins `minCoverage` de ses côtés bâtis, portes conformes (variantes à enceinte) ou props (minimum de la
   * variante, autres variantes). Repli sur place : si une dépendance manque, l'enceinte n'est pas tentée ;
   * si l'enceinte ne couvre pas assez ou ferme mal une porte, son groupe est annulé ; la salle est alors
   * « réduite » (ancre + dépendances + props).
   */
  public run(): RoomDressingLevel | null {
    const { ctx, variant } = this;
    // 1. Ancre (la première de la liste qui passe). v1.2 : un village pose d'abord ses bâtiments adossés au nord
    // (sous-graine `houses`), puis son ancre ; si l'ancre ne trouve plus de place, les bâtiments sont annulés et
    // la salle reprend dans l'ordre ancre → dépendances.
    const houseSpecs = variant.deps.filter(d => d.rule === 'house');
    let deps = 0;
    let housesDone = false;
    if (houseSpecs.length > 0) {
      ctx.session.begin();
      const rngH = ctx.rng('houses');
      for (const spec of houseSpecs) {
        const n = rngH.rangeInt(spec.count[0], spec.count[1]);
        for (let i = 0; i < n; i++) if (this.placeRule(spec, rngH, true)) deps++;
      }
      if (this.placeAnchor()) { ctx.session.commit(); housesDone = true; }
      else { ctx.session.rollback(); deps = 0; this.failures.push('houses-first'); }
    }
    if (!housesDone && !this.placeAnchor()) { this.failures.push('anchor'); return null; }
    let full = true;

    // 2. Dépendances
    const rngD = ctx.rng('deps');
    for (const spec of variant.deps) {
      const n = rngD.rangeInt(spec.count[0], spec.count[1]);
      if (housesDone && spec.rule === 'house') continue;
      if (spec.rule === 'alley') { deps += this.alley(spec, n, rngD); continue; }
      for (let i = 0; i < n; i++) if (this.placeRule(spec, rngD, true)) deps++;
    }
    if (deps < variant.minDeps) { full = false; this.failures.push('deps'); }
    this.others += deps;

    // 3. Enceinte, dans son propre groupe
    // Goulets avant l'enceinte : positions où un héros arrêté coupe déjà l'objectif ou une sortie (v1.3).
    const cuts = () => heroCuts(ctx.map, ctx.rect, roomWalkable(ctx.map, ctx.baseWalkable, ctx.room.id));
    const cutsBefore = cuts();
    // v1.3 : une salle qui tenait 4 héros mobiles avant son habillage les tient encore après.
    const holds4 = () => holdsFourMobile(ctx.map, ctx.cells, roomWalkable(ctx.map, ctx.baseWalkable, ctx.room.id));
    const held4 = holdsFourMobile(ctx.map, ctx.cells, ctx.baseWalkable.map(r => [...r]));
    if (variant.enclosure && full) {
      // v1.2 : portes de 3 tuiles sur chaque traversée ; si l'une ne laisse pas passer le héros (garde des
      // portes), repli sur les allées de porte entièrement ouvertes (portes larges de la v1.1).
      // v1.3 : si l'enceinte crée un goulet (un héros arrêté coupe l'objectif ou une sortie), les ouvertures qui le
      // touchent sont élargies à `WIDE_DOOR` ; si le goulet reste (mur qui longe le chemin), l'enceinte est annulée.
      let failure = '';
      const queue: [number, ReadonlySet<number>][] = [[3, new Set()]];
      const tried = new Set<string>();
      while (queue.length > 0 && tried.size < 4) {
        const [width, widen] = queue.shift()!;
        const key = `${width}/${[...widen].sort((a, b) => a - b).join(',')}`;
        if (tried.has(key)) continue;
        tried.add(key);
        ctx.session.begin();
        const builder = new EnclosureBuilder(ctx, variant.enclosure, this.mask, width, widen);
        const placed = builder.build();
        // Une enceinte compte si elle couvre assez de ses côtés ET si ses modules et angles font un vrai mur
        // (au moins 6 tuiles pour une enceinte complète, 4 pour une partielle : des poteaux seuls n'en font pas).
        const lineKeys = new Set(ctx.line.map(t => t.k));
        const buildingTiles = ctx.map.placements.filter(p => p.roomId === ctx.room.id && requireKitPiece(p.pieceId).tags.includes('building'))
          .reduce((n, p) => n + footprintCells(requireKitPiece(p.pieceId), p).filter(c => lineKeys.has(c.y * ctx.W + c.x)).length, 0);
        const ownWall = placed.filter(p => !requireKitPiece(p.placement.pieceId).tags.includes('post')).reduce((n, p) => n + p.idx.length, 0);
        // Un bâtiment adossé compte dans la ligne, mais une enceinte garde au moins un vrai module de mur.
        const wallTiles = ownWall >= 1 ? buildingTiles + ownWall : 0;
        const minWall = variant.enclosure.kind === 'complete' ? 6 : 4;
        if (wallTiles < minWall || builder.coverage() < variant.enclosure.minCoverage || !this.gatesOk()) {
          ctx.session.rollback();
          failure = wallTiles < minWall || builder.coverage() < variant.enclosure.minCoverage ? 'enclosure' : 'gates';
          if (width === 3) queue.push([Infinity, widen]);
          continue;
        }
        if (held4 && !holds4()) {
          ctx.session.rollback();
          failure = 'room-capacity';
          if (width === 3) queue.push([Infinity, widen]);
          continue;
        }
        const created = newCuts(cutsBefore, cuts());
        if (created.length > 0) {
          ctx.session.rollback();
          failure = 'chokepoint';
          const more = new Set(widen);
          for (const k of created) {
            const x = k % ctx.W;
            const y = (k - x) / ctx.W;
            for (let dy = -1; dy <= 2; dy++) for (let dx = -1; dx <= 2; dx++) more.add((y + dy) * ctx.W + x + dx);
          }
          if (more.size > widen.size) queue.push([width, more]);
          else if (width === 3) queue.push([Infinity, widen]);
          continue;
        }
        ctx.session.commit();
        if (width > 3) this.failures.push(`gates-width-${width}`);
        if (widen.size > 0) this.failures.push('wide-doors');
        failure = '';
        break;
      }
      if (failure) { full = false; this.failures.push(failure); }
    }

    // 4. Props en amas, puis accents ; 5. ambiance non bloquante. Groupe annulé s'il ferme une porte.
    ctx.session.begin();
    const before = { props: this.props, others: this.others };
    if (variant.clusters) this.clusters(variant.clusters, ctx.rng('props'));
    if (variant.accents) {
      const rngP = ctx.rng('accents');
      const n = rngP.rangeInt(variant.accents.count[0], variant.accents.count[1]);
      for (let i = 0; i < n; i++) if (this.placeRule(variant.accents, rngP, false)) this.props++;
    }
    const rngM = ctx.rng('ambient');
    for (const spec of variant.ambient) this.ambient(spec, rngM);
    // v1.3 : les props ne créent pas de goulet non plus (comparé à l'état d'avant l'enceinte).
    const gates = this.gatesOk();
    const propCuts = gates ? newCuts(cutsBefore, cuts()) : [];
    const roomy = !held4 || holds4();
    if (gates && propCuts.length === 0 && roomy) ctx.session.commit();
    else {
      ctx.session.rollback();
      this.props = before.props;
      this.others = before.others;
      this.failures.push(!gates ? 'props-gates' : propCuts.length > 0 ? 'props-chokepoint' : 'props-room-capacity');
    }

    if (!variant.enclosure && this.props < variant.minProps) { full = false; this.failures.push('props'); }
    if (full) return 'full';
    if (this.props + this.others >= 1) return 'reduced';
    this.failures.push('empty');
    return null;
  }

  /** Pose l'ancre (la première de la liste qui passe) ; vrai si posée. */
  private placeAnchor(): boolean {
    const rngA = this.ctx.rng('anchor');
    this.anchor = null;
    for (const id of this.variant.anchors) {
      if (!this.budget.allows(id)) continue;
      this.anchor = this.tryList(this.enumerate(id, rngA, (cells, d, p) => this.anchorOk(cells, d, p), (cells, d) => this.anchorScore(cells, d), 1.5, true));
      if (this.anchor) return true;
      this.failures.push(`anchor/${id}/${this.ctx.lastRefusal || 'none'}`);
    }
    return false;
  }

  public gatesFinal(): boolean {
    return this.gatesOk();
  }

  /**
   * Part d'un côté du rectangle (hors angles) forcément ouverte : tuile marchable réservée, d'une autre salle ou
   * d'un couloir. Sert au choix des côtés bâtis d'une enceinte partielle (les mieux fermables).
   */
  private sideOpen(side: 'n' | 'e' | 's' | 'w'): number {
    const { ctx } = this;
    const tiles = ctx.line.filter(t => !t.corner && t.sides.includes(side));
    if (tiles.length === 0) return 1;
    const open = tiles.filter(t => {
      const tile = ctx.map.tiles[t.y][t.x];
      if (tile.isCliff || tile.fluid === 'LAVA' || (tile.isWater && !tile.isShallowWater)) return false;
      return ctx.map.reserved[t.y][t.x] !== 0 || ctx.cellsOfCorridors.has(t.k) || (ctx.cellsOfRooms.has(t.k) && !ctx.cells.has(t.k));
    }).length;
    return open / tiles.length;
  }

  /**
   * v1.2 — colonnade : deux rangées parallèles de colonnes bordant l'allée qui part de la façade de l'ancre
   * (coffre), une colonne de chaque côté tous les deux pas ; une colonne refusée glisse d'un pas le long de sa
   * rangée, jamais hors de sa ligne. Renvoie le nombre de colonnes posées.
   */
  private alley(spec: StageSpec, n: number, rng: PRNG): number {
    const a = this.anchor!;
    const cells = footprintCells(requireKitPiece(a.pieceId), a);
    const ax0 = Math.min(...cells.map(c => c.x));
    const ax1 = Math.max(...cells.map(c => c.x));
    const ay0 = Math.min(...cells.map(c => c.y));
    const ay1 = Math.max(...cells.map(c => c.y));
    const DIRS = [{ x: 0, y: 1 }, { x: -1, y: 0 }, { x: 0, y: -1 }, { x: 1, y: 0 }];
    /** Emplacements par paires, pour une direction d'allée et un écart des rangées à l'ancre. */
    const slotsOf = (dir: { x: number; y: number }, gap: number) => {
      const out: { x: number; y: number }[][] = [];
      for (let k = 0; k < 5; k++) {
        if (dir.x === 0) {
          const y = dir.y > 0 ? ay1 + 1 + 2 * k : ay0 - 1 - 2 * k;
          out.push([{ x: ax0 - gap, y }, { x: ax1 + gap, y }]);
        } else {
          const x = dir.x > 0 ? ax1 + 1 + 2 * k : ax0 - 1 - 2 * k;
          out.push([{ x, y: ay0 - gap }, { x, y: ay1 + gap }]);
        }
      }
      return out;
    };
    const broken = requireKitPiece('gen.column.broken');
    const fits = (x: number, y: number) => {
      if (x < 0 || y < 0 || x >= this.ctx.W || y >= this.ctx.H) return false;
      const c = { x, y };
      return this.inside(c) && this.free(c, true) && !this.shadowed(footprintCells(broken, { pieceId: broken.id, x, y, rot: 0, variant: 0 }), broken);
    };
    // Géométrie : celle qui offre le plus d'emplacements (une colonne peut glisser d'un pas le long de sa rangée),
    // à égalité la façade de l'ancre, puis l'écart le plus serré.
    const geoms = [a.rot, ...[0, 1, 2, 3].filter(r => r !== a.rot)].flatMap((r, i) => [2, 3, 4].map(gap => ({ dir: DIRS[r], gap, pref: i * 2 + gap - 2 })));
    let best = geoms[0];
    let bestFree = -1;
    for (const g of geoms) {
      const free = slotsOf(g.dir, g.gap).flat().filter(sl => [0, 1, -1].some(sh => fits(sl.x + g.dir.x * sh, sl.y + g.dir.y * sh))).length;
      if (free > bestFree) { bestFree = free; best = g; }
    }
    const { dir } = best;
    let placed = 0;
    const order = rng.shuffle([...spec.pieces]);
    for (const pair of slotsOf(dir, best.gap)) {
      for (const slot of pair) {
        if (placed >= n) return placed;
        let ok = false;
        for (const shift of [0, 1, -1]) {
          const x = slot.x + dir.x * shift;
          const y = slot.y + dir.y * shift;
          if (!fits(x, y)) continue;
          for (const id of order) {
            if (!this.budget.allows(id) || !this.blockedRatioOk(1)) continue;
            const d = requireKitPiece(id);
            const p: Placement = { pieceId: id, x, y, rot: (rng.rangeInt(0, 3) as Rot), variant: 0, roomId: this.ctx.room.id };
            if (this.shadowed(footprintCells(d, p), d)) continue;
            if (this.ctx.place(p)) { ok = true; break; }
          }
          if (ok) break;
        }
        if (ok) placed++;
        else this.failures.push('dep/colonnade');
      }
    }
    return placed;
  }

  /** Plan de l'enceinte de la variante sur l'état courant (pour adosser les bâtiments à la ligne). */
  private linePlan(): EnclosurePlan | null {
    const enc = this.variant.enclosure;
    return enc ? new EnclosureBuilder(this.ctx, enc, this.mask).plan() : null;
  }

  /**
   * v1.2 — bâtiment du village, adossé au côté NORD, façade au sud :
   *  1. intégré à la ligne : son dos sur la ligne nord, à la place des modules de mur (les tuiles de ligne sous
   *     lui et sous son liseré doivent être des tuiles que le mur aurait bâties) ;
   *  2. juste derrière la ligne, séparé d'elle par son liseré, hors salle et couloir voisins ;
   *  3. à défaut, dans l'enceinte, au plus près du nord.
   * L'ombre de caméra ne doit couvrir aucune tuile protégée (filtrée d'avance, puis contrôlée par le moteur).
   */
  private houseCandidates(id: string, d: PieceDef, rng: PRNG): Placement[] {
    const { ctx } = this;
    const r = ctx.rect;
    const { w, h } = d.footprint;
    const plan = this.linePlan();
    const lineIdx = new Map(ctx.line.map((t, i) => [t.k, i]));
    const host = (x: number, y: number) => {
      const i = lineIdx.get(y * ctx.W + x);
      return plan !== null && i !== undefined && plan.status[i] === 'H' && !plan.frames.has(i) && !ctx.line[i].corner;
    };
    const notDoor = (x: number, y: number) => {
      const i = lineIdx.get(y * ctx.W + x);
      return plan !== null && i !== undefined && plan.status[i] !== 'D' && plan.status[i] !== 'O' && !plan.frames.has(i);
    };
    const out: { p: Placement; s: number; k: number }[] = [];
    const push = (x: number, y: number, base: number, rot: Rot = 0) => {
      if (x < 0 || y < 0 || x + w > ctx.W || y + h > ctx.H) return;
      const p: Placement = { pieceId: id, x, y, rot, variant: 0, roomId: ctx.room.id };
      const cells = footprintCells(d, p);
      if (this.shadowed(cells, d)) return;
      if (base === 0) {
        if (!cells.every(c => (c.y === r.y0 ? host(c.x, c.y) : this.inside(c) && this.free(c, true)))) return;
        // Tuiles de ligne sous son liseré : jamais une porte (le trou qu'il laisse élargirait l'ouverture).
        if (!notDoor(x - 1, r.y0) || !notDoor(x + w, r.y0)) return;
      } else if (base === 1.5) {
        // Adossé à un côté latéral (repli) : son dos sur la ligne est ou ouest, hors porte.
        const lx = rot === 3 ? r.x0 : r.x1;
        const side = (c: { x: number; y: number }) => {
          const i = lineIdx.get(c.y * ctx.W + c.x);
          return plan !== null && i !== undefined && (plan.status[i] === 'H' || plan.status[i] === 'O') && !plan.frames.has(i) && !ctx.line[i].corner;
        };
        if (!cells.every(c => (c.x === lx ? side(c) : this.inside(c) && this.free(c, true)))) return;
        const off = (yy: number) => { const i = lineIdx.get(yy * ctx.W + lx); return plan !== null && i !== undefined && plan.status[i] !== 'D'; };
        if (!off(y - 1) || !off(y + h)) return;
      } else if (base === 1) {
        if (!cells.every(c => !ctx.cellsOfRooms.has(this.key(c)) && !ctx.cellsOfCorridors.has(this.key(c)) && this.free(c, true))) return;
      } else {
        if (!cells.every(c => this.inside(c) && this.free(c, true)) || this.haloOnLine(d, p)) return;
      }
      const cx = x + w / 2 - 0.5;
      out.push({ p, s: base + 0.3 * Math.abs(cx - this.cx) + 0.4 * (y - r.y0) * (base === 2 ? 1 : 0) + rng.next() * 1.5, k: y * ctx.W + x });
    };
    for (let x = r.x0 + 1; x + w <= r.x1; x++) {
      push(x, r.y0, 0);
      push(x, r.y0 - 1 - h, 1);
    }
    for (let y = r.y0 + 1; y + h <= r.y1; y++) {
      push(r.x0, y, 1.5, 3);
      push(r.x1 - w + 1, y, 1.5, 1);
    }
    for (let y = r.y0 + 1; y + h <= r.y1; y++) for (let x = r.x0 + 1; x + w <= r.x1; x++) push(x, y, 2);
    out.sort((a, b) => a.s - b.s || a.k - b.k);
    return out.map(o => o.p);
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
        for (const rot of rots) {
          const { w, h } = rotatedSize(d, rot);
          if (x + w > ctx.W || y + h > ctx.H) continue;
          const p: Placement = { pieceId: id, x, y, rot, variant: 0, roomId: ctx.room.id };
          const cells = footprintCells(d, p);
          if (!accept(cells, d, p) || this.shadowed(cells, d) || this.haloOnLine(d, p)) continue;
          const s = score(cells, d, p) + rng.next() * jitter;
          if (square) p.rot = face ? this.facing(cells) : (rng.rangeInt(0, 3) as Rot);
          else if (face) {
            // v1.2 : une pièce oblongue tournée vers le centre tourne aussi sa façade vers lui.
            const f = this.facing(cells);
            if (f % 2 === rot % 2) p.rot = f;
          } else if (rng.next() < 0.5) p.rot = (rot + 2) as Rot;
          out.push({ p, s, k: k0 * 4 + rot });
        }
      }
    }
    out.sort((a, b) => a.s - b.s || a.k - b.k);
    return out.map(o => o.p);
  }

  private tryList(cands: Placement[], limit = TRIES): Placement | null {
    for (const p of cands.slice(0, limit)) {
      if (this.ctx.place(p)) return p;
    }
    if (cands.length === 0) this.ctx.lastRefusal = 'no-candidate';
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
    if (blocking && (this.ctx.lanes.has(this.key(c)) || this.ctx.doorTiles.has(this.key(c)))) return false;
    // v1.3 : aucune pièce bloquante à `SPAWN_CLEARANCE` tuiles ou moins du départ (les héros partent à quatre).
    const s = map.heroSpawn;
    if (blocking && Math.max(s.x - c.x, c.x - s.x - 1, s.y - c.y, c.y - s.y - 1) <= SPAWN_CLEARANCE) return false;
    // Une pièce non bloquante ne dégage pas le semis (un raccourci changerait les coûts) : tuile nue.
    return blocking || (t.walkable && t.prop === null);
  }

  /** Règle d'occultation du moteur, appliquée d'avance pour ne pas gaspiller de tentatives. */
  private shadowed(cells: FootprintCell[], d: PieceDef): boolean {
    if (!this.tall(d)) return false;
    const { map } = this.ctx;
    return shadowTiles(cells, d.height, map.width, map.height).some(t => (map.reserved[t.y][t.x] & OCCLUSION_PROTECTED) !== 0);
  }

  /** Liseré sur une tuile que l'enceinte bâtira (elle viendrait après : ce serait autant de mur perdu). */
  private haloOnLine(d: PieceDef, p: Placement): boolean {
    return haloCells(d, p, this.ctx.W, this.ctx.H).some(c => this.builtLine.has(this.key(c)));
  }

  private inRoom = (c: { x: number; y: number }) => this.ctx.cells.has(this.key(c));
  private inside = (c: { x: number; y: number }) => this.ctx.inside(this.key(c));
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

  /** Distance de Tchebychev entre une cellule et le bloc réservé de l'objectif (son liseré compris). */
  private objectiveDist(c: { x: number; y: number }): number {
    const o = this.ctx.map.objective;
    return Math.max(o.x - 1 - c.x, 0, c.x - (o.x + o.width), o.y - 1 - c.y, 0, c.y - (o.y + o.height));
  }

  private anchorOk(cells: FootprintCell[], d: PieceDef, _p: Placement): boolean {
    // L'ancre est dans la salle pour moitié au moins, le reste dans l'enceinte.
    if (!cells.every(this.inside) || cells.filter(this.inRoom).length * 2 < cells.length) return false;
    if (!cells.every(c => this.free(c, this.blocks(d)))) return false;
    if (this.variant.anchorRule === 'objective') return cells.every(c => this.objectiveDist(c) <= 4);
    return true;
  }

  private anchorScore(cells: FootprintCell[], d: PieceDef): number {
    const c = this.center(cells);
    if (this.variant.anchorRule === 'objective') {
      // v1.2 : plutôt au sud de l'objectif, le nord allant aux bâtiments adossés.
      return Math.min(...cells.map(k => this.objectiveDist(k))) + (c.y < this.cy ? 0.5 : 0);
    }
    const ty = this.tall(d) ? this.cy - this.ctx.room.radiusY / 2 : this.cy;
    return Math.abs(c.x - this.cx) + 2 * Math.abs(c.y - ty) + 1.5 * cells.filter(k => !this.inRoom(k)).length;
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
   * Pose un exemplaire selon la règle de `spec` ; renvoie vrai si posé. Les pièces de la liste sont essayées
   * dans un ordre mélangé par la sous-graine, la première qui passe compte (une dépendance ne dépend plus
   * d'un seul tirage). Une pièce dont le maillage dépasserait le budget n'est pas tentée.
   */
  private placeRule(spec: StageSpec, rng: PRNG, dependency: boolean): boolean {
    // Ordre mélangé, pièces déjà posées dans la salle en dernier (deux charrettes valent moins qu'un étal).
    const here = new Set(this.ctx.map.placements.filter(p => p.roomId === this.ctx.room.id).map(p => p.pieceId));
    const shuffled = rng.shuffle([...spec.pieces]);
    const order = [...shuffled.filter(id => !here.has(id)), ...shuffled.filter(id => here.has(id))];
    let first = true;
    for (const id of order) {
      if (!this.budget.allows(id)) continue;
      const d = requireKitPiece(id);
      if (this.blocks(d) && !this.blockedRatioOk(d.pathMask.filter(v => v === 1).length)) continue;
      const cands = this.candidates(spec.rule, id, d, rng);
      if (this.tryList(cands, first ? TRIES : 12)) return true;
      if (dependency) this.failures.push(`dep/${id}/${this.ctx.lastRefusal || 'none'}`);
      first = false;
    }
    return false;
  }

  private candidates(rule: StageSpec['rule'], id: string, d: PieceDef, rng: PRNG): Placement[] {
    // Les bâtiments ne dépendent pas de l'ancre (ils peuvent être posés avant elle).
    if (rule === 'house') return this.houseCandidates(id, d, rng);
    const anchorCells = footprintCells(requireKitPiece(this.anchor!.pieceId), this.anchor!);
    const ac = this.center(anchorCells);
    const first = anchorCells[0];
    const last = anchorCells[anchorCells.length - 1];
    const dist = (c: { x: number; y: number }) => Math.max(first.x - c.x, 0, c.x - last.x, first.y - c.y, c.y - last.y);
    const base = (cells: FootprintCell[]) => cells.every(this.inside) && cells.every(c => this.free(c, this.blocks(d)));
    const southPenalty = (cells: FootprintCell[]) => (this.tall(d) && cells.some(c => c.y >= this.cy) ? 6 : 0);
    switch (rule) {
      case 'near':
        return this.enumerate(id, rng,
          cells => base(cells) && cells.every(c => dist(c) <= 7),
          cells => { const c = this.center(cells); return Math.abs(Math.max(Math.abs(c.x - ac.x), Math.abs(c.y - ac.y)) - 2.5) + (c.y > ac.y ? 1.5 : 0); }, 2, true);
      case 'ring': {
        const ring = this.ctx.map.placements.filter(p => p.roomId === this.ctx.room.id && p.pieceId === id)
          .map(p => this.center(footprintCells(requireKitPiece(p.pieceId), p)));
        return this.enumerate(id, rng,
          cells => base(cells) && cells.every(c => dist(c) >= 2 && dist(c) <= 6),
          cells => { const c = this.center(cells); return -2 * Math.min(3, ...ring.map(r => Math.hypot(r.x - c.x, r.y - c.y))) + southPenalty(cells); }, 1);
      }
      case 'objective':
        return this.enumerate(id, rng,
          cells => base(cells) && cells.every(c => this.objectiveDist(c) <= 4),
          cells => Math.min(...cells.map(k => this.objectiveDist(k))) + 0.5 * cells.filter(k => !this.inRoom(k)).length, 1.5, false);
      case 'wall': {
        const owner = this.owners();
        return this.enumerate(id, rng, cells => base(cells), cells => (this.touchesStructure(cells, owner) ? 0 : 8) + southPenalty(cells), 2);
      }
      case 'any':
      default:
        return this.enumerate(id, rng, cells => base(cells), cells => southPenalty(cells), 4);
    }
  }

  /** Amas de 2 à 4 props bloquants, collés à un mur ou à un prop, plutôt au sud. */
  private clusters(spec: ClusterSpec, rng: PRNG): void {
    const n = rng.rangeInt(spec.clusters[0], spec.clusters[1]);
    for (let c = 0; c < n; c++) {
      const size = rng.rangeInt(spec.size[0], spec.size[1]);
      const placed: Placement[] = [];
      for (let i = 0; i < size; i++) {
        const id = rng.pick(spec.pieces);
        if (!this.budget.allows(id)) continue;
        const d = requireKitPiece(id);
        if (!this.blockedRatioOk(d.pathMask.filter(v => v === 1).length)) return;
        const owner = this.owners();
        const mine = new Set(placed.flatMap(p => footprintCells(requireKitPiece(p.pieceId), p).map(k => this.key(k))));
        const touchesMine = (cells: FootprintCell[]) => cells.some(k => this.ctx.neighbours4(this.key(k)).some(nb => mine.has(nb)));
        const cands = this.enumerate(id, rng,
          cells => cells.every(this.inside) && cells.every(k => this.free(k, true)) && (placed.length === 0 || touchesMine(cells)),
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
      if (!this.budget.allows(id)) continue;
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
      const cands = this.enumerate(id, rng, cells => cells.every(this.inside) && cells.every(c => this.free(c, this.blocks(d))) && spaced(cells), score, 2);
      if (this.tryList(cands, 12)) this.others++;
    }
  }
}
