# Sonde H3 — moteur de pose sous l’habilleur aléatoire

200 graines (s0…s199), 80 tentatives par carte, pièces synthétiques de `dressing-fixtures.ts`. Node v26.9.0.

## Poses

| Tentées | Acceptées | Taux | Acceptées par carte (moy. / min / max) |
|---|---|---|---|
| 16000 | 3637 | 22.7 % | 18.2 / 10 / 30 |

## Raisons de refus

| Raison | Refus | Part des tentatives |
|---|---|---|
| `unknown_piece` | 0 | 0.0 % |
| `out_of_bounds` | 2840 | 17.8 % |
| `overlap` | 687 | 4.3 % |
| `objective` | 312 | 1.9 % |
| `reserved` | 5277 | 33.0 % |
| `support` | 1339 | 8.4 % |
| `relief` | 190 | 1.2 % |
| `occlusion` | 264 | 1.6 % |
| `passage` | 1036 | 6.5 % |
| `unreachable` | 0 | 0.0 % |
| `pocket` | 418 | 2.6 % |
| `detour` | 0 | 0.0 % |

## Temps (session + 80 tentatives, hors génération)

| Mesure | Moyenne | p95 | Max |
|---|---|---|---|
| par carte (ms) | 2.86 | 3.73 | 6.76 |
| par tentative (ms) | 0.034 | 0.121 | 1.319 |

## Mutation « sans filet » (mêmes tirages, pose directe)

| Cartes cassées (NAV-1/2, 6 ou 7) | Objectif ou sortie coupé | Détour seul | Poche | Audit de la garde non vide |
|---|---|---|---|---|
| 200 (100.0 %) | 168 (84.0 %) | 32 (16.0 %) | 200 (100.0 %) | 172 (86.0 %) |

## Kit réel (H5) : catalogue `KIT_PIECES`, mêmes tirages que `kit-engine.test.ts`

50 graines (s0…s49), terrasses, 150 tentatives par carte, 38 pièces. Deux règles d’occultation : `walkable` (règle H3 : toute tuile marchable dans l’ombre) et `reserved` (défaut H5 : chemin, spawn, objectif, couloirs étroits). Le dégagement du semis est actif dans les deux cas.

| Occultation | Acceptées | Taux | Par carte (moy.) | Refus `occlusion` | Pièces jamais acceptées | Audit de la garde non vide | ms par carte (moy. / max) |
|---|---|---|---|---|---|---|---|
| `walkable` | 1916 | 25.5 % | 38.3 | 1394 (18.6 %) | `hlw.fence.straight.tall`, `hlw.shrine` | 0 | 4.70 / 6.86 |
| `reserved` | 2706 | 36.1 % | 54.1 | 357 (4.8 %) | aucune | 0 | 6.43 / 9.08 |

### Répartition des refus (part des tentatives)

| Raison | `walkable` | `reserved` |
|---|---|---|
| `unknown_piece` | 0 (0.0 %) | 0 (0.0 %) |
| `out_of_bounds` | 1188 (15.8 %) | 1188 (15.8 %) |
| `overlap` | 333 (4.4 %) | 488 (6.5 %) |
| `objective` | 124 (1.7 %) | 123 (1.6 %) |
| `reserved` | 1855 (24.7 %) | 1852 (24.7 %) |
| `support` | 323 (4.3 %) | 309 (4.1 %) |
| `relief` | 199 (2.7 %) | 186 (2.5 %) |
| `occlusion` | 1394 (18.6 %) | 357 (4.8 %) |
| `passage` | 52 (0.7 %) | 44 (0.6 %) |
| `unreachable` | 0 (0.0 %) | 0 (0.0 %) |
| `pocket` | 115 (1.5 %) | 246 (3.3 %) |
| `detour` | 1 (0.0 %) | 1 (0.0 %) |

### Taux d’acceptation par pièce

| Pièce | Hauteur | Tentées | Acceptées `walkable` | Acceptées `reserved` | Taux `reserved` |
|---|---|---|---|---|---|
| `dgn.wall.straight` | 1.20 | 207 | 65 | 62 | 30.0 % |
| `dgn.wall.straight.tall` | 2.00 | 237 | 1 | 60 | 25.3 % |
| `dgn.wall.half` | 1.20 | 198 | 96 | 94 | 47.5 % |
| `dgn.wall.half.tall` | 2.00 | 191 | 8 | 68 | 35.6 % |
| `dgn.wall.broken` | 1.20 | 213 | 68 | 67 | 31.5 % |
| `dgn.wall.broken.tall` | 2.00 | 189 | 7 | 49 | 25.9 % |
| `dgn.pillar` | 1.20 | 212 | 90 | 84 | 39.6 % |
| `dgn.pillar.tall` | 2.00 | 178 | 6 | 60 | 33.7 % |
| `hlw.fence.straight` | 1.10 | 196 | 64 | 63 | 32.1 % |
| `hlw.fence.straight.tall` | 2.20 | 179 | 0 | 30 | 16.8 % |
| `hlw.fence.broken` | 1.10 | 200 | 60 | 57 | 28.5 % |
| `hlw.fence.broken.tall` | 2.20 | 213 | 5 | 39 | 18.3 % |
| `hlw.fence.pillar` | 1.10 | 187 | 92 | 90 | 48.1 % |
| `hlw.fence.pillar.tall` | 2.20 | 180 | 5 | 62 | 34.4 % |
| `gen.palisade.2` | 1.20 | 172 | 56 | 54 | 31.4 % |
| `gen.palisade.2.tall` | 2.09 | 206 | 5 | 54 | 26.2 % |
| `gen.palisade.post` | 1.20 | 214 | 117 | 110 | 51.4 % |
| `gen.palisade.post.tall` | 2.35 | 180 | 2 | 59 | 32.8 % |
| `gen.tent` | 1.65 | 219 | 2 | 27 | 12.3 % |
| `gen.campfire` | 0.62 | 185 | 128 | 122 | 65.9 % |
| `gen.banner` | 2.10 | 232 | 3 | 78 | 33.6 % |
| `dgn.barrel.small` | 1.02 | 207 | 94 | 89 | 43.0 % |
| `dgn.box.small` | 1.00 | 211 | 103 | 100 | 47.4 % |
| `dgn.torch.lit` | 0.73 | 208 | 169 | 169 | 81.3 % |
| `hlw.lantern.standing` | 0.93 | 190 | 138 | 134 | 70.5 % |
| `hlw.bench` | 0.50 | 179 | 52 | 49 | 27.4 % |
| `hlw.shrine` | 2.40 | 192 | 0 | 19 | 9.9 % |
| `hlw.gravestone` | 1.60 | 202 | 3 | 58 | 28.7 % |
| `gen.column.full` | 2.40 | 189 | 6 | 72 | 38.1 % |
| `gen.column.broken` | 1.05 | 184 | 77 | 73 | 39.7 % |
| `dgn.rubble` | 1.75 | 165 | 3 | 35 | 21.2 % |
| `gen.bridge.2` | 0.73 | 193 | 66 | 62 | 32.1 % |
| `gen.dock.2` | 0.32 | 231 | 5 | 5 | 2.2 % |
| `hlw.tree.dead` | 3.89 | 186 | 3 | 49 | 26.3 % |
| `hlw.tree.pine` | 3.65 | 202 | 1 | 34 | 16.8 % |
| `gen.tree.pine` | 2.30 | 197 | 3 | 62 | 31.5 % |
| `gen.rock` | 0.25 | 196 | 158 | 155 | 79.1 % |
| `gen.bush` | 0.55 | 180 | 155 | 152 | 84.4 % |
