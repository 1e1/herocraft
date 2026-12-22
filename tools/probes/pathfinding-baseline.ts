/**
 * Sonde de mesure (pas un test) : robustesse du pathfinding 2x2 face à un futur habillage architectural.
 * Exécution : npx vite-node tools/probes/pathfinding-baseline.ts
 * Imprime un rapport Markdown sur stdout. Aléa : PRNG seedé uniquement.
 */
import { MapGenerator } from '../../src/core/generator/map-generator';
import { ReachabilityGuard, Point } from '../../src/core/navigation/reachability';
import { AStarPathfinder } from '../../src/core/navigation/pathfinding';
import { NavigationAnalyzer } from '../../src/core/navigation/clearance';
import { PRNG } from '../../src/core/math/prng';
import { CataclysmType, GeneratedMap, MAP_CONFIG } from '../../src/core/types';

const W = MAP_CONFIG.WIDTH;
const H = MAP_CONFIG.HEIGHT;
const HERO = 2;
const P1_SEEDS = 200;
const P1_CATA_SEEDS = 100;
const P23_SEEDS = 200;

// ---------- utilitaires ----------
const mean = (a: number[]) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : NaN);
const pct = (a: number[], p: number) => {
  if (!a.length) return NaN;
  const s = [...a].sort((x, y) => x - y);
  return s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)];
};
const max = (a: number[]) => (a.length ? Math.max(...a) : NaN);
const f = (v: number, d = 1) => (Number.isFinite(v) ? v.toFixed(d) : '—');
const pc = (n: number, d: number) => (d ? `${((100 * n) / d).toFixed(1)} %` : '—');
const out: string[] = [];
const print = (s = '') => out.push(s);
const table = (head: string[], rows: (string | number)[][]) => {
  print(`| ${head.join(' | ')} |`);
  print(`|${head.map(() => '---').join('|')}|`);
  for (const r of rows) print(`| ${r.join(' | ')} |`);
  print();
};
const key = (x: number, y: number) => y * W + x;

interface Ctx {
  map: GeneratedMap;
  walk: boolean[][];
  clear: number[][];
  elev: number[][];
  shallow: boolean[][];
  spawn: Point;
  objGoals: Point[];
  exitGoals: Point[][];
}

function exitGoals(e: { x: number; y: number }): Point[] {
  const g: Point[] = [];
  for (let y = e.y - 2; y <= e.y + 2; y++)
    for (let x = e.x - 2; x <= e.x + 2; x++)
      if (x >= 0 && y >= 0 && x <= W - HERO && y <= H - HERO) g.push({ x, y });
  return g;
}

function makeCtx(map: GeneratedMap): Ctx {
  return {
    map,
    walk: map.tiles.map(r => r.map(t => t.walkable)),
    clear: map.tiles.map(r => r.map(t => t.clearance)),
    elev: map.tiles.map(r => r.map(t => t.elevation)),
    shallow: map.tiles.map(r => r.map(t => t.isShallowWater)),
    spawn: map.heroSpawn,
    objGoals: ReachabilityGuard.objectiveApproaches(map.objective, 2, map.width, map.height),
    exitGoals: map.exits.map(exitGoals)
  };
}

/** BFS orthogonal sur les ancres 2x2 (même sémantique que isReachable). -1 = non atteint. */
function bfs(clear: number[][], s: Point): Int32Array {
  const d = new Int32Array(W * H).fill(-1);
  if ((clear[s.y]?.[s.x] ?? 0) < HERO) return d;
  const q = [key(s.x, s.y)];
  d[q[0]] = 0;
  for (let i = 0; i < q.length; i++) {
    const k = q[i];
    const x = k % W, y = (k - x) / W;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx > W - HERO || ny > H - HERO) continue;
      const nk = key(nx, ny);
      if (d[nk] !== -1 || clear[ny][nx] < HERO) continue;
      d[nk] = d[k] + 1;
      q.push(nk);
    }
  }
  return d;
}

/** A* vers l'ancre-but la plus proche (distance BFS orthogonale) — approximation du « meilleur but ». */
function astar(ctx: Ctx, clear: number[][], goals: Point[]) {
  const d = bfs(clear, ctx.spawn);
  let best: Point | null = null, bd = Infinity;
  for (const g of goals) {
    const v = d[key(g.x, g.y)];
    if (v >= 0 && v < bd) { bd = v; best = g; }
  }
  if (!best) return null;
  const r = AStarPathfinder.findPath(ctx.spawn.x, ctx.spawn.y, best.x, best.y, clear, ctx.elev, ctx.shallow, HERO);
  return r.found ? r : null;
}

const reach = (clear: number[][], ctx: Ctx, goals: Point[]) => ReachabilityGuard.isReachable(clear, ctx.spawn, goals, HERO);
const recompute = (walk: boolean[][]) => NavigationAnalyzer.computeClearanceField(walk);

// ---------- génération ----------
const tGen0 = performance.now();
const batches: { label: string; cata?: CataclysmType; n: number }[] = [
  { label: 'défaut', n: P1_SEEDS },
  { label: 'CRATER', cata: 'CRATER', n: P1_CATA_SEEDS },
  { label: 'VOLCANO', cata: 'VOLCANO', n: P1_CATA_SEEDS },
  { label: 'RIFT', cata: 'RIFT', n: P1_CATA_SEEDS },
  { label: 'NONE', cata: 'NONE', n: P1_CATA_SEEDS }
];
const generated = batches.map(b => ({
  ...b,
  maps: Array.from({ length: b.n }, (_, i) =>
    MapGenerator.generate(b.cata ? { seed: `s${i}`, cataclysm: b.cata } : { seed: `s${i}` }))
}));
const genMs = performance.now() - tGen0;
const nMaps = generated.reduce((s, b) => s + b.maps.length, 0);

print('# Sonde pathfinding — baseline avant habillage architectural');
print();
print(`Héros ${HERO}x${HERO}, carte ${W}x${H}. ${nMaps} cartes générées en ${f(genMs / 1000, 1)} s (${f(genMs / nMaps, 1)} ms/carte).`);
print();

// ---------- P1 ----------
print('## P1 — Accessibilité actuelle (héros 2x2)');
print();
print('But « sortie » = toute ancre 2x2 de clearance ≥ 2 à distance de Tchebychev ≤ 2 de la tuile de sortie. But « salle » = une ancre de clearance ≥ 2 dont la tuile haut-gauche a ce `roomId`.');
print();
const p1Rows: (string | number)[][] = [];
const p1Fail: string[] = [];
const exitStats: (string | number)[][] = [];
for (const b of generated) {
  let okObj = 0, okExits = 0, okRooms = 0, exitTotal = 0, exitReach = 0, roomTotal = 0, roomReach = 0;
  const exitCount = [0, 0, 0, 0, 0];
  const dirs: Record<string, number> = { NORTH: 0, EAST: 0, SOUTH: 0, WEST: 0 };
  const fObj: string[] = [], fExit: string[] = [], fRoom: string[] = [];
  for (const m of b.maps) {
    const c = makeCtx(m);
    if (reach(c.clear, c, c.objGoals)) okObj++; else fObj.push(m.seed);
    exitCount[Math.min(4, m.exits.length)]++;
    let allE = true;
    m.exits.forEach((e, i) => {
      dirs[e.direction]++;
      exitTotal++;
      if (reach(c.clear, c, c.exitGoals[i])) exitReach++;
      else { allE = false; fExit.push(`${m.seed}:${e.direction}`); }
    });
    if (allE) okExits++;
    let allR = true;
    for (const r of m.rooms) {
      roomTotal++;
      const goals: Point[] = [];
      for (let y = 0; y <= H - HERO; y++) for (let x = 0; x <= W - HERO; x++)
        if (m.tiles[y][x].roomId === r.id && c.clear[y][x] >= HERO) goals.push({ x, y });
      if (goals.length && reach(c.clear, c, goals)) roomReach++;
      else { allR = false; fRoom.push(`${m.seed}:#${r.id}(${r.type}${goals.length ? '' : ',sans ancre'})`); }
    }
    if (allR) okRooms++;
  }
  const n = b.maps.length;
  p1Rows.push([b.label, n, pc(okObj, n), pc(okExits, n), `${exitReach}/${exitTotal} (${pc(exitReach, exitTotal)})`, pc(okRooms, n), `${roomReach}/${roomTotal} (${pc(roomReach, roomTotal)})`]);
  exitStats.push([b.label, exitCount[0], exitCount[1], exitCount[2], exitCount[3] + exitCount[4], dirs.NORTH, dirs.EAST, dirs.SOUTH, dirs.WEST]);
  const lst = (a: string[]) => (a.length ? `${a.length} — ${a.slice(0, 80).join(', ')}${a.length > 80 ? ', …' : ''}` : 'aucun');
  p1Fail.push(`- **${b.label}** — objectif KO : ${lst(fObj)}`);
  p1Fail.push(`  - sorties KO : ${lst(fExit)}`);
  p1Fail.push(`  - salles KO : ${lst(fRoom)}`);
}
table(['lot', 'cartes', '(a) spawn→objectif', '(b) toutes sorties', 'sorties atteintes', '(c) toutes salles', 'salles atteintes'], p1Rows);
print('Nombre de sorties par carte et bords :');
print();
table(['lot', '0 sortie', '1 sortie', '2 sorties', '≥3', 'NORTH', 'EAST', 'SOUTH', 'WEST'], exitStats);
print('Échecs (graine:détail) :');
print();
for (const l of p1Fail) print(l);
print();

// ---------- P2 ----------
const maps = generated[0].maps.slice(0, P23_SEEDS);
interface Base {
  ctx: Ctx;
  reachExits: number[];
  objPath: Point[];
  objCost: number;
  skeleton: Set<number>;
  skeletonMs: number;
  r0: Int32Array;
}
const bases: Base[] = [];
const p2 = { lenObj: [] as number[], costObj: [] as number[], widthObj: [] as number[], lenExit: [] as number[], widthExit: [] as number[],
  crit: [] as number[], critObj: [] as number[], critExit: [] as number[], inRoom: 0, inCorr: 0, choke: 0, nearEdge: 0, chokeTotal: 0, critTotal: 0, mapsWithCrit: 0, widthHist: new Map<number, number>() };
const tP2 = performance.now();

const minWidth = (clear: number[][], path: Point[]) => {
  let mn = Infinity;
  for (const p of path) {
    let mx = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) mx = Math.max(mx, clear[p.y + dy]?.[p.x + dx] ?? 0);
    mn = Math.min(mn, mx);
  }
  return mn;
};

for (const m of maps) {
  const ctx = makeCtx(m);
  const t0 = performance.now();
  const reachExits = m.exits.map((_, i) => i).filter(i => reach(ctx.clear, ctx, ctx.exitGoals[i]));
  const objR = astar(ctx, ctx.clear, ctx.objGoals)!;
  const paths: Point[][] = [objR.path];
  for (const i of reachExits) {
    const r = astar(ctx, ctx.clear, ctx.exitGoals[i]);
    if (r) { paths.push(r.path); p2.lenExit.push(r.path.length); p2.widthExit.push(minWidth(ctx.clear, r.path)); }
  }
  const foot = new Set<number>();
  for (const p of paths) for (const t of ReachabilityGuard.footprintTiles(p)) foot.add(key(t.x, t.y));
  const skeleton = new Set<number>();
  for (const k of foot) {
    const x = k % W, y = (k - x) / W;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const nx = x + dx, ny = y + dy;
      if (nx >= 0 && ny >= 0 && nx < W && ny < H) skeleton.add(key(nx, ny));
    }
  }
  const skeletonMs = performance.now() - t0;
  bases.push({ ctx, reachExits, objPath: objR.path, objCost: objR.cost, skeleton, skeletonMs, r0: bfs(ctx.clear, ctx.spawn) });

  p2.lenObj.push(objR.path.length);
  p2.costObj.push(objR.cost);
  const w = minWidth(ctx.clear, objR.path);
  p2.widthObj.push(w);
  p2.widthHist.set(w, (p2.widthHist.get(w) ?? 0) + 1);

  // tuiles critiques (force brute), hors empreinte 2x2 du spawn (triviale)
  let nCrit = 0, nCritObj = 0, nCritExit = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (m.tiles[y][x].isChokePoint) p2.chokeTotal++;
  for (const k of foot) {
    const x = k % W, y = (k - x) / W;
    if (!ctx.walk[y][x]) continue;
    if (x - ctx.spawn.x >= 0 && x - ctx.spawn.x < HERO && y - ctx.spawn.y >= 0 && y - ctx.spawn.y < HERO) continue;
    ctx.walk[y][x] = false;
    const cl = recompute(ctx.walk);
    ctx.walk[y][x] = true;
    const cObj = !reach(cl, ctx, ctx.objGoals);
    const cExit = reachExits.some(i => !reach(cl, ctx, ctx.exitGoals[i]));
    if (cObj) nCritObj++;
    if (cExit) nCritExit++;
    if (cObj || cExit) {
      nCrit++;
      const t = m.tiles[y][x];
      if (t.roomId !== undefined) p2.inRoom++; else p2.inCorr++;
      if (t.isChokePoint) p2.choke++;
      if (x < 3 || y < 3 || x >= W - 3 || y >= H - 3) p2.nearEdge++;
    }
  }
  p2.crit.push(nCrit); p2.critObj.push(nCritObj); p2.critExit.push(nCritExit);
  p2.critTotal += nCrit;
  if (nCrit) p2.mapsWithCrit++;
}
const p2Ms = performance.now() - tP2;

print(`## P2 — Criticité de la solution (${maps.length} graines par défaut)`);
print();
print('Longueur = nombre d\'ancres du chemin A* (coût A* entre parenthèses pour l\'objectif). Largeur = min sur le chemin du max de clearance dans un rayon 1 (Tchebychev) autour de l\'ancre ; la clearance est le côté du plus grand carré libre, donc « 2 » = goulet tout juste au gabarit du héros.');
print();
table(['mesure', 'moyenne', 'p95', 'max', 'min'], [
  ['longueur spawn→objectif (ancres)', f(mean(p2.lenObj)), pct(p2.lenObj, 95), max(p2.lenObj), Math.min(...p2.lenObj)],
  ['coût A* spawn→objectif', f(mean(p2.costObj)), f(pct(p2.costObj, 95)), f(max(p2.costObj)), f(Math.min(...p2.costObj))],
  ['largeur min spawn→objectif', f(mean(p2.widthObj), 2), pct(p2.widthObj, 95), max(p2.widthObj), Math.min(...p2.widthObj)],
  [`longueur spawn→sortie (${p2.lenExit.length} chemins)`, f(mean(p2.lenExit)), pct(p2.lenExit, 95), max(p2.lenExit), Math.min(...p2.lenExit)],
  ['largeur min spawn→sortie', f(mean(p2.widthExit), 2), pct(p2.widthExit, 95), max(p2.widthExit), Math.min(...p2.widthExit)],
  ['tuiles critiques / carte (objectif ∪ sorties)', f(mean(p2.crit)), pct(p2.crit, 95), max(p2.crit), Math.min(...p2.crit)],
  ['… dont critiques pour l\'objectif', f(mean(p2.critObj)), pct(p2.critObj, 95), max(p2.critObj), Math.min(...p2.critObj)],
  ['… dont critiques pour ≥1 sortie', f(mean(p2.critExit)), pct(p2.critExit, 95), max(p2.critExit), Math.min(...p2.critExit)]
]);
print('Histogramme largeur min spawn→objectif : ' + [...p2.widthHist.entries()].sort((a, b) => a[0] - b[0]).map(([w, n]) => `${w} → ${n} cartes`).join(' ; '));
print();
const critHist = [0, 1, 5, 10, 20, 50, Infinity];
print('Distribution des tuiles critiques par carte : ' + critHist.slice(0, -1).map((lo, i) => {
  const hi = critHist[i + 1];
  const n = p2.crit.filter(v => v >= lo && v < hi).length;
  return `[${lo}${hi === Infinity ? '+' : `–${hi - 1}`}] ${n}`;
}).join(' ; '));
print();
table(['localisation des tuiles critiques', 'nombre', 'part'], [
  ['total', p2.critTotal, '100 %'],
  ['dans une salle (roomId défini)', p2.inRoom, pc(p2.inRoom, p2.critTotal)],
  ['hors salle (couloir / sauvage)', p2.inCorr, pc(p2.inCorr, p2.critTotal)],
  ['marquées isChokePoint', p2.choke, pc(p2.choke, p2.critTotal)],
  ['à ≤ 2 tuiles du bord de carte', p2.nearEdge, pc(p2.nearEdge, p2.critTotal)]
]);
print(`Cartes avec ≥ 1 tuile critique : ${pc(p2.mapsWithCrit, maps.length)}. Tuiles isChokePoint sur l'ensemble des cartes : ${p2.chokeTotal}. Empreinte 2x2 du spawn exclue (trivialement critique). Temps P2 : ${f(p2Ms / 1000, 1)} s.`);
print();

// ---------- P3 / P4 ----------
type Strategy = 'naïf' | 'squelette réservé' | 'transactionnel';
const STRATS: Strategy[] = ['naïf', 'squelette réservé', 'transactionnel'];
interface Agg { n: number; objBroken: number; exitBroken: number; placed: number; refused: number; ratios: number[]; pockets: number[]; ms: number[]; short: number }
const newAgg = (): Agg => ({ n: 0, objBroken: 0, exitBroken: 0, placed: 0, refused: 0, ratios: [], pockets: [], ms: [], short: 0 });
const aggs = new Map<string, Agg>();
const agg = (k: string) => { if (!aggs.has(k)) aggs.set(k, newAgg()); return aggs.get(k)!; };

function forbiddenBase(b: Base): Set<number> {
  const s = new Set<number>();
  const { spawn } = b.ctx; const o = b.ctx.map.objective;
  for (let dy = 0; dy < HERO; dy++) for (let dx = 0; dx < HERO; dx++) s.add(key(spawn.x + dx, spawn.y + dy));
  for (let dy = 0; dy < o.height; dy++) for (let dx = 0; dx < o.width; dx++) s.add(key(o.x + dx, o.y + dy));
  return s;
}
const isCandidate = (b: Base, forb: Set<number>, x: number, y: number) => {
  if (x < 0 || y < 0 || x >= W || y >= H) return false;
  const t = b.ctx.map.tiles[y][x];
  return t.walkable && t.fluid === 'NONE' && !t.isShallowWater && t.prop === null && !forb.has(key(x, y));
};

/** Pose une liste ordonnée d'objets (listes de tuiles) selon la stratégie, jusqu'à `load` objets. */
function runScenario(b: Base, objects: number[][], load: number, strat: Strategy, label: string) {
  const t0 = performance.now();
  const { ctx } = b;
  const walk = ctx.walk.map(r => [...r]);
  const occupied = new Set<number>();
  let placed = 0, refused = 0;
  for (const obj of objects) {
    if (placed >= load) break;
    if (obj.some(k => occupied.has(k))) continue; // chevauchement : ni posé ni compté
    if (strat === 'squelette réservé' && obj.some(k => b.skeleton.has(k))) { refused++; continue; }
    for (const k of obj) walk[(k / W) | 0][k % W] = false;
    if (strat === 'transactionnel') {
      const cl = recompute(walk);
      const ok = reach(cl, ctx, ctx.objGoals) && b.reachExits.every(i => reach(cl, ctx, ctx.exitGoals[i]));
      if (!ok) {
        for (const k of obj) walk[(k / W) | 0][k % W] = ctx.walk[(k / W) | 0][k % W];
        refused++;
        continue;
      }
    }
    for (const k of obj) occupied.add(k);
    placed++;
  }
  const cl = recompute(walk);
  const objOk = reach(cl, ctx, ctx.objGoals);
  const exitOk = b.reachExits.every(i => reach(cl, ctx, ctx.exitGoals[i]));
  let ratio = NaN;
  if (objOk) {
    const r = astar(ctx, cl, ctx.objGoals);
    if (r) ratio = r.cost / b.objCost;
  }
  // poches : ancres jadis reliées au spawn, toujours au gabarit, désormais isolées → composantes
  const r1 = bfs(cl, ctx.spawn);
  const lost = new Uint8Array(W * H);
  for (let y = 0; y <= H - HERO; y++) for (let x = 0; x <= W - HERO; x++) {
    const k = key(x, y);
    if (b.r0[k] >= 0 && r1[k] < 0 && cl[y][x] >= HERO) lost[k] = 1;
  }
  let pockets = 0;
  for (let k0 = 0; k0 < W * H; k0++) {
    if (!lost[k0]) continue;
    pockets++;
    const st = [k0]; lost[k0] = 0;
    while (st.length) {
      const k = st.pop()!; const x = k % W, y = (k - x) / W;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx > W - HERO || ny > H - HERO) continue;
        const nk = key(nx, ny);
        if (lost[nk]) { lost[nk] = 0; st.push(nk); }
      }
    }
  }
  let ms = performance.now() - t0;
  if (strat === 'squelette réservé') ms += b.skeletonMs;
  const a = agg(`${label}|${strat}`);
  a.n++; if (!objOk) a.objBroken++; if (!exitOk) a.exitBroken++;
  a.placed += placed; a.refused += refused;
  if (!Number.isNaN(ratio)) a.ratios.push(ratio);
  a.pockets.push(pockets); a.ms.push(ms);
  if (placed < load) a.short++;
  return objOk;
}

/** Rectangle englobant de la salle de l'objectif et périmètre ordonné (sens horaire). */
function objectiveRoomRect(b: Base) {
  const m = b.ctx.map; const o = m.objective;
  const rid = m.tiles[o.y + 1][o.x + 1].roomId ?? m.rooms.find(r => r.type === 'CAMP_SITE')?.id;
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (m.tiles[y][x].roomId === rid) {
    x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
  }
  // Le périmètre est posé juste à l'intérieur du rectangle englobant (tuiles de bord de la salle).
  const per: Point[] = [];
  for (let x = x0; x <= x1; x++) per.push({ x, y: y0 });
  for (let y = y0 + 1; y <= y1; y++) per.push({ x: x1, y });
  for (let x = x1 - 1; x >= x0; x--) per.push({ x, y: y1 });
  for (let y = y1 - 1; y > y0; y--) per.push({ x: x0, y });
  const corners = new Set([key(x0, y0), key(x1, y0), key(x1, y1), key(x0, y1)]);
  const spawnInside = m.heroSpawn.x >= x0 && m.heroSpawn.x <= x1 && m.heroSpawn.y >= y0 && m.heroSpawn.y <= y1;
  return { per, corners, spawnInside, rect: [x0, y0, x1, y1] };
}

const LOADS_1 = [10, 20, 40];
const LOADS_3 = [3, 6];
const DOORS = [1, 2, 3];
const p4 = DOORS.map(() => ({ randPass: 0, randN: 0, anyPass: 0, anyStraight: 0, anyCorner: 0, maps: 0, fracStraight: [] as number[], fracCorner: [] as number[], posStraight: 0, posCorner: 0 }));
let spawnInsideRect = 0, perimLens: number[] = [];
const tP3 = performance.now();

for (const b of bases) {
  const m = b.ctx.map;
  const forb = forbiddenBase(b);
  const cand: number[] = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (isCandidate(b, forb, x, y)) cand.push(key(x, y));

  // (i) obstacles 1x1
  for (const N of LOADS_1) {
    const order = new PRNG(`probe:${m.seed}:1x1:${N}`).shuffle([...cand]).map(k => [k]);
    for (const s of STRATS) runScenario(b, order, N, s, `1x1 × ${N}`);
  }
  // (ii) bâtiments 3x3
  const anchors: number[][] = [];
  for (let y = 0; y <= H - 3; y++) for (let x = 0; x <= W - 3; x++) {
    const tiles: number[] = [];
    let ok = true;
    for (let dy = 0; dy < 3 && ok; dy++) for (let dx = 0; dx < 3; dx++) {
      if (!isCandidate(b, forb, x + dx, y + dy)) { ok = false; break; }
      tiles.push(key(x + dx, y + dy));
    }
    if (ok) anchors.push(tiles);
  }
  for (const K of LOADS_3) {
    const order = new PRNG(`probe:${m.seed}:3x3:${K}`).shuffle([...anchors]);
    for (const s of STRATS) runScenario(b, order, K, s, `3x3 × ${K}`);
  }
  // (iii) mur d'enceinte autour de la salle de l'objectif
  const { per, corners, spawnInside } = objectiveRoomRect(b);
  if (spawnInside) spawnInsideRect++;
  perimLens.push(per.length);
  const L = per.length;
  DOORS.forEach((w, wi) => {
    const prng = new PRNG(`probe:${m.seed}:door:${w}`);
    const start = prng.rangeInt(0, L - 1);
    const door = new Set(Array.from({ length: w }, (_, i) => key(per[(start + i) % L].x, per[(start + i) % L].y)));
    const wallTiles = per.map(p => key(p.x, p.y)).filter(k => !door.has(k) && !forb.has(k) && b.ctx.walk[(k / W) | 0][k % W]);
    const order = prng.shuffle(wallTiles).map(k => [k]);
    for (const s of STRATS) {
      const ok = runScenario(b, order, order.length, s, `mur, porte ${w}`);
      if (s === 'naïf') { p4[wi].randN++; if (ok) p4[wi].randPass++; }
    }
    // P4 exhaustif : toutes les positions de porte dont les tuiles sont marchables
    const allWall = per.map(p => key(p.x, p.y)).filter(k => !forb.has(k));
    let sPass = 0, sTot = 0, cPass = 0, cTot = 0;
    for (let st = 0; st < L; st++) {
      const dk = Array.from({ length: w }, (_, i) => key(per[(st + i) % L].x, per[(st + i) % L].y));
      if (!dk.every(k => b.ctx.walk[(k / W) | 0][k % W])) continue;
      const dset = new Set(dk);
      const walk = b.ctx.walk.map(r => [...r]);
      for (const k of allWall) if (!dset.has(k)) walk[(k / W) | 0][k % W] = false;
      const pass = reach(recompute(walk), b.ctx, b.ctx.objGoals);
      if (dk.some(k => corners.has(k))) { cTot++; if (pass) cPass++; } else { sTot++; if (pass) sPass++; }
    }
    const P = p4[wi];
    P.maps++;
    P.posStraight += sTot; P.posCorner += cTot;
    if (sTot) P.fracStraight.push(sPass / sTot);
    if (cTot) P.fracCorner.push(cPass / cTot);
    if (sPass + cPass > 0) P.anyPass++;
    if (sPass > 0) P.anyStraight++;
    if (cPass > 0) P.anyCorner++;
  });
}
const p3Ms = performance.now() - tP3;

print(`## P3 — Habillage naïf vs squelette réservé vs transactionnel (${bases.length} graines par défaut)`);
print();
print('Tuiles éligibles : marchables, `fluid = NONE`, pas de gué, sans prop, hors empreinte 2x2 du spawn et 3x3 de l\'objectif. Même ordre de tirage seedé pour les trois stratégies ; on avance dans la liste jusqu\'à avoir posé la charge (les stratégies filtrantes consomment donc plus de tirages). « refusés » = objets écartés (réservation) ou annulés (transaction) / objets tentés. Mur : toutes les tuiles marchables du périmètre du rectangle englobant de la salle de l\'objectif, sauf la porte (position seedée, peut chevaucher un coin). Ratio de chemin = coût A* après / avant, calculé seulement si l\'objectif reste atteignable. Temps = pose + validations + bilan (A*, poches), + calcul du squelette pour la stratégie réservée.');
print();
const p3Rows: (string | number)[][] = [];
for (const [k, a] of aggs) {
  const [load, strat] = k.split('|');
  p3Rows.push([load, strat, pc(a.objBroken, a.n), pc(a.exitBroken, a.n), pc(a.refused, a.placed + a.refused), f(a.placed / a.n, 1), a.short ? `${a.short}` : '0',
    f(mean(a.ratios), 3), f(pct(a.ratios, 95), 3), f(max(a.ratios), 2), f(mean(a.pockets), 2), f(mean(a.ms), 2), f(pct(a.ms, 95), 2)]);
}
table(['charge', 'stratégie', 'objectif cassé', '≥1 sortie cassée', 'refusés', 'objets posés / carte', 'cartes sous-chargées', 'ratio chemin moy.', 'ratio p95', 'ratio max', 'poches moy.', 'ms/carte moy.', 'ms p95'], p3Rows);
print(`Rectangle de la salle-objectif : périmètre moyen ${f(mean(perimLens))} tuiles (p95 ${pct(perimLens, 95)}) ; spawn situé dans ce rectangle sur ${spawnInsideRect} cartes. Temps total P3+P4 : ${f(p3Ms / 1000, 1)} s.`);
print();

print(`## P4 — Mur d'enceinte + porte : le héros 2x2 passe-t-il ? (${bases.length} graines)`);
print();
print('« porte tirée » = la porte seedée de P3 (stratégie naïve ; tuiles de porte pas forcément marchables). « exhaustif » = toutes les positions de porte le long du périmètre dont toutes les tuiles sont marchables ; « droite » = porte sur un seul côté, « coin » = la porte inclut une tuile de coin (donc tourne en L pour w ≥ 2).');
print();
table(['largeur porte', 'porte tirée : passe', '≥1 position passe', '≥1 position droite passe', '≥1 position coin passe', 'part positions droites passantes (moy./carte)', 'part positions coin passantes (moy./carte)', 'positions droites / coin testées'],
  DOORS.map((w, i) => {
    const P = p4[i];
    return [w, pc(P.randPass, P.randN), pc(P.anyPass, P.maps), pc(P.anyStraight, P.maps), pc(P.anyCorner, P.maps), f(100 * mean(P.fracStraight), 1) + ' %', f(100 * mean(P.fracCorner), 1) + ' %', `${P.posStraight} / ${P.posCorner}`];
  }));

process.stdout.write(out.join('\n') + '\n');
process.exit(0);
