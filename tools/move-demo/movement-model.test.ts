import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PARAMS, FLAT, GroundKind, MovementParams, Terrain, groundKindOfTile, reliefFactor, sampleAt, simulatePath, stepTime, turnLossTable
} from './movement-model';

const P = (o: Partial<MovementParams> = {}): MovementParams => ({ ...DEFAULT_PARAMS, ...o });
const NOACC = { accelTime: 1e-3, decelTime: 1e-3 };
const line = (n: number) => [{ x: 0, y: 0 }, { x: n, y: 0 }];

describe('modèle de déplacement (maquette)', () => {
  it('ligne droite sur sol neutre : durée = distance / vitesse de base (+ accélération et freinage)', () => {
    const r = simulatePath(line(20), FLAT, P({ ...NOACC, turnMode: 'aucun' }), 1 / 240);
    expect(r.duration).toBeCloseTo(20 / 4, 1);
    const withAcc = simulatePath(line(20), FLAT, P({ turnMode: 'aucun' }), 1 / 240);
    // rampe linéaire : perte ≈ (accel + freinage) / 2
    expect(withAcc.duration - 5).toBeGreaterThan(0.18);
    expect(withAcc.duration - 5).toBeLessThan(0.3);
  });

  it('une diagonale coûte √2 : plus de bonus caché', () => {
    const d = simulatePath([{ x: 0, y: 0 }, { x: 10, y: 10 }], FLAT, P({ ...NOACC, turnMode: 'aucun' }), 1 / 240);
    expect(d.duration).toBeCloseTo((10 * Math.SQRT2) / 4, 1);
    expect(stepTime(P(), FLAT, { x: 0, y: 0 }, { x: 1, y: 1 })).toBeCloseTo(Math.SQRT2 / 4, 6);
  });

  it('le sol ralentit : moyenne des 4 tuiles de l\'empreinte', () => {
    const wet: Terrain = { kinds: (x) => (x >= 5 ? ['eau', 'eau', 'eau', 'eau'] : x === 4 ? ['eau', 'eau', 'chemin', 'chemin'] : ['chemin', 'chemin', 'chemin', 'chemin']) as GroundKind[], baseY: () => 0 };
    expect(stepTime(P(), wet, { x: 3, y: 0 }, { x: 4, y: 0 })).toBeCloseTo(1 / (4 * 0.75), 6);
    expect(stepTime(P(), wet, { x: 5, y: 0 }, { x: 6, y: 0 })).toBeCloseTo(1 / 2, 6);
    const dry = simulatePath(line(10), FLAT, P({ turnMode: 'aucun' })).duration;
    expect(simulatePath(line(10), wet, P({ turnMode: 'aucun' })).duration).toBeGreaterThan(dry + 1);
    expect(simulatePath(line(10), wet, P({ turnMode: 'aucun', ground: false })).duration).toBeCloseTo(dry, 5);
  });

  it('montée et descente : longueur effective d + k·Δh', () => {
    expect(reliefFactor(P(), 0.475, 1)).toBeCloseTo(1 / 1.95, 6);
    expect(reliefFactor(P(), -0.475, 1)).toBeCloseTo(1 / 1.2375, 6);
    expect(reliefFactor(P({ relief: false }), 0.475, 1)).toBe(1);
    const step: Terrain = { kinds: FLAT.kinds, baseY: (x) => (x >= 5 ? 0.475 : 0) };
    expect(stepTime(P(), step, { x: 4, y: 0 }, { x: 5, y: 0 })).toBeCloseTo(1.95 / 4, 6);
  });

  it('virage, formule A : arrêt proportionnel à l\'angle', () => {
    const t = turnLossTable(P({ turnMode: 'penalite', ...NOACC }));
    expect(t[0]).toBeCloseTo(0, 2);
    expect(t[90]).toBeCloseTo(0.12, 1);
    expect(t[180]).toBeCloseTo(0.24, 1);
  });

  it('virage, formule B : perte croissante avec l\'angle, nulle en ligne droite', () => {
    const t = turnLossTable(P());
    expect(t[0]).toBeLessThan(0.01);
    expect(t[45]).toBeLessThan(t[90]);
    expect(t[90]).toBeLessThan(t[135]);
    expect(t[135]).toBeLessThan(t[180]);
    expect(t[180]).toBeLessThan(1);
  });

  it('le cap suit la marche et la position reste sur le chemin', () => {
    const path = [{ x: 0, y: 0 }, { x: 5, y: 0 }, { x: 5, y: 5 }];
    const r = simulatePath(path, FLAT, P());
    const end = r.samples[r.samples.length - 1];
    expect(end.x).toBeCloseTo(5, 6); expect(end.y).toBeCloseTo(5, 6);
    expect(end.heading).toBeCloseTo(Math.PI / 2, 1);
    for (const s of r.samples) expect(Math.min(Math.abs(s.y), Math.abs(s.x - 5))).toBeLessThan(1e-6);
    const mid = sampleAt(r, r.duration / 2);
    expect(mid.s).toBeGreaterThan(3); expect(mid.s).toBeLessThan(7);
    expect(Math.max(...r.samples.map(s => s.v))).toBeLessThanOrEqual(4 + 1e-9);
  });

  it('demi-tour sur place et retour serré : pas de blocage, durée bornée', () => {
    const back = [{ x: 0, y: 0 }, { x: 6, y: 0 }, { x: 0, y: 0 }];
    const r = simulatePath(back, FLAT, P());
    expect(r.duration).toBeLessThan(12 / 4 + 1.5);
    const tight = [{ x: 0, y: 0 }, { x: 6, y: 0 }, { x: 5, y: 1 }, { x: 0, y: 1 }];
    expect(simulatePath(tight, FLAT, P()).duration).toBeLessThan(13 / 4 + 1.5);
    // départ dos au chemin : pivot sur place jusqu'à 90° (0,25 s à 360°/s), puis avance ralentie en fin de rotation
    const turned = simulatePath(line(8), FLAT, P(), 1 / 120, Math.PI).duration - simulatePath(line(8), FLAT, P()).duration;
    expect(turned).toBeGreaterThan(0.2); expect(turned).toBeLessThan(0.8);
  });

  it('classe les tuiles par type de sol', () => {
    const base = { biome: 'PLAINS', lithology: 'LITHO_GRANITE', isShallowWater: false, fluid: 'NONE', prop: null, walkable: true };
    expect(groundKindOfTile({ ...base, isShallowWater: true, fluid: 'WATER' })).toBe('eau');
    expect(groundKindOfTile({ ...base, isShallowWater: true, fluid: 'WATER', prop: 'REEDS' })).toBe('roseaux');
    expect(groundKindOfTile({ ...base, lithology: 'LITHO_VOLCANIC' })).toBe('scories');
    expect(groundKindOfTile({ ...base, roomId: 2 })).toBe('salle');
    expect(groundKindOfTile(base)).toBe('chemin');
  });
});
