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
| `mosaic.ts` | plateau agrandi artificiellement (mosaïque 2×2 en miroir, 108×60) |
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
| `big=1` | plateau agrandi 2×2 en miroir (108×60 pour une carte 54×30) | — |
| `reperes=0` | masque les repères | — |
| `hud=0`, `aide=0` | masque le bandeau, l'aide | — |

Exemples : `?seed=s46&scenario=S2&mode=cran90`, `?seed=s46&scenario=S4&poi=bary-dezoom&zoom=proche`, `?seed=s1&big=1&scenario=S3`.

## Rejouer les mesures et les captures

```
npx vite-node tools/camera-demo/probe.ts      # mesures, ~1 min : metrics.json, tableau.md
npx vite-node tools/camera-demo/capture.ts    # planches et captures, plusieurs minutes ; code de sortie 0 si tout a réussi
```

`capture.ts` accepte `--only <morceau de nom>` (par exemple `--only planche-S2`), `--seed`, `--out` et `--chrome <chemin>` (défaut : Chromium dans `/Applications`). Les images intermédiaires restent dans un dossier temporaire ; les planches (12 images à intervalles réguliers, assemblées dans une page HTML que Chromium capture) et les captures 1920×1080 vont dans `tools/probes/reports/explo-camera/`.
