/**
 * Jalon A4 (plan d'ambiance), partie cœur : état d'atmosphère ([SPEC-ATM-001…006], `src/core/atmosphere/`).
 * Témoins : contrat des 12 octets (aller-retour), DET-2 et sa mutation, NAV-1, transmission (marche de 20 cartes,
 * indépendance du chemin, paires adverses), états de référence atteignables, LIS-1 et LIS-2 sur 6 graines × 4 états
 * et leur mutation (brume doublée), compatibilité avec le toon validé, rampes (L5, L6), vent.
 * Les 200 graines sont dans la sonde `npx vite-node tools/probes/a4-atmosphere.ts mesure`.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { breathe } from './breathe';
import { MapGenerator } from '../generator/map-generator';
import { computeBoardMaps, KEY_LEVEL } from '../board';
import type { BoardMaps } from '../board';
import { RandomStream, simulationStream } from '../math/streams';
import { PRNG } from '../math/prng';
import {
  ACCENT_LEVELS,
  ATMOSPHERE_BYTES,
  AtmosphereState,
  LEGIBILITY_ATTENUATION,
  LIS_LIMITS,
  REFERENCE_ATMOSPHERES,
  REFERENCE_BYTES,
  REFERENCE_NAMES,
  REFERENCE_POINTS,
  STEP,
  TOON_REFERENCE,
  WEATHER,
  atmosphereContext,
  atmosphereForMap,
  atmosphereParams,
  boundAtmosphere,
  checkAtmosphere,
  checkLegibility,
  decodeAtmosphere,
  deriveAtmosphere,
  doorTiles,
  encodeAtmosphere,
  gustFactor,
  legibilityBoard,
  luminance,
  opacityField,
  rampAt,
  saturation,
  transitionViolations,
  windExposure
} from '../atmosphere';
import type { LegibilityBoard } from '../atmosphere';
import type { BiomeType, GeneratedMap, TileData } from '../types';

vi.setConfig({ testTimeout: 300_000 });

/** Graines des captures de référence ([SPEC-RND-006]). */
const LIS_SEEDS = ['s1', 's3', 's7', 's10', 's21', 's42'];
const maps: GeneratedMap[] = [];
const boards: BoardMaps[] = [];
const legs: LegibilityBoard[] = [];

beforeAll(async () => {
  for (const seed of LIS_SEEDS) {
    const m = MapGenerator.generate({ seed });
    maps.push(m);
    boards.push(computeBoardMaps(m));
    legs.push(legibilityBoard(m, boards[boards.length - 1]));
    await breathe();
  }
}, 600_000);

function fnv(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619) >>> 0;
  return h >>> 0;
}
const mapChecksum = (m: GeneratedMap) => fnv(JSON.stringify(m, (k, v) => (k === 'generationDurationMs' || k === 'durationMs' ? 0 : v)));
const navPrint = (m: GeneratedMap) => JSON.stringify([m.tiles.map(r => r.map(t => [t.walkable, t.clearance])), m.placements, m.dressingOccupancy]);

function randomState(rng: PRNG): AtmosphereState {
  return {
    hour: rng.rangeInt(0, 95),
    weather: rng.rangeInt(0, 5) as AtmosphereState['weather'],
    precipitation: rng.rangeInt(0, 255),
    windDir: rng.rangeInt(0, 255),
    windForce: rng.rangeInt(0, 255),
    cloudCover: rng.rangeInt(0, 255),
    fogDensity: rng.rangeInt(0, 255),
    fogHeight: rng.rangeInt(0, 255),
    seed: rng.rangeInt(0, 0xffffff)
  };
}

describe('contrat des 12 octets', () => {
  it('aller-retour exact sur 2 000 états aléatoires et sur les bornes', () => {
    const rng = new PRNG('a4-octets');
    const states = Array.from({ length: 2000 }, () => randomState(rng));
    states.push({ hour: 0, weather: 0, precipitation: 0, windDir: 0, windForce: 0, cloudCover: 0, fogDensity: 0, fogHeight: 0, seed: 0 });
    states.push({ hour: 95, weather: 5, precipitation: 255, windDir: 255, windForce: 255, cloudCover: 255, fogDensity: 255, fogHeight: 255, seed: 0xffffff });
    for (const s of states) {
      const b = encodeAtmosphere(s);
      expect(b.length).toBe(ATMOSPHERE_BYTES);
      expect(decodeAtmosphere(b)).toEqual(s);
      expect(Array.from(encodeAtmosphere(decodeAtmosphere(b)))).toEqual(Array.from(b));
    }
  });

  it('témoin d’octets : l’état de référence « brume » s’encode octet pour octet', () => {
    expect(Array.from(encodeAtmosphere(REFERENCE_ATMOSPHERES.brume))).toEqual([...REFERENCE_BYTES.brume]);
    expect(REFERENCE_ATMOSPHERES.brume).toMatchObject({ hour: 27, weather: WEATHER.FOG, fogDensity: 124, fogHeight: 166, seed: 204 | (33 << 8) | (87 << 16) });
  });

  it('refuse une autre longueur, une autre version, un champ hors domaine ou non entier', () => {
    const ok = encodeAtmosphere(REFERENCE_ATMOSPHERES.midi);
    expect(() => decodeAtmosphere(ok.slice(0, 11))).toThrow(/octets/);
    const v = ok.slice();
    v[8] = 2;
    expect(() => decodeAtmosphere(v)).toThrow(/format/);
    const h = ok.slice();
    h[0] = 96;
    expect(() => decodeAtmosphere(h)).toThrow(/hour/);
    const w = ok.slice();
    w[1] = 6;
    expect(() => decodeAtmosphere(w)).toThrow(/weather/);
    expect(() => encodeAtmosphere({ ...REFERENCE_ATMOSPHERES.midi, fogDensity: 1.5 })).toThrow(/fogDensity/);
    expect(() => encodeAtmosphere({ ...REFERENCE_ATMOSPHERES.midi, seed: 1 << 24 })).toThrow(/seed/);
  });
});

describe('DET-2 — l’atmosphère ne tire que dans le flux d’ambiance', () => {
  /** État observable du cœur : carte générée, puis 8 tirages du flux de simulation après l'étape d'atmosphère. */
  function det2Trace(seed: string, step?: (map: GeneratedMap, sim: RandomStream) => void): string {
    const sim = simulationStream(seed);
    const map = MapGenerator.generate({ seed });
    step?.(map, sim);
    return `${mapChecksum(map)}|${Array.from({ length: 8 }, () => sim.next().toFixed(12)).join(',')}`;
  }
  const realStep = (map: GeneratedMap) => void atmosphereForMap(map);

  it('carte et flux de simulation identiques avec et sans calcul de l’atmosphère', async () => {
    for (const seed of ['s0', 's1', 's2']) {
      expect(det2Trace(seed, realStep), seed).toBe(det2Trace(seed));
      await breathe();
    }
  });

  it('mutation : tirer un nombre du flux de simulation dans le code d’atmosphère fait échouer le témoin', async () => {
    const mutant = (map: GeneratedMap, sim: RandomStream) => {
      sim.next();
      atmosphereForMap(map);
    };
    for (const seed of ['s0', 's1', 's2']) {
      expect(det2Trace(seed, mutant)).not.toBe(det2Trace(seed));
      await breathe();
    }
  });

  it('garde structurelle : la dérivation refuse un flux de simulation', () => {
    expect(() => deriveAtmosphere(atmosphereContext(maps[0]), { streams: key => simulationStream(key) })).toThrow(/simulation/);
  });

  it('même secteur, mêmes octets ; graines différentes, états différents', () => {
    const a = atmosphereForMap(maps[0], { maps: boards[0] });
    const b = atmosphereForMap(MapGenerator.generate({ seed: LIS_SEEDS[0] }));
    expect(Array.from(b.bytes)).toEqual(Array.from(a.bytes));
    const all = new Set(maps.map(m => Array.from(encodeAtmosphere(deriveAtmosphere(atmosphereContext(m)))).join(',')));
    expect(all.size).toBe(maps.length);
  });
});

describe('NAV-1 — aucun effet de jeu', () => {
  it('walkable, clearance, poses, occupation et somme de contrôle de la carte inchangés', () => {
    for (const [k, m] of maps.entries()) {
      const nav = navPrint(m);
      const sum = mapChecksum(m);
      const a = atmosphereForMap(m, { maps: boards[k] });
      windExposure(m, a.state);
      opacityField(a.params, a.board);
      doorTiles(m);
      expect(navPrint(m)).toBe(nav);
      expect(mapChecksum(m)).toBe(sum);
    }
  });
});

describe('transmission d’une carte à la suivante', () => {
  it('marche de 20 cartes générées : chaque pas reste sous les plafonds ; revenir sur une carte redonne son état', async () => {
    const rng = new PRNG('a4-marche-test');
    let X = 0;
    let Y = 0;
    const seen = new Map<string, string>();
    let prev: AtmosphereState | null = null;
    for (let i = 0; i < 20; i++) {
      const a = atmosphereForMap(MapGenerator.generate({ seed: 's5', chunkX: X, chunkY: Y }));
      if (prev) expect(transitionViolations(prev, a.raw), `pas ${i} (${X}, ${Y})`).toEqual([]);
      const key = `${X},${Y}`;
      const bytes = Array.from(a.bytes).join(',');
      if (seen.has(key)) expect(bytes).toBe(seen.get(key));
      seen.set(key, bytes);
      prev = a.raw;
      const d = STEP[rng.pick(['EAST', 'EAST', 'NORTH', 'SOUTH', 'WEST'] as const)];
      X += d[0];
      Y += d[1];
      await breathe();
    }
  });

  it('indépendance du chemin : (2, 1) atteint par est-est-sud ou par sud-est-est donne les mêmes 12 octets', () => {
    const walk = (dirs: (keyof typeof STEP)[]) => {
      let X = 0;
      let Y = 0;
      for (const d of dirs) {
        X += STEP[d][0];
        Y += STEP[d][1];
      }
      return atmosphereForMap(MapGenerator.generate({ seed: 's9', chunkX: X, chunkY: Y })).bytes;
    };
    expect(Array.from(walk(['EAST', 'EAST', 'SOUTH']))).toEqual(Array.from(walk(['SOUTH', 'EAST', 'EAST'])));
  });

  it('2 000 paires de secteurs voisins aux biomes adverses : aucun pas hors plafond, jamais clair ↔ orage', () => {
    const PURE = (['PLAINS', 'FOREST', 'HIGHLANDS', 'SWAMP'] as BiomeType[]).map(b => ({ PLAINS: 0, FOREST: 0, HIGHLANDS: 0, SWAMP: 0, [b]: 1 }));
    const rng = new PRNG('a4-paires-test');
    for (let i = 0; i < 2000; i++) {
      const seed = `w${rng.rangeInt(0, 49)}`;
      const X = rng.rangeInt(-15, 15);
      const Y = rng.rangeInt(-15, 15);
      const d = STEP[rng.pick(['EAST', 'WEST', 'NORTH', 'SOUTH'] as const)];
      const a = deriveAtmosphere({ seed, chunkX: X, chunkY: Y, biomes: rng.pick(PURE) });
      const b = deriveAtmosphere({ seed, chunkX: X + d[0], chunkY: Y + d[1], biomes: rng.pick(PURE) });
      expect(transitionViolations(a, b), `${seed} (${X}, ${Y})`).toEqual([]);
    }
  });

  it('mutation : un saut de 6 h ou un passage clair → orage est signalé', () => {
    const a = REFERENCE_ATMOSPHERES.midi;
    expect(transitionViolations(a, { ...a, hour: a.hour + 24 })).not.toEqual([]);
    expect(transitionViolations(a, { ...a, weather: WEATHER.STORM })).not.toEqual([]);
  });
});

describe('états de référence', () => {
  it('chacun est exactement l’état dérivé de son secteur (points atteignables)', async () => {
    for (const r of REFERENCE_NAMES) {
      const p = REFERENCE_POINTS[r];
      const s = deriveAtmosphere(atmosphereContext(MapGenerator.generate({ seed: p.seed, chunkX: p.chunkX, chunkY: p.chunkY })));
      expect(Array.from(encodeAtmosphere(s)), r).toEqual([...REFERENCE_BYTES[r]]);
      await breathe();
    }
  });

  it('midi clair, pluie, brume, nuit : étiquette et heure attendues', () => {
    const h = (r: keyof typeof REFERENCE_ATMOSPHERES) => REFERENCE_ATMOSPHERES[r].hour / 4;
    expect(REFERENCE_ATMOSPHERES.midi.weather).toBe(WEATHER.CLEAR);
    expect(h('midi')).toBeGreaterThanOrEqual(11.5);
    expect(h('midi')).toBeLessThanOrEqual(12.5);
    expect(REFERENCE_ATMOSPHERES.pluie.weather).toBe(WEATHER.RAIN);
    expect(REFERENCE_ATMOSPHERES.brume.weather).toBe(WEATHER.FOG);
    expect(h('nuit') >= 22 || h('nuit') <= 3).toBe(true);
  });
});

describe('LIS-1 et LIS-2 — 6 graines × 4 états, après le masque', () => {
  it('opacité ≤ 0,25 sur le squelette, ≤ 0,10 sur les points clés et au-dessus des héros', () => {
    for (const [k, leg] of legs.entries()) {
      for (const r of REFERENCE_NAMES) {
        const s = boundAtmosphere(REFERENCE_ATMOSPHERES[r], leg);
        const rep = checkAtmosphere(s, leg);
        expect(rep.skeletonMax, `${LIS_SEEDS[k]} × ${r}`).toBeLessThanOrEqual(LIS_LIMITS.skeleton);
        expect(rep.keyMax, `${LIS_SEEDS[k]} × ${r}`).toBeLessThanOrEqual(LIS_LIMITS.key);
        expect(rep.heroMax).toBeLessThanOrEqual(LIS_LIMITS.hero);
      }
    }
  });

  it('l’état dérivé de chaque carte tient LIS-1 et LIS-2', () => {
    for (const [k, m] of maps.entries()) {
      const a = atmosphereForMap(m, { maps: boards[k] });
      expect(a.report.lis1 && a.report.lis2, LIS_SEEDS[k]).toBe(true);
    }
  });

  it('le masque est nécessaire (brume brute hors LIS) et ne vide pas l’atmosphère (brume bornée au seuil)', () => {
    for (const leg of legs) {
      const raw = checkAtmosphere(REFERENCE_ATMOSPHERES.brume, leg);
      expect(raw.lis1 && raw.lis2).toBe(false);
      const bounded = boundAtmosphere(REFERENCE_ATMOSPHERES.brume, leg);
      expect(bounded.fogDensity).toBeGreaterThan(0);
      expect(Math.max(checkAtmosphere(bounded, leg).skeletonMax / LIS_LIMITS.skeleton, checkAtmosphere(bounded, leg).keyMax / LIS_LIMITS.key)).toBeGreaterThan(0.9);
    }
  });

  it('mutation : doubler l’opacité de la brume fait échouer LIS-1 (brume, 6 graines)', () => {
    for (const [k, leg] of legs.entries()) {
      const p = atmosphereParams(boundAtmosphere(REFERENCE_ATMOSPHERES.brume, leg), leg.relief);
      expect(checkLegibility(p, leg).lis1).toBe(true);
      p.fog.density *= 2;
      expect(checkLegibility(p, leg).lis1, LIS_SEEDS[k]).toBe(false);
    }
  });

  it('masque : points clés à 255, portes comprises ; squelette sous les points clés', () => {
    for (const [k, leg] of legs.entries()) {
      expect(leg.doors.length, LIS_SEEDS[k]).toBeGreaterThan(0);
      for (const d of leg.doors) {
        expect(maps[k].tiles[d.y][d.x].walkable).toBe(true);
        expect(leg.mask[(d.y * 4 + 1) * leg.width + d.x * 4 + 1]).toBe(KEY_LEVEL);
      }
      expect(leg.skeleton.length).toBeGreaterThan(0);
      expect(leg.keys.length).toBeGreaterThan(0);
    }
  });
});

describe('paramètres de rendu', () => {
  it('midi clair retombe exactement sur le toon validé (1,00 / 0,72 / 0,45, kit 0,60) et un gain de lumière de 1', () => {
    const p = atmosphereParams(REFERENCE_ATMOSPHERES.midi);
    for (const c of [0, 1, 2]) {
      expect(p.toonHi[c]).toBeCloseTo(TOON_REFERENCE.hi, 12);
      expect(p.toonMid[c]).toBeCloseTo(TOON_REFERENCE.mid, 12);
      expect(p.toonLo[c]).toBeCloseTo(TOON_REFERENCE.lo, 12);
      expect(p.toonLoKit[c]).toBeCloseTo(TOON_REFERENCE.loKit, 12);
    }
    expect(p.lightGain).toBe(1);
    expect(p.fog.density).toBe(0);
    expect(p.cloud.strength).toBe(0);
    expect(p.precipitation.alpha).toBe(0);
    expect(p.sunDir).toEqual([1 / Math.sqrt(6), 2 / Math.sqrt(6), 1 / Math.sqrt(6)]);
  });

  it('un feu compte plus la nuit qu’à midi ; la pluie précipite, la brume embrume', () => {
    expect(atmosphereParams(REFERENCE_ATMOSPHERES.nuit).lightGain).toBeGreaterThan(2);
    expect(atmosphereParams(REFERENCE_ATMOSPHERES.pluie).precipitation).toMatchObject({ kind: 'rain' });
    expect(atmosphereParams(REFERENCE_ATMOSPHERES.pluie).precipitation.quads).toBeGreaterThan(0);
    expect(atmosphereParams(REFERENCE_ATMOSPHERES.brume).fog.density).toBeGreaterThan(0.4);
  });

  it('L5 : saturation des rampes ≤ 0,35 ; L6 : bande haute ≥ 60 % de midi à toute heure', () => {
    const noon = luminance(atmosphereParams(REFERENCE_ATMOSPHERES.midi).toonHi);
    for (let q = 0; q < 96; q++) {
      const r = rampAt(q / 4);
      for (const c of [r.sun, r.ambient, r.fog]) expect(saturation(c)).toBeLessThanOrEqual(0.35);
      const p = atmosphereParams({ ...REFERENCE_ATMOSPHERES.midi, hour: q });
      expect(luminance(p.toonHi) / noon).toBeGreaterThanOrEqual(0.6);
    }
  });
});

describe('[SPEC-ATM-007] accentuation (franc, fort)', () => {
  it('niveau actuel : paramètres identiques à ceux d\'avant l\'accentuation (aucun banc, aucun voile, atténuations d\'origine)', () => {
    for (const r of REFERENCE_NAMES) {
      const a = atmosphereParams(REFERENCE_ATMOSPHERES[r]);
      expect(atmosphereParams(REFERENCE_ATMOSPHERES[r], undefined, 'actuel')).toEqual(a);
      expect(a.fog.banks).toBe(0);
      expect(a.rain).toEqual({ veil: 0, wet: 0, snow: false });
      expect(a.legibility).toEqual(LEGIBILITY_ATTENUATION);
    }
  });

  it('nuit plus sombre : bande haute en pleine nuit ≥ 35 % de midi (franc), ≥ 25 % (fort) ; ambiante moins bleue ; feux plus forts ; L5 tient', () => {
    const noon = luminance(atmosphereParams(REFERENCE_ATMOSPHERES.midi).toonHi);
    const floor = { actuel: 0.6, franc: 0.35, fort: 0.25 } as const;
    let prevNight = Infinity;
    for (const a of ACCENT_LEVELS) {
      let min = Infinity;
      for (let q = 0; q < 96; q++) {
        const p = atmosphereParams({ ...REFERENCE_ATMOSPHERES.midi, hour: q }, undefined, a);
        min = Math.min(min, luminance(p.toonHi) / noon);
        expect(saturation(p.ambientColor)).toBeLessThanOrEqual(0.35);
        expect(saturation(p.sunColor)).toBeLessThanOrEqual(0.35);
      }
      expect(min, a).toBeGreaterThanOrEqual(floor[a]);
      const n = atmosphereParams(REFERENCE_ATMOSPHERES.nuit, undefined, a);
      expect(luminance(n.toonHi)).toBeLessThan(prevNight); // chaque niveau plus sombre que le précédent
      prevNight = luminance(n.toonHi);
      if (a !== 'actuel') {
        expect(saturation(n.ambientColor)).toBeLessThan(saturation(atmosphereParams(REFERENCE_ATMOSPHERES.nuit).ambientColor));
        expect(n.lightGain).toBeGreaterThan(atmosphereParams(REFERENCE_ATMOSPHERES.nuit).lightGain);
      }
      // midi clair ne bouge pas, quel que soit le niveau
      const m = atmosphereParams(REFERENCE_ATMOSPHERES.midi, undefined, a);
      expect(m.toonHi).toEqual(atmosphereParams(REFERENCE_ATMOSPHERES.midi).toonHi);
      expect(m.lightGain).toBe(1);
    }
  });

  it('brume plus dense et bancs, pluie plombée : franc et fort au-delà de l\'actuel, toujours dans LIS-1 et LIS-2 après le masque (6 graines × 4 états)', () => {
    for (const a of ['franc', 'fort'] as const) {
      for (const [k, leg] of legs.entries()) {
        for (const r of REFERENCE_NAMES) {
          const s = boundAtmosphere(REFERENCE_ATMOSPHERES[r], leg, a);
          const rep = checkAtmosphere(s, leg, a);
          expect(rep.lis1 && rep.lis2, `${a} ${LIS_SEEDS[k]} × ${r}`).toBe(true);
        }
        const before = atmosphereParams(boundAtmosphere(REFERENCE_ATMOSPHERES.brume, leg), leg.relief);
        const after = atmosphereParams(boundAtmosphere(REFERENCE_ATMOSPHERES.brume, leg, a), leg.relief, a);
        expect(after.fog.density, `${a} ${LIS_SEEDS[k]}`).toBeGreaterThan(before.fog.density * 1.2);
        expect(after.fog.banks).toBeGreaterThan(0);
      }
      const rain = atmosphereParams(REFERENCE_ATMOSPHERES.pluie, undefined, a);
      expect(rain.rain.veil).toBeGreaterThan(0);
      expect(rain.rain.wet).toBeGreaterThan(0);
      expect(luminance(rain.sunColor)).toBeLessThan(luminance(atmosphereParams(REFERENCE_ATMOSPHERES.pluie).sunColor));
    }
  });

  it('mutation : bancs de brouillard comptés sans atténuation du masque → LIS-2 échoue (fort, brume)', () => {
    const leg = legs[0];
    const p = atmosphereParams(boundAtmosphere(REFERENCE_ATMOSPHERES.brume, leg, 'fort'), leg.relief, 'fort');
    expect(checkLegibility(p, leg).lis2).toBe(true);
    p.fog.banks = 1;
    p.legibility = { path: 1, key: 1 };
    expect(checkLegibility(p, leg).lis2).toBe(false);
  });
});

describe('vent', () => {
  it('rafales déterministes et bornées', () => {
    const s = REFERENCE_ATMOSPHERES.midi;
    for (let t = 0; t < 60; t += 0.37) {
      const g = gustFactor(s, t);
      expect(g).toBe(gustFactor(s, t));
      expect(Math.abs(g - 1)).toBeLessThanOrEqual(0.35 + 1e-12);
    }
    expect(gustFactor(s, 1)).not.toBe(gustFactor({ ...s, seed: s.seed + 1 }, 1));
  });

  it('exposition : une tuile au pied d’une crête est abritée sous le vent, exposée face au vent', () => {
    const W = 16;
    const tile = (x: number, y: number): TileData => ({ x, y, elevation: x === 5 ? 0.9 : 0.3, isWater: false, isShallowWater: false, waterSurface: 0 }) as TileData;
    const map = { width: W, height: 3, tiles: [0, 1, 2].map(y => Array.from({ length: W }, (_, x) => tile(x, y))) };
    const east = windExposure(map, { windDir: 0 }); // le vent souffle vers l'est : abri à l'est de la crête
    const west = windExposure(map, { windDir: 128 });
    expect(east[1 * W + 6]).toBeLessThan(20);
    expect(west[1 * W + 6]).toBeGreaterThan(east[1 * W + 6]);
    expect(west[1 * W + 4]).toBeLessThan(20);
    expect(east[1 * W + 5]).toBe(255);
  });
});
