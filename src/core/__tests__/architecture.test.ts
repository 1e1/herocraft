/**
 * Jalon H5 — générateur d'architecture v1 ([SPEC-DRS-003]). Témoins des critères A1 à A10.
 *
 * Graines : s0…s199 (mode terrasses, défaut) et s0…s49 pour chaque cataclysme forcé ; s0…s49 en mode
 * organique pour A1. Les mesures viennent de l'oracle `dressing/architecture/audit.ts`, qui ne lit que
 * la carte, ses poses et le manifeste du kit.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { MapGenerator } from '../generator/map-generator';
import { BuildingSystem, OBJECTIVE_STRUCTURE } from '../construction/building-system';
import { NavigationAnalyzer } from '../navigation/clearance';
import { NavSkeletonBuilder } from '../navigation/nav-skeleton';
import { ReachabilityGuard } from '../navigation/reachability';
import { DressingGuard } from '../dressing';
import { KIT_MAX_SOURCE_MESHES, KIT_TRIANGLE_BUDGET, kitSourceMeshCount, kitTriangleCount } from '../dressing/kit';
import {
  OLD_THEMED_PROPS,
  STRONG_THEME_POIS,
  anchorsInRoom,
  def,
  enclosureCoverage,
  gateChecks,
  hasEnclosure,
  isWallPiece,
  occlusionViolations,
  oldPropsInRoom,
  orphanSockets,
  propClustering,
  reservedViolations,
  tallSouthViolations,
  wallChains
} from '../dressing/architecture/audit';
import { blockedCells, footprintCells, haloCells } from '../dressing';
import type { Placement } from '../dressing/types';
import { GeneratedMap, MAP_CONFIG, MapGenOptions, RoomPOIType } from '../types';

vi.setConfig({ testTimeout: 300_000 });

const W = MAP_CONFIG.WIDTH;
const H = MAP_CONFIG.HEIGHT;
const SEEDS = Array.from({ length: 200 }, (_, i) => `s${i}`);
const CATACLYSMS = ['CRATER', 'VOLCANO', 'RIFT', 'NONE'] as const;

interface Case { label: string; opts: MapGenOptions; map: GeneratedMap; bare: GeneratedMap }
let defaultCases: Case[] = [];
let allCases: Case[] = [];
/** Rend la main à la boucle d'événements (le fil de vitest doit pouvoir répondre pendant les longues boucles). */
const breathe = () => new Promise(r => setTimeout(r, 0));
/** s0…s199, mode terrasses (défaut). */
const defaults = () => defaultCases;
/** Plus s0…s49 × 4 cataclysmes forcés. */
const all = () => allCases;

beforeAll(async () => {
  const specs: [string, MapGenOptions][] = [
    ...SEEDS.map(seed => [seed, { seed }] as [string, MapGenOptions]),
    ...CATACLYSMS.flatMap(cataclysm => SEEDS.slice(0, 50).map(seed => [`${seed} ${cataclysm}`, { seed, cataclysm }] as [string, MapGenOptions]))
  ];
  for (const [label, opts] of specs) {
    allCases.push({ label, opts, map: MapGenerator.generate(opts), bare: MapGenerator.generate({ ...opts, architecture: false }) });
    await breathe();
  }
  defaultCases = allCases.slice(0, SEEDS.length);
}, 600_000);

const ENCLOSED: RoomPOIType[] = ['ROOM_MONSTER_LAIR', 'ROOM_TREASURE_VAULT', 'ROOM_ANCIENT_SANCTUARY', 'ROOM_WORKSHOP_CAMP'];
const dressed = (level?: string) => level === 'full' || level === 'reduced';

/**
 * Atteignabilité depuis le spawn : objectif, ancre de chaque sortie, chaque salle (ancres 2×2) ; garde
 * muette ; NAV-10. Le bâtiment d'objectif doit rester constructible s'il l'est sur la carte nue `bare`
 * (sur ≈ 9 % des graines il ne l'est déjà pas avant tout habillage, pour des raisons de terrain).
 */
function solutionBreaks(m: GeneratedMap, bare?: GeneratedMap): string[] {
  const dist = NavSkeletonBuilder.distances(m.tiles.map(r => r.map(t => t.clearance)), m.heroSpawn);
  const ok = (x: number, y: number) => dist[y * W + x] >= 0;
  const out: string[] = [];
  if (!ReachabilityGuard.objectiveApproaches(m.objective).some(g => ok(g.x, g.y))) out.push('objectif');
  m.exits.forEach(e => { if (!ok(e.anchor.x, e.anchor.y)) out.push(`sortie ${e.direction}`); });
  m.rooms.forEach(r => { if (!r.cells.some(c => c.x <= W - 2 && c.y <= H - 2 && ok(c.x, c.y))) out.push(`salle ${r.id}`); });
  if (DressingGuard.audit(m).length > 0) out.push('audit');
  if (m.navRepairs.afterDressing.length > 0) out.push('afterDressing');
  const structure = OBJECTIVE_STRUCTURE[m.objective.type];
  const buildable = (x: GeneratedMap) => BuildingSystem.canBuild(structure, x.objective.x, x.objective.y, x).valid;
  if ((!bare || buildable(bare)) && !buildable(m)) out.push('objectif non constructible');
  if (reservedViolations(m).length > 0) out.push('NAV-10');
  return out;
}

/** Empreinte stable d'une carte (SHA-256 du JSON hors durée de génération, 16 premiers chiffres hexadécimaux). */
async function mapHash(m: GeneratedMap): Promise<string> {
  const { generationDurationMs, ...rest } = m;
  void generationDurationMs;
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(rest)));
  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 16);
}

/** Empreintes calculées sur la branche `habillage/integration` (44eb2f5), AVANT le générateur d'architecture. */
const BASELINE_HASHES: Record<string, [MapGenOptions, string]> = {
  s0: [{ seed: 's0' }, '903459ebf213bdba'],
  s1: [{ seed: 's1' }, '0db014b0d6b15be0'],
  s2: [{ seed: 's2' }, '083465402175075a'],
  s3: [{ seed: 's3' }, '52419d06bc37fd4b'],
  s7: [{ seed: 's7' }, 'bc5aea0915993ae9'],
  s10: [{ seed: 's10' }, 'fb23cf8fcbc30ff7'],
  s21: [{ seed: 's21' }, 'b8ecb5fcebb190e6'],
  s42: [{ seed: 's42' }, '8bd02e9f973ecd76'],
  's5 CRATER': [{ seed: 's5', cataclysm: 'CRATER' }, '2a32b9e3e7da3ab9'],
  's5 VOLCANO': [{ seed: 's5', cataclysm: 'VOLCANO' }, '73e98cb38449d839'],
  's5 RIFT': [{ seed: 's5', cataclysm: 'RIFT' }, 'a75f6f861e60f545'],
  's3 organique': [{ seed: 's3', terraceMode: false }, '52419d06bc37fd4b']
};

// ---------------------------------------------------------------------------------------------

describe('A1 — solution intacte', () => {
  it('s0…s199 et s0…s49 × 4 cataclysmes : objectif, sorties, salles, audit vide, objectif constructible, NAV-10', async () => {
    const broken: string[] = [];
    for (const c of all()) {
      broken.push(...solutionBreaks(c.map, c.bare).map(b => `${c.label}: ${b}`));
      await breathe();
    }
    expect(broken).toEqual([]);
  });

  it('réglages extrêmes des curseurs (3 réglages × s0…s29) : l’habillage ne casse rien', async () => {
    const extremes: MapGenOptions[] = [
      { waterLevel: 0.38, roughness: 1.8, treeDensity: 0.25 },
      { waterLevel: 0.12, roughness: 1.8, treeDensity: 0.25, thermalErosionPasses: 0, hydraulicDroplets: 0 },
      { waterLevel: 0.38, roughness: 0.5, treeDensity: 0.25, activeBiomes: ['FOREST'] }
    ];
    const broken: string[] = [];
    for (const opts of extremes) {
      for (const seed of SEEDS.slice(0, 30)) {
        await breathe();
        const m = MapGenerator.generate({ ...opts, seed });
        const bare = MapGenerator.generate({ ...opts, seed, architecture: false });
        broken.push(...solutionBreaks(m, bare).map(b => `${seed} ${JSON.stringify(opts)}: ${b}`));
      }
    }
    expect(broken).toEqual([]);
  });

  it('mode organique (s0…s49) : le générateur tourne et ne casse rien', async () => {
    const broken: string[] = [];
    let poses = 0;
    for (const seed of SEEDS.slice(0, 50)) {
      await breathe();
      const m = MapGenerator.generate({ seed, terraceMode: false });
      poses += m.placements.length;
      broken.push(...solutionBreaks(m, MapGenerator.generate({ seed, terraceMode: false, architecture: false })).map(b => `${seed}: ${b}`));
    }
    expect(broken).toEqual([]);
    expect(poses).toBeGreaterThan(0);
  });
});

describe('A2 — couverture (terrasses, s0…s199)', () => {
  it('chaque salle porte un niveau ; salles à thème fort habillées ≥ 85 %, complètes ≥ 50 %', () => {
    const rooms = defaults().flatMap(c => c.map.rooms);
    expect(rooms.every(r => r.dressing === 'full' || r.dressing === 'reduced' || r.dressing === 'bare')).toBe(true);
    const strong = rooms.filter(r => (STRONG_THEME_POIS as readonly string[]).includes(r.poi));
    const rate = (f: (l?: string) => boolean) => strong.filter(r => f(r.dressing)).length / strong.length;
    const byTheme = Object.fromEntries(STRONG_THEME_POIS.map(poi => {
      const rs = rooms.filter(r => r.poi === poi);
      return [poi, { full: rs.filter(r => r.dressing === 'full').length, reduced: rs.filter(r => r.dressing === 'reduced').length, n: rs.length }];
    }));
    console.log('A2', JSON.stringify(byTheme));
    expect(rate(dressed)).toBeGreaterThanOrEqual(0.85);
    expect(rate(l => l === 'full')).toBeGreaterThanOrEqual(0.5);
  });

  it('au moins 20 poses par carte en moyenne', () => {
    const mean = defaults().reduce((s, c) => s + c.map.placements.length, 0) / SEEDS.length;
    console.log('A2 poses/carte', mean.toFixed(1));
    expect(mean).toBeGreaterThanOrEqual(20);
  });
});

describe('A3 — composition', () => {
  it('chaque salle habillée a au moins une ancre dans la salle ; toute pose porte sa salle', () => {
    const missing = all().flatMap(c => c.map.rooms.filter(r => dressed(r.dressing) && anchorsInRoom(c.map, r) === 0).map(r => `${c.label} salle ${r.id} ${r.poi}`));
    expect(missing).toEqual([]);
    expect(all().every(c => c.map.placements.every(p => p.roomId !== undefined))).toBe(true);
  });

  it('chaînes de mur : longueur moyenne ≥ 3 tuiles', () => {
    const chains = defaults().flatMap(c => wallChains(c.map));
    expect(chains.length).toBeGreaterThan(0);
    const mean = chains.reduce((s, ch) => s + ch.tiles, 0) / chains.length;
    console.log('A3 chaînes', chains.length, 'longueur moyenne', mean.toFixed(2));
    expect(mean).toBeGreaterThanOrEqual(3);
  });

  it('salle complète d’un thème à enceinte : l’enceinte couvre ≥ 50 % de la couronne non réservée', () => {
    const low = all().flatMap(c => c.map.rooms
      .filter(r => r.dressing === 'full' && ENCLOSED.includes(r.poi))
      .map(r => ({ label: `${c.label} salle ${r.id}`, cov: enclosureCoverage(c.map, r), enclosed: hasEnclosure(c.map, r) }))
      .filter(x => !x.enclosed || x.cov < 0.5));
    expect(low).toEqual([]);
  });

  it('salle réduite ou thème sans enceinte : aucune pièce de mur', () => {
    const bad = all().flatMap(c => c.map.rooms
      .filter(r => r.dressing !== 'full' || !ENCLOSED.includes(r.poi))
      .filter(r => hasEnclosure(c.map, r)).map(r => `${c.label} salle ${r.id} ${r.poi} ${r.dressing}`));
    expect(bad).toEqual([]);
  });

  it('≥ 60 % des props bloquants touchent un mur, une ancre ou un autre prop', () => {
    const t = defaults().map(c => propClustering(c.map)).reduce((a, b) => ({ blocking: a.blocking + b.blocking, touching: a.touching + b.touching }));
    console.log('A3 amas', t);
    expect(t.blocking).toBeGreaterThan(0);
    expect(t.touching / t.blocking).toBeGreaterThanOrEqual(0.6);
  });
});

describe('A4 — raccords (OBJ-2, OBJ-3)', () => {
  it('zéro socket orphelin sur toutes les graines', () => {
    const orphans = all().flatMap(c => orphanSockets(c.map).map(o => `${c.label}: ${o.pieceId} ${o.side} → (${o.x},${o.y})`));
    expect(orphans.slice(0, 20)).toEqual([]);
  });

  it('mutation : retirer tous les poteaux laisse des sockets orphelins', () => {
    let bitten = 0;
    let withPosts = 0;
    for (const c of defaults().slice(0, 50)) {
      // Il faut des poteaux ET des modules ou angles à orpheliner (une palissade en escalier n'a que des poteaux).
      const posts = c.map.placements.filter(p => def(p).tags.includes('post'));
      const others = c.map.placements.filter(p => isWallPiece(def(p)) && !def(p).tags.includes('post'));
      if (posts.length === 0 || others.length === 0) continue;
      withPosts++;
      const m = { ...c.map, placements: c.map.placements.filter(p => !def(p).tags.includes('post')) };
      if (orphanSockets(m).length > 0) bitten++;
    }
    expect(withPosts).toBeGreaterThan(0);
    expect(bitten).toBe(withPosts);
  });
});

describe('A5 — portes (NAV-9)', () => {
  it('chaque embouchure d’une salle à enceinte : ouverture ≥ 3, pas en coin, encadrée, franchissable 2×2', () => {
    const checks = all().flatMap(c => gateChecks(c.map).map(g => ({ label: c.label, ...g })));
    const applicable = checks.filter(g => g.crossingWithoutDressing);
    console.log('A5 portes', checks.length, 'applicables', applicable.length);
    expect(applicable.length).toBeGreaterThan(100);
    expect(checks.filter(g => !g.ok).slice(0, 20)).toEqual([]);
  });

  it('mutation : boucher une embouchure hors moteur fait échouer A5', () => {
    let tried = 0;
    let bitten = 0;
    for (const c of defaults().slice(0, 40)) {
      const gate = gateChecks(c.map).find(g => g.crossingWithoutDressing && g.ok);
      if (!gate) continue;
      tried++;
      const m = structuredClone(c.map);
      const mouth = m.corridors.find(k => k.id === gate.corridorId)!.mouths.find(mm => mm.roomId === gate.roomId)!;
      for (const cell of mouth.cells) {
        m.placements.push({ pieceId: 'dgn.wall.half', x: cell.x, y: cell.y, rot: 0, variant: 0, roomId: gate.roomId });
        for (const b of blockedCells(def({ pieceId: 'dgn.wall.half' }), { pieceId: 'dgn.wall.half', x: cell.x, y: cell.y, rot: 0, variant: 0 })) m.tiles[b.y][b.x].walkable = false;
      }
      const cl = NavigationAnalyzer.computeClearanceField(m.tiles.map(r => r.map(t => t.walkable)));
      for (const t of m.tiles.flat()) t.clearance = cl[t.y][t.x];
      const after = gateChecks(m).find(g => g.roomId === gate.roomId && g.corridorId === gate.corridorId)!;
      if (!after.ok || solutionBreaks(m, c.map).length > 0) bitten++;
    }
    expect(tried).toBeGreaterThan(10);
    expect(bitten).toBe(tried);
  });
});

describe('A6 — hauteurs (VIS-1)', () => {
  it('aucune pièce de mur `.tall` au sud du centre de sa salle', () => {
    expect(all().flatMap(c => tallSouthViolations(c.map).map(p => `${c.label}: ${p.pieceId} (${p.x},${p.y})`))).toEqual([]);
  });

  it('aucune pièce de plus de 1,2 n’a de tuile protégée dans son ombre de caméra', () => {
    expect(all().flatMap(c => occlusionViolations(c.map).map(p => `${c.label}: ${p.pieceId} (${p.x},${p.y})`))).toEqual([]);
  });

  it('des pièces hautes sont réellement posées (variantes `.tall` et ancres hautes)', () => {
    const ids = defaults().flatMap(c => c.map.placements.map(p => def(p)));
    expect(ids.some(d => d.tags.includes('tall') && isWallPiece(d))).toBe(true);
    expect(ids.some(d => d.tags.includes('anchor') && d.height > 1.2)).toBe(true);
  });
});

describe('A7 — budget (VIS-2)', () => {
  it('chaque carte : ≤ 35 maillages sources et ≤ 85 000 triangles', () => {
    const over = all().filter(c => kitSourceMeshCount(c.map.placements) > KIT_MAX_SOURCE_MESHES || kitTriangleCount(c.map.placements) > KIT_TRIANGLE_BUDGET);
    const meshes = all().map(c => kitSourceMeshCount(c.map.placements));
    const tris = all().map(c => kitTriangleCount(c.map.placements));
    console.log('A7 maillages moy/max', (meshes.reduce((a, b) => a + b, 0) / meshes.length).toFixed(1), Math.max(...meshes),
      'triangles moy/max', Math.round(tris.reduce((a, b) => a + b, 0) / tris.length), Math.max(...tris));
    expect(over.map(c => c.label)).toEqual([]);
  });
});

describe('A8 — déterminisme (DET-1)', () => {
  it('deux générations de la même graine : mêmes poses, mêmes tuiles', async () => {
    for (const seed of SEEDS.slice(0, 20)) {
      await breathe();
      const a = MapGenerator.generate({ seed });
      const b = MapGenerator.generate({ seed });
      expect(b.placements, seed).toEqual(a.placements);
      expect(b.tiles, seed).toEqual(a.tiles);
      expect(b.rooms.map(r => r.dressing), seed).toEqual(a.rooms.map(r => r.dressing));
    }
  });

  it('désactiver l’habillage d’une salle laisse les poses des autres salles identiques (sauf voisines par occupation)', async () => {
    let compared = 0;
    const coupled: string[] = [];
    const diffs: string[] = [];
    for (const c of defaults().slice(0, 30)) {
      for (const room of c.map.rooms.filter(r => dressed(r.dressing))) {
        await breathe();
        const m = MapGenerator.generate({ seed: c.opts.seed, architectureSkipRooms: [room.id] });
        expect(m.placements.some(p => p.roomId === room.id), `${c.label} salle ${room.id}`).toBe(false);
        // Tuiles occupées par la salle désactivée (empreintes et liserés) dans la carte de référence.
        const taken = new Set<number>();
        for (const p of c.map.placements.filter(p => p.roomId === room.id)) {
          for (const t of [...footprintCells(def(p), p), ...haloCells(def(p), p, W, H)]) taken.add(t.y * W + t.x);
        }
        // Une salle « voisine par occupation » a une pose (dans l'une ou l'autre carte) à ≤ 2 tuiles de ces tuiles :
        // couronnes partagées entre salles disjointes, seul couplage admis par DET-1.
        const near = (p: Placement) => footprintCells(def(p), p).some(t => {
          for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (taken.has((t.y + dy) * W + t.x + dx)) return true;
          return false;
        });
        for (const other of c.map.rooms.filter(r => r.id !== room.id)) {
          compared++;
          const a = c.map.placements.filter(p => p.roomId === other.id);
          const b = m.placements.filter(p => p.roomId === other.id);
          if (JSON.stringify(a) === JSON.stringify(b)) continue;
          if ([...a, ...b].some(near)) coupled.push(`${c.label} sans salle ${room.id} → salle ${other.id}`);
          else diffs.push(`${c.label} sans salle ${room.id} → salle ${other.id}`);
        }
      }
    }
    console.log('A8 salles comparées', compared, 'couplées par occupation', coupled.length, coupled.join(' ; '));
    expect(compared).toBeGreaterThan(300);
    expect(diffs).toEqual([]);
    expect(coupled.length / compared).toBeLessThan(0.02);
  });
});

describe('A9 — anciens props', () => {
  it('salle habillée : plus aucun ancien prop thématique ; foyer de l’objectif présent', () => {
    const left = all().flatMap(c => c.map.rooms.filter(r => dressed(r.dressing)).flatMap(r => oldPropsInRoom(c.map, r).map(p => `${c.label} salle ${r.id}: ${p}`)));
    expect(left).toEqual([]);
    const noFire = all().filter(c => c.map.tiles[c.map.objective.y + 1][c.map.objective.x + 1].prop !== 'CAMP_FIRE_SITE').map(c => c.label);
    expect(noFire).toEqual([]);
  });

  it('salle nue : ses anciens props POI sont restés en place', () => {
    const lost: string[] = [];
    for (const c of all()) {
      const bare = c.bare;
      for (const r of c.map.rooms.filter(rr => rr.dressing === 'bare')) {
        const before = oldPropsInRoom(bare, bare.rooms[r.id]).length;
        if (before > 0 && oldPropsInRoom(c.map, r).length === 0) lost.push(`${c.label} salle ${r.id}`);
      }
    }
    expect(lost).toEqual([]);
  });

  it('architecture: false → carte identique à celle d’avant H5 (empreintes)', async () => {
    for (const [label, [opts, hash]] of Object.entries(BASELINE_HASHES)) {
      const m = MapGenerator.generate({ ...opts, architecture: false });
      expect(m.placements, label).toEqual([]);
      expect(m.rooms.every(r => r.dressing === undefined), label).toBe(true);
      expect(await mapHash(m), label).toBe(hash);
    }
  });

  it('les anciens props listés existent bien dans les cartes nues (le témoin mord)', () => {
    const bare = MapGenerator.generate({ seed: 's0', architecture: false });
    expect(bare.rooms.some(r => oldPropsInRoom(bare, r).length > 0)).toBe(true);
    expect(OLD_THEMED_PROPS).toContain('TREASURE_CHEST');
  });
});

describe('A10 — coût', () => {
  it('mesure la génération complète avec habillage (s0…s199) : moyenne et p95', () => {
    const t = defaults().map(c => c.map.generationDurationMs).sort((a, b) => a - b);
    const mean = t.reduce((a, b) => a + b, 0) / t.length;
    const p95 = t[Math.floor(t.length * 0.95)];
    console.log(`A10 génération : moyenne ${mean.toFixed(1)} ms, p95 ${p95.toFixed(1)} ms`);
    // Garde-fou large (la cible indicative de 40 ms est rapportée par la sonde, pas imposée ici).
    expect(mean).toBeLessThan(250);
  });
});
