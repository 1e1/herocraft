/**
 * [SPEC-MOV-001] Déplacement continu (HeroMotion), replanification en route et cote du héros sur les marches.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { MapGenerator } from '../generator/map-generator';
import type { GeneratedMap } from '../types';
import { DEFAULT_SURFACE_OPTIONS, footprintBaseY } from '../terrain/surface';
import { FLAT, HERO_BASE_SPEED, Pt } from '../movement/movement-model';
import { HeroMotion } from '../movement/hero-motion';
import { HERO_REAR_REACH, HERO_STEP_BLEND, heroBaseY, terrainOf } from '../movement/terrain';
import { tileTopY } from '../terrain/surface';

const run = (m: HeroMotion, seconds: number, dt = 1 / 60) => { const out = []; for (let t = 0; t < seconds; t += dt) out.push({ s: m.update(dt), pos: { ...m.pos }, heading: m.heading, anchor: { ...m.anchor } }); return out; };
const line = (x0: number, x1: number, y = 0): Pt[] => Array.from({ length: Math.abs(x1 - x0) + 1 }, (_, i) => ({ x: x0 + Math.sign(x1 - x0) * i, y }));

describe('[SPEC-MOV-001] HeroMotion', () => {
  it('suit le chemin à la vitesse de base et finit sur la dernière ancre', () => {
    const m = new HeroMotion({ x: 0, y: 0 }, FLAT);
    m.go(line(0, 10));
    expect(m.moving).toBe(true);
    const tr = run(m, 5);
    expect(m.moving).toBe(false);
    expect(m.anchor).toEqual({ x: 10, y: 0 });
    expect(m.pos).toEqual({ x: 10, y: 0 });
    expect(Math.max(...tr.map(f => f.s?.v ?? 0))).toBeLessThanOrEqual(HERO_BASE_SPEED + 1e-9);
    expect(m.distance).toBeCloseTo(10, 9);
  });

  it('position continue : aucun saut d\'une image à l\'autre (pas de téléportation)', () => {
    const m = new HeroMotion({ x: 0, y: 0 }, FLAT);
    m.go(line(0, 8));
    let prev = { ...m.pos };
    for (let i = 0; i < 300; i++) {
      m.update(1 / 60);
      expect(Math.hypot(m.pos.x - prev.x, m.pos.y - prev.y)).toBeLessThanOrEqual(HERO_BASE_SPEED / 60 + 1e-9);
      prev = { ...m.pos };
    }
  });

  it('l\'ancre logique est la dernière ancre entière atteinte', () => {
    const m = new HeroMotion({ x: 0, y: 0 }, FLAT);
    m.go(line(0, 6));
    for (let i = 0; i < 240 && m.moving; i++) {
      m.update(1 / 60);
      expect(m.anchor.x).toBe(Math.floor(m.pos.x + 1e-9));
      expect(m.anchor.y).toBe(0);
    }
  });

  it('nouveau clic en route : repart de la prochaine ancre, sans arrêt, sans téléportation ni demi-tour instantané', () => {
    const m = new HeroMotion({ x: 0, y: 0 }, FLAT);
    m.go(line(0, 10));
    run(m, 1.1); // en pleine course, entre deux ancres
    expect(Number.isInteger(m.pos.x)).toBe(false);
    const next = m.nextAnchor();
    expect(next.x).toBe(Math.ceil(m.pos.x));
    const v0 = m.v, h0 = m.heading, p0 = { ...m.pos };
    m.go(line(next.x, 0)); // demi-tour demandé
    const f = run(m, 1 / 60);
    expect(Math.hypot(m.pos.x - p0.x, m.pos.y - p0.y)).toBeLessThanOrEqual(HERO_BASE_SPEED / 60 + 1e-9);
    expect(f[0].s!.v).toBeGreaterThan(v0 * 0.5); // pas d'arrêt net à l'image du clic
    expect(Math.abs(m.heading - h0)).toBeLessThanOrEqual((360 * Math.PI / 180) / 60 + 1e-9);
    // il atteint d'abord la prochaine ancre, puis revient
    let maxX = m.pos.x;
    const tr = run(m, 6);
    for (const x of tr) maxX = Math.max(maxX, x.pos.x);
    expect(maxX).toBeLessThanOrEqual(next.x + 1e-6); // ne dépasse pas l'ancre
    expect(maxX).toBeGreaterThan(next.x - 0.06);    // et l'atteint (à l'échantillonnage de 1/60 s près)
    expect(m.anchor).toEqual({ x: 0, y: 0 });
    expect(m.moving).toBe(false);
  });

  it('clic à l\'arrêt : chemin depuis l\'ancre logique', () => {
    const m = new HeroMotion({ x: 3, y: 2 }, FLAT);
    expect(m.nextAnchor()).toEqual({ x: 3, y: 2 });
    m.go([{ x: 3, y: 2 }]);
    expect(m.moving).toBe(false);
  });
});

describe('[SPEC-MOV-001] cote du héros entre deux ancres', () => {
  let maps: GeneratedMap[];
  beforeAll(() => { maps = ['s1', 's4'].map(seed => MapGenerator.generate({ seed })); });

  it('ancre entière : exactement footprintBaseY (terrasses et organique)', () => {
    for (const map of maps) for (const opts of [DEFAULT_SURFACE_OPTIONS, { ...DEFAULT_SURFACE_OPTIONS, terraceMode: false }]) {
      for (let y = 0; y < map.height - 1; y += 3) for (let x = 0; x < map.width - 1; x += 3) {
        expect(heroBaseY(map, x, y, opts)).toBeCloseTo(footprintBaseY(map, x, y, 2, 2, opts), 9);
      }
    }
  });

  it('marche de terrasse : plat sur l\'essentiel du pas, montée sur les derniers 0,35 de tuile, continue', () => {
    for (const map of maps) {
      const T = terrainOf(map);
      let checked = 0;
      for (let y = 0; y < map.height - 1 && checked < 20; y++) for (let x = 0; x < map.width - 2 && checked < 20; x++) {
        const a = T.baseY(x, y), b = T.baseY(x + 1, y);
        if (!(b > a + 0.4)) continue;
        // pas x → x+1 qui monte : la cote ne bouge pas avant les derniers HERO_STEP_BLEND, puis monte sans saut
        let prev = heroBaseY(map, x, y, DEFAULT_SURFACE_OPTIONS, 0);
        for (let u = 0.01; u <= 1.0001; u += 0.01) {
          const h = heroBaseY(map, x + u, y, DEFAULT_SURFACE_OPTIONS, 0);
          if (u < 1 - HERO_STEP_BLEND - 0.01) expect(h).toBeCloseTo(heroBaseY(map, x, y), 9);
          expect(Math.abs(h - prev)).toBeLessThan(0.08);
          expect(h).toBeGreaterThanOrEqual(Math.min(a, b) - 1e-9);
          prev = h;
        }
        expect(prev).toBeCloseTo(b, 9);
        checked++;
      }
      expect(checked).toBeGreaterThan(0);
    }
  });

  it('descente : la cote reste celle de la marche quittée tant que le pied arrière peut s\'y poser (pas d\'enfoncement)', () => {
    let checked = 0;
    for (const map of maps) {
      const T = terrainOf(map);
      for (let y = 0; y < map.height - 1 && checked < 40; y++) for (let x = 0; x < map.width - 2 && checked < 40; x++) {
        // pas x → x+1 qui descend ; marche franche (les 2 rangées de l'empreinte passent du haut au bas au même x)
        const hi = tileTopY(map, x, y, DEFAULT_SURFACE_OPTIONS), lo = tileTopY(map, x + 1, y, DEFAULT_SURFACE_OPTIONS);
        if (!(hi > lo + 0.4) || tileTopY(map, x, y + 1, DEFAULT_SURFACE_OPTIONS) !== hi || tileTopY(map, x + 1, y + 1, DEFAULT_SURFACE_OPTIONS) !== lo) continue;
        if (T.baseY(x, y) !== hi || T.baseY(x + 1, y) !== Math.max(lo, tileTopY(map, x + 2, y, DEFAULT_SURFACE_OPTIONS), tileTopY(map, x + 2, y + 1, DEFAULT_SURFACE_OPTIONS))) continue;
        // ancre x : empreinte sur les tuiles x (haute) et x+1 (basse), centre x + 0,5 sur l'arête ; on avance vers +x
        for (let u = 0; u <= 1.0001; u += 0.01) {
          const cx = x - 1 + u + 0.5; // centre de l'empreinte quand l'ancre va de x−1 à x
          const rear = cx - HERO_REAR_REACH; // pied arrière au plus loin
          if (rear < x + 0.5) expect(heroBaseY(map, x - 1 + u, y, DEFAULT_SURFACE_OPTIONS, 0), `${map.seed} (${x}, ${y}) u=${u.toFixed(2)}`).toBeGreaterThanOrEqual(hi - 1e-9);
        }
        for (let u = 0; u <= 1.0001; u += 0.01) {
          const cx = x + u + 0.5, rear = cx - HERO_REAR_REACH;
          if (rear < x + 0.5) expect(heroBaseY(map, x + u, y, DEFAULT_SURFACE_OPTIONS, 0)).toBeGreaterThanOrEqual(hi - 1e-9);
        }
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(0);
  });
});
