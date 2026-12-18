/**
 * [SPEC-BLD-003], [SPEC-BLD-004] Moteur de Construction et Validation de Gabarit
 * Valide en temps réel la constructibilité et mute la NavGrid dynamiquement.
 */
import { GeneratedMap, ObjectiveType, PlacedBuilding, StructureDefinition, StructureType } from '../types';
import { NavigationAnalyzer } from '../navigation/clearance';

export const STRUCTURE_CATALOG: Record<StructureType, StructureDefinition> = {
  STRUCTURE_CAMP: {
    type: 'STRUCTURE_CAMP',
    name: 'Campement Fortifié',
    width: 3,
    height: 3
  },
  STRUCTURE_PIROGUE: {
    type: 'STRUCTURE_PIROGUE',
    name: 'Cale & Pirogue Côtière',
    width: 2,
    height: 4,
    requiresWater: true
  },
  STRUCTURE_AIRSHIP: {
    type: 'STRUCTURE_AIRSHIP',
    name: 'Plateforme d\'Aéronef',
    width: 4,
    height: 4,
    minElevation: 0.48
  },
  STRUCTURE_PALISADE: {
    type: 'STRUCTURE_PALISADE',
    name: 'Palissade Défensive',
    width: 1,
    height: 1
  }
};

/** [SPEC-DRS-002] NAV-8 : structure que le joueur bâtit sur l'objectif, ancrée en (objective.x, objective.y). */
export const OBJECTIVE_STRUCTURE: Record<ObjectiveType, StructureType> = {
  CAMP: 'STRUCTURE_CAMP',
  SHELTER: 'STRUCTURE_CAMP',
  PIROGUE: 'STRUCTURE_PIROGUE',
  AIRSHIP: 'STRUCTURE_AIRSHIP'
};

export interface BuildValidationResult {
  valid: boolean;
  reason?: string;
  waterTileCount: number;
  landTileCount: number;
  avgElevation: number;
}

export class BuildingSystem {
  /**
   * [SPEC-BLD-004] Valide l'empreinte au sol d'une structure avant la pose
   */
  public static canBuild(
    type: StructureType,
    originX: number,
    originY: number,
    mapData: GeneratedMap
  ): BuildValidationResult {
    const def = STRUCTURE_CATALOG[type];
    const width = mapData.width;
    const height = mapData.height;

    // 1. Limites de la carte
    if (originX < 1 || originX + def.width > width - 1 || originY < 1 || originY + def.height > height - 1) {
      return { valid: false, reason: 'Hors limites de la carte', waterTileCount: 0, landTileCount: 0, avgElevation: 0 };
    }

    let waterCount = 0;
    let landCount = 0;
    let minElev = Infinity;
    let maxElev = -Infinity;
    let totalElev = 0;

    for (let dy = 0; dy < def.height; dy++) {
      for (let dx = 0; dx < def.width; dx++) {
        const tx = originX + dx;
        const ty = originY + dy;
        const tile = mapData.tiles[ty][tx];

        totalElev += tile.elevation;
        if (tile.elevation < minElev) minElev = tile.elevation;
        if (tile.elevation > maxElev) maxElev = tile.elevation;

        if (tile.isWater) {
          waterCount++;
        } else {
          landCount++;
        }

        // Vérification d'obstacle solide existant
        if (NavigationAnalyzer.isSolidObstacle(tile.prop)) {
          return {
            valid: false,
            reason: 'Emplacement obstrué par un arbre ou un rocher',
            waterTileCount: waterCount,
            landTileCount: landCount,
            avgElevation: totalElev / (dx + 1 + dy * def.width)
          };
        }

        // [SPEC-DRS-002] Habillage : ni sur une empreinte (même ses cellules libres) ni dans un liseré.
        // Le joueur n'est PAS soumis au masque `reserved` : barricader un goulot est du jeu.
        if (mapData.dressingOccupancy?.[ty]?.[tx]) {
          return {
            valid: false,
            reason: 'Emplacement occupé par le décor',
            waterTileCount: waterCount,
            landTileCount: landCount,
            avgElevation: totalElev / (dx + 1 + dy * def.width)
          };
        }

        // Lave active : rien ne s'y construit
        if (tile.fluid === 'LAVA') {
          return {
            valid: false,
            reason: 'Impossible de bâtir sur une coulée de lave',
            waterTileCount: waterCount,
            landTileCount: landCount,
            avgElevation: totalElev / (dx + 1 + dy * def.width)
          };
        }

        // Terre ferme non praticable = déjà occupée (bâtiment posé)
        if (!tile.walkable && !tile.isWater) {
          return {
            valid: false,
            reason: 'Emplacement déjà occupé',
            waterTileCount: waterCount,
            landTileCount: landCount,
            avgElevation: totalElev / (dx + 1 + dy * def.width)
          };
        }

        // Vérification falaise abrupte
        if (tile.isCliff) {
          return {
            valid: false,
            reason: 'Terrain trop abrupt (falaise infranchissable)',
            waterTileCount: waterCount,
            landTileCount: landCount,
            avgElevation: totalElev / (dx + 1 + dy * def.width)
          };
        }
      }
    }

    const tileCount = def.width * def.height;
    const avgElevation = totalElev / tileCount;
    const elevDelta = maxElev - minElev;

    // 2. Règles spécifiques par type de structure
    if (type === 'STRUCTURE_CAMP') {
      if (waterCount > 0) {
        return { valid: false, reason: 'Un campement doit être bâti sur la terre ferme', waterTileCount: waterCount, landTileCount: landCount, avgElevation };
      }
      if (elevDelta > 0.09) {
        return { valid: false, reason: `Terrain trop irrégulier (dénivelé : ${(elevDelta * 100).toFixed(0)}%)`, waterTileCount: waterCount, landTileCount: landCount, avgElevation };
      }
    } else if (type === 'STRUCTURE_PIROGUE') {
      // Pirogue côtière : nécessite au moins 2 tuiles d'eau et 2 tuiles de terre pour l'amarrage
      if (waterCount < 2 || landCount < 2) {
        return { valid: false, reason: 'Nécessite d\'être placé sur la rive (eau + terre)', waterTileCount: waterCount, landTileCount: landCount, avgElevation };
      }
    } else if (type === 'STRUCTURE_AIRSHIP') {
      if (waterCount > 0) {
        return { valid: false, reason: 'L\'aéronef nécessite un plateau terrestre sec', waterTileCount: waterCount, landTileCount: landCount, avgElevation };
      }
      if (avgElevation < (def.minElevation ?? 0.48)) {
        return { valid: false, reason: 'L\'aéronef doit être perché sur un haut plateau pour décoller', waterTileCount: waterCount, landTileCount: landCount, avgElevation };
      }
      if (elevDelta > 0.08) {
        return { valid: false, reason: 'Le plateau de lancement doit être plat', waterTileCount: waterCount, landTileCount: landCount, avgElevation };
      }
    } else if (type === 'STRUCTURE_PALISADE') {
      if (waterCount > 0) {
        return { valid: false, reason: 'Impossible de planter une palissade dans l\'eau', waterTileCount: waterCount, landTileCount: landCount, avgElevation };
      }
    }

    return {
      valid: true,
      waterTileCount: waterCount,
      landTileCount: landCount,
      avgElevation
    };
  }

  /**
   * [SPEC-BLD-003] Pose une structure et recalcule immédiatement la NavGrid & Clearance
   */
  public static placeBuilding(
    type: StructureType,
    originX: number,
    originY: number,
    mapData: GeneratedMap
  ): PlacedBuilding | null {
    const validation = this.canBuild(type, originX, originY, mapData);
    if (!validation.valid) return null;

    const def = STRUCTURE_CATALOG[type];
    const building: PlacedBuilding = {
      id: `bld_${type}_${originX}_${originY}`,
      type,
      x: originX,
      y: originY,
      width: def.width,
      height: def.height
    };

    // Marquer les tuiles comme occupées / bloquées
    for (let dy = 0; dy < def.height; dy++) {
      for (let dx = 0; dx < def.width; dx++) {
        const tx = originX + dx;
        const ty = originY + dy;
        mapData.tiles[ty][tx].walkable = false;
        mapData.tiles[ty][tx].clearance = 0;
        mapData.tiles[ty][tx].buildable = false;
        // La palissade bloque la case
        if (type === 'STRUCTURE_PALISADE') {
          mapData.tiles[ty][tx].prop = 'BOULDER'; // Considéré comme obstacle solide
        }
      }
    }

    // Recalcul instantané du champ de dégagement (Clearance Field) pour le pathfinding 2x2
    const walkableMatrix = mapData.tiles.map(row => row.map(t => t.walkable));
    const newClearance = NavigationAnalyzer.computeClearanceField(walkableMatrix);

    for (let y = 0; y < mapData.height; y++) {
      for (let x = 0; x < mapData.width; x++) {
        mapData.tiles[y][x].clearance = newClearance[y][x];
      }
    }

    return building;
  }
}
