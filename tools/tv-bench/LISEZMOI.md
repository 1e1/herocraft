# Page d'essai sur téléviseur (jalon A0)

Une page autonome qui mesure ce qu'un téléviseur tient : la vraie scène du jeu (`DioramaScene`, vraie carte générée), puis des charges croissantes, puis l'audio, puis la génération de carte. Elle se lance à la télécommande et s'enchaîne seule pendant **environ 5 minutes**. À la fin, elle affiche un tableau à photographier et envoie le résultat au PC.

Rien n'a encore été mesuré sur un téléviseur. Les chiffres obtenus sur un PC ne valent rien pour un téléviseur.

## 1. Construire (sur le PC, une fois par version du dépôt)

Depuis la racine du dépôt, `npm install` déjà fait :

```
npx vite build --config tools/tv-bench/vite.config.ts
node tools/tv-bench/check-compat.mjs
```

La première commande produit `tools/tv-bench/dist/` (environ 4 Mo) : la page, le kit et le personnage, en chemins relatifs, sans aucun appel réseau extérieur. La seconde vérifie que le paquet ne contient pas de syntaxe trop récente pour Chromium 69 (code de sortie 0 attendu).

`dist/` n'est pas versionné : il se reconstruit en quelques secondes et ne doit pas diverger du code.

## 2. Servir sur le réseau local

```
node tools/tv-bench/serve.mjs
```

Le serveur affiche l'adresse à ouvrir sur le téléviseur (par exemple `http://192.168.1.20:8765/`). Il range chaque résultat reçu dans `tools/tv-bench/results/<horodatage>-<appareil>.json`. Le fichier est réécrit après chaque palier : si le téléviseur fige, ce qui a été fait est déjà sur le PC. Options : `--port 8765`.

Le PC et le téléviseur doivent être sur le même réseau. Si le téléviseur n'ouvre pas la page, vérifiez le pare-feu du PC (port 8765 entrant).

## 3. Régler le téléviseur avant de lancer

- Mode d'image **Standard**, pas « Dynamique » ni « Vif ».
- **Lissage de mouvement** coupé (Samsung « Auto Motion Plus », LG « TruMotion »).
- **Mode jeu** : notez s'il est actif ou non ; pour le premier essai, laissez-le tel quel et notez-le dans la grille.
- **Économie d'énergie** coupée (luminosité automatique, « Eco »).
- Fermez les autres applications. Branchez le téléviseur depuis au moins 10 minutes (il doit être tiède, pas froid).
- Volume à un niveau d'écoute normal : les paliers audio sont volontairement faibles.

## 4. Ouvrir la page

### 4.1 Essai rapide : navigateur intégré

Ouvrir le navigateur du téléviseur, saisir l'adresse affichée par `serve.mjs`, appuyer sur **OK**. Cet essai dit si la page marche ; il ne fait pas foi, car le navigateur intégré n'est pas forcément le moteur d'une application installée.

### 4.2 Essai qui compte : application en mode développeur — NON ESSAYÉ

Les commandes ci-dessous suivent la documentation des constructeurs citée au chapitre 12 (`docs/etat-de-l-art/12-smart-tv-etat-vivant-references.md`, partie A, « Livraison et essai »). **Aucune n'a été exécutée** : il n'y avait ni téléviseur ni SDK.

Deux façons d'empaqueter, pour les deux marques :

- **hébergée** (recommandée) : l'application ne contient qu'une page qui redirige vers `serve.mjs`. Les résultats arrivent sur le PC. Copier `heberge.html` en `index.html` et y remplacer `ADRESSE_DU_PC` par l'adresse affichée par le serveur (sans `http://`, avec le port).
- **embarquée** : l'application contient tout `dist/`. Pas besoin du PC pendant l'essai, mais le résultat ne part pas vers le PC (il reste à l'écran et dans le stockage local) : photographier le récapitulatif, puis faire défiler le JSON avec la flèche bas. Sur Samsung, c'est le seul mode où l'API mémoire `webapis` a une chance d'être chargée.

**Samsung (Tizen).** Sur le téléviseur : panneau Apps, taper `12345`, activer le mode développeur, saisir l'adresse IP du PC, redémarrer le téléviseur. Sur le PC : Tizen Studio avec l'extension TV et un profil de certificat Samsung (Certificate Manager).

```
# hébergée
mkdir -p /tmp/tvb-tizen && cp tools/tv-bench/tizen/config.xml tools/tv-bench/tizen/icon.png /tmp/tvb-tizen/
cp tools/tv-bench/heberge.html /tmp/tvb-tizen/index.html   # puis remplacer ADRESSE_DU_PC
# ou embarquée
mkdir -p /tmp/tvb-tizen && cp -R tools/tv-bench/dist/. /tmp/tvb-tizen/ && cp tools/tv-bench/tizen/config.xml tools/tv-bench/tizen/icon.png /tmp/tvb-tizen/

tizen package -t wgt -s <nom-du-profil-de-certificat> -- /tmp/tvb-tizen
sdb connect <IP-du-téléviseur>
sdb devices                                   # relève le nom de l'appareil
tizen install -n /tmp/tvb-tizen/*.wgt -t <nom-de-l-appareil>
tizen run -p HcTvBench0.tvbench -t <nom-de-l-appareil>
```

**LG (webOS).** Sur le téléviseur : installer l'application « Developer Mode » depuis le LG Content Store, se connecter avec un compte LG développeur, activer « Dev Mode Status » et « Key Server ». La session expire au bout de quelques dizaines d'heures et retire les applications installées : réinstaller avant chaque séance. Sur le PC : webOS TV CLI (`ares-*`).

```
ares-setup-device                              # ajouter le téléviseur : IP, port 9922, utilisateur prisoner, nom « tv »
ares-novacom --device tv --getkey              # phrase de passe affichée dans l'application Developer Mode
# hébergée
mkdir -p /tmp/tvb-webos && cp tools/tv-bench/webos/appinfo.json tools/tv-bench/webos/icon.png /tmp/tvb-webos/
cp tools/tv-bench/heberge.html /tmp/tvb-webos/index.html   # puis remplacer ADRESSE_DU_PC
# ou embarquée
mkdir -p /tmp/tvb-webos && cp -R tools/tv-bench/dist/. /tmp/tvb-webos/ && cp tools/tv-bench/webos/appinfo.json tools/tv-bench/webos/icon.png /tmp/tvb-webos/

ares-package /tmp/tvb-webos -o /tmp
ares-install --device tv /tmp/com.herocraft.tvbench_1.0.0_all.ipk
ares-launch --device tv com.herocraft.tvbench
ares-inspect --device tv --app com.herocraft.tvbench   # facultatif : inspecteur distant
```

## 5. Déroulé

1. Écran d'accueil : appuyer sur **OK**. Ce geste déverrouille aussi l'audio. Ensuite, ne plus toucher la télécommande.
2. Un cadre en haut à gauche indique le palier, la phase (mise en régime 2 s, mesure 10 s) et les images par seconde.
3. Paliers, sur la graine `s42` : P0 canvas vide ; P1 terrain ; P2 + kit ; P3 + 4 héros ; P4 + eau FACTICE ; P5 + sol lourd FACTICE ; P6 + textures de données réécrites ; P7 / P8 / P9 + 100 / 500 / 2 000 particules ; P10 + 2 400 quads de pluie FACTICE ; P11 + bloom ; P12 scène P3 à l'échelle de rendu 1,5 ; P13a / P13b anticrénelage coupé puis demandé ; P14 / P15 / P16 audio à 8 / 16 / 32 voix ; P17 calque HTML plein écran ; P18 dix générations de carte ; puis la scène complète (P11) sur les graines `s1` et `s10`.
4. « FACTICE » signale une charge qui imite un coût futur (l'eau, le sol texturé, la pluie n'existent pas encore) : son aspect ne compte pas, seul son coût compte.
5. Un palier qui plante est noté « ÉCHEC » avec le message, et la page passe au suivant.
6. Touche **Retour** : arrêt après le palier en cours, récapitulatif partiel.
7. À la fin : tableau récapitulatif. **Le photographier en entier.** Flèche bas : JSON complet (à photographier aussi si le résultat n'est pas parvenu au PC).

Si l'essai précédent s'est arrêté sans finir (téléviseur figé, redémarré), l'écran d'accueil le signale avec le palier en cause : le noter dans la grille.

Remplir ensuite `GRILLE.md`. Refaire l'essai une seconde fois après un redémarrage complet du téléviseur.

## 6. Ce que mesure la page

- **i/s moy.** : images par seconde moyennes ; **médiane**, **p95** : écart entre deux images (médiane et 95e centile), en ms ; **> 20 ms**, **> 33 ms** : part des images plus lentes que ces seuils ; **max** : la pire image.
- **draw calls**, **triangles** : coût de la scène vu par Babylon. **CPU rendu** : temps passé dans `scene.render` (le travail de la carte graphique n'y est pas).
- **Verdict** : « tient » si médiane ≤ 15 ms, p95 ≤ 20 ms et moins de 1 % d'images au-delà de 33 ms. Les écarts entre images ne descendent jamais sous la période de l'écran (16,7 ms à 60 Hz) : la page relève donc les seuils de médiane et de p95 à 1,05 et 1,2 fois la période mesurée en P0 (17,5 et 20 ms à 60 Hz). Le JSON donne aussi le verdict selon la règle écrite, sans ce relèvement.
- Identité de l'appareil : agent utilisateur, taille d'écran et du canvas, `devicePixelRatio`, WebGL (version, carte graphique, limites, précision `highp`, extensions, formats compressés ASTC / ETC2 / S3TC), audio (fréquence, latences, état), API disponibles, mémoire (`performance.memory`, API Samsung si présente).

## 7. Fichiers

| Fichier | Rôle |
|---|---|
| `index.html`, `src/*.ts` | la page |
| `vite.config.ts` | construction : cible `chrome69`, script classique unique (pas de module ES), chemins relatifs |
| `check-compat.mjs` | contrôle du paquet : syntaxe et API postérieures à Chromium 69 |
| `serve.mjs` | serveur local sans dépendance, reçoit les résultats |
| `apercu.mjs` | essai de bout en bout dans Chromium headless (captures dans `apercu/`) ; `--anciens` retire les API récentes, `--webgl1` coupe WebGL 2, `--retour P4` simule la touche Retour |
| `heberge.html`, `tizen/`, `webos/` | enveloppes d'application, non essayées |
| `GRILLE.md` | grille de relevé à remplir |
