/**
 * MAQUETTE caméra — essai croisé avec les plateaux du cœur (`src/core/generator/board.ts`).
 * Usage (racine du dépôt) :
 *   npx vite-node tools/camera-demo/compare-boards.ts [--boards actuel,large,carre,grandCarre] [--seeds s1,s2,s3,s4,s5] [--out tools/probes/reports/explo-camera]
 * Mêmes scénarios S1 à S4, modes fixe / continu / cran90 / cran60, réglages par défaut (zoom moyen, zone morte 4 tuiles).
 * S4 est mesuré avec le barycentre et le barycentre + dézoom. Écrit comparatif.md et metrics-plateaux.json.
 * Graines choisies avant tout résultat : s1…s5.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { MapGenerator } from '../../src/core/generator/map-generator';
import type { BoardPresetName } from '../../src/core/generator/board';
import { CameraSettings, DEFAULT_SETTINGS, PolarCamera, RotationMode, ZOOM_LEVELS, tilePixels } from './polar-camera';
import { SCENARIOS, buildScenario, heroWorld, meanGround } from './scenarios';
import { lowerPlacements, occludersOf } from './occlusion-any';
import { measure, simulate, RunMetrics } from './simulate';

const arg = (n: string) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : undefined; };
const BOARDS = (arg('--boards') ?? 'actuel,large,carre,grandCarre').split(',') as BoardPresetName[];
const SEEDS = (arg('--seeds') ?? 's1,s2,s3,s4,s5').split(',');
const out = resolve(arg('--out') ?? 'tools/probes/reports/explo-camera');
mkdirSync(out, { recursive: true });
const MODES: RotationMode[] = ['fixe', 'continu', 'cran90', 'cran60'];

interface Row { board: string; seed: string; scenario: string; mode: string; poi: string; m: RunMetrics; minCenterDist: number }
const rows: Row[] = [];
const tile: Record<string, Record<string, number[]>> = {};
const dims: Record<string, string> = {};
const t0 = performance.now();
for (const board of BOARDS) {
  tile[board] = {};
  for (const seed of SEEDS) {
    const map = MapGenerator.generate({ seed, board });
    dims[board] = `${map.width}×${map.height}`;
    const occ = occludersOf(map, map.placements, false), occLow = occludersOf(map, lowerPlacements(map.placements), false), occSemis = occludersOf(map, map.placements, true);
    for (const id of SCENARIOS) {
      const tl = buildScenario(map, id);
      for (const mode of MODES) for (const poi of tl.heroes > 1 ? (['barycentre', 'bary-dezoom'] as const) : (['actif'] as const)) {
        const s: Partial<CameraSettings> = { ...DEFAULT_SETTINGS, rotation: mode, poi, zoom: 'moyen' };
        const m = measure(map, tl, simulate(map, tl, s), occ, occLow, occSemis);
        rows.push({ board, seed, scenario: id, mode, poi, m, minCenterDist: tl.minCenterDist });
      }
      if (id === 'S1') for (const zoom of ZOOM_LEVELS) for (const rotation of ['fixe', 'continu'] as const) {
        const cam = new PolarCamera({ width: map.width, height: map.height, groundY: meanGround(map) }, { rotation, zoom });
        const pose = cam.reset({ heroes: [heroWorld(map, tl.frames[Math.floor(tl.frames.length / 2)].pos[0])], active: 0, leader: 0 });
        (tile[board][`${zoom}-${rotation}`] ??= []).push(tilePixels(pose));
      }
    }
    console.log(board, seed, ((performance.now() - t0) / 1000).toFixed(1), 's');
    await new Promise(r => setTimeout(r, 0));
  }
}

const sel = (b: string, f: (r: Row) => boolean) => rows.filter(r => r.board === b && f(r));
const mean = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN);
const f0 = (x: number) => (Number.isFinite(x) ? x.toFixed(0) : '–');
const f1 = (x: number) => (Number.isFinite(x) ? x.toFixed(1) : '–');
const pc = (x: number) => (Number.isFinite(x) ? `${Math.round(x * 100)} %` : '–');
const worst = (r: Row) => Math.min(...r.m.heroOnScreen);

type Line = [string, (b: string) => string];
const lines: Line[] = [
  ['dimensions', b => dims[b]],
  ['S2 : distance minimale au centre (tuiles), moy.', b => f1(mean(sel(b, r => r.scenario === 'S2' && r.mode === 'fixe').map(r => r.minCenterDist)))],
  ...(['continu', 'cran90', 'cran60'] as const).flatMap(mode => [
    [`S2 ${mode} : rotation totale (°), moy. [min–max]`, (b: string) => { const v = sel(b, r => r.scenario === 'S2' && r.mode === mode).map(r => r.m.totalRotationDeg); return `${f0(mean(v))} [${f0(Math.min(...v))}–${f0(Math.max(...v))}]`; }] as Line,
    [`S2 ${mode} : rotations brusques, total sur ${SEEDS.length} graines`, (b: string) => f0(sel(b, r => r.scenario === 'S2' && r.mode === mode).reduce((a, r) => a + r.m.abruptRotations, 0))] as Line
  ]),
  ...(['continu', 'cran90', 'cran60'] as const).flatMap(mode => [
    [`S4 ${mode} (barycentre) : rotation totale (°), moy.`, (b: string) => f0(mean(sel(b, r => r.scenario === 'S4' && r.mode === mode && r.poi === 'barycentre').map(r => r.m.totalRotationDeg)))] as Line,
    [`S4 ${mode} (barycentre) : rotations brusques, total`, (b: string) => f0(sel(b, r => r.scenario === 'S4' && r.mode === mode && r.poi === 'barycentre').reduce((a, r) => a + r.m.abruptRotations, 0))] as Line
  ]),
  ...MODES.flatMap(mode => (['barycentre', 'bary-dezoom'] as const).map(poi =>
    [`S4 ${mode} ${poi} : héros le moins vu, part à l'écran moy. [pire graine]`, (b: string) => { const v = sel(b, r => r.scenario === 'S4' && r.mode === mode && r.poi === poi).map(worst); return `${pc(mean(v))} [${pc(Math.min(...v))}]`; }] as Line)),
  ...MODES.map(mode => [`S4 ${mode} bary-dezoom : tuile à l'écran au plus petit (px, 1080p), moy. [pire]`, (b: string) => { const v = sel(b, r => r.scenario === 'S4' && r.mode === mode && r.poi === 'bary-dezoom').map(r => r.m.tilePx.min); return `${f0(mean(v))} [${f0(Math.min(...v))}]`; }] as Line),
  ...MODES.map(mode => [`occultation pied / torse, ${mode} (S1–S4, moy.)`, (b: string) => { const v = sel(b, r => r.mode === mode && r.poi !== 'bary-dezoom'); return `${pc(mean(v.map(r => r.m.occFoot)))} / ${pc(mean(v.map(r => r.m.occTorso)))}`; }] as Line),
  ...MODES.filter(m => m !== 'fixe').map(mode => [`occultation pied / torse sans .tall, ${mode}`, (b: string) => { const v = sel(b, r => r.mode === mode && r.poi !== 'bary-dezoom'); return `${pc(mean(v.map(r => r.m.occFootLow)))} / ${pc(mean(v.map(r => r.m.occTorsoLow)))}`; }] as Line),
  ...ZOOM_LEVELS.map(z => [`tuile à l'écran, zoom ${z} (px, fixe / continu)`, (b: string) => `${f0(mean(tile[b][`${z}-fixe`]))} / ${f0(mean(tile[b][`${z}-continu`]))}`] as Line),
  ...(['S1', 'S2', 'S3', 'S4'] as const).map(id => [`${id} : distance moyenne action–centre (tuiles)${id === 'S4' ? ' (barycentre)' : ''}`, (b: string) => f1(mean(sel(b, r => r.scenario === id && r.mode === 'continu' && r.poi !== 'bary-dezoom').map(r => r.m.meanCenterDist)))] as Line),
  ['S1–S3 : part du temps dans la zone morte (< 4 tuiles du centre, angle gelé), continu', b => pc(mean(sel(b, r => r.scenario !== 'S4' && r.mode === 'continu').map(r => r.m.deadZoneShare)))],
  ['S4 barycentre : part du temps gelé dans la zone morte, continu', b => pc(mean(sel(b, r => r.scenario === 'S4' && r.mode === 'continu' && r.poi === 'barycentre').map(r => r.m.deadZoneShare)))],
  ['S1–S4 continu : v. ang. p95 (°/s), moy.', b => f0(mean(sel(b, r => r.mode === 'continu' && r.poi !== 'bary-dezoom').map(r => r.m.p95AngSpeed)))],
  ['S1–S4 : héros le moins vu, fixe vs continu (zoom moyen, PI par défaut / barycentre)', b => `${pc(mean(sel(b, r => r.mode === 'fixe' && r.poi !== 'bary-dezoom').map(worst)))} / ${pc(mean(sel(b, r => r.mode === 'continu' && r.poi !== 'bary-dezoom').map(worst)))}`]
];

const md = [
  `# Essai croisé caméra × plateaux (graines ${SEEDS.join(', ')}, zoom moyen, réglages par défaut)`, '',
  `Généré par \`npx vite-node tools/camera-demo/compare-boards.ts\`. Réglages : ${JSON.stringify(DEFAULT_SETTINGS)} ; S4 en barycentre et barycentre + dézoom.`,
  'Zone morte gardée en tuiles (4) sur tous les plateaux : le disque où la caméra ne peut plus suivre dépend de la vitesse du héros et du plafond angulaire (v / ω_max ≈ 5,7 tuiles à 90°/s), pas de la taille du plateau.', '',
  `| mesure | ${BOARDS.map(b => `\`${b}\``).join(' | ')} |`, `|---|${BOARDS.map(() => '---').join('|')}|`,
  ...lines.map(([label, f]) => `| ${label} | ${BOARDS.map(f).join(' | ')} |`), ''
].join('\n');
writeFileSync(join(out, 'comparatif.md'), md);
writeFileSync(join(out, 'metrics-plateaux.json'), JSON.stringify({ boards: BOARDS, seeds: SEEDS, defaults: DEFAULT_SETTINGS, dims, tilePx: tile, runs: rows }, null, 1) + '\n');
console.log(md);
console.log(`terminé en ${((performance.now() - t0) / 1000).toFixed(1)} s`);
