/**
 * V1-semis — C2 : l'ancien semis (`tile.prop`) affiché par les pièces du kit en thin instances,
 * sous NullEngine (géométrie réelle, pas de WebGL). Séquence de chargement = celle de DioramaScene
 * (`loadMapObjects`, `refreshMapProps`). Kit lu sur disque (`public/kit/`), comme dans kit.test.ts.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { breathe } from '../../core/__tests__/breathe';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { MapGenerator } from '../../core/generator/map-generator';
import { BuildingSystem } from '../../core/construction/building-system';
import type { GeneratedMap } from '../../core/types';
import { kitSourceMeshOf } from '../../core/dressing/kit';
import { LEGACY_PROCEDURAL_TRIS, legacyPropPieces, legacyPropPoses } from '../../core/dressing/legacy-props';
import { DEFAULT_TERRACE_STEPS, SurfaceOptions, footprintBaseY, surfaceY, tileToWorld } from '../../core/terrain/surface';
import { KitData, KitIndex, kitFromBuffers } from '../kit/kit-data';
import { KitRenderer, KitSourceMetadata } from '../kit/kit-renderer';
import { PropInstanceInfo, PropProceduralMetadata, PropsRenderer } from '../props-mesh';
import { BuildingRenderer } from '../building-renderer';
import { MapObjectRenderers, loadMapObjects, refreshMapProps } from '../map-objects';

const SEEDS = Array.from({ length: 10 }, (_, i) => `s${i}`);
const MODES: [string, SurfaceOptions][] = [
  ['organique', { terraceMode: false, terraceSteps: DEFAULT_TERRACE_STEPS }],
  ['terrasses', { terraceMode: true, terraceSteps: DEFAULT_TERRACE_STEPS }]
];
const BASE_TOL = 0.02;
const KIT_DIR = new URL('../../../public/kit/', import.meta.url);
const NODE_FS = 'node:fs';

let engine: NullEngine;
let maps: GeneratedMap[];
let kit: KitData;

beforeAll(async () => {
  engine = new NullEngine();
  maps = [];
  for (const seed of SEEDS) { maps.push(MapGenerator.generate({ seed })); await breathe(); }
  const { readFileSync } = (await import(/* @vite-ignore */ NODE_FS)) as { readFileSync: (p: URL, enc?: string) => any };
  const index = JSON.parse(readFileSync(new URL('kit.json', KIT_DIR), 'utf8')) as KitIndex;
  const b = readFileSync(new URL(index.bin, KIT_DIR)) as Uint8Array;
  kit = kitFromBuffers(index, b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer, null);
}, 120_000);
afterAll(() => engine.dispose());

function renderers(scene: Scene, withKit: boolean): MapObjectRenderers {
  const k = new KitRenderer(scene);
  k.setKit(withKit ? kit : null);
  return { kit: k, props: new PropsRenderer(scene, k), buildings: new BuildingRenderer(scene) };
}

const propCount = (m: GeneratedMap) => m.tiles.flat().filter(t => t.prop).length;

/** Bas monde de la thin instance n° `index` (sommets transformés) et centre de sa matrice. */
function instanceAt(mesh: Mesh, index: number): { x: number; z: number; minY: number } {
  const wm = mesh.thinInstanceGetWorldMatrices()[index];
  const p = mesh.getVerticesData(VertexBuffer.PositionKind)!;
  const v = new Vector3();
  let lo = Infinity;
  for (let i = 0; i < p.length; i += 3) lo = Math.min(lo, Vector3.TransformCoordinatesFromFloatsToRef(p[i], p[i + 1], p[i + 2], wm, v).y);
  return { x: wm.m[12], z: wm.m[14], minY: lo };
}

/** Instances du semis réellement présentes dans les tampons des maillages. */
function semisInstancesInBuffers(r: MapObjectRenderers): number {
  let n = 0;
  for (const s of r.kit.getSourceMeshes()) n += (s.metadata as KitSourceMetadata).loose.length;
  for (const m of r.props.getPropMeshes()) {
    const meta = m.metadata as PropProceduralMetadata | KitSourceMetadata;
    if ('procedural' in meta) {
      expect(m.thinInstanceCount).toBe(meta.instances.length);
      n += meta.instances.length;
    }
  }
  return n;
}

function checkBases(m: GeneratedMap, opts: SurfaceOptions, list: readonly PropInstanceInfo[]): number {
  let n = 0;
  for (const it of list) {
    const c = tileToWorld(m, it.tileX, it.tileY);
    const at = instanceAt(it.mesh, it.index);
    expect(at.x).toBeCloseTo(c.x, 5);
    expect(at.z).toBeCloseTo(c.z, 5);
    const ref = it.footprint
      ? footprintBaseY(m, it.footprint.x, it.footprint.y, it.footprint.w, it.footprint.h, opts)
      : surfaceY(m, c.x, c.z, opts);
    const d = at.minY - (ref - it.sink);
    expect(Math.abs(d), `${m.seed} ${it.prop} (${it.tileX}, ${it.tileY}) ${it.pieceId} écart ${d}`).toBeLessThanOrEqual(BASE_TOL);
    n++;
  }
  return n;
}

describe.each(MODES)('C2 — semis en thin instances (%s)', { timeout: 120_000 }, (_n, opts) => {
  for (const withKit of [true, false]) {
    it(`${withKit ? 'kit chargé' : 'repli sans kit'} : une instance par prop, sources ≤ pièces distinctes, base à ± 0,02`, async () => {
      let checked = 0;
      for (const m of maps) {
        await breathe();
        const scene = new Scene(engine);
        const r = renderers(scene, withKit);
        loadMapObjects(r, m, 'BOTW_DIORAMA', opts);
        const list = r.props.getPropInstances();
        expect(list.length, m.seed).toBe(propCount(m));
        expect(list.length).toBe(legacyPropPoses(m).length);
        expect(semisInstancesInBuffers(r), m.seed).toBe(propCount(m));
        expect(r.kit.getStats().looseInstances + list.filter(i => i.pieceId === null).length).toBe(propCount(m));
        // maillages portant le semis ≤ pièces distinctes (par maillage source) + gabarits procéduraux
        const pieces = legacyPropPieces(m);
        const srcMeshes = new Set(pieces.map(id => kitSourceMeshOf(id)));
        const procKinds = new Set(legacyPropPoses(m).filter(p => p.procedural).map(p => p.procedural));
        const semisMeshes = r.props.getPropMeshes();
        expect(semisMeshes.length, m.seed).toBeLessThanOrEqual(srcMeshes.size + procKinds.size);
        expect(semisMeshes.length).toBeLessThanOrEqual(pieces.length + procKinds.size);
        // aucun clone : un maillage par source, et tous en thin instances
        for (const s of semisMeshes) expect(s.thinInstanceCount).toBeGreaterThan(0);
        expect(r.kit.getStats().fallbackSources > 0).toBe(!withKit);
        checked += checkBases(m, opts, list);
        scene.dispose();
      }
      expect(checked).toBeGreaterThan(1000);
    });
  }
});

describe('C2 — mises à jour sans fuite', { timeout: 120_000 }, () => {
  it('20 rechargements de cartes différentes : maillages = sources de la carte courante, matériaux constants', async () => {
    const opts = { terraceMode: true, terraceSteps: DEFAULT_TERRACE_STEPS };
    const scene = new Scene(engine);
    const r = renderers(scene, true);
    const counts: { meshes: number; materials: number; expected: number }[] = [];
    for (let k = 0; k < 20; k++) {
      await breathe();
      const m = maps[k % maps.length];
      // alterner les modes et les graines pour changer les pièces utilisées
      loadMapObjects(r, m, 'BOTW_DIORAMA', k % 2 ? opts : { ...opts, terraceMode: false });
      const procedural = r.props.getPropMeshes().filter(s => 'procedural' in (s.metadata as object)).length;
      counts.push({ meshes: scene.meshes.length, materials: scene.materials.length, expected: r.kit.getSourceMeshes().length + procedural });
    }
    // hors sources et gabarits, le reste (pion du héros…) ne change pas
    const others = counts.map(c => c.meshes - c.expected);
    expect(new Set(others).size, JSON.stringify(others)).toBe(1);
    expect(new Set(counts.map(c => c.materials)).size, JSON.stringify(counts.map(c => c.materials))).toBe(1);
    scene.dispose();
  });

  it('construction en jeu : prop ajouté (palissade) ou recouvert, semis réaffiché sans maillage ni matériau de plus', async () => {
    const opts = { terraceMode: true, terraceSteps: DEFAULT_TERRACE_STEPS };
    let tried = 0;
    for (const m0 of maps.slice(0, 5)) {
      await breathe();
      const m = MapGenerator.generate({ seed: m0.seed });
      const scene = new Scene(engine);
      const r = renderers(scene, true);
      loadMapObjects(r, m, 'BOTW_DIORAMA', opts);
      refreshMapProps(r, m); // premier rafraîchissement : rien ne change
      const meshes = scene.meshes.length, mats = scene.materials.length;
      // une palissade sur une tuile constructible sans prop : tile.prop devient BOULDER
      let spot: { x: number; y: number } | null = null;
      for (let y = 1; y < m.height - 1 && !spot; y++) for (let x = 1; x < m.width - 1 && !spot; x++) {
        if (!m.tiles[y][x].prop && BuildingSystem.canBuild('STRUCTURE_PALISADE', x, y, m).valid) spot = { x, y };
      }
      if (!spot) { scene.dispose(); continue; }
      tried++;
      const before = r.props.getPropInstances().length;
      const placed = BuildingSystem.placeBuilding('STRUCTURE_PALISADE', spot.x, spot.y, m)!;
      expect(m.tiles[spot.y][spot.x].prop).toBe('BOULDER');
      const root = r.buildings.renderBuilding(placed, m);
      refreshMapProps(r, m);
      // le prop ajouté est recouvert par le bâtiment : il n'est pas affiché par-dessus
      expect(r.props.getPropInstances().length).toBe(before);
      expect(r.props.getPropInstances().some(i => i.tileX === spot!.x && i.tileY === spot!.y)).toBe(false);
      // le joueur retire un arbre (changement de tile.prop) : une instance de moins
      const tree = r.props.getPropInstances().find(i => i.prop.startsWith('TREE_'))!;
      m.tiles[tree.tileY][tree.tileX].prop = null;
      refreshMapProps(r, m);
      expect(r.props.getPropInstances().length).toBe(before - 1);
      expect(semisInstancesInBuffers(r)).toBe(before - 1);
      // seuls les maillages et matériaux du bâtiment ont été ajoutés
      const bldMeshes = 1 + root.getChildMeshes(false).length;
      const bldMats = new Set(root.getChildMeshes(false).map(c => c.material).filter(Boolean)).size;
      expect(scene.meshes.length).toBe(meshes + bldMeshes);
      expect(scene.materials.length).toBe(mats + bldMats);
      // rechargement : le bâtiment et ses matériaux partent avec lui
      loadMapObjects(r, m, 'BOTW_DIORAMA', opts);
      expect(scene.materials.length).toBe(mats);
      scene.dispose();
    }
    expect(tried).toBeGreaterThan(0);
  });

  it('le kit arrive après le premier affichage : le semis passe des boîtes au kit, mêmes comptes', async () => {
    const opts = { terraceMode: true, terraceSteps: DEFAULT_TERRACE_STEPS };
    const scene = new Scene(engine);
    const r = renderers(scene, false);
    const m = maps[3];
    loadMapObjects(r, m, 'BOTW_DIORAMA', opts);
    expect(r.kit.getStats().fallbackSources).toBeGreaterThan(0);
    expect(semisInstancesInBuffers(r)).toBe(propCount(m));
    r.kit.setKit(kit);
    expect(r.kit.getStats().fallbackSources).toBe(0);
    expect(semisInstancesInBuffers(r)).toBe(propCount(m));
    expect(r.kit.getStats().looseInstances).toBe(propCount(m) - legacyPropPoses(m).filter(p => p.procedural).length);
    scene.dispose();
  });

  it('triangles déclarés des gabarits procéduraux = géométrie rendue', async () => {
    const scene = new Scene(engine);
    const r = renderers(scene, true);
    loadMapObjects(r, maps[0], 'BOTW_DIORAMA', { terraceMode: true, terraceSteps: DEFAULT_TERRACE_STEPS });
    const seen = new Set<string>();
    for (const s of r.props.getPropMeshes()) {
      const meta = s.metadata as PropProceduralMetadata;
      if (!('procedural' in meta)) continue;
      expect(s.getTotalIndices() / 3, meta.procedural).toBe(LEGACY_PROCEDURAL_TRIS[meta.procedural]);
      seen.add(meta.procedural);
    }
    expect([...seen].sort()).toEqual(['objective', 'ore']);
    scene.dispose();
  });
});
