# État de l'art — habiller un monde à la manière de Warcraft III / Myth II

> Rédigé par IA (Claude Code · Fable 5.2 pour cette synthèse, agents Opus 5.5 pour les chapitres), le 18/12/2026. Non relu par un humain.
> Cette page fait foi sur les chapitres : ils ont été écrits en parallèle par des auteurs qui ne se sont pas lus, puis confrontés par un relecteur indépendant. Les désaccords sont tranchés au § 3 et les erreurs connues listées au § 4.

> **Suite** : les chapitres 07 à 12 (sol, eau, ombrage, traces, atmosphère, son, Smart TV) ont leur propre synthèse, [`SYNTHESE-AMBIANCE.md`](SYNTHESE-AMBIANCE.md), qui fait foi pour eux.

## 1. Carte des chapitres

| # | Chapitre | Ce qu'on y apprend | À lire avant |
|---|---|---|---|
| 01 | [Génération d'architecture](01-generation-architecture.md) | Grammaires de formes, WFC à sockets, gabarits de site, modèle d'un kit | jalons H4, H5 |
| 02 | [Solvabilité et pathfinding](02-solvabilite-pathfinding.md) | Graphe des ancres 2×2, squelette protégé, pose transactionnelle, largeurs minimales, harnais de test | jalons H1, H3 |
| 03 | [Jointures relief / objets](03-jointures-relief-objets.md) | `surfaceY`, terrassement, socles, murs en gradins, 9 défauts mesurables | jalons H2, H6 |
| 04 | [Rendu web et pipeline d'assets](04-rendu-web-pipeline-assets.md) | Thin instances, chargement glTF, matériau toon partagé, manifeste, mesure | jalons H0, H2 |
| 05 | [Habillage dans WC3 et Myth II](05-habillage-wc3-myth2.md) | Doodads, masques de pathing, décalques de sol, lisibilité | jalons H4, H7 |
| 06 | [Kits d'assets mesurés](06-kits-assets-mesures.md) | Grille, pivots, triangles, atlas des packs KayKit ; trous du kit | jalons H0, H4 |
| — | [Sonde jointures](../../tools/probes/reports/joints-baseline.md) | État mesuré du dépôt : calage vertical, relief sous empreinte, composition | tous |
| — | [Sonde pathfinding](../../tools/probes/reports/pathfinding-baseline.md) | État mesuré : sorties, tuiles critiques, habillage naïf / réservé / transactionnel, portes | tous |

Les jalons H0 à H7 sont ceux de [`PLAN-HABILLAGE.md`](../../PLAN-HABILLAGE.md).

## 2. Niveaux de preuve

| Niveau | Signification | Où |
|---|---|---|
| **Mesuré dans le dépôt** | Chiffre produit par une sonde rejouable (`npx vite-node tools/probes/*.ts`), relancée et recoupée | sondes |
| **Mesuré sur fichiers** | Lu dans les GLB/glTF téléchargés | chapitre 06, mention [M] |
| **[V]** | Page lue en entier | tous |
| **[E]** | Extrait de résultat de recherche seulement | surtout 01, 02 (articles académiques), 05 (Hive Workshop inaccessible) |
| **[I]** | Inféré ou de mémoire | signalé au fil du texte |

Conséquence pratique : les règles tirées de WC3 et de Myth II sont des **choix de conception inspirés**, pas des faits établis. Ce qui les valide pour herocraft, ce sont les sondes et les tests du dépôt.

## 3. Arbitrages entre chapitres

| Sujet | Positions | Décision retenue | Raison |
|---|---|---|---|
| **Échelle du kit** | 06 : import ×1 (mur 4 tuiles de long, 4 de haut) | **×0,5 en plan** : module de 2 tuiles = empreinte du héros = « case HeroQuest ». Hauteur traitée à part (ligne suivante). À confirmer par l'essai visuel du jalon H0. | Salles réelles de 7 à 11 tuiles, relief total de 3,8 unités, paliers de 0,475 |
| **Hauteur et occultation** | Aucun chapitre | Caméra à 33,75° au-dessus de l'horizon : une pièce de hauteur *h* masque 1,5 × *h* tuiles derrière elle. **Plafond de 1,2 unité pour toute pièce ayant du sol marchable derrière elle** ; volumes hauts réservés au bord nord des salles. Caméra à borner (elle est orbitable aujourd'hui, `diorama-scene.ts:56-60`). | Un mur de 4 cache 6 tuiles et le héros entier |
| **Où passent les murs** | 03 : sur les arêtes ; 06 : 1 tuile d'épaisseur ; 01 : cellules de WFC | **Sur les tuiles**, en priorité sur la couronne déjà infranchissable des salles ; portes = embouchures des couloirs | Le pathing est par tuile ; une salle n'a que ~41 tuiles marchables |
| **Largeur de porte** | 01 : 2 ou 3 ; 02 : 2 démontré ; sonde P4 : 62 % de passage à 2 en façade, 0,7 % en coin | **3 tuiles, jamais sur un coin**, parvis 2×2 de chaque côté, chaque porte validée | Les couloirs font 3 ou 5 tuiles (`functional-topology.ts:159`) |
| **Sommets du terrain** | 03 : hauteurs aux coins ; reste : `elevation` par tuile | **`elevation` par tuile reste la vérité du cœur.** Le mesh en dérive via `surfaceY`. En mode terrasses : une dalle plate par tuile et des faces verticales entre niveaux. | Ne touche pas au pathing ; les empreintes tombent sur des faces planes |
| **Ordre des passes** | 02 : squelette puis poses ; 03 : terrassement après placement ; 05 : relief puis salles | topologie → relief, fluides → spawn, objectif, **sorties réparées** → **squelette** → plan de site → terrassement **puis** revalidation → décor bloquant → nature → ambiance → peinture du sol → garde en assertion | Le terrassement change `walkable` hors de l'empreinte : on valide après lui |
| **Modèle de données** | `Placement` défini deux fois (01, 04), `pathMask` trois fois (01, 05, 06) | Un seul `PieceDef` (manifeste) et un seul `Placement` `{pieceId, x, y, rot 0–3, variant}` en tuiles, coin nord-ouest ; le rendu convertit. Masque par tuile : libre / bloqué / passage obligé, plus un halo non constructible. Pas de sous-cellules. | Le cœur reste en entiers et en tuiles |
| **Budget** | 04 : 30 types, 75 000 triangles ; 06 : 45 types, 95 000 | **35 types de pièces, 85 000 triangles pour le kit**, contrôlés sur le manifeste dans les tests | Laisse 15 000 triangles au terrain et aux unités, 12 draw calls de marge |
| **Atlas et matériau** | 04 : atlas 1024², shader toon ; 06 : atlas fusionné 2048², matériau standard | Atlas fusionné au build, **un** shader toon partagé ; recoloration par instance plutôt que par décalage d'UV | Un seul matériau pour tout le kit |
| **Recalage des pivots** | 04 : au chargement ; 06 : au build | **Au build**, écrit dans le manifeste | Le cœur doit connaître empreintes et hauteurs sans WebGL |

## 4. Errata connus des chapitres

| Chapitre | Erreur | Correction |
|---|---|---|
| 01 | Suppose 9 salles rectangulaires avec entrées modélisées | Le code produit **6 salles elliptiques** (rx 3–5, ry 3–4) reliées de centre à centre, sans embouchure stockée. Les exporter est un prérequis (jalon H1). |
| 01 | Exemple 7×7 : allée réservée sur les colonnes 0 à 3 | Il faut 0 à 4 pour couvrir l'empreinte 2×2 |
| 02 | « Un couloir de 4 résiste à tout prop isolé » | Vrai pour un prop 1×1 seulement |
| 02 | Squelette < 1 ms, pose ≈ 0,1 ms | Mesuré : 2,2 ms par carte (p95 4,5) et ≈ 0,2 ms par pose |
| 02 | `Unsolvable` si le relief seul est insoluble | 19 % des cartes ont déjà une sortie inatteignable : réparer les sorties d'abord |
| 03 | Refus au-delà de 0,6 de dénivelé, et socle jusqu'à 1,2 | Garder la table de décision (§ Cours c) ; gradins au pas d'un palier (0,475), pas 0,25 ; K = 8 |
| 03 | Insiste sur le terrassement | La sonde R2 montre que le frein est l'encombrement : 29 % des salles acceptent un 4×4, 88 % une fois les props dégagés |
| 04 | « Caméra fixe » | Elle est orbitable aujourd'hui |
| 04 | « Un nœud = une pièce » | 5 fichiers Dungeon et 28 Hexagon ont 2 ou 3 nœuds : fusionner par fichier au build |
| 05 | Schéma du camp : ouvertures d'1 tuile, axe coupé par le feu | Ouvertures de 3 tuiles, axe libre |
| 05 | Couloir libre de 2 tuiles avec décor bloquant | Aucun décor bloquant dans un couloir de 3 ; ambiance non bloquante seulement |
| 06 | « Import à l'échelle 1, donc 1 tuile = 1 unité » | Voir § 3, échelle ×0,5 en plan |
| sonde O3 | « Le CAMP se pose sur le feu de l'objectif » présenté comme un défaut | C'est le comportement voulu : l'objectif est l'endroit où l'on bâtit. L'habillage doit donc garder cette zone libre et constructible. |

## 5. Ce qui manque encore

| Lacune | Pourquoi elle compte | Comment la lever |
|---|---|---|
| Ouverture réelle de `wall_doorway`, taille des personnages KayKit | Fixe l'échelle et la forme des portes | Mesure sur fichier (jalon H0) |
| Rendu de l'atlas fusionné, sens des faces après cuisson de la transformation | Risque de coutures et de faces inversées | Essai dans Babylon (jalon H0) |
| Packs Kenney, KayKit Forest Nature | Palissades, quais, nature verte | Téléchargement à autoriser par l'utilisateur, ou génération en code |
| WebGL 2 sur Smart TV (mémoire, textures compressées) | Budget réel inconnu | Essai sur un téléviseur cible |
| Raccord des sorties entre deux cartes voisines | L'habillage des bords en dépend | Hors périmètre ; dépend du point P1 de `TODOLIST.md` |
| Sources WC3 (falaises par signature de coins, ubersplats) et Myth II (aplatissement sous les modèles) | Niveau [E] ou [I] | Sans conséquence : traitées comme choix de conception |
