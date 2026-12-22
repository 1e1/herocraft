/**
 * [SPEC-MAP-001] Témoins d'identité du plateau.
 *
 * 1. Ancien plateau 54×30 (préréglage `actuel`) : empreintes de 12 cartes COMPLÈTES (habillage compris :
 *    tuiles, salles, couloirs, poses, occupation, compte rendu d'architecture hors durées). Jusqu'à `GEN_VERSION` 5,
 *    elles étaient celles de `main` avant la taille paramétrable (version ramenée à 4) ; `GEN_VERSION` 6 (hydrologie
 *    du jalon A1, qui s'applique à tous les plateaux) les change : elles sont refigées, version comprise ; de même
 *    `GEN_VERSION` 7 (générateur d'architecture v1.3) et `GEN_VERSION` 8 (lacs de forme naturelle).
 * 2. Plateau par défaut `large` 72×40 en terrasses (`GEN_VERSION` 8) : empreintes figées des mêmes 12 cas.
 * 3. Relief (22/12/2026) : le défaut passe des terrasses au relief organique ([SPEC-RND-004]). L'habillage mesure le
 *    dénivelé dans le mode de relief, donc la carte en dépend. Les empreintes 1 et 2 sont figées en terrasses
 *    (`terraceMode: true` explicite) ; celles du nouveau défaut (organique, 72×40) sont figées à part. Les trois jeux
 *    sont refigés à `GEN_VERSION` 8 (fusion de la branche du relief avec l'architecture v1.3 et les lacs).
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
 * Refigées à `GEN_VERSION` 8 (lacs de forme naturelle) ; à 7, celles du générateur d'architecture v1.3 ; à 6, celles de
 * l'hydrologie (jalon A1) ; à 4 et 5, celles
 * de `main` 06ae37d.
 */
const EXPECTED_ACTUEL: Record<string, string> = {
  s0: '47e4bd4cc15d4d31',
  s1: '8414e4e9e5cea5a7',
  s2: 'c6b93dfc66aecf2d',
  s3: 'd68abf9ffe9e03a2',
  s7: 'b23eaded1da468ae',
  s10: '5c16553a81a12798',
  s21: '19bbcdc003fe0370',
  s42: 'd121f103ab4855f5',
  s99: '7b00474953283997',
  s150: '2c56223bc48f9c70',
  's5 CRATER': 'b7cdf9c7465849b8',
  's8 VOLCANO': '43ee15040d6584c4'
};

/** Terrasses explicites (les jeux 1 et 2 sont figés dans ce mode). */
const TERRACES = { terraceMode: true } as const;

/** Relief par défaut (organique) sur le plateau `large`, refigées à `GEN_VERSION` 8. */
const EXPECTED_DEFAULT_ORGANIC: Record<string, string> = {
  s0: '2b63672e306174ee',
  s1: '18179c7eec9237cf',
  s2: 'b061740285124e24',
  s3: 'd2b40d12bb24a22e',
  s7: '72739deff7efde4e',
  s10: 'ac714b79ac8d9cb3',
  s21: 'b82e773becf2da61',
  s42: '7563f3e472730729',
  s99: '93afcbbd2a2056c6',
  s150: '351ccd4abf58396d',
  's5 CRATER': '4c84c38e51cc4f6b',
  's8 VOLCANO': '45fa896ec1de2aee'
};

/** Plateau `large` 72×40 en terrasses : refigées à `GEN_VERSION` 8 (lacs de forme naturelle). */
const EXPECTED_DEFAULT: Record<string, string> = {
  s0: '0b6ef02eb33d2b30',
  s1: 'a6bee0efde6c8d82',
  s2: 'c887b06885ebad83',
  s3: 'b7d6f6cd883e1877',
  s7: 'c2b65979bf01c468',
  s10: '4bf4fd3c30cd8ce4',
  s21: 'b9ccfa093e753c15',
  s42: 'e1fa293a9aa6ba51',
  s99: '89f9ecbaf54c486c',
  s150: '3236281b8269fe7e',
  's5 CRATER': '5342c162986b3fb7',
  's8 VOLCANO': 'f2d69c671fb87e56'
};

describe('[SPEC-MAP-001] témoin d’identité — ancien plateau 54×30 (`actuel`)', () => {
  it('`board: \'actuel\'` en terrasses produit 12 cartes complètes aux empreintes figées (`GEN_VERSION` 8)', async () => {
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
      expect([m.width, m.height, m.genVersion], label).toEqual([MAP_CONFIG.WIDTH, MAP_CONFIG.HEIGHT, GEN_VERSION]);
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
      expect([m.width, m.height, m.genVersion], label).toEqual([72, 40, GEN_VERSION]);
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
