# État de l'art — rendre la carte vivante (chapitres 07 à 12)

> Rédigé par IA (Claude Code · Fable 5.2 pour cette synthèse, agents Opus 5.5 pour les chapitres et la relecture croisée), le 21/12/2026. Non relu par un humain.
> Cette page fait foi sur les chapitres 07 à 12 : ils ont été écrits par quatre auteurs qui ne se sont pas lus, puis confrontés par un relecteur indépendant. Les désaccords sont tranchés au § 3, les erreurs connues listées au § 4. La partie « habillage » (chapitres 01 à 06) reste couverte par [`README.md`](README.md).

## 1. Carte des chapitres

| # | Chapitre | Ce qu'on y apprend | À lire avant |
|---|---|---|---|
| 07 | [Sol : relief, texture, coloration](07-sol-relief-texture.md) | Quatre façons de texturer le terrain, carte de surface, triplanaire, occlusion ambiante cuite, chemins peints | jalons A1, A2 |
| 08 | [Eau, lave et ombrage](08-eau-lave-ombrage.md) | Eau en un maillage, distance au rivage, carte d'écoulement, chutes, toon à 3 bandes, contour, ombres cuites | jalons A1, A3 |
| 09 | [Tapissage vivant](09-tapissage-vivant.md) | Carte d'état du sol, estompage par nature de sol, végétation qui ploie, particules, frontière cosmétique / jeu | jalon A5 |
| 10 | [Atmosphère, météo, lumière](10-atmosphere-meteo-lumiere.md) | État d'atmosphère compact, carte de lumière du plateau, brume de hauteur, ombres de nuages, budget de lisibilité | jalons A4, A5 |
| 11 | [Son d'ambiance](11-son-ambiance.md) | Émetteurs déduits de la carte, graphe audio, budget de voix, spatialisation d'un diorama fixe, licences | jalon A6 |
| 12 | [Smart TV, état vivant, références](12-smart-tv-etat-vivant-references.md) | Ce que publient Samsung et LG, protocole d'essai sur téléviseur, couches d'état, jeux de référence | jalons A0, A1 |
| — | [Sonde : budget de la scène](../../tools/probes/reports/ambiance/ambiance-scene-budget.md) | Draw calls, triangles et textures par poste, sur 6 graines | tous |
| — | [Sonde : composition des cartes](../../tools/probes/reports/ambiance/ambiance-map-stats.md) | Sols, fluides, pentes, paliers, squelette, sur 200 graines | tous |
| — | [Sonde : émetteurs](../../tools/probes/reports/ambiance/ambiance-emitters.md) | Sources de son, de lumière et de particules déductibles d'une carte | A4, A6 |

Les jalons A0 à A6 sont ceux de [`PLAN-AMBIANCE.md`](../../PLAN-AMBIANCE.md).

## 2. Niveaux de preuve

| Niveau | Signification |
|---|---|
| **Mesuré dans le dépôt** | Chiffre produit par une sonde rejouable, relancée par l'orchestrateur avec un résultat identique |
| **Confirmé sur page** | Affirmation relue par le relecteur indépendant sur la page citée |
| **Vérifié dans le code installé** | API ou point d'accroche retrouvé dans `node_modules/@babylonjs/core` 7.54.3 |
| **[V] / [E] / [I]** | Page lue / extrait de résultat de recherche seulement / inféré, selon l'auteur du chapitre |

Quatre faits portent tout le reste ; voici leur niveau.

| Fait | Niveau |
|---|---|
| Sur un téléviseur UHD Samsung ou LG, une application web dessine en **1920×1080**, pas en 4K ; aucun moyen documenté d'obtenir un canvas 4K | Confirmé sur les pages officielles des deux constructeurs |
| Samsung plafonne une application sur modèle UHD à **380 Mo** au total | Confirmé sur page ; la page ne nomme aucun modèle ni aucune année |
| Versions de Chromium embarquées, par année, de 2017 à 2026 | Confirmé sur page pour les lignes contrôlées |
| La scène fait **25 à 34 draw calls** et 24 000 à 36 000 triangles ; marge au pire de 26 draw calls | Mesuré, mais dans Chromium headless à rendu logiciel |

Ce qui n'est publié nulle part : la carte graphique des téléviseurs, la taille maximale de texture, les formats compressés, le nombre de draw calls tenable, le comportement de Web Audio. **Rien n'a jamais été mesuré sur un téléviseur.**

## 3. Arbitrages entre chapitres

| Sujet | Positions | Décision retenue | Raison |
|---|---|---|---|
| **Résolution de référence** | Spec et chapitres 07 à 10 : 4K, 72 px par tuile ; chapitre 12 : 1080p | **1080p sur téléviseur, ~35 px par tuile** ; la 4K ne vaut que sur ordinateur. `[SPEC-SYS-001]` est à amender. | Documentation des deux constructeurs |
| **Taille des textures de sol** | 07 : couches de 256² | **128²**, répétées toutes les 4 tuiles | À 1080p, une couche de 256² couvre ~140 px |
| **Textures de données du plateau** | Huit textures réclamées par 07, 08, 09 et 10, à quatre résolutions, avec une collision (l'usure rangée à deux endroits) et deux doublons (occultation, altitude) | **Un contrat gelé de quatre cartes** (§ 5), produit par un seul module du cœur | Sans contrat, quatre chantiers écrivent dans les mêmes canaux |
| **Nombre de matériaux de sol** | Spec : 5 ; chapitre 07 : 8 en deux textures de poids | **Deux indices de couche et un poids par point**, jusqu'à 16 couches dans une seule texture | Les transitions ne mélangent jamais plus de deux couches ; une texture au lieu de deux |
| **Voie de shader** | 04 : `ShaderMaterial` ; 08, 09, 10 : greffons sur le matériau standard | **Un greffon par famille** (terrain, kit, eau) partageant une même bibliothèque GLSL ; essai de dérisquage au premier jalon, repli sur `ShaderMaterial` pour les trois familles ensemble | Si une famille bascule seule, elle perd brume, nuages et carte de lumière |
| **Toon à 3 bandes** | 08 : par le point d'accroche `CUSTOMUSERLIGHTING` | Retenu **sous réserve de l'essai** : le point d'accroche existe mais s'applique à chaque lumière sans la distinguer, ce qui déforme l'éclairage hémisphérique | Vérifié dans le code installé |
| **Eau** | Spec : plan semi-transparent ; 08 : un maillage opaque | **Opaque**, la transparence simulée par la couleur du lit ; `[SPEC-WAT-003]` à amender | Ni tri ni transparence ; 1 draw call |
| **Ombres et heure** | 08 : ombres cuites, envisage un soleil mobile ; 10 : heure variable | **Soleil fixe ; l'heure ne change qu'au passage de carte**, par les rampes de couleur | Tout ce qui est cuit reste valable |
| **Traitement d'image** | 08 : pas de tone mapping ; 10 : tonalité et LUT | **Tone mapping coupé** ; teinte et vignette seulement | Le test des teintes réservées à l'eau doit rester vrai |
| **Voix audio** | 11 : 32 ; 12 : 16 | **16 sur téléviseur** (8 ambiance, 2 pas, 6 jeu), 32 sur ordinateur | Aucune mesure sur téléviseur |
| **Budgets** | 12 : 48 draw calls, 70 000 triangles | **La spec reste à 60 et 100 000**, avec une répartition explicite (voir le plan) | Les 48 du chapitre 12 sont déjà dépassés par sa propre somme |
| **Cosmétique ou règle de jeu** | 09 : une bande cosmétique copiée au raccord ; 12 : le cosmétique ne circule pas | **Le cosmétique ne circule jamais** ; au raccord, humidité et couverture se recalculent depuis l'atmosphère | Le serveur n'a pas ces données |
| **Vent** | Trois modèles (09, 10, 11) ; la sonde suppose un vent d'ouest fixe | **Une seule fonction du cœur**, dérivée de l'état d'atmosphère ; l'exposition au vent en dépend | Image et son doivent raconter le même vent |
| **Sources de lumière** | 10 : 20 à 60 par carte | **6 en moyenne, 11 au plus** | Mesuré par la sonde |

## 4. Errata connus des chapitres

| Chapitre | Erreur | Correction |
|---|---|---|
| 07 | `ShaderMaterial.setTextureArray` pour le tableau de couches | Cette fonction prend un tableau d'échantillonneurs ; pour un `sampler2DArray`, c'est `setTexture` |
| 07, 08, 09, 11 | Raisonnent sur des lacs, de la vase et un biome marécage | La sonde mesure **0 étendue d'eau, 0 eau profonde**, et aucun marécage sur 96 % des cartes : toute l'eau est une rivière peu profonde (2,3 % de la carte) |
| 08 | Dégradé de profondeur de l'eau | Toute l'eau est à la même profondeur (`fluids.ts:78`) : le dégradé serait constant |
| 08, 09 | Sens du courant tiré de « la chaîne » de la rivière ou de la plus forte pente | La rivière est un masque booléen sans ordre, et son tracé peut monter : il faut **enregistrer l'ordre du tracé** dans le générateur |
| 08 | `toon(col, vec3(0,1,0))` | Appel à deux arguments d'une fonction qui en prend trois : ne compile pas |
| 09 | Couleur du sol modifiée au point `CUSTOM_FRAGMENT_BEFORE_FRAGCOLOR` | Ce point est après le brouillard et le traitement d'image : utiliser `CUSTOM_FRAGMENT_UPDATE_DIFFUSE` |
| 09 | Végétation ployée au point `MAIN_END` | Ce point est après le calcul de la position monde : utiliser `CUSTOM_VERTEX_UPDATE_WORLDPOS` |
| 09 | « UV uniques » du terrain | Faux : les faces de palier ont des UV dégénérées (le chapitre 07 a raison) |
| 10 | Raisonnement sur le remplissage « en 4K », échelle de rendu de 1,5 ou 2 | Sur téléviseur le rendu est en 1080p ; une échelle de 1,5 donnerait du 720p |
| 12 | Plafond de 48 draw calls | Sa propre somme donne 51 ; il sous-compte les particules et plafonne le kit à 32 alors que la spec en autorise 35 |
| 12 | Recommande de couper l'anticrénelage | Il est activé aujourd'hui (`diorama-scene.ts:41`) ; à trancher sur l'appareil |
| 12 | Plafond de 380 Mo présenté comme une règle de 2018 à 2026 | La page ne nomme ni modèle ni année |
| 11 | Lots Sonniss utilisables hors dépôt public | Un jeu web sert ses sons en fichiers téléchargeables : la clause interdisant de redistribuer les sons s'applique aussi. **Écartés.** |

## 5. Contrat des cartes de plateau

Quatre textures de données, toutes produites par le cœur. C'est le socle commun au sol, à l'eau, aux ombres, aux traces et à la lumière.

| Carte | Résolution | Contenu des quatre canaux | Change quand | Lue par |
|---|---|---|---|---|
| `surface` | 288×160 sur le plateau 72×40 (4×4 par tuile ; 216×120 sur 54×30) | couche A, couche B, poids du mélange, variation | génération ; construction ou destruction | terrain |
| `overlay` | 288×160 | occlusion ambiante, hauteur d'ombre, distance signée au rivage, masque de chemin et de lisibilité | génération ; construction ou destruction | terrain, kit, eau |
| `groundState` | 288×160 | usure, humidité, couverture (neige ou cendre), brûlure | en jeu, 10 fois par seconde au plus | terrain |
| `boardLight` | 144×80 (2×2 par tuile) | lumière rouge, verte, bleue ; libre | en jeu, 15 fois par seconde au plus | terrain, kit, eau |

Poids total : 363 Ko non compressés. Les ombres de nuages se calculent par bruit dans le shader, sans texture. Le shader du terrain lit donc 5 textures au plus (les quatre cartes et le tableau de couches), celui du kit 3.

## 6. Ce qui manque encore

| Lacune | Pourquoi elle compte | Comment la lever |
|---|---|---|
| Aucune mesure sur téléviseur | Tous les budgets sont des suppositions au-delà du 1080p et des versions de Chromium | Page d'essai à paliers, lancée par un humain (jalon A0) |
| Génération de l'eau | Pas de lac, pas d'eau profonde, rivière sans sens d'écoulement | Rebrancher l'hydrologie (premier point de `TODOLIST.md`) avant le jalon de l'eau |
| Monstres et vagues | Un personnage animé coûte 1 draw call par instance sans animation cuite ; personne ne l'a chiffré | Réserve explicite dans le budget ; à traiter avec la boucle de jeu |
| Interface de jeu sur téléviseur | Coût de composition d'un calque HTML par-dessus le canvas non mesuré | Palier dédié dans la page d'essai |
| Construction et destruction | Elles invalident ce qui est cuit (occlusion, ombres) | Recalcul par rectangle ; fantômes de pose à faire passer par le même shader |
| Mode de relief organique | Les six chapitres raisonnent presque uniquement en terrasses | Le plan vise le mode terrasses ; l'organique reste à décider |
| Accessibilité et réglages | Volume par bus, réduction des mouvements, doublage visuel des signaux sonores, choix manuel de la qualité | À intégrer aux jalons A4 à A6 |
| Coût côté cœur | Occlusion, ombres, distances et émetteurs ajouteraient 15 à 20 ms aux 36 ms de génération, estimation non mesurée | Chronométrer dans les tests, puis sur le téléviseur |
| Non-régression visuelle | Les captures ne sont stables que si le temps, les particules et le scintillement sont figés | Mode « temps figé » dès le premier jalon |
| Comportement audio des téléviseurs | Formats décodés, lecture automatique, latence : non documentés | Paliers audio de la page d'essai, puis écoute humaine |
