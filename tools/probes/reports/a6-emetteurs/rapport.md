# Sonde A6 — émetteurs sonores, politique de voix, pas selon le sol

> Rejouable : `npx vite-node tools/probes/a6-emetteurs.ts --n 200`. Cœur pur sous Node ; graines s0…s199, secteur (0, 0), carte par défaut (72×40, relief continu, lacs, `GEN_VERSION` 9), état d'atmosphère dérivé de chaque carte (pluie 40, clair 89, nuageux 17, neige 21, brume 22, orage 11). Rien n'a été écouté : ces chiffres disent combien de sources se disputent les voix, pas si le résultat sonne bien.

## Invariants

| témoin | résultat |
|---|---|
| SND-1 : références valides (`checkEmitters`) | vert |
| SND-1 : liste identique au second calcul | vert |
| SND-2 : trajet, 8 voix, rayons ×1 (`checkVoiceFrame` à chaque mise à jour) | vert ; voix au plus 8 |
| SND-2 : trajet, 16 voix, rayons ×1 (`checkVoiceFrame` à chaque mise à jour) | vert ; voix au plus 16 |
| SND-2 : trajet, 32 voix, rayons ×1 (`checkVoiceFrame` à chaque mise à jour) | vert ; voix au plus 19 |
| SND-2 : trajet, 8 voix, rayons ×1, sans hystérésis ni durée minimale (`checkVoiceFrame` à chaque mise à jour) | vert ; voix au plus 8 |
| SND-2 : trajet, 16 voix, rayons ×1, sans hystérésis ni durée minimale (`checkVoiceFrame` à chaque mise à jour) | vert ; voix au plus 16 |
| SND-2 : trajet, 8 voix, rayons ×1, ambiance empruntant les places du jeu (`checkVoiceFrame` à chaque mise à jour) | vert ; voix au plus 8 |
| SND-2 : trajet, 16 voix, rayons ×1, ambiance empruntant les places du jeu (`checkVoiceFrame` à chaque mise à jour) | vert ; voix au plus 16 |
| SND-2 : trajet, 8 voix, rayons ×2 (`checkVoiceFrame` à chaque mise à jour) | vert ; voix au plus 8 |
| SND-2 : trajet, 16 voix, rayons ×2 (`checkVoiceFrame` à chaque mise à jour) | vert ; voix au plus 16 |
| SND-2 : trajet, 32 voix, rayons ×2 (`checkVoiceFrame` à chaque mise à jour) | vert ; voix au plus 26 |
| SND-2 : trajet, 8 voix, rayons ×2, sans hystérésis ni durée minimale (`checkVoiceFrame` à chaque mise à jour) | vert ; voix au plus 8 |
| SND-2 : trajet, 16 voix, rayons ×2, sans hystérésis ni durée minimale (`checkVoiceFrame` à chaque mise à jour) | vert ; voix au plus 16 |
| SND-2 : trajet, 8 voix, rayons ×2, ambiance empruntant les places du jeu (`checkVoiceFrame` à chaque mise à jour) | vert ; voix au plus 8 |
| SND-2 : trajet, 16 voix, rayons ×2, ambiance empruntant les places du jeu (`checkVoiceFrame` à chaque mise à jour) | vert ; voix au plus 16 |
| NAV-1 : tuiles, poses, occupation, réservations inchangées | vert |

## Émetteurs par carte

« Brut » : tuiles et poses qui sonnent (une tuile de rivière, un arbre de bosquet, une tuile de lisière, une pose de feu…) ; « regroupé » : émetteurs rendus par `mapEmitters`, donc voix possibles.

| grandeur | moyenne | médiane | p95 | max |
|---|---:|---:|---:|---:|
| sources brutes localisées | 390,4 | 384 | 493 | 590 |
| émetteurs localisés après regroupement (boucles et ponctuels) | 41,7 | 42 | 51 | 57 |
| lits globaux (biomes, vent, pluie) | 3,3 | 3 | 4 | 4 |
| total des émetteurs | 45,0 | 45 | 54 | 60 |

| genre | couche | priorité | rayon (tuiles) | brut : moy. | brut : max | regroupé : moy. | regroupé : p95 | regroupé : max | cartes sans |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| bed | bed | 10 | global | — | — | 2,0 | 2 | 2 | 0 % |
| wind | bed | 9 | global | — | — | 1 | 1 | 1 | 0 % |
| rain | bed | 9 | global | — | — | 0,3 | 1 | 1 | 75 % |
| cataclysm | loop | 8 | 16 | 0,9 | 1 | 0,9 | 1 | 1 | 11 % |
| rapids | loop | 8 | 12 | 1,3 | 5 | 1,0 | 2 | 3 | 24 % |
| fire | loop | 7 | 9 | 1,9 | 2 | 1,9 | 2 | 2 | 1 % |
| lava | loop | 7 | 10 | 4,5 | 33 | 0,8 | 2 | 2 | 47 % |
| river | loop | 6 | 9 | 28,8 | 86 | 3,1 | 5 | 8 | 0 % |
| mouth | loop | 6 | 9 | 0,7 | 2 | 0,7 | 2 | 2 | 43 % |
| brazier | loop | 5 | 6 | 0,8 | 4 | 0,8 | 4 | 4 | 77 % |
| lake | loop | 5 | 8 | 95,6 | 181 | 2,2 | 3 | 3 | 1 % |
| grove | scatter | 0 | 12 | 37,8 | 82 | 4,3 | 7 | 9 | 0 % |
| torch | loop | 4 | 5 | 0 | 0 | 0 | 0 | 0 | 100 % |
| leaves | loop | 3 | 7 | 188,8 | 329 | 6,8 | 9 | 11 | 0 % |
| well | loop | 3 | 5 | 0,5 | 1 | 0,5 | 1 | 1 | 50 % |
| shrine | loop | 3 | 6 | 7,3 | 9 | 4,9 | 7 | 8 | 0 % |
| reeds | loop | 2 | 5 | 12,9 | 25 | 7,5 | 12 | 13 | 0 % |
| cloth | loop | 2 | 6 | 5,5 | 11 | 3,8 | 6 | 7 | 0 % |
| lantern | loop | 1 | 4 | 2,9 | 6 | 2,6 | 4 | 5 | 20 % |

Comparaison avec la mesure du plan (54×30, sans lacs, regroupement glouton de rayon 3) : 34,6 sources ponctuelles en moyenne, 60 au plus. Ici le regroupement suit les objets (une voix par tronçon de rivière de 12 tuiles, par lac, par nappe de lave, par roselière, par bosquet, par lisière, par groupe de pièces) et le vent est un lit.

## Trajet type : départ → objectif → sortie est

Écoute = centre du héros (la cible de la caméra le suit), mise à jour toutes les 0,1 s ; ponctuels tirés dans le flux d'ambiance ; pas du héros à la cadence de son allure ; bruitages de jeu simulés (un de 0,6 s toutes les 3 s, et 4 simultanés à t = 10 s). Durée du trajet : 24,5 | 23,7 | 40,2 | 47 s (moy. | méd. | p95 | max).

« Audibles » : demandes d'ambiance de gain ≥ 0,02 à l'écoute. « Coupées » : audibles sans voix, moyenne sur le temps ; « gain perdu » : part du gain audible sans voix. « Bascules » : démarrages et sorties de voix de lits et de boucles par minute (les ponctuels, qui démarrent et s'arrêtent par nature, n'y sont pas), entrées et sorties de portée comprises. « Pompage » : celles que décide la politique alors que la source reste audible (éviction d'une source audible, retour d'une source évincée). Rayons ×2 : `radiusScale: 2`, l'écoute porte deux fois plus loin (la vue de jeu fait environ 40 × 23 tuiles).

| variante | audibles (moy.) | coupées : moy. | coupées : p95 | gain perdu : moy. | bascules/min : moy. | pompage/min : moy. | pompage/min : p95 | voix au plus | bruitages sans voix immédiate |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 8 voix, rayons ×1 | 5,6 | 24,2 % | 41,8 % | 13,9 % | 29,1 | 3,5 | 9,8 | 8 | 0 / 2425 |
| 16 voix, rayons ×1 | 5,6 | 1,1 % | 4,7 % | 0,5 % | 71,2 | 3,9 | 18,0 | 16 | 0 / 2425 |
| 32 voix, rayons ×1 | 5,6 | 0,0 % | 0,0 % | 0,0 % | 70,3 | 0 | 0 | 19 | 0 / 2425 |
| 8 voix, rayons ×1, sans hystérésis ni durée minimale | 5,6 | 24,2 % | 41,8 % | 13,8 % | 29,7 | 4,1 | 13,3 | 8 | 0 / 2425 |
| 16 voix, rayons ×1, sans hystérésis ni durée minimale | 5,6 | 1,1 % | 4,7 % | 0,4 % | 71,5 | 4,3 | 19,3 | 16 | 0 / 2425 |
| 8 voix, rayons ×1, ambiance empruntant les places du jeu | 5,6 | 3,9 % | 11,5 % | 1,8 % | 100,7 | 37,5 | 93,6 | 8 | 0 / 2425 |
| 16 voix, rayons ×1, ambiance empruntant les places du jeu | 5,6 | 0,0 % | 0,0 % | 0,0 % | 70,3 | 0,1 | 0 | 16 | 0 / 2425 |
| 8 voix, rayons ×2 | 10,3 | 57,3 % | 69,0 % | 39,5 % | 17,8 | 2,2 | 8,9 | 8 | 0 / 2425 |
| 16 voix, rayons ×2 | 10,3 | 21,3 % | 39,0 % | 10,4 % | 86,5 | 17,9 | 35,0 | 16 | 0 / 2425 |
| 32 voix, rayons ×2 | 10,3 | 0,1 % | 0,6 % | 0,0 % | 114,7 | 0,9 | 7,0 | 26 | 0 / 2425 |
| 8 voix, rayons ×2, sans hystérésis ni durée minimale | 10,3 | 57,3 % | 69,0 % | 39,5 % | 18,4 | 2,7 | 12,4 | 8 | 0 / 2425 |
| 16 voix, rayons ×2, sans hystérésis ni durée minimale | 10,3 | 21,3 % | 39,0 % | 10,3 % | 88,7 | 20,2 | 39,7 | 16 | 0 / 2425 |
| 8 voix, rayons ×2, ambiance empruntant les places du jeu | 10,3 | 29,4 % | 46,9 % | 16,1 % | 231,3 | 170,5 | 215,8 | 8 | 0 / 2425 |
| 16 voix, rayons ×2, ambiance empruntant les places du jeu | 10,3 | 1,3 % | 5,6 % | 0,6 % | 130,5 | 20,1 | 79,8 | 16 | 0 / 2425 |

## Matières sous les pas

| matière | banque | tuiles du squelette | pas réels du trajet type |
|---|---|---:|---:|
| grass | `step.grass` | 23,6 % | 24,5 % |
| dirt | `step.dirt` | 53,7 % | 57,9 % |
| leaves | `step.leaves` | 1,0 % | 1,0 % |
| stone | `step.stone` | 5,1 % | 2,4 % |
| paving | `step.stone` | 6,6 % | 5,1 % |
| gravel | `step.gravel` | 1,5 % | 0,6 % |
| mud | `step.mud` | 0,0 % | 0,0 % |
| cinder | `step.cinder` | 2,7 % | 2,7 % |
| glass | `step.glass` | 4,5 % | 4,7 % |
| ford | `step.splash` | 1,4 % | 1,3 % |
| wood | `step.wood` | 0,0 % | 0,0 % |

Banques par ordre de fréquence (squelette) : `step.dirt` 53,7 %, `step.grass` 23,6 %, `step.stone` 11,7 %, `step.glass` 4,5 %, `step.cinder` 2,7 %, `step.gravel` 1,5 %, `step.splash` 1,4 %, `step.leaves` 1,0 %.
Banques par ordre de fréquence (pas réels, 8940 pas) : `step.dirt` 57,9 %, `step.grass` 24,5 %, `step.stone` 7,5 %, `step.glass` 4,7 %, `step.cinder` 2,7 %, `step.splash` 1,3 %, `step.leaves` 1,0 %, `step.gravel` 0,6 %.

**Banques qui couvrent 80 % des cas : 3 sur le squelette, 2 sur les pas réels ; 95 % : 5 et 5.** Par temps sec ; la pluie ajoute les variantes mouillées (`step.grass.wet`, `step.stone.wet`, terre → `step.mud`), la neige `step.snow`.

Comparaison avec le plan (sondé sur 54×30 avec une table de sols présumés) : terre 32 %, roche 28 %, herbe 20 %. Ici la matière est la couche de sol que peint le terrain (`tileLayerWeights`), dominante sur les 4 tuiles de l'empreinte.

## Catalogue des sons à trouver (liste de courses)

Source : `SOUND_CATALOG` (`src/core/ambiance/sounds.ts`), classé par rang de couverture. « Usage » : part des cartes dont un émetteur référence le son (lits : jour et nuit comptés ensemble) ; pour les pas, part des pas réels du trajet type, par temps sec. « Synthèse » : bruit filtré, rien à trouver. Aucun fichier n'est livré ni téléchargé ici (D7 : Freesound CC0 et synthèse, chaque téléchargement soumis à accord ; registre de provenance SND-4).

| rang | son | mode | durée (s) | variantes | caractère | usage |
|---:|---|---|---|---:|---|---:|
| 1 | `bed.plains.day` | boucle | 40 à 60 | — | prairie de jour : herbe agitée, insectes diffus, oiseaux très lointains ; sans motif reconnaissable | 72 % des cartes |
| 1 | `bed.plains.night` | boucle | 30 à 45 | — | prairie de nuit : grillons en nappe, quelques criquets ; c’est ce lit que la pluie fait baisser | 72 % des cartes |
| 1 | `bed.wind` | boucle (synthèse) | 2 à 4 | — | vent : bruit blanc passe-bande 300–900 Hz, fréquence et gain suivant les rafales | 100 % des cartes |
| 1 | `bed.rain` | boucle (synthèse) | 2 à 4 | — | pluie : bruit filtré et impulsions de gouttes, intensité pilotée par l’état | 26 % des cartes |
| 1 | `loop.river` | boucle | 7 à 12 | — | rivière peu profonde : ruissellement sur galets, régulier, sans gros bouillon | 100 % des cartes |
| 1 | `loop.lake` | boucle | 8 à 12 | — | rive de lac : clapotis lent contre la berge, très doux | 100 % des cartes |
| 1 | `loop.fire` | boucle | 7 à 10 | — | feu de camp : crépitements, souffle grave ; Farnell « Fire » possible en synthèse | 100 % des cartes |
| 1 | `step.grass` | événement | 0,2 à 0,3 | 6 | pas sur herbe (course légère), feutré | 24,5 % des pas |
| 1 | `step.dirt` | événement | 0,2 à 0,3 | 6 | pas sur terre battue, sec | 57,9 % des pas |
| 1 | `step.stone` | événement | 0,2 à 0,3 | 6 | pas sur roche et dallage, net, un peu de grain | 7,5 % des pas |
| 1 | `bed.highlands.day` | boucle | 40 à 60 | — | hauts plateaux de jour : air ouvert, vent léger dans la roche, rapace lointain | 98 % des cartes |
| 1 | `bed.highlands.night` | boucle | 30 à 45 | — | hauts plateaux de nuit : quasi-silence, souffle, insecte isolé | 98 % des cartes |
| 1 | `evt.birds` | événement | 1 à 3 | 6 | oiseaux d’un bosquet, de jour : courtes phrases, 4 à 15 s entre deux | 100 % des cartes |
| 2 | `bed.forest.day` | boucle | 40 à 60 | — | sous-bois de jour : feuillage, pic lointain, mésanges diffuses | 30 % des cartes |
| 2 | `bed.forest.night` | boucle | 30 à 45 | — | sous-bois de nuit : craquements rares, insectes, chouette très lointaine | 30 % des cartes |
| 2 | `loop.rapids` | boucle | 7 à 10 | — | rapides : eau vive qui bouillonne, plus large et plus aiguë que la rivière | 76 % des cartes |
| 2 | `loop.mouth` | boucle | 7 à 10 | — | embouchure : rivière qui se jette dans un lac ou une autre rivière, remous | 57 % des cartes |
| 2 | `loop.lava` | boucle | 7 à 10 | — | lave : bouillonnement épais, cloques, souffle chaud grave | 54 % des cartes |
| 2 | `loop.leaves` | boucle | 8 à 12 | — | lisière : feuillage brassé par le vent ; gain suivant la force du vent | 100 % des cartes |
| 2 | `loop.reeds` | boucle | 6 à 9 | — | roseaux froissés par le vent, sec et aigu | 100 % des cartes |
| 2 | `evt.owl` | événement | 1 à 2,5 | 3 | chouette ou hibou, de nuit, rare | 100 % des cartes |
| 2 | `step.splash` | événement | 0,2 à 0,4 | 6 | pas dans un gué : éclaboussure | 1,3 % des pas |
| 2 | `step.grass.wet` | événement | 0,2 à 0,3 | 4 | pas sur herbe mouillée (pluie) | variante de temps |
| 2 | `step.stone.wet` | événement | 0,2 à 0,3 | 4 | pas sur roche mouillée (pluie) | variante de temps |
| 2 | `loop.cloth` | boucle | 6 à 9 | — | toile de tente et bannières qui claquent ; gain nul par temps calme | 100 % des cartes |
| 2 | `loop.shrine` | boucle | 10 à 15 | — | sanctuaire, autel, stèle : bourdon grave et calme, carillon rare | 100 % des cartes |
| 3 | `bed.swamp.day` | boucle | 30 à 45 | — | marais de jour : grenouilles éparses, bourdonnement, bulles | 0 % des cartes |
| 3 | `bed.swamp.night` | boucle | 30 à 45 | — | marais de nuit : chœur de grenouilles | 0 % des cartes |
| 3 | `step.leaves` | événement | 0,2 à 0,3 | 6 | pas sur humus de forêt : feuilles, brindille parfois | 1,0 % des pas |
| 3 | `step.gravel` | événement | 0,2 à 0,3 | 6 | pas sur sable et galets de rive | 0,6 % des pas |
| 3 | `loop.brazier` | boucle | 6 à 9 | — | brasero au sommet d’un mât de porte : petit feu, plus aigu que le feu de camp | 24 % des cartes |
| 3 | `loop.torch` | boucle | 5 à 8 | — | torche : flamme qui souffle, peu de crépitement | 0 % des cartes |
| 3 | `loop.lantern` | boucle | 6 à 9 | — | lanterne : grésillement très faible, grincement de potence au vent | 80 % des cartes |
| 3 | `loop.well` | boucle | 8 à 12 | — | puits : gouttes qui résonnent, poulie au vent | 50 % des cartes |
| 3 | `loop.cataclysm.crater` | boucle | 10 à 15 | — | cratère d’impact : vibration sourde, tintements de verre | 36 % des cartes |
| 3 | `loop.cataclysm.volcano` | boucle | 10 à 15 | — | volcan : grondement grave continu | 25 % des cartes |
| 3 | `loop.cataclysm.rift` | boucle | 10 à 15 | — | faille : vent qui siffle dans une gorge, éboulis lointains | 28 % des cartes |
| 3 | `evt.fish` | événement | 0,3 à 0,8 | 4 | poisson qui saute dans un lac : petit « plop » | 100 % des cartes |
| 3 | `evt.thunder` | événement | 3 à 8 | 4 | tonnerre d’orage, lointain à proche | 0 % des cartes |
| 3 | `step.mud` | événement | 0,2 à 0,4 | 4 | pas dans la vase ou la boue | variante de temps |
| 3 | `step.cinder` | événement | 0,2 à 0,3 | 4 | pas sur scories et basalte : craquant, vitreux | 2,7 % des pas |
| 3 | `step.glass` | événement | 0,2 à 0,3 | 4 | pas sur verre d’impact : tintement mat | 4,7 % des pas |
| 3 | `step.wood` | événement | 0,2 à 0,3 | 4 | pas sur pont ou quai en bois | variante de temps |
| 3 | `step.snow` | événement | 0,2 à 0,4 | 4 | pas dans la neige : crissement | variante de temps |

À trouver (hors synthèse) : 11 sons de rang 1, 13 de rang 2, 18 de rang 3 ; 44 identifiants en tout. Les bruitages de jeu (actions, interface) ne sont pas dans ce catalogue : ils viendront avec la boucle de jeu.

## Lecture

- Rayons ×1 : **16 voix** est le plus petit palier qui coupe moins de 5 % des sources audibles (1,1 %, pompage 3,9/min).
- Rayons ×2 : **32 voix** est le plus petit palier qui coupe moins de 5 % des sources audibles (0,1 %, pompage 0,9/min).
- Places du jeu réservées contre empruntées, 8 voix, rayons ×1 : coupées 24,2 % contre 3,9 %, mais pompage 3,5 contre 37,5 par minute : emprunter fait basculer l'ambiance à chaque pas.
- Hystérésis et durée minimale, 16 voix, rayons ×2 : pompage 17,9/min contre 20,2 sans. Elles n'agissent qu'entre sources de même priorité ; le reste du pompage vient de l'ordre strict des priorités (SND-2) quand l'écoute se déplace.

## Temps de calcul (Node, machine partagée)

| étape | moyenne | médiane | p95 | max |
|---|---:|---:|---:|---:|
| génération de la carte (ms) | 172,3 | 157,5 | 272,7 | 540,1 |
| `mapEmitters` (ms) | 1,35 | 1,17 | 2,44 | 7,10 |
| `footGround` (ms) | 2,05 | 1,79 | 3,47 | 8,00 |
| une mise à jour : gains de tous les émetteurs + politique, palier 16 (µs) | 12,6 | 11,2 | 22,7 | 104,2 |
