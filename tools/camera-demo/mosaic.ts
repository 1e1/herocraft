/**
 * MAQUETTE caméra — plateau agrandi artificiellement (critère C5), tant que le cœur ne sait pas
 * générer une autre taille que 54×30 dans cette branche.
 *
 * Mosaïque 2×2 en miroir d'une carte générée : (w, h) → (2w, 2h). Les miroirs gardent le relief continu
 * aux coutures (la tuile de bord est dupliquée). Poses d'habillage et salles sont recopiées et réfléchies ;
 * le dégagement (`clearance`) est recalculé sur la grande grille. Le héros part du spawn du quart
 * nord-ouest, l'objectif est celui du quart sud-est. Les pièces asymétriques réfléchies ne sont qu'approchées
 * (rotation miroir) : c'est un banc d'essai pour la caméra, pas une carte jouable.
 */
import type { GeneratedMap, TileData, FunctionalRoom } from '../../src/core/types';
import type { Placement, Rot } from '../../src/core/dressing/types';
import { kitPiece, rotatedFootprint } from '../../src/core/dressing/kit';

export function mirrorMosaic(m: GeneratedMap): GeneratedMap {
  const w = m.width, h = m.height, W = 2 * w, H = 2 * h;
  const sx = (X: number) => (X < w ? X : 2 * w - 1 - X);
  const sy = (Y: number) => (Y < h ? Y : 2 * h - 1 - Y);
  const tiles: TileData[][] = Array.from({ length: H }, (_, Y) => Array.from({ length: W }, (_, X) => ({ ...m.tiles[sy(Y)][sx(X)], x: X, y: Y })));
  // dégagement recalculé (même règle que NavigationAnalyzer.computeClearanceField, dimensions lues ici)
  for (let y = H - 1; y >= 0; y--) for (let x = W - 1; x >= 0; x--) {
    const t = tiles[y][x];
    const free = m.tiles[sy(y)][sx(x)].clearance > 0;
    t.clearance = !free ? 0 : x === W - 1 || y === H - 1 ? 1 : 1 + Math.min(tiles[y][x + 1].clearance, tiles[y + 1][x].clearance, tiles[y + 1][x + 1].clearance);
  }
  const quads = [[false, false], [true, false], [false, true], [true, true]] as const;
  const placements: Placement[] = [];
  for (const [mx, my] of quads) for (const p of m.placements) {
    const def = kitPiece(p.pieceId);
    const fp = def ? rotatedFootprint(def, p.rot) : { w: 1, h: 1 };
    let rot: number = p.rot;
    if (mx) rot = (4 - rot) % 4;            // miroir est-ouest approché par une rotation
    if (my) rot = (6 - rot) % 4;            // miroir nord-sud
    placements.push({ ...p, rot: rot as Rot, x: mx ? 2 * w - p.x - fp.w : p.x, y: my ? 2 * h - p.y - fp.h : p.y });
  }
  const rooms: FunctionalRoom[] = [];
  let id = 0;
  for (const [mx, my] of quads) for (const r of m.rooms) {
    rooms.push({ ...r, id: id++, centerX: mx ? 2 * w - 1 - r.centerX : r.centerX, centerY: my ? 2 * h - 1 - r.centerY : r.centerY, cells: [], rim: [] });
  }
  const o = m.objective;
  const map: GeneratedMap = {
    ...m,
    width: W, height: H, tiles, placements, rooms,
    dressingOccupancy: Array.from({ length: H }, (_, Y) => Array.from({ length: W }, (_, X) => m.dressingOccupancy[sy(Y)][sx(X)])),
    reserved: Array.from({ length: H }, (_, Y) => Array.from({ length: W }, (_, X) => m.reserved[sy(Y)][sx(X)])),
    objective: { ...o, x: 2 * w - o.x - o.width, y: 2 * h - o.y - o.height },
    exits: [], corridors: []
  };
  return map;
}
