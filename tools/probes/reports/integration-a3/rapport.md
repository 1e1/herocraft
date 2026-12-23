# Intégration A3 : rendu par défaut + lot cœur (murs sur pente, relief 4,75, lumières du kit)

> Rédigé par IA (Claude Code), le 23/12/2026. Non relu par un humain. Branche `integration/a3`, fusion de
> `coeur/murs-relief-lumieres` en cours (non commitée).

## Rejouer

```
npx vite-node tools/probes/rendu-finitions.ts final --sortie integration-a3    # captures sans paramètre de rendu, gros plans
npx vite-node tools/probes/rendu-finitions.ts budget --sortie integration-a3   # 6 graines
npx vite-node tools/probes/a2-sol.ts lis --etats toon-eau,actuel --sortie integration-a3   # LIS-3, COL-1
npx vite-node tools/probes/a1-shaders-reference.ts compare                     # REG-1
```

## 1. Suite sur la fusion

Du premier coup, sans rien toucher : `tsc` 0, `vitest` 0 (397 tests), `build` 0. Aucune interaction entre les deux lots
dans les tests. Une interaction hors tests, corrigée : mon lot avait remplacé `3.8 / 8` par `HEIGHT_SCALE / 8` pour le
palier des terrasses dans trois outils (`integration-mouvement-capture.ts`, `move-demo/probe-terrain.ts`,
`move-demo/scenes.ts`) ; avec `HEIGHT_SCALE` = 4,75 c'était faux. Ces outils lisent désormais
`TERRACE_HEIGHT_SCALE / DEFAULT_TERRACE_STEPS` (0,475). `joints-baseline.ts` (copie figée de l'ancien rendu) reprend 3,8
via `TERRACE_HEIGHT_SCALE`.

## 2. Lumières du kit

- `BoardTextures.applyDirty(rect, light)` renvoie `boardLight` en entier (144×80) au GPU ; `BoardShading.placementsChanged(rect,
  changed?)` le demande si une des poses changées porte une lumière (`emitsLight`), ou par prudence si l'appelant ne dit pas
  lesquelles (cas du bâtiment posé par le joueur dans `main.ts`).
- Témoin NullEngine (`board-shading.test.ts`) : retrait d'un feu de camp de s1 → 3 téléversements (surface, overlay,
  boardLight), `boardLight` égale octet pour octet le calcul complet et diffère d'avant ; mutation (renvoi coupé) : échoue.
- Captures `gros-plans/<graine>-lumiere.jpg` (gauche : rendu ; droite : même cadrage, gain de `boardLight` à 0) : les feux
  de camp (s24, s19, s1) font une tache chaude visible sur le sol autour du foyer (≈ 2 tuiles), légère sur les pièces
  voisines (tentes de s1 à peine teintées) ; la scène n'est pas noyée. En vue de jeu (s24, s19) le feu au spawn se voit
  comme un halo jaune près du héros. Lanternes : petites taches jaunes (s19, cimetière). **Aucune valeur changée** : les
  réglages du cœur sont lisibles sans excès ; plutôt faibles sur les pièces (à revoir si on veut un vrai « coin de feu »).

## 3. Relief à 4,75, côté rendu

| ce qui dépend de l'amplitude | constat | action |
|---|---|---|
| Surface de l'eau : lèvre au rivage (s0…s29) | médiane 0,056, p95 0,078, max 0,143 unité (3,8 : 0,042 ; 0,06 ; 0,114) ; témoin ≤ 0,15 tenu de justesse | aucune |
| Eau qui monte sur la berge | p95 0,135, p99 0,199, max 0,78 ; 6,7 % des points montés de plus de 0,1 (3,8 : 0,106 ; 0,156 ; 0,62 ; 5,3 %) | aucune (proportionnel) |
| Scintillement eau / terrain | 0 point à moins de 5 mm sur 245 558 | – |
| Héros : cote, ombre | témoins `hero-motion`, `hero-character` verts ; ombre visible sous le héros sur toutes les captures | aucune |
| Falaises : strates selon la cote | plus de bandes sur les pentes, lisibles (rift de s24) | aucune |
| Ombres cuites | calculées par le cœur à la bonne amplitude (rapport du cœur : inchangées en part) | aucune |
| Caméra | la cible de suivi prend la cote du héros (`goalPose`, `P.y`) ; cadrage correct sur les 3 graines | aucune |

Mesures de l'eau : `a3-eau.ts donnees` relancé, rapport A3 laissé intact (sortie copiée puis restaurée).

## 4. REG-1, références allégées

`a1-shaders-reference.ts` réduit maintenant la capture par 3 (moyenne 3×3 → 640×360) et l'écrit en PNG RGB filtré (Paeth,
nouveau `encodePngCompact`) ; `compare` réduit de même. 6 graines × 2 vues gardées. **Poids : 2,0 Mo pour les 12 images**
(à moitié résolution : 3,9 Mo, écarté). `--pleine` garde la pleine résolution. `compare` deux fois : 12/12, 0 pixel
différent, code 0 ; mutation `--sans-fige` : 12 échecs, code 1 (le témoin mord encore).

## 5. Lisibilité (6 graines s1, s3, s7, s10, s21, s42 ; `lis/lis.md`)

| état | pièces | vue | paires | LIS-3 médiane | p10 | ≥ 1,5 |
|---|---|---|---:|---:|---:|---:|
| défaut | sol seul | jeu / entière | 187 / 303 | 2,56 / 2,29 | 1,04 / 1,07 | **71,1 / 70,6 %** |
| défaut | scène complète | jeu / entière | 187 / 303 | 2,34 / 2,06 | 1,04 / 1,06 | 69,0 / 67,0 % |
| ancien | sol seul | jeu / entière | 187 / 303 | 2,09 / 1,88 | 1,02 / 1,04 | 65,2 / 62,1 % |
| ancien | scène complète | jeu / entière | 187 / 303 | 2,09 / 1,86 | 1,07 / 1,05 | 66,8 / 60,7 % |

LIS-3 (seuil 1,5) **non tenu** : 71 % des paires au lieu de toutes. C'est mieux que l'ancien rendu, mais **moins bien que la
maquette A2** (84 à 88 % avec falaise × 0,5) : les falaises éclaircies vers une luminance de 0,30 (finitions) contrastent
moins avec les sols sombres. Minimum 1,0 partout. COL-1 sur captures : 0 et 1 pixel de sol sec dans la gamme de l'eau sur
204 157 / 347 605 (ancien rendu : 0 et 34).

## 6. Captures (sans paramètre de rendu), regardées une à une

`<graine>-{jeu,entiere}.jpg` (s24, s19, s1), `gros-plans/<graine>-{enceinte-en-pente,lumiere}.jpg`.

- **Relief à 4,75 contre mes captures précédentes (3,8)** : différence modeste à l'œil. Les collines du fond (s24, s19)
  sont un peu plus marquées, les pentes du premier plan de s19 se lisent davantage (ombrage du toon sur le versant), le
  cratère de s1 un peu plus creux ; la tranche du plateau a la même allure. Rien ne flotte ni ne s'enfonce à vue.
- **Enceintes en pente** : les modules de mur de 2 tuiles choisis (palissade de s24 et s1, mur de pierre de s19) n'ont que
  0,02 à 0,027 d'écart d'élévation entre leurs tuiles (≈ 0,1 unité) : posés proprement, sans jour sous la base, mais la
  « pente » est à peine visible. Défaut vu : le long de la palissade de s24 et des poteaux de s1, des **liserés sombres en
  gradins** au sol (ombre et occlusion cuites au texel), déjà notés aux rapports précédents.
- **Lumières** : voir § 2.
- **Autres défauts vus** : rive nord du lac de s19 contre la falaise en dents de scie (préexistant) ; fossés de falaise du
  cratère de s1 discrets ; dans s1, trois voies de chemin parallèles dans le cratère (préexistant aux finitions).

## 7. Budgets (6 graines, `budget/budget.md`)

| | ancien rendu | défaut |
|---|---|---|
| Draw calls, vue de jeu | 21–33 | 22–34 (≤ 60) |
| Draw calls, vue entière | 28–35 | 29–36 |
| Triangles rendus, vue entière | 29 465–42 927 | 29 819–43 479 (surface de l'eau 346–552) |
| Programmes compilés | 14 | 16 |
| Cartes du plateau (JS) | – | 112–197 ms |
| Palette + axes des chemins | – | 7,4–12 ms |
| Surface de l'eau | – | 17–35 ms |
| Page prête (sonde, pas de 200 ms) | 1,3–3,0 s | 1,7–2,2 s |

Machine partagée et chargée : durées indicatives (les cartes mesuraient ≈ 25 ms au rapport A1).

## 8. Tests modifiés

- `board-shading.test.ts`, « une pose retirée : seul le rectangle sale est téléversé » : la pose retirée est maintenant
  choisie **sans lumière** et passée à `placementsChanged` (avant : la première pose, qui peut désormais être un feu) ;
  attentes inchangées (2 téléversements, octets du calcul complet), plus `uploads.light` = 0.
- Ajouté : témoin de la pose lumineuse (§ 2).
- Aucun autre ; 398 tests.

## 9. Codes de sortie

`npx tsc --noEmit` 0 ; `npx vitest run` 0 (28 fichiers, 398 tests) ; `npm run build` 0 ; `a1-shaders-reference.ts capture` 0,
`compare` 0 et 0 ; `rendu-finitions.ts final`, `budget` 0, 0 ; `a2-sol.ts lis` 0 ; `a3-eau.ts donnees` 0.

## Non vérifié

- Pose ou retrait d'une pièce lumineuse en jeu (seul le témoin NullEngine le couvre ; le joueur ne pose aujourd'hui que des
  bâtiments, pour lesquels la lumière est renvoyée par prudence).
- Rien sur téléviseur ; rien en mouvement.
- Enceinte sur une pente plus forte : les modules de 2 tuiles n'ont que 0,027 d'écart au plus sur ces 3 graines.
- Torches : aucune posée sur les cartes.
