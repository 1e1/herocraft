/**
 * [SPEC-DRS-001] Contrat de l'habillage : ce qu'est une pièce du kit et ce qu'est une pose.
 *
 * Tout est exprimé en tuiles et en entiers, sauf les hauteurs (unités monde).
 * Le cœur ne connaît une pièce que par ce contrat ; la géométrie reste au rendu.
 */

/** Rotation en quarts de tour horaires vus de dessus (0 = orientation du manifeste). */
export type Rot = 0 | 1 | 2 | 3;

/** 0 = libre, 1 = bloqué, 2 = passage obligé (doit rester franchissable après la pose). */
export type PathCell = 0 | 1 | 2;

/** Sol accepté sous l'empreinte. */
export type SupportKind = 'dry' | 'shore' | 'water';

/** Nature d'une arête de l'empreinte : 'none' (rien à raccorder), sinon un nom de famille ('wall', 'fence'…). */
export type SocketKind = string;

export interface PieceDef {
  /** Identifiant stable, `<source>.<catégorie>.<nom>` (ex. `dgn.wall.straight`, `gen.palisade.2`). */
  id: string;
  /** Empreinte en tuiles à la rotation 0 : `w` le long de x, `h` le long de y. */
  footprint: { w: number; h: number };
  /** `w × h` cellules, ligne par ligne, à la rotation 0. */
  pathMask: PathCell[];
  /** Liseré non constructible autour de l'empreinte, en tuiles. */
  noBuildHalo: number;
  /** Hauteur au-dessus de la base, en unités monde (sert à l'occultation). */
  height: number;
  /** Enfoncement voulu de la base sous la surface, en unités monde (≥ 0). */
  sink: number;
  /** Raccords par arête à la rotation 0 (nord = y décroissant). */
  sockets: { n: SocketKind; e: SocketKind; s: SocketKind; w: SocketKind };
  /** Sols acceptés ; toutes les tuiles de l'empreinte doivent en relever. */
  support: SupportKind[];
  /** Dénivelé maximal toléré sous l'empreinte, en unités monde. */
  maxRelief: number;
  /** Triangles de la pièce (budget [SPEC-SYS-002]). */
  tris: number;
  /** Étiquettes libres : thème, faction, biome, rôle. */
  tags: string[];
  /**
   * Source de lumière ([SPEC-BRD-001], carte `boardLight`) d'une pièce étiquetée `light` : couleur (composantes 0…1),
   * rayon en tuiles autour du centre de l'empreinte, intensité au centre (0…1).
   */
  light?: { r: number; g: number; b: number; radius: number; intensity: number };
}

export interface Placement {
  pieceId: string;
  /** Coin nord-ouest de l'empreinte après rotation, en tuiles. */
  x: number;
  y: number;
  rot: Rot;
  /** Variante visuelle (0 par défaut) ; sans effet sur le pathing. */
  variant: number;
  /** Salle à laquelle la pose appartient, si elle en a une. */
  roomId?: number;
}
