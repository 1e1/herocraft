# HEROCRAFT — Software Specifications & Architecture Rules

Document Version: 1.0.0  
Status: ACTIVE / LIVING SPEC  
Formalism: Rule-Based Formal Specifications (`[SPEC-<DOMAIN>-<ID>]`)

---

## 1. System & Display Specifications (`SPEC-SYS`)

### `[SPEC-SYS-001]` Display Target & Aspect Ratio
* **Definition**: Le jeu s'affiche sur un écran fixe 16:9 sans défilement de caméra (*Fixed Single-Screen Diorama*).
* **Reference Resolution**: $3840 \times 2160$ px (Ultra HD 4K).
* **Viewport Constraint**: Le plateau entier doit être visible en permanence par tous les joueurs (1 à 4) sur le téléviseur.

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
* **Grid Width ($W$)**: $\lfloor 3840 / 72 \rfloor = 53{,}33 \rightarrow$ **54 colonnes** ($x \in [0, 53]$).
* **Grid Height ($H$)**: $2160 / 72 =$ **30 lignes** ($y \in [0, 29]$).
* **Total Tile Count**: $54 \times 30 = 1\,620$ tuiles par carte.

### `[SPEC-MAP-002]` Coordinate System
* **Grid Coordinates**: $(x, y) \in \mathbb{N}^2, 0 \le x < 54, 0 \le y < 30$. Origine $(0,0)$ au coin supérieur gauche.
* **World Coordinates (Babylon.js)**:
  * Centre de la tuile $(x, y)$ : $X_w = (x - 26.5) \cdot s$, $Z_w = -(y - 14.5) \cdot s$, où $s$ est le pas d'échelle 3D ($s = 1.0$).
  * Axe $Y_w$ : Altitude verticale calculée à partir de la heightmap.

### `[SPEC-MAP-003]` Entity Footprints
* **Tile Default**: $1 \times 1$ unité.
* **Héros (`HERO_FOOTPRINT`)**: $2 \times 2$ unités ($W_h = 2, H_h = 2$). Le point d'ancrage logique est le coin supérieur gauche $(x, y)$.
* **Bâtiments / Camps**: Variables ($3 \times 3$, $2 \times 4$, etc.), toujours calés sur la grille discrète.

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
* **Règle de Réaction Fluide** : Le contact d'un écoulement de lave avec un volume d'eau provoque une réaction de trempe instantanée créant une croûte de basalte/obsidienne franchissable (`LITHO_VOLCANIC`).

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
* **Water Table Threshold**: $h_{water} = 0.22$.
* Toute tuile avec $h \le h_{water}$ est immergée (`isWater = true`).
* **Water Classification**:
  * Si $h \in [h_{water} - 0.06, h_{water}]$ : `SHALLOW_WATER` (Gué praticable à vitesse réduite).
  * Si $h < h_{water} - 0.06$ : `DEEP_WATER` (Eau profonde infranchissable à pied).

### `[SPEC-WAT-002]` River Network Generation
* Les rivières naissent dans les bassins d'érosion haute altitude et descendent par plus grande pente vers le niveau d'eau le plus bas ou une sortie de carte.
* Largeur de rivière : 1 tuile (peut être franchie sur les gués désignés).

### `[SPEC-WAT-003]` Dynamic Water Plane & Shore Foam
* **Water Surface**: L'eau est rendue via un plan 3D semi-transparent indépendant à l'altitude $Y = h_{water} \cdot \text{heightScale}$.
* **Foam Effect**: Les sommets du plan d'eau en contact avec des tuiles de terre sèche ($h > h_{water}$) génèrent un contour d'écume blanche opaque.
* **Wave Oscillation**: Une légère ondulation sinusoïdale de surface $y(t) = y_0 + A \cdot \sin(\omega t + \phi)$ anime les étendues d'eau.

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
  * Dénivelé montant ($\Delta h > 0$) : coût $+ 1.5 \cdot \Delta h$.

### `[SPEC-NAV-004]` Guaranteed Objective, Exits & Rooms (Traced Repairs)
* Après placement du spawn et de l'objectif, la garde vérifie dans l'ordre : l'objectif, la sortie `EAST`, la sortie `WEST`, puis chaque salle par id croissant. Accessibilité = parcours orthogonal des ancres $2 \times 2$ de clearance $\ge 2$ depuis le spawn.
* **Sorties** : exactement une `EAST` et une `WEST`. `MapExit.anchor` = ancre $2 \times 2$ collée au bord ($x = 52$ à l'est, $x = 0$ à l'ouest) pour $y \in [1, 27]$. Règle : la plus petite rangée $y$ dont l'ancre est atteignable ; à défaut, un passage est taillé (`findCarvePath`, coût minimal) vers l'une de ces ancres, puis la règle est réappliquée.
* **Salles** : une salle est atteinte si une ancre atteignable a sa tuile haut-gauche dans la salle ; à défaut, passage taillé vers la salle.
* **Taille** : props solides abattus, lave figée en basalte, eau profonde changée en gué, falaise taillée en rampe. Aucun tirage PRNG.
* **Traçabilité** : `GeneratedMap.navRepairs = { objective, exits, rooms }` liste les tuiles effectivement modifiées (vides si rien n'a été taillé) ; chaque tuile listée est marchable.
* `GeneratedMap.genVersion` (`GEN_VERSION = 2`) : incrémenté quand une même graine peut produire une autre carte.

### `[SPEC-NAV-005]` Protected Navigation Skeleton
* `GeneratedMap.reserved[y][x]` : masque de bits (`RESERVED`, `nav-skeleton.ts`) des tuiles que l'habillage ne doit pas obstruer ; `0` = libre.
  * `PATH` (1) : union des empreintes $2 \times 2$ des plus courts chemins orthogonaux spawn → objectif, spawn → ancre de chaque sortie, spawn → chaque salle. Égalités (but, puis prédécesseur) départagées par le plus petit indice de tuile $y \cdot 54 + x$.
  * `SPAWN` (2) : empreinte $2 \times 2$ du spawn. `OBJECTIVE` (4) : empreinte de l'objectif et liseré d'une tuile.
  * `BORDER` (8) : 3 colonnes de chaque bord est et ouest. `CORRIDOR_NARROW` (16) : cellules des couloirs de largeur $\le 3$.
* **Invariant « pire habillage »** : si toutes les tuiles marchables avec `reserved = 0` deviennent infranchissables, le spawn atteint encore l'objectif, l'ancre de chaque sortie et chaque salle.

### `[SPEC-DRS-002]` Transactional Dressing Placement
* Contrat des pièces et des poses : `PieceDef` / `Placement` (`src/core/dressing/types.ts`, `[SPEC-DRS-001]`). Rotation = quarts de tour horaires vus de dessus ; la cellule $(c_x, c_y)$ d'une grille $w \times h$ passe en $(h-1-c_y, c_x)$. `Placement.x, y` = coin nord-ouest de l'empreinte tournée.
* **Transaction** (`DressingSession.tryPlace`, `src/core/dressing/session.ts`) : règles locales → application → revalidation → validation ou annulation exacte. Résultat `{ ok: true }` ou `{ ok: false, reason }`. Groupes imbriqués `begin` / `commit` / `rollback` ; après `rollback` la carte (tuiles, `dressingOccupancy`, `placements`) est strictement celle du `begin`. Aucun tirage PRNG.
* **Application** : dégagement du semis — `tile.prop` mis à `null` sur toutes les cellules de l'empreinte (masques 0, 1 et 2 ; pas le liseré), une cellule que seul un prop solide bloquait redevient marchable si le terrain le permet (ni falaise, ni lave, ni eau profonde) ; le foyer `CAMP_FIRE_SITE` de l'objectif n'est jamais touché (règle `objective`) ; `rollback` et refus restaurent les props à l'identique ; cellule 1 → `walkable = false` ; empreinte et liseré (`noBuildHalo`, distance de Tchebychev) → `buildable = false` et bits `OCCUPANCY.FOOTPRINT` (1) / `HALO` (2) dans `GeneratedMap.dressingOccupancy` ; `clearance` recalculée en entier ; pose ajoutée à `placements`.
* **Règles de refus, dans l'ordre** : `unknown_piece` ; `out_of_bounds` (une cellule hors carte) ; `overlap` (empreinte sur empreinte ou liseré d'une pose, ou liseré sur empreinte) ; `objective` (empreinte ou liseré sur `RESERVED.OBJECTIVE`, garantit NAV-8) ; `reserved` (cellule 1 sur `reserved ≠ 0` ; cellules 0 et 2 permises) ; `support` (sec : ni eau ni fluide ; eau : `isWater` ; rive : sec ou eau avec un 8-voisin de l'autre nature ; lave et falaise toujours refusées) ; `relief` (écart de `tileTopY` sous l'empreinte > `maxRelief`, unités monde, mode de surface de la carte) ; `occlusion` (si `height > 1,2`, refus dès qu'une tuile protégée est dans l'ombre de caméra ; protégées par défaut (`occlusion.protect = 'reserved'`) : tuiles dont `reserved` porte `PATH`, `SPAWN`, `OBJECTIVE` ou `CORRIDOR_NARROW` (`OCCLUSION_PROTECTED`), pas `BORDER` seul ; `protect = 'walkable'` rétablit la règle H3, toute tuile marchable) ; `passage` (chaque cellule 2 marchable et contenue dans deux ancres $2 \times 2$ de clearance $\ge 2$ décalées d'un pas de part et d'autre du segment ; axe de traversée perpendiculaire au grand côté) ; `unreachable`, `pocket`, `detour` (revalidation).
* **Ombre de caméra** : direction $(-\cos\alpha, \sin\alpha) \approx (-0{,}203, -0{,}979)$ en tuiles (nord, dérive ouest), $\alpha = -\pi/2{,}3$ de la vue canonique `[SPEC-SYS-001]` ; tuile $T$ dans l'ombre si, pour une cellule $C$ de l'empreinte, $v = T - C$ vérifie $0 < v \cdot d < 1{,}5 \cdot h$ et $|v \times d| \le 0{,}5$.
* **Revalidation** (BFS orthogonal en ancres $2 \times 2$ depuis le spawn) : (a) objectif, ancre de chaque sortie et chaque salle atteints à l'ouverture de la session le restent (NAV-4) ; (b) aucune ancre atteignable avant la pose ne devient inatteignable, sauf si l'une de ses 4 tuiles est dans l'empreinte ou le liseré de la pièce (NAV-7) ; (c) distances spawn → objectif et spawn → chaque sortie égales à celles de l'ouverture (NAV-6) : ni plus longues, ni plus courtes (un dégagement de semis qui ouvre un raccourci est refusé `detour`). Une session ouverte sur une carte dont `placements` est non vide reconstruit son occupation (empreintes et liserés) ; ses buts et coûts de référence sont ceux de la carte à l'ouverture.
* **Pipeline** : `MapGenerator.generate` ouvre la session après le squelette (étape 14 ; les poses viennent du générateur d'architecture `[SPEC-DRS-003]`), puis la garde audite sans tailler : `navRepairs.afterDressing` = tuiles qu'elle aurait à tailler, toujours vide (NAV-5).
* **Joueur** : `BuildingSystem.canBuild` refuse toute tuile avec `dressingOccupancy ≠ 0` ; il ignore `reserved`. Structure d'objectif : `OBJECTIVE_STRUCTURE` (CAMP et SHELTER → camp, PIROGUE → pirogue, AIRSHIP → aéronef).
* **Invariants testés** (`dressing-engine.test.ts`, 80 poses aléatoires sur s0…s199 et s0…s49 × 4 cataclysmes, plus s0…s49 en mode organique) : NAV-1 à NAV-8, OBJ-1, DET-1, cohérence carte ↔ poses, aucun prop sous une empreinte ; mutations « sans filet » et « porte fermée ». Kit réel (`kit-engine.test.ts`, `KIT_PIECES`, 150 poses aléatoires sur s0…s49 en terrasses et s0…s19 en organique) : aucune carte cassée, audit vide, ≥ 30 poses par carte, chaque pièce acceptée au moins une fois.

### `[SPEC-DRS-003]` Architecture Generator v1 (Site Templates per Room)
* **Branchement** (`src/core/dressing/architecture/`, appelé par `MapGenerator.generate` à l'étape 14) : le générateur propose, le moteur `[SPEC-DRS-002]` dispose. Toute pose passe par `DressingSession.tryPlace` ; un refus est une information (autre position, autre pièce, ou renoncement). Le générateur ne mute jamais les tuiles. `MapGenOptions.architecture` (défaut vrai) ; à faux, la carte est strictement celle d'avant H5 (aucune pose, anciens props en place, ni `rooms[].dressing` ni `architecture`). `architectureSkipRooms` : option de test (DET-1).
* **Thème par type de salle** (`themes.ts`, données) : `ROOM_MONSTER_LAIR` → camp (palissade, grande tente ou tente ou feu, totem, tente ou abri, tonneaux, caisses, bannière, feu, torches) ; `ROOM_TREASURE_VAULT` → ruine (murs cassés, demi-murs, angles et piliers en tronçons de 5 à 9 tuiles, coffre ou gravats, colonnes entières et brisées, rochers) ; `ROOM_ANCIENT_SANCTUARY` → sanctuaire (clôture basse, autel ou sanctuaire ou stèle, cercle de stèles et colonnes, pierres tombales, lanternes) ; `ROOM_WORKSHOP_CAMP` → village (tronçons de mur de pierre bas de 6 à 12 tuiles avec angles, maison au nord ou à défaut coffre, tour au nord en option, tonneaux, caisses, bancs, lanternes ; l'objectif et son liseré restent libres) ; `ROOM_SPAWN` → avant-poste (feu ou tente, amas de 2 à 3 props, une bannière, aucune enceinte) ; `ROOM_CATACLYSM_EPICENTER` et `ROOM_AMBUSH_GLADE` → sauvage (stèle ou gravats, arbres morts au nord, rochers, aucune enceinte). Union des thèmes : 35 maillages sources au plus (VIS-2 par construction).
* **Ordre, par salle, dans un groupe** (`begin` → `commit` ou `rollback`) : ancre → dépendances → enceinte (groupe imbriqué) → props en amas, accents et ambiance (groupe imbriqué). Ancre : première de la liste du thème qui passe ; au moins la moitié de l'empreinte dans la salle, le reste sur la couronne mais pas à ≤ 1 tuile d'une porte ; ancre haute (> 1,2) entièrement dans les lignes `y ≤ centre − 1`. Dépendances : liseré hors de la couronne exigé dès que le minimum du thème est atteint, préféré avant.
* **Chaîne de repli**, exposée dans `rooms[i].dressing` : `full` = ancre + dépendances (minimum du thème) + enceinte couvrant ≥ 50 % de la couronne non réservée et franchissable (thèmes à enceinte) ou minimum de props (autres thèmes) ; sinon `reduced` (ancre + dépendances + props, l'enceinte annulée ou jamais tentée) ; sinon `bare` (`rollback` du groupe de la salle : ancre impossible, rien d'autre posé, ou budget VIS-2 de la carte dépassé : ≤ 35 maillages sources et ≤ 85 000 triangles, vérifiés avant `commit`). `GeneratedMap.architecture` : appels, refus par raison, passes, durée, et par salle le thème, le niveau et ce qui a manqué.
* **Enceinte** (`enclosure.ts`) : sur la couronne `rim`. Tuiles hôtes : non réservées, sol sec, libres d'empreinte et de liseré, hors allées de porte, et — si marchables — pas 4-voisines d'une tuile de couronne réservée et marchable (une traversée du squelette devient une ouverture d'au moins 4 tuiles). Chemins 4-connexes tracés tout droit d'abord, découpés en tronçons pour la ruine et le village. Pièces : extrémité → poteau (`post`, terminal, `gate-post`) ; virage → angle (`corner`, pierre) ou poteau (palissade, clôture) ; ligne droite → module de 2 sur deux tuiles de même `tileTopY`, sinon demi-module (pierre) ou poteau. Variante `.tall` seulement si toutes les cellules sont au nord du centre de la salle (`y < centerY`), et si le moteur l'accepte ; sinon basse. Un tronçon est un groupe : refus → annulation, la tuile refusée est retirée, les morceaux de ≥ 3 tuiles sont reposés. Un morceau de 1 ou 2 tuiles n'est gardé que s'il borde une embouchure (poteaux de porte).
* **Portes** : une porte est l'absence de module sur une embouchure de couloir (`corridors[].mouths`). Allées : pour chaque embouchure, plus court chemin d'ancres 2×2 (clearance réelle, à défaut terrain seul) de l'embouchure à une tuile du squelette dans la salle ; aucune pièce bloquante (mur compris) n'y va, pour toutes les salles (allées calculées avant tout habillage). Tuiles de couronne 4-voisines d'une embouchure : réservées aux poteaux de porte. Le générateur vérifie ses portes avec l'oracle A5 après l'enceinte (échec → enceinte annulée, salle `reduced`) et après les props (échec → groupe des props annulé).
* **Anciens props** : dans une salle habillée, `RUIN_COLUMN`, `MONSTER_BARRICADE`, `MONSTER_TOTEM`, `BARREL`, `CRATE`, `TREASURE_CHEST`, `RUNIC_ALTAR` sont retirés des cellules de la salle AVANT la marchabilité, le spawn, les sorties et le squelette (`stripOldProps`), pour que « chemin inchangé » vaille sur la carte que le moteur reçoit. `CAMP_FIRE_SITE` et les filons restent ; le semis hors salles est inchangé. Si une salle dont des props ont été retirés finit `bare`, les étapes 9 à 15 sont rejouées sans les lui retirer, cette salle restant nue (au plus une passe par salle).
* **Déterminisme** : sous-graine `PRNG("<graine>:<chunkX>,<chunkY>:room<id>:<passe>")` par salle et par passe (`anchor`, `deps`, `enclosure`, `props`, `accents`, `ambient`) ; rotations des pièces d'enceinte tirées par position ; candidats énumérés ligne par ligne, triés par score + bruit, puis indice de tuile et rotation. Désactiver une salle ne change les poses d'une autre que par occupation de tuiles de couronne partagées (salles disjointes, couronnes non).
* **Oracle** (`audit.ts`, pur, utilisé par les témoins et la sonde) : sockets orphelins (A4), chaînes de mur, couverture de la couronne, amas, portes (A5 : ouverture ≥ 3 tuiles et ≥ 3 dans un axe, bordée sur la couronne par des poteaux de porte, du terrain infranchissable ou un obstacle du semis laissé en place, traversée 2×2 dans salle ∪ couronne ∪ couloir ; non jugée si elle n'existe pas sans habillage ; largeur et cadre non jugés pour une embouchure hors de la ligne d'enceinte), hauteurs (A6), NAV-10.
* **Témoins** (`architecture.test.ts`) : A1 à A10 sur s0…s199 et s0…s49 × 4 cataclysmes (A1 aussi en mode organique, s0…s49) ; mutations : retirer les poteaux crée des sockets orphelins, boucher une embouchure hors moteur fait échouer A5. Sonde : `npx vite-node tools/probes/architecture-report.ts`. Démonstration : `tools/h5-demo/`.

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
* **Luminance Quantization**: Le calcul d'éclairement Lambertien $N \cdot L$ est discrétisé en 3 échelons francs :
  $$I_{toon} = \begin{cases} 
  1.00 & \text{si } N \cdot L > 0.50 \text{ (Haute lumière)} \\
  0.72 & \text{si } 0.15 \le N \cdot L \le 0.50 \text{ (Teinte moyenne)} \\
  0.45 & \text{si } N \cdot L < 0.15 \text{ (Ombre franche)}
  \end{cases}$$
* **Fresnel Rim Light**: Les crêtes et arêtes supérieures bénéficient d'un liseré doré doux renforçant l'impression de diorama sous le soleil couchant.

### `[SPEC-TEX-001]` Multi-Texture Ground Splatting & Triplanar Projection
* **Splatting Rules**: La surface du terrain échantillonne 5 textures de base selon l'usage topologique :
  1. *Herbe peinte BotW* : Plaines plates et clairières douces ($\text{slope} \le 0.08$).
  2. *Falaise rocheuse striée* : Pentes abruptes ($\text{slope} > 0.12$), projetée verticalement en coordonnées triplanaires pour éliminer tout étirement de texture sur les murs verticaux.
  3. *Terre battue / Gravier* : Couloirs HeroQuest et zones de circulation.
  4. *Sable & Galets mouillés* : Tuiles riveraines en contact avec l'eau.
  5. *Croûte de basalte & magma* : Zones d'impact et de failles volcaniques.

### `[SPEC-AST-001]` Modular GLTF Asset Pipeline
* **Model Formats**: Support natif des fichiers glTF 2.0 / GLB optimisés.
* **Fallback Invariant**: Si un fichier modèle 3D externe n'est pas encore téléchargé dans `/public/models/`, le moteur instancie automatiquement le gabarit procédural natif correspondant sans jamais interrompre le rendu.

### `[SPEC-RND-004]` Terraced Stepped Plateaus vs Continuous Relief
* Le moteur de rendu supporte deux modes d'extrusion du relief :
  1. **Mode Organique (BotW)** : Maillage triangulé lissé où l'altitude $Y = h(x, y) \cdot \text{heightScale}$ forme des collines douces et des pentes continues.
  2. **Mode Terrasses (Warcraft III / HeroQuest Tabletop)** : Discrétisation en $K$ paliers horizontaux ($K \in [4, 12]$) reliés par des falaises verticales ou biseautées, donnant l'impression de dalles de jeu superposées.

