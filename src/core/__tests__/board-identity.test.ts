/**
 * [SPEC-MAP-001] Témoin d'identité de l'exploration « taille du plateau paramétrable ».
 *
 * Empreintes de 12 cartes COMPLÈTES (habillage compris : tuiles, salles, couloirs, poses, occupation,
 * compte rendu d'architecture hors durées) calculées sur `main` AVANT de retirer la constante
 * `MAP_CONFIG.WIDTH/HEIGHT` du cœur. Les options par défaut doivent continuer à produire ces cartes au bit près.
 */
import { describe, expect, it } from 'vitest';
import { MapGenerator } from '../generator/map-generator';
import { GeneratedMap, MapGenOptions } from '../types';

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

/** Calculées sur `main` (06ae37d) avant toute modification du cœur. */
const EXPECTED: Record<string, string> = {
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

describe('[SPEC-MAP-001] témoin d’identité — taille par défaut', () => {
  it('les options par défaut produisent les mêmes 12 cartes complètes qu’avant la taille paramétrable', async () => {
    const got: Record<string, string> = {};
    for (const [label, opts] of Object.entries(IDENTITY_CASES)) {
      got[label] = await fullMapHash(MapGenerator.generate(opts));
      await new Promise(r => setTimeout(r, 0));
    }
    expect(got).toEqual(EXPECTED);
  });

  it('les options explicites 54×30 donnent la même carte que les options par défaut', async () => {
    const a = await fullMapHash(MapGenerator.generate({ seed: 's3' }));
    const b = await fullMapHash(MapGenerator.generate({ seed: 's3', width: 54, height: 30 } as MapGenOptions));
    expect(b).toBe(a);
  });
});
