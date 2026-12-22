/**
 * Jalon H5 — le moteur de pose ([SPEC-DRS-002]) sous l'habilleur aléatoire, avec le catalogue réel `KIT_PIECES`.
 *
 * 150 tentatives seedées par carte, s0…s49 en terrasses et s0…s19 en organique : aucune carte cassée,
 * garde muette, poses réelles, et chaque pièce du catalogue posable au moins une fois (terrasses).
 */
import { describe, expect, it, vi } from 'vitest';
import { breathe } from './breathe';
import { MapGenerator } from '../generator/map-generator';
import { NavSkeletonBuilder } from '../navigation/nav-skeleton';
import { ReachabilityGuard } from '../navigation/reachability';
import { DressingGuard, DressingSession, footprintCells } from '../dressing';
import { KIT_PIECES } from '../dressing/kit';
import { DEFAULT_SURFACE_OPTIONS, SurfaceOptions } from '../terrain/surface';
import { GeneratedMap, MAP_CONFIG } from '../types';
import { KIT_DRESSER_ATTEMPTS, kitDraws } from './dressing-fixtures';

vi.setConfig({ testTimeout: 120_000 });

const W = MAP_CONFIG.WIDTH;
const H = MAP_CONFIG.HEIGHT;
const DEFS = new Map(KIT_PIECES.map(d => [d.id, d]));

/**
 * Pièces du catalogue qui ne peuvent structurellement pas être acceptées par l'habilleur aléatoire,
 * avec la raison. Vide à ce jour : toute pièce ajoutée au kit doit être posable, ou nommée ici.
 */
const NEVER_ACCEPTED_BY_DESIGN: Record<string, string> = {};

/** Atteignabilité spawn → objectif, sorties et salles (en ancres 2×2). */
function reach(m: GeneratedMap) {
  const dist = NavSkeletonBuilder.distances(m.tiles.map(r => r.map(t => t.clearance)), m.heroSpawn);
  const ok = (x: number, y: number) => dist[y * W + x] >= 0;
  return {
    objective: ReachabilityGuard.objectiveApproaches(m.objective, 2, m.width, m.height).some(g => ok(g.x, g.y)),
    exits: m.exits.map(e => ok(e.anchor.x, e.anchor.y)),
    rooms: m.rooms.map(r => r.cells.some(c => c.x <= W - 2 && c.y <= H - 2 && ok(c.x, c.y)))
  };
}

interface KitRun { seed: string; accepted: string[]; broken: string[] }

function dress(seed: string, surface: SurfaceOptions): KitRun {
  const bare = MapGenerator.generate({ seed, terraceMode: surface.terraceMode, terraceSteps: surface.terraceSteps });
  const m = structuredClone(bare);
  const s = new DressingSession(m, KIT_PIECES, { surface });
  const accepted = kitDraws(seed, KIT_PIECES).filter(d => s.tryPlace(d).ok).map(d => d.pieceId);
  s.close();

  const broken: string[] = [];
  const a = reach(bare);
  const b = reach(m);
  if (a.objective && !b.objective) broken.push('objectif');
  if (a.exits.some((r, i) => r && !b.exits[i])) broken.push('sortie');
  if (a.rooms.some((r, i) => r && !b.rooms[i])) broken.push('salle');
  if (DressingGuard.audit(m).length > 0) broken.push('audit');
  for (const p of m.placements) {
    if (footprintCells(DEFS.get(p.pieceId)!, p).some(c => m.tiles[c.y][c.x].prop !== null)) broken.push(`prop sous ${p.pieceId}`);
  }
  return { seed, accepted, broken };
}

const TERRACES = Array.from({ length: 50 }, (_, i) => `s${i}`);
const ORGANIC = Array.from({ length: 20 }, (_, i) => `s${i}`);
let terraceRuns: KitRun[] | null = null;
async function dressAll(seeds: string[], surface: SurfaceOptions): Promise<KitRun[]> {
  const out: KitRun[] = [];
  for (const seed of seeds) { out.push(dress(seed, surface)); await breathe(); }
  return out;
}
const terraces = async () => (terraceRuns ??= await dressAll(TERRACES, DEFAULT_SURFACE_OPTIONS));

describe('H5-M3 — kit réel sous l’habilleur aléatoire', () => {
  it(`terrasses (s0…s49, ${KIT_DRESSER_ATTEMPTS} tentatives) : aucune carte cassée, audit vide`, async () => {
    expect(KIT_PIECES.length).toBeGreaterThan(0);
    expect((await terraces()).flatMap(r => r.broken.map(b => `${r.seed}: ${b}`))).toEqual([]);
  });

  it('terrasses : au moins 30 poses acceptées pour 150 tentatives par carte en moyenne (seuil au prorata des tentatives)', async () => {
    const mean = (await terraces()).reduce((s, r) => s + r.accepted.length, 0) / TERRACES.length;
    // Seuil d'origine 30 / 150 (54×30) ; les tentatives suivent la surface du plateau, le seuil aussi.
    expect(mean).toBeGreaterThanOrEqual((30 * KIT_DRESSER_ATTEMPTS) / 150);
  });

  it('terrasses : chaque pièce du catalogue est acceptée au moins une fois (exceptions nommées)', async () => {
    const seen = new Set((await terraces()).flatMap(r => r.accepted));
    const never = KIT_PIECES.map(p => p.id).filter(id => !seen.has(id) && !(id in NEVER_ACCEPTED_BY_DESIGN));
    expect(never).toEqual([]);
    // Une exception qui n'existe plus dans le kit ne doit pas traîner.
    expect(Object.keys(NEVER_ACCEPTED_BY_DESIGN).filter(id => !DEFS.has(id))).toEqual([]);
  });

  it('organique (s0…s19) : aucune carte cassée, audit vide', async () => {
    const organic: SurfaceOptions = { terraceMode: false, terraceSteps: DEFAULT_SURFACE_OPTIONS.terraceSteps };
    const runs = await dressAll(ORGANIC, organic);
    expect(runs.flatMap(r => r.broken.map(b => `${r.seed}: ${b}`))).toEqual([]);
    expect(runs.some(r => r.accepted.length > 0)).toBe(true);
  });
});
