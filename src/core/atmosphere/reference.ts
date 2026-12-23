/**
 * [SPEC-ATM-003] Quatre états de référence, ceux sur lesquels le plan vérifie la lisibilité (LIS-1 à LIS-4 :
 * 6 graines × midi clair, pluie, brume, nuit). Ce sont des états BRUTS (avant le masque de lisibilité), et des points
 * atteignables : chacun est exactement l'état dérivé du secteur (0, 0) d'une graine du jeu (`REFERENCE_POINTS`,
 * témoin `atmosphere.test.ts`). Choisis par la sonde `a4-atmosphere.ts reference` parmi s0…s199 : le midi le moins
 * nuageux, la pluie la plus forte de jour, la brume la plus dense de jour, la nuit la plus proche de minuit.
 */
import { AtmosphereState, decodeAtmosphere } from './state';

export type ReferenceName = 'midi' | 'pluie' | 'brume' | 'nuit';
export const REFERENCE_NAMES: readonly ReferenceName[] = ['midi', 'pluie', 'brume', 'nuit'];

/** Les 12 octets de chaque état de référence. */
export const REFERENCE_BYTES: Readonly<Record<ReferenceName, readonly number[]>> = Object.freeze({
  /** 12 h 30, clair, sans nuage, vent moyen. */
  midi: [50, 0, 0, 52, 154, 0, 0, 81, 1, 75, 54, 254],
  /** 9 h 15, pluie (intensité 0,58), ciel couvert. */
  pluie: [37, 2, 148, 7, 83, 255, 0, 98, 1, 137, 151, 234],
  /** 6 h 45, brume dense (0,49) haute (65 % du relief), nuages épars, vent faible. */
  brume: [27, 4, 0, 25, 63, 113, 124, 166, 1, 204, 33, 87],
  /** 0 h 15, nuit claire. */
  nuit: [1, 0, 0, 27, 165, 0, 0, 119, 1, 188, 161, 68]
});

/** Secteur dont la dérivation donne exactement l'état de référence. */
export const REFERENCE_POINTS: Readonly<Record<ReferenceName, { seed: string; chunkX: number; chunkY: number }>> = Object.freeze({
  midi: { seed: 's90', chunkX: 0, chunkY: 0 },
  pluie: { seed: 's82', chunkX: 0, chunkY: 0 },
  brume: { seed: 's37', chunkX: 0, chunkY: 0 },
  nuit: { seed: 's106', chunkX: 0, chunkY: 0 }
});

export const REFERENCE_ATMOSPHERES: Readonly<Record<ReferenceName, AtmosphereState>> = Object.freeze({
  midi: decodeAtmosphere(Uint8Array.from(REFERENCE_BYTES.midi)),
  pluie: decodeAtmosphere(Uint8Array.from(REFERENCE_BYTES.pluie)),
  brume: decodeAtmosphere(Uint8Array.from(REFERENCE_BYTES.brume)),
  nuit: decodeAtmosphere(Uint8Array.from(REFERENCE_BYTES.nuit))
});
