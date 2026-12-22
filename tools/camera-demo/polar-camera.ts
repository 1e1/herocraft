/**
 * MAQUETTE — contrôleur de caméra « polaire » (pas du code de production).
 *
 * La caméra regarde le centre du plateau depuis l'extérieur : son cap horizontal suit le rayon
 * action → centre, et sa cible glisse le long de ce rayon. Deux réglages seulement : l'angle θ autour
 * du centre et la position ρ le long du rayon. Le centre du plateau et l'action tombent alors sur la
 * même verticale de l'écran (θ = alpha de l'ArcRotateCamera de Babylon).
 *
 * Pur : aucune dépendance à Babylon. Les dimensions viennent de la carte (`width`, `height`), jamais
 * d'une constante 54×30. La projection reproduit celle de l'ArcRotateCamera de Babylon (LH, fov vertical)
 * pour que les mesures faites hors navigateur valent pour l'image ; la page vérifie l'accord.
 */

export type RotationMode = 'continu' | 'cran90' | 'cran60' | 'cran45' | 'fixe';
export type ZoomLevel = 'entier' | 'moyen' | 'proche';
export type Framing = 'centre' | 'tiers';
export type PoiMode = 'actif' | 'meneur' | 'barycentre' | 'bary-dezoom';

export const ROTATION_MODES: readonly RotationMode[] = ['fixe', 'continu', 'cran90', 'cran60', 'cran45'];
export const ZOOM_LEVELS: readonly ZoomLevel[] = ['entier', 'moyen', 'proche'];
export const POI_MODES: readonly PoiMode[] = ['actif', 'meneur', 'barycentre', 'bary-dezoom'];

export interface CameraSettings {
  rotation: RotationMode;
  /** Rayon (tuiles) autour du centre dans lequel l'angle visé est gelé. */
  deadZone: number;
  /** Durée de lissage (s) de l'amortissement critique, angle comme glissement. */
  smoothTime: number;
  /** Vitesse angulaire maximale (degrés par seconde). */
  maxAngSpeed: number;
  /** Hystérésis des crans (degrés au-delà de la demi-largeur du secteur). */
  hysteresis: number;
  zoom: ZoomLevel;
  framing: Framing;
  poi: PoiMode;
}

export const DEFAULT_SETTINGS: Readonly<CameraSettings> = Object.freeze({
  rotation: 'continu',
  deadZone: 4,
  smoothTime: 0.6,
  maxAngSpeed: 90,
  hysteresis: 10,
  zoom: 'moyen',
  framing: 'centre',
  poi: 'actif'
});

/** Vue canonique de l'application (src/renderer/camera.ts), recopiée pour rester pur. */
export const CANON_ALPHA = -Math.PI / 2.3;
export const CANON_BETA = Math.PI / 3.2;
export const CANON_RADIUS = 46;
/** fov vertical par défaut d'une caméra Babylon. */
export const FOV = 0.8;
export const ASPECT = 16 / 9;
/** Rayons des zooms fixes (unités monde) ; `entier` est calculé pour cadrer tout le plateau. */
export const ZOOM_RADIUS: Record<Exclude<ZoomLevel, 'entier'>, number> = { moyen: 28, proche: 18 };
/** Hauteur affichée d'un héros (HERO_DISPLAY_HEIGHT). */
export const HERO_H = 2.5;

export interface V3 { x: number; y: number; z: number }
export interface CameraPose { alpha: number; beta: number; radius: number; target: V3 }

/** Ce que le contrôleur reçoit à chaque pas : positions monde des héros (base au sol). */
export interface PoiInput {
  heroes: V3[];
  /** Héros dont c'est le tour. */
  active: number;
  /** Héros meneur (désigné). */
  leader: number;
}

export interface BoardInfo { width: number; height: number; /** Cote moyenne du sol, pour cadrer « entier ». */ groundY: number }

const TAU = Math.PI * 2;
const DEG = 180 / Math.PI;
/** Ramène un angle dans ]-π, π]. */
export const wrap = (a: number) => { a = ((a + Math.PI) % TAU + TAU) % TAU - Math.PI; return a === -Math.PI ? Math.PI : a; };
/** Écart signé b − a, dans ]-π, π]. */
export const angDiff = (a: number, b: number) => wrap(b - a);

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

/** Coordonnées normalisées [-1, 1] (y vers le haut) et profondeur ; `null` derrière la caméra. */
export function projectNdc(p: CameraPose, q: V3, aspect = ASPECT, fov = FOV): { x: number; y: number; depth: number } | null {
  const e = eyeOf(p);
  let zx = p.target.x - e.x, zy = p.target.y - e.y, zz = p.target.z - e.z;
  const zl = Math.hypot(zx, zy, zz); zx /= zl; zy /= zl; zz /= zl;
  // x = up × z (LookAtLH), up = (0,1,0)
  let xx = zz, xz = -zx; const xl = Math.hypot(xx, xz); xx /= xl; xz /= xl;
  // y = z × x
  const yx = zy * xz, yy = zz * xx - zx * xz, yz = -zy * xx;
  const dx = q.x - e.x, dy = q.y - e.y, dz = q.z - e.z;
  const vx = dx * xx + dz * xz, vy = dx * yx + dy * yy + dz * yz, vz = dx * zx + dy * zy + dz * zz;
  if (vz <= 1e-3) return null;
  const f = 1 / Math.tan(fov / 2);
  return { x: (vx * f) / (aspect * vz), y: (vy * f) / vz, depth: vz };
}

export function onScreen(p: CameraPose, q: V3, margin = 0): boolean {
  const n = projectNdc(p, q);
  return !!n && Math.abs(n.x) <= 1 - margin && Math.abs(n.y) <= 1 - margin;
}

/** Plus petit rayon qui garde tous les points dans le cadre (marge en NDC), par dichotomie. */
export function fitRadius(alpha: number, beta: number, target: V3, points: V3[], margin = 0.08, lo = 4, hi = 400): number {
  if (points.length === 0) return lo;
  const ok = (r: number) => points.every(q => onScreen({ alpha, beta, radius: r, target }, q, margin));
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

/** Décalage de la cible vers le centre pour que l'action tombe au tiers bas de l'écran. */
export function thirdOffset(radius: number, beta: number, fov = FOV): number {
  const h = radius * Math.cos(beta);
  const back = radius * Math.sin(beta);
  const pitch = Math.PI / 2 - beta;
  const eps = Math.atan(Math.tan(fov / 2) / 3);
  return back - h / Math.tan(pitch + eps);
}

// ---------- contrôleur ----------

export interface ControllerState {
  /** Angle affiché (lissé, non replié : la rotation totale se lit dessus). */
  theta: number;
  thetaVel: { v: number };
  /** Angle visé brut (avant crans), gelé dans la zone morte. */
  rawGoal: number;
  /** Index du cran courant (modes à crans). */
  cran: number;
  /** Position lissée le long du rayon (modes tournants) ou cible lissée (mode fixe). */
  rho: number; rhoVel: { v: number };
  tx: number; txVel: { v: number }; tz: number; tzVel: { v: number };
  ty: number; tyVel: { v: number };
  radius: number; radiusVel: { v: number };
  /** Angle visé après crans (non replié, proche de theta). */
  goal: number;
  /** Point d'intérêt de la dernière image (monde). */
  poi: V3;
  inDeadZone: boolean;
}

export class PolarCamera {
  readonly settings: CameraSettings;
  readonly cx: number; readonly cz: number;
  private board: BoardInfo;
  state: ControllerState;

  constructor(board: BoardInfo, settings: Partial<CameraSettings> = {}) {
    this.board = board;
    this.settings = { ...DEFAULT_SETTINGS, ...settings };
    // Centre du plateau en monde : tileToWorld((w-1)/2, (h-1)/2) = (0, 0) par construction de surface.ts.
    this.cx = 0; this.cz = 0;
    this.state = {
      theta: CANON_ALPHA, thetaVel: { v: 0 }, rawGoal: CANON_ALPHA, cran: 0, goal: CANON_ALPHA,
      rho: 0, rhoVel: { v: 0 }, tx: 0, txVel: { v: 0 }, tz: 0, tzVel: { v: 0 }, ty: board.groundY, tyVel: { v: 0 },
      radius: CANON_RADIUS, radiusVel: { v: 0 }, poi: { x: 0, y: board.groundY, z: 0 }, inDeadZone: true
    };
  }

  /** Largeur angulaire d'un cran (radians), ou 0 hors mode à crans. */
  private step(): number {
    switch (this.settings.rotation) {
      case 'cran90': return Math.PI / 2;
      case 'cran60': return Math.PI / 3;
      case 'cran45': return Math.PI / 4;
      default: return 0;
    }
  }

  /** Point d'intérêt selon le réglage. */
  poiOf(input: PoiInput): V3 {
    const h = input.heroes;
    if (h.length === 0) return { x: this.cx, y: this.board.groundY, z: this.cz };
    if (this.settings.poi === 'actif') return h[Math.min(input.active, h.length - 1)];
    if (this.settings.poi === 'meneur') return h[Math.min(input.leader, h.length - 1)];
    const s = h.reduce((a, b) => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z }), { x: 0, y: 0, z: 0 });
    return { x: s.x / h.length, y: s.y / h.length, z: s.z / h.length };
  }

  private baseRadius(theta: number): number {
    if (this.settings.zoom === 'entier') {
      const { width: w, height: h, groundY } = this.board;
      const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sz]) => ({ x: sx * w / 2, y: groundY, z: sz * h / 2 }));
      return fitRadius(theta, CANON_BETA, { x: this.cx, y: groundY, z: this.cz }, corners, 0.02);
    }
    return ZOOM_RADIUS[this.settings.zoom];
  }

  /** Place la caméra directement sur sa position d'équilibre (début de scénario). */
  reset(input: PoiInput): CameraPose {
    const s = this.state;
    const P = this.poiOf(input);
    const a = Math.atan2(P.z - this.cz, P.x - this.cx);
    const inDz = Math.hypot(P.x - this.cx, P.z - this.cz) < this.settings.deadZone;
    s.rawGoal = this.settings.rotation === 'fixe' || inDz ? CANON_ALPHA : a;
    const st = this.step();
    s.cran = st ? Math.round(angDiff(CANON_ALPHA, s.rawGoal) / st) : 0;
    s.goal = this.settings.rotation === 'fixe' ? CANON_ALPHA : st ? CANON_ALPHA + s.cran * st : s.rawGoal;
    s.theta = s.goal;
    for (const v of [s.thetaVel, s.rhoVel, s.txVel, s.tzVel, s.tyVel, s.radiusVel]) v.v = 0;
    s.radius = this.goalRadius(s.theta, input, P);
    const u = { x: Math.cos(s.theta), z: Math.sin(s.theta) };
    s.rho = (P.x - this.cx) * u.x + (P.z - this.cz) * u.z;
    s.tx = P.x; s.tz = P.z; s.ty = P.y;
    return this.update(0, input);
  }

  private goalRadius(theta: number, input: PoiInput, P: V3): number {
    let r = this.baseRadius(theta);
    if (this.settings.poi === 'bary-dezoom' && input.heroes.length > 1 && this.settings.zoom !== 'entier') {
      const tgt = this.targetFor(theta, r, P);
      const pts = input.heroes.flatMap(h => [h, { x: h.x, y: h.y + HERO_H, z: h.z }]);
      r = Math.max(r, fitRadius(theta, CANON_BETA, tgt, pts, 0.1));
    }
    return r;
  }

  /** Cible d'équilibre (sans lissage) pour un angle, un rayon et un point d'intérêt. */
  private targetFor(theta: number, radius: number, P: V3): V3 {
    if (this.settings.zoom === 'entier') return { x: this.cx, y: this.board.groundY, z: this.cz };
    const u = { x: Math.cos(theta), z: Math.sin(theta) };
    let bx: number, bz: number;
    if (this.settings.rotation === 'fixe') { bx = P.x; bz = P.z; }
    else { const rho = (P.x - this.cx) * u.x + (P.z - this.cz) * u.z; bx = this.cx + rho * u.x; bz = this.cz + rho * u.z; }
    const d = this.settings.framing === 'tiers' ? thirdOffset(radius, CANON_BETA) : 0;
    return { x: bx - u.x * d, y: P.y, z: bz - u.z * d };
  }

  /** Avance d'un pas de `dt` secondes et renvoie la pose de caméra. */
  update(dt: number, input: PoiInput): CameraPose {
    const s = this.state;
    const cfg = this.settings;
    const P = this.poiOf(input);
    s.poi = P;
    const dist = Math.hypot(P.x - this.cx, P.z - this.cz);
    s.inDeadZone = dist < cfg.deadZone;
    if (!s.inDeadZone) s.rawGoal = Math.atan2(P.z - this.cz, P.x - this.cx);

    const st = this.step();
    let goal: number;
    if (cfg.rotation === 'fixe') goal = CANON_ALPHA;
    else if (st) {
      const center = CANON_ALPHA + s.cran * st;
      const off = angDiff(center, s.rawGoal);
      if (Math.abs(off) > st / 2 + (cfg.hysteresis / DEG)) s.cran = Math.round(angDiff(CANON_ALPHA, s.rawGoal) / st);
      goal = CANON_ALPHA + s.cran * st;
    } else goal = s.rawGoal;
    // but non replié, au plus près de l'angle courant (le plus court chemin)
    s.goal = s.theta + angDiff(s.theta, goal);
    if (dt > 0) s.theta = smoothDamp(s.theta, s.goal, s.thetaVel, cfg.smoothTime, cfg.maxAngSpeed / DEG, dt);

    const r = this.goalRadius(s.theta, input, P);
    if (dt > 0) s.radius = smoothDamp(s.radius, r, s.radiusVel, cfg.smoothTime, 1e6, dt);
    else s.radius = r;

    const u = { x: Math.cos(s.theta), z: Math.sin(s.theta) };
    let target: V3;
    if (cfg.zoom === 'entier') target = { x: this.cx, y: this.board.groundY, z: this.cz };
    else {
      const d = cfg.framing === 'tiers' ? thirdOffset(s.radius, CANON_BETA) : 0;
      if (dt > 0) s.ty = smoothDamp(s.ty, P.y, s.tyVel, cfg.smoothTime, 1e6, dt); else s.ty = P.y;
      if (cfg.rotation === 'fixe') {
        // témoin : travelling libre (x et z), sans rotation
        if (dt > 0) { s.tx = smoothDamp(s.tx, P.x, s.txVel, cfg.smoothTime, 1e6, dt); s.tz = smoothDamp(s.tz, P.z, s.tzVel, cfg.smoothTime, 1e6, dt); }
        else { s.tx = P.x; s.tz = P.z; }
        target = { x: s.tx - u.x * d, y: s.ty, z: s.tz - u.z * d };
      } else {
        // modèle du propriétaire : la cible reste SUR le rayon d'angle θ, seule ρ glisse
        const rhoGoal = (P.x - this.cx) * u.x + (P.z - this.cz) * u.z;
        if (dt > 0) s.rho = smoothDamp(s.rho, rhoGoal, s.rhoVel, cfg.smoothTime, 1e6, dt); else s.rho = rhoGoal;
        target = { x: this.cx + (s.rho - d) * u.x, y: s.ty, z: this.cz + (s.rho - d) * u.z };
      }
    }
    return { alpha: s.theta, beta: CANON_BETA, radius: s.radius, target };
  }
}

export const toDeg = (r: number) => r * DEG;
