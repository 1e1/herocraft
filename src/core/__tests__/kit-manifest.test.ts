/**
 * H4 — K4 : témoins purs du manifeste du kit (Node, sans WebGL).
 */
import { describe, expect, it } from 'vitest';
import type { Placement } from '../dressing/types';
import {
  KIT_LOW_HEIGHT_CAP,
  KIT_MAX_SOURCE_MESHES,
  KIT_PIECES,
  KIT_TRIANGLE_BUDGET,
  isTerminalPiece,
  kitPiece,
  kitSourceMeshCount,
  kitSourceMeshOf,
  kitTriangleCount,
  socketsMate,
  tallVariantOf
} from '../dressing/kit';

const ID_RE = /^(dgn|hlw|gen)\.[a-z0-9]+(\.[a-z0-9]+)*$/;
const SIDES = ['n', 'e', 's', 'w'] as const;
const OPPOSITE = { n: 's', e: 'w', s: 'n', w: 'e' } as const;
const THEMES = ['village', 'camp', 'ruin', 'sanctuary', 'nature'];

describe('K4 — manifeste du kit', () => {
  it('ids uniques et bien formés', () => {
    const ids = KIT_PIECES.map(p => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id, id).toMatch(ID_RE);
    expect(kitPiece('dgn.wall.straight')?.id).toBe('dgn.wall.straight');
    expect(kitPiece('nope')).toBeUndefined();
  });

  it('champs du contrat : empreinte, pathMask, hauteur, sink, support, tris, étiquettes', () => {
    for (const p of KIT_PIECES) {
      expect(Number.isInteger(p.footprint.w) && p.footprint.w >= 1, p.id).toBe(true);
      expect(Number.isInteger(p.footprint.h) && p.footprint.h >= 1, p.id).toBe(true);
      expect(p.pathMask.length, p.id).toBe(p.footprint.w * p.footprint.h);
      for (const c of p.pathMask) expect([0, 1, 2], p.id).toContain(c);
      expect(p.height, p.id).toBeGreaterThan(0);
      expect(p.sink, p.id).toBeGreaterThanOrEqual(0);
      expect(p.noBuildHalo, p.id).toBeGreaterThanOrEqual(0);
      expect(p.maxRelief, p.id).toBeGreaterThan(0);
      expect(p.support.length, p.id).toBeGreaterThan(0);
      expect(Number.isInteger(p.tris) && p.tris > 0, p.id).toBe(true);
      expect(p.tags.some(t => THEMES.includes(t)), `${p.id} sans thème`).toBe(true);
    }
  });

  it('un mur bloque ses tuiles ; une pièce d’ambiance ne bloque rien', () => {
    for (const p of KIT_PIECES) {
      if (p.tags.includes('wall') || p.tags.includes('post')) expect(p.pathMask.every(c => c === 1), p.id).toBe(true);
      if (p.tags.includes('ambient')) expect(p.pathMask.every(c => c === 0), p.id).toBe(true);
    }
  });

  it('variantes : défaut basse ≤ 1,2, `.tall` plus haute ou égale, même maillage source', () => {
    const linear = KIT_PIECES.filter(p => p.tags.includes('wall') || p.tags.includes('post'));
    expect(linear.length).toBeGreaterThan(0);
    for (const p of linear) {
      if (p.tags.includes('tall')) continue;
      expect(p.height, p.id).toBeLessThanOrEqual(KIT_LOW_HEIGHT_CAP + 1e-9);
      const tall = tallVariantOf(p.id);
      expect(tall, `${p.id} sans variante haute`).toBeDefined();
      const t = kitPiece(tall!)!;
      expect(t.tags).toContain('tall');
      expect(t.height, p.id).toBeGreaterThan(p.height);
      expect(kitSourceMeshOf(t.id)).toBe(kitSourceMeshOf(p.id));
      expect(t.tris).toBe(p.tris);
    }
    // les murs de pierre : la basse est strictement plus basse que la pleine
    expect(kitPiece('dgn.wall.straight')!.height).toBeLessThan(kitPiece('dgn.wall.straight.tall')!.height);
  });

  it('aucun socket orphelin possible : chaque arête non « none » a au moins une pièce compatible', () => {
    for (const p of KIT_PIECES) {
      for (const side of SIDES) {
        const s = p.sockets[side];
        if (s === 'none') continue;
        // une pièce quelconque, tournée librement, peut présenter n'importe laquelle de ses arêtes en face
        const mates = KIT_PIECES.filter(q => SIDES.some(k => socketsMate(s, q.sockets[k])));
        expect(mates.length, `${p.id}.${side} (${s})`).toBeGreaterThan(0);
        // une enceinte doit pouvoir se fermer : un poteau terminal existe pour chaque famille de mur
        // (pont et quai finissent sur la rive, pas sur un poteau)
        if (!['bridge', 'dock'].includes(s)) {
          expect(mates.some(isTerminalPiece), `${p.id}.${side} (${s}) sans pièce terminale`).toBe(true);
        }
      }
      // les pièces linéaires se raccordent par leurs extrémités opposées
      if (p.tags.includes('wall')) {
        expect(p.sockets.e).not.toBe('none');
        expect(socketsMate(p.sockets.e, p.sockets[OPPOSITE.e])).toBe(true);
      }
    }
  });

  it('≤ 35 maillages sources', () => {
    const n = kitSourceMeshCount();
    expect(n).toBeLessThanOrEqual(KIT_MAX_SOURCE_MESHES);
    expect(n).toBeGreaterThanOrEqual(20);
  });

  it('couverture K3 : enceinte, palissade, camp, ruine, sanctuaire, franchissement, nature', () => {
    const need = [
      'dgn.wall.straight', 'dgn.wall.half', 'dgn.pillar', 'gen.palisade.2', 'gen.palisade.post',
      'gen.tent', 'gen.campfire', 'dgn.barrel.small', 'dgn.box.small', 'gen.banner',
      'gen.column.full', 'gen.column.broken', 'dgn.wall.broken', 'dgn.rubble',
      'hlw.shrine', 'gen.bridge.2', 'gen.dock.2', 'gen.tree.pine', 'hlw.tree.pine'
    ];
    for (const id of need) expect(kitPiece(id), id).toBeDefined();
    for (const role of ['wall', 'post', 'gate-post', 'anchor', 'prop', 'ambient']) {
      expect(KIT_PIECES.some(p => p.tags.includes(role)), role).toBe(true);
    }
  });
});

/** Habillage type VIS-2, écrit à la main : 50 modules de mur, 16 poteaux, 12 ancres, 100 props, 200 nature. */
function typicalDressing(): Placement[] {
  const out: Placement[] = [];
  const add = (pieceId: string, n: number) => {
    for (let i = 0; i < n; i++) out.push({ pieceId, x: i % 50, y: Math.floor(i / 50), rot: 0, variant: 0 });
  };
  // 50 modules de mur (pessimiste : pierre surtout, dont 10 murs cassés à 784 triangles)
  add('dgn.wall.straight', 25); add('dgn.wall.broken', 10); add('gen.palisade.2', 10); add('hlw.fence.straight', 5);
  // 16 poteaux
  add('dgn.pillar', 8); add('gen.palisade.post', 6); add('hlw.fence.pillar', 2);
  // 12 ancres
  add('gen.tent', 4); add('hlw.shrine', 2); add('dgn.rubble', 3); add('gen.campfire', 3);
  // 100 props
  add('dgn.barrel.small', 25); add('dgn.box.small', 25); add('gen.banner', 8); add('hlw.bench', 8); add('hlw.gravestone', 8);
  add('gen.column.full', 8); add('gen.column.broken', 8); add('dgn.torch.lit', 5); add('hlw.lantern.standing', 5);
  // 200 éléments de nature
  add('hlw.tree.pine', 30); add('hlw.tree.dead', 20); add('gen.tree.pine', 70); add('gen.rock', 40); add('gen.bush', 40);
  return out;
}

describe('K4 — budget VIS-2 (triangles du kit par carte)', () => {
  it('habillage type : 378 poses, ≤ 85 000 triangles', () => {
    const d = typicalDressing();
    expect(d.length).toBe(50 + 16 + 12 + 100 + 200);
    const tris = kitTriangleCount(d);
    console.log(`[H4] habillage type : ${d.length} poses, ${tris} triangles (budget ${KIT_TRIANGLE_BUDGET})`);
    expect(tris).toBeLessThanOrEqual(KIT_TRIANGLE_BUDGET);
  });

  it('mutation : le même habillage doublé dépasse le budget', () => {
    const d = typicalDressing();
    expect(kitTriangleCount([...d, ...d])).toBeGreaterThan(KIT_TRIANGLE_BUDGET);
  });

  it('une pièce inconnue est une erreur, pas zéro triangle', () => {
    expect(() => kitTriangleCount([{ pieceId: 'dgn.nope' }])).toThrow(/inconnue/);
  });

  it('kitTriangleCount est pur : somme des tris du manifeste', () => {
    expect(kitTriangleCount([])).toBe(0);
    const w = kitPiece('dgn.wall.straight')!;
    expect(kitTriangleCount([{ pieceId: w.id }, { pieceId: `${w.id}.tall` }])).toBe(2 * w.tris);
  });
});
