# 01 — Générer de l'architecture et des aménagements cohérents

> **Avant de vous fier à ce chapitre** : lire les arbitrages et les errata de [README.md](README.md) (§ 3 et § 4), qui font foi en cas de désaccord.

> Chapitre d'état de l'art + cours pour le « générateur d'architecture » de herocraft.
> Hors sujet ici, traité ailleurs : solvabilité et pathfinding → `02` ; jointures relief/objets → `03` ; rendu Babylon et assets → `04` ; analyse WC3 / Myth II → `05` ; mesure des kits → `06`.
>
> Légende des références : **[V]** page lue ; **[E]** vue seulement en extrait de résultat de recherche ; **[I]** de mémoire, non vérifiée.

## En une page

1. Aucun jeu cité ne génère tout son décor avec un seul algorithme : tous font **du grossier vers le fin** (Caves of Qud, Unexplored, Spelunky).
2. Pour herocraft : **un gabarit paramétré par type de salle** (ancre, dépendances, enceinte, portes, voirie) décide de la macro-structure. C'est une petite grammaire de formes appliquée à une grille.
3. **On réserve les chemins avant de construire** : chaque entrée de couloir est reliée à l'ancre par une allée de 2 tuiles, que tout le reste doit laisser libre.
4. La **WFC à sockets** sert seulement au remplissage local (tracé de murs et de clôtures, décor), sur des grilles de 49 à 81 cellules, avec les cellules réservées fixées d'avance.
5. La WFC est mauvaise pour les formes longues et fines (murs, chemins) et ne garantit pas la connexité. Il faut donc **toujours valider par la clearance 2×2**, puis réessayer ou se replier.
6. Le **kit modulaire** est un système, pas un tas d'assets : empreinte multiple de la tuile, pivot au sol, sockets par arête, masque de passage et étiquettes de thème.
7. Déterminisme : une **sous-graine par salle et par étape** (`hash(graine, salleId, étape)`), des parcours triés, des égalités départagées par l'indice, et jamais `Math.random`.
8. ASP et recherche évolutionnaire : utiles pour valider des idées hors ligne, trop lourds pour le cœur TS embarqué.

## État de l'art

### 1. Grammaires de formes et split grammars

**Principe.** Une grammaire de formes réécrit des formes géométriques étiquetées avec des règles `gauche → droite`. Stiny et Gips l'ont introduite pour la peinture et la sculpture, puis l'architecture s'en est emparée. Wonka et al. la restreignent en *split grammar* : on découpe un volume le long d'un axe (« split ») et on le répète (« repeat »), ce qui rend la génération rapide et contrôlable. Müller et al. en tirent **CGA Shape** : l'extrusion d'emprise, la décomposition en faces et les splits produisent des enveloppes de bâtiments. CityEngine (Esri) industrialise ce langage.
**Forces** : très lisible pour un designer, hiérarchique, sortie toujours « architecturale ». **Limites** : la grammaire doit être écrite à la main, elle gère mal l'interaction entre bâtiments voisins et ne raisonne pas sur la circulation.
**Pour herocraft** : la logique « emprise → découpe → pièces du kit » s'applique telle quelle à l'échelle d'une salle.

- *Shape Grammars and the Generative Specification of Painting and Sculpture*, G. Stiny, J. Gips, IFIP Congress 71 (1971/1972 selon les sources). https://en.wikipedia.org/wiki/Shape_grammar **[E]**
- *Instant Architecture*, P. Wonka, M. Wimmer, F. Sillion, W. Ribarsky, ACM TOG 22(3), SIGGRAPH 2003. https://www.cg.tuwien.ac.at/research/publications/2003/Wonka-2003-Ins/ **[E]**
- *Procedural Modeling of Buildings*, P. Müller, P. Wonka, S. Haegler, A. Ulmer, L. Van Gool, ACM TOG 25(3), SIGGRAPH 2006. https://doi.org/10.1145/1141911.1141931 **[E]**

### 2. Wave Function Collapse (WFC) / Model Synthesis

**Principe.** Chaque cellule part avec l'ensemble de toutes les tuiles possibles. À chaque tour, on *observe* la cellule de plus faible entropie, on tire une tuile parmi celles qui restent, puis on *propage* : on retire des voisins les tuiles devenues incompatibles, jusqu'à stabilité. Le modèle « simple tiled » se décrit par une liste de tuiles et d'adjacences permises, ce qui revient à des *labels* ou sockets d'arête. Le modèle « overlapping » apprend des motifs N×N sur une image d'exemple. Trouver une solution est NP-difficile. L'algorithme d'origine ne fait pas de backtracking et échoue sur contradiction, ce qui reste rare avec un bon jeu de tuiles. Merrell a publié le même algorithme en 2007 sous le nom *model synthesis*, avec un balayage ligne à ligne et une modification par blocs.
**Forces** : cohérence locale parfaite, jeu de tuiles réutilisable, fonctionne sur des grilles irrégulières et avec des cellules pré-contraintes. **Limites** : aucune structure à grande échelle, ce qui oblige à ajouter des contraintes globales. Stålberg le dit lui-même : *« The wave function collapse is pretty bad for long, thin things »* (murs, tuyaux). La connexité n'est pas garantie : Bad North ajoute une heuristique de navigabilité et relance l'île si la validation échoue.
**Qui** : Bad North, Townscaper (grille irrégulière, modules de coins façon marching cubes), Caves of Qud (passes intermédiaires), la ville infinie de Marian42 (avec backtracking et chunks déterministes).

- *WaveFunctionCollapse* (README), M. Gumin, 2016. https://github.com/mxgmn/WaveFunctionCollapse **[V]**. Le README recense un portage JS de K. Chapelier (`npm wavefunctioncollapse`, MIT) et un portage TS du modèle 3D tiled.
- *Model synthesis* (page de l'auteur, liste des articles : i3D 2007, TVCG 2010), P. Merrell. https://paulmerrell.org/model-synthesis/ **[V]**
- *Wave Function Collapse Explained*, Boris the Brave, 2020. https://www.boristhebrave.com/2020/04/13/wave-function-collapse-explained **[V]**
- *Constraint-Based Tile Generators*, Boris the Brave, 2021. https://www.boristhebrave.com/2021/10/31/constraint-based-tile-generators/ **[V]**. On y trouve les labels par arête (Tessera en utilise 9 par côté), les options backtracking / redémarrage / modification par blocs, et l'idée de passer les objectifs souples (fréquence, navigabilité) dans l'heuristique de tuile.
- *DeBroglie — Constraints* (FixedTileConstraint, PathConstraint, backtracking), Boris the Brave. https://boristhebrave.github.io/DeBroglie/articles/constraints.html **[V]**
- *WaveFunctionCollapse is Constraint Solving in the Wild*, I. Karth, A. M. Smith, FDG 2017. https://escholarship.org/uc/item/1f29235t **[E]**
- *How Townscaper Works: A Story Four Games in the Making*, T. Thompson, Game Developer, 2022. https://www.gamedeveloper.com/game-platforms/how-townscaper-works-a-story-four-games-in-the-making **[V]**
- *Generating an infinite world with the Wave Function Collapse algorithm*, Marian42, 2023. https://marian42.de/article/infinite-wfc/ **[V]**
- Conférence d'O. Stålberg sur Bad North, Everything Procedural Conference 2018 (Breda). https://80.lv/articles/using-wave-function-collapse-algorithm-for-dioramas **[E]**
- *Tile-Based Map Generation using Wave Function Collapse in 'Caves of Qud'*, B. Bucklew, GDC 2019. https://gdcvault.com/play/1025913 **[E]**. Le plan de la conférence : architecture grossière d'abord, WFC pour le détail, connectivité en dernier.

### 3. Agencement de sites : villages, villes, placement par règles

**Principe.** D'abord le réseau (rues), puis les parcelles, puis les bâtiments. Parish et Müller : L-système guidé par des cartes (relief, densité), îlots subdivisés en lots. Emilien et al. (villages sur terrain arbitraire) : graines d'implantation et routes par cartes d'intérêt itératives, parcelles par « conquête anisotrope », géométrie par grammaire adaptée à la pente. Watabou : Voronoï regroupé en quartiers (*wards*), Voronoï que l'auteur juge lui-même « pas vraiment nécessaire ». Pipelines AAA (Horizon Zero Dawn, Far Cry 5, Ghost Recon Wildlands) : **placement par règles et densités** sur des cartes peintes, routes par pathfinding sur le relief, gabarits de villages. Le contrôle reste aux artistes.
**Pour herocraft** : l'ordre *voirie → parcelles → bâtiments* et les cartes d'intérêt (proximité d'une entrée, pente, distance à l'ancre) se transposent à une salle de 7×7.

- *Procedural Modeling of Cities*, Y. Parish, P. Müller, SIGGRAPH 2001. https://history.siggraph.org/?p=116923 **[E]**
- *Procedural Generation of Villages on Arbitrary Terrains*, A. Emilien, A. Bernhardt, A. Peytavie, M.-P. Cani, E. Galin, The Visual Computer 28, 2012. https://perso.liris.cnrs.fr/egalin/Articles/2012-villages.pdf **[E]** (la page HAL a refusé l'accès automatisé)
- *Medieval Fantasy City Generator* (code TownGeneratorOS, Haxe, GPL-3.0), Watabou. https://github.com/watabou/TownGeneratorOS **[E]**
- *GPU-Based Run-Time Procedural Placement in Horizon Zero Dawn*, J. van Muijden, GDC 2017. https://www.guerrilla-games.com/read/gpu-based-procedural-placement-in-horizon-zero-dawn **[E]**
- *Procedural World Generation of Far Cry 5*, E. Carrier, GDC 2018. https://gdcvault.com/play/1025557/Procedural-World-Generation-of-Far **[E]**
- *Ghost Recon Wildlands: Terrain Tools and Technology*, G. Werle, B. Martinez, GDC 2017. https://gdcvault.com/play/1024029/ (et la série 80.lv sur les routes et villages) **[E]**

### 4. Kits modulaires et kit-bashing

**Principe.** Un kit est **un système**, pas une collection d'assets : échelle de référence, empreintes multiples les unes des autres, la plus grande grille d'accroche possible, pivot au sol au centre. Les pièces restent *dans* leur empreinte, les variantes se nomment `01/02/03`. On mélange les kits (kit-bashing) contre la lassitude visuelle, et on répare la pièce de base plutôt que d'ajouter des rustines.

- *Skyrim's Modular Approach to Level Design*, J. Burgess (avec N. Purkeypile), GDC 2013, résumé sur Game Developer. https://www.gamedeveloper.com/design/skyrim-s-modular-approach-to-level-design **[V]**
- *Fallout 4's Modular Level Design*, J. Burgess, N. Purkeypile, GDC 2016. https://gdcvault.com/play/1023202/-Fallout-4-s-Modular **[E]**

### 5. Graphes et gabarits

**Principe.** D'abord une **structure abstraite** (graphe de mission ou de salles), ensuite son placement dans l'espace. Dormans sépare *mission* et *espace*, chacun avec sa grammaire. Unexplored : ~5 000 règles de réécriture de graphe, une grille 5×5 de nœuds, un grand cycle départ–but (24 types), des nœuds génériques (« obstacle », « clé/serrure ») résolus tard, puis un agrandissement en tuiles. Spelunky : un type par pièce (fixe les sorties), puis un gabarit 10×8 parmi 8 à 16, avec tuiles probabilistes, blocs d'obstacles 5×3 et miroir. Binding of Isaac tire ses salles dans un catalogue fait main. Pour Diablo, on évoque souvent des *set pieces* prédessinées insérées dans le donjon généré **[I]**.
**Leçon commune** : *abstrait d'abord, détail ensuite* ; beaucoup de règles écrites à la main ; garder des liens explicites entre éléments pour le débogage.

- *Adventures in Level Design: Generating Missions and Spaces for Action Adventure Games*, J. Dormans, PCG Workshop (FDG) 2010. https://www.pcgworkshop.com/archive/dormans2010adventures.pdf **[E]**
- *Dungeon Generation in Unexplored*, Boris the Brave, 2021. https://www.boristhebrave.com/2021/04/10/dungeon-generation-in-unexplored/ **[V]**
- *Spelunky Generator Lessons*, D. Kazemi. https://tinysubversions.com/spelunkyGen2/ **[V]**
- *Dungeon Generation in Binding of Isaac*, Boris the Brave, 2020. https://www.boristhebrave.com/2020/09/12/dungeon-generation-in-binding-of-isaac **[E]**

### 6. Approches déclaratives et par recherche

**Principe.** ASP : on *décrit* l'espace de conception (faits, choix, contraintes d'intégrité) et un solveur générique énumère les solutions. La connexité s'exprime facilement, mais le solveur natif est lourd. Le PCG par recherche fait évoluer des candidats sous une fitness : souple, mais lent et peu prévisible. Karth et Smith ont réécrit la WFC en ASP : c'est un solveur de contraintes glouton.
**Pour herocraft** : à réserver au réglage hors ligne des gabarits.

- *Answer Set Programming for Procedural Content Generation: A Design Space Approach*, A. M. Smith, M. Mateas, IEEE TCIAIG 3(3), 2011. https://course.ccs.neu.edu/cs5150f14/readings/smith_asp4pcg.pdf **[E]**
- *Search-Based Procedural Content Generation: A Taxonomy and Survey*, J. Togelius, G. Yannakakis, K. Stanley, C. Browne, IEEE TCIAIG 3(3), 2011. https://course.ccs.neu.edu/cs5150f13/readings/togelius_sbpcg.pdf **[E]**
- *Procedural Content Generation in Games*, N. Shaker, J. Togelius, M. J. Nelson, Springer, 2016 (chapitres gratuits). https://pcgbook.com/ **[E]**

## Cours

Pipeline cible pour chaque salle : `réserver → gabarit (ancre, dépendances, enceinte, portes) → WFC locale de remplissage → valider (02) → réessayer ou se replier`.

### (c) d'abord : le modèle de données du kit

Le reste du cours en dépend.

```ts
type Dir = 0 | 1 | 2 | 3;              // N, E, S, O
type Rot = 0 | 1 | 2 | 3;              // quarts de tour horaires
type Socket = string;                  // ex. "wall", "wall_gate", "fence", "ground", "road"

interface KitPiece {
  id: string;                          // "orc_hut_A_01"
  mesh: string;                        // nom de l'asset (voir 04)
  footprint: { w: number; h: number }; // en tuiles, rot = 0
  pivot: "center" | "corner";          // pivot au sol (Burgess)
  // sockets[côté][i] = socket du i-ème segment d'arête de ce côté (longueur w ou h)
  sockets: [Socket[], Socket[], Socket[], Socket[]];
  // masque de passage, w*h, rangées du nord au sud : 0 libre, 1 bloquant, 2 franchissable lent
  pathMask: Uint8Array;
  door?: { side: Dir; offset: number };  // tuile d'accès que doit toucher l'allée
  tags: string[];                      // thème : "orc","human","ruin","sanctum" ; rôle : "anchor","dep","wall","deco"
  weight: number;                      // fréquence relative
  symmetry: "X" | "I" | "L" | "T";     // rotations distinctes (notation de Gumin)
}

interface Placement { piece: string; x: number; y: number; rot: Rot }  // (x,y) = coin NO après rotation
```

Rotation d'une pièce : `w,h` s'échangent si `rot` est impair, et `sockets[(d + rot) % 4] = base[d]`. Le masque tourne comme une matrice. Les sockets se comparent par **égalité après retournement** : le segment `i` d'un côté fait face au segment `len-1-i` du côté opposé. On compile les variantes `(pièce, rot)` une fois pour toutes en un tableau dense d'indices, ce qui rend chaque comparaison O(1).

### (a) Plan de site par gabarit paramétré

**Entrées** : le rectangle de la salle, son type, ses entrées (`{side, offset, width:2|3}`), la heightmap et la sous-graine.
**Gabarit** (données, une ligne par type de salle) :

```ts
interface SiteTemplate {
  anchor: { tags: string[]; facing: "mainEntrance" | "center" };
  deps: { tags: string[]; count: [number, number]; rule: "aroundAnchor" | "alongWall" | "corners" }[];
  enclosure?: { tags: string[]; gate: string; inset: number };   // ex. palissade orque
  road?: { socket: "road"; width: 2 };
  minFreeRatio: number;                                          // ex. 0.45
}
```

**Algorithme.**

```ts
function planRoom(room: Room, tpl: SiteTemplate, kit: Kit, seed: number): Placement[] | null {
  const rng = mulberry32(hash(seed, room.id, "site"));
  const occ = new Uint8Array(room.w * room.h);              // 0 libre, 1 réservé, 2 construit
  // 1. Réserver : allée de largeur 2 entre chaque entrée et le point d'ancrage.
  const hub = pickHub(room, rng);                           // tuile centrale ou décalée selon la pente
  for (const e of sorted(room.entrances)) markPath(occ, astar2x2(room, e.cell, hub), RESERVED);
  // 2. Ancre : on énumère les positions et rotations dont la porte touche une case RÉSERVÉE.
  const cands = enumerate(kit.byTags(tpl.anchor.tags), room, occ)
    .filter(p => doorTouches(p, occ, RESERVED) && fitsSlope(p, room.height));
  const anchor = weightedPick(rng, cands, p => score(p, hub));      // tri stable avant tirage
  if (!anchor) return null; stamp(occ, anchor);
  // 3. Dépendances selon leur règle, porte tournée vers l'allée ou l'ancre.
  for (const d of tpl.deps) placeN(d, rng, occ, anchor);
  // 4. Enceinte : anneau à `inset` du bord ; portes (gate) sur chaque case RÉSERVÉE de l'anneau.
  if (tpl.enclosure) ring(occ, tpl.enclosure, room.entrances);      // segments laissés à la WFC (b)
  // 5. Voirie : socket "road" sur les cases RÉSERVÉES.
  return finalize(occ, tpl.minFreeRatio) ? collect() : null;
}
```

**Complexité** : énumérer les placements coûte O(cases × rotations × pièces), soit 81 × 4 × ~10 ≈ 3 000 tests par salle de 9×9, et moins de 30 000 pour les 9 salles. C'est négligeable.
**Déterminisme** : une sous-graine par salle et par étape (ajouter une étape ne décale pas les autres). On trie les candidats par `(score, y, x, rot, id)` avant le tirage. Les scores sont des entiers ou arrondis. Aucune itération sur un `Set` construit dans un ordre dépendant des données.

**Exemple déroulé** : salle 7×7, camp orc, couloir de 2 tuiles à l'ouest sur les rangées 3–4. `#` = bord de salle, `r` = réservé, `A` = ancre (hutte 3×2, porte au sud), `d` = dépendance, `P` = palissade, `G` = porte de palissade.

```
Étape 1 (réservation)    Étape 2 (ancre)        Étape 3-4 (dépendances + enceinte)
  0123456                  0123456                0123456
0 .......                0 .......              0 PPPPPPP
1 .......                1 ..AAA..              1 P.AAAdP
2 .......                2 ..AAA..              2 P.AAA.P
3 rrrr...  ← entrée O    3 rrrr...              3 Grrr..P
4 rrrr...                4 rrrr...              4 Grrr.dP
5 .......                5 .......              5 Pd....P
6 .......                6 .......              6 PPPPPPP
```

Le hub est en (3,3). La porte de l'ancre, (3,2) côté sud, touche la case réservée (3,3). L'anneau de palissade s'ouvre en `G` exactement sur les deux cases de l'entrée. À l'intérieur de l'enceinte (5×5 = 25 cases), 16 restent franchissables (10 `.` et 6 `r`), soit 64 %, au-dessus du seuil `minFreeRatio = 0.45` calculé sur l'intérieur de l'enceinte. La validation 2×2 de `02` part de `G` et doit atteindre le hub.

### (b) WFC à sockets avec cellules pré-contraintes

Usage dans herocraft : remplir les cases restantes de la salle, c'est-à-dire tracer les segments d'enceinte (coins, droits, fins de mur), les clôtures et le décor. L'ancre et l'allée sont déjà posées.

```ts
// T ≤ 32 variantes (pièce 1×1, rot) → domaine = un Uint32 par cellule.
function wfc(W: number, H: number, T: Variant[], fixed: Map<number, number /*masque*/>, rng: Rng, maxRetries = 8) {
  const compat = buildCompat(T);       // compat[d][t] = masque des t' acceptables du côté d
  for (let attempt = 0; attempt < maxRetries; attempt++) {
    const dom = new Uint32Array(W * H).fill(ALL);
    for (const [i, m] of fixed) dom[i] &= m;          // pré-contraintes : RÉSERVÉ → tuiles "ground"/"road"
    if (!propagate(dom, [...fixed.keys()].sort((a,b)=>a-b))) return null; // pré-contraintes incohérentes
    let ok = true;
    for (;;) {
      const c = minEntropyCell(dom, T);  // égalité → plus petit indice (pas de bruit aléatoire)
      if (c < 0) break;                  // tout est fixé
      dom[c] = 1 << weightedPickBit(rng, dom[c], T);
      if (!propagate(dom, [c])) { ok = false; break; }   // contradiction
    }
    if (ok) return dom;
    rng = rng.fork(attempt + 1);         // redémarrage déterministe
  }
  return null;                           // → repli : décor vide, salle toujours franchissable
}
function propagate(dom: Uint32Array, queue: number[]): boolean {
  while (queue.length) {
    const i = queue.shift()!;
    for (const d of DIRS) {
      const j = neighbor(i, d); if (j < 0) continue;
      let allowed = 0; for (let m = dom[i]; m; m &= m - 1) allowed |= compat[d][ctz(m)];
      const nd = dom[j] & allowed;
      if (nd !== dom[j]) { if (!nd) return false; dom[j] = nd; queue.push(j); }
    }
  }
  return true;
}
```

**Complexité** : avec N cellules et T ≤ 32, une propagation fait O(N · 4 · T) opérations sur les bits. Sur 7×7 = 49 cellules, une génération complète prend moins d'une milliseconde. Sur toute la carte 54×30 = 1 620 cellules, cela reste quelques millisecondes, mais c'est inutile : on travaille salle par salle. Le backtracking complet (pile de domaines) n'est utile que si l'on ajoute des contraintes globales. Sur de si petites grilles, **le redémarrage seedé suffit**, comme le fait Bad North avec sa validation et sa relance.
**Règles clés** : la **case réservée** a pour domaine `{ground, road}`, ce qui exige que tout mur adjacent présente un socket compatible côté allée (`wall_end`, `gate`). Les bords de la salle sont fixés à un socket `border` pour éviter des murs coupés net.

**Exemple** sur la même salle. Les cellules `P` de l'anneau sont pré-contraintes à « mur ou porte ». La WFC choisit la variante : `┌ ┐ └ ┘` pour les coins, `─ │` pour les droits, `╡` pour une fin de mur face à la porte.

```
  0123456
0 ┌─────┐
1 │.AAAd│
2 ╡.AAA.│      les cases (0,2) et (0,5) deviennent des fins de mur ╡ parce que
3 Grrr..│      leur voisin (0,3)/(0,4) est un socket "gate"
4 Grrr.d│
5 ╡d....│
6 └─────┘
```

Contradiction typique : on autorise `─` à côté de `G` sans socket compatible, la propagation vide (0,2) et l'essai suivant est relancé. Pour la corriger, on ajoute la variante `wall_end`. Comme le dit Burgess, on répare le kit plutôt que d'ajouter une rustine.

### (d) Validation et repli (interface avec 02)

Après chaque salle : la clearance 2×2 doit relier toutes les entrées et le hub. En cas d'échec : `retry` avec `hash(seed, room.id, "site", k)` pour k < 4, puis repli sur un gabarit « clairière » sans enceinte. Comme les sous-graines sont indépendantes, le niveau final reste identique à graine égale.

## Comparatif pour herocraft

| Technique | Cohérence visuelle | Contrôle designer | Solvabilité | Coût TS | Déterminisme | Adéquation 54×30, salles 5–9 |
|---|---|---|---|---|---|---|
| Gabarits paramétrés par type de salle (grammaire de site) | ++ (macro) | +++ | ++ (allées réservées d'abord) | faible (~400 lignes) | +++ | +++ |
| Split/shape grammar façon CGA | +++ (bâtiment) | ++ | 0 (ne la gère pas) | moyen | +++ | + (utile dans l'ancre seulement) |
| WFC à sockets (simple tiled) | +++ (local) | + (via les poids) | − sans validation | faible (~250 lignes) | ++ (redémarrage seedé) | ++ (remplissage) |
| WFC overlapping | ++ | − | − | moyen | ++ | − (pas d'image d'exemple) |
| Graphes et cycles (Dormans) | + | ++ | ++ (niveau graphe) | élevé | +++ | − (déjà assuré par les salles et couloirs) |
| Prefabs + variations (Spelunky) | ++ | +++ | +++ si chaque prefab est validé | très faible | +++ | ++ |
| Placement par densités (AAA) | + | ++ | 0 | faible | +++ | + (décor diffus seulement) |
| ASP / recherche évolutionnaire | ++ | ++ | +++ (ASP) | élevé ou solveur externe | ++ | − à l'exécution |

**Recommandation.** Combiner trois couches.
1. **Gabarits paramétrés par type de salle** pour la macro-structure (ancre, dépendances, enceinte, portes, voirie), avec les **allées réservées en premier**. Ce sont des données JSON qu'un designer peut éditer, et elles s'enrichissent avec des *prefabs + variations* à la Spelunky pour les POI aujourd'hui codés en dur.
2. **WFC à sockets bornée à la salle** pour le tracé des murs et clôtures et le décor. Les cases réservées et construites sont pré-contraintes, avec redémarrage seedé et repli.
3. **Placement par densités** pour la végétation hors salles.

Une validation 2×2 systématique (chapitre 02) ferme la boucle. La grammaire CGA ne sert qu'à décliner des variantes à l'intérieur d'une ancre multi-tuiles, si besoin. ASP et recherche restent hors ligne.

## Pièges connus

- **La WFC rate les formes longues et fines** (murs, chemins) : Stålberg sur Townscaper et Bad North. On trace donc murs et allées *avant*, et la WFC ne fait que choisir les variantes.
- **Pas de connexité ni de structure globale garanties** : Boris the Brave et le README de Gumin. Bad North a dû ajouter une heuristique de navigabilité et une relance après validation.
- **Contradictions sans backtracking** : rares avec un bon jeu de tuiles, mais réelles. Certains jeux de tuiles échouent bien plus souvent (îles hautes et fines dans Bad North). Il faut prévoir redémarrage et repli.
- **Non-déterminisme par l'ordre de génération** : la ville infinie de Marian42 dépendait de l'ordre d'exploration jusqu'au passage à des chunks seedés indépendants. Chez nous, il faut une sous-graine par salle et par étape.
- **Pivots et empreintes mal fixés coûtent très cher ensuite** (Burgess) : figer pivot au sol, empreinte entière en tuiles et marge intérieure *avant* d'importer le kit.
- **Pièces rustines et lassitude visuelle** (Burgess) : le joueur repère la répétition des détails. On répare la pièce de base et on varie par kit-bashing et par des variantes `01/02/03`.

## À lire en premier

1. *Wave Function Collapse Explained* — Boris the Brave (25 min). Le meilleur exposé de l'algorithme et de la propagation par supports.
2. *Constraint-Based Tile Generators* — Boris the Brave (20 min). Labels et sockets, backtracking, heuristiques.
3. *Dungeon Generation in Unexplored* — Boris the Brave (20 min). « Abstrait d'abord », graphes et gabarits.
4. *Skyrim's Modular Approach to Level Design* — J. Burgess (20 min). Le modèle de données du kit.
5. *Spelunky Generator Lessons* — D. Kazemi (15 min, interactif). Gabarits, tuiles probabilistes, miroir.
