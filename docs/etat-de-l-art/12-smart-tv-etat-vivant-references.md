# 12 — Smart TV, état vivant et jeux de référence

> **Avant de vous fier à ce chapitre** : lire les arbitrages et les errata de [SYNTHESE-AMBIANCE.md](SYNTHESE-AMBIANCE.md) (§ 3 et § 4), qui font foi en cas de désaccord.

> Rédigé par IA (Claude Code · Opus 5.5), le 21/12/2026. Non relu par un humain.
> Chapitres voisins : sol → 07 ; eau, ombrage → 08 ; traces, particules → 09 ; atmosphère → 10 ; son → 11.
> Légende : **[V]** page lue ; **[E]** extrait de résultat de recherche seulement ; **[I]** inféré ou de mémoire.

## En une page

1. **Sur Tizen comme sur webOS, une application web sur téléviseur UHD dessine dans un plan graphique de 1920×1080**, et non en 4K (documentation officielle des deux constructeurs). On rend donc 2,1 Mpx, pas 8,3, et une tuile mesure environ 35 px, pas 72.
2. Chromium embarqué : Tizen 2018 M56 → 2026 M130 ; webOS 2020 Chromium 68 → 2026 Chromium 132. WebGL 2 est arrivé avec Chrome 56 : en théorie, il est là partout depuis 2018 (Samsung) et 2020 (LG). Aucune page constructeur ne le confirme.
3. Le seul plafond mémoire publié : **380 Mo au total** (RAM, swap, GPU) pour une application sur téléviseur Samsung UHD.
4. Aucun constructeur ne publie de GPU, de limite de texture, de format compressé ni de nombre de draw calls. Tout cela se lit sur l'appareil.
5. Il n'existe à ce jour **aucune mesure sur téléviseur**. La page d'essai par paliers (§ Cours b) est le préalable à tout plan d'ambiance qui dépasse le niveau 1.
6. Budget proposé : ≤ 48 draw calls, ≤ 70 000 triangles, ≤ 48 Mio de textures, 0 cible de rendu au niveau 2, 16 voix audio.
7. Règle d'état : la TV est le **seul** client qui affiche. Le cosmétique n'a donc rien à synchroniser. Seul ce qui touche une règle passe par le serveur.
8. Leçon la plus solide des jeux de référence : deux générateurs aléatoires séparés, l'un pour la simulation, l'autre pour l'ambiance (Age of Empires), plus des sommes de contrôle de l'état (Age of Empires, Myth).

## État de l'art

### A. Le matériel cible

**Moteurs web par année** (tableaux officiels) :

| Année | Samsung Tizen | Chromium | LG webOS | Chromium |
|---|---|---|---|---|
| 2018 | 4.0 | M56 | 4.x (2018–19) | 53 |
| 2019 | 5.0 | M63 | 4.x | 53 |
| 2020 | 5.5 | M69 | 5.x | 68 |
| 2021 | 6.0 | M76 | 6.x | 79 |
| 2022 | 6.5 | M85 | 22 | 87 |
| 2023 | 7.0 | M94 | 23 | 94 |
| 2024 | 8.0 | M108 | 24 | 108 |
| 2025 | 9.0 | M120 | 25 | 120 |
| 2026 | 10.0 | M130 | 26 | 132 |

Sources : *Web Engine Specifications*, Samsung Developers, https://developer.samsung.com/smarttv/develop/specifications/web-engine-specifications.html **[V]** ; *Web API and Web Engine*, LG webOS TV Developer, https://webostv.developer.lge.com/develop/specifications/web-api-and-web-engine **[V]**. Samsung annonce seulement « WebGL API (Canvas 3D) : Yes » et « WebSocket API : Yes ». WebGL 2, WebAssembly, `OffscreenCanvas`, `AudioWorklet`, WebCodecs, GPU et mémoire n'y figurent pas. La page LG n'en cite aucun et prévient que la compatibilité « may not agree » avec MDN.

**Fonctions selon Chrome de bureau** (caniuse **[V]**) : WebGL 2 dès 56 (https://caniuse.com/webgl2), WebAssembly 57 (https://caniuse.com/wasm), `AudioWorklet` 66 (https://caniuse.com/mdn-api_audioworklet), `OffscreenCanvas` 69 (https://caniuse.com/offscreencanvas), WebCodecs 94 (https://caniuse.com/webcodecs). `AudioWorklet` exige un contexte sécurisé (MDN, https://developer.mozilla.org/en-US/docs/Web/API/AudioWorklet **[V]**). Inférence **[I]** : pas d'`AudioWorklet` sur Tizen 2018–2019, pas de WebGL 2 sur webOS 4.x ; un constructeur peut aussi désactiver une fonction.

**Résolution réelle.** Pour LG, la résolution d'affichage graphique est de 1920×1080 sur un modèle UHD, de 1280×720 sur un FHD. La vidéo seule passe en 3840×2160. On lit la taille par `window.innerWidth`. Source : *Supported App Resolution*, https://webostv.developer.lge.com/develop/specifications/app-resolution **[V]**. Pour Samsung, la résolution standard d'un « Samsung UHD TV » est 1920×1080 : on conçoit pour 1920×1080, et une application plus grande est redimensionnée automatiquement. Source : *Managing Screen Resolution*, https://developer.samsung.com/smarttv/develop/guides/fundamentals/managing-screen-resolution.html **[V]**. Conséquence **[I]** : le « 72 px par tuile » de `[SPEC-SYS-001]` n'est atteignable que sur Chromium de bureau. Sur TV, le scaler du téléviseur agrandit une image de 1080p, et le fill-rate à payer est celui du 1080p. Il reste à vérifier sur l'appareil que `devicePixelRatio` vaut bien 1.

**Mémoire.** Samsung impose, au total (PSS, swap, mémoire GPU et GEM), **380 Mo pour une application sur modèle UHD** et 300 Mo sur FHD. Une API (`getWebAppMemoryUsage`, `getWebAppMemoryLimit`) lit l'usage et la limite. Le Web Inspector « ne donne pas une vue complète » de la mémoire, et l'émulateur peut différer du téléviseur. Source : *HW Resource Management*, Samsung (normes « AI TV », modèles concernés non précisés), https://developer.samsung.com/smarttv/develop/ai-tv-platform-standards/hw-resource-management.html **[V]**. Le guide mémoire donne tampon de canvas = l × h × 4, environ 8 Mo par couche plein écran FHD, et rappelle que le ramasse-miettes ne libère pas les ressources WebGL : *Web App (HTML5) Memory Optimization Guide*, Samsung, https://developer.samsung.com/smarttv/develop/guides/web-app-memory-optimization-guide.html **[V]**. LG ne publie aucun chiffre de mémoire dans les pages lues.

**GPU, extensions, précision.** Aucune page Samsung ou LG lue ne nomme un SoC ou un GPU, ni `MAX_TEXTURE_SIZE`, ni ETC2, ASTC ou S3TC, ni la précision `mediump`. Web3D Survey indique que 100 % des appareils WebGL 2 sondés acceptent au moins 4096 px de texture, et 86 % au moins 8192 : https://web3dsurvey.com/webgl2/parameters/MAX_TEXTURE_SIZE **[E]** (ensemble d'appareils, pas des TV). Seule plateforme TV lue qui traite de WebGL, Amazon Vega (Fire TV) recommande moins de 500 draw calls, des textures compressées (DXT, ETC) avec mipmaps, `half` plutôt que `highp`, `antialias: false`, `powerPreference: 'high-performance'`, et pas de `getError`/`getParameter` en boucle : *WebGL Best Practices for Web Apps*, Amazon, v0.23, https://developer.amazon.com/docs/vega/0.23/webview-webgl-best-practices.html **[V]**. Autre matériel : un ordre de grandeur, pas un fait sur Tizen ou webOS. Les familles de GPU (Mali, PowerVR) et de SoC (MediaTek, puces maison) des téléviseurs ne viennent d'aucune source lue **[I]**.

**Retours d'expérience.** Sous webOS 7.3.1, une scène Phaser 3 vide donne un écran noir, parfois un téléviseur figé jusqu'au débranchement, alors que WebGL brut et three.js marchent ; cause inconnue : *WebGL on LG webOS*, forum Phaser, 2023, https://phaser.discourse.group/t/webgl-on-lg-webos/13770 **[V]**. Je n'ai trouvé aucun retour chiffré de Babylon, PlayCanvas ou Cocos sur Tizen ou webOS.

**Ce que les guides disent, et taisent.** Ils disent : concevoir en 1080p, viser 16 ms, libérer les ressources WebGL, **tester sur le téléviseur**. Ils taisent GPU, débit de pixels, draw calls tenables et extensions.

**Livraison et essai.** Samsung : code 12345 dans le panneau Apps, adresse IP du PC, redémarrage ; profil de certificat requis ; Web Inspector distant ; le simulateur peut différer du téléviseur : *TV Device*, https://developer.samsung.com/smarttv/develop/getting-started/using-sdk/tv-device.html **[V]**. LG : application « Developer Mode » liée à un compte LG, session limitée (les applications sont retirées à l'expiration), clé par `ares-novacom --getkey`, même réseau. Source : *Developer Mode App*, https://webostv.developer.lge.com/develop/getting-started/developer-mode-app **[V]**. LG fournit un modèle `hosted_webapp`, qui redirige vers une URL, et `ares-inspect` pour le débogage : https://webostv.developer.lge.com/develop/tools/cli-dev-guide **[E]**.

### B. Génération déterministe et état vivant

- **Lockstep.** *1500 Archers on a 28.8: Network Programming in Age of Empires and Beyond*, P. Bettner, Gamasutra, 2001, https://www.gamedeveloper.com/programming/1500-archers-on-a-28-8-network-programming-in-age-of-empires-and-beyond **[V]**. Chaque machine simule la même partie. Seules les commandes circulent, exécutées deux tours plus tard (tours d'environ 200 ms). Des sommes de contrôle détectent la désynchronisation. Les générateurs aléatoires de simulation sont synchronisés, et l'aléa hors simulation (sons de terrain) en est **isolé**.
- **Myth.** *Postmortem: Bungie's Myth: The Fallen Lords*, J. Regier, Game Developer, 1998, https://www.gamedeveloper.com/design/postmortem-bungie-s-i-myth-the-fallen-lords-i- **[V]**. Toutes les copies tournent de façon déterministe et ne font qu'interpréter les commandes, avec des sommes de contrôle. Le terrain « ne change jamais » pour le pathfinding, mais le sang modifie la carte de couleur du terrain de façon destructive.
- **Entrées seules.** *Deterministic Lockstep*, G. Fiedler, Gaffer On Games, 2014, https://gafferongames.com/post/deterministic_lockstep/ **[V]** : bande passante proportionnelle à l'entrée ; déterminisme garanti seulement à binaire, OS et architecture identiques (flottants).
- **Instantanés.** *Snapshot Interpolation*, G. Fiedler, 2014, https://gafferongames.com/post/snapshot_interpolation/ **[V]** : 10 Hz et un tampon d'environ 300 ms.
- **Serveur autoritaire.** *Fast-Paced Multiplayer (Part I)*, G. Gambetta, https://www.gabrielgambetta.com/client-server-game-architecture.html **[V]** : le serveur seul détient l'état.
- La règle du chapitre 09 et l'état d'atmosphère de 12 octets du chapitre 10 sont repris tels quels.

**Particularité de herocraft [I].** Un seul écran affiche la partie ; les téléphones sont des manettes. L'état de présentation n'a donc **aucun pair** avec lequel rester cohérent. Le rollback et la prédiction côté client ne concernent que la latence des commandes, pas l'ambiance.

### C. Jeux de référence

| Jeu | Ce qui fait vivre l'image | Lisibilité | Source, preuve |
|---|---|---|---|
| Myth (I et II) | sang qui tache durablement le sol, effets de particules ; météo en particules prévue | terrain figé pour les règles | postmortem Regier 1998 **[V]** ; persistance du sang et des corps : Giant Bomb, https://www.giantbomb.com/games/3030-5807/ **[E]** |
| Age of Empires | sons de terrain | aléa d'ambiance hors simulation | Bettner 2001 **[V]** |
| Townscaper | oiseaux et papillons ancrés à un objet proche, qui volent autour et réagissent à la géométrie | contours nets, ville « readable at a distance » ; l'anticrénelage dézoomé est un vrai chantier | *How Townscaper Works*, T. Thompson, Game Developer, 2022 **[V]** |
| Dorfromantik | petites animations et sons sur l'action la plus répétée | « no sound or animation would disrupt the calming atmosphere » | *Sparking joy through tile placement…*, J. Couture, Game Developer, 2021, https://www.gamedeveloper.com/disciplines/sparking-joy-through-tile-placement-in-idyllic-village-builder-i-dorfromantik-i- **[V]** |
| Kingdom | shader d'eau et nuages ; musique choisie selon l'heure et la météo, sur une progression du temps fixe | — | *Dev Interview: Thomas van den Berg*, Game Developer, 2016, https://gamedeveloper.com/audio/dev-interview-thomas-van-den-berg **[V]** ; reflet = scène retournée, distordue et teintée (post TIGSource, de seconde main) **[E]** |
| Warcraft III | météo par région rectangulaire, créée par déclencheur (« Ashenvale Rain (Heavy) ») | effets de brouillard parfois invisibles | Hive Workshop, Blizzard Forums **[E]** ; voir chapitre 05 |
| Link's Awakening (2019) | aspect tilt-shift, « miniaturisé » | — | Digital Foundry via Nintendo Life, 2019 : frame rate entre 60 et 30 fps, résolution dynamique **[E]** |


Tiny Glade (moteur Vulkan maison, 80.lv 2024 **[V]**), Bad North (conférence Stålberg 2018 **[E]**), Northgard, For the King, Wartales et Islanders : aucune source technique lue sur leur ambiance **[I]**.

**Règles transposables.**

1. Deux flux aléatoires : `core` ne consomme jamais l'aléa de l'ambiance (Age of Empires **[V]**).
2. Somme de contrôle de l'état du cœur à chaque tick, comparée entre le serveur et la TV en mode test (Age of Empires, Myth **[V]**).
3. Une trace persistante s'écrit dans une texture du sol, pas sous forme d'objets (le sang de Myth **[V]** ; carte d'état du chapitre 09).
4. Un décor qui ne change pas les règles ne change pas le cœur (Myth : terrain fixe, chemins précalculés **[V]**).
5. La vie ambiante passe par de petites créatures ancrées à un objet de la carte et non par des simulations globales (Townscaper **[V]**).
6. La silhouette et le contour passent avant le détail ; l'anticrénelage à distance se traite tôt (Townscaper **[V]**). À 3 m d'une TV en 1080p mise à l'échelle, c'est décisif.
7. Aucun son ni aucune animation d'ambiance ne doit couvrir les signaux de jeu ; l'action la plus répétée (pas, coup) reçoit le meilleur retour (Dorfromantik **[V]**).
8. L'ambiance sonore suit l'état d'atmosphère (heure, météo) et non des minuteries indépendantes (Kingdom **[V]**).
9. La météo se décide par zone, ici la salle, et non pour toute la carte (Warcraft III **[E]**).
10. L'effet maquette coûte cher : la profondeur de champ n'entre qu'au niveau 3 (Link's Awakening, chutes à 30 fps **[E]**).
11. Instantanés à 10 Hz et interpolation pour ce qui bouge ; l'ambiance n'en a pas besoin (Fiedler **[V]**).

## Cours

### a) Budget par couche

M = MESURÉ (sonde `ambiance-scene-budget`, Chromium sans tête, GPU logiciel) ; D = DOCUMENTÉ (constructeur ou chapitre voisin, calcul) ; S = SUPPOSÉ.

| Couche | Draw calls | Triangles | Textures (avec mips) | Cibles de rendu | Voix audio |
|---|---|---|---|---|---|
| Terrain | 1 (M) → 1 (D, ch. 07) | 4 350–4 564 (M) | 0 (M) → 3,1 Mo (D, ch. 07 C) | 0 | — |
| Eau et lave | 0 → +1 (D, ch. 08 E2) | ≤ 1 300 (D) | partagée avec le terrain | 0 | rivière : 6,6 sources regroupées en moyenne (M, sonde 3) |
| Kit (habillage, semis, gabarits) | 23–31 (M) ; plafond 32 (S) | 14 700–26 300 (M) ; +17 000 de contour (D, ch. 08) | atlas 2048² ≈ 21,3 Mio (M) → 1024² ≈ 5,3 Mio (S) | 0 | — |
| Héros et monstres | 1 par héros (M) ; 8 pour 4 héros et les monstres (S) | 5 296 par héros (M) ; ≤ 30 000 (S) | 1024² ≈ 5,3 Mio par modèle (M) | 0 | pas et coups : 4 (S) |
| Particules | 0 → 4 (D, ch. 09 et 10) | quads : 2 par particule, 500 au niveau 2 (S) | ≤ 1 Mio (S) | 0 | feux : 2,3 en moyenne (M) |
| Atmosphère | 0 → +5 (D, ch. 10) | < 1 000 (S) | 26 Ko de carte de lumière (D) | 0 (niveau 2), 1 à demi-résolution (niveau 3) | 1 fond de vent (M, sonde 3) |
| Interface | 0 en WebGL si DOM (S) | — | 8 Mo par couche plein écran (D, Samsung) | — | 2 (S) |
| Tampon d'image 1080p | — | — | couleur 8 Mo + profondeur 8 Mo (D, formule Samsung) | — | — |
| **Total visé** | **≤ 48** (marge 12 sous 60) | **≤ 70 000** | **≤ 48 Mio GPU**, dans 380 Mo au total (D) | **0** | **16** (« tout jouer » : 35 en moyenne, 60 au plus, M) |

### b) Protocole d'essai sur téléviseur

**Page à construire** (`tools/tv-bench/`, à créer, une seule page Vite). Elle charge la vraie `DioramaScene` sur trois graines fixes (s1, s10, s42) et passe d'elle-même par les paliers, **10 s chacun** :

| Palier | Contenu |
|---|---|
| P0 | écran effacé seul (coût plancher du navigateur) |
| P1 | terrain |
| P2 | + kit et héros |
| P3 | + eau (shader du chapitre 08, ou plan animé provisoire) |
| P4 / P5 / P6 | + 100 / 500 / 2 000 particules (`ParticleSystem` CPU) |
| P7 | + post-traitement (FXAA, puis bloom à demi-résolution) |
| P8 / P9 / P10 | P2 + 8 / 16 / 32 voix audio en boucle, panoramiques |
| P11 | P6 avec `setHardwareScalingLevel(1,5)` |

**Affichage permanent en gros caractères** : fps, temps d'image médian et p95 (deltas de `requestAnimationFrame`), images > 20 ms, draw calls (`SceneInstrumentation`), `getGlInfo()`, renderer non masqué (`WEBGL_debug_renderer_info`), `getCaps()` (`maxTextureSize`, `maxTexturesImageUnits`, `maxFragmentUniformVectors`, `highPrecisionShaderSupported`, `astc`, `etc2`, `s3tc`, `textureFloatRender`, `colorBufferFloat`, anisotropie), extensions, `innerWidth×innerHeight`, `devicePixelRatio`, tampon de dessin, user-agent, mémoire (API Samsung). À la fin : un résumé, un QR code du JSON, et un `POST` vers le PC s'il est joignable.

**Mode opératoire pour un non-spécialiste.**

1. Brancher le téléviseur et le PC sur le même réseau.
2. Couper sur le téléviseur les modes d'image « dynamique », le lissage de mouvement et l'économie d'énergie.
3. Essai rapide : ouvrir l'URL dans le navigateur intégré du téléviseur. Essai qui fait foi : installer l'application en mode développeur (Samsung : 12345 ; LG : Developer Mode).
4. Lancer la page, ne plus toucher la télécommande.
5. Photographier l'écran de résumé, puis remplir la grille.
6. Recommencer une fois après un redémarrage du téléviseur.

**Grille de relevé** (une ligne par palier et par graine) : modèle exact · année · Tizen/webOS · Chromium (user-agent) · renderer GL · `innerWidth×innerHeight` · `devicePixelRatio` · palier · fps · médiane (ms) · p95 (ms) · images > 20 ms · draw calls · mémoire (Samsung) · artefacts vus (oui/non, lesquels) · son haché (oui/non).

**Modèles prioritaires** : une entrée de gamme UHD ancienne et une récente chez chacun. Samsung 2022 (Tizen 6.5, M85) et 2024+ ; LG webOS 22 (Chromium 87) et 24+. L'entrée de gamme a les SoC les plus faibles **[I]**.

**Règle de décision.** Un palier tient si la médiane est ≤ 15 ms, le p95 ≤ 20 ms et s'il y a moins de 1 % d'images au-delà de 33 ms. S'il ne tient pas, on coupe dans cet ordre :

1. le post-traitement ;
2. les particules (2 000 → 500 → 100) ;
3. la résolution de rendu (1,0 → 1,25 → 1,5) ;
4. les détails du shader d'eau et du sol (couches du chapitre 07 C ramenées à A) ;
5. le semis ;
6. les voix audio (32 → 16 → 8).

Si P2 ne tient pas, le problème est le kit ou le fill-rate de base, et le plan d'ambiance s'arrête là.

### c) Échelle de qualité à 3 niveaux

Sélection automatique :

1. `getCaps()` : WebGL 2 obligatoire ; sinon écran d'erreur.
2. Si `maxTextureSize` < 4096 ou s'il n'y a pas de `highp` en fragment, plafond au niveau 1.
3. Mesure de 3 s du niveau 2 sur la carte réelle, derrière l'écran de chargement : médiane ≤ 13 ms → niveau 3 permis (bureau) ; ≤ 16 ms → niveau 2 ; sinon niveau 1.
4. En jeu, une moyenne glissante sur 5 s au-delà de 18 ms fait descendre d'un niveau, une seule fois par carte. On ne remonte jamais en cours de carte.

| | Niveau 1 « sobre » | Niveau 2 « vivant » (défaut TV) | Niveau 3 « riche » (bureau) |
|---|---|---|---|
| Résolution | échelle 1,5 (≈ 1280×720) | 1920×1080 | natif, jusqu'à 4K |
| Sol | ch. 07 A (couleurs de sommet, AO) | ch. 07 C | C |
| Eau | E2 sans écume | E2 complet | E2 |
| Particules | ≤ 100 (feux seulement) | ≤ 500 | ≤ 2 000 |
| Atmosphère | teinte et brume de hauteur | niveau 2 du ch. 10 | + bloom demi-résolution, profondeur de champ légère |
| Traces | aucune | carte d'état du ch. 09 | idem |
| Audio | 8 voix, 1 fond | 16 voix | 32 voix |

### d) Règle génération / état vivant

**Règle.** Tout ce qui se déduit de la graine et de `GEN_VERSION` ne circule jamais : chacun le recalcule. Tout ce qui change un coût de déplacement, une ligne de vue ou une information de joueur est une couche du cœur, simulée par le serveur au pas fixe et transmise en instantané puis en deltas. Tout le reste est de la présentation locale à la TV, libre d'être non déterministe et perdue sans dommage au rechargement.

| Couche | Exemples | Où | Taille | Fréquence | Format |
|---|---|---|---|---|---|
| L0 Génération | relief, habillage, émetteurs | recalculée partout | graine 4 o + version 2 o | une fois par carte | dans le message de passage |
| L1 État de règle | entités, PV, boue, traces de monstres, destructions | serveur → TV | instantané `Uint8Array(1620)` × canaux, ≈ 6,5 Ko brut pour 4 canaux | deltas à 10 Hz (S) | binaire : `{tick, u16 tuile, u8 canal, u8 valeur}` |
| L2 Ambiance partagée | atmosphère (12 o, ch. 10), heure de carte | dérivée de L0 et de la carte précédente | 12 o | au passage, puis courbe tirée de la graine | binaire |
| L3 Présentation | particules, herbe couchée, sons, oiseaux | TV seule | — | chaque image | aucun |

**Raccord entre deux cartes.** Le serveur envoie un seul message `{secteur, graine, GEN_VERSION, atmosphère 12 o, bande de raccord}`. La bande contient les canaux persistants des colonnes 49 à 53 : 5 × 30 × 2 canaux = 300 o, atténués par la rampe d'Hermite de `[SPEC-TRN-002]`. L3 repart de zéro. La TV fait un fondu de 3 s (ch. 10). Le rejeu est possible à partir de la graine et du journal des commandes. Pour ce qui demande une égalité au bit près, le cœur doit rester en arithmétique entière : la mise en garde de Fiedler sur les flottants entre plateformes s'applique au couple Node / navigateur de la TV **[I]**.

### e) Précautions de shader pour GPU de téléviseur

- **Précision** : `highp` pour les positions monde et les UV de la carte de surface ; `time` ramené modulo une période côté CPU, car en `mediump` (fp16 **[I]**) il perd sa précision en quelques minutes. Lire `highPrecisionShaderSupported`.
- **Branches** : pas de `if` sur une valeur de texture ; `mix`/`step`. Les niveaux 1 à 3 passent par des `#define`, pas par des uniformes booléens.
- **Lectures dépendantes** : au plus une par fragment au niveau 2 (flow map de l'eau).
- **Uniformes** : rester sous `maxFragmentUniformVectors` lu sur l'appareil. Données d'instance en attributs, os en texture (déjà le cas, 168×1).
- **GPU à tuiles [I]** : pas de `discard` sur de grandes surfaces, peu de changements de cible, tout effacer en début d'image, jamais de `readPixels` ; `antialias: false` (Amazon **[V]**).
- **Overdraw** : brume, pluie et halos cumulés ≤ 1,5 écran au niveau 2 (S, à mesurer en P7).

## Comparatif pour herocraft

| Chapitre | Hypothèse matérielle | Preuve | Verdict |
|---|---|---|---|
| 04 | versions de Chromium par année | [V] | confirmé ; ajouter Tizen 10 / M130 (2026) |
| 04 | rendre en 1080p par `setHardwareScalingLevel` | [I] | renforcé : le téléviseur impose déjà 1920×1080 [V] ; l'échelle 1,0 suffit |
| 04 | GPU Mali, ETC2/ASTC plutôt que S3TC, `maxTextureSize` à 4096 | [I] | non vérifié ; à lire dans P0 |
| 07 | ≈ 35 px par tuile, ≈ 1,5 Mpx de terrain | calcul | cohérent avec le plan de 1080p [V] |
| 07 | ASTC 4×4 ≈ 0,8 Mo ; tableau KTX2 | [I] | non vérifié |
| 08 | ≈ 2 Mpx en plein écran sur TV ; Mali ou PowerVR | calcul / [I] | 2 Mpx cohérent ; GPU inconnu |
| 09 | téléversement de la carte d'état à 10 Hz ; particules GPU « inconnu sur TV » | [I] | à mesurer (P4–P6) |
| 10 | overdraw en 4K ; échelle 1,5 ou 2 | [I] | la 4K ne s'applique pas sur TV ; une échelle de 1,5 donnerait 720p |
| 11 | 32 voix au plus ; < 20 Mo décodés ; `AudioWorklet` absent avant M66 | [I] / calcul | 32 voix et 20 Mo plausibles mais non mesurés : 16 voix par défaut sur TV jusqu'à P9–P10 ; les 20 Mo entrent dans les 380 Mo |

**Recommandation.** Corriger la lecture de `[SPEC-SYS-001]` : la référence 3840×2160 vaut pour le bureau, la TV rend en 1920×1080. Ne lancer aucun lot d'ambiance au-delà du niveau 1 avant un passage de la page d'essai sur au moins un Samsung et un LG.

## Ce qui ne se mesure pas ici

- La fréquence d'image et le temps GPU de chaque palier, et le gain réel de l'échelle de rendu.
- `innerWidth`, `devicePixelRatio` et la taille effective du tampon de dessin sur l'appareil.
- Le renderer GL, les extensions, `maxTextureSize`, la précision `highp` en fragment, les formats compressés.
- La mémoire totale (marge sous 380 Mo) et le temps de compilation des shaders.
- Le nombre de voix tenables sans craquement, et la latence audio.
- Le rendu des bandes toon, des contours et du crénelage après le scaler du téléviseur, à 3 m.
- La stabilité : écran noir ou téléviseur figé (cas Phaser), perte de contexte WebGL.
- Les écarts entre le navigateur intégré et le runtime d'application.

## Pièges connus

- Le navigateur intégré du téléviseur n'est pas forcément le runtime d'une application installée **[I]** : une mesure ne fait foi qu'en mode développeur.
- Simulateur et émulateur diffèrent du téléviseur (Samsung **[V]**) : ne rien conclure de performance hors appareil.
- `AudioWorklet` exige HTTPS (MDN **[V]**) : une page servie en `http://` sur le réseau local le perd, ce qui fausse P8–P10.
- La session LG Developer Mode expire et désinstalle les applications (LG **[V]**) : réinstaller avant chaque séance.
- Le Web Inspector ne voit ni la mémoire totale ni l'initialisation (Samsung **[V]**).
- Un essai WebGL peut figer le téléviseur (Phaser **[V]**) : commencer par P0, prévoir un minuteur de garde et un bouton d'abandon.

## À lire en premier

1. *Supported App Resolution*, LG, https://webostv.developer.lge.com/develop/specifications/app-resolution (3 min).
2. *Managing Screen Resolution*, Samsung, https://developer.samsung.com/smarttv/develop/guides/fundamentals/managing-screen-resolution.html (5 min).
3. *HW Resource Management*, Samsung, https://developer.samsung.com/smarttv/develop/ai-tv-platform-standards/hw-resource-management.html (8 min).
4. *Web App (HTML5) Memory Optimization Guide*, Samsung, https://developer.samsung.com/smarttv/develop/guides/web-app-memory-optimization-guide.html (15 min).
5. *1500 Archers on a 28.8*, P. Bettner, 2001, https://www.gamedeveloper.com/programming/1500-archers-on-a-28-8-network-programming-in-age-of-empires-and-beyond (20 min).
