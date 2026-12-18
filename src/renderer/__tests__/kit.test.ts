/**
 * H4 — K6 : rendu du kit sous NullEngine (Node, géométrie réelle, sans WebGL).
 * Le kit est lu sur disque (`public/kit/`) et injecté par `kitFromBuffers` : pas de fetch.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { MapGenerator } from '../../core/generator/map-generator';
import { GeneratedMap } from '../../core/types';
import type { Placement, Rot } from '../../core/dressing/types';
import { KIT_PIECES, kitPiece, kitSourceMeshOf, rotatedFootprint } from '../../core/dressing/kit';
import { DEFAULT_TERRACE_STEPS, SurfaceOptions, footprintBaseY, footprintCenterWorld } from '../../core/terrain/surface';
import { KitData, KitIndex, kitFromBuffers } from '../kit/kit-data';
import { KitRenderer, KitSourceMetadata } from '../kit/kit-renderer';

const SEEDS = ['s0', 's1', 's2', 's3', 's4'];
const MODES: [string, SurfaceOptions][] = [
  ['organique', { terraceMode: false, terraceSteps: DEFAULT_TERRACE_STEPS }],
  ['terrasses', { terraceMode: true, terraceSteps: DEFAULT_TERRACE_STEPS }]
];
const BASE_TOL = 0.02;
const PLAN_TOL = 0.05;
/** Sorties du build (public/kit/), lues sur disque. Le dépôt n'a pas @types/node : import non typé. */
const KIT_DIR = new URL('../../../public/kit/', import.meta.url);
const NODE_FS = 'node:fs';

let engine: NullEngine;
let maps: GeneratedMap[];
let kit: KitData;

beforeAll(async () => {
  engine = new NullEngine();
  maps = SEEDS.map(seed => MapGenerator.generate({ seed }));
  const { readFileSync } = (await import(/* @vite-ignore */ NODE_FS)) as { readFileSync: (p: URL, enc?: string) => any };
  const index = JSON.parse(readFileSync(new URL('kit.json', KIT_DIR), 'utf8')) as KitIndex;
  const b = readFileSync(new URL(index.bin, KIT_DIR)) as Uint8Array;
  kit = kitFromBuffers(index, b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer, null);
});
afterAll(() => engine.dispose());

/** Jeu de poses écrit à la main : chaque pièce du manifeste, dans les 4 rotations, sur une grille. */
function handPlacements(): Placement[] {
  const out: Placement[] = [];
  let x = 4, y = 3;
  for (const def of KIT_PIECES) {
    for (const rot of [0, 1, 2, 3] as Rot[]) {
      const fp = rotatedFootprint(def, rot);
      if (x + fp.w > 50) { x = 4; y += 4; }
      out.push({ pieceId: def.id, x, y, rot, variant: 0 });
      x += fp.w + 1;
    }
  }
  // quelques répétitions : un mur de 6 modules et ses poteaux
  for (let i = 0; i < 6; i++) out.push({ pieceId: 'dgn.wall.straight', x: 5 + 2 * i, y: 26, rot: 0, variant: 0 });
  out.push({ pieceId: 'dgn.pillar', x: 4, y: 26, rot: 0, variant: 0 }, { pieceId: 'dgn.pillar', x: 17, y: 26, rot: 0, variant: 0 });
  return out;
}

function localBox(mesh: Mesh): { min: Vector3; max: Vector3 } {
  const p = mesh.getVerticesData(VertexBuffer.PositionKind)!;
  const min = new Vector3(Infinity, Infinity, Infinity), max = new Vector3(-Infinity, -Infinity, -Infinity);
  for (let i = 0; i < p.length; i += 3) {
    min.minimizeInPlaceFromFloats(p[i], p[i + 1], p[i + 2]);
    max.maximizeInPlaceFromFloats(p[i], p[i + 1], p[i + 2]);
  }
  return { min, max };
}

/** Boîte monde de chaque thin instance (8 coins de la boîte locale transformés). */
function instanceBoxes(mesh: Mesh): { min: Vector3; max: Vector3 }[] {
  const lb = localBox(mesh);
  return mesh.thinInstanceGetWorldMatrices().map(m => {
    const min = new Vector3(Infinity, Infinity, Infinity), max = new Vector3(-Infinity, -Infinity, -Infinity);
    for (const cx of [lb.min.x, lb.max.x]) for (const cy of [lb.min.y, lb.max.y]) for (const cz of [lb.min.z, lb.max.z]) {
      const w = Vector3.TransformCoordinates(new Vector3(cx, cy, cz), m);
      min.minimizeInPlace(w);
      max.maximizeInPlace(w);
    }
    return { min, max };
  });
}

function checkScene(r: KitRenderer, m: GeneratedMap, opts: SurfaceOptions, placements: Placement[], expectFallback: boolean) {
  const sources = r.getSourceMeshes();
  const distinct = new Set(placements.map(p => kitSourceMeshOf(p.pieceId)));
  expect(sources.length, 'une source par type').toBe(distinct.size);
  const total = sources.reduce((n, s) => n + s.thinInstanceCount, 0);
  expect(total, 'une instance par pose').toBe(placements.length);
  let checked = 0;
  for (const s of sources) {
    const meta = s.metadata as KitSourceMetadata;
    expect(meta.fallback).toBe(expectFallback);
    const boxes = instanceBoxes(s);
    expect(boxes.length).toBe(meta.instances.length);
    boxes.forEach((b, i) => {
      const { pieceId, placement: p } = meta.instances[i];
      const def = kitPiece(pieceId)!;
      const fp = rotatedFootprint(def, p.rot);
      const expected = footprintBaseY(m, p.x, p.y, fp.w, fp.h, opts) - def.sink;
      const d = b.min.y - expected;
      expect(Math.abs(d), `${m.seed} ${pieceId} rot ${p.rot} base ${d}`).toBeLessThanOrEqual(BASE_TOL);
      const c = footprintCenterWorld(m, p.x, p.y, fp.w, fp.h);
      const over = (expectFallback ? 0 : kit.index.pieces[pieceId].overhang) + PLAN_TOL;
      expect(b.min.x, `${pieceId} x−`).toBeGreaterThanOrEqual(c.x - fp.w / 2 - over);
      expect(b.max.x, `${pieceId} x+`).toBeLessThanOrEqual(c.x + fp.w / 2 + over);
      expect(b.min.z, `${pieceId} z−`).toBeGreaterThanOrEqual(c.z - fp.h / 2 - over);
      expect(b.max.z, `${pieceId} z+`).toBeLessThanOrEqual(c.z + fp.h / 2 + over);
      // hauteur visible au-dessus de la base = height du manifeste
      expect(Math.abs(b.max.y - b.min.y - def.sink - def.height), `${pieceId} hauteur`).toBeLessThanOrEqual(0.01);
      checked++;
    });
  }
  return checked;
}

describe('K6 — cohérence des deux fichiers générés', () => {
  it('chaque pièce du manifeste a un rendu, sur le maillage annoncé par le manifeste', () => {
    for (const p of KIT_PIECES) {
      const r = kit.index.pieces[p.id];
      expect(r, p.id).toBeDefined();
      expect(r.mesh).toBe(kitSourceMeshOf(p.id));
      expect(kit.index.meshes.some(m => m.id === r.mesh)).toBe(true);
    }
  });
});

describe.each(MODES)('K6 — poses en thin instances (%s)', { timeout: 60_000 }, (_n, opts) => {
  it('sources = types distincts, instances = poses, base et empreinte respectées (5 graines)', () => {
    const placements = handPlacements();
    let n = 0;
    for (const m of maps) {
      const scene = new Scene(engine);
      const r = new KitRenderer(scene);
      r.setSurfaceOptions(opts);
      r.setKit(kit);
      r.renderPlacements(m, placements);
      expect(r.getStats().fallbackSources).toBe(0);
      n += checkScene(r, m, opts, placements, false);
      scene.dispose();
    }
    expect(n).toBe(placements.length * SEEDS.length);
  });

  it('repli : kit absent → mêmes comptes avec des boîtes de même empreinte et hauteur', () => {
    const placements = handPlacements();
    for (const m of maps) {
      const scene = new Scene(engine);
      const r = new KitRenderer(scene);
      r.setSurfaceOptions(opts);
      r.setKit(null);
      expect(() => r.renderPlacements(m, placements)).not.toThrow();
      checkScene(r, m, opts, placements, true);
      scene.dispose();
    }
  });
});

describe('K6 — variantes, sens des faces, repli partiel', () => {
  it('la variante basse d’un mur est plus basse que la pleine et partage son maillage source', () => {
    const m = maps[0];
    const scene = new Scene(engine);
    const r = new KitRenderer(scene);
    r.setKit(kit);
    r.renderPlacements(m, [
      { pieceId: 'dgn.wall.straight', x: 10, y: 10, rot: 0, variant: 0 },
      { pieceId: 'dgn.wall.straight.tall', x: 14, y: 10, rot: 0, variant: 0 }
    ]);
    expect(r.getSourceMeshes().length).toBe(1);
    const [low, tall] = instanceBoxes(r.getSourceMeshes()[0]);
    expect(low.max.y - low.min.y).toBeLessThanOrEqual(1.2 + 1e-6);
    expect(low.max.y - low.min.y).toBeLessThan(tall.max.y - tall.min.y);
    scene.dispose();
  });

  it('ordre des indices des sources = convention de CreateBox (faces vers l’extérieur)', () => {
    const scene = new Scene(engine);
    // part des triangles dont cross(b − a, c − a) va dans le sens de la normale stockée
    const agree = (mesh: Mesh) => {
      const p = mesh.getVerticesData(VertexBuffer.PositionKind)!, nr = mesh.getVerticesData(VertexBuffer.NormalKind)!, ix = mesh.getIndices()!;
      let ok = 0;
      for (let t = 0; t < ix.length; t += 3) {
        const [a, b, c] = [ix[t] * 3, ix[t + 1] * 3, ix[t + 2] * 3];
        const e1 = new Vector3(p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]);
        const e2 = new Vector3(p[c] - p[a], p[c + 1] - p[a + 1], p[c + 2] - p[a + 2]);
        const n = new Vector3(nr[a] + nr[b] + nr[c], nr[a + 1] + nr[b + 1] + nr[c + 1], nr[a + 2] + nr[b + 2] + nr[c + 2]);
        if (Vector3.Dot(Vector3.Cross(e1, e2), n) > 0) ok++;
      }
      return ok / (ix.length / 3);
    };
    const ref = agree(CreateBox('ref', { size: 1 }, scene));
    const r = new KitRenderer(scene);
    r.setKit(kit);
    r.renderPlacements(maps[0], KIT_PIECES.map((d, i) => ({ pieceId: d.id, x: (i * 3) % 48, y: 2 + 4 * Math.floor((i * 3) / 48), rot: 0 as Rot, variant: 0 })));
    for (const s of r.getSourceMeshes()) {
      expect(Math.abs(agree(s) - ref), s.name).toBeLessThanOrEqual(0.05);
    }
    scene.dispose();
  });

  it('pièce absente du kit → boîte de repli pour elle seule ; pièce inconnue du manifeste → ignorée', () => {
    const partial: KitData = { ...kit, index: { ...kit.index, pieces: { ...kit.index.pieces } } };
    delete partial.index.pieces['gen.tent'];
    const scene = new Scene(engine);
    const r = new KitRenderer(scene);
    r.setKit(partial);
    r.renderPlacements(maps[0], [
      { pieceId: 'gen.tent', x: 10, y: 10, rot: 1, variant: 0 },
      { pieceId: 'dgn.barrel.small', x: 14, y: 10, rot: 0, variant: 0 },
      { pieceId: 'zzz.unknown', x: 16, y: 10, rot: 0, variant: 0 }
    ]);
    expect(r.getStats()).toMatchObject({ sources: 2, instances: 2, fallbackSources: 1, skipped: 1 });
    scene.dispose();
  });

  it('carte sans poses (cas actuel des cartes générées) : rien n’est créé', () => {
    const scene = new Scene(engine);
    const r = new KitRenderer(scene);
    r.setKit(kit);
    expect(maps[0].placements).toEqual([]);
    r.renderPlacements(maps[0], maps[0].placements);
    expect(r.getSourceMeshes().length).toBe(0);
    scene.dispose();
  });
});
