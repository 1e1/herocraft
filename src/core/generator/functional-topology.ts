/**
 * [SPEC-TOP-001], [SPEC-TOP-002], [SPEC-TOP-003] Topologie Fonctionnelle HeroQuest Avancée
 * Salles à thème (POIs), couloirs à typologies variées (boyaux sinueux, vastes plaines, défilés)
 * garantissant le passage tactique d'un héros 2x2.
 */
import { PRNG } from '../math/prng';
import { CorridorType, FunctionalRoom, MAP_CONFIG, RoomPOIType } from '../types';

export interface TopologyLayout {
  rooms: FunctionalRoom[];
  roomMask: number[][];        // ID de salle (-1 si zone sauvage / mur)
  corridorMask: boolean[][];   // Passages praticables reliant les salles
  barrierMask: boolean[][];    // Murs de crêtes / falaises séparatrices
  chokePoints: { x: number; y: number }[];
  corridorTypes: CorridorType[];
}

export class FunctionalTopologyGenerator {
  private prng: PRNG;

  constructor(prng: PRNG) {
    this.prng = prng;
  }

  /**
   * Génère l'armature de salles et couloirs façon HeroQuest avec typologies riches
   */
  public generateLayout(): TopologyLayout {
    const width = MAP_CONFIG.WIDTH;
    const height = MAP_CONFIG.HEIGHT;

    const roomMask: number[][] = Array.from({ length: height }, () => new Array(width).fill(-1));
    const corridorMask: boolean[][] = Array.from({ length: height }, () => new Array(width).fill(false));
    const barrierMask: boolean[][] = Array.from({ length: height }, () => new Array(width).fill(false));
    const chokePoints: { x: number; y: number }[] = [];
    const corridorTypes: CorridorType[] = [];

    // Découpage en grille 3x2 de quadrants (6 salles principales)
    const cols = 3;
    const rows = 2;
    const cellW = (width - 4) / cols;
    const cellH = (height - 4) / rows;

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
        const minX = Math.floor(2 + c * cellW + 2);
        const maxX = Math.floor(2 + (c + 1) * cellW - 2);
        const minY = Math.floor(2 + r * cellH + 2);
        const maxY = Math.floor(2 + (r + 1) * cellH - 2);

        const cx = this.prng.rangeInt(minX, maxX);
        const cy = this.prng.rangeInt(minY, maxY);
        const rx = this.prng.rangeInt(3, 5);
        const ry = this.prng.rangeInt(3, 4);

        const poi = poiPool[roomId] ?? 'ROOM_AMBUSH_GLADE';
        let name = 'Clairière Sauvage';
        let type: FunctionalRoom['type'] = 'WILD_CLEARING';

        switch (poi) {
          case 'ROOM_SPAWN':
            name = 'Vallon d\'Incursion (Départ)';
            type = 'SPAWN';
            break;
          case 'ROOM_TREASURE_VAULT':
            name = 'Chambre des Trésors & Reliques';
            type = 'SANCTUARY';
            break;
          case 'ROOM_WORKSHOP_CAMP':
            name = 'Plateau du Camp & Chantier';
            type = 'CAMP_SITE';
            break;
          case 'ROOM_MONSTER_LAIR':
            name = 'Tanière du Clan Orque';
            type = 'WILD_CLEARING';
            break;
          case 'ROOM_CATACLYSM_EPICENTER':
            name = 'Épicentre du Cataclysme';
            type = 'CATACLYSM_ZONE';
            break;
          case 'ROOM_ANCIENT_SANCTUARY':
            name = 'Sanctuaire Monolithique';
            type = 'SANCTUARY';
            break;
        }

        const room: FunctionalRoom = {
          id: roomId,
          name,
          poi,
          centerX: cx,
          centerY: cy,
          radiusX: rx,
          radiusY: ry,
          type
        };
        rooms.push(room);

        // Remplit le masque de salle
        for (let y = cy - ry; y <= cy + ry; y++) {
          for (let x = cx - rx; x <= cx + rx; x++) {
            if (x >= 1 && x < width - 1 && y >= 1 && y < height - 1) {
              const dx = (x - cx) / rx;
              const dy = (y - cy) / ry;
              if (dx * dx + dy * dy <= 1.0) {
                roomMask[y][x] = roomId;
              }
            }
          }
        }

        roomId++;
      }
    }

    // Liaisons entre salles avec typologies variées [SPEC-TOP-003]
    const connections: { from: number; to: number; type: CorridorType }[] = [
      { from: 0, to: 1, type: 'CORRIDOR_WINDING' }, // Boyau sinueux
      { from: 1, to: 2, type: 'CORRIDOR_GORGE' },   // Défilé rocheux
      { from: 3, to: 4, type: 'CORRIDOR_PLAIN' },   // Vaste plaine
      { from: 4, to: 5, type: 'CORRIDOR_WINDING' }, // Boyau tordu
      { from: 0, to: 3, type: 'CORRIDOR_GORGE' },   // Col de montagne
      { from: 1, to: 4, type: 'CORRIDOR_BRIDGE' },  // Pont naturel / gué
      { from: 2, to: 5, type: 'CORRIDOR_PLAIN' },   // Vaste passage
      { from: 3, to: 1, type: 'CORRIDOR_WINDING' }  // Diagonale tortueuse
    ];

    for (const conn of connections) {
      const roomA = rooms[conn.from];
      const roomB = rooms[conn.to];
      if (!roomA || !roomB) continue;

      corridorTypes.push(conn.type);

      let x = roomA.centerX;
      let y = roomA.centerY;
      const targetX = roomB.centerX;
      const targetY = roomB.centerY;

      // Choke point stratégique au centre du couloir
      const midX = Math.floor((x + targetX) * 0.5);
      const midY = Math.floor((y + targetY) * 0.5);
      chokePoints.push({ x: midX, y: midY });

      // Tracé selon le type de couloir [SPEC-TOP-003]
      const corridorWidth = conn.type === 'CORRIDOR_PLAIN' ? 2 : 1; // Rayon 1 = largeur 3 tuiles, rayon 2 = largeur 5 tuiles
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

    // Définition des barrières naturelles (crêtes montagneuses séparatrices)
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (roomMask[y][x] === -1 && !corridorMask[y][x]) {
          barrierMask[y][x] = true;
        }
      }
    }

    return {
      rooms,
      roomMask,
      corridorMask,
      barrierMask,
      chokePoints,
      corridorTypes
    };
  }
}
