// Pièces générées en code pour les trous du kit (palissade, tente, feu, bannière, quai, pont,
// colonnes, nature bon marché). Repère Babylon : x est, y haut, z nord ; unités monde.
// Facettes plates (une normale par face), UV pris dans des cases de couleur des textures Dungeon
// ou Medieval Hexagon (coordonnées en pixels de l'image 1024², origine en haut à gauche, comme les
// UV glTF), écrits directement dans l'espace de l'atlas fusionné (`ATLAS`) : le build ne les recale pas.
// Chaque solide est convexe : l'orientation extérieure d'une face se déduit du centre du solide.

/**
 * Atlas fusionné 2048 × 2048 : décalage (u, v) de chaque texture de pack, chacune occupant un quart
 * (u' = u·0,5 + u0, v' = v·0,5 + v0). Le quart bas-droit est vide.
 */
export const ATLAS = { size: 2048, dgn: { u: 0, v: 0 }, hlw: { u: 0.5, v: 0 }, hex: { u: 0, v: 0.5 } };

/** Cases de couleur (tex = texture source, x en pixels, y0 = haut clair, y1 = bas sombre). */
export const SWATCH = {
  wood: { tex: 'dgn', x: 576, y0: 30, y1: 230 },
  bark: { tex: 'dgn', x: 940, y0: 40, y1: 230 },
  stoneLight: { tex: 'dgn', x: 690, y0: 20, y1: 200 },
  stoneDark: { tex: 'dgn', x: 50, y0: 40, y1: 230 },
  marble: { tex: 'dgn', x: 60, y0: 270, y1: 470 },
  canvas: { tex: 'dgn', x: 190, y0: 275, y1: 495 },
  red: { tex: 'dgn', x: 448, y0: 530, y1: 750 },
  green: { tex: 'dgn', x: 190, y0: 530, y1: 740 },
  greenDark: { tex: 'dgn', x: 30, y0: 560, y1: 740 },
  fire: { tex: 'dgn', x: 576, y0: 525, y1: 760 },
  ember: { tex: 'dgn', x: 960, y0: 560, y1: 760 },
  rune: { tex: 'dgn', x: 704, y0: 280, y1: 420 },
  // Medieval Hexagon (P3) : verts de feuillage, pierre, toits, enduit, rouge de camp
  leaf: { tex: 'hex', x: 576, y0: 275, y1: 470 },
  leafDark: { tex: 'hex', x: 576, y0: 380, y1: 505 },
  pine: { tex: 'hex', x: 576, y0: 420, y1: 505 },
  rock: { tex: 'hex', x: 832, y0: 285, y1: 500 },
  hexStone: { tex: 'hex', x: 320, y0: 40, y1: 235 },
  hexStoneDark: { tex: 'hex', x: 448, y0: 30, y1: 220 },
  roof: { tex: 'hex', x: 832, y0: 20, y1: 240 },
  plaster: { tex: 'hex', x: 704, y0: 275, y1: 500 },
  hexWood: { tex: 'hex', x: 960, y0: 280, y1: 500 },
  hexRed: { tex: 'hex', x: 192, y0: 790, y1: 1010 },
  // Halloween (V1) : pierre grise du socle et des piliers de la clôture, fer noir des barreaux
  // (cases lues aux UV de `fence.gltf` : socle u ≈ 0,41, barreaux u ≈ 0,19).
  hlwStone: { tex: 'hlw', x: 420, y0: 88, y1: 112 },
  hlwIron: { tex: 'hlw', x: 192, y0: 40, y1: 195 },
};

/** Mulberry32 : aléa déterministe pour les petites irrégularités (hauteur des pieux, rochers). */
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Accumulateur de géométrie au format du build (positions, normales, UV en pixels Dungeon / 1024, indices). */
export class Builder {
  constructor() { this.positions = []; this.normals = []; this.uvs = []; this.indices = []; }

  /**
   * Polygone convexe plan. `outside` : point intérieur au solide (la normale pointe à l'opposé).
   * Convention d'ordre Babylon (constatée sur CreateBox en H0) : cross(b − a, c − a) opposé à la normale.
   */
  poly(pts, sw, inside, yRange) {
    let n = [0, 0, 0];
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i], q = pts[(i + 1) % pts.length];
      n[0] += (p[1] - q[1]) * (p[2] + q[2]);
      n[1] += (p[2] - q[2]) * (p[0] + q[0]);
      n[2] += (p[0] - q[0]) * (p[1] + q[1]);
    }
    const l = Math.hypot(...n);
    if (l < 1e-12) return;
    n = n.map(v => v / l);
    const c = pts.reduce((s, p) => [s[0] + p[0] / pts.length, s[1] + p[1] / pts.length, s[2] + p[2] / pts.length], [0, 0, 0]);
    if (dot(n, sub(c, inside)) < 0) n = n.map(v => -v);
    const base = this.positions.length / 3;
    const [ylo, yhi] = yRange;
    for (const p of pts) {
      const t = yhi > ylo ? Math.min(1, Math.max(0, (yhi - p[1]) / (yhi - ylo))) : 0.5;
      this.positions.push(p[0], p[1], p[2]);
      this.normals.push(n[0], n[1], n[2]);
      const o = ATLAS[sw.tex];
      this.uvs.push((sw.x / 1024) * 0.5 + o.u, ((sw.y0 + t * (sw.y1 - sw.y0)) / 1024) * 0.5 + o.v);
    }
    for (let i = 1; i + 1 < pts.length; i++) {
      const a = pts[0], b = pts[i], cc = pts[i + 1];
      const g = cross(sub(b, a), sub(cc, a));
      if (dot(g, n) < 0) this.indices.push(base, base + i, base + i + 1);
      else this.indices.push(base, base + i + 1, base + i);
    }
  }

  /** Solide convexe donné par ses faces (listes de points), transformé par `xf`. */
  solid(faces, sw, xf = p => p) {
    const tf = faces.map(f => f.map(xf));
    const all = tf.flat();
    const inside = all.reduce((s, p) => [s[0] + p[0] / all.length, s[1] + p[1] / all.length, s[2] + p[2] / all.length], [0, 0, 0]);
    const ys = all.map(p => p[1]);
    const yr = [Math.min(...ys), Math.max(...ys)];
    for (const f of tf) this.poly(f, sw, inside, yr);
  }

  /** Tronc de cône à `sides` côtés le long de +y local, de y0 à y1 ; r1 = 0 donne un cône. */
  frustum({ sides, r0, r1, y0, y1, sw, phase = 0, caps = true, xf }) {
    const ring = (r, y) => Array.from({ length: sides }, (_, i) => {
      const a = phase + (i / sides) * Math.PI * 2;
      return [Math.cos(a) * r, y, Math.sin(a) * r];
    });
    const lo = ring(r0, y0), hi = r1 > 0 ? ring(r1, y1) : null;
    const faces = [];
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides;
      faces.push(hi ? [lo[i], lo[j], hi[j], hi[i]] : [lo[i], lo[j], [0, y1, 0]]);
    }
    if (caps) { faces.push(lo); if (hi) faces.push(hi); }
    this.solid(faces, sw, xf);
  }

  /** Boîte centrée en (cx, cy, cz), tournée de `yaw` autour de y. */
  box(cx, cy, cz, sx, sy, sz, sw, yaw = 0, xf = p => p) {
    const hx = sx / 2, hy = sy / 2, hz = sz / 2;
    const v = (x, y, z) => [x, y, z];
    const c = [v(-hx, -hy, -hz), v(hx, -hy, -hz), v(hx, -hy, hz), v(-hx, -hy, hz), v(-hx, hy, -hz), v(hx, hy, -hz), v(hx, hy, hz), v(-hx, hy, hz)];
    const F = [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]];
    const co = Math.cos(yaw), si = Math.sin(yaw);
    const place = p => xf([cx + p[0] * co - p[2] * si, cy + p[1], cz + p[0] * si + p[2] * co]);
    this.solid(F.map(f => f.map(i => c[i])), sw, place);
  }
}

/** Composition de transformations simples pour poser un frustum couché ou décalé. */
export const T = {
  translate: (tx, ty, tz) => p => [p[0] + tx, p[1] + ty, p[2] + tz],
  /** couche l'axe y local le long de x (rotation de −90° autour de z), puis yaw autour de y */
  lieAlongX: (yaw = 0) => p => { const x = p[1], y = -p[0], z = p[2]; const c = Math.cos(yaw), s = Math.sin(yaw); return [x * c - z * s, y, x * s + z * c]; },
  tilt: (ax, az) => p => {
    // petite inclinaison autour de x puis de z
    let [x, y, z] = p;
    [y, z] = [y * Math.cos(ax) - z * Math.sin(ax), y * Math.sin(ax) + z * Math.cos(ax)];
    [x, y] = [x * Math.cos(az) - y * Math.sin(az), x * Math.sin(az) + y * Math.cos(az)];
    return [x, y, z];
  },
  chain: (...fs) => p => fs.reduce((q, f) => f(q), p),
};

// ------------------------------------------------------------------ pièces

/** Pieu de palissade à pointe, en (x, z), hauteur tirée par `r`. */
function stake(b, r, x, z, rad = 0.12) {
  const h = 1.72 + r() * 0.16;
  b.frustum({ sides: 6, r0: rad, r1: rad, y0: 0, y1: h, sw: SWATCH.bark, phase: r(), caps: false, xf: T.translate(x, 0, z) });
  b.frustum({ sides: 6, r0: rad, r1: 0, y0: h, y1: h + 0.22 + r() * 0.06, sw: SWATCH.wood, phase: 0, caps: false, xf: T.translate(x, 0, z) });
}

/**
 * Palissade de `n` tuiles : 4 pieux par tuile (pas de 0,25), deux traverses de chaque côté (z = ±0,15).
 * V1 : traverses des deux côtés (au lieu du seul côté intérieur) pour que la boîte soit symétrique en z :
 * module de 2, module de 1 et angle partagent ainsi le même axe et les mêmes faces extérieures (±0,19).
 */
function palisadeRun(n, seed) {
  const b = new Builder(), r = rng(seed);
  for (let i = 0; i < 4 * n; i++) stake(b, r, -n / 2 + 0.125 + i * 0.25, 0);
  for (const z of [-0.15, 0.15]) for (const y of [0.55, 1.35]) b.box(0, y, z, n, 0.12, 0.08, SWATCH.wood);
  return b;
}
/** Palissade : module de 2 × 0,38, 8 pieux de 2,0 (± 0,12) à pointe. */
export const palisade = () => palisadeRun(2, 7);
/** Palissade : module d'une tuile (4 pieux), même style. */
export const palisade1 = () => palisadeRun(1, 13);

/**
 * Angle de palissade, repère du pivot d'origine = centre de la tuile : deux pans pleins à 90°, vers
 * l'est (+x) et le nord (+z), sur l'axe des modules ; pieu d'angle plus épais au centre ; traverses
 * des deux côtés de chaque pan jusqu'au bord de la tuile (boîte : −0,19 … 0,5 sur x et z).
 */
export function palisadeCorner() {
  const b = new Builder(), r = rng(17);
  stake(b, r, 0, 0, 0.15);
  for (const d of [0.19, 0.38]) { stake(b, r, d, 0); stake(b, r, 0, d); }
  for (const s of [-0.15, 0.15]) for (const y of [0.55, 1.35]) {
    b.box(0.155, y, s, 0.69, 0.12, 0.08, SWATCH.wood); // pan est : x −0,19 … 0,5
    b.box(s, y, 0.155, 0.08, 0.12, 0.69, SWATCH.wood); // pan nord : z −0,19 … 0,5
  }
  return b;
}

/**
 * Clôture fer forgé générée dans le style de `hlw.fence.straight` à ×0,5 (mesures du fichier) : socle de
 * pierre 0,25 × 0,25, barreaux de fer au pas de 0,25 (0,25 → 1,0, pointe à 1,1), deux lisses à 0,45 et
 * 0,7. Hauteur 1,1, comme le module de 2.
 */
function fenceBars(b, xs, z, alongZ = false) {
  for (const t of xs) {
    const [x, zz] = alongZ ? [z, t] : [t, z];
    b.box(x, 0.625, zz, 0.07, 0.75, 0.07, SWATCH.hlwIron);
    b.frustum({ sides: 4, r0: 0.05, r1: 0, y0: 1.0, y1: 1.1, sw: SWATCH.hlwIron, phase: Math.PI / 4, caps: true, xf: T.translate(x, 0, zz) });
  }
}
/** Clôture : module d'une tuile, sans pilier (il bute sur le pilier du voisin, poteau ou angle). */
export function fence1() {
  const b = new Builder();
  b.box(0, 0.125, 0, 1.0, 0.25, 0.25, SWATCH.hlwStone);
  fenceBars(b, [-0.375, -0.125, 0.125, 0.375], 0);
  for (const y of [0.45, 0.7]) b.box(0, y, 0, 1.0, 0.05, 0.05, SWATCH.hlwIron);
  return b;
}
/**
 * Angle de clôture (pivot d'origine au centre de la tuile) : pilier de pierre 0,25 × 1,1 au centre,
 * deux pans à 90° (est et nord) avec socle, lisses et un barreau chacun, jusqu'au bord de la tuile.
 */
export function fenceCorner() {
  const b = new Builder();
  b.box(0, 0.55, 0, 0.25, 1.1, 0.25, SWATCH.hlwStone);
  b.box(0.3125, 0.125, 0, 0.375, 0.25, 0.25, SWATCH.hlwStone);
  b.box(0, 0.125, 0.3125, 0.25, 0.25, 0.375, SWATCH.hlwStone);
  fenceBars(b, [0.3125], 0);
  fenceBars(b, [0.3125], 0, true);
  for (const y of [0.45, 0.7]) {
    b.box(0.3125, y, 0, 0.375, 0.05, 0.05, SWATCH.hlwIron);
    b.box(0, y, 0.3125, 0.05, 0.05, 0.375, SWATCH.hlwIron);
  }
  return b;
}

// ------------------------------------------------------------------ poteaux de porte (V1)
// Corps plein ≤ 1,2 (hauteur occultante du manifeste), surmonté d'un élément fin (mât de 0,04 de rayon,
// bannière de 0,03 d'épaisseur, potence) qui monte vers 2,2 – 2,6 : repère visible de loin sans masquer
// le chemin. La bannière est dans le plan x–y : face à la caméra (au sud) à la rotation 0.

/** Mât, traverse, bannière rouge pendante et fleuron, à partir de y0 jusqu'à `top`. */
function mastBanner(b, y0, top, { mast = SWATCH.wood, flag = SWATCH.red, finial = SWATCH.fire, w = 0.42, h = 0.72 } = {}) {
  b.frustum({ sides: 6, r0: 0.045, r1: 0.035, y0, y1: top - 0.1, sw: mast });
  b.box(w / 2 + 0.02, top - 0.17, 0, w + 0.08, 0.04, 0.04, mast);
  b.box(w / 2 + 0.04, top - 0.19 - h / 2, 0, w, h, 0.03, flag);
  b.frustum({ sides: 4, r0: 0.07, r1: 0, y0: top - 0.1, y1: top, sw: finial, phase: Math.PI / 4 });
}

/** Poteau de porte de pierre : socle, fût carré, chapeau (1,2), mât à bannière rouge jusqu'à 2,6. */
export function gatepostStone() {
  const b = new Builder();
  b.box(0, 0.08, 0, 0.8, 0.16, 0.8, SWATCH.stoneDark);
  b.box(0, 0.16 + 0.44, 0, 0.66, 0.88, 0.66, SWATCH.stoneLight);
  b.box(0, 1.04 + 0.08, 0, 0.8, 0.16, 0.8, SWATCH.stoneDark);
  mastBanner(b, 1.2, 2.6);
  return b;
}

/** Poteau de porte de palissade : gros pieu à pointe et bandeau (1,2), mât à bannière rouge et brasero jusqu'à 2,5. */
export function gatepostPalisade() {
  const b = new Builder();
  b.frustum({ sides: 8, r0: 0.22, r1: 0.22, y0: 0, y1: 1.0, sw: SWATCH.bark, caps: true });
  b.frustum({ sides: 8, r0: 0.22, r1: 0, y0: 1.0, y1: 1.2, sw: SWATCH.wood, caps: false });
  b.frustum({ sides: 8, r0: 0.25, r1: 0.25, y0: 0.7, y1: 0.8, sw: SWATCH.stoneDark, caps: true });
  mastBanner(b, 1.1, 2.5, { mast: SWATCH.bark, finial: SWATCH.ember });
  return b;
}

/** Poteau de porte de clôture : pilier de pierre (1,15), mât de fer, potence et lanterne allumée, petite bannière ; 2,4. */
export function gatepostFence() {
  const b = new Builder();
  b.box(0, 0.06, 0, 0.36, 0.12, 0.36, SWATCH.hlwStone);
  b.box(0, 0.12 + 0.48, 0, 0.28, 0.96, 0.28, SWATCH.hlwStone);
  b.box(0, 1.08 + 0.035, 0, 0.34, 0.07, 0.34, SWATCH.hlwStone);
  b.frustum({ sides: 6, r0: 0.04, r1: 0.03, y0: 1.15, y1: 2.32, sw: SWATCH.hlwIron });
  b.frustum({ sides: 4, r0: 0.06, r1: 0, y0: 2.32, y1: 2.4, sw: SWATCH.hlwIron, phase: Math.PI / 4 });
  b.box(0.21, 2.2, 0, 0.42, 0.035, 0.035, SWATCH.hlwIron); // potence
  b.box(0.38, 2.12, 0, 0.02, 0.14, 0.02, SWATCH.hlwIron);
  b.box(0.38, 1.94, 0, 0.18, 0.22, 0.18, SWATCH.fire); // lanterne
  b.frustum({ sides: 4, r0: 0.12, r1: 0, y0: 2.05, y1: 2.12, sw: SWATCH.hlwIron, phase: Math.PI / 4, xf: T.translate(0.38, 0, 0) });
  b.box(-0.17, 1.78, 0, 0.26, 0.5, 0.03, SWATCH.red); // fanion
  return b;
}

// ------------------------------------------------------------------ ancres de village sans liseré (V1)

/** Puits 2×2 : margelle octogonale de pierre (0,7), eau, deux montants, traverse, treuil, petit toit à deux pans. Hauteur 2,1. */
export function well() {
  const b = new Builder();
  const ph = Math.PI / 8;
  b.frustum({ sides: 8, r0: 0.74, r1: 0.7, y0: 0, y1: 0.66, sw: SWATCH.hexStone, phase: ph });
  b.frustum({ sides: 8, r0: 0.76, r1: 0.76, y0: 0.66, y1: 0.74, sw: SWATCH.hexStoneDark, phase: ph });
  b.frustum({ sides: 8, r0: 0.56, r1: 0.56, y0: 0.74, y1: 0.75, sw: SWATCH.rune, phase: ph }); // eau
  for (const x of [-0.62, 0.62]) b.box(x, 1.3, 0, 0.12, 1.12, 0.12, SWATCH.hexWood);
  b.frustum({ sides: 6, r0: 0.07, r1: 0.07, y0: -0.6, y1: 0.6, sw: SWATCH.bark, xf: T.chain(T.lieAlongX(0), T.translate(0, 1.42, 0)) }); // treuil
  b.box(0, 1.15, 0, 0.16, 0.2, 0.16, SWATCH.wood); // seau
  b.box(0, 1.88, 0, 1.4, 0.08, 0.1, SWATCH.hexWood);
  gable(b, 0.86, 0.6, 1.9, 2.1, SWATCH.roof);
  return b;
}

/** Étal de marché 2×1 : comptoir, quatre montants, auvent rayé (rouge) incliné vers le sud, marchandises. Hauteur 1,9. */
export function stall() {
  const b = new Builder();
  b.box(0, 0.38, 0.05, 1.8, 0.76, 0.5, SWATCH.hexWood);
  b.box(0, 0.79, 0.02, 1.9, 0.06, 0.62, SWATCH.wood);
  for (const x of [-0.9, 0.9]) for (const [z, h] of [[-0.42, 1.62], [0.42, 1.82]]) b.box(x, h / 2, z, 0.08, h, 0.08, SWATCH.bark);
  const yS = 1.6, yN = 1.86, X = 0.98, Z = 0.48, t = 0.05;
  hexahedron(b, [[-X, yS, -Z], [X, yS, -Z], [X, yN, Z], [-X, yN, Z], [-X, yS + t, -Z], [X, yS + t, -Z], [X, yN + t, Z], [-X, yN + t, Z]], SWATCH.hexRed);
  for (const [x, sw] of [[-0.6, SWATCH.fire], [-0.2, SWATCH.leaf], [0.25, SWATCH.ember], [0.62, SWATCH.canvas]]) b.box(x, 0.9, -0.02, 0.3, 0.16, 0.36, sw);
  return b;
}

/** Charrette 2×1 : plateau à ridelles sur deux roues, brancards vers l'ouest, chargement (sacs, caisse). Hauteur ≈ 1,0. */
export function cart() {
  const b = new Builder();
  const wheel = T.chain(p => [p[0], p[2], p[1]], T.translate(0.15, 0.34, 0)); // axe le long de z
  for (const z of [-0.4, 0.4]) b.frustum({ sides: 8, r0: 0.34, r1: 0.34, y0: z - 0.04, y1: z + 0.04, sw: SWATCH.bark, xf: wheel });
  b.frustum({ sides: 6, r0: 0.04, r1: 0.04, y0: -0.36, y1: 0.36, sw: SWATCH.bark, xf: wheel }); // essieu
  b.box(0.2, 0.5, 0, 1.4, 0.08, 0.7, SWATCH.hexWood);
  for (const z of [-0.33, 0.33]) b.box(0.2, 0.66, z, 1.4, 0.24, 0.04, SWATCH.wood);
  for (const x of [-0.48, 0.88]) b.box(x, 0.66, 0, 0.04, 0.24, 0.7, SWATCH.wood);
  for (const z of [-0.25, 0.25]) b.box(-0.73, 0.44, z, 0.5, 0.05, 0.05, SWATCH.bark); // brancards
  b.box(0.45, 0.74, 0.05, 0.4, 0.4, 0.4, SWATCH.wood);
  for (const [x, z] of [[-0.12, -0.12], [0.05, 0.16]]) b.frustum({ sides: 6, r0: 0.17, r1: 0.12, y0: 0.54, y1: 0.86, sw: SWATCH.canvas, xf: T.translate(x, 0, z) });
  return b;
}

/** Maison 2×2 générée, même style que la 3×3 : soubassement, murs enduits, poteaux d'angle, toit, cheminée, porte au sud. Hauteur 2,6. */
export function house2() {
  const b = new Builder();
  b.box(0, 0.15, 0, 1.7, 0.3, 1.7, SWATCH.hexStone);
  b.box(0, 0.3 + 0.5, 0, 1.54, 1.0, 1.54, SWATCH.plaster);
  for (const x of [-0.77, 0.77]) for (const z of [-0.77, 0.77]) b.box(x, 0.8, z, 0.13, 1.0, 0.13, SWATCH.hexWood);
  b.box(0, 1.3, -0.78, 1.62, 0.1, 0.05, SWATCH.hexWood);
  gable(b, 0.92, 0.98, 1.3, 2.42, SWATCH.roof);
  b.box(0.42, 2.25, 0.36, 0.26, 0.7, 0.26, SWATCH.hexStoneDark);
  b.box(-0.3, 0.68, -0.785, 0.42, 0.76, 0.05, SWATCH.wood); // porte
  b.box(0.38, 0.88, -0.785, 0.32, 0.3, 0.04, SWATCH.hexStoneDark); // fenêtre sud
  b.box(0.785, 0.88, 0.1, 0.04, 0.3, 0.32, SWATCH.hexStoneDark); // fenêtre est
  return b;
}

/** Poteau de palissade : pieu épais à pointe, bandeau. */
export function palisadePost() {
  const b = new Builder();
  b.frustum({ sides: 8, r0: 0.2, r1: 0.2, y0: 0, y1: 2.05, sw: SWATCH.bark, caps: true });
  b.frustum({ sides: 8, r0: 0.2, r1: 0, y0: 2.05, y1: 2.35, sw: SWATCH.wood, caps: false });
  b.frustum({ sides: 8, r0: 0.23, r1: 0.23, y0: 1.5, y1: 1.62, sw: SWATCH.stoneDark, caps: true });
  return b;
}

/** Tente de camp : prisme en A sur 1,8 × 1,7, faîtage selon x, rabat avant, deux mâts. */
export function tent() {
  const b = new Builder();
  const L = 0.9, W = 0.85, H = 1.45;
  // deux pans (boîtes minces inclinées) remplacés par un prisme plein : 5 faces
  const p = [[-L, 0, -W], [L, 0, -W], [L, 0, W], [-L, 0, W], [-L, H, 0], [L, H, 0]];
  b.solid([[p[0], p[1], p[5], p[4]], [p[3], p[2], p[5], p[4]], [p[0], p[3], p[4]], [p[1], p[2], p[5]], [p[0], p[1], p[2], p[3]]], SWATCH.canvas);
  // ouverture sombre sur la face est
  b.solid([[[L + 0.01, 0, -0.35], [L + 0.01, 0, 0.35], [L + 0.01, 0.85, 0]], [[L - 0.02, 0, -0.35], [L - 0.02, 0, 0.35], [L - 0.02, 0.85, 0]], [[L + 0.01, 0, -0.35], [L - 0.02, 0, -0.35], [L - 0.02, 0.85, 0], [L + 0.01, 0.85, 0]], [[L + 0.01, 0, 0.35], [L - 0.02, 0, 0.35], [L - 0.02, 0.85, 0], [L + 0.01, 0.85, 0]], [[L + 0.01, 0, -0.35], [L - 0.02, 0, -0.35], [L - 0.02, 0, 0.35], [L + 0.01, 0, 0.35]]], SWATCH.bark);
  for (const x of [-L - 0.02, L + 0.02]) b.frustum({ sides: 4, r0: 0.04, r1: 0.04, y0: 0, y1: H + 0.2, sw: SWATCH.wood, xf: T.translate(x, 0, 0) });
  b.box(0, H + 0.02, 0, 2 * L + 0.1, 0.06, 0.06, SWATCH.wood);
  return b;
}

/** Feu de camp : cercle de 8 pierres, 3 bûches croisées, deux flammes. */
export function campfire() {
  const b = new Builder(), r = rng(11);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    b.box(Math.cos(a) * 0.36, 0.07, Math.sin(a) * 0.36, 0.16 + r() * 0.05, 0.14, 0.12, SWATCH.stoneDark, -a);
  }
  for (let i = 0; i < 3; i++) {
    const yaw = (i / 3) * Math.PI;
    b.frustum({ sides: 5, r0: 0.05, r1: 0.05, y0: -0.28, y1: 0.28, sw: SWATCH.bark, xf: T.chain(T.lieAlongX(yaw), T.translate(0, 0.07 + i * 0.05, 0)) });
  }
  b.frustum({ sides: 5, r0: 0.2, r1: 0, y0: 0.05, y1: 0.62, sw: SWATCH.ember, caps: true });
  b.frustum({ sides: 5, r0: 0.11, r1: 0, y0: 0.1, y1: 0.48, sw: SWATCH.fire, phase: 0.6, caps: false, xf: T.translate(0.08, 0, 0.05) });
  return b;
}

/** Bannière de camp : mât 2,1, traverse, drapeau rouge pendant. */
export function banner() {
  const b = new Builder();
  b.frustum({ sides: 6, r0: 0.05, r1: 0.04, y0: 0, y1: 2.1, sw: SWATCH.wood });
  b.box(0.25, 1.95, 0, 0.6, 0.05, 0.05, SWATCH.wood);
  b.box(0.27, 1.45, 0, 0.5, 0.95, 0.03, SWATCH.red);
  b.frustum({ sides: 6, r0: 0.18, r1: 0.12, y0: 0, y1: 0.16, sw: SWATCH.stoneDark });
  return b;
}

/** Ponton / quai : module 2 × 2, 5 planches sur 2 longerons, 4 pilotis de 0,75. Dessus à 0,75. */
export function dock() {
  const b = new Builder(), r = rng(3);
  for (const x of [-0.8, 0.8]) for (const z of [-0.75, 0.75]) b.frustum({ sides: 6, r0: 0.09, r1: 0.09, y0: 0, y1: 0.72, sw: SWATCH.bark, xf: T.translate(x, 0, z) });
  for (const z of [-0.75, 0.75]) b.box(0, 0.58, z, 2.0, 0.1, 0.12, SWATCH.bark);
  for (let i = 0; i < 5; i++) b.box(-0.8 + i * 0.4, 0.69, 0, 0.36, 0.06 + r() * 0.01, 1.95, SWATCH.wood);
  return b;
}

/** Tablier de pont : module 2 (selon x) × 3 de large, 6 planches transversales, 3 poutres, garde-corps bas (0,55) des deux côtés. */
export function bridge() {
  const b = new Builder(), r = rng(5);
  for (const z of [-1.1, 0, 1.1]) b.box(0, 0.08, z, 2.0, 0.16, 0.18, SWATCH.bark);
  for (let i = 0; i < 6; i++) b.box(-0.835 + i * 0.334, 0.2, 0, 0.3, 0.07 + r() * 0.01, 2.9, SWATCH.wood);
  for (const z of [-1.38, 1.38]) {
    for (const x of [-0.85, 0.85]) b.box(x, 0.46, z, 0.1, 0.5, 0.1, SWATCH.bark);
    b.box(0, 0.7, z, 2.0, 0.07, 0.08, SWATCH.wood);
  }
  return b;
}

/** Colonne antique entière : socle, fût à 10 pans légèrement fuselé, chapiteau. Hauteur 2,4. */
export function columnFull() {
  const b = new Builder();
  b.box(0, 0.1, 0, 0.8, 0.2, 0.8, SWATCH.stoneLight);
  b.frustum({ sides: 10, r0: 0.3, r1: 0.26, y0: 0.2, y1: 2.12, sw: SWATCH.marble, caps: false });
  b.frustum({ sides: 10, r0: 0.26, r1: 0.34, y0: 2.12, y1: 2.24, sw: SWATCH.marble, caps: false });
  b.box(0, 2.32, 0, 0.78, 0.16, 0.78, SWATCH.stoneLight);
  return b;
}

/** Colonne brisée : socle, tronçon de fût incliné à 0,9, tambour tombé dans l'empreinte. */
export function columnBroken() {
  const b = new Builder();
  b.box(0, 0.1, 0, 0.8, 0.2, 0.8, SWATCH.stoneLight);
  b.solid(brokenShaft(), SWATCH.marble);
  b.frustum({ sides: 10, r0: 0.17, r1: 0.17, y0: -0.2, y1: 0.2, sw: SWATCH.marble, xf: T.chain(T.lieAlongX(0.5), T.translate(-0.08, 0.17, -0.3)) });
  return b;
}
function brokenShaft() {
  const sides = 10, r = 0.28, faces = [];
  const lo = [], hi = [];
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2, x = Math.cos(a) * r, z = Math.sin(a) * r;
    lo.push([x, 0.2, z]);
    hi.push([x, 0.95 + 0.35 * x + 0.12 * z, z]); // cassure en biais
  }
  for (let i = 0; i < sides; i++) { const j = (i + 1) % sides; faces.push([lo[i], lo[j], hi[j], hi[i]]); }
  faces.push(hi);
  return faces;
}

/** Sapin vert bon marché : tronc à 5 pans, 3 cônes à 7 pans. Hauteur 2,3, rayon 0,48. */
export function pine() {
  const b = new Builder();
  b.frustum({ sides: 5, r0: 0.1, r1: 0.08, y0: 0, y1: 0.5, sw: SWATCH.bark, caps: false });
  // P3 : les trois étages dans la même case verte (l'étage bas était bleu-vert, case `greenDark`)
  b.frustum({ sides: 7, r0: 0.48, r1: 0, y0: 0.35, y1: 1.3, sw: SWATCH.pine });
  b.frustum({ sides: 7, r0: 0.38, r1: 0, y0: 0.85, y1: 1.8, sw: SWATCH.pine, phase: 0.45 });
  b.frustum({ sides: 7, r0: 0.26, r1: 0, y0: 1.35, y1: 2.3, sw: SWATCH.pine, phase: 0.9 });
  return b;
}

/** Rocher : octaèdre déformé de 0,55 × 0,3. */
export function rock() {
  const b = new Builder();
  const pts = [[0.28, 0.1, 0.02], [-0.26, 0.08, -0.04], [0.05, 0.12, 0.24], [-0.03, 0.09, -0.22], [0.06, 0.3, 0.01], [0.0, 0, 0.0]];
  const F = [[4, 0, 2], [4, 2, 1], [4, 1, 3], [4, 3, 0], [5, 2, 0], [5, 1, 2], [5, 3, 1], [5, 0, 3]];
  b.solid(F.map(f => f.map(i => pts[i])), SWATCH.stoneDark);
  return b;
}

/** Buisson : deux cônes doubles aplatis à 6 pans. */
export function bush() {
  const b = new Builder();
  for (const [x, z, s] of [[-0.1, 0.05, 1], [0.15, -0.08, 0.75]]) {
    // P3 : mêmes verts que le feuillu (l'ancien dessous était bleu-vert)
    b.frustum({ sides: 6, r0: 0.28 * s, r1: 0, y0: 0.18 * s, y1: 0.55 * s, sw: SWATCH.leaf, xf: T.translate(x, 0, z) });
    b.frustum({ sides: 6, r0: 0.28 * s, r1: 0, y0: 0.18 * s, y1: 0, sw: SWATCH.leafDark, caps: false, xf: T.translate(x, 0, z) });
  }
  return b;
}


// ------------------------------------------------------------------ pièces P3

/** Prisme à pignon : base rectangulaire (±L en x, ±W en z) à y0, faîtage selon x à y1. 5 faces. */
function gable(b, L, W, y0, y1, sw, xf = p => p) {
  const p = [[-L, y0, -W], [L, y0, -W], [L, y0, W], [-L, y0, W], [-L, y1, 0], [L, y1, 0]];
  b.solid([[p[0], p[1], p[5], p[4]], [p[3], p[2], p[5], p[4]], [p[0], p[3], p[4]], [p[1], p[2], p[5]], [p[0], p[1], p[2], p[3]]], sw, xf);
}

/** Solide à 8 sommets donnés (boîte déformée : 0-3 bas, 4-7 haut, même ordre que `Builder.box`). */
function hexahedron(b, c, sw) {
  const F = [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]];
  b.solid(F.map(f => f.map(i => c[i])), sw);
}

/** Maison 3×3 : soubassement de pierre, murs enduits, poteaux d'angle, toit à deux pans (faîtage x), cheminée, porte au sud. Hauteur 3,1. */
export function house3() {
  const b = new Builder();
  b.box(0, 0.175, 0, 2.5, 0.35, 2.5, SWATCH.hexStone);
  b.box(0, 0.35 + 0.625, 0, 2.3, 1.25, 2.3, SWATCH.plaster);
  for (const x of [-1.15, 1.15]) for (const z of [-1.15, 1.15]) b.box(x, 0.975, z, 0.16, 1.25, 0.16, SWATCH.hexWood);
  b.box(0, 1.55, -1.16, 2.4, 0.12, 0.06, SWATCH.hexWood); // sablière sud
  gable(b, 1.32, 1.4, 1.55, 2.85, SWATCH.roof);
  b.box(0.65, 2.6, 0.55, 0.32, 1.0, 0.32, SWATCH.hexStoneDark);
  b.box(-0.45, 0.8, -1.17, 0.55, 0.9, 0.06, SWATCH.wood); // porte
  for (const x of [0.5]) b.box(x, 1.05, -1.17, 0.4, 0.35, 0.05, SWATCH.hexStoneDark); // fenêtre sud
  for (const z of [-0.4, 0.5]) b.box(1.17, 1.05, z, 0.05, 0.35, 0.4, SWATCH.hexStoneDark); // fenêtres est
  return b;
}

/** Tour étroite 2×2 : fût octogonal de pierre légèrement fuselé, bandeau, toit conique, porte et meurtrières. Hauteur 4,5. */
export function tower() {
  const b = new Builder();
  const ph = Math.PI / 8;
  b.frustum({ sides: 8, r0: 0.86, r1: 0.74, y0: 0, y1: 3.0, sw: SWATCH.hexStone, phase: ph });
  b.frustum({ sides: 8, r0: 0.88, r1: 0.88, y0: 2.95, y1: 3.25, sw: SWATCH.hexStoneDark, phase: ph });
  b.frustum({ sides: 8, r0: 0.97, r1: 0, y0: 3.25, y1: 4.5, sw: SWATCH.roof, phase: ph });
  b.box(0, 0.55, -0.83, 0.5, 1.1, 0.08, SWATCH.wood, 0); // porte sud
  for (const [y, a] of [[1.9, -Math.PI / 2], [2.4, 0], [2.4, Math.PI]]) {
    const r = 0.79 - (y / 3) * 0.1;
    b.box(Math.sin(a) * r, y, -Math.cos(a) * r, 0.12, 0.42, 0.08, SWATCH.hexStoneDark, -a);
  }
  return b;
}

/** Feuillu bon marché : tronc à 5 pans, deux houppiers en double cône aplati à 6 pans (silhouette ronde). Hauteur 2,7. 34 triangles. */
export function leafy() {
  const b = new Builder();
  b.frustum({ sides: 5, r0: 0.12, r1: 0.08, y0: 0, y1: 1.15, sw: SWATCH.bark, caps: false });
  for (const [x, z, yc, r, up, down, ph] of [[0, 0, 1.75, 0.78, 0.62, 0.62, 0], [0.22, -0.14, 2.2, 0.52, 0.5, 0.42, 0.5]]) {
    b.frustum({ sides: 6, r0: r, r1: 0, y0: yc, y1: yc + up, sw: SWATCH.leaf, phase: ph, caps: false, xf: T.translate(x, 0, z) });
    b.frustum({ sides: 6, r0: r, r1: 0, y0: yc, y1: yc - down, sw: SWATCH.leafDark, phase: ph, caps: false, xf: T.translate(x, 0, z) });
  }
  return b;
}

/** Rocher irrégulier : couronne basse de 7 points, couronne haute de 7, sommet. 26 triangles. */
function boulder(seed, r, h) {
  const b = new Builder(), q = rng(seed);
  const n = 7, lo = [], hi = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const k = 0.8 + q() * 0.2;
    lo.push([Math.cos(a) * r * k, 0, Math.sin(a) * r * k * 0.85]);
    const a2 = a + Math.PI / n, k2 = 0.55 + q() * 0.2;
    hi.push([Math.cos(a2) * r * k2, h * (0.55 + q() * 0.15), Math.sin(a2) * r * k2 * 0.85]);
  }
  const top = [r * 0.1, h, -r * 0.05];
  const faces = [lo.slice().reverse()];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    faces.push([lo[i], lo[j], hi[i]], [lo[j], hi[j], hi[i]], [hi[i], hi[j], top]);
  }
  b.solid(faces, SWATCH.rock);
  return b;
}
export const rockMedium = () => boulder(21, 0.48, 0.62);
export const rockLarge = () => boulder(33, 0.98, 1.2);

/** Grande tente 3×2 : prisme en A de 2,7 × 1,84, faîtière rouge, ouverture sombre à l'est, mâts, piquets. Hauteur ≈ 2,15. */
export function tentLarge() {
  const b = new Builder();
  const L = 1.35, W = 0.92, H = 1.95;
  gable(b, L, W, 0, H, SWATCH.canvas);
  gable(b, L + 0.03, 0.22, H - 0.33, H + 0.05, SWATCH.hexRed); // bande de faîtage
  // ouverture sombre sur le pignon est (x = L), comme la petite tente
  const o = (x, z, y) => [x, y, z];
  b.solid([[o(L + 0.01, -0.45, 0), o(L + 0.01, 0.45, 0), o(L + 0.01, 0, 1.15)], [o(L - 0.02, -0.45, 0), o(L - 0.02, 0.45, 0), o(L - 0.02, 0, 1.15)],
    [o(L + 0.01, -0.45, 0), o(L - 0.02, -0.45, 0), o(L - 0.02, 0, 1.15), o(L + 0.01, 0, 1.15)], [o(L + 0.01, 0.45, 0), o(L - 0.02, 0.45, 0), o(L - 0.02, 0, 1.15), o(L + 0.01, 0, 1.15)],
    [o(L + 0.01, -0.45, 0), o(L - 0.02, -0.45, 0), o(L - 0.02, 0.45, 0), o(L + 0.01, 0.45, 0)]], SWATCH.bark);
  for (const x of [-L - 0.03, L + 0.03]) b.frustum({ sides: 4, r0: 0.05, r1: 0.05, y0: 0, y1: H + 0.25, sw: SWATCH.wood, xf: T.translate(x, 0, 0) });
  b.box(0, H + 0.06, 0, 2 * L + 0.14, 0.07, 0.07, SWATCH.wood);
  for (const x of [-1.42, 1.42]) for (const z of [-0.95, 0.95]) b.box(x, 0.06, z, 0.06, 0.12, 0.06, SWATCH.wood);
  return b;
}

/** Abri ouvert 2×2 : 4 poteaux, toit en appentis (haut au nord), lisse arrière, banc de rondins. Hauteur 1,95. */
export function shelter() {
  const b = new Builder();
  const yN = 1.9, yS = 1.4, t = 0.08, X = 0.98, Z = 0.95;
  const roofY = z => yS + ((z + Z) / (2 * Z)) * (yN - yS);
  hexahedron(b, [[-X, roofY(-Z), -Z], [X, roofY(-Z), -Z], [X, roofY(Z), Z], [-X, roofY(Z), Z], [-X, roofY(-Z) + t, -Z], [X, roofY(-Z) + t, -Z], [X, roofY(Z) + t, Z], [-X, roofY(Z) + t, Z]], SWATCH.hexWood);
  for (const x of [-0.82, 0.82]) for (const z of [-0.78, 0.78]) b.frustum({ sides: 5, r0: 0.07, r1: 0.06, y0: 0, y1: roofY(z), sw: SWATCH.bark, xf: T.translate(x, 0, z) });
  for (const y of [0.45, 0.9]) b.box(0, y, 0.8, 1.7, 0.1, 0.08, SWATCH.wood);
  b.frustum({ sides: 5, r0: 0.11, r1: 0.11, y0: -0.6, y1: 0.6, sw: SWATCH.bark, xf: T.chain(T.lieAlongX(0), T.translate(0, 0.11, 0.25)) });
  b.box(0.45, 0.2, -0.35, 0.4, 0.4, 0.4, SWATCH.wood); // caisse
  return b;
}

/** Totem de camp de monstres 1×1 : socle de pierres, mât, deux blocs sculptés peints, crâne à cornes, yeux de braise. Hauteur ≈ 2,15. */
export function totem() {
  const b = new Builder();
  b.frustum({ sides: 6, r0: 0.42, r1: 0.34, y0: 0, y1: 0.22, sw: SWATCH.stoneDark });
  b.frustum({ sides: 6, r0: 0.13, r1: 0.11, y0: 0.22, y1: 1.6, sw: SWATCH.bark, caps: false });
  b.box(0, 0.75, 0, 0.36, 0.34, 0.36, SWATCH.hexRed, 0.3);
  b.box(0, 1.2, 0, 0.3, 0.3, 0.3, SWATCH.wood, -0.2);
  b.box(0, 1.75, 0, 0.42, 0.4, 0.38, SWATCH.marble); // crâne
  b.box(0, 1.52, -0.08, 0.3, 0.12, 0.3, SWATCH.marble); // mâchoire
  for (const s of [-1, 1]) {
    b.frustum({ sides: 4, r0: 0.08, r1: 0, y0: 0, y1: 0.36, sw: SWATCH.stoneLight, xf: T.chain(T.tilt(0, -s * 1.0), T.translate(s * 0.2, 1.88, 0)) });
    b.box(s * 0.1, 1.8, -0.2, 0.08, 0.08, 0.03, SWATCH.ember);
  }
  return b;
}

/** Stèle runique (obélisque) 1×1 : socle, fût carré fuselé, pyramidion, trois runes lumineuses au sud. Hauteur 2,05. */
export function stele() {
  const b = new Builder();
  const ph = Math.PI / 4;
  b.box(0, 0.1, 0, 0.8, 0.2, 0.8, SWATCH.stoneDark);
  b.frustum({ sides: 4, r0: 0.36, r1: 0.25, y0: 0.2, y1: 1.72, sw: SWATCH.hexStone, phase: ph });
  b.frustum({ sides: 4, r0: 0.25, r1: 0, y0: 1.72, y1: 2.05, sw: SWATCH.hexStoneDark, phase: ph, caps: false });
  for (const y of [0.6, 0.95, 1.3]) {
    const d = (0.36 - ((y - 0.2) / 1.52) * 0.11) * Math.SQRT1_2;
    b.box(0, y, -d, 0.16, 0.08, 0.03, SWATCH.rune);
  }
  return b;
}

/** Autel bas 2×1 : deux marches, bloc, table de pierre, vasque de braise. Hauteur ≈ 1,15. */
export function altar() {
  const b = new Builder();
  b.box(0, 0.1, 0, 1.94, 0.2, 0.94, SWATCH.hexStoneDark);
  b.box(0, 0.25, 0, 1.7, 0.1, 0.76, SWATCH.hexStone);
  b.box(0, 0.6, 0, 1.3, 0.6, 0.5, SWATCH.marble);
  b.box(0, 0.96, 0, 1.6, 0.12, 0.7, SWATCH.stoneLight);
  b.frustum({ sides: 6, r0: 0.12, r1: 0.18, y0: 1.02, y1: 1.1, sw: SWATCH.stoneDark });
  b.frustum({ sides: 5, r0: 0.1, r1: 0, y0: 1.1, y1: 1.15, sw: SWATCH.ember, caps: true });
  return b;
}

/** Hauteur d'un palier du mode terrasses : HEIGHT_SCALE / DEFAULT_TERRACE_STEPS = 3,8 / 8 (src/core/terrain/surface.ts). */
export const TERRACE_STEP = 3.8 / 8;

/**
 * Marches 2×1 : rachètent exactement un palier (0,475) sur la profondeur d'une tuile, en 3 marches
 * de 0,158 montant vers le nord (+z). Posées sur la terrasse basse, bord nord contre la terrasse haute.
 */
export function stairs() {
  const b = new Builder();
  const n = 3, h = TERRACE_STEP / n;
  for (let i = 0; i < n; i++) {
    const z0 = -0.5 + i / n, z1 = -0.5 + (i + 1) / n, top = (i + 1) * h;
    b.box(0, top / 2, (z0 + z1) / 2, 2.0, top, z1 - z0, SWATCH.hexStone);
  }
  return b;
}

/** Socle de pierre w×w (dalle de fondation) : semelle, corps en retrait, dalle de couronnement. Hauteur visible = 1 palier. */
function plinth(w) {
  const b = new Builder();
  const s = TERRACE_STEP;
  b.box(0, 0.05, 0, w, 0.1, w, SWATCH.hexStoneDark);
  b.box(0, 0.1 + (s - 0.18) / 2, 0, w - 0.1, s - 0.18, w - 0.1, SWATCH.hexStone);
  b.box(0, s - 0.04, 0, w - 0.02, 0.08, w - 0.02, SWATCH.stoneLight);
  return b;
}
export const plinth2 = () => plinth(2);
export const plinth3 = () => plinth(3);

export const GENERATORS = {
  palisade1, palisadeCorner, fence1, fenceCorner, gatepostStone, gatepostPalisade, gatepostFence, well, stall, cart, house2,
  palisade, palisadePost, tent, campfire, banner, dock, bridge, columnFull, columnBroken, pine, rock, bush,
  house3, tower, leafy, rockMedium, rockLarge, tentLarge, shelter, totem, stele, altar, stairs, plinth2, plinth3,
};
