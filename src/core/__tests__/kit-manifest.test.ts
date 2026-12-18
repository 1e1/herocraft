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

  it('variantes : défaut basse ≤ 1,2, `.tall` plus haute ou égale, même maillage source (poteaux de porte : une seule variante)', () => {
    const linear = KIT_PIECES.filter(p => (p.tags.includes('wall') || p.tags.includes('post')) && !p.tags.includes('mast'));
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

  it('≤ 64 maillages sources dans le manifeste (le budget de 35 est par carte)', () => {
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

  it('bâtiments : 4 ancres (2×2 ×2, 3×3, tour 2×2), 2 à 3,5 de haut (tour ≤ 4,5), ≤ 1 200 triangles, pleines, liseré 1', () => {
    const b = KIT_PIECES.filter(p => p.tags.includes('building'));
    expect(b.map(p => p.id).sort()).toEqual(['gen.house.2', 'gen.house.3', 'gen.tower', 'hex.house.small']);
    for (const p of b) {
      // V1.1 : `hex.house.small` reste au manifeste mais n'est plus une ancre (`gen.house.2` la remplace).
      if (p.id === 'hex.house.small') expect(p.tags, p.id).not.toContain('anchor');
      else expect(p.tags, p.id).toContain('anchor');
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
    add('dgn.pillar', 6); add('gen.gatepost.stone', 4); add('gen.house.2', 3); add('gen.house.3', 2); add('gen.tower', 1);
    add('gen.well', 1); add('gen.stall', 2); add('gen.cart', 1);
    add('dgn.barrel.small', 15); add('dgn.box.small', 15); add('hlw.bench', 6); add('hlw.lantern.standing', 8); add('dgn.chest', 1);
    add('gen.palisade.2', 6); add('gen.palisade.1', 2); add('gen.palisade.corner', 4); add('gen.palisade.post', 4); add('gen.gatepost.palisade', 2);
    add('gen.campfire', 1); add('gen.banner', 3);
  } else if (theme === 'camp') {
    add('gen.palisade.2', 25); add('gen.palisade.2.tall', 6); add('gen.palisade.1', 4); add('gen.palisade.1.tall', 2); add('gen.palisade.corner', 4);
    add('gen.palisade.corner.tall', 2); add('gen.palisade.post', 4); add('gen.gatepost.palisade', 4); add('gen.tent', 4); add('gen.tent.large', 2);
    add('gen.shelter', 2); add('gen.totem', 1); add('gen.campfire', 3); add('gen.banner', 8); add('dgn.barrel.small', 15);
    add('dgn.box.small', 15); add('dgn.torch.lit', 6); add('dgn.chest', 1); add('gen.tower', 1);
  } else if (theme === 'ruin') {
    add('dgn.wall.broken', 12); add('dgn.wall.broken.tall', 4); add('dgn.wall.half', 6); add('dgn.wall.corner', 4); add('dgn.pillar', 6);
    add('gen.column.full', 10); add('gen.column.broken', 10); add('dgn.rubble', 4); add('hlw.gravestone', 8); add('hlw.fence.broken', 4);
    add('hlw.fence.pillar', 4); add('gen.gatepost.stone', 2); add('gen.stele', 2); add('dgn.chest', 1); add('gen.tower', 1); add('dgn.torch.lit', 6);
  } else {
    add('hlw.fence.straight', 16); add('hlw.fence.straight.tall', 4); add('hlw.fence.1', 4); add('hlw.fence.1.tall', 2); add('hlw.fence.corner', 4);
    add('hlw.fence.corner.tall', 2); add('hlw.fence.pillar', 4); add('gen.gatepost.fence', 4); add('dgn.wall.straight', 10); add('dgn.wall.corner', 4);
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

// ---------------------------------------------------------------- V1 : enceintes lisibles, portes, échelle des props, village

/** Familles d'enceinte : module de 2, module de 1, angle, poteau, poteau de porte, et nom du socket. */
const V1_FAMILIES = {
  stone: { socket: 'wall', wall2: 'dgn.wall.straight', wall1: 'dgn.wall.half', corner: 'dgn.wall.corner', post: 'dgn.pillar', gate: 'gen.gatepost.stone' },
  palisade: { socket: 'palisade', wall2: 'gen.palisade.2', wall1: 'gen.palisade.1', corner: 'gen.palisade.corner', post: 'gen.palisade.post', gate: 'gen.gatepost.palisade' },
  fence: { socket: 'fence', wall2: 'hlw.fence.straight', wall1: 'hlw.fence.1', corner: 'hlw.fence.corner', post: 'hlw.fence.pillar', gate: 'gen.gatepost.fence' }
} as const;

describe('V1 — familles d’enceinte complètes', () => {
  const def = (id: string) => {
    const p = kitPiece(id);
    expect(p, id).toBeDefined();
    return p!;
  };

  it.each(Object.entries(V1_FAMILIES))('%s : module de 2, module de 1, angle, poteau en basse + `.tall` ; poteau de porte unique', (_f, fam) => {
    for (const id of [fam.wall2, fam.wall1, fam.corner, fam.post]) {
      const low = def(id);
      expect(low.height, id).toBeLessThanOrEqual(KIT_LOW_HEIGHT_CAP + 1e-9);
      const tall = tallVariantOf(id);
      expect(tall, `${id}.tall`).toBe(`${id}.tall`);
      expect(def(tall!).height, id).toBeGreaterThan(low.height);
      expect(kitSourceMeshOf(tall!)).toBe(kitSourceMeshOf(id));
    }
    expect(tallVariantOf(fam.gate), `${fam.gate} sans .tall`).toBeUndefined();
    // empreintes
    expect(def(fam.wall2).footprint).toEqual({ w: 2, h: 1 });
    for (const id of [fam.wall1, fam.corner, fam.post, fam.gate]) expect(def(id).footprint, id).toEqual({ w: 1, h: 1 });
    // étiquettes de rôle
    expect(def(fam.wall1).tags).toContain('wall');
    expect(def(fam.corner).tags).toContain('corner');
    expect(def(fam.post).tags).toContain('post');
    // V1.1 : seul le poteau de porte encadre une porte ; le poteau ordinaire n'a plus `gate-post`.
    expect(def(fam.post).tags).not.toContain('gate-post');
    expect(def(fam.gate).tags).toEqual(expect.arrayContaining(['post', 'gate-post', 'mast']));
  });

  it.each(Object.entries(V1_FAMILIES))('%s : sockets — module de 1 sur deux arêtes opposées, angle sur deux arêtes adjacentes, même famille', (_f, fam) => {
    for (const id of [fam.wall2, fam.wall1]) {
      const p = def(id);
      expect(SIDES.filter(k => p.sockets[k] !== 'none'), id).toEqual(['e', 'w']);
      expect(p.sockets.e, id).toBe(fam.socket);
      expect(p.sockets.w, id).toBe(fam.socket);
    }
    const c = def(fam.corner);
    expect(SIDES.filter(k => c.sockets[k] !== 'none')).toEqual(['n', 'e']);
    expect(c.sockets.n).toBe(fam.socket);
    expect(c.sockets.e).toBe(fam.socket);
    for (const id of [fam.post, fam.gate]) for (const k of SIDES) expect(def(id).sockets[k], `${id}.${k}`).toBe(fam.socket);
    for (const id of [fam.wall1, fam.corner, fam.gate]) expect(def(id).pathMask, id).toEqual([1]);
  });

  it('poteaux de porte : hauteur occultante (PieceDef.height) ≤ 1,2 ; toute pièce `mast` est un poteau de porte', () => {
    const gates = KIT_PIECES.filter(p => p.tags.includes('mast'));
    expect(gates.map(p => p.id).sort()).toEqual(Object.values(V1_FAMILIES).map(f => f.gate).sort());
    for (const p of gates) {
      expect(p.tags, p.id).toContain('gate-post');
      expect(p.height, p.id).toBeLessThanOrEqual(KIT_LOW_HEIGHT_CAP + 1e-9);
      expect(p.height, p.id).toBeGreaterThanOrEqual(1);
    }
  });

  it('mutation : une pièce `mast` déclarée à sa hauteur totale dépasserait le plafond occultant', () => {
    // la hauteur totale (mât compris) vit dans kit.json et dépasse 1,2 : c'est pourquoi elle n'est pas dans le manifeste
    // (témoin côté rendu : src/renderer/__tests__/kit.test.ts, « V1 — poteaux de porte »)
    const g = def('gen.gatepost.stone');
    expect({ ...g, height: 2.6 }.height).toBeGreaterThan(KIT_LOW_HEIGHT_CAP);
  });
});

describe('V1 — échelle des props et ancres de village', () => {
  it('aucune pièce `prop` issue d’un pack ne dépasse 0,75 de haut', () => {
    const packProps = KIT_PIECES.filter(p => p.tags.includes('prop') && p.tags.some(t => t.startsWith('pack:')));
    expect(packProps.map(p => p.id).sort()).toEqual(['dgn.barrel.small', 'dgn.box.small', 'hlw.bench', 'hlw.gravestone']);
    for (const p of packProps) expect(p.height, p.id).toBeLessThanOrEqual(0.75);
  });

  it('petits objets des packs à ×0,65 : tonneau, caisse, lanterne, torche, coffre sous 0,9 ; un objet de moins d’une tuile garde 1×1', () => {
    for (const id of ['dgn.barrel.small', 'dgn.box.small', 'hlw.lantern.standing', 'dgn.torch.lit', 'dgn.chest', 'hlw.bench']) {
      expect(kitPiece(id)!.height, id).toBeLessThan(0.9);
    }
    for (const id of ['dgn.barrel.small', 'dgn.box.small', 'hlw.lantern.standing', 'dgn.torch.lit', 'hlw.gravestone', 'hlw.shrine']) {
      expect(kitPiece(id)!.footprint, id).toEqual({ w: 1, h: 1 });
    }
    // l'autel de pack (2,4 dans le fichier) passe sous la hauteur du héros
    expect(kitPiece('hlw.shrine')!.height).toBeCloseTo(2.4 * 0.65, 3);
  });

  it('ancres de village sans liseré : puits, étal 2×1, charrette 2×1 ; maison 2×2 générée de 2,4 à 2,8', () => {
    const want: Record<string, { w: number; h: number }[]> = {
      'gen.well': [{ w: 1, h: 1 }, { w: 2, h: 2 }],
      'gen.stall': [{ w: 2, h: 1 }],
      'gen.cart': [{ w: 2, h: 1 }]
    };
    for (const [id, fps] of Object.entries(want)) {
      const p = kitPiece(id)!;
      expect(p, id).toBeDefined();
      expect(p.noBuildHalo, id).toBe(0);
      expect(p.tags, id).toEqual(expect.arrayContaining(['village', 'anchor']));
      expect(fps, id).toContainEqual(p.footprint);
      expect(p.pathMask.every(c => c === 1), id).toBe(true);
    }
    const h = kitPiece('gen.house.2')!;
    expect(h.footprint).toEqual({ w: 2, h: 2 });
    expect(h.height).toBeGreaterThanOrEqual(2.4);
    expect(h.height).toBeLessThanOrEqual(2.8);
    expect(h.tags).toEqual(expect.arrayContaining(['village', 'anchor', 'building']));
    // `hex.house.small` reste dans le manifeste (id conservé)
    expect(kitPiece('hex.house.small')).toBeDefined();
  });
});
