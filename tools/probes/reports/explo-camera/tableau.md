# Tableaux scénario × mode (zoom moyen, réglages par défaut sauf mention)

Généré par `npx vite-node tools/camera-demo/probe.ts`. Réglages par défaut : {"rotation":"continu","deadZone":4,"smoothTime":0.6,"maxAngSpeed":90,"hysteresis":10,"zoom":"moyen","framing":"centre","poi":"actif"}.
Colonnes « occ. » : part des images où au moins un héros a une pièce > 1,2 entre lui et la caméra ; « pied » = ombre VIS-1 généralisée à la direction du moment (une tuile du héros dans l'ombre), « torse » = rayon caméra → héros à 1,5 de haut. Héros à l'écran : pied ET tête dans le cadre 16:9.

## Graine s1 (70 poses, dont 0 variantes .tall)

- S1 : spawn (15,24) → objectif (27,10), 18 pas ; distance minimale au centre 3.7 tuiles
- S2 : salle 0 → centre (26,14) → salle 4, 27 pas ; distance minimale au centre 0.0 tuiles
- S3 : tour des 6 salles (3 → 0 → 1 → 2 → 5 → 4), 93 pas ; distance minimale au centre 3.0 tuiles
- S4 : 4 héros vers les salles 2, 0, 4, 5 puis l'objectif ; tours de 6 pas, 0,3 s entre deux tours ; distance minimale au centre 2.0 tuiles

| carte | scén. | mode | PI | durée (s) | rotation totale (°) | v. ang. max (°/s) | v. ang. p95 (°/s) | rot. brusques | chgts de cran | glissement max (t/s) | héros à l'écran | occ. pied | occ. torse | occ. pied sans .tall | occ. torse sans .tall | occ. torse + semis | pièce en cause (pied / torse) |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| s1 | S1 | fixe | actif | 4 | 0 | 0 | 0 | 0 | – | 9.7 | 100 % | 0 % | 0 % | 0 % | 0 % | 0 % | – / – |
| s1 | S1 | continu | actif | 4 | 136 | 87 | 86 | 1 | – | 10.9 | 100 % | 0 % | 0 % | 0 % | 0 % | 0 % | – / – |
| s1 | S1 | cran90 | actif | 4 | 83 | 86 | 83 | 1 | 1 | 10.1 | 100 % | 0 % | 0 % | 0 % | 0 % | 0 % | – / – |
| s1 | S1 | cran60 | actif | 4 | 112 | 85 | 82 | 1 | 2 | 12.8 | 100 % | 0 % | 0 % | 0 % | 0 % | 0 % | – / – |
| s1 | S1 | cran45 | actif | 4 | 129 | 85 | 82 | 1 | 3 | 12.5 | 100 % | 0 % | 0 % | 0 % | 0 % | 0 % | – / – |
| s1 | S2 | fixe | actif | 5 | 0 | 0 | 0 | 0 | – | 9.9 | 100 % | 0 % | 0 % | 0 % | 0 % | 0 % | – / – |
| s1 | S2 | continu | actif | 5 | 121 | 87 | 87 | 1 | – | 9.9 | 100 % | 3 % | 0 % | 3 % | 0 % | 0 % | dgn.rubble / – |
| s1 | S2 | cran90 | actif | 5 | 167 | 87 | 86 | 1 | 2 | 10.1 | 100 % | 8 % | 0 % | 8 % | 0 % | 0 % | dgn.rubble / – |
| s1 | S2 | cran60 | actif | 5 | 104 | 87 | 87 | 1 | 1 | 9.7 | 100 % | 0 % | 0 % | 0 % | 0 % | 0 % | – / – |
| s1 | S2 | cran45 | actif | 5 | 104 | 87 | 87 | 1 | 2 | 9.8 | 100 % | 0 % | 0 % | 0 % | 0 % | 0 % | – / – |
| s1 | S3 | fixe | actif | 12 | 0 | 0 | 0 | 0 | – | 9.8 | 100 % | 4 % | 0 % | 4 % | 0 % | 0 % | gen.stele / – |
| s1 | S3 | continu | actif | 12 | 360 | 87 | 85 | 2 | – | 13.1 | 100 % | 5 % | 1 % | 5 % | 1 % | 1 % | gen.column.full / gen.column.full |
| s1 | S3 | cran90 | actif | 12 | 358 | 87 | 87 | 2 | 4 | 14.3 | 100 % | 6 % | 1 % | 6 % | 1 % | 1 % | gen.column.full / gen.column.full |
| s1 | S3 | cran60 | actif | 12 | 358 | 87 | 85 | 2 | 5 | 15.7 | 100 % | 5 % | 1 % | 5 % | 1 % | 1 % | gen.column.full / gen.column.full |
| s1 | S3 | cran45 | actif | 12 | 402 | 87 | 85 | 2 | 8 | 16.0 | 100 % | 4 % | 1 % | 4 % | 1 % | 1 % | gen.column.full / gen.column.full |
| s1 | S4 | fixe | actif | 25 | 0 | 0 | 0 | 0 | – | 31.3 | 96 % / 100 % / 98 % / 92 % | 4 % | 0 % | 4 % | 0 % | 0 % | gen.stele / – |
| s1 | S4 | fixe | meneur | 25 | 0 | 0 | 0 | 0 | – | 6.9 | 100 % / 100 % / 100 % / 100 % | 1 % | 0 % | 1 % | 0 % | 0 % | gen.stele / – |
| s1 | S4 | fixe | barycentre | 25 | 0 | 0 | 0 | 0 | – | 2.4 | 100 % / 100 % / 100 % / 100 % | 1 % | 0 % | 1 % | 0 % | 0 % | gen.stele / – |
| s1 | S4 | fixe | bary-dezoom | 25 | 0 | 0 | 0 | 0 | – | 2.4 | 100 % / 100 % / 100 % / 100 % | 1 % | 0 % | 1 % | 0 % | 0 % | gen.stele / – |
| s1 | S4 | continu | actif | 25 | 1039 | 87 | 87 | 6 | – | 29.5 | 100 % / 99 % / 100 % / 100 % | 20 % | 0 % | 20 % | 0 % | 0 % | gen.well / – |
| s1 | S4 | continu | meneur | 25 | 284 | 87 | 75 | 1 | – | 10.8 | 100 % / 91 % / 100 % / 99 % | 11 % | 0 % | 11 % | 0 % | 0 % | gen.well / – |
| s1 | S4 | continu | barycentre | 25 | 248 | 87 | 69 | 1 | – | 6.8 | 100 % / 87 % / 100 % / 96 % | 17 % | 0 % | 17 % | 0 % | 0 % | gen.well / – |
| s1 | S4 | continu | bary-dezoom | 25 | 248 | 87 | 69 | 1 | – | 6.8 | 100 % / 99 % / 100 % / 98 % | 18 % | 0 % | 18 % | 0 % | 0 % | gen.well / – |
| s1 | S4 | cran90 | actif | 25 | 934 | 87 | 85 | 6 | 16 | 31.4 | 100 % / 100 % / 98 % / 91 % | 10 % | 0 % | 10 % | 0 % | 0 % | gen.well / – |
| s1 | S4 | cran90 | meneur | 25 | 270 | 87 | 85 | 2 | 2 | 11.4 | 100 % / 88 % / 100 % / 98 % | 8 % | 0 % | 8 % | 0 % | 0 % | gen.stall / – |
| s1 | S4 | cran90 | barycentre | 25 | 260 | 87 | 85 | 2 | 2 | 6.5 | 100 % / 82 % / 100 % / 97 % | 12 % | 0 % | 12 % | 0 % | 0 % | gen.stele / – |
| s1 | S4 | cran90 | bary-dezoom | 25 | 260 | 87 | 85 | 2 | 2 | 6.5 | 100 % / 99 % / 100 % / 99 % | 12 % | 0 % | 12 % | 0 % | 0 % | gen.stele / – |
| s1 | S4 | cran60 | actif | 25 | 975 | 87 | 87 | 7 | 18 | 31.6 | 98 % / 100 % / 100 % / 98 % | 22 % | 0 % | 22 % | 0 % | 0 % | gen.well / – |
| s1 | S4 | cran60 | meneur | 25 | 236 | 87 | 82 | 1 | 2 | 11.3 | 100 % / 100 % / 100 % / 99 % | 5 % | 0 % | 5 % | 0 % | 0 % | gen.stall / – |
| s1 | S4 | cran60 | barycentre | 25 | 180 | 87 | 82 | 1 | 1 | 6.9 | 100 % / 94 % / 100 % / 96 % | 8 % | 0 % | 8 % | 0 % | 0 % | gen.stele / – |
| s1 | S4 | cran60 | bary-dezoom | 25 | 180 | 87 | 82 | 1 | 1 | 6.9 | 100 % / 99 % / 100 % / 98 % | 7 % | 0 % | 7 % | 0 % | 0 % | gen.stele / – |
| s1 | S4 | cran45 | actif | 25 | 1040 | 87 | 87 | 7 | 23 | 29.0 | 100 % / 99 % / 100 % / 100 % | 19 % | 0 % | 19 % | 0 % | 0 % | gen.well / – |
| s1 | S4 | cran45 | meneur | 25 | 312 | 87 | 82 | 1 | 4 | 11.4 | 100 % / 88 % / 100 % / 98 % | 6 % | 0 % | 6 % | 0 % | 0 % | gen.stall / – |
| s1 | S4 | cran45 | barycentre | 25 | 180 | 87 | 56 | 1 | 2 | 6.8 | 100 % / 99 % / 100 % / 96 % | 15 % | 0 % | 15 % | 0 % | 0 % | gen.well / – |
| s1 | S4 | cran45 | bary-dezoom | 25 | 180 | 87 | 56 | 1 | 2 | 6.8 | 100 % / 99 % / 100 % / 96 % | 15 % | 0 % | 15 % | 0 % | 0 % | gen.well / – |

## Graine s46 (69 poses, dont 9 variantes .tall)

- S1 : spawn (21,10) → objectif (7,21), 15 pas ; distance minimale au centre 6.4 tuiles
- S2 : salle 3 → centre (27,14) → salle 2, 36 pas ; distance minimale au centre 0.1 tuiles
- S3 : tour des 6 salles (1 → 2 → 5 → 4 → 3 → 0), 108 pas ; distance minimale au centre 3.0 tuiles
- S4 : 4 héros vers les salles 5, 2, 4, 0 puis l'objectif ; tours de 6 pas, 0,3 s entre deux tours ; distance minimale au centre 2.0 tuiles

| carte | scén. | mode | PI | durée (s) | rotation totale (°) | v. ang. max (°/s) | v. ang. p95 (°/s) | rot. brusques | chgts de cran | glissement max (t/s) | héros à l'écran | occ. pied | occ. torse | occ. pied sans .tall | occ. torse sans .tall | occ. torse + semis | pièce en cause (pied / torse) |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| s46 | S1 | fixe | actif | 3 | 0 | 0 | 0 | 0 | – | 10.3 | 100 % | 0 % | 0 % | 0 % | 0 % | 0 % | – / – |
| s46 | S1 | continu | actif | 3 | 58 | 51 | 50 | 0 | – | 10.9 | 100 % | 0 % | 0 % | 0 % | 0 % | 0 % | – / – |
| s46 | S1 | cran90 | actif | 3 | 90 | 86 | 84 | 1 | 1 | 12.9 | 100 % | 0 % | 0 % | 0 % | 0 % | 0 % | – / – |
| s46 | S1 | cran60 | actif | 3 | 0 | 0 | 0 | 0 | 0 | 6.5 | 100 % | 4 % | 2 % | 4 % | 2 % | 2 % | gen.tower / gen.tower |
| s46 | S1 | cran45 | actif | 3 | 45 | 55 | 52 | 0 | 1 | 10.5 | 100 % | 0 % | 0 % | 0 % | 0 % | 0 % | – / – |
| s46 | S2 | fixe | actif | 5 | 0 | 0 | 0 | 0 | – | 9.9 | 100 % | 0 % | 0 % | 0 % | 0 % | 0 % | – / – |
| s46 | S2 | continu | actif | 5 | 167 | 87 | 87 | 1 | – | 19.9 | 95 % | 0 % | 0 % | 0 % | 0 % | 0 % | – / – |
| s46 | S2 | cran90 | actif | 5 | 172 | 87 | 87 | 1 | 1 | 16.9 | 92 % | 0 % | 0 % | 0 % | 0 % | 1 % | – / – |
| s46 | S2 | cran60 | actif | 5 | 172 | 87 | 87 | 1 | 1 | 17.8 | 100 % | 0 % | 0 % | 0 % | 0 % | 1 % | – / – |
| s46 | S2 | cran45 | actif | 5 | 172 | 87 | 87 | 1 | 1 | 16.9 | 92 % | 0 % | 0 % | 0 % | 0 % | 1 % | – / – |
| s46 | S3 | fixe | actif | 13 | 0 | 0 | 0 | 0 | – | 9.5 | 100 % | 6 % | 0 % | 6 % | 0 % | 0 % | gen.stele / – |
| s46 | S3 | continu | actif | 13 | 359 | 87 | 79 | 1 | – | 14.3 | 100 % | 12 % | 2 % | 12 % | 2 % | 2 % | gen.stele / gen.tower |
| s46 | S3 | cran90 | actif | 13 | 270 | 86 | 83 | 3 | 3 | 15.0 | 100 % | 9 % | 2 % | 9 % | 2 % | 2 % | gen.stele / gen.tower |
| s46 | S3 | cran60 | actif | 13 | 360 | 87 | 81 | 1 | 5 | 18.6 | 100 % | 9 % | 2 % | 9 % | 2 % | 2 % | gen.stele / gen.tower |
| s46 | S3 | cran45 | actif | 13 | 360 | 87 | 84 | 1 | 7 | 17.1 | 100 % | 14 % | 2 % | 14 % | 2 % | 2 % | gen.stele / gen.tower |
| s46 | S4 | fixe | actif | 33 | 0 | 0 | 0 | 0 | – | 41.9 | 83 % / 93 % / 98 % / 93 % | 15 % | 0 % | 15 % | 0 % | 1 % | gen.stele / – |
| s46 | S4 | fixe | meneur | 33 | 0 | 0 | 0 | 0 | – | 8.0 | 100 % / 100 % / 100 % / 89 % | 19 % | 0 % | 19 % | 0 % | 1 % | gen.stele / – |
| s46 | S4 | fixe | barycentre | 33 | 0 | 0 | 0 | 0 | – | 2.1 | 100 % / 100 % / 100 % / 100 % | 14 % | 0 % | 14 % | 0 % | 1 % | gen.stele / – |
| s46 | S4 | fixe | bary-dezoom | 33 | 0 | 0 | 0 | 0 | – | 2.1 | 100 % / 100 % / 100 % / 100 % | 14 % | 0 % | 14 % | 0 % | 1 % | gen.stele / – |
| s46 | S4 | continu | actif | 33 | 1797 | 87 | 87 | 12 | – | 22.9 | 87 % / 100 % / 94 % / 90 % | 11 % | 0 % | 11 % | 0 % | 0 % | gen.stele / – |
| s46 | S4 | continu | meneur | 33 | 323 | 87 | 45 | 1 | – | 8.0 | 100 % / 100 % / 100 % / 100 % | 21 % | 0 % | 21 % | 0 % | 0 % | gen.stele / – |
| s46 | S4 | continu | barycentre | 33 | 319 | 87 | 68 | 1 | – | 5.5 | 78 % / 96 % / 100 % / 91 % | 17 % | 0 % | 17 % | 0 % | 0 % | gen.stele / – |
| s46 | S4 | continu | bary-dezoom | 33 | 319 | 87 | 68 | 1 | – | 5.5 | 97 % / 98 % / 100 % / 98 % | 17 % | 0 % | 17 % | 0 % | 0 % | gen.stele / – |
| s46 | S4 | cran90 | actif | 33 | 1742 | 87 | 87 | 13 | 25 | 23.3 | 88 % / 100 % / 93 % / 91 % | 12 % | 0 % | 12 % | 0 % | 0 % | gen.stele / – |
| s46 | S4 | cran90 | meneur | 33 | 270 | 86 | 72 | 3 | 3 | 13.9 | 100 % / 100 % / 99 % / 100 % | 2 % | 0 % | 2 % | 0 % | 0 % | gen.stele / – |
| s46 | S4 | cran90 | barycentre | 33 | 270 | 86 | 72 | 3 | 3 | 7.8 | 91 % / 94 % / 100 % / 100 % | 2 % | 0 % | 2 % | 0 % | 0 % | gen.stele / – |
| s46 | S4 | cran90 | bary-dezoom | 33 | 270 | 86 | 72 | 3 | 3 | 7.8 | 98 % / 97 % / 100 % / 100 % | 2 % | 0 % | 2 % | 0 % | 0 % | gen.stele / – |
| s46 | S4 | cran60 | actif | 33 | 1674 | 87 | 87 | 10 | 29 | 22.3 | 85 % / 100 % / 92 % / 86 % | 10 % | 0 % | 10 % | 0 % | 0 % | gen.stele / – |
| s46 | S4 | cran60 | meneur | 33 | 300 | 87 | 72 | 1 | 3 | 12.2 | 100 % / 100 % / 99 % / 100 % | 13 % | 0 % | 13 % | 0 % | 0 % | gen.stele / – |
| s46 | S4 | cran60 | barycentre | 33 | 300 | 87 | 75 | 1 | 3 | 6.0 | 76 % / 100 % / 100 % / 90 % | 19 % | 0 % | 19 % | 0 % | 0 % | gen.stele / – |
| s46 | S4 | cran60 | bary-dezoom | 33 | 300 | 87 | 75 | 1 | 3 | 6.0 | 96 % / 100 % / 100 % / 97 % | 19 % | 0 % | 19 % | 0 % | 0 % | gen.stele / – |
| s46 | S4 | cran45 | actif | 33 | 1782 | 87 | 87 | 11 | 37 | 23.4 | 88 % / 100 % / 94 % / 90 % | 11 % | 0 % | 11 % | 0 % | 0 % | gen.stele / – |
| s46 | S4 | cran45 | meneur | 33 | 315 | 87 | 67 | 1 | 5 | 12.5 | 100 % / 100 % / 100 % / 100 % | 22 % | 0 % | 22 % | 0 % | 0 % | gen.stele / – |
| s46 | S4 | cran45 | barycentre | 33 | 315 | 87 | 81 | 2 | 3 | 14.7 | 77 % / 100 % / 100 % / 88 % | 13 % | 0 % | 13 % | 0 % | 0 % | gen.stele / – |
| s46 | S4 | cran45 | bary-dezoom | 33 | 315 | 87 | 81 | 2 | 3 | 14.7 | 96 % / 100 % / 100 % / 97 % | 12 % | 0 % | 12 % | 0 % | 0 % | gen.stele / – |

## Occultation agrégée sur s0…s99 (S1 et S3, un héros, zoom moyen)

| mode | parcours | occ. pied (moy.) | occ. torse (moy.) | occ. pied sans .tall | occ. torse sans .tall | occ. torse + semis | parcours avec pied caché ≥ 1 image | parcours avec torse caché ≥ 1 image |
|---|---|---|---|---|---|---|---|---|
| fixe | 200 | 2 % | 0 % | 2 % | 0 % | 0 % | 92 | 25 |
| continu | 200 | 4 % | 0 % | 4 % | 0 % | 1 % | 120 | 46 |
| cran90 | 200 | 4 % | 0 % | 3 % | 0 % | 1 % | 111 | 36 |
| cran60 | 200 | 4 % | 1 % | 4 % | 1 % | 1 % | 125 | 42 |
| cran45 | 200 | 4 % | 0 % | 3 % | 0 % | 1 % | 110 | 43 |

Sous-ensemble des cartes qui portent au moins une variante .tall :

| mode | parcours | occ. pied (moy.) | occ. torse (moy.) | occ. pied sans .tall | occ. torse sans .tall | occ. torse + semis | parcours avec pied caché ≥ 1 image | parcours avec torse caché ≥ 1 image |
|---|---|---|---|---|---|---|---|---|
| fixe | 74 | 2 % | 0 % | 2 % | 0 % | 0 % | 33 | 6 |
| continu | 74 | 4 % | 1 % | 3 % | 1 % | 1 % | 45 | 21 |
| cran90 | 74 | 4 % | 1 % | 4 % | 1 % | 1 % | 43 | 17 |
| cran60 | 74 | 5 % | 1 % | 4 % | 1 % | 1 % | 48 | 18 |
| cran45 | 74 | 3 % | 1 % | 3 % | 1 % | 1 % | 43 | 21 |

Pièces le plus souvent en cause (pied, nombre de parcours où elles sont premières) : cran60:gen.stele (41), fixe:gen.stele (40), cran90:gen.stele (38), continu:gen.stele (36), cran45:gen.stele (36), continu:gen.stall (18), cran60:gen.stall (17), cran45:gen.stall (15), continu:gen.tent (14), cran90:gen.stall (14), cran60:gen.tent (12), cran45:gen.tent (12)

## Sensibilité (mode continu) : zone morte (tuiles) × durée de lissage (s)

| carte | scén. | mode | PI | durée (s) | rotation totale (°) | v. ang. max (°/s) | v. ang. p95 (°/s) | rot. brusques | chgts de cran | glissement max (t/s) | héros à l'écran | occ. pied | occ. torse | occ. pied sans .tall | occ. torse sans .tall | occ. torse + semis | pièce en cause (pied / torse) | zone morte | lissage |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| s1 | S2 | continu | actif | 5 | 174 | 85 | 85 | 1 | – | 10.8 | 100 % | 24 % | 0 % | 24 % | 0 % | 0 % | dgn.rubble / – | 0 | 0.3 |
| s1 | S2 | continu | actif | 5 | 164 | 87 | 87 | 1 | – | 10.7 | 100 % | 23 % | 0 % | 23 % | 0 % | 0 % | dgn.rubble / – | 0 | 0.6 |
| s1 | S2 | continu | actif | 5 | 137 | 85 | 83 | 1 | – | 10.9 | 100 % | 16 % | 0 % | 16 % | 0 % | 0 % | dgn.rubble / – | 0 | 1.2 |
| s1 | S2 | continu | actif | 5 | 127 | 85 | 85 | 1 | – | 10.8 | 100 % | 7 % | 0 % | 7 % | 0 % | 0 % | dgn.rubble / – | 4 | 0.3 |
| s1 | S2 | continu | actif | 5 | 121 | 87 | 87 | 1 | – | 9.9 | 100 % | 3 % | 0 % | 3 % | 0 % | 0 % | dgn.rubble / – | 4 | 0.6 |
| s1 | S2 | continu | actif | 5 | 103 | 85 | 83 | 1 | – | 8.3 | 100 % | 1 % | 0 % | 1 % | 0 % | 0 % | dgn.rubble / – | 4 | 1.2 |
| s1 | S2 | continu | actif | 5 | 7 | 9 | 8 | 0 | – | 10.8 | 100 % | 0 % | 0 % | 0 % | 0 % | 0 % | – / – | 8 | 0.3 |
| s1 | S2 | continu | actif | 5 | 6 | 5 | 5 | 0 | – | 9.9 | 100 % | 0 % | 0 % | 0 % | 0 % | 0 % | – / – | 8 | 0.6 |
| s1 | S2 | continu | actif | 5 | 5 | 3 | 3 | 0 | – | 8.0 | 100 % | 0 % | 0 % | 0 % | 0 % | 0 % | – / – | 8 | 1.2 |
| s1 | S2 | continu | actif | 5 | 52 | 29 | 29 | 0 | – | 9.9 | 100 % | 0 % | 0 % | 0 % | 0 % | 0 % | – / – | 4 | 0.6 |
| s1 | S2 | continu | actif | 5 | 69 | 44 | 44 | 0 | – | 9.9 | 100 % | 0 % | 0 % | 0 % | 0 % | 0 % | – / – | 4 | 0.6 |
| s1 | S2 | continu | actif | 5 | 6 | 5 | 5 | 0 | – | 9.9 | 100 % | 0 % | 0 % | 0 % | 0 % | 0 % | – / – | 8 | 0.6 |
| s1 | S2 | continu | actif | 5 | 6 | 5 | 5 | 0 | – | 9.9 | 100 % | 0 % | 0 % | 0 % | 0 % | 0 % | – / – | 8 | 0.6 |
| s1 | S4 | continu | barycentre | 25 | 490 | 85 | 85 | 2 | – | 3.7 | 100 % / 100 % / 100 % / 100 % | 12 % | 0 % | 12 % | 0 % | 0 % | gen.well / – | 0 | 0.3 |
| s1 | S4 | continu | barycentre | 25 | 408 | 87 | 72 | 1 | – | 2.5 | 100 % / 100 % / 100 % / 100 % | 11 % | 0 % | 11 % | 0 % | 0 % | gen.well / – | 0 | 0.6 |
| s1 | S4 | continu | barycentre | 25 | 302 | 76 | 55 | 1 | – | 1.9 | 100 % / 100 % / 100 % / 100 % | 6 % | 0 % | 6 % | 0 % | 0 % | gen.well / – | 0 | 1.2 |
| s1 | S4 | continu | barycentre | 25 | 269 | 85 | 84 | 1 | – | 8.5 | 100 % / 87 % / 100 % / 98 % | 16 % | 0 % | 16 % | 0 % | 0 % | gen.well / – | 4 | 0.3 |
| s1 | S4 | continu | barycentre | 25 | 248 | 87 | 69 | 1 | – | 6.8 | 100 % / 87 % / 100 % / 96 % | 17 % | 0 % | 17 % | 0 % | 0 % | gen.well / – | 4 | 0.6 |
| s1 | S4 | continu | barycentre | 25 | 225 | 84 | 55 | 1 | – | 4.9 | 100 % / 93 % / 100 % / 95 % | 13 % | 0 % | 13 % | 0 % | 0 % | gen.stele / – | 4 | 1.2 |
| s1 | S4 | continu | barycentre | 25 | 12 | 8 | 4 | 0 | – | 3.0 | 100 % / 95 % / 100 % / 100 % | 11 % | 0 % | 11 % | 0 % | 0 % | gen.stele / – | 8 | 0.3 |
| s1 | S4 | continu | barycentre | 25 | 10 | 6 | 3 | 0 | – | 2.4 | 100 % / 96 % / 100 % / 100 % | 11 % | 0 % | 11 % | 0 % | 0 % | gen.stele / – | 8 | 0.6 |
| s1 | S4 | continu | barycentre | 25 | 7 | 4 | 2 | 0 | – | 1.8 | 100 % / 98 % / 100 % / 100 % | 11 % | 0 % | 11 % | 0 % | 0 % | gen.stele / – | 8 | 1.2 |
| s1 | S4 | continu | barycentre | 25 | 235 | 29 | 29 | 0 | – | 3.4 | 100 % / 86 % / 100 % / 100 % | 16 % | 0 % | 16 % | 0 % | 0 % | gen.stele / – | 4 | 0.6 |
| s1 | S4 | continu | barycentre | 25 | 239 | 44 | 44 | 0 | – | 3.6 | 100 % / 86 % / 100 % / 99 % | 20 % | 0 % | 20 % | 0 % | 0 % | gen.well / – | 4 | 0.6 |
| s1 | S4 | continu | barycentre | 25 | 10 | 6 | 3 | 0 | – | 2.4 | 100 % / 96 % / 100 % / 100 % | 11 % | 0 % | 11 % | 0 % | 0 % | gen.stele / – | 8 | 0.6 |
| s1 | S4 | continu | barycentre | 25 | 10 | 6 | 3 | 0 | – | 2.4 | 100 % / 96 % / 100 % / 100 % | 11 % | 0 % | 11 % | 0 % | 0 % | gen.stele / – | 8 | 0.6 |

## Taille d'une tuile à l'écran (1920×1080, pixels)

| zoom | fixe | continu | rayon (fixe) | rayon (continu) |
|---|---|---|---|---|
| entier | 26.3 | 19.6 | 48.5 | 65.3 |
| moyen | 45.6 | 45.6 | 28 | 28 |
| proche | 71 | 71 | 18 | 18 |

## C5 — plateau agrandi 108×60 (mosaïque en miroir de s1)

Zoom « entier » : {"fixe_radius":97,"fixe_tilePx":13.2,"continu_radius":124.8,"continu_tilePx":10.2}

- S1 : spawn (15,24) → objectif (80,49), 77 pas ; distance minimale au centre 7.2 tuiles
- S2 : salle 0 → centre (54,30) → salle 18, 99 pas ; distance minimale au centre 0.1 tuiles
- S3 : tour des 24 salles (3 → 5 → 0 → 4 → 1 → 2 → 8 → 7 → 10 → 6 → 11 → 9 → 21 → 18 → 22 → 23 → 19 → 20 → 14 → 17 → 13 → 16 → 12 → 15), 468 pas ; distance minimale au centre 12.4 tuiles
- S4 : 4 héros vers les salles 18, 8, 14, 6 puis l'objectif ; tours de 6 pas, 0,3 s entre deux tours ; distance minimale au centre 0.2 tuiles

| carte | scén. | mode | PI | durée (s) | rotation totale (°) | v. ang. max (°/s) | v. ang. p95 (°/s) | rot. brusques | chgts de cran | glissement max (t/s) | héros à l'écran | occ. pied | occ. torse | occ. pied sans .tall | occ. torse sans .tall | occ. torse + semis | pièce en cause (pied / torse) |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| s1-mosaique-108x60 | S1 | fixe | actif | 10 | 0 | 0 | 0 | 0 | – | 10.6 | 100 % | 11 % | 0 % | 11 % | 0 % | 2 % | gen.stall / – |
| s1-mosaique-108x60 | S1 | continu | actif | 10 | 151 | 55 | 50 | 0 | – | 11.5 | 100 % | 0 % | 0 % | 0 % | 0 % | 2 % | – / – |
| s1-mosaique-108x60 | S1 | cran90 | actif | 10 | 90 | 86 | 73 | 1 | 1 | 11.8 | 86 % | 11 % | 0 % | 11 % | 0 % | 3 % | gen.stall / – |
| s1-mosaique-108x60 | S2 | fixe | actif | 12 | 0 | 0 | 0 | 0 | – | 11.9 | 100 % | 0 % | 0 % | 0 % | 0 % | 2 % | gen.totem / – |
| s1-mosaique-108x60 | S2 | continu | actif | 12 | 240 | 87 | 87 | 1 | – | 22.7 | 96 % | 7 % | 0 % | 7 % | 0 % | 0 % | gen.totem / – |
| s1-mosaique-108x60 | S2 | cran90 | actif | 12 | 180 | 87 | 87 | 1 | 1 | 22.9 | 62 % | 0 % | 0 % | 0 % | 0 % | 0 % | – / – |
| s1-mosaique-108x60 | S3 | fixe | actif | 53 | 0 | 0 | 0 | 0 | – | 11.5 | 100 % | 3 % | 0 % | 3 % | 0 % | 1 % | gen.well / gen.column.full |
| s1-mosaique-108x60 | S3 | continu | actif | 53 | 427 | 32 | 29 | 0 | – | 11.5 | 100 % | 3 % | 0 % | 3 % | 0 % | 0 % | gen.column.full / gen.column.full |
| s1-mosaique-108x60 | S3 | cran90 | actif | 53 | 360 | 86 | 63 | 4 | 4 | 30.3 | 83 % | 2 % | 0 % | 2 % | 0 % | 0 % | gen.well / – |
| s1-mosaique-108x60 | S4 | fixe | bary-dezoom | 68 | 0 | 0 | 0 | 0 | – | 2.3 | 98 % / 100 % / 95 % / 100 % | 26 % | 0 % | 26 % | 0 % | 14 % | gen.stall / gen.stele |
| s1-mosaique-108x60 | S4 | continu | bary-dezoom | 68 | 235 | 24 | 14 | 0 | – | 2.3 | 100 % / 98 % / 100 % / 97 % | 9 % | 0 % | 9 % | 0 % | 1 % | gen.stall / – |
| s1-mosaique-108x60 | S4 | cran90 | bary-dezoom | 68 | 180 | 86 | 9 | 2 | 2 | 7.5 | 98 % / 98 % / 100 % / 98 % | 6 % | 0 % | 6 % | 0 % | 1 % | dgn.rubble / – |
