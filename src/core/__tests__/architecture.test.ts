/**
 * Jalon H5 — générateur d'architecture v1, puis v1.1 ([SPEC-DRS-003]). Témoins des critères A1 à A10 (v1) et
 * B1 à B5 (v1.1 : enceintes rectangulaires, portes à poteaux de porte, couverture, variété, budget réuni).
 *
 * Graines : s0…s199 (mode terrasses, défaut) et s0…s49 pour chaque cataclysme forcé ; s0…s49 en mode
 * organique pour A1. Les mesures viennent de l'oracle `dressing/architecture/audit.ts`, qui ne lit que
 * la carte, ses poses et le manifeste du kit.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { breathe } from './breathe';
import { MapGenerator } from '../generator/map-generator';
import { BuildingSystem, OBJECTIVE_STRUCTURE } from '../construction/building-system';
import { NavigationAnalyzer } from '../navigation/clearance';
import { NavSkeletonBuilder } from '../navigation/nav-skeleton';
import { ReachabilityGuard } from '../navigation/reachability';
import { DressingGuard, DressingSession } from '../dressing';
import { KIT_MAX_SOURCE_MESHES, KIT_TRIANGLE_BUDGET, kitSourceMeshCount, kitTriangleCount } from '../dressing/kit';
import { legacyBudget } from '../dressing/legacy-props';
import {
  OLD_THEMED_PROPS,
  STRONG_THEME_POIS,
  anchorsInRoom,
  cornerCount,
  def,
  enclosureCoverage,
  enclosureRect,
  footprintOwner,
  gateChecks,
  hasEnclosure,
  isGatePost,
  isOrdinaryPost,
  isWallPiece,
  natureInside,
  perimeterClosure,
  perimeterOpenings,
  offRectWalls,
  straightRuns,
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
import { FunctionalRoom, GeneratedMap, MAP_CONFIG, MapGenOptions, RoomPOIType } from '../types';
import { DEFAULT_SURFACE_OPTIONS, tileTopY } from '../terrain/surface';

vi.setConfig({ testTimeout: 300_000 });

const W = MAP_CONFIG.WIDTH;
const H = MAP_CONFIG.HEIGHT;
const SEEDS = Array.from({ length: 200 }, (_, i) => `s${i}`);
const CATACLYSMS = ['CRATER', 'VOLCANO', 'RIFT', 'NONE'] as const;

interface Case { label: string; opts: MapGenOptions; map: GeneratedMap; bare: GeneratedMap }
let defaultCases: Case[] = [];
let allCases: Case[] = [];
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
/** Nature de l'enceinte de la variante tirée pour la salle (compte rendu du générateur). */
const enclosureKind = (m: GeneratedMap, roomId: number) => m.architecture!.rooms.find(r => r.id === roomId)!.enclosure;
const variantOf = (m: GeneratedMap, roomId: number) => m.architecture!.rooms.find(r => r.id === roomId)!.variant;
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

/**
 * Atteignabilité depuis le spawn : objectif, ancre de chaque sortie, chaque salle (ancres 2×2) ; garde
 * muette ; NAV-10. Le bâtiment d'objectif doit rester constructible s'il l'est sur la carte nue `bare`
 * (sur ≈ 9 % des graines il ne l'est déjà pas avant tout habillage, pour des raisons de terrain).
 */
function solutionBreaks(m: GeneratedMap, bare?: GeneratedMap): string[] {
  const dist = NavSkeletonBuilder.distances(m.tiles.map(r => r.map(t => t.clearance)), m.heroSpawn);
  const ok = (x: number, y: number) => dist[y * W + x] >= 0;
  const out: string[] = [];
  if (!ReachabilityGuard.objectiveApproaches(m.objective, 2, m.width, m.height).some(g => ok(g.x, g.y))) out.push('objectif');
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
  // v1.2 puis plateau 72×40 : seul le numéro de version changeait (3 → 4 → 5) ; il reste ramené à 3. L'hydrologie
  // (`GEN_VERSION` 6) change la carte nue elle-même : les empreintes ont été refigées.
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify({ ...rest, genVersion: 3 })));
  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 16);
}

/**
 * Empreintes des cartes nues (`architecture: false`) : l'option garde la carte d'avant l'habillage. Calculées à
 * GEN_VERSION 3 avant le générateur d'architecture v1.1, puis refigées à GEN_VERSION 6 (hydrologie, jalon A1) et 8 (lacs de forme naturelle), qui
 * change aussi la carte nue.
 */
const BASELINE_HASHES: Record<string, [MapGenOptions, string]> = {
  s0: [{ seed: 's0' }, '6a37ce5068e418c7'],
  s1: [{ seed: 's1' }, 'e6d9e33a2a78bb23'],
  s2: [{ seed: 's2' }, '3ca902ff343eb3a0'],
  s3: [{ seed: 's3' }, '2d01ffb8a2912e98'],
  s7: [{ seed: 's7' }, 'e2b5c965dc386a28'],
  s10: [{ seed: 's10' }, '1203a3313fc9bbcd'],
  s21: [{ seed: 's21' }, '650d9ca823e9235c'],
  s42: [{ seed: 's42' }, '5483c522d45b08e8'],
  's5 CRATER': [{ seed: 's5', cataclysm: 'CRATER' }, 'bffbe0ff6a4dc3d4'],
  's5 VOLCANO': [{ seed: 's5', cataclysm: 'VOLCANO' }, 'c89c1aa6cc63f038'],
  's5 RIFT': [{ seed: 's5', cataclysm: 'RIFT' }, '7004a76ac4b00556'],
  's3 organique': [{ seed: 's3', terraceMode: false }, '2d01ffb8a2912e98']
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

  // v1.1 : l'enceinte dépend de la variante tirée (camp ouvert, colonnade, cercle de stèles n'en ont pas) ; la
  // couverture se mesure sur la ligne d'enceinte (pourtour du rectangle), plus sur la couronne elliptique.
  it('salle complète à enceinte complète : l’enceinte couvre ≥ 50 % de la ligne couvrable ; partielle : des murs', () => {
    const low = all().flatMap(c => c.map.rooms
      .filter(r => r.dressing === 'full' && enclosureKind(c.map, r.id) !== 'none')
      .map(r => ({ label: `${c.label} salle ${r.id} ${enclosureKind(c.map, r.id)}`, cov: enclosureCoverage(c.map, r), enclosed: hasEnclosure(c.map, r), kind: enclosureKind(c.map, r.id) }))
      .filter(x => !x.enclosed || (x.kind === 'complete' && x.cov < 0.5)));
    expect(low).toEqual([]);
    expect(all().some(c => c.map.rooms.some(r => r.dressing === 'full' && ENCLOSED.includes(r.poi) && enclosureKind(c.map, r.id) === 'complete'))).toBe(true);
  });

  it('salle réduite ou variante sans enceinte : aucune pièce de mur', () => {
    const bad = all().flatMap(c => c.map.rooms
      .filter(r => r.dressing !== 'full' || enclosureKind(c.map, r.id) === 'none')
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

type Attempt = { key: string; verdict: string };
/** Refus de revalidation globale du moteur (`[SPEC-DRS-002]`), évalués sur toute la carte. */
const NAV_REASONS = new Set(['pocket', 'unreachable', 'detour']);
/**
 * DET-1 : vrai si les tentatives de deux générations d'une même salle sont identiques (pose et verdict) jusqu'à
 * une même pose proposée dont les verdicts diffèrent, l'un étant un refus de revalidation globale.
 */
function navigationCoupled(a: Attempt[] = [], b: Attempt[] = []): boolean {
  let i = 0;
  while (i < a.length && i < b.length && a[i].key === b[i].key && a[i].verdict === b[i].verdict) i++;
  if (i >= a.length || i >= b.length || a[i].key !== b[i].key) return false;
  return NAV_REASONS.has(a[i].verdict) || NAV_REASONS.has(b[i].verdict);
}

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

  /**
   * DET-1 — désactiver une salle ne change les poses d'une autre que par deux couplages physiques :
   * - occupation : une pose de l'autre salle (dans l'une ou l'autre carte) à ≤ 2 tuiles des empreintes et liserés de
   *   la salle désactivée (couronnes partagées entre salles disjointes) ; ou bien une tuile de ces empreintes et
   *   liserés dans la boîte d'énumération de l'autre salle (rectangle d'enceinte étendu de 4 rangées au nord,
   *   `RoomContext.box`) : la case n'y est plus libre, la liste des candidats change de longueur, et avec elle les
   *   tirages de bruit qui la trient (ajouté à `GEN_VERSION` 6 : s14 sur 54×30, l'avant-poste (salle 3) énumère
   *   jusqu'à y = 12 et y voit deux lanternes du village (salle 0) en (8, 16) et (10, 17)) ;
   * - navigation : les tentatives de l'autre salle sont identiques (pose proposée et verdict) jusqu'à une même pose
   *   proposée dans les deux cartes qui reçoit un verdict différent, l'un des deux étant un refus de revalidation
   *   globale (`pocket`, `unreachable`, `detour`). Les poses de la salle désactivée ont changé la connectivité de
   *   la carte (NAV-1, NAV-6, NAV-7 portent sur toute la carte) ; la suite de la salle diverge ensuite sur sa
   *   propre sous-graine (une rotation est tirée par tentative). Cas type, s14 sur 72×40 : bannière, caisse et
   *   tonneau de l'avant-poste (salle 3, x = 9, y = 35…37) ferment la bande sud ; la colonne (34, 33) de la
   *   colonnade (salle 4) l'aurait alors isolée (101 ancres > 8 tolérées) : refus `pocket`.
   * Toute autre différence fait échouer le témoin.
   */
  async function det1(board: MapGenOptions['board'], seeds: string[]) {
    const proto = DressingSession.prototype;
    const original = proto.tryPlace;
    /** Génère en relevant, par salle, chaque tentative de pose et le verdict du moteur. */
    const recorded = (opts: MapGenOptions) => {
      const byRoom = new Map<number, Attempt[]>();
      proto.tryPlace = function (this: DressingSession, p: Placement) {
        const r = original.call(this, p);
        if (p.roomId !== undefined) {
          if (!byRoom.has(p.roomId)) byRoom.set(p.roomId, []);
          byRoom.get(p.roomId)!.push({ key: JSON.stringify(p), verdict: r.ok ? 'ok' : r.reason });
        }
        return r;
      };
      try { return { map: MapGenerator.generate(opts), byRoom }; } finally { proto.tryPlace = original; }
    };
    let compared = 0;
    const occupation: string[] = [];
    const navigation: string[] = [];
    const diffs: string[] = [];
    for (const seed of seeds) {
      await breathe();
      const ref = recorded({ seed, board });
      const Wb = ref.map.width;
      const Hb = ref.map.height;
      for (const room of ref.map.rooms.filter(r => dressed(r.dressing))) {
        await breathe();
        const skip = recorded({ seed, board, architectureSkipRooms: [room.id] });
        const m = skip.map;
        expect(m.placements.some(p => p.roomId === room.id), `${seed} salle ${room.id}`).toBe(false);
        // Tuiles occupées par la salle désactivée (empreintes et liserés) dans la carte de référence.
        const taken = new Set<number>();
        for (const p of ref.map.placements.filter(p => p.roomId === room.id)) {
          for (const t of [...footprintCells(def(p), p), ...haloCells(def(p), p, Wb, Hb)]) taken.add(t.y * Wb + t.x);
        }
        const near = (p: Placement) => footprintCells(def(p), p).some(t => {
          for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (taken.has((t.y + dy) * Wb + t.x + dx)) return true;
          return false;
        });
        /** Boîte d'énumération de la salle (`RoomContext.box`) : rectangle d'enceinte, plus 4 rangées au nord. */
        const inBox = (r: FunctionalRoom) => {
          const rect = enclosureRect(ref.map, r);
          return [...taken].some(k => { const x = k % Wb, y = (k - x) / Wb; return x >= rect.x0 && x <= rect.x1 && y >= Math.max(0, rect.y0 - 4) && y <= rect.y1; });
        };
        for (const other of ref.map.rooms.filter(r => r.id !== room.id)) {
          compared++;
          const a = ref.map.placements.filter(p => p.roomId === other.id);
          const b = m.placements.filter(p => p.roomId === other.id);
          if (JSON.stringify(a) === JSON.stringify(b)) continue;
          const label = `${seed} sans salle ${room.id} → salle ${other.id}`;
          if ([...a, ...b].some(near) || inBox(other)) occupation.push(label);
          else if (navigationCoupled(ref.byRoom.get(other.id), skip.byRoom.get(other.id))) navigation.push(label);
          else diffs.push(label);
        }
      }
    }
    return { compared, occupation, navigation, diffs };
  }

  it.each([
    ['72×40 (défaut)', undefined],
    ['54×30 (actuel)', 'actuel']
  ] as const)('%s : désactiver l’habillage d’une salle laisse les poses des autres salles identiques (sauf couplage par occupation ou par navigation)', async (label, board) => {
    const r = await det1(board, SEEDS.slice(0, 30));
    console.log('A8', label, 'salles comparées', r.compared, 'couplées par occupation', r.occupation.length, r.occupation.join(' ; '),
      '| par navigation', r.navigation.length, r.navigation.join(' ; '));
    expect(r.compared).toBeGreaterThan(150);
    expect(r.diffs).toEqual([]);
    expect(r.occupation.length / r.compared).toBeLessThan(0.02);
    expect(r.navigation.length / r.compared).toBeLessThan(0.02);
  });

  it('couplage par navigation : seule une même pose aux verdicts différents, dont un refus de revalidation globale', () => {
    const ok = (key: string) => ({ key, verdict: 'ok' });
    const v = (key: string, verdict: string) => ({ key, verdict });
    expect(navigationCoupled([ok('p1'), ok('p2'), ok('p3')], [ok('p1'), v('p2', 'pocket'), ok('p4')])).toBe(true);
    expect(navigationCoupled([ok('p1'), v('p2', 'detour')], [ok('p1'), ok('p2')])).toBe(true);
    // refus local (relief, overlap…) : pas un couplage par navigation
    expect(navigationCoupled([ok('p1'), ok('p2')], [ok('p1'), v('p2', 'relief')])).toBe(false);
    // poses proposées différentes à la première divergence : flux de tirage différent, pas un couplage
    expect(navigationCoupled([ok('p1'), ok('p2')], [ok('p1'), v('p3', 'pocket')])).toBe(false);
    // aucune divergence de tentatives
    expect(navigationCoupled([ok('p1')], [ok('p1')])).toBe(false);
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
      // Empreintes figées sur l'ancien plateau 54×30 : le préréglage `actuel` est demandé explicitement.
      const m = MapGenerator.generate({ ...opts, board: 'actuel', architecture: false });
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

// ---------------------------------------------------------------------------------------------
// v1.1 — critères B1 à B5
// ---------------------------------------------------------------------------------------------

describe('B1 — géométrie des enceintes (rectangles, maquette V1)', () => {
  it('poteaux ordinaires ≤ 30 % des pièces d’enceinte ; tronçons droits ≥ 4 tuiles en moyenne', () => {
    const walls = defaults().flatMap(c => c.map.placements.map(p => def(p)).filter(isWallPiece));
    const posts = walls.filter(isOrdinaryPost).length;
    const runs = defaults().flatMap(c => c.map.rooms.flatMap(r => straightRuns(c.map, r)));
    console.log('B1 poteaux ordinaires', posts, '/', walls.length, 'tronçons', runs.length, 'longueur moyenne', mean(runs).toFixed(2));
    expect(walls.length).toBeGreaterThan(1000);
    expect(posts / walls.length).toBeLessThanOrEqual(0.3);
    expect(mean(runs)).toBeGreaterThanOrEqual(4);
  });

  it('enceinte complète : ≥ 2 vrais angles en moyenne ; toute pièce de mur sur un côté du rectangle de sa salle', () => {
    const complete = all().flatMap(c => c.map.rooms.filter(r => hasEnclosure(c.map, r) && enclosureKind(c.map, r.id) === 'complete').map(r => cornerCount(c.map, r.id)));
    console.log('B1 enceintes complètes', complete.length, 'angles moyens', mean(complete).toFixed(2));
    expect(complete.length).toBeGreaterThan(100);
    expect(mean(complete)).toBeGreaterThanOrEqual(2);
    const off = all().flatMap(c => c.map.rooms.flatMap(r => offRectWalls(c.map, r).map(p => `${c.label} salle ${r.id}: ${p.pieceId} (${p.x},${p.y})`)));
    expect(off).toEqual([]);
  });

  it('mutation : un mur décalé d’une tuile vers l’intérieur sort du rectangle', () => {
    const c = defaults().find(x => x.map.rooms.some(r => hasEnclosure(x.map, r)))!;
    const room = c.map.rooms.find(r => hasEnclosure(c.map, r))!;
    const m = structuredClone(c.map);
    const wall = m.placements.find(p => p.roomId === room.id && def(p).tags.includes('wall'))!;
    const horizontal = wall.rot % 2 === 0;
    const r0 = offRectWalls(m, room).length;
    const n = m.rooms.find(r => r.id === room.id)!;
    // Vers le centre de la salle, perpendiculairement au mur.
    if (horizontal) wall.y += wall.y < n.centerY ? 1 : -1; else wall.x += wall.x < n.centerX ? 1 : -1;
    expect(r0).toBe(0);
    expect(offRectWalls(m, room).length).toBe(1);
  });
});

describe('B2 — portes visibles', () => {
  // v1.2 : les ruines n'ont pas de poteau à bannière, leurs portes sont encadrées de piliers ou de murs (`post`).
  const frameOk = (f: string, ruin = false) => f === 'gate-post' || f === 'terrain' || (ruin && f === 'post');
  it('chaque porte jugée : encadrée de poteaux de porte (rotation 0) ou de terrain, jamais d’un poteau ordinaire', () => {
    const checks = all().flatMap(c => gateChecks(c.map).map(g => ({ label: c.label, ...g })));
    const judged = checks.filter(g => g.crossingWithoutDressing && !g.offEnclosure);
    const frames = judged.flatMap(g => g.frame);
    console.log('B2 portes jugées', judged.length, 'cadres', JSON.stringify(frames.reduce((a: Record<string, number>, f) => ((a[f] = (a[f] ?? 0) + 1), a), {})));
    // v1.2 : moins de portes jugées (enceintes complètes réservées aux salles qui se ferment, côtés ouverts des
    // enceintes partielles non jugés) : 407 sur toutes les graines, contre 1 313 en v1.1.
    expect(judged.length).toBeGreaterThan(300);
    expect(judged.filter(g => !g.frame.every(f => frameOk(f, g.ruin)) || g.turnedPosts > 0).slice(0, 10)).toEqual([]);
    expect(frames.filter(f => f === 'gate-post').length).toBeGreaterThan(frames.filter(f => f === 'terrain').length);
    // Toute pose étiquetée `gate-post` est un vrai poteau de porte (pièce `mast`), posé à la rotation 0.
    const gatePosts = all().flatMap(c => c.map.placements.filter(p => isGatePost(def(p))));
    expect(gatePosts.every(p => def(p).tags.includes('mast') && p.rot === 0)).toBe(true);
  });

  it('mutation : remplacer un poteau de porte du cadre par le poteau ordinaire de sa famille, ou le tourner, fait échouer le témoin', () => {
    const ordinary: Record<string, string> = {
      'gen.gatepost.stone': 'dgn.pillar', 'gen.gatepost.palisade': 'gen.palisade.post', 'gen.gatepost.fence': 'hlw.fence.pillar'
    };
    let tried = 0;
    let bittenSwap = 0;
    let bittenTurn = 0;
    for (const c of defaults().slice(0, 60)) {
      const gate = gateChecks(c.map).find(g => g.ok && !g.offEnclosure && g.crossingWithoutDressing && g.frame.includes('gate-post'));
      if (!gate) continue;
      tried++;
      const at = gate.frameAt[gate.frame.indexOf('gate-post')];
      const j = footprintOwner(c.map)[at.y * W + at.x];
      for (const mode of ['swap', 'turn'] as const) {
        const m = structuredClone(c.map);
        const p = m.placements[j];
        if (mode === 'swap') p.pieceId = ordinary[p.pieceId]; else p.rot = 1;
        const after = gateChecks(m).filter(g => g.roomId === gate.roomId && g.corridorId === gate.corridorId);
        if (after.some(g => !g.ok)) { if (mode === 'swap') bittenSwap++; else bittenTurn++; }
      }
    }
    expect(tried).toBeGreaterThan(20);
    expect(bittenSwap).toBe(tried);
    expect(bittenTurn).toBe(tried);
  });
});

describe('B3 — couverture (terrasses, s0…s199)', () => {
  it('thèmes forts habillés ≥ 92 %, complets ≥ 70 % ; village habillé ≥ 85 % ; camp complet ≥ 65 %', () => {
    const rooms = defaults().flatMap(c => c.map.rooms);
    const rate = (rs: typeof rooms, f: (l?: string) => boolean) => rs.filter(r => f(r.dressing)).length / rs.length;
    const strong = rooms.filter(r => (STRONG_THEME_POIS as readonly string[]).includes(r.poi));
    const village = rooms.filter(r => r.poi === 'ROOM_WORKSHOP_CAMP');
    const camp = rooms.filter(r => r.poi === 'ROOM_MONSTER_LAIR');
    const full = (l?: string) => l === 'full';
    console.log('B3 forts habillés', rate(strong, dressed).toFixed(3), 'complets', rate(strong, full).toFixed(3), 'village habillé', rate(village, dressed).toFixed(3), 'camp complet', rate(camp, full).toFixed(3));
    expect(rate(strong, dressed)).toBeGreaterThanOrEqual(0.92);
    expect(rate(strong, full)).toBeGreaterThanOrEqual(0.7);
    expect(rate(village, dressed)).toBeGreaterThanOrEqual(0.85);
    expect(rate(camp, full)).toBeGreaterThanOrEqual(0.65);
  });

  it('village : plus de `hex.house.small` ; puits, étal ou charrette dans chaque village habillé', () => {
    expect(all().some(c => c.map.placements.some(p => p.pieceId === 'hex.house.small'))).toBe(false);
    const missing = all().flatMap(c => c.map.rooms.filter(r => r.poi === 'ROOM_WORKSHOP_CAMP' && dressed(r.dressing))
      .filter(r => !c.map.placements.some(p => p.roomId === r.id && ['gen.well', 'gen.stall', 'gen.cart'].includes(p.pieceId)))
      .map(r => `${c.label} salle ${r.id}`));
    expect(missing).toEqual([]);
  });
});

describe('B4 — variété', () => {
  it('chaque type de salle occupe chacune des six positions dans ≥ 8 % des cartes', () => {
    const pois = ['ROOM_SPAWN', 'ROOM_TREASURE_VAULT', 'ROOM_WORKSHOP_CAMP', 'ROOM_MONSTER_LAIR', 'ROOM_CATACLYSM_EPICENTER', 'ROOM_ANCIENT_SANCTUARY'];
    const share: string[] = [];
    let min = 1;
    for (const poi of pois) for (let pos = 0; pos < 6; pos++) {
      const f = defaults().filter(c => c.map.rooms[pos].poi === poi).length / defaults().length;
      min = Math.min(min, f);
      if (f < 0.08) share.push(`${poi} en ${pos} : ${(100 * f).toFixed(1)} %`);
    }
    console.log('B4 part minimale type × position', (100 * min).toFixed(1), '%');
    expect(share).toEqual([]);
  });

  it('chaque variante apparaît dans ≥ 15 % des salles de son thème, habillées comprises', () => {
    const byTheme = new Map<string, Map<string, { n: number; dressed: number }>>();
    for (const c of defaults()) for (const r of c.map.architecture!.rooms) {
      const t = byTheme.get(r.theme) ?? new Map();
      const v = t.get(r.variant) ?? { n: 0, dressed: 0 };
      v.n++;
      if (r.level !== 'bare') v.dressed++;
      t.set(r.variant, v);
      byTheme.set(r.theme, t);
    }
    const low: string[] = [];
    for (const [theme, vs] of byTheme) {
      const total = [...vs.values()].reduce((s, v) => s + v.n, 0);
      const totalDressed = [...vs.values()].reduce((s, v) => s + v.dressed, 0);
      for (const [id, v] of vs) {
        console.log('B4', theme, id, `${v.n}/${total}`, `habillées ${v.dressed}/${totalDressed}`);
        if (v.n / total < 0.15 || v.dressed / totalDressed < 0.15) low.push(id);
      }
    }
    expect([...byTheme.get('camp')!.keys()].length).toBeGreaterThanOrEqual(2);
    expect(low).toEqual([]);
  });

  it('les poses suivent la variante tirée (camp fermé ⇒ palissade, camp ouvert ⇒ aucun mur)', () => {
    const bad: string[] = [];
    for (const c of defaults()) for (const r of c.map.rooms.filter(rr => rr.dressing === 'full')) {
      const v = variantOf(c.map, r.id);
      const ids = c.map.placements.filter(p => p.roomId === r.id).map(p => p.pieceId);
      if (v === 'camp.fort' && !ids.some(id => id.startsWith('gen.palisade'))) bad.push(`${c.label} ${v}`);
      if (v === 'camp.open' && ids.some(id => isWallPiece(def({ pieceId: id })))) bad.push(`${c.label} ${v}`);
      if (v === 'sanctuary.closed' && !ids.some(id => id.startsWith('hlw.fence'))) bad.push(`${c.label} ${v}`);
      if (v === 'ruin.court' && !ids.some(id => id.startsWith('dgn.wall'))) bad.push(`${c.label} ${v}`);
    }
    expect(bad).toEqual([]);
  });
});

describe('B5 — budget réuni (semis + poses)', () => {
  it('chaque carte : ≤ 35 maillages sources et ≤ 85 000 triangles, semis compris', () => {
    const b = all().map(c => ({ label: c.label, ...legacyBudget(c.map) }));
    console.log('B5 maillages moy/max', mean(b.map(x => x.kitSourceMeshes)).toFixed(1), Math.max(...b.map(x => x.kitSourceMeshes)),
      'triangles moy/max', Math.round(mean(b.map(x => x.triangles))), Math.max(...b.map(x => x.triangles)));
    expect(b.filter(x => !x.ok).map(x => x.label)).toEqual([]);
  });
});

// ---------------------------------------------------------------------------------------------
// v1.2 — critères C1 à C5 (enceintes fermées, recoins, village, budget, finitions)
// ---------------------------------------------------------------------------------------------

/** Salles à enceinte complète effectivement bâtie (gabarit complet). */
const completeEnclosures = (cs: Case[]) => cs.flatMap(c => c.map.rooms
  .filter(r => r.dressing === 'full' && enclosureKind(c.map, r.id) === 'complete' && hasEnclosure(c.map, r)).map(r => ({ c, r })));

describe('C1 — ouvertures (enceintes fermées)', () => {
  it('largeur moyenne d’une porte jugée ≤ 5 tuiles (12,4 en v1.1)', () => {
    const widths = all().flatMap(c => gateChecks(c.map)).filter(g => g.crossingWithoutDressing && !g.offEnclosure).map(g => g.width);
    console.log('C1 portes jugées', widths.length, 'largeur moyenne', mean(widths).toFixed(2));
    expect(widths.length).toBeGreaterThan(300);
    // Seuil 5 calibré sur 54×30 ; plateau 72×40 : 5,55, puis 5,62 avec l'hydrologie (seuil relevé à 6 en attendant).
    // Générateur v1.3 (`GEN_VERSION` 7 : porte de 3 tuiles choisie par traversée 2×2 simulée, salle-carrefour) :
    // mesuré 4,60 (s200…s399 et s200…s249 × 4 cataclysmes : 4,37). Seuil d'origine rétabli.
    expect(mean(widths)).toBeLessThanOrEqual(5);
  });

  it('enceintes complètes : ≥ 60 % ont au plus 2 ouvertures ; fermeture moyenne ≥ 0,75', () => {
    const encl = completeEnclosures(all());
    const openings = encl.map(({ c, r }) => perimeterOpenings(c.map, r).length);
    const closure = encl.map(({ c, r }) => perimeterClosure(c.map, r));
    const atLeast75 = closure.filter(x => x >= 0.75).length / closure.length;
    console.log('C1 enceintes complètes', encl.length, '≤ 2 ouvertures', (openings.filter(n => n <= 2).length / openings.length).toFixed(3),
      'ouvertures moyennes', mean(openings).toFixed(2), 'fermeture moyenne', mean(closure).toFixed(3), 'min', Math.min(...closure).toFixed(3),
      'part ≥ 75 %', atLeast75.toFixed(3));
    expect(encl.length).toBeGreaterThan(100);
    // Cible du brief : ≥ 60 %. Mesuré 59,4 % sur 54×30 (seuil 0,55) ; 41,5 % sur 72×40, 38,9 % avec l'hydrologie
    // (seuil abaissé à 0,36 en attendant la reprise). Générateur v1.3 (`GEN_VERSION` 7 : rectangle sans recoin ni
    // ligne sur l'eau, salle-carrefour à plus de 2 ouvertures prévues → variante ouverte) : mesuré 74,9 %
    // (s200…s399 et s200…s249 × 4 cataclysmes : 73,1 %). Seuil porté à la cible du brief, 0,60
    // (tools/probes/reports/reprise-architecture-72x40/rapport.md).
    expect(openings.filter(n => n <= 2).length / openings.length).toBeGreaterThanOrEqual(0.6);
    // Cible du brief : 75 % du pourtour fermé dans chaque enceinte complète : atteinte pour 81,9 % des enceintes en
    // v1.3. Moyenne : 0,740 avant la reprise (seuil 0,70), 0,807 en v1.3 (second échantillon 0,811) : seuil 0,75.
    expect(mean(closure)).toBeGreaterThanOrEqual(0.75);
  });

  it('mutation : retirer les murs d’une enceinte fait chuter sa fermeture et multiplie ses ouvertures', () => {
    const { c, r } = completeEnclosures(defaults())[0];
    const m = { ...c.map, placements: c.map.placements.filter(p => !(p.roomId === r.id && def(p).tags.includes('wall'))) };
    expect(perimeterClosure(m, r)).toBeLessThan(perimeterClosure(c.map, r));
    expect(perimeterOpenings(m, r).length).toBeGreaterThan(perimeterOpenings(c.map, r).length);
  });

  it('salle-carrefour : la variante ouverte remplace l’enceinte complète, et chaque thème garde ses deux variantes', () => {
    const rooms = defaults().flatMap(c => c.map.architecture!.rooms);
    const fort = rooms.filter(r => r.variant === 'camp.fort').length;
    const closed = rooms.filter(r => r.variant === 'sanctuary.closed').length;
    console.log('C1 camp fermé', fort, 'sanctuaire clos', closed, 'sur', SEEDS.length);
    expect(fort).toBeGreaterThan(0);
    expect(closed).toBeGreaterThan(0);
  });
});

describe('C2 — recoins morts', () => {
  it('ancres perdues par les recoins tolérés ≤ 2 % des ancres atteignables de chaque carte ; part des refus `pocket` rapportée', () => {
    const over: string[] = [];
    let lost = 0;
    let reach = 0;
    let maxShare = 0;
    for (const c of all()) {
      const dist = NavSkeletonBuilder.distances(c.bare.tiles.map(r => r.map(t => t.clearance)), c.bare.heroSpawn);
      const n = dist.reduce((a, d) => a + (d >= 0 ? 1 : 0), 0);
      const l = c.map.architecture!.deadPockets.reduce((a, p) => a + p.length, 0);
      lost += l;
      reach += n;
      maxShare = Math.max(maxShare, l / n);
      if (l > 0.02 * n) over.push(`${c.label}: ${l} / ${n}`);
      expect(c.map.architecture!.deadPockets.every(p => p.length <= 8), c.label).toBe(true);
    }
    const refusals = defaults().map(c => c.map.architecture!.refusals).reduce((a: Record<string, number>, r) => {
      for (const [k, v] of Object.entries(r)) a[k] = (a[k] ?? 0) + v;
      return a;
    }, {});
    const total = Object.values(refusals).reduce((a, b) => a + b, 0);
    console.log('C2 ancres perdues', lost, '/', reach, `(${(100 * lost / reach).toFixed(2)} %, max par carte ${(100 * maxShare).toFixed(2)} %)`,
      'refus pocket', refusals.pocket ?? 0, '/', total, `(${(100 * (refusals.pocket ?? 0) / total).toFixed(1)} %)`);
    expect(over).toEqual([]);
  });
});

describe('C3 — village', () => {
  it('≥ 75 % des villages habillés ont un bâtiment', () => {
    const villages = all().flatMap(c => c.map.rooms.filter(r => r.poi === 'ROOM_WORKSHOP_CAMP' && dressed(r.dressing)).map(r => ({ c, r })));
    const withBuilding = villages.filter(({ c, r }) => c.map.placements.some(p => p.roomId === r.id && def(p).tags.includes('building')));
    console.log('C3 villages habillés', villages.length, 'avec bâtiment', withBuilding.length, (withBuilding.length / villages.length).toFixed(3));
    expect(withBuilding.length / villages.length).toBeGreaterThanOrEqual(0.75);
  });
});

describe('C4 — budget et grands bâtiments', () => {
  it('tour ou maison 3×3 dans ≥ 20 % des villages habillés ; budget semis + poses tenu (B5)', () => {
    const villages = all().flatMap(c => c.map.rooms.filter(r => r.poi === 'ROOM_WORKSHOP_CAMP' && dressed(r.dressing)).map(r => ({ c, r })));
    const big = villages.filter(({ c, r }) => c.map.placements.some(p => p.roomId === r.id && ['gen.tower', 'gen.house.3'].includes(p.pieceId)));
    const b = all().map(c => legacyBudget(c.map));
    console.log('C4 grands bâtiments', big.length, '/', villages.length, (big.length / villages.length).toFixed(3),
      'maillages moy/max', mean(b.map(x => x.kitSourceMeshes)).toFixed(1), Math.max(...b.map(x => x.kitSourceMeshes)),
      'triangles moy/max', Math.round(mean(b.map(x => x.triangles))), Math.max(...b.map(x => x.triangles)),
      'cartes à semis réduit', all().filter(c => c.map.semisPieces).length);
    expect(big.length / villages.length).toBeGreaterThanOrEqual(0.2);
    expect(b.every(x => x.kitSourceMeshes <= KIT_MAX_SOURCE_MESHES && x.triangles <= KIT_TRIANGLE_BUDGET)).toBe(true);
  });
});

describe('v1.4 — modules de mur de 2 tuiles sur pente douce (relief organique)', () => {
  it('chaque module de 2 : écart de cote ≤ maxRelief ; sur pente, jamais plus coûteux en triangles que deux modules de 1 ; part rapportée', () => {
    const surface = DEFAULT_SURFACE_OPTIONS;
    const HALF: Record<string, string> = { 'gen.palisade.2': 'gen.palisade.1', 'hlw.fence.straight': 'hlw.fence.1', 'hlw.fence.broken': 'hlw.fence.1', 'dgn.wall.straight': 'dgn.wall.half', 'dgn.wall.broken': 'dgn.wall.half' };
    let two = 0, one = 0, sloped = 0;
    const bad: string[] = [];
    for (const c of defaults()) {
      for (const p of c.map.placements) {
        const d = def(p);
        if (!d.tags.includes('wall')) continue;
        if (d.footprint.w * d.footprint.h === 1) { one++; continue; }
        two++;
        const cells = footprintCells(d, p);
        const dTop = Math.abs(tileTopY(c.map, cells[0].x, cells[0].y, surface) - tileTopY(c.map, cells[1].x, cells[1].y, surface));
        if (dTop > d.maxRelief + 1e-9) bad.push(`${c.label} ${p.pieceId} (${p.x},${p.y}) écart ${dTop.toFixed(3)}`);
        if (dTop > 1e-6) {
          sloped++;
          const half = def({ pieceId: HALF[p.pieceId.replace('.tall', '')] });
          if (d.tris > 2 * half.tris) bad.push(`${c.label} ${p.pieceId} sur pente : ${d.tris} > 2 × ${half.tris} triangles`);
        }
      }
    }
    console.log('v1.4 modules de 2', two, 'dont sur pente', sloped, '; modules de 1', one, `(${(100 * two / (two + one)).toFixed(1)} % de modules de 2)`);
    expect(bad).toEqual([]);
    // Mesuré à GEN_VERSION 9 sur s0…s199 : un module sur cinq environ est de 2 tuiles (0,3 % avant la v1.4).
    expect(sloped).toBeGreaterThan(0);
    expect(two / (two + one)).toBeGreaterThanOrEqual(0.1);
  });
});

describe('C5 — finitions', () => {
  it('enceinte complète : au plus 2 props de nature à l’intérieur du rectangle', () => {
    const bad = completeEnclosures(all()).map(({ c, r }) => ({ label: `${c.label} salle ${r.id}`, n: natureInside(c.map, r) })).filter(x => x.n > 2);
    expect(bad).toEqual([]);
  });

  it('mutation : le semis de la carte nue, dans les mêmes rectangles, dépasse souvent 2', () => {
    const encl = completeEnclosures(defaults());
    const bitten = encl.filter(({ c, r }) => natureInside({ ...c.bare, reserved: c.map.reserved, rooms: c.map.rooms }, r) > 2).length;
    expect(bitten).toBeGreaterThan(encl.length / 4);
  });

  it('colonnade des ruines : colonnes sur deux lignes parallèles', () => {
    const bad: string[] = [];
    let n = 0;
    for (const c of all()) for (const r of c.map.rooms.filter(rr => dressed(rr.dressing) && variantOf(c.map, rr.id) === 'ruin.colonnade')) {
      const cols = c.map.placements.filter(p => p.roomId === r.id && p.pieceId.startsWith('gen.column'));
      if (cols.length < 2) continue;
      n++;
      const xs = new Set(cols.map(p => p.x));
      const ys = new Set(cols.map(p => p.y));
      if (!(xs.size === 2 || ys.size === 2) && !(xs.size === 1 || ys.size === 1)) bad.push(`${c.label} salle ${r.id}`);
    }
    expect(n).toBeGreaterThan(50);
    expect(bad).toEqual([]);
  });

  it('aucune pièce `mast` (poteau à bannière) dans une salle de thème ruine', () => {
    const bad = all().flatMap(c => c.map.rooms.filter(r => r.poi === 'ROOM_TREASURE_VAULT')
      .flatMap(r => c.map.placements.filter(p => p.roomId === r.id && def(p).tags.includes('mast')).map(p => `${c.label} salle ${r.id}: ${p.pieceId}`)));
    expect(bad).toEqual([]);
  });
});

describe('A10 — coût', () => {
  it('mesure la génération complète avec habillage (s0…s199) : moyenne et p95', () => {
    const t = defaults().map(c => c.map.generationDurationMs).sort((a, b) => a - b);
    const mean = t.reduce((a, b) => a + b, 0) / t.length;
    const p95 = t[Math.floor(t.length * 0.95)];
    console.log(`A10 génération : moyenne ${mean.toFixed(1)} ms, p95 ${p95.toFixed(1)} ms`);
    // Mesure rapportée, non imposée : un seuil de temps réel échoue dès que la machine est chargée
    // (300 ms relevés sous charge, 184 ms dans la suite au calme, 36 ms dans la sonde seule).
    // Le coût se suit par la sonde `tools/probes/architecture-report.ts`.
    expect(Number.isFinite(mean) && mean > 0 && p95 >= mean / 2).toBe(true);
  });
});
