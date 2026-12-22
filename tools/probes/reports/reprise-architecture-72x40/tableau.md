# Reprise du générateur d'architecture (72×40 avec eau) — mesures avant / apres

> Généré par `npx vite-node tools/probes/reprise-architecture-72x40.ts tableau avant apres`. Temps : machine partagée, indicatifs.

### Échantillon A (graines des tests : s0…s199, s0…s49 × 4 cataclysmes ; liberté sur s0…s199)

| mesure | avant | apres |
|---|---:|---:|
| C1 portes jugées ; largeur moyenne (seuil d'origine ≤ 5) | 539 ; 5,62 | 499 ; 4,60 |
| C1 portes de 3 tuiles ; de plus de 5 tuiles | 54,2 % ; 31,2 % | 52,1 % ; 29,3 % |
| C1 enceintes complètes bâties ; dont à ≤ 2 ouvertures (nombre) | 193 ; 75 | 171 ; 128 |
| C1 part à ≤ 2 ouvertures (seuil d'origine ≥ 0,55) | 0,389 | 0,749 |
| C1 ouvertures moyennes ; fermeture moyenne (seuil ≥ 0,70) | 2,87 ; 0,740 | 2,18 ; 0,807 |
| Enceintes complètes : full ; reduced ; bare | 193 ; 145 ; 0 | 171 ; 14 ; 0 |
| Enceintes partielles : full ; reduced ; bare | 463 ; 159 ; 0 | 514 ; 108 ; 0 |
| Variantes retenues, graines par défaut : camp.fort / camp.open ; sanctuary.closed / sanctuary.circle | 88 / 112 ; 82 / 118 | 53 / 147 ; 48 / 152 |
| Salles en repli « porte large » | 134 | 14 |
| C2 ancres perdues (total ; max par carte, seuil ≤ 2 %) | 0,12 % ; 1,52 % | 0,11 % ; 1,03 % |
| C3 villages avec bâtiment (seuil ≥ 0,75) | 0,958 (400 villages) | 0,953 (400 villages) |
| C4 tour ou maison 3×3 (seuil ≥ 0,20) | 0,910 | 0,902 |
| C5 enceintes avec > 2 props de nature (seuil 0) | 0 | 0 |
| Budget : maillages max (≤ 35) ; triangles kit + semis max (≤ 45 000) ; moyenne | 35 ; 43436 ; 24865 | 34 ; 40395 ; 26903 |
| Draw calls estimés (1 + sources + gabarits) : max (≤ 60) ; moyenne | 38 ; 30,2 | 37 ; 31,4 |
| Solutions cassées (objectif, sorties, salles, audit, afterDressing) | 0 | 0 |
| `navRepairs.afterDressing` non vide | 0 | 0 |
| Liberté : salles à thème qui tiennent 4 héros mobiles | 100,0 % | 100,0 % |
| Liberté : cartes où les 4 héros passent | 69,5 % | 85,5 % |
| Liberté : cartes où un héros arrêté coupe une sortie ou l'objectif | 14,5 % | 12,0 % |
| Refus du moteur (graines par défaut) : pocket ; detour ; relief ; overlap ; occlusion ; reserved ; support | 1452 ; 0 ; 1225 ; 137 ; 0 ; 0 ; 5 | 1000 ; 0 ; 1252 ; 170 ; 0 ; 0 ; 0 |
| Temps de génération, graines par défaut (ms) : moyenne ; p95 | 215,1 ; 462,7 | 198,1 ; 376,6 |

### Échantillon B (vérification croisée : s200…s399, s200…s249 × 4 cataclysmes ; liberté sur s200…s399)

| mesure | avant | apres |
|---|---:|---:|
| C1 portes jugées ; largeur moyenne (seuil d'origine ≤ 5) | 480 ; 5,25 | 493 ; 4,37 |
| C1 portes de 3 tuiles ; de plus de 5 tuiles | 49,4 % ; 30,0 % | 54,0 % ; 19,7 % |
| C1 enceintes complètes bâties ; dont à ≤ 2 ouvertures (nombre) | 183 ; 62 | 175 ; 128 |
| C1 part à ≤ 2 ouvertures (seuil d'origine ≥ 0,55) | 0,339 | 0,731 |
| C1 ouvertures moyennes ; fermeture moyenne (seuil ≥ 0,70) | 2,97 ; 0,740 | 2,23 ; 0,811 |
| Enceintes complètes : full ; reduced ; bare | 183 ; 142 ; 1 | 175 ; 24 ; 0 |
| Enceintes partielles : full ; reduced ; bare | 462 ; 169 ; 0 | 531 ; 100 ; 0 |
| Variantes retenues, graines par défaut : camp.fort / camp.open ; sanctuary.closed / sanctuary.circle | 84 / 116 ; 81 / 119 | 53 / 147 ; 42 / 158 |
| Salles en repli « porte large » | 116 | 5 |
| C2 ancres perdues (total ; max par carte, seuil ≤ 2 %) | 0,10 % ; 0,73 % | 0,11 % ; 1,04 % |
| C3 villages avec bâtiment (seuil ≥ 0,75) | 0,958 (400 villages) | 0,948 (400 villages) |
| C4 tour ou maison 3×3 (seuil ≥ 0,20) | 0,910 | 0,895 |
| C5 enceintes avec > 2 props de nature (seuil 0) | 0 | 0 |
| Budget : maillages max (≤ 35) ; triangles kit + semis max (≤ 45 000) ; moyenne | 34 ; 42325 ; 24911 | 35 ; 41665 ; 27083 |
| Draw calls estimés (1 + sources + gabarits) : max (≤ 60) ; moyenne | 37 ; 30,0 | 38 ; 31,3 |
| Solutions cassées (objectif, sorties, salles, audit, afterDressing) | 0 | 0 |
| `navRepairs.afterDressing` non vide | 0 | 0 |
| Liberté : salles à thème qui tiennent 4 héros mobiles | 100,0 % | 100,0 % |
| Liberté : cartes où les 4 héros passent | 68,5 % | 86,5 % |
| Liberté : cartes où un héros arrêté coupe une sortie ou l'objectif | 15,5 % | 11,0 % |
| Refus du moteur (graines par défaut) : pocket ; detour ; relief ; overlap ; occlusion ; reserved ; support | 1491 ; 0 ; 1115 ; 126 ; 0 ; 0 ; 3 | 959 ; 0 ; 1119 ; 148 ; 0 ; 0 ; 0 |
| Temps de génération, graines par défaut (ms) : moyenne ; p95 | 151,0 ; 263,3 | 191,7 ; 367,9 |
