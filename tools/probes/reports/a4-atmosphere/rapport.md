# Sonde A4 — état d’atmosphère (cœur)

> Rédigé par la sonde `tools/probes/a4-atmosphere.ts` (rejouable : `npx vite-node tools/probes/a4-atmosphere.ts mesure --n 60`), s0…s59, secteur (0, 0), carte par défaut (relief continu, 72×40). Mesures de temps sous Node, machine partagée avec un autre agent : ordres de grandeur.

## Temps de calcul, par carte

| étape | moyenne |
|---|---:|
| dérivation de l’état (`deriveAtmosphere`) | 0,162 ms |
| masque et cotes de la lisibilité (`legibilityBoard`, 46 080 texels) | 6,868 ms |
| masque appliqué à l’état (`boundAtmosphere`) | 2,134 ms |
| paramètres de rendu (`atmosphereParams`) | 0,62 µs |
| pour comparer : cartes de plateau (`computeBoardMaps`) | 43,036 ms |

## Répartition des états (état transmis, après le masque)

| | clair | nuageux | pluie | orage | brume | neige | total |
|---|---:|---:|---:|---:|---:|---:|---:|
| aube | 4 | 0 | 2 | 1 | 5 | 0 | 12 |
| jour | 8 | 1 | 5 | 1 | 2 | 1 | 18 |
| crépuscule | 5 | 1 | 2 | 1 | 0 | 1 | 10 |
| nuit | 8 | 1 | 6 | 3 | 1 | 1 | 20 |
| **total** | 25 | 3 | 15 | 6 | 8 | 3 | 60 |

Périodes : nuit 20 h 30 – 5 h, aube 5 h – 8 h, jour 8 h – 17 h, crépuscule 17 h – 20 h 30. Heures : 9,50 h en médiane ; les 60 heures couvrent 20 heures pleines sur 24.

Le masque ne change jamais l’étiquette : l’état brut et l’état transmis ont la même météo sur 60 / 60 cartes.

## Masque de lisibilité (l’atmosphère cède devant le jeu)

- État dérivé réduit par le masque sur **11 / 60** cartes ; facteur appliqué à la brume et aux nuages : médiane 0,81, minimum 0,39 ; précipitations écrêtées sur 0 cartes.
- Opacité maximale au-dessus du squelette (LIS-1, seuil 0,25) : médiane 0,167, max 0,250.
- Au-dessus d’un point clé (LIS-2, seuil 0,10) : médiane 0,053, max 0,100 ; au-dessus d’un héros (précipitations seules) : max 0,061.
- Portes proposées (embouchures de couloir sur le squelette, abords des poteaux de porte) : 41,9 tuiles par carte (de 13 à 80).

| état de référence | brut hors LIS (cartes) | réduit par le masque | squelette max après | point clé max après |
|---|---:|---:|---:|---:|
| midi | 0 / 60 | 0 / 60 | 0 | 0 |
| pluie | 0 / 60 | 0 / 60 | 0,204 | 0,085 |
| brume | 60 / 60 | 60 / 60 | 0,249 | 0,077 |
| nuit | 0 / 60 | 0 / 60 | 0 | 0 |

## Transitions d’une carte à la voisine

5 000 paires de secteurs voisins (graines w0…w99, secteurs de −20 à 20), parts de biomes **adverses** (chaque carte d’un seul biome, tiré au hasard) : 0 paire hors plafonds.

| grandeur | plafond | max observé | médiane | p95 |
|---|---:|---:|---:|---:|
| heure (h) | 3 | 2,50 | 1 | 1,75 |
| direction du vent (crans de 1/256) | 32 | 26 | — | — |
| cloudCover (octets) | 128 | 96 | 11 | 53 |
| precipitation (octets) | 150 | 107 | 0 | 47 |
| fogDensity (octets) | 128 | 82 | 7 | 39 |
| windForce (octets) | 104 | 67 | — | — |

Marche réelle de 20 cartes depuis s0 (0, 0), cartes générées (vers l’est deux fois sur quatre) : 0 pas hors plafonds.

| pas | secteur | heure | météo brute | brume brute → transmise | nuages brut → transmis | pluie |
|---:|---|---:|---|---:|---:|---:|
| 0 | (0, 0) | 18,25 | pluie | 15 → 15 | 197 → 197 | 32 |
| 1 | (0, -1) | 17,75 | pluie | 1 → 1 | 202 → 202 | 38 |
| 2 | (0, -2) | 17,75 | pluie | 0 → 0 | 218 → 218 | 57 |
| 3 | (0, -3) | 17,50 | pluie | 0 → 0 | 243 → 243 | 88 |
| 4 | (1, -3) | 18,75 | pluie | 0 → 0 | 242 → 242 | 86 |
| 5 | (1, -4) | 18 | pluie | 0 → 0 | 255 → 255 | 117 |
| 6 | (2, -4) | 19 | neige | 0 → 0 | 255 → 255 | 107 |
| 7 | (3, -4) | 20 | neige | 21 → 21 | 250 → 250 | 96 |
| 8 | (4, -4) | 21,25 | neige | 48 → 45 | 239 → 226 | 83 |
| 9 | (5, -4) | 22,50 | neige | 55 → 51 | 227 → 214 | 69 |
| 10 | (5, -3) | 23,25 | neige | 57 → 54 | 219 → 211 | 58 |
| 11 | (6, -3) | 0,75 | neige | 49 → 49 | 213 → 213 | 52 |
| 12 | (7, -3) | 2,25 | neige | 32 → 32 | 210 → 210 | 48 |
| 13 | (7, -4) | 1,50 | neige | 27 → 27 | 210 → 210 | 48 |
| 14 | (7, -3) | 2,25 | neige | 32 → 32 | 210 → 210 | 48 |
| 15 | (7, -4) | 1,50 | neige | 27 → 27 | 210 → 210 | 48 |
| 16 | (7, -3) | 2,25 | neige | 32 → 32 | 210 → 210 | 48 |
| 17 | (8, -3) | 3,75 | neige | 13 → 13 | 207 → 207 | 45 |
| 18 | (8, -4) | 3 | neige | 7 → 7 | 207 → 207 | 44 |
| 19 | (9, -4) | 4,25 | pluie | 0 → 0 | 210 → 210 | 48 |

## Vent et rampes

- Tuiles exposées au vent (exposition ≥ 128/255), direction de l’état : 40,2 % en moyenne (de 21,0 % à 59,3 %). La sonde d’émetteurs (vent d’ouest fixe, autre définition) en comptait 33 %.
- L5 : saturation maximale des rampes (soleil, ambiante, brume) sur 96 quarts d’heure : 0,327 (seuil 0,35).
- L6 : luminance de la bande haute, ciel clair, à toute heure / midi : 0,649 au plus bas (seuil 0,60).
- Heures clés des rampes : 0, 4,5, 6, 7,5, 10, 14, 16,5, 18, 19,5, 21,5 h.

## Verdict

Tous les invariants vérifiés ici tiennent (LIS-1, LIS-2, NAV-1, transitions, L5, L6).
