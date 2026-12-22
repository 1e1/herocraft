/**
 * MAQUETTE caméra — occultation pour une direction de caméra quelconque.
 *
 * Deux tests, sans toucher au cœur :
 * - « pied » : généralisation de VIS-1. `shadowTiles` du cœur (`src/core/dressing/occlusion.ts`) accepte déjà une
 *   direction et un facteur ; on lui passe la direction horizontale caméra → pièce et le facteur cot(élévation)
 *   de la caméra vue depuis la pièce (au lieu de la direction canonique et de 1,5). Un héros est caché au pied
 *   si une tuile de son empreinte 2×2 tombe dans l'ombre d'une pièce plus haute que 1,2.
 * - « torse » : segment caméra → point du héros à 1,5 au-dessus de sa base, contre la boîte de chaque pièce
 *   plus haute que 1,2 (empreinte × [base, base + hauteur]). Plus proche de « le héros disparaît ».
 */
import type { GeneratedMap } from '../../src/core/types';
import type { Placement } from '../../src/core/dressing/types';
import { kitPiece, rotatedFootprint, lowVariantOf, KIT_LOW_HEIGHT_CAP } from '../../src/core/dressing/kit';
import { shadowTiles } from '../../src/core/dressing/occlusion';
import { legacyPropPoses } from '../../src/core/dressing/legacy-props';
import { footprintBaseY, footprintCenterWorld, tileTopY, tileToWorld } from '../../src/core/terrain/surface';
import { SURFACE } from './scenarios';
import type { V3 } from './polar-camera';

export interface Occluder {
  id: string;
  /** Cellules de l'empreinte (tuiles). */
  cells: { x: number; y: number }[];
  /** Boîte monde. */
  x0: number; x1: number; z0: number; z1: number; y0: number; y1: number;
  height: number;
  /** pose d'habillage ou semis */
  kind: 'pose' | 'semis';
}

/** Remplace les variantes `.tall` par leur variante basse (même empreinte). */
export function lowerPlacements(pl: readonly Placement[]): Placement[] {
  return pl.map(p => (p.pieceId.endsWith('.tall') ? { ...p, pieceId: lowVariantOf(p.pieceId) } : p));
}

export function occludersOf(map: GeneratedMap, placements: readonly Placement[], withSemis: boolean): Occluder[] {
  const out: Occluder[] = [];
  for (const p of placements) {
    const def = kitPiece(p.pieceId);
    if (!def || def.height <= KIT_LOW_HEIGHT_CAP) continue;
    const fp = rotatedFootprint(def, p.rot);
    const c = footprintCenterWorld(map, p.x, p.y, fp.w, fp.h);
    const base = footprintBaseY(map, p.x, p.y, fp.w, fp.h, SURFACE) - def.sink;
    const cells = [];
    for (let dy = 0; dy < fp.h; dy++) for (let dx = 0; dx < fp.w; dx++) cells.push({ x: p.x + dx, y: p.y + dy });
    out.push({ id: p.pieceId, cells, x0: c.x - fp.w / 2, x1: c.x + fp.w / 2, z0: c.z - fp.h / 2, z1: c.z + fp.h / 2, y0: base, y1: base + def.sink + def.height, height: def.height, kind: 'pose' });
  }
  if (withSemis) {
    for (const s of legacyPropPoses(map)) {
      if (!s.pieceId) continue;
      const def = kitPiece(s.pieceId);
      if (!def) continue;
      const h = def.height * s.scale;
      if (h <= KIT_LOW_HEIGHT_CAP) continue;
      const c = tileToWorld(map, s.x, s.y);
      const half = Math.max(0.5, (Math.max(def.footprint.w, def.footprint.h) * s.scale) / 2);
      const base = tileTopY(map, s.x, s.y, SURFACE) - s.sink;
      out.push({ id: s.pieceId, cells: [{ x: s.x, y: s.y }], x0: c.x - half, x1: c.x + half, z0: c.z - half, z1: c.z + half, y0: base, y1: base + s.sink + h, height: h, kind: 'semis' });
    }
  }
  return out;
}

/** Le segment a → b coupe-t-il la boîte ? (méthode des dalles) */
function segmentHitsBox(a: V3, b: V3, o: Occluder): boolean {
  let t0 = 0, t1 = 1;
  const d = [b.x - a.x, b.y - a.y, b.z - a.z], s = [a.x, a.y, a.z], lo = [o.x0, o.y0, o.z0], hi = [o.x1, o.y1, o.z1];
  for (let i = 0; i < 3; i++) {
    if (Math.abs(d[i]) < 1e-9) { if (s[i] < lo[i] || s[i] > hi[i]) return false; continue; }
    let ta = (lo[i] - s[i]) / d[i], tb = (hi[i] - s[i]) / d[i];
    if (ta > tb) [ta, tb] = [tb, ta];
    t0 = Math.max(t0, ta); t1 = Math.min(t1, tb);
    if (t0 > t1) return false;
  }
  return t1 > 0 && t0 < 1;
}

export interface HeroOcclusion { foot: boolean; torso: boolean; byFoot: string | null; byTorso: string | null }

/**
 * Occultation d'un héros (ancre 2×2 `anchor`, base monde `base`) vue de l'œil `eye`.
 * Seules les pièces à moins de `reach` tuiles sont examinées.
 */
export function heroOcclusion(map: GeneratedMap, occ: Occluder[], eye: V3, anchor: { x: number; y: number }, base: V3, reach = 10): HeroOcclusion {
  const ax = Math.round(anchor.x), ay = Math.round(anchor.y);
  const heroCells = new Set([0, 1, 2, 3].map(i => (ay + (i >> 1)) * map.width + ax + (i & 1)));
  let foot = false, torso = false, byFoot: string | null = null, byTorso: string | null = null;
  const torsoPt = { x: base.x, y: base.y + 1.5, z: base.z };
  for (const o of occ) {
    const c = o.cells[0];
    if (Math.abs(c.x - ax) > reach || Math.abs(c.y - ay) > reach) continue;
    if (!torso && segmentHitsBox(eye, torsoPt, o)) { torso = true; byTorso = o.id; }
    if (!foot) {
      const ox = (o.x0 + o.x1) / 2, oz = (o.z0 + o.z1) / 2;
      const hx = ox - eye.x, hz = oz - eye.z, hd = Math.hypot(hx, hz);
      // direction en tuiles (y vers le sud) : monde z = -(y - c)
      const dir = { dx: hx / hd, dy: -hz / hd };
      const factor = hd / Math.max(0.1, eye.y - o.y0);
      const sh = shadowTiles(o.cells, o.height, map.width, map.height, dir, factor);
      if (sh.some(t => heroCells.has(t.y * map.width + t.x))) { foot = true; byFoot = o.id; }
    }
    if (foot && torso) break;
  }
  return { foot, torso, byFoot, byTorso };
}
