# Sonde d'ambiance 3 — émetteurs déductibles d'une carte

200 cartes (s0…s199, options par défaut). Regroupement : glouton par meneur, rayon 3 tuiles (euclidien), barycentre ; le cataclysme et l'objectif ne sont pas regroupés (un par carte).

## Émetteurs par carte, par type

| type | son | lumière | brut : moy. | brut : p95 | brut : max | regroupé : moy. | regroupé : p95 | regroupé : max | cartes à 0 |
|---|---|---|---:|---:|---:|---:|---:|---:|---:|
| eau calme (étendue) | oui |  | 0 | 0 | 0 | 0 | 0 | 0 | 100 % |
| rivière | oui |  | 37,1 | 70 | 70 | 6,6 | 13 | 14 | 0 % |
| chute d'eau | oui |  | 4,7 | 9 | 17 | 1,8 | 3 | 5 | 0 % |
| rivage | oui |  | 41,3 | 84 | 112 | 8,9 | 17 | 22 | 0 % |
| lave (étendue) | oui | oui | 0,7 | 2 | 2 | 0,7 | 2 | 2 | 49 % |
| bord de lave | oui |  | 8,9 | 33 | 49 | 1,8 | 7 | 10 | 49 % |
| feu | oui | oui | 2,5 | 6 | 8 | 2,3 | 5 | 7 | 0 % |
| lumière | oui | oui | 2,2 | 5 | 7 | 2,0 | 4 | 6 | 32 % |
| objectif |  | oui | 1 | 1 | 1 | 1 | 1 | 1 | 0 % |
| tissu | oui |  | 4,3 | 9 | 12 | 3,9 | 8 | 11 | 1 % |
| vent (tuile exposée) | oui |  | 534,0 | 893 | 1 163 | 70,0 | 103 | 121 | 0 % |
| bosquet | oui |  | 2,7 | 5 | 7 | 2,7 | 5 | 7 | 6 % |
| arbre isolé |  |  | 34,9 | 45 | 54 | 23,7 | 32 | 36 | 0 % |
| roseaux | oui |  | 5,3 | 14 | 18 | 2,9 | 7 | 8 | 13 % |
| stèle / autel / sanctuaire |  |  | 5,8 | 9 | 9 | 3,6 | 6 | 7 | 0 % |
| puits |  |  | 0,2 | 1 | 1 | 0,2 | 1 | 1 | 79 % |
| étal |  |  | 0,9 | 2 | 3 | 0,9 | 1 | 2 | 17 % |
| coffre |  |  | 1 | 1 | 1 | 1 | 1 | 1 | 0 % |
| ruine (salle) |  |  | 1,0 | 1 | 1 | 1,0 | 1 | 1 | 1 % |
| cataclysme | oui |  | 0,9 | 1 | 1 | 0,9 | 1 | 1 | 8 % |
| **total** |  |  | 689,5 | 1 096 | 1 249 | 136,0 | 175 | 196 | 0 % |
| **total des types sonores** |  |  | 644,7 | 1 052 | 1 205 | 104,6 | 144 | 165 | 0 % |
| **total des types sonores hors vent** |  |  | 110,6 | 188 | 216 | 34,6 | 52 | 60 | 0 % |
| **total des sources de lumière** |  |  | 6,4 | 9 | 12 | 6,1 | 9 | 11 | 0 % |

## Tailles

| grandeur | composantes | moy. (tuiles) | médiane | p95 | max |
|---|---:|---:|---:|---:|---:|
| étendues d'eau hors rivière | 0 | 0 | 0 | 0 | 0 |
| rivières (composantes de tuiles isRiver) | 200 | 37,1 | 33 | 70 | 70 |
| lave (composantes) | 148 | 6,1 | 5 | 17 | 25 |

Tuiles exposées au vent : 33,0 % de la carte en moyenne.

Cataclysme : présent sur 184 cartes sur 200, rayon moyen 9,5, max 14 tuiles.

## Voix audio simultanées

Sources sonores = émetteurs regroupés des types marqués « son », SAUF le vent (un tiers des tuiles est exposé : le vent est compté comme un seul fond global, à ajouter aux voix ci-dessous). « Tout jouer » : le plateau entier étant visible, toutes les sources de la carte. « N plus proches » : auditeur au centre de l'empreinte 2×2 du spawn, puis en chaque tuile du squelette (PATH) ; on donne la part des sources coupées et la distance de la N-ième source.

Tout jouer (sources ponctuelles, + 1 fond de vent) : 34,6 voix en moyenne, médiane 35, p95 52, max 60.

| N | cartes où N < sources | sources coupées (moy., au spawn) | distance de la N-ième source au spawn (moy. / p95, tuiles) | distance de la N-ième source, auditeur sur le squelette (moy.) |
|---:|---:|---:|---:|---:|
| 8 | 100 % | 74,1 % | 13,8 / 26,6 | 14,0 |
| 12 | 100 % | 61,1 % | 16,8 / 32,0 | 16,9 |
| 16 | 96 % | 48,5 % | 19,2 / 35,7 | 19,3 |

## Sol présumé sous les pas (tuiles du squelette PATH)

| sol | squelette : moy. | squelette : p95 | squelette : max | cartes à 0 | toute la carte : moy. |
|---|---:|---:|---:|---:|---:|
| herbe | 20,0 % | 43,9 % | 56,8 % | 2 % | 17,5 % |
| terre | 31,7 % | 49,6 % | 67,0 % | 0 % | 27,0 % |
| roche | 28,0 % | 44,3 % | 52,0 % | 0 % | 40,5 % |
| sable / rive | 2,6 % | 8,5 % | 17,1 % | 32 % | 2,3 % |
| basalte | 11,3 % | 51,5 % | 58,5 % | 68 % | 8,0 % |
| verre d'impact | 3,4 % | 14,2 % | 23,8 % | 63 % | 2,2 % |
| gué | 3,1 % | 10,6 % | 16,4 % | 34 % | 2,3 % |
| lave (anomalie) | 0,0 % | 0,0 % | 0,0 % | 100 % | 0,3 % |

## Propositions utilisées par la sonde (à valider)

**Pièces émettrices** (id ; étiquettes du manifeste) :

- feu : `gen.campfire` (camp, anchor, ambient, generated) ; `gen.gatepost.palisade` (camp, post, gate-post, mast, generated)
- lumière : `dgn.torch.lit` (camp, sanctuary, ruin, ambient, pack:dgn) ; `hlw.lantern.standing` (village, sanctuary, ambient, pack:hlw) ; `gen.gatepost.fence` (village, sanctuary, post, gate-post, mast, generated)
- tissu : `gen.banner` (camp, prop, generated) ; `gen.tent` (camp, anchor, generated) ; `gen.tent.large` (camp, anchor, generated) ; `gen.gatepost.stone` (village, sanctuary, ruin, post, gate-post, mast, generated) ; `gen.gatepost.palisade` (camp, post, gate-post, mast, generated) ; `gen.gatepost.fence` (village, sanctuary, post, gate-post, mast, generated)
- stèle / autel / sanctuaire : `gen.stele` (sanctuary, ruin, anchor, generated) ; `gen.altar` (sanctuary, anchor, generated) ; `hlw.shrine` (sanctuary, anchor, pack:hlw)
- puits : `gen.well` (village, anchor, generated)
- étal : `gen.stall` (village, anchor, generated)
- coffre : `dgn.chest` (sanctuary, ruin, village, anchor, treasure, pack:dgn)
- props du semis : roseaux ← REEDS ; stèle / autel / sanctuaire ← RUNIC_ALTAR ; coffre ← TREASURE_CHEST ; arbres = `TREE_*`
- Poteaux de porte (d'après `tools/kit/lib/procgen.mjs`) : pierre = mât à bannière ; palissade = bannière + brasero ; clôture = lanterne sur potence + petite bannière. L'objectif est le gabarit procédural `semis_objective` (le prop `CAMP_FIRE_SITE` du semis est rendu par ce gabarit, pas par un feu).
- **Exposition au vent** : vent dominant d'ouest (arbitraire) ; une tuile sèche est exposée si son palier est ≥ au 75e centile des paliers secs de la carte et si aucune tuile des 6 colonnes à l'ouest (lignes y−1 à y+1) n'a un palier plus haut.
- **Sol présumé**, dans l'ordre : eau → gué ; lave → anomalie ; lithologie météoritique → verre d'impact ; volcanique → basalte ; 8-voisine d'une tuile d'eau → sable / rive ; `isCliff` → roche ; HIGHLANDS → roche sur granit, terre sinon ; PLAINS → herbe ; FOREST et SWAMP → terre (humus, vase). Les dalles `dgn.floor.path` ne sont pas prises en compte.
- **Types sonores** : eau calme (étendue), rivière, chute d'eau, rivage, lave (étendue), bord de lave, feu, lumière, tissu, vent (tuile exposée), bosquet, roseaux, cataclysme. Sources de lumière : feu, lumière, objectif, lave (étendue).

Durée : 12.1 s (dont génération 11.1 s).
