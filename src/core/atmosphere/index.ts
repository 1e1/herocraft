/**
 * [SPEC-ATM-001…006] Module « atmosphère » du cœur (jalon A4 du plan d'ambiance) : état L2 de 12 octets, dérivation
 * déterministe par secteur, transmission au passage de carte, paramètres de rendu, lisibilité (LIS-1, LIS-2), vent.
 * Aucun effet de jeu : rien ici ne lit ni n'écrit `walkable`, `clearance`, les poses ou l'état de règle L1.
 *
 * Point d'entrée du rendu : `atmosphereForMap(map, { maps })` à chaque carte, puis `params` (uniformes),
 * `board.mask` (masque de lisibilité, à la place de `overlay.B`), `gustFactor(state, t)` et `windExposure` au besoin.
 */
import { computeBoardMaps } from '../board';
import type { BoardMaps } from '../board';
import { DEFAULT_SURFACE_OPTIONS, SurfaceOptions } from '../terrain/surface';
import type { GeneratedMap } from '../types';
import { DeriveOptions, atmosphereContext, deriveAtmosphere } from './derive';
import { LegibilityBoard, LegibilityReport, boundAtmosphere, checkAtmosphere, legibilityBoard } from './legibility';
import { AccentLevel, AtmosphereParams, atmosphereParams } from './params';
import { AtmosphereState, encodeAtmosphere } from './state';

export * from './state';
export * from './ramps';
export * from './derive';
export * from './params';
export * from './legibility';
export * from './wind';
export * from './reference';

export interface MapAtmosphereOptions extends DeriveOptions {
  /** Cartes de plateau déjà calculées (sinon calculées ici, ≈ 25 ms). Seul `overlay.B` est lu. */
  maps?: Pick<BoardMaps, 'width' | 'height' | 'overlay'>;
  surface?: SurfaceOptions;
  /** [SPEC-ATM-007] Niveau d'accentuation (défaut `actuel`). */
  accent?: AccentLevel;
}

export interface MapAtmosphere {
  /** État dérivé du secteur, avant le masque de lisibilité. */
  raw: AtmosphereState;
  /** État de la carte, borné par le masque : c'est lui qui est transmis et affiché. */
  state: AtmosphereState;
  /** Les 12 octets de `state`. */
  bytes: Uint8Array;
  params: AtmosphereParams;
  board: LegibilityBoard;
  report: LegibilityReport;
}

/**
 * Atmosphère d'une carte générée. Transmission au passage de carte : l'état de la carte d'arrivée est
 * `atmosphereForMap(carteSuivante).state` ; il ne dépend pas de la carte de départ (voir `derive.ts`) et les
 * plafonds `TRANSITION_LIMITS` bornent l'écart avec elle. Le rendu interpole de l'un à l'autre (chapitre 10 : 3 s).
 */
export function atmosphereForMap(map: GeneratedMap, options: MapAtmosphereOptions = {}): MapAtmosphere {
  const surface = options.surface ?? DEFAULT_SURFACE_OPTIONS;
  const raw = deriveAtmosphere(atmosphereContext(map), options);
  const board = legibilityBoard(map, options.maps ?? computeBoardMaps(map, { surface }), surface);
  const accent = options.accent ?? 'actuel';
  const state = boundAtmosphere(raw, board, accent);
  return { raw, state, bytes: encodeAtmosphere(state), params: atmosphereParams(state, board.relief, accent), board, report: checkAtmosphere(state, board, accent) };
}
