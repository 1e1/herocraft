# Finitions du rendu et bascule vers le rendu par défaut : rapport

> Rédigé par IA (Claude Code), le 22-23/12/2026. Non relu par un humain. Les maquettes A1 à A3 ont été validées par le
> propriétaire le 22/12/2026 ; ce rapport décrit les finitions demandées et la bascule.

## Rejouer

```
npx vite-node tools/probes/rendu-finitions.ts ecart      # sans navigateur, s0…s29 : écart dessin / tuiles réelles → ecart/
npx vite-node tools/probes/rendu-finitions.ts limites    # planche des motifs de limite, s24 et s1, 46 et 20 px par tuile → limites/
npx vite-node tools/probes/rendu-finitions.ts heros      # planche des trois tailles du héros → heros/
npx vite-node tools/probes/rendu-finitions.ts maquette   # avant (HEAD, toon=toon-eau) / après (sans paramètre), s24 s19 s1 → *.jpg, gros-plans/
npx vite-node tools/probes/rendu-finitions.ts budget     # ancien rendu contre défaut, 6 graines → budget/
npx vite-node tools/probes/a1-shaders-reference.ts compare   # REG-1, références du nouveau défaut (reference/toon-eau/)
```

Chromium sans tête, rendu logiciel SwiftShader, 1920×1080, temps figé. Port de Vite de la sonde : `RF_PORT` (5262).
JPEG recompressés en qualité basse (`sips`) pour alléger le dossier (5,7 Mo).

## 1. Bascule : le nouveau rendu est le défaut

- `DEFAULT_BOARD_SHADING = 'toon-eau'` (`board-plugin.ts`) : toon 3 bandes + ombres et lumière de carte + sol net +
  surface de l'eau et de la lave. `DioramaScene` se construit dans ce mode si on ne lui en donne pas d'autre ; le jeu
  (`main.ts`) aussi quand `toon` est absent de l'URL. Les outils qui construisent une scène (`tv-bench`, `h5-demo`,
  `kit/demo`, `ambiance-scene-page`, `integration-large-measure`…) suivent donc le défaut sans modification.
- Ancien rendu : `?toon=actuel` ou `?toon=0`, et « Ancien rendu (couleurs de sommet) » dans « Éclairage du plateau ».
  Panneau renommé (plus de « maquette »), la variante biomes tranchés est marquée « écartée ».
- `BoardShading` garde `actuel` comme état interne initial (aucun greffon posé tant qu'on ne l'allume pas) : les tests
  « jamais allumé » de `board-shading.test.ts` restent vrais pour la classe.
- Outils qui comparent explicitement l'ancien rendu, passés à `toon=actuel` : `a1-shaders.ts` (maquette, `eteint` :
  HEAD et arbre de travail sont tous deux ouverts en `?toon=actuel`), `relief-organique.ts`, `integration-a1.ts`.
  `a2-sol.ts` et `a3-eau.ts` posent chaque état par `setShading` : inchangés.
- `SPECS.md` : statuts « maquette, en attente de validation » retirés de `[SPEC-RND-003]`, `[SPEC-RND-005]`,
  `[SPEC-TEX-002]`, `[SPEC-WAT-003]` (décision du 22/12/2026), finitions décrites, `[SPEC-MAP-003]` (2,2, allures),
  `[SPEC-RND-006]` (références REG-1).

## 2. Limites de terrain (point 1)

**Mécanisme (sans lecture de texture).** Dans `hcGroundSol`, chaque tuile des 4 lues reçoit le poids
`w · (K + a_K s_K P)^12 · (S/K + a_C s_C P)^12` : `K` poids de sa nature (praticable, falaise, fluide), `S` de sa classe
(nature + couleur voisine), `P ∈ [-1, 1]` un motif, `s_K` = +1 praticable / −1 sinon, `s_C` le signe de l'écart de sa
couleur (projection sur un axe fixe) à celle des **autres classes franches** de la même nature. Sans motif, c'est
exactement la formule validée (`S^12`). Dans un dégradé de mélange de biomes (couleurs voisines), `s_C = 0` : le motif ne
joue pas (une première version le faisait jouer et donnait un « camouflage » jaune-vert dans les prairies, vu et corrigé).

**Trois traitements essayés + combinaison**, mêmes cadrages (`limites/`, 5 panneaux : 0 aucun, 1 hachures, 2 péninsules
et enclaves, 3 grain, 4 péninsules + grain), à 46 px et 20 px par tuile, sur une limite de biome et une falaise :
- **1 frange hachurée** (onde triangulaire sur un réseau tourné de 45°, 2,2 traits par tuile) : se lit tout de suite,
  mais en dents de peigne régulières, mécaniques, très visibles à 46 px (s1, limite prairie / cratère) ; à 20 px elle
  devient une frange pointillée. Écartée : trop « motif ».
- **2 péninsules et enclaves** (bruit de valeur à deux octaves, 0,85 et 2,3 cycles par tuile) : bord plus découpé, avancées
  et petites anses ; quelques îlots détachés près des limites de faible contraste. Naturel, mais discret.
- **3 grain** (un point rond par cellule de 1/5 tuile, une cellule sur deux vide ; un premier essai par cellules carrées
  donnait un damier visible, remplacé) : semis de points de l'autre sol le long de la limite, dense au contact. Lisible à
  46 px, presque invisible à 20 px.
- **4 retenu : péninsules + grain** (`0,7 × bruit + 0,45 × points`) : contour découpé plus semis de points qui s'éclaircit
  en s'éloignant de la limite. C'est ce que montrent les gros plans `limite-de-biome` (prairie / cratère de s1, prairie /
  sol météoritique de s19).
- Amplitudes : **0,75** sur une limite de biome, **0,06** sur une limite praticable / falaise.

**Écart du dessin à la tuile réelle (praticable / falaise)** — `ecart/ecart.md`, s0…s29, 8×8 points par tuile, miroir
TypeScript du shader (`drawnGroundKind`) : écart maximal **0,31 tuile** (p99 0,19) pour un point dessiné en falaise hors
d'une tuile de falaise, et **0,31** (p99 0,19) pour du praticable dessiné sur une falaise. C'est **la même valeur que
l'état validé sans motif** (0,31 / 0,19) : le débordement vient de la ligne bilinéaire et du décalage lisse (±0,22) déjà
validés, pas des nouveaux motifs, bornés à 0,06 en poids sur cette limite. La mesure est quantifiée à 1/8 de tuile près
(3/8 − 1/16). Témoin permanent (`rendu-finitions.test.ts`, 3 graines) : écart < 1/3 de tuile et centre de chaque tuile de
bord dessiné dans sa nature ; mutation `edgeKindAmp` 0,06 → 0,75 : le témoin échoue (centre de falaise dessiné
praticable sur s1). Les limites de **biome** (même nature, sans enjeu de passage) peuvent, elles, se déplacer jusqu'à
~0,75 tuile : non mesuré finement.

**Intérieur des zones** : grain (points ronds, ±3,5 % de luminance) et touffes (petites taches d'environ 0,15 tuile, −8 %,
groupées par un bruit lent). Luminance seule, teinte inchangée. Un premier réglage (taches de 0,25 tuile, partout) faisait
« camouflage » : réduit.

## 3. Chemins, points clés (point 2)

- La palette par tuile porte désormais, dans les 6 bits hauts de son alpha, la distance du centre de la tuile à l'**axe**
  du chemin (pas de 1/16 tuile). Axes : chemins 2×2 du squelette recalculés par `NavSkeletonBuilder` (identiques au masque
  `reserved` sur s0…s11 : 0 tuile différente), réduits à la ligne des centres de leurs empreintes, lissés sur 5 ancres ;
  un tronçon à moins de 3,5 tuiles d'un chemin déjà tracé n'est pas redessiné et se raccorde au point tracé le plus proche.
- Peint là où la distance interpolée est sous 0,75 tuile (≈ 1,5 tuile de large) ± bruit de bord et motif des limites.
- Points clés : 6 uniformes `hcKey0…5` (spawn, objectif + liseré, sorties) en rectangles aux coins très arrondis, presque
  des disques pour une ancre 2×2 ; bord découpé.
- **Vu** : chemins nettement plus fins, bord irrégulier ; spawn en disque sous le héros ; objectif (s1, s19) et sorties
  arrondis. Dans le cratère de s1 les **trois couloirs parallèles** deviennent un réseau relié de trois voies plus fines :
  **il reste des voies parallèles** (ce sont des chemins vers des salles différentes, espacés de plus de 3,5 tuiles) ;
  moins de stries qu'avant mais pas zéro.
- En terrasses (mode de comparaison), le chemin reste lu dans `overlay.B`.

## 4. Falaises (point 3)

Couleur de la tuile ramenée vers une luminance de 0,30 (facteur 0,7 à 1,8, teinte gardée : le basalte presque noir du
rift de s24 devient une roche gris-brun), strates (lignes de niveau de la cote, plus 1,5 bande par unité du champ de
falaise pour les fonds presque plats, plus marquées sur les pentes raides), arête claire (+60 %) du côté où le sol
praticable voisin est plus haut, pied sombre (−40 %) de l'autre, trait de limite.
**Vu** (gros plans `falaise`, s24) : les taches noires du rift deviennent des bandes de roche striée horizontalement, qui
se lisent comme une paroi ; l'arête claire est peu visible à l'œil (les strates dominent). **Défaut** : sur le sol
volcanique sombre du cratère de s1, les fossés de falaise, éclaircis vers 0,30, contrastent **moins** qu'avant avec le
sol (vue entière s1 : les traits sombres du cratère deviennent discrets). LIS-3 n'a pas été remesuré.

## 5. Eau et lave (point 4)

- **Écume anticrénelée** : fragment écarté au-delà d'un pixel du rivage ; sur ce pixel, alpha = couverture
  (`smoothstep(±0,75 fwidth)`), matériau `fluid_mat` en mélange (profondeur toujours écrite). Gros plans `rive` : bord
  lisse, plus d'escalier au pixel.
- **Liseré sombre de la rive opposée** : la berge mouillée (× 0,78) ne s'applique plus que là où la part bilinéaire de
  fluide dépasse 0,45 (pleine à 0,8), donc sous la surface ou presque. Gros plan `rive` s19 : le trait sombre le long de
  la rive nord de la rivière est nettement atténué, **pas totalement disparu** par endroits (petite lèvre de la surface).
- **Lave** : flot chaud traîné dans le sens de la coulée, plaques de croûte plus petites et plus rares, bord de plaque
  incandescent, veines fines dans le flot seulement. **Vu** : moins « camouflage » de près, mais il reste des plaques
  noires franches (gros plan `falaise` s24, coulée en bas à gauche). Amélioration partielle.
- Non corrigé (déjà noté en A3) : rive nord du lac de s19 contre la falaise en dents de scie (occultation par le terrain).

## 6. Héros (point 5)

- `HERO_DISPLAY_HEIGHT` a une **seule source** : `src/core/movement/gait.ts` (pur), réexportée par `hero-character.ts` et
  `camera-follow.ts`. **Retenu : 2,2.**
- Planche `heros/` (s24 près d'un poteau de porte de palissade, d'une tente et d'arbres ; s19 près d'une porte de pierre,
  maison et tente au fond) : à 2,5 le chevalier dépasse le muret et les tentes de façon marquée ; à 2,2 il garde une
  silhouette lisible à 46 px et une échelle plus juste face à la porte et à la maison ; à 2,0 il devient petit en vue de
  jeu (tête et arme moins lisibles). Rien ne plaide pour 2,0. Les cadrages ne montrent pas les trois pièces au premier
  plan à la fois (la tente de s24 est en bas à droite, celle de s19 au loin).
- Allures : vitesses naturelles × 2,2/2,5 (`gaitsForHeight`) : course 4,04 t/s (jouée à × 0,79 à 3,2 t/s), petite course
  2,10 t/s ; cycles et seuils inchangés : la foulée est proportionnelle à la taille, le pied ne glisse pas. **Non vu en
  mouvement** (captures fixes).
- Ombre : rayon 0,6 × 2,2/2,5 = 0,53 tuile ; vue sous le héros sur toutes les captures. Cote du pied : la mise à l'échelle
  garde la base à y = 0 du nœud (même `heroBaseY`) ; caméra : le cadrage lit la même constante (tests de cadrage verts).
- Planche obtenue par la sonde `heroScale` (mise à l'échelle du nœud), sans changer la constante entre les prises.

## 7. `HEIGHT_SCALE` en dur (point 6)

Remplacé par la constante (`HEIGHT_SCALE`, `DEFAULT_TERRACE_STEPS`) dans `tools/probes/joints-baseline.ts`,
`integration-mouvement-capture.ts`, `tools/move-demo/probe-terrain.ts`, `scenes.ts`, `tools/spikes/h0/main.ts` ;
`SPECS.md` (« `waterSurface` × `HEIGHT_SCALE` »). Rien dans `src/renderer`. **Laissé** : `tools/kit/lib/procgen.mjs`
(`TERRACE_STEP = 3.8 / 8`, script Node pur qui ne peut pas importer le TypeScript du cœur et produit le kit, hors
périmètre) ; `src/core/__tests__/surface.test.ts` (hors périmètre, autre agent).

## 8. Captures (point 10) — regardées une à une

`<graine>-<vue>-avant-apres.jpg` (avant = dépôt à HEAD `aca78f5` en `toon=toon-eau`, héros 2,5 ; après = jeu sans
paramètre), `<graine>-<vue>-apres.jpg`, `gros-plans/<graine>-{limite-de-biome,chemin,falaise,rive}.jpg`, `limites/`,
`heros/`.

- **s24** : chemins affinés et découpés ; disque de spawn ; rift en roche striée grise au lieu de taches noires ; prairie
  avec grain et petites touffes, couleur de fond identique à l'avant ; lave moins marbrée. Vue entière : la carte garde sa
  lecture, les falaises du rift se lisent comme des failles rocheuses.
- **s19** : limites prairie / sol météoritique violet découpées avec un semis de points ; rivières et lac au bord lisse ;
  chemins fins.
- **s1** : cratère : voies plus fines reliées en réseau, bord du cratère découpé avec points ; **fossés de falaise du
  cratère moins visibles qu'avant** (§ 4).
- **Défauts vus** : voies parallèles restantes (s1) ; falaises sur sol sombre moins contrastées ; plaques noires de lave ;
  rive nord du lac de s19 en dents de scie (préexistant) ; la frange hachurée (écartée) est la seule des trois à se voir
  franchement à 20 px — le motif retenu est discret en vue entière.

## 9. Budgets (point 9) — `budget/budget.md`, 6 graines

| | ancien (`actuel`) | défaut (`toon-eau`) |
|---|---|---|
| Draw calls, vue de jeu | 22–32 | **23–33** (+1, la surface des fluides) — budget 60 tenu |
| Draw calls, vue entière | 27–33 | **28–34** |
| Programmes compilés (compteur de Babylon) | 14 | 16 |
| Textures, matériau du terrain ; de l'eau | – | 3 ; 3 |
| Triangles | terrain et kit inchangés | + surface des fluides 346–552 (budget 1 500) ; aucun triangle ajouté par les finitions |
| Page prête (sonde, interrogée toutes les 200 ms) | 1,38–2,41 s | 1,48–1,57 s |
| Construction au chargement | – | cartes 112–125 ms (*), palette + axes des chemins 7,5–10,5 ms (palette seule : 3,8–4,2 ms au rapport A2, donc axes ≈ 4–6 ms), eau 14–18 ms |

(*) Les cartes étaient mesurées vers 25 ms au rapport A1 ; elles ne sont pas touchées ici. La machine était chargée par un
autre agent pendant la mesure : chiffre à reprendre au calme.

**Lectures de texture par pixel du terrain : 11, inchangé** (overlay 1 + ombre adoucie 5, boardLight 1, palette 4).
Coût de chaque traitement : 0 lecture. Calcul ajouté (hachages) : motif retenu 2 bruits de valeur (8 hachages) + 3 pour un
point ; touffes 2 bruits ; grain intérieur 3 hachages ; points clés 6 distances analytiques ; falaises quelques
opérations. Eau : 5 lectures par pixel, inchangé ; lave : + 1 bruit (traînée).

## 10. REG-1 (point 8)

- Références refaites pour le nouveau défaut : `tools/probes/reports/a1-shaders/reference/toon-eau/` (`a1-shaders-reference.ts`
  prend désormais `DEFAULT_BOARD_SHADING` par défaut). Les anciennes, `reference/actuel/`, sont **supprimées** du dépôt
  (dans l'historique git ; `capture --etat actuel` les refait). Poids : 11 Mo de PNG (5,9 Mo pour l'ancien rendu : le toon
  se compresse moins bien). À refaire après la fusion avec le cœur.
- `compare` lancé deux fois après la capture finale : **12/12 conformes, 0 pixel différent, code 0** les deux fois.

## 11. Tests (point 11)

`npx vitest run` : **28 fichiers, 391 tests, code 0** (384 au départ + 7 nouveaux dans `rendu-finitions.test.ts`). Au
premier passage complet (avant adaptation), PERF-1 (`hydrologie ≤ 5 %`, cœur, hors périmètre) avait échoué à 7 % sous la
charge de la machine ; vert au passage final.

Tests modifiés, aucune assertion affaiblie :
- `gait.test.ts` : `playbackRate` attendu `3,2 / (4,59 × 2,2 / 2,5)` au lieu de `3,2 / 4,59` — la vitesse naturelle suit
  la taille (même égalité à 1e-9).
- `ground-sol.test.ts` : l'alpha de la palette porte en plus la distance au chemin ; l'égalité exacte devient
  `packTileAlpha(nature, ∞)` (toujours exacte), les lectures de nature passent par `& 3` (2 bits bas).
- `water-surface.test.ts` : nature lue par `& 3`, même raison.
- `board-shading.test.ts` : la palette téléversée est comparée, à l'octet près, à `buildTilePalette(…, axes des
  chemins)` (le rendu y met désormais les axes) ; le texte du rejet de fragment de l'eau change (anticrénelage) : deux
  `toContain` sur les nouvelles lignes au lieu d'une. Le témoin des seuils de pente des falaises est gardé (le shader les
  utilise toujours, pour moduler les strates).
- Nouveaux (`rendu-finitions.test.ts`) : défaut = `toon-eau` et `actuel` toujours un mode ; motifs bornés et
  déterministes ; écart praticable / falaise < 1/3 tuile et centres justes (mutation vérifiée) ; axes des chemins dans le
  masque protégé, codage 6 bits ; points clés ; hauteur unique 2,2 relue par personnage et caméra ; allures et ombre
  proportionnelles.

## 12. Codes de sortie (dernier passage)

| commande | code |
|---|---:|
| `npx tsc --noEmit` | 0 |
| `npx vitest run` | 0 — 391 tests |
| `npm run build` | 0 (avertissement habituel de taille de morceau) |
| `rendu-finitions.ts limites`, `heros`, `maquette`, `budget`, `ecart` | 0, 0, 0, 0, 0 |
| `a1-shaders-reference.ts capture`, puis `compare` ×2 | 0, 0, 0 |

## Non vérifié

- Rien sur téléviseur (coût des motifs, crénelage après le scaler, alpha de l'écume).
- Mouvement : héros de 2,2 en marche (glissement des pieds), scintillement des points de grain et des hachures en
  déplacement de caméra ; animation de la lave.
- LIS-3 et COL-1 sur captures non remesurés après les finitions (COL-1 pur vert : les motifs ne changent que la
  luminance, sauf le mélange de deux couleurs de sol déjà présentes) ; contraste falaise / sol volcanique probablement en
  baisse (§ 4).
- Les outils passés au défaut sans modification (`tv-bench`, `h5-demo`, `kit/demo`, `camera-demo`…) n'ont été ni lancés
  ni regardés ; `a2-sol.ts`, `a3-eau.ts`, `a1-shaders.ts eteint` non relancés.
- Écart des limites de **biome** au tracé des tuiles : non mesuré (seule la limite praticable / falaise l'est).
- Terrasses : chemin et points clés en terrasses non capturés.
- Le recalcul du squelette dans le rendu suppose qu'il redonne le masque `reserved` (vrai sur s0…s11, garde-fou par le
  masque sinon).

## État du dépôt

```
 M SPECS.md
 M src/core/__tests__/gait.test.ts
 M src/core/movement/gait.ts
 M src/main.ts
 M src/renderer/__tests__/board-shading.test.ts
 M src/renderer/__tests__/ground-sol.test.ts
 M src/renderer/__tests__/water-surface.test.ts
 M src/renderer/board/board-glsl.ts
 M src/renderer/board/board-plugin.ts
 M src/renderer/board/board-shading.ts
 M src/renderer/board/fluid-surface-mesh.ts
 M src/renderer/board/ground-sol.ts
 M src/renderer/camera-follow.ts
 M src/renderer/diorama-scene.ts
 M src/renderer/hero-character.ts
 M tools/move-demo/probe-animations.ts
 M tools/move-demo/probe-terrain.ts
 M tools/move-demo/scenes.ts
 M tools/probes/a1-shaders-reference.ts
 M tools/probes/a1-shaders.ts
 M tools/probes/integration-a1.ts
 M tools/probes/integration-mouvement-capture.ts
 M tools/probes/joints-baseline.ts
 M tools/probes/relief-organique.ts
 D tools/probes/reports/a1-shaders/reference/actuel/*.png (12 fichiers)
 M tools/spikes/h0/main.ts
?? src/renderer/__tests__/rendu-finitions.test.ts
?? tools/probes/rendu-finitions.ts
?? tools/probes/reports/a1-shaders/reference/toon-eau/
?? tools/probes/reports/rendu-finitions/
```

Aucun fichier modifié ou ajouté ne contient le préfixe des répertoires personnels de la machine (recherche vide).
