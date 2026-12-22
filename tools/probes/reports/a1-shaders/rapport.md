# Jalon A1 — voie de shader, toon à 3 bandes, temps figé : rapport

Spécifications : `[SPEC-RND-003]` (mis à jour), `[SPEC-RND-005]` (voie de shader), `[SPEC-RND-006]` (temps figé), dans `SPECS.md`.
Tout le nouveau rendu est derrière une option ; **le rendu par défaut du jeu ne change pas** (prouvé au pixel près, § 4).

## Rejouer

```
npx vite-node tools/probes/a1-shaders.ts derisque     # essai de dérisquage            → derisque/
npx vite-node tools/probes/a1-shaders.ts controle     # orientation des cartes         → controle/
npx vite-node tools/probes/a1-shaders.ts maquette     # 2 graines × 2 vues × 3 états   → maquette/
npx vite-node tools/probes/a1-shaders.ts budget       # 6 graines × 3 états            → budget/
npx vite-node tools/probes/a1-shaders.ts eteint       # option éteinte = rendu d'avant → eteint/
npx vite-node tools/probes/a1-shaders-reference.ts capture | compare   # REG-1         → reference/actuel/
```

Chromium sans tête (`--chrome <chemin>`, défaut `/Applications/Chromium.app`), rendu logiciel SwiftShader, WebGL 2,
fenêtre 1920×1080. Dans le jeu : `?seed=s1&toon=1|2|controle&fige=1` ; panneau « 6. Calques de rendu » →
« Éclairage du plateau ».

## 1. Verdict de l'essai de dérisquage : **greffon** (pas de shader écrit à la main)

Question : un greffon posé sur les `StandardMaterial` existants du terrain (couleurs de sommet) et du kit (atlas,
thin instances) donne-t-il un toon à 3 bandes correct, sans double éclairage ni draw call de plus ?

Deux voies de greffon mesurées sur la vraie scène (carte s1, terrain, kit chargé, vue canonique), plus une sphère
blanche lisse et 4 boîtes en thin instances tournées, faces colorées par sommet (héros et gabarits procéduraux masqués :
ils ne portent pas de greffon) :

- **P1**, crochet `CUSTOMUSERLIGHTING` du `lightFragment` (proposé par le chapitre 08) ;
- **P2**, `BoardShadingPlugin` : couleur recalculée au point `CUSTOM_FRAGMENT_BEFORE_FOG` depuis l'albédo
  (`baseColor.rgb * diffuseColor`, donc couleurs de sommet et atlas compris), la normale monde et le soleil ;
  éclairage de Babylon coupé sur le matériau (`disableLighting`), normales forcées.

| variante | draw calls | niveaux sur la sphère blanche (≥ 0,5 % de ses pixels) | faces des thin instances = albédo × bande attendue (±2) | pixels au rapport 1 / 0,72 / 0,45 de l'albédo |
|---|---:|---:|---:|---:|
| actuel (Babylon) | 28 | 3, couvrant 30 % (dégradé) | 5 / 12 | 78 % |
| P1 `CUSTOMUSERLIGHTING` | 28 | 6, couvrant 65 % (le reste en dégradé) | 4 / 12 (écart max 69) | 93 % |
| **P2 `BEFORE_FOG`** | **28** | **3 : (255) 21 %, (184) 23 %, (115) 51 % = 1,00 / 0,72 / 0,45** | **12 / 12 (écart 0)** | **97,8 %** |

- **Bandes nettes** : P2 donne exactement les trois niveaux de `[SPEC-RND-003]` sur la sphère (95,5 % de ses pixels ;
  le reste est l'anticrénelage des bords de bande et du contour).
- **Pas de double éclairage** : lumières de Babylon modifiées (hémisphérique ×2,35, soleil ×0,21) → P2 : **0 pixel
  différent** ; P1 : 654 006 pixels différents. P1 dépend des lumières parce que le crochet est appelé pour chaque lumière
  sans savoir laquelle : il quantifie aussi l'hémisphérique (dont le `ndl` est remappé sur [0, 1]), et la somme donne
  plus de trois niveaux.
- **Couleurs de sommet et atlas** : sur les dessus de tuiles dégagés, P2 = couleur de sommet × 1,00 à ±3 près pour
  179 tuiles sur 222 (les 43 autres sont masquées par des pièces : même compte dans la capture « albédo seul ») ;
  97,8 % des pixels de l'image sont exactement à un des trois rapports de l'albédo (atlas compris).
- **Thin instances** : les faces des 4 boîtes tournées prennent la bande de leur normale tournée, écart 0.
- **Draw calls** : 28 dans toutes les variantes. Compilation sans erreur ni avertissement (WebGL 2).

Conséquence : les trois familles restent sur le greffon. **Pour l'eau (A3)** : rien ne change ; son matériau
recevra le même greffon et la même bibliothèque (troisième famille), la décision D3 (maillage opaque) étant compatible.
Limite connue de la voie : le point `CUSTOM_FRAGMENT_BEFORE_FOG` et les noms `baseColor`, `diffuseColor`, `normalW`,
`vPositionW`, `emissiveColor` sont ceux de Babylon 7.54.3 : une montée de version peut les changer (les témoins
NullEngine vérifient leur présence dans le shader produit).

Captures : `derisque/{actuel,p1,p1-lumieres,p2,p2-lumieres,p2-albedo,p2-cartes}.png`, chiffres complets dans
`derisque/derisque.json`.

## 2. Ce qui a été construit

| Fichier | Rôle |
|---|---|
| `src/renderer/board/board-glsl.ts` | bibliothèque GLSL commune, un seul source (include `hcBoardLib`) : toon 3 bandes, lecture d'`overlay` et de `boardLight`, composition `hcShade` ; blocs réservés A2 / A4 (corps neutres, signatures gelées) |
| `src/renderer/board/board-plugin.ts` | `BoardShadingPlugin` (un par matériau), modes `actuel`, `toon`, `toon-cartes`, `controle` |
| `src/renderer/board/board-shading.ts` | paramètres partagés, pose paresseuse des greffons, calcul des cartes à la demande, mise à jour par rectangle |
| `src/renderer/board/board-textures.ts` | les quatre cartes en `RawTexture`, réutilisées à taille égale, `applyDirty` par `texSubImage2D` |
| `src/renderer/board/board-uv.ts` | monde → uv des cartes (pur) |
| `src/renderer/render-clock.ts` | horloge de rendu, temps figé |
| `src/renderer/diorama-scene.ts` | branchement : `configure`, `setShadingMode`, `placementsChanged`, `frameDt`, `animationDt`, `probeShading` |
| `src/renderer/kit/kit-renderer.ts` | rappel de création de matériau (`setMaterialHook`) |
| `src/main.ts` | paramètres d'URL `seed`, `toon`, `fige`, `mesure` ; choix du panneau ; pas d'image et d'animation pris à l'horloge ; recalcul des cartes après la pose d'un bâtiment ; sondes `__herocraft.shading`, `setShading`, `boardPath` |
| `src/renderer/__tests__/board-shading.test.ts` | 11 témoins sans GPU |
| `tools/probes/a1-shaders.ts`, `-cdp.ts`, `-derisk-page.ts`, `-reference.ts`, `png.ts` | sondes (Vite en ligne, Chromium par son protocole, PNG sans dépendance) |

## 3. Ce que montrent les captures (regardées une à une)

Maquette : `maquette/<graine>-<vue>-<état>.jpg` (1920×1080), `maquette/<graine>-<vue>-cote-a-cote.jpg` (les trois
états côte à côte, cadrage identique, temps figé), `maquette/zoom/` (centre de l'écran ×2). Graines s1 (cratère
avec lave, lacs) et s7 (rift de lave, rivière, obélisques).

**(a) rendu actuel** — identique au jeu d'avant (§ 4). Dessus des tuiles saturés à leur couleur de sommet, faces de
palier gris lavande assez claires, kit éclairé en dégradé doux.

**(b) toon à 3 bandes seul** — très proche de (a) en vue de jeu comme en vue entière : les dessus restent à 1,00
(N·L = 0,82), si bien que le sol ne change pas. Ce qui change : les faces de palier tournées vers la caméra (sud)
passent à 0,45 et sont un peu plus sombres qu'en (a) (≈ 0,5) ; les faces est et nord à 0,72 ; les arbres et rochers
prennent des facettes franches (feuillage en deux tons, rochers en trois). Pas de bande qui tremble (images
identiques d'une capture à l'autre ; en mouvement, non vu). Les obélisques et pièces sombres du kit deviennent plus
sombres (leurs faces sud à 0,45 d'un albédo déjà sombre) : **pièces du kit un peu trop sombres** côté caméra.

**(c) toon + occlusion, ombres et lumière** — le changement est net :
- ombres portées au **sud-ouest** de chaque arbre, obélisque, tour et bâtiment, posées au pied des pièces (bonne
  orientation, pas de décalage d'une tuile) ; elles tombent aussi sur l'eau et sur les dalles voisines ;
- **défauts vus** : les ombres d'arbres sont des blocs anguleux de la taille d'une tuile (le cœur approxime le feuillage
  par la tuile entière), qui ne ressemblent pas à la silhouette ronde ; elles paraissent parfois détachées du tronc
  (s7, vue de jeu, arbres au nord du lac) ; les petites pièces basses (coffres, caisses, rochers) laissent un **liseré
  sombre d'un quart de tuile** autour de leur empreinte, qui se lit comme un contour dessiné plutôt qu'une ombre
  (s1 entière, caisses près de l'objectif ; s7 entière, rocher près de la lave) ; les ombres sont de teinte uniforme
  et très sombres sur le sol brun du cratère ;
- **lueur de lave** orangée autour des coulées et sur les pièces voisines (rocher teinté) ; elle **déborde sur les faces
  de palier** à une autre cote (s7 entière : traînée claire horizontale sur une marche qui croise la coulée), car la
  lumière ne tient pas compte de la hauteur (`boardLight.A`, prévu pour l'altitude, est à 0) ;
- occlusion discrète au pied des marches et des pièces, à peine visible à 46 px par tuile, invisible en vue entière ;
- **coutures aux paliers** : aucune vue ; les bords de marche restent francs ;
- **le héros jure** légèrement : il garde l'éclairage de Babylon (matériau PBR non modifié, l'essai ne le demandait
  pas), n'a pas d'ombre (absent des cartes cuites) et paraît plus clair que le kit voisin.

En vue entière (20 px par tuile), (b) et (a) sont presque indiscernables ; (c) se distingue par les ombres et la lave.

**Contrôle d'orientation** (`controle/`, mode `controle` : chemin en magenta, points clés en cyan). Le cyan tombe
exactement sous le héros (spawn), sous la balise rouge de l'objectif et sur les ancres de sortie des bords ouest et
est ; le magenta suit les couloirs. Mesure : centre de chaque tuile visible projeté à l'écran et comparé au masque
(`overlay.B`) de la même tuile.

| graine | vue | tuiles | accord | tuiles de chemin ou clés retrouvées : identité ; miroir est-ouest ; nord-sud ; les deux |
|---|---|---:|---:|---|
| s1 | jeu | 1 561 | 98,5 % | 91,9 % ; 49,3 % ; 25,3 % ; 20,3 % |
| s1 | entière | 2 714 | 99,1 % | 94,0 % ; 38,3 % ; 31,0 % ; 22,4 % |
| s7 | jeu | 1 035 | 99,0 % | 93,6 % ; 14,4 % ; 47,1 % ; 7,4 % |
| s7 | entière | 2 748 | 99,3 % | 94,3 % ; 17,9 % ; 22,4 % ; 6,1 % |

Nord en haut, sans miroir. Les 6 à 8 % de tuiles de chemin non retrouvées sont cachées par le héros ou des pièces
(le kit est lui aussi teinté en magenta, il lit la même carte).

## 4. Option éteinte = rendu d'avant ; temps figé (REG-1)

`eteint/eteint.md` : le dépôt à HEAD (`753fc02`, extrait par `git archive` dans `$TMPDIR`) et l'arbre de travail, ouverts
**sans aucun paramètre d'URL**, graine saisie dans le panneau, sous une horloge virtuelle injectée (300 images au pas
de 1/60 s, puis touche V et 240 images) : **0 pixel différent** sur 3 graines × 2 vues. Option allumée (toon + cartes)
puis éteinte, contre jamais allumée (temps figé) : **0 pixel différent** sur 2 graines × 2 vues. La comparaison mord :
« actuel » contre P2 dans l'essai donne 752 513 pixels différents.

Références REG-1 : `reference/actuel/<graine>-{jeu,entiere}.png`, 6 graines × 2 vues (4,5 Mo). `compare` lancé deux
fois, chacun dans un navigateur neuf : **12 images conformes, 0 pixel différent**, code 0 les deux fois. Mutation
(`--sans-fige`) : 10 images sur 12 en échec (vue entière encore en glissement, héros à une autre phase du repos), code 1.
Deux vues de jeu passent quand même sous le seuil (0,0014 et 0,0029 % de pixels) : le seuil par défaut (0,01 %)
tolère une petite différence de pose du héros.

## 5. Budgets mesurés (6 graines s1, s3, s7, s10, s21, s42 ; `budget/`)

| état | draw calls, vue de jeu | draw calls, vue entière | textures par matériau (terrain ; kit) | mémoire de textures ajoutée | programmes compilés | cartes calculées au chargement |
|---|---:|---:|---|---:|---:|---:|
| (a) actuel | 22–33 | 29–35 | 0 ; 1 | 0 | 14 | – |
| (b) toon | 22–33 | 29–35 | 0 ; 1 | 0 | 14 | – |
| (c) toon + cartes | 22–33 | 29–35 | 2 ; 3 | 585 Kio (599 040 o) | 14 | 105 à 172 ms, 130 en moyenne |

- **BUD-1** : 35 au plus ≤ 60 ; l'ambiance n'ajoute **aucun** draw call (mêmes nombres, graine par graine, dans les trois états).
- **Mémoire** : les quatre cartes, RGBA8 sans mipmaps ; le plan (§ 5.2) réserve 0,4 Mio : **dépassé de 43 %** (écart déjà
  signalé par le rapport a1-plateau). `groundState` et `surface` sont montées mais pas encore lues (A2, A5) : les
  différer économiserait 360 Kio.
- **Compilation** : le compteur de Babylon (`shaderCompilationTimeCounter`) donne 1 à 2 ms dans les trois états : il ne
  mesure que la partie synchrone de la création des programmes, la compilation réelle étant asynchrone ; **chiffre sans
  valeur**. Temps observé de bascule jusqu'à la scène prête (essai) : 51 ms vers le toon, 167 ms vers le toon + cartes
  (calcul des cartes compris). Le nombre de programmes ne change pas (les variantes remplacent, n'ajoutent pas).
- **Calcul des cartes dans le navigateur** : 130 ms en moyenne (25 ms sous Node dans le rapport a1-plateau), sur le fil
  principal, au chargement d'une carte en mode (c) : **à-coup visible**. À déplacer dans un worker ou à étaler.
- **Images par seconde** : non mesurées. Le rendu logiciel de Chromium sans tête ne dit rien du GPU d'un téléviseur.

## 6. Limites de la maquette

- Niveaux en gris neutre, sans teinte chaude ou froide ; part d'occlusion (60 / 30 %), gain de lumière (1,0), bord
  d'ombre (±0,05) choisis sans réglage artistique.
- Ombres d'arbres en blocs de tuile, liseré d'un quart de tuile autour des petites pièces, ombre très sombre ;
  hauteur d'ombre filtrée en bilinéaire contre un 0 « sans ombre » : le bord recule d'au plus ¾ de texel.
- Lueur de lave sans atténuation en hauteur (déborde sur les faces de palier) ; pièces lumineuses du kit absentes.
- Héros hors toon et sans ombre ; gabarits procéduraux, bâtiments posés et ruban de chemin hors toon.
- Liseré doré (`[SPEC-RND-003]`, Fresnel) non fait. `fwidth` exige WebGL 2 (cible de `[SPEC-SYS-002]`) : pas de repli WebGL 1.
- Mode organique : non capturé.
- Le choix du panneau ne se relit pas dans l'URL ; il ne survit pas à un rechargement.

## 7. Codes de sortie (dernier passage)

| commande | code |
|---|---:|
| `npx tsc --noEmit` | 0 |
| `npx vitest run` | 0 — 25 fichiers, **346 tests** (335 + 11), aucun échec ni dépassement de délai |
| `npm run build` | 0 (avertissement habituel de taille de morceau) |
| `a1-shaders.ts derisque`, `controle`, `maquette`, `budget`, `eteint` | 0, 0, 0, 0, 0 |
| `a1-shaders-reference.ts compare` (deux fois) | 0, 0 |
| `a1-shaders-reference.ts compare --sans-fige` (mutation) | 1, attendu |

Un témoin existant (`settings.test.ts`, motif `new DioramaScene(canvas, { followCamera: true })` dans `main.ts`) a
d'abord échoué : les options de l'URL passent donc par `DioramaScene.configure(...)` après la construction, et le
témoin est inchangé. Mutations manuelles des nouveaux témoins : `v` sans changement de signe → 2 échecs ; normales non
forcées → 1 échec.

## 8. Non vérifié

- Rien sur téléviseur : images par seconde, coût du fragment (le toon coûte moins que deux lumières de Babylon, non
  mesuré), crénelage des bandes après le scaler.
- Bandes en mouvement (caméra qui glisse, héros qui marche) : seules des images fixes ont été vues.
- Le recalcul par rectangle après la pose d'un bâtiment dans le jeu (`placementsChanged`) : testé sous NullEngine
  (retrait d'une pose : seul le rectangle téléversé, octets du calcul complet), pas en capture ; les bâtiments du joueur
  (`BuildingSystem`) ne sont pas des poses : seule la palissade, qui écrit un `tile.prop`, change les cartes.
- Le compteur de compilation des shaders (voir § 5) ; le temps réel de compilation sur appareil.
- Le mode organique, les graines autres que les 6 de référence pour la maquette.
- Stabilité REG-1 sur une autre machine ou un autre Chromium (les références sont celles de ce rendu logiciel).

## État du dépôt

```
 M SPECS.md
 M src/main.ts
 M src/renderer/diorama-scene.ts
 M src/renderer/kit/kit-renderer.ts
?? src/renderer/__tests__/board-shading.test.ts
?? src/renderer/board/
?? src/renderer/render-clock.ts
?? tools/probes/a1-shaders-cdp.ts
?? tools/probes/a1-shaders-derisk-page.ts
?? tools/probes/a1-shaders-reference.ts
?? tools/probes/a1-shaders.ts
?? tools/probes/png.ts
?? tools/probes/reports/a1-shaders/
```

Aucun fichier ne contient de chemin absolu de la machine (recherche du préfixe des répertoires personnels : vide).
Poids du dossier de rapport : 13 Mo (références 4,5 Mo, captures de l'essai 3 Mo en PNG, maquette et zooms ≈ 5 Mo).
