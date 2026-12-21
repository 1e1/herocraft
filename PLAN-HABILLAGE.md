# HEROCRAFT — Plan d'habillage du monde (façon Warcraft III / Myth II)

> Rédigé par IA (Claude Code · Fable 5.2, à partir de travaux délégués à des agents Opus 5.5), le 18/12/2026. Non relu par un humain.
> S'appuie sur [`docs/etat-de-l-art/`](docs/etat-de-l-art/README.md) et sur deux sondes rejouables : [`joints-baseline`](tools/probes/reports/joints-baseline.md) et [`pathfinding-baseline`](tools/probes/reports/pathfinding-baseline.md).

## 0. Avancement au 18/12/2026

| Jalon | État | Preuve | Commit |
|---|---|---|---|
| H0 — Essais du kit | fait | [rapport et 20 captures](tools/probes/reports/h0/h0-essais-kit.md) | `a372f81` |
| H1 — Socle de navigation | fait | 12 tests témoins ; sonde P1 : 100 % de sorties atteignables sur 600 cartes (74 à 81 % avant) | `1480ae9` |
| H2 — Altitude unique | fait | 25 tests témoins ; [sonde](tools/probes/reports/h2/altitude-check.md) : 0 % de props flottants ou enterrés dans les deux modes (100 % enterrés avant en mode organique) | `ada62e7` |
| H3 — Moteur de pose | fait | 34 tests témoins ; [sonde](tools/probes/reports/h3/dressing-stress.md) : un habilleur aléatoire de 80 tentatives ne casse aucune carte sur 200, sa variante sans filet les casse toutes ; ≈ 3 à 4 ms par carte | `5f372c7` |
| H4 — Kit et manifeste | fait | 20 tests témoins ; 29 maillages sources, 38 pièces, 0,44 Mo ; [captures et mesures](tools/probes/reports/h4/metrics.json) : 300 poses en 30 draw calls ; habillage type à 62 128 triangles pour 85 000 | `2f604db` |
| H5 — Architecture v1 | fait, visuel à reprendre | 25 tests témoins ; [sonde](tools/probes/reports/h5/architecture-report.md) : solution jamais cassée sur 450 cartes, 0 raccord orphelin, 86,8 % des salles à thème habillées (60,3 % complètes), 64,9 poses par carte, 25 maillages et 17 116 triangles au plus, 30,8 ms par carte | `033aa10` |
| Semis en instances | fait | anciens props affichés par les pièces du kit ; [mesures](tools/probes/reports/v1-semis/metrics.md) : 158 à 219 draw calls avant, 27 à 32 après | `9ee9d5e` |
| Kit v3 | fait | module d'une tuile, angle et poteau de porte à bannière par famille ; props à ×0,65 ; puits, étal, charrette, maison 2×2 ; 57 maillages, 71 pièces ; [maquette](tools/probes/reports/v1-kit/b-enclosures-3-families.png) | `d98cf0c` |
| Architecture v1.1 | fait | [sonde avant / après](tools/probes/reports/v2/architecture-report.md) : poteaux ordinaires 72,2 % → 8,4 % des pièces d'enceinte, village habillé 48 % → 96 %, camp complet 41 % → 68 %, salles à thème habillées 86,8 % → 98,3 % ; types de salle tirés au sort (`GEN_VERSION` 3) | `1d357ed` |
| Architecture v1.2 (resserrage) | fait, deux cibles manquées | [sonde avant / après](tools/probes/reports/v3/architecture-report.md) : porte moyenne 12,4 → 5,0 tuiles, enceintes fermées à 75 % ou plus 3 % → 44 %, villages avec un bâtiment 34 % → 80 %, aucun arbre dans les enceintes complètes ; `GEN_VERSION` 4 | `48d24fc` |
| Intégration | verte | 235 tests, typage, build ; **fusionnée dans `main` le 21/12/2026**, non poussée | `main` |

Ce que ces trois jalons ont changé dans le plan :

- **Portes** : aucune ouverture du kit ne laisse passer le héros à ×0,5 (`wall_doorway` mesure 2,00 de large). Une porte est donc un **module absent entre deux poteaux**, sur 3 tuiles.
- **Personnages** : étirés à l'empreinte 2×2, ils feraient 3,8 à 4,3 unités de haut. Ils sont à afficher vers 2,5 de haut, l'empreinte de collision restant 2×2. Un personnage KayKit coûte 10 draw calls et 5 296 triangles : ses sous-maillages sont à fusionner (ajouté à H4).
- **Murs sur pente** : sous un module, l'écart de terrain atteint 1,07 unité ; un mur bas y déborde dans le vide. L'architecture v1 (H5) se fait donc **en mode terrasses**, où H2 garantit une dalle plate par tuile ; le mode organique attend le terrassement de H6.
- **Import** : après cuisson de la transformation, l'ordre des indices est à inverser, sinon les faces sont retournées (ajouté à H4). L'atlas fusionné fonctionne sans couture visible.
- **Graines** : `genVersion` vaut 2 ; 68 graines par défaut sur 200 donnent une carte différente (salles qui se recouvraient, désormais séparées).
- **Garde** : elle garantit aussi chaque salle et trace ce qu'elle taille dans `navRepairs`.

**Décision de l'utilisateur, le 18/12/2026, sur captures : murs ×0,5 plafonnés à 1,2 unité, héros affiché à 2,5 de haut** (capture `tools/probes/reports/h0/captures/s05-h12-close-char25.png`). D1 et D2 sont donc tranchées (§ 7).

Points ouverts à l'entrée du jalon H5, **tous traités le 18/12/2026** :

| Point | Résolution | Preuve | Commit |
|---|---|---|---|
| Règle d'occultation trop stricte | Elle ne protège plus que le squelette, le spawn, l'objectif et les couloirs étroits : une pièce haute passe au nord d'un chemin, pas au sud | Refus pour occultation de 18,6 % à 4,8 % avec le kit réel ; tente et autel posables ; [sonde](tools/probes/reports/h3/dressing-stress.md) | `7172ba5` |
| Semis non dégagé sous les empreintes | Une pose retire les props sous toute son empreinte ; une annulation les restaure | 1 774 superpositions relevées avant, 0 après, sur 400 cartes | `7172ba5` |
| Sol météoritique bleu | Verre d'impact violet sombre ; plus aucune teinte de sol sec dans la gamme de l'eau | Test de teintes sur chaque lithologie, biome et 40 cartes ; [captures](tools/probes/reports/p2/s10-terrasses-crater-apres.png) | `844e0d7` |
| Faces de palier presque noires | Couleur de roche de la tuile haute ; les falaises infranchissables restent nettement plus sombres | Pixel mesuré sur la même face : 41 avant, 80 après | `844e0d7` |
| Personnage à 10 draw calls | Chevalier du kit à 2,5 de haut, fusionné en un seul maillage animé : 1 draw call ; pion procédural en repli ; asset allégé de 3,66 Mo à 341 Ko | 13 tests ; [captures](tools/probes/reports/p2/hero-canon.png) | `844e0d7` |
| Kit incomplet | Angle de pierre, 3 bâtiments, nature verte, grande tente, abri, totem, coffre, stèle, autel bas, marches d'un palier, socles : 46 maillages, 56 pièces, 0,67 Mo | Chaque pièce acceptée au moins une fois par le moteur ; [captures](tools/probes/reports/p3/p3-village.png) | `82d49fd` |
| Mode organique jamais vu | Regardé sur 3 graines ; aucun objet enterré ou flottant visible | Défauts listés ci-dessous | `844e0d7` |
| Porte d'une tuile infranchissable | Aucun travail : le générateur n'ouvre que des portes de 3 tuiles | — | — |

Ce que ces corrections ont mis au jour, et qui reste à traiter :

- **L'application réelle fait 228 draw calls sans héros**, à cause du semis de props clonés un par tuile ; le budget est de 60. Le kit seul en coûte 30 pour 300 poses. La refonte du semis en instances (H7) devient prioritaire.
- **Le budget de 35 maillages sources s'applique désormais par carte**, plus au kit entier (plafond du manifeste : 48).
- **Le moteur refuse tout changement de longueur de chemin**, raccourci compris, puisque dégager un arbre peut en ouvrir un. Conservateur ; 3 cartes concernées sur 400.
- **Mode organique** : l'eau n'est qu'une couleur de sommet et déborde sur les pentes ; les falaises y deviennent des traînées floues. En mode terrasses comme en organique, un volcan est peint presque entièrement en lave.
- **Petite maison du pack Hexagon** : plus petite que le héros, elle se lit mal ; à remplacer ou agrandir.
- **Socles** : ils ne rachètent qu'un palier.

**Bilan de H5 (18/12/2026) : les cartes sont habillées, les garanties tiennent, le rendu reste à reprendre.**

Ce que montrent les captures de six graines choisies d'avance (`tools/probes/reports/h5/`) :

- Les thèmes se distinguent : camp (tente, totem, tonneaux), ruine (piliers et pans de mur autour d'un coffre), sanctuaire (stèles à runes, autel, tombes), village (murs de pierre au nord de l'objectif).
- **Les enceintes se lisent comme des rangées de colonnes** : 72 % de leurs pièces sont des poteaux. Le bord des salles est elliptique, donc en escalier, et le kit n'a ni angle ni module d'une tuile pour la palissade et la clôture.
- **Les portes ne se repèrent pas à l'œil** : une ouverture n'est qu'un trou dans une file de poteaux.
- **Les props à ×1 paraissent surdimensionnés** à côté des murs à ×0,5 : tonneaux et caisses sont aussi hauts que les murs.
- **Le village n'est habillé que sur 48 % des cartes** : dans une salle de 7×7, le liseré réservé de l'objectif (5×5) interdit toute ancre à liseré.
- **Répétition** : chaque thème tombe toujours au même endroit de la carte, la topologie attribuant les types de salle dans un ordre fixe.
- **Budget** : 158 à 219 draw calls par scène, dont 17 à 24 pour le kit ; le reste vient de l'ancien semis cloné.

Suite proposée, par ordre de gain visuel :

1. **H5.1 — enceintes lisibles** : tracer les enceintes en segments droits (boîte englobante de la salle rognée par le terrain), ajouter au kit un angle et un module d'une tuile pour la palissade et la clôture, et un poteau de porte distinct (plus haut, bannière ou torche).
2. **H5.2 — échelles et village** : ramener les props vers ×0,6 à ×0,7, ajouter une ancre de village sans liseré (puits, étal, charrette), remplacer la petite maison.
3. **H7 avancé — semis en instances** : remplacer l'ancien semis d'arbres et de rochers par les pièces de nature du kit, pour passer sous 60 draw calls.
4. **Variété** : attribution aléatoire des types de salle, deux ou trois variantes de gabarit par thème.

**Bilan des quatre reprises visuelles (18/12/2026).**

Méthode appliquée, tirée de [`docs/REX-habillage.md`](docs/REX-habillage.md) : maquette à la main d'abord, capture de la combinaison exacte, puis seulement le générateur.

Ce que montrent les captures des six mêmes graines (`tools/probes/reports/v2/`) :

- **Camp fermé** : palissade rectangulaire à vrais angles, porte à deux bannières, tente, abri, totem, feu — proche de la maquette.
- **Village** : mur de pierre bas au nord fermé par deux poteaux à bannière, étal, puits, tonneaux autour de l'objectif. Presque jamais de maison : la maison 2×2 ne trouve pas de place une fois sur deux, à cause de la règle d'ombre.
- **Écart restant avec la maquette** : la plupart des salles sont traversées par plusieurs couloirs, donc leurs enceintes portent de larges ouvertures (12,4 tuiles en moyenne). Elles se lisent comme des pans de mur droits autour d'une cour, pas comme des rectangles fermés à une seule porte.
- **Budget à la limite** : semis et poses réunis atteignent 35 maillages sources sur la carte la plus chargée, pour un plafond de 35 ; les gabarits ont dû être allégés (plus de tour ni de maison 3×3).
- **Sol volcanique** : il était peint en lave au-dessus d'une certaine altitude ; corrigé en basalte sombre (`fix(render)` qui suit `1d357ed`).

Suite possible sur l'habillage, par gain visuel décroissant :

1. Portes plus étroites : choisir le rectangle pour limiter les croisements avec le squelette, ou donner une variante sans mur aux salles-carrefours.
2. Bâtiments du village : une maison basse, ou une pose derrière le mur nord qui passe la règle d'ombre.
3. Dégager le semis à l'intérieur des enceintes complètes ; aligner la colonnade des ruines.
4. Relever le budget de maillages par carte, ou fusionner des pièces, pour retrouver tour et grande maison.

**Bilan du resserrage (21/12/2026).**

- **Portes** : une porte de 3 à 4 tuiles par passage du squelette ; largeur moyenne 5,0 tuiles au lieu de 12,4.
- **Enceintes** : le rectangle est choisi pour se fermer ; une salle-carrefour prend la variante ouverte de son thème plutôt qu'une enceinte en lambeaux. Fermeture moyenne du pourtour : 70,2 % (51,2 % avant). **Cible de 75 % non atteinte** ; 59,4 % des enceintes complètes ont au plus 2 portes, pour 60 % visés. Les témoins vérifient le niveau mesuré et le disent en commentaire.
- **Ce qui bloque la fermeture** : les bandes réservées du squelette traversent les salles et font environ 9 % des lignes ; aucun mur ne peut s'y poser.
- **Recoins morts** : le moteur tolère, sur option, un recoin isolé de 8 emplacements au plus, hors salle, hors chemin, sans ressource ni sortie. Perte moyenne : 0,22 % des emplacements atteignables d'une carte, 1,5 % au plus. Cela assouplit l'invariant NAV-7 du § 5 pour l'architecture seulement.
- **Village** : bâtiments adossés au côté nord ; tour ou grande maison dans 68 % des villages.
- **Contrepartie** : les ruines et sanctuaires complets reculent (83 → 77 % et 79 → 69 %), ces salles prenant plus souvent la variante ouverte ; la génération passe de 30,9 à 35,7 ms.

Reste à faire sur l'habillage, hors des jalons H6 et H7 : cours de ruine encore en lambeaux dans les carrefours, villages sans mur nord bien visible, cartes sans aucune enceinte (graine s7).

## 1. But

Remplacer le semis actuel (un prop par tuile, sans orientation ni composition) par un **générateur d'architecture** qui habille chaque salle de façon cohérente — camp, ruines, sanctuaire, enceintes, portes, ponts, voirie — avec trois garanties :

1. le niveau reste **soluble** : spawn → objectif → sorties, pour le héros 2×2 ;
2. les **jointures** sont propres : objet ↔ relief, objet ↔ objet ;
3. le tout reste **déterministe** par graine et dans le budget (60 draw calls, 100 000 triangles).

## 2. Point de départ mesuré

| Constat (200 graines) | Valeur | Conséquence pour le plan |
|---|---|---|
| Cartes dont les 2 sorties sont atteignables | 81 % | Les sorties sont à garantir **avant** tout habillage (H1) |
| Habillage naïf, 40 obstacles 1×1 : une sortie cassée | 17,5 % des cartes | Il faut une protection explicite des chemins |
| Enceinte naïve avec porte de 2 tuiles : objectif coupé | 63,5 % | Les portes se placent sur les chemins, pas au hasard |
| Squelette réservé, ou pose transactionnelle | 0 % de casse | Les deux parades fonctionnent ; coût 1 à 8 ms par carte |
| Porte de 1 / 2 droite / 2 en coin / 3 en coin : positions passantes | 0 % / 62 % / 0,7 % / 51 % | Portes de 3 tuiles, jamais en coin |
| Props enterrés (mode organique) | 100 %, −0,19 unité en moyenne | Le calage vertical est à refaire (H2) |
| Props flottants / enterrés (mode terrasses) | 28 % / 42 % | Idem |
| Salles acceptant un bâtiment 4×4 : avec props / dégagées | 29 % / 88 % | Dégager compte plus que terrasser |
| Barricades : longueur des segments, passages fermés | 1 tuile, 0 % | Aucune composition aujourd'hui |

## 3. Principes

1. **Les chemins d'abord.** On calcule et on réserve le squelette de navigation, puis on construit autour.
2. **L'architecture suit la topologie.** Les enceintes s'appuient sur la couronne déjà infranchissable des salles ; les portes sont les embouchures des couloirs.
3. **Du grossier au fin.** Gabarit de site par type de salle → variantes → nature → ambiance → peinture du sol.
4. **Toute pose est une transaction.** Poser, terrasser, revalider, puis valider ou annuler.
5. **La garde de creusement ne perce plus rien.** Elle répare le relief brut, puis devient une assertion.
6. **Une seule altitude.** `surfaceY` vit dans le cœur ; terrain, props, bâtiments et héros passent par elle.
7. **Chaque pièce apporte ses métadonnées** : empreinte, masque de pathing, hauteur, sockets, triangles. Le cœur ne lit que le manifeste.
8. **Rien de haut devant du sol jouable.** La caméra est basse : une pièce de hauteur *h* masque 1,5 × *h* tuiles.

## 4. Architecture cible

### 4.1 Passes de génération

```mermaid
flowchart TD
  A[Topologie exportée<br/>salles, couloirs, embouchures] --> B[Relief, érosion, fluides, biomes]
  B --> C[Spawn, objectif, sorties réparées<br/>seul endroit où l'on creuse]
  C --> D[Squelette protégé + réservations]
  D --> E[Plan de site par salle<br/>gabarit, sous-graine]
  E --> F[Terrassement des empreintes]
  F --> G{Revalidation<br/>buts, poches, détour}
  G -- échec --> E2[Gabarit réduit, puis salle nue]
  E2 --> F
  G -- ok --> H[Décor bloquant en amas]
  H --> I[Nature, hors réservations]
  I --> J[Ambiance non bloquante]
  J --> K[Peinture du sol<br/>route = squelette, décalques]
  K --> L[Assertion : 0 tuile creusée]
```

Ce que le schéma omet : climat, lithologie et cataclysmes, inchangés. L'ordre actuel pose les props *avant* le spawn et l'objectif (`map-generator.ts:98-224`) ; le nouvel ordre **change la carte produite par chaque graine**.

### 4.2 Modèle de données (cœur pur, en tuiles)

```ts
interface PieceDef {            // une entrée du manifeste du kit
  id: string;                   // "dgn.wall.straight", "gen.palisade.2"
  footprint: { w: number; h: number };  // tuiles, rotation 0
  pathMask: (0 | 1 | 2)[];      // 0 libre, 1 bloqué, 2 passage obligé (porte)
  noBuildHalo: number;          // tuiles non constructibles autour
  height: number;               // unités monde, pour l'occultation
  sockets: { n: string; e: string; s: string; w: string }; // "wall", "open", "end"
  support: ('dry' | 'shore' | 'water' | 'cliffEdge')[];
  maxRelief: number;            // dénivelé toléré sous l'empreinte
  tris: number;
  tags: string[];               // thème, faction, biome
}
interface Placement {
  pieceId: string;
  x: number; y: number;         // coin nord-ouest de l'empreinte
  rot: 0 | 1 | 2 | 3;           // quarts de tour
  variant: number;
  roomId?: number;
}
// GeneratedMap gagne : corridors[], rooms[].cells / rim / mouths,
// reserved[][] (avec la raison), placements[], genVersion
```

### 4.3 Plan de site : exemple « repaire de monstres »

```
Salle elliptique, embouchures de couloir à l'ouest et au sud

      # # # # # # #          #  couronne infranchissable
    # P P P T P P P #        P  palissade haute (bord nord)
  # p . . t t . . . p #      p  palissade basse, hauteur <= 1,2
  G = = = = = = . t . #      G  porte de 3 tuiles (embouchure)
  G = = = F = = . . . #      =  squelette réservé : libre, peint en terre
  G = = = = = = . b b #      T  totem (ancre)   F  feu, non bloquant
  # p . . = = = . b . #      t  tente           b  amas de tonneaux
    # p p G G G p p #
      # # # # # # #
```

L'ancre et ses dépendances occupent le fond de la salle, les pièces hautes le bord nord, et le squelette relie les deux embouchures à l'ancre.

## 5. Invariants vérifiés par les tests

| Id | Invariant | Témoin |
|---|---|---|
| NAV-1 | Spawn → objectif atteignable | existant |
| NAV-2 | Spawn → **chaque** sortie atteignable, une sortie à l'est et une à l'ouest | 200 graines × 4 cataclysmes + réglages extrêmes |
| NAV-3 | Chaque salle requise atteignable | idem |
| NAV-4 | L'habillage ne retire aucun but de l'ensemble atteignable | métamorphique : carte nue contre carte habillée |
| NAV-5 | Zéro tuile creusée après l'habillage | compteur exposé par la garde |
| NAV-6 | Coût A* spawn → objectif et spawn → sorties inchangé | ratio = 1,00 (le squelette contient ces chemins) |
| NAV-7 | Aucune poche : toute ancre atteignable avant le reste, sauf intérieur d'empreinte déclarée | comparaison de composantes |
| NAV-8 | L'objectif et un liseré d'1 tuile restent constructibles | `canBuild` sur l'objectif |
| NAV-9 | Porte : 3 tuiles, pas sur un coin, parvis 2×2 des deux côtés, sur le squelette | par porte |
| NAV-10 | Aucune pièce bloquante dans un couloir de 3 tuiles ni dans les 3 colonnes de bord | par tuile |
| REL-1 | Aucun objet flottant de plus de 0,02 ni enterré au-delà de son ancrage + 0,05 | `surfaceY` aux coins de l'empreinte |
| REL-2 | Support conforme (sec, sans lave, sans falaise) sauf étiquette contraire (quai, pont) | par pièce |
| REL-3 | Dénivelé sous l'empreinte : ≤ 0,15 pose directe, ≤ 0,6 terrassement, ≤ 1,2 socle, au-delà refus | table du chapitre 03 |
| REL-4 | Seuil de porte au même niveau des deux côtés (≤ 0,08) | par porte |
| OBJ-1 | Aucun chevauchement d'empreintes | grille d'occupation |
| OBJ-2 | Chaque socket de mur est apparié ou terminé (poteau, tour, tuile infranchissable) | par socket |
| OBJ-3 | Une enceinte est fermée ou ancrée sur de l'infranchissable | parcours de la chaîne |
| VIS-1 | Hauteur ≤ 1,2 pour toute pièce ayant du sol marchable dans son ombre de caméra | calcul dans le cœur |
| VIS-2 | ≤ 35 types de pièces, ≤ 85 000 triangles de kit par carte | somme sur le manifeste |
| DET-1 | Même graine → mêmes placements ; changer le gabarit d'une salle ne change pas les autres | sous-graine par salle et par passe |
| PERF-1 | Génération complète ≤ 40 ms au p95 sous Node (6 ms aujourd'hui) | mesure dans le test |

Les seuils VIS-1, VIS-2 et PERF-1 sont des propositions à confirmer au jalon H0.

**Tests de mutation**, pour prouver que les témoins mordent : fermer une porte doit faire échouer NAV-2 ; relever une pièce de 0,1 doit faire échouer REL-1 ; retirer un poteau d'angle doit faire échouer OBJ-2.

| Où tourne le test | Ce qu'il couvre |
|---|---|
| Cœur pur (vitest, Node) | NAV, REL, OBJ, VIS-1, VIS-2, DET, PERF — soit l'essentiel |
| `NullEngine` de Babylon | une source par type de pièce, boîtes englobantes, lancer de rayon contre le terrain |
| Capture d'écran (Playwright) | draw calls réels, coutures d'atlas, z-fighting, 12 graines de référence |

## 6. Jalons

```
H0 essais ──┬── H1 navigation ──┐
            ├── H2 altitude ────┼── H3 moteur de pose ── H5 architecture v1 ── H6 relief ── H7 finition
            └── H4 kit ─────────┘
```

| Jalon | Contenu | Fini quand |
|---|---|---|
| **H0 — Essais de dérisquage** | Mesurer l'ouverture de `wall_doorway` et la taille des personnages ; charger un GLB en thin instances avec atlas fusionné ; captures comparant kit ×0,5 / ×1 et murs de 1,2 / 2 ; borner la caméra | Les décisions D1 et D2 sont prises sur captures ; rapport de mesure dans `tools/probes/reports/` |
| **H1 — Socle de navigation** | Exporter couloirs (cellules, largeur, embouchures) et couronne des salles ; choisir les sorties parmi les ancres atteignables, sinon creuser ; `NavSkeleton` et masque `reserved` | `npm test` vert avec NAV-1 à NAV-3 ; la sonde P1 affiche 100 % |
| **H2 — Altitude unique** | `surfaceY` dans le cœur ; mode terrasses en dalles plates et faces verticales ; objets posés par leur base ; échelle unique | REL-1 vert ; la sonde R1 affiche 0 % de flottants et d'enterrés dans les deux modes |
| **H3 — Moteur de pose** | `PieceDef`, `Placement`, couches d'occupation, transaction avec annulation, critères de poches et de détour ; `BuildingSystem` branché dessus ; garde en assertion | NAV-4 à NAV-8, OBJ-1, DET-1 et les tests de mutation verts ; coût ≤ 10 ms par carte |
| **H4 — Kit et manifeste** | Script de build (pivots, échelle, fusion d'atlas, fusion par fichier, inversion de l'ordre des indices après cuisson, fusion des sous-maillages des personnages) ; manifeste ; pièces générées en code pour les trous (palissade, tente, quai, pont, colonne) ; rendu en thin instances depuis `placements` ; repli procédural | VIS-2 vert sur le manifeste ; draw calls mesurés ≤ 60 sur une carte de test |
| **H5 — Architecture v1** | En mode terrasses d'abord (dalles plates). Gabarits de site par type de salle, en commençant par le repaire de monstres ; chaîne de repli complet → réduit → salle nue ; portes aux embouchures | NAV-9, NAV-10, OBJ-2, OBJ-3, VIS-1 verts ; segments de palissade ≥ 3 tuiles et enceintes ancrées (contre 1 tuile et 0 % aujourd'hui) |
| **H6 — Relief et ouvrages** | Terrassement et socles ; murs en gradins au pas d'un palier ; ponts et quais pour les couloirs `BRIDGE` et l'objectif pirogue | REL-2 à REL-4 verts, y compris avec rift et volcan |
| **H7 — Remplissage et finition** | Nature par disque de Poisson hors réservations ; ambiance non bloquante ; route peinte sur le squelette, décalques ; WFC locale **seulement si** les gabarits paraissent répétitifs ; histogrammes de variété | 12 captures de référence validées par un humain ; PERF-1 vert |

H1, H2 et H4 n'ont aucun fichier en commun et peuvent avancer en parallèle après H0.

**Mode de travail proposé.** Chaque jalon suit le contrat d'acceptation : les tests témoins sont écrits et relus avant le code. L'implémentation est déléguée à des agents Opus à effort moyen, les tâches mécaniques (manifeste, renommages) à effort faible, et la relecture des contrats reste à Fable.

## 7. Décisions à valider

| # | Décision | Option recommandée | Autre option | Coût de l'autre option |
|---|---|---|---|---|
| D1 | Échelle du kit — **tranchée par l'utilisateur** | **×0,5 en plan pour les pièces linéaires** (un module = 2 tuiles), portes par module absent, **héros affiché à 2,5 de haut** (empreinte de collision 2×2 inchangée), props à ×1. Le mélange murs ×0,5 + props ×1 n'a pas été capturé. | ×1 : mur de 4 tuiles | Ne divise pas les salles de 7 à 11 tuiles ; le héros passe les portes sans aucune marge ; un mur plein le cache entièrement (capture H0) |
| D2 | Occultation — **tranchée par l'utilisateur** | **Murs plafonnés à 1,2** ; la caméra est fixe depuis H2. Captures H0 : à 1,2 le héros est entièrement visible, à 2 il l'est à partir du torse, à 4 il disparaît. | Murs hauts rendus transparents près du héros | Un shader et un draw call de plus, lisibilité moindre sur téléviseur |
| D3 | Compatibilité des graines | **Engagée par H1** : `genVersion` = 2, 68 graines par défaut sur 200 changent déjà | — | — |
| D4 | Budget de triangles | **Rester à 100 000**, dont 85 000 pour le kit, en décimant les pièces de plus de 1 000 triangles | Monter à 120 000 | Risque sur Smart TV, non mesuré |
| D5 | Trous du kit | **Générer en code** palissades, tentes, quais, ponts | Télécharger d'autres packs (Kenney, KayKit Forest Nature) | Demande une autorisation de téléchargement ; un atlas de plus à fusionner |

Sans réponse, le jalon H0 part sur les options recommandées et les confirme ou les infirme par la mesure.

## 8. Risques

| Risque | Signal d'alerte | Parade |
|---|---|---|
| Le kit ×0,5 paraît minuscule ou écrasé | Captures de H0 : effet « maquette » constaté, à juger par un humain | Kit bas généré en code, kit KayKit réservé aux props |
| Les personnages mangent le budget de draw calls | Mesuré en H0 : 10 par personnage, soit 40 pour 4 héros | Fusion des sous-maillages au build (H4) ; contrôle dans VIS-2 |
| Les salles (~41 tuiles) sont trop petites pour un aménagement lisible | Taux de repli « salle nue » > 20 % en H5 | Agrandir les salles dans la topologie, ou gabarits plus sobres |
| L'atlas fusionné montre des coutures | Captures de H4 | Marge de 4 px par case, échantillonnage borné |
| Le budget de triangles saute avec la nature | VIS-2 rouge | Arbres à 38 triangles du pack Hexagon, densité plafonnée |
| Le raccord entre cartes voisines casse l'habillage des bords | Sortie différente de part et d'autre | Bande de 3 colonnes sans architecture (NAV-10) ; le raccord lui-même relève du point P1 de `TODOLIST.md` |

## 9. Hors périmètre

Raccord géologique entre cartes, monstres et vagues, textures de sol détaillées et shader d'eau, contrôleurs mobiles. Le plan n'y touche que par les interfaces citées ci-dessus.
