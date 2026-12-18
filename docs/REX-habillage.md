# Retour d'expérience — habillage du monde (jalons H0 à H5)

> Rédigé par IA (Claude Code · Fable 5.2), le 18/12/2026, à la demande du propriétaire du dépôt. Non relu par un humain.
> À lire avant de reprendre le chantier. Le détail des jalons est dans [`PLAN-HABILLAGE.md`](../PLAN-HABILLAGE.md), § 0 ; ce document ne garde que ce qui doit changer la façon de faire.

## 1. Ce qui s'est révélé vrai, et qu'on ne savait pas au départ

| Enseignement | Comment on l'a su | Conséquence pratique |
|---|---|---|
| Le problème n'était pas de *conserver* les sorties mais de les *créer* : 19 % des cartes en avaient une inatteignable | Sonde sur 200 graines, avant tout plan | Toujours mesurer l'existant avant de planifier |
| Réserver le squelette de navigation suffit à lui seul : avec lui, les filets « but inatteignable » et « chemin allongé » ne se déclenchent jamais | Sonde du moteur de pose | Le seul filet qui travaille vraiment est celui des poches |
| Une ouverture d'une tuile n'est jamais franchissable par le héros 2×2 ; il en faut 3, hors angle | Sonde, puis démonstration dans le cours 02 | Ne jamais dessiner de porte de moins de 3 tuiles |
| Aucune porte du kit KayKit ne laisse passer le héros à ×0,5 | Mesure sur fichiers | Une porte est un module absent entre deux poteaux |
| Avec la caméra à ~34° au-dessus de l'horizon, une pièce de hauteur *h* masque 1,5 × *h* tuiles | Calcul, confirmé sur captures | Rien de plus haut que 1,2 au sud d'un chemin ; les volumes hauts au nord |
| Ce qui limite la place d'un bâtiment, c'est l'encombrement, pas la pente : 29 % des salles acceptent un 4×4, 88 % une fois les props dégagés | Sonde | Dégager avant de terrasser |
| L'ancien semis coûte 150 à 200 draw calls à lui seul ; le kit en instances en coûte 17 à 30 | Mesure dans la scène réelle | Le budget de 60 passe par la refonte du semis, pas par le kit |

## 2. Erreurs commises, à ne pas refaire

| Erreur | Effet | Règle à retenir |
|---|---|---|
| L'échelle « murs ×0,5, props ×1 » a été retenue sans capture de ce mélange | Tonneaux et caisses aussi hauts que les murs dans H5 | Une décision d'aspect ne vaut que pour l'image exacte montrée |
| La démonstration à la main validait des enceintes rectangulaires ; le brief du générateur a demandé de suivre le bord elliptique des salles | Enceintes faites à 72 % de poteaux, lues comme des colonnades | Quand une maquette valide un rendu, demander au générateur la même géométrie |
| La règle d'occultation a été écrite pour les murs puis appliquée à toutes les pièces | Tentes et autels impossibles à poser, découvert seulement à l'essai croisé | Essayer les vraies pièces dans le vrai moteur avant de clore deux jalons parallèles |
| L'habillage a été activé par défaut sans regarder la durée des tests | 7 tests en dépassement de délai, pris d'abord pour une panne | Un passage coûteux par défaut : épingler l'option dans les tests dont ce n'est pas le sujet |
| Les six chapitres de l'état de l'art ont été écrits en parallèle sans se lire | Échelle absurde, occultation oubliée, trois modèles de données différents | Relecture croisée indépendante avant toute synthèse |
| La salle de l'objectif reçoit un liseré réservé de 5×5 dans une salle de 7×7 | Village habillé sur 48 % des cartes seulement | Vérifier la place restante avant d'attribuer un thème à une salle |

## 3. Pièges techniques rencontrés

- **Import glTF dans Babylon 7.54** : après cuisson de la transformation, l'ordre des indices est à inverser, sinon les faces sont retournées. Le build du kit le contrôle par un volume signé.
- **`NullEngine`** : le lancer de rayon n'y est pas fiable (point d'impact nul, translation ignorée) ; lire les buffers de sommets et d'indices à la place.
- **vitest** : une boucle synchrone de plusieurs dizaines de secondes bloque le fil du test et fait échouer la communication interne (`Timeout calling "onTaskUpdate"`). Rendre la main dans les longues boucles (`await new Promise(r => setTimeout(r, 0))`).
- **Teintes de sol** : toute couleur de sol sec dont la teinte tombe entre 160° et 260° se lit comme de l'eau (le sol météoritique, mais aussi l'ancien granit). Un test le vérifie désormais.
- **Dégager un prop peut ouvrir un raccourci** : le moteur refuse donc tout changement de longueur de chemin, raccourci compris ; le motif affiché, « détour », est alors trompeur.
- **Fusion d'un personnage** : les accessoires rigides accrochés à un os se convertissent en sommets pondérés à 1 sur cet os ; le personnage passe de 10 draw calls à 1.
- **Outillage sans dépendance** : lecture de glTF, lecture et écriture de PNG et allègement d'un GLB tiennent en scripts Node avec `node:zlib` ; aucun paquet n'a été ajouté.

## 4. Ce qui a bien marché, à reconduire

- **Sondes rejouables** (`tools/probes/`) comme ligne de base, puis comme critère de fin de jalon.
- **Témoins écrits avant le code**, avec un test de mutation qui prouve que le témoin mord.
- **Le générateur propose, le moteur dispose** : toute pose passe par une transaction ; aucun des 450 cas testés n'a cassé la solution.
- **Captures sur des graines choisies avant de voir le résultat**, regardées et légendées avec leurs défauts.
- **Une décision humaine prise sur captures** (hauteur des murs, taille du héros) plutôt que sur description.

## 5. Pour la suite

Les garanties se testent et tiennent ; la qualité visuelle ne se teste pas et demande des itérations courtes sur captures. Avant de généraliser un rendu, le valider à la main sur une salle, le montrer, puis demander au générateur exactement cette géométrie.
