/**
 * MAQUETTE mouvement — sonde terrain et trajets sur le plateau `large` (sans navigateur).
 *
 * Usage (racine du dépôt) : npx vite-node tools/move-demo/probe-terrain.ts [--seeds s1,…] [--board large] [--out <dossier>]
 * Graines par défaut : s1…s20 (fixées avant tout résultat). Écrit terrain.md et terrain.json.
 *
 * 1. Sols : part des tuiles praticables (couvertes par l'empreinte d'au moins une ancre atteignable depuis
 *    l'entrée) par type de sol du modèle, et part de la longueur des trajets.
 * 2. Relief : dénivelé de pose (cote monde de l'empreinte 2×2, terrasses) entre ancres voisines atteignables.
 * 3. Chemins : chemin actuel (coût du cœur) contre chemin au coût « temps » du modèle, sans puis avec virage ;
 *    durée simulée de chacun, surcoût de calcul.
 * 4. Temps de trajet par vitesse de base candidate, part perdue en virages, relief, sol (contrefactuels).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { MapGenerator } from '../../src/core/generator/map-generator';
import type { BoardPresetName } from '../../src/core/generator/board';
import { AStarPathfinder } from '../../src/core/navigation/pathfinding';
import { DEFAULT_PARAMS, GROUND_KINDS, GroundKind, MovementParams, Pt, simulatePath, turnLossTable } from '../../src/core/movement/movement-model';
import { CostMode, Pathfinder, nearestAnchor } from './time-astar';
import { DEFAULT_TERRACE_STEPS, TERRACE_HEIGHT_SCALE } from '../../src/core/terrain/surface';

const arg = (n: string) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : undefined; };
const SEEDS = (arg('--seeds') ?? Array.from({ length: 20 }, (_, i) => `s${i + 1}`).join(',')).split(',');
const BOARD = (arg('--board') ?? 'large') as BoardPresetName;
const OUT = resolve(arg('--out') ?? 'tools/probes/reports/explo-mouvement');
mkdirSync(OUT, { recursive: true });

const PALIER = TERRACE_HEIGHT_SCALE / DEFAULT_TERRACE_STEPS; // hauteur d'une marche de terrasse (unités monde = tuiles)
const SPEEDS = [2, 3, 4, 5, 9.1];
const CURRENT_STEP_S = 0.11;
const REC: MovementParams = { ...DEFAULT_PARAMS };
const HERO_H = 2.5;

type RouteKind = 'voisines' | 'objectif' | 'bord';
interface Route { seed: string; kind: RouteKind; a: Pt; b: Pt }
interface RouteResult {
  seed: string; kind: RouteKind; steps: number; currentS: number; length: number;
  /** durée simulée (modèle recommandé, v = 4) du chemin de chaque coût */
  simByCost: Record<CostMode, number>;
  differs: { temps: boolean; tempsVirage: boolean };
  ms: Record<CostMode | 'coeur', number>; expanded: Record<CostMode, number>;
  coreCostMatches: boolean;
  /** par vitesse : durée complète et contrefactuels (chemin « tempsVirage » à v = 4) */
  bySpeed: Record<string, { full: number; noTurn: number; noRelief: number; noGround: number; ideal: number }>;
  kinds: Partial<Record<GroundKind, number>>;
  ups: number; downs: number;
  astarEstimate: number;
  /** formules de virage comparées à v = 4 (même chemin) ; `reverse` : départ dos au chemin */
  turns: { aucun: number; penalite: number; pivot: number; penaliteReverse: number; pivotReverse: number };
}

const tileKinds: Record<string, number> = {}; let tileTotal = 0;
const dh: Record<string, number> = {}; let edgeTotal = 0;
const results: RouteResult[] = [];
const t0 = performance.now();

for (const seed of SEEDS) {
  const map = MapGenerator.generate({ seed, board: BOARD });
  const pf = new Pathfinder(map, REC);
  const W = map.width;
  const reach = pf.reachable(map.heroSpawn);
  // 1. sols praticables
  const covered = new Set<number>();
  for (const k of reach) { const x = k % W, y = Math.floor(k / W); for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) covered.add((y + dy) * W + x + dx); }
  for (const k of covered) { const g = pf.terrain.kinds(k % W, Math.floor(k / W))[0]; tileKinds[g] = (tileKinds[g] ?? 0) + 1; tileTotal++; }
  // 2. relief entre ancres voisines (chaque arête orientée une fois : 4 directions)
  for (const k of reach) {
    const x = k % W, y = Math.floor(k / W);
    for (const [dx, dy] of [[1, 0], [0, 1], [1, 1], [-1, 1]]) {
      if (!pf.canStep(x, y, dx, dy)) continue;
      const d = Math.round(Math.abs(pf.terrain.baseY(x + dx, y + dy) - pf.terrain.baseY(x, y)) / PALIER);
      dh[d] = (dh[d] ?? 0) + 1; edgeTotal++;
    }
  }
  // routes
  const roomAnchor = (id: number) => { const r = map.rooms.find(q => q.id === id)!; return nearestAnchor(reach, W, r.centerX + 0.5, r.centerY + 0.5); };
  const o = map.objective;
  const routes: Route[] = [
    ...map.corridors.map(c => ({ seed, kind: 'voisines' as const, a: roomAnchor(c.fromRoomId), b: roomAnchor(c.toRoomId) })),
    { seed, kind: 'objectif', a: { ...map.heroSpawn }, b: nearestAnchor(reach, W, o.x + o.width / 2, o.y + o.height / 2) }
  ];
  const west = map.exits.find(e => e.direction === 'WEST'), east = map.exits.find(e => e.direction === 'EAST');
  if (west && east && reach.has(west.anchor.y * W + west.anchor.x) && reach.has(east.anchor.y * W + east.anchor.x)) routes.push({ seed, kind: 'bord', a: west.anchor, b: east.anchor });

  const clearance = map.tiles.map(r => r.map(t => t.clearance));
  const elevation = map.tiles.map(r => r.map(t => t.elevation));
  const shallow = map.tiles.map(r => r.map(t => t.isShallowWater));
  for (const r of routes) {
    if (r.a.x === r.b.x && r.a.y === r.b.y) continue;
    const core = AStarPathfinder.findPath(r.a.x, r.a.y, r.b.x, r.b.y, clearance, elevation, shallow, 2);
    const s: Record<CostMode, ReturnType<Pathfinder['find']>> = { actuel: pf.find(r.a, r.b, 'actuel'), temps: pf.find(r.a, r.b, 'temps'), tempsVirage: pf.find(r.a, r.b, 'tempsVirage') };
    if (!s.actuel.path.length) continue;
    const sim = (path: Pt[], p: MovementParams) => simulatePath(path, pf.terrain, p, 1 / 60).duration;
    const same = (p: Pt[], q: Pt[]) => p.length === q.length && p.every((u, i) => u.x === q[i].x && u.y === q[i].y);
    const path = s.tempsVirage.path;
    const bySpeed: RouteResult['bySpeed'] = {};
    for (const v of SPEEDS) {
      const p = { ...REC, baseSpeed: v };
      bySpeed[v] = {
        full: sim(path, p), noTurn: sim(path, { ...p, turnMode: 'aucun' }), noRelief: sim(path, { ...p, relief: false }), noGround: sim(path, { ...p, ground: false }),
        ideal: sim(path, { ...p, turnMode: 'aucun', relief: false, ground: false })
      };
    }
    const kinds: Partial<Record<GroundKind, number>> = {};
    let ups = 0, downs = 0;
    for (let i = 1; i < path.length; i++) {
      const d = Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y);
      for (const g of pf.terrain.kinds(path[i].x, path[i].y)) kinds[g] = (kinds[g] ?? 0) + d / 4;
      const z = pf.terrain.baseY(path[i].x, path[i].y) - pf.terrain.baseY(path[i - 1].x, path[i - 1].y);
      if (z > 1e-6) ups++; else if (z < -1e-6) downs++;
    }
    results.push({
      seed, kind: r.kind, steps: s.actuel.path.length - 1, currentS: (core.path.length - 1) * CURRENT_STEP_S,
      length: path.slice(1).reduce((acc, q, i) => acc + Math.hypot(q.x - path[i].x, q.y - path[i].y), 0),
      simByCost: { actuel: sim(s.actuel.path, REC), temps: sim(s.temps.path, REC), tempsVirage: sim(path, REC) },
      differs: { temps: !same(s.temps.path, s.actuel.path), tempsVirage: !same(path, s.actuel.path) },
      ms: { coeur: core.durationMs, actuel: s.actuel.ms, temps: s.temps.ms, tempsVirage: s.tempsVirage.ms },
      expanded: { actuel: s.actuel.expanded, temps: s.temps.expanded, tempsVirage: s.tempsVirage.expanded },
      coreCostMatches: Math.abs(core.cost - s.actuel.cost) < 1e-6,
      bySpeed, kinds, ups, downs, astarEstimate: s.tempsVirage.cost,
      turns: (() => {
        const back = Math.atan2(path[0].y - path[1].y, path[0].x - path[1].x);
        const tp = (m: 'aucun' | 'penalite' | 'pivot', h?: number) => simulatePath(path, pf.terrain, { ...REC, turnMode: m }, 1 / 60, h).duration;
        return { aucun: tp('aucun'), penalite: tp('penalite'), pivot: tp('pivot'), penaliteReverse: tp('penalite', back), pivotReverse: tp('pivot', back) };
      })()
    });
  }
  console.log(seed, routes.length, 'trajets', ((performance.now() - t0) / 1000).toFixed(1), 's');
  await new Promise(r => setTimeout(r, 0));
}

// ---- agrégats
const q = (a: number[], p: number) => { const s = [...a].sort((x, y) => x - y); if (!s.length) return NaN; const i = p * (s.length - 1); const lo = Math.floor(i); return s[lo] + (s[Math.min(s.length - 1, lo + 1)] - s[lo]) * (i - lo); };
const med = (a: number[]) => q(a, 0.5);
const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
const f1 = (x: number) => (Number.isFinite(x) ? x.toFixed(1) : '–'), f2 = (x: number) => (Number.isFinite(x) ? x.toFixed(2) : '–');
const pc = (x: number, d = 0) => `${(x * 100).toFixed(d)} %`;
const KIND_LABEL: Record<RouteKind, string> = { voisines: 'salle → salle voisine', objectif: 'entrée → objectif', bord: 'bord ouest → bord est' };

const kindRows = GROUND_KINDS.map(g => {
  const routeLen = sum(results.map(r => r.kinds[g] ?? 0)), allLen = sum(results.map(r => sum(Object.values(r.kinds) as number[])));
  return `| ${g} | ${f2(REC.groundFactors[g])} | ${pc((tileKinds[g] ?? 0) / tileTotal, 1)} | ${pc(routeLen / allLen, 1)} |`;
});
const dhKeys = Object.keys(dh).map(Number).sort((a, b) => a - b);
const routesBy = (k: RouteKind) => results.filter(r => r.kind === k);

const speedTable = (['voisines', 'objectif', 'bord'] as RouteKind[]).flatMap(k => {
  const rs = routesBy(k);
  const cur = rs.map(r => r.currentS);
  return [
    `| ${KIND_LABEL[k]} (${rs.length}) | actuel (110 ms/pas, téléporté) | 9,1 en ligne droite | ${f1(med(cur))} | ${f1(q(cur, 0.9))} | – | – | – |`,
    ...SPEEDS.map(v => {
      const full = rs.map(r => r.bySpeed[v].full);
      const lost = (key: 'noTurn' | 'noRelief' | 'noGround') => sum(rs.map(r => r.bySpeed[v].full - r.bySpeed[v][key])) / sum(full);
      return `| | modèle, base ${v} t/s | ${f2(v / HERO_H)} | ${f1(med(full))} | ${f1(q(full, 0.9))} | ${pc(lost('noTurn'), 1)} | ${pc(lost('noRelief'), 1)} | ${pc(lost('noGround'), 1)} |`;
    })
  ];
});

const gain = (r: RouteResult, m: CostMode) => (r.simByCost.actuel - r.simByCost[m]) / r.simByCost.actuel;
const msOf = (m: CostMode | 'coeur') => results.map(r => r.ms[m]);
const lengths = results.map(r => r.length);
const md = [
  `# Sols, relief et trajets — plateau \`${BOARD}\`, graines ${SEEDS[0]}…${SEEDS[SEEDS.length - 1]} (${SEEDS.length})`, '',
  'Généré par `npx vite-node tools/move-demo/probe-terrain.ts`. Modèle : `DEFAULT_PARAMS` de `movement-model.ts` (virage « pivot », 360°/s), sauf la vitesse de base quand elle varie.', '',
  '## Types de sol', '',
  'Part des tuiles praticables : tuiles couvertes par l\'empreinte d\'au moins une ancre 2×2 atteignable depuis l\'entrée. Part des trajets : longueur des trajets mesurés (tous types de trajet), chaque pas réparti sur les 4 tuiles de l\'empreinte d\'arrivée.', '',
  '| type de sol | facteur proposé | part des tuiles praticables | part de la longueur des trajets |', '|---|---|---|---|', ...kindRows, '',
  `## Dénivelé entre ancres voisines atteignables (${edgeTotal} arêtes, en marches de terrasse de ${PALIER.toFixed(3)})`, '',
  '| marches | part des arêtes |', '|---|---|', ...dhKeys.map(k => `| ${k} | ${pc(dh[k] / edgeTotal, 2)} |`), '',
  `Le long des trajets : ${sum(results.map(r => r.ups))} montées et ${sum(results.map(r => r.downs))} descentes pour ${sum(results.map(r => r.steps))} pas.`, '',
  '## Temps de trajet par vitesse de base (chemin au coût « temps + virage », secondes)', '',
  'Contrefactuels : part du temps total perdue = (durée complète − durée sans ce ralentissement) / durée complète, sommée sur les trajets.', '',
  '| trajet | vitesse | hauteurs de héros/s | médiane (s) | 90e centile (s) | perdu en virages | perdu en relief | perdu en sol lent |', '|---|---|---|---|---|---|---|---|', ...speedTable, '',
  `Longueur des trajets (tuiles) : médiane ${f1(med(lengths))}, 90e centile ${f1(q(lengths, 0.9))} ; ${results.length} trajets.`, '',
  '## Formules de virage comparées (v = 4 t/s, même chemin, sol et relief actifs)', '',
  'A = `penalite` (arrêt de 0,06 s par tranche de 45° à chaque sommet, puis relance) ; B = `pivot` (cap plafonné à 360°/s, corde de 1,2 tuile, avance × max(0,2 ; cos écart), pivot sur place au-delà de 90°).', '',
  '| perte par sommet isolé (s), terrain plat | 45° | 90° | 135° | 180° |', '|---|---|---|---|---|',
  ...[4, 9.1].flatMap(v => (['penalite', 'pivot'] as const).map(m => { const t = turnLossTable({ ...REC, baseSpeed: v, turnMode: m }); return `| ${m === 'penalite' ? 'A' : 'B'} à ${v} t/s | ${f2(t[45])} | ${f2(t[90])} | ${f2(t[135])} | ${f2(t[180])} |`; })), '',
  '| sur les trajets | part du temps perdue en virages (somme) | perte médiane par trajet (s) | perte au 90e centile (s) | départ dos au chemin : surcoût médian (s) |', '|---|---|---|---|---|',
  ...(['penalite', 'pivot'] as const).map(m => { const loss = results.map(r => r.turns[m] - r.turns.aucun); const rev = results.map(r => r.turns[m === 'penalite' ? 'penaliteReverse' : 'pivotReverse'] - r.turns[m]); return `| ${m === 'penalite' ? 'A (pénalité)' : 'B (pivot)'} | ${pc(sum(loss) / sum(results.map(r => r.turns[m])), 1)} | ${f2(med(loss))} | ${f2(q(loss, 0.9))} | ${f2(med(rev))} |`; }), '',
  '## Le chemin choisi est-il le plus rapide ? (modèle à 4 t/s)', '',
  '| coût de l\'A* | trajets où le chemin change | gain médian | gain au 90e centile | gain max |', '|---|---|---|---|---|',
  ...(['temps', 'tempsVirage'] as const).map(m => { const g = results.map(r => gain(r, m)); return `| ${m === 'temps' ? 'temps du modèle, sans virage' : 'temps du modèle + virage'} | ${pc(results.filter(r => r.differs[m]).length / results.length)} | ${pc(med(g), 1)} | ${pc(q(g, 0.9), 1)} | ${pc(Math.max(...g), 1)} |`; }), '',
  `Estimation de l'A* (coût « temps + virage ») / durée simulée : médiane ${f2(med(results.map(r => r.astarEstimate / r.simByCost.tempsVirage)))} (l'écart vient de l'accélération et du freinage, absents du coût).`, '',
  `Coût du cœur reproduit à l'identique par la variante locale « actuel » : ${results.filter(r => r.coreCostMatches).length}/${results.length} trajets.`, '',
  '## Surcoût de calcul', '',
  '| chercheur | ms médiane | ms 90e centile | nœuds développés (médiane) |', '|---|---|---|---|',
  `| cœur (\`AStarPathfinder\`, liste ouverte en tableau) | ${f2(med(msOf('coeur')))} | ${f2(q(msOf('coeur'), 0.9))} | – |`,
  ...(['actuel', 'temps', 'tempsVirage'] as const).map(m => `| local, tas binaire, coût ${m} | ${f2(med(msOf(m)))} | ${f2(q(msOf(m), 0.9))} | ${f1(med(results.map(r => r.expanded[m])))} |`), '',
  `Durée totale de la sonde : ${((performance.now() - t0) / 1000).toFixed(1)} s.`, ''
].join('\n');
writeFileSync(join(OUT, 'terrain.md'), md);
writeFileSync(join(OUT, 'terrain.json'), JSON.stringify({ board: BOARD, seeds: SEEDS, params: REC, tileKinds, tileTotal, dh, edgeTotal, results }, null, 1) + '\n');
console.log(md);
