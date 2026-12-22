/**
 * [SPEC-MOV-001] Modèle de déplacement du héros. MODULE PUR (aucun moteur, aucun DOM).
 * Promu de la maquette `tools/move-demo/` (étude : tools/probes/reports/explo-mouvement/rapport.md).
 *
 * Le héros suit une polyligne d'ancres 2×2 (sortie de l'A*). À pas de temps fixe, on intègre :
 * - une vitesse de base `baseSpeed` (tuiles/s) ; une diagonale mesure √2 tuile, rien de caché ;
 * - un facteur de sol : moyenne des facteurs des 4 tuiles de l'empreinte sous l'ancre la plus proche ;
 * - un facteur de relief par segment : longueur effective d + `uphillCost`·montée + `downhillCost`·descente
 *   (cotes monde des empreintes, mode terrasses), soit facteur = d / longueur effective ;
 * - un facteur de virage, selon la formule choisie :
 *     'penalite' (A) : arrêt sur place de `turnPenaltyPer45` s par tranche de 45° à chaque sommet ;
 *     'pivot'    (B) : le cap tourne au plus à `turnRate` °/s vers la direction du chemin lissée sur `lookAhead`
 *                      tuiles (corde centrée sur le héros) ; la vitesse d'avance est multipliée par
 *                      max(`turnMinFactor`, cos(écart cap / marche)), et tombe à 0 (pivot sur place) au-delà de 90° ;
 *                      un sommet de plus de 90° est abordé en freinant jusqu'à l'arrêt (demi-tour) ;
 *     'aucun'           : témoin, cap instantané, aucune perte ;
 * - accélération au départ (0 → pleine vitesse en `accelTime`), freinage avant l'arrivée (en `decelTime`),
 *   aussi aux baisses de vitesse visée (entrée dans l'eau…), sans anticipation.
 */

export interface Pt { x: number; y: number }

/** Types de sol réellement distingués (voir `groundKindOfTile`). */
export type GroundKind = 'eau' | 'roseaux' | 'marais' | 'scories' | 'verre' | 'fleurs' | 'chemin' | 'salle';
export const GROUND_KINDS: readonly GroundKind[] = ['eau', 'roseaux', 'marais', 'scories', 'verre', 'fleurs', 'chemin', 'salle'];

export type TurnMode = 'aucun' | 'penalite' | 'pivot';

/** [SPEC-MOV-001] Vitesse de base du héros (tuiles/s) : décision du propriétaire du 22/12/2026. */
export const HERO_BASE_SPEED = 3.2;

export interface MovementParams {
  /** Vitesse de croisière sur sol neutre et plat, en tuiles par seconde (`HERO_BASE_SPEED`). */
  baseSpeed: number;
  /** Durée pour passer de l'arrêt à la pleine vitesse (s). Valeur : 0,25. */
  accelTime: number;
  /** Durée pour freiner de la pleine vitesse à l'arrêt (s). Valeur : 0,2. */
  decelTime: number;
  /** Formule de virage. Valeur : 'pivot'. */
  turnMode: TurnMode;
  /** Formule A : arrêt en secondes par tranche de 45° de changement de direction. Valeur : 0,06. */
  turnPenaltyPer45: number;
  /** Formule B : vitesse de rotation maximale du cap (°/s). Valeur : 360 (demi-tour en 0,5 s). */
  turnRate: number;
  /** Formule B : facteur d'avance minimal quand le cap est très écarté de la marche. Valeur : 0,2. */
  turnMinFactor: number;
  /** Formule B : longueur de la corde qui donne le cap visé, en tuiles (lisse les zigzags de la grille). Valeur : 1,2. */
  lookAhead: number;
  /** Ralentissement par le sol activé. */
  ground: boolean;
  /** Ralentissement par le relief activé. */
  relief: boolean;
  /** Multiplicateur de vitesse par type de sol (1 = neutre). */
  groundFactors: Record<GroundKind, number>;
  /** Tuiles de longueur ajoutées par unité monde gravie (une marche de terrasse = 0,475). Valeur : 2. */
  uphillCost: number;
  /** Tuiles de longueur ajoutées par unité monde descendue. Valeur : 0,5. */
  downhillCost: number;
}

export const DEFAULT_GROUND_FACTORS: Readonly<Record<GroundKind, number>> = Object.freeze({
  eau: 0.5,      // gué (eau peu profonde) : l'A* actuel double déjà le coût
  roseaux: 0.45, // gué encombré de roseaux
  marais: 0.8,   // biome SWAMP (absent des empreintes praticables mesurées, gardé pour plus tard)
  scories: 0.9,  // sol volcanique (basalte, scories)
  verre: 1,      // verre météoritique : lisse, rien ne retient
  fleurs: 1,     // touffes de fleurs : décor
  chemin: 1,     // hors salle : le rendu teinte toute tuile praticable hors salle en « chemin battu »
  salle: 1
});

export const DEFAULT_PARAMS: Readonly<MovementParams> = Object.freeze({
  baseSpeed: HERO_BASE_SPEED,
  accelTime: 0.25,
  decelTime: 0.2,
  turnMode: 'pivot' as TurnMode,
  turnPenaltyPer45: 0.06,
  turnRate: 360,
  turnMinFactor: 0.2,
  lookAhead: 1.2,
  ground: true,
  relief: true,
  groundFactors: DEFAULT_GROUND_FACTORS,
  uphillCost: 2,
  downhillCost: 0.5
});

/** Ce que le modèle lit d'une tuile (sous-ensemble de `TileData`). */
export interface TileLike {
  biome: string; lithology: string; isShallowWater: boolean; fluid: string; prop: string | null; roomId?: number; walkable: boolean;
}

/** Type de sol d'une tuile, du plus spécifique au plus général. */
export function groundKindOfTile(t: TileLike): GroundKind {
  if (t.isShallowWater || t.fluid === 'WATER') return t.prop === 'REEDS' ? 'roseaux' : 'eau';
  if (t.lithology === 'LITHO_METEORIC') return 'verre';
  if (t.lithology === 'LITHO_VOLCANIC') return 'scories';
  if (t.biome === 'SWAMP') return 'marais';
  if (t.prop === 'FLOWER_CLUSTER') return 'fleurs';
  return t.roomId !== undefined ? 'salle' : 'chemin';
}

/** Terrain vu par le modèle, indexé par ancre 2×2 (coin haut-gauche). */
export interface Terrain {
  /** Types de sol des 4 tuiles de l'empreinte. */
  kinds(ax: number, ay: number): GroundKind[];
  /** Cote monde de pose de l'empreinte (unités monde ; 1 tuile = 1). */
  baseY(ax: number, ay: number): number;
}

/** Terrain plat et neutre (tests, comparaisons). */
export const FLAT: Terrain = { kinds: () => ['chemin', 'chemin', 'chemin', 'chemin'], baseY: () => 0 };

export function groundFactor(p: MovementParams, terrain: Terrain, ax: number, ay: number): number {
  if (!p.ground) return 1;
  const k = terrain.kinds(ax, ay);
  return k.reduce((s, g) => s + p.groundFactors[g], 0) / k.length;
}

/** Facteur de relief d'un pas a → b (d = longueur horizontale). */
export function reliefFactor(p: MovementParams, dy: number, d: number): number {
  if (!p.relief || d <= 0) return 1;
  const extra = dy > 0 ? p.uphillCost * dy : -p.downhillCost * dy;
  return d / (d + extra);
}

/** Durée d'un pas de grille à vitesse établie (sans virage ni accélération) : coût « temps » pour l'A*. */
export function stepTime(p: MovementParams, terrain: Terrain, a: Pt, b: Pt): number {
  const d = Math.hypot(b.x - a.x, b.y - a.y);
  const f = groundFactor(p, terrain, b.x, b.y) * reliefFactor(p, terrain.baseY(b.x, b.y) - terrain.baseY(a.x, a.y), d);
  return d / (p.baseSpeed * f);
}

export interface Sample {
  t: number;
  /** Position (ancre fractionnaire). */
  x: number; y: number;
  /** Distance parcourue depuis le départ (tuiles) : sert de phase aux animations. */
  s: number;
  /** Cap en radians, convention grille : 0 = +x, π/2 = +y. */
  heading: number;
  /** Vitesse instantanée (tuiles/s). */
  v: number;
  /** Facteurs appliqués à la vitesse visée. */
  fGround: number; fRelief: number; fTurn: number;
  /** Type de sol majoritaire sous le héros. */
  kind: GroundKind;
  /** Vrai pendant un arrêt de virage (formule A) ou un pivot sur place (formule B, écart > 90°). */
  pivoting: boolean;
}

export interface SimResult { samples: Sample[]; duration: number; length: number }

const wrapA = (a: number) => { a = ((a + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI; return a; };

/** Changement de direction au sommet i (radians, 0..π). */
export function turnAngleAt(path: Pt[], i: number): number {
  if (i <= 0 || i >= path.length - 1) return 0;
  const a = Math.atan2(path[i].y - path[i - 1].y, path[i].x - path[i - 1].x);
  const b = Math.atan2(path[i + 1].y - path[i].y, path[i + 1].x - path[i].x);
  return Math.abs(wrapA(b - a));
}

/**
 * Intègre le déplacement le long d'un chemin, à pas fixe `dt`. `initialHeading` : cap de départ (défaut :
 * direction du premier pas, le héros est déjà tourné ; donner un autre cap pour simuler un demi-tour au départ).
 * `initialSpeed` : vitesse au départ (replanification en cours de route : pas d'arrêt).
 */
export function simulatePath(path: Pt[], terrain: Terrain, p: MovementParams, dt = 1 / 60, initialHeading?: number, initialSpeed = 0): SimResult {
  const samples: Sample[] = [];
  if (path.length < 2) {
    const q = path[0] ?? { x: 0, y: 0 };
    samples.push({ t: 0, x: q.x, y: q.y, s: 0, heading: initialHeading ?? 0, v: 0, fGround: 1, fRelief: 1, fTurn: 1, kind: majority(terrain.kinds(q.x, q.y)), pivoting: false });
    return { samples, duration: 0, length: 0 };
  }
  const cum = [0];
  for (let i = 1; i < path.length; i++) cum.push(cum[i - 1] + Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y));
  const L = cum[cum.length - 1];
  const at = (s: number): { x: number; y: number; i: number } => {
    s = Math.max(0, Math.min(L, s));
    let i = 0; while (i < path.length - 2 && cum[i + 1] <= s) i++;
    const u = (s - cum[i]) / Math.max(1e-9, cum[i + 1] - cum[i]);
    return { x: path[i].x + (path[i + 1].x - path[i].x) * u, y: path[i].y + (path[i + 1].y - path[i].y) * u, i };
  };
  const segDir = (i: number) => Math.atan2(path[i + 1].y - path[i].y, path[i + 1].x - path[i].x);
  const accel = p.baseSpeed / Math.max(1e-3, p.accelTime);
  const decel = p.baseSpeed / Math.max(1e-3, p.decelTime);
  const omega = (p.turnRate * Math.PI) / 180;

  let s = 0, v = Math.max(0, initialSpeed), t = 0;
  let heading = initialHeading ?? segDir(0);
  let pivotLeft = 0, lastVertex = 0;
  // formule B : un sommet de plus de 90° impose un pivot sur place ; on freine pour y arriver à l'arrêt
  // (sinon le héros recule sur le segment suivant en regardant encore vers l'avant)
  const stops: number[] = [];
  if (p.turnMode === 'pivot') for (let k = 1; k < path.length - 1; k++) if (turnAngleAt(path, k) > Math.PI / 2 + 1e-9) stops.push(cum[k]);
  if (p.turnMode === 'penalite' && initialHeading !== undefined) pivotLeft = p.turnPenaltyPer45 * Math.abs(wrapA(segDir(0) - initialHeading)) / (Math.PI / 4);

  const record = (fG: number, fR: number, fT: number, pivoting: boolean) => {
    const q = at(s);
    const ax = Math.round(q.x), ay = Math.round(q.y);
    samples.push({ t, x: q.x, y: q.y, s, heading, v, fGround: fG, fRelief: fR, fTurn: fT, kind: majority(terrain.kinds(ax, ay)), pivoting });
  };
  record(1, 1, 1, pivotLeft > 0);
  for (let guard = 0; guard < 1e6 && s < L - 1e-6; guard++) {
    const q = at(s);
    const i = q.i;
    const ax = Math.round(q.x), ay = Math.round(q.y);
    const fG = groundFactor(p, terrain, ax, ay);
    const d = cum[i + 1] - cum[i];
    const fR = reliefFactor(p, terrain.baseY(path[i + 1].x, path[i + 1].y) - terrain.baseY(path[i].x, path[i].y), d);
    let fT = 1;
    if (p.turnMode === 'penalite') {
      // arrêt au passage de chaque sommet
      if (i > lastVertex) { for (let k = lastVertex + 1; k <= i; k++) pivotLeft += p.turnPenaltyPer45 * turnAngleAt(path, k) / (Math.PI / 4); lastVertex = i; }
      if (pivotLeft > 1e-9) { pivotLeft -= dt; v = 0; heading = segDir(i); t += dt; record(fG, fR, 0, true); continue; }
      heading = segDir(i);
    } else if (p.turnMode === 'pivot') {
      // cap visé : corde centrée sur le héros (lisse les zigzags de la grille, amorce le virage avant le sommet)
      const h = p.lookAhead / 2;
      const a0 = at(s - h), a1 = at(s + h);
      let want = Math.hypot(a1.x - a0.x, a1.y - a0.y) > 0.2 * p.lookAhead ? Math.atan2(a1.y - a0.y, a1.x - a0.x) : segDir(i);
      // demi-tour serré : la corde peut pointer à plus de 90° du segment ; on vise alors le segment (sinon blocage à l'arrêt)
      if (Math.cos(wrapA(want - segDir(i))) <= 0) want = segDir(i);
      const err = wrapA(want - heading);
      heading = wrapA(heading + Math.sign(err) * Math.min(Math.abs(err), omega * dt));
      // écart restant entre le cap et la direction réelle de marche : au-delà de 90°, pivot sur place
      const c = Math.cos(wrapA(segDir(i) - heading));
      fT = c <= 0 ? 0 : Math.max(p.turnMinFactor, c);
    } else heading = segDir(i);
    const target = p.baseSpeed * fG * fR * fT;
    // freinage avant l'arrivée
    const nextStop = stops.find(c => c > s + 1e-6) ?? L;
    const vStop = Math.sqrt(2 * decel * Math.max(0, nextStop - s));
    const goal = Math.min(target, vStop);
    v = goal > v ? Math.min(goal, v + accel * dt) : Math.max(goal, v - decel * dt);
    if (nextStop - s < 0.02) v = Math.max(v, 0.2); // pas de reptation infinie sur les derniers centimètres
    s = Math.min(L, s + v * dt);
    t += dt;
    record(fG, fR, fT, fT === 0);
  }
  if (s < L - 1e-6) throw new Error('simulation bloquée : le héros n\'atteint pas la fin du chemin');
  samples[samples.length - 1].v = 0;
  return { samples, duration: t, length: L };
}

function majority(k: GroundKind[]): GroundKind {
  const c = new Map<GroundKind, number>();
  for (const g of k) c.set(g, (c.get(g) ?? 0) + 1);
  return [...c.entries()].sort((a, b) => b[1] - a[1])[0][0];
}

/** Position interpolée à l'instant t (échantillons à pas fixe). */
export function sampleAt(r: SimResult, t: number): Sample {
  const S = r.samples;
  if (t <= 0) return S[0];
  if (t >= r.duration) return S[S.length - 1];
  let lo = 0, hi = S.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (S[m].t <= t) lo = m; else hi = m; }
  const a = S[lo], b = S[hi], u = (t - a.t) / Math.max(1e-9, b.t - a.t);
  return { ...a, t, x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u, s: a.s + (b.s - a.s) * u, v: a.v + (b.v - a.v) * u, heading: a.heading + wrapA(b.heading - a.heading) * u };
}

/**
 * Temps perdu à un sommet de virage d'angle `deg` (formule courante), mesuré par simulation sur terrain plat :
 * L de 6 + 6 tuiles contre 12 tuiles droites. Sert de coût de virage à l'A*.
 */
export function turnLossTable(p: MovementParams): Record<number, number> {
  const out: Record<number, number> = {};
  const straight = simulatePath([{ x: 0, y: 0 }, { x: 12, y: 0 }], FLAT, p).duration;
  for (const deg of [0, 45, 90, 135, 180]) {
    const a = (deg * Math.PI) / 180;
    const bend = [{ x: 0, y: 0 }, { x: 6, y: 0 }, { x: 6 + 6 * Math.cos(a), y: 6 * Math.sin(a) }];
    out[deg] = Math.max(0, simulatePath(bend, FLAT, p).duration - straight);
  }
  return out;
}
