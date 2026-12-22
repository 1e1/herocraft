/**
 * [SPEC-SYS-001] & [SPEC-RND-001] Scène 3D Babylon.js & Caméra Diorama TV
 */
import { Engine } from '@babylonjs/core/Engines/engine';
import { Scene } from '@babylonjs/core/scene';
import { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Color4, Color3 } from '@babylonjs/core/Maths/math.color';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
// Effet de bord : branche le lancer de rayon sur Scene, sans quoi `scene.pick` ne touche jamais rien.
import '@babylonjs/core/Culling/ray';
import { GeneratedMap } from '../core/types';
import { DEFAULT_SURFACE_OPTIONS, SurfaceOptions, worldToTileIndex } from '../core/terrain/surface';
import { TerrainMeshBuilder, DisplayMode } from './terrain-mesh';
import { DEBUG_FREE_CAMERA_DEFAULT, createDioramaCamera, resetToCanonicalView, setFreeCamera } from './camera';
import { PropsRenderer } from './props-mesh';
import { BuildingRenderer } from './building-renderer';
import { KitRenderer } from './kit/kit-renderer';
import { fetchKit } from './kit/kit-data';
import { HERO_CHARACTER_PATH, loadHeroCharacter } from './hero-character';
import { MapObjectRenderers, loadMapObjects, refreshMapProps } from './map-objects';

export class DioramaScene {
  private engine: Engine;
  private scene: Scene;
  private camera: ArcRotateCamera;
  private currentTerrainMesh: Mesh | null = null;
  private propsRenderer: PropsRenderer;
  private buildingRenderer: BuildingRenderer;
  private kitRenderer: KitRenderer;
  private kitRequested = false;
  private currentMap: GeneratedMap | null = null;
  private currentMode: DisplayMode = 'BOTW_DIORAMA';
  private canvas: HTMLCanvasElement;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.engine = new Engine(canvas, true, {
      preserveDrawingBuffer: false,
      stencil: true,
      antialias: true
    });

    this.scene = new Scene(this.engine);
    this.scene.clearColor = new Color4(0.05, 0.07, 0.1, 1.0); // Fond sombre élégant

    // Lumière ambiante zénithale (ciel / terre)
    const hemiLight = new HemisphericLight('hemiLight', new Vector3(0, 1, 0), this.scene);
    hemiLight.diffuse = new Color3(1.0, 0.98, 0.95);
    hemiLight.groundColor = new Color3(0.2, 0.22, 0.25);
    hemiLight.intensity = 0.85;

    // Lumière solaire directionnelle (Zelda BotW soleil chaud)
    const dirLight = new DirectionalLight('sunLight', new Vector3(-1, -2, -1), this.scene);
    dirLight.diffuse = new Color3(1.0, 0.92, 0.8);
    dirLight.intensity = 0.95;

    // [SPEC-SYS-001] Caméra diorama fixe (vue canonique) ; contrôle libre en débogage seulement
    this.camera = createDioramaCamera(this.scene);
    this.setFreeCamera(DEBUG_FREE_CAMERA_DEFAULT);

    this.kitRenderer = new KitRenderer(this.scene);
    // [V1-semis] le semis passe par le même rendu du kit que les poses : maillages sources partagés
    this.propsRenderer = new PropsRenderer(this.scene, this.kitRenderer);
    this.buildingRenderer = new BuildingRenderer(this.scene);

    // Personnage du héros, chargé une fois ; en cas d'échec le pion procédural reste affiché.
    loadHeroCharacter(this.scene, new URL(HERO_CHARACTER_PATH, document.baseURI).href)
      .then(character => this.propsRenderer.setHeroCharacter(character))
      .catch(e => console.warn('Personnage du héros indisponible, pion procédural conservé :', e));

    window.addEventListener('resize', () => {
      this.engine.resize();
    });

    this.engine.runRenderLoop(() => {
      this.scene.render();
    });
  }

  public resetToDefaultView(): void {
    resetToCanonicalView(this.camera);
  }

  /** Option de débogage : orbite et zoom à la souris. */
  public setFreeCamera(enabled: boolean): void {
    setFreeCamera(this.camera, this.canvas, enabled);
  }

  public loadMap(
    mapData: GeneratedMap, 
    mode: DisplayMode = 'BOTW_DIORAMA',
    surface: SurfaceOptions = DEFAULT_SURFACE_OPTIONS
  ): void {
    this.currentMap = mapData;
    this.currentMode = mode;

    // Nettoyage ancien maillage
    if (this.currentTerrainMesh) {
      this.currentTerrainMesh.dispose();
      this.currentTerrainMesh = null;
    }
    // Construction du nouveau diorama
    this.currentTerrainMesh = TerrainMeshBuilder.createTerrainMesh(this.scene, mapData, mode, surface);
    loadMapObjects(this.objects(), mapData, mode, surface);

    // Kit chargé une fois, au premier affichage : poses et semis passent en boîtes de repli d'ici là
    if (!this.kitRequested) {
      this.kitRequested = true;
      void fetchKit(new URL('kit/', document.baseURI).href).then(kit => this.kitRenderer.setKit(kit));
    }
  }

  /**
   * [V1-semis] Réaffiche le semis de la carte courante après un changement de `tile.prop` en jeu
   * (pose d'un bâtiment par le joueur…), sans recréer ni maillage source encore utile ni matériau.
   */
  public refreshProps(): void {
    if (!this.currentMap || this.currentMode !== 'BOTW_DIORAMA') return;
    refreshMapProps(this.objects(), this.currentMap);
  }

  private objects(): MapObjectRenderers {
    return { props: this.propsRenderer, kit: this.kitRenderer, buildings: this.buildingRenderer };
  }

  public getPropsRenderer(): PropsRenderer {
    return this.propsRenderer;
  }

  public getKitRenderer(): KitRenderer {
    return this.kitRenderer;
  }

  public getBuildingRenderer(): BuildingRenderer {
    return this.buildingRenderer;
  }

  public getScene(): Scene {
    return this.scene;
  }

  /**
   * Convertit un clic 3D sur le terrain en coordonnées de grille discrète (x, y)
   */
  public pickGridCoordinates(pointerX: number, pointerY: number): { x: number; y: number } | null {
    if (!this.currentMap) return null;

    const pickInfo = this.scene.pick(pointerX, pointerY);
    if (pickInfo.hit && pickInfo.pickedPoint) {
      return worldToTileIndex(this.currentMap, pickInfo.pickedPoint.x, pickInfo.pickedPoint.z);
    }
    return null;
  }
}
