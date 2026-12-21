/**
 * Sonde d'ambiance n° 3 (pure, Node) — combien de sources de son, de particules et de lumière on pourrait déduire
 * automatiquement d'une carte, sans rien poser à la main ; voix audio simultanées nécessaires ; sol des pas.
 *
 * Usage (racine du dépôt) : npx vite-node tools/probes/ambiance-emitters.ts
 * Graines : s0…s199 par défaut (habillage, terrasses). Écrit tools/probes/reports/ambiance/ambiance-emitters.md.
 *
 * Regroupement : glouton « par meneur » (`cluster` de ambiance-common.ts) — dans l'ordre des tuiles, un émetteur
 * non pris absorbe tous les émetteurs du même type à distance euclidienne ≤ 3 tuiles de lui ; le groupe est
 * remplacé par son barycentre. Pas de chaînage transitif.
 * Les tables d'identification (pièces émettrices, exposition au vent, sol présumé, types sonores) sont des
 * PROPOSITIONS de la sonde, imprimées dans le rapport.
 */
import { RESERVED } from '../../src/core/navigation/nav-skeleton';
import { kitPiece, rotatedFootprint } from '../../src/core/dressing/kit';
import type { GeneratedMap, TileData } from '../../src/core/types';
import { N4, N8, type Pt, SEEDS_200, centroid, cluster, components, fmt, isWaterT, pct, stat, writeReport } from './ambiance-common';
import { MapGenerator } from '../../src/core/generator/map-generator';

const t0 = Date.now();

/** Proposition : pièces du kit émettrices, par type (reconnues par id ; étiquettes du manifeste rappelées dans le rapport). */
const PIECE_EMITTERS: Record<string, string[]> = {
  'feu': ['gen.campfire', 'gen.gatepost.palisade' /* brasero au sommet du mât */],
  'lumière': ['dgn.torch.lit', 'hlw.lantern.standing', 'gen.gatepost.fence' /* lanterne sur potence */],
  'tissu': ['gen.banner', 'gen.tent', 'gen.tent.large', 'gen.gatepost.stone', 'gen.gatepost.palisade', 'gen.gatepost.fence' /* bannières des mâts */],
  'stèle / autel / sanctuaire': ['gen.stele', 'gen.altar', 'hlw.shrine'],
  'puits': ['gen.well'],
  'étal': ['gen.stall'],
  'coffre': ['dgn.chest']
};
/** Proposition : props du semis émetteurs. */
const PROP_EMITTERS: Record<string, string[]> = { 'roseaux': ['REEDS'], 'stèle / autel / sanctuaire': ['RUNIC_ALTAR'], 'coffre': ['TREASURE_CHEST'] };

const TYPES = ['eau calme (étendue)', 'rivière', 'chute d\'eau', 'rivage', 'lave (étendue)', 'bord de lave', 'feu', 'lumière', 'objectif', 'tissu',
  'vent (tuile exposée)', 'bosquet', 'arbre isolé', 'roseaux', 'stèle / autel / sanctuaire', 'puits', 'étal', 'coffre', 'ruine (salle)', 'cataclysme'] as const;
type T = typeof TYPES[number];
/** Proposition : types qui portent un son en boucle (les autres : lumière ou particules seulement, ou trop discrets). */
const SOUND: Set<T> = new Set<T>(['eau calme (étendue)', 'rivière', 'chute d\'eau', 'rivage', 'lave (étendue)', 'bord de lave', 'feu', 'lumière', 'tissu', 'vent (tuile exposée)', 'bosquet', 'roseaux', 'cataclysme']);
/** Voix : le vent couvre un tiers de la carte ; il est compté comme UN fond global, pas comme des sources ponctuelles. */
const POINT_SOUND: Set<T> = new Set([...SOUND].filter(t => t !== 'vent (tuile exposée)'));
const LIGHT: Set<T> = new Set<T>(['feu', 'lumière', 'objectif', 'lave (étendue)']);

/** Proposition d'exposition au vent : vent dominant d'ouest (−x). */
const WIND_FETCH = 6;
function windExposed(m: GeneratedMap): Pt[] {
  const dry = m.tiles.flat().filter(t => !isWaterT(t) && t.fluid !== 'LAVA').map(t => t.stepLevel).sort((a, b) => a - b);
  const p75 = dry[Math.floor(dry.length * 0.75)];
  const out: Pt[] = [];
  for (let y = 0; y < m.height; y++) for (let x = 0; x < m.width; x++) {
    const t = m.tiles[y][x];
    if (isWaterT(t) || t.fluid === 'LAVA' || t.stepLevel < p75) continue;
    let sheltered = false;
    for (let dx = 1; dx <= WIND_FETCH && !sheltered; dx++) for (let dy = -1; dy <= 1; dy++) {
      const u = m.tiles[y + dy]?.[x - dx];
      if (u && u.stepLevel > t.stepLevel) { sheltered = true; break; }
    }
    if (!sheltered) out.push({ x: x + 0.5, y: y + 0.5 });
  }
  return out;
}

/** Proposition de sol présumé (son des pas). */
const SOILS = ['herbe', 'terre', 'roche', 'sable / rive', 'basalte', 'verre d\'impact', 'gué', 'lave (anomalie)'] as const;
function soilOf(m: GeneratedMap, t: TileData): typeof SOILS[number] {
  if (isWaterT(t)) return 'gué';
  if (t.fluid === 'LAVA') return 'lave (anomalie)';
  if (t.lithology === 'LITHO_METEORIC') return 'verre d\'impact';
  if (t.lithology === 'LITHO_VOLCANIC') return 'basalte';
  if (N8.some(([dx, dy]) => { const u = m.tiles[t.y + dy]?.[t.x + dx]; return u && isWaterT(u); })) return 'sable / rive';
  if (t.isCliff) return 'roche';
  if (t.biome === 'HIGHLANDS') return t.lithology === 'LITHO_GRANITE' ? 'roche' : 'terre';
  if (t.biome === 'PLAINS') return 'herbe';
  return 'terre'; // FOREST (humus), SWAMP (vase)
}

const center = (pieceId: string, p: { x: number; y: number; rot: number }): Pt => {
  const fp = rotatedFootprint(kitPiece(pieceId)!, p.rot);
  return { x: p.x + fp.w / 2, y: p.y + fp.h / 2 };
};
const tc = (x: number, y: number): Pt => ({ x: x + 0.5, y: y + 0.5 });

interface MapEm { raw: Record<T, Pt[]>; extra: { lakeSizes: number[]; riverLengths: number[]; lavaSizes: number[] } }
function emitters(m: GeneratedMap): MapEm {
  const raw = Object.fromEntries(TYPES.map(t => [t, [] as Pt[]])) as Record<T, Pt[]>;
  const lakes = components(m, t => isWaterT(t) && !t.isRiver);
  for (const c of lakes) raw['eau calme (étendue)'].push(tc(centroid(c).x, centroid(c).y));
  const rivers = components(m, t => t.isRiver);
  for (let y = 0; y < m.height; y++) for (let x = 0; x < m.width; x++) {
    const t = m.tiles[y][x];
    if (t.isRiver) raw['rivière'].push(tc(x, y));
    const nb = N4.map(([dx, dy]) => m.tiles[y + dy]?.[x + dx]).filter(Boolean) as TileData[];
    if (!isWaterT(t) && t.fluid !== 'LAVA' && nb.some(isWaterT)) raw['rivage'].push(tc(x, y));
    if (t.fluid !== 'LAVA' && nb.some(u => u.fluid === 'LAVA')) raw['bord de lave'].push(tc(x, y));
    if (t.prop?.startsWith('TREE_')) { /* traité plus bas */ }
    for (const [type, props] of Object.entries(PROP_EMITTERS)) if (t.prop && props.includes(t.prop)) raw[type as T].push(tc(x, y));
    // chutes : arêtes vers l'est et le sud, au milieu de l'arête
    for (const [dx, dy] of [[1, 0], [0, 1]] as const) {
      const u = m.tiles[y + dy]?.[x + dx];
      if (!u) continue;
      const d = Math.abs(t.stepLevel - u.stepLevel);
      if (d < 1) continue;
      const wa = isWaterT(t), wb = isWaterT(u);
      if ((wa && wb) || (wa && !wb && t.stepLevel > u.stepLevel) || (wb && !wa && u.stepLevel > t.stepLevel)) raw['chute d\'eau'].push({ x: x + 0.5 + dx / 2, y: y + 0.5 + dy / 2 });
    }
  }
  const lava = components(m, t => t.fluid === 'LAVA');
  for (const c of lava) { const g = centroid(c); raw['lave (étendue)'].push(tc(g.x, g.y)); }
  for (const p of m.placements) for (const [type, ids] of Object.entries(PIECE_EMITTERS)) if (ids.includes(p.pieceId)) raw[type as T].push(center(p.pieceId, p));
  raw['objectif'].push({ x: m.objective.x + m.objective.width / 2, y: m.objective.y + m.objective.height / 2 });
  raw['vent (tuile exposée)'] = windExposed(m);
  // bosquets : composantes d'arbres du semis liées à distance de Tchebychev ≤ 2, d'au moins 5 arbres
  const trees: Pt[] = [];
  for (let y = 0; y < m.height; y++) for (let x = 0; x < m.width; x++) if (m.tiles[y][x].prop?.startsWith('TREE_')) trees.push({ x, y });
  const seen = new Uint8Array(trees.length);
  for (let i = 0; i < trees.length; i++) {
    if (seen[i]) continue;
    const comp = [i]; seen[i] = 1;
    for (let k = 0; k < comp.length; k++) for (let j = 0; j < trees.length; j++) {
      if (!seen[j] && Math.max(Math.abs(trees[j].x - trees[comp[k]].x), Math.abs(trees[j].y - trees[comp[k]].y)) <= 2) { seen[j] = 1; comp.push(j); }
    }
    const pts = comp.map(c => tc(trees[c].x, trees[c].y));
    if (pts.length >= 5) raw['bosquet'].push(centroid(pts)); else raw['arbre isolé'].push(...pts);
  }
  for (const r of m.architecture?.rooms ?? []) if (r.theme === 'ruin' && r.level !== 'bare') raw['ruine (salle)'].push(tc(m.rooms[r.id].centerX, m.rooms[r.id].centerY));
  if (m.cataclysm.type !== 'NONE') raw['cataclysme'].push(tc(m.cataclysm.centerX, m.cataclysm.centerY));
  return { raw, extra: { lakeSizes: lakes.map(c => c.length), riverLengths: rivers.map(c => c.length), lavaSizes: lava.map(c => c.length) } };
}

const maps = SEEDS_200.map(seed => MapGenerator.generate({ seed }));
const genS = (Date.now() - t0) / 1000;
const per = maps.map(m => {
  const e = emitters(m);
  const clustered = Object.fromEntries(TYPES.map(t => [t, t === 'cataclysme' || t === 'objectif' ? e.raw[t] : cluster(e.raw[t], 3)])) as Record<T, Pt[]>;
  return { m, ...e, clustered };
});

const L: string[] = ['# Sonde d\'ambiance 3 — émetteurs déductibles d\'une carte', ''];
L.push(`200 cartes (s0…s199, options par défaut). Regroupement : glouton par meneur, rayon 3 tuiles (euclidien), barycentre ; le cataclysme et l'objectif ne sont pas regroupés (un par carte).`, '');
L.push('## Émetteurs par carte, par type', '');
L.push('| type | son | lumière | brut : moy. | brut : p95 | brut : max | regroupé : moy. | regroupé : p95 | regroupé : max | cartes à 0 |', '|---|---|---|---:|---:|---:|---:|---:|---:|---:|');
const row = (label: string, rawN: number[], clN: number[], s = '', l = '') => {
  const a = stat(rawN), b = stat(clN);
  return `| ${label} | ${s} | ${l} | ${fmt(a.mean)} | ${fmt(a.p95)} | ${fmt(a.max)} | ${fmt(b.mean)} | ${fmt(b.p95)} | ${fmt(b.max)} | ${pct(b.zero, 0)} |`;
};
for (const t of TYPES) L.push(row(t, per.map(p => p.raw[t].length), per.map(p => p.clustered[t].length), SOUND.has(t) ? 'oui' : '', LIGHT.has(t) ? 'oui' : ''));
const sumOf = (p: typeof per[number], set: (t: T) => boolean, k: 'raw' | 'clustered') => TYPES.filter(set).reduce((a, t) => a + p[k][t].length, 0);
L.push(row('**total**', per.map(p => sumOf(p, () => true, 'raw')), per.map(p => sumOf(p, () => true, 'clustered'))));
L.push(row('**total des types sonores**', per.map(p => sumOf(p, t => SOUND.has(t), 'raw')), per.map(p => sumOf(p, t => SOUND.has(t), 'clustered'))));
L.push(row('**total des types sonores hors vent**', per.map(p => sumOf(p, t => POINT_SOUND.has(t), 'raw')), per.map(p => sumOf(p, t => POINT_SOUND.has(t), 'clustered'))));
L.push(row('**total des sources de lumière**', per.map(p => sumOf(p, t => LIGHT.has(t), 'raw')), per.map(p => sumOf(p, t => LIGHT.has(t), 'clustered'))));

const flat = (k: 'lakeSizes' | 'riverLengths' | 'lavaSizes') => per.flatMap(p => p.extra[k]);
L.push('', '## Tailles', '', '| grandeur | composantes | moy. (tuiles) | médiane | p95 | max |', '|---|---:|---:|---:|---:|---:|');
for (const [lab, k] of [['étendues d\'eau hors rivière', 'lakeSizes'], ['rivières (composantes de tuiles isRiver)', 'riverLengths'], ['lave (composantes)', 'lavaSizes']] as const) {
  const xs = flat(k), s = stat(xs.length ? xs : [0]);
  L.push(`| ${lab} | ${xs.length} | ${fmt(s.mean)} | ${fmt(s.median)} | ${fmt(s.p95)} | ${fmt(s.max)} |`);
}
L.push('', `Tuiles exposées au vent : ${pct(stat(per.map(p => p.raw['vent (tuile exposée)'].length / (p.m.width * p.m.height))).mean)} de la carte en moyenne.`);
const cats = per.filter(p => p.m.cataclysm.type !== 'NONE').map(p => p.m.cataclysm.radius);
L.push('', `Cataclysme : présent sur ${cats.length} cartes sur 200, rayon moyen ${fmt(stat(cats).mean)}, max ${fmt(stat(cats).max)} tuiles.`);

// Voix
const NS = [8, 12, 16];
L.push('', '## Voix audio simultanées', '');
L.push('Sources sonores = émetteurs regroupés des types marqués « son », SAUF le vent (un tiers des tuiles est exposé : le vent est compté comme un seul fond global, à ajouter aux voix ci-dessous). « Tout jouer » : le plateau entier étant visible, toutes les sources de la carte. « N plus proches » : auditeur au centre de l\'empreinte 2×2 du spawn, puis en chaque tuile du squelette (PATH) ; on donne la part des sources coupées et la distance de la N-ième source.', '');
const soundPts = (p: typeof per[number]) => TYPES.filter(t => POINT_SOUND.has(t)).flatMap(t => p.clustered[t]);
const totals = per.map(p => soundPts(p).length);
L.push(`Tout jouer (sources ponctuelles, + 1 fond de vent) : ${fmt(stat(totals).mean)} voix en moyenne, médiane ${stat(totals).median}, p95 ${stat(totals).p95}, max ${stat(totals).max}.`, '');
L.push('| N | cartes où N < sources | sources coupées (moy., au spawn) | distance de la N-ième source au spawn (moy. / p95, tuiles) | distance de la N-ième source, auditeur sur le squelette (moy.) |', '|---:|---:|---:|---:|---:|');
for (const N of NS) {
  const cut: number[] = [], dN: number[] = [], dPath: number[] = [];
  for (const p of per) {
    const pts = soundPts(p);
    const h = { x: p.m.heroSpawn.x + 1, y: p.m.heroSpawn.y + 1 };
    const ds = pts.map(q => Math.hypot(q.x - h.x, q.y - h.y)).sort((a, b) => a - b);
    cut.push(Math.max(0, pts.length - N) / Math.max(1, pts.length));
    if (ds.length >= N) dN.push(ds[N - 1]);
    for (let y = 0; y < p.m.height; y += 2) for (let x = 0; x < p.m.width; x += 2) {
      if (!(p.m.reserved[y][x] & RESERVED.PATH)) continue;
      const d2 = pts.map(q => Math.hypot(q.x - x - 0.5, q.y - y - 0.5)).sort((a, b) => a - b);
      if (d2.length >= N) dPath.push(d2[N - 1]);
    }
  }
  L.push(`| ${N} | ${pct(per.filter((_, i) => totals[i] > N).length / per.length, 0)} | ${pct(stat(cut).mean)} | ${fmt(stat(dN).mean)} / ${fmt(stat(dN).p95)} | ${fmt(stat(dPath).mean)} |`);
}

// Sol
const soilPath = Object.fromEntries(SOILS.map(s => [s, [] as number[]]));
const soilAll = Object.fromEntries(SOILS.map(s => [s, [] as number[]]));
for (const { m } of per) {
  const cp = new Map<string, number>(), ca = new Map<string, number>();
  let np = 0, na = 0;
  for (const t of m.tiles.flat()) {
    const s = soilOf(m, t);
    ca.set(s, (ca.get(s) ?? 0) + 1); na++;
    if (m.reserved[t.y][t.x] & RESERVED.PATH) { cp.set(s, (cp.get(s) ?? 0) + 1); np++; }
  }
  for (const s of SOILS) { soilPath[s].push((cp.get(s) ?? 0) / Math.max(1, np)); soilAll[s].push((ca.get(s) ?? 0) / na); }
}
L.push('', '## Sol présumé sous les pas (tuiles du squelette PATH)', '', '| sol | squelette : moy. | squelette : p95 | squelette : max | cartes à 0 | toute la carte : moy. |', '|---|---:|---:|---:|---:|---:|');
for (const s of SOILS) { const a = stat(soilPath[s]); L.push(`| ${s} | ${pct(a.mean)} | ${pct(a.p95)} | ${pct(a.max)} | ${pct(a.zero, 0)} | ${pct(stat(soilAll[s]).mean)} |`); }

L.push('', '## Propositions utilisées par la sonde (à valider)', '');
L.push('**Pièces émettrices** (id ; étiquettes du manifeste) :', '');
for (const [type, ids] of Object.entries(PIECE_EMITTERS)) L.push(`- ${type} : ${ids.map(id => `\`${id}\` (${kitPiece(id)?.tags.join(', ')})`).join(' ; ')}`);
L.push(`- props du semis : ${Object.entries(PROP_EMITTERS).map(([t, ps]) => `${t} ← ${ps.join(', ')}`).join(' ; ')} ; arbres = \`TREE_*\``);
L.push('- Poteaux de porte (d\'après `tools/kit/lib/procgen.mjs`) : pierre = mât à bannière ; palissade = bannière + brasero ; clôture = lanterne sur potence + petite bannière. L\'objectif est le gabarit procédural `semis_objective` (le prop `CAMP_FIRE_SITE` du semis est rendu par ce gabarit, pas par un feu).');
L.push(`- **Exposition au vent** : vent dominant d'ouest (arbitraire) ; une tuile sèche est exposée si son palier est ≥ au 75e centile des paliers secs de la carte et si aucune tuile des ${WIND_FETCH} colonnes à l'ouest (lignes y−1 à y+1) n'a un palier plus haut.`);
L.push('- **Sol présumé**, dans l\'ordre : eau → gué ; lave → anomalie ; lithologie météoritique → verre d\'impact ; volcanique → basalte ; 8-voisine d\'une tuile d\'eau → sable / rive ; `isCliff` → roche ; HIGHLANDS → roche sur granit, terre sinon ; PLAINS → herbe ; FOREST et SWAMP → terre (humus, vase). Les dalles `dgn.floor.path` ne sont pas prises en compte.');
L.push(`- **Types sonores** : ${[...SOUND].join(', ')}. Sources de lumière : ${[...LIGHT].join(', ')}.`);
L.push('', `Durée : ${((Date.now() - t0) / 1000).toFixed(1)} s (dont génération ${genS.toFixed(1)} s).`);
writeReport('ambiance-emitters', L.join('\n') + '\n');
