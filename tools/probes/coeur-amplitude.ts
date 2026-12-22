/**
 * Sonde « amplitude du relief organique » ([SPEC-GEO-004], `HEIGHT_SCALE`, `SurfaceOptions.heightScale`).
 *
 * Usage (racine du dépôt) :
 *   npx vite-node tools/probes/coeur-amplitude.ts [--n 100] [--amplitudes x1,x1.25,x1.5]
 * Pour chaque amplitude de `HEIGHT_SCALE_CHOICES`, sur s0…s(n−1) en relief organique : refus du moteur, assise des
 * pièces (enfoncement côté amont et flottement sur une grille 5×5 de l'empreinte), pentes, temps de trajet au modèle
 * `[SPEC-MOV-001]` (3,2 tuiles/s) et part du temps perdue en pente, triangles, cartes de plateau (AO, ombre, borne 255),
 * temps de génération. C1 à C5 et la liberté de mouvement : `reprise-architecture-72x40.ts mesure … --hauteur <valeur>`.
 * Écrit tools/probes/reports/coeur-murs-relief-lumieres/amplitudes.md.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { MapGenerator } from '../../src/core/generator/map-generator';
import { HEIGHT_SCALE_CHOICES, SurfaceOptions, pieceBaseY, surfaceY, tileToWorld, tileTopY } from '../../src/core/terrain/surface';
import { kitPiece } from '../../src/core/dressing/kit';
import { rotatedSize } from '../../src/core/dressing/geometry';
import { legacyBudget } from '../../src/core/dressing/legacy-props';
import { computeBoardMaps } from '../../src/core/board';
import { AStarPathfinder } from '../../src/core/navigation/pathfinding';
import { NavSkeletonBuilder } from '../../src/core/navigation/nav-skeleton';
import { ReachabilityGuard } from '../../src/core/navigation/reachability';
import { DEFAULT_PARAMS, simulatePath } from '../../src/core/movement/movement-model';
import { organicFootY, terrainOf } from '../../src/core/movement/terrain';
import type { GeneratedMap, Point } from '../../src/core/types';

const OUT = 'tools/probes/reports/coeur-murs-relief-lumieres';
const arg = (name: string) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; };
const N = Number(arg('--n') ?? 100);
const NAMES = (arg('--amplitudes') ?? 'x1,x1.25,x1.5').split(',') as (keyof typeof HEIGHT_SCALE_CHOICES)[];

const quant = (xs: number[], q: number) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * q))] : NaN; };
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
const fr = (x: number, d = 2) => (Number.isFinite(x) ? x.toFixed(d).replace('.', ',') : '—');
const pc = (x: number, d = 1) => `${fr(100 * x, d)} %`;

function roomAnchor(m: GeneratedMap, dist: Int32Array, roomId: number): Point | null {
  const r = m.rooms[roomId];
  let best: Point | null = null, bd = Infinity;
  for (const c of r.cells) {
    if (c.x > m.width - 2 || c.y > m.height - 2 || dist[c.y * m.width + c.x] < 0) continue;
    const d = Math.hypot(c.x - r.centerX, c.y - r.centerY);
    if (d < bd - 1e-9) { bd = d; best = c; }
  }
  return best;
}

interface Row {
  relief: number; refusals: number; attempts: number;
  sink: number[]; float: number[];
  trips: { dur: number; flat: number; climb: number }[];
  objective: { dur: number; flat: number } | null;
  grade99: number; heroFloat: number[];
  tris: number; shadowSat: number; shadowAny: number; aoMean: number; genMs: number;
}

function measure(seed: string, k: number): Row {
  const surface: SurfaceOptions = { terraceMode: false, terraceSteps: 8, heightScale: k };
  const t0 = performance.now();
  const m = MapGenerator.generate({ seed, heightScale: k });
  const genMs = performance.now() - t0;
  const refusals = Object.values(m.architecture!.refusals).reduce((a, b) => a + b, 0);
  // Assise des pièces : grille 5×5 de l'empreinte (bords compris) contre la cote d'assise.
  const sink: number[] = [], float: number[] = [];
  for (const p of m.placements) {
    const d = kitPiece(p.pieceId);
    if (!d) continue;
    const { w, h } = rotatedSize(d, p.rot);
    const base = pieceBaseY(m, p.x, p.y, w, h, surface);
    let hi = -Infinity, lo = Infinity;
    for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4; j++) {
      const q = tileToWorld(m, p.x - 0.5 + (w * i) / 4, p.y - 0.5 + (h * j) / 4);
      const y = surfaceY(m, q.x, q.z, surface);
      hi = Math.max(hi, y); lo = Math.min(lo, y);
    }
    sink.push(hi - base);
    float.push(base - lo);
  }
  // Pente entre centres de tuiles voisines marchables (unités monde par tuile).
  const grades: number[] = [];
  for (let y = 0; y < m.height; y++) for (let x = 0; x < m.width; x++) {
    if (!m.tiles[y][x].walkable) continue;
    if (x + 1 < m.width && m.tiles[y][x + 1].walkable) grades.push(Math.abs(tileTopY(m, x + 1, y, surface) - tileTopY(m, x, y, surface)));
    if (y + 1 < m.height && m.tiles[y + 1][x].walkable) grades.push(Math.abs(tileTopY(m, x, y + 1, surface) - tileTopY(m, x, y, surface)));
  }
  // Trajets : salle → salle voisine (couloirs) et départ → objectif, au modèle de déplacement.
  const cl = m.tiles.map(r => r.map(t => t.clearance));
  const dist = NavSkeletonBuilder.distances(cl, m.heroSpawn);
  const terrain = terrainOf(m, surface);
  const flatParams = { ...DEFAULT_PARAMS, relief: false };
  const trip = (a: Point, b: Point) => {
    const res = AStarPathfinder.findPath(a.x, a.y, b.x, b.y, cl, m.tiles.map(r => r.map(t => t.elevation)), m.tiles.map(r => r.map(t => t.isShallowWater)));
    if (!res.found) return null;
    let climb = 0;
    for (let i = 1; i < res.path.length; i++) climb += Math.max(0, terrain.baseY(res.path[i].x, res.path[i].y) - terrain.baseY(res.path[i - 1].x, res.path[i - 1].y));
    return { dur: simulatePath(res.path, terrain, DEFAULT_PARAMS).duration, flat: simulatePath(res.path, terrain, flatParams).duration, climb, path: res.path };
  };
  const trips = m.corridors.map(c => {
    const a = roomAnchor(m, dist, c.fromRoomId), b = roomAnchor(m, dist, c.toRoomId);
    return a && b ? trip(a, b) : null;
  }).filter((x): x is NonNullable<typeof x> => x !== null);
  const approaches = ReachabilityGuard.objectiveApproaches(m.objective, 2, m.width, m.height).filter(g => dist[g.y * m.width + g.x] >= 0);
  approaches.sort((p, q) => dist[p.y * m.width + p.x] - dist[q.y * m.width + q.x] || (p.y * m.width + p.x) - (q.y * m.width + q.x));
  const obj = approaches.length ? trip(m.heroSpawn, approaches[0]) : null;
  // Cote du héros : flottement du pied aval le long du trajet de l'objectif (cote de pose − plus basse surface sous l'empreinte).
  const heroFloat: number[] = [];
  for (const a of obj?.path ?? []) {
    const foot = organicFootY(m, a.x, a.y, surface);
    let lo = Infinity;
    for (const [dx, dy] of [[0.5, 0.5], [0.2, 0.5], [0.8, 0.5], [0.5, 0.2], [0.5, 0.8]]) { const q = tileToWorld(m, a.x + dx, a.y + dy); lo = Math.min(lo, surfaceY(m, q.x, q.z, surface)); }
    heroFloat.push(foot - lo);
  }
  // Cartes de plateau : ombre (G) saturée à 255, AO (R).
  const b = computeBoardMaps(m, { surface });
  let sat = 0, any = 0, ao = 0;
  const n = b.width * b.height;
  for (let i = 0; i < n; i++) { const g = b.overlay[4 * i + 1]; if (g === 255) sat++; if (g > 0) any++; ao += b.overlay[4 * i]; }
  return {
    relief: m.architecture!.refusals.relief ?? 0, refusals, attempts: m.architecture!.attempts, sink, float,
    trips: trips.map(t => ({ dur: t.dur, flat: t.flat, climb: t.climb })), objective: obj ? { dur: obj.dur, flat: obj.flat } : null,
    grade99: quant(grades, 0.99), heroFloat, tris: legacyBudget(m).triangles, shadowSat: sat / n, shadowAny: any / n, aoMean: ao / n / 255, genMs
  };
}

mkdirSync(OUT, { recursive: true });
MapGenerator.generate({ seed: 'warmup' });
const cols: { name: string; k: number; rows: Row[] }[] = [];
for (const name of NAMES) {
  const k = HEIGHT_SCALE_CHOICES[name];
  const rows: Row[] = [];
  for (let i = 0; i < N; i++) {
    rows.push(measure(`s${i}`, k));
    if ((i + 1) % 25 === 0) console.error(`${name} ${i + 1}`);
  }
  cols.push({ name, k, rows });
}
const line = (label: string, f: (rs: Row[]) => string) => `| ${label} | ${cols.map(c => f(c.rows)).join(' | ')} |`;
const all = (rs: Row[], g: (r: Row) => number[]) => rs.flatMap(g);
const md = [
  `# Amplitude du relief organique : ${cols.map(c => `${c.name} (${fr(c.k)})`).join(', ')} — s0…s${N - 1}`, '',
  '> Généré par `npx vite-node tools/probes/coeur-amplitude.ts`. Temps : machine partagée, indicatifs.', '',
  `| mesure | ${cols.map(c => `${c.name} = ${fr(c.k)}`).join(' | ')} |`, `|---|${cols.map(() => '---:').join('|')}|`,
  line('Refus `relief` du moteur (total) ; part des refus', rs => `${rs.reduce((a, r) => a + r.relief, 0)} ; ${pc(rs.reduce((a, r) => a + r.relief, 0) / rs.reduce((a, r) => a + r.refusals, 0))}`),
  line('Tentatives de pose (total)', rs => String(rs.reduce((a, r) => a + r.attempts, 0))),
  line('Pièces : enfoncement côté amont, p90 ; max (unités monde)', rs => `${fr(quant(all(rs, r => r.sink), 0.9))} ; ${fr(Math.max(...all(rs, r => r.sink)))}`),
  line('Pièces : flottement, p90 ; max', rs => `${fr(quant(all(rs, r => r.float), 0.9), 3)} ; ${fr(Math.max(...all(rs, r => r.float)), 3)}`),
  line('Héros : flottement du pied aval sur le trajet de l\'objectif, p90 ; max', rs => `${fr(quant(all(rs, r => r.heroFloat), 0.9))} ; ${fr(Math.max(...all(rs, r => r.heroFloat)))}`),
  line('Pente entre tuiles voisines marchables, p99 (moyenne des cartes)', rs => fr(mean(rs.map(r => r.grade99)), 3)),
  line('Trajet salle → salle voisine, médiane (s)', rs => fr(quant(all(rs, r => r.trips.map(t => t.dur)), 0.5))),
  line('… part du temps perdue en pente (moyenne)', rs => pc(mean(all(rs, r => r.trips.map(t => 1 - t.flat / t.dur))))),
  line('… dénivelé gravi, médiane (unités monde)', rs => fr(quant(all(rs, r => r.trips.map(t => t.climb)), 0.5))),
  line('Trajet départ → objectif, médiane (s) ; part perdue en pente', rs => { const o = rs.map(r => r.objective).filter((x): x is { dur: number; flat: number } => x !== null); return `${fr(quant(o.map(x => x.dur), 0.5))} ; ${pc(mean(o.map(x => 1 - x.flat / x.dur)))}`; }),
  line('Triangles kit + semis : moyenne ; max', rs => `${Math.round(mean(rs.map(r => r.tris)))} ; ${Math.max(...rs.map(r => r.tris))}`),
  line('Cartes de plateau : ombre, texels ombrés ; saturés à 255', rs => `${pc(mean(rs.map(r => r.shadowAny)))} ; ${pc(mean(rs.map(r => r.shadowSat)), 2)}`),
  line('Cartes de plateau : AO moyenne (1 = aucune occlusion)', rs => fr(mean(rs.map(r => r.aoMean)), 3)),
  line('Temps de génération, moyenne (ms)', rs => fr(mean(rs.map(r => r.genMs)), 1)),
  ''
].join('\n');
writeFileSync(`${OUT}/amplitudes.md`, md);
console.log(md);
