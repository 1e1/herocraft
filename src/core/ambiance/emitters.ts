/**
 * [SPEC-SND-001] [SPEC-SND-002] Émetteurs sonores d'une carte (jalon A6, partie cœur). PUR : aucun tirage, aucun DOM.
 *
 * `mapEmitters(carte, { atmosphere })` rend la liste déterministe des émetteurs, déjà regroupés :
 * - ponctuels : feu de camp, brasero, torche, lanterne, puits, sanctuaire, rapides, embouchure, cataclysme ;
 * - étendus : tronçon de rivière, rive de lac, nappe de lave, roselière, lisière de forêt, toiles d'un camp, bosquet ;
 * - lits globaux : biomes dominants, vent (exposition de la carte), pluie (selon l'état d'atmosphère).
 * Chaque émetteur porte au moins une référence à une tuile ou à une pose de la carte qui le justifie (SND-1) ; seul le
 * lit de pluie renvoie à un champ de l'état d'atmosphère (la pluie n'a pas de tuile).
 *
 * Coordonnées : en tuiles, centre d'une tuile aux entiers (comme `boardLightSources`) ; le centre d'un héros d'ancre
 * (ax, ay) est (ax + 0,5, ay + 0,5).
 */
import { atmosphereContext, deriveAtmosphere, precipitationKind, windExposure } from '../atmosphere';
import type { AtmosphereState } from '../atmosphere';
import { kitPiece } from '../dressing/kit';
import { rotatedSize } from '../dressing/geometry';
import type { BiomeType, GeneratedMap, TileData } from '../types';
import type { SoundId } from './sounds';

export type EmitterKind =
  | 'bed' | 'wind' | 'rain'
  | 'river' | 'rapids' | 'mouth' | 'lake' | 'lava'
  | 'fire' | 'brazier' | 'torch' | 'lantern' | 'cloth' | 'well' | 'shrine'
  | 'reeds' | 'leaves' | 'grove' | 'cataclysm';

/** `bed` : lit global non spatialisé ; `loop` : boucle localisée ; `scatter` : ponctuels tirés (oiseaux…). */
export type EmitterLayer = 'bed' | 'loop' | 'scatter';
/** Forme de l'émetteur : un point, une ligne (rivière, lisière), une surface (lac, lave, bosquet), toute la carte. */
export type EmitterShape = 'point' | 'line' | 'area' | 'global';

/** Ce qui justifie un émetteur : une tuile, une pose (`map.placements[index]`), ou un champ de l'état (pluie). */
export type EmitterRef =
  | { type: 'tile'; x: number; y: number }
  | { type: 'placement'; index: number; pieceId: string }
  | { type: 'atmosphere'; field: 'precipitation' };

export interface Pt { x: number; y: number }

export interface SoundEmitter {
  /** Identifiant stable dans la carte : `<genre>:<rang>`. */
  id: string;
  kind: EmitterKind;
  layer: EmitterLayer;
  shape: EmitterShape;
  /** Son logique de base (variante jour / nuit, pluie : `emitterSound`). */
  sound: SoundId;
  /**
   * Points d'écoute représentatifs (au moins un, sauf lit global) : chacun est le centre d'une tuile ou d'une pose
   * du groupe (médoïde, jamais un barycentre tombé dans le vide). La
   * voix est placée au point le plus proche de l'écoute.
   */
  points: Pt[];
  /** Emprise en tuiles (rectangle inclusif des tuiles et poses référencées) ; `null` pour un lit global. */
  extent: { x0: number; y0: number; x1: number; y1: number } | null;
  refs: EmitterRef[];
  /** Rayon d'écoute en tuiles : au-delà du point le plus proche, gain nul. */
  radius: number;
  /** Niveau de base, 0..1 (taille du groupe comprise). */
  level: number;
  /** Priorité entière, plus haute = plus importante (SND-2). */
  priority: number;
  /** Nombre de sources brutes (tuiles ou poses) réunies dans ce groupe. */
  size: number;
}

/**
 * Réglages par genre : son, couche, forme, rayon d'écoute, niveau de base, priorité. Propositions, à juger à l'écoute.
 * Les ponctuels tirés par un émetteur (oiseaux, poissons) jouent à `SCATTER_PRIORITY`, sous toute boucle.
 */
export interface KindRule { sound: SoundId; layer: EmitterLayer; shape: EmitterShape; radius: number; level: number; priority: number }

export const KIND_RULES: Readonly<Record<EmitterKind, KindRule>> = Object.freeze({
  bed: { sound: 'bed.plains.day', layer: 'bed', shape: 'global', radius: Infinity, level: 1, priority: 10 },
  wind: { sound: 'bed.wind', layer: 'bed', shape: 'global', radius: Infinity, level: 1, priority: 9 },
  rain: { sound: 'bed.rain', layer: 'bed', shape: 'global', radius: Infinity, level: 1, priority: 9 },
  cataclysm: { sound: 'loop.cataclysm.crater', layer: 'loop', shape: 'point', radius: 16, level: 0.7, priority: 8 },
  rapids: { sound: 'loop.rapids', layer: 'loop', shape: 'point', radius: 12, level: 0.85, priority: 8 },
  fire: { sound: 'loop.fire', layer: 'loop', shape: 'point', radius: 9, level: 0.65, priority: 7 },
  lava: { sound: 'loop.lava', layer: 'loop', shape: 'area', radius: 10, level: 0.7, priority: 7 },
  river: { sound: 'loop.river', layer: 'loop', shape: 'line', radius: 9, level: 0.55, priority: 6 },
  mouth: { sound: 'loop.mouth', layer: 'loop', shape: 'point', radius: 9, level: 0.6, priority: 6 },
  brazier: { sound: 'loop.brazier', layer: 'loop', shape: 'point', radius: 6, level: 0.4, priority: 5 },
  lake: { sound: 'loop.lake', layer: 'loop', shape: 'area', radius: 8, level: 0.4, priority: 5 },
  // ponctuels : priorité la plus basse, ils ne volent jamais une voix (chapitre 11, § c, règle 3)
  grove: { sound: 'evt.birds', layer: 'scatter', shape: 'area', radius: 12, level: 0.5, priority: 0 },
  torch: { sound: 'loop.torch', layer: 'loop', shape: 'point', radius: 5, level: 0.35, priority: 4 },
  leaves: { sound: 'loop.leaves', layer: 'loop', shape: 'line', radius: 7, level: 0.35, priority: 3 },
  well: { sound: 'loop.well', layer: 'loop', shape: 'point', radius: 5, level: 0.3, priority: 3 },
  shrine: { sound: 'loop.shrine', layer: 'loop', shape: 'point', radius: 6, level: 0.3, priority: 3 },
  reeds: { sound: 'loop.reeds', layer: 'loop', shape: 'area', radius: 5, level: 0.3, priority: 2 },
  cloth: { sound: 'loop.cloth', layer: 'loop', shape: 'area', radius: 6, level: 0.3, priority: 2 },
  lantern: { sound: 'loop.lantern', layer: 'loop', shape: 'point', radius: 4, level: 0.2, priority: 1 }
});

/** Priorité d'un ponctuel (oiseau, poisson, tonnerre) : la plus basse ; un ponctuel prend une place libre ou rien. */
export const SCATTER_PRIORITY = 0;

/** Pièces du kit qui sonnent (identifiants du manifeste `kit-manifest.json` ; témoin : chacune y existe). */
export const PIECE_SOUNDS: Readonly<Record<string, EmitterKind[]>> = Object.freeze({
  'gen.campfire': ['fire'],
  'gen.gatepost.palisade': ['brazier', 'cloth'], // brasero et bannière au sommet du mât
  'gen.gatepost.fence': ['lantern', 'cloth'],    // lanterne sur potence et petite bannière
  'gen.gatepost.stone': ['cloth'],               // mât à bannière
  'dgn.torch.lit': ['torch'],
  'hlw.lantern.standing': ['lantern'],
  'gen.banner': ['cloth'],
  'gen.tent': ['cloth'],
  'gen.tent.large': ['cloth'],
  'gen.well': ['well'],
  'hlw.shrine': ['shrine'],
  'gen.altar': ['shrine'],
  'gen.stele': ['shrine']
});
/** Pièces d'arbre posées (comptent dans les bosquets avec les arbres du semis). */
export const TREE_PIECES: readonly string[] = Object.freeze(['gen.tree.pine', 'gen.tree.leafy', 'hlw.tree.pine', 'hlw.tree.dead']);

/** Réglages du regroupement. */
export const GROUPING = Object.freeze({
  /** Longueur maximale d'un tronçon de rivière (tuiles du tracé) : une voix par tronçon. */
  riverStretch: 12,
  /** Un point d'écoute toutes les `riverPointStep` tuiles du tracé (et la dernière). */
  riverPointStep: 4,
  /** Chute de la surface de l'eau entre deux tuiles successives du tracé qui fait des rapides (cote 0..1). */
  rapidsDrop: 0.04,
  /** Deux rapides à moins de `rapidsGap` tuiles du tracé forment un seul émetteur. */
  rapidsGap: 3,
  /** Rayon des sous-groupes qui donnent les points d'écoute d'une surface (tuiles). */
  pointRadius: 5,
  /** Rayon de regroupement des pièces de même genre (tuiles). */
  pieceRadius: 3,
  /** Rayon de regroupement des toiles d'un camp (tuiles). */
  clothRadius: 5,
  /** Liaison des arbres et des roseaux en bosquet (distance de Tchebychev). */
  clumpLink: 2,
  /** Arbres minimum pour un bosquet. */
  groveMin: 5,
  /** Part minimale d'un biome pour qu'il ait son lit, et nombre maximal de lits de biome. */
  bedShare: 0.15,
  maxBeds: 2,
  /** Exposition (octet) au-delà de laquelle une tuile compte comme exposée au vent. */
  windExposed: 128
});

export interface EmitterOptions {
  /** État d'atmosphère (défaut : état dérivé du secteur, `deriveAtmosphere`). Seuls vent et pluie y sont lus. */
  atmosphere?: AtmosphereState;
  /** Multiplicateur des rayons d'écoute (défaut 1) : réglage d'écoute, mesuré à 1 et 2 par la sonde. */
  radiusScale?: number;
}

export interface EmitterList {
  seed: string;
  chunkX: number;
  chunkY: number;
  emitters: SoundEmitter[];
  /** Sources brutes avant regroupement, par genre (tuiles et poses qui sonnent). */
  raw: Record<EmitterKind, number>;
}

// ---------------------------------------------------------------------------------------------------------
// Outils de regroupement (purs, ordre stable)

const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);

/** Composantes de points liés à distance de Tchebychev ≤ `link`, dans l'ordre du premier point. */
export function clumps(pts: Pt[], link: number): Pt[][] {
  const seen = new Uint8Array(pts.length);
  const out: Pt[][] = [];
  for (let i = 0; i < pts.length; i++) {
    if (seen[i]) continue;
    seen[i] = 1;
    const comp = [i];
    for (let k = 0; k < comp.length; k++) {
      const a = pts[comp[k]];
      for (let j = 0; j < pts.length; j++) {
        if (!seen[j] && Math.max(Math.abs(pts[j].x - a.x), Math.abs(pts[j].y - a.y)) <= link) { seen[j] = 1; comp.push(j); }
      }
    }
    out.push(comp.sort((a, b) => a - b).map(c => pts[c]));
  }
  return out;
}

/** Glouton par meneur : un point non pris absorbe les points non pris à distance ≤ r de lui. */
export function leaderGroups<T extends Pt>(pts: T[], r: number): T[][] {
  const taken = new Uint8Array(pts.length);
  const out: T[][] = [];
  for (let i = 0; i < pts.length; i++) {
    if (taken[i]) continue;
    const g: T[] = [];
    for (let j = i; j < pts.length; j++) if (!taken[j] && dist(pts[j], pts[i]) <= r) { taken[j] = 1; g.push(pts[j]); }
    out.push(g);
  }
  return out;
}

/** Médoïde : le membre le plus proche du barycentre (un point d'écoute est toujours une tuile ou une pose réelle). */
export function medoid<T extends Pt>(g: T[]): T {
  const c = { x: g.reduce((s, p) => s + p.x, 0) / g.length, y: g.reduce((s, p) => s + p.y, 0) / g.length };
  let best = g[0];
  for (const p of g) if (dist(p, c) < dist(best, c) - 1e-9) best = p;
  return best;
}

function extentOf(pts: Pt[]): SoundEmitter['extent'] {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of pts) { x0 = Math.min(x0, Math.floor(p.x)); y0 = Math.min(y0, Math.floor(p.y)); x1 = Math.max(x1, Math.ceil(p.x)); y1 = Math.max(y1, Math.ceil(p.y)); }
  return { x0, y0, x1, y1 };
}

const N4: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const isWet = (t: TileData) => t.isWater || t.fluid === 'WATER';

// ---------------------------------------------------------------------------------------------------------

/** Niveau d'un groupe de `n` sources : la moitié du niveau pour une source seule, plein à `full` sources. */
const groupLevel = (base: number, n: number, full: number) => base * (0.5 + 0.5 * Math.min(1, Math.sqrt(n / full)));

/**
 * Liste déterministe des émetteurs d'une carte. Ordre : lits, puis genres dans l'ordre de `KIND_RULES`, puis ordre de
 * découverte (tuiles ligne par ligne, poses dans l'ordre de pose, rivières dans l'ordre du tracé). Ne modifie pas la
 * carte (NAV-1) et ne tire aucun nombre (DET-2).
 */
export function mapEmitters(map: GeneratedMap, options: EmitterOptions = {}): EmitterList {
  const state = options.atmosphere ?? deriveAtmosphere(atmosphereContext(map));
  const W = map.width, H = map.height;
  const tile = (x: number, y: number) => map.tiles[y]?.[x];
  const out: Omit<SoundEmitter, 'id'>[] = [];
  const raw = Object.fromEntries(Object.keys(KIND_RULES).map(k => [k, 0])) as Record<EmitterKind, number>;
  const add = (kind: EmitterKind, e: Partial<SoundEmitter> & Pick<SoundEmitter, 'points' | 'refs' | 'size'>) => {
    const r = KIND_RULES[kind];
    const scale = options.radiusScale ?? 1;
    const extentPts = [...e.points, ...e.refs.flatMap(ref => (ref.type === 'tile' ? [{ x: ref.x, y: ref.y }] : []))];
    out.push({
      kind, layer: r.layer, shape: r.shape, sound: r.sound, level: r.level, priority: r.priority,
      extent: r.shape === 'global' ? null : extentOf(extentPts),
      ...e,
      radius: (e.radius ?? r.radius) * scale
    });
  };
  const tileRefs = (pts: Pt[]): EmitterRef[] => pts.map(p => ({ type: 'tile', x: p.x, y: p.y }));

  // --- lits : biomes dominants
  const biomeCount: Record<BiomeType, number> = { PLAINS: 0, FOREST: 0, HIGHLANDS: 0, SWAMP: 0 };
  const biomeFirst: Partial<Record<BiomeType, Pt>> = {};
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const b = map.tiles[y][x].biome;
    biomeCount[b]++;
    biomeFirst[b] ??= { x, y };
  }
  const beds = (Object.keys(biomeCount) as BiomeType[])
    .map(b => ({ b, share: biomeCount[b] / (W * H) }))
    .filter(v => v.share >= GROUPING.bedShare)
    .sort((a, b) => b.share - a.share || a.b.localeCompare(b.b))
    .slice(0, GROUPING.maxBeds);
  if (beds.length === 0) { // carte sans biome dominant : le plus étendu
    const b = (Object.keys(biomeCount) as BiomeType[]).sort((a, c) => biomeCount[c] - biomeCount[a])[0];
    beds.push({ b, share: biomeCount[b] / (W * H) });
  }
  const bedTotal = beds.reduce((s, v) => s + v.share, 0);
  for (const { b, share } of beds) {
    raw.bed += biomeCount[b];
    add('bed', { sound: `bed.${b.toLowerCase()}.day`, points: [], refs: tileRefs([biomeFirst[b]!]), level: share / bedTotal, size: biomeCount[b] });
  }

  // --- lit de vent : part des tuiles exposées ; référence = la tuile la plus exposée
  const expo = windExposure(map, state);
  let exposed = 0, best = 0;
  for (let i = 0; i < expo.length; i++) { if (expo[i] >= GROUPING.windExposed) exposed++; if (expo[i] > expo[best]) best = i; }
  raw.wind = exposed;
  add('wind', { points: [], refs: tileRefs([{ x: best % W, y: Math.floor(best / W) }]), level: Math.max(0.2, exposed / (W * H)), size: exposed });

  // --- lit de pluie : selon l'état (la neige n'a pas de lit, elle étouffe les autres : `ambianceMix`)
  if (precipitationKind(state) === 'rain' && state.precipitation > 0) {
    raw.rain = 1;
    add('rain', { points: [], refs: [{ type: 'atmosphere', field: 'precipitation' }], level: state.precipitation / 255, size: 1 });
  }

  // --- cataclysme
  const cat = map.cataclysm;
  if (cat.type !== 'NONE') {
    const p = { x: Math.max(0, Math.min(W - 1, Math.round(cat.centerX))), y: Math.max(0, Math.min(H - 1, Math.round(cat.centerY))) };
    raw.cataclysm = 1;
    add('cataclysm', { sound: `loop.cataclysm.${cat.type.toLowerCase()}`, points: [p], refs: tileRefs([p]), radius: Math.max(KIND_RULES.cataclysm.radius, cat.radius + 6), size: 1 });
  }

  // --- rivières : rapides, tronçons, embouchures (ordre du tracé)
  const rapidsAll: { pts: Pt[] }[] = [];
  const stretches: Pt[][] = [];
  const mouths: Pt[] = [];
  for (const r of map.hydrology.rivers) {
    const tiles = r.tiles.filter(p => tile(p.x, p.y)?.isRiver);
    raw.river += tiles.length;
    for (let i = 0; i < tiles.length; i += GROUPING.riverStretch) stretches.push(tiles.slice(i, i + GROUPING.riverStretch));
    let run: Pt[] = [], lastIdx = -Infinity;
    for (let i = 0; i + 1 < r.tiles.length; i++) {
      const a = tile(r.tiles[i].x, r.tiles[i].y), b = tile(r.tiles[i + 1].x, r.tiles[i + 1].y);
      if (!a?.isRiver || !b || !isWet(b) || a.waterSurface - b.waterSurface < GROUPING.rapidsDrop) continue;
      raw.rapids++;
      if (i - lastIdx > GROUPING.rapidsGap && run.length) { rapidsAll.push({ pts: run }); run = []; }
      run.push(r.tiles[i]);
      lastIdx = i;
    }
    if (run.length) rapidsAll.push({ pts: run });
    const last = r.tiles[r.tiles.length - 1];
    if (r.mouth.kind !== 'edge' && last && tile(last.x, last.y)?.isRiver) { mouths.push(last); raw.mouth++; }
  }
  for (const g of rapidsAll) { const m = g.pts[Math.floor((g.pts.length - 1) / 2)]; add('rapids', { points: [m], refs: tileRefs(g.pts), size: g.pts.length, level: groupLevel(KIND_RULES.rapids.level, g.pts.length, 3) }); }
  for (const s of stretches) {
    const pts = s.filter((_, i) => i % GROUPING.riverPointStep === 0);
    if (s.length > 1 && (s.length - 1) % GROUPING.riverPointStep !== 0) pts.push(s[s.length - 1]);
    add('river', { points: pts, refs: tileRefs(s), size: s.length, level: groupLevel(KIND_RULES.river.level, s.length, GROUPING.riverStretch) });
  }
  for (const p of mouths) add('mouth', { points: [p], refs: tileRefs([p]), size: 1 });

  // --- lacs (et nappe) : une voix par étendue ; points sur la rive
  for (const body of map.hydrology.bodies) {
    if (body.kind === 'river') continue;
    const shore: Pt[] = [];
    let n = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const t = map.tiles[y][x];
      if (t.waterBodyId !== body.id || t.isRiver) continue;
      n++;
      if (N4.some(([dx, dy]) => { const u = tile(x + dx, y + dy); return u && !isWet(u); })) shore.push({ x, y });
    }
    if (!shore.length) continue;
    raw.lake += n;
    const pts = leaderGroups(shore, GROUPING.pointRadius).map(medoid);
    add('lake', { points: pts, refs: tileRefs(pts), size: n, level: groupLevel(KIND_RULES.lake.level, n, 60) });
  }

  // --- lave : une voix par nappe (8-connexe)
  const lavaTiles: Pt[] = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (map.tiles[y][x].fluid === 'LAVA') lavaTiles.push({ x, y });
  raw.lava = lavaTiles.length;
  for (const c of clumps(lavaTiles, 1)) {
    const pts = leaderGroups(c, GROUPING.pointRadius).map(medoid);
    add('lava', { points: pts, refs: tileRefs(pts), size: c.length, level: groupLevel(KIND_RULES.lava.level, c.length, 12) });
  }

  // --- pièces du kit qui sonnent (poses), regroupées par genre
  const byKind = new Map<EmitterKind, (Pt & { index: number; pieceId: string })[]>();
  const treePoses: (Pt & { index: number; pieceId: string })[] = [];
  map.placements.forEach((p, index) => {
    const def = kitPiece(p.pieceId);
    if (!def) return;
    const { w, h } = rotatedSize(def, p.rot);
    const c = { x: p.x + (w - 1) / 2, y: p.y + (h - 1) / 2, index, pieceId: p.pieceId };
    for (const k of PIECE_SOUNDS[p.pieceId] ?? []) { if (!byKind.has(k)) byKind.set(k, []); byKind.get(k)!.push(c); }
    if (TREE_PIECES.includes(p.pieceId)) treePoses.push(c);
  });
  // autels runiques du semis : sanctuaire
  const altarTiles: Pt[] = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (map.tiles[y][x].prop === 'RUNIC_ALTAR') altarTiles.push({ x, y });
  for (const k of ['fire', 'brazier', 'torch', 'well', 'shrine', 'cloth', 'lantern'] as EmitterKind[]) {
    const items = byKind.get(k) ?? [];
    raw[k] += items.length;
    const groups = leaderGroups(items, k === 'cloth' ? GROUPING.clothRadius : GROUPING.pieceRadius);
    for (const g of groups) {
      const m = medoid(g);
      add(k, { points: [{ x: m.x, y: m.y }], refs: g.map(q => ({ type: 'placement', index: q.index, pieceId: q.pieceId })), size: g.length, level: groupLevel(KIND_RULES[k].level, g.length, 3) });
    }
    if (k === 'shrine') {
      raw.shrine += altarTiles.length;
      for (const g of leaderGroups(altarTiles, GROUPING.pieceRadius)) add('shrine', { points: [medoid(g)], refs: tileRefs(g), size: g.length });
    }
  }

  // --- roseaux (semis) : roselières
  const reedTiles: Pt[] = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (map.tiles[y][x].prop === 'REEDS') reedTiles.push({ x, y });
  raw.reeds = reedTiles.length;
  for (const c of clumps(reedTiles, GROUPING.clumpLink)) {
    const pts = leaderGroups(c, GROUPING.pointRadius).map(medoid);
    add('reeds', { points: pts, refs: tileRefs(c), size: c.length, level: groupLevel(KIND_RULES.reeds.level, c.length, 8) });
  }

  // --- bosquets : arbres du semis et arbres posés, liés à 2 tuiles, 5 au moins
  type TreePt = Pt & { ref: EmitterRef };
  const trees: TreePt[] = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (map.tiles[y][x].prop?.startsWith('TREE_')) trees.push({ x, y, ref: { type: 'tile', x, y } });
  for (const t of treePoses) trees.push({ x: t.x, y: t.y, ref: { type: 'placement', index: t.index, pieceId: t.pieceId } });
  for (const c of clumps(trees, GROUPING.clumpLink) as TreePt[][]) {
    if (c.length < GROUPING.groveMin) continue;
    raw.grove += c.length;
    const pts = leaderGroups(c, GROUPING.pointRadius).map(medoid);
    add('grove', { points: pts.map(p => ({ x: p.x, y: p.y })), refs: c.map(t => t.ref), size: c.length, level: groupLevel(KIND_RULES.grove.level, c.length, 20) });
  }

  // --- lisière de forêt : tuile sèche de biome forêt, 4-voisine d'une tuile qui ne l'est pas
  const forest = (t: TileData) => !isWet(t) && t.fluid !== 'LAVA' && t.biome === 'FOREST';
  const edge: Pt[] = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const t = map.tiles[y][x];
    if (forest(t) && N4.some(([dx, dy]) => { const u = tile(x + dx, y + dy); return u && !forest(u); })) edge.push({ x, y });
  }
  raw.leaves = edge.length;
  for (const c of clumps(edge, 1)) {
    if (c.length < 4) continue;
    const pts = leaderGroups(c, GROUPING.pointRadius + 1).map(medoid);
    add('leaves', { points: pts, refs: tileRefs(pts), size: c.length, level: groupLevel(KIND_RULES.leaves.level, c.length, 30) });
  }

  // Ordre final : genres dans l'ordre de KIND_RULES (stable), puis ordre de découverte.
  const order = Object.keys(KIND_RULES) as EmitterKind[];
  const sorted = out.map((e, i) => ({ e, i })).sort((a, b) => order.indexOf(a.e.kind) - order.indexOf(b.e.kind) || a.i - b.i).map(v => v.e);
  const rank: Partial<Record<EmitterKind, number>> = {};
  const emitters = sorted.map(e => { const n = rank[e.kind] ?? 0; rank[e.kind] = n + 1; return { id: `${e.kind}:${n}`, ...e } as SoundEmitter; });
  return { seed: map.seed, chunkX: map.chunkX, chunkY: map.chunkY, emitters, raw };
}

/** Distance de l'écoute à l'émetteur : point d'écoute le plus proche (0 pour un lit global) ; point retenu. */
export function nearestPoint(e: SoundEmitter, at: Pt): { d: number; p: Pt | null } {
  if (e.shape === 'global' || !e.points.length) return { d: 0, p: null };
  let best = e.points[0], bd = dist(best, at);
  for (const p of e.points) { const d = dist(p, at); if (d < bd) { bd = d; best = p; } }
  return { d: bd, p: best };
}

/** Atténuation avec la distance : (1 − (d/R)²)², nulle au-delà du rayon d'écoute. */
export const distanceFalloff = (d: number, radius: number): number => {
  if (!Number.isFinite(radius)) return 1;
  const u = d / radius;
  return u >= 1 ? 0 : (1 - u * u) ** 2;
};

/**
 * SND-1 : erreurs de la liste (vide si la liste est valide). Chaque émetteur a au moins une référence, chaque référence
 * désigne une tuile dans la carte ou une pose existante (même pièce), chaque point d'écoute est dans la carte ; seul
 * un lit de pluie peut renvoyer à l'état d'atmosphère.
 */
export function checkEmitters(map: GeneratedMap, list: Pick<EmitterList, 'emitters'>): string[] {
  const errors: string[] = [];
  const ids = new Set<string>();
  for (const e of list.emitters) {
    if (ids.has(e.id)) errors.push(`${e.id} : identifiant en double`);
    ids.add(e.id);
    if (!e.refs.length) errors.push(`${e.id} : aucune référence (émetteur orphelin)`);
    for (const r of e.refs) {
      if (r.type === 'tile' && !(Number.isInteger(r.x) && Number.isInteger(r.y) && r.x >= 0 && r.y >= 0 && r.x < map.width && r.y < map.height)) errors.push(`${e.id} : tuile (${r.x}, ${r.y}) hors carte`);
      if (r.type === 'placement' && map.placements[r.index]?.pieceId !== r.pieceId) errors.push(`${e.id} : pose ${r.index} (${r.pieceId}) introuvable`);
      if (r.type === 'atmosphere' && e.kind !== 'rain') errors.push(`${e.id} : seule la pluie peut renvoyer à l'atmosphère`);
    }
    if (e.shape !== 'global' && !e.points.length) errors.push(`${e.id} : aucun point d'écoute`);
    for (const p of e.points) if (!(p.x >= 0 && p.y >= 0 && p.x <= map.width - 1 && p.y <= map.height - 1)) errors.push(`${e.id} : point (${p.x}, ${p.y}) hors carte`);
    if (!(e.level > 0 && e.level <= 1)) errors.push(`${e.id} : niveau ${e.level} hors de ]0, 1]`);
  }
  return errors;
}
