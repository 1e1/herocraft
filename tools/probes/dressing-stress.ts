/**
 * Sonde de mesure (pas un test) : moteur de pose transactionnel H3 ([SPEC-DRS-002]) sous l'habilleur aléatoire.
 * Exécution : npx vite-node tools/probes/dressing-stress.ts
 * Imprime un rapport Markdown sur stdout (rapport rangé dans tools/probes/reports/h3/dressing-stress.md).
 * Aléa : PRNG seedé uniquement. Section « kit réel » (H5) : catalogue KIT_PIECES, tirages de kit-engine.test.ts.
 */
import { MapGenerator } from '../../src/core/generator/map-generator';
import { DressingGuard, DressingSession, REFUSAL_REASONS, RefusalReason, blockedCells, footprintCells } from '../../src/core/dressing';
import { NavigationAnalyzer } from '../../src/core/navigation/clearance';
import { NavSkeletonBuilder } from '../../src/core/navigation/nav-skeleton';
import { ReachabilityGuard } from '../../src/core/navigation/reachability';
import { KIT_PIECES } from '../../src/core/dressing/kit';
import { DRESSER_ATTEMPTS, KIT_DRESSER_ATTEMPTS, TEST_CATALOGUE, dresserDraws, kitDraws } from '../../src/core/__tests__/dressing-fixtures';
import { GeneratedMap, MAP_CONFIG } from '../../src/core/types';

const SEEDS = 200;
const W = MAP_CONFIG.WIDTH;
const H = MAP_CONFIG.HEIGHT;
const DEFS = new Map(TEST_CATALOGUE.map(d => [d.id, d]));

const mean = (a: number[]) => a.reduce((s, v) => s + v, 0) / a.length;
const pct = (a: number[], p: number) => [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.ceil((p / 100) * a.length) - 1)];
const f = (v: number, d = 2) => v.toFixed(d);
const out: string[] = [];
const print = (s = '') => out.push(s);

/** Coûts BFS spawn → objectif et spawn → sorties, et ensemble des ancres atteintes. */
function nav(m: GeneratedMap) {
  const dist = NavSkeletonBuilder.distances(m.tiles.map(r => r.map(t => t.clearance)), m.heroSpawn);
  const reach = ReachabilityGuard.objectiveApproaches(m.objective, 2, m.width, m.height).map(g => dist[g.y * W + g.x]).filter(d => d >= 0);
  return { dist, objective: reach.length ? Math.min(...reach) : -1, exits: m.exits.map(e => dist[e.anchor.y * W + e.anchor.x]) };
}

// Préchauffage (JIT) hors mesure.
for (let i = 0; i < 5; i++) {
  const m = MapGenerator.generate({ seed: `warm${i}` });
  const s = new DressingSession(m, TEST_CATALOGUE);
  for (const d of dresserDraws(`warm${i}`)) s.tryPlace(d);
}

const perMap: number[] = [];
const perPose: number[] = [];
const accepted: number[] = [];
const reasons = new Map<RefusalReason, number>(REFUSAL_REASONS.map(r => [r, 0]));
const unfiltered = { any: 0, cut: 0, detour: 0, pocket: 0, audit: 0 };

for (let i = 0; i < SEEDS; i++) {
  const seed = `s${i}`;
  const bare = MapGenerator.generate({ seed });
  const draws = dresserDraws(seed);

  const m = structuredClone(bare);
  const t0 = performance.now();
  const s = new DressingSession(m, TEST_CATALOGUE);
  let ok = 0;
  for (const d of draws) {
    const t = performance.now();
    const r = s.tryPlace(d);
    perPose.push(performance.now() - t);
    if (r.ok) ok++;
    else reasons.set(r.reason, reasons.get(r.reason)! + 1);
  }
  perMap.push(performance.now() - t0);
  accepted.push(ok);

  // Mutation « sans filet » : mêmes tirages, pose directe (seules les empreintes hors carte sont écartées).
  const raw = structuredClone(bare);
  for (const d of draws) {
    const def = DEFS.get(d.pieceId)!;
    if (footprintCells(def, d).some(c => c.x < 0 || c.y < 0 || c.x >= W || c.y >= H)) continue;
    for (const c of blockedCells(def, d)) raw.tiles[c.y][c.x].walkable = false;
    raw.placements.push(d);
  }
  const cl = NavigationAnalyzer.computeClearanceField(raw.tiles.map(r => r.map(t => t.walkable)));
  for (const t of raw.tiles.flat()) t.clearance = cl[t.y][t.x];
  const a = nav(bare);
  const b = nav(raw);
  const cut = b.objective < 0 || b.exits.some(d => d < 0);
  const detour = !cut && (b.objective !== a.objective || b.exits.some((d, k) => d !== a.exits[k]));
  let pocket = false;
  const covered = new Set(raw.placements.flatMap(p => footprintCells(DEFS.get(p.pieceId)!, p).map(c => c.y * W + c.x)));
  for (let k = 0; k < W * H && !pocket; k++) {
    if (a.dist[k] < 0 || b.dist[k] >= 0) continue;
    if (![0, 1, W, W + 1].some(o => covered.has(k + o))) pocket = true;
  }
  if (cut) unfiltered.cut++;
  if (detour) unfiltered.detour++;
  if (pocket) unfiltered.pocket++;
  if (cut || detour || pocket) unfiltered.any++;
  if (DressingGuard.audit(raw).length > 0) unfiltered.audit++;
}

const attempts = SEEDS * DRESSER_ATTEMPTS;
const totalAccepted = accepted.reduce((s, v) => s + v, 0);
print('# Sonde H3 — moteur de pose sous l’habilleur aléatoire');
print();
print(`${SEEDS} graines (s0…s${SEEDS - 1}), ${DRESSER_ATTEMPTS} tentatives par carte, pièces synthétiques de \`dressing-fixtures.ts\`. Node ${process.version}.`);
print();
print('## Poses');
print();
print('| Tentées | Acceptées | Taux | Acceptées par carte (moy. / min / max) |');
print('|---|---|---|---|');
print(`| ${attempts} | ${totalAccepted} | ${f((100 * totalAccepted) / attempts, 1)} % | ${f(mean(accepted), 1)} / ${Math.min(...accepted)} / ${Math.max(...accepted)} |`);
print();
print('## Raisons de refus');
print();
print('| Raison | Refus | Part des tentatives |');
print('|---|---|---|');
for (const r of REFUSAL_REASONS) print(`| \`${r}\` | ${reasons.get(r)} | ${f((100 * reasons.get(r)!) / attempts, 1)} % |`);
print();
print('## Temps (session + 80 tentatives, hors génération)');
print();
print('| Mesure | Moyenne | p95 | Max |');
print('|---|---|---|---|');
print(`| par carte (ms) | ${f(mean(perMap))} | ${f(pct(perMap, 95))} | ${f(Math.max(...perMap))} |`);
print(`| par tentative (ms) | ${f(mean(perPose), 3)} | ${f(pct(perPose, 95), 3)} | ${f(Math.max(...perPose), 3)} |`);
print();
print('## Mutation « sans filet » (mêmes tirages, pose directe)');
print();
print('| Cartes cassées (NAV-1/2, 6 ou 7) | Objectif ou sortie coupé | Détour seul | Poche | Audit de la garde non vide |');
print('|---|---|---|---|---|');
const pc = (n: number) => `${n} (${f((100 * n) / SEEDS, 1)} %)`;
print(`| ${pc(unfiltered.any)} | ${pc(unfiltered.cut)} | ${pc(unfiltered.detour)} | ${pc(unfiltered.pocket)} | ${pc(unfiltered.audit)} |`);

// ---------------------------------------------------------------------------------------------
// Kit réel (jalon H5) : mêmes tirages que `kit-engine.test.ts` (s0…s49, terrasses), deux règles d'occultation.
// ---------------------------------------------------------------------------------------------
const KIT_SEEDS = 50;
type Protect = 'walkable' | 'reserved';
const kit = (['walkable', 'reserved'] as Protect[]).map(protect => {
  const tried = new Map<string, number>(KIT_PIECES.map(p => [p.id, 0]));
  const ok = new Map<string, number>(KIT_PIECES.map(p => [p.id, 0]));
  const why = new Map<RefusalReason, number>(REFUSAL_REASONS.map(r => [r, 0]));
  const times: number[] = [];
  let broken = 0;
  for (let i = 0; i < KIT_SEEDS; i++) {
    const seed = `s${i}`;
    const m = MapGenerator.generate({ seed });
    const t0 = performance.now();
    const s = new DressingSession(m, KIT_PIECES, { occlusion: { protect } });
    for (const d of kitDraws(seed, KIT_PIECES)) {
      tried.set(d.pieceId, tried.get(d.pieceId)! + 1);
      const r = s.tryPlace(d);
      if (r.ok) ok.set(d.pieceId, ok.get(d.pieceId)! + 1);
      else why.set(r.reason, why.get(r.reason)! + 1);
    }
    times.push(performance.now() - t0);
    if (DressingGuard.audit(m).length > 0) broken++;
  }
  return { protect, tried, ok, why, times, broken };
});
const kitAttempts = KIT_SEEDS * KIT_DRESSER_ATTEMPTS;
const [before, after] = kit;
const sum = (mp: Map<string, number>) => [...mp.values()].reduce((a, b) => a + b, 0);
print();
print('## Kit réel (H5) : catalogue `KIT_PIECES`, mêmes tirages que `kit-engine.test.ts`');
print();
print(`${KIT_SEEDS} graines (s0…s${KIT_SEEDS - 1}), terrasses, ${KIT_DRESSER_ATTEMPTS} tentatives par carte, ${KIT_PIECES.length} pièces. ` +
  'Deux règles d’occultation : `walkable` (règle H3 : toute tuile marchable dans l’ombre) et `reserved` (défaut H5 : chemin, spawn, objectif, couloirs étroits). ' +
  'Le dégagement du semis est actif dans les deux cas.');
print();
print('| Occultation | Acceptées | Taux | Par carte (moy.) | Refus `occlusion` | Pièces jamais acceptées | Audit de la garde non vide | ms par carte (moy. / max) |');
print('|---|---|---|---|---|---|---|---|');
for (const k of kit) {
  const acc = sum(k.ok);
  const never = KIT_PIECES.filter(p => k.ok.get(p.id) === 0).map(p => `\`${p.id}\``);
  print(`| \`${k.protect}\` | ${acc} | ${f((100 * acc) / kitAttempts, 1)} % | ${f(acc / KIT_SEEDS, 1)} | ${k.why.get('occlusion')} (${f((100 * k.why.get('occlusion')!) / kitAttempts, 1)} %) | ${never.length ? never.join(', ') : 'aucune'} | ${k.broken} | ${f(mean(k.times))} / ${f(Math.max(...k.times))} |`);
}
print();
print('### Répartition des refus (part des tentatives)');
print();
print('| Raison | `walkable` | `reserved` |');
print('|---|---|---|');
for (const r of REFUSAL_REASONS) {
  print(`| \`${r}\` | ${before.why.get(r)} (${f((100 * before.why.get(r)!) / kitAttempts, 1)} %) | ${after.why.get(r)} (${f((100 * after.why.get(r)!) / kitAttempts, 1)} %) |`);
}
print();
print('### Taux d’acceptation par pièce');
print();
print('| Pièce | Hauteur | Tentées | Acceptées `walkable` | Acceptées `reserved` | Taux `reserved` |');
print('|---|---|---|---|---|---|');
for (const p of KIT_PIECES) {
  const n = after.tried.get(p.id)!;
  print(`| \`${p.id}\` | ${f(p.height)} | ${n} | ${before.ok.get(p.id)} | ${after.ok.get(p.id)} | ${n ? f((100 * after.ok.get(p.id)!) / n, 1) : '—'} % |`);
}

console.log(out.join('\n'));
