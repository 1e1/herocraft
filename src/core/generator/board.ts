/**
 * [SPEC-MAP-001] Taille du plateau et mise à l'échelle de la topologie.
 *
 * Plateau du jeu : `large` (72×40, 6 salles, `DEFAULT_BOARD`). Le préréglage `actuel` (ancien plateau 54×30)
 * reproduit l'ancien générateur au bit près, version de générateur exceptée (témoin `board-identity.test.ts`).
 * Les autres préréglages restent comparables avec les mêmes sondes (`tools/probes/movement-freedom.ts`).
 */
import type { CorridorType } from '../types';

export interface BoardConnection { from: number; to: number; type: CorridorType }

export interface BoardLayout {
  /** Nom du préréglage (informatif). */
  name: string;
  width: number;
  height: number;
  /** Grille de salles : `cols × rows` cellules, une salle par cellule. */
  roomCols: number;
  roomRows: number;
  /** Bande de bord exclue de la grille de salles, en tuiles (2 : la grille couvre [2, largeur-2]). */
  borderBand: number;
  /** Retrait du centre de salle par rapport au bord de sa cellule, en tuiles. */
  centerInset: number;
  /** Rayons tirés (bornes incluses). */
  radiusX: [number, number];
  radiusY: [number, number];
  /** Rayon minimal quand deux salles se touchent et que la plus récente rétrécit. */
  minRadius: number;
  /** Demi-largeur du tampon de couloir : 1 → 3 tuiles, 2 → 5 tuiles, 3 → 7 tuiles. */
  corridorRadius: number;
  /** Demi-largeur des couloirs CORRIDOR_PLAIN. */
  plainCorridorRadius: number;
  /** Couloirs explicites ; absent = grille (voisins horizontaux, verticaux, une diagonale par paire de rangées). */
  connections?: BoardConnection[];
  /** Salle de l'objectif (atelier) forcée au centre de la grille (grilles impaires). */
  objectiveAtCenter: boolean;
  /** Rangée des sorties est/ouest : la plus haute atteignable (`top`) ou la plus proche du milieu (`middle`). */
  exitRows: 'top' | 'middle';
  /**
   * Couloirs de sortie (sans tirage PRNG) : de la salle de la première et de la dernière colonne la plus proche
   * de la mi-hauteur, à l'horizontale jusqu'au bord, puis le long du bord jusqu'à la mi-hauteur. Hors de
   * `TopologyLayout.corridors` (un seul côté relié à une salle) ; seulement dans `corridorMask`.
   */
  exitCorridors: boolean;
  /** Facteur appliqué au rayon des cratères et volcans. */
  cataclysmScale: number;
  /**
   * Centre du cataclysme déplacé au centre de la salle « épicentre » (le tirage du centre est fait quand même) ;
   * sur les plateaux carrés, il ne tombe plus sur l'objectif au centre.
   */
  cataclysmAtEpicenter: boolean;
  /** Gouttes d'érosion hydraulique par défaut (3000 sur 54×30 : même densité par tuile). */
  hydraulicDroplets: number;
}

/** Couloirs du plateau de référence, dans l'ordre historique (l'ordre consomme le PRNG). */
const REFERENCE_CONNECTIONS: BoardConnection[] = [
  { from: 0, to: 1, type: 'CORRIDOR_WINDING' },
  { from: 1, to: 2, type: 'CORRIDOR_GORGE' },
  { from: 3, to: 4, type: 'CORRIDOR_PLAIN' },
  { from: 4, to: 5, type: 'CORRIDOR_WINDING' },
  { from: 0, to: 3, type: 'CORRIDOR_GORGE' },
  { from: 1, to: 4, type: 'CORRIDOR_BRIDGE' },
  { from: 2, to: 5, type: 'CORRIDOR_PLAIN' },
  { from: 3, to: 1, type: 'CORRIDOR_WINDING' }
];

const REFERENCE_AREA = 54 * 30;

export const BOARD_PRESETS = {
  actuel: {
    name: 'actuel', width: 54, height: 30, roomCols: 3, roomRows: 2, borderBand: 2, centerInset: 2,
    radiusX: [3, 5], radiusY: [3, 4], minRadius: 3, corridorRadius: 1, plainCorridorRadius: 2,
    connections: REFERENCE_CONNECTIONS, objectiveAtCenter: false, exitRows: 'top', exitCorridors: false, cataclysmScale: 1, cataclysmAtEpicenter: false,
    hydraulicDroplets: 3000
  },
  /** Témoin : plateau actuel inchangé en taille et en salles, couloirs de 5 et couloirs de sortie. */
  actuelOuvert: {
    name: 'actuel ouvert', width: 54, height: 30, roomCols: 3, roomRows: 2, borderBand: 2, centerInset: 2,
    radiusX: [3, 5], radiusY: [3, 4], minRadius: 3, corridorRadius: 2, plainCorridorRadius: 2,
    connections: REFERENCE_CONNECTIONS, objectiveAtCenter: false, exitRows: 'middle', exitCorridors: true, cataclysmScale: 1, cataclysmAtEpicenter: false,
    hydraulicDroplets: 3000
  },
  large: {
    name: 'large', width: 72, height: 40, roomCols: 3, roomRows: 2, borderBand: 2, centerInset: 4,
    radiusX: [5, 7], radiusY: [5, 6], minRadius: 4, corridorRadius: 2, plainCorridorRadius: 3,
    connections: REFERENCE_CONNECTIONS, objectiveAtCenter: false, exitRows: 'middle', exitCorridors: true,
    cataclysmScale: Math.sqrt((72 * 40) / REFERENCE_AREA), cataclysmAtEpicenter: false, hydraulicDroplets: Math.round((3000 * 72 * 40) / REFERENCE_AREA)
  },
  carre: {
    name: 'carré', width: 64, height: 64, roomCols: 3, roomRows: 3, borderBand: 2, centerInset: 4,
    radiusX: [5, 6], radiusY: [5, 6], minRadius: 4, corridorRadius: 2, plainCorridorRadius: 3,
    objectiveAtCenter: true, exitRows: 'middle', exitCorridors: true, cataclysmScale: 1.25, cataclysmAtEpicenter: true, hydraulicDroplets: Math.round((3000 * 64 * 64) / REFERENCE_AREA)
  },
  grandCarre: {
    name: 'grand carré', width: 80, height: 80, roomCols: 3, roomRows: 3, borderBand: 2, centerInset: 5,
    radiusX: [6, 8], radiusY: [6, 8], minRadius: 5, corridorRadius: 2, plainCorridorRadius: 3,
    objectiveAtCenter: true, exitRows: 'middle', exitCorridors: true, cataclysmScale: 1.5, cataclysmAtEpicenter: true, hydraulicDroplets: Math.round((3000 * 80 * 80) / REFERENCE_AREA)
  }
} as const satisfies Record<string, BoardLayout>;

export type BoardPresetName = keyof typeof BOARD_PRESETS;

/** [SPEC-MAP-001] Plateau du jeu : seul point qui fixe la taille par défaut (`MAP_CONFIG.WIDTH/HEIGHT` en dérivent). */
export const DEFAULT_BOARD = 'large' satisfies BoardPresetName;

/**
 * Plateau effectif : préréglage (défaut `DEFAULT_BOARD`, `large` 72×40), puis `width` / `height` explicites. Seules les dimensions
 * changent alors ; la topologie (grille, rayons, couloirs) reste celle du préréglage.
 */
export function resolveBoard(opts: { board?: BoardPresetName | BoardLayout; width?: number; height?: number }): BoardLayout {
  const base: BoardLayout = typeof opts.board === 'object' ? opts.board : cloneLayout(BOARD_PRESETS[opts.board ?? DEFAULT_BOARD]);
  const width = opts.width ?? base.width;
  const height = opts.height ?? base.height;
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 20 || height < 16) {
    throw new Error(`[SPEC-MAP-001] Plateau ${width}×${height} invalide (entiers, au moins 20×16)`);
  }
  return { ...base, width, height };
}

function cloneLayout(l: BoardLayout): BoardLayout {
  return { ...l, radiusX: [...l.radiusX], radiusY: [...l.radiusY], connections: l.connections?.map(c => ({ ...c })) };
}

/** Types des couloirs générés, en cycle (même mélange que le plateau de référence). */
const TYPE_CYCLE: CorridorType[] = ['CORRIDOR_WINDING', 'CORRIDOR_GORGE', 'CORRIDOR_PLAIN', 'CORRIDOR_BRIDGE'];

/**
 * Couloirs d'une grille `cols × rows` (salle d'indice r·cols + c) : voisins horizontaux rangée par rangée,
 * voisins verticaux, puis une diagonale (rangée r+1, colonne 0) → (rangée r, colonne 1) par paire de rangées,
 * comme le couloir 3 → 1 du plateau de référence.
 */
export function boardConnections(board: BoardLayout): BoardConnection[] {
  if (board.connections) return board.connections;
  const { roomCols: cols, roomRows: rows } = board;
  const out: BoardConnection[] = [];
  const add = (from: number, to: number) => out.push({ from, to, type: TYPE_CYCLE[out.length % TYPE_CYCLE.length] });
  for (let r = 0; r < rows; r++) for (let c = 0; c + 1 < cols; c++) add(r * cols + c, r * cols + c + 1);
  for (let r = 0; r + 1 < rows; r++) for (let c = 0; c < cols; c++) add(r * cols + c, (r + 1) * cols + c);
  if (cols > 1) for (let r = 0; r + 1 < rows; r++) add((r + 1) * cols, r * cols + 1);
  return out;
}
