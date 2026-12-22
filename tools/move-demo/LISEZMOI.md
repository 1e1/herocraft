# Maquette de déplacement du héros

> Rédigé par IA (Claude Code), le 22/12/2026. Maquette d'exploration, pas du code de production : le jeu garde son déplacement actuel (un pas toutes les 110 ms, sans interpolation). Rapport : `tools/probes/reports/explo-mouvement/rapport.md`.

Le héros suit le chemin de l'A* en continu, à une vitesse de base en tuiles par seconde, ralenti par le sol, le relief et les virages, avec accélération et freinage courts. Il est orienté vers sa marche et animé (Idle, marche, petite course, course), la cadence de l'animation étant asservie à la distance parcourue pour que le pied d'appui ne glisse pas.

## Fichiers

| Fichier | Rôle |
|---|---|
| `movement-model.ts` | modèle de déplacement, PUR (aucun moteur) ; paramètres nommés et valeurs proposées dans `DEFAULT_PARAMS` |
| `movement-model.test.ts`, `gait.test.ts` | témoins (lancés par `npx vitest run`) |
| `gait.ts` | choix de l'allure selon la vitesse et phase des cycles d'après la distance parcourue (pur) |
| `time-astar.ts` | chercheur local (même règle que le cœur) aux coûts `actuel`, `temps`, `tempsVirage` ; terrain du modèle lu sur la carte |
| `scenes.ts` | scènes scriptées des planches (ligne droite, virage serré, montée d'une marche, traversée d'un gué), trouvées par calcul |
| `retime.ts` | rejoue les scénarios de la maquette caméra avec le modèle |
| `gltf-data.ts` | lecture d'un GLB comme donnée et cinématique du squelette (sonde des animations) |
| `probe-animations.ts`, `probe-terrain.ts`, `probe-camera.ts` | sondes rejouables (voir plus bas) |
| `main.ts`, `index.html`, `vite.config.ts` | page de démonstration (vraie `DioramaScene`) |
| `capture.ts` | planches de 12 vignettes et essai du clic (Chromium headless) |
| `knight-anim.glb` | chevalier de maquette : Idle, Walking_A, Running_B, Running_A (471 376 octets) |

## Lancer la page

Depuis la racine du dépôt :

```
npx vite --config tools/move-demo/vite.config.ts
```

puis ouvrir `http://localhost:5178/` (port modifiable par la variable `MOVE_PORT`). Clic sur le terrain : le héros y va. Le bandeau affiche la vitesse instantanée, les facteurs appliqués (sol, relief, virage), le type de sol sous le héros, l'animation jouée et sa cadence.

## Paramètres d'URL

| Paramètre | Valeurs | Défaut |
|---|---|---|
| `v` | vitesse de base, tuiles/s | 4 |
| `virage` | `pivot` (cap plafonné, avance réduite pendant le virage), `penalite` (arrêt par tranche de 45°), `aucun` | `pivot` |
| `vrot` | `pivot` : vitesse de rotation maximale, °/s | 360 |
| `vmin` | `pivot` : facteur d'avance minimal pendant un virage | 0.2 |
| `pen` | `penalite` : secondes d'arrêt par tranche de 45° | 0.06 |
| `acc`, `frein` | durées d'accélération et de freinage, s | 0.25, 0.2 |
| `sol`, `relief` | `0` désactive le ralentissement | actifs |
| `anim` | `auto` (allure selon la vitesse), ou une allure imposée : `Walking_A`, `Running_B`, `Running_A` | `auto` |
| `seed`, `board` | graine, préréglage de plateau | `s1`, `large` |
| `zoom` | `moyen`, `proche`, `entier` (caméra fixe de la maquette caméra) | `moyen` |
| `scene` | `ligne`, `virage`, `montee`, `eau` : scène scriptée en boucle | absent = direct |
| `hud=0`, `aide=0` | masque le bandeau, l'aide | — |

Exemples :

- `?v=4` : la vitesse recommandée, clic pour se déplacer ;
- `?v=9.1` : la vitesse actuelle avec le même modèle (course jouée à ×2) ;
- `?scene=virage&zoom=proche` puis `&virage=penalite` : les deux formules de virage ;
- `?scene=eau&zoom=proche` puis `&sol=0` : le gué, avec et sans ralentissement ;
- `?scene=ligne&zoom=proche&anim=Walking_A` : la marche imposée à 4 t/s (cadence ×4,8 : on voit pourquoi la course est retenue).

## Rejouer les sondes et les planches

```
npx vite-node tools/move-demo/probe-animations.ts   # quelques secondes : animations.md / .json
npx vite-node tools/move-demo/probe-terrain.ts      # ~10 s : terrain.md / .json (sols, relief, chemins, temps de trajet)
npx vite-node tools/move-demo/probe-camera.ts       # plusieurs minutes : camera.md / .json (S2 et S4, fixe et continu)
npx vite-node tools/move-demo/capture.ts            # plusieurs minutes : planches, essai du clic, capture.json
```

Sorties dans `tools/probes/reports/explo-mouvement/`. `capture.ts` accepte `--scenes`, `--speeds` (défaut `4,9.1`), `--seed` (défaut `s1`, qui porte les quatre scènes), `--zoom` (défaut `proche`), `--out`, `--chrome <chemin>` (défaut : Chromium dans `/Applications`). Code de sortie 0 seulement si tout a réussi.

L'asset de maquette se reconstruit avec l'option ajoutée au constructeur du chevalier (sa sortie par défaut est inchangée) :

```
node tools/characters/build-knight.mjs tools/spikes/h0/.cache/adventurers/addons/kaykit_character_pack_adventures/Characters/gltf/Knight.glb tools/move-demo/knight-anim.glb --animations Idle,Walking_A,Running_B,Running_A
```
