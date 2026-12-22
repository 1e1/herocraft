# A1 — hydrologie : contrôle, ancien code sans sa rivière (colonne « après »)

> Généré par `npx vite-node tools/probes/a1-hydrologie.ts tableaux …` le 2026-12-22. Avant : 200 graines ; après : 200. Un lac = composante 4-connexe d'eau hors rivière d'au moins 6 tuiles.

### Composition (s0…s199, options par défaut)

| mesure | avant | après |
|---|---:|---:|
| Eau, part de la carte (moyenne ; médiane ; max) | 1,57 % ; 2,01 % ; 2,43 % | 0,00 % ; 0,00 % ; 0,00 % |
| Eau calme (hors rivière), part de la carte (moyenne ; médiane ; p5) | 0,00 % ; 0,00 % ; 0,00 % | 0,00 % ; 0,00 % ; 0,00 % |
| Eau profonde, part de la carte (moyenne ; médiane) | 0,00 % ; 0,00 % | 0,00 % ; 0,00 % |
| Rivière, part de la carte (moyenne) | 1,58 % | 0,00 % |
| Cartes sans lac | 200 / 200 | 200 / 200 |
| Lacs par carte (moyenne ; max) | 0,00 ; 0 | 0,00 ; 0 |
| Taille d'un lac en tuiles (médiane ; p95) | — | — |
| Lacs avec un cœur profond (cartes) | 0 / 200 | 0 / 200 |
| Lave, part de la carte (moyenne ; max) | 0,14 % ; 1,15 % | 0,16 % ; 1,15 % |
| Tuiles de falaise, part de la carte (moyenne) | 1,91 % | 1,91 % |
| Tuiles d'eau dans les salles, par carte (moyenne ; max) | 15,34 ; 63 | 0,00 ; 0 |
| Tuiles d'eau dans les couloirs, par carte (moyenne ; max) | 13,95 ; 60 | 0,00 ; 0 |
| Eau profonde sur une tuile réservée (squelette, bords…), total | 0 | 0 |
| Cataclysme forcé CRATER (s0…s49) : eau ; calme ; profonde ; lave ; cartes sans lac | 1,78 % ; 0,00 % ; 0,00 % ; 0,00 % ; 50 | 0,00 % ; 0,00 % ; 0,00 % ; 0,00 % ; 50 |
| Cataclysme forcé VOLCANO (s0…s49) : eau ; calme ; profonde ; lave ; cartes sans lac | 1,70 % ; 0,00 % ; 0,00 % ; 0,16 % ; 50 | 0,00 % ; 0,00 % ; 0,00 % ; 0,19 % ; 50 |
| Cataclysme forcé RIFT (s0…s49) : eau ; calme ; profonde ; lave ; cartes sans lac | 1,27 % ; 0,00 % ; 0,00 % ; 0,39 % ; 50 | 0,00 % ; 0,00 % ; 0,00 % ; 0,41 % ; 50 |
| Cataclysme forcé NONE (s0…s49) : eau ; calme ; profonde ; lave ; cartes sans lac | 1,42 % ; 0,00 % ; 0,00 % ; 0,00 % ; 50 | 0,00 % ; 0,00 % ; 0,00 % ; 0,00 % ; 50 |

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
| Cartes où les 4 héros atteignent l'objectif | 71,0 % | 69,0 % |
| Cartes où UN héros arrêté coupe objectif ou sortie | 8,0 % | 10,0 % |
| … dont l'objectif | 0,0 % | 0,0 % |
| … dont une coupure à ≤ 3 tuiles d'une tuile d'eau | 0,0 % | 0,0 % |
| … dont toutes les coupures à plus de 3 tuiles de l'eau | 8,0 % | 10,0 % |
| Ancres atteignables (médiane) | 1946 | 1937 |
| Surface atteignable, % de la carte (médiane) | 85,1 | 84,7 |
| Longueur spawn → objectif en tuiles (médiane) | 29 | 30 |

### Temps de trajet, modèle `[SPEC-MOV-001]` à 3,2 tuiles/s (s0…s199)

| mesure | avant | après |
|---|---:|---:|
| Salle → salle voisine : trajets ; médiane ; p90 (s) | 1600 ; 8,8 ; 13,0 | 1600 ; 8,7 ; 12,7 |
| … part des positions en gué (moyenne) | 3,90 % | 0,00 % |
| Entrée → objectif : trajets ; médiane ; p90 (s) | 200 ; 8,9 ; 17,5 | 200 ; 8,8 ; 17,3 |
| … longueur médiane (tuiles) ; part en gué (moyenne) | 25,7 ; 4,01 % | 25,7 ; 0,00 % |

### Habillage (s0…s199 et s0…s49 × 4 cataclysmes)

| mesure | avant | après |
|---|---:|---:|
| Poses tentées (s0…s199) | 24595 | 24348 |
| Poses refusées (s0…s199), total | 3473 | 3335 |
| … refus `objective` | 420 | 381 |
| … refus `overlap` | 110 | 150 |
| … refus `pocket` | 1669 | 1573 |
| … refus `relief` | 1269 | 1231 |
| … refus `support` | 5 | 0 |
| Thèmes forts habillés (complet + réduit), s0…s199 | 100,0 % | 100,0 % |
| … complets | 79,0 % | 80,0 % |
| Salles nues (toutes) | 0,2 % | 0,2 % |
| Enceintes complètes bâties (toutes cartes) | 188 | 191 |
| … avec au plus 2 ouvertures (C1 : seuil 0,40, puis 0,36 à GEN_VERSION 6) | 41,5 % | 42,4 % |
| … fermeture moyenne du pourtour (C1, seuil 0,70) | 0,744 | 0,751 |
| Portes jugées ; largeur moyenne (C1, seuil 6) | 524 ; 5,55 | 533 ; 5,29 |
