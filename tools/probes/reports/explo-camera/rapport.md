# Maquette de caméra « polaire » — mesures et planches

> Rédigé par IA (Claude Code), le 22/12/2026, à la demande du propriétaire du dépôt. Non relu par un humain.
> Maquette d'exploration : rien n'est décidé, l'application garde sa vue canonique fixe. Le confort réel ne se juge qu'à l'œil, sur un grand écran ; ce rapport ne le mesure pas.

## Ce qui a été essayé

La caméra regarde le centre du plateau depuis l'extérieur. Elle se place du côté de l'action (angle θ = direction centre → action), et sa cible glisse le long de ce rayon (position ρ). Le centre et l'action tombent sur la même verticale de l'écran. Mêmes plongée (56°) et champ que la vue canonique. Code : `tools/camera-demo/` (mode d'emploi dans `LISEZMOI.md`).

- **Modes de rotation** : `continu` (θ suit la direction de l'action), `cran90` / `cran60` / `cran45` (crans calés sur l'angle canonique, hystérésis de 10°), `fixe` (témoin : angle canonique, la cible suit l'action en x et en z, donc un travelling latéral).
- Dans les modes qui tournent, la cible reste **sur le rayon** d'angle θ : c'est le modèle du propriétaire, sans travelling latéral. Avec les crans, l'action peut donc s'écarter du centre de l'écran, de côté.
- **Réglages par défaut des mesures** : zone morte de 4 tuiles, lissage par amortissement critique de 0,6 s, vitesse angulaire plafonnée à 90°/s, zoom moyen (rayon 28), action au centre de l'écran.
- **Scénarios** (pas fixe de 1/30 s ; le héros avance d'une tuile toutes les 110 ms, comme dans `src/main.ts`) :
  - S1 : du spawn à l'objectif ;
  - S2 : d'une salle à la salle opposée, en passant par le centre du plateau ;
  - S3 : le tour de toutes les salles ;
  - S4 : quatre héros jouent à tour de rôle (6 pas par tour). Ils se séparent vers quatre salles, puis se regroupent à l'objectif.
- **Graines** :
  - s46, la carte qui porte le plus de variantes `.tall` parmi s0…s99. Elle a été choisie par calcul avant toute capture et sert aux planches.
  - s1, la graine par défaut des démonstrations.
  - Occultation agrégée sur s0…s99.
- **Ce que mesure l'occultation** : la part des images où au moins un héros a une pièce de plus de 1,2 entre lui et la caméra. Deux tests :
  - « pied » : la règle VIS-1 du cœur (`shadowTiles`), appelée avec la direction caméra → pièce et le facteur cot(élévation) du moment ;
  - « torse » : un rayon de la caméra jusqu'au héros, à 1,5 de haut.

  Les colonnes « sans .tall » remplacent toutes les variantes hautes par leurs variantes basses. « + semis » compte aussi les arbres et les rochers.
- La projection de la maquette, qui sert aux mesures hors navigateur, a été comparée à celle de Babylon sur 237 images capturées. L'écart maximal est de 0,0001 pixel (`capture.json`).

## Les trois chiffres qui comptent

1. **Singularité : une rotation brusque à chaque passage près du centre, quel que soit le mode qui tourne.**
   - Dans S2 (passage à 0 tuile du centre), chaque mode tournant fait 104° à 172° de rotation en environ 2 s. La vitesse reste collée au plafond de 87 à 90°/s, avec une rotation brusque (plus de 60° en moins d'une seconde).
   - La géométrie l'explique : suivre un héros qui passe à la distance r du centre à la vitesse v demande jusqu'à v / r radians par seconde. À 9 tuiles par seconde, 90°/s ne suffit plus à moins de 5,7 tuiles du centre, et 45°/s à moins de 11,5 tuiles.
   - Le point singulier n'est donc pas un point mais un disque de 6 à 12 tuiles de rayon, presque la demi-hauteur du plateau actuel (15).
2. **Quatre héros : suivre le héros actif fait tourner le décor sans arrêt.**
   - S4 avec le point d'intérêt `actif` : 934° à 1 797° de rotation en 25 à 33 s, et 6 à 13 rotations brusques, dans tous les modes qui tournent. La caméra repart à chaque changement de tour.
   - Le barycentre tombe dans la zone morte pendant presque toute la dispersion (planches : « GELÉ » de t = 3 s à t = 18 s). La caméra ne tourne plus, mais des héros sortent du cadre : 76 à 91 % du temps à l'écran pour le plus mal loti sur s46.
   - Barycentre plus dézoom automatique : 96 à 100 % pour chaque héros.
3. **Occultation : la rotation double le pied caché, et les variantes `.tall` n'y sont pour rien.**
   - Sur s0…s99 (S1 et S3, 200 parcours par mode), le pied est caché en moyenne 2 % du temps en mode fixe, contre 3 à 5 % quand la caméra tourne. Les parcours qui ont au moins une image de torse caché passent de 25 à 36–46.
   - Remplacer toutes les `.tall` par leur variante basse change ces chiffres d'un point au plus.
   - Les pièces en cause sont des pièces sans variante basse : stèles (`gen.stele`), étals (`gen.stall`), tentes (`gen.tent`), puits, éboulis (`dgn.rubble`), et la tour (`gen.tower`, 4,5 de haut), seule à cacher un héros jusqu'au torse dans les planches.

Un quatrième chiffre pèse sur la suite :

- **Plateau agrandi et cible sur le rayon** : sur la mosaïque 108×60, avec des crans de 90°, le héros n'est à l'écran que 62 % du temps dans S2, 83 % dans S3 et 86 % dans S1. En continu, c'est 96 à 100 %.
- Avec des crans, l'action s'écarte de côté du rayon, et sans travelling latéral elle sort du cadre.

## Tableau scénario × mode (zoom moyen, réglages par défaut)

Colonnes : durée du scénario ; rotation totale parcourue ; vitesse angulaire max et au 95e centile ; rotations brusques (> 60° en < 1 s) ; changements de cran ; vitesse max de la cible (tuiles/s) ; part du temps où chaque héros est entièrement dans le cadre 16:9 ; occultation (part des images où au moins un héros est caché par une pièce > 1,2 : pied = ombre VIS-1 généralisée, torse = rayon) avec les variantes hautes, sans `.tall`, et avec le semis ; pièce la plus souvent en cause. PI = point d'intérêt (seulement significatif pour S4). Source : `metrics.json`, `tableau.md` (rejouable par `npx vite-node tools/camera-demo/probe.ts`).

### Graine s46 (69 poses, dont 9 variantes .tall)

- S1 : spawn (21,10) → objectif (7,21), 15 pas ; distance minimale au centre 6.4 tuiles
- S2 : salle 3 → centre (27,14) → salle 2, 36 pas ; distance minimale au centre 0.1 tuiles
- S3 : tour des 6 salles (1 → 2 → 5 → 4 → 3 → 0), 108 pas ; distance minimale au centre 3.0 tuiles
- S4 : 4 héros vers les salles 5, 2, 4, 0 puis l'objectif ; tours de 6 pas, 0,3 s entre deux tours ; distance minimale au centre 2.0 tuiles

| carte | scén. | mode | PI | durée (s) | rotation totale (°) | v. ang. max (°/s) | v. ang. p95 (°/s) | rot. brusques | chgts de cran | glissement max (t/s) | héros à l'écran | occ. pied | occ. torse | occ. pied sans .tall | occ. torse sans .tall | occ. torse + semis | pièce en cause (pied / torse) |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| s46 | S1 | fixe | actif | 3 | 0 | 0 | 0 | 0 | – | 10.3 | 100 % | 0 % | 0 % | 0 % | 0 % | 0 % | – / – |
| s46 | S1 | continu | actif | 3 | 58 | 51 | 50 | 0 | – | 10.9 | 100 % | 0 % | 0 % | 0 % | 0 % | 0 % | – / – |
| s46 | S1 | cran90 | actif | 3 | 90 | 86 | 84 | 1 | 1 | 12.9 | 100 % | 0 % | 0 % | 0 % | 0 % | 0 % | – / – |
| s46 | S1 | cran60 | actif | 3 | 0 | 0 | 0 | 0 | 0 | 6.5 | 100 % | 4 % | 2 % | 4 % | 2 % | 2 % | gen.tower / gen.tower |
| s46 | S1 | cran45 | actif | 3 | 45 | 55 | 52 | 0 | 1 | 10.5 | 100 % | 0 % | 0 % | 0 % | 0 % | 0 % | – / – |
| s46 | S2 | fixe | actif | 5 | 0 | 0 | 0 | 0 | – | 9.9 | 100 % | 0 % | 0 % | 0 % | 0 % | 0 % | – / – |
| s46 | S2 | continu | actif | 5 | 167 | 87 | 87 | 1 | – | 19.9 | 95 % | 0 % | 0 % | 0 % | 0 % | 0 % | – / – |
| s46 | S2 | cran90 | actif | 5 | 172 | 87 | 87 | 1 | 1 | 16.9 | 92 % | 0 % | 0 % | 0 % | 0 % | 1 % | – / – |
| s46 | S2 | cran60 | actif | 5 | 172 | 87 | 87 | 1 | 1 | 17.8 | 100 % | 0 % | 0 % | 0 % | 0 % | 1 % | – / – |
| s46 | S2 | cran45 | actif | 5 | 172 | 87 | 87 | 1 | 1 | 16.9 | 92 % | 0 % | 0 % | 0 % | 0 % | 1 % | – / – |
| s46 | S3 | fixe | actif | 13 | 0 | 0 | 0 | 0 | – | 9.5 | 100 % | 6 % | 0 % | 6 % | 0 % | 0 % | gen.stele / – |
| s46 | S3 | continu | actif | 13 | 359 | 87 | 79 | 1 | – | 14.3 | 100 % | 12 % | 2 % | 12 % | 2 % | 2 % | gen.stele / gen.tower |
| s46 | S3 | cran90 | actif | 13 | 270 | 86 | 83 | 3 | 3 | 15.0 | 100 % | 9 % | 2 % | 9 % | 2 % | 2 % | gen.stele / gen.tower |
| s46 | S3 | cran60 | actif | 13 | 360 | 87 | 81 | 1 | 5 | 18.6 | 100 % | 9 % | 2 % | 9 % | 2 % | 2 % | gen.stele / gen.tower |
| s46 | S3 | cran45 | actif | 13 | 360 | 87 | 84 | 1 | 7 | 17.1 | 100 % | 14 % | 2 % | 14 % | 2 % | 2 % | gen.stele / gen.tower |
| s46 | S4 | fixe | actif | 33 | 0 | 0 | 0 | 0 | – | 41.9 | 83 % / 93 % / 98 % / 93 % | 15 % | 0 % | 15 % | 0 % | 1 % | gen.stele / – |
| s46 | S4 | fixe | meneur | 33 | 0 | 0 | 0 | 0 | – | 8.0 | 100 % / 100 % / 100 % / 89 % | 19 % | 0 % | 19 % | 0 % | 1 % | gen.stele / – |
| s46 | S4 | fixe | barycentre | 33 | 0 | 0 | 0 | 0 | – | 2.1 | 100 % / 100 % / 100 % / 100 % | 14 % | 0 % | 14 % | 0 % | 1 % | gen.stele / – |
| s46 | S4 | fixe | bary-dezoom | 33 | 0 | 0 | 0 | 0 | – | 2.1 | 100 % / 100 % / 100 % / 100 % | 14 % | 0 % | 14 % | 0 % | 1 % | gen.stele / – |
| s46 | S4 | continu | actif | 33 | 1797 | 87 | 87 | 12 | – | 22.9 | 87 % / 100 % / 94 % / 90 % | 11 % | 0 % | 11 % | 0 % | 0 % | gen.stele / – |
| s46 | S4 | continu | meneur | 33 | 323 | 87 | 45 | 1 | – | 8.0 | 100 % / 100 % / 100 % / 100 % | 21 % | 0 % | 21 % | 0 % | 0 % | gen.stele / – |
| s46 | S4 | continu | barycentre | 33 | 319 | 87 | 68 | 1 | – | 5.5 | 78 % / 96 % / 100 % / 91 % | 17 % | 0 % | 17 % | 0 % | 0 % | gen.stele / – |
| s46 | S4 | continu | bary-dezoom | 33 | 319 | 87 | 68 | 1 | – | 5.5 | 97 % / 98 % / 100 % / 98 % | 17 % | 0 % | 17 % | 0 % | 0 % | gen.stele / – |
| s46 | S4 | cran90 | actif | 33 | 1742 | 87 | 87 | 13 | 25 | 23.3 | 88 % / 100 % / 93 % / 91 % | 12 % | 0 % | 12 % | 0 % | 0 % | gen.stele / – |
| s46 | S4 | cran90 | meneur | 33 | 270 | 86 | 72 | 3 | 3 | 13.9 | 100 % / 100 % / 99 % / 100 % | 2 % | 0 % | 2 % | 0 % | 0 % | gen.stele / – |
| s46 | S4 | cran90 | barycentre | 33 | 270 | 86 | 72 | 3 | 3 | 7.8 | 91 % / 94 % / 100 % / 100 % | 2 % | 0 % | 2 % | 0 % | 0 % | gen.stele / – |
| s46 | S4 | cran90 | bary-dezoom | 33 | 270 | 86 | 72 | 3 | 3 | 7.8 | 98 % / 97 % / 100 % / 100 % | 2 % | 0 % | 2 % | 0 % | 0 % | gen.stele / – |
| s46 | S4 | cran60 | actif | 33 | 1674 | 87 | 87 | 10 | 29 | 22.3 | 85 % / 100 % / 92 % / 86 % | 10 % | 0 % | 10 % | 0 % | 0 % | gen.stele / – |
| s46 | S4 | cran60 | meneur | 33 | 300 | 87 | 72 | 1 | 3 | 12.2 | 100 % / 100 % / 99 % / 100 % | 13 % | 0 % | 13 % | 0 % | 0 % | gen.stele / – |
| s46 | S4 | cran60 | barycentre | 33 | 300 | 87 | 75 | 1 | 3 | 6.0 | 76 % / 100 % / 100 % / 90 % | 19 % | 0 % | 19 % | 0 % | 0 % | gen.stele / – |
| s46 | S4 | cran60 | bary-dezoom | 33 | 300 | 87 | 75 | 1 | 3 | 6.0 | 96 % / 100 % / 100 % / 97 % | 19 % | 0 % | 19 % | 0 % | 0 % | gen.stele / – |
| s46 | S4 | cran45 | actif | 33 | 1782 | 87 | 87 | 11 | 37 | 23.4 | 88 % / 100 % / 94 % / 90 % | 11 % | 0 % | 11 % | 0 % | 0 % | gen.stele / – |
| s46 | S4 | cran45 | meneur | 33 | 315 | 87 | 67 | 1 | 5 | 12.5 | 100 % / 100 % / 100 % / 100 % | 22 % | 0 % | 22 % | 0 % | 0 % | gen.stele / – |
| s46 | S4 | cran45 | barycentre | 33 | 315 | 87 | 81 | 2 | 3 | 14.7 | 77 % / 100 % / 100 % / 88 % | 13 % | 0 % | 13 % | 0 % | 0 % | gen.stele / – |
| s46 | S4 | cran45 | bary-dezoom | 33 | 315 | 87 | 81 | 2 | 3 | 14.7 | 96 % / 100 % / 100 % / 97 % | 12 % | 0 % | 12 % | 0 % | 0 % | gen.stele / – |

### Graine s1 (70 poses, dont 0 variantes .tall)

- S1 : spawn (15,24) → objectif (27,10), 18 pas ; distance minimale au centre 3.7 tuiles
- S2 : salle 0 → centre (26,14) → salle 4, 27 pas ; distance minimale au centre 0.0 tuiles
- S3 : tour des 6 salles (3 → 0 → 1 → 2 → 5 → 4), 93 pas ; distance minimale au centre 3.0 tuiles
- S4 : 4 héros vers les salles 2, 0, 4, 5 puis l'objectif ; tours de 6 pas, 0,3 s entre deux tours ; distance minimale au centre 2.0 tuiles

| carte | scén. | mode | PI | durée (s) | rotation totale (°) | v. ang. max (°/s) | v. ang. p95 (°/s) | rot. brusques | chgts de cran | glissement max (t/s) | héros à l'écran | occ. pied | occ. torse | occ. pied sans .tall | occ. torse sans .tall | occ. torse + semis | pièce en cause (pied / torse) |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| s1 | S1 | fixe | actif | 4 | 0 | 0 | 0 | 0 | – | 9.7 | 100 % | 0 % | 0 % | 0 % | 0 % | 0 % | – / – |
| s1 | S1 | continu | actif | 4 | 136 | 87 | 86 | 1 | – | 10.9 | 100 % | 0 % | 0 % | 0 % | 0 % | 0 % | – / – |
| s1 | S1 | cran90 | actif | 4 | 83 | 86 | 83 | 1 | 1 | 10.1 | 100 % | 0 % | 0 % | 0 % | 0 % | 0 % | – / – |
| s1 | S1 | cran60 | actif | 4 | 112 | 85 | 82 | 1 | 2 | 12.8 | 100 % | 0 % | 0 % | 0 % | 0 % | 0 % | – / – |
| s1 | S1 | cran45 | actif | 4 | 129 | 85 | 82 | 1 | 3 | 12.5 | 100 % | 0 % | 0 % | 0 % | 0 % | 0 % | – / – |
| s1 | S2 | fixe | actif | 5 | 0 | 0 | 0 | 0 | – | 9.9 | 100 % | 0 % | 0 % | 0 % | 0 % | 0 % | – / – |
| s1 | S2 | continu | actif | 5 | 121 | 87 | 87 | 1 | – | 9.9 | 100 % | 3 % | 0 % | 3 % | 0 % | 0 % | dgn.rubble / – |
| s1 | S2 | cran90 | actif | 5 | 167 | 87 | 86 | 1 | 2 | 10.1 | 100 % | 8 % | 0 % | 8 % | 0 % | 0 % | dgn.rubble / – |
| s1 | S2 | cran60 | actif | 5 | 104 | 87 | 87 | 1 | 1 | 9.7 | 100 % | 0 % | 0 % | 0 % | 0 % | 0 % | – / – |
| s1 | S2 | cran45 | actif | 5 | 104 | 87 | 87 | 1 | 2 | 9.8 | 100 % | 0 % | 0 % | 0 % | 0 % | 0 % | – / – |
| s1 | S3 | fixe | actif | 12 | 0 | 0 | 0 | 0 | – | 9.8 | 100 % | 4 % | 0 % | 4 % | 0 % | 0 % | gen.stele / – |
| s1 | S3 | continu | actif | 12 | 360 | 87 | 85 | 2 | – | 13.1 | 100 % | 5 % | 1 % | 5 % | 1 % | 1 % | gen.column.full / gen.column.full |
| s1 | S3 | cran90 | actif | 12 | 358 | 87 | 87 | 2 | 4 | 14.3 | 100 % | 6 % | 1 % | 6 % | 1 % | 1 % | gen.column.full / gen.column.full |
| s1 | S3 | cran60 | actif | 12 | 358 | 87 | 85 | 2 | 5 | 15.7 | 100 % | 5 % | 1 % | 5 % | 1 % | 1 % | gen.column.full / gen.column.full |
| s1 | S3 | cran45 | actif | 12 | 402 | 87 | 85 | 2 | 8 | 16.0 | 100 % | 4 % | 1 % | 4 % | 1 % | 1 % | gen.column.full / gen.column.full |
| s1 | S4 | fixe | actif | 25 | 0 | 0 | 0 | 0 | – | 31.3 | 96 % / 100 % / 98 % / 92 % | 4 % | 0 % | 4 % | 0 % | 0 % | gen.stele / – |
| s1 | S4 | fixe | meneur | 25 | 0 | 0 | 0 | 0 | – | 6.9 | 100 % / 100 % / 100 % / 100 % | 1 % | 0 % | 1 % | 0 % | 0 % | gen.stele / – |
| s1 | S4 | fixe | barycentre | 25 | 0 | 0 | 0 | 0 | – | 2.4 | 100 % / 100 % / 100 % / 100 % | 1 % | 0 % | 1 % | 0 % | 0 % | gen.stele / – |
| s1 | S4 | fixe | bary-dezoom | 25 | 0 | 0 | 0 | 0 | – | 2.4 | 100 % / 100 % / 100 % / 100 % | 1 % | 0 % | 1 % | 0 % | 0 % | gen.stele / – |
| s1 | S4 | continu | actif | 25 | 1039 | 87 | 87 | 6 | – | 29.5 | 100 % / 99 % / 100 % / 100 % | 20 % | 0 % | 20 % | 0 % | 0 % | gen.well / – |
| s1 | S4 | continu | meneur | 25 | 284 | 87 | 75 | 1 | – | 10.8 | 100 % / 91 % / 100 % / 99 % | 11 % | 0 % | 11 % | 0 % | 0 % | gen.well / – |
| s1 | S4 | continu | barycentre | 25 | 248 | 87 | 69 | 1 | – | 6.8 | 100 % / 87 % / 100 % / 96 % | 17 % | 0 % | 17 % | 0 % | 0 % | gen.well / – |
| s1 | S4 | continu | bary-dezoom | 25 | 248 | 87 | 69 | 1 | – | 6.8 | 100 % / 99 % / 100 % / 98 % | 18 % | 0 % | 18 % | 0 % | 0 % | gen.well / – |
| s1 | S4 | cran90 | actif | 25 | 934 | 87 | 85 | 6 | 16 | 31.4 | 100 % / 100 % / 98 % / 91 % | 10 % | 0 % | 10 % | 0 % | 0 % | gen.well / – |
| s1 | S4 | cran90 | meneur | 25 | 270 | 87 | 85 | 2 | 2 | 11.4 | 100 % / 88 % / 100 % / 98 % | 8 % | 0 % | 8 % | 0 % | 0 % | gen.stall / – |
| s1 | S4 | cran90 | barycentre | 25 | 260 | 87 | 85 | 2 | 2 | 6.5 | 100 % / 82 % / 100 % / 97 % | 12 % | 0 % | 12 % | 0 % | 0 % | gen.stele / – |
| s1 | S4 | cran90 | bary-dezoom | 25 | 260 | 87 | 85 | 2 | 2 | 6.5 | 100 % / 99 % / 100 % / 99 % | 12 % | 0 % | 12 % | 0 % | 0 % | gen.stele / – |
| s1 | S4 | cran60 | actif | 25 | 975 | 87 | 87 | 7 | 18 | 31.6 | 98 % / 100 % / 100 % / 98 % | 22 % | 0 % | 22 % | 0 % | 0 % | gen.well / – |
| s1 | S4 | cran60 | meneur | 25 | 236 | 87 | 82 | 1 | 2 | 11.3 | 100 % / 100 % / 100 % / 99 % | 5 % | 0 % | 5 % | 0 % | 0 % | gen.stall / – |
| s1 | S4 | cran60 | barycentre | 25 | 180 | 87 | 82 | 1 | 1 | 6.9 | 100 % / 94 % / 100 % / 96 % | 8 % | 0 % | 8 % | 0 % | 0 % | gen.stele / – |
| s1 | S4 | cran60 | bary-dezoom | 25 | 180 | 87 | 82 | 1 | 1 | 6.9 | 100 % / 99 % / 100 % / 98 % | 7 % | 0 % | 7 % | 0 % | 0 % | gen.stele / – |
| s1 | S4 | cran45 | actif | 25 | 1040 | 87 | 87 | 7 | 23 | 29.0 | 100 % / 99 % / 100 % / 100 % | 19 % | 0 % | 19 % | 0 % | 0 % | gen.well / – |
| s1 | S4 | cran45 | meneur | 25 | 312 | 87 | 82 | 1 | 4 | 11.4 | 100 % / 88 % / 100 % / 98 % | 6 % | 0 % | 6 % | 0 % | 0 % | gen.stall / – |
| s1 | S4 | cran45 | barycentre | 25 | 180 | 87 | 56 | 1 | 2 | 6.8 | 100 % / 99 % / 100 % / 96 % | 15 % | 0 % | 15 % | 0 % | 0 % | gen.well / – |
| s1 | S4 | cran45 | bary-dezoom | 25 | 180 | 87 | 56 | 1 | 2 | 6.8 | 100 % / 99 % / 100 % / 96 % | 15 % | 0 % | 15 % | 0 % | 0 % | gen.well / – |

### Taille d'une tuile à l'écran (1920×1080, pixels)

| zoom | fixe | continu | rayon (fixe) | rayon (continu) |
|---|---|---|---|---|
| entier | 26.3 | 19.6 | 48.5 | 65.3 |
| moyen | 45.6 | 45.6 | 28 | 28 |
| proche | 71 | 71 | 18 | 18 |

### Occultation agrégée sur s0…s99 (S1 et S3, un héros, zoom moyen)

| mode | parcours | occ. pied (moy.) | occ. torse (moy.) | occ. pied sans .tall | occ. torse sans .tall | occ. torse + semis | parcours avec pied caché ≥ 1 image | parcours avec torse caché ≥ 1 image |
|---|---|---|---|---|---|---|---|---|
| fixe | 200 | 2 % | 0 % | 2 % | 0 % | 0 % | 92 | 25 |
| continu | 200 | 4 % | 0 % | 4 % | 0 % | 1 % | 120 | 46 |
| cran90 | 200 | 4 % | 0 % | 3 % | 0 % | 1 % | 111 | 36 |
| cran60 | 200 | 4 % | 1 % | 4 % | 1 % | 1 % | 125 | 42 |
| cran45 | 200 | 4 % | 0 % | 3 % | 0 % | 1 % | 110 | 43 |

Sous-ensemble des cartes qui portent au moins une variante .tall :

| mode | parcours | occ. pied (moy.) | occ. torse (moy.) | occ. pied sans .tall | occ. torse sans .tall | occ. torse + semis | parcours avec pied caché ≥ 1 image | parcours avec torse caché ≥ 1 image |
|---|---|---|---|---|---|---|---|---|
| fixe | 74 | 2 % | 0 % | 2 % | 0 % | 0 % | 33 | 6 |
| continu | 74 | 4 % | 1 % | 3 % | 1 % | 1 % | 45 | 21 |
| cran90 | 74 | 4 % | 1 % | 4 % | 1 % | 1 % | 43 | 17 |
| cran60 | 74 | 5 % | 1 % | 4 % | 1 % | 1 % | 48 | 18 |
| cran45 | 74 | 3 % | 1 % | 3 % | 1 % | 1 % | 43 | 21 |

Pièces le plus souvent en cause (pied, nombre de parcours où elles sont premières) : cran60:gen.stele (41), fixe:gen.stele (40), cran90:gen.stele (38), continu:gen.stele (36), cran45:gen.stele (36), continu:gen.stall (18), cran60:gen.stall (17), cran45:gen.stall (15), continu:gen.tent (14), cran90:gen.stall (14), cran60:gen.tent (12), cran45:gen.tent (12)

### Sensibilité (mode continu) : zone morte (tuiles) × durée de lissage (s)

| carte | scén. | mode | PI | durée (s) | rotation totale (°) | v. ang. max (°/s) | v. ang. p95 (°/s) | rot. brusques | chgts de cran | glissement max (t/s) | héros à l'écran | occ. pied | occ. torse | occ. pied sans .tall | occ. torse sans .tall | occ. torse + semis | pièce en cause (pied / torse) | zone morte | lissage |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| s1 | S2 | continu | actif | 5 | 174 | 85 | 85 | 1 | – | 10.8 | 100 % | 24 % | 0 % | 24 % | 0 % | 0 % | dgn.rubble / – | 0 | 0.3 |
| s1 | S2 | continu | actif | 5 | 164 | 87 | 87 | 1 | – | 10.7 | 100 % | 23 % | 0 % | 23 % | 0 % | 0 % | dgn.rubble / – | 0 | 0.6 |
| s1 | S2 | continu | actif | 5 | 137 | 85 | 83 | 1 | – | 10.9 | 100 % | 16 % | 0 % | 16 % | 0 % | 0 % | dgn.rubble / – | 0 | 1.2 |
| s1 | S2 | continu | actif | 5 | 127 | 85 | 85 | 1 | – | 10.8 | 100 % | 7 % | 0 % | 7 % | 0 % | 0 % | dgn.rubble / – | 4 | 0.3 |
| s1 | S2 | continu | actif | 5 | 121 | 87 | 87 | 1 | – | 9.9 | 100 % | 3 % | 0 % | 3 % | 0 % | 0 % | dgn.rubble / – | 4 | 0.6 |
| s1 | S2 | continu | actif | 5 | 103 | 85 | 83 | 1 | – | 8.3 | 100 % | 1 % | 0 % | 1 % | 0 % | 0 % | dgn.rubble / – | 4 | 1.2 |
| s1 | S2 | continu | actif | 5 | 7 | 9 | 8 | 0 | – | 10.8 | 100 % | 0 % | 0 % | 0 % | 0 % | 0 % | – / – | 8 | 0.3 |
| s1 | S2 | continu | actif | 5 | 6 | 5 | 5 | 0 | – | 9.9 | 100 % | 0 % | 0 % | 0 % | 0 % | 0 % | – / – | 8 | 0.6 |
| s1 | S2 | continu | actif | 5 | 5 | 3 | 3 | 0 | – | 8.0 | 100 % | 0 % | 0 % | 0 % | 0 % | 0 % | – / – | 8 | 1.2 |
| s1 | S2 | continu | actif | 5 | 52 | 29 | 29 | 0 | – | 9.9 | 100 % | 0 % | 0 % | 0 % | 0 % | 0 % | – / – | 4 | 0.6 |
| s1 | S2 | continu | actif | 5 | 69 | 44 | 44 | 0 | – | 9.9 | 100 % | 0 % | 0 % | 0 % | 0 % | 0 % | – / – | 4 | 0.6 |
| s1 | S2 | continu | actif | 5 | 6 | 5 | 5 | 0 | – | 9.9 | 100 % | 0 % | 0 % | 0 % | 0 % | 0 % | – / – | 8 | 0.6 |
| s1 | S2 | continu | actif | 5 | 6 | 5 | 5 | 0 | – | 9.9 | 100 % | 0 % | 0 % | 0 % | 0 % | 0 % | – / – | 8 | 0.6 |
| s1 | S4 | continu | barycentre | 25 | 490 | 85 | 85 | 2 | – | 3.7 | 100 % / 100 % / 100 % / 100 % | 12 % | 0 % | 12 % | 0 % | 0 % | gen.well / – | 0 | 0.3 |
| s1 | S4 | continu | barycentre | 25 | 408 | 87 | 72 | 1 | – | 2.5 | 100 % / 100 % / 100 % / 100 % | 11 % | 0 % | 11 % | 0 % | 0 % | gen.well / – | 0 | 0.6 |
| s1 | S4 | continu | barycentre | 25 | 302 | 76 | 55 | 1 | – | 1.9 | 100 % / 100 % / 100 % / 100 % | 6 % | 0 % | 6 % | 0 % | 0 % | gen.well / – | 0 | 1.2 |
| s1 | S4 | continu | barycentre | 25 | 269 | 85 | 84 | 1 | – | 8.5 | 100 % / 87 % / 100 % / 98 % | 16 % | 0 % | 16 % | 0 % | 0 % | gen.well / – | 4 | 0.3 |
| s1 | S4 | continu | barycentre | 25 | 248 | 87 | 69 | 1 | – | 6.8 | 100 % / 87 % / 100 % / 96 % | 17 % | 0 % | 17 % | 0 % | 0 % | gen.well / – | 4 | 0.6 |
| s1 | S4 | continu | barycentre | 25 | 225 | 84 | 55 | 1 | – | 4.9 | 100 % / 93 % / 100 % / 95 % | 13 % | 0 % | 13 % | 0 % | 0 % | gen.stele / – | 4 | 1.2 |
| s1 | S4 | continu | barycentre | 25 | 12 | 8 | 4 | 0 | – | 3.0 | 100 % / 95 % / 100 % / 100 % | 11 % | 0 % | 11 % | 0 % | 0 % | gen.stele / – | 8 | 0.3 |
| s1 | S4 | continu | barycentre | 25 | 10 | 6 | 3 | 0 | – | 2.4 | 100 % / 96 % / 100 % / 100 % | 11 % | 0 % | 11 % | 0 % | 0 % | gen.stele / – | 8 | 0.6 |
| s1 | S4 | continu | barycentre | 25 | 7 | 4 | 2 | 0 | – | 1.8 | 100 % / 98 % / 100 % / 100 % | 11 % | 0 % | 11 % | 0 % | 0 % | gen.stele / – | 8 | 1.2 |
| s1 | S4 | continu | barycentre | 25 | 235 | 29 | 29 | 0 | – | 3.4 | 100 % / 86 % / 100 % / 100 % | 16 % | 0 % | 16 % | 0 % | 0 % | gen.stele / – | 4 | 0.6 |
| s1 | S4 | continu | barycentre | 25 | 239 | 44 | 44 | 0 | – | 3.6 | 100 % / 86 % / 100 % / 99 % | 20 % | 0 % | 20 % | 0 % | 0 % | gen.well / – | 4 | 0.6 |
| s1 | S4 | continu | barycentre | 25 | 10 | 6 | 3 | 0 | – | 2.4 | 100 % / 96 % / 100 % / 100 % | 11 % | 0 % | 11 % | 0 % | 0 % | gen.stele / – | 8 | 0.6 |
| s1 | S4 | continu | barycentre | 25 | 10 | 6 | 3 | 0 | – | 2.4 | 100 % / 96 % / 100 % / 100 % | 11 % | 0 % | 11 % | 0 % | 0 % | gen.stele / – | 8 | 0.6 |

### C5 — plateau agrandi 108×60 (mosaïque en miroir de s1)

Zoom « entier » : {"fixe_radius":97,"fixe_tilePx":13.2,"continu_radius":124.8,"continu_tilePx":10.2}

- S1 : spawn (15,24) → objectif (80,49), 77 pas ; distance minimale au centre 7.2 tuiles
- S2 : salle 0 → centre (54,30) → salle 18, 99 pas ; distance minimale au centre 0.1 tuiles
- S3 : tour des 24 salles (3 → 5 → 0 → 4 → 1 → 2 → 8 → 7 → 10 → 6 → 11 → 9 → 21 → 18 → 22 → 23 → 19 → 20 → 14 → 17 → 13 → 16 → 12 → 15), 468 pas ; distance minimale au centre 12.4 tuiles
- S4 : 4 héros vers les salles 18, 8, 14, 6 puis l'objectif ; tours de 6 pas, 0,3 s entre deux tours ; distance minimale au centre 0.2 tuiles

| carte | scén. | mode | PI | durée (s) | rotation totale (°) | v. ang. max (°/s) | v. ang. p95 (°/s) | rot. brusques | chgts de cran | glissement max (t/s) | héros à l'écran | occ. pied | occ. torse | occ. pied sans .tall | occ. torse sans .tall | occ. torse + semis | pièce en cause (pied / torse) |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| s1-mosaique-108x60 | S1 | fixe | actif | 10 | 0 | 0 | 0 | 0 | – | 10.6 | 100 % | 11 % | 0 % | 11 % | 0 % | 2 % | gen.stall / – |
| s1-mosaique-108x60 | S1 | continu | actif | 10 | 151 | 55 | 50 | 0 | – | 11.5 | 100 % | 0 % | 0 % | 0 % | 0 % | 2 % | – / – |
| s1-mosaique-108x60 | S1 | cran90 | actif | 10 | 90 | 86 | 73 | 1 | 1 | 11.8 | 86 % | 11 % | 0 % | 11 % | 0 % | 3 % | gen.stall / – |
| s1-mosaique-108x60 | S2 | fixe | actif | 12 | 0 | 0 | 0 | 0 | – | 11.9 | 100 % | 0 % | 0 % | 0 % | 0 % | 2 % | gen.totem / – |
| s1-mosaique-108x60 | S2 | continu | actif | 12 | 240 | 87 | 87 | 1 | – | 22.7 | 96 % | 7 % | 0 % | 7 % | 0 % | 0 % | gen.totem / – |
| s1-mosaique-108x60 | S2 | cran90 | actif | 12 | 180 | 87 | 87 | 1 | 1 | 22.9 | 62 % | 0 % | 0 % | 0 % | 0 % | 0 % | – / – |
| s1-mosaique-108x60 | S3 | fixe | actif | 53 | 0 | 0 | 0 | 0 | – | 11.5 | 100 % | 3 % | 0 % | 3 % | 0 % | 1 % | gen.well / gen.column.full |
| s1-mosaique-108x60 | S3 | continu | actif | 53 | 427 | 32 | 29 | 0 | – | 11.5 | 100 % | 3 % | 0 % | 3 % | 0 % | 0 % | gen.column.full / gen.column.full |
| s1-mosaique-108x60 | S3 | cran90 | actif | 53 | 360 | 86 | 63 | 4 | 4 | 30.3 | 83 % | 2 % | 0 % | 2 % | 0 % | 0 % | gen.well / – |
| s1-mosaique-108x60 | S4 | fixe | bary-dezoom | 68 | 0 | 0 | 0 | 0 | – | 2.3 | 98 % / 100 % / 95 % / 100 % | 26 % | 0 % | 26 % | 0 % | 14 % | gen.stall / gen.stele |
| s1-mosaique-108x60 | S4 | continu | bary-dezoom | 68 | 235 | 24 | 14 | 0 | – | 2.3 | 100 % / 98 % / 100 % / 97 % | 9 % | 0 % | 9 % | 0 % | 1 % | gen.stall / – |
| s1-mosaique-108x60 | S4 | cran90 | bary-dezoom | 68 | 180 | 86 | 9 | 2 | 2 | 7.5 | 98 % / 98 % / 100 % / 98 % | 6 % | 0 % | 6 % | 0 % | 1 % | dgn.rubble / – |

## Ce que montrent les planches (regardées une à une)

Planches dans ce dossier. Chacune montre 12 images à intervalles réguliers, avec en légende le temps, θ, la vitesse angulaire, l'état de la zone morte (« GELÉ ») et, pour chaque héros, s'il est dans le cadre (« HORS » sinon) et s'il est caché (« pied » ou « TORSE »).

Repères visibles dans l'image :
- le mât rose marque le centre du plateau ;
- l'anneau rose marque la zone morte (4 tuiles) ;
- la boule jaune marque le point d'intérêt ;
- un anneau de couleur est posé sous chaque héros.

### Risque 1 — singularité au centre (`planche-S2-*.jpg`)

- **`fixe`** : aucune rotation. Avec le lissage de 0,6 s, la cible traîne derrière le héros, qui finit dans le quart haut-droit de l'image. Aucun saut.
- **`continu`** :
  - de t = 0 à 3 s, l'angle est stable (−160° à −166°), puis gelé dans la zone morte ;
  - à la sortie (t = 3,5 s), il part à 83–87°/s et fait environ 150° en 1,5 s ;
  - à t = 4,4 s, le héros est **hors cadre**, en bas à gauche, pendant la rotation ;
  - tout le décor défile d'un coup : le lac violet passe du haut-droit au bas de l'image en trois vignettes ;
  - à t = 5,4 s, l'image s'est stabilisée de l'autre côté.
- **`cran90`** :
  - même scénario, avec une rotation de −168° à +4° (deux crans) entre 3,5 et 5,4 s ;
  - à t = 4,4 s, le héros est **hors cadre** sur le bord droit ;
  - à t = 4,9 s, il est en bas à droite, loin du centre de l'image : c'est l'écart latéral propre aux crans.
- **`cran60`** :
  - même bascule de −138° à +34° ;
  - le héros reste dans le cadre, mais sur la moitié droite de l'image pendant toute la rotation.
- **Lecture** : dans tous les modes qui tournent, la sortie de la zone morte déclenche une rotation d'environ 150° à vitesse maximale. La zone morte ne supprime pas la bascule, elle la retarde jusqu'à la sortie du disque.
- **Sensibilité (s1)** :
  - zone morte de 8 tuiles : le héros traverse sans rotation (5 à 7° au total) ;
  - plafond à 45°/s : aucune rotation brusque, et le héros reste à l'écran 100 % du temps ;
  - en contrepartie, l'alignement centre-action n'est rétabli qu'après coup.

### Risque 2 — quatre héros (`planche-S4-*.jpg`)

- **`fixe` + barycentre** :
  - les quatre héros sont dans le cadre sur les 12 images ;
  - le plateau de 54×30 est presque entier au zoom moyen, donc la caméra fixe suffit ici.
- **`continu` + barycentre** :
  - la caméra est gelée de 3 à 18 s, car le barycentre est dans la zone morte ;
  - au milieu, entre t = 9 et 12 s, la seule sortie du disque fait passer θ de 135° à −2° ;
  - des héros sont **hors cadre** à t = 9, 12, 15 et 18 s (héros 4, puis 2, puis 1) ;
  - au regroupement (t ≥ 24 s), l'image est lisible.
- **`continu` + barycentre + dézoom** :
  - mêmes angles, mais le rayon monte jusqu'à 36,7 (au lieu de 28) pendant la dispersion, et plus aucun héros ne sort du cadre ;
  - les héros rapetissent : environ 35 pixels par tuile au plus fort, au lieu de 46.
- **`continu` + actif** :
  - la caméra tourne à 54–87°/s sur la moitié des vignettes, une bascule à chaque tour de jeu ;
  - on ne garde aucun repère d'une vignette à l'autre.
- **`cran90` / `cran60` + barycentre** : mêmes gels, mêmes sorties de cadre ponctuelles (héros 1 ou 2), et une bascule de 90° à 120° au regroupement.

### Risque 3 — occultation (`occultation-*.jpg`, `planche-S3-*.jpg`)

- **`occultation-S3-continu.jpg`** (1920×1080, t = 9,8 s, θ = −166°, caméra à l'ouest) :
  - le héros est **derrière la tour** (`gen.tower`) ;
  - on ne voit de lui que l'anneau bleu de part et d'autre de la tour, et un bout de cape rouge.
- **`planche-S3-fixe.jpg`** : au même endroit (t = 9,7 s), la caméra canonique voit le héros devant la tour. L'habillage a été posé pour cette direction.
- **`occultation-S1-cran60.jpg`** : même tour, même effet, vu depuis le cran 162°.
- **Ailleurs** : les « pied » caché des légendes viennent surtout de stèles et d'étals. À l'image, le héros de 2,5 dépasse largement ; on ne le perd pas.
- **Murs** : aucun mur `.tall` ne cache un héros sur les planches. Les parcours passent au centre des salles, à plus de 3 tuiles des murs nord : l'ombre d'un mur de 2 de haut est de 3 tuiles.
- **Non essayé** : un héros qui longe un mur haut par l'intérieur de la salle (essai en direct à faire).

### Risque 4 — confort (toutes les planches, captures `zoom-*.jpg`)

Ce qui se voit sur des images fixes :
- **Rotations** : quand la caméra tourne, tout l'écran change à la fois. Le lac, les tours et les bords du plateau échangent leur place en 2 s (S2, S4 actif).
- **Bord du plateau** : en mode tournant, le bord le plus proche de la caméra entre dans le bas de l'image, avec le vide noir dans les coins (S1 continu, t ≥ 2,3 s ; S3 et S4 aussi).
- **Zoom `entier`** :
  - quand la caméra tourne, le plateau 54×30 n'est plus cadré dans sa longueur : 20 pixels par tuile, contre 26 en vue canonique (`zoom-entier-S1.jpg`) ;
  - sur la mosaïque 108×60, c'est 13 pixels par tuile (`zoom-entier-mosaique.jpg`) : illisible sur un téléviseur.
- **Zooms `moyen` et `proche`** : 46 et 71 pixels par tuile. `zoom-proche-S1.jpg` montre le chevalier en gros plan : très lisible, mais l'image ne couvre plus qu'environ 27 tuiles de large à la hauteur du héros.

Ce qui ne se voit pas : l'effet d'un déplacement de toute l'image sur un écran de 1,5 m, à 2 m de distance. Les vitesses mesurées le bornent, sans dire s'il est supportable. En continu, la vitesse angulaire au 95e centile est au plafond (85 à 87°/s) dans S2 et S4-actif sur les deux graines, et dans S1 et S3 sur s1.

## Paragraphes par risque

**Singularité.**
- Les chiffres et les planches concordent. Chaque passage à moins de 6 tuiles du centre (pour 90°/s) déclenche une rotation de 100° à 170° à vitesse maximale.
- La zone morte la déplace à la sortie du disque, elle ne la supprime pas.
- Les crans ne l'évitent pas non plus : un passage par le centre change de deux crans d'un coup (180° en cran90) et fait sortir le héros du cadre.
- Seules deux combinaisons donnent zéro rotation brusque dans S2 :
  - une zone morte d'au moins 8 tuiles ;
  - ou un plafond à 45°/s. Le héros reste alors dans le cadre, mais l'alignement centre-action n'est rétabli qu'après coup.

**Quatre héros.**
- Le point d'intérêt `actif` est exclu : il cumule 1 000 à 1 800° de rotation par partie.
- Le barycentre est bien sur le point singulier, comme prévu : il est gelé la plupart du temps, ce qui supprime les rotations mais fait sortir des héros du cadre.
- Le dézoom automatique ramène tous les héros à 96–100 % du temps à l'écran, au prix de héros plus petits (jusqu'à environ 35 pixels par tuile au lieu de 46).
- Le meneur fait aussi bien sur s46 (100 %), moins bien sur s1 (88 à 91 % pour un héros).

**Occultation.**
- Faire tourner la caméra fait passer le pied caché de 2 % à 4 % en moyenne, et met des torses cachés dans un parcours sur cinq environ, au lieu d'un sur huit.
- Les variantes `.tall` ne sont pas le problème mesuré. Les responsables sont les pièces de plus de 1,2 sans variante basse, posées partout, et la tour.
- La règle VIS-1 vaut pour la direction canonique ; elle ne protège plus rien quand la caméra est à l'ouest ou au nord.

**Confort.**
- Les mesures disent quand et à quelle vitesse l'image tourne : 85 à 87°/s au pic dans tous les modes qui tournent, et souvent aussi au 95e centile.
- Elles ne disent pas si c'est supportable. Il faut un essai à l'œil sur le téléviseur, avec `?scenario=S2` puis `S4`, en comparant `vmax=90` et `vmax=45`, et `mode=fixe`.
- Le mode fixe avec travelling n'a, ici, aucun défaut mesuré :
  - 0 rotation ;
  - tous les héros à l'écran au zoom moyen sur 54×30 ;
  - l'occultation la plus basse.

  Le doute du propriétaire porte sur le travelling latéral lui-même, que ces mesures ne jugent pas.

## Recommandation de réglage par défaut (pour l'essai à l'œil, pas pour le jeu)

**Réglages proposés :**
- `mode=continu`, avec `vmax=45` ;
- `dz=5` sur le plateau actuel ; à exprimer en tuiles et à garder de l'ordre de v / ω_max sur un plateau plus grand ;
- `lissage=0.8` ;
- `zoom=moyen` (46 pixels par tuile à 1080p) ;
- `cadrage=centre` ;
- à quatre héros, `poi=bary-dezoom`.

**Ce qui contredit cette proposition :**
- Le mode `fixe` fait mieux sur tous les chiffres mesurés du plateau actuel.
- Avec `vmax=45`, l'alignement centre-action est souvent en retard : le principe même du mode est tenu en moyenne, pas à chaque instant.
- Les crans laissent l'image immobile la plupart du temps, ce qui peut être plus reposant à l'œil, malgré des bascules plus rapides et l'action décentrée sur le côté.
- Le dézoom réduit les héros sur un grand plateau.

**Si la caméra tourne, ce qu'il faudrait changer dans l'habillage :**
- **Règle d'occultation** : « rien au-dessus de 1,2 au sud d'un chemin » devient une règle radiale. La caméra est toujours du côté extérieur de l'action, le long du rayon centre → action. Donc rien au-dessus de 1,2 entre un chemin et le bord du plateau, sur 1,5 × h tuiles dans la direction du rayon ; les volumes hauts vont du côté du centre.
- **Pièces sans variante basse** (stèle, étal, tente, puits, éboulis, totem, colonne pleine, tour) : soit leur donner une variante basse, soit leur appliquer la même règle radiale. Ce sont elles qui cachent, pas les murs.
- **Variantes `.tall`** : les poser sur le côté de la salle tourné vers le centre du plateau, et non plus au nord. Mesuré ici, leur effet est négligeable.
- **Bannières et pièces orientées** : elles sont tournées vers la caméra canonique. Avec une caméra qui tourne, il faut soit les orienter vers l'extérieur du plateau (le côté où est la caméra), soit les faire double face. Le héros est aussi orienté pour la caméra canonique (`HERO_FACING_Y`). La maquette le tourne dans le sens de sa marche, donc on le voit souvent de dos.
- **Lumière** : le soleil est fixe. Vu de l'est ou du nord, le décor montre ses faces sombres. Les planches le laissent voir ; ce n'est pas mesuré.

## Limites

- Une seule carte pour les planches (s46), deux pour le tableau (s46, s1), cent pour l'occultation.
- Les parcours vont au centre des salles. Aucun ne longe un mur haut.
- Les héros se traversent : pas de collision entre héros.
- Le plateau agrandi est une mosaïque en miroir, pas une carte générée. Le cœur, dans cette branche, ne sait pas produire une autre taille : `AStarPathfinder` et `computeClearanceField` lisent `MAP_CONFIG.WIDTH / HEIGHT`. La maquette a son propre A*.
- Le confort n'est pas mesuré.

## Essai croisé avec les plateaux du cœur (22/12/2026)

Le cœur génère désormais d'autres plateaux (`src/core/generator/board.ts`). La maquette prend le préréglage en paramètre : `board=` dans l'URL de la page, `--board` pour `probe.ts`, `--boards` pour `compare-boards.ts` et `capture.ts --set plateaux`. La mosaïque en miroir (`big=1`) est gardée pour mémoire, mais n'a plus d'utilité : les mesures ci-dessous portent sur de vraies cartes générées.

**Ce qui a été adapté, et ce qui ne l'a pas été :**
- **Contrôleur** : rien à changer. Il lisait déjà `map.width` et `map.height`.
- **Zoom `entier`** : son rayon est calculé pour cadrer les quatre coins du plateau lu dans la carte.
- **Zooms `moyen` et `proche`** : ils gardent un rayon fixe (28 et 18), donc la même taille de tuile à l'écran sur tous les plateaux. C'est ce qui compte sur un téléviseur.
- **Zone morte** : gardée **en tuiles** (4), pas en fraction du rayon du plateau. Le disque où la caméra ne peut plus suivre vaut v / ω_max (environ 5,7 tuiles à 90°/s pour un héros à 9 tuiles/s) : il dépend de la vitesse du héros, pas de la taille du plateau. Une zone morte proportionnelle grossirait sans raison sur `grandCarre` (près de 7 tuiles) et gèlerait le barycentre encore plus souvent.

**Protocole** : `npx vite-node tools/camera-demo/compare-boards.ts`, code de sortie 0, 291 s.
- Graines s1 à s5, fixées avant tout résultat.
- Plateaux `actuel`, `large`, `carre` et `grandCarre`.
- Scénarios S1 à S4, modes fixe, continu, cran90 et cran60, réglages par défaut (zoom moyen, zone morte 4, lissage 0,6 s, 90°/s).
- S4 est mesuré avec le barycentre et avec le barycentre + dézoom.
- Sorties : `comparatif.md` et `metrics-plateaux.json`.

### Tableau comparatif par plateau (5 graines par plateau)

| mesure | `actuel` | `large` | `carre` | `grandCarre` |
|---|---|---|---|---|
| dimensions | 54×30 | 72×40 | 64×64 | 80×80 |
| S2 : distance minimale au centre (tuiles), moy. | 0.5 | 0.8 | 0.3 | 0.3 |
| S2 continu : rotation totale (°), moy. [min–max] | 163 [97–209] | 189 [149–222] | 178 [140–193] | 178 [130–202] |
| S2 continu : rotations brusques, total sur 5 graines | 5 | 5 | 5 | 5 |
| S2 cran90 : rotation totale (°), moy. [min–max] | 153 [80–179] | 196 [144–297] | 141 [80–180] | 167 [115–180] |
| S2 cran90 : rotations brusques, total sur 5 graines | 5 | 7 | 6 | 6 |
| S2 cran60 : rotation totale (°), moy. [min–max] | 141 [80–180] | 172 [144–180] | 173 [153–180] | 164 [115–227] |
| S2 cran60 : rotations brusques, total sur 5 graines | 5 | 4 | 5 | 5 |
| S4 continu (barycentre) : rotation totale (°), moy. | 244 | 288 | 301 | 321 |
| S4 continu (barycentre) : rotations brusques, total | 4 | 4 | 3 | 3 |
| S4 cran90 (barycentre) : rotation totale (°), moy. | 214 | 216 | 216 | 252 |
| S4 cran90 (barycentre) : rotations brusques, total | 10 | 9 | 12 | 11 |
| S4 cran60 (barycentre) : rotation totale (°), moy. | 202 | 215 | 275 | 264 |
| S4 cran60 (barycentre) : rotations brusques, total | 4 | 4 | 4 | 4 |
| S4 fixe barycentre : héros le moins vu, part à l'écran moy. [pire graine] | 93 % [67 %] | 68 % [36 %] | 59 % [41 %] | 48 % [40 %] |
| S4 fixe bary-dezoom : héros le moins vu, part à l'écran moy. [pire graine] | 99 % [97 %] | 97 % [95 %] | 95 % [92 %] | 96 % [92 %] |
| S4 continu barycentre : héros le moins vu, part à l'écran moy. [pire graine] | 88 % [75 %] | 67 % [39 %] | 68 % [55 %] | 61 % [47 %] |
| S4 continu bary-dezoom : héros le moins vu, part à l'écran moy. [pire graine] | 98 % [96 %] | 96 % [94 %] | 97 % [96 %] | 97 % [96 %] |
| S4 cran90 barycentre : héros le moins vu, part à l'écran moy. [pire graine] | 84 % [68 %] | 64 % [33 %] | 69 % [51 %] | 58 % [46 %] |
| S4 cran90 bary-dezoom : héros le moins vu, part à l'écran moy. [pire graine] | 98 % [95 %] | 96 % [93 %] | 97 % [95 %] | 97 % [96 %] |
| S4 cran60 barycentre : héros le moins vu, part à l'écran moy. [pire graine] | 89 % [67 %] | 67 % [39 %] | 70 % [58 %] | 61 % [49 %] |
| S4 cran60 bary-dezoom : héros le moins vu, part à l'écran moy. [pire graine] | 98 % [95 %] | 96 % [95 %] | 97 % [96 %] | 97 % [96 %] |
| S4 fixe bary-dezoom : tuile à l'écran au plus petit (px, 1080p), moy. [pire] | 42 [27] | 33 [24] | 27 [22] | 21 [17] |
| S4 continu bary-dezoom : tuile à l'écran au plus petit (px, 1080p), moy. [pire] | 38 [31] | 26 [19] | 26 [21] | 21 [17] |
| S4 cran90 bary-dezoom : tuile à l'écran au plus petit (px, 1080p), moy. [pire] | 36 [26] | 26 [20] | 26 [23] | 22 [19] |
| S4 cran60 bary-dezoom : tuile à l'écran au plus petit (px, 1080p), moy. [pire] | 38 [27] | 27 [20] | 25 [21] | 21 [17] |
| occultation pied / torse, fixe (S1–S4, moy.) | 5 % / 1 % | 2 % / 0 % | 3 % / 0 % | 4 % / 1 % |
| occultation pied / torse, continu (S1–S4, moy.) | 5 % / 1 % | 5 % / 0 % | 8 % / 1 % | 7 % / 3 % |
| occultation pied / torse, cran90 (S1–S4, moy.) | 7 % / 2 % | 5 % / 0 % | 6 % / 1 % | 5 % / 1 % |
| occultation pied / torse, cran60 (S1–S4, moy.) | 6 % / 1 % | 6 % / 1 % | 8 % / 1 % | 6 % / 2 % |
| occultation pied / torse sans .tall, continu | 5 % / 1 % | 5 % / 0 % | 7 % / 1 % | 7 % / 3 % |
| occultation pied / torse sans .tall, cran90 | 7 % / 2 % | 5 % / 0 % | 6 % / 1 % | 5 % / 1 % |
| occultation pied / torse sans .tall, cran60 | 6 % / 1 % | 6 % / 1 % | 7 % / 1 % | 6 % / 2 % |
| tuile à l'écran, zoom entier (px, fixe / continu) | 26 / 21 | 20 / 17 | 16 / 15 | 12 / 12 |
| tuile à l'écran, zoom moyen (px, fixe / continu) | 46 / 46 | 46 / 46 | 46 / 46 | 46 / 46 |
| tuile à l'écran, zoom proche (px, fixe / continu) | 71 / 71 | 71 / 71 | 71 / 71 | 71 / 71 |
| S1 : distance moyenne action–centre (tuiles) | 12.0 | 15.7 | 14.3 | 18.6 |
| S2 : distance moyenne action–centre (tuiles) | 11.0 | 16.4 | 17.3 | 21.2 |
| S3 : distance moyenne action–centre (tuiles) | 13.3 | 19.1 | 21.8 | 27.3 |
| S4 : distance moyenne action–centre (tuiles) (barycentre) | 8.1 | 10.7 | 10.6 | 13.4 |
| S1–S3 : part du temps dans la zone morte (< 4 tuiles du centre, angle gelé), continu | 8 % | 5 % | 7 % | 6 % |
| S4 barycentre : part du temps gelé dans la zone morte, continu | 24 % | 12 % | 10 % | 12 % |
| S1–S4 continu : v. ang. p95 (°/s), moy. | 65 | 54 | 44 | 41 |
| S1–S4 : héros le moins vu, fixe vs continu (zoom moyen, PI par défaut / barycentre) | 98 % / 97 % | 92 % / 91 % | 90 % / 91 % | 87 % / 90 % |

### Réponses

**(a) Sur un plateau agrandi, la rotation devient-elle plus défendable ?** En croisière, un peu ; au passage du centre, non. Le mode `fixe` reste meilleur ou égal sur tout ce qui se mesure.
- **En croisière** : l'action s'éloigne du centre. Distance moyenne dans S3 : 13 tuiles sur `actuel`, 19 à 27 sur les grands plateaux. La vitesse angulaire au 95e centile en continu baisse donc : 65°/s sur `actuel`, 54 sur `large`, 44 sur `carre`, 41 sur `grandCarre`.
- **Au passage du centre** : la bascule de S2 ne change pas. 163 à 189° de rotation en moyenne, et une rotation brusque par graine sur chaque plateau (5 sur 5 graines en continu).
- **Comparaison avec `fixe`** :
  - occultation : 2 à 5 % de pied caché et 0 à 1 % de torse en fixe, contre 5 à 8 % et 0 à 3 % en continu ;
  - à 4 héros avec dézoom, les deux font jeu égal (95 à 99 % contre 96 à 98 % pour le héros le moins vu).

**(b) Le plateau carré apporte-t-il quelque chose si l'on ne tourne pas ?** Pour la caméra, non : il coûte.
- **Vue entière** : un plateau carré remplit mal un écran 16:9, et la perspective comprime le fond. 16 pixels par tuile sur `carre`, contre 20 sur `large` qui couvre pourtant 70 % de sa surface (2 880 tuiles contre 4 096).
- **Caméra fixe à 4 héros sans dézoom** : le héros le moins vu n'est à l'écran que 59 % du temps sur `carre`, contre 68 % sur `large`. Avec dézoom, 95 % contre 97 %.
- **Objectif au centre** : sans rotation, il n'apporte rien à l'image. Avec rotation, il pose le regroupement final exactement sur le point singulier. Sur la planche `carre` S4 continu, à t = 49 s, deux héros ont le torse caché par la tour de la salle centrale.
- Ses atouts (9 salles, liberté de mouvement) relèvent de l'autre exploration, pas de la caméra.

**(c) À 4 héros sur un grand plateau, avec le dézoom automatique, que voit-on ?**
- **Taille des tuiles** : au plus fort de la dispersion, environ 26 pixels par tuile en moyenne sur `large` et `carre` (pire graine : 19 à 23), et 21 sur `grandCarre` (pire : 17). Au zoom moyen, c'est 46. Un héros de 2,5 de haut fait alors environ 65 pixels de haut, 40 dans le pire cas : on le reconnaît à son anneau de couleur plus qu'à sa silhouette.
- **Héros perdus de vue** : le héros le moins vu reste à l'écran 95 à 97 % du temps en moyenne (pire graine 92 %). Les pertes sont des moments isolés, pas un héros oublié. Sur les planches : héros 1 hors cadre à t = 35,9 s en `carre` cran90.
- **Sans dézoom** : on perd réellement des héros, avec 36 à 58 % du temps à l'écran pour le moins vu sur la pire graine.

**(d) Ce que je recommande de montrer, et ce que j'écarte.**
- **À montrer au propriétaire** : `large` + caméra `fixe` avec glissement, point d'intérêt barycentre + dézoom, zoom moyen. C'est la meilleure combinaison mesurée : aucune rotation, occultation la plus basse, 97 % pour le héros le moins vu, au moins 26 pixels par tuile.
- **En contrepoint, à juger à l'œil** : `large` + `continu` à `vmax=45`, pour qu'il voie la bascule au centre.
- **À écarter** :
  - `grandCarre` : 12 pixels par tuile en vue entière, 17 dans le pire cas au dézoom, et aucun gain mesuré pour la caméra ;
  - les crans de 90° sur grand plateau : S4 cran90 fait 9 à 12 rotations brusques sur 5 graines ; sur la planche `carre` S2, le héros est hors cadre sur trois vignettes de suite ;
  - le point d'intérêt `actif`, déjà écarté au premier essai ;
  - `carre`, sauf si la rotation est retenue pour d'autres raisons. Même dans ce cas, il faut alors poser un habillage bas autour de la salle centrale.

### Planches de l'essai croisé (graine s1, regardées une à une)

Fichiers :
- `planche-{large,carre}-S2-{fixe,continu,cran90}.jpg` ;
- `planche-{large,carre}-S4-{fixe,continu,cran90}-bary-dezoom.jpg` ;
- `zoom-{large,carre}-{entier,moyen,proche}-S1.jpg` ;
- `entier-{actuel,large,carre,grandCarre}.jpg` ;
- légendes et vérification de projection dans `capture-plateaux.json` (écart maximal 0,0003 px sur 154 images).

**`large` S2** (le centre est un grand cratère brun, peu lisible comme repère) :
- **fixe** : le héros traverse le cratère en restant dans le cadre ; aucun saut.
- **continu** : gelé de 2,9 à 3,3 s, puis θ passe de 145° à 2° entre 3,3 et 5,2 s, à 70–87°/s. Le héros reste dans le cadre mais part vers le bord gauche, et le décor entier tourne.
- **cran90** : de −168° à −25° en 1,4 s à 79–87°/s. Le héros finit décentré à droite.

**`carre` S2** :
- **fixe** : héros dans le cadre sur les 12 vignettes, au-dessus du centre de l'image au début.
- **continu** : héros hors cadre à t = 5,2 s, pendant une rotation à 87°/s.
- **cran90** : héros hors cadre sur trois vignettes de suite (t = 5,2, 5,9 et 6,5 s). C'est le pire cas vu.

**`large` S4 bary-dezoom** :
- les quatre héros sont dans le cadre sur les 12 vignettes, dans les trois modes ;
- **fixe** : la caméra ne fait que glisser et l'image reste stable ;
- **continu** et **cran90** : gelés de 12 à 19 s (barycentre au centre), puis une bascule d'environ 140° avant le regroupement ;
- les héros dispersés sont petits mais repérables à leurs anneaux.

**`carre` S4 bary-dezoom** :
- **fixe** : tous visibles, des pieds cachés par des étals ;
- **continu** : au regroupement dans la salle centrale (t = 49,3 s), les héros 1 et 2 ont le **torse caché** par la tour ;
- **cran90** : héros 1 hors cadre à t = 35,9 s.

**Vues entières** (`entier-*`, caméra fixe) :
- `actuel` : 26 px par tuile, les héros sont lisibles.
- `large` : 20 px, les héros sont petits mais on les reconnaît.
- `carre` : 16 px, les héros ne sont plus que des anneaux de couleur. Le plateau carré laisse des bandes vides à gauche et à droite.
- `grandCarre` : 12 px, les héros se devinent ; les décors (tentes, étals) deviennent illisibles.
- Avec rotation (`zoom-carre-entier-S1.jpg`) : 13 px.

**Zooms moyen et proche** (`zoom-large-moyen-S1.jpg`, …) : identiques aux plateaux actuels (46 et 71 px), le chevalier est lisible.

### Non vérifié dans cet essai croisé

- Planches sur une seule graine (s1) ; mesures sur 5 graines seulement.
- `actuelOuvert` non mesuré.
- Collisions entre héros ignorées, comme avant.
- Confort réel sur téléviseur toujours non jugé.
