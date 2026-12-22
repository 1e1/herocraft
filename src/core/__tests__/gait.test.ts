/**
 * [SPEC-MOV-001] [SPEC-MAP-003] Allures du héros : une seule à la fois, fondu court, phase par la distance.
 */
import { describe, expect, it } from 'vitest';
import { GAITS, GAIT_FADE_S, GaitBlender, HERO_ANIMATIONS, IDLE, gaitPhase, gaitWeights, playbackRate } from '../movement/gait';
import { HERO_BASE_SPEED } from '../movement/movement-model';

const sum = (w: Record<string, number>) => Object.values(w).reduce((a, b) => a + b, 0);

describe('[SPEC-MOV-001] allures', () => {
  it('les poids somment à 1 et suivent la vitesse', () => {
    for (const v of [0, 0.3, 0.6, 1.6, 2.1, 2.2, 2.3, HERO_BASE_SPEED, 4.59, 9.1]) expect(sum(gaitWeights(v))).toBeCloseTo(1, 9);
    expect(gaitWeights(0)[IDLE]).toBe(1);
    expect(gaitWeights(1.6).Running_B).toBe(1);
    expect(gaitWeights(HERO_BASE_SPEED).Running_A).toBe(1);
    expect(gaitWeights(HERO_BASE_SPEED * 0.9).Running_A).toBe(1); // scories : course pure
    expect(gaitWeights(2.2).Running_A).toBeCloseTo(0.5, 6);
  });

  it('une seule allure de déplacement hors des bandes de fondu (jamais deux à pleine vitesse)', () => {
    for (let v = 0.6; v <= 6; v += 0.01) {
      const moving = GAITS.filter(g => gaitWeights(v)[g.name] > 0);
      if (Math.abs(v - 2.2) > 2.2 * 0.05) expect(moving.length, `v = ${v.toFixed(2)}`).toBe(1);
    }
  });

  it('allure imposée : fondu depuis le repos puis allure seule', () => {
    expect(gaitWeights(0, 'Running_A')[IDLE]).toBe(1);
    expect(gaitWeights(3, 'Running_B').Running_B).toBe(1);
    expect(() => gaitWeights(1, 'Danse')).toThrow();
  });

  it('la phase avance d\'un cycle par foulée parcourue', () => {
    const g = GAITS[1];
    expect(gaitPhase(g, 0)).toBe(0);
    expect(gaitPhase(g, g.natural * g.cycle * 2.25)).toBeCloseTo(0.25, 9);
    expect(playbackRate(g, HERO_BASE_SPEED)).toBeCloseTo(3.2 / (4.59 * 2.2 / 2.5), 9); // course mesurée à 4,59 t/s pour 2,5, héros de 2,2
  });

  it('le jeu n\'embarque que le repos et les allures utilisées (pas de marche)', () => {
    expect([...HERO_ANIMATIONS]).toEqual(['Idle', 'Running_B', 'Running_A']);
  });
});

describe('[SPEC-MOV-001] fondus dans le temps', () => {
  it('arrivée : fondu vers le repos en quelques dixièmes de seconde, pas de retour sec', () => {
    const b = new GaitBlender();
    for (let i = 0; i < 60; i++) b.update(1 / 60, HERO_BASE_SPEED, i * HERO_BASE_SPEED / 60);
    const atStop = b.update(1 / 60, 0, 3.2);
    expect(atStop.weights[IDLE]).toBeLessThan(0.3);
    let t = 1 / 60, f = atStop;
    while (f.weights[IDLE] < 0.95) { f = b.update(1 / 60, 0, 3.2); t += 1 / 60; }
    expect(t).toBeGreaterThan(GAIT_FADE_S);
    expect(t).toBeLessThan(0.5);
    expect(sum(f.weights)).toBeCloseTo(1, 9);
  });

  it('à l\'arrêt la phase de course se fige (distance constante) ; le repos avance avec le temps', () => {
    const b = new GaitBlender();
    const a = b.update(0.1, 0, 5), c = b.update(0.1, 0, 5);
    expect(c.phases.Running_A).toBe(a.phases.Running_A);
    expect(c.phases[IDLE]).not.toBe(a.phases[IDLE]);
  });

  it('un ralentissement bref (marche gravie) ne fait pas basculer d\'allure ; un ralentissement durable, si', () => {
    const b = new GaitBlender();
    let d = 0, f = b.update(0, 0, 0);
    const go = (v: number, s: number) => { for (let t = 0; t < s; t += 1 / 60) { d += v / 60; f = b.update(1 / 60, v, d); } };
    go(HERO_BASE_SPEED, 1);
    go(1.64, 0.3); // une tuile gravie à 0,51 × 3,2 t/s
    expect(f.weights.Running_A).toBeGreaterThan(0.8);
    go(1.6, 2); // gué : petite course
    expect(f.weights.Running_B).toBeGreaterThan(0.95);
  });

  it('reset : repos immédiat', () => {
    const b = new GaitBlender();
    for (let i = 0; i < 30; i++) b.update(1 / 60, 3, i / 20);
    b.reset();
    expect(b.update(0, 0, 0).weights[IDLE]).toBe(1);
  });
});
