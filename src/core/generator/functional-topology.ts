/**
 * [SPEC-TOP-001], [SPEC-TOP-002], [SPEC-TOP-003] Topologie Fonctionnelle HeroQuest Avancée
 * Salles à thème (POIs), couloirs à typologies variées (boyaux sinueux, vastes plaines, défilés)
 * garantissant le passage tactique d'un héros 2x2.
 */
import { PRNG } from '../math/prng';
import { Corridor, CorridorType, FunctionalRoom, Point, RoomPOIType } from '../types';
import { BOARD_PRESETS, BoardLayout, boardConnections } from './board';

export interface TopologyLayout {
  rooms: FunctionalRoom[];
  roomMask: number[][];        // ID de salle (-1 si zone sauvage / mur)
  corridorMask: boolean[][];   // Passages praticables reliant les salles
  barrierMask: boolean[][];    // Murs de crêtes / falaises séparatrices
  chokePoints: { x: number; y: number }[];
  corridorTypes: CorridorType[];
  corridors: Corridor[];          // [SPEC-TOP-004] Topologie exportée
}

const ORTHO = [[1, 0], [-1, 0], [0, 1], [0, -1]];

export class FunctionalTopologyGenerator {
  private prng: PRNG;
  /** [SPEC-MAP-001] Plateau : dimensions et mise à l'échelle de la topologie (défaut : plateau de référence). */
  private board: BoardLayout;

  constructor(prng: PRNG, board: BoardLayout = BOARD_PRESETS.actuel) {
    this.prng = prng;
    this.board = board;
  }

  /**
   * Génère l'armature de salles et couloirs façon HeroQuest avec typologies riches
   */
  public generateLayout(): TopologyLayout {
    const { width, height } = this.board;
    const board = this.board;

    const roomMask: number[][] = Array.from({ length: height }, () => new Array(width).fill(-1));
    const corridorMask: boolean[][] = Array.from({ length: height }, () => new Array(width).fill(false));
    const barrierMask: boolean[][] = Array.from({ length: height }, () => new Array(width).fill(false));
    const chokePoints: { x: number; y: number }[] = [];
    const corridorTypes: CorridorType[] = [];

    // Découpage en grille de cellules (référence : 3x2, 6 salles principales)
    const cols = board.roomCols;
    const rows = board.roomRows;
    const band = board.borderBand;
    const inset = board.centerInset;
    const cellW = (width - 2 * band) / cols;
    const cellH = (height - 2 * band) / rows;

    const rooms: FunctionalRoom[] = [];
    let roomId = 0;

    // Distribution thématique des POIs [SPEC-TOP-002]
    const poiPool: RoomPOIType[] = [
      'ROOM_SPAWN',
      'ROOM_TREASURE_VAULT',
      'ROOM_WORKSHOP_CAMP',
      'ROOM_MONSTER_LAIR',
      'ROOM_CATACLYSM_EPICENTER',
      'ROOM_ANCIENT_SANCTUARY'
    ];

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const minX = Math.floor(band + c * cellW + inset);
        const maxX = Math.floor(band + (c + 1) * cellW - inset);
        const minY = Math.floor(band + r * cellH + inset);
        const maxY = Math.floor(band + (r + 1) * cellH - inset);

        const cx = this.prng.rangeInt(minX, maxX);
        const cy = this.prng.rangeInt(minY, maxY);
        const rx = this.prng.rangeInt(board.radiusX[0], board.radiusX[1]);
        const ry = this.prng.rangeInt(board.radiusY[0], board.radiusY[1]);

        const room: FunctionalRoom = {
          id: roomId,
          name: '',
          poi: 'ROOM_AMBUSH_GLADE',
          centerX: cx,
          centerY: cy,
          radiusX: rx,
          radiusY: ry,
          type: 'WILD_CLEARING',
          cells: [],
          rim: []
        };
        rooms.push(room);
        roomId++;
      }
    }

    // [SPEC-TOP-002] Types de salle tirés par la graine (GEN_VERSION 3) : chaque thème change de place
    // d'une carte à l'autre. Tirage après la géométrie des salles, avant les couloirs.
    // Grille de plus de 6 salles : les salles en surnombre sont des clairières, mélangées avec les thèmes.
    while (poiPool.length < rooms.length) poiPool.push('ROOM_AMBUSH_GLADE');
    this.prng.shuffle(poiPool);
    // [SPEC-MAP-001] Plateau carré : l'atelier (objectif) au centre de la grille, pivot de la caméra.
    if (board.objectiveAtCenter && cols % 2 === 1 && rows % 2 === 1) {
      const center = ((rows - 1) / 2) * cols + (cols - 1) / 2;
      const camp = poiPool.indexOf('ROOM_WORKSHOP_CAMP');
      [poiPool[center], poiPool[camp]] = [poiPool[camp], poiPool[center]];
    }
    rooms.forEach((room, i) => {
      room.poi = poiPool[i] ?? 'ROOM_AMBUSH_GLADE';
      Object.assign(room, FunctionalTopologyGenerator.describe(room.poi));
    });

    // [SPEC-TOP-004] Séparation : deux salles ne se touchent jamais (ni recouvrement, ni 4-voisinage),
    // pour que chaque couloir ait au moins une cellule hors salle et une embouchure de chaque côté.
    this.separateRooms(rooms);

    // Remplit le masque de salle
    for (const room of rooms) {
      for (const { x, y } of this.ellipseTiles(room)) roomMask[y][x] = room.id;
    }

    // Liaisons entre salles avec typologies variées [SPEC-TOP-003]
    // Référence : boyau sinueux 0-1, défilé 1-2, plaine 3-4, boyau 4-5, col 0-3, pont 1-4, passage 2-5,
    // diagonale tortueuse 3-1 (`board.ts`).
    const connections: { from: number; to: number; type: CorridorType }[] = boardConnections(board);

    // Tuiles gravées par chaque couloir (avant retrait des tuiles de salle)
    const stamps: { conn: (typeof connections)[number]; width: number; mask: Uint8Array }[] = [];

    for (const conn of connections) {
      const roomA = rooms[conn.from];
      const roomB = rooms[conn.to];
      if (!roomA || !roomB) continue;

      corridorTypes.push(conn.type);
      const stamp = new Uint8Array(width * height);

      let x = roomA.centerX;
      let y = roomA.centerY;
      const targetX = roomB.centerX;
      const targetY = roomB.centerY;

      // Choke point stratégique au centre du couloir
      const midX = Math.floor((x + targetX) * 0.5);
      const midY = Math.floor((y + targetY) * 0.5);
      chokePoints.push({ x: midX, y: midY });

      // Tracé selon le type de couloir [SPEC-TOP-003]
      const corridorWidth = conn.type === 'CORRIDOR_PLAIN' ? board.plainCorridorRadius : board.corridorRadius; // Rayon r = largeur 2r+1 tuiles
      stamps.push({ conn, width: 2 * corridorWidth + 1, mask: stamp });
      let stepCount = 0;

      while (x !== targetX || y !== targetY) {
        stepCount++;

        // Perturbation sinusoïdale pour les "boyaux tordus"
        let offsetX = 0;
        let offsetY = 0;
        if (conn.type === 'CORRIDOR_WINDING') {
          const wobble = Math.sin(stepCount * 0.45) * 1.6;
          offsetX = Math.round(wobble);
        }

        for (let dy = -corridorWidth; dy <= corridorWidth; dy++) {
          for (let dx = -corridorWidth; dx <= corridorWidth; dx++) {
            const px = x + dx + offsetX;
            const py = y + dy + offsetY;
            if (px >= 1 && px < width - 1 && py >= 1 && py < height - 1) {
              corridorMask[py][px] = true;
              stamp[py * width + px] = 1;
            }
          }
        }

        // Avance vers la cible
        if (x !== targetX && (this.prng.next() < 0.55 || y === targetY)) {
          x += x < targetX ? 1 : -1;
        } else if (y !== targetY) {
          y += y < targetY ? 1 : -1;
        }
      }
    }

    // [SPEC-MAP-001] Option de plateau : couloirs de sortie vers les bords est et ouest, à mi-hauteur.
    if (board.exitCorridors) {
      const r = board.corridorRadius;
      const midY = Math.floor((height - 2) / 2);
      const stamp = (x0: number, y0: number, x1: number, y1: number) => {
        for (let y = Math.min(y0, y1) - r; y <= Math.max(y0, y1) + r; y++) {
          for (let x = Math.min(x0, x1) - r; x <= Math.max(x0, x1) + r; x++) {
            if (x >= 1 && x < width - 1 && y >= 1 && y < height - 1 && roomMask[y][x] === -1) corridorMask[y][x] = true;
          }
        }
      };
      for (const col of [0, cols - 1]) {
        const column = rooms.filter((_, i) => i % cols === col);
        const room = column.reduce((a, b) => (Math.abs(b.centerY - midY) < Math.abs(a.centerY - midY) ? b : a));
        const edgeX = col === 0 ? 1 + r : width - 2 - r;
        stamp(room.centerX, room.centerY, edgeX, room.centerY);
        stamp(edgeX, room.centerY, edgeX, midY);
        stamp(edgeX, midY, col === 0 ? 1 : width - 2, midY);
      }
    }

    // Définition des barrières naturelles (crêtes montagneuses séparatrices)
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (roomMask[y][x] === -1 && !corridorMask[y][x]) {
          barrierMask[y][x] = true;
        }
      }
    }

    // [SPEC-TOP-004] Export : cellules de salle, couloirs hors salles, embouchures, couronnes
    const inBounds = (x: number, y: number) => x >= 0 && y >= 0 && x < width && y < height;
    const corridors: Corridor[] = stamps.map(({ conn, width: w, mask }, id) => {
      const cells: Point[] = [];
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          if (mask[y * width + x] && roomMask[y][x] === -1) cells.push({ x, y });
        }
      }
      const mouths = [conn.from, conn.to].map(rid => ({
        roomId: rid,
        cells: cells.filter(c => ORTHO.some(([dx, dy]) => inBounds(c.x + dx, c.y + dy) && roomMask[c.y + dy][c.x + dx] === rid))
      }));
      return { id, type: conn.type, fromRoomId: conn.from, toRoomId: conn.to, width: w, cells, mouths };
    });

    for (const room of rooms) {
      // Boîte englobante de la salle élargie d'une tuile (la couronne est 8-voisine)
      const x0 = Math.max(0, room.centerX - room.radiusX - 1);
      const x1 = Math.min(width - 1, room.centerX + room.radiusX + 1);
      const y0 = Math.max(0, room.centerY - room.radiusY - 1);
      const y1 = Math.min(height - 1, room.centerY + room.radiusY + 1);
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          if (roomMask[y][x] === room.id) {
            room.cells.push({ x, y });
            continue;
          }
          if (roomMask[y][x] !== -1 || corridorMask[y][x]) continue;
          let touches = false;
          for (let dy = -1; dy <= 1 && !touches; dy++) {
            for (let dx = -1; dx <= 1 && !touches; dx++) {
              touches = inBounds(x + dx, y + dy) && roomMask[y + dy][x + dx] === room.id;
            }
          }
          if (touches) room.rim.push({ x, y });
        }
      }
    }

    return {
      corridors,
      rooms,
      roomMask,
      corridorMask,
      barrierMask,
      chokePoints,
      corridorTypes
    };
  }

  /** Nom et type fonctionnel d'une salle selon son POI. */
  private static describe(poi: RoomPOIType): Pick<FunctionalRoom, 'name' | 'type'> {
    switch (poi) {
      case 'ROOM_SPAWN': return { name: 'Vallon d\'Incursion (Départ)', type: 'SPAWN' };
      case 'ROOM_TREASURE_VAULT': return { name: 'Chambre des Trésors & Reliques', type: 'SANCTUARY' };
      case 'ROOM_WORKSHOP_CAMP': return { name: 'Plateau du Camp & Chantier', type: 'CAMP_SITE' };
      case 'ROOM_MONSTER_LAIR': return { name: 'Tanière du Clan Orque', type: 'WILD_CLEARING' };
      case 'ROOM_CATACLYSM_EPICENTER': return { name: 'Épicentre du Cataclysme', type: 'CATACLYSM_ZONE' };
      case 'ROOM_ANCIENT_SANCTUARY': return { name: 'Sanctuaire Monolithique', type: 'SANCTUARY' };
      default: return { name: 'Clairière Sauvage', type: 'WILD_CLEARING' };
    }
  }

  /** Tuiles d'une salle elliptique, bornées à [1, largeur-2] x [1, hauteur-2]. */
  private ellipseTiles(room: FunctionalRoom): Point[] {
    const tiles: Point[] = [];
    const { centerX: cx, centerY: cy, radiusX: rx, radiusY: ry } = room;
    for (let y = cy - ry; y <= cy + ry; y++) {
      for (let x = cx - rx; x <= cx + rx; x++) {
        if (x >= 1 && x < this.board.width - 1 && y >= 1 && y < this.board.height - 1) {
          const dx = (x - cx) / rx;
          const dy = (y - cy) / ry;
          if (dx * dx + dy * dy <= 1.0) tiles.push({ x, y });
        }
      }
    }
    return tiles;
  }

  /** Vrai si une tuile de b recouvre ou est 4-voisine d'une tuile de a. */
  private roomsTouch(a: FunctionalRoom, b: FunctionalRoom): boolean {
    // Boîtes englobantes trop éloignées : aucun contact possible
    if (Math.abs(a.centerX - b.centerX) > a.radiusX + b.radiusX + 1) return false;
    if (Math.abs(a.centerY - b.centerY) > a.radiusY + b.radiusY + 1) return false;
    const w = this.board.width;
    const near = new Uint8Array(w * this.board.height);
    for (const { x, y } of this.ellipseTiles(a)) {
      near[y * w + x] = 1;
      for (const [dx, dy] of ORTHO) near[(y + dy) * w + (x + dx)] = 1; // x, y ∈ [1, bord-2] : pas de débordement
    }
    return this.ellipseTiles(b).some(({ x, y }) => near[y * w + x] === 1);
  }

  /**
   * Écarte les salles qui se touchent, par ordre d'id, sans tirage PRNG : la salle la plus récente
   * rétrécit d'abord (rayon minimal `board.minRadius`, 3 sur le plateau de référence) sur l'axe qui sépare les deux centres, puis s'éloigne d'une tuile
   * sur cet axe (ou sur l'autre si elle est déjà contre le bord). Seules les salles en contact changent.
   */
  private separateRooms(rooms: FunctionalRoom[]): void {
    const { width, height, minRadius } = this.board;
    for (let j = 1; j < rooms.length; j++) {
      const b = rooms[j];
      for (let iter = 0; ; iter++) {
        const a = rooms.slice(0, j).find(r => this.roomsTouch(r, b));
        if (!a) break;
        if (iter >= 64) throw new Error(`[SPEC-TOP-004] Salles ${a.id} et ${b.id} inséparables`);
        const dx = b.centerX - a.centerX;
        const dy = b.centerY - a.centerY;
        const horizontal = Math.abs(dx) / (a.radiusX + b.radiusX) >= Math.abs(dy) / (a.radiusY + b.radiusY);
        if (horizontal && b.radiusX > minRadius) { b.radiusX--; continue; }
        if (!horizontal && b.radiusY > minRadius) { b.radiusY--; continue; }
        const moveX = (step: number) => {
          const next = Math.max(1 + b.radiusX, Math.min(width - 2 - b.radiusX, b.centerX + step));
          const moved = next !== b.centerX;
          b.centerX = next;
          return moved;
        };
        const moveY = (step: number) => {
          const next = Math.max(1 + b.radiusY, Math.min(height - 2 - b.radiusY, b.centerY + step));
          const moved = next !== b.centerY;
          b.centerY = next;
          return moved;
        };
        const sx = dx >= 0 ? 1 : -1;
        const sy = dy >= 0 ? 1 : -1;
        if (horizontal) {
          if (!moveX(sx)) moveY(sy);
        } else if (!moveY(sy)) {
          moveX(sx);
        }
      }
    }
  }
}
