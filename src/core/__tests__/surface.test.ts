/**
 * H2 — B1 : module pur d'altitude (`src/core/terrain/surface.ts`).
 * Contrat : la surface affichée dérive d'une seule fonction du cœur.
 */
import { describe, expect, it } from 'vitest';
import { breathe } from './breathe';
import { MapGenerator } from '../generator/map-generator';
import { GeneratedMap } from '../types';
import {
  CELL_SIZE,
  DEFAULT_TERRACE_STEPS,
  HEIGHT_SCALE,
  HEIGHT_SCALE_CHOICES,
  TERRACE_HEIGHT_SCALE,
  SurfaceOptions,
  footprintBaseY,
  surfaceY,
  tileTopY,
  tileToWorld,
  worldToTile
} from '../terrain/surface';

const SEEDS = Array.from({ length: 20 }, (_, i) => `s${i}`);
const ORGANIC: SurfaceOptions = { terraceMode: false, terraceSteps: DEFAULT_TERRACE_STEPS };
const TERRACES: SurfaceOptions = { terraceMode: true, terraceSteps: DEFAULT_TERRACE_STEPS };

let cache: GeneratedMap[] | null = null;
async function maps(): Promise<GeneratedMap[]> {
  if (!cache) {
    const out: GeneratedMap[] = [];
    for (const seed of SEEDS) { out.push(MapGenerator.generate({ seed })); await breathe(); }
    cache = out;
  }
  return cache;
}

/** PRNG déterministe local (mulberry32) pour tirer des points. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const isDeep = (m: GeneratedMap, x: number, y: number) => m.tiles[y][x].isWater && !m.tiles[y][x].isShallowWater;

describe('surface — constantes et conversions [SPEC-MAP-002]', () => {
  it('déclare l’amplitude du relief organique (4,75 = 3,8 × 1,25 depuis GEN_VERSION 9), celle des terrasses (3,8), un pas de 1 et 8 paliers', async () => {
    expect(HEIGHT_SCALE).toBe(4.75);
    expect(TERRACE_HEIGHT_SCALE).toBe(3.8);
    expect(HEIGHT_SCALE_CHOICES).toEqual({ x1: 3.8, 'x1.25': 4.75, 'x1.5': 5.7 });
    expect(CELL_SIZE).toBe(1);
    expect(DEFAULT_TERRACE_STEPS).toBe(8);
  });

  it('centre de tuile : Xw = (x − (W−1)/2)·s, Zw = −(y − (H−1)/2)·s (72×40 : 35,5 et 19,5), et aller-retour exact', async () => {
    const m = (await maps())[0];
    expect(m.width).toBe(72);
    expect(m.height).toBe(40);
    expect(tileToWorld(m, 0, 0)).toEqual({ x: -35.5, z: 19.5 });
    expect(tileToWorld(m, 71, 39)).toEqual({ x: 35.5, z: -19.5 });
    // Ancien plateau 54×30 : mêmes formules, centre en 26,5 et 14,5.
    expect(tileToWorld({ width: 54, height: 30, tiles: [] }, 0, 0)).toEqual({ x: -26.5, z: 14.5 });
    expect(tileToWorld({ width: 54, height: 30, tiles: [] }, 53, 29)).toEqual({ x: 26.5, z: -14.5 });
    for (let y = 0; y < m.height; y++) {
      for (let x = 0; x < m.width; x++) {
        const w = tileToWorld(m, x, y);
        const g = worldToTile(m, w.x, w.z);
        expect(g.x).toBeCloseTo(x, 12);
        expect(g.y).toBeCloseTo(y, 12);
      }
    }
  });
});

describe('surface — mode organique', () => {
  it('surfaceY au centre de chaque tuile = tileTopY = élévation × HEIGHT_SCALE (eau profonde : surface de son étendue × HEIGHT_SCALE × 0,95)', async () => {
    for (const m of await maps()) {
      await breathe();
      for (let y = 0; y < m.height; y++) {
        for (let x = 0; x < m.width; x++) {
          const w = tileToWorld(m, x, y);
          const top = tileTopY(m, x, y, ORGANIC);
          const expected = isDeep(m, x, y)
            ? m.tiles[y][x].waterSurface * HEIGHT_SCALE * 0.95 // [SPEC-WAT-001] A1 : surface propre à chaque lac ou rivière
            : m.tiles[y][x].elevation * HEIGHT_SCALE;
          expect(top).toBeCloseTo(expected, 12);
          expect(surfaceY(m, w.x, w.z, ORGANIC)).toBeCloseTo(top, 12);
        }
      }
    }
  });

  it('est continue : pas de saut aux arêtes des quads ni à leur diagonale', async () => {
    const r = rng(7);
    const eps = 1e-7;
    for (const m of await maps()) {
      await breathe();
      for (let k = 0; k < 300; k++) {
        // points sur une arête verticale, horizontale ou sur la diagonale (u + v = 1) d'un quad
        const x0 = Math.floor(r() * (m.width - 1));
        const y0 = Math.floor(r() * (m.height - 1));
        const t = r();
        const kind = k % 3;
        const gx = kind === 0 ? x0 + 1 : kind === 1 ? x0 + t : x0 + t;
        const gy = kind === 0 ? y0 + t : kind === 1 ? y0 + 1 : y0 + (1 - t);
        if (gx > m.width - 1 || gy > m.height - 1) continue;
        const w = tileToWorld(m, gx, gy);
        const here = surfaceY(m, w.x, w.z, ORGANIC);
        for (const [dx, dz] of [[eps, 0], [-eps, 0], [0, eps], [0, -eps], [eps, eps], [-eps, -eps]]) {
          const other = surfaceY(m, w.x + dx, w.z + dz, ORGANIC);
          expect(Math.abs(other - here)).toBeLessThan(1e-5);
        }
      }
    }
  });

  it('suit la triangulation du mesh : diagonale de (x+1, y) à (x, y+1)', async () => {
    // Point au quart du quad, côté (x, y) : seul le triangle i0, i2, i1 compte.
    const m = (await maps())[0];
    const opts = ORGANIC;
    for (let y = 1; y < m.height - 2; y += 3) {
      for (let x = 1; x < m.width - 2; x += 3) {
        const h0 = tileTopY(m, x, y, opts), h1 = tileTopY(m, x + 1, y, opts), h2 = tileTopY(m, x, y + 1, opts);
        const h3 = tileTopY(m, x + 1, y + 1, opts);
        const a = tileToWorld(m, x + 0.25, y + 0.25);
        expect(surfaceY(m, a.x, a.z, opts)).toBeCloseTo(h0 + 0.25 * (h1 - h0) + 0.25 * (h2 - h0), 10);
        const b = tileToWorld(m, x + 0.75, y + 0.75);
        expect(surfaceY(m, b.x, b.z, opts)).toBeCloseTo(h3 + 0.25 * (h2 - h3) + 0.25 * (h1 - h3), 10);
      }
    }
  });
});

describe('surface — mode terrasses (8 paliers)', () => {
  it('surfaceY est constant sur toute la tuile et vaut la cote de son palier', async () => {
    const r = rng(11);
    const K = DEFAULT_TERRACE_STEPS;
    for (const m of await maps()) {
      await breathe();
      for (let y = 0; y < m.height; y++) {
        for (let x = 0; x < m.width; x++) {
          const top = tileTopY(m, x, y, TERRACES);
          if (!isDeep(m, x, y)) {
            const level = Math.floor(m.tiles[y][x].elevation * K);
            expect(top).toBeCloseTo((level / K) * TERRACE_HEIGHT_SCALE, 12);
          }
          for (let k = 0; k < 6; k++) {
            const w = tileToWorld(m, x + (r() - 0.5) * 0.98, y + (r() - 0.5) * 0.98);
            expect(surfaceY(m, w.x, w.z, TERRACES)).toBe(top);
          }
        }
      }
    }
  });

  it('les cotes sont des multiples entiers de 3,8 / K (pas de lissage)', async () => {
    for (const steps of [4, 7, 8, 12]) {
      const opts = { terraceMode: true, terraceSteps: steps };
      for (const m of (await maps()).slice(0, 5)) {
        for (let y = 0; y < m.height; y++) {
          for (let x = 0; x < m.width; x++) {
            if (isDeep(m, x, y)) continue;
            const n = tileTopY(m, x, y, opts) / (TERRACE_HEIGHT_SCALE / steps);
            expect(Math.abs(n - Math.round(n))).toBeLessThan(1e-9);
          }
        }
      }
    }
  });
});

describe('surface — footprintBaseY (objets multi-tuiles)', () => {
  it('vaut le max des tileTopY de l’empreinte : jamais sous une tuile, toujours égal à l’une d’elles', async () => {
    const r = rng(3);
    for (const opts of [ORGANIC, TERRACES]) {
      for (const m of await maps()) {
        await breathe();
        for (let k = 0; k < 100; k++) {
          const w = 1 + Math.floor(r() * 4);
          const h = 1 + Math.floor(r() * 4);
          const x = Math.floor(r() * (m.width - w + 1));
          const y = Math.floor(r() * (m.height - h + 1));
          const base = footprintBaseY(m, x, y, w, h, opts);
          let max = -Infinity;
          for (let dy = 0; dy < h; dy++) {
            for (let dx = 0; dx < w; dx++) {
              const top = tileTopY(m, x + dx, y + dy, opts);
              expect(base).toBeGreaterThanOrEqual(top);
              max = Math.max(max, top);
            }
          }
          expect(base).toBe(max);
        }
      }
    }
  });

  it('objet d’une tuile : footprintBaseY = tileTopY = surfaceY au centre', async () => {
    for (const opts of [ORGANIC, TERRACES]) {
      const m = (await maps())[1];
      for (let y = 0; y < m.height; y++) {
        for (let x = 0; x < m.width; x++) {
          const c = tileToWorld(m, x, y);
          expect(footprintBaseY(m, x, y, 1, 1, opts)).toBe(tileTopY(m, x, y, opts));
          expect(surfaceY(m, c.x, c.z, opts)).toBeCloseTo(tileTopY(m, x, y, opts), 12);
        }
      }
    }
  });
});

describe('surface — amplitude réglable (SurfaceOptions.heightScale)', () => {
  it('en organique, la cote suit l’amplitude demandée ; en terrasses, l’amplitude est fixe', async () => {
    const m = (await maps())[0];
    for (const k of Object.values(HEIGHT_SCALE_CHOICES)) {
      for (const [x, y] of [[3, 4], [20, 11], [40, 30]]) {
        if (isDeep(m, x, y)) continue;
        expect(tileTopY(m, x, y, { ...ORGANIC, heightScale: k })).toBeCloseTo(m.tiles[y][x].elevation * k, 12);
        expect(tileTopY(m, x, y, { ...TERRACES, heightScale: k })).toBe(tileTopY(m, x, y, TERRACES));
      }
    }
  });
});
