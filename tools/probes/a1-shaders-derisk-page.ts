/**
 * Page de l'essai de dérisquage A1 (chargée par `a1-shaders.ts derisque`, jamais seule).
 *
 * Question : un greffon de matériau posé sur les `StandardMaterial` existants du terrain (couleurs de sommet) et
 * du kit (atlas, thin instances) donne-t-il un toon à 3 bandes correct ? Deux voies de greffon comparées :
 * - P1 : le crochet `CUSTOMUSERLIGHTING` du `lightFragment` (proposé par le chapitre 08) — appelé pour CHAQUE
 *   lumière, sans savoir laquelle ;
 * - P2 : `BoardShadingPlugin` (src/renderer/board) — couleur recalculée au point `CUSTOM_FRAGMENT_BEFORE_FOG`
 *   depuis l'albédo, la normale monde et la direction du soleil ; éclairage de Babylon coupé.
 * Scène : vraie `DioramaScene` (carte s1, terrain, kit en thin instances et atlas, héros), vue canonique, plus
 * deux objets d'essai au-dessus du plateau : une sphère blanche lisse (couleurs de sommet) et une colonne de
 * 4 boîtes en thin instances tournées de 0 à 3 quarts de tour, faces colorées par sommet.
 * `window.__derisk` : `setVariant(nom)`, `samples()` (points d'échantillonnage projetés et valeurs attendues).
 */
import { DioramaScene } from '../../src/renderer/diorama-scene';
import { MapGenerator } from '../../src/core/generator/map-generator';
import { DEFAULT_SURFACE_OPTIONS, tileToWorld, tileTopY } from '../../src/core/terrain/surface';
import { dioramaGroundColor } from '../../src/renderer/terrain-mesh';
import { MaterialPluginBase } from '@babylonjs/core/Materials/materialPluginBase';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import type { Material } from '@babylonjs/core/Materials/material';
import type { MaterialDefines } from '@babylonjs/core/Materials/materialDefines';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Light } from '@babylonjs/core/Lights/light';
import '@babylonjs/core/Meshes/thinInstanceMesh';
import { BOARD_SUN_DIR, TOON_LEVELS } from '../../src/renderer/board/board-shading';

const SEED = new URLSearchParams(location.search).get('seed') ?? 's1';
const frame = () => new Promise(r => requestAnimationFrame(r));

/** P1 : quantification par le crochet CUSTOMUSERLIGHTING (une fonction pour toutes les lumières). */
class UserLightingToon extends MaterialPluginBase {
  private _on = false;
  constructor(m: Material) { super(m, 'DeriskUserLighting', 150, { HC_P1: false, NDOTL: false, CUSTOMUSERLIGHTING: false }, true, true); }
  set on(v: boolean) { this._on = v; this.markAllDefinesAsDirty(); }
  override getClassName() { return 'DeriskUserLighting'; }
  override prepareDefines(d: MaterialDefines) { d['HC_P1'] = this._on; d['NDOTL'] = this._on; d['CUSTOMUSERLIGHTING'] = this._on; }
  override getCustomCode(t: string) {
    if (t !== 'fragment') return null;
    return {
      CUSTOM_FRAGMENT_DEFINITIONS: `#ifdef HC_P1
float hcP1Band(float ndl) { return ndl > ${TOON_LEVELS.thresholdHi.toFixed(2)} ? ${TOON_LEVELS.hi.toFixed(2)} : (ndl > ${TOON_LEVELS.thresholdLo.toFixed(2)} ? ${TOON_LEVELS.mid.toFixed(2)} : ${TOON_LEVELS.lo.toFixed(2)}); }
vec3 computeCustomDiffuseLighting(lightingInfo info, vec3 diffuseBase, float shadow) { return info.diffuse / max(info.ndl, 1e-3) * hcP1Band(info.ndl) * shadow; }
vec3 computeCustomSpecularLighting(lightingInfo info, vec3 specularBase, float shadow) { return info.specular * shadow; }
#endif`
    };
  }
}

async function main() {
  const surface = { ...DEFAULT_SURFACE_OPTIONS } /* [SPEC-RND-004] relief par défaut (organique) */;
  const map = MapGenerator.generate({ seed: SEED });
  const canvas = document.getElementById('renderCanvas') as HTMLCanvasElement;
  const diorama = new DioramaScene(canvas, { measureShaders: true });
  diorama.loadMap(map, 'BOTW_DIORAMA', surface);
  const scene = diorama.getScene();
  const kr = diorama.getKitRenderer();
  const props = diorama.getPropsRenderer();
  for (let i = 0; i < 400; i++) {
    const s = kr.getStats();
    if ((map.placements.length === 0 || (s.sources > 0 && s.fallbackSources === 0)) && props.getHeroCharacter()) break;
    await new Promise(r => setTimeout(r, 50));
  }

  // Hors question (matériaux sans greffon, éclairés par Babylon) : héros et gabarits procéduraux masqués.
  props.getHeroCharacter()?.root.setEnabled(false);
  for (const m of scene.meshes) if (m.name.startsWith('semis_')) m.setEnabled(false);

  // --- Objets d'essai -------------------------------------------------------------------------------------
  const white = new Color4(1, 1, 1, 1);
  const sphere = MeshBuilder.CreateSphere('derisk_sphere', { diameter: 5, segments: 48 }, scene);
  sphere.setVerticesData(VertexBuffer.ColorKind, new Array(sphere.getTotalVertices() * 4).fill(0).map((_, i) => [white.r, white.g, white.b, 1][i % 4]));
  sphere.position.set(-7, 6, 2);
  const faceColors = [new Color4(0.9, 0.3, 0.2, 1), new Color4(0.2, 0.8, 0.3, 1), new Color4(0.25, 0.4, 0.95, 1), new Color4(0.95, 0.85, 0.2, 1), new Color4(0.8, 0.8, 0.8, 1), new Color4(0.6, 0.3, 0.8, 1)];
  const box = MeshBuilder.CreateBox('derisk_boxes', { size: 1.6, faceColors }, scene);
  const boxMatrices: Matrix[] = [0, 1, 2, 3].map(k => Matrix.Compose(new Vector3(1, 1, 1), Quaternion.RotationYawPitchRoll((k * Math.PI) / 2 + 0.35, 0, 0), new Vector3(0 + k * 2.6, 6, 2)));
  const buf = new Float32Array(16 * boxMatrices.length);
  boxMatrices.forEach((m, i) => m.copyToArray(buf, i * 16));
  box.thinInstanceSetBuffer('matrix', buf, 16, true);
  box.thinInstanceRefreshBoundingInfo(false);
  const testMats: StandardMaterial[] = [];
  for (const mesh of [sphere, box]) {
    const m = new StandardMaterial(`${mesh.name}_mat`, scene);
    m.specularColor = Color3.Black();
    mesh.material = m;
    testMats.push(m);
  }
  await scene.whenReadyAsync();
  diorama.probeCamera(); // compteur de draw calls créé avant la première variante
  for (let i = 0; i < 5; i++) await frame();

  // --- Variantes ------------------------------------------------------------------------------------------
  const terrainMat = scene.getMaterialByName('terrain_mat') as StandardMaterial;
  const kitMat = scene.getMaterialByName('kit_atlas') as StandardMaterial;
  const all = [terrainMat, kitMat, ...testMats].filter(Boolean);
  for (const m of all) m.unfreeze();
  const p1 = all.map(m => new UserLightingToon(m));
  const shading = diorama.getBoardShading();
  // test materials : famille kit pour P2
  for (const m of testMats) shading.register(m, 'kit');
  const hemi = scene.getLightByName('hemiLight') as Light & { intensity: number };
  const sun = scene.getLightByName('sunLight') as Light & { intensity: number };
  const base = { hemi: hemi.intensity, sun: sun.intensity };
  const params = shading.params;
  const levels = { hi: [...params.toonHi], mid: [...params.toonMid], lo: [...params.toonLo] };
  // l'essai mesure les trois niveaux de [SPEC-RND-003] : bande basse du kit ramenée à celle du terrain
  params.toonLoKit = [...params.toonLo] as [number, number, number];

  const setVariant = async (name: string) => {
    hemi.intensity = base.hemi; sun.intensity = base.sun;
    params.toonHi = levels.hi as [number, number, number]; params.toonMid = levels.mid as [number, number, number]; params.toonLo = levels.lo as [number, number, number]; params.toonLoKit = levels.lo as [number, number, number];
    const t0 = performance.now();
    for (const p of p1) p.on = name === 'p1' || name === 'p1-lumieres';
    diorama.setShadingMode(name.startsWith('p2') ? (name === 'p2-cartes' ? 'toon-cartes' : 'toon') : 'actuel');
    if (name.endsWith('lumieres')) { hemi.intensity = 2.0; sun.intensity = 0.2; }
    if (name === 'p2-albedo') { params.toonHi = [1, 1, 1]; params.toonMid = [1, 1, 1]; params.toonLo = [1, 1, 1]; params.toonLoKit = [1, 1, 1]; }
    for (const m of all) m.markDirty(true);
    for (let i = 0; i < 300 && !scene.isReady(); i++) await frame();
    const readyMs = performance.now() - t0;
    for (let i = 0; i < 6; i++) await frame();
    const cam = diorama.probeCamera();
    return { variant: name, readyMs, drawCalls: cam.drawCalls, activeMeshes: cam.activeMeshes, shading: diorama.probeShading() };
  };

  // --- Points d'échantillonnage (écran) -------------------------------------------------------------------
  const project = (v: Vector3) => {
    const e = scene.getEngine();
    const p = Vector3.Project(v, Matrix.Identity(), scene.getTransformMatrix(), scene.activeCamera!.viewport.toGlobal(e.getRenderWidth(), e.getRenderHeight()));
    return { x: p.x, y: p.y };
  };
  const sunDir = new Vector3(...BOARD_SUN_DIR);
  const level = (ndl: number) => (ndl > TOON_LEVELS.thresholdHi ? TOON_LEVELS.hi : ndl > TOON_LEVELS.thresholdLo ? TOON_LEVELS.mid : TOON_LEVELS.lo);
  const samples = () => {
    const cam = scene.activeCamera!;
    const eye = cam.globalPosition;
    // sphère : centre et rayon à l'écran
    const c = project(sphere.position);
    const right = Vector3.Cross(cam.getDirection(Vector3.Forward()), Vector3.Up()).normalize();
    const edge = project(sphere.position.add(right.scale(2.5)));
    // faces des boîtes : centre et normale locaux → monde
    const pos = box.getVerticesData(VertexBuffer.PositionKind)!, nrm = box.getVerticesData(VertexBuffer.NormalKind)!, col = box.getVerticesData(VertexBuffer.ColorKind)!;
    const faces: { instance: number; face: number; x: number; y: number; ndl: number; level: number; color: number[]; expected: number[] }[] = [];
    boxMatrices.forEach((m, k) => {
      for (let f = 0; f < 6; f++) {
        const ctr = new Vector3(0, 0, 0);
        for (let v = 0; v < 4; v++) ctr.addInPlace(new Vector3(pos[(f * 4 + v) * 3], pos[(f * 4 + v) * 3 + 1], pos[(f * 4 + v) * 3 + 2]));
        ctr.scaleInPlace(0.25);
        const n = new Vector3(nrm[f * 12], nrm[f * 12 + 1], nrm[f * 12 + 2]);
        const w = Vector3.TransformCoordinates(ctr, m), nw = Vector3.TransformNormal(n, m).normalize();
        if (Vector3.Dot(nw, eye.subtract(w).normalize()) < 0.25) continue; // face peu visible
        const ndl = Vector3.Dot(nw, sunDir);
        const color = [col[f * 16], col[f * 16 + 1], col[f * 16 + 2]];
        const p = project(w);
        faces.push({ instance: k, face: f, x: p.x, y: p.y, ndl, level: level(ndl), color, expected: color.map(v => v * level(ndl)) });
      }
    });
    // dessus de tuiles sans pose ni semis : albédo = couleur de sommet, bande haute (N·L = 0,816)
    const covered = new Set<number>();
    for (const p of map.placements) for (let dy = -1; dy <= 3; dy++) for (let dx = -1; dx <= 3; dx++) covered.add((p.y + dy) * map.width + p.x + dx);
    const tiles: { tx: number; ty: number; x: number; y: number; color: number[] }[] = [];
    for (let ty = 1; ty < map.height - 1; ty += 3) for (let tx = 1; tx < map.width - 1; tx += 3) {
      const t = map.tiles[ty][tx];
      if (covered.has(ty * map.width + tx) || (t.prop && t.prop !== 'NONE')) continue;
      const w = tileToWorld(map, tx, ty);
      const p = project(new Vector3(w.x, tileTopY(map, tx, ty, surface), w.z));
      const cc = dioramaGroundColor(t);
      tiles.push({ tx, ty, x: p.x, y: p.y, color: [cc.r, cc.g, cc.b] });
    }
    return { sphere: { x: c.x, y: c.y, r: Math.abs(edge.x - c.x) }, faces, tiles };
  };

  (window as unknown as { __derisk: unknown }).__derisk = { ready: true, setVariant, samples, seed: SEED, webgl: scene.getEngine().webGLVersion };
}

main().catch(e => { console.error(e); (window as unknown as { __derisk: unknown }).__derisk = { error: String(e?.stack ?? e) }; });
