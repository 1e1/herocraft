/**
 * [SPEC-SYS-001] & [SPEC-RND-001] Scène 3D Babylon.js & Caméra Diorama TV
 */
import { Engine } from '@babylonjs/core/Engines/engine';
import { Scene } from '@babylonjs/core/scene';
import { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { SceneInstrumentation } from '@babylonjs/core/Instrumentation/sceneInstrumentation';
import { Color4, Color3 } from '@babylonjs/core/Maths/math.color';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
// Effet de bord : branche le lancer de rayon sur Scene, sans quoi `scene.pick` ne touche jamais rien.
import '@babylonjs/core/Culling/ray';
import { GeneratedMap } from '../core/types';
import { DEFAULT_SURFACE_OPTIONS, SurfaceOptions, tileToWorld, tileTopY, worldToTileIndex } from '../core/terrain/surface';
import { TerrainMeshBuilder, DisplayMode } from './terrain-mesh';
import { DEBUG_FREE_CAMERA_DEFAULT, applyCameraPose, applyCanonicalView, createDioramaCamera, setFreeCamera } from './camera';
import { CameraView, FollowCamera, V3 } from './camera-follow';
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
  /** [SPEC-SYS-001] Contrôleur de suivi (angle fixe) ; recréé à chaque carte. */
  private follow: FollowCamera | null = null;
  private freeCamera = DEBUG_FREE_CAMERA_DEFAULT;
  /** Vue choisie par le joueur, conservée d'une carte à l'autre. */
  private view: CameraView = 'suivi';
  /** Recalage sans lissage à la prochaine image (nouvelle carte, retour de la caméra libre). */
  private snapCamera = true;
  private surface: SurfaceOptions = DEFAULT_SURFACE_OPTIONS;
  private instrumentation: SceneInstrumentation | null = null;

  /**
   * `followCamera` : caméra du jeu (vue de suivi, vue de repérage) pilotée à chaque image. Absent ou faux
   * (outils, bancs d'essai qui placent eux-mêmes la caméra) : vue canonique fixe, comme avant.
   */
  private readonly followEnabled: boolean;

  constructor(canvas: HTMLCanvasElement, opts: { followCamera?: boolean } = {}) {
    this.canvas = canvas;
    this.followEnabled = opts.followCamera ?? false;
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

    // [SPEC-SYS-001] La caméra suit l'action à angle fixe ; rien ne bouge en caméra libre de débogage.
    this.scene.onBeforeRenderObservable.add(() => this.updateCamera());

    this.engine.runRenderLoop(() => {
      this.scene.render();
    });
  }

  /**
   * Points d'intérêt de la caméra (positions monde, base au sol). Un seul héros aujourd'hui ; le contrôleur
   * accepte une liste (barycentre et dézoom à partir de deux).
   */
  private pointsOfInterest(): V3[] {
    const pawn = this.propsRenderer.getHeroPawn();
    return pawn ? [{ x: pawn.position.x, y: pawn.position.y, z: pawn.position.z }] : [];
  }

  private updateCamera(): void {
    if (!this.followEnabled || this.freeCamera || !this.follow) return;
    const aspect = this.engine.getAspectRatio(this.camera);
    const pois = this.pointsOfInterest();
    const dt = Math.min(0.1, this.engine.getDeltaTime() / 1000);
    const pose = this.snapCamera ? this.follow.reset(pois, aspect) : this.follow.update(dt, pois, aspect);
    this.snapCamera = false;
    applyCameraPose(this.camera, pose);
  }

  /** Revient à la vue par défaut : vue de suivi (jeu) ou vue canonique fixe (outils). */
  public resetToDefaultView(): void {
    if (this.followEnabled) this.setCameraView('suivi');
    else applyCanonicalView(this.camera);
  }

  /** Vue de suivi ↔ vue de repérage (plateau entier) ; renvoie la vue active. */
  public toggleOverview(): CameraView {
    this.setCameraView(this.view === 'suivi' ? 'reperage' : 'suivi');
    return this.view;
  }

  public setCameraView(view: CameraView): void {
    this.view = view;
    this.follow?.setView(view);
  }

  public getCameraView(): CameraView {
    return this.view;
  }

  /** Option de débogage : orbite et zoom à la souris. La couper ramène la vue de jeu sans transition. */
  public setFreeCamera(enabled: boolean): void {
    this.freeCamera = enabled;
    setFreeCamera(this.camera, this.canvas, enabled);
    if (!enabled) {
      this.snapCamera = true;
      if (!this.followEnabled) applyCanonicalView(this.camera);
    }
  }

  public loadMap(
    mapData: GeneratedMap, 
    mode: DisplayMode = 'BOTW_DIORAMA',
    surface: SurfaceOptions = DEFAULT_SURFACE_OPTIONS
  ): void {
    this.currentMap = mapData;
    this.currentMode = mode;
    this.surface = surface;

    // Nettoyage ancien maillage
    if (this.currentTerrainMesh) {
      this.currentTerrainMesh.dispose();
      this.currentTerrainMesh = null;
    }
    // Construction du nouveau diorama
    this.currentTerrainMesh = TerrainMeshBuilder.createTerrainMesh(this.scene, mapData, mode, surface);
    loadMapObjects(this.objects(), mapData, mode, surface);

    // Nouvelle carte (ou nouveau mode) : contrôleur aux dimensions de la carte, recalé sans transition.
    this.follow = new FollowCamera({ width: mapData.width, height: mapData.height, groundY: meanGroundY(mapData, surface) });
    this.follow.setView(this.view);
    this.snapCamera = true;
    this.camera.upperRadiusLimit = Math.max(85, this.follow.overviewRadius(this.engine.getAspectRatio(this.camera)) * 1.2);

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
   * Sondes de navigateur (lecture seule) : pose de la caméra, vue, draw calls de la dernière image (compteur
   * créé au premier appel seulement), maillages actifs.
   */
  public probeCamera(): { alpha: number; beta: number; radius: number; target: { x: number; y: number; z: number }; view: CameraView; free: boolean; drawCalls: number | null; activeMeshes: number } {
    this.instrumentation ??= new SceneInstrumentation(this.scene);
    const t = this.camera.target;
    return {
      alpha: this.camera.alpha, beta: this.camera.beta, radius: this.camera.radius, target: { x: t.x, y: t.y, z: t.z },
      view: this.view, free: this.freeCamera, drawCalls: this.instrumentation.drawCallsCounter.current, activeMeshes: this.scene.getActiveMeshes().length
    };
  }

  /** Sondes : position écran (pixels CSS du canvas) du dessus de la tuile (x, y), ou null hors écran. */
  public gridToScreen(x: number, y: number): { x: number; y: number } | null {
    if (!this.currentMap) return null;
    const w = tileToWorld(this.currentMap, x, y);
    const v = new Vector3(w.x, tileTopY(this.currentMap, x, y, this.surface), w.z);
    const rw = this.engine.getRenderWidth(), rh = this.engine.getRenderHeight();
    const p = Vector3.Project(v, Matrix.Identity(), this.scene.getTransformMatrix(), this.camera.viewport.toGlobal(rw, rh));
    if (p.z < 0 || p.z > 1 || p.x < 0 || p.y < 0 || p.x > rw || p.y > rh) return null;
    const r = this.canvas.getBoundingClientRect();
    return { x: r.left + (p.x * r.width) / rw, y: r.top + (p.y * r.height) / rh };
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

/** Cote moyenne du dessus des tuiles : plan de cadrage de la vue entière. */
function meanGroundY(map: GeneratedMap, surface: SurfaceOptions): number {
  let sum = 0;
  for (let y = 0; y < map.height; y++) for (let x = 0; x < map.width; x++) sum += tileTopY(map, x, y, surface);
  return sum / (map.width * map.height);
}
