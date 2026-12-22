/**
 * Page de la sonde d'ambiance n° 1 (chargée dans Chromium par `ambiance-scene-budget.ts`, jamais seule).
 *
 * Copie adaptée de `tools/h5-demo/main.ts` (non modifié) : même chemin que l'application — vraie carte
 * générée, vraie `DioramaScene`, vue canonique, héros chargé — puis relevé détaillé de la dernière image :
 * maillages actifs avec l'origine de leurs instances (poses d'habillage / semis), matériaux, textures et
 * leurs dimensions, sommets du terrain. Résultat dans `window.__ambiance`.
 *
 * Paramètres d'URL : seed=s1 (graine), hud=0.
 */
import { SceneInstrumentation } from '@babylonjs/core/Instrumentation/sceneInstrumentation';
import { DioramaScene } from '../../src/renderer/diorama-scene';
import { MapGenerator } from '../../src/core/generator/map-generator';
import { DEFAULT_SURFACE_OPTIONS } from '../../src/core/terrain/surface';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { KitSourceMetadata } from '../../src/renderer/kit/kit-renderer';

const q = new URLSearchParams(location.search);
const SEED = q.get('seed') ?? 's1';
const done = (v: Record<string, unknown>) => { (window as unknown as { __ambiance: unknown }).__ambiance = { done: true, ...v }; };
const frame = () => new Promise(r => requestAnimationFrame(r));

async function main() {
  const surface = { ...DEFAULT_SURFACE_OPTIONS } /* [SPEC-RND-004] relief par défaut (organique) */;
  const map = MapGenerator.generate({ seed: SEED });
  const canvas = document.getElementById('renderCanvas') as HTMLCanvasElement;
  const diorama = new DioramaScene(canvas);
  diorama.loadMap(map, 'BOTW_DIORAMA', surface);
  const scene = diorama.getScene();
  const instr = new SceneInstrumentation(scene);
  const kr = diorama.getKitRenderer();
  const props = diorama.getPropsRenderer();

  // Kit chargé (plus aucune boîte de repli) et personnage du héros chargé (sinon pion procédural).
  for (let i = 0; i < 300; i++) {
    const s = kr.getStats();
    const kitOk = map.placements.length === 0 || (s.sources > 0 && s.fallbackSources === 0);
    if (kitOk && props.getHeroCharacter()) break;
    await new Promise(r => setTimeout(r, 50));
  }
  await scene.whenReadyAsync();
  for (let i = 0; i < 15; i++) await frame();

  const meshes: { name: string; category: string; subMeshes: number; thinInstances: number; vertices: number; trianglesPerInstance: number; triangles: number; material: string | null; poseInstances?: number; semisInstances?: number }[] = [];
  const list = scene.getActiveMeshes();
  for (let i = 0; i < list.length; i++) {
    const m = list.data[i] as AbstractMesh;
    const thin = (m as Mesh).thinInstanceCount ?? 0;
    const per = m.getTotalIndices() / 3;
    const meta = m.metadata as Partial<KitSourceMetadata> | null;
    let category = 'autre';
    let poseInstances: number | undefined, semisInstances: number | undefined;
    if (m.name === 'terrain_diorama') category = 'terrain';
    else if (m.name.startsWith('hero_') || m.name === '__root__') category = 'héros';
    else if (m.name.startsWith('semis_')) category = 'gabarits procéduraux';
    else if (meta && typeof meta.kitSource === 'string') {
      poseInstances = meta.instances?.length ?? 0;
      semisInstances = meta.loose?.length ?? 0;
      category = poseInstances > 0 && semisInstances > 0 ? 'kit : habillage + semis' : poseInstances > 0 ? 'kit : habillage seul' : 'kit : semis seul';
    }
    meshes.push({ name: m.name, category, subMeshes: m.subMeshes?.length ?? 0, thinInstances: thin, vertices: m.getTotalVertices(), trianglesPerInstance: per, triangles: per * Math.max(1, thin), material: m.material?.name ?? null, poseInstances, semisInstances });
  }
  meshes.sort((a, b) => a.name.localeCompare(b.name));

  const textures = scene.textures.map(t => {
    const s = t.getSize();
    const b = t.getBaseSize();
    return { name: t.name, className: t.getClassName(), width: s.width, height: s.height, baseWidth: b.width, baseHeight: b.height, mipmaps: !t.noMipmap, isCube: t.isCube };
  });
  const engine = scene.getEngine();
  const internal = engine.getLoadedTexturesCache().map(t => ({ url: t.url ? t.url.slice(-80) : '(sans url)', width: t.width, height: t.height, mipmaps: t.generateMipMaps, isCube: t.isCube }));
  const terrain = scene.getMeshByName('terrain_diorama');
  const gl = (engine as unknown as { _gl?: WebGL2RenderingContext })._gl;
  const dbg = gl?.getExtension('WEBGL_debug_renderer_info');

  done({
    seed: SEED,
    poses: map.placements.length,
    drawCalls: instr.drawCallsCounter.current,
    activeTriangles: scene.getActiveIndices() / 3,
    activeMeshCount: list.length,
    meshes,
    materials: scene.materials.map(m => ({ name: m.name, className: m.getClassName() })),
    textures,
    internalTextures: internal,
    terrainVertices: terrain?.getTotalVertices() ?? null,
    terrainTriangles: terrain ? terrain.getTotalIndices() / 3 : null,
    heroCharacterLoaded: !!props.getHeroCharacter(),
    kitStats: kr.getStats(),
    webgl: { version: engine.webGLVersion, renderer: gl ? String(gl.getParameter(dbg ? dbg.UNMASKED_RENDERER_WEBGL : gl.RENDERER) || gl.getParameter(gl.RENDERER) || engine.getGlInfo().renderer) : engine.getGlInfo().renderer },
    lights: scene.lights.map(l => l.name),
    totalVerticesScene: scene.getTotalVertices()
  });
}

main().catch(e => { console.error(e); done({ error: String(e?.stack ?? e) }); });
