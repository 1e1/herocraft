/**
 * [SPEC-WAT-003] Surface de l'eau et de la lave (jalon A3, maquette en attente de validation) : données pures, sans
 * moteur, testées sous Node. Le rendu Babylon (maillage, matériau, greffon) est dans `fluid-surface-mesh.ts`, le
 * shader dans `board-glsl.ts` (`hcWaterShade`, sous `HC_BOARD_WATER`).
 *
 * Deux pièces :
 *
 * 1. **Champ des fluides** (`buildFluidField`, texture W × H RGBA8, une valeur par tuile) : R eau, G lave, B eau
 *    profonde (infranchissable), A profondeur normalisée. R, G, B sont des **coefficients de B-spline cubique
 *    interpolante** : le shader reconstruit le champ par une B-spline cubique (4 lectures bilinéaires), qui passe
 *    EXACTEMENT par 1 au centre de chaque tuile de la classe et par 0 au centre de chaque autre tuile. Le rivage est
 *    la ligne de niveau 1/2 : courbe lisse (continue jusqu'à la dérivée seconde), sans escalier, qui ne peut ni
 *    laisser un centre de tuile d'eau au sec ni noyer un centre de tuile sèche ; les coudes à angle droit des
 *    rivières s'y arrondissent d'eux-mêmes. Même chose pour la limite entre gué et eau profonde (B) : une
 *    information de jeu, tracée par la même méthode. A n'est pas préfiltré (lissage de la B-spline approchante) :
 *    dégradé de couleur seulement. Méthode comparée à la distance signée au rivage (`overlay.A`) au rapport
 *    `tools/probes/reports/a3-eau/rapport.md` § 2.
 *
 * 2. **Maillage** (`buildFluidMesh`) : un sommet au centre de chaque tuile, comme le terrain en relief continu, et
 *    la même triangulation (diagonale (x+1, y)–(x, y+1)) ; une maille entre quatre centres dès que l'un d'eux est
 *    un fluide. Cotes :
 *    - tuile d'eau : sa surface (`waterSurface`, propre à chaque étendue : lac de montagne, rivière qui descend) ;
 *    - tuile de lave : dessus du terrain + `lavaLift` (nappe épousant le terrain : jamais d'intersection) ;
 *    - tuile sèche voisine d'eau : terrain − `sink` : la surface passe juste sous le terrain de la tuile sèche, si
 *      bien que la ligne où elle le croise tombe toujours AU-DELÀ du rivage du champ (aux trois quarts du chemin vers
 *      le centre sec, au moins) : le rivage visible est celui du champ, lisse, partout. Au pied d'une berge haute,
 *      l'eau suit donc la pente sur la dernière demi-tuile au lieu de s'arrêter à l'intersection d'un plan avec la
 *      pente : cette intersection, sur un terrain d'un sommet par tuile, est une ligne brisée en dents de scie (essai
 *      d'une montée plafonnée, rapport § 2) ; la montée est mesurée au rapport ;
 *    - tuile sèche voisine de lave : comme la lave.
 *    Plus une jupe verticale sur le bord du plateau, là où un fluide en sort (la tranche du diorama est plus basse
 *    que la surface). Un seul maillage pour l'eau et la lave : un seul draw call.
 */
import type { GeneratedMap, TileData } from '../../core/types';
import { HEIGHT_SCALE, SurfaceOptions, surfaceY as coreSurfaceY, tileToWorld, tileTopY } from '../../core/terrain/surface';
import { COMMON_COLORS } from '../palette';

/** Réglages de la maquette (unités monde ; 1 tuile = 1 unité). */
export const FLUID_LOOK = {
  /** Ligne de niveau du rivage dans le champ reconstruit. */
  threshold: 0.5,
  /** Sous une tuile sèche voisine d'eau, la surface passe à `sink` sous le terrain (berge basse). */
  sink: 0.03,
  /** La lave épouse le terrain à `lavaLift` au-dessus. */
  lavaLift: 0.04,
  /** Profondeur d'eau qui donne la couleur la plus sombre (élévation : 0,16 = cœur d'un lac). */
  depthFull: 0.16,
  /** Rapides : chute de surface (unités) d'une tuile de rivière à la suivante, début et plein effet. */
  rapidFrom: 0.08,
  rapidTo: 0.3
} as const;

type RGB = readonly [number, number, number];
const rgb = (c: { r: number; g: number; b: number }): RGB => [c.r, c.g, c.b];
const hex = (h: string): RGB => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];
const lerp3 = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/**
 * Couleurs de la surface (avant éclairage), écrites en constantes dans le shader. Transparence simulée (D3) : au bord
 * d'un gué, le lit de sable se devine (`fordEdge` : 28 % de sable dans `WATER_SHALLOW`) ; le gué est `WATER_SHALLOW`,
 * l'eau profonde `WATER_DEEP`, son cœur plus sombre encore. Toutes dans la gamme de l'eau (160°–260°, COL-1 étendu,
 * `water-surface.test.ts`), écume comprise (blanc teinté de cyan). Sous l'eau et à sa lisière, le terrain montre un
 * lit (`bed`) ou la berge assombrie (`wetTint`), hors de la gamme de l'eau.
 */
export const FLUID_COLORS = {
  shallow: rgb(COMMON_COLORS.WATER_SHALLOW),
  fordEdge: lerp3(hex('#c8b27c'), rgb(COMMON_COLORS.WATER_SHALLOW), 0.72),
  deep: rgb(COMMON_COLORS.WATER_DEEP),
  core: hex('#0d4a55'),
  foam: hex('#dbf7f4'),
  bed: hex('#5c4b37'),
  wetTint: 0.78,
  lavaCrust: hex('#2a1712'),
  lavaHot: rgb(COMMON_COLORS.LAVA_GLOW),
  lavaCore: hex('#ffd25e')
} as const;

/**
 * Réglages du shader de l'eau (largeurs en unités du champ, qui monte d'environ 1,5 par tuile au rivage) : écume,
 * limite gué / profond et son trait, reflets du courant, défilement (tuiles par seconde, deux phases).
 */
export const WATER_SHADER = {
  foamWidth: 0.16,
  foamStrength: 0.85,
  deepEdge: 0.06,
  dropLine: 0.3,
  current: 0.35,
  flowSpeed: 0.3,
  rapidFoam: 0.8
} as const;

/**
 * Plage de décodage des coefficients du champ (octet 0 → lo, 255 → hi). Pour des valeurs binaires, le filtre inverse
 * de la B-spline donne des coefficients dans [−2, 4] loin des bords ; mesuré sur s0…s199 (eau, lave, eau profonde) :
 * −2,59 à 3,43 (bords recopiés). Plage retenue [−3, 4] : 0,027 par octet, erreur du champ ≤ 0,014.
 */
export const FIELD_RANGE = { lo: -3, hi: 4 } as const;

/** Nature d'une tuile pour la surface : 0 sec, 1 eau, 2 lave. */
export function fluidKind(t: TileData): 0 | 1 | 2 {
  if (t.fluid === 'LAVA') return 2;
  return t.isWater || t.fluid === 'WATER' ? 1 : 0;
}
const isDeep = (t: TileData) => fluidKind(t) === 1 && !t.isShallowWater;

// ---------------------------------------------------------------------------------------------------------
// B-spline cubique

/** Noyau de la B-spline cubique uniforme (support ]−2, 2[, somme 1 sur les entiers). */
export function bspline(x: number): number {
  x = Math.abs(x);
  return x < 1 ? 2 / 3 - x * x + (x * x * x) / 2 : x < 2 ? ((2 - x) ** 3) / 6 : 0;
}

/**
 * Coefficients de la B-spline cubique qui INTERPOLE `values` (W × H, ligne par ligne) aux centres des tuiles, bords
 * recopiés comme l'adressage `clamp` de la texture : (c[k−1] + 4 c[k] + c[k+1]) / 6 = v[k], ligne par ligne puis
 * colonne par colonne (séparable). Gauss-Seidel : la diagonale domine (4 contre 2), 40 itérations suffisent à 1e-12.
 */
export function interpolatingCoefficients(values: Float64Array, W: number, H: number): Float64Array {
  const c = Float64Array.from(values);
  const solve = (n: number, at: (k: number) => number) => {
    const src = new Float64Array(n);
    for (let k = 0; k < n; k++) src[k] = c[at(k)];
    const x = Float64Array.from(src);
    for (let it = 0; it < 40; it++) {
      for (let k = 0; k < n; k++) x[k] = (6 * src[k] - x[Math.max(0, k - 1)] - x[Math.min(n - 1, k + 1)]) / 4;
    }
    for (let k = 0; k < n; k++) c[at(k)] = x[k];
  };
  for (let y = 0; y < H; y++) solve(W, k => y * W + k);
  for (let x = 0; x < W; x++) solve(H, k => k * W + x);
  return c;
}

export interface FluidField {
  width: number;
  height: number;
  /** RGBA8, ligne 0 au nord : R eau, G lave, B eau profonde (coefficients codés sur FIELD_RANGE), A profondeur. */
  data: Uint8Array;
}

const encode = (c: number) => Math.max(0, Math.min(255, Math.round(((c - FIELD_RANGE.lo) / (FIELD_RANGE.hi - FIELD_RANGE.lo)) * 255)));
const decode = (b: number) => FIELD_RANGE.lo + (b / 255) * (FIELD_RANGE.hi - FIELD_RANGE.lo);

/** Champ des fluides d'une carte (pur, déterministe). */
export function buildFluidField(map: Pick<GeneratedMap, 'width' | 'height' | 'tiles'>): FluidField {
  const W = map.width, H = map.height;
  const water = new Float64Array(W * H), lava = new Float64Array(W * H), deep = new Float64Array(W * H);
  const data = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const t = map.tiles[y][x];
    const k = fluidKind(t);
    water[y * W + x] = k === 1 ? 1 : 0;
    lava[y * W + x] = k === 2 ? 1 : 0;
    deep[y * W + x] = isDeep(t) ? 1 : 0;
    data[4 * (y * W + x) + 3] = k === 1 ? Math.round(Math.min(1, Math.max(0, t.fluidDepth / FLUID_LOOK.depthFull)) * 255) : 0;
  }
  const cw = interpolatingCoefficients(water, W, H), cl = interpolatingCoefficients(lava, W, H), cd = interpolatingCoefficients(deep, W, H);
  for (let i = 0; i < W * H; i++) {
    data[4 * i] = encode(cw[i]);
    data[4 * i + 1] = encode(cl[i]);
    data[4 * i + 2] = encode(cd[i]);
  }
  return { width: W, height: H, data };
}

export interface FluidSample { water: number; lava: number; deep: number; depth: number }

/**
 * Miroir du shader (`hcFluidField`) : champ reconstruit au point de grille (gx, gy) (centres des tuiles aux entiers),
 * B-spline cubique exacte sur les octets de la texture (le shader l'obtient par 4 lectures bilinéaires).
 */
export function sampleFluidField(f: FluidField, gx: number, gy: number): FluidSample {
  const i0 = Math.floor(gx), j0 = Math.floor(gy);
  const acc = [0, 0, 0, 0];
  for (let j = j0 - 1; j <= j0 + 2; j++) {
    const by = bspline(gy - j);
    if (!by) continue;
    const jj = Math.min(f.height - 1, Math.max(0, j));
    for (let i = i0 - 1; i <= i0 + 2; i++) {
      const w = bspline(gx - i) * by;
      if (!w) continue;
      const o = 4 * (jj * f.width + Math.min(f.width - 1, Math.max(0, i)));
      for (let c = 0; c < 4; c++) acc[c] += w * f.data[o + c];
    }
  }
  return { water: decode(acc[0]), lava: decode(acc[1]), deep: decode(acc[2]), depth: acc[3] / 255 };
}

// ---------------------------------------------------------------------------------------------------------
// Maillage

export interface FluidMesh {
  positions: number[];
  indices: number[];
  normals: number[];
  /** Par sommet : r, g sens du courant (grille, codé 0,5 + 0,5·f ; +y = sud), b rapides, a 1 (dessus) ou 0 (jupe). */
  colors: number[];
  /** Cote de la surface au centre de chaque tuile (NaN hors du maillage), W × H. */
  heights: Float64Array;
  /** Mailles du dessus (quads entre quatre centres), triangles au total, dont ceux des jupes. */
  cells: number;
  triangles: number;
  skirtTriangles: number;
}

const N8: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

/** Cote de la surface au centre de la tuile (x, y) selon la règle de l'en-tête ; NaN si aucun fluide ne la touche. */
export function fluidVertexY(map: Pick<GeneratedMap, 'width' | 'height' | 'tiles'>, x: number, y: number, surface: SurfaceOptions): number {
  const t = map.tiles[y][x];
  const top = tileTopY(map, x, y, surface);
  const k = fluidKind(t);
  if (k === 1) return t.waterSurface * HEIGHT_SCALE;
  if (k === 2) return top + FLUID_LOOK.lavaLift;
  let lava = false, water = false;
  for (const [dx, dy] of N8) {
    const nx = x + dx, ny = y + dy;
    if (nx < 0 || ny < 0 || nx >= map.width || ny >= map.height) continue;
    const nk = fluidKind(map.tiles[ny][nx]);
    if (nk === 2) lava = true;
    else if (nk === 1) water = true;
  }
  if (lava) return top + FLUID_LOOK.lavaLift;
  return water ? top - FLUID_LOOK.sink : NaN;
}

const smoothstep = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Sens du courant (grille) et rapides, par tuile. Rivière : moyenne avec l'amont et l'aval (coudes adoucis). */
function flowField(map: Pick<GeneratedMap, 'width' | 'height' | 'tiles' | 'hydrology'>): { fx: Float64Array; fy: Float64Array; rapid: Float64Array } {
  const W = map.width, H = map.height;
  const fx = new Float64Array(W * H), fy = new Float64Array(W * H), rapid = new Float64Array(W * H);
  for (const r of map.hydrology?.rivers ?? []) {
    const tiles = r.tiles.filter(p => map.tiles[p.y][p.x].isWater);
    for (let i = 0; i < tiles.length; i++) {
      let sx = 0, sy = 0;
      for (let j = Math.max(0, i - 1); j <= Math.min(tiles.length - 1, i + 1); j++) { const t = map.tiles[tiles[j].y][tiles[j].x]; sx += t.flowX; sy += t.flowY; }
      const len = Math.hypot(sx, sy);
      const p = tiles[i];
      if (len > 1e-9) { fx[p.y * W + p.x] = sx / len; fy[p.y * W + p.x] = sy / len; }
      if (i + 1 < tiles.length) {
        const drop = (map.tiles[p.y][p.x].waterSurface - map.tiles[tiles[i + 1].y][tiles[i + 1].x].waterSurface) * HEIGHT_SCALE;
        const v = smoothstep(FLUID_LOOK.rapidFrom, FLUID_LOOK.rapidTo, drop);
        const q = tiles[i + 1];
        rapid[p.y * W + p.x] = Math.max(rapid[p.y * W + p.x], v);
        rapid[q.y * W + q.x] = Math.max(rapid[q.y * W + q.x], v);
      }
    }
  }
  // lave : lente coulée vers le bas (différences centrées de l'élévation), au plus 0,4
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (fluidKind(map.tiles[y][x]) !== 2) continue;
    const e = (xx: number, yy: number) => map.tiles[Math.min(H - 1, Math.max(0, yy))][Math.min(W - 1, Math.max(0, xx))].elevation;
    const gx = (e(x + 1, y) - e(x - 1, y)) / 2, gy = (e(x, y + 1) - e(x, y - 1)) / 2;
    const len = Math.hypot(gx, gy);
    if (len > 1e-6) { const s = Math.min(0.4, len * 4) / len; fx[y * W + x] = -gx * s; fy[y * W + x] = -gy * s; }
  }
  return { fx, fy, rapid };
}

/** Maillage de la surface des fluides (relief continu). Pur : la carte n'est pas modifiée. */
export function buildFluidMesh(map: Pick<GeneratedMap, 'width' | 'height' | 'tiles' | 'hydrology'>, surface: SurfaceOptions): FluidMesh {
  const W = map.width, H = map.height;
  const kind = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) kind[y * W + x] = fluidKind(map.tiles[y][x]);
  const cellOn = (x: number, y: number) => x >= 0 && y >= 0 && x < W - 1 && y < H - 1 && (kind[y * W + x] || kind[y * W + x + 1] || kind[(y + 1) * W + x] || kind[(y + 1) * W + x + 1]) > 0;
  const heights = new Float64Array(W * H).fill(NaN);
  const flow = flowField(map);
  const positions: number[] = [], normals: number[] = [], colors: number[] = [], indices: number[] = [];
  const index = new Int32Array(W * H).fill(-1);

  // flux d'une tuile sèche : moyenne de ses voisines fluides de même nature que sa surface
  const vertexFlow = (x: number, y: number): [number, number, number] => {
    const i = y * W + x;
    if (kind[i]) return [flow.fx[i], flow.fy[i], flow.rapid[i]];
    let sx = 0, sy = 0, r = 0, n = 0;
    for (const [dx, dy] of N8) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H || !kind[ny * W + nx]) continue;
      const j = ny * W + nx;
      sx += flow.fx[j]; sy += flow.fy[j]; r = Math.max(r, flow.rapid[j]); n++;
    }
    return n ? [sx / n, sy / n, r] : [0, 0, 0];
  };
  const pushVertex = (x: number, y: number, yW: number, top: boolean, nrm: [number, number, number]): number => {
    const w = tileToWorld(map, x, y);
    positions.push(w.x, yW, w.z);
    normals.push(...nrm);
    const [fx, fy, r] = vertexFlow(x, y);
    colors.push(0.5 + 0.5 * fx, 0.5 + 0.5 * fy, r, top ? 1 : 0);
    return positions.length / 3 - 1;
  };
  const vertex = (x: number, y: number): number => {
    const i = y * W + x;
    if (index[i] < 0) {
      heights[i] = fluidVertexY(map, x, y, surface);
      index[i] = pushVertex(x, y, heights[i], true, [0, 1, 0]);
    }
    return index[i];
  };

  let cells = 0;
  for (let y = 0; y < H - 1; y++) {
    for (let x = 0; x < W - 1; x++) {
      if (!cellOn(x, y)) continue;
      cells++;
      // même triangulation que le terrain (terrain-mesh.ts) : (i0, i2, i1) et (i1, i2, i3)
      const i0 = vertex(x, y), i1 = vertex(x + 1, y), i2 = vertex(x, y + 1), i3 = vertex(x + 1, y + 1);
      indices.push(i0, i2, i1, i1, i2, i3);
    }
  }
  const topTriangles = indices.length / 3;

  // jupes : bord du plateau, entre deux centres de tuiles de bord d'une maille du maillage, de la surface à la tranche
  const skirt = (x0: number, y0: number, x1: number, y1: number, outward: [number, number, number]) => {
    const h0 = heights[y0 * W + x0], h1 = heights[y1 * W + x1];
    const b0 = Math.max(tileTopY(map, x0, y0, surface), 0), b1 = Math.max(tileTopY(map, x1, y1, surface), 0);
    if (!(h0 > b0 + 1e-3 || h1 > b1 + 1e-3)) return;
    const t0 = pushVertex(x0, y0, h0, false, outward), t1 = pushVertex(x1, y1, h1, false, outward);
    const u0 = pushVertex(x0, y0, Math.min(b0, h0), false, outward), u1 = pushVertex(x1, y1, Math.min(b1, h1), false, outward);
    // orientation : face tournée vers l'extérieur (même convention que les tranches du terrain)
    const p = (i: number, k: number) => positions[i * 3 + k];
    const tri = (a: number, b: number, c: number) => {
      const ux = p(a, 0) - p(b, 0), uy = p(a, 1) - p(b, 1), uz = p(a, 2) - p(b, 2);
      const vx = p(c, 0) - p(b, 0), vy = p(c, 1) - p(b, 1), vz = p(c, 2) - p(b, 2);
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      if (nx * outward[0] + ny * outward[1] + nz * outward[2] >= 0) indices.push(a, b, c);
      else indices.push(a, c, b);
    };
    tri(t0, u0, t1);
    tri(t1, u0, u1);
  };
  for (let x = 0; x < W - 1; x++) {
    if (cellOn(x, 0)) skirt(x, 0, x + 1, 0, [0, 0, 1]);
    if (cellOn(x, H - 2)) skirt(x, H - 1, x + 1, H - 1, [0, 0, -1]);
  }
  for (let y = 0; y < H - 1; y++) {
    if (cellOn(0, y)) skirt(0, y, 0, y + 1, [-1, 0, 0]);
    if (cellOn(W - 2, y)) skirt(W - 1, y, W - 1, y + 1, [1, 0, 0]);
  }
  const triangles = indices.length / 3;
  return { positions, indices, normals, colors, heights, cells, triangles, skirtTriangles: triangles - topTriangles };
}

/**
 * Ce que l'image montre au point de grille (gx, gy), modèle sans GPU du shader et du test de profondeur : fluide
 * affiché (0 rien, 1 eau, 2 lave) si le champ dépasse le seuil ET si la surface passe au-dessus du terrain ; `gap` =
 * surface − terrain (unités monde, NaN hors du maillage).
 */
export function displayedFluid(map: Pick<GeneratedMap, 'width' | 'height' | 'tiles'>, field: FluidField, mesh: FluidMesh, surface: SurfaceOptions, gx: number, gy: number): { kind: 0 | 1 | 2; gap: number; cover: number } {
  const s = sampleFluidField(field, gx, gy);
  const cover = Math.max(s.water, s.lava);
  const y = fluidSurfaceY(mesh, map.width, map.height, gx, gy);
  const w = tileToWorld(map, gx, gy);
  const gap = y - coreSurfaceY(map, w.x, w.z, surface); // `surfaceY` du cœur : le terrain
  const kind = cover > FLUID_LOOK.threshold && gap > 0 ? (s.lava > s.water ? 2 : 1) : 0;
  return { kind, gap, cover };
}

/**
 * Part de chaque tuile où le fluide est affiché (n × n points par tuile), pour les tuiles fluides et leurs voisines
 * sèches (8-voisinage) ; les autres valent 0.
 */
export function displayedCoverage(map: Pick<GeneratedMap, 'width' | 'height' | 'tiles'>, field: FluidField, mesh: FluidMesh, surface: SurfaceOptions, n = 8): Float64Array {
  const W = map.width, H = map.height;
  const out = new Float64Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let near = false;
    for (let dy = -1; dy <= 1 && !near; dy++) for (let dx = -1; dx <= 1; dx++) {
      const nx = x + dx, ny = y + dy;
      if (nx >= 0 && ny >= 0 && nx < W && ny < H && fluidKind(map.tiles[ny][nx])) { near = true; break; }
    }
    if (!near) continue;
    let c = 0;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      // la carte s'arrête aux centres des tuiles de bord (terrain et surface)
      const gx = Math.min(W - 1, Math.max(0, x - 0.5 + (i + 0.5) / n)), gy = Math.min(H - 1, Math.max(0, y - 0.5 + (j + 0.5) / n));
      if (displayedFluid(map, field, mesh, surface, gx, gy).kind) c++;
    }
    out[y * W + x] = c / (n * n);
  }
  return out;
}

/**
 * Cote du dessus du maillage au point de grille (gx, gy), même interpolation que `surfaceY` (triangles du terrain) ;
 * NaN hors du maillage.
 */
export function fluidSurfaceY(mesh: FluidMesh, W: number, H: number, gx: number, gy: number): number {
  const x0 = Math.min(W - 2, Math.max(0, Math.floor(gx))), y0 = Math.min(H - 2, Math.max(0, Math.floor(gy)));
  const u = gx - x0, v = gy - y0;
  const h = (dx: number, dy: number) => mesh.heights[(y0 + dy) * W + x0 + dx];
  if (u + v <= 1) { const h0 = h(0, 0); return h0 + u * (h(1, 0) - h0) + v * (h(0, 1) - h0); }
  const h3 = h(1, 1);
  return h3 + (1 - u) * (h(0, 1) - h3) + (1 - v) * (h(1, 0) - h3);
}
