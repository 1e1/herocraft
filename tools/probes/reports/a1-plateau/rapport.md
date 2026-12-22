# Jalon A1 — module « plateau » du cœur : rapport

Module `src/core/board/` (`[SPEC-BRD-001]`), flux aléatoires `src/core/math/streams.ts`, témoins
`src/core/__tests__/board-maps.test.ts`, sonde `tools/probes/a1-plateau.ts`. Contrat : synthèse d'ambiance § 5.

## Rejouer

```
npx vite-node tools/probes/a1-plateau.ts images        # PNG par canal, s0 et s1 → s0/, s1/
npx vite-node tools/probes/a1-plateau.ts det 200       # DET-1 (et NAV-1, DET-2) sur s0…s199 → det.json
npx vite-node tools/probes/a1-plateau.ts mesure 30     # temps et poids, s0…s29 → mesure.json
```

## Interface

- `computeBoardMaps(map, { surface?, ambiance? }) → BoardMaps` : `width`, `height` (4 texels par tuile),
  `lightWidth`, `lightHeight` (2 par tuile), `surface`, `overlay`, `groundState`, `boardLight` (`Uint8Array` RGBA8,
  ligne par ligne, nord en haut), `internal` (champs d'occultation et sel, pour le recalcul partiel).
- `updateBoardMaps(maps, mapAprès, rectTuiles) → TexelRect` : recalcul après ajout ou retrait d'une pose,
  rectangle sale renvoyé pour `engine.updateTextureData`.
- `placementRect(pose)`, `dirtyTexelRect`, `recomputeTexelRect` (bas niveau), `boardLightSources(map)`,
  `tileLayerWeights`, `GROUND_LAYER`, `decodeSurfaceTexel`.
- `RandomStream` (`simulation` | `ambiance`), `simulationStream(graine)`, `ambianceStream(graine)`, `requireStream`.

Canaux : voir `[SPEC-BRD-001]` dans `SPECS.md`.

## Mesures (Node, plateau 72×40, s0…s29, machine chargée par un autre agent)

| Grandeur | Moyenne | p95 | Max | Budget ou référence |
|---|---:|---:|---:|---|
| Génération de la carte (`generationDurationMs`, même passe) | 85,5 ms | 111,5 ms | – | PERF-1 : 60 ms en moyenne |
| Calcul complet des quatre cartes | 25,1 ms | 30,2 ms | 32,2 ms | estimation de la synthèse : 15 à 20 ms |
| Recalcul partiel (retrait de la pose la plus haute) | 2,5 ms | 3,0 ms | 4,6 ms | chapitre 08 : < 1 ms (ombre seule) |
| Texels recalculés par recalcul partiel | 1 076 | – | 1 296 | sur 46 080 |

Répartition du calcul complet (5 cartes × 5 passes, même machine, avant une optimisation de l'AO qui a
ramené le total de 30 à 24 ms) : AO, ombre et `surface` 22 ms, chemin 2,8 ms, rivage 3,0 ms, champ
d'occultation 0,9 ms, lumière 0,06 ms. Le recalcul partiel reconstruit le champ d'occultation entier (≈ 1 ms).

| Carte | Octets | Budget |
|---|---:|---|
| `surface` 288×160 RGBA8 | 184 320 | |
| `overlay` 288×160 | 184 320 | |
| `groundState` 288×160 | 184 320 | |
| `boardLight` 144×80 | 46 080 | |
| **Total** | **599 040 (585 Kio, 0,57 Mio)** | plan § 5.2 : 0,4 Mio ; synthèse § 5 : « 363 Ko » |

Hauteur d'ombre bornée à 255 (au-delà de 8 unités) : 0 texel sur 30 cartes.

## Ce que montrent les images (s0 : rift, 23 tuiles de lave ; s1 : volcan, 3 tuiles de lave)

Fichiers dans `s0/` et `s1/`, agrandis ×3 (×6 pour `boardLight`), plus `contexte.png` (relief en gris, eau
en bleu, lave en orange, empreintes de poses en rouge, semis en vert, squelette en jaune).

- **Rivage** (`overlay-A-rivage`, peu lisible tel quel car la plage est de ±32 tuiles ;
  `overlay-A-rivage-contraste-x8` étire ±4 tuiles) : chaque lac, rivière et coulée de lave du contexte est
  entouré d'un halo régulier, clair dans le fluide, sombre dehors ; le rivage suit les bords en escalier des
  tuiles ; dans les lacs étroits, la crête intérieure (axe médian) dessine des étoiles. La lave du rift (s0) et
  le petit lac de lave du volcan (s1) ont leur halo, comme prévu (écume et lueur partagent le canal).
- **Chemin et lisibilité** (`overlay-B`) : le gris (170) recouvre exactement le squelette jaune du contexte
  (s0 : couloir est-ouest et branches vers les salles ; s1 : réseau horizontal) ; blanc (255) sur l'objectif et
  son liseré (carré central), sur le spawn (2×2) et sur les ancres de sortie aux bords est et ouest. Bord adouci
  d'un texel seulement.
- **Hauteur d'ombre** (`overlay-G`) : l'ombre de chaque pose et de chaque arbre tombe au **sud-ouest** (en bas à
  gauche de l'image), en chevrons dont la pointe part du coin sud-ouest de l'empreinte ; bâtiments et tours du
  nord de s1 donnent les plus longs. Les marches de terrasses laissent de fines lignes en « L » au pied des
  paliers orientés au sud-ouest. Le reste est à 0 (aucune ombre).
- **Occlusion** (`overlay-R`) : sol clair presque partout, assombri au pied des poses, des arbres et des
  marches de paliers. **Artefact** : les 8 directions d'échantillonnage dessinent de légères traînées en étoile
  et en diagonale autour des pièces hautes (visibles au centre droit de s1). Un liseré clair très fin longe le
  bord de la carte (bord recopié).
- **Couches** (`surface-R/G`, indices × 32) : herbe (noir) dominante ; terre battue sur les couloirs et salles
  de camp ; sable autour des lacs ; basalte le long du rift ; dallage (blanc) en disques sur les sanctuaires ;
  humus en ellipse sur une forêt (s1). Les contours suivent l'interpolation bilinéaire entre centres de tuiles :
  bords arrondis, parfois crénelés en escalier à 45°. `surface-B` (poids de A) : 255 au cœur des zones pures,
  ~128 sur les transitions.
- **Variation** (`surface-A`) : bruit de valeur au pas d'une tuile plus grain ; le réseau d'une tuile se devine
  (blocs alignés sur la grille).
- **Lumière** (`boardLight-R/G/B`) : taches uniquement sur la lave du contexte (trait du rift et segment de s0,
  3 tuiles de s1), saturées au centre en rouge ; A à 0. `groundState` : noir partout (neutre).

## Témoins (`board-maps.test.ts`, 20 tests, s0…s19)

| Témoin | Ce qui est vérifié | Mutation qui le fait échouer |
|---|---|---|
| DET-1 | s0…s7 régénérées : mêmes octets ; deux calculs sur une carte : mêmes octets. **200 graines dans la sonde** (`det.json` : 0 échec, 51 s, trop long pour la suite) | sel tiré par `Math.random` : DET-1 et OMB-1 échouent (essai manuel) |
| NAV-1 | empreinte `walkable`, `clearance`, poses, occupation, somme de contrôle de toute la carte, avant / après calcul et recalcul | – |
| DET-2 | carte générée + 8 tirages du flux de simulation, identiques avec et sans calcul des cartes ; garde : un flux `simulation` passé au module lève une erreur ; un autre flux d'ambiance ne change que `surface.A` | **dans le test** : étape d'ambiance mutante qui tire un nombre du flux de simulation → la trace diffère sur les 4 graines |
| WAT-2 | 20 graines, chaque texel de `overlay.A` comparé à un calcul naïf exhaustif : écart ≤ 1 texel exigé, **0 observé** ; transformée exacte égale à la recherche exhaustive sur 30 grilles aléatoires ; rivage à 129 / 127 | distance arrondie vers le bas × 0,92 (type chanfrein) : 2 tests échouent (essai manuel) |
| SOL-1 | poids par tuile ≥ 0 et de somme 1 (à 1e-9) ; texels : indices < 8, poids décodés de somme 1, A la plus lourde ; les 16 texels de chaque tuile `RESERVED.PATH` ≥ 170 | – |
| OMB-1 | retrait de la pose la plus haute (6 graines), ajout d'une tour (4 graines), ombre longue sur un dénivelé creusé : recalcul partiel = calcul complet, octet pour octet ; ombre au sud-ouest, rien au nord-est | **dans le test** : retrait sans recalcul (6 graines) ; recalcul limité à l'empreinte ; recalcul limité à la portée de l'AO. Essai manuel : portée de l'ombre forcée à 2 texels → le test de l'ombre longue échoue |

Remarque sur la portée de l'ombre : sur les cartes générées, aucune ombre ne dépasse les 12 texels de la
portée de l'AO (dénivelé + 4,5 ≤ 6,5) ; d'où le cas creusé à la main pour que la mutation morde.

## Écarts et ambiguïtés du contrat

1. **Poids** : la synthèse annonce 363 Ko ; le calcul donne 599 040 octets (585 Kio) sur 72×40 et 336 960
   (329 Kio) sur 54×30. Aucun des deux ne fait 363 Ko. Le plan (§ 5.2) réserve 0,4 Mio : **dépassé de 43 %**
   sur 72×40. Le § 8 du plan met à jour les résolutions, pas le poids ni le budget.
2. **`overlay.B` réunit deux masques** (chemin du chapitre 07, lisibilité du chapitre 10, niveaux 0 / 128 /
   255). Un empaquetage par bits casserait le filtrage bilinéaire : j'ai choisi un codage **monotone** (rampe
   0…170 du chemin, 255 sur les points clés). Le chapitre 10 donne 128 au squelette, ici 170. **Portes** : aucune
   donnée ne les désigne (les poteaux de porte encadrent l'ouverture, sans la marquer) ; elles ne sont pas au
   niveau 255. Héros : mobiles, hors carte cuite.
3. **`surface` : indices de couche** dans une texture : ils ne se filtrent pas. Le shader devra lire les
   texels voisins sans filtrage (`texelFetch`) et mélanger lui-même. Un seul octet de poids (B = 255 − A).
4. **`overlay.G`** : plage [0 ; 8] unités du chapitre 08 ; le maximum possible est 3,8 + 4,5 (tour) = 8,3 →
   borné à 255 (jamais atteint sur 30 cartes). **0 = pas d'ombre** quand S − H < 0,05 : avec la formule du
   chapitre 08 (`smoothstep(-0.1, 0.1, S − y)`), un sol éclairé où S = H serait à moitié dans l'ombre.
5. **`overlay.A`** : WAT-2 (« exacte à une sous-tuile près ») est incompatible avec le chanfrein 3-4 du
   chapitre 08 (≈ 8 % d'erreur, plus d'un texel au-delà de 12) : transformée euclidienne exacte. Unité : 1 octet
   = 1 texel = 0,25 tuile ; le commentaire du chapitre 08 (« en tuiles / 3 ») ne s'applique pas.
6. **`boardLight.A`** : « libre » au contrat, altitude normalisée au chapitre 10 ; laissé à 0.
7. **Sources de lumière** : la lave seule. Couleur prise dans `palette.ts` (`LAVA_GLOW`) ; **rayon (2 tuiles)
   et intensité (0,6) inventés, marqués provisoires** (`LAVA_LIGHT`), faute de document. Les pièces
   lumineuses (`gen.campfire`, `dgn.torch.lit`, `hlw.lantern.standing`) existent dans le manifeste mais **sans
   étiquette, couleur ni rayon** : non incluses. Lueur du rift et du cratère (chapitre 10) : aucune donnée par
   tuile hors lave. Foyer de l'objectif (`CAMP_FIRE_SITE`) : gabarit procédural, sans donnée de lumière.
8. **`surface` « change quand : construction ou destruction »** : les abords de bâtiments (chapitre 07, e)
   ne sont pas faits ; aujourd'hui `surface` ne dépend pas des poses (elle est tout de même recalculée dans le
   rectangle sale).
9. **Squelette** pour le chemin : bits `PATH` et `SPAWN` ; ni `BORDER` (3 colonnes de bord) ni
   `CORRIDOR_NARROW`.
10. **Flux de simulation** : il n'existait pas dans le cœur. `RandomStream` l'introduit (sous-graine
    `:simulation`) ; le générateur garde ses flux, aucune empreinte ne bouge.
11. **Mode de relief** : `GeneratedMap` ne dit pas s'il est en terrasses ; le module prend terrasses par
    défaut, l'appelant doit passer le même mode que le rendu.
12. **Occulteurs du semis** : empreinte approchée (tuile entière pour un arbre, 2×2 texels sinon) ;
    hauteur du manifeste × échelle du semis.

## Non vérifié

- Aucun shader ne lit ces cartes : codages, unités et orientation ne sont validés que par les images en
  niveaux de gris, pas à l'écran.
- Temps sur téléviseur ; ici, Node sur une machine chargée (génération à 85 ms au lieu de ~68 attendus).
- Mode organique : le code le gère (`surfaceY`), aucun témoin ni image ne le couvre.
- Le recalcul partiel avec une vraie `DressingSession` (qui retire aussi le semis sous l'empreinte) : les
  tests modifient `placements` directement ; le rectangle passé doit alors couvrir les props retirés.
- Aspect artistique des couches et de la variation : à juger sur maquette (A2).
