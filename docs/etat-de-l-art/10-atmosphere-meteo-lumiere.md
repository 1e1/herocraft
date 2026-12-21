# 10 — Atmosphère, météo, lumière et lisibilité

> **Avant de vous fier à ce chapitre** : lire les arbitrages et les errata de [SYNTHESE-AMBIANCE.md](SYNTHESE-AMBIANCE.md) (§ 3 et § 4), qui font foi en cas de désaccord.

> Rédigé par IA (Claude Code · Opus 5.5), le 21/12/2026. Non relu par un humain.
> Sujets voisins : sol peint et AO cuite → chapitre 07 ; eau, lave, cel-shading, contours, ombres portées → chapitre 08 ; traces, particules de pas, végétation qui ploie, carte d'état du sol → [chapitre 09](09-tapissage-vivant.md) ; son → chapitre 11 ; Smart TV, état client/serveur → chapitre 12.
> API Babylon vérifiées par grep dans `node_modules/@babylonjs/core` 7.54.3 ; mention « présente » ou « absente ».

## En une page

1. Sur un diorama vu à 46 unités, **le brouillard par distance de Babylon teinte tout le plateau presque uniformément** : il ne sert qu'à « refroidir » le fond. La brume utile est **de hauteur**, calculée dans le shader du terrain, comme les ombres de nuages : zéro draw call.
2. Tout dérive d'un **état d'atmosphère de 12 octets** (heure, météo, intensité, vent, graine) tiré de la graine du secteur et de l'état de la carte précédente.
3. **N feux sans N lumières** : une carte de lumière de plateau 108×60 écrite côté CPU à 15 Hz, lue par le terrain et le kit, plus un halo additif instancié (1 draw call). Les matériaux gardent 2 lumières.
4. Pluie, neige, cendre, pollen : **quads instanciés animés dans le shader** (1 draw call, 0 simulation CPU). Fumées et braises : 2 `ParticleSystem` CPU.
5. Jour/nuit : **l'heure change entre deux cartes, pas pendant** ; le soleil ne tourne pas, seules les rampes de couleur varient. Rien de cuit ne casse.
6. Niveau recommandé : « vivant », environ **+5 draw calls, ≤ 2 400 quads et 400 particules, 3 petites textures, aucune cible de rendu, aucun post-traitement** (tonalité, LUT et vignette passent par le traitement d'image du matériau).
7. **Budget de lisibilité** : opacité cumulée des effets ≤ 0,25 sur le squelette, ≤ 0,10 sur héros, objectif et portes ; contraste de luminance marchable / infranchissable ≥ 1,5:1 et héros / sol ≥ 3:1 à toute heure (propositions).
8. Un masque de lisibilité par tuile, calculé dans le cœur, plafonne chaque effet dans les shaders ; une sonde sur captures vérifie les seuils.

## État de l'art

### Brume et brouillard

**Brouillard de scène.** `scene.fogMode` (présent) : `FOGMODE_NONE`, `EXP`, `EXP2`, `LINEAR`, avec `fogDensity` (0,1 par défaut), `fogStart`/`fogEnd`, `fogColor` **[V]**. Il dépend de la distance à la caméra. Sous la vue canonique (`camera.ts` : rayon 46, plongée ≈ 34° sur l'horizon), le bord sud du plateau est à ~35 unités et le bord nord à ~60 **[I, calcul approché]** : l'écart est faible, le brouillard devient une teinte globale. Utile en `LINEAR` léger pour fondre le socle dans le fond, pas plus. Désactivable par maillage (`AbstractMesh.applyFog`, présent) ou par matériau (`Material.fogEnabled`, présent) : à couper sur les héros.

**Brume de hauteur analytique.** La densité décroît exponentiellement avec l'altitude, `d(y) = a·e^(−b·y)`, ce qui donne une intégrale fermée le long du rayon, pour le prix d'une division de plus ; les fonds collectent la brume. Une teinte de brume orientée vers le soleil simule la diffusion sans passe supplémentaire **[V]**. Dans un diorama, la version simplifiée « épaisseur sous un plafond » (`clamp((plafond − y) / épaisseur)`) suffit et se calcule aussi dans le cœur, tuile par tuile.

**Nappes de brume.** Quelques quads horizontaux instanciés, texture douce, défilement lent : 1 draw call, mais du *overdraw* (fill rate) sur toute leur surface.

**« God rays ».** `VolumetricLightScatteringPostProcess` (présent) : passe interne en cible de rendu, `ratio`, `passRatio`, `samplesNum` à 100 par défaut **[V]** — trop cher pour une TV. Alternative : quelques quads additifs en biais, instanciés.

**Références.** *Environment*, doc Babylon.js, https://doc.babylonjs.com/features/featuresDeepDive/environment/environment_introduction **[V]** ; Inigo Quilez, *Fog*, https://iquilezles.org/articles/fog/ **[V]** ; *Volumetric Light Scattering Post Process*, doc Babylon.js, https://doc.babylonjs.com/features/featuresDeepDive/lights/volumetricLightScattering **[V]**.

### Précipitations, fumées, braises

**Principe.** Trois familles : (1) particules CPU (`ParticleSystem`, 1 draw call par système **[I]**) pour les sources localisées (feu, cheminée du volcan) ; (2) GPU (`GPUParticleSystem`, transform feedback WebGL2 **[V]**) au-delà de quelques milliers ; (3) **quads instanciés sans état**, position = fonction du temps et d'une graine d'instance repliée dans une boîte couvrant le plateau (`p = fract(graine + vitesse·t) · taille`) : coût CPU nul, idéal pour pluie, neige, cendre, pollen. La pluie en espace écran ignore le relief et se lit mal en vue plongeante **[I]**.

**Références.** *Particle System Intro* et *GPU Particles*, doc Babylon.js (cf. chapitre 09) **[V]** ; *Thin Instances*, https://doc.babylonjs.com/features/featuresDeepDive/mesh/copies/thinInstances **[V]**.

### Vent, bannières, tissus

**Principe.** Un champ global (direction + force) modulé par un bruit lent pour les rafales, injecté en uniforme partout : végétation (chapitre 09), bannières, fumées (`gravity` et `noiseTexture` des particules, présents), précipitations inclinées. Bannières : sommets déplacés selon la distance au mât, ondes triangulaires lissées à la Crysis. Ghost of Tsushima simule le vent par heuristiques plutôt que par physique.

**Références.** Tiago Sousa, *Vegetation Procedural Animation and Shading in Crysis*, GPU Gems 3 ch. 16, 2007, https://developer.nvidia.com/gpugems/GPUGems3/gpugems3_ch16.html **[E]** ; Bill Rockenbeck, *Blowing from the West: Simulating Wind in 'Ghost of Tsushima'*, GDC 2021, https://gdcvault.com/play/1027350/Blowing-from-the-West-Simulating **[E]**.

### Nuages et leurs ombres

**Principe.** Une texture de bruit répétable, échantillonnée en position monde décalée par le vent au fil du temps, multiplie l'éclairage du terrain et du kit. Aucun nuage n'est dessiné : la caméra ne voit pas le ciel. Technique courante des jeux de stratégie vus de haut **[I]** ; aucune source primaire lue.

### Cycle jour/nuit

**Principe.** Rampes de couleur (soleil, ambiance, brume) indexées par l'heure, et lumière directionnelle qui tourne. La rotation casse tout ce qui est cuit : AO ou ombres dans les couleurs de sommet, cartes d'ombre figées (`RenderTargetTexture.REFRESHRATE_RENDER_ONCE`, présent ; à relancer par `resetRefreshCounter()`, présent ; usage décrit sur le forum Babylon **[E]**). La nuit menace la lisibilité : la « nuit américaine » (jour assombri et bleui, lumières locales chaudes) garde les formes lisibles **[I]**.

### Lumières dynamiques

**Babylon.** Un matériau gère **4 lumières par défaut** (`maxSimultaneousLights`, présent) ; plus de lumières = shaders plus gros, parfois incompatibles avec les GPU modestes ; par défaut chaque maillage est éclairé par chaque lumière ; `range` limite la portée des points et spots, `includedOnlyMeshes`/`excludedMeshes` (présents) filtrent **[V]**. Aucun éclairage groupé (« clustered ») dans 7.54.3 (`Lights/clusteredLightContainer` **absent**).

**Alternatives.** (1) Halo additif : un quad face caméra par source, instancié, 1 draw call ; ne touche pas le sol. (2) Lumière cuite par sommet : gratuite, statique. (3) **Carte de lumière de plateau** basse résolution, écrite par le CPU et lue par les shaders : scintillement possible, coût indépendant du nombre de sources. `StandardMaterial.lightmapTexture` (présent) existe mais attend des UV de lightmap ; un plugin en position monde est plus simple pour le kit.

**Référence.** *Introduction To Lights*, doc Babylon.js, https://doc.babylonjs.com/features/featuresDeepDive/lights/lights_introduction **[V]**.

### Post-traitements

`DefaultRenderingPipeline` (présent) : MSAA/FXAA, bloom, aberration chromatique, profondeur de champ, traitement d'image (courbes, LUT, contraste, exposition, tonalité), vignette, grain, netteté ; il « crée une texture de post-traitement plein écran » et le flou de profondeur coûte selon sa force **[V]**. Sans pipeline, `ImageProcessingConfiguration` (présent) applique tonalité, `colorGradingTexture` (LUT), `colorCurves` et `vignetteEnabled` **dans le shader du matériau** quand `applyByPostProcess` est faux **[I, comportement déduit des propriétés]** : aucune passe. Un effet « maquette » (tilt-shift) n'existe pas tel quel : il faudrait `DepthOfFieldEffect` (présent) ou un flou maison, donc plusieurs passes plein écran en 4K.

### Lisibilité tactique

- Riot, *Clarity in League*, 12/03/2021, https://www.leagueoflegends.com/en-us/news/dev/clarity-in-league/ **[V]** : « la silhouette est la chose la plus importante pour reconnaître un champion » ; « le bruit visuel s'additionne vite » ; « l'attention qu'un effet attire doit correspondre à son importance » ; les bords d'une zone dangereuse doivent rester « toujours visibles ».
- Riot, */dev: League's VFX Style Guide*, 2017 **[E]** (page redirigée) : objectifs « clarté du jeu, encombrement minimal » ; « l'impact visuel représente l'impact en jeu ».
- *Ensure no essential information is conveyed by a fixed colour alone*, Game Accessibility Guidelines, https://gameaccessibilityguidelines.com/ensure-no-essential-information-is-conveyed-by-a-colour-alone/ **[V]** : doubler la couleur par forme ou motif ; 8 à 10 % des hommes ont du mal avec rouge/vert ; tester au simulateur à 100 % de sévérité ; orange contre bleu tient pour les trois daltonismes courants.
- W3C, *Understanding Success Criterion 1.4.11: Non-text Contrast*, https://www.w3.org/WAI/WCAG21/Understanding/non-text-contrast.html **[V]** : 3:1 pour les objets graphiques nécessaires à la compréhension ; ratio `(L1 + 0,05)/(L2 + 0,05)`, luminance `0,2126 R + 0,7152 G + 0,0722 B` linéarisée.
- Android Developers, *Design for TV*, https://developer.android.com/design/ui/tv/guides/foundations/design-for-tv **[V]** : distance moyenne de 3 m ; éléments assez grands pour être vus de loin.
- Warcraft III et Into the Breach réservent la saturation aux unités et aux zones de danger **[I]**.

## Cours

### a) L'état d'atmosphère

```ts
interface AtmosphereState {      // 12 octets sérialisés
  hour: number;        // u8, 0..23 — fixe pendant une carte
  weather: Weather;    // u8 : CLEAR | CLOUDY | RAIN | STORM | SNOW | FOG | ASH | POLLEN
  intensity: number;   // u8, 0..255
  windDir: number;     // u8, 256 directions
  windForce: number;   // u8
  cloudCover: number;  // u8
  seed: number;        // u32 : bruit des nuages, rafales, graines d'instances
  flags: number;       // u16 : cataclysme actif (cendre, vapeur, lueur du rift)
}
```

Tout le reste dérive de cet état par des fonctions pures du cœur : rampes de couleur, densité et plafond de brume, taux de précipitations, vitesse des nuages, nombre de quads actifs, couleur d'ambiance.

**Transmission.** `next = stepAtmosphere(prev, Hash32(sectorSeed ^ ATMO_SALT), biomeDeSortie, cataclysme)` : l'heure avance d'un cran fixe (par exemple +2 h), la météo suit une chaîne de Markov dont les probabilités dépendent du biome (marais : brume ; hauts plateaux : neige), l'intensité bouge d'au plus ±64 pour éviter les sauts, le vent tourne d'au plus 45°. Même entrée, même sortie : le serveur et les clients s'accordent sans transmettre autre chose que les 12 octets, qui entrent dans le message de passage de `[SPEC-TRN-003]`. Pendant une carte, seuls `intensity` et `windForce` varient, par une courbe tirée de `seed`. À l'arrivée, le rendu interpole sur 3 s depuis l'état précédent.

### b) Trois niveaux

| Niveau | Contenu | Draw calls ajoutés | Particules / quads | Textures | Cibles de rendu | Post |
|---|---|---|---|---|---|---|
| **1 Sobre** | brume de hauteur, ombres de nuages, rampes jour/nuit, carte de lumière, halos de feux | +1 (halos) | 0 / ≤ 64 halos | lumière 108×60, bruit 128², masque 54×30 | 0 | 0 (tonalité et vignette dans le matériau) |
| **2 Vivant** | niveau 1 + précipitations instanciées, fumée et braises CPU, bannières au vent, 1 nappe de brume | +5 | ≤ 400 / ≤ 2 400 quads | + 1 atlas de particules 256² | 0 | 0 ; LUT dans le matériau |
| **3 Riche** | niveau 2 + bloom demi-résolution, rayons en quads additifs, flou de bords « maquette » | +6 et passes plein écran | idem | idem | 4 à 6 **[I]** | `DefaultRenderingPipeline` |

### c) La carte de lumière de plateau

**Résolution.** 2×2 texels par tuile → **108×60 RGBA8** (26 Ko). RGB = lumière ajoutée (échelle ×2 dans le shader, pour dépasser 1). A = altitude de surface de la tuile normalisée, statique, pour atténuer la lumière avec la hauteur au-dessus du sol.

**Sources.** Poses dont la pièce est un feu de camp, une torche ou une lanterne (lues dans `placements`) ; tuiles `fluid === 'LAVA'` ; tuiles du rift ou du cratère ; plus tard, sorts. Chaque source : position (tuile + décalage), couleur, rayon, intensité, graine de scintillement.

```ts
// côté rendu, 15 Hz ; base = lave + cataclysme, précalculée à la carte
function updateLightMap(t: number) {
  buf.set(base);                                   // copie 26 Ko
  for (const s of sources) {                       // 20 à 60 sources
    const f = 0.85 + 0.15 * flicker(s.seed, t);    // bruit 1D, pas Math.random
    const r = s.radius * 2;                        // en texels
    for (let ty = s.ty - r; ty <= s.ty + r; ty++)
      for (let tx = s.tx - r; tx <= s.tx + r; tx++) {
        const d2 = ((tx - s.tx) ** 2 + (ty - s.ty) ** 2) / (r * r);
        if (d2 >= 1 || outside(tx, ty)) continue;
        const k = s.intensity * f * (1 - d2) * (1 - d2);   // chute douce
        addClamped(buf, tx, ty, s.r * k, s.g * k, s.b * k);
      }
  }
  lightTex.update(buf);                            // RawTexture, ~26 Ko
}
```

Coût : 40 sources × rayon 3 tuiles ≈ 40 × 169 texels ≈ 7 000 additions, moins de 0,1 ms. Le scintillement à 15 Hz suffit ; le shader lisse en filtrage bilinéaire.

**Lecture** (plugin de matériau, terrain et kit, même code) :

```glsl
vec2 uvL = vec2((vPositionW.x + 27.0) / 54.0, (15.0 - vPositionW.z) / 30.0);
vec4 L = texture2D(boardLight, uvL);
float above = max(vPositionW.y - L.a * groundScale, 0.0);
float k = 1.0 - smoothstep(0.0, 2.5, above);        // une torche n'éclaire pas un toit
color.rgb += baseColor.rgb * L.rgb * 2.0 * k * nightBoost;
```

`nightBoost` va de 0,4 à midi à 1,0 la nuit : les feux se voient la nuit sans délaver le jour. Les halos additifs (1 draw call) donnent la source elle-même. Les deux lumières actuelles (hémisphérique + soleil) restent les seules lumières Babylon.

### d) Ombres de nuages et brume de hauteur, zéro draw call

Dans le même plugin, après l'éclairage :

```glsl
uniform vec4 cloudParams;  // xy décalage (vent × t), z échelle, w couverture
uniform vec4 fogParams;    // x plafond, y épaisseur, z densité max, w plafond de lisibilité
uniform vec3 fogColor;
uniform sampler2D cloudNoise, legibility;   // bruit 128² répétable ; masque 54×30
float n = texture2D(cloudNoise, vPositionW.xz * cloudParams.z + cloudParams.xy).r;
float shade = smoothstep(1.0 - cloudParams.w, 1.0 - cloudParams.w + 0.25, n);
float m = texture2D(legibility, uvL).r;           // 1 = squelette, objectif, porte
float maxA = mix(fogParams.w, 0.10, step(0.75, m)); // proposition, cf. § e
color.rgb *= 1.0 - min(0.30 * shade, maxA);
float fogA = clamp((fogParams.x - vPositionW.y) / fogParams.y, 0.0, 1.0) * fogParams.z;
color.rgb = mix(color.rgb, fogColor, min(fogA, maxA));
```

Le masque de lisibilité est produit par le cœur à partir du squelette et des réserves (`reserved`), en octets : 0 libre, 128 squelette, 255 héros / objectif / porte / sortie. Héros exclus de la brume (`applyFog = false` et pas de plugin).

### e) Budget de lisibilité (propositions)

| # | Mesure | Seuil proposé | Où le vérifier |
|---|---|---|---|
| L1 | Opacité cumulée brume + ombre de nuage + précipitations au-dessus d'une tuile du squelette | ≤ 0,25 | cœur : brume et nuage sont des fonctions de l'altitude et de la graine, calculables par tuile ; précipitations : couverture moyenne des quads |
| L2 | Idem au-dessus d'un héros, de l'objectif, d'une porte, d'une sortie | ≤ 0,10 | cœur + capture |
| L3 | Contraste de luminance (formule WCAG) entre la moyenne d'une tuile marchable et celle d'une tuile infranchissable voisine, après tous les effets | ≥ 1,5:1, à toute heure et toute météo | capture : projeter le centre de chaque paire de tuiles à l'écran, moyenner 5×5 pixels |
| L4 | Contraste héros / sol sous ses pieds | ≥ 3:1 (WCAG 1.4.11) | capture |
| L5 | Saturation (HSV) des effets d'ambiance | ≤ 0,35 ; saturation > 0,6 réservée aux héros, à l'objectif et aux dangers (lave) | revue de palette, test unitaire sur les rampes |
| L6 | Luminance moyenne des tuiles du squelette la nuit | ≥ 60 % de celle du jour | capture jour/nuit, même graine |
| L7 | Aucune teinte de sol éclairé par la carte de lumière dans la plage de la lave ni de l'eau (160°–260°, test existant) | 0 tuile | test unitaire sur rampe × lumière max |
| L8 | Les seuils L3 et L4 tiennent après simulation deutéranopie et protanopie | oui | capture filtrée |

Sonde proposée : pour 6 graines choisies d'avance × 4 états d'atmosphère (clair midi, pluie, brume, nuit), capturer avec et sans effets, mesurer L1–L4, L6, L8 ; toute violation fait échouer la sonde.

### f) Jour/nuit sans casser la lisibilité ni le cuit

1. **L'heure ne change qu'au passage de carte** ; pendant une partie sur une carte, la lumière est stable : les joueurs apprennent la lecture du plateau une fois.
2. **Le soleil garde sa direction** ; seules sa couleur et son intensité suivent l'heure. L'AO et les teintes de falaise cuites (chapitre 07) restent justes ; une éventuelle carte d'ombre en `REFRESHRATE_RENDER_ONCE` n'est jamais à recalculer.
3. **Nuit américaine** : ambiance bleutée relevée, soleil devenu « lune » froide à 35 % ; la carte de lumière (§ c) porte le contraste chaud/froid. L6 borne l'assombrissement.
4. Aube et crépuscule = rampes plus chaudes et brume plus haute, rien d'autre.
5. Rampes stockées en table de 24 entrées dans le cœur, testées par L5 et L7.

### Réactions aux cataclysmes

Volcan : `ASH` forcé autour du cône (couverture du canal B, chapitre 09), braises additives, colonne de fumée CPU, lave dans la base de la carte de lumière. Rift : lueur froide le long des tuiles du rift dans la carte de lumière, vapeur en quads instanciés. Cratère : poussière en suspension, faible lueur du cœur de minerai, couleur hors de la plage de l'eau.

## Comparatif pour herocraft

| Option | Rendu | Draw calls | Particules | Cibles de rendu | Mémoire | Coût TV | Déterminisme | Effort |
|---|---|---|---|---|---|---|---|---|
| Brouillard de scène `EXP2` | teinte globale | 0 | 0 | 0 | 0 | nul | oui | nul |
| **Brume de hauteur + nuages dans le plugin terrain/kit** | lit le relief | 0 | 0 | 0 | 16 Ko | faible | oui (état) | moyen |
| Nappes de brume en quads | belles, overdraw | 1 | 0 | 0 | faible | moyen | oui | faible |
| N `PointLight` | exact | 0, mais shaders lourds, limite 4 | 0 | 0 | 0 | fort | oui | faible |
| **Carte de lumière CPU + halos instanciés** | doux, scintille | 1 | 0 | 0 | 26 Ko | faible | oui | moyen |
| **Précipitations en quads instanciés** | bonne | 1 | ≤ 2 400 quads | 0 | faible | faible à moyen (overdraw) | oui | faible |
| `GPUParticleSystem` pour la météo | bonne | 1 | 10⁴+ | 0 | moyenne | inconnu | non | faible |
| Bloom / DOF du pipeline | riche | passes plein écran | 0 | plusieurs | ×Mo en 4K | fort | n/a | faible |

**Recommandation.** Niveau 2 « vivant » : brume de hauteur, ombres de nuages, carte de lumière et masque de lisibilité dans un plugin commun au terrain et au kit ; précipitations en quads instanciés ; deux `ParticleSystem` CPU pour fumées et braises ; tonalité, LUT et vignette par le traitement d'image du matériau. Coût : environ +5 draw calls sur une marge d'environ 25, aucune cible de rendu, tout dérivé d'un état de 12 octets reproductible. Le niveau 3 ne s'envisage qu'après mesure sur un vrai téléviseur.

## Ce qui ne se mesure pas ici

- Le coût de l'overdraw des précipitations et des halos en 4K sur un GPU Tizen ou webOS, et le gain d'un `setHardwareScalingLevel` (présent) à 1,5 ou 2.
- Si un bloom demi-résolution tient 60 fps sur TV.
- Les seuils L1–L8 : ce sont des propositions, à confirmer en regardant les captures à 3 m sur un vrai écran, avec et sans réglages d'image du téléviseur (modes « dynamique », surbrillance).
- Le goût : force de la brume, bleu de la nuit, densité de la pluie — décision humaine sur la combinaison exacte vue.
- La perception daltonienne réelle, au-delà de la simulation.

## Pièges connus

- Monter `maxSimultaneousLights` pour des feux : shaders recompilés, plus lourds, parfois refusés par les GPU modestes.
- La lumière additive des feux peut faire basculer un sol vers la teinte de la lave : test L7.
- Les quads de précipitations ont une boîte englobante figée : la régler sur tout le plateau, sinon ils disparaissent par élimination.
- Un post-traitement plein écran en 4K coûte cher même s'il paraît simple ; préférer le traitement d'image dans le matériau.
- `VolumetricLightScatteringPostProcess` : 100 échantillons par défaut ; à éviter sur TV.

## À lire en premier

1. Riot, *Clarity in League* — 15 min. La hiérarchie « importance = attention ».
2. Inigo Quilez, *Fog* — 10 min. Brume de hauteur et teinte vers le soleil.
3. *Material Plugins*, doc Babylon.js — 20 min. Le mécanisme commun des § c et d.
4. *Introduction To Lights*, doc Babylon.js — 10 min. Pourquoi ne pas multiplier les lumières.
5. W3C, *Understanding SC 1.4.11: Non-text Contrast*, et *Game Accessibility Guidelines* (couleur) — 15 min. Les formules du budget de lisibilité.
