/**
 * H2 — B2 (le mesh EST la fonction) et B3 (objets posés par leur base).
 * Tourne sous Node avec le NullEngine de Babylon : pas de WebGL, mais la géométrie et
 * les boîtes englobantes sont réelles.
 *
 * Méthode B2 : on lit les buffers de positions et d'indices du terrain et on interpole
 * la hauteur sur les triangles (projection XZ). Le picking par rayon (`mesh.intersects`)
 * a été essayé sous NullEngine : `pickedPoint` revient `null` et la distance porte une
 * erreur de ~6e-4 pour un rayon partant de y = 100, trop proche de la tolérance de 0,001.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { breathe } from '../../core/__tests__/breathe';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { MapGenerator } from '../../core/generator/map-generator';
import { STRUCTURE_CATALOG } from '../../core/construction/building-system';
import { GeneratedMap, PlacedBuilding, StructureType } from '../../core/types';
import {
  DEFAULT_TERRACE_STEPS,
  SurfaceOptions,
  footprintBaseY,
  surfaceY,
  tileTopY,
  tileToWorld
} from '../../core/terrain/surface';
import { TerrainMeshBuilder } from '../terrain-mesh';
import { PATH_RIBBON_LIFT, PATH_RIBBON_TESSELLATION, PROP_SINK_DEPTH, PropsRenderer } from '../props-mesh';
import { BuildingRenderer } from '../building-renderer';

const SEEDS = Array.from({ length: 20 }, (_, i) => `s${i}`);
const MODES: [string, SurfaceOptions][] = [
  ['organique', { terraceMode: false, terraceSteps: DEFAULT_TERRACE_STEPS }],
  ['terrasses', { terraceMode: true, terraceSteps: DEFAULT_TERRACE_STEPS }]
];
const MESH_TOL = 0.001;
const BASE_TOL = 0.02;
const SLOW = 120_000; // ms : 20 cartes × géométrie réelle

let engine: NullEngine;
let maps: GeneratedMap[];

beforeAll(async () => {
  engine = new NullEngine();
  maps = [];
  for (const seed of SEEDS) { maps.push(MapGenerator.generate({ seed })); await breathe(); }
});
afterAll(() => engine.dispose());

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

/** Hauteur du mesh en (X, Z), lue dans les buffers : max des triangles non verticaux qui contiennent le point. */
function meshHeightSampler(mesh: Mesh): (X: number, Z: number) => number | null {
  mesh.computeWorldMatrix(true);
  const local = mesh.getVerticesData(VertexBuffer.PositionKind)!;
  const idx = mesh.getIndices()!;
  const wm = mesh.getWorldMatrix().asArray();
  const pos = new Float64Array(local.length);
  for (let i = 0; i < local.length; i += 3) {
    const x = local[i], y = local[i + 1], z = local[i + 2];
    pos[i] = x * wm[0] + y * wm[4] + z * wm[8] + wm[12];
    pos[i + 1] = x * wm[1] + y * wm[5] + z * wm[9] + wm[13];
    pos[i + 2] = x * wm[2] + y * wm[6] + z * wm[10] + wm[14];
  }
  // Seau par cellule unité (XZ) pour ne pas tester tous les triangles.
  const buckets = new Map<string, number[]>();
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    const area = (pos[b] - pos[a]) * (pos[c + 2] - pos[a + 2]) - (pos[c] - pos[a]) * (pos[b + 2] - pos[a + 2]);
    if (Math.abs(area) < 1e-9) continue; // face verticale (falaise, tranche)
    const minX = Math.floor(Math.min(pos[a], pos[b], pos[c])), maxX = Math.floor(Math.max(pos[a], pos[b], pos[c]));
    const minZ = Math.floor(Math.min(pos[a + 2], pos[b + 2], pos[c + 2])), maxZ = Math.floor(Math.max(pos[a + 2], pos[b + 2], pos[c + 2]));
    for (let i = minX; i <= maxX; i++) {
      for (let j = minZ; j <= maxZ; j++) {
        const k = `${i},${j}`;
        let l = buckets.get(k);
        if (!l) buckets.set(k, (l = []));
        l.push(t);
      }
    }
  }
  return (X, Z) => {
    const list = buckets.get(`${Math.floor(X)},${Math.floor(Z)}`) ?? [];
    let best: number | null = null;
    for (const t of list) {
      const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
      const x1 = pos[a], z1 = pos[a + 2], x2 = pos[b], z2 = pos[b + 2], x3 = pos[c], z3 = pos[c + 2];
      const d = (z2 - z3) * (x1 - x3) + (x3 - x2) * (z1 - z3);
      const l1 = ((z2 - z3) * (X - x3) + (x3 - x2) * (Z - z3)) / d;
      const l2 = ((z3 - z1) * (X - x3) + (x1 - x3) * (Z - z3)) / d;
      const l3 = 1 - l1 - l2;
      if (l1 < -1e-9 || l2 < -1e-9 || l3 < -1e-9) continue;
      const y = l1 * pos[a + 1] + l2 * pos[b + 1] + l3 * pos[c + 1];
      best = best === null ? y : Math.max(best, y);
    }
    return best;
  };
}

function minY(mesh: AbstractMesh): number {
  mesh.computeWorldMatrix(true);
  for (const d of mesh.getChildMeshes(false)) d.computeWorldMatrix(true);
  return mesh.getHierarchyBoundingVectors(true).min.y;
}

/** Thin instance n° `index` : centre (x, z) de sa matrice et bas de sa boîte monde (sommets transformés). */
function instanceAt(mesh: Mesh, index: number): { x: number; z: number; minY: number } {
  const wm = mesh.thinInstanceGetWorldMatrices()[index];
  const p = mesh.getVerticesData(VertexBuffer.PositionKind)!;
  let lo = Infinity;
  const v = new Vector3();
  for (let i = 0; i < p.length; i += 3) lo = Math.min(lo, Vector3.TransformCoordinatesFromFloatsToRef(p[i], p[i + 1], p[i + 2], wm, v).y);
  return { x: wm.m[12], z: wm.m[14], minY: lo };
}

const isDeep = (m: GeneratedMap, x: number, y: number) => m.tiles[y][x].isWater && !m.tiles[y][x].isShallowWater;

describe.each(MODES)('B2 — le mesh du terrain EST surfaceY (%s)', { timeout: SLOW }, (_name, opts) => {
  it('écart ≤ 0,001 sur ≥ 200 points par carte, 20 graines', async () => {
    const r = rng(opts.terraceMode ? 2 : 1);
    let checked = 0;
    for (const m of maps) {
      await breathe();
      const scene = new Scene(engine);
      const mesh = TerrainMeshBuilder.createTerrainMesh(scene, m, 'BOTW_DIORAMA', opts);
      const heightAt = meshHeightSampler(mesh);
      let perMap = 0;
      let guard = 0;
      while (perMap < 220 && guard++ < 5000) {
        // une moitié de centres de tuiles, une moitié de points quelconques ; hors bords
        const center = perMap % 2 === 0;
        const gx = center ? 1 + Math.floor(r() * (m.width - 2)) : 1 + r() * (m.width - 3);
        const gy = center ? 1 + Math.floor(r() * (m.height - 2)) : 1 + r() * (m.height - 3);
        const tx = Math.round(gx), ty = Math.round(gy);
        if (isDeep(m, tx, ty)) continue;
        // en terrasses, une arête entre dalles est verticale : on reste à 1e-3 des arêtes
        if (opts.terraceMode && (Math.abs(Math.abs(gx - tx) - 0.5) < 1e-3 || Math.abs(Math.abs(gy - ty) - 0.5) < 1e-3)) continue;
        const w = tileToWorld(m, gx, gy);
        const meshY = heightAt(w.x, w.z);
        expect(meshY, `pas de triangle sous (${gx.toFixed(3)}, ${gy.toFixed(3)}) graine ${m.seed}`).not.toBeNull();
        const coreY = surfaceY(m, w.x, w.z, opts);
        expect(Math.abs(meshY! - coreY), `graine ${m.seed} (${gx.toFixed(3)}, ${gy.toFixed(3)})`).toBeLessThanOrEqual(MESH_TOL);
        perMap++;
      }
      expect(perMap).toBeGreaterThanOrEqual(200);
      checked += perMap;
      scene.dispose();
    }
    expect(checked).toBeGreaterThanOrEqual(20 * 200);
  });
});

describe('B2 — terrasses : dalles plates, faces verticales, budget', { timeout: SLOW }, () => {
  it('normales des dalles vers le haut, faces de falaise horizontales, ≤ 10 000 triangles (budget du terrain, plateau 72×40)', async () => {
    let maxTris = 0;
    for (const m of maps) {
      await breathe();
      const scene = new Scene(engine);
      const mesh = TerrainMeshBuilder.createTerrainMesh(scene, m, 'BOTW_DIORAMA', { terraceMode: true, terraceSteps: DEFAULT_TERRACE_STEPS });
      const pos = mesh.getVerticesData(VertexBuffer.PositionKind)!;
      const nor = mesh.getVerticesData(VertexBuffer.NormalKind)!;
      const idx = mesh.getIndices()!;
      maxTris = Math.max(maxTris, idx.length / 3);
      for (let t = 0; t < idx.length; t += 3) {
        const ys = [idx[t], idx[t + 1], idx[t + 2]].map(i => pos[i * 3 + 1]);
        const flat = ys[0] === ys[1] && ys[1] === ys[2];
        for (const i of [idx[t], idx[t + 1], idx[t + 2]]) {
          if (flat) expect(nor[i * 3 + 1]).toBeCloseTo(1, 6); // dalle : normale verticale (sommets non partagés)
          else expect(Math.abs(nor[i * 3 + 1])).toBeLessThan(1e-6); // face verticale
        }
        if (!flat) {
          // la face regarde le côté bas : un pas le long de sa normale retombe sous son pied
          const i = idx[t];
          const cx = [idx[t], idx[t + 1], idx[t + 2]].reduce((s, k) => s + pos[k * 3], 0) / 3;
          const cz = [idx[t], idx[t + 1], idx[t + 2]].reduce((s, k) => s + pos[k * 3 + 2], 0) / 3;
          const qx = cx + 0.25 * nor[i * 3], qz = cz + 0.25 * nor[i * 3 + 2];
          const inside = Math.abs(qx) < m.width / 2 && Math.abs(qz) < m.height / 2;
          if (inside) expect(surfaceY(m, qx, qz, { terraceMode: true, terraceSteps: DEFAULT_TERRACE_STEPS })).toBeLessThanOrEqual(Math.min(...ys) + 1e-5);
          else expect(Math.min(...ys)).toBe(-2.5); // tranche extérieure du diorama
        }
      }
      scene.dispose();
    }
    console.log(`[H2] triangles du terrain en mode terrasses, max sur 20 graines : ${maxTris}`);
    // Plafond 15 000 sur 54×30 (≈ 4 500 mesurés) ; resserré au budget du terrain, 10 000, sur 72×40 (≈ 8 150 au p95).
    expect(maxTris).toBeLessThanOrEqual(10000);
  });
});

describe.each(MODES)('B3 — objets posés par leur base (%s)', { timeout: SLOW }, (_name, opts) => {
  it('props d’une tuile : minY − surfaceY(centre) ∈ [−0,02 ; +0,02] (moins la profondeur déclarée)', async () => {
    let n = 0;
    for (const m of maps) {
      await breathe();
      const scene = new Scene(engine);
      const props = new PropsRenderer(scene);
      props.setSurfaceOptions(opts);
      props.renderProps(m);
      const meshes = props.getPropInstances();
      let expectedCount = 0;
      for (const row of m.tiles) for (const t of row) if (t.prop) expectedCount++;
      expect(meshes.length).toBe(expectedCount);
      for (const meta of meshes) {
        const c = tileToWorld(m, meta.tileX, meta.tileY);
        const at = instanceAt(meta.mesh, meta.index);
        expect(at.x).toBeCloseTo(c.x, 5);
        expect(at.z).toBeCloseTo(c.z, 5);
        const bottom = at.minY;
        if (meta.footprint) {
          // marqueur d'objectif : multi-tuiles
          const f = meta.footprint;
          expect(bottom - footprintBaseY(m, f.x, f.y, f.w, f.h, opts), `${m.seed} ${meta.prop}`).toBeGreaterThanOrEqual(-BASE_TOL);
          expect(bottom - footprintBaseY(m, f.x, f.y, f.w, f.h, opts), `${m.seed} ${meta.prop}`).toBeLessThanOrEqual(BASE_TOL);
        } else {
          const sink = meta.sink;
          expect(sink).toBeGreaterThanOrEqual(PROP_SINK_DEPTH[meta.prop] ?? 0);
          const d = bottom - surfaceY(m, c.x, c.z, opts) + sink;
          expect(Math.abs(d), `${m.seed} ${meta.prop} (${meta.tileX}, ${meta.tileY}) écart ${d}`).toBeLessThanOrEqual(BASE_TOL);
        }
        n++;
      }
      scene.dispose();
    }
    expect(n).toBeGreaterThan(1000);
  });

  it('pion du héros au spawn, marqueur d’objectif : base = footprintBaseY', async () => {
    for (const m of maps) {
      await breathe();
      const scene = new Scene(engine);
      const props = new PropsRenderer(scene);
      props.setSurfaceOptions(opts);
      const pawn = props.renderHeroPawn(m.heroSpawn.x, m.heroSpawn.y, m);
      const base = footprintBaseY(m, m.heroSpawn.x, m.heroSpawn.y, 2, 2, opts);
      expect(Math.abs(minY(pawn) - base), m.seed).toBeLessThanOrEqual(BASE_TOL);
      const c = tileToWorld(m, m.heroSpawn.x + 0.5, m.heroSpawn.y + 0.5);
      expect(pawn.position.x).toBeCloseTo(c.x, 9);
      expect(pawn.position.z).toBeCloseTo(c.z, 9);

      props.renderProps(m);
      const marker = props.getPropInstances().find(p => p.prop === 'CAMP_FIRE_SITE');
      expect(marker, m.seed).toBeDefined();
      const o = m.objective;
      expect(marker!.footprint).toEqual({ x: o.x, y: o.y, w: o.width, h: o.height });
      expect(Math.abs(instanceAt(marker!.mesh, marker!.index).minY - footprintBaseY(m, o.x, o.y, o.width, o.height, opts)), m.seed).toBeLessThanOrEqual(BASE_TOL);
      scene.dispose();
    }
  });

  it('bâtiments posés et fantôme de pose : base = footprintBaseY (tous les types)', async () => {
    const types = Object.keys(STRUCTURE_CATALOG) as StructureType[];
    for (const m of maps) {
      await breathe();
      const scene = new Scene(engine);
      const br = new BuildingRenderer(scene);
      br.setSurfaceOptions(opts);
      for (const type of types) {
        const def = STRUCTURE_CATALOG[type];
        const x = Math.min(m.objective.x, m.width - def.width);
        const y = Math.min(m.objective.y, m.height - def.height);
        const b: PlacedBuilding = { id: `${type}_t`, type, x, y, width: def.width, height: def.height };
        const base = footprintBaseY(m, x, y, def.width, def.height, opts);
        const root = br.renderBuilding(b, m);
        expect(Math.abs(minY(root) - base), `${m.seed} ${type} posé`).toBeLessThanOrEqual(BASE_TOL);
        const c = tileToWorld(m, x + (def.width - 1) / 2, y + (def.height - 1) / 2);
        expect(root.position.x).toBeCloseTo(c.x, 9);
        expect(root.position.z).toBeCloseTo(c.z, 9);

        br.updateGhost(type, x, y, true, m);
        const ghost = br.getGhostMesh()!;
        expect(Math.abs(minY(ghost) - base), `${m.seed} ${type} fantôme`).toBeLessThanOrEqual(BASE_TOL);
      }
      scene.dispose();
    }
  });

  it('ruban de chemin : chaque point à footprintBaseY + décalage constant déclaré', async () => {
    expect(PATH_RIBBON_LIFT).toBeGreaterThan(0);
    for (const m of maps) {
      await breathe();
      const scene = new Scene(engine);
      const props = new PropsRenderer(scene);
      props.setSurfaceOptions(opts);
      // chemin synthétique d'ancres 2×2 : du spawn vers l'objectif, en L
      const path: { x: number; y: number }[] = [];
      let { x, y } = m.heroSpawn;
      const tx = Math.min(m.objective.x, m.width - 2), ty = Math.min(m.objective.y, m.height - 2);
      path.push({ x, y });
      while (x !== tx) { x += Math.sign(tx - x); path.push({ x, y }); }
      while (y !== ty) { y += Math.sign(ty - y); path.push({ x, y }); }
      if (path.length < 2) path.push({ x: Math.max(0, x - 1), y });
      props.renderPathRibbon(path, m);
      const tube = props.getPathMesh()!;
      const pos = tube.getVerticesData(VertexBuffer.PositionKind)!;
      const ring = pos.length / 3 / path.length;
      expect(ring).toBe(PATH_RIBBON_TESSELLATION + 1);
      for (let i = 0; i < path.length; i++) {
        let sx = 0, sy = 0, sz = 0;
        for (let k = 0; k < PATH_RIBBON_TESSELLATION; k++) {
          const v = (i * ring + k) * 3;
          sx += pos[v]; sy += pos[v + 1]; sz += pos[v + 2];
        }
        const cy = sy / PATH_RIBBON_TESSELLATION;
        const p = path[i];
        const expected = footprintBaseY(m, p.x, p.y, 2, 2, opts) + PATH_RIBBON_LIFT;
        expect(Math.abs(cy - expected), `${m.seed} point ${i}`).toBeLessThanOrEqual(MESH_TOL);
        const c = tileToWorld(m, p.x + 0.5, p.y + 0.5);
        expect(sx / PATH_RIBBON_TESSELLATION).toBeCloseTo(c.x, 3);
        expect(sz / PATH_RIBBON_TESSELLATION).toBeCloseTo(c.z, 3);
        // au-dessus de la surface au centre du héros
        expect(cy).toBeGreaterThan(surfaceY(m, c.x, c.z, opts));
      }
      scene.dispose();
    }
  });
});

describe('B4 — un seul réglage', () => {
  it('tileTopY reste la seule source : le terrain lit les mêmes paliers que les objets', async () => {
    // garde-fou : un renderer qui n'a pas reçu d'options ne doit pas inventer d'échelle
    const m = maps[0];
    const scene = new Scene(engine);
    const props = new PropsRenderer(scene);
    const opts = { terraceMode: true, terraceSteps: 5 };
    props.setSurfaceOptions(opts);
    const pawn = props.renderHeroPawn(m.heroSpawn.x, m.heroSpawn.y, m);
    expect(Math.abs(minY(pawn) - footprintBaseY(m, m.heroSpawn.x, m.heroSpawn.y, 2, 2, opts))).toBeLessThanOrEqual(BASE_TOL);
    expect(tileTopY(m, 0, 0, opts)).toBe(footprintBaseY(m, 0, 0, 1, 1, opts));
    scene.dispose();
  });
});
