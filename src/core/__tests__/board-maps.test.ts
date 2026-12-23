/**
 * Jalon A1 (plan d'ambiance), module « plateau » ([SPEC-BRD-001], `src/core/board/`).
 * Témoins : DET-1, DET-2 et sa mutation, NAV-1, WAT-2, SOL-1, OMB-1 et sa mutation, contrat des cartes.
 *
 * DET-1 sur un échantillon (s0…s7) : les 200 graines du plan sont dans la sonde
 * `npx vite-node tools/probes/a1-plateau.ts det 200` (≈ 1 min sur la machine chargée, trop pour la suite).
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { breathe } from './breathe';
import { MapGenerator } from '../generator/map-generator';
import { RESERVED } from '../navigation/nav-skeleton';
import { requireKitPiece } from '../dressing/kit';
import { rotatedSize } from '../dressing/geometry';
import { RandomStream, ambianceStream, simulationStream } from '../math/streams';
import {
  BOARD_SUB,
  BoardMaps,
  GROUND_LAYER_COUNT,
  PATH_LEVEL,
  TexelRect,
  boardLightSources,
  emitsLight,
  slimOccluder,
  computeBoardMaps,
  decodeSurfaceTexel,
  layerContext,
  placementRect,
  recomputeTexelRect,
  tileLayerWeights,
  updateBoardMaps
} from '../board';
import { fluidMask } from '../board/board-maps';
import { legacyPropPoses } from '../dressing/legacy-props';
import { DISTANCE_INF, squaredDistanceTo } from '../board/distance';
import { PRNG } from '../math/prng';
import type { GeneratedMap } from '../types';
import type { Placement } from '../dressing/types';

vi.setConfig({ testTimeout: 300_000 });

const SEEDS = Array.from({ length: 20 }, (_, i) => `s${i}`);
let maps: GeneratedMap[] = [];
let boards: BoardMaps[] = [];

beforeAll(async () => {
  for (const seed of SEEDS) {
    const m = MapGenerator.generate({ seed });
    maps.push(m);
    boards.push(computeBoardMaps(m));
    await breathe();
  }
}, 600_000);

const CHANNELS = ['surface', 'overlay', 'groundState', 'boardLight'] as const;

function fnv(bytes: Uint8Array): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i++) h = Math.imul(h ^ bytes[i], 16777619) >>> 0;
  return h >>> 0;
}
const boardHash = (b: BoardMaps) => CHANNELS.map(c => fnv(b[c]).toString(16)).join('-');

/** Octets qui diffèrent entre deux jeux de cartes (les quatre cartes). */
function byteDiff(a: BoardMaps, b: BoardMaps): number {
  let n = 0;
  for (const c of CHANNELS) {
    if (a[c].length !== b[c].length) return Infinity;
    for (let i = 0; i < a[c].length; i++) if (a[c][i] !== b[c][i]) n++;
  }
  return n;
}

function cloneBoard(b: BoardMaps): BoardMaps {
  return {
    ...b,
    surface: b.surface.slice(),
    overlay: b.overlay.slice(),
    groundState: b.groundState.slice(),
    boardLight: b.boardLight.slice(),
    internal: { ...b.internal, aoField: b.internal.aoField.slice(), shadowField: b.internal.shadowField.slice() }
  };
}

/** Somme de contrôle de toute la carte (durées mesurées exclues). */
function mapChecksum(m: GeneratedMap): number {
  const text = JSON.stringify(m, (k, v) => (k === 'generationDurationMs' || k === 'durationMs' ? 0 : v));
  return fnv(new TextEncoder().encode(text));
}
const navPrint = (m: GeneratedMap) => JSON.stringify([m.tiles.map(r => r.map(t => [t.walkable, t.clearance])), m.placements, m.dressingOccupancy]);

describe('contrat des quatre cartes', () => {
  it('résolutions dérivées de la taille de la carte : 288×160 et 144×80 sur 72×40, 216×120 et 108×60 sur 54×30', () => {
    const b = boards[0];
    expect([b.width, b.height, b.lightWidth, b.lightHeight]).toEqual([288, 160, 144, 80]);
    expect([b.surface.length, b.overlay.length, b.groundState.length, b.boardLight.length]).toEqual([288 * 160 * 4, 288 * 160 * 4, 288 * 160 * 4, 144 * 80 * 4]);
    const small = computeBoardMaps(MapGenerator.generate({ seed: 's0', board: 'actuel' }));
    expect([small.width, small.height, small.lightWidth, small.lightHeight]).toEqual([216, 120, 108, 60]);
    expect(small.overlay.length).toBe(216 * 120 * 4);
  });

  it('groundState démarre neutre (zéros) ; boardLight : canal A libre (0), lumière autour de chaque tuile de lave', () => {
    let lavaMaps = 0;
    maps.forEach((m, k) => {
      const b = boards[k];
      expect(b.groundState.every(v => v === 0)).toBe(true);
      for (let i = 3; i < b.boardLight.length; i += 4) expect(b.boardLight[i]).toBe(0);
      const sources = boardLightSources(m);
      const lava = m.tiles.flat().filter(t => t.fluid === 'LAVA');
      // Sources : chaque tuile de lave, puis chaque pose d'une pièce lumineuse du kit (feu de camp, torche, lanterne).
      expect(sources.filter(s => s.kind === 'lava').length).toBe(lava.length);
      expect(sources.filter(s => s.kind === 'kit').length).toBe(m.placements.filter(emitsLight).length);
      if (sources.length === 0) expect(b.boardLight.every(v => v === 0)).toBe(true);
      if (lava.length > 0) lavaMaps++;
      for (const t of lava) {
        const i = (t.y * 2 + 1) * b.lightWidth + t.x * 2 + 1;
        expect(b.boardLight[4 * i]).toBeGreaterThan(0);
      }
    });
    expect(lavaMaps).toBeGreaterThan(0);
  });
});

describe('DET-1 — mêmes octets pour une même graine', () => {
  it('deux générations de s0…s7 donnent les mêmes quatre cartes ; deux calculs sur la même carte aussi', async () => {
    for (let k = 0; k < 8; k++) {
      const again = computeBoardMaps(MapGenerator.generate({ seed: SEEDS[k] }));
      expect(boardHash(again), SEEDS[k]).toBe(boardHash(boards[k]));
      expect(byteDiff(again, boards[k])).toBe(0);
      expect(boardHash(computeBoardMaps(maps[k]))).toBe(boardHash(boards[k]));
      await breathe();
    }
  });

  it('deux graines différentes donnent des cartes différentes', () => {
    expect(boardHash(boards[0])).not.toBe(boardHash(boards[1]));
  });
});

describe('NAV-1 — le module ne touche ni walkable, ni clearance, ni les poses', () => {
  it('empreinte et somme de contrôle de la carte identiques avant et après calcul complet et recalcul partiel', () => {
    for (const m of maps.slice(0, 6)) {
      const nav = navPrint(m);
      const sum = mapChecksum(m);
      const b = computeBoardMaps(m);
      if (m.placements.length > 0) updateBoardMaps(b, m, placementRect(m.placements[0]));
      expect(navPrint(m)).toBe(nav);
      expect(mapChecksum(m)).toBe(sum);
    }
  });
});

describe('DET-2 — le cœur ne consomme jamais l’aléa de l’ambiance', () => {
  /** État observable du cœur : carte générée, puis 8 tirages du flux de simulation après l'étape d'ambiance. */
  function det2Trace(seed: string, ambianceStep?: (map: GeneratedMap, sim: RandomStream) => void): string {
    const sim = simulationStream(seed);
    const map = MapGenerator.generate({ seed });
    ambianceStep?.(map, sim);
    const draws = Array.from({ length: 8 }, () => sim.next().toFixed(12));
    return `${mapChecksum(map)}|${draws.join(',')}`;
  }
  const realStep = (map: GeneratedMap) => void computeBoardMaps(map);

  it('somme de contrôle de l’état identique avec et sans calcul des cartes de plateau', () => {
    for (const seed of SEEDS.slice(0, 4)) expect(det2Trace(seed, realStep), seed).toBe(det2Trace(seed));
  });

  it('mutation : tirer un nombre du flux de simulation dans le code d’ambiance fait échouer le témoin', () => {
    const mutant = (map: GeneratedMap, sim: RandomStream) => {
      sim.next();
      computeBoardMaps(map);
    };
    for (const seed of SEEDS.slice(0, 4)) expect(det2Trace(seed, mutant)).not.toBe(det2Trace(seed));
  });

  it('garde structurelle : le module refuse un flux de simulation', () => {
    expect(() => computeBoardMaps(maps[0], { ambiance: simulationStream('s0') })).toThrow(/simulation/);
  });

  it('le flux d’ambiance ne nourrit que la variation (surface.A) : un autre flux ne change aucun autre octet', () => {
    const other = computeBoardMaps(maps[0], { ambiance: ambianceStream('autre') });
    const b = boards[0];
    let variation = 0;
    for (let i = 0; i < b.surface.length; i++) {
      if (i % 4 === 3) variation += b.surface[i] !== other.surface[i] ? 1 : 0;
      else expect(other.surface[i]).toBe(b.surface[i]);
    }
    expect(variation).toBeGreaterThan(0);
    for (const c of ['overlay', 'groundState', 'boardLight'] as const) expect(fnv(other[c])).toBe(fnv(b[c]));
  });
});

describe('WAT-2 — distance signée au rivage exacte à une sous-tuile près', () => {
  /** Encodage du contrat, réécrit ici : 128 + min(d, 127) dans le fluide, 128 − min(d, 128) dehors. */
  const encode = (inside: boolean, d2: number) => {
    if (!Number.isFinite(d2)) return inside ? 255 : 0;
    const d = Math.round(Math.sqrt(d2));
    return inside ? 128 + Math.min(d, 127) : 128 - Math.min(d, 128);
  };

  /**
   * Calcul naïf : pour chaque texel, minimum exhaustif du carré de la distance aux texels de l'autre nature qui
   * touchent sa nature (4-voisins). Lemme : le plus proche texel de l'autre nature en est toujours un (un pas
   * vers p depuis lui rapproche de p, donc tombe dans la nature de p). Il est vérifié plus bas contre la
   * recherche exhaustive sur tous les texels. Parcours des lignes de proche en proche, arrêt dès que l'écart
   * vertical seul dépasse le meilleur trouvé.
   */
  function naiveSquared(mask: Uint8Array, W: number, H: number): Float64Array {
    const rows: number[][][] = [[], []].map(() => Array.from({ length: H }, () => []));
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const v = mask[y * W + x];
        const touches = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => {
          const nx = x + dx;
          const ny = y + dy;
          return nx >= 0 && ny >= 0 && nx < W && ny < H && mask[ny * W + nx] !== v;
        });
        if (touches) rows[v][y].push(x);
      }
    }
    const out = new Float64Array(W * H);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const other = rows[mask[y * W + x] ? 0 : 1];
        let best = Infinity;
        for (let r = 0; r < H && r * r < best; r++) {
          for (const yy of r === 0 ? [y] : [y - r, y + r]) {
            if (yy < 0 || yy >= H) continue;
            for (const xx of other[yy]) {
              const d2 = (xx - x) * (xx - x) + r * r;
              if (d2 < best) best = d2;
            }
          }
        }
        out[y * W + x] = best;
      }
    }
    return out;
  }

  it('la transformée exacte égale la recherche exhaustive sur des grilles aléatoires (et le lemme du calcul naïf tient)', () => {
    const rng = new PRNG('wat2-grilles');
    const mismatches: string[] = [];
    for (let trial = 0; trial < 30; trial++) {
      const W = 8 + rng.rangeInt(0, 30);
      const H = 5 + rng.rangeInt(0, 20);
      const density = rng.rangeFloat(0.02, 0.6);
      const mask = Uint8Array.from({ length: W * H }, () => (rng.next() < density ? 1 : 0));
      const naive = naiveSquared(mask, W, H);
      for (const want of [0, 1] as const) {
        const fast = squaredDistanceTo(mask, W, H, want);
        for (let i = 0; i < W * H; i++) {
          const x = i % W;
          const y = Math.floor(i / W);
          let brute = Infinity;
          for (let j = 0; j < W * H; j++) {
            if (mask[j] !== want) continue;
            const d2 = (j % W - x) ** 2 + (Math.floor(j / W) - y) ** 2;
            if (d2 < brute) brute = d2;
          }
          if ((fast[i] >= DISTANCE_INF ? Infinity : fast[i]) !== brute) mismatches.push(`essai ${trial} transformée ${i}`);
          if (mask[i] !== want && naive[i] !== brute) mismatches.push(`essai ${trial} naïf ${i}`);
        }
      }
    }
    expect(mismatches.slice(0, 10)).toEqual([]);
  });

  it('sur 20 graines, chaque texel d’overlay.A est à au plus une sous-tuile du calcul naïf (observé : 0)', async () => {
    let maxErr = 0;
    let fluidMaps = 0;
    for (let k = 0; k < maps.length; k++) {
      const m = maps[k];
      const b = boards[k];
      const mask = fluidMask(m);
      if (mask.some(v => v === 1)) fluidMaps++;
      const naive = naiveSquared(mask, b.width, b.height);
      for (let i = 0; i < b.width * b.height; i++) {
        const err = Math.abs(b.overlay[4 * i + 3] - encode(mask[i] === 1, naive[i]));
        if (err > maxErr) maxErr = err;
      }
      await breathe();
    }
    expect(fluidMaps).toBe(maps.length);
    expect(maxErr).toBeLessThanOrEqual(1);
    expect(maxErr).toBe(0);
  });

  it('le rivage tombe entre 127 et 129 : un texel de fluide touchant la terre vaut 129, son voisin sec 127', () => {
    const m = maps[0];
    const b = boards[0];
    const mask = fluidMask(m);
    let checked = 0;
    for (let y = 0; y < b.height; y++) {
      for (let x = 0; x + 1 < b.width; x++) {
        const i = y * b.width + x;
        if (mask[i] !== mask[i + 1]) {
          const [wet, dry] = mask[i] ? [i, i + 1] : [i + 1, i];
          expect(b.overlay[4 * wet + 3]).toBe(129);
          expect(b.overlay[4 * dry + 3]).toBe(127);
          checked++;
        }
      }
    }
    expect(checked).toBeGreaterThan(0);
  });
});

describe('SOL-1 — poids de sol de somme 1 ; chaque tuile du squelette porte le masque de chemin', () => {
  it('poids par tuile : positifs, somme 1 à 1e-9 près', () => {
    const bad: string[] = [];
    for (const m of maps) {
      const ctx = layerContext(m);
      for (let y = 0; y < m.height; y++) {
        for (let x = 0; x < m.width; x++) {
          const w = tileLayerWeights(m, x, y, ctx);
          const ok = w.length === GROUND_LAYER_COUNT && Math.min(...w) >= 0 && Math.abs(w.reduce((a, b) => a + b, 0) - 1) < 1e-9;
          if (!ok) bad.push(`${m.seed} (${x}, ${y}) ${[...w].join(' ')}`);
        }
      }
    }
    expect(bad.slice(0, 10)).toEqual([]);
  });

  it('texels de surface : deux couches valides, poids décodés de somme 1, couche A la plus lourde', () => {
    const bad: string[] = [];
    boards.forEach((b, k) => {
      for (let i = 0; i < b.width * b.height; i++) {
        const t = decodeSurfaceTexel(b.surface, i);
        const ok = t.a < GROUND_LAYER_COUNT && t.b < GROUND_LAYER_COUNT && t.wa + t.wb === 1 && t.wa >= 0.5 && (t.a !== t.b || t.wa === 1);
        if (!ok && bad.length < 10) bad.push(`${SEEDS[k]} texel ${i} ${JSON.stringify(t)}`);
      }
    });
    expect(bad).toEqual([]);
  });

  it('les 16 texels de chaque tuile du squelette (RESERVED.PATH) portent le masque de chemin plein (≥ 170)', () => {
    const bad: string[] = [];
    for (let k = 0; k < maps.length; k++) {
      const m = maps[k];
      const b = boards[k];
      let pathTiles = 0;
      for (let y = 0; y < m.height; y++) {
        for (let x = 0; x < m.width; x++) {
          if (!(m.reserved[y][x] & RESERVED.PATH)) continue;
          pathTiles++;
          for (let sy = 0; sy < BOARD_SUB; sy++) {
            for (let sx = 0; sx < BOARD_SUB; sx++) {
              if (b.overlay[4 * ((y * BOARD_SUB + sy) * b.width + x * BOARD_SUB + sx) + 2] < PATH_LEVEL) bad.push(`${SEEDS[k]} (${x}, ${y})`);
            }
          }
        }
      }
      expect(pathTiles).toBeGreaterThan(0);
    }
    expect(bad.slice(0, 10)).toEqual([]);
  });
});

describe('OMB-1 — recalcul par rectangle identique au calcul complet', () => {
  const tallest = (m: GeneratedMap) => {
    let best = 0;
    for (let k = 1; k < m.placements.length; k++) {
      if (requireKitPiece(m.placements[k].pieceId).height > requireKitPiece(m.placements[best].pieceId).height) best = k;
    }
    return best;
  };

  it('retrait d’une pose : octets identiques au calcul complet ; mutation (retrait sans recalcul) détectée', () => {
    for (let k = 0; k < 6; k++) {
      const m = maps[k];
      const idx = tallest(m);
      const removed = m.placements[idx];
      expect(requireKitPiece(removed.pieceId).height).toBeGreaterThan(1);
      const after = { ...m, placements: m.placements.filter((_, j) => j !== idx) };
      const reference = computeBoardMaps(after);
      // Mutation : la pose est retirée, les cartes ne sont pas recalculées.
      expect(byteDiff(boards[k], reference), SEEDS[k]).toBeGreaterThan(0);
      const partial = cloneBoard(boards[k]);
      const rect = updateBoardMaps(partial, after, placementRect(removed));
      expect(byteDiff(partial, reference), SEEDS[k]).toBe(0);
      expect((rect.x1 - rect.x0 + 1) * (rect.y1 - rect.y0 + 1)).toBeLessThan(partial.width * partial.height / 4);
    }
  });

  it('mutation : recalcul limité à l’empreinte, sans la portée de l’AO et de l’ombre, détecté', () => {
    const m = maps[0];
    const idx = tallest(m);
    const removed = m.placements[idx];
    const after = { ...m, placements: m.placements.filter((_, j) => j !== idx) };
    const reference = computeBoardMaps(after);
    const updated = cloneBoard(boards[0]);
    updateBoardMaps(updated, after, placementRect(removed));
    const narrow = cloneBoard(boards[0]);
    narrow.internal = updated.internal;
    const r = placementRect(removed);
    const footprint: TexelRect = { x0: r.x0 * BOARD_SUB, y0: r.y0 * BOARD_SUB, x1: r.x1 * BOARD_SUB + BOARD_SUB - 1, y1: r.y1 * BOARD_SUB + BOARD_SUB - 1 };
    recomputeTexelRect(narrow, after, footprint);
    expect(byteDiff(narrow, reference)).toBeGreaterThan(0);
  });

  it('mutation : recalcul limité à la portée de l’AO (12 texels), sans la portée de l’ombre, détecté sur une ombre longue', () => {
    // Sur les cartes générées, l'ombre la plus longue tient dans la portée de l'AO (dénivelé + 4,5 ≤ 6,5) : on
    // creuse donc, sur une copie de s0, une cuvette au sud-ouest d'un plateau élevé, puis on y pose une tour.
    const m: GeneratedMap = structuredClone(maps[0]);
    const def = requireKitPiece('gen.tower');
    const { w, h } = rotatedSize(def, 0);
    const pose: Placement = { pieceId: def.id, x: 30, y: 10, rot: 0, variant: 0 };
    for (let y = pose.y; y < pose.y + h; y++) for (let x = pose.x; x < pose.x + w; x++) m.tiles[y][x].elevation = 0.95;
    for (let y = pose.y + h; y < pose.y + h + 8; y++) {
      for (let x = pose.x - 8; x < pose.x; x++) Object.assign(m.tiles[y][x], { elevation: 0.3, isWater: false, isShallowWater: false, fluid: 'NONE' });
    }
    // terrasses explicites (le défaut est l'organique depuis le 22/12/2026) : la cuvette creusée y fait une marche franche
    const terraces = { surface: { terraceMode: true, terraceSteps: 8 } };
    const before = computeBoardMaps(m, terraces);
    const after = { ...m, placements: [...m.placements, pose] };
    const reference = computeBoardMaps(after, terraces);
    const r = placementRect(pose);
    const updated = cloneBoard(before);
    updateBoardMaps(updated, after, r);
    expect(byteDiff(updated, reference)).toBe(0);
    const aoOnly = cloneBoard(before);
    aoOnly.internal = updated.internal;
    recomputeTexelRect(aoOnly, after, { x0: r.x0 * BOARD_SUB - 12, y0: r.y0 * BOARD_SUB - 12, x1: r.x1 * BOARD_SUB + BOARD_SUB - 1 + 12, y1: r.y1 * BOARD_SUB + BOARD_SUB - 1 + 12 });
    expect(byteDiff(aoOnly, reference)).toBeGreaterThan(0);
  });

  // Maquette A1, correction demandée : l'ombre d'un arbre part de son pied (le sol sous le feuillage reçoit l'ombre)
  it('arbres : ombre au pied (texel sud-ouest du fût), coins de la tuile libres d’occulteur', () => {
    let trees = 0, shadedFoot = 0, freeCorner = 0;
    maps.forEach((m, k) => {
      const b = boards[k];
      for (const pose of legacyPropPoses(m)) {
        if (!pose.pieceId?.includes('.tree')) continue;
        trees++;
        const foot = ((pose.y * BOARD_SUB + 2) * b.width + pose.x * BOARD_SUB + 1) * 4; // texel sud-ouest du fût
        if (b.overlay[foot + 1] > 0) shadedFoot++;
        const corner = (pose.y * BOARD_SUB + 3) * b.width + pose.x * BOARD_SUB; // coin sud-ouest
        if (b.internal.shadowField[corner] < b.internal.shadowField[(pose.y * BOARD_SUB + 2) * b.width + pose.x * BOARD_SUB + 1]) freeCorner++;
      }
    });
    expect(trees).toBeGreaterThan(50);
    expect(shadedFoot / trees).toBeGreaterThan(0.95);
    expect(freeCorner / trees).toBeGreaterThan(0.95);
  });

  // Retouches du rendu (23/12/2026) : un poteau ou un mur fin occulte sa largeur réelle, pas sa tuile entière ; son ombre
  // touche son pied (texel juste au sud-ouest du fût) au lieu de commencer au bord de la tuile.
  it('pièces fines : ombre au pied du poteau (texel sud-ouest du fût) et bord de tuile libre d’occulteur', () => {
    let posts = 0, shadedFoot = 0, freeEdge = 0;
    maps.forEach((m, k) => {
      const b = boards[k];
      for (const p of m.placements) {
        const def = requireKitPiece(p.pieceId);
        if (slimOccluder(def) !== 'post') continue;
        posts++;
        const x0 = p.x * BOARD_SUB, y0 = p.y * BOARD_SUB;
        if (b.overlay[4 * ((y0 + 3) * b.width + x0) + 1] > 0) shadedFoot++; // diagonale sud-ouest du fût (x0+1, y0+2)
        if (b.internal.shadowField[(y0 + 3) * b.width + x0] < b.internal.shadowField[(y0 + 2) * b.width + x0 + 1]) freeEdge++;
      }
    });
    expect(posts).toBeGreaterThan(20);
    expect(shadedFoot / posts).toBeGreaterThan(0.9);
    expect(freeEdge / posts).toBeGreaterThan(0.95);
  });

  // [SPEC-RND-004] Le défaut est l'organique (toute la suite tourne donc en organique) ; les terrasses gardent leur témoin.
  it('terrasses explicites : ajout d’une tour, recalcul partiel = calcul complet, et cartes différentes de l’organique', () => {
    const terraces = { surface: { terraceMode: true, terraceSteps: 8 } };
    const m = maps[1];
    const def = requireKitPiece('gen.tower');
    const { h } = rotatedSize(def, 0);
    const pose: Placement = { pieceId: def.id, x: Math.floor(m.width / 2), y: Math.floor(m.height / 2) - h, rot: 0, variant: 0 };
    const before = computeBoardMaps(m, terraces);
    expect(byteDiff(before, computeBoardMaps(m))).toBeGreaterThan(0); // le mode de relief change les cartes
    const after = { ...m, placements: [...m.placements, pose] };
    const partial = cloneBoard(before);
    updateBoardMaps(partial, after, placementRect(pose));
    expect(byteDiff(partial, computeBoardMaps(after, terraces))).toBe(0);
  });

  it('ajout d’une pose haute (tour) : octets identiques au calcul complet', () => {
    for (let k = 0; k < 4; k++) {
      const m = maps[k];
      const def = requireKitPiece('gen.tower');
      const { w, h } = rotatedSize(def, 0);
      const pose: Placement = { pieceId: def.id, x: Math.floor(m.width / 2), y: Math.floor(m.height / 2) - h, rot: 0, variant: 0 };
      expect(w).toBeGreaterThan(0);
      const after = { ...m, placements: [...m.placements, pose] };
      const reference = computeBoardMaps(after);
      expect(byteDiff(boards[k], reference)).toBeGreaterThan(0);
      const partial = cloneBoard(boards[k]);
      updateBoardMaps(partial, after, placementRect(pose));
      expect(byteDiff(partial, reference), SEEDS[k]).toBe(0);
    }
  });

  it('l’ombre d’une pose haute tombe au sud-ouest de son empreinte (soleil au nord-est)', () => {
    const m = maps[2];
    const pose: Placement = { pieceId: 'gen.tower', x: 30, y: 15, rot: 0, variant: 0 };
    const after = { ...m, placements: [...m.placements, pose] };
    const b = computeBoardMaps(after);
    const r = placementRect(pose);
    const at = (tx: number, ty: number) => b.overlay[4 * ((ty * BOARD_SUB + 2) * b.width + tx * BOARD_SUB + 2) + 1];
    const before = boards[2];
    const was = (tx: number, ty: number) => before.overlay[4 * ((ty * BOARD_SUB + 2) * before.width + tx * BOARD_SUB + 2) + 1];
    // Sud-ouest : la tuile en diagonale du coin sud-ouest prend de l'ombre ; nord-est : aucune nouvelle ombre.
    expect(at(r.x0 - 1, r.y1 + 1)).toBeGreaterThan(was(r.x0 - 1, r.y1 + 1));
    expect(at(r.x1 + 1, r.y0 - 1)).toBe(was(r.x1 + 1, r.y0 - 1));
  });
});

describe('[SPEC-BRD-001] lumières du kit (feu de camp, torche, lanterne)', () => {
  /** Lumière (somme R+G+B) des texels de `boardLight` à moins d'une tuile du centre de la pose. */
  const lightAround = (b: BoardMaps, p: Placement) => {
    let sum = 0;
    for (let ly = p.y * 2 - 1; ly <= p.y * 2 + 2; ly++) for (let lx = p.x * 2 - 1; lx <= p.x * 2 + 2; lx++) {
      if (lx < 0 || ly < 0 || lx >= b.lightWidth || ly >= b.lightHeight) continue;
      const i = 4 * (ly * b.lightWidth + lx);
      sum += b.boardLight[i] + b.boardLight[i + 1] + b.boardLight[i + 2];
    }
    return sum;
  };
  const campfire = () => {
    for (let k = 0; k < maps.length; k++) {
      const idx = maps[k].placements.findIndex(p => p.pieceId === 'gen.campfire');
      if (idx >= 0) return { k, idx };
    }
    throw new Error('aucun feu de camp sur s0…s19');
  };

  it('le manifeste étiquette les pièces lumineuses, avec couleur, rayon et intensité', () => {
    for (const id of ['gen.campfire', 'dgn.torch.lit', 'hlw.lantern.standing', 'gen.gatepost.fence']) {
      const d = requireKitPiece(id);
      expect(d.tags, id).toContain('light');
      expect(d.light!.radius, id).toBeGreaterThan(0);
      expect(d.light!.intensity, id).toBeGreaterThan(0);
      expect(d.light!.intensity, id).toBeLessThanOrEqual(1);
    }
    expect(requireKitPiece('dgn.barrel.small').light).toBeUndefined();
  });

  it('autour d’un feu de camp, boardLight n’est plus noire ; mutation : sans les poses, elle l’est (hors lave)', () => {
    const { k, idx } = campfire();
    const m = maps[k];
    const fire = m.placements[idx];
    expect(lightAround(boards[k], fire)).toBeGreaterThan(0);
    // Mutation : la même carte sans aucune pose n'a plus de lumière autour du feu (hors lave voisine), et en a moins.
    const bare = { ...m, placements: [] };
    const lavaNear = boardLightSources(bare).some(s => Math.hypot(s.x - fire.x, s.y - fire.y) < s.radius + 1);
    const dark = lightAround(computeBoardMaps(bare), fire);
    expect(dark).toBeLessThan(lightAround(boards[k], fire));
    if (!lavaNear) expect(dark).toBe(0);
  });

  it('retrait d’un feu de camp : recalcul partiel identique au calcul complet, lumière comprise', () => {
    const { k, idx } = campfire();
    const m = maps[k];
    const removed = m.placements[idx];
    const after = { ...m, placements: m.placements.filter((_, j) => j !== idx) };
    const reference = computeBoardMaps(after);
    expect(byteDiff(boards[k], reference)).toBeGreaterThan(0);
    const partial = cloneBoard(boards[k]);
    updateBoardMaps(partial, after, placementRect(removed));
    expect(byteDiff(partial, reference)).toBe(0);
  });

  it('sources de lumière par carte sur s0…s19 : rapportées ; au moins une carte avec une pièce lumineuse', () => {
    const counts = maps.map(m => boardLightSources(m).filter(s => s.kind === 'kit').length);
    console.log('lumières du kit par carte : moyenne', (counts.reduce((a, b) => a + b, 0) / counts.length).toFixed(1), 'max', Math.max(...counts));
    expect(Math.max(...counts)).toBeGreaterThan(0);
  });
});
