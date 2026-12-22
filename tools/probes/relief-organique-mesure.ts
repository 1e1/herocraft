/**
 * Mesures du relief organique, sous Node (rapport : tools/probes/reports/relief-organique/rapport.md).
 *
 * Usage (racine du dépôt) : npx vite-node tools/probes/relief-organique-mesure.ts [N=30] [fichier=mesure.json]
 * `mesure-avant.json` : passage sur le code d'avant les corrections (défaut terrasses, héros et poses à
 * `footprintBaseY`) ; `mesure.json` : après.
 * Graines s0…s(N−1), plateau par défaut. Écrit tools/probes/reports/relief-organique/mesure.json et imprime un résumé :
 *  1. dépendance de la carte générée au mode de relief (empreinte complète, nombre de poses) ;
 *  2. assise des poses du kit : écart entre la base posée (`footprintBaseY`) et la surface réelle aux coins et au
 *     centre de l'empreinte (flotte / s'enfonce), dans quatre cas : générée et rendue en terrasses ; générée en
 *     terrasses et rendue en organique (le jeu d'avant, interrupteur décoché) ; générée et rendue en organique ;
 *  3. pentes entre ancres 2×2 voisines praticables (organique) ;
 *  4. héros : pied flottant ou enterré le long de trajets A* (`piedAncien` = `heroBaseY` du code mesuré ; candidates
 *     `piedNouveau` : surface au centre, maximum sur un cercle de 0,2 ou 0,3 tuile) ;
 *  5. temps de trajet médians à 3,2 tuiles/s : terrasses, organique avec l'ancien terrain, organique avec le nouveau.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { MapGenerator } from '../../src/core/generator/map-generator';
import type { GeneratedMap } from '../../src/core/types';
import { DEFAULT_TERRACE_STEPS, SurfaceOptions, footprintBaseY, pieceBaseY, surfaceY, tileToWorld } from '../../src/core/terrain/surface';
import { AStarPathfinder } from '../../src/core/navigation/pathfinding';
import { DEFAULT_PARAMS, Terrain, simulatePath } from '../../src/core/movement/movement-model';
import { heroBaseY, terrainOf } from '../../src/core/movement/terrain';
import { kitPiece, rotatedFootprint } from '../../src/core/dressing/kit';

/** Empreinte complète d'une carte hors durées (même calcul que `fullMapHash` de board-identity.test.ts). */
async function fullMapHash(m: GeneratedMap): Promise<string> {
  const { generationDurationMs, architecture, ...rest } = m;
  void generationDurationMs;
  const arch = architecture ? { ...architecture, durationMs: 0 } : architecture;
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify({ ...rest, architecture: arch })));
  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 16);
}

const N = Number(process.argv[2] ?? 30);
const SEEDS = Array.from({ length: N }, (_, i) => `s${i}`);
const TER: SurfaceOptions = { terraceMode: true, terraceSteps: DEFAULT_TERRACE_STEPS };
const ORG: SurfaceOptions = { terraceMode: false, terraceSteps: DEFAULT_TERRACE_STEPS };
const q = (xs: number[], p: number) => { if (!xs.length) return NaN; const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(p * (s.length - 1) + 0.5))]; };
const r3 = (v: number) => Math.round(v * 1000) / 1000;
const stats = (xs: number[]) => ({ n: xs.length, p50: r3(q(xs, 0.5)), p90: r3(q(xs, 0.9)), p99: r3(q(xs, 0.99)), max: r3(xs.reduce((a, b) => Math.max(a, b), -Infinity)) });

/** Surface à un point de grille fractionnaire. */
const surfAt = (m: GeneratedMap, gx: number, gy: number, o: SurfaceOptions) => { const w = tileToWorld(m, gx, gy); return surfaceY(m, w.x, w.z, o); };

/** Assise d'une pose : base − min de la surface (flotte) et max − base (s'enfonce), sur coins, milieux et centre. */
function seating(m: GeneratedMap, o: SurfaceOptions, baseOf: typeof footprintBaseY = footprintBaseY) {
  const float: number[] = [], sink: number[] = [];
  for (const p of m.placements) {
    const def = kitPiece(p.pieceId); if (!def) continue;
    const fp = rotatedFootprint(def, p.rot);
    const base = baseOf(m, p.x, p.y, fp.w, fp.h, o);
    let lo = Infinity, hi = -Infinity;
    for (const fx of [0, 0.5, 1]) for (const fy of [0, 0.5, 1]) {
      const h = surfAt(m, p.x - 0.5 + fx * fp.w, p.y - 0.5 + fy * fp.h, o);
      lo = Math.min(lo, h); hi = Math.max(hi, h);
    }
    float.push(base - lo); sink.push(Math.max(0, hi - base) - def.sink);
  }
  return { float, sink };
}

/** Nouvelle cote de pose du terrain (organique) : surface au centre de l'empreinte. */
function centerTerrain(m: GeneratedMap): Terrain {
  const t = terrainOf(m, ORG);
  return { kinds: t.kinds, baseY: (ax, ay) => surfAt(m, Math.round(ax) + 0.5, Math.round(ay) + 0.5, ORG) };
}

/** Pieds : cercle de rayon r autour du centre de l'empreinte (8 points). */
function feet(m: GeneratedMap, ax: number, ay: number, r: number): { lo: number; hi: number } {
  let lo = Infinity, hi = -Infinity;
  for (let k = 0; k < 8; k++) { const a = (k * Math.PI) / 4; const h = surfAt(m, ax + 0.5 + r * Math.cos(a), ay + 0.5 + r * Math.sin(a), ORG); lo = Math.min(lo, h); hi = Math.max(hi, h); }
  return { lo, hi };
}

const out: Record<string, unknown> = {};
// 1. dépendance au mode
const dep: { seed: string; same: boolean; posesTer: number; posesOrg: number }[] = [];
for (const seed of SEEDS.slice(0, 12)) {
  const a = MapGenerator.generate({ seed, terraceMode: true }), b = MapGenerator.generate({ seed, terraceMode: false });
  dep.push({ seed, same: (await fullMapHash(a)) === (await fullMapHash(b)), posesTer: a.placements.length, posesOrg: b.placements.length });
}
out.dependance = dep;

const seat = { terrasses: { float: [] as number[], sink: [] as number[] }, avant: { float: [] as number[], sink: [] as number[] }, organique: { float: [] as number[], sink: [] as number[] }, organiquePieceBaseY: { float: [] as number[], sink: [] as number[] } };
const grades: number[] = [];
const footOld: { float: number[]; buried: number[] } = { float: [], buried: [] };
const footNew: Record<string, { float: number[]; buried: number[] }> = {};
const times: Record<string, number[]> = { terrasses: [], organiqueAncien: [], organiqueNouveau: [], plat: [] };
const RADII = [0, 0.2, 0.3];
for (const r of RADII) footNew[`r${r}`] = { float: [], buried: [] };

for (const seed of SEEDS) {
  const mt = MapGenerator.generate({ seed, terraceMode: true });
  const mo = MapGenerator.generate({ seed, terraceMode: false });
  for (const [k, m, o, f] of [['terrasses', mt, TER, footprintBaseY], ['avant', mt, ORG, footprintBaseY], ['organique', mo, ORG, footprintBaseY], ['organiquePieceBaseY', mo, ORG, pieceBaseY]] as const) {
    const s = seating(m, o, f); seat[k].float.push(...s.float); seat[k].sink.push(...s.sink);
  }
  // 3. pentes entre ancres voisines praticables (clearance ≥ 2), surface au centre de l'empreinte
  const m = mo;
  for (let y = 0; y < m.height - 1; y++) for (let x = 0; x < m.width - 1; x++) {
    if (m.tiles[y][x].clearance < 2) continue;
    for (const [dx, dy] of [[1, 0], [0, 1], [1, 1]]) {
      const nx = x + dx, ny = y + dy; if (nx >= m.width - 1 || ny >= m.height - 1 || m.tiles[ny][nx].clearance < 2) continue;
      grades.push(Math.abs(surfAt(m, nx + 0.5, ny + 0.5, ORG) - surfAt(m, x + 0.5, y + 0.5, ORG)) / Math.hypot(dx, dy));
    }
  }
  // 4 et 5. trajets A* : départ au spawn, 8 arrivées tirées sur les ancres praticables (déterministe)
  const clr = m.tiles.map(r => r.map(t => t.clearance)), el = m.tiles.map(r => r.map(t => t.elevation)), sw = m.tiles.map(r => r.map(t => t.isShallowWater));
  const cands: { x: number; y: number }[] = [];
  for (let y = 0; y < m.height - 1; y += 3) for (let x = 0; x < m.width - 1; x += 5) if (clr[y][x] >= 2) cands.push({ x, y });
  // ancien terrain organique : cote = footprintBaseY (la plus haute des 4 tuiles) ; nouveau : terrainOf (cercle des pieds)
  const tOld: Terrain = { kinds: terrainOf(m, ORG).kinds, baseY: (ax, ay) => footprintBaseY(m, Math.round(ax), Math.round(ay), 2, 2, ORG) };
  const tNew = terrainOf(m, ORG), tTer = terrainOf(m, TER);
  for (let k = 0; k < 8 && cands.length; k++) {
    const g = cands[(k * 7919 + seed.length * 31) % cands.length];
    const res = AStarPathfinder.findPath(m.heroSpawn.x, m.heroSpawn.y, g.x, g.y, clr, el, sw, 2);
    if (!res.found || res.path.length < 6) continue;
    times.terrasses.push(simulatePath(res.path, tTer, DEFAULT_PARAMS).duration);
    times.organiqueAncien.push(simulatePath(res.path, tOld, DEFAULT_PARAMS).duration);
    times.organiqueNouveau.push(simulatePath(res.path, tNew, DEFAULT_PARAMS).duration);
    times.plat.push(simulatePath(res.path, { kinds: tOld.kinds, baseY: () => 0 }, DEFAULT_PARAMS).duration);
    const sim = simulatePath(res.path, tNew, DEFAULT_PARAMS);
    for (let i = 0; i < sim.samples.length; i += 6) {
      const s = sim.samples[i];
      const ft = feet(m, s.x, s.y, 0.3);
      const old = heroBaseY(m, s.x, s.y, ORG, s.heading); // cote actuelle (après la règle du cercle des pieds)
      footOld.float.push(old - ft.lo); footOld.buried.push(Math.max(0, ft.hi - old));
      for (const r of RADII) {
        const c = r === 0 ? surfAt(m, s.x + 0.5, s.y + 0.5, ORG) : feet(m, s.x, s.y, r).hi;
        footNew[`r${r}`].float.push(c - ft.lo); footNew[`r${r}`].buried.push(Math.max(0, ft.hi - c));
      }
    }
  }
}
out.assise = Object.fromEntries(Object.entries(seat).map(([k, v]) => [k, { flotte: stats(v.float), enfonce: stats(v.sink) }]));
out.pentes = { ...stats(grades), part_sup_0_25: r3(grades.filter(g => g > 0.25).length / grades.length), part_sup_0_5: r3(grades.filter(g => g > 0.5).length / grades.length), part_sup_1: r3(grades.filter(g => g > 1).length / grades.length) };
out.piedAncien = { flotte: stats(footOld.float), enterre: stats(footOld.buried) };
out.piedNouveau = Object.fromEntries(Object.entries(footNew).map(([k, v]) => [k, { flotte: stats(v.float), enterre: stats(v.buried) }]));
out.trajets = Object.fromEntries(Object.entries(times).map(([k, v]) => [k, { n: v.length, medianeS: r3(q(v, 0.5)), p90S: r3(q(v, 0.9)) }]));
const dir = join(resolve('.'), 'tools/probes/reports/relief-organique');
mkdirSync(dir, { recursive: true });
writeFileSync(join(dir, process.argv[3] ?? 'mesure.json'), JSON.stringify(out, null, 1) + '\n');
console.log(JSON.stringify(out, null, 1));
