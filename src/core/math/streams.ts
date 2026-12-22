/**
 * [SPEC-BRD-001] DET-2 — deux flux aléatoires distincts (plan d'ambiance, § 4.2).
 *
 * `simulation` : l'aléa des règles (futur état L1, boucle de jeu). `ambiance` : l'aléa de la présentation
 * (cartes de plateau, plus tard particules et scintillement). Les deux dérivent de la même graine par des
 * sous-graines séparées (`<graine>:simulation`, `<graine>:ambiance`) : aucun tirage de l'un ne décale l'autre.
 * Le générateur de carte garde ses propres flux (`map-generator.ts`), inchangés.
 *
 * Règle : le code d'ambiance ne reçoit et ne crée que des flux `ambiance` ; il ne tire jamais dans le flux de
 * simulation. Les fonctions d'ambiance qui acceptent un flux vérifient son genre (`requireStream`).
 */
import { PRNG } from './prng';

export type StreamKind = 'simulation' | 'ambiance';

export class RandomStream {
  private readonly prng: PRNG;

  constructor(public readonly kind: StreamKind, seed: string) {
    this.prng = new PRNG(`${seed}:${kind}`);
  }

  /** Nombre dans [0, 1). */
  next(): number {
    return this.prng.next();
  }

  /** Entier non signé sur 32 bits. */
  nextUint32(): number {
    return Math.floor(this.prng.next() * 4294967296) >>> 0;
  }
}

export const simulationStream = (seed: string): RandomStream => new RandomStream('simulation', seed);
export const ambianceStream = (seed: string): RandomStream => new RandomStream('ambiance', seed);

/** Lève une erreur si le flux n'est pas du genre attendu (garde structurelle de DET-2). */
export function requireStream(stream: RandomStream, kind: StreamKind): RandomStream {
  if (stream.kind !== kind) throw new Error(`flux aléatoire « ${stream.kind} » reçu là où « ${kind} » est exigé`);
  return stream;
}
