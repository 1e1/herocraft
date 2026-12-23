/**
 * [SPEC-RND-005] Les quatre cartes de plateau ([SPEC-BRD-001]) montées en textures RGBA8.
 *
 * Créées une fois par carte générée (réutilisées si la carte suivante a la même taille : seul le contenu est
 * réécrit), mises à jour par rectangle sale (`applyDirty`, `texSubImage2D`) quand une pose change. Sans mipmaps,
 * bord recopié (clamp). Filtrage : bilinéaire pour `overlay`, `groundState`, `boardLight` (codages monotones) ;
 * au plus proche pour `surface`, dont les indices de couche ne se filtrent pas (rapport a1-plateau, écart 3).
 * Téléversées sans retournement : la ligne 0 (nord) est à v = 0 (voir `board-uv.ts`).
 */
import type { Scene } from '@babylonjs/core/scene';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import type { InternalTexture } from '@babylonjs/core/Materials/Textures/internalTexture';
import type { BoardMaps, TexelRect } from '../../core/board';

export type BoardMapName = 'surface' | 'overlay' | 'groundState' | 'boardLight';
export const BOARD_MAP_NAMES: readonly BoardMapName[] = ['surface', 'overlay', 'groundState', 'boardLight'];

const SAMPLING: Record<BoardMapName, number> = {
  surface: Texture.NEAREST_SAMPLINGMODE,
  overlay: Texture.BILINEAR_SAMPLINGMODE,
  groundState: Texture.BILINEAR_SAMPLINGMODE,
  boardLight: Texture.BILINEAR_SAMPLINGMODE
};

/** Dimensions d'une carte (texels). */
export function boardMapSize(maps: BoardMaps, name: BoardMapName): { w: number; h: number } {
  return name === 'boardLight' ? { w: maps.lightWidth, h: maps.lightHeight } : { w: maps.width, h: maps.height };
}

/** Copie du rectangle (bornes incluses) d'une carte RGBA8 rangée ligne par ligne, en un bloc contigu. */
export function extractRect(data: Uint8Array, width: number, r: TexelRect): Uint8Array {
  const w = r.x1 - r.x0 + 1, h = r.y1 - r.y0 + 1;
  const out = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) out.set(data.subarray(((r.y0 + y) * width + r.x0) * 4, ((r.y0 + y) * width + r.x1 + 1) * 4), y * w * 4);
  return out;
}

export class BoardTextures {
  private readonly scene: Scene;
  private maps: BoardMaps;
  readonly textures: Record<BoardMapName, RawTexture>;
  /** Téléversements depuis la création (complets et partiels), pour les sondes et les tests. */
  readonly uploads = { full: 0, partial: 0, texels: 0, light: 0 };

  constructor(scene: Scene, maps: BoardMaps) {
    this.scene = scene;
    this.maps = maps;
    const make = (name: BoardMapName): RawTexture => {
      const { w, h } = boardMapSize(maps, name);
      const t = RawTexture.CreateRGBATexture(maps[name], w, h, scene, false, false, SAMPLING[name]);
      t.name = `board_${name}`;
      t.wrapU = Texture.CLAMP_ADDRESSMODE;
      t.wrapV = Texture.CLAMP_ADDRESSMODE;
      return t;
    };
    this.textures = { surface: make('surface'), overlay: make('overlay'), groundState: make('groundState'), boardLight: make('boardLight') };
    this.uploads.full += 4;
  }

  /** Même taille de cartes ? (sinon l'appelant recrée les textures) */
  fits(maps: BoardMaps): boolean {
    return maps.width === this.maps.width && maps.height === this.maps.height && maps.lightWidth === this.maps.lightWidth && maps.lightHeight === this.maps.lightHeight;
  }

  /** Nouvelle carte de même taille : contenu réécrit en entier, textures conservées. */
  replace(maps: BoardMaps): void {
    if (!this.fits(maps)) throw new Error('BoardTextures.replace : taille différente, recréer les textures');
    this.maps = maps;
    for (const n of BOARD_MAP_NAMES) this.textures[n].update(maps[n]);
    this.uploads.full += 4;
  }

  /**
   * Rectangle sale de `updateBoardMaps` (texels des cartes 4×4) : `surface` et `overlay` sont réécrites dans ce
   * rectangle seulement ; `groundState` ne dépend pas des poses. `boardLight` (réécrite en entier par le cœur, une
   * pose du kit pouvant porter une lumière, `emitsLight`) est renvoyée en entier si `light` ([SPEC-BRD-001]).
   */
  applyDirty(rect: TexelRect, light = false): void {
    // `updateTextureData` est sur ThinEngine (WebGL), WebGPU et NullEngine hérité ; absent du type AbstractEngine
    const engine = this.scene.getEngine() as unknown as { updateTextureData(t: InternalTexture, d: ArrayBufferView, x: number, y: number, w: number, h: number): void };
    for (const n of ['surface', 'overlay'] as const) {
      const tex = this.textures[n].getInternalTexture();
      if (!tex) continue;
      const w = rect.x1 - rect.x0 + 1, h = rect.y1 - rect.y0 + 1;
      engine.updateTextureData(tex, extractRect(this.maps[n], this.maps.width, rect), rect.x0, rect.y0, w, h);
      this.uploads.partial++;
      this.uploads.texels += w * h;
    }
    if (light) {
      const tex = this.textures.boardLight.getInternalTexture();
      if (tex) {
        engine.updateTextureData(tex, this.maps.boardLight, 0, 0, this.maps.lightWidth, this.maps.lightHeight);
        this.uploads.light++;
      }
    }
  }

  /** Octets des quatre textures (RGBA8, sans mipmaps). */
  bytes(): number {
    return BOARD_MAP_NAMES.reduce((s, n) => { const { w, h } = boardMapSize(this.maps, n); return s + w * h * 4; }, 0);
  }

  isReady(): boolean {
    return BOARD_MAP_NAMES.every(n => this.textures[n].isReady());
  }

  dispose(): void {
    for (const n of BOARD_MAP_NAMES) this.textures[n].dispose();
  }
}
