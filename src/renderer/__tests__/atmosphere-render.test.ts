/**
 * [SPEC-RND-007] Atmosphère affichée (maquette A4), sans GPU : formule de lisibilité du shader = celle du cœur,
 * défaut inchangé (midi clair = constantes du rendu validé, aucun défine d'atmosphère), paramètres du cœur poussés dans
 * les uniformes, masque de lisibilité téléversé à la place d'overlay.B, état borné par le masque. Le rendu lui-même est
 * jugé sur captures (tools/probes/a4-rendu.ts).
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
import type { UniformBuffer } from '@babylonjs/core/Materials/uniformBuffer';
import { MapGenerator } from '../../core/generator/map-generator';
import type { GeneratedMap } from '../../core/types';
import { KEY_LEVEL, computeBoardMaps, emitsLight, placementRect } from '../../core/board';
import { DEFAULT_SURFACE_OPTIONS } from '../../core/terrain/surface';
import {
  REFERENCE_ATMOSPHERES,
  REFERENCE_NAMES,
  atmosphereForMap,
  atmosphereUniforms,
  checkAtmosphere,
  legibilityAttenuation,
  legibilityBoard
} from '../../core/atmosphere';
import { BOARD_GLSL } from '../board/board-glsl';
import { BoardShading, TOON_LEVELS } from '../board/board-shading';
import { atmosphereActive } from '../board/board-plugin';
import {
  ATMOSPHERE_CHOICES,
  DEFAULT_ATMOSPHERE,
  SCENE_LOOK_REFERENCE,
  atmosphereFromUrl,
  legibilityCapGlsl,
  resolveAtmosphere,
  sceneLook
} from '../board/atmosphere-render';

let engine: NullEngine;
let map: GeneratedMap;

beforeAll(() => {
  engine = new NullEngine();
  map = MapGenerator.generate({ seed: 's1' });
});
afterAll(() => engine.dispose());

function newScene(): Scene {
  const scene = new Scene(engine);
  new ArcRotateCamera('c', 0, 1, 10, Vector3.Zero(), scene);
  new HemisphericLight('h', new Vector3(0, 1, 0), scene);
  return scene;
}
function markReady(...textures: (BaseTexture | null | undefined)[]): void {
  for (const t of textures) { const it = t?.getInternalTexture(); if (it) it.isReady = true; }
}
async function fragmentOf(mesh: Mesh): Promise<string> {
  const mat = mesh.material as StandardMaterial;
  mesh.getScene().incrementRenderId();
  for (let i = 0; i < 200 && !mat.isReadyForSubMesh(mesh, mesh.subMeshes[0], !!mesh.hasThinInstances); i++) await new Promise(r => setTimeout(r, 10));
  const effect = mesh.subMeshes[0].effect;
  expect(effect?.isReady()).toBe(true);
  return `${effect!.defines}\n${effect!.fragmentSourceCode}`;
}
const defined = (s: string, name: string) => new RegExp(`^#define ${name}\\b`, 'm').test(s);
const f32 = (v: readonly number[]) => v.map(Math.fround);

/** Enregistre les `updateFloat4` d'une liaison du greffon. */
function bindValues(shading: BoardShading, material: StandardMaterial, scene: Scene): Record<string, number[]> {
  const got: Record<string, number[]> = {};
  const ubo = { updateFloat4: (n: string, x: number, y: number, z: number, w: number) => { got[n] = [x, y, z, w]; }, setTexture: () => {} } as unknown as UniformBuffer;
  shading.pluginOf(material)!.bindForSubMesh(ubo, scene, scene.getEngine(), null as never);
  return got;
}

describe('[SPEC-RND-007] lisibilité : la formule du shader est celle du cœur', () => {
  it('hcLegibilityCap, évalué tel qu\'écrit dans la bibliothèque, rend legibilityAttenuation sur les 256 octets (et en bilinéaire)', () => {
    const src = legibilityCapGlsl();
    // le corps est dans la bibliothèque (branche HC_BOARD_ATMOS), mot pour mot
    expect(BOARD_GLSL).toContain(src);
    // GLSL → JS : types retirés, même texte sinon
    const body = src.slice(src.indexOf('{') + 1, src.lastIndexOf('}')).replace(/\bfloat\s+/g, 'let ');
    const cap = new Function('legibility', body) as (l: number) => number;
    for (let m = 0; m <= 255; m++) expect(Math.abs(cap(m / 255) - legibilityAttenuation(m))).toBeLessThan(1e-6);
    // entre deux octets (lecture bilinéaire) : linéaire par morceaux, monotone, bornée par ses extrémités
    for (let m = 0; m < 255; m++) {
      const mid = cap((m + 0.5) / 255);
      expect(mid).toBeLessThanOrEqual(legibilityAttenuation(m) + 1e-9);
      expect(mid).toBeGreaterThanOrEqual(legibilityAttenuation(m + 1) - 1e-9);
    }
    // mutation : une constante recopiée de travers ferait diverger la formule
    const wrong = new Function('legibility', body.replace('0.150000', '0.250000')) as (l: number) => number;
    expect(Math.abs(wrong(1) - legibilityAttenuation(255))).toBeGreaterThan(0.05);
  });
});

describe('[SPEC-RND-007] défaut : midi clair, rendu validé inchangé', () => {
  it('sans paramètre d\'URL : midi ; valeur inconnue : midi ; les cinq choix', () => {
    expect(DEFAULT_ATMOSPHERE).toBe('midi');
    expect(atmosphereFromUrl(null)).toBe('midi');
    expect(atmosphereFromUrl('orage')).toBe('midi');
    expect(ATMOSPHERE_CHOICES).toEqual(['midi', 'pluie', 'brume', 'nuit', 'carte']);
    for (const c of ATMOSPHERE_CHOICES) expect(atmosphereFromUrl(c)).toBe(c);
  });

  it('midi : bandes du toon, gain, fond et lumières de Babylon exactement ceux du rendu validé ; ni brume ni nuage', () => {
    const r = resolveAtmosphere('midi', map, legibilityBoard(map, computeBoardMaps(map, { surface: DEFAULT_SURFACE_OPTIONS }), DEFAULT_SURFACE_OPTIONS), DEFAULT_SURFACE_OPTIONS);
    const p = r.params;
    expect(f32(p.toonHi)).toEqual(f32([TOON_LEVELS.hi, TOON_LEVELS.hi, TOON_LEVELS.hi]));
    expect(f32(p.toonMid)).toEqual(f32([TOON_LEVELS.mid, TOON_LEVELS.mid, TOON_LEVELS.mid]));
    expect(f32(p.toonLo)).toEqual(f32([TOON_LEVELS.lo, TOON_LEVELS.lo, TOON_LEVELS.lo]));
    expect(f32(p.toonLoKit)).toEqual(f32([TOON_LEVELS.loKit, TOON_LEVELS.loKit, TOON_LEVELS.loKit]));
    expect(p.lightGain).toBe(1);
    expect(p.fog.density).toBe(0);
    expect(p.cloud.cover).toBe(0);
    expect(sceneLook(p)).toEqual({ clear: [...SCENE_LOOK_REFERENCE.clear], hemiDiffuse: [...SCENE_LOOK_REFERENCE.hemiDiffuse], hemiGround: [...SCENE_LOOK_REFERENCE.hemiGround], sunDiffuse: [...SCENE_LOOK_REFERENCE.sunDiffuse] });
  });

  it('NullEngine : sans choix, le greffon pousse les constantes du rendu validé et le shader n\'a pas le défine HC_BOARD_ATMOS', async () => {
    const scene = newScene();
    const box = CreateBox('t', { size: 1 }, scene);
    const mat = new StandardMaterial('terrain_mat', scene);
    box.material = mat;
    const shading = new BoardShading(scene);
    shading.setMap(map, DEFAULT_SURFACE_OPTIONS);
    shading.register(mat, 'terrain');
    shading.setMode('toon-eau');
    expect(shading.atmosphere).toBe('midi');
    markReady(shading.params.overlay, shading.params.boardLight, shading.params.tiles, shading.params.fluid);
    const u = bindValues(shading, mat, scene);
    expect(f32(u.hcToonHi)).toEqual(f32([1, 1, 1, 1]));
    expect(f32(u.hcToonMid)).toEqual(f32([0.72, 0.72, 0.72, 1]));
    expect(f32(u.hcToonLo)).toEqual(f32([0.45, 0.45, 0.45, 1]));
    expect(u.hcMapGains[1]).toBe(1);
    expect(u.hcFog[2]).toBe(0);
    expect(u.hcCloud[1]).toBe(0);
    expect(atmosphereActive(shading.params)).toBe(false);
    const frag = await fragmentOf(box);
    expect(defined(frag, 'HC_BOARD_MAPS')).toBe(true);
    expect(defined(frag, 'HC_BOARD_ATMOS')).toBe(false);
    scene.dispose();
  });
});

describe('[SPEC-RND-007] paramètres du cœur poussés dans les uniformes', () => {
  it('pluie, brume, nuit, carte : uniformes = atmosphereUniforms(params) de l\'état borné ; kit : bande basse du kit ; défine HC_BOARD_ATMOS seulement avec brume ou nuages', async () => {
    const scene = newScene();
    const terrain = CreateBox('t', { size: 1 }, scene);
    const kit = CreateBox('k', { size: 1 }, scene);
    const tm = new StandardMaterial('terrain_mat', scene), km = new StandardMaterial('kit_atlas', scene);
    terrain.material = tm; kit.material = km;
    const shading = new BoardShading(scene);
    shading.setMap(map, DEFAULT_SURFACE_OPTIONS);
    shading.register(tm, 'terrain');
    shading.register(km, 'kit');
    shading.setMode('toon-eau');
    markReady(shading.params.overlay, shading.params.boardLight, shading.params.tiles, shading.params.fluid);
    const fluidMat = shading.getFluidSurface()!.material as StandardMaterial;
    const expected = atmosphereForMap(map, { maps: shading.getMaps()! });
    for (const choice of ['pluie', 'brume', 'nuit', 'carte'] as const) {
      shading.setAtmosphere(choice);
      const r = shading.getResolvedAtmosphere()!;
      const want = atmosphereUniforms(r.params);
      const u = bindValues(shading, tm, scene);
      expect(u.hcToonHi).toEqual(want.hcToonHi);
      expect(u.hcToonMid).toEqual(want.hcToonMid);
      expect(u.hcToonLo).toEqual(want.hcToonLo);
      expect(u.hcMapGains[1]).toBe(r.params.lightGain);
      expect(u.hcFog.slice(0, 3)).toEqual(want.hcFog.slice(0, 3));
      expect(u.hcFogColor.slice(0, 3)).toEqual(want.hcFogColor.slice(0, 3));
      expect(u.hcCloud.slice(0, 3)).toEqual(want.hcCloud.slice(0, 3));
      expect(u.hcWind).toEqual(want.hcWind);
      expect(bindValues(shading, km, scene).hcToonLo).toEqual(want.hcToonLoKit);
      if (choice === 'carte') {
        expect(r.state).toEqual(expected.state);
        expect(r.params).toEqual(expected.params);
      } else expect(r.raw).toEqual(REFERENCE_ATMOSPHERES[choice]);
      const active = r.params.fog.density > 0 || r.params.cloud.cover > 0;
      expect(atmosphereActive(shading.params)).toBe(active);
      for (const [mesh, name] of [[terrain, 'terrain'], [kit, 'kit'], [shading.getFluidSurface()!.getMesh()!, 'eau']] as const) {
        const frag = await fragmentOf(mesh as Mesh);
        expect(defined(frag, 'HC_BOARD_ATMOS'), `${choice} ${name}`).toBe(active);
      }
    }
    expect(bindValues(shading, fluidMat, scene).hcToonHi).toBeDefined();
    // nuit : les feux portent la scène (gain 2,2), pas de brume ni de nuage dans l'état de référence
    shading.setAtmosphere('nuit');
    expect(bindValues(shading, tm, scene).hcMapGains[1]).toBeCloseTo(2.2, 12);
    // retour à midi : constantes du rendu validé, défine retiré
    shading.setAtmosphere('midi');
    expect(f32(bindValues(shading, tm, scene).hcToonMid)).toEqual(f32([0.72, 0.72, 0.72, 1]));
    expect(defined(await fragmentOf(terrain), 'HC_BOARD_ATMOS')).toBe(false);
    scene.dispose();
  });

  it('l\'état affiché est borné par le masque : brume de référence hors LIS brute, dans LIS-1 et LIS-2 affichée', () => {
    const maps = computeBoardMaps(map, { surface: DEFAULT_SURFACE_OPTIONS });
    const board = legibilityBoard(map, maps, DEFAULT_SURFACE_OPTIONS);
    const raw = checkAtmosphere(REFERENCE_ATMOSPHERES.brume, board);
    expect(raw.lis1 && raw.lis2).toBe(false);
    for (const name of REFERENCE_NAMES) {
      const r = resolveAtmosphere(name, map, board, DEFAULT_SURFACE_OPTIONS);
      expect(r.report!.lis1 && r.report!.lis2, name).toBe(true);
    }
    // sans masque (mode qui ne lit pas les cartes) : état brut, pas de rapport (le shader coupe brume et nuages)
    const noMask = resolveAtmosphere('brume', map, null, DEFAULT_SURFACE_OPTIONS);
    expect(noMask.state).toEqual(REFERENCE_ATMOSPHERES.brume);
    expect(noMask.report).toBeNull();
  });
});

describe('[SPEC-ATM-005] masque de lisibilité téléversé à la place d\'overlay.B', () => {
  it('overlay.B (copie téléversée) = masque du cœur, portes à 255 ; les autres canaux intacts ; un rectangle sale garde les portes', () => {
    const scene = newScene();
    const m = MapGenerator.generate({ seed: 's1' });
    const shading = new BoardShading(scene);
    shading.setMap(m, DEFAULT_SURFACE_OPTIONS);
    shading.setMode('toon-cartes');
    const maps = shading.getMaps()!;
    const pristine = computeBoardMaps(m, { surface: DEFAULT_SURFACE_OPTIONS });
    const board = legibilityBoard(m, pristine, DEFAULT_SURFACE_OPTIONS);
    expect(board.doors.length).toBeGreaterThan(0);
    let doorTexels = 0;
    for (let i = 0; i < board.mask.length; i++) {
      expect(maps.overlay[4 * i + 2]).toBe(board.mask[i]);
      if (board.mask[i] === KEY_LEVEL && pristine.overlay[4 * i + 2] !== KEY_LEVEL) doorTexels++;
      for (const c of [0, 1, 3]) expect(maps.overlay[4 * i + c]).toBe(pristine.overlay[4 * i + c]);
    }
    expect(doorTexels).toBeGreaterThan(0); // le masque n'est pas overlay.B tel quel
    expect(shading.getTextures()!.textures.overlay.name).toBe('board_overlay');
    // pose retirée sur une porte : le rectangle sale est recalculé par le cœur, les portes y sont réécrites
    const eng = scene.getEngine() as unknown as { updateTextureData: (...a: unknown[]) => void };
    const uploads: Uint8Array[] = [];
    eng.updateTextureData = (_t: unknown, d: unknown) => { uploads.push(d as Uint8Array); };
    const door = board.doors[0];
    const i = m.placements.findIndex(q => !emitsLight(q) && Math.abs(q.x - door.x) <= 4 && Math.abs(q.y - door.y) <= 4);
    const p = i >= 0 ? m.placements.splice(i, 1)[0] : null;
    const rect = shading.placementsChanged(p ? placementRect(p) : { x0: door.x, y0: door.y, x1: door.x, y1: door.y }, p ? [p] : []);
    expect(rect).not.toBeNull();
    const sub = maps.width / m.width;
    let checked = 0;
    for (let sy = rect!.y0; sy <= rect!.y1; sy++) for (let sx = rect!.x0; sx <= rect!.x1; sx++) {
      if (board.doors.some(d => d.x === Math.floor(sx / sub) && d.y === Math.floor(sy / sub))) { expect(maps.overlay[4 * (sy * maps.width + sx) + 2]).toBe(KEY_LEVEL); checked++; }
    }
    expect(checked).toBeGreaterThan(0);
    expect(uploads.length).toBe(2);
    scene.dispose();
  });
});
