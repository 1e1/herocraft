# Plateau 72×40 et caméra de suivi dans le jeu réel — essai et mesures

> Rédigé par IA (Claude Code), le 22/12/2026, à la demande du propriétaire du dépôt. Non relu par un humain.
> Essai fait dans Chromium sans tête (rendu logiciel SwiftShader) : aucune mesure de fluidité ni d'images par seconde.

## Ce qui a été essayé

- Le jeu (`index.html`, `src/main.ts`) servi par Vite, piloté par le protocole de débogage de Chromium, fenêtre 1920×1080.
  Sonde rejouable : `npx vite-node tools/probes/integration-large-capture.ts` (sortie : `capture.json` et les trois captures).
- Graine par défaut du jeu (`zelda-heroquest-crater-42`), cataclysme tiré : cratère. Plateau 72×40.
- Étapes : chargement (8 s d'attente), touche V (vue de repérage), touche V (retour au suivi), clic gauche sur une tuile à
  10 tuiles du héros (vrai événement souris, chemin complet `pointerdown` → `pickGridCoordinates` → A* → `setInterval`), attente de
  la fin du trajet puis 4 s de glissement de caméra.

## Le clic déplace bien le héros

| | valeur |
|---|---|
| héros avant | (63, 28) |
| tuile visée | (63, 18), cliquée au point écran (1401, 372) |
| HUD après le clic | `0.30 ms (11 pas)` (0,50 ms au premier passage de la sonde) |
| héros après | (63, 18) |
| essais nécessaires | 1 |
| erreurs de la page | aucune |

## Ce que montrent les captures (regardées une à une)

### `defaut-chargement.jpg` — vue de suivi au chargement

- Zoom moyen (rayon 28, ≈ 46 px par tuile), angle canonique. Le héros (personnage en armure) est à droite de l'écran (x ≈ 1470 px),
  pas au centre : il est près du bord est du plateau (colonne 63 sur 72) et la cible est retenue vers l'intérieur
  (cible x = 17,4 au lieu de 28) pour ne pas montrer de vide à droite.
- On voit autour de lui le lac de lave figé violet du cratère, des pins, le campement palissadé à gauche, la place du village
  en haut à gauche (tour, étals), des stèles en haut au centre, de l'eau turquoise à droite.
- **Défauts** : le panneau lil-gui (330 px, en haut à droite) recouvre une partie du plateau juste à côté du héros ; quand le héros
  longe le bord est, il se retrouve contre le panneau. En haut à droite, une bande sombre de vide au-delà du bord nord ; en bas,
  la tranche avant du diorama et un coin de vide sombre (bas gauche) : la borne tolère 2 tuiles au milieu des bords, pas dans les coins
  de l'écran, où la perspective en montre davantage.

### `vue-entiere.jpg` — vue de repérage (touche V)

- Tout le plateau 72×40 est dans le cadre, centré (rayon 64,7, cible au centre), avec sa tranche avant et des marges sombres.
  Le héros est petit, à droite, au bord du lac turquoise. Les six salles se distinguent : village en haut, campement palissadé en bas
  au centre, cratère violet au centre-droit, ruines et stèles à gauche.
- **Défaut** : le panneau lil-gui recouvre le coin nord-est du plateau (une partie de la rivière turquoise et des bâtiments à droite).
  À cette taille, les pièces sont lisibles mais petites (≈ 20 px par tuile en 1080p, estimé : 46 × 28 / 64,7).

### `defaut-apres-clic.jpg` — vue de suivi après le déplacement

- Le héros est arrivé 10 tuiles plus au nord (63, 18) ; le ruban de chemin turquoise part de ses pieds vers le bas de l'écran.
  La caméra a glissé vers le nord (cible z de −9 à −2 : le héros, en z = +1, reste à 3 tuiles, la zone morte), sans rotation ;
  le haut du plateau (tour, murets, stèles) est maintenant visible, avec une bande de vide sombre au-dessus.
- Même position horizontale du héros, contre le panneau lil-gui (même défaut qu'au chargement).

## Draw calls mesurés dans le navigateur (`SceneInstrumentation`)

| moment | draw calls | maillages actifs |
|---|---|---|
| vue de suivi, après retour de la vue entière | 29 | 31 |
| vue de repérage | 32 | 34 |
| vue de suivi après le clic | 27 | 29 |

La toute première lecture (12 207 puis 13 292 selon le passage) n'a pas de sens : le compteur est créé à cet appel et n'a pas encore vu une image complète.

## Mesures sous Node, 30 graines (s0…s29)

Voir `mesures.md` / `mesures.json` (sonde `tools/probes/integration-large-measure.ts`).

| mesure | min | moyenne | p95 | max | budget |
|---|---|---|---|---|---|
| temps de génération (ms, machine partagée chargée) | 270 | 383 | 507 | 542 | – |
| triangles du terrain (terrasses) | 7 558 | 7 866 | 8 144 | 8 210 | 10 000 |
| triangles kit + semis | 16 597 | 25 941 | 36 352 | 37 165 | 45 000 |
| maillages sources du kit | 23 | 28 | 31 | 32 | – |
| draw calls estimés (terrain + sources + 2 gabarits) | 26 | 31 | 34 | 35 | 60 |

## Non vérifié

- Confort du suivi en mouvement sur un vrai écran (seules trois images fixes ont été prises), fluidité, images par seconde.
- Une seule graine dans le navigateur ; un seul clic.
- Les coins de l'écran : la borne ne regarde que le milieu des bords.
