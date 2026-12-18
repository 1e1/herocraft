# H0 — Essais de dérisquage du kit KayKit (D1 échelle, D2 hauteur et occultation)

Essais jetables, décembre 2026, branche `habillage/plan`, Babylon.js 7.54.3. Code d'essai : `tools/spikes/h0/`. **La décision finale sur D1 et D2 revient à l'humain qui regarde les captures** ; ce rapport donne les mesures, ce que montrent les images et une recommandation.

Légende : **MESURÉ** = chiffre sorti d'un script ; **OBSERVÉ SUR CAPTURE** = vu sur une image de ce dossier ; **NON VÉRIFIÉ** = supposé.

## Rejouer

Depuis la racine du dépôt :

```sh
tools/spikes/h0/fetch-assets.sh                 # packs CC0 GitHub KayKit → tools/spikes/h0/.cache/ (ignoré par git)
sh tools/spikes/h0/measure/run.sh               # mesures sur fichiers → mesures-fichiers.md / .json
npx vite --config tools/spikes/h0/vite.config.ts   # page interactive : http://localhost:5174/?scale=0.5&wallH=1.2
node tools/spikes/h0/capture.mjs                # lance Vite + Chromium headless, écrit captures/*.png et captures/metrics.json
python3 -I tools/spikes/h0/analyse/png_diff.py A.png B.png   # différence de pixels entre deux captures
```

Paramètres d'URL de la page : `scale=1|0.5`, `wallH=full|1.2`, `low=1`, `atlas=1|0`, `view=canon|close|back`, `cull=1|0`, `fix=1|0`, `charScale=<facteur>`, `seed=s0`, `hud=0`.
`capture.mjs` utilise `/Applications/Chromium.app` (option `--chrome <chemin>` pour un autre binaire).

## Ce que fait l'essai

- Carte réelle `MapGenerator.generate({ seed: 's0' })`. Terrain rendu par le **renderer existant** `TerrainMeshBuilder.createTerrainMesh` (mode `BOTW_DIORAMA`, relief ×3,8, terrasses 7 paliers), importé en lecture seule. Lumières et caméra canonique copiées de `diorama-scene.ts` (alpha −π/2,3, beta π/3,2, rayon 46, cible (0 ; 0,8 ; 0)).
- Salle de l'objectif (seed s0) : salle 2, rectangle des tuiles x 35..43, y 3..9 (9 × 7 tuiles), au bord nord de la carte, au bord du cratère de lave. Enceinte rectangulaire suivant ce rectangle, piliers aux coins, **ouverture de 3 tuiles sur le côté ouest** (côté du spawn). Les modules qui ne tombent pas juste chevauchent leur voisin ; un module plus court que la place restante est étiré en X (2 cas par variante).
- Chaque module est posé à la **hauteur minimale** du terrain sous son empreinte (il s'enfonce dans le haut de la pente, il ne flotte jamais).
- 6 props près du mur nord (`barrel_small`, `box_small`, `chest`, `torch_lit` du Dungeon ; `lantern_standing`, `gravestone` du Halloween), à l'échelle du kit.
- Personnage `Knight.glb` (Adventurers) en animation `2H_Melee_Idle`, avec une épée et un bouclier (les 5 autres armes du fichier sont masquées), posé à **1 tuile derrière la face intérieure du mur sud** (côté caméra). Échelle par défaut 1,595 (mesurée : profondeur du corps 1,25 → 2 tuiles), variante `charScale=1,014` (hauteur 2,5).
- Pièces du kit : **un mesh source par type de pièce, en thin instances**. La transformation glTF (racine `__root__`, conversion main droite → main gauche) et l'échelle du kit sont **cuites dans les sommets** ; la pose (position, rotation Y, échelles non uniformes X pour l'étirement et Y pour `wallH=1.2`) est dans la matrice de chaque thin instance.
- Atlas fusionné : `dungeon_texture.png` et `halloweenbits_texture.png` (1024² chacun) collés côte à côte dans un canvas 2048 × 1024 ; UV recalés à l'import (`u' = u·0,5 + 0` pour Dungeon, `+ 0,5` pour Halloween) ; un seul `StandardMaterial`, adressage CLAMP, mipmaps actives.

## 1. Mesures sur fichiers (MESURÉ)

Détail complet, méthode et coupes : [mesures-fichiers.md](mesures-fichiers.md) (script `tools/spikes/h0/measure/gltf_measure.py`, Python stdlib, `-I`).
« Réel » = fichier tel quel ; « cadre » = sans les battants (nœuds séparés `*_door`, `gate_left/right`) ni les grilles minces.

### 1.1 Ouvertures — un héros de 2 tuiles de large passe-t-il ?

| Pièce | Largeur libre réel / cadre | Hauteur libre (cadre) | ×1 : passe ? (marge) | ×0,5 : passe ? (marge) | Remarque |
|---|---|---|---|---|---|
| `wall_doorway` (D) | 0 / 2,00 | 2,71 | non ; oui sans battant (0,00) | non (−1,00) | battant fermé `wall_doorway_door` |
| `wall_doorway_scaffold` (D) | 0 / 2,00 | 2,71 | oui sans battant (0,00) | non (−1,00) | battant séparé |
| `wall_doorway_sides` (D) | 2,00 / 2,00 | 2,71 | oui (0,00) | non (−1,00) | |
| `wall_doorway_Tsplit` (D) | 2,00 / 2,00 | 2,71 | oui (0,00) | non (−1,00) | pièce de 8 de long |
| `wall_open_scaffold` (D) | 3,50 / 3,50 | 3,20 | oui (1,50) | non (−0,25) | |
| `wall_arched` (D) | 0 / 0 | — | non | non | fenêtre/niche : allège pleine jusqu'à 0,51 |
| `wall_gated` (D) | 0 / 0 | — | non | non | fenêtre à grille : allège pleine jusqu'à 0,84 |
| `arch` (H) | 3,00 / 3,00 | 3,65 | oui (1,00) | non (−0,50) | |
| `arch_gate` (H) | 0 / 3,00 | 3,65 | oui sans battants (1,00) | non (−0,50) | battants `arch_gate_left/right` |
| `fence_gate` (H) | 0 / 3,00 | 2,99 | oui sans battants (1,00) | non (−0,50) | pas de linteau |

**Aucune ouverture du kit ne laisse passer un héros de 2 de large à ×0,5.** À ×1, les portes Dungeon passent sans aucune marge (2,00 pour 2,00) ; l'arche et le portail Halloween laissent 1 de marge.

### 1.2 Personnages (pose de repos, armes exclues)

| Perso | Haut. | Larg. X (bras en T) | Prof. Z | Facteur → 2×2 | Hauteur obtenue | / mur ×1 (4) | / mur ×0,5 (2) | / 1,2 | Facteur → haut. 2,5 |
|---|---|---|---|---|---|---|---|---|---|
| Barbarian | 2,40 | 1,94 | 1,26 | 1,582 | 3,79 | 95 % | 190 % | 316 % | 1,043 |
| Knight | 2,47 | 1,94 | 1,25 | 1,595 | 3,94 | 98 % | 197 % | 328 % | 1,014 |
| Mage | 2,72 | 2,09 | 2,04 (chapeau) | 0,956 | 2,60 | 65 % | 130 % | 216 % | 0,921 |
| Rogue | 2,19 | 1,94 | 1,02 | 1,969 | 4,31 | 108 % | 215 % | 359 % | 1,143 |
| Rogue_Hooded | 2,25 | 1,94 | 1,16 | 1,729 | 3,89 | 97 % | 195 % | 324 % | 1,110 |

Base du facteur : profondeur Z du corps (la largeur X est faussée par la T-pose). Squelettes à l'échelle 1 (pas d'armature ×0,01). Triangles : 4 000 à 4 800 par personnage seul, 5 683 à 6 952 avec toutes les armes du fichier.
**Conséquence :** un personnage KayKit (proportions « chibi », tête énorme) mis à l'empreinte 2×2 mesure 3,8 à 4,3 de haut, soit la hauteur d'un mur ×1. Aucun ne passe sous une porte Dungeon (2,71) à cette échelle.

### 1.3 Pièces linéaires (58 fichiers Dungeon + Halloween) — hauteur à ×1

| Hauteur ×1 | Pièces |
|---|---|
| 1,10 | `barrier`, `barrier_half` (D) |
| 1,40 | `barrier_column`, `barrier_colum_half`, `barrier_corner`, `column` (D) |
| 1,50 | `fence_pillar_broken` (H) |
| 2,00 | `fence_seperate`, `fence_seperate_broken` (H) |
| 2,20 | `fence`, `fence_broken`, `fence_pillar` (H) |
| 3,00 | `fence_gate` (H) |
| 3,30 | `post`, `post_lantern`, `post_skull` (H) |
| 3,50 | `rubble_half`, `rubble_large` (D) |
| 4,00 | tous les `wall_*`, `pillar`, `pillar_decorated`, `stairs_walled` (D) |
| 4,40 / 4,41 | `pillar` (H) / `arch`, `arch_gate` (H) |
| 5,10 | `stairs_wall_left`, `stairs_wall_right` (D) |

- **Sous 1,2 à ×1 (2/58)** : `barrier`, `barrier_half`.
- **Sous 1,2 à ×0,5 (12/58)** : `barrier`, `barrier_half`, `barrier_colum_half`, `barrier_column`, `barrier_corner`, `column` (D) ; `fence_pillar_broken`, `fence_seperate`, `fence_seperate_broken`, `fence`, `fence_broken`, `fence_pillar` (H).
- Aucun mur (`wall_*`) ne tient sous 1,2 sans écrasement vertical : il faut ×0,3 à ×1 et ×0,6 à ×0,5.

## 2. Essai de rendu (MESURÉ dans Chromium headless)

Mesures prises après 20 images, par `SceneInstrumentation.drawCallsCounter.current` et `scene.getActiveIndices() / 3`. Fichier brut : [captures/metrics.json](captures/metrics.json).

| Variante | Draw calls | Triangles actifs | Meshes sources kit | Instances kit | Triangles kit | Hauteur mur | Matériaux kit |
|---|---|---|---|---|---|---|---|
| `scale=1 wallH=full` | 19 | 15 122 | 8 | 18 | 6 424 | 4,0 | 1 |
| `scale=1 wallH=1.2` | 19 | 15 122 | 8 | 18 | 6 424 | 1,2 | 1 |
| `scale=0.5 wallH=full` | 19 | 17 592 | 8 | 23 | 8 894 | 2,0 | 1 |
| `scale=0.5 wallH=1.2` | 19 | 17 592 | 8 | 23 | 8 894 | 1,2 | 1 |
| `scale=1 low=1` (barrier) | 19 | 11 786 | 8 | 18 | 3 088 | 1,1 | 1 |
| `scale=0.5 low=1` | 19 | 12 236 | 8 | 23 | 3 538 | 0,55 | 1 |
| `scale=0.5 wallH=1.2 atlas=0` | 19 | 17 592 | 8 | 23 | 8 894 | 1,2 | 2 |

Décomposition (MESURÉ, la somme tombe juste) : 19 draw calls = 1 terrain + 8 sources du kit + 10 sous-meshes du personnage ; triangles = 3 402 terrain + kit + 5 296 personnage.
Remarques :
- Le nombre de draw calls ne dépend que du nombre de **types** de pièces, pas du nombre d'instances (8 murs ou 13 murs : même coût), ce qui confirme le comportement attendu des thin instances.
- **Un personnage KayKit coûte 10 draw calls et 5 296 triangles** (corps en 6 morceaux + casque, cape, épée, bouclier). C'est plus que tout le kit de la salle. Pour 4 héros + des ennemis, il faudra fusionner les sous-meshes (un mesh skinné par personnage) ou réduire l'équipement : NON VÉRIFIÉ.
- La salle est petite (9 × 7) : 8 modules à ×1, 13 à ×0,5. Le coût en triangles de ×0,5 vient du nombre de modules (×1,6 ici, ×2 attendu sur un périmètre long).

### Jointures avec le relief (MESURÉ)

Écart de hauteur du terrain sous l'empreinte de chaque module (base posée au minimum) : ×1 moyenne 0,57, max 1,07 (8 modules) ; ×0,5 moyenne 0,40, max 1,05 (13 modules). **Un mur de 1,2 posé sur une pente de 1,05 est enterré aux 7/8 du côté haut.** Sur capture, on voit des modules voisins décalés en hauteur (marche visible au milieu du mur sud) et le bas des murs découpé par le terrain au bord du cratère. Le choix « base au minimum » ne suffit pas pour des murs bas : il faut des fondations (`floor_foundation_*`) ou aplanir l'empreinte (voir 03-jointures).

## 3. Captures (OBSERVÉ SUR CAPTURE)

Toutes en 1600 × 900. Le personnage est animé : deux captures d'une même scène diffèrent légèrement sur le personnage.

| Variante | Caméra canonique | Gros plan sur l'enceinte |
|---|---|---|
| ×1, murs pleins | ![](captures/s1-full-canon.png) | ![](captures/s1-full-close.png) |
| ×1, murs 1,2 | ![](captures/s1-h12-canon.png) | ![](captures/s1-h12-close.png) |
| ×0,5, murs pleins | ![](captures/s05-full-canon.png) | ![](captures/s05-full-close.png) |
| ×0,5, murs 1,2 | ![](captures/s05-h12-canon.png) | ![](captures/s05-h12-close.png) |
| ×1, barrières basses | ![](captures/s1-low-canon.png) | ![](captures/s1-low-close.png) |
| ×0,5, barrières basses | ![](captures/s05-low-canon.png) | ![](captures/s05-low-close.png) |

Complémentaires : héros de 2,5 de haut [×1 pleins](captures/s1-full-close-char25.png), [×0,5 murs 1,2](captures/s05-h12-close-char25.png) ; vues de l'autre côté [×1 pleins](captures/s1-full-back.png), [×0,5 murs 1,2](captures/s05-h12-back.png) ; [sans culling](captures/s1-full-close-nocull.png) ; [cuisson sans correction de l'ordre des indices](captures/s1-full-close-nofix.png) ; [×0,5 murs 1,2 sans atlas](captures/s05-h12-close-noatlas.png) et [vue canonique](captures/s05-h12-noatlas-canon.png).

Ce qu'on y voit :
- **Caméra canonique** : l'enceinte occupe environ 1/8 de la largeur d'écran, en haut à droite, au bord nord de la carte. À cette distance, on distingue la forme de l'enceinte et le personnage, pas le détail des briques. Dans `s1-full-canon` seules les pointes du casque du personnage (3,94 de haut) dépassent du mur de 4. Dans `s05-h12-canon` le personnage (casque, tête) est bien visible au-dessus des murs.
- **×1, murs pleins (4)** : enceinte massive de donjon, plus haute que large en apparence ; le personnage de 3,94 est caché sauf les pointes du casque ; avec un héros de 2,5 (`char25`), il est **totalement invisible**. L'intérieur de la salle n'est visible que dans sa moitié nord.
- **×1, murs 1,2** : les murs écrasés à ×0,3 deviennent des dalles épaisses (1 d'épaisseur pour 1,2 de haut) aux moulures aplaties : ça ressemble à une bordure de trottoir, pas à un mur. Les props ×1 (tonneau, coffre, pierre tombale) ont une taille cohérente avec le chevalier.
- **×0,5, murs pleins (2)** : le mur de 2 cache le bas du personnage ; le chevalier à 3,94 a l'air d'un géant dans une maquette ; tonneau et caisse (0,5) paraissent minuscules à côté de lui.
- **×0,5, murs 1,2** : murs écrasés à ×0,6, le motif de briques reste lisible ; le personnage est visible de la poitrine à la tête ; c'est la variante où l'on lit le mieux à la fois l'enceinte, l'ouverture à l'ouest et le personnage. Avec un héros de 2,5 (`s05-h12-close-char25`), les proportions héros / murs / props sont les plus cohérentes des captures.
- **Barrières basses (`low`)** : à ×1 (1,1), rambarde à balustres, l'intérieur est entièrement lisible ; erreur de l'essai : `barrier_column` mesure 4 de long (ce n'est pas un poteau), donc les coins débordent de 1,5 à 2 tuiles ; on voit aussi des balustres coupés par le terrain ; à ×0,5 (0,55), on dirait une rampe de maquette ferroviaire, à peine visible depuis la caméra canonique.

## 4. Atlas fusionné et sens des faces

**Atlas fusionné : fonctionne.** Toutes les pièces Dungeon et Halloween s'affichent avec un seul matériau (MESURÉ : 1 matériau kit au lieu de 2). Comparaison pixel à pixel avec la variante `atlas=0` (deux textures d'origine) : 0,38 % de pixels différents dans le gros plan, dont 0,012 % d'un écart supérieur à 16/255, **tous dans la zone du personnage animé** (boîte x 759..888, y 280..458) ; en vue canonique 0,026 % et 7 pixels. Aucune couture visible en bord de case sur les captures (OBSERVÉ). Marge naturelle : les UV mesurés s'arrêtent à 0,981 (Dungeon) et commencent à 0,031 (Halloween), soit ≥ 19 px de chaque côté de la frontière ; un saignement aux derniers niveaux de mipmap reste possible à très grande distance (NON VÉRIFIÉ). Le gain en draw calls est **nul** dans ce montage (un mesh source par pièce = un draw call de toute façon) ; il ne paiera que si l'on fusionne plusieurs pièces dans un même mesh.

**Sens des faces : correct après une correction, constatée de trois façons.**
1. **Mesure** dans la page (`windingAgreement`) : part des triangles dont la normale géométrique (ordre des indices) va dans le sens de la normale stockée. Boîte de référence `CreateBox` (correcte par construction) : 0. Pièces cuites par `VertexData.transform(worldMatrix)` seul : **1 pour les 11 pièces, donc l'inverse de la référence**. Après réinversion de l'ordre des indices : 0 pour les 11 pièces, comme la référence.
2. **Capture sans correction** (`s1-full-close-nofix`) : murs « retournés » (on voit l'intérieur des volumes, faces extérieures absentes, éclairage incohérent) ; 10,1 % des pixels diffèrent de la capture corrigée.
3. **Capture corrigée, culling actif, vue des deux côtés** (`s1-full-close` et `s1-full-back`, caméra tournée de 180°) : faces extérieures et intérieures correctes. Différence avec la même vue **sans culling** : 0,013 % de pixels au-delà de 16/255, tous dans la zone du personnage : le culling ne retire rien de visible.

Explication : `VertexData.transform` inverse l'ordre des indices quand le déterminant est négatif (c'est le cas de la matrice glTF, qui contient l'échelle Z −1), ce qui conserve la convention glTF « CCW = face avant ». Or le loader rendait ces meshes avec `sideOrientation = ClockWise` *et* une matrice monde négative ; un `Mesh` neuf aux sommets cuits a une matrice positive et attend l'ordre inverse. Correction : réinverser les indices une fois après la cuisson (ou `mesh.sideOrientation = Material.CounterClockWiseSideOrientation`, NON VÉRIFIÉ).

## 5. D1 et D2 : ce que montrent les mesures et les captures

### D1 — échelle du kit

- Pour ×0,5 : un module = 2 tuiles = l'empreinte du héros, l'enceinte suit mieux une salle de 7 à 11 tuiles (13 modules au lieu de 8, moins de chevauchements) ; le motif de briques reste lisible.
- Contre ×0,5 : **aucune pièce à passage du kit ne laisse passer le héros** (1,00 de large pour les portes, 1,50 pour l'arche) ; les ouvertures devront être des trous entre modules, pas des pièces « porte ». Les props (tonneau 0,5) paraissent minuscules à côté du personnage.
- Contre ×1 : les portes passent avec 0 de marge ; un mur de 4 cache entièrement un héros de 2,5 placé 1 tuile derrière.
- **Le vrai problème est le personnage** : à l'empreinte 2×2, un KayKit mesure 3,8 à 4,3 de haut (proportions chibi). Il faut découpler l'empreinte de collision (2×2) de l'échelle visuelle du personnage.

**Recommandation : ×0,5 pour les pièces linéaires (murs, clôtures), ouvertures faites par absence de module, et personnages à ~2,5 de haut (facteur ≈ 1,0) avec une empreinte de collision 2×2 indépendante du maillage ; les props restent à ×1 (taille cohérente avec un héros de 2,5 sur `s1-h12-close`).** Ce qui la contredit : mélanger ×0,5 (murs) et ×1 (props) n'a pas été capturé tel quel ; et le héros de 2,5 reste plus haut que les murs ×0,5 (2), ce qui peut donner un effet « maquette » que seule la revue humaine des captures tranchera.

### D2 — hauteur et occultation

- À la caméra canonique, un mur de 4 cache entièrement le personnage 1 tuile derrière (OBSERVÉ, `s1-full-canon`, `s1-full-close-char25`) : la règle « une pièce de hauteur h masque ~1,5 h tuiles » est confirmée qualitativement (non mesurée en tuiles).
- À 1,2, le personnage est lisible (OBSERVÉ, toutes les variantes `h12`). L'écrasement vertical est acceptable à ×0,6 (kit ×0,5), laid à ×0,3 (kit ×1).
- Sur pente, un mur de 1,2 posé au minimum du terrain peut être enterré aux 7/8 (écart max mesuré 1,05 sous un module).

**Recommandation : plafond de 1,2 pour toute pièce devant du sol marchable, obtenu par les pièces naturellement basses quand elles existent (12 pièces à ×0,5) et sinon par écrasement vertical des murs à ×0,5 (facteur 0,6), jamais à ×1 (0,3) ; murs pleins réservés aux bords de carte et aux arrière-plans sans sol jouable derrière.** Ce qui la contredit : des murs de 1,2 ne lisent plus comme « bâtiments » (enceinte de jardin plutôt que forteresse), et sur relief ils exigent des fondations ou un aplanissement de l'empreinte, sinon ils disparaissent dans la pente.

## 6. API Babylon 7.54.3 réellement utilisées et qui ont marché

`Engine`, `Scene`, `ArcRotateCamera`, `HemisphericLight`, `DirectionalLight`, `SceneInstrumentation.drawCallsCounter.current`, `Scene.getActiveIndices()`, `Scene.getActiveMeshes()`, `Scene.whenReadyAsync()`, `LoadAssetContainerAsync(url, scene)` (fonction libre de `@babylonjs/core/Loading/sceneLoader`, avec `import '@babylonjs/loaders/glTF'`), `AssetContainer.addAllToScene()`, `AssetContainer.dispose()`, `AnimationGroup.start(true)/stop()`, `VertexData.ExtractFromMesh(mesh, true, true)`, `VertexData.transform(matrix)`, `VertexData.merge(others, true)`, `VertexData.applyToMesh(mesh, false)`, `AbstractMesh.computeWorldMatrix(true)`, `Mesh.thinInstanceAdd(matrix, false)` + `thinInstanceBufferUpdated('matrix')` + `thinInstanceRefreshBoundingInfo(false)`, `Mesh.thinInstanceCount`, `Matrix.Compose(scale, quaternion, translation)`, `Quaternion.RotationYawPitchRoll`, `Texture(url, scene, noMipmap=false, invertY=false)` sur un data-URL de canvas, `Texture.CLAMP_ADDRESSMODE`, `StandardMaterial`, `CreateBox` (référence), `refreshBoundingInfo({ applySkeleton: false })`.

## 7. Pièges rencontrés

1. **`thinInstanceAdd(m, false)` n'envoie rien au GPU** : sans `thinInstanceBufferUpdated('matrix')` à la fin, les instances ne s'affichent pas, alors que les draw calls sont comptés (première série de captures : enceinte invisible, 24 draw calls).
2. **Sens des faces après cuisson** : voir § 4. `VertexData.transform` seul donne des murs retournés.
3. **Le fichier personnage contient toutes les armes** (2 épées, 4 boucliers, épée de main gauche) superposées : il faut les masquer, sinon la boîte englobante et le coût (6 952 triangles, 15 sous-meshes) sont faux.
4. **La largeur d'un personnage en T-pose est faussée par les bras** ; la profondeur Z du Mage est pilotée par son chapeau.
5. **`npm test` à la racine ramasse les tests des `.worktrees/`** des autres agents (70 tests, dont certains en échec chez eux). Les 11 tests du dépôt principal passent avec `npx vitest run --exclude '.worktrees/**'`.
6. `barrier_column` n'est pas un poteau de coin (4 × 1,4 × 0,7) : il faut lire les boîtes avant de choisir une pièce, d'où l'intérêt du manifeste.
7. `WEBGL_debug_renderer_info` n'est pas exposé dans Chromium headless : on ne sait pas si le rendu est matériel ou SwiftShader.

## 8. Ce qui reste à vérifier

- Mélange ×0,5 (murs) + ×1 (props) + héros 2,5 dans une même capture : non fait.
- Occultation mesurée en tuiles (projection écran du sommet du mur) : seulement observée.
- Fondations / aplanissement sous les murs bas sur pente : non essayé.
- Coût GPU réel (temps d'image) et comportement sur Smart TV : non mesuré (headless, GPU inconnu).
- Saignement de l'atlas aux petits niveaux de mipmap à grande distance : non observé à la distance canonique, non testé au-delà.
- Fusion des sous-meshes du personnage en un seul draw call : non essayée.
- Une seule carte (seed s0) et une seule salle, petite (9 × 7) : la ressemblance des captures avec d'autres salles n'est pas vérifiée.
- `mesh.sideOrientation = CounterClockWise` comme alternative à la réinversion des indices : non testé.
