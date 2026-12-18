BJS - [13:15:07]: Babylon.js v7.54.3 - Null engine
# Sonde H2 — altitude unique (200 graines × 2 modes, 8 paliers)

Mesures sur les meshes réellement construits par les renderers (NullEngine), comparées à `surface.ts`. Flottant > +0,05, enterré < −0,05.

## Objets d’une tuile

| mode | objet | n | moy | min | max | % flottants | % enterrés | pire cas |
|---|---|---|---|---|---|---|---|---|
| organique | props d’une tuile — base − surfaceY(centre), enfoncement déclaré déduit | 23472 | 0.000 | -0.000 | 0.000 | 0.0 % | 0.0 % | 0.000 @ s198 (15,24) MONSTER_TOTEM |
| organique | dont pièces enfoncées (brut, attendu −0.1 / −0.15 / −0.15) | 3220 | -0.124 | -0.150 | -0.100 | 0.0 % | 100.0 % | -0.150 @ s61 (2,27) ORE_VEIN_IRON |
| terrasses | props d’une tuile — base − surfaceY(centre), enfoncement déclaré déduit | 23472 | -0.000 | -0.000 | 0.000 | 0.0 % | 0.0 % | 0.000 @ s0 (16,10) BOULDER |
| terrasses | dont pièces enfoncées (brut, attendu −0.1 / −0.15 / −0.15) | 3220 | -0.124 | -0.150 | -0.100 | 0.0 % | 100.0 % | -0.150 @ s0 (52,3) ORE_VEIN_IRON |

## Objets multi-tuiles (base = plus haute tuile de l’empreinte)

« enterré » : base < max(tileTopY empreinte) − 0,05. « flottement résiduel » : base − min(tileTopY empreinte). « pire surfaceY » : min(base − surfaceY) sur 7×7 points intérieurs à l’emprise complète [x − 0,5 ; x + w − 0,5] (inclut le demi-pas hors centres des tuiles de bord, informatif).

| mode | objet | n | % enterrés | min(base − max tuile) | flottement résiduel moy / p50 / p95 / max | % > 0,05 | pire surfaceY | pire flottement |
|---|---|---|---|---|---|---|---|---|
| organique | pion héros 2×2 au spawn | 200 | 0.0 % | -0.000 | 0.031 / 0.025 / 0.068 / 0.315 | 14.5 % | -0.205 | 0.315 @ s61 spawn (16,1) |
| organique | marqueur d’objectif (disque Ø1,8, empreinte 3×3) | 200 | 0.0 % | -0.000 | 0.054 / 0.044 / 0.127 / 0.183 | 41.0 % | -0.034 | 0.183 @ s102 (37,4) CAMP_FIRE_SITE |
| organique | STRUCTURE_CAMP posé sur l’objectif | 200 | 0.0 % | -0.000 | 0.054 / 0.044 / 0.127 / 0.183 | 41.0 % | -0.034 | 0.183 @ s102 STRUCTURE_CAMP (36,3) |
| organique | STRUCTURE_PIROGUE posé sur l’objectif | 200 | 0.0 % | -0.000 | 0.051 / 0.040 / 0.120 / 0.212 | 38.5 % | -0.035 | 0.212 @ s0 STRUCTURE_PIROGUE (38,5) |
| organique | STRUCTURE_AIRSHIP posé sur l’objectif | 200 | 0.0 % | -0.000 | 0.076 / 0.064 / 0.180 / 0.329 | 63.0 % | -0.162 | 0.329 @ s0 STRUCTURE_AIRSHIP (38,5) |
| organique | STRUCTURE_PALISADE posé sur l’objectif | 200 | 0.0 % | -0.000 | 0.000 / 0.000 / 0.000 / 0.000 | 0.0 % | -0.062 | 0.000 @ s189 STRUCTURE_PALISADE (38,11) |
| organique | fantôme de pose CAMP | 200 | 0.0 % | -0.000 | 0.054 / 0.044 / 0.127 / 0.183 | 41.0 % | -0.034 | 0.183 @ s102 fantôme CAMP (36,3) |
| terrasses | pion héros 2×2 au spawn | 200 | 0.0 % | -0.000 | 0.014 / -0.000 / 0.000 / 0.475 | 3.0 % | -0.000 | 0.475 @ s125 spawn (9,7) |
| terrasses | marqueur d’objectif (disque Ø1,8, empreinte 3×3) | 200 | 0.0 % | -0.000 | 0.050 / -0.000 / 0.475 / 0.475 | 10.5 % | -0.000 | 0.475 @ s0 (39,6) CAMP_FIRE_SITE |
| terrasses | STRUCTURE_CAMP posé sur l’objectif | 200 | 0.0 % | -0.000 | 0.050 / -0.000 / 0.475 / 0.475 | 10.5 % | -0.000 | 0.475 @ s0 STRUCTURE_CAMP (38,5) |
| terrasses | STRUCTURE_PIROGUE posé sur l’objectif | 200 | 0.0 % | -0.000 | 0.050 / 0.000 / 0.475 / 0.475 | 10.5 % | -0.000 | 0.475 @ s116 STRUCTURE_PIROGUE (46,4) |
| terrasses | STRUCTURE_AIRSHIP posé sur l’objectif | 200 | 0.0 % | -0.000 | 0.074 / 0.000 / 0.475 / 0.475 | 15.5 % | -0.000 | 0.475 @ s42 STRUCTURE_AIRSHIP (36,5) |
| terrasses | STRUCTURE_PALISADE posé sur l’objectif | 200 | 0.0 % | -0.000 | -0.000 / 0.000 / 0.000 / 0.000 | 0.0 % | -0.000 | 0.000 @ s102 STRUCTURE_PALISADE (36,3) |
| terrasses | fantôme de pose CAMP | 200 | 0.0 % | -0.000 | 0.050 / -0.000 / 0.475 / 0.475 | 10.5 % | -0.000 | 0.475 @ s0 fantôme CAMP (38,5) |

## Terrain

- organique : triangles min 3402 / médiane 3402 / max 3402
- terrasses : triangles min 4172 / médiane 4464 / max 4690

Durée : 17.4 s
