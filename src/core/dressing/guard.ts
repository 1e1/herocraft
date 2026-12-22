/**
 * [SPEC-DRS-002] NAV-5 : la garde d'accessibilité devient une assertion après l'habillage.
 *
 * Avant l'habillage, la garde de `map-generator.ts` taille le relief brut ([SPEC-NAV-004]).
 * Après, elle ne taille plus rien : `audit` rejoue ses tests (objectif, chaque sortie, chaque salle)
 * sur la carte habillée et renvoie les tuiles infranchissables qu'elle AURAIT à tailler, sans
 * modifier la carte. Le pipeline range ce résultat dans `navRepairs.afterDressing`, qui doit rester vide.
 */
import { ReachabilityGuard } from '../navigation/reachability';
import { GeneratedMap, MAP_CONFIG, Point } from '../types';

export class DressingGuard {
  public static audit(map: GeneratedMap): Point[] {
    const W = map.width;
    const H = map.height;
    const hero = MAP_CONFIG.HERO_SIZE;
    const clearance = map.tiles.map(r => r.map(t => t.clearance));
    const goalSets: Point[][] = [
      ReachabilityGuard.objectiveApproaches(map.objective, hero, W, H),
      ...map.exits.map(e => [e.anchor]),
      ...map.rooms.map(r => r.cells.filter(c => c.x <= W - hero && c.y <= H - hero))
    ];
    const failing = goalSets.filter(g => g.length > 0 && !ReachabilityGuard.isReachable(clearance, map.heroSpawn, g));
    if (failing.length === 0) return [];

    // Tout ce qui est infranchissable sans être eau profonde, lave ou falaise compte comme un obstacle
    // posé (prop ou pièce d'habillage) : c'est ce que la garde abattrait.
    const blockers = {
      solidProp: map.tiles.map(r => r.map(t => !t.walkable && !t.isWater && t.fluid !== 'LAVA' && !t.isCliff)),
      deepWater: map.tiles.map(r => r.map(t => t.isWater && !t.isShallowWater)),
      lava: map.tiles.map(r => r.map(t => t.fluid === 'LAVA')),
      cliff: map.tiles.map(r => r.map(t => t.isCliff))
    };
    const seen = new Set<number>();
    const carved: Point[] = [];
    for (const goals of failing) {
      const path = ReachabilityGuard.findCarvePath(blockers, map.heroSpawn, goals);
      for (const p of ReachabilityGuard.footprintTiles(path)) {
        const k = p.y * W + p.x;
        if (!map.tiles[p.y][p.x].walkable && !seen.has(k)) {
          seen.add(k);
          carved.push(p);
        }
      }
    }
    return carved;
  }
}
