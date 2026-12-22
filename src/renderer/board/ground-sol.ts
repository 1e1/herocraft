/**
 * [SPEC-TEX-002] Sol net sans texture d'image (jalon A2, étape 1, maquette en attente de validation).
 *
 * Le rendu du plateau en mode `toon-sol` remplace, sur le dessus du terrain, la couleur interpolée entre sommets
 * (un sommet par tuile : dégradés flous, bords en dents de scie le long de la triangulation) par une couleur
 * reconstruite au pixel dans le shader (`hcGroundSol`, `board-glsl.ts`) :
 *
 * 1. **Palette par tuile** (`buildTilePalette`) : la couleur de chaque tuile est EXACTEMENT celle des couleurs de
 *    sommet du jeu (`dioramaGroundColor`, `palette.ts`), rangée dans une petite texture de données W × H (un texel
 *    par tuile, lue au plus proche par `texelFetch`), avec en alpha la nature du sol : praticable, falaise
 *    (`isCliff`, infranchissable), fluide. Ce n'est pas une image : c'est la couleur de sommet déplacée dans une
 *    texture, pour que le shader puisse la lire sans interpolation.
 * 2. **Répartition nette** (`sharpenedBlend`) : les quatre tuiles autour du point sont pondérées en bilinéaire, puis
 *    chaque tuile reçoit le poids bilinéaire cumulé de « sa classe » (tuiles de même nature et de couleur voisine),
 *    élevé à la puissance `sharpness`. Dans une classe, le dégradé reste bilinéaire (altitude, mélange de biomes) ;
 *    entre deux classes, la frontière est la ligne de niveau 1/2 du champ bilinéaire (diagonales lisses, coins
 *    arrondis, pas d'escalier), sur une largeur de fondu fixée par `sharpness`. Le point est d'abord décalé par un
 *    bruit lisse (`warpAmp`) : le bord est perturbé, stable (bruit sans temps), et ne suit pas la grille.
 *
 * Ce module donne les constantes (posées en uniformes) et un miroir TypeScript des formules du shader, pour les
 * témoins sans GPU (largeur de fondu, absence d'escalier, teintes de COL-1). Le shader fait foi pour l'image.
 */
import { Color3 } from '@babylonjs/core/Maths/math.color';
import type { GeneratedMap, TileData } from '../../core/types';
import { dioramaGroundColor } from '../terrain-mesh';
import { COMMON_COLORS } from '../palette';

/** Nature du sol rangée dans l'alpha de la palette par tuile (octet entier). */
export const GROUND_KIND = { WALKABLE: 0, CLIFF: 1, FLUID: 2 } as const;
export type GroundKind = (typeof GROUND_KIND)[keyof typeof GROUND_KIND];

/**
 * Réglages de la maquette (posés en uniformes ; aucun n'est une couleur nouvelle).
 * - `sharpness` : puissance du poids de classe ; 12 donne un fondu d'environ 0,15 tuile (mesuré par le témoin).
 * - `simNear` / `simFar` : écart de couleur (distance RVB, 0…√3) en deçà duquel deux tuiles sont de la même classe,
 *   au-delà duquel elles sont distinctes (entre les deux : appartenance partielle, sans saut).
 * - `warpFreq` (cycles par tuile, réseau tourné) et `warpAmp` (tuiles, crête à crête) : perturbation du bord.
 * - `variation` : ±5 % de luminance, deux octaves de bruit tournées par rapport à la grille (chapitre 07, f : ≤ ±8 %).
 * - `pathStrength`, `pathRim` : chemin peint en `PATH_WAY` mêlé à 55 % au sol local (terre battue du lieu, pas une
 *   bande uniforme), liseré plus sombre de 8 % au bord.
 * - `keyLighten`, `keyRing` : points clés (spawn, objectif, ancres de sortie) en `PATH_WAY` éclairci, cerné.
 * - `cliffTint` : rapport appliqué à la couleur d'une tuile de falaise (déjà à `ORGANIC_CLIFF_TINT` 0,9 de la roche),
 *   soit 0,45 × la roche. `ORGANIC_CLIFF_TINT` avait été relevé à 0,9 parce que l'interpolation entre sommets étirait
 *   les falaises en longues traînées sombres : la répartition nette les ramène à leurs tuiles. Essayé d'abord à
 *   `CLIFF_TOP_TINT / ORGANIC_CLIFF_TINT` (0,61, la teinte des terrasses) : LIS-3 tenait sur 78 % des paires ; à 0,5,
 *   sur 84 à 88 % (rapport a2-sol) — la formule WCAG écrase les sols sombres (sol volcanique du cratère).
 * - `strataPeriod`, `strataStrength` : strates horizontales (cote monde) sur les falaises en pente, `cliffOutline` :
 *   trait sombre côté falaise à la limite du praticable.
 * - `corridorTint` : garder la teinte de couloir des couleurs de sommet (30 % de `PATH_WAY` sur TOUTE tuile
 *   praticable hors salle). Faux : la teinte est retirée de la palette par tuile et le chemin est peint sur le
 *   squelette (`overlay.B`) à la place (chapitre 07, e).
 *
 * Variante « biomes nets » (mode `toon-sol-biomes`, `buildTilePalette(…, biomeSharp = vrai)`) : couleur de chaque tuile
 * calculée sur son biome dominant (`tile.biome`) au lieu du mélange pondéré des biomes (`biomeWeights`). Sans elle,
 * les mélanges de biomes donnent des couleurs intermédiaires d'une tuile à l'autre, toutes « de la même classe », et
 * la limite entre deux biomes reste un dégradé de plusieurs tuiles. Avec elle, les couleurs restent celles de la
 * palette, mais celles des biomes purs, que le jeu ne montre presque jamais (ses tuiles sont des mélanges) : vert
 * vif des plaines, rouille des forêts, gris clair des hauts plateaux. Décision visuelle laissée au propriétaire.
 */
export const SOL_LOOK = {
  sharpness: 12,
  simNear: 0.06,
  simFar: 0.14,
  warpFreq: 0.9,
  warpAmp: 0.45,
  variation: 0.05,
  pathStrength: 0.55,
  pathRim: 0.08,
  keyLighten: 1.12,
  keyRing: 0.22,
  cliffTint: 0.5,
  strataPeriod: 0.3,
  strataStrength: 0.22,
  cliffOutline: 0.3,
  steepFrom: 0.08,
  steepTo: 0.35,
  corridorTint: false
} as const;

export type SolLook = { -readonly [K in keyof typeof SOL_LOOK]: (typeof SOL_LOOK)[K] extends boolean ? boolean : number };

export function defaultSolLook(): SolLook {
  return { ...SOL_LOOK };
}

/** Couleur du chemin peint : `PATH_WAY` de la palette (sentier battu). */
export const SOL_PATH_COLOR: readonly [number, number, number] = [COMMON_COLORS.PATH_WAY.r, COMMON_COLORS.PATH_WAY.g, COMMON_COLORS.PATH_WAY.b];

export function groundKind(t: TileData): GroundKind {
  if (t.isWater || t.fluid !== 'NONE') return GROUND_KIND.FLUID;
  return t.isCliff ? GROUND_KIND.CLIFF : GROUND_KIND.WALKABLE;
}

/** La tuile, ses poids de biome ramenés à son biome dominant (copie ; la carte n'est pas modifiée). */
export function dominantBiomeTile(t: TileData): TileData {
  return { ...t, biomeWeights: { PLAINS: 0, FOREST: 0, HIGHLANDS: 0, SWAMP: 0, [t.biome]: 1 } };
}

/**
 * Palette par tuile, RGBA8 ligne par ligne (ligne 0 au nord, comme les cartes du plateau) : RVB = couleur de sommet
 * du jeu (`dioramaGroundColor`, mode de relief donné ; teinte de couloir selon `corridorTint` ; biome dominant seul selon
 * `biomeSharp`), A = `groundKind`.
 */
export function buildTilePalette(map: Pick<GeneratedMap, 'width' | 'height' | 'tiles'>, relief: 'terrasses' | 'organique', corridorTint: boolean = SOL_LOOK.corridorTint, biomeSharp = false): Uint8Array {
  const out = new Uint8Array(map.width * map.height * 4);
  const byte = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)));
  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      const t = map.tiles[y][x];
      const c = dioramaGroundColor(biomeSharp ? dominantBiomeTile(t) : t, relief, corridorTint);
      const o = 4 * (y * map.width + x);
      out[o] = byte(c.r);
      out[o + 1] = byte(c.g);
      out[o + 2] = byte(c.b);
      out[o + 3] = groundKind(t);
    }
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------
// Miroir des formules du shader (témoins sans GPU)

const smoothstep = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export interface TileSample { rgb: [number, number, number]; kind: GroundKind }

/** Appartenance de j à la classe de i : même nature, couleur voisine (1), lointaine (0), entre les deux sans saut. */
export function classAffinity(a: TileSample, b: TileSample, look: Pick<SolLook, 'simNear' | 'simFar'> = SOL_LOOK): number {
  if (a.kind !== b.kind) return 0;
  const d = Math.hypot(a.rgb[0] - b.rgb[0], a.rgb[1] - b.rgb[1], a.rgb[2] - b.rgb[2]);
  return 1 - smoothstep(look.simNear, look.simFar, d);
}

/**
 * Couleur sèche au point (fx, fy) ∈ [0, 1]² entre quatre tuiles (00, 10, 01, 11), comme `hcGroundSol` avant le
 * bruit, les chemins et la falaise : poids bilinéaires × (poids cumulé de la classe)^sharpness, fluides exclus.
 * Renvoie aussi la part sèche-falaise (nette) et la part de fluide (bilinéaire). `null` si les quatre sont fluides.
 */
export function sharpenedBlend(t: [TileSample, TileSample, TileSample, TileSample], fx: number, fy: number, look: Pick<SolLook, 'sharpness' | 'simNear' | 'simFar'> = SOL_LOOK): { rgb: [number, number, number]; cliff: number; fluid: number } | null {
  const w = [(1 - fx) * (1 - fy), fx * (1 - fy), (1 - fx) * fy, fx * fy];
  const rgb: [number, number, number] = [0, 0, 0];
  let kSum = 0, cliff = 0, fluid = 0;
  for (let i = 0; i < 4; i++) {
    let s = 0;
    for (let j = 0; j < 4; j++) s += w[j] * classAffinity(t[i], t[j], look);
    const isFluid = t[i].kind === GROUND_KIND.FLUID;
    if (isFluid) fluid += w[i];
    const k = isFluid ? 0 : w[i] * Math.pow(Math.max(s, 1e-4), look.sharpness);
    for (let c = 0; c < 3; c++) rgb[c] += k * t[i].rgb[c];
    kSum += k;
    if (t[i].kind === GROUND_KIND.CLIFF) cliff += k;
  }
  if (kSum <= 1e-6) return null;
  return { rgb: [rgb[0] / kSum, rgb[1] / kSum, rgb[2] / kSum], cliff: cliff / kSum, fluid };
}

/** Masque de chemin du shader : rampe 0…170 de `overlay.B`, coupée par un `smoothstep` étroit après bruit. */
export function pathMask(pathByte: number, noise01: number): number {
  const ramp = Math.min(1, Math.max(0, pathByte / 170));
  return smoothstep(0.42, 0.58, ramp + (noise01 - 0.5) * 0.35);
}

/** Couleurs extrêmes qu'un pixel de sol sec peut prendre avant l'éclairage, pour une couleur de base donnée. */
export function solColorVariants(base: Color3, look: SolLook = defaultSolLook()): Color3[] {
  const out: Color3[] = [];
  const path = new Color3(...SOL_PATH_COLOR);
  const key = new Color3(Math.min(1, path.r * look.keyLighten), Math.min(1, path.g * look.keyLighten), Math.min(1, path.b * look.keyLighten));
  for (const v of [1 - look.variation, 1, 1 + look.variation]) {
    const c = base.scale(v);
    out.push(c);
    // falaise : teinte de roche, strates, trait de limite
    out.push(c.scale(look.cliffTint), c.scale(look.cliffTint * (1 - look.strataStrength) * (1 - look.cliffOutline)));
    // chemin et points clés, mélangés à la couleur de base, avec le liseré
    for (const m of [0.25, 0.5, 0.75, 1]) {
      out.push(Color3.Lerp(c, path.scale(v), m * look.pathStrength).scale(1 - look.pathRim * 4 * m * (1 - m)));
      out.push(Color3.Lerp(c, key, m).scale(1 - look.keyRing * 4 * m * (1 - m)));
    }
  }
  return out;
}
