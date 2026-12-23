/**
 * [SPEC-RND-005] [SPEC-RND-006] Voie de shader du plateau (maquette A1), sans GPU : correspondance monde → texture,
 * greffon (enregistrement, défines, bibliothèque incluse une seule fois), textures par matériau, cartes en textures
 * et mise à jour par rectangle sale (NullEngine), horloge de rendu et temps figé. Le rendu lui-même est vérifié
 * par captures (tools/probes/a1-shaders.ts).
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { ShaderStore } from '@babylonjs/core/Engines/shaderStore';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
import '@babylonjs/core/Meshes/thinInstanceMesh';
import { MapGenerator } from '../../core/generator/map-generator';
import type { GeneratedMap } from '../../core/types';
import { BOARD_SUB, LIGHT_SUB, computeBoardMaps, emitsLight, placementRect } from '../../core/board';
import { DEFAULT_SURFACE_OPTIONS, tileToWorld } from '../../core/terrain/surface';
import { boardUvTransform, uvToTexel, worldToBoardUV } from '../board/board-uv';
import { BOARD_FLUID_SAMPLER, BOARD_GLSL, BOARD_GLSL_INCLUDE, BOARD_GLSL_MARKER, BOARD_GROUND_SAMPLER } from '../board/board-glsl';
import { buildFluidField } from '../board/water-surface';
import { SOL_LOOK, buildTilePalette, pathAxes, pathAxisDistance } from '../board/ground-sol';
import { BoardShading } from '../board/board-shading';
import { BoardTextures, extractRect } from '../board/board-textures';
import { FROZEN_STEP_S, RenderClock } from '../render-clock';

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

/**
 * Prépare le matériau du maillage et renvoie le source du fragment produit (includes résolus, défines en tête ;
 * sous NullEngine les `#ifdef` restent dans le texte : on lit donc les `#define` actifs).
 * Les sources des shaders de Babylon arrivent par import dynamique : on attend que l'effet soit prêt.
 */
/** NullEngine ne marque jamais prêtes les textures brutes : on le fait à sa place. */
function markReady(...textures: (BaseTexture | null | undefined)[]): void {
  for (const t of textures) { const it = t?.getInternalTexture(); if (it) it.isReady = true; }
}

async function fragmentOf(mesh: Mesh): Promise<string> {
  const mat = mesh.material as StandardMaterial;
  mesh.getScene().incrementRenderId(); // une « image » de plus : les défines sont relus (sinon cache de l'image courante)
  for (let i = 0; i < 200 && !mat.isReadyForSubMesh(mesh, mesh.subMeshes[0], !!mesh.hasThinInstances); i++) await new Promise(r => setTimeout(r, 10));
  const effect = mesh.subMeshes[0].effect;
  expect(effect?.isReady()).toBe(true);
  return `${effect!.defines}\n${effect!.fragmentSourceCode}`;
}

const count = (s: string, needle: string) => s.split(needle).length - 1;
const defined = (s: string, name: string) => new RegExp(`^#define ${name}\\b`, 'm').test(s);

describe('monde → texture des cartes de plateau', () => {
  it('le centre de chaque tuile tombe au centre de son bloc de texels (nord en haut, est à droite, sans miroir)', () => {
    const t = boardUvTransform(map);
    const W = map.width * BOARD_SUB, H = map.height * BOARD_SUB;
    for (let y = 0; y < map.height; y++) for (let x = 0; x < map.width; x++) {
      const w = tileToWorld(map, x, y);
      const { u, v } = worldToBoardUV(t, w.x, w.z);
      // centre du bloc 4×4 de la tuile : (x + 0,5)/largeur
      expect(u).toBeCloseTo((x + 0.5) / map.width, 12);
      expect(v).toBeCloseTo((y + 0.5) / map.height, 12);
      // et ce point est bien dans les texels de la tuile, dans les deux résolutions
      const s = uvToTexel(u + 1e-9, v + 1e-9, W, H);
      expect(Math.floor(s.sx / BOARD_SUB)).toBe(x);
      expect(Math.floor(s.sy / BOARD_SUB)).toBe(y);
      const l = uvToTexel(u + 1e-9, v + 1e-9, map.width * LIGHT_SUB, map.height * LIGHT_SUB);
      expect(Math.floor(l.sx / LIGHT_SUB)).toBe(x);
      expect(Math.floor(l.sy / LIGHT_SUB)).toBe(y);
    }
  });

  it('les bords de la carte sont aux bords de la texture ; le nord (gy = 0, +z monde) à v = 0', () => {
    const t = boardUvTransform(map);
    const nw = tileToWorld(map, -0.5, -0.5), se = tileToWorld(map, map.width - 0.5, map.height - 0.5);
    expect(worldToBoardUV(t, nw.x, nw.z).u).toBeCloseTo(0, 12);
    expect(worldToBoardUV(t, nw.x, nw.z).v).toBeCloseTo(0, 12);
    expect(worldToBoardUV(t, se.x, se.z).u).toBeCloseTo(1, 12);
    expect(worldToBoardUV(t, se.x, se.z).v).toBeCloseTo(1, 12);
    expect(nw.z).toBeGreaterThan(se.z); // nord = +z monde
  });
});

describe('greffon du plateau sous NullEngine', () => {
  it('éteint : jamais posé, shader inchangé ; allumé : posé, actif, éclairage de Babylon coupé ; éteint ensuite : retiré par les défines', async () => {
    const scene = newScene();
    const box = CreateBox('b', { size: 1 }, scene);
    const mat = new StandardMaterial('terrain_mat', scene);
    box.material = mat;
    const shading = new BoardShading(scene);
    shading.setMap(map, DEFAULT_SURFACE_OPTIONS);
    shading.register(mat, 'terrain');
    expect(shading.pluginOf(mat)).toBeNull();
    expect(mat.pluginManager?.getPlugin('HerocraftBoard') ?? null).toBeNull();
    const before = await fragmentOf(box);
    expect(count(before, BOARD_GLSL_MARKER)).toBe(0);

    shading.setMode('toon');
    const plugin = shading.pluginOf(mat)!;
    expect(plugin).toBeTruthy();
    expect(mat.pluginManager!.getPlugin('HerocraftBoard')).toBe(plugin);
    expect(plugin.enabled).toBe(true);
    expect(mat.disableLighting).toBe(true);
    const toon = await fragmentOf(box);
    expect(count(toon, BOARD_GLSL_MARKER)).toBe(1);
    expect(toon).toContain('hcShade(baseColor.rgb * diffuseColor, normalW, vPositionW)');
    expect(defined(toon, 'HC_BOARD')).toBe(true);
    expect(defined(toon, 'HC_BOARD_MAPS')).toBe(false); // toon seul : aucune carte lue
    expect(defined(toon, 'NORMAL')).toBe(true); // normales forcées malgré l'éclairage coupé
    expect(defined(toon, 'LIGHT0')).toBe(false); // éclairage de Babylon non calculé

    shading.setMode('toon-cartes');
    markReady(shading.params.overlay, shading.params.boardLight);
    const maps = await fragmentOf(box);
    expect(count(maps, BOARD_GLSL_MARKER)).toBe(1);
    expect(defined(maps, 'HC_BOARD_MAPS')).toBe(true);
    expect(maps).toContain('uniform sampler2D hcOverlaySampler');
    expect(maps).toContain('uniform sampler2D hcBoardLightSampler');

    shading.setMode('actuel');
    expect(plugin.enabled).toBe(false);
    expect(mat.disableLighting).toBe(false);
    const off = await fragmentOf(box);
    expect(defined(off, 'HC_BOARD')).toBe(false); // code présent dans le texte mais hors de toute branche active
    expect(defined(off, 'LIGHT0')).toBe(true);
    scene.dispose();
  });

  it('terrain et kit (thin instances, atlas) partagent une seule bibliothèque, incluse une fois par shader', async () => {
    const scene = newScene();
    const terrain = CreateBox('terrain', { size: 1 }, scene);
    const kit = CreateBox('kit', { size: 1 }, scene);
    kit.thinInstanceSetBuffer('matrix', new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 3, 0, 0, 1]), 16);
    const tm = new StandardMaterial('terrain_mat', scene);
    const km = new StandardMaterial('kit_atlas', scene);
    km.diffuseTexture = RawTexture.CreateRGBATexture(new Uint8Array(16).fill(200), 2, 2, scene);
    markReady(km.diffuseTexture);
    km.freeze();
    terrain.material = tm;
    kit.material = km;
    const shading = new BoardShading(scene);
    shading.setMap(map, DEFAULT_SURFACE_OPTIONS);
    shading.register(tm, 'terrain');
    shading.register(km, 'kit');
    shading.setMode('toon-cartes');
    markReady(shading.params.overlay, shading.params.boardLight);
    expect(ShaderStore.IncludesShadersStore[BOARD_GLSL_INCLUDE]).toBe(BOARD_GLSL);
    expect(km.isFrozen).toBe(false); // dégelé tant que le greffon est actif
    const ft = await fragmentOf(terrain), fk = await fragmentOf(kit);
    expect(count(ft, BOARD_GLSL_MARKER)).toBe(1);
    expect(count(fk, BOARD_GLSL_MARKER)).toBe(1);
    expect(defined(fk, 'THIN_INSTANCES')).toBe(true);
    expect(defined(fk, 'DIFFUSE')).toBe(true);
    expect(defined(ft, 'HC_BOARD_MAPS') && defined(fk, 'HC_BOARD_MAPS')).toBe(true);
    // même code de lumière : le corps de hcShade est identique dans les deux familles
    const body = (s: string) => s.slice(s.indexOf('vec3 hcShade('), s.indexOf('vec3 hcShade(') + 400);
    expect(body(ft)).toBe(body(fk));
    shading.setMode('actuel');
    expect(km.isFrozen).toBe(true); // regelé comme avant
    scene.dispose();
  });

  it('textures par matériau : 0 / 0 / 2 pour le terrain, 1 / 1 / 3 pour le kit (actuel, toon, toon + cartes)', () => {
    const scene = newScene();
    const tm = new StandardMaterial('terrain_mat', scene);
    const km = new StandardMaterial('kit_atlas', scene);
    km.diffuseTexture = new Texture(null, scene);
    CreateBox('t', {}, scene).material = tm;
    CreateBox('k', {}, scene).material = km;
    const shading = new BoardShading(scene);
    shading.setMap(map, DEFAULT_SURFACE_OPTIONS);
    shading.register(tm, 'terrain');
    shading.register(km, 'kit');
    const n = () => [tm.getActiveTextures().length, km.getActiveTextures().length];
    expect(n()).toEqual([0, 1]);
    shading.setMode('toon');
    expect(n()).toEqual([0, 1]);
    shading.setMode('toon-cartes');
    expect(n()).toEqual([2, 3]);
    expect(tm.getActiveTextures().map(t => t.name).sort()).toEqual(['board_boardLight', 'board_overlay']);
    expect(tm.hasTexture(shading.getTextures()!.textures.overlay)).toBe(true);
    scene.dispose();
  });

  it('les cartes ne sont calculées qu\'à la première demande d\'un niveau qui les lit', () => {
    const scene = newScene();
    const shading = new BoardShading(scene);
    shading.setMap(map, DEFAULT_SURFACE_OPTIONS);
    expect(shading.getMaps()).toBeNull();
    shading.setMode('toon');
    expect(shading.getMaps()).toBeNull();
    shading.setMode('toon-cartes');
    expect(shading.getMaps()).not.toBeNull();
    scene.dispose();
  });
});

describe('[SPEC-TEX-002] sol net (A2, étape 1) sous NullEngine', () => {
  it('terrain seul : défine HC_BOARD_GROUND, palette par tuile déclarée ; le kit garde le shader de toon + cartes', async () => {
    const scene = newScene();
    const terrain = CreateBox('terrain', { size: 1 }, scene);
    const kit = CreateBox('kit', { size: 1 }, scene);
    const tm = new StandardMaterial('terrain_mat', scene);
    const km = new StandardMaterial('kit_atlas', scene);
    terrain.material = tm;
    kit.material = km;
    const shading = new BoardShading(scene);
    shading.setMap(map, DEFAULT_SURFACE_OPTIONS);
    shading.register(tm, 'terrain');
    shading.register(km, 'kit');
    shading.setMode('toon-sol');
    markReady(shading.params.overlay, shading.params.boardLight, shading.params.tiles);
    const ft = await fragmentOf(terrain), fk = await fragmentOf(kit);
    expect(defined(ft, 'HC_BOARD_GROUND')).toBe(true);
    expect(defined(ft, 'HC_BOARD_MAPS')).toBe(true);
    expect(defined(fk, 'HC_BOARD_GROUND')).toBe(false);
    expect(defined(fk, 'HC_BOARD_MAPS')).toBe(true);
    expect(ft).toContain(`uniform highp sampler2D ${BOARD_GROUND_SAMPLER}`);
    expect(ft).toContain('vec3 a = hcGroundSol(albedo, uv, posW, n, o.path);');
    expect(count(ft, BOARD_GLSL_MARKER)).toBe(1);
    // retour au toon + cartes : le sol net est retiré par les défines, rien d'autre ne change
    shading.setMode('toon-cartes');
    expect(defined(await fragmentOf(terrain), 'HC_BOARD_GROUND')).toBe(false);
    shading.setMode('actuel');
    const off = await fragmentOf(terrain);
    expect(defined(off, 'HC_BOARD')).toBe(false);
    expect(defined(off, 'HC_BOARD_GROUND')).toBe(false);
    expect(tm.disableLighting).toBe(false);
    scene.dispose();
  });

  it('textures par matériau en sol net : 3 pour le terrain (overlay, boardLight, palette), 3 pour le kit', () => {
    const scene = newScene();
    const tm = new StandardMaterial('terrain_mat', scene);
    const km = new StandardMaterial('kit_atlas', scene);
    km.diffuseTexture = new Texture(null, scene);
    CreateBox('t', {}, scene).material = tm;
    CreateBox('k', {}, scene).material = km;
    const shading = new BoardShading(scene);
    shading.setMap(map, DEFAULT_SURFACE_OPTIONS);
    shading.register(tm, 'terrain');
    shading.register(km, 'kit');
    expect(shading.getTileTexture()).toBeNull(); // rien tant que le sol net n'est pas demandé
    shading.setMode('toon-cartes');
    expect(shading.getTileTexture()).toBeNull();
    for (const mode of ['toon-sol', 'toon-sol-biomes'] as const) {
      shading.setMode(mode);
      expect(tm.getActiveTextures().map(t => t.name).sort()).toEqual(['board_boardLight', 'board_overlay', 'board_tiles']);
      expect(km.getActiveTextures().length).toBe(3);
      expect(tm.hasTexture(shading.getTileTexture()!)).toBe(true);
      expect(km.hasTexture(shading.getTileTexture()!)).toBe(false);
    }
    scene.dispose();
  });

  it('palette par tuile : W × H RGBA8, au plus proche, sans retournement, contenu de buildTilePalette selon la variante', () => {
    const scene = newScene();
    const shading = new BoardShading(scene);
    shading.setMap(map, DEFAULT_SURFACE_OPTIONS);
    shading.setMode('toon-sol');
    const t = shading.getTileTexture()!;
    expect(t.getSize()).toEqual({ width: map.width, height: map.height });
    expect(t.samplingMode).toBe(Texture.NEAREST_SAMPLINGMODE);
    expect(t.noMipmap).toBe(true);
    expect(t.getInternalTexture()!.invertY).toBe(false);
    // NullEngine garde les octets téléversés sur la texture interne
    const read = () => (t.getInternalTexture() as unknown as { _bufferView: Uint8Array })._bufferView;
    expect(read()).toEqual(buildTilePalette(map, 'organique', undefined, false, pathAxisDistance(map, pathAxes(map))));
    shading.setMode('toon-sol-biomes');
    expect(shading.getTileTexture()).toBe(t); // même texture, contenu réécrit
    expect(read()).toEqual(buildTilePalette(map, 'organique', false, true, pathAxisDistance(map, pathAxes(map))));
    expect(shading.params.grid).toEqual({ width: map.width, height: map.height, organic: true });
    scene.dispose();
  });

  it('la bibliothèque GLSL reprend les seuils de pente de SOL_LOOK', () => {
    expect(BOARD_GLSL).toContain(`smoothstep(${SOL_LOOK.steepFrom.toFixed(2)}, ${SOL_LOOK.steepTo.toFixed(2)}, 1.0 - n.y)`);
  });
});

describe('[SPEC-WAT-003] surface de l\'eau et de la lave (A3) sous NullEngine', () => {
  it('jamais demandée : rien n\'est créé ; toon-eau : un maillage, greffon de la famille eau, terrain sans peinture du fluide ; retour : masqué, défines retirées', async () => {
    const scene = newScene();
    const terrain = CreateBox('terrain', { size: 1 }, scene);
    const tm = new StandardMaterial('terrain_mat', scene);
    terrain.material = tm;
    const shading = new BoardShading(scene);
    shading.setMap(map, DEFAULT_SURFACE_OPTIONS);
    shading.register(tm, 'terrain');
    const meshes = scene.meshes.length;
    shading.setMode('toon-sol');
    expect(shading.getFluidSurface()).toBeNull();
    expect(scene.meshes.length).toBe(meshes);

    shading.setMode('toon-eau');
    const fluid = shading.getFluidSurface()!;
    expect(fluid).toBeTruthy();
    expect(scene.meshes.length).toBe(meshes + 1); // un seul maillage pour l'eau et la lave
    const mesh = fluid.getMesh()!;
    expect(mesh.isEnabled()).toBe(true);
    expect(mesh.isPickable).toBe(false);
    expect(fluid.stats!.triangles).toBeGreaterThan(0);
    const plugin = shading.pluginOf(fluid.material)!;
    expect(plugin.family).toBe('water');
    markReady(shading.params.overlay, shading.params.boardLight, shading.params.tiles, shading.params.fluid);
    const fw = await fragmentOf(mesh), ft = await fragmentOf(terrain);
    expect(defined(fw, 'HC_BOARD_WATER')).toBe(true);
    expect(defined(fw, 'HC_BOARD_GROUND')).toBe(false);
    expect(defined(fw, 'VERTEXCOLOR')).toBe(true); // courant et rapides par sommet
    expect(fw).toContain(`uniform sampler2D ${BOARD_FLUID_SAMPLER}`);
    expect(fw).toContain('color.rgb = hcWaterShade(hcF, vPositionW, vColor);');
    expect(fw).toContain('float hcFm = max(hcF.x, hcF.y) - HC_FLUID_THRESHOLD;');
    expect(fw).toContain('if (hcFm < -hcFa) discard;');
    expect(count(fw, BOARD_GLSL_MARKER)).toBe(1);
    expect(defined(ft, 'HC_BOARD_FLUID_SURFACE')).toBe(true);
    expect(defined(ft, 'HC_BOARD_WATER')).toBe(false);
    // champ : W × H RGBA8, bilinéaire, sans retournement, contenu de buildFluidField
    const tex = fluid.getTexture()!;
    expect(tex.getSize()).toEqual({ width: map.width, height: map.height });
    expect(tex.samplingMode).toBe(Texture.BILINEAR_SAMPLINGMODE);
    expect(tex.getInternalTexture()!.invertY).toBe(false);
    expect((tex.getInternalTexture() as unknown as { _bufferView: Uint8Array })._bufferView).toEqual(buildFluidField(map).data);
    // textures par matériau : eau 3 (overlay, boardLight, champ), terrain 3 (overlay, boardLight, palette)
    expect(fluid.material.getActiveTextures().map(t => t.name).sort()).toEqual(['board_boardLight', 'board_fluid', 'board_overlay']);
    expect(tm.getActiveTextures().map(t => t.name).sort()).toEqual(['board_boardLight', 'board_overlay', 'board_tiles']);

    shading.setMode('toon-sol');
    expect(mesh.isEnabled()).toBe(false);
    expect(defined(await fragmentOf(terrain), 'HC_BOARD_FLUID_SURFACE')).toBe(false);
    shading.setMode('actuel');
    expect(mesh.isEnabled()).toBe(false);
    expect(defined(await fragmentOf(terrain), 'HC_BOARD')).toBe(false);
    scene.dispose();
  });

  it('terrasses ou calque de diagnostic : pas de surface, le terrain garde la couleur du fluide', () => {
    const scene = newScene();
    const shading = new BoardShading(scene);
    shading.setMap(map, { ...DEFAULT_SURFACE_OPTIONS, terraceMode: true });
    shading.setMode('toon-eau');
    expect(shading.getFluidSurface()).toBeNull();
    expect(shading.params.fluidSurface).toBe(false);
    shading.setMap(map, DEFAULT_SURFACE_OPTIONS, false);
    expect(shading.getFluidSurface()).toBeNull();
    shading.setMap(map, DEFAULT_SURFACE_OPTIONS, true);
    expect(shading.getFluidSurface()!.getMesh()!.isEnabled()).toBe(true);
    scene.dispose();
  });
});

describe('cartes de plateau en textures', () => {
  it('quatre RawTexture RGBA8 aux résolutions du contrat, 599 040 octets sur 72×40, filtrage au plus proche pour surface', () => {
    const scene = newScene();
    const maps = computeBoardMaps(map, { surface: DEFAULT_SURFACE_OPTIONS });
    const bt = new BoardTextures(scene, maps);
    expect(bt.textures.overlay.getSize()).toEqual({ width: 288, height: 160 });
    expect(bt.textures.boardLight.getSize()).toEqual({ width: 144, height: 80 });
    expect(bt.bytes()).toBe(599040);
    expect(bt.textures.surface.samplingMode).toBe(Texture.NEAREST_SAMPLINGMODE);
    expect(bt.textures.overlay.samplingMode).toBe(Texture.BILINEAR_SAMPLINGMODE);
    for (const t of Object.values(bt.textures)) {
      expect(t).toBeInstanceOf(RawTexture);
      expect(t.noMipmap).toBe(true);
      expect(t.getInternalTexture()!.invertY).toBe(false); // ligne 0 (nord) à v = 0
    }
    // nouvelle carte de même taille : mêmes textures, contenu réécrit
    const again = computeBoardMaps(MapGenerator.generate({ seed: 's2' }), { surface: DEFAULT_SURFACE_OPTIONS });
    const overlay = bt.textures.overlay;
    bt.replace(again);
    expect(bt.textures.overlay).toBe(overlay);
    scene.dispose();
  });

  it('extractRect copie exactement le rectangle (bornes incluses)', () => {
    const w = 7, h = 5, data = new Uint8Array(w * h * 4).map((_, i) => i % 251);
    const r = { x0: 2, y0: 1, x1: 4, y1: 3 };
    const sub = extractRect(data, w, r);
    expect(sub.length).toBe(3 * 3 * 4);
    for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) for (let c = 0; c < 4; c++)
      expect(sub[(y * 3 + x) * 4 + c]).toBe(data[((r.y0 + y) * w + r.x0 + x) * 4 + c]);
  });

  it('une pose retirée : seul le rectangle sale est téléversé, avec les octets du calcul complet', () => {
    const scene = newScene();
    const m = MapGenerator.generate({ seed: 's1' });
    const shading = new BoardShading(scene);
    shading.setMap(m, DEFAULT_SURFACE_OPTIONS);
    shading.setMode('toon-cartes');
    const calls: { x: number; y: number; w: number; h: number; data: Uint8Array }[] = [];
    const eng = scene.getEngine() as unknown as { updateTextureData: (...a: unknown[]) => void };
    eng.updateTextureData = (_t: unknown, d: unknown, x: unknown, y: unknown, w: unknown, h: unknown) => { calls.push({ x: x as number, y: y as number, w: w as number, h: h as number, data: d as Uint8Array }); };
    const i = m.placements.findIndex(q => !emitsLight(q)); // pose sans lumière (le cas lumineux : témoin suivant)
    const p = m.placements[i];
    m.placements.splice(i, 1);
    const rect = shading.placementsChanged(placementRect(p), [p])!;
    expect(rect).not.toBeNull();
    expect(calls.length).toBe(2); // surface et overlay ; ni groundState ni boardLight
    const full = computeBoardMaps(m, { surface: DEFAULT_SURFACE_OPTIONS });
    const W = full.width;
    for (const c of calls) {
      expect(c.w * c.h).toBeLessThan(W * full.height);
      expect([c.x, c.y, c.x + c.w - 1, c.y + c.h - 1]).toEqual([rect.x0, rect.y0, rect.x1, rect.y1]);
    }
    expect(calls[1].data).toEqual(extractRect(full.overlay, W, rect));
    expect(shading.getTextures()!.uploads.partial).toBe(2);
    expect(shading.getTextures()!.uploads.light).toBe(0);
    scene.dispose();
  });

  it('[SPEC-BRD-001] lumière lue sous le héros (lightAt) : chaude près d\'un feu, nulle loin de toute source et dans l\'ancien rendu', () => {
    const scene = newScene();
    const m = MapGenerator.generate({ seed: 's1' });
    const shading = new BoardShading(scene);
    shading.setMap(m, DEFAULT_SURFACE_OPTIONS);
    const fire = m.placements.find(p => p.pieceId === 'gen.campfire')!;
    const w = tileToWorld(m, fire.x, fire.y);
    expect(shading.lightAt(w.x, w.z)).toEqual([0, 0, 0]); // ancien rendu : rien
    shading.setMode('toon-eau');
    const at = shading.lightAt(w.x, w.z);
    expect(at[0]).toBeGreaterThan(0.2);
    expect(at[0]).toBeGreaterThan(at[2]); // lumière chaude
    // loin de toute source (aucune pièce lumineuse ni lave à 4 tuiles)
    const far = (() => {
      for (let y = 4; y < m.height - 4; y++) for (let x = 4; x < m.width - 4; x++) {
        let clear = true;
        for (const p of m.placements) if (emitsLight(p) && Math.hypot(p.x - x, p.y - y) < 4) clear = false;
        for (let dy = -4; dy <= 4 && clear; dy++) for (let dx = -4; dx <= 4; dx++) if (m.tiles[y + dy][x + dx].fluid === 'LAVA') clear = false;
        if (clear) return { x, y };
      }
      return null;
    })()!;
    const wf = tileToWorld(m, far.x, far.y);
    expect(shading.lightAt(wf.x, wf.z)).toEqual([0, 0, 0]);
    scene.dispose();
  });

  it('[SPEC-BRD-001] une pose lumineuse retirée : boardLight renvoyée en entier, octets du calcul complet', () => {
    const scene = newScene();
    const m = MapGenerator.generate({ seed: 's1' });
    const shading = new BoardShading(scene);
    shading.setMap(m, DEFAULT_SURFACE_OPTIONS);
    shading.setMode('toon-cartes');
    const calls: { w: number; h: number; data: Uint8Array }[] = [];
    const eng = scene.getEngine() as unknown as { updateTextureData: (...a: unknown[]) => void };
    eng.updateTextureData = (_t: unknown, d: unknown, _x: unknown, _y: unknown, w: unknown, h: unknown) => { calls.push({ w: w as number, h: h as number, data: d as Uint8Array }); };
    const i = m.placements.findIndex(emitsLight);
    expect(i).toBeGreaterThanOrEqual(0);
    const before = Uint8Array.from(shading.getMaps()!.boardLight);
    const p = m.placements[i];
    m.placements.splice(i, 1);
    shading.placementsChanged(placementRect(p), [p]);
    const full = computeBoardMaps(m, { surface: DEFAULT_SURFACE_OPTIONS });
    expect(calls.length).toBe(3); // surface, overlay et boardLight
    expect([calls[2].w, calls[2].h]).toEqual([full.lightWidth, full.lightHeight]);
    expect(calls[2].data).toEqual(full.boardLight);
    expect(calls[2].data).not.toEqual(before); // le feu retiré change bien la lumière
    expect(shading.getTextures()!.uploads.light).toBe(1);
    // appelant qui ne dit pas quelles poses ont changé : renvoi par prudence
    shading.placementsChanged(placementRect(p));
    expect(shading.getTextures()!.uploads.light).toBe(2);
    scene.dispose();
  });
});

describe('[SPEC-RND-006] horloge de rendu', () => {
  it('normale : pas mesuré, borné à 0,1 s ; temps cumulé', () => {
    const c = new RenderClock(false);
    expect(c.frameDt(16)).toBeCloseTo(0.016, 9);
    expect(c.frameDt(500)).toBe(0.1);
    c.advance(0.02); c.advance(0.03);
    expect(c.time).toBeCloseTo(0.05, 9);
    expect(c.animationDt(0.02, false)).toBe(0.02);
  });

  it('figée : pas fixe quelle que soit la cadence, temps des shaders bloqué à 0, animations du héros figées au repos', () => {
    const c = new RenderClock(true);
    for (const ms of [0, 3, 16, 33, 250]) expect(c.frameDt(ms)).toBe(FROZEN_STEP_S);
    c.advance(FROZEN_STEP_S); c.advance(FROZEN_STEP_S);
    expect(c.time).toBe(0);
    expect(c.animationDt(FROZEN_STEP_S, false)).toBe(0);
    expect(c.animationDt(FROZEN_STEP_S, true)).toBe(FROZEN_STEP_S);
  });
});
