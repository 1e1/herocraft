# Vitesse et animation du héros : étude et maquette

> Rédigé par IA (Claude Code), le 22/12/2026. Étude : rien n'a changé dans le jeu. Maquette et sondes dans `tools/move-demo/` (mode d'emploi : `tools/move-demo/LISEZMOI.md`). Plateau `large` (72×40), graines s1 à s20 choisies avant tout résultat.

## En bref

- **Le héros va bien trop vite** : 9,1 tuiles/s en ligne droite (12,9 en diagonale), soit 3,6 hauteurs de héros par seconde. C'est **deux fois** la vitesse à laquelle la course du chevalier (`Running_A`) pose ses pieds sans glisser (4,6 tuiles/s), et **onze fois** celle de sa marche (0,83 tuile/s).
- **Recommandation : 4 tuiles/s** (1,6 hauteur de héros/s) avec l'animation de course jouée à ×0,87. Un trajet de salle à salle voisine passe de 2,4 s à 6,7 s (médiane), un bord à l'autre de 7,8 s à 20,5 s.
- **Ralentissements** : le gué (eau peu profonde) à ×0,5, le sol volcanique à ×0,9, une marche de terrasse montée compte pour une tuile de plus (descendue : un quart de tuile), virage par rotation plafonnée à 360°/s. Sur des trajets réels, ils ne coûtent ensemble que 5 à 7 % du temps : ils se sentent, ils ne pénalisent pas.
- **A-t-on ce qu'il faut pour animer ? Oui.** Le pack déjà sur le disque contient la marche, deux courses, la marche arrière et 70 autres animations. La fusion en un seul maillage du jeu tient avec plusieurs animations : la maquette l'emploie telle quelle. Le pied d'appui ne glisse presque plus (0,12 tuile/s pour un héros à 4 tuiles/s en ligne droite).
- **Moment** : intégrer **maintenant** la vitesse, le mouvement continu, l'orientation et la course. Tout ce que la population de la carte va régler (vitesse des monstres, distances d'alerte, durées) s'exprimera par rapport à la vitesse du héros. **Attendre la population** pour l'A* au coût « temps » et les raffinements, dont le gain est faible (0,1 à 0,5 % en médiane).

## 1. Faits mesurés

### 1.1 Vitesse naturelle des animations (sonde `probe-animations.ts`)

**Méthode.** La sonde calcule la position des os à 240 images par seconde ; le point de contact d'un pied est le plus bas de la cheville et des orteils. Un pied est **en appui** quand son point de contact est à moins de ε du plus bas qu'il atteint dans le cycle. La vitesse sans glissement est la vitesse de recul de ce pied par rapport au bassin pendant l'appui (pente par moindres carrés). Elle est convertie en tuiles avec la hauteur du modèle au repos (2,4538 unités, ramenée à 2,5 tuiles comme dans le jeu : 1 unité = 1,019 tuile).

**Incertitude.** La fourchette couvre ε = 1, 2 et 3 % de la hauteur, et les deux pieds. Elle est de ±2 à ±4 % pour les courses et la marche A. Seule `Walking_C` est mal définie (0,37 à 0,57). Toutes ces animations sont jouées sur place : le bassin ne bouge pas à l'horizontale.

| animation | cycle (s) | vitesse sans glissement (tuiles/s) | fourchette | hauteurs de héros/s | appui (part du cycle) |
|---|---|---|---|---|---|
| Walking_A | 1,07 | **0,83** | 0,77–0,85 | 0,33 | 43 % |
| Walking_B | 1,07 | 0,83 | 0,79–0,86 | 0,33 | 45 % |
| Walking_C | 1,60 | 0,57 | 0,37–0,57 | 0,23 | 41 % |
| Running_B (petite course) | 1,07 | **2,39** | 2,35–2,40 | 0,96 | 17 % |
| Running_A (course) | 0,80 | **4,59** | 4,50–4,66 | 1,84 | 10 % |
| Walking_Backwards | 1,07 | −0,83 | | | 43 % |

Les proportions du chevalier sont celles d'une figurine (bassin à 15 % de sa hauteur, contre environ 53 % chez un humain). Sa marche est donc très lente rapportée à sa taille : à 0,83 tuile/s, traverser le plateau prendrait 90 s. Les seules allures compatibles avec un jeu d'action sont les deux courses.

### 1.2 Sols réellement présents (sonde `probe-terrain.ts`)

Les sols sont classés comme le rendu les distingue (`dioramaGroundColor`), et le facteur s'applique à la moyenne des 4 tuiles de l'empreinte 2×2.

| type de sol | facteur proposé | part des tuiles praticables | part de la longueur des trajets |
|---|---|---|---|
| hors salle (le rendu le teinte en « chemin battu ») | 1 | 69,1 % | 47,1 % |
| salle | 1 | 17,3 % | 32,0 % |
| scories (lithologie volcanique) | **0,9** | 6,8 % | 10,8 % |
| verre météoritique | 1 | 3,1 % | 6,4 % |
| fleurs (`FLOWER_CLUSTER`) | 1 | 1,7 % | 2,3 % |
| gué (eau peu profonde) | **0,5** | 1,8 % | 1,2 % |
| gué à roseaux (`REEDS`) | **0,45** | 0,3 % | 0,2 % |
| marais (biome `SWAMP`) | 0,8 | **0 %** | 0 % |

Le marais n'apparaît sur aucune empreinte praticable des 20 cartes. Le facteur est gardé pour plus tard. Le seul ralentissement de sol qui se voit vraiment est donc le gué, qui est rare.

### 1.3 Relief : dénivelé entre ancres voisines atteignables (120 658 arêtes)

| marches de terrasse (0,475 tuile chacune) | part |
|---|---|
| 0 | 88,80 % |
| 1 | 11,07 % |
| 2 | 0,13 % |
| 3 et plus | 0,00 % |

Le long des 200 trajets mesurés, on compte 202 montées et 182 descentes pour 5 759 pas. Le dénivelé est celui de la pose (`footprintBaseY`, la plus haute des 4 tuiles), c'est-à-dire ce que suit l'œil.

**Écart repéré.** `SPECS.md` (SPEC-NAV-003) écrit « dénivelé montant : coût + 1,5·Δh », alors que le code applique + 2,5·Δh. Par ailleurs, l'A* actuel ne teste l'eau que sur la tuile d'ancre, pas sur les 4 tuiles de l'empreinte.

## 2. Modèle recommandé (`tools/move-demo/movement-model.ts`, pur, 9 témoins ; allures : `gait.ts`, 3 témoins)

Le héros suit la polyligne de l'A* en continu, à pas de temps fixe. Une diagonale mesure √2, sans bonus caché. Tous les paramètres sont dans `DEFAULT_PARAMS` :

| paramètre | valeur proposée | sens |
|---|---|---|
| `baseSpeed` | **4** tuiles/s | croisière sur sol neutre et plat |
| `accelTime` / `decelTime` | 0,25 s / 0,2 s | de l'arrêt à pleine vitesse, et inversement (aussi en entrant dans l'eau, sans anticipation) |
| `groundFactors` | gué 0,5 ; roseaux 0,45 ; marais 0,8 ; scories 0,9 ; le reste 1 | multiplicateur de vitesse, moyenne sur l'empreinte |
| `uphillCost` | 2 | tuiles de longueur ajoutées par unité gravie (une marche = +0,95 tuile) |
| `downhillCost` | 0,5 | tuiles ajoutées par unité descendue (une marche = +0,24 tuile) |
| `turnMode` | **`pivot`** | formule de virage B (voir ci-dessous) |
| `turnRate` | 360 °/s | rotation maximale du cap (demi-tour en 0,5 s) |
| `turnMinFactor` | 0,2 | avance minimale tant que le cap est écarté de la marche ; au-delà de 90°, pivot sur place |
| `lookAhead` | 1,2 tuile | corde qui donne le cap visé : lisse les zigzags de la grille et amorce le virage avant le sommet |
| `turnPenaltyPer45` | 0,06 s | formule A seulement |

**Formules de virage comparées** (v = 4 t/s, même chemin) :

| perte par virage isolé, terrain plat (s) | 45° | 90° | 135° | 180° |
|---|---|---|---|---|
| A — arrêt de 0,06 s par tranche de 45°, puis relance | 0,18 | 0,25 | 0,30 | 0,37 |
| B — cap plafonné à 360°/s, avance × max(0,2 ; cos écart) | 0,02 | 0,03 | 0,10 | 0,27 |

| sur les 200 trajets | part du temps perdue en virages | perte médiane / 90e centile par trajet | départ dos au chemin |
|---|---|---|---|
| A | 7,6 % | 0,62 s / 1,47 s | +0,23 s |
| B | 0,5 % | 0,03 s / 0,10 s | +0,23 s |

**Je recommande B.** A arrête le héros à chaque sommet, y compris aux zigzags à 45° que la grille à 8 directions impose sur toute oblique. Le héros avancerait alors par saccades et perdrait 7,6 % de son temps sur des virages que le joueur n'a pas demandés. B ne ralentit que les vrais virages : un demi-tour coûte 0,27 s, un départ dos au chemin 0,23 s (le héros pivote sur place puis repart). En plus, B donne au rendu un cap continu.

## 3. Le chemin choisi est-il le plus rapide ?

Sur les 200 trajets, le temps est simulé avec le modèle à 4 t/s. On compare le chemin de l'A* actuel à celui d'un A* dont le coût est le temps du modèle. Le chercheur local se trouve dans `time-astar.ts` ; il reproduit le coût du cœur à l'identique sur 200 trajets sur 200.

| coût de l'A* | chemins différents | gain médian | 90e centile | max |
|---|---|---|---|---|
| temps du modèle, sans virage | 88 % | 0,1 % | 3,6 % | 17,3 % |
| temps du modèle + virage (état = tuile × direction d'arrivée) | 87 % | 0,5 % | 4,0 % | 17,4 % |

Les chemins diffèrent souvent, mais il s'agit surtout d'égalités entre chemins octiles de même longueur. Le gain est négligeable en médiane et sensible dans un cas sur dix (gués et marches que l'A* actuel sous-estime). L'estimation du coût « temps + virage » vaut 0,98 fois la durée simulée : seules l'accélération et le freinage lui échappent.

**Surcoût de calcul** (médiane / 90e centile par recherche) : cœur 0,18 / 0,82 ms ; chercheur local à tas binaire, coût actuel 0,09 / 0,34 ms ; coût temps 0,18 / 0,76 ms ; coût temps + virage 0,71 / 4,61 ms. Le coût « temps » double le calcul, et la prise en compte des virages le multiplie par 8, faute de quoi il ne gagne que 0,4 point de plus. Le coût « temps » sans virage suffit.

## 4. Temps de trajet par vitesse candidate (200 trajets, chemin au coût « temps + virage »)

| trajet | vitesse | hauteurs de héros/s | médiane | 90e centile | perdu en virages | en relief | en sol lent |
|---|---|---|---|---|---|---|---|
| salle → salle voisine (160) | **actuel, 110 ms/pas** | 3,6 | 2,4 s | 3,5 s | – | – | – |
| | 2 t/s | 0,8 | 13,2 s | 18,9 s | 0,6 % | 3,2 % | 2,3 % |
| | 3 t/s | 1,2 | 8,8 s | 12,7 s | 0,6 % | 3,2 % | 2,3 % |
| | **4 t/s** | **1,6** | **6,7 s** | **9,5 s** | 0,6 % | 3,1 % | 2,2 % |
| | 5 t/s | 2,0 | 5,4 s | 7,7 s | 0,6 % | 3,1 % | 2,2 % |
| | 9,1 t/s (modèle) | 3,6 | 3,0 s | 4,3 s | 0,8 % | 2,8 % | 2,1 % |
| entrée → objectif (20) | **actuel** | 3,6 | 2,9 s | 4,6 s | – | – | – |
| | 2 / 3 / **4** / 5 / 9,1 t/s | | 16,6 / 11,1 / **8,4** / 6,7 / 3,7 s | 25,0 / 16,7 / **12,6** / 10,1 / 5,6 s | 0,4 % | 3,7 % | 2,8 % |
| bord ouest → bord est (20) | **actuel** | 3,6 | 7,8 s | 8,0 s | – | – | – |
| | 2 / 3 / **4** / 5 / 9,1 t/s | | 40,9 / 27,3 / **20,5** / 16,4 / 9,1 s | 43,3 / 28,9 / **21,7** / 17,4 / 9,6 s | 0,4 % | 3,9 % | 1,7 % |

Les parts perdues varient à peine avec la vitesse (le tableau complet par vitesse est dans `terrain.md`). Les trajets mesurent 26 tuiles en médiane, 67 au 90e centile.

**Pourquoi 4 tuiles/s.**

1. C'est la vitesse naturelle de `Running_A` à 13 % près (cadence ×0,87). Le sol volcanique (3,6 t/s) reste en course pure, et le gué (2 à 2,35 t/s) tombe pile sur la petite course `Running_B` (cadence ×0,84 à ×0,98). À 3 t/s, au contraire, on serait entre les deux allures : petite course accélérée de 26 % ou course ralentie d'un tiers.
2. À 1,6 hauteur de héros/s, le héros court à l'allure d'un joggeur rapportée à sa taille. À 9,1 t/s, il sprinte à 3,6 hauteurs/s avec des jambes qui battent deux fois trop vite.
3. Un trajet entre salles voisines dure 6 à 10 s, et le bord-à-bord 20 s : on a le temps de voir le terrain, et le trajet ne devient pas une corvée.

5 t/s reste défendable si le propriétaire trouve 4 trop lent sur le téléviseur (course à ×1,09).

## 5. Effet sur la caméra (sonde `probe-camera.ts`, S2 et S4, 20 graines, zoom moyen)

Les scénarios de la maquette caméra sont rejoués avec le modèle (`retime.ts`, sans toucher à `tools/camera-demo/`). Le tableau complet est dans `camera.md`.

| | actuel (≈9 t/s) | modèle 4 t/s |
|---|---|---|
| S2 fixe : retard du cadrage sur le héros, 95e centile | 6,1 tuiles | 2,3 tuiles |
| S2 fixe : glissement maximal de la cible | 10,8 t/s | 4,0 t/s |
| S2 continu : rotation totale / rotations brusques (total sur 20 graines) / v. angulaire p95 | 192° / 21 / 84 °/s | 213° / 17 / 68 °/s |
| S2 continu : héros actif hors cadre | 0,9 % | 0 % |
| S4 continu barycentre : rotations brusques / v. ang. p95 | 15 / 24 °/s | 14 / 8 °/s |
| S4 fixe bary-dezoom : héros le moins vu à l'écran | 97,9 % | 99,5 % |

**Les conclusions ne changent pas.** Le mode `fixe` reste le bon choix, et il gagne le plus à la baisse de vitesse : la caméra ne traîne plus que de 2,3 tuiles derrière le héros, contre 6. Le mode `continu` tourne toujours autant (la rotation vient de la géométrie, quand le héros passe près du centre, pas de la vitesse) et garde 17 rotations brusques sur 20 graines. La zone morte calculée avec la vitesse du héros (v / ω_max) tombe de 5,7 à 2,5 tuiles à 90°/s.

## 6. Ce que montrent les planches

Les planches sont des captures Chromium sans tête (graine s1, zoom `proche`, 12 vignettes recadrées autour du héros), complétées par une mesure du glissement du pied d'appui sur les os animés. Le pied est compté « en appui » quand il est à moins de 0,06 tuile du sol, sur deux images de suite à 60 Hz.

| planche | glissement du pied d'appui, médiane (90e centile) | vitesse du héros |
|---|---|---|
| `planche-ligne-v4` | 0,12 (0,27) t/s | 4,0 |
| `planche-ligne-v9.1` | 0,16 (0,25) t/s, sur 9 échantillons seulement | 9,1 |
| `planche-virage-v4` | 0,17 (**1,48**) t/s | 4,0 |
| `planche-virage-v9.1` | 1,10 (**9,5**) t/s | 8,2 |
| `planche-montee-v4` | 0,07 (0,25) t/s | 3,6 |
| `planche-montee-v9.1` | 0,17 t/s, 4 échantillons | 7,9 |
| `planche-eau-v4` | 0,22 (0,58) t/s | 3,2 |
| `planche-eau-v9.1` | 0,23 (1,02) t/s | 8,2 |

Ce que j'y vois réellement :

- **Orientation juste.** En allant vers l'est, le héros montre l'épée et la cape derrière lui. Au retour vers l'ouest (virage, montée, gué), il présente le bouclier. Au milieu du demi-tour, il fait face à la caméra (t = 1,63 s à 4 t/s, t = 0,97 s à 9,1 t/s). Aucune image ne le montre de dos par rapport à sa marche.
- **Animation vivante.** Bras, épée et jambes changent de position d'une vignette à l'autre. L'épée et le bouclier restent dans la main à toutes les poses : la fusion en un seul maillage suit bien les os.
- **Les jambes se voient mal.** Vues d'en haut, elles disparaissent sous la grosse tête et le bouclier. La course se lit surtout au balancement des bras et au rebond, et une capture fixe ne montre ni la cadence ni le glissement. D'où la mesure sur les os.
- **Pieds qui glissent dans les virages.** C'est le défaut principal. Pendant la rotation, le héros court tout droit dans une direction différente de sa marche, donc le pied glisse de côté (90e centile 1,5 t/s à 4 t/s, 9,5 t/s à 9,1 t/s). En ligne droite, montée et gué, le pied est presque fixe (0,07 à 0,22 t/s pour 3,2 à 4 t/s).
- **Le mélange de deux allures fait glisser.** C'est mesuré : à 4 t/s, 73 % `Running_A` + 27 % `Running_B` donnait 1,2 t/s de glissement, contre 0,06 t/s avec `Running_A` seul. La maquette ne joue donc qu'une allure à la fois, avec un fondu bref (±5 % autour de la moyenne géométrique de deux allures voisines). Lors d'une première capture, avec une bande de ±10 %, la montée et le gué (3,6 t/s sur scories) restaient mélangés et glissaient à 0,22 t/s. Avec la bande resserrée, le glissement tombe à 0,07 t/s.
- **Changement d'allure brusque à la marche gravie.** La vitesse tombe de 3,6 à 1,85 t/s sur une tuile et le héros passe de la course à la petite course sans transition visible (vignettes t = 1,44 et t = 1,68 s), puis repart. On voit qu'il « peine », mais le passage est sec.
- **Pas d'enfoncement.** Le pied le plus bas reste toujours au-dessus du sol (au plus près : 0,006 tuile). En revanche, le héros **flotte** jusqu'à 0,75 tuile au-dessus de la tuile basse pendant qu'il franchit une marche. Sa cote est celle de la plus haute des 4 tuiles, interpolée sur le pas : c'est le comportement déjà documenté de `footprintBaseY`.
- **Dans l'eau, rien ne le montre.** Le héros court à la surface du gué : seul le ralentissement (2,35 t/s, petite course) signale l'eau. Il n'y a ni éclaboussure ni enfoncement.
- **Arrivée.** Le héros freine en 0,2 s et repasse sur `Idle` presque sans transition : l'épée se baisse d'un coup (dernière vignette de chaque planche).
- **À 9,1 t/s**, les vignettes ressemblent à celles à 4 t/s, car la pose de course est la même. La différence est la cadence (×2, un cycle en 0,4 s), qu'une image fixe ne montre pas.
- **Essai du clic en mode direct** (`direct-clic.jpg`) : le héros part au clic et le bandeau affiche bien la vitesse, les facteurs, le sol (« scories ») et l'animation.

## 7. A-t-on ce qu'il faut pour animer ?

**Oui, sans rien télécharger.** `Knight.glb` (KayKit Adventurers, CC0) contient 76 animations : la marche (A, B, C), la marche arrière, deux courses, les pas chassés en course, les esquives, les sauts, des attaques, des coups reçus et des morts. La maquette prouve trois choses :

1. **La fusion en un seul maillage tient** avec plusieurs animations. `mergeCharacter` est importée sans modification. Les accessoires rigides (épée, bouclier, casque, cape) sont liés à leur os dans la pose de repos et suivent donc n'importe quelle animation.
2. **L'asservissement de la cadence fonctionne.** La phase de chaque cycle est la distance parcourue divisée par la foulée (`gait.ts`). Le pied d'appui suit le sol à 0,06–0,12 t/s près en ligne droite, quelle que soit la vitesse instantanée (accélération, gué, marche).
3. **Deux pièges du moteur sont identifiés et contournés.** D'abord, `speedRatio = 0` combiné à `goToFrame` mélange l'image demandée avec l'image 0 : les jambes battent à moitié et les pieds glissent à la vitesse du héros. Ensuite, un `goToFrame` sur un groupe de poids nul produit des os en NaN, car le mélange des quaternions divise 0 par 0. La bonne méthode : groupes démarrés puis mis en pause, `goToFrame(image, true)` seulement sur les groupes de poids non nul.

Ce qui manque : une animation de pivot sur place (le héros tourne d'un bloc), une animation de passage à gué, une animation de montée de marche, et un fondu soigné vers `Idle`. Rien de cela n'empêche d'intégrer la vitesse et la course.

### Asset

`knight-anim.glb` (Idle, Walking_A, Running_B, Running_A) pèse **471 376 octets**, contre 341 072 pour l'asset actuel (+130 304, soit +38 %, environ 43 Ko par animation). Il est produit par la nouvelle option `--animations` de `tools/characters/build-knight.mjs`, dont la sortie par défaut est inchangée : je l'ai vérifiée octet par octet (`cmp` code 0) contre `public/characters/knight.glb`.

### Les trois autres personnages

| personnage | os | même liste d'os | même pose de liaison | animations, mêmes noms | Walking_A / Running_A (t/s) |
|---|---|---|---|---|---|
| Barbarian | 41 | oui | oui | 76, oui | 0,85 / 4,72 |
| Mage | 41 | oui | oui | 76, oui | 0,76 / 4,16 |
| Rogue | 41 | oui | **non** | 76, oui | 0,78 / 4,34 |
| Rogue_Hooded | 41 | oui | **non** | 76, oui | 0,77 / 4,23 |

Les quatre personnages partagent la même liste d'os et les mêmes 76 animations, nommées pareil. Le code d'animation est donc commun. La pose de liaison de Rogue diffère légèrement et chaque fichier porte sa propre copie des animations : il faut garder un asset par personnage et mesurer la vitesse naturelle de chacun (de 4,16 à 4,72 t/s pour la course). Ce n'est pas un nombre unique.

## 8. Ce que coûterait l'intégration

| fichier | changement |
|---|---|
| `src/core/navigation/movement.ts` (nouveau) | le modèle de `movement-model.ts` et ses témoins (environ 250 lignes, pur) |
| `src/core/navigation/pathfinding.ts` | facultatif : coût = `stepTime` (temps du modèle), sans état de virage (calcul ×2, gain 0,1 % en médiane, jusqu'à 17 %) ; eau testée sur les 4 tuiles de l'empreinte |
| `src/main.ts` | le `setInterval` de 110 ms est remplacé par une mise à jour à chaque image (`simulatePath` puis `sampleAt`), et `heroPos` (logique de jeu) devient l'ancre arrondie de la position continue ; un nouveau clic en cours de route repart de la position courante |
| `src/renderer/props-mesh.ts` | `renderHeroPawn` accepte une position fractionnaire et un cap ; cote interpolée comme `heroWorld` (maquette caméra) |
| `src/renderer/hero-character.ts` | ne plus jeter les animations de la liste gardée et les exposer (`groups`), les démarrer puis les mettre en pause, appliquer poids et image par la distance parcourue (`gait.ts`), en respectant les deux pièges du § 7 ; `mergeCharacter` ne change pas |
| `tools/characters/build-knight.mjs`, `public/characters/knight.glb` | liste par défaut `Idle,Walking_A,Running_B,Running_A`, +130 Ko |
| tests | `hero-character.test.ts` (animations gardées, poids sans NaN), témoins du modèle et des allures |
| `SPECS.md` | SPEC-NAV-003 (coûts : corriger 1,5 / 2,5·Δh, et coût en temps si retenu), SPEC-MAP-003 (position continue, cap, animation), nouvelle section « déplacement » (vitesse, facteurs, virage, accélération) |

Il faut compter une à deux journées pour la vitesse, le mouvement continu, l'orientation et la course, A* inchangé.

## 9. Avis sur le moment

**Maintenant, pour l'essentiel.** Il s'agit de la vitesse de base (4 t/s), du mouvement continu interpolé, de l'orientation, de la course asservie et des facteurs gué et relief.

- C'est un réglage d'échelle : la population de la carte sera calibrée sur lui (vitesse des monstres, portée d'alerte, temps pour fuir ou rattraper). Le changer après coup obligerait à tout recaler.
- La caméra retenue (`fixe`) en profite immédiatement : son retard tombe de 6 à 2,3 tuiles.
- C'est indépendant des monstres, peu coûteux, et la maquette a déjà levé les pièges du moteur.

**À l'étape de population**, il restera :

- l'A* au coût « temps », avec ou sans virage : gain médian de 0,1 à 0,5 % aujourd'hui, à reconsidérer quand des monstres ou des zones lentes rendront le chemin le plus rapide important ;
- les animations de combat, de fuite et d'esquive, et les trois autres personnages ;
- le pivot sur place animé, le gué visible (éclaboussures) et le fondu vers `Idle` ;
- l'éventuel réglage fin des facteurs de sol. Sur les cartes actuelles, ils pèsent peu : le gué ne couvre que 1,2 % des trajets et le marais n'apparaît pas.

## Rejouer

```
npx vite-node tools/move-demo/probe-animations.ts   # animations.md / .json
npx vite-node tools/move-demo/probe-terrain.ts      # terrain.md / .json
npx vite-node tools/move-demo/probe-camera.ts       # camera.md / .json (plusieurs minutes)
npx vite-node tools/move-demo/capture.ts            # planches, direct-clic.jpg, capture.json
npx vite --config tools/move-demo/vite.config.ts    # maquette jouable, http://localhost:5178/
```

## Non vérifié

- La cadence n'a été vue que sur des images fixes, et jamais sur le téléviseur : aucun outil vidéo sur cette machine. Le ressenti de 4 t/s contre 9,1 t/s reste à juger en direct.
- À 9,1 t/s, les mesures de glissement reposent sur 4 à 19 échantillons d'appui (l'appui de la course dure 40 ms à cette cadence).
- La formule A (`penalite`) n'a pas été capturée en planche, seulement mesurée.
- Le comportement du mélange d'animations de Babylon est établi par l'observation dans Chromium, pas par un témoin automatique (NullEngine).
- Les animations des trois autres personnages n'ont pas été chargées dans la maquette : seuls le squelette, les noms et les vitesses ont été comparés.
- Les performances (images/s) avec quatre héros animés n'ont pas été mesurées.
- Les facteurs de sol et de relief sont des propositions de game design, non mesurées sur des joueurs.
