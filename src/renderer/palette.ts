/**
 * [SPEC-RND-002] Palette de couleurs Zelda BotW & Warcraft III
 */
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { BiomeType } from '../core/types';

export interface BiomePalette {
  groundLow: Color3;
  groundHigh: Color3;
  rock: Color3;
  accent: Color3;
}

export const BIOME_PALETTES: Record<BiomeType, BiomePalette> = {
  PLAINS: {
    groundLow: Color3.FromHexString('#5fa338'),   // Vert herbe fraîche BotW
    groundHigh: Color3.FromHexString('#86cf4c'),  // Vert clair zénithal
    rock: Color3.FromHexString('#878278'),        // Calcaire doux
    accent: Color3.FromHexString('#e6c86e')       // Fleurs bouton d'or
  },
  FOREST: {
    groundLow: Color3.FromHexString('#6b4226'),   // Humus d'automne
    groundHigh: Color3.FromHexString('#c26a2b'),  // Ocre rouille
    rock: Color3.FromHexString('#59524b'),        // Granit sombre
    accent: Color3.FromHexString('#d94d26')       // Feuilles flamboyantes
  },
  HIGHLANDS: {
    groundLow: Color3.FromHexString('#948b7b'),   // Terre pierreuse
    groundHigh: Color3.FromHexString('#b5aa98'),  // Plateau aride Warcraft III
    rock: Color3.FromHexString('#57525e'),        // Ardoise et falaise abrupte
    accent: Color3.FromHexString('#d4b479')       // Herbe sèche de steppe
  },
  SWAMP: {
    groundLow: Color3.FromHexString('#2f4233'),   // Vase tourbeuse
    groundHigh: Color3.FromHexString('#44614b'),  // Mousse sombre
    rock: Color3.FromHexString('#3d3e36'),        // Pierre humide recouverte de lichens (gris-vert, hors gamme de l'eau)
    accent: Color3.FromHexString('#3c7873')       // Joncs et saules
  }
};

export const COMMON_COLORS = {
  WATER_SURFACE: Color3.FromHexString('#2db8b8'), // Eau turquoise cristalline
  WATER_SHALLOW: Color3.FromHexString('#42d4cf'), // Gué peu profond
  WATER_DEEP: Color3.FromHexString('#166b73'),    // Eau profonde
  ROCK_SLAB: Color3.FromHexString('#1a1a22'),     // Tranche géologique socle sous-terrain
  PATH_WAY: Color3.FromHexString('#d6ae74'),      // Sentier battu
  HERO_COLOR: Color3.FromHexString('#3b82f6'),    // Bleu azur du héros
  HERO_ACCENT: Color3.FromHexString('#fbbf24'),   // Or / doré
  OBJECTIVE_COLOR: Color3.FromHexString('#ef4444'),// Rouge balise objectif
  PATH_RIBBON: Color3.FromHexString('#38bdf8'),   // Tracé de pathfinding 2x2
  // Lithologie [SPEC-GEO-005]
  LITHO_GRANITE: Color3.FromHexString('#57504f'),  // gris rosé (l'ancien gris bleuté tombait dans la gamme de l'eau)
  LITHO_SANDSTONE: Color3.FromHexString('#b88e58'),
  LITHO_ALLUVIUM: Color3.FromHexString('#5c853e'),
  LITHO_VOLCANIC: Color3.FromHexString('#241d21'),
  // Scories des hauteurs d'un volcan : brun-rouge sombre, sans rapport avec l'orange vif de la lave liquide.
  LITHO_VOLCANIC_HIGH: Color3.FromHexString('#5b3a35'),
  LITHO_METEORIC: Color3.FromHexString('#4a3658'), // verre d'impact : anthracite violacé (teinte ≈ 275°)
  // Cataclysme accents
  LAVA_GLOW: Color3.FromHexString('#e04b16')
};

/**
 * Gamme de teintes réservée à l'eau (HSV, degrés, bornes incluses) : aucun sol sec n'y tombe
 * (témoin : src/renderer/__tests__/terrain-colors.test.ts).
 */
export const WATER_HUE_RANGE = Object.freeze({ min: 160, max: 260 });

/**
 * Facteurs appliqués à la couleur de roche (couleurs de sommet du terrain).
 * Les faces verticales vues par la caméra canonique (normale −z) ne reçoivent que la lumière
 * hémisphérique, environ la moitié de celle d'une dalle : une face de marche à 1,65 × la roche
 * s'affiche donc comme une roche légèrement assombrie (≈ 0,85), une face de falaise à 0,8 comme
 * une roche nettement plus sombre (≈ 0,4). Mesuré sur capture : tools/probes/reports/p2/.
 */
export const STEP_FACE_TINT = 1.65;
/** Face verticale touchant une tuile `isCliff` (infranchissable). */
export const CLIFF_FACE_TINT = 0.8;
/** Dessus d'une tuile `isCliff` : roche nue (une dalle est pleinement éclairée). */
export const CLIFF_TOP_TINT = 0.55;
/** [SPEC-RND-004] Dessus de falaise en relief organique (pente continue, pas de paroi) : roche à peine assombrie. */
export const ORGANIC_CLIFF_TINT = 0.9;

/** Teinte HSV en degrés [0, 360) ; 0 pour un gris pur. */
export function hueOf(c: Color3): number {
  const max = Math.max(c.r, c.g, c.b), min = Math.min(c.r, c.g, c.b), d = max - min;
  if (d === 0) return 0;
  let h: number;
  if (max === c.r) h = ((c.g - c.b) / d) % 6;
  else if (max === c.g) h = (c.b - c.r) / d + 2;
  else h = (c.r - c.g) / d + 4;
  h *= 60;
  return h < 0 ? h + 360 : h;
}

export function inWaterHueRange(c: Color3): boolean {
  const h = hueOf(c);
  return Math.max(c.r, c.g, c.b) > Math.min(c.r, c.g, c.b) && h >= WATER_HUE_RANGE.min && h <= WATER_HUE_RANGE.max;
}

