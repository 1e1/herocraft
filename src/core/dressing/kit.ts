/**
 * [SPEC-DRS-002] Accès pur au manifeste du kit d'habillage (jalon H4).
 *
 * `kit-manifest.json` est généré par `node tools/kit/build-kit.mjs <cache>` : ne pas l'éditer à la main.
 * Le cœur ne voit que des `PieceDef` ; la géométrie et les échelles de rendu restent dans
 * `public/kit/kit.json` (lu par `src/renderer/kit/`).
 *
 * Conventions ajoutées au contrat gelé de `types.ts` (sans le modifier) :
 * - Variante par défaut d'une pièce linéaire = variante basse (hauteur ≤ 1,2) ; la pleine hauteur
 *   porte l'id `<id>.tall` et l'étiquette `tall` (bords nord des salles).
 * - Sockets : deux arêtes se raccordent si elles portent la même famille (`socketsMate`).
 *   Les pièces de rôle `post` (poteaux, piliers) sont terminales : leurs arêtes non appariées
 *   ferment la chaîne et n'ont pas à être appariées (`isTerminalPiece`).
 * - `meshOf` : maillage source de chaque pièce ; deux pièces de même maillage coûtent un seul
 *   draw call. Budget VIS-2 : ≤ 35 maillages sources distincts **par carte** (`kitSourceMeshCount`
 *   sur les poses) ; le manifeste peut en contenir jusqu'à 64 (V1).
 * - Rôles (étiquettes) : `anchor`, `dependency`, `building`, `wall`, `corner`, `post`, `prop`,
 *   `ambient`, `nature`, `stairs`, `plinth`, `path`, `treasure`, `gate-post`, `mast`. Un angle (`corner`)
 *   se raccorde sur deux arêtes adjacentes (nord et est à la rotation 0) ; un module d'une tuile, sur
 *   deux arêtes opposées (est et ouest), comme un module de 2.
 * - V1 — enceintes : chaque famille (pierre `wall`, palissade `palisade`, clôture `fence`) a module de 2,
 *   module de 1, angle, poteau (`post`) et poteau de porte (`post` + `gate-post` + `mast`, une seule
 *   variante). Les poteaux ordinaires ne portent pas `gate-post` ; une ruine encadre ses ouvertures de
 *   piliers ordinaires (architecture v1.2), les autres familles de leur poteau de porte.
 * - V1 — hauteur occultante : `PieceDef.height` est la hauteur qui masque le sol à la caméra (VIS-1),
 *   celle du corps plein. Pour une pièce `mast` (poteau de porte), un élément fin (mât, bannière,
 *   potence) dépasse au-dessus sans masquer le chemin ; sa hauteur totale n'est que dans `kit.json`
 *   (`pieces[id].totalHeight`, donnée de rendu). Pour toute autre pièce, `totalHeight === height`.
 */
import type { PieceDef, Placement, SocketKind } from './types';
import manifest from './kit-manifest.json';

interface KitManifestFile {
  format: string;
  sourceMeshes: number;
  meshOf: Record<string, string>;
  pieces: PieceDef[];
}

const FILE = manifest as unknown as KitManifestFile;

/** Budget VIS-2 : triangles du kit par carte. */
export const KIT_TRIANGLE_BUDGET = 85_000;
/** Budget VIS-2 : maillages sources distincts par carte (un draw call chacun). */
export const KIT_MAX_SOURCE_MESHES = 35;
/** Plafond de maillages sources du manifeste entier (P3 : 48 ; V1 : 64). Le budget de 35 reste par carte. */
export const KIT_MANIFEST_MAX_SOURCE_MESHES = 64;
/** Hauteur d'un palier du mode terrasses (TERRACE_HEIGHT_SCALE / DEFAULT_TERRACE_STEPS = 3,8 / 8). */
export const KIT_TERRACE_STEP = 0.475;
/** Plafond de hauteur des variantes basses (décision D2). */
export const KIT_LOW_HEIGHT_CAP = 1.2;

export const KIT_PIECES: readonly PieceDef[] = Object.freeze(FILE.pieces.map(p => Object.freeze(p)));

const BY_ID: ReadonlyMap<string, PieceDef> = new Map(KIT_PIECES.map(p => [p.id, p]));

/** Pièce par identifiant, ou `undefined`. */
export function kitPiece(id: string): PieceDef | undefined {
  return BY_ID.get(id);
}

/** Pièce par identifiant ; lève une erreur si elle n'existe pas. */
export function requireKitPiece(id: string): PieceDef {
  const p = BY_ID.get(id);
  if (!p) throw new Error(`pièce de kit inconnue : ${id}`);
  return p;
}

/** Maillage source d'une pièce (les variantes basse et haute partagent le leur). */
export function kitSourceMeshOf(id: string): string | undefined {
  return FILE.meshOf[id];
}

/**
 * Nombre de maillages sources distincts (donc de draw calls du kit) utilisés par une liste de poses
 * ou de pièces ; sans argument, par le manifeste entier. Pur. Une pièce inconnue lève une erreur.
 */
export function kitSourceMeshCount(items: readonly (Pick<Placement, 'pieceId'> | Pick<PieceDef, 'id'>)[] = KIT_PIECES): number {
  const meshes = new Set<string>();
  for (const it of items) {
    const id = 'pieceId' in it ? it.pieceId : it.id;
    const mesh = FILE.meshOf[id];
    if (mesh === undefined) throw new Error(`pièce de kit inconnue : ${id}`);
    meshes.add(mesh);
  }
  return meshes.size;
}

/** Empreinte après rotation (quarts de tour). */
export function rotatedFootprint(def: PieceDef, rot: number): { w: number; h: number } {
  return rot % 2 === 0 ? { ...def.footprint } : { w: def.footprint.h, h: def.footprint.w };
}

/**
 * Triangles d'un ensemble de poses (budget VIS-2). Une pose dont la pièce est inconnue
 * lève une erreur plutôt que de compter zéro.
 */
export function kitTriangleCount(placements: readonly Pick<Placement, 'pieceId'>[], lookup: (id: string) => PieceDef | undefined = kitPiece): number {
  let n = 0;
  for (const pl of placements) {
    const def = lookup(pl.pieceId);
    if (!def) throw new Error(`pièce de kit inconnue : ${pl.pieceId}`);
    n += def.tris;
  }
  return n;
}

/** Deux arêtes se raccordent si elles portent la même famille non vide. */
export function socketsMate(a: SocketKind, b: SocketKind): boolean {
  return a !== 'none' && a === b;
}

/** Une pièce terminale (poteau, pilier) ferme une chaîne : ses arêtes libres sont permises. */
export function isTerminalPiece(def: PieceDef): boolean {
  return def.tags.includes('post');
}

/** Variante basse (par défaut) d'une pièce linéaire, à partir de l'une ou l'autre de ses variantes. */
export function lowVariantOf(id: string): string {
  return id.endsWith('.tall') ? id.slice(0, -'.tall'.length) : id;
}

/** Variante pleine hauteur d'une pièce linéaire, ou `undefined` si la pièce n'en a pas. */
export function tallVariantOf(id: string): string | undefined {
  const tall = `${lowVariantOf(id)}.tall`;
  return BY_ID.has(tall) ? tall : undefined;
}
