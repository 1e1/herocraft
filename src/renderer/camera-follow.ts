/**
 * [SPEC-SYS-001] Caméra du jeu : calcul pur (aucune dépendance à Babylon), testable sous Node.
 *
 * Angle FIXE : `alpha` et `beta` restent ceux de `CANONICAL_VIEW` (la règle d'occultation de l'habillage,
 * `[SPEC-DRS-002]` « ombre de caméra », en dépend). Seuls la cible et le rayon bougent :
 * - vue de suivi (défaut) : zoom moyen, la cible suit les points d'intérêt avec zone morte et lissage,
 *   bornée pour ne pas montrer trop de vide hors du plateau ; à 2 points ou plus, barycentre et dézoom
 *   jusqu'à ce que tous tiennent dans le cadre, au plus jusqu'à la vue entière ;
 * - vue de repérage : tout le plateau, cible au centre.
 *
 * Promu de la maquette `tools/camera-demo/polar-camera.ts` (mode `fixe`, zoom `moyen`, PI `bary-dezoom`).
 * La projection reproduit celle de l'ArcRotateCamera de Babylon (repère main gauche, fov vertical).
 */
import { CAMERA_ALPHA, CAMERA_BETA } from '../core/dressing/occlusion';
import { HERO_DISPLAY_HEIGHT } from '../core/movement/gait';

/** Vue canonique : angle unique du jeu ; rayon et cible ne servent qu'à la pose initiale. */
export const CANONICAL_VIEW = Object.freeze({
  alpha: CAMERA_ALPHA,   // angle horizontal, -π/2,3 (même constante que l'ombre de caméra du cœur)
  beta: CAMERA_BETA,     // π/3,2 depuis la verticale (plongée ~34° sous l'horizon)
  radius: 46,
  target: Object.freeze({ x: 0, y: 0.8, z: 0 })
});

/** fov vertical par défaut d'une caméra Babylon. */
export const FOV = 0.8;
/** Hauteur affichée d'un héros, pour cadrer la tête autant que les pieds (source unique : `core/movement/gait.ts`). */
export { HERO_DISPLAY_HEIGHT };

export interface V3 { x: number; y: number; z: number }
export interface CameraPose { alpha: number; beta: number; radius: number; target: V3 }
export type CameraView = 'suivi' | 'reperage';

export interface FollowSettings {
  /** Rayon du zoom moyen (unités monde) : ≈ 46 px par tuile en 1920×1080. */
  followRadius: number;
  /** Demi-côté (tuiles) du carré de zone morte autour de la cible : le point d'intérêt y bouge sans entraîner la caméra. */
  deadZone: number;
  /** Durée de lissage (s) de l'amortissement critique (cible et rayon). */
  smoothTime: number;
  /** Vide toléré au-delà du bord du plateau, en tuiles, au milieu des bords gauche, droit et bas de l'écran. */
  voidMargin: number;
  /**
   * Bord haut : en plongée de 34°, le haut de l'écran voit loin (≈ 58 tuiles au-delà de la cible au zoom
   * moyen), ce qui n'est jamais tenable sur un plateau de 40 lignes. On borne donc le sol vu à cette hauteur
   * de l'écran (NDC, 0 = centre, 1 = bord haut) : au-dessus, le vide au nord est accepté.
   */
  topNdc: number;
  /** Marge (NDC) gardée autour des points d'intérêt quand ils sont plusieurs. */
  poiMargin: number;
}

export const DEFAULT_FOLLOW_SETTINGS: Readonly<FollowSettings> = Object.freeze({
  followRadius: 28,
  deadZone: 3,
  smoothTime: 0.6,
  voidMargin: 2,
  topNdc: 0.5,
  poiMargin: 0.1
});

export interface BoardInfo {
  width: number;
  height: number;
  /** Cote moyenne du sol, pour cadrer la vue entière. */
  groundY: number;
}

/** SmoothDamp (amortissement critique, approximation de Game Programming Gems 4), vitesse plafonnée. */
export function smoothDamp(cur: number, goal: number, vel: { v: number }, smoothTime: number, maxSpeed: number, dt: number): number {
  const st = Math.max(1e-4, smoothTime);
  const omega = 2 / st;
  const x = omega * dt;
  const exp = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
  let change = cur - goal;
  const maxChange = maxSpeed * st;
  change = Math.max(-maxChange, Math.min(maxChange, change));
  const g = cur - change;
  const temp = (vel.v + omega * change) * dt;
  vel.v = (vel.v - omega * temp) * exp;
  let out = g + (change + temp) * exp;
  if ((goal - cur > 0) === (out > goal)) { out = goal; vel.v = (out - goal) / dt; }
  return out;
}

// ---------- projection (identique à l'ArcRotateCamera de Babylon) ----------

export function eyeOf(p: CameraPose): V3 {
  const sb = Math.sin(p.beta);
  return {
    x: p.target.x + p.radius * Math.cos(p.alpha) * sb,
    y: p.target.y + p.radius * Math.cos(p.beta),
    z: p.target.z + p.radius * Math.sin(p.alpha) * sb
  };
}

/** Repère de la caméra (LookAtLH, haut = +y) : axes droite, haut, avant. */
function basis(p: CameraPose) {
  const e = eyeOf(p);
  let zx = p.target.x - e.x, zy = p.target.y - e.y, zz = p.target.z - e.z;
  const zl = Math.hypot(zx, zy, zz); zx /= zl; zy /= zl; zz /= zl;
  let xx = zz, xz = -zx; const xl = Math.hypot(xx, xz); xx /= xl; xz /= xl;
  const yx = zy * xz, yy = zz * xx - zx * xz, yz = -zy * xx;
  return { e, x: { x: xx, y: 0, z: xz }, y: { x: yx, y: yy, z: yz }, z: { x: zx, y: zy, z: zz } };
}

/** Coordonnées normalisées [-1, 1] (y vers le haut) et profondeur ; `null` derrière la caméra. */
export function projectNdc(p: CameraPose, q: V3, aspect: number, fov = FOV): { x: number; y: number; depth: number } | null {
  const { e, x, y, z } = basis(p);
  const dx = q.x - e.x, dy = q.y - e.y, dz = q.z - e.z;
  const vx = dx * x.x + dz * x.z, vy = dx * y.x + dy * y.y + dz * y.z, vz = dx * z.x + dy * z.y + dz * z.z;
  if (vz <= 1e-3) return null;
  const f = 1 / Math.tan(fov / 2);
  return { x: (vx * f) / (aspect * vz), y: (vy * f) / vz, depth: vz };
}

export function onScreen(p: CameraPose, q: V3, aspect: number, margin = 0): boolean {
  const n = projectNdc(p, q, aspect);
  return !!n && Math.abs(n.x) <= 1 - margin && Math.abs(n.y) <= 1 - margin;
}

/** Point du plan horizontal `y = planeY` vu au point NDC (nx, ny) ; `null` si le rayon ne le coupe pas devant. */
export function unprojectToPlane(p: CameraPose, nx: number, ny: number, planeY: number, aspect: number, fov = FOV): V3 | null {
  const { e, x, y, z } = basis(p);
  const t = Math.tan(fov / 2);
  const d = {
    x: z.x + nx * aspect * t * x.x + ny * t * y.x,
    y: z.y + nx * aspect * t * x.y + ny * t * y.y,
    z: z.z + nx * aspect * t * x.z + ny * t * y.z
  };
  if (d.y >= -1e-6) return null;
  const k = (planeY - e.y) / d.y;
  return { x: e.x + k * d.x, y: planeY, z: e.z + k * d.z };
}

/** Plus petit rayon qui garde tous les points dans le cadre (marge en NDC), par dichotomie. */
export function fitRadius(alpha: number, beta: number, target: V3, points: V3[], aspect: number, margin = 0.08, lo = 4, hi = 400): number {
  if (points.length === 0) return lo;
  const ok = (r: number) => points.every(q => onScreen({ alpha, beta, radius: r, target }, q, aspect, margin));
  if (ok(lo)) return lo;
  if (!ok(hi)) return hi;
  for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (ok(m)) hi = m; else lo = m; }
  return hi;
}

/** Taille à l'écran (pixels, largeur) d'une tuile posée à la cible, pour un écran `w`×`h`. */
export function tilePixels(p: CameraPose, w = 1920, h = 1080): number {
  const rx = -Math.sin(p.alpha), rz = Math.cos(p.alpha); // axe droit de l'écran, horizontal
  const a = projectNdc(p, { x: p.target.x - rx / 2, y: p.target.y, z: p.target.z - rz / 2 }, w / h);
  const b = projectNdc(p, { x: p.target.x + rx / 2, y: p.target.y, z: p.target.z + rz / 2 }, w / h);
  return a && b ? Math.abs(b.x - a.x) * w / 2 : 0;
}

/** Barycentre ; centre du plateau (au sol) sans point d'intérêt. */
export function barycenter(points: readonly V3[], fallback: V3): V3 {
  if (points.length === 0) return { ...fallback };
  const s = points.reduce((a, b) => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z }), { x: 0, y: 0, z: 0 });
  return { x: s.x / points.length, y: s.y / points.length, z: s.z / points.length };
}

/** Marge (NDC) minimale entre un point d'intérêt et le bord de l'écran. */
const FRAME_MARGIN = 0.05;

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

// ---------- contrôleur ----------

/**
 * Contrôleur de la caméra du jeu. Le plateau est centré sur l'origine du monde (`tileToWorld`) :
 * x ∈ [-largeur/2, largeur/2], z ∈ [-hauteur/2, hauteur/2].
 */
export class FollowCamera {
  readonly settings: FollowSettings;
  readonly board: BoardInfo;
  view: CameraView = 'suivi';
  /** Centre de la zone morte (x, z) : suit le point d'intérêt seulement quand il en sort. */
  private focus = { x: 0, z: 0 };
  private tx = 0; private tz = 0; private ty = 0; private radius: number = CANONICAL_VIEW.radius;
  private readonly vel = { tx: { v: 0 }, tz: { v: 0 }, ty: { v: 0 }, r: { v: 0 } };
  private initialized = false;

  constructor(board: BoardInfo, settings: Partial<FollowSettings> = {}) {
    this.board = board;
    this.settings = { ...DEFAULT_FOLLOW_SETTINGS, ...settings };
    this.ty = board.groundY;
  }

  /** Bascule vue de suivi ↔ vue de repérage ; renvoie la vue active. */
  toggleView(): CameraView {
    this.view = this.view === 'suivi' ? 'reperage' : 'suivi';
    return this.view;
  }

  setView(view: CameraView): void { this.view = view; }

  /** Rayon de la vue entière : les quatre coins du plateau dans le cadre, cible au centre. */
  overviewRadius(aspect: number): number {
    const { width: w, height: h, groundY } = this.board;
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sz]) => ({ x: sx * w / 2, y: groundY, z: sz * h / 2 }));
    return fitRadius(CANONICAL_VIEW.alpha, CANONICAL_VIEW.beta, { x: 0, y: groundY, z: 0 }, corners, aspect, 0.02);
  }

  /**
   * Cible bornée : au milieu des bords gauche, droit et bas de l'écran, et à la hauteur `topNdc` en haut,
   * le sol visible ne dépasse le plateau que de `voidMargin` tuiles. Si l'écran voit déjà plus large que le
   * plateau sur un axe, la cible est au centre du plateau sur cet axe (comme la vue entière).
   */
  clampTarget(t: V3, radius: number, aspect: number): V3 {
    const pose: CameraPose = { alpha: CANONICAL_VIEW.alpha, beta: CANONICAL_VIEW.beta, radius, target: t };
    const m = this.settings.voidMargin;
    const hw = this.board.width / 2, hh = this.board.height / 2;
    // Décalages (indépendants de la position de la cible) des points du sol vus aux milieux des bords.
    const edges = [[-1, 0], [1, 0], [0, -1], [0, this.settings.topNdc]]
      .map(([nx, ny]) => unprojectToPlane(pose, nx, ny, t.y, aspect))
      .filter((q): q is V3 => q !== null)
      .map(q => ({ x: q.x - t.x, z: q.z - t.z }));
    const minDx = Math.min(0, ...edges.map(e => e.x)), maxDx = Math.max(0, ...edges.map(e => e.x));
    const minDz = Math.min(0, ...edges.map(e => e.z)), maxDz = Math.max(0, ...edges.map(e => e.z));
    const axis = (v: number, lo: number, hi: number) => (lo > hi ? 0 : clamp(v, lo, hi));
    return {
      x: axis(t.x, -hw - m - minDx, hw + m - maxDx),
      y: t.y,
      z: axis(t.z, -hh - m - minDz, hh + m - maxDz)
    };
  }

  /** Pose d'équilibre (sans lissage) pour les points d'intérêt `pois` (positions monde, base au sol). */
  goalPose(pois: readonly V3[], aspect: number): CameraPose {
    const full = this.overviewRadius(aspect);
    const center = { x: 0, y: this.board.groundY, z: 0 };
    if (this.view === 'reperage') return this.pose(full, center);
    const P = barycenter(pois, center);
    const free = { x: this.focus.x, y: P.y, z: this.focus.z };
    const pts = pois.flatMap(h => [h, { x: h.x, y: h.y + HERO_DISPLAY_HEIGHT, z: h.z }]);
    let radius = Math.min(this.settings.followRadius, full);
    let target = this.keepInFrame(free, this.clampTarget(free, radius, aspect), radius, pts, aspect);
    if (pois.length > 1) {
      // Dézoom jusqu'à cadrer tous les points (pieds et têtes), au plus la vue entière ; la borne de la
      // cible dépend du rayon : quelques passes suffisent à stabiliser.
      for (let i = 0; i < 3; i++) {
        const fit = fitRadius(CANONICAL_VIEW.alpha, CANONICAL_VIEW.beta, target, pts, aspect, this.settings.poiMargin);
        radius = clamp(fit, Math.min(this.settings.followRadius, full), full);
        target = this.keepInFrame(free, this.clampTarget(free, radius, aspect), radius, pts, aspect);
      }
    }
    return this.pose(radius, target);
  }

  /**
   * Les points d'intérêt priment sur la borne : si la cible bornée en sort un du cadre (marge
   * `FRAME_MARGIN`), elle est ramenée vers la cible libre juste assez pour l'y remettre (dichotomie).
   */
  private keepInFrame(free: V3, bounded: V3, radius: number, pts: V3[], aspect: number): V3 {
    const at = (k: number): V3 => ({ x: bounded.x + (free.x - bounded.x) * k, y: bounded.y, z: bounded.z + (free.z - bounded.z) * k });
    const ok = (t: V3) => pts.every(q => onScreen(this.pose(radius, t), q, aspect, FRAME_MARGIN));
    if (pts.length === 0 || ok(bounded) || !ok(free)) return bounded;
    let lo = 0, hi = 1;
    for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2; if (ok(at(m))) hi = m; else lo = m; }
    return at(hi);
  }

  /** Place la caméra directement sur sa pose d'équilibre (chargement d'une carte, retour de la caméra libre). */
  reset(pois: readonly V3[], aspect: number): CameraPose {
    const P = barycenter(pois, { x: 0, y: this.board.groundY, z: 0 });
    this.focus = { x: P.x, z: P.z };
    const g = this.goalPose(pois, aspect);
    this.tx = g.target.x; this.tz = g.target.z; this.ty = g.target.y; this.radius = g.radius;
    for (const v of Object.values(this.vel)) v.v = 0;
    this.initialized = true;
    return g;
  }

  /** Avance de `dt` secondes et renvoie la pose de caméra. */
  update(dt: number, pois: readonly V3[], aspect: number): CameraPose {
    if (!this.initialized) return this.reset(pois, aspect);
    const P = barycenter(pois, { x: 0, y: this.board.groundY, z: 0 });
    // Zone morte : le centre suit le point d'intérêt seulement quand celui-ci sort du carré.
    const dz = this.settings.deadZone;
    this.focus.x = clamp(this.focus.x, P.x - dz, P.x + dz);
    this.focus.z = clamp(this.focus.z, P.z - dz, P.z + dz);
    const g = this.goalPose(pois, aspect);
    if (dt > 0) {
      const st = this.settings.smoothTime;
      this.tx = smoothDamp(this.tx, g.target.x, this.vel.tx, st, 1e6, dt);
      this.tz = smoothDamp(this.tz, g.target.z, this.vel.tz, st, 1e6, dt);
      this.ty = smoothDamp(this.ty, g.target.y, this.vel.ty, st, 1e6, dt);
      this.radius = smoothDamp(this.radius, g.radius, this.vel.r, st, 1e6, dt);
    }
    return this.pose(this.radius, { x: this.tx, y: this.ty, z: this.tz });
  }

  /** Toute pose sortie du contrôleur porte l'angle canonique, sans exception. */
  private pose(radius: number, target: V3): CameraPose {
    return { alpha: CANONICAL_VIEW.alpha, beta: CANONICAL_VIEW.beta, radius, target: { ...target } };
  }
}
