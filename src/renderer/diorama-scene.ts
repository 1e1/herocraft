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
import { EngineInstrumentation } from '@babylonjs/core/Instrumentation/engineInstrumentation';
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
import { RenderClock } from './render-clock';
import { BoardShading, LIGHT_LOOK } from './board/board-shading';
import { BoardShadingMode, DEFAULT_BOARD_SHADING, atmosphereActive } from './board/board-plugin';
import type { TexelRect, TileRect } from '../core/board';
import type { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { AtmosphereChoice, HERO_GLOW_EMISSIVE, HERO_NIGHT_FIRE, RainVariant, SCENE_LOOK_REFERENCE, SceneLook } from './board/atmosphere-render';
import type { AccentLevel } from '../core/atmosphere';

/** Options de la scène. */
export interface DioramaSceneOptions {
  /** Caméra du jeu (vue de suivi, vue de repérage) ; sinon vue canonique fixe (outils, bancs d'essai). */
  followCamera?: boolean;
  /** [SPEC-RND-006] Mode « temps figé » (captures de référence, REG-1). */
  frozenTime?: boolean;
  /** [SPEC-RND-005] Rendu du plateau ; défaut `DEFAULT_BOARD_SHADING` (toon + ombres + sol net + eau), `actuel` pour l'ancien. */
  shading?: BoardShadingMode;
  /** Sondes : chronométrer la compilation des shaders dès la création du moteur. */
  measureShaders?: boolean;
  /** [SPEC-RND-007] Atmosphère affichée (maquette A4) ; défaut `midi` (rendu validé inchangé). */
  atmosphere?: AtmosphereChoice;
  /** [SPEC-ATM-007] Niveau d'accentuation ; défaut `actuel`. */
  accent?: AccentLevel;
  /** Variante de la pluie ; défaut `averses`. */
  rain?: RainVariant;
}

/** Relevé des sondes du rendu du plateau (lecture seule). */
export interface ShadingProbe {
  mode: BoardShadingMode;
  frozen: boolean;
  /** Scène prête (tous les effets compilés), kit chargé sans repli, personnage chargé. */
  ready: { scene: boolean; kit: boolean; hero: boolean; boardTextures: boolean };
  /** Textures actives par matériau porté par un maillage actif. */
  materials: { name: string; family: string | null; plugin: boolean; pluginEnabled: boolean; textures: string[] }[];
  boardTextureBytes: number;
  boardMapsMs: number;
  /** [SPEC-TEX-002] Palette par tuile du sol net : octets (0 si jamais demandée) et durée de calcul (ms). */
  groundTextureBytes: number;
  groundTilesMs: number;
  uploads: { full: number; partial: number; texels: number } | null;
  /** [SPEC-WAT-003] Surface des fluides : null si jamais demandée ; triangles, champ (octets), construction (ms). */
  fluid: { visible: boolean; triangles: number; skirtTriangles: number; cells: number; vertices: number; fieldBytes: number; buildMs: number } | null;
  /** Temps cumulé de compilation des shaders (ms, si `measureShaders`) et nombre de programmes. */
  shaderCompileMs: number | null;
  shaderCompileCount: number | null;
  /** [SPEC-RND-007] Atmosphère : choix, état affiché (12 champs), lisibilité du cœur, calcul du masque (ms). */
  atmosphere: { choice: AtmosphereChoice; accent: AccentLevel; rain: RainVariant; raw: object | null; state: object | null; params: object | null; report: object | null; legibilityMs: number; clear: [number, number, number]; active: boolean; transition: number | null };
}

/** Gain maximal de la lumière des feux reçue par le héros (au-delà, il paraît délavé, crème, près d'un feu de nuit). */
const HERO_LIGHT_GAIN_MAX = 1.2;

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
  /** [SPEC-RND-006] Horloge de rendu (temps figé ou non). */
  private readonly clock: RenderClock;
  /** [SPEC-RND-005] Greffons et cartes du plateau (maquette A1). */
  private readonly shading: BoardShading;
  private engineInstrumentation: EngineInstrumentation | null = null;

  /**
   * `followCamera` : caméra du jeu (vue de suivi, vue de repérage) pilotée à chaque image. Absent ou faux
   * (outils, bancs d'essai qui placent eux-mêmes la caméra) : vue canonique fixe, comme avant.
   */
  private readonly followEnabled: boolean;

  constructor(canvas: HTMLCanvasElement, opts: DioramaSceneOptions = {}) {
    this.canvas = canvas;
    this.followEnabled = opts.followCamera ?? false;
    this.clock = new RenderClock(opts.frozenTime ?? false);
    this.engine = new Engine(canvas, true, {
      preserveDrawingBuffer: false,
      stencil: true,
      antialias: true
    });

    this.scene = new Scene(this.engine);
    const look = SCENE_LOOK_REFERENCE;
    this.scene.clearColor = new Color4(look.clear[0], look.clear[1], look.clear[2], 1.0); // Fond sombre élégant

    // Lumière ambiante zénithale (ciel / terre)
    const hemiLight = new HemisphericLight('hemiLight', new Vector3(0, 1, 0), this.scene);
    hemiLight.diffuse = new Color3(...look.hemiDiffuse);
    hemiLight.groundColor = new Color3(...look.hemiGround);
    hemiLight.intensity = 0.85;
    this.hemiLight = hemiLight;

    // Lumière solaire directionnelle (Zelda BotW soleil chaud)
    const dirLight = new DirectionalLight('sunLight', new Vector3(-1, -2, -1), this.scene);
    dirLight.diffuse = new Color3(...look.sunDiffuse);
    dirLight.intensity = 0.95;
    this.sunLight = dirLight;

    // [SPEC-SYS-001] Caméra diorama fixe (vue canonique) ; contrôle libre en débogage seulement
    this.camera = createDioramaCamera(this.scene);
    this.setFreeCamera(DEBUG_FREE_CAMERA_DEFAULT);

    this.kitRenderer = new KitRenderer(this.scene);
    this.shading = new BoardShading(this.scene);
    this.shading.onAtmosphere = (_a, look) => this.applyAtmosphereLook(look);
    this.configure({ ...opts, shading: opts.shading ?? DEFAULT_BOARD_SHADING });
    this.kitRenderer.setMaterialHook(m => this.shading.register(m, 'kit'));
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
    this.scene.onBeforeRenderObservable.add(() => {
      this.shading.setTime(this.clock.advance(this.frameDt()));
      // [SPEC-RND-007] transition d'atmosphère au passage de carte (pas de l'horloge : 1/60 s par image en temps figé)
      this.shading.advanceTransition(this.frameDt());
      // [SPEC-RND-003] ombre du héros (maquette) : tache au sol sous sa position affichée
      const pawn = this.propsRenderer.getHeroPawn();
      this.shading.setHero(pawn && !this.heroHidden ? { x: pawn.position.x, y: pawn.position.y, z: pawn.position.z } : null);
      this.lightHero(pawn);
      this.updateCamera();
    });

    this.engine.runRenderLoop(() => {
      this.scene.render();
    });
  }

  /**
   * [SPEC-BRD-001] Le héros (matériau du glTF, hors du toon) reçoit la lumière des feux et de la lave lue sous ses pieds,
   * en couleur émissive (`LIGHT_LOOK.heroGain`) ; rien dans l'ancien rendu. Aucun draw call, une lecture CPU par image.
   */
  private lightHero(pawn: { position: { x: number; z: number } } | null): void {
    const mat = this.propsRenderer.getHeroCharacter()?.mesh.material as { emissiveColor?: Color3 } | null | undefined;
    if (!mat?.emissiveColor) return;
    if (this.heroEmissive?.mat !== mat) this.heroEmissive = { mat, base: mat.emissiveColor.clone() };
    const base = this.heroEmissive.base;
    // [SPEC-ATM-007] gain des feux sur le héros plafonné à 1,2 (midi : 1, inchangé) : la nuit accentuée assombrit
    // le décor, pas le héros délavé près d'un feu
    const l = pawn ? this.shading.lightAt(pawn.position.x, pawn.position.z, HERO_LIGHT_GAIN_MAX) : [0, 0, 0];
    // [SPEC-RND-007] nuit franche : lueur propre du héros (nulle de jour et au niveau actuel)
    const g = this.shading.params.atmosphere.heroGlow;
    const k = HERO_GLOW_EMISSIVE;
    const r = this.shading.getResolvedAtmosphere();
    const fire = LIGHT_LOOK.heroGain * (r && r.params.accent !== 'actuel' ? 1 - (1 - HERO_NIGHT_FIRE) * r.params.night : 1);
    mat.emissiveColor.set(base.r + l[0] * fire + g[0] * k, base.g + l[1] * fire + g[1] * k, base.b + l[2] * fire + g[2] * k);
  }
  private heroEmissive: { mat: object; base: Color3 } | null = null;
  /** Sondes (témoin de nuit) : héros retiré de l'image, ombre, flaque et anneau compris. */
  private heroHidden = false;

  public probeHideHero(on: boolean): void {
    this.heroHidden = on;
    const ch = this.propsRenderer.getHeroCharacter();
    if (ch) ch.mesh.isVisible = !on;
  }
  private readonly hemiLight: HemisphericLight;
  private readonly sunLight: DirectionalLight;

  /**
   * [SPEC-RND-007] Teinte de l'heure hors du toon : fond de scène et lumières de Babylon (héros, gabarits, bâtiments du
   * joueur). Le héros prend la couleur de l'heure sans brume ni ombre de nuage (contrat du cœur : il reste lisible) ; la
   * lumière des feux sous ses pieds suit le gain de l'heure (`lightAt`). Midi clair : valeurs du rendu validé.
   */
  private applyAtmosphereLook(l: SceneLook): void {
    this.scene.clearColor = new Color4(l.clear[0], l.clear[1], l.clear[2], 1.0);
    this.hemiLight.diffuse = new Color3(...l.hemiDiffuse);
    this.hemiLight.groundColor = new Color3(...l.hemiGround);
    this.sunLight.diffuse = new Color3(...l.sunDiffuse);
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
    const dt = this.frameDt();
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
    // [SPEC-RND-006] temps figé : pas de glissement, la vue est atteinte à l'image suivante
    if (this.clock.frozen) this.snapCamera = true;
  }

  /**
   * Options de rendu à appliquer avant la première image (le jeu les lit dans l'URL) : temps figé, rendu du
   * plateau, chronométrage des shaders. Sans option, rien ne change.
   */
  public configure(opts: Pick<DioramaSceneOptions, 'frozenTime' | 'shading' | 'measureShaders' | 'atmosphere' | 'accent' | 'rain'>): void {
    if (opts.accent) this.shading.setAccent(opts.accent);
    if (opts.rain) this.shading.setRainVariant(opts.rain);
    if (opts.frozenTime !== undefined) this.clock.frozen = opts.frozenTime;
    if (opts.shading) this.shading.setMode(opts.shading);
    if (opts.atmosphere) this.shading.setAtmosphere(opts.atmosphere);
    if (opts.measureShaders && !this.engineInstrumentation) {
      this.engineInstrumentation = new EngineInstrumentation(this.engine);
      this.engineInstrumentation.captureShaderCompilationTime = true;
    }
  }

  /** [SPEC-RND-006] Pas de l'image courante (s) : fixe en temps figé, sinon mesuré et borné à 0,1 s. */
  public frameDt(): number {
    return this.clock.frameDt(this.engine.getDeltaTime());
  }

  /** [SPEC-RND-006] Pas des animations du héros (nul en temps figé tant qu'il ne bouge pas). */
  public animationDt(moving: boolean): number {
    return this.clock.animationDt(this.frameDt(), moving);
  }

  public isFrozenTime(): boolean {
    return this.clock.frozen;
  }

  /** [SPEC-RND-005] Rendu du plateau : `DEFAULT_BOARD_SHADING` (défaut), `actuel` (l'ancien), états intermédiaires. */
  public setShadingMode(mode: BoardShadingMode): void {
    this.shading.setMode(mode);
  }

  public getShadingMode(): BoardShadingMode {
    return this.shading.mode;
  }

  /** [SPEC-RND-007] Atmosphère affichée : `midi` (défaut), `pluie`, `brume`, `nuit`, `carte` (état dérivé de la carte). */
  public setAtmosphere(choice: AtmosphereChoice): void {
    this.shading.setAtmosphere(choice);
  }

  public getAtmosphere(): AtmosphereChoice {
    return this.shading.atmosphere;
  }

  /** [SPEC-ATM-007] Niveau d'accentuation de l'atmosphère (`actuel`, `franc`, `fort`). */
  public setAccent(level: AccentLevel): void {
    this.shading.setAccent(level);
  }

  /** Variante de la pluie (`averses`, `voile`). */
  public setRainVariant(v: RainVariant): void {
    this.shading.setRainVariant(v);
  }

  public getBoardShading(): BoardShading {
    return this.shading;
  }

  /**
   * [SPEC-RND-005] Une pose (ou un prop du semis) a changé sur `rect` (tuiles) : cartes du plateau recalculées
   * et téléversées dans le seul rectangle sale. Sans effet tant que le rendu du plateau ne les a pas demandées.
   */
  public placementsChanged(rect: TileRect, changed?: readonly { pieceId: string }[]): TexelRect | null {
    return this.shading.placementsChanged(rect, changed);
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
    // [SPEC-RND-005] cartes du plateau de cette carte ; le greffon ne va qu'au diorama (pas aux calques de diagnostic)
    this.shading.setMap(mapData, surface, mode === 'BOTW_DIORAMA');
    if (mode === 'BOTW_DIORAMA' && this.currentTerrainMesh.material) this.shading.register(this.currentTerrainMesh.material as StandardMaterial, 'terrain');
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
  public probeCamera(): { alpha: number; beta: number; radius: number; target: { x: number; y: number; z: number }; view: CameraView; free: boolean; drawCalls: number | null; activeMeshes: number; activeTriangles: number } {
    this.instrumentation ??= new SceneInstrumentation(this.scene);
    const t = this.camera.target;
    return {
      alpha: this.camera.alpha, beta: this.camera.beta, radius: this.camera.radius, target: { x: t.x, y: t.y, z: t.z },
      view: this.view, free: this.freeCamera, drawCalls: this.instrumentation.drawCallsCounter.current, activeMeshes: this.scene.getActiveMeshes().length, activeTriangles: this.scene.getActiveIndices() / 3
    };
  }

  /** [SPEC-RND-005] Sondes du rendu du plateau : état, textures par matériau, mémoire, compilation. */
  public probeShading(): ShadingProbe {
    const kit = this.kitRenderer.getStats();
    const active = new Set<StandardMaterial>();
    const list = this.scene.getActiveMeshes();
    for (let i = 0; i < list.length; i++) { const m = list.data[i].material; if (m) active.add(m as StandardMaterial); }
    const fam = new Map(this.shading.registeredMaterials().map(e => [e.material, e.family]));
    const tex = this.shading.getTextures();
    const c = this.engineInstrumentation?.shaderCompilationTimeCounter;
    return {
      mode: this.shading.mode,
      frozen: this.clock.frozen,
      ready: {
        scene: this.scene.isReady(),
        kit: !!this.currentMap && (this.currentMap.placements.length === 0 || (kit.sources > 0 && kit.fallbackSources === 0)),
        hero: !!this.propsRenderer.getHeroCharacter(),
        boardTextures: tex ? tex.isReady() : true
      },
      materials: [...active].map(m => {
        const p = this.shading.pluginOf(m);
        return { name: m.name, family: fam.get(m) ?? null, plugin: !!p, pluginEnabled: !!p?.enabled, textures: m.getActiveTextures().map(t => t.name) };
      }).sort((a, b) => a.name.localeCompare(b.name)),
      boardTextureBytes: tex?.bytes() ?? 0,
      boardMapsMs: this.shading.lastMapsMs,
      groundTextureBytes: (() => { const t = this.shading.getTileTexture(); return t ? t.getSize().width * t.getSize().height * 4 : 0; })(),
      groundTilesMs: this.shading.lastTilesMs,
      uploads: tex ? { ...tex.uploads } : null,
      fluid: (() => { const f = this.shading.getFluidSurface(); return f?.stats ? { visible: !!f.getMesh()?.isEnabled(), ...f.stats } : null; })(),
      shaderCompileMs: c ? c.total : null,
      shaderCompileCount: c ? c.count : null,
      atmosphere: (() => {
        const a = this.shading.getResolvedAtmosphere();
        const cc = this.scene.clearColor;
        return { choice: this.shading.atmosphere, accent: this.shading.accent, rain: this.shading.rain, raw: a ? { ...a.raw } : null, state: a ? { ...a.state } : null, params: a ? JSON.parse(JSON.stringify(a.params)) : null, report: a?.report ? { ...a.report } : null, legibilityMs: this.shading.lastLegibilityMs, clear: [cc.r, cc.g, cc.b], active: atmosphereActive(this.shading.params), transition: this.shading.transitionProgress };
      })()
    };
  }

  /**
   * Sondes (gros plans des maquettes) : caméra figée sur le dessus de la tuile (gx, gy), à `radius` unités, même
   * angle que la vue de jeu ; `null` rend la main au suivi. Sans effet sur le jeu tant qu'aucune sonde ne l'appelle.
   */
  public probeCloseUp(gx: number, gy: number, radius: number | null): void {
    if (radius === null || !this.currentMap) { this.setFreeCamera(false); return; }
    this.freeCamera = true;
    const w = tileToWorld(this.currentMap, gx, gy);
    this.camera.target = new Vector3(w.x, tileTopY(this.currentMap, gx, gy, this.surface), w.z);
    this.camera.radius = radius;
  }

  /**
   * Sondes (mesure de LIS-3 sur le sol seul) : masque ou réaffiche tout ce qui n'est pas le terrain ; `keepFluid` garde
   * la surface des fluides ([SPEC-WAT-003], mesures de l'eau sur captures).
   */
  public probeGroundOnly(on: boolean, keepFluid = false): void {
    const fluid = this.shading.getFluidSurface()?.getMesh() ?? null;
    for (const m of this.scene.meshes) if (m !== this.currentTerrainMesh) m.isVisible = !on || (keepFluid && m === fluid);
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
