/**
 * [SPEC-WAT-001] & [SPEC-WAT-002] Hydrologie : nappe, lacs à profondeur variable et rivières orientées.
 *
 * Étape 4b du pipeline (`map-generator.ts`), après l'érosion hydraulique (qui comble les cuvettes) et avant les
 * fluides (lave, trempe). Elle creuse le relief (lits de lac et de rivière) et produit l'eau de la carte ;
 * `FluidSimulator` n'y ajoute que la lave. Pure et déterministe : un PRNG dédié (sous-graine `:hydro`), aucun
 * autre aléa, ordres de parcours fixés par l'indice de tuile y·W + x.
 *
 * L'eau s'adapte à la navigation : aucune eau dans les salles ; lacs à au moins `LAKE_MARGIN` tuiles des salles
 * et des couloirs ; une rivière ne traverse un couloir qu'en gué (peu profonde, sans entaille qui ferait une
 * falaise) ; l'eau profonde reste à au moins `DEEP_RIVER_MARGIN` tuiles des salles et des couloirs.
 */
import { PRNG } from '../math/prng';
import { CataclysmFeature, MAP_CONFIG, Point, RiverTrace, WaterBody } from '../types';
import { BORDER_COLUMNS } from '../navigation/nav-skeleton';

/** Distance de Tchebychev minimale entre une tuile de lac et une salle ou un couloir. */
export const LAKE_MARGIN = 3;
/**
 * Bande sans eau ni berge façonnée autour des salles (Tchebychev ≤ 3) : elle couvre les lignes d'enceinte du
 * générateur d'architecture (boîte de la salle élargie d'une tuile, côtés décalés de 2 au plus), où une tuile
 * d'eau ne porte pas de mur et ouvrirait l'enceinte. Une rivière ne la traverse pas.
 */
export const ROOM_WATER_MARGIN = 3;
/** Berges : dénivelé maximal entre deux tuiles voisines autour de l'eau (seuil de falaise : 0,18). */
export const BANK_STEP = 0.12;
/** Poids de la distance au centre dans la croissance d'un lac (altitude par tuile). */
export const LAKE_COMPACTNESS = 0.03;
/** Colonnes gardées sans lac le long des bords est et ouest (sorties, couloirs de sortie, bande `BORDER`). */
export const LAKE_EDGE_MARGIN_X = 6;
/** Profondeur sous la surface : bord du lac (1re couronne), 2e couronne, puis +0,03 par couronne jusqu'au plafond. */
export const LAKE_SHORE_DEPTH = 0.03;
export const LAKE_INNER_DEPTH = 0.08;
export const LAKE_MAX_DEPTH = 0.16;
/** Profondeur d'une rivière : gué près des chemins, chenal profond ailleurs. */
export const RIVER_FORD_DEPTH = 0.03;
export const RIVER_DEEP_DEPTH = 0.07;
/** Distance minimale aux salles et couloirs pour un chenal de rivière profond. */
export const DEEP_RIVER_MARGIN = 3;
/** Entaille maximale (relief au-dessus de la surface de la rivière) d'une tuile de rivière à ≤ 1 tuile d'un chemin. */
export const RIVER_MAX_CUT_NEAR_PATH = 0.08;
/** Surcoût de routage d'une tuile de couloir : une rivière traverse un chemin plutôt que de le longer. */
export const RIVER_PATH_PENALTY = 0.05;
/** Longueur minimale d'une rivière, en tuiles ; repli quand aucune n'y parvient (ruisseau). */
export const RIVER_MIN_LENGTH = 12;
export const RIVER_MIN_LENGTH_FALLBACK = 5;
/** Baisse minimale de la surface entre la source et la dernière tuile : une rivière coule. */
export const RIVER_MIN_DROP = 0.02;

export interface HydrologyInput {
  /** Relief après érosion. Non modifié : le relief creusé est rendu dans `elevation`. */
  heightmap: number[][];
  roomMask: number[][];
  corridorMask: boolean[][];
  cataclysm: CataclysmFeature;
  waterLevel?: number;
}

export interface HydrologyResult {
  /** Relief avec les lits de lac et de rivière creusés. */
  elevation: number[][];
  waterMap: boolean[][];
  shallowWaterMap: boolean[][];
  riverMap: boolean[][];
  /** Profondeur = surface − lit (0 hors de l'eau). */
  waterDepth: number[][];
  /** Cote de la surface de l'eau (0 hors de l'eau). */
  waterSurface: number[][];
  /** Étendue d'eau de la tuile (-1 hors de l'eau). */
  waterBodyId: number[][];
  /** Sens d'écoulement (vecteur orthogonal unitaire) des tuiles de rivière ; (0, 0) ailleurs. */
  flowX: number[][];
  flowY: number[][];
  /** Rang de la tuile dans le tracé de sa rivière (0 = source) ; -1 ailleurs. */
  riverOrder: number[][];
  bodies: WaterBody[];
  rivers: RiverTrace[];
}

const N4: [number, number][] = [[1, 0], [0, 1], [-1, 0], [0, -1]];
const grid = <T>(w: number, h: number, v: T): T[][] => Array.from({ length: h }, () => new Array<T>(w).fill(v));

/** Tas binaire minimal sur (clé, indice) : égalités départagées par le plus petit indice (déterminisme). */
class MinHeap {
  private keys: number[] = [];
  private ids: number[] = [];
  get size(): number { return this.ids.length; }
  private less(a: number, b: number): boolean {
    return this.keys[a] < this.keys[b] || (this.keys[a] === this.keys[b] && this.ids[a] < this.ids[b]);
  }
  private swap(a: number, b: number): void {
    [this.keys[a], this.keys[b]] = [this.keys[b], this.keys[a]];
    [this.ids[a], this.ids[b]] = [this.ids[b], this.ids[a]];
  }
  push(key: number, id: number): void {
    this.keys.push(key);
    this.ids.push(id);
    for (let i = this.ids.length - 1; i > 0;) {
      const p = (i - 1) >> 1;
      if (!this.less(i, p)) break;
      this.swap(i, p);
      i = p;
    }
  }
  pop(): { key: number; id: number } {
    const top = { key: this.keys[0], id: this.ids[0] };
    const k = this.keys.pop()!, id = this.ids.pop()!;
    if (this.ids.length > 0) {
      this.keys[0] = k;
      this.ids[0] = id;
      for (let i = 0; ;) {
        const l = 2 * i + 1, r = l + 1;
        let m = i;
        if (l < this.ids.length && this.less(l, m)) m = l;
        if (r < this.ids.length && this.less(r, m)) m = r;
        if (m === i) break;
        this.swap(i, m);
        i = m;
      }
    }
    return top;
  }
}

export class HydrologyGenerator {
  private prng: PRNG;

  constructor(prng: PRNG) {
    this.prng = prng;
  }

  public generateHydrology(input: HydrologyInput): HydrologyResult {
    const src = input.heightmap;
    const H = src.length;
    const W = src[0].length;
    const N = W * H;
    const waterLevel = input.waterLevel ?? MAP_CONFIG.WATER_LEVEL;
    const shallowMax = MAP_CONFIG.SHALLOW_WATER_MAX_DEPTH;
    const elev = src.map(r => r.slice());
    const idx = (x: number, y: number) => y * W + x;

    // --- Masques : salles, chemins, cataclysme à lave, distances aux chemins, aux salles et au bord ----------
    /** Distance de Tchebychev (8-voisins) aux tuiles qui vérifient `seed`. */
    const chebyshev = (seed: (x: number, y: number) => boolean): Int32Array => {
      const d = new Int32Array(N).fill(-1);
      const queue: number[] = [];
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (seed(x, y)) { d[idx(x, y)] = 0; queue.push(idx(x, y)); }
      for (let q = 0; q < queue.length; q++) {
        const k = queue[q], x = k % W, y = (k - x) / W;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx, ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= W || ny >= H || d[idx(nx, ny)] >= 0) continue;
          d[idx(nx, ny)] = d[k] + 1;
          queue.push(idx(nx, ny));
        }
      }
      return d;
    };
    const distPath = chebyshev((x, y) => input.roomMask[y][x] !== -1 || input.corridorMask[y][x]);
    const distRoom = chebyshev((x, y) => input.roomMask[y][x] !== -1);
    const dRoom = (k: number) => (distRoom[k] < 0 ? 99 : distRoom[k]);
    const dPath = (k: number) => (distPath[k] < 0 ? 99 : distPath[k]);
    const border = (x: number, y: number) => Math.min(x, y, W - 1 - x, H - 1 - y);
    const c = input.cataclysm;
    const lavaZone = (x: number, y: number) => {
      if (c.type === 'VOLCANO') return Math.hypot(x - c.centerX, y - c.centerY) < c.radius * 1.5 + 2;
      if (c.type === 'RIFT') return Math.abs((x - c.centerX) + (y - c.centerY) * 0.75) < 6;
      return false;
    };

    const water = new Uint8Array(N);
    const surface = new Float64Array(N);
    const bodyOf = new Int32Array(N).fill(-1);
    const bodies: WaterBody[] = [];
    const rivers: RiverTrace[] = [];

    // --- 1. Nappe : tuiles sous le niveau d'eau global (aucune au réglage par défaut) ----------------------
    for (let k = 0; k < N; k++) {
      if (bodyOf[k] >= 0 || elev[(k - (k % W)) / W][k % W] > waterLevel) continue;
      const id = bodies.length;
      const stack = [k];
      bodyOf[k] = id;
      let n = 0;
      while (stack.length) {
        const t = stack.pop()!, x = t % W, y = (t - x) / W;
        water[t] = 1;
        surface[t] = waterLevel;
        n++;
        for (const [dx, dy] of N4) {
          const nx = x + dx, ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
          const nk = idx(nx, ny);
          if (bodyOf[nk] >= 0 || elev[ny][nx] > waterLevel) continue;
          bodyOf[nk] = id;
          stack.push(nk);
        }
      }
      bodies.push({ id, kind: 'nappe', surface: waterLevel, tiles: n });
    }

    // --- 2. Lacs : cuvettes creusées loin des chemins, bord peu profond, cœur profond ----------------------
    const nearWater = (x: number, y: number) => {
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        const nx = x + dx, ny = y + dy;
        if (nx >= 0 && ny >= 0 && nx < W && ny < H && water[idx(nx, ny)]) return true;
      }
      return false;
    };
    const lakeable = (x: number, y: number) =>
      dPath(idx(x, y)) >= LAKE_MARGIN && dRoom(idx(x, y)) > ROOM_WATER_MARGIN && border(x, y) >= 3 && x >= LAKE_EDGE_MARGIN_X && x < W - LAKE_EDGE_MARGIN_X && !lavaZone(x, y) && !nearWater(x, y);
    const maxLakes = Math.max(1, Math.round(N / 1100));
    const wantLakes = this.prng.rangeInt(Math.ceil(maxLakes / 2), maxLakes);
    const centers: Point[] = [];
    const candidates: { k: number; score: number }[] = [];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const k = idx(x, y);
      if (dPath(k) >= LAKE_MARGIN + 1 && lakeable(x, y)) candidates.push({ k, score: Math.min(dPath(k), 6) - 4 * elev[y][x] });
    }
    candidates.sort((a, b) => b.score - a.score || a.k - b.k);
    for (let attempt = 0; attempt < 4 * wantLakes && centers.length < wantLakes; attempt++) {
      const free = candidates.filter(({ k }) => {
        const x = k % W, y = (k - x) / W;
        return !water[k] && lakeable(x, y) && centers.every(p => Math.hypot(p.x - x, p.y - y) >= 12);
      }).slice(0, 8);
      if (free.length === 0) break;
      const pick = this.prng.pick(free);
      const cx = pick.k % W, cy = (pick.k - cx) / W;
      centers.push({ x: cx, y: cy });
      const lake = this.growLake(elev, W, H, pick.k, this.prng.rangeInt(18, 42), lakeable);
      if (lake.length < 8) continue;
      this.digLake(lake, elev, W, H, water, surface, bodyOf, bodies);
    }

    // --- 3. Rivières : routage par inondation prioritaire depuis les exutoires (eau, bords) ----------------
    // receiver[k] = tuile aval de k sur le chemin d'exutoire au col le plus bas ; -1 pour un exutoire.
    const passable = (k: number) => dRoom(k) > ROOM_WATER_MARGIN && !lavaZone(k % W, (k - (k % W)) / W);
    const receiver = new Int32Array(N).fill(-2); // -2 : non atteinte
    const heap = new MinHeap();
    for (let k = 0; k < N; k++) {
      const x = k % W, y = (k - x) / W;
      if (water[k]) { receiver[k] = -1; heap.push(surface[k], k); } else if (border(x, y) === 0 && passable(k)) { receiver[k] = -1; heap.push(elev[y][x], k); }
    }
    while (heap.size > 0) {
      const { key, id: k } = heap.pop();
      const x = k % W, y = (k - x) / W;
      for (const [dx, dy] of N4) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const nk = idx(nx, ny);
        if (receiver[nk] !== -2 || !passable(nk)) continue;
        receiver[nk] = k;
        heap.push(Math.max(key, elev[ny][nx]) + (distPath[nk] === 0 ? RIVER_PATH_PENALTY : 0), nk);
      }
    }

    const riverTile = new Int32Array(N).fill(-1); // rivière qui occupe la tuile
    const maxRivers = Math.max(1, Math.round(N / 1440));
    const wantRivers = this.prng.rangeInt(1, maxRivers);
    const sources: number[] = [];
    for (let y = 3; y < H - 3; y++) for (let x = 3; x < W - 3; x++) {
      const k = idx(x, y);
      if (!water[k] && receiver[k] >= 0 && dPath(k) >= 2 && elev[y][x] >= 0.6) sources.push(k);
    }
    sources.sort((a, b) => src[(b - (b % W)) / W][b % W] - src[(a - (a % W)) / W][a % W] || a - b);
    const tried = sources;
    for (let r = 0; r < wantRivers; r++) {
      const candidates = tried.filter(s => riverTile[s] < 0 && rivers.every(rv => Math.hypot(rv.tiles[0].x - (s % W), rv.tiles[0].y - (s - (s % W)) / W) >= 10));
      const planAll = (minLength: number) => candidates
        .map(s => this.planRiver(s, receiver, elev, W, H, water, surface, riverTile, dPath, minLength))
        .filter((p): p is RiverPlan => p !== null);
      // Repli : une carte sans aucune rivière assez longue garde au moins un ruisseau.
      let plans = planAll(RIVER_MIN_LENGTH);
      if (plans.length === 0 && rivers.length === 0) plans = planAll(RIVER_MIN_LENGTH_FALLBACK);
      if (plans.length === 0) break;
      // Préférence : rivière qui alimente un lac, puis la plus longue ; tirage parmi les 4 meilleures.
      plans.sort((a, b) => (b.mouth === 'lake' ? 1 : 0) - (a.mouth === 'lake' ? 1 : 0) || b.path.length - a.path.length || a.path[0] - b.path[0]);
      const plan = this.prng.pick(plans.slice(0, 4));
      const id = bodies.length;
      const tiles: Point[] = [];
      plan.path.forEach((k, i) => {
        const x = k % W, y = (k - x) / W;
        const depth = dPath(k) >= DEEP_RIVER_MARGIN && border(x, y) > BORDER_COLUMNS && i >= 3 ? RIVER_DEEP_DEPTH : RIVER_FORD_DEPTH;
        elev[y][x] = Math.min(elev[y][x], plan.surface[i] - depth);
        water[k] = 1;
        surface[k] = plan.surface[i];
        bodyOf[k] = id;
        riverTile[k] = id;
        tiles.push({ x, y });
      });
      bodies.push({ id, kind: 'river', surface: plan.surface[plan.surface.length - 1], tiles: tiles.length });
      const last = tiles[tiles.length - 1];
      rivers.push({
        id,
        tiles,
        mouth: plan.mouth === 'edge'
          ? { kind: 'edge', bodyId: -1, x: last.x + plan.out[0], y: last.y + plan.out[1] }
          : { kind: plan.mouth, bodyId: bodyOf[plan.outlet], x: plan.outlet % W, y: (plan.outlet - (plan.outlet % W)) / W }
      });
    }

    // --- 4. Berges : l'eau ne crée pas de falaise ---------------------------------------------------------
    this.shapeBanks(elev, W, H, water, k => dPath(k) >= 2 && dRoom(k) > ROOM_WATER_MARGIN);

    // --- 5. Sortie ---------------------------------------------------------------------------------------
    const waterMap = grid(W, H, false), shallowWaterMap = grid(W, H, false), riverMap = grid(W, H, false);
    const waterDepth = grid(W, H, 0), waterSurface = grid(W, H, 0), waterBodyId = grid(W, H, -1);
    const flowX = grid(W, H, 0), flowY = grid(W, H, 0), riverOrder = grid(W, H, -1);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const k = idx(x, y);
      if (!water[k]) continue;
      waterMap[y][x] = true;
      waterSurface[y][x] = surface[k];
      waterDepth[y][x] = surface[k] - elev[y][x];
      shallowWaterMap[y][x] = waterDepth[y][x] <= shallowMax + 1e-12;
      waterBodyId[y][x] = bodyOf[k];
    }
    for (const rv of rivers) {
      rv.tiles.forEach((p, i) => {
        const next = i + 1 < rv.tiles.length ? rv.tiles[i + 1] : rv.mouth;
        riverMap[p.y][p.x] = true;
        riverOrder[p.y][p.x] = i;
        flowX[p.y][p.x] = next.x - p.x;
        flowY[p.y][p.x] = next.y - p.y;
      });
    }
    return { elevation: elev, waterMap, shallowWaterMap, riverMap, waterDepth, waterSurface, waterBodyId, flowX, flowY, riverOrder, bodies, rivers };
  }

  /**
   * Lac : tuiles gagnées par clé croissante depuis le centre, clé = altitude + `LAKE_COMPACTNESS` × distance au
   * centre (lac ramassé plutôt qu'un chapelet le long d'un talweg), sans remonter de plus de 0,12.
   */
  private growLake(elev: number[][], W: number, H: number, start: number, target: number, ok: (x: number, y: number) => boolean): number[] {
    const sx = start % W, sy = (start - sx) / W;
    const h0 = elev[sy][sx];
    const seen = new Set<number>([start]);
    const heap = new MinHeap();
    heap.push(h0, start);
    const out: number[] = [];
    while (heap.size > 0 && out.length < target) {
      const { id: k } = heap.pop();
      if (elev[(k - (k % W)) / W][k % W] > h0 + 0.12) continue;
      out.push(k);
      const x = k % W, y = (k - x) / W;
      for (const [dx, dy] of N4) {
        const nx = x + dx, ny = y + dy;
        const nk = ny * W + nx;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H || seen.has(nk) || !ok(nx, ny)) continue;
        seen.add(nk);
        heap.push(elev[ny][nx] + LAKE_COMPACTNESS * Math.hypot(nx - sx, ny - sy), nk);
      }
    }
    return out;
  }

  /** Creuse le lac : surface juste sous la rive la plus basse, profondeur selon la couronne. */
  private digLake(
    lake: number[], elev: number[][], W: number, H: number,
    water: Uint8Array, surface: Float64Array, bodyOf: Int32Array, bodies: WaterBody[]
  ): void {
    const inLake = new Set(lake);
    let rim = Infinity;
    const ring = new Map<number, number>();
    const q: number[] = [];
    for (const k of lake) {
      const x = k % W, y = (k - x) / W;
      for (const [dx, dy] of N4) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        if (!inLake.has(ny * W + nx)) {
          rim = Math.min(rim, elev[ny][nx]);
          if (!ring.has(k)) { ring.set(k, 1); q.push(k); }
        }
      }
    }
    for (let i = 0; i < q.length; i++) { // couronnes : distance 4-voisine à la rive
      const k = q[i], x = k % W, y = (k - x) / W;
      for (const [dx, dy] of N4) {
        const nk = (y + dy) * W + x + dx;
        if (!inLake.has(nk) || ring.has(nk)) continue;
        ring.set(nk, ring.get(k)! + 1);
        q.push(nk);
      }
    }
    const S = rim - 0.01;
    const id = bodies.length;
    for (const k of lake) {
      const x = k % W, y = (k - x) / W;
      const d = ring.get(k)!;
      const depth = d === 1 ? LAKE_SHORE_DEPTH : Math.min(LAKE_MAX_DEPTH, LAKE_INNER_DEPTH + 0.03 * (d - 2));
      elev[y][x] = S - depth; // lit au profil exact (une cuvette naturelle plus basse est comblée)
      water[k] = 1;
      surface[k] = S;
      bodyOf[k] = id;
    }
    bodies.push({ id, kind: 'lake', surface: S, tiles: lake.length });

  }

  /**
   * Berges : enveloppe de pente autour de l'eau. Chaque tuile sèche façonnable est abaissée à au plus
   * (cote façonnée de sa voisine la plus basse) + `BANK_STEP`, en partant des lits (Dijkstra sur la cote) : la rive
   * descend en pente praticable au lieu d'un cirque de falaises, et l'abaissement s'arrête de lui-même là où le
   * relief est déjà sous l'enveloppe. Hors façonnable (moins de 2 tuiles d'un chemin, abords des salles), le relief
   * ne bouge pas, et une tuile façonnée reste à moins de 0,17 sous une telle voisine (pas de falaise au bord d'un
   * chemin). Ne fait que creuser.
   */
  private shapeBanks(elev: number[][], W: number, H: number, water: Uint8Array, shapeable: (k: number) => boolean): void {
    const N = W * H;
    const floor = new Float64Array(N).fill(-Infinity);
    for (let k = 0; k < N; k++) {
      if (water[k] || !shapeable(k)) continue;
      const x = k % W, y = (k - x) / W;
      for (const [dx, dy] of N4) {
        const nx = x + dx, ny = y + dy;
        const nk = ny * W + nx;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H || water[nk] || shapeable(nk)) continue;
        floor[k] = Math.max(floor[k], elev[ny][nx] - (MAP_CONFIG.CLIFF_THRESHOLD - 0.01));
      }
    }
    const done = new Uint8Array(N);
    const heap = new MinHeap();
    for (let k = 0; k < N; k++) if (water[k]) heap.push(elev[(k - (k % W)) / W][k % W], k);
    while (heap.size > 0) {
      const { key, id: k } = heap.pop();
      if (done[k]) continue;
      done[k] = 1;
      const x = k % W, y = (k - x) / W;
      if (!water[k]) elev[y][x] = key;
      for (const [dx, dy] of N4) {
        const nx = x + dx, ny = y + dy;
        const nk = ny * W + nx;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H || done[nk] || water[nk] || !shapeable(nk)) continue;
        const v = Math.min(elev[ny][nx], Math.max(floor[nk], key + BANK_STEP));
        if (v < elev[ny][nx]) heap.push(v, nk);
      }
    }
  }

  /**
   * Tracé d'une rivière depuis `source` en suivant `receiver` jusqu'à l'eau (lac, nappe, rivière déjà tracée)
   * ou au bord. Surface : minimum courant du relief (l'aval ne remonte jamais), jamais sous celle de l'exutoire.
   * Refusée si elle est trop courte, si sa surface baisse de moins de `RIVER_MIN_DROP`, si elle entaille un chemin ou ses abords au-delà de
   * `RIVER_MAX_CUT_NEAR_PATH`, ou si elle y noie une cuvette (eau profonde près d'un chemin).
   */
  private planRiver(
    source: number, receiver: Int32Array, elev: number[][], W: number, H: number,
    water: Uint8Array, surface: Float64Array, riverTile: Int32Array, dPath: (k: number) => number, minLength: number
  ): RiverPlan | null {
    const path: number[] = [];
    let k = source;
    let outlet = -1;
    for (let guard = 0; guard < W * H; guard++) {
      if (water[k]) { outlet = k; break; }
      path.push(k);
      const r = receiver[k];
      if (r < 0) break; // exutoire de bord
      k = r;
    }
    if (path.length < minLength) return null;
    const floor = outlet >= 0 ? surface[outlet] : -Infinity;
    const s: number[] = [];
    for (let i = 0; i < path.length; i++) {
      const t = path[i], h = elev[(t - (t % W)) / W][t % W];
      s.push(Math.max(floor, Math.min(h, i === 0 ? h : s[i - 1])));
      const near = dPath(t) <= 1;
      if (near && h - s[i] > RIVER_MAX_CUT_NEAR_PATH) return null;
      if (near && s[i] - h > MAP_CONFIG.SHALLOW_WATER_MAX_DEPTH - RIVER_FORD_DEPTH) return null;
    }
    if (s[0] - s[s.length - 1] < RIVER_MIN_DROP) return null; // eau stagnante : pas une rivière
    const last = path[path.length - 1], lx = last % W, ly = (last - lx) / W;
    const out: [number, number] = lx === 0 ? [-1, 0] : lx === W - 1 ? [1, 0] : ly === 0 ? [0, -1] : [0, 1];
    const mouth: RiverPlan['mouth'] = outlet < 0 ? 'edge' : riverTile[outlet] >= 0 ? 'river' : 'lake';
    return { path, surface: s, outlet, mouth, out };
  }
}

interface RiverPlan {
  path: number[];
  surface: number[];
  outlet: number;
  mouth: 'lake' | 'river' | 'edge';
  out: [number, number];
}
