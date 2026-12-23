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
import { NavSkeletonBuilder, RESERVED } from '../../core/navigation/nav-skeleton';
import { dioramaGroundColor } from '../terrain-mesh';
import { COMMON_COLORS } from '../palette';

/**
 * Nature du sol rangée dans les 2 bits bas de l'alpha de la palette par tuile ; les 6 bits hauts portent la distance
 * du centre de la tuile à l'axe du chemin le plus proche : bit 2 = cet axe est secondaire (chemin vers une salle hors
 * de l'itinéraire principal), bits 3 à 7 = distance (`PATH_AXIS_STEP` tuile par pas, saturée à 31 pas, 3,9 tuiles).
 */
export const GROUND_KIND = { WALKABLE: 0, CLIFF: 1, FLUID: 2 } as const;
/** Pas de quantification de la distance à l'axe du chemin (tuiles) ; 63 pas = 3,94 tuiles, « loin de tout chemin ». */
export const PATH_AXIS_STEP = 1 / 8;
export const PATH_AXIS_MAX = 31;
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
  /**
   * [SPEC-TEX-002] Limites de terrain (finitions du 22/12/2026, rapport rendu-finitions) : motif qui déplace la
   * limite entre deux classes de sol. 0 aucun (ligne ondulée de la maquette), 1 frange hachurée, 2 péninsules et
   * enclaves (bruit à deux octaves), 3 grain (cellules de 1/`grainCells` tuile), 4 péninsules + grain (retenu).
   */
  edgeMode: 4,
  /** Amplitude du motif sur une limite de biome (même nature de sol), en part du poids de classe (≈ tuiles). */
  edgeClassAmp: 0.75,
  /**
   * Amplitude du motif sur une limite praticable / infranchissable (falaise) : petite, pour que le dessin ne mente
   * pas sur ce qui se franchit (écart mesuré au rapport, témoin `ground-sol.test.ts`).
   */
  edgeKindAmp: 0.06,
  /** Fréquence des hachures (traits par tuile) et finesse du grain (cellules par tuile). */
  hatchFreq: 2.2,
  grainCells: 5,
  /** Grain et touffes à l'intérieur des zones praticables (0 : aplat de la maquette). */
  interior: 1,
  /** Chemin : demi-largeur sur l'axe du squelette (0,75 : environ 1,5 tuile de large) et bruit de son bord (tuiles). */
  pathHalfWidth: 0.75,
  pathEdgeNoise: 0.3,
  /**
   * Chemins secondaires (retouches du 23/12/2026) : un chemin vers une salle hors de l'itinéraire principal (départ →
   * objectif, sorties) est peint plus étroit (× 0,85 de la demi-largeur, soit ≈ 1,3 tuile : sous 0,5 / 0,75 il
   * disparaîtrait, la distance interpolée valant 0,5 entre les deux rangées de tuiles de l'axe) et plus pâle (× 0,7 de la force du chemin).
   */
  secondaryWidth: 0.85,
  secondaryStrength: 0.7,
  /** Falaises : arête claire (gain sur le bord haut), pied sombre (perte sur le bord bas), strates par unité de champ. */
  cliffRim: 0.6,
  cliffFoot: 0.4,
  cliffBands: 1.5,
  /** Luminance visée de la roche (les roches sombres, basalte, sont relevées vers elle, sans changer leur teinte). */
  rockLum: 0.3,
  /**
   * Contraste avec le sol praticable voisin (retouches) : près d'un sol clair (prairie), la roche vise sa luminance × 0,62
   * (plus sombre) ; près d'un sol sombre (cratère, basalte), × 1,55 + 0,04 (plus claire, ramenée vers le gris) ; bascule
   * entre 0,26 et 0,40 de luminance du sol. Loin de tout sol praticable, `rockLum`. Mesuré (LIS-3, 6 graines) : 72,7 %
   * des paires ≥ 1,5 contre 71,1 % avant ; essayé aussi « toujours plus sombre » (× 0,58, plancher 0,12) : 70,6 %.
   */
  cliffDarkRatio: 0.62,
  cliffLightRatio: 1.55,
  cliffPivotLo: 0.26,
  cliffPivotHi: 0.4,
  simNear: 0.06,
  simFar: 0.14,
  warpFreq: 0.9,
  warpAmp: 0.45,
  variation: 0.05,
  pathStrength: 0.55,
  pathRim: 0.08,
  keyLighten: 1.12,
  keyRing: 0.22,
  cliffTint: 0.7,
  strataPeriod: 0.3,
  strataStrength: 0.3,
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

export type Pt = { x: number; y: number };
/** Axe de chemin dessiné ; `secondary` : chemin vers une salle, hors de l'itinéraire principal départ → objectif, sorties. */
export type PathAxis = Pt[] & { secondary: boolean };

/**
 * Axes des chemins du squelette de navigation ([SPEC-NAV-005]), en coordonnées de grille (centres des tuiles aux
 * entiers) : les chemins 2×2 du spawn vers l'objectif, les sorties et les salles, recalculés par le cœur
 * (`NavSkeletonBuilder`, pur et déterministe), réduits à la ligne des centres de leurs empreintes (coin commun des
 * quatre tuiles), puis lissés (moyenne glissante sur 5 ancres, extrémités gardées) : plus d'escalier en diagonale,
 * coudes arrondis. Une ancre dont l'empreinte sort du masque `PATH | SPAWN` de la carte est écartée (garde-fou).
 */
export function pathAxes(map: Pick<GeneratedMap, 'width' | 'height' | 'tiles' | 'reserved' | 'heroSpawn' | 'objective' | 'exits' | 'rooms' | 'corridors'>): PathAxis[] {
  const clearance = map.tiles.map(r => r.map(t => t.clearance));
  const sk = NavSkeletonBuilder.build(clearance, map);
  const inMask = (a: Pt) => {
    for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) {
      const r = map.reserved[a.y + dy]?.[a.x + dx] ?? 0;
      if (!(r & (RESERVED.PATH | RESERVED.SPAWN))) return false;
    }
    return true;
  };
  const out: PathAxis[] = [];
  const kept: Pt[] = [];
  const near = (p: Pt) => kept.some(q => Math.hypot(p.x - q.x, p.y - q.y) < PATH_MERGE_DISTANCE);
  const smooth = (pts: Pt[]) => pts.map((p, i) => {
    if (i === 0 || i === pts.length - 1) return p;
    let x = 0, y = 0, n = 0;
    for (let k = Math.max(0, i - 2); k <= Math.min(pts.length - 1, i + 2); k++) { x += pts[k].x; y += pts[k].y; n++; }
    return { x: x / n, y: y / n };
  });
  // itinéraire principal d'abord (objectif, sorties), puis les salles : celles-ci n'ajoutent que leurs tronçons nouveaux
  const paths = [...[sk.paths.objective, ...sk.paths.exits].map(p => ({ p, secondary: false })), ...sk.paths.rooms.map(p => ({ p, secondary: true }))];
  for (const { p: path, secondary } of paths) {
    const pts = path.filter(inMask).map(a => ({ x: a.x + 0.5, y: a.y + 0.5 }));
    // portions nouvelles seulement : un tronçon qui longe à moins de PATH_MERGE_DISTANCE un chemin déjà tracé n'est
    // pas redessiné (plus de bandes parallèles) ; chaque portion est raccordée au point dessiné le plus proche
    const runs: Pt[][] = [];
    let run: Pt[] | null = null;
    const nearest = (p: Pt) => kept.reduce((a, q) => (Math.hypot(p.x - q.x, p.y - q.y) < Math.hypot(p.x - a.x, p.y - a.y) ? q : a), kept[0]);
    pts.forEach((p, i) => {
      if (near(p)) { if (run) { run.push(nearest(run[run.length - 1])); runs.push(run); run = null; } return; }
      if (!run) run = i > 0 ? [nearest(p)] : [];
      run.push(p);
    });
    if (run) runs.push(run);
    for (const r of runs) if (r.length >= 2) { out.push(Object.assign(smooth(r), { secondary })); kept.push(...r); }
  }
  return out;
}

/** Deux chemins plus proches que cette distance (tuiles) n'en dessinent qu'un. */
export const PATH_MERGE_DISTANCE = 3.5;

/**
 * Distance (tuiles) du centre de chaque tuile à l'axe de chemin le plus proche (`Infinity` sans chemin), et, dans
 * `secondary`, 1 si cet axe est secondaire.
 */
export function pathAxisDistance(map: Pick<GeneratedMap, 'width' | 'height'>, axes: readonly (Pt[] & { secondary?: boolean })[]): Float32Array & { secondary: Uint8Array } {
  const W = map.width, H = map.height, out = Object.assign(new Float32Array(W * H).fill(Infinity), { secondary: new Uint8Array(W * H) });
  const reach = PATH_AXIS_MAX * PATH_AXIS_STEP + 1;
  for (const axis of axes) for (let i = 1; i < axis.length; i++) {
    const a = axis[i - 1], b = axis[i];
    const x0 = Math.max(0, Math.floor(Math.min(a.x, b.x) - reach)), x1 = Math.min(W - 1, Math.ceil(Math.max(a.x, b.x) + reach));
    const y0 = Math.max(0, Math.floor(Math.min(a.y, b.y) - reach)), y1 = Math.min(H - 1, Math.ceil(Math.max(a.y, b.y) + reach));
    const ex = b.x - a.x, ey = b.y - a.y, l2 = ex * ex + ey * ey;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const t = l2 > 0 ? Math.min(1, Math.max(0, ((x - a.x) * ex + (y - a.y) * ey) / l2)) : 0;
      const d = Math.hypot(x - a.x - t * ex, y - a.y - t * ey);
      if (d < out[y * W + x]) { out[y * W + x] = d; out.secondary[y * W + x] = axis.secondary ? 1 : 0; }
    }
  }
  return out;
}

/** Octet alpha de la palette : nature (bits 0-1), axe secondaire (bit 2), distance quantifiée à l'axe (bits 3-7). */
export function packTileAlpha(kind: GroundKind, pathDistance: number, secondary = false): number {
  const q = Math.min(PATH_AXIS_MAX, Math.round(pathDistance / PATH_AXIS_STEP));
  return kind | (secondary ? 4 : 0) | (q << 3);
}

/**
 * Points clés (spawn, objectif et son liseré, ancre 2×2 de chaque sortie) en formes arrondies : centre et demi-côtés
 * en coordonnées de grille, posés en uniformes (`hcKey0…5`) ; au plus `MAX_KEYS`.
 */
export const MAX_KEYS = 6;
export function keyShapes(map: Pick<GeneratedMap, 'heroSpawn' | 'objective' | 'exits'>): [number, number, number, number][] {
  const o = map.objective;
  const keys: [number, number, number, number][] = [
    [map.heroSpawn.x + 0.5, map.heroSpawn.y + 0.5, 1, 1],
    [o.x + (o.width - 1) / 2, o.y + (o.height - 1) / 2, (o.width + 2) / 2, (o.height + 2) / 2],
    ...map.exits.map(e => [e.anchor.x + 0.5, e.anchor.y + 0.5, 1, 1] as [number, number, number, number])
  ];
  return keys.slice(0, MAX_KEYS);
}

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
 * `biomeSharp`), A = `packTileAlpha(groundKind, distance à l'axe du chemin)` (distance saturée sans `pathDistance`).
 */
export function buildTilePalette(map: Pick<GeneratedMap, 'width' | 'height' | 'tiles'>, relief: 'terrasses' | 'organique', corridorTint: boolean = SOL_LOOK.corridorTint, biomeSharp = false, pathDistance?: Float32Array & { secondary?: Uint8Array }): Uint8Array {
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
      out[o + 3] = packTileAlpha(groundKind(t), pathDistance ? pathDistance[y * map.width + x] : Infinity, !!pathDistance?.secondary?.[y * map.width + x]);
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

// ---------------------------------------------------------------------------------------------------------
// Miroir des limites travaillées (motif, classes, natures) : nature dessinée en un point, pour mesurer l'écart du
// dessin aux tuiles réelles (sonde rendu-finitions, témoins). Même arithmétique que `hcGroundSol`, en double précision.

const fract = (x: number) => x - Math.floor(x);
/** `hcHash12` du shader. */
export function hash12(px: number, py: number): number {
  let x = fract(px * 0.1031), y = fract(py * 0.1031), z = fract(px * 0.1031);
  const d = x * (y + 33.33) + y * (z + 33.33) + z * (x + 33.33);
  x += d; y += d; z += d;
  return fract((x + y) * z);
}
/** `hcVNoise` du shader. */
export function vnoise(px: number, py: number): number {
  const ix = Math.floor(px), iy = Math.floor(py);
  let fx = px - ix, fy = py - iy;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
  const a = hash12(ix, iy), b = hash12(ix + 1, iy), c = hash12(ix, iy + 1), d = hash12(ix + 1, iy + 1);
  return (a + (b - a) * fx) + ((c + (d - c) * fx) - (a + (b - a) * fx)) * fy;
}
// GLSL mat2(a, b, c, d) est rangée par colonnes : M * v = (a vx + c vy, b vx + d vy)
const rotA = (x: number, y: number): [number, number] => [0.8 * x + 0.6 * y, -0.6 * x + 0.8 * y];
const rotB = (x: number, y: number): [number, number] => [0.28 * x - 0.96 * y, 0.96 * x + 0.28 * y];

/** `hcDots` du shader : un point rond par cellule (une sur deux vide), signe tiré au hasard ; 0 hors des points. */
export function dots(qx: number, qy: number, seed: number): number {
  const cx = Math.floor(qx), cy = Math.floor(qy);
  const h = hash12(cx + seed, cy + seed);
  const ox = hash12(cx + seed + 5.3, cy + seed + 5.3) * 0.5 + 0.25, oy = hash12(cx + seed + 9.1, cy + seed + 9.1) * 0.5 + 0.25;
  const d = 1 - smoothstep(0.16, 0.24, Math.hypot(qx - cx - ox, qy - cy - oy));
  return h < 0.5 ? 0 : d * (h < 0.75 ? -1 : 1);
}

/** `hcEdgePattern` du shader, dans [-1, 1]. */
export function edgePattern(gx: number, gy: number, look: Pick<SolLook, 'edgeMode' | 'hatchFreq' | 'grainCells'>): number {
  const m = look.edgeMode;
  if (m < 0.5) return 0;
  if (m < 1.5) {
    const [ax, ay] = rotA(gx, gy);
    const u = (ax * 0.7071 + ay * 0.7071) * look.hatchFreq + vnoise(gx * 1.3, gy * 1.3) * 0.6;
    return Math.abs(fract(u) - 0.5) * 4 - 1;
  }
  const [b1x, b1y] = rotB(gx * 0.85, gy * 0.85), [a2x, a2y] = rotA(gx * 2.3, gy * 2.3);
  const fbm = Math.min(1, Math.max(-1, ((0.65 * vnoise(b1x + 2.1, b1y + 2.1) + 0.35 * vnoise(a2x + 8.4, a2y + 8.4)) * 2 - 1) * 1.8));
  if (m < 2.5) return fbm;
  const [cx, cy] = rotA(gx * look.grainCells, gy * look.grainCells);
  const grain = dots(cx, cy, 17);
  if (m < 3.5) return grain;
  return Math.min(1, Math.max(-1, 0.7 * fbm + 0.45 * grain));
}

/**
 * Nature dessinée au point de grille (gx, gy) (centres des tuiles aux entiers) : praticable ou falaise selon le
 * poids sec le plus fort après motif, `null` si les quatre tuiles sont fluides. `pal` : `buildTilePalette`.
 */
export function drawnGroundKind(pal: Uint8Array, W: number, H: number, gx: number, gy: number, look: SolLook = defaultSolLook()): GroundKind | null {
  const [ax, ay] = rotA(gx * look.warpFreq, gy * look.warpFreq), [bx, by] = rotB(gx * look.warpFreq, gy * look.warpFreq);
  const nA = vnoise(ax + 3.7, ay + 3.7), nB = vnoise(bx + 11.1, by + 11.1);
  const wx = gx + (nA - 0.5) * look.warpAmp, wy = gy + (nB - 0.5) * look.warpAmp;
  const x0 = Math.floor(wx), y0 = Math.floor(wy), fx = wx - x0, fy = wy - y0;
  const P = edgePattern(gx, gy, look);
  const tiles = [[x0, y0], [x0 + 1, y0], [x0, y0 + 1], [x0 + 1, y0 + 1]].map(([x, y]) => {
    const o = 4 * (Math.min(H - 1, Math.max(0, y)) * W + Math.min(W - 1, Math.max(0, x)));
    return { rgb: [pal[o] / 255, pal[o + 1] / 255, pal[o + 2] / 255], kind: pal[o + 3] & 3 };
  });
  const w = [(1 - fx) * (1 - fy), fx * (1 - fy), (1 - fx) * fy, fx * fy];
  const key = tiles.map(t => 0.55 * t.rgb[0] - 0.55 * t.rgb[1] + 0.62 * t.rgb[2]);
  const byKind = [0, 0, 0];
  for (let i = 0; i < 4; i++) {
    let K = 0, S = 0, o = 0, oKey = 0, oKind = 0;
    for (let j = 0; j < 4; j++) {
      const sameK = tiles[i].kind === tiles[j].kind ? 1 : 0;
      const d = Math.hypot(tiles[i].rgb[0] - tiles[j].rgb[0], tiles[i].rgb[1] - tiles[j].rgb[1], tiles[i].rgb[2] - tiles[j].rgb[2]);
      const aff = sameK * (1 - smoothstep(look.simNear, look.simFar, d));
      const far = sameK * smoothstep(look.simFar, look.simFar * 1.8, d);
      K += w[j] * sameK; S += w[j] * aff; o += w[j] * far; oKey += w[j] * far * key[j]; oKind += w[j] * (1 - sameK);
    }
    const sgnC = Math.min(1, Math.max(-1, (key[i] - oKey / Math.max(o, 1e-4)) * 12)) * smoothstep(0, 0.1, o);
    const sgnK = (tiles[i].kind === 0 ? 1 : -1) * smoothstep(0, 0.1, oKind);
    const Kp = K + look.edgeKindAmp * sgnK * P;
    const Sp = S / Math.max(K, 1e-4) + look.edgeClassAmp * sgnC * P;
    if (tiles[i].kind === GROUND_KIND.FLUID) continue;
    byKind[tiles[i].kind] += w[i] * Math.pow(Math.max(Kp, 1e-4), look.sharpness) * Math.pow(Math.max(Sp, 1e-4), look.sharpness);
  }
  if (byKind[0] + byKind[1] <= 1e-6) return null;
  return byKind[1] > byKind[0] ? GROUND_KIND.CLIFF : GROUND_KIND.WALKABLE;
}
