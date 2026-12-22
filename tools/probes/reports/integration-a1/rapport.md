# Fusion A1 : architecture v1.3 et lacs (GEN_VERSION 8) avec le relief organique par défaut

> Rédigé par IA (Claude Code), le 22/12/2026. Non relu par un humain. Branche `integration/a1`, fusion de
> `relief/organique-defaut` **en cours, non commitée** (à conclure par l'orchestrateur).

## 1. Conflit

Un seul conflit : `src/core/__tests__/board-identity.test.ts`. Résolution : les trois jeux d'empreintes sont gardés, tous à
`GEN_VERSION` 8 :

- 54×30 en terrasses ;
- 72×40 en terrasses (`terraceMode: true` explicite, comme le demandait la branche du relief) ;
- `EXPECTED_DEFAULT_ORGANIC` (72×40, défaut organique).

Les deux jeux en terrasses régénérés sont **identiques** à ceux de la lignée architecture et lacs : la fusion ne change pas
les cartes en terrasses. Seul le jeu organique est nouveau. Les numéros de version codés en dur (`6`) sont remplacés par
`GEN_VERSION`. Fichier ajouté à l'index (`git add`).

Aucun autre test à empreintes n'a demandé de régénération : les empreintes des cartes nues de `architecture.test.ts` sont
indépendantes du relief, et les captures REG-1 sont refaites au § 4.

## 2. Suite sur la fusion

`npx tsc --noEmit` 0 ; `npx vitest run` 0 (355 tests sur 355, 25 fichiers, du premier coup) ; `npm run build` 0. Aucun
test n'a demandé autre chose que la régénération des empreintes.

Les témoins d'architecture tournent maintenant en relief organique :

| témoin | mesuré | seuil |
|---|---|---|
| C1 largeur moyenne des portes | 4,51 | ≤ 5 |
| C1 enceintes à ≤ 2 ouvertures | 0,774 | ≥ 0,60 |
| C1 fermeture moyenne | 0,810 | ≥ 0,75 |
| A8 (72×40) | 1 couplage par navigation sur 900 comparaisons | < 2 % |
| A8 (54×30) | 1 couplage par occupation et 1 par navigation sur 870 comparaisons | < 2 % |
| Portails ancrés posés | 32 | garde ≥ 25 |

## 3. Architecture : terrasses / organique (même fusion)

Mesures de `tools/probes/reprise-architecture-72x40.ts mesure <étiquette> [--terrasses]`. Tableau complet :
`tableau-architecture.md` (avec la colonne « après » de la reprise, `GEN_VERSION` 7, en terrasses). Diagnostics :
`diagnostic-fusion-*.md`.

### Échantillon A (graines des tests)

| mesure | terrasses | organique (défaut) |
|---|---:|---:|
| C1 largeur moyenne des portes (≤ 5) | 4,52 | 4,51 |
| C1 part à ≤ 2 ouvertures (≥ 0,60) | 0,774 | 0,774 |
| C1 fermeture moyenne (≥ 0,75) | 0,809 | 0,810 |
| Enceintes complètes bâties ; dont à ≤ 2 ouvertures | 177 ; 137 | 177 ; 137 |
| C2 ancres perdues, maximum par carte (≤ 2 %) | 0,69 % | 1,03 % |
| C3 villages avec bâtiment (≥ 0,75) | 0,950 | 0,943 |
| C4 tour ou maison 3×3 (≥ 0,20) | 0,907 | 0,882 |
| C5 enceintes avec > 2 props de nature | 0 | 0 |
| Triangles kit + semis : maximum (budget d'intégration ≤ 45 000) ; moyenne | **45 411** (s150) ; 26 976 | 42 207 ; 25 991 |
| Draw calls estimés : maximum (≤ 60) | 37 | 34 |
| Solutions cassées ; `afterDressing` non vide | 0 ; 0 | 0 ; 0 |
| Liberté : salles à thème tenant 4 héros mobiles | 100 % | 100 % |
| Liberté : cartes où les 4 héros passent | 86,0 % | 86,0 % |
| Liberté : cartes où un héros arrêté coupe une sortie ou l'objectif | 12,5 % | 12,5 % |
| Refus `relief` du moteur (s0…s199) | 1 201 | **2 017** |
| Temps de génération, moyenne (ms, indicatif) | 104,5 | 119,5 |

### Échantillon B (s200…s399)

| mesure | terrasses | organique |
|---|---:|---:|
| C1 largeur moyenne des portes | 4,40 | 4,39 |
| C1 part à ≤ 2 ouvertures | 0,741 | 0,731 |
| C1 fermeture moyenne | 0,810 | 0,810 |
| C2 ancres perdues, maximum par carte | 0,86 % | 0,82 % |
| C3 villages avec bâtiment | 0,953 | 0,953 |
| C4 tour ou maison 3×3 | 0,902 | 0,900 |
| C5 | 0 | 0 |
| Triangles kit + semis, maximum | 43 936 | 39 483 |
| Liberté : 4 héros mobiles par salle ; 4 héros passent ; un héros coupe | 100 % ; 83,5 % ; 10,0 % | 100 % ; 83,5 % ; 10,0 % |
| Refus `relief` | 1 111 | 1 522 |
| Temps de génération, moyenne (ms) | 109,8 | 102,7 |

**Budgets du jeu par défaut** : sonde `integration-large-measure.ts` (s0…s29, organique), lancée sur une copie de la
fusion. Kit et semis : moyenne 25 721 triangles, maximum 37 552 (≤ 45 000). Draw calls estimés au plus 33 (≤ 60).
Terrain : 5 978 triangles (≤ 10 000).

Tous les seuils tiennent en organique. Aucun réglage n'était nécessaire et aucun seuil n'a été modifié. Les écarts entre
les deux reliefs sont de l'ordre du bruit d'échantillon, sauf les points suivants.

- **Dépassement en terrasses** : une carte en terrasses (s150, échantillon A) dépasse le budget d'intégration de 45 000
  triangles (45 411). Ce n'est plus le mode par défaut, et le budget du cœur (85 000, témoin B5) tient. À surveiller si les
  terrasses restent proposées.
- **Le relief continu change la nature des murs, pas les ouvertures.** Les refus `relief` augmentent de 68 % sur A (dénivelé
  de surface sous l'empreinte, mesuré sur des pentes continues au lieu de dalles plates). Le constructeur d'enceinte fait
  aussi beaucoup plus de tentatives : 42 en moyenne par enceinte (au plus 116) au lieu de 29, pour un plafond de 160. Ces
  refus ne laissent aucune brèche : les brèches restent à 97 % des refus `pocket` dans les deux reliefs. Mais le plan
  d'enceinte ne propose un module de 2 tuiles que sur deux tuiles de même hauteur (`tileTopY` égal), condition presque jamais
  remplie en relief continu. Sur s0…s39 :
  - terrasses : 380 modules de 2 et 181 modules de 1 ;
  - organique : 2 modules de 2 et 972 modules de 1.

  Les murs en relief continu sont donc faits de pièces d'une tuile, deux fois plus nombreuses. À l'œil, dans les captures,
  la palissade reste continue.
- **Proposition, non faite** : proposer le module de 2 quand l'écart de hauteur reste sous le `maxRelief` de la pièce, et
  laisser le moteur trancher, comme il le fait déjà par la séparation en deux modules de 1. Cela change les cartes
  organiques, donc demanderait `GEN_VERSION` 9 et une nouvelle régénération des empreintes : décision de l'orchestrateur.
- **Dépendances** : les refus `relief` qui en font manquer une passent de 33 à 52 sur A, sans effet sensible sur C3 et C4.

## 4. Captures de référence REG-1

Refaites avec `npx vite-node tools/probes/a1-shaders-reference.ts capture` (12 images : 6 graines × vue de jeu et vue
entière, relief organique, temps figé), puis deux comparaisons `compare` : **code 0 les deux fois**. Les 12 images sont
conformes, 0 pixel différent, écart maximal 0. Poids : 12 PNG, 5 970 297 octets au total (5,7 Mo, de 0,4 à 0,64 Mo par
image), dans `tools/probes/reports/a1-shaders/reference/actuel/`.

## 5. Captures du jeu réel

Script : `npx vite-node tools/probes/integration-a1.ts`. Relief organique, temps figé, 1920×1080, JPEG. Pour chaque graine :
vue de jeu et vue entière, en (a) rendu actuel et (c) toon + cartes, plus un zoom du centre dans `zoom/`. Graines : s1
(camp fortifié, village) et s2 (sanctuaire clos, village), choisies parce qu'elles portent des enceintes. Poids du dossier :
1,1 Mo.

Ce que je vois :

- **Enceintes en 3D, s1** : le camp fortifié (en haut à gauche) est une palissade de bois continue sur trois côtés. Le côté
  sud a une porte encadrée de poteaux à bannière rouge, avec des tentes, un abri et un feu à l'intérieur. Vue de près, la
  palissade suit la pente sans trou visible malgré ses modules d'une tuile. Le village (au centre en haut) : tour, maisons,
  puits, et un **bout de mur de pierre bas** à l'est qui s'arrête net (amorce), lisible comme une ruine plutôt que comme une
  enceinte.
- **Enceintes en 3D, s2** : le sanctuaire clos (à droite) est une grille de fer noire sur un grand rectangle, avec des
  poteaux à lanterne aux portes. Le côté nord n'est fermé que par deux tronçons courts encadrant une large ouverture, et le
  côté ouest a un long trou entre deux poteaux. L'enceinte se lit, mais elle est plus ouverte que ce que la mesure (2
  ouvertures) laisse imaginer, parce qu'une ouverture peut être longue. Les stèles sont dans l'enceinte. Les portes ont la
  bonne largeur pour le héros ; aucune pièce de mur ne flotte ni ne s'enfonce à l'œil.
- **Lacs** : formes arrondies d'ensemble (s1 : grand lac à gauche ; s2 : deux lacs au centre droit), cœur profond plus
  foncé qui suit la rive. Mais le **liseré cyan de la rive est en marches d'escalier** à l'échelle de la tuile : « en dents
  de scie », très visible en vue de jeu (s1). Le rendu de l'eau est hors périmètre (jalon suivant).
- **Pièces sur les pentes** : arbres, rochers, colonnes, stèles et tonneaux sont posés sur les pentes continues sans flotter
  visiblement. Une colonne blanche paraît juchée sur une pierre grise dans le cratère (zoom s1, vue entière) ; à vérifier si
  c'est une colonne brisée sur son socle ou deux pièces superposées.
- **Cratère** : grande surface brune à bord en marches d'escalier, comme les lacs. Une tache de lave orange au centre. Des
  arbres et des colonnes sont posés dedans.
- **Rendu actuel contre toon + cartes** : différence faible à cette distance (ombres un peu plus nettes, lave plus franche
  en toon) ; mêmes poses et même cadrage.
- **Héros** : en vue de jeu, il est près d'un feu de camp (s1) et des tonneaux de l'avant-poste (s2). L'avant-poste ne
  l'encombre pas.

## 6. Seuils et attentes modifiés

Aucun seuil modifié. Attentes modifiées :

- empreintes de `board-identity.test.ts`, trois jeux à `GEN_VERSION` 8 ;
- version attendue `6` remplacée par `GEN_VERSION` dans ce même fichier ;
- références REG-1 refaites.

La sonde `reprise-architecture-72x40.ts` gagne l'option `--terrasses`.

## 7. Non vérifié

- Draw calls réels dans le navigateur pour ces deux graines (estimation hors navigateur seulement).
- La pièce « colonne sur pierre » du cratère de s1.
- Temps de génération sur machine calme (machine partagée).
- Captures en terrasses de la fusion (non demandées).
