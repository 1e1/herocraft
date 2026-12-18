# Sonde jointures — ligne de base

Graines s0…s199. `terraceMode: true` passé au générateur : carte strictement identique (hors durée) pour **200/200** graines — l'option n'est lue que par le renderer, donc le « mode terrasses » n'influe que sur R1 (et R2 via `stepLevel`).

## R — Jointures avec le relief

### R1. Écart vertical renderer `Y_objet − Y_surface_terrain` (unités monde)

Formules recopiées : terrain `elev×3.8` (terrasses : paliers lissés, 8 paliers = valeur de main.ts ; eau profonde = `niveau_eau×0,95`), props `elev×3.5` (heightScale par défaut, non transmis par diorama-scene), pion `moy4×3.5+0,12`, bâtiment `elev(origine)×3.8`. « pivot » = position du mesh (centre géométrique pour Babylon) ; « base » = pivot − demi-hauteur du gabarit (approx. pour rochers/filons). Flottant > +0,05, enterré < −0,05. « % cartes » = cartes avec ≥ 1 cas hors tolérance.

| mode | objet | n | moy | min | p5 | p95 | max | % flottants | % enterrés | % cartes | pire cas |
|---|---|---|---|---|---|---|---|---|---|---|---|
| organique | STRUCTURE_CAMP posé, O3 (pire sommet 3x3) | 50 | 0.022 | -0.147 | -0.111 | 0.103 | 0.153 | 28.0 % | 12.0 % | 40.0 % | 0.153 @ s0 camp (38,5) |
| organique | STRUCTURE_PALISADE posée, O3 | 199 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0.0 % | 0.0 % | 0.0 % | 0.000 @  |
| organique | fantôme de pose CAMP, O3 (pire sommet 3x3) | 50 | -0.182 | -0.233 | -0.217 | -0.160 | -0.160 | 0.0 % | 100.0 % | 100.0 % | -0.233 @ s0 camp (38,5) |
| organique | objectif — disque Ø1,8 (pire point) | 200 | -0.352 | -0.438 | -0.394 | -0.328 | -0.317 | 0.0 % | 100.0 % | 100.0 % | -0.438 @ s0 obj (38,5) |
| organique | objectif — plateau 3x3 (pire sommet) | 200 | -0.361 | -0.459 | -0.409 | -0.335 | -0.317 | 0.0 % | 100.0 % | 100.0 % | -0.459 @ s0 obj (38,5) |
| organique | pion héros au spawn (pire point) | 200 | -0.189 | -0.304 | -0.213 | -0.169 | -0.155 | 0.0 % | 100.0 % | 100.0 % | -0.304 @ s61 spawn (16,1) |
| organique | props — base du mesh (≈) | 23672 | -0.501 | -0.829 | -0.699 | -0.384 | -0.279 | 0.0 % | 100.0 % | 100.0 % | -0.829 @ s125 (15,23) MONSTER_TOTEM |
| organique | props — pivot | 23672 | -0.190 | -0.288 | -0.224 | -0.157 | -0.114 | 0.0 % | 100.0 % | 100.0 % | -0.288 @ s5 (24,23) ORE_VEIN_IRON |
| terrasses | STRUCTURE_CAMP posé, O3 (pire sommet 3x3) | 50 | 0.255 | 0.041 | 0.061 | 0.356 | 0.446 | 98.0 % | 0.0 % | 98.0 % | 0.446 @ s0 camp (38,5) |
| terrasses | STRUCTURE_PALISADE posée, O3 | 199 | 0.218 | 0.002 | 0.037 | 0.343 | 0.354 | 91.5 % | 0.0 % | 100.0 % | 0.354 @ s33 pal (41,12) |
| terrasses | fantôme de pose CAMP, O3 (pire sommet 3x3) | 50 | 0.092 | -0.115 | -0.101 | 0.191 | 0.254 | 78.0 % | 12.0 % | 90.0 % | 0.254 @ s37 camp (39,12) |
| terrasses | objectif — disque Ø1,8 (pire point) | 200 | -0.156 | -0.373 | -0.332 | -0.012 | 0.008 | 0.0 % | 81.5 % | 81.5 % | -0.373 @ s0 obj (38,5) |
| terrasses | objectif — plateau 3x3 (pire sommet) | 200 | -0.160 | -0.389 | -0.346 | -0.012 | 0.008 | 0.0 % | 81.5 % | 81.5 % | -0.389 @ s152 obj (37,7) |
| terrasses | pion héros au spawn (pire point) | 200 | 0.007 | -0.193 | -0.127 | 0.156 | 0.241 | 26.5 % | 24.5 % | 51.0 % | 0.241 @ s61 spawn (16,1) |
| terrasses | props — base du mesh (≈) | 23672 | -0.330 | -0.783 | -0.580 | -0.117 | 0.017 | 0.0 % | 99.3 % | 100.0 % | -0.783 @ s197 (13,23) MONSTER_TOTEM |
| terrasses | props — pivot | 23672 | -0.019 | -0.262 | -0.169 | 0.146 | 0.206 | 27.7 % | 42.1 % | 100.0 % | -0.262 @ s111 (19,10) TREE_PINE |

### R2. Relief sous empreinte, par salle (`map.rooms`)

Ancrage = empreinte entièrement dans la salle, `walkable` et sèche (`fluid = NONE`). Dénivelé interne = `max(elev) − min(elev)`. Colonne « props dégagés » : même calcul en ignorant les props solides (ce que pourrait faire un générateur d'architecture). Terrasses : `stepLevel = floor(elev×8)` du générateur, qui coïncide avec les paliers renderer à 8 pas.

| empreinte | ancrages/salle | % salles ≥1 ancrage | ≤0,05 | ≤0,08 | ≤0,15 | ≤0,08 props dégagés | dénivelé ancrages moy/p95/max | meilleur ancrage/salle moy/p95/max | terrasses : % ancrages ≥2 stepLevel | terrasses : % salles ≥1 ancrage mono-palier |
|---|---|---|---|---|---|---|---|---|---|---|
| 1x1 | 36.1 | 100.0 % | 100.0 % | 100.0 % | 100.0 % | 100.0 % | 0.000 / 0.000 / 0.000 | 0.000 / 0.000 / 0.000 | 0.0 % | 100.0 % |
| 2x2 | 15.2 | 99.1 % | 98.8 % | 98.8 % | 99.1 % | 99.5 % | 0.012 / 0.033 / 0.209 | 0.005 / 0.013 / 0.108 | 9.9 % | 98.8 % |
| 3x3 | 5.0 | 68.9 % | 66.3 % | 68.5 % | 68.8 % | 96.2 % | 0.018 / 0.042 / 0.233 | 0.017 / 0.043 / 0.233 | 13.4 % | 62.0 % |
| 2x4 | 4.3 | 51.7 % | 50.8 % | 51.4 % | 51.7 % | 95.8 % | 0.018 / 0.045 / 0.192 | 0.014 / 0.036 / 0.099 | 13.5 % | 49.3 % |
| 4x4 | 1.7 | 29.2 % | 28.8 % | 29.2 % | 29.2 % | 88.2 % | 0.021 / 0.048 / 0.107 | 0.017 / 0.039 / 0.063 | 15.2 % | 26.7 % |
| 5x5 | 0.5 | 22.7 % | 20.6 % | 22.3 % | 22.7 % | 76.4 % | 0.028 / 0.063 / 0.136 | 0.026 / 0.059 / 0.094 | 21.1 % | 18.8 % |
| 6x4 | 0.5 | 12.8 % | 12.0 % | 12.8 % | 12.8 % | 39.4 % | 0.027 / 0.061 / 0.107 | 0.023 / 0.053 / 0.077 | 21.3 % | 11.1 % |

(1200 salles au total sur 200 cartes ; seuils CAMP du BuildingSystem = 0,09, AIRSHIP = 0,08.)

### R3. Mauvais support actuel des props

| prop | n | sur falaise | dans eau/lave | slope > 0,12 | au moins un | % cartes |
|---|---|---|---|---|---|---|
| TREE_PINE | 5327 | 0.0 % | 0.0 % | 4.0 % | 4.0 % | 63.5 % |
| TREE_DECIDUOUS | 4582 | 0.0 % | 0.0 % | 3.5 % | 3.5 % | 44.0 % |
| TREE_AUTUMN | 3864 | 0.0 % | 0.0 % | 2.3 % | 2.3 % | 33.0 % |
| FLOWER_CLUSTER | 3484 | 0.0 % | 0.0 % | 1.4 % | 1.4 % | 19.5 % |
| RUIN_COLUMN | 3039 | 0.3 % | 0.5 % | 3.1 % | 3.6 % | 39.0 % |
| BOULDER | 1662 | 0.0 % | 0.0 % | 3.6 % | 3.6 % | 26.5 % |
| ORE_VEIN_IRON | 1358 | 0.0 % | 1.8 % | 3.6 % | 5.4 % | 30.5 % |
| BARREL | 1326 | 0.0 % | 0.8 % | 2.0 % | 2.8 % | 18.5 % |
| REEDS | 1143 | 4.7 % | 100.0 % | 8.2 % | 100.0 % | 87.0 % |
| CRATE | 1114 | 0.1 % | 0.4 % | 3.0 % | 3.2 % | 17.5 % |
| MONSTER_BARRICADE | 400 | 0.0 % | 4.5 % | 0.0 % | 4.5 % | 8.0 % |
| TREASURE_CHEST | 200 | 0.5 % | 2.0 % | 3.0 % | 4.5 % | 4.5 % |
| CAMP_FIRE_SITE | 200 | 0.0 % | 5.5 % | 0.0 % | 5.5 % | 5.5 % |
| ORE_VEIN_GOLD | 200 | 0.5 % | 10.5 % | 0.5 % | 10.5 % | 10.5 % |
| RUNIC_ALTAR | 200 | 0.5 % | 0.5 % | 1.5 % | 2.0 % | 2.0 % |
| MONSTER_TOTEM | 200 | 0.0 % | 4.0 % | 0.0 % | 4.0 % | 4.0 % |
| **TOTAL** | 28299 | 0.2 % | 4.5 % | 3.1 % | 7.2 % | 99.5 % |

NB : REEDS dans l'eau peu profonde est voulu par le générateur ; `isCliff` est remis à faux sur les rampes taillées (11b) alors que `slope` y reste élevé.

## O — Jointures entre objets

### O1. Chevauchements

| empreinte | props (total) | % cartes | dont solides (% cartes) | détail |
|---|---|---|---|---|
| objectif 3x3 (hors feu central) | 35 | 13.0 % | 0.0 % | FLOWER_CLUSTER×25, REEDS×10 |
| spawn héros 2x2 | 15 | 7.5 % | — | FLOWER_CLUSTER×13, REEDS×2 |

| prop POI | n | hors salle | % cartes | salle non conforme | % cartes | salle(s) attendue(s) |
|---|---|---|---|---|---|---|
| TREASURE_CHEST | 200 | 0 (0.0 %) | 0.0 % | 1 (0.5 %) | 0.5 % | ROOM_TREASURE_VAULT |
| RUNIC_ALTAR | 200 | 0 (0.0 %) | 0.0 % | 0 (0.0 %) | 0.0 % | ROOM_ANCIENT_SANCTUARY |
| MONSTER_BARRICADE | 400 | 0 (0.0 %) | 0.0 % | 0 (0.0 %) | 0.0 % | ROOM_MONSTER_LAIR |
| MONSTER_TOTEM | 200 | 0 (0.0 %) | 0.0 % | 0 (0.0 %) | 0.0 % | ROOM_MONSTER_LAIR |
| BARREL | 1326 | 868 (65.5 %) | 100.0 % | 44 (3.3 %) | 18.5 % | ROOM_TREASURE_VAULT, ROOM_MONSTER_LAIR |
| CRATE | 1114 | 848 (76.1 %) | 98.0 % | 54 (4.8 %) | 26.0 % | ROOM_TREASURE_VAULT |
| CAMP_FIRE_SITE | 200 | 0 (0.0 %) | 0.0 % | 0 (0.0 %) | 0.0 % | ROOM_WORKSHOP_CAMP |
| RUIN_COLUMN | 3039 | 1710 (56.3 %) | 100.0 % | 79 (2.6 %) | 30.5 % | ROOM_TREASURE_VAULT, ROOM_ANCIENT_SANCTUARY |

NB : BARREL, CRATE et RUIN_COLUMN sont AUSSI semés au hasard hors salles par `props.ts` (étape 2) : leurs « hors salle / non conforme » mesurent ce bruit, pas un bug.

### O2. Cohérence d'aménagement

| poi de salle | salles | tuiles/salle | props POI/salle | dispersion moy (dist. elliptique normalisée, 0=centre, 1=bord) | p95 | props thématiques attendus | manquants/écrasés |
|---|---|---|---|---|---|---|---|
| ROOM_SPAWN | 200 | 40.8 | 0.38 | 0.77 | 1.00 | 0 | 0 (—) |
| ROOM_TREASURE_VAULT | 200 | 41.4 | 5.21 | 0.25 | 0.33 | 1000 | 0 (0.0 %) |
| ROOM_WORKSHOP_CAMP | 200 | 41.5 | 1.13 | 0.10 | 0.90 | 0 | 0 (—) |
| ROOM_MONSTER_LAIR | 200 | 42.3 | 4.17 | 0.38 | 0.67 | 800 | 0 (0.0 %) |
| ROOM_CATACLYSM_EPICENTER | 200 | 40.9 | 0.10 | 0.86 | 1.00 | 400 | 0 (0.0 %) |
| ROOM_ANCIENT_SANCTUARY | 200 | 42.3 | 5.27 | 0.46 | 0.67 | 1000 | 0 (0.0 %) |

| famille (4-voisinage) | props/carte | % isolés (amas de 1) | taille moy. amas | p95 | max |
|---|---|---|---|---|---|
| tous props solides | 115.4 | 65.1 % | 1.27 | 3 | 12 |
| arbres | 68.9 | 66.5 % | 1.25 | 3 | 11 |
| solides non-arbres | 46.5 | 90.6 % | 1.05 | 1 | 5 |

| barricades | valeur |
|---|---|
| tuiles / carte | 2.00 |
| segments (4-voisinage) / carte | 2.00 |
| longueur moy. / p95 / max des segments | 1.00 / 1 / 1 |
| % segments qui ferment un passage (bouts sur infranchissable, côtés ouverts) | 0.0 % |
| % segments dans une salle / dans la tanière | 100.0 % / 100.0 % |

Placement d'origine (props.ts:46-51) : 2 tuiles isolées à `centre ± 2` en x, indépendamment du relief et des accès.

### O3. Bâtiments joueurs (50 graines, `BuildingSystem.placeBuilding`)

| mesure | valeur |
|---|---|
| cartes avec un ancrage CAMP valide | 50/50 |
| CAMP chevauchant l'empreinte 3x3 de l'objectif | 48/50 |
| CAMP posé SUR le feu de camp objectif (CAMP_FIRE_SITE) | 48/50 |
| CAMP posé sur des props non solides (fleurs, roseaux…) — tuiles | 5 sur 3 cartes |
| lignes de 4 palissades complètes | 49/50 |
| palissades posées (total) | 199 |
| côtés retenus E/O/S/N | 48 / 2 / 0 / 0 |
| spawn→objectif atteignable avant / après pose | 50 / 50 |
| cartes avec incohérence clearance/walkable/buildable | 0/50 |

Aucune incohérence : clearance mutée = recalcul depuis `walkable` courant = recalcul complet (drapeaux de tuile + occupation des bâtiments).

_Durée : génération 3.0 s, total 4.2 s._
