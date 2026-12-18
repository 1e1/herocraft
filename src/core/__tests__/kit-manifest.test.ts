/**
 * H4 — K4 : témoins purs du manifeste du kit (Node, sans WebGL).
 */
import { describe, expect, it } from 'vitest';
import type { Placement } from '../dressing/types';
import {
  KIT_LOW_HEIGHT_CAP,
  KIT_MANIFEST_MAX_SOURCE_MESHES,
  KIT_MAX_SOURCE_MESHES,
  KIT_TERRACE_STEP,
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

const ID_RE = /^(dgn|hlw|hex|gen)\.[a-z0-9]+(\.[a-z0-9]+)*$/;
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

  it('≤ 48 maillages sources dans le manifeste (le budget de 35 est par carte)', () => {
    const n = kitSourceMeshCount();
    expect(n).toBeLessThanOrEqual(KIT_MANIFEST_MAX_SOURCE_MESHES);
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

// ---------------------------------------------------------------- P3 : compléments du kit

describe('P3 — pièces ajoutées', () => {
  const def = (id: string) => {
    const p = kitPiece(id);
    expect(p, id).toBeDefined();
    return p!;
  };

  it('angle de pierre : basse ≤ 1,2 et `.tall` sur le même maillage, raccord « wall » sur deux arêtes adjacentes', () => {
    const c = def('dgn.wall.corner'), t = def('dgn.wall.corner.tall');
    expect(c.tags).toContain('corner');
    expect(c.height).toBeLessThanOrEqual(KIT_LOW_HEIGHT_CAP + 1e-9);
    expect(t.height).toBeCloseTo(def('dgn.wall.straight.tall').height, 6);
    expect(c.height).toBeCloseTo(def('dgn.wall.straight').height, 6);
    expect(kitSourceMeshOf(t.id)).toBe(kitSourceMeshOf(c.id));
    expect(c.pathMask).toEqual([1]);
    const open = SIDES.filter(s => c.sockets[s] !== 'none');
    expect(open).toEqual(['n', 'e']); // adjacentes
    for (const s of open) expect(socketsMate(c.sockets[s], def('dgn.wall.straight').sockets.e)).toBe(true);
  });

  it('bâtiments : 3 ancres (2×2, 3×3, tour 2×2), 2 à 3,5 de haut (tour ≤ 4,5), ≤ 1 200 triangles, pleines, liseré 1', () => {
    const b = KIT_PIECES.filter(p => p.tags.includes('building'));
    expect(b.map(p => p.id).sort()).toEqual(['gen.house.3', 'gen.tower', 'hex.house.small']);
    for (const p of b) {
      expect(p.tags, p.id).toContain('anchor');
      expect(p.tris, p.id).toBeLessThanOrEqual(1200);
      expect(p.pathMask.every(c => c === 1), p.id).toBe(true);
      expect(p.noBuildHalo, p.id).toBe(1);
      expect(p.height, p.id).toBeGreaterThanOrEqual(2);
      expect(p.height, p.id).toBeLessThanOrEqual(p.id === 'gen.tower' ? 4.5 : 3.5);
    }
    expect(def('gen.house.3').footprint).toEqual({ w: 3, h: 3 });
    expect(def('hex.house.small').footprint).toEqual({ w: 2, h: 2 });
    expect(def('gen.tower').footprint).toEqual({ w: 2, h: 2 });
    expect(def('gen.tower').height).toBeGreaterThan(def('gen.house.3').height);
  });

  it('nature verte : feuillu, sapin, buisson, rocher moyen et gros, arbres ≤ 60 triangles', () => {
    for (const id of ['gen.tree.leafy', 'gen.tree.pine', 'gen.bush', 'gen.rock.medium', 'gen.rock.large']) expect(def(id).tags).toContain('nature');
    for (const id of ['gen.tree.leafy', 'gen.tree.pine']) expect(def(id).tris, id).toBeLessThanOrEqual(60);
    expect(def('gen.rock.large').height).toBeGreaterThan(def('gen.rock.medium').height);
    expect(def('gen.rock.large').footprint).toEqual({ w: 2, h: 2 });
  });

  it('camp, trésor, sanctuaire : grande tente 3×2, abri, totem 1×1 ~2, coffre, stèle, autel bas ≤ 1,2', () => {
    expect(def('gen.tent.large').footprint).toEqual({ w: 3, h: 2 });
    expect(def('gen.shelter').tags).toContain('dependency');
    const totem = def('gen.totem');
    expect(totem.footprint).toEqual({ w: 1, h: 1 });
    expect(totem.height).toBeGreaterThan(1.8);
    expect(totem.height).toBeLessThan(2.4);
    expect(def('dgn.chest').tags).toContain('treasure');
    expect(def('gen.stele').tags).toContain('anchor');
    expect(def('gen.altar').height).toBeLessThanOrEqual(KIT_LOW_HEIGHT_CAP);
  });

  it('marches : rachètent exactement un palier, 2 tuiles de large, passage obligé', () => {
    const s = def('gen.stairs.1');
    expect(s.tags).toContain('stairs');
    expect(s.footprint).toEqual({ w: 2, h: 1 });
    expect(s.pathMask).toEqual([2, 2]);
    expect(s.sink).toBe(0);
    expect(Math.abs(s.height - KIT_TERRACE_STEP)).toBeLessThanOrEqual(1e-6);
  });

  it('socles 2×2 et 3×3 : hauteur visible multiple d’un palier', () => {
    for (const [id, w] of [['gen.plinth.2', 2], ['gen.plinth.3', 3]] as const) {
      const p = def(id);
      expect(p.tags).toContain('plinth');
      expect(p.footprint).toEqual({ w, h: w });
      const k = p.height / KIT_TERRACE_STEP;
      expect(k, id).toBeGreaterThanOrEqual(1);
      expect(Math.abs(k - Math.round(k)), id).toBeLessThanOrEqual(1e-5);
    }
  });

  it('dalle de chemin : plate et non bloquante', () => {
    const p = def('dgn.floor.path');
    expect(p.pathMask).toEqual([0]);
    expect(p.height).toBeLessThanOrEqual(0.05);
  });
});

/** Habillage type d'une carte pour un thème dominant, écrit à la main (pessimiste en nombre de types). */
function themedDressing(theme: 'village' | 'camp' | 'ruin' | 'sanctuary'): Placement[] {
  const out: Placement[] = [];
  const add = (pieceId: string, n: number) => {
    for (let i = 0; i < n; i++) out.push({ pieceId, x: i % 50, y: Math.floor(i / 50), rot: 0, variant: 0 });
  };
  // fond commun à toutes les cartes : nature verte, chemin, marches et socles du relief
  add('gen.tree.leafy', 60); add('gen.tree.pine', 60); add('gen.bush', 40); add('gen.rock', 20);
  add('gen.rock.medium', 15); add('gen.rock.large', 5); add('hlw.tree.dead', 5);
  add('dgn.floor.path', 30); add('gen.stairs.1', 4); add('gen.plinth.2', 2); add('gen.plinth.3', 1);
  if (theme === 'village') {
    add('dgn.wall.straight', 20); add('dgn.wall.straight.tall', 6); add('dgn.wall.half', 4); add('dgn.wall.corner', 4); add('dgn.wall.corner.tall', 2);
    add('dgn.pillar', 6); add('hex.house.small', 3); add('gen.house.3', 2); add('gen.tower', 1);
    add('dgn.barrel.small', 15); add('dgn.box.small', 15); add('hlw.bench', 6); add('hlw.lantern.standing', 8); add('dgn.chest', 1);
    add('gen.palisade.2', 6); add('gen.palisade.post', 4); add('gen.campfire', 1); add('gen.banner', 3);
  } else if (theme === 'camp') {
    add('gen.palisade.2', 25); add('gen.palisade.2.tall', 6); add('gen.palisade.post', 12); add('gen.tent', 4); add('gen.tent.large', 2);
    add('gen.shelter', 2); add('gen.totem', 1); add('gen.campfire', 3); add('gen.banner', 8); add('dgn.barrel.small', 15);
    add('dgn.box.small', 15); add('dgn.torch.lit', 6); add('dgn.chest', 1); add('gen.tower', 1);
  } else if (theme === 'ruin') {
    add('dgn.wall.broken', 12); add('dgn.wall.broken.tall', 4); add('dgn.wall.half', 6); add('dgn.wall.corner', 4); add('dgn.pillar', 6);
    add('gen.column.full', 10); add('gen.column.broken', 10); add('dgn.rubble', 4); add('hlw.gravestone', 8); add('hlw.fence.broken', 4);
    add('hlw.fence.pillar', 4); add('gen.stele', 2); add('dgn.chest', 1); add('gen.tower', 1); add('dgn.torch.lit', 6);
  } else {
    add('hlw.fence.straight', 16); add('hlw.fence.straight.tall', 4); add('hlw.fence.pillar', 10); add('dgn.wall.straight', 10); add('dgn.wall.corner', 4);
    add('dgn.pillar', 8); add('hlw.shrine', 1); add('gen.altar', 2); add('gen.stele', 4); add('dgn.chest', 1); add('gen.column.full', 8);
    add('hlw.lantern.standing', 10); add('dgn.torch.lit', 6); add('hlw.bench', 4); add('hlw.gravestone', 4);
  }
  return out;
}

describe('P3 — budget VIS-2 par carte : ≤ 35 maillages sources et ≤ 85 000 triangles', () => {
  it.each(['village', 'camp', 'ruin', 'sanctuary'] as const)('habillage type « %s »', theme => {
    const d = themedDressing(theme);
    const meshes = kitSourceMeshCount(d), tris = kitTriangleCount(d);
    console.log(`[P3] ${theme} : ${d.length} poses, ${meshes} maillages sources, ${tris} triangles`);
    expect(meshes).toBeLessThanOrEqual(KIT_MAX_SOURCE_MESHES);
    expect(tris).toBeLessThanOrEqual(KIT_TRIANGLE_BUDGET);
  });

  it('kitSourceMeshCount est pur : variantes basse et haute = un maillage ; doublons comptés une fois ; inconnue = erreur', () => {
    expect(kitSourceMeshCount([])).toBe(0);
    expect(kitSourceMeshCount([{ pieceId: 'dgn.wall.corner' }, { pieceId: 'dgn.wall.corner.tall' }, { pieceId: 'dgn.wall.corner' }])).toBe(1);
    expect(kitSourceMeshCount([{ pieceId: 'dgn.wall.corner' }, { pieceId: 'dgn.wall.straight' }])).toBe(2);
    expect(() => kitSourceMeshCount([{ pieceId: 'dgn.nope' }])).toThrow(/inconnue/);
  });

  it('mutation : tout le manifeste posé sur une carte dépasse 35 maillages', () => {
    expect(kitSourceMeshCount(KIT_PIECES.map(p => ({ pieceId: p.id })))).toBeGreaterThan(KIT_MAX_SOURCE_MESHES);
  });
});
