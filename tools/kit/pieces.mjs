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
//   leurs arêtes libres n'ont pas à être appariées. Angles (`corner`) : deux arêtes adjacentes (n, e) ;
//   modules d'une tuile : deux arêtes opposées (e, w), comme les modules de 2.
// - V1 : chaque famille d'enceinte (pierre, palissade, clôture) a module de 2, module de 1, angle, poteau
//   (`post`) et poteau de porte (`post` + `gate-post` + `mast`, sans variante `.tall`). Les poteaux
//   ordinaires n'ont plus l'étiquette `gate-post`.
// - maxRelief : 0,15 pour ce qui doit être posé à plat (table REL-3 « pose directe »), 0,3 pour les
//   petits props, 0,6 pour la nature, 1,2 pour pont et quai (ils enjambent).
// - noBuildHalo : 1 autour des ancres (tente, autel, feu) et des franchissements, 0 ailleurs.

const LOW_CAP = 1.2;
/**
 * V1 — échelle commune des props et petits objets des packs (tonneau, caisse, banc, lanterne, torche,
 * coffre, autel) : ×0,65 des fichiers sources (à ×1 ils étaient presque aussi hauts que les murs plafonnés à 1,2).
 */
const PROP_SCALE = 0.65;
/**
 * Exception : la pierre tombale (1,6 dans le fichier) ferait 1,04 à ×0,65 ; à ×0,46 elle reste sous 0,75,
 * le plafond des props de pack (témoin V3).
 */
const GRAVESTONE_SCALE = 0.46;

/** @typedef {{ pack: 'dgn' | 'hlw' | 'hex', file: string } | { gen: string }} Src */

const wallSockets = fam => ({ n: 'none', e: fam, s: 'none', w: fam });
const postSockets = fam => ({ n: fam, e: fam, s: fam, w: fam });
const NONE = { n: 'none', e: 'none', s: 'none', w: 'none' };
const fill = (w, h, v) => Array(w * h).fill(v);
/** Angle : raccords sur deux arêtes adjacentes (nord et est à la rotation 0). */
const cornerSockets = fam => ({ n: fam, e: fam, s: 'none', w: 'none' });

/**
 * linear : true → variante basse par défaut + `.tall`.
 *   tallScaleY : échelle verticale de la variante haute (1 = maillage cuit tel quel).
 * pivot : 'bbox' (centre de la boîte en plan) ou 'origin' (pivot du fichier : tronc des arbres).
 * overhang : débord déclaré au-delà de l'empreinte, en unités monde (branches, auvents).
 * occludingHeight : (pièces à mât, étiquette `mast`) hauteur du corps plein, seule écrite dans
 *   `PieceDef.height` (hauteur occultante lue par le moteur) ; la hauteur totale, mât compris, va dans
 *   `kit.json` (`totalHeight`). Le mât et la bannière sont fins : ils ne cachent pas le chemin.
 */
/**
 * Sources de lumière du kit (carte `boardLight`, [SPEC-BRD-001]) : couleur, rayon en tuiles, intensité (0…1, au
 * centre). Réglages PRUDENTS, à juger sur capture ; une pièce qui en porte reçoit l'étiquette `light`.
 */
export const LIGHTS = {
  /** Feu de camp : flamme orangée, la plus forte. */
  campfire: { color: '#ff9a3c', radius: 2.5, intensity: 0.45 },
  /** Torche allumée. */
  torch: { color: '#ffae4a', radius: 1.6, intensity: 0.3 },
  /** Lanterne (sur pied, ou sur la potence d'un poteau de porte de clôture). */
  lantern: { color: '#ffd27a', radius: 1.4, intensity: 0.25 },
};

export const PIECES = [
  // ---------------------------------------------------------------- enceinte de pierre (Dungeon, ×0,5)
  { id: 'dgn.wall.straight', src: { pack: 'dgn', file: 'wall.gltf.glb' }, scale: 0.5, linear: true, footprint: { w: 2, h: 1 }, pathMask: fill(2, 1, 1), sockets: wallSockets('wall'), support: ['dry'], maxRelief: 0.15, noBuildHalo: 0, tags: ['village', 'sanctuary', 'wall'] },
  { id: 'dgn.wall.half', src: { pack: 'dgn', file: 'wall_half.gltf.glb' }, scale: 0.5, linear: true, footprint: { w: 1, h: 1 }, pathMask: [1], sockets: wallSockets('wall'), support: ['dry'], maxRelief: 0.15, noBuildHalo: 0, tags: ['village', 'sanctuary', 'ruin', 'wall'] },
  { id: 'dgn.wall.broken', src: { pack: 'dgn', file: 'wall_broken.gltf.glb' }, scale: 0.5, linear: true, footprint: { w: 2, h: 1 }, pathMask: fill(2, 1, 1), sockets: wallSockets('wall'), support: ['dry'], maxRelief: 0.15, noBuildHalo: 0, tags: ['ruin', 'wall'] },
  // P3 — angle dédié : `wall_corner_small` (bras de 0,5 vers l'est et le nord à ×0,5, épaisseur 0,5 comme
  // `wall`) ; pivot du fichier = croisement des axes des deux murs, donc au centre de la tuile.
  { id: 'dgn.wall.corner', src: { pack: 'dgn', file: 'wall_corner_small.gltf.glb' }, scale: 0.5, linear: true, pivot: 'origin', footprint: { w: 1, h: 1 }, pathMask: [1], sockets: cornerSockets('wall'), support: ['dry'], maxRelief: 0.15, noBuildHalo: 0, tags: ['village', 'sanctuary', 'ruin', 'corner'] },
  { id: 'dgn.pillar', src: { pack: 'dgn', file: 'pillar.gltf.glb' }, scale: 0.5, linear: true, footprint: { w: 1, h: 1 }, pathMask: [1], sockets: postSockets('wall'), support: ['dry'], maxRelief: 0.15, noBuildHalo: 0, tags: ['village', 'sanctuary', 'ruin', 'post'] },
  // ---------------------------------------------------------------- clôture fer forgé (Halloween, ×0,5)
  // Pleine hauteur naturelle à ×0,5 : 1,1 (déjà sous 1,2) ; `.tall` = ×1 en vertical (2,2).
  { id: 'hlw.fence.straight', src: { pack: 'hlw', file: 'fence.gltf' }, scale: 0.5, linear: true, tallScaleY: 2, footprint: { w: 2, h: 1 }, pathMask: fill(2, 1, 1), sockets: wallSockets('fence'), support: ['dry'], maxRelief: 0.15, noBuildHalo: 0, tags: ['village', 'sanctuary', 'wall'] },
  { id: 'hlw.fence.broken', src: { pack: 'hlw', file: 'fence_broken.gltf' }, scale: 0.5, linear: true, tallScaleY: 2, footprint: { w: 2, h: 1 }, pathMask: fill(2, 1, 1), sockets: wallSockets('fence'), support: ['dry'], maxRelief: 0.15, noBuildHalo: 0, tags: ['ruin', 'sanctuary', 'wall'] },
  { id: 'hlw.fence.pillar', src: { pack: 'hlw', file: 'fence_pillar.gltf' }, scale: 0.5, linear: true, tallScaleY: 2, footprint: { w: 1, h: 1 }, pathMask: [1], sockets: postSockets('fence'), support: ['dry'], maxRelief: 0.15, noBuildHalo: 0, tags: ['village', 'sanctuary', 'post'] },
  // ---------------------------------------------------------------- palissade (générée)
  { id: 'gen.palisade.2', src: { gen: 'palisade' }, scale: 1, linear: true, footprint: { w: 2, h: 1 }, pathMask: fill(2, 1, 1), sockets: wallSockets('palisade'), support: ['dry'], maxRelief: 0.15, noBuildHalo: 0, tags: ['camp', 'wall'] },
  { id: 'gen.palisade.post', src: { gen: 'palisadePost' }, scale: 1, linear: true, footprint: { w: 1, h: 1 }, pathMask: [1], sockets: postSockets('palisade'), support: ['dry'], maxRelief: 0.15, noBuildHalo: 0, tags: ['camp', 'post'] },
  // ---------------------------------------------------------------- camp
  { id: 'gen.tent', src: { gen: 'tent' }, scale: 1, footprint: { w: 2, h: 2 }, pathMask: fill(2, 2, 1), sockets: NONE, support: ['dry'], maxRelief: 0.15, noBuildHalo: 1, tags: ['camp', 'anchor'] },
  { id: 'gen.campfire', src: { gen: 'campfire' }, scale: 1, light: LIGHTS.campfire, footprint: { w: 1, h: 1 }, pathMask: [0], sockets: NONE, support: ['dry'], maxRelief: 0.15, noBuildHalo: 1, tags: ['camp', 'anchor', 'ambient'] },
  { id: 'gen.banner', src: { gen: 'banner' }, scale: 1, footprint: { w: 1, h: 1 }, pathMask: [1], sockets: NONE, support: ['dry'], maxRelief: 0.3, noBuildHalo: 0, tags: ['camp', 'prop'] },
  { id: 'dgn.barrel.small', src: { pack: 'dgn', file: 'barrel_small.gltf.glb' }, scale: PROP_SCALE, footprint: { w: 1, h: 1 }, pathMask: [1], sockets: NONE, support: ['dry', 'shore'], maxRelief: 0.3, noBuildHalo: 0, tags: ['camp', 'village', 'prop'] },
  { id: 'dgn.box.small', src: { pack: 'dgn', file: 'box_small.gltf.glb' }, scale: PROP_SCALE, footprint: { w: 1, h: 1 }, pathMask: [1], sockets: NONE, support: ['dry', 'shore'], maxRelief: 0.3, noBuildHalo: 0, tags: ['camp', 'village', 'prop'] },
  { id: 'dgn.torch.lit', src: { pack: 'dgn', file: 'torch_lit.gltf.glb' }, scale: PROP_SCALE, light: LIGHTS.torch, sinkFromFile: true, footprint: { w: 1, h: 1 }, pathMask: [0], sockets: NONE, support: ['dry'], maxRelief: 0.3, noBuildHalo: 0, tags: ['camp', 'sanctuary', 'ruin', 'ambient'] },
  // ---------------------------------------------------------------- village, sanctuaire, ruine
  { id: 'hlw.lantern.standing', src: { pack: 'hlw', file: 'lantern_standing.gltf' }, scale: PROP_SCALE, light: LIGHTS.lantern, footprint: { w: 1, h: 1 }, pathMask: [0], sockets: NONE, support: ['dry'], maxRelief: 0.3, noBuildHalo: 0, tags: ['village', 'sanctuary', 'ambient'] },
  { id: 'hlw.bench', src: { pack: 'hlw', file: 'bench.gltf' }, scale: PROP_SCALE, footprint: { w: 2, h: 1 }, pathMask: fill(2, 1, 1), sockets: NONE, support: ['dry'], maxRelief: 0.15, noBuildHalo: 0, tags: ['village', 'sanctuary', 'prop'] },
  { id: 'hlw.shrine', src: { pack: 'hlw', file: 'shrine.gltf' }, scale: PROP_SCALE, footprint: { w: 1, h: 1 }, pathMask: [1], sockets: NONE, support: ['dry'], maxRelief: 0.15, noBuildHalo: 1, tags: ['sanctuary', 'anchor'] },
  { id: 'hlw.gravestone', src: { pack: 'hlw', file: 'gravestone.gltf' }, scale: GRAVESTONE_SCALE, footprint: { w: 1, h: 1 }, pathMask: [1], sockets: NONE, support: ['dry'], maxRelief: 0.3, noBuildHalo: 0, tags: ['sanctuary', 'ruin', 'prop'] },
  { id: 'gen.column.full', src: { gen: 'columnFull' }, scale: 1, footprint: { w: 1, h: 1 }, pathMask: [1], sockets: NONE, support: ['dry'], maxRelief: 0.15, noBuildHalo: 0, tags: ['ruin', 'sanctuary', 'prop'] },
  { id: 'gen.column.broken', src: { gen: 'columnBroken' }, scale: 1, footprint: { w: 1, h: 1 }, pathMask: [1], sockets: NONE, support: ['dry'], maxRelief: 0.3, noBuildHalo: 0, tags: ['ruin', 'prop'] },
  // V1 : les gravats restent à ×0,5 (déjà sous ×0,65 ; à ×0,65 ils grandiraient à 2,3 de haut et 3×2 tuiles).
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
  // ================================================================ P3
  // Bâtiments (ancres de salle) : empreinte pleine bloquante, liseré non constructible de 1, à plat.
  // Échelle Warcraft III : héros à 2,5, bâtiments de 2 à 3,5, tour à 4,5.
  // Maison 2×2 : Medieval Hexagon `building_home_A` (variante rouge, 1 011 triangles) à ×2,3 → 1,82 × 2,14 × 1,96.
  { id: 'hex.house.small', src: { pack: 'hex', file: 'buildings/red/building_home_A_red.gltf' }, scale: 2.3, footprint: { w: 2, h: 2 }, pathMask: fill(2, 2, 1), sockets: NONE, support: ['dry'], maxRelief: 0.15, noBuildHalo: 1, tags: ['village', 'building'] },
  // V1.1 : `hex.house.small` (2,1 de haut, mal lue à côté du héros de 2,5) n'est plus une ancre : `gen.house.2` la remplace.
  // Maison 3×3 et tour 2×2 générées : les maisons B (1 393) et tours (2 138 à 2 864) d'Hexagon dépassent 1 200 triangles.
  { id: 'gen.house.3', src: { gen: 'house3' }, scale: 1, footprint: { w: 3, h: 3 }, pathMask: fill(3, 3, 1), sockets: NONE, support: ['dry'], maxRelief: 0.15, noBuildHalo: 1, tags: ['village', 'anchor', 'building'] },
  { id: 'gen.tower', src: { gen: 'tower' }, scale: 1, footprint: { w: 2, h: 2 }, pathMask: fill(2, 2, 1), sockets: NONE, support: ['dry'], maxRelief: 0.15, noBuildHalo: 1, tags: ['village', 'ruin', 'anchor', 'building'] },
  // Nature verte (une seule famille de verts, case Hexagon) : feuillu et rochers générés, ≤ 60 triangles.
  // Feuillu et rochers bloquent leur tuile (ce ne sont pas des pièces d'ambiance) ; le houppier déborde de 0,25.
  { id: 'gen.tree.leafy', src: { gen: 'leafy' }, scale: 1, footprint: { w: 1, h: 1 }, pathMask: [1], sockets: NONE, support: ['dry', 'shore'], maxRelief: 0.6, noBuildHalo: 0, tags: ['nature', 'village'] },
  { id: 'gen.rock.medium', src: { gen: 'rockMedium' }, scale: 1, sink: 0.04, footprint: { w: 1, h: 1 }, pathMask: [1], sockets: NONE, support: ['dry', 'shore'], maxRelief: 0.6, noBuildHalo: 0, tags: ['nature', 'ruin'] },
  { id: 'gen.rock.large', src: { gen: 'rockLarge' }, scale: 1, sink: 0.08, footprint: { w: 2, h: 2 }, pathMask: fill(2, 2, 1), sockets: NONE, support: ['dry', 'shore'], maxRelief: 0.6, noBuildHalo: 0, tags: ['nature', 'ruin'] },
  // Camp : grande tente (ancre), abri ouvert (dépendance), totem de camp de monstres (ancre).
  { id: 'gen.tent.large', src: { gen: 'tentLarge' }, scale: 1, footprint: { w: 3, h: 2 }, pathMask: fill(3, 2, 1), sockets: NONE, support: ['dry'], maxRelief: 0.15, noBuildHalo: 1, tags: ['camp', 'anchor'] },
  { id: 'gen.shelter', src: { gen: 'shelter' }, scale: 1, footprint: { w: 2, h: 2 }, pathMask: fill(2, 2, 1), sockets: NONE, support: ['dry'], maxRelief: 0.15, noBuildHalo: 1, tags: ['camp', 'dependency'] },
  { id: 'gen.totem', src: { gen: 'totem' }, scale: 1, footprint: { w: 1, h: 1 }, pathMask: [1], sockets: NONE, support: ['dry'], maxRelief: 0.3, noBuildHalo: 1, tags: ['camp', 'anchor'] },
  // Trésor et sanctuaire : coffre Dungeon à ×0,65 (1,11 × 0,85 × 0,94, 728 triangles), stèle et autel bas générés.
  { id: 'dgn.chest', src: { pack: 'dgn', file: 'chest.glb' }, scale: PROP_SCALE, footprint: { w: 2, h: 1 }, pathMask: fill(2, 1, 1), sockets: NONE, support: ['dry'], maxRelief: 0.15, noBuildHalo: 1, tags: ['sanctuary', 'ruin', 'village', 'anchor', 'treasure'] },
  { id: 'gen.stele', src: { gen: 'stele' }, scale: 1, footprint: { w: 1, h: 1 }, pathMask: [1], sockets: NONE, support: ['dry'], maxRelief: 0.15, noBuildHalo: 1, tags: ['sanctuary', 'ruin', 'anchor'] },
  { id: 'gen.altar', src: { gen: 'altar' }, scale: 1, footprint: { w: 2, h: 1 }, pathMask: fill(2, 1, 1), sockets: NONE, support: ['dry'], maxRelief: 0.15, noBuildHalo: 1, tags: ['sanctuary', 'anchor'] },
  // Relief en terrasses (pour H6) : marches qui rachètent exactement un palier (0,475) sur 2 tuiles de large
  // et une de profondeur, montée vers le nord, passage obligé ; socles de hauteur visible = 1 palier.
  { id: 'gen.stairs.1', src: { gen: 'stairs' }, scale: 1, footprint: { w: 2, h: 1 }, pathMask: fill(2, 1, 2), sockets: NONE, support: ['dry'], maxRelief: 0.15, noBuildHalo: 1, tags: ['village', 'camp', 'ruin', 'sanctuary', 'stairs'] },
  { id: 'gen.plinth.2', src: { gen: 'plinth2' }, scale: 1, footprint: { w: 2, h: 2 }, pathMask: fill(2, 2, 1), sockets: NONE, support: ['dry'], maxRelief: 0.15, noBuildHalo: 0, tags: ['village', 'sanctuary', 'ruin', 'plinth'] },
  { id: 'gen.plinth.3', src: { gen: 'plinth3' }, scale: 1, footprint: { w: 3, h: 3 }, pathMask: fill(3, 3, 1), sockets: NONE, support: ['dry'], maxRelief: 0.15, noBuildHalo: 0, tags: ['village', 'sanctuary', 'ruin', 'plinth'] },
  // Sol : dalle de chemin Dungeon `floor_tile_small` à ×0,5 (1 × 1, dessus à +0,025), non bloquante.
  { id: 'dgn.floor.path', src: { pack: 'dgn', file: 'floor_tile_small.gltf.glb' }, scale: 0.5, sinkFromFile: true, footprint: { w: 1, h: 1 }, pathMask: [0], sockets: NONE, support: ['dry'], maxRelief: 0.15, noBuildHalo: 0, tags: ['village', 'sanctuary', 'ruin', 'ambient', 'path'] },
  // ================================================================ V1 — enceintes lisibles, portes, village
  // Ajouts en fin de table (l'ordre des pièces ne change pas pour les existantes).
  // Palissade : module d'une tuile et angle (deux pans pleins à 90°, pivot au centre de la tuile).
  { id: 'gen.palisade.1', src: { gen: 'palisade1' }, scale: 1, linear: true, footprint: { w: 1, h: 1 }, pathMask: [1], sockets: wallSockets('palisade'), support: ['dry'], maxRelief: 0.15, noBuildHalo: 0, tags: ['camp', 'wall'] },
  { id: 'gen.palisade.corner', src: { gen: 'palisadeCorner' }, scale: 1, linear: true, pivot: 'origin', footprint: { w: 1, h: 1 }, pathMask: [1], sockets: cornerSockets('palisade'), support: ['dry'], maxRelief: 0.15, noBuildHalo: 0, tags: ['camp', 'corner'] },
  // Clôture : module d'une tuile et angle générés dans le style de `fence.gltf` à ×0,5 (socle de pierre, barreaux
  // de fer, mesures du fichier) ; ids `hlw.` pour la famille, source générée (étiquette `generated`). 1,1 ; `.tall` 2,2.
  { id: 'hlw.fence.1', src: { gen: 'fence1' }, scale: 1, linear: true, tallScaleY: 2, footprint: { w: 1, h: 1 }, pathMask: [1], sockets: wallSockets('fence'), support: ['dry'], maxRelief: 0.15, noBuildHalo: 0, tags: ['village', 'sanctuary', 'wall'] },
  { id: 'hlw.fence.corner', src: { gen: 'fenceCorner' }, scale: 1, linear: true, tallScaleY: 2, pivot: 'origin', footprint: { w: 1, h: 1 }, pathMask: [1], sockets: cornerSockets('fence'), support: ['dry'], maxRelief: 0.15, noBuildHalo: 0, tags: ['village', 'sanctuary', 'corner'] },
  // Poteaux de porte, un par famille : corps plein ≤ 1,2 = hauteur occultante (`occludingHeight` → PieceDef.height),
  // élément fin au-dessus (mât à bannière rouge ; lanterne sur potence pour la clôture), hauteur totale dans kit.json.
  { id: 'gen.gatepost.stone', src: { gen: 'gatepostStone' }, scale: 1, occludingHeight: 1.2, footprint: { w: 1, h: 1 }, pathMask: [1], sockets: postSockets('wall'), support: ['dry'], maxRelief: 0.15, noBuildHalo: 0, tags: ['village', 'sanctuary', 'ruin', 'post', 'gate-post', 'mast'] },
  { id: 'gen.gatepost.palisade', src: { gen: 'gatepostPalisade' }, scale: 1, occludingHeight: 1.2, footprint: { w: 1, h: 1 }, pathMask: [1], sockets: postSockets('palisade'), support: ['dry'], maxRelief: 0.15, noBuildHalo: 0, tags: ['camp', 'post', 'gate-post', 'mast'] },
  { id: 'gen.gatepost.fence', src: { gen: 'gatepostFence' }, scale: 1, light: LIGHTS.lantern, occludingHeight: 1.15, footprint: { w: 1, h: 1 }, pathMask: [1], sockets: postSockets('fence'), support: ['dry'], maxRelief: 0.15, noBuildHalo: 0, tags: ['village', 'sanctuary', 'post', 'gate-post', 'mast'] },
  // Village : maison 2×2 générée (même style que la 3×3, 2,6 de haut), ancre avec liseré comme les autres bâtiments.
  { id: 'gen.house.2', src: { gen: 'house2' }, scale: 1, footprint: { w: 2, h: 2 }, pathMask: fill(2, 2, 1), sockets: NONE, support: ['dry'], maxRelief: 0.15, noBuildHalo: 1, tags: ['village', 'anchor', 'building'] },
  // Ancres de village SANS liseré (`noBuildHalo: 0`) : posables dans la salle de l'objectif (7×7, liseré réservé 5×5).
  { id: 'gen.well', src: { gen: 'well' }, scale: 1, footprint: { w: 2, h: 2 }, pathMask: fill(2, 2, 1), sockets: NONE, support: ['dry'], maxRelief: 0.15, noBuildHalo: 0, tags: ['village', 'anchor'] },
  { id: 'gen.stall', src: { gen: 'stall' }, scale: 1, footprint: { w: 2, h: 1 }, pathMask: fill(2, 1, 1), sockets: NONE, support: ['dry'], maxRelief: 0.15, noBuildHalo: 0, tags: ['village', 'anchor'] },
  { id: 'gen.cart', src: { gen: 'cart' }, scale: 1, footprint: { w: 2, h: 1 }, pathMask: fill(2, 1, 1), sockets: NONE, support: ['dry'], maxRelief: 0.15, noBuildHalo: 0, tags: ['village', 'anchor'] },
];

export { LOW_CAP };
