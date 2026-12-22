# Reprise du générateur d'architecture (72×40 avec eau) — mesures apres / fusion-terrasses / fusion-organique

> Généré par `npx vite-node tools/probes/reprise-architecture-72x40.ts tableau apres fusion-terrasses fusion-organique`. Temps : machine partagée, indicatifs.

### Échantillon A (graines des tests : s0…s199, s0…s49 × 4 cataclysmes ; liberté sur s0…s199)

| mesure | apres | fusion-terrasses | fusion-organique |
|---|---:|---:|---:|
| C1 portes jugées ; largeur moyenne (seuil d'origine ≤ 5) | 499 ; 4,60 | 492 ; 4,52 | 484 ; 4,51 |
| C1 portes de 3 tuiles ; de plus de 5 tuiles | 52,1 % ; 29,3 % | 55,1 % ; 27,0 % | 55,8 % ; 26,7 % |
| C1 enceintes complètes bâties ; dont à ≤ 2 ouvertures (nombre) | 171 ; 128 | 177 ; 137 | 177 ; 137 |
| C1 part à ≤ 2 ouvertures (seuil d'origine ≥ 0,55) | 0,749 | 0,774 | 0,774 |
| C1 ouvertures moyennes ; fermeture moyenne (seuil ≥ 0,70) | 2,18 ; 0,807 | 2,15 ; 0,809 | 2,15 ; 0,810 |
| Enceintes complètes : full ; reduced ; bare | 171 ; 14 ; 0 | 177 ; 8 ; 0 | 177 ; 8 ; 0 |
| Enceintes partielles : full ; reduced ; bare | 514 ; 108 ; 0 | 506 ; 116 ; 0 | 499 ; 123 ; 0 |
| Variantes retenues, graines par défaut : camp.fort / camp.open ; sanctuary.closed / sanctuary.circle | 53 / 147 ; 48 / 152 | 52 / 148 ; 46 / 154 | 52 / 148 ; 46 / 154 |
| Salles en repli « porte large » | 14 | 7 | 5 |
| C2 ancres perdues (total ; max par carte, seuil ≤ 2 %) | 0,11 % ; 1,03 % | 0,11 % ; 0,69 % | 0,12 % ; 1,03 % |
| C3 villages avec bâtiment (seuil ≥ 0,75) | 0,953 (400 villages) | 0,950 (400 villages) | 0,943 (400 villages) |
| C4 tour ou maison 3×3 (seuil ≥ 0,20) | 0,902 | 0,907 | 0,882 |
| C5 enceintes avec > 2 props de nature (seuil 0) | 0 | 0 | 0 |
| Budget : maillages max (≤ 35) ; triangles kit + semis max (≤ 45 000) ; moyenne | 34 ; 40395 ; 26903 | 34 ; 45411 ; 26976 | 31 ; 42207 ; 25991 |
| Draw calls estimés (1 + sources + gabarits) : max (≤ 60) ; moyenne | 37 ; 31,4 | 37 ; 31,4 | 34 ; 29,9 |
| Solutions cassées (objectif, sorties, salles, audit, afterDressing) | 0 | 0 | 0 |
| `navRepairs.afterDressing` non vide | 0 | 0 | 0 |
| Liberté : salles à thème qui tiennent 4 héros mobiles | 100,0 % | 100,0 % | 100,0 % |
| Liberté : cartes où les 4 héros passent | 85,5 % | 86,0 % | 86,0 % |
| Liberté : cartes où un héros arrêté coupe une sortie ou l'objectif | 12,0 % | 12,5 % | 12,5 % |
| Refus du moteur (graines par défaut) : pocket ; detour ; relief ; overlap ; occlusion ; reserved ; support | 1000 ; 0 ; 1252 ; 170 ; 0 ; 0 ; 0 | 1060 ; 0 ; 1201 ; 160 ; 0 ; 0 ; 0 | 1010 ; 0 ; 2017 ; 146 ; 0 ; 0 ; 0 |
| Temps de génération, graines par défaut (ms) : moyenne ; p95 | 198,1 ; 376,6 | 104,5 ; 150,4 | 119,5 ; 197,4 |

### Échantillon B (vérification croisée : s200…s399, s200…s249 × 4 cataclysmes ; liberté sur s200…s399)

| mesure | apres | fusion-terrasses | fusion-organique |
|---|---:|---:|---:|
| C1 portes jugées ; largeur moyenne (seuil d'origine ≤ 5) | 493 ; 4,37 | 530 ; 4,40 | 531 ; 4,39 |
| C1 portes de 3 tuiles ; de plus de 5 tuiles | 54,0 % ; 19,7 % | 54,9 % ; 20,0 % | 54,0 % ; 19,6 % |
| C1 enceintes complètes bâties ; dont à ≤ 2 ouvertures (nombre) | 175 ; 128 | 197 ; 146 | 197 ; 144 |
| C1 part à ≤ 2 ouvertures (seuil d'origine ≥ 0,55) | 0,731 | 0,741 | 0,731 |
| C1 ouvertures moyennes ; fermeture moyenne (seuil ≥ 0,70) | 2,23 ; 0,811 | 2,26 ; 0,810 | 2,28 ; 0,810 |
| Enceintes complètes : full ; reduced ; bare | 175 ; 24 ; 0 | 197 ; 21 ; 0 | 197 ; 21 ; 0 |
| Enceintes partielles : full ; reduced ; bare | 531 ; 100 ; 0 | 505 ; 126 ; 0 | 505 ; 126 ; 0 |
| Variantes retenues, graines par défaut : camp.fort / camp.open ; sanctuary.closed / sanctuary.circle | 53 / 147 ; 42 / 158 | 59 / 141 ; 45 / 155 | 59 / 141 ; 45 / 155 |
| Salles en repli « porte large » | 5 | 6 | 4 |
| C2 ancres perdues (total ; max par carte, seuil ≤ 2 %) | 0,11 % ; 1,04 % | 0,10 % ; 0,86 % | 0,11 % ; 0,82 % |
| C3 villages avec bâtiment (seuil ≥ 0,75) | 0,948 (400 villages) | 0,953 (400 villages) | 0,953 (400 villages) |
| C4 tour ou maison 3×3 (seuil ≥ 0,20) | 0,895 | 0,902 | 0,900 |
| C5 enceintes avec > 2 props de nature (seuil 0) | 0 | 0 | 0 |
| Budget : maillages max (≤ 35) ; triangles kit + semis max (≤ 45 000) ; moyenne | 35 ; 41665 ; 27083 | 34 ; 43936 ; 27002 | 31 ; 39483 ; 25830 |
| Draw calls estimés (1 + sources + gabarits) : max (≤ 60) ; moyenne | 38 ; 31,3 | 37 ; 31,3 | 34 ; 29,8 |
| Solutions cassées (objectif, sorties, salles, audit, afterDressing) | 0 | 0 | 0 |
| `navRepairs.afterDressing` non vide | 0 | 0 | 0 |
| Liberté : salles à thème qui tiennent 4 héros mobiles | 100,0 % | 100,0 % | 100,0 % |
| Liberté : cartes où les 4 héros passent | 86,5 % | 83,5 % | 83,5 % |
| Liberté : cartes où un héros arrêté coupe une sortie ou l'objectif | 11,0 % | 10,0 % | 10,0 % |
| Refus du moteur (graines par défaut) : pocket ; detour ; relief ; overlap ; occlusion ; reserved ; support | 959 ; 0 ; 1119 ; 148 ; 0 ; 0 ; 0 | 1039 ; 0 ; 1111 ; 138 ; 0 ; 0 ; 0 | 929 ; 0 ; 1522 ; 132 ; 0 ; 0 ; 0 |
| Temps de génération, graines par défaut (ms) : moyenne ; p95 | 191,7 ; 367,9 | 109,8 ; 187,5 | 102,7 ; 138,1 |
