/**
 * Outils partagés des sondes d'ambiance 2 et 3 (Node, purs) : génération des cartes, statistiques, voisinages,
 * composantes connexes, regroupement spatial, écriture du rapport.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { MapGenerator } from '../../src/core/generator/map-generator';
import type { CataclysmType, GeneratedMap, TileData } from '../../src/core/types';

export const SEEDS_200 = Array.from({ length: 200 }, (_, i) => `s${i}`);
export const SEEDS_50 = Array.from({ length: 50 }, (_, i) => `s${i}`);
export const FORCED: CataclysmType[] = ['CRATER', 'VOLCANO', 'RIFT', 'NONE'];

/** Cartes par défaut (habillage activé, terrasses) puis, à part, s0…s49 par cataclysme forcé. */
export function generateAll(): { base: GeneratedMap[]; forced: Record<string, GeneratedMap[]> } {
  const base = SEEDS_200.map(seed => MapGenerator.generate({ seed }));
  const forced: Record<string, GeneratedMap[]> = {};
  for (const c of FORCED) forced[c] = SEEDS_50.map(seed => MapGenerator.generate({ seed, cataclysm: c }));
  return { base, forced };
}

export interface Stat { mean: number; median: number; p95: number; max: number; zero: number }
const q = (s: number[], p: number) => s[Math.min(s.length - 1, Math.floor(s.length * p))];
export function stat(xs: number[]): Stat {
  const s = [...xs].sort((a, b) => a - b);
  return { mean: s.reduce((a, b) => a + b, 0) / Math.max(1, s.length), median: q(s, 0.5), p95: q(s, 0.95), max: s[s.length - 1] ?? 0, zero: s.filter(x => x === 0).length / Math.max(1, s.length) };
}
export const fmt = (x: number, d = 1) => (Number.isInteger(x) ? x.toLocaleString('fr-FR') : x.toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d }));
export const pct = (x: number, d = 1) => `${(100 * x).toFixed(d).replace('.', ',')} %`;

/** En-tête et ligne d'un tableau de statistiques. `asPct` : grandeur en fraction affichée en %. */
export const STAT_HEAD = '| grandeur | moyenne | médiane | p95 | max | cartes à 0 |\n|---|---:|---:|---:|---:|---:|';
export function statRow(label: string, xs: number[], asPct = false): string {
  const s = stat(xs);
  const f = (v: number) => (asPct ? pct(v) : fmt(v));
  return `| ${label} | ${f(s.mean)} | ${f(s.median)} | ${f(s.p95)} | ${f(s.max)} | ${pct(s.zero, 0)} |`;
}

export const N4: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1]];
export const N8: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

/** Arêtes 4-voisines non orientées (chacune une fois : vers l'est et vers le sud). */
export function forEachEdge(m: GeneratedMap, f: (a: TileData, b: TileData) => void): void {
  for (let y = 0; y < m.height; y++) for (let x = 0; x < m.width; x++) {
    if (x + 1 < m.width) f(m.tiles[y][x], m.tiles[y][x + 1]);
    if (y + 1 < m.height) f(m.tiles[y][x], m.tiles[y + 1][x]);
  }
}

export type Fluid = 'sec' | 'eau peu profonde' | 'eau profonde' | 'lave';
export function fluidOf(t: TileData): Fluid {
  if (t.fluid === 'LAVA') return 'lave';
  if (t.fluid === 'WATER' || t.isWater) return t.isShallowWater ? 'eau peu profonde' : 'eau profonde';
  return 'sec';
}
export const isWaterT = (t: TileData) => t.fluid === 'WATER' || t.isWater;

/** Composantes 4-connexes des tuiles qui vérifient `pred` : listes de points. */
export function components(m: GeneratedMap, pred: (t: TileData) => boolean): { x: number; y: number }[][] {
  const seen = new Uint8Array(m.width * m.height);
  const out: { x: number; y: number }[][] = [];
  for (let y = 0; y < m.height; y++) for (let x = 0; x < m.width; x++) {
    if (seen[y * m.width + x] || !pred(m.tiles[y][x])) continue;
    const comp: { x: number; y: number }[] = [];
    const stack = [[x, y]];
    seen[y * m.width + x] = 1;
    while (stack.length) {
      const [cx, cy] = stack.pop()!;
      comp.push({ x: cx, y: cy });
      for (const [dx, dy] of N4) {
        const nx = cx + dx, ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= m.width || ny >= m.height || seen[ny * m.width + nx] || !pred(m.tiles[ny][nx])) continue;
        seen[ny * m.width + nx] = 1;
        stack.push([nx, ny]);
      }
    }
    out.push(comp);
  }
  return out;
}

export interface Pt { x: number; y: number }
export const centroid = (ps: Pt[]): Pt => ({ x: ps.reduce((a, p) => a + p.x, 0) / ps.length, y: ps.reduce((a, p) => a + p.y, 0) / ps.length });

/**
 * Regroupement glouton « par meneur » : dans l'ordre donné, un émetteur non pris devient meneur et absorbe tous
 * les émetteurs non pris à distance euclidienne ≤ `r` de lui ; le groupe est remplacé par son barycentre.
 * (Pas de chaînage transitif : un rivage de 40 tuiles donne plusieurs émetteurs, pas un seul au milieu du lac.)
 */
export function cluster(ps: Pt[], r = 3): Pt[] {
  const taken = new Uint8Array(ps.length);
  const out: Pt[] = [];
  for (let i = 0; i < ps.length; i++) {
    if (taken[i]) continue;
    const g: Pt[] = [];
    for (let j = i; j < ps.length; j++) {
      if (taken[j] || Math.hypot(ps[j].x - ps[i].x, ps[j].y - ps[i].y) > r) continue;
      taken[j] = 1;
      g.push(ps[j]);
    }
    out.push(centroid(g));
  }
  return out;
}

export function writeReport(name: string, md: string): void {
  const dir = resolve('tools/probes/reports/ambiance');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, `${name}.md`), md);
  console.log(md);
}
