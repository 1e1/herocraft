# Sonde H3 — moteur de pose sous l’habilleur aléatoire

200 graines (s0…s199), 80 tentatives par carte, pièces synthétiques de `dressing-fixtures.ts`. Node v26.9.0.

## Poses

| Tentées | Acceptées | Taux | Acceptées par carte (moy. / min / max) |
|---|---|---|---|
| 16000 | 3219 | 20.1 % | 16.1 / 9 / 28 |

## Raisons de refus

| Raison | Refus | Part des tentatives |
|---|---|---|
| `unknown_piece` | 0 | 0.0 % |
| `out_of_bounds` | 2840 | 17.8 % |
| `overlap` | 623 | 3.9 % |
| `objective` | 312 | 1.9 % |
| `reserved` | 5288 | 33.0 % |
| `support` | 1346 | 8.4 % |
| `relief` | 192 | 1.2 % |
| `occlusion` | 729 | 4.6 % |
| `passage` | 1117 | 7.0 % |
| `unreachable` | 0 | 0.0 % |
| `pocket` | 334 | 2.1 % |
| `detour` | 0 | 0.0 % |

## Temps (session + 80 tentatives, hors génération)

| Mesure | Moyenne | p95 | Max |
|---|---|---|---|
| par carte (ms) | 3.82 | 6.10 | 70.58 |
| par tentative (ms) | 0.045 | 0.150 | 51.779 |

## Mutation « sans filet » (mêmes tirages, pose directe)

| Cartes cassées (NAV-1/2, 6 ou 7) | Objectif ou sortie coupé | Détour seul | Poche | Audit de la garde non vide |
|---|---|---|---|---|
| 200 (100.0 %) | 168 (84.0 %) | 32 (16.0 %) | 200 (100.0 %) | 172 (86.0 %) |
