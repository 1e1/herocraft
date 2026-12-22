# Sols, relief et trajets — plateau `large`, graines s1…s20 (20)

Généré par `npx vite-node tools/move-demo/probe-terrain.ts`. Modèle : `DEFAULT_PARAMS` de `movement-model.ts` (virage « pivot », 360°/s), sauf la vitesse de base quand elle varie.

## Types de sol

Part des tuiles praticables : tuiles couvertes par l'empreinte d'au moins une ancre 2×2 atteignable depuis l'entrée. Part des trajets : longueur des trajets mesurés (tous types de trajet), chaque pas réparti sur les 4 tuiles de l'empreinte d'arrivée.

| type de sol | facteur proposé | part des tuiles praticables | part de la longueur des trajets |
|---|---|---|---|
| eau | 0.50 | 1.8 % | 1.2 % |
| roseaux | 0.45 | 0.3 % | 0.2 % |
| marais | 0.80 | 0.0 % | 0.0 % |
| scories | 0.90 | 6.8 % | 10.8 % |
| verre | 1.00 | 3.1 % | 6.4 % |
| fleurs | 1.00 | 1.7 % | 2.3 % |
| chemin | 1.00 | 69.1 % | 47.1 % |
| salle | 1.00 | 17.3 % | 32.0 % |

## Dénivelé entre ancres voisines atteignables (120658 arêtes, en marches de terrasse de 0.475)

| marches | part des arêtes |
|---|---|
| 0 | 88.80 % |
| 1 | 11.07 % |
| 2 | 0.13 % |
| 3 | 0.00 % |

Le long des trajets : 202 montées et 182 descentes pour 5759 pas.

## Temps de trajet par vitesse de base (chemin au coût « temps + virage », secondes)

Contrefactuels : part du temps total perdue = (durée complète − durée sans ce ralentissement) / durée complète, sommée sur les trajets.

| trajet | vitesse | hauteurs de héros/s | médiane (s) | 90e centile (s) | perdu en virages | perdu en relief | perdu en sol lent |
|---|---|---|---|---|---|---|---|
| salle → salle voisine (160) | actuel (110 ms/pas, téléporté) | 9,1 en ligne droite | 2.4 | 3.5 | – | – | – |
| | modèle, base 2 t/s | 0.80 | 13.2 | 18.9 | 0.6 % | 3.2 % | 2.3 % |
| | modèle, base 3 t/s | 1.20 | 8.8 | 12.7 | 0.6 % | 3.2 % | 2.3 % |
| | modèle, base 4 t/s | 1.60 | 6.7 | 9.5 | 0.6 % | 3.1 % | 2.2 % |
| | modèle, base 5 t/s | 2.00 | 5.4 | 7.7 | 0.6 % | 3.1 % | 2.2 % |
| | modèle, base 9.1 t/s | 3.64 | 3.0 | 4.3 | 0.8 % | 2.8 % | 2.1 % |
| entrée → objectif (20) | actuel (110 ms/pas, téléporté) | 9,1 en ligne droite | 2.9 | 4.6 | – | – | – |
| | modèle, base 2 t/s | 0.80 | 16.6 | 25.0 | 0.4 % | 3.9 % | 2.9 % |
| | modèle, base 3 t/s | 1.20 | 11.1 | 16.7 | 0.4 % | 3.8 % | 2.8 % |
| | modèle, base 4 t/s | 1.60 | 8.4 | 12.6 | 0.4 % | 3.7 % | 2.8 % |
| | modèle, base 5 t/s | 2.00 | 6.7 | 10.1 | 0.4 % | 3.7 % | 2.7 % |
| | modèle, base 9.1 t/s | 3.64 | 3.7 | 5.6 | 0.4 % | 3.3 % | 2.6 % |
| bord ouest → bord est (20) | actuel (110 ms/pas, téléporté) | 9,1 en ligne droite | 7.8 | 8.0 | – | – | – |
| | modèle, base 2 t/s | 0.80 | 40.9 | 43.3 | 0.4 % | 4.0 % | 1.7 % |
| | modèle, base 3 t/s | 1.20 | 27.3 | 28.9 | 0.4 % | 4.0 % | 1.7 % |
| | modèle, base 4 t/s | 1.60 | 20.5 | 21.7 | 0.4 % | 3.9 % | 1.7 % |
| | modèle, base 5 t/s | 2.00 | 16.4 | 17.4 | 0.4 % | 3.8 % | 1.7 % |
| | modèle, base 9.1 t/s | 3.64 | 9.1 | 9.6 | 0.5 % | 3.5 % | 1.7 % |

Longueur des trajets (tuiles) : médiane 26.3, 90e centile 66.8 ; 200 trajets.

## Formules de virage comparées (v = 4 t/s, même chemin, sol et relief actifs)

A = `penalite` (arrêt de 0,06 s par tranche de 45° à chaque sommet, puis relance) ; B = `pivot` (cap plafonné à 360°/s, corde de 1,2 tuile, avance × max(0,2 ; cos écart), pivot sur place au-delà de 90°).

| perte par sommet isolé (s), terrain plat | 45° | 90° | 135° | 180° |
|---|---|---|---|---|
| A à 4 t/s | 0.18 | 0.25 | 0.30 | 0.37 |
| B à 4 t/s | 0.02 | 0.03 | 0.10 | 0.27 |
| A à 9.1 t/s | 0.18 | 0.25 | 0.30 | 0.37 |
| B à 9.1 t/s | 0.00 | 0.02 | 0.10 | 0.25 |

| sur les trajets | part du temps perdue en virages (somme) | perte médiane par trajet (s) | perte au 90e centile (s) | départ dos au chemin : surcoût médian (s) |
|---|---|---|---|---|
| A (pénalité) | 7.6 % | 0.62 | 1.47 | 0.23 |
| B (pivot) | 0.5 % | 0.03 | 0.10 | 0.23 |

## Le chemin choisi est-il le plus rapide ? (modèle à 4 t/s)

| coût de l'A* | trajets où le chemin change | gain médian | gain au 90e centile | gain max |
|---|---|---|---|---|
| temps du modèle, sans virage | 88 % | 0.1 % | 3.6 % | 17.3 % |
| temps du modèle + virage | 87 % | 0.5 % | 4.0 % | 17.4 % |

Estimation de l'A* (coût « temps + virage ») / durée simulée : médiane 0.98 (l'écart vient de l'accélération et du freinage, absents du coût).

Coût du cœur reproduit à l'identique par la variante locale « actuel » : 200/200 trajets.

## Surcoût de calcul

| chercheur | ms médiane | ms 90e centile | nœuds développés (médiane) |
|---|---|---|---|
| cœur (`AStarPathfinder`, liste ouverte en tableau) | 0.24 | 1.08 | – |
| local, tas binaire, coût actuel | 0.11 | 0.43 | 78.5 |
| local, tas binaire, coût temps | 0.24 | 1.17 | 104.5 |
| local, tas binaire, coût tempsVirage | 0.95 | 6.16 | 315.5 |

Durée totale de la sonde : 8.2 s.
