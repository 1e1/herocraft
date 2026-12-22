# Reprise du générateur d'architecture (72×40 avec eau) — mesures murs-avant / murs-apres

> Généré par `npx vite-node tools/probes/reprise-architecture-72x40.ts tableau murs-avant murs-apres`. Temps : machine partagée, indicatifs.

### Échantillon A (graines des tests : s0…s199, s0…s49 × 4 cataclysmes ; liberté sur s0…s199)

| mesure | murs-avant | murs-apres |
|---|---:|---:|
| C1 portes jugées ; largeur moyenne (seuil d'origine ≤ 5) | 484 ; 4,51 | 484 ; 4,51 |
| C1 portes de 3 tuiles ; de plus de 5 tuiles | 55,8 % ; 26,7 % | 55,8 % ; 26,7 % |
| Modules de mur : de 2 tuiles ; de 1 tuile ; part des modules de 2 | 29 ; 11196 ; 0,3 % | 1990 ; 7274 ; 21,5 % |
| Poses par carte ; triangles des poses du kit par carte (moyenne ; max) | 82,3 ; 13359 ; 24095 | 77,4 ; 13120 ; 23173 |
| C1 enceintes complètes bâties ; dont à ≤ 2 ouvertures (nombre) | 177 ; 137 | 177 ; 137 |
| C1 part à ≤ 2 ouvertures (seuil d'origine ≥ 0,55) | 0,774 | 0,774 |
| C1 ouvertures moyennes ; fermeture moyenne (seuil ≥ 0,70) | 2,15 ; 0,810 | 2,15 ; 0,810 |
| Enceintes complètes : full ; reduced ; bare | 177 ; 8 ; 0 | 177 ; 8 ; 0 |
| Enceintes partielles : full ; reduced ; bare | 499 ; 123 ; 0 | 499 ; 123 ; 0 |
| Variantes retenues, graines par défaut : camp.fort / camp.open ; sanctuary.closed / sanctuary.circle | 52 / 148 ; 46 / 154 | 52 / 148 ; 46 / 154 |
| Salles en repli « porte large » | 5 | 5 |
| C2 ancres perdues (total ; max par carte, seuil ≤ 2 %) | 0,12 % ; 1,03 % | 0,11 % ; 0,93 % |
| C3 villages avec bâtiment (seuil ≥ 0,75) | 0,943 (400 villages) | 0,943 (400 villages) |
| C4 tour ou maison 3×3 (seuil ≥ 0,20) | 0,882 | 0,882 |
| C5 enceintes avec > 2 props de nature (seuil 0) | 0 | 0 |
| Budget : maillages max (≤ 35) ; triangles kit + semis max (≤ 45 000) ; moyenne | 31 ; 42207 ; 25991 | 32 ; 42157 ; 25753 |
| Draw calls estimés (1 + sources + gabarits) : max (≤ 60) ; moyenne | 34 ; 29,9 | 35 ; 30,8 |
| Solutions cassées (objectif, sorties, salles, audit, afterDressing) | 0 | 0 |
| `navRepairs.afterDressing` non vide | 0 | 0 |
| Liberté : salles à thème qui tiennent 4 héros mobiles | 100,0 % | 100,0 % |
| Liberté : cartes où les 4 héros passent | 86,0 % | 86,0 % |
| Liberté : cartes où un héros arrêté coupe une sortie ou l'objectif | 12,5 % | 12,5 % |
| Refus du moteur (graines par défaut) : pocket ; detour ; relief ; overlap ; occlusion ; reserved ; support | 1010 ; 0 ; 2017 ; 146 ; 0 ; 0 ; 0 | 1057 ; 0 ; 2017 ; 146 ; 0 ; 0 ; 0 |
| Temps de génération, graines par défaut (ms) : moyenne ; p95 | 167,3 ; 232,5 | 180,2 ; 281,3 |

### Échantillon B (vérification croisée : s200…s399, s200…s249 × 4 cataclysmes ; liberté sur s200…s399)

| mesure | murs-avant | murs-apres |
|---|---:|---:|
| C1 portes jugées ; largeur moyenne (seuil d'origine ≤ 5) | 531 ; 4,39 | 531 ; 4,39 |
| C1 portes de 3 tuiles ; de plus de 5 tuiles | 54,0 % ; 19,6 % | 54,0 % ; 19,6 % |
| Modules de mur : de 2 tuiles ; de 1 tuile ; part des modules de 2 | 26 ; 11977 ; 0,2 % | 1999 ; 8033 ; 19,9 % |
| Poses par carte ; triangles des poses du kit par carte (moyenne ; max) | 84,0 ; 13595 ; 27620 | 79,0 ; 13356 ; 26692 |
| C1 enceintes complètes bâties ; dont à ≤ 2 ouvertures (nombre) | 197 ; 144 | 197 ; 144 |
| C1 part à ≤ 2 ouvertures (seuil d'origine ≥ 0,55) | 0,731 | 0,731 |
| C1 ouvertures moyennes ; fermeture moyenne (seuil ≥ 0,70) | 2,28 ; 0,810 | 2,28 ; 0,810 |
| Enceintes complètes : full ; reduced ; bare | 197 ; 21 ; 0 | 197 ; 21 ; 0 |
| Enceintes partielles : full ; reduced ; bare | 505 ; 126 ; 0 | 505 ; 126 ; 0 |
| Variantes retenues, graines par défaut : camp.fort / camp.open ; sanctuary.closed / sanctuary.circle | 59 / 141 ; 45 / 155 | 59 / 141 ; 45 / 155 |
| Salles en repli « porte large » | 4 | 4 |
| C2 ancres perdues (total ; max par carte, seuil ≤ 2 %) | 0,11 % ; 0,82 % | 0,11 % ; 0,82 % |
| C3 villages avec bâtiment (seuil ≥ 0,75) | 0,953 (400 villages) | 0,953 (400 villages) |
| C4 tour ou maison 3×3 (seuil ≥ 0,20) | 0,900 | 0,900 |
| C5 enceintes avec > 2 props de nature (seuil 0) | 0 | 0 |
| Budget : maillages max (≤ 35) ; triangles kit + semis max (≤ 45 000) ; moyenne | 31 ; 39483 ; 25830 | 33 ; 39383 ; 25591 |
| Draw calls estimés (1 + sources + gabarits) : max (≤ 60) ; moyenne | 34 ; 29,8 | 36 ; 30,6 |
| Solutions cassées (objectif, sorties, salles, audit, afterDressing) | 0 | 0 |
| `navRepairs.afterDressing` non vide | 0 | 0 |
| Liberté : salles à thème qui tiennent 4 héros mobiles | 100,0 % | 100,0 % |
| Liberté : cartes où les 4 héros passent | 83,5 % | 83,5 % |
| Liberté : cartes où un héros arrêté coupe une sortie ou l'objectif | 10,0 % | 10,0 % |
| Refus du moteur (graines par défaut) : pocket ; detour ; relief ; overlap ; occlusion ; reserved ; support | 929 ; 0 ; 1522 ; 132 ; 0 ; 0 ; 0 | 983 ; 0 ; 1522 ; 132 ; 0 ; 0 ; 0 |
| Temps de génération, graines par défaut (ms) : moyenne ; p95 | 163,2 ; 211,7 | 163,4 ; 217,4 |
