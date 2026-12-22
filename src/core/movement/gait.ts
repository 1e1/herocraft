/**
 * [SPEC-MOV-001] [SPEC-MAP-003] Choix et cadence des animations du héros (pur, sans moteur).
 *
 * - Une seule allure de déplacement à la fois, choisie sur la vitesse réelle, avec un fondu court entre deux :
 *   mélanger deux cycles de cadences différentes fait glisser le pied d'appui (mesuré : 1,2 t/s de glissement
 *   à 4 t/s avec 27 % de petite course, 0,06 t/s avec la course seule).
 * - La phase de chaque cycle est la DISTANCE parcourue divisée par sa foulée : le pied en appui avance à la
 *   vitesse du héros quelle que soit la vitesse instantanée (accélération, gué, marche de terrasse).
 * - Les poids rejoignent leur cible en `GAIT_FADE_S` : départ, arrivée (fondu vers le repos) et changement
 *   d'allure ne sont jamais secs ; à l'arrêt, la course se fige à sa phase et s'efface sous le repos.
 *
 * Vitesses naturelles mesurées par `tools/move-demo/probe-animations.ts` (tuiles/s) sur un héros de
 * `GAIT_REFERENCE_HEIGHT` = 2,5 tuiles, puis ramenées à la taille affichée `HERO_DISPLAY_HEIGHT` : la foulée d'un
 * personnage mis à l'échelle est proportionnelle à sa taille, la durée du cycle ne change pas.
 */

/**
 * [SPEC-MAP-003] Hauteur affichée du héros, en tuiles (source unique : le rendu du personnage, le cadrage de la
 * caméra et les allures la lisent ici). 2,5 jusqu'au 22/12/2026, ramenée à 2,2 à la demande du propriétaire
 * (« un personnage un peu plus petit » ; captures : tools/probes/reports/rendu-finitions). L'empreinte de jeu reste 2×2.
 */
export const HERO_DISPLAY_HEIGHT = 2.2;
/** Taille du héros sur laquelle les vitesses naturelles des animations ont été mesurées. */
export const GAIT_REFERENCE_HEIGHT = 2.5;

export interface Gait {
  /** Nom de l'AnimationGroup. */
  name: string;
  /** Vitesse sans glissement à la cadence d'origine (tuiles/s). */
  natural: number;
  /** Durée du cycle à la cadence d'origine (s). */
  cycle: number;
  /** Vitesse (tuiles/s) à partir de laquelle cette allure remplace la précédente (0 pour la première). */
  from: number;
}

/**
 * Allures mesurées à `GAIT_REFERENCE_HEIGHT` (2,5 tuiles), choix fait à `HERO_BASE_SPEED` = 3,2 t/s (rapport
 * tools/probes/reports/integration-mouvement) :
 * - `Running_A` (course, 4,59 t/s naturels à 2,5) dès 2,2 t/s : jouée à ×0,70 à pleine vitesse, son pied d'appui
 *   glisse de 0,11 t/s en ligne droite, contre 0,45 t/s pour `Running_B` accélérée à ×1,34 (qui glisse déjà de
 *   0,35 t/s à sa propre vitesse naturelle) ;
 * - `Running_B` (petite course, 2,39 t/s à 2,5) en dessous : gué (1,6 t/s), roseaux (1,44), marche gravie (≈ 1,6),
 *   où la course ralentie à ×0,35 aurait l'air d'un ralenti de cinéma.
 * La marche (0,83 t/s) ne sert pas : elle n'est pas dans l'asset du jeu.
 */
export const GAITS_AT_REFERENCE: readonly Gait[] = Object.freeze([
  { name: 'Running_B', natural: 2.39, cycle: 1.067, from: 0 },
  { name: 'Running_A', natural: 4.59, cycle: 0.8, from: 2.2 }
]);

/**
 * Allures d'un héros affiché à `height` tuiles : vitesses naturelles × height / 2,5 (foulée proportionnelle à la
 * taille, cycle inchangé), pour que le pied d'appui ne glisse pas. Les seuils `from` sont des vitesses de jeu : ils
 * ne changent pas.
 */
export function gaitsForHeight(height: number): readonly Gait[] {
  const k = height / GAIT_REFERENCE_HEIGHT;
  return Object.freeze(GAITS_AT_REFERENCE.map(g => Object.freeze({ ...g, natural: g.natural * k })));
}

/**
 * Allures du jeu, à `HERO_DISPLAY_HEIGHT` (2,2) : course 4,04 t/s naturels (jouée à ×0,79 à 3,2 t/s), petite course
 * 2,10 t/s.
 */
export const GAITS: readonly Gait[] = gaitsForHeight(HERO_DISPLAY_HEIGHT);
export const IDLE = 'Idle';
export const IDLE_CYCLE = 1.067;
/** Animations dont le jeu a besoin (asset `public/characters/knight.glb`). */
export const HERO_ANIMATIONS: readonly string[] = Object.freeze([IDLE, ...GAITS.map(g => g.name)]);
/** En dessous, le héros est à l'arrêt (repos pur). */
export const STOP_SPEED = 0.05;
/** Fin du fondu repos → première allure (tuiles/s). */
export const START_SPEED = 0.6;
/** Demi-largeur relative de la bande de fondu entre deux allures, autour de `from`. */
export const BLEND_WIDTH = 0.05;
/** Constante de temps des fondus (s) : ~95 % de la cible en 3 × GAIT_FADE_S ≈ 0,3 s. */
export const GAIT_FADE_S = 0.1;

export type GaitChoice = 'auto' | string;

/**
 * Constante de temps (s) de la vitesse qui CHOISIT l'allure (`GaitBlender`) : un ralentissement bref (une marche
 * gravie, ≈ 0,3 s) ne fait pas basculer course → petite course → course. La phase reste réglée sur la distance :
 * quelle que soit l'allure jouée, le pied d'appui suit le sol ; seul le mélange de deux allures le fait glisser.
 */
export const GAIT_SELECT_S = 0.3;

/**
 * Poids cibles de chaque animation (somme = 1). `v` (vitesse réelle) règle le repos et le départ ; `vSelect`
 * (défaut `v`) choisit l'allure de déplacement.
 */
export function gaitWeights(v: number, choice: GaitChoice = 'auto', gaits: readonly Gait[] = GAITS, vSelect = v): Record<string, number> {
  const w: Record<string, number> = { [IDLE]: 0 };
  for (const g of gaits) w[g.name] = 0;
  const fadeIn = (g: Gait, end: number) => {
    const u = Math.min(1, Math.max(0, (v - STOP_SPEED) / Math.max(1e-6, end - STOP_SPEED)));
    w[IDLE] = 1 - u; w[g.name] = u;
    return w;
  };
  if (choice !== 'auto') {
    const g = gaits.find(x => x.name === choice);
    if (!g) throw new Error('allure inconnue : ' + choice);
    return fadeIn(g, START_SPEED);
  }
  if (v <= STOP_SPEED) { w[IDLE] = 1; return w; }
  if (v < START_SPEED) return fadeIn(gaits[0], START_SPEED);
  for (let i = gaits.length - 1; i >= 1; i--) {
    const b = gaits[i], a = gaits[i - 1];
    const lo = b.from * (1 - BLEND_WIDTH), hi = b.from * (1 + BLEND_WIDTH);
    if (vSelect >= hi) { w[b.name] = 1; return w; }
    if (vSelect > lo) { const u = (vSelect - lo) / (hi - lo); w[a.name] = 1 - u; w[b.name] = u; return w; }
  }
  w[gaits[0].name] = 1;
  return w;
}

/** Phase (0..1) d'une allure après `s` tuiles parcourues : foulée = vitesse naturelle × cycle. */
export function gaitPhase(g: Gait, s: number): number {
  const p = s / (g.natural * g.cycle);
  return p - Math.floor(p);
}

/** Cadence équivalente (rapport à la vitesse d'origine) d'une allure à la vitesse v. */
export const playbackRate = (g: Gait, v: number) => v / g.natural;

export interface GaitFrame {
  /** Poids de chaque animation (somme = 1). */
  weights: Record<string, number>;
  /** Phase (0..1) de chaque animation. */
  phases: Record<string, number>;
}

/** Poids lissés dans le temps et phases : ce que le rendu applique au personnage à chaque image. */
export class GaitBlender {
  private w: Record<string, number>;
  private clock = 0;
  private vSel = 0;
  constructor(readonly gaits: readonly Gait[] = GAITS, readonly choice: GaitChoice = 'auto') {
    this.w = gaitWeights(0, choice, gaits);
  }
  /** Repos immédiat, sans fondu (nouvelle carte, téléportation). */
  reset(): void { this.w = gaitWeights(0, this.choice, this.gaits); this.vSel = 0; }
  /** Avance de `dt` s ; `v` vitesse réelle, `distance` distance totale parcourue (tuiles). */
  update(dt: number, v: number, distance: number): GaitFrame {
    this.clock += dt;
    // vitesse de choix : lissée, sauf au départ (le héros part dans l'allure de sa vitesse, pas en petite course)
    if (v <= STOP_SPEED) this.vSel = 0;
    else this.vSel = this.vSel <= STOP_SPEED ? v : this.vSel + (v - this.vSel) * (dt > 0 ? 1 - Math.exp(-dt / GAIT_SELECT_S) : 0);
    const target = gaitWeights(v, this.choice, this.gaits, Math.max(this.vSel, v));
    const k = dt > 0 ? 1 - Math.exp(-dt / GAIT_FADE_S) : 0;
    let sum = 0;
    for (const n of Object.keys(target)) { this.w[n] = (this.w[n] ?? 0) + (target[n] - (this.w[n] ?? 0)) * k; sum += this.w[n]; }
    const weights: Record<string, number> = {};
    for (const n of Object.keys(target)) weights[n] = sum > 0 ? this.w[n] / sum : (n === IDLE ? 1 : 0);
    const phases: Record<string, number> = { [IDLE]: (this.clock / IDLE_CYCLE) % 1 };
    for (const g of this.gaits) phases[g.name] = gaitPhase(g, distance);
    return { weights, phases };
  }
}
