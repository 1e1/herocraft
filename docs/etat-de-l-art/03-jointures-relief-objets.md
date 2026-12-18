# 03 — Jointures : objet↔relief, objet↔objet, et comment les tester

> **Avant de vous fier à ce chapitre** : lire les arbitrages et les errata de [README.md](README.md) (§ 3 et § 4), qui font foi en cas de désaccord.

> Voisins : génération d'architecture → 01 ; solvabilité/pathfinding → 02 ; rendu Babylon → 04 ; WC3/Myth II → 05 ; mesure des kits → 06.
> **[V]** page lue · **[E]** extrait de résultat de recherche seulement · **[I]** de mémoire, non vérifié.

## En une page

1. Une seule fonction `surfaceY(x, z)`, identique au mesh, sert à TOUT ce qui se pose. Aujourd'hui trois échelles cohabitent : 3,8 pour le terrain, 3,5 pour les props, 3,8 sans terrasses pour les bâtiments.
2. Pour l'architecture, passer à des hauteurs aux **coins** des tuiles (grille (W+1)×(H+1), comme les tilepoints de WC3). Une empreinte devient alors un ensemble de quads entiers, qu'on peut aplatir exactement.
3. Raccord au sol par défaut : **terrassement** de l'empreinte (plateau + fondu cosinus de 1 à 2 tuiles), plus une **jupe** enfoncée de 0,1 à 0,3. Socle visible de 0,6 à 1,2 de dénivelé ; refus au-delà, ou s'il y a une falaise ou de l'eau sous l'empreinte.
4. Ordre du pipeline : relief → érosion → placement → tampons → recalcul de pente, praticabilité et clearance → vérification de solvabilité (02) → mesh.
5. Les murs suivent le relief **en gradins**, avec un poteau de raccord à chaque changement de cote et le pied enfoncé. La porte est posée sur une bande terrassée au même niveau des deux côtés.
6. En mode terrasses, la pièce de falaise se choisit d'après la **signature des 4 coins** (16 cas, 6 formes). Rampes et escaliers sont des pièces typées.
7. Neuf défauts sont mesurables, chacun avec un seuil en unités monde (voir (f)).
8. Le cœur pur (Node) teste presque tout. `NullEngine` sert pour les vrais meshes et les rayons, Playwright pour ce qui n'existe qu'à l'image.

## État de l'art

### Terrassement sous empreinte (stamps, splines)
On ramène le terrain vers une cote cible dans un masque (une empreinte, ou une bande autour d'une spline), puis on le raccorde au relief d'origine par un fondu. Unreal applique ces changements dans une couche d'édition dédiée, donc on peut les recalculer à volonté. Forces : l'objet reste droit et le contact est propre. Limites : la pente change, donc le pathing aussi ; il faut borner le déblai et le remblai et gérer les tampons qui se chevauchent.
- *Landscape Splines in Unreal Engine*, Epic Games — https://dev.epicgames.com/documentation/unreal-engine/landscape-splines-in-unreal-engine **[V]**. Les points utiles : « smooth cosine-blended falloff on either side », Side/End Falloff, Raise Terrain (« roads on embankments ») et Lower Terrain, et l'obligation d'ajouter une Spline edit layer.
- Unity, *Set Height* et *Stamp Terrain* (Blend Amount, modes Min/Set/Max) — https://docs.unity3d.com/6/Documentation/Manual/terrain-StampTerrain.html **[E]**
- Houdini, *HeightField Project* et *Mask by Object* — https://www.sidefx.com/docs/houdini/heightfields/projection.html **[E]**. Je n'ai trouvé aucune recette officielle pour « aplatir sous un bâtiment » ; le forum SideFX propose de masquer par objet puis de régler la hauteur **[E]**.
- Jeux de construction. Cities: Skylines et Anno aplanissent sous les bâtiments. Manor Lords et Settlers posent des fondations qui épousent la pente. Age of Empires pose ses bâtiments droits, avec une texture de sol. Townscaper et Bad North n'ont pas de relief continu. **[I]**

### Routes sur relief
Galin, Peytavie, Maréchal, Guérin, *Procedural Generation of Roads*, CGF 29(2), Eurographics 2010, pp. 429–438 — https://perso.liris.cnrs.fr/egalin/Articles/2010-roads.pdf **[E]**. La méthode cherche un plus court chemin anisotrope pondéré (pente, rivières, forêts), **creuse** la route dans le terrain et instancie des modèles paramétrés (ponts, tunnels). Le PDF n'a pas pu être lu, donc le profil exact de déblai n'est pas vérifié. Pour herocraft : le tracé vient du pathing (→02), puis on applique un tampon-spline à cote lissée.

### Socles, jupes, alignement à la normale
Un socle est un bloc posé à la cote basse de l'objet, qui descend sous le point le plus bas du terrain. Une jupe prolonge les parois sous le sol. Ce sont les seules solutions qui ne touchent pas à la heightmap. On aligne sur la normale les petits objets organiques (rochers, souches), jamais l'architecture, qui paraît alors « glisser ». **[I]**

### Décalques et ancrage visuel
WC3 attache à chaque bâtiment une texture de sol, l'« ubersplat » (`UberSplatData.slk`, champ « Art – Ground Texture »), qui masque la ligne de contact — https://www.hiveworkshop.com/threads/building-ground-texture-ubersplat.311046/ **[E]**. On peut compléter par une ombre blob et une AO de contact cuite dans les couleurs de sommets **[I]**. Ces procédés corrigent la perception, pas la géométrie : un objet qui flotte de 0,1 reste détectable par les tests. Shaders → 04.

### Transitions par tuiles
- **Marching squares / dual grid.** Les pièces sont dessinées sur une grille décalée d'une demi-cellule, et chacune dépend des 4 cellules qui se touchent à son coin : 16 cas, ou 6 avec les rotations. Le « blob » sur grille simple a besoin des 8 voisins et d'environ 47 tuiles **[I]**. Source : Boris the Brave, *Quarter-Tile Autotiling*, 2023 — https://www.boristhebrave.com/2023/05/31/quarter-tile-autotiling/ **[V]** (« 6 tiles with rotation and 16 without »). L'article signale aussi les **tuiles ambiguës** et compte « 48 tiles » pour le blob. Il attribue la dual grid à un tweet d'O. Stålberg du 13/10/2021 **[E]**.
- **Tuiles de Wang.** Chaque arête porte une couleur, et deux arêtes voisines doivent avoir la même. L'article étend ensuite le codage aux coins, pour les objets qui débordent sur plusieurs tuiles. Cohen, Shade, Hiller, Deussen, *Wang Tiles for Image and Texture Generation*, ACM TOG 22(3), SIGGRAPH 2003 — https://graphics.uni-konstanz.de/publikationen/Cohen2003WangTilesImage/index.html **[E]**
- **Modules de coin (Townscaper, Bad North).** Des pièces de coin sont choisies d'après les données portées par les sommets, à la manière des marching cubes. Bad North scanne les arêtes de ses plus de 300 tuiles pour en déduire les connexions et stocke la navigabilité dans chaque tuile. Si la validation échoue, il revient à un état sauvegardé. T. Thompson, *How Townscaper Works: A Story Four Games in the Making*, Game Developer, 2022 — https://www.gamedeveloper.com/game-platforms/how-townscaper-works-a-story-four-games-in-the-making **[V]**. WFC → 01.
- **Falaises de WC3.** Un tilepoint par **coin** de tuile (257×257 pour une carte de 256), qui porte la hauteur, le niveau de couche et un drapeau rampe. Hive Workshop, *War3map.w3e – Terrain* — https://wiki.hiveworkshop.com/index.php/War3map.w3e_-_Terrain **[E]** (la page a répondu 502 à la lecture). La façon dont les modèles de falaise sont choisis n'est pas vérifiée **[I]** → 05.

### Kits modulaires objet↔objet
Les principes communs :
- une grille de référence et un pivot au centre de l'**empreinte**, pas du volume, pour que la rotation ne déplace pas la pièce ;
- des interfaces symétriques ;
- des murs **épais**, pour éviter le z-fighting des faces dos à dos ;
- des pièces dédiées aux coins intérieurs et extérieurs, et des piliers ou des arches pour cacher les mauvaises interfaces ;
- une densité de texels homogène, à ±25 % près.

Sources :
- I. London, *Modular Level Kit Design Considerations*, 2025 — https://ianlondon.github.io/posts/modular-level-kit-geometry **[V]**
- J. Burgess, N. Purkeypile, *Modular Level Design for Skyrim*, GDC 2013 — https://www.slideshare.net/JoelBurgess/gdc2013-kit-buildingfinal ; article : https://www.gamedeveloper.com/design/skyrim-s-modular-approach-to-level-design **[E]** (je n'ai pas vérifié s'il parle de Fallout 4).
- Babylon, `material.zOffset` / `zOffsetUnits` : l'offset par défaut dépend de la pente de la face, il est donc sans effet sur une face vue de face. Source : forum et TypeDoc `Material` **[E]**.

### Tests sans GPU
- *Running Babylon.js On A Server* — https://doc.babylonjs.com/setup/support/serverSide **[V]**. On crée le moteur avec `new NullEngine()`, et les tests font partie des usages prévus. Limites : pas d'`attachControl` ni de `DynamicTexture`, et il faut `xhr2` pour charger des fichiers. Le picking CPU sous NullEngine n'est pas documenté sur cette page **[I]**.
- Playwright, *Visual comparisons* — https://playwright.dev/docs/test-snapshots **[V]**. Il faut une baseline par navigateur et par plateforme (« rendering can vary based on the host OS, version, settings, hardware »). `threshold` vaut 0,2 par défaut. Playwright s'appuie sur pixelmatch **[E]**.

## Cours

### (a) Une seule `surfaceY`, fidèle au mesh

Ce que fait le code aujourd'hui :
- Il y a un sommet au **centre** de chaque tuile (`terrain-mesh.ts:173-185`), et la diagonale de chaque quad va de (x+1,y) à (x,y+1) (`:200-201`).
- Les terrasses passent par `computeMeshElevation` (`:53-64`), et l'eau profonde est forcée à `WATER_LEVEL×0,95` (`:180-182`).
- Les props utilisent `elevation×3,5`, sans terrasses (`props-mesh.ts:41,163`), et le pion fait une interpolation bilinéaire (`props-mesh.ts:258-261`).
- Le fantôme prend la moyenne de l'empreinte +0,15 (`building-renderer.ts:73-83`), alors que le bâtiment posé ne lit que la tuile en haut à gauche (`:116-117`).

```ts
// Cœur pur : partagé par mesh, objets et tests.
export function vertexY(t: TileData, c: ReliefCfg): number {
  const deep = t.isWater && !t.isShallowWater;
  const e = deep ? c.waterLevel : t.elevation;
  return (c.terraceMode ? terrace(e, c.K) : e) * c.heightScale * (deep ? 0.95 : 1);
}
export function surfaceY(X: number, Z: number, m: GeneratedMap, c: ReliefCfg): number {
  const gx = X / c.cell + (m.width - 1) / 2, gy = -Z / c.cell + (m.height - 1) / 2;
  const x0 = clamp(Math.floor(gx), 0, m.width - 2), y0 = clamp(Math.floor(gy), 0, m.height - 2);
  const u = gx - x0, v = gy - y0;
  const h = (dx: number, dy: number) => vertexY(m.tiles[y0 + dy][x0 + dx], c);
  return u + v <= 1
    ? h(0,0) + u * (h(1,0) - h(0,0)) + v * (h(0,1) - h(0,0))               // triangle i0,i2,i1
    : h(1,1) + (1 - u) * (h(0,1) - h(1,1)) + (1 - v) * (h(1,0) - h(1,1));  // triangle i1,i2,i3
}
```

Si un seul objet utilise sa propre formule, il apparaît un écart. Le test (g) le détecte en lançant des rayons sur le vrai mesh et en comparant à `surfaceY`.

**Centres ou coins ?** Avec des sommets aux centres, le bord d'une empreinte tombe **au milieu** des quads. Il n'est donc jamais plan, même après terrassement.

```
 centres (actuel)            coins (proposé)
 o---o---o---o               +---+---+---+
 | ┌─────┐ |                 |###|###|   |   empreinte = quads entiers,
 o-│-o---│-o  bord à mi-quad  +---+---+---+   coins fixés → faces planes
 | └─────┘ |                 |###|###|   |
 o---o---o---o               +---+---+---+
```

Recommandation : garder les données de jeu par tuile (pathing, biome) et dériver un champ `cornerY[(W+1)×(H+1)]`.
- En mode organique, chaque coin prend la moyenne des 4 tuiles voisines.
- En mode terrasses, il prend le **max** de leurs niveaux, ce qui garde les plateaux plats.

Le mesh est construit sur ces coins, et `surfaceY` interpole dans le quad de la tuile. C'est le modèle des tilepoints de WC3 **[E]** ; les tampons écrivent dans `cornerY`.

Attention : la fonction `terrace()` actuelle ajoute `smoothstep(frac)·0,25/K` au palier. Le plateau varie donc de 0,25·3,8/K, soit **0,14 pour K = 7**. Pour poser de l'architecture, utiliser des niveaux entiers : `level = floor(e·K)` et `Y = level·3,8/K`.

### (b) Terrassement d'une empreinte W×H

```
  ~~~~...                             ...~~~~     ~ terrain d'origine
         ...=========================...          = plateau Y0, . fondu
        |<-r->|<----- empreinte ---->|<-r->|
```

**Cote du plateau Y0**
- Mode organique : la **médiane** des `cornerY` de l'empreinte, qui minimise le total déblai + remblai. S'il y a une porte, prendre plutôt la cote du sol devant la porte.
- Mode terrasses : le niveau entier **majoritaire**, sans jamais créer de demi-palier.
- Quai et pont : la cote est imposée (niveau de l'eau, culée).

**Fondu**
- d = distance de Tchebychev à l'empreinte, en tuiles.
- `w(d) = 0,5·(1 + cos(π·d/r))` si d < r, sinon 0 (c'est le fondu cosinus d'Unreal **[V]**).
- Nouvelle hauteur : `y' = y + w·(Y0 − y)`.
- r = 1 pour une tuile isolée, 2 au-delà de 2×2. En mode terrasses, r = 0.

**Bornes**
- Refuser si `max|Y0 − cornerY| > 0,6` (≈ 1 palier pour K = 7).
- Refuser si l'empreinte ou son fondu touche de l'eau profonde, de la lave ou une tuile `isCliff` (sauf quai et pont).

**Ordre et déterminisme**
- Appliquer les tampons dans l'ordre de leur id. Là où deux tampons se recouvrent, le poids le plus fort l'emporte.
- Ensuite, recalculer `slope`, `isCliff`, `walkable` et `clearance`, puis revérifier le chemin 2×2 (→02).
- Toujours **après** l'érosion : sinon l'érosion défait les plateaux.

### (c) Socle, terrassement ou refus

Notations : `minG` et `maxG` sont les extrêmes de `cornerY` sur l'empreinte, et Δ = maxG − minG.

Hauteur du socle : `hSocle = Y0 − minG + embed`, avec `embed` ∈ [0,1 ; 0,3].

```
   ┌──────── bâtiment ────────┐   Y0
   │▓▓▓▓▓▓▓▓▓▓ socle ▓▓▓▓▓▓▓▓▓│
 ~~│~~~~~~~                    │   ← terrain
   │        ~~~~~~~~~~~~~~~~~~~│~~~
   └───────────────────────────┘   minG − embed
```

| Δ (unités monde, échelle 3,8) | Mode organique | Mode terrasses | Murs / palissades |
|---|---|---|---|
| ≤ 0,15 | pose directe + jupe 0,1 | pose directe | pose directe |
| 0,15 – 0,6 | **terrassement** (r = 1–2) + jupe | socle bas si même niveau, sinon ligne suivante | gradins (pas 0,25) |
| 0,6 – 1,2 | **socle visible** + terrassement partiel ≤ 0,3 | refus (sauf pièce « à cheval ») | gradins + poteaux, ou mur de soutènement |
| > 1,2, ou falaise, eau profonde ou lave | **refus** | **refus** | le mur s'interrompt sur une pièce d'extrémité |
| porte | seuil = Y0, terrasser 1×2 tuiles devant | idem, même niveau | bande terrassée des 2 côtés |

### (d) Mur d'enceinte sur relief

Construction, segment par segment :
1. La polyligne suit les **arêtes** des tuiles, à raison d'un segment par tuile.
2. Base du segment : `b_i = quantize(min(surfaceY aux 2 extrémités), 0,25)`. Le pied descend à `b_i − embed`.
3. Si `b_i ≠ b_{i+1}`, on pose un **poteau** de raccord. Sa base est à `min(b) − embed` et son sommet à `max(b) + hMur + chapeau`.
4. Si l'écart dépasse 1 palier, on coupe le mur ou on ajoute un escalier de courtine.
5. Pour une porte, on terrasse une bande de 1×3 tuiles en travers du mur, à la cote du seuil. Puis on vérifie l'écart sol↔seuil à 0,75 devant et à 0,75 derrière.

```
      ┌──┐
 ┌────┤P │            P = poteau de raccord
 │    │  ├──────┐
~│~~~~│  │~~~~~~│~~~  les pieds descendent sous le terrain ~
 └────┴──┴──────┘
```

Un mur **cisaillé**, qui suit la pente, coûte moins cher, mais il déforme les briques et le chemin de ronde n'est plus horizontal : à réserver aux palissades. Test de fermeture de l'enceinte : dans le graphe des segments (la porte compte comme un segment), tous les nœuds doivent avoir un degré 2, et il ne doit y avoir qu'un seul cycle.

### (e) Falaises en mode terrasses : signature des 4 coins

On note L les niveaux des coins NO, NE, SE, SO. On pose `base = min(L)`, puis `sig = Σ (L_k > base) << k`.

| sig | forme | pièce |
|---|---|---|
| 0 | plat | sol |
| 1, 2, 4, 8 | 1 coin haut | coin extérieur |
| 3, 6, 12, 9 | 2 coins adjacents hauts | falaise droite |
| 5, 10 | 2 coins opposés hauts (selle) | **ambigu** : à éliminer dès la génération |
| 7, 11, 13, 14 | 3 coins hauts | coin intérieur |
| 15 | impossible (base = min) | — |

Si `max(L) − base > 1`, on empile des pièces d'un palier (WC3 crée des couches successives **[E]**) ou on refuse.

**Rampe** : c'est un drapeau sur la tuile. Elle n'est valide que sur une signature droite, prolongée sur 2 tuiles dans le sens de la pente, avec exactement 1 palier d'écart. Ses bords sont alignés sur les falaises voisines.

**Escalier** : même contrat que la rampe, avec des marches de hauteur palier/n.

### (f) Taxonomie des défauts (tolérances par défaut, 1 tuile = 1)

On échantillonne au pas de 0,25 dans l'empreinte, plus les 4 coins.

| Défaut | Mesure | Seuil |
|---|---|---|
| Flottant | `max(baseY − surfaceY)` | > 0,02 |
| Enterré | `max(surfaceY − baseY)` hors jupe | > embed + 0,05 |
| Fente | distance entre sockets appariés ; trou entre le pied du mur et le terrain | > 0,01 |
| Chevauchement | profondeur de pénétration OBB/OBB (SAT) entre objets non autorisés | > 0,02 |
| Z-fighting | faces de meshes distincts : `|n₁·n₂| > 0,999`, distance de plan < 0,002, projections qui se recouvrent | toute occurrence |
| T-junction | sommet à moins de 1e-4 d'une arête d'un mesh soudé (terrain + jupes) sans en être un sommet | toute occurrence |
| Socket orphelin | aucun partenaire compatible à 0,01 près, et pas marqué `end` | toute occurrence |
| Porte sur le vide | `|surfaceY(±0,75) − seuilY|`, tuile praticable et atteignable (→02) | > 0,08 ou inatteignable |
| Seuil décalé | `|seuilY − solIntérieurY|` | > 0,03 |

### (g) Le harnais

| Couche | Assertions | Outil |
|---|---|---|
| **Cœur pur** (Node, sans Babylon) | `surfaceY`/`cornerY`, tampons et bornes, table (c), gradins et poteaux, signatures (e), sockets, SAT des OBB, fermeture d'enceinte, portes atteignables : tout le tableau (f) sauf le z-fighting et les T-junctions, sur N graines | vitest + balayage de graines |
| **NullEngine** | vrais meshes après transformations et instances : AABB du monde, extraction de sommets (z-fighting, T-junctions), rayons verticaux `scene.pickWithRay` contre `terrain_diorama` comparés à `surfaceY` (écart < 1e-4), chargement glTF via xhr2 | `new NullEngine()` **[V]** ; picking CPU **[I]** à valider |
| **Capture** | z-fighting effectivement visible, splats, ombres blob, AO de contact, lisibilité de trois quarts | Playwright `toHaveScreenshot`, caméra fixe, 3 à 5 graines, baseline générée dans le conteneur de CI |

Les captures dépendent du GPU, du pilote et de l'OS **[V]**, et un `threshold` lâche cache justement les fentes de 1 à 2 pixels. Elles servent de filet de sécurité, jamais de preuve d'une jointure.

## Comparatif pour herocraft

| Solution | Rendu | Impact pathing | Coût | Organique | Terrasses |
|---|---|---|---|---|---|
| Terrassement | ★★★ | modifie la pente → recalcul + 02 | moyen | ★★★ | ★★ (r = 0, niveaux entiers) |
| Socle / jupe | ★★ (style maquette) | nul | faible | ★★★ | ★★★ |
| Alignement à la pente | ★ (faux pour les bâtiments) | nul | très faible | props seulement | ✗ |
| Gradins (murs) | ★★★ (style WC3) | nul | moyen (poteaux) | ★★★ | ★★★ |
| Refus | — | nul | très faible | garde-fou | garde-fou |

**Recommandation : combiner les solutions selon le dénivelé.**
- **Jupe** sur tout objet : elle ne coûte rien.
- **Terrassement** jusqu'à 0,6 de dénivelé : il donne le rendu « posé » de WC3.
- **Socle visible** entre 0,6 et 1,2, là où un terrassement casserait le pathing.
- **Refus** au-delà, ou sur une falaise ou de l'eau : le générateur réessaie ailleurs, ce qui préserve la solvabilité.
- **Gradins** pour les murs.
- **Alignement à la pente** uniquement pour les props organiques.

En mode terrasses, le terrassement revient à tout poser sur le niveau entier majoritaire. Comme tout passe par `surfaceY`, les deux modes partagent les mêmes tests.

## Pièges connus

- Échelles divergentes (3,5 contre 3,8, et terrasses ignorées par les objets : `props-mesh.ts:41`, `building-renderer.ts:117`). C'est la source principale des objets flottants ou enterrés.
- Interpolation bilinéaire sur un mesh triangulé : l'écart atteint la moitié de l'écart entre les diagonales du quad, ce qui se voit sur les pentes raides.
- Terrasser sans recalculer `walkable`, `clearance` et le chemin 2×2 casse sans bruit la garantie du commit `37bef29`.
- Le smoothstep des terrasses laisse des plateaux qui ne sont pas plats (0,14 pour K = 7) : il faut une jupe de toute façon.
- Les selles diagonales (sig 5 et 10) n'ont pas de bonne pièce : les éliminer à la génération.
- Une dalle coplanaire au terrain aplani produit du z-fighting : la décaler de 0,005, car `zOffset` est inefficace sur une face vue de face **[E]**.

## À lire en premier

1. I. London, *Modular Level Kit Design Considerations* (2025) : pivots, épaisseurs, coins, z-fighting. ~15 min.
2. Boris the Brave, *Quarter-Tile Autotiling* (2023) : marching squares, dual grid, ambiguïtés. ~15 min.
3. Epic, *Landscape Splines in Unreal Engine* : fondu cosinus, Raise/Lower Terrain, couche d'édition. ~10 min.
4. T. Thompson, *How Townscaper Works* (2022) : modules de coin, navigabilité par tuile, validation et retour en arrière. ~12 min.
5. Babylon, *Running Babylon.js On A Server* + Playwright, *Visual comparisons* : l'outillage du harnais. ~10 min.
