# HEROCRAFT — Plan d'ambiance : rendre la carte vivante

> Rédigé par IA (Claude Code · Fable 5.2, à partir de travaux délégués à des agents Opus 5.5), le 21/12/2026. Non relu par un humain.
> S'appuie sur [`docs/etat-de-l-art/SYNTHESE-AMBIANCE.md`](docs/etat-de-l-art/SYNTHESE-AMBIANCE.md) (chapitres 07 à 12, arbitrages et errata), sur trois sondes rejouables ([budget de la scène](tools/probes/reports/ambiance/ambiance-scene-budget.md), [composition des cartes](tools/probes/reports/ambiance/ambiance-map-stats.md), [émetteurs](tools/probes/reports/ambiance/ambiance-emitters.md)) et sur [`docs/REX-habillage.md`](docs/REX-habillage.md) pour la méthode.
> Ce plan n'implémente rien. Il prend en charge ce que [`PLAN-HABILLAGE.md`](PLAN-HABILLAGE.md) excluait : textures de sol, eau, ombrage, et la peinture du sol de son jalon H7.

## 1. But

Faire passer le diorama d'un plateau habillé mais figé à une carte vivante : un sol peint, de l'eau qui coule, une lumière qui a une heure, des traces de passage, une météo, un son d'ambiance localisé. Avec quatre garanties :

1. **la lisibilité de jeu** n'est jamais sacrifiée : chemins, héros, objectif et portes restent lisibles à trois mètres d'un téléviseur ;
2. **le budget** tient sur le matériel cible (60 draw calls, 100 000 triangles) ;
3. **le déterminisme** du cœur est intact : l'ambiance ne change ni la navigation ni la génération ;
4. **ce qui n'est pas mesurable ici est dit**, et renvoyé à un essai sur appareil ou à un jugement humain.

## 2. Point de départ mesuré

| Constat | Valeur | Conséquence pour le plan |
|---|---|---|
| Draw calls de la scène, vue du jeu, 6 graines | 25 à 34 ; marge au pire de 26 | La contrainte est le nombre de draw calls |
| Triangles actifs | 24 500 à 35 900 ; marge au pire de 64 000 | Les triangles ne sont pas la contrainte |
| Mémoire de textures, non compressée | 27 Mio, dont 21 pour l'atlas du kit | Le terrain n'a aucune texture : le texturer est un ajout net |
| Résolution d'une application web sur téléviseur UHD | 1920×1080, soit ~35 px par tuile | La spec suppose la 4K : à amender (D1) |
| Eau, sur 200 graines | 2,3 % de la carte, entièrement en rivière peu profonde ; **aucun lac, aucune eau profonde** | Un rendu d'eau n'a presque rien à afficher tant que l'hydrologie est débranchée (D2) |
| Lave | Sur une carte sur deux ; 1,9 % au plus | Effet local, jamais dominant |
| Sols sous les chemins | Terre 32 %, roche 28 %, herbe 20 % | Trois banques de sons de pas couvrent 80 % |
| Sources sonores par carte, après regroupement | 35 en moyenne, 60 au plus | Avec 16 voix, une sur deux est coupée : il faut une politique de priorité |
| Sources de lumière par carte | 6 en moyenne, 11 au plus | Une carte de lumière en basse résolution suffit |
| Tuiles exposées au vent | 33 % | Le vent est un fond global, pas des sources |
| Génération d'une carte | 36 ms | Les nouvelles données du cœur ajouteraient 15 à 20 ms (estimé, non mesuré) |

Ce qui n'a jamais été mesuré : tout ce qui se passe sur un vrai téléviseur. Les chiffres ci-dessus viennent de Chromium headless à rendu logiciel.

## 3. Principes

1. **Le cœur calcule, le rendu affiche.** Occlusion, ombres, distance au rivage, sens du courant, émetteurs sonores : tout est déduit de la carte par le cœur pur, donc testable sous Node.
2. **Un seul socle de données.** Quatre cartes de plateau au contrat gelé servent au sol, à l'eau, aux ombres, aux traces et à la lumière.
3. **Zéro draw call quand c'est possible.** Tout ce qui peut passer par le shader du terrain ou du kit y passe ; les draw calls sont réservés à ce qui bouge.
4. **Ce qui est cuit reste valable.** Soleil fixe ; l'heure change au passage de carte, par la couleur.
5. **L'ambiance ne touche pas aux règles.** Tant qu'un effet ne change ni un coût de déplacement, ni une ligne de vue, ni une information utile aux joueurs, il est local au téléviseur et peut être perdu sans dommage.
6. **La lisibilité a un budget chiffré**, vérifié par des tests et sur captures.
7. **Maquette, capture, décision, puis généralisation.** La qualité perçue ne se teste pas : chaque jalon visuel passe par une maquette validée par un humain ; chaque jalon sonore par une écoute.
8. **Image et son racontent la même carte** : un même émetteur, un même vent, un même état d'atmosphère.

## 4. Architecture cible

### 4.1 Qui produit quoi

```mermaid
flowchart LR
  G[Générateur<br/>relief, fluides, habillage] --> B[Module plateau du cœur]
  B --> S[surface<br/>couches de sol]
  B --> O[overlay<br/>occlusion, ombre, rivage, chemin]
  G --> E[Émetteurs<br/>son, lumière, particules]
  A[État d'atmosphère<br/>12 octets] --> W[Vent, heure, météo]
  J[État vivant<br/>traces, humidité] --> GS[groundState]
  E --> L[boardLight]
  S --> T[Shader du terrain]
  O --> T
  GS --> T
  L --> T
  O --> K[Shader du kit]
  L --> K
  O --> EAU[Shader de l'eau]
  W --> T
  W --> K
  E --> AU[Moteur audio]
  W --> AU
```

Ce que le schéma omet : le héros et les futurs monstres, qui lisent seulement la carte de lumière. Le contrat exact des quatre cartes est au § 5 de la synthèse.

### 4.2 Les quatre couches d'état

```
L0  génération      graine + version      recalculée partout, ne circule jamais
L1  état de règle   1 octet par tuile     serveur autoritaire, pas fixe, entiers
L2  atmosphère      12 octets             partagée, transmise au passage de carte
L3  présentation    traces, particules    locale au téléviseur, non déterministe
```

Dans ce plan, **L1 reste vide** : aucune trace n'a d'effet de jeu (D6). La couche est prévue pour que le futur serveur n'ait rien à défaire. Deux flux aléatoires distincts, l'un pour la simulation, l'autre pour l'ambiance, garantissent que le cœur ne consomme jamais l'aléa de l'ambiance.

### 4.3 Voie de shader

Un greffon par famille (terrain, kit, eau) sur les matériaux existants, les trois partageant une même bibliothèque GLSL : toon à 3 bandes, carte de lumière, brume de hauteur, ombres de nuages, masque de lisibilité. Un essai de dérisquage ouvre le premier jalon : si le point d'accroche de l'éclairage ne permet pas un toon correct, les trois familles basculent **ensemble** sur un shader écrit à la main.

## 5. Budgets

### 5.1 Draw calls (plafond de la spec : 60)

```
terrain            █                                    1
eau et lave        █                                    1
kit et semis       ███████████████████████████████████  35 au plus (mesuré : 23 à 32)
héros              ████                                  4
monstres, réserve  ████████                              8
ambiance           ██████████                           10 au plus
interface          (HTML par-dessus le canvas)           0
                                              total     59
```

Les 10 draw calls d'ambiance : ombres rondes sous les unités 1, poussière et étincelles 2, précipitations 1, halos de lumière 1, fumée et braises 2, débris 1, nappe de brume 1, marge 1.

### 5.2 Autres budgets

| Ressource | Plafond | Répartition | Niveau de preuve |
|---|---|---|---|
| Triangles | 100 000 | terrain 10 000, eau 1 500, kit et semis **45 000**, héros 21 000, monstres 12 000, ambiance 8 000 | kit et héros mesurés ; le reste supposé |
| Textures | 48 Mio | atlas du kit 21, héros 5, couches de sol 1, cartes de plateau 0,6 (mesuré 0,57 sur 72×40), particules 0,5, réserve monstres 20 | atlas et héros mesurés ; plafond proposé, sous les 380 Mo documentés par Samsung |
| Cibles de rendu | 0 | — | choix de conception |
| Post-traitements | 0 | teinte et vignette dans le matériau | choix de conception |
| Voix audio | 16 sur téléviseur, 32 sur ordinateur | ambiance 8, pas 2, jeu 6 | supposé, non mesuré sur appareil |
| Sons | 1,2 Mo à télécharger, 20 Mo décodés | ~60 sons | estimé |
| Génération | 60 ms en moyenne | 36 aujourd'hui | à mesurer |

Le plafond de triangles du kit passe de 85 000 à 45 000 (D4) : le maximum mesuré est de 32 000, et les 40 000 libérés financent héros, monstres et ambiance.

## 6. Invariants vérifiés par les tests

| Id | Invariant | Témoin |
|---|---|---|
| DET-1 | Les cartes de plateau sont déterministes : même graine, mêmes octets | cœur pur, 200 graines |
| DET-2 | Le cœur ne consomme jamais l'aléa de l'ambiance | somme de contrôle de l'état identique avec et sans ambiance |
| NAV-1 | Aucun jalon d'ambiance ne change `walkable`, `clearance` ni les poses | empreinte des tuiles avant / après |
| WAT-1 | Chaque tuile de rivière a un sens d'écoulement, et l'aval ne remonte jamais vers l'amont | parcours de l'ordre du tracé |
| WAT-2 | La distance au rivage est exacte à une sous-tuile près | comparaison à un calcul naïf sur 20 graines |
| WAT-3 | Des étendues d'eau calme existent (seuil à fixer au jalon A1) | sonde de composition |
| SOL-1 | Les poids des couches de sol somment à 1 ; chaque tuile du squelette porte le masque de chemin | cœur pur |
| OMB-1 | Occlusion et ombres se recalculent par rectangle après une construction ou une destruction, avec le même résultat qu'un calcul complet | mutation d'une pose |
| COL-1 | Aucune couleur de sol sec, éclairée par la carte de lumière, ne tombe dans la gamme de l'eau | test de teintes existant, étendu |
| LIS-1 | Opacité cumulée de la brume, des nuages et des précipitations au-dessus du squelette ≤ 0,25 | calcul dans le cœur |
| LIS-2 | Au-dessus d'un héros, de l'objectif, d'une porte, d'une sortie ≤ 0,10 | calcul dans le cœur |
| LIS-3 | Contraste de luminance entre sol marchable et infranchissable voisin ≥ 1,5 | captures : 6 graines × 4 états (midi, pluie, brume, nuit) |
| LIS-4 | LIS-3 tient encore après simulation de deux daltonismes | mêmes captures |
| BUD-1 | Draw calls ≤ 60, dont ambiance ≤ 10 | sonde de budget, 6 graines |
| BUD-2 | Triangles et mémoire de textures sous les plafonds du § 5 | sonde de budget |
| SND-1 | La liste d'émetteurs est déterministe ; chaque émetteur renvoie à une tuile ou une pose existante | cœur pur |
| SND-2 | Jamais plus de voix que le plafond ; une source prioritaire n'est jamais coupée par une moins prioritaire | simulation pure de la politique de voix |
| SND-3 | Rendu hors ligne sans écrêtage ; ambiance sous le niveau des bruitages de jeu | `OfflineAudioContext` |
| SND-4 | Chaque fichier son a une entrée de provenance à licence admise | test du registre |
| ETA-1 | L'état de règle (L1) évolue à pas fixe, en entiers ; un instantané suivi de ses deltas redonne l'état | cœur pur |
| REG-1 | En mode « temps figé », les captures de référence sont stables | comparaison d'images, 6 graines |
| PERF-1 | Génération complète ≤ 150 ms en moyenne sous Node sur le plateau 72×40 (60 ms valait pour 54×30) | mesure dans le test |

Les seuils de LIS-1 à LIS-4, de BUD-2 et de PERF-1 sont des propositions, à confirmer par l'essai sur téléviseur et par les maquettes.

**Tests de mutation**, pour prouver que les témoins mordent : inverser le sens d'un tronçon de rivière doit faire échouer WAT-1 ; doubler l'opacité de la brume, LIS-1 ; retirer une pose sans recalcul, OMB-1 ; tirer un nombre du flux de simulation dans le code d'ambiance, DET-2.

| Où tourne le test | Ce qu'il couvre |
|---|---|
| Cœur pur (vitest, Node) | DET, NAV, WAT, SOL, OMB, LIS-1, LIS-2, SND-1, SND-2, ETA, PERF |
| `NullEngine` de Babylon | compilation des greffons, nombre de textures par matériau |
| Captures (Chromium headless, temps figé) | COL-1, LIS-3, LIS-4, BUD, REG |
| Rendu audio hors ligne | SND-3 |
| **Humain** | maquettes visuelles, grille d'écoute, essai sur téléviseur |

## 7. Jalons

```
A0 essai sur téléviseur ────────────────────────────── (en parallèle de tout, exécuté par un humain)
A1 socle ──┬── A2 sol ───────────────┐
           ├── A3 eau et lave ───────┼── A5 tapissage vivant et météo
           ├── A4 atmosphère ────────┘
           └── A6 son (émetteurs dès A1, client audio après A2 et A4)
```

| Jalon | Contenu | Fini quand |
|---|---|---|
| **A0 — Essai sur téléviseur** | Page d'essai à paliers de charge croissante (terrain, kit, eau, particules à 100 / 500 / 2 000, post-traitement, audio à 8 / 16 / 32 voix), avec affichage des images par seconde, du contexte WebGL et de la mémoire ; grille de relevé ; chronométrage de la génération sur l'appareil | La grille est remplie sur au moins un Samsung et un LG ; les budgets du § 5 sont confirmés ou révisés |
| **A1 — Socle** | Hydrologie rebranchée : lacs, profondeur variable, ordre du tracé des rivières. Module « plateau » du cœur et ses quatre cartes. Greffons de shader et toon à 3 bandes, après essai de dérisquage. Mode « temps figé » et captures de référence. Deux flux aléatoires. | DET-1, DET-2, NAV-1, WAT-1 à WAT-3, SOL-1, OMB-1, PERF-1 verts ; maquette du toon validée par un humain sur captures |
| **A2 — Sol** | Étape 1, sans texture : occlusion cuite, bords de dalles biseautés, chemins peints sur le squelette, bruit. Étape 2 : couches peintes de 128², transitions, faces de palier en triplanaire. Chaque étape passe par une maquette. | 0 draw call ajouté ; COL-1 et LIS-3 verts ; captures des deux étapes validées |
| **A3 — Eau et lave** | Un maillage opaque pour l'eau, la lave et les chutes ; écume par distance au rivage ; courant ; lueur de lave | 1 draw call ajouté ; captures validées ; `[SPEC-WAT-003]` amendée |
| **A4 — Atmosphère** | État d'atmosphère et sa transmission d'une carte à la suivante ; carte de lumière et halos ; brume de hauteur ; ombres de nuages ; heure par carte ; masque de lisibilité | LIS-1 à LIS-4 verts sur 6 graines × 4 états ; 1 draw call ajouté au plus |
| **A5 — Tapissage vivant et météo** | Carte d'état du sol : usure, humidité, couverture ; végétation qui ploie sous le vent et les pas ; poussière des pas ; précipitations ; fumées et braises ; débris persistants | BUD-1 vert (ambiance ≤ 10) ; ETA-1 vert ; séquences filmées validées par un humain |
| **A6 — Son** | Dans le cœur : liste d'émetteurs et politique de voix. Dans le client : graphe audio, lits par biome, boucles, événements, pas selon le sol, faune de passage synchronisée à l'image. Page d'écoute et grille d'écoute. Registre de provenance. | SND-1 à SND-4 verts ; grille d'écoute remplie par un humain |

**Ordre retenu, comparé à l'hypothèse de départ.** L'hypothèse plaçait le matériau de surface en premier, puis le relief, le son en parallèle, le tapissage, et l'atmosphère en dernier. Trois corrections :

- **Un jalon zéro sur téléviseur**, parce que tous les budgets sont des suppositions.
- **Le socle est plus large qu'un matériau de surface** : il inclut l'hydrologie (sans elle, pas d'eau à rendre), les quatre cartes et la voie de shader.
- **L'atmosphère passe avant le tapissage** : la végétation qui ploie, la poussière et les précipitations dépendent du vent, qui dépend de l'état d'atmosphère.

**Ce qui peut avancer en parallèle**

| Chantier | Fichiers | Compatible avec |
|---|---|---|
| A0 | `tools/tv-bench/` | tout |
| A6, partie cœur | nouveau module d'émetteurs | tout, dès A1 |
| A2, A3, A4 | chacun son bloc dans la bibliothèque GLSL commune, gelée en A1 | entre eux, après A1 |
| H6 de l'habillage (ponts, quais, terrassement) | `src/core/dressing/`, kit | A2, A4, A6 ; **après** l'hydrologie de A1, qui déplace l'eau |
| Boucle de jeu (monstres, vagues) | règles et entités | A2 à A6, à condition de confirmer tôt la réserve de 8 draw calls |

Chaque jalon suit le contrat d'acceptation : témoins écrits et relus avant le code. Trois agents au plus en parallèle.

## 8. Décisions à valider

| # | Décision | Option recommandée | Autre option | Coût de l'autre option |
|---|---|---|---|---|
| D1 | Résolution de référence | **1080p sur téléviseur** ; amender `[SPEC-SYS-001]` ; couches de sol en 128² | Garder la 4K comme cible | Aucun moyen documenté de l'obtenir sur Tizen ni webOS ; textures quatre fois trop lourdes |
| D2 | Hydrologie | **Dans ce plan, au jalon A1** | Un chantier à part, avant ce plan | Retarde tout le plan ; dans les deux cas toutes les cartes changent et l'habillage est à revérifier par ses sondes |
| D3 | Eau | **Maillage opaque**, transparence simulée par la couleur du lit ; amender `[SPEC-WAT-003]` | Plan d'eau semi-transparent | Tri et transparence, 1 à 2 draw calls de plus, coût de remplissage non mesuré sur téléviseur |
| D4 | Répartition des budgets | **Celle du § 5** : ambiance 10 draw calls, réserve monstres 8, kit ramené à 45 000 triangles, pas de contour par coque | Plafonds du chapitre 12 (48 draw calls, 70 000 triangles) | Déjà dépassés par la somme des chapitres ; contraignent l'habillage existant |
| D5 | Heure du jour | **Fixe pendant une carte**, change au passage de carte | Cycle jour / nuit en cours de partie | Recalcul des ombres cuites à chaque changement ; lisibilité de nuit à garantir en continu |
| D6 | Effet de jeu des traces | **Aucun dans ce plan** : tout reste local au téléviseur, la couche de règle est prévue mais vide | Boue qui ralentit, traces qui révèlent un passage | Exige le serveur autoritaire du jalon M5 |
| D7 | Provenance des sons et des textures | **Freesound filtré en CC0 et synthèse** pour les sons, chaque téléchargement soumis à accord ; textures de sol générées par un script | Bibliothèques téléchargées en lot | Sonniss et BBC sont exclus par leur licence ; un lot demande un accord global |
| D8 | Essai sur téléviseur | **Un humain lance la page d'essai** sur un Samsung et un LG d'entrée de gamme | Pas d'essai | Le plan se limite alors à ce qui ne coûte aucun draw call (A1 à A4) ; particules, précipitations et son restent non garantis |
| D9 | Ordre avec le reste | **A0 et A1 d'abord ; H6 après l'hydrologie ; la boucle de jeu en parallèle de A2 à A6** | Finir toute l'ambiance avant la boucle de jeu | Un diorama très vivant où l'on ne joue pas encore ; la réserve pour les monstres resterait une supposition |

**Décisions du propriétaire, le 21/12/2026 : les neuf options recommandées sont validées.** Pour D8, il lancera lui-même la page d'essai, sur une autre machine, une fois le travail commité et poussé ; la page d'essai (jalon A0) est donc construite en premier.

**Décisions du propriétaire, le 22/12/2026, sur les maquettes des jalons A1 à A3.** Le relief du jeu est le relief continu (mode organique), pas les terrasses : ce plan, écrit pour les terrasses, se lit désormais dans ce mode (les « bords de dalles » et « faces de palier » du jalon A2 deviennent des limites de sol nettes et des falaises). Sont validés : le toon à 3 bandes avec ombres et lumière de carte, le sol net à mélanges de biomes avec chemins peints, la surface opaque d'eau et de lave ; l'ensemble devient le rendu par défaut après finitions. Demandes associées : un héros un peu plus petit, un relief un peu plus accentué, et des limites de terrain qui ne soient pas forcément lisses (hachures, enclaves, péninsules, grain). Budgets révisés : cartes de plateau 0,6 Mio, génération 150 ms (PERF-1). Une animation de chargement fera patienter pendant la génération et le calcul des cartes : à ajouter, hors des jalons A0 à A6. Les pièces de mur de deux tuiles sont autorisées sur pente douce. Feu de camp, torche et lanterne deviennent des sources de la carte de lumière.

**Question du plateau et de la caméra, tranchée le 22/12/2026 (A1 n'est plus suspendu).** Après deux explorations mesurées (`tools/probes/reports/explo-plateau/`, `tools/probes/reports/explo-camera/`), le propriétaire retient : grille carrée conservée ; plateau **72×40** par défaut (préréglage `large`, `GEN_VERSION` 5) ; caméra à **angle fixe qui glisse** pour suivre l'action au zoom moyen, avec dézoom sur le barycentre à plusieurs héros et vue entière à la demande. Le plateau hexagonal et la caméra tournante sont écartés : la rotation bascule de 163 à 189° chaque fois que l'action traverse le centre, quelle que soit la taille du plateau. L'angle ne changeant jamais, la règle d'occultation de l'habillage reste valable.

Conséquences pour ce plan, les chiffres du § 2 ayant été mesurés sur 54×30 :

| Donnée | Sur 54×30 | Sur 72×40 | Source |
|---|---|---|---|
| Taille d'une tuile à 1080p | ~35 px (plein écran), 26 px mesurés en vue entière | **46 px** en vue de jeu, 20 px en vue entière | maquette de caméra |
| Cartes `surface`, `overlay`, `groundState` (4×4 par tuile) | 216×120 | **288×160** | calcul |
| Carte `boardLight` (2×2 par tuile) | 108×60 | **144×80** | calcul |
| Draw calls estimés, 30 graines | 25 à 34 | 26 à 35 | `tools/probes/reports/integration-large/` |
| Triangles du terrain | – | 7 558 à 8 210 (budget 10 000) | idem |
| Triangles du kit et du semis | 32 000 au plus | 37 165 au plus (budget 45 000) | idem |
| Génération d'une carte | 36 ms | environ 1,9 fois plus, à charge égale | mesure du 22/12/2026 |

Le masque de lisibilité (A4) et les tests LIS doivent être jugés dans la vue de jeu (46 px par tuile) ET dans la vue entière (20 px). Sources sonores, lumières, part d'eau et sols sous les chemins n'ont pas été remesurés sur 72×40 : à refaire au début de A1.

## 9. Risques

| Risque | Signal d'alerte | Parade |
|---|---|---|
| Le téléviseur ne tient pas le budget supposé | Un palier de la page d'essai sous 60 images par seconde | Ordre de coupe fixé d'avance : post-traitement, particules, détail du sol et de l'eau, voix |
| Le toon par greffon déforme l'éclairage | Essai de dérisquage de A1 | Bascule des trois familles sur un shader écrit à la main |
| L'hydrologie rebranchée casse l'habillage ou la navigation | Sondes de l'habillage et témoins de navigation rouges | Elle passe par la garde existante ; rejet si la couverture de l'habillage recule |
| Les monstres dépassent leur réserve | Plus de 8 draw calls pour une vague | Animation cuite en texture et instances, à décider avec la boucle de jeu |
| L'ambiance masque le jeu | LIS-1 à LIS-4 rouges, ou maquette refusée | Le masque de lisibilité plafonne chaque effet dans le shader |
| Les sons ne passent pas sur téléviseur | Paliers audio de la page d'essai | Ogg Vorbis, déverrouillage par la télécommande à l'accueil, repli sur 8 voix |
| Tout est juste et rien n'est beau | Critères verts, maquette refusée | La maquette validée précède chaque généralisation ; c'est l'erreur n° 2 du retour d'expérience |
| Le coût de génération dérape | PERF-1 rouge, ou génération trop lente sur le téléviseur | Cartes calculées par rectangle et à la demande ; résolution des cartes ramenée à 2×2 par tuile |

## 10. Hors périmètre

Monstres, vagues et règles de combat ; serveur autoritaire et synchronisation ; interface de jeu ; contrôleurs mobiles ; mode de relief organique, que ce plan ne traite qu'en ne le cassant pas ; ponts, quais et terrassement, qui restent au jalon H6 du plan d'habillage ; musique.

## 11. Ce qui n'a pas pu être mesuré ou vu

- **Sur téléviseur** : rien. Ni images par seconde, ni mémoire, ni taille maximale de texture, ni formats compressés, ni Web Audio, ni coût d'un calque HTML par-dessus le canvas.
- **Coût réel des effets** : les draw calls et la mémoire annoncés pour chaque technique sont des estimations tirées des chapitres ; aucune n'a été implémentée.
- **Temps de calcul des nouvelles données du cœur** : estimé à 15 à 20 ms, non mesuré.
- **Qualité perçue** : aucune maquette n'existe encore ; aucun son n'a été écouté.
- **Sources** : une part des références techniques des chapitres est de niveau « extrait » ou « inféré » ; les quatre faits porteurs ont été recoupés (synthèse, § 2).
