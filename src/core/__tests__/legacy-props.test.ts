/**
 * V1-semis — C1 : table de correspondance de l'ancien semis vers les pièces du kit (module pur).
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { MapGenerator } from '../generator/map-generator';
import type { GeneratedMap, PropType } from '../types';
import { KIT_MAX_SOURCE_MESHES, KIT_TRIANGLE_BUDGET, kitPiece } from '../dressing/kit';
import {
  LEGACY_PROP_SINK,
  LEGACY_PROP_VISUALS,
  LEGACY_SCALE_JITTER,
  hashTile,
  legacyBudget,
  legacyPropAllPieces,
  legacyPropPieces,
  legacyPropPose,
  legacyPropPoses
} from '../dressing/legacy-props';

/** L'union `PropType` entière : un type ajouté sans entrée ici ne compile pas (et inversement). */
const ALL_PROPS: Record<PropType, true> = {
  TREE_DECIDUOUS: true, TREE_PINE: true, TREE_AUTUMN: true, BOULDER: true, RUIN_COLUMN: true, CAMP_FIRE_SITE: true,
  FLOWER_CLUSTER: true, REEDS: true, BARREL: true, CRATE: true, TREASURE_CHEST: true, RUNIC_ALTAR: true,
  ORE_VEIN_IRON: true, ORE_VEIN_GOLD: true, MONSTER_BARRICADE: true, MONSTER_TOTEM: true
};
const PROPS = Object.keys(ALL_PROPS) as PropType[];
const breathe = () => new Promise(r => setTimeout(r, 0));

describe('C1 — table de correspondance', () => {
  it('couvre tous les PropType, et rien d’autre', () => {
    expect(Object.keys(LEGACY_PROP_VISUALS).sort()).toEqual([...PROPS].sort());
  });

  it('chaque pièce référencée existe dans KIT_PIECES ; échelles > 0', () => {
    for (const prop of PROPS) {
      const v = LEGACY_PROP_VISUALS[prop];
      if (v.kind !== 'kit') continue;
      expect(v.variants.length, prop).toBeGreaterThan(0);
      for (const x of v.variants) {
        expect(kitPiece(x.pieceId), `${prop} → ${x.pieceId}`).toBeDefined();
        expect(x.scale).toBeGreaterThan(0);
      }
    }
    expect(legacyPropAllPieces().length).toBeGreaterThan(0);
  });

  it('variante, rotation, échelle et enfoncement déterministes, sans Math.random', () => {
    const real = Math.random;
    Math.random = () => { throw new Error('Math.random interdit'); };
    try {
      for (const prop of PROPS) {
        for (let y = 0; y < 30; y += 3) for (let x = 0; x < 54; x += 5) {
          const a = legacyPropPose(prop, x, y), b = legacyPropPose(prop, x, y);
          expect(a).toEqual(b);
          expect([0, 1, 2, 3]).toContain(a.rot);
          const v = LEGACY_PROP_VISUALS[prop];
          if (v.kind === 'kit') {
            const base = v.variants.find(w => w.pieceId === a.pieceId)!;
            expect(base, `${prop} ${a.pieceId}`).toBeDefined();
            expect(a.scale).toBeGreaterThanOrEqual(base.scale * (1 - LEGACY_SCALE_JITTER) - 1e-9);
            expect(a.scale).toBeLessThanOrEqual(base.scale * (1 + LEGACY_SCALE_JITTER) + 1e-9);
            expect(a.sink).toBeCloseTo(Math.max(LEGACY_PROP_SINK[prop] ?? 0, kitPiece(a.pieceId!)!.sink * a.scale), 12);
          } else {
            expect(a.pieceId).toBeNull();
            expect(a.procedural).toBe(v.template);
          }
        }
      }
    } finally {
      Math.random = real;
    }
  });

  it('le hachage varie : rotations et variantes réparties sur une carte', () => {
    const rots = new Set<number>(), rocks = new Set<string>();
    for (let y = 0; y < 30; y++) for (let x = 0; x < 54; x++) {
      rots.add(legacyPropPose('TREE_PINE', x, y).rot);
      rocks.add(legacyPropPose('BOULDER', x, y).pieceId!);
    }
    expect(rots.size).toBe(4);
    expect(rocks.size).toBe(new Set(LEGACY_PROP_VISUALS.BOULDER.kind === 'kit' ? LEGACY_PROP_VISUALS.BOULDER.variants.map(v => v.pieceId) : []).size);
    expect(hashTile(1, 2)).not.toBe(hashTile(2, 1));
  });
});

describe('C1 — budget semis + poses (s0…s199)', () => {
  let maps: GeneratedMap[] = [];
  beforeAll(async () => {
    maps = [];
    for (let i = 0; i < 200; i++) {
      maps.push(MapGenerator.generate({ seed: `s${i}` }));
      if (i % 10 === 9) await breathe();
    }
  }, 600_000);

  it('≤ 35 maillages sources et ≤ 85 000 triangles par carte ; une pose par prop', () => {
    let sumMeshes = 0, maxMeshes = 0, sumTris = 0, maxTris = 0, maxProc = 0, maxTotal = 0;
    for (const m of maps) {
      const b = legacyBudget(m);
      let props = 0;
      for (const row of m.tiles) for (const t of row) if (t.prop) props++;
      expect(b.semisInstances, m.seed).toBe(props);
      expect(legacyPropPoses(m)).toHaveLength(props);
      // les pièces du semis sont bien comptées dans les sources
      expect(legacyPropPieces(m).every(id => kitPiece(id))).toBe(true);
      expect(b.kitSourceMeshes, m.seed).toBeLessThanOrEqual(KIT_MAX_SOURCE_MESHES);
      expect(b.triangles, m.seed).toBeLessThanOrEqual(KIT_TRIANGLE_BUDGET);
      expect(b.ok).toBe(true);
      sumMeshes += b.kitSourceMeshes; maxMeshes = Math.max(maxMeshes, b.kitSourceMeshes);
      sumTris += b.triangles; maxTris = Math.max(maxTris, b.triangles);
      maxProc = Math.max(maxProc, b.proceduralSources);
      maxTotal = Math.max(maxTotal, b.kitSourceMeshes + b.proceduralSources);
    }
    console.log(`[V1-semis] semis + poses, s0…s199 : sources kit moyenne ${(sumMeshes / maps.length).toFixed(1)}, max ${maxMeshes} ; ` +
      `gabarits procéduraux max ${maxProc} ; sources totales max ${maxTotal} ; triangles moyenne ${Math.round(sumTris / maps.length)}, max ${maxTris}`);
  });
});
