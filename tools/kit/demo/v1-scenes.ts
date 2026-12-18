/**
 * V1 — scènes de démonstration écrites à la main (hors application) pour juger sur captures :
 * (a) un camp en palissade basse avec ses props, (b) trois enceintes rectangulaires 8×6, une par famille,
 * (c) un village autour d'une place, (d) l'ensemble en vue canonique.
 *
 * La carte est aplanie (une seule altitude, sans eau ni falaise) : on juge le kit, pas le relief.
 * Aucune garantie de pathing ici (c'est le travail du moteur de pose).
 */
import type { GeneratedMap } from '../../../src/core/types';
import type { Placement, Rot } from '../../../src/core/dressing/types';
import { requireKitPiece, rotatedFootprint } from '../../../src/core/dressing/kit';

export type V1FocusKey = 'enclosures' | 'stone' | 'palisade' | 'fence' | 'camp' | 'village';

export interface V1Scene {
  placements: Placement[];
  focus: Record<V1FocusKey, { x: number; y: number }>;
  /** Coin nord-ouest des héros (empreinte 2×2). */
  heroes: { x: number; y: number }[];
}

/** Aplanit toute la carte à une altitude sèche (au-dessus de l'eau), sans fluide ni falaise. */
export function flattenMap(map: GeneratedMap, elevation = 0.45): void {
  for (const row of map.tiles) for (const t of row) {
    t.elevation = elevation;
    t.fluid = 'NONE';
    t.fluidDepth = 0;
    t.isWater = false;
    t.isShallowWater = false;
    t.isRiver = false;
    t.isCliff = false;
    t.slope = 0;
    t.prop = null;
    t.walkable = true;
  }
}

interface Family { wall2: string; wall1: string; corner: string; gate: string }
export const V1_FAMILIES: Record<'stone' | 'palisade' | 'fence', Family> = {
  stone: { wall2: 'dgn.wall.straight', wall1: 'dgn.wall.half', corner: 'dgn.wall.corner', gate: 'gen.gatepost.stone' },
  palisade: { wall2: 'gen.palisade.2', wall1: 'gen.palisade.1', corner: 'gen.palisade.corner', gate: 'gen.gatepost.palisade' },
  fence: { wall2: 'hlw.fence.straight', wall1: 'hlw.fence.1', corner: 'hlw.fence.corner', gate: 'gen.gatepost.fence' }
};

export function buildV1Scene(map: GeneratedMap): V1Scene {
  const W = map.width, H = map.height;
  const occ: boolean[][] = Array.from({ length: H }, () => Array(W).fill(false));
  const out: Placement[] = [];
  const put = (pieceId: string, x: number, y: number, rot: Rot = 0) => {
    const fp = rotatedFootprint(requireKitPiece(pieceId), rot);
    if (x < 0 || y < 0 || x + fp.w > W || y + fp.h > H) throw new Error(`${pieceId} hors carte en (${x}, ${y})`);
    for (let j = 0; j < fp.h; j++) for (let i = 0; i < fp.w; i++) {
      if (occ[y + j][x + i]) throw new Error(`${pieceId} chevauche en (${x + i}, ${y + j})`);
      occ[y + j][x + i] = true;
    }
    out.push({ pieceId, x, y, rot, variant: 0 });
  };

  /**
   * Enceinte rectangulaire x0..x1 × y0..y1 (bords inclus) : quatre vrais angles, modules de 2, module de 1
   * là où la longueur restante est impaire, porte de 3 tuiles au sud encadrée par deux poteaux de porte
   * (à partir de la tuile `gateAt`). Nord (angles compris) en `.tall` si `tallNorth`.
   */
  const enclosure = (f: Family, x0: number, y0: number, x1: number, y1: number, gateAt: number, tallNorth: boolean) => {
    const n = (id: string) => (tallNorth ? `${id}.tall` : id);
    put(f.corner, x0, y1, 0); // sud-ouest : bras nord + est
    put(n(f.corner), x0, y0, 1); // nord-ouest : est + sud
    put(n(f.corner), x1, y0, 2); // nord-est : sud + ouest
    put(f.corner, x1, y1, 3); // sud-est : ouest + nord
    /** Remplit [a, b] d'un côté : modules de 2, puis un module de 1 si la longueur est impaire. */
    const fill = (a: number, b: number, horiz: boolean, fixed: number, id2: string, id1: string) => {
      let t = a;
      while (b - t + 1 >= 2) { put(id2, horiz ? t : fixed, horiz ? fixed : t, horiz ? 0 : 1); t += 2; }
      if (t <= b) put(id1, horiz ? t : fixed, horiz ? fixed : t, horiz ? 0 : 1);
    };
    fill(x0 + 1, x1 - 1, true, y0, n(f.wall2), n(f.wall1));
    fill(y0 + 1, y1 - 1, false, x0, f.wall2, f.wall1);
    fill(y0 + 1, y1 - 1, false, x1, f.wall2, f.wall1);
    // sud : [x0+1 … gateAt−2] murs, gateAt−1 poteau, gateAt … gateAt+2 ouverture, gateAt+3 poteau, puis murs
    if (gateAt - 2 >= x0 + 1) fill(x0 + 1, gateAt - 2, true, y1, f.wall2, f.wall1);
    put(f.gate, gateAt - 1, y1);
    put(f.gate, gateAt + 3, y1);
    if (gateAt + 4 <= x1 - 1) fill(gateAt + 4, x1 - 1, true, y1, f.wall2, f.wall1);
  };

  const heroes: { x: number; y: number }[] = [];
  // (b) trois enceintes 8×6 (x0 … x0+7, y 4 … 9), porte de 3 tuiles au sud, nord en `.tall`
  const row = { y0: 4, y1: 9 };
  const xs = { stone: 3, palisade: 13, fence: 23 } as const;
  for (const [k, x0] of Object.entries(xs) as [keyof typeof xs, number][]) {
    enclosure(V1_FAMILIES[k], x0, row.y0, x0 + 7, row.y1, x0 + 3, true);
    heroes.push({ x: x0 + 3, y: row.y0 + 2 });
  }

  // (a) camp : palissade BASSE partout (1,2), 12 × 7, porte au sud ; tentes, feu, tonneaux, caisses, coffre, banc, lanterne
  {
    const x0 = 35, y0 = 3, x1 = 46, y1 = 9;
    enclosure(V1_FAMILIES.palisade, x0, y0, x1, y1, 40, false);
    put('gen.tent.large', 36, 4);
    put('gen.tent', 40, 4);
    put('dgn.chest', 44, 4);
    put('hlw.lantern.standing', 45, 6);
    put('dgn.barrel.small', 36, 7); put('dgn.barrel.small', 37, 7); put('dgn.barrel.small', 36, 8);
    put('dgn.box.small', 37, 8); put('dgn.box.small', 38, 8);
    put('gen.campfire', 42, 7);
    put('hlw.bench', 44, 8);
    heroes.push({ x: 39, y: 6 });
  }

  // (c) village : place pavée, puits au centre, étal, charrette, maison 2×2, maison 3×3, au nord-ouest de la carte basse
  {
    for (let y = 18; y <= 22; y++) for (let x = 12; x <= 20; x++) if (!(x >= 15 && x <= 16 && y >= 19 && y <= 20)) put('dgn.floor.path', x, y);
    put('gen.well', 15, 19);
    put('gen.house.2', 10, 14);
    put('gen.house.3', 17, 13);
    put('gen.stall', 13, 16);
    put('gen.cart', 21, 20, 1);
    put('dgn.barrel.small', 12, 16);
    put('dgn.box.small', 15, 16);
    put('hlw.lantern.standing', 14, 23);
    put('gen.tree.leafy', 9, 17);
    put('gen.tree.leafy', 22, 14);
    heroes.push({ x: 17, y: 20 });
  }

  const focus: V1Scene['focus'] = {
    enclosures: { x: 17, y: 6.5 },
    stone: { x: 7, y: 6.5 },
    palisade: { x: 17, y: 6.5 },
    fence: { x: 27, y: 6.5 },
    camp: { x: 40.5, y: 6 },
    village: { x: 16, y: 18.5 }
  };
  return { placements: out, focus, heroes };
}
