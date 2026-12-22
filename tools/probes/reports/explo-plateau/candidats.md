# Plateaux candidats — comparaison ([SPEC-MAP-001], EXPLORATION non décidée)

> Généré par `npx vite-node tools/probes/movement-freedom.ts --candidats` le 2026-12-22. Graines s0…s99 par préréglage, options par défaut (habillage, terrasses). Mêmes définitions que [movement-freedom.md](movement-freedom.md).

## Préréglages

| Préréglage | taille | grille de salles | rayons x ; y | rayon min | couloirs (largeur) | retrait du centre | objectif | sorties | rayon cataclysme | gouttes |
|---|---|---|---|---|---|---|---|---|---|---|
| `actuel` | 54×30 | 3×2 | 3–5 ; 3–4 | 3 | 3 ; plaine 5 | 2 | tirée | plus haute rangée E/O | ×1,00 | 3000 |
| `actuelOuvert` | 54×30 | 3×2 | 3–5 ; 3–4 | 3 | 5 ; plaine 5 | 2 | tirée | milieu des bords E/O | ×1,00 | 3000 |
| `large` | 72×40 | 3×2 | 5–7 ; 5–6 | 4 | 5 ; plaine 7 | 4 | tirée | milieu des bords E/O | ×1,33 | 5333 |
| `carre` | 64×64 | 3×3 | 5–6 ; 5–6 | 4 | 5 ; plaine 7 | 4 | salle centrale | milieu des bords E/O | ×1,25 | 7585 |
| `grandCarre` | 80×80 | 3×3 | 6–8 ; 6–8 | 5 | 5 ; plaine 7 | 5 | salle centrale | milieu des bords E/O | ×1,50 | 11852 |

## Tableau comparatif

| Mesure | `actuel` | `actuelOuvert` | `large` | `carre` | `grandCarre` |
|---|---|---|---|---|---|
| Cartes générées sans exception | 100 / 100 | 100 / 100 | 100 / 100 | 100 / 100 | 100 / 100 |
| Solution intacte (objectif, sorties, salles, garde muette) | 100,0 % | 100,0 % | 100,0 % | 100,0 % | 100,0 % |
| Objectif constructible | 88,0 % | 91,0 % | 87,0 % | 94,0 % | 99,0 % |
| Sockets orphelins (total) | 0 | 0 | 0 | 0 | 0 |
| Salles par carte (dont à thème) | 6 (6) | 6 (6) | 6 (6) | 9 (6) | 9 (6) |
| Tuiles (= dalles du terrain) | 1620 | 1620 | 2880 | 4096 | 6400 |
| Triangles de terrain en terrasses, moy. / p95 | 4480 / 4644 | 4515 / 4712 | 7927 / 8154 | 10919 / 11142 | 16872 / 17206 |
| Génération (ms), moy. / p95 | 39 / 67 | 37 / 46 | 81 / 102 | 117 / 147 | 192 / 251 |
| Poses par carte, moy. / p95 | 54 / 71 | 51 / 67 | 68 / 93 | 76 / 108 | 86 / 123 |
| Maillages sources des poses, moy. / max | 21,7 / 30 | 21,4 / 27 | 23,6 / 31 | 21,7 / 29 | 23,1 / 30 |
| Triangles des poses, moy. / max | 10181 / 17054 | 9065 / 16529 | 13240 / 23896 | 12622 / 27587 | 16016 / 33265 |
| Semis + poses : maillages sources, moy. / max (plafond 35) | 25,6 / 33 | 25,1 / 30 | 27,2 / 34 | 25,2 / 32 | 26,6 / 33 |
| Semis + poses : triangles, moy. / max (plafond 85 000) | 17821 / 27654 | 15786 / 26075 | 24827 / 38164 | 30711 / 44224 | 44834 / 69924 |
| Semis : instances, moy. | 111 | 110 | 196 | 300 | 481 |
| Cartes hors budget semis + poses | 0 | 0 | 0 | 0 | 0 |
| Thèmes forts habillés (complet + réduit) | 98,0 % | 98,5 % | 100,0 % | 100,0 % | 100,0 % |
| … complets | 70,8 % | 67,8 % | 80,8 % | 75,8 % | 77,0 % |
| Toutes salles habillées | 98,2 % | 97,8 % | 99,8 % | 99,8 % | 99,9 % |
| **Ancres atteignables**, médiane | 1022 | 1048 | 1946 | 2797 | 4469 |
| … % des ancres libres, médiane | 98,8 | 98,6 | 99,1 | 99,1 | 99,2 |
| Surface atteignable (% de la carte), médiane | 81,9 | 82,3 | 85,1 | 85,6 | 86,5 |
| Tuiles d'une salle à thème, médiane (p5) | 35 (29) | 35 (29) | 91 (80) | 91 (80) | 145 (113) |
| Capacité d'une salle à thème, médiane (p5) | 5 (3) | 5 (2) | 15 (10) | 14 (9) | 25 (17) |
| **Salles à thème qui accueillent 4 héros** | 83,8 % | 79,5 % | 100,0 % | 100,0 % | 100,0 % |
| **… 4 héros avec chacun un pas libre** | 78,8 % | 76,7 % | 100,0 % | 100,0 % | 100,0 % |
| Salle de départ : 4 héros mobiles | 94,0 % | 98,0 % | 100,0 % | 100,0 % | 100,0 % |
| Salle de l'objectif : 4 héros mobiles | 91,0 % | 96,0 % | 100,0 % | 100,0 % | 100,0 % |
| Positions de chemin à largeur ≥ 4 (tous chemins) | 83,9 % | 93,9 % | 93,6 % | 92,7 % | 92,8 % |
| … à largeur ≥ 5 | 70,3 % | 89,8 % | 88,2 % | 87,4 % | 86,4 % |
| Tuiles de couloir couvertes par un carré libre ≥ 4 | 97,4 % | 98,3 % | 99,2 % | 99,6 % | 99,7 % |
| Goulots d'une voie sur spawn → objectif, moy. ; longueur cumulée moy. | 0,8 ; 2,1 | 0,3 ; 1,0 | 0,6 ; 1,6 | 0,4 ; 1,2 | 0,5 ; 1,2 |
| Goulots d'une voie, tous chemins, moy. | 4,7 | 1,6 | 2,6 | 2,7 | 3,6 |
| 2 héros : moy. qui atteignent l'objectif ; cartes où tous passent | 1,99 ; 99,0 % | 1,99 ; 99,0 % | 2,00 ; 100,0 % | 2,00 ; 100,0 % | 2,00 ; 100,0 % |
| 3 héros : moy. qui atteignent l'objectif ; cartes où tous passent | 2,85 ; 85,0 % | 2,86 ; 86,0 % | 2,98 ; 98,0 % | 2,95 ; 95,0 % | 2,96 ; 96,0 % |
| 4 héros : moy. qui atteignent l'objectif ; cartes où tous passent | 3,40 ; 47,0 % | 3,42 ; 55,0 % | 3,70 ; 71,0 % | 3,66 ; 70,0 % | 3,79 ; 81,0 % |
| **Cartes où UN héros arrêté coupe objectif ou sortie** | 63,0 % | 20,0 % | 8,0 % | 18,0 % | 13,0 % |
| … dont l'objectif coupé | 0,0 % | 2,0 % | 0,0 % | 0,0 % | 0,0 % |
| … dont par un goulot à plus de 3 tuiles d'une sortie | 51,0 % | 19,0 % | 6,0 % | 13,0 % | 10,0 % |
| … positions coupantes par carte, moy. | 5,6 | 1,3 | 0,5 | 0,8 | 0,7 |
| Liberté locale le long de spawn → objectif (ancres à ≤ 5, max 81), moy. | 61,7 | 65,7 | 66,1 | 67,2 | 68,0 |
| Plus grande zone clearance ≥ 4 (tuiles), médiane (p5) | 548 (254) | 799 (395) | 1336 (771) | 2061 (1387) | 2906 (1855) |
| Cartes avec une grande zone ouverte (≥ 64 tuiles) | 100,0 % | 100,0 % | 100,0 % | 100,0 % | 100,0 % |
| Pas de héros spawn → objectif, médiane | 10,5 | 10,5 | 14,5 | 13,5 | 17,5 |
| Pas de héros pour traverser une salle, médiane | 4,0 | 4,0 | 6,0 | 6,0 | 7,5 |
| Pas de héros pour traverser la carte (O → E ; N → S) | 27 ; 15 | 27 ; 15 | 36 ; 20 | 32 ; 32 | 40 ; 40 |

### Couverture de l'habillage par thème

| Salle → thème | `actuel` complète / réduite / nue | `actuelOuvert` complète / réduite / nue | `large` complète / réduite / nue | `carre` complète / réduite / nue | `grandCarre` complète / réduite / nue |
|---|---|---|---|---|---|
| départ → avant-poste | 97,0 % / 2,0 % / 1,0 % | 90,0 % / 6,0 % / 4,0 % | 97,0 % / 2,0 % / 1,0 % | 96,0 % / 3,0 % / 1,0 % | 99,0 % / 0,0 % / 1,0 % |
| atelier (objectif) → village | 67,0 % / 28,0 % / 5,0 % | 55,0 % / 39,0 % / 6,0 % | 70,0 % / 30,0 % / 0,0 % | 43,0 % / 57,0 % / 0,0 % | 47,0 % / 53,0 % / 0,0 % |
| repaire → camp | 68,0 % / 32,0 % / 0,0 % | 66,0 % / 34,0 % / 0,0 % | 79,0 % / 21,0 % / 0,0 % | 87,0 % / 13,0 % / 0,0 % | 84,0 % / 16,0 % / 0,0 % |
| trésor → ruine | 79,0 % / 20,0 % / 1,0 % | 71,0 % / 29,0 % / 0,0 % | 90,0 % / 10,0 % / 0,0 % | 88,0 % / 12,0 % / 0,0 % | 93,0 % / 7,0 % / 0,0 % |
| sanctuaire | 69,0 % / 29,0 % / 2,0 % | 79,0 % / 21,0 % / 0,0 % | 84,0 % / 16,0 % / 0,0 % | 85,0 % / 15,0 % / 0,0 % | 84,0 % / 16,0 % / 0,0 % |
| épicentre → sauvage | 98,0 % / 0,0 % / 2,0 % | 97,0 % / 0,0 % / 3,0 % | 100,0 % / 0,0 % / 0,0 % | 100,0 % / 0,0 % / 0,0 % | 100,0 % / 0,0 % / 0,0 % |
| clairière (salles en surnombre) → sauvage | — | — | — | 99,7 % / 0,0 % / 0,3 % | 100,0 % / 0,0 % / 0,0 % |

## Détail `actuel`

| Mesure (par carte sauf mention) | moyenne | médiane | p5 | p95 |
|---|---|---|---|---|
| **Espace praticable** | | | | |
| Ancres 2×2 atteignables depuis le spawn | 1016 | 1022 | 927 | 1102 |
| … en % des ancres libres de la carte | 98,3 | 98,8 | 95,5 | 99,8 |
| … en % des positions d'ancre ((L−1)×(H−1)) | 66,1 | 66,5 | 60,3 | 71,7 |
| Surface marchable réellement atteignable (% des tuiles marchables) | 92,4 | 92,7 | 88,3 | 95,7 |
| Surface atteignable (% de la carte) | 81,5 | 81,9 | 76,2 | 85,9 |
| **Salles (toutes, par salle)** | | | | |
| Tuiles de la salle | 41 | 35 | 29 | 63 |
| Ancres 2×2 libres entièrement dans la salle (champ final) | 16 | 15 | 6 | 29 |
| Capacité : héros 2×2 posables ensemble (glouton) | 5 | 5 | 3 | 9 |
| **Couloirs et passages** | | | | |
| Longueur spawn → objectif (tuiles) | 23 | 21 | 6 | 44 |
| Largeur libre le long de spawn → objectif (par position) | 6,9 | 7,0 | 3,0 | 11,0 |
| Part de spawn → objectif à largeur ≥ 4 (%) | 92,3 | 95,2 | 75,0 | 100,0 |
| Part de tous les chemins (objectif + sorties) à largeur ≥ 4 (%) | 83,8 | 85,5 | 71,1 | 94,5 |
| Goulots d'une voie sur spawn → objectif (nombre) | 0,8 | 1,0 | 0,0 | 2,0 |
| … longueur cumulée (tuiles) | 2,1 | 1,0 | 0,0 | 7,0 |
| … longueur d'un goulot (par goulot) | 2,7 | 2,0 | 1,0 | 7,0 |
| Goulots d'une voie, tous chemins (nombre) | 4,7 | 5,0 | 2,0 | 7,0 |
| Tuiles de couloir couvertes par un carré libre ≥ 4 (%) | 97,3 | 98,0 | 93,0 | 100,0 |
| **Blocage à plusieurs** | | | | |
| 2 héros partis ensemble du spawn : nombre qui atteint l'objectif, les autres arrêtés | 1,99 | 2,00 | 2,00 | 2,00 |
| 3 héros partis ensemble du spawn : nombre qui atteint l'objectif, les autres arrêtés | 2,85 | 3,00 | 2,00 | 3,00 |
| 4 héros partis ensemble du spawn : nombre qui atteint l'objectif, les autres arrêtés | 3,40 | 3,00 | 2,00 | 4,00 |
| Positions des chemins où UN héros arrêté coupe objectif ou sortie | 5,6 | 3,0 | 0,0 | 19,0 |
| … en % des positions testées | 6,6 | 4,0 | 0,0 | 22,5 |
| … dont positions qui coupent l'objectif | 0,0 | 0,0 | 0,0 | 0,0 |
| … dont positions à plus de 3 tuiles d'une ancre de sortie | 3,9 | 1,0 | 0,0 | 17,0 |
| **Liberté locale** | | | | |
| Ancres atteignables à ≤ 5 tuiles, moyenne le long de spawn → objectif (max 81) | 61,7 | 61,6 | 52,1 | 70,8 |
| Plus grande zone d'ancres de clearance ≥ 4 (ancres) | 267 | 261 | 111 | 436 |
| … surface couverte (tuiles) | 554 | 548 | 254 | 882 |
| **Échelle** | | | | |
| Empreinte du héros / tuiles d'une salle (%) | 10,4 | 11,4 | 6,3 | 13,8 |
| Pas de héros (2 tuiles) pour traverser une salle (diamètre moyen / 2) | 4,2 | 4,0 | 3,5 | 5,0 |
| Pas de héros pour parcourir un couloir (tuiles / largeur / 2) | 6,4 | 6,2 | 1,2 | 13,0 |
| Pas de héros spawn → objectif | 11,7 | 10,5 | 3,0 | 22,0 |
| Pas de héros pour traverser la carte d'ouest en est | 27,0 | 27,0 | 27,0 | 27,0 |

Parts globales :

- salles à thème qui accueillent 4 héros : **83,8 %** ; en laissant à chacun un pas libre : **78,8 %** (600 salles) ;
- toutes salles : 4 héros 83,8 %, 4 héros mobiles 78,8 % (600 salles) ;
- positions de chemin (toutes cartes) à largeur ≥ 4 : spawn → objectif 91,4 %, tous chemins 83,9 % ; à largeur ≥ 5 : 70,3 % ;
- 2 héros : cartes où tous atteignent l'objectif 99,0 % ;
- 3 héros : cartes où tous atteignent l'objectif 85,0 % ;
- 4 héros : cartes où tous atteignent l'objectif 47,0 % ;
- cartes où un seul héros arrêté sur un chemin coupe l'objectif ou une sortie aux autres : **63,0 %** ; l'objectif seul : **0,0 %** ; par un goulot à plus de 3 tuiles d'une ancre de sortie : **51,0 %** ;
- cartes avec une grande zone ouverte (zone de clearance ≥ 4 couvrant ≥ 64 tuiles) : 100,0 %.

| Salle → thème | n | tuiles (méd.) | ancres libres (méd.) | capacité (méd. ; p5) | accueille 4 | 4 avec un pas libre |
|---|---|---|---|---|---|---|
| départ → avant-poste | 100 | 35 | 20 | 6 ; 4 | 95,0 % | 94,0 % |
| atelier (objectif) → village | 100 | 35 | 18 | 5 ; 4 | 100,0 % | 91,0 % |
| repaire → camp | 100 | 35 | 12 | 4 ; 2 | 69,0 % | 62,0 % |
| trésor → ruine | 100 | 35 | 12 | 4 ; 3 | 73,0 % | 65,0 % |
| sanctuaire | 100 | 35 | 13 | 5 ; 3 | 85,0 % | 83,0 % |
| épicentre → sauvage | 100 | 45 | 10 | 5 ; 2 | 81,0 % | 78,0 % |

## Détail `actuelOuvert`

| Mesure (par carte sauf mention) | moyenne | médiane | p5 | p95 |
|---|---|---|---|---|
| **Espace praticable** | | | | |
| Ancres 2×2 atteignables depuis le spawn | 1050 | 1048 | 957 | 1138 |
| … en % des ancres libres de la carte | 98,2 | 98,6 | 94,2 | 99,8 |
| … en % des positions d'ancre ((L−1)×(H−1)) | 68,3 | 68,2 | 62,3 | 74,0 |
| Surface marchable réellement atteignable (% des tuiles marchables) | 92,5 | 93,1 | 87,2 | 95,7 |
| Surface atteignable (% de la carte) | 82,0 | 82,3 | 75,8 | 86,5 |
| **Salles (toutes, par salle)** | | | | |
| Tuiles de la salle | 41 | 35 | 29 | 63 |
| Ancres 2×2 libres entièrement dans la salle (champ final) | 16 | 16 | 5 | 29 |
| Capacité : héros 2×2 posables ensemble (glouton) | 5 | 5 | 2 | 9 |
| **Couloirs et passages** | | | | |
| Longueur spawn → objectif (tuiles) | 23 | 21 | 7 | 44 |
| Largeur libre le long de spawn → objectif (par position) | 8,2 | 8,0 | 4,0 | 13,0 |
| Part de spawn → objectif à largeur ≥ 4 (%) | 96,8 | 100,0 | 85,7 | 100,0 |
| Part de tous les chemins (objectif + sorties) à largeur ≥ 4 (%) | 93,8 | 95,4 | 79,7 | 100,0 |
| Goulots d'une voie sur spawn → objectif (nombre) | 0,3 | 0,0 | 0,0 | 1,0 |
| … longueur cumulée (tuiles) | 1,0 | 0,0 | 0,0 | 6,0 |
| … longueur d'un goulot (par goulot) | 3,3 | 2,0 | 1,0 | 9,0 |
| Goulots d'une voie, tous chemins (nombre) | 1,6 | 2,0 | 0,0 | 4,0 |
| Tuiles de couloir couvertes par un carré libre ≥ 4 (%) | 98,3 | 98,7 | 95,4 | 99,8 |
| **Blocage à plusieurs** | | | | |
| 2 héros partis ensemble du spawn : nombre qui atteint l'objectif, les autres arrêtés | 1,99 | 2,00 | 2,00 | 2,00 |
| 3 héros partis ensemble du spawn : nombre qui atteint l'objectif, les autres arrêtés | 2,86 | 3,00 | 2,00 | 3,00 |
| 4 héros partis ensemble du spawn : nombre qui atteint l'objectif, les autres arrêtés | 3,42 | 4,00 | 2,00 | 4,00 |
| Positions des chemins où UN héros arrêté coupe objectif ou sortie | 1,3 | 0,0 | 0,0 | 7,0 |
| … en % des positions testées | 1,8 | 0,0 | 0,0 | 10,3 |
| … dont positions qui coupent l'objectif | 0,0 | 0,0 | 0,0 | 0,0 |
| … dont positions à plus de 3 tuiles d'une ancre de sortie | 1,0 | 0,0 | 0,0 | 7,0 |
| **Liberté locale** | | | | |
| Ancres atteignables à ≤ 5 tuiles, moyenne le long de spawn → objectif (max 81) | 65,7 | 65,5 | 56,3 | 76,5 |
| Plus grande zone d'ancres de clearance ≥ 4 (ancres) | 408 | 421 | 193 | 593 |
| … surface couverte (tuiles) | 771 | 799 | 395 | 1070 |
| **Échelle** | | | | |
| Empreinte du héros / tuiles d'une salle (%) | 10,4 | 11,4 | 6,3 | 13,8 |
| Pas de héros (2 tuiles) pour traverser une salle (diamètre moyen / 2) | 4,2 | 4,0 | 3,5 | 5,0 |
| Pas de héros pour parcourir un couloir (tuiles / largeur / 2) | 6,7 | 6,4 | 1,5 | 13,5 |
| Pas de héros spawn → objectif | 11,7 | 10,5 | 3,5 | 22,0 |
| Pas de héros pour traverser la carte d'ouest en est | 27,0 | 27,0 | 27,0 | 27,0 |

Parts globales :

- salles à thème qui accueillent 4 héros : **79,5 %** ; en laissant à chacun un pas libre : **76,7 %** (600 salles) ;
- toutes salles : 4 héros 79,5 %, 4 héros mobiles 76,7 % (600 salles) ;
- positions de chemin (toutes cartes) à largeur ≥ 4 : spawn → objectif 95,9 %, tous chemins 93,9 % ; à largeur ≥ 5 : 89,8 % ;
- 2 héros : cartes où tous atteignent l'objectif 99,0 % ;
- 3 héros : cartes où tous atteignent l'objectif 86,0 % ;
- 4 héros : cartes où tous atteignent l'objectif 55,0 % ;
- cartes où un seul héros arrêté sur un chemin coupe l'objectif ou une sortie aux autres : **20,0 %** ; l'objectif seul : **2,0 %** ; par un goulot à plus de 3 tuiles d'une ancre de sortie : **19,0 %** ;
- cartes avec une grande zone ouverte (zone de clearance ≥ 4 couvrant ≥ 64 tuiles) : 100,0 %.

| Salle → thème | n | tuiles (méd.) | ancres libres (méd.) | capacité (méd. ; p5) | accueille 4 | 4 avec un pas libre |
|---|---|---|---|---|---|---|
| départ → avant-poste | 100 | 35 | 20 | 6 ; 4 | 98,0 % | 98,0 % |
| atelier (objectif) → village | 100 | 35 | 19 | 5 ; 4 | 100,0 % | 96,0 % |
| repaire → camp | 100 | 35 | 10 | 4 ; 2 | 59,0 % | 55,0 % |
| trésor → ruine | 100 | 35 | 12 | 5 ; 3 | 73,0 % | 69,0 % |
| sanctuaire | 100 | 35 | 13 | 5 ; 3 | 73,0 % | 68,0 % |
| épicentre → sauvage | 100 | 45 | 11 | 4 ; 2 | 74,0 % | 74,0 % |

## Détail `large`

| Mesure (par carte sauf mention) | moyenne | médiane | p5 | p95 |
|---|---|---|---|---|
| **Espace praticable** | | | | |
| Ancres 2×2 atteignables depuis le spawn | 1936 | 1946 | 1809 | 2041 |
| … en % des ancres libres de la carte | 98,7 | 99,1 | 96,3 | 99,8 |
| … en % des positions d'ancre ((L−1)×(H−1)) | 69,9 | 70,3 | 65,3 | 73,7 |
| Surface marchable réellement atteignable (% des tuiles marchables) | 94,4 | 94,9 | 90,8 | 96,6 |
| Surface atteignable (% de la carte) | 84,4 | 85,1 | 80,1 | 87,5 |
| **Salles (toutes, par salle)** | | | | |
| Tuiles de la salle | 99 | 91 | 80 | 131 |
| Ancres 2×2 libres entièrement dans la salle (champ final) | 53 | 52 | 29 | 79 |
| Capacité : héros 2×2 posables ensemble (glouton) | 16 | 15 | 10 | 22 |
| **Couloirs et passages** | | | | |
| Longueur spawn → objectif (tuiles) | 33 | 29 | 14 | 62 |
| Largeur libre le long de spawn → objectif (par position) | 8,1 | 8,0 | 4,0 | 13,0 |
| Part de spawn → objectif à largeur ≥ 4 (%) | 95,9 | 100,0 | 81,8 | 100,0 |
| Part de tous les chemins (objectif + sorties) à largeur ≥ 4 (%) | 93,6 | 94,3 | 86,6 | 100,0 |
| Goulots d'une voie sur spawn → objectif (nombre) | 0,6 | 0,0 | 0,0 | 2,0 |
| … longueur cumulée (tuiles) | 1,6 | 0,0 | 0,0 | 8,0 |
| … longueur d'un goulot (par goulot) | 2,7 | 2,0 | 1,0 | 6,0 |
| Goulots d'une voie, tous chemins (nombre) | 2,6 | 2,0 | 0,0 | 6,0 |
| Tuiles de couloir couvertes par un carré libre ≥ 4 (%) | 99,2 | 99,5 | 97,4 | 100,0 |
| **Blocage à plusieurs** | | | | |
| 2 héros partis ensemble du spawn : nombre qui atteint l'objectif, les autres arrêtés | 2,00 | 2,00 | 2,00 | 2,00 |
| 3 héros partis ensemble du spawn : nombre qui atteint l'objectif, les autres arrêtés | 2,98 | 3,00 | 3,00 | 3,00 |
| 4 héros partis ensemble du spawn : nombre qui atteint l'objectif, les autres arrêtés | 3,70 | 4,00 | 3,00 | 4,00 |
| Positions des chemins où UN héros arrêté coupe objectif ou sortie | 0,5 | 0,0 | 0,0 | 6,0 |
| … en % des positions testées | 0,5 | 0,0 | 0,0 | 5,6 |
| … dont positions qui coupent l'objectif | 0,0 | 0,0 | 0,0 | 0,0 |
| … dont positions à plus de 3 tuiles d'une ancre de sortie | 0,4 | 0,0 | 0,0 | 2,0 |
| **Liberté locale** | | | | |
| Ancres atteignables à ≤ 5 tuiles, moyenne le long de spawn → objectif (max 81) | 66,1 | 65,8 | 58,2 | 74,2 |
| Plus grande zone d'ancres de clearance ≥ 4 (ancres) | 697 | 696 | 400 | 980 |
| … surface couverte (tuiles) | 1307 | 1336 | 771 | 1810 |
| **Échelle** | | | | |
| Empreinte du héros / tuiles d'une salle (%) | 4,1 | 4,4 | 3,1 | 5,0 |
| Pas de héros (2 tuiles) pour traverser une salle (diamètre moyen / 2) | 6,2 | 6,0 | 5,5 | 7,0 |
| Pas de héros pour parcourir un couloir (tuiles / largeur / 2) | 7,4 | 7,0 | 1,5 | 14,9 |
| Pas de héros spawn → objectif | 16,4 | 14,5 | 7,0 | 31,0 |
| Pas de héros pour traverser la carte d'ouest en est | 36,0 | 36,0 | 36,0 | 36,0 |

Parts globales :

- salles à thème qui accueillent 4 héros : **100,0 %** ; en laissant à chacun un pas libre : **100,0 %** (600 salles) ;
- toutes salles : 4 héros 100,0 %, 4 héros mobiles 100,0 % (600 salles) ;
- positions de chemin (toutes cartes) à largeur ≥ 4 : spawn → objectif 95,4 %, tous chemins 93,6 % ; à largeur ≥ 5 : 88,2 % ;
- 2 héros : cartes où tous atteignent l'objectif 100,0 % ;
- 3 héros : cartes où tous atteignent l'objectif 98,0 % ;
- 4 héros : cartes où tous atteignent l'objectif 71,0 % ;
- cartes où un seul héros arrêté sur un chemin coupe l'objectif ou une sortie aux autres : **8,0 %** ; l'objectif seul : **0,0 %** ; par un goulot à plus de 3 tuiles d'une ancre de sortie : **6,0 %** ;
- cartes avec une grande zone ouverte (zone de clearance ≥ 4 couvrant ≥ 64 tuiles) : 100,0 %.

| Salle → thème | n | tuiles (méd.) | ancres libres (méd.) | capacité (méd. ; p5) | accueille 4 | 4 avec un pas libre |
|---|---|---|---|---|---|---|
| départ → avant-poste | 100 | 91 | 63 | 17 ; 14 | 100,0 % | 100,0 % |
| atelier (objectif) → village | 100 | 91 | 49 | 15 ; 11 | 100,0 % | 100,0 % |
| repaire → camp | 100 | 91 | 45 | 14 ; 8 | 100,0 % | 100,0 % |
| trésor → ruine | 100 | 91 | 47 | 14 ; 10 | 100,0 % | 100,0 % |
| sanctuaire | 100 | 91 | 53 | 16 ; 10 | 100,0 % | 100,0 % |
| épicentre → sauvage | 100 | 109 | 48 | 16 ; 10 | 100,0 % | 100,0 % |

## Détail `carre`

| Mesure (par carte sauf mention) | moyenne | médiane | p5 | p95 |
|---|---|---|---|---|
| **Espace praticable** | | | | |
| Ancres 2×2 atteignables depuis le spawn | 2806 | 2797 | 2648 | 2948 |
| … en % des ancres libres de la carte | 98,7 | 99,1 | 97,1 | 99,8 |
| … en % des positions d'ancre ((L−1)×(H−1)) | 70,7 | 70,5 | 66,7 | 74,3 |
| Surface marchable réellement atteignable (% des tuiles marchables) | 94,6 | 95,0 | 91,1 | 96,8 |
| Surface atteignable (% de la carte) | 85,2 | 85,6 | 80,7 | 88,5 |
| **Salles (toutes, par salle)** | | | | |
| Tuiles de la salle | 92 | 91 | 80 | 113 |
| Ancres 2×2 libres entièrement dans la salle (champ final) | 46 | 45 | 27 | 66 |
| Capacité : héros 2×2 posables ensemble (glouton) | 14 | 14 | 9 | 20 |
| **Couloirs et passages** | | | | |
| Longueur spawn → objectif (tuiles) | 27 | 27 | 11 | 45 |
| Largeur libre le long de spawn → objectif (par position) | 8,6 | 8,0 | 4,0 | 14,0 |
| Part de spawn → objectif à largeur ≥ 4 (%) | 96,3 | 100,0 | 78,4 | 100,0 |
| Part de tous les chemins (objectif + sorties) à largeur ≥ 4 (%) | 92,8 | 92,8 | 84,6 | 100,0 |
| Goulots d'une voie sur spawn → objectif (nombre) | 0,4 | 0,0 | 0,0 | 1,0 |
| … longueur cumulée (tuiles) | 1,2 | 0,0 | 0,0 | 6,0 |
| … longueur d'un goulot (par goulot) | 3,2 | 2,0 | 1,0 | 8,0 |
| Goulots d'une voie, tous chemins (nombre) | 2,7 | 2,0 | 0,0 | 5,0 |
| Tuiles de couloir couvertes par un carré libre ≥ 4 (%) | 99,6 | 99,7 | 98,8 | 100,0 |
| **Blocage à plusieurs** | | | | |
| 2 héros partis ensemble du spawn : nombre qui atteint l'objectif, les autres arrêtés | 2,00 | 2,00 | 2,00 | 2,00 |
| 3 héros partis ensemble du spawn : nombre qui atteint l'objectif, les autres arrêtés | 2,95 | 3,00 | 3,00 | 3,00 |
| 4 héros partis ensemble du spawn : nombre qui atteint l'objectif, les autres arrêtés | 3,66 | 4,00 | 3,00 | 4,00 |
| Positions des chemins où UN héros arrêté coupe objectif ou sortie | 0,8 | 0,0 | 0,0 | 7,0 |
| … en % des positions testées | 0,8 | 0,0 | 0,0 | 6,3 |
| … dont positions qui coupent l'objectif | 0,0 | 0,0 | 0,0 | 0,0 |
| … dont positions à plus de 3 tuiles d'une ancre de sortie | 0,5 | 0,0 | 0,0 | 4,0 |
| **Liberté locale** | | | | |
| Ancres atteignables à ≤ 5 tuiles, moyenne le long de spawn → objectif (max 81) | 67,2 | 67,4 | 57,7 | 76,3 |
| Plus grande zone d'ancres de clearance ≥ 4 (ancres) | 1109 | 1136 | 760 | 1381 |
| … surface couverte (tuiles) | 2016 | 2061 | 1387 | 2505 |
| **Échelle** | | | | |
| Empreinte du héros / tuiles d'une salle (%) | 4,4 | 4,4 | 3,5 | 5,0 |
| Pas de héros (2 tuiles) pour traverser une salle (diamètre moyen / 2) | 6,0 | 6,0 | 5,5 | 6,5 |
| Pas de héros pour parcourir un couloir (tuiles / largeur / 2) | 7,6 | 7,0 | 1,5 | 15,7 |
| Pas de héros spawn → objectif | 13,4 | 13,5 | 5,5 | 22,5 |
| Pas de héros pour traverser la carte d'ouest en est | 32,0 | 32,0 | 32,0 | 32,0 |

Parts globales :

- salles à thème qui accueillent 4 héros : **100,0 %** ; en laissant à chacun un pas libre : **100,0 %** (600 salles) ;
- toutes salles : 4 héros 100,0 %, 4 héros mobiles 100,0 % (900 salles) ;
- positions de chemin (toutes cartes) à largeur ≥ 4 : spawn → objectif 95,7 %, tous chemins 92,7 % ; à largeur ≥ 5 : 87,4 % ;
- 2 héros : cartes où tous atteignent l'objectif 100,0 % ;
- 3 héros : cartes où tous atteignent l'objectif 95,0 % ;
- 4 héros : cartes où tous atteignent l'objectif 70,0 % ;
- cartes où un seul héros arrêté sur un chemin coupe l'objectif ou une sortie aux autres : **18,0 %** ; l'objectif seul : **0,0 %** ; par un goulot à plus de 3 tuiles d'une ancre de sortie : **13,0 %** ;
- cartes avec une grande zone ouverte (zone de clearance ≥ 4 couvrant ≥ 64 tuiles) : 100,0 %.

| Salle → thème | n | tuiles (méd.) | ancres libres (méd.) | capacité (méd. ; p5) | accueille 4 | 4 avec un pas libre |
|---|---|---|---|---|---|---|
| départ → avant-poste | 100 | 91 | 58 | 16 ; 13 | 100,0 % | 100,0 % |
| atelier (objectif) → village | 100 | 91 | 49 | 14 ; 10 | 100,0 % | 100,0 % |
| repaire → camp | 100 | 91 | 41 | 13 ; 8 | 100,0 % | 100,0 % |
| trésor → ruine | 100 | 91 | 42 | 14 ; 10 | 100,0 % | 100,0 % |
| sanctuaire | 100 | 91 | 46 | 15 ; 10 | 100,0 % | 100,0 % |
| épicentre → sauvage | 100 | 91 | 42 | 14 ; 9 | 100,0 % | 100,0 % |
| clairière (salles en surnombre) → sauvage | 300 | 91 | 42 | 13 ; 9 | 100,0 % | 100,0 % |

## Détail `grandCarre`

| Mesure (par carte sauf mention) | moyenne | médiane | p5 | p95 |
|---|---|---|---|---|
| **Espace praticable** | | | | |
| Ancres 2×2 atteignables depuis le spawn | 4465 | 4469 | 4272 | 4657 |
| … en % des ancres libres de la carte | 98,9 | 99,2 | 97,3 | 99,8 |
| … en % des positions d'ancre ((L−1)×(H−1)) | 71,5 | 71,6 | 68,5 | 74,6 |
| Surface marchable réellement atteignable (% des tuiles marchables) | 95,3 | 95,5 | 92,5 | 97,1 |
| Surface atteignable (% de la carte) | 86,3 | 86,5 | 83,0 | 88,9 |
| **Salles (toutes, par salle)** | | | | |
| Tuiles de la salle | 148 | 145 | 113 | 197 |
| Ancres 2×2 libres entièrement dans la salle (champ final) | 86 | 85 | 53 | 124 |
| Capacité : héros 2×2 posables ensemble (glouton) | 25 | 25 | 17 | 35 |
| **Couloirs et passages** | | | | |
| Longueur spawn → objectif (tuiles) | 35 | 35 | 15 | 58 |
| Largeur libre le long de spawn → objectif (par position) | 8,7 | 8,0 | 4,0 | 13,0 |
| Part de spawn → objectif à largeur ≥ 4 (%) | 97,3 | 100,0 | 87,7 | 100,0 |
| Part de tous les chemins (objectif + sorties) à largeur ≥ 4 (%) | 93,1 | 93,8 | 84,2 | 98,8 |
| Goulots d'une voie sur spawn → objectif (nombre) | 0,5 | 0,0 | 0,0 | 2,0 |
| … longueur cumulée (tuiles) | 1,2 | 0,0 | 0,0 | 5,0 |
| … longueur d'un goulot (par goulot) | 2,7 | 2,0 | 1,0 | 7,0 |
| Goulots d'une voie, tous chemins (nombre) | 3,6 | 3,0 | 1,0 | 7,0 |
| Tuiles de couloir couvertes par un carré libre ≥ 4 (%) | 99,7 | 99,8 | 99,3 | 100,0 |
| **Blocage à plusieurs** | | | | |
| 2 héros partis ensemble du spawn : nombre qui atteint l'objectif, les autres arrêtés | 2,00 | 2,00 | 2,00 | 2,00 |
| 3 héros partis ensemble du spawn : nombre qui atteint l'objectif, les autres arrêtés | 2,96 | 3,00 | 3,00 | 3,00 |
| 4 héros partis ensemble du spawn : nombre qui atteint l'objectif, les autres arrêtés | 3,79 | 4,00 | 3,00 | 4,00 |
| Positions des chemins où UN héros arrêté coupe objectif ou sortie | 0,7 | 0,0 | 0,0 | 5,0 |
| … en % des positions testées | 0,6 | 0,0 | 0,0 | 4,2 |
| … dont positions qui coupent l'objectif | 0,0 | 0,0 | 0,0 | 0,0 |
| … dont positions à plus de 3 tuiles d'une ancre de sortie | 0,5 | 0,0 | 0,0 | 4,0 |
| **Liberté locale** | | | | |
| Ancres atteignables à ≤ 5 tuiles, moyenne le long de spawn → objectif (max 81) | 68,0 | 67,8 | 59,7 | 75,6 |
| Plus grande zone d'ancres de clearance ≥ 4 (ancres) | 1595 | 1627 | 969 | 2119 |
| … surface couverte (tuiles) | 2902 | 2906 | 1855 | 3813 |
| **Échelle** | | | | |
| Empreinte du héros / tuiles d'une salle (%) | 2,8 | 2,8 | 2,0 | 3,5 |
| Pas de héros (2 tuiles) pour traverser une salle (diamètre moyen / 2) | 7,4 | 7,5 | 6,5 | 8,5 |
| Pas de héros pour parcourir un couloir (tuiles / largeur / 2) | 9,2 | 8,5 | 1,8 | 19,5 |
| Pas de héros spawn → objectif | 17,5 | 17,5 | 7,5 | 29,0 |
| Pas de héros pour traverser la carte d'ouest en est | 40,0 | 40,0 | 40,0 | 40,0 |

Parts globales :

- salles à thème qui accueillent 4 héros : **100,0 %** ; en laissant à chacun un pas libre : **100,0 %** (600 salles) ;
- toutes salles : 4 héros 100,0 %, 4 héros mobiles 100,0 % (900 salles) ;
- positions de chemin (toutes cartes) à largeur ≥ 4 : spawn → objectif 96,6 %, tous chemins 92,8 % ; à largeur ≥ 5 : 86,4 % ;
- 2 héros : cartes où tous atteignent l'objectif 100,0 % ;
- 3 héros : cartes où tous atteignent l'objectif 96,0 % ;
- 4 héros : cartes où tous atteignent l'objectif 81,0 % ;
- cartes où un seul héros arrêté sur un chemin coupe l'objectif ou une sortie aux autres : **13,0 %** ; l'objectif seul : **0,0 %** ; par un goulot à plus de 3 tuiles d'une ancre de sortie : **10,0 %** ;
- cartes avec une grande zone ouverte (zone de clearance ≥ 4 couvrant ≥ 64 tuiles) : 100,0 %.

| Salle → thème | n | tuiles (méd.) | ancres libres (méd.) | capacité (méd. ; p5) | accueille 4 | 4 avec un pas libre |
|---|---|---|---|---|---|---|
| départ → avant-poste | 100 | 145 | 99 | 27 ; 20 | 100,0 % | 100,0 % |
| atelier (objectif) → village | 100 | 145 | 86 | 24 ; 17 | 100,0 % | 100,0 % |
| repaire → camp | 100 | 145 | 83 | 25 ; 16 | 100,0 % | 100,0 % |
| trésor → ruine | 100 | 145 | 83 | 25 ; 17 | 100,0 % | 100,0 % |
| sanctuaire | 100 | 145 | 92 | 26 ; 19 | 100,0 % | 100,0 % |
| épicentre → sauvage | 100 | 145 | 78 | 24 ; 16 | 100,0 % | 100,0 % |
| clairière (salles en surnombre) → sauvage | 300 | 145 | 82 | 24 ; 17 | 100,0 % | 100,0 % |

Durée de la sonde : 57,8 s (Node v26.9.0, darwin/arm64 ; temps de génération pris sans contrôle de la charge).

## Lecture

> Rédigée à la main sur le tirage ci-dessus (s0…s99 par préréglage, sous une charge machine basse). Les mesures sont déterministes ; les temps de génération varient d'un passage à l'autre. Conservée par la sonde quand on la relance.

### Objectifs de conception des plateaux agrandis (`large`, `carre`, `grandCarre`)

| Objectif | Résultat | Atteint ? |
|---|---|---|
| Chaque salle à thème accueille 4 héros avec de la marge | 100 % des salles à thème, 4 héros mobiles compris ; capacité p5 de 10 / 9 / 17 (actuel : 3) | oui |
| Tout couloir permet à deux héros de se croiser (largeur ≥ 5) | couloirs gravés sur 5 tuiles (7 en plaine) ; 99,2 à 99,7 % des tuiles de couloir couvertes par un carré libre ≥ 4. Le long des chemins, 86 à 88 % des positions ont une largeur ≥ 5 : les points étroits restants sont dans le relief naturel ou au bord des salles habillées, pas dans les couloirs. Il reste 2,6 à 3,6 goulots d'une voie par carte, sur tous les chemins. | oui pour les couloirs, pas pour tout chemin |
| Au moins une grande zone ouverte par carte | 100 %, mais le critère (≥ 64 tuiles de clearance ≥ 4) est déjà rempli par `actuel` : il ne discrimine pas. Plus grande zone, médiane : 548 → 1336 / 2061 / 2906 tuiles. | oui (critère trop lâche) |
| Solution garantie après habillage | 100 % sur 100 graines × 5 préréglages ; garde muette, 0 socket orphelin | oui |
| Couverture d'habillage comparable | thèmes forts habillés 100 % (actuel 98 %), complets 81 / 76 / 77 % (actuel 71 %). Exception : sur les carrés, le village (salle centrale de l'objectif) n'est complet que dans 43 à 47 % des cas (actuel 67 %) ; c'est la salle qui reçoit le plus de couloirs. | oui, sauf le village au centre des carrés |

### Placement sur les plateaux carrés

- **Objectif** : la salle de l'atelier (objectif) est forcée au centre de la grille 3×3. C'est le pivot naturel d'une caméra qui tourne autour du centre, et il est à égale distance des huit salles périphériques.
- **Spawn** : il reste tiré parmi les huit salles périphériques, ce qui garde la variété du tirage des thèmes.
- **Sorties** : la rangée atteignable la plus proche du milieu des bords est et ouest. Elles sont sur le diamètre horizontal, symétriques par rapport au pivot, et un couloir de sortie les relie.
- **Cataclysme** : il est déplacé au centre de la salle « épicentre », qui est périphérique, avec un rayon ×1,25 / ×1,5. Dans un premier essai, il était tiré dans la bande centrale avec un rayon ×1,6 / ×2 : le volcan recouvrait alors l'objectif, constructible sur seulement 60 % des cartes de `grandCarre` (40 graines). Il l'est maintenant sur 94 % / 99 %.

### Ce que montre `actuelOuvert` (54×30, couloirs de 5, couloirs de sortie)

À taille constante, les couloirs de sortie et les couloirs de 5 tuiles règlent l'essentiel des goulots :

- cartes où un héros arrêté coupe une sortie : 63 → 20 % ;
- goulots d'une voie par carte : 4,7 → 1,6 ;
- positions de chemin à largeur ≥ 5 : 70 → 90 %.

Ils ne changent rien à la capacité des salles : 79,5 % des salles à thème accueillent 4 héros (actuel 83,8 %). La capacité baisse même un peu, et le village complet aussi (55 % contre 67 %). La cause n'a pas été analysée : les couloirs ne prennent aucune tuile de salle, mais ils réduisent la couronne où l'habillage s'adosse. **La taille des salles ne se corrige qu'en agrandissant le plateau** : dans une cellule de 16×13 tuiles, une salle ne peut pas grandir.

### Recommandation : `large` (72×40)

1. **Il atteint tous les objectifs** au coût le plus bas des plateaux agrandis :
   - 100 % des salles à thème accueillent 4 héros mobiles ;
   - une sortie n'est coupée par un héros arrêté que sur 8 % des cartes (actuel 63 %) ;
   - les 4 héros quittent ensemble le spawn sur 71 % des cartes (actuel 47 %) ;
   - l'habillage est meilleur : thèmes forts complets à 81 % (actuel 71 %), village complet à 70 %.
2. **Il garde la structure** : même rapport d'écran 16:9, même grille de 6 salles toutes thématiques, même logique de thèmes. Ce n'est qu'une mise à l'échelle (rayons, couloirs, bande, gouttes, cataclysme), plus les couloirs de sortie.
3. **Le coût reste dans les budgets actuels** :
   - 1,78 × plus de tuiles ;
   - 7 900 triangles de terrain (le test du rendu plafonne à 15 000) ;
   - génération 81 ms en moyenne, 102 ms au p95 (×2) ;
   - semis + poses : 24 800 triangles en moyenne, 38 200 au maximum (plafond 85 000).

   Point dur : jusqu'à **34 maillages sources sur 35** autorisés (actuel : 33).
4. **L'échelle reste jouable** : objectif à 14,5 pas de héros au lieu de 10,5 ; une salle se traverse en 6 pas au lieu de 4.

`carre` (64×64) offre la même liberté pour 1,4 × le coût de `large` : 10 900 triangles de terrain, 117 ms de génération, 300 instances de semis. Il ajoute trois clairières sans thème par carte, et son village central est moins souvent complet. Il ne vaut que si la caméra tournante autour du centre est retenue. `grandCarre` (80×80) mesure le mieux sur le blocage à 4 (81 %), mais il dépasse déjà le plafond de triangles du terrain testé par le rendu (16 900 en moyenne, contre 15 000). Il coûte 192 ms de génération et 481 instances de semis, et l'objectif est à 17,5 pas : on marche beaucoup pour peu de gain.

**Un premier pas indépendant de la taille** : les couloirs de sortie (`exitCorridors`, avec `exitRows: 'middle'`) font l'essentiel du gain sur les goulots, même à 54×30. On peut les adopter quelle que soit la taille retenue. Attention : ils changent les cartes par défaut, donc il faudra incrémenter `GEN_VERSION`.

### Ce qui me ferait changer d'avis

- **La maquette de caméra** : si la rotation autour du centre est retenue, `carre` devient le bon candidat (objectif au centre, sorties sur le diamètre). Si la caméra suit le héros de près, le rapport 16:9 de `large` perd son intérêt.
- **L'essai TV** : si 8 000 triangles de terrain et 200 instances de semis coûtent trop cher sur la machine de rendu, on reste à 54×30 avec `actuelOuvert`. Les salles restent alors trop petites à 4 joueurs dans un cas sur cinq.
- **Le budget de maillages sources** : `large` monte à 34 sur 35. Un kit plus varié l'obligera à réduire le semis, comme `semisAllowance` le fait déjà.
- **Une capture côte à côte** des quatre plateaux sur des graines choisies d'avance (règle du REX) : la décision de taille est aussi visuelle, et rien ici ne la remplace. Les chiffres disent seulement qu'à 72×40 la place ne manque plus.
- **Un essai de jeu à 4** qui montrerait que le blocage vient du spawn serré (les héros sont posés collés autour du spawn) plutôt que du plateau. Dans ce cas, écarter les points d'apparition suffirait pour cette mesure-là.
