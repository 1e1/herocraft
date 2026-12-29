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
  ACCENT_LEVELS,
  LEGIBILITY_ATTENUATION,
  atmosphereForMap,
  atmosphereParams,
  atmosphereUniforms,
  checkAtmosphere,
  legibilityAttenuation,
  legibilityBoard
} from '../../core/atmosphere';
import { BOARD_GLSL } from '../board/board-glsl';
import { BoardShading, TOON_LEVELS, TRANSITION_S } from '../board/board-shading';
import { FROZEN_STEP_S } from '../render-clock';
import { decodeAtmosphere, deriveAtmosphere, atmosphereContext, hourOf } from '../../core/atmosphere';
import { atmosphereActive } from '../board/board-plugin';
import {
  ATMOSPHERE_CHOICES,
  DEFAULT_ATMOSPHERE,
  SCENE_LOOK_REFERENCE,
  EXPLORATION_BYTES,
  accentFromUrl,
  atmosphereFromUrl,
  rainVariantFromUrl,
  wideLegibilityMask,
  atmosphereUniformValues,
  NIGHT_FOG_LOOK,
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
    const capAt = new Function('legibility', 'hcAccent', body) as (l: number, a: { x: number; y: number }) => number;
    // atténuations du niveau : celles que le greffon pousse dans hcAccent.xy (cœur : AtmosphereParams.legibility)
    for (const level of ACCENT_LEVELS) {
      const att = atmosphereParams(REFERENCE_ATMOSPHERES.brume, undefined, level).legibility;
      const u = atmosphereUniforms(atmosphereParams(REFERENCE_ATMOSPHERES.brume, undefined, level)).hcAccent;
      expect([u[0], u[1]]).toEqual([att.path, att.key]);
      for (let m = 0; m <= 255; m++) expect(Math.abs(capAt(m / 255, { x: u[0], y: u[1] }) - legibilityAttenuation(m, att))).toBeLessThan(1e-6);
    }
    const cap = (l: number) => capAt(l, { x: LEGIBILITY_ATTENUATION.path, y: LEGIBILITY_ATTENUATION.key });
    for (let m = 0; m <= 255; m++) expect(Math.abs(cap(m / 255) - legibilityAttenuation(m))).toBeLessThan(1e-6);
    // entre deux octets (lecture bilinéaire) : linéaire par morceaux, monotone, bornée par ses extrémités
    for (let m = 0; m < 255; m++) {
      const mid = cap((m + 0.5) / 255);
      expect(mid).toBeLessThanOrEqual(legibilityAttenuation(m) + 1e-9);
      expect(mid).toBeGreaterThanOrEqual(legibilityAttenuation(m + 1) - 1e-9);
    }
    // mutation : un niveau de masque recopié de travers ferait diverger la formule
    const wrong = new Function('legibility', 'hcAccent', body.replace('255.0', '250.0')) as (l: number, a: { x: number; y: number }) => number;
    expect(Math.abs(wrong(0.9, { x: 0.5, y: 0.15 }) - legibilityAttenuation(0.9 * 255))).toBeGreaterThan(0.005);
  });
});

describe('[SPEC-RND-007] défaut : midi clair, rendu validé inchangé', () => {
  it('sans paramètre d\'URL : midi ; valeur inconnue : midi ; les cinq choix', () => {
    expect(DEFAULT_ATMOSPHERE).toBe('midi');
    expect(atmosphereFromUrl(null)).toBe('midi');
    expect(atmosphereFromUrl('tempete')).toBe('midi');
    expect(ATMOSPHERE_CHOICES).toEqual(['midi', 'pluie', 'brume', 'nuit', 'aube', 'crepuscule', 'orage', 'neige', 'carte']);
    // décision du 24/12/2026 : le niveau franc est la référence (midi clair reste identique à tous les niveaux)
    expect(accentFromUrl(null)).toBe('franc');
    expect(accentFromUrl('actuel')).toBe('actuel');
    expect(rainVariantFromUrl(null)).toBe('averses');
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
    markReady(shading.params.overlay, shading.params.boardLight, shading.params.tiles, shading.params.fluid, shading.params.legibilityWide);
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
    markReady(shading.params.overlay, shading.params.boardLight, shading.params.tiles, shading.params.fluid, shading.params.legibilityWide);
    const fluidMat = shading.getFluidSurface()!.material as StandardMaterial;
    shading.setAccent('actuel'); // la première maquette (franc : voir plus bas)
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

describe('[SPEC-ATM-007] accentuation, variantes de pluie, états d\'exploration, transition de carte', () => {
  it('franc et fort : uniformes du niveau poussés, défine posé la nuit (eau calmée) ; actuel la nuit : pas de défine', async () => {
    const scene = newScene();
    const box = CreateBox('t', { size: 1 }, scene);
    const mat = new StandardMaterial('terrain_mat', scene);
    box.material = mat;
    const shading = new BoardShading(scene);
    shading.setMap(map, DEFAULT_SURFACE_OPTIONS);
    shading.register(mat, 'terrain');
    shading.setMode('toon-cartes');
    markReady(shading.params.overlay, shading.params.boardLight, shading.params.legibilityWide);
    shading.setAccent('actuel');
    shading.setAtmosphere('nuit');
    expect(defined(await fragmentOf(box), 'HC_BOARD_ATMOS')).toBe(false);
    for (const level of ['franc', 'fort'] as const) {
      shading.setAccent(level);
      const r = shading.getResolvedAtmosphere()!;
      expect(r.params.accent).toBe(level);
      const want = atmosphereUniforms(r.params);
      const u = bindValues(shading, mat, scene);
      expect(u.hcAccent).toEqual(want.hcAccent);
      expect(u.hcToonHi).toEqual(want.hcToonHi);
      expect(u.hcMapGains[1]).toBe(r.params.lightGain);
      expect(defined(await fragmentOf(box), 'HC_BOARD_ATMOS')).toBe(true);
    }
    // pluie : variante averses (w = 0) ou voile (w = 1)
    shading.setAtmosphere('pluie');
    expect(bindValues(shading, mat, scene).hcRain[3]).toBe(0);
    shading.setRainVariant('voile');
    const rain = bindValues(shading, mat, scene).hcRain;
    expect(rain[3]).toBe(1);
    expect(rain[0]).toBeGreaterThan(0);
    expect(rain[1]).toBeGreaterThan(0);
    // retour à actuel et midi : constantes du rendu validé, aucun défine
    shading.setAccent('actuel');
    shading.setAtmosphere('midi');
    expect(f32(bindValues(shading, mat, scene).hcToonMid)).toEqual(f32([0.72, 0.72, 0.72, 1]));
    expect(defined(await fragmentOf(box), 'HC_BOARD_ATMOS')).toBe(false);
    scene.dispose();
  });

  it('états d\'exploration : chacun est l\'état dérivé du secteur (0, 0) de sa graine, à l\'heure et la météo annoncées', () => {
    const where = { aube: ['s38', 6.5, 0], crepuscule: ['s96', 18.5, 0], orage: ['s20', 14, 3], neige: ['s108', 14.5, 5] } as const;
    for (const [name, [seed, hour, weather]] of Object.entries(where)) {
      const s = decodeAtmosphere(Uint8Array.from(EXPLORATION_BYTES[name as keyof typeof EXPLORATION_BYTES]));
      expect(deriveAtmosphere(atmosphereContext(MapGenerator.generate({ seed })))).toEqual(s);
      expect(hourOf(s)).toBe(hour);
      expect(s.weather).toBe(weather);
    }
  });

  it('passage de carte : transition de 3 s, image par image en temps figé, de l\'atmosphère affichée à celle de la nouvelle carte', () => {
    const scene = newScene();
    const shading = new BoardShading(scene);
    shading.setMode('toon-cartes');
    shading.setAtmosphere('midi');
    shading.setMap(map, DEFAULT_SURFACE_OPTIONS);
    expect(shading.transitionProgress).toBeNull(); // première carte : pas de transition
    const fromHi = [...shading.params.toonHi];
    shading.setAtmosphere('nuit'); // changement de choix : immédiat
    expect(shading.transitionProgress).toBeNull();
    const nightHi = [...shading.params.toonHi];
    shading.setAtmosphere('midi');
    expect(shading.params.toonHi).toEqual(fromHi);
    // état dérivé de chaque carte : s1 puis s106 (secteur de la nuit de référence) ; départ exactement de l'atmosphère
    // affichée sur s1, arrivée à celle de s106 après 3 s
    shading.setAtmosphere('carte');
    const startHi = [...shading.params.toonHi];
    shading.setMap(MapGenerator.generate({ seed: 's106' }), DEFAULT_SURFACE_OPTIONS);
    expect(shading.transitionProgress).toBe(0);
    expect(shading.params.toonHi).toEqual(startHi);
    const endHi = [...shading.getResolvedAtmosphere()!.params.toonHi];
    expect(endHi).not.toEqual(startHi);
    const frames = Math.round(TRANSITION_S / FROZEN_STEP_S);
    for (let i = 0; i < frames / 2; i++) shading.advanceTransition(FROZEN_STEP_S);
    const mid = shading.params.toonHi;
    for (let c = 0; c < 3; c++) expect(Math.abs(mid[c] - (startHi[c] + endHi[c]) / 2)).toBeLessThan(0.02);
    expect(shading.transitionProgress).toBeCloseTo(0.5, 1);
    for (let i = 0; i < frames; i++) shading.advanceTransition(FROZEN_STEP_S);
    expect(shading.transitionProgress).toBeNull();
    expect(shading.params.toonHi).toEqual(endHi);
    expect(nightHi).not.toEqual(fromHi);
    scene.dispose();
  });
});

describe('[SPEC-RND-007] niveau franc corrigé (24/12/2026)', () => {
  it('masque étendu : jamais sous le masque net réduit sur le squelette, décroît sur plusieurs tuiles hors chemin', () => {
    const board = legibilityBoard(map, computeBoardMaps(map, { surface: DEFAULT_SURFACE_OPTIONS }), DEFAULT_SURFACE_OPTIONS);
    const wm = wideLegibilityMask(board);
    expect([wm.width, wm.height]).toEqual([board.width / 2, board.height / 2]);
    // au moins une tuile hors du squelette à 2 tuiles d'un chemin reçoit un masque étendu non nul (la brume s'amincit)
    let ramp = 0;
    for (let y = 0; y < wm.height; y++) for (let x = 0; x < wm.width; x++) {
      const net = board.mask[(2 * y) * board.width + 2 * x];
      if (net === 0 && wm.data[4 * (y * wm.width + x)] > 40) ramp++;
    }
    expect(ramp).toBeGreaterThan(200);
  });

  it('nuit franche : lueur du héros, écume et gué éclairés, plancher du kit ; brume réduite sur le kit et l\'eau ; rien à midi ni au niveau actuel', () => {
    const night = atmosphereParams(REFERENCE_ATMOSPHERES.nuit, undefined, 'franc');
    const u = atmosphereUniformValues(night, REFERENCE_ATMOSPHERES.nuit);
    const L = NIGHT_FOG_LOOK.franc;
    expect(u.heroGlow[3]).toBe(L.heroGlowRadius);
    expect(u.heroGlow[0]).toBeGreaterThan(0);
    expect(u.night[0]).toBeCloseTo(L.shoreGlow, 12);
    expect(u.family[0]).toBeCloseTo(L.kitFloor, 12);
    expect(u.family[1]).toBe(L.kitFog);
    expect(u.family[2]).toBe(L.waterFog);
    for (const [s, lv] of [[REFERENCE_ATMOSPHERES.midi, 'franc'], [REFERENCE_ATMOSPHERES.nuit, 'actuel']] as const) {
      const v = atmosphereUniformValues(atmosphereParams(s, undefined, lv), s);
      expect(v.heroGlow.slice(0, 3)).toEqual([0, 0, 0]);
      expect(v.night.slice(0, 2)).toEqual([0, 0]);
      expect(v.family[0]).toBe(0);
    }
  });

  it('NullEngine : la famille kit reçoit son plancher et sa part de brume (hcLightP.zw), le terrain 0 et 1 ; le masque étendu est lié sous HC_BOARD_ATMOS', async () => {
    const scene = newScene();
    const terrain = CreateBox('t', { size: 1 }, scene);
    const kit = CreateBox('k', { size: 1 }, scene);
    const tm = new StandardMaterial('terrain_mat', scene), km = new StandardMaterial('kit_atlas', scene);
    terrain.material = tm; kit.material = km;
    const shading = new BoardShading(scene);
    shading.setMap(map, DEFAULT_SURFACE_OPTIONS);
    shading.register(tm, 'terrain');
    shading.register(km, 'kit');
    shading.setMode('toon-cartes');
    expect(shading.accent).toBe('franc');
    shading.setAtmosphere('nuit');
    markReady(shading.params.overlay, shading.params.boardLight, shading.params.legibilityWide);
    const k = bindValues(shading, km, scene).hcLightP, t = bindValues(shading, tm, scene).hcLightP;
    expect(k[2]).toBeCloseTo(NIGHT_FOG_LOOK.franc.kitFloor, 12);
    expect(k[3]).toBe(NIGHT_FOG_LOOK.franc.kitFog);
    expect([t[2], t[3]]).toEqual([0, 1]);
    const frag = await fragmentOf(terrain);
    expect(defined(frag, 'HC_BOARD_ATMOS')).toBe(true);
    expect(frag).toContain('uniform sampler2D hcLegibilitySampler');
    expect(shading.params.legibilityWide?.name).toBe('board_legibility_wide');
    scene.dispose();
  });
});
