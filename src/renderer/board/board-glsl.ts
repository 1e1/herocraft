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
import { PATH_AXIS_STEP, SOL_LOOK } from './ground-sol';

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
   * U : x motif de limite (`SOL_LOOK.edgeMode`), y amplitude sur une limite de biome, z amplitude sur une limite
   *     praticable / infranchissable, w grain et touffes à l'intérieur des zones ;
   * V : x demi-largeur du chemin sur son axe, y bruit de son bord, z fréquence des hachures, w cellules de grain par tuile ;
   * W : x arête claire des falaises, y pied sombre, z strates par unité de champ de falaise, w luminance visée de la roche.
   */
  'hcGroundU',
  'hcGroundV',
  'hcGroundW',
  /**
   * X : contraste des falaises avec le sol praticable voisin (retouches) : x rapport sur un sol clair (falaise plus
   * sombre), y rapport sur un sol sombre (falaise plus claire), z, w luminances du sol entre lesquelles on passe de l'un à
   * l'autre.
   */
  'hcGroundX',
  /** Points clés en formes arrondies (`keyShapes`) : xy centre (grille), zw demi-côtés ; z ≤ 0 : aucun. */
  'hcKey0',
  'hcKey1',
  'hcKey2',
  'hcKey3',
  'hcKey4',
  'hcKey5',
  /**
   * [SPEC-WAT-003] Surface des fluides (A3), lue seulement sous `HC_BOARD_WATER` (famille eau) : x, y taille de la
   * carte en tuiles, z, w décodage des coefficients du champ (lo, hi − lo ; `FIELD_RANGE`).
   */
  'hcWaterP',
  /** Lumière ajoutée (`boardLight`) par famille : x gain, y part reçue par les faces verticales (0 : dessus seulement). */
  'hcLightP'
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
// ---- [SPEC-TEX-002] sol net sans texture d'image ----
// Palette par tuile : rgb couleur de sommet du jeu ; a : nature (2 bits bas : 0 praticable, 1 falaise, 2 fluide) et
// distance du centre de la tuile à l'axe du chemin (6 bits hauts, 1/16 de tuile). Lue sans filtrage.
vec4 hcTile(ivec2 c) { return texelFetch(hcTileSampler, clamp(c, ivec2(0), ivec2(hcGroundP.xy) - 1), 0); }
float hcByte(vec4 t) { return floor(t.a * 255.0 + 0.5); }
float hcKindOfByte(float b) { return b - 4.0 * floor(b * 0.25); }
float hcPathDistOfByte(float b) { return floor(b * 0.125) * ${glf(PATH_AXIS_STEP)}; }
float hcPathSecOfByte(float b) { float h = floor(b * 0.25); return h - 2.0 * floor(h * 0.5); }

// Grain : un point rond par cellule (rayon 0,22 cellule, position et signe tirés au hasard, une cellule sur deux
// vide) ; 0 hors des points. Pas de damier de cellules carrées.
float hcDots(vec2 q, float seed) {
  vec2 c = floor(q);
  float h = hcHash12(c + seed);
  vec2 o = vec2(hcHash12(c + seed + 5.3), hcHash12(c + seed + 9.1)) * 0.5 + 0.25;
  float dot1 = 1.0 - smoothstep(0.16, 0.24, length(fract(q) - o));
  return h < 0.5 ? 0.0 : dot1 * (h < 0.75 ? -1.0 : 1.0);
}

// Motif qui déplace une limite de classe, dans [-1, 1] (aucune lecture de texture) :
// 1 frange hachurée, 2 péninsules et enclaves (bruit à deux octaves), 3 grain (cellules), 4 péninsules + grain.
float hcEdgePattern(vec2 g, float mode) {
  if (mode < 0.5) return 0.0;
  if (mode < 1.5) {
    float u = dot(hcRotA * g, vec2(0.7071, 0.7071)) * hcGroundV.z + hcVNoise(g * 1.3) * 0.6;
    return abs(fract(u) - 0.5) * 4.0 - 1.0;
  }
  float fbm = clamp(((0.65 * hcVNoise(hcRotB * g * 0.85 + 2.1) + 0.35 * hcVNoise(hcRotA * g * 2.3 + 8.4)) * 2.0 - 1.0) * 1.8, -1.0, 1.0);
  if (mode < 2.5) return fbm;
  float grain = hcDots(hcRotA * g * hcGroundV.w, 17.0);
  if (mode < 3.5) return grain;
  return clamp(0.7 * fbm + 0.45 * grain, -1.0, 1.0);
}

// Point clé : rectangle aux coins très arrondis (presque un disque pour une ancre 2×2), bord découpé par le bruit.
float hcKeyMask(vec4 k, vec2 g, float e) {
  if (k.z <= 0.0) return 0.0;
  vec2 h = k.zw - 0.1;
  float r = min(h.x, h.y) * 0.85;
  vec2 q = abs(g - k.xy) - (h - r);
  float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
  return 1.0 - smoothstep(-0.04, 0.04, d + e);
}

const vec3 HC_CLASS_AXIS = vec3(0.55, -0.55, 0.62);

// Albédo du dessus du terrain : répartition nette des couleurs de tuile, limites travaillées (motif borné), grain et
// touffes, chemin sur l'axe du squelette, points clés arrondis, falaise lisible (strates, arête claire, pied sombre).
// 4 lectures (texelFetch) de la palette ; aucune autre lecture (le masque d'overlay n'est plus utilisé ici).
vec3 hcGroundSol(vec3 albedo, vec2 uv, vec3 posW, vec3 n, float pathByte) {
  if (n.y < 0.05) return albedo; // tranches du diorama, faces de palier : couleurs de sommet inchangées
  vec2 g = uv * hcGroundP.xy - 0.5; // coordonnées de tuile, centres aux entiers
  float nA = hcVNoise(hcRotA * g * hcGroundQ.z + 3.7);
  float nB = hcVNoise(hcRotB * g * hcGroundQ.z + 11.1);
  float P = hcEdgePattern(g, hcGroundU.x);
  vec3 dry;
  float cliff, cliffB, fluid, pathD = 99.0;
  vec2 dC = vec2(0.0);
  float pathSec = 0.0, gW = 0.0; // part secondaire du chemin, poids et couleur du sol praticable des 4 tuiles
  vec3 gRgb = vec3(0.0);
  if (hcGroundP.z > 0.5) {
    vec2 gw = g + (vec2(nA, nB) - 0.5) * hcGroundQ.w;
    vec2 i0 = floor(gw);
    vec2 f = gw - i0;
    ivec2 b = ivec2(i0);
    vec4 t[4];
    t[0] = hcTile(b); t[1] = hcTile(b + ivec2(1, 0)); t[2] = hcTile(b + ivec2(0, 1)); t[3] = hcTile(b + ivec2(1, 1));
    float w[4], kd[4], key[4], ic[4];
    w[0] = (1.0 - f.x) * (1.0 - f.y); w[1] = f.x * (1.0 - f.y); w[2] = (1.0 - f.x) * f.y; w[3] = f.x * f.y;
    pathD = 0.0;
    for (int i = 0; i < 4; i++) {
      float by = hcByte(t[i]);
      kd[i] = hcKindOfByte(by);
      key[i] = dot(t[i].rgb, HC_CLASS_AXIS);
      ic[i] = abs(kd[i] - 1.0) < 0.5 ? 1.0 : 0.0;
      pathD += w[i] * hcPathDistOfByte(by);
      pathSec += w[i] * hcPathSecOfByte(by);
      float isWalk = kd[i] < 0.5 ? 1.0 : 0.0;
      gW += w[i] * isWalk;
      gRgb += w[i] * isWalk * t[i].rgb;
    }
    dry = vec3(0.0);
    float kSum = 0.0, kCliff = 0.0;
    cliffB = 0.0; fluid = 0.0;
    for (int i = 0; i < 4; i++) {
      // K : poids de la même nature ; S : de la même classe (nature et couleur voisine) ; o : autres classes de la
      // même nature (leur clé de couleur moyenne donne le sens du motif, opposé de part et d'autre de la limite)
      float K = 0.0, S = 0.0, o = 0.0, oKey = 0.0, oKind = 0.0;
      for (int j = 0; j < 4; j++) {
        float sameK = kd[i] == kd[j] ? 1.0 : 0.0;
        float dc = distance(t[i].rgb, t[j].rgb);
        float aff = sameK * (1.0 - smoothstep(hcGroundQ.x, hcGroundQ.y, dc));
        // autre classe franche seulement : dans un dégradé de mélange (couleurs voisines), le motif ne joue pas
        float far = sameK * smoothstep(hcGroundQ.y, hcGroundQ.y * 1.8, dc);
        K += w[j] * sameK;
        S += w[j] * aff;
        o += w[j] * far;
        oKey += w[j] * far * key[j];
        oKind += w[j] * (1.0 - sameK);
      }
      float sgnC = clamp((key[i] - oKey / max(o, 1e-4)) * 12.0, -1.0, 1.0) * smoothstep(0.0, 0.1, o);
      float sgnK = (kd[i] < 0.5 ? 1.0 : -1.0) * smoothstep(0.0, 0.1, oKind); // praticable +, falaise et fluide -
      float Kp = K + hcGroundU.z * sgnK * P;
      float Sp = S / max(K, 1e-4) + hcGroundU.y * sgnC * P;
      float isFluid = kd[i] > 1.5 ? 1.0 : 0.0;
      fluid += w[i] * isFluid;
      cliffB += w[i] * ic[i];
      float k = w[i] * pow(max(Kp, 1e-4), hcGroundP.w) * pow(max(Sp, 1e-4), hcGroundP.w) * (1.0 - isFluid);
      dry += k * t[i].rgb;
      kSum += k;
      kCliff += k * ic[i];
    }
#ifdef HC_BOARD_FLUID_SURFACE
    if (kSum <= 1e-6) return HC_FLUID_BED; // quatre tuiles fluides : lit, sous la surface (A3)
#else
    if (kSum <= 1e-6) return albedo;
#endif
    dry /= kSum;
    cliff = kCliff / kSum;
    // pente du champ de falaise (bilinéaire) : vers l'intérieur de la falaise
    dC = vec2((1.0 - f.y) * (ic[1] - ic[0]) + f.y * (ic[3] - ic[2]), (1.0 - f.x) * (ic[2] - ic[0]) + f.x * (ic[3] - ic[1]));
  } else {
    // terrasses : dalles déjà nettes, couleur de sommet gardée ; nature de la tuile la plus proche
    float k = hcKindOfByte(hcByte(hcTile(ivec2(floor(g + 0.5)))));
    dry = albedo;
    fluid = k > 1.5 ? 1.0 : 0.0;
    cliff = abs(k - 1.0) < 0.5 ? 1.0 : 0.0;
    cliffB = cliff;
    pathD = clamp(1.0 - pathByte * (255.0 / 170.0), 0.0, 1.0) * 2.0 * hcGroundV.x; // masque d'overlay (rampe 1/2 au bord)
  }
  // variation de luminance (±hcGroundS.x), deux octaves sur des réseaux tournés
  float v = 0.6 * hcVNoise(hcRotA * g * 0.45 + 7.3) + 0.4 * hcVNoise(hcRotB * g * 1.9 + 1.3);
  float vary = 1.0 + (v - 0.5) * 2.0 * hcGroundS.x;
  // grain et touffes à l'intérieur des zones (luminance seule : la teinte ne bouge pas)
  // touffes : petites taches (≈ 0,15 tuile) rares, plus sombres, groupées par un bruit lent ; grain : points ronds
  float tuft = smoothstep(0.74, 0.8, hcVNoise(hcRotB * g * 7.0 + 4.4)) * smoothstep(0.35, 0.65, hcVNoise(hcRotA * g * 0.6 + 2.2));
  float speck = hcDots(hcRotB * g * hcGroundV.w * 1.6, 31.0);
  float inner = 1.0 + hcGroundU.w * (0.035 * speck - 0.08 * tuft);
  dry *= vary;
  // falaise (infranchissable) : roche relevée vers une luminance lisible, strates (cote et profondeur dans la falaise),
  // arête claire du côté où le sol praticable est en haut, pied sombre du côté où il est en bas, trait à la limite
  float lum = dot(dry, vec3(0.3, 0.59, 0.11));
  // luminance visée : celle de la roche (hcGroundW.w) loin du sol praticable ; près de lui, décalée pour s'en séparer :
  // plus sombre que le sol clair (prairie), plus claire que le sol sombre (cratère, basalte)
  float target = hcGroundW.w;
  if (gW > 0.02) {
    float lg = dot(gRgb / gW, vec3(0.3, 0.59, 0.11));
    float wantDark = min(target, lg * hcGroundX.x), wantLight = max(target, lg * hcGroundX.y + 0.04);
    target = mix(target, mix(wantLight, wantDark, smoothstep(hcGroundX.z, hcGroundX.w, lg)), smoothstep(0.02, 0.25, gW));
  }
  float rk = clamp(target / max(lum, 0.02), 0.45, 2.4);
  vec3 rock = dry * rk;
  // roche éclaircie (sol sombre) : ramenée vers le gris, sinon le basalte brun-rouge vire au rose
  rock = mix(rock, vec3(dot(rock, vec3(0.3, 0.59, 0.11))), 0.45 * smoothstep(1.0, 1.8, rk));
  float su = posW.y / hcGroundT.x + cliffB * hcGroundW.z + (nA - 0.5) * 0.8;
  float sf = fract(su);
  float sw = max(fwidth(su), 1e-4);
  float band = smoothstep(0.0, sw, sf) - smoothstep(0.42, 0.42 + sw, sf);
  float steep = smoothstep(0.08, 0.35, 1.0 - n.y); // SOL_LOOK.steepFrom, steepTo (témoin : board-shading.test.ts)
  rock *= 1.0 - hcGroundS.z * band * (0.6 + 0.4 * steep); // strates plus marquées sur les pentes raides
  vec2 hg = -n.xz / max(n.y, 0.2) * sign(hcBoardXform.xy); // montée du terrain, en coordonnées de grille
  float hl = length(hg), cl = length(dC);
  float side = (hl > 0.03 && cl > 1e-3) ? -dot(dC / cl, hg / hl) : 1.0; // +1 : le praticable voisin est en haut
  float edge = 1.0 - smoothstep(0.5, 0.78, cliffB);
  rock *= 1.0 + hcGroundW.x * edge * smoothstep(0.0, 0.5, side);
  rock *= 1.0 - hcGroundW.y * edge * smoothstep(0.0, 0.5, -side);
  float outline = smoothstep(0.47, 0.52, cliffB) * (1.0 - smoothstep(0.56, 0.62, cliffB));
  rock = min(rock * (1.0 - hcGroundS.w * outline), vec3(1.0));
  dry = mix(dry * inner, rock, cliff);
  // chemin peint sur l'axe du squelette (distance interpolée), bord irrégulier ; points clés arrondis
  float pn = hcVNoise(hcRotB * g * 2.3 + 5.0);
  float pe = (pn - 0.5) * hcGroundV.y + P * 0.08;
  // chemin secondaire (salles hors itinéraire principal) : plus étroit et plus pâle
  float sec = hcGroundP.z > 0.5 ? smoothstep(0.3, 0.7, pathSec) : 0.0;
  float hw = hcGroundV.x * mix(1.0, ${glf(SOL_LOOK.secondaryWidth)}, sec);
  float pm = (1.0 - smoothstep(hw - 0.05, hw + 0.05, pathD + pe)) * (1.0 - cliff) * mix(1.0, ${glf(SOL_LOOK.secondaryStrength)}, sec);
  float ke = (pn - 0.5) * 0.25;
  float km = max(max(max(hcKeyMask(hcKey0, g, ke), hcKeyMask(hcKey1, g, ke)), max(hcKeyMask(hcKey2, g, ke), hcKeyMask(hcKey3, g, ke))), max(hcKeyMask(hcKey4, g, ke), hcKeyMask(hcKey5, g, ke))) * (1.0 - cliff);
  dry = mix(dry, hcGroundR.rgb * vary * (1.0 + hcGroundU.w * 0.04 * speck), pm * hcGroundR.w) * (1.0 - hcGroundT.w * 4.0 * pm * (1.0 - pm));
  dry = mix(dry, min(hcGroundR.rgb * hcGroundT.y, vec3(1.0)), km) * (1.0 - hcGroundT.z * 4.0 * km * (1.0 - km));
#ifdef HC_BOARD_FLUID_SURFACE
  // [SPEC-WAT-003] la surface de l'eau et de la lave est un maillage à part : le sol ne peint plus le fluide ; berge
  // mouillée (sol sec assombri, même teinte) seulement là où la surface la recouvre presque (pas de liseré sombre au-delà
  // du rivage dessiné, rive opposée d'une rivière vue de biais)
  return dry * mix(1.0, HC_WET_TINT, smoothstep(0.45, 0.8, fluid));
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
// Finitions (22/12/2026) : plaques plus petites et moins nombreuses, bord de plaque incandescent en dégradé, fines
// veines claires seulement dans le flot chaud, traînées dans le sens de la coulée : moins de « camouflage » de près.
vec3 hcLavaShade(vec4 F, vec2 g, vec2 flow, float t) {
  vec2 p = g * 2.1 - flow * t * 0.08;
  float n = 0.6 * hcVNoise(hcRotA * p) + 0.4 * hcVNoise(hcRotB * p * 2.1 + 4.1);
  float streak = hcVNoise(hcRotB * (g + flow * 0.6) * vec2(3.2, 1.1) + 9.3);
  float crust = smoothstep(0.69, 0.74, n);
  float crustEdge = smoothstep(0.6, 0.69, n) * (1.0 - crust);
  float crack = (1.0 - smoothstep(0.01, 0.03, abs(n - 0.42))) * (1.0 - crust);
  float pulse = 0.9 + 0.1 * sin(t * 2.2 + n * 6.2832);
  vec3 c = mix(HC_LAVA_HOT, HC_LAVA_HOT * 0.82, smoothstep(0.35, 0.75, streak));
  c = mix(c, HC_LAVA_CORE, crustEdge * 0.7);
  c = mix(c, HC_LAVA_CRUST, crust);
  c = mix(c, HC_LAVA_CORE, crack * 0.8);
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
  c += a * hcReadBoardLight(uv) * hcMapGains.y * hcLightP.x * mix(hcLightP.y, 1.0, smoothstep(0.35, 0.85, n.y));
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
