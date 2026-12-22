/**
 * P2 — R4 : le héros est le chevalier KayKit, fusionné en un seul maillage skinné, affiché à 2,5 de haut.
 * NullEngine (Node, sans WebGL) ; le GLB distribué (`public/characters/knight.glb`) est lu sur disque et
 * injecté en octets : pas de fetch.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader';
import { MapGenerator } from '../../core/generator/map-generator';
import { GeneratedMap } from '../../core/types';
import { DEFAULT_TERRACE_STEPS, SurfaceOptions, footprintCenterWorld } from '../../core/terrain/surface';
import { heroBaseY } from '../../core/movement/terrain';
import { HERO_DISPLAY_HEIGHT, HeroCharacter, loadHeroCharacter, mergeCharacter, skinnedWorldBounds } from '../hero-character';
import { GaitBlender, HERO_ANIMATIONS } from '../../core/movement/gait';
import { MultiMaterial } from '@babylonjs/core/Materials/multiMaterial';
import { PropsRenderer } from '../props-mesh';

const SEEDS = ['s0', 's3', 's7', 's10', 's15'];
const MODES: [string, SurfaceOptions][] = [
  ['organique', { terraceMode: false, terraceSteps: DEFAULT_TERRACE_STEPS }],
  ['terrasses', { terraceMode: true, terraceSteps: DEFAULT_TERRACE_STEPS }]
];
const HEIGHT_TOL = 0.05;
const BASE_TOL = 0.02;
const NODE_FS = 'node:fs';

let engine: NullEngine;
let maps: GeneratedMap[];
let bytes: Uint8Array;

beforeAll(async () => {
  engine = new NullEngine();
  maps = SEEDS.map(seed => MapGenerator.generate({ seed }));
  const { readFileSync } = (await import(/* @vite-ignore */ NODE_FS)) as { readFileSync: (p: URL) => Uint8Array };
  bytes = new Uint8Array(readFileSync(new URL('../../../public/characters/knight.glb', import.meta.url)));
});
afterAll(() => engine.dispose());

/** Maillages rendus sous un nœud : actifs et porteurs de géométrie. */
const rendered = (root: AbstractMesh) =>
  [root, ...root.getChildMeshes(false)].filter(m => m.isEnabled() && m.isVisible && m.getTotalVertices() > 0);

/** Positions monde skinnées sur le CPU. */
function skinnedWorldPositions(mesh: Mesh): Float32Array {
  mesh.computeWorldMatrix(true);
  mesh.skeleton!.prepare(true);
  const local = mesh.getPositionData(true, false)!;
  const out = new Float32Array(local.length);
  const wm = mesh.getWorldMatrix();
  const v = new Vector3();
  for (let i = 0; i < local.length; i += 3) {
    Vector3.TransformCoordinatesFromFloatsToRef(local[i], local[i + 1], local[i + 2], wm, v);
    out[i] = v.x; out[i + 1] = v.y; out[i + 2] = v.z;
  }
  return out;
}

async function rawContainer(scene: Scene) {
  await import('@babylonjs/loaders/glTF/glTFFileLoader');
  await import('@babylonjs/loaders/glTF/2.0');
  const c = await LoadAssetContainerAsync(new Uint8Array(bytes), scene, { pluginExtension: '.glb' });
  c.addAllToScene();
  return c;
}

describe('R4 — fusion du personnage', () => {
  let scene: Scene;
  let ch: HeroCharacter;
  beforeAll(async () => {
    scene = new Scene(engine);
    ch = await loadHeroCharacter(scene, new Uint8Array(bytes));
  });
  afterAll(() => scene.dispose());

  it('un seul maillage rendu, un matériau, squelette présent, animation de repos', () => {
    const r = rendered(ch.root);
    expect(r.map(m => m.name)).toEqual([ch.mesh.name]);
    expect(ch.mesh.skeleton).toBe(ch.skeleton);
    expect(ch.skeleton.bones.length).toBeGreaterThan(10);
    expect(ch.mesh.material).not.toBeNull();
    expect(ch.idle?.name).toBe('Idle');
    // 6 parties skinnées + 4 accessoires rigides (bouclier, épée, casque, cape)
    expect(ch.report.parts.filter(p => p.skinned)).toHaveLength(6);
    expect(ch.report.parts.filter(p => !p.skinned).map(p => p.name).sort()).toEqual(['1H_Sword', 'Knight_Cape', 'Knight_Helmet', 'Round_Shield']);
  });

  it('nombre de sommets = somme des parties d\'origine (comptées sur un chargement brut indépendant)', async () => {
    const s2 = new Scene(engine);
    const c = await rawContainer(s2);
    const parts = c.meshes.filter(m => m.getTotalVertices() > 0);
    expect(parts).toHaveLength(10);
    const sum = parts.reduce((a, m) => a + m.getTotalVertices(), 0);
    const tris = parts.reduce((a, m) => a + m.getTotalIndices() / 3, 0);
    expect(ch.mesh.getTotalVertices()).toBe(sum);
    expect(ch.mesh.getTotalIndices() / 3).toBe(tris);
    s2.dispose();
  });

  it('poids d\'os présents pour tous les sommets (somme 1, indices dans le squelette)', () => {
    const n = ch.mesh.getTotalVertices();
    const w = ch.mesh.getVerticesData(VertexBuffer.MatricesWeightsKind)!;
    const idx = ch.mesh.getVerticesData(VertexBuffer.MatricesIndicesKind)!;
    expect(w.length).toBe(n * 4);
    expect(idx.length).toBe(n * 4);
    for (let i = 0; i < n; i++) {
      const s = w[i * 4] + w[i * 4 + 1] + w[i * 4 + 2] + w[i * 4 + 3];
      expect(Math.abs(s - 1), `sommet ${i}`).toBeLessThan(1e-3);
      for (let k = 0; k < 4; k++) if (w[i * 4 + k] > 0) expect(idx[i * 4 + k]).toBeLessThan(ch.skeleton.bones.length);
    }
  });

  it('hauteur monde = 2,5 ± 0,05 et base à y = 0 du nœud (pose de repos)', () => {
    ch.root.position.set(0, 0, 0);
    ch.root.computeWorldMatrix(true);
    const b = skinnedWorldBounds(ch.mesh);
    expect(Math.abs(b.max.y - b.min.y - HERO_DISPLAY_HEIGHT)).toBeLessThanOrEqual(HEIGHT_TOL);
    expect(Math.abs(b.min.y)).toBeLessThanOrEqual(BASE_TOL);
    // tient dans l'empreinte 2×2 en plan
    expect(b.max.x - b.min.x).toBeLessThanOrEqual(2.2);
    expect(b.max.z - b.min.z).toBeLessThanOrEqual(2.2);
  });
});

describe('[SPEC-MAP-003] animations du déplacement', () => {
  let scene: Scene;
  let ch: HeroCharacter;
  beforeAll(async () => {
    scene = new Scene(engine);
    ch = await loadHeroCharacter(scene, new Uint8Array(bytes));
  });
  afterAll(() => scene.dispose());

  /** Matrices d'os finies et positions monde skinnées, après application des poids (liaisons tardives). */
  const poseAfter = (frame: Parameters<HeroCharacter['animate']>[0]) => {
    ch.animate(frame);
    scene.animate();
    for (const b of ch.skeleton.bones) b.getTransformNode()?.computeWorldMatrix(true);
    const mats = ch.skeleton.getTransformMatrices(ch.mesh);
    return { finite: Array.from(mats).every(Number.isFinite), pos: skinnedWorldPositions(ch.mesh) };
  };

  it('garde exactement le repos et les allures du jeu, sans la marche', () => {
    expect([...ch.groups.keys()].sort()).toEqual([...HERO_ANIMATIONS].sort());
  });

  it('un seul maillage, un sous-maillage, un matériau simple : un draw call, en mouvement comme au repos', () => {
    const blender = new GaitBlender();
    for (let i = 0; i < 30; i++) poseAfter(blender.update(1 / 30, 3.2, i * 3.2 / 30));
    const r = rendered(ch.root);
    expect(r.map(m => m.name)).toEqual([ch.mesh.name]);
    expect(ch.mesh.subMeshes).toHaveLength(1);
    expect(ch.mesh.material).not.toBeInstanceOf(MultiMaterial);
  });

  it('poids nuls et mélanges : jamais d\'os en NaN (piège du goToFrame à poids nul)', () => {
    const frames = [
      { weights: { Idle: 0, Running_B: 0, Running_A: 1 }, phases: { Idle: 0, Running_B: 0, Running_A: 0.3 } },
      { weights: { Idle: 0.5, Running_B: 0, Running_A: 0.5 }, phases: { Idle: 0.2, Running_B: 0.1, Running_A: 0.6 } },
      { weights: { Idle: 1, Running_B: 0, Running_A: 0 }, phases: { Idle: 0.7, Running_B: 0, Running_A: 0 } },
      { weights: { Idle: 0, Running_B: 1, Running_A: 0 }, phases: { Idle: 0, Running_B: 0.9, Running_A: 0 } }
    ];
    for (const f of frames) expect(poseAfter(f).finite).toBe(true);
  });

  it('la phase imposée fait bouger le corps ; la même phase redonne la même pose (pas de dérive du moteur)', () => {
    const at = (ph: number) => poseAfter({ weights: { Idle: 0, Running_B: 0, Running_A: 1 }, phases: { Idle: 0, Running_B: 0, Running_A: ph } }).pos;
    const a = at(0.1), b = at(0.6), a2 = at(0.1);
    let moved = 0, drift = 0;
    for (let i = 0; i < a.length; i++) { moved = Math.max(moved, Math.abs(a[i] - b[i])); drift = Math.max(drift, Math.abs(a[i] - a2[i])); }
    expect(moved).toBeGreaterThan(0.05);
    expect(drift).toBeLessThan(1e-4);
  });
});

describe('R4 — les accessoires suivent leur os à travers l\'animation', () => {
  it('même position avant/après fusion, puis solidaires de l\'os à une autre image', async () => {
    const scene = new Scene(engine);
    const c = await rawContainer(scene);
    for (const g of c.animationGroups) g.stop();
    const idle = c.animationGroups.find(g => g.name === 'Idle')!;
    idle.start(true); idle.goToFrame(0); idle.pause();
    for (const n of c.transformNodes) n.computeWorldMatrix(true);
    const rigid = c.meshes.filter((m): m is Mesh => m instanceof Mesh && m.getTotalVertices() > 0 && !m.skeleton);
    expect(rigid).toHaveLength(4);
    // positions monde des accessoires et leur repère d'os à l'image 0
    const ref = rigid.map(m => {
      const wm = m.computeWorldMatrix(true);
      const p = m.getVerticesData(VertexBuffer.PositionKind)!;
      const world: Vector3[] = [];
      for (let i = 0; i < p.length; i += 3) world.push(Vector3.TransformCoordinates(new Vector3(p[i], p[i + 1], p[i + 2]), wm));
      const boneNode = m.parent!;
      const inv = (boneNode as AbstractMesh).computeWorldMatrix(true).clone().invert();
      return { name: m.name, world, inBone: world.map(w => Vector3.TransformCoordinates(w, inv)), boneNode: boneNode as AbstractMesh };
    });
    const skinnedCount = c.meshes.filter(m => m instanceof Mesh && !!(m as Mesh).skeleton).reduce((a, m) => a + m.getTotalVertices(), 0);
    const { mesh, report } = mergeCharacter(scene, c.meshes.filter(m => m.getTotalVertices() > 0));
    const order = report.parts.filter(p => !p.skinned).map(p => p.name);

    const check = (pos: Float32Array, expected: (r: (typeof ref)[number], i: number) => Vector3) => {
      let off = skinnedCount, maxErr = 0;
      for (const name of order) {
        const r = ref.find(x => x.name === name)!;
        for (let i = 0; i < r.world.length; i++) {
          const e = expected(r, i);
          maxErr = Math.max(maxErr, Math.abs(pos[(off + i) * 3] - e.x), Math.abs(pos[(off + i) * 3 + 1] - e.y), Math.abs(pos[(off + i) * 3 + 2] - e.z));
        }
        off += r.world.length;
      }
      return maxErr;
    };

    const at0 = skinnedWorldPositions(mesh);
    expect(check(at0, (r, i) => r.world[i])).toBeLessThan(1e-4);

    // une autre image de la pose de repos : l'animation bouge, les accessoires restent sur leur os
    idle.goToFrame((idle.from + idle.to) / 2);
    for (const n of c.transformNodes) n.computeWorldMatrix(true);
    const atMid = skinnedWorldPositions(mesh);
    let moved = 0;
    for (let i = 0; i < at0.length; i++) moved = Math.max(moved, Math.abs(at0[i] - atMid[i]));
    expect(moved, 'l\'animation de repos déplace des sommets').toBeGreaterThan(0.005);
    const err = check(atMid, (r, i) => Vector3.TransformCoordinates(r.inBone[i], r.boneNode.computeWorldMatrix(true)));
    expect(err).toBeLessThan(1e-4);
    scene.dispose();
  });
});

describe.each(MODES)('R4 — le héros posé par sa base (%s)', (_name, opts) => {
  let scene: Scene;
  let ch: HeroCharacter;
  beforeAll(async () => {
    scene = new Scene(engine);
    ch = await loadHeroCharacter(scene, new Uint8Array(bytes));
  });
  afterAll(() => scene.dispose());

  // [SPEC-RND-004] base = heroBaseY (= footprintBaseY en terrasses ; surface sous le cercle des pieds en organique)
  it('personnage : centre de l\'empreinte 2×2, base = heroBaseY ± 0,02, hauteur 2,5', () => {
    const props = new PropsRenderer(scene);
    props.setSurfaceOptions(opts);
    props.setHeroCharacter(ch);
    for (const m of maps) {
      for (const p of [m.heroSpawn, { x: m.objective.x, y: m.objective.y }]) {
        const x = Math.min(p.x, m.width - 2), y = Math.min(p.y, m.height - 2);
        const node = props.renderHeroPawn(x, y, m);
        expect(node).toBe(ch.root);
        const c = footprintCenterWorld(m, x, y, 2, 2);
        expect(node.position.x).toBeCloseTo(c.x, 9);
        expect(node.position.z).toBeCloseTo(c.z, 9);
        node.computeWorldMatrix(true);
        const b = skinnedWorldBounds(ch.mesh);
        expect(Math.abs(b.min.y - heroBaseY(m, x, y, opts, Math.PI / 2)), `${m.seed} (${x}, ${y})`).toBeLessThanOrEqual(BASE_TOL);
        expect(Math.abs(b.max.y - b.min.y - HERO_DISPLAY_HEIGHT)).toBeLessThanOrEqual(HEIGHT_TOL);
        expect(Math.abs((b.min.x + b.max.x) / 2 - c.x)).toBeLessThanOrEqual(0.05);
        expect(Math.abs((b.min.z + b.max.z) / 2 - c.z)).toBeLessThanOrEqual(0.05);
      }
    }
  });

  it('créé une fois puis déplacé : ni maillage ni matériau de plus après 100 pas et 3 cartes', () => {
    const props = new PropsRenderer(scene);
    props.setSurfaceOptions(opts);
    props.setHeroCharacter(ch);
    props.renderHeroPawn(maps[0].heroSpawn.x, maps[0].heroSpawn.y, maps[0]);
    const meshes = scene.meshes.length, mats = scene.materials.length;
    for (let k = 0; k < 3; k++) {
      const m = maps[k];
      props.clear();
      for (let i = 0; i < 100; i++) props.renderHeroPawn((m.heroSpawn.x + i) % (m.width - 2), m.heroSpawn.y, m);
    }
    expect(scene.meshes.length).toBe(meshes);
    expect(scene.materials.length).toBe(mats);
  });
});

describe.each(MODES)('R4 — repli : pion procédural (%s)', (_name, opts) => {
  it('GLB illisible : le chargement échoue proprement et le pion procédural est placé au même endroit', async () => {
    const scene = new Scene(engine);
    const before = scene.meshes.length;
    await expect(loadHeroCharacter(scene, new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]))).rejects.toBeTruthy();
    expect(scene.meshes.length).toBe(before);
    const props = new PropsRenderer(scene);
    props.setSurfaceOptions(opts);
    for (const m of maps) {
      const { x, y } = m.heroSpawn;
      const pawn = props.renderHeroPawn(x, y, m);
      expect(pawn.name).toBe('hero_pawn_base');
      const c = footprintCenterWorld(m, x, y, 2, 2);
      expect(pawn.position.x).toBeCloseTo(c.x, 9);
      expect(pawn.position.z).toBeCloseTo(c.z, 9);
      pawn.computeWorldMatrix(true);
      for (const d of pawn.getChildMeshes(false)) d.computeWorldMatrix(true);
      expect(Math.abs(pawn.getHierarchyBoundingVectors(true).min.y - heroBaseY(m, x, y, opts, Math.PI / 2))).toBeLessThanOrEqual(BASE_TOL);
    }
    // un seul pion pour toutes les cartes
    expect(scene.meshes.filter(m => m.name === 'hero_pawn_base')).toHaveLength(1);
    scene.dispose();
  });

  it('le personnage arrivé remplace le pion, à la dernière position', async () => {
    const scene = new Scene(engine);
    const props = new PropsRenderer(scene);
    props.setSurfaceOptions(opts);
    const m = maps[1];
    const pawn = props.renderHeroPawn(m.heroSpawn.x, m.heroSpawn.y, m);
    const ch = await loadHeroCharacter(scene, new Uint8Array(bytes));
    props.setHeroCharacter(ch);
    expect(pawn.isEnabled()).toBe(false);
    expect(ch.root.position.equalsWithEpsilon(pawn.position, 1e-9)).toBe(true);
    scene.dispose();
  });
});
