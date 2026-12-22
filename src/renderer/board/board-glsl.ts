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
  'hcHero'
] as const;

/** Échantillonneurs lus en A1 (déclarés seulement sous `HC_BOARD_MAPS`). */
export const BOARD_SAMPLERS = ['hcOverlaySampler', 'hcBoardLightSampler'] as const;
/** Échantillonneurs réservés (noms gelés, non déclarés en A1) : couches de sol (A2), état du sol (A5). */
export const BOARD_RESERVED_SAMPLERS = ['hcSurfaceSampler', 'hcGroundStateSampler'] as const;

/**
 * Corps de la bibliothèque. Défines lus : `HC_BOARD_MAPS` (lecture des cartes), `HC_BOARD_DEBUG_PATH` (contrôle
 * d'orientation : masque de chemin en magenta, points clés en cyan).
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
  vec3 a = hcGroundLayers(albedo, uv, posW, n);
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
