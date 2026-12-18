# 06 — Kits d'assets 3D : sources, licences et mesures sur fichiers

> **Avant de vous fier à ce chapitre** : lire les arbitrages et les errata de [README.md](README.md) (§ 3 et § 4), qui font foi en cas de désaccord.

Légende des preuves : **[V]** lu sur une page officielle (URL citée) ; **[M]** mesuré sur les fichiers réels par script ; **[I]** inféré ; **n.m.** non mesuré.

Voir aussi : 01 (génération d'architecture), 03 (jointures relief/objets), 04 (rendu Babylon), 05 (habillage WC3 / Myth II).

## En une page

1. Le socle mesuré est formé de trois packs KayKit gratuits CC0 tirés du GitHub de l'auteur : Dungeon Remastered (203 GLB), Halloween Bits (63 glTF) et Medieval Hexagon (221 glTF).
2. Dungeon et Halloween partagent la même échelle et une grille de 4 unités. Un mur fait 4 × 4 × 1 (longueur × hauteur × épaisseur) et les dalles font 2×2 ou 4×4. Le pivot est au centre de l'empreinte, au niveau du sol : on importe à l'échelle 1, donc 1 tuile = 1 unité.
3. Medieval Hexagon est environ 4,8 fois plus petit : un hexagone fait 2,00 × 2,31, un tonneau 0,21 contre 1,02. Ses bâtiments monoblocs et ses remparts sont utilisables mis à l'échelle ×4 ; ses tuiles hexagonales sont à écarter.
4. Il n'y a pas d'atlas commun : chaque pack a sa propre image 1024², avec des hash différents. Les trois suivent la même grille de 8 × 4 dégradés et tous les UV restent dans [0,1]. On peut donc les fusionner en un seul atlas en recalant les UV à l'import, ce qui donne un seul matériau.
5. Les murs du Dungeon sont des volumes fermés : 1 unité d'épaisseur, autant de normales +Z que −Z, et une face du dessus. Ils sont utilisables en extérieur.
6. Triangles médians : 257 (Dungeon), 316 (Halloween), 288 (Hexagon). Les murs sont à 600 en médiane, les bâtiments Hexagon à 2 414.
7. L'habillage type (120 murs, 12 bâtiments, 150 props, 250 éléments de nature) totalise 140 000 à 205 000 triangles et ne passe pas. Une version réduite (50 murs, 12 bâtiments, 100 props, 250 éléments de nature à faible coût) tient sous 100 000.
8. Manquent : palissades en pieux, tentes de camp crédibles, quais, ponts à la grille de 4 et colonnes antiques. Ils sont à générer en code avec l'atlas fusionné. Les kits Kenney n'ont pas pu être téléchargés (blocage en mode auto).

## Sources et licences

Tableau repris du rapport précédent, vérifié sur pages en décembre 2026, et complété par les mesures.

| Pack | URL officielle | Licence | Formats | Modèles | Couverture | Texturage |
|---|---|---|---|---|---|---|
| KayKit Dungeon Remastered | https://kaylousberg.itch.io/kaykit-dungeon-pack ; dépôt https://github.com/KayKit-Game-Assets/KayKit-Dungeon-Remastered-1.0 (commit b0ca9bd, 2023-09-29) | [V] CC0, « don't resell unmodified copies » ; [M] LICENSE.txt CC0, crédit « not mandatory ». Extra et Source payants | [V] FBX, GLTF, OBJ ; [M] dépôt = 203 `.gltf.glb` et 208 OBJ | [M] 203 GLB | murs, sols, escaliers, portes, props (voir inventaire) | [V] atlas en dégradé 1024² ; [M] texture embarquée, sha1 `3d0193c8…` |
| KayKit Halloween Bits | https://kaylousberg.itch.io/halloween-bits ; https://github.com/KayKit-Game-Assets/KayKit-Halloween-Bits-1.0 (6dc69bf, 2023-10-06) | [V][M] CC0 | [M] 63 `.gltf` + `.bin` + PNG externe | [M] 63 | clôtures, arche, crypte, tombes, arbres morts, sapins, lanternes | [M] `halloweenbits_texture.png`, sha1 `0544f3b5…` |
| KayKit Medieval Hexagon | https://kaylousberg.itch.io/kaykit-medieval-hexagon ; https://github.com/KayKit-Game-Assets/KayKit-Medieval-Hexagon-Pack-1.0 (84fa4e9, 2024-04-26) | [V][M] CC0 | [M] 221 `.gltf` + `.bin` + PNG externe | [M] 221 (dont 4 × 18 bâtiments colorés) | bâtiments monoblocs, remparts, ponts, clôtures, tente, nature, tuiles hexagonales | [M] `hexagons_medieval.png`, sha1 `a0dad06a…` |
| KayKit Forest Nature | https://kaylousberg.itch.io/kaykit-forest | [V] CC0 | [V] FBX, GLTF, OBJ | [V] 100+ gratuits | arbres, rochers, buissons, herbe | [V] atlas 1024² — n.m. (absent du GitHub) |
| KayKit Medieval Builder (Legacy) | https://kaylousberg.itch.io/kaykit-medieval-builder-pack | [V] CC0, prix libre, n'est plus mis à jour | [V] FBX, OBJ, DAE, GLTF | [V] 200+ | [V] modes « hexagonal, square, or free placement », murs, 10+ bâtiments | n.m. (absent du GitHub) |
| KayKit Adventurers / Skeletons | https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Adventures-1.0 et …-Skeletons-1.0 | [V] CC0 | [V] GLTF, FBX | [V] 5 et 4 | personnages riggés | [V] atlas — n.m. |
| Quaternius Medieval Village MegaKit | https://quaternius.com/packs/medievalvillagemegakit.html | [V] CC0, mais **seule une partie est gratuite** | [V] FBX, OBJ, Blend, glTF | [V] 304 (complet) | murs, toits, portes, escaliers, « snap to a grid » | n.m. |
| Quaternius Ultimate Modular Ruins | https://quaternius.com/packs/ultimatemodularruins.html | [V] CC0 | [V] FBX, OBJ, Blend, **pas de glTF** | [V] 90 | ruines modulaires | n.m. |
| Quaternius Fantasy Props / Stylized Nature MegaKit | https://quaternius.com/packs/fantasypropsmegakit.html , …/stylizednaturemegakit.html | [V] CC0, partie gratuite seulement | [V] glTF inclus | [V] 211 / 116 | props de marché / 40 arbres, 27 rochers | [V] 4 jeux de textures (Props) |
| Kenney Castle, Fantasy Town, Survival, Pirate, Graveyard, Tower Defense, Nature | https://kenney.nl/assets/castle-kit (etc.) | [V] CC0 | [V] GLB selon https://www.kenney.nl/knowledge-base/game-assets-3d/model-packages | [V] 75 / 160 / 80 / 70 / 90 / 160 / 330 | [V] étiquettes seulement | [V] « each asset pack requires its own texture(s) » — n.m. |
| Poly Haven / ambientCG | https://polyhaven.com/license , https://ambientcg.com | [V] CC0 | — | — | textures de sol | — |
| Poly Pizza / Sketchfab | https://poly.pizza/docs/tos | [V] licence Creative Commons par modèle, non uniforme | — | — | — | à écarter |

## Mesures

### Méthode

- **Téléchargement.** Les archives publiques des dépôts GitHub de l'organisation `KayKit-Game-Assets` (codeload, tarball de HEAD) ont été extraites dans `$TMPDIR/assets-dl/<pack>/`, hors du dépôt. Rien n'a été exécuté depuis ces archives.
- **Script.** Un script Python maison (`$TMPDIR/assets-scripts/gltfstat.py`, lancé avec `python3 -I`, sans dépendance) parse l'en-tête GLB, le chunk JSON et le buffer binaire, ou bien le `.gltf` et son `.bin`.
  - Il parcourt la scène en composant les matrices des nœuds.
  - Il calcule la boîte englobante en transformant les 8 coins des `min/max` d'accesseur POSITION de chaque primitive.
  - Il compte les triangles (`indices.count/3`, mode 4) et les matériaux, images et nœuds.
  - Il lit l'orientation des normales : nombre de sommets dont la normale dépasse 0,7 sur ±X, ±Y, ±Z.
  - Les UV TEXCOORD_0 sont lus séparément.
- **Pivot.** Il est qualifié de « centré » si le centre XZ de la boîte est à moins de 5 % de l'origine, et de « au sol » si `minY` vaut à peu près 0.
- **Axe et unités.** L'axe vertical est Y, comme le veut la spécification glTF ; les `minY ≈ 0` mesurés le confirment. L'unité est le mètre glTF [I], sans signification physique ici.
- **Atlas.** Hash sha1 des PNG et des images embarquées, puis comparaison visuelle des trois atlas réduits à 256².

### Synthèse par pack [M]

| Mesure | Dungeon Remastered | Halloween Bits | Medieval Hexagon |
|---|---|---|---|
| Fichiers | 203 `.glb` | 63 `.gltf` | 221 `.gltf` |
| Triangles médiane / p90 / max | 257 / 986 / 3 499 | 316 / 620 / 2 064 | 288 / 2 992 / 5 659 |
| Somme de toutes les pièces | 88 722 | 23 545 | 217 910 |
| Matériaux par fichier | 1 (`texture`) partout | 1 (`HalloweenBits`) | 1 (`hexagons_medieval`) |
| Images | 1 embarquée, identique dans les 203 fichiers | 1 PNG externe | 1 PNG externe (14 copies identiques) |
| Hiérarchie | 1 nœud mesh pour 198 fichiers, 2 pour 5 | 1 pour 58, 2–3 pour 5 | 1 pour 193, 2–3 pour 28 |
| Squelette / animation | 0 / 0 | 0 / 0 | 0 / 0 |
| Largeurs X dominantes | 4,0 (39), 2,0 (36), 1,5 (35), 1,0 (25) | 2,0 (12), 1,0 (8), 4,0 (7) | 2,0 (67, hexagones) |
| Profondeurs Z dominantes | 0,25 (bannières), 1,0, 2,0, 4,0 | 1,0, 0,25, 0,5 | 2,31 (62, hexagones) |
| **Pas de grille** | **4** (murs, grandes dalles) et sous-pas 2 (petites dalles, fondations) | **4** (clôtures, dalles), sous-pas 2 | **hexagone 2,00 × 2,31**, aucun pas carré |
| **Pivot** | centre XZ / sol pour 91 fichiers. Exceptions : sols `minY = −0,10` (dessus à +0,05) ; bannières et étagères murales décalées en Z ; escaliers au bord avant (Z de 0 à 4) ; `wall_corner*`, `wall_half`, `wall_endcap` excentrés | centre / sol pour 39 fichiers ; arbres `minY` de −0,3 à −0,55 (racines enterrées) | centre de l'hexagone / sol pour 114 fichiers ; tuiles `minY = −1` (socle d'une unité) ; clôtures centrées à x = −1 (bord de l'hexagone) |
| UV TEXCOORD_0 | [0,008 ; 0,981] × [0,004 ; 0,992] | [0,031 ; 0,968] × [0,013 ; 0,995] | [0,017 ; 0,982] × [0,009 ; 0,982] |
| Échantillonneur | aucun (valeur par défaut) | REPEAT | REPEAT |

**Rapport d'échelle Hexagon → Dungeon [M].** Il est de 4,8 environ : `barrel` 0,21 de haut contre `barrel_small` 1,02, et `crate_A_big` 0,21 contre `box_small` 1,00. Halloween est à la même échelle que Dungeon : `fence` fait 4 de long, `pillar` 4,4, `candle` 0,79 contre 0,87.

### Atlas commun ? [M]

**Non.** Il y a trois fichiers distincts :

| Pack | sha1 | Taille |
|---|---|---|
| Dungeon | `3d0193c8c65c…` | 1024² |
| Halloween | `0544f3b51d63…` | 1024² |
| Hexagon | `a0dad06a5905…` | 1024² |

L'écart moyen par pixel à 32² vaut 51 à 58 sur 255. La disposition est la même (8 colonnes × 4 rangées de dégradés verticaux de 128 px), mais les couleurs et leur ordre diffèrent : on ne peut pas substituer un atlas à un autre.

Les UV restant dans [0,1], on peut empiler les trois atlas dans une texture unique (par exemple 2048² avec une case vide, ou 1024 × 3072) et appliquer `uv' = uv·s + offset` par pack à l'import. On obtient alors un seul matériau pour toute la scène [I : à valider visuellement, avec une attention au filtrage en bord de case ; prévoir une marge de 2 à 4 px ou un échantillonnage CLAMP].

### Contrôle : les murs du Dungeon sont-ils fermés ? [M]

Oui :

| Pièce | Boîte | Normales ±Z | Normales +Y |
|---|---|---|---|
| `wall` | 4,00 × 4,00 × 1,00 | +Z 144 / −Z 144 | 157 (dessus présent) |
| `wall_doorway` | — | 285 / 285 | — |
| `wall_broken` | — | 244 / 234 | — |
| `wall_half` | — | 84 / 84 | — |

Les normales −Y (124 pour `wall`) indiquent en plus des dessous de moulures ou de corniches. L'épaisseur d'une unité et la symétrie des normales montrent que ces murs ont deux faces et peuvent être vus de l'extérieur. Leur aspect « intérieur de donjon » (pierre sombre, torches) reste une question de style, pas de géométrie.

## Inventaire des pièces utiles

Les noms sont les noms réels des fichiers, sans extension. D = Dungeon, H = Halloween, X = Hexagon (à l'échelle ×4). Les dimensions sont **[M]** et données en largeur X × hauteur Y × profondeur Z.

| Catégorie | Pièces (pack) | Dimensions / triangles |
|---|---|---|
| Murs droits | `wall`, `wall_sloped`, `wall_cracked`, `wall_pillar` (D) | 4 × 4 × 1 ; 494 / 257 / 2 010 / 540 |
| Coins, T, croix | `wall_corner`, `wall_corner_small`, `wall_Tsplit`, `wall_Tsplit_sloped`, `wall_crossing` (D) | coin 2,5 × 2,5 (pivot excentré, de −2 à +0,5) ; croix 4 × 4 |
| Portes, passages | `wall_doorway`, `wall_doorway_sides`, `wall_doorway_Tsplit` (8 de long), `wall_arched`, `wall_gated`, `wall_corner_gated` (D) ; `arch`, `arch_gate` (H) | 4 × 4 × 1 ; 449 à 1 160 |
| Fenêtres | `wall_window_open`, `wall_window_closed`, `wall_archedwindow_open`, `wall_archedwindow_gated` (+ variantes `_scaffold`) (D) | 604 à 736 |
| Demi-murs, bouts | `wall_half`, `wall_half_endcap`, `wall_half_endcap_sloped`, `wall_endcap` (D) | 2 × 4 × 1, pivot au bord (x de 0 à 2 ou de −2 à 0) |
| Murs cassés, gravats | `wall_broken` (D), `rubble_half` (4 × 3,5 × 3), `rubble_large` (8,1 × 3,5 × 3,2) (D) ; `building_destroyed` (X) | 784 / 390 / 788 |
| Échafaudages | `wall_scaffold`, `wall_open_scaffold` (D) ; `building_scaffolding` (X) | — |
| Piliers, poteaux | `pillar` (1,5 × 4), `pillar_decorated`, `column` (0,7 × 1,4) (D) ; `pillar` (1 × 4,4), `post`, `post_lantern`, `fence_pillar` (H) | 44 à 776 |
| Sols, dalles | `floor_tile_small` (2×2), `floor_tile_large` (4×4), variantes `_broken`, `_weeds`, `_decorated` ; `floor_wood_*`, `floor_dirt_*` (D) ; `floor_dirt`, `floor_dirt_small`, `path_A`–`D` (H) | dalle épaisse de 0,15, dessus à +0,05 ; 20 à 589 |
| Fondations (socles) | `floor_foundation_allsides`, `_corner`, `_diagonal_corner`, `_front`, `_front_and_back`, `_front_and_sides` (D) | 2 × 2 × 2 (débord à 2,2) — utiles pour les terrasses et les jointures avec le relief (voir 03) |
| Grilles, pièges | `floor_tile_grate*`, `floor_tile_big_spikes`, `floor_tile_extralarge_grates` (8×8) (D) | — |
| Escaliers | `stairs`, `stairs_narrow`, `stairs_wide`, `stairs_walled`, `stairs_wall_left/right`, `stairs_wood` (D) | 4 à 7 de large × 4 de profondeur, montée de 4 ; pivot au bord bas, Z de 0 à 4 ; 296 à 790 |
| Barrières basses | `barrier`, `barrier_half`, `barrier_column`, `barrier_corner` (D) | 4 × 1,1 × 0,5 ; 42 à 128 — muret d'extérieur |
| Clôtures | `fence`, `fence_broken`, `fence_gate`, `fence_seperate*`, `fence_pillar*` (H : fer forgé et pierre) ; `fence_wood_straight(_gate)`, `fence_stone_straight(_gate)` (X : 1,15 de long → 4,6 à l'échelle ×4) | 4 × 2,2 × 0,5 (H) |
| Remparts | `wall_straight` (2 × 1,1 × 0,8 → 8 × 4,4 × 3,2 à ×4), `wall_straight_gate`, `wall_corner_A/B_inside/outside`, `wall_corner_A_gate` (X) | 304 à 820 — **coins à 60°/120° (hexagonaux)**, inutilisables tels quels sur une grille carrée |
| Bâtiments monoblocs | `building_home_A/B`, `building_tavern`, `building_blacksmith`, `building_church`, `building_market`, `building_barracks`, `building_archeryrange`, `building_lumbermill`, `building_mine`, `building_well`, `building_windmill`, `building_watermill`, `building_tower_A/B/base/catapult`, `building_castle` (X, 4 couleurs + neutre) ; `crypt` (6 × 8 × 8), `shrine` (H) | maison A 0,79 → 3,2 à ×4 ; château 1,98 × 3,98 → 7,9 × 15,9 ; 726 à 5 659 |
| Ponts | `building_bridge_A/B` (X) | 1,33 × 1,92, `minY = −1` → 5,3 × 7,7 à ×4 ; 604 ; conçu pour une rivière hexagonale |
| Tentes, camp | `tent` (X : 0,52³ → 2,1 à ×4, 86 triangles), `weaponrack`, `target`, `resource_lumber`, `resource_stone`, `wheelbarrow`, `flag_*` (X) | une seule tente, petite |
| Ruines, colonnes | `column`, `pillar`, `wall_broken`, `wall_cracked`, `rubble_*` (D) ; `arch`, `pillar`, `gravestone`, `grave_A_destroyed` (H) | aucune colonne antique cannelée |
| Props | `barrel_small`, `barrel_large`, `box_small`, `box_large`, `crates_stacked`, `chest`, `chest_gold`, `keg`, `table_small/medium/long`, `stool`, `chair`, `trunk_*`, `torch`, `torch_lit`, `torch_mounted`, `candle*`, `banner_*` (42 variantes), `sword_shield` (D) ; `lantern_standing`, `bench`, `coffin`, `pumpkin_*`, `skull` (H) | médiane des props simples : 207 triangles |
| Nature | `tree_dead_small/medium/large`, `tree_pine_orange/yellow_small/medium/large` (H, couleurs d'automne) ; `tree_single_A/B`, `trees_A/B_small/medium/large`, `rock_single_A`–`E`, `hills_*`, `mountain_*` (X) | sapins H : 2,4 à 4,8 de large, 260 à 318 triangles ; X à ×4 : arbre seul environ 2,3 × 4,8, 50 à 220 triangles ; rochers 18 à 71 |

## Trous du kit

| Manque | Proposition |
|---|---|
| Palissade en pieux (camp orc) | **Génération en code** : rangée de cylindres à 6 faces avec pointe conique, pas de 0,5, segment de 4 ; UV sur une case « bois » de l'atlas fusionné. Environ 30 triangles par pieu, 250 à 300 par segment. |
| Tentes de camp (grande tente, yourte, abri) | Mise à l'échelle de `tent` (X) pour une petite tente. **Génération en code** pour les grandes : prisme ou cône sur poteaux, une case « toile ». Modéliser à la main seulement si le rendu déçoit. |
| Quais, pontons | **Génération en code** : planches (boîtes) sur pilotis (cylindres) au pas de 2 ou 4. Aucune pièce dans les 3 packs mesurés. Le Pirate Kit de Kenney (70 éléments, quais [I]) n'a pas pu être mesuré. |
| Ponts à la grille de 4 | Option 1 : `building_bridge_A` (X) à ×4, soit 5,3 × 7,7, qui ne tombe pas sur le pas de 4 (recentrer et accepter le débord). Option 2 : **génération en code** d'un tablier en planches et garde-corps, longueur 4·n. Option préférée [I]. |
| Colonnes antiques, temple en ruine | `column` et `pillar` (D) suffisent pour un style « ruine générique ». Pour des colonnes cannelées : **génération en code** (fût à 8 faces, chapiteau en boîte, tambours tombés). Quaternius Ultimate Modular Ruins existe mais sans glTF ni atlas, donc à éviter. |
| Remparts à angle droit | Utiliser `wall`/`wall_corner` (D) comme enceinte en pierre. Les coins hexagonaux de X ne conviennent pas. |
| Toits séparés, maisons modulaires | Aucun dans les packs mesurés : les maisons sont des monoblocs X. Medieval Village MegaKit (Quaternius) en a, mais seulement en partie gratuit et non mesuré. Rester sur des monoblocs. |
| Nature « verte » en volume (forêt, buissons) | KayKit Forest Nature (même famille, atlas propre [V]) est à télécharger depuis itch.io, et n'a pas été mesuré. En attendant : arbres X à ×4 (bon marché) et sapins H recolorés en vert par décalage d'UV vers une case verte de l'atlas fusionné [I]. |

## Convention d'import proposée

1. **Échelle.** Dungeon et Halloween s'importent tels quels, à ×1. Une tuile = 1 unité, un mur = 4 tuiles de long sur 1 d'épaisseur. Un héros 2×2 passe dans un `wall_doorway` de 4 de large (largeur réelle de l'ouverture n.m., à vérifier). Hexagon s'importe à **×4**, ce qui ramène ses props à environ 0,85 du Dungeon et donne un hexagone de 8 × 9,2.
2. **Pivot.** Le recalage se fait au build et non au runtime. Pour chaque pièce, on calcule la boîte et on translate pour mettre le centre XZ de l'empreinte à l'origine et `minY = 0`. Exceptions, déclarées dans le manifeste :
   - les sols gardent leur dessus à y = 0 (décalage de −0,05) ;
   - les arbres gardent leurs racines enterrées (`sink`) ;
   - les pièces murales (bannières, `torch_mounted`, `shelf_*`) gardent un pivot « face au mur » ;
   - les escaliers sont ancrés au bord bas.

   Les coins et demi-murs à pivot excentré (`wall_corner*`, `wall_half*`, `wall_endcap`) sont recentrés, et leur ancrage d'origine est conservé dans le manifeste.
3. **Orientation.** Mur le long de X, épaisseur en Z. Rotations par pas de 90° autour de Y. Les escaliers montent vers +Z.
4. **Atlas.** Les trois PNG sont fusionnés en un atlas unique, et les UV recalés par pack (offset et échelle) avec une marge de 2 à 4 px. On obtient un seul `StandardMaterial` ou `PBRMaterial` non métallique, et on supprime les textures embarquées.
5. **Nommage.** `<pack>.<categorie>.<nom>` en minuscules, par exemple `dgn.wall.doorway`, `hlw.fence.gate`, `hex.bld.tavern`. Les variantes de couleur X (`_blue`, `_red`…) deviennent un paramètre de faction (`hex.bld.tavern@red`).
6. **Manifeste** (`assets/manifest.json`, une entrée par pièce) :
   - `id`, `src`, `sha1`, `pack`, `licence: "CC0"` ;
   - `scale`, `pivotOffset` ;
   - `footprint` en tuiles (`w`, `d`) et `height` ;
   - `tris` ;
   - `blocking` (empreinte de pathing), `snap` (4, 2 ou libre), `anchor` (sol, mur, bord), `tags` (catégorie, biome, faction) ;
   - `rotatable90`.

   Le générateur ne consulte que le manifeste.
7. **Fusion géométrique.** Pas de fusion par fichier : une pièce = un mesh source instancié en *thin instances*. Une source unique coûte un draw call [I, comportement documenté de Babylon à confirmer au chapitre 04]. Il faut donc **limiter les pièces distinctes à environ 45 par scène** pour rester sous 60 draw calls avec le sol, l'eau et les héros.

## Budget triangles

Médianes **[M]** : mur 600 (tous les `wall_*`) ou 468 (murs de base) ; bâtiment X 2 414 ; prop simple 207 ; arbre H 289 ; arbre ou rocher X seul 38.

| Habillage | Calcul | Total |
|---|---|---|
| Type demandé, nature en sapins H | 120 × 600 + 12 × 2 414 + 150 × 207 + 250 × 289 | **204 268** : échec, ×2 sur le budget |
| Type demandé, nature en arbres et rochers X seuls | 120 × 600 + 12 × 2 414 + 150 × 207 + 250 × 38 | **141 518** : échec |
| Murs seuls à 100 000 triangles | 100 000 / 600 | environ 166 murs |
| Pièces médianes tous packs à 100 000 triangles | 100 000 / 257 à 316 | 316 à 390 pièces |
| **Réduit et réaliste pour 54×30** | 50 × 468 + 12 × 2 414 + 100 × 207 + 200 × 38 + 50 × 289 | **95 118** : passe, avec peu de marge |

Remarques :

- Sur un plateau de 54×30, 120 segments de 4 font 480 tuiles de mur, soit près de 3 fois le périmètre (168). 40 à 60 segments suffisent [I].
- Les bâtiments X sont le poste le plus coûteux : 12 bâtiments représentent 29 000 triangles. On peut choisir les plus légers (`building_home_A` 1 011, `building_well` 726, `building_church` 1 601) ou les décimer.
- Il faut exclure les props « decorated » (p90 1 568, maximum 3 499 pour `table_long_decorated_C`).
- La marge restante, environ 5 000 triangles, couvre à peine le sol et les héros (personnages KayKit n.m.). Prévoir une décimation hors ligne des pièces au-delà de 1 000 triangles, ou un budget de 120 000 si le moteur le permet.

## Limites

- **Kenney (Castle, Fantasy Town, Survival, Pirate) non mesuré.** La page officielle délivre un lien signé par un appel JSON. Mon téléchargement scripté de ce lien a été **refusé par le contrôle du mode auto** et je ne l'ai pas contourné. Pour le mesurer, il faut que l'utilisateur autorise ce téléchargement ou dépose les zips dans `$TMPDIR` ; le script `gltfstat.py` s'y applique tel quel.
- **KayKit Forest Nature et Medieval Builder non mesurés.** Ils sont absents du GitHub de l'auteur (10 dépôts listés), et leur téléchargement itch.io (formulaire « download » sans compte) n'a pas été tenté.
- **Quaternius non mesuré.** Ultimate Modular Ruins n'a pas de glTF ; les MegaKits ne sont qu'en partie gratuits.
- **Personnages Adventurers et Skeletons.** Ils sont disponibles sur GitHub mais n'ont pas été mesurés (hors périmètre « décor »). Leur échelle face aux murs de 4 est à confirmer avant de fixer définitivement « héros 2×2 = ? unités ».
- **Non mesurés sur les pièces :**
  - la largeur réelle des ouvertures de porte et d'arche ;
  - l'étanchéité stricte des maillages (arêtes de bord) — l'indice retenu est la symétrie des normales et l'épaisseur ;
  - la conformité exacte des dimensions réelles X à ×4 avec le pas de 4.
- **Inféré, non testé :** la fusion d'atlas (rendu, filtrage et mipmaps en bord de case) et le coût d'un draw call par source en thin instances. Ces points sont à valider dans Babylon.
- **Versions mesurées :** les dépôts GitHub correspondent aux versions 1.0 gratuites (dates ci-dessus). Les versions itch.io « Extra » et les mises à jour éventuelles peuvent différer.
