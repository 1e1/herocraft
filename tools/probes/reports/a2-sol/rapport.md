# Jalon A2, étape 1 — sol net sans texture d'image, en relief continu : rapport

> Rédigé par IA (Claude Code), le 22/12/2026. Non relu par un humain. **Maquette, en attente de validation**
> (`[SPEC-TEX-002]` dans `SPECS.md`).

## Rejouer

```
npx vite-node tools/probes/a2-sol.ts maquette     # s1, s2 × vue de jeu, vue entière × (c), (d), (d') + gros plans
npx vite-node tools/probes/a2-sol.ts lis          # LIS-3 et COL-1 sur captures, 6 graines        → lis/
npx vite-node tools/probes/a2-sol.ts budget       # draw calls, textures, mémoire, bascule        → budget/
npx vite-node tools/probes/a1-shaders.ts eteint --bascule toon-sol --sortie ../a2-sol/eteint   → eteint/
npx vite-node tools/probes/a1-shaders-reference.ts compare                                     # REG-1
```

Dans le jeu : `?seed=s1&fige=1&toon=3` (sol net) ou `toon=4` (variante « biomes nets ») ; panneau « 6. Calques de
rendu » → « Éclairage du plateau ». Chromium sans tête, rendu logiciel SwiftShader, 1920×1080, temps figé.

## 1. Ce qui a été construit

| Fichier | Rôle |
|---|---|
| `src/renderer/board/ground-sol.ts` (nouveau) | réglages `SOL_LOOK`, palette par tuile `buildTilePalette`, miroir TypeScript des formules du shader (témoins) |
| `src/renderer/board/board-glsl.ts` | `hcGroundSol` (sous `HC_BOARD_GROUND`), uniformes `hcGroundP…T`, échantillonneur `hcTileSampler` ; `hcShade` l'appelle à la place du bloc réservé `hcGroundLayers` (dont la signature gelée ne reçoit pas le masque de chemin déjà lu) |
| `src/renderer/board/board-plugin.ts` | modes `toon-sol` et `toon-sol-biomes`, défine `HC_BOARD_GROUND` **sur la famille terrain seulement** |
| `src/renderer/board/board-shading.ts` | palette par tuile créée à la première demande, réécrite à taille égale |
| `src/renderer/terrain-mesh.ts` | `dioramaGroundColor(…, corridorTint = true)` : paramètre ajouté, défaut inchangé |
| `src/renderer/diorama-scene.ts`, `src/main.ts` | `?toon=3|4`, entrées du panneau ; sondes `groundKinds`, `tileBiomes`, `pickTile`, `closeUp`, `groundOnly` (sans effet sur le jeu) |
| `tools/probes/a2-sol.ts` (nouveau), `tools/probes/a1-shaders.ts` (`eteint --bascule --sortie`) | captures et mesures |
| `src/renderer/__tests__/ground-sol.test.ts` (nouveau, 12 tests), `board-shading.test.ts` (+4) | témoins |

**Principe.** Les couleurs du jeu sont des couleurs de sommet, un sommet par tuile : le rasteriseur les interpole le
long de la triangulation (dégradés flous, dents de scie). Le sol net range **ces mêmes couleurs** (`dioramaGroundColor`)
dans une petite texture de données de 72×40 (un texel par tuile, alpha = nature du sol : praticable, falaise, fluide)
et les reconstruit au pixel : 4 lectures `texelFetch`, poids bilinéaires multipliés par le poids cumulé de la
« classe » de chaque tuile (même nature, couleur voisine) à la puissance 12. Dans une classe : dégradé bilinéaire
(altitude conservée). Entre classes : limite nette, fondu de moins de 0,2 tuile, sur la ligne de niveau 1/2 du champ
bilinéaire, donc des diagonales lisses et des coins arrondis, pas d'escalier ; le point est d'abord décalé par un bruit
lisse et stable (±0,22 tuile, réseau tourné de 37°).

Par-dessus : chemin peint sur le squelette (`overlay.B`, rampe 0…170, coupée net après bruit), `PATH_WAY` mêlé à 55 %
au sol local avec un liseré de 8 % ; points clés (spawn, objectif, ancres de sortie, octet 255) en `PATH_WAY` éclairci et
cernés ; variation de luminance de ±5 % (deux octaves, réseaux tournés) ; falaises : couleur × 0,5, strates
horizontales selon la pente réelle, trait sombre à la limite. Eau et lave : couleur de sommet gardée, fondue sur la
part bilinéaire de fluide.

## 2. Transposé du plan écrit pour les terrasses, laissé tomber, écarts

- **Transposé** : « bords de dalles biseautés » → limites nettes et perturbées entre classes de sol (c'est ce qui donne
  la lecture « plateau ») ; « faces de palier » → falaises du relief continu repérées par la praticabilité (`isCliff`) et
  la pente réelle (normale), assombries, striées, cernées ; « chemins peints sur le squelette » et « bruit » : faits.
- **Laissé tomber** : biseau géométrique et faces verticales (il n'y en a plus) ; occlusion cuite : déjà faite en A1
  (`toon-cartes`), inchangée.
- **Écart 1 — la carte `surface` n'est pas lue.** La consigne demandait la couleur « lue dans la carte surface » avec la
  palette du jeu inchangée : les deux sont incompatibles. Les 8 couches de `surface` (herbe, roche, terre, sable,
  basalte, humus, vase, dallage) ne portent ni le dégradé d'altitude `groundLow → groundHigh`, ni le sol météoritique
  ni le sol volcanique haut (brun-rouge du cratère de s1 et s2), et un haut plateau y est « 50 % herbe, 50 % roche »
  au lieu de la couleur de plateau de la palette. Les mapper sur des couleurs aurait changé les couleurs. J'ai donc
  ajouté la palette par tuile (texture de **données**, 11,5 Kio, construite par le rendu comme les couleurs de sommet
  qu'elle remplace) ; c'est une 3e texture sur le matériau du terrain. Le canal de variation de `surface` n'est pas
  utilisé non plus : il est au pas de la tuile (grille visible, rapport a1-plateau) et `surface` est échantillonnée au
  plus proche ; un bruit procédural sans lecture coûte moins. **Donnée manquante, proposition (non faite)** : si l'étape
  2 doit lire `surface`, il lui faudra une couche « verre d'impact » et une couche « scories », et un poids d'altitude ;
  rien à changer à la génération.
- **Écart 2 — teinte de couloir retirée.** Les couleurs de sommet mêlent 30 % de `PATH_WAY` à **toute** tuile
  praticable hors salle (d'où le kaki presque uniforme de l'état actuel). Le sol net la retire de sa palette et peint le
  chemin sur le squelette (chapitre 07, e). Conséquence visible : les prairies passent du kaki au vert olive.
- **Écart 3 — les limites de biomes restent des dégradés en (d).** Les tuiles du jeu sont des mélanges de biomes
  (`biomeWeights`) qui varient doucement d'une tuile à l'autre : toutes voisines, donc de la même classe, donc pas de
  limite nette. Variante **(d')** `toon-sol-biomes` : couleur prise sur le biome dominant ; limites nettes, mais les
  couleurs des biomes **purs** apparaissent (vert vif des plaines, rouille des forêts, gris clair des hauts plateaux),
  que le jeu ne montre presque jamais : la carte change d'allure. Décision au propriétaire.
- **Écart 4 — falaise plus sombre que la palette.** `ORGANIC_CLIFF_TINT` (0,9) donnait des falaises invisibles ; j'ai
  essayé la teinte des terrasses (`CLIFF_TOP_TINT`, rapport 0,61) puis retenu 0,5 (0,45 × la roche) pour LIS-3 (§ 4).

## 3. Ce que montrent les captures (regardées une à une)

Fichiers : `<graine>-<vue>-{c-toon-cartes,d-sol-net,e-sol-net-biomes}.jpg` (cadrage identique, temps figé),
`<graine>-<vue>-cote-a-cote.jpg`, `gros-plans/<graine>-{biome,chemin,falaise}.jpg` (les trois états côte à côte ; tuiles
choisies par la sonde, `maquette.json`).

**(c) toon + cartes (actuel)** : sol kaki presque uniforme ; cratère brun aux bords en dents de scie alignées sur la
triangulation ; rien ne dessine les chemins ; falaises du cratère invisibles (même couleur volcanique que le sol voisin).

**(d) sol net** :
- **Cratère** (s1, s2) : bord net, ondulé, sans dents de scie ni grille visible. Les couloirs du squelette qui le
  traversent se lisent comme de larges bandes de terre battue plus claire.
- **Chemins** : lisibles partout, de la spawn aux sorties ; sur l'herbe, bande beige à bord légèrement découpé ; dans
  le cratère, brun clair. **Défaut** : le squelette fait 3 tuiles de large ; dans le cratère de s1, trois couloirs
  parallèles strient la cuvette (« labouré ») et dominent l'image.
- **Points clés** : spawn sous le héros et objectif (sous la balise rouge) en dalles claires cernées, coins vifs (forme
  carrée de l'octet 255) ; ancres de sortie en petits carrés clairs aux bords est et ouest, visibles en vue entière.
- **Falaises** : taches sombres nettes cernées d'un trait, en « tranchées » dans le cratère ; lisibles comme
  infranchissables. Les strates ne se voient presque pas (pentes du relief continu peu raides à cette échelle). Une
  chaîne de falaises en diagonale donne une bande fine qui se pince entre deux tuiles.
- **Prairies et plateaux** : vert olive au lieu de kaki, nuances douces ; limites entre plaine et haut plateau encore en
  dégradé (écart 3) ; la variation casse l'aplat sans motif de grille visible.
- **Eau** : inchangée (dégradé cyan flou, bords en escalier : jalon A3). **À la lisière** : le côté sec garde sa couleur
  nette jusqu'à environ une tuile de l'eau puis se fond dans la couleur de sommet ; plus de bande de « couloir » beige
  autour des lacs, et le chemin peint s'arrête net au bord de l'eau.
- En vue entière (20 px par tuile) : la carte se lit comme un plateau de jeu (cratère, couloirs, sorties).

**(d') biomes nets** : même chose, plus des aplats de biome à bords nets et ondulés : vert vif, rouille, gris clair,
brun du cratère. Très lisible, nettement plus coloré et plus « carte politique » ; en s2 (gros plan biome), une
plaine verte, une forêt rouille et un plateau gris se touchent avec des contours de flaque.

## 4. Lisibilité

**COL-1** : vert en test pur (`ground-sol.test.ts`) : teintes extrêmes du sol net sur toute la palette (variation,
falaise, chemin, points clés), et 8 vraies cartes × 2 palettes, tuiles sèches et mélanges de voisines, éclairées par
les trois bandes du toon et la lueur de lave à 0 / 30 / 60 / 100 % : plus d'un million de couleurs, aucune dans
160°–260°. Sur captures (6 graines, sol seul, 5×5 px au centre des tuiles sèches visibles, hors lisière de l'eau) :
(c) et (d) 11 et 6 pixels sur 210 000 / 350 000, **identiques entre (c) et (d)** : liseré du fond de scène au bord du
plateau et un pixel turquoise (101, 179, 155) sur s21, tuile (31, 23), non expliqué ; (d') 14 et 10 au passage
final, non détaillés. Au passage précédent (falaise à 0,61), (d') en comptait 160 et 173 : des gris presque neutres
(47, 45, 52) dont la teinte, calculée sur 8 bits à faible luminance, tombe à 257° (roche des hauts plateaux, teinte
265°, à 5° de la gamme), saturation ≤ 3 % : sans risque de confusion visuelle, mais à surveiller.

**LIS-3** (contraste WCAG entre une tuile praticable libre et une falaise voisine, moyennes 5×5 px aux centres, 6
graines s1, s3, s7, s10, s21, s42 ; un centre n'est gardé que si le rayon lancé par ce pixel retombe sur sa tuile —
en vue rasante, une pente au premier plan en masquait 15 à 20 %) — **seuil 1,5 NON tenu** :

| état | pièces | vue | paires | médiane | 10ᵉ centile | ≥ 1,5 |
|---|---|---|---:|---:|---:|---:|
| (c) toon + cartes | sol seul | jeu / entière | 222 / 356 | 2,12 / 1,89 | 1,01 / 1,02 | 66,2 / 66,6 % |
| (c) | scène complète | jeu / entière | 222 / 356 | 2,00 / 1,83 | 1,02 / 1,02 | 65,3 / 62,6 % |
| (d) falaise à 0,61 (teinte des terrasses) | sol seul | jeu / entière | 222 / 356 | 3,38 / 3,26 | 1,36 / 1,34 | 77,9 / 78,7 % |
| **(d) retenu, falaise à 0,5** | sol seul | jeu / entière | 222 / 356 | 3,81 / 3,68 | 1,46 / 1,43 | **88,3 / 86,0 %** |
| (d) falaise à 0,5 | scène complète | jeu / entière | 222 / 356 | 3,51 / 3,30 | 1,46 / 1,40 | 87,8 / 84,6 % |
| (d') falaise à 0,5 | sol seul | jeu / entière | 222 / 356 | 4,74 / 3,90 | 1,48 / 1,43 | 88,7 / 86,0 % |

Minimum : 1,0 dans tous les états. Les paires en échec (diagnostic sur s1 et s42) sont surtout dans le **cratère
volcanique** : sol (91, 58, 53), falaise (46–55, 30–35, 28–32) : 1,47 à 1,49 ; la formule WCAG écrase les sols
sombres (une falaise trois fois plus sombre en valeur ne gagne que ×1,5). Les autres : falaises vues de biais dont la
tache ne remplit pas la fenêtre de 5×5 px (pentes tournées vers le nord, raccourcies par la caméra), et chaînes
diagonales minces. Pistes non faites : falaise plus claire que le sol sombre (inversion de polarité sur les sols de
luminance < 0,06), trait de limite plus épais, ou mesure à la tuile entière plutôt qu'au centre. Seulement « midi » :
pluie, brume, nuit (A4) et LIS-4 (daltonismes) non mesurés.

## 5. Option éteinte, REG-1

- `eteint/eteint.md` : dépôt à HEAD (`5be78c0`, extrait par `git archive`) contre l'arbre de travail, sans paramètre,
  horloge virtuelle : **0 pixel différent** sur 3 graines × 2 vues ; sol net allumé puis éteint contre jamais allumé
  (temps figé) : **0 pixel différent** sur 2 graines × 2 vues. Code 0.
- `a1-shaders-reference.ts compare` (références REG-1 inchangées, état actuel) : **12 images conformes, 0 pixel
  différent, code 0**.
- Vérification en plus : l'état (c) toon + cartes lui-même est inchangé (références capturées dans une copie de HEAD,
  comparées à l'arbre de travail, puis effacées) : 12 images, 0 pixel différent, code 0.

## 6. Budgets (`budget/`, 6 graines)

| | (c) | (d) / (d') |
|---|---|---|
| Draw calls, vue de jeu ; vue entière | 22–32 ; 27–33 | **identiques graine par graine** (BUD-1 : 0 ajouté) |
| Textures, matériau du terrain | 2 (overlay, boardLight) | 3 (+ `board_tiles`) |
| Textures, kit | 3 | 3 (le sol net ne touche pas le kit) |
| Mémoire des cartes | 585,0 Kio | 596,3 Kio (+11 520 o) |
| **Lectures de texture par pixel du terrain** | 7 (overlay 1 + ombre adoucie 5, boardLight 1) | **11** (+4 `texelFetch` de la palette) ; plus ≈ 4 bruits de valeur (16 hachages) et une double boucle 4×4 |
| Programmes compilés (compteur de Babylon) | 18 | 20 |
| Palette par tuile (calcul JS) | – | 3,8 à 4,2 ms |

- **Compilation** : le compteur de Babylon donne 1,7 à 2,8 ms dans tous les états : il ne mesure que la partie
  synchrone, **chiffre sans valeur**. Bascule de (c) à (d) jusqu'à la scène prête : 208–211 ms observés, mais la sonde
  interroge toutes les 200 ms : la vraie durée est **entre 0 et 200 ms** de plus que l'attente, non résolue.
- **Images par seconde** : non mesurées ; le rendu logiciel de Chromium sans tête ne dit rien du GPU d'un téléviseur.
  Ce qui comptera sur téléviseur : 11 lectures par pixel sur ~1,5 Mpx de terrain ; l'ombre adoucie d'A1 en coûte 5 à
  elle seule (relit le centre deux fois), c'est le premier poste à alléger si la mire A0 le demande.

## 7. Limites

- Squelette de 3 tuiles de large : chemins très larges, stries dans le cratère de s1 (à affiner côté cœur ou par un
  tracé central, non fait).
- Points clés carrés à coins vifs ; falaises en chaîne diagonale minces et pincées ; strates peu visibles.
- LIS-3 non tenu (§ 4) ; COL-1 limite pour la roche des hauts plateaux à faible luminance en (d').
- Terrasses : chemin de code prévu (couleur de sommet gardée, nature de la tuile la plus proche), **non capturé**.
- Le miroir TypeScript des formules est écrit à la main : il peut dériver du GLSL (seuils de pente vérifiés par test,
  le reste non).
- Les mesures de LIS-3 masquent les pièces (`groundOnly`) ou non ; elles ne voient pas sous un arbre.

## 8. Codes de sortie (dernier passage)

| commande | code |
|---|---:|
| `npx tsc --noEmit` | 0 |
| `npx vitest run` | 0 — 26 fichiers, **371 tests** (355 + 16) |
| `npm run build` | 0 (avertissement habituel de taille de morceau) |
| `a2-sol.ts maquette`, `lis`, `budget` | 0, 0, 0 |
| `a1-shaders.ts eteint --bascule toon-sol --sortie ../a2-sol/eteint` | 0 |
| `a1-shaders-reference.ts compare` (REG-1) | 0 |
| idem `--etat toon-cartes` contre références de HEAD (temporaires) | 0 |

Mutations manuelles (rétablies) : puissance de classe à 1 → le témoin de largeur de fondu échoue ; poids par tuile
sans regroupement en classes (Voronoï, escalier) → 4 témoins échouent dont celui de l'escalier ; couleur du chemin
turquoise → les deux témoins COL-1 échouent.

## 9. Non vérifié

- Rien sur téléviseur : coût réel des 11 lectures et des bruits, compilation, crénelage des limites après le scaler.
- Mouvement : images fixes seulement (le bruit est sans temps, donc stable, mais le scintillement des limites fines
  en déplacement de caméra n'a pas été vu).
- Terrasses, graines autres que s1, s2 (maquette) et les 6 de mesure.
- LIS-3 aux états pluie, brume, nuit ; LIS-4.
- Le recalcul de la palette après une construction : inutile aujourd'hui (elle ne dépend que des tuiles, pas des
  poses ni de `walkable`), non testé en jeu.

## État du dépôt

```
 M SPECS.md
 M src/main.ts
 M src/renderer/__tests__/board-shading.test.ts
 M src/renderer/board/board-glsl.ts
 M src/renderer/board/board-plugin.ts
 M src/renderer/board/board-shading.ts
 M src/renderer/diorama-scene.ts
 M src/renderer/terrain-mesh.ts
 M tools/probes/a1-shaders.ts
?? src/renderer/__tests__/ground-sol.test.ts
?? src/renderer/board/ground-sol.ts
?? tools/probes/a2-sol.ts
?? tools/probes/reports/a2-sol/
```

Aucun fichier modifié ou ajouté ne contient le préfixe des répertoires personnels de la machine (recherche vide). Dossier de rapport : 3,6 Mo de JPEG et de JSON, sans PNG.
