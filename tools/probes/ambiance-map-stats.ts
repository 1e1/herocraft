/**
 * Sonde d'ambiance n° 2 (pure, Node) — de quoi sont faites les cartes : biomes, lithologies, fluides, rivières,
 * pentes, falaises, faces de palier, rivages, chutes d'eau potentielles, cataclysmes, frontières de biomes,
 * squelette de navigation, thèmes et niveaux d'habillage par type de salle.
 *
 * Usage (racine du dépôt) : npx vite-node tools/probes/ambiance-map-stats.ts
 * Graines : s0…s199 par défaut (habillage, terrasses) ; à part, s0…s49 pour chaque cataclysme forcé.
 * Écrit tools/probes/reports/ambiance/ambiance-map-stats.md.
 */
import { RESERVED } from '../../src/core/navigation/nav-skeleton';
import type { BiomeType, GeneratedMap, LithologyType } from '../../src/core/types';
import { FORCED, STAT_HEAD, fluidOf, fmt, forEachEdge, generateAll, isWaterT, pct, stat, statRow, writeReport } from './ambiance-common';

const t0 = Date.now();
const BIOMES: BiomeType[] = ['PLAINS', 'FOREST', 'HIGHLANDS', 'SWAMP'];
const LITHOS: LithologyType[] = ['LITHO_GRANITE', 'LITHO_SANDSTONE', 'LITHO_ALLUVIUM', 'LITHO_VOLCANIC', 'LITHO_METEORIC'];
const FLUIDS = ['sec', 'eau peu profonde', 'eau profonde', 'lave'] as const;
const SLOPE_BINS = [0, 0.02, 0.05, 0.1, 0.18, 0.3, Infinity];
const SLOPE_LABEL = SLOPE_BINS.slice(0, -1).map((b, i) => (SLOPE_BINS[i + 1] === Infinity ? `pente ≥ ${b}` : `pente [${b} ; ${SLOPE_BINS[i + 1]}[`));

interface M { [k: string]: number }
function measure(m: GeneratedMap): M {
  const n = m.width * m.height;
  const r: M = {};
  const tiles = m.tiles.flat();
  for (const b of BIOMES) r[`biome ${b}`] = tiles.filter(t => t.biome === b).length / n;
  for (const l of LITHOS) r[`litho ${l}`] = tiles.filter(t => t.lithology === l).length / n;
  for (const f of FLUIDS) r[`fluide ${f}`] = tiles.filter(t => fluidOf(t) === f).length / n;
  r['tuiles de rivière'] = tiles.filter(t => t.isRiver).length / n;
  SLOPE_LABEL.forEach((lab, i) => { r[lab] = tiles.filter(t => t.slope >= SLOPE_BINS[i] && t.slope < SLOPE_BINS[i + 1]).length / n; });
  r['tuiles isCliff'] = tiles.filter(t => t.isCliff).length / n;
  let stepEdges = 0, stepSum = 0, shore = 0, fallWW = 0, fallWL = 0, biomeBorder = 0, lavaEdges = 0;
  forEachEdge(m, (a, b) => {
    const d = Math.abs(a.stepLevel - b.stepLevel);
    if (d > 0) { stepEdges++; stepSum += d; }
    const wa = isWaterT(a), wb = isWaterT(b);
    if (wa !== wb) shore++;
    if (wa && wb && d >= 1) fallWW++;
    if (wa !== wb && d >= 1) {
      const [w, l] = wa ? [a, b] : [b, a];
      if (w.stepLevel > l.stepLevel) fallWL++;
    }
    if ((a.fluid === 'LAVA') !== (b.fluid === 'LAVA')) lavaEdges++;
    if (a.biome !== b.biome) biomeBorder++;
  });
  r['arêtes de palier (nombre)'] = stepEdges;
  r['faces de palier (somme des paliers franchis)'] = stepSum;
  r['rivage eau/terre (arêtes)'] = shore;
  r['bord de lave (arêtes)'] = lavaEdges;
  r['chutes eau→eau (arêtes, ≥ 1 palier)'] = fallWW;
  r['chutes eau→terre plus basse (arêtes, ≥ 1 palier)'] = fallWL;
  r['chutes potentielles (total)'] = fallWW + fallWL;
  r['biomes distincts'] = new Set(tiles.map(t => t.biome)).size;
  r['frontières de biomes (arêtes)'] = biomeBorder;
  let path = 0;
  for (const row of m.reserved) for (const v of row) if (v & RESERVED.PATH) path++;
  r['part couverte par le squelette (PATH)'] = path / n;
  return r;
}

function block(title: string, maps: GeneratedMap[], keys?: string[]): string[] {
  const ms = maps.map(measure);
  const all = keys ?? Object.keys(ms[0]);
  const L = [`### ${title} (${maps.length} cartes)`, '', STAT_HEAD];
  for (const k of all) {
    const asPct = !/arêtes|somme|distincts/.test(k);
    L.push(statRow(k, ms.map(x => x[k]), asPct));
  }
  return L;
}

const { base, forced } = generateAll();
const L: string[] = ['# Sonde d\'ambiance 2 — de quoi sont faites les cartes', ''];
L.push(`Cartes de ${base[0].width} × ${base[0].height} = ${base[0].width * base[0].height} tuiles. Parts en % des tuiles de la carte ; arêtes = paires de tuiles 4-voisines (1 arête = 1 tuile de longueur). « Cartes à 0 » : part des cartes où la grandeur est nulle.`, '');
L.push('Définitions : eau = `fluid === WATER` ou `isWater` ; peu profonde = `isShallowWater` ; chute potentielle = arête entre deux tuiles d\'eau de paliers différents, ou entre une tuile d\'eau et une tuile de terre PLUS BASSE d\'au moins un palier (l\'eau plus basse que la berge n\'est pas une chute) ; faces de palier : nombre d\'arêtes à `stepLevel` différents, et somme des écarts (hauteur cumulée en paliers).', '');
L.push('## Graines s0…s199, options par défaut', '');
L.push(...block('Toutes grandeurs', base));

{
  let water = 0, notRiver = 0, deep = 0, riverNotWater = 0;
  for (const m of base) for (const t of m.tiles.flat()) {
    if (isWaterT(t)) { water++; if (!t.isRiver) notRiver++; if (!t.isShallowWater) deep++; }
    else if (t.isRiver) riverNotWater++;
  }
  L.push('', `Contrôle sur les 200 cartes : ${water} tuiles d'eau, dont ${notRiver} hors rivière et ${deep} non « peu profondes » ; ${riverNotWater} tuiles de rivière sans eau.`);
}

// Cataclysmes tirés
const cat = new Map<string, number>();
for (const m of base) cat.set(m.cataclysm.type, (cat.get(m.cataclysm.type) ?? 0) + 1);
L.push('', '### Cataclysmes tirés (s0…s199)', '', '| cataclysme | cartes | part | rayon moyen |', '|---|---:|---:|---:|');
for (const [k, v] of [...cat].sort()) {
  const rs = base.filter(m => m.cataclysm.type === k).map(m => m.cataclysm.radius);
  L.push(`| ${k} | ${v} | ${pct(v / base.length)} | ${fmt(stat(rs).mean)} |`);
}

// Squelette par salle
const roomPath: number[] = [];
for (const m of base) for (const r of m.rooms) {
  if (!r.cells.length) continue;
  roomPath.push(r.cells.filter(c => m.reserved[c.y][c.x] & RESERVED.PATH).length / r.cells.length);
}
L.push('', '### Squelette de navigation par salle', '', STAT_HEAD, statRow(`part des tuiles de la salle sous PATH (${roomPath.length} salles)`, roomPath, true));

// Par type de salle : thème et niveau
const byPoi = new Map<string, { n: number; themes: Map<string, number>; levels: Map<string, number>; cells: number[] }>();
for (const m of base) for (const r of m.rooms) {
  const a = m.architecture?.rooms.find(x => x.id === r.id);
  let g = byPoi.get(r.poi);
  if (!g) byPoi.set(r.poi, (g = { n: 0, themes: new Map(), levels: new Map(), cells: [] }));
  g.n++;
  g.cells.push(r.cells.length);
  const th = a?.theme ?? '(aucun)', lv = a?.level ?? r.dressing ?? '(aucun)';
  g.themes.set(th, (g.themes.get(th) ?? 0) + 1);
  g.levels.set(lv, (g.levels.get(lv) ?? 0) + 1);
}
L.push('', '### Par type de salle (POI) : thème et niveau d\'habillage', '', '| type de salle | salles | tuiles (moy.) | thèmes | full | reduced | bare |', '|---|---:|---:|---|---:|---:|---:|');
for (const [poi, g] of [...byPoi].sort()) {
  const th = [...g.themes].sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${pct(v / g.n, 0)}`).join(', ');
  const lv = (k: string) => pct((g.levels.get(k) ?? 0) / g.n, 0);
  L.push(`| ${poi} | ${g.n} | ${fmt(stat(g.cells).mean)} | ${th} | ${lv('full')} | ${lv('reduced')} | ${lv('bare')} |`);
}
L.push('', `Salles par carte : ${statSummary(base.map(m => m.rooms.length))}.`);

// Cataclysmes forcés : grandeurs utiles à l'ambiance seulement
const KEYS = [...BIOMES.map(b => `biome ${b}`), ...LITHOS.map(l => `litho ${l}`), ...FLUIDS.map(f => `fluide ${f}`), 'tuiles de rivière', 'tuiles isCliff',
  'arêtes de palier (nombre)', 'rivage eau/terre (arêtes)', 'bord de lave (arêtes)', 'chutes potentielles (total)', 'biomes distincts', 'frontières de biomes (arêtes)', 'part couverte par le squelette (PATH)'];
L.push('', '## Cataclysmes forcés, graines s0…s49', '');
for (const c of FORCED) L.push(...block(`cataclysm: ${c}`, forced[c], KEYS), '');
L.push(`Durée : ${((Date.now() - t0) / 1000).toFixed(1)} s (${base.length + 4 * 50} cartes).`);
writeReport('ambiance-map-stats', L.join('\n') + '\n');

function statSummary(xs: number[]) { const s = stat(xs); return `moyenne ${fmt(s.mean)}, médiane ${fmt(s.median)}, max ${fmt(s.max)}`; }
