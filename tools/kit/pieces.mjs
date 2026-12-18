// Table des pièces du kit H4 : source (pack ou générateur), échelle, métadonnées du manifeste.
// Une entrée = un maillage source. Les pièces linéaires produisent deux PieceDef sur le même
// maillage : la variante par défaut (basse, ≤ 1,2 de haut) et `<id>.tall` (pleine hauteur,
// étiquette `tall`, réservée aux bords nord des salles). Décision utilisateur du 18/12/2026 :
// murs ×0,5 plafonnés à 1,2, héros à 2,5 de haut.
//
// Justification des valeurs (voir aussi le rapport H4) :
// - pathMask : tout ce qui a une emprise au sol pleine bloque (1) ; l'ambiance (lanterne, torche,
//   rocher, buisson, feu) ne bloque rien (0) ; pont et quai sont des passages obligés (2).
// - sockets : les pièces linéaires se raccordent par leurs extrémités est/ouest, d'une même famille ;
//   poteaux et piliers portent la famille sur leurs 4 arêtes et sont terminaux (rôle `post`) :
//   leurs arêtes libres n'ont pas à être appariées.
// - maxRelief : 0,15 pour ce qui doit être posé à plat (table REL-3 « pose directe »), 0,3 pour les
//   petits props, 0,6 pour la nature, 1,2 pour pont et quai (ils enjambent).
// - noBuildHalo : 1 autour des ancres (tente, autel, feu) et des franchissements, 0 ailleurs.

const LOW_CAP = 1.2;

/** @typedef {{ pack: 'dgn' | 'hlw', file: string } | { gen: string }} Src */

const wallSockets = fam => ({ n: 'none', e: fam, s: 'none', w: fam });
const postSockets = fam => ({ n: fam, e: fam, s: fam, w: fam });
const NONE = { n: 'none', e: 'none', s: 'none', w: 'none' };
const fill = (w, h, v) => Array(w * h).fill(v);

/**
 * linear : true → variante basse par défaut + `.tall`.
 *   tallScaleY : échelle verticale de la variante haute (1 = maillage cuit tel quel).
 * pivot : 'bbox' (centre de la boîte en plan) ou 'origin' (pivot du fichier : tronc des arbres).
 * overhang : débord déclaré au-delà de l'empreinte, en unités monde (branches, auvents).
 */
export const PIECES = [
  // ---------------------------------------------------------------- enceinte de pierre (Dungeon, ×0,5)
  { id: 'dgn.wall.straight', src: { pack: 'dgn', file: 'wall.gltf.glb' }, scale: 0.5, linear: true, footprint: { w: 2, h: 1 }, pathMask: fill(2, 1, 1), sockets: wallSockets('wall'), support: ['dry'], maxRelief: 0.15, noBuildHalo: 0, tags: ['village', 'sanctuary', 'wall'] },
  { id: 'dgn.wall.half', src: { pack: 'dgn', file: 'wall_half.gltf.glb' }, scale: 0.5, linear: true, footprint: { w: 1, h: 1 }, pathMask: [1], sockets: wallSockets('wall'), support: ['dry'], maxRelief: 0.15, noBuildHalo: 0, tags: ['village', 'sanctuary', 'ruin', 'wall'] },
  { id: 'dgn.wall.broken', src: { pack: 'dgn', file: 'wall_broken.gltf.glb' }, scale: 0.5, linear: true, footprint: { w: 2, h: 1 }, pathMask: fill(2, 1, 1), sockets: wallSockets('wall'), support: ['dry'], maxRelief: 0.15, noBuildHalo: 0, tags: ['ruin', 'wall'] },
  { id: 'dgn.pillar', src: { pack: 'dgn', file: 'pillar.gltf.glb' }, scale: 0.5, linear: true, footprint: { w: 1, h: 1 }, pathMask: [1], sockets: postSockets('wall'), support: ['dry'], maxRelief: 0.15, noBuildHalo: 0, tags: ['village', 'sanctuary', 'ruin', 'post', 'gate-post'] },
  // ---------------------------------------------------------------- clôture fer forgé (Halloween, ×0,5)
  // Pleine hauteur naturelle à ×0,5 : 1,1 (déjà sous 1,2) ; `.tall` = ×1 en vertical (2,2).
  { id: 'hlw.fence.straight', src: { pack: 'hlw', file: 'fence.gltf' }, scale: 0.5, linear: true, tallScaleY: 2, footprint: { w: 2, h: 1 }, pathMask: fill(2, 1, 1), sockets: wallSockets('fence'), support: ['dry'], maxRelief: 0.15, noBuildHalo: 0, tags: ['village', 'sanctuary', 'wall'] },
  { id: 'hlw.fence.broken', src: { pack: 'hlw', file: 'fence_broken.gltf' }, scale: 0.5, linear: true, tallScaleY: 2, footprint: { w: 2, h: 1 }, pathMask: fill(2, 1, 1), sockets: wallSockets('fence'), support: ['dry'], maxRelief: 0.15, noBuildHalo: 0, tags: ['ruin', 'sanctuary', 'wall'] },
  { id: 'hlw.fence.pillar', src: { pack: 'hlw', file: 'fence_pillar.gltf' }, scale: 0.5, linear: true, tallScaleY: 2, footprint: { w: 1, h: 1 }, pathMask: [1], sockets: postSockets('fence'), support: ['dry'], maxRelief: 0.15, noBuildHalo: 0, tags: ['village', 'sanctuary', 'post', 'gate-post'] },
  // ---------------------------------------------------------------- palissade (générée)
  { id: 'gen.palisade.2', src: { gen: 'palisade' }, scale: 1, linear: true, footprint: { w: 2, h: 1 }, pathMask: fill(2, 1, 1), sockets: wallSockets('palisade'), support: ['dry'], maxRelief: 0.15, noBuildHalo: 0, tags: ['camp', 'wall'] },
  { id: 'gen.palisade.post', src: { gen: 'palisadePost' }, scale: 1, linear: true, footprint: { w: 1, h: 1 }, pathMask: [1], sockets: postSockets('palisade'), support: ['dry'], maxRelief: 0.15, noBuildHalo: 0, tags: ['camp', 'post', 'gate-post'] },
  // ---------------------------------------------------------------- camp
  { id: 'gen.tent', src: { gen: 'tent' }, scale: 1, footprint: { w: 2, h: 2 }, pathMask: fill(2, 2, 1), sockets: NONE, support: ['dry'], maxRelief: 0.15, noBuildHalo: 1, tags: ['camp', 'anchor'] },
  { id: 'gen.campfire', src: { gen: 'campfire' }, scale: 1, footprint: { w: 1, h: 1 }, pathMask: [0], sockets: NONE, support: ['dry'], maxRelief: 0.15, noBuildHalo: 1, tags: ['camp', 'anchor', 'ambient'] },
  { id: 'gen.banner', src: { gen: 'banner' }, scale: 1, footprint: { w: 1, h: 1 }, pathMask: [1], sockets: NONE, support: ['dry'], maxRelief: 0.3, noBuildHalo: 0, tags: ['camp', 'prop'] },
  { id: 'dgn.barrel.small', src: { pack: 'dgn', file: 'barrel_small.gltf.glb' }, scale: 1, footprint: { w: 1, h: 1 }, pathMask: [1], sockets: NONE, support: ['dry', 'shore'], maxRelief: 0.3, noBuildHalo: 0, tags: ['camp', 'village', 'prop'] },
  { id: 'dgn.box.small', src: { pack: 'dgn', file: 'box_small.gltf.glb' }, scale: 1, footprint: { w: 1, h: 1 }, pathMask: [1], sockets: NONE, support: ['dry', 'shore'], maxRelief: 0.3, noBuildHalo: 0, tags: ['camp', 'village', 'prop'] },
  { id: 'dgn.torch.lit', src: { pack: 'dgn', file: 'torch_lit.gltf.glb' }, scale: 1, sinkFromFile: true, footprint: { w: 1, h: 1 }, pathMask: [0], sockets: NONE, support: ['dry'], maxRelief: 0.3, noBuildHalo: 0, tags: ['camp', 'sanctuary', 'ruin', 'ambient'] },
  // ---------------------------------------------------------------- village, sanctuaire, ruine
  { id: 'hlw.lantern.standing', src: { pack: 'hlw', file: 'lantern_standing.gltf' }, scale: 1, footprint: { w: 1, h: 1 }, pathMask: [0], sockets: NONE, support: ['dry'], maxRelief: 0.3, noBuildHalo: 0, tags: ['village', 'sanctuary', 'ambient'] },
  { id: 'hlw.bench', src: { pack: 'hlw', file: 'bench.gltf' }, scale: 1, footprint: { w: 2, h: 1 }, pathMask: fill(2, 1, 1), sockets: NONE, support: ['dry'], maxRelief: 0.15, noBuildHalo: 0, tags: ['village', 'sanctuary', 'prop'] },
  { id: 'hlw.shrine', src: { pack: 'hlw', file: 'shrine.gltf' }, scale: 1, footprint: { w: 2, h: 2 }, pathMask: fill(2, 2, 1), sockets: NONE, support: ['dry'], maxRelief: 0.15, noBuildHalo: 1, tags: ['sanctuary', 'anchor'] },
  { id: 'hlw.gravestone', src: { pack: 'hlw', file: 'gravestone.gltf' }, scale: 1, footprint: { w: 2, h: 1 }, pathMask: fill(2, 1, 1), sockets: NONE, support: ['dry'], maxRelief: 0.3, noBuildHalo: 0, tags: ['sanctuary', 'ruin', 'prop'] },
  { id: 'gen.column.full', src: { gen: 'columnFull' }, scale: 1, footprint: { w: 1, h: 1 }, pathMask: [1], sockets: NONE, support: ['dry'], maxRelief: 0.15, noBuildHalo: 0, tags: ['ruin', 'sanctuary', 'prop'] },
  { id: 'gen.column.broken', src: { gen: 'columnBroken' }, scale: 1, footprint: { w: 1, h: 1 }, pathMask: [1], sockets: NONE, support: ['dry'], maxRelief: 0.3, noBuildHalo: 0, tags: ['ruin', 'prop'] },
  { id: 'dgn.rubble', src: { pack: 'dgn', file: 'rubble_half.gltf.glb' }, scale: 0.5, footprint: { w: 2, h: 2 }, pathMask: fill(2, 2, 1), sockets: NONE, support: ['dry'], maxRelief: 0.6, noBuildHalo: 0, tags: ['ruin', 'anchor'] },
  // ---------------------------------------------------------------- franchissements (générés)
  { id: 'gen.bridge.2', src: { gen: 'bridge' }, scale: 1, footprint: { w: 2, h: 3 }, pathMask: fill(2, 3, 2), sockets: { n: 'none', e: 'bridge', s: 'none', w: 'bridge' }, support: ['water', 'shore', 'dry'], maxRelief: 1.2, noBuildHalo: 1, tags: ['village', 'camp', 'crossing'] },
  { id: 'gen.dock.2', src: { gen: 'dock' }, scale: 1, sink: 0.4, footprint: { w: 2, h: 2 }, pathMask: fill(2, 2, 2), sockets: { n: 'none', e: 'dock', s: 'none', w: 'dock' }, support: ['water', 'shore'], maxRelief: 1.2, noBuildHalo: 1, tags: ['village', 'camp', 'crossing'] },
  // ---------------------------------------------------------------- nature
  { id: 'hlw.tree.dead', src: { pack: 'hlw', file: 'tree_dead_medium.gltf' }, scale: 1, sinkFromFile: true, pivot: 'origin', footprint: { w: 1, h: 1 }, pathMask: [1], sockets: NONE, support: ['dry', 'shore'], maxRelief: 0.6, noBuildHalo: 0, tags: ['nature', 'ruin'] },
  { id: 'hlw.tree.pine', src: { pack: 'hlw', file: 'tree_pine_yellow_small.gltf' }, scale: 1, sinkFromFile: true, pivot: 'origin', footprint: { w: 2, h: 2 }, pathMask: fill(2, 2, 1), sockets: NONE, support: ['dry', 'shore'], maxRelief: 0.6, noBuildHalo: 0, tags: ['nature'] },
  { id: 'gen.tree.pine', src: { gen: 'pine' }, scale: 1, footprint: { w: 1, h: 1 }, pathMask: [1], sockets: NONE, support: ['dry', 'shore'], maxRelief: 0.6, noBuildHalo: 0, tags: ['nature'] },
  { id: 'gen.rock', src: { gen: 'rock' }, scale: 1, sink: 0.05, footprint: { w: 1, h: 1 }, pathMask: [0], sockets: NONE, support: ['dry', 'shore'], maxRelief: 0.6, noBuildHalo: 0, tags: ['nature', 'ruin', 'ambient'] },
  { id: 'gen.bush', src: { gen: 'bush' }, scale: 1, footprint: { w: 1, h: 1 }, pathMask: [0], sockets: NONE, support: ['dry', 'shore'], maxRelief: 0.6, noBuildHalo: 0, tags: ['nature', 'ambient'] },
];

export { LOW_CAP };
