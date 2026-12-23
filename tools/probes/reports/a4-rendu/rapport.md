# A4, partie rendu : l'atmosphère affichée (maquette, en attente de validation)

Spécification : `[SPEC-RND-007]` (`SPECS.md`). Contrat du cœur : `[SPEC-ATM-001…006]`, `tools/probes/reports/a4-atmosphere/rapport.md`.

```
npx vite-node tools/probes/a4-rendu.ts maquette        # captures ci-dessous (s19, s1)
npx vite-node tools/probes/a4-rendu.ts lis             # LIS-3, LIS-4, COL-1, LIS-1/2 du cœur (6 graines × 4 états)
npx vite-node tools/probes/a4-rendu.ts budget          # draw calls, textures, programmes
npx vite-node tools/probes/a4-rendu.ts pleine <dossier hors dépôt> capture|compare   # défaut au pixel près, pleine résolution
npx vite-node tools/probes/a1-shaders-reference.ts compare                          # REG-1
```

Jeu réel, relief continu, temps figé, 1920×1080, Chromium sans tête (rendu logiciel). **Pour juger** : `?atmo=midi|pluie|brume|nuit|carte`
ou « Atmosphère (maquette A4) » dans le panneau de débogage. Sans paramètre : midi clair, le rendu validé.

## Ce qui est construit

- **Choix et état affiché** (`src/renderer/board/atmosphere-render.ts`) : `midi`, `pluie`, `brume`, `nuit` (états de référence du
  cœur), `carte` (état dérivé, `atmosphereForMap`). L'état affiché est l'état choisi **borné par le masque de la carte**
  (`boundAtmosphere`) : la brume de référence brute sort de LIS-1 sur toutes les cartes ; affichée, elle est réduite (s19 :
  densité 124 → 101, nuages 113 → 92).
- **Lumière selon l'heure** : bandes du toon et gain de la carte de lumière du cœur sur terrain, kit et eau (l'eau suit l'heure
  par ses bandes) ; soleil de direction fixe. Fond de scène et lumières de Babylon (héros, gabarits) mis à l'échelle par
  ambiante / 0,45 et soleil / 0,55 ; fond désaturé par la couverture et tiré vers la brume. Socle : même toon que le terrain.
- **Brume de hauteur** (`hcHeightFog`, sans texture), **ombres de nuages** (`hcCloudShadow`, bruit de valeur sans texture, défilent
  avec le vent, motif fixe en temps figé), **lisibilité** (`hcLegibilityCap` écrit à partir des constantes du cœur ; masque du
  cœur téléversé à la place d'`overlay.B`, portes à 255, réécrites après une pose). Détails : `[SPEC-RND-007]`.
- **Défine `HC_BOARD_ATMOS`** seulement quand l'état porte brume ou nuages et que les cartes sont lues : midi et nuit claire
  compilent le même texte de shader qu'avant.
- **Héros** : ni brume ni ombre de nuage (contrat du cœur) ; il prend la teinte de l'heure par les lumières de Babylon
  (hémisphérique × ambiante, directionnelle × soleil), et la lumière des feux sous ses pieds suit le gain de l'heure (2,2 la nuit).
- **Précipitations : hors périmètre (A5).** L'état « pluie » se juge ici sur sa lumière, sa couverture et sa brume
  (sa brume vaut 0). Le rapport LIS-1 du cœur compte quand même l'opacité de la pluie (0,035 au-dessus du héros), que rien n'affiche.

## Ce que montre chaque état (regardé sur les captures)

Fichiers : `<graine>-<jeu|entiere>-<état>.jpg`, planches `<graine>-<jeu|entiere>-planche.jpg` (2 × 2, demi-taille),
`gros-plans/` (gauche midi, droite l'état).

- **Midi** : identique au rendu validé (voir plus bas).
- **Pluie** (9 h 15, ciel couvert à 100 %) : tout le plateau est terni et plus sombre, d'un vert-olive sale. Le ciel est couvert,
  donc le voile des nuages est **uniforme** : on ne voit pas de taches de nuages. Les ombres portées restent visibles mais plus
  faibles. L'eau est plus sombre. Lisible ; c'est l'état le plus terne. **Sans pluie, il ressemble à « midi en plus gris ».**
- **Brume** (6 h 45, plafond à 65 % du relief) : voile beige chaud sur les parties basses ; les crêtes et le cratère de s1
  émergent. Arbres et pièces ont le pied dans la brume et la tête dehors. Le fond devient gris. **Défauts vus** : (1) le masque
  de lisibilité **découpe la brume** : autour du squelette elle est deux fois plus faible, et l'on voit des couloirs plus nets aux
  bords presque droits qui suivent les chemins (net dans `gros-plans/s19-creux-brume.jpg` en haut, et dans le cratère de
  `s1-jeu-brume.jpg`, à gauche du héros) ; c'est la règle du contrat rendue visible. (2) Le bord haut de la nappe dessine une
  ligne de niveau visible en vue de jeu (atténuée par le bruit, pas supprimée). (3) Sur s19 vue entière, la brume couvre
  presque tout le plateau : effet « délavé » plutôt que « creux remplis ». Les chemins restent lisibles partout.
- **Nuit** (0 h 15, nuit claire) : « nuit américaine » bleutée, lisible ; le cœur impose une bande haute à au moins 60 % de midi,
  donc la nuit reste claire. Les feux de camp et les lanternes posent une tache chaude nette au sol et sur les tentes
  (`gros-plans/s1-feu-nuit.jpg`, `s19-feu-nuit.jpg`) ; la lave rougeoie et éclaire son entourage, bien plus visible que de jour
  (`gros-plans/s1-lave-nuit.jpg`). L'eau passe au bleu froid : elle suit l'heure. Le héros est bleuté comme le décor, et plus
  clair près du feu du départ (lumière émissive × 2,2) : il ne jure pas, il ressort un peu. **Défauts** : les pièces sombres du
  kit (palissades, tonneaux) deviennent très sombres ; la nuit « porte » peu le contraste chaud/froid ailleurs que près des sources.
- **Nuages qui scintillent** : non observable en temps figé. Par le calcul : vent au plus 1,5 unité/s, échelle 1/12, soit
  0,002 unité de bruit par image ; bruit lisse (pas de scintillement attendu). Non vu en mouvement.

## Lisibilité mesurée (6 graines s1, s3, s7, s10, s21, s42 ; `lis/lis.md`)

LIS-3 = part des paires praticable / falaise voisine de contraste ≥ 1,5 ; LIS-4 = même mesure après simulation de protanopie et
de deutéranopie (Machado 2009, sévérité 1). Sol seul, vue de jeu / vue entière. **Aucun seuil touché.**

| état | LIS-3 | LIS-4 protanopie | LIS-4 deutéranopie | médiane du contraste (jeu) | scène complète, LIS-3 |
|---|---:|---:|---:|---:|---:|
| midi | 72,7 / 72,6 % | 72,7 / 72,6 % | 72,2 / 72,9 % | 2,54 | 70,1 / 68,3 % |
| pluie | 66,8 / 64,0 % | 66,3 / 63,0 % | 67,9 / 64,4 % | 1,85 | 60,4 / 59,1 % |
| brume | 65,8 / 59,7 % | 65,8 / 58,8 % | 65,8 / 60,1 % | 1,63 | 63,6 / 56,8 % |
| nuit | 64,7 / 62,7 % | 64,7 / 62,7 % | 64,7 / 62,7 % | 1,81 | 59,4 / 57,8 % |

Midi retrouve exactement le point de départ (72,7 / 72,6 %, rapport des retouches). Chaque autre état perd 6 à 13 points :
la pluie et la nuit resserrent l'écart entre bandes (soleil plus faible), la brume rapproche tout de sa couleur. Les deux
daltonismes ne changent presque rien (contraste de luminance, palette sans paire rouge / vert critique).

**COL-1** (sol sec dans la gamme de l'eau, 160°–260°) : midi 0 et 1 pixel sur 204 157 / 347 605 ; pluie 0 ; brume 0 ;
**nuit 4 451 (2,2 %) et 9 721 (2,8 %) : COL-1 échoue la nuit.** Ce ne sont pas des sols poussés par les feux : ce sont des
gris neutres très sombres teintés par l'ambiante bleue (ex. 29, 35, 39), sur les bords du plateau et la roche. Le risque relevé
par le cœur (lumière forte qui pousse un sol vers l'eau ou la lave) : **teinte de lave** sur sol sec (≤ 35° ou ≥ 345°,
saturation ≥ 0,55, max ≥ 140) : midi 15 / 9 px, pluie 246 / 224 (0,12 %, sable orangé clair de l'aire du départ sous l'ambiante
plus chaude de 9 h), brume 24 / 14, nuit 5 / 33. Les feux de nuit (gain 2,2) n'ont pas fait basculer de sol vers la lave sur
ces graines. Décision à prendre : COL-1 la nuit (définition de la gamme pour des gris sombres, ou ambiante moins bleue).

**LIS-1 / LIS-2 du cœur** sur l'état affiché : 6 cartes sur 6 en règle pour les 4 états (squelette max : pluie 0,204,
brume 0,249 ; point clé max : 0,085 et 0,077).

## Budgets (6 graines ; `budget/budget.md`)

- **Draw calls : 0 ajouté** (22–34 en vue de jeu, 29–36 en vue entière, les mêmes dans les 4 états).
- **Lectures de texture du terrain : 11, inchangées** ; le masque est dans `overlay.B`, déjà lu (même lecture pour l'eau et le
  kit). Textures par matériau inchangées (3 / 3 / 3).
- **Bruits ajoutés** (seulement sous `HC_BOARD_ATMOS`) : ombre de nuage = 2 bruits de valeur (8 hachages) par pixel ; brume =
  2 bruits de valeur par pixel ; plus une division et quelques opérations. Midi et nuit claire : 0 (corps neutres).
- **Programmes compilés** : 16 à midi ; la première bascule vers un état avec brume ou nuages en compile 6 de plus (variante
  `HC_BOARD_ATMOS` des matériaux du plateau), 22 au total ensuite. Bascule jusqu'à la scène prête ≈ 0,9 s (sonde, temps figé).
- **Masque de lisibilité** : 17 à 31 ms par carte dans le navigateur (une fois, avec les cartes de plateau).
- Pas de conclusion sur les images par seconde (rendu logiciel sans tête).

## Défaut inchangé (critère 4)

- `a1-shaders-reference.ts compare` (REG-1, réduit par 3) : **code 0**, 12 images, 0 pixel différent.
- `a4-rendu.ts pleine … compare` (pleine résolution, seuil 0, contre des captures faites avant toute modification) : dernière
  passe **12 / 12 identiques au pixel près, code 0**. Bruit du rendu logiciel lui-même : le code d'origine, comparé à ses propres
  captures, donne de 0 à 6 pixels d'un niveau au bord anticrénelé de l'eau de s21 (et 1 pixel sur s1 vue entière) selon les
  passes ; les passes avec le code final restent dans ce bruit, aux mêmes endroits. Une première version, sans le défine
  `HC_BOARD_ATMOS`, changeait de 1 à 5 pixels d'un niveau sur 4 images de façon stable (arrondis du compilateur) : écartée.

## Écarts au contrat du cœur

- Aucun changement dans `src/core/`.
- **Ombre de nuage** : `atmosphereUniforms` décrit « assombrit de force × ombre » ; le rendu tire vers la bande basse (soleil
  caché) avec cette opacité, combinée par max avec l'ombre portée (pas de double ombre). L'opacité ne dépasse jamais
  force × k, comme le modèle de `opacityAt`.
- **Brume** : plafond abaissé par endroits par un bruit (jamais relevé) : opacité toujours ≤ `fogOpacity` × k. La brume est
  évaluée à la cote du fragment (les pièces hautes sortent de la nappe) ; le cœur l'évalue à la cote du sol.
- `hcCloud.w` et `hcFog.w` (libres dans la proposition) : décalage du bruit tiré de la graine, et 0.
- Tranches du diorama, jupe de l'eau et lave : hors brume et nuages (le cœur ne les distingue pas ; sans effet sur LIS).
- L'état « pluie » : `report.heroMax` compte des précipitations non affichées.

## Limites

- Pas d'interpolation de 3 s au passage de carte : l'état change d'un coup.
- Pas de lumière des feux sur l'eau (l'ajouter changerait le défaut à midi).
- Brume découpée en couloirs par le masque (voir « Brume »).
- Une capture par état de référence ; `carte` n'a été vérifié que par test (égal à `atmosphereForMap`), pas sur capture.

## Non vérifié

- Mouvement des nuages et de la brume (pas de capture hors temps figé) ; scintillement.
- Coût réel sur téléviseur, images par seconde.
- `carte` sur capture ; neige, orage, aube et crépuscule (aucun état de référence).
- Relief en terrasses avec l'atmosphère.
- Le goût : force de la brume, bleu de la nuit, teinte de la pluie — à juger par le propriétaire.
