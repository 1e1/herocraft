/**
 * [SPEC-MAP-001] Témoins d'identité du plateau.
 *
 * 1. Ancien plateau 54×30 (préréglage `actuel`) : empreintes de 12 cartes COMPLÈTES (habillage compris :
 *    tuiles, salles, couloirs, poses, occupation, compte rendu d'architecture hors durées). Jusqu'à `GEN_VERSION` 5,
 *    elles étaient celles de `main` avant la taille paramétrable (version ramenée à 4) ; `GEN_VERSION` 6 (hydrologie
 *    du jalon A1, qui s'applique à tous les plateaux) les change : elles sont refigées, version comprise ; de même
 *    `GEN_VERSION` 7 (générateur d'architecture v1.3), `GEN_VERSION` 8 (lacs de forme naturelle) et `GEN_VERSION` 9 (numéro
 *    seul en terrasses : mêmes cartes qu'à la version 8).
 * 2. Plateau par défaut `large` 72×40 en terrasses (`GEN_VERSION` 9) : empreintes figées des mêmes 12 cas.
 * 3. Relief (22/12/2026) : le défaut passe des terrasses au relief organique ([SPEC-RND-004]). L'habillage mesure le
 *    dénivelé dans le mode de relief, donc la carte en dépend. Les empreintes 1 et 2 sont figées en terrasses
 *    (`terraceMode: true` explicite) ; celles du nouveau défaut (organique, 72×40) sont figées à part. Les trois jeux
 *    sont refigés à `GEN_VERSION` 8 (fusion de la branche du relief avec l'architecture v1.3 et les lacs), puis à
 *    `GEN_VERSION` 9 : en organique, relief accentué (`HEIGHT_SCALE` 4,75) et modules de mur de 2 tuiles sur pente douce ;
 *    en terrasses, numéro de version seul.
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
 * Refigées à `GEN_VERSION` 9 (numéro seul en terrasses) ; à 8, celles des lacs de forme naturelle ; à 7, celles du générateur d'architecture v1.3 ; à 6, celles de
 * l'hydrologie (jalon A1) ; à 4 et 5, celles
 * de `main` 06ae37d.
 */
const EXPECTED_ACTUEL: Record<string, string> = {
  s0: 'f729f501ab97cbd3',
  s1: '67de125f426c9b2e',
  s2: '1928e5c82e550215',
  s3: 'a8b586879d7079fb',
  s7: '19c9e68cfff9def7',
  s10: '0969009fcb8144aa',
  s21: '39a108f5df9e2837',
  s42: '9c35e790693913c7',
  s99: '82a38a91bedc433b',
  s150: 'f4fb5cfa5718a6c4',
  's5 CRATER': 'e3af35bbb4d35f69',
  's8 VOLCANO': '19706755dea5adf6'
};

/** Terrasses explicites (les jeux 1 et 2 sont figés dans ce mode). */
const TERRACES = { terraceMode: true } as const;

/** Relief par défaut (organique) sur le plateau `large`, refigées à `GEN_VERSION` 9 (relief accentué, murs sur pente douce). */
const EXPECTED_DEFAULT_ORGANIC: Record<string, string> = {
  s0: '8781f85fd148378f',
  s1: '4e3bd83b14f0a70c',
  s2: '5b7615d710631987',
  s3: 'f6e70b2e5f49ab20',
  s7: '4ae55c1e712f3940',
  s10: '3cc93311390691f8',
  s21: 'e7ee13ea66358b1e',
  s42: '9e7e14491fd0c38d',
  s99: '2b08d8928d8f6d95',
  s150: 'a9099bbc53ea1bbb',
  's5 CRATER': 'd34090685008a229',
  's8 VOLCANO': '76c3d628d887c1af'
};

/** Plateau `large` 72×40 en terrasses : refigées à `GEN_VERSION` 9 (numéro seul ; cartes de la version 8). */
const EXPECTED_DEFAULT: Record<string, string> = {
  s0: '98e000fd58d780f3',
  s1: '54b8e650aab877dc',
  s2: '0db6ee3d4b151463',
  s3: 'd6450f6f5754a4ac',
  s7: 'cac33645dcbad042',
  s10: '6a02dd0013787487',
  s21: '8163c7459929fd30',
  s42: '195c8f099acc669b',
  s99: '74aeba397a2ceb22',
  s150: '46ab372153038bf9',
  's5 CRATER': 'e11cf7b2c99581aa',
  's8 VOLCANO': '1d9b02ee81e35a6f'
};

describe('[SPEC-MAP-001] témoin d’identité — ancien plateau 54×30 (`actuel`)', () => {
  it('`board: \'actuel\'` en terrasses produit 12 cartes complètes aux empreintes figées (`GEN_VERSION` 9)', async () => {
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
