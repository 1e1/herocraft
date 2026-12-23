/**
 * Finitions du rendu par défaut (22/12/2026, rapport tools/probes/reports/rendu-finitions) : témoins purs.
 * - le nouveau rendu est le défaut ; l'ancien reste un mode ;
 * - limites de terrain travaillées : la limite praticable / falaise dessinée ne s'écarte pas de plus d'un tiers de
 *   tuile des tuiles réelles, et le centre de chaque tuile est dessiné dans sa nature ;
 * - chemins sur l'axe du squelette (dans le masque protégé), points clés arrondis ;
 * - héros : une seule hauteur, allures et ombre proportionnelles.
 */
import { describe, expect, it } from 'vitest';
import { MapGenerator } from '../../core/generator/map-generator';
import { RESERVED } from '../../core/navigation/nav-skeleton';
import { GAITS, GAITS_AT_REFERENCE, GAIT_REFERENCE_HEIGHT, HERO_DISPLAY_HEIGHT, gaitsForHeight } from '../../core/movement/gait';
import { HERO_DISPLAY_HEIGHT as HERO_H_CHARACTER } from '../hero-character';
import { HERO_DISPLAY_HEIGHT as HERO_H_CAMERA } from '../camera-follow';
import { SHADOW_LOOK } from '../board/board-shading';
import { BOARD_SHADING_MODES, DEFAULT_BOARD_SHADING, modeGround, modeReadsMaps, modeWater } from '../board/board-plugin';
import {
  GROUND_KIND, MAX_KEYS, PATH_AXIS_MAX, PATH_AXIS_STEP, SOL_LOOK, buildTilePalette, defaultSolLook, drawnGroundKind, edgePattern,
  PATH_MERGE_DISTANCE, keyShapes, packTileAlpha, pathAxes, pathAxisDistance
} from '../board/ground-sol';
import { NavSkeletonBuilder } from '../../core/navigation/nav-skeleton';

const SEEDS = ['s1', 's19', 's24'];
const maps = SEEDS.map(seed => MapGenerator.generate({ seed }));

describe('[SPEC-RND-005] rendu par défaut', () => {
  it('le défaut est l\'état complet (toon + cartes + sol net + eau) ; l\'ancien rendu reste un mode', () => {
    expect(DEFAULT_BOARD_SHADING).toBe('toon-eau');
    expect(modeReadsMaps(DEFAULT_BOARD_SHADING) && modeGround(DEFAULT_BOARD_SHADING) && modeWater(DEFAULT_BOARD_SHADING)).toBe(true);
    expect(BOARD_SHADING_MODES).toContain('actuel');
    expect(SOL_LOOK.edgeMode).toBe(4);
  });
});

describe('[SPEC-TEX-002] limites de terrain travaillées', () => {
  it('motifs dans [-1, 1], déterministes ; le grain est nul hors de ses points', () => {
    let zero = 0;
    for (let i = 0; i < 2000; i++) {
      const gx = (i * 0.371) % 70, gy = (i * 0.613) % 38;
      for (const edgeMode of [1, 2, 3, 4]) {
        const p = edgePattern(gx, gy, { ...SOL_LOOK, edgeMode });
        expect(Math.abs(p)).toBeLessThanOrEqual(1);
        expect(edgePattern(gx, gy, { ...SOL_LOOK, edgeMode })).toBe(p);
        if (edgeMode === 3 && p === 0) zero++;
      }
    }
    expect(zero).toBeGreaterThan(1000); // une cellule sur deux vide, points de rayon 0,2 cellule
  });

  it('la limite praticable / falaise dessinée reste à moins d\'un tiers de tuile des tuiles réelles ; centres justes', () => {
    const N = 6;
    let worst = 0, centers = 0;
    for (const map of maps) {
      const W = map.width, H = map.height;
      const pal = buildTilePalette(map, 'organique', undefined, false, pathAxisDistance(map, pathAxes(map)));
      const kind = (x: number, y: number) => pal[4 * (Math.min(H - 1, Math.max(0, y)) * W + Math.min(W - 1, Math.max(0, x))) + 3] & 3;
      for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
        const k0 = kind(x, y);
        if (k0 === GROUND_KIND.FLUID) continue;
        let border = false;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (kind(x + dx, y + dy) !== k0) border = true;
        if (!border) continue;
        const c = drawnGroundKind(pal, W, H, x, y);
        if (c !== null) { expect(c, `${map.seed} centre (${x}, ${y})`).toBe(k0); centers++; }
        for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
          const gx = x - 0.5 + (i + 0.5) / N, gy = y - 0.5 + (j + 0.5) / N;
          const k = drawnGroundKind(pal, W, H, gx, gy);
          if (k === null || k === k0 || (k0 !== GROUND_KIND.CLIFF && k !== GROUND_KIND.CLIFF)) continue;
          // point dessiné dans l'autre nature : distance au carré de la tuile la plus proche de cette nature
          let d = Infinity;
          for (let v = y - 2; v <= y + 2; v++) for (let u = x - 2; u <= x + 2; u++) if (kind(u, v) === k) d = Math.min(d, Math.hypot(Math.max(0, Math.abs(gx - u) - 0.5), Math.max(0, Math.abs(gy - v) - 0.5)));
          worst = Math.max(worst, d);
        }
      }
    }
    expect(centers).toBeGreaterThan(200);
    expect(worst).toBeLessThan(1 / 3);
  });
});

describe('[SPEC-TEX-002] chemins sur l\'axe du squelette, points clés arrondis', () => {
  it('chaque axe reste dans le masque protégé PATH | SPAWN (à une demi-tuile près) ; distance codée sur 6 bits', () => {
    for (const map of maps) {
      const axes = pathAxes(map);
      expect(axes.length).toBeGreaterThan(0);
      for (const a of axes) for (const p of a) {
        const x = Math.round(p.x), y = Math.round(p.y);
        let inside = false;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if ((map.reserved[y + dy]?.[x + dx] ?? 0) & (RESERVED.PATH | RESERVED.SPAWN)) inside = true;
        expect(inside, `${map.seed} (${p.x}, ${p.y})`).toBe(true);
      }
      const d = pathAxisDistance(map, axes);
      // une bande d'environ 1,5 tuile : des tuiles à 0,5 de l'axe, aucune tuile du masque à plus de 2,5 tuiles d'un axe
      expect([...d].filter(v => v <= SOL_LOOK.pathHalfWidth).length).toBeGreaterThan(20);
    }
    // retouches du 23/12/2026 : bit 2 = axe secondaire, distance sur les 5 bits hauts (pas de 1/8 tuile)
    expect(packTileAlpha(GROUND_KIND.CLIFF, 0.5)).toBe(1 | (4 << 3));
    expect(packTileAlpha(GROUND_KIND.CLIFF, 0.5, true)).toBe(1 | 4 | (4 << 3));
    expect(packTileAlpha(GROUND_KIND.FLUID, Infinity) >> 3).toBe(PATH_AXIS_MAX);
    expect(PATH_AXIS_MAX * PATH_AXIS_STEP).toBeGreaterThan(3.8);
  });

  it('règle de dessin : itinéraire principal franc, salles en chemin secondaire ; chaque salle reliée par un tracé (6 graines)', () => {
    for (const seed of ['s1', 's3', 's7', 's10', 's21', 's42']) {
      const map = MapGenerator.generate({ seed });
      const axes = pathAxes(map);
      expect(axes.some(a => !a.secondary), seed).toBe(true);
      const drawn = axes.flat();
      const sk = NavSkeletonBuilder.build(map.tiles.map(r => r.map(t => t.clearance)), map);
      // chaque ancre de chaque chemin vers une salle est à moins de PATH_MERGE_DISTANCE d'un axe dessiné, l'ancre
      // d'arrivée comprise : le tracé visible mène à chaque salle (aucun chemin retiré de la navigation)
      for (const path of sk.paths.rooms) {
        expect(path.length, seed).toBeGreaterThan(0);
        for (const a of path) {
          const d = Math.min(...drawn.map(q => Math.hypot(a.x + 0.5 - q.x, a.y + 0.5 - q.y)));
          expect(d, `${seed} (${a.x}, ${a.y})`).toBeLessThanOrEqual(PATH_MERGE_DISTANCE + 0.5);
        }
      }
      // le marquage secondaire est porté par la palette
      const dist = pathAxisDistance(map, axes);
      const pal = buildTilePalette(map, 'organique', undefined, false, dist);
      let sec = 0;
      for (let i = 0; i < dist.length; i++) if (dist[i] < 0.75 && dist.secondary[i]) { sec++; expect(pal[4 * i + 3] & 4).toBe(4); }
      if (axes.some(a => a.secondary)) expect(sec, seed).toBeGreaterThan(0);
    }
  });

  it('points clés : spawn d\'abord, centré sur son empreinte 2×2 ; au plus MAX_KEYS', () => {
    for (const map of maps) {
      const k = keyShapes(map);
      expect(k.length).toBeLessThanOrEqual(MAX_KEYS);
      expect(k[0]).toEqual([map.heroSpawn.x + 0.5, map.heroSpawn.y + 0.5, 1, 1]);
    }
  });
});

describe('[SPEC-MAP-003] héros plus petit', () => {
  it('une seule hauteur (2,2), relue par le personnage et la caméra', () => {
    expect(HERO_DISPLAY_HEIGHT).toBe(2.2);
    expect(HERO_H_CHARACTER).toBe(HERO_DISPLAY_HEIGHT);
    expect(HERO_H_CAMERA).toBe(HERO_DISPLAY_HEIGHT);
  });

  it('vitesses naturelles et ombre proportionnelles à la taille ; cycles et seuils inchangés', () => {
    const k = HERO_DISPLAY_HEIGHT / GAIT_REFERENCE_HEIGHT;
    GAITS.forEach((g, i) => {
      const r = GAITS_AT_REFERENCE[i];
      expect(g.natural).toBeCloseTo(r.natural * k, 12);
      expect(g.cycle).toBe(r.cycle);
      expect(g.from).toBe(r.from);
      // foulée (vitesse × cycle) proportionnelle à la taille : le pied d'appui ne glisse pas
      expect((g.natural * g.cycle) / HERO_DISPLAY_HEIGHT).toBeCloseTo((r.natural * r.cycle) / GAIT_REFERENCE_HEIGHT, 12);
    });
    expect(gaitsForHeight(GAIT_REFERENCE_HEIGHT).map(g => g.natural)).toEqual(GAITS_AT_REFERENCE.map(g => g.natural));
    expect(SHADOW_LOOK.heroRadius).toBeCloseTo(0.6 * k, 12);
    expect(defaultSolLook().edgeKindAmp).toBeLessThan(0.1);
  });
});
