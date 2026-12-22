# A1 — hydrologie : lacs de forme naturelle, mesures avant / après (72×40)

> Généré par `npx vite-node tools/probes/a1-hydrologie.ts tableaux …` le 2026-12-22. Avant : 200 graines ; après : 200. Un lac = composante 4-connexe d'eau hors rivière d'au moins 6 tuiles.

### Composition (s0…s199, options par défaut)

| mesure | avant | après |
|---|---:|---:|
| Eau, part de la carte (moyenne ; médiane ; max) | 3,56 % ; 3,58 % ; 5,63 % | 4,32 % ; 4,34 % ; 7,74 % |
| Eau calme (hors rivière), part de la carte (moyenne ; médiane ; p5) | 2,44 % ; 2,36 % ; 1,46 % | 3,32 % ; 3,33 % ; 1,22 % |
| Eau profonde, part de la carte (moyenne ; médiane) | 1,01 % ; 0,97 % | 1,58 % ; 1,53 % |
| Rivière, part de la carte (moyenne) | 1,12 % | 1,00 % |
| Cartes sans lac | 1 / 200 | 1 / 200 |
| Lacs par carte (moyenne ; max) | 2,42 ; 3 | 2,19 ; 3 |
| Taille d'un lac en tuiles (médiane ; p95) | 29 ; 41 | 37 ; 85 |
| Forme : part de la rive en segments droits ≥ 4 arêtes (p10 ; médiane ; p90) | 0,24 ; 0,45 ; 0,68 | 0,13 ; 0,29 ; 0,44 |
| Forme : remplissage de la boîte englobante (p10 ; médiane ; p90) | 0,50 ; 0,67 ; 0,84 | 0,67 ; 0,75 ; 0,82 |
| Forme : plus long segment droit, arêtes (médiane ; p90 ; max) | 9 ; 13 ; 19 | 5 ; 7 ; 10 |
| Lacs « rectangulaires » (remplissage ≥ 0,9 et segments droits ≥ 0,6) | 14 / 485 | 0 / 437 |
| Cartes dont le plus grand lac a ≥ 60 tuiles | 0 / 200 | 89 / 200 |
| Plus grand lac d'une carte, tuiles (p10 ; médiane ; p90) | 26 ; 36 ; 41 | 33 ; 57 ; 85 |
| Lacs avec un cœur profond (cartes) | 198 / 200 | 199 / 200 |
| Lave, part de la carte (moyenne ; max) | 0,16 % ; 1,15 % | 0,16 % ; 1,15 % |
| Tuiles de falaise, part de la carte (moyenne) | 1,93 % | 1,85 % |
| Tuiles d'eau dans les salles, par carte (moyenne ; max) | 0,00 ; 0 | 0,00 ; 0 |
| Tuiles d'eau dans les couloirs, par carte (moyenne ; max) | 2,46 ; 18 | 2,06 ; 23 |
| Eau profonde sur une tuile réservée (squelette, bords…), total | 0 | 0 |
| Cataclysme forcé CRATER (s0…s49) : eau ; calme ; profonde ; lave ; cartes sans lac | 3,82 % ; 2,60 % ; 1,13 % ; 0,00 % ; 0 | 4,70 % ; 3,67 % ; 1,73 % ; 0,00 % ; 0 |
| Cataclysme forcé VOLCANO (s0…s49) : eau ; calme ; profonde ; lave ; cartes sans lac | 3,29 % ; 2,38 % ; 0,84 % ; 0,19 % ; 1 | 3,53 % ; 2,62 % ; 1,17 % ; 0,19 % ; 2 |
| Cataclysme forcé RIFT (s0…s49) : eau ; calme ; profonde ; lave ; cartes sans lac | 3,58 % ; 2,51 % ; 0,93 % ; 0,41 % ; 0 | 4,29 % ; 3,27 % ; 1,50 % ; 0,41 % ; 0 |
| Cataclysme forcé NONE (s0…s49) : eau ; calme ; profonde ; lave ; cartes sans lac | 3,90 % ; 2,62 % ; 1,12 % ; 0,00 % ; 0 | 4,77 % ; 3,66 % ; 1,76 % ; 0,00 % ; 0 |

### Navigation (s0…s199 et s0…s49 × 4 cataclysmes)

| mesure | avant | après |
|---|---:|---:|
| Solutions cassées (objectif, sorties, salles, audit) | 0 | 0 |
| Cartes où la garde taille un passage (objectif ; sorties ; salles) | 0 ; 1 ; 0 | 0 ; 0 ; 0 |
| Tuiles taillées par carte (moyenne) | 0,01 | 0,00 |

### Liberté de mouvement (s0…s199 avant, s0…s199 après)

| mesure | avant | après |
|---|---:|---:|
| Salles à thème qui tiennent 4 héros | 100,0 % | 100,0 % |
| … 4 héros avec chacun un pas libre | 100,0 % | 100,0 % |
| Cartes où les 4 héros atteignent l'objectif | 85,5 % | 86,0 % |
| Cartes où UN héros arrêté coupe objectif ou sortie | 12,0 % | 12,5 % |
| … dont l'objectif | 0,0 % | 0,0 % |
| … dont une coupure à ≤ 3 tuiles d'une tuile d'eau | 1,0 % | 2,5 % |
| … dont toutes les coupures à plus de 3 tuiles de l'eau | 11,0 % | 10,0 % |
| Ancres atteignables (médiane) | 1889 | 1883 |
| Surface atteignable, % de la carte (médiane) | 83,0 | 82,8 |
| Longueur spawn → objectif en tuiles (médiane) | 29 | 29 |

### Temps de trajet, modèle `[SPEC-MOV-001]` à 3,2 tuiles/s (s0…s199)

| mesure | avant | après |
|---|---:|---:|
| Salle → salle voisine : trajets ; médiane ; p90 (s) | 1600 ; 8,7 ; 12,6 | 1600 ; 8,7 ; 12,9 |
| … part des positions en gué (moyenne) | 0,50 % | 0,52 % |
| Entrée → objectif : trajets ; médiane ; p90 (s) | 200 ; 8,8 ; 17,5 | 200 ; 8,8 ; 17,2 |
| … longueur médiane (tuiles) ; part en gué (moyenne) | 25,5 ; 1,36 % | 25,7 ; 0,90 % |

### Habillage (s0…s199 et s0…s49 × 4 cataclysmes)

| mesure | avant | après |
|---|---:|---:|
| Poses tentées (s0…s199) | 19291 | 18758 |
| Poses refusées (s0…s199), total | 2804 | 2818 |
| … refus `objective` | 382 | 397 |
| … refus `overlap` | 170 | 160 |
| … refus `pocket` | 1000 | 1060 |
| … refus `relief` | 1252 | 1201 |
| Thèmes forts habillés (complet + réduit), s0…s199 | 100,0 % | 100,0 % |
| … complets | 91,8 % | 91,8 % |
| Salles nues (toutes) | 1,0 % | 0,7 % |
| Enceintes complètes bâties (toutes cartes) | 171 | 177 |
| … avec au plus 2 ouvertures (C1, seuil 0,60) | 74,9 % | 77,4 % |
| … fermeture moyenne du pourtour (C1, seuil 0,75) | 0,807 | 0,809 |
| Portes jugées ; largeur moyenne (C1, seuil 5) | 499 ; 4,60 | 492 ; 4,52 |

### Génération sous Node (`generationDurationMs`, mêmes passes alternées)

| mesure | avant | après |
|---|---:|---:|
| Passes ; cartes par passe | 4 ; 40 | 4 ; 40 |
| Moyenne par passe (ms) | 146,9 / 145,2 / 147,7 / 149,5 | 153,9 / 153,8 / 151,8 / 153,6 |
| Moyenne globale ; médiane ; p95 (ms) | 147,3 ; 147,3 ; 179,1 | 153,3 ; 148,8 ; 191,0 |
| Rapport après / avant (moyennes globales) | | ×1,04 |
