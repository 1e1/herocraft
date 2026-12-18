# 02 — Solvabilité d'un niveau généré et pathfinding sous contrainte de décor

> **Avant de vous fier à ce chapitre** : lire les arbitrages et les errata de [README.md](README.md) (§ 3 et § 4), qui font foi en cas de désaccord.

> Voir aussi : génération d'architecture → chapitre 01 ; jointures relief/objets → 03 ; rendu Babylon → 04 ; références WC3/Myth II → 05 ; mesure des kits → 06.

## En une page

1. On raisonne sur le **graphe des ancres** du héros 2×2 (53×29 = 1 537 ancres), pas sur les tuiles : une tuile bloquée retire jusqu'à 4 ancres.
2. **Réserver d'abord** un squelette (spawn→objectif, spawn→chaque sortie, salles requises) = union des empreintes 2×2 d'un chemin d'ancres 4-connexe. L'architecture n'a pas le droit d'y poser quoi que ce soit, sauf des portes ouvertes.
3. **Poser ensuite de façon transactionnelle** : poser → mettre à jour les compteurs d'ancres (O(1) par tuile) → BFS (< 0,1 ms sur 1 537 nœuds) → valider ou annuler.
4. Largeurs minimales démontrées : porte/couloir droit **2**, coude en L **2**, couloir diagonal en escalier **4 tuiles par rangée**, couloir qui résiste à n'importe quel prop isolé **4**.
5. La garde de creusement (`map-generator.ts:168-198`) devient une **assertion** : si elle doit creuser après l'architecture, c'est un bug, et le test échoue.
6. Les sorties ne sont aujourd'hui pas vérifiées (`map-generator.ts:200-224`, première rangée avec clearance ≥ 2) : il faut les ajouter aux terminaux.
7. Analyse : points d'articulation (Tarjan) et coupe minimale pour repérer les goulots, et pour savoir où une porte unique est un vrai « verrou ».
8. Tests : invariants sur 500 graines, test métamorphique (« l'habillage ne retire aucun but »), mutation (« fermer la porte casse le test »), histogrammes de détour.

## État de l'art

### Garantie par construction
**Principe.** On produit d'abord le chemin de solution, puis on remplit autour sans jamais le casser. Spelunky découpe le niveau en une grille 4×4 de salles et trace d'abord un chemin aléatoire (gauche/droite/bas) dont chaque salle a des sorties garanties (types 1 à 3). Les salles hors chemin (type 0) n'ont aucune garantie. Dormans sépare **mission** (graphe de tâches) et **espace** (géométrie), générés par deux grammaires successives. *Unexplored* part d'un départ, d'un but et d'un grand cycle, réécrit le graphe, puis l'agrandit en carte de tuiles qui hérite des relations clé/serrure.
**Forces** : garantie gratuite, rien à réparer. **Limites** : la contrainte doit être exprimable avant la géométrie, et il faut un décor capable de « contourner » le squelette.
- *Spelunky Generator Lessons (Part 1: Generating the Solution Path)*, Darius Kazemi, s.d. — https://tinysubversions.com/spelunkyGen/ **[V]**
- *Adventures in Level Design: Generating Missions and Spaces for Action Adventure Games*, Joris Dormans, 2010 (PCG Workshop), DOI 10.1145/1814256.1814257 — https://www.pcgworkshop.com/archive/dormans2010adventures.pdf **[E]**
- *Dungeon Generation in Unexplored*, Boris the Brave, 2021 — https://www.boristhebrave.com/2021/04/10/dungeon-generation-in-unexplored/ **[V]**

### Test-et-rejet, réparation
**Principe.** On génère, on teste (BFS/A*), puis on rejette la graine (on retire) ou on répare. La réparation creuse au coût minimal, comme le fait déjà `ReachabilityGuard.findCarvePath` (`reachability.ts:82`, Dijkstra sur les empreintes 2×2). **Forces** : trivial et universel. **Limites** : le rejet change la carte obtenue pour une graine (il reste déterministe si la sous-graine est dérivée), son coût n'est pas borné, et la réparation produit des **artefacts** (mur percé, falaise rabotée) qui détruisent la cohérence architecturale. Pratique très répandue, mais je n'ai pas trouvé de source canonique : **[I]**.

### Garantie par contrainte dans le solveur
**Principe.** La connexité devient une contrainte du solveur. DeBroglie (WFC avec retour arrière) propose `ConnectedConstraint`, qui interdit toute pose rendant impossible un chemin entre cellules « pertinentes » (`RelevantCells` pour marquer départ et but), `LoopConstraint`, qui exige deux chemins indépendants et rejette donc les goulots, et `AcyclicConstraint`. Smith & Mateas décrivent l'espace de conception en Answer Set Programming et confient la recherche à un solveur générique. Atteignabilité et clés deviennent des règles logiques. **Forces** : garanties expressives (deux chemins disjoints, aucun cul-de-sac). **Limites** : temps de résolution imprévisible, débogage difficile, solveur lourd à embarquer dans du TypeScript pur.
- *Path Constraints* (doc DeBroglie), Boris the Brave — https://boristhebrave.github.io/DeBroglie/articles/path_constraints.html **[V]**
- *Answer Set Programming for Procedural Content Generation: A Design Space Approach*, A. M. Smith, M. Mateas, IEEE TCIAIG 3(3), 2011 — https://course.khoury.northeastern.edu/cs5150f14/readings/smith_asp4pcg.pdf **[E]**
- Tessera (Boris the Brave) propose des contraintes de chemin analogues : **[I]**.

### Pathfinding pour agents larges
**Principe.** La *true clearance* annote chaque tuile avec la taille du plus grand carré libre qui y est ancré. Un agent de taille n peut s'ancrer là ssi clearance ≥ n, et la recherche reste complète pour toute taille. HAA* construit une abstraction unique, annotée par taille et capacité de terrain. Cela équivaut à chercher dans l'**espace de configuration**, c'est-à-dire la grille érodée par l'empreinte. JPS élague les symétries sur grille uniforme sans prétraitement. Les champs de flux (un Dijkstra inversé depuis le but) servent les foules RTS. **Pour herocraft** : 1 537 ancres et un seul héros, donc A* simple, ni JPS ni HAA* (qui supposent en plus des coûts uniformes ou des clusters).
- *Hierarchical Path Planning for Multi-size Agents in Heterogeneous Environments*, D. Harabor, A. Botea, IEEE CIG 2008, DOI 10.1109/CIG.2008.5035648 **[E]**
- *Clearance-based Pathfinding and Hierarchical Annotated A\* Search*, D. Harabor, AiGameDev, 2009 (référencé sur https://users.cecs.anu.edu.au/~dharabor/pathfinding.html **[V]**, contenu de l'article **[E]**)
- *Online Graph Pruning for Pathfinding on Grid Maps*, D. Harabor, A. Grastien, AAAI 2011 — https://ojs.aaai.org/index.php/AAAI/article/view/7994 **[E]**
- *Crowd Pathfinding and Steering Using Flow Field Tiles*, E. Emerson, Game AI Pro (CRC) **[E]**

### Analyse de terrain
**Principe.** Les **points d'articulation** sont les sommets dont le retrait déconnecte le graphe, trouvés en un DFS par les valeurs *low* (Tarjan, O(V+E)). Les **dominateurs** (un nœud d est par lequel passe tout chemin depuis la source) généralisent cette notion aux graphes orientés. Dans un graphe non orienté, les dominateurs de g depuis s sont exactement les points d'articulation situés entre s et g dans l'arbre bloc-articulation. La **coupe minimale** sommet (max-flow avec dédoublement des nœuds) mesure la largeur d'un goulot. Perkins décompose les cartes RTS en régions et goulots (implémentation BWTA ; 97 % des goulots identifiés par des humains retrouvés). BWEM fournit des « Areas » séparées par des « ChokePoints ». Pour relier N buts, on utilise un arbre de Steiner, dont l'heuristique des plus courts chemins successifs donne une 2-approximation **[I]**.
- *Depth-First Search and Linear Graph Algorithms*, R. Tarjan, SIAM J. Comput. 1(2), 1972, DOI 10.1137/0201010 **[E]**
- *A Simple, Fast Dominance Algorithm*, K. Cooper, T. Harvey, K. Kennedy (Rice, ~2001) — https://www.cs.tufts.edu/comp/150FP/archive/keith-cooper/dom14.pdf **[E]**
- *Terrain Analysis in Real-Time Strategy Games: An Integrated Approach to Choke Point Detection and Region Decomposition*, L. Perkins, AIIDE 2010 — https://ojs.aaai.org/index.php/AIIDE/article/view/12405 **[E]**
- BWEM (Brood War Easy Map) — https://bwem.sourceforge.net/ **[E]**

### Connexité incrémentale
Union-find ne gère que les **ajouts** d'arêtes. Or poser un objet en **retire**. Il ne sert donc que pour le creusement, ou en traitement hors ligne à rebours. Les structures de connexité dynamique avec suppression (Holm–de Lichtenberg–Thorup) sont surdimensionnées pour 1 537 nœuds **[I]**. En topologie digitale, le test du **point simple** vérifie sur le voisinage 3×3 que retirer un pixel ne change pas la connexité **[I]**. On en utilise ici une variante suffisante (voir Cours d).

### Clé avant serrure
Un graphe de mission place une flèche A→B si A est requis pour B. Un niveau est solvable si un ordre topologique existe et que chaque clé est atteignable sans franchir sa serrure. Les murs destructibles et les portes à levier relèvent de ce schéma. *Unexplored* conserve un lien clé→serrure qui survit au réarrangement et sert à diagnostiquer un blocage (« Pray For Help »).
- *Lock and Key Dungeons*, Boris the Brave, 2021 — https://www.boristhebrave.com/2021/02/27/lock-and-key-dungeons **[V]**

### Tester la génération
Le test de propriétés (fast-check : entrées générées et réduction du contre-exemple) s'applique aux graines. Le test métamorphique compare deux exécutions liées par une relation connue, sans oracle absolu (Chen et al., 1998, **[I]**). L'*expressive range analysis* échantillonne le générateur et trace des histogrammes 2D de métriques (linéarité, *leniency*).
- fast-check — https://fast-check.dev/docs/introduction/ **[V]**
- *Analyzing the Expressive Range of a Level Generator*, G. Smith, J. Whitehead, PCG Workshop 2010 — https://www.pcgworkshop.com/archive/smith2010analyzing.pdf **[E]** (PDF récupéré mais illisible sans extracteur)

## Cours

Notations : grille W=54, H=30. `walk[y][x]` indique si une tuile est franchissable. Une **ancre** (x,y), avec 0≤x≤52 et 0≤y≤28, est valide ssi ses 4 tuiles (x..x+1, y..y+1) sont franchissables, c'est-à-dire clearance ≥ 2.

### (a) Graphe de configuration et effet d'une tuile
Sommets : les ancres valides. Arêtes : pas orthogonaux entre ancres valides. Un pas diagonal exige que ses deux coins orthogonaux soient valides (`pathfinding.ts:146-153`). Il n'ajoute donc **aucune** connexité, seulement des raccourcis, ce qui explique pourquoi `isReachable` se limite à 4 voisins (`reachability.ts:51`).

La tuile (tx,ty) appartient aux empreintes des ancres (tx-1..tx, ty-1..ty). La bloquer en invalide donc jusqu'à 4 :
```
  tuiles          ancres invalidées (A = ancre, # = tuile posée)
  . . . .         A A .      ← ancres (tx-1,ty-1) et (tx,ty-1)
  . # . .         A A .      ← ancres (tx-1,ty)   et (tx,ty)
  . . . .
```
Coût : on maintient `blockedCount[anchor]` (de 0 à 4). Poser ou retirer une tuile coûte 4 incréments, et l'ancre est valide ssi le compteur vaut 0.

### (b) Squelette protégé
```ts
function skeleton(g: AnchorGraph, spawn: Anchor, terminals: Anchor[][]): Set<Tile> {
  const tree = new Set<Anchor>([spawn]);
  for (const goalSet of terminals) {            // objectif, sortie E, sortie O, salles requises
    const p = dijkstraMultiSource(g, tree, goalSet, cost); // départ = tout l'arbre courant
    if (!p) throw new Unsolvable(goalSet);      // le relief seul est déjà insoluble
    for (const a of p) tree.add(a);
  }
  return footprintTiles(tree);                  // ∪ {a, a+(1,0), a+(0,1), a+(1,1)}
}
```
`cost` favorise les couloirs et salles existants et pénalise eau peu profonde et pentes. L'ordre des terminaux est fixe (objectif, puis sorties triées), ce qui garantit le déterminisme. Coût : k Dijkstra × 1 537 nœuds, moins de 1 ms.

**Marge exacte.** Les tuiles de toutes les empreintes d'un chemin d'ancres **4-connexe** suffisent : chaque ancre reste valide et chaque pas orthogonal reste légal. Aucune marge supplémentaire n'est nécessaire. Si le chemin contient un pas diagonal, il faut protéger aussi les empreintes des deux coins, soit un bloc 3×3. Plus simple : rendre le chemin 4-connexe avant de dilater. La dilatation est donc par l'élément structurant 2×2 orienté vers le bas-droite (l'ancre étant en haut-gauche). Ajouter +1 tuile autour est un choix **visuel**, pas une nécessité.

### (c) Tuiles critiques et largeur de goulot
On calcule les points d'articulation du graphe des ancres (Tarjan, un DFS itératif, O(V+E) ≈ 1 537 + 2 900). Une ancre a est **critique** pour (s,g) si elle est articulation et sépare s de g. Une **tuile** est critique si ses ≤4 ancres forment une coupe. Pour le savoir, on teste explicitement les tuiles candidates (celles qui touchent une ancre d'articulation ou une coupe de faible largeur).

Largeur : la coupe minimale sommet entre s et g (Ford-Fulkerson, nœuds dédoublés de capacité 1) vaut k, pour un coût O(k·E). Dans un couloir droit de largeur w tuiles, il y a w−1 ancres de front, donc k = w−1. Une tuile posée retire 2 rangées d'ancres. Une seule tuile peut donc couper un couloir ssi w−1 ≤ 2, soit w ≤ 3 :
```
w=3 : rangées 0..2, ancres en rangées 0 et 1       w=4 : ancres en rangées 0,1,2
 . . . . .   ancres: A A A A                       la tuile # en rangée 1 retire
 . . # . .           A . . A   ← # retire les       les ancres des rangées 0 et 1 ;
 . . . . .           (rangées 0 et 1 au droit de #)  la rangée 2 passe dessous
```
**Règle** : un couloir doit faire **≥ 4 tuiles** pour tolérer un prop isolé n'importe où. Avec 2–3 tuiles, il est entièrement critique et doit appartenir au squelette.

### (d) Pose transactionnelle
```ts
function tryPlace(m: NavState, obj: Placement): boolean {
  const tiles = obj.blockingTiles();
  if (tiles.some(t => m.protected.has(t))) return false;   // squelette
  const lost = m.block(tiles);       // incrémente blockedCount, renvoie les ancres passées de valides à invalides
  if (lost.length === 0) return commit(m, obj);
  if (localSafe(m, lost) || allTerminalsReachable(m)) return commit(m, obj);
  m.unblock(tiles); return false;    // rollback exact
}
function localSafe(m: NavState, lost: Anchor[]): boolean {
  const box = bbox(lost).inflate(1);                    // fenêtre locale
  const border = validAnchors(box).filter(a => adjacentTo(a, lost));
  return connectedWithin(m, border, box);               // BFS limité à la fenêtre
}
```
`localSafe` est une condition **suffisante** : si tous les voisins valides des ancres perdues restent reliés dans la fenêtre, aucun chemin global n'est rompu, puisque tout chemin qui traversait la zone peut être dévié localement. Si le test est négatif, on lance le BFS global (≈ 1 537 nœuds, ~6 000 tests, moins de 0,1 ms). Avec 300 poses, cela reste négligeable. Commencez par le BFS seul, et n'ajoutez `localSafe` que si le profilage l'exige.

**Clearance incrémentale.** C(x,y) ne dépend que des tuiles du carré [x, x+C−1]×[y, y+C−1] (DP `clearance.ts:105-130`). Avec une clearance plafonnée à K (K=3 suffit : bâtiment 3×3), bloquer (tx,ty) ne modifie que la fenêtre [tx−K+1, tx]×[ty−K+1, ty], soit K² = 9 cellules. On la recalcule dans l'ordre de la DP, de bas en haut et de droite à gauche. Sans plafond, tout le quadrant haut-gauche peut changer. On recalcule alors en balayage inverse jusqu'à ce qu'une rangée soit inchangée. Pour le héros seul, le seuil binaire (`blockedCount`) suffit.

**Union-find** : à réserver aux ouvertures (destruction de mur, porte ouverte), où chaque ajout d'ancres fusionne des composantes en ~O(1).

### (e) Largeur minimale d'une porte et d'un coude
**Porte droite.** Soit un mur horizontal en rangée r, percé sur les colonnes [a, a+w−1]. Pour traverser, le héros occupe à un instant (x..x+1, r), donc il faut **w ≥ 2**. Réciproquement, w = 2 suffit : les ancres (a, y) sont valides tout au long de la traversée si un **parvis** 2×2 aligné sur l'ouverture est libre de chaque côté. L'épaisseur du mur est sans effet.

**Coude en L de largeur 2.** La branche est est l'ancre (x, y0), la branche nord est l'ancre (x0, y). La case de coin (x0, y0) est une ancre commune : le héros y arrive par un pas est puis repart par un pas nord. Aucun pas diagonal n'est nécessaire, donc l'interdiction de couper les coins ne coûte **rien** : **2 suffit**.
```
 . . A A        A = empreinte au coin ; on tourne sur place
 . . A A
 A A A A  →  pas est puis pas nord, tous orthogonaux
 A A A A
```
**Couloir diagonal en escalier** (chaque rangée décalée d'une colonne, w tuiles par rangée). Une ancre de la rangée y est valide ssi x ∈ [y+1, y+w−2], ce qui exige w ≥ 3. Pour passer d'une rangée à la suivante sans diagonale, il faut deux ancres par rangée, donc **w ≥ 4**. Avec w = 3, il y a une seule ancre par rangée et le pas diagonal est interdit (ses coins sont invalides). Vérifié par simulation : w=2 → aucune ancre, w=3 → bloqué dès la rangée 0, w=4 → traversée complète. Pour un agent n×n, il faut w ≥ 2n.

**Recommandation** : porte = **2** tuiles plus 2 parvis 2×2 inscrits au squelette. Prévoir 3 tuiles pour le confort visuel. Interdire les couloirs en escalier de moins de 4 tuiles.

### (f) Harnais de test
```ts
for (const seed of SEEDS /* 0..499 + graines dorées */) {
  const raw = generate(seed, { architecture: false });
  const map = generate(seed);
  // Invariants
  expect(validAnchor(map, map.spawn)).toBe(true);
  for (const g of terminals(map)) expect(reachable(map, map.spawn, g)).toBe(true); // objectif, CHAQUE sortie, salles requises
  expect(map.stats.carvedTiles).toBe(0);                   // la garde n'a rien creusé
  expect(intersect(map.archTiles, map.protectedTiles)).toEqual([]);
  expect(hash(generate(seed))).toBe(hash(map));            // déterminisme
  // Métamorphique : l'habillage ne retire aucun but atteignable
  const before = reachableGoals(raw), after = reachableGoals(map);
  expect(isSubset(before, after)).toBe(true);
  // Mutation : fermer chaque porte dominante doit casser au moins un but
  for (const door of map.doors.filter(d => d.isDominator)) {
    expect(reachableGoals(closeDoor(map, door)).size).toBeLessThan(after.size);
  }
}
```
Le test de mutation valide l'**oracle** : s'il passe quand une porte dominante est fermée, c'est que la vérification d'atteignabilité ne vérifie rien. Pour les portes non dominantes (salle à deux entrées), l'inverse est attendu : la fermer ne doit rien casser. Avec fast-check, `fc.integer()` sur la graine apporte la réduction et le rejeu du contre-exemple. Les **graines dorées** (10 graines, hash du grid et capture ASCII) rendent les changements de génération visibles en revue.

**Métriques (histogrammes sur 500 graines)** :
- ratio de détour = longueur A* après architecture / longueur sur le relief nu ;
- linéarité = longueur du chemin / distance de Manhattan spawn→objectif ;
- nombre d'ancres d'articulation sur le squelette ;
- k minimal (coupe) par salle ;
- densité de tuiles bloquées par salle.

Une alerte se déclenche si le détour dépasse 1,5 sur plus de 5 % des graines.

## Comparatif pour herocraft

| Stratégie | Garantie | CPU (1 620 tuiles) | Déterminisme | Artefacts visuels | Complexité |
|---|---|---|---|---|---|
| Réservation préalable (squelette) | Totale pour les terminaux | < 1 ms | Oui | Aucun ; risque de couloirs « trop vides » | Faible |
| Validation transactionnelle | Totale (BFS) | ~0,1 ms/pose | Oui si l'ordre des poses est fixe | Aucun ; des poses refusées | Faible |
| Test-et-rejet (regénérer) | Totale, coût non borné | ×N regénérations | Oui avec sous-graine | Aucun | Très faible |
| Réparation par creusement (actuel) | Totale | ~ms | Oui | **Élevés** : mur percé, falaise rabotée | Déjà là |
| Contrainte dans le solveur (WFC/ASP) | Totale et expressive | Imprévisible | Oui, mais fragile | Aucun | Élevée |

**Recommandation, dans cet ordre.** (1) Calculer le squelette sur le relief et les couloirs, **avant** l'architecture, puis le réserver. Les portes sont des trous de 2 tuiles ou plus, avec parvis, placés sur le squelette. (2) Poser bâtiments, murs, ruines et props par **transactions** validées par BFS sur tous les terminaux, ce qui laisse de la liberté hors squelette. (3) Rétrograder la garde de creusement en **filet de sécurité** journalisé, que les tests exigent à 0 (`carvedTiles === 0`). Ne la garder que pour le relief brut, avant l'architecture. Un solveur WFC à contrainte de chemin ne se justifie que si le chapitre 01 adopte WFC pour les intérieurs.

## Pièges connus
- Tester la clearance au lieu de l'atteignabilité : une ancre valide peut être une poche isolée, ce qui est le cas des sorties aujourd'hui (`map-generator.ts:202`).
- Oublier qu'une tuile tue 4 ancres : un couloir de 3 tuiles est entièrement critique.
- Laisser la garde creuser après l'architecture : elle perce les murs « proprement » et cache le bug.
- Protéger un chemin à pas diagonaux sans protéger ses coins, ce qui rend le squelette non franchissable.
- Introduire du non-déterminisme par l'ordre d'itération ou les égalités de coût dans Dijkstra : toujours départager par l'indice (comme `reachability.ts`).
- Un test d'atteignabilité qui ne peut pas échouer : sans test de mutation, on ne le voit pas.

## À lire en premier
1. *Path Constraints*, doc DeBroglie — 10 min : vocabulaire « relevant », « chokepoint », boucles.
2. *Spelunky Generator Lessons, Part 1*, Kazemi — 10 min : la construction par chemin réservé à l'état pur.
3. *Dungeon Generation in Unexplored*, Boris the Brave — 25 min : cycles, clé/serrure, passage graphe→carte.
4. *Lock and Key Dungeons*, Boris the Brave — 15 min : graphe de dépendances, utile pour les murs destructibles.
5. *Clearance-based Pathfinding and HAA\**, Harabor, 2009 — 20 min : true clearance, validation de notre modèle d'ancres.
