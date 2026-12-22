# Relief organique par défaut : rapport

Décision du propriétaire du 22/12/2026 : le relief voulu est le mode **organique** (pentes continues), pas les
terrasses. `[SPEC-RND-004]` et `[SPEC-MOV-001]` sont mis à jour dans `SPECS.md` ; `[SPEC-RND-003]`, `[SPEC-RND-005]`,
`[SPEC-RND-006]` et `[SPEC-BRD-001]` suivent les corrections.

## Rejouer

```
npx vite-node tools/probes/relief-organique.ts etat      # état des lieux (à relancer sur 4d291f1 pour le reproduire)
npx vite-node tools/probes/relief-organique.ts final     # captures finales → final/
npx vite-node tools/probes/relief-organique.ts budget    # draw calls en organique → budget.md
npx vite-node tools/probes/relief-organique-mesure.ts 30 # mesures sous Node → mesure.json
npx vite-node tools/probes/a1-shaders-reference.ts compare   # REG-1, références désormais en organique
```

Le script `relief-organique.ts` réécrit tous les zooms à chaque passage. Pour garder le dossier léger, je n'ai gardé
qu'une partie des zooms.

## 1. État des lieux, AVANT toute correction (code de 4d291f1, interrupteur « Terrasses » décoché)

Captures : `etat/<graine>-<vue>-{a-actuel,c-toon-cartes}.jpg`, graines s1 et s7, temps figé. Mesures sur Node :
`mesure-avant.json`, graines s0 à s29.

Ce qui était cassé ou laid :

1. **La carte n'était pas générée pour le relief affiché.** `main.ts` ne transmettait pas `terraceMode` au
   générateur. Or l'habillage mesure le dénivelé sous chaque pose dans le mode de relief (refus `relief`). Le jeu
   « en organique » affichait donc, sur des pentes, un habillage validé pour des terrasses.
2. **Les pièces du kit flottaient sur les pentes et s'enfonçaient côté amont.** La base était posée sur
   `footprintBaseY`, la plus haute des tuiles. Écart entre la base et la surface réelle de l'empreinte :
   - flottement : médiane 0,04, 90e centile 0,19, 99e 0,39, **maximum 0,61** unité ;
   - enfoncement au-delà de l'enfoncement voulu : jusqu'à 0,59.

   À l'œil, c'est discret en vue de jeu. Je n'ai pas fait de gros plan d'une pièce sur une forte pente.
3. **Le pied du héros flottait.** `heroBaseY` appliquait la règle des marches de terrasse aux cotes organiques. Pied le
   plus bas au-dessus du sol : 99e centile 0,35, **maximum 0,63** ; pied enterré jusqu'à 0,28.
4. **Les falaises dessinaient de longues traînées presque noires sur les pentes.** La roche était assombrie à 0,55,
   pensée pour une paroi de terrasse. Exemples : s7, vue de jeu, taches sombres « en suspens » à droite et près de la
   rivière ; s3 dans les références, traînées sombres en bas d'écran.
5. **Eau et lave : pas de surface propre.**
   - L'eau n'est qu'une couleur de sommet du terrain, interpolée entre centres de tuiles. Les lacs sont des cuvettes
     (eau profonde à 95 % de la cote de son étendue) entourées d'un halo cyan baveux qui déborde sur l'herbe. Le
     dégradé teal → cyan → herbe est flou et en escalier aux berges.
   - **Ni trou, ni chevauchement, ni z-fighting** : il n'y a qu'un seul maillage.
   - La lave est une tache orange floue (s1).
   - Les limites de biomes (herbe → cratère brun) sont des dégradés larges et crénelés.
6. **Toon et cartes (c) en organique.**
   - Les cartes sont bien calculées sur le relief organique : le jeu passe le mode affiché à `BoardShading.setMap`.
   - Les bandes du toon restent lisibles sur des normales lissées. Le relief est doux, donc presque tout le sol reste
     dans la bande haute, et la pente ne crée pas de bande.
   - Les défauts déjà vus en terrasses persistent : ombres d'arbres carrées et détachées (s1, grande ombre sombre
     au pied du pin en bas à droite ; s7, ombres d'obélisques dures), lueur de lave, pièces sombres très sombres,
     héros sans ombre.
7. **Navigation : rien ne repose sur les paliers.**
   - Praticabilité, falaises et coût A* sont calculés sur l'élévation brute (`computeSlopesAndCliffs`, coût
     `2,5 × montée` sur `elevation`), indépendamment du mode de rendu.
   - Constat seulement, je n'ai rien changé.

## 2. Bascule du défaut

- **Où le défaut a changé :**
  - cœur : `DEFAULT_SURFACE_OPTIONS.terraceMode = false` dans `src/core/terrain/surface.ts` ;
  - jeu : l'état suit ce défaut, avec en plus le paramètre d'URL `relief=terrasses|organique`. Le générateur reçoit
    maintenant `terraceMode` et `terraceSteps`. Les interrupteurs « Terrasses » et « Paliers » du panneau sont
    gardés et **régénèrent** la carte, ce qui ramène le héros au spawn.
- **Outils qui construisent une scène, passés au défaut :** `ambiance-scene-page`, `a1-shaders-derisk-page`,
  `integration-large-measure`, `tv-bench/scene-rig`, `h5-demo`, `kit/demo/main`, `camera-demo/scenarios`,
  `move-demo/time-astar`, et `characters/demo` (`?terrace=1` pour l'autre mode).
- **Outils laissés en terrasses volontairement :**
  - `kit/demo/dressing.ts` § 5 bis, la démonstration des marches de terrasse ;
  - `joints-baseline` et `altitude-check`, qui comparent déjà les deux modes.
- **La carte dépend du mode.** Sur s0 à s11, les empreintes complètes diffèrent toutes entre terrasses et
  organique : l'organique a 0 à 20 poses de plus. **`GEN_VERSION` reste à 6** : avec `terraceMode: true` explicite,
  les 24 anciennes empreintes sont retrouvées à l'identique.
- **Empreintes régénérées, à réconcilier avec l'autre agent** (`src/core/__tests__/board-identity.test.ts`) :
  - les deux tests existants (54×30 `actuel` et 72×40 par défaut) passent `terraceMode: true` explicitement. Leurs
    tables `EXPECTED_ACTUEL` et `EXPECTED_DEFAULT` **sont inchangées** ;
  - un **nouveau** test fige les 12 empreintes du défaut organique 72×40 (`EXPECTED_DEFAULT_ORGANIC`) ;
  - toute régénération de ce fichier par l'agent de l'architecture doit garder les deux jeux.

## 3. Audit et corrections, sous-système par sous-système

| Sous-système | Mesure avant | Correction | Mesure après |
|---|---|---|---|
| Habillage (assise) | flotte jusqu'à 0,61 | `pieceBaseY` : en organique, la plus basse surface sur 3×3 points de l'empreinte rentrés de 0,15 ; terrasses inchangées ; utilisé par le kit et par les cartes (occulteurs) | flotte au pire 0,18 (99e centile 0,11) ; **s'enfonce** côté amont : médiane 0,09, 90e centile 0,23, **maximum 0,62** |
| Habillage (règle d'occultation) | – | inchangée | – |
| Héros, cote | pied flottant jusqu'à 0,63, enterré jusqu'à 0,28 | `organicFootY` : plus haute surface au centre et sur 16 points d'un cercle de 0,3 tuile | flotte au pire 0,45 (99e centile 0,26), **jamais enterré** |
| Héros, vitesse | – | règle de pente continue (ci-dessous) ; le terrain du modèle lit la même cote que l'affichage | voir les temps |
| Navigation | indépendante des paliers | aucune | – |
| Cartes de plateau | organique déjà géré (`surfaceY`) | le jeu passe bien le mode affiché ; toute la suite `board-maps.test.ts` tourne désormais en organique (défaut), plus un témoin en terrasses explicites | 22 tests verts |
| Couleurs | falaises presque noires | `ORGANIC_CLIFF_TINT` 0,9 en organique | taches gris-violet, plus de traînées noires |
| Eau et lave | voir § 1 | **non corrigé** : forme des lacs hors périmètre ; une surface d'eau propre relève de A3, des transitions de sol nettes de A2 | – |

**Règle de pente** (`[SPEC-MOV-001]`) :
- Formule : f(g) = 1 / (1 + 2·g⁺ + 0,5·g⁻), avec g = Δh / d entre cotes de pose `organicFootY`.
- C'est la même loi que celle des marches, lue comme une fonction continue de la pente.
- Pentes mesurées entre ancres voisines praticables : médiane 0,025, 90e centile 0,125 (montée −20 %), 99e 0,29,
  maximum 0,65.

**Temps de trajet médians** (230 trajets A* depuis le spawn, 3,2 tuiles/s) :

| cas | médiane | 90e centile |
|---|---:|---:|
| plat | 9,38 s | 18,52 s |
| terrasses | 9,82 s | 19,17 s |
| organique, ancienne cote `footprintBaseY` | 9,90 s | 19,27 s |
| organique, nouvelle cote | 9,90 s | 19,18 s |

Le relief organique est doux : il ralentit d'environ 5 % en médiane. Un ralentissement plus marqué demanderait de
changer les coefficients 2 et 0,5, ce que je n'ai pas fait.

**Draw calls en organique** (`budget.md`, 6 graines) :
- vue de jeu 21 à 31, vue entière 28 à 32 ;
- identiques en (a) et en (c) ;
- BUD-1 tenu.

## 4. Corrections de la maquette du toon (derrière l'option `toon`, toujours éteinte par défaut)

| Demande | Ce qui a été fait |
|---|---|
| Ombres adoucies et éclaircies | force 0,6 au lieu de la bande basse pleine ; 5 lectures à 0,8 texel ; rampe sur 0,35 unité |
| Ombres d'arbres rattachées, moins anguleuses | dans le cœur : fût de 2×2 texels, couronne basse sans les coins, et sol sous le feuillage récepteur d'ombre (`FOLIAGE_RING`, `receiverField`) ; témoin « ombre au pied » (la mutation le fait échouer) |
| Ombre du héros | tache elliptique au sol décalée au sud-ouest, uniforme `hcHero` mis à jour à chaque image, 0 draw call |
| Lueur de lave contenue | × smoothstep(0,35, 0,85, nᵧ) : rien sur les faces verticales |
| Liseré autour des petites pièces | supprimé : la rampe part de S = y, une pièce basse ne fait presque plus d'ombre |
| Pièces sombres du kit moins noires | bande basse du kit à 0,60 (terrain 0,45) |

## 5. Ce que montrent les captures finales (toutes regardées)

`final/<graine>-<vue>-{a-actuel,c-toon-cartes}.jpg`, s1 et s7, en organique. Pour s1 en vue de jeu, aussi
`-terrasses.jpg` pour comparer.

- **(a) Rendu actuel, organique.**
  - Collines douces.
  - Biomes et eau en dégradés flous ; lacs en cuvettes teal à halo cyan ; rivières en bandes cyan floues.
  - Les falaises ne sont plus noires mais forment des **taches gris-violet floues** sur les pentes (s7, vue de jeu,
    à droite de la rivière ; s3 dans les références), qui se lisent comme des salissures.
  - Pièces du kit bien assises à l'œil.
  - Héros posé.
- **(c) Toon + cartes, organique.**
  - Les ombres d'arbres sont de petites taches rondes et douces au pied du tronc.
  - Ombres d'obélisques au sud-ouest, plus claires, mais leur bord garde des **paliers en escalier**, comme une
    ombre dédoublée (s7, vue de jeu, bas de l'écran).
  - Le héros a une ombre douce sous les pieds.
  - La lueur de lave reste sur la coulée et le sol voisin (s7 entière : le trait de lave ne déborde plus sur les
    bords).
  - Plus de liseré autour des caisses (s1).
  - Sur le sol brun sombre du cratère, les ombres sont désormais **presque invisibles** : l'éclaircissement va
    peut-être trop loin sur les albédos sombres.
  - Les ombres d'arbres sont courtes : la couronne basse réduit leur portée.
- **Terrasses (s1, vue de jeu).** Dalles nettes et faces de palier, couleurs franches par tuile. La carte diffère de
  l'organique : l'habillage est régénéré pour le mode, et le campement du nord n'a pas les mêmes pièces. Mêmes
  corrections du toon.

## 6. REG-1

- Les références `tools/probes/reports/a1-shaders/reference/actuel/` ont été **refaites en organique** : elles
  **remplacent** celles en terrasses, encore présentes dans l'historique git (5,9 Mo de PNG, contre 4,5 Mo avant).
- `compare` lancé deux fois : 12/12 conformes, 0 pixel différent, code 0 les deux fois.

## 7. Tests modifiés (aucune assertion affaiblie en silence)

- `board-identity.test.ts` :
  - les deux tests existants passent `terraceMode: true` explicitement, avec les mêmes hachages ;
  - nouveau test pour le défaut organique.
- `dressing-engine.test.ts` « dénivelé » : la partie terrasses passe le mode explicitement, avec les mêmes attentes.
- `hero-motion.test.ts` :
  - les tests de marche passent les terrasses explicitement ;
  - « ancre entière = footprintBaseY (terrasses et organique) » devient deux tests : terrasses, égalité inchangée ;
    organique, nouveau témoin (aucun pied enterré, pied aval borné par 2 × rayon × pente, cote continue, même cote
    que le terrain du modèle). L'ancienne égalité ne vaut plus en organique : c'était justement le défaut corrigé.
- `hero-character.test.ts` : la base attendue du personnage et du pion est `heroBaseY` au lieu de `footprintBaseY`.
  Égalité inchangée en terrasses ; en organique, c'est la nouvelle règle.
- `kit.test.ts` :
  - la base attendue est `pieceBaseY`, égale à `footprintBaseY` en terrasses (vérifié) ;
  - en organique, elle est ≤ `footprintBaseY`.
- `board-maps.test.ts` :
  - la mutation « portée de l'AO sans portée de l'ombre » passe en terrasses explicites : sa cuvette creusée y fait
    une marche franche ;
  - deux tests ajoutés : témoin terrasses, ombre au pied des arbres.
- `terrain-colors.test.ts` : la couleur de falaise organique est ajoutée aux couleurs contrôlées, et les 40 vraies
  cartes sont vérifiées dans les deux reliefs.
- `movement-model.test.ts` : témoin de la règle de pente ajouté.

## 8. Codes de sortie

| commande | code |
|---|---:|
| `npx tsc --noEmit` | 0 |
| `npx vitest run` | 0 — 25 fichiers, **351 tests** (346 + 5), aucun dépassement de délai |
| `npm run build` | 0 |
| `relief-organique.ts etat`, `final`, `budget` | 0, 0, 0 |
| `relief-organique-mesure.ts 30` | 0 |
| `a1-shaders-reference.ts capture`, puis `compare` deux fois | 0, 0, 0 |

## 9. Ce qui reste

- **Eau, berges, biomes et lave en dégradés flous** : le défaut le plus visible de l'organique. Il demande une
  surface d'eau (A3) et des transitions de sol nettes (A2, carte `surface`). La forme des lacs est hors périmètre.
- **Falaises en taches floues** sur les pentes.
- **Pièces enfoncées côté amont**, jusqu'à 0,62 au pire : choisi plutôt que le flottement, à juger sur un gros plan.
- **Ombres :** bord en escalier des ombres d'obélisques ; ombres presque invisibles sur sol sombre ; ombres d'arbres
  courtes.
- **Ralentissement par la pente** faible sur ce relief doux (5 %).

## Non vérifié

- Le héros en mouvement sur une pente (aucune capture en marche) ; le ralentissement ressenti.
- Un gros plan d'une pièce du kit sur une forte pente (enfoncement de 0,62).
- `tools/kit/demo`, `h5-demo`, `camera-demo`, `move-demo`, `characters/demo`, `tv-bench` : passés au défaut, mais je
  ne les ai ni lancés ni regardés.
- Les rapports déjà écrits (a1-plateau, a1-shaders, explo-mouvement…) restent mesurés en terrasses. Je ne les ai pas
  refaits, sauf les références REG-1.
- Rien sur téléviseur.
