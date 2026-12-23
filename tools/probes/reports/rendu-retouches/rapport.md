# Retouches du rendu par défaut (ombres, falaises, chemins, feux)

> Rédigé par IA (Claude Code), le 23/12/2026. Non relu par un humain. Branche `rendu/retouches`.

## Rejouer

```
npx vite-node tools/probes/rendu-finitions.ts retouches --sortie rendu-retouches   # avant (HEAD) / après, s1 s24 s19
npx vite-node tools/probes/a2-sol.ts lis --etats toon-eau --sortie rendu-retouches  # LIS-3, COL-1, 6 graines
npx vite-node tools/probes/a1-shaders-reference.ts compare                          # REG-1
```

Fichiers : `gros-plans/<sujet>-<graine>.jpg` (gauche avant `a6ffdc1`, droite après, même cadrage, temps figé, sans
paramètre de rendu), `<graine>-{jeu,entiere}.jpg` (après), `lis/`.

## 1. Ombres en gradins

**Cause** (cuisson, `src/core/board/board-maps.ts`) : chaque pièce posée occultait sa **tuile entière** (4×4 texels), même
un poteau ou une palissade fins. Le texel « occulté » se voit lui-même à sa propre hauteur, donc ne reçoit pas d'ombre :
l'ombre d'un poteau commençait au bord de sa tuile (≈ 0,4 tuile du pied, « poteau détaché »), en carré décalé qui descend
en diagonale texel par texel (marches de 0,25 tuile), et l'occlusion dessinait un anneau carré autour de la tuile.
**Corrigé à la cuisson** : `slimOccluder` — poteaux, mâts, piliers, angles occultent le fût de 2×2 texels au centre de leur
tuile ; murs, clôtures, palissades une bande de 2 texels le long de leur axe. Côté shader, le flou de l'ombre passe de 0,8 à
1,2 texel (`SHADOW_LOOK.blur`, même 5 lectures). Génération inchangée : empreintes figées et `GEN_VERSION` 9 intacts
(`board-identity.test.ts` vert), tous les témoins du plateau verts, mutations comprises.
Témoin ajouté (`board-maps.test.ts`) : le texel au sud-ouest du fût est ombré pour ≥ 90 % des poteaux, le bord de tuile
n'est plus occulteur ; mutation (tuile entière) : échoue.
**Vu** (`ombres-s1`, `ombres-s24`) : plus de marches ni de carrés fantômes près des poteaux à bannière et le long de la
palissade. **Défaut** : l'ombre des poteaux et des palissades est maintenant petite et pâle, presque invisible à ce cadrage.

## 2. Falaises

La luminance visée de la roche se décale selon le sol praticable voisin (lu dans les 4 tuiles déjà lues) : × 0,62 de celle
d'un sol clair (prairie : falaise plus sombre), × 1,55 + 0,04 de celle d'un sol sombre (cratère : falaise plus claire,
ramenée vers le gris pour ne pas virer au rose), bascule entre 0,26 et 0,40 (`SOL_LOOK.cliffDarkRatio…`, uniforme
`hcGroundX`).

**LIS-3 (6 graines s1, s3, s7, s10, s21, s42 ; paires ≥ 1,5, sol seul, jeu / entière)** : avant **71,1 / 70,6 %**, après
**72,7 / 72,6 %** (scène complète 70,1 / 68,3 %, avant 69,0 / 67,0 %). Gain faible ; seuil non tenu, non touché.
Essayé aussi « toujours plus sombre que le sol » (× 0,58, plancher 0,12) : 70,6 / 70,0 % ; liseré plus étroit, décalage du
bord réduit : sans effet. **Diagnostic** : 36 des 55 paires en échec sont dans le cratère de s1, sur des fossés de falaise
d'une tuile en chaîne diagonale dont les parois tournent le dos à la caméra : deux tuiles voisines se projettent à 2 px
l'une de l'autre, et la fenêtre de mesure de 5×5 px tombe sur le sol voisin. C'est la géométrie, pas la couleur.
COL-1 : 0 et 1 pixel de sol sec dans la gamme de l'eau sur 204 157 / 347 605.
**Vu** (`falaise-s1`, `chemins-s1`) : les crêtes du cratère deviennent grises-rosées claires, striées, bien séparées du sol
brun ; dans la prairie (s24), la roche reste grise, un peu plus sombre qu'avant.

## 3. Chemins

**Règle** : l'itinéraire principal (départ → objectif, départ → sorties) est peint franc ; les tronçons nouveaux des chemins
vers les salles sont **secondaires** : plus étroits (× 0,85 de la demi-largeur, ≈ 1,3 tuile) et plus pâles (× 0,7). Bit 2
de l'alpha de la palette (distance sur 5 bits, pas de 1/8). Rien n'est retiré de la navigation. Témoin
(`rendu-finitions.test.ts`, s1, s3, s7, s10, s21, s42) : chaque ancre de chaque chemin vers une salle est à moins de 4 tuiles
d'un tracé dessiné, l'ancre d'arrivée comprise, et la palette porte le marquage. Un premier réglage (× 0,6) effaçait les
chemins secondaires (la distance interpolée vaut 0,5 entre les deux rangées de tuiles de l'axe) : vu sur capture, corrigé.
**Vu** (`chemins-s1`) : dans le cratère, les voies vers les salles sont plus pâles que la voie principale, mais **les trois
voies restent parallèles** (pâles, pas fusionnées). En s19, les chemins secondaires (vers le camp, vers le haut) restent
visibles, plus discrets.

## 4. Lumière des feux

Valeurs nommées (`LIGHT_LOOK`, `board-shading.ts`) : terrain gain 1 (inchangé) ; **kit gain 1,3** (1 avant) et **faces
verticales à 60 %** (0 avant : seules les faces tournées vers le haut recevaient la lumière) ; **héros : couleur émissive =
lumière lue sous ses pieds × 0,4** (rien avant ; 0,9 essayé : héros délavé près du feu du spawn de s19). Uniforme `hcLightP`
par famille. Témoin : `lightAt` chaude près d'un feu, nulle loin de toute source et dans l'ancien rendu.
**Vu** : tentes et poteaux près des feux teintés de chaud (`ombres-s1`), tonneaux près de la lave nettement orangés
(`feu-s24`) ; le héros près du feu de s19 (vue de jeu) prend une teinte chaude sans blanchir. La scène de jour n'est pas
noyée. **Défaut** : les arbres près de la lave reçoivent aussi la lueur sur leurs faces (feuillage jaunâtre).

## Captures (sans paramètre), regardées

s24, s19, s1 en vue de jeu et entière : mêmes cartes, ombres sans gradins, chemins secondaires plus pâles, crêtes du
cratère de s1 claires. Gros plans avant / après : `ombres-*`, `feu-*`, `falaise-*`, `chemins-*` (s1, s19 ; s24 sans cratère).

## Budgets

Lectures de texture par pixel du terrain : **11, inchangé** (tout se fait sur les 4 tuiles déjà lues). Draw calls : aucun
ajouté (aucun maillage, la lumière du héros est une couleur de matériau). Coût CPU : une lecture bilinéaire de `boardLight`
par image pour le héros.

## REG-1

Références refaites au format allégé (640×360, 2,0 Mo pour 12). `compare` deux fois : 12/12 conformes, code 0 ; au second
passage, 1 pixel d'écart de 1 niveau sur s21 vue de jeu (sous le seuil de 2), 0 ailleurs.

## Tests modifiés

- `board-maps.test.ts` : témoin des pièces fines ajouté (aucun existant modifié).
- `board-shading.test.ts` : témoin `lightAt` ajouté.
- `rendu-finitions.test.ts` : `packTileAlpha(CLIFF, 0,5)` vaut maintenant `1 | (4 << 3)` (était `1 | (8 << 2)`) et la plage
  de distance `PATH_AXIS_MAX × PATH_AXIS_STEP` > 3,8 (était > 3,9 : 31 pas de 1/8 = 3,875 au lieu de 63 de 1/16) — le
  codage de l'alpha change pour faire place au bit « secondaire » ; assertion ajoutée pour ce bit ; témoin de la règle des
  chemins ajouté.

## Codes de sortie

`npx tsc --noEmit` 0 ; `npx vitest run` 0 (28 fichiers, 401 tests) ; `npm run build` 0 ; `rendu-finitions.ts retouches` 0 ;
`a2-sol.ts lis` 0 ; `a1-shaders-reference.ts capture` 0, `compare` 0 et 0.

## Non vérifié

- Rien en mouvement (héros passant près d'un feu, lumière émissive en marche) ; rien sur téléviseur.
- LIS-3 avec une mesure à la tuile entière plutôt qu'au centre (piste pour les parois qui tournent le dos à la caméra).
- Fusion au dessin de voies parallèles (non faite) ; enceintes en pente forte.
