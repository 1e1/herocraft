# Liberté de mouvement du héros 2×2 — plateau actuel (54×30)

> Généré par `npx vite-node tools/probes/movement-freedom.ts` le 2026-12-22. Graines s0…s199, options par défaut (habillage activé, terrasses) ; colonne de contrôle : mêmes graines avec `architecture: false` (carte nue, anciens props).

Définitions : une **ancre** est le coin haut-gauche d'une empreinte 2×2 libre (clearance ≥ 2, champ final). **Largeur libre** en une position : côté du plus grand carré de tuiles marchables qui couvre l'empreinte du héros ; deux héros se croisent ou marchent de front à partir de 4. **Capacité** d'une salle : empilement glouton ligne par ligne (haut-gauche d'abord) d'empreintes 2×2 disjointes, entièrement dans la salle et atteignables. **4 héros avec un pas libre** : on cherche 4 positions parmi cet empilement telles que chaque héros puisse faire un pas orthogonal sans chevaucher les autres (borne basse : on ne cherche pas hors de l'empilement). **Blocage** : les n héros sont posés au spawn puis aux ancres libres les plus proches (ordre BFS) ; pour chacun, les autres sont des obstacles 2×2 immobiles. **Coupure** : un héros arrêté en une position des chemins spawn → objectif / sorties (hors spawn et ancres de sortie) ; on regarde si le spawn atteint encore l'objectif et les deux sorties.

## 1. Carte habillée (défaut)

| Mesure (par carte sauf mention) | moyenne | médiane | p5 | p95 |
|---|---|---|---|---|
| **Espace praticable** | | | | |
| Ancres 2×2 atteignables depuis le spawn | 1016 | 1019 | 927 | 1109 |
| … en % des ancres libres de la carte | 98,4 | 98,9 | 95,9 | 99,9 |
| … en % des positions d'ancre ((L−1)×(H−1)) | 66,1 | 66,3 | 60,3 | 72,2 |
| Surface marchable réellement atteignable (% des tuiles marchables) | 92,6 | 93,0 | 88,3 | 96,0 |
| Surface atteignable (% de la carte) | 81,6 | 82,0 | 76,2 | 86,4 |
| **Salles (toutes, par salle)** | | | | |
| Tuiles de la salle | 41 | 35 | 29 | 63 |
| Ancres 2×2 libres entièrement dans la salle (champ final) | 16 | 15 | 6 | 30 |
| Capacité : héros 2×2 posables ensemble (glouton) | 5 | 5 | 3 | 9 |
| **Couloirs et passages** | | | | |
| Longueur spawn → objectif (tuiles) | 24 | 21 | 6 | 46 |
| Largeur libre le long de spawn → objectif (par position) | 6,8 | 7,0 | 3,0 | 11,0 |
| Part de spawn → objectif à largeur ≥ 4 (%) | 92,8 | 96,4 | 73,7 | 100,0 |
| Part de tous les chemins (objectif + sorties) à largeur ≥ 4 (%) | 82,9 | 84,3 | 69,0 | 94,4 |
| Goulots d'une voie sur spawn → objectif (nombre) | 0,7 | 1,0 | 0,0 | 2,0 |
| … longueur cumulée (tuiles) | 2,0 | 1,0 | 0,0 | 7,0 |
| … longueur d'un goulot (par goulot) | 2,8 | 2,0 | 1,0 | 7,0 |
| Goulots d'une voie, tous chemins (nombre) | 4,7 | 5,0 | 2,0 | 8,0 |
| Tuiles de couloir couvertes par un carré libre ≥ 4 (%) | 97,1 | 97,8 | 91,4 | 100,0 |
| **Blocage à plusieurs** | | | | |
| 2 héros partis ensemble du spawn : nombre qui atteint l'objectif, les autres arrêtés | 1,98 | 2,00 | 2,00 | 2,00 |
| 3 héros partis ensemble du spawn : nombre qui atteint l'objectif, les autres arrêtés | 2,83 | 3,00 | 2,00 | 3,00 |
| 4 héros partis ensemble du spawn : nombre qui atteint l'objectif, les autres arrêtés | 3,39 | 3,00 | 2,00 | 4,00 |
| Positions des chemins où UN héros arrêté coupe objectif ou sortie | 6,7 | 4,0 | 0,0 | 20,0 |
| … en % des positions testées | 7,9 | 5,1 | 0,0 | 22,5 |
| … dont positions qui coupent l'objectif | 0,1 | 0,0 | 0,0 | 0,0 |
| … dont positions à plus de 3 tuiles d'une ancre de sortie | 4,8 | 2,0 | 0,0 | 17,0 |
| **Liberté locale** | | | | |
| Ancres atteignables à ≤ 5 tuiles, moyenne le long de spawn → objectif (max 81) | 61,6 | 61,5 | 52,1 | 72,0 |
| Plus grande zone d'ancres de clearance ≥ 4 (ancres) | 265 | 251 | 120 | 436 |
| … surface couverte (tuiles) | 553 | 528 | 266 | 886 |
| **Échelle** | | | | |
| Empreinte du héros / tuiles d'une salle (%) | 10,3 | 11,4 | 6,3 | 13,8 |
| Pas de héros (2 tuiles) pour traverser une salle (diamètre moyen / 2) | 4,2 | 4,0 | 3,5 | 5,0 |
| Pas de héros pour parcourir un couloir (tuiles / largeur / 2) | 6,4 | 6,2 | 1,3 | 13,0 |
| Pas de héros spawn → objectif | 11,8 | 10,5 | 3,0 | 23,0 |
| Pas de héros pour traverser la carte d'ouest en est | 27,0 | 27,0 | 27,0 | 27,0 |

Parts globales :

- salles à thème qui accueillent 4 héros : **83,6 %** ; en laissant à chacun un pas libre : **79,2 %** (1200 salles) ;
- toutes salles : 4 héros 83,6 %, 4 héros mobiles 79,2 % (1200 salles) ;
- positions de chemin (toutes cartes) à largeur ≥ 4 : spawn → objectif 91,8 %, tous chemins 82,9 % ; à largeur ≥ 5 : 68,3 % ;
- 2 héros : cartes où tous atteignent l'objectif 98,0 % ;
- 3 héros : cartes où tous atteignent l'objectif 85,0 % ;
- 4 héros : cartes où tous atteignent l'objectif 48,5 % ;
- cartes où un seul héros arrêté sur un chemin coupe l'objectif ou une sortie aux autres : **71,5 %** ; l'objectif seul : **2,0 %** ; par un goulot à plus de 3 tuiles d'une ancre de sortie : **58,0 %** ;
- cartes avec une grande zone ouverte (zone de clearance ≥ 4 couvrant ≥ 64 tuiles) : 100,0 %.

### Par salle et par thème (habillée)

| Salle → thème | n | tuiles (méd.) | ancres libres (méd.) | capacité (méd. ; p5) | accueille 4 | 4 avec un pas libre |
|---|---|---|---|---|---|---|
| départ → avant-poste | 200 | 35 | 20 | 6 ; 4 | 97,5 % | 96,5 % |
| atelier (objectif) → village | 200 | 35 | 19 | 6 ; 4 | 99,0 % | 92,5 % |
| repaire → camp | 200 | 35 | 12 | 4 ; 2 | 71,0 % | 64,0 % |
| trésor → ruine | 200 | 35 | 12 | 5 ; 3 | 76,0 % | 71,0 % |
| sanctuaire | 200 | 35 | 13 | 5 ; 3 | 83,0 % | 79,0 % |
| épicentre → sauvage | 200 | 35 | 10 | 4 ; 2 | 75,0 % | 72,0 % |

## 2. Contrôle : carte nue (`architecture: false`)

| Mesure (par carte sauf mention) | moyenne | médiane | p5 | p95 |
|---|---|---|---|---|
| **Espace praticable** | | | | |
| Ancres 2×2 atteignables depuis le spawn | 1077 | 1075 | 985 | 1166 |
| … en % des ancres libres de la carte | 97,8 | 98,3 | 94,8 | 99,5 |
| … en % des positions d'ancre ((L−1)×(H−1)) | 70,0 | 69,9 | 64,1 | 75,9 |
| Surface marchable réellement atteignable (% des tuiles marchables) | 93,2 | 93,5 | 89,0 | 96,4 |
| Surface atteignable (% de la carte) | 85,0 | 85,3 | 79,9 | 90,0 |
| **Salles (toutes, par salle)** | | | | |
| Tuiles de la salle | 41 | 35 | 29 | 63 |
| Ancres 2×2 libres entièrement dans la salle (champ final) | 16 | 15 | 5 | 33 |
| Capacité : héros 2×2 posables ensemble (glouton) | 6 | 5 | 3 | 10 |
| **Couloirs et passages** | | | | |
| Longueur spawn → objectif (tuiles) | 24 | 21 | 6 | 50 |
| Largeur libre le long de spawn → objectif (par position) | 7,1 | 7,0 | 3,0 | 11,0 |
| Part de spawn → objectif à largeur ≥ 4 (%) | 94,6 | 100,0 | 80,0 | 100,0 |
| Part de tous les chemins (objectif + sorties) à largeur ≥ 4 (%) | 85,8 | 87,0 | 72,6 | 96,1 |
| Goulots d'une voie sur spawn → objectif (nombre) | 0,6 | 0,0 | 0,0 | 2,0 |
| … longueur cumulée (tuiles) | 1,6 | 0,0 | 0,0 | 7,0 |
| … longueur d'un goulot (par goulot) | 2,6 | 2,0 | 1,0 | 6,0 |
| Goulots d'une voie, tous chemins (nombre) | 4,5 | 4,0 | 2,0 | 8,0 |
| Tuiles de couloir couvertes par un carré libre ≥ 4 (%) | 98,1 | 98,8 | 94,5 | 100,0 |
| **Blocage à plusieurs** | | | | |
| 2 héros partis ensemble du spawn : nombre qui atteint l'objectif, les autres arrêtés | 1,99 | 2,00 | 2,00 | 2,00 |
| 3 héros partis ensemble du spawn : nombre qui atteint l'objectif, les autres arrêtés | 2,86 | 3,00 | 2,00 | 3,00 |
| 4 héros partis ensemble du spawn : nombre qui atteint l'objectif, les autres arrêtés | 3,48 | 4,00 | 2,00 | 4,00 |
| Positions des chemins où UN héros arrêté coupe objectif ou sortie | 5,4 | 4,0 | 0,0 | 17,0 |
| … en % des positions testées | 6,2 | 4,7 | 0,0 | 19,4 |
| … dont positions qui coupent l'objectif | 0,2 | 0,0 | 0,0 | 0,0 |
| … dont positions à plus de 3 tuiles d'une ancre de sortie | 3,7 | 1,0 | 0,0 | 13,0 |
| **Liberté locale** | | | | |
| Ancres atteignables à ≤ 5 tuiles, moyenne le long de spawn → objectif (max 81) | 64,1 | 63,9 | 54,4 | 73,3 |
| Plus grande zone d'ancres de clearance ≥ 4 (ancres) | 289 | 276 | 138 | 478 |
| … surface couverte (tuiles) | 596 | 569 | 301 | 960 |
| **Échelle** | | | | |
| Empreinte du héros / tuiles d'une salle (%) | 10,3 | 11,4 | 6,3 | 13,8 |
| Pas de héros (2 tuiles) pour traverser une salle (diamètre moyen / 2) | 4,2 | 4,0 | 3,5 | 5,0 |
| Pas de héros pour parcourir un couloir (tuiles / largeur / 2) | 6,4 | 6,2 | 1,3 | 13,0 |
| Pas de héros spawn → objectif | 12,0 | 10,5 | 3,0 | 25,0 |
| Pas de héros pour traverser la carte d'ouest en est | 27,0 | 27,0 | 27,0 | 27,0 |

Parts globales :

- salles à thème qui accueillent 4 héros : **83,5 %** ; en laissant à chacun un pas libre : **81,9 %** (1200 salles) ;
- toutes salles : 4 héros 83,5 %, 4 héros mobiles 81,9 % (1200 salles) ;
- positions de chemin (toutes cartes) à largeur ≥ 4 : spawn → objectif 93,5 %, tous chemins 85,9 % ; à largeur ≥ 5 : 72,0 % ;
- 2 héros : cartes où tous atteignent l'objectif 98,5 % ;
- 3 héros : cartes où tous atteignent l'objectif 87,0 % ;
- 4 héros : cartes où tous atteignent l'objectif 55,5 % ;
- cartes où un seul héros arrêté sur un chemin coupe l'objectif ou une sortie aux autres : **69,0 %** ; l'objectif seul : **2,0 %** ; par un goulot à plus de 3 tuiles d'une ancre de sortie : **54,0 %** ;
- cartes avec une grande zone ouverte (zone de clearance ≥ 4 couvrant ≥ 64 tuiles) : 100,0 %.

### Par salle et par thème (nue)

| Salle → thème | n | tuiles (méd.) | ancres libres (méd.) | capacité (méd. ; p5) | accueille 4 | 4 avec un pas libre |
|---|---|---|---|---|---|---|
| départ → avant-poste | 200 | 35 | 20 | 6 ; 4 | 98,5 % | 95,5 % |
| atelier (objectif) → village | 200 | 35 | 20 | 6 ; 4 | 99,0 % | 98,0 % |
| repaire → camp | 200 | 35 | 9 | 4 ; 2 | 51,5 % | 51,0 % |
| trésor → ruine | 200 | 35 | 8 | 4 ; 3 | 87,0 % | 86,0 % |
| sanctuaire | 200 | 35 | 8 | 4 ; 2 | 73,5 % | 73,0 % |
| épicentre → sauvage | 200 | 35 | 12 | 6 ; 3 | 91,5 % | 88,0 % |

Durée de la sonde : 12,0 s (Node v26.9.0).

## Lecture

> Rédigée à la main sur le tirage s0…s199 ci-dessus (les mesures sont déterministes ; seule la durée varie). Conservée par la sonde quand on la relance.

**L'impression est confirmée, mais ce n'est pas un plateau fermé.** 82 % de la surface est atteignable et 98 % des ancres libres le sont depuis le spawn : le relief entre les salles se parcourt. Ce qui manque, c'est l'échelle et la place pour plusieurs héros :

- **Échelle.** Une salle fait 35 tuiles en médiane : un héros 2×2 en occupe 11 %, et on la traverse en 4 pas de héros. L'objectif est à 10,5 pas du spawn (médiane), et la carte fait 27 pas d'ouest en est sur 15 du nord au sud. Toute la mission tient en une dizaine de pas.
- **Salles, la première limite.** Capacité médiane : 5 héros 2×2 (p5 : 3). Une salle à thème sur six (16,4 %) ne peut pas accueillir 4 héros, et une sur cinq (20,8 %) ne le peut pas en laissant à chacun un pas libre. Pires thèmes : le camp (64 %), la ruine (71 %) et l'épicentre (72 %) ; la salle de départ (96,5 %) et le village (92,5 %) s'en sortent.
- **À 4, ça bloque.** Si 4 héros partent ensemble du spawn et que les autres restent arrêtés, tous n'atteignent l'objectif que sur 48,5 % des cartes (85 % à 3, 98 % à 2). Sur 71,5 % des cartes, un seul héros arrêté sur un chemin coupe une sortie aux autres (l'objectif seul : 2 %), et sur 58 % le goulot est à plus de 3 tuiles de l'ancre de sortie. Ce sont donc de vrais passages d'une voie, presque tous sur la route des sorties : 4,7 goulots par carte sur l'ensemble des chemins, contre 0,7 sur la route de l'objectif.
- **Couloirs, pas la limite principale.** Ils sont gravés sur 3 tuiles, mais bordés de terrain praticable : 97 % de leurs tuiles sont couvertes par un carré libre de 4 ou plus, et 92 % de la route spawn → objectif laisse passer deux héros de front. Les passages étroits viennent du relief près des bords, là où les sorties sont tirées (plus haute rangée atteignable du bord est ou ouest).
- **Habillage, un facteur secondaire.** Par rapport à la carte nue, il retire 5,7 % des ancres atteignables, fait perdre 2,7 points aux salles à thème qui accueillent 4 héros mobiles (81,9 → 79,2 %) et 7 points aux cartes où les 4 héros passent tous (55,5 → 48,5 %). Selon le thème, il en ajoute ou en retire : le camp gagne (51 → 64 %, car les anciens props étaient pires) ; la ruine (86 → 71 %) et l'épicentre (88 → 72 %) perdent.

**Ce qui limite le plus, dans l'ordre :** la taille des salles (et du plateau en pas de héros), puis l'accès aux sorties par des passages d'une voie. L'habillage vient loin derrière, et les couloirs tels que gravés ne limitent presque pas. La comparaison avec les candidats ([candidats.md](candidats.md)) confirme ce partage : élargir les couloirs et ajouter des couloirs de sortie à taille constante (`actuelOuvert`) règle les goulots, mais pas la capacité des salles.

Limites de la mesure : la capacité est un empilement glouton (borne basse de l'optimum), et le test « 4 héros avec un pas libre » ne cherche que dans cet empilement. Le test de blocage pose les héros serrés autour du spawn, ce qui est pessimiste pour un groupe qui se déplacerait en file. Les déplacements sont orthogonaux, comme dans le squelette ; l'A* du jeu autorise les diagonales, mais pas entre deux coins bloqués, ce qui ne change pas l'atteignabilité.
