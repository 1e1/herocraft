# 09 — Tapissage vivant : traces, humidité, débris, particules, végétation qui ploie

> **Avant de vous fier à ce chapitre** : lire les arbitrages et les errata de [SYNTHESE-AMBIANCE.md](SYNTHESE-AMBIANCE.md) (§ 3 et § 4), qui font foi en cas de désaccord.

> Rédigé par IA (Claude Code · Opus 5.5), le 21/12/2026. Non relu par un humain.
> Sujets voisins traités ailleurs : sol peint, splatting, triplanaire, AO cuite → chapitre 07 ; eau, lave, cel-shading, contours, ombres → chapitre 08 ; météo, brume, lumière, lisibilité → [chapitre 10](10-atmosphere-meteo-lumiere.md) ; son → chapitre 11 ; Smart TV, état client/serveur, jeux de référence → chapitre 12.
> API Babylon vérifiées par grep dans `node_modules/@babylonjs/core` 7.54.3 ; mention « présente » ou « absente ».

## En une page

1. Le plateau ne fait que 54×30 tuiles : **toute la « mémoire du sol » tient dans une texture RGBA8 de 216×120 (4×4 texels par tuile, 101 Ko)**, écrite côté CPU et envoyée par `RawTexture.update` quelques fois par seconde. Pas de cible de rendu.
2. Le shader du terrain (un `MaterialPluginBase` greffé sur le `StandardMaterial` actuel) la lit par position monde : **zéro draw call ajouté**.
3. Canaux : R usure, G humidité, B couverture (neige ou cendre), A brûlure. Sang et débris passent par des quads instanciés, pas par la carte.
4. L'estompage dépend de la nature du sol (table § Cours b) ; il est calculé dans le cœur pur, en entiers, au pas fixe de la simulation.
5. **Règle** : un état du sol reste cosmétique tant qu'il ne change ni coût de chemin, ni information cachée. Dès qu'il en change, il devient une couche du cœur, autoritaire côté serveur, à 1 octet par tuile.
6. Végétation qui ploie : vent global et poussée des héros dans le vertex shader du kit, 4 positions en uniformes ; aucun coût en draw call.
7. Particules de pas (poussière, éclaboussures) : **deux `ParticleSystem` CPU pour tout le plateau** (un mélange standard, un additif), 300 particules au plus, émission manuelle.
8. Ce qui doit être reproductible : tout ce qui dérive de la graine et des actions de jeu. Particules et ondulations peuvent ne pas l'être.

## État de l'art

### Traces dans une carte de hauteur ou de masque (« trail map »)

**Principe.** Les objets qui marquent le sol (pieds, corps, roues) sont rendus vus du dessous, en orthographique, dans une texture couvrant la zone du joueur ; elle est accumulée d'image en image (ping-pong), filtrée, puis lue par le shader du sol pour assombrir, changer de matière ou déplacer des sommets. Une seconde règle « recomble » la trace (neige qui retombe). La variante bon marché garde un masque en niveaux de gris qui mélange deux matières, sans déplacement.

**Forces / limites.** Expressif, coût indépendant du nombre de marqueurs ; mais au moins deux passes par image, et le déplacement exige une géométrie dense. Le terrain de herocraft a un sommet par tuile : déplacement exclu, ombrage seul.

**Qui.** Batman: Arkham Origins (référence fondatrice), God of War Ragnarök (système refait pour une neige plus profonde), Horizon Zero Dawn: The Frozen Wilds, The Last of Us Part II, Red Dead Redemption 2 (traces décrites comme permanentes). Pour Horizon, TLOU II et RDR2, **aucune source technique primaire trouvée**, seulement presse et crédits.

**Références.**
- *Deformable Snow Rendering in Batman: Arkham Origins*, Colin Barré-Brisebois (WB Games Montréal), GDC 2014, https://www.gdcvault.com/play/1020177/Deformable-Snow-Rendering-in-Batman ; diapositives https://www.slideshare.net/colinbb/gdc2014-deformable-snow-rendering-in-batman-arkham-origins **[E]**.
- *Santa Monica's Senior Programmer on How God of War Ragnarök's Snow System Was Made*, 80.lv, 2023, https://80.lv/articles/santa-monica-s-senior-programmer-on-how-god-of-war-ragnar-k-s-snow-system-was-made **[E]**.
- *Rendering God of War Ragnarök*, Stephen McAuley, GDC 2023, https://sms.playstation.com/media/documents/GOWR_Stephen_Mcauley_RenderingGOWR_GDC23.pdf **[E]**.
- *Creating Snow Deformation System for Large Terrains in Godot*, 80.lv, https://80.lv/articles/creating-snow-deformation-system-for-large-terrains-in-godot **[E]** : carte 1024² à 12,5 cm par texel, terrain ombré seul, **et le gameplay lit la même carte pour ralentir le joueur** (cas du § Cours c).
- *Red Dead Redemption 2 Tech Analysis*, GamingBolt, 2018, https://gamingbolt.com/red-dead-redemption-2-tech-analysis-animations-physics-post-processing-effects-weather-systems-and-more **[E]**.
- *Creating Snow Trails in Unreal Engine 4*, Kodeco, https://www.kodeco.com/5760-creating-snow-trails-in-unreal-engine-4 **[E]**.

### Carte de données écrite par le CPU

**Principe.** Zone petite, marqueurs peu nombreux : on « tamponne » les empreintes dans un tableau d'octets en JavaScript et on téléverse le tableau en texture. Babylon offre `RawTexture.CreateRGBATexture` et `RawTexture.update(data)` (présentes), ou `DynamicTexture` (présente) qui passe par un canevas 2D puis `update()` **[V]**. Pour herocraft, 103 680 octets : négligeable à 10 Hz.

**Forces / limites.** Aucune passe de rendu ; état lisible par le cœur, sérialisable, déterministe. Limite : 4 texels par tuile donnent des taches, pas des empreintes nettes.

**Références.** *Dynamic Textures*, documentation Babylon.js, https://doc.babylonjs.com/features/featuresDeepDive/materials/using/dynamicTexture **[V]**. `RawTexture` : lue dans les `.d.ts` installés.

### Décalques

**Principe.** Les **décalques maillés** (`MeshBuilder.CreateDecal`, présent) découpent un morceau du maillage cible : un draw call par décalque, exclu ici. Les **cartes de décalques** (`MeshUVSpaceRenderer`, présent, depuis 5.49) dessinent dans une texture en espace UV appliquée par plugin : « beaucoup plus rapides », mais une texture de plus par maillage, pas d'effacement sélectif, UV uniques obligatoires **[V]**. Le terrain a des UV uniques (`terrain-mesh.ts:186`) : possible, au prix d'une cible de rendu.

**Référence.** *Decals*, documentation Babylon.js, https://doc.babylonjs.com/features/featuresDeepDive/mesh/decals **[V]**.

### Végétation animée par le vertex shader

**Principe.** Chaque sommet est déplacé selon sa hauteur au-dessus du pied (poids nul au sol) : mouvement principal lent (vent global) et détail rapide. L'interaction ajoute une poussée radiale loin de positions connues (joueurs). Crysis remplace les sinus par des ondes triangulaires lissées ; Ghost of Tsushima génère l'herbe sur le GPU et pilote le vent par heuristiques plus que par physique.

**Références.**
- *Vegetation Procedural Animation and Shading in Crysis*, Tiago Sousa (Crytek), GPU Gems 3, ch. 16, 2007, https://developer.nvidia.com/gpugems/GPUGems3/gpugems3_ch16.html **[E]**.
- *Procedural Grass in 'Ghost of Tsushima'*, Eric Wohllaib (Sucker Punch), GDC 2021, https://gdcvault.com/play/1027214/ **[E]**.
- *Blowing from the West: Simulating Wind in 'Ghost of Tsushima'*, Bill Rockenbeck, GDC 2021, https://gdcvault.com/play/1027350/Blowing-from-the-West-Simulating **[E]**.
- *Material Plugins*, documentation Babylon.js, https://doc.babylonjs.com/features/featuresDeepDive/materials/using/materialPlugins **[V]** : depuis 5.0, fonctionne avec `StandardMaterial` ; points d'injection `CUSTOM_VERTEX_DEFINITIONS`, `CUSTOM_VERTEX_MAIN_END`, `CUSTOM_FRAGMENT_DEFINITIONS`, `CUSTOM_FRAGMENT_BEFORE_FRAGCOLOR`… ; **les noms d'injection ne sont pas garantis d'une version à l'autre**.
- *Thin Instances*, documentation Babylon.js, https://doc.babylonjs.com/features/featuresDeepDive/mesh/copies/thinInstances **[V]** : attributs par instance via `thinInstanceRegisterAttribute` (présente), tout ou rien à l'affichage.

### Systèmes de particules de Babylon

| Système | Simulation | Draw calls | Points notables (doc **[V]**) |
|---|---|---|---|
| `ParticleSystem` (présent) | CPU | 1 par système **[I]** | `manualEmitCount`, `startPositionFunction`, feuille de sprites (`isAnimationSheetEnabled`), `noiseTexture`, `preWarmCycles` |
| `GPUParticleSystem` (présent) | GPU, *transform feedback* WebGL2 | 1 par système **[I]** | `IsSupported` ; **pas** de `manualEmitCount`, ni sous-émetteurs, ni émetteurs maillés, ni gradients de taille initiale ; repli auto sur CPU |
| `SolidParticleSystem` (présent) | CPU, réécrit la géométrie à chaque `setParticles()` | 1 | « un seul maillage modifiable affiché en un draw call » ; aucun comportement fourni |
| Thin instances animées en shader | GPU, sans état | 1 par maillage source | mouvement fonction du temps et d'une graine d'instance ; pas d'émission dynamique |

**Références.** *Particle System Intro* https://doc.babylonjs.com/features/featuresDeepDive/particles/particle_system/particle_system_intro **[V]** ; *GPU Particles* https://doc.babylonjs.com/features/featuresDeepDive/particles/particle_system/gpu_particles **[V]** ; *An Introduction To The Solid Particle System* https://doc.babylonjs.com/features/featuresDeepDive/particles/solid_particle_system/sps_intro **[V]**. `ParticleHelper.CreateAsync` (présente) télécharge ses modèles sur le réseau : à proscrire sur TV.

### Chemins de désir, tas de feuilles, écoulement visible

Les chemins de désir sont l'accumulation lente du canal d'usure ; aucun jeu documenté trouvé, c'est une conséquence directe de la carte d'état **[I]**. Les tas de feuilles et décombres persistants se font en instances (un maillage source « tas » dans le kit), posées par le cœur. L'écoulement visible (écume fléchée, brindilles portées) suppose une direction de courant par tuile : **le cœur n'en stocke pas aujourd'hui** (`TileData` a `isRiver` mais pas de sens) ; elle se dérive par plus forte pente de `elevation`. Le rendu de la surface de l'eau est au chapitre 08.

## Cours

### a) La carte d'état du sol

**Résolution.** 4×4 texels par tuile → **216×120**. Un héros 2×2 couvre 8×8 texels : assez pour une tache de passage orientée, pas pour une empreinte. Monter à 8×8 par tuile (432×240, 405 Ko) n'apporte rien sous une caméra à 46 unités.

**Canaux (RGBA8, 0–255).**

| Canal | Sens | Écrit par | Lu par |
|---|---|---|---|
| R usure | herbe couchée, terre tassée, ornière | pas des héros et des monstres | teinte vers `PATH_WAY`, baisse de saturation |
| G humidité | boue, flaque, sol mouillé | pluie (ch. 10), éclaboussure, gué | assombrissement ×(1 − 0,35 g), reflet spéculaire stylisé si g > 0,7 |
| B couverture | neige **ou** cendre selon un uniforme de climat | météo, volcan | mélange vers blanc ou gris ; l'usure la creuse (B −= k·R) |
| A brûlure | sol noirci | feux, lave, sorts | mélange vers noir chaud |

Sang et débris ne vont pas dans la carte : ce sont des événements ponctuels, mieux rendus par une liste de quads instanciés (1 draw call, plafond de 128, FIFO).

**Stockage.** Le cœur pur tient la vérité dans un `Uint8Array(216*120*4)` sans dépendance WebGL (`[SPEC-SYS-003]`). Le rendu crée une fois `RawTexture.CreateRGBATexture(data, 216, 120, scene, false, false, Texture.BILINEAR_SAMPLINGMODE)` et appelle `tex.update(data)` quand un drapeau « sale » est levé, **au plus 10 fois par seconde**.

**Lecture dans le shader du terrain** (plugin de matériau, injections vérifiées dans la doc, pas dans le source) :

```glsl
// CUSTOM_FRAGMENT_DEFINITIONS
uniform sampler2D groundState;
uniform float coverIsAsh; // 0 neige, 1 cendre
// CUSTOM_FRAGMENT_BEFORE_FRAGCOLOR  (Standard : la couleur s'appelle `color`)
vec2 uvS = vec2((vPositionW.x + 27.0) / 54.0, (15.0 - vPositionW.z) / 30.0);
vec4 s = texture2D(groundState, uvS);
vec3 c = color.rgb;
c = mix(c, c * vec3(0.92, 0.85, 0.75), s.r * 0.6);          // usure
c *= 1.0 - 0.35 * s.g;                                       // humidité
c = mix(c, mix(vec3(0.95), vec3(0.35), coverIsAsh), s.b * (1.0 - s.r));
c = mix(c, vec3(0.12, 0.08, 0.06), s.a * 0.8);              // brûlure
color.rgb = c;
```

Correspondance monde → texture tirée de `[SPEC-MAP-002]` : centre de tuile `X = x − 26,5`, `Z = −(y − 14,5)`. Vérifié dans `Shaders/default.*.js` installés : `vPositionW` est toujours déclaré et rempli par le shader Standard, et les quatre points d'injection utilisés ici existent.

**Coût par image.** 0 draw call, 0 cible de rendu, 1 échantillonnage de texture par fragment de terrain, ≈ 100 Ko téléversés au plus 10 fois par seconde. Le même échantillonnage, branché sur le matériau du kit, permet de saupoudrer neige et cendre sur les pièces (B seulement, pondéré par la normale vers le haut).

### b) Accumulation et estompage selon le sol

Mise à jour en entiers à 10 Hz dans le cœur. Tampon d'un pas : `R += gain` sous l'empreinte, plafonné à 255 ; puis décroissance `v -= ceil(v * taux)` ou `v -= pas` fixe.

| Sol (lithologie / biome) | Gain d'usure par pas | Demi-vie de l'usure | Humidité : séchage | Couverture | Remarque |
|---|---|---|---|---|---|
| Herbe (PLAINS, FOREST) | faible (8) | ~2 min, l'herbe se redresse | moyen (~60 s) | neige tient | 30 passages → chemin de désir : plancher d'usure persistant à 60 |
| Terre (ALLUVIUM) | moyen (16) | ~10 min | lent (~3 min), devient boue | neige tient | boue si G > 180 |
| Boue (SWAMP, ALLUVIUM humide) | fort (32) | ~20 min | très lent | rare | traces les plus lisibles |
| Sable (SANDSTONE) | fort (24) | ~45 s, s'éboule | rapide (~20 s) | rare | |
| Roche (GRANITE, METEORIC) | nul | — | rapide (~15 s) : flaques seulement en creux | fine pellicule | pas de trace |
| Neige (couverture B) | B −= 48 | recomble au rythme de la chute (ch. 10) | — | — | creuse la couverture, pas R |
| Cendre (VOLCANIC, couverture) | B −= 32 | recomble si le volcan est actif | — | — | |

Toutes les valeurs sont **des propositions** à régler sur captures. Le rendu interpole entre deux mises à jour en lissant l'uniforme de temps, pas les données.

### c) Cosmétique ou gameplay

**Règle proposée.** Un état reste client tant qu'il n'a aucun effet sur les règles : ni coût de déplacement, ni ligne de vue, ni information que les joueurs n'auraient pas autrement. Dès qu'il en a un (boue qui ralentit, traces qui trahissent un monstre, brûlure qui empêche de construire), il passe dans le cœur sous forme d'une couche **par tuile, 1 octet**, simulée au pas fixe par le serveur et transmise ; le client garde sa carte fine 4×4 pour l'aspect, alimentée par la couche autoritaire plus ses propres détails.

| Exemple | Côté | Pourquoi |
|---|---|---|
| Herbe couchée, poussière, éclaboussures | client | aucun effet de règle |
| Usure de surface (chemin de désir) | client tant que le pathfinding l'ignore | si un jour « les chemins coûtent moins », serveur |
| Boue (G > seuil sur terre) | **serveur** | coût de chemin `[SPEC-NAV]` |
| Traces de monstres | **serveur** | révèle une information |
| Brûlure, cendre épaisse | serveur si elle bloque `buildable` | règle de construction |

**Format compact.** Couche autoritaire : `Uint8Array(1620)` par canal de jeu (1,6 Ko). Synchronisation : à la connexion, l'instantané compressé (le zlib de `node:` réduit une carte presque vide à quelques centaines d'octets **[I]**) ; ensuite des deltas `{tick, index de tuile (u16), canal (u8), valeur (u8)}` = 4 octets + tick par lot. Rejeu : l'état se recalcule à partir de la graine et du journal des actions, puisque l'estompage est un calcul entier au pas fixe.

**Continuité vers la carte voisine.** Seule la bande de raccord (5 colonnes, `[SPEC-TRN-002]`) hérite : on copie les canaux G et B des colonnes 49–53 vers 0–4 de la carte suivante, atténués par la même rampe d'Hermite ; R et A repartent à zéro (les héros n'ont pas marché là). Une carte revisitée retrouve son état si le serveur l'a gardé ; sinon elle repart de la graine.

### d) Herbe et feuillage qui ploient

Le kit n'a qu'un `StandardMaterial` partagé ; un plugin y ajoute, côté sommets :

```glsl
// CUSTOM_VERTEX_DEFINITIONS
uniform vec4 windParams;   // xy direction, z force, w temps (s)
uniform vec4 heroes[4];    // xz position monde, w rayon (0 = absent)
uniform float sway;        // 0 rochers, murs ; 0,15 arbres ; 0,35 herbe
// CUSTOM_VERTEX_MAIN_END
vec3 wp = worldPos.xyz;   // calculé plus haut par le shader Standard (instances comprises)
float h = clamp(position.y / 1.5, 0.0, 1.0); h *= h;        // pied immobile
float phase = dot(wp.xz, vec2(0.37, 0.21)) + windParams.w * 1.3;
vec2 bend = windParams.xy * windParams.z * (0.6 + 0.4 * sin(phase));
for (int i = 0; i < 4; i++) {
  vec2 d = wp.xz - heroes[i].xz;
  float k = heroes[i].w > 0.0 ? 1.0 - smoothstep(0.0, heroes[i].w, length(d)) : 0.0;
  bend += normalize(d + 1e-4) * k * 0.8;
}
wp.xz += bend * sway * h;
gl_Position = viewProjection * vec4(wp, 1.0);
```

`sway` par maillage source : `bindForSubMesh` lit `mesh.metadata` ; les pièces sont posées par leur base (`kit-renderer.ts:5`), donc `position.y` local est bien une hauteur au-dessus du pied. Les ombres éventuelles (ch. 08) ne suivront pas le ploiement sans `shadowDepthWrapper` (présent) : acceptable à cette amplitude. Herbe nouvelle : un maillage « touffe » de 6 triangles en thin instances = 1 draw call ; 1 500 touffes = 9 000 triangles, **à arbitrer** contre les 85 000 réservés au kit.

### e) Budget de particules

| Système | Type | Mélange | Capacité | Émission | Draw calls |
|---|---|---|---|---|---|
| Pas : poussière, éclaboussure, neige soulevée, cendre | `ParticleSystem` CPU | standard | 200 | `manualEmitCount` à chaque pas, position posée par `startPositionFunction` sur le héros concerné ; cellule de feuille de sprites choisie selon le sol | 1 |
| Étincelles, braises de pas sur lave | `ParticleSystem` CPU | additif | 100 | idem | 1 |
| Débris et sang persistants | thin instances de quads | standard | 128 | posés par événement | 1 |
| Brindilles sur rivière | thin instances animées en shader | standard | 64 | aucune : trajectoire = f(temps, graine, direction de courant) | 1 |

Total : **4 draw calls, 300 particules vivantes au plus**. Un seul système par mode de mélange suffit pour tous les héros puisque l'émetteur peut être déplacé à chaque émission. `GPUParticleSystem` n'apporte rien à cette échelle et ne gère pas `manualEmitCount`.

### f) Déterminisme

**Reproductible** (graine + journal des actions) : couches autoritaires par tuile, tas de feuilles et décombres posés par le générateur, direction de courant, positions des touffes (hachage de x, y, comme `legacy-props.ts`). **Libre** : particules, ondulation, poussée sur l'herbe, détail fin 4×4 de la carte client. Jamais de `Math.random` dans le cœur ; toléré au rendu pour la seconde liste.

## Comparatif pour herocraft

| Option | Rendu | Draw calls | Particules | Cibles de rendu | Mémoire | Coût TV | Déterminisme | Effort |
|---|---|---|---|---|---|---|---|---|
| **Carte d'état CPU 216×120 + plugin terrain** | taches douces, pas de relief | 0 | 0 | 0 | 101 Ko | très faible | total (cœur) | moyen |
| Trail map par cible de rendu (façon Batman) | traces nettes | +2 passes / image | 0 | 2 (ping-pong) | 2 × RTT | moyen | non (GPU) | élevé |
| Cartes de décalques `MeshUVSpaceRenderer` | décalques nets | 1 passe par ajout | 0 | 1 par maillage | 1 texture terrain | faible à moyen | non | moyen |
| Quads de débris instanciés | nets, ponctuels | 1 | 0 | 0 | faible | faible | oui | faible |
| Vent et poussée en vertex shader (plugin kit) | vivant | 0 | 0 | 0 | nulle | faible | n/a | faible |
| 2 `ParticleSystem` CPU à émission manuelle | poussière, éclats | 2 | ≤ 300 | 0 | faible | faible | non (cosmétique) | faible |
| `GPUParticleSystem` | idem, masse | 1 par système | 10⁴+ | 0 | moyenne | inconnu sur TV | non | faible |

**Recommandation.** Carte d'état CPU + plugin sur le matériau du terrain, plugin de vent sur le matériau du kit, deux `ParticleSystem` CPU, débris en thin instances : **4 draw calls et 1 texture pour l'ensemble du chapitre**, aucune cible de rendu. C'est le seul choix dont l'état vit dans le cœur, donc qui reste vrai quand le serveur autoritaire arrivera. La trail map GPU n'a de sens que pour un grand monde défilant, ce que herocraft n'est pas.

## Ce qui ne se mesure pas ici

- Le coût réel de `texture2D` supplémentaire et des boucles du vertex shader sur un GPU de téléviseur Tizen ou webOS (fill rate en 4K).
- La fréquence de téléversement tolérable sans saccade sur TV (10 Hz est une hypothèse).
- Si une usure à 4 texels par tuile se lit comme un chemin ou comme une salissure, et le bon gain d'usure : jugement sur captures, à 3 m.
- La taille minimale perçue des particules de pas sous la caméra à 46 unités.

## Pièges connus

- Points d'injection des plugins et nom de la couleur finale (`color` en Standard, `finalColor` en PBR) **non garantis entre versions** : figer la version de Babylon et tester le plugin.
- `RawTexture` : l'argument `invertY` et l'axe `Z = −(y − 14,5)` inversent facilement la carte ; tester avec une tuile marquée dans un coin.
- `GPUParticleSystem` : pas de `manualEmitCount` ni de sous-émetteurs ; ne pas le choisir pour des rafales de pas.
- `ParticleHelper.CreateAsync` charge des fichiers distants : interdit hors ligne.
- Le ploiement déplace les sommets mais pas la boîte englobante des thin instances : garder une amplitude < 0,3 unité ou rafraîchir la boîte avec marge.
- Ne pas faire dépendre une règle d'une valeur de la carte fine client : seule la couche par tuile du cœur fait foi.

## À lire en premier

1. *Material Plugins*, doc Babylon.js — 20 min. Le mécanisme de tout ce chapitre.
2. *Deformable Snow Rendering in Batman: Arkham Origins*, diapositives GDC 2014 — 30 min. Le modèle mental des traces.
3. *Creating Snow Deformation System for Large Terrains in Godot*, 80.lv — 15 min. Carte de traces lue aussi par le gameplay.
4. *Vegetation Procedural Animation and Shading in Crysis*, GPU Gems 3 ch. 16 — 25 min. Ploiement principal et de détail.
5. *Particle System Intro* puis *GPU Particles*, doc Babylon.js — 20 min. Ce que chaque système sait faire et ne fait pas.
