/**
 * Mesures du plateau par défaut (`large` 72×40) sur 30 graines, sous Node : temps de génération, triangles du
 * terrain (mode terrasses, vrai `TerrainMeshBuilder` sur NullEngine), budget du kit et du semis (`legacyBudget` :
 * maillages sources, gabarits procéduraux, triangles). Le nombre réel de draw calls se mesure dans le navigateur
 * (`tools/probes/integration-large-capture.ts`).
 *
 * Usage (racine du dépôt) : npx vite-node tools/probes/integration-large-measure.ts
 * Écrit tools/probes/reports/integration-large/mesures.json et mesures.md.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { MapGenerator } from '../../src/core/generator/map-generator';
import { legacyBudget } from '../../src/core/dressing/legacy-props';
import { DEFAULT_SURFACE_OPTIONS } from '../../src/core/terrain/surface';
import { TerrainMeshBuilder } from '../../src/renderer/terrain-mesh';

const SEEDS = Array.from({ length: 30 }, (_, i) => `s${i}`);
const BUDGET = { terrain: 10_000, kitSemis: 45_000, drawCalls: 60 };
const out = resolve('tools/probes/reports/integration-large');
mkdirSync(out, { recursive: true });

const engine = new NullEngine();
const rows: { seed: string; width: number; height: number; genMs: number; terrainTris: number; kitSources: number; procedural: number; kitSemisTris: number; placements: number; semis: number }[] = [];
// Échauffement (compilation JIT) : la première génération n'est pas comptée.
MapGenerator.generate({ seed: 'warmup' });
for (const seed of SEEDS) {
  const t = performance.now();
  const m = MapGenerator.generate({ seed });
  const genMs = performance.now() - t;
  const scene = new Scene(engine);
  const mesh = TerrainMeshBuilder.createTerrainMesh(scene, m, 'BOTW_DIORAMA', { ...DEFAULT_SURFACE_OPTIONS }); // [SPEC-RND-004] relief par défaut (organique)
  const terrainTris = mesh.getIndices()!.length / 3;
  scene.dispose();
  const b = legacyBudget(m);
  rows.push({ seed, width: m.width, height: m.height, genMs, terrainTris, kitSources: b.kitSourceMeshes, procedural: b.proceduralSources, kitSemisTris: b.triangles, placements: m.placements.length, semis: b.semisInstances });
}
engine.dispose();

const stat = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return { min: s[0], mean: s.reduce((a, b) => a + b, 0) / s.length, p95: s[Math.min(s.length - 1, Math.ceil(0.95 * s.length) - 1)], max: s[s.length - 1] };
};
const summary = {
  genMs: stat(rows.map(r => r.genMs)),
  terrainTris: stat(rows.map(r => r.terrainTris)),
  kitSources: stat(rows.map(r => r.kitSources)),
  procedural: stat(rows.map(r => r.procedural)),
  kitSemisTris: stat(rows.map(r => r.kitSemisTris)),
  /** Estimation hors navigateur : terrain (1) + maillages sources du kit + gabarits procéduraux. */
  drawCallsEstimate: stat(rows.map(r => 1 + r.kitSources + r.procedural))
};
writeFileSync(join(out, 'mesures.json'), JSON.stringify({ seeds: SEEDS, budget: BUDGET, summary, rows }, null, 1));
const f = (n: number, d = 0) => n.toFixed(d);
const line = (label: string, s: ReturnType<typeof stat>, d: number, budget?: number) =>
  `| ${label} | ${f(s.min, d)} | ${f(s.mean, d)} | ${f(s.p95, d)} | ${f(s.max, d)} | ${budget ?? '–'} | ${budget === undefined ? '–' : s.max <= budget ? 'tenu' : 'DÉPASSÉ'} |`;
const md = [
  '# Mesures du plateau par défaut (72×40), 30 graines (s0…s29), sous Node',
  '',
  'Sonde rejouable : `npx vite-node tools/probes/integration-large-measure.ts`. Temps mesurés sur une machine partagée et chargée : indicatifs.',
  '',
  '| mesure | min | moyenne | p95 | max | budget | max vs budget |',
  '|---|---|---|---|---|---|---|',
  line('temps de génération (ms)', summary.genMs, 0),
  line('triangles du terrain (terrasses)', summary.terrainTris, 0, BUDGET.terrain),
  line('triangles kit + semis', summary.kitSemisTris, 0, BUDGET.kitSemis),
  line('maillages sources du kit', summary.kitSources, 0),
  line('gabarits procéduraux du semis', summary.procedural, 0),
  line('draw calls estimés (1 + sources + gabarits)', summary.drawCallsEstimate, 0, BUDGET.drawCalls),
  ''
].join('\n');
writeFileSync(join(out, 'mesures.md'), md);
console.log(md);
