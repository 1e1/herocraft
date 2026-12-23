/**
 * [SPEC-BRD-001] Module « plateau » du cœur : les quatre cartes de données (`surface`, `overlay`, `groundState`,
 * `boardLight`) lues par les shaders du terrain, du kit et de l'eau.
 */
export {
  BOARD_SUB,
  LIGHT_SUB,
  KEY_LEVEL,
  LAVA_LIGHT,
  PATH_LEVEL,
  SHADOW_RANGE,
  SHORE_ZERO,
  boardLightSources,
  emitsLight,
  slimOccluder,
  computeBoardMaps,
  decodeSurfaceTexel,
  dirtyTexelRect,
  placementRect,
  recomputeTexelRect,
  updateBoardMaps
} from './board-maps';
export type { BoardLightSource, BoardMaps, BoardMapsOptions, TexelRect, TileRect } from './board-maps';
export { GROUND_LAYER, GROUND_LAYER_COUNT, tileLayerWeights, layerContext } from './layers';
