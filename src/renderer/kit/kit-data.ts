/**
 * [SPEC-DRS-003] Données de rendu du kit (jalon H4) : format de `public/kit/kit.json` + `kit.bin`,
 * produits par `tools/kit/build-kit.mjs`. Ce qui est propre au rendu (maillage source, échelle
 * verticale de variante, débord) vit ici et non dans `PieceDef`.
 */

/** Un maillage source dans `kit.bin` : décalages en octets, sommets cuits (pivot au centre, base à y = 0). */
export interface KitMeshEntry {
  id: string;
  vertexCount: number;
  indexCount: number;
  /** float32 × 3 par sommet */
  positions: number;
  /** float32 × 3 par sommet */
  normals: number;
  /** float32 × 2 par sommet, déjà recalés dans l'atlas fusionné */
  uvs: number;
  /** uint16 × indexCount, ordre Babylon (pas de réinversion au runtime) */
  indices: number;
  min: [number, number, number];
  max: [number, number, number];
}

/** Rendu d'une pièce du manifeste. */
export interface KitPieceRender {
  /** Maillage source ; partagé entre variantes basse et haute. */
  mesh: string;
  /** Échelle verticale par instance (variante basse ≤ 1,2 ou pleine hauteur). */
  scaleY: number;
  /** Débord déclaré au-delà de l'empreinte, en unités monde (branches…). */
  overhang: number;
}

export interface KitIndex {
  format: 'herocraft-kit/1';
  atlas: string;
  bin: string;
  byteLength: number;
  meshes: KitMeshEntry[];
  pieces: Record<string, KitPieceRender>;
}

/** Kit chargé : index, binaire, et URL de l'atlas (null = pas de texture, ex. sous NullEngine). */
export interface KitData {
  index: KitIndex;
  bin: ArrayBuffer;
  atlasUrl: string | null;
}

/** Vues typées sur le binaire d'un maillage source. */
export function meshArrays(kit: KitData, m: KitMeshEntry) {
  return {
    positions: new Float32Array(kit.bin, m.positions, m.vertexCount * 3),
    normals: new Float32Array(kit.bin, m.normals, m.vertexCount * 3),
    uvs: new Float32Array(kit.bin, m.uvs, m.vertexCount * 2),
    indices: new Uint16Array(kit.bin, m.indices, m.indexCount)
  };
}

/** Assemble un kit à partir de données déjà en mémoire (tests, outils) ; vérifie la cohérence. */
export function kitFromBuffers(index: KitIndex, bin: ArrayBuffer, atlasUrl: string | null = null): KitData {
  if (index.format !== 'herocraft-kit/1') throw new Error(`format de kit inattendu : ${index.format}`);
  if (bin.byteLength !== index.byteLength) throw new Error(`kit.bin : ${bin.byteLength} octets au lieu de ${index.byteLength}`);
  return { index, bin, atlasUrl };
}

/**
 * Charge le kit par fetch (`<base>kit.json`, puis le binaire). Renvoie `null` sans lever d'erreur
 * si quoi que ce soit manque : le rendu passe alors en repli procédural.
 */
export async function fetchKit(baseUrl: string): Promise<KitData | null> {
  try {
    const r = await fetch(`${baseUrl}kit.json`);
    if (!r.ok) throw new Error(`kit.json : HTTP ${r.status}`);
    const index = (await r.json()) as KitIndex;
    const b = await fetch(`${baseUrl}${index.bin}`);
    if (!b.ok) throw new Error(`${index.bin} : HTTP ${b.status}`);
    return kitFromBuffers(index, await b.arrayBuffer(), `${baseUrl}${index.atlas}`);
  } catch (e) {
    console.warn('[kit] kit indisponible, repli procédural :', e);
    return null;
  }
}
