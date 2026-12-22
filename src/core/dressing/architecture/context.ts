/**
 * [SPEC-DRS-003] Contexte d'habillage d'une salle : géométrie de la salle, sous-graines, et passage
 * obligé de toute pose par `DressingSession.tryPlace` (avec décompte des refus par raison).
 */
import { PRNG } from '../../math/prng';
import { NavigationAnalyzer } from '../../navigation/clearance';
import type { SurfaceOptions } from '../../terrain/surface';
import type { FunctionalRoom, GeneratedMap } from '../../types';
import type { DressingSession } from '../session';
import type { Placement } from '../types';
import { LineTile, Rect, enclosureRect, rectPerimeter } from './audit';

export interface PlaceStats {
  attempts: number;
  refusals: Record<string, number>;
}

export class RoomContext {
  public readonly W: number;
  public readonly H: number;
  /** Tuiles de la salle et de sa couronne (indices y·W + x). */
  public readonly cells: Set<number>;
  public readonly rim: Set<number>;
  /** Boîte d'énumération des candidats. */
  public readonly box: { x0: number; y0: number; x1: number; y1: number };
  /** Cellules des embouchures de couloir de la salle. */
  public readonly mouths: Set<number>;
  /**
   * Allées des portes (calculées à l'ouverture, puis remplacées par l'union de toutes les salles, car deux
   * salles voisines partagent couloirs et couronnes) : pour chaque embouchure, empreinte (salle et couronne) du plus court chemin
   * d'ancres 2×2 qui va de l'embouchure (ancre sans tuile de salle) à une tuile du squelette dans la salle (à
   * défaut, au centre). Aucune pièce bloquante n'y va, mur compris : le héros doit pouvoir franchir CHAQUE
   * porte, pas seulement celle que le squelette emprunte.
   */
  public lanes: Set<number>;
  /** Rectangle de l'enceinte et son pourtour (ligne d'enceinte, sens horaire depuis le nord-ouest). */
  public readonly rect: Rect;
  public readonly line: LineTile[];
  /** Cellules de toutes les salles, de tous les couloirs (partagées entre contextes). */
  public cellsOfRooms: Set<number> = new Set();
  public cellsOfCorridors: Set<number> = new Set();
  /**
   * Ouvertures et poteaux de porte prévus sur les lignes des AUTRES salles (carte d'origine) : la ligne de
   * cette salle ne les bâtit pas.
   */
  public foreignOpenings: Set<number> = new Set();
  public foreignFrames: Set<number> = new Set();
  /**
   * Ouvertures et cadres de porte prévus, et lignes d'enceinte de toutes les salles : aucune pièce bloquante
   * autre qu'un mur n'y va.
   */
  public doorTiles: Set<number> = new Set();
  /** v1.3 — franchissabilité de la carte avant tout habillage (contrôle des goulets, `chokepoints.ts`). */
  public baseWalkable: boolean[][] = [];
  /** Dernier refus du moteur (diagnostic). */
  public lastRefusal = '';

  constructor(
    public readonly map: GeneratedMap,
    public readonly session: DressingSession,
    public readonly room: FunctionalRoom,
    public readonly surface: SurfaceOptions,
    private readonly stats: PlaceStats,
    /** Préfixe des sous-graines : graine de la carte, chunk, niveau du gabarit. */
    private readonly seedPrefix: string
  ) {
    this.W = map.width;
    this.H = map.height;
    this.cells = new Set(room.cells.map(c => c.y * this.W + c.x));
    this.rim = new Set(room.rim.map(c => c.y * this.W + c.x));
    this.mouths = new Set(map.corridors.flatMap(c => c.mouths.filter(m => m.roomId === room.id).flatMap(m => m.cells.map(p => p.y * this.W + p.x))));
    // Allée sur la clearance réelle ; à défaut, sur celle du terrain seul (le semis qui la barre ne sera
    // dégagé que si une pièce s'y pose, ce qui peut suffire à rouvrir la porte).
    const realClearance = map.tiles.map(r => r.map(t => t.clearance));
    const terrainClearance = NavigationAnalyzer.computeClearanceField(map.tiles.map(r => r.map(t =>
      t.walkable || (t.prop !== null && !t.isCliff && t.fluid !== 'LAVA' && !(t.isWater && !t.isShallowWater)))));
    this.lanes = new Set();
    for (const corridor of map.corridors) {
      for (const mouth of corridor.mouths) {
        if (mouth.roomId !== room.id || mouth.cells.length === 0) continue;
        const mouthCells = new Set(mouth.cells.map(p => p.y * this.W + p.x));
        const corridorCells = new Set(corridor.cells.map(p => p.y * this.W + p.x));
        let lane = this.lane(corridorCells, mouthCells, realClearance);
        if (lane.length === 0) lane = this.lane(corridorCells, mouthCells, terrainClearance);
        for (const k of lane) this.lanes.add(k);
      }
    }
    this.rect = enclosureRect(map, room);
    this.line = rectPerimeter(this.W, this.rect);
    // Boîte d'énumération : le rectangle, plus quatre rangées au nord (bâtiments derrière le côté nord).
    this.box = { x0: this.rect.x0, y0: Math.max(0, this.rect.y0 - 4), x1: this.rect.x1, y1: this.rect.y1 };
  }

  /** Sous-graine propre à la salle et à la passe : changer une salle ne décale pas les tirages des autres. */
  public rng(pass: string): PRNG {
    return new PRNG(`${this.seedPrefix}:room${this.room.id}:${pass}`);
  }

  /** Seule voie de pose : le moteur décide. */
  public place(p: Placement): boolean {
    this.stats.attempts++;
    const r = this.session.tryPlace(p);
    if (!r.ok) {
      this.stats.refusals[r.reason] = (this.stats.refusals[r.reason] ?? 0) + 1;
      this.lastRefusal = r.reason;
    }
    return r.ok;
  }

  /** Tuiles de l'allée (BFS en ancres 2×2 dans salle ∪ couronne ∪ couloir, départage par indice). */
  private lane(corridor: Set<number>, mouth: Set<number>, clearance: number[][]): number[] {
    const { W, H, map, cells, rim } = this;
    const quad = (k: number) => [k, k + 1, k + W, k + W + 1];
    const region = (k: number) => cells.has(k) || rim.has(k) || corridor.has(k);
    const valid = (k: number) => {
      const x = k % W;
      const y = (k - x) / W;
      return x <= W - 2 && y <= H - 2 && clearance[y][x] >= 2 && quad(k).every(region);
    };
    const center = this.room.centerY * W + this.room.centerX;
    const inRoomPath = (k: number) => quad(k).every(q => cells.has(q)) &&
      quad(k).some(q => (map.reserved[Math.floor(q / W)][q % W] & 3) !== 0 || q === center);
    const prev = new Map<number, number>();
    const queue: number[] = [];
    // Ancres de départ : celles qui contiennent une cellule de l'embouchure, sans tuile de salle.
    const starts = new Set<number>();
    for (const m of mouth) for (const k of [m, m - 1, m - W, m - W - 1]) if (k >= 0) starts.add(k);
    for (const k of [...starts].sort((a, b) => a - b)) {
      if (valid(k) && quad(k).every(q => !cells.has(q))) { prev.set(k, -1); queue.push(k); }
    }
    for (let i = 0; i < queue.length; i++) {
      const k = queue[i];
      if (inRoomPath(k)) {
        const out: number[] = [];
        for (let c = k; c !== -1; c = prev.get(c)!) out.push(...quad(c).filter(q => cells.has(q) || rim.has(q)));
        return out;
      }
      for (const n of [k - W, k - 1, k + 1, k + W]) {
        if (n < 0 || n >= W * H || prev.has(n) || !valid(n)) continue;
        if (Math.abs((n % W) - (k % W)) > 1) continue;
        prev.set(n, k);
        queue.push(n);
      }
    }
    return [];
  }

  /** Tuile strictement à l'intérieur du rectangle, hors autre salle et hors couloir. */
  public inside(k: number): boolean {
    const x = k % this.W;
    const y = (k - x) / this.W;
    const r = this.rect;
    if (x <= r.x0 || x >= r.x1 || y <= r.y0 || y >= r.y1) return false;
    return !this.cellsOfCorridors.has(k) && (this.cells.has(k) || !this.cellsOfRooms.has(k));
  }

  public neighbours4(k: number): number[] {
    const x = k % this.W;
    const y = (k - x) / this.W;
    const out: number[] = [];
    if (x > 0) out.push(k - 1);
    if (x < this.W - 1) out.push(k + 1);
    if (y > 0) out.push(k - this.W);
    if (y < this.H - 1) out.push(k + this.W);
    return out;
  }
}
