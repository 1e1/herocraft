# Cœur : murs sur pente douce, relief accentué, lumières du kit (`GEN_VERSION` 9)

> Rédigé par IA (Claude Code), le 23/12/2026. Non relu par un humain. Branche `coeur/murs-relief-lumieres`.
>
> Sondes rejouables :
> - `npx vite-node tools/probes/reprise-architecture-72x40.ts mesure <étiquette> [--hauteur <amplitude>]`, puis
>   `… tableau …` et `… vues …` ;
> - `npx vite-node tools/probes/coeur-amplitude.ts [--n 100]` ;
> - `node tools/kit/build-kit.mjs <cache des packs>` : build déterministe ; seul le manifeste change, `public/kit/` est
>   identique octet pour octet.
>
> Échantillons :
> - **A** : s0…s199, plus s0…s49 × 4 cataclysmes ;
> - **B** : s200…s399, plus s200…s249 × 4 cataclysmes.
>
> Relief organique (le défaut), sauf mention contraire.

## 1. Modules de mur de 2 tuiles sur pente douce

**Règle (v1.4).** Le plan d'enceinte propose un module de 2 tuiles dans deux cas :
- sur deux tuiles de même cote, comme avant ;
- sur deux tuiles dont l'écart de cote reste sous le `maxRelief` du module (0,15), à condition que ce module ne coûte pas
  plus de triangles que deux modules de 1.

Le moteur tranche : un refus sépare le module en deux modules de 1. En terrasses, rien ne change, puisque deux tuiles y sont
à la même cote ou à 0,475 d'écart.

**La condition sur les triangles a été ajoutée après une première mesure.** Sans elle :
- les modules de 2 montaient à 69,5 % ;
- mais la carte s150 dépassait le budget du kit et du semis (45 517 triangles pour 45 000, décision D4) ;
- en cause, les clôtures (380 triangles contre 2 × 108) et les murs cassés (784 contre 2 × 272).

Sur pente, ces deux familles restent donc en modules de 1. La palissade (192 ≤ 240) et le mur de pierre droit (494 ≤ 544)
passent en modules de 2.

| mesure (organique, amplitude 3,8) | A avant | A après | B avant | B après |
|---|---:|---:|---:|---:|
| Modules de 2 ; modules de 1 ; part des modules de 2 | 29 ; 11 196 ; 0,3 % | 1 990 ; 7 274 ; **21,5 %** | 26 ; 11 977 ; 0,2 % | 1 999 ; 8 033 ; **19,9 %** |
| Poses par carte (moyenne) | 82,3 | 77,4 | 84,0 | 79,0 |
| Triangles des poses du kit par carte : moyenne ; maximum | 13 359 ; 24 095 | 13 120 ; 23 173 | 13 595 ; 27 620 | 13 356 ; 26 692 |
| Triangles kit + semis : maximum (≤ 45 000) | 42 207 | 42 157 | 39 483 | 39 383 |
| C1 largeur moyenne des portes (≤ 5) ; part à ≤ 2 ouvertures (≥ 0,60) ; fermeture (≥ 0,75) | 4,51 ; 0,774 ; 0,810 | 4,51 ; 0,774 ; 0,810 | 4,39 ; 0,731 ; 0,810 | 4,39 ; 0,731 ; 0,810 |
| C2 maximum par carte ; C3 ; C4 ; C5 | 1,03 % ; 0,943 ; 0,882 ; 0 | 0,93 % ; 0,943 ; 0,882 ; 0 | 0,82 % ; 0,953 ; 0,900 ; 0 | 0,82 % ; 0,953 ; 0,900 ; 0 |
| Liberté : 4 héros par salle ; 4 héros passent ; un héros coupe | 100 % ; 86,0 % ; 12,5 % | 100 % ; 86,0 % ; 12,5 % | 100 % ; 83,5 % ; 10,0 % | 100 % ; 83,5 % ; 10,0 % |
| Solutions cassées ; `afterDressing` | 0 ; 0 | 0 ; 0 | 0 ; 0 | 0 ; 0 |
| Draw calls estimés, maximum (≤ 60) | 34 | 35 | 34 | 36 |

Les ouvertures ne changent pas : seule la découpe des tronçons change. Le refus `pocket` passe de 1 010 à 1 057 sur A (un
module de 2 refusé est repris en deux modules de 1). Tableaux complets : `tableau-murs.md`, `diagnostic-murs-*.md`.

**Vues de dessus.** Fichiers `planche-murs-<graine>.png` (avant en haut, après en bas) et `vue-<graine>-murs-*.png`, graines
s3, s17, s42, s211, choisies dans la reprise v1.3 avant de voir les résultats. Légende : module de 2 en noir, module de 1 et
angle en gris foncé.
- **s3** : le camp fortifié (en haut à droite), entièrement en modules de 1 avant, est presque entièrement en modules de 2
  après.
- **s42** :
  - la palissade du camp (à droite) passe en modules de 2 au nord et à l'est ;
  - le mur nord du village (au centre) en partie aussi ;
  - la cour de ruine (à gauche, murs cassés) reste en modules de 1, comme attendu.
- **s17** : le mur nord du village est en partie en modules de 2, la ruine (en haut à droite) reste en modules de 1.
- **Sur les quatre cartes :** les lignes et les ouvertures sont inchangées.

## 2. Amplitude du relief

### Ce que l'amplitude commande

`tileTopY` et `surfaceY` (`src/core/terrain/surface.ts`) multiplient l'élévation par l'amplitude. En dépendent :
- **l'habillage** : refus `relief` (dénivelé sous l'empreinte) et assise des pièces (`pieceBaseY`) ;
- **le modèle de déplacement** : cote de pose `organicFootY` et pentes vues par f(g) = 1 / (1 + 2·g⁺ + 0,5·g⁻). La règle ne
  change pas ; les pentes sont multipliées par l'amplitude ;
- **la cote du héros** ;
- **les cartes de plateau** : champ d'occultation (AO) et hauteur d'ombre, bornée à 255 pour 8 unités ;
- **la surface de l'eau profonde** : 0,95 × la cote de son étendue, donc un abaissement proportionnel à l'amplitude.

N'en dépendent pas :
- les **falaises** (`isCliff`, seuil de pente en élévation, à la génération) ;
- l'**A\*** (coût calculé sur l'élévation brute) ;
- la génération de la carte nue (`architecture: false` : mêmes empreintes).

**Terrasses.** L'amplitude reste fixe à 3,8 (`TERRACE_HEIGHT_SCALE`), parce que les marches et les socles du kit rachètent un
palier de 3,8 / 8 = 0,475.

**3.8 écrit en dur.**
- `src/` : aucun, hors la constante, les tests et `KIT_TERRACE_STEP` (0,475, palier des terrasses, toujours juste).
- `src/renderer/` : aucun 3.8 ; le rendu passe par les fonctions de `surface.ts` et suit donc `HEIGHT_SCALE`.
  `src/renderer/__tests__/kit.test.ts:272` porte `STEP = 0.475`, palier des terrasses, toujours juste. Non modifié.
- `tools/` :
  - `tools/probes/joints-baseline.ts:19,25` (copie historique du rendu, ligne de base figée) ;
  - `tools/spikes/h0/main.ts:50` (prototype H0) ;
  - les paliers de terrasses `3.8 / 8` de `tools/probes/integration-mouvement-capture.ts:28`, `tools/move-demo/scenes.ts:17`,
    `tools/move-demo/probe-terrain.ts:28` et `tools/kit/lib/procgen.mjs:623`, justes puisque les terrasses gardent 3,8.

  Aucun n'a été modifié.

### Trois amplitudes, s0…s99 (`amplitudes.md`, `tableau-amplitudes-architecture.md`)

| mesure | 3,8 (actuelle) | **4,75 (×1,25)** | 5,7 (×1,5) |
|---|---:|---:|---:|
| Refus `relief` du moteur | 1 020 | 1 434 | 2 023 |
| Pièces : enfoncement côté amont, 90ᵉ centile ; pire | 0,25 ; 0,92 | 0,31 ; 1,15 | 0,36 ; 1,38 |
| Pièces : flottement, 90ᵉ centile ; pire | 0,045 ; 0,19 | 0,057 ; 0,24 | 0,069 ; 0,29 |
| Héros : flottement du pied aval, 90ᵉ centile ; pire | 0,05 ; 0,33 | 0,06 ; 0,42 | 0,07 ; 0,50 |
| Pente entre tuiles voisines, 99ᵉ centile | 0,47 | 0,59 | 0,71 |
| Trajet salle → salle voisine, médian (3,2 tuiles/s) ; temps perdu en pente | 8,65 s ; 3,2 % | 8,70 s ; 4,0 % | 8,78 s ; 4,7 % |
| Trajet départ → objectif, médian ; temps perdu en pente | 8,67 s ; 3,9 % | 8,83 s ; 4,8 % | 9,00 s ; 5,7 % |
| Triangles kit + semis : maximum | 37 809 | 37 823 | 37 768 |
| Ombre cuite : texels ombrés ; saturés à 255 | 5,8 % ; 0 | 5,8 % ; 0 | 5,8 % ; 0 |
| AO moyenne | 0,948 | 0,945 | 0,941 |
| C1 largeur ; part à ≤ 2 ouvertures ; fermeture (A) | 4,51 ; 0,774 ; 0,810 | 4,49 ; 0,780 ; 0,811 | 4,49 ; 0,766 ; 0,809 |
| C3 villages avec bâtiment ; C4 grands bâtiments (A) | 0,943 ; 0,882 | 0,938 ; 0,843 | 0,900 ; 0,797 |
| C2 maximum par carte ; C5 (A) | 0,93 % ; 0 | 0,64 % ; 0 | 0,89 % ; 0 |
| Liberté : 4 héros par salle ; 4 héros passent ; un héros coupe (A) | 100 % ; 86,0 % ; 12,5 % | 100 % ; 86,0 % ; 12,0 % | 100 % ; 86,0 % ; 12,0 % |
| Liberté (B) | 100 % ; 83,5 % ; 10,0 % | 100 % ; 83,5 % ; 9,5 % | 100 % ; 83,5 % ; 10,0 % |

**Retenue : ×1,25 (`HEIGHT_SCALE` = 4,75), désormais la valeur par défaut.**
- Tous les seuils tiennent à ×1,25 comme à ×1,5, et la liberté de mouvement est intacte.
- Le prix de ×1,25 est petit :
  - trajets +0,6 à +1,8 % en médiane ;
  - assise des pièces 0,06 plus enfoncée au 90ᵉ centile ;
  - 4 points de moins de villages à grand bâtiment (C4 0,843, seuil 0,20).
- ×1,5 ne gagne rien de mesurable en lisibilité. Il coûte le double : C4 0,797 et C3 0,900, refus `relief` doublés, trajets
  +1,5 à +3,8 %.

**Plus haut, pas plus lisible.** Dans les cartes de plateau, l'accentuation ne change ni l'ombre cuite (5,8 % de texels
ombrés aux trois amplitudes, aucun dû au relief) ni guère l'occlusion (AO 0,948 → 0,945). La raison : l'ombre descend de
0,5 unité par texel (2 par tuile), et aucune pente du terrain n'en approche (99ᵉ centile 0,59 par tuile). Le relief sera
« plus haut » à l'écran, mais pas mieux dessiné par l'ombre.

**Proposition, non appliquée** : l'autre levier est le **contraste local à la génération**. On renforcerait les écarts entre
crêtes et vallons à courte longueur d'onde, plutôt que d'étirer toute la carte. Cela donnerait des ombres et des
occlusions là où le relief est lisible. Cela touche à la génération du relief : décision à prendre.

Les trois amplitudes restent rejouables par `coeur-amplitude.ts --amplitudes x1,x1.25,x1.5` et par
`reprise-architecture-72x40.ts … --hauteur 3.8|4.75|5.7`.

## 3. Lumières du kit

- **Manifeste** (source `tools/kit/pieces.mjs`, `LIGHTS`, regénéré par `build-kit.mjs`) : étiquette `light` et champ
  `light: { r, g, b, radius, intensity }`. Les pièces étiquetées :

  | pièce | couleur | rayon (tuiles) | intensité |
  |---|---|---:|---:|
  | `gen.campfire` | #ff9a3c | 2,5 | 0,45 |
  | `dgn.torch.lit` | #ffae4a | 1,6 | 0,30 |
  | `hlw.lantern.standing` | #ffd27a | 1,4 | 0,25 |
  | `gen.gatepost.fence` | #ffd27a | 1,4 | 0,25 |

  Le poteau de porte de clôture porte une lanterne allumée sur sa potence, d'où son étiquette. Ces valeurs sont
  **prudentes**, à juger sur capture.
- **`boardLightSources`** (`src/core/board/`) ajoute une source par pose lumineuse, au centre de son empreinte.
  `updateBoardMaps` réécrit `boardLight` en entier (144×80 texels), octet pour octet comme un calcul complet.
  `emitsLight(pose)` dit au rendu quand renvoyer `boardLight` au GPU.
- **À transmettre à l'agent du rendu** : `board-textures.ts` ne renvoie aujourd'hui que `surface` et `overlay` après une pose.

**Sources par carte, s0…s29.**

| source | moyenne | minimum | maximum |
|---|---:|---:|---:|
| pièces du kit | 5,0 | 2 | 8 |
| tuiles de lave | 4,4 | 0 | 24 |

Par pièce : 60 feux de camp, 79 lanternes, 12 poteaux de porte à lanterne, aucune torche posée.

**Témoins** (`board-maps.test.ts`) :
- le manifeste étiquette les quatre pièces ;
- `boardLight` n'est pas noire autour d'un feu de camp ; mutation : sans les poses, elle l'est (hors lave voisine) ;
- après le retrait d'un feu, le recalcul partiel égale le calcul complet, lumière comprise ;
- les sources sont comptées.

## 4. Version, empreintes, seuils

- `GEN_VERSION` 9 (`types.ts`, `[SPEC-NAV-004]`). Les trois jeux de `board-identity.test.ts` sont régénérés. En terrasses, les
  cartes sont identiques à la version 8 : seul le numéro change, vérifié en recalculant avec le numéro 8. Les empreintes des
  cartes nues de `architecture.test.ts` sont inchangées.
- Spécifications mises à jour :
  - `[SPEC-GEO-004]` (amplitude) ;
  - `[SPEC-RND-004]` (assise mesurée à 4,75) ;
  - `[SPEC-MOV-001]` (règle inchangée, mesures à 4,75) ;
  - `[SPEC-DRS-003]` (v1.4) ;
  - `[SPEC-BRD-001]` (lumières du kit, recalcul partiel).
- **Attentes modifiées** :
  - `surface.test.ts` : `HEIGHT_SCALE` 3,8 → 4,75, plus `TERRACE_HEIGHT_SCALE` et `HEIGHT_SCALE_CHOICES`. Les terrasses
    comparent à `TERRACE_HEIGHT_SCALE`.
  - `navigation-socle.test.ts` : version 8 → 9.
  - `board-maps.test.ts` : le compte des sources n'est plus « une par tuile de lave », mais lave plus pièces lumineuses.
- **Témoins ajoutés** :
  - modules de 2 sur pente douce (`architecture.test.ts`) : écart ≤ `maxRelief`, jamais plus coûteux en triangles qu'en
    modules de 1, part des modules de 2 ≥ 0,10 (mesuré 19,5 % sur s0…s199 à 4,75) ;
  - amplitude réglable (`surface.test.ts`) ;
  - quatre témoins des lumières (`board-maps.test.ts`).
- Aucun seuil baissé.
- **PERF-1** : aucun test ne portait 60 ms. Le témoin PERF-1 (`hydrology.test.ts`) est relatif à la génération mesurée dans
  la suite : rien à aligner.

## 5. Codes de sortie

`npx tsc --noEmit` 0 ; `npx vitest run` 0 (361 tests, du premier coup) ; `npm run build` 0 ; sondes
`reprise-architecture-72x40.ts` (mesures, tableaux, vues), `coeur-amplitude.ts` et `build-kit.mjs` : 0.

## 6. Non vérifié

- Rendu 3D : modules de 2 sur pente, relief à 4,75, lumières du kit. Aucune capture, à refaire après fusion avec le rendu.
- Les réglages de lumière : rayon et intensité n'ont jamais été vus.
- Le renvoi de `boardLight` au GPU après une pose lumineuse, côté rendu (non touché).
- Les temps de génération : machine partagée et chargée (A10 a mesuré 704 ms en moyenne dans la suite sous charge), donc
  indicatifs.
