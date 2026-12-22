/**
 * [SPEC-WAT-003] Surface de l'eau et de la lave (jalon A3, maquette), sans GPU : champ des fluides (B-spline
 * interpolante codée sur 8 bits), maillage (un seul, cotes par étendue, triangulation du terrain), ce que l'image
 * affiche (champ + test de profondeur contre le terrain) tuile par tuile, et COL-1 étendu à la surface de l'eau.
 * Le rendu lui-même est vérifié par captures (tools/probes/a3-eau.ts).
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { MapGenerator } from '../../core/generator/map-generator';
import type { GeneratedMap } from '../../core/types';
import { DEFAULT_SURFACE_OPTIONS, HEIGHT_SCALE, tileTopY } from '../../core/terrain/surface';
import { inWaterHueRange } from '../palette';
import { buildTilePalette, GROUND_KIND } from '../board/ground-sol';
import { BOARD_GLSL } from '../board/board-glsl';
import {
  FLUID_COLORS, FLUID_LOOK, WATER_SHADER, buildFluidField, buildFluidMesh, displayedCoverage, displayedFluid, fluidKind,
  interpolatingCoefficients, sampleFluidField, bspline
} from '../board/water-surface';

const S = DEFAULT_SURFACE_OPTIONS;
const SEEDS = Array.from({ length: 12 }, (_, i) => `s${i}`);
let maps: GeneratedMap[];

beforeAll(() => {
  maps = SEEDS.map(seed => MapGenerator.generate({ seed }));
});

const c3 = (c: readonly number[]) => new Color3(c[0], c[1], c[2]);

describe('[SPEC-WAT-003] champ des fluides', () => {
  it('B-spline interpolante : coefficients qui redonnent exactement les valeurs aux centres', () => {
    const W = 9, H = 7;
    const v = new Float64Array(W * H).map((_, i) => ((i * 7919) % 5 === 0 ? 1 : 0));
    const c = interpolatingCoefficients(v, W, H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let s = 0;
      for (let j = y - 1; j <= y + 1; j++) for (let i = x - 1; i <= x + 1; i++) s += bspline(x - i) * bspline(y - j) * c[Math.min(H - 1, Math.max(0, j)) * W + Math.min(W - 1, Math.max(0, i))];
      expect(s).toBeCloseTo(v[y * W + x], 9);
    }
  });

  it('codé sur 8 bits : au centre de chaque tuile, eau, lave et eau profonde valent 1 ou 0 à 0,02 près (12 cartes)', () => {
    for (const m of maps) {
      const f = buildFluidField(m);
      for (let y = 0; y < m.height; y++) for (let x = 0; x < m.width; x++) {
        const t = m.tiles[y][x], k = fluidKind(t), s = sampleFluidField(f, x, y);
        expect(Math.abs(s.water - (k === 1 ? 1 : 0)), `${m.seed} (${x}, ${y}) eau`).toBeLessThan(0.02);
        expect(Math.abs(s.lava - (k === 2 ? 1 : 0)), `${m.seed} (${x}, ${y}) lave`).toBeLessThan(0.02);
        expect(Math.abs(s.deep - (k === 1 && !t.isShallowWater ? 1 : 0)), `${m.seed} (${x}, ${y}) profonde`).toBeLessThan(0.02);
      }
    }
  });

  it('déterministe : mêmes octets pour la même carte', () => {
    expect(buildFluidField(maps[0]).data).toEqual(buildFluidField(MapGenerator.generate({ seed: SEEDS[0] })).data);
  });
});

describe('[SPEC-WAT-003] maillage de la surface', () => {
  it('un seul maillage, cotes par étendue : chaque tuile d\'eau à la surface de son étendue, la lave au-dessus du terrain', () => {
    for (const m of maps) {
      const mesh = buildFluidMesh(m, S);
      const W = m.width;
      const lakeY = new Map<number, number>();
      for (let y = 0; y < m.height; y++) for (let x = 0; x < W; x++) {
        const t = m.tiles[y][x], k = fluidKind(t), h = mesh.heights[y * W + x];
        if (k === 1) {
          expect(h).toBeCloseTo(t.waterSurface * HEIGHT_SCALE, 9);
          expect(h, 'la surface passe au-dessus du lit').toBeGreaterThan(tileTopY(m, x, y, S) + 0.09);
          const body = m.hydrology.bodies.find(b => b.id === t.waterBodyId)!;
          if (body.kind === 'lake') {
            if (!lakeY.has(body.id)) lakeY.set(body.id, h);
            expect(h, `${m.seed} lac ${body.id} plan`).toBeCloseTo(lakeY.get(body.id)!, 9);
          }
        } else if (k === 2) expect(h).toBeCloseTo(tileTopY(m, x, y, S) + FLUID_LOOK.lavaLift, 9);
        // une tuile fluide : son sommet et ceux de ses 8 voisines (dans la carte) sont dans le maillage
        if (k) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx, ny = y + dy;
          if (nx >= 0 && ny >= 0 && nx < W && ny < m.height) expect(Number.isNaN(mesh.heights[ny * W + nx])).toBe(false);
        }
      }
      // des lacs de cotes différentes restent à leurs cotes (un lac de montagne n'est pas au niveau de la mer)
      const lakes = m.hydrology.bodies.filter(b => b.kind === 'lake');
      for (const b of lakes) if (lakeY.has(b.id)) expect(lakeY.get(b.id)!).toBeCloseTo(b.surface * HEIGHT_SCALE, 9);
    }
  });

  it('chaque triangle du dessus touche un fluide ; triangles sous le budget du plan (1 500) ; même diagonale que le terrain', () => {
    const tris: number[] = [];
    for (const m of maps) {
      const mesh = buildFluidMesh(m, S);
      tris.push(mesh.triangles);
      expect(mesh.indices.length % 3).toBe(0);
      expect(mesh.cells * 2 + mesh.skirtTriangles).toBe(mesh.triangles);
      // les sommets du dessus portent a = 1 ; une maille a au moins un coin fluide
      for (let i = 0; i < mesh.cells * 6; i += 6) {
        const corners = [mesh.indices[i], mesh.indices[i + 1], mesh.indices[i + 2], mesh.indices[i + 5]];
        const fluid = corners.some(v => {
          const [px, , pz] = mesh.positions.slice(v * 3, v * 3 + 3);
          const x = Math.round(px + (m.width - 1) / 2), y = Math.round(-pz + (m.height - 1) / 2);
          return fluidKind(m.tiles[y][x]) > 0;
        });
        expect(fluid).toBe(true);
        // triangulation (i0, i2, i1), (i1, i2, i3) : le premier sommet est le coin nord-ouest
        expect(mesh.indices[i + 2]).toBe(mesh.indices[i + 3]);
        expect(mesh.indices[i + 1]).toBe(mesh.indices[i + 4]);
      }
    }
    expect(Math.max(...tris)).toBeLessThanOrEqual(1500);
  });
});

describe('[SPEC-WAT-003] ce que l\'image affiche (champ et test de profondeur, 8×8 points par tuile)', () => {
  it('chaque tuile en eau est affichée (centre, et 75 % au moins ; 80 % pour l\'eau profonde) ; aucune tuile sèche au-delà de la tolérance du lissage (25 %, centre jamais)', () => {
    for (const m of maps.slice(0, 6)) {
      const f = buildFluidField(m), mesh = buildFluidMesh(m, S);
      const cov = displayedCoverage(m, f, mesh, S, 8);
      for (let y = 0; y < m.height; y++) for (let x = 0; x < m.width; x++) {
        const t = m.tiles[y][x], k = fluidKind(t), c = cov[y * m.width + x];
        const center = displayedFluid(m, f, mesh, S, x, y).kind;
        const at = `${m.seed} (${x}, ${y})`;
        if (k) {
          expect(center, `${at} centre fluide`).toBe(k);
          expect(c, `${at} part affichée`).toBeGreaterThanOrEqual(k === 1 && !t.isShallowWater ? 0.8 : 0.75);
        } else {
          expect(center, `${at} centre sec`).toBe(0);
          expect(c, `${at} part sèche affichée`).toBeLessThanOrEqual(0.25);
        }
      }
    }
  });

  it('aucun point d\'eau affiché à moins de 5 mm au-dessus du terrain (pas de scintillement) ; lèvre au rivage ≤ 0,15 unité', () => {
    for (const m of maps.slice(0, 4)) {
      const f = buildFluidField(m), mesh = buildFluidMesh(m, S);
      for (let gy = 0; gy < m.height - 1; gy += 0.25) for (let gx = 0; gx < m.width - 1; gx += 0.25) {
        const p = displayedFluid(m, f, mesh, S, gx, gy);
        if (!p.kind) continue;
        expect(p.gap, `${m.seed} (${gx}, ${gy})`).toBeGreaterThan(0.005);
        const q = displayedFluid(m, f, mesh, S, gx + 0.25, gy);
        if (!q.kind && q.cover <= FLUID_LOOK.threshold) expect(p.gap).toBeLessThanOrEqual(0.15);
      }
    }
  });

  it('mutation : une B-spline approchante (sans préfiltre) laisse des tuiles d\'eau affichées à moins de 75 %', () => {
    const m = maps[0];
    const f = buildFluidField(m), mesh = buildFluidMesh(m, S);
    // champ approchant : coefficients = valeurs (0 ou 1), codés comme le vrai champ
    const lo = -3, hi = 4, enc = (v: number) => Math.round(((v - lo) / (hi - lo)) * 255);
    const bad = { ...f, data: Uint8Array.from(f.data) };
    for (let y = 0; y < m.height; y++) for (let x = 0; x < m.width; x++) {
      const o = 4 * (y * m.width + x), k = fluidKind(m.tiles[y][x]);
      bad.data[o] = enc(k === 1 ? 1 : 0);
      bad.data[o + 1] = enc(k === 2 ? 1 : 0);
    }
    const cov = displayedCoverage(m, bad, mesh, S, 8);
    let low = 0;
    for (let y = 0; y < m.height; y++) for (let x = 0; x < m.width; x++) if (fluidKind(m.tiles[y][x]) === 1 && cov[y * m.width + x] < 0.75) low++;
    expect(low).toBeGreaterThan(0);
  });
});

describe('[SPEC-WAT-003] COL-1 étendu à la surface de l\'eau', () => {
  it('toutes les couleurs que prend la surface d\'eau (gué, bord, profond, cœur, trait, reflets, écume, rapides, ombre) sont dans la gamme de l\'eau', () => {
    const mix = (a: Color3, b: Color3, t: number) => Color3.Lerp(a, b, t);
    const base: Color3[] = [];
    for (const s of [0, 0.25, 0.5, 0.75, 1]) for (const d of [0, 0.5, 1]) for (const deep of [0, 0.25, 0.5, 0.75, 1]) {
      const ford = mix(c3(FLUID_COLORS.fordEdge), c3(FLUID_COLORS.shallow), s);
      const dc = mix(c3(FLUID_COLORS.deep), c3(FLUID_COLORS.core), d);
      base.push(mix(ford, dc, deep).scale(1 - WATER_SHADER.dropLine * 4 * deep * (1 - deep)));
    }
    const all: Color3[] = [];
    for (const c of base) {
      const hl = new Color3(Math.min(1, c.r * 1.25 + 0.05), Math.min(1, c.g * 1.25 + 0.05), Math.min(1, c.b * 1.25 + 0.05));
      for (const h of [0, 0.5, 1]) {
        const lit = mix(c, hl, h * WATER_SHADER.current);
        for (const foam of [0, 0.5, WATER_SHADER.foamStrength]) {
          const f = mix(lit, c3(FLUID_COLORS.foam), foam);
          // bande haute (1,0) ; ombre portée à pleine force (mix vers × 0,45 avec la force 0,6)
          all.push(f, f.scale(1 - 0.6 * 0.55));
        }
      }
    }
    all.push(c3(FLUID_COLORS.deep).scale(0.7)); // jupe du bord
    for (const c of all) expect(inWaterHueRange(c), c.toHexString()).toBe(true);
  });

  it('lave, lit et berge mouillée hors de la gamme de l\'eau (palette du sol net de 12 cartes × teinte mouillée)', () => {
    for (const k of ['lavaCrust', 'lavaHot', 'lavaCore', 'bed'] as const) expect(inWaterHueRange(c3(FLUID_COLORS[k])), k).toBe(false);
    for (const m of maps) {
      const pal = buildTilePalette(m, 'organique', false);
      for (let i = 0; i < m.width * m.height; i++) {
        if ((pal[4 * i + 3] & 3) === GROUND_KIND.FLUID) continue;
        const c = new Color3(pal[4 * i] / 255, pal[4 * i + 1] / 255, pal[4 * i + 2] / 255);
        for (const w of [1, 0.9, FLUID_COLORS.wetTint]) expect(inWaterHueRange(c.scale(w)), `${m.seed} ${i}`).toBe(false);
      }
    }
  });

  it('les constantes du shader sont celles de TypeScript (seuil, couleurs)', () => {
    expect(BOARD_GLSL).toContain(`const float HC_FLUID_THRESHOLD = ${FLUID_LOOK.threshold.toFixed(4)};`);
    expect(BOARD_GLSL).toContain(`const vec3 HC_WATER_DEEP = vec3(${FLUID_COLORS.deep.map(v => v.toFixed(4)).join(', ')});`);
    expect(BOARD_GLSL).toContain(`const float HC_WET_TINT = ${FLUID_COLORS.wetTint.toFixed(4)};`);
  });
});
