// Pièces générées en code pour les trous du kit (palissade, tente, feu, bannière, quai, pont,
// colonnes, nature bon marché). Repère Babylon : x est, y haut, z nord ; unités monde.
// Facettes plates (une normale par face), UV pris dans des cases de la texture Dungeon
// (coordonnées en pixels de l'image 1024², origine en haut à gauche, comme les UV glTF) :
// le build les recale ensuite dans l'atlas fusionné comme n'importe quelle pièce Dungeon.
// Chaque solide est convexe : l'orientation extérieure d'une face se déduit du centre du solide.

/** Cases de couleur (x en pixels, y0 = haut clair, y1 = bas sombre). */
export const SWATCH = {
  wood: { x: 576, y0: 30, y1: 230 },
  bark: { x: 940, y0: 40, y1: 230 },
  stoneLight: { x: 690, y0: 20, y1: 200 },
  stoneDark: { x: 50, y0: 40, y1: 230 },
  marble: { x: 60, y0: 270, y1: 470 },
  canvas: { x: 190, y0: 275, y1: 495 },
  red: { x: 448, y0: 530, y1: 750 },
  green: { x: 190, y0: 530, y1: 740 },
  greenDark: { x: 30, y0: 560, y1: 740 },
  fire: { x: 576, y0: 525, y1: 760 },
  ember: { x: 960, y0: 560, y1: 760 },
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
      this.uvs.push(sw.x / 1024, (sw.y0 + t * (sw.y1 - sw.y0)) / 1024);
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

/** Palissade : 8 pieux de 2,0 (± 0,12) à pointe, deux traverses côté intérieur (−z). Module 2 × 0,4. */
export function palisade() {
  const b = new Builder(), r = rng(7);
  for (let i = 0; i < 8; i++) {
    const x = -0.875 + i * 0.25, h = 1.72 + r() * 0.16;
    b.frustum({ sides: 6, r0: 0.12, r1: 0.12, y0: 0, y1: h, sw: SWATCH.bark, phase: r(), caps: false, xf: T.translate(x, 0, 0) });
    b.frustum({ sides: 6, r0: 0.12, r1: 0, y0: h, y1: h + 0.22 + r() * 0.06, sw: SWATCH.wood, phase: 0, caps: false, xf: T.translate(x, 0, 0) });
  }
  for (const y of [0.55, 1.35]) b.box(0, y, -0.15, 2.0, 0.12, 0.08, SWATCH.wood);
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
  b.frustum({ sides: 7, r0: 0.48, r1: 0, y0: 0.35, y1: 1.3, sw: SWATCH.greenDark });
  b.frustum({ sides: 7, r0: 0.38, r1: 0, y0: 0.85, y1: 1.8, sw: SWATCH.green, phase: 0.45 });
  b.frustum({ sides: 7, r0: 0.26, r1: 0, y0: 1.35, y1: 2.3, sw: SWATCH.green, phase: 0.9 });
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
    b.frustum({ sides: 6, r0: 0.28 * s, r1: 0, y0: 0.18 * s, y1: 0.55 * s, sw: SWATCH.green, xf: T.translate(x, 0, z) });
    b.frustum({ sides: 6, r0: 0.28 * s, r1: 0, y0: 0.18 * s, y1: 0, sw: SWATCH.greenDark, caps: false, xf: T.translate(x, 0, z) });
  }
  return b;
}

export const GENERATORS = { palisade, palisadePost, tent, campfire, banner, dock, bridge, columnFull, columnBroken, pine, rock, bush };
