/**
 * [SPEC-MAP-001] Préréglages de plateau (`generator/board.ts`). Le défaut est `large` (72×40) ; ces témoins
 * garantissent que chaque préréglage agrandi se génère et garde la solution, sur 30 graines.
 */
import { describe, expect, it } from 'vitest';
import { MapGenerator } from '../generator/map-generator';
import { BOARD_PRESETS, BoardPresetName, DEFAULT_BOARD, boardConnections, resolveBoard } from '../generator/board';
import { NavSkeletonBuilder } from '../navigation/nav-skeleton';
import { ReachabilityGuard } from '../navigation/reachability';
import { DressingGuard } from '../dressing';
import { orphanSockets } from '../dressing/architecture/audit';
import { GeneratedMap, MAP_CONFIG } from '../types';

const SEEDS = Array.from({ length: 30 }, (_, i) => `s${i}`);
const ENLARGED: BoardPresetName[] = ['large', 'carre', 'grandCarre'];
const breathe = () => new Promise(r => setTimeout(r, 0));

/** Objectif, sorties et salles atteignables depuis le spawn ; garde muette après habillage. */
function solutionBreaks(m: GeneratedMap): string[] {
  const W = m.width;
  const H = m.height;
  const dist = NavSkeletonBuilder.distances(m.tiles.map(r => r.map(t => t.clearance)), m.heroSpawn);
  const ok = (x: number, y: number) => dist[y * W + x] >= 0;
  const out: string[] = [];
  if (!ReachabilityGuard.objectiveApproaches(m.objective, 2, W, H).some(g => ok(g.x, g.y))) out.push('objectif');
  m.exits.forEach(e => { if (!ok(e.anchor.x, e.anchor.y)) out.push(`sortie ${e.direction}`); });
  m.rooms.forEach(r => { if (!r.cells.some(c => c.x <= W - 2 && c.y <= H - 2 && ok(c.x, c.y))) out.push(`salle ${r.id}`); });
  if (DressingGuard.audit(m).length > 0) out.push('audit');
  if (m.navRepairs.afterDressing.length > 0) out.push('afterDressing');
  return out;
}

describe('[SPEC-MAP-001] préréglages de plateau', () => {
  it('le préréglage par défaut est `large` : 72×40 à 6 salles et 8 couloirs, aligné sur MAP_CONFIG', () => {
    expect(DEFAULT_BOARD).toBe('large');
    const b = resolveBoard({});
    expect([b.width, b.height]).toEqual([72, 40]);
    expect([b.width, b.height]).toEqual([MAP_CONFIG.WIDTH, MAP_CONFIG.HEIGHT]);
    expect(b.roomCols * b.roomRows).toBe(6);
    expect(boardConnections(b)).toHaveLength(8);
    const m = MapGenerator.generate({ seed: 's1', architecture: false });
    const n = MapGenerator.generate({ seed: 's1', architecture: false, board: 'large' });
    expect(n.tiles).toEqual(m.tiles);
    const old = MapGenerator.generate({ seed: 's1', architecture: false, board: 'actuel' });
    expect([old.width, old.height]).toEqual([54, 30]);
  });

  it('les dimensions explicites priment sur le préréglage ; un plateau trop petit est refusé', () => {
    const m = MapGenerator.generate({ seed: 's2', architecture: false, width: 60, height: 34 });
    expect([m.width, m.height, m.tiles.length, m.tiles[0].length]).toEqual([60, 34, 34, 60]);
    expect(() => resolveBoard({ width: 10, height: 30 })).toThrow();
  });

  it('la grille 3×3 relie chaque salle : 6 horizontaux, 6 verticaux, 2 diagonales', () => {
    const c = boardConnections(BOARD_PRESETS.carre);
    expect(c).toHaveLength(14);
    const seen = new Set(c.flatMap(k => [k.from, k.to]));
    expect(seen.size).toBe(9);
  });

  it.each(ENLARGED)('%s : 30 graines générées, dimensions du préréglage, solution intacte, aucun socket orphelin', async name => {
    const preset = BOARD_PRESETS[name];
    const bad: string[] = [];
    for (const seed of SEEDS) {
      const m = MapGenerator.generate({ seed, board: name });
      if (m.width !== preset.width || m.height !== preset.height || m.tiles.length !== preset.height || m.tiles[0].length !== preset.width) bad.push(`${seed} dimensions`);
      if (m.rooms.length !== preset.roomCols * preset.roomRows) bad.push(`${seed} ${m.rooms.length} salles`);
      for (const b of solutionBreaks(m)) bad.push(`${seed} ${b}`);
      if (orphanSockets(m).length > 0) bad.push(`${seed} sockets orphelins`);
      if (m.placements.length === 0) bad.push(`${seed} aucune pose`);
      await breathe();
    }
    expect(bad).toEqual([]);
  });

  it.each(['carre', 'grandCarre'] as const)('%s : objectif dans la salle centrale, sorties au milieu des bords est et ouest', async name => {
    const preset = BOARD_PRESETS[name];
    for (const seed of SEEDS.slice(0, 10)) {
      const m = MapGenerator.generate({ seed, board: name, architecture: false });
      const center = m.rooms[4];
      expect(center.poi, seed).toBe('ROOM_WORKSHOP_CAMP');
      expect([m.objective.x + 1, m.objective.y + 1], seed).toEqual([center.centerX, center.centerY]);
      for (const e of m.exits) expect(Math.abs(e.anchor.y - (preset.height - 2) / 2), `${seed} ${e.direction}`).toBeLessThanOrEqual(preset.height / 4);
      await breathe();
    }
  });

  it('les préréglages agrandis sont déterministes', async () => {
    for (const name of ENLARGED) {
      const a = MapGenerator.generate({ seed: 'det', board: name });
      await breathe();
      const b = MapGenerator.generate({ seed: 'det', board: name });
      await breathe();
      expect(b.tiles, name).toEqual(a.tiles);
      expect(b.placements, name).toEqual(a.placements);
    }
  });
});
