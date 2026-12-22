/**
 * [SPEC-MAP-001] Témoins d'identité du plateau.
 *
 * 1. Ancien plateau 54×30 (préréglage `actuel`) : empreintes de 12 cartes COMPLÈTES (habillage compris :
 *    tuiles, salles, couloirs, poses, occupation, compte rendu d'architecture hors durées). Jusqu'à `GEN_VERSION` 5,
 *    elles étaient celles de `main` avant la taille paramétrable (version ramenée à 4) ; `GEN_VERSION` 6 (hydrologie
 *    du jalon A1, qui s'applique à tous les plateaux) les change : elles sont refigées, version comprise ; de même
 *    `GEN_VERSION` 7 (générateur d'architecture v1.3).
 * 2. Plateau par défaut `large` 72×40 (`GEN_VERSION` 7) : empreintes figées des mêmes 12 cas.
 */
import { describe, expect, it } from 'vitest';
import { MapGenerator } from '../generator/map-generator';
import { GEN_VERSION, GeneratedMap, MAP_CONFIG, MapGenOptions } from '../types';

/** Empreinte SHA-256 tronquée d'une carte, sans ses durées mesurées (seules valeurs non déterministes). */
export async function fullMapHash(m: GeneratedMap): Promise<string> {
  const { generationDurationMs, architecture, ...rest } = m;
  void generationDurationMs;
  const arch = architecture ? { ...architecture, durationMs: 0 } : architecture;
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify({ ...rest, architecture: arch })));
  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 16);
}

export const IDENTITY_CASES: Record<string, MapGenOptions> = {
  s0: { seed: 's0' },
  s1: { seed: 's1' },
  s2: { seed: 's2' },
  s3: { seed: 's3' },
  s7: { seed: 's7' },
  s10: { seed: 's10' },
  s21: { seed: 's21' },
  s42: { seed: 's42' },
  s99: { seed: 's99' },
  s150: { seed: 's150' },
  's5 CRATER': { seed: 's5', cataclysm: 'CRATER' },
  's8 VOLCANO': { seed: 's8', cataclysm: 'VOLCANO' }
};

/**
 * Refigées à `GEN_VERSION` 7 (générateur d'architecture v1.3) ; à 6, celles de l'hydrologie (jalon A1) ; à 4 et 5, celles
 * de `main` 06ae37d.
 */
const EXPECTED_ACTUEL: Record<string, string> = {
  s0: '55f4ee36349f8754',
  s1: 'ec5e3c1f2acd90d5',
  s2: '13f5cab5b7f0fcea',
  s3: 'f8a47638f0ffc651',
  s7: '18d08b169b9e7109',
  s10: '68c69a450a99a597',
  s21: '2effd724154f1eeb',
  s42: '0614e0f7d82f3f4e',
  s99: 'd7fa64ec4897e009',
  s150: 'f4a102c994b4a99a',
  's5 CRATER': '6c93f8fdd29c1507',
  's8 VOLCANO': '97008a9bcdca9452'
};

/** Plateau par défaut `large` 72×40 : refigées à `GEN_VERSION` 7 (générateur d'architecture v1.3). */
const EXPECTED_DEFAULT: Record<string, string> = {
  s0: '1d1c219d47aaa1be',
  s1: '3e75f6134f7f8491',
  s2: '85559226d4a770a7',
  s3: '8d7fcdde0cc5dd40',
  s7: '60d558ed96339a65',
  s10: '4c72a9953f699506',
  s21: '9c9fdeaba6bac10c',
  s42: '75719900883b8604',
  s99: '7ab4e1ec74b854a0',
  s150: '57cceb90ef908c6f',
  's5 CRATER': 'b72ae1cf6c629cf4',
  's8 VOLCANO': 'aaeb8ca710221991'
};

describe('[SPEC-MAP-001] témoin d’identité — ancien plateau 54×30 (`actuel`)', () => {
  it('`board: \'actuel\'` produit 12 cartes complètes aux empreintes figées (`GEN_VERSION` 7)', async () => {
    const got: Record<string, string> = {};
    for (const [label, opts] of Object.entries(IDENTITY_CASES)) {
      const m = MapGenerator.generate({ ...opts, board: 'actuel' });
      expect([m.width, m.height, m.genVersion], label).toEqual([54, 30, GEN_VERSION]);
      got[label] = await fullMapHash(m);
      await new Promise(r => setTimeout(r, 0));
    }
    expect(got).toEqual(EXPECTED_ACTUEL);
  });

  it('`actuel` avec dimensions explicites 54×30 donne la même carte que `actuel` seul', async () => {
    const a = await fullMapHash(MapGenerator.generate({ seed: 's3', board: 'actuel' }));
    const b = await fullMapHash(MapGenerator.generate({ seed: 's3', board: 'actuel', width: 54, height: 30 }));
    expect(b).toBe(a);
  });
});

describe('[SPEC-MAP-001] témoin d’identité — plateau par défaut `large` 72×40', () => {
  it('les options par défaut produisent 12 cartes 72×40 aux empreintes figées', async () => {
    const got: Record<string, string> = {};
    for (const [label, opts] of Object.entries(IDENTITY_CASES)) {
      const m = MapGenerator.generate(opts);
      expect([m.width, m.height, m.genVersion], label).toEqual([MAP_CONFIG.WIDTH, MAP_CONFIG.HEIGHT, GEN_VERSION]);
      got[label] = await fullMapHash(m);
      await new Promise(r => setTimeout(r, 0));
    }
    expect([MAP_CONFIG.WIDTH, MAP_CONFIG.HEIGHT]).toEqual([72, 40]);
    expect(got).toEqual(EXPECTED_DEFAULT);
  });

  it('`board: \'large\'` explicite donne la même carte que les options par défaut', async () => {
    const a = await fullMapHash(MapGenerator.generate({ seed: 's3' }));
    const b = await fullMapHash(MapGenerator.generate({ seed: 's3', board: 'large', width: 72, height: 40 }));
    expect(b).toBe(a);
  });
});
