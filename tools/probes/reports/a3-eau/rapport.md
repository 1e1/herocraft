# Jalon A3 — surface de l'eau et de la lave, en relief continu : rapport

> Rédigé par IA (Claude Code), le 22/12/2026. Non relu par un humain. **Maquette, en attente de validation**
> (`[SPEC-WAT-003]` amendée dans `SPECS.md`).

## Rejouer

```
npx vite-node tools/probes/a3-eau.ts donnees     # sans navigateur, s0…s29 : méthode du rivage, part affichée, budgets → donnees/
npx vite-node tools/probes/a3-eau.ts maquette    # s24, s19 × vue de jeu, vue entière × (d), (f) + gros plans → *.jpg, gros-plans/
npx vite-node tools/probes/a3-eau.ts lis         # contrastes gué / profond / berge et COL-1 sur captures, 6 graines → lis/
npx vite-node tools/probes/a3-eau.ts budget      # draw calls, textures, triangles, 6 graines → budget/
npx vite-node tools/probes/a1-shaders.ts eteint --bascule toon-eau --sortie ../a3-eau/eteint   → eteint/
npx vite-node tools/probes/a1-shaders-reference.ts compare                                       # REG-1
```

Dans le jeu : `?seed=s24&fige=1&toon=5` (ou `toon=toon-eau`) ; panneau « Éclairage du plateau » → « Toon + ombres +
sol net + eau et lave (maquette A3) ». Chromium sans tête, rendu logiciel SwiftShader, 1920×1080, temps figé.

## 1. Ce qui a été construit

| Fichier | Rôle |
|---|---|
| `src/renderer/board/water-surface.ts` (nouveau, pur) | champ des fluides (B-spline interpolante), maillage, couleurs, modèle sans GPU de ce qui est affiché (tests, sonde) |
| `src/renderer/board/fluid-surface-mesh.ts` (nouveau) | maillage `fluid_surface`, matériau `fluid_mat`, texture `board_fluid` |
| `src/renderer/board/board-glsl.ts` | `hcFluidField`, `hcWaterShade`, `hcLavaShade` (sous `HC_BOARD_WATER`) ; terrain sous la surface (`HC_BOARD_FLUID_SURFACE`) ; uniforme `hcWaterP` ; bruits partagés sol / eau |
| `src/renderer/board/board-plugin.ts` | famille `water`, mode `toon-eau`, point d'accroche `CUSTOM_FRAGMENT_MAIN_BEGIN` (rejet hors rivage) |
| `src/renderer/board/board-shading.ts` | surface créée à la première demande, masquée hors du mode ; jamais en terrasses ni en calque de diagnostic |
| `src/renderer/diorama-scene.ts`, `src/main.ts` | `?toon=5`, entrée du panneau ; sondes `fluidKinds`, `groundOnly(on, keepFluid)`, `shading().fluid` |
| `src/renderer/__tests__/water-surface.test.ts` (nouveau, 11 tests), `board-shading.test.ts` (+2) | témoins |
| `tools/probes/a3-eau.ts` (nouveau) | données, captures, lisibilité, budget |
| `SPECS.md` | `[SPEC-WAT-003]` réécrite (maquette), `[SPEC-RND-005]`, `[SPEC-TEX-002]` |

**Principe.** Un seul maillage opaque (D3) pour l'eau et la lave : un sommet au centre de chaque tuile, la
triangulation du terrain, une maille dès qu'un des quatre centres est fluide. Chaque tuile d'eau est à la surface de
son étendue (`waterSurface` : chaque lac à sa cote, la rivière descend tuile après tuile) ; la lave épouse le terrain
à +0,04 ; une tuile sèche voisine d'eau est à terrain − 0,03, si bien que la surface plonge sous le terrain au-delà du
rivage. Le rivage lui-même est tracé au pixel par le shader : ligne de niveau 1/2 d'une B-spline cubique, fragment
écarté au-delà. Couleur, écume, courant, rapides, lave : dans le shader, à partir du champ et d'une couleur de sommet
(sens du courant, rapides).

## 2. Méthode du rivage, et pourquoi

Mesurée sur s0…s29 (`donnees/donnees.md`, eau seule, 8×8 points par tuile) :

| méthode | eau : part couverte min | sec voisin : part couverte max | centres faux | courbure p95 (1/tuile) | rivage à ±5° d'un axe |
|---|---:|---:|---:|---:|---:|
| escalier (tuiles) | 1 | 0 | 0 | angles droits | 100 % |
| `overlay.A`, ligne 0 | 1 | 0,06 | 0 | 32 (angles) | 78 % |
| `overlay.A` moyennée sur 4 points (±0,35 tuile) | 0,91 | 0,94 | 0 | 3,0 | 37 % |
| B-spline approchante du masque | 0,47 | 1 | 1 | 1,3 | 27 % |
| **B-spline interpolante du masque (retenue)** | **0,75** | **0,22** | **0** | **1,7** | **30 %** |

- **`overlay.A` n'est pas retenue** : elle est exacte, mais exacte *à l'escalier* (le masque fluide est celui des
  tuiles suréchantillonnées) ; sa ligne 0 est l'escalier (78 % du rivage parallèle aux axes). La moyenner arrondit les
  angles mais garde les segments droits et remplit les tuiles sèches presque enclavées (jusqu'à 94 %). Elle confond
  aussi eau et lave (un seul masque fluide).
- **Retenue** : coefficients d'une B-spline cubique qui *interpole* le masque (1 au centre de chaque tuile d'eau, 0 au
  centre de chaque tuile sèche), dans une texture W × H RGBA8 (R eau, G lave, B eau profonde, A profondeur ; 11 520
  octets sur 72×40), reconstruite par 4 lectures bilinéaires. Garanties : aucun centre fluide au sec, aucun centre sec
  mouillé (vérifié en 8 bits), courbe continue jusqu'à la dérivée seconde. Plage de codage [−3, 4] : une première plage
  [−1, 3] écrêtait les coefficients des tuiles sèches presque encerclées (couverture sèche montée à 0,45) ; corrigé.
- **Plan d'eau ∩ pente** : essayé (surface plate, montée d'au plus 0,06 vers la berge, le rivage étant alors
  l'intersection avec le terrain sur les berges hautes). Sur un terrain d'un sommet par tuile, cette intersection est
  une ligne brisée en **dents de scie** (vue sur les rives ouest et nord du lac de s24, captures d'essai non gardées).
  La surface suit donc la berge sur la dernière demi-tuile, juste au-dessus du terrain, et le rivage visible est
  partout celui du champ. Prix mesuré : l'eau affichée monte au-dessus de la cote de son étendue de 0,106 unité au 95ᵉ
  centile, 0,156 au 99ᵉ, 0,62 au pire (5,3 % des points d'eau montés de plus de 0,1).
- **Trous, chevauchement, scintillement** (modèle sans GPU, champ + test de profondeur contre `surfaceY`) : le maillage
  est continu (sommets partagés), donc pas de trou ; « lèvre » de la surface au-dessus du terrain là où le champ la
  coupe : médiane 0,042, p95 0,06, max 0,114 unité (≈ 2 à 5 px en vue de jeu) ; **0** point d'eau affiché à moins de
  5 mm au-dessus du terrain sur 245 558 (aucune zone de lutte de profondeur) ; aucune tuile sèche affichée au-delà de
  0,22.

## 3. Écart du tracé affiché aux tuiles en eau (rivières comprises)

| tuiles (s0…s29) | n | min | p01 | médiane | max |
|---|---:|---:|---:|---:|---:|
| gué, part affichée en eau | 2 338 | 0,75 | 0,84 | 1 | 1 |
| eau profonde | 1 331 | 0,83 | 0,88 | 1 | 1 |
| rivière, gué / profonde | 602 / 141 | 0,80 / 0,83 | 0,84 / 0,84 | 1 | 1 |
| lave | 133 | 0,86 | 0,86 | 0,92 | 1 |
| sèche voisine d'eau, part affichée en fluide | 3 710 | 0 | 0 | 0 | **0,22** |
| sèche voisine d'une rivière | 1 594 | 0 | 0 | 0,08 | **0,22** |
| sèche voisine de lave | 379 | 0 | 0 | 0,03 | 0,19 |

Lecture : le tracé lissé (coudes arrondis) ne retire jamais plus d'un quart d'une tuile en eau, et ne déborde jamais
de plus de 22 % sur une tuile sèche ; le centre de chaque tuile est toujours du bon côté. Les pires tuiles sèches sont
celles presque encerclées d'eau (7 voisines sur 8), les pires tuiles d'eau les coins saillants et les bouts de rivière.
Le cœur et la navigation ne sont pas touchés.

## 4. Ce que montrent les captures (regardées une à une)

Graines : **s24** (grand lac de 85 tuiles alimenté par une rivière de 18 tuiles à deux coudes, lave de rift) et
**s19** (lac de 81 tuiles, deux rivières qui s'y jettent, dont une en chenal profond ; cratère météoritique).
Fichiers : `<graine>-<vue>-{d-sol-net,f-eau}.jpg`, `<graine>-<vue>-cote-a-cote.jpg`, `gros-plans/<graine>-<sujet>.jpg`
(les deux états côte à côte, cadrage identique ; s19 n'a pas de lave, donc pas de gros plan lave).

- **(d), état actuel** : eau en couleur de sommet, dégradé cyan flou, bords en dents de scie alignés sur la
  triangulation, halo cyan qui déborde sur l'herbe ; la rivière est un trait cyan brisé à angles droits ; la lave est
  une tache orange floue.
- **(f) lacs** : rive nette et ondulée, sans escalier ni halo ; anneau de gué turquoise clair, cœur profond sombre
  (bleu-vert foncé, plus sombre au centre) à limite nette et lisse, soulignée d'un trait : gué et eau profonde se
  distinguent d'un coup d'œil, en vue de jeu comme en vue entière. Fin liseré d'écume blanche au bord.
- **(f) rivières** : ruban continu d'environ une tuile de large, coudes arrondis (s24 : deux coudes en « S » doux ;
  s19 : méandres), taches claires du courant (immobiles en temps figé) ; le chenal profond de s19 est sombre, donc lu
  comme infranchissable, et se distingue du gué du lac où il se jette. L'embouchure se fond dans l'anneau de gué du lac
  sans couture.
- **(f) lave** (s24) : plaques de croûte sombre, veines jaunes incandescentes, liseré clair au bord, halo orange sur le
  sol (celui de `boardLight`, inchangé) ; se lit comme dangereuse. Motif un peu « camouflage » de près.
- **Défauts vus** :
  - bord d'écume légèrement crénelé, au pixel près, sur certaines rives (rejet de fragment sans anticrénelage ; visible
    en gros plan, s24 rive ouest) ;
  - fin liseré sombre sur la rive opposée d'une rivière vue de biais (berge mouillée × 0,78 et petite lèvre), s19 coude ;
  - s19, rive est du lac contre une falaise sombre : l'eau est coupée net par la berge haute au premier plan (occultation
    normale par le terrain, mais les arêtes du terrain y dessinent des segments droits) ;
  - une petite poche sèche enclavée (s19, entre rivière et lac) reste en couleur de sol assombrie, très étroite ;
  - les tuiles lointaines d'un petit lac (s1) sont si petites en vue de jeu que la fenêtre de mesure de 5×5 px y attrape
    la berge (voir § 5) ;
  - bout amont d'une rivière : arrondi, s'arrête vers le centre de la tuile source.
- Pas de chute d'eau : en relief continu il n'y a pas de palier ; les rivières descendent par des rampes (chute de
  surface d'une tuile à la suivante : p90 0,09, p99 0,28, max 0,46 unité ; 18 pas > 0,2 sur 702, s0…s29), rendues en
  **rapides** (traînées d'écume selon la chute). Pas de quad vertical.

## 5. Lisibilité (`lis/lis.md`, 6 graines s1, s3, s7, s10, s21, s42, sol et surface seuls, 5×5 px aux centres)

| état | vue | gué / profond : médiane ; p10 ; ≥ 1,5 | gué / berge : médiane ; p10 | profond / berge : médiane ; p10 |
|---|---|---|---|---|
| (d) actuel | jeu | 2,93 ; 2,47 ; 100 % | 1,50 ; 1,26 | 1,85 ; 1,67 |
| (f) surface | jeu | **3,39** ; 1,36 ; 88 % | **1,75** ; 1,30 | 1,64 ; 1,28 |
| (f) surface | entière | **3,38** ; 2,33 ; 100 % | **1,74** ; 1,44 | 1,63 ; 1,26 |

- Contraste de luminance (WCAG) gué / profond : médiane 3,4 (2,9 avant). En vue de jeu, 12 % des paires sous 1,5 : le
  centre du gué tombe sur le trait du tombant ou dans un dégradé (fenêtre de 5 px à cheval). Couleurs pures : gué
  `#42d4cf` contre profond `#166b73`, 3,4 ; contre le cœur `#0d4a55`, 5,4.
- Eau / berge : gué 1,75 (1,50 avant), profond 1,64 (1,85 avant : la berge mouillée, plus sombre, rapproche le profond).
- **COL-1** : sol sec hors lisière dans la gamme de l'eau : 11 et 10 px sur 209 770 / 349 403, **identique à (d)**
  (liseré du fond et pixel déjà notés au rapport A2). Témoin pur étendu (`water-surface.test.ts`) : toutes les couleurs
  de la surface (gué, bord, profond, cœur, trait, reflets, écume, rapides, ombre, jupe) dans 160°–260° ; lave, lit et
  berge mouillée (palette du sol net de 12 cartes × 0,78) hors de la gamme. Sur captures, 96 à 97 % des pixels des
  centres de tuiles d'eau sont dans la gamme ; le reste : petites tuiles lointaines dont la fenêtre attrape la berge
  (s1, s3), même proportion qu'en (d).

## 6. Budgets (`budget/budget.md`, 6 graines ; `donnees/`, 30 graines)

| | valeur |
|---|---|
| Draw calls | **+1 exactement** sur chaque graine et chaque vue (jeu 22–32 → 23–33 ; entière 27–33 → 28–34) |
| Triangles de la surface | 250 à **612** sur s0…s29 (médiane 380 ; jupes du bord ≤ 8) ; budget 1 500 |
| Textures, matériau de l'eau | 3 liées : `board_fluid` (11 520 o), `board_overlay`, `board_boardLight` (liée, non lue) |
| Textures, terrain | 3, inchangé (le terrain ne lit pas le champ) |
| **Lectures de texture par pixel d'eau** | **5** : champ 4 (B-spline), `overlay` 1 (ombre portée) ; plus 3 bruits de valeur (12 hachages). Lave : 4 lectures, 2 bruits |
| Construction (champ + maillage, JS) | 15 à 19 ms par carte |

Pas de conclusion sur les images par seconde : rendu logiciel sans tête.

## 7. Option éteinte, REG-1

- `eteint/eteint.md` : HEAD (`280d72c`) contre l'arbre de travail, sans paramètre, horloge virtuelle : **0 pixel
  différent** sur 3 graines × 2 vues ; `toon-eau` allumé puis éteint contre jamais allumé (temps figé) : **0 pixel**
  sur 2 graines × 2 vues. Code 0.
- `a1-shaders-reference.ts compare` : **12 images conformes, 0 pixel différent, code 0**.
- En plus : l'état `toon-sol` (sol net) lui-même est inchangé (références capturées dans une copie de HEAD, comparées à
  l'arbre de travail, puis effacées) : 12 images, 0 pixel, code 0.

## 8. Limites

- Relief continu seulement : en terrasses, `toon-eau` se comporte comme `toon-sol` (couleur de sommet gardée).
- L'eau suit les berges hautes sur la dernière demi-tuile (§ 2) au lieu de s'arrêter à l'intersection physique.
- Bord sans anticrénelage (rejet de fragment). Par construction (non vu sur capture) : le ruban de chemin du héros et
  ses pieds, posés sur le lit d'un gué, passent sous la surface opaque.
- Pas de reflet de la lueur de lave sur l'eau (il ferait sortir l'eau de sa gamme de teintes).
- Le miroir TypeScript du shader (champ) est exact pour la B-spline ; le reste des couleurs est vérifié par le témoin
  de teintes, pas pixel à pixel.

## 9. Codes de sortie (dernier passage)

| commande | code |
|---|---:|
| `npx tsc --noEmit` | 0 |
| `npx vitest run` | 0 — 27 fichiers, **384 tests** (371 + 13) |
| `npm run build` | 0 |
| `a3-eau.ts donnees`, `maquette`, `budget`, `lis` | 0, 0, 0, 0 |
| `a1-shaders.ts eteint --bascule toon-eau --sortie ../a3-eau/eteint` | 0 |
| `a1-shaders-reference.ts compare` (REG-1) | 0 |
| idem `--etat 3` contre références de HEAD (temporaires) | 0 |

Mutations manuelles (rétablies) : plage de codage écrêtée à [−1, 3] → 3 témoins échouent ; surface des lacs abaissée de
0,2 → 2 témoins échouent ; un témoin de mutation permanent vérifie qu'une B-spline approchante laisse des tuiles d'eau
sous 75 %.

## 10. Non vérifié

- Rien sur téléviseur : coût des 5 lectures et du rejet de fragment, crénelage du bord après le scaler.
- Animation : le courant, l'écume et la lave n'ont été vus qu'en temps figé (t = 0) ; défilement et pulsation non
  regardés en mouvement.
- Graines autres que s24, s19 (maquette), s1 (essai) et les 6 de mesure ; cartes avec nappe (`waterLevel` relevé).
- Le héros traversant un gué, la pose d'un bâtiment près de l'eau (le champ ne dépend que des tuiles, pas des poses).
- LIS-3 et LIS-4 aux états pluie, brume, nuit (A4).

## État du dépôt

```
 M SPECS.md
 M src/main.ts
 M src/renderer/__tests__/board-shading.test.ts
 M src/renderer/board/board-glsl.ts
 M src/renderer/board/board-plugin.ts
 M src/renderer/board/board-shading.ts
 M src/renderer/diorama-scene.ts
?? src/renderer/__tests__/water-surface.test.ts
?? src/renderer/board/fluid-surface-mesh.ts
?? src/renderer/board/water-surface.ts
?? tools/probes/a3-eau.ts
?? tools/probes/reports/a3-eau/
```

Aucun fichier modifié ou ajouté ne contient le préfixe des répertoires personnels de la machine (recherche vide). Dossier de rapport : 3,0 Mo de JPEG, Markdown et JSON, sans PNG.
