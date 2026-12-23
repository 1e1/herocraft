/**
 * Sonde « reprise du générateur d'architecture sur le plateau 72×40 avec eau » ([SPEC-DRS-003]).
 *
 * Usage (racine du dépôt) :
 *   npx vite-node tools/probes/reprise-architecture-72x40.ts mesure <étiquette> [--quick] [--terrasses] [--hauteur <amplitude>]
 *       → échantillons A (s0…s199 et s0…s49 × 4 cataclysmes) et B (s200…s399 et s200…s249 × 4 cataclysmes) :
 *         C1 à C5, budgets, solution, liberté de mouvement (s0…s199 et s200…s399), temps de génération, diagnostic
 *         des ouvertures ; écrit tools/probes/reports/reprise-architecture-72x40/mesures-<étiquette>.json
 *   npx vite-node tools/probes/reprise-architecture-72x40.ts tableau <avant> <après>
 *       → tableau.md (avant / après, deux échantillons) et diagnostic-<étiquette>.md
 *   npx vite-node tools/probes/reprise-architecture-72x40.ts vues <étiquette> [<étiquette de référence>]
 *       → vue-<graine>-<étiquette>.png (dessus schématique) ; avec une référence, planche-<graine>.png (référence
 *         en haut, étiquette en bas)
 *
 * Diagnostic : le générateur est observé sans être modifié. `DressingSession.prototype.tryPlace` est enveloppé pour
 * noter les refus des pièces de mur par tuile ; `EnclosureBuilder.prototype.build` pour noter, par salle, le statut
 * de chaque tuile de la ligne (hôte, porte, ouverte, fermée, terrain), les portes de traversée retenues, les tuiles
 * refusées et la largeur de porte tentée. Chaque tuile NON FERMÉE de la ligne d'une enceinte complète (mesure
 * `closedLine` de l'oracle) reçoit une cause ; chaque ouverture (suite de tuiles non fermées) est une PORTE si elle
 * contient une tuile de porte du générateur, sinon une BRÈCHE.
 */
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { MapGenerator } from '../../src/core/generator/map-generator';
import { DressingSession } from '../../src/core/dressing/session';
import { EnclosureBuilder } from '../../src/core/dressing/architecture/enclosure';
import { kitPiece, kitTriangleCount } from '../../src/core/dressing/kit';
import { footprintCells } from '../../src/core/dressing/geometry';
import { legacyBudget } from '../../src/core/dressing/legacy-props';
import { RESERVED } from '../../src/core/navigation/nav-skeleton';
import { NavSkeletonBuilder } from '../../src/core/navigation/nav-skeleton';
import {
  closedLine, def, enclosureLine, footprintOwner, enclosureRect, gateChecks, hasEnclosure, isWallPiece, natureInside, perimeterClosure,
  perimeterOpenings, terrainBlocked
} from '../../src/core/dressing/architecture/audit';
import type { FunctionalRoom, GeneratedMap, MapGenOptions } from '../../src/core/types';
import { measureMap, solutionBreaks } from './movement-freedom-measure';
// @ts-expect-error module JS sans déclaration de types
import { encodePng, decodePng } from '../kit/lib/png.mjs';

const OUT = 'tools/probes/reports/reprise-architecture-72x40';
const QUICK = process.argv.includes('--quick');
/** `--terrasses` : relief en terrasses (le défaut du jeu est le relief organique depuis la fusion du relief). */
const HAUTEUR = (() => { const i = process.argv.indexOf('--hauteur'); return i > 0 ? Number(process.argv[i + 1]) : undefined; })();
/** `--hauteur <valeur>` : amplitude du relief organique (`MapGenOptions.heightScale`). */
const RELIEF: MapGenOptions = { ...(process.argv.includes('--terrasses') ? { terraceMode: true } : {}), ...(HAUTEUR !== undefined ? { heightScale: HAUTEUR } : {}) };
const CATACLYSMS = ['CRATER', 'VOLCANO', 'RIFT', 'NONE'] as const;

// ---------------------------------------------------------------------------------------------
// Observation du générateur (sans le modifier)
// ---------------------------------------------------------------------------------------------

/** Refus des pièces de mur : `roomId:k` → raison (dernier refus). */
let wallRefusals = new Map<string, string>();
/** Tentatives de pose de pièces de mur, par salle. */
let wallAttempts = new Map<number, number>();
interface BuildTrace { base: string[]; final: string[]; doors: number[]; refused: number[]; width: number; k: number[]; lanes: boolean[]; foreignOpen: boolean[]; foreignFrame: boolean[] }
/** Dernière enceinte construite par salle. */
let builds = new Map<number, BuildTrace>();
/** Chaque construction d'enceinte : largeur de porte tentée, couverture, portes refusées par la garde. */
let attemptsLog: { room: number; width: number; coverage: number; placed: number; bad: string[] }[] = [];

const origTry = DressingSession.prototype.tryPlace;
DressingSession.prototype.tryPlace = function (this: DressingSession, p) {
  const r = origTry.call(this, p);
  const d = kitPiece(p.pieceId);
  if (d && isWallPiece(d) && p.roomId !== undefined) {
    wallAttempts.set(p.roomId, (wallAttempts.get(p.roomId) ?? 0) + 1);
    if (!r.ok) {
      const W = (this as unknown as { width: number }).width;
      for (const c of footprintCells(d, p)) wallRefusals.set(`${p.roomId}:${c.y * W + c.x}`, r.reason);
    }
  }
  return r;
};
const origBuild = EnclosureBuilder.prototype.build;
EnclosureBuilder.prototype.build = function (this: EnclosureBuilder, maxAttempts?: number) {
  const placed = origBuild.call(this, maxAttempts);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const self = this as any;
  const plan = this.plan();
  // Verdict de la garde des portes juste après la pose (avant que le planificateur ne valide ou n'annule).
  const map = self.ctx.map as GeneratedMap;
  const bad = gateChecks(map).filter(g => !g.ok).map(g => `${g.roomId === self.ctx.room.id ? 'own' : 'voisine'}:${!g.crossing ? 'traversée' : g.width < 3 ? 'étroite' : g.span < 3 ? 'coin' : g.turnedPosts ? 'poteau tourné' : 'cadre ' + g.frame.join('+')}`);
  attemptsLog.push({ room: self.ctx.room.id, width: self.doorWidth, coverage: this.coverage(), placed: placed.length, bad });
  builds.set(self.ctx.room.id, {
    base: [...self.base], final: [...plan.status], doors: [...self.corridorDoors], refused: [...self.refused], width: self.doorWidth,
    k: this.line.map(t => t.k), lanes: this.line.map(t => self.ctx.lanes.has(t.k)),
    foreignOpen: this.line.map(t => self.ctx.foreignOpenings.has(t.k)), foreignFrame: this.line.map(t => self.ctx.foreignFrames.has(t.k))
  });
  return placed;
};

function generate(opts: MapGenOptions): GeneratedMap {
  wallRefusals = new Map();
  wallAttempts = new Map();
  builds = new Map();
  attemptsLog = [];
  return MapGenerator.generate(opts);
}

// ---------------------------------------------------------------------------------------------
// Diagnostic des ouvertures d'une enceinte complète
// ---------------------------------------------------------------------------------------------

/** Cause d'une tuile non fermée de la ligne. */
function tileCause(m: GeneratedMap, room: FunctionalRoom, i: number, trace: BuildTrace | undefined, corridorCells: Set<number>, roomCells: Map<number, number>): string {
  const t = enclosureLine(m, room)[i];
  const W = m.width;
  const k = t.k;
  const res = m.reserved[t.y][t.x];
  const tile = m.tiles[t.y][t.x];
  const base = trace?.base[i];
  const fin = trace?.final[i];
  // Portes voulues par le générateur
  if (res & (RESERVED.PATH | RESERVED.SPAWN)) return 'porte: squelette';
  if (res & RESERVED.CORRIDOR_NARROW) return 'porte: couloir étroit';
  if (trace?.foreignOpen[i]) return 'porte: ouverture prévue d\'une voisine';
  if (trace && trace.doors.includes(i)) return 'porte: porte de traversée (3)';
  if (trace && base === 'D' && trace.lanes[i]) return 'porte: allée entière (repli porte large)';
  // Ouvertes par nature
  if (res & RESERVED.OBJECTIVE) return 'ouverte: liseré de l\'objectif';
  if (res & RESERVED.BORDER) return 'ouverte: bande de bord';
  const other = roomCells.get(k);
  if (other !== undefined && other !== room.id) return 'ouverte: cellule d\'une autre salle';
  if (tile.isWater || tile.fluid !== 'NONE') return 'ouverte: eau peu profonde ou berge';
  if (trace?.foreignFrame[i]) return 'ouverte: cadre prévu d\'une voisine';
  if (tile.isCliff) return 'ouverte: falaise';
  // Hôte prévu, non bâti
  const refusal = wallRefusals.get(`${room.id}:${k}`);
  if (base === 'H' && fin !== 'H') {
    if (trace!.refused.includes(i) && refusal) return `refus: ${refusal}`;
    if (corridorCells.has(k)) return 'abandon: couloir large (élargissement ou tronçon court)';
    return 'abandon: élargissement de porte ou tronçon court';
  }
  if (base === 'H' && fin === 'H') return refusal ? `refus: ${refusal}` : 'non posé (stock de tentatives)';
  if (base === 'N' || (!tile.walkable && tile.prop !== null)) return 'ouverte: semis (arbre, rocher)';
  if (m.dressingOccupancy[t.y][t.x] !== 0 && base === 'O') return 'ouverte: pose de la salle (empreinte, liseré)';
  if (corridorCells.has(k)) return 'ouverte: couloir large hors porte';
  if (trace?.lanes[i]) return 'ouverte: allée de porte';
  return `autre (${base ?? '?'}→${fin ?? '?'})`;
}

interface EnclosureDiag {
  label: string;
  roomId: number;
  poi: string;
  variant: string;
  perimeter: number;
  openings: number;
  doors: number;
  breaches: number;
  /** Nombre d'embouchures de couloir de la salle. */
  mouths: number;
  /** Couloirs de la salle de largeur nominale ≥ 5. */
  wideMouths: number;
  doorWidths: number[];
  doorKinds: string[];
  /** Causes de chaque tuile ouverte, par catégorie (dans une porte / dans une brèche). */
  doorTiles: Record<string, number>;
  breachTiles: Record<string, number>;
  /** Cause dominante de chaque brèche. */
  breachCauses: string[];
  width: number;
  wallAttempts: number;
  closure: number;
}

const inc = (r: Record<string, number>, k: string, n = 1) => { r[k] = (r[k] ?? 0) + n; };

function diagnose(label: string, m: GeneratedMap): EnclosureDiag[] {
  const out: EnclosureDiag[] = [];
  const W = m.width;
  const corridorCells = new Set(m.corridors.flatMap(c => c.cells.map(p => p.y * W + p.x)));
  const roomCells = new Map<number, number>();
  for (const r of m.rooms) for (const c of r.cells) roomCells.set(c.y * W + c.x, r.id);
  for (const r of m.rooms) {
    const info = m.architecture!.rooms.find(x => x.id === r.id)!;
    if (!(r.dressing === 'full' && info.enclosure === 'complete' && hasEnclosure(m, r))) continue;
    const trace = builds.get(r.id);
    const closed = closedLine(m, r);
    const n = closed.length;
    const first = closed.indexOf(true);
    const doorTiles: Record<string, number> = {};
    const breachTiles: Record<string, number> = {};
    const breachCauses: string[] = [];
    const doorWidths: number[] = [];
    const doorKinds: string[] = [];
    const line = enclosureLine(m, r);
    const ownCorr = new Set(m.corridors.filter(c => c.mouths.some(mo => mo.roomId === r.id)).flatMap(c => c.cells.map(p => p.y * W + p.x)));
    let doors = 0;
    let breaches = 0;
    let run: number[] = [];
    const flush = () => {
      if (run.length === 0) return;
      const causes = run.map(i => tileCause(m, r, i, trace, corridorCells, roomCells));
      if (causes.some(c => c.startsWith('porte'))) {
        doors++;
        const ks = run.map(i => line[i].k);
        doorKinds.push(ks.some(k => ownCorr.has(k)) ? 'couloir de la salle' : ks.some(k => corridorCells.has(k)) ? 'autre couloir' : causes.includes('porte: squelette') ? 'squelette hors couloir' : 'autre');
        doorWidths.push(run.length);
        causes.forEach(c => inc(doorTiles, c));
      } else {
        breaches++;
        const tally: Record<string, number> = {};
        causes.forEach(c => { inc(breachTiles, c); inc(tally, c); });
        breachCauses.push(Object.entries(tally).sort((a, b) => b[1] - a[1])[0][0]);
      }
      run = [];
    };
    for (let s = 1; s <= n; s++) {
      const i = (first + s) % n;
      if (!closed[i]) run.push(i); else flush();
    }
    flush();
    const mine = m.corridors.filter(c => c.mouths.some(mo => mo.roomId === r.id && mo.cells.length > 0));
    out.push({
      label, roomId: r.id, poi: r.poi, variant: info.variant, perimeter: n, openings: perimeterOpenings(m, r).length, doors, breaches,
      mouths: mine.length, wideMouths: mine.filter(c => c.width >= 5).length, doorWidths, doorKinds, doorTiles, breachTiles, breachCauses,
      width: trace?.width ?? 0, wallAttempts: wallAttempts.get(r.id) ?? 0, closure: perimeterClosure(m, r)
    });
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// Mesures
// ---------------------------------------------------------------------------------------------

const mean = (xs: number[]) => (xs.length === 0 ? NaN : xs.reduce((a, b) => a + b, 0) / xs.length);
const quant = (xs: number[], q: number) => { const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(s.length * q))]; };
const sleep = () => new Promise(r => setTimeout(r, 0));

interface CaseMeasure {
  label: string;
  def: boolean;
  genMs: number;
  gateWidths: number[];
  gateWidthsAll: number[];
  enclosures: { openings: number; closure: number; nature: number }[];
  lostShare: number;
  lost: number;
  reach: number;
  villages: number;
  villagesWithBuilding: number;
  villagesBig: number;
  meshes: number;
  triangles: number;
  drawCalls: number;
  budgetOk: boolean;
  breaks: string[];
  afterDressing: number;
  refusals: Record<string, number>;
  levels: Record<string, number>;
  wideFallback: number;
  failures: Record<string, number>;
  diag: EnclosureDiag[];
  /** Pour chaque enceinte tentée en portes de 3 puis reprise en porte large : ce qui a fait échouer la première. */
  fallbackReasons: string[];
  /** Modules de mur de 2 tuiles, de 1 tuile ; poses ; triangles des poses du kit (hors semis). */
  walls2: number;
  walls1: number;
  poses: number;
  kitTris: number;
  /** Variante retenue par salle (identifiant → nombre). */
  variants: Record<string, number>;
  freedom?: { fits4Mobile: boolean[]; fits4: boolean[]; leaving4: boolean; cut: boolean };
}

function measureCase(label: string, opts: MapGenOptions, isDefault: boolean, freedom: boolean): CaseMeasure {
  const t0 = performance.now();
  const m = generate(opts);
  const genMs = performance.now() - t0;
  const diag = diagnose(label, m);
  const fallbackReasons = attemptsLog.filter((a, i) => a.width === 3 && attemptsLog.slice(i + 1).some(b => b.room === a.room && b.width !== 3))
    .map(a => (a.bad.length > 0 ? [...new Set(a.bad)].join(', ') : `couverture ${a.coverage.toFixed(2)} / poses ${a.placed}`));
  const gc = gateChecks(m).filter(g => g.crossingWithoutDressing && !g.offEnclosure);
  const encl = m.rooms.filter(r => r.dressing === 'full' && m.architecture!.rooms.find(x => x.id === r.id)!.enclosure === 'complete' && hasEnclosure(m, r));
  const bare = MapGenerator.generate({ ...opts, architecture: false });
  const dist = NavSkeletonBuilder.distances(bare.tiles.map(r => r.map(t => t.clearance)), bare.heroSpawn);
  const reach = dist.reduce((a, d) => a + (d >= 0 ? 1 : 0), 0);
  const lost = m.architecture!.deadPockets.reduce((a, p) => a + p.length, 0);
  const dressed = (l?: string) => l === 'full' || l === 'reduced';
  const villages = m.rooms.filter(r => r.poi === 'ROOM_WORKSHOP_CAMP' && dressed(r.dressing));
  const b = legacyBudget(m);
  const levels: Record<string, number> = {};
  const failures: Record<string, number> = {};
  for (const r of m.architecture!.rooms) {
    if (r.enclosure !== 'none') inc(levels, `${r.enclosure}/${r.level}`);
    for (const f of r.failures) inc(failures, f);
  }
  let fr: CaseMeasure['freedom'];
  if (freedom) {
    const f = measureMap(m);
    const themed = f.rooms.filter(r => r.poi !== 'ROOM_AMBUSH_GLADE');
    fr = { fits4Mobile: themed.map(r => r.fits4Mobile), fits4: themed.map(r => r.fits4), leaving4: f.leaving[4] === 4, cut: f.cutPositions > 0 };
  }
  return {
    label, def: isDefault, genMs, gateWidths: gc.map(g => g.width), gateWidthsAll: gc.map(g => g.width),
    enclosures: encl.map(r => ({ openings: perimeterOpenings(m, r).length, closure: perimeterClosure(m, r), nature: natureInside(m, r) })),
    lostShare: lost / reach, lost, reach,
    villages: villages.length,
    villagesWithBuilding: villages.filter(r => m.placements.some(p => p.roomId === r.id && def(p).tags.includes('building'))).length,
    villagesBig: villages.filter(r => m.placements.some(p => p.roomId === r.id && ['gen.tower', 'gen.house.3'].includes(p.pieceId))).length,
    meshes: b.kitSourceMeshes, triangles: b.triangles, drawCalls: 1 + b.kitSourceMeshes + b.proceduralSources, budgetOk: b.ok,
    breaks: solutionBreaks(m), afterDressing: m.navRepairs.afterDressing.length, refusals: m.architecture!.refusals, levels,
    wideFallback: m.architecture!.rooms.filter(r => r.failures.some(f => f.startsWith('gates-width'))).length, failures, diag, fallbackReasons,
    walls2: m.placements.filter(p => def(p).tags.includes('wall') && def(p).footprint.w * def(p).footprint.h === 2).length,
    walls1: m.placements.filter(p => def(p).tags.includes('wall') && def(p).footprint.w * def(p).footprint.h === 1).length,
    poses: m.placements.length,
    kitTris: kitTriangleCount(m.placements),
    variants: m.architecture!.rooms.reduce((a: Record<string, number>, r) => { inc(a, r.variant); return a; }, {}), freedom: fr
  };
}

function specs(from: number, n: number, nForced: number): [string, MapGenOptions, boolean][] {
  const seeds = Array.from({ length: n }, (_, i) => `s${from + i}`);
  return [
    ...seeds.map(s => [s, { seed: s, ...RELIEF }, true] as [string, MapGenOptions, boolean]),
    ...CATACLYSMS.flatMap(c => seeds.slice(0, nForced).map(s => [`${s} ${c}`, { seed: s, cataclysm: c, ...RELIEF }, false] as [string, MapGenOptions, boolean]))
  ];
}

async function mesure(tag: string) {
  mkdirSync(OUT, { recursive: true });
  const n = QUICK ? 40 : 200;
  const nf = QUICK ? 10 : 50;
  generate({ seed: 'warmup' });
  const result: Record<string, CaseMeasure[]> = {};
  for (const [name, from] of [['A', 0], ['B', 200]] as const) {
    const cases: CaseMeasure[] = [];
    for (const [label, opts, isDef] of specs(from, n, nf)) {
      cases.push(measureCase(label, opts, isDef, isDef));
      await sleep();
      if (cases.length % 50 === 0) console.error(`${tag} ${name} ${cases.length}`);
    }
    result[name] = cases;
  }
  writeFileSync(`${OUT}/mesures-${tag}.json`, JSON.stringify(result));
  console.log(summaryTable([tag], [result]));
}

// ---------------------------------------------------------------------------------------------
// Tableaux
// ---------------------------------------------------------------------------------------------

type Result = Record<string, CaseMeasure[]>;
const pc = (x: number, d = 1) => (Number.isFinite(x) ? `${(100 * x).toFixed(d).replace('.', ',')} %` : '—');
const fr = (x: number, d = 2) => (Number.isFinite(x) ? x.toFixed(d).replace('.', ',') : '—');

function metrics(cs: CaseMeasure[]): [string, string][] {
  const widths = cs.flatMap(c => c.gateWidths);
  const enc = cs.flatMap(c => c.enclosures);
  const defs = cs.filter(c => c.def);
  const freedom = defs.filter(c => c.freedom).map(c => c.freedom!);
  const villages = cs.reduce((a, c) => a + c.villages, 0);
  const t = defs.map(c => c.genMs);
  const refus = (k: string) => defs.reduce((a, c) => a + (c.refusals[k] ?? 0), 0);
  const levels: Record<string, number> = {};
  cs.forEach(c => Object.entries(c.levels).forEach(([k, v]) => inc(levels, k, v)));
  return [
    ['C1 portes jugées ; largeur moyenne (seuil d\'origine ≤ 5)', `${widths.length} ; ${fr(mean(widths))}`],
    ['C1 portes de 3 tuiles ; de plus de 5 tuiles', `${pc(widths.filter(w => w === 3).length / widths.length)} ; ${pc(widths.filter(w => w > 5).length / widths.length)}`],
    ['Modules de mur : de 2 tuiles ; de 1 tuile ; part des modules de 2', (() => {
      const w2 = cs.reduce((a, c) => a + (c.walls2 ?? 0), 0);
      const w1 = cs.reduce((a, c) => a + (c.walls1 ?? 0), 0);
      return `${w2} ; ${w1} ; ${pc(w2 / (w1 + w2))}`;
    })()],
    ['Poses par carte ; triangles des poses du kit par carte (moyenne ; max)', `${fr(mean(cs.map(c => c.poses ?? NaN)), 1)} ; ${Math.round(mean(cs.map(c => c.kitTris ?? NaN)))} ; ${Math.max(...cs.map(c => c.kitTris ?? 0))}`],
    ['C1 enceintes complètes bâties ; dont à ≤ 2 ouvertures (nombre)', `${enc.length} ; ${enc.filter(e => e.openings <= 2).length}`],
    ['C1 part à ≤ 2 ouvertures (seuil d\'origine ≥ 0,55)', fr(enc.filter(e => e.openings <= 2).length / enc.length, 3)],
    ['C1 ouvertures moyennes ; fermeture moyenne (seuil ≥ 0,70)', `${fr(mean(enc.map(e => e.openings)))} ; ${fr(mean(enc.map(e => e.closure)), 3)}`],
    ['Enceintes complètes : full ; reduced ; bare', `${levels['complete/full'] ?? 0} ; ${levels['complete/reduced'] ?? 0} ; ${levels['complete/bare'] ?? 0}`],
    ['Enceintes partielles : full ; reduced ; bare', `${levels['partial/full'] ?? 0} ; ${levels['partial/reduced'] ?? 0} ; ${levels['partial/bare'] ?? 0}`],
    ['Variantes retenues, graines par défaut : camp.fort / camp.open ; sanctuary.closed / sanctuary.circle', (() => {
      const v: Record<string, number> = {};
      defs.forEach(c => Object.entries(c.variants ?? {}).forEach(([k, n]) => inc(v, k, n)));
      return `${v['camp.fort'] ?? 0} / ${v['camp.open'] ?? 0} ; ${v['sanctuary.closed'] ?? 0} / ${v['sanctuary.circle'] ?? 0}`;
    })()],
    ['Salles en repli « porte large »', String(cs.reduce((a, c) => a + c.wideFallback, 0))],
    ['C2 ancres perdues (total ; max par carte, seuil ≤ 2 %)', `${pc(cs.reduce((a, c) => a + c.lost, 0) / cs.reduce((a, c) => a + c.reach, 0), 2)} ; ${pc(Math.max(...cs.map(c => c.lostShare)), 2)}`],
    ['C3 villages avec bâtiment (seuil ≥ 0,75)', `${fr(cs.reduce((a, c) => a + c.villagesWithBuilding, 0) / villages, 3)} (${villages} villages)`],
    ['C4 tour ou maison 3×3 (seuil ≥ 0,20)', fr(cs.reduce((a, c) => a + c.villagesBig, 0) / villages, 3)],
    ['C5 enceintes avec > 2 props de nature (seuil 0)', String(enc.filter(e => e.nature > 2).length)],
    ['Budget : maillages max (≤ 35) ; triangles kit + semis max (≤ 45 000) ; moyenne', `${Math.max(...cs.map(c => c.meshes))} ; ${Math.max(...cs.map(c => c.triangles))} ; ${Math.round(mean(cs.map(c => c.triangles)))}`],
    ['Draw calls estimés (1 + sources + gabarits) : max (≤ 60) ; moyenne', `${Math.max(...cs.map(c => c.drawCalls))} ; ${fr(mean(cs.map(c => c.drawCalls)), 1)}`],
    ['Solutions cassées (objectif, sorties, salles, audit, afterDressing)', String(cs.filter(c => c.breaks.length > 0).length)],
    ['`navRepairs.afterDressing` non vide', String(cs.filter(c => c.afterDressing > 0).length)],
    ['Liberté : salles à thème qui tiennent 4 héros mobiles', pc(mean(freedom.flatMap(f => f.fits4Mobile).map(Number)))],
    ['Liberté : cartes où les 4 héros passent', pc(mean(freedom.map(f => Number(f.leaving4))))],
    ['Liberté : cartes où un héros arrêté coupe une sortie ou l\'objectif', pc(mean(freedom.map(f => Number(f.cut))))],
    ['Refus du moteur (graines par défaut) : pocket ; detour ; relief ; overlap ; occlusion ; reserved ; support', ['pocket', 'detour', 'relief', 'overlap', 'occlusion', 'reserved', 'support'].map(refus).join(' ; ')],
    ['Temps de génération, graines par défaut (ms) : moyenne ; p95', `${fr(mean(t), 1)} ; ${fr(quant(t, 0.95), 1)}`]
  ];
}

function summaryTable(tags: string[], results: Result[]): string {
  const lines: string[] = [];
  for (const set of ['A', 'B']) {
    const head = set === 'A' ? 'Échantillon A (graines des tests : s0…s199, s0…s49 × 4 cataclysmes ; liberté sur s0…s199)' : 'Échantillon B (vérification croisée : s200…s399, s200…s249 × 4 cataclysmes ; liberté sur s200…s399)';
    lines.push(`### ${head}`, '', `| mesure | ${tags.join(' | ')} |`, `|---|${tags.map(() => '---:').join('|')}|`);
    const cols = results.map(r => metrics(r[set]));
    cols[0].forEach(([k], i) => lines.push(`| ${k} | ${cols.map(c => c[i][1]).join(' | ')} |`));
    lines.push('');
  }
  return lines.join('\n');
}

function diagTable(tag: string, r: Result): string {
  const d = [...r.A, ...r.B].flatMap(c => c.diag);
  const dA = r.A.flatMap(c => c.diag);
  const lines: string[] = [`## Diagnostic des ouvertures — ${tag}`, ''];
  const fb: Record<string, number> = {};
  [...r.A, ...r.B].forEach(c => (c.fallbackReasons ?? []).forEach(x => inc(fb, x.replace(/couverture [0-9.]+ \/ poses \d+/, 'couverture ou longueur de mur insuffisante'))));
  lines.push('### Repli « porte large » (A + B) : pourquoi l\'enceinte en portes de 3 a échoué', '', '| verdict de la première tentative | enceintes |', '|---|---:|');
  Object.entries(fb).sort((a, b) => b[1] - a[1]).forEach(([k, v]) => lines.push(`| ${k} | ${v} |`));
  lines.push('');
  for (const [name, ds] of [['A', dA], ['A + B', d]] as const) {
    const n = ds.length;
    const over = ds.filter(e => e.openings > 2);
    lines.push(`### Échantillon ${name} : ${n} enceintes complètes bâties, ${over.length} à plus de 2 ouvertures (${pc(over.length / n)})`, '');
    lines.push('| décomposition | enceintes | part |', '|---|---:|---:|');
    const row = (k: string, x: number, of = n) => lines.push(`| ${k} | ${x} | ${pc(x / of)} |`);
    row('≤ 2 ouvertures', ds.filter(e => e.openings <= 2).length);
    row('> 2 ouvertures parce que ≥ 3 PORTES (structurel : couloirs, squelette)', over.filter(e => e.doors >= 3).length);
    row('… dont ≥ 3 embouchures de couloir', over.filter(e => e.doors >= 3 && e.mouths >= 3).length);
    row('> 2 ouvertures avec ≤ 2 portes : les BRÈCHES font la différence', over.filter(e => e.doors <= 2).length);
    row('> 2 ouvertures, ≥ 3 portes ET au moins une brèche', over.filter(e => e.doors >= 3 && e.breaches > 0).length);
    lines.push('');
    const hist = (f: (e: EnclosureDiag) => number) => { const h: Record<number, number> = {}; ds.forEach(e => inc(h, f(e))); return Object.entries(h).map(([k, v]) => `${k} : ${v}`).join(' ; '); };
    lines.push(`- Embouchures de couloir par enceinte : ${hist(e => e.mouths)}`);
    lines.push(`- … dont couloirs de 5 ou 7 tuiles : ${hist(e => e.wideMouths)}`);
    lines.push(`- Portes par enceinte : ${hist(e => e.doors)}`);
    const dk: Record<string, number> = {};
    ds.forEach(e => (e.doorKinds ?? []).forEach(k => inc(dk, k)));
    lines.push(`- Nature des portes : ${Object.entries(dk).map(([k, v]) => `${k} : ${v}`).join(' ; ')}`);
    const dk3: Record<string, number> = {};
    over.filter(e => e.doors >= 3).forEach(e => (e.doorKinds ?? []).forEach(k => inc(dk3, k)));
    lines.push(`- … dans les enceintes à ≥ 3 portes : ${Object.entries(dk3).map(([k, v]) => `${k} : ${v}`).join(' ; ')}`);
    lines.push(`- Brèches par enceinte : ${hist(e => e.breaches)}`);
    lines.push(`- Largeur de porte tentée par l'enceinte retenue (3, ou Infinity = repli porte large) : ${hist(e => e.width)}`);
    lines.push(`- Tentatives de pose de mur par salle : moyenne ${fr(mean(ds.map(e => e.wallAttempts)), 1)}, max ${Math.max(...ds.map(e => e.wallAttempts))} (plafond du constructeur : 160 par enceinte)`, '');
    const bc: Record<string, number> = {};
    ds.forEach(e => e.breachCauses.forEach(c => inc(bc, c)));
    const nb = Object.values(bc).reduce((a, b) => a + b, 0);
    lines.push(`Cause dominante des ${nb} brèches :`, '', '| cause | brèches | part |', '|---|---:|---:|');
    Object.entries(bc).sort((a, b) => b[1] - a[1]).forEach(([k, v]) => lines.push(`| ${k} | ${v} | ${pc(v / nb)} |`));
    lines.push('');
    const bt: Record<string, number> = {};
    const dt: Record<string, number> = {};
    ds.forEach(e => { Object.entries(e.breachTiles).forEach(([k, v]) => inc(bt, k, v)); Object.entries(e.doorTiles).forEach(([k, v]) => inc(dt, k, v)); });
    const widths = ds.flatMap(e => e.doorWidths);
    const ntd = Object.values(dt).reduce((a, b) => a + b, 0);
    lines.push(`Tuiles des ${widths.length} portes (largeur moyenne sur la ligne ${fr(mean(widths))} ; ${pc(widths.filter(w => w > 5).length / widths.length)} de plus de 5) :`, '', '| cause de la tuile ouverte | tuiles | part |', '|---|---:|---:|');
    Object.entries(dt).sort((a, b) => b[1] - a[1]).forEach(([k, v]) => lines.push(`| ${k} | ${v} | ${pc(v / ntd)} |`));
    lines.push('');
    const ntb = Object.values(bt).reduce((a, b) => a + b, 0);
    lines.push(`Tuiles des brèches (${ntb}) :`, '', '| cause de la tuile ouverte | tuiles | part |', '|---|---:|---:|');
    Object.entries(bt).sort((a, b) => b[1] - a[1]).forEach(([k, v]) => lines.push(`| ${k} | ${v} | ${pc(v / ntb)} |`));
    lines.push('');
  }
  return lines.join('\n');
}

function tableau(tags: string[]) {
  const results = tags.map(t => JSON.parse(readFileSync(`${OUT}/mesures-${t}.json`, 'utf8')) as Result);
  const md = [`# Reprise du générateur d'architecture (72×40 avec eau) — mesures ${tags.join(' / ')}`, '',
    '> Généré par `npx vite-node tools/probes/reprise-architecture-72x40.ts tableau ' + tags.join(' ') + '`. Temps : machine partagée, indicatifs.', '',
    summaryTable(tags, results)].join('\n');
  writeFileSync(`${OUT}/tableau.md`, md);
  console.log(md);
  tags.forEach((t, i) => {
    const dm = diagTable(t, results[i]);
    writeFileSync(`${OUT}/diagnostic-${t}.md`, `# Diagnostic des ouvertures (${t})\n\n> Généré par \`npx vite-node tools/probes/reprise-architecture-72x40.ts tableau\`.\n\n${dm}`);
    console.log(dm);
  });
}

// ---------------------------------------------------------------------------------------------
// Vues de dessus schématiques
// ---------------------------------------------------------------------------------------------

const VIEW_SEEDS = ['s3', 's17', 's42', 's211'];
const S = 10;

type RGB = [number, number, number];
function render(m: GeneratedMap): { width: number; height: number; data: Uint8Array } {
  const W = m.width;
  const H = m.height;
  const width = W * S;
  const height = H * S;
  const data = new Uint8Array(width * height * 4);
  const rect = (x0: number, y0: number, w: number, h: number, c: RGB) => {
    for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) {
      if (x < 0 || y < 0 || x >= width || y >= height) continue;
      const o = (y * width + x) * 4;
      data[o] = c[0]; data[o + 1] = c[1]; data[o + 2] = c[2]; data[o + 3] = 255;
    }
  };
  const corridorCells = new Set(m.corridors.flatMap(c => c.cells.map(p => p.y * W + p.x)));
  const roomOf = new Map<number, number>();
  for (const r of m.rooms) for (const c of r.cells) roomOf.set(c.y * W + c.x, r.id);
  let hmin = Infinity, hmax = -Infinity;
  for (const row of m.tiles) for (const t of row) { hmin = Math.min(hmin, t.stepLevel); hmax = Math.max(hmax, t.stepLevel); }
  // Sol
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const t = m.tiles[y][x];
    const k = y * W + x;
    const v = (t.stepLevel - hmin) / Math.max(1e-6, hmax - hmin);
    let c: RGB = [Math.round(110 + 90 * v), Math.round(150 + 70 * v), Math.round(95 + 60 * v)];
    if (roomOf.has(k)) c = [Math.round(220 + 30 * v), Math.round(212 + 30 * v), Math.round(185 + 30 * v)];
    else if (corridorCells.has(k)) c = [Math.round(185 + 40 * v), Math.round(160 + 40 * v), Math.round(115 + 40 * v)];
    if (t.isCliff) c = [95, 75, 60];
    if (t.fluid === 'LAVA') c = [220, 70, 30];
    else if (t.isWater) c = t.isShallowWater ? [120, 175, 220] : [40, 90, 170];
    rect(x * S, y * S, S, S, c);
    if (t.prop !== null && !t.walkable) rect(x * S + 3, y * S + 3, S - 6, S - 6, [40, 110, 50]);
    if (m.reserved[y][x] & (RESERVED.PATH | RESERVED.SPAWN)) rect(x * S + 4, y * S + 4, 2, 2, [230, 180, 0]);
  }
  // Lignes d'enceinte des salles qui ont des murs : tuiles non fermées encadrées — cyan dans une porte (ouverture qui
  // contient du squelette ou touche un couloir), magenta dans une brèche ; gris sur un côté non bâti d'une enceinte partielle.
  const owner = footprintOwner(m);
  for (const r of m.rooms) {
    if (!hasEnclosure(m, r)) continue;
    const line = enclosureLine(m, r);
    const closed = closedLine(m, r);
    const partial = m.architecture?.rooms.find(x => x.id === r.id)?.enclosure === 'partial';
    const built = new Set<string>();
    for (const t of line) {
      const j = owner[t.k];
      if (!t.corner && j >= 0 && m.placements[j].roomId === r.id && isWallPiece(def(m.placements[j]))) t.sides.forEach(sd => built.add(sd));
    }
    // Ouvertures = suites de tuiles non fermées ; une ouverture est une porte si l'une de ses tuiles est du squelette,
    // d'un couloir, ou touche un couloir (porte devant une embouchure).
    const W2 = m.width;
    const doorTile = (t: { x: number; y: number; k: number }) => (m.reserved[t.y][t.x] & (RESERVED.PATH | RESERVED.SPAWN | RESERVED.CORRIDOR_NARROW)) !== 0 ||
      [-1, 0, 1].some(dy => [-1, 0, 1].some(dx => corridorCells.has((t.y + dy) * W2 + t.x + dx)));
    const n = line.length;
    const first = closed.indexOf(true);
    const runs: number[][] = [];
    let cur: number[] = [];
    for (let s2 = 1; s2 <= n && first >= 0; s2++) {
      const i = (first + s2) % n;
      if (!closed[i]) cur.push(i); else if (cur.length) { runs.push(cur); cur = []; }
    }
    for (const run of runs) {
      const door = run.some(i => doorTile(line[i]));
      for (const i of run) {
        const t = line[i];
        const unbuilt = partial && t.sides.every(sd => !built.has(sd));
        const c: RGB = unbuilt ? [150, 150, 150] : door ? [0, 170, 190] : [230, 0, 200];
        const w = unbuilt ? 1 : 2;
        rect(t.x * S, t.y * S, S, w, c); rect(t.x * S, t.y * S + S - w, S, w, c); rect(t.x * S, t.y * S, w, S, c); rect(t.x * S + S - w, t.y * S, w, S, c);
      }
    }
  }
  // Poses
  for (const p of m.placements) {
    const d = def(p);
    const tags = d.tags;
    let c: RGB = [230, 140, 40];
    if (tags.includes('gate-post')) c = [210, 30, 30];
    else if (tags.includes('post')) c = [90, 40, 40];
    // Module de mur de 2 tuiles : noir ; module de 1 et angle : gris foncé (on lit la découpe de l'enceinte).
    else if (tags.includes('wall') && d.footprint.w * d.footprint.h === 2) c = [20, 20, 25];
    else if (tags.includes('wall') || tags.includes('corner')) c = [95, 95, 110];
    else if (tags.includes('building')) c = [120, 60, 160];
    else if (tags.includes('anchor')) c = [200, 90, 140];
    else if (!d.pathMask.includes(1)) c = [250, 220, 120];
    for (const cell of footprintCells(d, p)) {
      if (cell.cell === 1 || tags.includes('wall') || tags.includes('corner')) rect(cell.x * S + 1, cell.y * S + 1, S - 2, S - 2, c);
      else rect(cell.x * S + 3, cell.y * S + 3, S - 6, S - 6, c);
    }
  }
  return { width, height, data };
}

function vues(tag: string, ref?: string) {
  mkdirSync(OUT, { recursive: true });
  for (const seed of VIEW_SEEDS) {
    const m = generate({ seed, ...RELIEF });
    const img = render(m);
    console.log(seed, tag, m.architecture!.rooms.map(r => {
      const room = m.rooms.find(x => x.id === r.id)!;
      const rc = r.rect ?? enclosureRect(m, room);
      return `salle ${r.id} ${room.poi.replace('ROOM_', '')} ${r.variant} ${r.level} (${r.enclosure}${hasEnclosure(m, room) ? `, ${perimeterOpenings(m, room).length} ouvertures, rect ${rc.x0},${rc.y0}-${rc.x1},${rc.y1}` : ''})${r.failures.length ? ' [' + r.failures.filter(f => !f.startsWith('dep/') && !f.startsWith('anchor/')).join(',') + ']' : ''}`;
    }).join(' | '));
    const file = `${OUT}/vue-${seed}-${tag}.png`;
    writeFileSync(file, encodePng(img));
    if (ref && existsSync(`${OUT}/vue-${seed}-${ref}.png`)) {
      const a = decodePng(readFileSync(`${OUT}/vue-${seed}-${ref}.png`));
      const gap = 12;
      const w = Math.max(a.width, img.width);
      const h = a.height + gap + img.height;
      const data = new Uint8Array(w * h * 4).fill(255);
      const blit = (src: { width: number; height: number; data: Uint8Array }, oy: number) => {
        for (let y = 0; y < src.height; y++) data.set(src.data.subarray(y * src.width * 4, (y + 1) * src.width * 4), ((oy + y) * w) * 4);
      };
      blit(a, 0);
      blit(img, a.height + gap);
      writeFileSync(`${OUT}/planche-${seed}.png`, encodePng({ width: w, height: h, data }));
    }
    console.log(file);
  }
}

// ---------------------------------------------------------------------------------------------

const [cmd, ...args] = process.argv.slice(2).filter((a, i, all) => !a.startsWith('--') && all[i - 1] !== '--hauteur');
if (cmd === 'mesure') await mesure(args[0] ?? 'courant');
else if (cmd === 'tableau') tableau(args);
else if (cmd === 'vues') vues(args[0] ?? 'courant', args[1]);
else console.log('usage : mesure <étiquette> | tableau <avant> <après> | vues <étiquette> [<référence>]');
void terrainBlocked;
