/**
 * Sonde du jalon A1, hydrologie (pure, Node) : mesures AVANT / APRÈS sur le plateau par défaut 72×40.
 *
 * La même sonde tourne sur deux arbres : l'arbre de travail (APRÈS) et un instantané de l'arbre de référence
 * (AVANT), dans lequel on copie ce fichier et `movement-freedom-measure.ts`. Elle ne lit que des champs qui
 * existent dans les deux versions de la carte.
 *
 * Usage (racine d'un arbre) :
 *   npx vite-node tools/probes/a1-hydrologie.ts mesure <sortie.json> [--quick] [--liberte 200] [--depart 200]
 *       composition (s0…s199), habillage (s0…s199 + s0…s49 × 4 cataclysmes), navigation (s0…s199),
 *       liberté de mouvement (s0…s99), temps de trajet (s0…s199)
 *   npx vite-node tools/probes/a1-hydrologie.ts temps <sortie.json> [--n 40]
 *       durée de génération (`generationDurationMs`) sous Node, s0…s(n-1), après 3 cartes de chauffe
 *   npx vite-node tools/probes/a1-hydrologie.ts tableaux <avant.json> <après.json> <temps-avant.json…> apres: <temps-après.json…>
 *       [--sortie <fichier.md> <titre…>] : écrit tools/probes/reports/a1-hydrologie/mesures.md (ou <fichier.md>)
 *   npx vite-node tools/probes/a1-hydrologie.ts vues <étiquette> <graines…> [--dossier a1-lacs]
 *       vues de dessus schématiques (6 px par tuile), vue-<graine>-<étiquette>.png
 *   npx vite-node tools/probes/a1-hydrologie.ts planches <haut> <bas> <graines…> [--dossier a1-lacs]
 *       planche-<graine>.png : vue <haut> au-dessus de la vue <bas>
 *   option commune --dossier <nom> : dossier du rapport (défaut a1-hydrologie)
 * Procédure complète : tools/probes/reports/a1-hydrologie/rapport.md, § « Rejouer ».
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { MapGenerator } from '../../src/core/generator/map-generator';
import { AStarPathfinder } from '../../src/core/navigation/pathfinding';
import { NavSkeletonBuilder } from '../../src/core/navigation/nav-skeleton';
import { ReachabilityGuard } from '../../src/core/navigation/reachability';
import { DEFAULT_PARAMS, simulatePath } from '../../src/core/movement/movement-model';
import { terrainOf } from '../../src/core/movement/terrain';
import { gateChecks, hasEnclosure, perimeterClosure, perimeterOpenings, STRONG_THEME_POIS } from '../../src/core/dressing/architecture/audit';
import type { GeneratedMap, MapGenOptions, Point, TileData } from '../../src/core/types';
import { measureMap, solutionBreaks } from './movement-freedom-measure';
import { lakeShape, type LakeShape } from '../../src/core/generator/lake-shape';
import { decodePng, encodePng } from '../kit/lib/png.mjs';

const [, , mode, ...args] = process.argv;
/** `--dossier <nom>` : sous-dossier de tools/probes/reports (défaut a1-hydrologie). */
const REPORT = `tools/probes/reports/${args.includes('--dossier') ? args[args.indexOf('--dossier') + 1] : 'a1-hydrologie'}`;
const QUICK = args.includes('--quick');
/** `--depart N` : graines sN…, pour un second échantillon indépendant (défaut 0). */
const START = args.includes('--depart') ? Number(args[args.indexOf('--depart') + 1]) : 0;
const seeds = (n: number) => Array.from({ length: n }, (_, i) => `s${START + i}`);
const yieldLoop = () => new Promise(r => setTimeout(r, 0));
const N4: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1]];

// ---------------------------------------------------------------------------------------------
// Mesures d'une carte
// ---------------------------------------------------------------------------------------------

/** Plus petite étendue d'eau calme comptée comme un lac (tuiles 4-connexes d'eau hors rivière). */
const LAKE_MIN_TILES = 6;

const isWater = (t: TileData) => t.fluid === 'WATER' || t.isWater;
const isCalm = (t: TileData) => isWater(t) && !t.isRiver;

function componentCells(m: GeneratedMap, pred: (t: TileData) => boolean): Point[][] {
  const seen = new Uint8Array(m.width * m.height);
  const out: Point[][] = [];
  for (let y = 0; y < m.height; y++) for (let x = 0; x < m.width; x++) {
    if (seen[y * m.width + x] || !pred(m.tiles[y][x])) continue;
    const comp: Point[] = [];
    const stack = [y * m.width + x];
    seen[stack[0]] = 1;
    while (stack.length) {
      const k = stack.pop()!;
      const cx = k % m.width, cy = (k - cx) / m.width;
      comp.push({ x: cx, y: cy });
      for (const [dx, dy] of N4) {
        const nx = cx + dx, ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= m.width || ny >= m.height) continue;
        const nk = ny * m.width + nx;
        if (seen[nk] || !pred(m.tiles[ny][nx])) continue;
        seen[nk] = 1;
        stack.push(nk);
      }
    }
    out.push(comp);
  }
  return out;
}

function componentSizes(m: GeneratedMap, pred: (t: TileData) => boolean): number[] {
  const seen = new Uint8Array(m.width * m.height);
  const out: number[] = [];
  for (let y = 0; y < m.height; y++) for (let x = 0; x < m.width; x++) {
    if (seen[y * m.width + x] || !pred(m.tiles[y][x])) continue;
    let n = 0;
    const stack = [y * m.width + x];
    seen[stack[0]] = 1;
    while (stack.length) {
      const k = stack.pop()!;
      n++;
      const cx = k % m.width, cy = (k - cx) / m.width;
      for (const [dx, dy] of N4) {
        const nx = cx + dx, ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= m.width || ny >= m.height) continue;
        const nk = ny * m.width + nx;
        if (seen[nk] || !pred(m.tiles[ny][nx])) continue;
        seen[nk] = 1;
        stack.push(nk);
      }
    }
    out.push(n);
  }
  return out;
}

interface Composition {
  water: number; calm: number; deep: number; river: number; lava: number; cliff: number;
  lakes: number; lakeTiles: number[]; deepInLake: number;
  /** Forme de chaque lac (composante d'eau calme d'au moins LAKE_MIN_TILES tuiles), `lake-shape.ts`. */
  shapes: LakeShape[];
  /** Tuiles de salle et de couloir sous l'eau (toutes, puis profondes). */
  roomWater: number; corridorWater: number; skeletonDeep: number;
}

function composition(m: GeneratedMap): Composition {
  const n = m.width * m.height;
  const tiles = m.tiles.flat();
  const corridor = new Set(m.corridors.flatMap(c => c.cells.map(p => p.y * m.width + p.x)));
  const lakes = componentSizes(m, isCalm).filter(s => s >= LAKE_MIN_TILES);
  let skeletonDeep = 0;
  for (const t of tiles) if (m.reserved[t.y][t.x] !== 0 && isWater(t) && !t.isShallowWater) skeletonDeep++;
  return {
    water: tiles.filter(isWater).length / n,
    calm: tiles.filter(isCalm).length / n,
    deep: tiles.filter(t => isWater(t) && !t.isShallowWater).length / n,
    river: tiles.filter(t => t.isRiver).length / n,
    lava: tiles.filter(t => t.fluid === 'LAVA').length / n,
    cliff: tiles.filter(t => t.isCliff).length / n,
    lakes: lakes.length,
    lakeTiles: lakes,
    shapes: componentCells(m, isCalm).filter(c => c.length >= LAKE_MIN_TILES).map(lakeShape),
    deepInLake: tiles.filter(t => isCalm(t) && !t.isShallowWater).length,
    roomWater: tiles.filter(t => t.roomId !== undefined && isWater(t)).length,
    corridorWater: tiles.filter(t => corridor.has(t.y * m.width + t.x) && isWater(t)).length,
    skeletonDeep
  };
}

interface Dressing {
  attempts: number; refusals: Record<string, number>;
  rooms: { poi: string; level: string; strong: boolean; complete: boolean }[];
  gateWidths: number[]; openings: number[]; closure: number[];
}

function dressing(m: GeneratedMap): Dressing {
  const arch = m.architecture!;
  const complete = m.rooms.filter(r => r.dressing === 'full' && arch.rooms.find(a => a.id === r.id)?.enclosure === 'complete' && hasEnclosure(m, r));
  return {
    attempts: arch.attempts,
    refusals: arch.refusals,
    rooms: m.rooms.map(r => ({
      poi: r.poi, level: r.dressing ?? 'none', strong: (STRONG_THEME_POIS as readonly string[]).includes(r.poi),
      complete: complete.includes(r)
    })),
    gateWidths: gateChecks(m).filter(g => g.crossingWithoutDressing && !g.offEnclosure).map(g => g.width),
    openings: complete.map(r => perimeterOpenings(m, r).length),
    closure: complete.map(r => perimeterClosure(m, r))
  };
}

interface Trip { duration: number; length: number; waterShare: number }

/** Ancre atteignable (BFS depuis le spawn) de la salle la plus proche de son centre ; égalités : plus petit indice. */
function roomAnchor(m: GeneratedMap, dist: Int32Array, roomId: number): Point | null {
  const r = m.rooms[roomId];
  let best: Point | null = null, bd = Infinity;
  for (const c of r.cells) {
    if (c.x > m.width - 2 || c.y > m.height - 2 || dist[c.y * m.width + c.x] < 0) continue;
    const d = Math.hypot(c.x - r.centerX, c.y - r.centerY);
    if (d < bd - 1e-9) { bd = d; best = c; }
  }
  return best;
}

function trip(m: GeneratedMap, a: Point, b: Point): Trip | null {
  const cl = m.tiles.map(r => r.map(t => t.clearance));
  const res = AStarPathfinder.findPath(a.x, a.y, b.x, b.y, cl, m.tiles.map(r => r.map(t => t.elevation)), m.tiles.map(r => r.map(t => t.isShallowWater)));
  if (!res.found) return null;
  const terrain = terrainOf(m);
  const sim = simulatePath(res.path, terrain, DEFAULT_PARAMS);
  const wet = res.path.filter(p => terrain.kinds(p.x, p.y).some(k => k === 'eau' || k === 'roseaux')).length;
  return { duration: sim.duration, length: sim.length, waterShare: wet / res.path.length };
}

function trips(m: GeneratedMap): { neighbour: (Trip | null)[]; objective: Trip | null } {
  const cl = m.tiles.map(r => r.map(t => t.clearance));
  const dist = NavSkeletonBuilder.distances(cl, m.heroSpawn);
  const neighbour = m.corridors.map(c => {
    const a = roomAnchor(m, dist, c.fromRoomId), b = roomAnchor(m, dist, c.toRoomId);
    return a && b ? trip(m, a, b) : null;
  });
  const approaches = ReachabilityGuard.objectiveApproaches(m.objective, 2, m.width, m.height).filter(g => dist[g.y * m.width + g.x] >= 0);
  approaches.sort((p, q) => dist[p.y * m.width + p.x] - dist[q.y * m.width + q.x] || (p.y * m.width + p.x) - (q.y * m.width + q.x));
  return { neighbour, objective: approaches.length ? trip(m, m.heroSpawn, approaches[0]) : null };
}

/**
 * Coupures par un héros arrêté (même définition que `measureMap`) : positions des chemins spawn → objectif et
 * spawn → sorties où un seul héros arrêté coupe l'objectif ou une sortie ; pour chacune, distance de Tchebychev
 * de son empreinte 2×2 à la plus proche tuile d'eau (∞ sans eau).
 */
function cutsWithWater(m: GeneratedMap): number[] {
  const W = m.width, H = m.height;
  const cl = m.tiles.map(r => r.map(t => t.clearance));
  const stopped = (b: Point, x: number, y: number) => Math.abs(b.x - x) < 2 && Math.abs(b.y - y) < 2;
  const reach = (blocker: Point) => {
    const d = new Int32Array(W * H).fill(-1);
    const s = m.heroSpawn;
    if (cl[s.y][s.x] < 2 || stopped(blocker, s.x, s.y)) return d;
    const q = [s.y * W + s.x];
    d[q[0]] = 0;
    for (let i = 0; i < q.length; i++) {
      const k = q[i], x = k % W, y = (k - x) / W;
      for (const [dx, dy] of N4) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx > W - 2 || ny > H - 2) continue;
        const nk = ny * W + nx;
        if (d[nk] !== -1 || cl[ny][nx] < 2 || stopped(blocker, nx, ny)) continue;
        d[nk] = d[k] + 1;
        q.push(nk);
      }
    }
    return d;
  };
  const dist = NavSkeletonBuilder.distances(cl, m.heroSpawn);
  const approaches = ReachabilityGuard.objectiveApproaches(m.objective, 2, W, H);
  const positions = new Map<number, Point>();
  for (const p of [NavSkeletonBuilder.pathTo(cl, dist, approaches), ...m.exits.map(e => NavSkeletonBuilder.pathTo(cl, dist, [e.anchor]))].flat()) positions.set(p.y * W + p.x, p);
  const waterTiles = m.tiles.flat().filter(isWater);
  const out: number[] = [];
  for (const p of positions.values()) {
    if (stopped(p, m.heroSpawn.x, m.heroSpawn.y) || m.exits.some(e => stopped(p, e.anchor.x, e.anchor.y))) continue;
    const d = reach(p);
    if (approaches.some(g => d[g.y * W + g.x] >= 0) && m.exits.every(e => d[e.anchor.y * W + e.anchor.x] >= 0)) continue;
    let near = Infinity;
    for (const t of waterTiles) near = Math.min(near, Math.max(Math.max(0, p.x - t.x, t.x - p.x - 1), Math.max(0, p.y - t.y, t.y - p.y - 1)));
    out.push(near);
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// Modes
// ---------------------------------------------------------------------------------------------

async function measureAll(out: string): Promise<void> {
  const n = QUICK ? 30 : 200;
  const li = args.indexOf('--liberte');
  const nFree = QUICK ? 30 : li >= 0 ? Number(args[li + 1]) : 100;
  const t0 = performance.now();
  const base: unknown[] = [];
  for (const seed of seeds(n)) {
    const m = MapGenerator.generate({ seed });
    const i = Number(seed.slice(1)) - START;
    base.push({
      seed,
      cataclysm: m.cataclysm.type,
      composition: composition(m),
      dressing: dressing(m),
      breaks: solutionBreaks(m),
      repairs: { objective: m.navRepairs.objective.length, exits: m.navRepairs.exits.length, rooms: m.navRepairs.rooms.length },
      freedom: i < nFree ? measureMap(m) : null,
      cuts: i < nFree ? cutsWithWater(m).map(d => (Number.isFinite(d) ? d : 99)) : null,
      trips: trips(m)
    });
    await yieldLoop();
  }
  const forced: unknown[] = [];
  for (const cataclysm of ['CRATER', 'VOLCANO', 'RIFT', 'NONE'] as const) {
    for (const seed of seeds(QUICK ? 10 : 50)) {
      const m = MapGenerator.generate({ seed, cataclysm } as MapGenOptions);
      forced.push({ seed, cataclysm, composition: composition(m), dressing: dressing(m), breaks: solutionBreaks(m) });
      await yieldLoop();
    }
  }
  writeFileSync(out, JSON.stringify({ node: process.version, durationS: (performance.now() - t0) / 1000, base, forced }));
  console.log(`écrit ${out} (${((performance.now() - t0) / 1000).toFixed(1)} s)`);
}

function timeAll(out: string): void {
  const k = args.indexOf('--n');
  const n = k >= 0 ? Number(args[k + 1]) : 40;
  for (const seed of ['w0', 'w1', 'w2']) MapGenerator.generate({ seed });
  const ms: number[] = [];
  for (const seed of seeds(n)) ms.push(MapGenerator.generate({ seed }).generationDurationMs);
  writeFileSync(out, JSON.stringify({ node: process.version, ms }));
  console.log(`écrit ${out} : moyenne ${(ms.reduce((a, b) => a + b, 0) / ms.length).toFixed(1)} ms`);
}

// ---------------------------------------------------------------------------------------------
// Tableaux
// ---------------------------------------------------------------------------------------------

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);
const quant = (xs: number[], q: number) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.floor((s.length - 1) * q + 0.5))] : NaN; };
const fr = (x: number, d = 1) => (Number.isFinite(x) ? x.toFixed(d).replace('.', ',') : '—');
const pc = (x: number, d = 1) => `${fr(100 * x, d)} %`;
const share = (xs: boolean[]) => pc(xs.filter(Boolean).length / Math.max(1, xs.length));

/* eslint-disable @typescript-eslint/no-explicit-any */
function tables(avantFile: string, apresFile: string, timeA: string[], timeB: string[], outName = 'mesures.md', title = 'mesures avant / après (plateau 72×40)'): void {
  const A = JSON.parse(readFileSync(avantFile, 'utf8'));
  const B = JSON.parse(readFileSync(apresFile, 'utf8'));
  const L: string[] = [];
  const both = (label: string, f: (d: any) => string) => L.push(`| ${label} | ${f(A)} | ${f(B)} |`);
  const head = (title: string) => L.push('', `### ${title}`, '', '| mesure | avant | après |', '|---|---:|---:|');
  const comp = (d: any) => d.base.map((x: any) => x.composition as Composition);

  L.push(`# A1 — hydrologie : ${title}`);
  L.push('', `> Généré par \`npx vite-node tools/probes/a1-hydrologie.ts tableaux …\` le ${new Date().toISOString().slice(0, 10)}. Avant : ${A.base.length} graines ; après : ${B.base.length}. Un lac = composante 4-connexe d'eau hors rivière d'au moins ${LAKE_MIN_TILES} tuiles.`);

  head('Composition (s0…s199, options par défaut)');
  both('Eau, part de la carte (moyenne ; médiane ; max)', d => { const c = comp(d).map((x: Composition) => x.water); return `${pc(mean(c), 2)} ; ${pc(quant(c, 0.5), 2)} ; ${pc(Math.max(...c), 2)}`; });
  both('Eau calme (hors rivière), part de la carte (moyenne ; médiane ; p5)', d => { const c = comp(d).map((x: Composition) => x.calm); return `${pc(mean(c), 2)} ; ${pc(quant(c, 0.5), 2)} ; ${pc(quant(c, 0.05), 2)}`; });
  both('Eau profonde, part de la carte (moyenne ; médiane)', d => { const c = comp(d).map((x: Composition) => x.deep); return `${pc(mean(c), 2)} ; ${pc(quant(c, 0.5), 2)}`; });
  both('Rivière, part de la carte (moyenne)', d => pc(mean(comp(d).map((x: Composition) => x.river)), 2));
  both('Cartes sans lac', d => `${comp(d).filter((x: Composition) => x.lakes === 0).length} / ${d.base.length}`);
  both('Lacs par carte (moyenne ; max)', d => { const c = comp(d).map((x: Composition) => x.lakes); return `${fr(mean(c), 2)} ; ${Math.max(...c)}`; });
  both('Taille d\'un lac en tuiles (médiane ; p95)', d => { const c = comp(d).flatMap((x: Composition) => x.lakeTiles); return c.length ? `${quant(c, 0.5)} ; ${quant(c, 0.95)}` : '—'; });
  const shp = (d: any) => comp(d).flatMap((x: Composition) => x.shapes ?? []) as LakeShape[];
  const q3 = (xs: number[], d = 2) => xs.length ? `${fr(quant(xs, 0.1), d)} ; ${fr(quant(xs, 0.5), d)} ; ${fr(quant(xs, 0.9), d)}` : '—';
  both('Forme : part de la rive en segments droits ≥ 4 arêtes (p10 ; médiane ; p90)', d => q3(shp(d).map(x => x.straightShare)));
  both('Forme : remplissage de la boîte englobante (p10 ; médiane ; p90)', d => q3(shp(d).map(x => x.bboxFill)));
  both('Forme : plus long segment droit, arêtes (médiane ; p90 ; max)', d => { const c = shp(d).map(x => x.longestRun); return c.length ? `${quant(c, 0.5)} ; ${quant(c, 0.9)} ; ${Math.max(...c)}` : '—'; });
  both('Lacs « rectangulaires » (remplissage ≥ 0,9 et segments droits ≥ 0,6)', d => { const c = shp(d); return `${c.filter(x => x.bboxFill >= 0.9 && x.straightShare >= 0.6).length} / ${c.length}`; });
  both('Cartes dont le plus grand lac a ≥ 60 tuiles', d => `${comp(d).filter((x: Composition) => Math.max(0, ...x.lakeTiles) >= 60).length} / ${d.base.length}`);
  both('Plus grand lac d\'une carte, tuiles (p10 ; médiane ; p90)', d => q3(comp(d).map((x: Composition) => Math.max(0, ...x.lakeTiles)), 0));
  both('Lacs avec un cœur profond (cartes)', d => `${comp(d).filter((x: Composition) => x.deepInLake > 0).length} / ${d.base.length}`);
  both('Lave, part de la carte (moyenne ; max)', d => { const c = comp(d).map((x: Composition) => x.lava); return `${pc(mean(c), 2)} ; ${pc(Math.max(...c), 2)}`; });
  both('Tuiles de falaise, part de la carte (moyenne)', d => pc(mean(comp(d).map((x: Composition) => x.cliff)), 2));
  both('Tuiles d\'eau dans les salles, par carte (moyenne ; max)', d => { const c = comp(d).map((x: Composition) => x.roomWater); return `${fr(mean(c), 2)} ; ${Math.max(...c)}`; });
  both('Tuiles d\'eau dans les couloirs, par carte (moyenne ; max)', d => { const c = comp(d).map((x: Composition) => x.corridorWater); return `${fr(mean(c), 2)} ; ${Math.max(...c)}`; });
  both('Eau profonde sur une tuile réservée (squelette, bords…), total', d => String(comp(d).reduce((a: number, x: Composition) => a + x.skeletonDeep, 0)));
  for (const c of ['CRATER', 'VOLCANO', 'RIFT', 'NONE']) {
    both(`Cataclysme forcé ${c} (s0…s49) : eau ; calme ; profonde ; lave ; cartes sans lac`, d => {
      const xs = d.forced.filter((x: any) => x.cataclysm === c).map((x: any) => x.composition as Composition);
      return `${pc(mean(xs.map((x: Composition) => x.water)), 2)} ; ${pc(mean(xs.map((x: Composition) => x.calm)), 2)} ; ${pc(mean(xs.map((x: Composition) => x.deep)), 2)} ; ${pc(mean(xs.map((x: Composition) => x.lava)), 2)} ; ${xs.filter((x: Composition) => x.lakes === 0).length}`;
    });
  }

  head('Navigation (s0…s199 et s0…s49 × 4 cataclysmes)');
  both('Solutions cassées (objectif, sorties, salles, audit)', d => String([...d.base, ...d.forced].filter((x: any) => x.breaks.length > 0).length));
  both('Cartes où la garde taille un passage (objectif ; sorties ; salles)', d => ['objective', 'exits', 'rooms'].map(k => d.base.filter((x: any) => x.repairs[k] > 0).length).join(' ; '));
  both('Tuiles taillées par carte (moyenne)', d => fr(mean(d.base.map((x: any) => x.repairs.objective + x.repairs.exits + x.repairs.rooms)), 2));

  head(`Liberté de mouvement (s0…s${A.base.filter((x: any) => x.freedom).length - 1} avant, s0…s${B.base.filter((x: any) => x.freedom).length - 1} après)`);
  const fr4 = (d: any) => d.base.filter((x: any) => x.freedom).map((x: any) => x.freedom);
  both('Salles à thème qui tiennent 4 héros', d => share(fr4(d).flatMap((f: any) => f.rooms.filter((r: any) => r.poi !== 'ROOM_AMBUSH_GLADE').map((r: any) => r.fits4))));
  both('… 4 héros avec chacun un pas libre', d => share(fr4(d).flatMap((f: any) => f.rooms.filter((r: any) => r.poi !== 'ROOM_AMBUSH_GLADE').map((r: any) => r.fits4Mobile))));
  both('Cartes où les 4 héros atteignent l\'objectif', d => share(fr4(d).map((f: any) => f.leaving[4] === 4)));
  both('Cartes où UN héros arrêté coupe objectif ou sortie', d => share(fr4(d).map((f: any) => f.cutPositions > 0)));
  both('… dont l\'objectif', d => share(fr4(d).map((f: any) => f.cutObjective > 0)));
  const cuts = (d: any) => d.base.filter((x: any) => x.cuts).map((x: any) => x.cuts as number[]);
  both('… dont une coupure à ≤ 3 tuiles d\'une tuile d\'eau', d => share(cuts(d).map((c: number[]) => c.some(v => v <= 3))));
  both('… dont toutes les coupures à plus de 3 tuiles de l\'eau', d => share(cuts(d).map((c: number[]) => c.length > 0 && c.every(v => v > 3))));
  both('Ancres atteignables (médiane)', d => fr(quant(fr4(d).map((f: any) => f.reachAnchors), 0.5), 0));
  both('Surface atteignable, % de la carte (médiane)', d => fr(quant(fr4(d).map((f: any) => (100 * f.reachTiles) / (f.W * f.H)), 0.5)));
  both('Longueur spawn → objectif en tuiles (médiane)', d => fr(quant(fr4(d).map((f: any) => f.objectivePath.length), 0.5), 0));

  head('Temps de trajet, modèle `[SPEC-MOV-001]` à 3,2 tuiles/s (s0…s199)');
  const nb = (d: any) => d.base.flatMap((x: any) => x.trips.neighbour).filter(Boolean) as Trip[];
  const ob = (d: any) => d.base.map((x: any) => x.trips.objective).filter(Boolean) as Trip[];
  both('Salle → salle voisine : trajets ; médiane ; p90 (s)', d => { const t = nb(d).map(x => x.duration); return `${t.length} ; ${fr(quant(t, 0.5))} ; ${fr(quant(t, 0.9))}`; });
  both('… part des positions en gué (moyenne)', d => pc(mean(nb(d).map(x => x.waterShare)), 2));
  both('Entrée → objectif : trajets ; médiane ; p90 (s)', d => { const t = ob(d).map(x => x.duration); return `${t.length} ; ${fr(quant(t, 0.5))} ; ${fr(quant(t, 0.9))}`; });
  both('… longueur médiane (tuiles) ; part en gué (moyenne)', d => `${fr(quant(ob(d).map(x => x.length), 0.5))} ; ${pc(mean(ob(d).map(x => x.waterShare)), 2)}`);

  head('Habillage (s0…s199 et s0…s49 × 4 cataclysmes)');
  const dr = (d: any, all = true) => (all ? [...d.base, ...d.forced] : d.base).map((x: any) => x.dressing as Dressing);
  both('Poses tentées (s0…s199)', d => String(dr(d, false).reduce((a: number, x: Dressing) => a + x.attempts, 0)));
  both('Poses refusées (s0…s199), total', d => String(dr(d, false).reduce((a: number, x: Dressing) => a + Object.values(x.refusals).reduce((p, q) => p + q, 0), 0)));
  const reasons = [...new Set([...dr(A, false), ...dr(B, false)].flatMap((x: Dressing) => Object.keys(x.refusals)))].sort();
  for (const k of reasons) both(`… refus \`${k}\``, d => String(dr(d, false).reduce((a: number, x: Dressing) => a + (x.refusals[k] ?? 0), 0)));
  const rooms = (d: any) => dr(d, false).flatMap((x: Dressing) => x.rooms);
  both('Thèmes forts habillés (complet + réduit), s0…s199', d => share(rooms(d).filter(r => r.strong).map(r => r.level === 'full' || r.level === 'reduced')));
  both('… complets', d => share(rooms(d).filter(r => r.strong).map(r => r.level === 'full')));
  both('Salles nues (toutes)', d => share(rooms(d).map(r => r.level === 'bare')));
  both('Enceintes complètes bâties (toutes cartes)', d => String(dr(d).reduce((a: number, x: Dressing) => a + x.openings.length, 0)));
  both('… avec au plus 2 ouvertures (C1, seuil 0,60)', d => { const o = dr(d).flatMap((x: Dressing) => x.openings); return share(o.map(v => v <= 2)); });
  both('… fermeture moyenne du pourtour (C1, seuil 0,75)', d => fr(mean(dr(d).flatMap((x: Dressing) => x.closure)), 3));
  both('Portes jugées ; largeur moyenne (C1, seuil 5)', d => { const w = dr(d).flatMap((x: Dressing) => x.gateWidths); return `${w.length} ; ${fr(mean(w), 2)}`; });

  const load = (fs: string[]) => fs.map(f => JSON.parse(readFileSync(f, 'utf8')).ms as number[]);
  const ta = load(timeA), tb = load(timeB);
  if (ta.length === 0 || tb.length === 0) {
    mkdirSync(REPORT, { recursive: true });
    writeFileSync(`${REPORT}/${outName}`, L.join('\n') + '\n');
    console.log(L.join('\n'));
    return;
  }
  head('Génération sous Node (`generationDurationMs`, mêmes passes alternées)');
  both('Passes ; cartes par passe', () => '');
  L.pop();
  L.push(`| Passes ; cartes par passe | ${ta.length} ; ${ta[0]?.length ?? 0} | ${tb.length} ; ${tb[0]?.length ?? 0} |`);
  L.push(`| Moyenne par passe (ms) | ${ta.map(x => fr(mean(x))).join(' / ')} | ${tb.map(x => fr(mean(x))).join(' / ')} |`);
  L.push(`| Moyenne globale ; médiane ; p95 (ms) | ${fr(mean(ta.flat()))} ; ${fr(quant(ta.flat(), 0.5))} ; ${fr(quant(ta.flat(), 0.95))} | ${fr(mean(tb.flat()))} ; ${fr(quant(tb.flat(), 0.5))} ; ${fr(quant(tb.flat(), 0.95))} |`);
  L.push(`| Rapport après / avant (moyennes globales) | | ×${fr(mean(tb.flat()) / mean(ta.flat()), 2)} |`);
  L.push('');
  mkdirSync(REPORT, { recursive: true });
  writeFileSync(`${REPORT}/${outName}`, L.join('\n'));
  console.log(L.join('\n'));
}

/** Vue de dessus schématique, 6 px par tuile : relief ombré, salles, couloirs, eau peu profonde / profonde, rivières, falaises. */
function view(m: GeneratedMap, file: string): void {
  const S = 6, Wp = m.width * S, Hp = m.height * S;
  const data = new Uint8Array(Wp * Hp * 4);
  const corridor = new Set(m.corridors.flatMap(c => c.cells.map(p => p.y * m.width + p.x)));
  const lo = Math.min(...m.tiles.flat().map(t => t.elevation)), hi = Math.max(...m.tiles.flat().map(t => t.elevation));
  for (let y = 0; y < m.height; y++) for (let x = 0; x < m.width; x++) {
    const t = m.tiles[y][x];
    const v = (t.elevation - lo) / Math.max(1e-6, hi - lo);
    // ombrage par la pente vers le nord-ouest (relief lisible)
    const nw = m.tiles[Math.max(0, y - 1)][Math.max(0, x - 1)].elevation;
    const shade = Math.max(-40, Math.min(40, (t.elevation - nw) * 400));
    let c = [95 + 110 * v + shade, 135 + 90 * v + shade, 80 + 70 * v + shade];
    if (t.roomId !== undefined) c = [225 + shade / 2, 215 + shade / 2, 185 + shade / 2];
    else if (corridor.has(y * m.width + x)) c = [190 + shade / 2, 165 + shade / 2, 120 + shade / 2];
    if (t.isCliff) c = [90, 70, 55];
    if (t.fluid === 'LAVA') c = [220, 70, 30];
    else if (t.isWater) {
      const depth = Math.min(1, t.fluidDepth / 0.16);
      c = t.isRiver ? [70, 140, 215] : [150 - 120 * depth, 200 - 120 * depth, 235 - 60 * depth];
    }
    for (let py = 0; py < S; py++) for (let px = 0; px < S; px++) {
      const i = ((y * S + py) * Wp + x * S + px) * 4;
      data[i] = Math.max(0, Math.min(255, c[0])); data[i + 1] = Math.max(0, Math.min(255, c[1])); data[i + 2] = Math.max(0, Math.min(255, c[2])); data[i + 3] = 255;
    }
  }
  writeFileSync(file, encodePng({ width: Wp, height: Hp, data }));
}

if (mode === 'mesure') await measureAll(args[0]);
else if (mode === 'planches') {
  // planches <étiquette du haut> <étiquette du bas> <graines…> : planche-<graine>.png, les deux vues l'une sur l'autre
  const [top, bottom] = args;
  for (const seed of args.slice(2).filter(a => /^s\d+$/.test(a))) {
    const a = decodePng(readFileSync(`${REPORT}/vue-${seed}-${top}.png`)), b = decodePng(readFileSync(`${REPORT}/vue-${seed}-${bottom}.png`));
    const gap = 8, w = Math.max(a.width, b.width), h = a.height + gap + b.height;
    const data = new Uint8Array(w * h * 4).fill(255);
    for (let y = 0; y < a.height; y++) data.set(a.data.subarray(y * a.width * 4, (y + 1) * a.width * 4), y * w * 4);
    for (let y = 0; y < b.height; y++) data.set(b.data.subarray(y * b.width * 4, (y + 1) * b.width * 4), (a.height + gap + y) * w * 4);
    writeFileSync(`${REPORT}/planche-${seed}.png`, encodePng({ width: w, height: h, data }));
  }
} else if (mode === 'vues') {
  // vues <étiquette> <graines…> : vue-<graine>-<étiquette>.png dans le dossier du rapport
  mkdirSync(REPORT, { recursive: true });
  const seedsV = args.slice(1).filter(a => /^s\d+$/.test(a));
  for (const seed of seedsV) {
    const m = MapGenerator.generate({ seed });
    view(m, `${REPORT}/vue-${seed}-${args[0]}.png`);
    const lakes = componentCells(m, isCalm).filter(c => c.length >= LAKE_MIN_TILES).map(lakeShape);
    console.log(seed, args[0], lakes.map(l => `${l.area} t, droits ${l.straightShare.toFixed(2)}, boîte ${l.bboxFill.toFixed(2)}`).join(' | '));
  }
}
else if (mode === 'temps') timeAll(args[0]);
else if (mode === 'tableaux') {
  const sep = args.indexOf('apres:');
  const out = args.indexOf('--sortie');
  const dos = args.indexOf('--dossier');
  const end = Math.min(...[out, dos, args.length].filter(i => i >= 0));
  const titleEnd = dos > out ? dos : args.length;
  tables(args[0], args[1], args.slice(2, sep), args.slice(sep + 1, end), out >= 0 ? args[out + 1] : undefined, out >= 0 ? args.slice(out + 2, titleEnd).join(' ') : undefined);
} else {
  console.error('usage : a1-hydrologie.ts mesure <sortie.json> | temps <sortie.json> [--n 40] | tableaux <avant.json> <après.json> <temps-avant…> apres: <temps-après…>');
  process.exit(2);
}
