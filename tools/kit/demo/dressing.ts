/**
 * H4 — habillage de démonstration écrit à la main (hors application) : gabarits fixes posés
 * autour des salles d'une vraie carte, sans moteur de pose. Sert à la mesure K7, pas au jeu :
 * aucune garantie de pathing ici (c'est le travail du moteur de pose H3/H5).
 */
import type { GeneratedMap } from '../../../src/core/types';
import type { Placement, Rot } from '../../../src/core/dressing/types';
import { requireKitPiece, rotatedFootprint } from '../../../src/core/dressing/kit';
import { DEFAULT_SURFACE_OPTIONS, tileTopY } from '../../../src/core/terrain/surface';

export interface DemoDressing {
  placements: Placement[];
  /** Cadres utiles aux caméras de gros plan (en tuiles). */
  focus: Record<'enclosure' | 'camp' | 'ruin' | 'sanctuary' | 'crossing' | 'terrace' | 'corner', { x: number; y: number } | null>;
}

function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function buildDemoDressing(map: GeneratedMap): DemoDressing {
  const W = map.width, H = map.height;
  const occ: boolean[][] = Array.from({ length: H }, () => Array(W).fill(false));
  const out: Placement[] = [];
  const isWater = (x: number, y: number) => map.tiles[y][x].isWater;
  const dry = (x: number, y: number) => !map.tiles[y][x].isWater && map.tiles[y][x].fluid !== 'LAVA';

  /** Pose si l'empreinte est dans la carte, libre, et sur un sol compatible ; renvoie true si posée. */
  const put = (pieceId: string, x: number, y: number, rot: Rot = 0, needDry = true): boolean => {
    const def = requireKitPiece(pieceId);
    const fp = rotatedFootprint(def, rot);
    if (x < 0 || y < 0 || x + fp.w > W || y + fp.h > H) return false;
    for (let j = 0; j < fp.h; j++) for (let i = 0; i < fp.w; i++) {
      if (occ[y + j][x + i]) return false;
      if (needDry && !dry(x + i, y + j)) return false;
    }
    for (let j = 0; j < fp.h; j++) for (let i = 0; i < fp.w; i++) occ[y + j][x + i] = true;
    out.push({ pieceId, x, y, rot, variant: 0 });
    return true;
  };

  /**
   * Enceinte rectangulaire x0..x1 × y0..y1 (tuiles de bord incluses) : poteaux aux coins, modules de 2,
   * demi-module si la longueur est impaire, porte de 3 tuiles au milieu du côté `gate` (poteaux de porte).
   * Le côté nord prend la variante haute (`.tall`), les autres la variante basse par défaut.
   */
  const enclosure = (x0: number, y0: number, x1: number, y1: number, wall: string, half: string | null, post: string, gate: 'n' | 's' | 'e' | 'w', corner: string | null = null) => {
    if (corner) {
      // angle dédié : bras nord + est à rot 0 (coin sud-ouest), tourné d'un quart par coin, horaire
      for (const [cx, cy, rot] of [[x0, y1, 0], [x0, y0, 1], [x1, y0, 2], [x1, y1, 3]] as [number, number, Rot][]) put(cy === y0 ? `${corner}.tall` : corner, cx, cy, rot);
    } else for (const [cx, cy] of [[x0, y0], [x1, y0], [x0, y1], [x1, y1]]) put(post, cx, cy);
    const run = (side: 'n' | 's' | 'e' | 'w') => {
      const horiz = side === 'n' || side === 's';
      const a = horiz ? x0 + 1 : y0 + 1, b = horiz ? x1 - 1 : y1 - 1; // tuiles intérieures du côté
      const fixed = side === 'n' ? y0 : side === 's' ? y1 : side === 'w' ? x0 : x1;
      const id = side === 'n' ? `${wall}.tall` : wall;
      const postId = side === 'n' ? `${post}.tall` : post;
      const spans: [number, number][] = [];
      if (side === gate) {
        const mid = Math.floor((a + b) / 2);
        spans.push([a, mid - 3], [mid + 3, b]);
        // poteaux de porte de part et d'autre de l'ouverture mid−1..mid+1
        for (const g of [mid - 2, mid + 2]) put(postId, horiz ? g : fixed, horiz ? fixed : g);
      } else spans.push([a, b]);
      for (const [s, e] of spans) {
        let t = s;
        while (e - t + 1 >= 2) { put(id, horiz ? t : fixed, horiz ? fixed : t, horiz ? 0 : 1); t += 2; }
        if (t <= e) put(half ? (side === 'n' ? `${half}.tall` : half) : postId, horiz ? t : fixed, horiz ? fixed : t);
      }
    };
    (['n', 's', 'w', 'e'] as const).forEach(run);
  };

  const rooms = map.rooms.filter(r => r.type !== 'CATACLYSM_ZONE').slice().sort((a, b) => b.radiusX * b.radiusY - a.radiusX * a.radiusY);
  const focus: DemoDressing['focus'] = { enclosure: null, camp: null, ruin: null, sanctuary: null, crossing: null, terrace: null, corner: null };
  const clampRect = (cx: number, cy: number, hw: number, hh: number) => {
    const x0 = Math.max(1, Math.min(W - 2 - 2 * hw, cx - hw)), y0 = Math.max(1, Math.min(H - 2 - 2 * hh, cy - hh));
    return { x0, y0, x1: x0 + 2 * hw, y1: y0 + 2 * hh };
  };

  // 1. Village : enceinte de pierre à angles dédiés, porte de 3 tuiles au sud, maisons et tour au nord
  if (rooms[0]) {
    const r = clampRect(Math.round(rooms[0].centerX), Math.round(rooms[0].centerY), 6, 5);
    focus.enclosure = { x: (r.x0 + r.x1) / 2, y: (r.y0 + r.y1) / 2 };
    focus.corner = { x: r.x0 + 0.5, y: r.y1 - 0.5 };
    enclosure(r.x0, r.y0, r.x1, r.y1, 'dgn.wall.straight', 'dgn.wall.half', 'dgn.pillar', 's', 'dgn.wall.corner');
    put('gen.house.3', r.x0 + 1, r.y0 + 1);
    put('hex.house.small', r.x0 + 5, r.y0 + 1);
    put('gen.tower', r.x1 - 2, r.y0 + 1);
    put('hex.house.small', r.x1 - 3, r.y0 + 5, 3);
    const mid = Math.floor((r.x0 + r.x1) / 2);
    for (let y = r.y1 - 1; y >= r.y0 + 4; y--) put('dgn.floor.path', mid, y);
    put('gen.bush', r.x0 + 3, r.y1 - 1);
    put('gen.tree.leafy', r.x1 - 1, r.y1 - 1);
    for (let i = 0; i < 2; i++) put('dgn.barrel.small', r.x0 + 1, r.y0 + 5 + i);
    put('dgn.box.small', r.x0 + 2, r.y0 + 5);
    put('hlw.bench', r.x0 + 3, r.y0 + 7);
    put('hlw.lantern.standing', mid - 1, r.y1 - 2);
    put('hlw.lantern.standing', mid + 1, r.y1 - 2);
    put('dgn.chest', mid + 2, r.y0 + 4);
  }
  // 2. Camp en palissade, porte à l'ouest : tentes, feu, tonneaux, caisses, bannières
  if (rooms[1]) {
    const r = clampRect(Math.round(rooms[1].centerX), Math.round(rooms[1].centerY), 5, 4);
    focus.camp = { x: (r.x0 + r.x1) / 2, y: (r.y0 + r.y1) / 2 };
    enclosure(r.x0, r.y0, r.x1, r.y1, 'gen.palisade.2', null, 'gen.palisade.post', 'w');
    const cx = Math.round((r.x0 + r.x1) / 2), cy = Math.round((r.y0 + r.y1) / 2);
    put('gen.campfire', cx, cy);
    put('gen.tent.large', r.x0 + 1, r.y0 + 1);
    put('gen.tent', r.x0 + 5, r.y0 + 1);
    put('gen.totem', r.x1 - 3, r.y0 + 2);
    put('gen.tent', r.x1 - 2, r.y0 + 1, 1);
    put('gen.shelter', r.x1 - 2, r.y1 - 3);
    for (let i = 0; i < 3; i++) put('dgn.barrel.small', r.x0 + 3 + i, r.y1 - 1);
    for (let i = 0; i < 2; i++) put('dgn.box.small', r.x1 - 4 + i, r.y1 - 1);
    put('gen.banner', r.x0 - 1, cy - 2);
    put('gen.banner', r.x0 - 1, cy + 2);
    put('dgn.torch.lit', cx + 2, cy);
  }
  // 3. Ruine : colonnade entière / brisée, murs cassés, gravats, tombes, arbres morts
  if (rooms[2]) {
    const cx = Math.round(rooms[2].centerX), cy = Math.round(rooms[2].centerY);
    focus.ruin = { x: cx, y: cy };
    for (let i = 0; i < 4; i++) {
      put(i % 2 ? 'gen.column.broken' : 'gen.column.full', cx - 3 + 2 * i, cy - 2);
      put(i % 2 ? 'gen.column.full' : 'gen.column.broken', cx - 3 + 2 * i, cy + 2);
    }
    put('dgn.wall.broken.tall', cx - 4, cy - 4);
    put('dgn.wall.broken', cx + 1, cy - 4);
    put('dgn.wall.broken', cx - 5, cy, 1);
    put('dgn.rubble', cx + 4, cy - 1);
    put('dgn.rubble', cx - 1, cy + 3);
    put('hlw.gravestone', cx - 1, cy);
    put('hlw.fence.broken', cx + 1, cy + 4);
    put('hlw.fence.pillar', cx + 3, cy + 4);
    put('hlw.tree.dead', cx + 5, cy + 3);
    put('hlw.tree.dead', cx - 5, cy + 3);
    put('dgn.torch.lit', cx, cy + 1);
  }
  // 4. Sanctuaire : autel, piliers, clôture basse avec porte, lanternes
  if (rooms[3]) {
    const r = clampRect(Math.round(rooms[3].centerX), Math.round(rooms[3].centerY), 5, 4);
    focus.sanctuary = { x: (r.x0 + r.x1) / 2, y: (r.y0 + r.y1) / 2 };
    enclosure(r.x0, r.y0, r.x1, r.y1, 'hlw.fence.straight', null, 'hlw.fence.pillar', 'e');
    const cx = Math.round((r.x0 + r.x1) / 2) - 1, cy = Math.round((r.y0 + r.y1) / 2) - 1;
    put('hlw.shrine', cx, cy - 1);
    put('gen.stele', cx - 2, cy - 1);
    put('gen.stele', cx + 3, cy - 1);
    put('gen.altar', cx, cy + 2);
    put('dgn.chest', cx - 3, cy + 2);
    put('dgn.chest', cx + 3, cy + 2);
    for (const [dx, dy] of [[-2, 1], [3, 1]]) put('dgn.pillar', cx + dx, cy + dy);
    put('hlw.lantern.standing', cx - 1, cy + 1);
    put('hlw.lantern.standing', cx + 2, cy + 1);
  }

  // 5. Franchissements : pont sur la plus courte traversée d'eau (3 rangées), puis quais
  let bridge: { x: number; y: number; n: number; vertical: boolean } | null = null;
  for (let y = 1; y + 2 < H - 1; y++) for (let x = 1; x < W - 2; x++) {
    // horizontal : terre en x, eau de x+1 à x+k, terre en x+k+1, sur 3 rangées
    if (!dry(x, y) || !dry(x, y + 1) || !dry(x, y + 2)) continue;
    let k = 0;
    while (x + 1 + k < W && [0, 1, 2].every(d => isWater(x + 1 + k, y + d))) k++;
    if (k >= 2 && k <= 8 && x + 1 + k < W && [0, 1, 2].every(d => dry(x + 1 + k, y + d))) {
      const n = Math.ceil(k / 2);
      if (!bridge || n < bridge.n) bridge = { x: x + 1, y, n, vertical: false };
    }
  }
  if (bridge) {
    focus.crossing = { x: bridge.x + bridge.n, y: bridge.y + 1 };
    for (let i = 0; i < bridge.n; i++) put('gen.bridge.2', bridge.x + 2 * i, bridge.y, 0, false);
  }
  let docks = 0;
  for (let y = 1; y + 1 < H - 1 && docks < 3; y++) {
    for (let x = 1; x + 1 < W - 1; x++) {
      if (![[0, 0], [1, 0], [0, 1], [1, 1]].every(([i, j]) => isWater(x + i, y + j))) continue;
      if (!(dry(x - 1, y) && dry(x - 1, y + 1))) continue; // rive à l'ouest
      if (put('gen.dock.2', x, y, 0, false)) {
        put('gen.dock.2', x + 2, y, 0, false);
        if (!focus.crossing) focus.crossing = { x: x + 1, y: y + 1 };
        docks++;
        y += 3;
        break;
      }
    }
  }

  // 5 bis. Relief en terrasses : marches posées sur la terrasse basse, bord haut contre la terrasse
  // d'un palier au-dessus (rotation = sens de la montée : 0 nord, 1 est, 2 sud, 3 ouest), puis socles
  // sur des dalles plates voisines. Choix : le groupe de marches le plus dense de la carte.
  {
    const STEP = 0.475, top = (x: number, y: number) => tileTopY(map, x, y, { ...DEFAULT_SURFACE_OPTIONS, terraceMode: true });
    const inMap = (x: number, y: number) => x >= 1 && y >= 1 && x < W - 1 && y < H - 1;
    const ok = (x: number, y: number) => inMap(x, y) && dry(x, y) && !map.tiles[y][x].isCliff && !occ[y][x];
    // montée vers (dx, dy) ; la marche occupe deux tuiles basses côte à côte perpendiculairement
    const DIRS: [Rot, number, number][] = [[0, 0, -1], [1, 1, 0], [2, 0, 1], [3, -1, 0]];
    const cands: { x: number; y: number; rot: Rot }[] = [];
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) for (const [rot, dx, dy] of DIRS) {
      const px = dy !== 0 ? 1 : 0, py = dx !== 0 ? 1 : 0; // seconde tuile de la marche
      const lo = [[x, y], [x + px, y + py]], hi = lo.map(([a, b]) => [a + dx, b + dy]);
      if (![...lo, ...hi].every(([a, b]) => ok(a, b))) continue;
      const l = top(x, y);
      if (lo.some(([a, b]) => Math.abs(top(a, b) - l) > 1e-6) || hi.some(([a, b]) => Math.abs(top(a, b) - l - STEP) > 1e-6)) continue;
      cands.push({ x: Math.min(x, x + px), y: Math.min(y, y + py), rot });
    }
    let best: { x: number; y: number } | null = null, bestN = 0;
    for (const c of cands) {
      const n = cands.filter(d => Math.abs(d.x - c.x) <= 6 && Math.abs(d.y - c.y) <= 5).length;
      if (n > bestN) { bestN = n; best = c; }
    }
    if (best) {
      focus.terrace = { x: best.x + 1, y: best.y };
      let placed = 0;
      for (const c of cands) if (Math.abs(c.x - best.x) <= 6 && Math.abs(c.y - best.y) <= 5 && placed < 4 && put('gen.stairs.1', c.x, c.y, c.rot)) placed++;
      // socles sur des dalles plates proches (toutes les tuiles au même palier)
      const flat = (x: number, y: number, w: number) => {
        for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) if (!ok(x + i, y + j) || Math.abs(top(x + i, y + j) - top(x, y)) > 1e-6) return false;
        return true;
      };
      let p2 = 0, p3 = 0;
      for (let r = 2; r <= 8 && (p2 < 2 || p3 < 1); r++) for (let y = best.y - r; y <= best.y + r; y++) for (let x = best.x - r; x <= best.x + r; x++) {
        if (p3 < 1 && flat(x, y, 3) && put('gen.plinth.3', x, y)) p3++;
        else if (p2 < 2 && flat(x, y, 2) && put('gen.plinth.2', x, y)) p2++;
      }
    }
  }

  // 6. Nature : semis déterministe sur le sol sec restant, sans eau ni falaise
  const r = rng(1234);
  const nature: [string, number][] = [['gen.tree.leafy', 0.3], ['gen.tree.pine', 0.25], ['gen.bush', 0.2], ['gen.rock.medium', 0.1], ['gen.rock.large', 0.05], ['gen.rock', 0.07], ['hlw.tree.dead', 0.03]];
  const TARGET = 300;
  for (let pass = 0; pass < 4 && out.length < TARGET; pass++) {
    for (let y = 1; y < H - 1 && out.length < TARGET; y++) for (let x = 1; x < W - 1 && out.length < TARGET; x++) {
      const t = map.tiles[y][x];
      if (t.isCliff || t.roomId !== undefined || r() > 0.22) continue;
      let u = r(), id = nature[0][0];
      for (const [n, p] of nature) { if (u < p) { id = n; break; } u -= p; }
      put(id, x, y, (Math.floor(r() * 4) as Rot));
    }
  }
  return { placements: out, focus };
}
