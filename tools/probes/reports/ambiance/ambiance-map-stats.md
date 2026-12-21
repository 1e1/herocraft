# Sonde d'ambiance 2 — de quoi sont faites les cartes

Cartes de 54 × 30 = 1620 tuiles. Parts en % des tuiles de la carte ; arêtes = paires de tuiles 4-voisines (1 arête = 1 tuile de longueur). « Cartes à 0 » : part des cartes où la grandeur est nulle.

Définitions : eau = `fluid === WATER` ou `isWater` ; peu profonde = `isShallowWater` ; chute potentielle = arête entre deux tuiles d'eau de paliers différents, ou entre une tuile d'eau et une tuile de terre PLUS BASSE d'au moins un palier (l'eau plus basse que la berge n'est pas une chute) ; faces de palier : nombre d'arêtes à `stepLevel` différents, et somme des écarts (hauteur cumulée en paliers).

## Graines s0…s199, options par défaut

### Toutes grandeurs (200 cartes)

| grandeur | moyenne | médiane | p95 | max | cartes à 0 |
|---|---:|---:|---:|---:|---:|
| biome PLAINS | 19,4 % | 18,7 % | 34,5 % | 41,1 % | 0 % |
| biome FOREST | 20,1 % | 19,2 % | 30,9 % | 38,5 % | 0 % |
| biome HIGHLANDS | 60,5 % | 61,0 % | 78,4 % | 84,3 % | 0 % |
| biome SWAMP | 0,0 % | 0,0 % | 0,0 % | 0,2 % | 96 % |
| litho LITHO_GRANITE | 63,1 % | 66,1 % | 73,5 % | 77,0 % | 0 % |
| litho LITHO_SANDSTONE | 13,7 % | 13,8 % | 21,0 % | 25,1 % | 0 % |
| litho LITHO_ALLUVIUM | 12,0 % | 12,1 % | 16,4 % | 18,6 % | 0 % |
| litho LITHO_VOLCANIC | 8,6 % | 0,4 % | 34,4 % | 38,5 % | 46 % |
| litho LITHO_METEORIC | 2,6 % | 0,0 % | 9,0 % | 9,0 % | 62 % |
| fluide sec | 97,4 % | 97,7 % | 99,6 % | 99,8 % | 0 % |
| fluide eau peu profonde | 2,3 % | 2,0 % | 4,3 % | 4,3 % | 0 % |
| fluide eau profonde | 0,0 % | 0,0 % | 0,0 % | 0,0 % | 100 % |
| fluide lave | 0,3 % | 0,1 % | 1,2 % | 1,9 % | 49 % |
| tuiles de rivière | 2,3 % | 2,0 % | 4,3 % | 4,3 % | 0 % |
| pente [0 ; 0.02[ | 47,1 % | 47,2 % | 55,3 % | 59,0 % | 0 % |
| pente [0.02 ; 0.05[ | 24,1 % | 24,2 % | 29,1 % | 32,8 % | 0 % |
| pente [0.05 ; 0.1[ | 22,7 % | 22,5 % | 27,3 % | 29,2 % | 0 % |
| pente [0.1 ; 0.18[ | 4,7 % | 4,7 % | 7,1 % | 8,5 % | 0 % |
| pente [0.18 ; 0.3[ | 1,3 % | 1,2 % | 2,7 % | 3,7 % | 2 % |
| pente ≥ 0.3 | 0,1 % | 0,0 % | 0,5 % | 0,9 % | 68 % |
| tuiles isCliff | 1,4 % | 1,4 % | 3,1 % | 3,7 % | 2 % |
| arêtes de palier (nombre) | 452 | 449 | 531 | 572 | 0 % |
| faces de palier (somme des paliers franchis) | 467,1 | 467 | 552 | 610 | 0 % |
| rivage eau/terre (arêtes) | 51,0 | 49 | 108 | 136 | 0 % |
| bord de lave (arêtes) | 10,2 | 4 | 42 | 64 | 49 % |
| chutes eau→eau (arêtes, ≥ 1 palier) | 2,8 | 2 | 8 | 15 | 0 % |
| chutes eau→terre plus basse (arêtes, ≥ 1 palier) | 1,9 | 2 | 4 | 6 | 12 % |
| chutes potentielles (total) | 470,0 % | 400,0 % | 900,0 % | 1700,0 % | 0 % |
| biomes distincts | 3,0 | 3 | 3 | 4 | 0 % |
| frontières de biomes (arêtes) | 326,0 | 328 | 396 | 490 | 0 % |
| part couverte par le squelette (PATH) | 17,3 % | 17,4 % | 20,9 % | 24,5 % | 0 % |

Contrôle sur les 200 cartes : 7398 tuiles d'eau, dont 0 hors rivière et 0 non « peu profondes » ; 30 tuiles de rivière sans eau.

### Cataclysmes tirés (s0…s199)

| cataclysme | cartes | part | rayon moyen |
|---|---:|---:|---:|
| CRATER | 76 | 38,0 % | 7,9 |
| NONE | 16 | 8,0 % | 8,3 |
| RIFT | 47 | 23,5 % | 14 |
| VOLCANO | 61 | 30,5 % | 8,0 |

### Squelette de navigation par salle

| grandeur | moyenne | médiane | p95 | max | cartes à 0 |
|---|---:|---:|---:|---:|---:|
| part des tuiles de la salle sous PATH (1200 salles) | 26,7 % | 20,0 % | 64,4 % | 82,8 % | 0 % |

### Par type de salle (POI) : thème et niveau d'habillage

| type de salle | salles | tuiles (moy.) | thèmes | full | reduced | bare |
|---|---:|---:|---|---:|---:|---:|
| ROOM_ANCIENT_SANCTUARY | 200 | 41,5 | sanctuary 100 % | 69 % | 30 % | 2 % |
| ROOM_CATACLYSM_EPICENTER | 200 | 41,3 | wild 100 % | 98 % | 0 % | 2 % |
| ROOM_MONSTER_LAIR | 200 | 40,0 | camp 100 % | 69 % | 32 % | 0 % |
| ROOM_SPAWN | 200 | 41,2 | outpost 100 % | 95 % | 5 % | 1 % |
| ROOM_TREASURE_VAULT | 200 | 41,1 | ruin 100 % | 77 % | 23 % | 1 % |
| ROOM_WORKSHOP_CAMP | 200 | 41,7 | village 100 % | 67 % | 30 % | 4 % |

Salles par carte : moyenne 6, médiane 6, max 6.

## Cataclysmes forcés, graines s0…s49

### cataclysm: CRATER (50 cartes)

| grandeur | moyenne | médiane | p95 | max | cartes à 0 |
|---|---:|---:|---:|---:|---:|
| biome PLAINS | 20,0 % | 19,4 % | 30,1 % | 32,1 % | 0 % |
| biome FOREST | 20,5 % | 20,4 % | 30,7 % | 31,5 % | 0 % |
| biome HIGHLANDS | 59,4 % | 59,1 % | 69,1 % | 72,6 % | 0 % |
| biome SWAMP | 0,0 % | 0,0 % | 0,0 % | 0,0 % | 100 % |
| litho LITHO_GRANITE | 67,9 % | 68,0 % | 72,8 % | 78,3 % | 0 % |
| litho LITHO_SANDSTONE | 13,2 % | 12,9 % | 19,0 % | 19,6 % | 0 % |
| litho LITHO_ALLUVIUM | 11,8 % | 11,8 % | 15,8 % | 17,6 % | 0 % |
| litho LITHO_VOLCANIC | 0,0 % | 0,0 % | 0,0 % | 0,0 % | 100 % |
| litho LITHO_METEORIC | 7,1 % | 7,5 % | 9,2 % | 9,2 % | 0 % |
| fluide sec | 97,4 % | 96,9 % | 99,7 % | 99,7 % | 0 % |
| fluide eau peu profonde | 2,6 % | 3,2 % | 4,3 % | 4,3 % | 0 % |
| fluide eau profonde | 0,0 % | 0,0 % | 0,0 % | 0,0 % | 100 % |
| fluide lave | 0,0 % | 0,0 % | 0,0 % | 0,0 % | 100 % |
| tuiles de rivière | 2,6 % | 3,2 % | 4,3 % | 4,3 % | 0 % |
| tuiles isCliff | 1,5 % | 1,4 % | 3,1 % | 3,6 % | 0 % |
| arêtes de palier (nombre) | 441,6 | 437 | 505 | 510 | 0 % |
| rivage eau/terre (arêtes) | 52,6 | 54 | 110 | 116 | 0 % |
| bord de lave (arêtes) | 0 | 0 | 0 | 0 | 100 % |
| chutes potentielles (total) | 484,0 % | 400,0 % | 1100,0 % | 1800,0 % | 0 % |
| biomes distincts | 3 | 3 | 3 | 3 | 0 % |
| frontières de biomes (arêtes) | 333,0 | 338 | 410 | 443 | 0 % |
| part couverte par le squelette (PATH) | 17,3 % | 17,7 % | 21,9 % | 23,2 % | 0 % |

### cataclysm: VOLCANO (50 cartes)

| grandeur | moyenne | médiane | p95 | max | cartes à 0 |
|---|---:|---:|---:|---:|---:|
| biome PLAINS | 13,1 % | 12,7 % | 21,8 % | 24,7 % | 0 % |
| biome FOREST | 17,9 % | 18,4 % | 27,8 % | 31,7 % | 0 % |
| biome HIGHLANDS | 69,0 % | 69,5 % | 81,3 % | 84,7 % | 0 % |
| biome SWAMP | 0,0 % | 0,0 % | 0,0 % | 0,0 % | 100 % |
| litho LITHO_GRANITE | 51,1 % | 50,9 % | 58,8 % | 60,7 % | 0 % |
| litho LITHO_SANDSTONE | 10,8 % | 10,2 % | 16,6 % | 17,5 % | 0 % |
| litho LITHO_ALLUVIUM | 10,3 % | 10,4 % | 14,4 % | 16,9 % | 0 % |
| litho LITHO_VOLCANIC | 27,7 % | 27,4 % | 36,6 % | 37,5 % | 0 % |
| litho LITHO_METEORIC | 0,0 % | 0,0 % | 0,0 % | 0,0 % | 100 % |
| fluide sec | 97,1 % | 97,0 % | 99,3 % | 99,6 % | 0 % |
| fluide eau peu profonde | 2,6 % | 2,7 % | 4,3 % | 4,3 % | 0 % |
| fluide eau profonde | 0,0 % | 0,0 % | 0,0 % | 0,0 % | 100 % |
| fluide lave | 0,3 % | 0,2 % | 1,0 % | 1,1 % | 6 % |
| tuiles de rivière | 2,6 % | 2,7 % | 4,3 % | 4,3 % | 0 % |
| tuiles isCliff | 1,1 % | 1,2 % | 2,2 % | 2,3 % | 0 % |
| arêtes de palier (nombre) | 456,5 | 469 | 533 | 566 | 0 % |
| rivage eau/terre (arêtes) | 58,6 | 64 | 100 | 104 | 0 % |
| bord de lave (arêtes) | 12,0 | 8 | 34 | 38 | 6 % |
| chutes potentielles (total) | 534,0 % | 400,0 % | 1400,0 % | 1700,0 % | 0 % |
| biomes distincts | 3 | 3 | 3 | 3 | 0 % |
| frontières de biomes (arêtes) | 287,7 | 286 | 376 | 409 | 0 % |
| part couverte par le squelette (PATH) | 17,2 % | 16,9 % | 22,3 % | 24,3 % | 0 % |

### cataclysm: RIFT (50 cartes)

| grandeur | moyenne | médiane | p95 | max | cartes à 0 |
|---|---:|---:|---:|---:|---:|
| biome PLAINS | 31,6 % | 30,9 % | 43,3 % | 47,1 % | 0 % |
| biome FOREST | 19,9 % | 18,4 % | 33,3 % | 34,8 % | 0 % |
| biome HIGHLANDS | 48,5 % | 47,8 % | 59,9 % | 64,2 % | 0 % |
| biome SWAMP | 0,0 % | 0,0 % | 0,1 % | 0,1 % | 94 % |
| litho LITHO_GRANITE | 69,1 % | 69,1 % | 73,8 % | 76,5 % | 0 % |
| litho LITHO_SANDSTONE | 16,8 % | 16,6 % | 22,6 % | 22,8 % | 0 % |
| litho LITHO_ALLUVIUM | 13,3 % | 13,3 % | 16,4 % | 17,9 % | 0 % |
| litho LITHO_VOLCANIC | 0,8 % | 0,7 % | 1,9 % | 2,5 % | 0 % |
| litho LITHO_METEORIC | 0,0 % | 0,0 % | 0,0 % | 0,0 % | 100 % |
| fluide sec | 98,1 % | 98,3 % | 99,3 % | 99,4 % | 0 % |
| fluide eau peu profonde | 1,1 % | 0,6 % | 3,0 % | 4,3 % | 0 % |
| fluide eau profonde | 0,0 % | 0,0 % | 0,0 % | 0,0 % | 100 % |
| fluide lave | 0,8 % | 0,7 % | 1,8 % | 2,5 % | 0 % |
| tuiles de rivière | 1,2 % | 0,6 % | 3,1 % | 4,3 % | 0 % |
| tuiles isCliff | 2,1 % | 2,2 % | 3,3 % | 4,1 % | 0 % |
| arêtes de palier (nombre) | 484,1 | 484 | 551 | 563 | 0 % |
| rivage eau/terre (arêtes) | 34,2 | 19 | 95 | 120 | 0 % |
| bord de lave (arêtes) | 27,3 | 24 | 59 | 84 | 0 % |
| chutes potentielles (total) | 454,0 % | 400,0 % | 800,0 % | 800,0 % | 0 % |
| biomes distincts | 3,1 | 3 | 4 | 4 | 0 % |
| frontières de biomes (arêtes) | 355,5 | 358 | 429 | 473 | 0 % |
| part couverte par le squelette (PATH) | 17,0 % | 16,5 % | 21,7 % | 23,1 % | 0 % |

### cataclysm: NONE (50 cartes)

| grandeur | moyenne | médiane | p95 | max | cartes à 0 |
|---|---:|---:|---:|---:|---:|
| biome PLAINS | 20,9 % | 20,4 % | 31,0 % | 34,0 % | 0 % |
| biome FOREST | 20,9 % | 19,4 % | 31,5 % | 31,9 % | 0 % |
| biome HIGHLANDS | 58,3 % | 58,3 % | 69,7 % | 72,3 % | 0 % |
| biome SWAMP | 0,0 % | 0,0 % | 0,0 % | 0,0 % | 100 % |
| litho LITHO_GRANITE | 65,1 % | 65,9 % | 69,4 % | 71,5 % | 0 % |
| litho LITHO_SANDSTONE | 19,8 % | 19,8 % | 26,0 % | 27,2 % | 0 % |
| litho LITHO_ALLUVIUM | 15,1 % | 15,2 % | 17,7 % | 19,3 % | 0 % |
| litho LITHO_VOLCANIC | 0,0 % | 0,0 % | 0,0 % | 0,0 % | 100 % |
| litho LITHO_METEORIC | 0,0 % | 0,0 % | 0,0 % | 0,0 % | 100 % |
| fluide sec | 97,8 % | 98,1 % | 99,7 % | 99,8 % | 0 % |
| fluide eau peu profonde | 2,2 % | 2,0 % | 4,3 % | 4,3 % | 0 % |
| fluide eau profonde | 0,0 % | 0,0 % | 0,0 % | 0,0 % | 100 % |
| fluide lave | 0,0 % | 0,0 % | 0,0 % | 0,0 % | 100 % |
| tuiles de rivière | 2,2 % | 2,0 % | 4,3 % | 4,3 % | 0 % |
| tuiles isCliff | 0,7 % | 0,5 % | 2,0 % | 2,2 % | 4 % |
| arêtes de palier (nombre) | 409,4 | 406 | 468 | 479 | 0 % |
| rivage eau/terre (arêtes) | 49,2 | 49 | 104 | 124 | 0 % |
| bord de lave (arêtes) | 0 | 0 | 0 | 0 | 100 % |
| chutes potentielles (total) | 434,0 % | 400,0 % | 900,0 % | 1600,0 % | 0 % |
| biomes distincts | 3 | 3 | 3 | 3 | 0 % |
| frontières de biomes (arêtes) | 331,8 | 330 | 403 | 409 | 0 % |
| part couverte par le squelette (PATH) | 17,4 % | 17,3 % | 21,4 % | 21,9 % | 0 % |

Durée : 22.5 s (400 cartes).
