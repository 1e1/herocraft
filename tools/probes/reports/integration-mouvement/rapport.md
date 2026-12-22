# Intégration du déplacement animé du héros

> Rédigé par IA (Claude Code), le 22/12/2026. Décisions du propriétaire : vitesse de base de 3,2 tuiles/s, intégration immédiate du modèle de vitesse, du mouvement continu, de l'orientation, du repos et de la course. Règles : `[SPEC-MOV-001]`, `[SPEC-MAP-003]` et `[SPEC-NAV-003]` dans `SPECS.md`. Étude préalable : `tools/probes/reports/explo-mouvement/rapport.md`.

## Ce qui change dans le jeu

- Le héros n'avance plus d'une tuile toutes les 110 ms. Il suit en continu le chemin de l'A* à 3,2 t/s (`HERO_BASE_SPEED`). Le sol, le relief et les virages le ralentissent (formule « pivot »), il accélère au départ et freine à l'arrivée, et une diagonale vaut √2.
- Il est tourné vers sa marche, joue la course asservie à la distance parcourue, et revient au repos par un fondu d'environ 0,3 s.
- Sa hauteur est adoucie sur les marches de terrasse. En montée, il gravit la marche sur la fin du pas. En descente, il reste sur la marche tant que son pied arrière peut s'y poser.
- Un clic pendant un déplacement replanifie depuis la prochaine ancre du chemin en cours. Le héros finit son pas sans s'arrêter ni se téléporter, puis tourne à 360°/s au plus.
- `heroPos` reste la position logique : c'est la dernière ancre entière atteinte, et le chemin suivant part de là.

## Allure à 3,2 t/s : `Running_A` ralentie, pas `Running_B` accélérée

3,2 t/s tombe entre la petite course `Running_B` (2,39 t/s naturels) et la course `Running_A` (4,59 t/s). J'ai mesuré le glissement du pied d'appui dans la maquette, sur les os animés à 60 Hz (`choix-allure/`) :

| à 3,2 t/s | cadence | ligne droite, médiane (90e centile) | virage serré, médiane (90e centile) |
|---|---|---|---|
| `Running_B` accélérée | ×1,34 | 0,45 (1,09) t/s | 0,48 (1,32) t/s |
| `Running_A` ralentie | ×0,70 | **0,11 (0,38) t/s** | **0,20** (2,41) t/s |
| `Running_B` à sa vitesse naturelle (contrôle) | ×1,00 | 0,35 (0,59) t/s | – |

**Choix retenu : `Running_A`.** Son pied d'appui reste planté, alors que celui de `Running_B` glisse déjà de 0,35 t/s à sa propre vitesse naturelle : son cycle traîne le pied au sol.

Le défaut de `Running_A` est une cadence lente (cycle de 1,14 s). Sur les planches, elle donne une course penchée, en appui bref ; `Running_B` montre une petite course plus droite, aux jambes plus visibles. La différence de cadence ne se voit pas sur des images fixes.

`Running_B` est gardée sous 2,2 t/s, là où `Running_A` serait un ralenti de cinéma (×0,35) : gué (1,6 t/s), roseaux (1,44), marche gravie (1,64). La sélection se fait sur une vitesse lissée à 0,3 s, pour qu'une marche gravie, brève, ne fasse pas basculer course, petite course, puis course. Le principe « une seule allure à la fois, fondu court » est gardé. La marche n'est pas embarquée.

## Personnage, asset, caméra

- **`hero-character.ts`** garde et expose `Idle`, `Running_B` et `Running_A` (`groups`, `animate`). Les deux pièges de Babylon sont évités : les groupes sont mis en pause au lieu de recevoir `speedRatio = 0`, et un groupe de poids nul n'est jamais posé par `goToFrame`. Le héros reste un seul maillage, avec un seul sous-maillage et un matériau simple ; un nouveau témoin le vérifie, en mouvement comme au repos.
- **`public/characters/knight.glb`** pèse 427 912 octets contre 341 072 auparavant (+86 840, +25 %). Il est régénéré par `node tools/characters/build-knight.mjs`, dont la liste par défaut est désormais `Idle,Running_B,Running_A`. `CREDITS.md` est à jour. L'asset de maquette `tools/move-demo/knight-anim.glb` est supprimé : la maquette charge celui du jeu.
- **Draw calls en vue de suivi** : 29 au repos, comme avant le travail (`camera().drawCalls`, mesure de l'image précédente ; la première lecture du compteur, 13 270, précède sa création et n'est pas une mesure). En mouvement, on compte 28 à 30 selon les pièces qui entrent dans le cadre ou en sortent.
- **Caméra de suivi** : réglages inchangés. Le déplacement est calculé dans la même image, avant elle (`insertFirst`), donc sans une image de retard. Sur les quatre trajets, le héros n'est jamais sorti du cadre. Il s'écarte jusqu'à 578 px du centre de l'écran quand la cible est bornée près du bord est du plateau, comme le prévoit la borne de vide ; en plein plateau (second clic), l'écart reste sous 222 px. Aucune mesure ne justifiait de retouche.

## Essai dans le jeu réel (`tools/probes/integration-mouvement-capture.ts`, Chromium sans tête)

Graine `zelda-heroquest-crater-42`, plateau 72×40, de vrais clics sur le canvas. Le panneau lil-gui est masqué par CSS pendant les captures, et seulement pour elles. Chaque planche montre 12 captures prises à intervalles réguliers pendant le trajet, recadrées autour du héros (480×270). « pied » désigne la hauteur du pied le plus bas au-dessus du sol, en unités monde ; au repos, elle vaut 0,03.

| scène | résultat | continuité (\|Δposition\| − Δdistance, max) | pied le plus bas (min / max) |
|---|---|---|---|
| clic simple, ligne droite de 9 tuiles | arrivé sur la cible (63, 19) | 0 | −0,007 / 0,28 |
| demi-tour (retour au départ) | arrivé sur (63, 28) | 0 | −0,013 / 0,28 |
| montée d'une marche (+0,475) | arrivé sur (54, 28) | 0 | −0,019 / **0,68** |
| second clic en route | arrivé sur la seconde cible (57, 22) | 0 | **−0,24** / **0,76** |

Ce que je vois sur les planches :

- **`planche-ligne`** : au départ, le héros fait face à la caméra au repos. Il pivote (cap 84° puis 312°, puis 270°) en démarrant, puis court droit en s'éloignant ; on le voit de dos, cape rouge et bouclier à gauche. La caméra le garde au même endroit de l'écran. À l'arrivée, il s'arrête face au nord et passe au repos. Les jambes sont presque entièrement cachées par la cape.
- **`planche-demi-tour`** : il part dos à la caméra, pivote sur place (cap 138° à 1,6 t/s pendant le pivot), puis court vers la caméra, de face, épée à droite et bouclier à gauche. Le pivot se fait sur deux vignettes, sans saut d'orientation.
- **`planche-montee`** : il court vers l'ouest, bouclier vers la caméra. Au pied de la marche, il ralentit à 1,64 t/s (relief 0,51) sur une tuile, puis repart à 3,2. On ne voit ni saut de hauteur, ni enfoncement, ni changement d'allure à la marche (course pure). Le ruban du chemin, lui, montre la marche par un décroché.
- **`planche-second-clic`** : il court vers l'ouest à 3,2 t/s. Au second clic, la prochaine ancre est (52, 28) et la vitesse est encore de 3,2 t/s juste après. Le héros finit son pas jusqu'à (52, 28), freine (0,75 t/s, virage 0,21) en tournant, puis repart au nord-est. Les ancres atteintes ensuite sont 52,28 → 53,27 → 53,26 → 54,25 → 54,24. Il n'y a ni téléportation, ni demi-tour instantané. Sur le trajet en zigzag de la grille, son cap oscille d'environ ±30° (297°, 283°, 314°, 270°, 334°, 350°) : c'est visible.
- **`vue-suivi`** : au repos, la vue de suivi montre le héros face à la caméra, en pose de repos.

**Défauts relevés :**

1. **Flottement au coin d'une marche en biais** (0,68 en montée, 0,76 en second clic). Quand une seule des 4 tuiles de l'empreinte est haute, le héros est posé sur elle (`footprintBaseY`, règle du cœur) alors que ses pieds sont au-dessus des tuiles basses. Ce n'est pas la rampe corrigée : sur la montée franche des tests (les deux rangées montent au même endroit), la cote ne bouge qu'à la fin du pas. Corriger ce cas demande une cinématique inverse des pieds, ou une autre règle de pose que le maximum des 4 tuiles. Je l'ai noté comme limite connue dans `[SPEC-MOV-001]`.
2. **Le flottement existe aussi au repos.** À l'arrivée du second clic, le pied le plus bas est à 0,50 au-dessus du sol, pour la même raison. C'était déjà le cas avant ce travail.
3. **Enfoncement de 0,24 sur une seule capture**, en diagonale près d'une marche (53,42 ; 25,58). La règle « pied arrière » n'est vérifiée par témoin que pour les descentes franches dans l'axe.
4. **Le cap oscille d'environ ±30° sur les chemins en zigzag** de la grille. La corde de 1,2 tuile ne lisse pas tout.
5. **Le ruban du chemin reste affiché après l'arrivée** (comportement antérieur, non touché).

## Fichiers changés

| fichier | changement |
|---|---|
| `src/core/movement/movement-model.ts` | promu de la maquette : `HERO_BASE_SPEED` = 3,2, vitesse initiale (replanification), freinage avant un sommet de plus de 90° (demi-tour sans recul) |
| `src/core/movement/gait.ts` | allures du jeu (`Running_B` sous 2,2 t/s, `Running_A` au-dessus), `HERO_ANIMATIONS`, `GaitBlender` (fondus de 0,1 s de constante de temps, vitesse de choix lissée à 0,3 s) |
| `src/core/movement/hero-motion.ts` (nouveau) | déplacement image par image, ancre logique, `nextAnchor`, replanification sans arrêt |
| `src/core/movement/terrain.ts` (nouveau) | `terrainOf` (sorti de la maquette), `heroBaseY` (cote adoucie, sens de marche) |
| `src/main.ts` | `setInterval` remplacé par `HeroMotion` dans `onBeforeRenderObservable` (avant la caméra) ; clic en route ; accès de sonde en lecture seule `motion`, `terrain`, `feet` |
| `src/renderer/props-mesh.ts` | `placeHero` (ancre fractionnaire, cap, `heroBaseY`), `animateHero`, `resetHeroAnimation` ; `renderHeroPawn` délègue à `placeHero` |
| `src/renderer/hero-character.ts` | animations gardées et pilotées (`groups`, `animate`), deux pièges de Babylon évités |
| `public/characters/knight.glb`, `tools/characters/build-knight.mjs`, `CREDITS.md` | asset avec `Idle`, `Running_B`, `Running_A` |
| `SPECS.md` | `[SPEC-MOV-001]` (nouveau), `[SPEC-MAP-003]` (animations), `[SPEC-NAV-003]` (texte aligné sur +2,5·Δh, limites connues) |
| `tools/move-demo/*` | importe les modules du cœur et charge l'asset du jeu ; `capture.ts` accepte `--anim` et `--sans-clic` ; `knight-anim.glb`, `movement-model.ts`, `gait.ts` et leurs tests retirés (déplacés dans le cœur) |
| `tools/probes/integration-mouvement-capture.ts` (nouveau) | cet essai |

## Tests

- `src/core/__tests__/movement-model.test.ts` est déplacé depuis la maquette. Ses assertions sont inchangées, mais `P()` fixe maintenant `baseSpeed: 4` : elles étaient écrites pour la vitesse par défaut de la maquette (4 t/s) et le défaut est passé à 3,2. Deux tests sont ajoutés : la vitesse du jeu vaut 3,2, et la replanification ne repart pas de l'arrêt.
- `src/core/__tests__/gait.test.ts` est déplacé et **réécrit**. Les anciennes assertions portaient sur la table de la maquette (marche `Walking_A`, `Running_A` pure à 4 t/s, fondu à la moyenne géométrique), qui n'existe plus dans le jeu. Les nouvelles vérifient la table du jeu, l'absence de marche, une seule allure hors des bandes de fondu, les fondus dans le temps, et la tenue de l'allure sur un ralentissement bref.
- `src/core/__tests__/hero-motion.test.ts` est nouveau : continuité, ancre logique, second clic, cote aux ancres entières, montée et descente. J'ai vérifié que le test de descente échoue avec l'ancienne règle symétrique.
- `src/renderer/__tests__/hero-character.test.ts` gagne quatre tests (animations gardées ; un maillage, un sous-maillage, un matériau ; pas de NaN ; phase reproductible). Aucun test existant n'est modifié.

## Rejouer

```
npx vitest run
npx vite-node tools/probes/integration-mouvement-capture.ts     # quelques minutes ; code 0 si les quatre scènes passent
npx vite-node tools/move-demo/capture.ts --speeds 3.2 --scenes ligne,virage --anim Running_A --sans-clic --out tools/probes/reports/integration-mouvement/choix-allure
```

## Non vérifié

- Le ressenti en mouvement (cadence de la course à ×0,70, fondus, pivot) n'a été jugé que sur des images fixes, jamais sur le téléviseur.
- Le glissement du pied dans le jeu lui-même n'a pas été mesuré, seulement dans la maquette, qui utilise les mêmes modules et le même asset. Dans le jeu, j'ai mesuré la hauteur du pied, pas son glissement.
- Le gué et les roseaux (allure `Running_B`) n'ont pas été joués dans le jeu réel : aucun gué à l'écran près du héros sur cette graine.
- La replanification a été essayée sur un seul cas réel, un virage de plus de 90° en pleine course. Les clics répétés très rapprochés n'ont pas été essayés.
- Le jeu à faible fréquence d'image (pas de temps borné à 0,1 s) n'a été vu que sous SwiftShader.
- Le passage au mode organique (terrasses désactivées) en cours de route est seulement couvert par les témoins de `heroBaseY`.
