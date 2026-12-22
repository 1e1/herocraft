# Lacs de forme naturelle (`GEN_VERSION` 8)

> Rédigé par IA (Claude Code, agent Opus 5.5), le 22/12/2026. Non relu par un humain.
> Branche `ambiance/a1-lacs`, partie de `68acf9f` (« avant »). Plateau 72×40.
> Tableaux complets : [mesures.md](mesures.md). Vues de dessus : `vue-<graine>-avant.png`, `vue-<graine>-apres.png`, et `planche-<graine>.png` (avant en haut, après en bas).

## 1. Ce qui a changé

Seule la pose des lacs change, dans `src/core/generator/water.ts`. Les rivières, les berges et la jouabilité restent celles de `GEN_VERSION` 6 et 7.

**Avant**, un lac « croissait » tuile par tuile depuis un site bas. Les marges de distance de Tchebychev aux chemins le coupaient alors en lignes droites, sa profondeur suivait des couronnes 4-voisines, et il restait petit : 18 à 42 tuiles. D'où les bassins rectangulaires ou en « L » vus sur les captures.

**Après** :

- **Forme tirée par lac** : rayon de base, étirement de 1 à 1,7, orientation libre, et contour $\rho(\varphi) < R\,(1 + \sum a_k \cos(k\varphi + p_k))$ à trois harmoniques (ordres 2, 3 et 5). On garde la composante connexe du centre et on bouche les trous.
- **Formes « bassin » écartées** : une forme dont la boîte englobante est remplie à 85 % ou plus, avec au moins 45 % de rive droite, est rejetée.
- **Forme posée entière ou pas du tout** : un lac ne se pose que là où sa forme tient entièrement dans la zone permise. Sinon son rayon baisse par pas de 0,5. Aucune marge ne coupe donc plus une rive en ligne droite.
- **Tailles variées** : le premier lac est « grand » (rayon 4,5 à 7, cinq formes essayées, la plus grande qui tient gagne). Les autres font un rayon de 2,6 à 4,2.
- **Profondeur selon la distance à la rive** : on mesure la distance euclidienne $d$ au centre de la plus proche tuile de terre ; la profondeur vaut $0{,}03 + 0{,}045\,(d-1)$, avec un plafond de 0,16. Le bord ($d \le \sqrt2$) reste un gué. Le cœur profond ($d \ge 2$) suit la rive, en retrait d'environ une tuile et demie.
- **Marges** : 3 tuiles des couloirs, inchangé. Bord de carte : 2 tuiles au lieu de 3. Bords est et ouest : 4 colonnes au lieu de 6. Salles : rien n'est changé (aucune eau à 3 tuiles ou moins). Une marge de 2 tuiles aux couloirs a été essayée : elle donnait de plus grands lacs, mais faisait tomber le compte C5 du moteur (§ 4). Écartée.
- **Indicateurs de forme**, purs, dans `src/core/generator/lake-shape.ts` : `straightShare`, `bboxFill`, `longestRun`, `looksLikeBasin`.
- **Coût** : le tramage de chaque forme est mis en cache, et les centres sont triés par place libre.

**Fichiers** :

| Fichier | Changement |
|---|---|
| `src/core/generator/water.ts` | pose des lacs réécrite |
| `src/core/generator/lake-shape.ts` | nouveau : indicateurs de forme |
| `src/core/types.ts` | `GEN_VERSION` 8 |
| `src/core/__tests__/hydrology.test.ts` | 4 témoins de forme ; WAT-3 relevé ; PERF-1 rendu relatif |
| `src/core/__tests__/board-identity.test.ts`, `architecture.test.ts` (A9), `navigation-socle.test.ts` | empreintes et version |
| `tools/probes/a1-hydrologie.ts` | forme des lacs, `--dossier`, modes `vues` et `planches` |
| `SPECS.md` | `[SPEC-WAT-001]` (lacs, marges, témoins), `[SPEC-NAV-004]` (version 8) |

## 2. Forme des lacs, avant / après (s0…s199, lacs d'au moins 6 tuiles)

| indicateur | avant | après |
|---|---:|---:|
| Part de la rive en segments droits ≥ 4 arêtes (p10 ; médiane ; p90) | 0,24 ; 0,45 ; 0,68 | 0,13 ; 0,29 ; 0,44 |
| Remplissage de la boîte englobante (p10 ; médiane ; p90) | 0,50 ; 0,67 ; 0,84 | 0,67 ; 0,75 ; 0,82 |
| Plus long segment droit, en arêtes (médiane ; p90 ; max) | 9 ; 13 ; 19 | 5 ; 7 ; 10 |
| Lacs « bassins » (boîte ≥ 0,9 et rive droite ≥ 0,6) | 14 / 485 | 0 / 437 |
| Taille d'un lac (médiane ; p95) | 29 ; 41 | 37 ; 85 |
| Plus grand lac d'une carte (p10 ; médiane ; p90) | 26 ; 36 ; 41 | 33 ; 57 ; 85 |
| Cartes avec un lac de 60 tuiles ou plus | 0 / 200 | 89 / 200 |

Les lacs d'avant avaient une boîte peu remplie à cause des formes en « L » et en chapelet, et non parce qu'ils étaient ronds. Après, la boîte est remplie comme celle d'une ellipse (0,75) avec peu de rive droite.

**Témoin** (`hydrology.test.ts`, « Forme », sur les lacs de 12 tuiles ou plus de s0…s99, des cataclysmes et de `actuel`) :
- part médiane de rive droite ≤ 0,40 (mesuré 0,29) ;
- lacs « bassins » ≤ 2 % (mesuré 0) ;
- plus long segment droit au 90e centile ≤ 8 arêtes (mesuré 6).

**Mutation** : chaque lac est remplacé par sa boîte englobante. Le témoin échoue alors sur au moins deux de ses trois critères ; vérifié vert.

Autres témoins de forme :
- grand lac de 60 tuiles ou plus sur au moins 40 % des cartes (mesuré 46 %) ;
- cœur qui suit la rive : peu profond à $\sqrt2$ ou moins, profond à 2 ou plus.

## 3. Jouabilité, avant / après (72×40)

| mesure | avant | après |
|---|---:|---:|
| Eau ; eau calme ; eau profonde (moyennes, s0…s199) | 3,56 % ; 2,44 % ; 1,01 % | 4,32 % ; 3,32 % ; 1,58 % |
| Eau dans les salles ; eau profonde réservée | 0 ; 0 | 0 ; 0 |
| Solutions cassées (s0…s199 + 4 × 50 cataclysmes) | 0 | 0 |
| Cartes où la garde taille un passage | 1 (une tuile sèche) | 0 |
| Salles à thème tenant 4 héros ; 4 avec un pas libre (s0…s199) | 100 % ; 100 % | 100 % ; 100 % |
| Cartes où les 4 héros atteignent l'objectif (s0…s199) | 85,5 % | 86,0 % |
| Cartes où un héros arrêté coupe objectif ou sortie (s0…s199) | 12,0 % | 12,5 % |
| … dont une coupure à 3 tuiles ou moins de l'eau | 1,0 % | 2,5 % |
| Salle → salle voisine, médiane ; p90 | 8,7 s ; 12,6 s | 8,7 s ; 12,9 s |
| Entrée → objectif, médiane ; p90 | 8,8 s ; 17,5 s | 8,8 s ; 17,2 s |
| C1 : enceintes à 2 ouvertures au plus (seuil 0,60) | 74,9 % | 77,4 % |
| C1 : fermeture moyenne (seuil 0,75) | 0,807 | 0,809 |
| C1 : largeur moyenne des portes (seuil 5) | 4,60 | 4,52 |
| Thèmes forts complets ; salles nues | 91,8 % ; 1,0 % | 91,8 % ; 0,7 % |
| Poses refusées (s0…s199) | 2 804 | 2 818 |
| Génération, 4 passes alternées de 40 cartes (moyenne) | 147,3 ms | 153,3 ms (× 1,04) |

C2 à C5 de `architecture.test.ts` sont verts, sans baisse de seuil :
- C1 : 77,4 % à 2 ouvertures au plus, fermeture 0,809, portes 4,52 ;
- C2 : ancres perdues 0,11 % ;
- C3 : 95 % des villages ont un bâtiment ;
- C4 : grand bâtiment dans 90,7 % des villages.

`navRepairs.afterDressing` est vide sur toutes les cartes (audit inclus dans « solutions cassées »). Le générateur d'architecture réagit bien aux nouveaux lacs : aucun de ses indicateurs ne recule.

La machine était partagée et chargée pendant les mesures (charge moyenne de 6 à 56 sur 8 cœurs) ; les temps sont indicatifs. L'étape d'hydrologie seule, mesurée en microbanc dans les mêmes conditions : 5,6 ms contre 4,3 ms avant.

## 4. Régression non résolue : test C5 du moteur de pose (`dressing-engine.test.ts`)

`npx vitest run` sort en **code 1** : 1 test échoue sur 319.

Il s'agit de « C5 — tests de mutation : fermer le passage d'un portail ancré… (graines réelles) ». Il exige au moins 38 portails ancrés posés sur s0…s49, en cartes nues. Mesuré : **33** ; avant : 39.

Ce test compte des occasions de poser un portail entre deux obstacles. Les obstacles sont surtout les arbres du semis. Or le flux aléatoire des props avance d'un nombre variable de tirages par tuile d'eau : tout changement de l'eau rebrasse les arbres de toute la carte. Les essais :

| variante | portails posés |
|---|---:|
| lacs à 2 tuiles des couloirs | 35 |
| lacs à 3 tuiles, première version des formes | 40 |
| état livré | 33 |
| **contrôle** : semis tiré tuile par tuile (indépendant de l'eau), avec ces lacs | **37** |
| **contrôle** : même semis, sans aucun lac | **37** |

Sur les 14 graines qui changent entre avant et après, les fenêtres regardées (s3, s5, s42) montrent des arbres déplacés près du portail, pas d'eau.

**Les lacs ne changent donc pas ce compte ; c'est le tirage du semis qui le fait varier autour de 37, sous un seuil fixé à 38** (la mesure de `GEN_VERSION` 7 moins une carte). Je n'ai pas baissé ce seuil, conformément à la consigne. Le découplage du semis a été essayé puis retiré : il change toutes les cartes et ne suffit pas (37).

À trancher par l'orchestrateur ou le propriétaire :
- **(a)** fixer le seuil à la moyenne observée moins l'écart du tirage (par exemple 33) ;
- **(b)** découpler le semis de l'eau (tirage par tuile dans `props.ts`) et refixer le seuil sur 37.

La part de fermetures détectées reste au-dessus de son seuil : 14 / 33 = 42 % (seuil 25 %).

## 5. Autres seuils modifiés

| Seuil | Avant | Après | Mesure | Raison |
|---|---|---|---|---|
| WAT-3, eau calme moyenne | ≥ 1,5 % | **≥ 2,5 %** (relevé) | 3,38 % | plus d'eau calme |
| PERF-1, coût de l'hydrologie | ≤ 10 ms en absolu | **≤ 5 % de la génération complète mesurée dans la même suite** | 7,6 ms pour 528 ms dans la suite (1,4 %) ; avant 1,3 % | la machine partagée variait du simple au quadruple : le seuil absolu échouait sous la charge (12,5 ms pour 500 ms), pas sous le code. Au calme (≈ 130 ms par carte), 5 % fait 6,5 ms : plus strict que 10 ms. |

## 6. Ce que montrent les vues de dessus

Six graines : s0, s1, s3, s17, s42, s211. Codes de couleur :
- relief ombré du vert foncé (bas) au vert clair (haut) ;
- salles beige clair, couloirs brun clair ;
- eau peu profonde bleu clair, de plus en plus sombre avec la profondeur ;
- rivières bleu moyen ;
- falaises brun foncé, lave rouge.

**Avant** :
- s17 : un lac en bande rectangulaire de 1 à 2 tuiles le long du haut de la carte ;
- s1 : un bloc carré en bas à gauche ;
- s42 et s3 : des lacs en « L », dont le bras épouse une rivière ;
- les cœurs profonds sont des rectangles de 2 × 3 tuiles.

**Après** :
- des taches ovales ou en haricot, orientées au hasard, au bord dentelé en escalier, sans long bord droit ;
- le dégradé de profondeur suit la rive : bleu clair au bord, cœur bleu nuit au centre, sans rectangle posé au milieu ;
- un grand lac par carte sur la moitié des cartes : s3 au centre-droit entre trois salles ; s17 en haut à droite ; s211 en bas au centre ;
- les lacs restent dans les bandes de montagne et ne touchent ni salle ni couloir.

**Défauts vus** :
1. Les rivières gardent leurs coudes à angle droit et leurs longs tronçons rectilignes (s0, s3, s211). Elles sont maintenant l'élément le plus artificiel de la vue. En s211, une rivière fait un crochet serré autour d'un petit lac avant d'y entrer, et en s0 une rivière longe un lac en « L ». Leur tracé suit l'inondation prioritaire en 4-voisins (§ 7).
2. Quelques rives gardent une rangée droite de 5 à 6 tuiles : le bas du grand lac de s211, le bas de celui de s42. C'est l'escalier du tramage sur une ellipse peu courbée ; le témoin l'admet (p90 ≤ 8 arêtes).
3. Les petits lacs (20 à 35 tuiles) se lisent encore comme des « gouttes » assez semblables d'une carte à l'autre : la variété vient surtout du grand lac.
4. Sur une graine sur deux, le grand lac n'atteint pas 60 tuiles, faute de place : la plus grande forme qui tient fait environ 33 tuiles au 10e centile.
5. Les rivières n'alimentent plus aussi souvent un lac en s42 (embouchure au bord).

## 7. Rivières : proposition, non faite

Les coudes à angle droit participent à l'aspect artificiel. Deux pistes :
- **(i) Dans le cœur** : un routage en 8-voisins, où une diagonale est autorisée si les deux tuiles orthogonales sont de la terre non réservée. Les coudes deviennent des pas diagonaux. Il faut adapter WAT-1 (voisinage, sens d'écoulement) et vérifier la règle « gué dans un couloir ».
- **(ii) Au rendu** (A3) : lisser la polyligne du tracé, sans toucher aux tuiles. Le chapitre 08 prévoit déjà une carte d'écoulement lissée 3×3.

Je recommande (ii) d'abord : aucun risque de navigation, et l'ordre du tracé est déjà exporté.

## 8. Rejouer

```sh
A="$TMPDIR/lacs/avant"; mkdir -p "$A"
git archive 68acf9f src package.json vite.config.ts tsconfig.json tools/kit/lib | tar -x -C "$A"
mkdir -p "$A/tools/probes" && cp tools/probes/a1-hydrologie.ts tools/probes/movement-freedom-measure.ts "$A/tools/probes/"
cp src/core/generator/lake-shape.ts "$A/src/core/generator/"; ln -s "$PWD/node_modules" "$A/node_modules"
(cd "$A" && npx vite-node tools/probes/a1-hydrologie.ts mesure "$TMPDIR/lacs/avant.json" --liberte 200)
npx vite-node tools/probes/a1-hydrologie.ts mesure "$TMPDIR/lacs/apres.json" --liberte 200
for r in 1 2 3 4; do
  (cd "$A" && npx vite-node tools/probes/a1-hydrologie.ts temps "$TMPDIR/lacs/t-avant-$r.json" --n 40)
  npx vite-node tools/probes/a1-hydrologie.ts temps "$TMPDIR/lacs/t-apres-$r.json" --n 40
done
npx vite-node tools/probes/a1-hydrologie.ts tableaux "$TMPDIR/lacs/avant.json" "$TMPDIR/lacs/apres.json" "$TMPDIR"/lacs/t-avant-*.json apres: "$TMPDIR"/lacs/t-apres-*.json --sortie mesures.md titre --dossier a1-lacs
(cd "$A" && npx vite-node tools/probes/a1-hydrologie.ts vues avant s0 s1 s3 s17 s42 s211 --dossier a1-lacs)
cp "$A"/tools/probes/reports/a1-lacs/vue-*-avant.png tools/probes/reports/a1-lacs/
npx vite-node tools/probes/a1-hydrologie.ts vues apres s0 s1 s3 s17 s42 s211 --dossier a1-lacs
npx vite-node tools/probes/a1-hydrologie.ts planches avant apres s0 s1 s3 s17 s42 s211 --dossier a1-lacs
```

## 9. Non vérifié

- **Aucun rendu 3D**, et rien vu en mode organique : les vues sont des schémas de dessus. Les berges en pente douce n'ont été vues sur aucune capture. Le rendu sera refait après la fusion avec la branche du relief.
- **Plateaux `carre` et `grandCarre`** : non mesurés.
- **Réglages `waterLevel` extrêmes** : seulement les témoins existants, verts.
- **Second échantillon** (s200…s399) : non mesuré pour cette reprise.
- **Variance du compte C5 du moteur** : estimée sur cinq variantes, sans étude formelle.
- **Lecture « naturelle » des lacs** : jugée sur six vues schématiques par l'agent seul. À confirmer par le propriétaire.
