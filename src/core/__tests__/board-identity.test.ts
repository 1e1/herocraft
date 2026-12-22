/**
 * [SPEC-MAP-001] Témoins d'identité du plateau.
 *
 * 1. Ancien plateau 54×30 (préréglage `actuel`) : empreintes de 12 cartes COMPLÈTES (habillage compris :
 *    tuiles, salles, couloirs, poses, occupation, compte rendu d'architecture hors durées). Jusqu'à `GEN_VERSION` 5,
 *    elles étaient celles de `main` avant la taille paramétrable (version ramenée à 4) ; `GEN_VERSION` 6 (hydrologie
 *    du jalon A1, qui s'applique à tous les plateaux) les change : elles sont refigées, version comprise.
 * 2. Plateau par défaut `large` 72×40 (`GEN_VERSION` 6) : empreintes figées des mêmes 12 cas.
 * 3. Relief (22/12/2026) : le défaut passe des terrasses au relief organique ([SPEC-RND-004]). L'habillage mesure le
 *    dénivelé dans le mode de relief, donc la carte en dépend. Les empreintes 1 et 2, figées en terrasses, sont
 *    gardées telles quelles en passant `terraceMode: true` explicitement (mêmes options, même carte : `GEN_VERSION`
 *    inchangé) ; celles du nouveau défaut (organique, 72×40) sont figées à part.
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

/** Refigées à `GEN_VERSION` 6 (hydrologie, jalon A1) ; à `GEN_VERSION` 4 et 5, elles valaient celles de `main` 06ae37d. */
const EXPECTED_ACTUEL: Record<string, string> = {
  s0: '4fbe65479a35c104',
  s1: '2e286173fc1b0115',
  s2: 'fa5e73385f38f086',
  s3: '3c040a99be5e5112',
  s7: 'f1de9bc2b71f3496',
  s10: '96c0dc01bc8617c5',
  s21: '35924f4fc7aee0df',
  s42: 'c86196bcef862da8',
  s99: 'ded7c531a3c8bc83',
  s150: 'dea439fde120ff84',
  's5 CRATER': '0368527400e957d5',
  's8 VOLCANO': 'bfbaad3e2959201d'
};

/** Plateau par défaut `large` 72×40 : figées à `GEN_VERSION` 6 (hydrologie, jalon A1). */
/** Terrasses explicites : mêmes cartes qu'avant le changement de défaut. */
const TERRACES = { terraceMode: true } as const;

/** Relief par défaut (organique) sur le plateau `large`, figées le 22/12/2026 à `GEN_VERSION` 6. */
const EXPECTED_DEFAULT_ORGANIC: Record<string, string> = {
  s0: 'fc74620cae55d59b',
  s1: '8351e7ef0b02e517',
  s2: '98d5bb2d7414bddd',
  s3: 'c141b467797e50a2',
  s7: '884726642436ce7f',
  s10: 'b23f2b8172632e7d',
  s21: 'f1d9301ba35de22e',
  s42: '1a165f35d0bd314b',
  s99: '66ad6e93147f6681',
  s150: '3183a4158e1b4996',
  's5 CRATER': 'cdf001c9c4c21265',
  's8 VOLCANO': '243583fa82867688'
};

const EXPECTED_DEFAULT: Record<string, string> = {
  s0: '9e44d3741f657b62',
  s1: '470285b282f1ef78',
  s2: '2c1620da088c1d47',
  s3: 'af35f22078f0d0b8',
  s7: 'acfb6b95ca0aa332',
  s10: '5e9d1988b913202d',
  s21: '1e08cb11af74b767',
  s42: '8dbbce550640f1b1',
  s99: '8395d9f475f0a115',
  s150: '7267f275aa03f37a',
  's5 CRATER': '1e8f23ed02cbf65e',
  's8 VOLCANO': '143af4329d8d7915'
};

describe('[SPEC-MAP-001] témoin d’identité — ancien plateau 54×30 (`actuel`)', () => {
  it('`board: \'actuel\'` en terrasses produit 12 cartes complètes aux empreintes figées (`GEN_VERSION` 6)', async () => {
    const got: Record<string, string> = {};
    for (const [label, opts] of Object.entries(IDENTITY_CASES)) {
      const m = MapGenerator.generate({ ...opts, ...TERRACES, board: 'actuel' });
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
  it('les options par défaut, en terrasses, produisent 12 cartes 72×40 aux empreintes figées', async () => {
    const got: Record<string, string> = {};
    for (const [label, opts] of Object.entries(IDENTITY_CASES)) {
      const m = MapGenerator.generate({ ...opts, ...TERRACES });
      expect([m.width, m.height, m.genVersion], label).toEqual([MAP_CONFIG.WIDTH, MAP_CONFIG.HEIGHT, 6]);
      got[label] = await fullMapHash(m);
      await new Promise(r => setTimeout(r, 0));
    }
    expect([MAP_CONFIG.WIDTH, MAP_CONFIG.HEIGHT]).toEqual([72, 40]);
    expect(got).toEqual(EXPECTED_DEFAULT);
  });

  it('[SPEC-RND-004] les options par défaut (relief organique) produisent 12 cartes 72×40 aux empreintes figées', async () => {
    const got: Record<string, string> = {};
    for (const [label, opts] of Object.entries(IDENTITY_CASES)) {
      const m = MapGenerator.generate(opts);
      expect([m.width, m.height, m.genVersion], label).toEqual([72, 40, 6]);
      got[label] = await fullMapHash(m);
      await new Promise(r => setTimeout(r, 0));
    }
    expect(got).toEqual(EXPECTED_DEFAULT_ORGANIC);
    // le défaut est bien l'organique : mêmes cartes qu'avec `terraceMode: false` explicite
    expect(await fullMapHash(MapGenerator.generate({ seed: 's3', terraceMode: false }))).toBe(EXPECTED_DEFAULT_ORGANIC.s3);
  });

  it('`board: \'large\'` explicite donne la même carte que les options par défaut', async () => {
    const a = await fullMapHash(MapGenerator.generate({ seed: 's3' }));
    const b = await fullMapHash(MapGenerator.generate({ seed: 's3', board: 'large', width: 72, height: 40 }));
    expect(b).toBe(a);
  });
});
