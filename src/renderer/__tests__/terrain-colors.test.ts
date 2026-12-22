/**
 * P2 — R1 : aucun sol sec ne peut être pris pour de l'eau (teinte HSV hors de 160°–260°),
 * et R2 : les faces de palier sont de la roche, plus sombres contre une falaise `isCliff`.
 * Témoins purs (couleurs calculées, sans rendu), plus un balayage de vraies cartes.
 */
import { describe, expect, it } from 'vitest';
import { breathe } from '../../core/__tests__/breathe';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { MapGenerator } from '../../core/generator/map-generator';
import { BiomeType, LithologyType, TileData } from '../../core/types';
import { BIOME_PALETTES, COMMON_COLORS, WATER_HUE_RANGE, hueOf, inWaterHueRange } from '../palette';
import { dioramaGroundColor, rockColor, stepFaceColor } from '../terrain-mesh';

const BIOMES = Object.keys(BIOME_PALETTES) as BiomeType[];
const LITHOS: LithologyType[] = ['LITHO_GRANITE', 'LITHO_SANDSTONE', 'LITHO_ALLUVIUM', 'LITHO_VOLCANIC', 'LITHO_METEORIC'];
const label = (c: Color3) => `${c.toHexString()} teinte ${hueOf(c).toFixed(1)}°`;

/** Tuile synthétique sèche. */
function tile(p: Partial<TileData>): TileData {
  return {
    elevation: 0.4, biome: 'PLAINS', biomeWeights: { PLAINS: 1, FOREST: 0, HIGHLANDS: 0, SWAMP: 0 },
    lithology: 'LITHO_SANDSTONE', fluid: 'NONE', isWater: false, isShallowWater: false,
    isCliff: false, walkable: true, slope: 0, clearance: 2,
    ...p
  } as TileData;
}

describe('R1 — teintes : le sol sec hors de la gamme de l\'eau', () => {
  it('les couleurs d\'eau sont dans la gamme réservée', () => {
    for (const c of [COMMON_COLORS.WATER_SURFACE, COMMON_COLORS.WATER_SHALLOW, COMMON_COLORS.WATER_DEEP]) {
      expect(inWaterHueRange(c), label(c)).toBe(true);
    }
    expect(dioramaGroundColor(tile({ fluid: 'WATER', isWater: true, isShallowWater: true }))).toBe(COMMON_COLORS.WATER_SHALLOW);
    expect(dioramaGroundColor(tile({ fluid: 'WATER', isWater: true }))).toBe(COMMON_COLORS.WATER_DEEP);
  });

  it('chaque lithologie (couleur de calque et sol du diorama) est hors gamme', async () => {
    for (const l of LITHOS) {
      const litho = COMMON_COLORS[l];
      expect(inWaterHueRange(litho), `${l} ${label(litho)}`).toBe(false);
      for (const elevation of [0.2, 0.5, 0.9]) {
        const g = dioramaGroundColor(tile({ lithology: l, elevation }));
        expect(inWaterHueRange(g), `${l} e=${elevation} ${label(g)}`).toBe(false);
      }
    }
  });

  it('le sol météoritique est un verre sombre violacé, distinct de la lave, des falaises et des sols de biome', async () => {
    const met = dioramaGroundColor(tile({ lithology: 'LITHO_METEORIC' }));
    expect(hueOf(met)).toBeGreaterThan(WATER_HUE_RANGE.max);
    expect(hueOf(met)).toBeLessThan(320);
    expect(Math.max(met.r, met.g, met.b)).toBeLessThan(0.45); // sombre
    const dist = (a: Color3, b: Color3) => Math.hypot(a.r - b.r, a.g - b.g, a.b - b.b);
    const others: [string, Color3][] = [['lave', COMMON_COLORS.LAVA_GLOW], ['volcanique', COMMON_COLORS.LITHO_VOLCANIC]];
    for (const b of BIOMES) {
      const one = { PLAINS: 0, FOREST: 0, HIGHLANDS: 0, SWAMP: 0, [b]: 1 };
      others.push([`falaise ${b}`, dioramaGroundColor(tile({ biome: b, biomeWeights: one, isCliff: true, walkable: false }))]);
      others.push([`sol ${b}`, BIOME_PALETTES[b].groundLow], [`sol haut ${b}`, BIOME_PALETTES[b].groundHigh]);
    }
    for (const [n, c] of others) expect(dist(met, c), `${n} ${label(c)}`).toBeGreaterThan(0.1);
  });

  it('chaque biome : sols bas et haut, roche, falaise, couloir, faces de palier hors gamme', async () => {
    for (const b of BIOMES) {
      const one = { PLAINS: 0, FOREST: 0, HIGHLANDS: 0, SWAMP: 0, [b]: 1 };
      const pal = BIOME_PALETTES[b];
      const colors: [string, Color3][] = [
        ['sol bas', pal.groundLow], ['sol haut', pal.groundHigh], ['roche', pal.rock],
        ['falaise', dioramaGroundColor(tile({ biome: b, biomeWeights: one, isCliff: true, walkable: false }))],
        ['falaise organique', dioramaGroundColor(tile({ biome: b, biomeWeights: one, isCliff: true, walkable: false }), 'organique')],
        ['couloir', dioramaGroundColor(tile({ biome: b, biomeWeights: one, roomId: undefined }))],
        ['face de marche', stepFaceColor(tile({ biome: b, biomeWeights: one }), tile({}))],
        ['face de falaise', stepFaceColor(tile({ biome: b, biomeWeights: one, isCliff: true }), tile({}))]
      ];
      for (const elevation of [0, 0.3, 0.6, 1]) colors.push([`sol e=${elevation}`, dioramaGroundColor(tile({ biome: b, biomeWeights: one, elevation, roomId: 0 }))]);
      for (const [n, c] of colors) expect(inWaterHueRange(c), `${b} ${n} ${label(c)}`).toBe(false);
    }
  });

  it('vraies cartes (40 graines, dont 14 cratères) : toute tuile sèche hors gamme', async () => {
    let dry = 0, meteoric = 0;
    for (let i = 0; i < 40; i++) {
      await breathe();
      const m = MapGenerator.generate({ seed: `s${i}` });
      for (const row of m.tiles) for (const t of row) {
        if (t.fluid !== 'NONE') continue;
        dry++;
        if (t.lithology === 'LITHO_METEORIC') meteoric++;
        for (const relief of ['terrasses', 'organique'] as const) {
          const c = dioramaGroundColor(t, relief);
          expect(inWaterHueRange(c), `${m.seed} ${relief} ${t.lithology} ${label(c)}`).toBe(false);
        }
      }
    }
    expect(meteoric).toBeGreaterThan(1000);
    expect(dry).toBeGreaterThan(40 * 1000);
  }, 120_000);
});

describe('R1 bis — le sol volcanique sec ne se lit pas comme de la lave', () => {
  it('cartes à volcan (s0…s19) : seule une tuile de fluide LAVA porte la couleur de la lave', async () => {
    const dist = (a: Color3, b: Color3) => Math.hypot(a.r - b.r, a.g - b.g, a.b - b.b);
    let dryVolcanic = 0, lava = 0;
    for (let i = 0; i < 20; i++) {
      await breathe();
      const m = MapGenerator.generate({ seed: `s${i}`, cataclysm: 'VOLCANO', architecture: false });
      for (const row of m.tiles) for (const t of row) {
        const c = dioramaGroundColor(t);
        if (t.fluid === 'LAVA') { lava++; expect(dist(c, COMMON_COLORS.LAVA_GLOW)).toBeLessThan(0.01); continue; }
        if (t.lithology === 'LITHO_VOLCANIC') dryVolcanic++;
        expect(dist(c, COMMON_COLORS.LAVA_GLOW), `${m.seed} (${t.x},${t.y}) ${t.lithology} e=${t.elevation.toFixed(2)} ${label(c)}`).toBeGreaterThan(0.35);
      }
    }
    expect(dryVolcanic).toBeGreaterThan(500); // le témoin mord : il y a bien du sol volcanique sec
    expect(lava).toBeGreaterThan(0);
  }, 120_000);
});

describe('R2 — faces de palier en roche', () => {
  it('face de marche = roche de la tuile haute ; contre une falaise, nettement plus sombre', async () => {
    const lum = (c: Color3) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
    for (const b of BIOMES) {
      const one = { PLAINS: 0, FOREST: 0, HIGHLANDS: 0, SWAMP: 0, [b]: 1 };
      const high = tile({ biome: b, biomeWeights: one });
      const step = stepFaceColor(high, tile({}));
      const rock = rockColor(high);
      expect(Math.abs(hueOf(step) - hueOf(rock)) < 1 || lum(rock) === 0).toBe(true); // même teinte que la roche
      const cliff = stepFaceColor(high, tile({ isCliff: true, walkable: false }));
      expect(lum(cliff)).toBeLessThan(lum(step) * 0.6);
      // le dessus d'une falaise se distingue du sol franchissable
      const top = dioramaGroundColor(tile({ biome: b, biomeWeights: one, isCliff: true, walkable: false }));
      expect(lum(top)).toBeLessThan(lum(dioramaGroundColor(tile({ biome: b, biomeWeights: one, roomId: 0 }))) * 0.8);
    }
  });
});
