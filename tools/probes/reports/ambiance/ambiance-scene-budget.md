# Sonde d'ambiance 1 — coût de la scène actuelle

Vue canonique de `DioramaScene` (page copiée de `tools/h5-demo/main.ts`), héros chargé, kit chargé, fenêtre 1600×900, Chromium headless (WebGL 2, rendu : `WebKit WebGL`). Mesures sur la dernière image après 15 images stables. Budget [SPEC-SYS-002] : < 60 draw calls, < 100 000 triangles.

## Total et marge

| graine | poses | maillages actifs | draw calls | marge sous 60 | triangles actifs | marge sous 100 000 | sommets du terrain | triangles du terrain | héros chargé |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---|
| s1 | 70 | 35 | 33 | 27 | 28 024 | 71 976 | 8 952 | 4 476 | oui |
| s3 | 47 | 32 | 30 | 30 | 24 514 | 75 486 | 9 128 | 4 564 | oui |
| s7 | 44 | 27 | 25 | 35 | 24 530 | 75 470 | 8 948 | 4 474 | oui |
| s10 | 59 | 34 | 32 | 28 | 35 919 | 64 081 | 8 700 | 4 350 | oui |
| s21 | 74 | 35 | 33 | 27 | 29 535 | 70 465 | 8 740 | 4 370 | oui |
| s42 | 65 | 36 | 34 | 26 | 28 899 | 71 101 | 8 944 | 4 472 | oui |

Marge minimale sur les 6 graines : **26 draw calls**, **64 081 triangles**.

## Ventilation par poste (draw calls = sous-maillages des maillages actifs ; triangles = triangles × instances)

| graine | terrain (dc / tris) | héros (dc / tris) | kit : habillage seul (dc / tris) | kit : semis seul (dc / tris) | kit : habillage + semis (dc / tris) | gabarits procéduraux (dc / tris) | autre (dc / tris) | somme dc | écart avec le compteur |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| s1 | 1 / 4 476 | 1 / 5 296 | 22 / 11 081 | 4 / 2 712 | 3 / 4 339 | 2 / 120 | 0 / 0 | 33 | 0 |
| s3 | 1 / 4 564 | 1 / 5 296 | 16 / 5 033 | 4 / 4 468 | 6 / 5 057 | 2 / 96 | 0 / 0 | 30 | 0 |
| s7 | 1 / 4 474 | 1 / 5 296 | 11 / 3 564 | 4 / 5 996 | 6 / 5 112 | 2 / 88 | 0 / 0 | 25 | 0 |
| s10 | 1 / 4 350 | 1 / 5 296 | 18 / 9 666 | 4 / 11 962 | 6 / 4 581 | 2 / 64 | 0 / 0 | 32 | 0 |
| s21 | 1 / 4 370 | 1 / 5 296 | 22 / 12 053 | 3 / 2 232 | 4 / 5 496 | 2 / 88 | 0 / 0 | 33 | 0 |
| s42 | 1 / 4 472 | 1 / 5 296 | 23 / 9 718 | 3 / 3 712 | 4 / 5 605 | 2 / 96 | 0 / 0 | 34 | 0 |

Pièces du kit par poste (graine : liste) :

- s1 — habillage seul : dgn.chest×1, dgn.pillar×3, dgn.rubble×1, dgn.wall.broken×1, dgn.wall.corner×3, dgn.wall.half×3, dgn.wall.straight×5, gen.altar×1, gen.campfire×2, gen.cart×1, gen.column.full×1, gen.gatepost.palisade×4, gen.gatepost.stone×2, gen.palisade.1×3, gen.palisade.2×9, gen.palisade.corner×2, gen.palisade.post×2, gen.rock.large×1, gen.stall×1, gen.stele×6, gen.totem×2, gen.well×1 ; semis seul : gen.bush×12, gen.column.broken×6, gen.tree.leafy×5, gen.tree.pine×37 ; les deux : dgn.barrel.small×11, dgn.box.small×10, gen.rock.medium×7 ; procéduraux : semis_objective×1, semis_ore×11 ; autre : —
- s3 — habillage seul : dgn.chest×1, dgn.pillar×1, dgn.wall.corner×1, dgn.wall.half×2, dgn.wall.straight×2, gen.altar×1, gen.banner×2, gen.campfire×2, gen.cart×1, gen.gatepost.stone×1, gen.house.2×1, gen.stall×1, gen.stele×4, gen.tower×1, gen.well×1, hlw.lantern.standing×3 ; semis seul : gen.bush×37, gen.tree.leafy×25, gen.tree.pine×19, hlw.tree.pine×6 ; les deux : dgn.barrel.small×7, dgn.box.small×13, gen.column.broken×5, gen.column.full×9, gen.rock.large×3, gen.rock.medium×5 ; procéduraux : semis_objective×1, semis_ore×8 ; autre : —
- s7 — habillage seul : dgn.chest×1, gen.altar×1, gen.banner×2, gen.campfire×2, gen.cart×1, gen.house.2×1, gen.stall×1, gen.stele×7, gen.tent×1, hlw.gravestone×2, hlw.lantern.standing×3 ; semis seul : gen.bush×21, gen.tree.leafy×31, gen.tree.pine×25, hlw.tree.pine×12 ; les deux : dgn.barrel.small×12, dgn.box.small×8, gen.column.broken×9, gen.column.full×2, gen.rock.large×3, gen.rock.medium×9 ; procéduraux : semis_objective×1, semis_ore×7 ; autre : —
- s10 — habillage seul : dgn.chest×1, dgn.pillar×6, dgn.rubble×1, dgn.wall.broken×3, dgn.wall.corner×3, dgn.wall.half×5, dgn.wall.straight×1, gen.altar×1, gen.banner×1, gen.campfire×2, gen.cart×1, gen.house.2×2, gen.house.3×1, gen.stall×1, gen.stele×8, gen.tent×1, hlw.gravestone×1, hlw.lantern.standing×3 ; semis seul : gen.bush×32, gen.tree.leafy×27, gen.tree.pine×20, hlw.tree.pine×35 ; les deux : dgn.barrel.small×9, dgn.box.small×8, gen.column.broken×8, gen.column.full×5, gen.rock.large×5, gen.rock.medium×6 ; procéduraux : semis_objective×1, semis_ore×4 ; autre : —
- s21 — habillage seul : dgn.chest×1, dgn.pillar×4, dgn.wall.broken×3, dgn.wall.corner×3, dgn.wall.half×6, dgn.wall.straight×3, gen.altar×1, gen.campfire×2, gen.cart×1, gen.column.full×1, gen.gatepost.palisade×2, gen.gatepost.stone×2, gen.palisade.1×4, gen.palisade.2×10, gen.palisade.corner×2, gen.rock.large×1, gen.stall×1, gen.stele×4, gen.tent×1, gen.tent.large×1, gen.totem×1, gen.tower×1 ; semis seul : gen.bush×15, gen.tree.leafy×15, gen.tree.pine×27 ; les deux : dgn.barrel.small×8, dgn.box.small×15, gen.column.broken×10, gen.rock.medium×10 ; procéduraux : semis_objective×1, semis_ore×7 ; autre : —
- s42 — habillage seul : dgn.chest×1, dgn.pillar×3, dgn.rubble×1, dgn.wall.broken×4, dgn.wall.corner×1, dgn.wall.half×1, dgn.wall.straight×1, gen.campfire×1, gen.cart×2, gen.column.full×1, gen.gatepost.palisade×2, gen.gatepost.stone×1, gen.house.2×2, gen.palisade.1×6, gen.palisade.2×4, gen.palisade.corner×3, gen.palisade.post×2, gen.rock.large×1, gen.stele×3, gen.tent.large×1, gen.totem×1, gen.tower×1, hlw.shrine×1 ; semis seul : gen.bush×28, gen.tree.leafy×26, gen.tree.pine×42 ; les deux : dgn.barrel.small×13, dgn.box.small×9, gen.column.broken×13, gen.rock.medium×9 ; procéduraux : semis_objective×1, semis_ore×8 ; autre : —

## Matériaux et textures

| graine | matériaux | dont portés par un maillage actif | textures (scène) | textures chargées (moteur) | mémoire brute (l×h×4) | avec mipmaps (×1,33) |
|---|---:|---:|---:|---:|---:|---:|
| s1 | 12 | 5 | 4 | 4 | 20.25 Mio | 26.93 Mio |
| s3 | 12 | 5 | 4 | 4 | 20.25 Mio | 26.93 Mio |
| s7 | 12 | 5 | 4 | 4 | 20.25 Mio | 26.93 Mio |
| s10 | 12 | 5 | 4 | 4 | 20.25 Mio | 26.93 Mio |
| s21 | 12 | 5 | 4 | 4 | 20.25 Mio | 26.93 Mio |
| s42 | 12 | 5 | 4 | 4 | 20.25 Mio | 26.93 Mio |

Mémoire calculée sur les textures chargées par le moteur (cubes × 6). La texture 168 × 1 sans url est vraisemblablement la texture d'os du squelette animé du héros ; 256 × 256 est la table BRDF créée par Babylon.

Matériaux (s1) : `ghost_valid_mat`, `ghost_invalid_mat`, `terrain_mat`, `kit_fallback`, `semis_ore_mat`, `semis_objective_mat`, `pawn_base_mat`, `hero_body_mat`, `goldMat`, `default material`, `kit_atlas`, `knight_texture`.

Textures (s1) :

| nom | classe | largeur × hauteur | mipmaps |
|---|---|---|---|
| data:EnvironmentBRDFTexture0 | Texture | 256 × 256 | non |
| http://localhost:5186/kit/atlas.png | Texture | 2048 × 2048 | oui |
|  | Texture | 168 × 1 | non |
| knight_texture (Base Color) | Texture | 1024 × 1024 | oui |

Textures internes du moteur (s1) :

| url | largeur × hauteur | mipmaps |
|---|---|---|
| data:http://localhost:5186/characters/knight.glb#image0 | 1024 × 1024 | oui |
| http://localhost:5186/kit/atlas.png | 2048 × 2048 | oui |
| (sans url) | 168 × 1 | non |
| data:EnvironmentBRDFTexture0 | 256 × 256 | non |

## Ce que la mesure ne dit pas

- Rendu logiciel (SwiftShader) en headless : aucune information sur le GPU d'une Smart TV ; aucun temps d'image n'est relevé, il ne serait pas représentatif.
- Les draw calls sont ceux d'une image, sans ombres, post-traitement ni particules (la scène n'en a pas aujourd'hui) ; l'interface (HUD, menus) de l'application n'est pas dans cette page.
- La mémoire de textures est une estimation non compressée (RGBA8) ; tampons de sommets, d'indices et d'instances non comptés ; le format réel en mémoire GPU n'est pas lisible depuis WebGL.
- Vue canonique seulement : le jeu peut zoomer ou recentrer, ce qui change les maillages actifs.

Durée : 7.7 s.
