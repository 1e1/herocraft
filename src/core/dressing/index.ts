/**
 * [SPEC-DRS-002] Moteur de pose transactionnel : point d'entrée du module d'habillage.
 */
export type { PathCell, PieceDef, Placement, Rot, SocketKind, SupportKind } from './types';
export { blockedCells, footprintCells, haloCells, passageCells, rotatedMask, rotatedSize } from './geometry';
export type { FootprintCell } from './geometry';
export { CAMERA_ALPHA, CAMERA_BETA, DEFAULT_SHADOW_DIRECTION, SHADOW_FACTOR, shadowTiles } from './occlusion';
export { DEFAULT_OCCLUSION, DressingSession, OCCLUSION_PROTECTED, OCCUPANCY, REFUSAL_REASONS } from './session';
export type { DressingOptions, OcclusionOptions, PlaceResult, RefusalReason } from './session';
export { DressingGuard } from './guard';
