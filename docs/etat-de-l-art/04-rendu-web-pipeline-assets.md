# 04 — Rendu web et pipeline d'assets

> **Avant de vous fier à ce chapitre** : lire les arbitrages et les errata de [README.md](README.md) (§ 3 et § 4), qui font foi en cas de désaccord.

> Version installée vérifiée : `@babylonjs/core` **7.54.3** et `@babylonjs/loaders` **7.54.3** (`node_modules/*/package.json`). Les mentions « présente (7.54.3) » ont été vérifiées par grep dans les `.d.ts`/`.js` installés. `@babylonjs/materials` n'est **pas** installé.
> Chapitres voisins : génération d'architecture → 01 ; solvabilité/pathfinding → 02 ; jointures relief/objets → 03 ; références WC3/Myth II → 05 ; mesure des kits KayKit (grille, pivots, triangles) → 06.

## En une page

1. Un type de pièce = un mesh source = **1 draw call** en thin instances, quel que soit le nombre d'occurrences. Le `clone()` actuel coûte 1 draw call par occurrence.
2. Cible : ≤ 50 draw calls en jeu (terrain 2, eau 2, kit 30, unités 8, effets 4, UI 2), soit 10 de marge. Pas de shadow map sur le kit.
3. Charger le GLB-kit une seule fois avec `LoadAssetContainerAsync`, détacher chaque pièce de `__root__`, puis cuire la transformation dans les sommets (`bakeCurrentTransformIntoVertices`).
4. Un seul matériau toon (`ShaderMaterial` + includes `instancesDeclaration`/`instancesVertex`) sur l'atlas 1024², partagé par tout le kit. Babylon ajoute seul `INSTANCES`/`THIN_INSTANCES`.
5. Destruction ou construction : réécrire la matrice de l'instance (échelle 0 pour la masquer) avec un buffer non statique. On ne reconstruit pas le buffer.
6. Un script Node (glTF-Transform) produit `kit.manifest.json` : triangles, bbox et pivot par pièce. Le cœur pur vérifie ainsi Σ occurrences × triangles < 100 000 sans WebGL.
7. Une pièce absente du manifeste ou du GLB est remplacée par un mesh procédural de même bbox. Le fallback est une source de thin instances comme les autres.
8. On mesure avec `SceneInstrumentation` + `getActiveIndices()/3` sur une caméra fixe, et Playwright pour la capture. `NullEngine` vérifie le graphe, mais pas les draw calls réels ni l'image.

## État de l'art

### Instancing : clone, InstancedMesh, thin instances, fusion
**Principe.** `clone()` partage la géométrie, mais chaque clone est un mesh complet : 1 draw call par sous-mesh, avec culling et matrice calculés par le CPU. `createInstance()` (InstancedMesh) regroupe les instances d'une même source en 1 draw call. Chaque instance reste un nœud (position, picking, culling individuel), ce qui garde un coût CPU par objet. Les thin instances (`thinInstanceAdd`, `thinInstanceSetBuffer("matrix", f32, 16)`) ne sont qu'un buffer de matrices : coût JS quasi nul, mais leur culling est global (« either all thin instances are drawn … or none »). La couleur par instance passe par `thinInstanceSetBuffer("color", f32, 4)`, sans enregistrement préalable. `Mesh.MergeMeshes` fusionne des meshes statiques en un seul (option multi-matériaux).
**Forces/limites.** Pour un diorama fixe où tout est visible, le culling global ne coûte rien. Ajouter ou retirer des thin instances coûte plus cher qu'avec InstancedMesh. Une matrice de déterminant négatif (miroir) s'affiche mal si elle est mélangée à des positives.
Toutes présentes (7.54.3) : `thinInstanceAdd`, `thinInstanceSetBuffer`, `thinInstanceBufferUpdated`, `thinInstancePartialBufferUpdate`, `thinInstanceSetMatrixAt`, `thinInstanceCount`, `thinInstanceEnablePicking`, `thinInstanceRefreshBoundingInfo`, `createInstance`, `Mesh.MergeMeshes`/`MergeMeshesAsync`. `pickingInfo.thinInstanceIndex` est présent, ce qui permet de picker une instance.
- « Thin Instances », https://doc.babylonjs.com/features/featuresDeepDive/mesh/copies/thinInstances **[V]**
- « Instances », https://doc.babylonjs.com/features/featuresDeepDive/mesh/copies/instances **[V]** (supportés pour picking, collisions et ombres ; `instancedBuffers` pour la couleur)

### Gel et optimisation de scène
`mesh.freezeWorldMatrix()`, `material.freeze()`, `scene.freezeActiveMeshes()`, `mesh.doNotSyncBoundingInfo`, `scene.skipPointerMovePicking`, `scene.blockMaterialDirtyMechanism`, `scene.performancePriority` et `SceneOptimizer` sont tous présents (7.54.3). La doc précise que `freezeActiveMeshes` fige la liste des meshes actifs : un mesh ajouté ensuite n'apparaît pas avant un `unfreezeActiveMeshes()`. Elle signale aussi que `performancePriority` Aggressive n'est pas rétrocompatible. `SceneOptimizer` dégrade la qualité par paliers selon le FPS. Il est utile en filet de sécurité sur TV, mais il est non déterministe : à désactiver pendant les mesures.
- « Optimizing Your Scene », https://doc.babylonjs.com/features/featuresDeepDive/scene/optimize_your_scene **[V]**
- « How to use SceneOptimizer », https://doc.babylonjs.com/features/featuresDeepDive/scene/sceneOptimizer **[I]**

### Chargement glTF
`LoadAssetContainerAsync(source, scene, { pluginExtension: ".glb" })` (fonction de module) est présente (7.54.3). `SceneLoader.LoadAssetContainerAsync` y est marquée `@deprecated`, et `loadAssetContainerAsync` (minuscule) aussi. Le conteneur n'ajoute rien à la scène tant qu'on n'appelle pas `addAllToScene()`. `container.instantiateModelsToScene(nameFn, cloneMaterials, { doNotInstantiate })` (présente) duplique toute une hiérarchie. Il convient aux modèles animés, pas au décor de masse. Le loader crée un nœud `__root__` qui porte la conversion glTF main droite → Babylon main gauche (rotation `[0,1,0,0]` en mode AUTO). Il ne faut pas « re-miroiter » les meshes. Le loader règle aussi `mesh.sideOrientation` selon la main de la scène (vu dans `glTFLoader.js`, ligne 790). Extensions présentes dans les loaders 7.54.3 : `KHR_mesh_quantization`, `EXT_meshopt_compression`, `KHR_draco_mesh_compression`, `KHR_texture_basisu`, `EXT_texture_webp`, `EXT_mesh_gpu_instancing` (ce dernier produit lui-même des thin instances).
- « glTF File Loader » (page « glTF »), https://doc.babylonjs.com/features/featuresDeepDive/importers/glTF **[V]**
- « Loading Any File Type », https://doc.babylonjs.com/features/featuresDeepDive/importers/loadingFileTypes **[I]**

### Optimisation d'assets (glTF-Transform, KTX2)
glTF-Transform fournit une CLI et une bibliothèque `@gltf-transform/functions` : `optimize` (tout-en-un), `dedup`, `prune`, `join`, `weld`, `simplify`, `quantize`, `meshopt`, `draco`, `palette`, `resize`, `etc1s`/`uastc` (KTX2/Basis), `merge` (plusieurs modèles → un), `flatten`, `instance`, `inspect`. `palette` fusionne les matériaux à couleur unie en texture-palette. Elle ignore les matériaux déjà texturés : elle est inutile pour KayKit, qui a déjà son atlas. `join` réduirait les draw calls, mais fusionnerait des pièces qu'on veut instancier séparément : à **ne pas** appliquer au kit. Pour un kit low-poly, le gain de `meshopt`/`quantize` porte sur le poids réseau, pas sur le GPU. Draco ajoute un décodeur WASM qui ralentit le démarrage sur TV.
- « CLI », https://gltf-transform.dev/cli **[V]**
- « palette », https://gltf-transform.dev/modules/functions/functions/palette **[V]**
- « KTX 2.0 Texture Compression », https://doc.babylonjs.com/features/featuresDeepDive/materials/using/ktx2Compression **[I]**

### Style toon et contours
`CellMaterial` (materials library, `@babylonjs/materials/cell/cellMaterial`, **non installé**) va jusqu'à 5 niveaux d'éclairage (`computeHighLevel`). Il ne permet pas de choisir exactement 3 bandes ni leurs seuils. `MaterialPluginBase` (présent) injecte du GLSL dans Standard/PBR (`getCustomCode`, `CUSTOM_FRAGMENT_BEFORE_FRAGCOLOR`…) et hérite de tout (ombres, brouillard, instances). En contrepartie, les points d'injection ne sont pas garantis d'une version à l'autre. `ShaderMaterial` (présent) donne un contrôle total et le shader le moins cher. On a vérifié dans `shaderMaterial.js` 7.54.3 qu'il ajoute `#define INSTANCES`, `THIN_INSTANCES` et `INSTANCESCOLOR` et pousse les attributs `world0..3`. Le shader doit seulement inclure `instancesDeclaration` et `instancesVertex`. `NodeMaterial` (présent) exige un bloc Instances. Pour les contours, `mesh.renderOutline` (OutlineRenderer) et `EdgesRenderer` sont présents et gèrent les thin instances (le code les référence). Chacun ajoute au moins 1 draw call par mesh source. La coque inversée (inverted hull) revient à un second mesh source en `cullBackFaces` inversé, soit +1 draw call par type.
- « Material Plugins », https://doc.babylonjs.com/features/featuresDeepDive/materials/using/materialPlugins **[V]**
- « Cell Shading Material », https://doc.babylonjs.com/toolsAndResources/assetLibraries/materialsLibrary/cellShadingMat **[V]**
- Forum « Shader Material doesn't work with instances », https://forum.babylonjs.com/t/shader-material-doesnt-work-with-instances/793 **[E]**
- Forum « Thin Instance on shader material », https://forum.babylonjs.com/t/thin-instance-on-shader-material/13008 **[E]**

### Ombres
`ShadowGenerator` (ESM, `useBlurExponentialShadowMap`) et `CascadedShadowGenerator` sont présents. Une shadow map rejoue chaque caster dans une passe de profondeur : avec des thin instances, cela fait +1 draw call par type caster, plus un flou plein écran (ESM flouté). Sur TV, le fill-rate du flou est le vrai coût **[I]**. Avec une caméra fixe et une lumière fixe, l'alternative est une ombre « blob » : un quad à texture radiale, lui-même en thin instances (1 draw call pour tout), complété par de l'occlusion peinte dans les couleurs de sommet du terrain.
- « Shadows », https://doc.babylonjs.com/features/featuresDeepDive/lights/shadows **[I]**

### Sol : décalques et mélange
`MeshBuilder.CreateDecal` (présent) crée un mesh projeté par décalque : +1 mesh et +1 draw call chacun, donc à réserver à 2–3 cas. `mesh.decalMap` (`MeshUVSpaceRenderer`, présent) peint dans une texture en espace UV du terrain : 0 draw call par image après la peinture, mais il faut des UV uniques sur le terrain. Pour herocraft, la solution la moins chère est déjà en place : les **couleurs par sommet** du terrain (chemins, abords). Le mélange (splatting) de 3–4 textures via un canal de poids peut s'ajouter plus tard dans le même shader toon.
- « Decals », https://doc.babylonjs.com/features/featuresDeepDive/mesh/decals **[I]**

### Smart TV
Samsung publie la version du moteur web par année : 2017 M47, 2018 M56, 2019 M63, 2020 M69, 2021 M76, 2022 M85, 2023 M94, 2024 M108, 2025 M120. LG publie aussi la sienne : webOS 3.x (2016–17) Chromium 38, 4.x (2018–19) 53, 5.x (2020) 68, 6.x (2021) 79, 22 → 87, 23 → 94, 24 → 108, 25 → 120, 26 → 132. **Aucune des deux pages ne documente WebGL 2, les limites GPU/mémoire ni les formats compressés.** Samsung mentionne seulement « WebGL API (Canvas 3D) ». La documentation publique est donc maigre. Inférence **[I]** : WebGL 2 est arrivé dans Chrome 56, donc les TV antérieures à 2018 (Tizen) ou à 2020 (webOS 5, Chromium 68) sont exclues d'office. Les SoC TV étant des GPU mobiles (Mali), il faut s'attendre à ETC2/ASTC plutôt qu'à S3TC, à `maxTextureSize` éventuellement 4096, et à un fill-rate faible en 4K. Précautions : lire `engine.getCaps()` (`etc2`, `astc`, `s3tc`, `maxTextureSize`, champs présents), rendre en 1080p via `engine.setHardwareScalingLevel()` (présente), n'utiliser qu'un atlas 1024² et éviter les post-process plein écran.
- « Web Engine Specifications » (Samsung), https://developer.samsung.com/smarttv/develop/specifications/web-engine-specifications.html **[V]**
- « Web API and Web Engine » (LG webOS TV), https://webostv.developer.lge.com/develop/specifications/web-api-and-web-engine **[V]**

### Tests sans GPU
`NullEngine` (présent) exécute la scène sans contexte WebGL sous Node/Vitest. Il permet de vérifier le graphe de scène, le nombre de meshes, de `thinInstanceCount` et de matériaux, ainsi que les boîtes englobantes (`getHierarchyBoundingVectors`). Il ne permet de vérifier ni la compilation des shaders, ni les draw calls réels, ni l'image. Pour l'image, on capture avec Playwright : Chromium headless avec `--use-gl=swiftshader` ou `angle`, puis comparaison `toHaveScreenshot` avec seuil. Spector.js capture une image et liste chaque appel GL.
- « NullEngine » (doc « Running Babylon.js on a server »), https://doc.babylonjs.com/setup/support/serverSide **[I]**
- Spector.js, https://spector.babylonjs.com **[I]**

## Cours

### (a) Budget de draw calls
Formule pour une passe couleur :
- **clone** : DC = Σ occurrences × sous-meshes par pièce.
- **InstancedMesh / thin** : DC = Σ types visibles × sous-meshes par pièce.

Chaque passe supplémentaire (shadow map, outline, coque inversée) multiplie la partie concernée. Exemple : 25 types × 1 matériau (atlas KayKit) × 600 occurrences. En clones : 600 DC. En thin instances : 25 DC, puis 50 si toutes les pièces projettent une ombre. Si une pièce avait 2 matériaux, elle aurait 2 sous-meshes et coûterait 2 DC.

| Poste | Cible DC | Remarque |
|---|---|---|
| Terrain | 2 | un mesh à couleurs par sommet, plus les falaises |
| Eau / lave | 2 | un mesh par fluide |
| Kit (murs, bâtiments, ruines, props, végétation) | 30 | 1 par type, matériau toon unique |
| Héros / monstres | 8 | 1 par modèle animé |
| Effets (blobs d'ombre, sélection, particules) | 4 | blobs en thin instances = 1 |
| UI (fantôme de construction, GUI) | 2 | HUD en HTML = 0 |
| **Total / marge** | **48 / 12** | **< 60** |

Triangles : le kit doit rester sous ~75 000 pour laisser 25 000 au terrain et aux unités. C'est au cœur de le vérifier grâce au manifeste (f).

### (b) Kit GLB → thin instances
```ts
import { LoadAssetContainerAsync } from "@babylonjs/core/Loading/sceneLoader";
import "@babylonjs/loaders/glTF";
import { Matrix, Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";

export interface Placement { pieceId: string; x: number; y: number; z: number; rotY: number; scale: number }

export async function loadKit(scene: Scene, url: string): Promise<Map<string, Mesh>> {
  const c = await LoadAssetContainerAsync(url, scene, { pluginExtension: ".glb" });
  const sources = new Map<string, Mesh>();
  for (const m of c.meshes) {
    if (m.name === "__root__" || m.getTotalVertices() === 0) continue;
    const mesh = m as Mesh;
    mesh.setParent(null);                       // garde la transformation monde (dont le miroir de __root__)
    mesh.bakeCurrentTransformIntoVertices();    // matrice identité ; retourne les faces si déterminant < 0
    sources.set(mesh.name, mesh);               // nom du nœud glTF = pieceId (cf. manifeste)
  }
  c.addAllToScene();
  c.meshes.find(m => m.name === "__root__")?.dispose();
  return sources;
}

export function placeAll(src: Mesh, list: Placement[]): void {
  const buf = new Float32Array(list.length * 16);
  const m = new Matrix(), q = new Quaternion(), s = new Vector3(), t = new Vector3();
  list.forEach((p, i) => {
    Quaternion.RotationYawPitchRollToRef(p.rotY, 0, 0, q);
    s.setAll(p.scale); t.set(p.x, p.y, p.z);
    Matrix.ComposeToRef(s, q, t, m);
    m.copyToArray(buf, i * 16);
  });
  src.thinInstanceSetBuffer("matrix", buf, 16, false); // false = buffer modifiable, voir (e)
}
```
Le loader a aussi fixé `mesh.sideOrientation`. Après le bake (qui appelle `flipFaces` si le déterminant est < 0), vérifiez qu'aucune pièce n'est rendue « retournée ». Si c'est le cas, remettez `mesh.sideOrientation` à la valeur par défaut. Ce point n'a **pas été testé** sur un kit réel ; il faut l'écrire comme premier test d'intégration. Pivot et échelle : voir le chapitre 06. Si le manifeste fournit un pivot non centré, appliquez `mesh.bakeTransformIntoVertices(Matrix.Translation(-px, -py, -pz))` avant de placer.

### (c) Fallback procédural
```ts
function sourceFor(id: string, kit: Map<string, Mesh>, man: Manifest, scene: Scene): Mesh {
  const hit = kit.get(id);
  if (hit) return hit;
  const b = man.pieces[id]?.bbox ?? { min: [-.5, 0, -.5], max: [.5, 1, .5] };
  const box = MeshBuilder.CreateBox(`fallback_${id}`, {
    width: b.max[0] - b.min[0], height: b.max[1] - b.min[1], depth: b.max[2] - b.min[2] }, scene);
  box.bakeTransformIntoVertices(Matrix.Translation(0, (b.max[1] - b.min[1]) / 2 + b.min[1], 0));
  console.warn(`[kit] pièce manquante: ${id}, fallback boîte`);
  return box;
}
```
Si `LoadAssetContainerAsync` rejette (404, GLB corrompu), on part d'une `Map` vide : toute la carte passe en fallback et le jeu reste jouable. Dans `props-mesh.ts`, on peut brancher les générateurs procéduraux actuels à la place de la boîte.

### (d) Matériau toon partagé (3 bandes, compatible instances)
```ts
import "@babylonjs/core/Shaders/ShadersInclude/instancesDeclaration";
import "@babylonjs/core/Shaders/ShadersInclude/instancesVertex";
const vs = `precision highp float;
attribute vec3 position; attribute vec3 normal; attribute vec2 uv;
#include<instancesDeclaration>
uniform mat4 viewProjection; varying vec3 vN; varying vec2 vUV;
void main(){
#include<instancesVertex>
  vN = normalize(mat3(finalWorld) * normal); vUV = uv;
  gl_Position = viewProjection * finalWorld * vec4(position, 1.0);
}`;
const fs = `precision highp float;
uniform sampler2D atlas; uniform vec3 lightDir; varying vec3 vN; varying vec2 vUV;
void main(){
  float d = dot(normalize(vN), -lightDir);
  float band = d > 0.5 ? 1.0 : (d > 0.0 ? 0.7 : 0.45);   // 3 bandes
  gl_FragColor = vec4(texture2D(atlas, vUV).rgb * band, 1.0);
}`;
Effect.ShadersStore.toonVertexShader = vs;
Effect.ShadersStore.toonFragmentShader = fs;
const toon = new ShaderMaterial("toon", scene, "toon", {
  attributes: ["position", "normal", "uv"],
  uniforms: ["world", "viewProjection", "lightDir"], samplers: ["atlas"] });
toon.setTexture("atlas", atlasTexture);
toon.setVector3("lightDir", new Vector3(-0.5, -1, -0.3).normalize());
```
On assigne `toon` à toutes les sources. Le matériau est compatible avec les clones, l'InstancedMesh et les thin instances. Il ne gère ni ombres reçues ni brouillard : c'est voulu, pour rester cohérent avec les blobs. Si un jour il faut des shadow maps, passez à un `MaterialPluginBase` sur `StandardMaterial`.

### (e) Pièce détruite ou construite
- **Masquer** : écrire une matrice d'échelle 0 à l'index, puis `src.thinInstancePartialBufferUpdate("matrix", m16, index * 16)` ou `thinInstanceSetMatrixAt(i, Matrix.Scaling(0, 0, 0))`. C'est O(1) et l'index reste stable. Il faut que le buffer ait été créé avec `staticBuffer = false`. Sinon, la propriété présente `thinInstanceAllowAutomaticStaticBufferRecreation` recrée le buffer, ce qui coûte cher.
- **Construire** : réserver dès le départ des emplacements « vides » (échelle 0) pour chaque type constructible, puis les activer. Sinon, on réalloue et on rappelle `thinInstanceSetBuffer`.
- **Réécrire tout le buffer** : seulement au changement de carte. Pour le picking, activez `src.thinInstanceEnablePicking = true` : `pickInfo.thinInstanceIndex` renvoie l'index. Pensez à `thinInstanceRefreshBoundingInfo()` après un ajout hors de la bbox actuelle.

### (f) Manifeste du kit (Node, sans WebGL)
```ts
// tools/kit-manifest.ts — npx tsx tools/kit-manifest.ts public/kit/kit.glb
import { NodeIO } from "@gltf-transform/core";
import { getBounds } from "@gltf-transform/core";
const doc = await new NodeIO().read(process.argv[2]);
const pieces: Record<string, unknown> = {};
for (const node of doc.getRoot().listNodes()) {
  const mesh = node.getMesh(); if (!mesh) continue;
  const tris = mesh.listPrimitives().reduce((n, p) =>
    n + (p.getIndices()?.getCount() ?? p.getAttribute("POSITION")!.getCount()) / 3, 0);
  const { min, max } = getBounds(node);
  pieces[node.getName()] = { triangles: tris, bbox: { min, max },
    pivot: [(min[0] + max[0]) / 2, min[1], (min[2] + max[2]) / 2],
    primitives: mesh.listPrimitives().length };          // = draw calls par type
}
console.log(JSON.stringify({ version: 1, pieces }, null, 2));
```
L'API `getBounds` et le reste de cet extrait ont été écrits **[I]** de mémoire de glTF-Transform v4 : à vérifier au moment d'installer `@gltf-transform/core`, qui n'est pas installé. Le cœur pur charge le JSON et vérifie `Σ count(pieceId) × triangles ≤ budget` ainsi que `Σ types × primitives ≤ budget DC` dans un test Vitest. Fusion des GLB en un kit : `gltf-transform merge a.glb b.glb kit.glb`, puis `dedup`, `prune` et `weld`. Pas de `join`, pas de `flatten` si les noms des nœuds servent d'identifiants.

### (g) Mesure reproductible
```ts
const inst = new SceneInstrumentation(scene);
inst.captureFrameTime = true;
scene.onAfterRenderObservable.add(() => {
  (window as any).__perf = { dc: inst.drawCallsCounter.current,
    tris: scene.getActiveIndices() / 3, ms: inst.frameTimeCounter.lastSecAverage };
});
```
`SceneInstrumentation`, `drawCallsCounter`, `frameTimeCounter`, `getActiveIndices` et `engine._drawCalls` (interne, à éviter) sont présents (7.54.3). Protocole : seed et carte fixes, caméra fixe, `SceneOptimizer` désactivé. On attend 120 images, puis Playwright lit `window.__perf` et capture l'image. L'Inspector et Spector.js servent au diagnostic manuel. Les FPS mesurés sur poste de dev ne prédisent pas ceux d'une TV : il faut un relevé sur appareil.

## Comparatif pour herocraft

| Critère | clone (actuel) | InstancedMesh | Thin instances | Merge statique |
|---|---|---|---|---|
| Draw calls | 1 / occurrence | 1 / type | 1 / type | 1 / matériau |
| Mémoire / CPU | nœud complet par occurrence | nœud léger par occurrence | 64 o par occurrence | géométrie dupliquée |
| Mise à jour dynamique | facile | facile (dispose) | matrice à l'index, O(1) | rebuild complet |
| Picking | natif | natif | `thinInstanceEnablePicking` + index | sous-mesh / face seulement |
| Ombres (shadow map) | oui, ×occurrences | oui, 1 DC / type | oui, 1 DC / type | oui, 1 DC |
| Toon `ShaderMaterial` | oui | oui (`INSTANCES`) | oui (`THIN_INSTANCES`) | oui |

**Recommandation.** Utiliser les thin instances pour tout le kit et la végétation : le coût en draw calls dépend du nombre de types et non d'occurrences, et le culling global n'a aucun inconvénient sur un diorama fixe entièrement visible. Garder InstancedMesh ou des meshes normaux seulement pour les quelques objets qui ont un état propre (bâtiment fantôme, coffre animé, unités). Réserver le merge statique au terrain et aux falaises, qui ne changent jamais. Le clone est à abandonner.

## Pièges connus

- `__root__` porte un miroir : parenter des thin instances sous `__root__` inverse Z. Il faut détacher et cuire la transformation (b), puis vérifier le sens des faces.
- Scale négative dans les placements (miroir de pièce) : des déterminants mixtes donnent un rendu faux. Faites des variantes miroir comme sources séparées.
- `thinInstanceSetBuffer(..., staticBuffer = true)` par défaut : les mises à jour partielles recréent alors le buffer. Passez `false` pour les types destructibles.
- `scene.freezeActiveMeshes()` gèle la liste : un mesh source créé après le gel (fallback tardif, construction) reste invisible. Il faut appeler `unfreezeActiveMeshes()` puis geler de nouveau.
- `ShaderMaterial` sans import des includes `instancesDeclaration`/`instancesVertex` (build ES6 tree-shaké) échoue à la compilation. N'écrivez jamais `world0..3` à la main.
- WebGL 2 et les textures compressées sur TV ne sont pas documentés : testez `getCaps()` au démarrage et repliez-vous sur PNG/WebP 1024² non compressé.

## À lire en premier

1. « Thin Instances » — doc Babylon (15 min) : https://doc.babylonjs.com/features/featuresDeepDive/mesh/copies/thinInstances
2. « Optimizing Your Scene » — doc Babylon (15 min) : https://doc.babylonjs.com/features/featuresDeepDive/scene/optimize_your_scene
3. « glTF File Loader » — doc Babylon, section `__root__` et main (10 min) : https://doc.babylonjs.com/features/featuresDeepDive/importers/glTF
4. « CLI » — glTF-Transform (10 min) : https://gltf-transform.dev/cli
5. Tables des moteurs web Samsung (5 min) et LG (5 min) : https://developer.samsung.com/smarttv/develop/specifications/web-engine-specifications.html, https://webostv.developer.lge.com/develop/specifications/web-api-and-web-engine
