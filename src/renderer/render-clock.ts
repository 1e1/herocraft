/**
 * [SPEC-RND-006] Horloge de rendu et mode « temps figé » (REG-1).
 *
 * Normal : pas d'image = temps écoulé mesuré par le moteur, borné à 0,1 s ; temps de rendu cumulé.
 * Figé : pas d'image FIXE (1/60 s) quelle que soit la cadence réelle — déplacement et caméra avancent d'autant
 * à chaque image, indépendamment de l'horloge murale ; temps de rendu des shaders bloqué à 0 ; animations du héros
 * à l'arrêt figées (pas d'animation nul tant qu'il ne bouge pas : repos à la phase 0) ; changements de vue sans
 * glissement. Deux captures d'une même graine au repos donnent alors la même image, quel que soit le nombre
 * d'images rendues avant.
 */
export const FROZEN_STEP_S = 1 / 60;
export const MAX_FRAME_S = 0.1;

export class RenderClock {
  /** Temps de rendu cumulé (s) ; reste à 0 en temps figé. */
  private elapsed = 0;

  constructor(public frozen: boolean) {}

  /** Pas de l'image courante (s), à partir du temps écoulé mesuré par le moteur (ms). */
  frameDt(engineDeltaMs: number): number {
    return this.frozen ? FROZEN_STEP_S : Math.min(MAX_FRAME_S, Math.max(0, engineDeltaMs) / 1000);
  }

  /** Pas des animations du héros : nul en temps figé tant qu'il ne bouge pas. */
  animationDt(frameDt: number, moving: boolean): number {
    return this.frozen && !moving ? 0 : frameDt;
  }

  /** Avance le temps de rendu (appelé une fois par image). */
  advance(frameDt: number): number {
    if (!this.frozen) this.elapsed += frameDt;
    return this.elapsed;
  }

  get time(): number {
    return this.elapsed;
  }
}
