# Maquette de déplacement du héros

> Rédigé par IA (Claude Code), le 22/12/2026. Maquette d'exploration. Le modèle et les allures en sont sortis pour entrer dans le jeu (`src/core/movement/`, `[SPEC-MOV-001]`, vitesse de base 3,2 t/s) ; la maquette importe désormais ces modules du cœur et charge le personnage du jeu. Études : `tools/probes/reports/explo-mouvement/rapport.md` (vitesse) et `tools/probes/reports/integration-mouvement/rapport.md` (intégration).

Le héros suit le chemin de l'A* en continu, à une vitesse de base en tuiles par seconde, ralenti par le sol, le relief et les virages, avec accélération et freinage courts. Il est orienté vers sa marche et animé (Idle, marche, petite course, course), la cadence de l'animation étant asservie à la distance parcourue pour que le pied d'appui ne glisse pas.

## Fichiers

| Fichier | Rôle |
|---|---|
| `src/core/movement/movement-model.ts` | modèle de déplacement du jeu (pur) ; paramètres dans `DEFAULT_PARAMS` (témoins : `src/core/__tests__/movement-model.test.ts`) |
| `src/core/movement/gait.ts` | allures du jeu (Idle, Running_B, Running_A), phase par la distance (témoins : `src/core/__tests__/gait.test.ts`) |
| `time-astar.ts` | chercheur local (même règle que le cœur) aux coûts `actuel`, `temps`, `tempsVirage` ; terrain du modèle lu sur la carte |
| `scenes.ts` | scènes scriptées des planches (ligne droite, virage serré, montée d'une marche, traversée d'un gué), trouvées par calcul |
| `retime.ts` | rejoue les scénarios de la maquette caméra avec le modèle |
| `gltf-data.ts` | lecture d'un GLB comme donnée et cinématique du squelette (sonde des animations) |
| `probe-animations.ts`, `probe-terrain.ts`, `probe-camera.ts` | sondes rejouables (voir plus bas) |
| `main.ts`, `index.html`, `vite.config.ts` | page de démonstration (vraie `DioramaScene`) |
| `capture.ts` | planches de 12 vignettes et essai du clic (Chromium headless) |

## Lancer la page

Depuis la racine du dépôt :

```
npx vite --config tools/move-demo/vite.config.ts
```

puis ouvrir `http://localhost:5178/` (port modifiable par la variable `MOVE_PORT`). Clic sur le terrain : le héros y va. Le bandeau affiche la vitesse instantanée, les facteurs appliqués (sol, relief, virage), le type de sol sous le héros, l'animation jouée et sa cadence.

## Paramètres d'URL

| Paramètre | Valeurs | Défaut |
|---|---|---|
| `v` | vitesse de base, tuiles/s | 3,2 (`HERO_BASE_SPEED`) |
| `virage` | `pivot` (cap plafonné, avance réduite pendant le virage), `penalite` (arrêt par tranche de 45°), `aucun` | `pivot` |
| `vrot` | `pivot` : vitesse de rotation maximale, °/s | 360 |
| `vmin` | `pivot` : facteur d'avance minimal pendant un virage | 0.2 |
| `pen` | `penalite` : secondes d'arrêt par tranche de 45° | 0.06 |
| `acc`, `frein` | durées d'accélération et de freinage, s | 0.25, 0.2 |
| `sol`, `relief` | `0` désactive le ralentissement | actifs |
| `anim` | `auto` (allure selon la vitesse), ou une allure imposée de l'asset du jeu : `Running_B`, `Running_A` | `auto` |
| `seed`, `board` | graine, préréglage de plateau | `s1`, `large` |
| `zoom` | `moyen`, `proche`, `entier` (caméra fixe de la maquette caméra) | `moyen` |
| `scene` | `ligne`, `virage`, `montee`, `eau` : scène scriptée en boucle | absent = direct |
| `hud=0`, `aide=0` | masque le bandeau, l'aide | — |

Exemples :

- `?v=3.2` : la vitesse du jeu, clic pour se déplacer ;
- `?scene=ligne&zoom=proche&v=3.2&anim=Running_B` puis `&anim=Running_A` : les deux allures possibles à 3,2 t/s ;
- `?v=9.1` : l'ancienne vitesse avec le même modèle ;
- `?scene=virage&zoom=proche` puis `&virage=penalite` : les deux formules de virage ;
- `?scene=eau&zoom=proche` puis `&sol=0` : le gué, avec et sans ralentissement ;

## Rejouer les sondes et les planches

```
npx vite-node tools/move-demo/probe-animations.ts   # quelques secondes : animations.md / .json
npx vite-node tools/move-demo/probe-terrain.ts      # ~10 s : terrain.md / .json (sols, relief, chemins, temps de trajet)
npx vite-node tools/move-demo/probe-camera.ts       # plusieurs minutes : camera.md / .json (S2 et S4, fixe et continu)
npx vite-node tools/move-demo/capture.ts            # plusieurs minutes : planches, essai du clic, capture.json
npx vite-node tools/move-demo/capture.ts --speeds 3.2 --scenes ligne,virage --anim Running_B --sans-clic --out tools/probes/reports/integration-mouvement/choix-allure
```

Sorties dans `tools/probes/reports/explo-mouvement/`. `capture.ts` accepte `--scenes`, `--speeds` (défaut `4,9.1`), `--anim` (allure imposée), `--sans-clic`, `--seed` (défaut `s1`, qui porte les quatre scènes), `--zoom` (défaut `proche`), `--out`, `--chrome <chemin>` (défaut : Chromium dans `/Applications`). Code de sortie 0 seulement si tout a réussi.

Le personnage est l'asset du jeu, `public/characters/knight.glb`, produit par `node tools/characters/build-knight.mjs`. L'ancien asset de maquette, avec la marche, se reconstruit au besoin :

```
node tools/characters/build-knight.mjs tools/spikes/h0/.cache/adventurers/addons/kaykit_character_pack_adventures/Characters/gltf/Knight.glb <sortie.glb> --animations Idle,Walking_A,Running_B,Running_A
```
