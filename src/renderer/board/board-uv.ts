/**
 * [SPEC-RND-005] Coordonnées monde → texture des cartes de plateau (fonctions pures, testées sans moteur).
 *
 * Les cartes ([SPEC-BRD-001]) sont rangées ligne par ligne, ligne 0 au nord (gy = 0), téléversées sans
 * retournement (`invertY = false`) : la ligne 0 est à v = 0. Le centre du texel s est à la coordonnée de tuile
 * (s + 0,5)/k − 0,5 (k texels par tuile), donc u = (gx + 0,5)/largeur et v = (gy + 0,5)/hauteur, quelle que soit
 * la résolution de la carte (4 ou 2 texels par tuile). Avec gx = wx/CELL + (W − 1)/2 et gy = −wz/CELL + (H − 1)/2
 * (`tileToWorld`) : u = wx/(CELL·W) + 1/2, v = −wz/(CELL·H) + 1/2.
 */
import { CELL_SIZE, SurfaceMap } from '../../core/terrain/surface';

/** (échelle x, échelle z, décalage u, décalage v) : uv = (wx·sx + ou, wz·sz + ov). */
export type BoardUvTransform = readonly [number, number, number, number];

export function boardUvTransform(map: Pick<SurfaceMap, 'width' | 'height'>): BoardUvTransform {
  return [1 / (CELL_SIZE * map.width), -1 / (CELL_SIZE * map.height), 0.5, 0.5];
}

export function worldToBoardUV(t: BoardUvTransform, wx: number, wz: number): { u: number; v: number } {
  return { u: wx * t[0] + t[2], v: wz * t[1] + t[3] };
}

/** Texel (colonne, ligne) qui contient le point uv, pour une carte de `w` × `h` texels (bord inclus). */
export function uvToTexel(u: number, v: number, w: number, h: number): { sx: number; sy: number } {
  return { sx: Math.min(w - 1, Math.max(0, Math.floor(u * w))), sy: Math.min(h - 1, Math.max(0, Math.floor(v * h))) };
}
