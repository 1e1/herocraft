/**
 * MAQUETTE mouvement — effet de la vitesse du héros sur la maquette de caméra (tools/camera-demo, importée sans
 * modification). Les scénarios S2 et S4 y sont construits à 110 ms par pas ; faute de paramètre de vitesse, on
 * en extrait les chemins d'ancres et on les rejoue avec le modèle de déplacement (`movement-model.ts`),
 * pauses inchangées (0,5 s au départ, 0,3 s entre deux tours de S4, 1 s à la fin).
 *
 * Usage (racine du dépôt) : npx vite-node tools/move-demo/probe-camera.ts [--seeds s1,…] [--out <dossier>]
 * Graines par défaut : s1…s20, plateau `large`, zoom moyen, réglages par défaut de la caméra. Écrit camera.md / camera.json.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { MapGenerator } from '../../src/core/generator/map-generator';
import { CameraSettings, DEFAULT_SETTINGS, onScreen } from '../camera-demo/polar-camera';
import { buildScenario } from '../camera-demo/scenarios';
import { lowerPlacements, occludersOf } from '../camera-demo/occlusion-any';
import { measure, simulate, RunMetrics } from '../camera-demo/simulate';
import { DEFAULT_PARAMS, MovementParams } from '../../src/core/movement/movement-model';
import { retime } from './retime';

const arg = (n: string) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : undefined; };
const SEEDS = (arg('--seeds') ?? Array.from({ length: 20 }, (_, i) => `s${i + 1}`).join(',')).split(',');
const OUT = resolve(arg('--out') ?? 'tools/probes/reports/explo-mouvement');
mkdirSync(OUT, { recursive: true });

interface Variant { label: string; params: MovementParams | null }
const VARIANTS: Variant[] = [
  { label: 'actuel (110 ms/pas)', params: null },
  { label: 'modèle 9,1 t/s', params: { ...DEFAULT_PARAMS, baseSpeed: 9.1 } },
  { label: 'modèle 4 t/s', params: { ...DEFAULT_PARAMS, baseSpeed: 4 } },
  { label: 'modèle 3 t/s', params: { ...DEFAULT_PARAMS, baseSpeed: 3 } }
];
const RUNS: { id: 'S2' | 'S4'; mode: 'fixe' | 'continu'; poi: CameraSettings['poi'] }[] = [
  { id: 'S2', mode: 'fixe', poi: 'actif' }, { id: 'S2', mode: 'continu', poi: 'actif' },
  { id: 'S4', mode: 'fixe', poi: 'barycentre' }, { id: 'S4', mode: 'continu', poi: 'barycentre' },
  { id: 'S4', mode: 'fixe', poi: 'bary-dezoom' }, { id: 'S4', mode: 'continu', poi: 'bary-dezoom' }
];

interface Row { seed: string; variant: string; run: string; m: RunMetrics; lagP95: number; lagMax: number; activeOff: number }
const rows: Row[] = [];
const t0 = performance.now();
for (const seed of SEEDS) {
  const map = MapGenerator.generate({ seed, board: 'large' });
  const occ = occludersOf(map, map.placements, false), occLow = occludersOf(map, lowerPlacements(map.placements), false), occSemis = occludersOf(map, map.placements, true);
  const base = { S2: buildScenario(map, 'S2'), S4: buildScenario(map, 'S4') };
  for (const v of VARIANTS) {
    const tls = { S2: retime(map, base.S2, v.params), S4: retime(map, base.S4, v.params) };
    for (const r of RUNS) {
      const tl = tls[r.id];
      const steps = simulate(map, tl, { ...DEFAULT_SETTINGS, rotation: r.mode, poi: r.poi, zoom: 'moyen' });
      const m = measure(map, tl, steps, occ, occLow, occSemis);
      // retard du cadrage : distance horizontale cible caméra → héros actif ; part du temps où l'actif sort du cadre
      const lags = steps.map((s, f) => { const h = s.input.heroes[tl.frames[f].active]; return Math.hypot(h.x - s.pose.target.x, h.z - s.pose.target.z); });
      const off = steps.filter((s, f) => { const h = s.input.heroes[tl.frames[f].active]; return !(onScreen(s.pose, h) && onScreen(s.pose, { x: h.x, y: h.y + 2.5, z: h.z })); }).length / steps.length;
      const sorted = [...lags].sort((a, b) => a - b);
      rows.push({ seed, variant: v.label, run: `${r.id} ${r.mode} ${r.poi}`, m, lagP95: sorted[Math.floor(0.95 * (sorted.length - 1))], lagMax: sorted[sorted.length - 1], activeOff: off });
    }
  }
  console.log(seed, ((performance.now() - t0) / 1000).toFixed(1), 's');
  await new Promise(r => setTimeout(r, 0));
}

const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
const f0 = (x: number) => x.toFixed(0), f1 = (x: number) => x.toFixed(1), pc = (x: number) => `${(x * 100).toFixed(1)} %`;
const lines = RUNS.flatMap(r => VARIANTS.map(v => {
  const rs = rows.filter(x => x.variant === v.label && x.run === `${r.id} ${r.mode} ${r.poi}`);
  return `| ${r.id} ${r.mode} ${r.poi} | ${v.label} | ${f1(mean(rs.map(x => x.m.durationS)))} | ${f0(mean(rs.map(x => x.m.totalRotationDeg)))} | ${rs.reduce((a, x) => a + x.m.abruptRotations, 0)} | ${f0(mean(rs.map(x => x.m.p95AngSpeed)))} | ${f1(mean(rs.map(x => x.m.maxSlideSpeed)))} | ${f1(mean(rs.map(x => x.lagP95)))} | ${f1(Math.max(...rs.map(x => x.lagMax)))} | ${pc(mean(rs.map(x => x.activeOff)))} | ${pc(mean(rs.map(x => Math.min(...x.m.heroOnScreen))))} | ${pc(mean(rs.map(x => x.m.occTorso)))} | ${pc(mean(rs.map(x => x.m.deadZoneShare)))} |`;
}));
const md = [
  `# Effet de la vitesse du héros sur la caméra — plateau \`large\`, graines ${SEEDS[0]}…${SEEDS[SEEDS.length - 1]}, zoom moyen`, '',
  'Généré par `npx vite-node tools/move-demo/probe-camera.ts`. Code de `tools/camera-demo/` importé sans modification ; chemins des scénarios rejoués par le modèle (`retime`).', '',
  'Colonnes : moyennes sur les graines (rotations brusques : total). « Retard » = distance horizontale entre la cible de la caméra et le héros actif (tuiles). « Actif hors cadre » : pied ou tête du héros actif hors du cadre 16:9.', '',
  '| scénario, mode, PI | héros | durée (s) | rotation totale (°) | rot. brusques | v. ang. p95 (°/s) | glissement max (t/s) | retard p95 | retard max | actif hors cadre | héros le moins vu | torse caché | zone morte |',
  '|---|---|---|---|---|---|---|---|---|---|---|---|---|', ...lines, ''
].join('\n');
writeFileSync(join(OUT, 'camera.md'), md);
writeFileSync(join(OUT, 'camera.json'), JSON.stringify({ seeds: SEEDS, variants: VARIANTS.map(v => v.label), rows: rows.map(r => ({ ...r, m: { ...r.m } })) }, null, 1) + '\n');
console.log(md);
console.log(`terminé en ${((performance.now() - t0) / 1000).toFixed(1)} s`);
