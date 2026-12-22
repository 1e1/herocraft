/**
 * [SPEC-TEX-002] Sol net (A2, étape 1), témoins purs : palette par tuile (couleurs du jeu inchangées), répartition
 * nette sans escalier (miroir TypeScript des formules du shader), masque de chemin, COL-1 étendu au nouveau sol.
 * L'image elle-même est vérifiée par captures (tools/probes/a2-sol.ts).
 */
import { describe, expect, it } from 'vitest';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { breathe } from '../../core/__tests__/breathe';
import { MapGenerator } from '../../core/generator/map-generator';
import type { BiomeType, TileData } from '../../core/types';
import { BIOME_PALETTES, COMMON_COLORS, hueOf, inWaterHueRange } from '../palette';
import { dioramaGroundColor } from '../terrain-mesh';
import { TOON_LEVELS } from '../board/board-shading';
import { LAVA_LIGHT } from '../../core/board';
import { GROUND_KIND, SOL_LOOK, TileSample, buildTilePalette, defaultSolLook, dominantBiomeTile, groundKind, packTileAlpha, pathMask, sharpenedBlend, solColorVariants } from '../board/ground-sol';

const byte = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)));
const S = (hex: string, kind: TileSample['kind'] = GROUND_KIND.WALKABLE): TileSample => { const c = Color3.FromHexString(hex); return { rgb: [c.r, c.g, c.b], kind }; };

describe('palette par tuile : les couleurs du jeu, déplacées dans une texture', () => {
  const map = MapGenerator.generate({ seed: 's1' });

  it('avec la teinte de couloir, chaque texel est exactement la couleur de sommet du relief continu', () => {
    const p = buildTilePalette(map, 'organique', true);
    expect(p.length).toBe(map.width * map.height * 4);
    for (let y = 0; y < map.height; y++) for (let x = 0; x < map.width; x++) {
      const t = map.tiles[y][x], c = dioramaGroundColor(t, 'organique'), o = 4 * (y * map.width + x);
      expect([p[o], p[o + 1], p[o + 2]]).toEqual([byte(c.r), byte(c.g), byte(c.b)]);
      expect(p[o + 3]).toBe(packTileAlpha(groundKind(t), Infinity)); // nature, distance au chemin saturée sans axes
    }
  });

  it('sans la teinte de couloir (défaut du sol net) : seules les tuiles praticables hors salle changent, vers moins de PATH_WAY', () => {
    const a = buildTilePalette(map, 'organique', true), b = buildTilePalette(map, 'organique');
    let changed = 0;
    for (let y = 0; y < map.height; y++) for (let x = 0; x < map.width; x++) {
      const t = map.tiles[y][x], o = 4 * (y * map.width + x);
      const same = a[o] === b[o] && a[o + 1] === b[o + 1] && a[o + 2] === b[o + 2];
      const tinted = t.walkable && t.roomId === undefined && t.fluid === 'NONE' && t.lithology !== 'LITHO_METEORIC' && t.lithology !== 'LITHO_VOLCANIC' && !t.isCliff;
      if (!tinted) expect(same, `(${x}, ${y})`).toBe(true);
      else if (!same) changed++;
    }
    expect(changed).toBeGreaterThan(500);
  });

  it('nature du sol : falaise (infranchissable), fluide, praticable ; ligne 0 au nord', () => {
    const p = buildTilePalette(map, 'organique');
    let cliff = 0, fluid = 0;
    for (let y = 0; y < map.height; y++) for (let x = 0; x < map.width; x++) {
      const t = map.tiles[y][x], k = p[4 * (y * map.width + x) + 3] & 3; // nature : 2 bits bas de l'alpha
      if (t.isWater || t.fluid !== 'NONE') { expect(k).toBe(GROUND_KIND.FLUID); fluid++; }
      else if (t.isCliff) { expect(k).toBe(GROUND_KIND.CLIFF); cliff++; }
      else expect(k).toBe(GROUND_KIND.WALKABLE);
    }
    expect(cliff).toBeGreaterThan(10);
    expect(fluid).toBeGreaterThan(10);
  });

  it('variante « biomes nets » : chaque couleur est celle d\'une tuile d\'un seul biome (palette inchangée)', () => {
    const p = buildTilePalette(map, 'organique', false, true);
    for (let y = 0; y < map.height; y++) for (let x = 0; x < map.width; x++) {
      const t = map.tiles[y][x], o = 4 * (y * map.width + x);
      const pure = dioramaGroundColor({ ...t, biomeWeights: { PLAINS: 0, FOREST: 0, HIGHLANDS: 0, SWAMP: 0, [t.biome]: 1 } } as TileData, 'organique', false);
      expect([p[o], p[o + 1], p[o + 2]]).toEqual([byte(pure.r), byte(pure.g), byte(pure.b)]);
    }
    // la carte n'est pas modifiée
    expect(dominantBiomeTile(map.tiles[0][0])).not.toBe(map.tiles[0][0]);
  });
});

describe('répartition nette (miroir de hcGroundSol)', () => {
  const grass = S('#5fa338'), grass2 = S('#62a83a'), humus = S('#6b4226'), cliff = S('#57525e', GROUND_KIND.CLIFF), water = S('#166b73', GROUND_KIND.FLUID);

  it('quatre tuiles de la même classe : interpolation bilinéaire exacte (dégradé d\'altitude conservé)', () => {
    const t: [TileSample, TileSample, TileSample, TileSample] = [grass, grass2, grass2, grass];
    for (const [fx, fy] of [[0.1, 0.2], [0.5, 0.5], [0.9, 0.3]]) {
      const r = sharpenedBlend(t, fx, fy)!;
      const w = [(1 - fx) * (1 - fy), fx * (1 - fy), (1 - fx) * fy, fx * fy];
      for (let c = 0; c < 3; c++) expect(r.rgb[c]).toBeCloseTo(t.reduce((a, s, i) => a + w[i] * s.rgb[c], 0), 12);
    }
  });

  it('deux classes : fondu de moins de 0,2 tuile (contre 0,8 en bilinéaire), centré sur la limite', () => {
    // limite verticale entre deux colonnes : herbe à gauche, humus à droite
    const t: [TileSample, TileSample, TileSample, TileSample] = [grass, humus, grass, humus];
    const frac = (fx: number) => { const r = sharpenedBlend(t, fx, 0.5)!; return (r.rgb[0] - grass.rgb[0]) / (humus.rgb[0] - grass.rgb[0]); };
    let x10 = NaN, x90 = NaN;
    for (let i = 0; i <= 1000; i++) { const fx = i / 1000, f = frac(fx); if (isNaN(x10) && f >= 0.1) x10 = fx; if (isNaN(x90) && f >= 0.9) x90 = fx; }
    expect(x90 - x10).toBeLessThan(0.2);
    expect(Math.abs((x10 + x90) / 2 - 0.5)).toBeLessThan(0.01);
    expect(frac(0.5)).toBeCloseTo(0.5, 6);
  });

  it('limite en escalier à 45° : la ligne de partage est lisse, pas en marches (écart à la diagonale < 40 % de celui des marches)', () => {
    // grille 8×8 : herbe si x + y ≤ 7, humus sinon ; on suit la limite le long de la diagonale
    const N = 8;
    const at = (x: number, y: number) => (x + y <= N - 1 ? grass : humus);
    const fracAt = (gx: number, gy: number) => {
      const x0 = Math.floor(gx), y0 = Math.floor(gy);
      const r = sharpenedBlend([at(x0, y0), at(x0 + 1, y0), at(x0, y0 + 1), at(x0 + 1, y0 + 1)], gx - x0, gy - y0)!;
      return (r.rgb[0] - grass.rgb[0]) / (humus.rgb[0] - grass.rgb[0]);
    };
    // pour chaque position le long de la diagonale, abscisse (perpendiculaire) où la part d'humus passe 0,5
    const sharp: number[] = [], stairs: number[] = [];
    for (let k = 0; k <= 200; k++) {
      const s = 2 + (k / 200) * 3; // centre (s, N − 1 − s + 0,5) le long de la limite
      const cx = s, cy = N - 0.5 - s;
      const cross = (f: (gx: number, gy: number) => number) => {
        for (let i = -400; i <= 400; i++) { const d = i / 400; if (f(cx + d / Math.SQRT2, cy + d / Math.SQRT2) >= 0.5) return d; }
        return NaN;
      };
      sharp.push(cross(fracAt));
      stairs.push(cross((gx, gy) => (at(Math.round(gx), Math.round(gy)) === humus ? 1 : 0))); // tuile la plus proche
    }
    const spread = (a: number[]) => Math.max(...a) - Math.min(...a);
    expect(spread(stairs)).toBeGreaterThan(0.6); // les marches s'écartent de ±0,35 tuile
    expect(spread(sharp)).toBeLessThan(0.4 * spread(stairs));
  });

  it('continu : aucun saut entre deux points voisins (1/256 de tuile), falaise et fluide compris', () => {
    const t: [TileSample, TileSample, TileSample, TileSample] = [grass, cliff, humus, water];
    let prev = sharpenedBlend(t, 0, 0.3)!;
    for (let i = 1; i <= 256; i++) {
      const r = sharpenedBlend(t, i / 256, 0.3)!;
      expect(Math.max(...r.rgb.map((v, c) => Math.abs(v - prev.rgb[c])))).toBeLessThan(0.05);
      expect(Math.abs(r.cliff - prev.cliff)).toBeLessThan(0.1);
      prev = r;
    }
  });

  it('le fluide ne prête pas sa couleur au sol sec (l\'eau garde la couleur de sommet, hors périmètre)', () => {
    const r = sharpenedBlend([grass, water, grass, water], 0.6, 0.5)!;
    expect(r.rgb[0]).toBeCloseTo(grass.rgb[0], 12);
    expect(r.fluid).toBeCloseTo(0.6, 12);
    expect(sharpenedBlend([water, water, water, water], 0.5, 0.5)).toBeNull();
  });

  it('chemin : rampe 0…170 coupée nette, monotone, pleine sur le squelette', () => {
    expect(pathMask(0, 0.5)).toBe(0);
    expect(pathMask(170, 0.5)).toBe(1);
    expect(pathMask(170, 0)).toBe(1); // même au creux du bruit, une tuile du squelette (170) est chemin
    let prev = 0;
    for (let b = 0; b <= 170; b++) { const m = pathMask(b, 0.5); expect(m).toBeGreaterThanOrEqual(prev); prev = m; }
  });
});

describe('COL-1 étendu au sol net : aucune couleur de sol sec, éclairée, dans la gamme de l\'eau', () => {
  it('teintes extrêmes du sol net sur la palette (biomes purs, falaises, chemin, points clés, variation)', () => {
    const look = defaultSolLook();
    const bases: [string, Color3][] = [['PATH_WAY', COMMON_COLORS.PATH_WAY]];
    for (const b of Object.keys(BIOME_PALETTES) as BiomeType[]) {
      const p = BIOME_PALETTES[b];
      bases.push([`${b} bas`, p.groundLow], [`${b} haut`, p.groundHigh], [`${b} roche`, p.rock]);
    }
    for (const [n, base] of bases) for (const c of solColorVariants(base, look)) expect(inWaterHueRange(c), `${n} ${c.toHexString()} ${hueOf(c).toFixed(1)}°`).toBe(false);
  });

  it('vraies cartes (8 graines, 2 palettes) : tuiles sèches, mélanges de voisines, chemin, falaise, toon et lueur de lave', async () => {
    const look = defaultSolLook();
    const lava = [LAVA_LIGHT.r, LAVA_LIGHT.g, LAVA_LIGHT.b];
    const lights = [0, 0.3, 0.6, 1].map(k => lava.map(v => v * k));
    const levels = [TOON_LEVELS.hi, TOON_LEVELS.mid, TOON_LEVELS.lo];
    let checked = 0;
    const check = (c: Color3, what: string) => {
      for (const lv of levels) for (const l of lights) {
        // c · (bande × occlusion) + c · lumière ajoutée (hcShade) ; l'occlusion ne change pas la teinte
        const lit = new Color3(Math.min(1, c.r * (lv + l[0])), Math.min(1, c.g * (lv + l[1])), Math.min(1, c.b * (lv + l[2])));
        checked++;
        if (inWaterHueRange(lit)) expect.fail(`${what} ${c.toHexString()} → ${lit.toHexString()} ${hueOf(lit).toFixed(1)}°`);
      }
    };
    for (let i = 0; i < 8; i++) {
      await breathe();
      const m = MapGenerator.generate({ seed: `s${i}` });
      for (const biomeSharp of [false, true]) {
        const p = buildTilePalette(m, 'organique', false, biomeSharp);
        const col = (x: number, y: number) => new Color3(p[4 * (y * m.width + x)] / 255, p[4 * (y * m.width + x) + 1] / 255, p[4 * (y * m.width + x) + 2] / 255);
        const dry = (x: number, y: number) => (p[4 * (y * m.width + x) + 3] & 3) !== GROUND_KIND.FLUID;
        for (let y = 0; y < m.height; y++) for (let x = 0; x < m.width; x++) {
          if (!dry(x, y)) continue;
          const c = col(x, y);
          for (const v of solColorVariants(c, look)) check(v, `s${i} (${x}, ${y})`);
          for (const [dx, dy] of [[1, 0], [0, 1], [1, 1]]) {
            if (x + dx >= m.width || y + dy >= m.height || !dry(x + dx, y + dy)) continue;
            const d = col(x + dx, y + dy);
            if (Math.hypot(c.r - d.r, c.g - d.g, c.b - d.b) < SOL_LOOK.simNear) continue;
            for (const t of [0.25, 0.5, 0.75]) {
              const mix = Color3.Lerp(c, d, t);
              for (const v of [mix.scale(1 - look.variation), mix.scale(1 + look.variation), mix.scale(look.cliffTint)]) check(v, `s${i} (${x}, ${y})→(${x + dx}, ${y + dy}) t=${t}`);
            }
          }
        }
      }
    }
    expect(checked).toBeGreaterThan(1_000_000);
  }, 180_000);
});
