# A4 : accentuation de l'atmosphère (maquette, en attente de validation)

Demande du propriétaire : « Je trouve l'atmosphère pas assez prononcée, accentue : nuit plus sombre, brume plus dense
(+ plaque de brouillard légère), pluie plus gaussienne ? ». Spécifications : `[SPEC-ATM-007]` (cœur) et `[SPEC-RND-007]` (rendu).

```
npx vite-node tools/probes/a4-rendu.ts gamme  --sortie a4-accentuation                   # planches ci-dessous (s19, s1)
npx vite-node tools/probes/a4-rendu.ts nuit   --sortie a4-accentuation                   # témoin de nuit (6 graines)
npx vite-node tools/probes/a4-rendu.ts lis    --sortie a4-accentuation --accent franc    # LIS-3, LIS-4, COL-1 (idem fort)
npx vite-node tools/probes/a4-rendu.ts budget --sortie a4-accentuation --accent franc
```

Pour juger dans le jeu : `?atmo=nuit|brume|pluie|aube|crepuscule|orage|neige&accent=actuel|franc|fort&pluie=averses|voile`,
ou le panneau de débogage. Sans paramètre : midi clair au niveau `actuel`, le rendu validé.

## Réglages des trois niveaux

`actuel` = la première maquette, à l'identique (témoin). `franc` / `fort` :

| | actuel | franc | fort |
|---|---|---|---|
| Nuit : soleil et ambiante en pleine nuit | × 1 | × 0,55 | × 0,38 |
| Nuit : ambiante ramenée vers son gris | 0 | 55 % | 70 % |
| Nuit : gain des feux, lanternes, lave | 2,2 | 2,97 | 3,74 |
| Nuit : eau désaturée | 0 | 45 % | 60 % |
| Bande haute en pleine nuit, en part de midi | 65 % | 36,5 % | 25,4 % |
| Brume : densité (brume de référence, après le masque) | 0,40 | 0,77 | 0,92 |
| Brume : frange | 15 % du relief, linéaire | × 1,8, quadratique | × 2,2, quadratique |
| Bancs de brouillard | 0 | 0,30 | 0,55 |
| Ombres de nuages (force à couverture pleine) | 0,35 | 0,51 | 0,63 |
| Pluie : atténuation du soleil par la couverture | 0,45 | 0,61 | 0,72 |
| Pluie : voile (× intensité × couverture) | 0 | 0,45 | 0,65 |
| Pluie : sol mouillé (× intensité) | 0 | 0,45 | 0,60 |
| Atténuation du masque sur le squelette / un point clé | 0,5 / 0,15 | **0,2 / 0,08** | **0,12 / 0,06** |

Autres choses construites :
- Masque élargi au bord irrégulier (12ᵉ lecture de texture du terrain).
- Frange quadratique (bord haut sans cassure).
- Bancs de brouillard : bruit qui dérive avec le vent.
- Pluie en deux variantes.
- Transition de 3 s au passage de carte.
- Gain des feux sur le héros plafonné à 1,2.
- Quatre états d'exploration.

## Ce que montrent les planches (regardées)

Les planches `<graine>-<jeu|entiere>-<état>-niveaux.jpg` montrent actuel, franc et fort côte à côte au même cadrage. `<graine>-<vue>-<état>-franc.jpg` est le niveau franc seul.

**Nuit** (`*-nuit-niveaux.jpg`, `gros-plans/*-feu-nuit.jpg`, `s1-lave-nuit.jpg`)
- Franc est franchement nocturne. Les feux de camp, les lanternes et la lave deviennent les repères : taches chaudes nettes, tentes éclairées.
- L'eau passe d'un bleu vif à un bleu-gris sombre.
- Les chemins se devinent encore ; fort est presque noir hors des sources.
- **Défauts :**
  - le héros reste pâle, grisé, un peu fantomatique par rapport au décor sombre ;
  - les pièces sombres du kit se fondent dans le noir ;
  - en fort, le plateau loin des feux est illisible à l'œil.

**Brume** (`*-brume-niveaux.jpg`, `gros-plans/*-brouillard-brume.jpg`)
- Franc et fort posent une nappe blanc-beige épaisse dans les parties basses ; elle couvre des lacs entiers en fort.
- Les bancs se voient en vue entière : plaques blanches posées sur les plaines (`s1-entiere-brume-niveaux.jpg`).
- La ligne de niveau du bord haut a disparu : le bord est fondu.
- **Défaut principal :** les chemins restent creusés en couloirs clairs dans la brume. Ce n'est plus une ligne droite (bord bruité, plus large), mais le couloir est **plus marqué** qu'avant, puisque l'atténuation sur le squelette est passée de 0,5 à 0,2. C'est le prix annoncé.
- Les arbres ont le pied dans le blanc et paraissent translucides.
- En fort, la rive d'un lac couvert se perd.

**Pluie** (`*-pluie-niveaux.jpg`)
- Le plateau est plus sombre et plus terne à chaque niveau, avec un fond gris ardoise (« ciel plombé »).
- **Défaut :** le sol mouillé ne se voit que comme un assombrissement ; il n'y a ni reflets ni saturation nette. Sans gouttes, la pluie ressemble encore à « un jour gris », même en fort.

**Les deux variantes de pluie** (`*-pluie-variantes.jpg`, niveau franc)
- *Averses* : quatre averses en cloche, chacune large d'environ 13 % du plateau. Sous elles, le sol est plus sombre et un voile gris s'ajoute, plus dense au loin.
- *Voile* : un voile uniforme qui estompe les lointains, avec le sol mouillé partout.
- **Les deux sont trop proches l'une de l'autre** à l'œil : les averses donnent des zones un peu plus grises, et je ne vois pas de « rideaux » au loin.
- Il faudrait sans doute des averses plus petites et plus contrastées, ou des quads de pluie (jalon A5), pour que la différence se voie.

**Aube, crépuscule, orage, neige** (`*-exploration.jpg`, franc, vue de jeu)
- Aube chaude, avec des bancs dans le cratère.
- Crépuscule doré et assombri.
- Orage plus sombre et voilé.
- **La neige ressemble à un jour couvert** : pas de neige au sol, seulement un voile clair. Hors périmètre.

## Lisibilité, par niveau (6 graines s1, s3, s7, s10, s21, s42)

**LIS-1 (0,25) et LIS-2 (0,10) : inchangés, tenus** aux trois niveaux, sur les 4 états et les 6 graines, après le masque (témoin du cœur et captures). Le cœur compte désormais aussi les bancs et le voile de pluie dans son modèle d'opacité. Valeurs maximales mesurées sur le squelette :
- franc : brume 0,239 et pluie 0,178 ;
- fort : 0,24 et 0,148.

**LIS-3 et LIS-4.** Part des paires praticable / falaise de contraste ≥ 1,5, sol seul, chiffres « vue de jeu / vue entière ». Fichiers `lis/lis-franc.md`, `lis/lis-fort.md` ; l'actuel vient du rapport `a4-rendu`. Aucun seuil n'est touché.

| état | actuel | franc | fort | LIS-4 franc (proto. / deutér., jeu) |
|---|---|---|---|---|
| midi | 72,7 / 72,6 % | 72,7 / 72,6 % | 72,7 / 72,6 % | 72,7 / 72,2 % |
| pluie | 66,8 / 64,0 % | 53,5 / 46,9 % | 39,0 / 32,7 % | 52,4 / 54,0 % |
| brume | 65,8 / 59,7 % | 41,2 / 39,9 % | 43,9 / 42,2 % | 40,1 / 41,7 % |
| **nuit** | 64,7 / 62,7 % | **7,5 / 5,6 %** | **0 / 0 %** | 6,4 / 7,5 % |

**LIS-3 s'effondre la nuit, et c'est structurel.** Le contraste WCAG (L₁ + 0,05) / (L₂ + 0,05) tend vers 1 quand tout s'assombrit, quelle que soit la séparation relative. Une nuit sombre et LIS-3 ≥ 1,5 sont incompatibles. **Décision du propriétaire :**
- mesurer LIS-3 la nuit autrement (contraste relatif, ou rapporté à midi) ;
- ou garder la nuit plus claire ;
- ou relever les falaises la nuit (arête claire plus forte).

**COL-1 (sol sec dans la gamme de l'eau), corrigé par la désaturation de l'ambiante :**
- nuit : 2,2 / 2,8 % en actuel, **0,09 / 0,09 %** en franc (176 et 328 pixels), **0 %** en fort ;
- pluie et brume : 0.

Teinte de lave sur sol sec (indicateur, sans seuil) : 0,1 à 0,2 % en franc et en fort (feux de nuit et sable du départ) ; aucun sol rouge vif vu.

**Témoin de nuit** (remplace L6 ; `nuit/nuit.md`). Contraste médian, avec entre parenthèses la part de midi, vue de jeu :

| élément | midi | nuit actuel | nuit franc | nuit fort |
|---|---:|---:|---:|---:|
| héros / ce qu'il cache | 1,96 | 1,40 (72 %) | 1,23 (63 %) | 1,23 (63 %) |
| chemin principal / sol voisin | 1,13 | 1,10 (97 %) | 1,05 (93 %) | 1,03 (91 %) |
| points clés (objectif, sorties, départ, portes) / anneau | 1,30 | 1,23 (94 %) | 1,13 (86 %) | 1,08 (83 %) |
| rive de l'eau / sol voisin | 1,70 | 1,63 (96 %) | 1,23 (72 %) | 1,12 (66 %) |

J'ai proposé comme seuils « héros ≥ 1,5 ; chemin, points clés, rive ≥ 85 % de midi ». **Ils échouent au niveau franc** pour le héros et la rive ; la sonde rend le code 1. Le héros est déjà sous 1,5 en nuit actuelle (1,40). Je laisse la décision au propriétaire :
- accepter franc avec des seuils « héros ≥ 1,2, rive ≥ 70 % » (calés sur la mesure, donc à décider et non à prendre par défaut) ;
- ou ajouter un liseré ou une lueur au héros et éclaircir la berge la nuit.

## Seuils touchés

| seuil | avant | après | raison |
|---|---|---|---|
| L6 (bande haute la nuit / midi) | ≥ 0,60 | ≥ 0,60 en actuel ; **proposé** ≥ 0,35 en franc, ≥ 0,25 en fort (témoins) | demande « nuit plus sombre » ; valeurs = niveaux montrés |
| Atténuation du masque, squelette | 0,5 | 0,2 (franc), 0,12 (fort) | densifier la brume hors chemin sans dépasser LIS-1 |
| Atténuation du masque, point clé | 0,15 | 0,08 (franc), 0,06 (fort) | idem pour LIS-2 |
| Gain des feux sur le héros | sans plafond | plafonné à 1,2 (midi : 1, inchangé) | héros délavé, couleur crème, près d'un feu de nuit |

LIS-1, LIS-2, LIS-3, LIS-4 et COL-1 : aucun seuil changé. **Niveaux hors seuil** :
- LIS-3 et LIS-4 à la nuit franc et fort (voir ci-dessus) ;
- le témoin de nuit proposé, au niveau franc (héros, rive) ;
- LIS-1 et LIS-2 : aucun niveau hors seuil.

## Budgets (6 graines, niveau franc ; `budget/budget.md`)

- **Draw calls : 0 ajouté** (22–34 en vue de jeu, 29–36 en vue entière, identiques dans les 4 états).
- **Lectures de texture du terrain : 12** sous `HC_BOARD_ATMOS` (le masque élargi en ajoute une ; plafond 12), 11 sinon.
- Aucune texture d'image.
- **Programmes compilés :** 16 à midi, 22 après la première bascule vers une atmosphère accentuée. Le défine est désormais posé aussi pour la nuit accentuée.
- **Bruits ajoutés par pixel :** nuages et brume (déjà là), bancs (2 bruits de valeur), averses (4 gaussiennes), sol mouillé.
- `GEN_VERSION` reste à 9 ; génération inchangée.

## Défaut inchangé

- **REG-1** : code 0, 12 images, 0 pixel différent.
- **Pleine résolution, seuil 0** : 2 images différentes, avec 1 et 5 pixels d'un niveau, aux endroits exacts du bruit mesuré avec le code d'origine (`a4-rendu`) : s1 vue entière (1583, 653), et le bord de l'eau de s21. Ce résultat ressemble au bruit, sans en être une preuve.

## Transition de carte

- Durée de 3 s, rampe lisse.
- Témoin sous NullEngine, image par image à 1/60 s : départ exact de l'atmosphère affichée, moitié du chemin à 1,5 s, arrivée exacte.
- Pendant ces 3 s, le brouillard de la carte précédente s'applique sur le masque de la nouvelle : le modèle du cœur ne borne pas ce mélange.

## Non vérifié

- La transition dans le navigateur (seulement le témoin sous NullEngine).
- Le mouvement des bancs et des averses (temps figé).
- La neige au sol et les gouttes (A5).
- Un niveau intermédiaire entre franc et fort.
- Le héros la nuit avec une lueur dédiée.
- Le téléviseur et les images par seconde.
- Les averses sur d'autres graines que s19 et s1.
