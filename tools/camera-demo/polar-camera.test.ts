// MAQUETTE caméra — témoins du contrôleur polaire (pur, sans Babylon).
import { describe, expect, it } from 'vitest';
import { CANON_ALPHA, PolarCamera, angDiff, projectNdc, toDeg } from './polar-camera';

const board = { width: 54, height: 30, groundY: 0 };
const at = (x: number, z: number) => ({ heroes: [{ x, y: 0, z }], active: 0, leader: 0 });

describe('caméra polaire (maquette)', () => {
  it('mode fixe : jamais de rotation, la cible suit le héros', () => {
    const c = new PolarCamera(board, { rotation: 'fixe' });
    c.reset(at(-20, 10));
    let p = c.update(1 / 30, at(20, -10));
    for (let i = 0; i < 300; i++) p = c.update(1 / 30, at(20, -10));
    expect(p.alpha).toBeCloseTo(CANON_ALPHA, 9);
    expect(p.target.x).toBeCloseTo(20, 2);
  });

  it('continu : l\'action et le centre sont sur la même verticale de l\'écran', () => {
    const c = new PolarCamera(board, { rotation: 'continu' });
    let p = c.reset(at(15, 6));
    for (let i = 0; i < 200; i++) p = c.update(1 / 30, at(15, 6));
    expect(projectNdc(p, { x: 15, y: 0, z: 6 })!.x).toBeCloseTo(0, 3);
    expect(projectNdc(p, { x: 0, y: 0, z: 0 })!.x).toBeCloseTo(0, 3);
  });

  it('zone morte : l\'angle visé est gelé près du centre', () => {
    const c = new PolarCamera(board, { rotation: 'continu', deadZone: 4 });
    c.reset(at(10, 0));
    const g = c.state.rawGoal;
    c.update(1 / 30, at(-1, 2));
    expect(c.state.inDeadZone).toBe(true);
    expect(c.state.rawGoal).toBe(g);
  });

  it('crans : l\'hystérésis empêche d\'osciller à la frontière', () => {
    const c = new PolarCamera(board, { rotation: 'cran90', hysteresis: 10 });
    c.reset(at(10 * Math.cos(CANON_ALPHA), 10 * Math.sin(CANON_ALPHA)));
    const k0 = c.state.cran;
    let changes = 0, last = k0;
    for (let i = 0; i < 200; i++) {
      const a = CANON_ALPHA + Math.PI / 4 + (i % 2 ? 0.08 : -0.08); // ±4,6° autour de la frontière
      c.update(1 / 30, at(10 * Math.cos(a), 10 * Math.sin(a)));
      if (c.state.cran !== last) { changes++; last = c.state.cran; }
    }
    expect(changes).toBe(0);
  });

  it('vitesse angulaire plafonnée', () => {
    const c = new PolarCamera(board, { rotation: 'continu', maxAngSpeed: 45, deadZone: 0 });
    let p = c.reset(at(10, 0));
    let max = 0;
    for (let i = 0; i < 120; i++) { const q = c.update(1 / 30, at(-10, 0.01)); max = Math.max(max, Math.abs(toDeg(angDiff(p.alpha, q.alpha))) * 30); p = q; }
    expect(max).toBeLessThanOrEqual(45.5);
  });

  it('lit les dimensions du plateau : « entier » recule sur un plateau deux fois plus grand', () => {
    const small = new PolarCamera(board, { zoom: 'entier', rotation: 'fixe' }).reset(at(0, 0)).radius;
    const big = new PolarCamera({ width: 108, height: 60, groundY: 0 }, { zoom: 'entier', rotation: 'fixe' }).reset(at(0, 0)).radius;
    expect(big / small).toBeGreaterThan(1.8);
  });
});
