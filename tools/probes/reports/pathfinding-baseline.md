# Sonde pathfinding — baseline avant habillage architectural

Héros 2x2, carte 54x30. 600 cartes générées en 4.4 s (7.4 ms/carte).

## P1 — Accessibilité actuelle (héros 2x2)

But « sortie » = toute ancre 2x2 de clearance ≥ 2 à distance de Tchebychev ≤ 2 de la tuile de sortie. But « salle » = une ancre de clearance ≥ 2 dont la tuile haut-gauche a ce `roomId`.

| lot | cartes | (a) spawn→objectif | (b) toutes sorties | sorties atteintes | (c) toutes salles | salles atteintes |
|---|---|---|---|---|---|---|
| défaut | 200 | 100.0 % | 81.0 % | 358/400 (89.5 %) | 100.0 % | 1200/1200 (100.0 %) |
| CRATER | 100 | 100.0 % | 79.0 % | 177/200 (88.5 %) | 100.0 % | 600/600 (100.0 %) |
| VOLCANO | 100 | 100.0 % | 74.0 % | 172/200 (86.0 %) | 100.0 % | 600/600 (100.0 %) |
| RIFT | 100 | 100.0 % | 76.0 % | 175/200 (87.5 %) | 100.0 % | 600/600 (100.0 %) |
| NONE | 100 | 100.0 % | 79.0 % | 177/200 (88.5 %) | 100.0 % | 600/600 (100.0 %) |

Nombre de sorties par carte et bords :

| lot | 0 sortie | 1 sortie | 2 sorties | ≥3 | NORTH | EAST | SOUTH | WEST |
|---|---|---|---|---|---|---|---|---|
| défaut | 0 | 0 | 200 | 0 | 0 | 200 | 0 | 200 |
| CRATER | 0 | 0 | 100 | 0 | 0 | 100 | 0 | 100 |
| VOLCANO | 0 | 0 | 100 | 0 | 0 | 100 | 0 | 100 |
| RIFT | 0 | 0 | 100 | 0 | 0 | 100 | 0 | 100 |
| NONE | 0 | 0 | 100 | 0 | 0 | 100 | 0 | 100 |

Échecs (graine:détail) :

- **défaut** — objectif KO : aucun
  - sorties KO : 42 — s0:EAST, s1:WEST, s11:EAST, s11:WEST, s17:EAST, s17:WEST, s25:EAST, s29:EAST, s35:EAST, s38:WEST, s40:WEST, s41:WEST, s44:EAST, s44:WEST, s48:EAST, s55:EAST, s59:EAST, s64:WEST, s71:WEST, s74:EAST, s74:WEST, s77:EAST, s83:WEST, s88:EAST, s105:EAST, s106:EAST, s116:EAST, s122:WEST, s123:EAST, s125:EAST, s129:WEST, s141:EAST, s149:EAST, s152:WEST, s154:WEST, s157:EAST, s162:WEST, s163:EAST, s173:WEST, s174:WEST, s176:EAST, s186:EAST
  - salles KO : aucun
- **CRATER** — objectif KO : aucun
  - sorties KO : 23 — s10:WEST, s16:EAST, s17:EAST, s18:EAST, s21:WEST, s23:WEST, s25:EAST, s30:WEST, s31:EAST, s35:EAST, s38:EAST, s38:WEST, s44:EAST, s53:EAST, s60:WEST, s64:WEST, s74:EAST, s74:WEST, s80:EAST, s82:EAST, s84:EAST, s88:EAST, s95:WEST
  - salles KO : aucun
- **VOLCANO** — objectif KO : aucun
  - sorties KO : 28 — s2:EAST, s3:EAST, s6:EAST, s12:WEST, s16:EAST, s17:EAST, s17:WEST, s21:WEST, s24:EAST, s25:EAST, s27:EAST, s30:EAST, s31:EAST, s35:EAST, s37:EAST, s43:WEST, s48:EAST, s54:EAST, s55:EAST, s64:WEST, s71:WEST, s77:EAST, s82:EAST, s84:WEST, s86:EAST, s88:EAST, s97:EAST, s97:WEST
  - salles KO : aucun
- **RIFT** — objectif KO : aucun
  - sorties KO : 25 — s11:EAST, s14:EAST, s17:EAST, s25:EAST, s29:EAST, s30:EAST, s31:EAST, s33:WEST, s35:WEST, s38:WEST, s39:WEST, s40:WEST, s41:WEST, s43:EAST, s44:WEST, s48:EAST, s55:EAST, s58:EAST, s58:WEST, s82:EAST, s86:EAST, s88:EAST, s91:EAST, s97:WEST, s98:EAST
  - salles KO : aucun
- **NONE** — objectif KO : aucun
  - sorties KO : 23 — s6:EAST, s12:WEST, s14:EAST, s17:EAST, s23:EAST, s25:EAST, s30:EAST, s35:EAST, s38:WEST, s40:WEST, s43:WEST, s44:EAST, s54:EAST, s59:EAST, s60:WEST, s63:EAST, s64:WEST, s74:EAST, s74:WEST, s82:EAST, s83:EAST, s83:WEST, s88:EAST
  - salles KO : aucun

## P2 — Criticité de la solution (200 graines par défaut)

Longueur = nombre d'ancres du chemin A* (coût A* entre parenthèses pour l'objectif). Largeur = min sur le chemin du max de clearance dans un rayon 1 (Tchebychev) autour de l'ancre ; la clearance est le côté du plus grand carré libre, donc « 2 » = goulet tout juste au gabarit du héros.

| mesure | moyenne | p95 | max | min |
|---|---|---|---|---|
| longueur spawn→objectif (ancres) | 32.3 | 41 | 49 | 20 |
| coût A* spawn→objectif | 34.2 | 45.2 | 52.2 | 20.9 |
| largeur min spawn→objectif | 2.88 | 4 | 4 | 2 |
| longueur spawn→sortie (358 chemins) | 27.9 | 48 | 64 | 4 |
| largeur min spawn→sortie | 2.83 | 4 | 8 | 2 |
| tuiles critiques / carte (objectif ∪ sorties) | 5.0 | 18 | 39 | 0 |
| … dont critiques pour l'objectif | 0.2 | 0 | 10 | 0 |
| … dont critiques pour ≥1 sortie | 5.0 | 18 | 39 | 0 |

Histogramme largeur min spawn→objectif : 2 → 35 cartes ; 3 → 154 cartes ; 4 → 11 cartes

Distribution des tuiles critiques par carte : [0–0] 92 ; [1–4] 27 ; [5–9] 37 ; [10–19] 38 ; [20–49] 6 ; [50+] 0

| localisation des tuiles critiques | nombre | part |
|---|---|---|
| total | 998 | 100 % |
| dans une salle (roomId défini) | 63 | 6.3 % |
| hors salle (couloir / sauvage) | 935 | 93.7 % |
| marquées isChokePoint | 2 | 0.2 % |
| à ≤ 2 tuiles du bord de carte | 631 | 63.2 % |

Cartes avec ≥ 1 tuile critique : 54.0 %. Tuiles isChokePoint sur l'ensemble des cartes : 1600. Empreinte 2x2 du spawn exclue (trivialement critique). Temps P2 : 5.5 s.

## P3 — Habillage naïf vs squelette réservé vs transactionnel (200 graines par défaut)

Tuiles éligibles : marchables, `fluid = NONE`, pas de gué, sans prop, hors empreinte 2x2 du spawn et 3x3 de l'objectif. Même ordre de tirage seedé pour les trois stratégies ; on avance dans la liste jusqu'à avoir posé la charge (les stratégies filtrantes consomment donc plus de tirages). « refusés » = objets écartés (réservation) ou annulés (transaction) / objets tentés. Mur : toutes les tuiles marchables du périmètre du rectangle englobant de la salle de l'objectif, sauf la porte (position seedée, peut chevaucher un coin). Ratio de chemin = coût A* après / avant, calculé seulement si l'objectif reste atteignable. Temps = pose + validations + bilan (A*, poches), + calcul du squelette pour la stratégie réservée.

| charge | stratégie | objectif cassé | ≥1 sortie cassée | refusés | objets posés / carte | cartes sous-chargées | ratio chemin moy. | ratio p95 | ratio max | poches moy. | ms/carte moy. | ms p95 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1x1 × 10 | naïf | 0.0 % | 3.0 % | 0.0 % | 10.0 | 0 | 1.015 | 1.092 | 1.57 | 0.63 | 0.70 | 1.14 |
| 1x1 × 10 | squelette réservé | 0.0 % | 0.0 % | 15.9 % | 10.0 | 0 | 1.000 | 1.000 | 1.00 | 0.68 | 2.21 | 4.36 |
| 1x1 × 10 | transactionnel | 0.0 % | 0.0 % | 0.3 % | 10.0 | 0 | 1.015 | 1.092 | 1.57 | 0.59 | 2.24 | 3.64 |
| 1x1 × 20 | naïf | 2.0 % | 10.5 % | 0.0 % | 20.0 | 0 | 1.025 | 1.113 | 1.28 | 1.56 | 0.61 | 1.05 |
| 1x1 × 20 | squelette réservé | 0.0 % | 0.0 % | 17.5 % | 20.0 | 0 | 1.000 | 1.000 | 1.00 | 1.59 | 2.14 | 4.09 |
| 1x1 × 20 | transactionnel | 0.0 % | 0.0 % | 0.6 % | 20.0 | 0 | 1.026 | 1.113 | 1.28 | 1.44 | 4.14 | 6.16 |
| 1x1 × 40 | naïf | 3.5 % | 17.5 % | 0.0 % | 40.0 | 0 | 1.073 | 1.343 | 1.58 | 3.62 | 0.60 | 0.97 |
| 1x1 × 40 | squelette réservé | 0.0 % | 0.0 % | 17.2 % | 40.0 | 0 | 0.999 | 1.000 | 1.00 | 3.75 | 2.17 | 4.50 |
| 1x1 × 40 | transactionnel | 0.0 % | 0.0 % | 0.6 % | 40.0 | 0 | 1.086 | 1.360 | 2.54 | 3.40 | 7.64 | 10.88 |
| 3x3 × 3 | naïf | 0.5 % | 7.5 % | 0.0 % | 3.0 | 0 | 1.023 | 1.148 | 1.56 | 0.58 | 0.61 | 1.06 |
| 3x3 × 3 | squelette réservé | 0.0 % | 0.0 % | 32.6 % | 3.0 | 0 | 1.000 | 1.000 | 1.00 | 0.63 | 2.16 | 4.20 |
| 3x3 × 3 | transactionnel | 0.0 % | 0.0 % | 2.8 % | 3.0 | 0 | 1.023 | 1.140 | 1.56 | 0.51 | 1.14 | 1.63 |
| 3x3 × 6 | naïf | 2.5 % | 13.5 % | 0.0 % | 6.0 | 0 | 1.058 | 1.229 | 1.60 | 1.29 | 0.70 | 1.11 |
| 3x3 × 6 | squelette réservé | 0.0 % | 0.0 % | 31.6 % | 6.0 | 0 | 0.999 | 1.000 | 1.00 | 1.47 | 2.15 | 3.90 |
| 3x3 × 6 | transactionnel | 0.0 % | 0.0 % | 2.7 % | 6.0 | 0 | 1.063 | 1.229 | 1.83 | 1.20 | 1.62 | 2.60 |
| mur, porte 1 | naïf | 100.0 % | 24.5 % | 0.0 % | 26.1 | 0 | — | — | — | 1.68 | 0.34 | 0.51 |
| mur, porte 1 | squelette réservé | 0.0 % | 0.0 % | 36.5 % | 16.6 | 200 | 1.000 | 1.000 | 1.00 | 0.40 | 2.18 | 4.56 |
| mur, porte 1 | transactionnel | 0.0 % | 0.0 % | 9.1 % | 23.7 | 200 | 1.263 | 1.848 | 3.16 | 0.50 | 5.15 | 8.32 |
| mur, porte 2 | naïf | 63.5 % | 24.5 % | 0.0 % | 25.2 | 0 | 1.211 | 1.828 | 1.97 | 1.29 | 0.53 | 1.32 |
| mur, porte 2 | squelette réservé | 0.0 % | 0.0 % | 36.7 % | 16.0 | 200 | 1.000 | 1.000 | 1.00 | 0.39 | 2.20 | 4.48 |
| mur, porte 2 | transactionnel | 0.0 % | 0.0 % | 6.7 % | 23.5 | 140 | 1.226 | 1.828 | 2.62 | 0.49 | 4.95 | 8.14 |
| mur, porte 3 | naïf | 44.0 % | 24.0 % | 0.0 % | 24.3 | 0 | 1.295 | 1.955 | 3.21 | 1.03 | 0.67 | 1.39 |
| mur, porte 3 | squelette réservé | 0.0 % | 0.0 % | 36.6 % | 15.4 | 200 | 1.000 | 1.000 | 1.00 | 0.35 | 2.16 | 3.95 |
| mur, porte 3 | transactionnel | 0.0 % | 0.0 % | 5.3 % | 23.0 | 110 | 1.280 | 1.910 | 3.21 | 0.44 | 4.89 | 7.86 |

Rectangle de la salle-objectif : périmètre moyen 29.2 tuiles (p95 36) ; spawn situé dans ce rectangle sur 0 cartes. Temps total P3+P4 : 9.9 s.

## P4 — Mur d'enceinte + porte : le héros 2x2 passe-t-il ? (200 graines)

« porte tirée » = la porte seedée de P3 (stratégie naïve ; tuiles de porte pas forcément marchables). « exhaustif » = toutes les positions de porte le long du périmètre dont toutes les tuiles sont marchables ; « droite » = porte sur un seul côté, « coin » = la porte inclut une tuile de coin (donc tourne en L pour w ≥ 2).

| largeur porte | porte tirée : passe | ≥1 position passe | ≥1 position droite passe | ≥1 position coin passe | part positions droites passantes (moy./carte) | part positions coin passantes (moy./carte) | positions droites / coin testées |
|---|---|---|---|---|---|---|---|
| 1 | 0.0 % | 0.0 % | 0.0 % | 0.0 % | 0.0 % | 0.0 % | 4682 / 725 |
| 2 | 36.5 % | 100.0 % | 100.0 % | 3.5 % | 61.7 % | 0.7 % | 3698 / 1340 |
| 3 | 56.0 % | 100.0 % | 100.0 % | 96.5 % | 70.7 % | 51.2 % | 2835 / 1877 |

