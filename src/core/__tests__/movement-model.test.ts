import { describe, expect, it } from 'vitest';
/**
 * [SPEC-MOV-001] Témoins du modèle de déplacement (promus de la maquette `tools/move-demo/`). Les durées sont
 * écrites pour une vitesse de base de 4 t/s, fixée ici (le jeu tourne à `HERO_BASE_SPEED`, 3,2 t/s : témoin à part).
 */
import {
  DEFAULT_PARAMS, FLAT, GroundKind, HERO_BASE_SPEED, MovementParams, Terrain, groundKindOfTile, reliefFactor, sampleAt, simulatePath, stepTime, turnLossTable
} from '../movement/movement-model';

const P = (o: Partial<MovementParams> = {}): MovementParams => ({ ...DEFAULT_PARAMS, baseSpeed: 4, ...o });
const NOACC = { accelTime: 1e-3, decelTime: 1e-3 };
const line = (n: number) => [{ x: 0, y: 0 }, { x: n, y: 0 }];

describe('[SPEC-MOV-001] modèle de déplacement', () => {
  it('vitesse de base du jeu : 3,2 t/s, constante nommée', () => {
    expect(HERO_BASE_SPEED).toBe(3.2);
    expect(DEFAULT_PARAMS.baseSpeed).toBe(HERO_BASE_SPEED);
    expect(simulatePath(line(16), FLAT, { ...DEFAULT_PARAMS, ...NOACC, turnMode: 'aucun' }, 1 / 240).duration).toBeCloseTo(5, 1);
  });

  it('vitesse initiale : une replanification en route ne repart pas de l\'arrêt', () => {
    const still = simulatePath(line(4), FLAT, P({ turnMode: 'aucun' }), 1 / 240);
    const rolling = simulatePath(line(4), FLAT, P({ turnMode: 'aucun' }), 1 / 240, undefined, 4);
    expect(rolling.samples[1].v).toBeGreaterThan(3.9);
    expect(still.duration - rolling.duration).toBeCloseTo(0.125, 1);
  });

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

  // [SPEC-MOV-001] Relief organique : la même loi, lue comme une fonction continue de la pente g = Δh / d.
  it('pente continue : facteur = 1 / (1 + 2·g⁺ + 0,5·g⁻), indépendant de la longueur, continu en 0, monotone', () => {
    for (const g of [-0.6, -0.25, -0.1, -0.01, 0, 0.01, 0.1, 0.125, 0.25, 0.6]) {
      const want = 1 / (1 + 2 * Math.max(g, 0) + 0.5 * Math.max(-g, 0));
      for (const d of [1, Math.SQRT2, 3]) expect(reliefFactor(P(), g * d, d)).toBeCloseTo(want, 12);
    }
    expect(reliefFactor(P(), 1e-9, 1)).toBeCloseTo(1, 6);
    expect(reliefFactor(P(), -1e-9, 1)).toBeCloseTo(1, 6);
    let prev = Infinity;
    for (let g = 0; g <= 1; g += 0.05) { const f = reliefFactor(P(), g, 1); expect(f).toBeLessThan(prev); prev = f; }
    // rampe régulière de pente 0,125 (90e centile mesuré en organique) : montée 25 % plus longue, descente 6 %
    const ramp: Terrain = { kinds: FLAT.kinds, baseY: (x) => 0.125 * x };
    const flat = simulatePath(line(20), FLAT, P({ turnMode: 'aucun' })).duration;
    const up = simulatePath(line(20), ramp, P({ turnMode: 'aucun' })).duration;
    const down = simulatePath(line(20), { kinds: FLAT.kinds, baseY: (x) => -0.125 * x }, P({ turnMode: 'aucun' })).duration;
    expect(up / flat).toBeGreaterThan(1.2);
    expect(up / flat).toBeLessThan(1.27);
    expect(down / flat).toBeGreaterThan(1.03);
    expect(down / flat).toBeLessThan(1.07);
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
