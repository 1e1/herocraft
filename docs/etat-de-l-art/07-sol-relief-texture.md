# 07 — Sol : relief, texture, coloration

> **Avant de vous fier à ce chapitre** : lire les arbitrages et les errata de [SYNTHESE-AMBIANCE.md](SYNTHESE-AMBIANCE.md) (§ 3 et § 4), qui font foi en cas de désaccord.

> Rédigé par IA (Claude Code · Opus 5.5), le 21/12/2026, pour préparer le plan d'ambiance. Non relu par un humain.
> Version installée : `@babylonjs/core` **7.54.3** ; `@babylonjs/materials` **n'est pas installé**. Chaque API marquée « présente » a été trouvée par grep dans `node_modules/@babylonjs/core`.
> Chapitres voisins : eau, lave, cel-shading, contours, ombres → 08 ; traces, flaques, feuilles, végétation au vent → 09 ; brume, météo, jour et nuit → 10 ; son → 11 ; Smart TV et jeux de référence → 12.

## En une page

1. **Le terrain occupe environ 35 px par tuile à l'écran** (1 920 px pour 54 tuiles). Une texture peinte de 256² qui se répète toutes les 4 tuiles suffit largement : le détail fin serait perdu.
2. **Le terrain doit rester 1 draw call.** Tout ce qu'on ajoute (matériaux, chemins, abords, AO, ombres cuites) passe par son shader, jamais par des maillages en plus.
3. **Le cœur produit une « carte de surface » de 216×120 texels**, soit 4×4 sous-tuiles par tuile, dans trois textures RGBA8 : poids de 8 couches, puis AO, ombre, chemin et rivage. Elle pèse 311 Ko et se met à jour par sous-rectangle (`engine.updateTextureData`).
4. **Les matériaux peints sont rangés dans un tableau de textures** (`RawTexture2DArray`, 8 couches de 256²). Cela coûte 1 échantillonneur et 2,8 Mo non compressés. Les transitions se font par « height blend » sur les deux couches les plus lourdes.
5. **Les faces de palier passent en triplanaire réduit** : sur une face verticale, une seule des trois projections compte. On fait donc 1 lecture, pas 3.
6. **L'AO est cuite dans le cœur** (horizon sur 8 directions, 3 tuiles de portée, pièces du manifeste comprises). Elle est rangée dans la carte de surface, ce qui permet de la recalculer localement quand un objet est détruit.
7. **Chemins et abords sont un canal de masque**, découpé par un bruit dans le shader. Ni `CreateDecal` (1 maillage par décalque) ni decal map (Standard/PBR seulement, UV uniques exigées).
8. **Ordre conseillé** : d'abord la couleur de sommet enrichie, l'AO et le bruit (aucune texture), puis la carte de surface et le tableau de textures, chacun validé sur captures.

## État de l'art

### Splatting multi-matériaux
**Principe.** On mélange N textures de sol selon des poids, portés par les sommets ou par une texture de poids (« splatmap », un canal par matériau). Sous WebGL 2, les couches tiennent dans un `sampler2DArray` : un échantillonneur, couches de même taille. Minimums garantis : 16 unités de texture en fragment, 256 couches par tableau.
**Forces et limites.** Les poids par sommet ne coûtent rien mais suivent le maillage (ici, 1 tuile). La splatmap en est indépendante et se met à jour par sous-rectangle, pour un échantillonneur de plus. Lire N couches = N lectures : on n'en garde que 2.
**Dans Babylon.** `TerrainMaterial` (3 diffuses et une mixMap RGB) et `MixMaterial` sont dans `@babylonjs/materials`, **absent ici**. `RawTexture2DArray` et `ShaderMaterial.setTextureArray` sont présents. WC3 pose des tuiles de sol peintes avec variantes aléatoires (chapitre 05) **[I]**.
- « Terrain Material », Babylon.js Documentation, https://doc.babylonjs.com/toolsAndResources/assetLibraries/materialsLibrary/terrainMat **[V]**
- « WebGL2 Cross Platform Issues », webgl2fundamentals.org, https://webgl2fundamentals.org/webgl/lessons/webgl-cross-platform-issues.html **[V]** (minimums : 16 unités en fragment, 16 en vertex, 32 combinées)
- WebGL 2.0 Specification, Khronos, https://registry.khronos.org/webgl/specs/latest/2.0/ **[E]** (`MAX_ARRAY_TEXTURE_LAYERS` ≥ 256 selon les tables GLES 3.0)

### Trois façons d'écrire un shader de sol dans Babylon
**Principe.** `ShaderMaterial` : on écrit tout, éclairage compris. Les material plugins (`MaterialPluginBase`, présent) injectent du code dans un `StandardMaterial` ou un PBR par des points nommés ; dans le `default.fragment` 7.54.3 : `CUSTOM_FRAGMENT_DEFINITIONS`, `_UPDATE_DIFFUSE`, `_BEFORE_LIGHTS`, `_BEFORE_FOG`, `_BEFORE_FRAGCOLOR`, entre autres. `NodeMaterial` (présent) construit le shader par graphe, avec `TriPlanarBlock` et `BiPlanarBlock` (présents).
**Forces et limites.** Le plugin garde couleurs de sommet, instances, brouillard et traitement d'image, mais la documentation prévient que points d'injection et noms de variables peuvent changer d'une version à l'autre. `ShaderMaterial` est stable mais oblige à tout refaire. `NodeMaterial` se prête mal à la revue et au test.
- « Material Plugins », Babylon.js Documentation, https://doc.babylonjs.com/features/featuresDeepDive/materials/using/materialPlugins **[V]**
- « Shader Material », Babylon.js Documentation, https://doc.babylonjs.com/features/featuresDeepDive/materials/shaders/shaderMaterial **[V]**
- « Available Node Material Blocks » (TriPlanar : position, normal, sharpness, source), documentation Babylon.js (site de prévisualisation), https://documentation-a5um7gq0g-babylonjs.vercel.app/features/featuresDeepDive/materials/node_material/availableNodeBlocks **[E]**

### Projection triplanaire
**Principe.** On projette la texture selon les trois axes du monde et on pondère les trois lectures par la normale élevée à une puissance : ni UV ni étirement sur les verticales, pour 3 lectures par couche (2 en biplanaire).
**Pour herocraft.** Les faces de palier sont verticales et orientées ±x ou ±z : une seule projection compte, choisie par `abs(normal.x) > abs(normal.z)`, soit 1 lecture.
- Ben Golus, « Normal Mapping for a Triplanar Shader », Medium, 2017, https://bgolus.medium.com/normal-mapping-for-a-triplanar-shader-10bf39dca05a **[E]**
- Jasper Flick, « Triplanar Mapping », Catlike Coding, https://catlikecoding.com/unity/tutorials/advanced-rendering/triplanar-mapping/ **[E]**

### Stylisé peint à la main et anti-répétition
**Principe.** Le style BotW/WC3 repose sur des aplats peints peu contrastés, une variation de teinte à grande échelle et un dégradé par altitude (déjà présent : `groundLow` → `groundHigh`). Contre la répétition : deux décalages choisis par un indice lent (2 lectures), décalage et rotation par tuile avec bords fondus (4 lectures), copies de forme Voronoï (9 lectures). Le « stochastic tiling » qui préserve l'histogramme fait mieux, pour 3 lectures et un précalcul.
**Pour herocraft.** À environ 35 px par tuile, la technique à 2 lectures ou un bruit de teinte suffit. La conférence GDC 2017 de BotW cite le terrain parmi les domaines de son mot d'ordre artistique, sans détailler de technique.
- Inigo Quilez, « Texture Repetition », iquilezles.org, s. d. (texte daté « as of 2015 »), https://iquilezles.org/articles/texturerepetition/ **[V]**
- Eric Heitz, Fabrice Neyret, « High-Performance By-Example Noise using a Histogram-Preserving Blending Operator », PACMCGIT 1(2), ACM, 2018, https://hal.archives-ouvertes.fr/LJK/hal-01824773v1 **[E]**
- Brent Burley, « On Histogram-preserving Blending for Randomized Texture Tiling », JCGT 8(4), 2019, https://www.jcgt.org/published/0008/04/02/paper.pdf **[E]**
- H. Fujibayashi, S. Takizawa, T. Dohta, « Change and Constant: Breaking Conventions with The Legend of Zelda: Breath of the Wild », GDC 2017 (compte rendu : https://zeldauniverse.net/2017/03/14/takizawa-explains-how-the-wind-waker-hd-inspired-the-visual-style-for-breath-of-the-wild/) **[E]**

### Transitions : bruit et « height blend »
**Principe.** Un fondu linéaire entre deux matériaux produit une bande floue. Le height blend lit une hauteur dans chaque texture (canal alpha) et ne garde que le matériau qui « dépasse », dans une marge `depth` : le sable s'installe alors entre les pierres. La formule de Mishkinis est : `ma = max(h1+a1, h2+a2) − depth` ; `bi = max(hi+ai − ma, 0)` ; couleur = `Σ ci·bi / Σ bi`, avec `depth = 0,2`. Sans texture, on obtient un effet voisin en ajoutant un bruit au poids avant un `smoothstep` étroit.
- Andrey Mishkinis, « Advanced Terrain Texture Splatting », Game Developer / GameDev.net, 2013, https://www.gamedeveloper.com/programming/advanced-terrain-texture-splatting **[V]**

### Décalques
**Principe.** `MeshBuilder.CreateDecal` (présent) découpe un maillage qui épouse la surface : 1 décalque = 1 draw call, sauf fusion. La decal map (`MeshUVSpaceRenderer`, `DecalMapConfiguration`, `mesh.decalMap` : présents) peint dans une cible de rendu en espace UV (1 024 px par défaut). C'est un plugin Standard/PBR qui exige des UV uniques, or l'UV du terrain (`gx/(W−1)`) est partagée entre une dalle et ses faces de palier. Un masque projeté dans le shader du terrain par la position monde n'a aucun de ces défauts.
- Documentation « Decals » de Babylon.js (site de prévisualisation), https://documentation-a5um7gq0g-babylonjs.vercel.app/features/featuresDeepDive/mesh/decals **[E]** ; signatures lues dans `Meshes/meshUVSpaceRenderer.d.ts` et `Meshes/Builders/decalBuilder.d.ts` (7.54.3).

### Compression de textures
**Principe.** KTX2/Basis stocke un format universel (ETC1S ou UASTC) que `KhronosTextureContainer2` (présent) transcode dans des workers en ASTC, BC7, BC1/BC3 ou RGBA selon le GPU. La page ne cite pas ETC2 en sortie, bien que les constantes ETC2 existent dans le moteur. Le chargement d'un **tableau** de textures KTX2 dans Babylon 7.54.3 n'est pas vérifié **[I]**.
- « KTX2 Compressed Textures », Babylon.js Documentation, https://doc.babylonjs.com/features/featuresDeepDive/materials/using/ktx2Compression **[V]**

## Cours

### (a) Quatre façons de texturer ce terrain

Les fonctions ci-dessous sont écrites en GLSL ES 3.00. Babylon ajoute lui-même l'en-tête et convertit `varying`/`gl_FragColor` sous WebGL 2. `vGrid` vaut la position monde ramenée en coordonnées de grille : `gx = wx + (W−1)/2`, `gy = −wz + (H−1)/2`, centre de tuile = entier (même convention que `tileToWorld`).

**A. Couleur de sommet enrichie, AO cuite et bruit** : 0 échantillonneur, 0 octet de texture, +0 draw call.
Chaque dalle a 4 sommets propres : chaque coin prend la moyenne des tuiles **du même palier** qui le touchent (dégradé dans la dalle, arête de palier franche), multipliée par l'AO du coin.
```glsl
float vnoise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  float a=hash(i), b=hash(i+vec2(1,0)), c=hash(i+vec2(0,1)), d=hash(i+vec2(1,1));
  return mix(mix(a,b,f.x), mix(c,d,f.x), f.y); }
vec3 groundA(vec3 vColor, vec2 g){
  float n = 0.6*vnoise(g*0.35) + 0.4*vnoise(g*1.7);   // 2 octaves, environ 30 ALU
  return vColor * (0.92 + 0.16*n);                     // ±8 % de luminance seulement
}
```

**B. Splat par sommet, 4 textures** : 1 échantillonneur (tableau de 4 couches), 4 × 350 Ko = 1,4 Mo, +0 draw call.
Attribut `vec4 weights` par sommet, moyenné aux coins comme en A.
```glsl
vec3 groundB(vec4 w, vec2 g){
  vec3 c = vec3(0.0);
  for(int i=0;i<4;i++) c += w[i]*texture(layers, vec3(g*0.25, float(i))).rgb;
  return c;                                            // 4 lectures par pixel
}
```
La transition dure toujours une tuile, en ligne droite : elle se voit sur une grille de 54×30.

**C. Carte de surface à la sous-tuile** (recommandée comme cible) : 3 échantillonneurs, soit 2 cartes de poids et 1 tableau, plus 1 carte d'habillage partagée avec le chapitre 08. Mémoire : 311 Ko + 2,8 Mo. +0 draw call.
```glsl
uniform sampler2D wA, wB, overlay; uniform highp sampler2DArray layers; uniform vec2 gridSize;
vec3 groundC(vec2 g, vec3 n, vec3 pW){
  vec2 uv = (g + 0.5) / gridSize;                     // filtrage linéaire, sans mipmap
  vec4 a = texture(wA, uv), b = texture(wB, uv);
  float w[8] = float[8](a.r,a.g,a.b,a.a,b.r,b.g,b.b,b.a);
  int i0=0, i1=1;                                      // les deux couches les plus lourdes
  for(int i=1;i<8;i++){ if(w[i]>w[i0]){ i1=i0; i0=i; } else if(i!=i0 && w[i]>w[i1]) i1=i; }
  vec2 t = abs(n.y) > 0.5 ? g*0.25 : (abs(n.x) > abs(n.z) ? pW.zy : pW.xy)*0.5; // (c)
  vec4 c0 = texture(layers, vec3(t, float(i0)));     // .a = hauteur peinte
  vec4 c1 = texture(layers, vec3(t, float(i1)));
  float ma = max(c0.a + w[i0], c1.a + w[i1]) - 0.2;    // height blend (Mishkinis)
  float b0 = max(c0.a + w[i0] - ma, 0.0), b1 = max(c1.a + w[i1] - ma, 0.0);
  vec3 col = (c0.rgb*b0 + c1.rgb*b1) / (b0 + b1);
  vec4 o = texture(overlay, uv);                       // R = AO, G = ombre (08), B = chemin, A = rivage (08)
  col = mix(col, texture(layers, vec3(t, L_PATH)).rgb, pathMask(o.b, g));  // (e)
  return col * mix(1.0, o.r, 0.6);                     // AO limitée, voir (f)
}
```
Lectures par pixel : 2 poids, 1 habillage, 2 ou 3 couches, soit 5 à 6. La boucle sur 8 poids coûte environ 20 ALU.

**D. Entièrement procédural** : 0 ou 1 échantillonneur (bruit R8 de 256², 87 Ko), +0 draw call. Chaque matériau est une fonction (herbe : 3 octaves et 2 teintes ; roche : Voronoï et stries selon y ; terre : bruit et cailloux par seuil). Rien à peindre, mais 60 à 150 ALU par matériau, ×2 aux transitions, sur environ 1,5 Mpx : le coût fragment le plus élevé, et la touche « peinte » la plus difficile à obtenir.

### (b) La carte de surface

| Texture | Format | Contenu |
|---|---|---|
| `wA` | RGBA8, linéaire | poids des couches 0–3 : herbe peinte, roche striée, terre battue, sable et galets mouillés |
| `wB` | RGBA8, linéaire | poids des couches 4–7 : basalte et croûte, humus de forêt, vase de marais, dallage des abords |
| `overlay` | RGBA8, linéaire | R = AO ; G = hauteur d'ombre cuite (08) ; B = chemin et usure ; A = distance signée au rivage (08) |

- **Résolution.** 1 texel par tuile (54×30) donne des transitions carrées ; 2×2 (108×60, 26 Ko par texture) suffit aux chemins de 3 tuiles. **4×4 (216×120, 104 Ko par texture, 311 Ko au total)** permet abords arrondis et écume fine : coût négligeable, on la retient. Pas de mipmap : un texel couvre environ 9 px.
- **Poids.** Le cœur les calcule à partir de `biomeWeights`, `lithology`, `slope`, `isCliff`, du rivage et de la salle, et les normalise en entiers de somme 255 : c'est déterministe et testable sans WebGL. Il publie des `Uint8Array` ; le rendu n'invente rien.
- **Création.** `RawTexture.CreateRGBATexture(data, 216, 120, scene, false, false, Texture.BILINEAR_SAMPLINGMODE)` (présent).
- **Mise à jour partielle.** Après une destruction, une construction ou une trace, le cœur renvoie le rectangle sale, puis on appelle `engine.updateTextureData(tex.getInternalTexture(), sousTableau, x, y, w, h)` (présent dans `thinEngine.d.ts` 7.54.3). Le sous-tableau doit être compact, de taille w×h×4. `RawTexture.update(data)` réenvoie tout : 104 Ko, ce qui reste acceptable même à chaque seconde.

### (c) Triplanaire sur les faces de palier
Une seule lecture : `pW.zy` si |n.x| domine, `pW.xy` sinon, à l'échelle 0,5 pour que les strates restent horizontales. On ajoute `+ vec2(0, floor(pW.y/0.475)*0.37)` pour décaler chaque palier (0,475) et casser l'alignement vertical. La face prend le matériau de la tuile **haute** (règle actuelle de `stepFaceColor`). Comme le point de grille tombe sur l'arête, on le décale vers la tuile haute : `g -= n_grille * 0.125`. En mode organique, vrai triplanaire (3 lectures) ou biplanaire (2) seulement si `slope > 0.12`.

### (d) AO cuite par sommet ou par sous-tuile
Calcul dans le cœur, sans WebGL :
1. **Champ d'occultation** `H[sx,sy]` à la sous-tuile : `tileTopY`, porté à `baseY + hauteur bbox` du manifeste sous chaque empreinte (60 % de la hauteur pour les arbres, dont le feuillage occulte en partie).
2. Pour chaque échantillon p : 8 directions, 6 pas de 0,5 tuile (3 tuiles de portée). `occ = Σ_dir max_pas clamp((H(q) − H(p)) / dist, 0, 1.5)`, puis `ao = 1 − 0,5·occ/12`, borné à [0,55 ; 1].
3. Faces de palier : le sommet bas (`cLow` de `pushWall`) reçoit `ao = 0,6` au pied, le haut 1, d'où l'assombrissement de contact des dioramas.
4. Coût : 25 920 × 48 lectures, moins de 10 ms en JS. Après une destruction, on recalcule l'empreinte élargie de 3 tuiles.
L'AO va dans `overlay.R` plutôt que dans les couleurs de sommet, pour être mise à jour par sous-rectangle sans reconstruire le maillage.

### (e) Chemins et abords sans draw call
- **Chemins.** Dans le cœur, le masque du squelette de navigation est suréchantillonné en 4×4, dilaté d'une sous-tuile, flouté par une boîte 3×3, puis écrit dans `overlay.B`. Shader : `pathMask = smoothstep(0.42, 0.58, o.b + (vnoise(g*2.3) − 0.5)*0.35)`, ce qui donne un bord irrégulier en couche « terre battue » ou en teinte `PATH_WAY`. Cela remplace la règle actuelle `walkable && roomId === undefined`, qui teinte des bandes entières.
- **Abords des bâtiments.** On dilate chaque empreinte d'une tuile, coins arrondis à la sous-tuile, et on y ajoute un poids « dallage » (village, sanctuaire) ou « terre battue » (camp).
- **Usure et traces** : même canal, voir le chapitre 09.

### (f) Garder trois bandes de luminance lisibles
Le toon du chapitre 08 multiplie l'albédo par 1,00, 0,72 ou 0,45. Pour qu'une ombre se lise comme une ombre et non comme un sol plus sombre :
- **Contraste interne d'un matériau ≤ ±8 % de luminance**, sinon la texture crée de fausses bandes.
- **AO bornée à 0,55, appliquée à 60 % et après la quantification** : un sol éclairé et occulté (0,73 au pire) reste au-dessus de la bande moyenne (0,72).
- **Écart de luminance ≥ 15 % entre matériaux voisins** (chemin plus clair que l'herbe, falaise plus sombre que la dalle), pour que la lecture tactique survive à l'ombre.
- **Teintes 160°–260° interdites au sol sec**, même après bruit et mélange : on étend `terrain-colors.test.ts` aux couleurs moyennes des couches peintes.

### Lissage du relief sans perdre les paliers
- **Biseau des dalles.** On rentre le dessus de b = 0,06 et on ajoute une bande inclinée à 45° vers la face verticale : elle attrape la bande haute du toon et le liseré, ce qui donne l'arête claire de la maquette pour environ 2 triangles par arête de palier. `surfaceY` est inchangé sur [x−0,44 ; x+0,44].
- **Normales adoucies** sur le biseau seulement ; lisser la dalle ferait baver l'ombre sur le plat.
- **Mode organique** : subdivision ×4 et normales moyennées. Les falaises en traînées floues se traitent par le triplanaire et la roche selon la pente, pas par la géométrie.

## Comparatif pour herocraft

| Option | Rendu | Draw calls ajoutés | Échantillonneurs | Mémoire textures | Coût fragment sur TV | Déterminisme côté cœur | Effort |
|---|---|---|---|---|---|---|---|
| A. Couleur de sommet, AO, bruit | aplats propres, sans grain | 0 | 0 | 0 | très faible (≈ 40 ALU) | total (couleurs et AO cuites) | 2–3 j |
| B. Splat par sommet, 4 textures | transitions carrées d'une tuile | 0 | 1 | 1,4 Mo | moyen (4 lectures) | total | 4 j |
| C. Carte de surface 4×4 et tableau de 8 couches | peint, transitions organiques, chemins nets | 0 | 4 (dont 1 partagée avec 08) | 3,1 Mo (≈ 0,8 Mo en ASTC 4×4, non vérifié) | moyen (5–6 lectures, ≈ 60 ALU) | total (poids et habillage en `Uint8Array`) | 8–10 j, dont la peinture des couches |
| D. Procédural complet | riche, peu « peint » | 0 | 0–1 | 0–87 Ko | élevé (120–300 ALU) | total | 6–8 j et réglages longs |

**Recommandation.** D'abord **A**, avec AO cuite, biseau et masque de chemin : sans texture, cela corrige déjà les aplats uniformes, les chemins en bandes et les falaises plates. Ensuite **C**, seule option qui atteint le « sol peint » BotW/WC3 sans draw call ; sa carte de surface sert aussi l'eau, la lave et les ombres cuites (08) et les traces (09), pour un seul investissement dans le cœur. B est écarté parce que ses transitions suivent la grille ; D pour son coût fragment sur TV et la difficulté à le diriger artistiquement.

## Ce qui ne se mesure pas ici

- Le temps fragment de C sur un téléviseur Tizen ou webOS (5–6 lectures sur environ 1,5 Mpx) : mire plein écran et temps de frame sur l'appareil.
- Le moiré ou le scintillement des couches selon le scaler de la TV (1080p remis à l'échelle en 4K).
- Contraste des couches, largeur du biseau, ton des chemins : jugement humain sur captures de graines choisies d'avance (REX).
- Un tableau KTX2 compressé sur le navigateur de la TV : à essayer ; repli en RGBA8.

## Pièges connus

- **Indices filtrés** : filtrer en linéaire un *numéro* de couche crée des couches fantômes ; d'où 8 poids filtrables plutôt que des paires indice-poids.
- **Points d'injection** : ils changent selon la version ; épingler 7.54.3 et tester la compilation du shader.
- **Tableau homogène** : toutes les couches d'un `sampler2DArray` ont la même taille ; une seule couche en 512² force tout le tableau en 512².
- **Ordre des lignes** : `gy` croît quand z décroît ; avec `invertY` vrai, la carte est en miroir nord-sud.
- **AO doublée** : AO cuite et hémisphérique assombrissent toutes deux le pied des falaises ; régler l'une en connaissant l'autre.
- **Teintes de l'eau** : un bruit de teinte sur l'herbe peut franchir 160° ; borner la teinte, pas seulement la luminance.

## À lire en premier

1. « Material Plugins », Babylon.js Documentation (15 min) : points d'injection, defines, enregistrement avant création des matériaux.
2. Andrey Mishkinis, « Advanced Terrain Texture Splatting », 2013 (15 min) : le height blend, avec la formule exacte.
3. Inigo Quilez, « Texture Repetition » (15 min) : les trois techniques anti-répétition et leur coût en lectures.
4. « WebGL2 Cross Platform Issues », webgl2fundamentals.org (10 min) : les limites réelles à ne pas dépasser sur TV.
5. « KTX2 Compressed Textures », Babylon.js Documentation (10 min) : avant de compresser les couches.
