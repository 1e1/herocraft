# 11 — Son d'ambiance : état de l'art et cours

> **Avant de vous fier à ce chapitre** : lire les arbitrages et les errata de [SYNTHESE-AMBIANCE.md](SYNTHESE-AMBIANCE.md) (§ 3 et § 4), qui font foi en cas de désaccord.

> `@babylonjs/core` **7.54.3** ; ce qui est dit présent a été trouvé par grep dans `node_modules`. Le dépôt n'a **aucun code audio** (`src/renderer/diorama-scene.ts` crée l'`Engine` sans option `audioEngine`).
> Voisins : surface du sol → `07-sol-relief-texture.md` ; eau, lave → `08-eau-lave-ombrage.md` ; état du sol, particules de pas → `09-tapissage-vivant.md` ; météo, vent → `10-atmosphere-meteo-lumiere.md` ; Smart TV, client/serveur → `12-smart-tv-etat-vivant-references.md`.
> Chiffres de carte : sonde `tools/probes/reports/ambiance/ambiance-emitters.md` (200 graines).

## En une page

1. Le cœur pur déduit de la carte une **liste déterministe d'émetteurs** : en moyenne 34,6 sources ponctuelles après regroupement (p95 52, max 60), plus un fond de vent global.
2. On écrit en **Web Audio nu**, sans le moteur audio de Babylon : le diorama est fixe, il n'y a pas d'auditeur 3D à suivre.
3. Graphe : maître, puis limiteur ; un bus gameplay ; un bus ambiance (lits, boucles, ponctuels) filtré passe-haut à 120 Hz et **atténué par programme** à chaque bruitage de gameplay.
4. Budget : **32 voix au plus** (18 pour l'ambiance, 4 pour les pas, 10 pour le gameplay) ; les boucles en surnombre deviennent « virtuelles ».
5. Spatialisation : le panoramique suit **la position X à l'écran**, réduite à ±0,6. On baisse les sons lointains selon la profondeur et on remonte ceux qui sont près d'un héros. Pas d'écoute mobile.
6. Échantillons courts pour l'eau, le feu, la faune et les pas ; **synthèse par bruit filtré** pour le vent et la pluie. Environ 60 sons, moins de 1,2 Mo téléchargés et moins de 20 Mo décodés.
7. Déverrouillage : **un appui sur OK de la télécommande** à l'écran d'accueil du téléviseur. Un geste fait sur un smartphone ne déverrouille pas le téléviseur.
8. Sans oreille, on teste : les émetteurs, le nombre de voix, les crêtes et le niveau par rendu hors ligne. L'équilibre et la fatigue relèvent d'une **grille d'écoute** fermée.

## État de l'art

### Web Audio API : graphe et nœuds

**Principe.** Un `AudioContext` relie des nœuds : `AudioBufferSourceNode` (lecture d'un buffer, à usage unique, peu coûteux), `GainNode`, `StereoPannerNode` ou `PannerNode` (3D), `BiquadFilterNode`, `ConvolverNode` (réverbération par convolution, coûteuse), `DynamicsCompressorNode`. `AudioWorklet` exécute du code dans le fil audio ; `OfflineAudioContext` rend plus vite que le temps réel.
**Forces / limites.** Le graphe natif ne coûte presque rien en JavaScript. `DynamicsCompressorNode` a **une seule entrée** : pas de side-chain, le ducking se programme. `PannerNode` en `HRTF` convolue avec des réponses mesurées ; `equalpower` est « simple et efficace ». La spécification **n'impose aucun codec** (`decodeAudioData` lit ce que lit `<audio>`). Le buffer décodé est rééchantillonné à la fréquence du contexte, en float32 : 192 Ko par seconde mono à 48 kHz.
- *Web Audio API 1.1*, W3C Working Draft, 22 septembre 2026, https://www.w3.org/TR/webaudio-1.1/ **[V]** (lecture partielle : la règle sur les formats a été lue, la formule du panoramique non)
- *DynamicsCompressorNode*, MDN, https://developer.mozilla.org/en-US/docs/Web/API/DynamicsCompressorNode **[V]**
- *PannerNode: panningModel property*, MDN, https://developer.mozilla.org/en-US/docs/Web/API/PannerNode/panningModel **[V]**
- *BaseAudioContext: decodeAudioData() method*, MDN, https://developer.mozilla.org/en-US/docs/Web/API/BaseAudioContext/decodeAudioData **[V]**
- *Web Audio API best practices*, MDN, https://developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API/Best_practices **[V]**

### Autoplay et déverrouillage

**Principe.** Depuis Chrome 71, un `AudioContext` créé avant tout geste de l'utilisateur démarre à l'état `suspended`. On l'en sort par `resume()` dans un geste (clic, toucher, touche), ou en le créant dans le gestionnaire de ce geste. On suit l'état avec `state` et l'événement `statechange`.
**Limites.** Le geste doit être fait **sur l'appareil qui joue le son**. Une touche de télécommande arrive en `keydown` dans la page du téléviseur, et devrait donc compter comme geste **[I]** ; aucun document Tizen ni webOS ne le confirme. Une application Tizen empaquetée (`.wgt`) suit peut-être une autre politique : ce n'est **pas documenté**. `navigator.getAutoplayPolicy("audiocontext")` est décrit par MDN, mais on ne peut pas compter dessus sur les Chromium des téléviseurs **[I]**.
- *Autoplay guide for media and Web Audio APIs*, MDN, https://developer.mozilla.org/en-US/docs/Web/Media/Guides/Autoplay **[V]**
- *Autoplay policy in Chrome*, Chrome for Developers, 2017, mis à jour en 2018, https://developer.chrome.com/blog/autoplay **[V]** (titre exact non affiché par la page)

### Smart TV : ce qui est documenté et ce qui ne l'est pas

**Tizen.** Chromium M63 (2019) à M130 (2026). « Web Audio API : Yes » dans la table multimédia (colonnes d'années illisibles à l'extraction). Musique : MP3, AAC, Vorbis en Ogg, WAV, FLAC, **pas d'Opus**. En arrière-plan, le **JavaScript est mis en pause** ; rien sur Web Audio.
**webOS.** Chromium 38 (3.x) à 132 (26). Pour Web Audio, renvoi à MDN « mais la compatibilité peut différer ». webOS 25 : MP3, Vorbis `.ogg`, WAV, AAC en MP4, **Opus seulement en `.mkv`**.
**Non documenté :** les codecs de `decodeAudioData` (décodés par Chromium, alors que les tables décrivent le lecteur de la plateforme) ; l'autoplay ; la mémoire des buffers ; le nombre de voix ; `AudioWorklet` (Chromium 66+, donc pas Tizen 2019 **[I]**) ; la latence de sortie.
- *Web Engine Specifications*, Samsung Developer, https://developer.samsung.com/smarttv/develop/specifications/web-engine-specifications.html **[V]**
- *Media Specifications*, Samsung Developer, https://developer.samsung.com/smarttv/develop/specifications/media-specifications.html **[V]**
- *Multitasking*, Samsung Developer, https://developer.samsung.com/smarttv/develop/guides/fundamentals/multitasking.html **[V]**
- *Web API and Web Engine*, webOS TV Developer, https://webostv.developer.lge.com/develop/specifications/web-api-and-web-engine **[V]**
- *AV Format on webOS TV 25*, webOS TV Developer, https://webostv.developer.lge.com/develop/specifications/video-audio-250 **[V]**

### Moteur audio de Babylon

**Dans 7.54.3, les deux moteurs sont présents.** L'ancien (`Audio/` : `Sound`, `SoundTrack`, `WeightedSound`, `AudioEngine`) n'est instancié que si l'option `audioEngine` est passée et le module importé (`engine.common.js:58`) ; `getAudioContext()` est `@deprecated please use AudioEngineV2 instead`. Le nouveau (`AudioV2/`) : `CreateAudioEngineAsync`, `CreateSoundAsync`, `CreateSoundBufferAsync`, `CreateStreamingSoundAsync`, `CreateAudioBusAsync`, `unlockAsync()`, `maxInstances`, `loopStart`/`loopEnd`, `spatial.attach(mesh)`, options `audioContext`, `disableDefaultUI`, `resumeOnInteraction`, bouton `webAudioUnmuteUI` ; le stéréo est un `StereoPannerNode`, le spatial `equalpower` par défaut.
**Apport.** Sons attachés aux maillages, bus, chargement, déverrouillage, plafond d'instances. **Limites ici.** Caméra fixe : le spatial 3D ne sert à rien ; l'API a été remaniée en 8.0 (hérité désactivé par défaut, suffixes `…Async`) ; documentation partielle.
- *Playing Sounds and Music*, Babylon.js Documentation, https://doc.babylonjs.com/features/featuresDeepDive/audio/playingSoundsMusic **[V]**
- *Audio engine breaking change for Babylon.js 8.0*, forum Babylon.js, 2025, https://forum.babylonjs.com/t/audio-engine-breaking-change-for-babylon-js-8-0/56012 **[E]**
- *Part 2: Babylon.js 8.0: Audio, Gaussian Splat and Physics updates*, Windows Developer Blog, 31 mars 2025, https://blogs.windows.com/windowsdeveloper/2025/03/31/part-2-babylon-js-8-0-audio-gaussian-splat-and-physics-updates/ **[E]**

### Audio procédural

**Principe.** Pour Farnell, un son est un processus. Son feu mêle trois couches d'un même bruit blanc : crépitement (impulsions aléatoires, passe-bande à fréquence tirée, 0,2), sifflement (passe-haut 1 kHz modulé lentement, 0,3), grondement (passe-bande 30 Hz saturé, 0,6). Vent : rafales et bruit filtré. Pluie : impulsions et gouttes.
**Sans `AudioWorklet`.** Buffer de bruit en boucle, `BiquadFilterNode` dont fréquence et gain suivent des courbes programmées (`setTargetAtTime`), impulsions planifiées depuis le fil principal avec ~100 ms d'avance : suffisant pour vent, pluie, ruissellement.
**Forces / limites.** Rien à télécharger, variation infinie ; réglage long, rendu vite « synthétique » pour l'eau vive, le feu et la faune.
- *Designing Sound*, Andy Farnell, MIT Press, 2010, ISBN 9780262014410 **[E]**
- *Designing Sound — Practical 11: Fire*, MIT Press, https://mitp-content-server.mit.edu/books/content/sectbyfn/books_pres_0/8375/designing_sound.zip/practical11.html **[V]** ; *Practical 18: Wind*, même site, `…/practical18.html` **[E]**

### Conception d'ambiances de jeu

**Principe.** Trois couches : un **lit** par biome (boucle longue, non spatialisée), des **émetteurs en boucle** posés sur la carte, des **ponctuels dispersés** (le « scatterer » de FMOD tire intervalle et distance entre un minimum et un maximum). Contre la répétition : banques, hauteur et gain aléatoires, départ aléatoire. Au plafond de voix, Wwise rend les moins prioritaires **virtuelles** : suivies, mais plus mixées. Niveaux : environ −24 LKFS en salon, −18 en portable, crête vraie sous −1 dBTP.
- *Working with Instruments* (scatterer), FMOD Studio User Manual, https://www.fmod.com/docs/studio/working-with-instruments.html **[E]**
- *How to get a hold on your voices — Optimizing for CPU, part 1*, Audiokinetic, https://www.audiokinetic.com/en/how-to-get-a-hold-on-your-voices-optimizing-for-cpu-part-1 **[E]**
- *Report ITU-R BS.2434*, ITU, 2018, https://www.itu.int/dms_pub/itu-r/opb/rep/R-REP-BS.2434-2018-PDF-E.pdf **[E]** (−24 ± 2 LKFS console, −18 ± 2 portable)
- *Recommendation ITU-R BS.1770* (mesure de sonie, pondération K), ITU, révision 5, 2023 **[E]**

### Provenance des sons

| Source | Licence exacte | Obligations | Verdict |
|---|---|---|---|
| Freesound, filtre CC0 | CC0 1.0 (le site propose aussi CC BY et CC BY-NC) | aucune ; ne pas se prétendre auteur | **retenu**, filtrer sur CC0 |
| Kenney (packs audio) | CC0, indiqué par pack | aucune | **retenu**, vérifier chaque pack |
| OpenGameArt | variable (CC0, CC BY, CC BY-SA, GPL…) | selon la fiche | CC0 seulement |
| Sonniss GDC Bundle | licence propriétaire v2.0 : commercial autorisé, **sans attribution**, interdit d'entraîner une IA, **interdit de redistribuer les sons en tant que sons** | ne pas publier les fichiers bruts | utilisable, **pas dans un dépôt public** |
| BBC Sound Effects | licence RemArc : usage personnel, éducatif ou de recherche, crédit obligatoire ; commercial via Pro Sound Effects | non commercial | **exclu** |

- *Freesound — Help — Frequently Asked Questions*, https://freesound.org/help/faq/ **[V]**
- *GDC Game Audio Bundle License*, Sonniss, version 2.0 du 27 août 2026, https://sonniss.com/gdc-bundle-license/ **[V]**
- Kenney, pages d'assets (licence CC0), https://kenney.nl/assets/rpg-audio **[E]**
- BBC Sound Effects, licence RemArc **[E]** (le site a refusé la lecture automatique)
- OpenGameArt, FAQ **[I]** (403 à la lecture)

**Registre de provenance.** Un fichier `assets/audio/PROVENANCE.csv` avec une ligne par son : `id, fichier, source, url, auteur, licence, date, sha256 de l'original, transformations`. Un test vérifie que chaque fichier livré a sa ligne et que la licence est dans la liste blanche.

## Cours

### (a) Déduire les émetteurs dans le cœur pur

| Donnée de carte | Type | Catégorie | Rayon (tuiles) | Intensité de base | Priorité |
|---|---|---|---:|---:|---:|
| part de chaque biome (`biomeWeights`) | lit `bed.<biome>` | lit | global | part | 10 |
| part de tuiles exposées (sonde) × vent de l'atmosphère (ch. 10) | `wind` | lit, synthèse | global | 0–1 | 9 |
| `isRiver` | `river` | boucle | 2 | 0,5 | 6 |
| rivière avec une baisse de palier vers l'aval | `waterfall` | boucle | 4 | 0,9 | 8 |
| tuile sèche voisine d'une eau | `shore` | boucle | 2 | 0,3 | 3 |
| `fluid = 'LAVA'` et ses bords | `lava` | boucle | 3 | 0,7 | 7 |
| pièces `gen.campfire`, brasero de palissade | `fire` | boucle | 2 | 0,6 | 7 |
| `gen.banner`, `gen.tent*`, mâts de porte | `cloth` (drisses, toile) | boucle | 1,5 | 0,3 | 2 |
| prop `REEDS` | `reeds` | boucle | 1,5 | 0,25 | 2 |
| bosquet (sonde) | `grove` : oiseaux, écureuils | ponctuel | 3 | 0,4 | 4 |
| rivière, étendue d'eau | `fish` : clapotis de poisson | ponctuel | 2 | 0,3 | 3 |
| cataclysme | `cataclysm` | boucle | rayon du cataclysme | 0,8 | 8 |

Les propositions de détection (exposition au vent, bosquet, chute d'eau) sont celles de la sonde, et restent à valider.

```ts
// src/core/ambiance/emitters.ts — pur, sans DOM, sans Math.random
export type AmbCategory = 'bed' | 'loop' | 'scatter';
export interface AmbEmitter {
  id: string; type: string; category: AmbCategory;
  x: number; y: number;      // barycentre, en tuiles
  radius: number;
  intensity: number;         // entier 0..255
  priority: number;
}
interface Raw { type: string; x: number; y: number; }

export function deriveEmitters(map: GameMap, rules: RuleTable): AmbEmitter[] {
  const raw: Raw[] = [];
  for (const t of map.tiles)                       // ordre y puis x : stable
    for (const r of rules.tile) if (r.test(t, map)) raw.push({ type: r.type, x: t.x + 0.5, y: t.y + 0.5 });
  for (const p of map.dressing.pieces)             // poses d'habillage
    if (rules.piece[p.id]) raw.push({ type: rules.piece[p.id], x: p.x, y: p.y });
  const out: AmbEmitter[] = [];                    // greedyClusters, barycentre : utilitaires purs
  for (const type of rules.order) {                // regroupement glouton, rayon 3 (comme la sonde)
    const r = rules.byType[type];
    for (const grp of greedyClusters(raw.filter(q => q.type === type), 3)) {
      const [cx, cy] = barycentre(grp);
      out.push({ id: `${type}@${Math.round(cx * 2)},${Math.round(cy * 2)}`, type, category: r.category,
        x: cx, y: cy, radius: r.radius, priority: r.priority,
        intensity: Math.min(255, Math.round(255 * r.base * Math.sqrt(grp.length))) });
    }
  }
  return out;                                      // ordre déterministe : type, puis y, puis x
}
```

**Exemple : carte avec rivière, camp et forêt.** Une rivière de 37 tuiles, regroupée en 6 émetteurs `river` d'intensité 180 à 255. Elle a 2 chutes `waterfall` et environ 9 émetteurs `shore`. Le camp donne 1 `fire` (le feu de camp), 1 `fire` de plus pour le brasero de la porte de palissade, à plus de 3 tuiles, et 4 `cloth` (tentes, bannière, mâts). La forêt donne 3 `grove`. Au total, **26 émetteurs ponctuels**, sous la moyenne de 34,6 de la sonde, plus les lits `bed.FOREST` 0,55 et `bed.PLAINS` 0,45 et 1 `wind`. Le test vérifie la même liste pour la même graine, au bit près.

### (b) Architecture du graphe

```
 boucles ─┐                                  ┌─ gameplay (10 voix) ─┐
 lits ────┼─ bus ambiance ─ passe-haut 120 Hz ─ duck ─┐               │
 ponctuels┘   (−10 dB)                               ├─ maître ─ limiteur ─ destination
 pas (4 voix) ──────────────────────────────────────┘
```

```ts
const ctx = new AudioContext();                    // créé à l'écran d'accueil, reprise au premier OK
const dB = (d: number) => 10 ** (d / 20);
const limiter = new DynamicsCompressorNode(ctx, { threshold: -3, knee: 0, ratio: 20, attack: 0.003, release: 0.25 });
const master = new GainNode(ctx); master.connect(limiter).connect(ctx.destination);
const gameplay = new GainNode(ctx); gameplay.connect(master);
const steps = new GainNode(ctx, { gain: dB(-6) }); steps.connect(master);
const duck = new GainNode(ctx); duck.connect(master);
const hp = new BiquadFilterNode(ctx, { type: 'highpass', frequency: 120 }); hp.connect(duck);
const amb = new GainNode(ctx, { gain: dB(-10) }); amb.connect(hp);
const [bedBus, loopBus, scatterBus] = [0, 1, 2].map(() => { const g = new GainNode(ctx); g.connect(amb); return g; });

let duckUntil = 0;                                 // side-chain programmé
export function duckAmbiance(holdS: number, depthDb = -8) {
  const t = ctx.currentTime; duckUntil = Math.max(duckUntil, t + holdS);
  duck.gain.cancelScheduledValues(t);
  duck.gain.setTargetAtTime(dB(depthDb), t, 0.02);  // attaque d'environ 60 ms
  duck.gain.setTargetAtTime(1, duckUntil, 0.35);    // relâche d'environ 1 s
}
```

Chaque bruitage de gameplay appelle `duckAmbiance(durée)`. Pour un salon, on vise un mélange intégré d'environ −24 LUFS et une ambiance seule de 8 à 12 LU plus bas **[I]**.

### (c) Budget de voix

**N = 32** : lits 3, vent 1, boucles 11, ponctuels 3, pas 4 (un par héros), gameplay 10. La sonde compte 34,6 sources ponctuelles en moyenne (max 60) et, même avec 16 voix, en couperait 48 % : il faut choisir. 32 sources font ~100 nœuds, raisonnable pour un Chromium de 2019 **[I]**, à mesurer sur téléviseur.

Priorité, recalculée 4 fois par seconde :
1. Score d'une boucle = `intensité × poids du type × (1 + bonus héros)` ; on garde les 11 meilleures avec **hystérésis** (2 s minimum, un rival doit faire +20 %).
2. Une boucle évincée devient **virtuelle** : on garde `t0`, et au retour on la relance à `(now − t0) mod durée` avec un fondu de 0,5 s.
3. Un ponctuel est **refusé** si ses 3 voix sont prises (jamais de vol pour un oiseau).
4. Un pas vole la voix la plus ancienne **du même héros**.
5. Le gameplay ne vole jamais l'ambiance ; au-delà de 10, il vole sa plus ancienne voix de priorité ≤.

### (d) Spatialisation retenue

L'auditeur ne bouge pas : c'est **l'écran** qui sert de repère. Pour chaque émetteur, on projette `(x, y)` en coordonnées écran normalisées, `sx` et `sy` dans [0, 1], avec `sy = 1` en haut, soit le fond du plateau :

```
pan  = clamp(1,2 · (sx − 0,5) · 2, −0,6, +0,6)            // stéréo étroite pour haut-parleurs de TV
gdB  = −4 · sy                                           // le fond est 4 dB plus bas
     + 3 · max_h near(dist(émetteur, héros h))              // near = 1 sous 3 tuiles, 0 au-delà de 8, lissé entre
     + 20·log10(intensité / 255)
```

Un `StereoPannerNode` par voix (equal-power). Pas de `PannerNode` ni d'HRTF. On fait un `max` et non une moyenne : un héros isolé à gauche ne « tire » pas l'image sonore, il éclaire seulement ses voisins.

### (e) Boucles sans couture et variation

- **Format** : **Ogg Vorbis** (listé par Tizen et webOS). MP3 et AAC ajoutent un silence d'amorce, d'où un clic à chaque tour **[I]** ; repli MP3 avec `loopStart`/`loopEnd` mesurés. Au démarrage, test de `decodeAudioData` sur un fichier de 0,1 s par format.
- **Fabrication** : fondu croisé queue sur tête cuit dans le fichier, coupe au passage par zéro, mono ; durées sans multiple commun (7,3 s, 9,1 s, 11,7 s) contre les battements.
- **Lancement** : `src.start(0, r · durée)`, `playbackRate` 1 ± 0,03. Lit « stéréo » : le même buffer mono deux fois, décalé de durée/2, à pan ±0,4.
- **Ponctuels** : banques de 4 à 6 variantes tirées sans remise, ±1 demi-ton, ±2 dB ; intervalle borné (oiseaux : 4 à 15 s par bosquet audible).
- **Synthèse** : vent = bruit blanc de 2 s généré localement, passe-bande 300–900 Hz, fréquence et gain suivant des rafales tirées toutes les 1 à 3 s ; pluie idem, pilotée par l'état d'atmosphère (`10-atmosphere-meteo-lumiere.md`).

### (f) Pas des héros

| Sol (sonde, `07` couches `wA`/`wB`) | Banque | Variante selon l'état du sol (`09`) |
|---|---|---|
| herbe peinte | `step.grass` | G humidité > 128 → `step.grass.wet` |
| terre battue, humus de forêt | `step.dirt` ; en forêt, brindille ajoutée avec p = 0,15 | B couverture : neige ou cendre → `step.snow` / `step.ash` |
| vase de marais | `step.mud` | — |
| roche striée, dallage | `step.stone` | G > 128 → `step.stone.wet` |
| sable et galets mouillés | `step.gravel` | — |
| basalte et croûte | `step.cinder` | A brûlure → `step.cinder` |
| verre d'impact | `step.glass` | — |
| gué (`isShallowWater`) | `step.splash` | — |

Le cœur prend la couche dominante sous l'empreinte 2×2 (argmax des poids de `wA` et `wB`), puis applique la variante d'état. Les roues utilisent la même table avec des banques `roll.*`. Le pas part de **l'événement de déplacement** du cœur, qui fixe la cadence. Le client y ajoute la variation.

### (g) Déverrouillage

- **Téléviseur** : contexte créé au chargement ; l'écran d'accueil affiche « Appuyez sur OK » ; sur `keydown` (Entrée/OK), `ctx.resume()`.
- **Reprise** : sur `visibilitychange` (page visible) et `statechange` vers `suspended`, tenter `resume()`, sinon réafficher un bandeau discret.
- **Smartphones** : leur geste **ne compte pas** pour le téléviseur ; s'ils jouent un jour des sons, « Rejoindre » déverrouille leur propre contexte.
- **Garde-fou** : rien du gameplay ne dépend du son.

### (h) Testable sans oreille, et page d'écoute

**Automatisable** (Vitest, sonde Chromium sans écran) : liste d'émetteurs stable par graine et bornes de (a) ; voix actives ≤ 32 sur une partie simulée ; rendu `OfflineAudioContext` de 30 s par carte : crête < −1 dBFS, aucun `NaN`, ambiance seule entre −36 et −32 LUFS (pondération K de BS.1770 codée en TypeScript), profondeur du ducking ; raccord de boucle sans saut d'échantillon au-delà d'un seuil.

**Page d'écoute** : vue canonique, choix de graine, interrupteurs par couche (lits, boucles, ponctuels, vent, pas, gameplay), bouton « bruitage de test », vumètre court terme, compteur de voix. Écoute **sur le téléviseur**, à 2,5 m.

**Grille** (oui/non, par graine) :
1. L'eau est-elle identifiable sans regarder l'écran ?
2. Le feu de camp se localise-t-il du bon côté ?
3. Un bruitage de gameplay reste-t-il nettement au-dessus de l'ambiance ?
4. Entend-on une boucle se répéter en 2 minutes ?
5. Un clic au raccord ?
6. Le vent paraît-il synthétique ?
7. Un oiseau est-il trop fréquent ?
8. Les pas changent-ils de manière audible entre herbe et roche ?
9. Fatigue ou agacement après 10 minutes ?
10. Le volume du téléviseur réglé pour le dialogue est-il confortable pour l'ambiance ?

## Comparatif pour herocraft

| Échantillons ou synthèse | Poids | Qualité perçue | Coût CPU sur TV | Variation | Effort |
|---|---|---|---|---|---|
| Échantillons courts + variation | ~1 Mo | haute (eau, faune, feu) | très bas | bonne avec banques | sourcing + registre |
| Synthèse pure | 0 | moyenne, « synthétique » | bas à moyen | infinie | long réglage |
| **Hybride** (vent et pluie synthétisés) | ~1 Mo | haute | bas | bonne | modéré |

| Web Audio nu ou moteur Babylon | Contrôle du graphe | Spatial | Stabilité de l'API en 7.54.3 | Ducking | Dépendance |
|---|---|---|---|---|---|
| **Web Audio nu** | total | à écrire (2 lignes) | norme W3C | à écrire | aucune |
| Babylon `AudioV2` | bus et volume | `attach(mesh)`, inutile ici | API remaniée en 8.0 | à écrire | montée de version |
| Babylon ancien `Sound` | faible | 3D sur auditeur | marqué déprécié | non | désactivé en 8.0 |

| Spatialisation | Lisibilité à 4 | Stabilité | Coût | Piège |
|---|---|---|---|---|
| **X écran + profondeur + bonus héros** | bonne | stable (l'écran est fixe) | 1 panner par voix | bonus mal calibré qui masque le reste |
| Auditeur au barycentre des héros | mauvaise si héros dispersés | l'image « nage » | idem | barycentre dans le vide entre deux groupes |
| Mixage global pondéré | nulle | parfaite | minimal | plateau « à plat », aucune localisation |

**Recommandation.** Web Audio nu, sur l'`AudioContext` du client : aucune 3D à exploiter, et l'API audio de Babylon change entre 7.54 et 8.0. Le cœur publie une liste d'émetteurs déterministe. Le client choisit 11 boucles au plus par score, avec hystérésis et voix virtuelles. Il pan selon X écran, entre ±0,6. Ambiance hybride : échantillons CC0 en Ogg Vorbis pour l'eau, le feu, la faune et les pas, bruit filtré pour le vent et la pluie. Bus ambiance filtré passe-haut et atténué à chaque bruitage. Limiteur au maître. Budget : 32 voix, environ 60 sons, moins de 1,2 Mo téléchargés, moins de 20 Mo décodés (environ 100 s mono à 48 kHz).

## Ce qui ne se mesure pas ici

- Formats réellement décodés par `decodeAudioData` sur Tizen 2019–2026 et webOS 5–26.
- Latence de sortie (haut-parleurs, barre de son), donc décalage image/son.
- Tenue de 32 voix sans craquement sur un téléviseur d'entrée de gamme.
- Déverrouillage par OK dans un `.wgt` Tizen et une application webOS ; état de l'`AudioContext` après une veille.
- Réponse des haut-parleurs et traitements du téléviseur (« son virtuel », « dialogue ») qui peuvent écraser l'ambiance.
- Équilibre, répétition perçue, fatigue : grille de (h).

## Pièges connus

- **Contexte jamais réveillé** : si personne ne touche la télécommande, le jeu entier est muet. L'écran d'accueil doit exiger OK.
- **MP3 en boucle** : silence d'amorce, clic à chaque tour.
- **`Math.random` dans le cœur** casse le déterminisme. Le tirage des ponctuels se fait côté client ; seule la liste d'émetteurs vient de la graine.
- **Une voix par tuile de rivière** : 37 en moyenne, 70 au maximum. Toujours regrouper.
- **Sons Sonniss dans un dépôt public** : c'est une redistribution interdite.
- **Faune décalée** : son et image doivent partir du même événement `{type, trajet, t0}`. Le son est planifié à `t0 + outputLatency`, quand cette valeur est disponible **[I]**.

## À lire en premier

1. *Web Audio API best practices*, MDN — 10 min.
2. *Autoplay guide for media and Web Audio APIs*, MDN — 10 min.
3. *Playing Sounds and Music*, Babylon.js Documentation — 15 min, pour savoir ce qu'on n'utilise pas.
4. *Designing Sound — Practical 11: Fire* et *Practical 18: Wind*, MIT Press — 30 min.
5. *Media Specifications* (Samsung) et *AV Format on webOS TV 25* (LG) — 10 min.
