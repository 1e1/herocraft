# Maquette de caméra « polaire »

> Rédigé par IA (Claude Code), le 22/12/2026. Maquette d'exploration, pas du code de production : l'application garde sa vue canonique fixe.

La caméra regarde le centre du plateau depuis l'extérieur. Deux réglages seulement : l'angle θ autour du centre (elle se place du côté de l'action) et la position ρ de la cible le long du rayon centre → action. Le centre du plateau et l'action tombent sur la même verticale de l'écran. Le mode `fixe` (pas de rotation, travelling libre) sert de témoin.

## Fichiers

| Fichier | Rôle |
|---|---|
| `polar-camera.ts` | contrôleur (pur, sans Babylon) et projection identique à l'`ArcRotateCamera` |
| `scenarios.ts` | scénarios S1 à S4 à pas fixe (1/30 s), A* local qui lit `map.width` / `map.height` |
| `occlusion-any.ts` | occultation pour une direction de caméra quelconque (pied : `shadowTiles` du cœur avec la direction du moment ; torse : rayon) |
| `simulate.ts` | rejeu d'un scénario et mesures |
| `mosaic.ts` | plateau agrandi artificiellement (mosaïque 2×2 en miroir) ; conservé pour mémoire, remplacé par le paramètre `board` depuis que le cœur génère d'autres tailles |
| `compare-boards.ts` | essai croisé caméra × plateaux du cœur → `comparatif.md`, `metrics-plateaux.json` |
| `probe.ts` | sonde des mesures → `tools/probes/reports/explo-camera/metrics.json` et `tableau.md` |
| `main.ts`, `index.html`, `vite.config.ts` | page de démonstration (vraie `DioramaScene`) |
| `capture.ts` | planches et captures (Chromium headless) |
| `polar-camera.test.ts` | témoins du contrôleur (lancés par `npx vitest run`) |

## Lancer la page en direct

Depuis la racine du dépôt :

```
npx vite --config tools/camera-demo/vite.config.ts
```

puis ouvrir `http://localhost:5177/?seed=s46` (port modifiable par la variable `CAM_PORT`).

- **En direct** (sans `scenario`) : flèches = un pas du héros actif (« haut » = s'éloigner de la caméra, quelle que soit son orientation), clic sur le terrain = chemin A* jusqu'à la tuile, Tab = héros actif suivant.
- **En lecture** (`scenario=S1`…`S4`) : rejeu déterministe, mêmes poses que la sonde. Espace = pause, Début = recommencer, ←/→ = ±1 s.
- **Dans les deux cas** : M = mode de rotation, Z = zoom, C = cadrage, P = point d'intérêt, `+`/`-` = zone morte, `[`/`]` = lissage, `,`/`.` = vitesse angulaire maximale, H = repères (mât rose au centre du plateau, anneau rose de la zone morte, boule jaune du point d'intérêt).

Le bandeau en haut à gauche affiche le mode, l'angle θ, la vitesse angulaire ω, le rayon, la taille d'une tuile à 1080p, l'état de la zone morte, et pour chaque héros s'il est dans le cadre et s'il est caché (pied ou torse) par une pièce de plus de 1,2.

## Paramètres d'URL

| Paramètre | Valeurs | Défaut |
|---|---|---|
| `seed` | graine | `s46` (la carte de s0…s99 qui porte le plus de variantes `.tall`) |
| `board` | préréglage de plateau du cœur : `actuel` (54×30), `actuelOuvert`, `large` (72×40), `carre` (64×64, objectif dans la salle centrale), `grandCarre` (80×80) | `actuel` |
| `scenario` | `S1` spawn → objectif ; `S2` passage au centre ; `S3` tour des salles ; `S4` quatre héros | absent = direct |
| `heros` | 1 à 4 (direct seulement) | 1 |
| `mode` | `fixe`, `continu`, `cran90`, `cran60`, `cran45` | `continu` |
| `zoom` | `entier`, `moyen`, `proche` | `moyen` |
| `cadrage` | `centre`, `tiers` (action au tiers bas) | `centre` |
| `poi` | `actif`, `meneur` (héros 1), `barycentre`, `bary-dezoom` (barycentre + dézoom pour garder tous les héros) | `actif` |
| `dz` | rayon de la zone morte, en tuiles | 4 |
| `lissage` | durée de l'amortissement critique, en secondes | 0.6 |
| `vmax` | vitesse angulaire maximale, en degrés par seconde | 90 |
| `hyst` | hystérésis des crans, en degrés | 10 |
| `low=1` | remplace toutes les variantes `.tall` par leur variante basse | — |
| `big=1` | mosaïque 2×2 en miroir (ancien banc d'essai, avant `board`) | — |
| `reperes=0` | masque les repères | — |
| `hud=0`, `aide=0` | masque le bandeau, l'aide | — |

Exemples : `?seed=s46&scenario=S2&mode=cran90`, `?seed=s46&scenario=S4&poi=bary-dezoom&zoom=proche`.

À ouvrir en direct pour juger à l'œil sur le téléviseur (même graine s1, à comparer deux à deux) :

- `?board=large&seed=s1&scenario=S2&mode=fixe` puis `&mode=continu&vmax=45` : passage au centre, travelling contre rotation ;
- `?board=carre&seed=s1&scenario=S4&mode=fixe&poi=bary-dezoom` puis `&mode=continu` : quatre héros sur le plateau carré ;
- `?board=carre&seed=s1&scenario=S1&mode=continu` : le héros finit dans la salle centrale, donc sur le point singulier ;
- `?board=large&seed=s1&heros=4&mode=fixe&poi=bary-dezoom` : direct, quatre héros, Tab et flèches ;
- `?board=grandCarre&seed=s1&scenario=S4&mode=fixe&zoom=entier` : le plateau entier, pour juger la lisibilité.

La zone morte (`dz`) reste en tuiles quel que soit le plateau : le disque où la caméra ne peut plus suivre vaut environ v / ω_max (5,7 tuiles à 90°/s), indépendamment de la taille du plateau. Les zooms `moyen` et `proche` gardent la même taille de tuile à l'écran sur tous les plateaux ; `entier` recule pour cadrer le plateau lu dans la carte.

## Rejouer les mesures et les captures

```
npx vite-node tools/camera-demo/probe.ts      # mesures, ~1 min : metrics.json, tableau.md
npx vite-node tools/camera-demo/capture.ts    # planches et captures, plusieurs minutes ; code de sortie 0 si tout a réussi
npx vite-node tools/camera-demo/compare-boards.ts            # essai croisé sur les plateaux (~2 min) : comparatif.md
npx vite-node tools/camera-demo/capture.ts --set plateaux    # planches large et carré, zooms, vues entières
```

`probe.ts` accepte `--board <préréglage>`. `capture.ts` accepte `--set plateaux`, `--boards large,carre`, `--only <morceau de nom>` (par exemple `--only planche-S2`), `--seed`, `--out` et `--chrome <chemin>` (défaut : Chromium dans `/Applications`). Les images intermédiaires restent dans un dossier temporaire ; les planches (12 images à intervalles réguliers, assemblées dans une page HTML que Chromium capture) et les captures 1920×1080 vont dans `tools/probes/reports/explo-camera/`.
