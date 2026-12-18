/**
 * Sonde v1.1 — générateur d'architecture ([SPEC-DRS-003]) : enceintes rectangulaires, portes à poteaux de porte,
 * village sans liseré, variantes de gabarit, types de salle tirés.
 *
 * Usage (racine du dépôt) : npx vite-node tools/probes/architecture-report.ts [--quick]
 * Imprime un rapport Markdown et l'écrit dans tools/probes/reports/v2/architecture-report.md, avec un tableau
 * AVANT (v1, chiffres du rapport tools/probes/reports/h5/architecture-report.md) / APRÈS.
 * Mesures : couverture par thème et par variante, poses par carte, refus du moteur, étapes qui font échouer les
 * gabarits, géométrie des enceintes (poteaux, tronçons, angles, alignement), portes, composition, raccords,
 * hauteurs, budget réuni semis + poses, variété, coût.
 * Graines : s0…s199 en terrasses (défaut), s0…s49 × 4 cataclysmes forcés, s0…s49 en mode organique.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { MapGenerator } from '../../src/core/generator/map-generator';
import { kitSourceMeshCount, kitTriangleCount } from '../../src/core/dressing/kit';
import { legacyBudget } from '../../src/core/dressing/legacy-props';
import {
  STRONG_THEME_POIS,
  anchorsInRoom,
  cornerCount,
  def,
  enclosureCoverage,
  gateChecks,
  hasEnclosure,
  isOrdinaryPost,
  isWallPiece,
  offRectWalls,
  straightRuns,
  occlusionViolations,
  oldPropsInRoom,
  orphanSockets,
  propClustering,
  reservedViolations,
  tallSouthViolations,
  wallChains
} from '../../src/core/dressing/architecture/audit';
import { DressingGuard } from '../../src/core/dressing';
import type { GeneratedMap, MapGenOptions, RoomPOIType } from '../../src/core/types';

const QUICK = process.argv.includes('--quick');
const N = QUICK ? 60 : 200;
const SEEDS = Array.from({ length: N }, (_, i) => `s${i}`);
const CATACLYSMS = ['CRATER', 'VOLCANO', 'RIFT', 'NONE'] as const;

const pct = (a: number, b: number) => (b === 0 ? '—' : `${((100 * a) / b).toFixed(1)} %`);
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
const quant = (xs: number[], q: number) => { const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(s.length * q))]; };
const f1 = (x: number) => x.toFixed(1);

function run(opts: MapGenOptions[]): GeneratedMap[] { return opts.map(o => MapGenerator.generate(o)); }

const POIS: RoomPOIType[] = ['ROOM_MONSTER_LAIR', 'ROOM_TREASURE_VAULT', 'ROOM_ANCIENT_SANCTUARY', 'ROOM_WORKSHOP_CAMP', 'ROOM_SPAWN', 'ROOM_CATACLYSM_EPICENTER'];
const THEME_NAME: Record<string, string> = {
  ROOM_MONSTER_LAIR: 'repaire → camp', ROOM_TREASURE_VAULT: 'trésor → ruine', ROOM_ANCIENT_SANCTUARY: 'sanctuaire',
  ROOM_WORKSHOP_CAMP: 'atelier → village', ROOM_SPAWN: 'départ → avant-poste', ROOM_CATACLYSM_EPICENTER: 'épicentre → sauvage'
};

function coverageTable(maps: GeneratedMap[]): string[] {
  const out = ['| Salle → thème | n | complète | réduite | nue | habillée |', '|---|---|---|---|---|---|'];
  let sn = 0, sd = 0, sf = 0;
  for (const poi of POIS) {
    const rs = maps.flatMap(m => m.rooms.filter(r => r.poi === poi));
    const full = rs.filter(r => r.dressing === 'full').length;
    const red = rs.filter(r => r.dressing === 'reduced').length;
    out.push(`| ${THEME_NAME[poi]} | ${rs.length} | ${pct(full, rs.length)} | ${pct(red, rs.length)} | ${pct(rs.length - full - red, rs.length)} | ${pct(full + red, rs.length)} |`);
    if ((STRONG_THEME_POIS as readonly string[]).includes(poi)) { sn += rs.length; sd += full + red; sf += full; }
  }
  out.push(`| **thèmes forts (4)** | ${sn} | **${pct(sf, sn)}** | ${pct(sd - sf, sn)} | ${pct(sn - sd, sn)} | **${pct(sd, sn)}** |`);
  return out;
}

const lines: string[] = [];
const say = (s = '') => { lines.push(s); };

const t0 = performance.now();
const terr = run(SEEDS.map(seed => ({ seed })));
const cata = run(CATACLYSMS.flatMap(cataclysm => SEEDS.slice(0, 50).map(seed => ({ seed, cataclysm }))));
const organic = run(SEEDS.slice(0, 50).map(seed => ({ seed, terraceMode: false })));
const all = [...terr, ...cata];

say('# v1.1 — générateur d\'architecture : rapport de sonde');
say();
say(`> Généré par \`npx vite-node tools/probes/architecture-report.ts${QUICK ? ' --quick' : ''}\` le ${new Date().toISOString().slice(0, 10)}. Graines : s0…s${N - 1} en terrasses (défaut), s0…s49 × 4 cataclysmes forcés, s0…s49 en mode organique.`);
say();
// ----- Tableau AVANT / APRÈS -----
const roomsOf = (maps: GeneratedMap[], poi?: string) => maps.flatMap(m => m.rooms.filter(r => !poi || r.poi === poi));
const strongRooms = (maps: GeneratedMap[]) => maps.flatMap(m => m.rooms.filter(r => (STRONG_THEME_POIS as readonly string[]).includes(r.poi)));
const share = (rs: { dressing?: string }[], f: (l?: string) => boolean) => rs.filter(r => f(r.dressing)).length / Math.max(1, rs.length);
const isDressed = (l?: string) => l === 'full' || l === 'reduced';
const isFull = (l?: string) => l === 'full';
const wallDefs = terr.flatMap(m => m.placements.map(p => def(p)).filter(isWallPiece));
const ordinaryPosts = wallDefs.filter(isOrdinaryPost).length;
const runsAll = terr.flatMap(m => m.rooms.flatMap(r => straightRuns(m, r)));
const completeCorners = all.flatMap(m => m.rooms.filter(r => hasEnclosure(m, r) && m.architecture!.rooms[r.id].enclosure === 'complete').map(r => cornerCount(m, r.id)));
const offRect = all.reduce((s, m) => s + m.rooms.reduce((t, r) => t + offRectWalls(m, r).length, 0), 0);
const gatesV2 = all.flatMap(m => gateChecks(m)).filter(g => g.crossingWithoutDressing && !g.offEnclosure);
const framesV2 = gatesV2.flatMap(g => g.frame);
const budgets = all.map(m => legacyBudget(m));
const POIS6 = ['ROOM_SPAWN', 'ROOM_TREASURE_VAULT', 'ROOM_WORKSHOP_CAMP', 'ROOM_MONSTER_LAIR', 'ROOM_CATACLYSM_EPICENTER', 'ROOM_ANCIENT_SANCTUARY'];
let minPos = 1;
for (const poi of POIS6) for (let pos = 0; pos < 6; pos++) minPos = Math.min(minPos, terr.filter(m => m.rooms[pos].poi === poi).length / terr.length);
const variantShare = new Map<string, { n: number; total: number }>();
for (const m of terr) for (const r of m.architecture!.rooms) {
  const v = variantShare.get(r.variant) ?? { n: 0, total: 0 };
  v.n++;
  variantShare.set(r.variant, v);
}
for (const [id, v] of variantShare) v.total = terr.flatMap(m => m.architecture!.rooms).filter(r => r.theme === id.split('.')[0]).length;
const minVariant = Math.min(...[...variantShare].filter(([id]) => id.includes('.')).map(([, v]) => v.n / v.total));
const genT = terr.map(m => m.generationDurationMs);
const posesT = terr.map(m => m.placements.length);
say('## 0. Avant / après (s0…s' + (N - 1) + ' en terrasses sauf mention)');
say();
say('AVANT = générateur v1 (jalon H5, `GEN_VERSION` 2), chiffres recopiés de [`reports/h5/architecture-report.md`](../h5/architecture-report.md) ; « — » : mesure absente du rapport v1. APRÈS = ce rapport.');
say();
say('| Mesure | AVANT (v1) | APRÈS (v1.1) | Cible |');
say('|---|---|---|---|');
say(`| Salles à thème fort habillées | 86,8 % | **${pct(share(strongRooms(terr), isDressed), 1)}** | ≥ 92 % |`);
say(`| … complètes | 60,3 % | **${pct(share(strongRooms(terr), isFull), 1)}** | ≥ 70 % |`);
say(`| Village habillé | 48,0 % | **${pct(share(roomsOf(terr, 'ROOM_WORKSHOP_CAMP'), isDressed), 1)}** | ≥ 85 % |`);
say(`| Camp complet | 41,0 % | **${pct(share(roomsOf(terr, 'ROOM_MONSTER_LAIR'), isFull), 1)}** | ≥ 65 % |`);
say(`| Ruine complète / sanctuaire complet | 89,0 % / 79,0 % | ${pct(share(roomsOf(terr, 'ROOM_TREASURE_VAULT'), isFull), 1)} / ${pct(share(roomsOf(terr, 'ROOM_ANCIENT_SANCTUARY'), isFull), 1)} | — |`);
say(`| Poteaux ordinaires parmi les pièces d'enceinte | 72,2 % (poteaux de toute sorte) | **${pct(ordinaryPosts, wallDefs.length)}** (${ordinaryPosts} / ${wallDefs.length}) | ≤ 30 % |`);
say(`| Tronçon droit (par côté du rectangle), longueur moyenne | — (chaînes en escalier : 4,9 tuiles de chaîne) | **${f1(mean(runsAll))}** tuiles (${runsAll.length} tronçons) | ≥ 4 |`);
say(`| Vrais angles par enceinte complète (toutes graines) | — (5,8 angles par carte, tous thèmes) | **${mean(completeCorners).toFixed(2)}** (${completeCorners.length} enceintes) | ≥ 2 |`);
say(`| Pièces de mur hors des côtés du rectangle de leur salle | — (pas de rectangle) | **${offRect}** | 0 |`);
say(`| Portes jugées conformes | 2 590 / 2 590 (cadre « poteau » = tout poteau) | **${gatesV2.filter(g => g.ok).length} / ${gatesV2.length}** | 100 % |`);
say(`| Cadres de porte : poteau de porte / terrain / semis / autre | 2 869 / 78 / 189 / 0 (poteaux ordinaires comptés « poteau de porte ») | ${framesV2.filter(f => f === 'gate-post').length} / ${framesV2.filter(f => f === 'terrain').length} / ${framesV2.filter(f => f === 'nature').length} / ${framesV2.filter(f => f === 'other').length} | semis et autre : 0 |`);
say(`| Part minimale d'un type de salle à une position | 0 % (ordre fixe) | **${pct(minPos, 1)}** | ≥ 8 % |`);
say(`| Part minimale d'une variante dans son thème | — (une variante par thème) | **${pct(minVariant, 1)}** | ≥ 15 % |`);
say(`| Maillages sources SEMIS + POSES par carte, moyenne / max (toutes graines) | — (semis cloné hors kit à H5 ; poses seules : 19,2 / 25) | **${f1(mean(budgets.map(b => b.kitSourceMeshes)))} / ${Math.max(...budgets.map(b => b.kitSourceMeshes))}** | ≤ 35 |`);
say(`| Triangles SEMIS + POSES par carte, moyenne / max | — (poses seules : 9 878 / 17 116) | **${Math.round(mean(budgets.map(b => b.triangles)))} / ${Math.max(...budgets.map(b => b.triangles))}** | ≤ 85 000 |`);
say(`| Poses par carte | 64,9 | ${f1(mean(posesT))} | — |`);
say(`| Génération complète, moyenne / p95 (ms) | 30,8 / 47,0 | **${f1(mean(genT))} / ${f1(quant(genT, 0.95))}** | ≤ 40 en moyenne |`);
say();
say('Le changement de `GEN_VERSION` (2 → 3, types de salle tirés) modifie toutes les cartes : AVANT et APRÈS ne portent pas sur les mêmes cartes, seulement sur les mêmes graines.');
say();
say('## 1. Couverture par thème (terrasses, s0…s' + (N - 1) + ')');
say();
lines.push(...coverageTable(terr));
say();
say('Cataclysmes forcés (s0…s49 × CRATER, VOLCANO, RIFT, NONE) :');
say();
lines.push(...coverageTable(cata));
say();
say('Mode organique (s0…s49, sans objectif de couverture) :');
say();
lines.push(...coverageTable(organic));
say();
say('Par variante de gabarit (terrasses ; variante tirée par la sous-graine de la salle) :');
say();
say('| Variante | enceinte | salles | complète | réduite | nue |');
say('|---|---|---|---|---|---|');
{
  const vs = new Map<string, { kind: string; n: number; full: number; red: number }>();
  for (const m of terr) for (const r of m.architecture!.rooms) {
    const v = vs.get(r.variant) ?? { kind: r.enclosure, n: 0, full: 0, red: 0 };
    v.n++;
    if (r.level === 'full') v.full++;
    if (r.level === 'reduced') v.red++;
    vs.set(r.variant, v);
  }
  for (const [id, v] of [...vs].sort()) say(`| ${id} | ${v.kind} | ${v.n} | ${pct(v.full, v.n)} | ${pct(v.red, v.n)} | ${pct(v.n - v.full - v.red, v.n)} |`);
}
say();

// Étapes qui font échouer les gabarits
say('### Pourquoi un gabarit échoue (terrasses)');
say();
say('Étape où le gabarit complet puis le réduit ont échoué, par variante (une salle peut échouer au complet puis réussir au réduit). `dep/<pièce>/<raison>` et `anchor/<pièce>/<raison>` : pièce essayée sans succès et dernier refus du moteur (`no-candidate` : aucun emplacement candidat après filtres).');
say();
const failRows = new Map<string, Map<string, number>>();
for (const m of terr) for (const r of m.architecture!.rooms) for (const f of new Set(r.failures)) {
  const row = failRows.get(r.variant) ?? new Map();
  row.set(f, (row.get(f) ?? 0) + 1);
  failRows.set(r.variant, row);
}
say('| Variante | échecs (étape : nombre de salles) |');
say('|---|---|');
for (const [theme, row] of [...failRows].sort()) say(`| ${theme} | ${[...row].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => `${k} : ${v}`).join(' ; ')} |`);
say();

// Poses
const poses = terr.map(m => m.placements.length);
say('## 2. Poses par carte (terrasses)');
say();
say(`Moyenne **${f1(mean(poses))}**, médiane ${quant(poses, 0.5)}, min ${Math.min(...poses)}, max ${Math.max(...poses)}. Passes d'habillage (régénération pour rendre leurs props aux salles nues) : ${[1, 2, 3, 4].map(p => `${p} passe${p > 1 ? 's' : ''} : ${terr.filter(m => m.architecture!.passes === p).length}`).join(', ')}.`);
say();
const byRole = new Map<string, number>();
for (const m of terr) for (const p of m.placements) {
  const d = def(p);
  const role = ['wall', 'corner', 'post', 'anchor', 'dependency', 'prop', 'ambient', 'nature'].find(t => d.tags.includes(t)) ?? 'autre';
  byRole.set(role, (byRole.get(role) ?? 0) + 1);
}
say('Poses par rôle (moyenne par carte) : ' + [...byRole].sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${f1(v / terr.length)}`).join(', ') + '.');
say();

// Refus
say('## 3. Refus du moteur (terrasses, toutes passes)');
say();
const attempts = terr.reduce((s, m) => s + m.architecture!.attempts, 0);
const refusals = new Map<string, number>();
for (const m of terr) for (const [k, v] of Object.entries(m.architecture!.refusals)) refusals.set(k, (refusals.get(k) ?? 0) + v);
const refused = [...refusals.values()].reduce((a, b) => a + b, 0);
say(`${attempts} appels à \`tryPlace\` (${f1(attempts / terr.length)} par carte), ${refused} refus (${pct(refused, attempts)}). Les poses validées puis annulées par un repli comptent comme acceptées.`);
say();
say('| Raison | refus | part des refus |');
say('|---|---|---|');
for (const [k, v] of [...refusals].sort((a, b) => b[1] - a[1])) say(`| \`${k}\` | ${v} | ${pct(v, refused)} |`);
say();

// Composition
say('## 4. Composition (A3)');
say();
const dressedRooms = all.flatMap(m => m.rooms.filter(r => r.dressing === 'full' || r.dressing === 'reduced').map(r => ({ m, r })));
const noAnchor = dressedRooms.filter(({ m, r }) => anchorsInRoom(m, r) === 0).length;
const chains = terr.flatMap(m => wallChains(m));
const chainLen = chains.map(c => c.tiles);
const fullEnclosed = all.flatMap(m => m.rooms.filter(r => r.dressing === 'full' && hasEnclosure(m, r) && m.architecture!.rooms[r.id].enclosure === 'complete').map(r => enclosureCoverage(m, r)));
const clus = terr.map(m => propClustering(m)).reduce((a, b) => ({ blocking: a.blocking + b.blocking, touching: a.touching + b.touching }));
say('| Mesure | Valeur | Objectif |');
say('|---|---|---|');
say(`| Salles habillées sans ancre dans la salle (toutes graines) | ${noAnchor} / ${dressedRooms.length} | 0 |`);
say(`| Chaînes de mur (terrasses) : nombre, longueur moyenne en tuiles | ${chains.length}, **${f1(mean(chainLen))}** (médiane ${quant(chainLen, 0.5)}, max ${Math.max(...chainLen)}) | ≥ 3 (état de départ : 1) |`);
say(`| Couverture de la ligne d'enceinte couvrable, salles complètes à enceinte complète | moyenne **${pct(mean(fullEnclosed), 1)}**, min ${pct(Math.min(...fullEnclosed), 1)} (${fullEnclosed.length} salles) | ≥ 50 % |`);
say(`| Props bloquants en amas (touchent mur, ancre ou prop) | ${clus.touching} / ${clus.blocking} = **${pct(clus.touching, clus.blocking)}** | ≥ 60 % |`);
say();

// Raccords, portes, hauteurs
say('## 5. Raccords, portes, hauteurs (A4, A5, A6, NAV-10)');
say();
const orphans = all.reduce((s, m) => s + orphanSockets(m).length, 0);
const gates = all.flatMap(m => gateChecks(m));
const appl = gates.filter(g => g.crossingWithoutDressing);
const gateOk = appl.filter(g => g.ok).length;
const frames = appl.flatMap(g => g.frame);
const tallSouth = all.reduce((s, m) => s + tallSouthViolations(m).length, 0);
const occl = all.reduce((s, m) => s + occlusionViolations(m).length, 0);
const resv = all.reduce((s, m) => s + reservedViolations(m).length, 0);
const posts = terr.reduce((s, m) => s + m.placements.filter(p => isOrdinaryPost(def(p))).length, 0);
const gposts = terr.reduce((s, m) => s + m.placements.filter(p => def(p).tags.includes('gate-post')).length, 0);
const modules = terr.reduce((s, m) => s + m.placements.filter(p => isWallPiece(def(p)) && !def(p).tags.includes('post')).length, 0);
const tallWalls = terr.reduce((s, m) => s + m.placements.filter(p => def(p).tags.includes('tall') && isWallPiece(def(p))).length, 0);
const audit = all.filter(m => DressingGuard.audit(m).length > 0 || m.navRepairs.afterDressing.length > 0).length;
say('| Mesure (s0…s' + (N - 1) + ' + cataclysmes) | Valeur |');
say('|---|---|');
say(`| Sockets orphelins | **${orphans}** |`);
say(`| Pièces d'enceinte (terrasses) : poteaux ordinaires / poteaux de porte / modules et angles | ${posts} / ${gposts} / ${modules} (${pct(posts, posts + gposts + modules)} de poteaux ordinaires) |`);
say(`| Portes (couloirs de la salle et traversées du squelette) des salles à enceinte | ${gates.length}, dont ${appl.length} franchissables sans habillage |`);
say(`| … conformes (≥ 3 tuiles, pas en coin, poteaux de porte à la rotation 0 ou terrain, franchissables 2×2) | **${gateOk} / ${appl.length}** |`);
const judgedG = appl.filter(g => !g.offEnclosure);
say(`| … dont jugées sur la ligne d'enceinte ; largeur d'ouverture moyenne, min | ${judgedG.length} ; ${f1(mean(judgedG.map(g => g.width)))}, ${Math.min(...judgedG.map(g => g.width))} |`);
say(`| … tuiles de la ligne qui bordent l'ouverture : poteau de porte / terrain / semis / autre | ${frames.filter(f => f === 'gate-post').length} / ${frames.filter(f => f === 'terrain').length} / ${frames.filter(f => f === 'nature').length} / ${frames.filter(f => f === 'other').length} |`);
say(`| … couloirs qui ne croisent pas une partie bâtie de la ligne (couloir intérieur, côté non bâti d'une enceinte partielle) | ${appl.filter(g => g.offEnclosure).length} |`);
say(`| Pièces de mur \`.tall\` posées (terrasses) ; au sud du centre | ${tallWalls} ; **${tallSouth}** |`);
say(`| Pièces > 1,2 avec une tuile protégée dans l'ombre | **${occl}** |`);
say(`| Cellules bloquées sur tuile réservée (NAV-10) | **${resv}** |`);
say(`| Cartes dont la garde taillerait après habillage | **${audit}** |`);
say(`| Anciens props thématiques dans une salle habillée | ${all.reduce((s, m) => s + m.rooms.filter(r => r.dressing !== 'bare').reduce((t, r) => t + oldPropsInRoom(m, r).length, 0), 0)} |`);
say();

// Budget
say('## 6. Budget (A7, B5)');
say();
const meshes = all.map(m => kitSourceMeshCount(m.placements));
const tris = all.map(m => kitTriangleCount(m.placements));
say(`Poses seules — maillages sources par carte : moyenne ${f1(mean(meshes))}, max ${Math.max(...meshes)} ; triangles : moyenne ${Math.round(mean(tris))}, max ${Math.max(...tris)}.`);
say();
say(`**Semis + poses (\`legacyBudget\`)** — maillages sources : moyenne **${f1(mean(budgets.map(b => b.kitSourceMeshes)))}**, max **${Math.max(...budgets.map(b => b.kitSourceMeshes))}** (plafond 35) ; triangles : moyenne **${Math.round(mean(budgets.map(b => b.triangles)))}**, max **${Math.max(...budgets.map(b => b.triangles))}** (plafond 85 000) ; cartes hors budget : ${budgets.filter(b => !b.ok).length}. Instances du semis : moyenne ${Math.round(mean(budgets.map(b => b.semisInstances)))}.`);
say();

// Coût
say('## 7. Coût (A10)');
say();
const gen = terr.map(m => m.generationDurationMs);
const dress = terr.map(m => m.architecture!.durationMs);
const bareT = SEEDS.map(seed => MapGenerator.generate({ seed, architecture: false }).generationDurationMs);
say('| Mesure (ms, terrasses) | moyenne | p95 | max |');
say('|---|---|---|---|');
say(`| Génération complète avec habillage | **${f1(mean(gen))}** | **${f1(quant(gen, 0.95))}** | ${f1(Math.max(...gen))} |`);
say(`| … dont étapes 9 à 15 (marchabilité, squelette, habillage), toutes passes | ${f1(mean(dress))} | ${f1(quant(dress, 0.95))} | ${f1(Math.max(...dress))} |`);
say(`| Génération sans habillage (\`architecture: false\`) | ${f1(mean(bareT))} | ${f1(quant(bareT, 0.95))} | ${f1(Math.max(...bareT))} |`);
say();
say(`Machine : Node ${process.version}, ${process.platform}/${process.arch} ; mesure prise sans contrôle de la charge. Durée totale de la sonde : ${f1((performance.now() - t0) / 1000)} s.`);

const md = lines.join('\n') + '\n';
console.log(md);
mkdirSync('tools/probes/reports/v2', { recursive: true });
writeFileSync('tools/probes/reports/v2/architecture-report.md', md);
