/**
 * [SPEC-MAP-001] Témoins d'identité du plateau.
 *
 * 1. Ancien plateau 54×30 (préréglage `actuel`) : empreintes de 12 cartes COMPLÈTES (habillage compris :
 *    tuiles, salles, couloirs, poses, occupation, compte rendu d'architecture hors durées) calculées sur `main`
 *    AVANT de retirer la constante `MAP_CONFIG.WIDTH/HEIGHT` du cœur. `board: 'actuel'` doit continuer à
 *    produire ces cartes au bit près ; seul `genVersion` diffère (5 au lieu de 4), il est ramené à 4 avant hachage.
 * 2. Plateau par défaut `large` 72×40 (`GEN_VERSION` 5) : empreintes figées des mêmes 12 cas.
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

/** Calculées sur `main` (06ae37d) avant toute modification du cœur (plateau 54×30, `GEN_VERSION` 4). */
const EXPECTED_ACTUEL: Record<string, string> = {
  s0: 'fb9147185c5ba3e2',
  s1: 'a960c484c7c0abfb',
  s2: '2c55e4a8afb5db67',
  s3: '6e9876face89a449',
  s7: '3d6d2126b937085f',
  s10: 'bad258eb46781f58',
  s21: 'e973856c2813bad1',
  s42: '838d1b8b724d6fc3',
  s99: 'c1b9b4e431c1a60b',
  s150: '098a091fcb7125d7',
  's5 CRATER': 'fa3eec033b08b16a',
  's8 VOLCANO': '12c0e298d8cba2f3'
};

/** Plateau par défaut `large` 72×40, `GEN_VERSION` 5 : figées à l'adoption de ce plateau (explo/integration, 5af6504 + modifications). */
const EXPECTED_DEFAULT: Record<string, string> = {
  s0: 'c6472367a740054b',
  s1: 'c56e1bbe95af860e',
  s2: 'b647c70cf6e41d89',
  s3: '995443184fb45a93',
  s7: '3611d3a9a56ca12c',
  s10: '874f23a44a095304',
  s21: 'c5ce24557eb5295e',
  s42: '1c89938771b22c00',
  s99: '5b14381936a01ab6',
  s150: 'b9d35e70b2abe0dd',
  's5 CRATER': 'd01f30ae8695c629',
  's8 VOLCANO': '1ba3b17f6a976bfa'
};

describe('[SPEC-MAP-001] témoin d’identité — ancien plateau 54×30 (`actuel`)', () => {
  it('`board: \'actuel\'` produit les mêmes 12 cartes complètes qu’avant la taille paramétrable (genVersion ramené à 4)', async () => {
    const got: Record<string, string> = {};
    for (const [label, opts] of Object.entries(IDENTITY_CASES)) {
      const m = MapGenerator.generate({ ...opts, board: 'actuel' });
      expect([m.width, m.height, m.genVersion], label).toEqual([54, 30, GEN_VERSION]);
      got[label] = await fullMapHash({ ...m, genVersion: 4 });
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
      expect([m.width, m.height, m.genVersion], label).toEqual([MAP_CONFIG.WIDTH, MAP_CONFIG.HEIGHT, 5]);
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
