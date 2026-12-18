# 05 — Habiller un plateau à la manière de Warcraft III et Myth II

> **Avant de vous fier à ce chapitre** : lire les arbitrages et les errata de [README.md](README.md) (§ 3 et § 4), qui font foi en cas de désaccord.

Légende des preuves : **[V]** page lue ; **[E]** extrait de moteur de recherche seulement (page inaccessible : Hive Workshop renvoie 403/502, classic.battle.net et web.archive.org sont injoignables depuis l'outil) ; **[I]** inféré.

Voir aussi : 01 (génération d'architecture, grammaires, WFC), 02 (solvabilité, pathfinding), 03 (jointures relief/objets : terrassement, socles, tuiles de falaise), 04 (rendu Babylon), 06 (mesure des kits).

## En une page

1. Plateau fixe 54×30 tuiles carrées, relief en terrasses entières : chaque bord de terrasse est une falaise, franchissable seulement par une rampe typée (WC3).
2. Le pathing vit sur une grille plus fine que la tuile, en couches séparées marche / construction (WC3 : 4×4 cellules par tuile) ; un héros 2×2 a besoin de couloirs dégagés d'au moins 2 tuiles.
3. Chaque objet de décor est un « doodad » : modèle, masque de pathing, décalque de sol, inclinaison max, variantes, plage d'échelle, états vivant/détruit.
4. Ordre des passes : relief → architecture (salles, couloirs) → pathing figé et vérifié (A*) → décor bloquant → décor d'ambiance non bloquant → peinture du sol en dernier.
5. Le type de sol (passabilité) est une donnée distincte de sa couleur (Myth II) ; la couleur sert de guidage, jamais de seule vérité.
6. Un bâtiment ou une ruine remplace le sol sous son empreinte au lieu de s'y superposer (Myth II), et apporte son décalque (ubersplat WC3).
7. Lisibilité : le décor bloquant borde le jeu, il ne l'encombre pas ; les petits props n'ont pas de pathing ; un camp se signale par son habillage.
8. Tout effet persistant (sang, débris) ne change que la couleur, jamais le pathing (Myth).

## État de l'art

### WC3 — relief

- Le terrain est une grille de tilepoints (sommets) de 7 octets : hauteur continue `ground_height` + niveau de falaise discret `layer` (4 bits). Hauteur finale = `(ground_height − 8192 + (layer − 2)·512)/4`. **[E]** https://wiki.hiveworkshop.com/index.php/War3map.w3e_-_Terrain
- Drapeaux de tilepoint : `0x0010` rampe, `0x0020` blight, `0x0040` eau, `0x4000`/`0x0080` bordure. **[V]** https://867380699.github.io/blog/2019/05/09/W3X_Files_Format
- Une tuile = 128 unités monde ; sous-grille de 32 unités (donc 4 sous-cellules par côté). **[E]** https://www.hiveworkshop.com/threads/we-how-big-in-range-is-one-tile-in-the-world-editor.270351 — cohérent avec la taille du `.wpm` **[V]** ci-dessous.
- Choix du modèle de falaise par les hauteurs relatives des 4 coins, codées en lettres (A/B/C = 0/1/2 niveaux, L/H/X avec rampe) → chaîne type « AABB » ; variations 0–7, repli sur la plus haute disponible. **[E]** https://corepunch.github.io/openwarcraft3/architecture/map-renderer/ (réimplémentation tierce, page 404 à la lecture) et wiki Hive ci-dessus. Environ 94 modèles dans `Doodads/Terrain/Cliffs` et 32 dans `CliffTrans` **[E]** (fil Hive). Détails de construction des tuiles de falaise : voir 03.
- Une tuile est une rampe quand ses 4 sommets portent le drapeau rampe. **[E]** même source openwarcraft3.
- Les tutoriels conseillent d'éviter les falaises « naturelles » Blizzard (« ugly ») au profit des outils raise/lower/smooth, et de couvrir les bords de rampe avec des doodads. **[V]** https://world-editor-tutorials.thehelper.net/cat_usersubmit.php?view=32561
- Constructibilité selon pente, falaise ou rampe : **non confirmée pour WC3**. Ce qui est sourcé : `MaxSlope` dans MiscData.txt limite l'outil de pente de l'éditeur **[E]** ; dans StarCraft II, la rampe a une empreinte No Build et ses bords comptent comme falaise **[E]** (SC2Mapster). Transposer cette règle à WC3 reste **[I]**.

### WC3 — jointure objet-sol

- Champs d'un doodad : `maximumPitchAngleDegrees`, `maxRollAngleDegrees`, `fixedRotation` (−1 = libre), `pathingTexture`, `hasAShadow`, `placeableOnCliffs`, `placeableOnWater`, `walkable`, `floats`, `variations`, `minimumScale`/`maximumScale`, `canPlaceRandomScale`, `showInFog`, couleur minimap, teinte. Exemple « Rocks » (Ashenvale) : pitch/roll 0, 10 variations, échelle 0,8–1,2, `PathTextures\4x4Default.tga`, ombre oui, posable sur falaise et eau. **[V]** https://cdn.jsdelivr.net/npm/war3-objectdata@0.2.3/dist/cjs/generated/doodadsdata.json
- Un pitch/roll positif fait épouser la pente au doodad ; avec 0, il reste vertical. **[V]** thehelper (ci-dessus). `fixedRotation ≥ 0` verrouille l'orientation. **[E]** https://www.hiveworkshop.com/threads/terraining-principles-of-pitch-roll.210500/
- Sols : progression terre → herbe rase → herbe → herbe sombre (« Huge grass doesn't grow besides dirt »), transitions douces. **[V]** thehelper.
- Ubersplat : la texture de sol sous un bâtiment se définit dans « Art - Ground Texture », un identifiant de `Splats\UberSplatData.slk`. **[E]** https://www.hiveworkshop.com/threads/building-ground-texture-ubersplat.311046/
- Ombres de bâtiment, « terrain deformation », enfoncement de la base des modèles : **aucune source trouvée**.

### WC3 — pathing

- `war3map.wpm` : `largeur×4` × `hauteur×4` cellules, 1 octet chacune. Drapeaux : `0x02` non marchable, `0x04` non volable, `0x08` non constructible, `0x20` blight, `0x40` pas d'eau. **[V]** https://867380699.github.io/blog/2019/05/09/W3X_Files_Format
- Textures de pathing en TGA 32 bits ; canal à 255 = bloqué (R marche, G vol, B construction). `0000FF` non constructible, `FF00FF` non constructible et non marchable, `FFFFFF` tout bloqué. Bâtiment type : centre magenta, liseré bleu « to prevent stack ». **[E]** https://www.hiveworkshop.com/threads/pathing-blockers.270468 , https://www.hiveworkshop.com/threads/pathing-map-tutorial.123358/
- 4 types de pathing blockers : Ground, Air, Both, Line of Sight. **[E]** https://www.hiveworkshop.com/threads/how-to-create-melee-maps.187652
- Ponts et portes : un destructible marchable et non un doodad. Deux textures de pathing (vivant / mort) ; l'éditeur efface le pathing du terrain sous un destructible marchable ; on ajoute des blockers sur les flancs et des plateformes invisibles pour la hauteur. **[E]** https://www.hiveworkshop.com/threads/how-to-make-a-bridge-walkable.268236/ , https://www.hiveworkshop.com/threads/information-about-bridges.228324/
- Collision des unités : l'empreinte de pathing d'une unité est un carré dimensionné par sa taille de collision ; les grosses unités passent plus mal. **[V]** https://us.forums.blizzard.com/en/warcraft3/t/pathing-algorithm/3786 . La collision n'est « que vaguement liée » à la taille de pathing réelle, qui est un rectangle ; « Collision Maximum Radius » = 200 par défaut (sources en désaccord). **[E]** https://www.hiveworkshop.com/threads/pathing-collision-size-values-into-real-values.271205/ . Lien chiffré entre collision et cellules de 32 : **non confirmé**.
- Cas solvabilité / A* : voir 02.

### WC3 — level design mêlée

- Ne pas entasser rochers et doodads à pathing dans un couloir, cela le rétrécit ; retirer le pathing des petits props (Shift à la pose) ; contrôler avec l'overlay P. **[E]** Hive « How to create melee maps » ; règle des petits props **[V]** thehelper.
- Les camps de creeps sont « the meat and potatoes » des cartes ; leur emplacement doit suivre les routes de creeping de chaque race. **[E]** https://www.hiveworkshop.com/threads/melee-mapping-the-reasons-behind-common-aspects-of-competitive-1v1-maps.304710
- Guide Blizzard : camps à l'écart des routes principales pour éviter l'aggro accidentelle ; trois niveaux (vert/orange/rouge) et le joueur doit pouvoir estimer le butin « just by looking at the camp ». **[E]** https://classic.battle.net/mod/dev/melee.shtml
- La plupart des emplacements de base et des boutiques neutres sont gardés par des creeps, avec des camps de plus en plus difficiles. **[V]** https://gamedeveloper.com/design/you-re-creepin-me-out-some-thoughts-about-creep-camps-in-rts-multiplayer
- Les huttes neutres servent surtout de décoration de camp. **[E]** https://warcraft.wiki.gg/wiki/Hut
- Je n'ai trouvé aucun chiffre WC3 de distance ou de densité de décor.

### Myth II — relief et sol

- Le terrain est un mesh 3D de cellules carrées, chacune coupée en deux triangles. La couleur est peinte à la main dans Photoshop « comme une photo aérienne », et le sang modifie la color map de façon destructive. **[V]** https://www.gamedeveloper.com/design/postmortem-bungie-s-i-myth-the-fallen-lords-i-
- Certaines cellules portent un type de terrain qui indique leur impraticabilité. Le terrain « ne change jamais », ce qui permet de précalculer les chemins. **[V]** https://en.wikipedia.org/wiki/Myth:_The_Fallen_Lords
- « Slope » et « steep » décident de la praticabilité. Les Ghols passent sur slope mais pas sur steep, les autres marcheurs ne passent sur aucun des deux, les flottants passent partout. Un thrall marche en eau profonde, pas un guerrier. Les mappeurs mettent une bordure steep autour des zones en pente, et les vitesses par terrain se règlent par type d'unité. **[V]** https://tain.projectmagma.net/forum/viewtopic.php?p=41160
- La carte de terrain s'exporte en niveaux de gris (eau, herbe, bords infranchissables en vol), s'édite, puis se réimporte. L'eau (« media ») doit aussi être peinte sur la color map, avec une couleur qui dépend de la turbidité et du ciel. **[V]** https://carnage.bungie.org/myth/forge/forge.forum.pl?read=79
- Il faut beaucoup de retouches manuelles aux transitions entre zones steep et infranchissables. **[E]** https://totalcodex.net/forum/viewtopic.php?p=41526

### Myth II — architecture et décor

- Fear importe les modèles polygonaux (maisons, piliers, murs). Loathing modifie le relief, l'éclairage et les types de terrain, et place structures, scenery et monstres. **[V]** postmortem ci-dessus ; https://en.wikipedia.org/wiki/Myth_II:_Soulblighter
- Un modèle peut supprimer les cellules de mesh sous lui (sans obligation), ce qui évite le clignotement. Selon un mappeur, les unités contournent mieux ces modèles. Fichiers d'un modèle : `.geom`, `.mode`, `.256`, `.core`. **[V]** https://totalcodex.net/forum/viewtopic.php?p=655
- Soulblighter ajoute des modèles mobiles : moulin, pont-levis. **[V]** Wikipedia Myth II.
- Physique : les objets réagissent entre eux et au terrain, et des débris projetés peuvent blesser des unités. **[V]** Wikipedia TFL ; **[E]** https://www.giantbomb.com/games/3030-5807/
- Des cadavres et des restes jonchent le sol après les combats (Myth II/III). **[E]** Giant Bomb et critiques.
- **Non confirmé** : aplatissement du mesh sous un modèle, passabilité propre aux modèles, scenery en sprites, destruction de scenery. Les outils trouvés (mythextract) ne documentent pas ces tags. **[V]** https://github.com/jwheare/mythextract

### Lisibilité d'un plateau habillé

- Aucune unité, au sol ou en vol, ne doit pouvoir s'enfoncer dans un doodad ; si c'est le cas, on supprime le doodad. Toujours laisser du pathing derrière les lignes de ressources, et tester les blockers aériens empilés. **[V]** https://news.blizzard.com/en-us/article/20521249/mastering-mapmaking-part-two (SC2)
- Les falaises partiellement praticables se couvrent de doodads bloquants, ou de pathing désactivé à condition qu'il soit « clair que c'est infranchissable ». **[E]** https://code.tutsplus.com/starcraft-ii-level-design-introduction-and-melee-maps--gamedev-3304t
- Détails cohérents avec le thème, sans quoi le décor devient « a confusing mess » ; teintes d'éclairage subtiles pour ne pas brouiller l'identification des unités ; un sol rocheux suggère une fondation constructible. **[V]** https://code.tutsplus.com/starcraft-ii-level-design-aesthetic-design-and-editor-tips--gamedev-3312t
- Une salle offrant cinq sorties d'un coup est difficile à lire. **[E]** https://blendogames.com/news/post/2026-06-xx-leveldesign_readability/
- Une bande de pente « interdite » évite les inclinaisons ambiguës (marchable < 35°, rien entre 30 et 45°). **[E]** même recherche, contexte FPS.
- Bad North (îles en WFC) : voir 01. Je n'ai trouvé aucune source sur la lisibilité dans HeroQuest ou Age of Empires II.

## Cours

### Modèle de données d'un doodad adapté au projet

Inspiré de WC3 `doodadsdata` [V] ; les unités sont adaptées à la grille du projet [I].

```ts
interface DoodadDef {
  id: string; kit: string;                // modèle low-poly (voir 06)
  footprint: { w: number; h: number };    // en tuiles
  pathMask: {                             // en sous-cellules (proposition : 2×2 par tuile)
    walk: Uint8Array;                     // 1 = bloque la marche
    build: Uint8Array;                    // 1 = interdit la pose d'autres objets
    sight?: Uint8Array;                   // bloque la ligne de vue (blocker LoS WC3)
  } | null;                               // null = prop d'ambiance
  groundDecal?: { tex: string; radius: number };  // ubersplat
  maxTilt: { pitch: number; roll: number };       // 0 = reste vertical (bâti), >0 = épouse la pente (végétation)
  fixedRotation: number | null;           // null = rotation libre par pas de 90°
  variants: number; scale: [number, number];
  placeableOnCliff: boolean; placeableOnWater: boolean;
  role: 'structure' | 'blocker' | 'ambient' | 'landmark';
  states?: { alive: StateDef; dead: StateDef };   // pathMask par état (pont, porte, barricade)
  sinkDepth?: number;                     // enfoncement de la base (proposition, voir 03)
}
```

### Ordre des passes d'habillage

1. Relief en terrasses, puis rampes typées (WC3 [V/E]).
2. Architecture : salles et couloirs, empreintes réservées (voir 01).
3. Gel du pathing de base et vérification A* spawn → objectif (voir 02).
4. Structures et blockers : chaque pose écrit son `pathMask` puis on revérifie A*. Si le chemin est rompu, on rejette la pose (proposition).
5. Props d'ambiance (`pathMask = null`) : aucune vérification nécessaire.
6. Décalques (ubersplats) puis peinture du sol par type (Myth : le sol se peint à la fin, eau comprise [V]).
7. Effets persistants : couleur seulement (Myth [V]).

### Règles de densité (toutes « proposition », faute de chiffres sourcés)

- Couloir : largeur libre ≥ 2 tuiles, aucun doodad bloquant dans la bande médiane.
- Salle : pas plus de 15 % des tuiles marchables occupées par des blockers, et une bande périphérique de 1 tuile réservée au décor bloquant.
- Ambiance : 1 prop pour 3 à 5 tuiles, regroupés par 2–4 plutôt que dispersés.
- Un landmark (élément haut et unique) par salle typée, visible depuis l'entrée.
- Au plus 3 sorties lisibles par salle (blendo [E]).

### Schéma : salle 7×7 avec camp de monstres (gauche) et ruine (droite)

```
 Camp                      Ruine
 # # # = = # #             # # # = = # #
 # t . . . b #             # R R . . r #
 # . c c . . #             # R . . : . #
 = . c F c . =             = . . : L : =
 # . c c . . #             # r . : : . #
 # b . . . t #             # R R . . p #
 # # # # # # #             # # # # # # #
```

Légende : `#` mur/falaise ; `=` ouverture de couloir (2 tuiles) ; `.` sol marchable ; `F` feu de camp (landmark, bloquant) ; `c` emplacement de monstre 2×2 regroupé autour du feu ; `t` tente/hutte (blocker en coin) ; `b` caisses/bannières (ambiance, sans pathing) ; `R` pan de mur ruiné (blocker collé au mur) ; `r` gravats (ambiance) ; `:` décalque de dallage brisé ; `L` statue renversée (landmark) ; `p` pilier détruit (état « dead », marchable).

Le camp est en retrait de l'axe des deux ouvertures (règle WC3 « tucked away » [E]), et sa taille se lit à son habillage [E]. Les blockers restent sur la bande périphérique, et l'axe entre les deux `=` reste libre sur 2 tuiles.

## Règles transposables

1. Relief en niveaux entiers ; une falaise ne se franchit que par une rampe explicite (4 coins marqués). Origine : WC3. Preuve : [V] drapeau rampe, [E] règle des 4 coins.
2. Modèle de bord choisi par la signature des 4 coins (« AABB »), variante tirée par graine. Origine : WC3. Preuve : [E].
3. Pathing plus fin que la tuile, en couches indépendantes marche/vol/construction. Origine : WC3. Preuve : [V].
4. Tout bâtiment apporte un masque de pathing (cœur bloqué, liseré non constructible) et un décalque de sol. Origine : WC3. Preuve : [E].
5. Petits props sans pathing ; le décor bloquant ne réduit jamais un couloir sous 2 tuiles. Origine : WC3. Preuve : [V]/[E] ; le seuil de 2 tuiles est [I].
6. Bâti et rochers restent verticaux (pitch/roll = 0), la végétation peut épouser la pente. Origine : WC3. Preuve : [V].
7. Ponts, portes et barricades sont des destructibles avec un pathing vivant et un pathing mort ; le pathing du sol est effacé dessous. Origine : WC3. Preuve : [E].
8. Le type de terrain est séparé de la couleur ; une bordure « steep » entoure les pentes ; la passabilité dépend du type d'unité. Origine : Myth II. Preuve : [V].
9. Ordre : relief → architecture → pathing → décor → sol peint en dernier. Origine : Myth II et WC3. Preuve : [I].
10. Un modèle remplace le sol sous son empreinte. Origine : Myth II. Preuve : [V] (optionnel dans Myth).
11. Pathing figé puis vérifié par A* ; les effets persistants ne touchent que la couleur. Origine : Myth. Preuve : [V].
12. Transitions de sol par paliers (terre → herbe rase → herbe → herbe sombre), et doodads pour masquer les jointures. Origine : WC3. Preuve : [V].

## Pièges connus

- Les falaises WC3 ne bloquent pas toujours le pathing : il faut des blockers explicites. [E] https://www.hiveworkshop.com/threads/why-are-walls-cliffs-so-picky-to-work-with.354878 — chez nous, le masque de falaise doit être écrit, pas déduit du rendu.
- Un doodad ne peut pas être rendu marchable, seul un destructible le peut. [E] — ne pas mélanger « prop » et « traversable » dans un même type.
- Unités qui s'enfoncent dans le décor, car le masque est plus petit que le modèle. [V] SC2 — vérifier masque ⊇ emprise visuelle au sol (voir 06).
- Blockers empilés qui piègent des unités. [V] SC2.
- Les transitions steep/infranchissable demandent beaucoup de retouches manuelles. [E] Myth — elles doivent être générées par règle.
- Teintes d'éclairage trop fortes qui brouillent la lecture des unités. [V] SC2 (voir 04).

## À lire en premier

1. Postmortem Myth TFL, https://www.gamedeveloper.com/design/postmortem-bungie-s-i-myth-the-fallen-lords-i- (15 min).
2. Format W3X (`w3e`, `wpm`, `doo`), https://867380699.github.io/blog/2019/05/09/W3X_Files_Format (20 min).
3. Données de doodads WC3, https://cdn.jsdelivr.net/npm/war3-objectdata@0.2.3/dist/cjs/generated/doodadsdata.json (10 min, survol d'entrées).
4. Terraining avancé, https://world-editor-tutorials.thehelper.net/cat_usersubmit.php?view=32561 (10 min).
5. Mastering Mapmaking part two (SC2), https://news.blizzard.com/en-us/article/20521249/mastering-mapmaking-part-two (8 min).
