import { describe, expect, it } from 'vitest';
import { GAITS, IDLE, gaitPhase, gaitWeights, playbackRate } from './gait';

describe('allures (maquette)', () => {
  it('les poids somment à 1 et suivent la vitesse', () => {
    for (const v of [0, 0.4, 0.83, 1.5, 2.39, 3.5, 4.59, 9.1]) {
      const w = gaitWeights(v);
      expect(Object.values(w).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9);
    }
    expect(gaitWeights(0)[IDLE]).toBe(1);
    expect(gaitWeights(0.83).Walking_A).toBeCloseTo(1, 9);
    expect(gaitWeights(4).Running_A).toBe(1);
    expect(gaitWeights(2).Running_B).toBe(1);
    const mid = Math.sqrt(2.39 * 4.59);
    expect(gaitWeights(mid).Running_A).toBeCloseTo(0.5, 6);
    expect(gaitWeights(9.1).Running_A).toBe(1);
  });
  it('allure imposée : fondu depuis Idle puis allure seule', () => {
    expect(gaitWeights(0, 'Running_A')[IDLE]).toBe(1);
    expect(gaitWeights(4, 'Running_A').Running_A).toBe(1);
    expect(() => gaitWeights(1, 'Danse')).toThrow();
  });
  it('la phase avance d\'un cycle par foulée parcourue', () => {
    const g = GAITS[2];
    expect(gaitPhase(g, 0)).toBe(0);
    expect(gaitPhase(g, g.natural * g.cycle * 2.25)).toBeCloseTo(0.25, 9);
    expect(playbackRate(g, 4)).toBeCloseTo(4 / 4.59, 9);
  });
});
