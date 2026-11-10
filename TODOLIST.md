# HeroCraft — Todolist des corrections techniques

Ce document recense les anomalies, régressions et améliorations prioritaires identifiées sur la base du code actuel et des spécifications [`SPECS.md`](./SPECS.md).

---

## P0 — Physique de l'eau (`water.ts`) & rendu aquatique

La migration vers `fluids.ts` a débranché `src/core/generator/water.ts` (`HydrologyGenerator`) et laissé le rendu de l'eau en simple couleur de sommet sur le maillage du terrain.

- [ ] **Réintégrer `HydrologyGenerator` (`src/core/generator/water.ts`) dans le pipeline (`src/core/generator/map-generator.ts`)** :
  - [ ] Exécuter `HydrologyGenerator.generateHydrology(elevation, waterLevel)` en étape dédiée pour produire `waterMap`, `shallowWaterMap`, `riverMap` et `waterDepth` (avec la logique de rivière qui s'arrête proprement au contact d'une nappe d'eau existante, contrairement à `fluids.ts`).
  - [ ] Faire consommer ces résultats par `FluidSimulator` (`src/core/generator/fluids.ts`) afin que l'hydrologie reste la source de vérité pour l'eau et que `FluidSimulator` se concentre sur la superposition de la lave et les réactions de trempe (lave + eau $\rightarrow$ `LITHO_VOLCANIC`, mise à jour de `shallowWaterMap` et `waterDepth`).
  - [ ] Exposer / vérifier les gués praticables (`SHALLOW_WATER` si `waterDepth <= 0.05` ou rivière étroite) et les eaux profondes (`DEEP_WATER`) conformément à `[SPEC-WAT-001]` et `[SPEC-WAT-002]`.
- [ ] **Plan d'eau 3D dynamique & écume (`[SPEC-WAT-003]`)** :
  - [ ] Remettre un plan d'eau 3D semi-transparent indépendant à l'altitude `waterLevel * heightScale` (avec creusement réel du lit sous l'eau sur le mesh du terrain).
  - [ ] Ajouter l'ondulation sinusoïdale de surface (`y(t) = y0 + A * sin(wt + phi)`) dans la boucle de rendu `DioramaScene`.
  - [ ] Générer le contour d'écume blanche sur les bordures terre/eau.
- [ ] **Physique de rivière / pente** :
  - [ ] Éviter que la rivière reste coincée dans un minimum local (creusement léger du lit ou A* / *priority-flood* vers le lac ou le bord de carte le plus proche).
  - [ ] Supprimer ou raccorder la logique dupliquée entre `water.ts` et `fluids.ts` pour éviter toute divergence.

---

## P1 — Bugs fonctionnels & cohérence Core / Renderer

- [ ] **Aligner l'altitude 3D entre `TerrainMeshBuilder`, `PropsRenderer`, `BuildingRenderer` et le pion Héros** :
  - [ ] Extraire une fonction partagée `computeDisplayElevation(rawElev, heightScale, terraceMode, terraceSteps)` (actuellement dupliquée dans `terrain-mesh.ts` avec `heightScale = 3.8`, alors que `props-mesh.ts` et `building-renderer.ts` utilisent `3.5` sans prendre en compte `terraceMode` / `terraceSteps`).
  - [ ] Passer `terraceMode`, `terraceSteps` et `heightScale` à `PropsRenderer.renderProps`, `renderHeroPawn`, `renderPathRibbon` et `BuildingRenderer` pour que props, bâtiments, héros et tracé A* reposent exactement sur la surface des terrasses.
- [ ] **Corriger le raccordement de bordure (`WorldGraph.stitchBorder`) lors des transitions (`[SPEC-TRN-002]`, `[SPEC-TRN-003]`)** :
  - [ ] Dans `src/main.ts` (`evacuateToNextMap`), `stitchBorder` est actuellement appelé sur une matrice temporaire jetée immédiatement ; déplacer l'injection de `BorderSeamData` en option de `MapGenerator.generate(...)` (avant l'étape fluides/navigation/props) afin que les tuiles, rivières, falaises, clearance et le mesh 3D soient recalculés avec les vraies hauteurs raccordées.
  - [ ] Utiliser `WorldGraph.deriveChunkSeed(seed, chunkX, chunkY)` de manière cohérente dans `MapGenerator` (aligné avec `[SPEC-TRN-001]`).
  - [ ] Gérer la cohérence du point de sortie / entrée (`exits`) pour garantir un passage $2 \times 2$ praticable en bordure Est/Ouest.
- [ ] **Corriger les validations de construction (`src/core/construction/building-system.ts`)** :
  - [ ] Refuser la construction sur les tuiles contenant de la lave (`tile.fluid === 'LAVA'`).
  - [ ] Refuser la construction sur une case déjà occupée par un bâtiment (`!tile.walkable` lorsque `!tile.isWater && !tile.isCliff`), car `STRUCTURE_CAMP`, `STRUCTURE_PIROGUE` et `STRUCTURE_AIRSHIP` ne posent pas de `prop` sur `mapData.tiles`.
  - [ ] Ajouter `TREASURE_CHEST`, `RUNIC_ALTAR` et `CAMP_FIRE_SITE` dans la détection d'obstacles de construction (et clarifier `NavigationAnalyzer.isSolidObstacle`).
  - [ ] Vérifier la connectivité A* depuis `mapData.heroSpawn` (`[SPEC-BLD-002]`) et ajouter un contrôle d'accessibilité pour `buildable`.
  - [ ] Aligner le seuil de falaise/dénivelé entre `SPECS.md` (`0.22` vs `0.18` dans `MAP_CONFIG.CLIFF_THRESHOLD`, `0.05` vs `0.09`/`0.08` dans `BuildingSystem`).
- [ ] **Corriger le timing de simulation / timer dans `src/main.ts`** :
  - [ ] Nettoyer les `setInterval` actifs (déplacement du héros `isHeroMoving` et jauge de défense `progressTimer`) lors d'un appel à `regenerate()` ou `evacuateToNextMap()` pour éviter les collisions d'état et les fuites sur changement de graine en plein déplacement.

---

## P2 — Performance & Budget GPU (`[SPEC-SYS-002]`: `< 60` draw calls)

- [ ] **Remplacer `clone()` par de l'instancing GPU dans `src/renderer/props-mesh.ts`** :
  - [ ] Utiliser `mesh.createInstance(...)` (ou `ThinInstance`) pour les arbres, rochers, ruines, tonneaux, caisses, filons, etc., au lieu de créer des centaines de `Mesh` clonés.
  - [ ] Mettre en cache et réutiliser les `StandardMaterial` dans `PropsRenderer` et `BuildingRenderer` (et les `dispose()` proprement ou les conserver au niveau de la scène) au lieu d'en instancier de nouveaux à chaque `renderHeroPawn`, `renderPathRibbon`, `CAMP_FIRE_SITE` ou `renderBuilding`.
- [ ] **Optimiser la structure d'openSet dans `AStarPathfinder` (`src/core/navigation/pathfinding.ts`)** :
  - [ ] Remplacer la recherche linéaire `openSet.splice(lowestIndex, 1)` par un tas binaire (*Min-Heap*) et éviter les allocations répétées de clés string `${x},${y}` (utiliser un index entier `y * width + x` et des `Float32Array` / `Uint8Array`).
- [ ] **Réduire le coût du recalcul `clear` / re-render lors de changements mineurs** :
  - [ ] Séparer le re-render du pion héros et du ruban de chemin de la reconstruction complète de la scène.

---

## P3 — Fidélité aux Spécifications (`SPECS.md`) & Qualité de code

- [ ] **Érosion différentielle selon la lithologie (`[SPEC-GEO-002]` étape 6 & `[SPEC-GEO-005]`)** :
  - [ ] Pondérer les facteurs d'érosion thermique et hydraulique dans `erosion.ts` par la dureté de la roche (`LITHO_GRANITE: 1.0`, `LITHO_METEORIC: 0.95`, `LITHO_VOLCANIC: 0.85`, `LITHO_SANDSTONE: 0.6`, `LITHO_ALLUVIUM: 0.2`).
- [ ] **Plaques tectoniques Voronoi (`[SPEC-GEO-003]`)** :
  - [ ] Ajouter la couche de plaques Voronoi ($P \in [4, 8]$) et leurs lignes de faille/surrection dans `geology.ts`.
- [ ] **Distribution des props par Poisson-disc (`[SPEC-GEO-002]` étape 10)** :
  - [ ] Remplacer le tirage uniforme par tuile dans `props.ts` par un échantillonnage Poisson-disc déterministe pour un espacement naturel des arbres/rochers.
- [ ] **Shader Cel-Shading BotW & Splatting multi-textures (`[SPEC-RND-003]`, `[SPEC-TEX-001]`)** :
  - [ ] Implémenter le matériau/shader Toon à 3 bandes de luminance + Fresnel Rim Light et le splatting triplanaire (herbe, roche striée, terre battue, sable, basalte/magma) — Jalon M2.
- [ ] **Nettoyage & outillage** :
  - [ ] Corriger le commentaire de `PRNG.hashString` (`src/core/math/prng.ts`) : l'algorithme implémenté est FNV-1a 32-bit, pas MurmurHash3.
  - [ ] Ajouter un script de tests unitaires (ex. Vitest) vérifiant le déterminisme bit-exact de `PRNG` + `MapGenerator`, la cohérence de `NavigationAnalyzer` / `AStarPathfinder` et les prédicats de `BuildingSystem` dans un environnement Node headless (`[SPEC-SYS-003]`).
