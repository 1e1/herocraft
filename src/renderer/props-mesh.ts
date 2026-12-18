/**
 * [SPEC-RND-002] & [SPEC-NAV-002] Rendu 3D des Props, du Héros 2x2 et du Tracé A*
 */
import { Scene } from '@babylonjs/core/scene';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { GeneratedMap, PropType } from '../core/types';
import {
  DEFAULT_SURFACE_OPTIONS,
  SurfaceOptions,
  footprintBaseY,
  footprintCenterWorld,
  tileToWorld,
  tileTopY
} from '../core/terrain/surface';
import { COMMON_COLORS } from './palette';
import type { HeroCharacter } from './hero-character';

/**
 * Pièces volontairement enfoncées sous la surface (profondeur en unités monde, mesurée à la base).
 * Les rochers et filons sont des octaèdres : posés sur leur pointe, ils paraîtraient en équilibre.
 */
export const PROP_SINK_DEPTH: Partial<Record<PropType, number>> = {
  BOULDER: 0.1,
  ORE_VEIN_IRON: 0.15,
  ORE_VEIN_GOLD: 0.15
};

/** Hauteur de l'axe du ruban de chemin au-dessus de la base du héros 2×2. */
export const PATH_RIBBON_LIFT = 0.22;
export const PATH_RIBBON_RADIUS = 0.16;
export const PATH_RIBBON_TESSELLATION = 8;

/** Empreinte du héros [SPEC-MAP-003]. */
const HERO_FOOTPRINT = 2;

export interface PropMeshMetadata {
  tileX: number;
  tileY: number;
  prop: PropType;
  /** Objets multi-tuiles (marqueur d'objectif) : empreinte qui fixe la base. */
  footprint?: { x: number; y: number; w: number; h: number };
}

/** Recale la géométrie pour que le pivot soit au bas de la boîte englobante (Y local = 0). */
export function sitOnBase(mesh: Mesh): Mesh {
  mesh.refreshBoundingInfo();
  const minY = mesh.getBoundingInfo().boundingBox.minimum.y;
  mesh.bakeTransformIntoVertices(Matrix.Translation(0, -minY, 0));
  mesh.refreshBoundingInfo();
  return mesh;
}

export class PropsRenderer {
  private scene: Scene;
  private spawnedMeshes: Mesh[] = [];
  /** Héros affiché : le personnage s'il est chargé, sinon le pion procédural. Créé une fois, déplacé ensuite. */
  private heroPawn: Mesh | null = null;
  private proceduralPawn: Mesh | null = null;
  private heroCharacter: HeroCharacter | null = null;
  private lastHero: { x: number; y: number; map: GeneratedMap } | null = null;
  private pathMesh: Mesh | null = null;
  private surface: SurfaceOptions = { ...DEFAULT_SURFACE_OPTIONS };

  constructor(scene: Scene) {
    this.scene = scene;
  }

  /** Mode et paliers du terrain courant (fournis par DioramaScene). */
  public setSurfaceOptions(opts: SurfaceOptions): void {
    this.surface = { ...opts };
  }

  public getPropMeshes(): readonly Mesh[] {
    return this.spawnedMeshes;
  }

  public getHeroPawn(): Mesh | null {
    return this.heroPawn;
  }

  public getPathMesh(): Mesh | null {
    return this.pathMesh;
  }

  public clear(): void {
    for (const m of this.spawnedMeshes) {
      m.dispose();
    }
    this.spawnedMeshes = [];
    // Le héros n'est pas détruit : il est replacé par le prochain renderHeroPawn.
    if (this.pathMesh) {
      this.pathMesh.dispose();
      this.pathMesh = null;
    }
  }

  /**
   * Crée et instancie les modèles 3D pour la végétation, rochers et ruines
   */
  public renderProps(mapData: GeneratedMap): void {
    const width = mapData.width;
    const height = mapData.height;

    // Matériaux partagés
    const trunkMat = new StandardMaterial('trunkMat', this.scene);
    trunkMat.diffuseColor = Color3.FromHexString('#5c3a21');

    const foliageGreenMat = new StandardMaterial('foliageGreen', this.scene);
    foliageGreenMat.diffuseColor = Color3.FromHexString('#4a8f29');

    const foliageAutumnMat = new StandardMaterial('foliageAutumn', this.scene);
    foliageAutumnMat.diffuseColor = Color3.FromHexString('#d9531e');

    const foliagePineMat = new StandardMaterial('foliagePine', this.scene);
    foliagePineMat.diffuseColor = Color3.FromHexString('#255431');

    const rockMat = new StandardMaterial('rockMat', this.scene);
    rockMat.diffuseColor = Color3.FromHexString('#6b6770');

    const ruinMat = new StandardMaterial('ruinMat', this.scene);
    ruinMat.diffuseColor = Color3.FromHexString('#c2b8a3');

    // Modèles de base (gabarits)
    // Gabarits : pivot à la base (sitOnBase), enfants placés depuis la base.
    const baseDeciduous = sitOnBase(MeshBuilder.CreateCylinder('base_deciduous_trunk', { height: 0.6, diameter: 0.2 }, this.scene));
    baseDeciduous.material = trunkMat;
    const foliageSphere = MeshBuilder.CreateSphere('foliage_sphere', { diameter: 0.85, segments: 4 }, this.scene);
    foliageSphere.position.y = 0.85;
    foliageSphere.parent = baseDeciduous;
    foliageSphere.material = foliageGreenMat;
    baseDeciduous.setEnabled(false);

    const basePine = sitOnBase(MeshBuilder.CreateCylinder('base_pine_trunk', { height: 0.5, diameter: 0.16 }, this.scene));
    basePine.material = trunkMat;
    const pineCone = MeshBuilder.CreateCylinder('pine_cone', { height: 1.1, diameterTop: 0.05, diameterBottom: 0.8, tessellation: 5 }, this.scene);
    pineCone.position.y = 0.9;
    pineCone.parent = basePine;
    pineCone.material = foliagePineMat;
    basePine.setEnabled(false);

    const baseRock = sitOnBase(MeshBuilder.CreatePolyhedron('base_rock', { type: 1, size: 0.35 }, this.scene));
    baseRock.material = rockMat;
    baseRock.setEnabled(false);

    const baseRuin = sitOnBase(MeshBuilder.CreateCylinder('base_ruin', { height: 1.0, diameter: 0.35, tessellation: 6 }, this.scene));
    baseRuin.material = ruinMat;
    baseRuin.setEnabled(false);

    // [SPEC-PRP-001] Nouveaux gabarits interactifs et destructibles
    const barrelMat = new StandardMaterial('barrelMat', this.scene);
    barrelMat.diffuseColor = Color3.FromHexString('#78350f');
    const baseBarrel = sitOnBase(MeshBuilder.CreateCylinder('base_barrel', { height: 0.5, diameter: 0.38, tessellation: 8 }, this.scene));
    baseBarrel.material = barrelMat;
    baseBarrel.setEnabled(false);

    const crateMat = new StandardMaterial('crateMat', this.scene);
    crateMat.diffuseColor = Color3.FromHexString('#92400e');
    const baseCrate = sitOnBase(MeshBuilder.CreateBox('base_crate', { size: 0.42 }, this.scene));
    baseCrate.material = crateMat;
    baseCrate.setEnabled(false);

    const chestMat = new StandardMaterial('chestMat', this.scene);
    chestMat.diffuseColor = Color3.FromHexString('#d97706');
    chestMat.emissiveColor = new Color3(0.2, 0.15, 0.05);
    const baseChest = sitOnBase(MeshBuilder.CreateBox('base_chest', { width: 0.6, height: 0.4, depth: 0.4 }, this.scene));
    baseChest.material = chestMat;
    baseChest.setEnabled(false);

    const altarMat = new StandardMaterial('altarMat', this.scene);
    altarMat.diffuseColor = Color3.FromHexString('#64748b');
    const baseAltar = sitOnBase(MeshBuilder.CreateCylinder('base_altar', { height: 0.5, diameter: 0.7, tessellation: 8 }, this.scene));
    baseAltar.material = altarMat;
    const altarGem = MeshBuilder.CreateSphere('altar_gem', { diameter: 0.3, segments: 6 }, this.scene);
    altarGem.position.y = 0.7;
    altarGem.parent = baseAltar;
    const gemMat = new StandardMaterial('gemMat', this.scene);
    gemMat.diffuseColor = Color3.FromHexString('#06b6d4');
    gemMat.emissiveColor = new Color3(0.1, 0.5, 0.8);
    altarGem.material = gemMat;
    baseAltar.setEnabled(false);

    const totemMat = new StandardMaterial('totemMat', this.scene);
    totemMat.diffuseColor = Color3.FromHexString('#b91c1c');
    totemMat.emissiveColor = new Color3(0.3, 0.05, 0.05);
    const baseTotem = sitOnBase(MeshBuilder.CreateCylinder('base_totem', { height: 1.2, diameter: 0.18 }, this.scene));
    baseTotem.material = totemMat;
    const skull = MeshBuilder.CreateSphere('totem_skull', { diameter: 0.35, segments: 6 }, this.scene);
    skull.position.y = 1.3;
    skull.parent = baseTotem;
    baseTotem.setEnabled(false);

    const barricadeMat = new StandardMaterial('barricadeMat', this.scene);
    barricadeMat.diffuseColor = Color3.FromHexString('#451a03');
    const baseBarricade = sitOnBase(MeshBuilder.CreateBox('base_barricade', { width: 0.85, height: 0.6, depth: 0.25 }, this.scene));
    baseBarricade.material = barricadeMat;
    baseBarricade.setEnabled(false);

    const ironMat = new StandardMaterial('ironMat', this.scene);
    ironMat.diffuseColor = Color3.FromHexString('#94a3b8');
    ironMat.specularColor = new Color3(0.4, 0.4, 0.4);
    const baseIron = sitOnBase(MeshBuilder.CreatePolyhedron('base_iron', { type: 1, size: 0.38 }, this.scene));
    baseIron.material = ironMat;
    baseIron.setEnabled(false);

    const goldMat = new StandardMaterial('goldOreMat', this.scene);
    goldMat.diffuseColor = Color3.FromHexString('#facc15');
    goldMat.emissiveColor = new Color3(0.25, 0.2, 0.02);
    const baseGold = sitOnBase(MeshBuilder.CreatePolyhedron('base_gold', { type: 1, size: 0.38 }, this.scene));
    baseGold.material = goldMat;
    baseGold.setEnabled(false);

    // Parcours des tuiles
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const tile = mapData.tiles[y][x];
        const prop = tile.prop;
        if (!prop || prop === 'FLOWER_CLUSTER' || prop === 'REEDS') continue;

        const center = tileToWorld(mapData, x, y);
        // Objet d'une tuile : base à la surface au centre de la tuile, moins l'enfoncement déclaré.
        let posY = tileTopY(mapData, x, y, this.surface) - (PROP_SINK_DEPTH[prop] ?? 0);
        const metadata: PropMeshMetadata = { tileX: x, tileY: y, prop };

        let instance: Mesh | null = null;

        if (prop === 'TREE_DECIDUOUS') {
          instance = baseDeciduous.clone(`tree_${x}_${y}`);
          const s = 0.8 + (x * 7 + y * 13) % 5 * 0.1;
          instance.scaling.set(s, s, s);
        } else if (prop === 'TREE_AUTUMN') {
          instance = baseDeciduous.clone(`tree_aut_${x}_${y}`);
          const child = instance.getChildren()[0] as Mesh;
          if (child) child.material = foliageAutumnMat;
          const s = 0.85 + (x * 3 + y * 11) % 4 * 0.1;
          instance.scaling.set(s, s, s);
        } else if (prop === 'TREE_PINE') {
          instance = basePine.clone(`pine_${x}_${y}`);
          const s = 0.75 + (x * 5 + y * 17) % 6 * 0.1;
          instance.scaling.set(s, s, s);
        } else if (prop === 'BOULDER') {
          instance = baseRock.clone(`rock_${x}_${y}`);
          const s = 0.7 + (x * 9 + y * 23) % 5 * 0.15;
          instance.scaling.set(s * 1.2, s * 0.8, s);
        } else if (prop === 'RUIN_COLUMN') {
          instance = baseRuin.clone(`ruin_${x}_${y}`);
        } else if (prop === 'BARREL') {
          instance = baseBarrel.clone(`barrel_${x}_${y}`);
        } else if (prop === 'CRATE') {
          instance = baseCrate.clone(`crate_${x}_${y}`);
        } else if (prop === 'TREASURE_CHEST') {
          instance = baseChest.clone(`chest_${x}_${y}`);
        } else if (prop === 'RUNIC_ALTAR') {
          instance = baseAltar.clone(`altar_${x}_${y}`);
        } else if (prop === 'MONSTER_TOTEM') {
          instance = baseTotem.clone(`totem_${x}_${y}`);
        } else if (prop === 'MONSTER_BARRICADE') {
          instance = baseBarricade.clone(`barricade_${x}_${y}`);
        } else if (prop === 'ORE_VEIN_IRON') {
          instance = baseIron.clone(`iron_${x}_${y}`);
        } else if (prop === 'ORE_VEIN_GOLD') {
          instance = baseGold.clone(`gold_${x}_${y}`);
        } else if (prop === 'CAMP_FIRE_SITE') {
          // Balise visuelle de l'objectif de mission
          instance = sitOnBase(MeshBuilder.CreateCylinder(`camp_${x}_${y}`, { height: 0.3, diameter: 1.8, tessellation: 8 }, this.scene));
          // Objet multi-tuiles : base = la plus haute tuile de l'empreinte de l'objectif.
          const o = mapData.objective;
          metadata.footprint = { x: o.x, y: o.y, w: o.width, h: o.height };
          posY = footprintBaseY(mapData, o.x, o.y, o.width, o.height, this.surface);
          const campMat = new StandardMaterial('campMat', this.scene);
          campMat.diffuseColor = COMMON_COLORS.OBJECTIVE_COLOR;
          campMat.emissiveColor = new Color3(0.4, 0.1, 0.1);
          instance.material = campMat;
        }

        if (instance) {
          instance.setEnabled(true);
          instance.metadata = metadata;
          instance.position.set(center.x, posY, center.z);
          this.spawnedMeshes.push(instance);
        }
      }
    }

    baseDeciduous.dispose();
    basePine.dispose();
    baseRock.dispose();
    baseRuin.dispose();
    baseBarrel.dispose();
    baseCrate.dispose();
    baseChest.dispose();
    baseAltar.dispose();
    baseTotem.dispose();
    baseBarricade.dispose();
    baseIron.dispose();
    baseGold.dispose();
  }

  /**
   * Personnage du héros (chargé à part) : remplace le pion procédural, qui reste le repli.
   * `null` revient au pion procédural. Le héros est replacé à sa dernière position connue.
   */
  public setHeroCharacter(character: HeroCharacter | null): void {
    if (this.heroCharacter === character) return;
    this.heroCharacter?.root.setEnabled(false);
    this.heroCharacter = character;
    if (this.proceduralPawn) this.proceduralPawn.setEnabled(!character);
    if (character) character.root.setEnabled(true);
    if (this.lastHero) this.renderHeroPawn(this.lastHero.x, this.lastHero.y, this.lastHero.map);
  }

  public getHeroCharacter(): HeroCharacter | null {
    return this.heroCharacter;
  }

  /**
   * [SPEC-MAP-003] Place le héros (empreinte 2×2 ancrée en (gridX, gridY)) : centre de l'empreinte,
   * base sur `footprintBaseY`. Le maillage est créé une seule fois puis déplacé.
   */
  public renderHeroPawn(gridX: number, gridY: number, mapData: GeneratedMap): Mesh {
    this.lastHero = { x: gridX, y: gridY, map: mapData };
    // Le héros 2x2 est centré entre (gridX, gridY) et (gridX + 1, gridY + 1) ; base = plus haute tuile.
    const center = footprintCenterWorld(mapData, gridX, gridY, HERO_FOOTPRINT, HERO_FOOTPRINT);
    const baseY = footprintBaseY(mapData, gridX, gridY, HERO_FOOTPRINT, HERO_FOOTPRINT, this.surface);

    const pawn = this.heroCharacter?.root ?? (this.proceduralPawn ??= this.createProceduralPawn());
    pawn.position.set(center.x, baseY, center.z);
    this.heroPawn = pawn;
    return pawn;
  }

  /** Pion procédural (socle HeroQuest, buste, casque) : repli quand le personnage manque. */
  private createProceduralPawn(): Mesh {
    // Socle rond HeroQuest de 2 unités de diamètre
    const pawnBase = sitOnBase(MeshBuilder.CreateCylinder('hero_pawn_base', {
      height: 0.25,
      diameter: 1.85,
      tessellation: 24
    }, this.scene));

    const baseMat = new StandardMaterial('pawn_base_mat', this.scene);
    baseMat.diffuseColor = COMMON_COLORS.HERO_COLOR;
    baseMat.emissiveColor = new Color3(0.1, 0.2, 0.5);
    pawnBase.material = baseMat;

    // Figurine stylisée (buste + casque à cornes/cimier doré)
    const body = MeshBuilder.CreateCylinder('hero_body', {
      height: 1.0,
      diameterTop: 0.5,
      diameterBottom: 0.7,
      tessellation: 12
    }, this.scene);
    body.position.y = 0.725;
    body.parent = pawnBase;

    const bodyMat = new StandardMaterial('hero_body_mat', this.scene);
    bodyMat.diffuseColor = Color3.FromHexString('#2563eb');
    body.material = bodyMat;

    const head = MeshBuilder.CreateSphere('hero_head', { diameter: 0.6, segments: 8 }, this.scene);
    head.position.y = 1.475;
    head.parent = pawnBase;

    const crest = MeshBuilder.CreateBox('hero_crest', { width: 0.15, height: 0.35, depth: 0.5 }, this.scene);
    crest.position.y = 1.775;
    crest.parent = pawnBase;
    const goldMat = new StandardMaterial('goldMat', this.scene);
    goldMat.diffuseColor = COMMON_COLORS.HERO_ACCENT;
    goldMat.emissiveColor = new Color3(0.3, 0.2, 0.05);
    crest.material = goldMat;

    pawnBase.isPickable = false;
    for (const c of pawnBase.getChildMeshes()) c.isPickable = false;
    return pawnBase;
  }

  /**
   * [SPEC-NAV-003] Affiche le ruban lumineux du chemin A* 2x2
   */
  public renderPathRibbon(path: { x: number; y: number }[], mapData: GeneratedMap): void {
    if (this.pathMesh) {
      this.pathMesh.dispose();
      this.pathMesh = null;
    }

    if (path.length <= 1) return;

    // Axe du ruban : base du héros 2×2 à chaque pas + décalage constant.
    const points: Vector3[] = path.map(p => {
      const c = footprintCenterWorld(mapData, p.x, p.y, HERO_FOOTPRINT, HERO_FOOTPRINT);
      const baseY = footprintBaseY(mapData, p.x, p.y, HERO_FOOTPRINT, HERO_FOOTPRINT, this.surface);
      return new Vector3(c.x, baseY + PATH_RIBBON_LIFT, c.z);
    });

    const pathLine = MeshBuilder.CreateTube('astar_path_tube', {
      path: points,
      radius: PATH_RIBBON_RADIUS,
      tessellation: PATH_RIBBON_TESSELLATION,
      updatable: false
    }, this.scene);

    const pathMat = new StandardMaterial('path_mat', this.scene);
    pathMat.diffuseColor = COMMON_COLORS.PATH_RIBBON;
    pathMat.emissiveColor = new Color3(0.2, 0.6, 0.9);
    pathLine.material = pathMat;

    this.pathMesh = pathLine;
  }
}
