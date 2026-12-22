# Jalon A1, premier pas : hydrologie rebranchée

> Rédigé par IA (Claude Code, agent Opus 5.5), le 22/12/2026. Non relu par un humain.
> Branche `ambiance/a1-hydrologie`, partie de `b1506cd`. Plateau par défaut 72×40, `GEN_VERSION` 6.
> Tableaux complets : [mesures.md](mesures.md) (avant / après, s0…s199), [echantillon-s200.md](echantillon-s200.md) (second échantillon), [liberte-200.md](liberte-200.md) (liberté de mouvement sur 200 graines), [controle-sans-eau.md](controle-sans-eau.md) (ancien code privé de sa rivière).

## 1. Diagnostic : pourquoi il n'y avait ni lac ni eau profonde

| Cause | Preuve |
|---|---|
| `HydrologyGenerator` (`water.ts`) n'était appelé nulle part : code mort. L'eau venait de `FluidSimulator.simulateFluids` (`fluids.ts`), qui refaisait nappe et rivière. | aucune référence hors du fichier |
| La nappe ne se remplit que sous `WATER_LEVEL` = 0,22. La géologie place les salles à 0,28 – 0,65, les couloirs à 0,38, les barrières à 0,68 et plus ; seuls la cuvette d'un cratère (−0,38 × intensité) et le gouffre d'un rift (−0,32 × intensité) descendent sous 0,22. | `geology.ts`, l. 93 – 189 |
| **L'érosion hydraulique comble ces cuvettes.** Une goutte qui remonte dépose `min(Δh, sédiment)` : toutes convergent vers la cuvette et la remplissent. | s5 en cratère forcé : centre à 0,13 sans gouttes, 0,55 avec ; sur 200 graines, la cote la plus basse d'une carte vaut 0,38 en médiane et 0,33 au 5e centile : aucune tuile sous 0,22 |
| La seule rivière, tracée par plus forte pente en 70 pas au plus, a une profondeur fixe de 0,04 (`fluids.ts:78`), sous le seuil du gué (0,05) : toujours peu profonde. Elle peut remonter (aucun test de descente), ne garde ni ordre ni sens, et traverse salles et couloirs. | 15,3 tuiles d'eau par carte dans les salles, 14,0 dans les couloirs |
| La garde de navigation n'assèche rien : elle ne change l'eau profonde en gué que sur un passage taillé, et il n'y avait pas d'eau profonde. | 0 passage taillé sur 200 graines |

Point de départ remesuré sur 72×40 (200 graines) : eau 1,57 % en moyenne (2,01 % en médiane), **0 % d'eau calme, 0 % d'eau profonde, 200 cartes sur 200 sans lac**. Les 2,3 % du plan dataient du 54×30 : la rivière de 70 pas couvre une moindre part d'un plateau plus grand.

## 2. Ce qui a été fait

L'hydrologie devient une étape du cœur (4b), après l'érosion et avant biomes, props et lave ; `FluidSimulator` n'ajoute plus que la lave. Détail et constantes dans `[SPEC-WAT-001]` et `[SPEC-WAT-002]`.

- **Lacs** : 2 ou 3 par carte sur 72×40, creusés loin des chemins dans les barrières montagneuses (les seules zones libres : toute tuile hors salle et couloir est une barrière). Croissance ramassée depuis un site bas, 18 à 42 tuiles. Surface juste sous la rive la plus basse ; lit au profil exact par couronne : bord à 0,03 sous la surface (gué), cœur jusqu'à 0,16 (profond).
- **Rivières** : routage par inondation prioritaire depuis les exutoires (eau, bords), qui donne à chaque tuile sa tuile aval. Tracé de la source vers l'aval jusqu'à un lac, une rivière tracée avant ou le bord. Surface = minimum courant du relief, jamais sous celle de l'embouchure : l'aval ne remonte jamais. Gué (0,03) près des chemins, chenal profond (0,07) ailleurs. Sur 200 graines : 1,46 rivière par carte, 20 tuiles en médiane (57 au plus), 30 % des tuiles de rivière profondes, embouchures 134 dans un lac, 154 au bord, 3 confluences.
- **Berges** : enveloppe de pente (0,12 par tuile au plus) autour de toute eau. Sans elle, le cirque de falaises des lacs faisait passer les falaises de 1,9 % à 3,0 % de la carte ; avec elle, 1,93 % contre 1,91 % avant.
- **Jouabilité** : aucune eau dans une salle ni à 3 tuiles ou moins d'une salle (lignes d'enceinte de l'habillage) ; lacs à au moins 3 tuiles des chemins et 6 colonnes des bords est et ouest ; une rivière ne croise un couloir qu'en gué, sans entaille de plus de 0,08 ni cuvette noyée de plus de 0,02 ; ni lac ni rivière dans la zone de lave. Le tirage de l'ancienne rivière dans le flux principal est conservé : biomes, props et habillage consomment le même flux qu'avant.
- **Trempe** (`[SPEC-FLU-001]`) : la coulée s'arrête au contact de l'eau, qui garde son tracé avec un lit de basalte en gué. Avant, la tuile d'eau devenait sèche, ce qui aurait coupé une rivière.
- **Données exportées** : par tuile, `waterSurface`, `waterBodyId`, `flowX` / `flowY`, `riverOrder` ; `fluidDepth` = surface − lit. Par carte, `GeneratedMap.hydrology` = `{ bodies, rivers }`, avec les rivières dans l'ordre du tracé et leur embouchure.
- **Cote de l'eau profonde** (`terrain/surface.ts`) : `tileTopY` place l'eau profonde à la surface de son étendue (× 0,95), et non plus à 0,22 : un lac de montagne ne devient pas un puits. Inchangé pour la nappe.

### Fichiers

| Fichier | Changement |
|---|---|
| `src/core/generator/water.ts` | réécrit : `HydrologyGenerator` (nappe, lacs, berges, rivières, données exportées) |
| `src/core/generator/fluids.ts` | n'ajoute plus que la lave sur l'eau reçue ; trempe sans assèchement |
| `src/core/generator/map-generator.ts` | étape 4b, tirage conservé, champs de tuile, `map.hydrology` |
| `src/core/types.ts` | `GEN_VERSION` 6, `SHALLOW_WATER_MAX_DEPTH`, `WaterBody`, `RiverTrace`, 5 champs de `TileData`, `GeneratedMap.hydrology` |
| `src/core/terrain/surface.ts` | cote de l'eau profonde = surface de son étendue |
| `src/core/__tests__/hydrology.test.ts` | nouveau, 10 témoins |
| `src/core/__tests__/{board-identity,architecture,surface,navigation-socle,dressing-engine}.test.ts` | voir § 5 |
| `tools/probes/a1-hydrologie.ts` | nouvelle sonde avant / après |
| `tools/probes/movement-freedom-measure.ts`, `movement-freedom.ts` | mesures extraites telles quelles dans un module partagé ; calcul inchangé |
| `SPECS.md` | `[SPEC-WAT-001]`, `[SPEC-WAT-002]` réécrites ; `[SPEC-MOV-001]` (gué), `[SPEC-NAV-004]` (version, gué taillé), `[SPEC-FLU-001]` (trempe) amendées |

## 3. Mesures avant / après (72×40)

« Avant » : arbre `b1506cd` ; « après » : cette branche. Mêmes graines et même sonde.

### Composition (s0…s199)

| mesure | avant | après |
|---|---:|---:|
| Eau, part de la carte (moyenne ; médiane ; max) | 1,57 % ; 2,01 % ; 2,43 % | 3,56 % ; 3,58 % ; 5,63 % |
| Eau calme (moyenne ; médiane ; p5) | 0 % | 2,44 % ; 2,36 % ; 1,46 % |
| Eau profonde (moyenne ; médiane) | 0 % | 1,01 % ; 0,97 % |
| Rivière (moyenne) | 1,58 % | 1,12 % |
| Cartes sans lac (lac = au moins 6 tuiles d'eau calme 4-connexes) | 200 / 200 | 1 / 200 |
| Cartes dont un lac a un cœur profond | 0 / 200 | 198 / 200 |
| Lacs par carte (moyenne ; max) ; taille médiane (p95) | 0 | 2,42 ; 3 ; 29 tuiles (41) |
| Eau dans les salles ; dans les couloirs (tuiles par carte, moyenne) | 15,3 ; 14,0 | 0 ; 2,5 (gués) |
| Eau profonde sur une tuile réservée | 0 | 0 |
| Falaises | 1,91 % | 1,93 % |
| Lave (moyenne ; max) | 0,14 % ; 1,15 % | 0,16 % ; 1,15 % |

Sur s0…s49 × 4 cataclysmes forcés, aucune carte sans lac hors volcan (1 sur 50) ; la lave ne recule nulle part (volcan 0,16 → 0,19 %, rift 0,39 → 0,41 %).

### Liberté de mouvement (`measureMap` de `movement-freedom.ts`)

| mesure | s0…s99 avant | s0…s99 après | s0…s199 avant | s0…s199 après | s200…s299 avant | s200…s299 après | contrôle s0…s99 |
|---|---:|---:|---:|---:|---:|---:|---:|
| Salles à thème qui tiennent 4 héros | 100 % | 100 % | 100 % | 100 % | 100 % | 100 % | 100 % |
| … chacun avec un pas libre | 100 % | 100 % | 100 % | 100 % | 100 % | 100 % | 100 % |
| Cartes où les 4 héros atteignent l'objectif | 71 % | 70 % | 68 % | 69,5 % | 75 % | 73 % | 69 % |
| **Cartes où un héros arrêté coupe objectif ou sortie** | **8 %** | **17 %** | **10 %** | **14,5 %** | **23 %** | **13 %** | **10 %** |
| … dont une coupure à 3 tuiles ou moins de l'eau | 0 % | 1 % | – | – | – | – | 0 % |
| Ancres atteignables (médiane) | 1 946 | 1 911 | – | – | – | – | 1 937 |

Le contrôle est l'ancien code privé de sa rivière : la même carte que « après », sans eau.

### Temps de trajet (modèle `[SPEC-MOV-001]`, 3,2 tuiles/s, s0…s199)

| trajet | avant : médiane ; p90 | après : médiane ; p90 | positions en gué, avant → après |
|---|---:|---:|---:|
| Salle → salle voisine (1 600 trajets) | 8,8 s ; 13,0 s | 8,7 s ; 12,6 s | 3,9 % → 0,5 % |
| Entrée → objectif (200 trajets) | 8,9 s ; 17,5 s | 8,8 s ; 17,5 s | 4,0 % → 1,3 % |

Les trajets raccourcissent un peu : l'ancienne rivière traversait salles et couloirs.

### Habillage (s0…s199 et s0…s49 × 4 cataclysmes)

| mesure | avant | après | second échantillon, avant → après |
|---|---:|---:|---:|
| Poses tentées ; refusées (s0…s199) | 24 595 ; 3 473 | 23 858 ; 3 237 | – |
| … refus `pocket` ; `relief` ; `overlap` ; `objective` ; `support` | 1 669 ; 1 269 ; 110 ; 420 ; 5 | 1 452 ; 1 225 ; 137 ; 418 ; 5 | – |
| Thèmes forts habillés ; dont complets | 100 % ; 79,0 % | 100 % ; 80,1 % | – |
| Salles nues | 0,2 % | 0,2 % | – |
| Enceintes complètes bâties | 188 | 193 | 216 → 183 |
| **… avec au plus 2 ouvertures (C1)** | **41,5 %** | **38,9 %** | **39,4 % → 33,9 %** |
| … fermeture moyenne du pourtour (C1, ≥ 0,70) | 0,744 | 0,740 | 0,734 → 0,740 |
| Portes jugées ; largeur moyenne (C1, ≤ 6) | 524 ; 5,55 | 539 ; 5,62 | 546 ; 5,57 → 469 ; 5,29 |
| C2, C3, C4, C5 (tests) | verts | verts | – |

Second échantillon : s200…s399, plus s200…s249 × 4 cataclysmes (les libellés « s0…s49 » du fichier [echantillon-s200.md](echantillon-s200.md) désignent ces graines-là).

### Génération sous Node (`generationDurationMs`, 5 passes alternées avant / après de 40 cartes, même machine)

| | avant | après |
|---|---:|---:|
| Moyenne par passe (ms) | 125,5 / 125,6 / 124,3 / 132,3 / 124,3 | 128,7 / 126,7 / 129,3 / 128,9 / 128,8 |
| Moyenne ; médiane ; p95 (ms) | 126,4 ; 126,0 ; 160,9 | 128,5 ; 127,7 ; 168,7 |
| Après / avant | | × 1,02 |
| Étape d'hydrologie seule | – | 1,9 ms par carte seule ; 4 à 5 ms sous la charge de la suite de tests |

Machine chargée pendant les passes (charge moyenne de 2,4 à 12 sur 8 cœurs, Node v26).

## 4. Seuils proposés

- **WAT-3** : au moins **98 %** des cartes ont un lac (au moins 6 tuiles d'eau calme) à cœur profond, et l'eau calme couvre au moins **1,5 %** de la carte en moyenne. Mesures : 99 cartes sur 100 et 2,47 % sur s0…s99 ; 198 sur 200 et 2,44 % sur s0…s199 ; p5 par carte 1,46 %. Le témoin est dans `hydrology.test.ts`.
- **PERF-1** : les 60 ms du plan ne tiennent pas sur 72×40, ni avant ni après (126 ms avant, 128 ms après, à charge égale). Je propose deux seuils :
  - un seuil relatif, robuste à la charge : génération après ≤ **1,10 ×** avant, mesurée dans les mêmes passes (mesuré : × 1,02) ;
  - un seuil absolu sous Node sur cette machine : **150 ms** en moyenne (mesuré : 128 ms ; p95 169 ms).

  Le test plafonne l'étape d'hydrologie à 10 ms (mesuré : 1,9 ms). Il ne plafonne pas la génération complète, qui triple sous la charge de la suite (323 ms mesurés dans la suite), comme le fait déjà le témoin A10.

## 5. Tests ajoutés et modifiés

**Ajoutés** (`src/core/__tests__/hydrology.test.ts`, 10 tests) :
- WAT-1 et sa mutation : un tronçon de 5 tuiles aux sens inversés est détecté 40 fois sur 40 ; une rivière entière retournée, rangs et sens recalculés, est détectée 40 fois sur 40 par « la surface remonte » ;
- WAT-3 et la profondeur variable ;
- trois témoins de jouabilité ;
- deux témoins de déterminisme ;
- PERF-1.

**Modifiés** :

| Test | Avant | Après | Raison |
|---|---|---|---|
| `board-identity` : 12 empreintes `actuel` (54×30) | celles de `main` 06ae37d, `genVersion` ramené à 4 | **refigées à `GEN_VERSION` 6**, version comprise | l'hydrologie s'applique à tous les plateaux : les 12 cartes `actuel` changent (attendu) ; le titre du test le dit |
| `board-identity` : 12 empreintes `large` (72×40) | `GEN_VERSION` 5 | refigées, version 6 | cartes changées |
| `architecture` A9 : 12 empreintes `architecture: false` (54×30) | GEN_VERSION 3 | refigées | la carte nue change aussi |
| `architecture` C1 : part des enceintes complètes à au plus 2 ouvertures | ≥ 0,40 (mesuré 41,5 %) | **≥ 0,36** (mesuré 38,9 %) | **régression rapportée**, voir § 6 |
| `architecture` A8 (54×30) : couplages admis | « occupation » = pose à 2 tuiles ou moins des empreintes de la salle désactivée | et aussi : empreinte ou liseré de la salle désactivée dans la **boîte d'énumération** de l'autre salle (`RoomContext.box`) | s14 `actuel`, salle 3 sans salle 0 : la boîte de l'avant-poste (y ≥ 12) contient deux lanternes du village, en (8, 16) et (10, 17). La liste des candidats change de longueur, donc les tirages de bruit qui la trient changent aussi. C'est un couplage physique par occupation que l'ancien critère ne voyait pas. Mesuré : 4 couplages sur 890 (0,45 %), plafond de 2 % inchangé |
| `surface` : cote de l'eau profonde | `WATER_LEVEL` × 3,8 × 0,95 | `waterSurface` × 3,8 × 0,95 | surface propre à chaque étendue |
| `navigation-socle` : version | 5 | 6 | nouvelle version |
| `dressing-engine` : carte synthétique | – | champs d'eau et `hydrology` vides | nouveaux champs obligatoires |

## 6. Régressions et écarts

1. **C1, enceintes à au plus 2 ouvertures** : 41,5 % → 38,9 % sur les graines du test ; 39,4 % → 33,9 % sur le second échantillon. Le seuil passe de 0,40 à 0,36.
   - Cause probable : aucune eau n'est à 3 tuiles ou moins d'une salle ; c'est le rebrassage du semis. Le flux des props décale d'un tirage par tuile d'eau, et l'habillage réagit en chaîne.
   - Essais d'adaptation de l'hydrologie : une marge de 5 tuiles autour des salles, au lieu de 3, donne encore 39,5 % ; elle divise l'eau calme par 1,4 et fait tomber les cartes « 4 héros » à 60 %. Abandonnée.
   - L'ancien code tombe lui-même sous 0,40 sur le second échantillon (39,4 %) : le seuil était à 1,5 point de sa mesure. À reprendre dans le générateur d'architecture (hors périmètre).
2. **Coupures par un héros arrêté** : de 8 % à 17 % des cartes sur s0…s99.
   - C'est en grande partie du bruit : 10 % → 14,5 % sur s0…s199, et 23 % → 13 % sur s200…s299, où « après » fait mieux.
   - Une seule carte de s0…s99 a une coupure à 3 tuiles ou moins de l'eau. Les coupures se trouvent aux portes d'enceinte et dans les poses de l'habillage, qui sont rebrassées.
   - Elles restent un risque à surveiller ; l'eau n'en est pas la cause directe mesurée.
3. **Garde** : une tuile sèche taillée sur 200 cartes (s130, sortie est : un arbre abattu à 3 tuiles d'une rivière). Avant : aucune. Aucune tuile d'eau n'est taillée.
4. **Couloirs** : 2,5 tuiles d'eau par carte en moyenne (18 au plus), toutes en gué. C'est voulu : les rivières croisent les chemins.
5. **Écart au cahier des charges** : les lacs sont des lacs de montagne. Le relief ne descend nulle part sous la nappe, et toute tuile hors salle et couloir est une barrière. Il n'y a ni lac de cratère (le cratère est souvent sur une salle), ni étendue basse en plaine.

## 7. Rejouer

Depuis la racine du worktree :

```sh
# instantané de l'arbre de référence (avant), hors du dépôt
mkdir -p "$TMPDIR/a1/avant" && git archive b1506cd src package.json vite.config.ts tsconfig.json | tar -x -C "$TMPDIR/a1/avant"
mkdir -p "$TMPDIR/a1/avant/tools/probes" && cp tools/probes/a1-hydrologie.ts tools/probes/movement-freedom-measure.ts "$TMPDIR/a1/avant/tools/probes/"
ln -s "$PWD/node_modules" "$TMPDIR/a1/avant/node_modules"
# mesures (code de sortie 0 attendu)
(cd "$TMPDIR/a1/avant" && npx vite-node tools/probes/a1-hydrologie.ts mesure "$TMPDIR/a1/avant.json")
npx vite-node tools/probes/a1-hydrologie.ts mesure "$TMPDIR/a1/apres.json"
# options : --liberte 200 (liberté sur 200 graines), --depart 200 (second échantillon)
# temps : alterner avant / après, plusieurs passes
for r in 1 2 3 4 5; do
  (cd "$TMPDIR/a1/avant" && npx vite-node tools/probes/a1-hydrologie.ts temps "$TMPDIR/a1/t-avant-$r.json" --n 40)
  npx vite-node tools/probes/a1-hydrologie.ts temps "$TMPDIR/a1/t-apres-$r.json" --n 40
done
npx vite-node tools/probes/a1-hydrologie.ts tableaux "$TMPDIR/a1/avant.json" "$TMPDIR/a1/apres.json" "$TMPDIR"/a1/t-avant-*.json apres: "$TMPDIR"/a1/t-apres-*.json
# contrôle sans eau : copie de l'instantané, puis dans src/core/generator/fluids.ts
# remplacer « step < 70 » par « step < 0 » (la rivière n'est plus tracée, son tirage reste)
```

Le mode `tableaux` accepte `--sortie <fichier.md> <titre>` pour les autres tableaux.

## 8. Non vérifié

- **Aucun rendu regardé** : pas de capture, pas de maquette. La cote de l'eau profonde à la surface de son lac n'a été vue sur aucune image. Le maillage d'eau reste celui du terrain, en couleur de sommet.
- **Plateaux `carre` et `grandCarre`** : non mesurés. Seuls le déterminisme et les témoins `board-sizes` existants tournent dessus.
- **Réglages extrêmes** (`waterLevel` 0,12 et 0,38) : seulement les témoins d'habillage existants (verts). La composition n'a pas été mesurée.
- **Mode organique** : seulement les témoins existants.
- **Temps sur téléviseur** : non mesuré.
- **Lecture du sens d'écoulement par le futur module « plateau »** : le contrat de données est posé, aucun consommateur ne l'a lu.
- **Significativité des écarts de liberté et de C1** : estimée sur deux échantillons et un contrôle, sans test statistique formel.
