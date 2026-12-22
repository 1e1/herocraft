/**
 * MAQUETTE mouvement — choix et cadence des animations (pur, sans moteur).
 *
 * Vitesses naturelles mesurées par `probe-animations.ts` (tuiles/s pour un héros de 2,5 tuiles, ε = 2 %).
 * Une seule allure à la fois selon la vitesse réelle (Idle, marche, petite course, course), fondu bref entre deux ; la phase de chaque cycle est la DISTANCE parcourue divisée par sa foulée, si bien que le pied en appui
 * avance exactement à la vitesse du héros (pas de glissement) quelle que soit la vitesse instantanée.
 */

export interface Gait {
  /** Nom de l'AnimationGroup. */
  name: string;
  /** Vitesse sans glissement à la cadence d'origine (tuiles/s). */
  natural: number;
  /** Durée du cycle à la cadence d'origine (s). */
  cycle: number;
}

/** Mesuré : tools/probes/reports/explo-mouvement/animations.md. */
export const GAITS: readonly Gait[] = [
  { name: 'Walking_A', natural: 0.83, cycle: 1.067 },
  { name: 'Running_B', natural: 2.39, cycle: 1.067 },
  { name: 'Running_A', natural: 4.59, cycle: 0.8 }
];
export const IDLE = 'Idle';
export const IDLE_CYCLE = 1.067;
/** En dessous, le héros est considéré à l'arrêt (Idle pur). */
export const STOP_SPEED = 0.05;

export type GaitChoice = 'auto' | string;

/**
 * Largeur relative des fondus entre deux allures voisines, de part et d'autre de leur moyenne géométrique.
 * Étroite à dessein : deux cycles de cadences différentes mélangés font glisser le pied d'appui (mesuré dans la
 * maquette : 1,2 t/s de glissement à 4 t/s avec 27 % de Running_B, 0,06 t/s avec Running_A seul). À 0,05, la bande
 * course légère / course va de 3,15 à 3,48 t/s : 3,6 t/s (base 4 sur scories, facteur 0,9) reste en course pure.
 */
export const BLEND_WIDTH = 0.05;

/** Poids de chaque animation pour une vitesse donnée (somme = 1). */
export function gaitWeights(v: number, choice: GaitChoice = 'auto'): Record<string, number> {
  const w: Record<string, number> = { [IDLE]: 0 };
  for (const g of GAITS) w[g.name] = 0;
  if (choice !== 'auto') {
    const g = GAITS.find(x => x.name === choice);
    if (!g) throw new Error('allure inconnue : ' + choice);
    // seule allure, avec fondu depuis Idle jusqu'au tiers de sa vitesse naturelle
    const u = Math.min(1, Math.max(0, (v - STOP_SPEED) / (g.natural / 3)));
    w[IDLE] = 1 - u; w[g.name] = u;
    return w;
  }
  if (v <= STOP_SPEED) { w[IDLE] = 1; return w; }
  // départ : fondu Idle → marche jusqu'au tiers de la vitesse de marche
  const first = GAITS[0];
  if (v < first.natural / 3) { const u = (v - STOP_SPEED) / (first.natural / 3 - STOP_SPEED); w[IDLE] = 1 - u; w[first.name] = u; return w; }
  // une seule allure, sauf dans une bande étroite autour de la moyenne géométrique de deux allures voisines
  for (let i = 0; i < GAITS.length - 1; i++) {
    const a = GAITS[i], b = GAITS[i + 1];
    const mid = Math.sqrt(a.natural * b.natural), lo = mid * (1 - BLEND_WIDTH), hi = mid * (1 + BLEND_WIDTH);
    if (v < lo) { w[a.name] = 1; return w; }
    if (v <= hi) { const u = (v - lo) / (hi - lo); w[a.name] = 1 - u; w[b.name] = u; return w; }
  }
  w[GAITS[GAITS.length - 1].name] = 1;
  return w;
}

/** Phase (0..1) d'une allure après `s` tuiles parcourues : foulée = vitesse naturelle × cycle. */
export function gaitPhase(g: Gait, s: number): number {
  const stride = g.natural * g.cycle;
  const p = s / stride;
  return p - Math.floor(p);
}

/** Cadence équivalente (rapport à la vitesse d'origine) d'une allure à la vitesse v. */
export const playbackRate = (g: Gait, v: number) => v / g.natural;
