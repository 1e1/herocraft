# A1 — hydrologie : mesures avant / après (plateau 72×40)

> Généré par `npx vite-node tools/probes/a1-hydrologie.ts tableaux …` le 2026-12-22. Avant : 200 graines ; après : 200. Un lac = composante 4-connexe d'eau hors rivière d'au moins 6 tuiles.

### Composition (s0…s199, options par défaut)

| mesure | avant | après |
|---|---:|---:|
| Eau, part de la carte (moyenne ; médiane ; max) | 1,57 % ; 2,01 % ; 2,43 % | 3,56 % ; 3,58 % ; 5,63 % |
| Eau calme (hors rivière), part de la carte (moyenne ; médiane ; p5) | 0,00 % ; 0,00 % ; 0,00 % | 2,44 % ; 2,36 % ; 1,46 % |
| Eau profonde, part de la carte (moyenne ; médiane) | 0,00 % ; 0,00 % | 1,01 % ; 0,97 % |
| Rivière, part de la carte (moyenne) | 1,58 % | 1,12 % |
| Cartes sans lac | 200 / 200 | 1 / 200 |
| Lacs par carte (moyenne ; max) | 0,00 ; 0 | 2,42 ; 3 |
| Taille d'un lac en tuiles (médiane ; p95) | — | 29 ; 41 |
| Lacs avec un cœur profond (cartes) | 0 / 200 | 198 / 200 |
| Lave, part de la carte (moyenne ; max) | 0,14 % ; 1,15 % | 0,16 % ; 1,15 % |
| Tuiles de falaise, part de la carte (moyenne) | 1,91 % | 1,93 % |
| Tuiles d'eau dans les salles, par carte (moyenne ; max) | 15,34 ; 63 | 0,00 ; 0 |
| Tuiles d'eau dans les couloirs, par carte (moyenne ; max) | 13,95 ; 60 | 2,46 ; 18 |
| Eau profonde sur une tuile réservée (squelette, bords…), total | 0 | 0 |
| Cataclysme forcé CRATER (s0…s49) : eau ; calme ; profonde ; lave ; cartes sans lac | 1,78 % ; 0,00 % ; 0,00 % ; 0,00 % ; 50 | 3,82 % ; 2,60 % ; 1,13 % ; 0,00 % ; 0 |
| Cataclysme forcé VOLCANO (s0…s49) : eau ; calme ; profonde ; lave ; cartes sans lac | 1,70 % ; 0,00 % ; 0,00 % ; 0,16 % ; 50 | 3,29 % ; 2,38 % ; 0,84 % ; 0,19 % ; 1 |
| Cataclysme forcé RIFT (s0…s49) : eau ; calme ; profonde ; lave ; cartes sans lac | 1,27 % ; 0,00 % ; 0,00 % ; 0,39 % ; 50 | 3,58 % ; 2,51 % ; 0,93 % ; 0,41 % ; 0 |
| Cataclysme forcé NONE (s0…s49) : eau ; calme ; profonde ; lave ; cartes sans lac | 1,42 % ; 0,00 % ; 0,00 % ; 0,00 % ; 50 | 3,90 % ; 2,62 % ; 1,12 % ; 0,00 % ; 0 |

### Navigation (s0…s199 et s0…s49 × 4 cataclysmes)

| mesure | avant | après |
|---|---:|---:|
| Solutions cassées (objectif, sorties, salles, audit) | 0 | 0 |
| Cartes où la garde taille un passage (objectif ; sorties ; salles) | 0 ; 0 ; 0 | 0 ; 1 ; 0 |
| Tuiles taillées par carte (moyenne) | 0,00 | 0,01 |

### Liberté de mouvement (s0…s99 avant, s0…s99 après)

| mesure | avant | après |
|---|---:|---:|
| Salles à thème qui tiennent 4 héros | 100,0 % | 100,0 % |
| … 4 héros avec chacun un pas libre | 100,0 % | 100,0 % |
| Cartes où les 4 héros atteignent l'objectif | 71,0 % | 70,0 % |
| Cartes où UN héros arrêté coupe objectif ou sortie | 8,0 % | 17,0 % |
| … dont l'objectif | 0,0 % | 2,0 % |
| … dont une coupure à ≤ 3 tuiles d'une tuile d'eau | 0,0 % | 1,0 % |
| … dont toutes les coupures à plus de 3 tuiles de l'eau | 8,0 % | 16,0 % |
| Ancres atteignables (médiane) | 1946 | 1911 |
| Surface atteignable, % de la carte (médiane) | 85,1 | 83,9 |
| Longueur spawn → objectif en tuiles (médiane) | 29 | 29 |

### Temps de trajet, modèle `[SPEC-MOV-001]` à 3,2 tuiles/s (s0…s199)

| mesure | avant | après |
|---|---:|---:|
| Salle → salle voisine : trajets ; médiane ; p90 (s) | 1600 ; 8,8 ; 13,0 | 1600 ; 8,7 ; 12,6 |
| … part des positions en gué (moyenne) | 3,90 % | 0,53 % |
| Entrée → objectif : trajets ; médiane ; p90 (s) | 200 ; 8,9 ; 17,5 | 200 ; 8,8 ; 17,5 |
| … longueur médiane (tuiles) ; part en gué (moyenne) | 25,7 ; 4,01 % | 25,7 ; 1,32 % |

### Habillage (s0…s199 et s0…s49 × 4 cataclysmes)

| mesure | avant | après |
|---|---:|---:|
| Poses tentées (s0…s199) | 24595 | 23858 |
| Poses refusées (s0…s199), total | 3473 | 3237 |
| … refus `objective` | 420 | 418 |
| … refus `overlap` | 110 | 137 |
| … refus `pocket` | 1669 | 1452 |
| … refus `relief` | 1269 | 1225 |
| … refus `support` | 5 | 5 |
| Thèmes forts habillés (complet + réduit), s0…s199 | 100,0 % | 100,0 % |
| … complets | 79,0 % | 80,1 % |
| Salles nues (toutes) | 0,2 % | 0,2 % |
| Enceintes complètes bâties (toutes cartes) | 188 | 193 |
| … avec au plus 2 ouvertures (C1 : seuil 0,40, puis 0,36 à GEN_VERSION 6) | 41,5 % | 38,9 % |
| … fermeture moyenne du pourtour (C1, seuil 0,70) | 0,744 | 0,740 |
| Portes jugées ; largeur moyenne (C1, seuil 6) | 524 ; 5,55 | 539 ; 5,62 |

### Génération sous Node (`generationDurationMs`, mêmes passes alternées)

| mesure | avant | après |
|---|---:|---:|
| Passes ; cartes par passe | 5 ; 40 | 5 ; 40 |
| Moyenne par passe (ms) | 125,5 / 125,6 / 124,3 / 132,3 / 124,3 | 128,7 / 126,7 / 129,3 / 128,9 / 128,8 |
| Moyenne globale ; médiane ; p95 (ms) | 126,4 ; 126,0 ; 160,9 | 128,5 ; 127,7 ; 168,7 |
| Rapport après / avant (moyennes globales) | | ×1,02 |
