# 08 — Eau, lave et ombrage

> **Avant de vous fier à ce chapitre** : lire les arbitrages et les errata de [SYNTHESE-AMBIANCE.md](SYNTHESE-AMBIANCE.md) (§ 3 et § 4), qui font foi en cas de désaccord.

> Rédigé par IA (Claude Code · Opus 5.5), le 21/12/2026, pour préparer le plan d'ambiance. Non relu par un humain.
> Version installée : `@babylonjs/core` **7.54.3** ; `@babylonjs/materials` (qui contient `WaterMaterial`, `CellMaterial`, `CustomMaterial`) **n'est pas installé**. Chaque API marquée « présente » a été trouvée par grep dans `node_modules/@babylonjs/core`.
> Chapitres voisins : sol, carte de surface et AO → 07 ; flaques, sillages et éclaboussures → 09 ; brume, jour et nuit, lumières dynamiques → 10 ; son de l'eau → 11 ; mesures sur TV → 12.

## En une page

1. **Eau, lave et chutes forment un seul maillage opaque**, animé par un uniform `time` : **+1 draw call**, sans tri ni transparence.
2. **Pas de texture de profondeur** : le cœur connaît `fluidDepth` et la couleur du lit, et la « transparence » se simule par `mix(couleurDuLit, eauProfonde, profondeur)`.
3. **Écume et lueur de lave** viennent d'une distance signée au rivage calculée dans le cœur (chanfrein 3-4, sous-tuile 4×4), rangée dans `overlay.A` (chapitre 07).
4. **Courant** : flow map par sommet (aval de la rivière, lissé), animée par deux phases décalées (Vlachos 2010), soit 2 bruits.
5. **Chutes** : un quad vertical par arête de rivière qui change de palier, dans le même maillage, avec écume au pied.
6. **Toon à 3 bandes et liseré** : un seul code de lumière pour le terrain et le kit en thin instances ; Babylon ajoute seul `INSTANCES` et `THIN_INSTANCES` (vérifié dans `shaderMaterial.js`).
7. **Contour** : coque inversée fusionnée au build dans l'architecture (+0 draw call, ≤ 17 000 triangles) et liseré de palier dans le shader du terrain.
8. **Ombres cuites** dans le cœur en « hauteur d'ombre » par sous-tuile ; blobs en thin instances pour les unités (+1 draw call) ; pas de shadow map.

## État de l'art

### Eau stylisée
**Principe.** L'eau « toon » courante combine une couleur selon la profondeur lue dans la texture de profondeur de la caméra, une écume là où cette profondeur est faible (bruit à seuil) et une distorsion du bruit. La version de Roystan exige en plus une texture de normales rendue par une seconde caméra : deux passes supplémentaires de toute la scène.
**Pour herocraft.** Ces passes coûteraient environ 30 draw calls. Or profondeur, rivage et lit sont connus dans le cœur : on les passe en attributs et dans une texture à la sous-tuile.
- « Toon Water Shader », Roystan, s. d. (Unity 2018.3), https://roystan.net/articles/toon-water/ **[V]**

### `WaterMaterial` de Babylon
**Principe.** Bump map, liste de maillages reflétés et réfractés (`addToRenderList`), vent, hauteur des vagues ; la page ne chiffre pas le coût, mais reflet et réfraction supposent de rendre à nouveau ces maillages dans des cibles **[I]**. Il vient de `@babylonjs/materials`, **absent ici**. À écarter : passes en plus, rendu réaliste contraire au style, nouvelle dépendance.
- « Water Material », Babylon.js Documentation, https://doc.babylonjs.com/toolsAndResources/assetLibraries/materialsLibrary/waterMat **[V]**

### Écoulement par flow map
**Principe.** Un champ 2D de vecteurs déforme les UV selon le temps. Deux phases décalées d'une demi-période, pondérées par `1 − |1 − 2p|` (somme 1), masquent la remise à zéro, pour 2 lectures. Chez Valve (Left 4 Dead 2, Portal 2), la flow map est peinte à environ 4 texels par mètre, et le courant guidait aussi le joueur.
- Alex Vlachos, « Water Flow in Portal 2 », SIGGRAPH 2010, Advances in Real-Time Rendering, https://advances.realtimerendering.com/s2010/Vlachos-Waterflow(SIGGRAPH%202010%20Advanced%20RealTime%20Rendering%20Course).pdf **[E]**
- Jasper Flick, « Texture Distortion » (série Flow), Catlike Coding, https://catlikecoding.com/unity/tutorials/flow/texture-distortion/ **[V]**

### Lave
**Principe.** Émissive, non éclairée : une croûte sombre par bruit à seuil qui s'écoule lentement, des fissures brillantes là où le bruit est bas, une pulsation par `sin(time)`. La lueur sur les alentours passe soit par `GlowLayer` (présent : cible de rendu des émissifs et flou, plusieurs passes), soit par une cuisson dans la couleur du sol selon la distance à la lave. Pratique courante, aucune source vérifiée **[I]**.

### Cel-shading, lumière de bord, instances
**Principe.** On quantifie N·L (`[SPEC-RND-003]` : 1,00 / 0,72 / 0,45 aux seuils 0,50 et 0,15) et on ajoute un liseré de Fresnel `pow(1 − N·V, k)` sur les faces tournées vers le haut. Trois voies dans Babylon :
- **`CellMaterial`** (2 ou 5 niveaux) : bibliothèque de matériaux, **absent**, et ses paliers ne sont pas ceux de la spécification.
- **Material plugin sur `StandardMaterial`** : le `lightFragment` 7.54.3 contient le crochet `#ifdef CUSTOMUSERLIGHTING` → `diffuseBase += computeCustomDiffuseLighting(info, diffuseBase, shadow)`, avec `info.ndl` si `NDOTL` est défini. Un plugin peut donc quantifier la diffusion en gardant couleurs de sommet, atlas, thin instances, brouillard et ombres. Crochet non documenté, vérifié seulement dans le source installé.
- **`ShaderMaterial`** : `#include<instancesDeclaration>` et `#include<instancesVertex>`, puis `finalWorld`. Le matériau pousse alors `#define INSTANCES`, les attributs `world0..3`, `THIN_INSTANCES` si `mesh.hasThinInstances`, et `INSTANCESCOLOR` (attribut `instanceColor`) si le buffer « color » existe (`shaderMaterial.js`, l. 536–545).
- « Material Plugins », Babylon.js Documentation, https://doc.babylonjs.com/features/featuresDeepDive/materials/using/materialPlugins **[V]**
- « Cell material », documentation Babylon.js (site de prévisualisation), https://documentation-6yx6en5g3-babylonjs.vercel.app/toolsAndResources/assetLibraries/materialsLibrary/cellShadingMat **[E]**

### Contours
**Coût sur un décor instancié de 25 à 30 maillages sources :**
- **Coque inversée en second maillage** (copie gonflée, faces arrière, noire) : +1 draw call par maillage source, soit +25 à 30 ; le budget explose.
- **Coque fusionnée au build** dans la même géométrie, marquée par un attribut : +0 draw call, ×2 triangles pour les pièces concernées.
- **`renderOutline`** (`OutlineRenderer`, présent, gère les thin instances : `outlineRenderer.js` l. 123–124) : une passe par maillage, +25 à 30.
- **`enableEdgesRendering`** (`EdgesRenderer`, présent, gère les thin instances) : +1 draw call par maillage, et les arêtes vives du low-poly font beaucoup de bruit.
- **Post-traitement profondeur et normales** : `DepthRenderer` et `GeometryBufferRenderer` (présents) refont une passe de scène (×2 draw calls), puis une passe plein écran de 9 lectures sur environ 2 Mpx.
- Les très larges contours par jump flood sont hors sujet.
- Ben Golus, « The Quest for Very Wide Outlines », Medium, s. d., https://bgolus.medium.com/the-quest-for-very-wide-outlines-ba82ed442cd9 **[E]**

### Ombres
**Principe.** `ShadowGenerator` (présent) rend les porteurs d'ombre dans une carte de profondeur vue depuis la lumière : +1 draw call par maillage source et par rafraîchissement ; PCF en WebGL 2 seulement. La documentation recommande `REFRESHRATE_RENDER_ONCE` pour un monde statique et `QUALITY_LOW` sur petites plateformes. `CascadedShadowGenerator` (présent, WebGL 2, 2 à 4 cartes) vise les grandes profondeurs de champ : inutile pour un diorama fixe. Une ombre « blob » est un disque sombre sous l'unité. Lumière et décor fixes permettent de **cuire** l'ombre portée dans le sol.
- « Shadows », Babylon.js Documentation, https://doc.babylonjs.com/features/featuresDeepDive/lights/shadows **[V]**
- « Cascaded Shadow Maps », Babylon.js Documentation, https://doc.babylonjs.com/features/featuresDeepDive/lights/shadows_csm **[V]**

### Éclairage hémisphérique, gamma, tone mapping
`HemisphericLight` (présente) mélange ciel et `groundColor` selon `ndl = dot(n, dir)·0,5 + 0,5` ; la scène a une hémisphérique de 0,85 et un soleil `(−1, −2, −1)` de 0,95. `ImageProcessingConfiguration` (présente) offre `TONEMAPPING_STANDARD`, `_ACES` et `_KHR_PBR_NEUTRAL`, mais un `ShaderMaterial` ne reçoit **pas** ce traitement. Le `StandardMaterial` travaille en espace gamma sur les valeurs sRGB de `palette.ts` : un tone mapping déplacerait toute la palette, gamme de l'eau comprise.

## Cours

### (a) Trois façons de rendre l'eau de ce jeu

**E1. Dans le shader du terrain** : +0 draw call, +0 échantillonneur (`overlay` du chapitre 07). C'est l'existant, enrichi.
```glsl
// dans le fragment du terrain, si la tuile porte un fluide (poids de couche « eau » > 0,5)
float shore = o.a * 2.0 - 1.0;                         // distance signée, > 0 dans l'eau, en tuiles / 3
float depth = clamp(vFluidDepth * 4.0, 0.0, 1.0);
vec3 col = mix(bedColor, WATER_DEEP, 0.35 + 0.65*depth);
float n = vnoise(g*1.5 + time*vec2(0.05, 0.03));
col = mix(col, FOAM, step(n, 0.6 - shore*3.0) * step(shore, 0.33));
```
L'eau reste à la cote de la dalle, sans relief propre ni chute ; elle « déborde » sur les pentes du mode organique (défaut connu).

**E2. Maillage de fluide séparé et opaque** (recommandé) : +1 draw call pour l'eau **et** la lave, 1 échantillonneur partagé, environ 1 300 triangles au pire.
Un quad par tuile de fluide à la cote de surface, plus les chutes. Attributs : `position`, `color` = (profondeur, type 0/1/2, graine, 0), `uv2` = flow.
```glsl
// vertex : vWorld = (world * vec4(position,1)).xyz ; position.y += 0.03*sin(time*1.3 + vWorld.x*0.9 + vWorld.z*0.7)
// fragment
vec2 flowUV(vec2 g, vec2 f, float t, float ph){ float p = fract(t + ph); return g - f*p; }
void main(){
  vec2 g = gridOf(vWorld); vec4 o = texture(overlay, (g+0.5)/gridSize);
  float shore = o.a*2.0 - 1.0;
  if (vFluid > 0.5) { gl_FragColor = vec4(lava(g, vFlow, time, shore), 1.0); return; }
  float t = time*0.25; float pA = fract(t), pB = fract(t+0.5);
  float wA = 1.0 - abs(1.0 - 2.0*pA), wB = 1.0 - wA;
  float n = wA*vnoise(flowUV(g*1.2, vFlow, t, 0.0)*1.0) + wB*vnoise(flowUV(g*1.2, vFlow, t, 0.5) + 0.37);
  float depth = clamp(vDepth*4.0, 0.0, 1.0);
  vec3 col = mix(vBedColor, WATER_DEEP, 0.35 + 0.65*depth);            // transparence simulée
  col = mix(col, WATER_SHALLOW, smoothstep(0.55, 0.75, n) * 0.25);     // reflets en aplat
  float foam = step(n, 0.75 - shore*4.0) * step(shore, 0.2);           // écume de rive
  col = mix(col, FOAM, foam);
  gl_FragColor = vec4(toon(col, vec3(0,1,0)), 1.0);                    // même code de lumière (d)
}
```
`vBedColor`, couleur du lit calculée par le cœur, passe en attribut (`uv3`) ; `vnoise` est l'include partagé avec le chapitre 07. Coût : 2 bruits, 1 lecture, environ 60 ALU, sur une faible part de l'écran.

**E3. Plan semi-transparent avec reflet de ciel** (lettre de `[SPEC-WAT-003]`) : +1 à 2 draw calls, alpha blending, lit à creuser pour qu'on le voie, reflet par Fresnel vers un dégradé de ciel. Défauts : surdessin et tri contre les roseaux et les pièces en thin instances. Avec réfraction et reflets en cibles de rendu (façon `WaterMaterial`), les draw calls doublent : exclu.

### (b) Distance au rivage et carte d'écoulement, dans le cœur

**Distance signée au rivage** (216×120, 1 octet, `overlay.A`) :
1. Masque fluide F à la sous-tuile, d'après `fluid`.
2. Sources : sous-tuiles de F ayant un voisin 8-connexe hors de F, et inversement.
3. Distance de chanfrein en deux passes (avant puis arrière ; poids 3 orthogonal, 4 diagonal), entière donc déterministe, dans F et hors de F.
4. `A = 128 + clamp(d_dedans/3, 0, 127) − clamp(d_dehors/3, 0, 128)`. Écume et lueur de lave réutilisent ce canal.
Coût : moins de 2 ms.

**Carte d'écoulement** (par sommet du maillage de fluide, 0 octet de texture) :
1. Rivière : direction `aval − amont` normalisée, le long de la chaîne de `riverMap`.
2. Lac : −∇h × 0,1 (différences centrées sur `elevation`), soit une légère dérive ; lave : −∇h × 0,15.
3. Lissage 3×3 restreint au même fluide, vitesse plafonnée à 1, quantification au 1/64 (déterminisme).
4. Coin de quad : moyenne des tuiles du même fluide qui le touchent.
Le TODOLIST P0 (rivière bloquée dans un minimum local, doublon `water.ts`/`fluids.ts`) est un **préalable** : sur une rivière tronquée, l'eau semble remonter.

### (c) Chutes d'eau entre deux paliers
- **Détection** : deux tuiles de rivière consécutives a, b avec `tileTopY(a) > tileTopY(b)`.
- **Géométrie** : un quad vertical sur l'arête commune, de `topY(a)` à `topY(b)`, avancé de 0,02 vers b (pas de lutte de profondeur avec la face de palier), flow (0, −1) × 3 et `color.g = 2` (type « chute »).
- **Shader** : bandes verticales `step(0.5, vnoise(vec2(x*6, y*1.5 + time*3)))` entre eau claire et écume, écume pleine sur le dernier quart.
- **Pied de chute** : le cœur force la distance au rivage à 0 sur 2 sous-tuiles dans b, d'où une écume permanente. Gerbes et particules : chapitre 09.
Coût : 2 triangles par chute, +0 draw call.

### (d) Un matériau toon à 3 bandes partagé par le terrain et le kit
Fragment commun, rangé dans `Effect.IncludesShadersStore["herocraftToon"]` (présent) :
```glsl
uniform vec3 sunDir;     // vers le soleil, normalisé : (1,2,1)/sqrt(6) pour la lumière actuelle
uniform vec3 sunColor, skyColor, groundColor, rimColor; uniform vec3 eyePos;
float band(float ndl){                                  // [SPEC-RND-003] avec anti-crénelage
  float w = fwidth(ndl);
  return mix(0.45, mix(0.72, 1.0, smoothstep(0.50-w, 0.50+w, ndl)), smoothstep(0.15-w, 0.15+w, ndl));
}
vec3 toon(vec3 albedo, vec3 n, vec3 pW){
  float ndl = dot(n, sunDir);
  vec3 amb = mix(groundColor, skyColor, n.y*0.5 + 0.5);            // hémisphérique
  vec3 lit = albedo * (amb*0.35 + sunColor*band(ndl)*0.75);
  float rim = pow(1.0 - max(dot(n, normalize(eyePos - pW)), 0.0), 4.0) * step(0.2, n.y);
  return lit + rimColor * rim * 0.25;                               // liseré doré sur les arêtes hautes
}
```
**Pour que les instances fonctionnent** (voie `ShaderMaterial`) :
- Vertex : `#include<instancesDeclaration>` dans les déclarations, `#include<instancesVertex>` en début de `main`, puis `vec4 pW = finalWorld * vec4(position,1.0); vNormal = normalize(mat3(finalWorld) * normal);`.
- Options : `attributes: ["position","normal","uv","color"]` et `uniforms: ["world","viewProjection","time", …]`. **`world` est obligatoire** : `instancesVertex` calcule `finalWorld = world * finalWorld` en mode `THIN_INSTANCES`.
- La recoloration par instance passe par `thinInstanceSetBuffer("color", f32, 4)`, lue sous `#ifdef INSTANCESCOLOR` via l'attribut `instanceColor`.
- Les matrices miroir (déterminant négatif) mélangées aux autres inversent les faces : elles sont à proscrire dans le kit (chapitre 04).
- Ce qu'on perd par rapport au `StandardMaterial` : brouillard, plans de coupe, traitement d'image et ombres Babylon. Il faut refaire ce dont on a besoin ; le brouillard relève du chapitre 10.

**Voie plugin, à essayer d'abord** : un `ToonPlugin extends MaterialPluginBase` fixe `NDOTL` et `CUSTOMUSERLIGHTING` dans `prepareDefines` et fournit, dans `CUSTOM_FRAGMENT_DEFINITIONS`, `computeCustomDiffuseLighting(info, diffuseBase, shadow)` qui renvoie `info.diffuse / max(info.ndl, 1e-3) * band(info.ndl) * shadow` ; ce crochet *remplace* l'addition par défaut, et exige aussi `computeCustomSpecularLighting` si `SPECULARTERM` est défini. Le liseré s'injecte dans `CUSTOM_FRAGMENT_BEFORE_FOG`. Posé sur `kit_atlas` et `terrain_mat`, il laisse intacts thin instances, atlas et couleurs de sommet. **Risques** : le crochet n'est pas documenté (un test de compilation et une capture de référence le gardent) ; l'hémisphérique y passe aussi, avec un `ndl` remappé sur [0, 1], et il ne faut quantifier que la directionnelle.

Les bandes restent lisibles si les albédos suivent le chapitre 07 (f).

### (e) Contour : option retenue et coût
- **Kit** : coque inversée **fusionnée au build** (script Node existant), pour l'architecture seulement (murs, poteaux, angles, bâtiments). On duplique les sommets, on les pousse de 0,02 le long de la normale lissée, on inverse l'ordre des indices et on marque `uv.x += 10`. Le fragment rend `OUTLINE_COLOR` si `uv.x > 5` ; l'élimination des faces arrière reste active. Coût : **0 draw call**, +17 000 triangles au plus (plafond mesuré de l'architecture). Props et végétation s'en passent : toon et liseré suffisent à leur silhouette.
- **Terrain** : sans géométrie. Le cœur marque les bords de dalle qui dominent une tuile plus basse (attribut de sommet) ; le shader assombrit 0,04 tuile : `col *= mix(1.0, 0.55, edge * (1.0 − smoothstep(0.0, 0.04, distBord)))`.
- **Repli** : `renderOutline` sur 3 à 5 maillages choisis (+3 à 5 draw calls) si la coque fait des artefacts aux angles.

### (f) Ombres cuites dans le sol
**Donnée** : une « hauteur d'ombre » S par sous-tuile (`overlay.G`, [0 ; 8] unités, pas de 0,031) ; un point de cote y est à l'ombre si `y < S`. Sol, kit et unités la lisent par leur position monde : c'est ce qui permet à une pièce de recevoir l'ombre d'une autre sans shadow map.

**Algorithme (cœur)** :
1. Champ d'occultation H à la sous-tuile, comme pour l'AO (07, d) ; 70 % de la hauteur pour le feuillage.
2. Vers le soleil, L = (1, 2, 1)/√6. Sur la grille : `dx = Lx`, `dy = −Lz` (gy = −z), pente `k = Ly / |Lxz| ≈ 1,41`, soit un soleil à 54,7°.
3. Pour chaque sous-tuile p, on avance vers le soleil par pas de 0,25 tuile jusqu'à `(Hmax − H(p))/k` (environ 4,5 tuiles, 18 pas pour Hmax ≈ 6,3) et on garde `S(p) = max_q (H(q) − k·dist(p, q))`.
4. Shader : `float sh = smoothstep(-0.1, 0.1, S - pW.y); ndl = min(ndl, mix(1.0, 0.1, sh));` L'ombre tombe dans la **bande basse** du toon plutôt qu'en assombrissement arbitraire.
**Coût** : environ 0,5 M de lectures, 3 à 5 ms à la génération ; 0 draw call, 0 échantillonneur et 0 octet en plus (`overlay`).
**Destruction ou construction** : on recalcule l'empreinte prolongée de 4,5 tuiles à l'opposé du soleil, puis `engine.updateTextureData` ; moins de 1 ms.
**Limites** : les unités mobiles ne projettent rien, d'où des blobs en thin instances (un disque, +1 draw call pour toutes les unités, dessiné après le terrain via `renderingGroupId`). À la sous-tuile, les silhouettes sont crénelées à 0,25 tuile : acceptable pour un mur, grossier pour une clôture. Un soleil mobile (chapitre 10) impose un recalcul à chaque pas (quelques ms), donc des pas discrets. Pour un mouvement continu, le repli est `ShadowGenerator` en `RENDER_ONCE` rafraîchi à la demande : environ +30 draw calls par rafraîchissement et une carte de 2048² (16 Mo en R32F).

## Comparatif pour herocraft

| Option | Rendu | Draw calls ajoutés | Échantillonneurs | Mémoire textures | Coût fragment sur TV | Déterminisme côté cœur | Effort |
|---|---|---|---|---|---|---|---|
| E1 eau dans le terrain | plat, écume, pas de chute | 0 | 0 (overlay partagé) | 0 | faible | total | 2 j |
| **E2 maillage de fluide opaque** | écume, flux, chutes, lave | **+1** | 1 (partagé) | 0 | faible (petite surface) | total | 5 j |
| E3 plan transparent | lit visible, reflet simulé | +1 à 2 | 1 à 2 | ≈ 0 | moyen (surdessin) | total | 6 j et tri |
| `WaterMaterial` | réaliste | ×2 environ (cibles de rendu) | 3 et plus | 2 cibles de rendu | élevé | — | dépendance absente |
| Toon par plugin | 3 bandes et liseré | 0 | 0 | 0 | faible | — | 2 j |
| Toon `ShaderMaterial` | idem | 0 | 0 | 0 | faible | — | 4 j (brouillard à refaire) |
| Contour coque fusionnée | net sur l'architecture | 0 | 0 | 0 | +17 k triangles | au build | 2 j |
| Contour post-traitement | uniforme | ×2 (passe de profondeur) + 1 | 2 | 1 cible plein écran | élevé | — | 3 j |
| Ombre cuite (hauteur d'ombre) | ombres de murs et de relief | 0 | 0 (overlay) | 0 en plus | négligeable | total | 3 j |
| Ombres blob des unités | contact au sol | +1 | 0–1 | ≈ 0 | négligeable | — | 0,5 j |
| `ShadowGenerator` `RENDER_ONCE` | ombres fines | +≈ 30 à chaque rafraîchissement | 1 | 16 Mo | moyen (PCF) | non | 1 j |
| CSM | ombres fines dynamiques | +30 × 2 à 4 par image | 1 | 2 à 4 cartes | élevé | non | — |

**Recommandation.** **E2** : un seul maillage opaque pour l'eau, la lave et les chutes, nourri par la distance au rivage et la flow map du cœur. Il apporte écume, courant, chutes et lave animée pour **+1 draw call** sans tri, et respecte l'intention de `[SPEC-WAT-003]` (plan séparé, écume, ondulation), la semi-transparence étant simulée par la couleur du lit. Pour l'ombrage : un **code toon unique** posé par plugin sur les deux `StandardMaterial` existants (repli : `ShaderMaterial` avec les includes d'instances), un **contour fusionné au build** sur l'architecture et des **ombres cuites en hauteur d'ombre**, avec des blobs pour les unités. Total : +2 draw calls, soit une scène vers 28 à 37 pour un budget de 60.

## Ce qui ne se mesure pas ici

- L'écume à seuil et la croûte de lave se lisent-elles « BotW » ? À juger sur captures et en vidéo, sur des graines à rivière, lac et volcan choisies d'avance.
- Le crénelage des bandes toon et du contour de 0,02 sur un scaler de TV 4K.
- La fréquence d'image quand l'eau couvre une grande part de l'écran (marais) sur un GPU Mali ou PowerVR.
- Direction, longueur et dureté des ombres cuites face à la lumière choisie au chapitre 10 : décision humaine.

## Pièges connus

- **`world` absent des uniforms** : les thin instances s'affichent toutes à l'origine (voir `instancesVertex`).
- **Fluide sur pente en mode organique** : le maillage plat traverse le terrain ; creuser le lit (TODOLIST P0) ou garder E1 pour ce mode.
- **Hémisphérique quantifiée par erreur** : elle écrase les faces verticales, qui ne reçoivent qu'elle (voir `STEP_FACE_TINT`).
- **Tone mapping activé** : il déplace la palette et invalide le test des teintes de l'eau.
- **Lueur de lave sur le sol** : la teinte obtenue doit rester hors de 160°–260°, comme tout sol sec.
- **Lutte de profondeur** : chute contre face de palier, eau contre dalle de même cote ; décaler de 0,02 ou abaisser la dalle.

## À lire en premier

1. « Material Plugins », Babylon.js Documentation (15 min), puis lecture de `Shaders/ShadersInclude/lightFragment.js` autour de `CUSTOMUSERLIGHTING` (10 min).
2. Jasper Flick, « Texture Distortion », Catlike Coding (30 min) : la flow map à deux phases, pas à pas.
3. « Toon Water Shader », Roystan (20 min) : écume par seuil de bruit ; remplacer sa texture de profondeur par la distance au rivage du cœur.
4. « Shadows », Babylon.js Documentation (15 min) : `RENDER_ONCE`, le PCF et leurs coûts, pour l'option de repli.
5. Alex Vlachos, « Water Flow in Portal 2 », SIGGRAPH 2010 (20 min) : la flow map comme outil de lisibilité du chemin.
