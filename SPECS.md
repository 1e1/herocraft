# HEROCRAFT — Software Specifications & Architecture Rules

Document Version: 1.0.0  
Status: ACTIVE / LIVING SPEC  
Formalism: Rule-Based Formal Specifications (`[SPEC-<DOMAIN>-<ID>]`)

---

## 1. System & Display Specifications (`SPEC-SYS`)

### `[SPEC-SYS-001]` Display Target & Aspect Ratio
* **Definition**: Le jeu s'affiche sur un écran 16:9 partagé (*Diorama*), caméra à angle fixe.
* **Reference Resolution**: $3840 \times 2160$ px (Ultra HD 4K).
* **Viewport Constraint**: La vue entière du plateau est disponible à la demande (« vue de repérage », touche V ou bouton du panneau). La vue par défaut (« vue de suivi ») suit l'action à angle fixe, sans rotation.
  * **Angle** : `alpha` $= -\pi/2{,}3$ et `beta` $= \pi/3{,}2$ (`CANONICAL_VIEW`, source unique `CAMERA_ALPHA` / `CAMERA_BETA` de `src/core/dressing/occlusion.ts`) ne changent jamais, hors option de débogage « caméra libre » ; l'ombre de caméra de `[SPEC-DRS-002]` en dépend.
  * **Vue de suivi** (contrôleur pur `src/renderer/camera-follow.ts`) : zoom moyen (rayon 28, ≈ 46 px par tuile en 1920×1080) ; la cible suit les points d'intérêt avec une zone morte (carré de 3 tuiles de demi-côté) et un lissage par amortissement critique (0,6 s) ; elle est bornée pour que le sol vu aux milieux des bords gauche, droit et bas de l'écran, et à mi-hauteur de sa moitié haute, ne dépasse pas le plateau de plus de 2 tuiles, sauf si un point d'intérêt sortait alors du cadre (il prime).
  * **Plusieurs points d'intérêt** : cible au barycentre ; à partir de deux, dézoom automatique jusqu'à cadrer tous les points (pieds et têtes), au plus jusqu'à la vue entière.
  * **Vue de repérage** : cible au centre du plateau, rayon le plus petit qui cadre ses quatre coins.

### `[SPEC-SYS-002]` Graphic Pipeline Standard
* **Engine**: Babylon.js.
* **Target API**: WebGL 2.0 (compatibilité stricte Smart TV Tizen / webOS / Chromium). WebGPU exclu initialement.
* **Performance Budget**:
  * Frame rate cible : 60 FPS constants.
  * Max Draw Calls : $< 60$ par frame via instancing des meshes (arbres, dalles, rochers).
  * Mesh polycount total : $< 100\,000$ triangles pour la scène complète.

### `[SPEC-SYS-003]` Pure Core Decoupling
* **Invariant**: Le package `core` (règles, génération, pathfinding) ne dépend d'aucune bibliothèque DOM, Canvas ou WebGL.
* **Portability**: Exécutable à l'identique dans le navigateur client et dans un runtime Node.js headless autoritaire.

---

## 2. Grid & Topology Specifications (`SPEC-MAP`)

### `[SPEC-MAP-001]` Discrete Tile Grid Dimension
* **Unit Size**: 1 unité de grille = 72 pixels natifs en résolution 4K.
* **Grid Width ($W$)**: **72 colonnes** ($x \in [0, 71]$).
* **Grid Height ($H$)**: **40 lignes** ($y \in [0, 39]$).
* **Total Tile Count**: $72 \times 40 = 2\,880$ tuiles par carte. Le plateau ne tient plus en entier à 72 px par tuile en 4K : la caméra suit l'action (`[SPEC-SYS-001]`).
* **Taille paramétrable** : le plateau par défaut est le préréglage `large` (`DEFAULT_BOARD`, `src/core/generator/board.ts`), dont dérivent `MAP_CONFIG.WIDTH/HEIGHT`. `MapGenOptions.board` (préréglage nommé ou objet `BoardLayout`) et `MapGenOptions.width` / `height` (défaut : celles du préréglage) permettent de générer d'autres plateaux. Le cœur lit `map.width` / `map.height` ou les dimensions de ses grilles ; aucune fonction du cœur n'a de taille par défaut. `GEN_VERSION` 5. Témoins `board-identity.test.ts` : 12 cartes habillées 72×40 aux empreintes figées ; avec `board: 'actuel'`, les 12 cartes 54×30 d'avant restent identiques au bit près (numéro de version excepté).
  * **Préréglages** : `large` (72×40, grille 3×2, salles et couloirs agrandis, couloirs de 5 et 7 tuiles, couloirs de sortie ; **défaut**) ; `actuel` (ancien plateau 54×30, 3×2) ; `actuelOuvert` (54×30, couloirs de 5 et couloirs de sortie) ; `carre` (64×64, 3×3) ; `grandCarre` (80×80, 3×3). Un préréglage fixe la grille de salles, les rayons, la largeur des couloirs, la bande de bord, le rayon des cataclysmes, le nombre de gouttes d'érosion, la place de l'objectif (salle centrale sur les carrés), la règle des sorties (plus haute rangée, ou rangée la plus proche du milieu des bords) et des couloirs de sortie optionnels. Au-delà de 6 salles, les salles en surnombre sont des clairières (`ROOM_AMBUSH_GLADE`).
  * Mesures comparées : `tools/probes/reports/explo-plateau/` (sonde `tools/probes/movement-freedom.ts`) ; mesures du défaut 72×40 : `tools/probes/reports/integration-large/`.

### `[SPEC-MAP-002]` Coordinate System
* **Grid Coordinates**: $(x, y) \in \mathbb{N}^2, 0 \le x < W, 0 \le y < H$ (72 × 40 par défaut). Origine $(0,0)$ au coin supérieur gauche.
* **World Coordinates (Babylon.js)**:
  * Centre de la tuile $(x, y)$ : $X_w = (x - (W-1)/2) \cdot s$, $Z_w = -(y - (H-1)/2) \cdot s$, où $s$ est le pas d'échelle 3D ($s = 1.0$) ; sur 72×40 : $X_w = x - 35{,}5$, $Z_w = -(y - 19{,}5)$.
  * Axe $Y_w$ : Altitude verticale calculée à partir de la heightmap.

### `[SPEC-MAP-003]` Entity Footprints
* **Tile Default**: $1 \times 1$ unité.
* **Héros (`HERO_FOOTPRINT`)**: $2 \times 2$ unités ($W_h = 2, H_h = 2$). Le point d'ancrage logique est le coin supérieur gauche $(x, y)$.
* **Bâtiments / Camps**: Variables ($3 \times 3$, $2 \times 4$, etc.), toujours calés sur la grille discrète.
* **Héros affiché** (`src/renderer/hero-character.ts`) : chevalier KayKit Adventurers fusionné en UN maillage skinné (un matériau, un sous-maillage, un draw call), **$2{,}2$ unités de haut** (`HERO_DISPLAY_HEIGHT`, source unique dans `src/core/movement/gait.ts`, relue par le personnage et le cadrage de la caméra ; $2{,}5$ jusqu'au 22/12/2026, ramené à 2,2 à la demande du propriétaire, captures `tools/probes/reports/rendu-finitions/heros/`), centré sur l'empreinte $2 \times 2$, qui ne change pas. Ombre au sol de rayon $0{,}6 \times 2{,}2 / 2{,}5 = 0{,}53$ tuile. Il porte trois animations, et seulement celles-là (`HERO_ANIMATIONS`, `src/core/movement/gait.ts`) : repos `Idle`, petite course `Running_B`, course `Running_A`. L'asset `public/characters/knight.glb` est produit par `tools/characters/build-knight.mjs`.
  * **Orientation** : le héros regarde dans la direction de son cap `[SPEC-MOV-001]`. À l'arrêt, il garde le dernier cap ; au chargement d'une carte, il fait face à la caméra.
  * **Allure** : une seule allure de déplacement à la fois, choisie sur la vitesse réelle : `Running_B` en dessous de $2{,}2$ t/s, `Running_A` au-dessus (fondu dans $\pm 5\,\%$ autour de $2{,}2$). Le repos se fond dans la première allure entre $0{,}05$ et $0{,}6$ t/s. Les poids rejoignent leur cible avec une constante de temps de $0{,}1$ s, si bien que l'arrivée est un fondu d'environ $0{,}3$ s vers le repos.
  * **Cadence** : la phase de chaque cycle est la distance parcourue divisée par sa foulée, soit vitesse naturelle × cycle. Vitesses naturelles mesurées sur un héros de $2{,}5$ (`Running_B` : $2{,}39$ t/s × $1{,}067$ s ; `Running_A` : $4{,}59$ t/s × $0{,}8$ s), mises à l'échelle de la taille affichée (`gaitsForHeight` : × $2{,}2/2{,}5$, soit $2{,}10$ et $4{,}04$ t/s ; cycles et seuils d'allure inchangés). Le pied d'appui suit donc le sol quelle que soit la vitesse et la taille.
  * **Pilotage moteur** : tous les groupes d'animation sont mis en pause. Chaque image impose leur poids et leur image par `goToFrame(image, true)`, et seulement aux groupes de poids non nul. Les mettre à l'arrêt par `speedRatio = 0` mélangerait l'image demandée à l'image de départ ; un `goToFrame` à poids nul produit des os en NaN.

---

## 3. Determinism & Geological Pipeline (`SPEC-GEO`)

### `[SPEC-GEO-001]` Deterministic PRNG
* **Algorithm**: Mulberry32 32-bit PRNG.
* **Reproducibility Invariant**: À partir d'un entier `seed` $\in [0, 2^{32}-1]$, la séquence de nombres pseudo-aléatoires générée sur un runtime Node.js et sur un navigateur Web doit être bit-exacte.
* **Seed Hashing**: Tout chaîne de caractères est préalablement hachée via MurmurHash3 / FNV-1a pour produire un entier 32 bits non signé.

### `[SPEC-GEO-002]` Multi-Stage Pipeline Sequence
La génération d'une carte s'exécute strictement selon l'ordre séquentiel suivant :
1. `PRNG Init`
2. `Functional Layout Partitioning` (`[SPEC-TOP-001]` : Salles & Couloirs HeroQuest)
3. `Lithology Matrix Assignment` (`[SPEC-GEO-005]` : Dureté des roches & matériaux)
4. `Cataclysmic Event Injection` (`[SPEC-GEO-006]` : Cratère, Volcan ou Faille de Rift)
5. `Tectonic Faults & Base Topography` (Voronoi & Crêtes)
6. `Differential Thermal & Hydraulic Erosion` (Résistance selon lithologie)
7. `Hydrology & Water Filling` (Lacs, dépressions, cours d'eau)
8. `Climate Classification` (Moisture / Temperature)
9. `Biome Assignment & Weight Blending` (1 à 4 biomes)
10. `Props & Vegetation Scattering` (Poisson-disc sampling)
11. `NavGrid & Clearance Matrix Computation`

### `[SPEC-GEO-003]` Tectonic Voronoi Cells
* **Plate Count**: $P \in [4, 8]$ plaques tectoniques générées par dispersion de germes avec jitter déterministe.
* **Plate Elevation**: Chaque plaque possède une hauteur de base $h_{base} \in [0.1, 0.9]$.
* **Fault Lines**: Les bordures entre deux cellules Voronoi génèrent des zones de surrection (crêtes de collision) ou de subduction (failles/faiblesses fluviales).

### `[SPEC-GEO-004]` Height Quantization
* L'altitude continue $h_{raw} \in [0.0, 1.0]$ peut être discrétisée en **8 paliers topographiques** ($L \in [0, 7]$) pour créer le style de terrasses et dioramas façon Warcraft III / HeroQuest.
* $L = \lfloor h_{raw} \times 8 \rfloor$.
* **Amplitude** (`src/core/terrain/surface.ts`) : en relief organique (défaut), $Y = h \cdot$ `HEIGHT_SCALE`, **4,75 unités monde** depuis `GEN_VERSION` 9 (3,8 × 1,25, demande du propriétaire : « relief un peu plus accentué ») ; réglable par carte (`MapGenOptions.heightScale`) et par vue (`SurfaceOptions.heightScale`), la carte en dépend (refus `relief` de l'habillage). En terrasses, amplitude fixe `TERRACE_HEIGHT_SCALE` = 3,8 (palier 3,8 / 8 = 0,475, hauteur des marches et socles du kit). Les trois amplitudes comparées (`HEIGHT_SCALE_CHOICES` : 3,8 ; 4,75 ; 5,7) restent rejouables : `npx vite-node tools/probes/coeur-amplitude.ts` et `tools/probes/reprise-architecture-72x40.ts mesure … --hauteur <valeur>` (rapport `tools/probes/reports/coeur-murs-relief-lumieres/`). Mesuré à 4,75 contre 3,8 (s0…s99) : refus `relief` +41 %, enfoncement des pièces côté amont 0,31 au 90ᵉ centile (0,25), pente p99 entre tuiles voisines 0,59 (0,47), trajet salle → salle voisine médian +0,6 %, temps perdu en pente 4,0 % (3,2 %) ; ombres de relief inchangées (le terrain ne porte pas d'ombre à ces pentes).

### `[SPEC-GEO-005]` Lithology & Rock Hardness Strata
* Chaque zone de la carte se voit attribuer un type de roche géologique avec un coefficient d'érosion et de dureté :
  1. `LITHO_GRANITE` (Dureté $1.0$) : Crêtes acérées, falaises verticales infranchissables, résiste à l'érosion.
  2. `LITHO_SANDSTONE` (Dureté $0.6$) : Plateaux étagés, strates horizontales (canyons et mesas).
  3. `LITHO_ALLUVIUM` (Dureté $0.2$) : Terres meubles, vallées planes, sédiments fluviaux propices aux campements.
  4. `LITHO_VOLCANIC` (Dureté $0.85$) : Basalte sombre, caldeira, lave séchée et scories.
  5. `LITHO_METEORIC` (Dureté $0.95$) : Verre d'impact (impactite), suévite, brèches météoritiques.

### `[SPEC-GEO-006]` Cataclysmic Events (Rare Geological Wonders)
Chaque secteur a une probabilité d'accueillir un cataclysme géologique remarquable :
1. `CATACLYSM_CRATER` : Cratère d'impact d'astéroïde circulaire avec bourrelet d'éjectas surélevé ($+0.25$), cuvette centrale excavée ($-0.35$) pouvant former un lac d'impact, et cœur de minerai stellaire.
2. `CATACLYSM_VOLCANO` : Cône volcanique surélevé ($+0.40$) avec cratère sommital effondré et coulées de lave/basalte rayonnantes.
3. `CATACLYSM_RIFT` : Faille tectonique béante fendant la carte en deux le long d'un axe diagonal, formant un canyon abrupt franchissable uniquement par 1 ou 2 ponts rocheux naturels.
4. `CATACLYSM_NONE` : Relief tectonique standard avec strates et vallées équilibrées.

---

## 3b. Functional Tabletop Topology (`SPEC-TOP`)

### `[SPEC-TOP-001]` HeroQuest Functional Layout (Rooms, Corridors & Choke Points)
* **Design Principle**: La carte ne doit pas être une étendue continue uniforme mais un **donjon de plein air** structuré en pièces tactiques et voies d'accès.
* **Structure Requirements**:
  * **6 à 9 Salles Naturelles (Rooms / Glades)** : Zones dégagées plates ($5 \times 5$ à $9 \times 9$ cases) adaptées à l'exploration, l'installation de campements, les nids de monstres ou les gisements.
  * **Murs Naturels (Natural Walls)** : Crêtes montagneuses impénétrables, falaises abruptes ou dépressions aquatiques séparant les salles.
  * **Couloirs & Goulots d'Étranglement (Choke Points)** : Passages étroits de largeur $2$ à $3$ tuiles (défilés de canyon, cols de montagne, gués fluviaux) que les héros $2 \times 2$ peuvent verrouiller tactiquement.

### `[SPEC-TOP-002]` Room Typologies & Points of Interest (POIs)
Chaque salle naturelle possède un rôle et une identité de jeu spécifiques :
1. `ROOM_SPAWN` : Vallon d'entrée protégé où apparaissent les héros.
2. `ROOM_TREASURE_VAULT` : Ruines antiques renfermant des coffres au trésor, des urnes et des obélisques runiques.
3. `ROOM_MONSTER_LAIR` : Campement hostile fortifié (tentes primitives, piques, tonneaux d'armes, nids de gobelins/orcs).
4. `ROOM_ANCIENT_SANCTUARY` : Cercle de monolithes ou autel de pierre sacré octroyant des bénédictions magiques.
5. `ROOM_WORKSHOP_CAMP` : Plateau stratégique optimal pour bâtir le campement ou le véhicule d'évacuation.
6. `ROOM_CATACLYSM_EPICENTER` : Zone sinistrée abritant le cataclysme géologique (cratère de météorite, caldeira ou rift).
7. `ROOM_AMBUSH_GLADE` : Clairière dense propice aux embuscades de monstres et aux trésors cachés.

Attribution (`GEN_VERSION` 3) : les six types 1 à 6 sont répartis sur les six salles par un mélange de Fisher-Yates tiré du PRNG de la carte, juste après la géométrie des salles et avant les couloirs ; un même type change de position d'une graine à l'autre (chaque type occupe chaque position dans 11 à 22,5 % des cartes sur s0…s199).

### `[SPEC-TOP-003]` Dynamic Corridor Typologies
Les salles ne sont plus reliées par de simples lignes droites mais par des liaisons aux topologies variées :
1. `CORRIDOR_WINDING` : Boyau sinueux et tordu en méandres (largeur variable $2$ à $4$ tuiles) serpentant entre les parois rocheuses.
2. `CORRIDOR_PLAIN` : Vaste plaine ouverte ou plateau de liaison permettant des manœuvres larges.
3. `CORRIDOR_GORGE` : Défilé de canyon étroit et encaissé flanqué de falaises verticales.
4. `CORRIDOR_BRIDGE` : Pont rocheux naturel ou gué pavé de pierres permettant de franchir une faille ou une rivière.

### `[SPEC-TOP-004]` Exported Topology (Rooms, Corridors, Mouths, Rims)
* `GeneratedMap.corridors: Corridor[]` : `{ id, type, fromRoomId, toRoomId, width, cells, mouths }`. `width` = largeur nominale du tracé (3, ou 5 pour `CORRIDOR_PLAIN`). `cells` = tuiles gravées pour ce couloir hors tuiles de salle (deux couloirs peuvent partager des cellules). `mouths` = une embouchure par salle reliée (`[from, to]`), formée des cellules du couloir 4-voisines d'une tuile de cette salle.
* `FunctionalRoom.cells` = tuiles portant ce `roomId` ; `FunctionalRoom.rim` = couronne, tuiles hors salle et hors couloir 8-voisines d'une tuile de la salle.
* **Séparation des salles** : deux salles ne se recouvrent ni ne se touchent (4-voisinage). Après tirage, par id croissant, la salle en contact avec une salle antérieure rétrécit sur l'axe qui sépare les centres (rayon minimal 3), puis s'en éloigne d'une tuile, sans tirage PRNG. Conséquence : tout couloir a au moins une cellule et deux embouchures non vides.


---

## 3c. Props, Destructibles & Multi-Fluids (`SPEC-PRP` & `SPEC-FLU`)

### `[SPEC-PRP-001]` Destructible & Interactive Props Taxonomy
Les props du plateau sont divisés en éléments passifs, destructibles et interactifs :
1. **Destructibles Légers** : Tonneaux (`BARREL`) et Caisses en bois (`CRATE`) contenant du butin (or, potions).
2. **Ressources Récoltables** : Arbres abattables (`TREE_CHOPPABLE`) fournissant du bois, Filons de minerai friables (`ORE_VEIN_IRON`, `ORE_VEIN_GOLD`, `CRYSTAL_SPARK`) fournissant des minéraux.
3. **Interactifs & Trésors** : Coffres au trésor (`TREASURE_CHEST`), Autels runiques sacrés (`RUNIC_ALTAR`).
4. **Obstacles Hostiles** : Barricades de pieux (`MONSTER_BARRICADE`), Totems de camp (`MONSTER_TOTEM`).

### `[SPEC-FLU-001]` Multi-Fluid Flow Simulation (Water & Magmatic Lava)
* Le système simule l'écoulement de deux fluides distincts par gradients de pente :
  1. **Eau de source** : Fluide rapide, transparent, créant des cascades, gués peu profonds et lacs.
  2. **Lave magmatique** : Fluide visqueux, incandescent (rouge/orangé), émis par les caldeiras ou failles volcaniques, mortel au contact sans protection thermique.
* **Règle de Réaction Fluide** : Le contact d'un écoulement de lave avec un volume d'eau provoque une réaction de trempe instantanée créant une croûte de basalte/obsidienne franchissable (`LITHO_VOLCANIC`). Depuis le jalon A1, la coulée s'arrête au contact et la tuile d'eau touchée garde son eau, avec un lit de basalte en gué (profondeur ramenée à 0,05) : lacs et rivières gardent leur tracé. L'eau vient de `[SPEC-WAT-001]` ; `FluidSimulator` n'y ajoute que la lave.

---

## 4. Erosion Physical Simulation (`SPEC-ERO`)

### `[SPEC-ERO-001]` Thermal Erosion (Talus Angle)
* **Angle of Repose Threshold ($\theta_{max}$)** : $\Delta h_{max} = 0.20$ (entre cases adjacentes orthogonales).
* **Rule**: Si pour une case $C(x, y)$ et un voisin $V$, $\Delta h = h(C) - h(V) > \Delta h_{max}$, une fraction $k_t = 0.5$ de l'excès $(\Delta h - \Delta h_{max})$ est transférée de $C$ vers $V$.
* **Iterations**: $N_{thermal} \in [5, 15]$ passes synchrones.

### `[SPEC-ERO-002]` Hydraulic Erosion (Droplet Simulation)
* **Droplet Count**: $N_{drops} = 2\,000$ à $5\,000$ particules lâchées selon la seed.
* **Droplet State**: Position $(x_f, y_f)$, Vélocité $\vec{v}$, Eau $w$, Sédiment $s$.
* **Physics Rules**:
  * La goutte accélère selon le gradient de pente normalisé $-\nabla h$.
  * Capacité de transport : $c = \max(|\vec{v}| \cdot w \cdot k_c, s_{min})$.
  * Si $s < c$ : Érosion du sol $\Delta s = (c - s) \cdot k_{erode}$, creusant le lit.
  * Si $s > c$ : Dépôt sédimentaire $\Delta s = (s - c) \cdot k_{deposit}$.
  * Évaporation : $w \leftarrow w \cdot (1 - k_{evap})$.

---

## 5. Biomes & Blending (`SPEC-BIO`)

### `[SPEC-BIO-001]` Supported Biomes
Le système supporte 4 biomes fondamentaux configurables :
1. `BIOME_PLAINS` (Plaines verdoyantes type Zelda BotW, herbe lumineuse, fleurs, arbres feuillus).
2. `BIOME_FOREST` (Forêt d'automne tempérée, sous-bois denses, mousses, feuillages rougeoyants/ocres).
3. `BIOME_HIGHLANDS` (Plateaux rocheux & montagnes arides, dalles calcaires/ardoises, buissons secs).
4. `BIOME_SWAMP` (Marécage brumeux, eaux sombres, joncs, saules et racines apparentes).

### `[SPEC-BIO-002]` Biome Partitioning & Active Count
* L'utilisateur ou le scénario choisit $N_{bio} \in [1, 4]$ biomes actifs sur la carte.
* Si $N_{bio} = 1$ : Le biome sélectionné s'applique à toute la carte avec variations de sous-types.
* Si $N_{bio} \in [2, 4]$ : Répartition selon le diagramme (Température $T$, Humidité $M$, Altitude $H$).
* **Natural Transition**: Le poids de chaque biome $w_b(x, y)$ est calculé par interpolation gaussienne / smoothstep. La somme des poids vérifie $\sum_{b} w_b(x, y) = 1.0$.

---

## 6. Hydrology & Water Bodies (`SPEC-WAT`)

### `[SPEC-WAT-001]` Sea & Basin Levels
* **Module** : `src/core/generator/water.ts` (`HydrologyGenerator`, pur), étape 4b de `MapGenerator.generate` : après l'érosion hydraulique (qui comble les cuvettes, d'où l'absence d'eau avant le jalon A1), avant les biomes, les props et la lave. PRNG dédié, sous-graine `"<graine>:<chunkX>,<chunkY>:hydro"` ; le tirage de l'ancienne rivière dans le flux principal est conservé (une valeur), si bien que la carte ne change que par l'eau. Source de vérité de l'eau : `FluidSimulator` (`[SPEC-FLU-001]`) n'y ajoute que la lave.
* **Surface propre à chaque étendue** : chaque tuile d'eau porte la cote de sa surface (`TileData.waterSurface`) ; `elevation` est la cote du lit ; `fluidDepth` = surface − lit. Étendues listées dans `GeneratedMap.hydrology.bodies` (`id`, `kind` : `nappe` | `lake` | `river`, `surface`, `tiles`) ; `TileData.waterBodyId` (-1 hors de l'eau).
* **Water Classification** (`MAP_CONFIG.SHALLOW_WATER_MAX_DEPTH` = 0,05) :
  * profondeur $\le 0{,}05$ : `SHALLOW_WATER` (gué praticable, vitesse réduite `[SPEC-MOV-001]`) ;
  * profondeur $> 0{,}05$ : `DEEP_WATER` (infranchissable à pied, `[SPEC-NAV-001]`).
* **Nappe** : toute tuile avec $h \le h_{water}$ ($h_{water}$ = `waterLevel`, défaut 0,22) est immergée, surface $h_{water}$ (une étendue `nappe` par composante 4-connexe). Au réglage par défaut, aucune tuile ne l'atteint (cote la plus basse d'une carte après érosion : 0,38 en médiane, 0,33 au 5e centile, sur 200 graines) ; elle ne sert qu'aux réglages extrêmes.
* **Lacs** (étendues d'eau calme ; `GEN_VERSION` 8, formes naturelles) : $\lceil n/2 \rceil$ à $n$ lacs tirés, $n = \max(1, \mathrm{round}(W H / 1100))$ (3 sur 72×40, 1 sur 54×30). **Forme** tirée par lac : rayon de base (le premier lac, « grand », 4,5 à 7 tuiles, et 5 formes essayées ; les autres 2,6 à 4,2), étirement 1 à 1,7 et orientation quelconque, contour $\rho(\varphi) < R\,(1 + \sum_k a_k \cos(k\varphi + p_k))$ avec trois harmoniques d'ordres 2, 3 et 5 (amplitudes jusqu'à 0,16, 0,12 et 0,07) ; composante 4-connexe du centre, trous bouchés. Une forme trop proche d'un rectangle (boîte englobante remplie à 85 % ou plus et 45 % ou plus de rive en segments droits de 4 arêtes, `lake-shape.ts`) est écartée. Le lac ne se pose que là où sa forme tient **entière** dans la zone permise (aucune rive coupée droit par une marge) ; sinon son rayon baisse par pas de 0,5 jusqu'à 2,5. Centre tiré parmi les 6 sites où elle tient les plus bas en moyenne. Surface $S$ = cote la plus basse de la rive (4-voisins) − 0,01 ; **profondeur selon la distance euclidienne $d$ au centre de la plus proche tuile de terre** : $0{,}03 + 0{,}045\,(d - 1)$, 0,16 au plus. Le bord ($d \le \sqrt 2$) est un gué, le cœur profond ($d \ge 2$) suit la rive.
* **Berges** : autour de toute eau (lacs et rivières), le relief sec est abaissé en enveloppe de pente, au plus 0,12 de plus que sa voisine façonnée la plus basse (seuil de falaise 0,18) : l'eau ne crée pas de falaise. Ni à moins de 2 tuiles d'un chemin, ni à 3 tuiles ou moins d'une salle, et une tuile façonnée reste à moins de 0,17 sous une voisine non façonnée.
* **Jouabilité (l'eau s'adapte à la navigation)** : aucune eau dans une salle ni à 3 tuiles (Tchebychev) ou moins d'une salle (lignes d'enceinte de `[SPEC-DRS-003]`) ; lacs à au moins 3 tuiles des couloirs, à au moins 2 tuiles du bord et 4 colonnes des bords est et ouest (sorties), et à au moins 2 tuiles d'un autre lac (`GEN_VERSION` 8 ; jusqu'à 7 : 3 tuiles du bord, 6 colonnes) ; ni lac ni rivière dans la zone de lave d'un volcan (rayon × 1,5 + 2) ou d'un rift. Les chemins garantis restent donc hors de l'eau profonde ; en dernier recours, la garde `[SPEC-NAV-004]` change l'eau profonde en gué (profondeur ramenée à 0,05, lit et surface inchangés).

### `[SPEC-WAT-002]` River Network Generation
* **Routage** : inondation prioritaire (*priority flood*) depuis les exutoires (toute tuile d'eau, à la cote de sa surface ; toute tuile de bord, à sa cote), clé = max(clé amont, cote) + 0,05 par tuile de couloir (une rivière traverse un chemin plutôt que de le longer), égalités par plus petit indice. Chaque tuile reçoit sa tuile aval (`receiver`). Salles et leurs 3 tuiles d'abords, zone de lave : non parcourues.
* **Sources** : tuiles sèches à au moins 3 tuiles du bord, 2 des chemins, cote ≥ 0,6, triées par cote décroissante. 1 à $\max(1, \mathrm{round}(W H / 1440))$ rivières (2 au plus sur 72×40), sources à au moins 10 tuiles l'une de l'autre.
* **Tracé, dans l'ordre de l'amont vers l'aval** : de la source, on suit `receiver` jusqu'à la première tuile d'eau (embouchure dans un lac, la nappe ou une rivière tracée avant : confluence) ou jusqu'au bord (embouchure hors carte). Surface le long du tracé : $s_0 = h_0$, $s_i = \max(s_{exutoire}, \min(h_i, s_{i-1}))$ — **l'aval ne remonte jamais** (WAT-1), et l'embouchure n'est jamais plus haute que la dernière tuile. Lit = $\min(h_i, s_i - p_i)$, profondeur $p_i$ = 0,03 (gué) ou 0,07 (chenal profond, seulement à au moins 3 tuiles des chemins, hors bande `BORDER` et hors des 3 premières tuiles). Tracé refusé s'il compte moins de 12 tuiles (5 en repli, si la carte n'a aucune autre rivière), si sa surface baisse de moins de 0,02 de la source à la dernière tuile (eau stagnante), ou si, à 1 tuile ou moins d'un chemin, il entaille le relief de plus de 0,08 ou y noie une cuvette de plus de 0,02 (le gué resterait sinon trop profond, ou ses berges en falaise). Préférence : rivière qui alimente un lac, puis la plus longue ; tirage parmi les 4 meilleures.
* **Données exportées** : `GeneratedMap.hydrology.rivers[]` = `{ id, tiles (ordre du tracé, source d'abord, 4-voisines), mouth: { kind: 'lake' | 'river' | 'edge', bodyId, x, y } }` ; par tuile : `isRiver`, `riverOrder` (rang dans le tracé, -1 ailleurs), `flowX`, `flowY` (vecteur orthogonal unitaire vers la tuile aval, ou vers l'embouchure pour la dernière), `waterSurface`, `waterBodyId`.
* Largeur de rivière : 1 tuile ; partout franchissable en gué là où elle croise un chemin.
* **Témoins** (`src/core/__tests__/hydrology.test.ts`) : WAT-1 (chaîne, rangs, sens d'écoulement, surface non croissante et en baisse d'au moins 0,02, embouchure) et sa mutation (sens d'un tronçon inversé ; rivière entière retournée) ; WAT-3 (≥ 98 % des cartes s0…s99 avec un lac d'au moins 6 tuiles à cœur profond ; eau calme ≥ 2,5 % de la carte en moyenne, 1,5 % jusqu'à `GEN_VERSION` 7) ; forme des lacs (lacs d'au moins 12 tuiles : part médiane de rive droite ≤ 0,40, lacs « bassins » ≤ 2 %, plus long segment droit ≤ 8 arêtes au 90e centile ; grand lac de 60 tuiles ou plus sur au moins 40 % des cartes ; cœur profond qui suit la rive) et sa mutation (chaque lac remplacé par sa boîte englobante) ; aucune eau en salle, jamais d'eau profonde sur le squelette, le spawn, l'objectif ni un couloir ; déterminisme ; coût de l'étape (≤ 5 % de la génération complète mesurée dans la même suite ; ≤ 10 ms en absolu jusqu'à `GEN_VERSION` 7).

### `[SPEC-WAT-003]` Surface de l'eau et de la lave, écume et courant
* **Statut** : **validé** par le propriétaire le 22/12/2026 (jalon A3, `tools/probes/reports/a3-eau/rapport.md` ; finitions : `tools/probes/reports/rendu-finitions/rapport.md`) ; **rendu par défaut** (`toon-eau`, `[SPEC-RND-005]`). Amende la version d'origine (plan semi-transparent unique à $Y = h_{water} \cdot \text{heightScale}$, écume aux sommets touchant la terre, ondulation sinusoïdale), écartée par la décision D3 du plan d'ambiance : **maillage opaque**, transparence simulée par la couleur du lit. **Relief continu seulement** (en terrasses, le mode se comporte comme `toon-sol`).
* **Un maillage pour toute l'eau et toute la lave** (`water-surface.ts`, `fluid-surface-mesh.ts`), +1 draw call : un sommet au centre de chaque tuile et la triangulation du terrain, une maille dès qu'un des quatre centres est fluide. Cotes : tuile d'eau à la surface de son étendue (`waterSurface` × `HEIGHT_SCALE` ; chaque lac à sa cote, la rivière descend) ; tuile de lave et tuile sèche voisine de lave : terrain + 0,04 ; tuile sèche voisine d'eau : terrain − 0,03 (la surface plonge sous le terrain au-delà du rivage). Jupe verticale au bord du plateau. Non sélectionnable (un clic désigne la tuile du terrain). Mesuré sur s0…s29 : 250 à 612 triangles (budget 1 500).
* **Rivage** : ligne de niveau 1/2 d'une **B-spline cubique interpolante** du masque de l'eau (resp. de la lave), coefficients codés dans une texture W × H RGBA8 (`board_fluid`, bilinéaire ; R eau, G lave, B eau profonde, A profondeur), reconstruite par 4 lectures bilinéaires ; fragment écarté au-delà d'un pixel du rivage (`discard`) ; sur ce dernier pixel, couverture anticrénelée en alpha ($\text{smoothstep}(\pm 0{,}75\,\text{fwidth})$ autour de la ligne 1/2 ; matériau en mélange, profondeur écrite) : bord d'écume sans escalier (finitions du 22/12/2026). Le champ vaut exactement 1 au centre de chaque tuile de la classe et 0 ailleurs : aucun centre de tuile fluide n'est sec, aucun centre sec n'est mouillé ; rivage lisse (courbure au 95ᵉ centile 1,7 par tuile), coudes de rivière arrondis, sans toucher au cœur. Écart mesuré (s0…s29, 8×8 points par tuile) : tuile d'eau affichée à 75 % au moins (eau profonde 83 %), tuile sèche à 22 % au plus. Préféré à `overlay.A` (ligne d'escalier, 78 % du rivage à ±5° d'un axe).
* **Profondeur lisible** : gué (`WATER_SHALLOW`, lit de sable deviné au bord) contre eau profonde (`WATER_DEEP`, cœur plus sombre selon la profondeur) ; limite nette sur la ligne 1/2 du canal B (même méthode : chaque centre de tuile profonde est dans la zone sombre), soulignée d'un trait. **Écume** : bande sur le bord du champ, découpée par un bruit. **Courant** : bruit transporté le long du sens d'écoulement par sommet (`flowX`, `flowY` lissés sur amont et aval), deux phases décalées ; immobile en temps figé. **Rapides** : traînées d'écume là où la surface d'une rivière chute de plus de 0,08 unité d'une tuile à la suivante (pas de chute verticale : il n'y a pas de palier en relief continu). **Lave** : émissive, flot chaud traîné dans le sens de la coulée, petites plaques de croûte sombre au bord incandescent en dégradé, fines veines claires dans le flot seulement (moins de « camouflage » de près, finitions du 22/12/2026), pulsation, liseré au bord ; sa lueur sur le sol reste celle de `boardLight`. Ombres portées cuites et ombre du héros sur l'eau.
* **Terrain sous la surface** : ne peint plus l'eau ni la lave (plus de halo cyan) ; lit sombre sous quatre tuiles fluides, berge assombrie (× 0,78, même teinte) là où la part bilinéaire de fluide dépasse 0,45 (pleine à 0,8) : seulement sous la surface ou presque, plus de liseré sombre sur la rive opposée d'une rivière vue de biais.
* **COL-1 étendu** (`water-surface.test.ts`) : toutes les couleurs de la surface d'eau (écume comprise) dans 160°–260°, lave, lit et berge mouillée hors de la gamme.
* **Témoins** : `src/renderer/__tests__/water-surface.test.ts`, `board-shading.test.ts` (NullEngine) ; captures `tools/probes/a3-eau.ts`.

---

## 7. Navigation, Clearance & Pathfinding (`SPEC-NAV`)

### `[SPEC-NAV-001]` Walkability Predicate
Une tuile $T(x, y)$ est franchissable à pied par un agent $1 \times 1$ si et seulement si :
$$\text{walkable}(x, y) \iff \neg \text{isCliff}(x, y) \land \neg \text{isDeepWater}(x, y) \land \neg \text{hasSolidObstacle}(x, y)$$
où :
* $\text{isCliff}(x, y) \iff \exists V \in \text{Neighbors}(T), |h(T) - h(V)| > \Delta h_{cliff}$ ($\Delta h_{cliff} = 0.22$).
* $\text{hasSolidObstacle}(x, y)$ : présence d'un tronc d'arbre massif, rocher ou mur infranchissable.

### `[SPEC-NAV-002]` Hero 2x2 Clearance Field
Pour gérer les entités $2 \times 2$ unités sans ralentir l'algorithme A* :
* **Définition de Clearance** : $C(x, y)$ est la taille de la plus grande boîte carrée d'origine $(x, y)$ s'étendant vers $(x+k, y+k)$ entièrement composée de tuiles $\text{walkable}$.
* **Formule de récurrence (Bottom-Up Dynamic Programming)** :
  $$C(x, y) = \begin{cases} 
  0 & \text{si } \neg \text{walkable}(x, y) \\
  1 + \min(C(x+1, y), C(x, y+1), C(x+1, y+1)) & \text{si } \text{walkable}(x, y)
  \end{cases}$$
* **Règle de mouvement Héros** : Un héros $2 \times 2$ peut occuper la position $(x, y)$ ssi $C(x, y) \ge 2$.

### `[SPEC-NAV-003]` A* Pathfinding Specifications
* **Heuristique** : Distance Octile ou Euclidienne avec pénalité diagonale.
* **Diagonal Movement Rules** : Le franchissement diagonal de $(x, y)$ vers $(x+1, y+1)$ est strictement interdit si l'un des deux coins orthogonaux $((x+1, y)$ ou $(x, y+1))$ est non franchissable (*No corner-cutting*).
* **Movement Costs** :
  * Tuile plate sèche : $1.0$.
  * Diagonale plate : $\sqrt{2} \approx 1.414$.
  * Eau peu profonde (gué) : coût $\times 2.0$.
  * Dénivelé montant ($\Delta h > 0$, élévation continue `tile.elevation` de l'ancre d'arrivée moins celle de l'ancre de départ) : coût $+ 2.5 \cdot \Delta h$ (texte aligné le 22/12/2026 sur `pathfinding.ts`, qui applique $2{,}5$ ; le texte disait $1{,}5$).
* **Limites connues** :
  * Le gué n'est testé que sur la tuile d'ancre (coin haut-gauche), et non sur les 4 tuiles de l'empreinte $2 \times 2$.
  * Le coût n'est pas le temps de trajet de `[SPEC-MOV-001]`. Le chemin choisi n'est donc pas toujours le plus rapide : sur 200 trajets mesurés, le gain d'un coût en temps serait de 0,1 % en médiane et 17 % au pire. Ce réalignement est reporté.

### `[SPEC-MOV-001]` Hero Movement Model
* **Module** : `src/core/movement/` (pur, sans moteur). `movement-model.ts` contient le modèle, `hero-motion.ts` le déplacement image par image, `terrain.ts` les sols, les cotes et la cote affichée, `gait.ts` les allures.
* **Principe** : le héros suit en continu la polyligne des ancres de l'A* `[SPEC-NAV-003]`, intégrée à pas fixe de $1/120$ s puis échantillonnée à chaque image. Une diagonale mesure $\sqrt{2}$ tuile ; il n'y a pas de durée fixe par pas.
* **Paramètres** (`DEFAULT_PARAMS`) :

  | paramètre | valeur | rôle |
  |---|---|---|
  | `baseSpeed` (`HERO_BASE_SPEED`) | $3{,}2$ tuiles/s | vitesse de croisière sur sol neutre et plat (décision du 22/12/2026) |
  | `accelTime` / `decelTime` | $0{,}25$ s / $0{,}2$ s | de l'arrêt à pleine vitesse, et inversement ; le héros freine avant l'arrivée et avant un sommet de plus de $90°$ |
  | `groundFactors` | gué $0{,}5$ ; gué à roseaux $0{,}45$ ; marais $0{,}8$ ; scories (lithologie volcanique) $0{,}9$ ; verre, fleurs, chemin, salle $1$ | multiplicateur de vitesse, moyenne sur les 4 tuiles de l'empreinte. « Gué » : toute tuile d'eau praticable (`isShallowWater`, profondeur ≤ 0,05, `[SPEC-WAT-001]`) : bord des lacs, rivière en gué, gué taillé par la garde ; l'eau profonde n'est jamais dans une empreinte. Depuis le jalon A1, plus aucune eau dans les salles, et les rivières ne croisent les chemins qu'en gué : sur 200 graines, 0,5 % des positions des trajets entre salles voisines sont en gué (3,9 % avant) |
  | `uphillCost` / `downhillCost` | $2$ / $0{,}5$ | tuiles de longueur ajoutées par unité gravie / descendue (une marche de terrasse de $0{,}475$ compte $+0{,}95$ / $+0{,}24$ tuile) ; en relief organique, règle de pente ci-dessous |
  | `turnMode` | `pivot` | le cap tourne au plus de `turnRate` vers la direction du chemin lissée sur `lookAhead` |
  | `turnRate` | $360°$/s | demi-tour en $0{,}5$ s |
  | `lookAhead` | $1{,}2$ tuile | longueur de la corde qui donne le cap visé (lisse les zigzags de la grille) |
  | `turnMinFactor` | $0{,}2$ | facteur d'avance minimal tant que le cap s'écarte de la marche ($\times \max(0{,}2, \cos \text{écart})$) ; au-delà de $90°$, pivot sur place |

* **Règle de pente (relief organique, défaut depuis le 22/12/2026, `[SPEC-RND-004]`)** : il n'y a plus de marches. Pour un pas de longueur $d$ entre deux ancres dont les cotes de pose (`organicFootY`, ci-dessous) diffèrent de $\Delta h$, la pente est $g = \Delta h / d$ et le facteur de vitesse vaut $f(g) = 1 / (1 + 2\,g^{+} + 0{,}5\,g^{-})$ : continu, égal à 1 sur le plat, décroissant avec la pente, indépendant de la longueur du pas (même loi que les marches, lue comme une fonction de la pente). Mesuré sur s0…s29 (ancres voisines praticables) : pente médiane $0{,}025$, 90ᵉ centile $0{,}125$ (montée ralentie de 20 %), 99ᵉ $0{,}29$, maximum $0{,}65$ ; 1,7 % des pas au-delà de $0{,}25$. Temps de trajet médian, 230 trajets A* depuis le spawn à $3{,}2$ tuiles/s : plat $9{,}38$ s, terrasses $9{,}82$ s, organique $9{,}90$ s (ancienne cote `footprintBaseY` et nouvelle, 90ᵉ centile $19{,}27 \to 19{,}18$ s). Sonde : `tools/probes/relief-organique-mesure.ts`. `GEN_VERSION` 9 : la règle ne change pas, mais l'amplitude 4,75 (`[SPEC-GEO-004]`) multiplie les pentes par 1,25 ; mesuré sur s0…s99 (sonde `tools/probes/coeur-amplitude.ts`) : trajet salle → salle voisine médian 8,70 s (8,65 à 3,8), départ → objectif 8,83 s (8,67), temps perdu en pente 4,0 % et 4,8 % (3,2 % et 3,9 %) ; flottement du pied aval 0,06 au 90ᵉ centile, 0,42 au pire (0,05 et 0,33).
* **Position logique** : `heroPos` est la dernière ancre entière atteinte. C'est le départ du chemin suivant.
* **Nouveau clic en route** : le chemin repart de la prochaine ancre du chemin en cours. Le héros finit son pas sans s'arrêter (vitesse courante gardée) et sans téléportation, puis tourne au plus à `turnRate`.
* **Cote affichée en relief organique** (`heroBaseY` → `organicFootY`) : la plus haute surface (`surfaceY`) au centre de l'empreinte et sur 16 points d'un cercle de `HERO_FOOT_RADIUS` $= 0{,}3$ tuile ; continue, aucun pied enterré, pied aval à au plus $2 \times 0{,}3 \times$ pente au-dessus du sol (mesuré : $0{,}26$ au 99ᵉ centile, $0{,}45$ au pire, contre $0{,}35$ et $0{,}63$ avec la règle des terrasses). Le terrain du modèle (`terrainOf`) lit la même cote. La règle des marches ci-dessous ne vaut qu'en terrasses.
* **Cote affichée en terrasses** (`heroBaseY`) : aux ancres entières, `footprintBaseY`, soit la plus haute des 4 tuiles. Dans un gué, c'est la cote du lit (`elevation`), sous la surface de l'eau (`waterSurface`). Entre deux ancres, chaque tuile voisine pèse progressivement selon le sens de marche. Devant le héros, une tuile qui entre dans l'empreinte pèse sur $0{,}35$ tuile (`HERO_STEP_BLEND`, transition adoucie) : une marche montante est gravie sur la fin du pas, au lieu d'une rampe sur toute la tuile. Derrière, une tuile qui sort garde tout son poids sur $0{,}3$ tuile (`HERO_REAR_REACH`, portée du pied arrière), puis s'efface sur $0{,}15$ (`HERO_STEP_DROP`) : en descente, le héros ne s'enfonce pas dans la marche qu'il quitte.
  * **Limite connue** : sans cinématique inverse, au coin d'une marche en biais (une seule des 4 tuiles de l'empreinte est haute), le héros est posé sur la tuile haute alors qu'un pied peut se trouver au-dessus d'une tuile basse. Ce pied flotte alors d'une marche.
* **Caméra** : la caméra de suivi `[SPEC-SYS-001]` prend la position affichée du héros, mise à jour dans la même image, avant elle.

### `[SPEC-NAV-004]` Guaranteed Objective, Exits & Rooms (Traced Repairs)
* Après placement du spawn et de l'objectif, la garde vérifie dans l'ordre : l'objectif, la sortie `EAST`, la sortie `WEST`, puis chaque salle par id croissant. Accessibilité = parcours orthogonal des ancres $2 \times 2$ de clearance $\ge 2$ depuis le spawn.
* **Sorties** : exactement une `EAST` et une `WEST`. `MapExit.anchor` = ancre $2 \times 2$ collée au bord ($x = W - 2$ à l'est, $x = 0$ à l'ouest) pour $y \in [1, H - 3]$. Règle (`BoardLayout.exitRows`) : la plus petite rangée $y$ dont l'ancre est atteignable (`top`, ancien plateau) ou la rangée atteignable la plus proche du milieu (`middle`, plateau `large` par défaut) ; à défaut, un passage est taillé (`findCarvePath`, coût minimal) vers l'une de ces ancres, puis la règle est réappliquée.
* **Salles** : une salle est atteinte si une ancre atteignable a sa tuile haut-gauche dans la salle ; à défaut, passage taillé vers la salle.
* **Taille** : props solides abattus, lave figée en basalte, eau profonde changée en gué (profondeur ramenée à 0,05 ; lit, surface et tracé inchangés), falaise taillée en rampe. Aucun tirage PRNG.
* **Traçabilité** : `GeneratedMap.navRepairs = { objective, exits, rooms }` liste les tuiles effectivement modifiées (vides si rien n'a été taillé) ; chaque tuile listée est marchable.
* `GeneratedMap.genVersion` (`GEN_VERSION = 9`) : incrémenté quand une même graine peut produire une autre carte (3 : types de salle tirés par la graine, `[SPEC-TOP-002]` ; 4 : architecture v1.2 ; 5 : plateau par défaut `large` 72×40, `[SPEC-MAP-001]` ; 6 : hydrologie rebranchée, `[SPEC-WAT-001]` et `[SPEC-WAT-002]`, jalon A1 ; toutes les cartes changent, préréglage `actuel` et `architecture: false` compris ; 7 : générateur d'architecture v1.3, `[SPEC-DRS-003]` ; les cartes habillées changent, préréglage `actuel` compris ; avec `architecture: false`, carte identique à la version 6 ; 8 : lacs de forme naturelle, `[SPEC-WAT-001]` ; toutes les cartes changent, préréglage `actuel` et `architecture: false` compris ; 9 : relief organique accentué, `HEIGHT_SCALE` 4,75 `[SPEC-GEO-004]`, et modules de mur de 2 tuiles sur pente douce `[SPEC-DRS-003]` ; les cartes habillées en organique changent ; en terrasses et avec `architecture: false`, carte identique à la version 8).

### `[SPEC-NAV-005]` Protected Navigation Skeleton
* `GeneratedMap.reserved[y][x]` : masque de bits (`RESERVED`, `nav-skeleton.ts`) des tuiles que l'habillage ne doit pas obstruer ; `0` = libre.
  * `PATH` (1) : union des empreintes $2 \times 2$ des plus courts chemins orthogonaux spawn → objectif, spawn → ancre de chaque sortie, spawn → chaque salle. Égalités (but, puis prédécesseur) départagées par le plus petit indice de tuile $y \cdot W + x$.
  * `SPAWN` (2) : empreinte $2 \times 2$ du spawn. `OBJECTIVE` (4) : empreinte de l'objectif et liseré d'une tuile.
  * `BORDER` (8) : 3 colonnes de chaque bord est et ouest. `CORRIDOR_NARROW` (16) : cellules des couloirs de largeur $\le 3$.
* **Invariant « pire habillage »** : si toutes les tuiles marchables avec `reserved = 0` deviennent infranchissables, le spawn atteint encore l'objectif, l'ancre de chaque sortie et chaque salle.

### `[SPEC-DRS-002]` Transactional Dressing Placement
* Contrat des pièces et des poses : `PieceDef` / `Placement` (`src/core/dressing/types.ts`, `[SPEC-DRS-001]`). Rotation = quarts de tour horaires vus de dessus ; la cellule $(c_x, c_y)$ d'une grille $w \times h$ passe en $(h-1-c_y, c_x)$. `Placement.x, y` = coin nord-ouest de l'empreinte tournée.
* **Transaction** (`DressingSession.tryPlace`, `src/core/dressing/session.ts`) : règles locales → application → revalidation → validation ou annulation exacte. Résultat `{ ok: true }` ou `{ ok: false, reason }`. Groupes imbriqués `begin` / `commit` / `rollback` ; après `rollback` la carte (tuiles, `dressingOccupancy`, `placements`) est strictement celle du `begin`. Aucun tirage PRNG.
* **Application** : dégagement du semis — `tile.prop` mis à `null` sur toutes les cellules de l'empreinte (masques 0, 1 et 2 ; pas le liseré), une cellule que seul un prop solide bloquait redevient marchable si le terrain le permet (ni falaise, ni lave, ni eau profonde) ; le foyer `CAMP_FIRE_SITE` de l'objectif n'est jamais touché (règle `objective`) ; `rollback` et refus restaurent les props à l'identique ; cellule 1 → `walkable = false` ; empreinte et liseré (`noBuildHalo`, distance de Tchebychev) → `buildable = false` et bits `OCCUPANCY.FOOTPRINT` (1) / `HALO` (2) dans `GeneratedMap.dressingOccupancy` ; `clearance` recalculée en entier ; pose ajoutée à `placements`.
* **Règles de refus, dans l'ordre** : `unknown_piece` ; `out_of_bounds` (une cellule hors carte) ; `overlap` (empreinte sur empreinte ou liseré d'une pose, ou liseré sur empreinte) ; `objective` (empreinte ou liseré sur `RESERVED.OBJECTIVE`, garantit NAV-8) ; `reserved` (cellule 1 sur `reserved ≠ 0` ; cellules 0 et 2 permises) ; `support` (sec : ni eau ni fluide ; eau : `isWater` ; rive : sec ou eau avec un 8-voisin de l'autre nature ; lave et falaise toujours refusées) ; `relief` (écart de `tileTopY` sous l'empreinte > `maxRelief`, unités monde, mode de surface de la carte) ; `occlusion` (si `height > 1,2`, refus dès qu'une tuile protégée est dans l'ombre de caméra ; protégées par défaut (`occlusion.protect = 'reserved'`) : tuiles dont `reserved` porte `PATH`, `SPAWN`, `OBJECTIVE` ou `CORRIDOR_NARROW` (`OCCLUSION_PROTECTED`), pas `BORDER` seul ; `protect = 'walkable'` rétablit la règle H3, toute tuile marchable) ; `passage` (chaque cellule 2 marchable et contenue dans deux ancres $2 \times 2$ de clearance $\ge 2$ décalées d'un pas de part et d'autre du segment ; axe de traversée perpendiculaire au grand côté) ; `unreachable`, `pocket`, `detour` (revalidation).
* **Ombre de caméra** : direction $(-\cos\alpha, \sin\alpha) \approx (-0{,}203, -0{,}979)$ en tuiles (nord, dérive ouest), $\alpha = -\pi/2{,}3$ de la vue canonique `[SPEC-SYS-001]` ; tuile $T$ dans l'ombre si, pour une cellule $C$ de l'empreinte, $v = T - C$ vérifie $0 < v \cdot d < 1{,}5 \cdot h$ et $|v \times d| \le 0{,}5$.
* **Revalidation** (BFS orthogonal en ancres $2 \times 2$ depuis le spawn) : (a) objectif, ancre de chaque sortie et chaque salle atteints à l'ouverture de la session le restent (NAV-4) ; (b) aucune ancre atteignable avant la pose ne devient inatteignable, sauf si l'une de ses 4 tuiles est dans l'empreinte ou le liseré de la pièce (NAV-7) ; (c) distances spawn → objectif et spawn → chaque sortie égales à celles de l'ouverture (NAV-6) : ni plus longues, ni plus courtes (un dégagement de semis qui ouvre un raccourci est refusé `detour`). **Recoins morts tolérés** (option `pocketTolerance: { maxAnchors }`, absente par défaut : comportement ci-dessus) : une pose qui isole des ancres est acceptée si chaque groupe isolé (ancres perdues hors empreinte et liseré, 4-connexes) compte au plus `maxAnchors` ancres, ne touche ni tuile de salle (`roomId`) ni tuile réservée, et n'a dans ses tuiles ou leur 8-voisinage ni prop de valeur (`VALUABLE_PROPS` : filons, coffre, autel, foyer de l'objectif ; pièces `treasure`, `gen.altar`, `hlw.shrine`) ni sortie ; les groupes acceptés sont consignés (`toleratedPockets`, annulés avec leur groupe). Seul le générateur d'architecture l'active (`maxAnchors` 8). Une session ouverte sur une carte dont `placements` est non vide reconstruit son occupation (empreintes et liserés) ; ses buts et coûts de référence sont ceux de la carte à l'ouverture.
* **Pipeline** : `MapGenerator.generate` ouvre la session après le squelette (étape 14 ; les poses viennent du générateur d'architecture `[SPEC-DRS-003]`), puis la garde audite sans tailler : `navRepairs.afterDressing` = tuiles qu'elle aurait à tailler, toujours vide (NAV-5).
* **Joueur** : `BuildingSystem.canBuild` refuse toute tuile avec `dressingOccupancy ≠ 0` ; il ignore `reserved`. Structure d'objectif : `OBJECTIVE_STRUCTURE` (CAMP et SHELTER → camp, PIROGUE → pirogue, AIRSHIP → aéronef).
* **Invariants testés** (`dressing-engine.test.ts`, 80 poses aléatoires sur s0…s199 et s0…s49 × 4 cataclysmes, plus s0…s49 en mode organique) : NAV-1 à NAV-8, OBJ-1, DET-1, cohérence carte ↔ poses, aucun prop sous une empreinte ; mutations « sans filet » et « porte fermée ». Kit réel (`kit-engine.test.ts`, `KIT_PIECES`, 150 poses aléatoires sur s0…s49 en terrasses et s0…s19 en organique) : aucune carte cassée, audit vide, ≥ 30 poses par carte, chaque pièce acceptée au moins une fois.

### `[SPEC-DRS-003]` Architecture Generator v1.4 (Site Templates per Room)
* **Branchement** (`src/core/dressing/architecture/`, appelé par `MapGenerator.generate` à l'étape 14) : le générateur propose, le moteur `[SPEC-DRS-002]` dispose. Toute pose passe par `DressingSession.tryPlace` ; un refus est une information (autre position, autre pièce, ou renoncement). Le générateur ne mute jamais les tuiles. `MapGenOptions.architecture` (défaut vrai) ; à faux, la carte est strictement celle d'avant H5 (aucune pose, anciens props en place, ni `rooms[].dressing` ni `architecture`). `architectureSkipRooms` : option de test (DET-1).
* **Thème par type de salle, deux variantes par thème fort** (`themes.ts`, données ; variante tirée par la sous-graine `variant` de la salle) : `ROOM_MONSTER_LAIR` → camp — `camp.fort` (palissade basse sur les quatre côtés ; grande tente, tente ou feu ; totem, tente ou abri ; tonneaux, caisses, bannières, feu, lanternes aux portes) ou `camp.open` (sans enceinte ; tente ou feu, abri, totem, tonneaux, bannière) ; `ROOM_TREASURE_VAULT` → ruine — `ruin.court` (murs cassés sur les deux ou trois côtés les mieux fermables, nord en `.tall` ; coffre ou gravats, colonnes ; ouvertures encadrées de piliers ordinaires, jamais de poteau à bannière) ou `ruin.colonnade` (sans mur ; cinq à sept colonnes en deux rangées parallèles bordant l'allée qui part de la façade du coffre, tournée vers le centre) ; `ROOM_ANCIENT_SANCTUARY` → sanctuaire — `sanctuary.closed` (clôture sur les quatre côtés, nord en `.tall` ; sanctuaire, autel ou stèle ; stèles ; tombes ; lanternes) ou `sanctuary.circle` (sans clôture ; autel au centre, cinq à sept stèles) ; `ROOM_WORKSHOP_CAMP` → village — `village.square` (tour ou maison 3×3, maisons 2×2, puis étal, charrette ou puits autour de l'objectif, mur de pierre bas au nord avec amorces de 3 à 5 tuiles) ou `village.hamlet` (mêmes bâtiments, une ancre de village près de l'objectif, même mur) ; `ROOM_SPAWN` → avant-poste ; `ROOM_CATACLYSM_EPICENTER` et `ROOM_AMBUSH_GLADE` → sauvage (stèle ou gravats, colonne brisée ou gros rocher, rochers). `hex.house.small` n'est plus posée. **Salle-carrefour** : une variante à enceinte complète (`camp.fort`, `sanctuary.closed`) dont le meilleur rectangle a moins de `CLOSABLE_MIN` (80 %) de pourtour fermable (murable ou terrain), ou (v1.3) dont le plan d'enceinte sur la carte avant habillage prévoit plus de `MAX_PLANNED_OPENINGS` (2) ouvertures (suites de tuiles qui ne seront ni mur ni terrain : portes des couloirs et du squelette, eau, liseré de l'objectif…), prend la variante ouverte de son thème (`camp.open`, `sanctuary.circle`) ; `architecture.rooms[].variant` donne la variante retenue. Sur s0…s199 (72×40), v1.3 retient `camp.fort` 53 fois et `sanctuary.closed` 48 fois (tirées : la moitié des camps et des sanctuaires).
* **Budget VIS-2 réuni** : semis (`legacyPropPieces`) + poses ≤ 35 maillages sources et ≤ 85 000 triangles par carte (`legacyBudget`, vérifié avant `commit`). Priorité à l'architecture (v1.2) : si le semis et les pièces que demandent les variantes retenues (ancres, famille d'enceinte, dépendances, premier prop) dépassent 35 maillages, le semis perd des pièces dans l'ordre `SEMIS_REDUCTION` (gros rocher, colonne debout, poteau de barricade, arbre d'automne), avec un repli d'aspect voisin (`LEGACY_PROP_FALLBACK`) ; la liste retenue est `GeneratedMap.semisPieces`, que `legacyPropPoses` (donc le rendu) respecte ; absente, toute la table. La liste des maillages permis est fixée avant l'habillage, sans dépendre de ce qui sera posé : semis, puis, par paliers et salles dans l'ordre des ids, ce qu'exige le gabarit complet (première ancre, famille d'enceinte, première pièce de chaque dépendance, premier prop d'une variante sans enceinte), ancres de repli, dépendances de repli, amas, accents, ambiance, tant que le total reste ≤ 35. Une pièce hors liste n'est pas tentée.
* **Ordre, par salle, dans un groupe** (`begin` → `commit` ou `rollback`) : ancre → dépendances → enceinte (groupe imbriqué) → props en amas, accents et ambiance (groupe imbriqué). Village (v1.2) : bâtiments d'abord (sous-graine `houses`), puis ancre ; si l'ancre ne trouve plus de place, les bâtiments sont annulés et la salle reprend dans l'ordre ordinaire. Une pièce oblongue tournée vers le centre y tourne sa façade. Les pièces autres que les murs et les bâtiments vont strictement à l'intérieur du rectangle de la salle (hors couloirs et autres salles), l'ancre au moins pour moitié dans la salle. **Bâtiments** (façade au sud) : 1. intégrés à la ligne nord, dos sur la ligne, à la place des modules de mur (tuiles de ligne sous eux : hôtes ; sous leur liseré : jamais une porte) ; 2. juste derrière la ligne nord, séparés d'elle par leur liseré, hors salle et couloir voisins ; 3. repli : adossés à la ligne est ou ouest, façade vers l'intérieur ; 4. dans l'enceinte, au plus près du nord ; toujours sans tuile protégée dans leur ombre. Aucun liseré sur une tuile de la ligne que l'enceinte bâtira. Règle d'occultation appliquée d'avance aux pièces hautes ; le nord n'est qu'une préférence. Chaque exemplaire d'une dépendance essaie les pièces de sa liste dans un ordre mélangé, pièces déjà posées dans la salle en dernier.
* **Chaîne de repli**, exposée dans `rooms[i].dressing` : `full` = ancre + dépendances (minimum de la variante) + enceinte qui couvre ≥ `minCoverage` (50 %) des tuiles couvrables de ses côtés bâtis (un bâtiment adossé couvre ; les tuiles sous son liseré ne comptent pas), dont au moins 6 tuiles (complète) ou 4 (partielle) de modules, d'angles et de bâtiments adossés, au moins un module de vrai mur, portes conformes (variantes à enceinte) ou minimum de props (autres variantes) ; sinon `reduced` (ancre + dépendances + props, sans aucune pièce de mur) ; sinon `bare` (`rollback` : ancre impossible, rien posé, porte d'une voisine fermée, ou budget dépassé). `GeneratedMap.architecture.rooms[]` : thème, variante, nature de l'enceinte (`complete`, `partial`, `none`), niveau et étapes manquées (`dep/<pièce>/<dernier refus>` compris).
* **Rectangle et ligne d'enceinte** (`audit.ts`, partagés par le générateur et l'oracle) — v1.2, choisi pour se FERMER : candidats = boîte englobante des cellules de la salle élargie d'une tuile, chaque côté décalé de −2 à +2 (`RECT_SHIFT`), rognés à la carte et à `BORDER_COLUMNS`, intérieur ≥ 5×5 contenant le centre et ≥ 70 % des cellules de la salle, avec au moins 16 tuiles intérieures libres (12 à ≤ 4 tuiles du liseré de l'objectif s'il est dans la salle). Ordre : le moins de tuiles de ligne forcément ouvertes (marchable réservée, cellule d'une autre salle, v1.3 eau peu profonde ou berge, et 3 par traversée d'un couloir non réservé), puis la plus grande longueur murable, puis le plus proche de la ligne par défaut. v1.3 : parmi les `RECT_POCKET_CANDIDATES` (12) premiers, le premier dont la ligne murée (hors tuiles réservées, d'eau, de couloir et d'autres salles) n'isole pas plus de `RECT_POCKET_MAX` (8) ancres 2×2 atteignables depuis le départ (`pocketAnchors` : recoin entre le mur et le terrain, le semis ou le bord de la carte, que le moteur refuserait de fermer) ; à défaut, le premier. Le terrain infranchissable compte comme fermé. Le choix lit la carte avant l'habillage (cellules, réservations, terrain et, v1.3, semis) ; il est mis en cache par carte (clé : `reserved`) et par salle, et v1.3 l'écrit dans le compte rendu (`architecture.rooms[].rect`), que l'oracle relit sur une carte habillée. La ligne est le pourtour du rectangle, parcouru dans le sens horaire depuis l'angle nord-ouest.
* **Enceinte** (`enclosure.ts`) : statut de chaque tuile de la ligne — hôte (non réservée, sol sec, libre, hors autre salle, ouverture ou cadre prévus d'une autre salle, et sur un côté bâti ; v1.2 : les cellules de la salle elle-même et des couloirs larges portent un mur), porte (squelette, spawn, couloir étroit, ouverture prévue d'une voisine ; **une porte de 3 tuiles par traversée** — v1.3, dans cet ordre : 1. pour chaque couloir de la salle, si la ligne supposée murée partout où elle peut l'être coupe la traversée 2×2 de l'oracle (salle ∪ couronne ∪ couloir), la fenêtre de 3 tuiles (puis 4, puis 5) d'un même côté, hors angle, toutes marchables, à ≤ 3 tuiles du couloir, qui la rétablit (d'abord celle qui recouvre le plus de cellules du couloir, puis d'allée, puis la plus centrée) ; 2. tout couloir qui croise la ligne sans y garder une tuile ouverte reçoit une fenêtre de 3 sur ses propres tuiles ; 3. comme en v1.2, sur chaque suite restante de tuiles de couloir ou d'allée qui ne touche aucune porte, la fenêtre de 3 la plus marchable, là où l'allée traverse vraiment la ligne, puis la plus centrée ; si la garde des portes échoue, repli sur l'allée entière ouverte, comme en v1.1), ouverte, fermée (semis, pose), terrain. Ouverture = tuiles ouvertes reliées le long de la ligne à une porte ; élargie d'une tuile hôte marchable à la fois (jamais d'abord un angle) jusqu'à 3 tuiles et 3 dans un axe ; v1.3, une ouverture qui touche une tuile signalée par le contrôle des goulets est élargie de même jusqu'à `WIDE_DOOR` (5) tuiles. Bornes hôtes d'une ouverture → poteau de porte de la famille (`gate-post` + `mast`), rotation 0 (ruine : pilier ordinaire) ; si la borne est un angle et que la tuile voisine d'ouverture était constructible, le poteau y passe et l'angle reste un vrai angle. Tronçons = suites de tuiles hôtes ; un tronçon de 1 ou 2 tuiles sans porte, ou coincé entre deux portes sur un même côté, est abandonné (si ses tuiles sont marchables). Pièces : extrémité → poteau de porte ou poteau ordinaire (une extrémité contre du terrain infranchissable n'en a pas besoin) ; angle du rectangle → vrai angle (`corner`, raccords nord + est à la rotation 0) ; ligne droite → module de 2 sur deux tuiles de même `tileTopY`, et (v1.4, `GEN_VERSION` 9, murs sur pente douce autorisés par le propriétaire) sur deux tuiles dont l'écart de cote reste sous le `maxRelief` du module (0,15) quand le module de 2 ne coûte pas plus de triangles que deux modules de 1 (palissade 192 ≤ 240, mur de pierre droit 494 ≤ 544 ; clôture 380 > 216 et mur cassé 784 > 544 restent en modules de 1 sur pente, budget du kit 45 000) ; module de 1 sinon. Mesuré en relief organique à l'amplitude 3,8, s0…s199 et s0…s49 × 4 : 21,5 % de modules de 2 (0,3 % avant), 77,4 poses par carte (82,3), triangles des poses du kit −1,8 %, C1 à C5 et liberté de mouvement inchangés ; à l'amplitude 4,75 : 20,9 %. Côtés bâtis : quatre (`complete`) ; deux ou trois (ruine : la combinaison dont les côtés ont la plus faible part forcément ouverte, à égalité tirée) ; nord et amorces (village). Un angle n'est bâti que si ses deux côtés le sont. Côté nord en `.tall` (sanctuaire clos, cour de ruine) seulement si toutes ses pièces passent la règle d'occultation, sinon tout bas. Pose dans l'ordre de la ligne, une pièce par groupe imbriqué ; un refus retire la tuile (ou sépare un module de 2), le plan est recalculé et seules les pièces qui en diffèrent sont reprises.
* **Liberté de mouvement (v1.3)**, contrôlée par le générateur sur la franchissabilité de la carte avant habillage plus les poses de la salle seule (`chokepoints.ts`, indépendant des autres salles : DET-1) : (1) goulets — positions des chemins départ → objectif et départ → sorties, à ≤ 3 tuiles du rectangle, où UN héros 2×2 arrêté coupe l'objectif ou une sortie (définition de la sonde de liberté de mouvement) ; une position coupée après l'enceinte qui ne l'était pas avant : l'enceinte est annulée et reprise avec les ouvertures voisines élargies à `WIDE_DOOR`, puis en portes larges, puis abandonnée (`chokepoint`) ; après les props : props annulés (`props-chokepoint`) ; (2) capacité — une salle qui tenait 4 héros atteignables, chacun gardant un pas libre, les tient encore après l'enceinte (sinon reprise comme ci-dessus, `room-capacity`) et après les props (sinon props annulés, `props-room-capacity`) ; (3) aucune pièce bloquante à `SPAWN_CLEARANCE` (3) tuiles de Tchebychev ou moins du carré 2×2 du départ.
* **Portes et voisines** : allées de porte (plus court chemin d'ancres 2×2 de chaque embouchure à une tuile du squelette dans la salle), ouvertures et cadres prévus et lignes d'enceinte de toutes les salles sont calculés avant tout habillage ; aucune pièce bloquante autre qu'un mur n'y va. Le générateur vérifie avec l'oracle les portes de la salle et des salles voisines (rectangles à ≤ 2 tuiles) après l'enceinte (échec → enceinte annulée), après les props (échec → props annulés) et en fin de salle (échec → salle nue).
* **Anciens props et semis de nature** : dans une salle habillée, `RUIN_COLUMN`, `MONSTER_BARRICADE`, `MONSTER_TOTEM`, `BARREL`, `CRATE`, `TREASURE_CHEST`, `RUNIC_ALTAR` sont retirés des cellules de la salle AVANT la marchabilité, le spawn, les sorties et le squelette (`stripForDressing`) ; v1.2, pour une salle dont la variante TIRÉE a une enceinte complète, le semis de nature (`NATURE_PROPS` : arbres, rochers, fleurs, roseaux) est retiré aussi de tout l'intérieur possible du rectangle (boîte englobante ± 2, hors cellules d'une autre salle). `CAMP_FIRE_SITE` et les filons restent ; ailleurs le semis est inchangé. Si une salle dont des props ont été retirés finit `bare`, les étapes 9 à 15 sont rejouées sans les lui retirer (au plus une passe par salle).
* **Déterminisme** : sous-graine `PRNG("<graine>:<chunkX>,<chunkY>:room<id>:<passe>")` par salle et par passe (`variant`, `sides`, `houses`, `anchor`, `deps`, `props`, `accents`, `ambient`) ; candidats énumérés ligne par ligne, triés par score + bruit, puis indice de tuile et rotation. Désactiver une salle ne change les poses d'une autre que par deux couplages physiques (la liste des maillages permis n'en dépend pas) : **occupation** de tuiles partagées (pose à ≤ 2 tuiles des empreintes et liserés de la salle désactivée) ; **navigation** : les poses de la salle désactivée changent la connectivité de la carte, et une même pose proposée par l'autre salle reçoit alors un autre verdict de revalidation globale (`pocket`, `unreachable` ou `detour`) ; la suite de cette salle diverge ensuite sur sa propre sous-graine (une rotation est tirée par tentative). Témoin A8 (`architecture.test.ts`, s0…s29) : sur 72×40, 0 couplage par occupation et 1 par navigation sur 900 comparaisons (s14 : l'avant-poste ferme la bande sud, la colonne (34, 33) l'aurait isolée, refus `pocket`) ; sur 54×30 (`actuel`), 2 par occupation et 0 par navigation sur 890.
* **Oracle** (`audit.ts`, pur) : sockets orphelins (A4), chaînes de mur, couverture de la ligne d'enceinte couvrable, amas, hauteurs (A6), NAV-10 ; géométrie (B1) : poteaux ordinaires, tronçons droits par côté du rectangle (un angle seul sur un côté n'est pas un tronçon de ce côté), vrais angles, pièces hors des côtés du rectangle ; portes (A5, B2) sur la ligne d'enceinte : pour chaque couloir de la salle, l'ouverture qui contient ses cellules sur la ligne, et chaque traversée du squelette hors de ces ouvertures ; une ouverture bordée d'au moins une pose est une porte : ≥ 3 tuiles et ≥ 3 dans un axe, bordée de chaque côté par un poteau de porte à la rotation 0 ou du terrain infranchissable (ni poteau ordinaire, ni mur, ni semis ; v1.2 : dans une salle de ruine, cadre `post` — pilier ou mur — accepté, `GateCheck.ruin`), traversée 2×2 dans salle ∪ couronne ∪ couloir, au moins une cellule du couloir libre sur la ligne (v1.2 : un couloir large peut être muré de part et d'autre de sa porte ; v1.3 : de même pour son embouchure quand la ligne la longe, la traversée étant exigée et l'embouchure non entièrement bouchée) ; enceinte partielle : une ouverture bordée par le semis d'un côté, ou qui passe un angle ou longe un côté sans mur de la salle, débouche sur un côté non bâti et n'est pas jugée ; v1.2 : `perimeterClosure` (part du pourtour fermée par un mur ou un bâtiment de la salle, ou du terrain), `perimeterOpenings` (suites de tuiles non fermées), `natureInside` (props de nature à l'intérieur du rectangle) ; non jugée si le passage n'existe pas sans habillage.
* **Témoins** (`architecture.test.ts`) : A1 à A10, B1 à B5 et, v1.2, C1 à C5 (largeur moyenne des portes ≤ 5 ; v1.3 : ≥ 60 % des enceintes complètes à 2 ouvertures au plus et fermeture moyenne ≥ 0,75 ; recoins tolérés ≤ 2 % des ancres atteignables par carte ; ≥ 75 % des villages avec un bâtiment ; tour ou maison 3×3 dans ≥ 20 % ; ≤ 2 props de nature par enceinte complète ; colonnade sur deux lignes ; aucun `mast` en ruine) sur s0…s199 et s0…s49 × 4 cataclysmes (A1 aussi en mode organique, s0…s49) ; mutations : retirer les poteaux crée des sockets orphelins, boucher une embouchure hors moteur fait échouer A5, remplacer un poteau de porte par le poteau ordinaire de sa famille ou le tourner fait échouer B2, décaler un mur d'une tuile le sort du rectangle (B1). Sonde : `npx vite-node tools/probes/architecture-report.ts` (rapport `tools/probes/reports/v3/`) ; reprise 72×40 avec eau (v1.3) : `npx vite-node tools/probes/reprise-architecture-72x40.ts mesure|tableau|vues` (rapport `tools/probes/reports/reprise-architecture-72x40/`). **Mesures v1.3** (s0…s199 et s0…s49 × 4 cataclysmes ; entre parenthèses, second échantillon s200…s399 et s200…s249 × 4) : largeur moyenne des portes 4,60 (4,37), avant reprise 5,62 (5,25) ; enceintes complètes à ≤ 2 ouvertures 74,9 % (73,1 %), avant 38,9 % (33,9 %) ; fermeture moyenne 0,807 (0,811) ; 171 (175) enceintes complètes bâties, dont 128 (128) à ≤ 2 ouvertures, avant 193 (183) dont 75 (62). Démonstration et captures : `tools/h5-demo/` (`capture.ts --set v2 --out tools/probes/reports/v3`).

---

## 8. Construction & Game Objective (`SPEC-BLD`)

### `[SPEC-BLD-001]` Hold-and-Build Objective
* Chaque carte générée propose un objectif principal parmi :
  1. `OBJECTIVE_CAMP` : Établir un camp fortifié et allumer le feu central.
  2. `OBJECTIVE_PIROGUE` : Construire une embarcation côtière/fluviale en bordure d'eau navigable.
  3. `OBJECTIVE_AIRSHIP` : Assembler un ballon dirigeable sur un plateau d'altitude dégagé.
  4. `OBJECTIVE_SHELTER` : Bâtir un abri fortifié contre la montagne.
* **Victoire de carte** : Tenir la position pendant la durée de construction $T_{build}$, résister aux événements hostiles, puis évacuer par la structure terminée.

### `[SPEC-BLD-002]` Foundation Buildability Map
Une zone de dimensions $W_b \times H_b$ est déclarée `buildable` à l'ancrage $(x, y)$ ssi :
1. Pour toute tuile de la zone : $\text{walkable} = \text{true}$ et $\text{isWater} = \text{false}$.
2. Dénivelé max interne : $\max(h) - \min(h) \le 0.05$ (terrain plat).
3. Zéro obstacle solide (aucun arbre, rocher ou ruine dans l'emprise).
4. Connectivité garantie : il existe un chemin A* depuis la zone de spawn des héros jusqu'à la zone de construction.

### `[SPEC-BLD-003]` Real-Time Interactive Building Placement
* **Structure Catalogs**:
  * `STRUCTURE_CAMP` : $3 \times 3$ tuiles (Feu central, tentes).
  * `STRUCTURE_PIROGUE` : $2 \times 4$ tuiles (Nécessite au moins 2 tuiles en contact avec l'eau).
  * `STRUCTURE_AIRSHIP` : $4 \times 4$ tuiles (Nécessite un plateau d'altitude $h \ge 0.50$).
  * `STRUCTURE_PALISADE` : $1 \times 1$ tuile (Mur défensif bloquant les monstres et les héros).
* **Dynamic Grid Mutation**: Lors de la pose d'une structure, les tuiles occupées deviennent des obstacles solides, la matrice de franchissabilité $\text{walkable}$ et le champ de dégagement $\text{clearance}$ sont recalculés instantanément, forçant le pathfinding à contourner la construction.

### `[SPEC-BLD-004]` Footprint Validation Predicates
Pour valider l'emplacement d'une structure en $(x, y)$ :
1. **Campement ($3 \times 3$)** : Toutes les tuiles doivent être sèches ($\text{isWater} = \text{false}$), franchissables, avec un dénivelé interne $\le 0.08$.
2. **Cale & Pirogue ($2 \times 4$)** : Doit chevaucher le rivage : au minimum $2$ tuiles terrestres franchissables et $2$ tuiles d'eau navigable ($\text{isWater} = \text{true}$).
3. **Aéronef d'Évasion ($4 \times 4$)** : Toutes les tuiles doivent se situer sur un plateau d'altitude élevée ($h \ge 0.48$), sans falaise interne.
4. **Palissade Défensive ($1 \times 1$)** : Posable sur toute case sèche franchissable pour barricader un goulot d'étranglement (*choke point*).

### `[SPEC-BLD-005]` Hold-the-Line Phase & Map Transition
* Une fois le chantier d'évacuation posé, une phase chronométrée de défense de position s'enclenche ($T_{build} \in [20, 60]$ secondes).
* La structure possède des points de vie (PV). Les héros doivent sécuriser les goulots d'étranglement avec des palissades.
* À l'achèvement des travaux ($100\%$), le passage vers la carte suivante est déverrouillé, déclenchant le transfert continu vers le secteur géographique adjacent (`[SPEC-TRN-003]`).

---

## 9. Map Transitions & Continuity (`SPEC-TRN`)

### `[SPEC-TRN-001]` World Macro Graph
* Le monde global est découpé en secteurs sur une grille macro $(X_{chunk}, Y_{chunk}) \in \mathbb{Z}^2$.
* La seed d'un secteur est dérivée déterministement :
  $$\text{Seed}(X, Y) = \text{Hash32}(\text{GlobalSeed} \oplus (X \times 73856093) \oplus (Y \times 19349663))$$

### `[SPEC-TRN-002]` Boundary Border Stitching
* Lorsqu'un joueur termine une carte en sortant par la bordure **Est** en $(53, y)$ :
  * La carte suivante générée est le secteur adjacent $(X+1, Y)$.
  * La bordure **Ouest** $(0, y)$ de la nouvelle carte hérite strictement des altitudes $h(53, y)$ et des états de rivière de la carte précédente.
  * Une fonction de transition d'Hermite $S(t) = 3t^2 - 2t^3$ applique un fondu sur une marge de 5 colonnes ($x \in [0, 4]$) pour garantir la continuité géologique absolue.

### `[SPEC-TRN-003]` Exit-to-Entry Spawn Handoff
* Lorsque le héros franchit la sortie $(53, y_{exit})$ d'une carte :
  * Sur la carte suivante $(X+1, Y)$, le point d'apparition initial du héros est automatiquement fixé à $(1, y_{exit})$.
  * Le biome dominant et l'altitude locale sont conservés à l'identique pour assurer une fluidité narrative et sensorielle parfaite.

---

## 10. 3D Rendering & Visual Styling (`SPEC-RND`)

### `[SPEC-RND-001]` Diorama Cutout & Geological Slice
* La carte 3D est rendue comme un diorama flottant dans le vide.
* Les 4 bordures extérieures descendent verticalement vers un socle de roche profonde sombre, donnant l'effet d'une maquette de terrain de jeu taillée dans la roche.

### `[SPEC-RND-002]` Zelda BotW / Warcraft III Palette
* **Shading** : Toon/Cel-shading avec rampe de luminance à 3 niveaux discrets (Ombre, Neutre, Haute lumière).
* **Color Schemes** :
  * Plaines : Vert prairie vif `#5fa338`, chemins terre battue `#c29b62`.
  * Eau : Turquoise cristalline `#2ab5b5` avec ligne d'écume blanche en bordure.
  * Roche / Falaise : Gris ardoise chaleureux `#6d6978` avec arêtes claires.
  * Végétation : Arbres volumétriques stylisés low-poly avec feuillage touffu et dégradé zénithal.

### `[SPEC-RND-003]` Zelda BotW Cel-Shading & 3-Band Toon Lighting
* **Statut** : **validé** par le propriétaire le 22/12/2026 (jalon A1, `tools/probes/reports/a1-shaders/`) ; partie du **rendu par défaut** (`[SPEC-RND-005]`). L'éclairage de Babylon (hémisphérique + soleil) reste l'ancien rendu, accessible pour comparer.
* **Luminance Quantization**: Le calcul d'éclairement Lambertien $N \cdot L$ est discrétisé en 3 échelons francs :
  $$I_{toon} = \begin{cases} 
  1.00 & \text{si } N \cdot L > 0.50 \text{ (Haute lumière)} \\
  0.72 & \text{si } 0.15 \le N \cdot L \le 0.50 \text{ (Teinte moyenne)} \\
  0.45 & \text{si } N \cdot L < 0.15 \text{ (Ombre franche)}
  \end{cases}$$
  * $L$ = direction vers le soleil fixe, $(1, 2, 1)/\sqrt6$ (celle de la lumière `sunLight`, qui reste dans la scène) ; $N$ = normale monde du fragment (thin instances comprises).
  * Couleur = albédo × $I_{toon}$, l'albédo gardant couleurs de sommet, atlas et couleur diffuse du matériau. Elle **remplace** l'éclairage de Babylon (aucune addition) ; niveaux en gris neutre dans la maquette (teintes à décider).
  * Bords de bande anticrénelés sur une largeur de `fwidth(N·L)` : nets sur une face plane, adoucis sur les normales lissées.
  * Mesuré (essai de dérisquage) : sur une sphère blanche, 3 niveaux exactement (255, 184, 115 = 1,00 / 0,72 / 0,45) ; faces de thin instances tournées : albédo × bande attendue, écart 0.
  * Avec les cartes du plateau (`toon-cartes`), après le premier jugement du propriétaire (22/12/2026 : direction validée, défauts à corriger) : ombre portée cuite (`overlay.G`) en rampe $sh = \text{smoothstep}(0, 0{,}35, S - y)$ (une pièce basse ne laisse plus de liseré), adoucie par 5 lectures à $1{,}2$ texel ($0{,}8$ avant les retouches du 23/12/2026, qui laissaient des gradins), puis couleur $\leftarrow$ mix(couleur, min(couleur, albédo × bande basse), $0{,}6 \cdot sh$) (ombre éclaircie) ; **ombre du héros** : tache elliptique au sol décalée au sud-ouest, rayon $0{,}6$ tuile pour un héros de $2{,}5$ (proportionnel à sa taille : $0{,}53$ à $2{,}2$), sur les surfaces à moins de $0{,}9$ unité au-dessus de ses pieds (uniforme `hcHero`, 0 draw call) ; occlusion (`overlay.R`) appliquée **après** la quantification, à 60 % sur le terrain et 30 % sur le kit ; lumière ajoutée $= $ albédo × `boardLight.rgb` × smoothstep(0,35 ; 0,85 ; $n_y$) (pas de lueur sur les faces verticales) ; **bande basse du kit à 0,60** (pièces sombres moins noires côté caméra ; terrain : 0,45). Lumière ajoutée par famille (`LIGHT_LOOK`, retouches) : terrain gain 1 sur les faces tournées vers le haut ; kit gain 1,3, faces verticales à 60 % (une tente, un tonneau près d'un feu en sont teintés) ; le héros (hors du toon) reçoit en couleur émissive la lumière lue sous ses pieds (`BoardShading.lightAt`), × 0,4.
* **Fresnel Rim Light**: Les crêtes et arêtes supérieures bénéficient d'un liseré doré doux renforçant l'impression de diorama sous le soleil couchant. **Non implémenté** en A1.
* **Hors du toon en A1** : le héros (matériau PBR du glTF), les gabarits procéduraux du semis (filons, balise d'objectif), les bâtiments posés par le joueur et le ruban de chemin gardent l'éclairage de Babylon.

### `[SPEC-RND-005]` Voie de shader du plateau : greffon par famille, bibliothèque GLSL commune
* **Statut** : voie retenue par l'essai de dérisquage A1 (mesures dans `tools/probes/reports/a1-shaders/rapport.md`) ; rendu **validé** par le propriétaire le 22/12/2026 et **rendu par défaut** du jeu (`DEFAULT_BOARD_SHADING` = `toon-eau` : toon + ombres et lumière de carte + sol net + surface de l'eau et de la lave).
* **Greffon** `BoardShadingPlugin` (`src/renderer/board/board-plugin.ts`, `MaterialPluginBase`), un par matériau des familles **terrain** (`terrain_mat`) et **kit** (`kit_atlas`, `kit_fallback`) ; l'eau (A3, `[SPEC-WAT-003]`) est la troisième famille (`fluid_mat`), même greffon, même bibliothèque (défines `HC_BOARD_WATER`, et `HC_BOARD_FLUID_SURFACE` côté terrain ; uniforme `hcWaterP`, échantillonneur `hcFluidSampler`). Point d'accroche : `CUSTOM_FRAGMENT_BEFORE_FOG`, où la couleur est recalculée par `hcShade(baseColor.rgb * diffuseColor, normalW, vPositionW) + emissiveColor`. Actif, il coupe l'éclairage de Babylon sur le matériau (`disableLighting`) et force les normales. Le crochet `CUSTOMUSERLIGHTING` est **écarté** : appelé pour chaque lumière sans la distinguer, il quantifie aussi l'hémisphérique (6 niveaux et plus sur la sphère d'essai, image dépendante des lumières de Babylon).
* **Bibliothèque commune** (`src/renderer/board/board-glsl.ts`, un seul source, `ShaderStore.IncludesShadersStore["hcBoardLib"]`, incluse une fois par shader) — **interface gelée en A1** :
  * `hcBoardUV(posW)`, `hcToon3(ndl)`, `hcReadOverlay(uv)` → `{ ao, shadowHeight, path, shore }`, `hcCastShadow(o, y)`, `hcReadBoardLight(uv)`, `hcShade(albedo, n, posW)` ;
  * réservés, corps neutres : `hcGroundLayers(albedo, uv, posW, n)` (A2), `hcCloudShadow(posW, t)`, `hcLegibilityCap(legibility)`, `hcHeightFog(color, posW, cap)` (A4) ;
  * uniformes `vec4` du tampon du matériau : `hcSunDir`, `hcBoardXform`, `hcToonHi`, `hcToonMid`, `hcToonLo`, `hcToonThr`, `hcMapGains` (part d'occlusion, gain de lumière, bord d'ombre, plage d'ombre), `hcAtmos` (x temps de rendu ; y, z, w réservés A4), `hcShadowP` (force et flou de l'ombre), `hcHero` (ombre du héros), ces deux derniers ajoutés avec les corrections du 22/12/2026 ;
  * échantillonneurs : `hcOverlaySampler`, `hcBoardLightSampler` ; noms réservés : `hcSurfaceSampler` (A2), `hcGroundStateSampler` (A5).
* **Cartes en textures** (`board-textures.ts`) : les quatre cartes de `[SPEC-BRD-001]` en `RawTexture` RGBA8 sans mipmaps, bord recopié, téléversées sans retournement ; bilinéaire sauf `surface` (au plus proche : indices de couche). Créées une fois par carte (réutilisées à taille égale), recalculées et téléversées **par rectangle sale** (`updateBoardMaps`, `texSubImage2D`) après la pose d'un bâtiment ; `boardLight` renvoyée en entier quand une des poses changées porte une lumière (`emitsLight`), ou quand l'appelant ne dit pas lesquelles ont changé (`BoardShading.placementsChanged(rect, changed?)`, témoin `board-shading.test.ts`). 599 040 octets sur 72×40. Calculées seulement à la première demande d'un niveau qui les lit.
* **Monde → texture** (`board-uv.ts`) : $u = x_w/(\text{CELL} \cdot W) + 1/2$, $v = -z_w/(\text{CELL} \cdot H) + 1/2$ ; le centre de la tuile $(g_x, g_y)$ tombe au centre de son bloc de texels, nord ($g_y = 0$) à $v = 0$. Vérifié par test et par capture (masque de chemin peint à l'écran : 92 à 94 % des tuiles de chemin retrouvées, contre 6 à 49 % sous les hypothèses de miroir).
* **Défaut et comparaison** : sans paramètre, la scène (`DioramaScene`, jeu et outils) se construit en `toon-eau`. Paramètre d'URL `toon` pour les autres états : `0` ou `actuel` l'ancien rendu (couleurs de sommet, éclairage de Babylon), `1` toon, `2` toon + cartes, `controle` toon + cartes + masque de chemin en couleur, `3` / `4` sol net de `[SPEC-TEX-002]` sans surface d'eau, `5` l'état par défaut ; même choix dans « Éclairage du plateau » du panneau de débogage. En `actuel` demandé dès le chargement, aucun greffon n'est posé (rendu de l'ancien dépôt) ; allumé puis éteint, greffons inactifs.
* **Budgets mesurés** (6 graines) : 0 draw call ajouté ; textures par matériau 0 → 2 (terrain), 1 → 3 (kit) ; 14 programmes compilés dans les trois états.
* **Témoins** : `src/renderer/__tests__/board-shading.test.ts` (NullEngine) ; captures `tools/probes/a1-shaders.ts`.

### `[SPEC-RND-006]` Mode « temps figé » et captures de référence (REG-1)
* **Activation** : paramètre d'URL `fige=1` (`DioramaScene.configure({ frozenTime })`).
* **Horloge** (`src/renderer/render-clock.ts`) : pas d'image fixe de 1/60 s pour le déplacement et la caméra, quelle que soit la cadence réelle ; temps de rendu des shaders (`hcAtmos.x`) bloqué à 0 ; animations du héros à pas nul tant qu'il ne bouge pas (repos à la phase 0) ; changement de vue sans glissement (vue atteinte à l'image suivante). Hors temps figé, pas mesuré borné à 0,1 s, comme avant.
* **Captures de référence** : 6 graines (s1, s3, s7, s10, s21, s42) × vue de jeu et vue entière, capturées en 1920×1080 puis **réduites par 3** (moyenne 3×3, 640×360, PNG RGB filtré : ≈ 2 Mo pour les 12, le dépôt étant public ; `--pleine` pour la pleine résolution), **rendu par défaut** (`toon-eau`, refaites le 22/12/2026 avec les finitions ; celles de l'ancien rendu, `reference/actuel/`, sont retirées du dépôt et se refont par `capture --etat actuel`), **relief organique**, interface HTML masquée, dans `tools/probes/reports/a1-shaders/reference/toon-eau/` ; script `tools/probes/a1-shaders-reference.ts capture | compare` (code 1 si plus de 0,01 % des pixels s'écartent de plus de 2 niveaux). Références valables pour le rendu logiciel de Chromium sans tête de la machine qui les a produites.
* **Limite** : après un déplacement, la pose de repos dépend du fondu atteint à l'arrêt (déterministe à suite de clics égale, pas encore témoigné).

### `[SPEC-RND-007]` Atmosphère affichée (jalon A4, partie rendu)
* **Statut** : **maquette, en attente de validation** (captures et mesures : `tools/probes/reports/a4-rendu/rapport.md`). **Défaut : midi clair**, qui redonne exactement le rendu validé ; rien d'autre ne s'affiche sans le demander.
* **Choix** (`src/renderer/board/atmosphere-render.ts`) : paramètre d'URL `atmo` et entrée « Atmosphère (maquette A4) » du panneau de débogage : `midi` (défaut), `pluie`, `brume`, `nuit` (états de référence du cœur, `[SPEC-ATM-003]`) ou `carte` (état dérivé de la carte, `atmosphereForMap`, comportement visé par le plan). L'état affiché est l'état choisi **borné par le masque de lisibilité de la carte** (`boundAtmosphere`, `[SPEC-ATM-005]`) : la brume de référence brute sort de LIS-1 sur toutes les cartes, la lisibilité prime. Paramètres : `atmosphereParams(état, reliefSpan(carte))`.
* **Uniformes** (greffon, `[SPEC-RND-005]`) : les bandes du toon (`hcToonHi`, `hcToonMid`, `hcToonLo`, bande basse du kit) et le gain de la carte de lumière (`hcMapGains.y`) sont **remplacés** par ceux du cœur, sur les trois familles (l'eau suit l'heure par sa bande haute et sa bande basse) ; s'ajoutent `hcFog`, `hcFogColor`, `hcCloud`, `hcWind` (empaquetage de `atmosphereUniforms` ; `hcCloud.w` = décalage du bruit tiré de la graine de l'état). Direction du soleil inchangée.
* **Défine `HC_BOARD_ATMOS`** : posé seulement si les cartes sont lues (sans masque, pas d'atmosphère) et si l'état porte brume ou nuages. Sans lui, les blocs réservés gardent leurs corps neutres d'A1 : texte du shader de midi clair (et de nuit claire) inchangé. Une première version sans ce défine changeait 1 à 5 pixels d'un niveau sur 4 images sur 12 (bords anticrénelés), de façon stable : arrondis du compilateur.
* **Lisibilité** : le masque du cœur (`legibilityBoard`, une fois par carte) **remplace `overlay.B`** dans la copie téléversée (portes à 255, réécrites dans un rectangle sale après une pose) ; aucune lecture de texture ajoutée. `hcLegibilityCap` est écrit à partir de `LEGIBILITY_ATTENUATION`, `PATH_LEVEL`, `KEY_LEVEL` (témoin : le corps GLSL évalué tel quel rend `legibilityAttenuation` sur les 256 octets). Il multiplie la brume et l'ombre de nuage, comme le modèle d'opacité du cœur.
* **Brume de hauteur** (`hcHeightFog`, sans texture) : opacité densité × clamp((plafond − y)/frange, 0, 1) × k ; plafond abaissé par endroits (jamais relevé) d'au plus 0,7 frange par un bruit lent qui dérive avec le vent. Les tranches du diorama et la jupe de l'eau en sont exclues. Lave : émissive, ni brume ni nuage.
* **Ombres de nuages** (`hcCloudShadow`, sans texture) : bruit de valeur à deux octaves en position monde projetée au sol le long du soleil, échelle 1/12, décalé par vent × t et par la graine ; la couverture règle la part à l'ombre (1 : voile uniforme). Combinée par max avec l'ombre portée, opacité = force du cœur (0,35 × couverture) × motif × k vers la bande basse. Temps figé : t = 0, motif fixe.
* **Hors du toon** : fond de scène et lumières de Babylon (héros, gabarits, bâtiments du joueur) mis à l'échelle canal par canal par ambiante / 0,45 et soleil / 0,55 (`sceneLook`) ; fond désaturé par la couverture, tiré vers la brume. Le héros prend la teinte de l'heure, **sans brume ni ombre de nuage** (contrat du cœur) ; la lumière des feux sous ses pieds suit le gain de l'heure.
* **Accentuation** (`[SPEC-ATM-007]`, maquette) : paramètre d'URL `accent=actuel|franc|fort` et entrée « Accentuation (maquette) » ; `pluie=averses|voile` et « Pluie : variante » ; états d'exploration `atmo=aube|crepuscule|orage|neige` (états dérivés des secteurs (0, 0) de s38, s96, s20, s108). Uniformes `hcAccent` (atténuations du masque, désaturation de l'eau, bancs) et `hcRain` (voile, sol mouillé, neige, variante) ; `hcFog.w` forme de la frange (quadratique dès `franc`). Sous `HC_BOARD_ATMOS` (posé aussi pour la nuit accentuée, les bancs, la pluie) : masque élargi au bord irrégulier (maximum du masque au point et en un point décalé d'au plus 0,6 tuile, **12ᵉ lecture** du terrain ; le masque ne peut que monter), bancs de brouillard (bruit à l'échelle de 11 tuiles qui dérive avec le vent), averses (4 averses en cloche, écart-type 13 % du plateau, tirées de la graine, qui dérivent avec le vent) ou voile des lointains (distance à la caméra, 25 → 85 unités), sol mouillé (albédo plus sombre et plus saturé), eau de nuit désaturée. Héros : lumière des feux à un gain de 1,2 au plus.
* **Transition au passage de carte** : 3 s (`TRANSITION_S`), rampe lisse, avancée du pas de l'horloge de rendu (1/60 s par image en temps figé) ; bandes du toon, gain, uniformes A4, fond et lumières de Babylon interpolés. Pas de transition pour la première carte ni pour un changement de choix.
* **Hors périmètre** : précipitations (A5) — la pluie se juge sur sa lumière, sa couverture, son voile et le sol mouillé ; lumière des feux sur l'eau ; neige au sol.
* **Témoins** : `src/renderer/__tests__/atmosphere-render.test.ts` (NullEngine) ; captures, LIS-3, LIS-4, COL-1 et budgets : `tools/probes/a4-rendu.ts`.

### `[SPEC-TEX-001]` Multi-Texture Ground Splatting & Triplanar Projection
* **Splatting Rules**: La surface du terrain échantillonne 5 textures de base selon l'usage topologique :
  1. *Herbe peinte BotW* : Plaines plates et clairières douces ($\text{slope} \le 0.08$).
  2. *Falaise rocheuse striée* : Pentes abruptes ($\text{slope} > 0.12$), projetée verticalement en coordonnées triplanaires pour éliminer tout étirement de texture sur les murs verticaux.
  3. *Terre battue / Gravier* : Couloirs HeroQuest et zones de circulation.
  4. *Sable & Galets mouillés* : Tuiles riveraines en contact avec l'eau.
  5. *Croûte de basalte & magma* : Zones d'impact et de failles volcaniques.
* **Étape 1 sans texture d'image** : voir `[SPEC-TEX-002]`. Les couches peintes et le triplanaire ci-dessus restent l'étape 2 du jalon A2 (non faite).

### `[SPEC-TEX-002]` Sol net sans texture d'image (relief continu)
* **Statut** : **validé** par le propriétaire le 22/12/2026, **mélanges de biomes** (pas la variante à biomes tranchés), avec les finitions décrites ci-dessous (`tools/probes/reports/rendu-finitions/rapport.md`) ; partie du rendu par défaut (`[SPEC-RND-005]`).
* **Couleur** : sur le dessus du terrain (normale non horizontale), la couleur interpolée entre sommets est remplacée par une reconstruction au pixel (`hcGroundSol`, `board-glsl.ts`) à partir d'une **palette par tuile** (`board_tiles`, W × H RGBA8 au plus proche, `ground-sol.ts`) : RVB = couleur de sommet du jeu (`dioramaGroundColor`, palette `[SPEC-RND-002]` inchangée), A = nature du sol (2 bits bas : 0 praticable, 1 falaise `isCliff`, 2 fluide) et distance du centre de la tuile à l'axe du chemin (6 bits hauts, pas de 1/16 tuile, saturée à 3,94). Quatre lectures `texelFetch` par pixel, aucune autre pour le sol. Les tuiles autour du point sont pondérées en bilinéaire puis par le poids cumulé de leur classe (même nature, couleur à moins de 0,06–0,14) élevé à la puissance 12 : dégradé bilinéaire dans une classe, limite nette entre classes (fondu < 0,2 tuile), sur la ligne de niveau 1/2 du champ bilinéaire (pas d'escalier), perturbée par un bruit lisse stable (±0,22 tuile, réseau tourné).
* **Limites travaillées** (finitions, demande du propriétaire « pas forcément lisses ») : un motif $P \in [-1, 1]$ sans lecture de texture déplace la limite. Poids d'une tuile $= w \cdot (K + a_K\,s_K P)^{12} \cdot (S/K + a_C\,s_C P)^{12}$, $K$ poids de sa nature, $S$ de sa classe, $s_K$ = +1 praticable / −1 falaise ou fluide, $s_C$ = signe de l'écart de sa couleur (axe fixe $(0{,}55 ; -0{,}55 ; 0{,}62)$) à celle des autres classes de la même nature (0 sans autre classe : rien ne bouge à l'intérieur d'une classe). Motifs essayés sur les mêmes cadrages : frange hachurée, péninsules et enclaves (bruit à deux octaves), grain (un point rond par cellule de 1/5 tuile, une cellule sur deux vide) ; **retenu** : péninsules + grain (`edgeMode` 4). Amplitudes : **0,75** sur une limite de biome (même nature), **0,06** sur une limite praticable / falaise. Écart mesuré du dessin aux tuiles réelles (praticable / falaise, s0…s29, 8×8 points par tuile, miroir TypeScript du shader) : voir le rapport ; témoin : écart < 1/3 de tuile et centre de chaque tuile de bord dessiné dans sa nature (`rendu-finitions.test.ts`).
* **Intérieur des zones** : grain (points ronds ±5 % de luminance) et touffes plus sombres (−6 %, bruit seuillé), luminance seule (la teinte ne bouge pas).
* **Teinte de couloir** : la règle des couleurs de sommet « 30 % de `PATH_WAY` sur toute tuile praticable hors salle » est retirée de la palette par tuile. **Chemins sur l'axe** (finitions) : les chemins 2×2 du squelette (`NavSkeletonBuilder`, recalculés par le rendu, ancres hors du masque `PATH | SPAWN` écartées) réduits à la ligne des centres de leurs empreintes, lissés (moyenne sur 5 ancres) ; un tronçon à moins de 3,5 tuiles d'un chemin déjà tracé n'est pas redessiné (raccordé au point tracé le plus proche). **Règle de dessin (retouches du 23/12/2026)** : l'itinéraire principal (départ → objectif, sorties) est peint franc ; les tronçons nouveaux des chemins vers les salles sont des chemins **secondaires**, peints plus étroits (× 0,85 de la demi-largeur) et plus pâles (× 0,7) ; bit 2 de l'alpha de la palette, distance sur 5 bits (pas de 1/8 tuile). Aucun chemin n'est retiré de la navigation ; témoin : chaque ancre de chaque chemin vers une salle reste à moins de 4 tuiles d'un tracé dessiné (6 graines). Peint là où la distance interpolée à l'axe est sous 0,75 tuile (environ 1,5 tuile de large) après un bruit de bord (±0,15) et le motif des limites ; `PATH_WAY` mêlé à 55 % au sol local, liseré de 8 %. **Points clés** (spawn, objectif et son liseré, ancre de chaque sortie ; uniformes `hcKey0…5`) : rectangles aux coins arrondis (presque des disques pour une ancre 2×2), bord découpé, `PATH_WAY` × 1,12, cernés. En terrasses, le masque `overlay.B` reste utilisé.
* **Variante `toon-sol-biomes`** (écartée par le propriétaire, gardée en mode de comparaison) : couleur de chaque tuile prise sur son biome dominant (`tile.biome`).
* **Falaises** (infranchissables), finitions puis retouches du 23/12/2026 : près du sol praticable, la luminance visée se décale pour s'en séparer — × 0,62 de celle du sol clair (falaise plus sombre que la prairie), × 1,55 + 0,04 de celle du sol sombre (falaise plus claire que le cratère, ramenée vers le gris), passage entre 0,26 et 0,40 de luminance du sol (`hcGroundX`) ; loin de tout sol praticable, couleur de la tuile ramenée vers une luminance de 0,30 (× 0,7 à × 1,8, teinte gardée : le basalte sombre s'éclaircit), **strates** (lignes de niveau de la cote, période 0,3 unité, plus 1,5 bande par unité du champ de falaise pour les fonds presque plats ; −30 %, plus marquées sur les pentes raides, `1 − n.y` de 0,08 à 0,35), **arête claire** (+60 %) sur le bord dont le sol praticable voisin est plus haut, **pied sombre** (−40 %) sur le bord dont il est plus bas (sens tiré de la pente du champ de falaise et de la normale), trait de limite −30 %.
* **Variation** : ±5 % de luminance, deux octaves de bruit de valeur sur des réseaux tournés (la grille ne se devine pas).
* **Eau et lave** : couleur de sommet gardée, fondue sur la part bilinéaire de fluide ; avec la surface de `[SPEC-WAT-003]` (`toon-eau`), lit et berge mouillée à la place.
* **Carte `surface`** : non lue à cette étape (ses couches ne portent ni les couleurs du jeu ni le sol météoritique ou volcanique ; écart expliqué au rapport).
* **Lisibilité mesurée** (6 graines, sol seul) : COL-1 vert en test pur (`ground-sol.test.ts`) ; LIS-3 **non tenu** : 84 à 88 % des paires praticable / falaise voisine ≥ 1,5 (63 à 67 % avant).
* **Budgets** : 0 draw call ajouté ; textures du terrain 2 → 3 ; +11 520 octets ; 11 lectures de texture par pixel du terrain (7 en toon + cartes), inchangé par les finitions (motifs, chemins, points clés, falaises : bruits et uniformes seulement).
* **Témoins** : `src/renderer/__tests__/ground-sol.test.ts`, `board-shading.test.ts` ; captures `tools/probes/a2-sol.ts`.

### `[SPEC-AST-001]` Modular GLTF Asset Pipeline
* **Model Formats**: Support natif des fichiers glTF 2.0 / GLB optimisés.
* **Fallback Invariant**: Si un fichier modèle 3D externe n'est pas encore téléchargé dans `/public/models/`, le moteur instancie automatiquement le gabarit procédural natif correspondant sans jamais interrompre le rendu.

### `[SPEC-RND-004]` Terraced Stepped Plateaus vs Continuous Relief
* Le moteur de rendu supporte deux modes d'extrusion du relief :
  1. **Mode Organique (BotW)** : Maillage triangulé lissé où l'altitude $Y = h(x, y) \cdot \text{heightScale}$ forme des collines douces et des pentes continues.
  2. **Mode Terrasses (Warcraft III / HeroQuest Tabletop)** : Discrétisation en $K$ paliers horizontaux ($K \in [4, 12]$) reliés par des falaises verticales ou biseautées, donnant l'impression de dalles de jeu superposées.
* **Défaut : relief organique** (décision du propriétaire du 22/12/2026), partout : `DEFAULT_SURFACE_OPTIONS.terraceMode = false` (cœur), jeu, outils de `tools/` qui construisent une scène. Les terrasses restent disponibles : interrupteur « Terrasses Warcraft III » du panneau, paramètre d'URL `relief=terrasses`, option `terraceMode: true` du générateur.
* **La carte générée dépend du mode** : l'habillage mesure le dénivelé sous chaque pose dans le mode de relief (`DressingSession`, refus `relief`) ; en organique il accepte davantage de poses (+0 à +20 sur s0…s11). Le jeu génère donc la carte pour le mode affiché, et changer de mode régénère la carte. À options égales, même carte : `GEN_VERSION` inchangé (6) ; seules les empreintes des options par défaut changent (`board-identity.test.ts`).
* **Assise des pièces du kit** (`pieceBaseY`) : terrasses, `footprintBaseY` ; organique, la plus basse surface sur 3×3 points de l'empreinte rentrés de $0{,}15$ tuile (la pièce ne flotte plus sur une pente : flottement au pire $0{,}18$ au lieu de $0{,}61$ ; enfoncement côté amont $0{,}23$ au 90ᵉ centile, $0{,}62$ au pire). À l'amplitude 4,75 (`GEN_VERSION` 9, `[SPEC-GEO-004]`), mesuré sur une grille 5×5 de l'empreinte, s0…s99 : enfoncement 0,31 au 90ᵉ centile, 1,15 au pire ; flottement 0,06 et 0,24.
* **Couleur d'une falaise en organique** : roche × `ORGANIC_CLIFF_TINT` ($0{,}9$) au lieu de $0{,}55$ (en organique, une falaise est une pente, non une paroi).

---

## 11. Cartes de données du plateau (`SPEC-BRD`)

### `[SPEC-BRD-001]` Module « plateau » : quatre cartes de données
* **Module** : `src/core/board/` (cœur pur, sans moteur ni rendu). `computeBoardMaps(map, { surface?, ambiance? })` renvoie `BoardMaps` : quatre `Uint8Array` RGBA8, rangés ligne par ligne (texel $(s_x, s_y)$ à l'octet $4(s_y W + s_x)$, $s_y = 0$ au nord comme les tuiles), aux résolutions dérivées de la carte : $4 \times$ la taille en tuiles pour `surface`, `overlay`, `groundState` (288×160 sur 72×40, 216×120 sur 54×30), $2 \times$ pour `boardLight` (144×80, 108×60). Les cartes ne sont pas stockées dans `GeneratedMap` : elles se recalculent à la demande. Centre du texel en coordonnées de tuile : $(s + 0{,}5)/4 - 0{,}5$. Contrat de la synthèse d'ambiance § 5.
* **`surface`** : R couche A, G couche B (indices de `GROUND_LAYER`, 8 couches : herbe, roche, terre battue, sable et galets, basalte, humus, vase, dallage ; le contrat en permet 16), B poids de A sur 255 (poids de B : 255 − B ; A est la plus lourde, B = A et poids 255 quand une seule couche compte), A variation. Poids par tuile (`tileLayerWeights`) : base des biomes (plaine → herbe, forêt → humus, hauts plateaux → moitié herbe, moitié roche, marais → vase), puis mélanges convexes : lave → basalte pur, lithologie volcanique → basalte 50 %, roche selon la pente (0 à 0,08, pure à 0,12 et sur falaise), lit de l'eau → sable (vase 35 % sous l'eau profonde), rive (8-voisine d'une eau) → sable 50 %, couloir hors salle → terre battue 40 %, sanctuaire → dallage 50 %, camp et spawn → terre battue 40 %. Par texel, interpolation bilinéaire des poids entre centres de tuiles, puis les deux couches les plus lourdes (égalité : plus petit indice). Variation : bruit de valeur au pas d'une tuile (75 %) et grain par texel (25 %), hachés avec un sel tiré dans le flux d'ambiance.
* **`overlay`** :
  * **Pièces fines** (retouches du 23/12/2026, `slimOccluder`) : un poteau, mât, pilier ou angle occulte le fût de 2×2 texels au centre de sa tuile, un mur, une clôture ou une palissade une bande de 2 texels le long de son axe ; les autres pièces leur tuile entière. Avant, le carré de la tuile entière dessinait une ombre et une occlusion en gradins décalées du pied ; témoin : ombre sur le texel au sud-ouest du fût d'au moins 90 % des poteaux.
  * R **occlusion ambiante** cuite : champ d'occultation par texel = dessus du terrain (`tileTopY` en terrasses, `surfaceY` en organique), porté au sommet des pièces : poses (cellules bloquantes seulement ; sommet = `pieceBaseY` − `sink` + `height`, `pieceBaseY` = `footprintBaseY` en terrasses, `[SPEC-RND-004]`) et semis (`legacyPropPoses` ; 2×2 texels centraux hors arbre ; hauteur × échelle). Arbres (poses et semis) : fût central de 2×2 texels à pleine hauteur, couronne de 8 texels (bords sans les coins) à 45 % (`FOLIAGE_RING`), coins libres ; 60 % de leur hauteur pour l'AO. 8 directions, 6 pas de 2 texels (3 tuiles), $occ = \sum_{dir} \min(1{,}5, \max(0, \max_{pas} (H_q - H_p)/d))$, $ao = \max(0{,}55, 1 - 0{,}5 \cdot occ / 12)$, octet $= 255 \cdot ao$.
  * G **hauteur d'ombre** : soleil fixe vers $(1, 2, 1)/\sqrt6$ (nord-est ; l'ombre tombe au sud-ouest), pente $\sqrt2$. Marche texel par texel en diagonale $(+1, -1)$, descente de 0,5 unité par pas : $S_p = \max_i (H_{p + i(1,-1)} - 0{,}5\,i)$ (arbres : 70 % de leur hauteur). Octet $= 255 \cdot S / 8$ (pas de 0,031 unité, borné à 255) ; **0 si $S_p - R_p < 0{,}05$** (rien ne fait d'ombre au texel), $R_p$ étant la cote réceptrice : le champ, sauf sous un feuillage où c'est le sol (ou une pièce pleine) — l'ombre d'un arbre part de son pied. Un point de cote $y$ est à l'ombre si $y < S$.
  * B **masque de chemin et de lisibilité**, monotone (juste en filtrage bilinéaire) : tuiles `RESERVED.PATH | SPAWN` suréchantillonnées, dilatées d'un texel, floutées par une boîte 3×3, sur 0…170 (`PATH_LEVEL`) ; 255 (`KEY_LEVEL`) sur les points clés : empreinte du spawn, objectif et son liseré (`RESERVED.OBJECTIVE`), ancre 2×2 de chaque sortie. Lecture : chemin $= \min(1, B/170)$ ; lisibilité 0 libre, 170 squelette, 255 point clé.
  * A **distance signée au rivage** : masque fluide par texel (eau, gué ou lave) ; distance euclidienne **exacte** (transformée de Felzenszwalb, entiers) du centre du texel au centre du texel le plus proche de l'autre nature ; octet $= 128 + \min(d, 127)$ dans le fluide, $128 - \min(d, 128)$ dehors ($d$ arrondi, en texels : 1 octet = 0,25 tuile, portée ±32 tuiles). Le rivage tombe à 128 entre deux texels voisins (129 / 127). Sans fluide : 0 partout.
* **`groundState`** : R usure, G humidité, B couverture (neige ou cendre), A brûlure. Neutre (zéros) à la génération ; la couche de règle L1 reste vide.
* **`boardLight`** : R, G, B lumière ajoutée, A libre (0). Sources fixes (`boardLightSources`) : chaque tuile de lave, couleur `LAVA_GLOW` (#e04b16), rayon 2 tuiles et intensité 0,6 **provisoires** ; puis chaque pose d'une pièce lumineuse du kit, au centre de son empreinte : le manifeste (`PieceDef.light`, étiquette `light`, source `tools/kit/pieces.mjs`, `LIGHTS`) donne couleur, rayon et intensité — `gen.campfire` #ff9a3c, 2,5 tuiles, 0,45 ; `dgn.torch.lit` #ffae4a, 1,6, 0,30 ; `hlw.lantern.standing` et `gen.gatepost.fence` (lanterne sur potence) #ffd27a, 1,4, 0,25 : réglages **prudents**, à juger sur capture. Contribution $I (1 - d^2/R^2)^2$, sommée puis bornée à 255. Mesuré sur s0…s29 : 5,0 sources du kit par carte en moyenne (2 à 8), plus 4,4 tuiles de lave (0 à 24) ; aucune torche posée.
* **Recalcul partiel (OMB-1)** : `updateBoardMaps(maps, mapAprès, rectTuiles)` après l'ajout ou le retrait d'une pose (ou d'un prop de semis) couvrant `rectTuiles` : reconstruit le champ d'occultation, puis recalcule `surface`, l'AO et l'ombre dans le rectangle sale (`dirtyTexelRect` : 12 texels autour pour l'AO ; vers l'ouest et le sud, $\lceil 2 \cdot \Delta H \rceil + 1$ texels pour l'ombre, $\Delta H$ = écart max − min du champ avant et après), renvoyé pour la mise à jour de la texture. Résultat octet pour octet égal à `computeBoardMaps(mapAprès)`. Rivage, chemin et état du sol ne dépendent pas des poses ; `boardLight`, qui en dépend depuis les pièces lumineuses du kit, est réécrite en entier (144×80 texels) : le rendu la renvoie au GPU quand la pose ajoutée ou retirée porte une lumière (`emitsLight`).
* **Deux flux aléatoires (DET-2)** : `src/core/math/streams.ts` ; `RandomStream` de genre `simulation` ou `ambiance`, sous-graines `<graine>:simulation` et `<graine>:ambiance`. Le module tire un seul sel dans le flux `ambiance` de `<graine>:<chunkX>,<chunkY>` (ou du flux passé en option) et refuse un flux `simulation`. Le générateur de carte garde ses flux propres.
* **Invariants** : le module ne modifie jamais la carte (NAV-1) ; mêmes octets pour une même graine (DET-1).
* **Témoins** (`src/core/__tests__/board-maps.test.ts`, s0…s19) : contrat (résolutions sur 72×40 et 54×30, `groundState` neutre, lumière de lave) ; DET-1 (s0…s7 régénérées ; 200 graines dans la sonde) ; NAV-1 (empreinte `walkable`, `clearance`, poses, occupation et somme de contrôle de la carte) ; DET-2 et sa mutation (tirer dans le flux de simulation), garde du genre de flux, flux d'ambiance confiné à la variation ; WAT-2 (calcul naïf sur 20 graines, écart ≤ 1 texel, observé 0 ; transformée contre recherche exhaustive sur grilles aléatoires) ; SOL-1 (poids de somme 1 par tuile, texels décodés, 16 texels ≥ 170 sur chaque tuile `PATH`) ; lumières du kit (manifeste étiqueté ; `boardLight` non noire autour d'un feu de camp, mutation sans les poses ; retrait d'un feu : recalcul partiel = calcul complet, lumière comprise) ; OMB-1 (retrait de la pose la plus haute, ajout d'une tour, ombre longue sur dénivelé creusé) et ses mutations (retrait sans recalcul, recalcul limité à l'empreinte, recalcul sans la portée de l'ombre). Sonde : `npx vite-node tools/probes/a1-plateau.ts images | det | mesure` (rapport `tools/probes/reports/a1-plateau/`).

---

## 12. Atmosphère (`SPEC-ATM`)

Jalon A4 du plan d'ambiance, partie cœur : couche L2 (`PLAN-AMBIANCE.md`, § 4.2). Module `src/core/atmosphere/` (cœur pur, sans moteur ni rendu). **Aucun effet de jeu** : rien n'y lit ni n'écrit un coût de déplacement, une ligne de vue, `walkable`, `clearance`, les poses ou l'état de règle L1, qui reste vide. Sonde : `npx vite-node tools/probes/a4-atmosphere.ts mesure` (rapport `tools/probes/reports/a4-atmosphere/rapport.md`).

### `[SPEC-ATM-001]` État d'atmosphère : 12 octets
* `AtmosphereState`, entiers ; `encodeAtmosphere` / `decodeAtmosphere` (aller-retour exact ; le décodage refuse une autre longueur, une autre version, un champ hors domaine).

  | octet | champ | domaine | sens |
  |---|---|---|---|
  | 0 | `hour` | 0..95 | heure de la carte en quarts d'heure ; **fixe pendant la carte** (D5) |
  | 1 | `weather` | 0..5 | étiquette : 0 clair, 1 nuageux, 2 pluie, 3 orage, 4 brume, 5 neige (6 cendre et 7 pollen réservés, non dérivés) |
  | 2 | `precipitation` | 0..255 | intensité de la pluie ou de la neige |
  | 3 | `windDir` | 0..255 | direction vers laquelle souffle le vent, $2\pi \cdot d / 256$ dans le repère des tuiles (0 est, 64 sud, 128 ouest, 192 nord) |
  | 4 | `windForce` | 0..255 | force du vent |
  | 5 | `cloudCover` | 0..255 | couverture nuageuse |
  | 6 | `fogDensity` | 0..255 | opacité maximale de la brume de hauteur |
  | 7 | `fogHeight` | 0..255 | plafond de la brume en fraction du relief de la carte (min → max du dessus des tuiles) |
  | 8 | version | `ATMOSPHERE_FORMAT` = 1 | format |
  | 9–11 | `seed` | 24 bits, petit-boutiste | graine du bruit des nuages, des rafales et des particules |

* **Ce qu'il faut pour que deux téléviseurs affichent la même chose** : la carte (L0 : graine, secteur, `GEN_VERSION`), les 12 octets, et le temps écoulé depuis l'entrée sur la carte (horloge partagée, pour le défilement des nuages et les rafales). Les 12 octets suffisent : 8 portent l'état, 1 la version, 3 la graine. Le cataclysme n'y figure pas (il est dans L0) ; la cendre du volcan est un effet local du jalon A5, pas une météo de carte.

### `[SPEC-ATM-002]` Dérivation et transmission
* `deriveAtmosphere({ seed, chunkX, chunkY, biomes })` : fonction pure de la graine du monde, du secteur ([SPEC-TRN-001]) et des parts de biomes de la carte (`atmosphereContext(map)`). Champs lisses posés sur la grille des secteurs : bruit de valeur à interpolation d'Hermite, mailles de 4 à 8 secteurs (`FIELD_SPACING`), valeurs des nœuds tirées dans des flux **`ambiance`** (`<graine>:atmo:<champ>:i,j`, `<graine>:atmo:monde`, `<graine>:<X>,<Y>:atmo` pour `seed`) ; un flux de simulation est refusé (`requireStream`, DET-2). Arithmétique sans trigonométrie : mêmes octets sous Node et sur le téléviseur.
  * heure $= h_0 + 1{,}25 X + 0{,}75 Y + 4 (n - 0{,}5)$ modulo 24, $h_0$ tiré par monde : l'heure avance en allant vers l'est et le sud ;
  * humidité $w = 0{,}5 + 1{,}2 (n - 0{,}5) + 0{,}04\,\text{marais} - 0{,}02\,\text{hauts plateaux}$ ; couverture $(w - 0{,}2)/0{,}6$ ; précipitations $(w - 0{,}6)/0{,}5$ ; neige quand un champ froid, abaissé par les hauts plateaux, passe sous 0,1 ;
  * vent : force $0{,}15 + 0{,}6 n + 0{,}3\,\text{précip.}$ ; direction : base tirée par monde ± 56 crans ;
  * brume : bruit, propension horaire (aube forte, nuit moyenne, après-midi nulle), marais, humidité, moins le vent ; plafond plus haut à l'aube ;
  * étiquette (`weatherOf`) : précipitations ≥ 0,1 → neige si froid, orage si précipitations ≥ 0,5 et vent ≥ 0,65, sinon pluie ; sinon brume ≥ 0,3 ; sinon nuageux si couverture ≥ 0,5 ; sinon clair.
* **Transmission** : l'état de la carte d'arrivée est `atmosphereForMap(carte).state` (dérivé, puis borné par le masque, [SPEC-ATM-005]) ; ses 12 octets entrent dans le message de passage ([SPEC-TRN-003]) et le rendu interpole depuis l'état précédent. **L'état ne dépend pas du chemin** : revenir sur une carte redonne son heure et son temps. La carte d'un secteur n'en dépend pas non plus (le raccord de `main.ts` porte sur une copie des altitudes).
* **Plafonds entre deux cartes voisines** (`TRANSITION_LIMITS`, état brut, quelles que soient les parts de biomes) : heure ≤ 3 h, direction du vent ≤ 32 crans (45°), couverture ≤ 128, précipitations ≤ 150, force du vent ≤ 104 (par construction, pente des champs) ; densité de brume ≤ 128 (mesuré, 79 au pire sur 5 000 paires adverses). Jamais clair ↔ orage (seuils d'humidité 0,5 et 0,85, pente 0,285 par pas). Le masque de lisibilité peut ensuite réduire brume et nuages d'une carte à l'autre : la lisibilité prime sur la continuité.

### `[SPEC-ATM-003]` États de référence
* `REFERENCE_ATMOSPHERES` (`reference.ts`), états bruts nommés, chacun égal à l'état dérivé d'un secteur (0, 0) du jeu (`REFERENCE_POINTS`) : **midi** (s90, 12 h 30, clair), **pluie** (s82, 9 h 15, intensité 0,58, couvert), **brume** (s37, 6 h 45, densité 0,49, plafond à 65 % du relief), **nuit** (s106, 0 h 15, clair). Ce sont les quatre états des captures LIS-3 et LIS-4.

### `[SPEC-ATM-004]` Paramètres de rendu
* `atmosphereParams(state, reliefSpan(map))` : nombres prêts à devenir des uniformes (`atmosphereUniforms` en propose l'empaquetage en `vec4`). Rampes horaires (`ramps.ts`) : 10 heures clés, interpolation linéaire circulaire.
* **Remplacent** des valeurs actuelles : bandes du toon, bande $= $ ambiante $+$ soleil $\times t$ avec $t = 1$, $0{,}49$, $0$ (`hcToonHi`, `hcToonMid`, `hcToonLo` ; kit : ambiante × 0,6/0,45) ; gain de la carte de lumière `lightGain` (`hcMapGains.y`) : 1,0 de 10 h à 14 h, 1,5 à l'aube et au crépuscule, 2,2 la nuit. **À midi, ciel clair, on retombe exactement sur 1,00 / 0,72 / 0,45, kit 0,60, gain 1** (témoin). Le soleil **garde sa direction** $(1, 2, 1)/\sqrt6$ (ombres cuites) ; seules sa couleur et sa force suivent l'heure ; nuages et pluie l'atténuent ($\times (1 - 0{,}45\,c)(1 - 0{,}25\,p)$).
* **S'ajoutent** : brume de hauteur (couleur, densité, plafond et frange en Y monde : opacité $d \cdot \text{clamp}((Y_p - y)/e, 0, 1)$, frange $e$ = 15 % du relief) ; ombres de nuages (échelle 1/12 par unité monde, couverture, force $0{,}35\,c$, vitesse = vent × $(0{,}3 + 1{,}2 f)$ unités/s) ; précipitations (nature, intensité, opacité moyenne 0,06 pluie / 0,08 neige à intensité pleine, jusqu'à 2 400 quads) ; vent ([SPEC-ATM-006]) ; masque de lisibilité ([SPEC-ATM-005]).
* Rampes : saturation ≤ 0,35 (L5) ; bande haute ≥ 60 % de celle de midi à toute heure (L6, mesuré 0,649). Réglages de départ, à juger sur capture.

### `[SPEC-ATM-005]` Lisibilité (LIS-1, LIS-2) et masque
* **Masque** (`legibilityBoard(map, maps)`, résolution de `overlay`, 4×4 par tuile) : `overlay.B` (0 libre, 170 squelette, 255 point clé), porté à 255 sur les **portes**. Aucune donnée ne désigne les portes ; proposition sans changer la génération (`doorTiles`) : cellules d'embouchure de couloir (`Corridor.mouths`) que traverse le squelette (`RESERVED.PATH`), et tuiles praticables au contact d'un poteau de porte posé (étiquette `gate-post`). Le rendu doit lire ce masque à la place de `overlay.B` (ou `overlay.B` l'intégrer plus tard).
* **Opacité au-dessus d'un point** (`opacityAt`, `opacityField`) : $a = 1 - (1 - k\,a_b(y))(1 - k\,a_n)(1 - a_p)$, $a_b$ brume à la cote du sol, $a_n$ ombre de nuage prise au pire (force), $a_p$ opacité des précipitations ; $k$ atténuation du masque, linéaire : 1 à 0, 0,5 à 170, 0,15 à 255. Les shaders appliquent la même atténuation (`hcLegibilityCap`).
* **Seuils** (`checkLegibility`) : LIS-1, au-dessus de tout texel des tuiles du squelette (`RESERVED.PATH | SPAWN`) ≤ 0,25 ; LIS-2, au-dessus d'un point clé (masque 255 : spawn, objectif et liseré, ancre des sorties, portes) ≤ 0,10 ; au-dessus d'un héros ≤ 0,10 : le héros n'est ni embrumé ni ombré par les nuages (matériau sans greffon), seules les précipitations passent devant lui.
* **L'atmosphère cède devant le jeu** (`boundAtmosphere`) : précipitations écrêtées à l'opacité 0,10, puis densité de brume et couverture nuageuse réduites d'un même facteur (dichotomie, arrondi par défaut) jusqu'au plus grand état qui tient les deux seuils. L'étiquette ne change pas. Mesuré sur s0…s199 : état dérivé réduit sur 34 cartes (facteur médian 0,79, minimum 0,39), aucune précipitation écrêtée ; après le masque, squelette 0,147 en médiane et 0,250 au pire, point clé 0,045 et 0,100 ; brume de référence hors seuils brute sur 200 cartes sur 200, dans les seuils après le masque. Coût mesuré sous Node, deux passes sur machine chargée : 5 à 14 ms pour le masque et les cotes (une fois par carte), 1,6 à 5 ms pour borner l'état, 0,1 à 0,3 ms pour la dérivation, 0,3 à 1 µs pour les paramètres (les cartes de plateau : 34 à 96 ms).

### `[SPEC-ATM-006]` Vent
* Global : `windVector(state)` (repère des tuiles), force `windForce / 255` ; rafales `gustFactor(state, t)` dans $[1 - 0{,}35 f, 1 + 0{,}35 f]$, bruit de valeur de période 3 s tiré de `seed` : même rafale sur deux téléviseurs à la même horloge.
* Local : `windExposure(map, state)`, un octet par tuile : abri = pente maximale du relief en amont du vent sur 6 tuiles, rapportée à 0,6 ; exposition $= (1 - \text{abri})(0{,}2 + 0{,}8\,\text{hauteur relative})$ ; force locale $f (0{,}4 + 0{,}6\,e/255)$. Pour la végétation qui ploie (A5) et le fond sonore du vent (A6).

### `[SPEC-ATM-007]` Accentuation (maquette, en attente de validation)
* **Statut** : maquette du 23/12/2026, demandée par le propriétaire (« atmosphère pas assez prononcée »). Défaut : **`actuel`** (réglages d'A4, paramètres identiques au paramètre près, témoin). Rapport : `tools/probes/reports/a4-accentuation/rapport.md`.
* `atmosphereParams(state, relief, accent)`, `checkAtmosphere` / `boundAtmosphere(state, board, accent)`, `atmosphereForMap(map, { accent })` ; niveaux `ACCENT` (`params.ts`) : `actuel`, `franc`, `fort`. Les rampes gagnent une part de nuit (`night`, 1 de 21 h 30 à 4 h 30, 0,7 à 19 h 30, 0,3 à 6 h, 0,15 à 18 h, 0 de jour).
  * **Nuit** : soleil et ambiante × 0,55 (franc) / 0,38 (fort) en pleine nuit, ambiante ramenée vers son gris de 55 % / 70 %, gain des lumières de la carte × 1,35 / 1,7, eau désaturée de 45 % / 60 % (rendu).
  * **Brume** : densité × 1,6 / 2,2 (plafond 0,95), frange × 1,8 / 2,2, bancs de brouillard d'opacité 0,3 / 0,55 (à l'aube et dans un état brumeux), nuages × 1,45 / 1,8.
  * **Pluie** : soleil atténué par la couverture × 1,35 / 1,6 ; voile (pluie ou neige) 0,45 / 0,65 × intensité × couverture ; sol mouillé 0,45 / 0,6 × intensité.
  * **Lisibilité** : atténuation du masque sur le squelette 0,5 → **0,2 / 0,12**, sur un point clé 0,15 → **0,08 / 0,06** (pour densifier hors chemin sans dépasser LIS-1 et LIS-2) ; le modèle d'opacité compte aussi les bancs et le voile (`opacityAt`). **LIS-1 (0,25) et LIS-2 (0,10) inchangés**, tenus aux deux niveaux après le masque (6 graines × 4 états, témoin).
* **L6 (bande haute ≥ 60 % de midi)** : vaut pour `actuel` ; **propositions, en attente de décision** : ≥ 35 % (franc, mesuré 36,5 %) et ≥ 25 % (fort, 25,4 %). Témoin de ce qui doit rester trouvable la nuit, sur captures : `tools/probes/a4-rendu.ts nuit` (héros, chemin, points clés, rive).
* La transmission de carte à carte ne change pas : les 12 octets restent ceux de l'état ; l'état borné dépend du niveau (rendu local au téléviseur).

### Invariants et témoins
* `src/core/__tests__/atmosphere.test.ts` : aller-retour des 12 octets (2 000 états, bornes, octets de référence) et refus des encodages invalides ; **DET-2** (carte et flux de simulation identiques avec et sans atmosphère ; **mutation** : un tirage dans le flux de simulation fait échouer le témoin ; garde du genre de flux) ; **NAV-1** (empreinte et somme de contrôle de la carte) ; transmission (marche de 20 cartes générées, indépendance du chemin, 2 000 paires adverses ; mutation : saut de 6 h ou clair → orage signalé) ; états de référence atteignables ; **LIS-1 / LIS-2 sur 6 graines (s1, s3, s7, s10, s21, s42) × 4 états** après le masque, état dérivé de chaque carte ; masque nécessaire (brume brute hors seuils) et non vide (brume bornée à plus de 90 % du seuil) ; **mutation : brume doublée → LIS-1 échoue** sur les 6 graines ; portes au niveau 255 ; compatibilité du toon à midi ; L5, L6 ; vent (rafales, abri sous une crête).
* Sonde, 200 graines : LIS-1 et LIS-2 sur l'état dérivé et sur les quatre états de référence, NAV-1, transitions (5 000 paires et marche réelle de 20 cartes), répartition heure × météo, temps de calcul. Répartition mesurée sur s0…s199 (secteur 0, 0) : 89 clair, 17 nuageux, 40 pluie, 11 orage, 22 brume, 21 neige ; 58 cartes de nuit, 27 d'aube, 78 de jour, 37 de crépuscule ; les 24 heures représentées.

## 13. Son d'ambiance (`SPEC-SND`)

Jalon A6 du plan d'ambiance, partie cœur. Module `src/core/ambiance/` (cœur pur, sans moteur, sans DOM, sans Web Audio) : il **décide** ce qui sonne ; le client audio (graphe Web Audio, à venir) le **joue**. Aucun fichier son n'est livré : les sons sont des identifiants logiques. **Aucun effet de jeu** : rien n'y lit ni n'écrit un coût de déplacement, `walkable`, `clearance`, les poses ou l'état de règle L1. Sonde : `npx vite-node tools/probes/a6-emetteurs.ts [--n 200]` (rapport `tools/probes/reports/a6-emetteurs/rapport.md`). Coordonnées : en tuiles, centre d'une tuile aux entiers (comme `boardLightSources`) ; l'écoute d'un héros d'ancre $(a_x, a_y)$ est en $(a_x + 0{,}5, a_y + 0{,}5)$.

### `[SPEC-SND-001]` Émetteurs d'une carte
* `mapEmitters(carte, { atmosphere?, radiusScale? })` → `EmitterList` : liste **déterministe** de `SoundEmitter` (`id` `<genre>:<rang>`, `kind`, `layer` `bed | loop | scatter`, `shape` `point | line | area | global`, `sound` logique, `points` d'écoute, `extent`, `refs`, `radius` en tuiles, `level` 0..1, `priority` entière, `size` = sources réunies) et le compte brut par genre. État par défaut : `deriveAtmosphere(atmosphereContext(carte))` ; seuls vent et pluie y sont lus. Ordre : genres dans l'ordre de `KIND_RULES`, puis ordre de découverte (tuiles ligne par ligne, poses dans l'ordre de pose, rivières dans l'ordre du tracé). Aucun tirage.
* **Genres** (`KIND_RULES` : son, rayon, niveau, priorité ; propositions à juger à l'écoute) :

  | genre | ce qui le justifie | rayon | priorité |
  |---|---|---:|---:|
  | `bed` | biome dominant (part ≥ 15 %, 2 au plus) ; référence : une tuile du biome | global | 10 |
  | `wind` | exposition au vent (`windExposure`, `[SPEC-ATM-006]`) ; référence : la tuile la plus exposée | global | 9 |
  | `rain` | état d'atmosphère en pluie ou orage ; référence : le champ `precipitation` | global | 9 |
  | `cataclysm` | centre du cataclysme (son selon son type) | rayon + 6, ≥ 16 | 8 |
  | `rapids` | rivière dont la surface chute d'au moins 0,04 vers la tuile suivante du tracé | 12 | 8 |
  | `fire` | pose `gen.campfire` | 9 | 7 |
  | `lava` | nappe de lave (8-connexe) | 10 | 7 |
  | `river` | tronçon de rivière | 9 | 6 |
  | `mouth` | dernière tuile d'une rivière qui se jette dans un lac ou une rivière | 9 | 6 |
  | `brazier` | `gen.gatepost.palisade` | 6 | 5 |
  | `lake` | étendue d'eau hors rivière (lac, nappe) ; points sur la rive | 8 | 5 |
  | `torch` | `dgn.torch.lit` | 5 | 4 |
  | `leaves` | lisière : tuile sèche de biome forêt, 4-voisine d'une tuile qui ne l'est pas | 7 | 3 |
  | `well`, `shrine` | `gen.well` ; `hlw.shrine`, `gen.altar`, `gen.stele`, prop `RUNIC_ALTAR` | 5, 6 | 3 |
  | `reeds`, `cloth` | prop `REEDS` ; bannières, tentes, mâts de porte | 5, 6 | 2 |
  | `lantern` | `hlw.lantern.standing`, `gen.gatepost.fence` | 4 | 1 |
  | `grove` (ponctuels) | bosquet : ≥ 5 arbres (semis `TREE_*` et pièces d'arbre) liés à 2 tuiles | 12 | 0 |

  Les pièces qui sonnent sont nommées dans `PIECE_SOUNDS` et `TREE_PIECES` (identifiants du manifeste du kit, témoin) ; le manifeste n'est pas modifié.
* **SND-1** : chaque émetteur a au moins une référence ; une référence est une tuile de la carte, une pose existante (`map.placements[index]`, même pièce), ou, pour le seul lit de pluie, le champ `precipitation` de l'état (`checkEmitters` rend les erreurs). Chaque point d'écoute est le centre d'une tuile ou d'une pose du groupe (médoïde).

### `[SPEC-SND-002]` Regroupement
* Une voix par objet, pas par tuile (`GROUPING`) : rivière découpée en **tronçons de 12 tuiles** du tracé (un point d'écoute toutes les 4 tuiles et à la dernière), rapides voisins (3 tuiles du tracé) réunis ; **un émetteur par lac**, par nappe de lave, par roselière et par bosquet (liaison de Tchebychev 2), par lisière (8-connexe, 4 tuiles au moins) ; pièces de même genre réunies à 3 tuiles (toiles : 5). Les surfaces et lignes reçoivent plusieurs points (sous-groupes de 5 tuiles) ; la voix est placée au point le plus proche de l'écoute (`nearestPoint`). Niveau d'un groupe de $n$ sources : $\text{base} \cdot (0{,}5 + 0{,}5 \min(1, \sqrt{n / n_{\text{plein}}}))$.
* Mesuré sur s0…s199 (72×40, lacs, état dérivé) : **390 sources brutes localisées par carte en moyenne (590 au plus), 41,7 émetteurs localisés après regroupement (p95 51, max 57)**, plus 3,3 lits (biomes, vent, pluie) : 45 émetteurs au total (60 au plus). `mapEmitters` : 1,4 ms en moyenne, `footGround` 2 ms (sous Node, machine partagée).

### `[SPEC-SND-003]` Politique de voix
* `VoicePolicy(voiceOptions(palier))`, `update(t, demandes)` → `VoiceFrame` (voix avec phase `in | on | out | steal`, enveloppe `env`, gain joué `env × gain` ; démarrées, éteintes, mises en sortie, en attente). Demande : `{ key, cls: gameplay | footstep | ambiance, priority, gain, sound }`. Une demande d'ambiance par lit et boucle audible (`emitterVoice`), par ponctuel en cours, par pas et par bruitage. À appeler ≈ 10 fois par seconde et à chaque bruitage.
* **Paliers** (`VOICE_TIERS`) : 8 (ambiance 4, pas 1, jeu 3), **16 sur téléviseur (8, 2, 6)**, 32 sur ordinateur (18, 4, 10). Les places des pas et du jeu sont **réservées** : un pas ou un bruitage démarre sans fondu et sans rien couper. Option `borrow` : l'ambiance prend les places libres du jeu et en est chassée aussitôt (écartée : elle fait pomper l'ambiance à chaque pas, 37 bascules par minute à 8 voix contre 3,5).
* **Rang** : classe (jeu > pas > ambiance), puis priorité, puis gain. **SND-2** : jamais plus de voix que le plafond ni que le quota d'une classe ; une demande audible n'est jamais privée de voix alors qu'une voix de même classe et de priorité inférieure joue (`checkVoiceFrame`). Les ponctuels (oiseaux, poissons, tonnerre) jouent à la priorité 0 (`SCATTER_PRIORITY`) : ils prennent une place libre ou rien, jamais celle d'une boucle.
* **Contre le pompage** (ambiance, à classe et priorité égales seulement) : hystérésis 20 % (`hysteresis`), durée minimale 2 s (`minHold`), seuil d'audibilité 0,02 à l'entrée et 0,01 à la sortie. Fondus : entrée 0,5 s, sortie 0,8 s ; une voix évincée par une demande de rang supérieur sort en 0,05 s ; une voix en fondu de sortie occupe sa place jusqu'au silence (une ambiance qui l'attend est « en attente », un pas ou un bruitage la vole aussitôt). Pas et bruitages : à priorité égale, le plus récent vole la voix du plus ancien de sa classe.
* `ScatterScheduler(flux)` : ponctuels des émetteurs audibles par fenêtres successives, processus de renouvellement (oiseaux 4 à 15 s, poissons 8 à 25 s, divisés par la cadence de `ambianceMix`), hauteur ±1 demi-ton, gain ±2 dB, variante ; **exige un flux `ambiance`** (DET-2).
* `simulateWalk` et `routeTrack` (trajet départ → objectif → sortie est au modèle de déplacement) : simulation pure d'une écoute qui suit le héros. Mesuré sur s0…s199, rayons d'écoute ×1 : 5,6 sources d'ambiance audibles en moyenne ; part coupée 24 % à 8 voix, **1,1 % à 16**, 0 % à 32 ; pompage 3,5, 3,9 et 0 bascules par minute. Rayons ×2 (`radiusScale: 2`) : 10,3 audibles ; 57 %, 21 % et 0,1 % coupées. Une mise à jour (gains de tous les émetteurs et politique) : 13 µs en moyenne.

### `[SPEC-SND-004]` Pas selon le sol
* `footGround(carte).materialAt(ax, ay)` : matière sous l'empreinte 2×2 (ancre arrondie) — **bois** si une tuile est sous un pont ou un quai posé (étiquette `crossing`) ; **gué** si au moins 2 des 4 tuiles sont de l'eau ; **verre** si au moins 2 sont de lithologie météoritique ; sinon couche dominante de la somme des poids `tileLayerWeights` des 4 tuiles (`[SPEC-BRD-001]`, ce que peint le terrain) : herbe → `grass`, roche → `stone`, terre battue → `dirt`, sable et galets → `gravel`, basalte → `cinder`, humus → `leaves`, vase → `mud`, dallage → `paving`. Banques : `MATERIAL_BANK` (dallage et roche partagent `step.stone`). `footstepSound(matière, mix)` : neige → `step.snow` (hors gué et bois), pluie ≥ 0,25 → `step.grass.wet`, `step.stone.wet`, terre → `step.mud`.
* **Cadence** : un pas à chaque demi-foulée de l'allure jouée (`[SPEC-MOV-001]`, `gait.ts`), c'est-à-dire aux phases 0 et 0,5 de `gaitPhase` : `footfallsBetween(s0, s1, footstepGait(v))` sur la distance parcourue ; `stepCadence(3,2)` ≈ 1,98 pas/s en course. Son et image partent de la même distance.
* Mesuré sur s0…s199 : sur les tuiles du squelette, terre 53,7 %, herbe 23,6 %, roche et dallage 11,7 %, verre 4,5 %, scories 2,7 % ; sur les 8 940 pas réels du trajet type, terre 57,9 %, herbe 24,5 %, roche et dallage 7,5 %. **2 banques couvrent 80 % des pas réels (3 sur le squelette), 5 couvrent 95 %.**

### `[SPEC-SND-005]` Lien avec l'atmosphère
* `ambianceMix(état, t)` : fonction pure des 12 octets (`[SPEC-ATM-001]`) et du temps écoulé sur la carte (rafales `gustFactor`). Nuit = `rampAt(heure).night` ; pluie = précipitation en pluie ou orage ; vent = force × rafale. Gains par genre : la pluie monte son lit ($0{,}4 + 0{,}6\,p$), baisse le lit de biome de $(0{,}4 + 0{,}4\,\text{nuit})\,p$ (les grillons plus que le lit de jour), baisse oiseaux et feux, gonfle les rivières ; le vent module feuillages, roseaux, toiles (nulles par calme), lanternes et le lit de vent ; brume et neige étouffent (`muffle`, passe-bas côté client). Variantes (`emitterSound`) : lit `…day` → `…night` et oiseaux → chouette à partir d'une nuit de 0,5 ; cadence des ponctuels réduite par la pluie, la neige et la nuit ; tonnerre en orage. Tout aléa passe par `ScatterScheduler` et le flux d'ambiance.

### Invariants et témoins
* `src/core/__tests__/ambiance-sound.test.ts` (s0…s5) : catalogue (tout son référencé est au catalogue, toute pièce nommée est au manifeste) ; **SND-1** (mêmes octets sur carte régénérée, références existantes ; **mutation** : émetteur sans référence, pose ou tuile absente → échec ; chaque tuile de rivière dans exactement un tronçon de 12 tuiles au plus) ; **SND-2** (trajet aux trois paliers et à deux rayons, sans violation ni dépassement ; **mutation** : les priorités de deux genres trouvés en concurrence sur le trajet sont inversées dans la politique → violations) ; places réservées du jeu et des pas, emprunt, vol du plus ancien bruitage, hystérésis, durée minimale, priorité stricte, fondus ; **DET-2** (carte et flux de simulation identiques avec et sans calcul du son ; **mutation** : un tirage dans le flux de simulation → échec ; les ponctuels refusent un flux de simulation) ; **NAV-1** (empreinte et somme de contrôle de la carte) ; cadence et matières des pas ; lien avec l'atmosphère (pluie, nuit, vent, brume).
* SND-3 (rendu hors ligne) et SND-4 (registre de provenance) relèvent du client audio et ne sont pas couverts ici.
