# A1 — hydrologie : second échantillon, s200…s399 (liberté s200…s299)

> Généré par `npx vite-node tools/probes/a1-hydrologie.ts tableaux …` le 2026-12-22. Avant : 200 graines ; après : 200. Un lac = composante 4-connexe d'eau hors rivière d'au moins 6 tuiles.

### Composition (s0…s199, options par défaut)

| mesure | avant | après |
|---|---:|---:|
| Eau, part de la carte (moyenne ; médiane ; max) | 1,50 % ; 1,70 % ; 2,43 % | 3,59 % ; 3,54 % ; 5,52 % |
| Eau calme (hors rivière), part de la carte (moyenne ; médiane ; p5) | 0,00 % ; 0,00 % ; 0,00 % | 2,47 % ; 2,36 % ; 1,46 % |
| Eau profonde, part de la carte (moyenne ; médiane) | 0,00 % ; 0,00 % | 1,01 % ; 0,97 % |
| Rivière, part de la carte (moyenne) | 1,51 % | 1,12 % |
| Cartes sans lac | 200 / 200 | 0 / 200 |
| Lacs par carte (moyenne ; max) | 0,00 ; 0 | 2,46 ; 3 |
| Taille d'un lac en tuiles (médiane ; p95) | — | 29 ; 41 |
| Lacs avec un cœur profond (cartes) | 0 / 200 | 200 / 200 |
| Lave, part de la carte (moyenne ; max) | 0,12 % ; 1,25 % | 0,14 % ; 1,25 % |
| Tuiles de falaise, part de la carte (moyenne) | 1,89 % | 1,92 % |
| Tuiles d'eau dans les salles, par carte (moyenne ; max) | 14,31 ; 57 | 0,00 ; 0 |
| Tuiles d'eau dans les couloirs, par carte (moyenne ; max) | 15,55 ; 60 | 2,62 ; 15 |
| Eau profonde sur une tuile réservée (squelette, bords…), total | 0 | 0 |
| Cataclysme forcé CRATER (s0…s49) : eau ; calme ; profonde ; lave ; cartes sans lac | 1,80 % ; 0,00 % ; 0,00 % ; 0,00 % ; 50 | 3,69 % ; 2,47 % ; 1,05 % ; 0,00 % ; 0 |
| Cataclysme forcé VOLCANO (s0…s49) : eau ; calme ; profonde ; lave ; cartes sans lac | 1,63 % ; 0,00 % ; 0,00 % ; 0,11 % ; 50 | 3,26 % ; 2,35 % ; 0,83 % ; 0,15 % ; 0 |
| Cataclysme forcé RIFT (s0…s49) : eau ; calme ; profonde ; lave ; cartes sans lac | 1,42 % ; 0,00 % ; 0,00 % ; 0,36 % ; 50 | 3,61 % ; 2,46 % ; 1,02 % ; 0,41 % ; 0 |
| Cataclysme forcé NONE (s0…s49) : eau ; calme ; profonde ; lave ; cartes sans lac | 1,43 % ; 0,00 % ; 0,00 % ; 0,00 % ; 50 | 3,85 % ; 2,53 % ; 1,07 % ; 0,00 % ; 0 |

### Navigation (s0…s199 et s0…s49 × 4 cataclysmes)

| mesure | avant | après |
|---|---:|---:|
| Solutions cassées (objectif, sorties, salles, audit) | 0 | 0 |
| Cartes où la garde taille un passage (objectif ; sorties ; salles) | 0 ; 0 ; 0 | 0 ; 0 ; 0 |
| Tuiles taillées par carte (moyenne) | 0,00 | 0,00 |

### Liberté de mouvement (s0…s99 avant, s0…s99 après)

| mesure | avant | après |
|---|---:|---:|
| Salles à thème qui tiennent 4 héros | 100,0 % | 100,0 % |
| … 4 héros avec chacun un pas libre | 100,0 % | 100,0 % |
| Cartes où les 4 héros atteignent l'objectif | 75,0 % | 73,0 % |
| Cartes où UN héros arrêté coupe objectif ou sortie | 23,0 % | 13,0 % |
| … dont l'objectif | 3,0 % | 1,0 % |
| … dont une coupure à ≤ 3 tuiles d'une tuile d'eau | 2,0 % | 1,0 % |
| … dont toutes les coupures à plus de 3 tuiles de l'eau | 21,0 % | 12,0 % |
| Ancres atteignables (médiane) | 1923 | 1892 |
| Surface atteignable, % de la carte (médiane) | 84,4 | 83,0 |
| Longueur spawn → objectif en tuiles (médiane) | 33 | 33 |

### Temps de trajet, modèle `[SPEC-MOV-001]` à 3,2 tuiles/s (s0…s199)

| mesure | avant | après |
|---|---:|---:|
| Salle → salle voisine : trajets ; médiane ; p90 (s) | 1600 ; 8,7 ; 12,5 | 1600 ; 8,5 ; 12,3 |
| … part des positions en gué (moyenne) | 3,84 % | 0,61 % |
| Entrée → objectif : trajets ; médiane ; p90 (s) | 200 ; 9,6 ; 16,7 | 200 ; 9,5 ; 16,6 |
| … longueur médiane (tuiles) ; part en gué (moyenne) | 28,4 ; 4,99 % | 27,9 ; 0,99 % |

### Habillage (s0…s199 et s0…s49 × 4 cataclysmes)

| mesure | avant | après |
|---|---:|---:|
| Poses tentées (s0…s199) | 23397 | 23585 |
| Poses refusées (s0…s199), total | 3253 | 3138 |
| … refus `objective` | 396 | 403 |
| … refus `overlap` | 85 | 126 |
| … refus `pocket` | 1526 | 1491 |
| … refus `relief` | 1238 | 1115 |
| … refus `support` | 8 | 3 |
| Thèmes forts habillés (complet + réduit), s0…s199 | 100,0 % | 99,9 % |
| … complets | 81,5 % | 79,6 % |
| Salles nues (toutes) | 0,1 % | 0,3 % |
| Enceintes complètes bâties (toutes cartes) | 216 | 183 |
| … avec au plus 2 ouvertures (C1 : seuil 0,40, puis 0,36 à GEN_VERSION 6) | 39,4 % | 33,9 % |
| … fermeture moyenne du pourtour (C1, seuil 0,70) | 0,734 | 0,740 |
| Portes jugées ; largeur moyenne (C1, seuil 6) | 546 ; 5,57 | 480 ; 5,25 |
