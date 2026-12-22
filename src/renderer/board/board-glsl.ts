/**
 * [SPEC-RND-003] [SPEC-RND-005] Bibliothèque GLSL commune du plateau (jalon A1, interface gelée).
 *
 * Un seul source, rangé une fois dans `ShaderStore.IncludesShadersStore[BOARD_GLSL_INCLUDE]` et inclus par le
 * greffon de chaque famille (terrain, kit ; l'eau en A3). Elle fournit :
 * - le toon à 3 bandes ([SPEC-RND-003]) : `hcToon3(ndl)` ;
 * - la lecture de la carte `overlay` ([SPEC-BRD-001]) : occlusion cuite, hauteur d'ombre, chemin, rivage ;
 * - la lecture de `boardLight` ;
 * - la composition `hcShade(albedo, n, posW)`, qui REMPLACE l'éclairage de Babylon (pas d'addition) ;
 * - des blocs réservés, au corps neutre, pour les jalons suivants : couches de sol (A2), ombres de nuages,
 *   brume de hauteur et masque de lisibilité (A4). Leurs signatures sont gelées ici.
 *
 * Uniformes (tampon `Material` du matériau, posés par le greffon) et échantillonneurs : voir `BOARD_UBO`.
 * Coordonnées du plateau : uv = posW.xz · hcBoardXform.xy + hcBoardXform.zw (voir `board-uv.ts`), v = 0 au nord.
 */

import { FLUID_COLORS, FLUID_LOOK, WATER_SHADER } from './water-surface';

const glf = (n: number) => n.toFixed(4);
const glv3 = (c: readonly number[]) => `vec3(${c.map(glf).join(', ')})`;

/** Nom de l'include dans `ShaderStore.IncludesShadersStore`. */
export const BOARD_GLSL_INCLUDE = 'hcBoardLib';

/** Marqueur unique de la bibliothèque (les tests comptent ses occurrences dans le shader final). */
export const BOARD_GLSL_MARKER = 'HC_BOARD_LIB_A1';

/** Uniformes de la bibliothèque, tous `vec4` (ordre du tampon). */
export const BOARD_UBO = [
  /** xyz : direction VERS le soleil, normalisée ; w : libre. */
  'hcSunDir',
  /** Monde → uv du plateau : xy échelles (x, z), zw décalages. */
  'hcBoardXform',
  /** Bande haute, moyenne, basse : rgb = niveau × teinte. */
  'hcToonHi',
  'hcToonMid',
  'hcToonLo',
  /** x seuil haut (0,50), y seuil bas (0,15), z largeur d'anticrénelage (× fwidth), w libre. */
  'hcToonThr',
  /** x part de l'occlusion, y gain de `boardLight`, z demi-largeur du bord d'ombre (unités), w plage d'ombre (8). */
  'hcMapGains',
  /** x temps de rendu (s, 0 en temps figé) ; y, z, w réservés A4 (nuages, brume). */
  'hcAtmos',
  /** Ombres : x force (1 = bande basse pleine), y rayon du flou en texels, z, w libres. */
  'hcShadowP',
  /** Ombre du héros (tache au sol) : x, z monde du centre de l'empreinte, y cote du sol, w rayon (0 = pas d'ombre). */
  'hcHero',
  /**
   * [SPEC-TEX-002] Sol net (A2, étape 1), lus seulement sous `HC_BOARD_GROUND` (voir `ground-sol.ts`, `SOL_LOOK`) :
   * P : x, y taille de la carte en tuiles, z 1 en relief continu (0 en terrasses), w puissance du poids de classe ;
   * Q : x, y écarts de couleur « même classe » / « autre classe », z fréquence et w amplitude du décalage du bord ;
   * R : rgb couleur du chemin (`PATH_WAY`), w force du chemin ;
   * S : x variation de luminance, y teinte de falaise, z force des strates, w trait de limite de falaise ;
   * T : x période des strates (unités), y éclaircissement des points clés, z cerne des points clés, w liseré du chemin.
   */
  'hcGroundP',
  'hcGroundQ',
  'hcGroundR',
  'hcGroundS',
  'hcGroundT',
  /**
   * [SPEC-WAT-003] Surface des fluides (A3), lue seulement sous `HC_BOARD_WATER` (famille eau) : x, y taille de la
   * carte en tuiles, z, w décodage des coefficients du champ (lo, hi − lo ; `FIELD_RANGE`).
   */
  'hcWaterP'
] as const;

/** Échantillonneurs lus en A1 (déclarés seulement sous `HC_BOARD_MAPS`). */
export const BOARD_SAMPLERS = ['hcOverlaySampler', 'hcBoardLightSampler'] as const;
/** [SPEC-TEX-002] Palette par tuile du sol net (déclarée seulement sous `HC_BOARD_GROUND`, terrain seul). */
export const BOARD_GROUND_SAMPLER = 'hcTileSampler';
/** [SPEC-WAT-003] Champ des fluides (W × H, bilinéaire, famille eau seulement, sous `HC_BOARD_WATER`). */
export const BOARD_FLUID_SAMPLER = 'hcFluidSampler';
/** Échantillonneurs réservés (noms gelés, non déclarés en A1) : couches de sol (A2), état du sol (A5). */
export const BOARD_RESERVED_SAMPLERS = ['hcSurfaceSampler', 'hcGroundStateSampler'] as const;

/**
 * Corps de la bibliothèque. Défines lus : `HC_BOARD_MAPS` (lecture des cartes), `HC_BOARD_DEBUG_PATH` (contrôle
 * d'orientation : masque de chemin en magenta, points clés en cyan), `HC_BOARD_GROUND` ([SPEC-TEX-002], sol net :
 * famille terrain seulement, toujours avec `HC_BOARD_MAPS`).
 */
export const BOARD_GLSL = /* glsl */ `
// ${BOARD_GLSL_MARKER} — bibliothèque commune du plateau (terrain, kit ; eau en A3)
vec2 hcBoardUV(vec3 posW) { return posW.xz * hcBoardXform.xy + hcBoardXform.zw; }

// Marche anticrénelée : nette sur une face plane (fwidth = 0), adoucie sur une pente de normales lissées.
float hcBandStep(float edge, float x) {
  float w = max(fwidth(x) * hcToonThr.z, 1e-5);
  return smoothstep(edge - w, edge + w, x);
}

// [SPEC-RND-003] Toon à 3 bandes : 1,00 si N·L > 0,50 ; 0,72 entre 0,15 et 0,50 ; 0,45 en dessous.
vec3 hcToon3(float ndl) {
  float hi = hcBandStep(hcToonThr.x, ndl);
  float lo = hcBandStep(hcToonThr.y, ndl);
  return mix(hcToonLo.rgb, mix(hcToonMid.rgb, hcToonHi.rgb, hi), lo);
}

struct hcOverlay { float ao; float shadowHeight; float path; float shore; };

#ifdef HC_BOARD_MAPS
// [SPEC-BRD-001] overlay : R occlusion, G hauteur d'ombre (0 = aucune ombre), B chemin et lisibilité, A rivage.
hcOverlay hcReadOverlay(vec2 uv) {
  vec4 o = texture2D(hcOverlaySampler, uv);
  hcOverlay r;
  r.ao = o.r;
  r.shadowHeight = o.g * hcMapGains.w;
  r.path = o.b;
  r.shore = o.a;
  return r;
}
// 1 = dans l'ombre portée cuite (un point de cote y est à l'ombre si y < S ; S = 0 : pas d'ombre). La rampe part de
// S = y : une pièce basse, dont l'ombre dépasse à peine le sol, ne laisse plus de liseré sombre.
float hcCastShadow(hcOverlay o, float y) {
  return o.shadowHeight > 0.0 ? smoothstep(0.0, hcMapGains.z, o.shadowHeight - y) : 0.0;
}
// Ombre cuite adoucie : moyenne de 5 lectures (centre et 4 diagonales à hcShadowP.y texels) ; bords ronds.
float hcSoftShadow(vec2 uv, float y) {
  vec2 t = abs(hcBoardXform.xy) * 0.25 * hcShadowP.y;
  float s = hcCastShadow(hcReadOverlay(uv), y) * 2.0;
  s += hcCastShadow(hcReadOverlay(uv + vec2(t.x, t.y)), y);
  s += hcCastShadow(hcReadOverlay(uv + vec2(-t.x, t.y)), y);
  s += hcCastShadow(hcReadOverlay(uv + vec2(t.x, -t.y)), y);
  s += hcCastShadow(hcReadOverlay(uv + vec2(-t.x, -t.y)), y);
  return s / 6.0;
}
// boardLight : lumière ajoutée (lave aujourd'hui).
vec3 hcReadBoardLight(vec2 uv) { return texture2D(hcBoardLightSampler, uv).rgb; }
#endif

// Ombre du héros : tache elliptique au sol, décalée au sud-ouest (soleil au nord-est), sur les surfaces proches du sol.
float hcHeroShadow(vec3 posW) {
  if (hcHero.w <= 0.0) return 0.0;
  vec2 d = posW.xz - hcHero.xz - vec2(-0.25, -0.25);
  vec2 along = normalize(vec2(-1.0, -1.0));
  vec2 q = vec2(dot(d, along) / (hcHero.w * 1.5), (d.x * along.y - d.y * along.x) / hcHero.w);
  float near = 1.0 - smoothstep(0.3, 0.9, posW.y - hcHero.y);
  return (1.0 - smoothstep(0.55, 1.0, length(q))) * near;
}

// ---- Réservé (interfaces gelées en A1, corps neutres) ----
// A2 : couches de sol peintes (surface, tableau de couches) ; renvoie l'albédo du sol.
vec3 hcGroundLayers(vec3 albedo, vec2 uv, vec3 posW, vec3 n) { return albedo; }
// A4 : ombre de nuage, 0 = aucune, 1 = pleine.
float hcCloudShadow(vec3 posW, float t) { return 0.0; }
// A4 : plafond d'opacité des effets selon le masque de lisibilité (overlay.B) ; 1 = sans plafond.
float hcLegibilityCap(float legibility) { return 1.0; }
// A4 : brume de hauteur, appliquée après l'éclairage.
vec3 hcHeightFog(vec3 color, vec3 posW, float cap) { return color; }

#if defined(HC_BOARD_GROUND) || defined(HC_BOARD_WATER)
// Réseaux de bruit tournés par rapport à la grille des tuiles (36,9° et 73,7°) : la grille ne se devine pas.
const mat2 hcRotA = mat2(0.8, -0.6, 0.6, 0.8);
const mat2 hcRotB = mat2(0.28, 0.96, -0.96, 0.28);
float hcHash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float hcVNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hcHash12(i), hcHash12(i + vec2(1.0, 0.0)), f.x), mix(hcHash12(i + vec2(0.0, 1.0)), hcHash12(i + vec2(1.0, 1.0)), f.x), f.y);
}
#endif

#ifdef HC_BOARD_FLUID_SURFACE
// [SPEC-WAT-003] terrain sous la surface des fluides (A3) : lit, berge mouillée
const vec3 HC_FLUID_BED = ${glv3(FLUID_COLORS.bed)};
const float HC_WET_TINT = ${glf(FLUID_COLORS.wetTint)};
#endif

#ifdef HC_BOARD_GROUND
// ---- [SPEC-TEX-002] A2, étape 1 : sol net sans texture d'image (maquette) ----
// Palette par tuile : rgb couleur de sommet du jeu, a nature (0 praticable, 1 falaise, 2 fluide). Lue sans filtrage.
vec4 hcTile(ivec2 c) { return texelFetch(hcTileSampler, clamp(c, ivec2(0), ivec2(hcGroundP.xy) - 1), 0); }
float hcKind(vec4 t) { return floor(t.a * 255.0 + 0.5); }

// Albédo du dessus du terrain : répartition nette des couleurs de tuile, bruit, chemin peint, falaise lisible.
// 4 lectures (texelFetch) de la palette ; le masque de chemin vient de la lecture d'overlay déjà faite par hcShade.
vec3 hcGroundSol(vec3 albedo, vec2 uv, vec3 posW, vec3 n, float pathByte) {
  if (n.y < 0.05) return albedo; // tranches du diorama, faces de palier : couleurs de sommet inchangées
  vec2 g = uv * hcGroundP.xy - 0.5; // coordonnées de tuile, centres aux entiers
  float nA = hcVNoise(hcRotA * g * hcGroundQ.z + 3.7);
  float nB = hcVNoise(hcRotB * g * hcGroundQ.z + 11.1);
  vec3 dry;
  float cliff, cliffB, fluid;
  if (hcGroundP.z > 0.5) {
    vec2 gw = g + (vec2(nA, nB) - 0.5) * hcGroundQ.w;
    vec2 i0 = floor(gw);
    vec2 f = gw - i0;
    ivec2 b = ivec2(i0);
    vec4 t[4];
    t[0] = hcTile(b); t[1] = hcTile(b + ivec2(1, 0)); t[2] = hcTile(b + ivec2(0, 1)); t[3] = hcTile(b + ivec2(1, 1));
    float w[4];
    w[0] = (1.0 - f.x) * (1.0 - f.y); w[1] = f.x * (1.0 - f.y); w[2] = (1.0 - f.x) * f.y; w[3] = f.x * f.y;
    dry = vec3(0.0);
    float kSum = 0.0, kCliff = 0.0;
    cliffB = 0.0; fluid = 0.0;
    for (int i = 0; i < 4; i++) {
      float ki = hcKind(t[i]);
      float s = 0.0;
      for (int j = 0; j < 4; j++) {
        float same = ki == hcKind(t[j]) ? 1.0 : 0.0;
        s += w[j] * same * (1.0 - smoothstep(hcGroundQ.x, hcGroundQ.y, distance(t[i].rgb, t[j].rgb)));
      }
      float isFluid = ki > 1.5 ? 1.0 : 0.0;
      float isCliff = abs(ki - 1.0) < 0.5 ? 1.0 : 0.0;
      fluid += w[i] * isFluid;
      cliffB += w[i] * isCliff;
      float k = w[i] * pow(max(s, 1e-4), hcGroundP.w) * (1.0 - isFluid);
      dry += k * t[i].rgb;
      kSum += k;
      kCliff += k * isCliff;
    }
#ifdef HC_BOARD_FLUID_SURFACE
    if (kSum <= 1e-6) return HC_FLUID_BED; // quatre tuiles fluides : lit, sous la surface (A3)
#else
    if (kSum <= 1e-6) return albedo;
#endif
    dry /= kSum;
    cliff = kCliff / kSum;
  } else {
    // terrasses : dalles déjà nettes, couleur de sommet gardée ; nature de la tuile la plus proche
    float k = hcKind(hcTile(ivec2(floor(g + 0.5))));
    dry = albedo;
    fluid = k > 1.5 ? 1.0 : 0.0;
    cliff = abs(k - 1.0) < 0.5 ? 1.0 : 0.0;
    cliffB = cliff;
  }
  // variation de luminance (±hcGroundS.x), deux octaves sur des réseaux tournés
  float v = 0.6 * hcVNoise(hcRotA * g * 0.45 + 7.3) + 0.4 * hcVNoise(hcRotB * g * 1.9 + 1.3);
  float vary = 1.0 + (v - 0.5) * 2.0 * hcGroundS.x;
  dry *= vary;
  // falaise (infranchissable) : roche assombrie, strates horizontales selon la pente réelle, trait à la limite
  float steep = smoothstep(0.08, 0.35, 1.0 - n.y); // SOL_LOOK.steepFrom, steepTo (témoin : board-shading.test.ts)
  float strata = fract(posW.y / hcGroundT.x + (nA - 0.5) * 0.8);
  float band = smoothstep(0.0, 0.1, strata) - smoothstep(0.2, 0.3, strata);
  float outline = smoothstep(0.47, 0.52, cliffB) * (1.0 - smoothstep(0.6, 0.72, cliffB));
  vec3 rock = dry * hcGroundS.y * (1.0 - hcGroundS.z * band * steep) * (1.0 - hcGroundS.w * outline);
  dry = mix(dry, rock, cliff);
  // chemin peint sur le squelette (rampe 0…170 d'overlay.B), bord découpé par un bruit ; points clés (255)
  float pn = hcVNoise(hcRotB * g * 2.3 + 5.0);
  float pathRamp = clamp(pathByte * (255.0 / 170.0), 0.0, 1.0);
  float keyRamp = clamp((pathByte * 255.0 - 170.0) / 85.0, 0.0, 1.0);
  float pm = smoothstep(0.42, 0.58, pathRamp + (pn - 0.5) * 0.35) * (1.0 - cliff);
  float km = smoothstep(0.3, 0.7, keyRamp + (pn - 0.5) * 0.2) * (1.0 - cliff);
  dry = mix(dry, hcGroundR.rgb * vary, pm * hcGroundR.w) * (1.0 - hcGroundT.w * 4.0 * pm * (1.0 - pm));
  dry = mix(dry, min(hcGroundR.rgb * hcGroundT.y, vec3(1.0)), km) * (1.0 - hcGroundT.z * 4.0 * km * (1.0 - km));
#ifdef HC_BOARD_FLUID_SURFACE
  // [SPEC-WAT-003] la surface de l'eau et de la lave est un maillage à part : le sol ne peint plus le fluide (plus de
  // halo cyan) ; sous la lisière, berge mouillée (sol sec assombri, même teinte) sur la part bilinéaire de fluide
  return dry * mix(1.0, HC_WET_TINT, smoothstep(0.0, 0.6, fluid));
#else
  // eau et lave (jalon A3) : couleur de sommet inchangée, fondue sur la part bilinéaire de fluide
  return mix(dry, albedo, fluid);
#endif
}
#endif


#ifdef HC_BOARD_WATER
// ---- [SPEC-WAT-003] A3 : surface de l'eau et de la lave (maquette) ----
const float HC_FLUID_THRESHOLD = ${glf(FLUID_LOOK.threshold)};
const vec3 HC_WATER_SHALLOW = ${glv3(FLUID_COLORS.shallow)};
const vec3 HC_WATER_FORD_EDGE = ${glv3(FLUID_COLORS.fordEdge)};
const vec3 HC_WATER_DEEP = ${glv3(FLUID_COLORS.deep)};
const vec3 HC_WATER_CORE = ${glv3(FLUID_COLORS.core)};
const vec3 HC_WATER_FOAM = ${glv3(FLUID_COLORS.foam)};
const vec3 HC_LAVA_CRUST = ${glv3(FLUID_COLORS.lavaCrust)};
const vec3 HC_LAVA_HOT = ${glv3(FLUID_COLORS.lavaHot)};
const vec3 HC_LAVA_CORE = ${glv3(FLUID_COLORS.lavaCore)};

// Champ des fluides au point de grille g (centres des tuiles aux entiers) : B-spline cubique en 4 lectures bilinéaires
// (poids w0…w3 de la B-spline regroupés deux à deux). x eau, y lave, z eau profonde (coefficients décodés : le champ
// vaut exactement 1 ou 0 aux centres des tuiles), w profondeur normalisée (lissée).
vec4 hcFluidField(vec2 g) {
  vec2 i = floor(g);
  vec2 f = g - i;
  vec2 f2 = f * f, f3 = f2 * f;
  vec2 w0 = (1.0 - 3.0 * f + 3.0 * f2 - f3) / 6.0;
  vec2 w1 = (4.0 - 6.0 * f2 + 3.0 * f3) / 6.0;
  vec2 w2 = (1.0 + 3.0 * f + 3.0 * f2 - 3.0 * f3) / 6.0;
  vec2 w3 = f3 / 6.0;
  vec2 s0 = w0 + w1, s1 = w2 + w3;
  vec2 u0 = (i - 1.0 + w1 / s0 + 0.5) / hcWaterP.xy;
  vec2 u1 = (i + 1.0 + w3 / s1 + 0.5) / hcWaterP.xy;
  vec4 t = s0.y * (s0.x * texture2D(hcFluidSampler, u0) + s1.x * texture2D(hcFluidSampler, vec2(u1.x, u0.y)))
         + s1.y * (s0.x * texture2D(hcFluidSampler, vec2(u0.x, u1.y)) + s1.x * texture2D(hcFluidSampler, u1));
  return vec4(hcWaterP.z + hcWaterP.w * t.rgb, t.a);
}
vec2 hcGridOf(vec3 posW) { return hcBoardUV(posW) * hcWaterP.xy - 0.5; }

// Lave : émissive (ni toon, ni ombre). Plaques de croûte sombre qui dérivent lentement, veines incandescentes,
// pulsation ; liseré incandescent au bord.
vec3 hcLavaShade(vec4 F, vec2 g, vec2 flow, float t) {
  vec2 p = g * 1.3 - flow * t * 0.08;
  float n = 0.65 * hcVNoise(hcRotA * p) + 0.35 * hcVNoise(hcRotB * p * 2.3 + 4.1);
  float crack = 1.0 - smoothstep(0.015, 0.05, abs(n - 0.5));
  float crust = smoothstep(0.6, 0.72, n);
  float pulse = 0.9 + 0.1 * sin(t * 2.2 + n * 6.2832);
  vec3 c = mix(HC_LAVA_HOT, HC_LAVA_CRUST, crust);
  c = mix(c, HC_LAVA_CORE, crack);
  c = mix(c, HC_LAVA_CORE, (1.0 - smoothstep(0.0, 0.1, F.y - HC_FLUID_THRESHOLD)) * 0.85);
  return c * pulse;
}

// Eau : gué clair (lit deviné au bord), eau profonde sombre, limite nette entre les deux, écume au rivage, reflets qui
// suivent le courant (deux phases décalées, Vlachos 2010), rapides. Opaque (D3). vc : couleur de sommet du maillage
// (rg courant, b rapides, a 1 dessus / 0 jupe du bord du plateau).
vec3 hcWaterShade(vec4 F, vec3 posW, vec4 vc) {
  vec2 g = hcGridOf(posW);
  float t = hcAtmos.x;
  vec2 flow = vc.rg * 2.0 - 1.0;
  if (F.y > F.x) return hcLavaShade(F, g, flow, t);
  float deep = smoothstep(HC_FLUID_THRESHOLD - ${glf(WATER_SHADER.deepEdge)}, HC_FLUID_THRESHOLD + ${glf(WATER_SHADER.deepEdge)}, F.z);
  float shore = clamp((F.x - HC_FLUID_THRESHOLD) * 2.0, 0.0, 1.0);
  vec3 ford = mix(HC_WATER_FORD_EDGE, HC_WATER_SHALLOW, smoothstep(0.0, 1.0, shore));
  vec3 dc = mix(HC_WATER_DEEP, HC_WATER_CORE, smoothstep(0.45, 1.0, F.w));
  vec3 c = mix(ford, dc, deep);
  c *= 1.0 - ${glf(WATER_SHADER.dropLine)} * 4.0 * deep * (1.0 - deep); // trait du tombant : gué | profond
  // courant : bruit transporté le long du flux, deux phases d'une demi-période (pas de saut à la remise à zéro)
  float speed = clamp(length(flow), 0.0, 1.0);
  float ph = t * ${glf(WATER_SHADER.flowSpeed)};
  float pA = fract(ph), pB = fract(ph + 0.5);
  float wA = 1.0 - abs(1.0 - 2.0 * pA);
  vec2 q = g * 1.7;
  float nA = hcVNoise(hcRotA * (q - flow * pA * 1.5));
  float nB = hcVNoise(hcRotA * (q - flow * pB * 1.5) + 7.7);
  float n = wA * nA + (1.0 - wA) * nB;
  c = mix(c, min(c * 1.25 + 0.05, vec3(1.0)), smoothstep(0.6, 0.78, n) * (0.15 + 0.85 * speed) * ${glf(WATER_SHADER.current)});
  // rapides (chute de surface le long de la rivière) : traînées d'écume
  c = mix(c, HC_WATER_FOAM, vc.b * smoothstep(0.5, 0.62, n) * ${glf(WATER_SHADER.rapidFoam)});
  // écume au rivage : bande sur le bord du champ, découpée par un bruit
  float fn = hcVNoise(hcRotB * g * 3.1 + 2.3 - flow * pA * 0.6);
  float foam = 1.0 - smoothstep(0.0, ${glf(WATER_SHADER.foamWidth)}, F.x - HC_FLUID_THRESHOLD - (fn - 0.5) * 0.12);
  c = mix(c, HC_WATER_FOAM, foam * ${glf(WATER_SHADER.foamStrength)} * vc.a);
  // jupe du bord du plateau (face verticale) : eau profonde assombrie
  c = mix(HC_WATER_DEEP * 0.7, c, vc.a);
  // éclairage : surface plane, bande haute du toon ; ombres portées cuites et ombre du héros
  c *= hcToon3(dot(vec3(0.0, 1.0, 0.0), hcSunDir.xyz));
#ifdef HC_BOARD_MAPS
  float sh = max(hcCastShadow(hcReadOverlay(hcBoardUV(posW)), posW.y), hcHeroShadow(posW));
  c = mix(c, c * hcToonLo.rgb, sh * hcShadowP.x);
#endif
  return hcHeightFog(c, posW, 1.0);
}
#endif

// Composition : REMPLACE l'éclairage de Babylon (aucune addition, donc pas de double éclairage).
vec3 hcShade(vec3 albedo, vec3 n, vec3 posW) {
  vec2 uv = hcBoardUV(posW);
  float ndl = dot(n, hcSunDir.xyz);
  float cap = 1.0;
  float sh = 0.0;
#ifdef HC_BOARD_MAPS
  hcOverlay o = hcReadOverlay(uv);
  cap = hcLegibilityCap(o.path);
  sh = max(max(hcSoftShadow(uv, posW.y), hcHeroShadow(posW)), hcCloudShadow(posW, hcAtmos.x) * cap);
#endif
#ifdef HC_BOARD_GROUND
  vec3 a = hcGroundSol(albedo, uv, posW, n, o.path);
#else
  vec3 a = hcGroundLayers(albedo, uv, posW, n);
#endif
  vec3 c = a * hcToon3(ndl);
#ifdef HC_BOARD_MAPS
  // l'ombre portée ramène vers la bande basse (chapitre 08, f), avec une force < 1 : ombre éclaircie
  c = mix(c, min(c, a * hcToonLo.rgb), sh * hcShadowP.x);
  // occlusion après la quantification (chapitre 07, f), puis lumière ajoutée, sur les faces tournées vers le haut
  c *= mix(1.0, o.ao, hcMapGains.x);
  c += a * hcReadBoardLight(uv) * hcMapGains.y * smoothstep(0.35, 0.85, n.y);
#endif
  c = hcHeightFog(c, posW, cap);
#if defined(HC_BOARD_MAPS) && defined(HC_BOARD_DEBUG_PATH)
  float pathMask = clamp(o.path * (255.0 / 170.0), 0.0, 1.0);
  c = mix(c, vec3(1.0, 0.0, 1.0), pathMask * 0.85);
  c = mix(c, vec3(0.0, 1.0, 1.0), step(0.9, o.path));
#endif
  return c;
}
`;
