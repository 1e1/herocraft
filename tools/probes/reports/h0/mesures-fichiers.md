# H0 — Mesures de fichiers glTF/GLB (KayKit Dungeon, Halloween, Adventurers)

Généré par `tools/spikes/h0/measure/gltf_measure.py` (Python stdlib). Tous les chiffres viennent du script ; les données brutes sont dans `mesures-fichiers.json`.

## Méthode

- Lecture GLB/glTF en pur Python (JSON + buffers ; buffers externes limités à un nom de fichier du même dossier). Aucune donnée du fichier n'est exécutée.
- Transformations : matrices des nœuds de la scène composées depuis les racines (TRS ou `matrix`). Y vertical, unités glTF, 1 tuile = 1 unité.
- Ouvertures : triangles transformés en monde, coupés par des plans y = h. Pour chaque triangle qui coupe le plan, le segment d'intersection est projeté sur X (tous les Z). L'intervalle libre est l'espace non couvert contenant x = 0, borné par la boîte de la pièce. Largeur libre = minimum sur un balayage y = 0,05 → 1,50 pas 0,01. Hauteur libre = plus haute coupe (balayage depuis 0,05, pas 0,01, s'arrête au premier échec) où l'intervalle libre ≥ 1 ; précision 0,01 (balayage complet, plus strict qu'une dichotomie). Si x = 0 est couvert, la largeur est 0 et les nœuds responsables sont nommés.
- Personnages : pose de repos = pose stockée dans les nœuds, sans animation. Les sommets skinnés sont calculés par `Σ wᵢ · monde(jointᵢ) · inverseBindMatrixᵢ · POSITION` (la transform du nœud porteur du mesh skinné est ignorée, conformément à glTF). Boîte « personnage » = corps skinné + costume (nœuds non skinnés préfixés par le nom du personnage : casque, chapeau, cape) ; les armes/accessoires (toutes les variantes sont présentes dans le fichier) sont exclus. Tronc = largeur X des sommets entre 30 % et 60 % de la hauteur, maillages `*Arm*` exclus.
- Pièces linéaires : boîte englobante monde (Xmin..Xmax etc.). « Hauteur » = Ymax − Ymin.

## 1. Ouvertures

Héros = 2 tuiles de large. ×0,5 = mise à l'échelle uniforme (largeur et hauteur ×0,5). Marge = largeur libre × échelle − 2. « Réel » = toute la géométrie du fichier telle quelle. « Cadre » = même mesure en retirant (a) les nœuds battants séparés (nom contenant door / gate_left / gate_right) et (b) les triangles entièrement dans |z| ≤ 0,15 (barreaux, planches, remplissage mince au plan médian) : c'est l'ouverture qu'on obtiendrait en masquant battant/grille.

| Pièce | Pack | Boîte X×Y×Z | Largeur libre réel | Hauteur libre réel | Largeur cadre [intervalle X] | Hauteur cadre | Passe ×1 ? (marge) réel / cadre | Passe ×0,5 ? (marge) réel / cadre | Hauteur cadre ×0,5 | Remarque |
|---|---|---|---|---|---|---|---|---|---|---|
| wall_arched | dungeon | 4,00×4,00×1,00 | 0,00 | 0,00 | 0,00  | 0,00 | non (-2,00) / non (-2,00) | non (-2,00) / non (-2,00) | 0,00 | réel bouché au centre (y ≤ 1,5) par : wall_arched ; 312 triangles minces retirés pour « cadre » ; cadre encore bouché par : wall_arched à y = 0,05 ; cadre : allège pleine, ouverture seulement de y = 0,51 à 2,74, largeur min 1,78 |
| wall_doorway | dungeon | 4,00×4,00×1,00 | 0,00 | 0,00 | 2,00 [-1,00 ; 1,00] | 2,71 | non (-2,00) / oui (0,00) | non (-2,00) / non (-1,00) | 1,35 | réel bouché au centre (y ≤ 1,5) par : wall_doorway_door ; battants séparés : wall_doorway_door |
| wall_doorway_Tsplit | dungeon | 8,00×4,00×2,50 | 2,00 | 2,71 | 2,00 [-1,00 ; 1,00] | 2,71 | oui (0,00) / oui (0,00) | non (-1,00) / non (-1,00) | 1,35 | — |
| wall_doorway_scaffold | dungeon | 4,00×4,00×1,00 | 0,00 | 0,00 | 2,00 [-1,00 ; 1,00] | 2,71 | non (-2,00) / oui (0,00) | non (-2,00) / non (-1,00) | 1,35 | réel bouché au centre (y ≤ 1,5) par : wall_doorway_scaffold_door ; battants séparés : wall_doorway_scaffold_door |
| wall_doorway_sides | dungeon | 5,00×4,00×4,00 | 2,00 | 2,71 | 2,00 [-1,00 ; 1,00] | 2,71 | oui (0,00) / oui (0,00) | non (-1,00) / non (-1,00) | 1,35 | — |
| wall_gated | dungeon | 4,00×4,00×1,00 | 0,00 | 0,00 | 0,00  | 0,00 | non (-2,00) / non (-2,00) | non (-2,00) / non (-2,00) | 0,00 | réel bouché au centre (y ≤ 1,5) par : wall_gated ; 163 triangles minces retirés pour « cadre » ; cadre encore bouché par : wall_gated à y = 0,05 ; cadre : allège pleine, ouverture seulement de y = 0,84 à 2,93, largeur min 1,98 |
| wall_open_scaffold | dungeon | 4,00×4,00×1,00 | 3,50 | 3,20 | 3,50 [-1,75 ; 1,75] | 3,20 | oui (1,50) / oui (1,50) | non (-0,25) / non (-0,25) | 1,60 | 32 triangles minces retirés pour « cadre » |
| arch | halloween | 4,22×4,41×0,77 | 3,00 | 3,65 | 3,00 [-1,50 ; 1,50] | 3,65 | oui (1,00) / oui (1,00) | non (-0,50) / non (-0,50) | 1,82 | 1 triangles minces retirés pour « cadre » |
| arch_gate | halloween | 4,22×4,41×0,77 | 0,00 | 0,00 | 3,00 [-1,50 ; 1,50] | 3,65 | non (-2,00) / oui (1,00) | non (-2,00) / non (-0,50) | 1,82 | réel bouché au centre (y ≤ 1,5) par : arch_gate_left, arch_gate_right ; battants séparés : arch_gate_left, arch_gate_right ; 1 triangles minces retirés pour « cadre » |
| fence_gate | halloween | 4,00×3,00×0,50 | 0,00 | 0,00 | 3,00 [-1,50 ; 1,50] | 2,99 | non (-2,00) / oui (1,00) | non (-2,00) / non (-0,50) | 1,50 | réel bouché au centre (y ≤ 1,5) par : fence_gate_left, fence_gate_right ; battants séparés : fence_gate_left, fence_gate_right ; cadre libre jusqu'au sommet (pas de linteau) |

### Détail des coupes — réel (largeur libre autour de x = 0 ; 0 = centre couvert)

| Pièce | y=0,05 | y=0,25 | y=0,50 | y=1,00 | y=1,50 | y=2,00 | y=2,50 | y=3,00 | y=3,50 | y=3,95 | y=4,36 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| wall_arched | 0,00 | 0,00 | 0,00 | 0,00 | 0,00 | 0,00 | 0,00 | 0,00 | 0,00 | 0,00 | — |
| wall_doorway | 0,00 | 0,00 | 0,00 | 0,00 | 0,00 | 0,00 | 0,00 | 0,00 | 0,00 | 0,00 | — |
| wall_doorway_Tsplit | 2,00 | 2,00 | 2,00 | 2,00 | 2,00 | 2,00 | 1,69 | 0,00 | 0,00 | 0,00 | — |
| wall_doorway_scaffold | 0,00 | 0,00 | 0,00 | 0,00 | 0,00 | 0,00 | 0,00 | 0,00 | 0,00 | 0,00 | — |
| wall_doorway_sides | 2,00 | 2,00 | 2,00 | 2,00 | 2,00 | 2,00 | 1,69 | 0,00 | 0,00 | 0,00 | — |
| wall_gated | 0,00 | 0,00 | 0,00 | 0,39 | 0,39 | 0,39 | 0,38 | 0,00 | 0,00 | 0,00 | — |
| wall_open_scaffold | 3,50 | 3,50 | 3,50 | 3,50 | 3,50 | 3,50 | 3,11 | 2,11 | 0,00 | 0,00 | — |
| arch | 3,00 | 3,10 | 3,00 | 3,10 | 3,10 | 3,00 | 3,00 | 2,62 | 1,73 | — | 0,00 |
| arch_gate | 0,21 | 0,21 | 0,21 | 0,21 | 0,21 | 0,21 | 0,21 | 0,30 | 1,73 | — | 0,00 |
| fence_gate | 0,21 | 0,21 | 0,21 | 0,21 | 0,21 | 0,21 | 0,21 | — | — | — | — |

### Détail des coupes — cadre (largeur libre autour de x = 0 ; 0 = centre couvert)

| Pièce | y=0,05 | y=0,25 | y=0,50 | y=1,00 | y=1,50 | y=2,00 | y=2,50 | y=3,00 | y=3,50 | y=3,95 | y=4,36 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| wall_arched | 0,00 | 0,00 | 0,00 | 3,00 | 3,00 | 3,00 | 2,69 | 0,00 | 0,00 | 0,00 | — |
| wall_doorway | 2,00 | 2,00 | 2,00 | 2,00 | 2,00 | 2,00 | 1,69 | 0,00 | 0,00 | 0,00 | — |
| wall_doorway_Tsplit | 2,00 | 2,00 | 2,00 | 2,00 | 2,00 | 2,00 | 1,69 | 0,00 | 0,00 | 0,00 | — |
| wall_doorway_scaffold | 2,00 | 2,00 | 2,00 | 2,00 | 2,00 | 2,00 | 1,69 | 0,00 | 0,00 | 0,00 | — |
| wall_doorway_sides | 2,00 | 2,00 | 2,00 | 2,00 | 2,00 | 2,00 | 1,69 | 0,00 | 0,00 | 0,00 | — |
| wall_gated | 0,00 | 0,00 | 0,00 | 3,15 | 3,15 | 3,15 | 3,15 | 0,00 | 0,00 | 0,00 | — |
| wall_open_scaffold | 3,50 | 3,50 | 3,50 | 3,50 | 3,50 | 3,50 | 3,50 | 3,50 | 0,00 | 0,00 | — |
| arch | 3,00 | 3,10 | 3,00 | 3,10 | 3,10 | 3,00 | 3,00 | 2,62 | 1,73 | — | 0,00 |
| arch_gate | 3,00 | 3,10 | 3,00 | 3,10 | 3,10 | 3,00 | 3,00 | 2,62 | 1,73 | — | 0,00 |
| fence_gate | 3,00 | 3,10 | 3,00 | 3,10 | 3,10 | 3,00 | 4,00 | — | — | — | — |

## 2. Personnages (KayKit Adventurers)

Base d'échelle demandée : `max(profondeur Z, largeur tronc)` → 2 tuiles. La largeur X totale est gonflée par les bras en T-pose (maillages *Arm* : voir boîte ci-dessous, ils tombent dans la bande 30–60 %), donc on ne l'utilise pas. Profondeur Z = boîte corps + costume (cape, casque, chapeau). Les personnages sont « chibi » : la tête/le chapeau commencent sous 60 % de la hauteur, donc la bande « tronc » inclut le bas de la tête et, pour le Mage, le bord du chapeau. On donne aussi l'emprise hors bras sur toute la hauteur (base alternative).

| Perso | Hauteur | Largeur X (T-pose) | Profondeur Z | Tronc X (bande 30–60 %, sans bras, avec costume) | Tronc X (corps seul) | Emprise X hors bras | Triangles (perso / fichier) | Base | Facteur → 2×2 | Hauteur résultante | vs mur 4 | vs mur 2 (×0,5) | vs 1,2 | Facteur alt. (emprise hors bras → 2) | Facteur → H 2,5 | Tronc X à H 2,5 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Barbarian | 2,40 | 1,94 | 1,26 | 0,98 | 0,98 | 1,11 | 4777 / 6543 | 1,26 | 1,582 | 3,79 | 95 % | 190 % | 316 % | 1,582 (H 3,79) | 1,043 | 1,02 |
| Knight | 2,47 | 1,94 | 1,25 | 1,05 | 1,05 | 1,14 | 4712 / 6952 | 1,25 | 1,595 | 3,94 | 98 % | 197 % | 328 % | 1,595 (H 3,94) | 1,014 | 1,06 |
| Mage | 2,72 | 2,09 | 2,04 | 2,09 | 1,09 | 2,09 | 4509 / 5683 | 2,09 | 0,956 | 2,60 | 65 % | 130 % | 216 % | 0,956 (H 2,60) | 0,921 | 1,93 |
| Rogue | 2,19 | 1,94 | 1,02 | 0,94 | 0,89 | 1,10 | 4347 / 6377 | 1,02 | 1,969 | 4,31 | 108 % | 215 % | 359 % | 1,814 (H 3,97) | 1,143 | 1,08 |
| Rogue_Hooded | 2,25 | 1,94 | 1,16 | 1,03 | 1,03 | 1,10 | 4005 / 6035 | 1,16 | 1,729 | 3,89 | 97 % | 195 % | 324 % | 1,729 (H 3,89) | 1,110 | 1,15 |

### Vérification du skinning et boîtes par méthode

| Perso | POSITION brutes (maillages skinnés) X / Y / Z | Boîte skinnée (pose de repos) X / Y / Z | Boîte des bras | Échelles inverseBindMatrices min–max | Échelles monde des joints min–max | Échelle nœud porteur | Costume inclus | Armes/props exclus |
|---|---|---|---|---|---|---|---|---|
| Barbarian | -0,97..0,97 / -0,00..2,19 / -0,46..0,53 | -0,97..0,97 / -0,00..2,19 / -0,46..0,53 | -0,97..0,97 / 0,97..1,31 / -0,15..0,15 | 1,000–1,000 | 1,000–1,000 | 1,00×1,00×1,00 | Barbarian_Hat, Barbarian_Cape | 1H_Axe_Offhand, Barbarian_Round_Shield, 1H_Axe, 2H_Axe, Mug |
| Knight | -0,97..0,97 / -0,00..2,31 / -0,49..0,53 | -0,97..0,97 / -0,00..2,31 / -0,49..0,53 | -0,97..0,97 / 0,98..1,27 / -0,17..0,14 | 1,000–1,000 | 1,000–1,000 | 1,00×1,00×1,00 | Knight_Helmet, Knight_Cape | 1H_Sword_Offhand, Badge_Shield, Rectangle_Shield, Round_Shield, Spike_Shield, 1H_Sword, 2H_Sword |
| Mage | -0,97..0,97 / -0,00..2,20 / -0,75..0,52 | -0,97..0,97 / -0,00..2,20 / -0,75..0,52 | -0,97..0,97 / 0,96..1,25 / -0,14..0,14 | 1,000–1,000 | 1,000–1,000 | 1,00×1,00×1,00 | Mage_Hat, Mage_Cape | Spellbook, Spellbook_open, 1H_Wand, 2H_Staff |
| Rogue | -0,97..0,97 / -0,00..2,19 / -0,50..0,52 | -0,97..0,97 / -0,00..2,19 / -0,50..0,52 | -0,97..0,97 / 0,96..1,25 / -0,14..0,14 | 1,000–1,000 | 1,000–1,000 | 1,00×1,00×1,00 | Rogue_Cape | Knife_Offhand, 1H_Crossbow, 2H_Crossbow, Knife, Throwable |
| Rogue_Hooded | -0,97..0,97 / -0,00..2,25 / -0,57..0,59 | -0,97..0,97 / -0,00..2,25 / -0,57..0,59 | -0,97..0,97 / 0,96..1,25 / -0,14..0,14 | 1,000–1,000 | 1,000–1,000 | 1,00×1,00×1,00 | Rogue_Cape | Knife_Offhand, 1H_Crossbow, 2H_Crossbow, Knife, Throwable |

## 3. Pièces linéaires (triées par hauteur)

| Pièce | Pack | X × Y × Z | Ymin | Triangles | Hauteur ×1 | Hauteur ×0,5 | ≤ 1,2 à ×1 ? | ≤ 1,2 à ×0,5 ? |
|---|---|---|---|---|---|---|---|---|
| barrier | dungeon | 4,00 × 1,10 × 0,50 | 0,00 | 90 | 1,10 | 0,55 | oui | oui |
| barrier_half | dungeon | 2,00 × 1,10 × 0,50 | 0,00 | 42 | 1,10 | 0,55 | oui | oui |
| barrier_colum_half | dungeon | 2,35 × 1,40 × 0,70 | 0,00 | 86 | 1,40 | 0,70 | non | oui |
| barrier_column | dungeon | 4,00 × 1,40 × 0,70 | 0,00 | 110 | 1,40 | 0,70 | non | oui |
| barrier_corner | dungeon | 2,40 × 1,40 × 2,40 | 0,00 | 128 | 1,40 | 0,70 | non | oui |
| column | dungeon | 0,70 × 1,40 × 0,70 | 0,00 | 44 | 1,40 | 0,70 | non | oui |
| fence_pillar_broken | halloween | 0,50 × 1,50 × 0,50 | 0,00 | 102 | 1,50 | 0,75 | non | oui |
| fence_seperate | halloween | 4,00 × 2,00 × 0,17 | 0,00 | 312 | 2,00 | 1,00 | non | oui |
| fence_seperate_broken | halloween | 4,00 × 2,00 × 0,17 | 0,00 | 354 | 2,00 | 1,00 | non | oui |
| fence | halloween | 4,00 × 2,20 × 0,50 | 0,00 | 380 | 2,20 | 1,10 | non | oui |
| fence_broken | halloween | 4,00 × 2,20 × 0,50 | 0,00 | 446 | 2,20 | 1,10 | non | oui |
| fence_pillar | halloween | 0,50 × 2,20 × 0,50 | 0,00 | 94 | 2,20 | 1,10 | non | oui |
| fence_gate | halloween | 4,00 × 3,00 × 0,50 | 0,00 | 620 | 3,00 | 1,50 | non | non |
| post | halloween | 0,42 × 3,30 × 1,57 | 0,00 | 96 | 3,30 | 1,65 | non | non |
| post_lantern | halloween | 0,64 × 3,30 × 1,57 | 0,00 | 568 | 3,30 | 1,65 | non | non |
| post_skull | halloween | 0,81 × 3,30 × 1,57 | 0,00 | 776 | 3,30 | 1,65 | non | non |
| rubble_large | dungeon | 8,13 × 3,50 × 3,18 | 0,00 | 788 | 3,50 | 1,75 | non | non |
| rubble_half | dungeon | 4,00 × 3,50 × 3,00 | -0,00 | 390 | 3,50 | 1,75 | non | non |
| pillar | dungeon | 1,50 × 4,00 × 1,50 | 0,00 | 136 | 4,00 | 2,00 | non | non |
| pillar_decorated | dungeon | 2,23 × 4,00 × 1,71 | 0,00 | 761 | 4,00 | 2,00 | non | non |
| stairs_walled | dungeon | 5,00 × 4,00 × 4,00 | 0,00 | 790 | 4,00 | 2,00 | non | non |
| wall | dungeon | 4,00 × 4,00 × 1,00 | 0,00 | 494 | 4,00 | 2,00 | non | non |
| wall_Tsplit | dungeon | 4,00 × 4,00 × 2,50 | 0,00 | 596 | 4,00 | 2,00 | non | non |
| wall_Tsplit_sloped | dungeon | 4,00 × 4,00 × 2,50 | 0,00 | 555 | 4,00 | 2,00 | non | non |
| wall_arched | dungeon | 4,00 × 4,00 × 1,00 | 0,00 | 724 | 4,00 | 2,00 | non | non |
| wall_archedwindow_gated | dungeon | 4,00 × 4,00 × 1,00 | 0,00 | 732 | 4,00 | 2,00 | non | non |
| wall_archedwindow_gated_scaffold | dungeon | 4,00 × 4,00 × 1,00 | 0,00 | 674 | 4,00 | 2,00 | non | non |
| wall_archedwindow_open | dungeon | 4,00 × 4,00 × 1,00 | 0,00 | 635 | 4,00 | 2,00 | non | non |
| wall_broken | dungeon | 4,00 × 4,00 × 1,00 | 0,00 | 784 | 4,00 | 2,00 | non | non |
| wall_corner | dungeon | 2,50 × 4,00 × 2,50 | 0,00 | 443 | 4,00 | 2,00 | non | non |
| wall_corner_gated | dungeon | 2,50 × 4,00 × 2,50 | 0,00 | 557 | 4,00 | 2,00 | non | non |
| wall_corner_scaffold | dungeon | 2,50 × 4,00 × 2,50 | 0,00 | 515 | 4,00 | 2,00 | non | non |
| wall_corner_small | dungeon | 1,50 × 4,00 × 1,50 | 0,00 | 223 | 4,00 | 2,00 | non | non |
| wall_cracked | dungeon | 4,00 × 4,00 × 1,26 | 0,00 | 2010 | 4,00 | 2,00 | non | non |
| wall_crossing | dungeon | 4,00 × 4,00 × 4,00 | 0,00 | 698 | 4,00 | 2,00 | non | non |
| wall_doorway | dungeon | 4,00 × 4,00 × 1,00 | 0,00 | 1068 | 4,00 | 2,00 | non | non |
| wall_doorway_Tsplit | dungeon | 8,00 × 4,00 × 2,50 | 0,00 | 1096 | 4,00 | 2,00 | non | non |
| wall_doorway_scaffold | dungeon | 4,00 × 4,00 × 1,00 | 0,00 | 1150 | 4,00 | 2,00 | non | non |
| wall_doorway_sides | dungeon | 5,00 × 4,00 × 4,00 | 0,00 | 1160 | 4,00 | 2,00 | non | non |
| wall_endcap | dungeon | 1,07 × 4,00 × 1,00 | 0,00 | 222 | 4,00 | 2,00 | non | non |
| wall_gated | dungeon | 4,00 × 4,00 × 1,00 | 0,00 | 449 | 4,00 | 2,00 | non | non |
| wall_half | dungeon | 2,00 × 4,00 × 1,00 | 0,00 | 272 | 4,00 | 2,00 | non | non |
| wall_half_endcap | dungeon | 2,00 × 4,00 × 1,00 | 0,00 | 268 | 4,00 | 2,00 | non | non |
| wall_half_endcap_sloped | dungeon | 2,00 × 4,00 × 1,00 | 0,00 | 230 | 4,00 | 2,00 | non | non |
| wall_open_scaffold | dungeon | 4,00 × 4,00 × 1,00 | 0,00 | 196 | 4,00 | 2,00 | non | non |
| wall_pillar | dungeon | 4,00 × 4,00 × 1,50 | 0,00 | 540 | 4,00 | 2,00 | non | non |
| wall_scaffold | dungeon | 4,00 × 4,00 × 1,00 | 0,00 | 584 | 4,00 | 2,00 | non | non |
| wall_shelves | dungeon | 4,00 × 4,00 × 1,37 | 0,00 | 1582 | 4,00 | 2,00 | non | non |
| wall_sloped | dungeon | 4,00 × 4,00 × 1,00 | 0,00 | 257 | 4,00 | 2,00 | non | non |
| wall_window_closed | dungeon | 4,00 × 4,00 × 1,00 | 0,00 | 664 | 4,00 | 2,00 | non | non |
| wall_window_closed_scaffold | dungeon | 4,00 × 4,00 × 1,00 | 0,00 | 736 | 4,00 | 2,00 | non | non |
| wall_window_open | dungeon | 4,00 × 4,00 × 1,00 | 0,00 | 604 | 4,00 | 2,00 | non | non |
| wall_window_open_scaffold | dungeon | 4,00 × 4,00 × 1,00 | 0,00 | 676 | 4,00 | 2,00 | non | non |
| pillar | halloween | 1,00 × 4,40 × 1,00 | 0,00 | 94 | 4,40 | 2,20 | non | non |
| arch | halloween | 4,22 × 4,41 × 0,77 | 0,00 | 436 | 4,41 | 2,21 | non | non |
| arch_gate | halloween | 4,22 × 4,41 × 0,77 | 0,00 | 868 | 4,41 | 2,21 | non | non |
| stairs_wall_left | dungeon | 4,00 × 5,10 × 5,00 | 0,00 | 574 | 5,10 | 2,55 | non | non |
| stairs_wall_right | dungeon | 4,00 × 5,10 × 5,00 | 0,00 | 574 | 5,10 | 2,55 | non | non |

**Sous 1,2 à ×1 (2 / 58)** : barrier (dungeon), barrier_half (dungeon)

**Sous 1,2 à ×0,5 (12 / 58)** : barrier (dungeon), barrier_half (dungeon), barrier_colum_half (dungeon), barrier_column (dungeon), barrier_corner (dungeon), column (dungeon), fence_pillar_broken (halloween), fence_seperate (halloween), fence_seperate_broken (halloween), fence (halloween), fence_broken (halloween), fence_pillar (halloween)

## Cas douteux et limites

- `wall_doorway_sides` : largeur libre réelle 2,00 exactement → un héros de 2 passe avec une marge de 0,00 (contact des deux montants) ; hauteur libre 2,71.
- `wall_doorway_Tsplit` : largeur libre réelle 2,00 exactement → un héros de 2 passe avec une marge de 0,00 (contact des deux montants) ; hauteur libre 2,71.
- Hauteur des héros mis à l'échelle 2×2 (Barbarian 3,79, Knight 3,94, Mage 2,60, Rogue 4,31, Rogue_Hooded 3,89) à comparer aux hauteurs libres des portes Dungeon (2,71 pour les portes 2 de large) : les héros dépassent le linteau à ×1 ; la largeur n'est pas le seul critère.
- `wall_arched` : n'est pas une porte. Réel : centre couvert à toutes les hauteurs (remplissage/planches au plan médian). Sans les éléments minces (|z| ≤ 0,15) il reste une allège pleine jusqu'à y ≈ 0,51, puis une baie de largeur min 1,78 jusqu'à y = 2,74 : c'est une fenêtre/niche (grille ou remplissage).
- `wall_gated` : n'est pas une porte. Réel : centre couvert à toutes les hauteurs (barreaux espacés : intervalle libre max 0,39 entre deux barreaux). Sans les éléments minces (|z| ≤ 0,15) il reste une allège pleine jusqu'à y ≈ 0,84, puis une baie de largeur min 1,98 jusqu'à y = 2,93 : c'est une fenêtre/niche (grille ou remplissage).
- `wall_doorway`, `wall_doorway_scaffold`, `arch_gate`, `fence_gate` : bouchés par des battants fermés, qui sont des nœuds séparés (nommés dans le tableau) → masquables par nom au chargement ; la colonne « cadre » donne l'ouverture sans battant.
- Mage : profondeur 2,04 et tronc 2,09 viennent du bord du chapeau (`Mage_Hat`, bande 30–60 % = y 0,81..1,63), pas du corps (tronc corps seul 1,09). Le facteur 0,956 est donc piloté par le chapeau ; avec le corps seul il serait plus grand.
- Skinning : POSITION brutes et boîte skinnée sont identiques pour les 5 personnages, inverseBindMatrices et joints à l'échelle 1, nœud porteur à l'échelle 1 : aucune armature ×0,01 / ×100 ; les deux boîtes sont plausibles (pieds à y = 0). La boîte « nœuds transformés » du JSON (`box_node_transformed`) inclut toutes les armes/boucliers attachés aux mains et n'est pas représentative.
- Pose de repos = T-pose stockée ; une animation (idle) changera la largeur X. Les armes (toutes variantes présentes dans le fichier) sont exclues.
- Coupe « en pratique tous les Z » : un objet décoratif hors du plan du mur (ex. torche) compterait comme obstacle ; aucun cas observé sur ces pièces.
- Hauteur des pièces linéaires = étendue Y de la boîte, hors considération de forme (une barrière ajourée compte pour sa hauteur max).

## Rejouer

```sh
sh tools/spikes/h0/measure/run.sh
```

Ce script lance, depuis `/tmp` (hors du cache d'assets) :

```sh
python3 -I tools/spikes/h0/measure/gltf_measure.py all --json tools/probes/reports/h0/mesures-fichiers.json --md tools/probes/reports/h0/mesures-fichiers.md \
  tools/spikes/h0/.cache/dungeon/addons/kaykit_dungeon_remastered/Assets/gltf/*.glb \
  tools/spikes/h0/.cache/halloween/addons/kaykit_halloween_bits/Assets/gltf/*.gltf \
  tools/spikes/h0/.cache/adventurers/addons/kaykit_character_pack_adventures/Characters/gltf/*.glb
```

(chemins absolus dans `run.sh`). Inspection d'un fichier : `python3 -I gltf_measure.py dump <fichier>`.
