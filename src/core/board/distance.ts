/**
 * [SPEC-BRD-001] Transformée de distance euclidienne exacte (Felzenszwalb et Huttenlocher, 2012), au carré.
 *
 * Entiers exacts : les distances au carré sont des sommes de carrés d'entiers, sous 2^53 ; l'algorithme ne fait
 * que choisir parmi elles (les divisions servent seulement à comparer des abscisses d'intersection). Une
 * distance de chanfrein 3-4 (chapitre 08) s'écarte de l'euclidienne d'environ 8 % : au-delà de 12 texels, elle
 * manquerait WAT-2 (« exacte à une sous-tuile près »). D'où ce calcul exact.
 */

const INF = 1e20;

/**
 * Distance 1D au carré, en place sur `f` (n valeurs, pas `stride` à partir de `offset`). Les points infinis
 * n'entrent pas dans l'enveloppe inférieure : aucune arithmétique sur `INF`, donc des entiers exacts.
 * Intersections : rapports d'entiers exacts ; quand l'intersection tombe exactement sur un entier, les deux
 * paraboles y donnent la même distance, le choix est donc sans effet.
 */
function edt1d(f: Float64Array, offset: number, stride: number, n: number, d: Float64Array, v: Int32Array, z: Float64Array, g: Float64Array): void {
  for (let i = 0; i < n; i++) g[i] = f[offset + i * stride];
  let k = -1;
  for (let q = 0; q < n; q++) {
    if (g[q] >= INF) continue;
    if (k < 0) {
      k = 0;
      v[0] = q;
      z[0] = -INF;
      z[1] = INF;
      continue;
    }
    let s: number;
    while (true) {
      const p = v[k];
      s = (g[q] + q * q - (g[p] + p * p)) / (2 * q - 2 * p);
      if (s <= z[k]) k--; // z[0] = −INF : k ne passe jamais sous 0
      else break;
    }
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = INF;
  }
  if (k < 0) {
    for (let i = 0; i < n; i++) f[offset + i * stride] = INF;
    return;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    const p = v[k];
    d[q] = (q - p) * (q - p) + g[p];
  }
  for (let i = 0; i < n; i++) f[offset + i * stride] = d[i];
}

/**
 * Distance euclidienne au carré, en texels, de chaque texel au texel le plus proche où `mask` vaut `want`.
 * `INF` (1e20) si aucun texel ne vaut `want`.
 */
export function squaredDistanceTo(mask: Uint8Array, width: number, height: number, want: 0 | 1): Float64Array {
  const f = new Float64Array(width * height);
  for (let i = 0; i < f.length; i++) f[i] = (mask[i] ? 1 : 0) === want ? 0 : INF;
  const n = Math.max(width, height);
  const d = new Float64Array(n);
  const v = new Int32Array(n);
  const z = new Float64Array(n + 1);
  const g = new Float64Array(n);
  for (let x = 0; x < width; x++) edt1d(f, x, width, height, d, v, z, g);
  for (let y = 0; y < height; y++) edt1d(f, y * width, 1, width, d, v, z, g);
  return f;
}

export const DISTANCE_INF = INF;
