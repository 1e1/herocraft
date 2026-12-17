/**
 * [SPEC-PRP-001] Générateur de Props, Végétation et Éléments Destructibles
 * Habillage thématique selon les salles HeroQuest (coffres, autels, tonneaux, barricades, filons).
 */
import { PRNG } from '../math/prng';
import { BiomeType, FluidType, FunctionalRoom, MAP_CONFIG, PropType } from '../types';
import { NavigationAnalyzer } from '../navigation/clearance';

export class PropsGenerator {
  private prng: PRNG;

  constructor(prng: PRNG) {
    this.prng = prng;
  }

  /**
   * Distribue les éléments de décor, destructibles et POIs thématiques
   */
  public generateProps(
    heightmap: number[][],
    fluidMap: FluidType[][],
    shallowWaterMap: boolean[][],
    cliffMap: boolean[][],
    dominantBiome: BiomeType[][],
    rooms: FunctionalRoom[],
    corridorMask: boolean[][],
    treeDensity = 0.12
  ): (PropType | null)[][] {
    const width = MAP_CONFIG.WIDTH;
    const height = MAP_CONFIG.HEIGHT;
    const props: (PropType | null)[][] = Array.from({ length: height }, () => new Array(width).fill(null));

    // 1. Habillage thématique spécifique de chaque salle HeroQuest [SPEC-PRP-001]
    for (const room of rooms) {
      const cx = room.centerX;
      const cy = room.centerY;

      if (room.poi === 'ROOM_TREASURE_VAULT') {
        // Coffre au trésor central
        props[cy][cx] = 'TREASURE_CHEST';
        // Caisses et tonneaux destructibles autour
        if (cx - 1 >= 0) props[cy][cx - 1] = 'BARREL';
        if (cx + 1 < width) props[cy][cx + 1] = 'CRATE';
        if (cy - 1 >= 0) props[cy - 1][cx] = 'RUIN_COLUMN';
        if (cy + 1 < height) props[cy + 1][cx] = 'RUIN_COLUMN';
      } else if (room.poi === 'ROOM_MONSTER_LAIR') {
        // Campement orque : Totem central et barricades
        props[cy][cx] = 'MONSTER_TOTEM';
        if (cx - 2 >= 0) props[cy][cx - 2] = 'MONSTER_BARRICADE';
        if (cx + 2 < width) props[cy][cx + 2] = 'MONSTER_BARRICADE';
        if (cy - 1 >= 0 && cx - 1 >= 0) props[cy - 1][cx - 1] = 'BARREL';
      } else if (room.poi === 'ROOM_ANCIENT_SANCTUARY') {
        // Autel runique sacré
        props[cy][cx] = 'RUNIC_ALTAR';
        if (cx - 2 >= 0) props[cy][cx - 2] = 'RUIN_COLUMN';
        if (cx + 2 < width) props[cy][cx + 2] = 'RUIN_COLUMN';
        if (cy - 2 >= 0) props[cy - 2][cx] = 'RUIN_COLUMN';
        if (cy + 2 < height) props[cy + 2][cx] = 'RUIN_COLUMN';
      } else if (room.poi === 'ROOM_AMBUSH_GLADE' || room.poi === 'ROOM_CATACLYSM_EPICENTER') {
        // Filons de minerai récoltables
        if (cx - 1 >= 0) props[cy][cx - 1] = 'ORE_VEIN_IRON';
        if (cx + 1 < width) props[cy][cx + 1] = 'ORE_VEIN_GOLD';
      }
    }

    // Props thématiques des salles, à conserver tels quels
    const isThemed = props.map(row => row.map(p => p !== null));

    // 2. Végétation sauvage et éléments disséminés
    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        // Ne pas écraser les props de salle déjà posés
        if (props[y][x] !== null) continue;

        const fluid = fluidMap[y][x];
        const isShallow = shallowWaterMap[y][x];
        const isCliff = cliffMap[y][x];
        const biome = dominantBiome[y][x];
        const elev = heightmap[y][x];

        // Éléments aquatiques
        if (fluid === 'WATER' && isShallow) {
          if (this.prng.next() < 0.16) {
            props[y][x] = 'REEDS';
          }
          continue;
        }

        // Rien dans l'eau profonde ou la lave ardente
        if (fluid === 'WATER' || fluid === 'LAVA' || isCliff) {
          continue;
        }

        const roll = this.prng.next();

        // Ruines antiques clairsemées
        if (roll < 0.010 && elev > 0.4) {
          props[y][x] = 'RUIN_COLUMN';
          continue;
        }

        // Filons de minerai et rochers
        if (roll < 0.025) {
          props[y][x] = this.prng.next() < 0.4 ? 'ORE_VEIN_IRON' : 'BOULDER';
          continue;
        }

        // Tonneaux ou caisses perdus dans la nature
        if (roll < 0.035) {
          props[y][x] = this.prng.next() < 0.5 ? 'BARREL' : 'CRATE';
          continue;
        }

        // Végétation (arbres)
        let treeChance = treeDensity;
        if (biome === 'FOREST') treeChance *= 1.8;
        if (biome === 'HIGHLANDS') treeChance *= 0.3;
        if (biome === 'SWAMP') treeChance *= 0.9;

        if (this.prng.next() < treeChance) {
          if (biome === 'FOREST') {
            props[y][x] = this.prng.next() < 0.6 ? 'TREE_AUTUMN' : 'TREE_DECIDUOUS';
          } else if (biome === 'HIGHLANDS') {
            props[y][x] = 'TREE_PINE';
          } else if (biome === 'SWAMP') {
            props[y][x] = 'TREE_DECIDUOUS';
          } else {
            props[y][x] = this.prng.next() < 0.75 ? 'TREE_DECIDUOUS' : 'TREE_PINE';
          }
          continue;
        }

        // Fleurs au sol (Plaines BotW)
        if (biome === 'PLAINS' && this.prng.next() < 0.08) {
          props[y][x] = 'FLOWER_CLUSTER';
        }
      }
    }

    // 3. [SPEC-TOP-003] Les couloirs restent dégagés pour le héros 2x2 :
    // aucun obstacle disséminé n'y est conservé (tirage PRNG inchangé ailleurs).
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (corridorMask[y][x] && !isThemed[y][x] && NavigationAnalyzer.isSolidObstacle(props[y][x])) {
          props[y][x] = null;
        }
      }
    }

    return props;
  }
}
