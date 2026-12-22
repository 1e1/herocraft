/**
 * MAQUETTE caméra — sonde des mesures (sans navigateur ; la projection reproduit Babylon, vérifiée par la page).
 * Usage (racine du dépôt) : npx vite-node tools/camera-demo/probe.ts [--board actuel] [--seeds s1,s46] [--agg 100] [--out tools/probes/reports/explo-camera]
 * Écrit metrics.json et tableau.md : tableau scénario × mode (zoom moyen, réglages par défaut) pour chaque graine,
 * sensibilité des réglages, taille des tuiles, agrégat d'occultation sur s0…s{agg-1}, plateau agrandi (C5).
 * Graines : s1 (graine par défaut de la démo) et s46 (la carte de s0…s99 qui porte le plus de variantes `.tall`,
 * choisie par calcul, avant toute capture).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { MapGenerator } from '../../src/core/generator/map-generator';
import type { BoardPresetName } from '../../src/core/generator/board';
import type { GeneratedMap } from '../../src/core/types';
import { CameraSettings, DEFAULT_SETTINGS, POI_MODES, PolarCamera, ROTATION_MODES, ZOOM_LEVELS, tilePixels } from './polar-camera';
import { SCENARIOS, buildScenario, heroWorld, meanGround, Timeline } from './scenarios';
import { lowerPlacements, occludersOf } from './occlusion-any';
import { measure, simulate, RunMetrics } from './simulate';
import { mirrorMosaic } from './mosaic';

const arg = (n: string) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : undefined; };
const SEEDS = (arg('--seeds') ?? 's1,s46').split(',');
/** Préréglage de plateau du cœur (`src/core/generator/board.ts`) ; défaut `actuel`. */
const BOARD = (arg('--board') ?? 'actuel') as BoardPresetName;
const SEED = SEEDS[0];
const AGG = Number(arg('--agg') ?? 100);
const out = resolve(arg('--out') ?? 'tools/probes/reports/explo-camera');
mkdirSync(out, { recursive: true });

interface Row { map: string; scenario: string; mode: string; poi: string; settings: Partial<CameraSettings>; m: RunMetrics }

function runAll(map: GeneratedMap, label: string, tls: Timeline[], combos: (tl: Timeline) => Partial<CameraSettings>[]): Row[] {
  const occ = occludersOf(map, map.placements, false);
  const occLow = occludersOf(map, lowerPlacements(map.placements), false);
  const occSemis = occludersOf(map, map.placements, true);
  const rows: Row[] = [];
  for (const tl of tls) for (const s of combos(tl)) {
    const steps = simulate(map, tl, s);
    const m = measure(map, tl, steps, occ, occLow, occSemis);
    rows.push({ map: label, scenario: tl.id, mode: s.rotation!, poi: s.poi ?? DEFAULT_SETTINGS.poi, settings: s, m });
  }
  return rows;
}

const t0 = performance.now();
const perSeed = SEEDS.map(seed => {
  const m = MapGenerator.generate({ seed, board: BOARD });
  const t = SCENARIOS.map(id => buildScenario(m, id));
  const rows = runAll(m, seed, t, tl => ROTATION_MODES.flatMap(rotation =>
    (tl.heroes > 1 ? POI_MODES : ['actif' as const]).map(poi => ({ ...DEFAULT_SETTINGS, rotation, poi, zoom: 'moyen' as const }))));
  return { seed, map: m, tls: t, rows, tall: m.placements.filter(p => p.pieceId.endsWith('.tall')).length };
});
const map = perSeed[0].map;
const tls = perSeed[0].tls;

// Sensibilité : zone morte et lissage en mode continu, sur les deux scénarios qui passent près du centre.
const sens = runAll(map, SEED, tls.filter(t => t.id === 'S2' || t.id === 'S4'), tl => [0, 4, 8].flatMap(deadZone => [0.3, 0.6, 1.2].map(smoothTime =>
  ({ ...DEFAULT_SETTINGS, rotation: 'continu' as const, deadZone, smoothTime, poi: tl.heroes > 1 ? 'barycentre' as const : 'actif' as const }))).concat(
  [4, 8].flatMap(deadZone => [30, 45].map(maxAngSpeed => ({ ...DEFAULT_SETTINGS, rotation: 'continu' as const, deadZone, maxAngSpeed, poi: tl.heroes > 1 ? 'barycentre' as const : 'actif' as const })))));

// Agrégat d'occultation : s0…s{AGG-1}, S1 et S3 (un héros), chaque mode, zoom moyen.
const agg: Record<string, { n: number; foot: number; torso: number; footLow: number; torsoLow: number; torsoSemis: number; anyFoot: number; anyTorso: number }> = {};
const aggTall: typeof agg = {};
const occBy = new Map<string, number>();
for (let i = 0; i < AGG; i++) {
  const m = MapGenerator.generate({ seed: `s${i}`, board: BOARD });
  const hasTall = m.placements.some(p => p.pieceId.endsWith('.tall'));
  const rows = runAll(m, `s${i}`, (['S1', 'S3'] as const).map(id => buildScenario(m, id)), () => ROTATION_MODES.map(rotation => ({ ...DEFAULT_SETTINGS, rotation, zoom: 'moyen' as const })));
  for (const r of rows) for (const bucket of hasTall ? [agg, aggTall] : [agg]) {
    const a = (bucket[r.mode] ??= { n: 0, foot: 0, torso: 0, footLow: 0, torsoLow: 0, torsoSemis: 0, anyFoot: 0, anyTorso: 0 });
    a.n++; a.foot += r.m.occFoot; a.torso += r.m.occTorso; a.footLow += r.m.occFootLow; a.torsoLow += r.m.occTorsoLow; a.torsoSemis += r.m.occTorsoSemis;
    a.anyFoot += +(r.m.occFoot > 0); a.anyTorso += +(r.m.occTorso > 0);
  }
  for (const r of rows) if (r.m.topFoot) occBy.set(`${r.mode}:${r.m.topFoot}`, (occBy.get(`${r.mode}:${r.m.topFoot}`) ?? 0) + 1);
  if (i % 10 === 9) await new Promise(r => setTimeout(r, 0));
}

// Taille d'une tuile à l'écran, 1920×1080, par zoom (vue de départ de S1, mode fixe et continu).
const tilePx: Record<string, Record<string, number>> = {};
for (const zoom of ZOOM_LEVELS) {
  tilePx[zoom] = {};
  for (const rotation of ['fixe', 'continu'] as const) {
    const cam = new PolarCamera({ width: map.width, height: map.height, groundY: meanGround(map) }, { rotation, zoom });
    const pose = cam.reset({ heroes: [heroWorld(map, tls[0].frames[0].pos[0])], active: 0, leader: 0 });
    tilePx[zoom][rotation] = +tilePixels(pose).toFixed(1);
    tilePx[zoom][`${rotation}_radius`] = +pose.radius.toFixed(1);
  }
}

// C5 : la même chose sur un plateau agrandi (mosaïque 2×2 en miroir), mode continu et crans de 90°.
const big = mirrorMosaic(map);
const bigTls = SCENARIOS.map(id => buildScenario(big, id));
const bigRows = runAll(big, `${SEED}-mosaique-${big.width}x${big.height}`, bigTls, tl => (['fixe', 'continu', 'cran90'] as const).map(rotation =>
  ({ ...DEFAULT_SETTINGS, rotation, zoom: 'moyen' as const, poi: tl.heroes > 1 ? 'bary-dezoom' as const : 'actif' as const })));
const bigEntier: Record<string, number> = {};
for (const rotation of ['fixe', 'continu'] as const) {
  const cam = new PolarCamera({ width: big.width, height: big.height, groundY: meanGround(big) }, { rotation, zoom: 'entier' });
  const pose = cam.reset({ heroes: [heroWorld(big, bigTls[0].frames[0].pos[0])], active: 0, leader: 0 });
  bigEntier[`${rotation}_radius`] = +pose.radius.toFixed(1);
  bigEntier[`${rotation}_tilePx`] = +tilePixels(pose).toFixed(1);
}

const f1 = (x: number) => x.toFixed(1), f0 = (x: number) => x.toFixed(0), p = (x: number) => `${Math.round(x * 100)} %`;
function table(rows: Row[], extra = false): string {
  const head = `| carte | scén. | mode | PI | durée (s) | rotation totale (°) | v. ang. max (°/s) | v. ang. p95 (°/s) | rot. brusques | chgts de cran | glissement max (t/s) | héros à l'écran | occ. pied | occ. torse | occ. pied sans .tall | occ. torse sans .tall | occ. torse + semis | pièce en cause (pied / torse) |${extra ? ' zone morte | lissage |' : ''}`;
  const sep = '|' + head.split('|').slice(1, -1).map(() => '---').join('|') + '|';
  const lines = rows.map(r => {
    const m = r.m;
    return `| ${r.map} | ${r.scenario} | ${r.mode} | ${r.poi} | ${f0(m.durationS)} | ${f0(m.totalRotationDeg)} | ${f0(m.maxAngSpeed)} | ${f0(m.p95AngSpeed)} | ${m.abruptRotations} | ${r.mode.startsWith('cran') ? m.cranChanges : '–'} | ${f1(m.maxSlideSpeed)} | ${m.heroOnScreen.map(p).join(' / ')} | ${p(m.occFoot)} | ${p(m.occTorso)} | ${p(m.occFootLow)} | ${p(m.occTorsoLow)} | ${p(m.occTorsoSemis)} | ${m.topFoot ?? '–'} / ${m.topTorso ?? '–'} |${extra ? ` ${r.settings.deadZone} | ${r.settings.smoothTime} |` : ''}`;
  });
  return [head, sep, ...lines].join('\n');
}

const aggTable = (b: typeof agg) => ['| mode | parcours | occ. pied (moy.) | occ. torse (moy.) | occ. pied sans .tall | occ. torse sans .tall | occ. torse + semis | parcours avec pied caché ≥ 1 image | parcours avec torse caché ≥ 1 image |', '|---|---|---|---|---|---|---|---|---|',
  ...ROTATION_MODES.filter(m => b[m]).map(m => { const a = b[m]; return `| ${m} | ${a.n} | ${p(a.foot / a.n)} | ${p(a.torso / a.n)} | ${p(a.footLow / a.n)} | ${p(a.torsoLow / a.n)} | ${p(a.torsoSemis / a.n)} | ${a.anyFoot} | ${a.anyTorso} |`; })].join('\n');
const md = [
  `# Tableaux scénario × mode (zoom moyen, réglages par défaut sauf mention)`,
  '', `Généré par \`npx vite-node tools/camera-demo/probe.ts\`. Réglages par défaut : ${JSON.stringify(DEFAULT_SETTINGS)}.`,
  'Colonnes « occ. » : part des images où au moins un héros a une pièce > 1,2 entre lui et la caméra ; « pied » = ombre VIS-1 généralisée à la direction du moment (une tuile du héros dans l\'ombre), « torse » = rayon caméra → héros à 1,5 de haut. Héros à l\'écran : pied ET tête dans le cadre 16:9.', '',
  ...perSeed.flatMap(ps => [`## Graine ${ps.seed} (${ps.map.placements.length} poses, dont ${ps.tall} variantes .tall)`, '',
    ...ps.tls.map(t => `- ${t.id} : ${t.notes.join(' ; ')} ; distance minimale au centre ${t.minCenterDist.toFixed(1)} tuiles`), '',
    table(ps.rows), '']),
  `## Occultation agrégée sur s0…s${AGG - 1} (S1 et S3, un héros, zoom moyen)`, '', aggTable(agg), '',
  `Sous-ensemble des cartes qui portent au moins une variante .tall :`, '', aggTable(aggTall), '',
  'Pièces le plus souvent en cause (pied, nombre de parcours où elles sont premières) : ' + [...occBy.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, v]) => `${k} (${v})`).join(', '), '',
  '## Sensibilité (mode continu) : zone morte (tuiles) × durée de lissage (s)', '', table(sens, true), '',
  '## Taille d\'une tuile à l\'écran (1920×1080, pixels)', '',
  '| zoom | fixe | continu | rayon (fixe) | rayon (continu) |', '|---|---|---|---|---|',
  ...ZOOM_LEVELS.map(z => `| ${z} | ${tilePx[z].fixe} | ${tilePx[z].continu} | ${tilePx[z].fixe_radius} | ${tilePx[z].continu_radius} |`), '',
  `## C5 — plateau agrandi ${big.width}×${big.height} (mosaïque en miroir de ${SEED})`, '',
  `Zoom « entier » : ${JSON.stringify(bigEntier)}`, '',
  ...bigTls.map(t => `- ${t.id} : ${t.notes.join(' ; ')} ; distance minimale au centre ${t.minCenterDist.toFixed(1)} tuiles`), '',
  table(bigRows), ''
].join('\n');

writeFileSync(join(out, 'tableau.md'), md);
writeFileSync(join(out, 'metrics.json'), JSON.stringify({
  seeds: SEEDS, board: { width: map.width, height: map.height }, defaults: DEFAULT_SETTINGS,
  scenarios: tls.map(t => ({ id: t.id, heroes: t.heroes, frames: t.frames.length, minCenterDist: t.minCenterDist, notes: t.notes })),
  runs: perSeed.flatMap(ps => ps.rows), sensitivity: sens, tilePx, occlusionAggregate: { seeds: AGG, all: agg, withTall: aggTall, topFoot: Object.fromEntries(occBy) },
  enlarged: { board: { width: big.width, height: big.height }, entier: bigEntier, scenarios: bigTls.map(t => ({ id: t.id, frames: t.frames.length, minCenterDist: t.minCenterDist, notes: t.notes })), runs: bigRows }
}, null, 1) + '\n');
console.log(md);
console.log(`terminé en ${((performance.now() - t0) / 1000).toFixed(1)} s`);
