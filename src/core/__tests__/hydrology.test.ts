/**
 * Jalon A1 (plan d'ambiance), hydrologie rebranchée ([SPEC-WAT-001], [SPEC-WAT-002], `generator/water.ts`).
 * Témoins : WAT-1 (l'aval ne remonte jamais) et sa mutation, WAT-3 (des étendues d'eau calme existent),
 * jouabilité (l'eau s'adapte à la navigation), déterminisme (DET-1), coût (PERF-1).
 *
 * Graines : s0…s99 (plateau par défaut 72×40), s0…s19 × 4 cataclysmes forcés, s0…s19 sur l'ancien plateau
 * `actuel` 54×30.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { breathe } from './breathe';
import { MapGenerator } from '../generator/map-generator';
import { HydrologyGenerator, LAKE_MARGIN, RIVER_MIN_DROP } from '../generator/water';
import { LakeShape, lakeShape, looksLikeBasin } from '../generator/lake-shape';
import { RESERVED } from '../navigation/nav-skeleton';
import { PRNG } from '../math/prng';
import { GeneratedMap, MAP_CONFIG, MapGenOptions, Point, TileData } from '../types';

vi.setConfig({ testTimeout: 300_000 });

const SEEDS = Array.from({ length: 100 }, (_, i) => `s${i}`);
const CATACLYSMS = ['CRATER', 'VOLCANO', 'RIFT', 'NONE'] as const;

interface Case { label: string; map: GeneratedMap }
let defaults: Case[] = [];
let all: Case[] = [];

beforeAll(async () => {
  const specs: [string, MapGenOptions][] = [
    ...SEEDS.map(seed => [seed, { seed }] as [string, MapGenOptions]),
    ...CATACLYSMS.flatMap(cataclysm => SEEDS.slice(0, 20).map(seed => [`${seed} ${cataclysm}`, { seed, cataclysm }] as [string, MapGenOptions])),
    ...SEEDS.slice(0, 20).map(seed => [`${seed} actuel`, { seed, board: 'actuel' }] as [string, MapGenOptions])
  ];
  for (const [label, opts] of specs) {
    all.push({ label, map: MapGenerator.generate(opts) });
    await breathe();
  }
  defaults = all.slice(0, SEEDS.length);
}, 600_000);

const isCalm = (t: TileData) => t.isWater && !t.isRiver;

/**
 * Oracle WAT-1 : chaque rivière est une chaîne de tuiles 4-voisines, de l'amont vers l'aval, dont chaque tuile
 * porte son rang et son sens d'écoulement (vers la tuile suivante, ou l'embouchure pour la dernière) ; la surface
 * de l'eau ne remonte jamais le long du tracé ni à l'embouchure, et baisse d'au moins `RIVER_MIN_DROP` de la
 * source à la dernière tuile (une rivière coule ; sinon, la retourner ne se verrait pas) ; l'embouchure est un lac, une rivière tracée
 * avant, ou le bord de la carte ; toute tuile de rivière appartient à exactement un tracé.
 */
export function riverViolations(m: GeneratedMap): string[] {
  const out: string[] = [];
  const seen = new Set<number>();
  const inMap = (x: number, y: number) => x >= 0 && y >= 0 && x < m.width && y < m.height;
  const adjacent = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y) === 1;
  m.hydrology.rivers.forEach((rv, r) => {
    const tag = `rivière ${rv.id}`;
    if (rv.tiles.length === 0) out.push(`${tag} vide`);
    rv.tiles.forEach((p, i) => {
      const t = m.tiles[p.y][p.x];
      const next = i + 1 < rv.tiles.length ? rv.tiles[i + 1] : rv.mouth;
      if (seen.has(p.y * m.width + p.x)) out.push(`${tag} : (${p.x}, ${p.y}) déjà tracée`);
      seen.add(p.y * m.width + p.x);
      if (!t.isRiver || !t.isWater || t.waterBodyId !== rv.id) out.push(`${tag} : (${p.x}, ${p.y}) n'est pas une tuile de cette rivière`);
      if (t.riverOrder !== i) out.push(`${tag} : rang ${t.riverOrder} au lieu de ${i} en (${p.x}, ${p.y})`);
      if (!adjacent(p, next)) out.push(`${tag} : (${p.x}, ${p.y}) non voisine de l'aval (${next.x}, ${next.y})`);
      if (t.flowX !== next.x - p.x || t.flowY !== next.y - p.y) out.push(`${tag} : sens (${t.flowX}, ${t.flowY}) en (${p.x}, ${p.y}) ne pointe pas vers l'aval`);
      if (i > 0) {
        const up = m.tiles[rv.tiles[i - 1].y][rv.tiles[i - 1].x];
        if (t.waterSurface > up.waterSurface + 1e-12) out.push(`${tag} : la surface remonte en (${p.x}, ${p.y}) (${up.waterSurface.toFixed(4)} → ${t.waterSurface.toFixed(4)})`);
      }
    });
    const last = rv.tiles[rv.tiles.length - 1];
    const lastT = last && m.tiles[last.y][last.x];
    const firstT = rv.tiles[0] && m.tiles[rv.tiles[0].y][rv.tiles[0].x];
    if (firstT && lastT && firstT.waterSurface - lastT.waterSurface < RIVER_MIN_DROP - 1e-12) out.push(`${tag} : la surface ne baisse pas de la source à l'aval`);
    if (rv.mouth.kind === 'edge') {
      if (inMap(rv.mouth.x, rv.mouth.y)) out.push(`${tag} : embouchure de bord dans la carte`);
    } else if (!inMap(rv.mouth.x, rv.mouth.y)) {
      out.push(`${tag} : embouchure hors carte`);
    } else {
      const mt = m.tiles[rv.mouth.y][rv.mouth.x];
      const body = m.hydrology.bodies.find(b => b.id === rv.mouth.bodyId);
      if (!mt.isWater || mt.waterBodyId !== rv.mouth.bodyId || !body) out.push(`${tag} : embouchure (${rv.mouth.x}, ${rv.mouth.y}) hors de l'étendue ${rv.mouth.bodyId}`);
      else if (rv.mouth.kind === 'river' ? body.kind !== 'river' || m.hydrology.rivers.findIndex(o => o.id === body.id) >= r : body.kind === 'river') out.push(`${tag} : embouchure de nature ${rv.mouth.kind} sur une étendue ${body.kind}`);
      if (lastT && mt.waterSurface > lastT.waterSurface + 1e-12) out.push(`${tag} : l'embouchure est plus haute que la rivière`);
    }
  });
  for (const t of m.tiles.flat()) if (t.isRiver && !seen.has(t.y * m.width + t.x)) out.push(`(${t.x}, ${t.y}) : tuile de rivière hors tracé`);
  return out;
}

describe('WAT-1 — l’aval ne remonte jamais', () => {
  it('chaque tuile de rivière a un sens d’écoulement et la surface décroît le long du tracé (s0…s99, cataclysmes, `actuel`)', () => {
    const bad = all.flatMap(c => riverViolations(c.map).map(v => `${c.label} ${v}`));
    expect(bad.slice(0, 10)).toEqual([]);
    const rivers = defaults.flatMap(c => c.map.hydrology.rivers);
    const mouths = rivers.reduce((a, r) => ({ ...a, [r.mouth.kind]: (a[r.mouth.kind] ?? 0) + 1 }), {} as Record<string, number>);
    console.log('WAT-1 rivières', rivers.length, 'embouchures', JSON.stringify(mouths), 'longueur médiane', rivers.map(r => r.tiles.length).sort((a, b) => a - b)[rivers.length >> 1]);
    // Toutes les cartes ont une rivière, et les trois embouchures existent.
    expect(defaults.every(c => c.map.hydrology.rivers.length >= 1)).toBe(true);
    expect(Object.keys(mouths).sort()).toEqual(['edge', 'lake', 'river']);
  });

  it('mutation : inverser le sens d’un tronçon de rivière fait échouer WAT-1', () => {
    let tried = 0, bitten = 0, bittenWhole = 0;
    for (const c of defaults.slice(0, 40)) {
      const rv = c.map.hydrology.rivers[0];
      tried++;
      // a) tronçon de 5 tuiles au milieu : les sens d'écoulement pointent vers l'amont
      const m = structuredClone(c.map);
      const mid = Math.floor(rv.tiles.length / 2);
      for (let i = mid; i < Math.min(rv.tiles.length - 1, mid + 5); i++) {
        const p = rv.tiles[i], prev = rv.tiles[i - 1];
        m.tiles[p.y][p.x].flowX = prev.x - p.x;
        m.tiles[p.y][p.x].flowY = prev.y - p.y;
      }
      if (riverViolations(m).length > 0) bitten++;
      // b) rivière entière retournée, rangs et sens recalculés : seule la physique est fausse (elle remonte)
      const w = structuredClone(c.map);
      const r = w.hydrology.rivers[0];
      r.tiles.reverse();
      r.mouth = { kind: 'edge', bodyId: -1, x: r.tiles[r.tiles.length - 1].x, y: -1 };
      r.tiles.forEach((p, i) => {
        const next = i + 1 < r.tiles.length ? r.tiles[i + 1] : { x: p.x, y: p.y - 1 };
        Object.assign(w.tiles[p.y][p.x], { riverOrder: i, flowX: next.x - p.x, flowY: next.y - p.y });
      });
      if (riverViolations(w).some(v => v.includes('surface remonte'))) bittenWhole++;
    }
    expect(tried).toBe(40);
    expect(bitten).toBe(tried);
    expect(bittenWhole).toBe(tried);
  });
});

/** Tuiles de chaque lac (étendue `lake`) d'une carte. */
const lakeCells = (m: GeneratedMap): Point[][] => m.hydrology.bodies.filter(b => b.kind === 'lake')
  .map(b => m.tiles.flat().filter(t => t.waterBodyId === b.id).map(t => ({ x: t.x, y: t.y })));

/** Seuils de forme (`GEN_VERSION` 8), mesurés sur s0…s99, cataclysmes et `actuel` : voir tools/probes/reports/a1-lacs. */
const SHAPE = { medianStraight: 0.4, rectangularShare: 0.02, longestRunP90: 8 };
const isRectangular = looksLikeBasin;

/** Oracle de forme : un lot de lacs qui se lit comme des bassins rectangulaires renvoie la liste des écarts. */
export function shapeViolations(shapes: LakeShape[]): string[] {
  const q = (xs: number[], p: number) => { const v = [...xs].sort((a, b) => a - b); return v[Math.min(v.length - 1, Math.floor((v.length - 1) * p + 0.5))]; };
  const out: string[] = [];
  const straight = q(shapes.map(x => x.straightShare), 0.5);
  const rect = shapes.filter(isRectangular).length / shapes.length;
  const run = q(shapes.map(x => x.longestRun), 0.9);
  if (straight > SHAPE.medianStraight) out.push(`rive droite médiane ${straight.toFixed(2)} > ${SHAPE.medianStraight}`);
  if (rect > SHAPE.rectangularShare) out.push(`lacs rectangulaires ${(100 * rect).toFixed(1)} % > ${100 * SHAPE.rectangularShare} %`);
  if (run > SHAPE.longestRunP90) out.push(`plus long segment droit, p90 ${run} > ${SHAPE.longestRunP90}`);
  return out;
}

describe('Forme — les lacs ne sont pas des bassins rectangulaires', () => {
  it('contour sinueux : peu de rive en segments droits, presque aucun lac rectangulaire (lacs ≥ 12 tuiles)', () => {
    const shapes = all.flatMap(c => lakeCells(c.map)).filter(c => c.length >= 12).map(lakeShape);
    const q = (xs: number[], p: number) => { const v = [...xs].sort((a, b) => a - b); return v[Math.floor((v.length - 1) * p + 0.5)]; };
    console.log('FORME lacs', shapes.length, 'rive droite p10/méd/p90', [0.1, 0.5, 0.9].map(p => q(shapes.map(x => x.straightShare), p).toFixed(2)).join('/'),
      'boîte p10/méd/p90', [0.1, 0.5, 0.9].map(p => q(shapes.map(x => x.bboxFill), p).toFixed(2)).join('/'),
      'segment max p90', q(shapes.map(x => x.longestRun), 0.9), 'rectangulaires', shapes.filter(isRectangular).length);
    expect(shapes.length).toBeGreaterThan(200);
    expect(shapeViolations(shapes)).toEqual([]);
  });

  it('mutation : remplacer chaque lac par sa boîte englobante fait échouer le témoin', () => {
    const boxes = all.flatMap(c => lakeCells(c.map)).filter(c => c.length >= 12).map(cells => {
      const xs = cells.map(p => p.x), ys = cells.map(p => p.y);
      const box: Point[] = [];
      for (let y = Math.min(...ys); y <= Math.max(...ys); y++) for (let x = Math.min(...xs); x <= Math.max(...xs); x++) box.push({ x, y });
      return lakeShape(box);
    });
    expect(shapeViolations(boxes).length).toBeGreaterThanOrEqual(2);
  });

  it('tailles variées : un grand lac (≥ 60 tuiles) sur au moins 40 % des cartes s0…s99', () => {
    const biggest = defaults.map(c => Math.max(0, ...lakeCells(c.map).map(l => l.length)));
    const share = biggest.filter(n => n >= 60).length / biggest.length;
    console.log('FORME grand lac ≥ 60 tuiles', (100 * share).toFixed(0), '% des cartes ; plus grand lac médian', [...biggest].sort((a, b) => a - b)[50]);
    expect(share).toBeGreaterThanOrEqual(0.4);
  });

  it('le cœur profond suit la rive : peu profond à √2 tuile ou moins de la terre, profond au-delà de 2 tuiles', () => {
    for (const c of defaults.slice(0, 40)) {
      const m = c.map;
      for (const cells of lakeCells(m)) {
        const set = new Set(cells.map(p => `${p.x},${p.y}`));
        const land: Point[] = [];
        for (const p of cells) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (!set.has(`${p.x + dx},${p.y + dy}`)) land.push({ x: p.x + dx, y: p.y + dy });
        for (const p of cells) {
          const t = m.tiles[p.y][p.x];
          if (t.lithology === 'LITHO_VOLCANIC') continue; // trempe : gué de basalte
          const d = Math.min(...land.map(l => Math.hypot(l.x - p.x, l.y - p.y)));
          if (d <= Math.SQRT2 + 1e-9) expect(t.isShallowWater, `${c.label} (${p.x}, ${p.y})`).toBe(true);
          if (d >= 2 - 1e-9) expect(t.isShallowWater, `${c.label} (${p.x}, ${p.y})`).toBe(false);
        }
      }
    }
  });
});

describe('WAT-3 — des étendues d’eau calme existent', () => {
  it('s0…s99 : au moins 98 % des cartes ont un lac (≥ 6 tuiles d’eau calme) à cœur profond ; eau calme ≥ 2,5 % de la carte en moyenne', () => {
    const lakes = (m: GeneratedMap) => m.hydrology.bodies.filter(b => b.kind === 'lake' && b.tiles >= 6);
    const withLake = defaults.filter(c => lakes(c.map).some(b => c.map.tiles.flat().some(t => t.waterBodyId === b.id && !t.isShallowWater))).length;
    const calm = defaults.map(c => c.map.tiles.flat().filter(isCalm).length / (c.map.width * c.map.height));
    const mean = calm.reduce((a, b) => a + b, 0) / calm.length;
    console.log('WAT-3 cartes avec lac à cœur profond', withLake, '/', defaults.length, 'eau calme moyenne', (100 * mean).toFixed(2), '%', 'min', (100 * Math.min(...calm)).toFixed(2), '%');
    expect(withLake / defaults.length).toBeGreaterThanOrEqual(0.98);
    // Seuil 1,5 % jusqu'à `GEN_VERSION` 7 (mesuré 2,47 %) ; relevé à 2,5 % avec les lacs de forme naturelle (mesuré 3,4 %).
    expect(mean).toBeGreaterThanOrEqual(0.025);
  });

  it('profondeur variable : un lac a un bord peu profond (gué) et un cœur profond ; la profondeur est surface − lit', () => {
    for (const c of defaults.slice(0, 30)) {
      const m = c.map;
      for (const b of m.hydrology.bodies.filter(x => x.kind === 'lake')) {
        const ts = m.tiles.flat().filter(t => t.waterBodyId === b.id);
        // bord : toute tuile du lac voisine d'une tuile sèche est peu profonde
        const shore = ts.filter(t => [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => !m.tiles[t.y + dy]?.[t.x + dx]?.isWater));
        expect(shore.every(t => t.isShallowWater), `${c.label} lac ${b.id}`).toBe(true);
        expect(ts.every(t => t.waterSurface === b.surface), `${c.label} lac ${b.id}`).toBe(true);
      }
      for (const t of m.tiles.flat().filter(x => x.isWater && x.fluid === 'WATER' && x.lithology !== 'LITHO_VOLCANIC')) {
        expect(t.fluidDepth).toBeCloseTo(t.waterSurface - t.elevation, 9);
        expect(t.isShallowWater).toBe(t.fluidDepth <= MAP_CONFIG.SHALLOW_WATER_MAX_DEPTH + 1e-9);
      }
    }
  });
});

describe('Jouabilité — l’eau s’adapte à la navigation', () => {
  it('aucune eau dans une salle ; jamais d’eau profonde sur le squelette, le spawn ou l’objectif ; rivière en gué dans un couloir', () => {
    const bad: string[] = [];
    for (const c of all) {
      const m = c.map;
      const corridor = new Set(m.corridors.flatMap(k => k.cells.map(p => p.y * m.width + p.x)));
      for (const t of m.tiles.flat()) {
        if (!t.isWater) continue;
        if (t.roomId !== undefined) bad.push(`${c.label} eau dans la salle ${t.roomId} (${t.x}, ${t.y})`);
        const r = m.reserved[t.y][t.x] & (RESERVED.PATH | RESERVED.SPAWN | RESERVED.OBJECTIVE);
        if (r && !t.isShallowWater) bad.push(`${c.label} eau profonde réservée (${t.x}, ${t.y})`);
        if (corridor.has(t.y * m.width + t.x) && !t.isShallowWater) bad.push(`${c.label} eau profonde dans un couloir (${t.x}, ${t.y})`);
      }
    }
    expect(bad.slice(0, 10)).toEqual([]);
  });

  it(`lacs à au moins ${LAKE_MARGIN} tuiles (Tchebychev) des salles et des couloirs`, () => {
    const bad: string[] = [];
    for (const c of all) {
      const m = c.map;
      const corridor = new Set(m.corridors.flatMap(k => k.cells.map(p => p.y * m.width + p.x)));
      const lakeIds = new Set(m.hydrology.bodies.filter(b => b.kind === 'lake').map(b => b.id));
      for (const t of m.tiles.flat().filter(x => lakeIds.has(x.waterBodyId))) {
        for (let dy = -LAKE_MARGIN + 1; dy < LAKE_MARGIN; dy++) for (let dx = -LAKE_MARGIN + 1; dx < LAKE_MARGIN; dx++) {
          const n = m.tiles[t.y + dy]?.[t.x + dx];
          if (n && (n.roomId !== undefined || corridor.has(n.y * m.width + n.x))) bad.push(`${c.label} lac en (${t.x}, ${t.y})`);
        }
      }
    }
    expect(bad.slice(0, 10)).toEqual([]);
  });

  it('la garde ne taille aucun passage dans l’eau sur s0…s99 (l’eau est placée hors des chemins)', () => {
    const carved = defaults.filter(c => [...c.map.navRepairs.objective, ...c.map.navRepairs.exits, ...c.map.navRepairs.rooms].some(p => c.map.tiles[p.y][p.x].isWater));
    expect(carved.map(c => c.label)).toEqual([]);
  });
});

describe('DET-1 — déterminisme de l’hydrologie', () => {
  it('même graine, mêmes octets (cartes complètes, 10 graines dont 2 cataclysmes)', async () => {
    const opts: MapGenOptions[] = [...SEEDS.slice(0, 8).map(seed => ({ seed })), { seed: 's5', cataclysm: 'VOLCANO' }, { seed: 's6', cataclysm: 'RIFT' }];
    for (const o of opts) {
      const a = MapGenerator.generate(o), b = MapGenerator.generate(o);
      a.generationDurationMs = b.generationDurationMs = 0;
      if (a.architecture && b.architecture) a.architecture.durationMs = b.architecture.durationMs = 0;
      expect(JSON.stringify(b)).toBe(JSON.stringify(a));
      await breathe();
    }
  });

  it('le générateur ne modifie pas le relief reçu', () => {
    const m = defaults[0].map;
    const heightmap = m.tiles.map(r => r.map(t => t.elevation + 0.05));
    const copy = heightmap.map(r => r.slice());
    const roomMask = m.tiles.map(r => r.map(t => t.roomId ?? -1));
    new HydrologyGenerator(new PRNG('x')).generateHydrology({ heightmap, roomMask, corridorMask: roomMask.map(r => r.map(() => false)), cataclysm: m.cataclysm });
    expect(heightmap).toEqual(copy);
  });
});

describe('PERF-1 — coût de génération', () => {
  it('hydrologie seule ≤ 5 % de la génération complète mesurée dans la même suite ; génération complète rapportée', () => {
    const m = defaults[0].map;
    const heightmap = m.tiles.map(r => r.map(t => t.elevation));
    const roomMask = m.tiles.map(r => r.map(t => t.roomId ?? -1));
    const corridorMask = roomMask.map(r => r.map(() => false));
    for (const c of m.corridors) for (const p of c.cells) corridorMask[p.y][p.x] = true;
    const t0 = performance.now();
    const n = 50;
    for (let i = 0; i < n; i++) new HydrologyGenerator(new PRNG(`p${i}`)).generateHydrology({ heightmap, roomMask, corridorMask, cataclysm: m.cataclysm });
    const hydro = (performance.now() - t0) / n;
    const gen = defaults.map(c => c.map.generationDurationMs);
    const mean = gen.reduce((a, b) => a + b, 0) / gen.length;
    console.log(`PERF-1 hydrologie ${hydro.toFixed(2)} ms/carte ; génération complète (s0…s99, dans la suite) moyenne ${mean.toFixed(1)} ms`);
    // Jusqu'à `GEN_VERSION` 7 : ≤ 10 ms en absolu (mesuré 1,9 ms seule, 4 à 5 ms dans la suite). `GEN_VERSION` 8 (lacs de
    // forme naturelle) : la machine partagée variait du simple au quadruple d'une passe à l'autre ; le seuil devient
    // relatif à la génération complète mesurée dans la même suite (avant : 1,3 % ; après : 2,4 % sous forte charge).
    expect(hydro / mean).toBeLessThanOrEqual(0.05);
    // La génération complète n'est pas plafonnée ici : sous la charge de la suite, elle varie du simple au triple
    // (voir A10, `architecture.test.ts`). La mesure à charge égale est dans tools/probes/reports/a1-hydrologie/.
    expect(Number.isFinite(mean) && mean > 0).toBe(true);
  });
});
