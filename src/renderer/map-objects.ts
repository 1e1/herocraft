/**
 * [V1-semis] Objets posés sur le terrain d'une carte : semis (`tile.prop`), poses d'habillage, héros.
 * Séquence partagée par `DioramaScene` (navigateur) et les témoins `NullEngine`, pour que les tests
 * suivent le chemin réellement emprunté par l'application.
 */
import type { GeneratedMap } from '../core/types';
import type { SurfaceOptions } from '../core/terrain/surface';
import type { DisplayMode } from './terrain-mesh';
import type { PropsRenderer } from './props-mesh';
import type { KitRenderer } from './kit/kit-renderer';
import type { BuildingRenderer } from './building-renderer';

export interface MapObjectRenderers {
  props: PropsRenderer;
  /** Le rendu du kit que `props` utilise aussi (maillages sources partagés). */
  kit: KitRenderer;
  buildings: BuildingRenderer;
}

/** Remplace tous les objets de la carte précédente par ceux de `map`. */
export function loadMapObjects(r: MapObjectRenderers, map: GeneratedMap, mode: DisplayMode, surface: SurfaceOptions): void {
  // Une seule source de mode et de paliers pour le terrain et tous les objets.
  r.props.setSurfaceOptions(surface);
  r.buildings.setSurfaceOptions(surface);
  r.kit.setSurfaceOptions(surface);
  r.kit.clear(); // avant le semis : vide aussi ses instances libres
  r.props.clear();
  r.buildings.clear();
  // Si on est en mode BotW standard, on affiche la végétation et les accessoires
  if (mode === 'BOTW_DIORAMA') r.props.renderProps(map);
  // [H4] Habillage du kit : boîtes de repli tant que le kit n'est pas chargé
  r.kit.renderPlacements(map, map.placements);
  // Affichage du héros 2x2 à sa position de spawn
  r.props.renderHeroPawn(map.heroSpawn.x, map.heroSpawn.y, map);
}

/**
 * Réaffiche le semis après un changement de `tile.prop` en jeu (pose d'un bâtiment…). Les tuiles
 * couvertes par un bâtiment posé ne montrent pas leur prop. Les maillages sources encore utiles sont
 * gardés ; aucun matériau n'est créé.
 */
export function refreshMapProps(r: MapObjectRenderers, map: GeneratedMap): void {
  const covered = r.buildings.coveredTiles();
  r.props.renderProps(map, covered.size ? (x, y) => covered.has(y * map.width + x) : undefined);
}
