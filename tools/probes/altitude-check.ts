/**
 * SONDE H2 — refait la mesure R1 (joints-baseline) avec les VRAIES fonctions :
 * `surface.ts` du cœur et les renderers Babylon sous NullEngine (aucune formule recopiée).
 *
 * Exécution : npx vite-node tools/probes/altitude-check.ts
 *
 * - Objet d'une tuile : écart = minY(boîte englobante monde de la hiérarchie) − surfaceY(centre de la tuile)
 *   + profondeur d'enfoncement déclarée (PROP_SINK_DEPTH).
 * - Objet multi-tuiles : enterré si minY < max(tileTopY de l'empreinte) − 0,05 ;
 *   flottement résiduel = minY − min(tileTopY de l'empreinte) (relief sous l'empreinte, à terrasser plus tard).
 *   Colonne informative : pire écart à surfaceY échantillonnée (7×7 points intérieurs) sur toute l'emprise de l'empreinte.
 */
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { MapGenerator } from '../../src/core/generator/map-generator';
import { STRUCTURE_CATALOG } from '../../src/core/construction/building-system';
import { GeneratedMap, PlacedBuilding, StructureType } from '../../src/core/types';
import {
  DEFAULT_TERRACE_STEPS,
  SurfaceOptions,
  footprintBaseY,
  surfaceY,
  tileTopY,
  tileToWorld
} from '../../src/core/terrain/surface';
import { TerrainMeshBuilder } from '../../src/renderer/terrain-mesh';
import { PROP_SINK_DEPTH, PropMeshMetadata, PropsRenderer } from '../../src/renderer/props-mesh';
import { BuildingRenderer } from '../../src/renderer/building-renderer';

const T0 = performance.now();
const SEEDS = Array.from({ length: 200 }, (_, i) => `s${i}`);
const TOL = 0.05;
const MODES: [string, SurfaceOptions][] = [
  ['organique', { terraceMode: false, terraceSteps: DEFAULT_TERRACE_STEPS }],
  ['terrasses', { terraceMode: true, terraceSteps: DEFAULT_TERRACE_STEPS }]
];

const engine = new NullEngine();
const maps: GeneratedMap[] = SEEDS.map(seed => MapGenerator.generate({ seed }));

function minY(mesh: AbstractMesh): number {
  mesh.computeWorldMatrix(true);
  for (const d of mesh.getChildMeshes(false)) d.computeWorldMatrix(true);
  return mesh.getHierarchyBoundingVectors(true).min.y;
}

interface Sample { v: number; where: string }
const q = (s: number[], p: number) => (s.length ? s[Math.floor(p * (s.length - 1))] : NaN);
const f3 = (v: number) => (Number.isFinite(v) ? v.toFixed(3) : '—');
const pct = (n: number, d: number) => (d ? `${((100 * n) / d).toFixed(1)} %` : '—');

const singleRows: string[] = [];
const multiRows: string[] = [];
const triangles: Record<string, number[]> = {};

function singleRow(mode: string, label: string, samples: Sample[]): void {
  const v = samples.map(s => s.v).sort((a, b) => a - b);
  const flo = v.filter(x => x > TOL).length;
  const bur = v.filter(x => x < -TOL).length;
  const worst = samples.reduce((a, b) => (Math.abs(b.v) > Math.abs(a.v) ? b : a), samples[0]);
  singleRows.push(`| ${mode} | ${label} | ${v.length} | ${f3(v.reduce((a, b) => a + b, 0) / v.length)} | ${f3(v[0])} | ${f3(v[v.length - 1])} | ${pct(flo, v.length)} | ${pct(bur, v.length)} | ${f3(worst.v)} @ ${worst.where} |`);
}

interface Multi { buried: number; float: number; worstSurface: number; where: string }
function multiRow(mode: string, label: string, s: Multi[]): void {
  const fl = s.map(x => x.float).sort((a, b) => a - b);
  const bu = s.map(x => x.buried).sort((a, b) => a - b);
  const ws = s.map(x => x.worstSurface).sort((a, b) => a - b);
  const nBur = bu.filter(x => x < -TOL).length;
  const nFlo = fl.filter(x => x > TOL).length;
  const worst = s.reduce((a, b) => (b.float > a.float ? b : a), s[0]);
  multiRows.push(`| ${mode} | ${label} | ${s.length} | ${pct(nBur, s.length)} | ${f3(bu[0])} | ${f3(fl.reduce((a, b) => a + b, 0) / fl.length)} / ${f3(q(fl, 0.5))} / ${f3(q(fl, 0.95))} / ${f3(fl[fl.length - 1])} | ${pct(nFlo, s.length)} | ${f3(ws[0])} | ${f3(worst.float)} @ ${worst.where} |`);
}

function measureMulti(m: GeneratedMap, mesh: AbstractMesh, x: number, y: number, w: number, h: number, opts: SurfaceOptions, where: string): Multi {
  const bottom = minY(mesh);
  let lo = Infinity;
  for (let dy = 0; dy < h; dy++) for (let dx = 0; dx < w; dx++) lo = Math.min(lo, tileTopY(m, x + dx, y + dy, opts));
  const hi = footprintBaseY(m, x, y, w, h, opts);
  // surfaceY sur toute l'emprise [x − 0,5 ; x + w − 0,5] (informatif)
  let worstSurface = Infinity;
  for (let j = 0; j < 7; j++) {
    for (let i = 0; i < 7; i++) {
      const p = tileToWorld(m, x - 0.5 + (w * (i + 0.5)) / 7, y - 0.5 + (h * (j + 0.5)) / 7);
      worstSurface = Math.min(worstSurface, bottom - surfaceY(m, p.x, p.z, opts));
    }
  }
  return { buried: bottom - hi, float: bottom - lo, worstSurface, where };
}

for (const [mode, opts] of MODES) {
  const props: Sample[] = [];
  const sunk: Sample[] = [];
  const hero: Multi[] = [];
  const marker: Multi[] = [];
  const built: Record<string, Multi[]> = {};
  const ghosts: Multi[] = [];
  triangles[mode] = [];

  for (const m of maps) {
    const scene = new Scene(engine);

    const terrain = TerrainMeshBuilder.createTerrainMesh(scene, m, 'BOTW_DIORAMA', opts);
    triangles[mode].push(terrain.getTotalIndices() / 3);

    const pr = new PropsRenderer(scene);
    pr.setSurfaceOptions(opts);
    pr.renderProps(m);
    for (const mesh of pr.getPropMeshes()) {
      const meta = mesh.metadata as PropMeshMetadata;
      const where = `${m.seed} (${meta.tileX},${meta.tileY}) ${meta.prop}`;
      if (meta.footprint) {
        const f = meta.footprint;
        marker.push(measureMulti(m, mesh, f.x, f.y, f.w, f.h, opts, where));
        continue;
      }
      const c = tileToWorld(m, meta.tileX, meta.tileY);
      const sink = PROP_SINK_DEPTH[meta.prop] ?? 0;
      const d = minY(mesh) - surfaceY(m, c.x, c.z, opts);
      props.push({ v: d + sink, where });
      if (sink > 0) sunk.push({ v: d, where });
    }

    const pawn = pr.renderHeroPawn(m.heroSpawn.x, m.heroSpawn.y, m);
    hero.push(measureMulti(m, pawn, m.heroSpawn.x, m.heroSpawn.y, 2, 2, opts, `${m.seed} spawn (${m.heroSpawn.x},${m.heroSpawn.y})`));

    const br = new BuildingRenderer(scene);
    br.setSurfaceOptions(opts);
    for (const type of Object.keys(STRUCTURE_CATALOG) as StructureType[]) {
      const def = STRUCTURE_CATALOG[type];
      // posé sur l'objectif (là où l'on bâtit), sans modifier la carte
      const x = Math.min(m.objective.x, m.width - def.width);
      const y = Math.min(m.objective.y, m.height - def.height);
      const b: PlacedBuilding = { id: `${type}_probe`, type, x, y, width: def.width, height: def.height };
      const root = br.renderBuilding(b, m);
      (built[type] ??= []).push(measureMulti(m, root, x, y, def.width, def.height, opts, `${m.seed} ${type} (${x},${y})`));
      if (type === 'STRUCTURE_CAMP') {
        br.updateGhost(type, x, y, true, m);
        ghosts.push(measureMulti(m, br.getGhostMesh()!, x, y, def.width, def.height, opts, `${m.seed} fantôme CAMP (${x},${y})`));
      }
    }
    scene.dispose();
  }

  singleRow(mode, 'props d’une tuile — base − surfaceY(centre), enfoncement déclaré déduit', props);
  singleRow(mode, `dont pièces enfoncées (brut, attendu −${Object.values(PROP_SINK_DEPTH).join(' / −')})`, sunk);
  multiRow(mode, 'pion héros 2×2 au spawn', hero);
  multiRow(mode, 'marqueur d’objectif (disque Ø1,8, empreinte 3×3)', marker);
  for (const [type, s] of Object.entries(built)) multiRow(mode, `${type} posé sur l’objectif`, s);
  multiRow(mode, 'fantôme de pose CAMP', ghosts);
}

const out: string[] = [];
out.push(`# Sonde H2 — altitude unique (${SEEDS.length} graines × 2 modes, ${DEFAULT_TERRACE_STEPS} paliers)`);
out.push('');
out.push('Mesures sur les meshes réellement construits par les renderers (NullEngine), comparées à `surface.ts`. Flottant > +0,05, enterré < −0,05.');
out.push('');
out.push('## Objets d’une tuile');
out.push('');
out.push('| mode | objet | n | moy | min | max | % flottants | % enterrés | pire cas |');
out.push('|---|---|---|---|---|---|---|---|---|');
out.push(...singleRows);
out.push('');
out.push('## Objets multi-tuiles (base = plus haute tuile de l’empreinte)');
out.push('');
out.push('« enterré » : base < max(tileTopY empreinte) − 0,05. « flottement résiduel » : base − min(tileTopY empreinte). « pire surfaceY » : min(base − surfaceY) sur 7×7 points intérieurs à l’emprise complète [x − 0,5 ; x + w − 0,5] (inclut le demi-pas hors centres des tuiles de bord, informatif).');
out.push('');
out.push('| mode | objet | n | % enterrés | min(base − max tuile) | flottement résiduel moy / p50 / p95 / max | % > 0,05 | pire surfaceY | pire flottement |');
out.push('|---|---|---|---|---|---|---|---|---|');
out.push(...multiRows);
out.push('');
out.push('## Terrain');
out.push('');
for (const [mode, t] of Object.entries(triangles)) {
  const s = [...t].sort((a, b) => a - b);
  out.push(`- ${mode} : triangles min ${s[0]} / médiane ${q(s, 0.5)} / max ${s[s.length - 1]}`);
}
out.push('');
out.push(`Durée : ${((performance.now() - T0) / 1000).toFixed(1)} s`);
console.log(out.join('\n'));
engine.dispose();
