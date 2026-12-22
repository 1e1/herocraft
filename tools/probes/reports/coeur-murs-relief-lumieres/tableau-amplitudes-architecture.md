# Reprise du générateur d'architecture (72×40 avec eau) — mesures murs-apres / haut-x125 / haut-x15

> Généré par `npx vite-node tools/probes/reprise-architecture-72x40.ts tableau murs-apres haut-x125 haut-x15`. Temps : machine partagée, indicatifs.

### Échantillon A (graines des tests : s0…s199, s0…s49 × 4 cataclysmes ; liberté sur s0…s199)

| mesure | murs-apres | haut-x125 | haut-x15 |
|---|---:|---:|---:|
| C1 portes jugées ; largeur moyenne (seuil d'origine ≤ 5) | 484 ; 4,51 | 491 ; 4,49 | 490 ; 4,49 |
| C1 portes de 3 tuiles ; de plus de 5 tuiles | 55,8 % ; 26,7 % | 56,2 % ; 26,1 % | 56,1 % ; 25,7 % |
| Modules de mur : de 2 tuiles ; de 1 tuile ; part des modules de 2 | 1990 ; 7274 ; 21,5 % | 1978 ; 7466 ; 20,9 % | 1916 ; 7644 ; 20,0 % |
| Poses par carte ; triangles des poses du kit par carte (moyenne ; max) | 77,4 ; 13120 ; 23173 | 77,8 ; 13236 ; 24660 | 77,9 ; 13291 ; 24459 |
| C1 enceintes complètes bâties ; dont à ≤ 2 ouvertures (nombre) | 177 ; 137 | 177 ; 138 | 175 ; 134 |
| C1 part à ≤ 2 ouvertures (seuil d'origine ≥ 0,55) | 0,774 | 0,780 | 0,766 |
| C1 ouvertures moyennes ; fermeture moyenne (seuil ≥ 0,70) | 2,15 ; 0,810 | 2,14 ; 0,811 | 2,17 ; 0,809 |
| Enceintes complètes : full ; reduced ; bare | 177 ; 8 ; 0 | 177 ; 8 ; 0 | 175 ; 8 ; 2 |
| Enceintes partielles : full ; reduced ; bare | 499 ; 123 ; 0 | 506 ; 116 ; 0 | 505 ; 117 ; 0 |
| Variantes retenues, graines par défaut : camp.fort / camp.open ; sanctuary.closed / sanctuary.circle | 52 / 148 ; 46 / 154 | 52 / 148 ; 46 / 154 | 52 / 148 ; 46 / 154 |
| Salles en repli « porte large » | 5 | 6 | 6 |
| C2 ancres perdues (total ; max par carte, seuil ≤ 2 %) | 0,11 % ; 0,93 % | 0,11 % ; 0,64 % | 0,11 % ; 0,89 % |
| C3 villages avec bâtiment (seuil ≥ 0,75) | 0,943 (400 villages) | 0,938 (400 villages) | 0,900 (400 villages) |
| C4 tour ou maison 3×3 (seuil ≥ 0,20) | 0,882 | 0,843 | 0,797 |
| C5 enceintes avec > 2 props de nature (seuil 0) | 0 | 0 | 0 |
| Budget : maillages max (≤ 35) ; triangles kit + semis max (≤ 45 000) ; moyenne | 32 ; 42157 ; 25753 | 32 ; 43405 ; 25870 | 32 ; 43702 ; 25954 |
| Draw calls estimés (1 + sources + gabarits) : max (≤ 60) ; moyenne | 35 ; 30,8 | 35 ; 30,7 | 35 ; 30,6 |
| Solutions cassées (objectif, sorties, salles, audit, afterDressing) | 0 | 0 | 0 |
| `navRepairs.afterDressing` non vide | 0 | 0 | 0 |
| Liberté : salles à thème qui tiennent 4 héros mobiles | 100,0 % | 100,0 % | 100,0 % |
| Liberté : cartes où les 4 héros passent | 86,0 % | 86,0 % | 86,0 % |
| Liberté : cartes où un héros arrêté coupe une sortie ou l'objectif | 12,5 % | 12,0 % | 12,0 % |
| Refus du moteur (graines par défaut) : pocket ; detour ; relief ; overlap ; occlusion ; reserved ; support | 1057 ; 0 ; 2017 ; 146 ; 0 ; 0 ; 0 | 992 ; 0 ; 2786 ; 159 ; 0 ; 0 ; 0 | 1026 ; 0 ; 3751 ; 162 ; 0 ; 0 ; 0 |
| Temps de génération, graines par défaut (ms) : moyenne ; p95 | 180,2 ; 281,3 | 250,1 ; 588,6 | 231,2 ; 557,8 |

### Échantillon B (vérification croisée : s200…s399, s200…s249 × 4 cataclysmes ; liberté sur s200…s399)

| mesure | murs-apres | haut-x125 | haut-x15 |
|---|---:|---:|---:|
| C1 portes jugées ; largeur moyenne (seuil d'origine ≤ 5) | 531 ; 4,39 | 534 ; 4,41 | 538 ; 4,41 |
| C1 portes de 3 tuiles ; de plus de 5 tuiles | 54,0 % ; 19,6 % | 53,7 % ; 20,0 % | 54,1 % ; 20,3 % |
| Modules de mur : de 2 tuiles ; de 1 tuile ; part des modules de 2 | 1999 ; 8033 ; 19,9 % | 1979 ; 8222 ; 19,4 % | 1945 ; 8411 ; 18,8 % |
| Poses par carte ; triangles des poses du kit par carte (moyenne ; max) | 79,0 ; 13356 ; 26692 | 79,4 ; 13454 ; 27472 | 79,7 ; 13534 ; 27492 |
| C1 enceintes complètes bâties ; dont à ≤ 2 ouvertures (nombre) | 197 ; 144 | 197 ; 144 | 197 ; 143 |
| C1 part à ≤ 2 ouvertures (seuil d'origine ≥ 0,55) | 0,731 | 0,731 | 0,726 |
| C1 ouvertures moyennes ; fermeture moyenne (seuil ≥ 0,70) | 2,28 ; 0,810 | 2,28 ; 0,809 | 2,29 ; 0,809 |
| Enceintes complètes : full ; reduced ; bare | 197 ; 21 ; 0 | 197 ; 21 ; 0 | 197 ; 21 ; 0 |
| Enceintes partielles : full ; reduced ; bare | 505 ; 126 ; 0 | 508 ; 123 ; 0 | 509 ; 122 ; 0 |
| Variantes retenues, graines par défaut : camp.fort / camp.open ; sanctuary.closed / sanctuary.circle | 59 / 141 ; 45 / 155 | 59 / 141 ; 45 / 155 | 59 / 141 ; 45 / 155 |
| Salles en repli « porte large » | 4 | 5 | 5 |
| C2 ancres perdues (total ; max par carte, seuil ≤ 2 %) | 0,11 % ; 0,82 % | 0,11 % ; 0,82 % | 0,10 % ; 0,82 % |
| C3 villages avec bâtiment (seuil ≥ 0,75) | 0,953 (400 villages) | 0,940 (400 villages) | 0,920 (400 villages) |
| C4 tour ou maison 3×3 (seuil ≥ 0,20) | 0,900 | 0,873 | 0,820 |
| C5 enceintes avec > 2 props de nature (seuil 0) | 0 | 0 | 0 |
| Budget : maillages max (≤ 35) ; triangles kit + semis max (≤ 45 000) ; moyenne | 33 ; 39383 ; 25591 | 33 ; 39383 ; 25698 | 33 ; 39433 ; 25781 |
| Draw calls estimés (1 + sources + gabarits) : max (≤ 60) ; moyenne | 36 ; 30,6 | 36 ; 30,5 | 36 ; 30,5 |
| Solutions cassées (objectif, sorties, salles, audit, afterDressing) | 0 | 0 | 0 |
| `navRepairs.afterDressing` non vide | 0 | 0 | 0 |
| Liberté : salles à thème qui tiennent 4 héros mobiles | 100,0 % | 100,0 % | 100,0 % |
| Liberté : cartes où les 4 héros passent | 83,5 % | 83,5 % | 83,5 % |
| Liberté : cartes où un héros arrêté coupe une sortie ou l'objectif | 10,0 % | 9,5 % | 10,0 % |
| Refus du moteur (graines par défaut) : pocket ; detour ; relief ; overlap ; occlusion ; reserved ; support | 983 ; 0 ; 1522 ; 132 ; 0 ; 0 ; 0 | 1023 ; 0 ; 2260 ; 131 ; 0 ; 0 ; 0 | 1006 ; 0 ; 3130 ; 127 ; 0 ; 0 ; 0 |
| Temps de génération, graines par défaut (ms) : moyenne ; p95 | 163,4 ; 217,4 | 250,2 ; 551,5 | 363,0 ; 828,9 |
